import { Pool, type PoolClient, type PoolConfig, type QueryResult, type QueryResultRow } from 'pg';
import type { DatabaseConfig } from '../config/env.js';
import type { Logger } from '../common/logger.js';

export interface DatabaseHealthStatus {
  connected: boolean;
  latencyMs?: number;
  error?: string;
}

export interface DatabaseClient {
  readonly pool: Pool;
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>>;
  withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T>;
  checkConnection(): Promise<DatabaseHealthStatus>;
  close(): Promise<void>;
}

export function buildPoolConfig(config: DatabaseConfig): PoolConfig {
  return {
    connectionString: config.url,
    ssl: config.ssl ? { rejectUnauthorized: true } : false,
    max: config.poolMax,
    idleTimeoutMillis: config.idleTimeoutMs,
    connectionTimeoutMillis: config.connectionTimeoutMs,
  };
}

export function createDatabaseClient(config: DatabaseConfig, logger: Logger): DatabaseClient {
  const pool = new Pool(buildPoolConfig(config));
  let closed = false;

  pool.on('error', (error) => {
    logger.error('Unexpected PostgreSQL pool client error', { error });
  });

  async function query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>> {
    return pool.query<T>(text, values);
  }

  async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        logger.error('Failed to rollback PostgreSQL transaction', { error: rollbackError });
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async function checkConnection(): Promise<DatabaseHealthStatus> {
    if (closed) {
      return {
        connected: false,
        error: 'Database pool is closed',
      };
    }

    const startTime = Date.now();
    try {
      await pool.query('SELECT 1');
      return {
        connected: true,
        latencyMs: Date.now() - startTime,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown database connection error';
      return {
        connected: false,
        latencyMs: Date.now() - startTime,
        error: message,
      };
    }
  }

  async function close(): Promise<void> {
    if (closed) {
      return;
    }
    closed = true;
    await pool.end();
  }

  return {
    pool,
    query,
    withTransaction,
    checkConnection,
    close,
  };
}
