const cron = require('node-cron');
const { Complaint, UNRESOLVED_STATUSES } = require('../models/Complaint');
const { User } = require('../models/User');
const { OVERDUE_HOURS, STALE_DAYS, AUTO_CLOSE_DAYS } = require('./complaintService');
const { resolveEscalationTarget, findFallbackAdminId } = require('./hostelScopeService');
const { createNotification } = require('./notificationService');

let scheduledTask = null;

/**
 * Idempotent complaint lifecycle cleanup:
 * 1. Missed acknowledgment SLA -> escalate to backup warden (level 1), else admin (level 2), with notifications.
 * 2. Missed resolution SLA -> escalate to admin / maintenance office (level 2), with notifications.
 * 3. Legacy >72h unresolved -> stamp escalatedAt.
 * 4. Open >7 days -> mark stale for admin.
 * 5. Resolved >3 days without student response -> auto-close with statusHistory note.
 */
async function escalateOverdueComplaints(now = new Date()) {
  let escalatedCount = 0;

  // 1. Missed acknowledgment SLA (level 0 -> level 1 backup or level 2 admin)
  const missedAckList = await Complaint.find({
    status: { $in: UNRESOLVED_STATUSES },
    acknowledgedAt: null,
    ackDueAt: { $ne: null, $lte: now },
    escalationLevel: 0,
  }).lean();

  for (const item of missedAckList) {
    const target = await resolveEscalationTarget({
      blockId: item.blockId,
      level: item.level,
      targetEscalationLevel: 1,
      now,
    });

    const note =
      target.escalationLevel === 1
        ? 'Escalated to backup warden due to missed acknowledgment SLA'
        : 'Escalated to maintenance office due to missed acknowledgment SLA';

    const updated = await Complaint.findOneAndUpdate(
      {
        _id: item._id,
        status: { $in: UNRESOLVED_STATUSES },
        acknowledgedAt: null,
        escalationLevel: 0,
      },
      {
        $set: {
          escalationLevel: target.escalationLevel,
          currentOwnerId: target.ownerId,
          escalatedAt: item.escalatedAt || now,
        },
        $push: {
          statusHistory: {
            status: item.status,
            updatedBy: target.ownerId || item.studentId,
            note,
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (updated) {
      escalatedCount += 1;
      if (target.ownerId) {
        await createNotification({
          userId: target.ownerId,
          type: 'complaint',
          title: 'Escalated complaint assigned',
          body: `Complaint "${item.title}" (${item.hostelBlock}) escalated to you after missed acknowledgment SLA.`,
          refType: 'complaint',
          refId: item._id,
        });
      }
      await createNotification({
        userId: item.studentId,
        type: 'complaint',
        title: 'Complaint escalated',
        body: `Your complaint "${item.title}" was escalated because acknowledgment SLA passed.`,
        refType: 'complaint',
        refId: item._id,
      });
    }
  }

  // 2. Missed resolution SLA (level < 2 -> level 2 admin / maintenance office)
  const missedResolveList = await Complaint.find({
    status: { $in: UNRESOLVED_STATUSES },
    resolveDueAt: { $ne: null, $lte: now },
    escalationLevel: { $lt: 2 },
  }).lean();

  for (const item of missedResolveList) {
    const target = await resolveEscalationTarget({
      blockId: item.blockId,
      level: item.level,
      targetEscalationLevel: 2,
      now,
    });

    const updated = await Complaint.findOneAndUpdate(
      {
        _id: item._id,
        status: { $in: UNRESOLVED_STATUSES },
        escalationLevel: { $lt: 2 },
      },
      {
        $set: {
          escalationLevel: 2,
          currentOwnerId: target.ownerId,
          escalatedAt: item.escalatedAt || now,
        },
        $push: {
          statusHistory: {
            status: item.status,
            updatedBy: target.ownerId || item.studentId,
            note: 'Escalated to maintenance office (admin) due to missed resolution SLA',
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (updated) {
      escalatedCount += 1;
      if (target.ownerId) {
        await createNotification({
          userId: target.ownerId,
          type: 'complaint',
          title: 'Complaint escalated to maintenance office',
          body: `Complaint "${item.title}" (${item.hostelBlock}) missed its resolution SLA and escalated to admin.`,
          refType: 'complaint',
          refId: item._id,
        });
      }
      await createNotification({
        userId: item.studentId,
        type: 'complaint',
        title: 'Complaint escalated to admin',
        body: `Your complaint "${item.title}" was escalated to the maintenance office after missing resolution SLA.`,
        refType: 'complaint',
        refId: item._id,
      });
    }
  }

  // 3. Legacy >72h fallback cleanup (preserves Phase 2 overdue escalation behavior)
  const cutoff72h = new Date(now.getTime() - OVERDUE_HOURS * 60 * 60 * 1000);
  const legacyOverdue = await Complaint.find({
    status: { $in: UNRESOLVED_STATUSES },
    createdAt: { $lte: cutoff72h },
    escalatedAt: null,
  }).lean();

  if (legacyOverdue.length > 0) {
    const adminId = await findFallbackAdminId();
    for (const item of legacyOverdue) {
      const updated = await Complaint.findOneAndUpdate(
        {
          _id: item._id,
          status: { $in: UNRESOLVED_STATUSES },
          escalatedAt: null,
        },
        {
          $set: {
            escalatedAt: now,
            escalationLevel: Math.max(item.escalationLevel || 0, 2),
            currentOwnerId: adminId || item.currentOwnerId || null,
          },
        },
        { new: true }
      );
      if (updated) {
        escalatedCount += 1;
      }
    }
  }

  // 4. Stale (> 7 days open) flagging for admin
  const staleCutoff = new Date(now.getTime() - STALE_DAYS * 24 * 60 * 60 * 1000);
  const staleCandidates = await Complaint.find({
    status: { $in: UNRESOLVED_STATUSES },
    createdAt: { $lte: staleCutoff },
    isStale: false,
  }).lean();

  if (staleCandidates.length > 0) {
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
    for (const item of staleCandidates) {
      const updated = await Complaint.findOneAndUpdate(
        {
          _id: item._id,
          status: { $in: UNRESOLVED_STATUSES },
          isStale: false,
        },
        {
          $set: { isStale: true, staleAt: now },
        },
        { new: true }
      );
      if (updated) {
        for (const admin of admins) {
          await createNotification({
            userId: admin._id,
            type: 'complaint',
            title: 'Stale hostel complaint (>7 days)',
            body: `Complaint "${item.title}" (${item.hostelBlock}) has remained open for over 7 days.`,
            refType: 'complaint',
            refId: item._id,
          });
        }
      }
    }
  }

  // 5. Auto-close resolved complaints after 3 days without student response
  const autoCloseCutoff = new Date(now.getTime() - AUTO_CLOSE_DAYS * 24 * 60 * 60 * 1000);
  const resolvedToAutoClose = await Complaint.find({
    status: 'resolved',
    resolvedAt: { $ne: null, $lte: autoCloseCutoff },
  }).lean();

  for (const item of resolvedToAutoClose) {
    const updated = await Complaint.findOneAndUpdate(
      { _id: item._id, status: 'resolved' },
      {
        $set: { status: 'closed' },
        $push: {
          statusHistory: {
            status: 'closed',
            updatedBy: item.currentOwnerId || item.studentId,
            note: 'Auto-closed after 3 days without student confirmation',
            timestamp: now,
          },
        },
      },
      { new: true }
    );

    if (updated) {
      await createNotification({
        userId: item.studentId,
        type: 'complaint',
        title: 'Complaint auto-closed',
        body: `Your resolved complaint "${item.title}" was automatically closed after 3 days without response.`,
        refType: 'complaint',
        refId: item._id,
      });
    }
  }

  return escalatedCount;
}

function startComplaintEscalationCron() {
  if (scheduledTask) return scheduledTask;
  scheduledTask = cron.schedule('*/15 * * * *', () => {
    escalateOverdueComplaints().catch((err) => {
      // eslint-disable-next-line no-console
      console.error('Complaint escalation cron failed:', err.message);
    });
  });
  return scheduledTask;
}

module.exports = {
  escalateOverdueComplaints,
  startComplaintEscalationCron,
};
