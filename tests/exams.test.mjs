import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSchedule, roomOf, termCode } from '../scripts/build-exam-schedule.mjs';
import { scheduleExams, parseSectionCode, parseCourseCode } from '../extension/src/lib/exams.js';
import { EXAM_SCHEDULE } from '../extension/src/lib/exam-schedule-data.js';
import { buildModel } from '../extension/src/lib/model.js';
import { defaultUser } from '../extension/src/lib/storage.js';

// A made-up schedule in the real layout (fake courses, CRNs and rooms).
const SAMPLE = `
UniTime 4.9.46 (Purdue)                 SCHEDULE BY COURSE                                                                    EVENING

Mon 11/16, 2026                                                                   Fall 2026 (PWL)

=====================================================================================================================================

Subject Course Section Meeting Times    Enrl Date And Time             Room       Cap ExCap

------- -------- ---------- ----------------------------------- ----- ------------------------------ ----------- ----- -----

ZZZ  10100                              300 Wed 10/07 08:00p - 10:00p  BHEE 170   170 87

                                                                       ME 1061 158 85

                                        300 Mon 11/09 06:30p - 07:30p  Hiler Thtr 329 177
                                                                       WTHR 320
                                                                                    91 50

     20200 11111-001 TR  7:30a - 8:45a  112 Thu 10/29 08:00p - 10:00p  PHYS 114   276 156

                 22222-002 MWF 1:30p - 2:20p   92 Tue 11/24 08:00p - 09:00p   MATH 175   180 100

                                                Page 1                                                                      ZZZ
UniTime 4.9.46 (Purdue)                 SCHEDULE BY COURSE                                                                    EVENING

Mon 11/16, 2026                                                                   Fall 2026 (PWL)

------- -------- ---------- ----------------------------------- ----- ------------------------------ ----------- ----- -----

ZZZ   30300      33333-004* MWF 10:30a - 11:20a  33 Thu 12/03 08:00p - 10:00p   RAWL 1086 136 68
      40400      44444-LE1*                      19
w/YY

30500 55555-001 MWF 7:30a - 8:20a              56 Thu 10/01 08:00p - 09:30p   WTHR 200  486 264
`;

test('schedule converter: courses, sections, wrapped rooms, cross-lists, page breaks', () => {
  const s = parseSchedule(SAMPLE);
  assert.equal(s.term, '202710'); assert.equal(s.label, 'Fall 2026'); assert.equal(s.asOf, 'Mon 11/16, 2026');
  assert.deepEqual(s.exams.map((e) => [e.subj, e.course, e.sections.map((x) => x.join('-')).join(','), e.start, e.end, e.rooms.join('|')]), [
    ['ZZZ', '10100', '', '2026-10-07T20:00', '22:00', 'BHEE 170|ME 1061'],
    ['ZZZ', '10100', '', '2026-11-09T18:30', '19:30', 'Hiler Thtr|WTHR 320'],
    ['ZZZ', '20200', '11111-001', '2026-10-29T20:00', '22:00', 'PHYS 114'],
    ['ZZZ', '20200', '22222-002', '2026-11-24T20:00', '21:00', 'MATH 175'],
    ['ZZZ', '30300', '33333-004,44444-LE1', '2026-12-03T20:00', '22:00', 'RAWL 1086'],
    ['ZZZ', '30500', '55555-001', '2026-10-01T20:00', '21:30', 'WTHR 200'],
  ]);
  assert.equal(roomOf('91 50'), null); assert.equal(roomOf('Loeb Plyhs 1016 508'), 'Loeb Plyhs');
  assert.equal(termCode('Spring', 2027), '202720'); assert.equal(termCode('Summer', 2027), '202730');
  assert.throws(() => parseSchedule('nothing here'));
});

const FINALS = `
UniTime 4.9.46 (Purdue)                        SCHEDULE BY COURSE                                                             FINAL

Mon 11/16, 2026                                                                          Fall 2026 (PWL)

ZZZ  10100                                     300 Thu 12/17 10:30a - 12:30p  Hiler Thtr 329 177

     20200 11111-001 TR        7:30a - 8:45a   112 Thu 12/17 01:00p - 03:00p  SMTH 108   205 115

     29900 30360-005 T         10:30a - 11:20a 10/27 - 12/08 108              "INSTR_OFFC"

(ZZZ Continued)

     30500 55555-001 MWF 7:30a - 8:20a         56 Fri 12/18 07:00p - 09:00p  SYNC ONLINE
`;

test('final exam schedule: marked as finals, office-held finals skipped, merges with the evening one', async () => {
  const { mergeSchedules } = await import('../scripts/build-exam-schedule.mjs');
  const f = parseSchedule(FINALS);
  assert.equal(f.kind, 'final'); assert.equal(parseSchedule(SAMPLE).kind, 'evening');
  assert.deepEqual(f.exams.map((e) => [e.course, e.sections.map((x) => x[0]).join(','), e.start, e.rooms.join('|'), e.kind]), [
    ['10100', '', '2026-12-17T10:30', 'Hiler Thtr', 'final'],
    ['20200', '11111', '2026-12-17T13:00', 'SMTH 108', 'final'],
    ['30500', '55555', '2026-12-18T19:00', 'SYNC ONLINE', 'final'],
  ]);
  const m = mergeSchedules([parseSchedule(SAMPLE), f]);
  assert.equal(m.exams.length, 9); assert.deepEqual(m.kinds, ['evening', 'final']);
  assert.throws(() => mergeSchedules([f, { ...f, term: '202720' }]));
});

test('model: finals are labeled "Final exam" and do not change evening exam numbering', () => {
  const s = mergeSchedules0();
  const now = at('2026-11-14T12:00');
  const cache = { bs: { courses: [{ id: '1', code: 'wl.202710.ZZZ.10100.007', name: 'Fall 2026 ZZZ 10100-007 LEC', active: true }], sections: [], items: [] }, gs: {} };
  const t = buildModel({ cache, user: defaultUser(), now, schedule: s }).tasks.filter((x) => x.type === 'exam').map((x) => x.title);
  assert.deepEqual(t, ['Evening exam 2 of 2', 'Final exam']);
});
function mergeSchedules0() {
  const ev = parseSchedule(SAMPLE); const fi = parseSchedule(FINALS);
  return { term: ev.term, exams: [...ev.exams, ...fi.exams].map((e) => [e.subj, e.course, e.sections, e.start, e.end, e.rooms, e.kind]) };
}

test('course and section codes', () => {
  assert.deepEqual(parseSectionCode('wl.202710.ZZZ.20200.002.22222'), { term: '202710', subj: 'ZZZ', num: '20200', sec: '002', crn: '22222' });
  assert.equal(parseSectionCode('wl.202710.ZZZ.20200.002'), null);
  assert.deepEqual(parseCourseCode('wl.202710.ZZZ.20200.001'), { term: '202710', subj: 'ZZZ', num: '20200', sec: '001' });
  assert.equal(parseCourseCode('wl.nc.2024Something.10'), null);
});

const SCHED = (() => { const s = parseSchedule(SAMPLE); return { term: s.term, exams: s.exams.map((e) => [e.subj, e.course, e.sections, e.start, e.end, e.rooms]) }; })();
const at = (iso) => new Date(iso).getTime();

test('matching: whole-course exams, exact CRN match on merged pages, cross-lists, other terms', () => {
  const courses = [
    { id: '1', code: 'wl.202710.ZZZ.10100.007', name: 'Fall 2026 ZZZ 10100-007 LEC' },
    { id: '2', code: 'wl.202710.ZZZ.20200.001', name: 'Fall 2026 ZZZ 20200 - Merge' },   // page says 001…
    { id: '3', code: 'wl.202710.YY.40400.LE1', name: 'Fall 2026 YY 40400-LE1 LEC' },
    { id: '4', code: 'wl.202620.ZZZ.10100.001', name: 'Spring 2026 ZZZ 10100-001 LEC' }, // last term
  ];
  const sections = [parseSectionCode('wl.202710.ZZZ.20200.002.22222'), parseSectionCode('wl.202710.YY.40400.LE1.44444')]; // …but I am in 002
  const got = scheduleExams(courses, sections, SCHED).map((x) => [x.courseId, x.start, x.rooms.join('|')]);
  assert.deepEqual(got, [
    ['1', at('2026-10-07T20:00'), 'BHEE 170|ME 1061'],
    ['1', at('2026-11-09T18:30'), 'Hiler Thtr|WTHR 320'],
    ['2', at('2026-11-24T20:00'), 'MATH 175'],
    ['3', at('2026-12-03T20:00'), 'RAWL 1086'],
  ]);
});

test('matching without section info: use the course code section, but never guess on a merged page', () => {
  const plain = [{ id: '2', code: 'wl.202710.ZZZ.20200.001', name: 'Fall 2026 ZZZ 20200-001 LEC' }];
  assert.deepEqual(scheduleExams(plain, [], SCHED).map((x) => x.start), [at('2026-10-29T20:00')]);
  const merged = [{ id: '2', code: 'wl.202710.ZZZ.20200.001', name: 'Fall 2026 ZZZ 20200 - Merge' }];
  assert.deepEqual(scheduleExams(merged, [], SCHED), []);
  assert.deepEqual(scheduleExams(plain, [], null), []);
});

test('model: schedule exams become tasks with rooms; my own room wins; duplicates merge; setting turns it off', () => {
  const now = at('2026-11-14T12:00');
  const cache = { bs: { courses: [{ id: '1', code: 'wl.202710.ZZZ.10100.007', name: 'Fall 2026 ZZZ 10100-007 LEC', active: true }, { id: '2', code: 'wl.202710.ZZZ.20200.001', name: 'Fall 2026 ZZZ 20200 - Merge', active: true }],
    sections: [parseSectionCode('wl.202710.ZZZ.20200.002.22222')], items: [] }, gs: {} };
  const user = defaultUser();
  let m = buildModel({ cache, user, now, schedule: SCHED });
  const ex = m.tasks.filter((t) => t.source === 'EX');
  // course 1: Oct 7 is long past (dropped), Nov 9 is recent; course 2: Nov 24 upcoming
  assert.deepEqual(ex.map((t) => [t.courseId, t.title, t.type, t.loc]), [['1', 'Evening exam 2 of 2', 'exam', 'Hiler Thtr / WTHR 320'], ['2', 'Evening exam', 'exam', 'MATH 175']]);
  const id = ex[1].id;
  user.tasks.ov[id] = { l: 'MATH 175', s: 'K14' };
  user.tasks.manual.push({ id: 'm:x', title: 'Exam 2', courseId: '1', due: at('2026-11-09T18:00'), prio: 3, exam: true });
  m = buildModel({ cache, user, now, schedule: SCHED });
  assert.equal(m.tasks.find((t) => t.id === id).seat, 'K14');
  assert.equal(m.tasks.filter((t) => t.courseId === '1' && t.type === 'exam').length, 1);       // merged with mine
  assert.equal(m.tasks.find((t) => t.id === 'm:x').loc, 'Hiler Thtr / WTHR 320');
  user.settings.examSchedule = false;
  assert.equal(buildModel({ cache, user, now, schedule: SCHED }).tasks.filter((t) => t.source === 'EX').length, 0);
});

test('bundled schedule is well-formed', () => {
  assert.match(EXAM_SCHEDULE.term, /^20\d\d[123]0$/);
  assert.ok(EXAM_SCHEDULE.exams.length > 100);
  assert.ok(EXAM_SCHEDULE.exams.some((e) => e[6] === 'final') && EXAM_SCHEDULE.exams.some((e) => e[6] === 'evening'));
  for (const [subj, course, secs, start, end, rooms, kind] of EXAM_SCHEDULE.exams) {
    assert.ok(kind === 'evening' || kind === 'final');
    assert.match(subj, /^[A-Z]{2,5}$/); assert.match(course, /^\d{5}[A-Z]*$/);
    assert.ok(secs.every(([crn, sec]) => /^\d{5}$/.test(crn) && /^\w+$/.test(sec)));
    assert.ok(Number.isFinite(new Date(start).getTime())); assert.match(end, /^\d\d:\d\d$/);
    assert.ok(rooms.length >= 1 && rooms.every((r) => /^[\w .]{2,24}$/.test(r)));
  }
});
