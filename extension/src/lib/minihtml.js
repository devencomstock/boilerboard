// A very small, forgiving HTML reader used to scrape Gradescope from the service worker,
// where there is no DOMParser. It builds a read-only tree and answers simple selectors.
// It never executes or renders anything: its output is only used as plain text.
//
// Supported selectors: tag, .class, #id, [attr], [attr=value], compounds (a.courseBox),
// descendant combinators (spaces) and comma-separated alternatives.

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    }
    return Object.hasOwn(ENTITIES, e.toLowerCase()) ? ENTITIES[e.toLowerCase()] : m;
  });
}

class Node {
  constructor(tag, attrs, parent) { this.tag = tag; this.attrs = attrs; this.parent = parent; this.children = []; }
  attr(name) { return Object.hasOwn(this.attrs, name) ? this.attrs[name] : null; }
  get classes() { return (this.attrs.class || '').split(/\s+/).filter(Boolean); }
  /** Text content with whitespace collapsed. */
  get text() {
    const walk = (n) => (typeof n === 'string' ? n : RAW.has(n.tag) && n.tag !== 'title' ? '' : n.children.map(walk).join(' '));
    return decodeEntities(walk(this)).replace(/\s+/g, ' ').trim();
  }
  queryAll(selector) { return queryAll(this, selector); }
  query(selector) { return queryAll(this, selector)[0] || null; }
}

function parseAttrs(src) {
  const attrs = {};
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(src))) attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  return attrs;
}

export function parseHtml(html) {
  const root = new Node('#root', {}, null);
  let cur = root; let i = 0; const src = String(html ?? ''); const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt === -1) { cur.children.push(src.slice(i)); break; }
    if (lt > i) cur.children.push(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) { const end = src.indexOf('-->', lt + 4); i = end === -1 ? n : end + 3; continue; }
    if (src[lt + 1] === '!' || src[lt + 1] === '?') { const end = src.indexOf('>', lt); i = end === -1 ? n : end + 1; continue; }
    const close = /^<\/\s*([a-zA-Z][\w:-]*)\s*>/.exec(src.slice(lt, lt + 80));
    if (close) {
      const tag = close[1].toLowerCase();
      let p = cur;
      while (p && p.tag !== tag) p = p.parent;
      if (p && p.parent) cur = p.parent; // ignore stray closing tags
      i = lt + close[0].length; continue;
    }
    const open = /^<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/.exec(src.slice(lt));
    if (!open) { cur.children.push('<'); i = lt + 1; continue; }
    const tag = open[1].toLowerCase();
    const selfClosing = /\/\s*$/.test(open[2]);
    const node = new Node(tag, parseAttrs(open[2].replace(/\/\s*$/, '')), cur);
    cur.children.push(node);
    i = lt + open[0].length;
    if (RAW.has(tag)) {
      const end = src.toLowerCase().indexOf(`</${tag}`, i);
      const stop = end === -1 ? n : end;
      node.children.push(src.slice(i, stop));
      const gt = src.indexOf('>', stop);
      i = end === -1 || gt === -1 ? n : gt + 1;
      continue;
    }
    if (!VOID.has(tag) && !selfClosing) cur = node;
  }
  return root;
}

function parseCompound(s) {
  const c = { tag: null, id: null, classes: [], attrs: [] };
  const re = /([.#]?)([\w-]+)|\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[3]) c.attrs.push([m[3].toLowerCase(), m[4] ?? null]);
    else if (m[1] === '.') c.classes.push(m[2]);
    else if (m[1] === '#') c.id = m[2];
    else c.tag = m[2].toLowerCase();
  }
  return c;
}

function matches(node, c) {
  if (c.tag && node.tag !== c.tag) return false;
  if (c.id && node.attrs.id !== c.id) return false;
  if (c.classes.length) { const cl = node.classes; if (!c.classes.every((x) => cl.includes(x))) return false; }
  return c.attrs.every(([k, v]) => Object.hasOwn(node.attrs, k) && (v === null || node.attrs[k] === v));
}

function queryAll(root, selector) {
  const results = [];
  for (const alt of String(selector).split(',')) {
    const parts = alt.trim().split(/\s+/).filter(Boolean).map(parseCompound);
    if (!parts.length) continue;
    const last = parts[parts.length - 1];
    const walk = (node) => {
      for (const ch of node.children) {
        if (typeof ch === 'string') continue;
        if (matches(ch, last)) {
          // check ancestors for the earlier compounds, right to left, staying inside root
          let k = parts.length - 2; let p = ch.parent;
          while (k >= 0 && p && p !== root) { if (matches(p, parts[k])) k--; p = p.parent; }
          if (k < 0 && !results.includes(ch)) results.push(ch);
        }
        walk(ch);
      }
    };
    walk(root);
    if (results.length) break; // alternatives are fallbacks: first one that matches wins
  }
  return results;
}

/** Does `node` itself match a simple selector (last compound only; commas = alternatives)? */
export function nodeMatches(node, selector) {
  return String(selector).split(',').some((alt) => {
    const parts = alt.trim().split(/\s+/).filter(Boolean);
    return parts.length > 0 && matches(node, parseCompound(parts[parts.length - 1]));
  });
}

/** Visit every element under `root` in document order. */
export function walkElements(root, fn) {
  for (const ch of root.children) { if (typeof ch === 'string') continue; fn(ch); walkElements(ch, fn); }
}
