const AuditLog = require('../models/AuditLog');

/**
 * Extracts normalized client IP via Express req.ip (respecting app trust proxy configuration).
 */
function getClientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

/**
 * Writes an immutable audit log entry.
 * Errors are never silently swallowed so compliance-critical actions always record.
 */
async function recordAuditLog({
  actorId,
  actorRole,
  action,
  targetModel,
  targetId,
  before = null,
  after = null,
  ip = 'system',
  session = null,
}) {
  const doc = {
    actorId,
    actorRole,
    action,
    targetModel,
    targetId,
    before,
    after,
    ip,
  };

  if (session) {
    const [created] = await AuditLog.create([doc], { session });
    return created;
  }

  return AuditLog.create(doc);
}

module.exports = {
  getClientIp,
  recordAuditLog,
};
