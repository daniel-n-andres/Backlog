// The server stores UTC as "YYYY-MM-DD HH:MM:SS".
const toDate = (stamp) => new Date(`${stamp.replace(' ', 'T')}Z`);

/** e.g. "13 Dec 2026, 22:40" in the reader's locale and time zone. */
export function formatDateTime(stamp) {
  return toDate(stamp).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

/** A compact form for lists, e.g. "13 Dec, 22:40". */
export function formatShort(stamp) {
  return toDate(stamp).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
