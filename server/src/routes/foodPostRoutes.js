const express = require('express');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { uploadLimiter, claimLimiter } = require('../middleware/rateLimiters');
const { uploadFoodPhoto } = require('../middleware/upload');
const {
  idParamSchema,
  createFoodPostSchema,
  listFoodPostsQuerySchema,
  claimFoodSchema,
  takedownSchema,
} = require('../validators/foodRescueValidators');
const foodRescueController = require('../controllers/foodRescueController');

const router = express.Router();

router.use(authenticate);

router.get('/analytics', requireRole('student', 'warden', 'staff', 'admin'), foodRescueController.getAnalytics);
router.get('/', requireRole('student', 'warden', 'staff', 'admin'), validate({ query: listFoodPostsQuerySchema }), foodRescueController.listFoodPosts);
router.post(
  '/',
  requireRole('warden', 'staff', 'admin'),
  uploadLimiter,
  uploadFoodPhoto,
  validate({ body: createFoodPostSchema }),
  foodRescueController.createFoodPost
);
router.post(
  '/:id/claim',
  requireRole('student', 'staff', 'warden'),
  claimLimiter,
  validate({ params: idParamSchema, body: claimFoodSchema }),
  foodRescueController.claimFoodPost
);
router.get(
  '/:id/claims',
  requireRole('warden', 'staff', 'admin'),
  validate({ params: idParamSchema }),
  foodRescueController.listClaimsForPost
);
router.post(
  '/:id/takedown',
  requireRole('admin'),
  validate({ params: idParamSchema, body: takedownSchema }),
  foodRescueController.takedownPost
);

module.exports = router;
