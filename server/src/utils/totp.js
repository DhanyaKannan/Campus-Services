const crypto = require('crypto');

const STEP_SECONDS = 30;
const CODE_DIGITS = 6;
const MODULUS = 10 ** CODE_DIGITS;

function generateTotpSecret() {
  return crypto.randomBytes(20).toString('hex');
}

function getTimeStep(nowMs = Date.now(), stepSeconds = STEP_SECONDS) {
  return Math.floor(nowMs / 1000 / stepSeconds);
}

/**
 * Generates a 6-digit TOTP-style code for an integer 30-second step using Node crypto HMAC-SHA256.
 */
function computeTotpForStep(secret, step) {
  const key = Buffer.from(String(secret), 'hex');
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(step));

  const hmac = crypto.createHmac('sha256', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binary % MODULUS).padStart(CODE_DIGITS, '0');
}

/**
 * Returns the active 6-digit code and countdown metadata for the current 30-second step.
 */
function generateCurrentTotp(secret, nowMs = Date.now()) {
  const step = getTimeStep(nowMs, STEP_SECONDS);
  const code = computeTotpForStep(secret, step);
  const expiresAt = new Date((step + 1) * STEP_SECONDS * 1000);
  const remainingSeconds = Math.max(1, Math.ceil((expiresAt.getTime() - nowMs) / 1000));

  return {
    code,
    step,
    stepSeconds: STEP_SECONDS,
    expiresAt,
    remainingSeconds,
  };
}

/**
 * Verifies a 6-digit TOTP-style code against the current, previous, and next 30-second step.
 */
function verifyTotpCode(secret, candidateCode, nowMs = Date.now(), window = 1) {
  const clean = String(candidateCode || '').trim();
  if (!/^\d{6}$/.test(clean) || !secret) {
    return { valid: false, matchedStep: null };
  }

  const currentStep = getTimeStep(nowMs, STEP_SECONDS);
  const candidateBuf = Buffer.from(clean, 'utf8');

  for (let offset = -window; offset <= window; offset += 1) {
    const step = currentStep + offset;
    if (step < 0) continue;
    const expected = computeTotpForStep(secret, step);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { valid: true, matchedStep: step };
    }
  }

  return { valid: false, matchedStep: null };
}

module.exports = {
  STEP_SECONDS,
  generateTotpSecret,
  getTimeStep,
  computeTotpForStep,
  generateCurrentTotp,
  verifyTotpCode,
};
