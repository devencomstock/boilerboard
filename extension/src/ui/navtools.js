// Controls injected into Brightspace's navbar: the "Session kept alive" pill, a Grades
// shortcut, the BoilerBoard ↔ original homepage switch, and a quick settings popover.
import { h, clear, fill, icon } from './dom.js';
import { THEMES } from './themes.js';
import { stylePicker } from './style-picker.js';
import { send } from '../lib/messages.js';

export function createNavTools(wrap, store, { onGrades = null, onToggleOriginal = null, isHome = () => true, keepAlive = () => 'active' } = {}) {
  wrap.classList.add('navtools');
  let pop = null;
  const bar = h('span', { style: { display: 'inline-flex', gap: '8px', alignItems: 'center' } });
  const layer = h('span');
  wrap.append(bar, layer);

  const sw = (on, onclick, label) => h('span', { class: `switch ${on ? 'on' : ''}`, role: 'switch', tabindex: '0', 'aria-checked': String(!!on), 'aria-label': label,
    onclick, onkeydown: (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onclick(e); } } });

  function renderPop() {
    if (!pop) return;
    const s = store.state.user.settings;
    fill(pop, 
      h('h4', null, 'Quick settings'),
      h('div', { class: 'grp' }, 'Style'),
      stylePicker(s.style, (k) => store.setSetting({ style: k }), true),
      h('div', { class: 'grp' }, 'Accent'),
      h('div', { class: 'swatches' }, Object.entries(THEMES).map(([key, t]) =>
        h('button', { class: `sw ${s.theme === key ? 'on' : ''}`, title: t.name, 'aria-label': `${t.name} accent`, 'aria-pressed': String(s.theme === key), style: { background: `linear-gradient(135deg, ${t.accent}, ${t.hi})` }, onclick: () => store.setSetting({ theme: key }) }))),
      h('div', { class: 'grp' }, 'Features'),
      h('div', { class: 'prow' }, 'Keep Brightspace session alive', sw(s.keepAlive, () => store.setSetting({ keepAlive: !s.keepAlive }), 'Keep Brightspace session alive')),
      h('div', { class: 'grp' }, 'Notifications'),
      [['d3', '3 days before'], ['h24', '24 hours before'], ['h1', '1 hour before']].map(([k, l]) =>
        h('div', { class: 'prow' }, l, sw(s.notify[k], () => store.setNotify(k, !s.notify[k]), `Notify ${l}`))),
      h('div', { class: 'foot' }, isHome() ? h('button', { class: 'btn sm', onclick: () => { closePop(); store.setSetting({ tourDone: false }); } }, 'Tour') : null, h('button', { class: 'btn sm', onclick: () => { send('open-options'); closePop(); } }, icon('settings', 13), 'All settings'),
        h('button', { class: 'btn gold sm', onclick: closePop }, 'Done')));
  }
  function closePop() { if (pop) { pop.remove(); pop = null; } }
  function togglePop(anchor) {
    if (pop) return closePop();
    const r = anchor.getBoundingClientRect();
    pop = h('div', { class: 'pop', role: 'dialog', 'aria-label': 'BoilerBoard quick settings', style: { top: `${r.bottom + 10}px`, left: `${Math.max(12, Math.min(r.right - 300, window.innerWidth - 312))}px` } });
    layer.appendChild(pop); renderPop();
  }
  document.addEventListener('click', (e) => { if (pop && !e.composedPath().includes(wrap)) closePop(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });

  function render() {
    const s = store.state.user.settings; const ka = keepAlive();
    const original = !!s.original;
    fill(bar, 
      s.keepAlive && ka !== 'off' ? h('span', { class: 'pill keep', title: ka === 'expired' ? 'Your Brightspace session has expired. Please log in again.' : "Keep-alive is on: Brightspace's idle logout is prevented while this tab is open" },
        h('span', { class: `dot ${ka === 'expired' ? 'stale' : ''}` }), h('span', { class: 't' }, ka === 'expired' ? 'Please log in again' : 'Session kept alive')) : null,
      onGrades ? h('button', { class: 'pill click grades', title: 'Open the BoilerBoard Grades view', onclick: onGrades }, icon('graduation-cap', 14), h('span', { class: 't' }, 'Grades')) : null,
      onToggleOriginal && isHome() ? h('button', { class: 'pill click', title: 'Switch between BoilerBoard and the original Brightspace homepage', 'aria-pressed': String(!original), onclick: onToggleOriginal },
        h('span', { class: 'lbl' }, original ? 'Original Brightspace' : 'BoilerBoard'), h('span', { class: `switch ${original ? '' : 'on'}` })) : null,
      h('button', { class: 'icon-btn', title: 'BoilerBoard settings', 'aria-label': 'BoilerBoard settings', style: { color: 'var(--muted)' }, onclick: (e) => { e.stopPropagation(); togglePop(e.currentTarget); } }, icon('settings', 17)));
    renderPop();
  }
  store.subscribe(render);
  render();
  return { render };
}
