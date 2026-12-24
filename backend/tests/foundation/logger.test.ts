import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLogger } from '../../src/common/logger.js';

describe('createLogger', () => {
  it('filters log entries below configured level and outputs structured JSON', () => {
    const entries: Array<Record<string, unknown>> = [];
    const logger = createLogger({
      level: 'warn',
      service: 'test-service',
      sink: (line) => {
        entries.push(JSON.parse(line) as Record<string, unknown>);
      },
    });

    logger.debug('debug ignored');
    logger.info('info ignored');
    logger.warn('warning emitted', { code: 'TEST_WARN' });
    logger.error('error emitted');

    assert.equal(entries.length, 2);
    assert.equal(entries[0]?.level, 'warn');
    assert.equal(entries[0]?.service, 'test-service');
    assert.equal(entries[0]?.message, 'warning emitted');
    assert.equal(entries[0]?.code, 'TEST_WARN');
    assert.equal(typeof entries[0]?.timestamp, 'string');
    assert.equal(entries[1]?.level, 'error');
  });

  it('redacts sensitive metadata fields and preserves child bindings', () => {
    const entries: Array<Record<string, unknown>> = [];
    const logger = createLogger({
      level: 'info',
      service: 'test-service',
      sink: (line) => {
        entries.push(JSON.parse(line) as Record<string, unknown>);
      },
    }).child({ requestId: 'req-123' });

    logger.info('auth attempt', {
      password: 'plain-password',
      nested: {
        authorization: 'Bearer secret',
        safeField: 'visible',
      },
    });

    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.requestId, 'req-123');
    assert.equal(entries[0]?.password, '[REDACTED]');
    assert.deepEqual(entries[0]?.nested, {
      authorization: '[REDACTED]',
      safeField: 'visible',
    });
  });

  it('serializes Error objects cleanly without dropping message', () => {
    const entries: Array<Record<string, unknown>> = [];
    const logger = createLogger({
      level: 'error',
      service: 'test-service',
      sink: (line) => {
        entries.push(JSON.parse(line) as Record<string, unknown>);
      },
    });

    logger.error('failure', { error: new Error('boom') });
    const errorField = entries[0]?.error as Record<string, unknown>;
    assert.equal(errorField.name, 'Error');
    assert.equal(errorField.message, 'boom');
  });
});
