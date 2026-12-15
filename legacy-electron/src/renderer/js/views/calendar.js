// Calendar: Day / Week / Month / Year views with drag-to-create, drag-to-move and drag-to-resize.
import { state, settings } from '../store.js';
import { occurrencesOverlapping, occurrencesAnchored } from '../schedule.js';
import { timeGridHtml, bindGridDrag, updateNowLine, HH } from '../timegrid.js';
import { openBlockEditor, applyDrag } from '../editor.js';
import { activeReminders, reminderDue } from '../todo.js';
import { openReminderEditor } from './todo.js';
import { openGoalEditor } from './goals.js';
import { activeGoals } from '../goals.js';
import {
  esc, icon, dateKey, parseKey, addDays, addMonths, startOfDay, startOfWeek, sameDay, minutesOf,
  fmtTime, fmtRange, DAY_SHORT, DAY_LETTER, MONTHS, MONTHS_SHORT, colorVar, $, $$,
} from '../util.js';

export const cal = {
  view: 'week',
  anchor: startOfDay(new Date()),
  scrollTop: null,
  heatTracker: '',
};

let root = null;
let ro = null;

export function goToDay(date, view = 'day') {
  cal.anchor = startOfDay(date);
  cal.view = view;
}

function title() {
  const a = cal.anchor;
  if (cal.view === 'day') return a.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  if (cal.view === 'week') {
    const s = startOfWeek(a), e = addDays(s, 6);
    if (s.getMonth() === e.getMonth()) return `${MONTHS[s.getMonth()]} ${s.getDate()} – ${e.getDate()}, ${e.getFullYear()}`;
    if (s.getFullYear() === e.getFullYear()) return `${MONTHS_SHORT[s.getMonth()]} ${s.getDate()} – ${MONTHS_SHORT[e.getMonth()]} ${e.getDate()}, ${e.getFullYear()}`;
    return `${MONTHS_SHORT[s.getMonth()]} ${s.getDate()}, ${s.getFullYear()} – ${MONTHS_SHORT[e.getMonth()]} ${e.getDate()}, ${e.getFullYear()}`;
  }
  if (cal.view === 'month') return `${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
  return `${a.getFullYear()}`;
}

export function step(dir) {
  const a = cal.anchor;
  if (cal.view === 'day') cal.anchor = addDays(a, dir);
  else if (cal.view === 'week') cal.anchor = addDays(a, 7 * dir);
  else if (cal.view === 'month') cal.anchor = addMonths(a, dir);
  else cal.anchor = new Date(a.getFullYear() + dir, a.getMonth(), 1);
}

export function render(container) {
  root = container;
  if (ro) { ro.disconnect(); ro = null; }
  const views = ['day', 'week', 'month', 'year'];
  container.innerHTML = `
    <div class="page cal-page">
      <header class="toolbar">
        <div class="tb-left">
          <button class="btn" data-nav="today" title="Go to today (T)">Today</button>
          <div class="nav-pair">
            <button class="icon-btn" data-nav="prev" aria-label="Previous" title="Previous (←)">${icon('left')}</button>
            <button class="icon-btn" data-nav="next" aria-label="Next" title="Next (→)">${icon('right')}</button>
          </div>
          <h1 class="cal-title">${esc(title())}</h1>
        </div>
        <div class="tb-right">
          ${cal.view === 'year' ? heatSelect() : ''}
          <div class="seg" role="tablist">${views.map((v) => `<button data-view="${v}" class="${cal.view === v ? 'on' : ''}" title="${v[0].toUpperCase()}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div>
          <button class="btn primary" data-new>${icon('plus', 16)}New</button>
        </div>
      </header>
      <div class="cal-body" data-body></div>
    </div>`;
  const body = $('[data-body]', container);
  if (cal.view === 'day') renderTimeGrid(body, [cal.anchor]);
  else if (cal.view === 'week') renderTimeGrid(body, Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(cal.anchor), i)));
  else if (cal.view === 'month') renderMonth(body);
  else renderYear(body);

  container.querySelector('.toolbar').addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      if (nav.dataset.nav === 'today') cal.anchor = startOfDay(new Date());
      else step(nav.dataset.nav === 'prev' ? -1 : 1);
      return render(container);
    }
    const v = e.target.closest('[data-view]');
    if (v) { cal.view = v.dataset.view; return render(container); }
    if (e.target.closest('[data-new]')) {
      const base = defaultNewDate();
      const now = new Date();
      const start = sameDay(base, now) ? Math.min(23 * 60, Math.ceil((minutesOf(now) + 1) / 30) * 30) : 9 * 60;
      openBlockEditor({ date: dateKey(base), start, end: (start + 60) % 1440 });
    }
  });
  const hs = $('[data-heat]', container);
  if (hs) hs.addEventListener('change', () => { cal.heatTracker = hs.value; render(container); });
}

/** Today if it's in the period on screen, otherwise the first day of that period. */
function defaultNewDate() {
  const a = cal.anchor, now = startOfDay(new Date());
  if (cal.view === 'day') return a;
  if (cal.view === 'week') return sameDay(startOfWeek(a), startOfWeek(now)) ? now : startOfWeek(a);
  if (cal.view === 'month') return a.getMonth() === now.getMonth() && a.getFullYear() === now.getFullYear() ? now : new Date(a.getFullYear(), a.getMonth(), 1);
  return a.getFullYear() === now.getFullYear() ? now : new Date(a.getFullYear(), 0, 1);
}

export function tick() {
  updateNowLine(root);
}

export function unmount() {
  if (ro) { ro.disconnect(); ro = null; }
  root = null;
}

// ---------------------------------------------------------------- time grid
function renderTimeGrid(body, days) {
  const occs = occurrencesOverlapping(days[0], days.length);
  body.innerHTML = timeGridHtml(days, occs);
  const scroll = $('[data-scroll]', body);
  // Open at the preferred hour, or earlier if that would hide the current time.
  const nowD = new Date();
  const hour = days.some((d) => sameDay(d, nowD)) ? Math.min(settings().scrollHour, Math.max(0, nowD.getHours() - 1)) : settings().scrollHour;
  scroll.scrollTop = cal.scrollTop ?? Math.max(0, hour * HH - 10);
  scroll.addEventListener('scroll', () => { cal.scrollTop = scroll.scrollTop; });
  body.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => {
    goToDay(parseKey(b.dataset.goto));
    render(root);
  }));
  bindGridDrag(body, days, occs, {
    canChangeDay: (o) => o.kind === 'event',
    onCreate: (col, s, e) => openBlockEditor({ date: dateKey(days[col]), start: s, end: e }),
    onOpen: (occ) => openBlockEditor({ occ }),
    onDrop: (occ, res) => applyDrag(occ, res),
    redraw: () => render(root),
  });
}

// ---------------------------------------------------------------- month
function renderMonth(body) {
  const a = cal.anchor;
  const first = new Date(a.getFullYear(), a.getMonth(), 1);
  const gridStart = startOfWeek(first);
  const today = new Date();
  const occs = occurrencesAnchored(gridStart, 42);
  const byDay = new Map();
  for (const o of occs) {
    if (!byDay.has(o.date)) byDay.set(o.date, []);
    byDay.get(o.date).push(o);
  }
  // Reminders show on their next due date.
  const remByDay = new Map();
  for (const r of activeReminders()) {
    const k = reminderDue(r);
    if (!remByDay.has(k)) remByDay.set(k, []);
    remByDay.get(k).push(r);
  }
  // Active goals show on their target date.
  const goalByDay = new Map();
  for (const g of activeGoals()) {
    if (!g.due) continue;
    if (!goalByDay.has(g.due)) goalByDay.set(g.due, []);
    goalByDay.get(g.due).push(g);
  }
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(gridStart, i);
    const k = dateKey(d);
    const items = byDay.get(k) || [];
    const rems = remByDay.get(k) || [];
    const goals = goalByDay.get(k) || [];
    cells.push(`<div class="mc ${d.getMonth() !== a.getMonth() ? 'other' : ''} ${sameDay(d, today) ? 'today' : ''}" data-date="${k}">
      <button class="mc-num" data-goto="${k}" title="Open day">${d.getDate() === 1 ? `${MONTHS_SHORT[d.getMonth()]} 1` : d.getDate()}</button>
      <div class="mc-items">${goals.map((g) => `<button class="chip goal-chip" data-goal-chip="${g.id}" style="--gc:${colorVar(g.color)}" title="Goal target: ${esc(g.title)}">${icon('goal', 11)}<span class="chip-title">${esc(g.title)}</span></button>`).join('')}${rems.map((r) => `<button class="chip reminder" data-rem="${r.id}" title="Reminder: ${esc(r.title)}">${icon('bell', 11)}<span class="chip-title">${esc(r.title)}</span></button>`).join('')}${items.map((o) => `<button class="chip ${o.kind}" data-key="${esc(o.key)}" style="--c:${colorVar(o.color)}" title="${esc(o.title)} · ${esc(fmtRange(o.start, o.end))}">
        <i></i><span class="chip-time">${fmtTime(o.start, { short: true })}</span><span class="chip-title">${esc(o.title)}</span></button>`).join('')}</div>
      <button class="mc-more" data-goto="${k}" hidden></button>
    </div>`);
  }
  body.innerHTML = `
    <div class="month">
      <div class="month-head">${DAY_SHORT.map((d) => `<div>${d}</div>`).join('')}</div>
      <div class="month-grid">${cells.join('')}</div>
    </div>`;
  const byKey = new Map(occs.map((o) => [o.key, o]));
  body.querySelector('.month-grid').addEventListener('click', (e) => {
    const rem = e.target.closest('[data-rem]');
    if (rem) return openReminderEditor(rem.dataset.rem);
    const gc = e.target.closest('[data-goal-chip]');
    if (gc) return openGoalEditor(gc.dataset.goalChip);
    const chip = e.target.closest('.chip');
    if (chip) return openBlockEditor({ occ: byKey.get(chip.dataset.key) });
    const g = e.target.closest('[data-goto]');
    if (g) { goToDay(parseKey(g.dataset.goto)); return render(root); }
    const cell = e.target.closest('.mc');
    if (cell) openBlockEditor({ date: cell.dataset.date, start: 9 * 60, end: 10 * 60 });
  });
  fitMonth(body);
  if (ro) ro.disconnect();
  ro = new ResizeObserver(() => fitMonth(body));
  ro.observe(body);
}

/** Show as many chips as fit in each cell; the rest collapse into "+N more". */
function fitMonth(body) {
  const cells = $$('.mc', body);
  if (!cells.length) return;
  const cellH = cells[0].clientHeight;
  const chipH = 20;
  for (const c of cells) {
    const chips = $$('.chip', c);
    let cap = Math.max(0, Math.floor((cellH - 30) / chipH));
    if (chips.length > cap) cap = Math.max(0, cap - 1); // leave room for the "+N more" line
    chips.forEach((ch, i) => { ch.hidden = i >= cap; });
    const more = $('.mc-more', c);
    const hiddenN = chips.length - Math.min(cap, chips.length);
    more.hidden = hiddenN <= 0;
    more.textContent = `+${hiddenN} more`;
  }
}

// ---------------------------------------------------------------- year
function heatSelect() {
  const ts = state.data.trackers;
  if (!ts.length) return '';
  return `<label class="inline-select">Shade by
    <select data-heat><option value="">Nothing</option>${ts.map((t) => `<option value="${t.id}" ${cal.heatTracker === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`;
}

function renderYear(body) {
  const y = cal.anchor.getFullYear();
  const today = new Date();
  const eventDays = new Set(state.data.events.map((e) => e.date));
  // Heatmap: tracker activity per day, binned into 4 steps of one sequential hue.
  const counts = new Map();
  let maxCount = 0;
  const tr = state.data.trackers.find((t) => t.id === cal.heatTracker);
  if (tr) {
    for (const en of state.data.entries) {
      if (en.trackerId !== tr.id) continue;
      const k = dateKey(new Date(en.t));
      const c = (counts.get(k) || 0) + 1;
      counts.set(k, c);
      maxCount = Math.max(maxCount, c);
    }
  }
  const level = (c) => (c ? Math.min(4, Math.ceil((c / maxCount) * 4)) : 0);
  const months = [];
  for (let m = 0; m < 12; m++) {
    const first = new Date(y, m, 1);
    const start = startOfWeek(first);
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i);
      if (d.getMonth() !== m) { cells.push('<span class="yd empty"></span>'); continue; }
      const k = dateKey(d);
      const c = counts.get(k) || 0;
      cells.push(`<button class="yd ${sameDay(d, today) ? 'today' : ''} ${c ? `heat${level(c)}` : ''}" data-goto="${k}" title="${esc(d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}${tr ? ` · ${c} ${esc(tr.name)}` : ''}">${d.getDate()}${eventDays.has(k) ? '<i class="yd-dot"></i>' : ''}</button>`);
    }
    months.push(`<div class="ym">
      <button class="ym-name" data-month="${m}">${MONTHS[m]}</button>
      <div class="ym-grid">${DAY_LETTER.map((l) => `<span class="yd head">${l}</span>`).join('')}${cells.join('')}</div>
    </div>`);
  }
  body.innerHTML = `
    <div class="year">${months.join('')}</div>
    <div class="year-foot">
      <span class="legend-item"><i class="yd-dot static"></i>One-time block</span>
      ${tr ? `<span class="legend-item heat-legend">Less <i class="heat1"></i><i class="heat2"></i><i class="heat3"></i><i class="heat4"></i> More ${esc(tr.name)}</span>` : ''}
    </div>`;
  body.querySelector('.year').addEventListener('click', (e) => {
    const g = e.target.closest('[data-goto]');
    if (g) { goToDay(parseKey(g.dataset.goto)); return render(root); }
    const mo = e.target.closest('[data-month]');
    if (mo) { cal.anchor = new Date(y, +mo.dataset.month, 1); cal.view = 'month'; render(root); }
  });
}
