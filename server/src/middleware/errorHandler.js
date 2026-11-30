const ApiError = require('../utils/ApiError');
const { env } = require('../config/env');

/**
 * Handles unknown API routes.
 */
function notFoundHandler(req, _res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Central Express error handler returning the standard response envelope.
 */
function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let details = err.details || null;

  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join('; ');
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path || 'identifier'}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyPattern || {});
    message = fields.length ? `Duplicate value for ${fields.join(', ')}` : 'Duplicate record';
  } else if (err.name === 'MulterError') {
    statusCode = 400;
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'Each uploaded photo must be 5 MB or smaller';
    } else if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      message = 'At most 3 photos may be uploaded';
    } else {
      message = err.message;
    }
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Invalid or expired token';
  }

  if (statusCode >= 500 && env.NODE_ENV === 'production') {
    message = 'Internal server error';
    details = null;
  }

  res.status(statusCode).json({
    success: false,
    data: err.responseData || (details ? { errors: details } : null),
    message,
    meta: null,
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
