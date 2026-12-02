const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { uploadLimiter } = require('../middleware/rateLimiters');
const { uploadCsvFile } = require('../middleware/upload');
const {
  idParamSchema,
  hostelTypeParamSchema,
  createBlockSchema,
  updateBlockSchema,
  listBlocksQuerySchema,
  createWardenAssignmentSchema,
  updateWardenAssignmentSchema,
  listWardenAssignmentsQuerySchema,
  setWardenLeaveSchema,
  updateHostelSettingsSchema,
  listAllocationsQuerySchema,
  csvImportBodySchema,
  manualLinkSchema,
  toggleAllocationActiveSchema,
} = require('../validators/hostelValidators');
const hostelController = require('../controllers/hostelController');

const router = express.Router();

router.use(authenticate);

// Hostel Blocks
router.get(
  '/blocks',
  requireRole('student', 'warden', 'staff', 'admin'),
  validate({ query: listBlocksQuerySchema }),
  hostelController.listBlocks
);
router.post(
  '/blocks',
  requireRole('admin'),
  validate({ body: createBlockSchema }),
  hostelController.createBlock
);
router.patch(
  '/blocks/:id',
  requireRole('admin'),
  validate({ params: idParamSchema, body: updateBlockSchema }),
  hostelController.updateBlock
);
router.delete(
  '/blocks/:id',
  requireRole('admin'),
  validate({ params: idParamSchema }),
  hostelController.deleteBlock
);

// Warden Assignments & Leave
router.get(
  '/warden-assignments',
  requireRole('admin', 'warden'),
  validate({ query: listWardenAssignmentsQuerySchema }),
  hostelController.listWardenAssignments
);
router.post(
  '/warden-assignments',
  requireRole('admin'),
  validate({ body: createWardenAssignmentSchema }),
  hostelController.createWardenAssignment
);
router.patch(
  '/warden-assignments/:id',
  requireRole('admin'),
  validate({ params: idParamSchema, body: updateWardenAssignmentSchema }),
  hostelController.updateWardenAssignment
);
router.delete(
  '/warden-assignments/:id',
  requireRole('admin'),
  validate({ params: idParamSchema }),
  hostelController.deleteWardenAssignment
);
router.patch(
  '/warden/assignments/:id/leave',
  requireRole('warden', 'admin'),
  validate({ params: idParamSchema, body: setWardenLeaveSchema }),
  hostelController.setWardenLeave
);

// Warden Scope, Today Dashboard & Scoped Students
router.get('/warden/scope', requireRole('warden'), hostelController.getWardenScopeHandler);
router.get('/warden/dashboard', requireRole('warden', 'admin'), hostelController.getWardenTodayDashboard);
router.get('/warden/students', requireRole('warden', 'admin'), hostelController.listScopedStudents);

// Hostel SLA Settings
router.get('/settings', requireRole('student', 'warden', 'staff', 'admin'), hostelController.getSettings);
router.put(
  '/settings/:hostelType',
  requireRole('admin'),
  validate({ params: hostelTypeParamSchema, body: updateHostelSettingsSchema }),
  hostelController.updateSettings
);

// Hostel Allocations & CSV Import (Admin)
router.get(
  '/allocations',
  requireRole('admin'),
  validate({ query: listAllocationsQuerySchema }),
  hostelController.listAllocations
);
router.get('/allocations/imports', requireRole('admin'), hostelController.listImportHistory);
router.post(
  '/allocations/import/preview',
  requireRole('admin'),
  uploadLimiter,
  uploadCsvFile,
  validate({ body: csvImportBodySchema }),
  hostelController.previewAllocationImport
);
router.post(
  '/allocations/import/confirm',
  requireRole('admin'),
  uploadLimiter,
  uploadCsvFile,
  validate({ body: csvImportBodySchema }),
  hostelController.confirmAllocationImport
);
router.post(
  '/allocations/:id/link',
  requireRole('admin'),
  validate({ params: idParamSchema, body: manualLinkSchema }),
  hostelController.manualLinkAllocation
);
router.post(
  '/allocations/:id/unlink',
  requireRole('admin'),
  validate({ params: idParamSchema }),
  hostelController.unlinkAllocation
);
router.patch(
  '/allocations/:id/active',
  requireRole('admin'),
  validate({ params: idParamSchema, body: toggleAllocationActiveSchema }),
  hostelController.toggleAllocationActive
);

module.exports = router;
