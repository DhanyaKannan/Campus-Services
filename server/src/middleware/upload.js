const crypto = require('crypto');
const multer = require('multer');
const sharp = require('sharp');
const ApiError = require('../utils/ApiError');

const MAX_FILES = 3;
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: MAX_FILES,
    fileSize: MAX_FILE_SIZE_BYTES,
  },
});

/**
 * Manually inspects leading magic bytes for JPEG, PNG, and WebP without external file-type library.
 */
function detectImageSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: "RIFF" (0..3) + "WEBP" (8..11)
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

/**
 * Validates image magic bytes, decodes with sharp, auto-rotates, resizes to max width 1600,
 * and re-encodes to JPEG quality 82 so EXIF/GPS metadata are completely stripped.
 */
async function sanitizeAndEncodeImage(rawBuffer) {
  const detected = detectImageSignature(rawBuffer);
  if (!detected) {
    throw new ApiError(400, 'Invalid image file. Only JPEG, PNG, and WebP images are allowed.');
  }

  try {
    const outputBuffer = await sharp(rawBuffer)
      .rotate()
      .resize({ width: 1600, withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();

    const fileId = crypto.randomUUID();
    return {
      fileId,
      fileName: `${fileId}.jpg`,
      buffer: outputBuffer,
      mime: 'image/jpeg',
      size: outputBuffer.length,
    };
  } catch {
    throw new ApiError(400, 'Invalid or corrupted image file');
  }
}

const uploadComplaintPhotos = upload.array('photos', MAX_FILES);
const uploadFoodPhoto = upload.single('photo');
const uploadProfilePhoto = upload.single('photo');
const uploadCsvFile = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 1,
    fileSize: 2 * 1024 * 1024,
  },
}).single('file');

module.exports = {
  MAX_FILES,
  MAX_FILE_SIZE_BYTES,
  detectImageSignature,
  sanitizeAndEncodeImage,
  uploadComplaintPhotos,
  uploadFoodPhoto,
  uploadProfilePhoto,
  uploadCsvFile,
};
