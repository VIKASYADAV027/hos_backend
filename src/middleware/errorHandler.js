import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { sendError } from '../utils/response.js';

const PG_ERROR_MAP = {
  '23505': { status: 409, message: 'A record with the same unique value already exists' },
  '23503': { status: 400, message: 'Referenced record does not exist' },
  '23514': { status: 400, message: 'Database constraint violation' },
  '22P02': { status: 400, message: 'Invalid input syntax' },
  '23502': { status: 400, message: 'Required field cannot be null' },
};

export function errorHandler(err, _req, res, _next) {
  // Operational AppError
  if (err.isOperational) {
    return sendError(res, {
      statusCode: err.statusCode,
      message: err.message,
      errors: err.errors,
    });
  }

  // Direct ZodError fallback
  if (err instanceof ZodError) {
    const errors = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return sendError(res, {
      statusCode: 400,
      message: 'Validation failed',
      errors,
    });
  }

  // Malformed JSON body
  if (err.type === 'entity.parse.failed') {
    return sendError(res, {
      statusCode: 400,
      message: 'Malformed JSON in request body',
    });
  }

  // JWT errors fallback
  if (err.name === 'JsonWebTokenError') {
    return sendError(res, { statusCode: 401, message: 'Invalid access token' });
  }
  if (err.name === 'TokenExpiredError') {
    return sendError(res, { statusCode: 401, message: 'Access token has expired' });
  }

  // PostgreSQL error codes
  if (err.code && PG_ERROR_MAP[err.code]) {
    const mapped = PG_ERROR_MAP[err.code];
    const detail = err.detail ? [{ detail: err.detail, constraint: err.constraint }] : null;
    return sendError(res, {
      statusCode: mapped.status,
      message: mapped.message,
      errors: env.NODE_ENV === 'production' && err.code === '23514' ? null : detail,
    });
  }

  // Unexpected errors
  console.error('Unhandled error:', err);
  return sendError(res, {
    statusCode: 500,
    message: env.NODE_ENV === 'production' ? 'Internal server error' : err.message || 'Internal server error',
    errors: env.NODE_ENV === 'development' ? { stack: err.stack } : null,
  });
}
