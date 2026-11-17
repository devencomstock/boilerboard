// Gradescope has no public API, so BoilerBoard reads the same pages you see: your course
// dashboard and each current course's assignments table. Selectors live in
// ../config/gradescope-selectors.js. Parsing uses a tiny DOM-free reader so it also works
// in the service worker.
import { GS, GS_PATHS, GS_NOT_SUBMITTED, GS_LATE_PREFIX, GRADESCOPE_ORIGIN } from '../config/gradescope-selectors.js';
import { parseHtml, nodeMatches, walkElements } from '../lib/minihtml.js';
import { AuthError, soft } from './http.js';
import { trustedUrl } from '../lib/sanitize.js';

const MAX_COURSES = 12;

/** "2026-09-11 23:59:00 -0400" (Gradescope's datetime attribute) → epoch ms, or null. */
export function parseGsDate(s) {
  const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d)?)\s*(Z|[+-]\d\d:?\d\d)?$/.exec(String(s || '').trim());
  if (!m) { const t = Date.parse(String(s || '')); return Number.isFinite(t) ? t : null; }
  const tz = !m[3] ? '' : m[3] === 'Z' ? 'Z' : m[3].length === 5 ? `${m[3].slice(0, 3)}:${m[3].slice(3)}` : m[3];
  const t = Date.parse(`${m[1]}T${m[2].length === 5 ? m[2] + ':00' : m[2]}${tz}`);
  return Number.isFinite(t) ? t : null;
}

/** Dashboard HTML → [{ id, short, name, term, current }]. Throws AuthError on the login page. */
export function parseDashboard(html) {
  const doc = parseHtml(html);
  const boxes = doc.queryAll(GS.COURSE_BOX);
  if (!boxes.length && doc.query(GS.LOGIN_MARKER)) throw new AuthError();
  const courses = []; let term = null; let firstTerm = null;
  walkElements(doc, (el) => {
    if (nodeMatches(el, GS.TERM_BLOCK)) { term = el.text; if (firstTerm === null) firstTerm = term; return; }
    if (!nodeMatches(el, GS.COURSE_BOX)) return;
    const id = (/\/courses\/(\d+)/.exec(el.attr('href') || '') || [])[1];
    if (!id || courses.some((c) => c.id === id)) return;
    courses.push({
      id, short: (el.query(GS.COURSE_SHORTNAME)?.text || '').slice(0, 60), name: (el.query(GS.COURSE_NAME)?.text || '').slice(0, 120),
      term, current: term === firstTerm, // Gradescope lists the newest term first
    });
  });
  return courses;
}

/** Course page HTML → assignments [{ id, gsCourseId, type, title, due, lateUntil, released, submitted, url }]. */
export function parseAssignments(html, gsCourseId) {
  const doc = parseHtml(html);
  const table = doc.query(GS.ASSIGNMENT_TABLE);
  if (!table) { if (doc.query(GS.LOGIN_MARKER)) throw new AuthError(); return []; }
  const out = [];
  for (const row of table.queryAll(GS.ASSIGNMENT_ROW)) {
    const cell = row.query(GS.ASSIGNMENT_NAME_CELL);
    if (!cell) continue;
    const title = cell.text.slice(0, 160);
    if (!title) continue;
    const link = cell.query(GS.ASSIGNMENT_LINK); const button = cell.query(GS.ASSIGNMENT_BUTTON);
    const href = link?.attr('href') || '';
    const aid = (/\/assignments\/(\d+)/.exec(href) || [])[1] || button?.attr('data-assignment-id') || null;
    const score = row.query(GS.STATUS_SCORE)?.text || '';
    const status = row.query(GS.STATUS_TEXT)?.text || '';
    const dues = row.queryAll(GS.DUE_DATE);
    let due = null; let lateUntil = null;
    for (const d of dues) {
      const t = parseGsDate(d.attr('datetime'));
      if (t === null) continue;
      const isLate = GS_LATE_PREFIX.test(d.text) || GS_LATE_PREFIX.test(d.attr('aria-label') || '');
      if (isLate || due !== null) lateUntil = t; else due = t;
    }
    const base = `${GRADESCOPE_ORIGIN}/courses/${encodeURIComponent(gsCourseId)}`;
    out.push({
      id: `gs:${gsCourseId}:${aid || 'n-' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      gsCourseId: String(gsCourseId), type: 'assignment', title, due,
      lateUntil: lateUntil && due && lateUntil > due ? lateUntil : null,
      released: parseGsDate(row.query(GS.RELEASE_DATE)?.attr('datetime')),
      // Submitted = there is a score, or a status other than "No Submission".
      submitted: !!score || (!!status && !GS_NOT_SUBMITTED.test(status)),
      url: (href && trustedUrl(new URL(href, GRADESCOPE_ORIGIN).href)) || (aid ? `${base}/assignments/${aid}` : base),
    });
  }
  return out;
}

/** Fetch the dashboard, then each current-term course, one after another. */
export async function syncGradescope({ client, prev = null, skipIds = new Set(), onError = () => {} }) {
  const courses = parseDashboard(await client.html(GRADESCOPE_ORIGIN + GS_PATHS.DASHBOARD));
  const items = [];
  const current = courses.filter((c) => c.current && !skipIds.has(c.id)).slice(0, MAX_COURSES);
  for (const c of current) {
    const html = await soft(() => client.html(GRADESCOPE_ORIGIN + GS_PATHS.COURSE.replace('{id}', encodeURIComponent(c.id))), null,
      (e) => onError({ course: c.id, part: 'gradescope assignments', status: e.status ?? String(e.message) }));
    if (html === null) { items.push(...(prev?.items || []).filter((i) => i.gsCourseId === c.id)); continue; }
    items.push(...parseAssignments(html, c.id));
  }
  return { courses, items };
}
