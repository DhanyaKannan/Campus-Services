const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

async function ensureUploadsDir() {
  await fsp.mkdir(UPLOADS_DIR, { recursive: true });
}

function resolveSafePath(storageKey) {
  const safeName = path.basename(String(storageKey));
  return path.join(UPLOADS_DIR, safeName);
}

async function saveBuffer({ fileName, buffer }) {
  await ensureUploadsDir();
  const safeName = path.basename(fileName);
  const fullPath = path.join(UPLOADS_DIR, safeName);
  await fsp.writeFile(fullPath, buffer);
  return safeName;
}

function getReadStream(storageKey) {
  const fullPath = resolveSafePath(storageKey);
  if (!fs.existsSync(fullPath)) {
    return null;
  }
  return fs.createReadStream(fullPath);
}

async function deleteFile(storageKey) {
  const fullPath = resolveSafePath(storageKey);
  await fsp.unlink(fullPath).catch(() => {});
}

module.exports = {
  driverName: 'local',
  saveBuffer,
  getReadStream,
  deleteFile,
};
