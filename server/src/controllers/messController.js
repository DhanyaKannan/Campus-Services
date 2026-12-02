const { sendResponse, asyncHandler } = require('../utils/response');
const { getClientIp } = require('../utils/audit');
const messService = require('../services/messService');

const listMesses = asyncHandler(async (req, res) => {
  const messes = await messService.listMesses({ user: req.user });
  return sendResponse(res, {
    data: { messes },
    message: 'Messes fetched',
  });
});

const createMess = asyncHandler(async (req, res) => {
  const mess = await messService.createMess({
    body: req.body,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    statusCode: 201,
    data: { mess },
    message: 'Mess created',
  });
});

const updateMess = asyncHandler(async (req, res) => {
  const mess = await messService.updateMess({
    messId: req.params.id,
    body: req.body,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { mess },
    message: 'Mess updated',
  });
});

const deleteMess = asyncHandler(async (req, res) => {
  const mess = await messService.deleteMess({
    messId: req.params.id,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { id: mess._id },
    message: 'Mess deleted',
  });
});

const upsertDailyMenu = asyncHandler(async (req, res) => {
  const menu = await messService.upsertDailyMenu({
    user: req.user,
    body: req.body,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { menu },
    message: 'Daily menu saved',
  });
});

const copyLastWeek = asyncHandler(async (req, res) => {
  const result = await messService.copyLastWeekMenus({
    user: req.user,
    body: req.body,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: result,
    message: 'Last week menus copied',
  });
});

const listMenus = asyncHandler(async (req, res) => {
  const menus = await messService.listMessMenus({
    user: req.user,
    query: req.query,
  });
  return sendResponse(res, {
    data: { menus },
    message: 'Mess menus fetched',
  });
});

const getStudentMenus = asyncHandler(async (req, res) => {
  const result = await messService.getStudentMenus({
    user: req.user,
  });
  return sendResponse(res, {
    data: result,
    message: 'Student mess menus fetched',
  });
});

const rateMeal = asyncHandler(async (req, res) => {
  const rating = await messService.rateMeal({
    user: req.user,
    menuId: req.params.id,
    meal: req.body.meal,
    rating: req.body.rating,
    comment: req.body.comment,
  });
  return sendResponse(res, {
    statusCode: 201,
    data: { rating },
    message: 'Meal rating submitted',
  });
});

const getMenuRatings = asyncHandler(async (req, res) => {
  const ratings = await messService.getMenuRatings({
    user: req.user,
    menuId: req.params.id,
  });
  return sendResponse(res, {
    data: ratings,
    message: 'Meal rating aggregates fetched',
  });
});

module.exports = {
  listMesses,
  createMess,
  updateMess,
  deleteMess,
  upsertDailyMenu,
  copyLastWeek,
  listMenus,
  getStudentMenus,
  rateMeal,
  getMenuRatings,
};
