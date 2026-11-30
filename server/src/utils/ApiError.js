/**
 * Operational application error with HTTP status code, optional validation details, or custom data.
 */
class ApiError extends Error {
  constructor(statusCode, message, details = null, data = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.details = details;
    this.responseData = data;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = ApiError;
