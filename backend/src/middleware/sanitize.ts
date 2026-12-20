import type { RequestHandler } from 'express';

/**
 * Strips keys starting with "$" or containing "." from request input to block
 * NoSQL operator injection (e.g. { "email": { "$ne": null } }).
 * Express 5 makes req.query a getter, so we sanitize in place instead of reassigning.
 */
function clean(value: unknown, depth = 0): void {
  if (depth > 20 || value === null || typeof value !== 'object') return;
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete (value as Record<string, unknown>)[key];
    } else {
      clean((value as Record<string, unknown>)[key], depth + 1);
    }
  }
}

export const sanitizeInput: RequestHandler = (req, _res, next) => {
  clean(req.body);
  clean(req.params);
  clean(req.query);
  next();
};
