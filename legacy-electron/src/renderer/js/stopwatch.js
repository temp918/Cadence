// Stopwatches on the Timers page: count up, pause, and finish with "Done". A stopwatch can log to a tracker
// when it's done (a tap at that moment, or for a stopwatch tracker the time it counted). Discarding one never logs.
import { state, commit, newId } from './store.js';
import { loggableTrackers } from './alarms.js';
import { toast } from './ui.js';
import { fmtDuration } from './util.js';

// { id, label, trackerId, elapsed (ms counted before the current run), since (when the current run began; null when
//   paused or done), state: 'running' | 'paused' | 'done', startedAt, doneAt, logged }
const findSw = (d, id) => d.stopwatches.find((s) => s.id === id);
export const swElapsed = (s, now = Date.now()) => s.elapsed + (s.state === 'running' && s.since ? now - s.since : 0);
export const swName = (s) => s.label || 'Stopwatch';
export const swTracker = (s, d = state.data) => (s.trackerId ? loggableTrackers(d).find((tr) => tr.id === s.trackerId) || null : null);

export function startStopwatch(label = '', { trackerId = null } = {}) {
  const now = Date.now();
  const s = { id: newId(), label: label.trim(), trackerId: trackerId || null, elapsed: 0, since: now, state: 'running', startedAt: now, doneAt: null, logged: false };
  commit((d) => d.stopwatches.push(s));
  return s;
}
export function pauseStopwatch(id, now = Date.now()) {
  commit((d) => {
    const s = findSw(d, id);
    if (!s || s.state !== 'running') return;
    s.elapsed = swElapsed(s, now);
    s.since = null;
    s.state = 'paused';
  });
}
export function resumeStopwatch(id, now = Date.now()) {
  commit((d) => {
    const s = findSw(d, id);
    if (!s || s.state !== 'paused') return;
    s.since = now;
    s.state = 'running';
  });
}

/** The tracker entry for a finished stopwatch: a tap when it was stopped, or the time it counted. */
function swEntry(d, s, now) {
  const tr = swTracker(s, d);
  if (!tr || s.logged) return null;
  return tr.type === 'tap'
    ? { id: newId(), trackerId: tr.id, t: now, stopwatchId: s.id }
    : { id: newId(), trackerId: tr.id, t: now - s.elapsed, marks: [now - s.elapsed, now], stopwatchId: s.id };
}

/** "Done": stop counting, keep the time on the card, and log it to its tracker (once). */
export function finishStopwatch(id, now = Date.now()) {
  const s0 = state.data.stopwatches.find((s) => s.id === id);
  if (!s0 || s0.state === 'done') return;
  const before = { ...s0 };
  const tr = swTracker(s0);
  let entryId = null;
  commit((d) => {
    const s = findSw(d, id);
    s.elapsed = swElapsed(s, now);
    s.since = null;
    s.state = 'done';
    s.doneAt = now;
    const e = swEntry(d, s, now);
    if (e) { d.entries.push(e); s.logged = true; entryId = e.id; }
  });
  const s = state.data.stopwatches.find((x) => x.id === id);
  if (!entryId) { toast(`${swName(s)}: ${fmtDuration(s.elapsed)}`); return; }
  // Undo takes the point back off the tracker and lets the stopwatch carry on as if Done wasn't pressed.
  toast(`Logged ${fmtDuration(s.elapsed)} to “${tr.name}”`, {
    action: { label: 'Undo', fn: () => commit((d) => {
      d.entries = d.entries.filter((x) => x.id !== entryId);
      const cur = findSw(d, id);
      if (cur) Object.assign(cur, before); else d.stopwatches.push(before);
    }) },
  });
}

/** Start a finished stopwatch over from zero (it logs again when it's done). */
export function restartStopwatch(id, now = Date.now()) {
  commit((d) => {
    const s = findSw(d, id);
    if (!s) return;
    Object.assign(s, { elapsed: 0, since: now, state: 'running', startedAt: now, doneAt: null, logged: false });
  });
}

/** Remove a stopwatch. One still counting is discarded without logging (Undo puts it back). */
export function removeStopwatch(id) {
  const s = state.data.stopwatches.find((x) => x.id === id);
  if (!s) return;
  commit((d) => { d.stopwatches = d.stopwatches.filter((x) => x.id !== id); });
  if (s.state !== 'done') {
    toast(`${swName(s)} discarded${swTracker(s) ? ', nothing logged' : ''}`, {
      action: { label: 'Undo', fn: () => commit((d) => { if (!findSw(d, id)) d.stopwatches.push(s); }) },
    });
  }
}
