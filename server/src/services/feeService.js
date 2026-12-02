const ApiError = require('../utils/ApiError');
const { env } = require('../config/env');
const { FeeStructure } = require('../models/FeeStructure');
const { FeeImportBatch } = require('../models/FeeImportBatch');
const { StudentFeeRecord, FEE_ITEM_TYPES } = require('../models/StudentFeeRecord');
const { HostelAllocation } = require('../models/HostelAllocation');
const { Notification } = require('../models/Notification');
const { recordAuditLog } = require('../utils/audit');
const { parseCsv, buildCsv } = require('../utils/csv');
const { escapeRegex } = require('../utils/regex');
const { createNotification } = require('./notificationService');
const { getWardenScope, assertStudentHasAllocation } = require('./hostelScopeService');

const REMINDER_COOLDOWN_DAYS = 7;

function pickCsvField(rowObj, aliases) {
  const keys = Object.keys(rowObj);
  for (const alias of aliases) {
    const exact = keys.find((k) => k.toLowerCase() === alias.toLowerCase());
    if (exact && rowObj[exact] !== undefined) {
      return String(rowObj[exact]).trim();
    }
  }
  return '';
}

function normalizeStructureKey(academicYear, level, roomType) {
  return `${String(academicYear || '').trim()}:${String(level || '').trim()}:${String(
    roomType || 'standard'
  )
    .trim()
    .toLowerCase()}`;
}

function findMatchingStructure(structuresMap, allocation) {
  if (!allocation) return null;
  const exactKey = normalizeStructureKey(
    allocation.academicYear,
    allocation.level,
    allocation.roomType || 'standard'
  );
  if (structuresMap.has(exactKey)) {
    return structuresMap.get(exactKey);
  }
  const fallbackKey = normalizeStructureKey(
    allocation.academicYear,
    allocation.level,
    'standard'
  );
  return structuresMap.get(fallbackKey) || null;
}

function summarizeFeeBucket(items, itemType, amountDue) {
  const matching = (items || []).filter((i) => i.type === itemType);
  const amountPaid = matching.reduce((sum, i) => sum + (Number(i.amountPaid) || 0), 0);
  const due = Number(amountDue) || 0;
  const balance = Math.max(0, due - amountPaid);

  let status = 'unpaid';
  if (due === 0 || amountPaid >= due) {
    status = 'paid';
  } else if (amountPaid > 0) {
    status = 'partial';
  }

  let latestPaidOn = null;
  for (const entry of matching) {
    if (entry.paidOn && (!latestPaidOn || new Date(entry.paidOn) > new Date(latestPaidOn))) {
      latestPaidOn = entry.paidOn;
    }
  }

  return {
    amountDue: due,
    amountPaid,
    balance,
    status,
    latestPaidOn,
    payments: matching,
  };
}

function computeStudentFeeSummary(allocation, structuresMap, recordDoc) {
  const structure = findMatchingStructure(structuresMap, allocation);
  const hostelDue = structure ? structure.hostelFee : 0;
  const breakageDue = structure ? structure.breakageDeposit : 0;
  const items = recordDoc?.items || [];

  return {
    hasFeeStructure: Boolean(structure),
    structureNotes: structure?.notes || '',
    hostelFee: summarizeFeeBucket(items, 'hostel_fee', hostelDue),
    breakageDeposit: summarizeFeeBucket(items, 'breakage_deposit', breakageDue),
  };
}

/* -------------------- FeeStructure CRUD (Admin) -------------------- */

async function listFeeStructures({ query = {} }) {
  const filter = {};
  if (query.academicYear) filter.academicYear = query.academicYear;
  if (query.level) filter.level = query.level;
  return FeeStructure.find(filter).sort({ academicYear: -1, level: 1, roomType: 1 }).lean();
}

async function createFeeStructure({ body, actorId, actorRole, ip }) {
  const roomType = String(body.roomType || 'standard').trim().toLowerCase();
  const existing = await FeeStructure.findOne({
    academicYear: body.academicYear,
    level: body.level,
    roomType,
  });
  if (existing) {
    throw new ApiError(
      409,
      `Fee structure already exists for ${body.academicYear} ${body.level} (${roomType})`
    );
  }

  const structure = await FeeStructure.create({
    academicYear: body.academicYear,
    level: body.level,
    roomType,
    hostelFee: body.hostelFee,
    breakageDeposit: body.breakageDeposit,
    notes: body.notes || '',
  });

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'FEE_STRUCTURE_CREATED',
    targetModel: 'FeeStructure',
    targetId: structure._id,
    before: null,
    after: structure.toObject(),
    ip,
  });

  return structure;
}

async function updateFeeStructure({ id, body, actorId, actorRole, ip }) {
  const structure = await FeeStructure.findById(id);
  if (!structure) throw new ApiError(404, 'Fee structure not found');

  const before = structure.toObject();
  const nextAcademicYear = body.academicYear ?? structure.academicYear;
  const nextLevel = body.level ?? structure.level;
  const nextRoomType =
    body.roomType !== undefined
      ? String(body.roomType).trim().toLowerCase()
      : structure.roomType;

  if (
    nextAcademicYear !== structure.academicYear ||
    nextLevel !== structure.level ||
    nextRoomType !== structure.roomType
  ) {
    const conflict = await FeeStructure.findOne({
      _id: { $ne: structure._id },
      academicYear: nextAcademicYear,
      level: nextLevel,
      roomType: nextRoomType,
    });
    if (conflict) {
      throw new ApiError(
        409,
        `Fee structure already exists for ${nextAcademicYear} ${nextLevel} (${nextRoomType})`
      );
    }
  }

  structure.academicYear = nextAcademicYear;
  structure.level = nextLevel;
  structure.roomType = nextRoomType;
  if (body.hostelFee !== undefined) structure.hostelFee = body.hostelFee;
  if (body.breakageDeposit !== undefined) structure.breakageDeposit = body.breakageDeposit;
  if (body.notes !== undefined) structure.notes = body.notes;
  await structure.save();

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'FEE_STRUCTURE_UPDATED',
    targetModel: 'FeeStructure',
    targetId: structure._id,
    before,
    after: structure.toObject(),
    ip,
  });

  return structure;
}

async function deleteFeeStructure({ id, actorId, actorRole, ip }) {
  const structure = await FeeStructure.findById(id);
  if (!structure) throw new ApiError(404, 'Fee structure not found');

  const before = structure.toObject();
  await structure.softDelete(actorId);

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'FEE_STRUCTURE_DELETED',
    targetModel: 'FeeStructure',
    targetId: structure._id,
    before,
    after: { deletedAt: structure.deletedAt },
    ip,
  });

  return { id: structure._id };
}

/* -------------------- CSV Payment Import (Office & Admin) -------------------- */

async function analyzeFeeCsv({ csvText }) {
  const { rows } = parseCsv(csvText);
  if (rows.length === 0) {
    throw new ApiError(400, 'CSV file is empty or has no data rows');
  }

  const parsedCandidates = [];
  const errors = [];
  const seenKeysInCsv = new Set();

  for (const entry of rows) {
    const raw = entry.raw;
    const rollNumber = pickCsvField(raw, ['rollNumber', 'roll_number', 'rollNo']).toUpperCase();
    const academicYear = pickCsvField(raw, ['academicYear', 'academic_year', 'year']);
    const itemType = pickCsvField(raw, ['itemType', 'item_type', 'type']).toLowerCase();
    const amountPaidRaw = pickCsvField(raw, ['amountPaid', 'amount_paid', 'amount']);
    const paidOnRaw = pickCsvField(raw, ['paidOn', 'paid_on', 'date']);
    const receiptNo = pickCsvField(raw, ['receiptNo', 'receipt_no', 'receipt']);

    const rowErrs = [];
    if (!rollNumber) rowErrs.push('rollNumber is required');
    if (!academicYear || academicYear.length < 4) rowErrs.push('academicYear is required');
    if (!FEE_ITEM_TYPES.includes(itemType)) {
      rowErrs.push('itemType must be hostel_fee or breakage_deposit');
    }

    const amountPaid = Number(amountPaidRaw);
    if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
      rowErrs.push('amountPaid must be a positive number');
    }

    const paidOnDate = new Date(paidOnRaw);
    if (!paidOnRaw || Number.isNaN(paidOnDate.getTime())) {
      rowErrs.push('paidOn must be a valid date (YYYY-MM-DD)');
    }

    if (!receiptNo) {
      rowErrs.push('receiptNo is required');
    }

    if (rowErrs.length > 0) {
      errors.push({
        row: entry.rowNumber,
        rollNumber,
        message: rowErrs.join('; '),
      });
      continue;
    }

    const dedupeKey = `${rollNumber}:${academicYear}:${itemType}:${receiptNo}`;
    if (seenKeysInCsv.has(dedupeKey)) {
      parsedCandidates.push({
        rowNumber: entry.rowNumber,
        rollNumber,
        academicYear,
        itemType,
        amountPaid,
        paidOn: paidOnDate,
        receiptNo,
        isDuplicate: true,
        duplicateReason: 'Duplicate row within CSV',
      });
      continue;
    }
    seenKeysInCsv.add(dedupeKey);

    parsedCandidates.push({
      rowNumber: entry.rowNumber,
      rollNumber,
      academicYear,
      itemType,
      amountPaid,
      paidOn: paidOnDate,
      receiptNo,
      isDuplicate: false,
    });
  }

  // Batch lookup matching allocations, fee structures, and existing StudentFeeRecords
  const rollYearPairs = Array.from(
    new Set(parsedCandidates.map((c) => `${c.rollNumber}:::${c.academicYear}`))
  ).map((pair) => {
    const [rollNumber, academicYear] = pair.split(':::');
    return { rollNumber, academicYear };
  });

  const [allocations, structures, existingRecords] = await Promise.all([
    rollYearPairs.length > 0
      ? HostelAllocation.find({ $or: rollYearPairs, active: true }).lean()
      : [],
    FeeStructure.find({}).lean(),
    rollYearPairs.length > 0
      ? StudentFeeRecord.find({ $or: rollYearPairs }).lean()
      : [],
  ]);

  const allocMap = new Map(
    allocations.map((a) => [`${a.rollNumber}:::${a.academicYear}`, a])
  );
  const structuresMap = new Map(
    structures.map((s) => [normalizeStructureKey(s.academicYear, s.level, s.roomType), s])
  );
  const existingKeys = new Set();
  for (const rec of existingRecords) {
    for (const item of rec.items || []) {
      existingKeys.add(`${rec.rollNumber}:${rec.academicYear}:${item.type}:${item.receiptNo}`);
    }
  }

  const validRows = [];
  const duplicateRows = [];

  for (const c of parsedCandidates) {
    const alloc = allocMap.get(`${c.rollNumber}:::${c.academicYear}`);
    if (!alloc) {
      errors.push({
        row: c.rowNumber,
        rollNumber: c.rollNumber,
        message: `No active hostel allocation found for ${c.rollNumber} (${c.academicYear})`,
      });
      continue;
    }

    const dedupeKey = `${c.rollNumber}:${c.academicYear}:${c.itemType}:${c.receiptNo}`;
    if (c.isDuplicate || existingKeys.has(dedupeKey)) {
      duplicateRows.push({
        row: c.rowNumber,
        rollNumber: c.rollNumber,
        academicYear: c.academicYear,
        itemType: c.itemType,
        receiptNo: c.receiptNo,
        amountPaid: c.amountPaid,
      });
      continue;
    }

    const structure = findMatchingStructure(structuresMap, alloc);
    const amountDue = structure
      ? c.itemType === 'hostel_fee'
        ? structure.hostelFee
        : structure.breakageDeposit
      : 0;

    validRows.push({
      rowNumber: c.rowNumber,
      rollNumber: c.rollNumber,
      academicYear: c.academicYear,
      itemType: c.itemType,
      amountDue,
      amountPaid: c.amountPaid,
      paidOn: c.paidOn,
      receiptNo: c.receiptNo,
      allocationId: alloc._id,
      studentId: alloc.userId || null,
    });
  }

  return {
    totalRows: rows.length,
    validCount: validRows.length,
    duplicateCount: duplicateRows.length,
    errorCount: errors.length,
    validRows,
    duplicateRows,
    errors,
  };
}

async function previewFeeCsv({ csvText }) {
  const analysis = await analyzeFeeCsv({ csvText });
  return {
    totalRows: analysis.totalRows,
    validCount: analysis.validCount,
    duplicateCount: analysis.duplicateCount,
    errorCount: analysis.errorCount,
    sampleValid: analysis.validRows.slice(0, 20),
    duplicates: analysis.duplicateRows.slice(0, 20),
    errors: analysis.errors,
  };
}

async function confirmFeeCsv({ csvText, fileName = 'fees.csv', actorId, actorRole, ip }) {
  const analysis = await analyzeFeeCsv({ csvText });

  const batch = await FeeImportBatch.create({
    fileName,
    importedBy: actorId,
    totalRows: analysis.totalRows,
    recordedCount: analysis.validCount,
    skippedDuplicateCount: analysis.duplicateCount,
    errorCount: analysis.errorCount,
    rowErrors: analysis.errors.slice(0, 200),
  });

  // Group new items per (rollNumber, academicYear)
  const grouped = new Map();
  for (const item of analysis.validRows) {
    const key = `${item.rollNumber}:::${item.academicYear}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        rollNumber: item.rollNumber,
        academicYear: item.academicYear,
        allocationId: item.allocationId,
        studentId: item.studentId,
        newItems: [],
      });
    }
    grouped.get(key).newItems.push({
      type: item.itemType,
      amountDue: item.amountDue,
      amountPaid: item.amountPaid,
      paidOn: item.paidOn,
      receiptNo: item.receiptNo,
      importBatchId: batch._id,
    });
  }

  for (const entry of grouped.values()) {
    let record = await StudentFeeRecord.findOne({
      rollNumber: entry.rollNumber,
      academicYear: entry.academicYear,
    });
    if (!record) {
      record = new StudentFeeRecord({
        rollNumber: entry.rollNumber,
        academicYear: entry.academicYear,
        allocationId: entry.allocationId,
        studentId: entry.studentId,
        items: [],
      });
    } else {
      if (entry.allocationId) record.allocationId = entry.allocationId;
      if (entry.studentId) record.studentId = entry.studentId;
    }

    const existingSet = new Set(
      record.items.map((it) => `${it.type}:${it.receiptNo}`)
    );
    for (const ni of entry.newItems) {
      const k = `${ni.type}:${ni.receiptNo}`;
      if (!existingSet.has(k)) {
        record.items.push(ni);
        existingSet.add(k);
      }
    }
    await record.save();
  }

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'FEE_PAYMENTS_IMPORTED',
    targetModel: 'FeeImportBatch',
    targetId: batch._id,
    before: null,
    after: {
      fileName: batch.fileName,
      totalRows: batch.totalRows,
      recordedCount: batch.recordedCount,
      skippedDuplicateCount: batch.skippedDuplicateCount,
      errorCount: batch.errorCount,
    },
    ip,
  });

  return { batch };
}

async function listFeeImports() {
  return FeeImportBatch.find({})
    .populate('importedBy', 'name email role')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
}

/* -------------------- Scoped Fee Views, Exports & Reminders -------------------- */

async function buildFeeRowsForScope({ user, query = {}, now = new Date() }) {
  const academicYear = query.academicYear || env.CURRENT_ACADEMIC_YEAR;
  const allocFilter = { academicYear, active: true };

  if (user.role === 'warden') {
    const scope = await getWardenScope(user._id, now);
    if (!scope.pairs || scope.pairs.length === 0) {
      return [];
    }
    if (query.blockId) {
      const matching = scope.pairs.filter((p) => String(p.blockId) === String(query.blockId));
      if (matching.length === 0) {
        throw new ApiError(403, 'Hostel block is outside your warden scope');
      }
      allocFilter.blockId = query.blockId;
      allocFilter.level = query.level
        ? query.level
        : { $in: matching.map((p) => p.level) };
      if (query.level && !matching.some((p) => p.level === query.level)) {
        throw new ApiError(403, `Level ${query.level} in this block is outside your warden scope`);
      }
    } else {
      const filteredPairs = query.level
        ? scope.pairs.filter((p) => p.level === query.level)
        : scope.pairs;
      if (filteredPairs.length === 0) {
        return [];
      }
      allocFilter.$or = filteredPairs.map((p) => ({
        blockId: p.blockId,
        level: p.level,
        hostelType: p.hostelType,
      }));
    }
  } else if (['admin', 'office'].includes(user.role)) {
    if (query.blockId) allocFilter.blockId = query.blockId;
    if (query.level) allocFilter.level = query.level;
  } else {
    throw new ApiError(403, 'Not authorized');
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    allocFilter.$and = [
      ...(allocFilter.$and || []),
      { $or: [{ rollNumber: regex }, { name: regex }, { roomNumber: regex }] },
    ];
  }

  const [allocations, structures, feeRecords] = await Promise.all([
    HostelAllocation.find(allocFilter)
      .populate('blockId', 'name hostelType')
      .populate('userId', 'name email rollNumber isActive')
      .sort({ rollNumber: 1 })
      .lean(),
    FeeStructure.find({ academicYear }).lean(),
    StudentFeeRecord.find({ academicYear }).lean(),
  ]);

  const structuresMap = new Map(
    structures.map((s) => [normalizeStructureKey(s.academicYear, s.level, s.roomType), s])
  );
  const recordByRoll = new Map(feeRecords.map((r) => [r.rollNumber, r]));

  const rows = allocations.map((alloc) => {
    const rec = recordByRoll.get(alloc.rollNumber) || null;
    const summary = computeStudentFeeSummary(alloc, structuresMap, rec);
    return {
      allocationId: alloc._id,
      studentId: alloc.userId?._id || alloc.userId || null,
      rollNumber: alloc.rollNumber,
      name: alloc.userId?.name || alloc.name,
      blockId: alloc.blockId?._id || alloc.blockId,
      blockName: alloc.blockId?.name || '',
      hostelType: alloc.hostelType,
      level: alloc.level,
      roomNumber: alloc.roomNumber,
      roomType: alloc.roomType || 'standard',
      academicYear: alloc.academicYear,
      ...summary,
    };
  });

  return rows.filter((row) => {
    if (query.hostelFeeStatus && row.hostelFee.status !== query.hostelFeeStatus) {
      return false;
    }
    if (query.breakageStatus && row.breakageDeposit.status !== query.breakageStatus) {
      return false;
    }
    return true;
  });
}

async function listFeeRecords({ user, query = {}, now = new Date() }) {
  const rows = await buildFeeRowsForScope({ user, query, now });
  return {
    academicYear: query.academicYear || env.CURRENT_ACADEMIC_YEAR,
    records: rows,
  };
}

async function exportUnpaidFeesCsv({ user, query = {}, now = new Date() }) {
  const rows = await buildFeeRowsForScope({ user, query, now });
  const unpaid = rows.filter(
    (r) => r.hostelFee.status !== 'paid' || r.breakageDeposit.status !== 'paid'
  );

  const headers = [
    'Roll Number',
    'Student Name',
    'Block',
    'Hostel Type',
    'Level',
    'Room Number',
    'Room Type',
    'Academic Year',
    'Hostel Fee Status',
    'Hostel Fee Due',
    'Hostel Fee Paid',
    'Hostel Fee Balance',
    'Breakage Status',
    'Breakage Due',
    'Breakage Paid',
    'Breakage Balance',
  ];

  const csvRows = unpaid.map((r) => [
    r.rollNumber,
    r.name,
    r.blockName,
    r.hostelType,
    r.level,
    r.roomNumber,
    r.roomType,
    r.academicYear,
    r.hostelFee.status,
    r.hostelFee.amountDue,
    r.hostelFee.amountPaid,
    r.hostelFee.balance,
    r.breakageDeposit.status,
    r.breakageDeposit.amountDue,
    r.breakageDeposit.amountPaid,
    r.breakageDeposit.balance,
  ]);

  return buildCsv(headers, csvRows);
}

async function sendDuesReminders({ user, body, ip, now = new Date() }) {
  if (!['warden', 'admin'].includes(user.role)) {
    throw new ApiError(403, 'Not authorized');
  }

  const academicYear = body.academicYear || env.CURRENT_ACADEMIC_YEAR;
  const scopedRows = await buildFeeRowsForScope({
    user,
    query: { academicYear },
    now,
  });

  const rowByStudentId = new Map(
    scopedRows.filter((r) => r.studentId).map((r) => [String(r.studentId), r])
  );

  for (const sid of body.studentIds) {
    if (!rowByStudentId.has(String(sid))) {
      throw new ApiError(
        403,
        'One or more selected students are not allocated within your scope'
      );
    }
  }

  const sevenDaysAgo = new Date(now.getTime() - REMINDER_COOLDOWN_DAYS * 24 * 60 * 60 * 1000);
  const recentNotifs = await Notification.find({
    userId: { $in: body.studentIds },
    refType: 'fee_reminder',
    createdAt: { $gte: sevenDaysAgo },
  })
    .select('userId')
    .lean();
  const cooldownSet = new Set(recentNotifs.map((n) => String(n.userId)));

  let sentCount = 0;
  let skippedCooldownCount = 0;
  let skippedNoDuesCount = 0;

  for (const sid of body.studentIds) {
    const row = rowByStudentId.get(String(sid));
    const totalBalance = (row.hostelFee.balance || 0) + (row.breakageDeposit.balance || 0);
    if (totalBalance <= 0) {
      skippedNoDuesCount += 1;
      continue;
    }
    if (cooldownSet.has(String(sid))) {
      skippedCooldownCount += 1;
      continue;
    }

    const customNote = body.message ? `${body.message} ` : '';
    await createNotification({
      userId: sid,
      type: 'hostel',
      title: `Hostel Fee Dues Reminder (${academicYear})`,
      body: `${customNote}Pending balance — Hostel Fee: INR ${row.hostelFee.balance}, Breakage Deposit: INR ${row.breakageDeposit.balance}.`,
      refType: 'fee_reminder',
      refId: row.allocationId,
      link: '/fees',
    });
    sentCount += 1;
  }

  if (sentCount === 0 && skippedCooldownCount > 0) {
    throw new ApiError(
      429,
      'Dues reminder was already sent to the selected student(s) within the last 7 days'
    );
  }

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'FEE_DUES_REMINDERS_SENT',
    targetModel: 'StudentFeeRecord',
    targetId: user._id,
    before: null,
    after: { academicYear, sentCount, skippedCooldownCount, skippedNoDuesCount },
    ip,
  });

  return { sentCount, skippedCooldownCount, skippedNoDuesCount };
}

async function getMyFeeStatus({ user }) {
  const { isLegacy, allocation } = await assertStudentHasAllocation(user);
  if (isLegacy || !allocation) {
    throw new ApiError(403, 'Active hostel allocation required to view fee status');
  }

  const [structures, feeRecord] = await Promise.all([
    FeeStructure.find({ academicYear: allocation.academicYear }).lean(),
    StudentFeeRecord.findOne({
      rollNumber: allocation.rollNumber,
      academicYear: allocation.academicYear,
    }).lean(),
  ]);

  const structuresMap = new Map(
    structures.map((s) => [normalizeStructureKey(s.academicYear, s.level, s.roomType), s])
  );
  const summary = computeStudentFeeSummary(allocation, structuresMap, feeRecord);

  return {
    rollNumber: allocation.rollNumber,
    academicYear: allocation.academicYear,
    level: allocation.level,
    roomType: allocation.roomType || 'standard',
    blockName: allocation.blockId?.name || '',
    ...summary,
    paymentPortalUrl: env.PAYMENT_PORTAL_URL || '',
  };
}

module.exports = {
  listFeeStructures,
  createFeeStructure,
  updateFeeStructure,
  deleteFeeStructure,
  previewFeeCsv,
  confirmFeeCsv,
  listFeeImports,
  listFeeRecords,
  exportUnpaidFeesCsv,
  sendDuesReminders,
  getMyFeeStatus,
  buildFeeRowsForScope,
};
