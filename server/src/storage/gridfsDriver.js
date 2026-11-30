const { Readable } = require('stream');
const mongoose = require('mongoose');

function getBucket() {
  if (!mongoose.connection || !mongoose.connection.db) {
    throw new Error('MongoDB connection is not ready for GridFS');
  }
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: 'uploads',
  });
}

async function saveBuffer({ fileName, buffer, contentType = 'image/jpeg' }) {
  const bucket = getBucket();

  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(fileName, {
      contentType,
    });

    uploadStream.on('error', reject);
    uploadStream.on('finish', () => {
      resolve(uploadStream.id.toString());
    });

    Readable.from(buffer).pipe(uploadStream);
  });
}

function getReadStream(storageKey) {
  const bucket = getBucket();
  const objectId = new mongoose.Types.ObjectId(storageKey);
  return bucket.openDownloadStream(objectId);
}

async function deleteFile(storageKey) {
  const bucket = getBucket();
  const objectId = new mongoose.Types.ObjectId(storageKey);
  await bucket.delete(objectId).catch(() => {});
}

module.exports = {
  driverName: 'gridfs',
  saveBuffer,
  getReadStream,
  deleteFile,
};
