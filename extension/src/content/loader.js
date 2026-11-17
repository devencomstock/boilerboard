// Content scripts cannot be ES modules, so this small loader imports the real one.
// If anything fails, the original Brightspace page is restored.
(async () => {
  if (window.top !== window) return;
  try {
    const mod = await import(chrome.runtime.getURL('src/content/main.js'));
    await mod.start();
  } catch (e) {
    document.documentElement.classList.remove('bb-home-pending', 'bb-home-on', 'bb-sb-open', 'bb-sb-rail');
    console.error('[BoilerBoard] failed to start; showing the original page.', e);
  }
})();
