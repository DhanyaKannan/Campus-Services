const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { attendanceMarkLimiter } = require('../middleware/rateLimiters');
const {
  idParamSchema,
  openSessionSchema,
  markAttendanceSchema,
  overrideAttendanceSchema,
  listSessionsQuerySchema,
  summaryQuerySchema,
} = require('../validators/attendanceValidators');
const attendanceController = require('../controllers/attendanceController');

const router = express.Router();

router.use(authenticate, requireRole('student', 'warden', 'admin'));

// Student routes
router.get('/my', requireRole('student'), attendanceController.getMyAttendance);
router.post(
  '/sessions/:id/mark',
  requireRole('student'),
  attendanceMarkLimiter,
  validate({ params: idParamSchema, body: markAttendanceSchema }),
  attendanceController.markAttendance
);

// Warden & Admin routes
router.get(
  '/sessions',
  requireRole('warden', 'admin'),
  validate({ query: listSessionsQuerySchema }),
  attendanceController.listSessions
);
router.post(
  '/sessions',
  requireRole('warden', 'admin'),
  validate({ body: openSessionSchema }),
  attendanceController.openSession
);
router.get(
  '/sessions/:id',
  requireRole('warden', 'admin'),
  validate({ params: idParamSchema }),
  attendanceController.getSessionDetail
);
router.get(
  '/sessions/:id/live-code',
  requireRole('warden', 'admin'),
  validate({ params: idParamSchema }),
  attendanceController.getLiveCode
);
router.post(
  '/sessions/:id/close',
  requireRole('warden', 'admin'),
  validate({ params: idParamSchema }),
  attendanceController.closeSession
);
router.patch(
  '/sessions/:id/override',
  requireRole('warden', 'admin'),
  validate({ params: idParamSchema, body: overrideAttendanceSchema }),
  attendanceController.overrideAttendance
);
router.get(
  '/summary',
  requireRole('warden', 'admin'),
  validate({ query: summaryQuerySchema }),
  attendanceController.getSummary
);
router.get(
  '/export',
  requireRole('warden', 'admin'),
  validate({ query: summaryQuerySchema }),
  attendanceController.exportCsv
);

module.exports = router;
