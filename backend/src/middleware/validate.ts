import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { z } from 'zod';
import { ApiError } from '../utils/ApiError';

interface Schemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

declare module 'express-serve-static-core' {
  interface Request {
    /** Parsed + validated values. Use these instead of raw req.body/query/params. */
    valid: { body?: any; query?: any; params?: any };
  }
}

/** { "business.address.city": ["Invalid id"] }: dotted paths so clients can map nested fields. */
export function issuesToDetails(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_root';
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export function validate(schemas: Schemas): RequestHandler {
  return (req, _res, next) => {
    req.valid = req.valid ?? {};
    for (const key of ['params', 'query', 'body'] as const) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse(req[key] ?? {});
      if (!result.success) {
        return next(ApiError.badRequest('Validation failed', issuesToDetails(result.error)));
      }
      req.valid[key] = result.data;
    }
    next();
  };
}
