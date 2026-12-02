const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { uploadLimiter } = require('../middleware/rateLimiters');
const { uploadCsvFile } = require('../middleware/upload');
const {
  idParamSchema,
  createFeeStructureSchema,
  updateFeeStructureSchema,
  csvImportBodySchema,
  listFeesQuerySchema,
  sendRemindersSchema,
} = require('../validators/feeValidators');
const feeController = require('../controllers/feeController');

const router = express.Router();

router.use(authenticate, requireRole('student', 'warden', 'office', 'admin'));

// Fee structures (Admin CRUD; Office/Warden read)
router.get('/structures', requireRole('admin', 'office', 'warden'), feeController.listStructures);
router.post(
  '/structures',
  requireRole('admin'),
  validate({ body: createFeeStructureSchema }),
  feeController.createStructure
);
router.patch(
  '/structures/:id',
  requireRole('admin'),
  validate({ params: idParamSchema, body: updateFeeStructureSchema }),
  feeController.updateStructure
);
router.delete(
  '/structures/:id',
  requireRole('admin'),
  validate({ params: idParamSchema }),
  feeController.deleteStructure
);

// CSV payment imports (Office & Admin — append-only, no deletes)
router.post(
  '/imports/preview',
  requireRole('office', 'admin'),
  uploadLimiter,
  uploadCsvFile,
  validate({ body: csvImportBodySchema }),
  feeController.previewImport
);
router.post(
  '/imports/confirm',
  requireRole('office', 'admin'),
  uploadLimiter,
  uploadCsvFile,
  validate({ body: csvImportBodySchema }),
  feeController.confirmImport
);
router.get('/imports', requireRole('office', 'admin'), feeController.listImports);

// Records overview for Office/Admin & Warden scoped view
router.get(
  '/records',
  requireRole('office', 'admin', 'warden'),
  validate({ query: listFeesQuerySchema }),
  feeController.listRecords
);

// Warden scoped fee tracking, export & 7-day cooldown reminders
router.get(
  '/warden/list',
  requireRole('warden', 'admin'),
  validate({ query: listFeesQuerySchema }),
  feeController.listRecords
);
router.get(
  '/warden/export',
  requireRole('warden', 'admin'),
  validate({ query: listFeesQuerySchema }),
  feeController.exportUnpaidCsv
);
router.post(
  '/warden/remind',
  requireRole('warden', 'admin'),
  validate({ body: sendRemindersSchema }),
  feeController.sendReminders
);

// Student own fee status
router.get('/my', requireRole('student'), feeController.getMyFees);

module.exports = router;
