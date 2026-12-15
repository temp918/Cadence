// Create / edit dialog for schedule blocks (one-time events and weekly routines).
import { state, commit, newId, undo } from './store.js';
import { openModal, chooseScope, swatches, toast } from './ui.js';
import { readSwatch } from './colorpicker.js';
import { imageFieldHtml, bindImageFields, readImages, imagesBusy } from './images.js';
import { editRoutine, deleteRoutine, getRoutine, getEvent, blockLength, crossesMidnight } from './schedule.js';
import { esc, dateKey, parseKey, minToHHMM, hhmmToMin, fmtDuration, MIN, DAY_LETTER, DAY_NAMES, $, $$, fmtDate } from './util.js';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** New blocks get the first palette color not already used by the routine, so blocks are easy to tell apart. */
function nextColor() {
  const today = dateKey(new Date());
  const used = new Set(state.data.routines.filter((r) => !r.until || r.until >= today).map((r) => r.color));
  const free = [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !used.has(c));
  return free ?? state.data.routines.length % 8;
}
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * opts:
 *  { date, start, end }            -> new block
 *  { occ }                         -> edit an occurrence shown on the calendar
 *  { routineId }                   -> edit a routine as a whole (weekly routine page)
 *  { newRoutine: true, days, start, end } -> new routine from the weekly template
 */
export function openBlockEditor(opts = {}) {
  const occ = opts.occ || null;
  const routine = occ?.kind === 'routine' ? getRoutine(occ.id) : opts.routineId ? getRoutine(opts.routineId) : null;
  const event = occ?.kind === 'event' ? getEvent(occ.id) : null;
  const isNew = !routine && !event;
  const wholeRoutine = !!opts.routineId; // editing from the weekly routine page

  const date = occ ? occ.date : opts.date || dateKey(new Date());
  const v = {
    title: occ?.title ?? routine?.title ?? '',
    start: occ?.startMin ?? routine?.start ?? opts.start ?? 9 * 60,
    end: occ?.endMin ?? routine?.end ?? opts.end ?? (opts.start ?? 9 * 60) + 60,
    color: occ?.color ?? routine?.color ?? event?.color ?? nextColor(),
    notes: occ?.notes ?? routine?.notes ?? '',
    images: occ?.images ?? routine?.images ?? event?.images ?? [],
    alarmStart: occ?.alarmStart ?? !!routine?.alarmStart,
    alarmEnd: occ?.alarmEnd ?? !!routine?.alarmEnd,
    days: routine ? [...routine.days] : opts.days ? [...opts.days] : [parseKey(date).getDay()],
  };
  let repeat = routine || opts.newRoutine ? (sameSet(v.days, ALL_DAYS) ? 'daily' : 'custom') : opts.repeat || 'once';
  if (repeat === 'daily') v.days = [...ALL_DAYS];

  const titleText = isNew ? (opts.newRoutine ? 'New routine block' : 'New block') : routine ? (wholeRoutine ? 'Edit routine block' : 'Edit block') : 'Edit block';
  const showOnce = !routine && !opts.newRoutine; // a routine can't be turned into a one-off

  const body = `
    <form class="form" autocomplete="off">
      <label class="field">
        <span>Title</span>
        <input type="text" name="title" maxlength="80" placeholder="e.g. Sleep, Work, Gym" value="${esc(v.title)}" autofocus>
      </label>
      <div class="field">
        <span>Repeat</span>
        <div class="seg" data-repeat>
          ${showOnce ? `<button type="button" data-r="once">Once</button>` : ''}
          <button type="button" data-r="daily">Every day</button>
          <button type="button" data-r="custom">Specific days</button>
        </div>
      </div>
      <div class="field" data-days-row>
        <span>On</span>
        <div class="day-toggles">${ALL_DAYS.map((d) => `<button type="button" class="day-toggle" data-day="${d}" title="${DAY_NAMES[d]}" aria-label="${DAY_NAMES[d]}">${DAY_LETTER[d]}</button>`).join('')}</div>
        <div class="quick-days"><button type="button" class="link" data-q="wk">Weekdays</button><button type="button" class="link" data-q="we">Weekends</button></div>
      </div>
      <label class="field" data-date-row>
        <span>Date</span>
        <input type="date" name="date" value="${date}" required>
      </label>
      <div class="field-row">
        <label class="field"><span>Start</span><input type="time" name="start" value="${minToHHMM(v.start)}" required></label>
        <label class="field"><span>End</span><input type="time" name="end" value="${minToHHMM(v.end)}" required></label>
      </div>
      <div class="hint" data-len></div>
      <div class="field"><span>Color</span>${swatches('color', v.color)}</div>
      <div class="field">
        <span>Alarm</span>
        <div class="checks">
          <label class="check"><input type="checkbox" name="alarmStart" ${v.alarmStart ? 'checked' : ''}><span>Ring when it starts</span></label>
          <label class="check"><input type="checkbox" name="alarmEnd" ${v.alarmEnd ? 'checked' : ''}><span>Ring when it ends</span></label>
        </div>
      </div>
      <label class="field"><span>Notes</span><textarea name="notes" rows="2" placeholder="Optional · paste a picture here too">${esc(v.notes)}</textarea></label>
      ${imageFieldHtml('images', v.images)}
      ${occ && routine && !wholeRoutine ? `<div class="hint">Part of a weekly routine · ${esc(fmtDate(parseKey(date), { weekday: 'long', month: 'long', day: 'numeric' }))}${occ.modified ? ' · changed for this day' : ''}</div>` : ''}
      <div class="form-error" data-err></div>
    </form>`;

  const actions = [];
  if (!isNew) actions.push({ label: 'Delete', kind: 'danger-ghost', left: true, icon: 'trash', onClick: (close) => { close(); doDelete(); return true; } });
  actions.push({ label: 'Cancel', kind: 'ghost' });
  actions.push({ label: isNew ? 'Create' : 'Save', kind: 'primary', onClick: (close, api) => (save(api.el, close) ? undefined : true) });

  const m = openModal({ title: titleText, body, actions, width: 480, onMount: mount });

  function mount(el) {
    bindImageFields(el);
    const segBtns = $$('[data-r]', el);
    const daysRow = $('[data-days-row]', el);
    const dateRow = $('[data-date-row]', el);
    const sync = () => {
      segBtns.forEach((b) => b.classList.toggle('on', b.dataset.r === repeat));
      daysRow.hidden = repeat !== 'custom';
      dateRow.hidden = repeat !== 'once';
      $$('[data-day]', el).forEach((b) => b.classList.toggle('on', v.days.includes(+b.dataset.day)));
    };
    segBtns.forEach((b) => b.addEventListener('click', () => {
      repeat = b.dataset.r;
      if (repeat === 'daily') v.days = [...ALL_DAYS];
      if (repeat === 'custom' && sameSet(v.days, ALL_DAYS)) v.days = [parseKey($('[name=date]', el).value || date).getDay()];
      sync();
    }));
    $$('[data-day]', el).forEach((b) => b.addEventListener('click', () => {
      const d = +b.dataset.day;
      v.days = v.days.includes(d) ? v.days.filter((x) => x !== d) : [...v.days, d].sort();
      sync();
    }));
    $$('[data-q]', el).forEach((b) => b.addEventListener('click', () => {
      v.days = b.dataset.q === 'wk' ? [1, 2, 3, 4, 5] : [0, 6];
      sync();
    }));
    const lenEl = $('[data-len]', el);
    const updLen = () => {
      const s = hhmmToMin($('[name=start]', el).value), e = hhmmToMin($('[name=end]', el).value);
      if (s == null || e == null) { lenEl.textContent = ''; return; }
      if (s === e) { lenEl.textContent = 'Start and end are the same time'; return; }
      lenEl.textContent = `${fmtDuration(blockLength(s, e) * MIN, { seconds: false })}${crossesMidnight(s, e) ? ' · ends the next day' : ''}`;
    };
    $('[name=start]', el).addEventListener('input', updLen);
    $('[name=end]', el).addEventListener('input', updLen);
    updLen();
    sync();
  }

  function read(el) {
    const f = (n) => $(`[name=${n}]`, el);
    return {
      title: f('title').value.trim(),
      date: f('date').value,
      start: hhmmToMin(f('start').value),
      end: hhmmToMin(f('end').value),
      color: readSwatch(el, 'color', 0),
      notes: f('notes').value.trim(),
      images: readImages(el, 'images'),
      alarmStart: f('alarmStart').checked,
      alarmEnd: f('alarmEnd').checked,
    };
  }

  function fail(el, msg) {
    $('[data-err]', el).textContent = msg;
    return false;
  }

  function save(el, close) {
    if (imagesBusy(el)) return fail(el, 'One moment, the picture is still being added.');
    const n = read(el);
    if (!n.title) return fail(el, 'Give this block a title.');
    if (n.start == null || n.end == null) return fail(el, 'Enter a start and end time.');
    if (n.start === n.end) return fail(el, 'End time must be different from the start time.');
    if (repeat === 'once' && !n.date) return fail(el, 'Pick a date.');
    if (repeat !== 'once' && !v.days.length) return fail(el, 'Pick at least one day.');
    const days = repeat === 'daily' ? [...ALL_DAYS] : [...v.days].sort();
    const fields = { title: n.title, start: n.start, end: n.end, color: n.color, notes: n.notes, images: n.images, alarmStart: n.alarmStart, alarmEnd: n.alarmEnd };

    if (isNew) {
      commit((d) => {
        if (repeat === 'once') d.events.push({ id: newId(), date: n.date, ...fields });
        else d.routines.push({ id: newId(), days, since: null, until: null, ...fields });
      });
      close();
      toast(repeat === 'once' ? `Added “${n.title}”` : `Added “${n.title}” to your weekly routine`);
      return true;
    }

    if (event) {
      commit((d) => {
        const e = d.events.find((x) => x.id === event.id);
        if (!e) return;
        if (repeat === 'once') Object.assign(e, fields, { date: n.date });
        else {
          d.events = d.events.filter((x) => x.id !== event.id);
          d.routines.push({ id: newId(), days, since: null, until: null, ...fields });
        }
      }, { undo: true });
      close();
      if (repeat !== 'once') toast(`“${n.title}” now repeats weekly`, { action: { label: 'Undo', fn: undo } });
      return true;
    }

    // Routine
    const daysChanged = !sameSet(days, routine.days);
    const changes = {};
    const base = wholeRoutine ? routine : occ;
    const baseVal = (k) => (k === 'start' ? (wholeRoutine ? routine.start : occ.startMin) : k === 'end' ? (wholeRoutine ? routine.end : occ.endMin) : base[k]);
    for (const k of Object.keys(fields)) {
      const norm = (val) => (k.startsWith('alarm') ? !!val : k === 'notes' ? val || '' : k === 'images' ? JSON.stringify((val || []).map((x) => x.id)) : val);
      const a = norm(fields[k]);
      const b = norm(baseVal(k));
      if (a !== b) changes[k] = fields[k];
    }
    if (daysChanged) changes.days = days;
    if (!Object.keys(changes).length) { close(); return true; }

    if (wholeRoutine) {
      commit((d) => editRoutine(d, routine.id, null, changes, 'all'), { undo: true });
      close();
      return true;
    }
    close();
    chooseScope('Edit', !daysChanged).then((scope) => {
      if (!scope) return;
      commit((d) => editRoutine(d, routine.id, occ.date, changes, scope), { undo: true });
      toast('Schedule updated', { action: { label: 'Undo', fn: undo } });
    });
    return true;
  }

  async function doDelete() {
    if (event) {
      commit((d) => { d.events = d.events.filter((x) => x.id !== event.id); }, { undo: true });
      toast(`Deleted “${event.title}”`, { action: { label: 'Undo', fn: undo } });
      return;
    }
    if (wholeRoutine) {
      commit((d) => deleteRoutine(d, routine.id, null, 'all'), { undo: true });
      toast(`Deleted “${routine.title}” from your routine`, { action: { label: 'Undo', fn: undo } });
      return;
    }
    const scope = await chooseScope('Delete', true);
    if (!scope) return;
    commit((d) => deleteRoutine(d, routine.id, occ.date, scope), { undo: true });
    toast(scope === 'one' ? 'Removed for this day' : 'Deleted', { action: { label: 'Undo', fn: undo } });
  }

  return m;
}

/** Move/resize from a drag on the calendar. newStart/newEnd in minutes; newDate for events. */
export async function applyDrag(occ, { startMin, endMin, date }) {
  if (occ.kind === 'event') {
    commit((d) => {
      const e = d.events.find((x) => x.id === occ.id);
      if (e) Object.assign(e, { start: startMin, end: endMin, date: date || e.date });
    }, { undo: true });
    toast(`Moved “${occ.title}”`, { action: { label: 'Undo', fn: undo } });
    return true;
  }
  const scope = await chooseScope('Change', true);
  if (!scope) return false;
  commit((d) => editRoutine(d, occ.id, occ.date, { start: startMin, end: endMin }, scope), { undo: true });
  toast('Schedule updated', { action: { label: 'Undo', fn: undo } });
  return true;
}

export { state };
