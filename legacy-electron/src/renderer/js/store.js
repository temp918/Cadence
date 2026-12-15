// Single source of truth for app data, persisted to disk by the main process.
import { prefs, uid } from './util.js';

export const DEFAULT_SETTINGS = {
  theme: 'system', // system | light | dark
  hour12: true,
  scrollHour: 7, // calendar opens scrolled to this hour
  sound: 'bowl', // see SOUNDS in sounds.js, or none
  volume: 0.7,
  popup: true, // corner pop-up when something rings while Cadence is in the background
  bringToFront: false,
  closeToTray: true,
  launchAtLogin: false,
  gpu: false, // graphics acceleration: smoother animation, ~70 MB more memory; applies after a restart
  quoteRemind: true, // today's quote comes up once a day...
  quoteTime: 540, // ...at this time (minutes after midnight)
  updateDir: null, // folder with Cadence installers to update from (null: Desktop/Cadence/dist)
};

function defaults() {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    routines: [], // weekly repeating blocks
    exceptions: {}, // routineId -> { 'YYYY-MM-DD': { skip:true } | { overrides } }
    events: [], // one-off blocks
    trackers: [],
    entries: [], // tracker log entries
    presets: [60, 300, 600, 900, 1500, 1800, 2700, 3600], // seconds
    timers: [],
    stopwatches: [], // count-up stopwatches on the Timers page (see stopwatch.js)
    tasks: [], // daily to-dos; unfinished ones roll over to the next day
    reminders: [], // repeat N days/weeks/months after each completion
    goals: [], // what you are working toward: steps, a number, or done / not done
    decks: [], // flashcard sets
    quotes: [], // { id, text, by, images, createdAt }: one is picked at random each day for Today
    quotePick: null, // { date, id }: today's quote, so Today and the reminder agree
    quoteNotified: null, // date key the daily quote last came up
    seeded: {}, // one-time starter content already added (so deleting it doesn't bring it back)
  };
}

/** The starter quote every Cadence begins with (a picture of the text). */
export const DEFAULT_QUOTE_IMAGE = { id: 'quote-default.jpg', w: 928, h: 287 };
export function defaultQuote(now = new Date()) {
  return { id: uid(), text: '', by: 'Leonardo da Vinci', images: [{ ...DEFAULT_QUOTE_IMAGE }], createdAt: now.getTime() };
}
const keyOf = (now) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
/** "Already came up today" when the reminder time has passed, so a new reminder doesn't ring right away. */
export function quoteNotifiedFor(time, now = new Date()) {
  return now.getHours() * 60 + now.getMinutes() >= time ? keyOf(now) : null;
}
const asQuote = (q) => ({
  id: typeof q.id === 'string' ? q.id : uid(), text: typeof q.text === 'string' ? q.text : '', by: typeof q.by === 'string' ? q.by : '',
  images: Array.isArray(q.images) ? q.images : [], createdAt: q.createdAt || Date.now(),
});

export const state = { data: defaults(), rev: 0 };
const listeners = new Set();
let saveTimer = null;
let undoSnapshot = null;

/** Starter content, added once. */
function seed(d) {
  if (!d.seeded.quote) {
    d.quotes.unshift(defaultQuote());
    d.quoteNotified ??= quoteNotifiedFor(d.settings.quoteTime); // no ring right away on first start
    d.seeded.quote = true;
  }
  return d;
}

/** Quotes were briefly a kind of goal (2026-12-10); they have their own list now. */
function moveQuoteGoals(d, raw) {
  const old = d.goals.filter((g) => g && g.kind === 'quote');
  if (!old.length) return;
  d.goals = d.goals.filter((g) => !(g && g.kind === 'quote'));
  const have = new Set(d.quotes.map((q) => q.id));
  d.quotes = [...old.filter((g) => !have.has(g.id)).map(asQuote), ...d.quotes];
  if (raw.settings?.quoteRemind === undefined) {
    // Each old quote had its own daily reminder; the section keeps one, at the first reminded quote's time.
    const r = old.find((g) => g.remind);
    d.settings.quoteRemind = !!r;
    if (r) { d.settings.quoteTime = r.time ?? 540; d.quoteNotified = r.notified ?? null; }
  }
}

function normalize(raw) {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return seed(d);
  for (const k of Object.keys(d)) if (raw[k] !== undefined) d[k] = raw[k];
  d.settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
  // Data from before the corner pop-up existed: the pop-up replaces jumping the whole window to the front.
  // The old default sound (chime) moves to the new gentle default.
  if (raw.settings && raw.settings.popup === undefined) {
    d.settings.bringToFront = false;
    if (d.settings.sound === 'chime') d.settings.sound = 'bowl';
    d.settings.popup = true;
  }
  for (const k of ['routines', 'events', 'trackers', 'entries', 'presets', 'timers', 'stopwatches', 'tasks', 'reminders', 'goals', 'decks', 'quotes']) if (!Array.isArray(d[k])) d[k] = defaults()[k];
  if (!d.exceptions || typeof d.exceptions !== 'object' || Array.isArray(d.exceptions)) d.exceptions = {};
  if (!d.seeded || typeof d.seeded !== 'object' || Array.isArray(d.seeded)) d.seeded = {};
  d.quotes = d.quotes.filter((q) => q && typeof q === 'object').map(asQuote);
  if (!d.quotePick || typeof d.quotePick !== 'object' || typeof d.quotePick.id !== 'string') d.quotePick = null;
  if (typeof d.quoteNotified !== 'string') d.quoteNotified = null;
  moveQuoteGoals(d, raw);
  seed(d);
  for (const t of d.trackers) {
    if (!Array.isArray(t.phases) || !t.phases.length) t.phases = ['Duration'];
    if (t.running && !Array.isArray(t.running.marks)) t.running = null;
  }
  return d;
}

export async function loadStore() {
  const raw = await window.cadence.load();
  state.data = normalize(raw);
  prefs.hour12 = state.data.settings.hour12;
}

export function replaceData(raw) {
  state.data = normalize(raw);
  prefs.hour12 = state.data.settings.hour12;
  state.rev++;
  saveNow();
  emit();
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { for (const fn of listeners) fn(); }

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
}
export function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  return window.cadence.save(JSON.stringify(state.data)).catch((e) => console.error('save failed', e));
}
export function flushSync() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  window.cadence.saveSync(JSON.stringify(state.data));
}

/**
 * Apply a mutation, persist, and re-render.
 * opts.undo = true keeps a snapshot so the change can be undone from a toast.
 * opts.silent = true skips the re-render (for live state like ticking timers).
 */
export function commit(mutator, opts = {}) {
  const snap = opts.undo ? JSON.stringify(state.data) : null;
  // A later content change makes an older undo snapshot unsafe (undoing would drop the newer change).
  const before = !opts.undo && undoSnapshot ? contentSig(state.data) : null;
  mutator(state.data);
  if (snap) undoSnapshot = snap;
  else if (before !== null && contentSig(state.data) !== before) undoSnapshot = null;
  prefs.hour12 = state.data.settings.hour12;
  state.rev++;
  scheduleSave();
  if (!opts.silent) emit();
}

/** Schedule + tracker content (live state like timers, stopwatches, settings and presets excluded). */
function contentSig(d) {
  return JSON.stringify([d.routines, d.exceptions, d.events, d.entries, d.trackers.map((t) => ({ ...t, running: null })),
    d.tasks, d.reminders.map((r) => ({ ...r, notified: null })), d.goals, d.decks, d.quotes]);
}

export function canUndo() { return !!undoSnapshot; }
export function undo() {
  if (!undoSnapshot) return false;
  const restored = JSON.parse(undoSnapshot);
  undoSnapshot = null;
  // Live state (running timers/stopwatches) must not roll back with an undo.
  restored.timers = state.data.timers;
  restored.stopwatches = state.data.stopwatches;
  restored.settings = state.data.settings;
  restored.presets = state.data.presets;
  const running = new Map(state.data.trackers.map((t) => [t.id, t.running]));
  for (const t of restored.trackers) if (running.has(t.id)) t.running = running.get(t.id);
  // Keep "already announced" state so an undo doesn't re-ring a reminder.
  const notified = new Map((state.data.reminders || []).map((r) => [r.id, r.notified]));
  for (const r of restored.reminders || []) if (notified.has(r.id) && notified.get(r.id)) r.notified = notified.get(r.id);
  restored.quotePick = state.data.quotePick;
  restored.quoteNotified = state.data.quoteNotified;
  state.data = normalize(restored);
  state.rev++;
  scheduleSave();
  emit();
  return true;
}

export const newId = uid;
export const settings = () => state.data.settings;
