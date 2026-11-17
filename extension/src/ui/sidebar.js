// The task sidebar: streak, stats, weekly rings, and the task list.
// Used on every Brightspace page (variant 'page') and in Chrome's side panel (variant 'panel').
import { h, clear, fill, icon, TYPE_ICON, toast } from './dom.js';
import { BUCKETS, SOURCE_NAME, TYPE_NAME, groupTasks, dueLabel, lateNote, streak, onTimeRate, weekProgress, countDueSoon, countOverdue, isPastEvent } from '../lib/tasks.js';
import { shortcutLabel } from '../lib/shortcut.js';
import { fmtDay, fmtShortDate, toLocalInput, addDays, startOfDay, HOUR } from '../lib/time.js';
import { PERSONAL } from '../lib/model.js';
import { send } from '../lib/messages.js';

const SVG = 'http://www.w3.org/2000/svg';
const PRIO_NAME = ['', 'Low', 'Medium', 'High'];

export function createSidebar(wrap, store, { variant = 'page', onCollapse = null } = {}) {
  wrap.classList.add('sidebar'); if (variant === 'panel') wrap.classList.add('panel');
  let addOpen = false;
  const draft = { title: '', courseId: 'me', prio: 2, due: null };

  // ---- static skeleton (kept across renders so focus and the add-task draft survive)
  const railCount = h('span', { class: 'rail-count num', title: 'Due in the next 48 hours' });
  const collapseBtn = variant === 'page'
    ? h('button', { class: 'icon-btn collapse', title: 'Collapse sidebar', 'aria-label': 'Collapse or expand the BoilerBoard sidebar', onclick: () => onCollapse?.() }, icon('chevron-right', 17))
    : null;
  const head = h('div', { class: 'sb-head' },
    h('div', { class: 'brand' }, h('div', { class: 'mark' }, 'B'), h('span', null, 'BoilerBoard')),
    h('div', { class: 'sb-tools' },
      h('button', { class: 'icon-btn', title: 'Refresh now', 'aria-label': 'Refresh', onclick: doRefresh }, icon('refresh-cw', 16)),
      h('button', { class: 'icon-btn', title: 'Settings', 'aria-label': 'Settings', onclick: () => send('open-options') }, icon('settings', 16))),
    railCount, collapseBtn);
  const top = h('div');        // streak, stats, rings
  const list = h('div');       // notices, filters, buckets
  const addbox = buildAddBox();
  const foot = h('div', { class: 'sb-foot' });
  const body = h('div', { class: 'sb-body' }, top, list, addbox, foot);
  wrap.append(head, body);

  async function doRefresh(ev) {
    const svg = ev.currentTarget.querySelector('svg'); svg.classList.add('spin');
    const r = await store.refresh(); svg.classList.remove('spin');
    toast(wrap, r?.demo ? 'Demo mode: showing fake data, nothing to refresh' : 'Refreshed Brightspace + Gradescope');
  }

  function buildAddBox() {
    const title = h('input', { class: 'field', placeholder: 'e.g., Email advisor about spring schedule', maxlength: 140, required: true, 'aria-label': 'Task title', oninput: (e) => { draft.title = e.target.value; } });
    const course = h('select', { class: 'field', 'aria-label': 'Course', onchange: (e) => { draft.courseId = e.target.value; } });
    const prio = h('select', { class: 'field', 'aria-label': 'Priority', onchange: (e) => { draft.prio = Number(e.target.value); } },
      h('option', { value: '1' }, 'Low'), h('option', { value: '2', selected: true }, 'Medium'), h('option', { value: '3' }, 'High'));
    const due = h('input', { class: 'field', type: 'datetime-local', required: true, 'aria-label': 'Due date and time', onchange: (e) => { draft.due = e.target.value; } });
    const submit = h('button', { class: 'btn gold', type: 'submit', style: { flex: '1', justifyContent: 'center' } }, 'Add task');
    const kind = h('select', { class: 'field', style: { flex: '0 0 84px' }, 'aria-label': 'Task or exam', title: 'Exams show up in the countdown on your homepage',
      onchange: (e) => { const ex = e.target.value === 'exam'; place.style.display = ex ? '' : 'none'; submit.textContent = ex ? 'Add exam' : 'Add task'; title.placeholder = ex ? 'e.g., Midterm 2' : 'e.g., Email advisor about spring schedule'; } },
    h('option', { value: 'task', selected: true }, 'Task'), h('option', { value: 'exam' }, 'Exam'));
    const loc = h('input', { class: 'field', placeholder: 'Building + room, e.g., ELLT 116', maxlength: 40, 'aria-label': 'Building and room', style: { minWidth: '0', flex: '1' } });
    const seat = h('input', { class: 'field', placeholder: 'Seat', maxlength: 16, 'aria-label': 'Seat number', style: { minWidth: '0', flex: '0 0 84px' } });
    const place = h('div', { class: 'row', style: { display: 'none' } }, loc, seat);
    const until = h('input', { class: 'field', type: 'date', hidden: true, 'aria-label': 'Repeat until', title: 'Last day it repeats' });
    const repeat = h('select', { class: 'field', 'aria-label': 'Repeat', title: 'Repeat this task every week until a date',
      onchange: (e) => {
        until.hidden = e.target.value === '0';
        if (!until.hidden && !until.value) until.value = toLocalInput(addDays(new Date(due.value).getTime() || Date.now(), 7 * 12)).slice(0, 10);
      } },
    h('option', { value: '0', selected: true }, 'Does not repeat'), h('option', { value: '7' }, 'Every week until'), h('option', { value: '14' }, 'Every 2 weeks until'));
    const close = () => { addOpen = false; box.classList.remove('open'); };
    const form = h('form', { class: 'addform', onsubmit: async (e) => {
      e.preventDefault();
      const when = new Date(due.value).getTime();
      if (!title.value.trim() || !Number.isFinite(when)) return;
      const exam = kind.value === 'exam';
      const every = Number(repeat.value);
      const last = every && until.value ? new Date(`${until.value}T23:59:59`).getTime() : NaN;
      if (every && !(last > when)) { toast(wrap, 'Pick a “repeat until” date after the first due date'); return; }
      await store.addTask({ title: title.value, courseId: course.value, due: when, prio: Number(prio.value), exam, repeat: every ? { every, until: last } : null, loc: loc.value, seat: seat.value });
      loc.value = ''; seat.value = ''; title.value = ''; draft.title = ''; prio.value = '2'; draft.prio = 2; kind.value = 'task'; kind.dispatchEvent(new Event('change'));
      repeat.value = '0'; until.value = ''; until.hidden = true; close();
      toast(wrap, every ? `Added, repeating every ${every === 7 ? 'week' : '2 weeks'}` : exam ? 'Exam added' : 'Task added');
    } },
      title, h('div', { class: 'row' }, course, prio), h('div', { class: 'row' }, kind, due), place, h('div', { class: 'row' }, repeat, until),
      h('div', { class: 'row' },
        submit,
        h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel')));
    const box = h('div', { class: 'addbox' },
      h('button', { class: 'addbtn', type: 'button', onclick: () => {
        addOpen = true; box.classList.add('open');
        if (!due.value) due.value = toLocalInput(addDays(startOfDay(Date.now()), 2) + 17 * HOUR);
        title.focus();
      } }, icon('plus', 15), 'Add a task'),
      form);
    box.syncCourses = (courses) => {
      const want = [PERSONAL, ...courses].map((c) => `${c.id}\u0000${c.nick}`).join('\u0001');
      if (course.dataset.sig === want) return;
      course.dataset.sig = want; const keep = course.value || draft.courseId;
      clear(course);
      for (const c of [PERSONAL, ...courses]) course.appendChild(h('option', { value: c.id }, c.nick));
      course.value = [...course.options].some((o) => o.value === keep) ? keep : 'me';
    };
    return box;
  }

  function ring(svg, r, color, frac) {
    const c = 2 * Math.PI * r;
    for (const [opacity, offset] of [['.16', 0], [null, c * (1 - frac)]]) {
      const el = document.createElementNS(SVG, 'circle');
      el.setAttribute('cx', 66); el.setAttribute('cy', 66); el.setAttribute('r', r);
      el.setAttribute('stroke', color); el.setAttribute('stroke-width', 10);
      if (opacity) el.setAttribute('stroke-opacity', opacity);
      else { el.setAttribute('stroke-dasharray', c); el.setAttribute('stroke-dashoffset', offset); if (frac === 0) el.setAttribute('stroke-opacity', '0'); }
      svg.appendChild(el);
    }
  }

  function renderTop(model, now) {
    const s = streak(model.tasks, now); const rate = onTimeRate(model.tasks, now); const wk = weekProgress(model.tasks, now);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('width', 132); svg.setAttribute('height', 132); svg.setAttribute('viewBox', '0 0 132 132');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `This week: ${wk.all.done} of ${wk.all.total} done`);
    const parts = [['All', wk.all, 'var(--accent-hi)', 60], ['Brightspace', wk.bs, 'var(--bs)', 46], ['Gradescope', wk.gs, 'var(--gs)', 32]];
    for (const [, p, col, r] of parts) ring(svg, r, col, p.total ? p.done / p.total : 0);
    const pct = wk.all.total ? Math.round((wk.all.done / wk.all.total) * 100) : 0;
    fill(top, 
      h('div', { class: 'streak', title: 'A deadline counts as missed only if it was not submitted by its final (late) due date.' },
        h('div', { class: 'flame' }, icon('flame', 24)),
        h('div', null, h('div', { class: 'n num' }, `${s.days} day${s.days === 1 ? '' : 's'}`), h('div', { class: 't' }, 'without missing a deadline'))),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('div', { class: 'v num' }, String(wk.all.done)), h('div', { class: 'l' }, 'done this week')),
        h('div', { class: 'stat' }, h('div', { class: 'v num' }, rate === null ? '—' : `${rate}%`), h('div', { class: 'l' }, 'on-time this semester'))),
      h('div', { class: 'rings-wrap' },
        h('div', { class: 'rings' }, svg, h('div', { class: 'c' }, h('div', null, h('div', { class: 'p num' }, `${pct}%`), h('div', { class: 'f' }, `${wk.all.done}/${wk.all.total} this week`)))),
        h('div', { class: 'legend' },
          h('div', { class: 'wk' }, `${fmtShortDate(wk.start)} – ${fmtShortDate(wk.end)}`),
          parts.map(([name, p, col]) => h('div', null, h('i', { style: { background: col } }), name, h('span', { class: 'lv' }, `${p.done}/${p.total}`))))));
  }

  function taskRow(t, model, now) {
    const c = model.courseById.get(t.courseId) || PERSONAL;
    const dl = dueLabel(t, now); const note = lateNote(t, now); const past = isPastEvent(t, now);
    const titleKids = [icon(TYPE_ICON[t.type] || 'file-text', 14), h('span', null, t.title)];
    const title = t.url
      ? h('a', { class: 'tt', href: t.url, target: '_blank', rel: 'noopener noreferrer', title: `Open ${TYPE_NAME[t.type] || 'item'}` }, titleKids)
      : h('div', { class: 'tt' }, titleKids);
    return h('div', { class: `task ${t.done || past ? 'done' : ''}`, style: { '--cc': c.color } },
      h('button', { class: 'chk', title: t.done ? 'Mark not done' : 'Mark done', 'aria-label': `${t.done ? 'Mark not done' : 'Mark done'}: ${t.title}`, 'aria-pressed': String(!!t.done), onclick: () => store.toggleDone(t.id) }, icon('check', 12)),
      h('div', { style: { minWidth: '0' } }, title,
        h('div', { class: 'tm' },
          h('span', { class: 'cn' }, c.nick),
          h('span', { class: `tag ${t.source.toLowerCase()}` }, SOURCE_NAME[t.source]),
          t.repeats ? h('span', { class: 'auto' }, icon('refresh-cw', 10), t.repeats === 7 ? 'weekly' : 'every 2 weeks') : null,
          t.done && t.auto ? h('span', { class: 'auto' }, icon('check', 10), 'submitted') : null),
        t.loc || t.seat ? h('div', { class: 'late-note', style: { color: 'var(--muted)' } }, [t.loc, t.seat ? `Seat ${t.seat}` : ''].filter(Boolean).join(' · ')) : null,
        note ? h('div', { class: 'late-note' }, icon('clock', 11), note) : null),
      h('div', { class: 'right' },
        h('span', { class: `due ${dl.cls}` }, dl.text),
        h('div', { class: 'row' },
          t.source === 'M' ? h('button', { class: 'mini-btn', title: t.repeats ? 'Delete this repeating task (every occurrence)' : 'Delete this task', 'aria-label': `Delete ${t.title}`, onclick: () => store.deleteTask(t.id) }, icon('trash-2', 13)) : null,
          h('button', { class: `prio p${t.prio}`, title: `Priority: ${PRIO_NAME[t.prio]} (click to change)`, 'aria-label': `Priority ${PRIO_NAME[t.prio]}, click to change`, onclick: () => store.cyclePrio(t.id) }, h('i'), h('i'), h('i')))));
  }

  function sourceNotice(key, label, loginUrl, src) {
    if (!src.needsLogin && !src.error) return null;
    const since = src.staleSince ? ` · stale since ${fmtDay(src.staleSince)}` : '';
    return h('div', { class: 'notice login' }, icon(src.needsLogin ? 'log-in' : 'triangle-alert', 14),
      h('span', null, src.needsLogin
        ? [h('a', { href: loginUrl, target: '_blank', rel: 'noopener noreferrer' }, `Log in to ${label}`), ` to refresh${since}`]
        : `${label} could not be refreshed${since}. It will retry automatically.`));
  }

  function render() {
    const { model, now, user, demo } = store.state;
    wrap.classList.toggle('collapsed', variant === 'page' && !!user.settings.sidebarCollapsed);
    const soon = countDueSoon(model.tasks, now); const overdue = countOverdue(model.tasks, now);
    railCount.textContent = String(soon); railCount.classList.toggle('hot', overdue > 0);
    if (collapseBtn) collapseBtn.title = `${user.settings.sidebarCollapsed ? 'Expand' : 'Collapse'} sidebar (${shortcutLabel()})`;
    renderTop(model, now);

    const { source, day } = store.ui; const hideDone = !!user.settings.hideDone;
    const groups = groupTasks(model.tasks, now, { source, hideDone, day });
    const kids = [
      h('div', { class: 'tl-head' }, h('h3', null, 'Tasks')),
      demo ? null : sourceNotice('bs', 'Brightspace', 'https://purdue.brightspace.com/d2l/home', model.sources.bs),
      demo ? null : sourceNotice('gs', 'Gradescope', 'https://www.gradescope.com/', model.sources.gs),
      h('div', { class: 'filters', role: 'group', 'aria-label': 'Filter tasks by source' },
        [['all', 'All'], ['BS', 'Brightspace'], ['GS', 'Gradescope'], ['M', 'Manual']].map(([k, l]) =>
          h('button', { class: `fchip ${source === k ? 'on' : ''}`, 'aria-pressed': String(source === k), onclick: () => store.setUi({ source: k }) }, l))),
      h('div', { class: 'row-opt' },
        h('label', { onclick: (e) => { e.preventDefault(); store.setSetting({ hideDone: !hideDone }); } },
          h('span', { class: `switch ${hideDone ? 'on' : ''}`, role: 'switch', 'aria-checked': String(hideDone), tabindex: '0' }), 'Hide completed'),
        h('span', null, `${soon} due in 48h`)),
      day !== null ? h('div', { class: 'dayfilter' }, h('span', null, `Showing ${fmtDay(day)}`), h('button', { onclick: () => store.setUi({ day: null }) }, 'Clear', icon('x', 12))) : null,
    ];
    let any = false;
    for (const b of BUCKETS) {
      const items = groups[b]; if (!items.length) continue; any = true;
      const label = day !== null && b === 'Today' ? fmtDay(day) : b;
      kids.push(h('div', { class: `bucket ${b === 'Overdue' ? 'overdue' : ''}` },
        h('h5', null, label, h('span', { class: 'ct' }, String(items.filter((t) => !t.done && !isPastEvent(t, now)).length))),
        items.map((t) => taskRow(t, model, now))));
    }
    if (!any) {
      const noData = !demo && !model.sources.bs.lastSuccess && !model.sources.gs.lastSuccess && !model.tasks.length;
      kids.push(h('div', { class: 'empty' }, icon(noData ? 'info' : 'party-popper', 15),
        noData ? 'No data yet. Open Brightspace while logged in, or turn on demo mode in Settings.' : 'Nothing here. Enjoy it.'));
    }
    fill(list, ...kids.filter(Boolean));
    addbox.syncCourses(model.courses);
    addbox.classList.toggle('open', addOpen);
    fill(foot, h('span', null, demo ? 'Demo mode · fake data' : '100% free · data stays on this device'),
      variant === 'page' ? h('button', { onclick: () => send('open-panel'), title: 'Open BoilerBoard in Chrome’s side panel' }, 'Side panel') : null);
  }

  store.subscribe(render);
  render();
  return { render };
}
