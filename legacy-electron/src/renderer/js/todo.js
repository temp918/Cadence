// To-do logic: daily tasks that roll over until done, and reminders that repeat
// a set interval after each time you actually complete them.
import { state, newId } from './store.js';
import { dateKey, parseKey, addDays, addMonths, fmtDate, DAY } from './util.js';

export const UNITS = ['days', 'weeks', 'months'];

export function addInterval(date, n, unit) {
  if (unit === 'weeks') return addDays(date, n * 7);
  if (unit === 'months') return addMonths(date, n);
  return addDays(date, n);
}

/** Whole days from a to b (date keys). */
export function daysBetween(aKey, bKey) {
  return Math.round((parseKey(bKey) - parseKey(aKey)) / DAY);
}

export function intervalLabel(r) {
  // "week", "3 days", "6 months"
  return r.every === 1 ? r.unit.slice(0, -1) : `${r.every} ${r.unit}`;
}

export const reminderDue = (r) => dateKey(addInterval(parseKey(r.from), r.every, r.unit));
export const activeReminders = () => state.data.reminders.filter((r) => !r.archived);

/** "Due today", "Due tomorrow", "Due in 12 days", "3 days overdue". */
export function dueLabel(dueK, todayK = dateKey(new Date())) {
  const n = daysBetween(todayK, dueK);
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  if (n === -1) return '1 day overdue';
  if (n < 0) return `${-n} days overdue`;
  return `Due in ${n} days`;
}

export function shortDate(k) {
  const d = parseKey(k);
  return fmtDate(d, { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
}

/**
 * What the to-do list shows for day `k`:
 *  open    – still to do (tasks planned for this day or earlier, and reminders due by then)
 *  done    – completed on this day
 *  carried – (past days only) items that weren't done that day and moved on
 */
export function itemsForDay(k, todayK = dateKey(new Date())) {
  const { tasks } = state.data;
  const open = [], done = [], carried = [];
  const doneDay = (t) => dateKey(new Date(t.doneAt));
  for (const t of tasks) {
    const item = { kind: 'task', id: t.id, title: t.title, date: t.date, goalId: t.goalId || null, images: t.images || [] };
    if (t.done && doneDay(t) === k) { done.push(item); continue; }
    if (k < todayK) {
      if (t.date <= k && (!t.done || doneDay(t) > k)) carried.push(item);
    } else if (k === todayK) {
      if (!t.done && t.date <= k) open.push({ ...item, carriedFrom: t.date < k ? t.date : null });
    } else if (!t.done && t.date === k) open.push(item);
  }
  for (const r of state.data.reminders) {
    for (const h of r.history || []) if (h.on === k) done.push({ kind: 'reminder', id: r.id, title: r.title, images: r.images || [], reminder: r, on: k });
    if (r.archived) continue;
    const due = reminderDue(r);
    if (k === todayK ? due <= k : k > todayK && due === k) open.push({ kind: 'reminder', id: r.id, title: r.title, images: r.images || [], reminder: r, due });
  }
  // Reminders first (most overdue first), then tasks in the order they were added.
  open.sort((a, b) => (a.kind === b.kind ? (a.kind === 'reminder' ? a.due.localeCompare(b.due) : 0) : a.kind === 'reminder' ? -1 : 1));
  return { open, done, carried };
}

// ---------------------------------------------------------------- mutations (use inside commit)
export function addTask(d, title, k, images = []) {
  d.tasks.push({ id: newId(), title, date: k, done: false, doneAt: null, createdAt: Date.now(), ...(images.length ? { images } : {}) });
}
export function setTaskDone(d, id, on) {
  const t = d.tasks.find((x) => x.id === id);
  if (!t) return;
  t.done = on;
  t.doneAt = on ? Date.now() : null;
  // A to-do made from a goal step checks the step off too.
  if (t.goalId) {
    const step = (d.goals || []).find((g) => g.id === t.goalId)?.steps.find((x) => x.id === t.stepId);
    if (step) { step.done = on; step.doneAt = on ? Date.now() : null; }
  }
}
/** Mark a reminder done on day k; a repeating one starts counting again from k. */
export function completeReminder(d, id, k) {
  const r = d.reminders.find((x) => x.id === id);
  if (!r) return;
  (r.history ||= []).push({ on: k, prevFrom: r.from });
  if (r.repeat) r.from = k;
  else r.archived = true;
  r.notified = null;
}
/** Reverse the completion recorded on day k. */
export function uncompleteReminder(d, id, k) {
  const r = d.reminders.find((x) => x.id === id);
  if (!r || !r.history) return;
  const i = r.history.map((h) => h.on).lastIndexOf(k);
  if (i < 0) return;
  const [h] = r.history.splice(i, 1);
  r.from = h.prevFrom;
  r.archived = false;
  // If it's already due, it was already announced; don't ring again.
  const due = reminderDue(r);
  r.notified = due <= dateKey(new Date()) ? due : null;
}
