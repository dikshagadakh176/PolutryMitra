import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';
import { BadRequestError } from '../common/errors.js';

export function validateBody<T extends ZodTypeAny>(schema: T): RequestHandler {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
        if (!fields[key]) {
          fields[key] = issue.message;
        }
      }
      next(new BadRequestError('Validation failed', { fields }, 'VALIDATION_ERROR'));
      return;
    }
    req.body = parsed.data;
    next();
  };
}
