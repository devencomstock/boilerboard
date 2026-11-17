// On Gradescope pages BoilerBoard injects no UI. Opening a Gradescope tab just asks the
// service worker to refresh, and (if the worker's own requests were bounced to a login
// page) refreshes from here instead, where the logged-in session is certain to apply.
(async () => {
  if (window.top !== window) return;
  try {
    const mod = await import(chrome.runtime.getURL('src/content/gradescope-main.js'));
    await mod.start();
  } catch (e) { console.debug('[BoilerBoard] Gradescope refresh skipped', e); }
})();
