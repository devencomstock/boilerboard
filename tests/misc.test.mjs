import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as N from '../extension/src/lib/notify.js';
import { makeSanitizer, stripTags, trustedUrl, userUrl, safeColor, cleanLabel } from '../extension/src/lib/sanitize.js';
import { buildIcs, fold, escapeText } from '../extension/src/lib/ics.js';
import { parseHtml } from '../extension/src/lib/minihtml.js';
import { parseDashboard, parseAssignments, parseGsDate } from '../extension/src/data/gradescope.js';
import { normalizeEvent, normalizeDropbox, normalizeGrades, normalizeNews } from '../extension/src/data/brightspace.js';
import { AuthError, makeClient } from '../extension/src/data/http.js';
import { chunkString, SYNC_ITEM_LIMIT, saveSection, loadUser, sync, deleteAll, exportAll, importAll } from '../extension/src/lib/storage.js';
import { buildModel, courseNumber, termOf, suggestHidden, guessGradescope, officialTitle } from '../extension/src/lib/model.js';
import { demoCache, demoUserDefaults } from '../extension/src/lib/demo.js';
import { defaultUser } from '../extension/src/lib/storage.js';
import { countDueSoon, countOverdue, streak, onTimeRate, groupTasks } from '../extension/src/lib/tasks.js';
import { importScheme, buildScores, courseGrade, entryStats } from '../extension/src/lib/grades.js';
import { HOUR, DAY, MIN } from '../extension/src/lib/time.js';

const NOW = new Date(2026, 10, 16, 21, 32).getTime();
const ALL = { d3: true, h24: true, h1: true };
const t = (id, due, o = {}) => ({ id, title: id, due, done: false, ...o });

// ------------------------------------------------------------------ notification scheduling
test('notifications: fires each timing once, inside its window', () => {
  const task = t('a', NOW + 3 * DAY - 10 * MIN);          // just crossed the 3-day mark
  let r = N.dueNotifications([task], NOW, ALL, {});
  assert.deepEqual(r.fire.map((f) => f.kind), ['d3']);
  const sent = { [r.fire[0].key]: NOW };
  assert.equal(N.dueNotifications([task], NOW + MIN, ALL, sent).fire.length, 0); // never duplicated
  r = N.dueNotifications([task], task.due - DAY + MIN, ALL, sent);
  assert.deepEqual(r.fire.map((f) => f.kind), ['h24']);
  r = N.dueNotifications([task], task.due - 30 * MIN, ALL, { ...sent, [N.notifKey(task, 'h24')]: 1 });
  assert.deepEqual(r.fire.map((f) => f.kind), ['h1']);
});

test('notifications: nothing for finished or past tasks', () => {
  assert.equal(N.dueNotifications([t('a', NOW + 30 * MIN, { done: true })], NOW, ALL, {}).fire.length, 0);
  assert.equal(N.dueNotifications([t('a', NOW - MIN)], NOW, ALL, {}).fire.length, 0);
});

test('notifications: stale timings are skipped, only the most urgent fires', () => {
  // first seen 40 minutes before the deadline: 3-day and 24-hour reminders are stale
  const task = t('a', NOW + 40 * MIN);
  const r = N.dueNotifications([task], NOW, ALL, {});
  assert.deepEqual(r.fire.map((f) => f.kind), ['h1']);
  assert.deepEqual(r.mark.sort(), [N.notifKey(task, 'd3'), N.notifKey(task, 'h24')].sort());
  // first seen 2 days out: the 3-day reminder is too old to be useful and is not shown
  assert.equal(N.dueNotifications([t('b', NOW + 2 * DAY)], NOW, ALL, {}).fire.length, 0);
});

test('notifications: per-timing settings are respected', () => {
  const task = t('a', NOW + 30 * MIN);
  assert.equal(N.dueNotifications([task], NOW, { d3: true, h24: true, h1: false }, {}).fire.length, 0);
  assert.equal(N.nextNotificationTime([t('b', NOW + 5 * DAY)], NOW, { d3: false, h24: true, h1: true }, {}), NOW + 4 * DAY);
});

test('notifications: a changed due date schedules fresh reminders', () => {
  const a = t('a', NOW + 30 * MIN); const moved = { ...a, due: NOW + 50 * MIN };
  const sent = { [N.notifKey(a, 'h1')]: NOW };
  assert.deepEqual(N.dueNotifications([moved], NOW, ALL, sent).fire.map((f) => f.kind), ['h1']);
});

test('notifications: next alarm time, text, pruning, badge', () => {
  const tasks = [t('a', NOW + 5 * DAY), t('b', NOW + 90 * MIN), t('c', NOW + 2 * HOUR, { done: true })];
  assert.equal(N.nextNotificationTime(tasks, NOW, ALL, {}), NOW + 30 * MIN);
  const txt = N.notificationText({ title: 'Pre-lab 11', due: NOW + 58 * MIN }, 'h1', 'ECE 36200', NOW);
  assert.equal(txt.title, 'ECE 36200 · Pre-lab 11'); assert.match(txt.message, /^Due in 58 min · Mon 10:30 PM$/);
  assert.doesNotMatch(JSON.stringify(txt), /grade|%|score/i); // notifications never include grades
  const pruned = N.pruneSent({ [`x|${NOW - 8 * DAY}|h1`]: 1, [`y|${NOW - DAY}|h1`]: 1 }, NOW);
  assert.deepEqual(Object.keys(pruned), [`y|${NOW - DAY}|h1`]);
  assert.deepEqual(N.badgeState(3, 0), { text: '3', color: '#8E6F3E' });
  assert.equal(N.badgeState(2, 1).color, '#D93025'); assert.equal(N.badgeState(0, 0).text, '');
});

// ------------------------------------------------------------------ HTML sanitization
const win = new JSDOM('<!doctype html><body></body>').window;
const S = makeSanitizer(win);

test('sanitize: scripts, handlers and dangerous URLs never survive', () => {
  const evil = '<p onclick="steal()">Hi <b>there</b><script>alert(1)</script><img src=x onerror=alert(2)><a href="javascript:alert(3)">x</a><iframe src="https://evil.example"></iframe><style>body{display:none}</style></p>';
  const html = S.inlineHtml(evil);
  assert.doesNotMatch(html, /script|onerror|onclick|javascript:|iframe|<img|<a|style/i);
  assert.match(html, /<b>there<\/b>/);
  const frag = S.inlineFragment(evil);
  const host = win.document.createElement('div'); host.appendChild(frag);
  assert.equal(host.querySelectorAll('script,img,a,iframe,style,[onclick]').length, 0);
  assert.equal(host.querySelector('b').textContent, 'there');
});

test('sanitize: mutation-XSS style payloads are neutralized', () => {
  for (const p of ['<svg><script>alert(1)</script></svg>', '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>', '<noscript><p title="</noscript><img src=x onerror=alert(1)>">', '<b style="background:url(javascript:alert(1))">x</b>']) {
    const out = S.inlineHtml(p);
    assert.doesNotMatch(out, /onerror|<script|<img|<svg|javascript:|style=/i, p);
  }
});

test('sanitize: toText returns plain text with entities decoded and no markup', () => {
  assert.equal(S.toText('<p>Quiz 8 covers&nbsp;5.1&ndash;5.3 &amp; more.</p><p>Bring <i>a pencil</i></p><script>x()</script>'), 'Quiz 8 covers 5.1–5.3 & more. Bring a pencil');
  assert.equal(S.toText('&lt;script&gt;alert(1)&lt;/script&gt;'), '<script>alert(1)</script>'); // stays text, never markup
  assert.equal(S.toText(null), '');
});

test('sanitize: DOM-free stripTags for the service worker', () => {
  assert.equal(stripTags('<p>Hello <b>world</b></p><script>bad()</script><!-- c -->&amp;'), 'Hello world &');
});

test('sanitize: URLs, colors and labels', () => {
  assert.equal(trustedUrl('https://purdue.brightspace.com/d2l/home/1'), 'https://purdue.brightspace.com/d2l/home/1');
  assert.equal(trustedUrl('/d2l/le/calendar/5'), 'https://purdue.brightspace.com/d2l/le/calendar/5');
  assert.equal(trustedUrl('https://evil.example/d2l'), null);
  assert.equal(trustedUrl('javascript:alert(1)'), null); assert.equal(trustedUrl(undefined), null);
  assert.equal(trustedUrl('http://purdue.brightspace.com/x'), null);
  assert.equal(userUrl('piazza.com/class'), 'https://piazza.com/class');
  assert.equal(userUrl('javascript:alert(1)'), null); assert.equal(userUrl('data:text/html,x'), null); assert.equal(userUrl(''), null);
  assert.equal(safeColor('#DAAA00'), '#DAAA00'); assert.equal(safeColor('red;background:url(x)'), '#C9C5BC');
  assert.equal(cleanLabel('  My\n\tcourse  name  ', 9), 'My course');
});

// ------------------------------------------------------------------ .ics export
test('ics: only unfinished tasks, nickname in title, link, 1-hour alarm', () => {
  const tasks = [
    { id: 'bs:dropbox:1:2', title: 'HW 11; part, two', due: Date.UTC(2026, 10, 20, 4, 59), url: 'https://purdue.brightspace.com/x', done: false },
    { id: 'done', title: 'Done thing', due: Date.UTC(2026, 10, 21), done: true },
  ];
  const ics = buildIcs(tasks, () => 'MA 26500', Date.UTC(2026, 10, 16));
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/); assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
  assert.match(ics, /SUMMARY:\[MA 26500\] HW 11\\; part\\, two/);
  assert.match(ics, /DTSTART:20261120T045900Z/);
  assert.match(ics, /TRIGGER:-PT1H/);
  assert.match(ics, /DESCRIPTION:Open: https:\/\/purdue\.brightspace\.com\/x/);
  assert.doesNotMatch(ics, /Done thing/);
  assert.ok(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
});

test('ics: folding and escaping', () => {
  const long = 'SUMMARY:' + 'é'.repeat(80);
  const folded = fold(long).split('\r\n');
  assert.ok(folded.length > 1 && folded.slice(1).every((l) => l.startsWith(' ')));
  assert.equal(folded.map((l, i) => (i ? l.slice(1) : l)).join(''), long);
  assert.equal(escapeText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
});

// ------------------------------------------------------------------ Gradescope parsing (hand-written fake HTML)
const DASH = `<html><body><div class="courseList"><h1 class="pageHeading">Course Dashboard</h1>
 <h2 class="courseList--term">Fall 2026</h2>
 <div class="courseList--coursesForTerm">
  <a class="courseBox" href="/courses/1001"><h3 class="courseBox--shortname">ECE 362</h3><div class="courseBox--name">Microprocessors &amp; Interfacing</div><div class="courseBox--assignments">8 assignments</div></a>
  <a class="courseBox" href="/courses/1002"><h3 class="courseBox--shortname">ECE 36800</h3><div class="courseBox--name">Data Structures</div></a>
 </div>
 <h2 class="courseList--term">Spring 2026</h2>
 <div class="courseList--coursesForTerm"><a class="courseBox" href="/courses/900"><h3 class="courseBox--shortname">ENGR 132</h3><div class="courseBox--name">Ideas to Innovation</div></a></div>
</div></body></html>`;
const COURSE = `<table class="table" id="assignments-student-table"><thead><tr><th>Name</th><th>Status</th></tr></thead><tbody>
 <tr role="row"><th class="table--primaryLink" scope="row"><a aria-label="View HW 1" href="/courses/1001/assignments/501/submissions/77">HW 1 &lt;graded&gt;</a></th>
  <td class="submissionStatus"><div class="submissionStatus--score">9.5 / 10.0</div></td>
  <td><div class="submissionTimeChart"><time class="submissionTimeChart--releaseDate" datetime="2026-08-25 20:49:00 -0400">Aug 25</time><time class="submissionTimeChart--dueDate" datetime="2026-09-11 23:59:00 -0400">Sep 11</time></div></td></tr>
 <tr role="row"><th class="table--primaryLink" scope="row"><button class="js-submitAssignment" data-assignment-id="502" type="button">Lab 9 report</button></th>
  <td class="submissionStatus"><div class="submissionStatus--bullet"></div><div class="submissionStatus--text">No Submission</div></td>
  <td><div><time class="submissionTimeChart--releaseDate" datetime="2026-11-01 08:00:00 -0500">Nov 1</time><time class="submissionTimeChart--dueDate" datetime="2026-11-15 23:59:00 -0500">Nov 15</time><br>
   <time aria-label="Late Due Date at November 17" class="submissionTimeChart--dueDate" datetime="2026-11-17 23:59:00 -0500">Late Due Date: Nov 17</time></div></td></tr>
 <tr role="row"><th class="table--primaryLink" scope="row"><a href="/courses/1001/assignments/503">Quiz</a></th>
  <td class="submissionStatus"><div class="submissionStatus--text">Submitted</div></td><td></td></tr>
</tbody></table>`;

test('gradescope: dashboard courses, newest term is current', () => {
  const c = parseDashboard(DASH);
  assert.deepEqual(c.map((x) => [x.id, x.short, x.term, x.current]), [['1001', 'ECE 362', 'Fall 2026', true], ['1002', 'ECE 36800', 'Fall 2026', true], ['900', 'ENGR 132', 'Spring 2026', false]]);
  assert.equal(c[0].name, 'Microprocessors & Interfacing');
});

test('gradescope: assignments table (score, no submission + late date, submitted, no date)', () => {
  const a = parseAssignments(COURSE, '1001');
  assert.equal(a.length, 3);
  assert.deepEqual([a[0].id, a[0].title, a[0].submitted, a[0].lateUntil], ['gs:1001:501', 'HW 1 <graded>', true, null]);
  assert.equal(a[0].due, Date.parse('2026-09-11T23:59:00-04:00'));
  assert.equal(a[0].url, 'https://www.gradescope.com/courses/1001/assignments/501/submissions/77');
  assert.deepEqual([a[1].id, a[1].submitted], ['gs:1001:502', false]);
  assert.equal(a[1].due, Date.parse('2026-11-15T23:59:00-05:00'));
  assert.equal(a[1].lateUntil, Date.parse('2026-11-17T23:59:00-05:00'));
  assert.equal(a[1].url, 'https://www.gradescope.com/courses/1001/assignments/502');
  assert.deepEqual([a[2].submitted, a[2].due], [true, null]);
});

test('gradescope: login page is an auth error, not a crash', () => {
  assert.throws(() => parseDashboard('<html><body><form id="new_session" action="/login"><input name="session[email]"></form></body></html>'), AuthError);
  assert.deepEqual(parseAssignments('<html><body><p>No table here</p></body></html>', '1'), []);
  assert.equal(parseGsDate('2026-09-11 23:59:00 -0400'), Date.parse('2026-09-12T03:59:00Z'));
  assert.equal(parseGsDate('nonsense'), null);
});

test('minihtml: tolerant of broken markup, never treats scripts as content', () => {
  const d = parseHtml('<div class="a b"><p>one<br>two</p><script>var x = "<p class=\\"a\\">no</p>";</script><p class=a>three</div><p id="x" data-k=\'v\'>four');
  assert.deepEqual(d.queryAll('div.a p').map((p) => p.text), ['one two', 'three']);
  assert.equal(d.query('#x').attr('data-k'), 'v');
  assert.equal(d.query('div.b').text, 'one two three');
  assert.equal(d.queryAll('p.a').length, 1);
});

// ------------------------------------------------------------------ Brightspace normalizing (hand-written fake payloads)
test('brightspace: calendar events', () => {
  const due = normalizeEvent('7', { CalendarEventId: 1, Title: 'HW 11 - Due', StartDateTime: '2026-11-20T04:59:00.000Z', EndDateTime: '2026-11-20T04:59:00.000Z', AssociatedEntity: { AssociatedEntityType: 'D2L.LE.Dropbox.Dropbox', AssociatedEntityId: 42, Link: 'https://purdue.brightspace.com/d2l/lms/dropbox/x' } });
  assert.deepEqual([due.type, due.title, due.assoc], ['assignment', 'HW 11', { kind: 'dropbox', id: 42 }]);
  assert.equal(normalizeEvent('7', { CalendarEventId: 2, Title: 'Quiz 3 - Available', StartDateTime: '2026-11-20T04:59:00.000Z' }), null);
  const exam = normalizeEvent('7', { CalendarEventId: 3, Title: 'Midterm 2', StartDateTime: '2026-11-20T01:00:00.000Z', EndDateTime: '2026-11-20T03:00:00.000Z', CalendarEventViewUrl: 'https://evil.example/phish' });
  assert.equal(exam.type, 'exam'); assert.equal(exam.due, Date.parse('2026-11-20T01:00:00.000Z'));
  assert.equal(exam.url, 'https://purdue.brightspace.com/d2l/le/calendar/7'); // untrusted link replaced
});

test('brightspace: assignments, late windows, grades, announcements', () => {
  const f = normalizeDropbox('7', { Id: 5, Name: 'Lab', DueDate: '2026-11-16T04:59:00.000Z', Availability: { EndDate: '2026-11-18T04:59:00.000Z' }, GradeItemId: 9 }, { 9: { num: 8, den: 10 } });
  assert.equal(f.submitted, true); assert.equal(f.lateUntil, Date.parse('2026-11-18T04:59:00.000Z'));
  assert.equal(normalizeDropbox('7', { Id: 6, Name: 'Lab', DueDate: null, Availability: null, GradeItemId: 9 }, { 9: { num: 0, den: 10 } }).submitted, false);
  const g = normalizeGrades({
    objects: [{ Id: 9, Name: 'Lab 1', MaxPoints: 10, CategoryId: 3, GradeType: 'Numeric', Weight: 5 }, { Id: 10, Name: 'Notes', MaxPoints: 0, GradeType: 'Text' }, { Id: 11, Name: 'Hidden', MaxPoints: 5, GradeType: 'Numeric', IsHidden: true }],
    categories: [{ Id: 3, Name: 'Labs', Weight: 25, NumberOfLowestToDrop: 1 }],
    values: [{ GradeObjectIdentifier: '9', GradeObjectType: 1, PointsNumerator: 0, PointsDenominator: 10 }, { GradeObjectIdentifier: '3', GradeObjectType: 9, PointsNumerator: 5, PointsDenominator: 10 }],
    final: null,
  });
  assert.deepEqual(g.items.map((i) => i.id), ['9']); assert.deepEqual(g.values, { 9: { num: 0, den: 10 } });
  assert.equal(g.weighted, true); assert.equal(g.categories[0].drop, 1);
  assert.equal(normalizeNews('7', { Id: 1, Title: 'x', IsHidden: true }), null);
  assert.equal(normalizeNews('7', { Id: 1, Title: 'Hi', Body: { Html: '<p>x</p>' }, StartDate: '2026-11-16T00:00:00.000Z' }).url, 'https://purdue.brightspace.com/d2l/le/news/7/1/view');
});

test('http client: only our two hosts, login bounces become AuthError', async () => {
  const mk = (res) => makeClient({ delayMs: 0, fetchImpl: async (url) => ({ ok: (res.status || 200) < 400, status: res.status || 200, url: res.url || url, headers: { get: () => res.type || 'application/json' }, text: async () => res.body || '{}' }) });
  await assert.rejects(mk({}).json('https://evil.example/x'), /Blocked request/);
  await assert.rejects(mk({}).json('http://purdue.brightspace.com/x'), /Blocked request/);
  await assert.rejects(mk({ status: 401 }).json('https://purdue.brightspace.com/d2l/api/x'), AuthError);
  await assert.rejects(mk({ url: 'https://purdue.brightspace.com/d2l/login?target=x', type: 'text/html', body: '<html>' }).json('https://purdue.brightspace.com/d2l/api/x'), AuthError);
  await assert.rejects(mk({ url: 'https://sso.purdue.edu/idp/login', type: 'text/html' }).html('https://www.gradescope.com/'), AuthError);
  await assert.rejects(mk({ status: 403 }).json('https://purdue.brightspace.com/d2l/api/x'), (e) => e.status === 403 && !(e instanceof AuthError));
  assert.deepEqual(await mk({ body: '{"a":1}' }).json('https://purdue.brightspace.com/d2l/api/x'), { a: 1 });
});

// ------------------------------------------------------------------ storage
test('storage: chunks respect the per-item sync quota, even with heavy escaping', () => {
  const s = JSON.stringify({ a: '"quoted" \\ é😀'.repeat(3000) });
  const chunks = chunkString(s);
  assert.equal(chunks.join(''), s);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(new TextEncoder().encode(JSON.stringify(c)).length + 16 <= SYNC_ITEM_LIMIT);
});

test('storage: sections round-trip through chunked sync; oversize falls back to local with a warning', async () => {
  await deleteAll();
  const u = defaultUser(); u.courses.byId = { 1: { nick: 'ECE 36200', color: '#DAAA00' } }; u.tasks.manual = [{ id: 'm1', title: 'x'.repeat(9000), courseId: 'me', due: NOW, prio: 2 }];
  assert.equal((await saveSection('courses', u.courses)).where, 'sync');
  assert.equal((await saveSection('tasks', u.tasks)).where, 'sync');
  const stored = await sync.get(null);
  assert.ok(stored['tasks#n'] >= 2);
  let back = await loadUser();
  assert.equal(back.courses.byId[1].nick, 'ECE 36200'); assert.equal(back.tasks.manual[0].title.length, 9000);
  const big = { huge: 'y'.repeat(120000) };
  const r = await saveSection('grades', big);
  assert.equal(r.where, 'local'); assert.match(r.warning, /this device only/);
  back = await loadUser(); assert.equal(back.grades.huge.length, 120000);
  const dump = await exportAll();
  await deleteAll(); assert.deepEqual((await loadUser()).courses.byId, {});
  await importAll(dump); assert.equal((await loadUser()).courses.byId[1].nick, 'ECE 36200');
  await assert.rejects(importAll({ nope: true }), /Not a BoilerBoard export/);
  await deleteAll();
});

// ------------------------------------------------------------------ model + demo mode
test('model helpers: course numbers, terms, hiding suggestions, Gradescope matching', () => {
  assert.equal(courseNumber('Fall 2026 ECE 36200-001 LEC'), 'ECE 36200');
  assert.equal(courseNumber('Student Success Training'), null);
  assert.deepEqual([termOf('Fall 2026 MA 26500').rank > termOf('Spring 2026 MA 26100').rank, termOf('Honor Pledge')], [true, null]);
  assert.equal(officialTitle('Fall 2026 ECE 36200 - Microprocessor Systems'), 'Microprocessor Systems');
  assert.equal(officialTitle('Fall 2026 ECE 33700-010 LEC - Merge'), 'Fall 2026 ECE 33700-010 LEC - Merge'); // nothing descriptive left: show the full name
  assert.equal(suggestHidden({ name: 'Spring 2026 ENGR 13200', active: true }, NOW), 'past semester');
  assert.equal(suggestHidden({ name: 'Fall 2026 ECE 36200', active: true, end: NOW + DAY }, NOW), null);
  assert.equal(suggestHidden({ name: 'Academic Integrity Training', active: true }, NOW), 'not a course');
  const gs = [{ id: 'a', short: 'ECE 362', name: 'Micro' }, { id: 'b', short: 'ECE 36800', name: 'DS' }, { id: 'c', short: 'MA 362', name: 'x' }];
  assert.equal(guessGradescope({ name: 'Fall 2026 ECE 36200 - M' }, gs).id, 'a');
  assert.equal(guessGradescope({ name: 'Fall 2026 ECE 36800' }, gs).id, 'b');
  assert.equal(guessGradescope({ name: 'Fall 2026 COM 21700' }, gs), null);
  // Gradescope courses linked from Brightspace are named by their code
  const linked = [{ id: 'x', short: 'wl.202710.MA.26600.890', name: 'Fall 2026 MA 26600' }, { id: 'y', short: 'wl.202710.ECE.36200.001', name: 'wl.202710.ECE.36200.001' }];
  assert.equal(guessGradescope({ name: 'Fall 2026 ECE 36200-001 LEC', code: 'wl.202710.ECE.36200.001' }, linked).id, 'y');
  assert.equal(guessGradescope({ name: 'Fall 2026 MA 26600 - Merge' }, linked).id, 'x');
});

test('demo mode: 5 courses, every task type, late window, zeros, announcements — all fake', () => {
  const user = { ...defaultUser(), ...demoUserDefaults(NOW) };
  const m = buildModel({ cache: demoCache(NOW), user, now: NOW });
  assert.equal(m.firstName, 'Alex');
  assert.equal(m.courses.length, 5); assert.equal(m.hiddenCourses.length, 1);
  assert.deepEqual(m.courses.map((c) => c.nick), ['ECE 36200', 'ECE 36800', 'ECE 33700', 'MA 26500', 'COM 21700']);
  assert.equal(m.courses[0].links[0][0], 'Gradescope'); // matched Gradescope course link is added automatically
  const types = new Set(m.tasks.map((x) => x.type));
  for (const k of ['assignment', 'quiz', 'exam', 'discussion', 'event', 'manual']) assert.ok(types.has(k), k);
  assert.ok(m.tasks.some((x) => x.source === 'GS')); assert.ok(m.tasks.some((x) => x.source === 'M'));
  assert.equal(m.tasks.filter((x) => x.title.startsWith('HW 11')).length, 1); // calendar duplicate removed
  const late = m.tasks.find((x) => x.title === 'Lab 9 report');
  assert.ok(late.lateUntil > NOW && late.due < NOW && !late.done && late.prio === 3);
  assert.equal(countOverdue(m.tasks, NOW), 1);
  assert.equal(countDueSoon(m.tasks, NOW), 4);
  assert.equal(streak(m.tasks, NOW).days, 13);
  assert.ok(onTimeRate(m.tasks, NOW) >= 90);
  const g = groupTasks(m.tasks, NOW);
  assert.deepEqual(g.Overdue.map((x) => x.title), ['Lab 9 report']);
  assert.equal(g.Today[0].title, 'Pre-lab 11');
  assert.equal(m.announcements.length, 4); assert.deepEqual(m.announcements.map((a) => a.read), [false, false, true, true]);
  // the neglected gradebook: Brightspace shows far less than the real grade
  const bs = m.grades['217']; const scheme = importScheme(bs); const scores = buildScores(scheme, bs.values, user.grades['217'].entries);
  assert.ok(courseGrade(scheme, scores, 'cur') - courseGrade(scheme, scores, 'bs') > 30);
  assert.deepEqual(entryStats(scheme, scores), { mine: 4, zeros: 1 });
});

test('model: my manual override wins over auto-detection; hidden courses drop out', () => {
  const user = { ...defaultUser(), ...demoUserDefaults(NOW) };
  const cache = demoCache(NOW);
  const auto = buildModel({ cache, user, now: NOW }).tasks.find((x) => x.title === 'Quiz 7');
  assert.deepEqual([auto.done, auto.auto], [true, true]);
  user.tasks.ov[auto.id] = { d: 0 };
  const off = buildModel({ cache, user, now: NOW }).tasks.find((x) => x.title === 'Quiz 7');
  assert.deepEqual([off.done, off.auto], [false, false]);
  user.courses.byId['265'] = { hidden: true };
  const m = buildModel({ cache, user, now: NOW });
  assert.equal(m.courses.length, 4); assert.ok(!m.tasks.some((x) => x.courseId === '265')); assert.ok(!m.announcements.some((a) => a.courseId === '265'));
  user.courses.byId['132'] = { hidden: false, nick: '<img src=x onerror=1>'.repeat(3), color: 'javascript:1' };
  const shown = buildModel({ cache, user, now: NOW }).courses.find((c) => c.id === '132');
  assert.ok(shown.nick.length <= 24); assert.match(shown.color, /^#[0-9A-F]{6}$/i);
});

test('normalizeGrades keeps the gradebook type only when it is a known value', () => {
  assert.equal(normalizeGrades({ objects: [], setup: { GradingSystem: 'Points' } }).system, 'Points');
  assert.equal(normalizeGrades({ objects: [], setup: { GradingSystem: '<b>x</b>' } }).system, null);
  assert.equal(normalizeGrades({ objects: [] }).system, null);
});

test('exam location and seat: shown on exams only, cleaned, exported to the calendar file', () => {
  const user = { ...defaultUser(), ...demoUserDefaults(NOW) };
  const due = NOW + 5 * 24 * 3600 * 1000;
  user.tasks.manual.push({ id: 'm:ex', title: 'Final', courseId: 'me', due, prio: 3, exam: true }, { id: 'm:task', title: 'Chore', courseId: 'me', due, prio: 2 });
  user.tasks.ov['m:ex'] = { l: 'ELLT 116', s: 'K14' };
  user.tasks.ov['m:task'] = { l: 'ELLT 116' };
  const m = buildModel({ cache: demoCache(NOW), user, now: NOW });
  const ex = m.tasks.find((t) => t.id === 'm:ex');
  assert.equal(ex.type, 'exam'); assert.equal(ex.loc, 'ELLT 116'); assert.equal(ex.seat, 'K14');
  assert.equal(m.tasks.find((t) => t.id === 'm:task').loc, undefined);
  const ics = buildIcs([ex], () => 'Personal', NOW);
  assert.match(ics, /LOCATION:ELLT 116 · Seat K14/);
});

test('sidebar shortcut: Ctrl+B on Windows, Cmd+B (or Ctrl+B) on Mac, never while typing', async () => {
  const { isSidebarShortcut, isTyping, shortcutLabel, isMacPlatform } = await import('../extension/src/lib/shortcut.js');
  const k = (o) => ({ key: 'b', code: 'KeyB', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, ...o });
  assert.equal(isSidebarShortcut(k({ ctrlKey: true }), false), true);
  assert.equal(isSidebarShortcut(k({ metaKey: true }), false), false);
  assert.equal(isSidebarShortcut(k({ metaKey: true }), true), true);
  assert.equal(isSidebarShortcut(k({ ctrlKey: true }), true), true);
  assert.equal(isSidebarShortcut(k({ ctrlKey: true, shiftKey: true }), false), false); // Chrome's bookmarks bar
  assert.equal(isSidebarShortcut(k({ ctrlKey: true, key: 'B', code: 'KeyB' }), false), true);
  assert.equal(isSidebarShortcut(k({}), false), false);
  assert.equal(isSidebarShortcut(k({ ctrlKey: true, repeat: true }), false), false);
  const el = (tag, extra = {}) => ({ nodeType: 1, tagName: tag.toUpperCase(), getAttribute: (a) => extra[a] ?? null, ...extra });
  assert.equal(isTyping([el('input', { type: 'text' }), el('body')]), true);
  assert.equal(isTyping([el('input', { type: 'checkbox' })]), false);
  assert.equal(isTyping([el('div', { isContentEditable: true })]), true);
  assert.equal(isTyping([el('div', { role: 'textbox' })]), true);
  assert.equal(isTyping([el('button'), el('body')]), false);
  assert.equal(shortcutLabel(true), '⌘B'); assert.equal(shortcutLabel(false), 'Ctrl+B');
  assert.equal(isMacPlatform({ platform: 'MacIntel' }), true); assert.equal(isMacPlatform({ platform: 'Win32' }), false);
});
