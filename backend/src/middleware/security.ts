import cors, { type CorsOptions } from 'cors';
import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { AppError } from '../common/errors.js';
import type { AppConfig } from '../config/env.js';

export function createSecurityMiddleware(config: AppConfig): RequestHandler[] {
  const allowAllOrigins = config.corsOrigins.includes('*');
  const allowedOrigins = new Set(config.corsOrigins);

  const corsOptions: CorsOptions = {
    origin(origin, callback) {
      if (!origin || allowAllOrigins || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(
        new AppError({
          message: `Origin "${origin}" is not allowed by CORS policy`,
          statusCode: 403,
          code: 'CORS_ORIGIN_DENIED',
        }),
      );
    },
    credentials: !allowAllOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key'],
    exposedHeaders: ['X-Request-Id'],
  };
  const helmetMiddleware = helmet as unknown as () => RequestHandler;

return [helmetMiddleware(), cors(corsOptions)];
}
