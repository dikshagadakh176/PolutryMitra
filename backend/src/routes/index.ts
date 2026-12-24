import { Router, type Express } from 'express';
import type { AppConfig } from '../config/env.js';
import type { DatabaseClient } from '../database/client.js';
import { createHealthRouter } from './health.routes.js';

export interface RouteDependencies {
  config: AppConfig;
  database: Pick<DatabaseClient, 'checkConnection'>;
}

export function registerRoutes(app: Express, deps: RouteDependencies): Router {
  // Infrastructure probes live at root so orchestrators can check liveness/readiness directly.
  app.use('/', createHealthRouter(deps));

  // Versioned API router where future business modules will be registered one by one.
  const apiRouter = Router();
  app.use(deps.config.apiPrefix, apiRouter);

  return apiRouter;
}
