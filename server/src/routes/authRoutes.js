const express = require('express');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const requireRequestedWith = require('../middleware/requireRequestedWith');
const {
  registerLimiter,
  loginLimiter,
  resendVerificationLimiter,
  refreshLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
  uploadLimiter,
} = require('../middleware/rateLimiters');
const { uploadProfilePhoto } = require('../middleware/upload');
const {
  registerSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updateProfileSchema,
  changePasswordSchema,
} = require('../validators/authValidators');
const authController = require('../controllers/authController');

const router = express.Router();

router.post('/register', registerLimiter, validate({ body: registerSchema }), authController.register);
router.post('/verify-email', validate({ body: verifyEmailSchema }), authController.verifyEmail);
router.get('/verify-email', validate({ query: verifyEmailSchema }), authController.verifyEmail);
router.post(
  '/resend-verification',
  resendVerificationLimiter,
  validate({ body: resendVerificationSchema }),
  authController.resendVerification
);
router.post('/login', loginLimiter, validate({ body: loginSchema }), authController.login);
router.post('/refresh', requireRequestedWith, refreshLimiter, authController.refresh);
router.post('/logout', requireRequestedWith, authController.logout);
router.post(
  '/forgot-password',
  forgotPasswordLimiter,
  validate({ body: forgotPasswordSchema }),
  authController.forgotPassword
);
router.post(
  '/reset-password',
  resetPasswordLimiter,
  validate({ body: resetPasswordSchema }),
  authController.resetPassword
);
router.get('/me', authenticate, authController.me);
router.patch('/profile', authenticate, validate({ body: updateProfileSchema }), authController.updateProfile);
router.post(
  '/change-password',
  authenticate,
  validate({ body: changePasswordSchema }),
  authController.changePassword
);
router.post('/logout-all', authenticate, authController.logoutAll);
router.post(
  '/profile-photo',
  authenticate,
  uploadLimiter,
  uploadProfilePhoto,
  authController.uploadProfilePhoto
);
router.delete('/profile-photo', authenticate, authController.deleteProfilePhoto);

module.exports = router;
