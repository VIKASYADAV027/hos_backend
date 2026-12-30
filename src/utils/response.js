export function sendSuccess(res, { statusCode = 200, data = null, meta = null, message } = {}) {
  const payload = {
    success: true,
    data,
    meta,
  };

  if (message) {
    payload.message = message;
  }

  return res.status(statusCode).json(payload);
}

export function sendError(res, { statusCode = 500, message = 'Internal server error', errors = null } = {}) {
  return res.status(statusCode).json({
    success: false,
    message,
    errors,
  });
}
