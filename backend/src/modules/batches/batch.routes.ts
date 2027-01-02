import { Router } from 'express';
import type { AppConfig } from '../../config/env.js';
import type { DatabaseClient } from '../../database/client.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { requirePermission } from '../tenants/rbac.js';
import { BatchController } from './batch.controller.js';
import { createBatchSchema, transitionBatchSchema, updateBatchSchema } from './batch.schema.js';
import { BatchService } from './batch.service.js';

export interface BatchRouterDependencies {
  config: AppConfig;
  database: DatabaseClient;
}

export function createBatchesRouter(deps: BatchRouterDependencies): Router {
  const router = Router();
  const service = new BatchService(deps.database);
  const controller = new BatchController(service);
  const authenticate = createAuthenticateMiddleware(deps.config, deps.database);

  router.get('/', authenticate, requirePermission('batch:read'), controller.list);
  router.get('/:batchId', authenticate, requirePermission('batch:read'), controller.getOne);
  router.post(
    '/',
    authenticate,
    requirePermission('batch:write'),
    validateBody(createBatchSchema),
    controller.create,
  );
  router.patch(
    '/:batchId',
    authenticate,
    requirePermission('batch:write'),
    validateBody(updateBatchSchema),
    controller.update,
  );
  router.post(
    '/:batchId/transition',
    authenticate,
    requirePermission('batch:transition'),
    validateBody(transitionBatchSchema),
    controller.transition,
  );

  return router;
}
