const { sendResponse, asyncHandler } = require('../utils/response');
const { getClientIp } = require('../utils/audit');
const foodRescueService = require('../services/foodRescueService');

const createFoodPost = asyncHandler(async (req, res) => {
  const post = await foodRescueService.createFoodPost({
    user: req.user,
    body: req.body,
    file: req.file || null,
  });

  return sendResponse(res, {
    statusCode: 201,
    data: { post },
    message: 'Food rescue post published',
  });
});

const listFoodPosts = asyncHandler(async (req, res) => {
  const { posts, meta } = await foodRescueService.listFoodPosts({
    user: req.user,
    query: req.query,
  });

  return sendResponse(res, {
    data: { posts },
    message: 'Food rescue posts fetched',
    meta,
  });
});

const claimFoodPost = asyncHandler(async (req, res) => {
  const claim = await foodRescueService.claimFoodPost({
    user: req.user,
    postId: req.params.id,
    portions: req.body.portions,
    acknowledgedDisclaimer: req.body.acknowledgedDisclaimer,
  });

  return sendResponse(res, {
    statusCode: 201,
    data: { claim },
    message: 'Food portions claimed! Present your pickup code before expiry.',
  });
});

const listMyClaims = asyncHandler(async (req, res) => {
  const { claims, meta } = await foodRescueService.listMyClaims({
    user: req.user,
    query: req.query,
  });

  return sendResponse(res, {
    data: { claims },
    message: 'My food claims fetched',
    meta,
  });
});

const listClaimsForPost = asyncHandler(async (req, res) => {
  const claims = await foodRescueService.listClaimsForPost({
    user: req.user,
    postId: req.params.id,
  });

  return sendResponse(res, {
    data: { claims },
    message: 'Post claims fetched',
  });
});

const verifyPickup = asyncHandler(async (req, res) => {
  const claim = await foodRescueService.verifyPickupCode({
    user: req.user,
    claimId: req.params.id,
    pickupCode: req.body.pickupCode,
  });

  return sendResponse(res, {
    data: { claim },
    message: 'Pickup verified successfully',
  });
});

const cancelClaim = asyncHandler(async (req, res) => {
  const claim = await foodRescueService.cancelFoodClaim({
    user: req.user,
    claimId: req.params.id,
  });

  return sendResponse(res, {
    data: { claim },
    message: 'Food claim cancelled and portions returned',
  });
});

const takedownPost = asyncHandler(async (req, res) => {
  const result = await foodRescueService.takedownFoodPost({
    user: req.user,
    postId: req.params.id,
    reason: req.body.reason,
    ip: getClientIp(req),
  });

  return sendResponse(res, {
    data: result,
    message: 'Food post taken down and active claims cancelled',
  });
});

const getAnalytics = asyncHandler(async (_req, res) => {
  const analytics = await foodRescueService.getFoodRescueAnalytics();
  return sendResponse(res, {
    data: { analytics },
    message: 'Food Rescue analytics fetched',
  });
});

module.exports = {
  createFoodPost,
  listFoodPosts,
  claimFoodPost,
  listMyClaims,
  listClaimsForPost,
  verifyPickup,
  cancelClaim,
  takedownPost,
  getAnalytics,
};
