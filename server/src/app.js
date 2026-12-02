const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const mongoSanitize = require('express-mongo-sanitize');

const { env } = require('./config/env');
const { getDbState } = require('./config/db');
const { sendResponse } = require('./utils/response');
const ApiError = require('./utils/ApiError');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const managementContactRoutes = require('./routes/managementContactRoutes');
const maintenanceWorkerRoutes = require('./routes/maintenanceWorkerRoutes');
const complaintRoutes = require('./routes/complaintRoutes');
const fileRoutes = require('./routes/fileRoutes');
const foodPostRoutes = require('./routes/foodPostRoutes');
const foodClaimRoutes = require('./routes/foodClaimRoutes');
const eventVendorRoutes = require('./routes/eventVendorRoutes');
const freelancerRoutes = require('./routes/freelancerRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const hostelRoutes = require('./routes/hostelRoutes');
const outPassRoutes = require('./routes/outPassRoutes');
const gateRoutes = require('./routes/gateRoutes');
const noticeRoutes = require('./routes/noticeRoutes');
const messRoutes = require('./routes/messRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const feeRoutes = require('./routes/feeRoutes');

const app = express();

// Configurable proxy trust so req.ip and rate limiters honor X-Forwarded-For when enabled
app.set('trust proxy', env.TRUST_PROXY);

app.use(helmet());

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser clients (mobile apps, curl, Supertest) with no Origin header
      if (!origin || env.CORS_ORIGINS.includes(origin)) {
        return callback(null, true);
      }
      return callback(new ApiError(403, 'Origin not allowed by CORS'));
    },
    credentials: true,
  })
);

if (env.NODE_ENV !== 'test') {
  app.use(
    morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev', {
      skip: (_req, res) => env.NODE_ENV === 'development' && res.statusCode < 500,
    })
  );
}

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());
app.use(mongoSanitize());

// Public health endpoint (no auth required)
app.get('/api/health', (_req, res) => {
  const dbState = getDbState();
  const isHealthy = dbState === 'connected';
  return sendResponse(res, {
    statusCode: isHealthy ? 200 : 503,
    success: isHealthy,
    data: {
      status: isHealthy ? 'ok' : 'degraded',
      dbState,
      timestamp: new Date().toISOString(),
    },
    message: isHealthy ? 'Service healthy' : 'Database not connected',
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/management-contacts', managementContactRoutes);
app.use('/api/maintenance-workers', maintenanceWorkerRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/food-posts', foodPostRoutes);
app.use('/api/food-claims', foodClaimRoutes);
app.use('/api/event-vendors', eventVendorRoutes);
app.use('/api/freelancers', freelancerRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/hostel', hostelRoutes);
app.use('/api/outpasses', outPassRoutes);
app.use('/api/gate', gateRoutes);
app.use('/api/notices', noticeRoutes);
app.use('/api/mess', messRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/fees', feeRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
