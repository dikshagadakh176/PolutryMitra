import crypto from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Logger } from '../common/logger.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

function resolveRequestId(headerValue: string | string[] | undefined): string {
  const candidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (candidate && REQUEST_ID_PATTERN.test(candidate.trim())) {
    return candidate.trim();
  }
  return crypto.randomUUID();
}

export function createRequestContextMiddleware(logger: Logger): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const requestId = resolveRequestId(req.headers['x-request-id']);
    const startTime = Date.now();
    const requestLogger = logger.child({ requestId });

    res.locals.requestId = requestId;
    res.locals.logger = requestLogger;
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      const durationMs = Date.now() - startTime;
      const meta = {
        method: req.method,
        path: req.originalUrl || req.url,
        statusCode: res.statusCode,
        durationMs,
      };

      if (res.statusCode >= 500) {
        requestLogger.error('HTTP request completed with server error', meta);
      } else if (res.statusCode >= 400) {
        requestLogger.warn('HTTP request completed with client error', meta);
      } else {
        requestLogger.info('HTTP request completed', meta);
      }
    });

    next();
  };
}
