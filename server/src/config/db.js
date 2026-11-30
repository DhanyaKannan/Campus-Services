const mongoose = require('mongoose');
const { env } = require('./env');

/**
 * Connects Mongoose to MongoDB Atlas / local replica set.
 * Safe to call multiple times; reuses an existing active connection.
 */
async function connectDB(uri = env.MONGODB_URI) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  return mongoose.connection;
}

/**
 * Returns human-readable Mongoose connection state for /api/health.
 */
function getDbState() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return states[mongoose.connection.readyState] || 'unknown';
}

module.exports = {
  connectDB,
  getDbState,
};
