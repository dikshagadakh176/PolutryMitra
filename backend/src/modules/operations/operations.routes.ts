import { Router, type Request, type Response } from 'express';
import { sendSuccess } from '../../common/response.js';
import type { AppConfig } from '../../config/env.js';
import type { DatabaseClient } from '../../database/client.js';
import { createAuthenticateMiddleware, getAuthContext } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import type { RequestMetadata } from '../auth/auth.types.js';
import { requirePermission } from '../tenants/rbac.js';
import {
  actionAlertSchema,
  correctDailyLogSchema,
  createDailyLogSchema,
  createExpenseSchema,
  createHealthEventSchema,
  createInventoryItemSchema,
  createPurchaseOrderSchema,
  createSaleSchema,
  createSanitationTaskSchema,
  createVaccinationSchema,
  createVisitorSchema,
  createWeightSampleSchema,
  toggleSanitationTaskSchema,
  updateInventoryQuantitySchema,
  updatePurchaseOrderStatusSchema,
} from './operations.schema.js';
import { OperationsService } from './operations.service.js';
import type { AlertStatus } from './operations.types.js';

function getMeta(req: Request, res: Response): RequestMetadata {
  return {
    requestId: typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined,
    ipAddress: req.ip || req.socket.remoteAddress || undefined,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
  };
}

export interface OperationsRouterDependencies {
  config: AppConfig;
  database: DatabaseClient;
}

export function createBatchOperationsRouter(deps: OperationsRouterDependencies): Router {
  const router = Router({ mergeParams: true });
  const service = new OperationsService(deps.database);
  const authenticate = createAuthenticateMiddleware(deps.config, deps.database);

  // Batch summary, metrics & completeness
  router.get('/summary', authenticate, requirePermission('batch:read'), async (req, res, next) => {
    try {
      const data = await service.getBatchSummary(getAuthContext(res.locals), String(req.params.batchId ?? ''));
      sendSuccess(res, data, 200);
    } catch (e) { next(e); }
  });

  // Daily operational logs & audited corrections
  router.get('/logs', authenticate, requirePermission('batch:read'), async (req, res, next) => {
    try {
      const logs = await service.listDailyLogs(getAuthContext(res.locals), String(req.params.batchId ?? ''));
      sendSuccess(res, { logs }, 200);
    } catch (e) { next(e); }
  });

  router.post('/logs', authenticate, requirePermission('daily_log:write'), validateBody(createDailyLogSchema), async (req, res, next) => {
    try {
      const headerKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
      const { log, idempotentReplay } = await service.submitDailyLog(
        getAuthContext(res.locals),
        String(req.params.batchId ?? ''),
        req.body,
        headerKey,
        getMeta(req, res),
      );
      if (idempotentReplay) res.setHeader('X-Idempotent-Replay', 'true');
      sendSuccess(res, { log, idempotentReplay }, idempotentReplay ? 200 : 201);
    } catch (e) { next(e); }
  });

  router.patch('/logs/:logId/correct', authenticate, requirePermission('daily_log:correct'), validateBody(correctDailyLogSchema), async (req, res, next) => {
    try {
      const log = await service.correctDailyLog(
        getAuthContext(res.locals),
        String(req.params.batchId ?? ''),
        String(req.params.logId ?? ''),
        req.body,
        getMeta(req, res),
      );
      sendSuccess(res, { log }, 200);
    } catch (e) { next(e); }
  });

  // Weight samples
  router.get('/weights', authenticate, requirePermission('batch:read'), async (req, res, next) => {
    try {
      const weights = await service.listWeightSamples(getAuthContext(res.locals), String(req.params.batchId ?? ''));
      sendSuccess(res, { weights }, 200);
    } catch (e) { next(e); }
  });

  router.post('/weights', authenticate, requirePermission('daily_log:write'), validateBody(createWeightSampleSchema), async (req, res, next) => {
    try {
      const weight = await service.addWeightSample(
        getAuthContext(res.locals),
        String(req.params.batchId ?? ''),
        req.body,
        getMeta(req, res),
      );
      sendSuccess(res, { weight }, 201);
    } catch (e) { next(e); }
  });

  // Health events & vaccination logs
  router.get('/health-events', authenticate, requirePermission('batch:read'), async (req, res, next) => {
    try {
      const events = await service.listHealthEvents(getAuthContext(res.locals), String(req.params.batchId ?? ''));
      sendSuccess(res, { events }, 200);
    } catch (e) { next(e); }
  });

  router.post('/health-events', authenticate, requirePermission('daily_log:write'), validateBody(createHealthEventSchema), async (req, res, next) => {
    try {
      const event = await service.createHealthEvent(
        getAuthContext(res.locals),
        String(req.params.batchId ?? ''),
        req.body,
        getMeta(req, res),
      );
      sendSuccess(res, { event }, 201);
    } catch (e) { next(e); }
  });

  router.get('/vaccinations', authenticate, requirePermission('batch:read'), async (req, res, next) => {
    try {
      const vaccinations = await service.listVaccinations(getAuthContext(res.locals), String(req.params.batchId ?? ''));
      sendSuccess(res, { vaccinations }, 200);
    } catch (e) { next(e); }
  });

  router.post('/vaccinations', authenticate, requirePermission('daily_log:write'), validateBody(createVaccinationSchema), async (req, res, next) => {
    try {
      const vaccination = await service.createVaccination(
        getAuthContext(res.locals),
        String(req.params.batchId ?? ''),
        req.body,
        getMeta(req, res),
      );
      sendSuccess(res, { vaccination }, 201);
    } catch (e) { next(e); }
  });

  // Finance (strictly denied to Worker & Advisor)
  router.get('/finance', authenticate, requirePermission('finance:read'), async (req, res, next) => {
    try {
      const finance = await service.getBatchFinance(getAuthContext(res.locals), String(req.params.batchId ?? ''));
      sendSuccess(res, finance, 200);
    } catch (e) { next(e); }
  });

  router.post('/expenses', authenticate, requirePermission('finance:write'), validateBody(createExpenseSchema), async (req, res, next) => {
    try {
      const expense = await service.addExpense(
        getAuthContext(res.locals),
        String(req.params.batchId ?? ''),
        req.body,
        getMeta(req, res),
      );
      sendSuccess(res, { expense }, 201);
    } catch (e) { next(e); }
  });

  router.post('/sales', authenticate, requirePermission('finance:write'), validateBody(createSaleSchema), async (req, res, next) => {
    try {
      const sale = await service.addSale(
        getAuthContext(res.locals),
        String(req.params.batchId ?? ''),
        req.body,
        getMeta(req, res),
      );
      sendSuccess(res, { sale }, 201);
    } catch (e) { next(e); }
  });

  // Safe CSV report export
  router.get('/export.csv', authenticate, requirePermission('report:export'), async (req, res, next) => {
    try {
      const { filename, csv } = await service.exportBatchCsv(
        getAuthContext(res.locals),
        String(req.params.batchId ?? ''),
        getMeta(req, res),
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(csv);
    } catch (e) { next(e); }
  });

  return router;
}

export function createAlertsRouter(deps: OperationsRouterDependencies): Router {
  const router = Router();
  const service = new OperationsService(deps.database);
  const authenticate = createAuthenticateMiddleware(deps.config, deps.database);

  router.get('/', authenticate, requirePermission('batch:read'), async (req, res, next) => {
    try {
      const sp = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        sp === 'open' || sp === 'acknowledged' || sp === 'actioned' || sp === 'dismissed'
          ? (sp as AlertStatus)
          : undefined;
      const alerts = await service.listAlerts(getAuthContext(res.locals), status);
      sendSuccess(res, { alerts }, 200);
    } catch (e) { next(e); }
  });

  router.post('/:alertId/action', authenticate, requirePermission('alert:action'), validateBody(actionAlertSchema), async (req, res, next) => {
    try {
      const alert = await service.actionAlert(
        getAuthContext(res.locals),
        String(req.params.alertId ?? ''),
        req.body,
        getMeta(req, res),
      );
      sendSuccess(res, { alert }, 200);
    } catch (e) { next(e); }
  });

  return router;
}

export function createBioSecurityRouter(deps: OperationsRouterDependencies): Router {
  const router = Router();
  const service = new OperationsService(deps.database);
  const authenticate = createAuthenticateMiddleware(deps.config, deps.database);

  router.get('/', authenticate, requirePermission('batch:read'), async (_req, res, next) => {
    try {
      const [bio, healthEvents, vaccinations] = await Promise.all([
        service.listBioSecurity(getAuthContext(res.locals)),
        service.listHealthEvents(getAuthContext(res.locals)),
        service.listVaccinations(getAuthContext(res.locals)),
      ]);
      sendSuccess(res, { ...bio, healthEvents, vaccinations }, 200);
    } catch (e) { next(e); }
  });

  router.post('/sanitation-tasks', authenticate, requirePermission('daily_log:write'), validateBody(createSanitationTaskSchema), async (req, res, next) => {
    try {
      const task = await service.createSanitationTask(getAuthContext(res.locals), req.body);
      sendSuccess(res, { task }, 201);
    } catch (e) { next(e); }
  });

  router.patch('/sanitation-tasks/:taskId', authenticate, requirePermission('daily_log:write'), validateBody(toggleSanitationTaskSchema), async (req, res, next) => {
    try {
      const task = await service.toggleSanitationTask(getAuthContext(res.locals), String(req.params.taskId ?? ''), req.body.completed);
      sendSuccess(res, { task }, 200);
    } catch (e) { next(e); }
  });

  router.post('/visitors', authenticate, requirePermission('daily_log:write'), validateBody(createVisitorSchema), async (req, res, next) => {
    try {
      const visitor = await service.createVisitor(getAuthContext(res.locals), req.body);
      sendSuccess(res, { visitor }, 201);
    } catch (e) { next(e); }
  });

  router.post('/visitors/:visitorId/checkout', authenticate, requirePermission('daily_log:write'), async (req, res, next) => {
    try {
      const visitor = await service.checkoutVisitor(getAuthContext(res.locals), String(req.params.visitorId ?? ''));
      sendSuccess(res, { visitor }, 200);
    } catch (e) { next(e); }
  });

  return router;
}

export function createInventoryRouter(deps: OperationsRouterDependencies): Router {
  const router = Router();
  const service = new OperationsService(deps.database);
  const authenticate = createAuthenticateMiddleware(deps.config, deps.database);

  router.get('/', authenticate, requirePermission('batch:read'), async (_req, res, next) => {
    try {
      const data = await service.listInventory(getAuthContext(res.locals));
      sendSuccess(res, data, 200);
    } catch (e) { next(e); }
  });

  router.post('/items', authenticate, requirePermission('shed:write'), validateBody(createInventoryItemSchema), async (req, res, next) => {
    try {
      const item = await service.createInventoryItem(getAuthContext(res.locals), req.body);
      sendSuccess(res, { item }, 201);
    } catch (e) { next(e); }
  });

  router.patch('/items/:itemId', authenticate, requirePermission('shed:write'), validateBody(updateInventoryQuantitySchema), async (req, res, next) => {
    try {
      const item = await service.updateInventoryQuantity(getAuthContext(res.locals), String(req.params.itemId ?? ''), req.body.quantity);
      sendSuccess(res, { item }, 200);
    } catch (e) { next(e); }
  });

  router.post('/orders', authenticate, requirePermission('shed:write'), validateBody(createPurchaseOrderSchema), async (req, res, next) => {
    try {
      const order = await service.createPurchaseOrder(getAuthContext(res.locals), req.body);
      sendSuccess(res, { order }, 201);
    } catch (e) { next(e); }
  });

  router.patch('/orders/:orderId', authenticate, requirePermission('shed:write'), validateBody(updatePurchaseOrderStatusSchema), async (req, res, next) => {
    try {
      const order = await service.updatePurchaseOrderStatus(getAuthContext(res.locals), String(req.params.orderId ?? ''), req.body.status);
      sendSuccess(res, { order }, 200);
    } catch (e) { next(e); }
  });

  return router;
}
