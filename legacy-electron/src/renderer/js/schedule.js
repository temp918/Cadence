// Schedule engine: expands weekly routines + one-off events into dated occurrences,
// and applies scoped edits ("this day" / "this and following" / "all days").
import { state, newId } from './store.js';
import { addDays, atMinutes, dateKey, parseKey, startOfDay, minutesOf } from './util.js';

/** End minute that is <= start means the block runs past midnight into the next day. */
export function crossesMidnight(startMin, endMin) {
  return endMin <= startMin;
}
export function blockLength(startMin, endMin) {
  const len = endMin - startMin;
  return len > 0 ? len : len + 1440;
}

export function routineAppliesOn(r, date) {
  if (!r.days.includes(date.getDay())) return false;
  const k = dateKey(date);
  if (r.since && k < r.since) return false;
  if (r.until && k > r.until) return false;
  return true;
}

function makeOcc(kind, src, date, over = {}) {
  const startMin = over.start ?? src.start;
  const endMin = over.end ?? src.end;
  const start = atMinutes(date, startMin);
  const end = atMinutes(crossesMidnight(startMin, endMin) ? addDays(date, 1) : date, endMin);
  return {
    key: `${kind}:${src.id}:${dateKey(date)}`,
    kind,
    id: src.id,
    date: dateKey(date),
    startMin,
    endMin,
    start,
    end,
    title: over.title ?? src.title,
    color: over.color ?? src.color,
    notes: over.notes ?? src.notes ?? '',
    images: over.images ?? src.images ?? [],
    alarmStart: over.alarmStart ?? !!src.alarmStart,
    alarmEnd: over.alarmEnd ?? !!src.alarmEnd,
    modified: kind === 'routine' && Object.keys(over).length > 0,
  };
}

/** All occurrences anchored on days [from, from+days). */
export function occurrencesAnchored(from, days) {
  const { routines, events, exceptions } = state.data;
  const out = [];
  const first = dateKey(from), last = dateKey(addDays(from, days - 1));
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    const k = dateKey(day);
    for (const r of routines) {
      if (!routineAppliesOn(r, day)) continue;
      const ex = exceptions[r.id]?.[k];
      if (ex?.skip) continue;
      out.push(makeOcc('routine', r, day, ex || {}));
    }
  }
  for (const e of events) {
    if (e.date >= first && e.date <= last) out.push(makeOcc('event', e, parseKey(e.date)));
  }
  out.sort((a, b) => a.start - b.start || b.end - a.end);
  return out;
}

/** Occurrences that overlap the time window [from 00:00, from+days 00:00). */
export function occurrencesOverlapping(from, days) {
  const s = startOfDay(from), e = addDays(s, days);
  return occurrencesAnchored(addDays(s, -1), days + 1).filter((o) => o.end > s && o.start < e);
}

/** Pieces of each occurrence that fall on `day`, in minutes from midnight. */
export function segmentsForDay(occs, day) {
  const s = startOfDay(day), e = addDays(s, 1);
  const segs = [];
  for (const o of occs) {
    if (!(o.end > s && o.start < e)) continue;
    const top = o.start <= s ? 0 : minutesOf(o.start);
    const bottom = o.end >= e ? 1440 : minutesOf(o.end);
    if (bottom <= top) continue;
    segs.push({ occ: o, top, bottom, isStart: o.start >= s, isEnd: o.end <= e });
  }
  return layoutColumns(segs);
}

/** Side-by-side layout for overlapping segments (Google-Calendar style). */
export function layoutColumns(segs) {
  segs.sort((a, b) => a.top - b.top || b.bottom - a.bottom);
  let cluster = [], colsEnd = [], clusterEnd = -1;
  const finish = () => {
    for (const s of cluster) s.cols = colsEnd.length;
    cluster = []; colsEnd = [];
  };
  for (const s of segs) {
    if (cluster.length && s.top >= clusterEnd) finish();
    let col = colsEnd.findIndex((end) => end <= s.top);
    if (col === -1) { col = colsEnd.length; colsEnd.push(s.bottom); } else colsEnd[col] = s.bottom;
    s.col = col;
    cluster.push(s);
    clusterEnd = cluster.length === 1 ? s.bottom : Math.max(clusterEnd, s.bottom);
  }
  if (cluster.length) finish();
  return segs;
}

export function getRoutine(id) { return state.data.routines.find((r) => r.id === id); }
export function getEvent(id) { return state.data.events.find((e) => e.id === id); }

const ROUTINE_FIELDS = ['title', 'start', 'end', 'color', 'notes', 'images', 'alarmStart', 'alarmEnd'];

/**
 * Apply `changes` (title/start/end/color/notes/alarms/days) to a routine.
 * scope: 'one' (only the occurrence on dateK), 'following' (dateK onward), 'all'.
 * Mutates `data`; call inside commit().
 */
export function editRoutine(data, id, dateK, changes, scope) {
  const r = data.routines.find((x) => x.id === id);
  if (!r) return;
  if (scope === 'one') {
    const ex = (data.exceptions[id] ||= {});
    const cur = ex[dateK] && !ex[dateK].skip ? ex[dateK] : {};
    const next = { ...cur };
    for (const f of ROUTINE_FIELDS) if (f in changes) next[f] = changes[f];
    // Only keep the fields that actually differ from the routine.
    const norm = (f, v) => (f.startsWith('alarm') ? !!v : f === 'notes' ? v || '' : f === 'images' ? JSON.stringify((v || []).map((x) => x.id)) : v);
    for (const f of Object.keys(next)) if (norm(f, next[f]) === norm(f, r[f])) delete next[f];
    if (Object.keys(next).length) ex[dateK] = next; else delete ex[dateK];
    if (!Object.keys(ex).length) delete data.exceptions[id];
    return;
  }
  if (scope === 'following' && !(r.since && r.since >= dateK)) {
    const copy = { ...r, id: newId(), since: dateK, days: [...r.days] };
    r.until = dateKey(addDays(parseKey(dateK), -1));
    // Overrides on or after the split belong to the new series' dates; keep them there.
    const ex = data.exceptions[id];
    if (ex) {
      for (const k of Object.keys(ex)) {
        if (k >= dateK) {
          (data.exceptions[copy.id] ||= {})[k] = ex[k];
          delete ex[k];
        }
      }
      if (!Object.keys(ex).length) delete data.exceptions[id];
    }
    applyRoutineChanges(copy, changes);
    data.routines.push(copy);
    clearOverrides(data, copy.id, dateK, changes);
    return;
  }
  applyRoutineChanges(r, changes);
  clearOverrides(data, id, dateK, changes);
}

/** The day the user edited from shouldn't keep a stale override for a field they just changed. */
function clearOverrides(data, id, dateK, changes) {
  const ex = dateK && data.exceptions[id];
  if (!ex || !ex[dateK] || ex[dateK].skip) return;
  for (const f of Object.keys(changes)) delete ex[dateK][f];
  if (!Object.keys(ex[dateK]).length) delete ex[dateK];
  if (!Object.keys(ex).length) delete data.exceptions[id];
}

function applyRoutineChanges(r, changes) {
  for (const f of [...ROUTINE_FIELDS, 'days']) if (f in changes) r[f] = changes[f];
}

/** scope: 'one' | 'following' | 'all' */
export function deleteRoutine(data, id, dateK, scope) {
  const r = data.routines.find((x) => x.id === id);
  if (!r) return;
  if (scope === 'one') {
    (data.exceptions[id] ||= {})[dateK] = { skip: true };
    return;
  }
  if (scope === 'following' && !(r.since && r.since >= dateK)) {
    r.until = dateKey(addDays(parseKey(dateK), -1));
    const ex = data.exceptions[id];
    if (ex) for (const k of Object.keys(ex)) if (k >= dateK) delete ex[k];
    return;
  }
  data.routines = data.routines.filter((x) => x.id !== id);
  delete data.exceptions[id];
}

/** Today's (and overnight-from-yesterday) occurrences that have alarms, as {at, occ, edge}. */
export function alarmPoints(from, days) {
  const pts = [];
  for (const o of occurrencesAnchored(addDays(startOfDay(from), -1), days + 1)) {
    if (o.alarmStart) pts.push({ at: o.start.getTime(), occ: o, edge: 'start' });
    if (o.alarmEnd) pts.push({ at: o.end.getTime(), occ: o, edge: 'end' });
  }
  pts.sort((a, b) => a.at - b.at);
  return pts;
}
