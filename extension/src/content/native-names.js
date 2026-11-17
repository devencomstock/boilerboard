// Applies my course nicknames and colors to Brightspace's OWN UI: the course selector in
// the navbar, the "My Courses" tiles, the course title in the navbar, and the tab title.
// Brightspace renders these inside (open) shadow roots, so we walk through them.
// Only courses I actually renamed or recolored are touched, and every change is reversible:
// original text is remembered and restored when a nickname is reset.

const SCOPES = 'nav.d2l-navigation-s, d2l-my-courses, .d2l-navigation-s-title-container, .d2l-page-title, d2l-enrollment-card';
const CARD_TAGS = new Set(['D2L-ENROLLMENT-CARD', 'D2L-CARD']);
const originals = new WeakMap(); // text node -> original text
const touched = new Set();       // WeakRefs of text nodes we changed
const colored = new Set();       // WeakRefs of tiles we colored

function eachTextNode(root, fn, depth = 0) {
  if (!root || depth > 12) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let n = walker.currentNode;
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) { if (n.nodeValue && n.nodeValue.trim().length > 2) fn(n); } else if (n.shadowRoot && n.id !== 'bb-navtools-host') eachTextNode(n.shadowRoot, fn, depth + 1);
    n = walker.nextNode();
  }
}

function cardFor(node) {
  let el = node.parentElement || node.getRootNode()?.host;
  for (let i = 0; el && i < 14; i++) {
    if (CARD_TAGS.has(el.tagName)) return el;
    el = el.parentElement || el.getRootNode()?.host;
  }
  return null;
}

export function startNativeNames(store) {
  let rules = []; let sig = '';
  const compute = () => {
    rules = store.state.model.allCourses.filter((c) => c.customized && c.name && c.name.length > 3)
      .map((c) => ({ id: c.id, name: c.name, nick: c.nick, color: c.color, renamed: c.nick !== c.defaultNick }))
      .sort((a, b) => b.name.length - a.name.length);
    return JSON.stringify(rules);
  };

  function restore() {
    for (const ref of touched) { const n = ref.deref(); if (n && originals.has(n)) n.nodeValue = originals.get(n); }
    touched.clear();
    for (const ref of colored) { const el = ref.deref(); if (el) { el.style.removeProperty('box-shadow'); el.style.removeProperty('border-radius'); } }
    colored.clear();
  }

  function apply() {
    if (!rules.length) return;
    const roots = document.querySelectorAll(SCOPES);
    for (const root of roots) {
      eachTextNode(root, (node) => {
        const base = originals.has(node) ? originals.get(node) : node.nodeValue;
        let text = base; let hit = null;
        for (const r of rules) if (text.includes(r.name)) { hit = r; if (r.renamed) text = text.split(r.name).join(r.nick); }
        if (!hit) return;
        if (text !== node.nodeValue) { if (!originals.has(node)) originals.set(node, base); node.nodeValue = text; touched.add(new WeakRef(node)); }
        const card = cardFor(node);
        if (card && hit.color) { card.style.setProperty('box-shadow', `inset 0 4px 0 ${hit.color}`); card.style.setProperty('border-radius', '8px'); colored.add(new WeakRef(card)); }
      });
    }
    // Tab title on course pages
    for (const r of rules) if (r.renamed && document.title.includes(r.name)) document.title = document.title.split(r.name).join(r.nick);
  }

  let timer = null;
  const schedule = (ms = 400) => { clearTimeout(timer); timer = setTimeout(apply, ms); };
  const refresh = () => { const next = compute(); if (next !== sig) { sig = next; restore(); } schedule(50); };

  store.subscribe(refresh); refresh();
  // Brightspace renders lazily (and inside shadow roots that a document observer can't see),
  // so re-apply after page changes, after clicks that open menus, and a few times after load.
  new MutationObserver(() => schedule()).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', () => { schedule(350); schedule.late = setTimeout(apply, 1200); }, true);
  let n = 0; const warm = setInterval(() => { apply(); if (++n >= 8) clearInterval(warm); }, 1500);
}
