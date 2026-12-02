const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { env } = require('../config/env');
const ApiError = require('../utils/ApiError');
const { User } = require('../models/User');
const FileRecord = require('../models/FileRecord');
const RefreshToken = require('../models/RefreshToken');
const LoginAttempt = require('../models/LoginAttempt');
const { sanitizeAndEncodeImage } = require('../middleware/upload');
const { getStorageDriver } = require('../storage');
const {
  hashToken,
  signAccessToken,
  generateRefreshToken,
  generateVerificationToken,
  generatePasswordResetToken,
} = require('../utils/tokens');
const { sendVerificationEmail, sendPasswordResetEmail } = require('../utils/mailer');
const { linkAllocationOnVerify } = require('./hostelService');

const BCRYPT_ROUNDS = 12;
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

function isAllowedEmailDomain(email) {
  const domain = email.split('@')[1]?.toLowerCase();
  if (!domain) return false;
  return env.ALLOWED_EMAIL_DOMAINS.includes(domain);
}

async function issueTokenPair({ user, ip, userAgent, familyId = null }) {
  const accessToken = signAccessToken(user);
  const { rawToken, tokenHash, expiresAt } = generateRefreshToken();
  const tokenFamilyId = familyId || crypto.randomUUID();

  await RefreshToken.create({
    userId: user._id,
    tokenHash,
    familyId: tokenFamilyId,
    expiresAt,
    createdByIp: ip,
    userAgent: userAgent || '',
  });

  return { accessToken, refreshToken: rawToken };
}

async function registerStudent({ name, email, password, rollNumber, phone }) {
  if (!isAllowedEmailDomain(email)) {
    throw new ApiError(403, 'Invalid or unauthorized email address');
  }

  const existing = await User.findOne({ email });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const normalizedRoll = rollNumber ? rollNumber.trim().toUpperCase() : '';
  if (normalizedRoll) {
    const existingRoll = await User.findOne({ rollNumber: normalizedRoll });
    if (existingRoll) {
      throw new ApiError(409, 'An account with this roll number already exists');
    }
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const { rawToken, tokenHash, expiresAt } = generateVerificationToken();

  const user = await User.create({
    name,
    email,
    passwordHash,
    role: 'student',
    rollNumber: normalizedRoll,
    allocationStatus: 'pending',
    hostelBlock: '',
    phone: phone || '',
    isActive: true,
    emailVerified: false,
    verificationTokenHash: tokenHash,
    verificationExpiresAt: expiresAt,
  });

  await sendVerificationEmail({
    to: user.email,
    name: user.name,
    token: rawToken,
  });

  return {
    user: user.toJSON(),
    verificationRequired: true,
  };
}

async function verifyEmailToken(rawToken) {
  const tokenHash = hashToken(rawToken);
  const user = await User.findOne({
    verificationTokenHash: tokenHash,
    verificationExpiresAt: { $gt: new Date() },
  }).select('+verificationTokenHash +verificationExpiresAt');

  if (!user) {
    throw new ApiError(400, 'Invalid or expired verification token');
  }

  user.emailVerified = true;
  user.verificationTokenHash = null;
  user.verificationExpiresAt = null;
  await user.save();

  await linkAllocationOnVerify(user);

  return user.toJSON();
}

async function resendVerification(email) {
  const user = await User.findOne({ email }).select('+verificationTokenHash +verificationExpiresAt');
  if (!user || user.emailVerified || !user.isActive) {
    return;
  }

  const { rawToken, tokenHash, expiresAt } = generateVerificationToken();
  user.verificationTokenHash = tokenHash;
  user.verificationExpiresAt = expiresAt;
  await user.save();

  await sendVerificationEmail({
    to: user.email,
    name: user.name,
    token: rawToken,
  });
}

async function recordLoginFailure(email, ip) {
  const now = new Date();
  let attempt = await LoginAttempt.findOne({ email, ip });

  if (!attempt) {
    attempt = new LoginAttempt({ email, ip, failures: 0, lockedUntil: null });
  } else if (attempt.lockedUntil && attempt.lockedUntil <= now) {
    // Previous lockout expired; start a fresh failure counter
    attempt.failures = 0;
    attempt.lockedUntil = null;
  }

  attempt.failures += 1;
  attempt.lastFailureAt = now;

  if (attempt.failures >= MAX_LOGIN_FAILURES) {
    attempt.lockedUntil = new Date(now.getTime() + LOCKOUT_MS);
  }

  await attempt.save();
  return attempt;
}

async function loginUser({ email, password, ip, userAgent }) {
  const now = new Date();
  const attempt = await LoginAttempt.findOne({ email, ip });

  if (attempt && attempt.lockedUntil && attempt.lockedUntil > now) {
    const minutesLeft = Math.ceil((attempt.lockedUntil.getTime() - now.getTime()) / 60000);
    throw new ApiError(
      423,
      `Too many failed login attempts from this location. Try again in ${minutesLeft} minute(s) or contact an admin.`
    );
  }

  const user = await User.findOne({ email }).select('+passwordHash');
  const passwordValid = user ? await bcrypt.compare(password, user.passwordHash) : false;

  if (!user || !passwordValid) {
    await recordLoginFailure(email, ip);
    throw new ApiError(401, 'Invalid email or password');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'Your account has been deactivated');
  }

  if (!user.emailVerified) {
    throw new ApiError(403, 'Please verify your email address before logging in');
  }

  if (attempt) {
    await LoginAttempt.deleteOne({ _id: attempt._id });
  }

  const tokens = await issueTokenPair({ user, ip, userAgent });
  return {
    user: user.toJSON(),
    ...tokens,
  };
}

async function refreshSession({ rawRefreshToken, ip, userAgent }) {
  if (!rawRefreshToken) {
    throw new ApiError(401, 'Refresh token is required');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const existing = await RefreshToken.findOne({ tokenHash });

  if (!existing) {
    throw new ApiError(401, 'Invalid refresh token');
  }

  // If a previously rotated/revoked token is replayed, revoke the entire token family
  if (existing.revokedAt) {
    await RefreshToken.updateMany(
      { familyId: existing.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new ApiError(401, 'Refresh token reuse detected. Please log in again.');
  }

  if (existing.expiresAt <= new Date()) {
    throw new ApiError(401, 'Refresh token has expired');
  }

  const user = await User.findById(existing.userId);
  if (!user || !user.isActive || !user.emailVerified) {
    throw new ApiError(401, 'User session is no longer valid');
  }

  const { rawToken: newRawToken, tokenHash: newHash, expiresAt } = generateRefreshToken();

  // Atomically mark the old token revoked so concurrent refresh races cannot double-mint
  const updatedOld = await RefreshToken.findOneAndUpdate(
    { _id: existing._id, revokedAt: null },
    { $set: { revokedAt: new Date(), replacedByTokenHash: newHash } },
    { new: true }
  );

  if (!updatedOld) {
    await RefreshToken.updateMany(
      { familyId: existing.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new ApiError(401, 'Refresh token was already used. Please log in again.');
  }

  await RefreshToken.create({
    userId: user._id,
    tokenHash: newHash,
    familyId: existing.familyId,
    expiresAt,
    createdByIp: ip,
    userAgent: userAgent || '',
  });

  const accessToken = signAccessToken(user);
  return {
    user: user.toJSON(),
    accessToken,
    refreshToken: newRawToken,
  };
}

async function logoutSession(rawRefreshToken) {
  if (!rawRefreshToken) return;
  const tokenHash = hashToken(rawRefreshToken);
  await RefreshToken.updateOne(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

async function forgotPassword(email) {
  const user = await User.findOne({ email }).select(
    '+resetPasswordTokenHash +resetPasswordExpiresAt'
  );
  if (!user || !user.isActive || !user.emailVerified) {
    return;
  }

  const { rawToken, tokenHash, expiresAt } = generatePasswordResetToken();
  user.resetPasswordTokenHash = tokenHash;
  user.resetPasswordExpiresAt = expiresAt;
  await user.save();

  await sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    token: rawToken,
  });
}

async function resetPassword({ token, password }) {
  const tokenHash = hashToken(token);
  const user = await User.findOne({
    resetPasswordTokenHash: tokenHash,
    resetPasswordExpiresAt: { $gt: new Date() },
  }).select('+resetPasswordTokenHash +resetPasswordExpiresAt +passwordHash');

  if (!user || !user.isActive) {
    throw new ApiError(400, 'Invalid or expired password reset token');
  }

  user.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  user.resetPasswordTokenHash = null;
  user.resetPasswordExpiresAt = null;
  await user.save();

  // Revoke every active refresh token so stolen or old sessions cannot continue
  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  // Clear any IP+account lockout records for this user
  await LoginAttempt.deleteMany({ email: user.email });
}

async function updateProfile({ userId, name, phone, dietPreference }) {
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }
  user.name = name;
  user.phone = phone || '';
  if (dietPreference !== undefined) {
    user.dietPreference = dietPreference;
  }
  await user.save();
  return user.toJSON();
}

async function changePassword({ userId, currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw new ApiError(401, 'Current password is incorrect');
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await user.save();

  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  await LoginAttempt.deleteMany({ email: user.email });
}

async function logoutAllSessions(userId) {
  await RefreshToken.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

async function uploadProfilePhoto({ userId, file, consent }) {
  if (!consent) {
    throw new ApiError(400, 'Explicit consent is required to upload a gate identification photo');
  }
  if (!file || !file.buffer) {
    throw new ApiError(400, 'Photo file is required');
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const processed = await sanitizeAndEncodeImage(file.buffer);
  const driver = getStorageDriver();
  const storageKey = await driver.saveBuffer({
    fileName: processed.fileName,
    buffer: processed.buffer,
    contentType: processed.mime,
  });

  try {
    await FileRecord.create({
      fileId: processed.fileId,
      driver: driver.driverName,
      storageKey,
      mime: processed.mime,
      size: processed.size,
      module: 'user_profile',
      refId: user._id,
      uploadedBy: user._id,
    });

    if (user.profilePhoto?.fileId) {
      const oldRec = await FileRecord.findOneAndDelete({ fileId: user.profilePhoto.fileId });
      if (oldRec) {
        const oldDriver = getStorageDriver(oldRec.driver);
        await oldDriver.deleteFile(oldRec.storageKey).catch(() => {});
      }
    }

    user.profilePhoto = {
      fileId: processed.fileId,
      mime: processed.mime,
      size: processed.size,
    };
    user.profilePhotoConsent = true;
    user.profilePhotoConsentAt = new Date();
    await user.save();

    return user.toJSON();
  } catch (err) {
    await driver.deleteFile(storageKey).catch(() => {});
    throw err;
  }
}

async function deleteProfilePhoto({ userId }) {
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  if (user.profilePhoto?.fileId) {
    const oldRec = await FileRecord.findOneAndDelete({ fileId: user.profilePhoto.fileId });
    if (oldRec) {
      const oldDriver = getStorageDriver(oldRec.driver);
      await oldDriver.deleteFile(oldRec.storageKey).catch(() => {});
    }
  }

  user.profilePhoto = null;
  user.profilePhotoConsent = false;
  user.profilePhotoConsentAt = null;
  await user.save();
  return user.toJSON();
}

module.exports = {
  registerStudent,
  verifyEmailToken,
  resendVerification,
  loginUser,
  refreshSession,
  logoutSession,
  forgotPassword,
  resetPassword,
  updateProfile,
  changePassword,
  logoutAllSessions,
  uploadProfilePhoto,
  deleteProfilePhoto,
};
