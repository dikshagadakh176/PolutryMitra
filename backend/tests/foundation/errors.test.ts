import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { BadRequestError } from '../../src/common/errors.js';
import { createSilentLogger, createTestConfig, withTestServer } from './helpers.js';

describe('error handling middleware', () => {
  it('returns standard 404 envelope for unknown routes including under API prefix', async () => {
    const app = createApp({
      config: createTestConfig(),
      logger: createSilentLogger(),
      database: { checkConnection: async () => ({ connected: true }) },
    });

    await withTestServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/v1/does-not-exist`);
      const body = (await response.json()) as {
        success: boolean;
        error: { code: string; message: string };
        meta: { requestId: string };
      };

      assert.equal(response.status, 404);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'NOT_FOUND');
      assert.match(body.error.message, /GET \/api\/v1\/does-not-exist not found/);
      assert.ok(body.meta.requestId.length > 0);
    });
  });

  it('maps AppError subclasses and masks unexpected internal errors', async () => {
    const app = createApp({
      config: createTestConfig(),
      logger: createSilentLogger(),
      database: { checkConnection: async () => ({ connected: true }) },
      configureRoutes: (apiRouter) => {
        apiRouter.get('/test-bad-request', (_req, _res, next) => {
          next(new BadRequestError('Invalid parameter', { field: 'limit' }));
        });
        apiRouter.get('/test-unexpected', (_req, _res, next) => {
          next(new Error('Sensitive internal failure details'));
        });
      },
    });

    await withTestServer(app, async (baseUrl) => {
      const badReqRes = await fetch(`${baseUrl}/api/v1/test-bad-request`);
      const badReqBody = (await badReqRes.json()) as {
        success: boolean;
        error: { code: string; message: string; details: { field: string } };
      };

      assert.equal(badReqRes.status, 400);
      assert.equal(badReqBody.success, false);
      assert.equal(badReqBody.error.code, 'BAD_REQUEST');
      assert.deepEqual(badReqBody.error.details, { field: 'limit' });

      const internalRes = await fetch(`${baseUrl}/api/v1/test-unexpected`);
      const internalBody = (await internalRes.json()) as {
        success: boolean;
        error: { code: string; message: string };
      };

      assert.equal(internalRes.status, 500);
      assert.equal(internalBody.success, false);
      assert.equal(internalBody.error.code, 'INTERNAL_SERVER_ERROR');
      assert.doesNotMatch(internalBody.error.message, /Sensitive internal failure/);
    });
  });

  it('returns 400 INVALID_JSON when request body contains malformed JSON', async () => {
    const app = createApp({
      config: createTestConfig(),
      logger: createSilentLogger(),
      database: { checkConnection: async () => ({ connected: true }) },
    });

    await withTestServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/v1/any`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid-json',
      });
      const body = (await response.json()) as {
        success: boolean;
        error: { code: string; message: string };
      };

      assert.equal(response.status, 400);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'INVALID_JSON');
    });
  });

  it('rejects disallowed CORS origins using standard error envelope', async () => {
    const app = createApp({
      config: createTestConfig({ CORS_ORIGINS: 'https://allowed.example.com' }),
      logger: createSilentLogger(),
      database: { checkConnection: async () => ({ connected: true }) },
    });

    await withTestServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/health`, {
        headers: { Origin: 'https://evil.example.com' },
      });
      const body = (await response.json()) as {
        success: boolean;
        error: { code: string };
      };

      assert.equal(response.status, 403);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'CORS_ORIGIN_DENIED');
    });
  });
});
