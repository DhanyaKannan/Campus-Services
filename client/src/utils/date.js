/**
 * Formats UTC ISO timestamps into Asia/Kolkata (IST) for display.
 */
export function formatIST(value, options = {}) {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
    ...options,
  }).format(date);
}

/**
 * Formats remaining time until a target UTC date as HH:MM:SS (or null if expired).
 */
export function formatCountdown(targetValue, nowMs = Date.now()) {
  if (!targetValue) return null;
  const targetMs = new Date(targetValue).getTime();
  const diff = targetMs - nowMs;
  if (Number.isNaN(targetMs) || diff <= 0) return null;

  const totalSec = Math.floor(diff / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
