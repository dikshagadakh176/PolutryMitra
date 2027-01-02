import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/response.js';
import { getAuthContext } from '../../middleware/auth.js';
import type { RequestMetadata } from '../auth/auth.types.js';
import type { TenantService } from './tenant.service.js';

function getRequestMetadata(req: Request, res: Response): RequestMetadata {
  return {
    requestId: typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined,
    ipAddress: req.ip || req.socket.remoteAddress || undefined,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
  };
}

export class TenantController {
  constructor(private readonly service: TenantService) {}

  listTenants = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.listUserTenants(getAuthContext(res.locals));
      sendSuccess(res, result, 200);
    } catch (error) {
      next(error);
    }
  };

  switchTenant = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.switchTenant(
        getAuthContext(res.locals),
        req.body.tenantId,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, result, 200);
    } catch (error) {
      next(error);
    }
  };

  getPermissions = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const result = this.service.getPermissions(getAuthContext(res.locals));
      sendSuccess(res, result, 200);
    } catch (error) {
      next(error);
    }
  };

  getFarmProfile = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await this.service.getCurrentFarmProfile(getAuthContext(res.locals));
      sendSuccess(res, { farm }, 200);
    } catch (error) {
      next(error);
    }
  };

  updateFarmProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await this.service.updateCurrentFarmProfile(
        getAuthContext(res.locals),
        req.body,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, { farm }, 200);
    } catch (error) {
      next(error);
    }
  };

  listMembers = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const members = await this.service.listMembers(getAuthContext(res.locals));
      sendSuccess(res, { members }, 200);
    } catch (error) {
      next(error);
    }
  };

  updateMember = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const member = await this.service.updateMember(
        getAuthContext(res.locals),
        String(req.params.membershipId ?? ''),
        req.body,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, { member }, 200);
    } catch (error) {
      next(error);
    }
  };

  revokeAdvisor = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const member = await this.service.revokeAdvisorAccess(
        getAuthContext(res.locals),
        String(req.params.membershipId ?? ''),
        req.body?.reason,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, { member }, 200);
    } catch (error) {
      next(error);
    }
  };

  listAuditEvents = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const outcomeParam = typeof req.query.outcome === 'string' ? req.query.outcome : undefined;
      const outcome =
        outcomeParam === 'success' || outcomeParam === 'failure' || outcomeParam === 'denied'
          ? outcomeParam
          : undefined;
      const data = await this.service.listAuditEvents(getAuthContext(res.locals), {
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        action: typeof req.query.action === 'string' ? req.query.action : undefined,
        outcome,
        limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
        offset: req.query.offset !== undefined ? Number(req.query.offset) : undefined,
      });
      sendSuccess(res, data, 200);
    } catch (error) {
      next(error);
    }
  };

  listSheds = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status = statusParam === 'active' || statusParam === 'inactive' ? statusParam : undefined;
      const sheds = await this.service.listSheds(getAuthContext(res.locals), status);
      sendSuccess(res, { sheds }, 200);
    } catch (error) {
      next(error);
    }
  };

  getShed = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const shed = await this.service.getShedById(getAuthContext(res.locals), String(req.params.shedId ?? ''));
      sendSuccess(res, { shed }, 200);
    } catch (error) {
      next(error);
    }
  };

  createShed = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const shed = await this.service.createShed(
        getAuthContext(res.locals),
        req.body,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, { shed }, 201);
    } catch (error) {
      next(error);
    }
  };

  updateShed = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const shed = await this.service.updateShed(
        getAuthContext(res.locals),
        String(req.params.shedId ?? ''),
        req.body,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, { shed }, 200);
    } catch (error) {
      next(error);
    }
  };

  deleteShed = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.service.deleteShed(
        getAuthContext(res.locals),
        String(req.params.shedId ?? ''),
        getRequestMetadata(req, res),
      );
      sendSuccess(res, { deleted: true }, 200);
    } catch (error) {
      next(error);
    }
  };
}
