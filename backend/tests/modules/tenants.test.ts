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
  StaffInvitationEmailMessage,
} from '../../src/modules/auth/auth.notifications.js';
import { createSilentLogger, createTestConfig, withTestServer } from '../foundation/helpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_1 = path.resolve(__dirname, '../../src/database/migrations/0001_auth_and_onboarding.sql');
const MIGRATION_2 = path.resolve(__dirname, '../../src/database/migrations/0002_tenant_rbac_rls_and_farms.sql');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
      if (!UUID_PATTERN.test(tenantId)) {
        throw new Error('Invalid tenantId supplied to withTenantTransaction');
      }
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

class CaptureInvites implements AuthNotificationSender {
  invites: StaffInvitationEmailMessage[] = [];
  async sendVerificationEmail(): Promise<void> {}
  async sendPasswordResetEmail(): Promise<void> {}
  async sendStaffInvitationEmail(msg: StaffInvitationEmailMessage): Promise<void> {
    this.invites.push(msg);
  }
}

async function registerAndOnboard(
  baseUrl: string,
  payload: { fullName: string; email: string; farmName: string; location: string; shedName: string },
) {
  const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: payload.fullName,
      email: payload.email,
      password: 'StrongPassword1',
      acceptTerms: true,
    }),
  });
  assert.equal(regRes.status, 201);
  const regBody = (await regRes.json()) as { data: { accessToken: string; user: { id: string } } };

  const farmRes = await fetch(`${baseUrl}/api/v1/auth/onboarding/farm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${regBody.data.accessToken}`,
    },
    body: JSON.stringify({
      farmName: payload.farmName,
      location: payload.location,
      timezone: 'Asia/Kolkata',
      initialShed: { name: payload.shedName, capacity: 6000 },
    }),
  });
  assert.equal(farmRes.status, 200);
  const farmBody = (await farmRes.json()) as {
    data: { accessToken: string; activeTenantId: string; onboarding: { sheds: Array<{ id: string }> } };
  };

  return {
    userId: regBody.data.user.id,
    tenantId: farmBody.data.activeTenantId,
    token: farmBody.data.accessToken,
    shedId: farmBody.data.onboarding.sheds[0]!.id,
  };
}

describe('Module 2: Tenants, RBAC, PostgreSQL RLS, Farm & Shed Management', () => {
  let pg: PGlite;
  let db: DatabaseClient;
  let outbox: CaptureInvites;
  let app: ReturnType<typeof createApp>;
  const config = createTestConfig({
    JWT_ACCESS_SECRET: 'test-module-2-jwt-secret-at-least-32-bytes-long',
  });

  before(async () => {
    pg = new PGlite();
    await pg.exec(await fs.readFile(MIGRATION_1, 'utf8'));
    await pg.exec(await fs.readFile(MIGRATION_2, 'utf8'));
    db = createPgliteDatabaseClient(pg);
    outbox = new CaptureInvites();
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

  it('enforces PostgreSQL RLS isolation with a non-owner runtime role (fail-closed)', async () => {
    await withTestServer(app, async (baseUrl) => {
      const tenantA = await registerAndOnboard(baseUrl, {
        fullName: 'Owner Alpha',
        email: 'alpha@farm.in',
        farmName: 'Alpha Poultry',
        location: 'Sangamner',
        shedName: 'Alpha Shed 1',
      });
      const tenantB = await registerAndOnboard(baseUrl, {
        fullName: 'Owner Beta',
        email: 'beta@farm.in',
        farmName: 'Beta Poultry',
        location: 'Nashik',
        shedName: 'Beta Shed 1',
      });

      // Create a non-superuser role without BYPASSRLS (matching production architecture)
      await pg.exec(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pm_app_runtime') THEN
            CREATE ROLE pm_app_runtime NOINHERIT LOGIN;
          END IF;
        END $$;
        GRANT USAGE ON SCHEMA public TO pm_app_runtime;
        GRANT SELECT, INSERT, UPDATE, DELETE ON sheds, staff_invitations, audit_events TO pm_app_runtime;
      `);

      // Unset tenant context -> 0 rows visible (fail closed)
      await pg.exec('BEGIN');
      await pg.exec('SET LOCAL ROLE pm_app_runtime');
      const unsetRes = await pg.query<{ name: string }>('SELECT name FROM sheds');
      assert.equal(unsetRes.rows.length, 0);

      // Tenant A context -> ONLY Tenant A shed visible without WHERE clause!
      await pg.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantA.tenantId]);
      const alphaRes = await pg.query<{ name: string }>('SELECT name FROM sheds');
      assert.deepEqual(
        alphaRes.rows.map((r) => r.name),
        ['Alpha Shed 1'],
      );

      // Tenant B context -> ONLY Tenant B shed visible!
      await pg.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantB.tenantId]);
      const betaRes = await pg.query<{ name: string }>('SELECT name FROM sheds');
      assert.deepEqual(
        betaRes.rows.map((r) => r.name),
        ['Beta Shed 1'],
      );

      // Cross-tenant INSERT attempt blocked by RLS WITH CHECK
      await assert.rejects(
        () =>
          pg.query(
            `INSERT INTO sheds (tenant_id, name, capacity) VALUES ($1, 'Injected', 1000)`,
            [tenantA.tenantId],
          ),
        /row-level security policy/i,
      );
      await pg.exec('ROLLBACK');
    });
  });

  it('supports farm profile updates, shed CRUD, and strict cross-tenant API isolation (FR-FARM-01, FR-FARM-02, FR-RBAC-02)', async () => {
    await withTestServer(app, async (baseUrl) => {
      const tenantA = await registerAndOnboard(baseUrl, {
        fullName: 'Farm A Owner',
        email: 'farma@poultry.in',
        farmName: 'Farm A',
        location: 'Pune',
        shedName: 'Shed 1',
      });
      const tenantB = await registerAndOnboard(baseUrl, {
        fullName: 'Farm B Owner',
        email: 'farmb@poultry.in',
        farmName: 'Farm B',
        location: 'Satara',
        shedName: 'Shed 1', // Same shed name allowed in different tenant!
      });

      // Read & update Farm A profile
      const getFarm = await fetch(`${baseUrl}/api/v1/tenants/current/farm`, {
        headers: { Authorization: `Bearer ${tenantA.token}` },
      });
      assert.equal(getFarm.status, 200);
      const farmInitial = ((await getFarm.json()) as { data: { farm: { farmCode: string; shedCount: number } } }).data.farm;
      assert.match(farmInitial.farmCode, /^PM-/);
      assert.equal(farmInitial.shedCount, 1);

      const patchFarm = await fetch(`${baseUrl}/api/v1/tenants/current/farm`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tenantA.token}`,
        },
        body: JSON.stringify({
          name: 'Farm A Updated',
          totalCapacityLabel: '18,000 Birds',
          marketRatePerKg: 118.5,
        }),
      });
      assert.equal(patchFarm.status, 200);
      const patchedFarm = ((await patchFarm.json()) as { data: { farm: { name: string; marketRatePerKg: number } } }).data.farm;
      assert.equal(patchedFarm.name, 'Farm A Updated');
      assert.equal(patchedFarm.marketRatePerKg, 118.5);

      // Cross-tenant switch attempt denied
      const switchDenied = await fetch(`${baseUrl}/api/v1/tenants/switch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tenantA.token}`,
        },
        body: JSON.stringify({ tenantId: tenantB.tenantId }),
      });
      assert.equal(switchDenied.status, 403);

      // Cross-tenant shed read/update/delete denied without revealing existence
      const crossRead = await fetch(`${baseUrl}/api/v1/sheds/${tenantB.shedId}`, {
        headers: { Authorization: `Bearer ${tenantA.token}` },
      });
      assert.equal(crossRead.status, 404);

      const crossPatch = await fetch(`${baseUrl}/api/v1/sheds/${tenantB.shedId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tenantA.token}`,
        },
        body: JSON.stringify({ name: 'Hijacked' }),
      });
      assert.equal(crossPatch.status, 404);

      const crossDelete = await fetch(`${baseUrl}/api/v1/sheds/${tenantB.shedId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tenantA.token}` },
      });
      assert.equal(crossDelete.status, 404);

      // Owner creates, updates, and deletes own shed
      const createShed = await fetch(`${baseUrl}/api/v1/sheds`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tenantA.token}`,
        },
        body: JSON.stringify({ name: 'Shed 2', capacity: 4500, ventilationMode: 'Tunnel Cooling' }),
      });
      assert.equal(createShed.status, 201);
      const shed2Id = ((await createShed.json()) as { data: { shed: { id: string } } }).data.shed.id;

      // Duplicate shed name in same tenant rejected
      const dupShed = await fetch(`${baseUrl}/api/v1/sheds`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tenantA.token}`,
        },
        body: JSON.stringify({ name: 'Shed 2', capacity: 4000 }),
      });
      assert.equal(dupShed.status, 409);

      const updateShed = await fetch(`${baseUrl}/api/v1/sheds/${shed2Id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tenantA.token}`,
        },
        body: JSON.stringify({ status: 'inactive', capacity: 4800 }),
      });
      assert.equal(updateShed.status, 200);

      const deleteShed = await fetch(`${baseUrl}/api/v1/sheds/${shed2Id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tenantA.token}` },
      });
      assert.equal(deleteShed.status, 200);
    });
  });

  it('enforces RBAC matrix, protects last active Owner, revokes Advisor immediately, and scopes audit logs (FR-RBAC-01, FR-RBAC-03, FR-RBAC-04)', async () => {
    await withTestServer(app, async (baseUrl) => {
      const owner = await registerAndOnboard(baseUrl, {
        fullName: 'RBAC Owner',
        email: 'rbac-owner@farm.in',
        farmName: 'RBAC Farm',
        location: 'Akole',
        shedName: 'Main Shed',
      });

      // Last active Owner cannot demote or revoke themselves
      const membersRes = await fetch(`${baseUrl}/api/v1/tenants/current/members`, {
        headers: { Authorization: `Bearer ${owner.token}` },
      });
      const ownerMemberId = ((await membersRes.json()) as { data: { members: Array<{ membershipId: string }> } }).data.members[0]!.membershipId;

      const selfDemote = await fetch(`${baseUrl}/api/v1/tenants/current/members/${ownerMemberId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner.token}`,
        },
        body: JSON.stringify({ role: 'Manager' }),
      });
      assert.equal(selfDemote.status, 409);
      assert.equal(((await selfDemote.json()) as { error: { code: string } }).error.code, 'LAST_OWNER_PROTECTED');

      // Invite Advisor with future expiry
      const futureIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const invRes = await fetch(`${baseUrl}/api/v1/auth/invitations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner.token}`,
        },
        body: JSON.stringify({
          email: 'vet@advisor.in',
          role: 'Advisor',
          advisorExpiresAt: futureIso,
        }),
      });
      assert.equal(invRes.status, 201);
      const advisorInviteToken = ((await invRes.json()) as { data: { inviteToken: string } }).data.inviteToken;

      const acceptRes = await fetch(`${baseUrl}/api/v1/auth/invitations/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: advisorInviteToken,
          fullName: 'Dr. Kavita Rao',
          password: 'AdvisorPassword1',
          acceptTerms: true,
        }),
      });
      assert.equal(acceptRes.status, 200);
      const advisorToken = ((await acceptRes.json()) as { data: { accessToken: string } }).data.accessToken;

      // Advisor can read farm & sheds, but cannot mutate sheds, view team, or read audit logs
      assert.equal(
        (await fetch(`${baseUrl}/api/v1/sheds`, { headers: { Authorization: `Bearer ${advisorToken}` } })).status,
        200,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/v1/sheds`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${advisorToken}` },
            body: JSON.stringify({ name: 'Unauthorized Shed', capacity: 1000 }),
          })
        ).status,
        403,
      );
      assert.equal(
        (await fetch(`${baseUrl}/api/v1/tenants/current/audit-events`, { headers: { Authorization: `Bearer ${advisorToken}` } })).status,
        403,
      );
      assert.equal(
        (await fetch(`${baseUrl}/api/v1/tenants/current/members`, { headers: { Authorization: `Bearer ${advisorToken}` } })).status,
        403,
      );

      // Find Advisor membership ID and revoke immediately
      const listAfterInvite = await fetch(`${baseUrl}/api/v1/tenants/current/members`, {
        headers: { Authorization: `Bearer ${owner.token}` },
      });
      const allMembers = ((await listAfterInvite.json()) as {
        data: { members: Array<{ membershipId: string; role: string }> };
      }).data.members;
      const advisorMembership = allMembers.find((m) => m.role === 'Advisor')!;

      const revokeRes = await fetch(
        `${baseUrl}/api/v1/tenants/current/members/${advisorMembership.membershipId}/revoke-advisor`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${owner.token}`,
          },
          body: JSON.stringify({ reason: 'Consultation completed' }),
        },
      );
      assert.equal(revokeRes.status, 200);

      // Advisor's active access token is invalidated IMMEDIATELY on the next call!
      const afterRevoke = await fetch(`${baseUrl}/api/v1/sheds`, {
        headers: { Authorization: `Bearer ${advisorToken}` },
      });
      assert.equal(afterRevoke.status, 401);

      // Audit events strictly scoped and searchable
      const auditRes = await fetch(`${baseUrl}/api/v1/tenants/current/audit-events?search=advisor.revoked`, {
        headers: { Authorization: `Bearer ${owner.token}` },
      });
      assert.equal(auditRes.status, 200);
      const auditBody = (await auditRes.json()) as { data: { events: Array<{ action: string }>; total: number } };
      assert.equal(auditBody.data.total, 1);
      assert.equal(auditBody.data.events[0]!.action, 'advisor.revoked');
    });
  });
});
