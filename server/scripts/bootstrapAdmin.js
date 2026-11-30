const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { env } = require('../src/config/env');
const { connectDB } = require('../src/config/db');
const { User } = require('../src/models/User');
const { recordAuditLog } = require('../src/utils/audit');
const { passwordSchema } = require('../src/validators/authValidators');

async function run() {
  if (!env.BOOTSTRAP_ADMIN_EMAIL || !env.BOOTSTRAP_ADMIN_PASSWORD) {
    throw new Error('BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD must be set in environment');
  }

  const parsedPass = passwordSchema.safeParse(env.BOOTSTRAP_ADMIN_PASSWORD);
  if (!parsedPass.success) {
    throw new Error(
      `BOOTSTRAP_ADMIN_PASSWORD is too weak: ${parsedPass.error.issues.map((i) => i.message).join(', ')}`
    );
  }

  await connectDB();

  const email = env.BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(env.BOOTSTRAP_ADMIN_PASSWORD, 12);

  let user = await User.findOne({ email });
  if (user) {
    const before = { role: user.role, isActive: user.isActive, emailVerified: user.emailVerified };
    user.role = 'admin';
    user.isActive = true;
    user.emailVerified = true;
    user.passwordHash = passwordHash;
    await user.save();

    await recordAuditLog({
      actorId: user._id,
      actorRole: 'system',
      action: 'BOOTSTRAP_ADMIN_UPDATED',
      targetModel: 'User',
      targetId: user._id,
      before,
      after: { role: 'admin', isActive: true, emailVerified: true },
      ip: 'cli',
    });
    // eslint-disable-next-line no-console
    console.log(`Updated existing user as admin: ${email}`);
  } else {
    user = await User.create({
      name: env.BOOTSTRAP_ADMIN_NAME || 'Campus Administrator',
      email,
      passwordHash,
      role: 'admin',
      isActive: true,
      emailVerified: true,
    });

    await recordAuditLog({
      actorId: user._id,
      actorRole: 'system',
      action: 'BOOTSTRAP_ADMIN_CREATED',
      targetModel: 'User',
      targetId: user._id,
      before: null,
      after: { role: 'admin', email },
      ip: 'cli',
    });
    // eslint-disable-next-line no-console
    console.log(`Bootstrapped first admin: ${email}`);
  }

  await mongoose.disconnect();
}

run().catch(async (err) => {
  // eslint-disable-next-line no-console
  console.error('Bootstrap admin failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
