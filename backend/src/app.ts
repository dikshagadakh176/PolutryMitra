import express, { type Express } from 'express';
import type { Logger } from './common/logger.js';
import type { AppConfig } from './config/env.js';
import type { DatabaseClient } from './database/client.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createRequestContextMiddleware } from './middleware/requestContext.js';
import { createSecurityMiddleware } from './middleware/security.js';
import { registerRoutes } from './routes/index.js';

export interface AppDependencies {
  config: AppConfig;
  logger: Logger;
  database: Pick<DatabaseClient, 'checkConnection'>;
  configureRoutes?: (apiRouter: ReturnType<typeof express.Router>) => void;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  if (deps.config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(createRequestContextMiddleware(deps.logger));
  app.use(...createSecurityMiddleware(deps.config));
  app.use(express.json({ limit: '1mb' }));

  const apiRouter = registerRoutes(app, {
    config: deps.config,
    database: deps.database,
  });

  if (deps.configureRoutes) {
    deps.configureRoutes(apiRouter);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));

  return app;
}
