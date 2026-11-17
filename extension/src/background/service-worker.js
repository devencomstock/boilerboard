// BoilerBoard service worker: background refresh, icon badge, desktop notifications.
// No remote code, no analytics; the only network requests are the Brightspace and
// Gradescope fetches in src/data/.
import { refreshAll, loadState, REFRESH_PERIOD_MIN } from '../data/sync.js';
import { local, CACHE_KEYS, expireCache } from '../lib/storage.js';
import { validateMessage, CODE_REV } from '../lib/messages.js';
import { countDueSoon, countOverdue } from '../lib/tasks.js';
import { dueNotifications, nextNotificationTime, notificationText, pruneSent, badgeState } from '../lib/notify.js';
import { trustedUrl } from '../lib/sanitize.js';

const ALARM_REFRESH = 'bb-refresh';
const ALARM_TICK = 'bb-tick';       // keeps the badge and countdown-based notifications current
const ALARM_NOTIFY = 'bb-notify';   // fires exactly when the next reminder is due
const NOTIF_URLS = 'notif_urls';
const HOME = 'https://purdue.brightspace.com/d2l/home';

async function ensureAlarms() {
  if (!(await chrome.alarms.get(ALARM_REFRESH))) chrome.alarms.create(ALARM_REFRESH, { delayInMinutes: 1, periodInMinutes: REFRESH_PERIOD_MIN });
  if (!(await chrome.alarms.get(ALARM_TICK))) chrome.alarms.create(ALARM_TICK, { delayInMinutes: 1, periodInMinutes: 5 });
}

/** Recompute the badge, show any reminders that are due, and schedule the next one. */
let computing = null;
function recompute() {
  if (computing) return computing;
  computing = (async () => {
    try {
      const now = Date.now();
      const { model, user, demo } = await loadState(now);
      const badge = badgeState(countDueSoon(model.tasks, now), countOverdue(model.tasks, now));
      await chrome.action.setBadgeText({ text: badge.text });
      await chrome.action.setBadgeBackgroundColor({ color: badge.color });
      if (chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
      if (demo) { await chrome.alarms.clear(ALARM_NOTIFY); return; } // never notify about fake demo tasks

      const r = await local.get([CACHE_KEYS.sent, NOTIF_URLS]);
      let sent = pruneSent(r[CACHE_KEYS.sent] || {}, now);
      const urls = r[NOTIF_URLS] || {};
      const { fire, mark } = dueNotifications(model.tasks, now, user.settings.notify, sent);
      for (const key of mark) sent[key] = now;
      for (const n of fire) {
        sent[n.key] = now; // recorded before showing, so a reminder can never be duplicated
        const course = model.courseById.get(n.task.courseId);
        const { title, message } = notificationText(n.task, n.kind, course && !course.personal ? course.nick : '', now);
        urls[n.key] = n.task.url || HOME;
        // Notifications show the task and its deadline only; grades are never included.
        chrome.notifications.create(n.key, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'), title, message, priority: n.kind === 'h1' ? 2 : 1 });
      }
      const keep = Object.fromEntries(Object.entries(urls).filter(([k]) => sent[k]));
      await local.set({ [CACHE_KEYS.sent]: sent, [NOTIF_URLS]: keep });
      const next = nextNotificationTime(model.tasks, now, user.settings.notify, sent);
      if (next) chrome.alarms.create(ALARM_NOTIFY, { when: Math.max(next, now + 5000) }); else await chrome.alarms.clear(ALARM_NOTIFY);
    } catch (e) { console.warn('[BoilerBoard] recompute failed', e); } finally { computing = null; }
  })();
  return computing;
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureAlarms();
  // Clicking the toolbar icon opens the side panel (same sidebar, for Gradescope and other sites).
  try { await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }); } catch { /* older Chrome */ }
  await recompute();
});
chrome.runtime.onStartup.addListener(async () => { await ensureAlarms(); await expireCache(); await recompute(); });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_REFRESH) { await refreshAll({ mode: 'service-worker' }); await recompute(); } else if (alarm.name === ALARM_TICK || alarm.name === ALARM_NOTIFY) await recompute();
});

// Anything that changes tasks (a refresh from any context, a checked box, a new manual task,
// a settings toggle) lands in storage, so that is the single trigger for badge + reminders.
const IGNORED = new Set([CACHE_KEYS.sent, CACHE_KEYS.meta, CACHE_KEYS.debug, NOTIF_URLS]);
let debounce = null;
chrome.storage.onChanged.addListener((changes) => {
  if (Object.keys(changes).every((k) => IGNORED.has(k))) return;
  clearTimeout(debounce); debounce = setTimeout(recompute, 400);
});

chrome.notifications.onClicked.addListener(async (id) => {
  const urls = (await local.get(NOTIF_URLS))[NOTIF_URLS] || {};
  const url = trustedUrl(urls[id]) || HOME; // only ever opens Brightspace or Gradescope
  chrome.notifications.clear(id);
  await chrome.tabs.create({ url });
});

// Every message is validated: it must come from this extension and match a known shape.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!validateMessage(msg, sender, chrome.runtime.id)) return false;
  (async () => {
    switch (msg.type) {
      case 'refresh': { await ensureAlarms(); const r = await refreshAll({ mode: 'service-worker', manual: msg.manual === true }); await recompute(); return r; }
      case 'recompute': await recompute(); return { ok: true };
      case 'open-options': await chrome.runtime.openOptionsPage(); return { ok: true };
      case 'open-url': { const url = trustedUrl(msg.url); if (url) await chrome.tabs.create({ url }); return { ok: !!url }; }
      case 'status': return { ok: true, version: chrome.runtime.getManifest().version, rev: CODE_REV };
      default: return { ok: false };
    }
  })().then(sendResponse, (e) => sendResponse({ ok: false, error: String(e?.message || e).slice(0, 120) }));
  return true; // async response
});
// Opening the side panel must happen synchronously inside the user gesture, so it gets its own listener.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!validateMessage(msg, sender, chrome.runtime.id) || msg.type !== 'open-panel') return false;
  if (sender.tab?.id !== undefined) chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
  return false;
});
