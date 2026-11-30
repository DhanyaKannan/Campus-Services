const { env } = require('../config/env');
const localDriver = require('./localDriver');
const gridfsDriver = require('./gridfsDriver');

function getStorageDriver(driverName = env.STORAGE_DRIVER) {
  if (driverName === 'gridfs') {
    return gridfsDriver;
  }
  return localDriver;
}

module.exports = {
  getStorageDriver,
  localDriver,
  gridfsDriver,
};
