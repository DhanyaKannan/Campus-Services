const ApiError = require('../utils/ApiError');
const { sendResponse, asyncHandler, parsePagination, buildPaginationMeta } = require('../utils/response');
const { getClientIp } = require('../utils/audit');
const hostelService = require('../services/hostelService');
const { getWardenScope, isAssignmentOnLeave } = require('../services/hostelScopeService');
const { Complaint, UNRESOLVED_STATUSES } = require('../models/Complaint');
const { OutPass } = require('../models/OutPass');
const { WardenAssignment } = require('../models/WardenAssignment');
const { User } = require('../models/User');
const { serializeComplaints } = require('../services/complaintService');
const { serializeOutPasses } = require('../services/outPassService');
const attendanceService = require('../services/attendanceService');
const feeService = require('../services/feeService');

function extractCsvText(req) {
  if (req.file && req.file.buffer) {
    return {
      csvText: req.file.buffer.toString('utf8'),
      fileName: req.file.originalname || 'allocations.csv',
    };
  }
  return {
    csvText: req.body?.csvText || '',
    fileName: req.body?.fileName || 'allocations.csv',
  };
}

/* -------------------- Blocks -------------------- */

const listBlocks = asyncHandler(async (req, res) => {
  const blocks = await hostelService.listBlocks({ query: req.query });
  return sendResponse(res, {
    data: { blocks },
    message: 'Hostel blocks fetched',
  });
});

const createBlock = asyncHandler(async (req, res) => {
  const block = await hostelService.createBlock({
    body: req.body,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    statusCode: 201,
    data: { block },
    message: 'Hostel block created',
  });
});

const updateBlock = asyncHandler(async (req, res) => {
  const block = await hostelService.updateBlock({
    blockId: req.params.id,
    body: req.body,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { block },
    message: 'Hostel block updated',
  });
});

const deleteBlock = asyncHandler(async (req, res) => {
  const block = await hostelService.deleteBlock({
    blockId: req.params.id,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { block },
    message: 'Hostel block deleted',
  });
});

/* -------------------- Warden Assignments & Leave -------------------- */

const listWardenAssignments = asyncHandler(async (req, res) => {
  const assignments = await hostelService.listWardenAssignments({ query: req.query });
  return sendResponse(res, {
    data: { assignments },
    message: 'Warden assignments fetched',
  });
});

const createWardenAssignment = asyncHandler(async (req, res) => {
  const assignment = await hostelService.createWardenAssignment({
    body: req.body,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    statusCode: 201,
    data: { assignment },
    message: 'Warden assignment created',
  });
});

const updateWardenAssignment = asyncHandler(async (req, res) => {
  const assignment = await hostelService.updateWardenAssignment({
    assignmentId: req.params.id,
    body: req.body,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { assignment },
    message: 'Warden assignment updated',
  });
});

const deleteWardenAssignment = asyncHandler(async (req, res) => {
  const assignment = await hostelService.deleteWardenAssignment({
    assignmentId: req.params.id,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { assignment },
    message: 'Warden assignment deleted',
  });
});

const setWardenLeave = asyncHandler(async (req, res) => {
  const assignment = await hostelService.setWardenLeave({
    assignmentId: req.params.id,
    user: req.user,
    body: req.body,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { assignment },
    message: 'Warden leave status updated',
  });
});

/* -------------------- Settings -------------------- */

const getSettings = asyncHandler(async (_req, res) => {
  const settings = await hostelService.getAllHostelSettings();
  return sendResponse(res, {
    data: { settings },
    message: 'Hostel settings fetched',
  });
});

const updateSettings = asyncHandler(async (req, res) => {
  const setting = await hostelService.upsertHostelSettings({
    hostelType: req.params.hostelType,
    complaintSla: req.body.complaintSla,
    outPass: req.body.outPass,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { setting },
    message: 'Hostel settings updated',
  });
});

/* -------------------- Allocations & CSV Import -------------------- */

const listAllocations = asyncHandler(async (req, res) => {
  const { allocations, meta } = await hostelService.listAllocations({ query: req.query });
  return sendResponse(res, {
    data: { allocations },
    message: 'Hostel allocations fetched',
    meta,
  });
});

const previewAllocationImport = asyncHandler(async (req, res) => {
  const { csvText } = extractCsvText(req);
  if (!csvText.trim()) {
    throw new ApiError(400, 'CSV content or file is required');
  }
  const preview = await hostelService.previewAllocationCsv({
    csvText,
    academicYear: req.body?.academicYear,
  });
  return sendResponse(res, {
    data: { preview },
    message: 'Allocation CSV preview generated',
  });
});

const confirmAllocationImport = asyncHandler(async (req, res) => {
  const { csvText, fileName } = extractCsvText(req);
  if (!csvText.trim()) {
    throw new ApiError(400, 'CSV content or file is required');
  }
  const result = await hostelService.confirmAllocationCsv({
    csvText,
    academicYear: req.body?.academicYear,
    fileName,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    statusCode: 201,
    data: result,
    message: 'Hostel allocations imported',
  });
});

const listImportHistory = asyncHandler(async (req, res) => {
  const { imports, meta } = await hostelService.listImportHistory({ query: req.query });
  return sendResponse(res, {
    data: { imports },
    message: 'Allocation import history fetched',
    meta,
  });
});

const manualLinkAllocation = asyncHandler(async (req, res) => {
  const allocation = await hostelService.manualLinkAllocation({
    allocationId: req.params.id,
    userId: req.body.userId,
    email: req.body.email,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { allocation },
    message: 'Student linked to hostel allocation',
  });
});

const unlinkAllocation = asyncHandler(async (req, res) => {
  const allocation = await hostelService.unlinkAllocation({
    allocationId: req.params.id,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { allocation },
    message: 'Hostel allocation unlinked from student',
  });
});

const toggleAllocationActive = asyncHandler(async (req, res) => {
  const allocation = await hostelService.setAllocationActive({
    allocationId: req.params.id,
    active: req.body.active,
    actorId: req.user._id,
    actorRole: req.user.role,
    ip: getClientIp(req),
  });
  return sendResponse(res, {
    data: { allocation },
    message: allocation.active ? 'Allocation activated' : 'Allocation deactivated',
  });
});

/* -------------------- Warden Scope & Today Dashboard -------------------- */

async function getEligibleDelegateWardens(wardenId, hostelTypes) {
  const allWardens = await User.find({
    _id: { $ne: wardenId },
    role: 'warden',
    isActive: true,
  })
    .select('name email')
    .sort({ name: 1 })
    .lean();

  if (!hostelTypes || hostelTypes.length === 0) {
    return allWardens;
  }

  const wardenIds = allWardens.map((w) => w._id);
  const peerAssignments = await WardenAssignment.find({ wardenId: { $in: wardenIds } })
    .populate('blockIds', 'hostelType')
    .lean();

  const typesByWarden = new Map();
  for (const pa of peerAssignments) {
    const set = typesByWarden.get(String(pa.wardenId)) || new Set();
    for (const b of pa.blockIds || []) {
      if (b && b.hostelType) set.add(b.hostelType);
    }
    typesByWarden.set(String(pa.wardenId), set);
  }

  return allWardens.filter((w) => {
    const types = typesByWarden.get(String(w._id));
    if (!types || types.size === 0) return true;
    return hostelTypes.some((ht) => types.has(ht));
  });
}

const getWardenScopeHandler = asyncHandler(async (req, res) => {
  const now = new Date();
  const scope = await getWardenScope(req.user._id, now);
  const ownAssignments = await WardenAssignment.find({ wardenId: req.user._id })
    .populate('blockIds', 'name hostelType active')
    .populate('delegateToId', 'name email')
    .sort({ createdAt: 1 });

  const eligibleDelegates = await getEligibleDelegateWardens(req.user._id, scope.hostelTypes);

  return sendResponse(res, {
    data: {
      pairs: scope.pairs,
      blockNames: scope.blockNames,
      levels: scope.levels,
      hostelTypes: scope.hostelTypes,
      assignments: ownAssignments.map((a) => ({
        ...a.toObject(),
        isCurrentlyOnLeave: isAssignmentOnLeave(a, now),
      })),
      delegationsReceived: scope.delegatedAssignments || [],
      eligibleDelegates,
    },
    message: 'Warden scope fetched',
  });
});

const getWardenTodayDashboard = asyncHandler(async (req, res) => {
  const now = new Date();
  const scope =
    req.user.role === 'warden'
      ? await getWardenScope(req.user._id, now)
      : {
          pairs: [],
          hostelTypes: [],
          complaintFilter: {},
          delegatedAssignments: [],
        };

  const docs = await Complaint.find({
    ...scope.complaintFilter,
    status: { $in: UNRESOLVED_STATUSES },
  })
    .populate('studentId', 'name rollNumber hostelBlock roomNumber level hostelType')
    .populate('currentOwnerId', 'name email role')
    .populate('assignedWorkerId', 'name trade')
    .sort({ resolveDueAt: 1, createdAt: 1 })
    .limit(100);

  const complaints = await serializeComplaints(docs, now);

  const unacknowledgedCount = complaints.filter((c) => !c.acknowledgedAt).length;
  const overdueCount = complaints.filter((c) => c.isOverdue).length;
  const staleCount = complaints.filter((c) => c.isStale).length;
  const escalatedCount = complaints.filter((c) => (c.escalationLevel || 0) > 0).length;

  const ownAssignments =
    req.user.role === 'warden'
      ? await WardenAssignment.find({ wardenId: req.user._id })
          .populate('blockIds', 'name hostelType active')
          .populate('delegateToId', 'name email')
          .sort({ createdAt: 1 })
      : [];

  const formattedAssignments = ownAssignments.map((a) => ({
    ...a.toObject(),
    isCurrentlyOnLeave: isAssignmentOnLeave(a, now),
  }));

  const isOnLeave = formattedAssignments.some((a) => a.isCurrentlyOnLeave);
  const eligibleDelegates =
    req.user.role === 'warden'
      ? await getEligibleDelegateWardens(req.user._id, scope.hostelTypes)
      : [];

  // OutPass summary scoped to warden (or global for admin)
  let outPassBaseFilter = {};
  if (req.user.role === 'warden') {
    if (scope.isLegacyFallback) {
      outPassBaseFilter = { hostelBlock: { $in: scope.blockNames || [] } };
    } else if (!scope.pairs || scope.pairs.length === 0) {
      outPassBaseFilter = { _id: { $in: [] } };
    } else {
      outPassBaseFilter = {
        $or: scope.pairs.map((p) => ({
          blockId: p.blockId,
          level: p.level,
          hostelType: p.hostelType,
        })),
      };
    }
  }

  const startOfTodayUtc = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const outPassDocs = await OutPass.find({
    ...outPassBaseFilter,
    $or: [
      { status: { $in: ['requested', 'active'] } },
      { segments: { $elemMatch: { kind: 'extension', status: 'requested' } } },
      { status: 'late_return', updatedAt: { $gte: startOfTodayUtc } },
    ],
  })
    .populate('studentId', 'name rollNumber hostelBlock level hostelType roomNumber')
    .populate('currentApproverId', 'name email role')
    .sort({ createdAt: -1 })
    .limit(100);

  const outPasses = await serializeOutPasses(outPassDocs, { now });
  const pendingApprovals = outPasses.filter((p) => p.status === 'requested');
  const pendingExtensions = outPasses.filter(
    (p) => p.status !== 'requested' && p.hasPendingExtension
  );
  const currentlyOut = outPasses.filter((p) => p.status === 'active');
  const overdueReturns = currentlyOut.filter((p) => p.isOverdue);

  // Filter late returns to same IST calendar date
  const istDateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
  const todayIstKey = istDateFmt.format(now);
  const lateReturnsToday = outPasses.filter(
    (p) => p.status === 'late_return' && istDateFmt.format(new Date(p.updatedAt)) === todayIstKey
  );

  // Sub-Phase H4: Scoped attendance summary (today IST) + unpaid breakage deposit count
  const [todayAttSessions, feeRows] = await Promise.all([
    attendanceService
      .listSessions({ user: req.user, query: { from: todayIstKey, to: todayIstKey }, now })
      .catch(() => []),
    feeService.buildFeeRowsForScope({ user: req.user, query: {}, now }).catch(() => []),
  ]);

  let attPresentCount = 0;
  let attOutpassCount = 0;
  let attAbsentCount = 0;
  let attOpenSessions = 0;
  for (const s of todayAttSessions) {
    if (s.status === 'open') attOpenSessions += 1;
    attPresentCount += s.counts?.present || 0;
    attOutpassCount += s.counts?.on_outpass || 0;
    attAbsentCount += s.counts?.absent || 0;
  }
  const unpaidBreakageCount = feeRows.filter(
    (r) => r.breakageDeposit?.status !== 'paid'
  ).length;

  return sendResponse(res, {
    data: {
      today: {
        needingActionCount: complaints.length,
        unacknowledgedCount,
        overdueCount,
        staleCount,
        escalatedCount,
        needingAction: complaints.slice(0, 20),
        scopePairs: scope.pairs,
        attendanceSummary: {
          todaySessionsCount: todayAttSessions.length,
          openSessionsCount: attOpenSessions,
          presentCount: attPresentCount,
          onOutpassCount: attOutpassCount,
          absentCount: attAbsentCount,
        },
        unpaidBreakageCount,
        onLeaveStatus: {
          isOnLeave,
          assignments: formattedAssignments,
          delegationsReceived: scope.delegatedAssignments || [],
          eligibleDelegates,
        },
        outPassSummary: {
          pendingApprovalsCount: pendingApprovals.length,
          pendingExtensionsCount: pendingExtensions.length,
          currentlyOutCount: currentlyOut.length,
          overdueReturnsCount: overdueReturns.length,
          lateReturnsTodayCount: lateReturnsToday.length,
          pendingApprovals: pendingApprovals.slice(0, 15),
          pendingExtensions: pendingExtensions.slice(0, 15),
          currentlyOut: currentlyOut.slice(0, 15),
          overdueReturns: overdueReturns.slice(0, 15),
          lateReturnsToday: lateReturnsToday.slice(0, 15),
        },
      },
    },
    message: 'Warden today dashboard fetched',
  });
});

const listScopedStudents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20 });
  const now = new Date();
  let filter = { role: 'student' };

  if (req.user.role === 'warden') {
    const scope = await getWardenScope(req.user._id, now);
    filter = scope.studentFilter;
  }

  const [students, total] = await Promise.all([
    User.find(filter)
      .select('name email rollNumber hostelBlock blockId hostelType level roomNumber roomType allocationStatus')
      .sort({ hostelBlock: 1, roomNumber: 1, name: 1 })
      .skip(skip)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  return sendResponse(res, {
    data: { students },
    message: 'Scoped students fetched',
    meta: buildPaginationMeta({ page, limit, total }),
  });
});

module.exports = {
  listBlocks,
  createBlock,
  updateBlock,
  deleteBlock,
  listWardenAssignments,
  createWardenAssignment,
  updateWardenAssignment,
  deleteWardenAssignment,
  setWardenLeave,
  getSettings,
  updateSettings,
  listAllocations,
  previewAllocationImport,
  confirmAllocationImport,
  listImportHistory,
  manualLinkAllocation,
  unlinkAllocation,
  toggleAllocationActive,
  getWardenScopeHandler,
  getWardenTodayDashboard,
  listScopedStudents,
};
