// Keep-alive: while a Brightspace tab is open, make the same request Brightspace's own
// "your session is about to expire → stay signed in" dialog makes, at most every 10 minutes.
//
// How Brightspace does it (read from D2L.PT.Auth.SessionTimeout on the live page):
//   - the dialog's button POSTs to /d2l/lp/auth/session/extend
//   - the reply carries { session: { HasExpired, KeepAlive } }
//   - on KeepAlive, Brightspace writes localStorage['Session.LastAccessed'] = now, and its idle
//     timer (in every open tab) restarts when it sees that storage change
// We do exactly those steps. We do NOT touch Purdue's Microsoft login or MFA: if the session
// has really expired, we stop and show "Please log in again".
import { KEEPALIVE, BRIGHTSPACE_ORIGIN } from '../config/endpoints.js';

const LAST_PING_KEY = 'bb.keepalive.last'; // shared across tabs so they don't each ping
const CHECK_EVERY = 60 * 1000;

export function parseExtendReply(text) {
  try {
    const json = JSON.parse(String(text).replace(/^\s*while\s*\(\s*1\s*\)\s*;?/, ''));
    const s = json?.Data?.session || {};
    return { expired: s.HasExpired === true, keepAlive: s.KeepAlive === true };
  } catch { return { expired: false, keepAlive: false, unreadable: true }; }
}

export function startKeepAlive(store) {
  let state = 'active'; const listeners = new Set();
  const set = (s) => { if (s !== state) { state = s; listeners.forEach((fn) => fn(s)); } };
  const ls = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const loaded = Date.now();

  async function tick() {
    if (!store.state.user.settings.keepAlive) return set('off');
    // Brightspace itself marks an expired session; don't try to revive it.
    const expiredFlag = ls(KEEPALIVE.EXPIRED_KEY);
    if (expiredFlag && expiredFlag !== '0') return set('expired');
    if (state === 'off') set('active');
    const now = Date.now();
    const last = Math.max(Number(ls(LAST_PING_KEY)) || 0, loaded); // loading the page was activity already
    if (now - last < KEEPALIVE.MIN_INTERVAL_MS) return;
    try { localStorage.setItem(LAST_PING_KEY, String(now)); } catch { /* ignore */ }
    try {
      const token = ls(KEEPALIVE.XSRF_STORAGE_KEY) || '';
      const res = await fetch(BRIGHTSPACE_ORIGIN + KEEPALIVE.PATH, {
        method: 'POST', credentials: 'include', cache: 'no-store', redirect: 'follow',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `d2l_referrer=${encodeURIComponent(token)}`,
      });
      const bounced = new URL(res.url).origin !== BRIGHTSPACE_ORIGIN || /\/d2l\/login/i.test(new URL(res.url).pathname);
      if (res.status === 401 || res.status === 403 || bounced) return set('expired');
      if (!res.ok) return; // server hiccup: try again next interval
      const r = parseExtendReply(await res.text());
      if (r.expired) return set('expired');
      if (r.keepAlive) {
        // Same bookkeeping Brightspace does, so its "about to expire" timer restarts in this tab too.
        const old = ls(KEEPALIVE.LAST_ACCESSED_KEY); const value = String(Date.now());
        try {
          localStorage.setItem(KEEPALIVE.LAST_ACCESSED_KEY, value);
          window.dispatchEvent(new StorageEvent('storage', { key: KEEPALIVE.LAST_ACCESSED_KEY, oldValue: old, newValue: value, storageArea: localStorage, url: location.href }));
        } catch { /* ignore */ }
      }
      set('active');
    } catch { /* offline: try again next interval */ }
  }

  setInterval(tick, CHECK_EVERY);
  store.subscribe(() => { if (!store.state.user.settings.keepAlive) set('off'); else if (state === 'off') set('active'); });
  tick();
  return { state: () => state, onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
}
