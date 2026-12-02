const ApiError = require('../utils/ApiError');
const { OutPass } = require('../models/OutPass');
const { User } = require('../models/User');
const { WardenAssignment } = require('../models/WardenAssignment');
const ManagementContact = require('../models/ManagementContact');
const { getHostelSettings } = require('../models/HostelSettings');
const { recordAuditLog } = require('../utils/audit');
const { parsePagination, buildPaginationMeta } = require('../utils/response');
const { escapeRegex } = require('../utils/regex');
const { createNotification } = require('./notificationService');
const { generateTotpSecret, generateCurrentTotp, verifyTotpCode } = require('../utils/totp');
const {
  getWardenScope,
  canUserAccessOutPass,
  assertStudentHasAllocation,
  resolveOutPassApprover,
  canWardenDecideOutPass,
  isAssignmentOnLeave,
} = require('./hostelScopeService');

const IST_TIMEZONE = 'Asia/Kolkata';
const MAX_VERIFY_FAILURES = 5;
const VERIFY_LOCK_MS = 15 * 60 * 1000;

function parseHhMmToMinutes(hhMm) {
  const [h, m] = String(hhMm || '00:00')
    .split(':')
    .map((n) => Number.parseInt(n, 10));
  return (h || 0) * 60 + (m || 0);
}

/**
 * Converts a UTC Date into IST calendar date key (YYYY-MM-DD) and minutes since midnight.
 */
function getIstDateAndMinutes(date) {
  const d = new Date(date);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = Number.parseInt(map.hour, 10) % 24;
  const minute = Number.parseInt(map.minute, 10);
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    minutesOfDay: hour * 60 + minute,
  };
}

function formatIstForCsv(date) {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}

function validateWindowAgainstSettings({ from, to, outPassSettings, checkMaxHours = true }) {
  const fromDate = new Date(from);
  const toDate = new Date(to);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw new ApiError(400, 'Invalid from/to timestamps');
  }
  if (toDate <= fromDate) {
    throw new ApiError(400, 'End time must be after start time');
  }

  if (checkMaxHours) {
    const durationHours = (toDate.getTime() - fromDate.getTime()) / (60 * 60 * 1000);
    if (durationHours > outPassSettings.maxHoursPerPass) {
      throw new ApiError(
        400,
        `Requested duration (${durationHours.toFixed(1)}h) exceeds max ${outPassSettings.maxHoursPerPass}h per pass`
      );
    }
  }

  const startMin = parseHhMmToMinutes(outPassSettings.allowedStart);
  const endMin = parseHhMmToMinutes(outPassSettings.allowedEnd);
  const fromIst = getIstDateAndMinutes(fromDate);
  const toIst = getIstDateAndMinutes(toDate);

  if (fromIst.dateKey !== toIst.dateKey) {
    throw new ApiError(
      400,
      `Out pass must start and end on the same IST day within ${outPassSettings.allowedStart}–${outPassSettings.allowedEnd} curfew`
    );
  }
  if (fromIst.minutesOfDay < startMin || toIst.minutesOfDay > endMin) {
    throw new ApiError(
      400,
      `Out pass times must stay within allowed IST curfew (${outPassSettings.allowedStart}–${outPassSettings.allowedEnd})`
    );
  }
}

function getEffectiveWindow(pass) {
  const segments = pass.segments || [];
  if (segments.length === 0) {
    return { effectiveStart: null, effectiveEnd: null };
  }
  const approvedSegments = segments.filter((s) => s.status === 'approved');
  const firstStart = new Date(segments[0].from);
  const lastApproved =
    approvedSegments.length > 0
      ? new Date(approvedSegments[approvedSegments.length - 1].to)
      : new Date(segments[0].to);

  return {
    effectiveStart: firstStart,
    effectiveEnd: lastApproved,
  };
}

function getMovementFlags(pass) {
  const movements = pass.movements || [];
  const outMove = movements.find((m) => m.type === 'OUT') || null;
  const inMove = movements.find((m) => m.type === 'IN') || null;
  return { outMove, inMove };
}

/**
 * Lazily computes overdue, expiry, approval escalation, reminder, and extension eligibility.
 * Optionally attaches live TOTP code ONLY for the owning student.
 */
async function serializeOutPasses(
  docs,
  { now = new Date(), includeTotpForStudentId = null, settingsCache = new Map() } = {}
) {
  if (!docs || docs.length === 0) return [];

  const approverCache = new Map();

  async function getCachedSettings(hostelType) {
    if (!settingsCache.has(hostelType)) {
      settingsCache.set(hostelType, await getHostelSettings(hostelType));
    }
    return settingsCache.get(hostelType);
  }

  async function getUserSummary(userId) {
    if (!userId) return null;
    const key = String(userId);
    if (!approverCache.has(key)) {
      approverCache.set(key, await User.findById(userId).select('name email role').lean());
    }
    return approverCache.get(key);
  }

  const out = [];
  for (const doc of docs) {
    const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
    delete obj.totpSecret;

    const settings = await getCachedSettings(obj.hostelType);
    const outCfg = settings.outPass;
    const { effectiveStart, effectiveEnd } = getEffectiveWindow(obj);
    const { outMove, inMove } = getMovementFlags(obj);

    const pendingExtension = (obj.segments || []).find(
      (s) => s.kind === 'extension' && s.status === 'requested'
    );
    const extensionCount = (obj.segments || []).filter(
      (s) => s.kind === 'extension' && s.status !== 'rejected'
    ).length;

    let effectiveStatus = obj.status;
    if (effectiveStatus === 'approved' && !outMove && effectiveEnd && now > effectiveEnd) {
      effectiveStatus = 'expired';
    }

    const isOverdue = Boolean(
      effectiveStatus === 'active' && outMove && !inMove && effectiveEnd && now > effectiveEnd
    );
    const overdueMinutes =
      isOverdue && effectiveEnd
        ? Math.max(1, Math.ceil((now.getTime() - effectiveEnd.getTime()) / 60000))
        : 0;

    // Lazy escalation for pending pass or pending extension
    let approvalEscalationLevel = obj.approvalEscalationLevel || 0;
    let currentApprover = obj.currentApproverId || null;

    if (effectiveStatus === 'requested' || pendingExtension) {
      const requestedAt = pendingExtension ? pendingExtension.requestedAt : obj.createdAt;
      const esc = await resolveOutPassApprover({
        blockId: obj.blockId?._id || obj.blockId,
        level: obj.level,
        requestedAt,
        approvalEscalationMinutes: outCfg.approvalEscalationMinutes,
        now,
      });
      approvalEscalationLevel = esc.escalationLevel;
      if (esc.approverId) {
        currentApprover = await getUserSummary(esc.approverId);
      }
    }

    const reminderDueAt =
      effectiveEnd && ['approved', 'active'].includes(effectiveStatus)
        ? new Date(effectiveEnd.getTime() - 5 * 60 * 1000)
        : null;
    const endingSoon = Boolean(
      reminderDueAt &&
        effectiveEnd &&
        now >= reminderDueAt &&
        now <= effectiveEnd &&
        ['approved', 'active'].includes(effectiveStatus)
    );

    const extWindowOpenAt = effectiveEnd
      ? new Date(effectiveEnd.getTime() - outCfg.extensionWindowMinutes * 60 * 1000)
      : null;
    const canRequestExtension = Boolean(
      ['approved', 'active'].includes(effectiveStatus) &&
        !inMove &&
        !pendingExtension &&
        extensionCount < outCfg.maxExtensions &&
        extWindowOpenAt &&
        now >= extWindowOpenAt
    );

    obj.status = effectiveStatus;
    obj.effectiveStart = effectiveStart;
    obj.effectiveEnd = effectiveEnd;
    obj.isOverdue = isOverdue;
    obj.overdueMinutes = overdueMinutes;
    obj.hasPendingExtension = Boolean(pendingExtension);
    obj.extensionCount = extensionCount;
    obj.maxExtensions = outCfg.maxExtensions;
    obj.canRequestExtension = canRequestExtension;
    obj.approvalEscalationLevel = approvalEscalationLevel;
    obj.currentApproverId = currentApprover;
    obj.reminderDueAt = reminderDueAt;
    obj.endingSoon = endingSoon;

    const ownerIdStr = String(obj.studentId?._id || obj.studentId);
    if (
      includeTotpForStudentId &&
      String(includeTotpForStudentId) === ownerIdStr &&
      doc.totpSecret &&
      ['approved', 'active'].includes(effectiveStatus)
    ) {
      const totp = generateCurrentTotp(doc.totpSecret, now.getTime());
      obj.totp = {
        ...totp,
        qrPayload: JSON.stringify({ passId: String(obj._id), code: totp.code }),
      };
    }

    out.push(obj);
  }

  return out;
}

async function serializeOutPass(doc, opts = {}) {
  const [item] = await serializeOutPasses([doc], opts);
  return item;
}

/* -------------------- Student & Warden OutPass Creation -------------------- */

async function createStudentOutPass({ user, body }) {
  const { isLegacy, allocation, block } = await assertStudentHasAllocation(user);
  if (isLegacy || !allocation || !block) {
    throw new ApiError(
      403,
      'An active hostel allocation is required to request an online out pass'
    );
  }

  const now = new Date();
  const settings = await getHostelSettings(allocation.hostelType);
  const outCfg = settings.outPass;

  if (!outCfg.reasonCategories.includes(body.reasonCategory)) {
    throw new ApiError(400, `Invalid reason category for ${allocation.hostelType} hostel`);
  }

  const fromDate = new Date(body.from);
  const toDate = new Date(body.to);
  if (fromDate.getTime() < now.getTime() - 5 * 60 * 1000) {
    throw new ApiError(400, 'Start time cannot be in the past');
  }

  validateWindowAgainstSettings({ from: fromDate, to: toDate, outPassSettings: outCfg });

  // Weekly pass limit (rolling 7 days, non-rejected/non-cancelled)
  const weekCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const weeklyCount = await OutPass.countDocuments({
    studentId: user._id,
    status: { $nin: ['rejected', 'cancelled'] },
    createdAt: { $gte: weekCutoff },
  });
  if (weeklyCount >= outCfg.maxPassesPerWeek) {
    throw new ApiError(
      400,
      `Weekly out pass limit (${outCfg.maxPassesPerWeek} per week) reached`
    );
  }

  // One open pass at a time + no overlap
  const candidatePasses = await OutPass.find({
    studentId: user._id,
    status: { $nin: ['rejected', 'cancelled'] },
  }).lean();

  for (const existing of candidatePasses) {
    const { effectiveStart, effectiveEnd } = getEffectiveWindow(existing);
    const { outMove } = getMovementFlags(existing);

    const isUnusedExpired =
      existing.status === 'approved' && !outMove && effectiveEnd && now > effectiveEnd;

    if (
      ['requested', 'approved', 'active'].includes(existing.status) &&
      !isUnusedExpired
    ) {
      throw new ApiError(409, 'You already have an open or active out pass');
    }

    if (
      !isUnusedExpired &&
      effectiveStart &&
      effectiveEnd &&
      fromDate < effectiveEnd &&
      toDate > effectiveStart
    ) {
      throw new ApiError(409, 'Requested window overlaps with an existing out pass');
    }
  }

  const approverInfo = await resolveOutPassApprover({
    blockId: block._id,
    level: allocation.level,
    requestedAt: now,
    approvalEscalationMinutes: outCfg.approvalEscalationMinutes,
    now,
  });

  const outPass = await OutPass.create({
    studentId: user._id,
    rollNumber: allocation.rollNumber,
    hostelType: allocation.hostelType,
    blockId: block._id,
    hostelBlock: block.name,
    level: allocation.level,
    roomNumber: allocation.roomNumber,
    reasonCategory: body.reasonCategory,
    reasonNote: body.reasonNote || '',
    status: 'requested',
    createdBy: user._id,
    totpSecret: generateTotpSecret(),
    currentApproverId: approverInfo.approverId,
    approvalEscalationLevel: approverInfo.escalationLevel,
    segments: [
      {
        from: fromDate,
        to: toDate,
        kind: 'original',
        status: 'requested',
        requestedAt: now,
        note: body.reasonNote || '',
      },
    ],
  });

  if (approverInfo.approverId) {
    await createNotification({
      userId: approverInfo.approverId,
      type: 'outpass',
      title: 'New out pass approval request',
      body: `${user.name} (${allocation.rollNumber}, ${block.name}) requested an out pass.`,
      refType: 'outpass',
      refId: outPass._id,
      link: '/dashboard',
    });
  }

  return getOutPassDetail({ user, outPassId: outPass._id });
}

async function generateDirectOutPass({ user, body, ip }) {
  let student = null;
  if (body.studentId) {
    student = await User.findById(body.studentId);
  } else if (body.rollNumber) {
    student = await User.findOne({ rollNumber: body.rollNumber.trim().toUpperCase(), role: 'student' });
  }
  if (!student || student.role !== 'student') {
    throw new ApiError(404, 'Student not found');
  }

  const { isLegacy, allocation, block } = await assertStudentHasAllocation(student);
  if (isLegacy || !allocation || !block) {
    throw new ApiError(400, 'Student must have an active hostel allocation');
  }

  const now = new Date();
  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    const inScope = scope.pairs.some(
      (p) =>
        String(p.blockId) === String(block._id) &&
        p.level === allocation.level &&
        p.hostelType === allocation.hostelType
    );
    if (!inScope) {
      throw new ApiError(403, 'This student is outside your assigned hostel scope');
    }
  }

  const fromDate = new Date(body.from);
  const toDate = new Date(body.to);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime()) || toDate <= fromDate) {
    throw new ApiError(400, 'End time must be after start time');
  }

  // Ensure student doesn't already have an active OUT pass
  const activePass = await OutPass.findOne({
    studentId: student._id,
    status: { $in: ['requested', 'approved', 'active'] },
  });
  if (activePass) {
    const { effectiveEnd } = getEffectiveWindow(activePass);
    const { outMove } = getMovementFlags(activePass);
    const isUnusedExpired =
      activePass.status === 'approved' && !outMove && effectiveEnd && now > effectiveEnd;
    if (!isUnusedExpired) {
      throw new ApiError(409, 'Student already has an open or active out pass');
    }
  }

  const reminderDueAt = new Date(toDate.getTime() - 5 * 60 * 1000);

  const outPass = await OutPass.create({
    studentId: student._id,
    rollNumber: allocation.rollNumber,
    hostelType: allocation.hostelType,
    blockId: block._id,
    hostelBlock: block.name,
    level: allocation.level,
    roomNumber: allocation.roomNumber,
    reasonCategory: body.reasonCategory,
    reasonNote: body.reasonNote || '',
    status: 'approved',
    createdBy: user._id,
    approvedBy: user._id,
    approvedAt: now,
    totpSecret: generateTotpSecret(),
    currentApproverId: user._id,
    approvalEscalationLevel: 0,
    reminderDueAt,
    segments: [
      {
        from: fromDate,
        to: toDate,
        kind: 'original',
        status: 'approved',
        requestedAt: now,
        decidedBy: user._id,
        decidedAt: now,
        note: body.reasonNote || 'Direct pass generated by warden/admin',
      },
    ],
  });

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'OUTPASS_GENERATED_DIRECT',
    targetModel: 'OutPass',
    targetId: outPass._id,
    before: null,
    after: {
      studentId: student._id,
      rollNumber: allocation.rollNumber,
      from: fromDate,
      to: toDate,
    },
    ip,
  });

  await createNotification({
    userId: student._id,
    type: 'outpass',
    title: 'Out pass issued',
    body: `An approved out pass was issued for you (${formatIstForCsv(fromDate)} – ${formatIstForCsv(toDate)}).`,
    refType: 'outpass',
    refId: outPass._id,
    link: '/outpass',
    reminderDueAt,
  });

  return getOutPassDetail({ user, outPassId: outPass._id });
}

/* -------------------- Queries -------------------- */

async function listMyOutPasses({ user, query = {} }) {
  await assertStudentHasAllocation(user);
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 20 });
  const filter = { studentId: user._id };
  if (query.status) filter.status = query.status;

  const [rows, total] = await Promise.all([
    OutPass.find(filter)
      .select('+totpSecret')
      .populate('approvedBy', 'name role')
      .populate('currentApproverId', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    OutPass.countDocuments(filter),
  ]);

  const passes = await serializeOutPasses(rows, {
    now: new Date(),
    includeTotpForStudentId: user._id,
  });

  return {
    outPasses: passes,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function getMyActiveOutPass({ user }) {
  const { isLegacy, allocation } = await assertStudentHasAllocation(user);
  if (isLegacy || !allocation) {
    throw new ApiError(403, 'Active hostel allocation required');
  }

  const now = new Date();
  const settings = await getHostelSettings(allocation.hostelType);

  const candidates = await OutPass.find({
    studentId: user._id,
    status: { $in: ['requested', 'approved', 'active'] },
  })
    .select('+totpSecret')
    .populate('approvedBy', 'name role')
    .populate('currentApproverId', 'name email role')
    .sort({ createdAt: -1 })
    .limit(5);

  const serialized = await serializeOutPasses(candidates, {
    now,
    includeTotpForStudentId: user._id,
  });

  const activePass =
    serialized.find((p) => ['requested', 'approved', 'active'].includes(p.status)) || null;

  return {
    activePass,
    settings: settings.outPass,
  };
}

async function getMyWardenContact({ user }) {
  const { isLegacy, allocation, block } = await assertStudentHasAllocation(user);
  if (isLegacy || !allocation || !block) {
    throw new ApiError(403, 'Active hostel allocation required');
  }

  const now = new Date();
  const assignments = await WardenAssignment.find({
    blockIds: block._id,
    levels: allocation.level,
  })
    .populate('wardenId', 'name phone role isActive')
    .populate('delegateToId', 'name phone role isActive')
    .sort({ role: 1, createdAt: 1 })
    .lean();

  const primary = assignments.find((a) => a.role === 'primary');
  const backup = assignments.find((a) => a.role === 'backup');

  let contactUser = null;
  if (primary) {
    if (isAssignmentOnLeave(primary, now) && primary.delegateToId?.isActive) {
      contactUser = primary.delegateToId;
    } else if (!isAssignmentOnLeave(primary, now) && primary.wardenId?.isActive) {
      contactUser = primary.wardenId;
    }
  }
  if (!contactUser && backup && backup.wardenId?.isActive) {
    contactUser = backup.wardenId;
  }

  if (contactUser && contactUser.phone) {
    return {
      name: contactUser.name,
      phone: contactUser.phone,
      role: 'warden',
      office: `${block.name} (${allocation.level})`,
    };
  }

  // Fall back to ManagementContact directory (existing contact)
  const mgmt = await ManagementContact.findOne({
    $or: [{ title: /warden/i }, { title: /hostel/i }],
  })
    .sort({ order: 1 })
    .lean();

  if (mgmt) {
    return {
      name: mgmt.name,
      phone: mgmt.phone,
      role: mgmt.title,
      office: mgmt.office,
    };
  }

  return null;
}

async function getOutPassDetail({ user, outPassId }) {
  const outPass = await OutPass.findById(outPassId)
    .select('+totpSecret')
    .populate('studentId', 'name rollNumber hostelBlock level hostelType roomNumber profilePhoto profilePhotoConsent')
    .populate('approvedBy', 'name role')
    .populate('currentApproverId', 'name email role')
    .populate('segments.decidedBy', 'name role')
    .populate('movements.recordedBy', 'name role');

  if (!outPass) {
    throw new ApiError(404, 'Out pass not found');
  }

  if (!(await canUserAccessOutPass(user, outPass))) {
    throw new ApiError(403, 'You do not have permission to view this out pass');
  }

  return serializeOutPass(outPass, {
    now: new Date(),
    includeTotpForStudentId: user.role === 'student' ? user._id : null,
  });
}

/* -------------------- Extension & Decisions -------------------- */

async function requestExtension({ user, outPassId, body }) {
  await assertStudentHasAllocation(user);
  const outPass = await OutPass.findById(outPassId).select('+totpSecret');
  if (!outPass) {
    throw new ApiError(404, 'Out pass not found');
  }
  if (String(outPass.studentId) !== String(user._id)) {
    throw new ApiError(403, 'Only the pass owner can request an extension');
  }

  const now = new Date();
  const { outMove, inMove } = getMovementFlags(outPass);
  const { effectiveEnd } = getEffectiveWindow(outPass);

  if (inMove || ['rejected', 'cancelled', 'returned', 'late_return'].includes(outPass.status)) {
    throw new ApiError(400, 'Cannot extend a closed, cancelled, or returned pass');
  }
  if (outPass.status === 'requested') {
    throw new ApiError(400, 'Out pass must be approved before requesting an extension');
  }
  if (outPass.status === 'approved' && !outMove && effectiveEnd && now > effectiveEnd) {
    throw new ApiError(400, 'Unused pass has expired');
  }

  const hasPendingExt = (outPass.segments || []).some(
    (s) => s.kind === 'extension' && s.status === 'requested'
  );
  if (hasPendingExt) {
    throw new ApiError(409, 'An extension request is already pending approval');
  }

  const settings = await getHostelSettings(outPass.hostelType);
  const outCfg = settings.outPass;

  const existingExtensions = (outPass.segments || []).filter(
    (s) => s.kind === 'extension' && s.status !== 'rejected'
  );
  if (existingExtensions.length >= outCfg.maxExtensions) {
    throw new ApiError(400, `Maximum extensions (${outCfg.maxExtensions}) reached for this pass`);
  }

  const windowOpensAt = new Date(
    effectiveEnd.getTime() - outCfg.extensionWindowMinutes * 60 * 1000
  );
  if (now < windowOpensAt) {
    throw new ApiError(
      400,
      `Extensions can only be requested starting ${outCfg.extensionWindowMinutes} minutes before current end`
    );
  }

  if (body.from) {
    const providedFrom = new Date(body.from);
    if (Math.abs(providedFrom.getTime() - effectiveEnd.getTime()) > 1000) {
      throw new ApiError(
        400,
        'Extension start ("from") must equal the current effective end time'
      );
    }
  }

  const newTo = new Date(body.to);
  validateWindowAgainstSettings({
    from: effectiveEnd,
    to: newTo,
    outPassSettings: outCfg,
    checkMaxHours: false,
  });

  const approverInfo = await resolveOutPassApprover({
    blockId: outPass.blockId,
    level: outPass.level,
    requestedAt: now,
    approvalEscalationMinutes: outCfg.approvalEscalationMinutes,
    now,
  });

  outPass.segments.push({
    from: effectiveEnd,
    to: newTo,
    kind: 'extension',
    status: 'requested',
    requestedAt: now,
    note: body.note || '',
  });
  outPass.currentApproverId = approverInfo.approverId;
  outPass.approvalEscalationLevel = approverInfo.escalationLevel;
  await outPass.save();

  if (approverInfo.approverId) {
    await createNotification({
      userId: approverInfo.approverId,
      type: 'outpass',
      title: 'Out pass extension requested',
      body: `${user.name} (${outPass.rollNumber}) requested an extension until ${formatIstForCsv(newTo)}.`,
      refType: 'outpass',
      refId: outPass._id,
      link: '/dashboard',
    });
  }

  return getOutPassDetail({ user, outPassId: outPass._id });
}

async function decideOutPass({ user, outPassId, decision, reason, ip }) {
  const outPass = await OutPass.findById(outPassId);
  if (!outPass) {
    throw new ApiError(404, 'Out pass not found');
  }

  const now = new Date();
  const settings = await getHostelSettings(outPass.hostelType);
  const outCfg = settings.outPass;

  const pendingExtIndex = (outPass.segments || []).findIndex(
    (s) => s.kind === 'extension' && s.status === 'requested'
  );
  const isExtensionDecision = pendingExtIndex !== -1 && outPass.status !== 'requested';

  if (outPass.status !== 'requested' && !isExtensionDecision) {
    throw new ApiError(400, 'No pending approval or extension request found on this out pass');
  }

  const requestedAt = isExtensionDecision
    ? outPass.segments[pendingExtIndex].requestedAt
    : outPass.createdAt;

  const access = await canWardenDecideOutPass({
    user,
    blockId: outPass.blockId,
    hostelBlock: outPass.hostelBlock,
    level: outPass.level,
    hostelType: outPass.hostelType,
    requestedAt,
    approvalEscalationMinutes: outCfg.approvalEscalationMinutes,
    now,
  });

  if (!access.allowed) {
    throw new ApiError(403, access.reason);
  }

  if (decision === 'reject' && (!reason || !reason.trim())) {
    throw new ApiError(400, 'Rejection reason is required');
  }

  const before = {
    status: outPass.status,
    segments: outPass.segments.map((s) => ({ kind: s.kind, status: s.status, to: s.to })),
  };

  if (!isExtensionDecision) {
    const orig = outPass.segments[0];
    if (decision === 'approve') {
      outPass.status = 'approved';
      outPass.approvedBy = user._id;
      outPass.approvedAt = now;
      outPass.reminderDueAt = new Date(new Date(orig.to).getTime() - 5 * 60 * 1000);
      orig.status = 'approved';
      orig.decidedBy = user._id;
      orig.decidedAt = now;
    } else {
      outPass.status = 'rejected';
      outPass.rejectionReason = reason.trim();
      orig.status = 'rejected';
      orig.decidedBy = user._id;
      orig.decidedAt = now;
      orig.note = reason.trim();
    }
    await outPass.save();

    await recordAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action: decision === 'approve' ? 'OUTPASS_APPROVED' : 'OUTPASS_REJECTED',
      targetModel: 'OutPass',
      targetId: outPass._id,
      before,
      after: { status: outPass.status, rejectionReason: outPass.rejectionReason },
      ip,
    });

    await createNotification({
      userId: outPass.studentId,
      type: 'outpass',
      title: decision === 'approve' ? 'Out pass approved' : 'Out pass rejected',
      body:
        decision === 'approve'
          ? `Your out pass (${formatIstForCsv(orig.from)} – ${formatIstForCsv(orig.to)}) was approved.`
          : `Your out pass request was rejected: ${reason.trim()}`,
      refType: 'outpass',
      refId: outPass._id,
      link: '/outpass',
      reminderDueAt: decision === 'approve' ? outPass.reminderDueAt : null,
    });
  } else {
    const seg = outPass.segments[pendingExtIndex];
    if (decision === 'approve') {
      seg.status = 'approved';
      seg.decidedBy = user._id;
      seg.decidedAt = now;
      outPass.reminderDueAt = new Date(new Date(seg.to).getTime() - 5 * 60 * 1000);
    } else {
      seg.status = 'rejected';
      seg.decidedBy = user._id;
      seg.decidedAt = now;
      seg.note = reason.trim();
    }
    await outPass.save();

    await recordAuditLog({
      actorId: user._id,
      actorRole: user.role,
      action:
        decision === 'approve' ? 'OUTPASS_EXTENSION_APPROVED' : 'OUTPASS_EXTENSION_REJECTED',
      targetModel: 'OutPass',
      targetId: outPass._id,
      before,
      after: { segmentId: seg._id, status: seg.status, to: seg.to },
      ip,
    });

    await createNotification({
      userId: outPass.studentId,
      type: 'outpass',
      title:
        decision === 'approve' ? 'Out pass extension approved' : 'Out pass extension rejected',
      body:
        decision === 'approve'
          ? `Your extension until ${formatIstForCsv(seg.to)} was approved.`
          : `Your extension request was rejected: ${reason.trim()}`,
      refType: 'outpass',
      refId: outPass._id,
      link: '/outpass',
      reminderDueAt: decision === 'approve' ? outPass.reminderDueAt : null,
    });
  }

  return getOutPassDetail({ user, outPassId: outPass._id });
}

async function cancelMyOutPass({ user, outPassId }) {
  await assertStudentHasAllocation(user);
  const outPass = await OutPass.findById(outPassId);
  if (!outPass) {
    throw new ApiError(404, 'Out pass not found');
  }
  if (String(outPass.studentId) !== String(user._id)) {
    throw new ApiError(403, 'Only the owning student can cancel this out pass');
  }
  const { outMove } = getMovementFlags(outPass);
  if (outMove || !['requested', 'approved'].includes(outPass.status)) {
    throw new ApiError(400, 'Only unused requested or approved passes can be cancelled');
  }

  outPass.status = 'cancelled';
  await outPass.save();
  return getOutPassDetail({ user, outPassId: outPass._id });
}

/* -------------------- Warden Register & CSV Export -------------------- */

async function buildWardenRegisterQuery({ user, query, now = new Date() }) {
  const andConditions = [];
  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    if (scope.isLegacyFallback) {
      andConditions.push({ hostelBlock: { $in: scope.blockNames } });
    } else if (scope.pairs.length === 0) {
      andConditions.push({ _id: { $in: [] } });
    } else {
      andConditions.push({
        $or: scope.pairs.map((p) => ({
          blockId: p.blockId,
          level: p.level,
          hostelType: p.hostelType,
        })),
      });
    }
  } else if (user.role !== 'admin') {
    throw new ApiError(403, 'You do not have access to the out pass register');
  }

  if (query.status) andConditions.push({ status: query.status });
  if (query.blockId) andConditions.push({ blockId: query.blockId });
  if (query.level) andConditions.push({ level: query.level });
  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    andConditions.push({ $or: [{ rollNumber: regex }, { hostelBlock: regex }, { reasonCategory: regex }] });
  }
  if (query.fromDate || query.toDate) {
    const range = {};
    if (query.fromDate) range.$gte = new Date(query.fromDate);
    if (query.toDate) range.$lte = new Date(query.toDate);
    andConditions.push({ createdAt: range });
  }
  if (query.pending === true) {
    andConditions.push({
      $or: [
        { status: 'requested' },
        { segments: { $elemMatch: { kind: 'extension', status: 'requested' } } },
      ],
    });
  }

  if (andConditions.length === 0) return {};
  if (andConditions.length === 1) return andConditions[0];
  return { $and: andConditions };
}

async function listOutPassRegister({ user, query = {} }) {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 25 });
  const now = new Date();
  const filter = await buildWardenRegisterQuery({ user, query, now });

  const [rows, total] = await Promise.all([
    OutPass.find(filter)
      .populate('studentId', 'name rollNumber hostelBlock level hostelType roomNumber')
      .populate('approvedBy', 'name role')
      .populate('currentApproverId', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    OutPass.countDocuments(filter),
  ]);

  let outPasses = await serializeOutPasses(rows, { now });
  if (query.overdue === true) {
    outPasses = outPasses.filter((p) => p.isOverdue);
  }

  return {
    outPasses,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

function escapeCsvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function exportOutPassRegisterCsv({ user, query = {} }) {
  const now = new Date();
  const filter = await buildWardenRegisterQuery({ user, query, now });

  const rows = await OutPass.find(filter)
    .populate('studentId', 'name rollNumber hostelBlock level hostelType roomNumber')
    .populate('approvedBy', 'name')
    .sort({ createdAt: -1 })
    .limit(1000);

  const passes = await serializeOutPasses(rows, { now });

  const headers = [
    'Pass ID',
    'Roll Number',
    'Student Name',
    'Hostel Type',
    'Block',
    'Level',
    'Room',
    'Reason Category',
    'Status',
    'Effective Start (IST)',
    'Effective End (IST)',
    'OUT Time (IST)',
    'IN Time (IST)',
    'Late Minutes',
    'Approved By',
  ];

  const lines = [headers.join(',')];
  for (const p of passes) {
    const outMove = (p.movements || []).find((m) => m.type === 'OUT');
    const inMove = (p.movements || []).find((m) => m.type === 'IN');
    const row = [
      p._id,
      p.rollNumber || p.studentId?.rollNumber || '',
      p.studentId?.name || '',
      p.hostelType,
      p.hostelBlock,
      p.level,
      p.roomNumber,
      p.reasonCategory,
      p.status,
      formatIstForCsv(p.effectiveStart),
      formatIstForCsv(p.effectiveEnd),
      formatIstForCsv(outMove?.at),
      formatIstForCsv(inMove?.at),
      inMove?.lateByMinutes ?? (p.isOverdue ? p.overdueMinutes : 0),
      p.approvedBy?.name || '',
    ].map(escapeCsvCell);
    lines.push(row.join(','));
  }

  return lines.join('\r\n');
}

/* -------------------- Security Gate Operations -------------------- */

function sanitizeStudentForGate(student) {
  if (!student) return null;
  // NEVER include phone, email, or sensitive fields for security role
  const hasConsentedPhoto = Boolean(student.profilePhoto?.fileId && student.profilePhotoConsent);
  return {
    _id: student._id,
    name: student.name,
    rollNumber: student.rollNumber || '',
    hostelBlock: student.hostelBlock || '',
    level: student.level || '',
    hostelType: student.hostelType || '',
    profilePhotoUrl: hasConsentedPhoto ? `/api/files/${student.profilePhoto.fileId}` : null,
  };
}

async function findOutPassForGate({ passId, rollNumber }) {
  if (passId) {
    return OutPass.findById(passId)
      .select('+totpSecret')
      .populate('studentId', 'name rollNumber hostelBlock level hostelType profilePhoto profilePhotoConsent');
  }
  if (rollNumber) {
    const cleanRoll = rollNumber.trim().toUpperCase();
    // Prefer active or approved pass for manual rollNumber lookup
    const preferred = await OutPass.findOne({
      rollNumber: cleanRoll,
      status: { $in: ['active', 'approved', 'requested'] },
    })
      .select('+totpSecret')
      .populate('studentId', 'name rollNumber hostelBlock level hostelType profilePhoto profilePhotoConsent')
      .sort({ createdAt: -1 });
    if (preferred) return preferred;

    return OutPass.findOne({ rollNumber: cleanRoll })
      .select('+totpSecret')
      .populate('studentId', 'name rollNumber hostelBlock level hostelType profilePhoto profilePhotoConsent')
      .sort({ createdAt: -1 });
  }
  return null;
}

async function verifyCodeWithBruteForceGuard(pass, code, now) {
  if (pass.verifyLockedUntil && new Date(pass.verifyLockedUntil) > now) {
    const minsLeft = Math.ceil((new Date(pass.verifyLockedUntil).getTime() - now.getTime()) / 60000);
    throw new ApiError(
      423,
      `Verification temporarily locked for this pass due to repeated invalid codes. Try again in ${minsLeft} minute(s).`
    );
  }

  const check = verifyTotpCode(pass.totpSecret, code, now.getTime(), 1);
  if (!check.valid) {
    const nextFailures = (pass.failedVerifyAttempts || 0) + 1;
    const update = { failedVerifyAttempts: nextFailures };
    if (nextFailures >= MAX_VERIFY_FAILURES) {
      update.verifyLockedUntil = new Date(now.getTime() + VERIFY_LOCK_MS);
    }
    await OutPass.updateOne({ _id: pass._id }, { $set: update });
    return { valid: false, lockedNow: nextFailures >= MAX_VERIFY_FAILURES };
  }

  if (pass.failedVerifyAttempts > 0 || pass.verifyLockedUntil) {
    await OutPass.updateOne(
      { _id: pass._id },
      { $set: { failedVerifyAttempts: 0, verifyLockedUntil: null } }
    );
  }
  return { valid: true, matchedStep: check.matchedStep };
}

async function verifyAtGate({ passId, rollNumber, code, now = new Date() }) {
  const pass = await findOutPassForGate({ passId, rollNumber });
  if (!pass) {
    return {
      valid: false,
      verdict: 'NOT_VALID',
      gateColor: 'red',
      reason: 'No matching out pass found',
      pass: null,
    };
  }

  const totpResult = await verifyCodeWithBruteForceGuard(pass, code, now);
  const [serialized] = await serializeOutPasses([pass], { now });
  const gateStudent = sanitizeStudentForGate(pass.studentId);
  const { outMove, inMove } = getMovementFlags(pass);
  const { effectiveStart, effectiveEnd } = getEffectiveWindow(pass);

  const sanitizedPass = {
    _id: serialized._id,
    status: serialized.status,
    effectiveStart,
    effectiveEnd,
    isOverdue: serialized.isOverdue,
    overdueMinutes: serialized.overdueMinutes,
    hasPendingExtension: serialized.hasPendingExtension,
    segments: (serialized.segments || []).map((s) => ({
      _id: s._id,
      from: s.from,
      to: s.to,
      kind: s.kind,
      status: s.status,
      requestedAt: s.requestedAt,
      decidedAt: s.decidedAt,
    })),
    movements: (serialized.movements || []).map((m) => ({
      type: m.type,
      at: m.at,
      method: m.method,
      lateByMinutes: m.lateByMinutes,
      note: m.note,
    })),
    student: gateStudent,
  };

  if (!totpResult.valid) {
    return {
      valid: false,
      verdict: 'NOT_VALID',
      gateColor: 'red',
      reason: totpResult.lockedNow
        ? 'Too many invalid code attempts; pass verification locked for 15 minutes'
        : 'Invalid or expired rotating code',
      canRecordOut: false,
      canRecordIn: false,
      pass: sanitizedPass,
    };
  }

  if (inMove || ['rejected', 'cancelled', 'returned', 'late_return'].includes(serialized.status)) {
    return {
      valid: false,
      verdict: 'NOT_VALID',
      gateColor: 'red',
      reason: `Pass is closed (${serialized.status})`,
      canRecordOut: false,
      canRecordIn: false,
      pass: sanitizedPass,
    };
  }

  if (serialized.status === 'requested') {
    return {
      valid: false,
      verdict: 'NOT_VALID',
      gateColor: 'red',
      reason: 'Pass is awaiting warden approval',
      canRecordOut: false,
      canRecordIn: false,
      pass: sanitizedPass,
    };
  }

  // Waiting for OUT
  if (!outMove) {
    if (serialized.status === 'expired' || (effectiveEnd && now > effectiveEnd)) {
      return {
        valid: false,
        verdict: 'NOT_VALID',
        gateColor: 'red',
        reason: 'Pass window has expired before exit',
        canRecordOut: false,
        canRecordIn: false,
        pass: sanitizedPass,
      };
    }
    if (effectiveStart && now < effectiveStart) {
      return {
        valid: false,
        verdict: 'NOT_VALID',
        gateColor: 'red',
        reason: 'Pass window has not started yet',
        canRecordOut: false,
        canRecordIn: false,
        pass: sanitizedPass,
      };
    }

    return {
      valid: true,
      verdict: 'VALID',
      gateColor: serialized.hasPendingExtension ? 'amber' : 'green',
      reason: serialized.hasPendingExtension
        ? 'Valid for exit (extension request pending)'
        : 'Valid for gate exit (OUT)',
      canRecordOut: true,
      canRecordIn: false,
      pass: sanitizedPass,
    };
  }

  // Already OUT, awaiting IN
  const isLate = Boolean(effectiveEnd && now > effectiveEnd);
  return {
    valid: !isLate,
    verdict: isLate ? 'NOT_VALID' : 'VALID',
    gateColor: isLate ? 'red' : serialized.hasPendingExtension ? 'amber' : 'green',
    reason: isLate
      ? `Pass expired — overdue by ${serialized.overdueMinutes} min (recording IN will mark late_return)`
      : serialized.hasPendingExtension
      ? 'Student out — extension pending warden approval'
      : 'Valid for gate return (IN)',
    canRecordOut: false,
    canRecordIn: true,
    pass: sanitizedPass,
  };
}

async function recordGateOut({ actor, passId, code, method = 'code', note = '', ip, now = new Date() }) {
  const pass = await OutPass.findById(passId).select('+totpSecret');
  if (!pass) {
    throw new ApiError(404, 'Out pass not found');
  }

  const totpResult = await verifyCodeWithBruteForceGuard(pass, code, now);
  if (!totpResult.valid) {
    throw new ApiError(401, 'Invalid or expired rotating verification code');
  }

  const { effectiveStart, effectiveEnd } = getEffectiveWindow(pass);
  if (!effectiveStart || !effectiveEnd || now < effectiveStart || now > effectiveEnd) {
    throw new ApiError(400, 'Out pass is outside its approved time window');
  }

  const updated = await OutPass.findOneAndUpdate(
    {
      _id: pass._id,
      status: 'approved',
      'movements.type': { $ne: 'OUT' },
    },
    {
      $set: {
        status: 'active',
        failedVerifyAttempts: 0,
        verifyLockedUntil: null,
      },
      $push: {
        movements: {
          type: 'OUT',
          at: now,
          recordedBy: actor._id,
          method,
          lateByMinutes: 0,
          note: note || '',
        },
      },
    },
    { new: true }
  ).populate('studentId', 'name rollNumber hostelBlock level hostelType profilePhoto profilePhotoConsent');

  if (!updated) {
    throw new ApiError(409, 'OUT movement already recorded or pass is not in approved state');
  }

  await recordAuditLog({
    actorId: actor._id,
    actorRole: actor.role,
    action: 'OUTPASS_OUT_RECORDED',
    targetModel: 'OutPass',
    targetId: updated._id,
    before: { status: 'approved' },
    after: { status: 'active', method, at: now },
    ip,
  });

  return {
    pass: {
      ...(await serializeOutPass(updated, { now })),
      student: sanitizeStudentForGate(updated.studentId),
      studentId: undefined,
    },
  };
}

async function recordGateIn({ actor, passId, code, method = 'code', note = '', ip, now = new Date() }) {
  const pass = await OutPass.findById(passId).select('+totpSecret');
  if (!pass) {
    throw new ApiError(404, 'Out pass not found');
  }

  if (code) {
    const totpResult = await verifyCodeWithBruteForceGuard(pass, code, now);
    if (!totpResult.valid) {
      throw new ApiError(401, 'Invalid or expired rotating verification code');
    }
  }

  const { outMove, inMove } = getMovementFlags(pass);
  if (!outMove) {
    throw new ApiError(400, 'Cannot record IN movement before OUT movement is recorded');
  }
  if (inMove) {
    throw new ApiError(409, 'IN movement has already been recorded for this pass');
  }

  const { effectiveEnd } = getEffectiveWindow(pass);
  const lateByMinutes =
    effectiveEnd && now > effectiveEnd
      ? Math.max(1, Math.ceil((now.getTime() - effectiveEnd.getTime()) / 60000))
      : 0;
  const nextStatus = lateByMinutes > 0 ? 'late_return' : 'returned';

  const updated = await OutPass.findOneAndUpdate(
    {
      _id: pass._id,
      status: 'active',
      'movements.type': 'OUT',
      movements: { $not: { $elemMatch: { type: 'IN' } } },
    },
    {
      $set: {
        status: nextStatus,
        failedVerifyAttempts: 0,
        verifyLockedUntil: null,
      },
      $push: {
        movements: {
          type: 'IN',
          at: now,
          recordedBy: actor._id,
          method,
          lateByMinutes,
          note: note || '',
        },
      },
    },
    { new: true }
  ).populate('studentId', 'name rollNumber hostelBlock level hostelType profilePhoto profilePhotoConsent');

  if (!updated) {
    throw new ApiError(409, 'IN movement already recorded or pass is not active');
  }

  await recordAuditLog({
    actorId: actor._id,
    actorRole: actor.role,
    action: lateByMinutes > 0 ? 'OUTPASS_LATE_RETURN_RECORDED' : 'OUTPASS_IN_RECORDED',
    targetModel: 'OutPass',
    targetId: updated._id,
    before: { status: 'active' },
    after: { status: nextStatus, lateByMinutes, method, at: now },
    ip,
  });

  if (lateByMinutes > 0) {
    const approverInfo = await resolveOutPassApprover({
      blockId: updated.blockId,
      level: updated.level,
      requestedAt: now,
      now,
    });
    const notifyUserId = approverInfo.primaryActiveOwnerId || approverInfo.approverId;
    if (notifyUserId) {
      await createNotification({
        userId: notifyUserId,
        type: 'outpass',
        title: 'Late out pass return flagged',
        body: `${updated.studentId?.name || updated.rollNumber} (${updated.hostelBlock}) returned ${lateByMinutes} min late.`,
        refType: 'outpass',
        refId: updated._id,
        link: '/outpass/register',
      });
    }
  }

  return {
    pass: {
      ...(await serializeOutPass(updated, { now })),
      student: sanitizeStudentForGate(updated.studentId),
      studentId: undefined,
    },
  };
}

async function listGateCurrentlyOut({ overdueOnly = false, now = new Date() } = {}) {
  const rows = await OutPass.find({ status: 'active' })
    .populate('studentId', 'name rollNumber hostelBlock level hostelType profilePhoto profilePhotoConsent')
    .sort({ createdAt: -1 })
    .limit(200);

  const passes = await serializeOutPasses(rows, { now });
  const filtered = overdueOnly ? passes.filter((p) => p.isOverdue) : passes;

  return filtered.map((p) => ({
    _id: p._id,
    status: p.status,
    effectiveStart: p.effectiveStart,
    effectiveEnd: p.effectiveEnd,
    isOverdue: p.isOverdue,
    overdueMinutes: p.overdueMinutes,
    outAt: (p.movements || []).find((m) => m.type === 'OUT')?.at || null,
    student: sanitizeStudentForGate(p.studentId),
  }));
}

module.exports = {
  createStudentOutPass,
  generateDirectOutPass,
  listMyOutPasses,
  getMyActiveOutPass,
  getMyWardenContact,
  getOutPassDetail,
  requestExtension,
  decideOutPass,
  cancelMyOutPass,
  listOutPassRegister,
  exportOutPassRegisterCsv,
  verifyAtGate,
  recordGateOut,
  recordGateIn,
  listGateCurrentlyOut,
  serializeOutPasses,
  getEffectiveWindow,
};
