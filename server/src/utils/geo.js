const EARTH_RADIUS_METERS = 6371000;

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in meters using the Haversine formula.
 */
function computeDistanceMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

function normalizeIp(ip) {
  const raw = String(ip || '').trim();
  if (!raw) return '';
  if (raw.startsWith('::ffff:')) {
    return raw.slice(7);
  }
  return raw;
}

function parseIpv4ToInt(ip) {
  const parts = String(ip).split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const byte = Number.parseInt(part, 10);
    if (byte < 0 || byte > 255) return null;
    num = (num << 8) | byte;
  }
  return num >>> 0;
}

function matchIpv4Cidr(ipInt, cidr) {
  const [networkStr, prefixStr] = String(cidr).split('/');
  const networkInt = parseIpv4ToInt(networkStr);
  if (networkInt === null) return false;
  const prefix = prefixStr === undefined ? 32 : Number.parseInt(prefixStr, 10);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
  if (prefix === 0) return true;
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  return (ipInt & mask) === (networkInt & mask);
}

/**
 * Returns 'true' if the request IP falls inside configured CAMPUS_IP_RANGES, otherwise 'unknown'.
 */
function checkOnCampusNetwork(ip, ranges = []) {
  if (!Array.isArray(ranges) || ranges.length === 0) {
    return 'unknown';
  }
  const cleanIp = normalizeIp(ip);
  if (!cleanIp) return 'unknown';

  const ipv4Int = parseIpv4ToInt(cleanIp);
  for (const entry of ranges) {
    const trimmed = String(entry || '').trim();
    if (!trimmed) continue;
    if (cleanIp === trimmed) return 'true';
    if (ipv4Int !== null && matchIpv4Cidr(ipv4Int, trimmed)) {
      return 'true';
    }
  }
  return 'unknown';
}

module.exports = {
  computeDistanceMeters,
  checkOnCampusNetwork,
};
