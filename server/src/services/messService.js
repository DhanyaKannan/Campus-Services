const ApiError = require('../utils/ApiError');
const { env } = require('../config/env');
const { Mess } = require('../models/Mess');
const { DailyMenu, MEAL_NAMES } = require('../models/DailyMenu');
const { MealRating } = require('../models/MealRating');
const { HostelBlock } = require('../models/HostelBlock');
const { HostelAllocation } = require('../models/HostelAllocation');
const { Notification } = require('../models/Notification');
const { User } = require('../models/User');
const { recordAuditLog } = require('../utils/audit');
const { escapeRegex } = require('../utils/regex');
const { createNotification } = require('./notificationService');
const { assertStudentHasAllocation } = require('./hostelScopeService');

const IST_TIMEZONE = 'Asia/Kolkata';

const MEAL_START_MINUTES = Object.freeze({
  breakfast: 7 * 60, // 07:00 IST
  lunch: 12 * 60, // 12:00 IST
  snacks: 16 * 60 + 30, // 16:30 IST
  dinner: 19 * 60 + 30, // 19:30 IST
});

function getIstDateKeyAndMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(date));

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = Number.parseInt(map.hour, 10) % 24;
  const minute = Number.parseInt(map.minute, 10);
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    hour,
    minutesOfDay: hour * 60 + minute,
  };
}

function addDaysToDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function summarizeMealItems(items = []) {
  return (items || []).map((i) => i.itemName).join(', ');
}

function computeMenuChanges({ oldMeals, newMeals, reason, by, at }) {
  const changes = [];
  for (const meal of MEAL_NAMES) {
    const beforeStr = summarizeMealItems(oldMeals?.[meal]);
    const afterStr = summarizeMealItems(newMeals?.[meal]);
    if (beforeStr !== afterStr) {
      changes.push({
        at,
        by,
        meal,
        from: beforeStr,
        to: afterStr,
        reason,
      });
    }
  }
  if (changes.length === 0) {
    changes.push({
      at,
      by,
      meal: 'all',
      from: '',
      to: '',
      reason,
    });
  }
  return changes;
}

/* -------------------- Mess CRUD (Admin) -------------------- */

async function listMesses({ user }) {
  const filter = {};
  if (user.role === 'staff' && user.messId) {
    filter._id = user.messId;
  }
  return Mess.find(filter)
    .populate('blockIds', 'name hostelType active')
    .sort({ name: 1 });
}

async function createMess({ body, actorId, actorRole, ip }) {
  const existing = await Mess.findOne({
    name: new RegExp(`^${escapeRegex(body.name.trim())}$`, 'i'),
  });
  if (existing) {
    throw new ApiError(409, 'A mess with this name already exists');
  }

  const blockIds = Array.from(new Set(body.blockIds || []));
  if (blockIds.length > 0) {
    const blocks = await HostelBlock.find({ _id: { $in: blockIds }, active: true }).lean();
    if (blocks.length !== blockIds.length) {
      throw new ApiError(400, 'One or more hostel blocks do not exist or are inactive');
    }
    for (const b of blocks) {
      if (!body.hostelTypes.includes(b.hostelType)) {
        throw new ApiError(
          400,
          `Block "${b.name}" (${b.hostelType}) does not match mess hostelTypes`
        );
      }
    }
  }

  const mess = await Mess.create({
    name: body.name.trim(),
    hostelTypes: Array.from(new Set(body.hostelTypes)),
    blockIds,
    active: body.active !== undefined ? body.active : true,
  });

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'MESS_CREATED',
    targetModel: 'Mess',
    targetId: mess._id,
    before: null,
    after: mess.toObject(),
    ip,
  });

  return Mess.findById(mess._id).populate('blockIds', 'name hostelType active');
}

async function updateMess({ messId, body, actorId, actorRole, ip }) {
  const mess = await Mess.findById(messId);
  if (!mess) throw new ApiError(404, 'Mess not found');

  const before = mess.toObject();
  const nextTypes = body.hostelTypes ? Array.from(new Set(body.hostelTypes)) : mess.hostelTypes;
  const nextBlockIds =
    body.blockIds !== undefined ? Array.from(new Set(body.blockIds)) : mess.blockIds;

  if (nextBlockIds.length > 0) {
    const blocks = await HostelBlock.find({ _id: { $in: nextBlockIds }, active: true }).lean();
    if (blocks.length !== nextBlockIds.length) {
      throw new ApiError(400, 'One or more hostel blocks do not exist or are inactive');
    }
    for (const b of blocks) {
      if (!nextTypes.includes(b.hostelType)) {
        throw new ApiError(
          400,
          `Block "${b.name}" (${b.hostelType}) does not match mess hostelTypes`
        );
      }
    }
  }

  if (body.name !== undefined) mess.name = body.name.trim();
  if (body.hostelTypes !== undefined) mess.hostelTypes = nextTypes;
  if (body.blockIds !== undefined) mess.blockIds = nextBlockIds;
  if (body.active !== undefined) mess.active = body.active;
  await mess.save();

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'MESS_UPDATED',
    targetModel: 'Mess',
    targetId: mess._id,
    before,
    after: mess.toObject(),
    ip,
  });

  return Mess.findById(mess._id).populate('blockIds', 'name hostelType active');
}

async function deleteMess({ messId, actorId, actorRole, ip }) {
  const mess = await Mess.findById(messId);
  if (!mess) throw new ApiError(404, 'Mess not found');

  const before = mess.toObject();
  await mess.softDelete(actorId);

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'MESS_DELETED',
    targetModel: 'Mess',
    targetId: mess._id,
    before,
    after: { deletedAt: mess.deletedAt },
    ip,
  });

  return mess;
}

/* -------------------- Mess Audience & Staff Scope -------------------- */

function assertStaffCanManageMess(user, messId) {
  if (user.role === 'admin') return;
  if (user.role === 'staff') {
    if (!user.messId || String(user.messId) !== String(messId)) {
      throw new ApiError(403, 'You are not assigned to manage this mess');
    }
    return;
  }
  throw new ApiError(403, 'Only assigned mess staff or admins can manage mess menus');
}

async function resolveMessAudienceStudents(mess) {
  const filter = {
    active: true,
    userId: { $ne: null },
    hostelType: { $in: mess.hostelTypes || [] },
  };
  if (mess.blockIds && mess.blockIds.length > 0) {
    filter.blockId = { $in: mess.blockIds };
  }
  const allocations = await HostelAllocation.find(filter)
    .populate('userId', 'isActive emailVerified')
    .lean();

  const ids = new Set();
  for (const a of allocations) {
    if (a.userId && a.userId.isActive && a.userId.emailVerified) {
      ids.add(String(a.userId._id));
    }
  }
  return Array.from(ids);
}

async function findMessForStudent(allocation) {
  if (!allocation) return null;
  const blockId = allocation.blockId?._id || allocation.blockId;

  // Prefer mess explicitly mapped to student's blockId
  if (blockId) {
    const byBlock = await Mess.findOne({
      active: true,
      blockIds: blockId,
    });
    if (byBlock) return byBlock;
  }

  // Fallback to mess serving student's hostelType with no specific blockIds restriction
  return Mess.findOne({
    active: true,
    hostelTypes: allocation.hostelType,
    blockIds: { $size: 0 },
  });
}

/* -------------------- Daily Menu Publish, Edit & Copy -------------------- */

async function upsertDailyMenu({ user, body, ip }) {
  const mess = await Mess.findById(body.messId);
  if (!mess || !mess.active) {
    throw new ApiError(404, 'Active mess not found');
  }

  assertStaffCanManageMess(user, mess._id);

  const now = new Date();
  let menu = await DailyMenu.findOne({ messId: mess._id, date: body.date });

  if (!menu) {
    menu = await DailyMenu.create({
      messId: mess._id,
      date: body.date,
      meals: body.meals,
      publishedBy: user._id,
      publishedAt: now,
      version: 1,
      changes: [],
    });

    await recordAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: 'MESS_MENU_PUBLISHED',
      targetModel: 'DailyMenu',
      targetId: menu._id,
      before: null,
      after: { messId: mess._id, date: body.date, version: 1 },
      ip,
    });

    return menu;
  }

  // Editing an already-published menu requires a reason!
  if (menu.publishedAt && (!body.reason || !body.reason.trim())) {
    throw new ApiError(400, 'A reason is required when changing an already published menu');
  }

  const before = {
    version: menu.version,
    meals: menu.meals,
  };

  const newChanges = menu.publishedAt
    ? computeMenuChanges({
        oldMeals: menu.meals,
        newMeals: body.meals,
        reason: body.reason.trim(),
        by: user._id,
        at: now,
      })
    : [];

  menu.meals = body.meals;
  if (!menu.publishedAt) {
    menu.publishedAt = now;
    menu.publishedBy = user._id;
  } else {
    menu.version = (menu.version || 1) + 1;
    menu.changes = [...(menu.changes || []), ...newChanges];
  }
  await menu.save();

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'MESS_MENU_UPDATED',
    targetModel: 'DailyMenu',
    targetId: menu._id,
    before,
    after: {
      version: menu.version,
      reason: body.reason?.trim() || '',
      changesCount: menu.changes.length,
    },
    ip,
  });

  if (newChanges.length > 0) {
    const studentIds = await resolveMessAudienceStudents(mess);
    const reasonText = body.reason.trim();
    for (const sid of studentIds) {
      await createNotification({
        userId: sid,
        type: 'hostel',
        title: `Mess menu updated (${menu.date})`,
        body: `${mess.name}: ${reasonText}`,
        refType: 'mess_menu',
        refId: menu._id,
        link: '/mess',
      });
    }
  }

  return menu;
}

async function copyLastWeekMenus({ user, body, ip }) {
  const mess = await Mess.findById(body.messId);
  if (!mess || !mess.active) {
    throw new ApiError(404, 'Active mess not found');
  }
  assertStaffCanManageMess(user, mess._id);

  const dates = [];
  let cursor = body.startDate;
  for (let i = 0; i < 14; i += 1) {
    dates.push(cursor);
    if (cursor >= body.endDate) break;
    cursor = addDaysToDateKey(cursor, 1);
  }
  if (dates[dates.length - 1] !== body.endDate) {
    throw new ApiError(400, 'Date range cannot exceed 14 days');
  }

  const now = new Date();
  let copiedCount = 0;
  let skippedCount = 0;
  const copiedMenus = [];

  for (const targetDate of dates) {
    const sourceDate = addDaysToDateKey(targetDate, -7);
    const sourceMenu = await DailyMenu.findOne({ messId: mess._id, date: sourceDate }).lean();
    if (!sourceMenu) {
      skippedCount += 1;
      continue;
    }

    const existingTarget = await DailyMenu.findOne({ messId: mess._id, date: targetDate });
    if (existingTarget && !body.overwrite) {
      skippedCount += 1;
      continue;
    }

    if (!existingTarget) {
      const created = await DailyMenu.create({
        messId: mess._id,
        date: targetDate,
        meals: sourceMenu.meals,
        publishedBy: user._id,
        publishedAt: now,
        version: 1,
        changes: [],
      });
      copiedMenus.push(created);
      copiedCount += 1;
    } else {
      existingTarget.meals = sourceMenu.meals;
      existingTarget.version = (existingTarget.version || 1) + 1;
      existingTarget.changes.push({
        at: now,
        by: user._id,
        meal: 'all',
        from: '',
        to: '',
        reason: body.reason?.trim() || `Copied from ${sourceDate}`,
      });
      await existingTarget.save();
      copiedMenus.push(existingTarget);
      copiedCount += 1;
    }
  }

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'MESS_MENU_COPIED_LAST_WEEK',
    targetModel: 'DailyMenu',
    targetId: mess._id,
    before: null,
    after: {
      startDate: body.startDate,
      endDate: body.endDate,
      copiedCount,
      skippedCount,
    },
    ip,
  });

  return { copiedCount, skippedCount, menus: copiedMenus };
}

async function listMessMenus({ user, query = {} }) {
  if (!['staff', 'admin'].includes(user.role)) {
    throw new ApiError(403, 'Not authorized');
  }

  const targetMessId = user.role === 'staff' ? user.messId : query.messId || null;
  if (user.role === 'staff' && !targetMessId) {
    throw new ApiError(403, 'No mess assigned to your staff account');
  }

  const filter = {};
  if (targetMessId) filter.messId = targetMessId;
  if (query.startDate || query.endDate) {
    filter.date = {};
    if (query.startDate) filter.date.$gte = query.startDate;
    if (query.endDate) filter.date.$lte = query.endDate;
  }

  const menus = await DailyMenu.find(filter)
    .populate('messId', 'name hostelTypes')
    .populate('publishedBy', 'name')
    .sort({ date: -1 })
    .limit(30);

  return menus;
}

/* -------------------- Tomorrow Reminder (Lazy + Cron) -------------------- */

/**
 * Checks whether tomorrow's menu is unpublished past MENU_PUBLISH_REMINDER_HOUR (IST)
 * and sends at most one Notification per (messId, tomorrowDate) to assigned mess staff.
 */
async function checkTomorrowMenuReminders({ messId = null, now = new Date(), reminderHour = env.MENU_PUBLISH_REMINDER_HOUR } = {}) {
  const ist = getIstDateKeyAndMinutes(now);
  if (ist.hour < reminderHour) {
    return 0;
  }

  const tomorrowDate = addDaysToDateKey(ist.dateKey, 1);
  const messFilter = { active: true };
  if (messId) messFilter._id = messId;

  const messes = await Mess.find(messFilter).lean();
  let notifiedCount = 0;

  for (const mess of messes) {
    const tomorrowMenuExists = await DailyMenu.exists({
      messId: mess._id,
      date: tomorrowDate,
      publishedAt: { $ne: null },
    });

    if (tomorrowMenuExists) continue;

    const staffList = await User.find({
      role: 'staff',
      messId: mess._id,
      isActive: true,
    })
      .select('_id')
      .lean();

    const expectedTitle = `Tomorrow's mess menu not published (${tomorrowDate})`;

    for (const staffUser of staffList) {
      const alreadySent = await Notification.exists({
        userId: staffUser._id,
        refType: 'mess_reminder',
        refId: mess._id,
        title: expectedTitle,
      });

      if (!alreadySent) {
        await createNotification({
          userId: staffUser._id,
          type: 'hostel',
          title: expectedTitle,
          body: `Please publish ${mess.name} menu for ${tomorrowDate}.`,
          refType: 'mess_reminder',
          refId: mess._id,
          link: '/mess/manage',
        });
        notifiedCount += 1;
      }
    }
  }

  return notifiedCount;
}

/* -------------------- Student View & Meal Ratings -------------------- */

async function getStudentMenus({ user, now = new Date() }) {
  const { isLegacy, allocation } = await assertStudentHasAllocation(user);
  if (isLegacy || !allocation) {
    throw new ApiError(403, 'Active hostel allocation required to view mess menus');
  }

  const mess = await findMessForStudent(allocation);
  if (!mess) {
    return {
      mess: null,
      todayDate: getIstDateKeyAndMinutes(now).dateKey,
      tomorrowDate: addDaysToDateKey(getIstDateKeyAndMinutes(now).dateKey, 1),
      todayMenu: null,
      tomorrowMenu: null,
      weekMenus: [],
      myRatings: [],
      dietPreference: user.dietPreference || '',
    };
  }

  // Lazy reminder check when student loads mess menu after reminder hour
  await checkTomorrowMenuReminders({ messId: mess._id, now }).catch(() => {});

  const { dateKey: todayDate } = getIstDateKeyAndMinutes(now);
  const tomorrowDate = addDaysToDateKey(todayDate, 1);
  const weekEndDate = addDaysToDateKey(todayDate, 6);

  const weekMenus = await DailyMenu.find({
    messId: mess._id,
    date: { $gte: todayDate, $lte: weekEndDate },
    publishedAt: { $ne: null },
  })
    .populate('publishedBy', 'name')
    .sort({ date: 1 })
    .lean();

  const todayMenu = weekMenus.find((m) => m.date === todayDate) || null;
  const tomorrowMenu = weekMenus.find((m) => m.date === tomorrowDate) || null;

  const menuIds = weekMenus.map((m) => m._id);
  const myRatings =
    menuIds.length > 0
      ? await MealRating.find({
          menuId: { $in: menuIds },
          studentId: user._id,
        }).lean()
      : [];

  return {
    mess,
    todayDate,
    tomorrowDate,
    todayMenu,
    tomorrowMenu,
    weekMenus,
    myRatings,
    dietPreference: user.dietPreference || '',
  };
}

async function rateMeal({ user, menuId, meal, rating, comment, now = new Date() }) {
  const { isLegacy, allocation } = await assertStudentHasAllocation(user);
  if (isLegacy || !allocation) {
    throw new ApiError(403, 'Active hostel allocation required to rate meals');
  }

  const menu = await DailyMenu.findById(menuId);
  if (!menu || !menu.publishedAt) {
    throw new ApiError(404, 'Published menu not found');
  }

  const studentMess = await findMessForStudent(allocation);
  if (!studentMess || String(studentMess._id) !== String(menu.messId)) {
    throw new ApiError(403, 'You can only rate meals for your assigned hostel mess');
  }

  const { dateKey: todayDate, minutesOfDay } = getIstDateKeyAndMinutes(now);
  if (menu.date > todayDate) {
    throw new ApiError(400, 'Cannot rate a future date meal');
  }
  const mealStartMin = MEAL_START_MINUTES[meal] ?? 0;
  if (menu.date === todayDate && minutesOfDay < mealStartMin) {
    throw new ApiError(400, `You can rate ${meal} only after its meal time`);
  }

  const existing = await MealRating.findOne({
    menuId: menu._id,
    meal,
    studentId: user._id,
  });
  if (existing) {
    throw new ApiError(409, `You have already rated ${meal} for ${menu.date}`);
  }

  const created = await MealRating.create({
    menuId: menu._id,
    messId: menu.messId,
    date: menu.date,
    meal,
    studentId: user._id,
    rating,
    comment: comment || '',
  });

  return created;
}

/**
 * Returns anonymous rating aggregates and comments (NO student names or IDs) for staff/admin.
 */
async function getMenuRatings({ user, menuId }) {
  if (!['staff', 'admin'].includes(user.role)) {
    throw new ApiError(403, 'Not authorized');
  }

  const menu = await DailyMenu.findById(menuId).lean();
  if (!menu) throw new ApiError(404, 'Menu not found');

  if (user.role === 'staff') {
    assertStaffCanManageMess(user, menu.messId);
  }

  const ratings = await MealRating.find({ menuId: menu._id })
    .select('meal rating comment createdAt -_id')
    .sort({ createdAt: -1 })
    .lean();

  const summary = {};
  for (const m of MEAL_NAMES) {
    summary[m] = { good: 0, ok: 0, poor: 0, total: 0 };
  }

  const comments = [];
  for (const r of ratings) {
    if (summary[r.meal]) {
      summary[r.meal][r.rating] += 1;
      summary[r.meal].total += 1;
    }
    if (r.comment) {
      comments.push({
        meal: r.meal,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt,
      });
    }
  }

  return {
    menuId: menu._id,
    date: menu.date,
    summary,
    comments,
  };
}

module.exports = {
  MEAL_START_MINUTES,
  getIstDateKeyAndMinutes,
  addDaysToDateKey,
  listMesses,
  createMess,
  updateMess,
  deleteMess,
  upsertDailyMenu,
  copyLastWeekMenus,
  listMessMenus,
  checkTomorrowMenuReminders,
  getStudentMenus,
  rateMeal,
  getMenuRatings,
};
