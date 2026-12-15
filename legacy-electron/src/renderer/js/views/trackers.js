// Trackers: custom buttons that log timestamps, or stopwatches that time one or more intervals.
import { state, commit, newId, undo } from '../store.js';
import { openModal, toast, popMenu, confirmDialog, swatches } from '../ui.js';
import { readSwatch, openColorPicker } from '../colorpicker.js';
import { barChart, timeOfDayChart } from '../charts.js';
import { imagesHtml, imageFieldHtml, bindImageFields, readImages, imagesBusy, hasImages } from '../images.js';
import {
  esc, icon, dateKey, addDays, startOfDay, fmtTime, fmtDate, fmtDateTime, fmtDuration, fmtElapsed, fmtAgo,
  colorVar, parseLocalDateTime, toLocalDateTimeValue, minutesOf, $, $$, DAY, MIN, pad,
} from '../util.js';

export const trk = { openId: null, range: 30 };
let root = null;
let ro = null;

const tracker = (id) => state.data.trackers.find((t) => t.id === id);
const entriesOf = (id) => state.data.entries.filter((e) => e.trackerId === id).sort((a, b) => a.t - b.t);
/** Phase colors: a single interval uses the tracker's color; several use the palette in fixed order. */
export const phaseColor = (t, i) => (t.phases.length === 1 ? colorVar(t.color) : colorVar(t.phaseColors?.[i] ?? i));
const phaseDur = (e, i) => e.marks[i + 1] - e.marks[i];
const total = (e) => e.marks[e.marks.length - 1] - e.marks[0];

// ------------------------------------------------------------------ actions
export function logTap(id) {
  const t = tracker(id);
  const now = Date.now();
  commit((d) => d.entries.push({ id: newId(), trackerId: id, t: now }), { undo: true });
  toast(`Logged “${t.name}” at ${fmtTime(new Date(now))}`, { action: { label: 'Undo', fn: undo } });
}
export function swAction(id, act) {
  const t = tracker(id);
  const now = Date.now();
  if (act === 'start') {
    commit((d) => { d.trackers.find((x) => x.id === id).running = { marks: [now] }; });
  } else if (act === 'next') {
    commit((d) => { const x = d.trackers.find((y) => y.id === id); if (x.running) x.running.marks.push(now); });
  } else if (act === 'stop') {
    const marks = [...t.running.marks, now];
    commit((d) => {
      const x = d.trackers.find((y) => y.id === id);
      x.running = null;
      d.entries.push({ id: newId(), trackerId: id, t: marks[0], marks });
    });
    const parts = t.phases.map((p, i) => `${t.phases.length > 1 ? `${p} ` : ''}${fmtDuration(marks[i + 1] - marks[i])}`);
    toast(`Saved “${t.name}”: ${parts.join(' · ')}`);
  } else if (act === 'cancel') {
    const prev = t.running;
    commit((d) => { d.trackers.find((y) => y.id === id).running = null; });
    toast('Stopwatch discarded', { action: { label: 'Undo', fn: () => commit((d) => { const x = d.trackers.find((y) => y.id === id); if (x && !x.running) x.running = prev; }) } });
  }
}

/** Handles clicks on tracker cards anywhere (Today page and Trackers page). */
export function handleCardClick(e, onOpen) {
  const card = e.target.closest('[data-tracker]');
  if (!card) return false;
  const id = card.dataset.tracker;
  if (e.target.closest('[data-log]')) { logTap(id); return true; }
  const sw = e.target.closest('[data-sw]');
  if (sw) { swAction(id, sw.dataset.sw); return true; }
  if (e.target.closest('[data-menu]')) {
    popMenu(e.target.closest('[data-menu]'), [
      { label: 'View history & charts', icon: 'trackers', fn: () => onOpen(id) },
      { label: 'Edit tracker', icon: 'edit', fn: () => openTrackerEditor(id) },
      'sep',
      { label: 'Delete tracker', icon: 'trash', danger: true, fn: () => deleteTracker(id) },
    ]);
    return true;
  }
  if (e.target.closest('[data-open]')) { onOpen(id); return true; }
  return false;
}

async function deleteTracker(id) {
  const t = tracker(id);
  const n = state.data.entries.filter((e) => e.trackerId === id).length;
  const ok = await confirmDialog(`Delete “${t.name}”?`, n ? `This also deletes its ${n} logged ${n === 1 ? 'entry' : 'entries'}.` : 'This tracker has no entries yet.');
  if (!ok) return;
  commit((d) => {
    d.trackers = d.trackers.filter((x) => x.id !== id);
    d.entries = d.entries.filter((e) => e.trackerId !== id);
  }, { undo: true });
  if (trk.openId === id) trk.openId = null;
  toast(`Deleted “${t.name}”`, { action: { label: 'Undo', fn: undo } });
}

// ------------------------------------------------------------------ cards
export function cardHtml(t, { compact = false } = {}) {
  const now = Date.now();
  const ents = state.data.entries.filter((e) => e.trackerId === t.id);
  const todayStart = startOfDay(new Date()).getTime();
  const last = ents.reduce((m, e) => (e.t > (m?.t ?? -Infinity) ? e : m), null);
  let stat, control;
  if (t.type === 'tap') {
    const today = ents.filter((e) => e.t >= todayStart).length;
    stat = `<span><b>${today}</b> today</span>${last ? `<span>Last ${fmtTime(new Date(last.t))}${last.t < todayStart ? ` · ${fmtDate(new Date(last.t), { month: 'short', day: 'numeric' })}` : ''} <span class="muted" data-ago="${last.t}">(${fmtAgo(last.t, now)})</span></span>` : '<span class="muted">Nothing logged yet</span>'}`;
    control = `<button class="tbtn" data-log>${icon('plus', 18)}Log</button>`;
  } else if (t.running) {
    const m = t.running.marks;
    const phase = m.length - 1;
    const done = m.slice(1).map((x, i) => `<span class="sw-done"><i style="background:${phaseColor(t, i)}"></i>${esc(t.phases[i])} ${fmtDuration(x - m[i])}</span>`).join('');
    const isLast = phase === t.phases.length - 1;
    stat = `<div class="sw-live"><span class="sw-phase"><i style="background:${phaseColor(t, phase)}"></i>${esc(t.phases[phase])}</span><span class="sw-clock" data-sw-since="${m[m.length - 1]}">${fmtElapsed(now - m[m.length - 1])}</span></div>${done ? `<div class="sw-dones">${done}</div>` : ''}`;
    control = `<div class="tbtn-row">
      <button class="tbtn running" data-sw="${isLast ? 'stop' : 'next'}">${isLast ? `${icon('stop', 16)}Stop` : `${icon('play', 16)}Start ${esc(t.phases[phase + 1])}`}</button>
      <button class="icon-btn" data-sw="cancel" title="Discard this session" aria-label="Discard">${icon('close', 16)}</button></div>`;
  } else {
    stat = last
      ? `<span>Last: ${t.phases.map((p, i) => `${t.phases.length > 1 ? `${esc(p)} ` : ''}<b>${fmtDuration(phaseDur(last, i))}</b>`).join(' · ')}</span><span class="muted">${fmtAgo(last.marks[last.marks.length - 1], now)}</span>`
      : '<span class="muted">No sessions yet</span>';
    control = `<button class="tbtn" data-sw="start">${icon('play', 16)}Start${t.phases.length > 1 ? ` ${esc(t.phases[0])}` : ''}</button>`;
  }
  return `<div class="tcard ${t.running ? 'is-running' : ''} ${compact ? 'compact' : ''}" data-tracker="${t.id}" style="--c:${colorVar(t.color)}">
    <div class="tcard-head">
      ${hasImages(t.images) ? imagesHtml(t.images.slice(0, 1), { cls: 'tcard-img' }) : ''}
      <button class="tcard-name" data-open title="View history & charts">${hasImages(t.images) ? '' : '<span class="tdot"></span>'}${esc(t.name)}</button>
      <span class="tcard-kind" title="${t.type === 'tap' ? 'Tap to log' : 'Stopwatch'}">${icon(t.type === 'tap' ? 'tap' : 'stopwatch', 15)}</span>
      <button class="icon-btn sm" data-menu aria-label="More">${icon('more', 16)}</button>
    </div>
    <div class="tcard-stat">${stat}</div>
    ${control}
  </div>`;
}

/** Live-update running stopwatches and "x min ago" labels without re-rendering. */
export function tickCards(scope) {
  if (!scope) return;
  const now = Date.now();
  scope.querySelectorAll('[data-sw-since]').forEach((el) => { el.textContent = fmtElapsed(now - +el.dataset.swSince); });
  scope.querySelectorAll('[data-ago]').forEach((el) => { el.textContent = `(${fmtAgo(+el.dataset.ago, now)})`; });
}

// ------------------------------------------------------------------ tracker editor
export function openTrackerEditor(id = null) {
  const t = id ? tracker(id) : null;
  const hasEntries = t && state.data.entries.some((e) => e.trackerId === id);
  let type = t?.type || 'tap';
  let phases = t ? [...t.phases] : ['Duration'];
  // Each interval's chart color (palette index or "#rrggbb"); defaults follow the palette order.
  let pcolors = phases.map((_, i) => t?.phaseColors?.[i] ?? i);
  const usedColors = new Set(state.data.trackers.map((x) => x.color));
  const color = t?.color ?? [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !usedColors.has(c)) ?? 0;

  const body = `
    <form class="form" autocomplete="off">
      <label class="field"><span>Name</span><input type="text" name="name" maxlength="60" placeholder="e.g. Went to the bathroom" value="${esc(t?.name || '')}" autofocus></label>
      <div class="field">
        <span>Button type</span>
        <div class="type-cards">
          <button type="button" class="type-card" data-type="tap" ${hasEntries && type !== 'tap' ? 'disabled' : ''}>${icon('tap', 22)}<b>Tap to log</b><small>Each press records the time</small></button>
          <button type="button" class="type-card" data-type="stopwatch" ${hasEntries && type !== 'stopwatch' ? 'disabled' : ''}>${icon('stopwatch', 22)}<b>Stopwatch</b><small>Times one or more intervals</small></button>
        </div>
        ${hasEntries ? '<small class="hint">The type can’t change once entries are logged.</small>' : ''}
      </div>
      <div class="field" data-phases-field>
        <span>Intervals</span>
        <div class="phase-list" data-phases></div>
        <button type="button" class="link" data-add-phase>${icon('plus', 14)}Add interval</button>
        <small class="hint">Two intervals = press Start, press again when the second part begins, then Stop. Charts show each interval.</small>
      </div>
      ${imageFieldHtml('images', t?.images || [], { max: 1, label: 'Picture' })}
      <div class="field"><span>Color</span>${swatches('color', color)}</div>
      <div class="form-error" data-err></div>
    </form>`;

  openModal({
    title: t ? 'Edit tracker' : 'New tracker',
    body,
    width: 480,
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: t ? 'Save' : 'Create', kind: 'primary', onClick: (close, api) => (save(api.el, close) ? undefined : true) }],
    onMount(el) {
      bindImageFields(el);
      const list = $('[data-phases]', el);
      const drawPhases = () => {
        list.innerHTML = phases.map((p, i) => `<div class="phase-row">${phases.length === 1 ? '<i style="background:var(--text-3)"></i>' : `<button type="button" class="phase-dot" data-phase-color="${i}" style="background:${colorVar(pcolors[i])}" title="Change color" aria-label="Change color of interval ${i + 1}"></button>`}
          <input type="text" data-phase="${i}" maxlength="30" value="${esc(p)}" placeholder="Interval ${i + 1}">
          ${phases.length > 1 && !(hasEntries) ? `<button type="button" class="icon-btn sm" data-rm="${i}" aria-label="Remove">${icon('close', 14)}</button>` : ''}</div>`).join('');
        $('[data-add-phase]', el).hidden = phases.length >= 4 || hasEntries;
      };
      const sync = () => {
        $$('[data-type]', el).forEach((b) => b.classList.toggle('on', b.dataset.type === type));
        $('[data-phases-field]', el).hidden = type !== 'stopwatch';
      };
      $$('[data-type]', el).forEach((b) => b.addEventListener('click', () => {
        type = b.dataset.type;
        sync();
      }));
      list.addEventListener('input', (e) => { const i = e.target.dataset.phase; if (i != null) phases[+i] = e.target.value; });
      list.addEventListener('click', (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) { phases.splice(+rm.dataset.rm, 1); pcolors.splice(+rm.dataset.rm, 1); drawPhases(); return; }
        const dot = e.target.closest('[data-phase-color]');
        if (dot) {
          const i = +dot.dataset.phaseColor;
          openColorPicker(dot, pcolors[i], (c) => { pcolors[i] = c; dot.style.background = colorVar(c); });
        }
      });
      $('[data-add-phase]', el).addEventListener('click', () => {
        if (phases.length === 1 && phases[0] === 'Duration') { phases = ['Part 1', 'Part 2']; pcolors = [pcolors[0] ?? 0, 1]; }
        else { phases.push(`Part ${phases.length + 1}`); pcolors.push([0, 1, 2, 3, 4, 5, 6, 7].find((c) => !pcolors.includes(c)) ?? 0); }
        drawPhases();
        const inputs = $$('[data-phase]', el);
        inputs[inputs.length - 1].focus();
        inputs[inputs.length - 1].select();
      });
      drawPhases();
      sync();
    },
  });

  function save(el, close) {
    const name = $('[name=name]', el).value.trim();
    const err = $('[data-err]', el);
    if (!name) { err.textContent = 'Give the tracker a name.'; return false; }
    if (imagesBusy(el)) { err.textContent = 'One moment, the picture is still being added.'; return false; }
    const images = readImages(el, 'images');
    const cleanPhases = type === 'stopwatch' ? phases.map((p, i) => p.trim() || `Interval ${i + 1}`) : ['Duration'];
    const c = readSwatch(el, 'color', 0);
    const cleanColors = cleanPhases.map((_, i) => pcolors[i] ?? i);
    if (t) {
      commit((d) => {
        const x = d.trackers.find((y) => y.id === id);
        Object.assign(x, { name, color: c, images });
        x.phaseColors = cleanColors;
        if (!hasEntries) { x.type = type; x.phases = cleanPhases; x.running = null; }
        else x.phases = x.phases.map((p, i) => cleanPhases[i] || p);
      });
    } else {
      commit((d) => d.trackers.push({ id: newId(), name, type, phases: cleanPhases, phaseColors: cleanColors, color: c, images, running: null, createdAt: Date.now() }));
      toast(`Created “${name}”`);
    }
    close();
    return true;
  }
}

// ------------------------------------------------------------------ entry editor
function openEntryEditor(t, entry = null) {
  const now = Date.now();
  const isSw = t.type === 'stopwatch';
  const marks = entry ? (isSw ? [...entry.marks] : [entry.t]) : isSw ? t.phases.map((_, i) => now - (t.phases.length - i) * 5 * MIN).concat(now) : [now];
  const labels = isSw
    ? marks.map((_, i) => (t.phases.length === 1 ? (i === 0 ? 'Started' : 'Ended') : i < t.phases.length ? `${t.phases[i]} started` : 'Ended'))
    : ['When'];
  const body = `<form class="form">
    ${marks.map((m, i) => `<label class="field"><span>${esc(labels[i])}</span><input type="datetime-local" step="1" data-mark="${i}" value="${toLocalDateTimeValue(m)}" required></label>`).join('')}
    <div class="form-error" data-err></div></form>`;
  openModal({
    title: entry ? 'Edit entry' : `Add “${t.name}” entry`,
    body,
    width: 400,
    actions: [
      ...(entry ? [{ label: 'Delete', kind: 'danger-ghost', icon: 'trash', left: true, onClick: (close) => { close(); deleteEntry(entry.id); return true; } }] : []),
      { label: 'Cancel', kind: 'ghost' },
      { label: entry ? 'Save' : 'Add', kind: 'primary', onClick: (close, api) => (save(api.el, close) ? undefined : true) },
    ],
  });
  function save(el, close) {
    const vals = $$('[data-mark]', el).map((i) => parseLocalDateTime(i.value));
    const err = $('[data-err]', el);
    if (vals.some((v) => v == null || Number.isNaN(v))) { err.textContent = 'Fill in every time.'; return false; }
    for (let i = 1; i < vals.length; i++) if (vals[i] < vals[i - 1]) { err.textContent = `“${labels[i]}” must be after “${labels[i - 1]}”.`; return false; }
    commit((d) => {
      if (entry) {
        const x = d.entries.find((y) => y.id === entry.id);
        x.t = vals[0];
        if (isSw) x.marks = vals;
      } else d.entries.push(isSw ? { id: newId(), trackerId: t.id, t: vals[0], marks: vals } : { id: newId(), trackerId: t.id, t: vals[0] });
    }, { undo: true });
    close();
    return true;
  }
}
function deleteEntry(id) {
  commit((d) => { d.entries = d.entries.filter((e) => e.id !== id); }, { undo: true });
  toast('Entry deleted', { action: { label: 'Undo', fn: undo } });
}

// ------------------------------------------------------------------ page
export function render(container) {
  root = container;
  if (ro) { ro.disconnect(); ro = null; }
  if (trk.openId && tracker(trk.openId)) return renderDetail(container, tracker(trk.openId));
  trk.openId = null;
  const ts = state.data.trackers;
  container.innerHTML = `
    <div class="page trackers-page">
      <header class="toolbar">
        <div class="tb-left"><div><h1>Trackers</h1><p class="sub">Press a button to record when something happens, or time it with a stopwatch.</p></div></div>
        <div class="tb-right"><button class="btn primary" data-new>${icon('plus', 16)}New tracker</button></div>
      </header>
      ${ts.length ? `<div class="tgrid">${ts.map((t) => cardHtml(t)).join('')}</div>`
    : `<div class="card empty-state big">
          <div class="empty-icon">${icon('trackers', 30)}</div>
          <p><strong>Track anything with one press</strong></p>
          <p class="muted">Make a button like “Went to the bathroom” or “Drank water”, or a stopwatch like “Commute” that times its parts.</p>
          <button class="btn primary" data-new>${icon('plus', 16)}Create your first tracker</button>
        </div>`}
    </div>`;
  container.querySelectorAll('[data-new]').forEach((b) => b.addEventListener('click', () => openTrackerEditor()));
  container.querySelector('.page').addEventListener('click', (e) => handleCardClick(e, (id) => { trk.openId = id; render(root); }));
}

export function tick() {
  tickCards(root);
}

export function unmount() {
  if (ro) { ro.disconnect(); ro = null; }
  root = null;
  trk.openId = null; // the sidebar link always lands on the tracker list
}

const RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year']];

function renderDetail(container, t) {
  const ents = entriesOf(t.id);
  const today = startOfDay(new Date());
  const from = addDays(today, -(trk.range - 1));
  const inRange = ents.filter((e) => e.t >= from.getTime());
  const isSw = t.type === 'stopwatch';
  const nDays = trk.range;

  let tiles;
  if (!isSw) {
    const todayN = ents.filter((e) => e.t >= today.getTime()).length;
    const last = ents[ents.length - 1];
    tiles = [
      ['Today', todayN],
      [`Last ${RANGES.find((r) => r[0] === trk.range)[1]}`, inRange.length],
      ['Average per day', (inRange.length / nDays).toFixed(inRange.length / nDays < 10 ? 1 : 0)],
      ['Last logged', last ? `${fmtTime(new Date(last.t))}` : '—', last ? fmtAgo(last.t) : ''],
    ];
  } else {
    const avg = (i) => (inRange.length ? inRange.reduce((a, e) => a + phaseDur(e, i), 0) / inRange.length : 0);
    tiles = [['Sessions', inRange.length]];
    if (t.phases.length > 1) t.phases.forEach((p, i) => tiles.push([`Avg ${p}`, inRange.length ? fmtDuration(avg(i)) : '—']));
    tiles.push(['Avg total', inRange.length ? fmtDuration(inRange.reduce((a, e) => a + total(e), 0) / inRange.length) : '—']);
    if (tiles.length < 4) tiles.push(['Longest', inRange.length ? fmtDuration(Math.max(...inRange.map(total))) : '—']);
  }

  container.innerHTML = `
    <div class="page tdetail" style="--c:${colorVar(t.color)}">
      <header class="toolbar">
        <div class="tb-left">
          <button class="icon-btn" data-back aria-label="Back to trackers" title="Back">${icon('back')}</button>
          ${hasImages(t.images) ? imagesHtml(t.images, { cls: 'tdetail-img', thumb: false }) : ''}
          <div><h1>${hasImages(t.images) ? '' : '<span class="tdot lg"></span>'}${esc(t.name)}</h1>
          <p class="sub">${isSw ? `Stopwatch${t.phases.length > 1 ? ` · ${t.phases.map(esc).join(' → ')}` : ''}` : 'Tap to log'}</p></div>
        </div>
        <div class="tb-right">
          <div class="seg">${RANGES.map(([n, l]) => `<button data-range="${n}" class="${trk.range === n ? 'on' : ''}">${l}</button>`).join('')}</div>
          <button class="btn" data-export>${icon('download', 16)}Export CSV</button>
          <button class="icon-btn" data-dmenu aria-label="More">${icon('more')}</button>
        </div>
      </header>
      <div class="tdetail-top">
        <div class="tdetail-card">${cardHtml(t)}</div>
        <div class="tiles">${tiles.map(([k, v, s]) => `<div class="tile"><div class="tile-k">${esc(k)}</div><div class="tile-v">${esc(v)}</div>${s ? `<div class="tile-s">${esc(s)}</div>` : ''}</div>`).join('')}</div>
      </div>
      <div class="chart-grid">
        <section class="card"><div class="card-head"><h2 data-c1-title>${isSw ? 'Duration per session' : 'Times per day'}</h2></div><div class="chart-box" data-c1></div></section>
        <section class="card"><div class="card-head"><h2>Time of day</h2><span class="muted">${isSw ? 'When each interval ran' : 'When each press happened'}</span></div><div class="chart-box" data-c2></div></section>
      </div>
      <section class="card history">
        <div class="card-head"><h2>History</h2><button class="btn sm" data-add-entry>${icon('plus', 14)}Add entry</button></div>
        ${historyHtml(t, ents)}
      </section>
    </div>`;

  const draw = () => drawCharts(container, t, inRange, from, nDays);
  draw();
  let lastW = $('[data-c1]', container).clientWidth;
  ro = new ResizeObserver(() => {
    const w = $('[data-c1]', container)?.clientWidth;
    if (w && Math.abs(w - lastW) > 4) { lastW = w; draw(); }
  });
  ro.observe($('.chart-grid', container));

  container.querySelector('.page').addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) { trk.openId = null; return render(root); }
    const r = e.target.closest('[data-range]');
    if (r) { trk.range = +r.dataset.range; return render(root); }
    if (e.target.closest('[data-export]')) return exportCsv(t);
    if (e.target.closest('[data-add-entry]')) return openEntryEditor(t);
    const dm = e.target.closest('[data-dmenu]');
    if (dm) {
      return popMenu(dm, [
        { label: 'Edit tracker', icon: 'edit', fn: () => openTrackerEditor(t.id) },
        'sep',
        { label: 'Delete tracker', icon: 'trash', danger: true, fn: () => deleteTracker(t.id) },
      ]);
    }
    const ed = e.target.closest('[data-entry]');
    if (ed) {
      const en = state.data.entries.find((x) => x.id === ed.dataset.entry);
      if (en) openEntryEditor(t, en);
      return;
    }
    handleCardClick(e, () => {});
  });
}

function historyHtml(t, ents) {
  if (!ents.length) return `<div class="empty-state"><p class="muted">No entries yet. Use the button above, or add one by hand.</p></div>`;
  const groups = new Map();
  for (const e of [...ents].reverse()) {
    const k = dateKey(new Date(e.t));
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const keys = [...groups.keys()].slice(0, 60);
  const more = groups.size - keys.length;
  return `<div class="hist">${keys.map((k) => {
    const list = groups.get(k);
    const d = new Date(list[0].t);
    return `<div class="hist-day">
      <div class="hist-date">${esc(fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }))}<span class="muted"> · ${list.length}</span></div>
      <div class="hist-items">${list.map((e) => (t.type === 'tap'
    ? `<button class="hist-item" data-entry="${e.id}" title="Edit">${fmtTime(new Date(e.t))}</button>`
    : `<button class="hist-item wide" data-entry="${e.id}" title="Edit">
          <span>${fmtTime(new Date(e.marks[0]))} – ${fmtTime(new Date(e.marks[e.marks.length - 1]))}</span>
          <span class="hist-phases">${t.phases.map((p, i) => `<span><i style="background:${phaseColor(t, i)}"></i>${t.phases.length > 1 ? `${esc(p)} ` : ''}${fmtDuration(phaseDur(e, i))}</span>`).join('')}</span>
        </button>`)).join('')}</div>
    </div>`;
  }).join('')}${more > 0 ? `<p class="muted small">${more} older ${more === 1 ? 'day' : 'days'} not shown · use Export CSV for everything.</p>` : ''}</div>`;
}

function dayLabel(d, nDays) {
  if (nDays <= 7) return fmtDate(d, { weekday: 'short' });
  if (nDays <= 90) return `${d.getMonth() + 1}/${d.getDate()}`;
  return fmtDate(d, { month: 'short' });
}

function drawCharts(container, t, inRange, from, nDays) {
  const c1 = $('[data-c1]', container), c2 = $('[data-c2]', container);
  const days = Array.from({ length: nDays }, (_, i) => addDays(from, i));
  const idxOf = (ms) => Math.floor((startOfDay(new Date(ms)) - from) / DAY + 0.5); // DST-safe rounding
  if (t.type === 'tap') {
    const counts = new Array(nDays).fill(0);
    for (const e of inRange) { const i = idxOf(e.t); if (i >= 0 && i < nDays) counts[i]++; }
    barChart(c1, {
      bars: days.map((d, i) => ({ label: dayLabel(d, nDays), values: [counts[i]], tip: `<b>${esc(fmtDate(d))}</b><br>${counts[i]} ${counts[i] === 1 ? 'time' : 'times'}` })),
      series: [{ name: t.name, color: colorVar(t.color) }],
      empty: 'Nothing logged in this range yet',
    });
    timeOfDayChart(c2, {
      days: days.map((d) => dayLabel(d, nDays)),
      items: inRange.map((e) => ({ day: idxOf(e.t), start: minutesOf(new Date(e.t)) + new Date(e.t).getSeconds() / 60, color: colorVar(t.color), tip: `<b>${esc(fmtDateTime(e.t))}</b>` })),
      empty: 'Nothing logged in this range yet',
    });
    return;
  }
  const series = t.phases.map((p, i) => ({ name: p, color: phaseColor(t, i) }));
  const tipFor = (e) => `<b>${esc(fmtDateTime(e.marks[0]))}</b>${t.phases.map((p, i) => `<br><i class="sw" style="background:${phaseColor(t, i)}"></i>${esc(p)}: ${fmtDuration(phaseDur(e, i))}`).join('')}${t.phases.length > 1 ? `<br>Total: ${fmtDuration(total(e))}` : ''}`;
  let bars;
  if (inRange.length <= 60) {
    bars = inRange.map((e) => ({ label: `${new Date(e.t).getMonth() + 1}/${new Date(e.t).getDate()}`, values: t.phases.map((_, i) => phaseDur(e, i)), tip: tipFor(e) }));
    $('[data-c1-title]', container).textContent = 'Duration per session';
  } else {
    const sums = days.map(() => t.phases.map(() => 0));
    const n = new Array(nDays).fill(0);
    for (const e of inRange) { const i = idxOf(e.t); if (i < 0 || i >= nDays) continue; n[i]++; t.phases.forEach((_, p) => { sums[i][p] += phaseDur(e, p); }); }
    bars = days.map((d, i) => ({ label: dayLabel(d, nDays), values: sums[i], tip: `<b>${esc(fmtDate(d))}</b> · ${n[i]} ${n[i] === 1 ? 'session' : 'sessions'}${t.phases.map((p, j) => `<br><i class="sw" style="background:${phaseColor(t, j)}"></i>${esc(p)}: ${fmtDuration(sums[i][j])}`).join('')}` }));
    $('[data-c1-title]', container).textContent = 'Total time per day';
  }
  barChart(c1, { bars, series, yKind: 'duration', empty: 'No sessions in this range yet' });

  // Time-of-day spans, split at midnight so each piece sits in its own day column.
  const items = [];
  for (const e of inRange) {
    for (let i = 0; i < t.phases.length; i++) {
      let s = e.marks[i];
      const end = e.marks[i + 1];
      const tip = tipFor(e);
      while (s < end) {
        const dayEnd = addDays(startOfDay(new Date(s)), 1).getTime();
        const pe = Math.min(end, dayEnd);
        const di = idxOf(s);
        if (di >= 0 && di < nDays) {
          items.push({ day: di, start: (s - startOfDay(new Date(s)).getTime()) / MIN, end: pe === dayEnd ? 1440 : (pe - startOfDay(new Date(s)).getTime()) / MIN, color: phaseColor(t, i), tip });
        }
        s = pe;
      }
    }
  }
  timeOfDayChart(c2, { days: days.map((d) => dayLabel(d, nDays)), items, empty: 'No sessions in this range yet' });
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
async function exportCsv(t) {
  const ents = entriesOf(t.id);
  const iso = (ms) => { const d = new Date(ms); return `${dateKey(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  let rows;
  if (t.type === 'tap') rows = [['Timestamp'], ...ents.map((e) => [iso(e.t)])];
  else {
    rows = [['Start', 'End', ...t.phases.map((p) => `${p} (minutes)`), ...(t.phases.length > 1 ? ['Total (minutes)'] : [])],
      ...ents.map((e) => [iso(e.marks[0]), iso(e.marks[e.marks.length - 1]), ...t.phases.map((_, i) => (phaseDur(e, i) / MIN).toFixed(2)), ...(t.phases.length > 1 ? [(total(e) / MIN).toFixed(2)] : [])])];
  }
  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const safe = t.name.replace(/[\\/:*?"<>|]+/g, '').trim() || 'tracker';
  const path = await window.cadence.saveFile(`${safe}.csv`, csv, [{ name: 'CSV', extensions: ['csv'] }]);
  if (path) toast('Exported CSV');
}
