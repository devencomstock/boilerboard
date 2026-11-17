// The Dark / Light / Minimal chooser, shared by Settings and the navbar gear menu.
// Each option shows a tiny drawing of that style so the choice is obvious at a glance.
import { h } from './dom.js';
import { STYLES, styleOf } from './themes.js';

const SWATCH = {
  dark: { bg: '#0B0B0C', card: '#1B1B1E', line: '#36363C', mark: '#DAAA00', text: '#F3F1EB' },
  light: { bg: '#F6F4EF', card: '#FFFFFF', line: '#E3DED3', mark: '#DAAA00', text: '#1C1A16' },
  minimal: { bg: '#101011', card: '#101011', line: '#303034', mark: '#ECECEA', text: '#ECECEA' },
};

function mini(key) {
  const c = SWATCH[key]; const flat = key === 'minimal';
  return h('span', { class: 'sp-mini', style: { background: c.bg, borderColor: c.line } },
    h('i', { style: { background: c.text, width: '46%', height: '4px', opacity: '.9' } }),
    h('span', { class: 'sp-row' }, [0, 1, 2].map((n) => h('b', { style: { background: c.card, border: `1px solid ${c.line}`, borderTop: flat ? `1px solid ${c.line}` : `3px solid ${['#DAAA00', '#6FA8DC', '#F0654F'][n]}` } }))),
    h('i', { style: { background: c.mark, width: '30%', height: '4px', borderRadius: '2px' } }));
}

/** compact: smaller version for the gear menu. */
export function stylePicker(current, onPick, compact = false) {
  const cur = styleOf(current);
  return h('div', { class: `stylepick ${compact ? 'compact' : ''}`, role: 'radiogroup', 'aria-label': 'Style' },
    Object.entries(STYLES).map(([key, s]) => h('button', {
      class: `sp ${cur === key ? 'on' : ''}`, role: 'radio', 'aria-checked': String(cur === key), title: s.desc,
      onclick: () => { if (cur !== key) onPick(key); },
    }, mini(key), h('span', { class: 'sp-name' }, s.name), compact ? null : h('span', { class: 'sp-desc' }, s.desc))));
}
