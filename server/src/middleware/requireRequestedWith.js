const ApiError = require('../utils/ApiError');

/**
 * Requires a non-empty X-Requested-With header as CSRF defense-in-depth
 * on cookie-authenticated endpoints such as /auth/refresh and /auth/logout.
 */
function requireRequestedWith(req, _res, next) {
  const header = req.headers['x-requested-with'];
  if (!header || !String(header).trim()) {
    return next(new ApiError(403, 'Missing required X-Requested-With header'));
  }
  return next();
}

module.exports = requireRequestedWith;
