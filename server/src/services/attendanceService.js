const ApiError = require('../utils/ApiError');
const { env } = require('../config/env');
const { AttendanceSession } = require('../models/AttendanceSession');
const { AttendanceRecord } = require('../models/AttendanceRecord');
const { AttendanceAttempt } = require('../models/AttendanceAttempt');
const { HostelBlock } = require('../models/HostelBlock');
const { HostelAllocation } = require('../models/HostelAllocation');
const { OutPass } = require('../models/OutPass');
const { recordAuditLog } = require('../utils/audit');
const { generateTotpSecret, generateCurrentTotp, verifyTotpCode } = require('../utils/totp');
const { computeDistanceMeters, checkOnCampusNetwork } = require('../utils/geo');
const { buildCsv } = require('../utils/csv');
const { getWardenScope, assertStudentHasAllocation } = require('./hostelScopeService');

const IST_DATE_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const MAX_FAILED_CODE_ATTEMPTS = 5;
const CODE_LOCK_MINUTES = 15;

function getIstDateKey(date = new Date()) {
  return IST_DATE_FMT.format(new Date(date));
}

async function resolveSessionScopeAccess({ user, blockId, requestedLevel = '', now = new Date() }) {
  const block = await HostelBlock.findById(blockId);
  if (!block || !block.active) {
    throw new ApiError(404, 'Active hostel block not found');
  }

  if (user.role === 'admin') {
    const coveredLevels = requestedLevel ? [requestedLevel] : ['UG', 'PG'];
    return { block, coveredLevels };
  }

  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    const matchingPairs = (scope.pairs || []).filter(
      (p) => String(p.blockId) === String(block._id)
    );
    if (matchingPairs.length === 0) {
      throw new ApiError(403, 'Hostel block is outside your warden scope');
    }
    const coveredForBlock = Array.from(new Set(matchingPairs.map((p) => p.level)));
    if (requestedLevel) {
      if (!coveredForBlock.includes(requestedLevel)) {
        throw new ApiError(403, `Level ${requestedLevel} in this block is outside your warden scope`);
      }
      return { block, coveredLevels: [requestedLevel] };
    }
    return { block, coveredLevels: coveredForBlock };
  }

  throw new ApiError(403, 'Not authorized to manage attendance sessions');
}

async function getTargetAllocationsForSession(session) {
  const levels =
    Array.isArray(session.coveredLevels) && session.coveredLevels.length > 0
      ? session.coveredLevels
      : session.level
      ? [session.level]
      : ['UG', 'PG'];

  return HostelAllocation.find({
    blockId: session.blockId?._id || session.blockId,
    level: { $in: levels },
    academicYear: env.CURRENT_ACADEMIC_YEAR,
    active: true,
    userId: { $ne: null },
  })
    .populate('userId', 'name email rollNumber isActive')
    .sort({ roomNumber: 1, rollNumber: 1 })
    .lean();
}

/**
 * Lazily synchronizes out-pass exemptions and transitions expired windows to closed + marks absent.
 */
async function syncSessionStatuses(sessionDoc, now = new Date()) {
  if (!sessionDoc) return sessionDoc;

  const targetAllocations = await getTargetAllocationsForSession(sessionDoc);
  const validAllocations = targetAllocations.filter(
    (a) => a.userId && a.userId.isActive !== false
  );
  const studentIds = validAllocations.map((a) => a.userId._id);
  const allocByStudentId = new Map(validAllocations.map((a) => [String(a.userId._id), a]));

  if (studentIds.length > 0) {
    const existingRecords = await AttendanceRecord.find({
      sessionId: sessionDoc._id,
      studentId: { $in: studentIds },
    })
      .select('studentId status method')
      .lean();
    const existingMap = new Map(existingRecords.map((r) => [String(r.studentId), r]));

    // Auto-record approved/active OutPass students during session window
    const overlappingOutPasses = await OutPass.find({
      studentId: { $in: studentIds },
      status: { $in: ['approved', 'active'] },
      segments: {
        $elemMatch: {
          status: 'approved',
          from: { $lte: sessionDoc.windowEnd },
          to: { $gte: sessionDoc.windowStart },
        },
      },
    })
      .select('studentId')
      .lean();

    const outpassStudentIds = new Set(overlappingOutPasses.map((p) => String(p.studentId)));
    for (const sid of outpassStudentIds) {
      if (existingMap.has(sid)) continue;
      const alloc = allocByStudentId.get(sid);
      if (!alloc) continue;
      await AttendanceRecord.findOneAndUpdate(
        { sessionId: sessionDoc._id, studentId: alloc.userId._id, deletedAt: null },
        {
          $setOnInsert: {
            sessionId: sessionDoc._id,
            studentId: alloc.userId._id,
            rollNumber: alloc.rollNumber,
            blockId: sessionDoc.blockId?._id || sessionDoc.blockId,
            level: alloc.level,
            status: 'on_outpass',
            markedAt: null,
            method: 'system',
          },
        },
        { upsert: true, new: true }
      ).catch(() => {});
      existingMap.set(sid, { studentId: alloc.userId._id, status: 'on_outpass' });
    }

    // Lazily close window and mark remaining unmarked students absent once windowEnd has passed
    if (sessionDoc.status === 'open' && now > new Date(sessionDoc.windowEnd)) {
      const closed = await AttendanceSession.findOneAndUpdate(
        { _id: sessionDoc._id, status: 'open' },
        { $set: { status: 'closed', closedAt: now } },
        { new: true }
      );
      sessionDoc.status = 'closed';
      if (closed) {
        sessionDoc.closedAt = closed.closedAt;
      }
    }

    if (sessionDoc.status === 'closed') {
      for (const alloc of validAllocations) {
        const sid = String(alloc.userId._id);
        if (existingMap.has(sid)) continue;
        await AttendanceRecord.findOneAndUpdate(
          { sessionId: sessionDoc._id, studentId: alloc.userId._id, deletedAt: null },
          {
            $setOnInsert: {
              sessionId: sessionDoc._id,
              studentId: alloc.userId._id,
              rollNumber: alloc.rollNumber,
              blockId: sessionDoc.blockId?._id || sessionDoc.blockId,
              level: alloc.level,
              status: 'absent',
              markedAt: null,
              method: 'system',
            },
          },
          { upsert: true, new: true }
        ).catch(() => {});
      }
    }
  } else if (sessionDoc.status === 'open' && now > new Date(sessionDoc.windowEnd)) {
    await AttendanceSession.findOneAndUpdate(
      { _id: sessionDoc._id, status: 'open' },
      { $set: { status: 'closed', closedAt: now } }
    );
    sessionDoc.status = 'closed';
  }

  return sessionDoc;
}

async function openSession({ user, body, ip, now = new Date() }) {
  const { block, coveredLevels } = await resolveSessionScopeAccess({
    user,
    blockId: body.blockId,
    requestedLevel: body.level || '',
    now,
  });

  const dateKey = getIstDateKey(body.windowStart);
  const codeSecret = generateTotpSecret();

  const created = await AttendanceSession.create({
    hostelType: block.hostelType,
    blockId: block._id,
    level: body.level || '',
    coveredLevels,
    date: dateKey,
    windowStart: body.windowStart,
    windowEnd: body.windowEnd,
    createdBy: user._id,
    codeSecret,
    status: now > new Date(body.windowEnd) ? 'closed' : 'open',
    closedAt: now > new Date(body.windowEnd) ? now : null,
  });

  await syncSessionStatuses(created, now);

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'ATTENDANCE_SESSION_OPENED',
    targetModel: 'AttendanceSession',
    targetId: created._id,
    before: null,
    after: {
      blockId: block._id,
      blockName: block.name,
      level: created.level,
      coveredLevels: created.coveredLevels,
      date: created.date,
      windowStart: created.windowStart,
      windowEnd: created.windowEnd,
    },
    ip,
  });

  const populated = await AttendanceSession.findById(created._id)
    .populate('blockId', 'name hostelType geofence')
    .populate('createdBy', 'name email');

  return populated;
}

async function closeSessionEarly({ user, sessionId, ip, now = new Date() }) {
  const session = await AttendanceSession.findById(sessionId);
  if (!session) throw new ApiError(404, 'Attendance session not found');

  await resolveSessionScopeAccess({
    user,
    blockId: session.blockId,
    requestedLevel: session.level || '',
    now,
  });

  if (session.status !== 'closed') {
    session.status = 'closed';
    session.closedAt = now;
    await session.save();
  }

  await syncSessionStatuses(session, now);

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'ATTENDANCE_SESSION_CLOSED',
    targetModel: 'AttendanceSession',
    targetId: session._id,
    before: { status: 'open' },
    after: { status: 'closed', closedAt: session.closedAt },
    ip,
  });

  return AttendanceSession.findById(session._id).populate('blockId', 'name hostelType geofence');
}

async function getSessionLiveCode({ user, sessionId, now = new Date() }) {
  const session = await AttendanceSession.findById(sessionId).select('+codeSecret');
  if (!session) throw new ApiError(404, 'Attendance session not found');

  await resolveSessionScopeAccess({
    user,
    blockId: session.blockId,
    requestedLevel: session.level || '',
    now,
  });

  await syncSessionStatuses(session, now);

  if (session.status !== 'open') {
    return {
      sessionId: session._id,
      status: 'closed',
      code: null,
      remainingSeconds: 0,
      expiresAt: null,
      qrPayload: null,
    };
  }

  const totp = generateCurrentTotp(session.codeSecret, now.getTime());
  return {
    sessionId: session._id,
    status: 'open',
    code: totp.code,
    remainingSeconds: totp.remainingSeconds,
    expiresAt: totp.expiresAt,
    qrPayload: JSON.stringify({ sessionId: String(session._id), code: totp.code }),
  };
}

async function listSessions({ user, query = {}, now = new Date() }) {
  const filter = {};

  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    if (!scope.pairs || scope.pairs.length === 0) {
      return [];
    }
    if (query.blockId) {
      const allowedForBlock = scope.pairs.filter((p) => String(p.blockId) === String(query.blockId));
      if (allowedForBlock.length === 0) {
        throw new ApiError(403, 'Hostel block is outside your warden scope');
      }
      filter.blockId = query.blockId;
    } else {
      filter.$or = scope.pairs.map((p) => ({
        blockId: p.blockId,
        coveredLevels: p.level,
      }));
    }
  } else if (user.role === 'admin') {
    if (query.blockId) filter.blockId = query.blockId;
  } else {
    throw new ApiError(403, 'Not authorized');
  }

  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    filter.date = {};
    if (query.from) filter.date.$gte = query.from;
    if (query.to) filter.date.$lte = query.to;
  }

  const sessions = await AttendanceSession.find(filter)
    .populate('blockId', 'name hostelType geofence')
    .populate('createdBy', 'name email')
    .sort({ date: -1, windowStart: -1 })
    .limit(100);

  for (const s of sessions) {
    await syncSessionStatuses(s, now);
  }

  // Attach quick status counts
  const sessionIds = sessions.map((s) => s._id);
  const recordCounts =
    sessionIds.length > 0
      ? await AttendanceRecord.aggregate([
          { $match: { sessionId: { $in: sessionIds }, deletedAt: null } },
          {
            $group: {
              _id: { sessionId: '$sessionId', status: '$status' },
              count: { $sum: 1 },
            },
          },
        ])
      : [];

  const countsMap = new Map();
  for (const row of recordCounts) {
    const sid = String(row._id.sessionId);
    if (!countsMap.has(sid)) {
      countsMap.set(sid, { present: 0, absent: 0, on_outpass: 0, on_leave: 0 });
    }
    countsMap.get(sid)[row._id.status] = row.count;
  }

  return sessions.map((s) => ({
    ...s.toObject(),
    counts: countsMap.get(String(s._id)) || {
      present: 0,
      absent: 0,
      on_outpass: 0,
      on_leave: 0,
    },
  }));
}

async function getSessionDetail({ user, sessionId, now = new Date() }) {
  const session = await AttendanceSession.findById(sessionId)
    .populate('blockId', 'name hostelType geofence')
    .populate('createdBy', 'name email');
  if (!session) throw new ApiError(404, 'Attendance session not found');

  await resolveSessionScopeAccess({
    user,
    blockId: session.blockId._id || session.blockId,
    requestedLevel: session.level || '',
    now,
  });

  await syncSessionStatuses(session, now);

  const [allocations, records] = await Promise.all([
    getTargetAllocationsForSession(session),
    AttendanceRecord.find({ sessionId: session._id })
      .populate('studentId', 'name rollNumber')
      .populate('overriddenBy', 'name role')
      .lean(),
  ]);

  const recordByStudentId = new Map(records.map((r) => [String(r.studentId?._id || r.studentId), r]));

  const roster = allocations
    .filter((a) => a.userId && a.userId.isActive !== false)
    .map((alloc) => {
      const rec = recordByStudentId.get(String(alloc.userId._id));
      return {
        studentId: alloc.userId._id,
        name: alloc.userId.name,
        rollNumber: alloc.rollNumber,
        roomNumber: alloc.roomNumber,
        level: alloc.level,
        status: rec ? rec.status : session.status === 'closed' ? 'absent' : 'not_marked',
        markedAt: rec?.markedAt || null,
        method: rec?.method || null,
        locationProof: rec?.locationProof || null,
        overrideReason: rec?.overrideReason || '',
        overriddenBy: rec?.overriddenBy || null,
      };
    });

  const counts = {
    totalStudents: roster.length,
    present: roster.filter((r) => r.status === 'present').length,
    on_outpass: roster.filter((r) => r.status === 'on_outpass').length,
    on_leave: roster.filter((r) => r.status === 'on_leave').length,
    absent: roster.filter((r) => r.status === 'absent').length,
    notYetMarked: roster.filter((r) => r.status === 'not_marked').length,
  };

  return {
    session: session.toObject(),
    counts,
    roster,
  };
}

async function markAttendance({ user, sessionId, body, clientIp, now = new Date() }) {
  const { isLegacy, allocation } = await assertStudentHasAllocation(user);
  if (isLegacy || !allocation) {
    throw new ApiError(403, 'Active hostel allocation required to mark attendance');
  }

  const session = await AttendanceSession.findById(sessionId).select('+codeSecret');
  if (!session) {
    throw new ApiError(404, 'Attendance session not found');
  }

  const block = await HostelBlock.findById(session.blockId);
  if (!block || !block.active) {
    throw new ApiError(404, 'Hostel block not found');
  }

  const studentBlockId = String(allocation.blockId?._id || allocation.blockId);
  const coveredLevels =
    Array.isArray(session.coveredLevels) && session.coveredLevels.length > 0
      ? session.coveredLevels
      : session.level
      ? [session.level]
      : ['UG', 'PG'];

  if (studentBlockId !== String(session.blockId) || !coveredLevels.includes(allocation.level)) {
    throw new ApiError(403, 'This attendance session is outside your hostel block or level');
  }

  await syncSessionStatuses(session, now);

  if (
    session.status !== 'open' ||
    now < new Date(session.windowStart) ||
    now > new Date(session.windowEnd)
  ) {
    throw new ApiError(400, 'Attendance window is closed or not yet open');
  }

  const existingRecord = await AttendanceRecord.findOne({
    sessionId: session._id,
    studentId: user._id,
  });
  if (existingRecord) {
    if (existingRecord.status === 'present') {
      throw new ApiError(409, 'Attendance has already been marked for this session');
    }
    if (existingRecord.status === 'on_outpass') {
      throw new ApiError(400, 'You are recorded as on approved out pass for this session');
    }
    if (existingRecord.status === 'on_leave') {
      throw new ApiError(400, 'You are recorded as on leave for this session');
    }
  }

  // Wrong-code lockout per student per session
  const attempt = await AttendanceAttempt.findOne({ sessionId: session._id, studentId: user._id });
  if (attempt && attempt.lockedUntil && attempt.lockedUntil > now) {
    throw new ApiError(423, 'Too many invalid codes. Marking is temporarily locked.');
  }

  const { valid } = verifyTotpCode(session.codeSecret, body.code, now.getTime(), 1);
  if (!valid) {
    const nextCount = (attempt?.failedAttempts || 0) + 1;
    const lockedUntil =
      nextCount >= MAX_FAILED_CODE_ATTEMPTS
        ? new Date(now.getTime() + CODE_LOCK_MINUTES * 60 * 1000)
        : null;

    await AttendanceAttempt.findOneAndUpdate(
      { sessionId: session._id, studentId: user._id },
      { $set: { failedAttempts: nextCount, lockedUntil } },
      { upsert: true, new: true }
    );

    if (lockedUntil) {
      throw new ApiError(
        423,
        `Too many invalid codes (${MAX_FAILED_CODE_ATTEMPTS} failed attempts). Locked for ${CODE_LOCK_MINUTES} minutes.`
      );
    }

    throw new ApiError(
      400,
      `Invalid or expired attendance code (${MAX_FAILED_CODE_ATTEMPTS - nextCount} attempts remaining)`
    );
  }

  // Validate accuracy limit before geofence check
  if (body.accuracyMeters > env.GEOFENCE_MAX_ACCURACY_METERS) {
    throw new ApiError(
      400,
      `GPS accuracy (${Math.round(body.accuracyMeters)}m) is too low; maximum allowed is ${env.GEOFENCE_MAX_ACCURACY_METERS}m`
    );
  }

  if (
    !block.geofence ||
    typeof block.geofence.lat !== 'number' ||
    typeof block.geofence.lng !== 'number'
  ) {
    throw new ApiError(400, 'Hostel block geofence coordinates are not configured');
  }

  const radiusMeters = block.geofence.radiusMeters || env.GEOFENCE_DEFAULT_RADIUS_METERS;
  const distanceMeters =
    Math.round(
      computeDistanceMeters(body.lat, body.lng, block.geofence.lat, block.geofence.lng) * 10
    ) / 10;

  if (distanceMeters > radiusMeters) {
    throw new ApiError(
      403,
      `Location check failed: you are ${Math.round(distanceMeters)}m away from the hostel geofence (allowed radius: ${radiusMeters}m)`
    );
  }

  // Clear attempts on valid verification
  if (attempt && (attempt.failedAttempts > 0 || attempt.lockedUntil)) {
    await AttendanceAttempt.updateOne(
      { _id: attempt._id },
      { $set: { failedAttempts: 0, lockedUntil: null } }
    );
  }

  const method = body.method === 'qr' ? 'qr' : 'code';
  const onCampusNetwork = checkOnCampusNetwork(clientIp, env.CAMPUS_IP_RANGES);

  // Store ONLY geofence proof metadata — NEVER raw lat/lng
  const record = await AttendanceRecord.findOneAndUpdate(
    { sessionId: session._id, studentId: user._id, deletedAt: null },
    {
      $set: {
        sessionId: session._id,
        studentId: user._id,
        rollNumber: allocation.rollNumber,
        blockId: session.blockId,
        level: allocation.level,
        status: 'present',
        markedAt: now,
        method,
        locationProof: {
          insideGeofence: true,
          distanceMeters,
          accuracyMeters: body.accuracyMeters,
          markedAt: now,
          method,
          onCampusNetwork,
        },
      },
    },
    { upsert: true, new: true }
  );

  return record;
}

async function overrideAttendance({ user, sessionId, body, ip, now = new Date() }) {
  const session = await AttendanceSession.findById(sessionId);
  if (!session) throw new ApiError(404, 'Attendance session not found');

  await resolveSessionScopeAccess({
    user,
    blockId: session.blockId,
    requestedLevel: session.level || '',
    now,
  });

  const alloc = await HostelAllocation.findOne({
    userId: body.studentId,
    blockId: session.blockId,
    academicYear: env.CURRENT_ACADEMIC_YEAR,
    active: true,
  }).lean();

  if (!alloc) {
    throw new ApiError(404, 'Allocated student not found inside this session block');
  }
  const coveredLevels =
    Array.isArray(session.coveredLevels) && session.coveredLevels.length > 0
      ? session.coveredLevels
      : session.level
      ? [session.level]
      : ['UG', 'PG'];
  if (!coveredLevels.includes(alloc.level)) {
    throw new ApiError(403, 'Student level is outside this session scope');
  }

  const existing = await AttendanceRecord.findOne({
    sessionId: session._id,
    studentId: body.studentId,
  });
  const before = existing
    ? { status: existing.status, method: existing.method, overrideReason: existing.overrideReason }
    : null;

  const updated = await AttendanceRecord.findOneAndUpdate(
    { sessionId: session._id, studentId: body.studentId, deletedAt: null },
    {
      $set: {
        sessionId: session._id,
        studentId: body.studentId,
        rollNumber: alloc.rollNumber,
        blockId: session.blockId,
        level: alloc.level,
        status: body.status,
        markedAt: body.status === 'present' ? now : existing?.markedAt || null,
        method: 'warden_override',
        overrideReason: body.reason.trim(),
        overriddenBy: user._id,
      },
    },
    { upsert: true, new: true }
  );

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'ATTENDANCE_OVERRIDDEN',
    targetModel: 'AttendanceRecord',
    targetId: updated._id,
    before,
    after: {
      sessionId: session._id,
      studentId: body.studentId,
      status: updated.status,
      reason: updated.overrideReason,
    },
    ip,
  });

  return updated;
}

async function getScopedSummary({ user, query = {}, now = new Date() }) {
  const sessionFilter = {};
  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    if (!scope.pairs || scope.pairs.length === 0) {
      return { totalSessions: 0, students: [] };
    }
    if (query.blockId) {
      const matchPairs = scope.pairs.filter((p) => String(p.blockId) === String(query.blockId));
      if (matchPairs.length === 0) {
        throw new ApiError(403, 'Hostel block is outside your warden scope');
      }
      sessionFilter.blockId = query.blockId;
      sessionFilter.coveredLevels = { $in: matchPairs.map((p) => p.level) };
    } else {
      sessionFilter.$or = scope.pairs.map((p) => ({
        blockId: p.blockId,
        coveredLevels: p.level,
      }));
    }
  } else if (user.role === 'admin') {
    if (query.blockId) sessionFilter.blockId = query.blockId;
  } else {
    throw new ApiError(403, 'Not authorized');
  }

  if (query.from || query.to) {
    sessionFilter.date = {};
    if (query.from) sessionFilter.date.$gte = query.from;
    if (query.to) sessionFilter.date.$lte = query.to;
  }

  const sessions = await AttendanceSession.find(sessionFilter).populate('blockId', 'name');
  for (const s of sessions) {
    await syncSessionStatuses(s, now);
  }

  const sessionIds = sessions.map((s) => s._id);
  const records =
    sessionIds.length > 0
      ? await AttendanceRecord.find({ sessionId: { $in: sessionIds } })
          .populate('studentId', 'name rollNumber')
          .populate('blockId', 'name')
          .lean()
      : [];

  const studentStats = new Map();
  for (const r of records) {
    const sid = String(r.studentId?._id || r.studentId);
    if (!studentStats.has(sid)) {
      studentStats.set(sid, {
        studentId: sid,
        name: r.studentId?.name || '',
        rollNumber: r.rollNumber || r.studentId?.rollNumber || '',
        blockName: r.blockId?.name || '',
        level: r.level,
        present: 0,
        absent: 0,
        on_outpass: 0,
        on_leave: 0,
        totalRecords: 0,
      });
    }
    const entry = studentStats.get(sid);
    entry[r.status] = (entry[r.status] || 0) + 1;
    entry.totalRecords += 1;
  }

  const students = Array.from(studentStats.values())
    .map((st) => {
      const denom = st.present + st.absent;
      const percentage = denom > 0 ? Math.round((st.present / denom) * 1000) / 10 : 100;
      return { ...st, percentage };
    })
    .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));

  return {
    totalSessions: sessions.length,
    students,
  };
}

async function exportScopedCsv({ user, query = {}, now = new Date() }) {
  const sessionFilter = {};
  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    if (!scope.pairs || scope.pairs.length === 0) {
      throw new ApiError(403, 'No hostel scope assigned for CSV export');
    }
    if (query.blockId) {
      const matchPairs = scope.pairs.filter((p) => String(p.blockId) === String(query.blockId));
      if (matchPairs.length === 0) {
        throw new ApiError(403, 'Hostel block is outside your warden scope');
      }
      sessionFilter.blockId = query.blockId;
      sessionFilter.coveredLevels = { $in: matchPairs.map((p) => p.level) };
    } else {
      sessionFilter.$or = scope.pairs.map((p) => ({
        blockId: p.blockId,
        coveredLevels: p.level,
      }));
    }
  } else if (user.role === 'admin') {
    if (query.blockId) sessionFilter.blockId = query.blockId;
  } else {
    throw new ApiError(403, 'Not authorized');
  }

  if (query.from || query.to) {
    sessionFilter.date = {};
    if (query.from) sessionFilter.date.$gte = query.from;
    if (query.to) sessionFilter.date.$lte = query.to;
  }

  const sessions = await AttendanceSession.find(sessionFilter)
    .populate('blockId', 'name')
    .sort({ date: -1, windowStart: -1 });
  for (const s of sessions) {
    await syncSessionStatuses(s, now);
  }

  const sessionMap = new Map(sessions.map((s) => [String(s._id), s]));
  const sessionIds = sessions.map((s) => s._id);

  const records =
    sessionIds.length > 0
      ? await AttendanceRecord.find({ sessionId: { $in: sessionIds } })
          .populate('studentId', 'name rollNumber')
          .populate('blockId', 'name')
          .sort({ date: -1, rollNumber: 1 })
          .lean()
      : [];

  const headers = [
    'Roll Number',
    'Student Name',
    'Block',
    'Level',
    'Date (IST)',
    'Session Status',
    'Attendance Status',
    'Marked At (UTC)',
    'Method',
    'Distance (m)',
    'Accuracy (m)',
    'On Campus Network',
    'Override Reason',
  ];

  const rows = records.map((r) => {
    const sess = sessionMap.get(String(r.sessionId));
    return [
      r.rollNumber || r.studentId?.rollNumber || '',
      r.studentId?.name || '',
      r.blockId?.name || sess?.blockId?.name || '',
      r.level || '',
      sess?.date || '',
      sess?.status || '',
      r.status,
      r.markedAt ? new Date(r.markedAt).toISOString() : '',
      r.method || '',
      r.locationProof?.distanceMeters ?? '',
      r.locationProof?.accuracyMeters ?? '',
      r.locationProof?.onCampusNetwork ?? '',
      r.overrideReason || '',
    ];
  });

  return buildCsv(headers, rows);
}

async function getMyAttendance({ user, now = new Date() }) {
  const { isLegacy, allocation } = await assertStudentHasAllocation(user);
  if (isLegacy || !allocation) {
    throw new ApiError(403, 'Active hostel allocation required to view attendance');
  }

  const studentBlockId = allocation.blockId?._id || allocation.blockId;
  const recentSessions = await AttendanceSession.find({
    blockId: studentBlockId,
    coveredLevels: allocation.level,
  })
    .populate('blockId', 'name hostelType geofence')
    .sort({ date: -1, windowStart: -1 })
    .limit(60);

  for (const s of recentSessions) {
    await syncSessionStatuses(s, now);
  }

  const records = await AttendanceRecord.find({
    studentId: user._id,
  })
    .populate('sessionId', 'date windowStart windowEnd status')
    .populate('blockId', 'name')
    .sort({ createdAt: -1 })
    .limit(90)
    .lean();

  const recordBySessionId = new Map(
    records.map((r) => [String(r.sessionId?._id || r.sessionId), r])
  );

  const openSessions = recentSessions
    .filter(
      (s) =>
        s.status === 'open' &&
        now >= new Date(s.windowStart) &&
        now <= new Date(s.windowEnd)
    )
    .map((s) => {
      const existing = recordBySessionId.get(String(s._id));
      const radiusMeters =
        s.blockId?.geofence?.radiusMeters || env.GEOFENCE_DEFAULT_RADIUS_METERS;
      return {
        _id: s._id,
        date: s.date,
        windowStart: s.windowStart,
        windowEnd: s.windowEnd,
        blockName: s.blockId?.name || '',
        level: s.level || allocation.level,
        geofenceConfigured: Boolean(
          s.blockId?.geofence &&
            typeof s.blockId.geofence.lat === 'number' &&
            typeof s.blockId.geofence.lng === 'number'
        ),
        radiusMeters,
        maxAccuracyMeters: env.GEOFENCE_MAX_ACCURACY_METERS,
        myStatus: existing?.status || 'not_marked',
        markedAt: existing?.markedAt || null,
      };
    });

  let present = 0;
  let absent = 0;
  let onOutpass = 0;
  let onLeave = 0;
  for (const r of records) {
    if (r.status === 'present') present += 1;
    else if (r.status === 'absent') absent += 1;
    else if (r.status === 'on_outpass') onOutpass += 1;
    else if (r.status === 'on_leave') onLeave += 1;
  }
  const denom = present + absent;
  const percentage = denom > 0 ? Math.round((present / denom) * 1000) / 10 : 100;

  return {
    openSessions,
    history: records,
    summary: {
      present,
      absent,
      on_outpass: onOutpass,
      on_leave: onLeave,
      percentage,
    },
  };
}

async function closeExpiredSessionsCron(now = new Date()) {
  const expiredOpenSessions = await AttendanceSession.find({
    status: 'open',
    windowEnd: { $lte: now },
  });

  let closedCount = 0;
  for (const s of expiredOpenSessions) {
    const prev = s.status;
    await syncSessionStatuses(s, now);
    if (prev === 'open' && s.status === 'closed') {
      closedCount += 1;
    }
  }
  return closedCount;
}

module.exports = {
  openSession,
  closeSessionEarly,
  getSessionLiveCode,
  listSessions,
  getSessionDetail,
  markAttendance,
  overrideAttendance,
  getScopedSummary,
  exportScopedCsv,
  getMyAttendance,
  closeExpiredSessionsCron,
};
