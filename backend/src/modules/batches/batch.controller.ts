import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../common/response.js';
import { getAuthContext } from '../../middleware/auth.js';
import type { RequestMetadata } from '../auth/auth.types.js';
import type { BatchService } from './batch.service.js';
import type { BatchStatus, BirdType } from './batch.types.js';

function getRequestMetadata(req: Request, res: Response): RequestMetadata {
  return {
    requestId: typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined,
    ipAddress: req.ip || req.socket.remoteAddress || undefined,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
  };
}

export class BatchController {
  constructor(private readonly service: BatchService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        statusParam === 'planned' ||
        statusParam === 'active' ||
        statusParam === 'completed' ||
        statusParam === 'archived'
          ? (statusParam as BatchStatus)
          : undefined;
      const birdTypeParam = typeof req.query.birdType === 'string' ? req.query.birdType : undefined;
      const birdType =
        birdTypeParam === 'Broiler' || birdTypeParam === 'Layer'
          ? (birdTypeParam as BirdType)
          : undefined;

      const data = await this.service.listBatches(getAuthContext(res.locals), {
        status,
        birdType,
        shedId: typeof req.query.shedId === 'string' ? req.query.shedId : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      sendSuccess(res, data, 200);
    } catch (error) {
      next(error);
    }
  };

  getOne = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const batch = await this.service.getBatch(getAuthContext(res.locals), String(req.params.batchId ?? ''));
      sendSuccess(res, { batch }, 200);
    } catch (error) {
      next(error);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const headerKey =
        typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
      const { batch, idempotentReplay } = await this.service.createBatch(
        getAuthContext(res.locals),
        req.body,
        headerKey,
        getRequestMetadata(req, res),
      );
      if (idempotentReplay) {
        res.setHeader('X-Idempotent-Replay', 'true');
        sendSuccess(res, { batch, idempotentReplay: true }, 200);
        return;
      }
      sendSuccess(res, { batch, idempotentReplay: false }, 201);
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const batch = await this.service.updateBatch(
        getAuthContext(res.locals),
        String(req.params.batchId ?? ''),
        req.body,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, { batch }, 200);
    } catch (error) {
      next(error);
    }
  };

  transition = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const batch = await this.service.transitionBatchStatus(
        getAuthContext(res.locals),
        String(req.params.batchId ?? ''),
        req.body,
        getRequestMetadata(req, res),
      );
      sendSuccess(res, { batch }, 200);
    } catch (error) {
      next(error);
    }
  };
}
