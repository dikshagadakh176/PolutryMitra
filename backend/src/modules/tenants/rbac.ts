import type { RequestHandler } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../common/errors.js';
import type { AuthenticatedContext, RoleType } from '../auth/auth.types.js';

export type Permission =
  | 'farm:read'
  | 'farm:update'
  | 'shed:read'
  | 'shed:write'
  | 'shed:delete'
  | 'batch:read'
  | 'batch:write'
  | 'batch:transition'
  | 'batch:archive'
  | 'team:read'
  | 'team:manage'
  | 'advisor:revoke'
  | 'audit:read'
  | 'finance:read'
  | 'finance:write'
  | 'daily_log:write'
  | 'daily_log:correct'
  | 'alert:action'
  | 'report:export';

const ROLE_PERMISSIONS: Record<RoleType, readonly Permission[]> = {
  Owner: [
    'farm:read',
    'farm:update',
    'shed:read',
    'shed:write',
    'shed:delete',
    'batch:read',
    'batch:write',
    'batch:transition',
    'batch:archive',
    'team:read',
    'team:manage',
    'advisor:revoke',
    'audit:read',
    'finance:read',
    'finance:write',
    'daily_log:write',
    'daily_log:correct',
    'alert:action',
    'report:export',
  ],
  Manager: [
    'farm:read',
    'shed:read',
    'shed:write',
    'shed:delete',
    'batch:read',
    'batch:write',
    'batch:transition',
    'team:read',
    'audit:read',
    'finance:read',
    'finance:write',
    'daily_log:write',
    'daily_log:correct',
    'alert:action',
    'report:export',
  ],
  Worker: [
    'farm:read',
    'shed:read',
    'batch:read',
    'daily_log:write',
  ],
  Advisor: [
    'farm:read',
    'shed:read',
    'batch:read',
  ],
};

export function getPermissionsForRole(role: RoleType | null): Permission[] {
  if (!role) return [];
  return [...ROLE_PERMISSIONS[role]];
}

export function roleHasPermission(role: RoleType | null, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function requireActiveTenant(): RequestHandler {
  return (_req, res, next) => {
    const auth = res.locals.auth as AuthenticatedContext | undefined;
    if (!auth) {
      next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
      return;
    }
    if (!auth.activeTenantId || !auth.activeRole) {
      next(new ForbiddenError('No active farm workspace selected. Complete onboarding first.', 'TENANT_REQUIRED'));
      return;
    }
    next();
  };
}

export function requirePermission(permission: Permission): RequestHandler {
  return (_req, res, next) => {
    const auth = res.locals.auth as AuthenticatedContext | undefined;
    if (!auth) {
      next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
      return;
    }
    if (!auth.activeTenantId || !auth.activeRole) {
      next(new ForbiddenError('No active farm workspace selected.', 'TENANT_REQUIRED'));
      return;
    }
    if (!roleHasPermission(auth.activeRole, permission)) {
      next(
        new ForbiddenError(
          `Role "${auth.activeRole}" does not have permission "${permission}".`,
          'FORBIDDEN',
        ),
      );
      return;
    }
    next();
  };
}
