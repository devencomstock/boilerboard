// Runs at document_start on Brightspace, before anything is painted.
// Decides synchronously whether this is the org homepage that BoilerBoard replaces, so
// early.css can hide the native content without a flash. Only non-sensitive flags are
// read from page localStorage (mirrors of BoilerBoard settings written by main.js).
(() => {
  if (window.top !== window) return;
  const de = document.documentElement;
  let orgId = null; let original = false; let theme = null;
  try {
    orgId = localStorage.getItem('bb.orgId');
    original = localStorage.getItem('bb.original') === '1';
    theme = localStorage.getItem('bb.theme');
  } catch { /* storage blocked: fall through with defaults */ }
  const path = location.pathname.replace(/\/+$/, '');
  // Replace ONLY the main org homepage; course homepages (/d2l/home/{orgUnitId}) stay native.
  const isHome = path === '/d2l/home' || (!!orgId && path === '/d2l/home/' + orgId);
  de.classList.add('bb-on');
  if (theme) de.setAttribute('data-bb-theme', theme);
  if (!isHome) return;
  de.classList.add('bb-is-home');
  if (original) return;
  de.classList.add('bb-home-pending');
  // Safety net: if BoilerBoard has not taken over within 8 seconds, show the original page.
  setTimeout(() => { if (!de.classList.contains('bb-home-on')) de.classList.remove('bb-home-pending'); }, 8000);
})();
