// Everything fetched from Brightspace or Gradescope is untrusted (announcements are
// professor-written HTML). This module is the only place such strings become markup,
// and it always goes through the bundled DOMPurify. Everything else in BoilerBoard
// renders text with textContent.
import createDOMPurify from '../../vendor/purify.es.mjs';

const INLINE_TAGS = ['b', 'strong', 'i', 'em', 'u', 'br', 'code', 'sub', 'sup'];

/** Pass a window explicitly in tests (jsdom); in the browser the global one is used. */
export function makeSanitizer(win = globalThis.window) {
  const purify = typeof createDOMPurify.sanitize === 'function' && createDOMPurify.isSupported && win === globalThis.window
    ? createDOMPurify : createDOMPurify(win);
  if (!purify.isSupported) throw new Error('DOMPurify is not supported in this context');

  /** HTML → plain text. No tags survive; scripts, styles and comments are removed entirely. */
  function toText(html) {
    const withBreaks = String(html ?? '').replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, '$& ');
    const clean = purify.sanitize(withBreaks, { ALLOWED_TAGS: [], ALLOWED_ATTR: [], KEEP_CONTENT: true });
    const el = win.document.createElement('textarea');
    el.innerHTML = clean; // decode entities; a <textarea> never executes or renders markup
    return el.value.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  }

  /** HTML → a DocumentFragment containing only harmless inline formatting, no attributes at all. */
  function inlineFragment(html) {
    return purify.sanitize(String(html ?? ''), {
      ALLOWED_TAGS: INLINE_TAGS, ALLOWED_ATTR: [], KEEP_CONTENT: true,
      FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'svg', 'math', 'template'],
      RETURN_DOM_FRAGMENT: true,
    });
  }

  /** HTML → sanitized HTML string limited to inline formatting (used by tests and exports). */
  function inlineHtml(html) {
    return purify.sanitize(String(html ?? ''), { ALLOWED_TAGS: INLINE_TAGS, ALLOWED_ATTR: [], KEEP_CONTENT: true });
  }

  return { toText, inlineFragment, inlineHtml };
}

/** DOM-free tag stripper for contexts with no DOM (the service worker). Output is only ever used as text. */
export function stripTags(html) {
  return String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

const ALLOWED_FETCH_HOSTS = new Set(['purdue.brightspace.com', 'www.gradescope.com']);

/** A link that came from fetched data: must be https on one of our two hosts, else null. */
export function trustedUrl(u) {
  if (u === null || u === undefined || u === '') return null;
  try {
    const url = new URL(String(u), 'https://purdue.brightspace.com');
    return url.protocol === 'https:' && ALLOWED_FETCH_HOSTS.has(url.hostname) ? url.href : null;
  } catch { return null; }
}

/** A link the user typed (quick links): any http(s) URL, nothing else (no javascript:, data:, …). */
export function userUrl(u) {
  try {
    const raw = String(u ?? '').trim();
    if (!raw) return null;
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch { return null; }
}

/** A color the user picked: #rgb / #rrggbb only. */
export function safeColor(c, fallback = '#C9C5BC') {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c ?? '')) ? String(c) : fallback;
}

/** Trim a user-entered label to a sane length and strip control characters. */
export function cleanLabel(s, max = 80) {
  // eslint-disable-next-line no-control-regex
  return String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
