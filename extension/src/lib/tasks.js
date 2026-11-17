// Pure task logic: buckets, sorting, due labels, de-duplication, streak and stats.
//
// A task looks like:
//   { id, source: 'BS'|'GS'|'M', type: 'assignment'|'quiz'|'exam'|'discussion'|'event'|'manual',
//     courseId, title, due (ms), lateUntil (ms|null), url, submitted (bool, auto-detected),
//     done (bool), auto (bool: done because a submission was detected), prio (1..3) }
import { DAY, HOUR, MIN, DOW, MON, startOfDay, addDays, sameDay, weekStart, weekEnd, fmtTime } from './time.js';

export const BUCKETS = ['Overdue', 'Today', 'Tomorrow', 'This week', 'Later'];
export const SOURCE_NAME = { BS: 'BRIGHTSPACE', GS: 'GRADESCOPE', M: 'MANUAL', EX: 'EXAM SCHEDULE' };
export const TYPE_NAME = { assignment: 'Assignment', quiz: 'Quiz', exam: 'Exam', discussion: 'Discussion', event: 'Event', manual: 'Task' };
// Exams and calendar events cannot be "submitted": once their time passes they are simply over.
export const NON_SUBMITTABLE = new Set(['exam', 'event']);
// Unfinished work older than this stops cluttering the Overdue bucket.
export const OVERDUE_WINDOW = 7 * DAY;

/** The moment after which the item really can't be turned in any more. */
export function finalDeadline(t) { return t.lateUntil && t.lateUntil > t.due ? t.lateUntil : t.due; }
export function lateWindowOpen(t, now) { return !t.done && t.due < now && !!t.lateUntil && t.lateUntil > now; }
export function isPastEvent(t, now) { return NON_SUBMITTABLE.has(t.type) && t.due < now; }
/** Missed = a submittable item whose final (late) deadline has passed without being done. */
export function isMissed(t, now) { return !t.done && !NON_SUBMITTABLE.has(t.type) && finalDeadline(t) < now; }
export function isOverdue(t, now) { return !t.done && !NON_SUBMITTABLE.has(t.type) && t.due < now; }

/** Which bucket a task belongs in, or null if it should not be listed. */
export function bucketOf(t, now) {
  const today = startOfDay(now);
  if (isPastEvent(t, now)) return sameDay(t.due, now) ? 'Today' : null;
  if (t.done && t.due < today) return null;
  if (!t.done && t.due < now) return now - finalDeadline(t) > OVERDUE_WINDOW ? null : 'Overdue';
  if (sameDay(t.due, now)) return 'Today';
  if (sameDay(t.due, addDays(today, 1))) return 'Tomorrow';
  if (t.due <= weekEnd(now)) return 'This week';
  return 'Later';
}

/** Incomplete first, then priority high→low, then due time. */
export function compareTasks(a, b) {
  return (Number(a.done) - Number(b.done)) || (b.prio - a.prio) || (a.due - b.due) || String(a.title).localeCompare(String(b.title));
}

/**
 * Group tasks into buckets. `filter` = { source: 'all'|'BS'|'GS'|'M', hideDone, day (ms|null) }.
 * With a day filter, everything due that day is shown under one heading (or Overdue).
 */
export function groupTasks(tasks, now, filter = {}) {
  const { source = 'all', hideDone = false, day = null } = filter;
  const groups = Object.fromEntries(BUCKETS.map((b) => [b, []]));
  for (const t of tasks) {
    if (source !== 'all' && t.source !== source) continue;
    if (hideDone && (t.done || isPastEvent(t, now))) continue;
    let b;
    if (day !== null) {
      if (!sameDay(t.due, day)) continue;
      b = isOverdue(t, now) ? 'Overdue' : 'Today';
    } else b = bucketOf(t, now);
    if (b) groups[b].push(t);
  }
  for (const b of BUCKETS) groups[b].sort(compareTasks);
  return groups;
}

/** Countdown if < 24h, weekday + time if < 7 days, date otherwise; red "Overdue". */
export function dueLabel(t, now) {
  const ms = t.due - now;
  const d = new Date(t.due);
  if (t.done || isPastEvent(t, now)) return { text: `${DOW[d.getDay()]} ${fmtTime(t.due)}`, cls: '' };
  if (ms < 0) return { text: 'Overdue', cls: 'late' };
  const h = Math.floor(ms / HOUR); const m = Math.floor((ms % HOUR) / MIN);
  if (ms < DAY) return { text: h ? `${h}h ${m}m left` : `${m}m left`, cls: 'soon' };
  if (ms < 7 * DAY) return { text: `${DOW[d.getDay()]} ${fmtTime(t.due)}`, cls: '' };
  return { text: `${MON[d.getMonth()]} ${d.getDate()}`, cls: '' };
}

export function lateNote(t, now) {
  if (!lateWindowOpen(t, now)) return null;
  const d = new Date(t.lateUntil);
  const day = t.lateUntil - now < 7 * DAY ? DOW[d.getDay()] : `${MON[d.getMonth()]} ${d.getDate()}`;
  return `Late submission open until ${day} ${fmtTime(t.lateUntil)}`;
}

export function countDueSoon(tasks, now, windowMs = 48 * HOUR) {
  return tasks.filter((t) => !t.done && t.due >= now && t.due - now <= windowMs).length;
}
export function countOverdue(tasks, now) {
  return tasks.filter((t) => isOverdue(t, now) && now - finalDeadline(t) <= OVERDUE_WINDOW).length;
}

// ---------------------------------------------------------------- de-duplication

const normTitle = (s) => String(s || '').toLowerCase()
  .replace(/\s+-\s+(due|availability ends|available|end)$/i, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();
const TYPE_RANK = { assignment: 5, quiz: 5, discussion: 4, exam: 3, event: 1, manual: 0 };

/**
 * Remove items that show up in more than one source.
 *  1. A Brightspace calendar event that points at an assignment/quiz/topic we already
 *     have (`assoc: {kind, id}`) is dropped; if the real item had no due date it takes the event's.
 *  2. Same course + same title + due within 5 minutes → keep the richer one.
 *  3. Brightspace vs Gradescope copy of the same thing (same course, same title, due within
 *     an hour) → keep the Gradescope one, since it knows about the submission.
 */
export function dedupe(items) {
  const byKey = new Map();
  for (const it of items) if (it.entity) byKey.set(`${it.courseId}|${it.entity.kind}|${it.entity.id}`, it);
  const kept = [];
  for (const it of items) {
    if (it.assoc) {
      const target = byKey.get(`${it.courseId}|${it.assoc.kind}|${it.assoc.id}`);
      if (target && target !== it) { if (target.due === null || target.due === undefined) target.due = it.due; continue; }
    }
    kept.push(it);
  }
  const out = [];
  const seen = new Map(); // course|title -> items
  for (const it of kept) {
    if (it.due === null || it.due === undefined) continue; // nothing to schedule
    const k = `${it.courseId}|${normTitle(it.title)}`;
    const list = seen.get(k) || [];
    const dup = list.find((o) => {
      const gap = Math.abs(o.due - it.due);
      return o.source !== it.source ? gap <= HOUR : gap <= 5 * MIN;
    });
    if (!dup) { list.push(it); seen.set(k, list); out.push(it); continue; }
    const itWins = (it.source === 'GS' && dup.source !== 'GS') ||
      (it.source === dup.source && (TYPE_RANK[it.type] || 0) > (TYPE_RANK[dup.type] || 0));
    const [win, lose] = itWins ? [it, dup] : [dup, it];
    const merged = { ...lose, ...win, submitted: !!(win.submitted || lose.submitted), lateUntil: win.lateUntil || lose.lateUntil || null, url: win.url || lose.url };
    Object.keys(dup).forEach((key) => delete dup[key]);
    Object.assign(dup, merged); // keep position, replace content
  }
  return out;
}

// ---------------------------------------------------------------- streak + stats

/**
 * "N days without missing a deadline". A deadline counts as missed only if the item
 * was not done by its final (late) due date. Counts back to the most recent miss, or
 * to the first deadline we know about if nothing was ever missed.
 */
export function streak(tasks, now) {
  let lastMiss = null; let earliest = null;
  for (const t of tasks) {
    if (NON_SUBMITTABLE.has(t.type)) continue;
    const f = finalDeadline(t);
    if (f >= now) continue;
    if (earliest === null || f < earliest) earliest = f;
    if (isMissed(t, now) && (lastMiss === null || f > lastMiss)) lastMiss = f;
  }
  const since = lastMiss !== null ? lastMiss : earliest;
  if (since === null) return { days: 0, since: null, hasMiss: false };
  return { days: Math.max(0, Math.round((startOfDay(now) - startOfDay(since)) / DAY)), since, hasMiss: lastMiss !== null };
}

/** Share of past deadlines that were met, 0–100 (null if no deadline has passed yet). */
export function onTimeRate(tasks, now) {
  let total = 0; let ok = 0;
  for (const t of tasks) {
    if (NON_SUBMITTABLE.has(t.type) || finalDeadline(t) >= now) continue;
    total++; if (t.done) ok++;
  }
  return total ? Math.round((ok / total) * 100) : null;
}

/** Done vs total for the Mon–Sun week containing `now`, overall and per source. */
export function weekProgress(tasks, now) {
  const s = weekStart(now); const e = weekEnd(now);
  const wk = tasks.filter((t) => t.due >= s && t.due <= e);
  const part = (list) => ({ done: list.filter((t) => t.done || isPastEvent(t, now)).length, total: list.length });
  return { start: s, end: e, all: part(wk), bs: part(wk.filter((t) => t.source === 'BS')), gs: part(wk.filter((t) => t.source === 'GS')) };
}

/** Per-day summary for the week strip: one dot per course, plus relative load. */
export function weekStrip(tasks, now, offsetWeeks = 0) {
  const s = addDays(weekStart(now), 7 * offsetWeeks);
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const day = addDays(s, i);
    const list = tasks.filter((t) => sameDay(t.due, day));
    const courses = [];
    for (const t of list) {
      let c = courses.find((x) => x.courseId === t.courseId);
      if (!c) { c = { courseId: t.courseId, titles: [], allDone: true }; courses.push(c); }
      c.titles.push(t.title);
      if (!(t.done || isPastEvent(t, now))) c.allDone = false;
    }
    return { day, isToday: sameDay(day, now), total: list.length, open: list.filter((t) => !(t.done || isPastEvent(t, now))).length, courses };
  });
  const max = Math.max(1, ...days.map((d) => d.total));
  days.forEach((d) => { d.load = d.open / max; });
  return days;
}

// ------------------------------------------------------------- exam countdowns

/** "Today" / "Tomorrow" / "in 4 days", counted in calendar days. */
export function countdownLabel(due, now) {
  const days = Math.round((startOfDay(due) - startOfDay(now)) / DAY);
  return { days, text: days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : `in ${days} days` };
}

/** Exams that have not happened yet (from Brightspace's calendar or added by hand), soonest first. */
export function upcomingExams(tasks, now, limit = 8) {
  return tasks.filter((t) => t.type === 'exam' && t.due >= now).sort((a, b) => a.due - b.due).slice(0, limit)
    .map((t) => ({ task: t, ...countdownLabel(t.due, now) }));
}

// ------------------------------------------------------------- repeating personal tasks

export const MAX_REPEATS = 60;
export const REPEAT_DAYS = [7, 14];

/**
 * A manual task { id, due, rep?: 7|14, until?: ms } → [[taskId, due], …], one per occurrence.
 * The first keeps the task's own id; later ones are "<id>@<n>", so each week is checked off
 * separately. Same local time every week, even across a daylight-saving change.
 */
export function occurrences(m) {
  if (!REPEAT_DAYS.includes(m.rep) || !Number.isFinite(m.until)) return [[m.id, m.due]];
  const out = [];
  for (let n = 0; n < MAX_REPEATS; n++) {
    const due = addDays(m.due, m.rep * n);
    if (n > 0 && due > m.until) break;
    out.push([n ? `${m.id}@${n}` : m.id, due]);
  }
  return out;
}
/** The stored task an occurrence id belongs to. */
export function seriesId(taskId) { return String(taskId).split('@')[0]; }
