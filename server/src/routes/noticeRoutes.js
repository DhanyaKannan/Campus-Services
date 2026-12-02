const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { urgentNoticeEmailLimiter } = require('../middleware/rateLimiters');
const {
  idParamSchema,
  createNoticeSchema,
  updateNoticeSchema,
  previewAudienceSchema,
  listNoticesQuerySchema,
} = require('../validators/noticeValidators');
const noticeController = require('../controllers/noticeController');

const router = express.Router();

router.use(authenticate, requireRole('student', 'warden', 'staff', 'admin'));

function applyUrgentEmailRateLimit(req, res, next) {
  if (req.body?.type === 'urgent' || req.body?.priority === 'urgent') {
    return urgentNoticeEmailLimiter(req, res, next);
  }
  return next();
}

router.get('/', validate({ query: listNoticesQuerySchema }), noticeController.listNotices);
router.get('/highlights', noticeController.getHighlights);
router.get('/unread-count', noticeController.getUnreadCount);
router.get(
  '/manage',
  requireRole('warden', 'staff', 'admin'),
  validate({ query: listNoticesQuerySchema }),
  noticeController.listManageNotices
);
router.post(
  '/preview-audience',
  requireRole('warden', 'staff', 'admin'),
  validate({ body: previewAudienceSchema }),
  noticeController.previewAudience
);
router.post(
  '/',
  requireRole('warden', 'staff', 'admin'),
  validate({ body: createNoticeSchema }),
  applyUrgentEmailRateLimit,
  noticeController.createNotice
);
router.patch(
  '/:id',
  requireRole('warden', 'staff', 'admin'),
  validate({ params: idParamSchema, body: updateNoticeSchema }),
  noticeController.updateNotice
);
router.delete(
  '/:id',
  requireRole('warden', 'staff', 'admin'),
  validate({ params: idParamSchema }),
  noticeController.deleteNotice
);
router.post('/:id/read', validate({ params: idParamSchema }), noticeController.markRead);
router.post('/:id/acknowledge', validate({ params: idParamSchema }), noticeController.acknowledge);
router.get(
  '/:id/acknowledgements',
  requireRole('warden', 'admin'),
  validate({ params: idParamSchema }),
  noticeController.getAcknowledgements
);

module.exports = router;
