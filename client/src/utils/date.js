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
