// To-do: a daily list where unfinished items roll over to the next day, plus
// reminders that repeat N days/weeks/months after each time you complete them.
import { state, commit, newId, undo } from '../store.js';
import { openModal, toast, popMenu, confirmDialog } from '../ui.js';
import {
  itemsForDay, addTask, setTaskDone, completeReminder, uncompleteReminder,
  reminderDue, activeReminders, dueLabel, intervalLabel, shortDate, daysBetween, addInterval, UNITS,
} from '../todo.js';
import { esc, icon, dateKey, parseKey, addDays, minToHHMM, hhmmToMin, fmtTime, $, $$ } from '../util.js';
import { imagesHtml, imageFieldHtml, bindImageFields, readImages, imagesBusy, onImagePaste, ingestAll, imgUrl, pickImageFiles } from '../images.js';

export const todo = { day: null };
let root = null;
const todayKey = () => dateKey(new Date());
const viewDay = () => todo.day || todayKey();

// ---------------------------------------------------------------- shared list (also used on Today)
function itemHtml(it, state_, todayK) {
  const r = it.reminder;
  let meta = '';
  if (it.kind === 'reminder') {
    if (state_ === 'done') meta = r.archived ? 'Reminder · done' : `Done · next ${shortDate(reminderDue(r))}`;
    else meta = `${r.repeat ? `Every ${intervalLabel(r)}` : 'One-time reminder'} · ${dueLabel(it.due, todayK)}`;
  } else if (state_ === 'carried') meta = 'Not done · moved to the next day';
  else if (it.carriedFrom) meta = `Carried over from ${shortDate(it.carriedFrom)}`;
  const goal = it.goalId && state.data.goals.find((g) => g.id === it.goalId);
  if (goal) meta = `Goal: ${goal.title}${meta ? ` · ${meta}` : ''}`;
  const overdue = it.kind === 'reminder' && state_ === 'open' && it.due < todayK;
  return `<li class="todo-item ${state_} ${it.kind} ${overdue ? 'overdue' : ''}" data-kind="${it.kind}" data-id="${it.id}" data-state="${state_}" ${it.on ? `data-on="${it.on}"` : ''}>
    <button class="todo-check" data-check aria-label="${state_ === 'done' ? 'Mark not done' : 'Mark done'}" title="${state_ === 'done' ? 'Mark not done' : 'Mark done'}">${icon('check', 14)}</button>
    <div class="todo-main">
      ${it.title || it.kind === 'reminder' ? `<div class="todo-title">${it.kind === 'reminder' ? `<span class="todo-bell">${icon('bell', 13)}</span>` : ''}${esc(it.title)}</div>` : ''}
      ${imagesHtml(it.images, { cls: 'todo-imgs' })}
      ${meta ? `<div class="todo-meta">${esc(meta)}</div>` : ''}
    </div>
    ${state_ === 'carried' ? '' : `<button class="icon-btn sm todo-more" data-item-menu aria-label="More">${icon('more', 16)}</button>`}
  </li>`;
}

/** The list for day k: quick add, open items, completed items (and, for past days, what rolled over). */
export function todoListHtml(k, { compact = false } = {}) {
  const todayK = todayKey();
  const { open, done, carried } = itemsForDay(k, todayK);
  const past = k < todayK;
  const label = k === todayK ? 'today' : shortDate(k);
  return `
    ${past ? '' : `<form class="todo-add" data-todo-add="${k}" data-pending-key="${compact ? 'c' : 'p'}:${k}">
      <span class="todo-add-icon">${icon('plus', 16)}</span>
      <input type="text" maxlength="120" data-keep="todo-add-${compact ? 'c' : 'p'}" placeholder="Add a to-do for ${esc(label)}…" aria-label="New to-do">
      <button class="icon-btn sm todo-add-img" type="button" data-add-pic title="Add a picture (or paste one into the box)" aria-label="Add a picture">${icon('image', 16)}</button>
      <button class="btn sm" type="submit">Add</button>
      <div class="todo-pending" data-pending>${pendingHtml(`${compact ? 'c' : 'p'}:${k}`)}</div>
    </form>`}
    ${open.length ? `<ul class="todo-list">${open.map((it) => itemHtml(it, 'open', todayK)).join('')}</ul>`
    : `<p class="todo-empty muted">${past ? 'Nothing was left open on this day.' : done.length ? 'All done. Nice work.' : `Nothing to do ${k === todayK ? 'today' : 'yet'}.`}</p>`}
    ${done.length ? `<div class="todo-sub">Completed · ${done.length}</div><ul class="todo-list">${done.map((it) => itemHtml(it, 'done', todayK)).join('')}</ul>` : ''}
    ${carried.length ? `<div class="todo-sub">Moved to the next day · ${carried.length}</div><ul class="todo-list">${carried.map((it) => itemHtml(it, 'carried', todayK)).join('')}</ul>` : ''}`;
}

// Pictures pasted into a quick-add box wait here until the to-do is added (survives re-renders).
const pending = new Map(); // pending key -> { list: [{id,w,h}], busy: n }
function pendingHtml(key) {
  const p = pending.get(key);
  if (!p) return '';
  return p.list.map((im, i) => `<span class="img-chip"><span class="img-thumb"><img class="cimg" src="${imgUrl(im, true)}" alt=""></span>
    <button type="button" class="img-rm" data-pending-rm="${i}" aria-label="Remove picture" title="Remove picture">${icon('close', 12)}</button></span>`).join('')
    + (p.busy ? '<span class="img-chip busy"><span class="spinner"></span></span>' : '');
}

/** Wire up quick-add forms inside `scope`: type a to-do, and paste or drop pictures into the box. */
export function bindTodoAdd(scope) {
  $$('[data-todo-add]', scope).forEach((f) => {
    const key = f.dataset.pendingKey;
    const redraw = () => {
      const live = document.querySelector(`[data-pending-key="${key}"]`) || f;
      $('[data-pending]', live).innerHTML = pendingHtml(key);
      live.classList.toggle('has-pending', !!pending.get(key));
    };
    f.classList.toggle('has-pending', !!pending.get(key));
    const addFiles = async (files) => {
      const p = pending.get(key) || { list: [], busy: 0 };
      pending.set(key, p);
      p.busy += files.length;
      redraw();
      const got = await ingestAll(files);
      p.busy -= files.length;
      p.list.push(...got);
      if (!p.list.length && !p.busy) pending.delete(key);
      redraw();
      document.querySelector(`[data-pending-key="${key}"] input[type=text]`)?.focus();
    };
    onImagePaste(f, (files) => addFiles(files));
    $('[data-add-pic]', f).addEventListener('click', async () => { const files = await pickImageFiles(); if (files.length) addFiles(files); });
    f.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-pending-rm]');
      if (!rm) return;
      const p = pending.get(key);
      p.list.splice(+rm.dataset.pendingRm, 1);
      if (!p.list.length && !p.busy) pending.delete(key);
      redraw();
    });
    f.addEventListener('submit', () => {
      const input = $('input[type=text]', f);
      const title = input.value.trim();
      const p = pending.get(key);
      if (p?.busy) return; // still saving a picture
      const images = p ? p.list : [];
      if (!title && !images.length) return;
      input.value = '';
      pending.delete(key);
      commit((d) => addTask(d, title, f.dataset.todoAdd, images));
      // Keep typing: the list re-rendered, so focus the fresh input.
      document.querySelector(`[data-todo-add="${f.dataset.todoAdd}"] input[type=text]`)?.focus();
    });
  });
}

/** Handles checkbox and menu clicks on to-do items. Returns true if handled. */
export function handleTodoClick(e) {
  const li = e.target.closest('.todo-item');
  if (!li) return false;
  const { kind, id, state: st } = li.dataset;
  const todayK = todayKey();
  if (e.target.closest('[data-check]')) {
    if (kind === 'task') commit((d) => setTaskDone(d, id, st !== 'done'));
    else if (st === 'done') commit((d) => uncompleteReminder(d, id, li.dataset.on));
    else {
      const r = state.data.reminders.find((x) => x.id === id);
      commit((d) => completeReminder(d, id, todayK), { undo: true });
      toast(r.repeat ? `Done · next reminder ${shortDate(reminderDue(state.data.reminders.find((x) => x.id === id)))}` : `Done: ${r.title}`, { action: { label: 'Undo', fn: undo } });
    }
    return true;
  }
  const mb = e.target.closest('[data-item-menu]');
  if (mb) {
    if (kind === 'reminder') {
      popMenu(mb, [
        { label: 'Edit reminder', icon: 'edit', fn: () => openReminderEditor(id) },
        'sep',
        { label: 'Delete reminder', icon: 'trash', danger: true, fn: () => deleteReminder(id) },
      ]);
    } else {
      const t = state.data.tasks.find((x) => x.id === id);
      const items = [{ label: 'Edit', icon: 'edit', fn: () => openTaskEditor(id) }];
      if (!t.done) {
        const tomorrow = dateKey(addDays(parseKey(t.date > todayK ? t.date : todayK), 1));
        items.push({ label: `Move to ${shortDate(tomorrow)}`, icon: 'right', fn: () => commit((d) => { d.tasks.find((x) => x.id === id).date = tomorrow; }) });
      }
      items.push('sep', { label: 'Delete', icon: 'trash', danger: true, fn: () => {
        commit((d) => { d.tasks = d.tasks.filter((x) => x.id !== id); }, { undo: true });
        toast('To-do deleted', { action: { label: 'Undo', fn: undo } });
      } });
      popMenu(mb, items);
    }
    return true;
  }
  return false;
}

function openTaskEditor(id) {
  const t = state.data.tasks.find((x) => x.id === id);
  if (!t) return;
  openModal({
    title: 'Edit to-do',
    width: 420,
    body: `<form class="form">
      <label class="field"><span>To-do</span><input type="text" name="title" maxlength="120" value="${esc(t.title)}" autofocus></label>
      ${imageFieldHtml('images', t.images || [])}
      ${t.done ? '' : `<label class="field"><span>Day</span><input type="date" name="date" value="${t.date < todayKey() ? todayKey() : t.date}" min="${todayKey()}"></label>
      <div class="hint">If it isn’t done that day, it moves to the next day automatically.</div>`}
      <div class="form-error" data-err></div></form>`,
    onMount: (el) => bindImageFields(el),
    actions: [
      { label: 'Delete', kind: 'danger-ghost', icon: 'trash', left: true, onClick: (close) => {
        close();
        commit((d) => { d.tasks = d.tasks.filter((x) => x.id !== id); }, { undo: true });
        toast('To-do deleted', { action: { label: 'Undo', fn: undo } });
        return true;
      } },
      { label: 'Cancel', kind: 'ghost' },
      { label: 'Save', kind: 'primary', onClick: (close, api) => {
        const title = $('[name=title]', api.el).value.trim();
        const dateIn = $('[name=date]', api.el);
        if (imagesBusy(api.el)) { $('[data-err]', api.el).textContent = 'One moment, the picture is still being added.'; return true; }
        const images = readImages(api.el, 'images');
        if (!title && !images.length) { $('[data-err]', api.el).textContent = 'The to-do needs a name or a picture.'; return true; }
        if (dateIn && !dateIn.value) { $('[data-err]', api.el).textContent = 'Pick a day.'; return true; }
        commit((d) => {
          const x = d.tasks.find((y) => y.id === id);
          x.title = title;
          if (images.length) x.images = images; else delete x.images;
          // Moving an overdue item only changes its day if the user picked a new one.
          if (dateIn && !(x.date < todayKey() && dateIn.value === todayKey())) x.date = dateIn.value;
        });
        close();
        return true;
      } },
    ],
  });
}

async function deleteReminder(id) {
  const r = state.data.reminders.find((x) => x.id === id);
  if (!(await confirmDialog(`Delete “${r.title}”?`, 'The reminder and its history will be removed.'))) return;
  commit((d) => { d.reminders = d.reminders.filter((x) => x.id !== id); }, { undo: true });
  toast('Reminder deleted', { action: { label: 'Undo', fn: undo } });
}

// ---------------------------------------------------------------- reminder editor
const QUICK = [[1, 'weeks', '1 week'], [2, 'weeks', '2 weeks'], [30, 'days', '30 days'], [90, 'days', '90 days'], [6, 'months', '6 months'], [12, 'months', '1 year']];

export function openReminderEditor(id = null) {
  const r = id ? state.data.reminders.find((x) => x.id === id) : null;
  const todayK = todayKey();
  const v = { every: r?.every ?? 90, unit: r?.unit ?? 'days', repeat: r?.repeat ?? true, from: r?.from ?? todayK, time: r?.time ?? 9 * 60 };
  const history = (r?.history || []).slice().reverse();
  const body = `<form class="form">
    <label class="field"><span>Remind me to</span><input type="text" name="title" maxlength="100" placeholder="e.g. Replace toothbrush head" value="${esc(r?.title || '')}" autofocus></label>
    <div class="field">
      <span>Every</span>
      <div class="every-row">
        <input type="number" name="every" min="1" max="3650" step="1" value="${v.every}" aria-label="How many">
        <select name="unit" aria-label="Unit">${UNITS.map((u) => `<option value="${u}" ${u === v.unit ? 'selected' : ''}>${u}</option>`).join('')}</select>
      </div>
      <div class="quick-chips">${QUICK.map(([n, u, l]) => `<button type="button" class="chip-btn" data-quick="${n}|${u}">${l}</button>`).join('')}</div>
    </div>
    <div class="field">
      <span>Repeat</span>
      <div class="seg" data-repeat-seg>
        <button type="button" data-rep="1">After each time I do it</button>
        <button type="button" data-rep="0">Just once</button>
      </div>
    </div>
    <div class="field-row">
      <label class="field"><span data-from-label>Last done</span><input type="date" name="from" value="${v.from}" max="${todayK}"></label>
      <label class="field"><span>Notify at</span><input type="time" name="time" value="${minToHHMM(v.time)}"></label>
    </div>
    <div class="reminder-preview" data-preview></div>
    ${imageFieldHtml('images', r?.images || [])}
    ${history.length ? `<div class="field"><span>History</span><div class="rem-history">${history.slice(0, 12).map((h) => `<span>${esc(shortDate(h.on))}</span>`).join('')}</div></div>` : ''}
    <div class="form-error" data-err></div>
  </form>`;

  openModal({
    title: r ? 'Edit reminder' : 'New reminder',
    width: 470,
    body,
    actions: [
      ...(r ? [{ label: 'Delete', kind: 'danger-ghost', icon: 'trash', left: true, onClick: (close) => { close(); deleteReminder(r.id); return true; } }] : []),
      { label: 'Cancel', kind: 'ghost' },
      { label: r ? 'Save' : 'Create', kind: 'primary', onClick: (close, api) => (save(api.el, close) ? undefined : true) },
    ],
    onMount(el) {
      bindImageFields(el);
      const sync = () => {
        $$('[data-rep]', el).forEach((b) => b.classList.toggle('on', (b.dataset.rep === '1') === v.repeat));
        $('[data-from-label]', el).textContent = v.repeat ? 'Last done' : 'Counting from';
        const n = parseInt($('[name=every]', el).value, 10);
        const unit = $('[name=unit]', el).value;
        const from = $('[name=from]', el).value;
        $$('[data-quick]', el).forEach((b) => b.classList.toggle('on', b.dataset.quick === `${n}|${unit}`));
        const pv = $('[data-preview]', el);
        if (!(n >= 1) || !from) { pv.textContent = ''; return; }
        const due = dateKey(addInterval(parseKey(from), n, unit));
        const d = daysBetween(todayK, due);
        pv.innerHTML = `${icon('bell', 14)}<span>${v.repeat ? 'Next' : 'Reminder'}: <b>${esc(shortDate(due))}</b> at ${fmtTime(hhmmToMin($('[name=time]', el).value) ?? v.time)} · ${d > 0 ? `in ${d} ${d === 1 ? 'day' : 'days'}` : d === 0 ? 'today' : `${-d} days ago (due now)`}${v.repeat ? ` · then every ${n === 1 ? unit.slice(0, -1) : `${n} ${unit}`} after you mark it done` : ''}</span>`;
      };
      $$('[data-quick]', el).forEach((b) => b.addEventListener('click', () => {
        const [n, u] = b.dataset.quick.split('|');
        $('[name=every]', el).value = n;
        $('[name=unit]', el).value = u;
        sync();
      }));
      $$('[data-rep]', el).forEach((b) => b.addEventListener('click', () => { v.repeat = b.dataset.rep === '1'; sync(); }));
      el.addEventListener('input', sync);
      el.addEventListener('change', sync);
      sync();
    },
  });

  function save(el, close) {
    const err = $('[data-err]', el);
    const title = $('[name=title]', el).value.trim();
    const every = parseInt($('[name=every]', el).value, 10);
    const unit = $('[name=unit]', el).value;
    const from = $('[name=from]', el).value;
    const time = hhmmToMin($('[name=time]', el).value);
    if (!title) { err.textContent = 'What should Cadence remind you to do?'; return false; }
    if (!(every >= 1 && every <= 3650)) { err.textContent = 'Enter how often, from 1 up to 3650.'; return false; }
    if (!from) { err.textContent = 'Pick the date to count from.'; return false; }
    if (time == null) { err.textContent = 'Pick a notification time.'; return false; }
    if (imagesBusy(el)) { err.textContent = 'One moment, the picture is still being added.'; return false; }
    const fields = { title, every, unit, from, time, repeat: v.repeat, images: readImages(el, 'images') };
    const due = dateKey(addInterval(parseKey(from), every, unit));
    // A reminder that's already due when saved shows on today's list; no need to pop an alarm for it.
    const notified = due <= todayK ? due : null;
    if (r) commit((d) => { Object.assign(d.reminders.find((x) => x.id === r.id), fields, { notified, archived: false }); });
    else {
      commit((d) => d.reminders.push({ id: newId(), ...fields, notified, archived: false, history: [], createdAt: Date.now() }));
      toast(`Reminder set for ${shortDate(due)}`);
    }
    close();
    return true;
  }
}

// ---------------------------------------------------------------- page
function remindersHtml() {
  const todayK = todayKey();
  const rs = activeReminders().map((r) => ({ r, due: reminderDue(r) })).sort((a, b) => a.due.localeCompare(b.due));
  if (!rs.length) {
    return `<div class="empty-state"><div class="empty-icon">${icon('bell', 24)}</div>
      <p class="muted">Reminders repeat after each time you do something, like “Replace toothbrush head” every 90 days.</p></div>`;
  }
  return `<ul class="rem-list">${rs.map(({ r, due }) => {
    const start = r.from;
    const total = Math.max(1, daysBetween(start, due));
    const pct = Math.max(0, Math.min(100, (daysBetween(start, todayK) / total) * 100));
    const n = daysBetween(todayK, due);
    return `<li class="rem ${n < 0 ? 'overdue' : n === 0 ? 'due' : ''}" data-rem="${r.id}">
      <div class="rem-top">
        <button class="rem-title" data-rem-edit title="Edit reminder">${esc(r.title)}</button>
        <button class="btn sm" data-rem-done title="Mark done today${r.repeat ? ' and start counting again' : ''}">${icon('check', 14)}Done</button>
      </div>
      ${imagesHtml(r.images, { cls: 'todo-imgs' })}
      <div class="rem-meta">${r.repeat ? `Every ${esc(intervalLabel(r))}` : 'Once'} · ${esc(dueLabel(due, todayK))} · ${esc(shortDate(due))}</div>
      <div class="rem-bar"><div style="width:${pct}%"></div></div>
    </li>`;
  }).join('')}</ul>`;
}

export function render(container) {
  root = container;
  const k = viewDay();
  const todayK = todayKey();
  const d = parseKey(k);
  const title = k === todayK ? 'Today' : k === dateKey(addDays(new Date(), 1)) ? 'Tomorrow' : k === dateKey(addDays(new Date(), -1)) ? 'Yesterday' : '';
  container.innerHTML = `
    <div class="page todo-page">
      <header class="toolbar">
        <div class="tb-left"><div><h1>To-do</h1><p class="sub">Anything you don’t finish moves to the next day.</p></div></div>
        <div class="tb-right">
          <button class="btn primary" data-new-rem>${icon('bell', 16)}New reminder</button>
        </div>
      </header>
      <div class="todo-layout">
        <section class="card todo-card">
          <div class="card-head">
            <div class="day-nav">
              <button class="icon-btn" data-day="-1" aria-label="Previous day" title="Previous day">${icon('left')}</button>
              <h2>${title ? `${title} · ` : ''}${esc(d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}</h2>
              <button class="icon-btn" data-day="1" aria-label="Next day" title="Next day">${icon('right')}</button>
            </div>
            ${k !== todayK ? '<button class="btn sm" data-day="today">Today</button>' : ''}
          </div>
          ${todoListHtml(k)}
        </section>
        <section class="card">
          <div class="card-head"><h2>Reminders</h2><span class="muted">${activeReminders().length || ''}</span></div>
          ${remindersHtml()}
        </section>
      </div>
    </div>`;
  bindTodoAdd(container);
  $('.page', container).addEventListener('click', (e) => {
    if (handleTodoClick(e)) return;
    if (e.target.closest('[data-new-rem]')) return openReminderEditor();
    const dn = e.target.closest('[data-day]');
    if (dn) {
      todo.day = dn.dataset.day === 'today' ? null : dateKey(addDays(parseKey(viewDay()), +dn.dataset.day));
      if (todo.day === todayKey()) todo.day = null;
      return render(root);
    }
    const rem = e.target.closest('[data-rem]');
    if (rem) {
      const id = rem.dataset.rem;
      if (e.target.closest('[data-rem-edit]')) return openReminderEditor(id);
      if (e.target.closest('[data-rem-done]')) {
        commit((dd) => completeReminder(dd, id, todayKey()), { undo: true });
        const r = state.data.reminders.find((x) => x.id === id);
        toast(r.archived ? `Done: ${r.title}` : `Done · next reminder ${shortDate(reminderDue(r))}`, { action: { label: 'Undo', fn: undo } });
      }
    }
  });
}

export function unmount() {
  root = null;
  todo.day = null;
}
