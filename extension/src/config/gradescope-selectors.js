// Every Gradescope selector BoilerBoard relies on lives in this file.
// Gradescope has no public API, so we read the same HTML you see. When Gradescope
// changes its markup, fix the selectors here (Settings → Debug shows what was parsed).
//
// Selector syntax supported by our tiny parser (src/lib/minihtml.js): tag, .class,
// #id, tag.class, [attr], and descendant combinators (spaces). Comma = alternatives.

export const GRADESCOPE_ORIGIN = 'https://www.gradescope.com';

export const GS_PATHS = {
  DASHBOARD: '/',
  COURSE: '/courses/{id}',
};

export const GS = {
  // ---- dashboard (course list) ----
  // If this matches, we got the login page instead of the dashboard.
  LOGIN_MARKER: 'form#new_session, form[action=/login], .js-logInModal',
  TERM_BLOCK: '.courseList--term',                  // "Fall 2026" heading
  TERM_COURSES: '.courseList--coursesForTerm',      // the block of course boxes right after a term heading
  COURSE_BOX: 'a.courseBox',                        // one per course; href="/courses/123"
  COURSE_SHORTNAME: '.courseBox--shortname',
  COURSE_NAME: '.courseBox--name',
  // Heading that separates "Instructor Courses" from "Student Courses" (we only read student ones).
  ROLE_HEADING: 'h1.pageHeading, h2.pageHeading',

  // ---- course page (assignments table) ----
  ASSIGNMENT_TABLE: '#assignments-student-table, table.table-assignments, table',
  ASSIGNMENT_ROW: 'tbody tr',
  ASSIGNMENT_NAME_CELL: 'th.table--primaryLink, th',
  ASSIGNMENT_LINK: 'a',                             // absent when the assignment is not open / no submission page
  ASSIGNMENT_BUTTON: 'button',                      // "submit" button variant carries data-assignment-id
  STATUS_TEXT: '.submissionStatus--text',           // "No Submission", "Submitted", "Ungraded"
  STATUS_SCORE: '.submissionStatus--score',         // "8.0 / 10.0"
  RELEASE_DATE: '.submissionTimeChart--releaseDate',
  DUE_DATE: '.submissionTimeChart--dueDate',        // first = due date, second = late due date
};

// Status strings that mean "you have not turned this in".
export const GS_NOT_SUBMITTED = /^(no submission|not submitted)$/i;
// Prefix Gradescope puts on the second due-date element.
export const GS_LATE_PREFIX = /late due date/i;
