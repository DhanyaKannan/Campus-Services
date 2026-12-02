const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  vendorCreateSchema,
  vendorUpdateSchema,
  verifyFlagSchema,
  listVendorsQuerySchema,
} = require('../validators/marketplaceValidators');
const eventVendorController = require('../controllers/eventVendorController');

const router = express.Router();

router.use(authenticate, requireRole('student', 'warden', 'staff', 'admin'));

router.get('/', validate({ query: listVendorsQuerySchema }), eventVendorController.listVendors);
router.get('/:id', validate({ params: idParamSchema }), eventVendorController.getVendor);
router.post(
  '/',
  requireRole('admin'),
  validate({ body: vendorCreateSchema }),
  eventVendorController.createVendor
);
router.patch(
  '/:id',
  requireRole('admin'),
  validate({ params: idParamSchema, body: vendorUpdateSchema }),
  eventVendorController.updateVendor
);
router.patch(
  '/:id/verify',
  requireRole('admin'),
  validate({ params: idParamSchema, body: verifyFlagSchema }),
  eventVendorController.verifyVendor
);
router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: idParamSchema }),
  eventVendorController.deleteVendor
);

module.exports = router;
