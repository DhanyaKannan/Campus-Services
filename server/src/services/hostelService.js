const { z } = require('zod');
const { env } = require('../config/env');
const ApiError = require('../utils/ApiError');
const { HostelBlock, HOSTEL_TYPES } = require('../models/HostelBlock');
const { HostelAllocation, ACADEMIC_LEVELS } = require('../models/HostelAllocation');
const { AllocationImport } = require('../models/AllocationImport');
const { WardenAssignment } = require('../models/WardenAssignment');
const { HostelSettings, getHostelSettings, mergeWithDefaultSla, mergeWithDefaultOutPass } = require('../models/HostelSettings');
const { User } = require('../models/User');
const { recordAuditLog } = require('../utils/audit');
const { parsePagination, buildPaginationMeta } = require('../utils/response');
const { escapeRegex } = require('../utils/regex');
const { parseCsv } = require('../utils/csv');
const { isAssignmentOnLeave } = require('./hostelScopeService');

const csvRowSchema = z.object({
  rollNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9/_-]{2,40}$/, 'Invalid rollNumber (2-40 alphanumeric, /, _, -)')
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  level: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.enum(ACADEMIC_LEVELS)),
  course: z.string().trim().max(120).optional().default(''),
  hostelType: z
    .string()
    .trim()
    .transform((v) => v.toLowerCase())
    .pipe(z.enum(HOSTEL_TYPES)),
  blockName: z.string().trim().min(1, 'blockName is required').max(60),
  roomNumber: z.string().trim().min(1, 'roomNumber is required').max(40),
  roomType: z.string().trim().max(60).optional().default('standard'),
  academicYear: z.string().trim().min(4).max(20),
});

function pickCsvField(raw, keys) {
  for (const key of keys) {
    if (raw[key] !== undefined) return raw[key];
    const foundKey = Object.keys(raw).find((k) => k.toLowerCase() === key.toLowerCase());
    if (foundKey) return raw[foundKey];
  }
  return '';
}

async function syncUserWithAllocation(user, allocation, block) {
  user.allocationId = allocation._id;
  user.allocationStatus = 'linked';
  user.blockId = block._id;
  user.hostelBlock = block.name;
  user.hostelType = allocation.hostelType;
  user.level = allocation.level;
  user.roomNumber = allocation.roomNumber;
  user.roomType = allocation.roomType || 'standard';
  if (!user.rollNumber) {
    user.rollNumber = allocation.rollNumber;
  }
  await user.save();
  return user;
}

async function resetUserAllocation(user) {
  user.allocationId = null;
  user.allocationStatus = 'pending';
  user.blockId = null;
  user.hostelBlock = '';
  user.hostelType = '';
  user.level = '';
  user.roomNumber = '';
  user.roomType = '';
  await user.save();
  return user;
}

/**
 * Attempts to link a newly verified student account to an active allocation
 * matching rollNumber and the current academic year.
 */
async function linkAllocationOnVerify(user) {
  if (!user || user.role !== 'student') {
    return { linked: false, user };
  }

  if (!user.rollNumber) {
    user.allocationStatus = 'pending';
    await user.save();
    return { linked: false, user };
  }

  const allocation = await HostelAllocation.findOne({
    rollNumber: user.rollNumber.toUpperCase(),
    academicYear: env.CURRENT_ACADEMIC_YEAR,
    active: true,
  }).populate('blockId');

  if (
    !allocation ||
    !allocation.blockId ||
    allocation.blockId.active === false ||
    (allocation.userId && String(allocation.userId) !== String(user._id))
  ) {
    user.allocationStatus = 'pending';
    await user.save();
    return { linked: false, user };
  }

  allocation.userId = user._id;
  await allocation.save();
  await syncUserWithAllocation(user, allocation, allocation.blockId);

  return { linked: true, allocation, user };
}

/* -------------------- Hostel Blocks -------------------- */

async function listBlocks({ query = {} }) {
  const filter = {};
  if (query.hostelType) filter.hostelType = query.hostelType;
  if (query.active !== undefined) filter.active = query.active;
  if (query.search) {
    filter.name = new RegExp(escapeRegex(query.search), 'i');
  }

  const blocks = await HostelBlock.find(filter).sort({ hostelType: 1, name: 1 });
  return blocks;
}

async function createBlock({ body, actorId, actorRole, ip }) {
  const existing = await HostelBlock.findOne({
    name: new RegExp(`^${escapeRegex(body.name.trim())}$`, 'i'),
  });
  if (existing) {
    throw new ApiError(409, 'A hostel block with this name already exists');
  }

  const block = await HostelBlock.create({
    name: body.name.trim(),
    hostelType: body.hostelType,
    active: body.active !== undefined ? body.active : true,
    geofence: body.geofence || null,
  });

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'HOSTEL_BLOCK_CREATED',
    targetModel: 'HostelBlock',
    targetId: block._id,
    before: null,
    after: block.toObject(),
    ip,
  });

  return block;
}

async function updateBlock({ blockId, body, actorId, actorRole, ip }) {
  const block = await HostelBlock.findById(blockId);
  if (!block) {
    throw new ApiError(404, 'Hostel block not found');
  }

  if (body.name && body.name.trim().toLowerCase() !== block.name.toLowerCase()) {
    const duplicate = await HostelBlock.findOne({
      _id: { $ne: block._id },
      name: new RegExp(`^${escapeRegex(body.name.trim())}$`, 'i'),
    });
    if (duplicate) {
      throw new ApiError(409, 'A hostel block with this name already exists');
    }
  }

  if (body.hostelType && body.hostelType !== block.hostelType) {
    const hasAllocations = await HostelAllocation.exists({ blockId: block._id, active: true });
    if (hasAllocations) {
      throw new ApiError(
        400,
        'Cannot change hostelType of a block with active allocations'
      );
    }
  }

  const before = block.toObject();
  if (body.name !== undefined) block.name = body.name.trim();
  if (body.hostelType !== undefined) block.hostelType = body.hostelType;
  if (body.active !== undefined) block.active = body.active;
  if (body.geofence !== undefined) block.geofence = body.geofence;
  await block.save();

  if (body.name !== undefined && body.name.trim() !== before.name) {
    await User.updateMany(
      { blockId: block._id, allocationStatus: 'linked' },
      { $set: { hostelBlock: block.name } }
    );
  }

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'HOSTEL_BLOCK_UPDATED',
    targetModel: 'HostelBlock',
    targetId: block._id,
    before,
    after: block.toObject(),
    ip,
  });

  return block;
}

async function deleteBlock({ blockId, actorId, actorRole, ip }) {
  const block = await HostelBlock.findById(blockId);
  if (!block) {
    throw new ApiError(404, 'Hostel block not found');
  }

  const activeAllocations = await HostelAllocation.countDocuments({ blockId: block._id, active: true });
  if (activeAllocations > 0) {
    throw new ApiError(400, 'Cannot delete a block that still has active student allocations');
  }

  const before = block.toObject();
  await block.softDelete(actorId);

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'HOSTEL_BLOCK_DELETED',
    targetModel: 'HostelBlock',
    targetId: block._id,
    before,
    after: { deletedAt: block.deletedAt },
    ip,
  });

  return block;
}

/* -------------------- Warden Assignments & Leave -------------------- */

async function validateAssignmentReferences({ wardenId, blockIds, delegateToId, onLeaveFrom, onLeaveTo }) {
  const warden = await User.findById(wardenId);
  if (!warden || warden.role !== 'warden' || !warden.isActive) {
    throw new ApiError(400, 'Assigned user must be an active warden');
  }

  const blocks = await HostelBlock.find({ _id: { $in: blockIds }, active: true });
  if (blocks.length !== blockIds.length) {
    throw new ApiError(400, 'One or more selected hostel blocks do not exist or are inactive');
  }

  const hostelTypes = new Set(blocks.map((b) => b.hostelType));
  if (hostelTypes.size > 1) {
    throw new ApiError(400, 'Boys and girls hostel blocks cannot be mixed in one warden assignment');
  }
  const assignmentHostelType = blocks[0].hostelType;

  if (delegateToId) {
    if (String(delegateToId) === String(wardenId)) {
      throw new ApiError(400, 'A warden cannot delegate to themselves');
    }
    const delegate = await User.findById(delegateToId);
    if (!delegate || delegate.role !== 'warden' || !delegate.isActive) {
      throw new ApiError(400, 'Delegate must be an active warden');
    }
    const delegateAssignments = await WardenAssignment.find({ wardenId: delegate._id })
      .populate('blockIds', 'hostelType')
      .lean();
    const delegateTypes = new Set();
    for (const da of delegateAssignments) {
      for (const b of da.blockIds || []) {
        if (b && b.hostelType) delegateTypes.add(b.hostelType);
      }
    }
    if (delegateTypes.size > 0 && !delegateTypes.has(assignmentHostelType)) {
      throw new ApiError(400, 'Delegate warden belongs to a different hostel type (boys vs girls)');
    }
  }

  if ((onLeaveFrom && !onLeaveTo) || (!onLeaveFrom && onLeaveTo)) {
    throw new ApiError(400, 'Both onLeaveFrom and onLeaveTo are required when setting leave dates');
  }
  if (onLeaveFrom && onLeaveTo && new Date(onLeaveTo) < new Date(onLeaveFrom)) {
    throw new ApiError(400, 'onLeaveTo must be on or after onLeaveFrom');
  }

  return { warden, blocks, hostelType: assignmentHostelType };
}

async function listWardenAssignments({ query = {} }) {
  const filter = {};
  if (query.wardenId) filter.wardenId = query.wardenId;
  if (query.role) filter.role = query.role;
  if (query.level) filter.levels = query.level;
  if (query.blockId) filter.blockIds = query.blockId;

  const assignments = await WardenAssignment.find(filter)
    .populate('wardenId', 'name email role isActive')
    .populate('blockIds', 'name hostelType active')
    .populate('delegateToId', 'name email role isActive')
    .sort({ createdAt: -1 });

  const now = new Date();
  return assignments.map((a) => ({
    ...a.toObject(),
    isCurrentlyOnLeave: isAssignmentOnLeave(a, now),
  }));
}

async function createWardenAssignment({ body, actorId, actorRole, ip }) {
  const uniqueBlockIds = Array.from(new Set(body.blockIds));
  const uniqueLevels = Array.from(new Set(body.levels));

  await validateAssignmentReferences({
    wardenId: body.wardenId,
    blockIds: uniqueBlockIds,
    delegateToId: body.delegateToId || null,
    onLeaveFrom: body.onLeaveFrom || null,
    onLeaveTo: body.onLeaveTo || null,
  });

  const assignment = await WardenAssignment.create({
    wardenId: body.wardenId,
    blockIds: uniqueBlockIds,
    levels: uniqueLevels,
    role: body.role || 'primary',
    onLeaveFrom: body.onLeaveFrom || null,
    onLeaveTo: body.onLeaveTo || null,
    delegateToId: body.delegateToId || null,
  });

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'WARDEN_ASSIGNMENT_CREATED',
    targetModel: 'WardenAssignment',
    targetId: assignment._id,
    before: null,
    after: assignment.toObject(),
    ip,
  });

  return WardenAssignment.findById(assignment._id)
    .populate('wardenId', 'name email role isActive')
    .populate('blockIds', 'name hostelType active')
    .populate('delegateToId', 'name email role isActive');
}

async function updateWardenAssignment({ assignmentId, body, actorId, actorRole, ip }) {
  const assignment = await WardenAssignment.findById(assignmentId);
  if (!assignment) {
    throw new ApiError(404, 'Warden assignment not found');
  }

  const nextWardenId = body.wardenId || assignment.wardenId;
  const nextBlockIds = body.blockIds ? Array.from(new Set(body.blockIds)) : assignment.blockIds;
  const nextDelegate =
    body.delegateToId !== undefined ? body.delegateToId : assignment.delegateToId;
  const nextFrom = body.onLeaveFrom !== undefined ? body.onLeaveFrom : assignment.onLeaveFrom;
  const nextTo = body.onLeaveTo !== undefined ? body.onLeaveTo : assignment.onLeaveTo;

  await validateAssignmentReferences({
    wardenId: nextWardenId,
    blockIds: nextBlockIds,
    delegateToId: nextDelegate,
    onLeaveFrom: nextFrom,
    onLeaveTo: nextTo,
  });

  const before = assignment.toObject();
  if (body.wardenId !== undefined) assignment.wardenId = body.wardenId;
  if (body.blockIds !== undefined) assignment.blockIds = nextBlockIds;
  if (body.levels !== undefined) assignment.levels = Array.from(new Set(body.levels));
  if (body.role !== undefined) assignment.role = body.role;
  if (body.onLeaveFrom !== undefined) assignment.onLeaveFrom = body.onLeaveFrom;
  if (body.onLeaveTo !== undefined) assignment.onLeaveTo = body.onLeaveTo;
  if (body.delegateToId !== undefined) assignment.delegateToId = body.delegateToId;
  await assignment.save();

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'WARDEN_ASSIGNMENT_UPDATED',
    targetModel: 'WardenAssignment',
    targetId: assignment._id,
    before,
    after: assignment.toObject(),
    ip,
  });

  return WardenAssignment.findById(assignment._id)
    .populate('wardenId', 'name email role isActive')
    .populate('blockIds', 'name hostelType active')
    .populate('delegateToId', 'name email role isActive');
}

async function deleteWardenAssignment({ assignmentId, actorId, actorRole, ip }) {
  const assignment = await WardenAssignment.findById(assignmentId);
  if (!assignment) {
    throw new ApiError(404, 'Warden assignment not found');
  }
  const before = assignment.toObject();
  await assignment.softDelete(actorId);

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'WARDEN_ASSIGNMENT_DELETED',
    targetModel: 'WardenAssignment',
    targetId: assignment._id,
    before,
    after: { deletedAt: assignment.deletedAt },
    ip,
  });

  return assignment;
}

async function setWardenLeave({ assignmentId, user, body, ip }) {
  const assignment = await WardenAssignment.findById(assignmentId);
  if (!assignment) {
    throw new ApiError(404, 'Warden assignment not found');
  }

  if (user.role !== 'admin' && String(assignment.wardenId) !== String(user._id)) {
    throw new ApiError(403, 'You can only update leave status for your own assignments');
  }

  const before = {
    onLeaveFrom: assignment.onLeaveFrom,
    onLeaveTo: assignment.onLeaveTo,
    delegateToId: assignment.delegateToId,
  };

  if (body.onLeave === false) {
    assignment.onLeaveFrom = null;
    assignment.onLeaveTo = null;
    assignment.delegateToId = null;
  } else {
    if (!body.onLeaveFrom || !body.onLeaveTo) {
      throw new ApiError(400, 'Start and end dates are required when enabling leave');
    }
    await validateAssignmentReferences({
      wardenId: assignment.wardenId,
      blockIds: assignment.blockIds,
      delegateToId: body.delegateToId || null,
      onLeaveFrom: body.onLeaveFrom,
      onLeaveTo: body.onLeaveTo,
    });
    assignment.onLeaveFrom = body.onLeaveFrom;
    assignment.onLeaveTo = body.onLeaveTo;
    assignment.delegateToId = body.delegateToId || null;
  }

  await assignment.save();

  await recordAuditLog({
    actorId: user._id,
    actorRole: user.role,
    action: 'WARDEN_LEAVE_UPDATED',
    targetModel: 'WardenAssignment',
    targetId: assignment._id,
    before,
    after: {
      onLeaveFrom: assignment.onLeaveFrom,
      onLeaveTo: assignment.onLeaveTo,
      delegateToId: assignment.delegateToId,
    },
    ip,
  });

  const populated = await WardenAssignment.findById(assignment._id)
    .populate('wardenId', 'name email role')
    .populate('blockIds', 'name hostelType active')
    .populate('delegateToId', 'name email role');

  return {
    ...populated.toObject(),
    isCurrentlyOnLeave: isAssignmentOnLeave(populated),
  };
}

/* -------------------- Hostel Settings -------------------- */

async function getAllHostelSettings() {
  const [boys, girls] = await Promise.all([
    getHostelSettings('boys'),
    getHostelSettings('girls'),
  ]);
  return { boys, girls };
}

async function upsertHostelSettings({ hostelType, complaintSla, outPass, actorId, actorRole, ip }) {
  let settings = await HostelSettings.findOne({ hostelType });
  const before = settings ? settings.toObject() : null;

  const mergedSla = complaintSla
    ? mergeWithDefaultSla({ complaintSla })
    : mergeWithDefaultSla(settings);
  const mergedOutPass = outPass
    ? mergeWithDefaultOutPass({ outPass }, hostelType)
    : mergeWithDefaultOutPass(settings, hostelType);

  if (!settings) {
    settings = await HostelSettings.create({
      hostelType,
      complaintSla: mergedSla,
      outPass: mergedOutPass,
    });
  } else {
    settings.complaintSla = mergedSla;
    settings.outPass = mergedOutPass;
    await settings.save();
  }

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'HOSTEL_SETTINGS_UPDATED',
    targetModel: 'HostelSettings',
    targetId: settings._id,
    before,
    after: settings.toObject(),
    ip,
  });

  return {
    ...settings.toObject(),
    complaintSla: mergeWithDefaultSla(settings),
    outPass: mergeWithDefaultOutPass(settings, hostelType),
    isDefault: false,
  };
}

/* -------------------- Hostel Allocations & CSV Import -------------------- */

async function listAllocations({ query = {} }) {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 20 });
  const filter = {};

  if (query.academicYear) filter.academicYear = query.academicYear;
  if (query.hostelType) filter.hostelType = query.hostelType;
  if (query.level) filter.level = query.level;
  if (query.blockId) filter.blockId = query.blockId;
  if (query.active !== undefined) filter.active = query.active;
  if (query.linked === true) filter.userId = { $ne: null };
  if (query.linked === false) filter.userId = null;

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [
      { rollNumber: regex },
      { name: regex },
      { roomNumber: regex },
      { course: regex },
    ];
  }

  const [allocations, total] = await Promise.all([
    HostelAllocation.find(filter)
      .populate('blockId', 'name hostelType active')
      .populate('userId', 'name email rollNumber allocationStatus isActive')
      .sort({ academicYear: -1, rollNumber: 1 })
      .skip(skip)
      .limit(limit),
    HostelAllocation.countDocuments(filter),
  ]);

  return {
    allocations,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function analyzeAllocationCsv({ csvText, academicYearFallback }) {
  const { rows } = parseCsv(csvText);
  if (rows.length === 0) {
    throw new ApiError(400, 'CSV file is empty or has no data rows');
  }

  const blocks = await HostelBlock.find({ active: true }).lean();
  const blockByLowerName = new Map(blocks.map((b) => [b.name.trim().toLowerCase(), b]));

  const validRows = [];
  const errors = [];
  const seenKeys = new Set();

  for (const entry of rows) {
    const raw = entry.raw;
    const candidate = {
      rollNumber: pickCsvField(raw, ['rollNumber', 'roll_number', 'rollNo', 'roll']),
      name: pickCsvField(raw, ['name', 'studentName', 'student_name']),
      level: pickCsvField(raw, ['level', 'degreeLevel', 'degree_level']),
      course: pickCsvField(raw, ['course', 'department', 'program']),
      hostelType: pickCsvField(raw, ['hostelType', 'hostel_type', 'type']),
      blockName: pickCsvField(raw, ['blockName', 'block', 'block_name', 'hostelBlock']),
      roomNumber: pickCsvField(raw, ['roomNumber', 'room_number', 'room', 'roomNo']),
      roomType: pickCsvField(raw, ['roomType', 'room_type']) || 'standard',
      academicYear:
        pickCsvField(raw, ['academicYear', 'academic_year', 'year']) ||
        academicYearFallback ||
        env.CURRENT_ACADEMIC_YEAR,
    };

    const parsed = csvRowSchema.safeParse(candidate);
    if (!parsed.success) {
      errors.push({
        row: entry.rowNumber,
        rollNumber: String(candidate.rollNumber || '').toUpperCase(),
        message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
      continue;
    }

    const rowData = parsed.data;
    const dupKey = `${rowData.rollNumber}::${rowData.academicYear}`;
    if (seenKeys.has(dupKey)) {
      errors.push({
        row: entry.rowNumber,
        rollNumber: rowData.rollNumber,
        message: `Duplicate row in CSV for rollNumber ${rowData.rollNumber} and academicYear ${rowData.academicYear}`,
      });
      continue;
    }
    seenKeys.add(dupKey);

    const block = blockByLowerName.get(rowData.blockName.trim().toLowerCase());
    if (!block) {
      errors.push({
        row: entry.rowNumber,
        rollNumber: rowData.rollNumber,
        message: `Unknown or inactive hostel block "${rowData.blockName}"`,
      });
      continue;
    }

    if (block.hostelType !== rowData.hostelType) {
      errors.push({
        row: entry.rowNumber,
        rollNumber: rowData.rollNumber,
        message: `Block "${block.name}" is a ${block.hostelType} hostel, cannot assign ${rowData.hostelType} allocation`,
      });
      continue;
    }

    validRows.push({
      rowNumber: entry.rowNumber,
      ...rowData,
      blockId: block._id,
      blockName: block.name,
    });
  }

  // Determine how many valid rows already exist in DB
  let toCreate = 0;
  let toUpdate = 0;
  if (validRows.length > 0) {
    const existingList = await HostelAllocation.find({
      $or: validRows.map((r) => ({
        rollNumber: r.rollNumber,
        academicYear: r.academicYear,
      })),
    })
      .select('rollNumber academicYear')
      .lean();
    const existingSet = new Set(existingList.map((e) => `${e.rollNumber}::${e.academicYear}`));
    for (const r of validRows) {
      if (existingSet.has(`${r.rollNumber}::${r.academicYear}`)) {
        toUpdate += 1;
      } else {
        toCreate += 1;
      }
    }
  }

  return {
    summary: {
      totalRows: rows.length,
      validCount: validRows.length,
      errorCount: errors.length,
      toCreate,
      toUpdate,
    },
    validRows,
    errors,
  };
}

async function previewAllocationCsv({ csvText, academicYear }) {
  return analyzeAllocationCsv({ csvText, academicYearFallback: academicYear });
}

async function confirmAllocationCsv({ csvText, academicYear, fileName, actorId, actorRole, ip }) {
  const analysis = await analyzeAllocationCsv({ csvText, academicYearFallback: academicYear });
  if (analysis.errors.length > 0) {
    throw new ApiError(
      400,
      `CSV contains ${analysis.errors.length} validation error(s). Please fix them before confirming import.`,
      null,
      { errors: analysis.errors, summary: analysis.summary }
    );
  }

  const blocks = await HostelBlock.find({ active: true });
  const blockMap = new Map(blocks.map((b) => [String(b._id), b]));

  let createdCount = 0;
  let updatedCount = 0;
  let linkedUsersCount = 0;
  const effectiveYear = academicYear || analysis.validRows[0]?.academicYear || env.CURRENT_ACADEMIC_YEAR;

  for (const row of analysis.validRows) {
    let allocation = await HostelAllocation.findOne({
      rollNumber: row.rollNumber,
      academicYear: row.academicYear,
    });

    const isUpdate = Boolean(allocation);
    if (!allocation) {
      allocation = await HostelAllocation.create({
        rollNumber: row.rollNumber,
        name: row.name,
        level: row.level,
        course: row.course,
        hostelType: row.hostelType,
        blockId: row.blockId,
        roomNumber: row.roomNumber,
        roomType: row.roomType,
        academicYear: row.academicYear,
        active: true,
        userId: null,
      });
      createdCount += 1;
    } else {
      allocation.name = row.name;
      allocation.level = row.level;
      allocation.course = row.course;
      allocation.hostelType = row.hostelType;
      allocation.blockId = row.blockId;
      allocation.roomNumber = row.roomNumber;
      allocation.roomType = row.roomType;
      allocation.active = true;
      await allocation.save();
      updatedCount += 1;
    }

    const block = blockMap.get(String(allocation.blockId));

    // Sync already-linked user or auto-link a verified pending student matching rollNumber for current year
    if (allocation.userId) {
      const linkedUser = await User.findById(allocation.userId);
      if (linkedUser && block) {
        await syncUserWithAllocation(linkedUser, allocation, block);
      }
    } else if (allocation.academicYear === env.CURRENT_ACADEMIC_YEAR) {
      const matchingStudent = await User.findOne({
        rollNumber: allocation.rollNumber,
        role: 'student',
        emailVerified: true,
        isActive: true,
      });
      if (matchingStudent && !matchingStudent.allocationId) {
        allocation.userId = matchingStudent._id;
        await allocation.save();
        if (block) {
          await syncUserWithAllocation(matchingStudent, allocation, block);
        }
        linkedUsersCount += 1;
      }
    }

    if (isUpdate && allocation.userId && block) {
      // ensure User reflects latest allocation data
      const linkedUser = await User.findById(allocation.userId);
      if (linkedUser) {
        await syncUserWithAllocation(linkedUser, allocation, block);
      }
    }
  }

  const importRecord = await AllocationImport.create({
    academicYear: effectiveYear,
    fileName: fileName || 'allocations.csv',
    importedBy: actorId,
    totalRows: analysis.summary.totalRows,
    createdCount,
    updatedCount,
    linkedUsersCount,
    errorCount: 0,
    rowErrors: [],
  });

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'HOSTEL_ALLOCATIONS_IMPORTED',
    targetModel: 'AllocationImport',
    targetId: importRecord._id,
    before: null,
    after: {
      academicYear: effectiveYear,
      totalRows: analysis.summary.totalRows,
      createdCount,
      updatedCount,
      linkedUsersCount,
    },
    ip,
  });

  return {
    importRecord,
    summary: {
      totalRows: analysis.summary.totalRows,
      createdCount,
      updatedCount,
      linkedUsersCount,
    },
  };
}

async function listImportHistory({ query = {} }) {
  const { page, limit, skip } = parsePagination(query, { defaultLimit: 15 });
  const [imports, total] = await Promise.all([
    AllocationImport.find({})
      .populate('importedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    AllocationImport.countDocuments({}),
  ]);
  return {
    imports,
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function manualLinkAllocation({ allocationId, userId, email, actorId, actorRole, ip }) {
  const allocation = await HostelAllocation.findById(allocationId).populate('blockId');
  if (!allocation) {
    throw new ApiError(404, 'Hostel allocation not found');
  }
  if (!allocation.active) {
    throw new ApiError(400, 'Cannot link an inactive hostel allocation');
  }
  if (!allocation.blockId || allocation.blockId.active === false) {
    throw new ApiError(400, 'Allocation references an inactive or missing hostel block');
  }

  let student = null;
  if (userId) {
    student = await User.findById(userId);
  } else if (email) {
    student = await User.findOne({ email: email.trim().toLowerCase() });
  }
  if (!student) {
    throw new ApiError(404, 'Student account not found');
  }
  if (student.role !== 'student') {
    throw new ApiError(400, 'Only student accounts can be linked to hostel allocations');
  }

  if (allocation.userId && String(allocation.userId) !== String(student._id)) {
    throw new ApiError(409, 'This allocation is already linked to another user. Unlink first.');
  }
  if (student.allocationId && String(student.allocationId) !== String(allocation._id)) {
    throw new ApiError(409, 'This student is already linked to another allocation. Unlink first.');
  }

  const before = {
    allocationUserId: allocation.userId,
    studentAllocationId: student.allocationId,
    studentAllocationStatus: student.allocationStatus,
  };

  allocation.userId = student._id;
  await allocation.save();
  await syncUserWithAllocation(student, allocation, allocation.blockId);

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'HOSTEL_ALLOCATION_LINKED',
    targetModel: 'HostelAllocation',
    targetId: allocation._id,
    before,
    after: {
      allocationUserId: allocation.userId,
      studentId: student._id,
      rollNumber: allocation.rollNumber,
    },
    ip,
  });

  return HostelAllocation.findById(allocation._id)
    .populate('blockId', 'name hostelType active')
    .populate('userId', 'name email rollNumber allocationStatus isActive');
}

async function unlinkAllocation({ allocationId, actorId, actorRole, ip }) {
  const allocation = await HostelAllocation.findById(allocationId);
  if (!allocation) {
    throw new ApiError(404, 'Hostel allocation not found');
  }

  const before = { userId: allocation.userId };
  if (allocation.userId) {
    const linkedStudent = await User.findById(allocation.userId);
    if (linkedStudent) {
      await resetUserAllocation(linkedStudent);
    }
  }

  allocation.userId = null;
  await allocation.save();

  await recordAuditLog({
    actorId,
    actorRole,
    action: 'HOSTEL_ALLOCATION_UNLINKED',
    targetModel: 'HostelAllocation',
    targetId: allocation._id,
    before,
    after: { userId: null },
    ip,
  });

  return HostelAllocation.findById(allocation._id).populate('blockId', 'name hostelType active');
}

async function setAllocationActive({ allocationId, active, actorId, actorRole, ip }) {
  const allocation = await HostelAllocation.findById(allocationId).populate('blockId');
  if (!allocation) {
    throw new ApiError(404, 'Hostel allocation not found');
  }

  const before = { active: allocation.active, userId: allocation.userId };
  allocation.active = Boolean(active);

  if (!allocation.active && allocation.userId) {
    const linkedStudent = await User.findById(allocation.userId);
    if (linkedStudent) {
      await resetUserAllocation(linkedStudent);
    }
  } else if (allocation.active && allocation.userId && allocation.blockId) {
    const linkedStudent = await User.findById(allocation.userId);
    if (linkedStudent) {
      await syncUserWithAllocation(linkedStudent, allocation, allocation.blockId);
    }
  }

  await allocation.save();

  await recordAuditLog({
    actorId,
    actorRole,
    action: allocation.active ? 'HOSTEL_ALLOCATION_ACTIVATED' : 'HOSTEL_ALLOCATION_DEACTIVATED',
    targetModel: 'HostelAllocation',
    targetId: allocation._id,
    before,
    after: { active: allocation.active },
    ip,
  });

  return HostelAllocation.findById(allocation._id)
    .populate('blockId', 'name hostelType active')
    .populate('userId', 'name email rollNumber allocationStatus isActive');
}

module.exports = {
  linkAllocationOnVerify,
  listBlocks,
  createBlock,
  updateBlock,
  deleteBlock,
  listWardenAssignments,
  createWardenAssignment,
  updateWardenAssignment,
  deleteWardenAssignment,
  setWardenLeave,
  getAllHostelSettings,
  upsertHostelSettings,
  listAllocations,
  previewAllocationCsv,
  confirmAllocationCsv,
  listImportHistory,
  manualLinkAllocation,
  unlinkAllocation,
  setAllocationActive,
};
