const mongoose = require('mongoose');
const { env } = require('../src/config/env');
const { connectDB } = require('../src/config/db');
const { User } = require('../src/models/User');
const { HostelBlock } = require('../src/models/HostelBlock');
const { HostelAllocation } = require('../src/models/HostelAllocation');
const { WardenAssignment } = require('../src/models/WardenAssignment');
const { recordAuditLog } = require('../src/utils/audit');

/**
 * Idempotently maps legacy user.hostelBlock and user.hostelBlocks to H1 models
 * ONLY where matching HostelBlock records exist. Never deletes legacy fields.
 */
async function migrateHostelScope() {
  const blocks = await HostelBlock.find({ active: true }).lean();
  const blockByLowerName = new Map(
    blocks.map((b) => [b.name.trim().toLowerCase(), b])
  );

  const summary = {
    studentsMapped: 0,
    allocationsLinked: 0,
    wardensMapped: 0,
    assignmentsCreated: 0,
    assignmentsUpdated: 0,
    skippedNoMatch: 0,
  };

  if (blocks.length === 0) {
    return summary;
  }

  // 1. Map legacy students with hostelBlock where matching HostelBlock exists
  const students = await User.find({
    role: 'student',
    hostelBlock: { $ne: '' },
  });

  for (const student of students) {
    const legacyBlockName = (student.hostelBlock || '').trim();
    const matchedBlock = blockByLowerName.get(legacyBlockName.toLowerCase());
    if (!matchedBlock) {
      summary.skippedNoMatch += 1;
      continue;
    }

    let changed = false;
    if (!student.blockId || String(student.blockId) !== String(matchedBlock._id)) {
      student.blockId = matchedBlock._id;
      changed = true;
    }
    if (!student.hostelType) {
      student.hostelType = matchedBlock.hostelType;
      changed = true;
    }

    // Link existing matching HostelAllocation if rollNumber matches
    if (!student.allocationId && student.rollNumber) {
      const allocation = await HostelAllocation.findOne({
        rollNumber: student.rollNumber.toUpperCase(),
        academicYear: env.CURRENT_ACADEMIC_YEAR,
        active: true,
      });
      if (allocation && (!allocation.userId || String(allocation.userId) === String(student._id))) {
        allocation.userId = student._id;
        await allocation.save();
        student.allocationId = allocation._id;
        student.allocationStatus = 'linked';
        student.level = allocation.level;
        student.roomNumber = allocation.roomNumber;
        student.roomType = allocation.roomType || 'standard';
        summary.allocationsLinked += 1;
        changed = true;
      }
    }

    if (changed) {
      await student.save();
      summary.studentsMapped += 1;
    }
  }

  // 2. Map legacy wardens with hostelBlocks[] where matching HostelBlock records exist
  const wardens = await User.find({
    role: 'warden',
    hostelBlocks: { $exists: true, $not: { $size: 0 } },
  });

  for (const warden of wardens) {
    const matchedByType = { boys: [], girls: [] };
    for (const rawName of warden.hostelBlocks || []) {
      const block = blockByLowerName.get(String(rawName || '').trim().toLowerCase());
      if (block) {
        matchedByType[block.hostelType].push(block._id);
      } else {
        summary.skippedNoMatch += 1;
      }
    }

    let wardenChanged = false;
    for (const hostelType of ['boys', 'girls']) {
      const blockIds = matchedByType[hostelType];
      if (blockIds.length === 0) continue;

      const existingAssignments = await WardenAssignment.find({ wardenId: warden._id }).populate(
        'blockIds',
        'hostelType'
      );

      // Find an assignment belonging to this hostelType
      const matchingAssignment = existingAssignments.find((a) =>
        (a.blockIds || []).some((b) => b && b.hostelType === hostelType)
      );

      if (!matchingAssignment) {
        await WardenAssignment.create({
          wardenId: warden._id,
          blockIds: Array.from(new Set(blockIds.map(String))),
          levels: ['UG', 'PG'],
          role: 'primary',
        });
        summary.assignmentsCreated += 1;
        wardenChanged = true;
      } else {
        const currentIds = new Set(
          (matchingAssignment.blockIds || []).map((b) => String(b._id || b))
        );
        let added = false;
        for (const bid of blockIds) {
          if (!currentIds.has(String(bid))) {
            currentIds.add(String(bid));
            added = true;
          }
        }
        if (added) {
          matchingAssignment.blockIds = Array.from(currentIds);
          await matchingAssignment.save();
          summary.assignmentsUpdated += 1;
          wardenChanged = true;
        }
      }
    }

    if (wardenChanged) {
      summary.wardensMapped += 1;
    }
  }

  const totalChanged =
    summary.studentsMapped +
    summary.allocationsLinked +
    summary.assignmentsCreated +
    summary.assignmentsUpdated;

  if (totalChanged > 0) {
    await recordAuditLog({
      actorId: null,
      actorRole: 'system',
      action: 'HOSTEL_SCOPE_MIGRATED',
      targetModel: 'WardenAssignment',
      targetId: null,
      before: null,
      after: summary,
      ip: 'cli',
    });
  }

  return summary;
}

if (require.main === module) {
  (async () => {
    await connectDB();
    const summary = await migrateHostelScope();
    // eslint-disable-next-line no-console
    console.log('Hostel scope migration complete:', JSON.stringify(summary, null, 2));
    await mongoose.disconnect();
  })().catch(async (err) => {
    // eslint-disable-next-line no-console
    console.error('Hostel scope migration failed:', err.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
}

module.exports = {
  migrateHostelScope,
};
