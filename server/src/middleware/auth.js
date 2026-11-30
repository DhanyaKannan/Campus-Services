const ApiError = require('../utils/ApiError');
const { verifyAccessToken } = require('../utils/tokens');
const { User } = require('../models/User');

/**
 * Authenticates requests via Authorization: Bearer <accessToken>.
 * Requires the user to exist, not be soft-deleted, be active, and have verified email.
 */
async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new ApiError(401, 'Authentication required');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new ApiError(401, 'Authentication required');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new ApiError(401, 'Invalid or expired access token');
    }

    if (payload.type !== 'access' || !payload.sub) {
      throw new ApiError(401, 'Invalid access token');
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      throw new ApiError(401, 'User account not found');
    }

    if (!user.isActive) {
      throw new ApiError(403, 'Account has been deactivated');
    }

    if (!user.emailVerified) {
      throw new ApiError(403, 'Email verification is required');
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  authenticate,
};
