// Demo mode: realistic but 100% FAKE data, generated relative to "now" so the dashboard
// always looks alive. Nothing here came from a real account. It produces the same shapes
// the real sync layer stores, so every feature works without logging in.
import { startOfDay, addDays, HOUR, DAY } from './time.js';

const COURSES = [
  { id: '362', num: 'ECE 36200', title: 'Microprocessor Systems & Interfacing', color: '#DAAA00', gs: ['9362', 'ECE 362'],
    links: [['Piazza', 'https://piazza.com'], ['Lab manual', 'https://example.com/ece362/labs']],
    cats: [['Pre-labs', 10, 2, [100, 100, 90, 80, 100, 100, 95, 100, 100, null, null, null]], ['Labs', 25, 0, [95, 98, 100, 92, 96, 100, 90, null, null]], ['Homework', 15, 0, [90, 88, 94, null]], ['Midterm 1', 15, 0, [86]], ['Midterm 2', 15, 0, [null]], ['Final', 20, 0, [null]]] },
  { id: '368', num: 'ECE 36800', title: 'Data Structures', color: '#4FA3F7', gs: ['9368', 'ECE 36800'],
    links: [['Ed', 'https://edstem.org'], ['Syllabus', 'https://example.com/ece368/syllabus']],
    cats: [['Homework', 20, 1, [92, 85, 100, 78, 95, 88, null, null]], ['Labs', 15, 0, [100, 95, 90, 100, 85, null]], ['Projects', 30, 0, [88, 82, 91, null, null]], ['Midterms', 20, 0, [84, 79]], ['Final', 15, 0, [null]]] },
  { id: '337', num: 'ECE 33700', title: 'ASIC Design Laboratory', color: '#E5534B', gs: ['9337', 'ECE 337'],
    links: [['Lab site', 'https://example.com/ece337']],
    cats: [['Labs', 50, 0, [96, 94, 98, 92, 95, 97, null, null, null]], ['Final project', 30, 0, [null]], ['Quizzes', 20, 1, [90, 85, 100, 95, 88, null]]] },
  { id: '265', num: 'MA 26500', title: 'Linear Algebra', color: '#3FB68B', gs: null,
    links: [['WebAssign', 'https://example.com/webassign'], ['Syllabus', 'https://example.com/ma265/syllabus']],
    cats: [['Homework', 15, 2, [85, 90, 70, 95, 80, 88, 75, null, null]], ['Quizzes', 15, 1, [80, 75, 90, 70, 85, null]], ['Exam 1', 20, 0, [78]], ['Exam 2', 20, 0, [84]], ['Final', 30, 0, [null]]] },
  // The professor has not kept this gradebook up to date: several items are posted as 0.
  { id: '217', num: 'COM 21700', title: 'Science Writing & Presentation', color: '#A77BF3', gs: null,
    links: [['Syllabus', 'https://example.com/com217/syllabus']],
    cats: [['Speeches', 40, 0, [96, 0, null]], ['Writing', 30, 0, [0, 0, null]], ['Participation', 10, 0, [100]], ['Discussions', 20, 0, [100, 0, 0, 95, null]]] },
];
// My entered scores in COM 21700: [category index, item index, score]
const MY_SCORES = [[0, 1, 94], [1, 0, 95], [1, 1, 92], [3, 1, 100]];
// What the professor "posts" when you press the demo button: [category, item, score]
const PROF_UPDATE = [[0, 1, 97], [1, 0, 96], [1, 1, 90], [3, 1, 100], [3, 2, 100]];

const BS = 'https://purdue.brightspace.com';
const GSO = 'https://www.gradescope.com';
const singular = (s) => s.replace(/s$/, '').replace(/zze$/, 'z');
const gradeId = (cid, ci, i) => `${cid}${String(ci + 1).padStart(2, '0')}${String(i + 1).padStart(2, '0')}`;

/** Demo source data in the same shape the real sync stores. `flags.profPosted` applies the fake gradebook update. */
export function demoCache(now, flags = {}) {
  const T = startOfDay(now);
  const at = (dayOffset, h = 23, m = 59) => addDays(T, dayOffset) + h * HOUR + m * 60000;
  const term = (() => { const d = new Date(now); const mo = d.getMonth(); return `${mo <= 4 ? 'Spring' : mo <= 6 ? 'Summer' : 'Fall'} ${d.getFullYear()}`; })();
  const pastTerm = (() => { const d = new Date(now); return `${d.getMonth() <= 4 ? 'Fall' : 'Spring'} ${d.getMonth() <= 4 ? d.getFullYear() - 1 : d.getFullYear()}`; })();

  const courses = COURSES.map((c) => ({ id: c.id, name: `${term} ${c.num} - ${c.title}`, code: `demo.${c.num.replace(' ', '.')}.001`, active: true, start: T - 90 * DAY, end: T + 40 * DAY, url: `${BS}/d2l/home/${c.id}` }));
  courses.push({ id: '132', name: `${pastTerm} ENGR 13200 - Transforming Ideas to Innovation II`, code: 'demo.ENGR.13200.004', active: true, start: T - 300 * DAY, end: T - 180 * DAY, url: `${BS}/d2l/home/132` });

  let n = 0;
  const bsItem = (courseId, title, type, due, extra = {}) => {
    const kind = type === 'assignment' ? 'dropbox' : type === 'quiz' ? 'quiz' : type === 'discussion' ? 'discussion' : 'event';
    const id = ++n;
    const url = kind === 'dropbox' ? `${BS}/d2l/lms/dropbox/user/folder_submit_files.d2l?db=${id}&ou=${courseId}`
      : kind === 'quiz' ? `${BS}/d2l/lms/quizzing/user/quiz_summary.d2l?qi=${id}&ou=${courseId}`
        : kind === 'discussion' ? `${BS}/d2l/le/${courseId}/discussions/topics/${id}/View` : `${BS}/d2l/le/calendar/${courseId}`;
    return { id: `bs:${kind}:${courseId}:${id}`, type, courseId, title, due, lateUntil: null, url, submitted: due < now && type !== 'exam' && type !== 'event', entity: { kind, id }, ...extra };
  };
  const gsItem = (courseId, title, due, extra = {}) => {
    const g = COURSES.find((c) => c.id === courseId).gs[0]; const id = ++n;
    return { id: `gs:${g}:${id}`, gsCourseId: g, type: 'assignment', title, due, lateUntil: null, url: `${GSO}/courses/${g}/assignments/${id}`, submitted: due < now, ...extra };
  };

  const bsItems = [
    bsItem('265', 'Quiz 7', 'quiz', at(0, 8, 0)),
    bsItem('337', 'Reading quiz 9', 'quiz', at(0, 9, 0)),
    bsItem('217', 'Peer review 3', 'discussion', at(0, 12, 0)),
    bsItem('362', 'Pre-lab 11', 'quiz', at(0, 23, 59)),
    bsItem('265', 'Quiz 8', 'quiz', at(1, 10, 0)),
    bsItem('217', 'Persuasive speech outline', 'discussion', at(2, 17, 0)),
    bsItem('362', 'Midterm 2', 'exam', at(3, 20, 0)),
    bsItem('265', 'HW 11', 'assignment', at(3, 23, 59)),
    bsItem('217', 'Discussion: data visualization', 'discussion', at(4, 23, 59)),
    bsItem('265', 'HW 12', 'assignment', at(8, 23, 59)),
    bsItem('217', 'Final speech', 'event', at(18, 9, 30)),
    bsItem('337', 'Final project demo', 'event', at(23, 14, 0)),
    // history, so the streak and on-time rate have something to count
    bsItem('265', 'HW 10', 'assignment', at(-4)), bsItem('265', 'Quiz 6', 'quiz', at(-6, 10, 0)),
    bsItem('217', 'Informative speech reflection', 'discussion', at(-8)), bsItem('362', 'Pre-lab 10', 'quiz', at(-7)),
    bsItem('265', 'HW 9', 'assignment', at(-11)), bsItem('337', 'Reading quiz 8', 'quiz', at(-9, 9, 0)),
    bsItem('265', 'HW 8', 'assignment', at(-13), { submitted: false }), // the one missed deadline
    bsItem('362', 'Pre-lab 9', 'quiz', at(-14)), bsItem('217', 'Peer review 2', 'discussion', at(-16, 12, 0)),
    bsItem('265', 'Quiz 5', 'quiz', at(-18, 10, 0)), bsItem('362', 'Pre-lab 8', 'quiz', at(-21)),
  ];
  // A Brightspace calendar copy of an assignment: must be de-duplicated away.
  const hw11 = bsItems.find((i) => i.title === 'HW 11');
  bsItems.push({ id: 'bs:cal:265:900', type: 'event', courseId: '265', title: 'HW 11 - Due', due: hw11.due, lateUntil: null, url: `${BS}/d2l/le/calendar/265`, submitted: false, assoc: { kind: 'dropbox', id: hw11.entity.id } });

  const gsItems = [
    // past due, but the late window is still open: must not count as missed yet
    gsItem('368', 'Lab 9 report', at(-1, 23, 59), { lateUntil: at(1, 23, 59), submitted: false }),
    gsItem('362', 'Lab 10 checkoff', at(0, 17, 0)),
    gsItem('337', 'HW 10', at(1, 23, 59)),
    gsItem('368', 'Project 4 milestone', at(2, 23, 59)),
    gsItem('368', 'HW 9', at(5, 23, 59)),
    gsItem('337', 'Lab 8 write-up', at(6, 23, 59)),
    gsItem('368', 'Project 5', at(15, 23, 59)),
    gsItem('368', 'HW 8', at(-5)), gsItem('362', 'Lab 9 checkoff', at(-7, 17, 0)), gsItem('337', 'HW 9', at(-6)),
    gsItem('368', 'Project 3', at(-10)), gsItem('337', 'Lab 7 write-up', at(-12)), gsItem('362', 'Lab 8 checkoff', at(-14, 17, 0)),
    gsItem('368', 'HW 7', at(-17)), gsItem('337', 'HW 8', at(-20)),
  ];

  const announcements = [
    { id: 'bs:news:362:1', courseId: '362', title: 'Midterm 2 room + allowed materials', date: now - 2 * HOUR,
      html: '<p>Midterm 2 is <strong>Thursday at 8 PM</strong> in ELLT 116. One double-sided handwritten note sheet allowed. Practice exam solutions are posted under Content → Exams.</p>' },
    { id: 'bs:news:368:2', courseId: '368', title: 'Lab 9 late window extended', date: now - 5 * HOUR,
      html: '<p>Because of the Gradescope outage Sunday night, Lab 9 late submissions are accepted until <em>tomorrow 11:59 PM</em> with no penalty.</p><script>/* demo: scripts in announcements are always stripped */</script>' },
    { id: 'bs:news:265:3', courseId: '265', title: 'Office hours moved this week', date: at(-1, 15, 10),
      html: '<p>Wednesday office hours move to MATH 215 from 3–5 PM. Quiz 8 covers sections 5.1–5.3.</p>' },
    { id: 'bs:news:337:4', courseId: '337', title: 'Final project teams due Friday', date: at(-2, 10, 5),
      html: '<p>Submit your team of two through the Brightspace group signup by Friday. Unmatched students will be paired randomly.</p>' },
  ].map((a) => ({ ...a, url: `${BS}/d2l/le/news/${a.courseId}/${a.id.split(':').pop()}/view` }));

  const grades = {};
  for (const c of COURSES) {
    const categories = []; const items = []; const values = {};
    c.cats.forEach(([name, weight, drop, scores], ci) => {
      categories.push({ id: `${c.id}c${ci}`, name, weight, drop, maxPoints: scores.length * 100 });
      scores.forEach((s, i) => {
        const id = gradeId(c.id, ci, i);
        items.push({ id, name: scores.length === 1 ? name : `${singular(name)} ${i + 1}`, max: 100, categoryId: `${c.id}c${ci}`, bonus: false, excluded: false });
        let v = s;
        if (flags.profPosted && c.id === '217') { const u = PROF_UPDATE.find(([a, b]) => a === ci && b === i); if (u) v = u[2]; }
        if (v !== null) values[id] = { num: v, den: 100 };
      });
    });
    grades[c.id] = { categories, items, values, weighted: true, final: null, fetchedAt: now };
  }

  const fresh = now - 4 * 60000;
  return {
    bs: { lastSuccess: fresh, staleSince: null, needsLogin: false, fetchMode: 'demo', user: { firstName: 'Alex' }, courses, items: bsItems, announcements, grades },
    gs: { lastSuccess: fresh, staleSince: null, needsLogin: false, fetchMode: 'demo',
      courses: COURSES.filter((c) => c.gs).map((c) => ({ id: c.gs[0], short: c.gs[1], name: c.title, term, current: true })), items: gsItems },
  };
}

/** The demo's starting "my edits": colors, quick links, priorities, a manual task, entered scores. */
export function demoUserDefaults(now = Date.now()) {
  const T = startOfDay(now);
  const cache = demoCache(now);
  const byTitle = (t) => [...cache.bs.items, ...cache.gs.items].find((i) => i.title === t)?.id;
  const ov = {};
  for (const t of ['Lab 9 report', 'Pre-lab 11', 'Project 4 milestone', 'Midterm 2', 'Final speech', 'Final project demo']) ov[byTitle(t)] = { p: 3 };
  for (const t of ['Persuasive speech outline', 'Discussion: data visualization']) ov[byTitle(t)] = { p: 1 };
  const entries = {};
  for (const [ci, i, v] of MY_SCORES) entries[`bs-${gradeId('217', ci, i)}`] = { me: v, bsAtEntry: 0 };
  return {
    courses: {
      byId: Object.fromEntries(COURSES.map((c) => [c.id, { color: c.color, links: c.links }])),
      order: COURSES.map((c) => c.id),
    },
    tasks: {
      manual: [{ id: 'm:demo1', title: 'Email study-abroad housing office', courseId: 'me', due: addDays(T, 4) + 17 * HOUR, prio: 3 }],
      ov, read: ['bs:news:265:3', 'bs:news:337:4'],
    },
    grades: { 217: { entries } },
  };
}

export const DEMO_PROF_COURSE = '217';
