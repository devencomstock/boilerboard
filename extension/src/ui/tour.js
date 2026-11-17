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

// The Grades walkthrough. Steps can prepare the screen first (`before`): open a course's
// predictor, or switch "Edit scheme" on, using the hooks the Grades view passes in.
export const GRADE_STEPS = [
  { title: 'Your Grades page',
    before: (g) => g.closeCourse(),
    text: ['Grades only ever appear here, never on your homepage, sidebar or notifications.',
      'This walkthrough shows how to set up each course’s gradebook to match the syllabus, enter scores and plan ahead. Skip it any time; replay it with the “Walkthrough” button at the top of this page.'] },
  { title: 'Two numbers per course', at: ['home', '.gtable'], before: (g) => g.closeCourse(),
    text: ['“Brightspace shows” is what the gradebook adds up to right now, zeros included. “Your real grade” uses the scores you entered for work the professor has not posted (or posted as 0), plus any curve you entered.',
      'The badges say how many scores you entered and how many are posted as 0. Press Open on a course for the predictor.'] },
  { title: 'The predictor', at: ['home', '.modal .summary'], before: (g) => g.openCourse(false),
    text: ['Brightspace shows, Your real grade, and Projected (with your what-if scores) side by side.',
      'The colors on each score say where it came from; the key is at the bottom of this window.'] },
  { title: 'What do I need?', at: ['home', '.sbox .targets'], before: (g) => g.openCourse(false),
    text: ['Pick a target letter (or type your own percent) to see the average you need on everything that is left.',
      'Use the “On” menu to ask about one item instead, like the final: “You need 87 / 100 on Final for an A.”'] },
  { title: 'My actual scores or what-ifs', at: ['home', '.modebar .seg'], before: (g) => g.openCourse(false),
    text: ['“My actual scores”: type the score you really got on anything the professor has not posted, or posted as 0. It counts toward your real grade until the official grade shows up; then the official one replaces it and you get a notice.',
      '“What-if”: try hypothetical scores on items with no score. They only change Projected.'] },
  { title: 'Curve', at: ['home', 'input[data-fk="curve"]'], before: (g) => g.openCourse(false),
    text: ['If your professor announces a curve, type it here in percentage points (3 turns an 88% into a 91%; use a minus sign for a downward curve).',
      'It is added to your real grade, Projected and What do I need, never to what Brightspace shows. If the professor lowers the letter cutoffs instead, change the letter scale in Edit scheme.'] },
  { title: 'Edit scheme: match your syllabus', at: ['home', '.modebar button.btn'], before: (g) => g.openCourse(true),
    text: ['Gradebooks are often missing things the syllabus has (a final that is not created yet) or have stray items. Edit scheme lets you fix that for yourself; Brightspace itself is never changed.',
      'Your edits are saved as you make them.'] },
  { title: 'Category weights or total points', at: ['home', '.cats > .mini .seg'], before: (g) => g.openCourse(true),
    text: ['“Category weights”: each category is worth a set percent of the grade (Homework 30%, Exams 40%…). Most syllabi work this way.',
      '“Total points”: points earned ÷ points possible across everything, so weights do not apply and each category shows its share of the points instead. Brightspace decides which one a course starts with; switch it if your syllabus says otherwise.'] },
  { title: 'Categories', at: ['home', '.cat .cat-top'], before: (g) => g.openCourse(true),
    text: ['Rename a category, set its weight, drop the lowest N scores, choose whether scores combine by points or with every item counting equally, or make the whole category extra credit.',
      'The arrows reorder categories, + inserts a new one above, and the trash can removes it.'] },
  { title: 'Items', at: ['home', '.cat .item'], before: (g) => g.openCourse(true),
    text: ['Rename an item, change its max points, mark it EC (extra credit: adds points without counting against you), move it to another category, or remove it.',
      '“+ Item” adds something that is not in Brightspace yet; “Add category” at the bottom adds a whole new one, like a Final.'] },
  { title: 'Letter scale', at: ['home', '.scale'], before: (g) => g.openCourse(true),
    text: ['Set the minimum percent for each letter to match your syllabus. “Default scale” puts it back to A ≥ 93, A- ≥ 90 and so on.'] },
  { title: 'Saving and starting over', at: ['home', '.m-foot'], before: (g) => g.openCourse(true),
    text: ['Everything saves automatically on this computer; “Save scheme” just confirms it. When Brightspace adds grade items later, they show up in your scheme without undoing your edits.',
      '“Reset scheme to Brightspace” throws your edits away and starts again from the gradebook. “Reset what-ifs” clears only your what-if scores.'] },
];

/**
 * steps: the step list; key: the setting that records it was finished or skipped;
 * hooks: passed to each step's `before` (e.g. the Grades view's open/close helpers).
 */
export function createTour({ layer, store, steps = STEPS, key = 'tourDone', hooks = {}, label = 'Getting started', onEnd = null }) {
  let i = 0; let el = null; let lit = null; let seq = 0;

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
    seq++; unlight(); el?.remove(); el = null;
    await store.setSetting({ [key]: true });
    onEnd?.();
  }
  async function show() {
    const step = steps[i]; const first = i === 0; const last = i === steps.length - 1;
    const my = ++seq;
    if (step.before) { await step.before(hooks); await new Promise((r) => setTimeout(r, 80)); }
    if (my !== seq || !el) return; // a newer step was asked for meanwhile, or the tour was closed
    light(step); if (!lit) place();
    fill(el,
      h('div', { class: 'tour-top' },
        h('span', { class: 'tour-n num' }, first ? label : `${i} of ${steps.length - 1}`),
        h('button', { class: 'icon-btn sm', title: 'Skip', 'aria-label': 'Skip the walkthrough', onclick: finish }, icon('x', 14))),
      h('h3', null, step.title),
      step.text.map((p) => h('p', null, p)),
      h('div', { class: 'tour-dots', 'aria-hidden': 'true' }, steps.map((_, j) => h('i', { class: j === i ? 'on' : j < i ? 'past' : '' }))),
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
    el = h('div', { class: 'tour', role: 'dialog', 'aria-modal': 'false', 'aria-label': `BoilerBoard ${label.toLowerCase()} walkthrough`,
      onkeydown: (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); finish(); }
        else if (e.key === 'ArrowRight' && i < steps.length - 1) { i++; show(); }
        else if (e.key === 'ArrowLeft' && i > 0) { i--; show(); }
      } });
    layer.appendChild(el); show();
  }
  /** Put the highlight back after the screen re-rendered underneath (the predictor redraws often). */
  function relight() { if (el && lit && !lit.isConnected) light(steps[i]); }
  return { start, relight, get active() { return !!el; }, finish };
}
