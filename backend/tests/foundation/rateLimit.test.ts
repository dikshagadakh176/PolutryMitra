import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { createRateLimiter } from '../../src/middleware/rateLimit.js';
import { createMockHealthDatabase, createSilentLogger, createTestConfig, withTestServer } from './helpers.js';

describe('rate limit middleware', () => {
  it('returns 429 RATE_LIMITED with Retry-After once window limit is exceeded', async () => {
    const app = createApp({
      config: createTestConfig(),
      logger: createSilentLogger(),
      database: createMockHealthDatabase(async () => ({ connected: true })),
      configureRoutes: (apiRouter) => {
        apiRouter.get(
          '/limited',
          createRateLimiter({ windowMs: 60_000, maxRequests: 2 }),
          (_req, res) => {
            res.status(200).json({ ok: true });
          },
        );
      },
    });

    await withTestServer(app, async (baseUrl) => {
      const r1 = await fetch(`${baseUrl}/api/v1/limited`);
      const r2 = await fetch(`${baseUrl}/api/v1/limited`);
      const r3 = await fetch(`${baseUrl}/api/v1/limited`);

      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.equal(r3.status, 429);
      assert.ok(Number(r3.headers.get('retry-after')) >= 1);

      const body = (await r3.json()) as { success: boolean; error: { code: string } };
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'RATE_LIMITED');
    });
  });
});
