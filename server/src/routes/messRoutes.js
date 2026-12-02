const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const {
  idParamSchema,
  createMessSchema,
  updateMessSchema,
  upsertDailyMenuSchema,
  copyLastWeekSchema,
  listMenusQuerySchema,
  rateMealSchema,
} = require('../validators/messValidators');
const messController = require('../controllers/messController');

const router = express.Router();

router.use(authenticate, requireRole('student', 'warden', 'staff', 'admin'));

// Mess CRUD
router.get('/', messController.listMesses);
router.post('/', requireRole('admin'), validate({ body: createMessSchema }), messController.createMess);
router.patch(
  '/:id',
  requireRole('admin'),
  validate({ params: idParamSchema, body: updateMessSchema }),
  messController.updateMess
);
router.delete('/:id', requireRole('admin'), validate({ params: idParamSchema }), messController.deleteMess);

// Student Menu View & Meal Rating
router.get('/student/menus', requireRole('student'), messController.getStudentMenus);
router.post(
  '/menus/:id/rate',
  requireRole('student'),
  validate({ params: idParamSchema, body: rateMealSchema }),
  messController.rateMeal
);

// Staff & Admin Menu Management + Anonymous Rating Aggregates
router.get(
  '/menus',
  requireRole('staff', 'admin'),
  validate({ query: listMenusQuerySchema }),
  messController.listMenus
);
router.put(
  '/menus',
  requireRole('staff', 'admin'),
  validate({ body: upsertDailyMenuSchema }),
  messController.upsertDailyMenu
);
router.post(
  '/menus/copy-last-week',
  requireRole('staff', 'admin'),
  validate({ body: copyLastWeekSchema }),
  messController.copyLastWeek
);
router.get(
  '/menus/:id/ratings',
  requireRole('staff', 'admin'),
  validate({ params: idParamSchema }),
  messController.getMenuRatings
);

module.exports = router;
