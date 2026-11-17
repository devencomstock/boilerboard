// Matches a student's courses against the bundled evening exam schedule (pure, unit-tested).
//
// Brightspace course codes look like "wl.202710.ECE.36200.001" (campus.term.subject.course.section).
// The student's real sections are separate "group" enrollments with the registration number
// (CRN) on the end: "wl.202710.ECE.30100.002.17727". The schedule lists exams either for a whole
// course (no section) or for specific CRNs, so CRNs make the match exact, including for
// merged course pages where the course code's own section is not the student's.

const COURSE_CODE = /^[a-z]+\.(\d{6})\.([A-Z]{2,5})\.(\w+)\.(\w+)$/i;
const SECTION_CODE = /^[a-z]+\.(\d{6})\.([A-Z]{2,5})\.(\w+)\.(\w+)\.(\d{5})$/i;

/** "wl.202710.ECE.30100.002.17727" → { term, subj, num, sec, crn }, else null. */
export function parseSectionCode(code) {
  const m = SECTION_CODE.exec(String(code || '').trim());
  return m ? { term: m[1], subj: m[2].toUpperCase(), num: m[3].toUpperCase(), sec: m[4].toUpperCase(), crn: m[5] } : null;
}
/** "wl.202710.ECE.36200.001" → { term, subj, num, sec }, else null. */
export function parseCourseCode(code) {
  const m = COURSE_CODE.exec(String(code || '').trim());
  return m ? { term: m[1], subj: m[2].toUpperCase(), num: m[3].toUpperCase(), sec: m[4].toUpperCase() } : null;
}

/**
 * courses:  [{ id, code, name }]              Brightspace course offerings
 * sections: [{ term, subj, num, sec, crn }]   the student's own sections (may be empty)
 * schedule: { term, exams: [[subj, course, [[crn, sec], …], start, end, rooms], …] }
 * → [{ courseId, start: ms, end: ms, rooms: [..], kind: 'evening' | 'final' }] sorted by time, one per exam per course.
 */
export function scheduleExams(courses, sections, schedule) {
  if (!schedule?.exams?.length) return [];
  const mine = (sections || []).filter((s) => s && s.term === schedule.term);
  const out = []; const seen = new Set();
  for (const c of courses || []) {
    const cc = parseCourseCode(c.code);
    if (!cc || cc.term !== schedule.term) continue;
    const own = mine.filter((s) => s.subj === cc.subj && s.num === cc.num);
    const crns = new Set(own.map((s) => s.crn));
    // No section list for this course: trust the course code's section, unless the page is a merge of several.
    const fallbackSec = !own.length && !/\bmerged?\b/i.test(String(c.name || '')) ? cc.sec : null;
    for (const [subj, num, secs, start, end, rooms, kind = 'evening'] of schedule.exams) {
      const sameCourse = subj === cc.subj && num === cc.num;
      let hit;
      if (!secs.length) hit = sameCourse;                                   // one exam for every section
      else if (crns.size) hit = secs.some(([crn]) => crns.has(crn));         // exact, also catches cross-listed partners
      else hit = sameCourse && fallbackSec !== null && secs.some(([, sec]) => String(sec).toUpperCase() === fallbackSec);
      if (!hit) continue;
      const startMs = new Date(start).getTime();
      const endMs = new Date(`${start.slice(0, 11)}${end}`).getTime();
      const key = `${c.id}|${startMs}`;
      if (!Number.isFinite(startMs) || seen.has(key)) continue;
      seen.add(key);
      out.push({ courseId: String(c.id), start: startMs, end: Number.isFinite(endMs) && endMs > startMs ? endMs : startMs, rooms: [...rooms], kind: kind === 'final' ? 'final' : 'evening' });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
