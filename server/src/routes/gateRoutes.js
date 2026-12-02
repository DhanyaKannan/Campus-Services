const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { gateVerifyLimiter } = require('../middleware/rateLimiters');
const {
  gateVerifySchema,
  gateOutSchema,
  gateInSchema,
} = require('../validators/outPassValidators');
const outPassController = require('../controllers/outPassController');

const router = express.Router();

router.use(authenticate, requireRole('security'));

router.post(
  '/verify',
  gateVerifyLimiter,
  validate({ body: gateVerifySchema }),
  outPassController.verifyGate
);
router.post(
  '/out',
  gateVerifyLimiter,
  validate({ body: gateOutSchema }),
  outPassController.recordGateOut
);
router.post(
  '/in',
  gateVerifyLimiter,
  validate({ body: gateInSchema }),
  outPassController.recordGateIn
);
router.get('/currently-out', outPassController.listGateCurrentlyOut);
router.get('/overdue', outPassController.listGateOverdue);

module.exports = router;
