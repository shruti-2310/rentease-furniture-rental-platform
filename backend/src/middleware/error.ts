import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError';
import { logger } from '../config/logger';
import { env } from '../config/env';

export const notFound: RequestHandler = (req, _res, next) => {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let apiError: ApiError;

  if (err instanceof ApiError) {
    apiError = err;
  } else if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, [v.message]]));
    apiError = ApiError.badRequest('Validation failed', details);
  } else if (err instanceof mongoose.Error.CastError) {
    apiError = ApiError.badRequest(`Invalid value for ${err.path}`);
  } else if (err?.code === 11000) {
    apiError = ApiError.conflict('A record with these details already exists', err.keyValue);
  } else if (err?.type === 'entity.parse.failed') {
    apiError = ApiError.badRequest('Malformed JSON body');
  } else if (err?.name === 'MulterError') {
    apiError = ApiError.badRequest(err.message);
  } else if (err?.message === 'Origin not allowed by CORS') {
    apiError = ApiError.forbidden('Origin not allowed');
  } else {
    logger.error({ err, path: req.originalUrl }, 'Unhandled error');
    apiError = new ApiError(500, 'Something went wrong', 'INTERNAL_ERROR');
  }

  res.status(apiError.statusCode).json({
    success: false,
    error: {
      code: apiError.code,
      message: apiError.message,
      ...(apiError.details ? { details: apiError.details } : {}),
      ...(!env.isProd && apiError.statusCode === 500 ? { debug: String(err?.message ?? err) } : {}),
    },
  });
};
