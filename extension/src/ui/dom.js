// Tiny DOM helpers. Text always goes in via textContent / text nodes, never innerHTML.
import { ICON_DATA } from '../lib/icon-data.js';

/**
 * h('div', { class: 'x', onclick: fn, style: { color: c }, dataset: { id } }, child, 'text', …)
 * Strings become text nodes, so untrusted text can never turn into markup.
 */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') { for (const [p, val] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, val); else el.style[p] = val; } }
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}
export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

const SVG_NS = 'http://www.w3.org/2000/svg';
const iconCache = new Map();
/** Bundled Lucide icon as an <svg>. ICON_DATA is a trusted constant shipped with the extension. */
export function icon(name, size = 16, cls = '') {
  if (!iconCache.has(name)) {
    const t = document.createElement('template');
    t.innerHTML = `<svg xmlns="${SVG_NS}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_DATA[name] || ''}</svg>`;
    iconCache.set(name, t.content.firstChild);
  }
  const svg = iconCache.get(name).cloneNode(true);
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('class', `ic ${cls}`.trim());
  return svg;
}

export const TYPE_ICON = { assignment: 'file-text', quiz: 'pencil-line', exam: 'target', discussion: 'message-square', event: 'calendar', manual: 'square-check' };

/** Create a shadow root on `host` with the shared stylesheet; resolves once styles are applied. */
export function mountShadow(host, extraClass = '') {
  const root = host.attachShadow({ mode: 'open' });
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = new URL('./app.css', import.meta.url).href;
  const wrap = h('div', { class: `bb ${extraClass}`.trim() });
  wrap.style.display = 'none'; // not rendered until the stylesheet is in, so nothing flashes or animates from browser defaults
  const ready = new Promise((res) => { link.addEventListener('load', res, { once: true }); link.addEventListener('error', res, { once: true }); setTimeout(res, 1500); })
    .then(() => { wrap.style.display = ''; });
  root.append(link, wrap);
  return { root, wrap, ready };
}

let toastTimer = null;
export function toast(container, message) {
  let el = container.querySelector(':scope > .toast');
  if (!el) { el = h('div', { class: 'toast', role: 'status' }); container.appendChild(el); }
  el.textContent = message;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/** Trigger a file download from a string, entirely on-device. */
export function download(filename, text, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Replace an element's children. Accepts nodes, strings, nested arrays, and null/false (skipped). */
export function fill(el, ...children) { return append(clear(el), children); }
