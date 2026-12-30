import { AppError } from '../utils/apiError.js';

/**
 * Zod validation middleware for Express 5.
 * Stores parsed values on req.validated ({ body, params, query }) to stay
 * compatible with Express 5's read-only req.query getter.
 */
export function validate({ body, params, query } = {}) {
  return (req, _res, next) => {
    const errors = [];
    req.validated = req.validated || {};

    if (params) {
      const result = params.safeParse(req.params);
      if (!result.success) {
        errors.push(...formatZodIssues(result.error.issues, 'params'));
      } else {
        req.validated.params = result.data;
      }
    }

    if (query) {
      const result = query.safeParse(req.query);
      if (!result.success) {
        errors.push(...formatZodIssues(result.error.issues, 'query'));
      } else {
        req.validated.query = result.data;
      }
    }

    if (body) {
      const result = body.safeParse(req.body);
      if (!result.success) {
        errors.push(...formatZodIssues(result.error.issues, 'body'));
      } else {
        req.validated.body = result.data;
      }
    }

    if (errors.length > 0) {
      throw AppError.badRequest('Validation failed', errors);
    }

    next();
  };
}

function formatZodIssues(issues, source) {
  return issues.map((issue) => ({
    source,
    field: issue.path.join('.') || source,
    message: issue.message,
  }));
}
