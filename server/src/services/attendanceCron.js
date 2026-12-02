const cron = require('node-cron');
const { closeExpiredSessionsCron } = require('./attendanceService');

async function runAttendanceCloseJob(now = new Date()) {
  try {
    return await closeExpiredSessionsCron(now);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[Attendance Cron Error]', err.message);
    return 0;
  }
}

function startAttendanceCron() {
  return cron.schedule('*/5 * * * *', () => {
    runAttendanceCloseJob();
  });
}

module.exports = {
  runAttendanceCloseJob,
  startAttendanceCron,
};
