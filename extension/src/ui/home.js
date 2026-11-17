// The replaced Brightspace homepage: header, week strip, course cards, announcements.
// Grades never appear here; they live only in the Grades view (./grades.js).
import { h, clear, fill, icon, TYPE_ICON, toast, download } from './dom.js';
import { dueLabel, weekStrip, countDueSoon, countOverdue, isPastEvent, bucketOf, upcomingExams } from '../lib/tasks.js';
import { DOW, HOUR, fmtLongDate, fmtDay, fmtShortDate, fmtTime, ago, greeting, weekStart, weekEnd, sameDay, startOfDay, addDays, toLocalInput } from '../lib/time.js';
import { PALETTE, PERSONAL, NICK_MAX } from '../lib/model.js';
import { makeSanitizer } from '../lib/sanitize.js';
import { send } from '../lib/messages.js';
import { createGrades } from './grades.js';
import { createTour, GRADE_STEPS } from './tour.js';

export function createHome(wrap, store) {
  wrap.classList.add('home');
  const sanitizer = makeSanitizer();
  const homeView = h('div'); const gradesView = h('div', { hidden: true });
  const main = h('main', null, gradesView, homeView);
  const layer = h('div');   // popovers + modal live here
  wrap.append(main, layer);
  const grades = createGrades({ view: gradesView, layer, wrap, store, back: () => store.setUi({ view: 'home' }) });
  let showHidden = false; let editor = null; let dragId = null;
  const tour = createTour({ layer, store });
  const gradesTour = createTour({ layer, store, steps: GRADE_STEPS, key: 'gradesTourDone', hooks: grades.hooks, label: 'Grades walkthrough' });

  // ------------------------------------------------------------ header
  function sourcePill(label, src, loginUrl, now, demo) {
    if (!demo && src.needsLogin) return h('span', null, h('span', { class: 'dot stale' }), `${label} · `, h('a', { href: loginUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Log in to refresh'));
    if (!src.lastSuccess) return h('span', null, h('span', { class: 'dot off' }), `${label} · not synced yet`);
    const stale = !!src.staleSince;
    return h('span', { title: stale ? `Stale since ${new Date(src.staleSince).toLocaleString()}` : `Last synced ${new Date(src.lastSuccess).toLocaleString()}${src.mode ? ` (fetched by the ${src.mode.replace('-', ' ')})` : ''}` },
      h('span', { class: `dot ${stale ? 'stale' : ''}` }), `${label} · ${stale ? 'stale since ' : ''}${ago(stale ? src.staleSince : src.lastSuccess, now)}`);
  }

  function header(model, now, demo) {
    const soon = countDueSoon(model.tasks, now); const overdue = countOverdue(model.tasks, now);
    const refreshIcon = icon('refresh-cw', 15, store.ui.refreshing ? 'spin' : '');
    return h('div', { class: 'head' },
      h('div', null,
        h('h1', { class: 'hello' }, `${greeting(now)}${model.firstName ? ', ' + model.firstName : ''}`),
        h('div', { class: 'sub' }, `${fmtLongDate(now)} · `, h('b', null, `${soon} due in the next 48 hours`),
          overdue ? [' · ', h('span', { class: 'warn' }, `${overdue} overdue`)] : null)),
      h('div', { class: 'actions' },
        h('div', { class: 'src' },
          sourcePill('Brightspace', model.sources.bs, 'https://purdue.brightspace.com/d2l/home', now, demo),
          sourcePill('Gradescope', model.sources.gs, 'https://www.gradescope.com/', now, demo)),
        h('button', { class: 'btn', disabled: store.ui.refreshing, onclick: async () => {
          const r = await store.refresh();
          toast(wrap, r?.demo ? 'Demo mode: showing fake data, nothing to refresh' : 'Refreshed Brightspace + Gradescope');
        } }, refreshIcon, 'Refresh'),
        h('button', { class: 'btn gold', title: 'Download an .ics file of your unfinished deadlines to import into Google Calendar', onclick: () => {
          download('boilerboard.ics', store.ics(), 'text/calendar');
          toast(wrap, 'Downloaded boilerboard.ics. Import it in Google Calendar → Settings → Import & export.');
        } }, icon('calendar-arrow-down', 15), 'Export to phone')));
  }

  // ------------------------------------------------------------ week strip
  const WEEK_MIN = -4; const WEEK_MAX = 26;
  function weekTitle(now) {
    const off = store.ui.weekOffset;
    const start = addDays(weekStart(now), 7 * off);
    const name = off === 0 ? 'This week' : off === 1 ? 'Next week' : off === -1 ? 'Last week' : `Week of ${fmtShortDate(start)}`;
    const go = (to) => store.setUi({ weekOffset: Math.max(WEEK_MIN, Math.min(WEEK_MAX, to)), day: null });
    return h('div', { class: 'section-title' },
      h('div', { class: 'wknav' },
        h('h2', { title: `${fmtShortDate(start)} – ${fmtShortDate(addDays(start, 6))}` }, name),
        h('button', { class: 'icon-btn sm', title: 'Previous week', 'aria-label': 'Previous week', disabled: off <= WEEK_MIN, onclick: () => go(off - 1) }, icon('chevron-left', 15)),
        h('button', { class: 'icon-btn sm', title: 'Next week', 'aria-label': 'Next week', disabled: off >= WEEK_MAX, onclick: () => go(off + 1) }, icon('chevron-right', 15)),
        off !== 0 ? h('button', { class: 'chip', onclick: () => go(0) }, 'Back to this week') : null),
      h('span', { class: 'hint' }, 'Click a day to filter your task list'));
  }
  function week(model, now) {
    const days = weekStrip(model.tasks, now, store.ui.weekOffset);
    return h('div', { class: 'week' }, days.map((d) => {
      const date = new Date(d.day); const selected = store.ui.day !== null && sameDay(store.ui.day, d.day);
      return h('button', { class: `day ${d.isToday ? 'today' : ''} ${selected ? 'sel' : ''}`, 'aria-pressed': String(selected),
        'aria-label': `${DOW[date.getDay()]} ${date.getDate()}: ${d.courses.length ? d.courses.map((c) => (model.courseById.get(c.courseId) || PERSONAL).nick).join(', ') : 'nothing due'}`,
        onclick: () => store.setUi({ day: selected ? null : d.day }) },
        h('div', { class: 'dn' }, `${DOW[date.getDay()]}${d.isToday ? ' · today' : ''}`),
        h('div', { class: 'dd' }, String(date.getDate())),
        h('div', { class: 'dots' }, d.courses.map((c) => {
          const course = model.courseById.get(c.courseId) || PERSONAL;
          return h('i', { class: c.allDone ? 'd' : '', style: { background: course.personal ? '#8B8780' : course.color }, title: `${course.nick}: ${c.titles.join(', ')}${c.allDone ? ' (done)' : ''}` });
        })),
        h('div', { class: 'load' }, h('b', { style: { width: `${Math.round(d.load * 100)}%` } })));
    }));
  }

  // ------------------------------------------------------------ exam countdowns
  // Exams come from Brightspace's calendar when the instructor put them there; anything
  // else the student adds here (or with "Add a task" → Exam in the sidebar).
  function exams(model, now) {
    const list = upcomingExams(model.tasks, now);
    if (!list.length) return h('div', { class: 'exams' }, h('div', { class: 'empty' }, icon('target', 15), 'No upcoming exams found. Add your exam dates so they count down here.'));
    return h('div', { class: 'exams' }, list.map(({ task: t, days, text }) => {
      const c = model.courseById.get(t.courseId) || PERSONAL;
      return h('div', { class: `exam ${days <= 2 ? 'soon' : ''}`, title: `${c.nick}: ${t.title}` },
        h('div', { class: 'bar', style: { background: c.personal ? '#8B8780' : c.color } }),
        h('div', { class: 'info' },
          h('div', { class: 'cd num' }, text),
          h('div', { class: 't' }, h('span', { style: { color: c.personal ? 'var(--muted)' : c.color } }, c.nick), ' · ', t.title),
          h('div', { class: 'when' }, `${fmtDay(t.due)} · ${fmtTime(t.due)}`),
          t.loc || t.seat ? h('div', { class: 'place' }, [t.loc, t.seat ? `Seat ${t.seat}` : ''].filter(Boolean).join(' · ')) : null),
        h('div', { class: 'xtools' },
          h('button', { class: 'icon-btn sm', title: 'Location and seat', 'aria-label': `Location and seat for ${t.title}`, onclick: (e) => { e.stopPropagation(); openExamForm(e.currentTarget, t); } }, icon('pencil', 13)),
          t.source === 'M' ? h('button', { class: 'icon-btn sm', title: 'Remove this exam date', 'aria-label': `Remove ${t.title}`, onclick: () => store.deleteTask(t.id) }, icon('x', 13)) : null));
    }));
  }
  /** Tooltip on the Exams heading: where automatic exams come from, and whether matching had what it needs. */
  function examStatus(info, demo) {
    if (!info || !info.on) return 'Automatic exams from Purdue’s exam schedule are off (Settings → Features).';
    if (demo) return `Exams from Purdue’s ${info.label} exam schedules are not matched in demo mode.`;
    const secs = info.synced ? `${info.sections} of your sections found` : 'your sections have not been read yet (press Refresh)';
    return `Evening and final exams from Purdue’s ${info.label} schedules (as of ${info.asOf}): ${secs}, ${info.found} exam${info.found === 1 ? '' : 's'} matched.`;
  }
  /** New exam (task = null), or location + seat for an existing one. */
  function openExamForm(anchor, task = null) {
    closeEditor();
    const r = anchor.getBoundingClientRect();
    const { model } = store.state;
    const title = h('input', { class: 'field', placeholder: 'e.g., Midterm 2', maxlength: 140, required: true, 'aria-label': 'Exam name' });
    const course = h('select', { class: 'field', 'aria-label': 'Course' }, [...model.courses, PERSONAL].map((c) => h('option', { value: c.id }, c.nick)));
    const when = h('input', { class: 'field', type: 'datetime-local', required: true, 'aria-label': 'Exam date and time', value: toLocalInput(addDays(startOfDay(Date.now()), 7) + 18 * HOUR) });
    const loc = h('input', { class: 'field', placeholder: 'Building + room, e.g., ELLT 116', maxlength: 40, 'aria-label': 'Building and room', value: task?.loc || '' });
    const seat = h('input', { class: 'field', placeholder: 'Seat, if assigned', maxlength: 16, 'aria-label': 'Seat number', value: task?.seat || '', style: { flex: '0 0 112px' } });
    const el = h('form', { class: 'pop', role: 'dialog', 'aria-label': task ? 'Exam location and seat' : 'Add an exam date', style: { width: '292px', top: `${Math.max(12, Math.min(r.bottom + 8, window.innerHeight - (task ? 220 : 370)))}px`, left: `${Math.max(12, Math.min(r.right - 292, window.innerWidth - 304))}px` },
      onsubmit: async (e) => {
        e.preventDefault();
        if (task) { await store.setExamInfo(task.id, { loc: loc.value, seat: seat.value }); closeEditor(); toast(wrap, 'Exam details saved'); return; }
        const due = new Date(when.value).getTime();
        if (!title.value.trim() || !Number.isFinite(due)) return;
        await store.addTask({ title: title.value, courseId: course.value, due, prio: 3, exam: true, loc: loc.value, seat: seat.value });
        closeEditor(); toast(wrap, 'Exam added');
      } },
    h('h4', null, task ? task.title : 'Add an exam date'),
    task ? null : [h('div', { class: 'grp', style: { marginTop: '4px' } }, 'Course'), course,
      h('div', { class: 'grp' }, 'Exam'), title,
      h('div', { class: 'grp' }, 'Date and time'), when],
    h('div', { class: 'grp', style: task ? { marginTop: '4px' } : {} }, 'Location and seat (optional)'),
    h('div', { style: { display: 'flex', gap: '8px' } }, loc, seat),
    h('div', { class: 'foot' }, h('button', { class: 'btn sm', type: 'button', onclick: closeEditor }, 'Cancel'), h('button', { class: 'btn gold sm', type: 'submit' }, task ? 'Save' : 'Add exam')));
    editor = { id: null, el, form: true }; layer.appendChild(el); (task ? loc : title).focus();
  }

  // ------------------------------------------------------------ course cards
  function card(c, model, now) {
    // same rule as the task list: long-stale unfinished items don't count as "next up"
    const open = model.tasks.filter((t) => t.courseId === c.id && !t.done && !isPastEvent(t, now) && bucketOf(t, now) !== null);
    const next = [...open].sort((a, b) => a.due - b.due)[0];
    const dl = next ? dueLabel(next, now) : null;
    const thisWeek = open.filter((t) => t.due >= now && t.due <= weekEnd(now)).length;
    const el = h('div', { class: 'card', dataset: { id: c.id } },
      h('div', { class: 'band', style: { background: c.color } }),
      h('div', { class: 'body' },
        h('div', { class: 'top' },
          // the course name opens the course's regular Brightspace page (course pages are never replaced)
          h(c.url ? 'a' : 'div', { class: 'cl', ...(c.url ? { href: c.url, title: `Open ${c.nick} in Brightspace`, draggable: 'false' } : {}) },
            h('div', { class: 'nick', style: { color: c.color } }, c.nick, c.pin ? icon('pin', 13) : null),
            h('div', { class: 'full', title: c.name }, c.title)),
          h('div', { class: 'tools' },
            h('button', { class: 'icon-btn sm', title: 'Rename / recolor', 'aria-label': `Customize ${c.nick}`, onclick: (e) => openEditor(c.id, e.currentTarget) }, icon('pencil', 14)),
            h('span', { class: 'grip', title: 'Drag to reorder', draggable: 'true', role: 'button', 'aria-label': `Drag to reorder ${c.nick}`,
              ondragstart: (e) => { dragId = c.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.setDragImage(el, 20, 20); requestAnimationFrame(() => el.classList.add('dragging')); },
              ondragend: () => { dragId = null; el.classList.remove('dragging'); clearDrops(); } }, icon('grip-vertical', 15)))),
        h('div', { class: 'next' }, 'Next up', next ? [' · ', h('span', { class: `due ${dl.cls}` }, dl.text)] : null,
          h('b', null, next ? [icon(TYPE_ICON[next.type] || 'file-text', 14), h('span', null, next.title)] : [icon('party-popper', 14), h('span', null, 'Nothing due')])),
        h('div', { class: 'next' }, thisWeek ? `${thisWeek} due this week` : 'Nothing else this week'),
        h('div', { class: 'links' },
          h('button', { class: 'chip pred', onclick: () => grades.openCourse(c.id) }, icon('graduation-cap', 12), 'Grades'),
          c.links.map(([label, url]) => h('a', { class: 'chip', href: url, target: '_blank', rel: 'noopener noreferrer' }, label)))));
    el.addEventListener('dragover', (e) => {
      if (!dragId || dragId === c.id) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const r = el.getBoundingClientRect(); const before = e.clientX < r.left + r.width / 2;
      clearDrops(); el.classList.add(before ? 'drop-before' : 'drop-after');
    });
    el.addEventListener('dragleave', () => el.classList.remove('drop-before', 'drop-after'));
    el.addEventListener('drop', (e) => {
      if (!dragId || dragId === c.id) return;
      e.preventDefault();
      const before = el.classList.contains('drop-before');
      const ids = store.state.model.courses.map((x) => x.id).filter((id) => id !== dragId);
      ids.splice(ids.indexOf(c.id) + (before ? 0 : 1), 0, dragId);
      dragId = null; clearDrops(); store.reorderCourses(ids);
    });
    return el;
  }
  const clearDrops = () => wrap.querySelectorAll('.drop-before,.drop-after').forEach((n) => n.classList.remove('drop-before', 'drop-after'));

  function hiddenRow(c) {
    return h('div', { class: 'card', style: { opacity: '.7' } }, h('div', { class: 'band', style: { background: 'var(--border2)' } }),
      h('div', { class: 'body' },
        h('div', null, h('div', { class: 'nick', style: { color: 'var(--muted)', fontSize: '15px' } }, c.nick), h('div', { class: 'full' }, c.name)),
        h('div', { class: 'next' }, c.autoHidden ? `Hidden automatically (${c.autoHidden})` : 'Hidden by you'),
        h('div', { class: 'links' }, h('button', { class: 'chip', onclick: () => store.setCourse(c.id, { hidden: false }) }, icon('eye', 12), 'Show'))));
  }

  // ------------------------------------------------------------ course editor popover
  function closeEditor() { if (editor) { editor.el.remove(); editor = null; } }
  function openEditor(id, anchor) {
    closeEditor();
    const r = anchor.getBoundingClientRect();
    const el = h('div', { class: 'pop', role: 'dialog', 'aria-label': 'Customize course', style: { width: '292px', top: `${Math.max(12, Math.min(r.bottom + 8, window.innerHeight - 470))}px`, left: `${Math.max(12, Math.min(r.right - 292, window.innerWidth - 304))}px` } });
    editor = { id, el }; layer.appendChild(el); renderEditor(true);
  }
  function renderEditor(focus = false) {
    if (!editor || editor.form) return; // the exam form keeps its own inputs across re-renders
    const c = store.state.model.allCourses.find((x) => x.id === editor.id);
    if (!c) return closeEditor();
    const nameInput = h('input', { class: 'field', value: c.nick === c.defaultNick && !c.customized ? c.nick : c.nick, maxlength: NICK_MAX, 'aria-label': 'Display name',
      oninput: (e) => { clearTimeout(nameInput._t); const v = e.target.value; nameInput._t = setTimeout(() => store.setCourse(c.id, { nick: v }), 220); } });
    const userLinks = c.links.filter((l) => !l[2]).map(([l, u]) => [l, u]);
    const saveLinks = (links) => store.setCourse(c.id, { links });
    const newLabel = h('input', { class: 'field', placeholder: 'Label', maxlength: 24, 'aria-label': 'New link label' });
    const newUrl = h('input', { class: 'field', placeholder: 'https://…', 'aria-label': 'New link URL' });
    const addLink = () => { if (newLabel.value.trim() && newUrl.value.trim()) saveLinks([...userLinks, [newLabel.value, newUrl.value]]); };
    newUrl.addEventListener('keydown', (e) => { if (e.key === 'Enter') addLink(); });
    const keepFocus = editor.el.contains(wrap.getRootNode().activeElement) && wrap.getRootNode().activeElement?.getAttribute('aria-label') === 'Display name';
    if (keepFocus && !focus) { // typing in the name box: update everything except the box itself
      editor.el.querySelectorAll('.sw[data-color]').forEach((b) => b.classList.toggle('on', b.dataset.color.toLowerCase() === c.color.toLowerCase()));
      return;
    }
    fill(editor.el, 
      h('h4', null, 'Customize course'),
      h('div', { class: 'grp', style: { marginTop: '4px' } }, 'Display name'),
      nameInput,
      h('div', { class: 'official' }, `Official: ${c.name}`),
      h('div', { class: 'grp' }, 'Color'),
      h('div', { class: 'swatches' },
        PALETTE.map((col) => h('button', { class: `sw small ${c.color.toLowerCase() === col.toLowerCase() ? 'on' : ''}`, dataset: { color: col }, style: { background: col }, title: col, 'aria-label': `Color ${col}`, onclick: () => store.setCourse(c.id, { color: col }) })),
        h('label', { class: 'sw small', title: 'Custom color', style: { background: 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)', cursor: 'pointer' } },
          h('input', { type: 'color', value: c.color, 'aria-label': 'Custom color', onchange: (e) => store.setCourse(c.id, { color: e.target.value }) }))),
      h('div', { class: 'grp' }, 'Quick links'),
      c.gs ? h('div', { class: 'linkrow auto' }, h('span', null, `Gradescope · ${c.gs.short || c.gs.name} (matched automatically)`)) : null,
      userLinks.map(([l, u], i) => h('div', { class: 'linkrow' }, h('span', null, l), h('span', { style: { color: 'var(--dim)', fontSize: '11.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, u),
        h('button', { class: 'icon-btn sm', title: 'Remove link', 'aria-label': `Remove ${l}`, onclick: () => saveLinks(userLinks.filter((_, j) => j !== i)) }, icon('x', 13)))),
      h('div', { class: 'linkrow' }, newLabel, newUrl, h('button', { class: 'icon-btn sm', title: 'Add link', 'aria-label': 'Add link', onclick: addLink }, icon('plus', 14))),
      h('div', { class: 'prow', style: { marginTop: '8px' } }, 'Pin to the front', h('span', { class: `switch ${c.pin ? 'on' : ''}`, role: 'switch', 'aria-checked': String(c.pin), tabindex: '0', onclick: () => store.setCourse(c.id, { pin: !c.pin }) })),
      h('div', { class: 'foot' },
        h('div', { style: { display: 'flex', gap: '6px' } },
          h('button', { class: 'btn sm', title: 'Back to the original name and color', onclick: () => store.resetCourse(c.id).then(() => renderEditor(true)) }, 'Reset'),
          h('button', { class: 'btn sm', title: 'Hide this course everywhere', onclick: () => { closeEditor(); store.setCourse(c.id, { hidden: true }); toast(wrap, `${c.nick} hidden. Show it again from “hidden” above the cards.`); } }, icon('eye-off', 13), 'Hide')),
        h('button', { class: 'btn gold sm', onclick: closeEditor }, 'Done')));
    if (focus) nameInput.focus();
  }
  wrap.addEventListener('click', (e) => { if (editor && !e.composedPath().includes(editor.el) && !e.composedPath().some((n) => n.classList?.contains('icon-btn'))) closeEditor(); });
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeEditor(); });

  // ------------------------------------------------------------ announcements
  function announcements(model, now) {
    if (!model.announcements.length) return h('div', { class: 'ann' }, h('div', { class: 'empty' }, icon('megaphone', 15), 'No announcements yet.'));
    return h('div', { class: 'ann' }, model.announcements.slice(0, 12).map((a) => {
      const c = model.courseById.get(a.courseId) || PERSONAL;
      const p = h('p'); p.appendChild(sanitizer.inlineFragment(a.html)); // professor-written HTML: sanitized, inline formatting only
      return h('div', { class: `ann-item ${a.read ? 'read' : ''}` },
        h('div', { class: 'bar', style: { background: c.color } }),
        h('div', { style: { minWidth: '0' } },
          h('div', { class: 'meta' }, h('span', { class: 'cn', style: { color: c.color } }, c.nick), h('span', null, ago(a.date, now)), a.read ? null : h('span', { class: 'new' }, 'New')),
          h('h4', null, a.title), p),
        h('a', { class: 'open', href: a.url || '#', target: '_blank', rel: 'noopener noreferrer', onclick: () => store.markRead(a.id), onauxclick: () => store.markRead(a.id) }, 'Open', icon('external-link', 12)));
    }));
  }

  // ------------------------------------------------------------ render
  function render() {
    const { model, now, demo, notices } = store.state;
    const inGrades = store.ui.view === 'grades';
    homeView.hidden = inGrades; gradesView.hidden = !inGrades;
    grades.render();
    gradesTour.relight();
    if (inGrades) {
      // first visit to Grades (or "Walkthrough" pressed): walk through everything on this page
      if (store.state.user.settings.gradesTourDone !== true && !gradesTour.active && !tour.active) {
        const go = () => { if (store.ui.view === 'grades' && store.state.user.settings.gradesTourDone !== true && !tour.active) gradesTour.start(); };
        requestAnimationFrame(go); setTimeout(go, 800);
      }
      return;
    }
    if (gradesTour.active) gradesTour.finish(); // left the Grades page mid-walkthrough
    const hidden = model.hiddenCourses;
    const noData = !demo && !model.sources.bs.lastSuccess && !model.courses.length;
    const unread = model.announcements.filter((a) => !a.read).length;
    const pastCount = hidden.filter((c) => c.autoHidden === 'past semester' || c.autoHidden === 'ended').length;
    const kids = [
      header(model, now, demo),
      store.ui.staleWorker ? h('div', { class: 'banner' }, icon('triangle-alert', 15), h('span', { class: 'grow1' }, 'BoilerBoard was updated, but Chrome is still running the old version in the background, so reminders and background refreshes use old code. Open chrome://extensions and press the reload arrow on the BoilerBoard card. This page fetches with the new version meanwhile.')) : null,
      demo ? h('div', { class: 'banner' }, icon('info', 15), h('span', { class: 'grow1' }, 'Demo mode: everything on this page is fake sample data.'), h('button', { class: 'btn sm', onclick: () => store.setSetting({ demo: false }) }, 'Turn off')) : null,
      noData ? h('div', { class: 'banner' }, icon(model.sources.bs.needsLogin ? 'log-in' : 'info', 15),
        h('span', { class: 'grow1' }, model.sources.bs.needsLogin ? 'Please log in to Brightspace again, then press Refresh.' : 'No Brightspace data yet. BoilerBoard is fetching your courses; this takes a moment the first time.'),
        h('button', { class: 'btn sm', onclick: () => store.setSetting({ demo: true }) }, 'Try demo mode')) : null,
      notices.slice(0, 2).map((n) => h('div', { class: 'banner' }, icon('circle-check', 15),
        h('span', { class: 'grow1' }, `${(model.courseById.get(String(n.courseId)) || { nick: 'A course' }).nick}: your professor posted grades. Open Grades to see what changed.`),
        h('button', { class: 'btn sm', onclick: () => store.setUi({ view: 'grades' }) }, 'Open Grades'))),
      weekTitle(now),
      week(model, now),
      h('div', { class: 'section-title' }, h('h2', { title: examStatus(model.examInfo, demo) }, 'Exams'),
        h('span', { class: 'hint' }, h('button', { onclick: (e) => { e.stopPropagation(); openExamForm(e.currentTarget); } }, '+ add an exam date'))),
      exams(model, now),
      h('div', { class: 'section-title' }, h('h2', null, 'Courses'),
        h('span', { class: 'hint' }, 'Drag the handle to reorder',
          hidden.length ? [' · ', h('button', { onclick: () => { showHidden = !showHidden; render(); } }, showHidden ? 'hide hidden' : `${hidden.length} hidden${pastCount ? ' (past semesters)' : ''}`)] : null)),
      model.courses.length || !noData
        ? h('div', { class: 'courses' }, model.courses.map((c) => card(c, model, now)), showHidden ? hidden.map(hiddenRow) : null,
          !model.courses.length ? h('div', { class: 'empty' }, icon('info', 15), 'No visible courses. Check the hidden ones.') : null)
        : h('div', { class: 'courses' }, [0, 1, 2, 3].map(() => h('div', { class: 'skeleton', style: { height: '168px' } }))),
      h('div', { class: 'section-title' }, h('h2', null, 'Announcements'), h('span', { class: 'hint' }, model.announcements.length ? `${unread} unread` : '', unread ? [' · ', h('button', { onclick: () => store.markAllRead() }, 'mark all read')] : null)),
      announcements(model, now),
    ];
    fill(homeView, ...kids.flat(Infinity).filter(Boolean));
    renderEditor();
    // first visit (or "show the tour again" in Settings): start once the page has drawn
    if (store.state.user.settings.tourDone !== true && !tour.active) {
      const go = () => { if (store.ui.view !== 'grades' && store.state.user.settings.tourDone !== true) tour.start(); };
      requestAnimationFrame(go); setTimeout(go, 800); // start() runs once; the timer covers tabs that are not drawing yet
    }
  }

  store.subscribe(render);
  render();
  return { render, openGrades: () => store.setUi({ view: 'grades' }), openCourseGrades: (id) => grades.openCourse(id), openSettings: () => send('open-options') };
}
