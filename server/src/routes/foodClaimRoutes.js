const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { pickupVerifyLimiter } = require('../middleware/rateLimiters');
const { idParamSchema, verifyPickupSchema } = require('../validators/foodRescueValidators');
const foodRescueController = require('../controllers/foodRescueController');

const router = express.Router();

router.use(authenticate);

router.get(
  '/my',
  requireRole('student', 'staff', 'warden'),
  foodRescueController.listMyClaims
);

router.post(
  '/:id/verify-pickup',
  requireRole('warden', 'staff', 'admin'),
  pickupVerifyLimiter,
  validate({ params: idParamSchema, body: verifyPickupSchema }),
  foodRescueController.verifyPickup
);

router.post(
  '/:id/cancel',
  requireRole('student', 'staff', 'warden'),
  validate({ params: idParamSchema }),
  foodRescueController.cancelClaim
);

module.exports = router;
