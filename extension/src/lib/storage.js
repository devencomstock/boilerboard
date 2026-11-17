// Storage layer.
//   chrome.storage.sync  → my settings and edits, split into chunks to respect quotas
//                          (~100 KB total, 8 KB per item). Falls back to local with a warning.
//   chrome.storage.local → fetched/cached Brightspace + Gradescope data and bookkeeping.
// Outside an extension (unit tests, the dev preview page) an in-memory store is used.

import { demoUserDefaults } from './demo.js';

const hasChrome = typeof chrome !== 'undefined' && !!chrome.storage;

function memoryArea() {
  const data = new Map();
  return {
    async get(keys) {
      if (keys === null || keys === undefined) return Object.fromEntries(data);
      const list = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(list.filter((k) => data.has(k)).map((k) => [k, structuredClone(data.get(k))]));
    },
    async set(obj) { for (const [k, v] of Object.entries(obj)) data.set(k, structuredClone(v)); notify(obj); },
    async remove(keys) { for (const k of [].concat(keys)) data.delete(k); },
    async clear() { data.clear(); },
  };
}
const memListeners = new Set();
function notify(obj) { for (const fn of memListeners) { try { fn(Object.keys(obj)); } catch { /* listener error */ } } }

export const local = hasChrome ? chrome.storage.local : memoryArea();
export const sync = hasChrome ? chrome.storage.sync : memoryArea();
export const isExtension = hasChrome;

// ---------------------------------------------------------------- chunked sync sections

export const SECTIONS = ['settings', 'courses', 'tasks', 'grades'];
export const SYNC_ITEM_LIMIT = 8000;    // chrome: 8192 bytes per item (key + JSON value)
export const SYNC_TOTAL_LIMIT = 98000;  // chrome: 102400 bytes total; leave headroom
const FALLBACK_KEY = 'user_fallback';   // local copy used when sync quota is exceeded
const WARN_KEY = 'sync_warning';
const DEMO_USER_KEY = 'demo_user';

const bytes = (s) => new TextEncoder().encode(s).length;

/** Split a string into pieces whose stored size (JSON-encoded, plus key) fits one sync item. */
export function chunkString(str, limit = SYNC_ITEM_LIMIT, keyLen = 16) {
  const out = []; let i = 0;
  while (i < str.length) {
    let size = Math.min(str.length - i, limit);
    while (size > 1 && bytes(JSON.stringify(str.slice(i, i + size))) + keyLen > limit) size = Math.floor(size * 0.8);
    out.push(str.slice(i, i + size)); i += size;
  }
  return out;
}

export function defaultUser() {
  return {
    settings: {
      theme: 'gold', style: 'dark', keepAlive: true, notify: { d3: true, h24: true, h1: true }, demo: false,
      sidebarCollapsed: false, hideDone: false, original: false, examSchedule: true, tourDone: false, gradesTourDone: false,
    },
    // courses[id] = { nick, color, hidden (true|false|undefined=auto), links: [[label,url]], gsId }
    courses: { byId: {}, order: [] },
    // manual tasks, per-task overrides ({d: done 0|1, p: prio, t: when}) and read announcement ids
    tasks: { manual: [], ov: {}, read: [] },
    // grades[courseId] = { scheme, entries, target, mode }
    grades: {},
  };
}

function withDefaults(u) {
  const d = defaultUser();
  return {
    settings: { ...d.settings, ...(u.settings || {}), notify: { ...d.settings.notify, ...(u.settings?.notify || {}) } },
    courses: { byId: u.courses?.byId || {}, order: u.courses?.order || [] },
    tasks: { manual: u.tasks?.manual || [], ov: u.tasks?.ov || {}, read: u.tasks?.read || [] },
    grades: u.grades || {},
  };
}

async function readSyncSections() {
  const all = await sync.get(null);
  const out = {};
  for (const s of SECTIONS) {
    const n = all[`${s}#n`];
    if (!Number.isInteger(n)) continue;
    let json = '';
    for (let i = 0; i < n; i++) json += all[`${s}#${i}`] ?? '';
    try { out[s] = JSON.parse(json); } catch { /* corrupt section: fall back to defaults */ }
  }
  return out;
}

let demoMode = false;
/** Demo mode keeps its own scratch copy of "my edits" so fake data never mixes with real settings. */
export function setDemoMode(on) { demoMode = !!on; }

/** Load my settings and edits. */
export async function loadUser() {
  const fb = (await local.get(FALLBACK_KEY))[FALLBACK_KEY];
  const fromSync = await readSyncSections();
  const real = withDefaults({ ...fromSync, ...(fb || {}) });
  setDemoMode(real.settings.demo);
  if (!real.settings.demo) return real;
  const demo = (await local.get(DEMO_USER_KEY))[DEMO_USER_KEY];
  // Demo keeps real appearance settings but its own courses / tasks / grades.
  return withDefaults({ ...demoUserDefaults(), ...(demo || {}), settings: real.settings });
}

const lastWritten = new Map();

/** Save one section ('settings' | 'courses' | 'tasks' | 'grades'). Returns { ok, where }. */
export async function saveSection(section, value) {
  if (!SECTIONS.includes(section)) throw new Error('unknown section ' + section);
  if (demoMode && section !== 'settings') {
    const cur = (await local.get(DEMO_USER_KEY))[DEMO_USER_KEY] || {};
    await local.set({ [DEMO_USER_KEY]: { ...cur, [section]: value } });
    return { ok: true, where: 'demo' };
  }
  const json = JSON.stringify(value);
  const chunks = chunkString(json);
  const existing = await sync.get(null);
  const otherBytes = Object.entries(existing)
    .filter(([k]) => !k.startsWith(section + '#'))
    .reduce((a, [k, v]) => a + bytes(k) + bytes(JSON.stringify(v)), 0);
  const mine = chunks.reduce((a, c, i) => a + bytes(`${section}#${i}`) + bytes(JSON.stringify(c)), 0);
  const fallback = async (reason) => {
    const cur = (await local.get(FALLBACK_KEY))[FALLBACK_KEY] || {};
    await local.set({ [FALLBACK_KEY]: { ...cur, [section]: value }, [WARN_KEY]: { at: Date.now(), reason } });
    return { ok: true, where: 'local', warning: reason };
  };
  if (otherBytes + mine > SYNC_TOTAL_LIMIT) return fallback('Your BoilerBoard settings are larger than Chrome Sync allows, so they are being kept on this device only.');
  const payload = { [`${section}#n`]: chunks.length };
  chunks.forEach((c, i) => { payload[`${section}#${i}`] = c; });
  // Only write chunks that changed (Chrome limits sync writes per minute).
  const changed = {};
  for (const [k, v] of Object.entries(payload)) if (existing[k] !== v) changed[k] = v;
  const oldN = Number.isInteger(existing[`${section}#n`]) ? existing[`${section}#n`] : 0;
  const stale = []; for (let i = chunks.length; i < oldN; i++) stale.push(`${section}#${i}`);
  try {
    if (Object.keys(changed).length) await sync.set(changed);
    if (stale.length) await sync.remove(stale);
    for (const [k, v] of Object.entries(payload)) lastWritten.set(k, v);
    // This section fits in sync again: drop any stale local fallback copy of it.
    const fb = (await local.get(FALLBACK_KEY))[FALLBACK_KEY];
    if (fb && section in fb) {
      const { [section]: _drop, ...rest } = fb; // eslint-disable-line no-unused-vars
      if (Object.keys(rest).length) await local.set({ [FALLBACK_KEY]: rest }); else await local.remove([FALLBACK_KEY, WARN_KEY]);
    }
    return { ok: true, where: 'sync' };
  } catch (e) {
    return fallback('Chrome Sync refused the save (' + (e?.message || 'quota') + '), so your settings are being kept on this device only.');
  }
}

export async function syncWarning() { return (await local.get(WARN_KEY))[WARN_KEY] || null; }

// ---------------------------------------------------------------- local cache

export const CACHE_KEYS = { bs: 'cache_bs', gs: 'cache_gs', debug: 'debug', sent: 'notif_sent', notices: 'grade_notices', meta: 'meta', demoFlags: 'demo_flags' };
export const CACHE_TTL = 30 * 24 * 60 * 60 * 1000; // cached data expires after 30 days without a refresh

export async function loadCache() {
  const r = await local.get([CACHE_KEYS.bs, CACHE_KEYS.gs, CACHE_KEYS.notices]);
  return { bs: r[CACHE_KEYS.bs] || null, gs: r[CACHE_KEYS.gs] || null, notices: r[CACHE_KEYS.notices] || [] };
}

/** Delete cached source data that has not been refreshed for 30 days (data minimization). */
export async function expireCache(now = Date.now()) {
  const r = await local.get([CACHE_KEYS.bs, CACHE_KEYS.gs]);
  const dead = [];
  for (const key of [CACHE_KEYS.bs, CACHE_KEYS.gs]) {
    const c = r[key];
    if (c && now - (c.lastSuccess || c.savedAt || 0) > CACHE_TTL) dead.push(key);
  }
  if (dead.length) await local.remove([...dead, CACHE_KEYS.debug]);
  return dead;
}

// ---------------------------------------------------------------- export / import / delete

export async function exportAll() {
  return {
    app: 'BoilerBoard', exportedAt: new Date().toISOString(), version: 1,
    sync: await sync.get(null),
    // Raw debug captures are view-only and deliberately never exported.
    local: Object.fromEntries(Object.entries(await local.get(null)).filter(([k]) => k !== CACHE_KEYS.debug)),
  };
}

/** Restore an export. Only known keys are accepted; everything is treated as data. */
export async function importAll(obj) {
  if (!obj || obj.app !== 'BoilerBoard' || typeof obj.sync !== 'object' || typeof obj.local !== 'object') throw new Error('Not a BoilerBoard export file.');
  const okSync = Object.fromEntries(Object.entries(obj.sync || {}).filter(([k, v]) => SECTIONS.some((s) => k.startsWith(s + '#')) && (typeof v === 'string' || Number.isInteger(v))));
  const allowedLocal = new Set([...Object.values(CACHE_KEYS), FALLBACK_KEY, DEMO_USER_KEY]);
  const okLocal = Object.fromEntries(Object.entries(obj.local || {}).filter(([k]) => allowedLocal.has(k)));
  await sync.clear(); await local.clear(); lastWritten.clear();
  if (Object.keys(okSync).length) await sync.set(okSync);
  if (Object.keys(okLocal).length) await local.set(okLocal);
}

/** "Delete all my BoilerBoard data": clears sync + local storage. */
export async function deleteAll() { await sync.clear(); await local.clear(); lastWritten.clear(); }

/** Call `fn(areaName, changedKeys)` whenever stored data changes (any tab, any context). */
export function onStorageChanged(fn) {
  if (hasChrome) {
    const h = (changes, area) => fn(area, Object.keys(changes));
    chrome.storage.onChanged.addListener(h);
    return () => chrome.storage.onChanged.removeListener(h);
  }
  const h = (keys) => fn('memory', keys);
  memListeners.add(h);
  return () => memListeners.delete(h);
}
