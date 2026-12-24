import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError, isJsonSyntaxError, NotFoundError } from '../common/errors.js';
import type { Logger } from '../common/logger.js';
import { sendError } from '../common/response.js';

export const notFoundHandler: RequestHandler = (req: Request, _res: Response, next: NextFunction): void => {
  next(new NotFoundError(`Route ${req.method} ${req.originalUrl || req.url} not found`));
};

export function createErrorHandler(fallbackLogger: Logger): ErrorRequestHandler {
  return (err: unknown, req: Request, res: Response, next: NextFunction): void => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const requestLogger: Logger =
      res.locals.logger && typeof res.locals.logger.error === 'function'
        ? (res.locals.logger as Logger)
        : fallbackLogger;

    if (isJsonSyntaxError(err)) {
      requestLogger.warn('Malformed JSON request body', {
        method: req.method,
        path: req.originalUrl || req.url,
      });
      sendError(res, {
        statusCode: 400,
        code: 'INVALID_JSON',
        message: 'Request body contains invalid JSON',
      });
      return;
    }

    if (err instanceof AppError) {
      const logMeta = {
        code: err.code,
        statusCode: err.statusCode,
        method: req.method,
        path: req.originalUrl || req.url,
        ...(err.statusCode >= 500 ? { error: err } : {}),
      };

      if (err.statusCode >= 500) {
        requestLogger.error(err.message, logMeta);
      } else {
        requestLogger.warn(err.message, logMeta);
      }

      sendError(res, {
        statusCode: err.statusCode,
        code: err.code,
        message: err.message,
        details: err.details,
      });
      return;
    }

    requestLogger.error('Unhandled application error', {
      method: req.method,
      path: req.originalUrl || req.url,
      error: err,
    });

    sendError(res, {
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred',
    });
  };
}
