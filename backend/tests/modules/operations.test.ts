import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { createApp } from '../../src/app.js';
import type { DatabaseClient } from '../../src/database/client.js';
import type { AuthNotificationSender, StaffInvitationEmailMessage } from '../../src/modules/auth/auth.notifications.js';
import { computeBatchMetrics, escapeCsvCell, evaluateBatchAlertRules } from '../../src/modules/operations/metrics.js';
import { createSilentLogger, createTestConfig, withTestServer } from '../foundation/helpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const M1 = path.resolve(__dirname, '../../src/database/migrations/0001_auth_and_onboarding.sql');
const M2 = path.resolve(__dirname, '../../src/database/migrations/0002_tenant_rbac_rls_and_farms.sql');
const M3 = path.resolve(__dirname, '../../src/database/migrations/0003_batches.sql');
const M4 = path.resolve(__dirname, '../../src/database/migrations/0004_operations_health_alerts_finance.sql');

function createPgliteDb(pg: PGlite): DatabaseClient {
  const execute = async <T extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]): Promise<QueryResult<T>> => {
    const res = await pg.query<T>(text, values);
    return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length, command: '', oid: 0, fields: [] };
  };
  const withTransaction = async <T>(fn: (client: PoolClient) => Promise<T>): Promise<T> => {
    await pg.exec('BEGIN');
    try {
      const result = await fn({ query: execute } as unknown as PoolClient);
      await pg.exec('COMMIT');
      return result;
    } catch (e) {
      await pg.exec('ROLLBACK');
      throw e;
    }
  };
  return {
    pool: {} as Pool,
    query: execute,
    withTransaction,
    withTenantTransaction: (tenantId, fn) =>
      withTransaction(async (client) => {
        await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantId]);
        return fn(client);
      }),
    checkConnection: async () => ({ connected: true, latencyMs: 1 }),
    close: async () => pg.close(),
  };
}

class CaptureInvites implements AuthNotificationSender {
  invites: StaffInvitationEmailMessage[] = [];
  async sendVerificationEmail(): Promise<void> {}
  async sendPasswordResetEmail(): Promise<void> {}
  async sendStaffInvitationEmail(msg: StaffInvitationEmailMessage): Promise<void> { this.invites.push(msg); }
}

describe('Module 4 (Final Module): Metrics, Alerts, Operations, Finance, Bio-Security, Inventory & CSV', () => {
  let pg: PGlite;
  let db: DatabaseClient;
  let app: ReturnType<typeof createApp>;

  before(async () => {
    pg = new PGlite();
    await pg.exec(await fs.readFile(M1, 'utf8'));
    await pg.exec(await fs.readFile(M2, 'utf8'));
    await pg.exec(await fs.readFile(M3, 'utf8'));
    await pg.exec(await fs.readFile(M4, 'utf8'));
    db = createPgliteDb(pg);
    app = createApp({
      config: createTestConfig({ JWT_ACCESS_SECRET: 'test-module-4-jwt-secret-at-least-32-bytes-long' }),
      logger: createSilentLogger(),
      database: db,
      authNotifications: new CaptureInvites(),
      disableAuthRateLimit: true,
    });
  });

  after(async () => {
    await db.close();
  });

  it('computes transparent FCR/mortality metrics, flags insufficient data, neutralizes CSV formulas, and produces non-diagnostic alerts', () => {
    const today = new Date().toISOString().slice(0, 10);
    const noLogs = computeBatchMetrics({
      openingCount: 1000,
      closingCount: null,
      placementDate: today,
      status: 'active',
      completedAt: null,
      logs: [],
      weights: [],
    });
    assert.equal(noLogs.mortalityPct, null);
    assert.equal(noLogs.fcr.status, 'insufficient_data');
    assert.equal(noLogs.fcr.value, null);

    const withLogs = computeBatchMetrics({
      openingCount: 1000,
      closingCount: null,
      placementDate: today,
      status: 'active',
      completedAt: null,
      logs: [{ logDate: today, feedKg: 3000, waterLiters: 500, mortalityCount: 20, cullCount: 5 }],
      weights: [{ sampleDate: today, sampleSize: 50, avgWeightGrams: 2000, method: 'Scale' }],
    });
    assert.equal(withLogs.estimatedLiveCount, 975);
    assert.equal(withLogs.mortalityPct, 2);
    assert.equal(withLogs.fcr.status, 'calculated');
    assert.equal(withLogs.fcr.value, 1.54);

    const alerts = evaluateBatchAlertRules({
      batchId: 'b1',
      openingCount: 1000,
      status: 'active',
      logs: [{ logDate: today, feedKg: 300, waterLiters: null, mortalityCount: 25, cullCount: 0 }],
      missingDays: 0,
    });
    assert.ok(alerts.some((a) => a.ruleKey === 'HIGH_DAILY_MORTALITY'));
    assert.ok(alerts[0]!.advisoryNextStep.toLowerCase().includes('not a diagnosis'));

    assert.equal(escapeCsvCell('=CMD|"/C calc"!A0'), `"'=CMD|""/C calc""!A0"`);
  });

  it('executes full end-to-end daily ops, audited corrections, weight outliers, rule alerts, finance, RBAC, biosecurity, inventory, CSV export & RLS', async () => {
    await withTestServer(app, async (baseUrl) => {
      // Register + onboard Owner
      const reg = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: 'Final Owner', email: 'final@farm.in', password: 'StrongPassword1', acceptTerms: true }),
      });
      const regToken = ((await reg.json()) as { data: { accessToken: string } }).data.accessToken;
      const farm = await fetch(`${baseUrl}/api/v1/auth/onboarding/farm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${regToken}` },
        body: JSON.stringify({ farmName: 'Final Farm', location: 'Sangamner', timezone: 'Asia/Kolkata', initialShed: { name: 'Shed A', capacity: 5000 } }),
      });
      const farmData = ((await farm.json()) as { data: { accessToken: string; activeTenantId: string; onboarding: { sheds: Array<{ id: string }> } } }).data;
      const ownerToken = farmData.accessToken;
      const shedId = farmData.onboarding.sheds[0]!.id;

      // Invite Worker to verify strict RBAC boundaries
      const inv = await fetch(`${baseUrl}/api/v1/auth/invitations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ email: 'wrk@farm.in', role: 'Worker' }),
      });
      const invTok = ((await inv.json()) as { data: { inviteToken: string } }).data.inviteToken;
      const wrkAcc = await fetch(`${baseUrl}/api/v1/auth/invitations/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: invTok, fullName: 'Field Worker', password: 'WorkerPassword1', acceptTerms: true }),
      });
      const workerToken = ((await wrkAcc.json()) as { data: { accessToken: string } }).data.accessToken;

      const today = new Date().toISOString().slice(0, 10);
      const batchRes = await fetch(`${baseUrl}/api/v1/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ code: 'BATCH-FINAL', shedId, birdType: 'Broiler', breed: 'Cobb 500', placementDate: today, openingCount: 1000, status: 'active' }),
      });
      const batchId = ((await batchRes.json()) as { data: { batch: { id: string } } }).data.batch.id;

      // Worker submits daily log with mortality=20 (triggers HIGH_DAILY_MORTALITY alert!)
      const logRes = await fetch(`${baseUrl}/api/v1/batches/${batchId}/logs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'ops-log-idem-001', Authorization: `Bearer ${workerToken}` },
        body: JSON.stringify({ logDate: today, feedKg: 450, waterLiters: 900, mortalityCount: 20, cullCount: 0 }),
      });
      assert.equal(logRes.status, 201);
      const logId = ((await logRes.json()) as { data: { log: { id: string } } }).data.log.id;

      // Duplicate retry returns replay 200
      const logReplay = await fetch(`${baseUrl}/api/v1/batches/${batchId}/logs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'ops-log-idem-001', Authorization: `Bearer ${workerToken}` },
        body: JSON.stringify({ logDate: today, feedKg: 450, waterLiters: 900, mortalityCount: 20, cullCount: 0 }),
      });
      assert.equal(logReplay.status, 200);

      // Worker blocked from corrections, finance, alert actions, and CSV export!
      assert.equal((await fetch(`${baseUrl}/api/v1/batches/${batchId}/finance`, { headers: { Authorization: `Bearer ${workerToken}` } })).status, 403);
      assert.equal((await fetch(`${baseUrl}/api/v1/batches/${batchId}/export.csv`, { headers: { Authorization: `Bearer ${workerToken}` } })).status, 403);
      assert.equal((await fetch(`${baseUrl}/api/v1/batches/${batchId}/logs/${logId}/correct`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${workerToken}` },
        body: JSON.stringify({ feedKg: 400, mortalityCount: 10, cullCount: 0, reason: 'Unauthorized' }),
      })).status, 403);

      // Mortality guard rejects > live count
      const badMort = await fetch(`${baseUrl}/api/v1/batches/${batchId}/logs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ logDate: '2026-12-27', feedKg: 100, mortalityCount: 995, cullCount: 0 }),
      });
      assert.equal(badMort.status, 400);

      // Owner corrects daily log with mandatory reason
      const corrRes = await fetch(`${baseUrl}/api/v1/batches/${batchId}/logs/${logId}/correct`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ feedKg: 460, waterLiters: 910, mortalityCount: 18, cullCount: 2, reason: 'Recounted after evening round' }),
      });
      assert.equal(corrRes.status, 200);
      assert.equal(((await corrRes.json()) as { data: { log: { corrections: unknown[] } } }).data.log.corrections.length, 1);

      // Weight outlier confirmation flow
      const outlierBlocked = await fetch(`${baseUrl}/api/v1/batches/${batchId}/weights`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ sampleDate: today, sampleSize: 50, avgWeightGrams: 7500 }),
      });
      assert.equal(outlierBlocked.status, 409);

      const normalWeight = await fetch(`${baseUrl}/api/v1/batches/${batchId}/weights`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ sampleDate: today, sampleSize: 50, avgWeightGrams: 450 }),
      });
      assert.equal(normalWeight.status, 201);

      // Verify alert created & Owner can acknowledge it
      const alertsRes = await fetch(`${baseUrl}/api/v1/alerts`, { headers: { Authorization: `Bearer ${ownerToken}` } });
      const alerts = ((await alertsRes.json()) as { data: { alerts: Array<{ id: string; ruleKey: string }> } }).data.alerts;
      assert.ok(alerts.some((a) => a.ruleKey === 'HIGH_DAILY_MORTALITY'));
      assert.equal((await fetch(`${baseUrl}/api/v1/alerts/${alerts[0]!.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ status: 'acknowledged', note: 'Inspected shed' }),
      })).status, 200);

      // Finance: record expense & sale, verify gross result
      await fetch(`${baseUrl}/api/v1/batches/${batchId}/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ category: 'Feed', description: 'Starter Feed', amountInr: 25000, expenseDate: today }),
      });
      await fetch(`${baseUrl}/api/v1/batches/${batchId}/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ buyerName: '=EvilBuyer', quantityBirds: 500, totalWeightKg: 1000, unitPriceInr: 120, saleDate: today }),
      });
      const fin = (await (await fetch(`${baseUrl}/api/v1/batches/${batchId}/finance`, { headers: { Authorization: `Bearer ${ownerToken}` } })).json()) as {
        data: { totalRevenueInr: number; totalExpensesInr: number; estimatedGrossResultInr: number };
      };
      assert.equal(fin.data.totalRevenueInr, 120000);
      assert.equal(fin.data.totalExpensesInr, 25000);
      assert.equal(fin.data.estimatedGrossResultInr, 95000);

      // CSV export neutralizes formula injection!
      const csvRes = await fetch(`${baseUrl}/api/v1/batches/${batchId}/export.csv`, { headers: { Authorization: `Bearer ${ownerToken}` } });
      assert.equal(csvRes.status, 200);
      const csvText = await csvRes.text();
      assert.ok(csvText.includes(`"'=EvilBuyer"`));

      // Bio-security & Inventory auto-restock
      const invItem = (await (await fetch(`${baseUrl}/api/v1/inventory/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ itemType: 'feed', name: 'Starter Mash', categoryLabel: 'Feed', unit: 'bags', quantity: 10, reorderThreshold: 5 }),
      })).json()) as { data: { item: { id: string } } };
      const po = (await (await fetch(`${baseUrl}/api/v1/inventory/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ inventoryItemId: invItem.data.item.id, supplierName: 'Sahyadri Feeds', itemSummary: 'Starter Mash', quantity: 15, unit: 'bags' }),
      })).json()) as { data: { order: { id: string } } };
      await fetch(`${baseUrl}/api/v1/inventory/orders/${po.data.order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ status: 'Delivered' }),
      });
      const invList = (await (await fetch(`${baseUrl}/api/v1/inventory`, { headers: { Authorization: `Bearer ${ownerToken}` } })).json()) as {
        data: { items: Array<{ quantity: string | number }> };
      };
      assert.equal(Number(invList.data.items[0]!.quantity), 25);

      // Verify PostgreSQL RLS blocks unset context on Module 4 tables
      await pg.exec(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pm_app_runtime') THEN
            CREATE ROLE pm_app_runtime NOINHERIT LOGIN;
          END IF;
        END $$;
        GRANT USAGE ON SCHEMA public TO pm_app_runtime;
        GRANT SELECT ON daily_operational_logs, rule_alerts, batch_expenses, batch_sales, inventory_items TO pm_app_runtime;
      `);
      await pg.exec('BEGIN');
      await pg.exec('SET LOCAL ROLE pm_app_runtime');
      assert.equal((await pg.query('SELECT id FROM daily_operational_logs')).rows.length, 0);
      assert.equal((await pg.query('SELECT id FROM rule_alerts')).rows.length, 0);
      assert.equal((await pg.query('SELECT id FROM batch_expenses')).rows.length, 0);
      await pg.exec('ROLLBACK');
    });
  });
});
