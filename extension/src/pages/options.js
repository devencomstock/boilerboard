// Settings page: appearance, features, notifications, courses (hide/show + Gradescope
// matching), my data (export / import / delete everything), and the debug panel.
import { createStore } from '../ui/store.js';
import { h, clear, fill, icon, toast, download } from '../ui/dom.js';
import { THEMES, applyTheme } from '../ui/themes.js';
import { stylePicker } from '../ui/style-picker.js';
import { exportAll, importAll, deleteAll, syncWarning, local, CACHE_KEYS, isExtension } from '../lib/storage.js';
import { ago } from '../lib/time.js';
import { EXAM_SCHEDULE } from '../lib/exam-schedule-data.js';
import { send } from '../lib/messages.js';

const DISCLAIMER = 'BoilerBoard is an independent student project, not affiliated with or endorsed by Purdue University, D2L/Brightspace, or Gradescope/Turnitin. Grade calculations are estimates; your official grade is whatever your instructor and Brightspace record.';

const app = document.getElementById('app');
const store = await createStore();
let confirmDelete = false; let debug = {}; let warning = null; let showDebug = false;

async function loadExtras() {
  debug = (await local.get(CACHE_KEYS.debug))[CACHE_KEYS.debug] || {};
  warning = await syncWarning();
}

const sw = (on, fn, label) => h('span', { class: `switch ${on ? 'on' : ''}`, role: 'switch', tabindex: '0', 'aria-checked': String(!!on), 'aria-label': label, onclick: fn,
  onkeydown: (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fn(); } } });
const row = (title, sub, control) => h('div', { class: 'prow' }, h('div', { class: 'pl' }, title, sub ? h('small', null, sub) : null), control);
const card = (title, desc, ...kids) => h('section', { class: 'panel-card' }, h('h2', null, title), desc ? h('div', { class: 'desc' }, desc) : null, ...kids);

function courseRows(model) {
  const all = [...model.courses, ...model.hiddenCourses];
  if (!all.length) return [h('div', { class: 'empty' }, icon('info', 15), 'No courses yet. Open Brightspace while logged in, or turn on demo mode.')];
  return all.map((c) => {
    const guess = c.gsChoice ? null : c.gs;
    const select = h('select', { class: 'field', 'aria-label': `Gradescope course for ${c.nick}`, onchange: (e) => store.setCourse(c.id, { gsId: e.target.value }) },
      h('option', { value: '', selected: !c.gsChoice }, guess ? `Auto: ${guess.short || guess.name}` : 'Auto (no match found)'),
      h('option', { value: 'none', selected: c.gsChoice === 'none' }, 'None'),
      model.gsCourses.map((g) => h('option', { value: g.id, selected: String(c.gsChoice) === String(g.id) }, `${g.short || g.name}${g.term ? ' · ' + g.term : ''}`)));
    return h('div', { class: 'crow', style: { opacity: c.hidden ? '.6' : '1' } },
      h('span', { class: 'sw-dot', style: { background: c.hidden ? 'var(--border2)' : c.color } }),
      h('div', { class: 'nm' }, c.nick, h('small', { title: c.name }, c.hidden ? `${c.name} · hidden${c.autoHidden ? ' automatically (' + c.autoHidden + ')' : ' by you'}` : c.name)),
      select,
      h('button', { class: 'btn sm', onclick: () => store.setCourse(c.id, { hidden: !c.hidden }) }, icon(c.hidden ? 'eye' : 'eye-off', 13), c.hidden ? 'Show' : 'Hide'));
  });
}

function debugPanel(model) {
  const block = (key, label) => {
    const d = debug[key]; const src = model.sources[key];
    return h('div', null,
      h('div', { class: 'prow' }, h('div', { class: 'pl' }, label,
        h('small', null, `Last success: ${src.lastSuccess ? new Date(src.lastSuccess).toLocaleString() : 'never'}${src.staleSince ? ' · stale since ' + new Date(src.staleSince).toLocaleString() : ''}${src.needsLogin ? ' · needs login' : ''}${src.error ? ' · error: ' + src.error : ''}`),
        h('small', null, d ? `Last attempt ${ago(d.at, Date.now())} via ${d.mode} · ${d.status} · ${d.requests} requests · ${d.errors.length} endpoint errors` : 'No refresh recorded yet.'),
        src.mode ? h('small', null, `Fetch approach that last worked: ${src.mode}`) : null)),
      d?.errors?.length ? h('pre', null, d.errors.map((e) => `course ${e.course} · ${e.part}: ${e.status}`).join('\n')) : null,
      (d?.entries || []).map((e) => h('details', null,
        h('summary', null, h('span', { class: `st ${e.status === 200 ? 'good' : 'bad'}` }, String(e.status)), h('span', null, e.path), h('span', { style: { marginLeft: 'auto' } }, `${e.ms} ms`)),
        h('pre', null, e.sample || '(no body)'))));
  };
  return h('div', { class: 'debug' }, block('bs', 'Brightspace'), block('gs', 'Gradescope'));
}

function render() {
  const { model, user, demo } = store.state; const s = user.settings;
  applyTheme(document.documentElement, s.theme, s.style);
  const version = isExtension ? chrome.runtime.getManifest().version : 'dev';
  fill(app, 
    h('div', { class: 'brand', style: { marginBottom: '10px' } }, h('div', { class: 'mark' }, 'B'), h('span', null, 'BoilerBoard')),
    h('h1', null, 'Settings'),
    h('p', { class: 'lead' }, 'Free, no accounts, no upsells. Everything stays on this device.'),
    warning ? h('div', { class: 'warnbox' }, warning.reason) : null,

    card('Appearance', 'Style is the overall look. The accent color is used for highlights, Brightspace’s navbar and course pages (Minimal stays monochrome).',
      stylePicker(s.style, (k) => store.setSetting({ style: k })),
      h('div', { class: 'desc', style: { margin: '14px 0 8px' } }, 'Accent color'),
      h('div', { class: 'swatches' }, Object.entries(THEMES).map(([key, t]) =>
        h('button', { class: `sw ${s.theme === key ? 'on' : ''}`, title: t.name, 'aria-label': `${t.name} accent`, 'aria-pressed': String(s.theme === key), style: { background: `linear-gradient(135deg, ${t.accent}, ${t.hi})`, width: '44px', height: '44px' }, onclick: () => store.setSetting({ theme: key }) }))),
      h('div', { class: 'desc', style: { marginTop: '8px', marginBottom: '0' } }, `Current: ${(THEMES[s.theme] || THEMES.gold).name}`)),

    card('Features', null,
      row('BoilerBoard homepage', 'Replace the main Brightspace homepage. Course homepages always stay as they are.', sw(!s.original, () => store.setSetting({ original: !s.original }), 'BoilerBoard homepage')),
      row('Keep Brightspace session alive', 'While a Brightspace tab is open, prevent the idle logout (at most one request every 10 minutes). Never touches Purdue login or MFA.', sw(s.keepAlive, () => store.setSetting({ keepAlive: !s.keepAlive }), 'Keep session alive')),
      row('Purdue exam schedules', `Add your evening exams and finals automatically (date, time and rooms) by matching your sections against Purdue’s published schedules for ${EXAM_SCHEDULE.label} (as of ${EXAM_SCHEDULE.asOf}). Dates can change: check with your instructor.`, sw(s.examSchedule !== false, () => store.setSetting({ examSchedule: s.examSchedule === false }), 'Exam schedule')),
      row('Sidebar starts collapsed', null, sw(s.sidebarCollapsed, () => store.setSetting({ sidebarCollapsed: !s.sidebarCollapsed }), 'Sidebar collapsed')),
      row('Getting-started tour', 'Walk through every feature again on your next visit to the BoilerBoard homepage.', h('button', { class: 'btn sm', onclick: async () => { await store.setSetting({ tourDone: false }); toast(app, 'The tour will start on your Brightspace homepage'); } }, 'Show the tour again')),
      row('Demo mode', 'Show realistic fake data so every feature works without logging in. Your real data is untouched.', sw(s.demo, () => store.setSetting({ demo: !s.demo }), 'Demo mode'))),

    card('Notifications', 'Desktop reminders before each deadline, only for unfinished tasks. Notifications never include grades.',
      [['d3', '3 days before'], ['h24', '24 hours before'], ['h1', '1 hour before']].map(([k, l]) => row(l, null, sw(s.notify[k], () => store.setNotify(k, !s.notify[k]), l)))),

    card('Courses', 'Hide past semesters and non-course pages, and match each course to its Gradescope course. Rename and recolor from the pencil on each course card.',
      ...courseRows(model)),

    card('Your data', 'Settings and your edits are stored in Chrome Sync; fetched Brightspace/Gradescope data is cached only on this device and expires after 30 days without a refresh. Nothing is ever sent anywhere else.',
      h('div', { class: 'btnrow' },
        h('button', { class: 'btn', onclick: async () => { download(`boilerboard-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportAll(), null, 2), 'application/json'); toast(app, 'Exported everything BoilerBoard has stored'); } }, icon('download', 14), 'Export JSON'),
        h('label', { class: 'btn', style: { cursor: 'pointer' } }, icon('upload', 14), 'Import JSON',
          h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
            const file = e.target.files[0]; if (!file) return;
            try { await importAll(JSON.parse(await file.text())); await store.reload(); toast(app, 'Import complete'); } catch (err) { toast(app, `Import failed: ${String(err.message || err).slice(0, 80)}`); }
            e.target.value = '';
          } })),
        h('button', { class: 'btn', onclick: async () => { const r = await store.refresh(); await loadExtras(); render(); toast(app, r?.demo ? 'Demo mode is on: nothing to refresh' : 'Refreshed'); } }, icon('refresh-cw', 14), 'Refresh now'),
        h('button', { class: 'btn danger', onclick: async () => {
          if (!confirmDelete) { confirmDelete = true; render(); setTimeout(() => { confirmDelete = false; render(); }, 6000); return; }
          confirmDelete = false; await deleteAll(); await send('recompute'); await store.reload(); await loadExtras(); toast(app, 'All BoilerBoard data deleted');
        } }, icon('trash-2', 14), confirmDelete ? 'Click again to delete everything (cannot be undone)' : 'Delete all my BoilerBoard data'))),

    card('Debug', 'For fixing things when Brightspace or Gradescope change. Raw responses below are viewable here only: they are never exported or sent anywhere, and are cleared by “Delete all my data”.',
      h('div', { class: 'btnrow', style: { marginTop: '0', marginBottom: '8px' } }, h('button', { class: 'btn sm', onclick: async () => { showDebug = !showDebug; await loadExtras(); render(); } }, icon('bug', 13), showDebug ? 'Hide details' : 'Show details')),
      showDebug ? debugPanel(model) : null),

    h('p', { class: 'footer-note' }, DISCLAIMER, h('br'), `BoilerBoard ${version}${demo ? ' · demo mode' : ''} · MIT license · no analytics, no tracking, no remote code.`));
}

await loadExtras();
store.subscribe(render);
render();
