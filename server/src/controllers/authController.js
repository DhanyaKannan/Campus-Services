const { env } = require('../config/env');
const { sendResponse, asyncHandler } = require('../utils/response');
const { getClientIp } = require('../utils/audit');
const authService = require('../services/authService');

const REFRESH_COOKIE_NAME = 'refreshToken';

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: env.JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
  };
}

function isMobileClient(req) {
  return String(req.headers['x-client'] || '').toLowerCase() === 'mobile';
}

function sendAuthSuccess(req, res, { statusCode = 200, message, user, accessToken, refreshToken }) {
  if (isMobileClient(req)) {
    return sendResponse(res, {
      statusCode,
      data: { user, accessToken, refreshToken },
      message,
    });
  }

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
  return sendResponse(res, {
    statusCode,
    data: { user, accessToken },
    message,
  });
}

const register = asyncHandler(async (req, res) => {
  const result = await authService.registerStudent(req.body);
  return sendResponse(res, {
    statusCode: 201,
    data: result,
    message: 'Registration successful. Please verify your email before logging in.',
  });
});

const verifyEmail = asyncHandler(async (req, res) => {
  const token = req.body?.token || req.query?.token;
  const user = await authService.verifyEmailToken(token);
  return sendResponse(res, {
    data: { user },
    message: 'Email verified successfully. You can now log in.',
  });
});

const resendVerification = asyncHandler(async (req, res) => {
  await authService.resendVerification(req.body.email);
  return sendResponse(res, {
    data: null,
    message: 'If an unverified account exists for that email, a verification link has been sent.',
  });
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser({
    email: req.body.email,
    password: req.body.password,
    ip: getClientIp(req),
    userAgent: req.headers['user-agent'] || '',
  });

  return sendAuthSuccess(req, res, {
    message: 'Login successful',
    ...result,
  });
});

const refresh = asyncHandler(async (req, res) => {
  const rawRefreshToken = isMobileClient(req)
    ? req.body?.refreshToken || req.cookies?.[REFRESH_COOKIE_NAME]
    : req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;

  const result = await authService.refreshSession({
    rawRefreshToken,
    ip: getClientIp(req),
    userAgent: req.headers['user-agent'] || '',
  });

  return sendAuthSuccess(req, res, {
    message: 'Session refreshed',
    ...result,
  });
});

const logout = asyncHandler(async (req, res) => {
  const rawRefreshToken =
    req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken || null;

  await authService.logoutSession(rawRefreshToken);

  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/api/auth',
  });

  return sendResponse(res, {
    data: null,
    message: 'Logged out successfully',
  });
});

const forgotPassword = asyncHandler(async (req, res) => {
  await authService.forgotPassword(req.body.email);
  return sendResponse(res, {
    data: null,
    message: 'If an eligible account exists for that email, a password reset link has been sent.',
  });
});

const resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword({
    token: req.body.token,
    password: req.body.password,
  });
  return sendResponse(res, {
    data: null,
    message: 'Password reset successful. Please log in with your new password.',
  });
});

const me = asyncHandler(async (req, res) => {
  return sendResponse(res, {
    data: { user: req.user.toJSON() },
    message: 'Current user fetched',
  });
});

module.exports = {
  register,
  verifyEmail,
  resendVerification,
  login,
  refresh,
  logout,
  forgotPassword,
  resetPassword,
  me,
};
