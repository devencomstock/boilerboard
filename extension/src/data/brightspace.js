// Reads my own data from Brightspace's REST API (D2L "Valence") using the logged-in
// session, and normalizes it. Endpoint paths live in ../config/endpoints.js.
import { API, LINKS, COURSE_OFFERING_TYPE_ID, LANDING_ORG_TYPE_IDS, bsUrl } from '../config/endpoints.js';
import { AuthError, HttpError, soft } from './http.js';
import { parseDate, DAY, HOUR } from '../lib/time.js';
import { trustedUrl } from '../lib/sanitize.js';
import { suggestHidden } from '../lib/model.js';
import { parseSectionCode } from '../lib/exams.js';

const GRADE_STRUCTURE_TTL = 2 * HOUR;   // categories/weights rarely change
const MAX_SUBMISSION_CHECKS = 12;       // per course, per sync
const HOME_ORG_TYPES = new Set(LANDING_ORG_TYPE_IDS);
const EXAM_RE = /\b(exam|midterm|final)\b/i;

// A posted, non-zero grade on the linked grade item means the work was turned in.
// (A 0 is often a placeholder for "nothing submitted", so it does not count.)
const hasRealGrade = (values, gradeItemId) => gradeItemId != null && Number(values[String(gradeItemId)]?.num) > 0;

function latest(versions, code) {
  const v = (versions || []).find((x) => x.ProductCode === code);
  if (!v?.LatestVersion) throw new HttpError(200, API.VERSIONS);
  return v.LatestVersion;
}

async function paged(client, firstUrl, nextUrl, maxPages = 10) {
  const out = []; let url = firstUrl;
  for (let i = 0; i < maxPages && url; i++) {
    const page = await client.json(url);
    if (Array.isArray(page)) { out.push(...page); break; }
    out.push(...(page.Objects || page.Items || []));
    url = nextUrl(page);
  }
  return out;
}
// D2L "ObjectListPage": { Objects, Next } where Next is a full URL or null.
const objectList = (client, url) => paged(client, url, (p) => (p.Next ? trustedUrl(p.Next) : null));

export function normalizeCourse(e) {
  const ou = e.OrgUnit || {};
  return {
    id: String(ou.Id), name: String(ou.Name || ''), code: String(ou.Code || ''),
    active: e.Access?.IsActive !== false && e.Access?.CanAccess !== false,
    start: parseDate(e.Access?.StartDate), end: parseDate(e.Access?.EndDate),
    url: bsUrl(LINKS.COURSE_HOME, { ou: ou.Id }),
  };
}

export function normalizeDropbox(ou, f, gradeValues = {}) {
  const due = parseDate(f.DueDate); const end = parseDate(f.Availability?.EndDate);
  return {
    id: `bs:dropbox:${ou}:${f.Id}`, type: 'assignment', courseId: String(ou), title: String(f.Name || 'Assignment'),
    due: due ?? end, lateUntil: due && end && end > due ? end : null,
    url: bsUrl(LINKS.DROPBOX, { id: f.Id, ou }),
    submitted: hasRealGrade(gradeValues, f.GradeItemId),
    entity: { kind: 'dropbox', id: f.Id },
  };
}

export function normalizeQuiz(ou, q, gradeValues = {}) {
  const due = parseDate(q.DueDate); const end = parseDate(q.EndDate);
  return {
    id: `bs:quiz:${ou}:${q.QuizId}`, type: 'quiz', courseId: String(ou), title: String(q.Name || 'Quiz'),
    due: due ?? end, lateUntil: due && end && end > due ? end : null,
    url: bsUrl(LINKS.QUIZ, { id: q.QuizId, ou }),
    // Students can't list quiz attempts (403), so a posted grade on the quiz's grade item means "attempted".
    submitted: hasRealGrade(gradeValues, q.GradeItemId),
    entity: { kind: 'quiz', id: q.QuizId },
  };
}

export function normalizeTopic(ou, t) {
  return {
    id: `bs:discussion:${ou}:${t.TopicId}`, type: 'discussion', courseId: String(ou), title: String(t.Name || 'Discussion'),
    due: parseDate(t.DueDate) ?? parseDate(t.EndDate), lateUntil: null,
    url: bsUrl(LINKS.TOPIC, { id: t.TopicId, ou }), submitted: false,
    entity: { kind: 'discussion', id: t.TopicId },
  };
}

/** A calendar event → task, or null for events that are not deadlines ("X - Available"). */
export function normalizeEvent(ou, ev) {
  const title = String(ev.Title || 'Event');
  if (/\s-\s(available|availability starts)$/i.test(title)) return null;
  const assocType = String(ev.AssociatedEntity?.AssociatedEntityType || '');
  const kind = /dropbox/i.test(assocType) ? 'dropbox' : /quiz/i.test(assocType) ? 'quiz' : /discussion/i.test(assocType) ? 'discussion' : null;
  const start = parseDate(ev.StartDateTime); const end = parseDate(ev.EndDateTime);
  const isDue = /\s-\s(due|availability ends)$/i.test(title);
  const clean = title.replace(/\s-\s(due|availability ends)$/i, '');
  const type = kind === 'dropbox' ? 'assignment' : kind || (EXAM_RE.test(clean) ? 'exam' : 'event');
  return {
    id: `bs:cal:${ou}:${ev.CalendarEventId}`, type, courseId: String(ou), title: clean,
    // Due-date events mark a deadline (their end); real events (exams, sessions) matter when they start.
    due: isDue || kind ? (end ?? start) : (start ?? end), lateUntil: null,
    url: trustedUrl(ev.AssociatedEntity?.Link) || trustedUrl(ev.CalendarEventViewUrl) || bsUrl(LINKS.CALENDAR, { ou }),
    submitted: false,
    ...(kind && ev.AssociatedEntity?.AssociatedEntityId != null ? { assoc: { kind, id: ev.AssociatedEntity.AssociatedEntityId } } : {}),
  };
}

export function normalizeNews(ou, n) {
  if (n.IsHidden || n.IsPublished === false) return null;
  return {
    id: `bs:news:${ou}:${n.Id}`, courseId: String(ou), title: String(n.Title || 'Announcement'),
    html: String(n.Body?.Html || n.Body?.Text || '').slice(0, 4000), // enough for a preview; keep storage small
    date: parseDate(n.StartDate) ?? parseDate(n.CreatedDate) ?? 0,
    url: bsUrl(LINKS.NEWS_ITEM, { ou, id: n.Id }),
  };
}

export function normalizeGrades({ objects, categories, values, final, setup }) {
  const system = ['Weighted', 'Points', 'Formula'].find((s) => s === setup?.GradingSystem) || null;
  const cats = (categories || []).map((c) => ({ id: String(c.Id), name: String(c.Name || 'Category'), weight: c.Weight ?? null, maxPoints: c.MaxPoints ?? null, drop: Number(c.NumberOfLowestToDrop) || 0 }));
  const items = (objects || []).filter((o) => !o.IsHidden && /^(numeric|passfail|selectbox)$/i.test(String(o.GradeType || 'Numeric')))
    .map((o) => ({ id: String(o.Id), name: String(o.Name || 'Item'), max: Number(o.MaxPoints) || 0, categoryId: o.CategoryId ? String(o.CategoryId) : null, bonus: !!o.IsBonus, weight: o.Weight ?? null, excluded: !!o.ExcludeFromFinalGradeCalculation }));
  const vals = {};
  for (const v of values || []) {
    if (v.GradeObjectType === 9 || v.PointsNumerator == null) continue; // 9 = category subtotal
    vals[String(v.GradeObjectIdentifier)] = { num: Number(v.PointsNumerator), den: Number(v.PointsDenominator) || 0 };
  }
  return {
    categories: cats, items, values: vals, system,
    weighted: cats.some((c) => Number(c.weight) > 0) || items.some((i) => Number(i.weight) > 0 && !cats.length),
    final: final && final.PointsNumerator != null ? { num: Number(final.PointsNumerator), den: Number(final.PointsDenominator) || 0 } : null,
  };
}

/**
 * Fetch everything, one course after another.
 *   prev      previous cache (to reuse grade structure and already-known submissions)
 *   hiddenIds Set of course ids I chose to hide; shownIds Set I explicitly un-hid
 * Throws AuthError if the session has expired.
 */
export async function syncBrightspace({ client, now = Date.now(), prev = null, hiddenIds = new Set(), shownIds = new Set(), onError = () => {} }) {
  const versions = await client.json(bsUrl(API.VERSIONS));
  const lp = latest(versions, 'lp'); const le = latest(versions, 'le');

  let who;
  try { who = await client.json(bsUrl(API.WHOAMI, { lp })); } catch (e) {
    if (e instanceof HttpError && (e.status === 403 || e.status === 401)) throw new AuthError();
    throw e;
  }

  const enrollments = await paged(client, bsUrl(API.ENROLLMENTS, { lp }),
    (p) => (p.PagingInfo?.HasMoreItems && p.PagingInfo.Bookmark ? `${bsUrl(API.ENROLLMENTS, { lp })}&bookmark=${encodeURIComponent(p.PagingInfo.Bookmark)}` : null), 15);
  const courses = enrollments.filter((e) => e.OrgUnit?.Type?.Id === COURSE_OFFERING_TYPE_ID).map(normalizeCourse);

  const active = courses.filter((c) => (shownIds.has(c.id) ? true : !hiddenIds.has(c.id) && !suggestHidden(c, now)));
  const prevItems = prev?.items || []; const prevGrades = prev?.grades || {};
  const items = []; const announcements = []; const grades = {};
  const calStart = new Date(now - 30 * DAY).toISOString(); const calEnd = new Date(now + 150 * DAY).toISOString();

  for (const c of active) {
    const ou = c.id; const v = { le, ou };
    const part = (kind, fn) => soft(fn, null, (e) => onError({ course: ou, part: kind, status: e.status ?? String(e.message) }));
    const keepPrev = (prefix) => prevItems.filter((i) => i.courseId === ou && i.id.startsWith(prefix));

    // grades first: posted grade values tell us which assignments/quizzes were turned in
    const pg = prevGrades[ou];
    const values = await part('grade values', () => client.json(bsUrl(API.MY_GRADE_VALUES, v)));
    // ('system' in pg): structure cached before the gradebook type was fetched is refreshed once
    const reuse = !!pg && 'system' in pg && now - (pg.structureAt || 0) < GRADE_STRUCTURE_TTL;
    let g;
    if (reuse) {
      g = { ...pg, values: values ? normalizeGrades({ values }).values : pg.values };
    } else {
      const objects = await part('grade items', () => client.json(bsUrl(API.GRADE_OBJECTS, v)));
      const categories = await part('grade categories', () => client.json(bsUrl(API.GRADE_CATEGORIES, v)));
      const final = await part('final grade', () => client.json(bsUrl(API.MY_FINAL_GRADE, v))); // 404 until released
      const setup = await part('grade setup', () => client.json(bsUrl(API.GRADE_SETUP, v)));
      if (objects) g = { ...normalizeGrades({ objects, categories, values: values || [], final, setup }), structureAt: now };
      else if (pg) g = pg;
      // gradebook not readable: fall back to whatever my own grade values reveal
      else if (values) g = { ...normalizeGrades({ objects: values.filter((x) => x.GradeObjectType !== 9).map((x) => ({ Id: x.GradeObjectIdentifier, Name: x.GradeObjectName, MaxPoints: x.PointsDenominator, GradeType: 'Numeric' })), categories: [], values, final }), structureAt: now };
    }
    if (g) grades[ou] = { ...g, fetchedAt: now };
    const gv = g?.values || {};

    const folders = await part('assignments', () => client.json(bsUrl(API.DROPBOX_FOLDERS, v)));
    if (folders) {
      let checks = 0;
      for (const f of folders) {
        if (f.IsHidden) continue;
        const it = normalizeDropbox(ou, f, gv);
        const before = prevItems.find((p) => p.id === it.id);
        if (before?.submitted) it.submitted = true;
        const near = it.due === null || (it.due > now - 14 * DAY && it.due < now + 21 * DAY) || (it.lateUntil && it.lateUntil > now);
        if (!it.submitted && near && checks < MAX_SUBMISSION_CHECKS) {
          checks++;
          const subs = await part('my submissions', () => client.json(bsUrl(API.DROPBOX_MY_SUBMISSIONS, { ...v, id: f.Id })));
          if (Array.isArray(subs) && subs.length) it.submitted = true;
        }
        items.push(it);
      }
    } else items.push(...keepPrev('bs:dropbox:'));

    const quizzes = await part('quizzes', () => objectList(client, bsUrl(API.QUIZZES, v)));
    if (quizzes) {
      for (const q of quizzes) {
        if (q.IsActive === false) continue;
        const it = normalizeQuiz(ou, q, gv);
        if (prevItems.find((p) => p.id === it.id)?.submitted) it.submitted = true;
        items.push(it);
      }
    } else items.push(...keepPrev('bs:quiz:'));

    const forums = await part('discussions', () => client.json(bsUrl(API.FORUMS, v)));
    if (forums) {
      for (const f of forums.slice(0, 15)) {
        if (f.IsHidden) continue;
        const topics = await part('discussion topics', () => client.json(bsUrl(API.FORUM_TOPICS, { ...v, id: f.ForumId })));
        for (const t of topics || []) if (!t.IsHidden) items.push(normalizeTopic(ou, t));
      }
    } else items.push(...keepPrev('bs:discussion:'));

    const events = await part('calendar', () => objectList(client, bsUrl(API.CALENDAR, { ...v, start: calStart, end: calEnd })));
    if (events) for (const ev of events) { const it = normalizeEvent(ou, ev); if (it) items.push(it); }
    else items.push(...keepPrev('bs:cal:'));

    const news = await part('announcements', () => client.json(bsUrl(API.NEWS, v)));
    if (news) announcements.push(...news.map((n) => normalizeNews(ou, n)).filter(Boolean).sort((a, b) => b.date - a.date).slice(0, 8));
    else announcements.push(...(prev?.announcements || []).filter((a) => a.courseId === ou));
  }

  return {
    user: { firstName: String(who.FirstName || '').slice(0, 40) }, // only the first name is kept, for the greeting
    versions: { lp, le }, courses, items, announcements, grades,
    // my own sections with their registration numbers, used to match the exam schedule exactly
    sections: [...new Map(enrollments.map((e) => parseSectionCode(e.OrgUnit?.Code)).filter(Boolean).map((s) => [s.crn, s])).values()],
    // id of the organization org unit: its homepage (/d2l/home/{orgId}) is the one BoilerBoard replaces
    orgId: String(enrollments.find((e) => e.OrgUnit?.Type?.Id === 1)?.OrgUnit?.Id || '') || null,
    // Every "landing" homepage BoilerBoard replaces: the organization (e.g. /d2l/home/6606) and the
    // campus (e.g. /d2l/home/6824, where search engines link to). These ids are the same for everyone
    // at the school; they are org-unit ids, not anything personal.
    homeIds: enrollments.filter((e) => HOME_ORG_TYPES.has(e.OrgUnit?.Type?.Id) || /^(organization|campus)$/i.test(e.OrgUnit?.Type?.Code || '')).map((e) => String(e.OrgUnit.Id)),
  };
}
