const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  changeRoleSchema,
  changeStatusSchema,
  listUsersQuerySchema,
  listAuditLogsQuerySchema,
} = require('../validators/directoryValidators');
const adminController = require('../controllers/adminController');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

router.get('/analytics', adminController.getAnalytics);
router.get('/audit-logs', validate({ query: listAuditLogsQuerySchema }), adminController.listAuditLogs);
router.get('/users', validate({ query: listUsersQuerySchema }), adminController.listUsers);
router.patch(
  '/users/:id/role',
  validate({ params: idParamSchema, body: changeRoleSchema }),
  adminController.changeUserRole
);
router.patch(
  '/users/:id/status',
  validate({ params: idParamSchema, body: changeStatusSchema }),
  adminController.changeUserStatus
);
router.patch('/users/:id/unlock', validate({ params: idParamSchema }), adminController.unlockUser);

module.exports = router;
