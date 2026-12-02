const rateLimit = require('express-rate-limit');

function createRateLimiter({ windowMs, max, message }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        data: null,
        message,
        meta: null,
      });
    },
  });
}

const registerLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many registration attempts. Please try again later.',
});

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many login requests from this IP. Please try again later.',
});

const resendVerificationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many verification email requests. Please wait before trying again.',
});

const refreshLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many token refresh attempts. Please log in again.',
});

const forgotPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many password reset requests. Please try again later.',
});

const resetPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many password reset attempts. Please try again later.',
});

const uploadLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many upload requests. Please try again later.',
});

const claimLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many food claim requests. Please slow down and try again.',
});

const pickupVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many pickup verification requests. Please try again later.',
});

const contactRequestLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many contact requests. Please try again later.',
});

const gateVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: 'Too many gate verification requests. Please slow down and try again.',
});

const urgentNoticeEmailLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many urgent notice email broadcasts. Please try again later.',
});

const attendanceMarkLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many attendance marking attempts. Please slow down and try again.',
});

module.exports = {
  createRateLimiter,
  registerLimiter,
  loginLimiter,
  resendVerificationLimiter,
  refreshLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
  uploadLimiter,
  claimLimiter,
  pickupVerifyLimiter,
  contactRequestLimiter,
  gateVerifyLimiter,
  urgentNoticeEmailLimiter,
  attendanceMarkLimiter,
};
