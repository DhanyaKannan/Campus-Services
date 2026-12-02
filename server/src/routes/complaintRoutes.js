const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { uploadLimiter } = require('../middleware/rateLimiters');
const { uploadComplaintPhotos } = require('../middleware/upload');
const {
  idParamSchema,
  createComplaintSchema,
  listComplaintsQuerySchema,
  assignComplaintSchema,
  acknowledgeComplaintSchema,
  updateStatusSchema,
  confirmResolutionSchema,
  reopenComplaintSchema,
  rateComplaintSchema,
} = require('../validators/complaintValidators');
const complaintController = require('../controllers/complaintController');

const router = express.Router();

router.use(authenticate);

router.post(
  '/',
  requireRole('student'),
  uploadLimiter,
  uploadComplaintPhotos,
  validate({ body: createComplaintSchema }),
  complaintController.createComplaint
);

router.get(
  '/my',
  requireRole('student'),
  validate({ query: listComplaintsQuerySchema }),
  complaintController.listMyComplaints
);

router.get(
  '/queue',
  requireRole('warden', 'admin'),
  validate({ query: listComplaintsQuerySchema }),
  complaintController.listQueueComplaints
);

router.get(
  '/:id',
  requireRole('student', 'warden', 'admin'),
  validate({ params: idParamSchema }),
  complaintController.getComplaintDetail
);

router.patch(
  '/:id/acknowledge',
  requireRole('warden', 'admin'),
  validate({ params: idParamSchema, body: acknowledgeComplaintSchema }),
  complaintController.acknowledgeComplaint
);

router.patch(
  '/:id/assign',
  requireRole('warden', 'admin'),
  validate({ params: idParamSchema, body: assignComplaintSchema }),
  complaintController.assignWorker
);

router.patch(
  '/:id/status',
  requireRole('warden', 'admin'),
  validate({ params: idParamSchema, body: updateStatusSchema }),
  complaintController.updateStatus
);

router.post(
  '/:id/confirm-resolution',
  requireRole('student'),
  validate({ params: idParamSchema, body: confirmResolutionSchema }),
  complaintController.confirmResolution
);

router.post(
  '/:id/nudge',
  requireRole('student'),
  validate({ params: idParamSchema }),
  complaintController.nudgeComplaint
);

router.post(
  '/:id/reopen',
  requireRole('student'),
  validate({ params: idParamSchema, body: reopenComplaintSchema }),
  complaintController.reopenComplaint
);

router.post(
  '/:id/rate',
  requireRole('student'),
  validate({ params: idParamSchema, body: rateComplaintSchema }),
  complaintController.rateComplaint
);

module.exports = router;
