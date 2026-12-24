import type { LogLevel } from '../config/env.js';

const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 99,
};

const SENSITIVE_KEY_PATTERN = /(password|secret|token|authorization|cookie|api[-_]?key|database_url)/i;

export type LogMeta = Record<string, unknown>;

export interface Logger {
  debug(message: string, meta?: LogMeta): void;
  info(message: string, meta?: LogMeta): void;
  warn(message: string, meta?: LogMeta): void;
  error(message: string, meta?: LogMeta): void;
  child(bindings: LogMeta): Logger;
}

export interface CreateLoggerOptions {
  level: LogLevel;
  service: string;
  baseBindings?: LogMeta;
  sink?: (line: string, level: Exclude<LogLevel, 'silent'>) => void;
}

function sanitizeValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value instanceof Error) {
    const serialized: Record<string, unknown> = {
      name: value.name,
      message: value.message,
    };
    if (value.stack) {
      serialized.stack = value.stack;
    }
    return serialized;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, seen));
  }

  if (typeof value === 'object' && value !== null) {
    if (seen.has(value)) {
      return '[Circular]';
    }
    seen.add(value);

    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        output[key] = '[REDACTED]';
      } else {
        output[key] = sanitizeValue(entry, seen);
      }
    }
    return output;
  }

  return value;
}

function defaultSink(line: string, level: Exclude<LogLevel, 'silent'>): void {
  if (level === 'error' || level === 'warn') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export function createLogger(options: CreateLoggerOptions): Logger {
  const minWeight = LOG_LEVEL_WEIGHT[options.level];
  const sink = options.sink ?? defaultSink;
  const baseBindings = options.baseBindings ?? {};

  function write(level: Exclude<LogLevel, 'silent'>, message: string, meta?: LogMeta): void {
    if (LOG_LEVEL_WEIGHT[level] < minWeight) {
      return;
    }

    const sanitizedBindings = sanitizeValue(baseBindings) as LogMeta;
    const sanitizedMeta = meta ? (sanitizeValue(meta) as LogMeta) : undefined;

    const record: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      service: options.service,
      message,
      ...sanitizedBindings,
      ...(sanitizedMeta ?? {}),
    };

    sink(JSON.stringify(record), level);
  }

  return {
    debug: (message, meta) => write('debug', message, meta),
    info: (message, meta) => write('info', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    error: (message, meta) => write('error', message, meta),
    child: (bindings) =>
      createLogger({
        level: options.level,
        service: options.service,
        sink,
        baseBindings: {
          ...baseBindings,
          ...bindings,
        },
      }),
  };
}
