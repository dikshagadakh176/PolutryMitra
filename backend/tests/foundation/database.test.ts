import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { buildPoolConfig, createDatabaseClient } from '../../src/database/client.js';
import { listMigrationFiles } from '../../src/database/migrate.js';
import { createSilentLogger, createTestConfig } from './helpers.js';

describe('database foundation', () => {
  it('builds pg pool config from centralized DatabaseConfig', () => {
    const config = createTestConfig({
      DATABASE_SSL: 'true',
      DATABASE_POOL_MAX: '20',
      DATABASE_IDLE_TIMEOUT_MS: '15000',
      DATABASE_CONNECTION_TIMEOUT_MS: '3000',
    });

    const poolConfig = buildPoolConfig(config.database);
    assert.equal(poolConfig.connectionString, config.database.url);
    assert.deepEqual(poolConfig.ssl, { rejectUnauthorized: true });
    assert.equal(poolConfig.max, 20);
    assert.equal(poolConfig.idleTimeoutMillis, 15000);
    assert.equal(poolConfig.connectionTimeoutMillis, 3000);
  });

  it('reports disconnected health after pool is closed without throwing', async () => {
    const config = createTestConfig();
    const db = createDatabaseClient(config.database, createSilentLogger());

    await db.close();
    await db.close(); // idempotent close

    const status = await db.checkConnection();
    assert.equal(status.connected, false);
    assert.equal(status.error, 'Database pool is closed');
  });

  it('returns empty array when migrations directory does not exist and sorts sql files deterministically', async () => {
    const missingDir = path.join(os.tmpdir(), `poultrymitra-missing-${Date.now()}`);
    assert.deepEqual(await listMigrationFiles(missingDir), []);

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'poultrymitra-migrations-'));
    try {
      await fs.writeFile(path.join(tempDir, '0002_second.sql'), 'SELECT 1;');
      await fs.writeFile(path.join(tempDir, '0001_first.sql'), 'SELECT 1;');
      await fs.writeFile(path.join(tempDir, 'notes.txt'), 'ignored');

      const files = await listMigrationFiles(tempDir);
      assert.deepEqual(
        files.map((file) => file.filename),
        ['0001_first.sql', '0002_second.sql'],
      );
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
});
