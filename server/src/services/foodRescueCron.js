const cron = require('node-cron');
const { FoodPost } = require('../models/FoodPost');
const { FoodClaim } = require('../models/FoodClaim');
const {
  recordNoShowStrike,
  returnPortionsToPostIfSafe,
} = require('./foodRescueService');

let scheduledTask = null;

/**
 * Idempotent cleanup job running every minute:
 * 1) Expires unpicked claims past claimExpiresAt, returns portions if post is still safe, and adds strikes.
 * 2) Expires food posts past safeUntil and records unclaimedPortions.
 */
async function runFoodRescueCleanup(now = new Date()) {
  let expiredClaimsCount = 0;
  let expiredPostsCount = 0;

  // 1. Expire unpicked claims atomically
  const candidateClaims = await FoodClaim.find({
    status: 'claimed',
    claimExpiresAt: { $lte: now },
  }).select('_id');

  for (const candidate of candidateClaims) {
    const expiredClaim = await FoodClaim.findOneAndUpdate(
      {
        _id: candidate._id,
        status: 'claimed',
        claimExpiresAt: { $lte: now },
      },
      {
        $set: {
          status: 'expired_unpicked',
          expiredAt: now,
        },
      },
      { new: true }
    );

    if (!expiredClaim) {
      continue;
    }

    expiredClaimsCount += 1;

    await returnPortionsToPostIfSafe({
      foodPostId: expiredClaim.foodPostId,
      portions: expiredClaim.portions,
      now,
    });

    const strikeFlagged = await FoodClaim.findOneAndUpdate(
      { _id: expiredClaim._id, strikeRecorded: false },
      { $set: { strikeRecorded: true } },
      { new: true }
    );

    if (strikeFlagged) {
      await recordNoShowStrike({ userId: expiredClaim.claimedBy, now });
    }
  }

  // 2. Expire food posts past safeUntil atomically
  const candidatePosts = await FoodPost.find({
    status: { $in: ['available', 'partially_claimed', 'claimed'] },
    safeUntil: { $lte: now },
  }).select('_id');

  for (const candidate of candidatePosts) {
    const res = await FoodPost.updateOne(
      {
        _id: candidate._id,
        status: { $in: ['available', 'partially_claimed', 'claimed'] },
        safeUntil: { $lte: now },
      },
      [
        {
          $set: {
            unclaimedPortions: '$remainingPortions',
            status: 'expired',
            expiredAt: now,
          },
        },
      ]
    );
    if (res.modifiedCount > 0) {
      expiredPostsCount += 1;
    }
  }

  return { expiredClaimsCount, expiredPostsCount };
}

function startFoodRescueCron() {
  if (scheduledTask) return scheduledTask;
  scheduledTask = cron.schedule('* * * * *', () => {
    runFoodRescueCleanup().catch((err) => {
      // eslint-disable-next-line no-console
      console.error('Food Rescue cron failed:', err.message);
    });
  });
  return scheduledTask;
}

module.exports = {
  runFoodRescueCleanup,
  startFoodRescueCron,
};
