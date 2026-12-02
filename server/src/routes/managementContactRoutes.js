const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  listContactsQuerySchema,
  managementContactCreateSchema,
  managementContactUpdateSchema,
} = require('../validators/directoryValidators');
const managementContactController = require('../controllers/managementContactController');

const router = express.Router();

router.use(authenticate, requireRole('student', 'warden', 'staff', 'admin'));

router.get('/', validate({ query: listContactsQuerySchema }), managementContactController.listContacts);
router.post(
  '/',
  requireRole('admin'),
  validate({ body: managementContactCreateSchema }),
  managementContactController.createContact
);
router.patch(
  '/:id',
  requireRole('admin'),
  validate({ params: idParamSchema, body: managementContactUpdateSchema }),
  managementContactController.updateContact
);
router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: idParamSchema }),
  managementContactController.deleteContact
);

module.exports = router;
