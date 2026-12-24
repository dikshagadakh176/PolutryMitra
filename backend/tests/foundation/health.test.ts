import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { createSilentLogger, createTestConfig, withTestServer } from './helpers.js';

describe('health endpoints', () => {
  it('GET /health returns 200 with standard success envelope and request ID header', async () => {
    const app = createApp({
      config: createTestConfig(),
      logger: createSilentLogger(),
      database: {
        checkConnection: async () => ({ connected: true, latencyMs: 2 }),
      },
    });

    await withTestServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/health`, {
        headers: { 'X-Request-Id': 'req-health-check-1' },
      });
      const body = (await response.json()) as {
        success: boolean;
        data: { status: string; service: string; environment: string; uptimeSeconds: number; timestamp: string };
        meta: { requestId: string };
      };

      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-request-id'), 'req-health-check-1');
      assert.equal(response.headers.get('x-powered-by'), null);
      assert.equal(body.success, true);
      assert.equal(body.data.status, 'ok');
      assert.equal(body.data.service, 'poultrymitra-backend');
      assert.equal(body.data.environment, 'test');
      assert.equal(typeof body.data.uptimeSeconds, 'number');
      assert.equal(typeof body.data.timestamp, 'string');
      assert.equal(body.meta.requestId, 'req-health-check-1');
    });
  });

  it('GET /health/ready returns 200 when database check succeeds', async () => {
    const app = createApp({
      config: createTestConfig(),
      logger: createSilentLogger(),
      database: {
        checkConnection: async () => ({ connected: true, latencyMs: 4 }),
      },
    });

    await withTestServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/health/ready`);
      const body = (await response.json()) as {
        success: boolean;
        data: { status: string; checks: { database: { status: string; latencyMs: number } } };
        meta: { requestId: string };
      };

      assert.equal(response.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data.status, 'ready');
      assert.equal(body.data.checks.database.status, 'connected');
      assert.equal(body.data.checks.database.latencyMs, 4);
      assert.ok(body.meta.requestId.length > 0);
    });
  });

  it('GET /health/ready returns 503 with DATABASE_UNAVAILABLE when database check fails', async () => {
    const app = createApp({
      config: createTestConfig(),
      logger: createSilentLogger(),
      database: {
        checkConnection: async () => ({ connected: false, latencyMs: 12, error: 'ECONNREFUSED' }),
      },
    });

    await withTestServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/health/ready`);
      const body = (await response.json()) as {
        success: boolean;
        error: { code: string; message: string; details: { database: { status: string } } };
        meta: { requestId: string };
      };

      assert.equal(response.status, 503);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'DATABASE_UNAVAILABLE');
      assert.equal(body.error.details.database.status, 'disconnected');
      assert.ok(body.meta.requestId.length > 0);
    });
  });
});
