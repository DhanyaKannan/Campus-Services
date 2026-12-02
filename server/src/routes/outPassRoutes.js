const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  createOutPassSchema,
  generateDirectOutPassSchema,
  requestExtensionSchema,
  decideOutPassSchema,
  listRegisterQuerySchema,
} = require('../validators/outPassValidators');
const outPassController = require('../controllers/outPassController');

const router = express.Router();

router.use(authenticate);

// Student endpoints
router.post(
  '/',
  requireRole('student'),
  validate({ body: createOutPassSchema }),
  outPassController.createOutPass
);
router.get('/my', requireRole('student'), outPassController.listMyOutPasses);
router.get('/my/active', requireRole('student'), outPassController.getMyActive);
router.get('/my/warden-contact', requireRole('student'), outPassController.getMyWardenContact);
router.post(
  '/:id/extend',
  requireRole('student'),
  validate({ params: idParamSchema, body: requestExtensionSchema }),
  outPassController.requestExtension
);
router.post(
  '/:id/cancel',
  requireRole('student'),
  validate({ params: idParamSchema }),
  outPassController.cancelOutPass
);

// Warden & Admin endpoints
router.post(
  '/generate',
  requireRole('warden', 'admin'),
  validate({ body: generateDirectOutPassSchema }),
  outPassController.generateDirect
);
router.get(
  '/register',
  requireRole('warden', 'admin'),
  validate({ query: listRegisterQuerySchema }),
  outPassController.listRegister
);
router.get(
  '/register/export',
  requireRole('warden', 'admin'),
  validate({ query: listRegisterQuerySchema }),
  outPassController.exportRegisterCsv
);
router.patch(
  '/:id/decide',
  requireRole('warden', 'admin'),
  validate({ params: idParamSchema, body: decideOutPassSchema }),
  outPassController.decideOutPass
);

// Shared detail (student owner, warden in scope, or admin — never security)
router.get(
  '/:id',
  requireRole('student', 'warden', 'admin'),
  validate({ params: idParamSchema }),
  outPassController.getOutPassDetail
);

module.exports = router;
