const app = require('./app');
const { env } = require('./config/env');
const { connectDB } = require('./config/db');
const { startComplaintEscalationCron } = require('./services/complaintEscalationCron');
const { startFoodRescueCron } = require('./services/foodRescueCron');
const { startMessReminderCron } = require('./services/messReminderCron');
const { startAttendanceCron } = require('./services/attendanceCron');

async function start() {
  await connectDB();
  // eslint-disable-next-line no-console
  console.log('MongoDB connected successfully');
  if (env.NODE_ENV !== 'test') {
    startComplaintEscalationCron();
    startFoodRescueCron();
    startMessReminderCron();
    startAttendanceCron();
  }
  app.listen(env.PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`Campus Services API running on port ${env.PORT} (${env.NODE_ENV})`);
  });
}

start().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Failed to start server:', err);
  process.exit(1);
});
