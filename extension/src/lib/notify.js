// Pure notification scheduling. The service worker calls these; nothing here touches chrome.*.
// Notifications fire 3 days, 24 hours and 1 hour before a deadline, only for unfinished
// tasks, never twice for the same task + deadline + timing, and never mention grades.
import { DAY, HOUR, MIN, DOW, fmtTime, fmtShortDate } from './time.js';

export const KINDS = [
  { key: 'd3', offset: 3 * DAY, grace: 6 * HOUR, label: 'Due in 3 days' },
  { key: 'h24', offset: DAY, grace: 3 * HOUR, label: 'Due in 24 hours' },
  { key: 'h1', offset: HOUR, grace: HOUR, label: 'Due in 1 hour' },
];

export const notifKey = (task, kind) => `${task.id}|${task.due}|${kind}`;

/**
 * Which notifications should fire right now?
 *   settings = { d3: bool, h24: bool, h1: bool }
 *   sent     = { [key]: timestamp } of everything already shown (or deliberately skipped)
 * Returns { fire: [{ key, kind, task }], mark: [keys to record as handled without showing] }.
 * A timing is only shown inside a grace window after its moment, so installing the
 * extension (or waking a sleeping laptop) never dumps a pile of stale reminders.
 * If several timings are pending for one task, only the most urgent is shown.
 */
export function dueNotifications(tasks, now, settings = {}, sent = {}) {
  const fire = []; const mark = [];
  for (const t of tasks) {
    if (t.done || !(t.due > now)) continue;
    let chosen = null;
    for (const k of KINDS) {
      const key = notifKey(t, k.key);
      if (sent[key]) continue;
      const at = t.due - k.offset;
      if (now < at) continue;                 // not time yet
      if (!settings[k.key]) { mark.push(key); continue; }
      if (now - at > k.grace) { mark.push(key); continue; } // too stale to be useful
      if (chosen) mark.push(chosen.key);      // a more urgent timing supersedes the earlier one
      chosen = { key, kind: k.key, task: t };
    }
    if (chosen) fire.push(chosen);
  }
  return { fire, mark };
}

/** The next moment a notification could become due (for chrome.alarms), or null. */
export function nextNotificationTime(tasks, now, settings = {}, sent = {}) {
  let next = null;
  for (const t of tasks) {
    if (t.done || !(t.due > now)) continue;
    for (const k of KINDS) {
      if (!settings[k.key] || sent[notifKey(t, k.key)]) continue;
      const at = t.due - k.offset;
      if (at > now && (next === null || at < next)) next = at;
    }
  }
  return next;
}

/** Title + message for a notification. Deliberately contains no grade information. */
export function notificationText(task, kind, courseName, now) {
  const k = KINDS.find((x) => x.key === kind);
  const left = task.due - now;
  const lead = left <= 90 * MIN ? (left < HOUR ? `Due in ${Math.max(1, Math.round(left / MIN))} min` : 'Due in 1 hour')
    : left <= 30 * HOUR ? `Due in ${Math.round(left / HOUR)} hours`
      : k ? k.label : 'Due soon';
  const d = new Date(task.due);
  const when = left < 7 * DAY ? `${DOW[d.getDay()]} ${fmtTime(task.due)}` : `${fmtShortDate(task.due)} ${fmtTime(task.due)}`;
  return { title: `${courseName ? courseName + ' · ' : ''}${task.title}`.slice(0, 120), message: `${lead} · ${when}` };
}

/** Drop bookkeeping for deadlines that passed more than a week ago. */
export function pruneSent(sent, now) {
  const out = {};
  for (const [key, v] of Object.entries(sent)) {
    const due = Number(key.split('|').slice(-2)[0]);
    if (Number.isFinite(due) && now - due > 7 * DAY) continue;
    out[key] = v;
  }
  return out;
}

/** Badge: number of unfinished tasks due in the next 48h; red if anything is overdue. */
export function badgeState(dueSoon, overdue) {
  return { text: dueSoon > 0 ? String(dueSoon) : (overdue > 0 ? '!' : ''), color: overdue > 0 ? '#D93025' : '#8E6F3E' };
}
