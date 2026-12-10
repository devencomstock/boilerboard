// One store per page/context. Holds the loaded state (my edits + source data + view model),
// re-loads when storage changes anywhere, and exposes every action the UI can take.
import { loadState, simulateProfessor, refreshAll } from '../data/sync.js';
import { saveSection, onStorageChanged, local, CACHE_KEYS } from '../lib/storage.js';
import { send } from '../lib/messages.js';
import { cleanLabel, safeColor, userUrl } from '../lib/sanitize.js';
import { NICK_MAX } from '../lib/model.js';
import { buildIcs } from '../lib/ics.js';
import { REPEAT_DAYS, seriesId } from '../lib/tasks.js';

// exam location / seat live in the per-task overrides as { l, s }
function placeInto(ov, id, loc, seat) {
  const l = cleanLabel(String(loc || ''), 40); const s = cleanLabel(String(seat || ''), 16);
  const cur = { ...(ov[id] || {}) }; delete cur.l; delete cur.s;
  if (l) cur.l = l; if (s) cur.s = s;
  if (Object.keys(cur).length) ov[id] = cur; else delete ov[id];
}
import { importScheme, mergeScheme, buildScores, cleanCurve } from '../lib/grades.js';

export async function createStore() {
  const listeners = new Set();
  const store = {
    state: await loadState(),
    // view-only state shared by the homepage and sidebar in this tab
    ui: { source: 'all', day: null, view: 'home', refreshing: false, weekOffset: 0 },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit() { for (const fn of listeners) { try { fn(store); } catch (e) { console.error('[BoilerBoard] render error', e); } } },
  };

  let reloadTimer = null;
  async function reload() { store.state = await loadState(); store.emit(); }
  const scheduleReload = () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(reload, 60); };
  onStorageChanged(scheduleReload);
  setInterval(() => { store.state = { ...store.state, now: Date.now() }; reload(); }, 60 * 1000); // keep countdowns fresh

  const user = () => store.state.user;
  async function save(section) {
    const r = await saveSection(section, user()[section]);
    await reload();
    return r;
  }

  Object.assign(store, {
    reload,
    setUi(patch) { Object.assign(store.ui, patch); store.emit(); },

    // ---- settings
    async setSetting(patch) { Object.assign(user().settings, patch); return save('settings'); },
    async setNotify(key, on) { user().settings.notify = { ...user().settings.notify, [key]: !!on }; return save('settings'); },

    // ---- tasks
    async toggleDone(taskId) {
      const t = store.state.model.tasks.find((x) => x.id === taskId); if (!t) return;
      const ov = user().tasks.ov; ov[taskId] = { ...(ov[taskId] || {}), d: t.done ? 0 : 1, t: Date.now() };
      return save('tasks');
    },
    async cyclePrio(taskId) {
      const t = store.state.model.tasks.find((x) => x.id === taskId); if (!t) return;
      const ov = user().tasks.ov; ov[taskId] = { ...(ov[taskId] || {}), p: (t.prio % 3) + 1 };
      return save('tasks');
    },
    /** `exam: true` adds an exam date (shown in the homepage countdowns, never "overdue"). */
    /** `repeat: { every: 7|14, until: ms }` repeats it weekly / every two weeks until that date. */
    async addTask({ title, courseId, due, prio, exam = false, repeat = null, loc = '', seat = '' }) {
      const clean = cleanLabel(title, 140);
      if (!clean || !Number.isFinite(due)) return null;
      const rep = repeat && REPEAT_DAYS.includes(repeat.every) && Number.isFinite(repeat.until) && repeat.until > due ? { rep: repeat.every, until: repeat.until } : {};
      const id = 'm:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      if (exam) placeInto(user().tasks.ov, id, loc, seat);
      user().tasks.manual.push({ id, title: clean, courseId: String(courseId || 'me'), due, prio: [1, 2, 3].includes(prio) ? prio : 2, ...(exam ? { exam: true } : {}), ...rep });
      return save('tasks');
    },
    /** Where an exam is (building + room) and my seat; both optional, blank clears. */
    async setExamInfo(taskId, { loc = '', seat = '' }) {
      placeInto(user().tasks.ov, taskId, loc, seat);
      return save('tasks');
    },
    async deleteTask(taskId) {
      // deleting any week of a repeating task removes the whole series
      const base = seriesId(taskId); const ov = user().tasks.ov;
      user().tasks.manual = user().tasks.manual.filter((m) => m.id !== base);
      for (const k of Object.keys(ov)) if (k === base || k.startsWith(base + '@')) delete ov[k];
      return save('tasks');
    },
    async markRead(annId) {
      const read = new Set(user().tasks.read); if (read.has(annId)) return;
      read.add(annId); user().tasks.read = [...read].slice(-300);
      return save('tasks');
    },

    async markAllRead() {
      const read = new Set(user().tasks.read); for (const a of store.state.model.announcements) read.add(a.id);
      user().tasks.read = [...read].slice(-300); return save('tasks');
    },

    // ---- courses
    async setCourse(id, patch) {
      const cur = { ...(user().courses.byId[id] || {}) };
      if ('nick' in patch) { const n = cleanLabel(patch.nick, NICK_MAX); if (n) cur.nick = n; else delete cur.nick; }
      if ('color' in patch) { if (patch.color) cur.color = safeColor(patch.color); else delete cur.color; }
      if ('hidden' in patch) cur.hidden = !!patch.hidden;
      if ('pin' in patch) { if (patch.pin) cur.pin = true; else delete cur.pin; }
      if ('gsId' in patch) { if (patch.gsId) cur.gsId = String(patch.gsId); else delete cur.gsId; }
      if ('links' in patch) cur.links = (patch.links || []).map(([l, u]) => [cleanLabel(l, 24), userUrl(u)]).filter(([l, u]) => l && u).slice(0, 8);
      user().courses.byId[id] = cur;
      return save('courses');
    },
    async resetCourse(id) {
      const cur = { ...(user().courses.byId[id] || {}) }; delete cur.nick; delete cur.color;
      user().courses.byId[id] = cur; return save('courses');
    },
    async reorderCourses(ids) { user().courses.order = ids.map(String); return save('courses'); },

    // ---- grades
    /** Scheme + scores for one course, ready for the grade math. */
    gradeData(courseId) {
      const bs = store.state.model.grades[courseId] || { categories: [], items: [], values: {} };
      const ug = user().grades[courseId] || {};
      const scheme = ug.scheme ? mergeScheme(ug.scheme, bs) : importScheme(bs);
      return { scheme, scores: buildScores(scheme, bs.values, ug.entries || {}), entries: ug.entries || {}, target: ug.target ?? 'A', mode: ug.mode || 'me', curve: cleanCurve(ug.curve), hasData: scheme.categories.length > 0, bs };
    },
    async setEntry(courseId, itemId, kind, value, bsNow = null) {
      const g = user().grades[courseId] = user().grades[courseId] || {};
      const entries = g.entries = g.entries || {};
      const e = { ...(entries[itemId] || {}) };
      if (value === null || !Number.isFinite(value)) { delete e[kind]; if (kind === 'me') delete e.bsAtEntry; } else {
        e[kind] = value;
        if (kind === 'me') e.bsAtEntry = bsNow; // what Brightspace showed when I typed this (nothing, or 0)
      }
      if (Object.keys(e).length) entries[itemId] = e; else delete entries[itemId];
      return save('grades');
    },
    async resetWhatIfs(courseId) {
      const entries = user().grades[courseId]?.entries || {};
      for (const [id, e] of Object.entries(entries)) { delete e.wi; if (!Object.keys(e).length) delete entries[id]; }
      return save('grades');
    },
    async saveScheme(courseId, scheme) {
      const g = user().grades[courseId] = user().grades[courseId] || {};
      g.scheme = { ...scheme, edited: true };
      return save('grades');
    },
    async resetScheme(courseId) { const g = user().grades[courseId]; if (g) delete g.scheme; return save('grades'); },
    async setGradePref(courseId, patch) {
      const g = user().grades[courseId] = user().grades[courseId] || {};
      Object.assign(g, patch); return save('grades');
    },
    async dismissNotice(at) {
      const all = (await local.get(CACHE_KEYS.notices))[CACHE_KEYS.notices] || [];
      await local.set({ [CACHE_KEYS.notices]: all.filter((n) => n.at !== at) });
    },
    simulateProfessor: () => simulateProfessor(),

    // ---- data
    async refresh() {
      if (store.state.demo) return { demo: true };
      store.ui.refreshing = true; store.emit();
      // an out-of-date background worker would save data without newer fields: fetch from this page
      const r = store.ui.staleWorker ? await refreshAll({ mode: 'content-script', manual: true }) : await send('refresh', { manual: true });
      store.ui.refreshing = false; await reload();
      return r;
    },
    /** .ics of every unfinished deadline (course nickname in the title, link in the description). */
    ics() {
      const m = store.state.model;
      const tasks = m.tasks.filter((t) => !t.done && t.due >= store.state.now - 24 * 3600 * 1000);
      return buildIcs(tasks, (t) => m.courseById.get(t.courseId)?.nick || '', store.state.now);
    },
  });
  return store;
}
