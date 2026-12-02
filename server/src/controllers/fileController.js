const ApiError = require('../utils/ApiError');
const { asyncHandler } = require('../utils/response');
const FileRecord = require('../models/FileRecord');
const { Complaint } = require('../models/Complaint');
const { FoodPost } = require('../models/FoodPost');
const { User } = require('../models/User');
const { getStorageDriver } = require('../storage');
const { canUserAccessComplaint } = require('../services/complaintService');
const { canUserAccessStudentPhoto } = require('../services/hostelScopeService');

const downloadFile = asyncHandler(async (req, res, next) => {
  const { fileId } = req.params;
  const record = await FileRecord.findOne({ fileId });

  if (!record) {
    throw new ApiError(404, 'File not found');
  }

  if (record.module === 'complaint') {
    const complaint = await Complaint.findById(record.refId);
    if (!complaint) {
      throw new ApiError(404, 'Associated complaint not found');
    }
    if (!(await canUserAccessComplaint(req.user, complaint))) {
      throw new ApiError(403, 'You do not have permission to access this file');
    }
  } else if (record.module === 'food_post') {
    if (['security', 'office'].includes(req.user.role)) {
      throw new ApiError(403, 'You do not have permission to access this file');
    }
    const post = await FoodPost.findById(record.refId);
    if (!post) {
      throw new ApiError(404, 'Associated food post not found');
    }
  } else if (record.module === 'user_profile') {
    const targetUser = await User.findById(record.refId);
    if (!targetUser || !targetUser.profilePhoto || targetUser.profilePhoto.fileId !== fileId) {
      throw new ApiError(404, 'Associated profile photo not found');
    }
    if (!(await canUserAccessStudentPhoto(req.user, targetUser))) {
      throw new ApiError(403, 'You do not have permission to access this file');
    }
  } else {
    throw new ApiError(403, 'Unsupported file module');
  }

  const driver = getStorageDriver(record.driver);
  const stream = driver.getReadStream(record.storageKey);
  if (!stream) {
    throw new ApiError(404, 'File content not found');
  }

  res.setHeader('Content-Type', record.mime);
  res.setHeader('Content-Length', record.size);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  stream.on('error', () => {
    if (!res.headersSent) {
      next(new ApiError(404, 'File content not found'));
    } else {
      res.end();
    }
  });

  stream.pipe(res);
});

module.exports = {
  downloadFile,
};
