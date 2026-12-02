const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { contactRequestLimiter } = require('../middleware/rateLimiters');
const {
  idParamSchema,
  requestIdParamSchema,
  verifyFlagSchema,
  suspendFreelancerSchema,
  upsertFreelancerSchema,
  listFreelancersQuerySchema,
  createContactRequestSchema,
  updateContactRequestStatusSchema,
} = require('../validators/marketplaceValidators');
const freelancerController = require('../controllers/freelancerController');

const router = express.Router();

router.use(authenticate, requireRole('student', 'warden', 'staff', 'admin'));

// Student self-profile and contact requests
router.get('/me', requireRole('student'), freelancerController.getMyProfile);
router.put(
  '/me',
  requireRole('student'),
  validate({ body: upsertFreelancerSchema }),
  freelancerController.upsertMyProfile
);
router.get('/me/requests', requireRole('student'), freelancerController.listIncomingRequests);
router.patch(
  '/me/requests/:requestId',
  requireRole('student'),
  validate({ params: requestIdParamSchema, body: updateContactRequestStatusSchema }),
  freelancerController.updateRequestStatus
);
router.get('/requests/sent', freelancerController.listSentRequests);

// Public authenticated directory
router.get('/', validate({ query: listFreelancersQuerySchema }), freelancerController.listFreelancers);
router.get('/:id', validate({ params: idParamSchema }), freelancerController.getFreelancer);
router.post(
  '/:id/contact-requests',
  contactRequestLimiter,
  validate({ params: idParamSchema, body: createContactRequestSchema }),
  freelancerController.sendContactRequest
);

// Admin moderation
router.patch(
  '/:id/verify',
  requireRole('admin'),
  validate({ params: idParamSchema, body: verifyFlagSchema }),
  freelancerController.verifyFreelancer
);
router.patch(
  '/:id/suspend',
  requireRole('admin'),
  validate({ params: idParamSchema, body: suspendFreelancerSchema }),
  freelancerController.suspendFreelancer
);

module.exports = router;
