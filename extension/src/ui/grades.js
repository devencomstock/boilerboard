// Grades view + per-course grade predictor. This is the ONLY place grades are shown.
import { h, clear, fill, icon, toast } from './dom.js';
import * as G from '../lib/grades.js';
import { DEMO_PROF_COURSE } from '../lib/demo.js';

const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const show = (v) => (v === null || v === undefined ? '' : String(Math.round(v * 100) / 100));
const letterChip = (pct, scale) => {
  const L = G.letter(pct, scale); const col = G.letterColor(L);
  return h('span', { class: 'let', style: { background: col + '22', color: col } }, L);
};

export function createGrades({ view, layer, wrap, store, back }) {
  let modal = null; // { courseId, editing, el }

  // ================================================================ overview
  function overview() {
    const { model, demo, notices } = store.state;
    const rows = model.courses.map((c) => ({ c, d: store.gradeData(c.id) }));
    const pending = rows.filter((r) => r.d.hasData && G.entryStats(r.d.scheme, r.d.scores).mine > 0).map((r) => r.c.nick);
    const noteKids = [];
    for (const n of notices.slice(0, 3)) {
      const nick = model.courseById.get(String(n.courseId))?.nick || 'A course';
      noteKids.push(h('div', { class: 'gnote ok' }, icon('circle-check', 16),
        h('span', { class: 'grow1' }, h('b', null, `${nick}: `), `your professor posted ${Math.max(n.posted, n.replaced)} grade${Math.max(n.posted, n.replaced) === 1 ? '' : 's'}. ${n.replaced} of your entered scores ${n.replaced === 1 ? 'was' : 'were'} replaced with the official ${n.replaced === 1 ? 'one' : 'ones'}.`),
        h('button', { class: 'icon-btn sm', title: 'Dismiss', 'aria-label': 'Dismiss notice', onclick: () => store.dismissNotice(n.at) }, icon('x', 14))));
    }
    if (!noteKids.length) {
      noteKids.push(h('div', { class: 'gnote' }, icon('info', 16), h('span', { class: 'grow1' },
        pending.length ? `${pending.join(', ')} ${pending.length === 1 ? 'has' : 'have'} scores you entered while waiting on the professor. ` : 'Enter a score on anything your professor has not graded yet (or posted as 0) to see your real grade. ',
        demo && pending.includes(model.courseById.get(DEMO_PROF_COURSE)?.nick)
          ? h('button', { class: 'chip', style: { marginLeft: '6px' }, onclick: async () => { await store.simulateProfessor(); toast(wrap, 'Brightspace update detected: grades posted'); } }, 'Demo: simulate the professor posting grades') : null)));
    }
    const table = h('div', { class: 'gtable' },
      h('div', { class: 'grow h' }, h('span'), h('span', null, 'Course'), h('span', null, 'Brightspace shows'), h('span', null, 'Your real grade'), h('span', { class: 'badges' }, 'Status'), h('span')),
      rows.map(({ c, d }) => {
        const s = d.hasData ? G.summary(d.scheme, d.scores) : { bs: null, real: null };
        const st = d.hasData ? G.entryStats(d.scheme, d.scores) : { mine: 0, zeros: 0 };
        const low = s.bs !== null && s.real !== null && s.real - s.bs > 5;
        return h('div', { class: 'grow' },
          h('span', { class: 'bar', style: { background: c.color } }),
          h('div', { style: { minWidth: '0' } }, h('div', { class: 'cname', style: { color: c.color } }, c.nick), h('div', { class: 'cfull' }, c.title)),
          h('span', { class: `bsv num ${low ? 'low' : ''}`, title: low ? 'Far below your real grade: the gradebook has zeros or missing scores' : '' }, G.fmtPct(s.bs)),
          h('span', { class: 'gv num' }, G.fmtPct(G.curved(s.real, d.curve)), s.real !== null ? letterChip(G.curved(s.real, d.curve), d.scheme.scale) : null),
          h('div', { class: 'badges' },
            !d.hasData ? h('span', { class: 'badge' }, 'No grade items yet') : null,
            st.mine ? h('span', { class: 'badge self' }, `${st.mine} entered by you`) : null,
            st.zeros ? h('span', { class: 'badge zero' }, `${st.zeros} posted as 0`) : null,
            d.curve ? h('span', { class: 'badge self', title: 'A curve you entered in the predictor is included in “Your real grade”' }, `${d.curve > 0 ? '+' : ''}${show(d.curve)}% curve`) : null,
            d.hasData && !st.mine && !st.zeros ? h('span', { class: 'badge' }, 'Up to date') : null),
          h('button', { class: 'btn', onclick: () => openCourse(c.id) }, 'Open'));
      }),
      !rows.length ? h('div', { class: 'empty' }, icon('info', 15), 'No courses yet.') : null);
    fill(view, 
      h('div', { class: 'head' },
        h('div', null, h('h1', { class: 'hello' }, 'Grades'),
          h('div', { class: 'sub' }, 'Grades only appear on this page, never on your homepage. Enter the scores you actually got. When your professor posts the real grade, it replaces yours automatically.')),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', title: 'A step-by-step tour of everything on this page', onclick: () => store.setSetting({ gradesTourDone: false }) }, icon('info', 15), 'Walkthrough'),
          h('button', { class: 'btn', onclick: back }, icon('arrow-left', 15), 'Back to home'))),
      ...noteKids, table,
      h('p', { class: 'sub', style: { fontSize: '12px', marginTop: '14px', color: 'var(--dim)' } }, 'Grade calculations are estimates; your official grade is whatever your instructor and Brightspace record.'));
  }

  // ================================================================ predictor modal
  function openCourse(courseId) {
    closeModal();
    const el = h('div', { class: 'scrim', onmousedown: (e) => { if (e.target === el) closeModal(); } });
    modal = { courseId: String(courseId), editing: false, el };
    layer.appendChild(el); renderModal();
  }
  function closeModal() { if (modal) { modal.el.remove(); modal = null; } }
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal) { e.stopPropagation(); closeModal(); } });

  function renderModal() {
    if (!modal) return;
    const course = store.state.model.courseById.get(modal.courseId);
    if (!course) return closeModal();
    const cid = modal.courseId;
    const d = store.gradeData(cid);
    const { scheme, scores, curve } = d; let { target, mode } = d;
    const root = wrap.getRootNode();
    const focusKey = modal.el.contains(root.activeElement) ? root.activeElement?.dataset?.fk : null;
    const scrollTop = modal.el.scrollTop;

    // scheme edits are applied to a working copy and saved on change
    const work = structuredClone(scheme);
    const saveScheme = () => store.saveScheme(cid, work);

    // ---- summary (updated live while typing, without re-rendering inputs)
    const vBs = h('div', { class: 'v num' }); const vReal = h('div', { class: 'v num' }); const vProj = h('div', { class: 'v num' });
    const targets = h('div', { class: 'targets' }); const need = h('div', { class: 'need' });
    const avgEls = new Map();
    const needOpen = G.openItems(work, scores);
    const curveNote = curve ? h('span', { style: { color: 'var(--accent)', marginLeft: '6px', textTransform: 'none', letterSpacing: '0' } }, `incl. ${curve > 0 ? '+' : ''}${show(curve)}% curve`) : null;
    const pctWith = (el, pct) => { fill(el, G.fmtPct(pct, 2), pct !== null ? h('small', null, G.letter(pct, work.scale)) : null); };
    function updateSummary() {
      const s = G.summary(work, scores);
      pctWith(vBs, s.bs); pctWith(vReal, G.curved(s.real, curve)); pctWith(vProj, G.curved(s.projected, curve));
      for (const [catId, el] of avgEls) { const cat = work.categories.find((c) => c.id === catId); el.textContent = G.fmtPct(cat ? G.categoryAverage(cat, scores, 'proj') : null); }
      // target letters come from this course's letter scale, so moved cutoffs move the targets too
      const tg = G.resolveTarget(target, work.scale); const tPct = tg.pct;
      fill(targets,
        G.targetChoices(work.scale).map(([l, v]) => h('button', { class: `tgt ${tg.letter === l ? 'on' : ''}`, onclick: () => { target = l; store.setGradePref(cid, { target: l }); } }, `${l} (${show(v)}%)`)),
        h('input', { class: `field tgt-custom`, type: 'number', min: '0', max: '120', step: '0.5', placeholder: 'Other', title: 'Any other target percent', 'aria-label': 'Custom target percent', dataset: { fk: 'target' }, value: tg.letter ? '' : show(tPct),
          onchange: (e) => { const v = num(e.target.value); if (v !== null) store.setGradePref(cid, { target: Math.max(0, Math.min(150, v)) }); } }));
      const L = tg.letter || `${show(tPct)}%`;
      const art = /^(A|8|11|18)/.test(L) ? 'an' : 'a';
      clear(need);
      const one = modal.needItem ? G.openItems(work, scores).find((o) => o.item.id === modal.needItem) : null;
      if (one) { // "what do I need on this one exam?"
        const q = G.solveItemNeeded(work, scores, one.item.id, tPct - curve); // the curve covers part of the gap
        if (q.best != null) q.best += curve;
        const nm = h('b', null, one.item.name);
        const pts = (p) => h('b', { class: 'num' }, `${show(p)} / ${show(q.max)}`);
        if (q.state === 'need') need.append('You need ', pts(q.points), ` (${q.x.toFixed(1)}%) on `, nm, ` for ${art} `, h('b', null, L), '.');
        else if (q.state === 'extra') need.append('You would need ', pts(q.points), ' on ', nm, ` for ${art} `, h('b', null, L), '. ', h('span', { class: 'bad' }, 'More than full marks.'));
        else if (q.state === 'locked') need.append(h('span', { class: 'good' }, `${L} holds`), ' even with a 0 on ', nm, '.');
        else if (q.best === null) need.append(nm, ' is extra credit and nothing else has a score yet, so there is no grade to compare with ', h('b', null, L), '.');
        else need.append(h('span', { class: 'bad' }, `${L} is out of reach`), ' with ', nm, ` alone: a perfect score gets you to ${G.fmtPct(q.best)}.`);
        need.append(h('div', { style: { fontSize: '11.5px', color: 'var(--dim)', marginTop: '4px' } }, 'Counts your graded work and what-ifs. Other items without a score are left out until you give them a what-if.'));
        return;
      }
      const r = G.solveNeeded(work, scores, tPct - curve);
      if (r.state === 'need') need.append('You need an average of ', h('b', { class: 'num' }, `${r.x.toFixed(1)}%`), ` on everything remaining for ${art} `, h('b', null, L), '.');
      else if (r.state === 'extra') need.append('You would need ', h('b', { class: 'num' }, `${r.x.toFixed(1)}%`), ` on everything remaining for ${art} `, h('b', null, L), '. ', h('span', { class: 'bad' }, 'Needs extra credit.'));
      else if (r.state === 'locked') need.append(h('span', { class: 'good' }, `${L} locked in`), ", even with zeros on what's left.");
      else if (r.state === 'impossible') need.append(h('span', { class: 'bad' }, `${L} is out of reach`), ', even with perfect scores.');
      else need.append('Nothing left to fill in: every item has a score.');
    }

    // ---- categories + items
    const cats = h('div', { class: `cats ${modal.editing ? 'editing' : ''}` });
    const pooled = !!work.pooled;
    const pts = (c) => (c.ec ? 0 : c.items.filter((i) => !i.ec).reduce((a, i) => a + (Number(i.max) || 0), 0));
    const allPts = work.categories.reduce((a, c) => a + pts(c), 0) || 1;
    const shares = new Map(work.categories.map((c) => [c.id, Math.round((pts(c) / allPts) * 1000) / 10]));
    cats.appendChild(h('div', { class: 'mini edit-only', style: { gap: '10px', flexWrap: 'wrap', whiteSpace: 'normal' } }, 'Course grade comes from',
      h('div', { class: 'seg', role: 'group', 'aria-label': 'How the course grade is calculated' },
        [[false, 'Category weights', 'Each category is worth a set percent of the grade (most syllabi)'], [true, 'Total points', 'Points earned ÷ points possible across every item; category weights are ignored']]
          .map(([p, l, tip]) => h('button', { class: pooled === p ? 'on' : '', 'aria-pressed': String(pooled === p), title: tip, onclick: () => { if (p) work.pooled = true; else delete work.pooled; saveScheme(); } }, l)))));
    for (const cat of work.categories) {
      const dropped = G.droppedItems(cat, scores);
      const avg = h('span', { class: 'cat-avg num' }); avgEls.set(cat.id, avg);
      const miniNum = (label, key, fk, suffix = '') => h('span', { class: 'mini' }, label,
        h('input', { value: show(cat[key]), inputmode: 'decimal', 'aria-label': `${cat.name} ${label}`, dataset: { fk: `${cat.id}:${fk}` },
          onchange: (e) => { const v = num(e.target.value); cat[key] = key === 'drop' ? Math.max(0, Math.floor(v ?? 0)) : Math.max(0, v ?? 0); saveScheme(); } }), suffix);
      const items = h('div', { class: 'items' }, cat.items.map((item, idx) => {
        const s = scores[item.id] || { bs: null, me: null, wi: null };
        const eff = G.effective(s); const self = G.usesMine(s); const zero = G.isPostedZero(s);
        const editable = mode === 'me' ? (s.bs === null || s.bs === 0) : eff === null;
        // a score above the item's max on a normal item is almost always a typo (or the wrong max)
        const over = eff !== null && eff > item.max && !item.ec && !cat.ec;
        const cls = [self ? 'self' : zero ? 'zero' : eff === null ? 'wi' : '', dropped.has(item.id) ? 'dropped' : '', editable ? 'edit' : '', over ? 'over' : ''].join(' ').trim();
        const tip = self ? `You entered ${show(s.me)}. Brightspace shows ${s.bs === null ? 'nothing' : '0'}. Replaced automatically when the professor posts.`
          : zero ? 'Posted as 0 in Brightspace. Switch to “My actual scores” to enter what you really got.'
            : s.bs !== null ? 'Posted by your professor' : eff === null && s.wi !== null ? 'What-if score' : 'Not graded yet';
        const tipAll = over ? `${tip} This is more than the item's max of ${show(item.max)}: check the score, or fix the max in Edit scheme (or mark the item EC if it really is extra credit).` : tip;
        const kind = mode === 'me' ? 'me' : 'wi';
        const bonus = !!item.ec && !cat.ec;
        return h('div', { class: `item ${bonus ? 'ec' : ''}` },
          h('label', { class: 'view-only', title: bonus ? `${item.name} (extra credit: adds points without counting against you)` : item.name }, item.name || `#${idx + 1}`),
          h('input', { class: 'edit-only', style: { width: '74px', fontSize: '11px', padding: '3px 4px', fontFamily: 'var(--font)' }, value: item.name, maxlength: 60, 'aria-label': 'Item name', dataset: { fk: `${item.id}:name` },
            onchange: (e) => { item.name = e.target.value.trim().slice(0, 60) || item.name; saveScheme(); } }),
          h('input', { class: cls, value: show(eff ?? s.wi), placeholder: '—', title: `${item.name}: ${tipAll}`, readOnly: !editable, inputmode: 'decimal', 'aria-label': `${item.name} score out of ${show(item.max)}`, dataset: { fk: `${item.id}:score` },
            oninput: (e) => { if (!editable) return; scores[item.id] = { ...s, ...scores[item.id], [kind]: num(e.target.value) }; updateSummary(); },
            onchange: (e) => { if (!editable) return; store.setEntry(cid, item.id, kind, num(e.target.value), s.bs); } }),
          h('span', { class: 'max view-only' }, `/ ${show(item.max)}`),
          h('span', { class: 'mini edit-only', style: { gap: '3px' } }, '/', h('input', { style: { width: '44px', padding: '2px 4px' }, value: show(item.max), inputmode: 'decimal', 'aria-label': `${item.name} max points`, dataset: { fk: `${item.id}:max` },
            onchange: (e) => { const v = num(e.target.value); if (v && v > 0) { item.max = v; saveScheme(); } } })),
          cat.ec ? null : h('label', { class: 'mini edit-only ec-tick', style: { gap: '3px', fontSize: '10px', maxWidth: 'none' }, title: 'Extra credit: adds points without counting against you' },
            h('input', { type: 'checkbox', checked: !!item.ec, onchange: (e) => { if (e.target.checked) item.ec = true; else delete item.ec; saveScheme(); } }), 'EC'),
          work.categories.length > 1 ? h('span', { class: 'mini edit-only' },
            h('select', { style: { width: '62px' }, title: 'Move this item to another category', 'aria-label': `Move ${item.name} to another category`,
              onchange: (e) => { if (G.moveItem(work, item.id, e.target.value)) saveScheme(); } },
            h('option', { value: '', selected: true }, 'Move'),
            work.categories.filter((c) => c.id !== cat.id).map((c) => h('option', { value: c.id }, c.name)))) : null,
          h('button', { class: 'rm', title: 'Remove this item', 'aria-label': `Remove ${item.name}`, onclick: () => {
            cat.items = cat.items.filter((x) => x.id !== item.id);
            if (item.bs) work.removed = [...new Set([...(work.removed || []), item.bs])];
            saveScheme();
          } }, icon('x', 10)));
      }),
      h('button', { class: 'add-item', title: 'Add an item that is not in Brightspace', onclick: () => { cat.items.push({ id: G.newId(), bs: null, name: `Item ${cat.items.length + 1}`, max: 100 }); saveScheme(); } }, icon('plus', 12), 'Item'));
      cats.appendChild(h('div', { class: `cat ${cat.ec ? 'ec' : ''}` },
        h('div', { class: 'cat-top' },
          h('span', { class: 'name view-only', title: cat.ec ? 'Extra credit: this whole category adds to your grade without counting against you' : null }, cat.name),
          h('input', { class: 'name edit-only', value: cat.name, maxlength: 40, 'aria-label': 'Category name', dataset: { fk: `${cat.id}:name` }, onchange: (e) => { cat.name = e.target.value.trim().slice(0, 40) || cat.name; saveScheme(); } }),
          // total points: no weights to set; show how much of the grade each category is anyway
          pooled ? h('span', { class: 'mini share', title: 'This course is graded by total points, so this category counts for its share of all the points. Switch to “Category weights” in Edit scheme to set percentages instead.' },
            'Share', h('b', { class: 'num' }, `${show(shares.get(cat.id) ?? 0)}%`), 'of points') : miniNum('Weight', 'weight', 'w', '%'),
          miniNum('Drop lowest', 'drop', 'd'),
          pooled ? null : h('span', { class: 'mini edit-only' }, 'Scores as',
            h('select', { 'aria-label': 'How scores combine', title: 'Points: total earned ÷ total possible. Percent: every item counts equally.', onchange: (e) => { cat.mode = e.target.value; saveScheme(); } },
              h('option', { value: 'points', selected: cat.mode !== 'percent' }, 'points'), h('option', { value: 'percent', selected: cat.mode === 'percent' }, 'percent'))),
          h('label', { class: 'mini edit-only ec-tick', title: 'Whole category is extra credit: adds to your grade without adding weight. Its items count as extra credit already, so they have no EC box of their own.' },
            h('input', { type: 'checkbox', checked: !!cat.ec, onchange: (e) => { if (e.target.checked) cat.ec = true; else delete cat.ec; saveScheme(); } }), 'Extra credit'),
          h('button', { class: 'icon-btn sm edit-only', title: 'Move category up', 'aria-label': `Move ${cat.name} up`, disabled: work.categories[0] === cat, onclick: () => { if (G.shiftCategory(work, cat.id, -1)) saveScheme(); } }, icon('arrow-up', 14)),
          h('button', { class: 'icon-btn sm edit-only', title: 'Move category down', 'aria-label': `Move ${cat.name} down`, disabled: work.categories[work.categories.length - 1] === cat, onclick: () => { if (G.shiftCategory(work, cat.id, 1)) saveScheme(); } }, icon('arrow-down', 14)),
          h('button', { class: 'icon-btn sm edit-only', title: 'Insert a new category above this one', 'aria-label': `Insert a category above ${cat.name}`, onclick: () => { G.insertCategory(work, work.categories.indexOf(cat)); saveScheme(); } }, icon('plus', 14)),
          h('button', { class: 'icon-btn sm edit-only', title: 'Remove category', 'aria-label': `Remove category ${cat.name}`, onclick: () => {
            work.removed = [...new Set([...(work.removed || []), ...cat.items.map((i) => i.bs).filter(Boolean)])];
            work.categories = work.categories.filter((c) => c.id !== cat.id); saveScheme();
          } }, icon('trash-2', 14)),
          avg),
        items));
    }
    if (!work.categories.length) cats.appendChild(h('div', { class: 'empty' }, icon('info', 15), 'Brightspace has no grade items for this course yet. Use “Edit scheme” to build the syllabus grading scheme yourself.'));
    cats.appendChild(h('button', { class: 'btn sm edit-only', style: { alignSelf: 'flex-start' }, onclick: () => { G.insertCategory(work, work.categories.length); saveScheme(); } }, icon('plus', 13), 'Add category'));
    const totalW = G.totalWeight(work);
    if (pooled && work.categories.length) cats.appendChild(h('div', { class: 'need view-only' }, 'This course is graded by total points: points earned ÷ points possible across every item. If the syllabus gives category percentages instead, switch it in “Edit scheme”.'));
    else if (work.categories.length && Math.abs(totalW - 100) > 0.01) cats.appendChild(h('div', { class: 'need' }, h('span', { class: 'bad' }, `Weights add up to ${show(totalW)}%`), '; they should total 100%.',
      totalW < 100 ? ` The gradebook is missing ${show(100 - totalW)}% (often a final that has not been added yet). Use “Edit scheme” → “Add category” to add it, or the numbers above only reflect what exists so far.` : ''));
    if (modal.editing) {
      cats.appendChild(h('div', { class: 'scale' }, h('div', { class: 'ttl' }, 'Letter scale (minimum percent for each letter)'),
        work.scale.filter(([l]) => l !== 'F').map((row) => h('span', { class: 'mini' }, `${row[0]} ≥`,
          h('input', { value: show(row[1]), inputmode: 'decimal', 'aria-label': `Minimum percent for ${row[0]}`, dataset: { fk: `scale:${row[0]}` }, onchange: (e) => { const v = num(e.target.value); if (v !== null) { row[1] = Math.max(0, Math.min(100, v)); saveScheme(); } } }))),
        h('button', { class: 'btn sm', onclick: () => { work.scale = G.DEFAULT_SCALE.map((r) => [...r]); saveScheme(); } }, 'Default scale')));
    }

    const key = (style, label, strike) => h('span', null, h('i', { style }), strike ? h('s', null, label) : label);
    const body = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${course.nick} grade predictor` },
      h('div', { class: 'm-head' },
        h('div', { class: 'band', style: { background: course.color } }),
        h('div', { style: { minWidth: '0' } }, h('h3', null, `${course.nick} · Grade predictor`),
          h('div', { class: 's' }, `${course.title || course.name} · scheme imported from Brightspace${scheme.edited ? ', then edited by you' : ''}`)),
        h('button', { class: 'icon-btn x', title: 'Close', 'aria-label': 'Close', onclick: closeModal }, icon('x', 17))),
      h('div', { class: 'm-body' },
        h('div', { class: 'summary' },
          h('div', { class: 'sbox bsbox', title: d.bs.final ? `Brightspace's own final grade: ${G.fmtPct(d.bs.final.den ? (d.bs.final.num / d.bs.final.den) * 100 : null, 2)}` : 'What the gradebook adds up to right now, zeros included' }, h('div', { class: 'l' }, 'Brightspace shows'), vBs),
          h('div', { class: 'sbox' }, h('div', { class: 'l' }, 'Your real grade', curveNote), vReal),
          h('div', { class: 'sbox' }, h('div', { class: 'l' }, 'Projected (what-ifs)', curveNote?.cloneNode(true)), vProj),
          h('div', { class: 'sbox' }, h('div', { class: 'l' }, 'What do I need?'), targets,
            h('label', { class: 'mini', style: { margin: '8px 0 2px', whiteSpace: 'normal' } }, 'On',
              h('select', { style: { maxWidth: '100%', minWidth: '0', flex: '1' }, 'aria-label': 'Which item to solve for', dataset: { fk: 'needItem' },
                onchange: (e) => { modal.needItem = e.target.value || null; updateSummary(); } },
              h('option', { value: '', selected: !needOpen.some((o) => o.item.id === modal.needItem) }, 'everything remaining (average)'),
              needOpen.map((o) => h('option', { value: o.item.id, selected: o.item.id === modal.needItem }, `${o.cat.name} · ${o.item.name}`)))),
            need)),
        h('div', { class: 'modebar' },
          h('div', { class: 'seg', role: 'group', 'aria-label': 'Input mode' },
            [['me', 'My actual scores'], ['wi', 'What-if']].map(([m, l]) => h('button', { class: mode === m ? 'on' : '', 'aria-pressed': String(mode === m), onclick: () => store.setGradePref(cid, { mode: m }) }, l))),
          h('span', { class: 'help' }, mode === 'me'
            ? 'Fill in scores your professor hasn’t posted (or posted as 0). The official grade replaces yours as soon as it shows up.'
            : 'Try hypothetical scores on items with no score yet. These only change “Projected”, never your real grade.'),
          h('label', { class: 'mini', title: 'If your professor announced a curve, enter it here: percentage points added to your course grade (use a minus sign for a downward curve). It is included in “Your real grade”, “Projected” and “What do I need?”, never in “Brightspace shows”. Leave it at 0 if there is no curve.' }, 'Curve +',
            h('input', { value: show(curve), inputmode: 'decimal', 'aria-label': 'Curve in percentage points', dataset: { fk: 'curve' },
              onchange: (e) => store.setGradePref(cid, { curve: G.cleanCurve(num(e.target.value)) }) }), '%'),
          h('button', { class: `btn sm ${modal.editing ? 'gold' : ''}`, onclick: () => { modal.editing = !modal.editing; renderModal(); } }, icon('pencil', 13), modal.editing ? 'Done editing' : 'Edit scheme')),
        cats,
        h('div', { class: 'm-foot' },
          h('div', { class: 'keyl' },
            key({ background: 'var(--surface2)', border: '1px solid var(--border2)' }, 'Posted by professor'),
            key({ background: 'rgba(var(--accent-soft-rgb), .25)', border: '1px solid var(--accent)' }, 'Your entered score'),
            key({ border: '1px solid var(--danger)', background: 'rgba(240,101,79,.08)' }, 'Posted as 0'),
            key({ border: '1px dashed var(--accent-hi)', background: 'rgba(var(--accent-rgb), .08)' }, 'What-if'),
            key({ background: 'var(--surface3)' }, 'Dropped', true)),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h('button', { class: 'btn', onclick: async () => { await store.resetWhatIfs(cid); toast(wrap, 'What-ifs cleared'); } }, icon('rotate-ccw', 14), 'Reset what-ifs'),
            scheme.edited ? h('button', { class: 'btn', title: 'Throw away your scheme edits and re-import categories and weights from Brightspace', onclick: async () => { await store.resetScheme(cid); toast(wrap, 'Scheme re-imported from Brightspace'); } }, 'Reset scheme to Brightspace') : null,
            h('button', { class: 'btn', onclick: () => toast(wrap, 'Scheme saved · Brightspace grades still update automatically') }, 'Save scheme')))));
    updateSummary();
    fill(modal.el, body);
    modal.el.scrollTop = scrollTop;
    if (focusKey) { const el = modal.el.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`); if (el) { el.focus(); if (el.select && !el.readOnly) el.select(); } }
  }

  function render() {
    if (store.ui.view === 'grades') overview();
    renderModal();
  }
  // For the Grades walkthrough: open a course's predictor (the one already open, else the first
  // course with grade items) with Edit scheme on or off, or close it.
  const hooks = {
    openCourse(editing = false) {
      if (!modal) {
        const c = store.state.model.courses.find((x) => store.gradeData(x.id).hasData) || store.state.model.courses[0];
        if (!c) return;
        openCourse(c.id);
      }
      if (modal && modal.editing !== editing) { modal.editing = editing; renderModal(); }
    },
    closeCourse() { closeModal(); },
  };
  return { render, openCourse, closeModal, hooks, get modalEl() { return modal?.el || null; } };
}
