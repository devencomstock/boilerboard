// Getting-started tour: shown once on the BoilerBoard homepage, skippable at any step,
// and replayable from Settings or the navbar gear. Each step points at the real control
// (highlighted and scrolled into view) when it is on the page.
import { h, fill, icon } from './dom.js';
import { shortcutLabel } from '../lib/shortcut.js';

// host element ids on Brightspace, then in the dev preview
const HOSTS = { home: ['bb-home-host', 'home'], side: ['bb-sidebar-host', 'side'], nav: ['bb-navtools-host', 'tools'] };
function find(where, sel) {
  for (const id of HOSTS[where]) {
    const hit = document.getElementById(id)?.shadowRoot?.querySelector(sel);
    if (hit) return hit;
  }
  return null;
}

export const STEPS = [
  { title: 'Welcome to BoilerBoard',
    text: ['A dashboard for Brightspace with every deadline in one place, Gradescope included.',
      'Everything stays on your computer: no account, no tracking, no ads.',
      'This tour takes about a minute. You can skip it now and replay it later from Settings.'] },
  { title: 'Your homepage, or the original', at: ['nav', '.pill.click[aria-pressed]'],
    text: ['This switch flips between BoilerBoard and the regular Brightspace homepage, and remembers your choice.',
      'Course pages are never replaced: they keep the task sidebar on the side.'] },
  { title: 'The week at a glance', at: ['home', '.week'],
    text: ['One dot per course with something due that day. A dot fades once everything for that course is done.',
      'The bar shows how heavy the day is. Click a day to filter your task list; the arrows above show other weeks.'] },
  { title: 'Exam countdowns', at: ['home', '.exams'],
    text: ['Evening exams and finals from Purdue’s published schedules are added for you, matched to your sections, with their rooms.',
      'Add any other exam with “+ add an exam date”. The pencil on an exam saves your room and seat.'] },
  { title: 'Course cards', at: ['home', '.courses .card'],
    text: ['Click a course name to open its regular Brightspace page.',
      'The pencil renames, recolors, adds quick links, pins or hides a course. Drag the handle to reorder.'] },
  { title: 'Your task list', at: ['side', '.filters'],
    text: ['Assignments, quizzes, discussions and exams from Brightspace and Gradescope, sorted from Overdue to Later.',
      'Work you submit is checked off by itself. Click the bars on a task to set its priority, and filter by source or hide finished work.',
      `Press ${shortcutLabel()} on any Brightspace page to collapse or expand this sidebar.`] },
  { title: 'Add your own tasks', at: ['side', '.addbox'],
    text: ['Add personal tasks, exams, or tasks that repeat every week or two (like weekly readings).',
      'Each week of a repeating task is checked off on its own.'] },
  { title: 'Streak and progress', at: ['side', '.streak'],
    text: ['Days in a row without a missed deadline, how much of this week is done, and your on-time rate.',
      'A late submission inside the late window never counts as missed.'] },
  { title: 'Grades and the predictor', at: ['nav', '.pill.grades'],
    text: ['Grades only ever appear here, never on the homepage, sidebar or notifications.',
      'Open a course to enter scores the professor has not posted, try what-ifs, see what you need on an exam for the grade you want, add a curve, and match the weights to your syllabus with “Edit scheme”.'] },
  { title: 'Reminders and your phone', at: ['home', '.actions .btn.gold'],
    text: ['Desktop reminders 3 days, 24 hours and 1 hour before each unfinished deadline. The toolbar badge counts what is due in the next 48 hours.',
      '“Export to phone” downloads your deadlines as a calendar file for Google or Apple Calendar.'] },
  { title: 'Settings and themes', at: ['nav', 'button[aria-label="BoilerBoard settings"]'],
    text: ['The gear holds accent colors, keep-alive (stops Brightspace’s idle logout) and reminder timing.',
      'Full Settings has Gradescope course matching, demo mode, exporting or deleting your data, and this tour.'] },
];

export function createTour({ layer, store }) {
  let i = 0; let el = null; let lit = null;

  function unlight() { if (lit) { lit.classList.remove('bb-tour-hl'); lit = null; } }
  function light(step) {
    unlight();
    if (!step.at) return;
    const t = find(...step.at);
    if (!t || !t.getClientRects().length) return;
    t.classList.add('bb-tour-hl'); lit = t;
    t.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(place, 450); // after the scroll settles
  }
  /** Keep the card out of the way: bottom-left normally, top-left when the target is low on screen. */
  function place() {
    if (!el) return;
    const r = lit?.getBoundingClientRect();
    const low = !!r && r.left < 440 && r.top + r.height / 2 > window.innerHeight / 2;
    el.style.top = low ? '24px' : ''; el.style.bottom = low ? 'auto' : '';
  }
  async function finish() {
    unlight(); el?.remove(); el = null;
    await store.setSetting({ tourDone: true });
  }
  function show() {
    const step = STEPS[i]; const first = i === 0; const last = i === STEPS.length - 1;
    light(step); if (!lit) place();
    fill(el,
      h('div', { class: 'tour-top' },
        h('span', { class: 'tour-n num' }, first ? 'Getting started' : `${i} of ${STEPS.length - 1}`),
        h('button', { class: 'icon-btn sm', title: 'Skip the tour', 'aria-label': 'Skip the tour', onclick: finish }, icon('x', 14))),
      h('h3', null, step.title),
      step.text.map((p) => h('p', null, p)),
      h('div', { class: 'tour-dots', 'aria-hidden': 'true' }, STEPS.map((_, j) => h('i', { class: j === i ? 'on' : j < i ? 'past' : '' }))),
      h('div', { class: 'tour-foot' },
        h('button', { class: 'btn sm', onclick: finish }, first ? 'Skip tour' : 'Skip'),
        h('span', { class: 'grow1' }),
        first ? null : h('button', { class: 'btn sm', onclick: () => { i--; show(); } }, 'Back'),
        h('button', { class: 'btn gold sm', onclick: () => { if (last) finish(); else { i++; show(); } } }, first ? 'Show me around' : last ? 'Finish' : 'Next')));
    el.querySelector('.btn.gold')?.focus({ preventScroll: true });
  }
  function start() {
    if (el) return;
    i = 0;
    el = h('div', { class: 'tour', role: 'dialog', 'aria-modal': 'false', 'aria-label': 'BoilerBoard getting-started tour',
      onkeydown: (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); finish(); }
        else if (e.key === 'ArrowRight' && i < STEPS.length - 1) { i++; show(); }
        else if (e.key === 'ArrowLeft' && i > 0) { i--; show(); }
      } });
    layer.appendChild(el); show();
  }
  return { start, get active() { return !!el; }, finish };
}
