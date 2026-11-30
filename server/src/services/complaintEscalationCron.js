const cron = require('node-cron');
const { Complaint, UNRESOLVED_STATUSES } = require('../models/Complaint');
const { OVERDUE_HOURS } = require('./complaintService');

let scheduledTask = null;

/**
 * Flags unresolved complaints older than 72 hours with escalatedAt as cleanup.
 * Safe and idempotent when executed repeatedly.
 */
async function escalateOverdueComplaints(now = new Date()) {
  const cutoff = new Date(now.getTime() - OVERDUE_HOURS * 60 * 60 * 1000);
  const result = await Complaint.updateMany(
    {
      status: { $in: UNRESOLVED_STATUSES },
      createdAt: { $lte: cutoff },
      escalatedAt: null,
    },
    {
      $set: { escalatedAt: now },
    }
  );
  return result.modifiedCount || 0;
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
