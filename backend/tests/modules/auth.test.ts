import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { createApp } from '../../src/app.js';
import type { DatabaseClient } from '../../src/database/client.js';
import type {
  AuthNotificationSender,
  PasswordResetEmailMessage,
  StaffInvitationEmailMessage,
  VerificationEmailMessage,
} from '../../src/modules/auth/auth.notifications.js';
import { createSilentLogger, createTestConfig, withTestServer } from '../foundation/helpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_PATH = path.resolve(__dirname, '../../src/database/migrations/0001_auth_and_onboarding.sql');

function createPgliteDatabaseClient(pg: PGlite): DatabaseClient {
  const execute = async <T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>> => {
    const res = await pg.query<T>(text, values);
    return {
      rows: res.rows,
      rowCount: res.affectedRows ?? res.rows.length,
      command: '',
      oid: 0,
      fields: [],
    };
  };

  const withTransaction = async <T>(fn: (client: PoolClient) => Promise<T>): Promise<T> => {
    await pg.exec('BEGIN');
    const txClient = { query: execute } as unknown as PoolClient;
    try {
      const result = await fn(txClient);
      await pg.exec('COMMIT');
      return result;
    } catch (error) {
      await pg.exec('ROLLBACK');
      throw error;
    }
  };

  return {
    pool: {} as Pool,
    query: execute,
    withTransaction,
    withTenantTransaction: async <T>(tenantId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> => {
      return withTransaction(async (client) => {
        await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantId]);
        return fn(client);
      });
    },
    checkConnection: async () => {
      await pg.query('SELECT 1');
      return { connected: true, latencyMs: 1 };
    },
    close: async () => {
      await pg.close();
    },
  };
}

class InMemoryNotificationCapture implements AuthNotificationSender {
  verificationEmails: VerificationEmailMessage[] = [];
  resetEmails: PasswordResetEmailMessage[] = [];
  invitationEmails: StaffInvitationEmailMessage[] = [];

  async sendVerificationEmail(message: VerificationEmailMessage): Promise<void> {
    this.verificationEmails.push(message);
  }
  async sendPasswordResetEmail(message: PasswordResetEmailMessage): Promise<void> {
    this.resetEmails.push(message);
  }
  async sendStaffInvitationEmail(message: StaffInvitationEmailMessage): Promise<void> {
    this.invitationEmails.push(message);
  }
}

function extractCookie(response: Response, cookieName: string): string | undefined {
  const rawCookies = response.headers.getSetCookie?.() ?? [];
  for (const header of rawCookies) {
    const prefix = `${cookieName}=`;
    if (header.startsWith(prefix)) {
      const value = header.slice(prefix.length).split(';')[0];
      return value ? decodeURIComponent(value) : undefined;
    }
  }
  return undefined;
}

describe('Module 1: Auth & Onboarding (real PostgreSQL via PGlite)', () => {
  let pg: PGlite;
  let db: DatabaseClient;
  let outbox: InMemoryNotificationCapture;
  let app: ReturnType<typeof createApp>;
  const config = createTestConfig({
    JWT_ACCESS_SECRET: 'test-only-jwt-secret-key-at-least-32-bytes-long',
    MAX_FAILED_LOGIN_ATTEMPTS: '3',
    LOGIN_LOCKOUT_MINUTES: '15',
  });

  before(async () => {
    pg = new PGlite();
    const sql = await fs.readFile(MIGRATION_PATH, 'utf8');
    await pg.exec(sql);
    db = createPgliteDatabaseClient(pg);
    outbox = new InMemoryNotificationCapture();
    app = createApp({
      config,
      logger: createSilentLogger(),
      database: db,
      authNotifications: outbox,
      disableAuthRateLimit: true,
    });
  });

  after(async () => {
    await db.close();
  });

  it('validates registration fields, rejects missing terms & prevents duplicate accounts (FR-AUTH-01, FR-AUTH-05)', async () => {
    await withTestServer(app, async (baseUrl) => {
      // Missing terms & weak password
      const badRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'R',
          email: 'not-an-email',
          password: 'weak',
          acceptTerms: false,
        }),
      });
      assert.equal(badRes.status, 400);
      const badBody = (await badRes.json()) as { error: { code: string; details: { fields: Record<string, string> } } };
      assert.equal(badBody.error.code, 'VALIDATION_ERROR');
      assert.ok(badBody.error.details.fields.fullName);
      assert.ok(badBody.error.details.fields.email);
      assert.ok(badBody.error.details.fields.password);
      assert.ok(badBody.error.details.fields.acceptTerms);

      // Valid registration
      const okRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Rajesh Patil',
          email: 'Rajesh@Farm.IN',
          phone: '+919876543210',
          password: 'StrongPassword1',
          acceptTerms: true,
          preferredLanguage: 'en',
        }),
      });
      assert.equal(okRes.status, 201);
      const refreshCookie = extractCookie(okRes, config.auth.refreshCookieName);
      assert.ok(refreshCookie && refreshCookie.length > 20);

      const okBody = (await okRes.json()) as {
        success: boolean;
        data: {
          accessToken: string;
          user: { email: string; isEmailVerified: boolean; acceptedTermsVersion: string };
          onboarding: { needsTerms: boolean; needsFarm: boolean; needsShed: boolean; completed: boolean };
        };
      };
      assert.equal(okBody.success, true);
      assert.equal(okBody.data.user.email, 'rajesh@farm.in');
      assert.equal(okBody.data.user.isEmailVerified, false);
      assert.equal(okBody.data.user.acceptedTermsVersion, '1.0');
      assert.equal(okBody.data.onboarding.needsTerms, false);
      assert.equal(okBody.data.onboarding.needsFarm, true);
      assert.equal(okBody.data.onboarding.completed, false);
      assert.equal(outbox.verificationEmails.length, 1);

      // Duplicate email rejected case-insensitively
      const dupRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Duplicate User',
          email: 'rajesh@farm.in',
          password: 'StrongPassword1',
          acceptTerms: true,
        }),
      });
      assert.equal(dupRes.status, 409);

      // Duplicate phone rejected
      const dupPhoneRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Another User',
          email: 'other@farm.in',
          phone: '+91 98765 43210',
          password: 'StrongPassword1',
          acceptTerms: true,
        }),
      });
      assert.equal(dupPhoneRes.status, 409);
    });
  });

  it('supports email verification single-use token and rejects replay', async () => {
    await withTestServer(app, async (baseUrl) => {
      const token = outbox.verificationEmails[0]?.token;
      assert.ok(token);

      const first = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      assert.equal(first.status, 200);

      // Replay must fail
      const second = await fetch(`${baseUrl}/api/v1/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      assert.equal(second.status, 400);

      // Generic resend for unknown email never enumerates
      const resendUnknown = await fetch(`${baseUrl}/api/v1/auth/resend-verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'doesnotexist@farm.in' }),
      });
      assert.equal(resendUnknown.status, 200);
    });
  });

  it('handles login, refresh rotation, reuse detection, and session revocation (FR-AUTH-02)', async () => {
    await withTestServer(app, async (baseUrl) => {
      // Unknown user & bad password return identical error code/message
      const unknownRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'nobody@farm.in', password: 'WrongPassword1' }),
      });
      assert.equal(unknownRes.status, 401);
      const unknownBody = (await unknownRes.json()) as { error: { code: string; message: string } };

      const badPwRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'rajesh@farm.in', password: 'WrongPassword1' }),
      });
      assert.equal(badPwRes.status, 401);
      const badPwBody = (await badPwRes.json()) as { error: { code: string; message: string } };
      assert.equal(badPwBody.error.code, unknownBody.error.code);
      assert.equal(badPwBody.error.message, unknownBody.error.message);

      // Valid login via phone
      const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: '+919876543210', password: 'StrongPassword1' }),
      });
      assert.equal(loginRes.status, 200);
      const cookie1 = extractCookie(loginRes, config.auth.refreshCookieName)!;
      const loginBody = (await loginRes.json()) as { data: { accessToken: string; user: { isEmailVerified: boolean } } };
      assert.equal(loginBody.data.user.isEmailVerified, true);

      // Rotate refresh token
      const refresh1 = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${config.auth.refreshCookieName}=${encodeURIComponent(cookie1)}`,
        },
        body: JSON.stringify({}),
      });
      assert.equal(refresh1.status, 200);
      const cookie2 = extractCookie(refresh1, config.auth.refreshCookieName)!;
      assert.notEqual(cookie1, cookie2);

      // Replaying rotated cookie1 must trigger reuse detection and revoke family!
      const replay = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${config.auth.refreshCookieName}=${encodeURIComponent(cookie1)}`,
        },
        body: JSON.stringify({}),
      });
      assert.equal(replay.status, 401);
      const replayBody = (await replay.json()) as { error: { code: string } };
      assert.equal(replayBody.error.code, 'REFRESH_TOKEN_REUSED');

      // cookie2 from same family must now ALSO be rejected
      const afterReuse = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${config.auth.refreshCookieName}=${encodeURIComponent(cookie2)}`,
        },
        body: JSON.stringify({}),
      });
      assert.equal(afterReuse.status, 401);
    });
  });

  it('completes resumable farm + shed onboarding and enforces unique shed names (FR-AUTH-04)', async () => {
    await withTestServer(app, async (baseUrl) => {
      const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'rajesh@farm.in', password: 'StrongPassword1' }),
      });
      const loginData = (await loginRes.json()) as { data: { accessToken: string } };
      let accessToken = loginData.data.accessToken;

      // Step 1: Save farm profile only (simulate user leaving before shed step)
      const farmRes = await fetch(`${baseUrl}/api/v1/auth/onboarding/farm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          farmName: 'Sahyadri Broiler Farms',
          location: 'Sangamner, Maharashtra',
          timezone: 'Asia/Kolkata',
        }),
      });
      assert.equal(farmRes.status, 200);
      const farmData = (await farmRes.json()) as {
        data: { accessToken: string; activeRole: string; onboarding: { needsFarm: boolean; needsShed: boolean; completed: boolean } };
      };
      accessToken = farmData.data.accessToken;
      assert.equal(farmData.data.activeRole, 'Owner');
      assert.equal(farmData.data.onboarding.needsFarm, false);
      assert.equal(farmData.data.onboarding.needsShed, true);
      assert.equal(farmData.data.onboarding.completed, false);

      // Resume check via GET /onboarding/status
      const statusRes = await fetch(`${baseUrl}/api/v1/auth/onboarding/status`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      assert.equal(statusRes.status, 200);
      const statusBody = (await statusRes.json()) as { data: { needsShed: boolean; tenant: { name: string } } };
      assert.equal(statusBody.data.needsShed, true);
      assert.equal(statusBody.data.tenant.name, 'Sahyadri Broiler Farms');

      // Step 2: Add first shed
      const shedRes = await fetch(`${baseUrl}/api/v1/auth/onboarding/sheds`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ name: 'Shed A', capacity: 8000 }),
      });
      assert.equal(shedRes.status, 201);
      const shedBody = (await shedRes.json()) as { data: { onboarding: { completed: boolean; sheds: unknown[] } } };
      assert.equal(shedBody.data.onboarding.completed, true);
      assert.equal(shedBody.data.onboarding.sheds.length, 1);

      // Duplicate shed name rejected
      const dupShed = await fetch(`${baseUrl}/api/v1/auth/onboarding/sheds`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ name: 'Shed A', capacity: 5000 }),
      });
      assert.equal(dupShed.status, 409);
    });
  });

  it('supports Owner staff invitations with RBAC, preview, single-use acceptance, and revocation (FR-AUTH-06)', async () => {
    await withTestServer(app, async (baseUrl) => {
      const ownerLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'rajesh@farm.in', password: 'StrongPassword1' }),
      });
      const ownerToken = ((await ownerLogin.json()) as { data: { accessToken: string } }).data.accessToken;

      // Create Worker invitation
      const inviteRes = await fetch(`${baseUrl}/api/v1/auth/invitations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({ email: 'worker@farm.in', role: 'Worker' }),
      });
      assert.equal(inviteRes.status, 201);
      const inviteData = (await inviteRes.json()) as {
        data: { invitation: { id: string; role: string; status: string }; inviteToken: string };
      };
      assert.equal(inviteData.data.invitation.status, 'pending');
      const workerToken = inviteData.data.inviteToken;

      // Public preview
      const previewRes = await fetch(`${baseUrl}/api/v1/auth/invitations/${encodeURIComponent(workerToken)}/preview`);
      assert.equal(previewRes.status, 200);
      const previewBody = (await previewRes.json()) as { data: { invitation: { farmName: string; role: string } } };
      assert.equal(previewBody.data.invitation.farmName, 'Sahyadri Broiler Farms');
      assert.equal(previewBody.data.invitation.role, 'Worker');

      // Accept invitation creating new account
      const acceptRes = await fetch(`${baseUrl}/api/v1/auth/invitations/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: workerToken,
          fullName: 'Suresh Shinde',
          password: 'WorkerPassword1',
          acceptTerms: true,
        }),
      });
      assert.equal(acceptRes.status, 200);
      const acceptBody = (await acceptRes.json()) as {
        data: { accessToken: string; activeRole: string; onboarding: { completed: boolean } };
      };
      assert.equal(acceptBody.data.activeRole, 'Worker');
      assert.equal(acceptBody.data.onboarding.completed, true);

      // Replaying invitation fails (single-use)
      const replayInvite = await fetch(`${baseUrl}/api/v1/auth/invitations/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: workerToken,
          fullName: 'Replay User',
          password: 'WorkerPassword1',
          acceptTerms: true,
        }),
      });
      assert.equal(replayInvite.status, 410);

      // Worker cannot create or list invitations (RBAC enforced server-side)
      const workerForbidden = await fetch(`${baseUrl}/api/v1/auth/invitations`, {
        headers: { Authorization: `Bearer ${acceptBody.data.accessToken}` },
      });
      assert.equal(workerForbidden.status, 403);
    });
  });

  it('supports password recovery, revokes existing sessions, enforces lockout, and writes secret-free audit logs (FR-AUTH-03)', async () => {
    await withTestServer(app, async (baseUrl) => {
      const loginBefore = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'rajesh@farm.in', password: 'StrongPassword1' }),
      });
      const oldAccessToken = ((await loginBefore.json()) as { data: { accessToken: string } }).data.accessToken;

      // Trigger forgot-password for unknown & known email (identical 200 response)
      const forgotUnknown = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'ghost@farm.in' }),
      });
      assert.equal(forgotUnknown.status, 200);

      const forgotKnown = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'rajesh@farm.in' }),
      });
      assert.equal(forgotKnown.status, 200);
      const resetToken = outbox.resetEmails[0]?.token;
      assert.ok(resetToken);

      // Reset password
      const resetRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, newPassword: 'NewStrongPassword2' }),
      });
      assert.equal(resetRes.status, 200);

      // Old session must be revoked immediately!
      const meOld = await fetch(`${baseUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${oldAccessToken}` },
      });
      assert.equal(meOld.status, 401);

      // Reusing reset token fails
      const resetReplay = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, newPassword: 'AnotherPassword3' }),
      });
      assert.equal(resetReplay.status, 400);

      // Lockout after 3 consecutive failed attempts
      for (let i = 0; i < 3; i += 1) {
        await fetch(`${baseUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: 'rajesh@farm.in', password: 'WrongPassword!' }),
        });
      }
      const lockedRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'rajesh@farm.in', password: 'NewStrongPassword2' }),
      });
      assert.equal(lockedRes.status, 403);
      const lockedBody = (await lockedRes.json()) as { error: { code: string } };
      assert.equal(lockedBody.error.code, 'ACCOUNT_LOCKED');

      // Audit events exist and contain zero raw passwords or raw tokens
      const auditRows = await db.query<{ action: string; metadata: unknown; attempted_identifier: string | null }>(
        'SELECT action, metadata, attempted_identifier FROM audit_events',
      );
      assert.ok(auditRows.rows.length >= 8);
      const serializedAudit = JSON.stringify(auditRows.rows);
      assert.ok(!serializedAudit.includes('StrongPassword1'));
      assert.ok(!serializedAudit.includes('NewStrongPassword2'));
      assert.ok(!serializedAudit.includes(resetToken));
    });
  });
});
