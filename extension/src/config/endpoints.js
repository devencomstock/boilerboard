// Every Brightspace URL BoilerBoard touches lives in this file.
// If Brightspace changes an API route or a page link, fix it here.
//
// Verified against purdue.brightspace.com on 2026-11-16 with a student account:
// all API paths below returned 200 except QUIZ_ATTEMPTS (403 for students, so quiz
// completion is detected through the quiz's linked grade item instead).
//
// API versions are never hard-coded: `{lp}` and `{le}` are filled in from
// /d2l/api/versions/ at run time.

export const BRIGHTSPACE_ORIGIN = 'https://purdue.brightspace.com';

export const API = {
  VERSIONS: '/d2l/api/versions/',
  WHOAMI: '/d2l/api/lp/{lp}/users/whoami',
  ENROLLMENTS: '/d2l/api/lp/{lp}/enrollments/myenrollments/?pageSize=100',
  MY_ENROLLMENT: '/d2l/api/lp/{lp}/enrollments/myenrollments/{ou}', // one org unit: tells us its type
  DROPBOX_FOLDERS: '/d2l/api/le/{le}/{ou}/dropbox/folders/',
  DROPBOX_MY_SUBMISSIONS: '/d2l/api/le/{le}/{ou}/dropbox/folders/{id}/submissions/mysubmissions/',
  QUIZZES: '/d2l/api/le/{le}/{ou}/quizzes/',
  QUIZ_ATTEMPTS: '/d2l/api/le/{le}/{ou}/quizzes/{id}/attempts/', // 403 for students; unused, kept for reference
  FORUMS: '/d2l/api/le/{le}/{ou}/discussions/forums/',
  FORUM_TOPICS: '/d2l/api/le/{le}/{ou}/discussions/forums/{id}/topics/',
  CALENDAR: '/d2l/api/le/{le}/{ou}/calendar/events/myEvents/?startDateTime={start}&endDateTime={end}',
  NEWS: '/d2l/api/le/{le}/{ou}/news/',
  GRADE_OBJECTS: '/d2l/api/le/{le}/{ou}/grades/',
  GRADE_CATEGORIES: '/d2l/api/le/{le}/{ou}/grades/categories/',
  GRADE_SETUP: '/d2l/api/le/{le}/{ou}/grades/setup/', // GradingSystem: "Weighted" | "Points" | "Formula"
  MY_GRADE_VALUES: '/d2l/api/le/{le}/{ou}/grades/values/myGradeValues/',
  MY_FINAL_GRADE: '/d2l/api/le/{le}/{ou}/grades/final/values/myGradeValue',
};

// Keep-alive: the exact request Brightspace's own "your session is about to expire"
// dialog makes (found in D2L.PT.Auth.SessionTimeout.Init on the live page).
// The reply looks like `while(1);{"Data":{"session":{"HasExpired":false,"KeepAlive":true}}}`.
// Brightspace's client-side idle timer is driven by localStorage['Session.LastAccessed'].
export const KEEPALIVE = {
  PATH: '/d2l/lp/auth/session/extend',
  XSRF_STORAGE_KEY: 'XSRF.Token',
  LAST_ACCESSED_KEY: 'Session.LastAccessed',
  EXPIRED_KEY: 'Session.Expired',
  MIN_INTERVAL_MS: 10 * 60 * 1000,
};

// Links into Brightspace pages (for "open this task").
export const LINKS = {
  HOME: '/d2l/home',
  COURSE_HOME: '/d2l/home/{ou}',
  DROPBOX: '/d2l/lms/dropbox/user/folder_submit_files.d2l?db={id}&grpid=0&isprv=0&bp=0&ou={ou}',
  QUIZ: '/d2l/lms/quizzing/user/quiz_summary.d2l?qi={id}&ou={ou}',
  TOPIC: '/d2l/le/{ou}/discussions/topics/{id}/View',
  CALENDAR: '/d2l/le/calendar/{ou}',
  NEWS_ITEM: '/d2l/le/news/{ou}/{id}/view',
  GRADES: '/d2l/lms/grades/my_grades/main.d2l?ou={ou}',
};

// Brightspace org-unit type id for a course offering (anything else is "junk": groups, campus, org).
export const COURSE_OFFERING_TYPE_ID = 3;
// Org-unit types whose homepage is a "landing" page BoilerBoard replaces:
// 1 = Organization (e.g. /d2l/home/6606), 105 = Campus (e.g. /d2l/home/6824, where search engines link).
// These ids are the same for every student; they are not personal and not tokens.
export const LANDING_ORG_TYPE_IDS = [1, 105];

export function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => {
    if (vars[k] === undefined || vars[k] === null) throw new Error(`endpoints: missing {${k}}`);
    return encodeURIComponent(String(vars[k]));
  });
}

export const bsUrl = (template, vars = {}) => BRIGHTSPACE_ORIGIN + fill(template, vars);
