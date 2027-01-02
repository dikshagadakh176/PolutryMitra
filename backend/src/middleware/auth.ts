import type { RequestHandler } from 'express';
import { ForbiddenError, UnauthorizedError } from '../common/errors.js';
import type { AppConfig } from '../config/env.js';
import type { DatabaseClient } from '../database/client.js';
import { verifyAccessToken } from '../modules/auth/auth.crypto.js';
import { AuthRepository } from '../modules/auth/auth.repository.js';
import type { AuthenticatedContext, RoleType } from '../modules/auth/auth.types.js';

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1]?.trim() || null;
}

export function createAuthenticateMiddleware(
  config: AppConfig,
  database: Pick<DatabaseClient, 'query'>,
  options?: { optional?: boolean },
): RequestHandler {
  const repo = new AuthRepository(database);

  return async (req, res, next) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      if (options?.optional) {
        next();
        return;
      }
      next(new UnauthorizedError('Authentication token is required', 'UNAUTHORIZED'));
      return;
    }

    try {
      const claims = await verifyAccessToken(config.auth, token);
      const session = await repo.findSessionById(database, claims.sid);
      if (!session || session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) {
        if (options?.optional) {
          next();
          return;
        }
        next(new UnauthorizedError('Session has expired or been revoked', 'SESSION_REVOKED'));
        return;
      }

      const user = await repo.findUserById(database, claims.sub);
      if (!user || user.status === 'deactivated' || session.user_id !== user.id) {
        if (options?.optional) {
          next();
          return;
        }
        next(new UnauthorizedError('Account is inactive or invalid', 'UNAUTHORIZED'));
        return;
      }

      const memberships = await repo.getUserMemberships(database, user.id);
      const preferredTenantId = session.active_tenant_id ?? claims.tid ?? null;
      const activeMembership =
        (preferredTenantId ? memberships.find((m) => m.tenant_id === preferredTenantId) : undefined) ??
        memberships[0] ??
        null;

      const authContext: AuthenticatedContext = {
        userId: user.id,
        sessionId: session.id,
        activeTenantId: activeMembership?.tenant_id ?? null,
        activeRole: activeMembership?.role ?? null,
      };

      res.locals.auth = authContext;
      if (res.locals.logger && typeof res.locals.logger.child === 'function') {
        res.locals.logger = res.locals.logger.child({
          userId: user.id,
          ...(authContext.activeTenantId ? { tenantId: authContext.activeTenantId } : {}),
        });
      }

      next();
    } catch {
      if (options?.optional) {
        next();
        return;
      }
      next(new UnauthorizedError('Access token is invalid or expired', 'TOKEN_EXPIRED'));
    }
  };
}

export function getAuthContext(locals: Record<string, unknown>): AuthenticatedContext {
  const auth = locals.auth as AuthenticatedContext | undefined;
  if (!auth) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  return auth;
}

export function requireRole(...allowedRoles: RoleType[]): RequestHandler {
  return (_req, res, next) => {
    const auth = res.locals.auth as AuthenticatedContext | undefined;
    if (!auth) {
      next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
      return;
    }
    if (!auth.activeRole || !allowedRoles.includes(auth.activeRole)) {
      next(new ForbiddenError('You do not have permission to perform this action', 'FORBIDDEN'));
      return;
    }
    next();
  };
}
