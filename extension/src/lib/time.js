// Small date helpers. All times are epoch milliseconds in the browser's local zone.
export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function startOfDay(ms) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function addDays(ms, n) { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); }
export function sameDay(a, b) { return startOfDay(a) === startOfDay(b); }

/** Monday 00:00 of the week containing `ms`. */
export function weekStart(ms) {
  const d = new Date(startOfDay(ms));
  const back = (d.getDay() + 6) % 7; // Mon=0 … Sun=6
  d.setDate(d.getDate() - back);
  return d.getTime();
}
/** Sunday 23:59:59.999 of the week containing `ms`. */
export function weekEnd(ms) { return addDays(weekStart(ms), 7) - 1; }
export function weekDays(ms) { const s = weekStart(ms); return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(s, i)); }

export function fmtTime(ms) {
  const d = new Date(ms); let h = d.getHours(); const m = d.getMinutes(); const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12; return `${h}:${String(m).padStart(2, '0')} ${ap}`;
}
export function fmtDay(ms) { const d = new Date(ms); return `${DOW[d.getDay()]} ${MON[d.getMonth()]} ${d.getDate()}`; }
export function fmtLongDate(ms) { const d = new Date(ms); return `${DOW_LONG[d.getDay()]}, ${MON_LONG[d.getMonth()]} ${d.getDate()}`; }
export function fmtShortDate(ms) { const d = new Date(ms); return `${MON[d.getMonth()]} ${d.getDate()}`; }

/** "just now", "4m ago", "3h ago", "Yesterday", "2d ago", "Nov 3". */
export function ago(ms, now) {
  const diff = now - ms;
  if (diff < MIN) return 'just now';
  if (diff < HOUR) return `${Math.floor(diff / MIN)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  const days = Math.round((startOfDay(now) - startOfDay(ms)) / DAY);
  if (days <= 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return fmtShortDate(ms);
}

export function greeting(now) {
  const h = new Date(now).getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Parse an ISO string (or anything Date understands) to ms, or null. */
export function parseDate(v) {
  if (v === null || v === undefined || v === '') return null;
  const t = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(ms) {
  const d = new Date(ms); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
