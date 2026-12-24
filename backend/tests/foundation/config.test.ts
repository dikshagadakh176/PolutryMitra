import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConfigValidationError, loadConfig, redactDatabaseUrl } from '../../src/config/env.js';

const VALID_DB_URL = 'postgresql://user:secret-pass@localhost:5432/poultrymitra_dev';

describe('loadConfig', () => {
  it('applies documented development defaults when optional values are omitted', () => {
    const config = loadConfig({ DATABASE_URL: VALID_DB_URL });

    assert.equal(config.nodeEnv, 'development');
    assert.equal(config.isProduction, false);
    assert.equal(config.host, '0.0.0.0');
    assert.equal(config.port, 4000);
    assert.equal(config.apiPrefix, '/api/v1');
    assert.equal(config.logLevel, 'info');
    assert.equal(config.database.ssl, false);
    assert.equal(config.database.poolMax, 10);
    assert.equal(config.database.requiredOnBoot, false);
    assert.deepEqual(config.corsOrigins, ['http://localhost:3000', 'http://127.0.0.1:3000']);
  });

  it('normalizes API_PREFIX and forces database.requiredOnBoot in production', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      PORT: '8080',
      API_PREFIX: 'api/v2/',
      CORS_ORIGINS: 'https://app.poultrymitra.in, https://admin.poultrymitra.in',
      DATABASE_URL: VALID_DB_URL,
      DATABASE_SSL: 'true',
      DATABASE_REQUIRED_ON_BOOT: 'false',
      TRUST_PROXY: '1',
    });

    assert.equal(config.isProduction, true);
    assert.equal(config.port, 8080);
    assert.equal(config.apiPrefix, '/api/v2');
    assert.equal(config.trustProxy, true);
    assert.equal(config.database.ssl, true);
    assert.equal(config.database.requiredOnBoot, true);
    assert.deepEqual(config.corsOrigins, [
      'https://app.poultrymitra.in',
      'https://admin.poultrymitra.in',
    ]);
  });

  it('throws ConfigValidationError when DATABASE_URL is missing or invalid', () => {
    assert.throws(
      () => loadConfig({}),
      (error: unknown) => {
        assert.ok(error instanceof ConfigValidationError);
        assert.ok(error.issues.some((issue) => issue.startsWith('DATABASE_URL:')));
        return true;
      },
    );

    assert.throws(
      () => loadConfig({ DATABASE_URL: 'mysql://localhost:3306/app' }),
      (error: unknown) => {
        assert.ok(error instanceof ConfigValidationError);
        assert.ok(error.issues.some((issue) => issue.includes('postgres://')));
        return true;
      },
    );
  });

  it('rejects wildcard CORS origins in production', () => {
    assert.throws(
      () =>
        loadConfig({
          NODE_ENV: 'production',
          CORS_ORIGINS: '*',
          DATABASE_URL: VALID_DB_URL,
        }),
      (error: unknown) => {
        assert.ok(error instanceof ConfigValidationError);
        assert.ok(error.issues.some((issue) => issue.includes('Wildcard "*"')));
        return true;
      },
    );
  });

  it('rejects invalid PORT values and root "/" API_PREFIX', () => {
    assert.throws(() => loadConfig({ DATABASE_URL: VALID_DB_URL, PORT: '70000' }), ConfigValidationError);
    assert.throws(() => loadConfig({ DATABASE_URL: VALID_DB_URL, API_PREFIX: '/' }), ConfigValidationError);
  });
});

describe('redactDatabaseUrl', () => {
  it('masks database passwords before logging', () => {
    assert.equal(
      redactDatabaseUrl(VALID_DB_URL),
      'postgresql://user:***@localhost:5432/poultrymitra_dev',
    );
    assert.equal(redactDatabaseUrl('not-a-url'), '[invalid-database-url]');
  });
});
