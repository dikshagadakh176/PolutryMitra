import { Router } from 'express';
import type { AppConfig } from '../../config/env.js';
import type { DatabaseClient } from '../../database/client.js';
import { createAuthenticateMiddleware } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { requirePermission } from './rbac.js';
import { TenantController } from './tenant.controller.js';
import {
  createShedSchema,
  revokeAdvisorSchema,
  switchTenantSchema,
  updateFarmProfileSchema,
  updateMemberSchema,
  updateShedSchema,
} from './tenant.schema.js';
import { TenantService } from './tenant.service.js';

export interface TenantRouterDependencies {
  config: AppConfig;
  database: DatabaseClient;
}

export function createTenantRouter(deps: TenantRouterDependencies): Router {
  const router = Router();
  const service = new TenantService(deps.database, deps.config);
  const controller = new TenantController(service);
  const authenticate = createAuthenticateMiddleware(deps.config, deps.database);

  // Tenant directory & server-verified active tenant switching
  router.get('/', authenticate, controller.listTenants);
  router.post('/switch', authenticate, validateBody(switchTenantSchema), controller.switchTenant);

  // Effective permissions
  router.get('/current/permissions', authenticate, controller.getPermissions);

  // Farm profile (FR-FARM-01)
  router.get('/current/farm', authenticate, requirePermission('farm:read'), controller.getFarmProfile);
  router.patch(
    '/current/farm',
    authenticate,
    requirePermission('farm:update'),
    validateBody(updateFarmProfileSchema),
    controller.updateFarmProfile,
  );

  // Memberships & RBAC management (FR-RBAC-01, FR-RBAC-03, FR-RBAC-04)
  router.get('/current/members', authenticate, requirePermission('team:read'), controller.listMembers);
  router.patch(
    '/current/members/:membershipId',
    authenticate,
    requirePermission('team:manage'),
    validateBody(updateMemberSchema),
    controller.updateMember,
  );
  router.post(
    '/current/members/:membershipId/revoke-advisor',
    authenticate,
    requirePermission('advisor:revoke'),
    validateBody(revokeAdvisorSchema),
    controller.revokeAdvisor,
  );

  // Tenant-scoped append-only audit trail
  router.get('/current/audit-events', authenticate, requirePermission('audit:read'), controller.listAuditEvents);

  return router;
}

export function createShedsRouter(deps: TenantRouterDependencies): Router {
  const router = Router();
  const service = new TenantService(deps.database, deps.config);
  const controller = new TenantController(service);
  const authenticate = createAuthenticateMiddleware(deps.config, deps.database);

  router.get('/', authenticate, requirePermission('shed:read'), controller.listSheds);
  router.get('/:shedId', authenticate, requirePermission('shed:read'), controller.getShed);
  router.post(
    '/',
    authenticate,
    requirePermission('shed:write'),
    validateBody(createShedSchema),
    controller.createShed,
  );
  router.patch(
    '/:shedId',
    authenticate,
    requirePermission('shed:write'),
    validateBody(updateShedSchema),
    controller.updateShed,
  );
  router.delete('/:shedId', authenticate, requirePermission('shed:delete'), controller.deleteShed);

  return router;
}
