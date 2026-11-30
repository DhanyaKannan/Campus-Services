const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  listWorkersQuerySchema,
  maintenanceWorkerCreateSchema,
  maintenanceWorkerUpdateSchema,
  verifyWorkerSchema,
} = require('../validators/directoryValidators');
const maintenanceWorkerController = require('../controllers/maintenanceWorkerController');

const router = express.Router();

router.use(authenticate, requireRole('warden', 'staff', 'admin'));

router.get('/', validate({ query: listWorkersQuerySchema }), maintenanceWorkerController.listWorkers);
router.get('/:id', validate({ params: idParamSchema }), maintenanceWorkerController.getWorker);
router.post(
  '/',
  requireRole('admin'),
  validate({ body: maintenanceWorkerCreateSchema }),
  maintenanceWorkerController.createWorker
);
router.patch(
  '/:id',
  requireRole('admin'),
  validate({ params: idParamSchema, body: maintenanceWorkerUpdateSchema }),
  maintenanceWorkerController.updateWorker
);
router.patch(
  '/:id/verify',
  requireRole('admin'),
  validate({ params: idParamSchema, body: verifyWorkerSchema }),
  maintenanceWorkerController.verifyWorker
);
router.delete(
  '/:id',
  requireRole('admin'),
  validate({ params: idParamSchema }),
  maintenanceWorkerController.deleteWorker
);

module.exports = router;
