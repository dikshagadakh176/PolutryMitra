import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, redactDatabaseUrl } from '../config/env.js';
import { createLogger } from '../common/logger.js';
import { createDatabaseClient, type DatabaseClient } from './client.js';

export interface MigrationFile {
  filename: string;
  fullPath: string;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MIGRATIONS_DIR = path.join(currentDir, 'migrations');

const CREATE_MIGRATIONS_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    id SERIAL PRIMARY KEY,
    filename TEXT NOT NULL UNIQUE,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

export async function listMigrationFiles(migrationsDir = DEFAULT_MIGRATIONS_DIR): Promise<MigrationFile[]> {
  try {
    const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
      .map((entry) => ({
        filename: entry.name,
        fullPath: path.join(migrationsDir, entry.name),
      }))
      .sort((a, b) => a.filename.localeCompare(b.filename));
  } catch (error) {
    if (error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

export async function getAppliedMigrations(db: DatabaseClient): Promise<Set<string>> {
  const tableCheck = await db.query<{ exists: string | null }>(
    `SELECT to_regclass('public.schema_migrations') AS exists`,
  );
  if (!tableCheck.rows[0]?.exists) {
    return new Set<string>();
  }

  const rows = await db.query<{ filename: string }>(
    'SELECT filename FROM schema_migrations ORDER BY filename ASC',
  );
  return new Set(rows.rows.map((row) => row.filename));
}

export async function runMigrationsUp(
  db: DatabaseClient,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
): Promise<{ applied: string[]; skipped: number }> {
  await db.query(CREATE_MIGRATIONS_TABLE_SQL);
  const files = await listMigrationFiles(migrationsDir);
  const alreadyApplied = await getAppliedMigrations(db);
  const applied: string[] = [];

  for (const file of files) {
    if (alreadyApplied.has(file.filename)) {
      continue;
    }

    const sql = await fs.readFile(file.fullPath, 'utf8');
    await db.withTransaction(async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file.filename]);
    });
    applied.push(file.filename);
  }

  return {
    applied,
    skipped: files.length - applied.length,
  };
}

export async function getMigrationStatus(
  db: DatabaseClient,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
): Promise<{ applied: string[]; pending: string[] }> {
  const files = await listMigrationFiles(migrationsDir);
  const alreadyApplied = await getAppliedMigrations(db);
  const applied: string[] = [];
  const pending: string[] = [];

  for (const file of files) {
    if (alreadyApplied.has(file.filename)) {
      applied.push(file.filename);
    } else {
      pending.push(file.filename);
    }
  }

  return { applied, pending };
}

async function runCli(): Promise<void> {
  const command = process.argv[2] ?? 'up';
  if (command !== 'up' && command !== 'status') {
    throw new Error(`Unsupported migration command "${command}". Use "up" or "status".`);
  }

  const config = loadConfig();
  const logger = createLogger({ level: config.logLevel, service: `${config.serviceName}-migrate` });
  const db = createDatabaseClient(config.database, logger);

  try {
    logger.info('Starting database migration command', {
      command,
      database: redactDatabaseUrl(config.database.url),
    });

    if (command === 'up') {
      const result = await runMigrationsUp(db);
      logger.info('Migration run completed', result);
      return;
    }

    const status = await getMigrationStatus(db);
    logger.info('Migration status retrieved', status);
  } finally {
    await db.close();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  runCli().catch((error) => {
    process.stderr.write(`Migration command failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
