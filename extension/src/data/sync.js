// Refresh orchestration. Runs in the service worker (normal case) or in a content
// script on an open Brightspace/Gradescope tab (fallback when the worker's requests
// don't carry the session). Either way results land in chrome.storage.local.
import { makeClient, AuthError } from './http.js';
import { syncBrightspace } from './brightspace.js';
import { syncGradescope } from './gradescope.js';
import { local, loadUser, saveSection, CACHE_KEYS, expireCache } from '../lib/storage.js';
import { demoCache } from '../lib/demo.js';
import { buildModel } from '../lib/model.js';
import { importScheme, mergeScheme, reconcileEntries } from '../lib/grades.js';
import { MIN } from '../lib/time.js';

export const REFRESH_PERIOD_MIN = 30;         // background refresh cadence
const MIN_GAP = 3 * MIN;                      // never hit a source more often than this
const MIN_GAP_MANUAL = 30 * 1000;             // …even when the Refresh button is mashed
const LOCK_TTL = 3 * MIN;

async function getMeta() { return (await local.get(CACHE_KEYS.meta))[CACHE_KEYS.meta] || {}; }
async function setMeta(patch) { const m = await getMeta(); await local.set({ [CACHE_KEYS.meta]: { ...m, ...patch } }); }

/** Everything a screen (or the badge) needs: my edits, source data (or demo data), and the view model. */
export async function loadState(now = Date.now()) {
  const user = await loadUser();
  const r = await local.get([CACHE_KEYS.bs, CACHE_KEYS.gs, CACHE_KEYS.notices, CACHE_KEYS.demoFlags]);
  const demo = !!user.settings.demo;
  const cache = demo ? demoCache(now, r[CACHE_KEYS.demoFlags] || {}) : { bs: r[CACHE_KEYS.bs] || null, gs: r[CACHE_KEYS.gs] || null };
  const notices = (r[CACHE_KEYS.notices] || []).filter((n) => !!n.demo === demo);
  return { user, cache, demo, notices, now, model: buildModel({ cache, user, now }) };
}

/** After Brightspace grades refresh: official grades replace my entries; my scheme edits are kept. */
export async function reconcileGrades(user, prevGrades, nextGrades, now, { demo = false } = {}) {
  let changed = false; const notices = [];
  const grades = structuredClone(user.grades || {});
  for (const [courseId, bs] of Object.entries(nextGrades || {})) {
    const ug = grades[courseId];
    if (!ug) continue;
    if (ug.scheme) {
      const merged = mergeScheme(ug.scheme, bs);
      if (JSON.stringify(merged) !== JSON.stringify(ug.scheme)) { ug.scheme = merged; changed = true; }
    }
    if (ug.entries && Object.keys(ug.entries).length) {
      const scheme = ug.scheme || importScheme(bs);
      const r = reconcileEntries(scheme, ug.entries, prevGrades?.[courseId]?.values || {}, bs.values || {});
      if (r.replaced) { ug.entries = r.entries; changed = true; notices.push({ courseId, at: now, posted: r.posted, replaced: r.replaced, demo }); }
    }
  }
  if (changed) await saveSection('grades', grades);
  if (notices.length) {
    const old = (await local.get(CACHE_KEYS.notices))[CACHE_KEYS.notices] || [];
    await local.set({ [CACHE_KEYS.notices]: [...notices, ...old].slice(0, 10) });
  }
  return { changed, notices, grades };
}

/**
 * Refresh one source ('bs' | 'gs').
 *   mode: 'service-worker' | 'content-script' (recorded so the debug panel shows which works)
 * Returns { status: 'ok' | 'skipped' | 'login' | 'error' }.
 */
export async function refreshSource(which, { mode = 'service-worker', manual = false, now = Date.now() } = {}) {
  const user = await loadUser();
  if (user.settings.demo) return { status: 'skipped', reason: 'demo mode' };
  const key = which === 'bs' ? CACHE_KEYS.bs : CACHE_KEYS.gs;
  const meta = await getMeta();
  const lastTry = meta[`${which}Attempt`] || 0;
  const prev = (await local.get(key))[key] || null;
  // A content script may retry right away when the service worker just hit a login wall.
  const retryAfterLogin = mode === 'content-script' && prev?.needsLogin && meta[`${which}Mode`] !== 'content-script';
  if (!retryAfterLogin && now - lastTry < (manual ? MIN_GAP_MANUAL : MIN_GAP)) return { status: 'skipped', reason: 'refreshed moments ago' };
  if (meta[`${which}Lock`] && now - meta[`${which}Lock`] < LOCK_TTL) return { status: 'skipped', reason: 'already refreshing' };
  await setMeta({ [`${which}Attempt`]: now, [`${which}Lock`]: now, [`${which}Mode`]: mode });

  const entries = []; const errors = [];
  const client = makeClient({ onDebug: (e) => { if (entries.length < 80) entries.push(e); } });
  const onError = (e) => errors.push(e);
  let result;
  try {
    let data;
    if (which === 'bs') {
      const byId = user.courses.byId || {};
      const hiddenIds = new Set(Object.entries(byId).filter(([, v]) => v.hidden === true).map(([id]) => id));
      const shownIds = new Set(Object.entries(byId).filter(([, v]) => v.hidden === false).map(([id]) => id));
      data = await syncBrightspace({ client, now, prev, hiddenIds, shownIds, onError });
      await reconcileGrades(user, prev?.grades, data.grades, now);
    } else {
      data = await syncGradescope({ client, prev, onError });
    }
    await local.set({ [key]: { ...data, lastSuccess: now, savedAt: now, staleSince: null, needsLogin: false, error: null, fetchMode: mode } });
    result = { status: 'ok', requests: client.requestCount };
  } catch (e) {
    const needsLogin = e instanceof AuthError;
    // Don't error loudly: keep the old data, mark it stale, and try again on the next visit.
    const stale = { ...(prev || {}), staleSince: prev?.staleSince || prev?.lastSuccess || now, needsLogin, error: needsLogin ? null : String(e?.message || e).slice(0, 200), savedAt: prev?.savedAt || now };
    await local.set({ [key]: stale });
    result = { status: needsLogin ? 'login' : 'error' };
  } finally {
    await setMeta({ [`${which}Lock`]: 0 });
  }
  // Debug panel: raw responses are viewable in Settings only, and never exported.
  const dbg = (await local.get(CACHE_KEYS.debug))[CACHE_KEYS.debug] || {};
  await local.set({ [CACHE_KEYS.debug]: { ...dbg, [which]: { at: now, mode, status: result.status, requests: client.requestCount, errors, entries } } });
  return result;
}

export async function refreshAll(opts = {}) {
  await expireCache(opts.now || Date.now());
  const bs = await refreshSource('bs', opts);
  const gs = await refreshSource('gs', opts);
  return { bs, gs };
}

/** Demo only: pretend the professor posted grades, to show official grades replacing my entries. */
export async function simulateProfessor(now = Date.now()) {
  const user = await loadUser();
  if (!user.settings.demo) return null;
  const before = demoCache(now, {}).bs.grades; const after = demoCache(now, { profPosted: true }).bs.grades;
  await local.set({ [CACHE_KEYS.demoFlags]: { profPosted: true } });
  return reconcileGrades(user, before, after, now, { demo: true });
}
