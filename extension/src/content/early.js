// Runs at document_start on Brightspace, before anything is painted.
// Decides synchronously whether this is the org homepage that BoilerBoard replaces, so
// early.css can hide the native content without a flash. Only non-sensitive flags are
// read from page localStorage (mirrors of BoilerBoard settings written by main.js).
(() => {
  if (window.top !== window) return;
  const de = document.documentElement;
  let homeIds = []; let original = false; let theme = null; let style = null;
  try {
    homeIds = (localStorage.getItem('bb.homeIds') || '').split(',').filter(Boolean);
    original = localStorage.getItem('bb.original') === '1';
    theme = localStorage.getItem('bb.theme');
    style = localStorage.getItem('bb.style');
  } catch { /* storage blocked: fall through with defaults */ }
  const path = location.pathname.replace(/\/+$/, '');
  // Replace ONLY the landing homepages: /d2l/home, and /d2l/home/{id} where id is the organization
  // or campus (e.g. 6606, 6824). Course homepages (/d2l/home/{courseId}) stay native.
  const m = /^\/d2l\/home\/(\d+)$/.exec(path);
  const isHome = path === '/d2l/home' || (!!m && homeIds.includes(m[1]));
  de.classList.add('bb-on');
  if (theme) de.setAttribute('data-bb-theme', theme);
  if (style === 'light' || style === 'minimal') de.setAttribute('data-bb-style', style);
  if (!isHome) return;
  de.classList.add('bb-is-home');
  if (original) return;
  de.classList.add('bb-home-pending');
  // Safety net: if BoilerBoard has not taken over within 8 seconds, show the original page.
  setTimeout(() => { if (!de.classList.contains('bb-home-on')) de.classList.remove('bb-home-pending'); }, 8000);
})();
