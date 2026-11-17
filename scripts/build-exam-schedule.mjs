// Turns Purdue's evening exam schedule (the UniTime "SCHEDULE BY COURSE" PDF) into the
// data file bundled with the extension. Run once per semester:
//
//   pdftotext -layout current_evening_exam_schedule_PWL.pdf exams.txt
//   node scripts/build-exam-schedule.mjs exams.txt
//
// The schedule is public timetable data (no student information). The extension never
// downloads it; a new semester means a new extension version.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DAY = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)';
const WHEN = new RegExp(`\\b${DAY} (\\d\\d)/(\\d\\d) (\\d\\d):(\\d\\d)([ap]) - (\\d\\d):(\\d\\d)([ap])\\s*(.*)$`);
const HEAD = /^\s*(?:([A-Z]{2,5})\s+)?(?:(\d{5}[A-Z]*)\s+)?(?:(\d{5})-(\w+)\*?\s+)?.*?(\d+)\s*$/;
const SECTION = /\b(\d{5})-(\w+)\*?/g;
const STARRED = /\b(\d{5})-(\w+)\*/g; // cross-listed partner sections are marked with *

const to24 = (h, m, ap) => `${String((Number(h) % 12) + (ap === 'p' ? 12 : 0)).padStart(2, '0')}:${m}`;

/** "BHEE 170   170 87" → "BHEE 170"; "Hiler Thtr 329 177" → "Hiler Thtr"; "91 50" → null. */
export function roomOf(text) {
  const t = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!t.length || t.every((x) => /^\d+$/.test(x))) return null;
  const numeric = (x) => /^\d+$/.test(x);
  // drop the two trailing capacity columns when they are there
  if (t.length >= 4 && numeric(t[t.length - 1]) && numeric(t[t.length - 2])) t.length -= 2;
  else if (t.length === 3 && numeric(t[1]) && numeric(t[2]) && Number(t[2]) < Number(t[1]) && !/^\d/.test(t[0]) && t[0].length > 5) t.length = 1;
  return t.join(' ');
}

/** Banner term code: Fall 2026 → 202710, Spring 2027 → 202720, Summer 2027 → 202730. */
export function termCode(season, year) {
  const s = season.toLowerCase();
  return s === 'fall' ? `${year + 1}10` : s === 'spring' ? `${year}20` : `${year}30`;
}

export function parseSchedule(text) {
  const lines = String(text).split(/\r?\n/);
  const term = /\b(Spring|Summer|Fall)\s+(20\d\d)\s*\(PWL\)/.exec(text);
  if (!term) throw new Error('Could not find the term ("Fall 2026 (PWL)") in the schedule');
  const year = Number(term[2]);
  const asOf = /^\s*((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d\d\/\d\d, 20\d\d)/m.exec(text)?.[1] || '';
  // "SCHEDULE BY COURSE … EVENING" (midterms) or "… FINAL" (finals week)
  const kind = /SCHEDULE BY COURSE\s+FINAL\b/.test(text) ? 'final' : 'evening';
  const exams = []; let subj = null; let course = null; let last = null;

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    if (/^UniTime|SCHEDULE BY COURSE|^={10,}|^-{5,}|^Subject\s+Course|^\s*Page \d+/.test(line) || /^\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d\d\/\d\d, 20\d\d/.test(line)) { continue; }

    const w = WHEN.exec(line);
    if (w) {
      const h = HEAD.exec(line.slice(0, w.index));
      if (!h) { console.warn('skipped (unreadable row):', line.trim()); continue; }
      if (h[1]) subj = h[1];
      if (h[2]) course = h[2];
      if (!subj || !course) { console.warn('skipped (no course yet):', line.trim()); continue; }
      const [, mo, da, sh, sm, sap, eh, em, eap, rest] = w;
      // the schedule's year: a January–July date in a Fall schedule would be next year, but evening exams never are
      last = { subj, course, sections: h[3] ? [[h[3], h[4]]] : [], start: `${year}-${mo}-${da}T${to24(sh, sm, sap)}`, end: to24(eh, em, eap), rooms: [], kind };
      const room = roomOf(rest); if (room) last.rooms.push(room);
      exams.push(last);
      continue;
    }
    if (!last) continue;
    // cross-listed partner sections ("w/CS", "33400  58534-LE1*  19") share the exam above
    const extra = [...line.matchAll(STARRED)];
    if (extra.length || /^\s*w\//.test(line)) { for (const m of extra) if (!last.sections.some((s) => s[0] === m[1])) last.sections.push([m[1], m[2]]); continue; }
    // a section row with no exam date (e.g. a final held in the instructor's office): nothing to attach to
    if (SECTION.test(line)) { SECTION.lastIndex = 0; last = null; continue; }
    if (/^\s{20,}\S/.test(line)) { const room = roomOf(line); if (room && !last.rooms.includes(room)) last.rooms.push(room); }
  }

  // a cross-listed pair is only spelled out once; give every exam of that section the same partners
  const partners = new Map();
  for (const e of exams) if (e.sections.length > 1) partners.set(e.sections[0][0], e.sections);
  for (const e of exams) if (e.sections.length === 1 && partners.has(e.sections[0][0])) e.sections = partners.get(e.sections[0][0]);

  return { term: termCode(term[1], year), label: `${term[1]} ${year}`, asOf, kind, exams };
}

/** Several schedules (evening + final) of the same term → one. */
export function mergeSchedules(list) {
  const terms = new Set(list.map((s) => s.term));
  if (terms.size !== 1) throw new Error(`Schedules are from different terms: ${[...terms].join(', ')}`);
  const asOf = list.map((s) => s.asOf).filter(Boolean);
  return { term: list[0].term, label: list[0].label, asOf: [...new Set(asOf)].join(' / '), kinds: list.map((s) => s.kind), exams: list.flatMap((s) => s.exams) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const srcs = process.argv.slice(2);
  if (!srcs.length) { console.error('usage: node scripts/build-exam-schedule.mjs <evening.txt> [final.txt]'); process.exit(1); }
  const s = mergeSchedules(srcs.map((f) => parseSchedule(readFileSync(f, 'utf8'))));
  const rows = s.exams.map((e) => JSON.stringify([e.subj, e.course, e.sections, e.start, e.end, e.rooms, e.kind]));
  const out = `// GENERATED by scripts/build-exam-schedule.mjs from Purdue's public exam schedules (${s.kinds.join(' + ')}).
// Do not edit by hand. Rows: [subject, course, [[crn, section], …] (empty = every section), start (local time), end, rooms, 'evening' | 'final']
export const EXAM_SCHEDULE = {
  term: ${JSON.stringify(s.term)}, label: ${JSON.stringify(s.label)}, asOf: ${JSON.stringify(s.asOf)}, kinds: ${JSON.stringify(s.kinds)},
  exams: [
${rows.join(',\n')},
  ],
};
`;
  const dest = join(dirname(fileURLToPath(import.meta.url)), '..', 'extension', 'src', 'lib', 'exam-schedule-data.js');
  writeFileSync(dest, out);
  const courses = new Set(s.exams.map((e) => `${e.subj} ${e.course}`));
  const n = (k) => s.exams.filter((e) => e.kind === k).length;
  console.log(`${s.label} (${s.term}), as of ${s.asOf}: ${n('evening')} evening + ${n('final')} final exams for ${courses.size} courses → ${dest}`);
}
