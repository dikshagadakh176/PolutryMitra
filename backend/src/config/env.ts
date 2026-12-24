import { z } from 'zod';

export type NodeEnv = 'development' | 'test' | 'production';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

const booleanStringSchema = z
  .union([z.boolean(), z.string()])
  .transform((value, ctx) => {
    if (typeof value === 'boolean') {
      return value;
    }
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
      return true;
    }
    if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === '') {
      return false;
    }
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Invalid boolean value "${value}". Expected true or false.`,
    });
    return z.NEVER;
  });

const apiPrefixSchema = z
  .string()
  .trim()
  .min(1, 'API_PREFIX cannot be empty')
  .transform((value) => {
    const withLeadingSlash = value.startsWith('/') ? value : `/${value}`;
    return withLeadingSlash.length > 1 ? withLeadingSlash.replace(/\/+$/, '') : withLeadingSlash;
  })
  .refine((value) => value !== '/', {
    message: 'API_PREFIX must not be "/" so foundation probes remain separate from versioned API routes.',
  });

const databaseUrlSchema = z
  .string({ required_error: 'DATABASE_URL is required' })
  .trim()
  .min(1, 'DATABASE_URL is required')
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:';
      } catch {
        return false;
      }
    },
    { message: 'DATABASE_URL must be a valid postgres:// or postgresql:// connection URL' },
  );

const corsOriginsSchema = z
  .string()
  .optional()
  .transform((value) => {
    if (!value || value.trim() === '') {
      return ['http://localhost:3000', 'http://127.0.0.1:3000'];
    }
    return value
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  })
  .refine((origins) => origins.every((origin) => origin === '*' || isValidHttpOrigin(origin)), {
    message: 'CORS_ORIGINS must contain valid http:// or https:// origins separated by commas',
  });

function isValidHttpOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().trim().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  SERVICE_NAME: z.string().trim().min(1).default('poultrymitra-backend'),
  API_PREFIX: apiPrefixSchema.default('/api/v1'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).optional(),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(10000),
  TRUST_PROXY: booleanStringSchema.default(false),
  CORS_ORIGINS: corsOriginsSchema,
  DATABASE_URL: databaseUrlSchema,
  DATABASE_SSL: booleanStringSchema.default(false),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),
  DATABASE_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).default(5000),
  DATABASE_REQUIRED_ON_BOOT: booleanStringSchema.optional(),
});

export interface DatabaseConfig {
  url: string;
  ssl: boolean;
  poolMax: number;
  idleTimeoutMs: number;
  connectionTimeoutMs: number;
  requiredOnBoot: boolean;
}

export interface AppConfig {
  nodeEnv: NodeEnv;
  isProduction: boolean;
  host: string;
  port: number;
  serviceName: string;
  apiPrefix: string;
  logLevel: LogLevel;
  shutdownTimeoutMs: number;
  trustProxy: boolean;
  corsOrigins: string[];
  database: DatabaseConfig;
}

export class ConfigValidationError extends Error {
  public readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid backend configuration:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`);
    this.name = 'ConfigValidationError';
    this.issues = issues;
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : 'env';
      return `${path}: ${issue.message}`;
    });
    throw new ConfigValidationError(issues);
  }

  const parsed = result.data;
  const isProduction = parsed.NODE_ENV === 'production';

  if (isProduction && parsed.CORS_ORIGINS.includes('*')) {
    throw new ConfigValidationError([
      'CORS_ORIGINS: Wildcard "*" is not allowed when NODE_ENV=production.',
    ]);
  }

  const defaultLogLevel: LogLevel = parsed.NODE_ENV === 'test' ? 'silent' : 'info';

  return Object.freeze({
    nodeEnv: parsed.NODE_ENV,
    isProduction,
    host: parsed.HOST,
    port: parsed.PORT,
    serviceName: parsed.SERVICE_NAME,
    apiPrefix: parsed.API_PREFIX,
    logLevel: parsed.LOG_LEVEL ?? defaultLogLevel,
    shutdownTimeoutMs: parsed.SHUTDOWN_TIMEOUT_MS,
    trustProxy: parsed.TRUST_PROXY,
    corsOrigins: parsed.CORS_ORIGINS,
    database: Object.freeze({
      url: parsed.DATABASE_URL,
      ssl: parsed.DATABASE_SSL,
      poolMax: parsed.DATABASE_POOL_MAX,
      idleTimeoutMs: parsed.DATABASE_IDLE_TIMEOUT_MS,
      connectionTimeoutMs: parsed.DATABASE_CONNECTION_TIMEOUT_MS,
      requiredOnBoot: isProduction ? true : (parsed.DATABASE_REQUIRED_ON_BOOT ?? false),
    }),
  });
}

export function redactDatabaseUrl(databaseUrl: string): string {
  try {
    const parsed = new URL(databaseUrl);
    if (parsed.password) {
      parsed.password = '***';
    }
    return parsed.toString();
  } catch {
    return '[invalid-database-url]';
  }
}
