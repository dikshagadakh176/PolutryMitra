import { Router, type NextFunction, type Request, type Response } from 'express';
import { ServiceUnavailableError } from '../common/errors.js';
import { sendSuccess } from '../common/response.js';
import type { AppConfig } from '../config/env.js';
import type { DatabaseClient } from '../database/client.js';

export interface HealthRouterDependencies {
  config: AppConfig;
  database: Pick<DatabaseClient, 'checkConnection'>;
}

export function createHealthRouter(deps: HealthRouterDependencies): Router {
  const router = Router();

  router.get('/health', (_req: Request, res: Response) => {
    sendSuccess(res, {
      status: 'ok',
      service: deps.config.serviceName,
      environment: deps.config.nodeEnv,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/health/ready', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const dbStatus = await deps.database.checkConnection();
      if (!dbStatus.connected) {
        next(
          new ServiceUnavailableError('Database is not ready', 'DATABASE_UNAVAILABLE', {
            database: {
              status: 'disconnected',
              ...(dbStatus.latencyMs !== undefined ? { latencyMs: dbStatus.latencyMs } : {}),
            },
          }),
        );
        return;
      }

      sendSuccess(res, {
        status: 'ready',
        service: deps.config.serviceName,
        environment: deps.config.nodeEnv,
        timestamp: new Date().toISOString(),
        checks: {
          database: {
            status: 'connected',
            ...(dbStatus.latencyMs !== undefined ? { latencyMs: dbStatus.latencyMs } : {}),
          },
        },
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
