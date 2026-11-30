/**
 * Sends a uniform API response envelope: { success, data, message, meta }.
 */
function sendResponse(res, { statusCode = 200, success = true, data = null, message = 'OK', meta = null }) {
  return res.status(statusCode).json({
    success,
    data,
    message,
    meta,
  });
}

/**
 * Normalizes pagination query parameters (page, limit) with safe bounds.
 */
function parsePagination(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawLimit = Number.parseInt(query.limit, 10) || defaultLimit;
  const limit = Math.min(maxLimit, Math.max(1, rawLimit));
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}

/**
 * Builds standard pagination metadata for list endpoints.
 */
function buildPaginationMeta({ page, limit, total }) {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

/**
 * Wraps an async Express handler and forwards rejected promises to errorHandler.
 */
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = {
  sendResponse,
  parsePagination,
  buildPaginationMeta,
  asyncHandler,
};
