// Runs on every Brightspace page (top frame). Mounts, in shadow roots so styles can't clash:
//   - the navbar tools (keep-alive pill, Grades, BoilerBoard ↔ original switch, settings)
//   - the task sidebar
//   - the replaced homepage (only on the org homepage)
// and starts keep-alive, native course renaming, and a refresh.
import { createStore } from '../ui/store.js';
import { mountShadow } from '../ui/dom.js';
import { createHome } from '../ui/home.js';
import { createSidebar } from '../ui/sidebar.js';
import { createNavTools } from '../ui/navtools.js';
import { applyTheme } from '../ui/themes.js';
import { send, CODE_REV } from '../lib/messages.js';
import { isSidebarShortcut, isTyping } from '../lib/shortcut.js';
import { refreshSource } from '../data/sync.js';
import { startKeepAlive } from './keepalive.js';
import { startNativeNames } from './native-names.js';
import { makeClient } from '../data/http.js';
import { API, LANDING_ORG_TYPE_IDS, bsUrl } from '../config/endpoints.js';

const de = document.documentElement;
const mirror = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage blocked */ } };

// Pages where BoilerBoard stays out of the way entirely.
const isLogin = () => /^\/d2l\/(login|lp\/auth)/i.test(location.pathname);
// No sidebar while taking a quiz: nothing should distract from or sit on top of an attempt.
const isQuizAttempt = () => /\/quizzing\/user\/attempt\//i.test(location.pathname);

function navbarSlot() {
  // Light-DOM slot on the right of Brightspace's navbar header (see brightspace-theme.css for the structure).
  return document.querySelector('nav.d2l-navigation-s .d2l-labs-navigation-header-right')
    || document.querySelector('.d2l-navigation-s-main-wrapper');
}

export async function start() {
  if (isLogin() || document.getElementById('bb-sidebar-host')) return;
  const store = await createStore();
  const settings = () => store.state.user.settings;
  // Landing homepages: /d2l/home, or /d2l/home/{id} for the organization / campus org units.
  const learned = () => { try { return (localStorage.getItem('bb.homeIds') || '').split(',').filter(Boolean); } catch { return []; } };
  const homeIds = () => { const bs = store.state.cache?.bs; return [...new Set([...(bs?.homeIds || []), bs?.orgId, ...learned()].filter(Boolean).map(String))]; };
  const pathId = (/^\/d2l\/home\/(\d+)\/?$/.exec(location.pathname) || [])[1] || null;
  const homeNow = () => /^\/d2l\/home\/?$/.test(location.pathname) || (!!pathId && homeIds().includes(pathId));
  let isHome = de.classList.contains('bb-is-home') || homeNow();
  const hosts = [];
  const syncTheme = () => {
    const t = settings().theme || 'gold';
    const st = settings().style || 'dark';
    for (const el of [de, ...hosts]) applyTheme(el, t, st);
    de.setAttribute('data-bb-theme', t);
    mirror('bb.theme', t); mirror('bb.style', st === 'dark' ? null : st); mirror('bb.original', settings().original ? '1' : null);
    const ids = homeIds(); if (ids.length) mirror('bb.homeIds', ids.join(','));
  };

  // ---------------- sidebar (every page)
  let sidebarHost = null;
  if (!isQuizAttempt()) {
    sidebarHost = document.createElement('div'); sidebarHost.id = 'bb-sidebar-host';
    hosts.push(sidebarHost);
    const { wrap, ready } = mountShadow(sidebarHost);
    createSidebar(wrap, store, { variant: 'page', onCollapse: () => store.setSetting({ sidebarCollapsed: !settings().sidebarCollapsed }) });
    const syncSidebar = () => {
      const collapsed = !!settings().sidebarCollapsed;
      de.classList.toggle('bb-sb-open', !collapsed); de.classList.toggle('bb-sb-rail', collapsed);
    };
    store.subscribe(syncSidebar);
    de.appendChild(sidebarHost); // must be in the document for its stylesheet to load
    await ready; syncSidebar();
    // Ctrl+B (⌘B on Mac) collapses / expands the sidebar, except while typing
    window.addEventListener('keydown', (e) => {
      if (!isSidebarShortcut(e) || isTyping(e.composedPath())) return;
      e.preventDefault(); e.stopPropagation();
      store.setSetting({ sidebarCollapsed: !settings().sidebarCollapsed });
    }, true);
  }

  // ---------------- replaced homepage (org homepage only)
  let home = null;
  async function mountHome() {
    de.classList.add('bb-is-home');
    const host = document.createElement('div'); host.id = 'bb-home-host'; hosts.push(host);
    const { wrap, ready } = mountShadow(host);
    home = createHome(wrap, store);
    const anchor = document.querySelector('.d2l-page-main');
    if (!anchor) throw new Error('homepage container not found');
    anchor.parentNode.insertBefore(host, anchor);
    const syncHome = () => {
      const on = !settings().original;
      de.classList.toggle('bb-home-on', on);
      if (on) document.title = 'BoilerBoard · Brightspace';
      de.classList.remove('bb-home-pending');
    };
    await ready; syncHome();
    store.subscribe(syncHome);
    // Brightspace's own "Grades" link opens the BoilerBoard Grades view while on the homepage.
    document.addEventListener('click', (e) => {
      if (settings().original || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
      const a = e.composedPath().find((n) => n instanceof HTMLAnchorElement);
      if (!a || !a.closest?.('nav.d2l-navigation-s')) return;
      if (/\/d2l\/lms\/grades\//i.test(a.getAttribute('href') || '') || a.textContent.trim().toLowerCase() === 'grades') { e.preventDefault(); e.stopPropagation(); home.openGrades(); window.scrollTo(0, 0); }
    }, true);
  }

  if (isHome) await mountHome();
  // Dialogs opened from the homepage must not slide under the sidebar: tell them how much room it takes.
  const reserve = () => { const w = sidebarHost ? Math.round(sidebarHost.getBoundingClientRect().width) : 0; for (const el of hosts) el.style.setProperty('--bb-reserved-right', `${w}px`); };
  store.subscribe(() => setTimeout(reserve, 300)); window.addEventListener('resize', reserve); setTimeout(reserve, 400);

  // ---------------- navbar tools
  const keep = startKeepAlive(store);
  const toolsHost = document.createElement('span'); toolsHost.id = 'bb-navtools-host'; hosts.push(toolsHost);
  const tools = mountShadow(toolsHost);
  const nav = createNavTools(tools.wrap, store, {
    isHome: () => isHome,
    keepAlive: () => keep.state(),
    onToggleOriginal: () => store.setSetting({ original: !settings().original }),
    onGrades: () => {
      if (home && !settings().original) { home.openGrades(); window.scrollTo(0, 0); } else {
        // From any other page, go to the homepage and open the Grades view there.
        try { sessionStorage.setItem('bb.openGrades', '1'); } catch { /* ignore */ }
        location.href = '/d2l/home';
      }
    },
  });
  keep.onChange(() => nav.render());
  const placeTools = () => {
    if (toolsHost.isConnected && !toolsHost.classList.contains('bb-floating')) return;
    const slot = navbarSlot();
    if (slot) { toolsHost.classList.remove('bb-floating'); slot.insertBefore(toolsHost, slot.firstChild); } else if (!toolsHost.isConnected) { toolsHost.classList.add('bb-floating'); de.appendChild(toolsHost); }
  };
  placeTools();
  // The navbar is a web component that can render late or re-render: keep our controls attached.
  let tries = 0; const again = setInterval(() => { placeTools(); if (++tries > 20) clearInterval(again); }, 500);

  syncTheme(); store.subscribe(syncTheme);
  try { if (home && sessionStorage.getItem('bb.openGrades')) { sessionStorage.removeItem('bb.openGrades'); if (!settings().original) home.openGrades(); } } catch { /* ignore */ }

  startNativeNames(store);

  // First time on an unfamiliar /d2l/home/{id}: ask Brightspace what kind of page it is (one small
  // request). Organization and campus pages are landing homepages, so take over; the answer is
  // remembered, so every later visit is replaced instantly with no flash.
  if (!isHome && pathId && !(store.state.cache?.bs?.courses || []).some((c) => String(c.id) === pathId)) {
    try {
      const client = makeClient();
      const versions = await client.json(bsUrl(API.VERSIONS));
      const lp = versions.find((v) => v.ProductCode === 'lp')?.LatestVersion;
      const info = lp ? await client.json(bsUrl(API.MY_ENROLLMENT, { lp, ou: pathId })) : null;
      const type = info?.OrgUnit?.Type;
      if (type && (LANDING_ORG_TYPE_IDS.includes(type.Id) || /^(organization|campus)$/i.test(type.Code || ''))) {
        mirror('bb.homeIds', [...new Set([...homeIds(), pathId])].join(','));
        isHome = true; await mountHome(); syncTheme(); nav.render();
      }
    } catch { /* not logged in or not enrolled there: leave the page alone */ }
  }

  // ---------------- refresh on visit
  if (!store.state.demo) {
    // An out-of-date background worker (extension not reloaded after an update) would keep
    // writing data without the newer fields. Fetch from this tab instead, and say so.
    const st = await send('status');
    if (st && st.rev !== CODE_REV) {
      store.setUi({ staleWorker: true });
      await refreshSource('bs', { mode: 'content-script', manual: true });
      await store.reload?.();
      return;
    }
    const r = await send('refresh', { manual: false });
    // If the service worker's own requests were bounced to a login page while this tab is
    // clearly logged in, fetch from here instead (same-origin, session certain to apply).
    if (r?.bs?.status === 'login' || r === null) await refreshSource('bs', { mode: 'content-script' });
  }
}
