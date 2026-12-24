import type { Response } from 'express';

export interface ResponseMeta {
  requestId?: string;
}

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: ResponseMeta;
}

export interface ErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: ResponseMeta;
}

function getRequestId(res: Response): string | undefined {
  const requestId = res.locals.requestId;
  return typeof requestId === 'string' && requestId.length > 0 ? requestId : undefined;
}

function buildMeta(res: Response): ResponseMeta | undefined {
  const requestId = getRequestId(res);
  return requestId ? { requestId } : undefined;
}

export function sendSuccess<T>(res: Response, data: T, statusCode = 200): Response<SuccessEnvelope<T>> {
  const meta = buildMeta(res);
  const payload: SuccessEnvelope<T> = {
    success: true,
    data,
    ...(meta ? { meta } : {}),
  };
  return res.status(statusCode).json(payload);
}

export function sendError(
  res: Response,
  options: {
    statusCode: number;
    code: string;
    message: string;
    details?: unknown;
  },
): Response<ErrorEnvelope> {
  const meta = buildMeta(res);
  const payload: ErrorEnvelope = {
    success: false,
    error: {
      code: options.code,
      message: options.message,
      ...(options.details !== undefined ? { details: options.details } : {}),
    },
    ...(meta ? { meta } : {}),
  };
  return res.status(options.statusCode).json(payload);
}
