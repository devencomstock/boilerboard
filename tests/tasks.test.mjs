import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../extension/src/lib/tasks.js';
import { HOUR, DAY, MIN, startOfDay, addDays, weekStart } from '../extension/src/lib/time.js';

const NOW = new Date(2026, 10, 16, 21, 32).getTime(); // Mon Nov 16 2026, 9:32 PM
const at = (day, h = 23, m = 59) => new Date(2026, 10, day, h, m).getTime();
let n = 0;
const task = (title, due, o = {}) => ({ id: 't' + (++n), source: 'BS', type: 'assignment', courseId: 'c1', title, due, lateUntil: null, done: false, prio: 2, ...o });

test('buckets: overdue / today / tomorrow / this week / later', () => {
  assert.equal(T.bucketOf(task('a', at(15)), NOW), 'Overdue');
  assert.equal(T.bucketOf(task('b', at(16)), NOW), 'Today');
  assert.equal(T.bucketOf(task('c', at(17, 10, 0)), NOW), 'Tomorrow');
  assert.equal(T.bucketOf(task('d', at(22)), NOW), 'This week');     // Sunday
  assert.equal(T.bucketOf(task('e', at(23, 0, 5)), NOW), 'Later');   // next Monday
  assert.equal(T.bucketOf(task('f', at(16, 8, 0), { done: true }), NOW), 'Today');
  assert.equal(T.bucketOf(task('g', at(15), { done: true }), NOW), null); // finished and in the past: gone
});

test('past exams and events are never "overdue"', () => {
  assert.equal(T.bucketOf(task('exam', at(16, 9, 0), { type: 'exam' }), NOW), 'Today');
  assert.equal(T.bucketOf(task('exam', at(12, 9, 0), { type: 'exam' }), NOW), null);
  assert.equal(T.isMissed(task('exam', at(12), { type: 'exam' }), NOW), false);
});

test('old unfinished work drops out of the Overdue bucket', () => {
  assert.equal(T.bucketOf(task('old', NOW - T.OVERDUE_WINDOW - HOUR), NOW), null);
  assert.equal(T.bucketOf(task('recent', NOW - T.OVERDUE_WINDOW + HOUR), NOW), 'Overdue');
});

test('sorting within a bucket: incomplete first, then priority high to low, then due time', () => {
  const list = [
    task('done-high', at(16, 22), { done: true, prio: 3 }),
    task('low-early', at(16, 22), { prio: 1 }),
    task('high-late', at(16, 23), { prio: 3 }),
    task('high-early', at(16, 22), { prio: 3 }),
    task('medium', at(16, 22, 30), { prio: 2 }),
  ];
  const g = T.groupTasks(list, NOW);
  assert.deepEqual(g.Today.map((t) => t.title), ['high-early', 'high-late', 'medium', 'low-early', 'done-high']);
});

test('filters: source, hide completed, day', () => {
  const list = [task('bs', at(18)), task('gs', at(18), { source: 'GS' }), task('done', at(18), { done: true }), task('other-day', at(19))];
  assert.deepEqual(T.groupTasks(list, NOW, { source: 'GS' })['This week'].map((t) => t.title), ['gs']);
  assert.equal(T.groupTasks(list, NOW, { hideDone: true })['This week'].length, 3);
  const day = T.groupTasks(list, NOW, { day: at(18, 0, 0) });
  assert.equal(day.Today.length, 3); assert.equal(day['This week'].length, 0);
});

test('due labels', () => {
  assert.deepEqual(T.dueLabel(task('x', NOW + 2 * HOUR + 27 * MIN), NOW), { text: '2h 27m left', cls: 'soon' });
  assert.deepEqual(T.dueLabel(task('x', NOW + 12 * MIN), NOW), { text: '12m left', cls: 'soon' });
  assert.deepEqual(T.dueLabel(task('x', at(19, 20, 0)), NOW), { text: 'Thu 8:00 PM', cls: '' });
  assert.deepEqual(T.dueLabel(task('x', new Date(2026, 11, 4, 9, 30).getTime()), NOW), { text: 'Dec 4', cls: '' });
  assert.deepEqual(T.dueLabel(task('x', at(15)), NOW), { text: 'Overdue', cls: 'late' });
});

test('late window: past due but still open is not missed yet', () => {
  const t = task('Lab 9', at(15), { lateUntil: at(17) });
  assert.equal(T.lateWindowOpen(t, NOW), true);
  assert.equal(T.isMissed(t, NOW), false);
  assert.equal(T.lateNote(t, NOW), 'Late submission open until Tue 11:59 PM');
  assert.equal(T.isMissed(t, at(18, 0, 1)), true);
  assert.equal(T.lateNote({ ...t, done: true }, NOW), null);
});

test('de-duplication: calendar event pointing at an assignment is dropped', () => {
  const items = [
    { id: 'bs:dropbox:1:7', source: 'BS', type: 'assignment', courseId: '1', title: 'HW 11', due: at(19), entity: { kind: 'dropbox', id: 7 } },
    { id: 'bs:cal:1:99', source: 'BS', type: 'assignment', courseId: '1', title: 'HW 11 - Due', due: at(19), assoc: { kind: 'dropbox', id: 7 } },
    { id: 'bs:cal:1:98', source: 'BS', type: 'exam', courseId: '1', title: 'Midterm 2', due: at(19, 20, 0) },
  ];
  assert.deepEqual(T.dedupe(items).map((i) => i.id), ['bs:dropbox:1:7', 'bs:cal:1:98']);
});

test('de-duplication: event fills in a missing due date; undated items are dropped', () => {
  const items = [
    { id: 'q', source: 'BS', type: 'quiz', courseId: '1', title: 'Quiz 8', due: null, entity: { kind: 'quiz', id: 3 } },
    { id: 'e', source: 'BS', type: 'quiz', courseId: '1', title: 'Quiz 8 - Due', due: at(17, 10, 0), assoc: { kind: 'quiz', id: 3 } },
    { id: 'nodate', source: 'BS', type: 'discussion', courseId: '1', title: 'Intro', due: null },
  ];
  const out = T.dedupe(items);
  assert.deepEqual(out.map((i) => [i.id, i.due]), [['q', at(17, 10, 0)]]);
});

test('de-duplication: same title/course/time keeps the richer item; other courses are untouched', () => {
  const items = [
    { id: 'ev', source: 'BS', type: 'event', courseId: '1', title: 'Project 4 milestone', due: at(18) },
    { id: 'as', source: 'BS', type: 'assignment', courseId: '1', title: 'Project 4 Milestone', due: at(18), url: 'u' },
    { id: 'other', source: 'BS', type: 'assignment', courseId: '2', title: 'Project 4 milestone', due: at(18) },
    { id: 'later', source: 'BS', type: 'assignment', courseId: '1', title: 'Project 4 milestone', due: at(20) },
  ];
  assert.deepEqual(T.dedupe(items).map((i) => i.id), ['as', 'other', 'later']);
});

test('de-duplication: Brightspace copy of a Gradescope assignment keeps the Gradescope one', () => {
  const items = [
    { id: 'bs', source: 'BS', type: 'assignment', courseId: '1', title: 'Lab 10 Checkoff', due: at(16, 17, 0), submitted: false },
    { id: 'gs', source: 'GS', type: 'assignment', courseId: '1', title: 'Lab 10 checkoff', due: at(16, 17, 30), submitted: true },
  ];
  const out = T.dedupe(items);
  assert.equal(out.length, 1); assert.equal(out[0].id, 'gs'); assert.equal(out[0].submitted, true);
});

test('streak: days since the last missed deadline', () => {
  const tasks = [
    task('missed', at(3), {}),                              // Nov 3, never done
    task('done', at(10), { done: true }),
    task('future', at(20)),
  ];
  const s = T.streak(tasks, NOW);
  assert.equal(s.days, 13); assert.equal(s.hasMiss, true);
});

test('streak: nothing missed counts from the first known deadline', () => {
  const s = T.streak([task('a', at(6), { done: true }), task('b', at(12), { done: true })], NOW);
  assert.equal(s.days, 10); assert.equal(s.hasMiss, false);
  assert.equal(T.streak([], NOW).days, 0);
});

test('streak: an open late window is not a miss; exams never are', () => {
  const tasks = [task('first', at(2), { done: true }), task('late-open', at(15), { lateUntil: at(17) }), task('exam', at(14), { type: 'exam' })];
  assert.equal(T.streak(tasks, NOW).days, 14);
  // once the late window closes without a submission, the streak resets to that moment
  assert.equal(T.streak(tasks, at(19, 12, 0)).days, 2);
});

test('on-time rate and counts', () => {
  const tasks = [task('a', at(3)), task('b', at(4), { done: true }), task('c', at(5), { done: true }), task('d', at(6), { done: true }), task('soon', NOW + 3 * HOUR), task('later', NOW + 5 * DAY)];
  assert.equal(T.onTimeRate(tasks, NOW), 75);
  assert.equal(T.onTimeRate([task('x', NOW + DAY)], NOW), null);
  assert.equal(T.countDueSoon(tasks, NOW), 1);
  assert.equal(T.countOverdue([task('o', at(15)), task('p', at(16, 22))], NOW), 1);
});

test('week progress and week strip', () => {
  const tasks = [
    task('mon done', at(16, 8), { done: true }), task('mon open', at(16), { courseId: 'c2' }),
    task('gs', at(18), { source: 'GS', done: true }), task('next week', at(24)), task('last week', at(13), { done: true }),
  ];
  const p = T.weekProgress(tasks, NOW);
  assert.equal(new Date(p.start).getDay(), 1);
  assert.deepEqual([p.all, p.bs, p.gs], [{ done: 2, total: 3 }, { done: 1, total: 2 }, { done: 1, total: 1 }]);
  const strip = T.weekStrip(tasks, NOW);
  assert.equal(strip.length, 7); assert.equal(strip[0].isToday, true);
  assert.deepEqual(strip[0].courses.map((c) => [c.courseId, c.allDone]), [['c1', true], ['c2', false]]);
  assert.equal(strip[0].load, 0.5); assert.equal(strip[2].load, 0); assert.equal(strip[4].total, 0);
  assert.equal(weekStart(NOW), startOfDay(NOW)); assert.equal(addDays(weekStart(NOW), 7), at(23, 0, 0));
});

test('exam countdowns: upcoming exams only, soonest first, calendar-day labels', async () => {
  const { upcomingExams, countdownLabel } = await import('../extension/src/lib/tasks.js');
  const now = new Date(2026, 10, 16, 21, 0).getTime(); const D = 24 * 3600 * 1000;
  const tasks = [
    { id: 'a', type: 'exam', due: now + 4 * D }, { id: 'b', type: 'exam', due: now + 5 * 3600 * 1000 }, // tomorrow 2am
    { id: 'c', type: 'exam', due: now - D }, { id: 'd', type: 'assignment', due: now + D }, { id: 'e', type: 'exam', due: now + 3600 * 1000 },
  ];
  assert.deepEqual(upcomingExams(tasks, now).map((x) => [x.task.id, x.text]), [['e', 'Today'], ['b', 'Tomorrow'], ['a', 'in 4 days']]);
  assert.equal(countdownLabel(now + 30 * D, now).days, 30);
});

test('week strip can show another week', () => {
  const now = new Date(2026, 10, 16, 12, 0).getTime(); // Monday
  const next = T.weekStrip([{ id: 'x', courseId: 'c', title: 'HW', due: addDays(now, 8), done: false, type: 'assignment' }], now, 1);
  assert.equal(next.length, 7);
  assert.equal(next[0].day, addDays(weekStart(now), 7));
  assert.equal(next.filter((d) => d.total).length, 1);
  assert.equal(next.some((d) => d.isToday), false);
  assert.equal(T.weekStrip([], now).some((d) => d.isToday), true);
});

test('repeating tasks: one occurrence per week, same local time, capped, own ids', () => {
  const due = new Date(2026, 9, 20, 17, 0).getTime(); // Oct 20, before the Nov 1 clock change
  const occ = T.occurrences({ id: 'm:a', due, rep: 7, until: new Date(2026, 10, 10, 23, 59).getTime() });
  assert.deepEqual(occ.map(([id]) => id), ['m:a', 'm:a@1', 'm:a@2', 'm:a@3']);
  assert.ok(occ.every(([, d]) => new Date(d).getHours() === 17 && new Date(d).getDay() === new Date(due).getDay()));
  assert.equal(T.occurrences({ id: 'm:b', due, rep: 14, until: due + 28 * DAY + HOUR }).length, 3);
  assert.deepEqual(T.occurrences({ id: 'm:c', due }), [['m:c', due]]);
  assert.deepEqual(T.occurrences({ id: 'm:d', due, rep: 3, until: due + 90 * DAY }), [['m:d', due]]); // unknown interval: no repeat
  assert.equal(T.occurrences({ id: 'm:e', due, rep: 7, until: due + 9000 * DAY }).length, T.MAX_REPEATS);
  assert.equal(T.seriesId('m:a@3'), 'm:a'); assert.equal(T.seriesId('m:a'), 'm:a');
});
