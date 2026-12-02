const crypto = require('crypto');
const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const { User } = require('../models/User');
const { FoodPost } = require('../models/FoodPost');
const { FoodClaim } = require('../models/FoodClaim');
const FileRecord = require('../models/FileRecord');
const { sanitizeAndEncodeImage } = require('../middleware/upload');
const { getStorageDriver } = require('../storage');
const { recordAuditLog } = require('../utils/audit');
const { parsePagination, buildPaginationMeta } = require('../utils/response');
const { createNotification } = require('./notificationService');

const CLAIM_HOLD_MINUTES = 35;
const MAX_PICKUP_ATTEMPTS = 5;
const STRIKE_WINDOW_DAYS = 30;
const STRIKE_BLOCK_THRESHOLD = 3;
const STRIKE_BLOCK_DAYS = 7;
const PICKUP_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generatePickupCode() {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += PICKUP_CHARS[bytes[i] % PICKUP_CHARS.length];
  }
  return code;
}

function formatISTDate(date) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function serializeFoodPost(doc, now = new Date()) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const isLazilyExpired =
    ['available', 'partially_claimed', 'claimed'].includes(obj.status) &&
    new Date(obj.safeUntil) <= now;
  if (isLazilyExpired) {
    obj.status = 'expired';
  }
  return obj;
}

function serializeFoodClaim(doc, now = new Date()) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  if (obj.status === 'claimed' && new Date(obj.claimExpiresAt) <= now) {
    obj.isExpired = true;
  } else {
    obj.isExpired = obj.status === 'expired_unpicked';
  }
  return obj;
}

/**
 * Adds a no-show strike within a rolling 30-day window and blocks claiming for 7 days at 3 strikes.
 */
async function recordNoShowStrike({ userId, now = new Date(), session = null }) {
  const query = User.findById(userId);
  if (session) query.session(session);
  const user = await query;
  if (!user) return;

  const cutoff = now.getTime() - STRIKE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const recentDates = (user.noShowStrikeDates || []).filter((d) => new Date(d).getTime() >= cutoff);
  recentDates.push(now);

  user.noShowStrikeDates = recentDates;
  user.noShowStrikes = recentDates.length;

  if (recentDates.length >= STRIKE_BLOCK_THRESHOLD) {
    user.claimBlockedUntil = new Date(now.getTime() + STRIKE_BLOCK_DAYS * 24 * 60 * 60 * 1000);
  }

  await user.save(session ? { session } : undefined);
}

/**
 * Atomically returns portions to a FoodPost if it is still safe and active.
 */
async function returnPortionsToPostIfSafe({ foodPostId, portions, now = new Date(), session = null }) {
  return FoodPost.updateOne(
    {
      _id: foodPostId,
      deletedAt: null,
      safeUntil: { $gt: now },
      status: { $in: ['available', 'partially_claimed', 'claimed'] },
    },
    [
      {
        $set: {
          remainingPortions: {
            $min: ['$totalPortions', { $add: ['$remainingPortions', portions] }],
          },
        },
      },
      {
        $set: {
          status: {
            $cond: [
              { $eq: ['$remainingPortions', '$totalPortions'] },
              'available',
              'partially_claimed',
            ],
          },
        },
      },
    ],
    session ? { session } : undefined
  );
}

/**
 * Releases any expired unpicked claims for a specific post inside a transaction before a new claim.
 */
async function releaseExpiredClaimsForPost({ foodPostId, now = new Date(), session }) {
  const expiredCandidates = await FoodClaim.find({
    foodPostId,
    status: 'claimed',
    claimExpiresAt: { $lte: now },
  }).session(session);

  if (expiredCandidates.length === 0) return 0;

  let releasedPortions = 0;
  for (const candidate of expiredCandidates) {
    const updated = await FoodClaim.findOneAndUpdate(
      {
        _id: candidate._id,
        status: 'claimed',
        claimExpiresAt: { $lte: now },
      },
      {
        $set: {
          status: 'expired_unpicked',
          expiredAt: now,
          strikeRecorded: true,
        },
      },
      { new: true, session }
    );

    if (updated) {
      releasedPortions += updated.portions;
      await recordNoShowStrike({ userId: updated.claimedBy, now, session });
    }
  }

  if (releasedPortions > 0) {
    await returnPortionsToPostIfSafe({
      foodPostId,
      portions: releasedPortions,
      now,
      session,
    });
  }

  return releasedPortions;
}

async function createFoodPost({ user, body, file = null }) {
  const postId = new mongoose.Types.ObjectId();
  const driver = getStorageDriver();
  let savedFile = null;

  try {
    if (file) {
      const processed = await sanitizeAndEncodeImage(file.buffer);
      const storageKey = await driver.saveBuffer({
        fileName: processed.fileName,
        buffer: processed.buffer,
        contentType: processed.mime,
      });

      savedFile = {
        fileId: processed.fileId,
        driver: driver.driverName,
        storageKey,
        mime: processed.mime,
        size: processed.size,
      };

      await FileRecord.create({
        ...savedFile,
        module: 'food_post',
        refId: postId,
        uploadedBy: user._id,
      });
    }

    const post = await FoodPost.create({
      _id: postId,
      postedBy: user._id,
      title: body.title,
      source: body.source,
      itemsDescription: body.itemsDescription,
      dietaryType: body.dietaryType,
      totalPortions: body.totalPortions,
      remainingPortions: body.totalPortions,
      unclaimedPortions: 0,
      pickupLocation: body.pickupLocation,
      contactPhone: body.contactPhone,
      photoFileId: savedFile ? savedFile.fileId : null,
      cookedAt: body.cookedAt,
      safeUntil: body.safeUntil,
      status: 'available',
    });

    return serializeFoodPost(post);
  } catch (err) {
    if (savedFile) {
      await driver.deleteFile(savedFile.storageKey);
      await FileRecord.deleteMany({ refId: postId }).catch(() => {});
    }
    throw err;
  }
}

async function listFoodPosts({ user, query }) {
  const now = new Date();
  const { page, limit, skip } = parsePagination(query);

  const filter = {};
  if (query.dietaryType) filter.dietaryType = query.dietaryType;
  if (query.source) filter.source = query.source;

  if (query.mine) {
    filter.postedBy = user._id;
    if (query.status) filter.status = query.status;
  } else if (query.includeExpired && ['warden', 'staff', 'admin'].includes(user.role)) {
    if (query.status) filter.status = query.status;
  } else {
    // Lazy expiry: active feed strictly excludes posts whose safeUntil has passed
    filter.safeUntil = { $gt: now };
    filter.status = query.status
      ? query.status
      : { $in: ['available', 'partially_claimed'] };
  }

  const [rows, total] = await Promise.all([
    FoodPost.find(filter)
      .populate('postedBy', 'name role')
      .sort({ safeUntil: 1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    FoodPost.countDocuments(filter),
  ]);

  return {
    posts: rows.map((p) => serializeFoodPost(p, now)),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function claimFoodPost({ user, postId, portions, acknowledgedDisclaimer }) {
  if (acknowledgedDisclaimer !== true) {
    throw new ApiError(400, 'You must acknowledge the food safety disclaimer before claiming');
  }

  const now = new Date();
  const session = await mongoose.startSession();
  let createdClaim = null;

  try {
    await session.withTransaction(async () => {
      const freshUser = await User.findById(user._id).session(session);
      if (!freshUser) {
        throw new ApiError(404, 'User not found');
      }

      if (freshUser.claimBlockedUntil && freshUser.claimBlockedUntil > now) {
        throw new ApiError(
          403,
          `Your account is temporarily blocked from claiming food until ${formatISTDate(freshUser.claimBlockedUntil)} (IST) due to repeated no-shows.`
        );
      }

      const postCheck = await FoodPost.findById(postId).session(session);
      if (!postCheck) {
        throw new ApiError(404, 'Food post not found');
      }

      if (String(postCheck.postedBy) === String(user._id)) {
        throw new ApiError(403, 'You cannot claim food from your own post');
      }

      // Lazy expiry release inside the same transaction
      await releaseExpiredClaimsForPost({ foodPostId: postId, now, session });

      const existingActive = await FoodClaim.findOne({
        foodPostId: postId,
        claimedBy: user._id,
        status: 'claimed',
      }).session(session);

      if (existingActive) {
        throw new ApiError(409, 'You already have an active claim on this food post');
      }

      const updatedPost = await FoodPost.findOneAndUpdate(
        {
          _id: postId,
          deletedAt: null,
          safeUntil: { $gt: now },
          status: { $in: ['available', 'partially_claimed'] },
          remainingPortions: { $gte: portions },
        },
        [
          {
            $set: {
              remainingPortions: { $subtract: ['$remainingPortions', portions] },
            },
          },
          {
            $set: {
              status: {
                $cond: [
                  { $eq: ['$remainingPortions', 0] },
                  'claimed',
                  'partially_claimed',
                ],
              },
            },
          },
        ],
        { new: true, session }
      );

      if (!updatedPost) {
        const latest = await FoodPost.findById(postId).session(session);
        if (!latest) {
          throw new ApiError(404, 'Food post not found');
        }
        if (latest.status === 'taken_down') {
          throw new ApiError(409, 'This food post has been taken down');
        }
        if (latest.safeUntil <= now || latest.status === 'expired') {
          throw new ApiError(409, 'This food post has expired and can no longer be claimed');
        }
        throw new ApiError(409, 'Requested portions are no longer available');
      }

      const claimExpiresAt = new Date(
        Math.min(now.getTime() + CLAIM_HOLD_MINUTES * 60 * 1000, updatedPost.safeUntil.getTime())
      );

      const [inserted] = await FoodClaim.create(
        [
          {
            foodPostId: updatedPost._id,
            claimedBy: user._id,
            portions,
            pickupCode: generatePickupCode(),
            pickupAttempts: 0,
            pickupLocked: false,
            status: 'claimed',
            claimExpiresAt,
            acknowledgedDisclaimer: true,
          },
        ],
        { session }
      );

      createdClaim = inserted;
    });
  } finally {
    await session.endSession();
  }

  const populated = await FoodClaim.findById(createdClaim._id).populate(
    'foodPostId',
    'title pickupLocation contactPhone cookedAt safeUntil dietaryType source status'
  );
  return serializeFoodClaim(populated, now);
}

async function listMyClaims({ user, query }) {
  const now = new Date();
  const { page, limit, skip } = parsePagination(query);

  const filter = { claimedBy: user._id };
  const [rows, total] = await Promise.all([
    FoodClaim.find(filter)
      .populate(
        'foodPostId',
        'title source dietaryType pickupLocation contactPhone cookedAt safeUntil status takedownReason'
      )
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    FoodClaim.countDocuments(filter),
  ]);

  return {
    claims: rows.map((c) => serializeFoodClaim(c, now)),
    meta: buildPaginationMeta({ page, limit, total }),
  };
}

async function listClaimsForPost({ user, postId }) {
  const post = await FoodPost.findById(postId);
  if (!post) {
    throw new ApiError(404, 'Food post not found');
  }
  if (user.role !== 'admin' && String(post.postedBy) !== String(user._id)) {
    throw new ApiError(403, 'Only the post owner or admin can view claims for this post');
  }

  const now = new Date();
  const claims = await FoodClaim.find({ foodPostId: postId })
    .populate('claimedBy', 'name email phone')
    .sort({ createdAt: -1 });

  return claims.map((c) => serializeFoodClaim(c, now));
}

async function verifyPickupCode({ user, claimId, pickupCode }) {
  const now = new Date();
  const claim = await FoodClaim.findById(claimId);
  if (!claim) {
    throw new ApiError(404, 'Food claim not found');
  }

  const post = await FoodPost.findById(claim.foodPostId);
  if (!post) {
    throw new ApiError(404, 'Associated food post not found');
  }

  if (user.role !== 'admin' && String(post.postedBy) !== String(user._id)) {
    throw new ApiError(403, 'Only the poster or an admin can verify pickup codes');
  }

  if (claim.status !== 'claimed') {
    throw new ApiError(400, `Cannot verify pickup for claim in status "${claim.status}"`);
  }

  if (post.status === 'taken_down') {
    throw new ApiError(409, 'This food post has been taken down');
  }

  if (claim.claimExpiresAt <= now || post.safeUntil <= now) {
    throw new ApiError(409, 'This claim or food post has expired');
  }

  if (claim.pickupLocked || claim.pickupAttempts >= MAX_PICKUP_ATTEMPTS) {
    throw new ApiError(423, 'Pickup verification is locked after 5 failed attempts');
  }

  if (pickupCode.toUpperCase() !== claim.pickupCode) {
    const updated = await FoodClaim.findByIdAndUpdate(
      claim._id,
      { $inc: { pickupAttempts: 1 } },
      { new: true }
    );

    if (updated.pickupAttempts >= MAX_PICKUP_ATTEMPTS) {
      updated.pickupLocked = true;
      await updated.save();
      throw new ApiError(423, 'Pickup verification locked after 5 failed attempts');
    }

    const remaining = MAX_PICKUP_ATTEMPTS - updated.pickupAttempts;
    throw new ApiError(400, `Invalid pickup code. ${remaining} attempt(s) remaining.`);
  }

  claim.status = 'picked_up';
  claim.pickedUpAt = now;
  await claim.save();

  return serializeFoodClaim(claim, now);
}

/**
 * Cancels an active food claim before expiration and returns portions if the post is still safe.
 * Voluntary cancellation does NOT incur a no-show strike.
 */
async function cancelFoodClaim({ user, claimId }) {
  const session = await mongoose.startSession();
  const now = new Date();

  try {
    await session.withTransaction(async () => {
      const claim = await FoodClaim.findById(claimId).session(session);
      if (!claim) {
        throw new ApiError(404, 'Food claim not found');
      }

      if (String(claim.claimedBy) !== String(user._id) && user.role !== 'admin') {
        throw new ApiError(403, 'You can only cancel your own food claim');
      }

      if (claim.status !== 'claimed') {
        throw new ApiError(409, `Cannot cancel claim in status '${claim.status}'`);
      }

      if (new Date(claim.claimExpiresAt) <= now) {
        throw new ApiError(409, 'Claim window has already expired');
      }

      const updatedClaim = await FoodClaim.findOneAndUpdate(
        {
          _id: claim._id,
          status: 'claimed',
          claimExpiresAt: { $gt: now },
        },
        {
          $set: {
            status: 'cancelled',
          },
        },
        { new: true, session }
      );

      if (!updatedClaim) {
        throw new ApiError(409, 'Claim could not be cancelled');
      }

      await returnPortionsToPostIfSafe({
        foodPostId: updatedClaim.foodPostId,
        portions: updatedClaim.portions,
        now,
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  const updated = await FoodClaim.findById(claimId).populate('foodPostId');
  return serializeFoodClaim(updated, now);
}

async function takedownFoodPost({ user, postId, reason, ip }) {
  const post = await FoodPost.findById(postId);
  if (!post) {
    throw new ApiError(404, 'Food post not found');
  }
  if (post.status === 'taken_down') {
    throw new ApiError(400, 'Food post is already taken down');
  }

  const before = {
    status: post.status,
    remainingPortions: post.remainingPortions,
  };

  let cancelledClaims = [];
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const targetPost = await FoodPost.findById(postId).session(session);
      targetPost.status = 'taken_down';
      targetPost.takenDownBy = user._id;
      targetPost.takedownReason = reason;
      await targetPost.save({ session });

      const activeClaims = await FoodClaim.find({
        foodPostId: postId,
        status: 'claimed',
      })
        .populate('claimedBy', 'name email')
        .session(session);

      if (activeClaims.length > 0) {
        await FoodClaim.updateMany(
          { foodPostId: postId, status: 'claimed' },
          { $set: { status: 'cancelled' } },
          { session }
        );
        cancelledClaims = activeClaims.map((c) => ({
          claimId: c._id,
          userId: c.claimedBy?._id || c.claimedBy,
          userName: c.claimedBy?.name || '',
          userEmail: c.claimedBy?.email || '',
          portions: c.portions,
          message: `Food post "${targetPost.title}" was taken down: ${reason}`,
        }));
      }

      await recordAuditLog({
        actorId: user._id,
        actorRole: user.role,
        action: 'FOOD_POST_TAKEN_DOWN',
        targetModel: 'FoodPost',
        targetId: targetPost._id,
        before,
        after: {
          status: 'taken_down',
          takedownReason: reason,
          cancelledClaimsCount: cancelledClaims.length,
        },
        ip,
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  if (cancelledClaims.length > 0) {
    await Promise.all(
      cancelledClaims.map((c) =>
        createNotification({
          userId: c.userId,
          type: 'food',
          title: 'Food post taken down',
          message: c.message,
          link: '/food/my-claims',
        })
      )
    );
  }

  const updatedPost = await FoodPost.findById(postId);
  return {
    post: serializeFoodPost(updatedPost),
    cancelledClaimsCount: cancelledClaims.length,
    notifiedUsers: cancelledClaims,
  };
}

async function getFoodRescueAnalytics() {
  const now = new Date();

  const [
    activePosts,
    pickedUpAgg,
    claimedAgg,
    expiredStoredAgg,
    lazilyExpiredAgg,
    noShowCount,
  ] = await Promise.all([
    FoodPost.countDocuments({
      status: { $in: ['available', 'partially_claimed'] },
      safeUntil: { $gt: now },
    }),
    FoodClaim.aggregate([
      { $match: { status: 'picked_up' } },
      { $group: { _id: null, total: { $sum: '$portions' } } },
    ]),
    FoodClaim.aggregate([
      { $match: { status: 'claimed', claimExpiresAt: { $gt: now } } },
      { $group: { _id: null, total: { $sum: '$portions' } } },
    ]),
    FoodPost.aggregate([
      { $match: { status: 'expired' } },
      { $group: { _id: null, total: { $sum: '$unclaimedPortions' } } },
    ]),
    FoodPost.aggregate([
      {
        $match: {
          status: { $in: ['available', 'partially_claimed', 'claimed'] },
          safeUntil: { $lte: now },
        },
      },
      { $group: { _id: null, total: { $sum: '$remainingPortions' } } },
    ]),
    FoodClaim.countDocuments({ status: 'expired_unpicked' }),
  ]);

  const portionsRescued = pickedUpAgg[0]?.total || 0;
  const portionsClaimed = claimedAgg[0]?.total || 0;
  const portionsExpiredUnclaimed =
    (expiredStoredAgg[0]?.total || 0) + (lazilyExpiredAgg[0]?.total || 0);

  return {
    activePosts,
    portionsRescued,
    portionsClaimed,
    portionsExpiredUnclaimed,
    noShowCount,
  };
}

module.exports = {
  CLAIM_HOLD_MINUTES,
  MAX_PICKUP_ATTEMPTS,
  recordNoShowStrike,
  releaseExpiredClaimsForPost,
  returnPortionsToPostIfSafe,
  createFoodPost,
  listFoodPosts,
  claimFoodPost,
  listMyClaims,
  listClaimsForPost,
  verifyPickupCode,
  cancelFoodClaim,
  takedownFoodPost,
  getFoodRescueAnalytics,
};
