// Builds an iCalendar (.ics) file of unfinished deadlines for import into Google Calendar.
const pad = (n) => String(n).padStart(2, '0');
const utc = (ms) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
};
export const escapeText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** RFC 5545: lines longer than 75 octets are folded with CRLF + space. */
export function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = []; let cur = ''; let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += b;
  }
  if (cur) out.push(cur);
  return out.join('\r\n ');
}

/**
 * tasks: [{ id, title, due, url, done }], courseName(task) → nickname.
 * Only unfinished tasks are exported; each gets a 1-hour-before alarm.
 */
export function buildIcs(tasks, courseName, now = Date.now()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BoilerBoard//Deadlines//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:BoilerBoard deadlines'];
  for (const t of tasks) {
    if (t.done || !Number.isFinite(t.due)) continue;
    const nick = courseName(t);
    const summary = nick ? `[${nick}] ${t.title}` : t.title;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${String(t.id).replace(/[^A-Za-z0-9:._-]/g, '_')}@boilerboard`,
      `DTSTAMP:${utc(now)}`,
      `DTSTART:${utc(t.due)}`,
      `DTEND:${utc(t.due)}`,
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(t.url ? `Open: ${t.url}` : 'Added in BoilerBoard')}`,
      ...(t.url ? [`URL:${t.url}`] : []),
      ...(t.loc || t.seat ? [`LOCATION:${escapeText([t.loc, t.seat ? `Seat ${t.seat}` : ''].filter(Boolean).join(' · '))}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(summary)}`, 'TRIGGER:-PT1H', 'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
