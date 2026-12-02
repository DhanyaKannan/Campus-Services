const cron = require('node-cron');
const { checkTomorrowMenuReminders } = require('./messService');

let scheduledTask = null;

async function runMessReminderJob(now = new Date()) {
  return checkTomorrowMenuReminders({ now });
}

function startMessReminderCron() {
  if (scheduledTask) return scheduledTask;
  scheduledTask = cron.schedule('*/30 * * * *', () => {
    runMessReminderJob().catch((err) => {
      // eslint-disable-next-line no-console
      console.error('Mess reminder cron failed:', err.message);
    });
  });
  return scheduledTask;
}

module.exports = {
  runMessReminderJob,
  startMessReminderCron,
};
