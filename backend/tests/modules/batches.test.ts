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
const MIGRATION_3 = path.resolve(__dirname, '../../src/database/migrations/0003_batches.sql');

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

class CaptureInvites implements AuthNotificationSender {
  invites: StaffInvitationEmailMessage[] = [];
  async sendVerificationEmail(): Promise<void> {}
  async sendPasswordResetEmail(): Promise<void> {}
  async sendStaffInvitationEmail(msg: StaffInvitationEmailMessage): Promise<void> {
    this.invites.push(msg);
  }
}

async function createOnboardedOwner(baseUrl: string, email: string, farmName: string) {
  const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: `${farmName} Owner`,
      email,
      password: 'StrongPassword1',
      acceptTerms: true,
    }),
  });
  const regBody = (await regRes.json()) as { data: { accessToken: string } };
  const farmRes = await fetch(`${baseUrl}/api/v1/auth/onboarding/farm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${regBody.data.accessToken}` },
    body: JSON.stringify({
      farmName,
      location: 'Sangamner',
      timezone: 'Asia/Kolkata',
      initialShed: { name: 'Shed A', capacity: 8000 },
    }),
  });
  const farmBody = (await farmRes.json()) as {
    data: { accessToken: string; activeTenantId: string; onboarding: { sheds: Array<{ id: string }> } };
  };
  return {
    token: farmBody.data.accessToken,
    tenantId: farmBody.data.activeTenantId,
    shedId: farmBody.data.onboarding.sheds[0]!.id,
  };
}

describe('Module 3: Batch Lifecycle Management (real PostgreSQL via PGlite)', () => {
  let pg: PGlite;
  let db: DatabaseClient;
  let app: ReturnType<typeof createApp>;
  const config = createTestConfig({
    JWT_ACCESS_SECRET: 'test-module-3-jwt-secret-at-least-32-bytes-long',
  });

  before(async () => {
    pg = new PGlite();
    await pg.exec(await fs.readFile(MIGRATION_1, 'utf8'));
    await pg.exec(await fs.readFile(MIGRATION_2, 'utf8'));
    await pg.exec(await fs.readFile(MIGRATION_3, 'utf8'));
    db = createPgliteDatabaseClient(pg);
    app = createApp({
      config,
      logger: createSilentLogger(),
      database: db,
      authNotifications: new CaptureInvites(),
      disableAuthRateLimit: true,
    });
  });

  after(async () => {
    await db.close();
  });

  it('creates batch with idempotency protection, validates inputs, enforces cross-tenant isolation & blocks active shed deletion (FR-BATCH-01, FR-BATCH-03, FR-BATCH-04)', async () => {
    await withTestServer(app, async (baseUrl) => {
      const farmA = await createOnboardedOwner(baseUrl, 'batch-a@farm.in', 'Batch Farm A');
      const farmB = await createOnboardedOwner(baseUrl, 'batch-b@farm.in', 'Batch Farm B');
      const today = new Date().toISOString().slice(0, 10);

      // Invalid opening count (0, negative, decimal) rejected
      const badCount = await fetch(`${baseUrl}/api/v1/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${farmA.token}` },
        body: JSON.stringify({
          code: 'B-BAD',
          shedId: farmA.shedId,
          birdType: 'Broiler',
          breed: 'Cobb 500',
          placementDate: today,
          openingCount: 0,
        }),
      });
      assert.equal(badCount.status, 400);

      // Cannot place batch in another tenant's shed
      const crossShed = await fetch(`${baseUrl}/api/v1/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${farmA.token}` },
        body: JSON.stringify({
          code: 'B-CROSS',
          shedId: farmB.shedId,
          birdType: 'Broiler',
          breed: 'Cobb 500',
          placementDate: today,
          openingCount: 5000,
        }),
      });
      assert.equal(crossShed.status, 400);

      // Create valid planned batch with Idempotency-Key
      const idempKey = 'idem-batch-placement-001';
      const create1 = await fetch(`${baseUrl}/api/v1/batches`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempKey,
          Authorization: `Bearer ${farmA.token}`,
        },
        body: JSON.stringify({
          code: 'BATCH-2026-01',
          shedId: farmA.shedId,
          birdType: 'Broiler',
          breed: 'Cobb 500',
          placementDate: today,
          openingCount: 6000,
          status: 'planned',
        }),
      });
      assert.equal(create1.status, 201);
      const b1 = ((await create1.json()) as {
        data: {
          batch: {
            id: string;
            status: string;
            recordedMortalityCount: number | null;
            completeness: { dataStatus: string };
          };
          idempotentReplay: boolean;
        };
      }).data;
      assert.equal(b1.idempotentReplay, false);
      assert.equal(b1.batch.status, 'planned');
      assert.equal(b1.batch.recordedMortalityCount, null);
      assert.equal(b1.batch.completeness.dataStatus, 'not_started');

      // Retry with same Idempotency-Key returns existing batch without duplicating (FR-BATCH-04)
      const create2 = await fetch(`${baseUrl}/api/v1/batches`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempKey,
          Authorization: `Bearer ${farmA.token}`,
        },
        body: JSON.stringify({
          code: 'BATCH-2026-01',
          shedId: farmA.shedId,
          birdType: 'Broiler',
          breed: 'Cobb 500',
          placementDate: today,
          openingCount: 6000,
          status: 'planned',
        }),
      });
      assert.equal(create2.status, 200);
      assert.equal(create2.headers.get('x-idempotent-replay'), 'true');
      const b2 = ((await create2.json()) as { data: { batch: { id: string }; idempotentReplay: boolean } }).data;
      assert.equal(b2.idempotentReplay, true);
      assert.equal(b2.batch.id, b1.batch.id);

      // Cross-module safeguard (Module 2 FR-FARM-02): shed with planned/active batch CANNOT be deleted!
      const deleteShedBlocked = await fetch(`${baseUrl}/api/v1/sheds/${farmA.shedId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${farmA.token}` },
      });
      assert.equal(deleteShedBlocked.status, 409);
      assert.equal(((await deleteShedBlocked.json()) as { error: { code: string } }).error.code, 'SHED_HAS_ACTIVE_BATCHES');

      // Tenant B cannot see Farm A's batch
      const crossRead = await fetch(`${baseUrl}/api/v1/batches/${b1.batch.id}`, {
        headers: { Authorization: `Bearer ${farmB.token}` },
      });
      assert.equal(crossRead.status, 404);
    });
  });

  it('enforces valid lifecycle transitions, closing data requirement, read-only archive, and RBAC (FR-BATCH-02, FR-BATCH-05)', async () => {
    await withTestServer(app, async (baseUrl) => {
      const owner = await createOnboardedOwner(baseUrl, 'life-owner@farm.in', 'Lifecycle Farm');
      const today = new Date().toISOString().slice(0, 10);

      // Invite a Manager and a Worker
      const mgrInvRes = await fetch(`${baseUrl}/api/v1/auth/invitations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
        body: JSON.stringify({ email: 'life-mgr@farm.in', role: 'Manager' }),
      });
      const mgrTokenStr = ((await mgrInvRes.json()) as { data: { inviteToken: string } }).data.inviteToken;
      const mgrAccept = await fetch(`${baseUrl}/api/v1/auth/invitations/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: mgrTokenStr, fullName: 'Manager One', password: 'ManagerPassword1', acceptTerms: true }),
      });
      const mgrToken = ((await mgrAccept.json()) as { data: { accessToken: string } }).data.accessToken;

      const wrkInvRes = await fetch(`${baseUrl}/api/v1/auth/invitations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
        body: JSON.stringify({ email: 'life-wrk@farm.in', role: 'Worker' }),
      });
      const wrkTokenStr = ((await wrkInvRes.json()) as { data: { inviteToken: string } }).data.inviteToken;
      const wrkAccept = await fetch(`${baseUrl}/api/v1/auth/invitations/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: wrkTokenStr, fullName: 'Worker One', password: 'WorkerPassword1', acceptTerms: true }),
      });
      const wrkToken = ((await wrkAccept.json()) as { data: { accessToken: string } }).data.accessToken;

      // Worker can read batches but CANNOT create
      assert.equal(
        (await fetch(`${baseUrl}/api/v1/batches`, { headers: { Authorization: `Bearer ${wrkToken}` } })).status,
        200,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/v1/batches`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${wrkToken}` },
            body: JSON.stringify({
              code: 'B-WRK',
              shedId: owner.shedId,
              birdType: 'Broiler',
              breed: 'Ross 308',
              placementDate: today,
              openingCount: 1000,
            }),
          })
        ).status,
        403,
      );

      // Manager creates planned batch
      const createRes = await fetch(`${baseUrl}/api/v1/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}` },
        body: JSON.stringify({
          code: 'B-LIFE-01',
          shedId: owner.shedId,
          birdType: 'Broiler',
          breed: 'Ross 308',
          placementDate: today,
          openingCount: 4000,
          status: 'planned',
        }),
      });
      assert.equal(createRes.status, 201);
      const batchId = ((await createRes.json()) as { data: { batch: { id: string } } }).data.batch.id;

      // Invalid transition: planned -> completed skipped!
      const badTransition = await fetch(`${baseUrl}/api/v1/batches/${batchId}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}` },
        body: JSON.stringify({ nextStatus: 'completed', closingCount: 3900 }),
      });
      assert.equal(badTransition.status, 409);

      // Valid transition: planned -> active
      const activateRes = await fetch(`${baseUrl}/api/v1/batches/${batchId}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}` },
        body: JSON.stringify({ nextStatus: 'active' }),
      });
      assert.equal(activateRes.status, 200);
      const activeBatch = ((await activateRes.json()) as {
        data: { batch: { status: string; completeness: { dataStatus: string }; recordedMortalityCount: number | null } };
      }).data.batch;
      assert.equal(activeBatch.status, 'active');
      assert.equal(activeBatch.completeness.dataStatus, 'no_data');
      assert.equal(activeBatch.recordedMortalityCount, null); // missing data NOT zeroed!

      // Completing without closing count OR exception note rejected!
      const missingClose = await fetch(`${baseUrl}/api/v1/batches/${batchId}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}` },
        body: JSON.stringify({ nextStatus: 'completed' }),
      });
      assert.equal(missingClose.status, 400);
      assert.equal(((await missingClose.json()) as { error: { code: string } }).error.code, 'CLOSING_DATA_REQUIRED');

      // Completing WITH closing count succeeds
      const completeRes = await fetch(`${baseUrl}/api/v1/batches/${batchId}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}` },
        body: JSON.stringify({ nextStatus: 'completed', closingCount: 3880 }),
      });
      assert.equal(completeRes.status, 200);

      // Manager CANNOT archive (Owner only per FR-BATCH-05)
      const mgrArchive = await fetch(`${baseUrl}/api/v1/batches/${batchId}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}` },
        body: JSON.stringify({ nextStatus: 'archived' }),
      });
      assert.equal(mgrArchive.status, 403);

      // Owner archives batch
      const ownerArchive = await fetch(`${baseUrl}/api/v1/batches/${batchId}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
        body: JSON.stringify({ nextStatus: 'archived' }),
      });
      assert.equal(ownerArchive.status, 200);

      // Archived batch is strictly read-only!
      const editArchived = await fetch(`${baseUrl}/api/v1/batches/${batchId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.token}` },
        body: JSON.stringify({ notes: 'Should fail' }),
      });
      assert.equal(editArchived.status, 409);
      assert.equal(((await editArchived.json()) as { error: { code: string } }).error.code, 'BATCH_READ_ONLY');

      // Shed linked to archived batch cannot be hard-deleted (preserves batch history per FR-BATCH-05)
      const deleteShedBlocked = await fetch(`${baseUrl}/api/v1/sheds/${owner.shedId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${owner.token}` },
      });
      assert.equal(deleteShedBlocked.status, 409);
      assert.equal(
        ((await deleteShedBlocked.json()) as { error: { code: string } }).error.code,
        'SHED_HAS_HISTORICAL_BATCHES',
      );
    });
  });

  it('enforces PostgreSQL RLS on batches table for non-owner runtime role', async () => {
    await pg.exec(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pm_app_runtime') THEN
          CREATE ROLE pm_app_runtime NOINHERIT LOGIN;
        END IF;
      END $$;
      GRANT USAGE ON SCHEMA public TO pm_app_runtime;
      GRANT SELECT ON batches TO pm_app_runtime;
    `);

    await pg.exec('BEGIN');
    await pg.exec('SET LOCAL ROLE pm_app_runtime');
    const unsetRes = await pg.query('SELECT id FROM batches');
    assert.equal(unsetRes.rows.length, 0);
    await pg.exec('ROLLBACK');
  });
});
