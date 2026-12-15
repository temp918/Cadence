// Timers, schedule alarms, alarm sounds, the ringing overlay, and window/taskbar status.
import { state, commit, newId, settings } from './store.js';
import { alarmPoints, occurrencesOverlapping } from './schedule.js';
import { esc, fmtClock, fmtTime, fmtLength, icon, dateKey, parseKey, atMinutes, minutesOf, MIN, fmtDuration } from './util.js';
import { reminderDue, completeReminder, intervalLabel, dueLabel, shortDate } from './todo.js';
import { playSound, stopSound, repeatEvery } from './sounds.js';
import { quoteOfTheDay, quoteLabel } from './quotes.js';
import { imagesHtml, imgUrl } from './images.js';

// ---------- sound ----------
export { playSound, stopSound } from './sounds.js';
// ---------- timers ----------
/** opts.trackerId: when the timer runs out, a point is added to that tracker (see timerEntry). */
export function startTimer(seconds, label = '', { trackerId = null } = {}) {
  const now = Date.now();
  const t = { id: newId(), label: label.trim(), duration: seconds * 1000, endAt: now + seconds * 1000, remaining: null, state: 'running', createdAt: now, trackerId: trackerId || null, logged: false };
  commit((d) => d.timers.push(t));
  return t;
}
const findT = (d, id) => d.timers.find((t) => t.id === id);

/** Trackers a timer can log to: tap trackers, and stopwatch trackers with one interval (the timer's length). */
export const loggableTrackers = (d = state.data) => d.trackers.filter((tr) => tr.type === 'tap' || (tr.phases || []).length <= 1);
/** The tracker a timer logs to, if it still exists. */
export const timerTracker = (t, d = state.data) => (t.trackerId ? loggableTrackers(d).find((tr) => tr.id === t.trackerId) || null : null);
/**
 * The entry a timer adds when it runs out: a tap at the moment it ended, or for a stopwatch tracker
 * (a fast, say) the time the timer ran. Only once per run, and only for a timer that actually ran out:
 * a paused timer hasn't, and a deleted one never will.
 */
function timerEntry(d, t) {
  if (t.logged) return null;
  const tr = timerTracker(t, d);
  if (!tr) return null;
  return tr.type === 'tap'
    ? { id: newId(), trackerId: tr.id, t: t.endAt, timerId: t.id }
    : { id: newId(), trackerId: tr.id, t: t.endAt - t.duration, marks: [t.endAt - t.duration, t.endAt], timerId: t.id };
}
export function pauseTimer(id) {
  commit((d) => {
    const t = findT(d, id);
    if (!t || t.state !== 'running') return;
    t.remaining = Math.max(0, t.endAt - Date.now());
    t.endAt = null;
    t.state = 'paused';
  });
}
export function resumeTimer(id) {
  commit((d) => {
    const t = findT(d, id);
    if (!t || t.state !== 'paused') return;
    t.endAt = Date.now() + t.remaining;
    t.remaining = null;
    t.state = 'running';
  });
}
/** Add time. On a ringing timer this snoozes it for `ms`. */
export function addTime(id, ms) {
  commit((d) => {
    const t = findT(d, id);
    if (!t) return;
    if (t.state === 'running') { t.endAt += ms; t.duration += ms; }
    else if (t.state === 'paused') { t.remaining += ms; t.duration += ms; }
    else if (t.state === 'ringing') { t.state = 'running'; t.endAt = Date.now() + ms; t.duration = ms; t.remaining = null; }
  });
}
export function restartTimer(id) {
  commit((d) => {
    const t = findT(d, id);
    if (!t) return;
    t.state = 'running';
    t.endAt = Date.now() + t.duration;
    t.remaining = null;
    t.logged = false; // a new run logs again when it ends
  });
}
export function cancelTimer(id) {
  commit((d) => { d.timers = d.timers.filter((t) => t.id !== id); });
}
export function timerRemaining(t, now = Date.now()) {
  if (t.state === 'running') return t.endAt - now;
  if (t.state === 'paused') return t.remaining;
  return 0;
}
export const timerName = (t) => t.label || `${fmtLength(Math.round(t.duration / 1000))} timer`;

// ---------- ringing ----------
const alarmRings = []; // in-memory schedule & reminder alarms: { id, title, sub, at, reminderId? }
let soundUntil = 0;
let lastSound = 0;
let lastCheck = Date.now();
let cache = { key: '', pts: [] };

function ringNew(title, body, { loop = true } = {}) {
  if (loop) {
    if (!(soundUntil > Date.now())) lastSound = 0; // start right away unless a sound is already going
    soundUntil = Date.now() + 3 * MIN;
  } else playSound(); // reminders chime once; they wait on the to-do list instead of nagging
  window.cadence.notify(title, body);
  window.cadence.attention(settings().bringToFront);
}

export function dismissTimer(id) { cancelTimer(id); }
export function dismissAlarm(id) {
  const i = alarmRings.findIndex((a) => a.id === id);
  if (i >= 0) alarmRings.splice(i, 1);
  renderOverlay();
}
export function snoozeAlarm(id, minutes) {
  const a = alarmRings.find((x) => x.id === id);
  if (!a) return;
  dismissAlarm(id);
  startTimer(minutes * 60, `${a.title} (snoozed)`);
}
function dismissAll() {
  alarmRings.length = 0;
  commit((d) => { d.timers = d.timers.filter((t) => t.state !== 'ringing'); });
  renderOverlay();
}

const loggedNote = (t) => { const tr = t.logged && timerTracker(t); return tr ? ` · logged to “${tr.name}”` : ''; };

let popupSig = '';
function syncPopup(ringingTimers) {
  const dark = document.documentElement.dataset.theme === 'dark';
  const items = settings().popup === false ? [] : [
    ...ringingTimers.map((t) => ({
      kind: 'timer', id: t.id, label: 'Timer', title: timerName(t), sub: `Time's up · ${fmtTime(new Date(t.endAt))}${loggedNote(t)}`, over: t.endAt,
      actions: [{ a: 'add1', label: '+1 min' }, { a: 'add5', label: '+5 min' }, { a: 'restart', label: 'Restart' }, { a: 'dismiss', label: 'Dismiss', primary: true }],
    })),
    ...alarmRings.map((al) => (al.quoteId
      ? { kind: 'alarm', id: al.id, label: 'Quote', title: al.title, sub: al.sub, over: null, img: al.images?.[0] ? imgUrl(al.images[0]) : null, imgRatio: al.images?.[0]?.w ? al.images[0].w / al.images[0].h : null, actions: [{ a: 'dismiss', label: 'Got it', primary: true }] }
      : al.reminderId
      ? { kind: 'alarm', id: al.id, label: 'Reminder', title: al.title, sub: al.sub, over: null, actions: [{ a: 'dismiss', label: 'Later' }, { a: 'rdone', label: 'Mark done', primary: true }] }
      : { kind: 'alarm', id: al.id, label: 'Alarm', title: al.title, sub: al.sub, over: al.at, actions: [{ a: 'snooze5', label: 'Snooze 5 min' }, { a: 'dismiss', label: 'Dismiss', primary: true }] })),
  ];
  const sig = JSON.stringify([dark, items.map((i) => [i.kind, i.id, i.title, i.sub])]);
  if (sig === popupSig) return;
  popupSig = sig;
  window.cadence.popupUpdate?.({ items, dark });
}

let overlaySig = '';
export function renderOverlay(force = false) {
  const root = document.getElementById('alarm-root');
  const ringingTimers = state.data.timers.filter((t) => t.state === 'ringing');
  syncPopup(ringingTimers);
  const sig = ringingTimers.map((t) => t.id).join() + '|' + alarmRings.map((a) => a.id).join();
  if (!ringingTimers.length && !alarmRings.length) {
    root.innerHTML = '';
    root.classList.remove('open');
    overlaySig = '';
    return;
  }
  if (sig === overlaySig && !force) return updateOverlayTimes();
  overlaySig = sig;
  root.classList.add('open');
  const cards = [
    ...ringingTimers.map((t) => `
      <div class="ring-card" data-timer="${t.id}">
        <div class="ring-icon">${icon('bell', 26)}</div>
        <div class="ring-title">${esc(timerName(t))}</div>
        <div class="ring-sub">Time's up · ${fmtTime(new Date(t.endAt))}${esc(loggedNote(t))}</div>
        <div class="ring-over" data-over="${t.endAt}"></div>
        <div class="ring-actions">
          <button class="btn" data-ta="add1">+1 min</button>
          <button class="btn" data-ta="add5">+5 min</button>
          <button class="btn" data-ta="restart">${icon('restart', 16)}Restart</button>
          <button class="btn primary" data-ta="dismiss">Dismiss</button>
        </div>
      </div>`),
    ...alarmRings.map((a) => (a.quoteId ? `
      <div class="ring-card quote-ring" data-alarm="${a.id}">
        <div class="ring-icon calm">${icon('quote', 26)}</div>
        ${imagesHtml(a.images, { cls: 'quote-imgs', thumb: false })}
        ${a.text ? `<blockquote class="quote-text">${esc(a.text)}</blockquote>` : ''}
        ${a.by ? `<div class="quote-by">— ${esc(a.by)}</div>` : ''}
        <div class="ring-actions">
          <button class="btn primary" data-aa="dismiss">Got it</button>
        </div>
      </div>` : a.reminderId ? `
      <div class="ring-card" data-alarm="${a.id}">
        <div class="ring-icon">${icon('bell', 26)}</div>
        <div class="ring-title">${esc(a.title)}</div>
        <div class="ring-sub">${esc(a.sub)}</div>
        <div class="ring-actions">
          <button class="btn" data-aa="dismiss">Later</button>
          <button class="btn primary" data-aa="rdone">${icon('check', 16)}Mark done</button>
        </div>
      </div>` : `
      <div class="ring-card" data-alarm="${a.id}">
        <div class="ring-icon">${icon('bell', 26)}</div>
        <div class="ring-title">${esc(a.title)}</div>
        <div class="ring-sub">${esc(a.sub)}</div>
        <div class="ring-over" data-over="${a.at}"></div>
        <div class="ring-actions">
          <button class="btn" data-aa="snooze5">Snooze 5 min</button>
          <button class="btn primary" data-aa="dismiss">Dismiss</button>
        </div>
      </div>`)),
  ];
  const total = cards.length;
  root.innerHTML = `<div class="ring-stack">${cards.join('')}${total > 1 ? `<button class="btn ghost ring-all" data-all>Dismiss all (${total})</button>` : ''}</div>`;
  updateOverlayTimes();
  const primary = root.querySelector('.btn.primary');
  if (primary) primary.focus();
}
function updateOverlayTimes() {
  const now = Date.now();
  document.querySelectorAll('#alarm-root [data-over]').forEach((el) => {
    const ms = now - +el.dataset.over;
    el.textContent = ms >= 1000 ? `${fmtDuration(ms)} ago` : 'now';
  });
}

/** Run an alarm button: kind 'timer' | 'alarm', or a = 'all'. */
export function alarmAction({ kind, id, a }) {
  if (a === 'all') return dismissAll();
  if (kind === 'timer') {
    if (!state.data.timers.some((t) => t.id === id && t.state === 'ringing')) return renderOverlay();
    if (a === 'dismiss') dismissTimer(id);
    else if (a === 'add1') addTime(id, MIN);
    else if (a === 'add5') addTime(id, 5 * MIN);
    else if (a === 'restart') restartTimer(id);
  } else if (kind === 'alarm') {
    const al = alarmRings.find((x) => x.id === id);
    if (!al) return renderOverlay();
    if (a === 'dismiss') dismissAlarm(id);
    else if (a === 'rdone') {
      dismissAlarm(id);
      commit((dd) => completeReminder(dd, al.reminderId, dateKey(new Date())));
    } else if (a === 'snooze5') snoozeAlarm(id, 5);
  }
  renderOverlay();
}

document.addEventListener('click', (e) => {
  const root = document.getElementById('alarm-root');
  if (!root || !root.contains(e.target)) return;
  if (e.target.closest('[data-all]')) return alarmAction({ a: 'all' });
  const tb = e.target.closest('[data-ta]');
  if (tb) return alarmAction({ kind: 'timer', id: tb.closest('[data-timer]').dataset.timer, a: tb.dataset.ta });
  const ab = e.target.closest('[data-aa]');
  if (ab) alarmAction({ kind: 'alarm', id: ab.closest('[data-alarm]').dataset.alarm, a: ab.dataset.aa });
});
if (window.cadence.onPopupAction) window.cadence.onPopupAction((act) => alarmAction(act || {}));
document.addEventListener('keydown', (e) => {
  const root = document.getElementById('alarm-root');
  if (e.key === 'Escape' && root && root.classList.contains('open')) {
    e.stopPropagation();
    const first = root.querySelector('[data-ta="dismiss"], [data-aa="dismiss"]');
    if (first) first.click();
  }
}, true);

// ---------- main loop ----------
export function tick(now = Date.now()) {
  // 1) Timers that reached zero (including ones that ended while the app was closed).
  const due = state.data.timers.filter((t) => t.state === 'running' && t.endAt <= now);
  if (due.length) {
    commit((d) => {
      for (const t of d.timers) {
        if (t.state !== 'running' || t.endAt > now) continue;
        t.state = 'ringing';
        const e = timerEntry(d, t);
        if (e) { d.entries.push(e); t.logged = true; }
      }
    });
    const t = due[0];
    ringNew(due.length > 1 ? `${due.length} timers are done` : `${timerName(t)} is done`, `Finished at ${fmtTime(new Date(t.endAt))}`);
  }

  // 2) Schedule alarms crossing since the last check (ignore ones missed long ago, e.g. after sleep).
  const key = `${dateKey(new Date(now))}|${state.rev}`;
  if (cache.key !== key) cache = { key, pts: alarmPoints(new Date(now), 1) };
  for (const p of cache.pts) {
    if (p.at > lastCheck && p.at <= now && now - p.at < 10 * MIN) {
      const o = p.occ;
      const title = p.edge === 'start' ? `${o.title} starts` : `${o.title} ends`;
      const sub = `${p.edge === 'start' ? 'Started' : 'Ended'} at ${fmtTime(new Date(p.at))} · ${fmtTime(o.start)} – ${fmtTime(o.end)}`;
      alarmRings.push({ id: newId(), title, sub, at: p.at });
      ringNew(title, sub);
    }
  }
  lastCheck = now;

  // 3) Reminders: announce each due date once, at its notify time (or right away if it came due while closed).
  const todayK = dateKey(new Date(now));
  const dueRs = state.data.reminders.filter((r) => {
    if (r.archived) return false;
    const dueK = reminderDue(r);
    if (dueK > todayK || r.notified === dueK) return false;
    return dueK < todayK || now >= atMinutes(parseKey(dueK), r.time ?? 540).getTime();
  });
  if (dueRs.length) {
    const ids = new Set(dueRs.map((r) => r.id));
    commit((d) => { for (const r of d.reminders) if (ids.has(r.id)) r.notified = reminderDue(r); }, { silent: true });
    for (const r of dueRs) {
      const dueK = reminderDue(r);
      const sub = `${dueLabel(dueK, todayK)}${r.repeat ? ` · every ${intervalLabel(r)}` : ''} · it’s on your to-do list`;
      alarmRings.push({ id: newId(), title: r.title, sub, at: now, reminderId: r.id });
      ringNew(`Reminder: ${r.title}`, `${dueLabel(dueK, todayK)} (${shortDate(dueK)})`, { loop: false });
    }
  }

  // 3b) Today's quote, once a day at the set time (or on opening Cadence later that day).
  const st = settings();
  if (st.quoteRemind && state.data.quoteNotified !== todayK && minutesOf(new Date(now)) >= (st.quoteTime ?? 540)) {
    const g = quoteOfTheDay(new Date(now));
    commit((d) => { d.quoteNotified = todayK; }, { silent: true });
    if (g) {
      alarmRings.push({ id: newId(), title: g.text ? quoteLabel(g) : 'Your quote', sub: g.by ? `— ${g.by}` : 'Your daily reminder', at: now, quoteId: g.id, images: g.images || [], text: g.text || '', by: g.by || '' });
      ringNew('A quote for you', quoteLabel(g), { loop: false });
    }
  }

  // 4) Sound loop while a timer or block alarm is ringing (stops after 3 minutes; the card stays).
  const anyRinging = alarmRings.some((a) => !a.reminderId && !a.quoteId) || state.data.timers.some((t) => t.state === 'ringing');
  if (anyRinging && now < soundUntil && now - lastSound > repeatEvery()) {
    lastSound = now;
    playSound();
  } else if (!anyRinging && soundUntil) {
    soundUntil = 0;
    stopSound();
  }
  renderOverlay();
  updateStatus(now);
}

/** On startup, timers that finished while closed should ring (without a 3-minute sound loop if long ago). */
export function initAlarms() {
  lastCheck = Date.now();
  const now = Date.now();
  const overdue = state.data.timers.filter((t) => t.state === 'running' && t.endAt <= now);
  const ringing = state.data.timers.some((t) => t.state === 'ringing');
  if (overdue.length || ringing) soundUntil = now + 30 * 1000;
}

let lastStatus = '';
function updateStatus(now) {
  const timers = state.data.timers;
  let title = 'Cadence', progress = null, mode = 'normal', tooltip = 'Cadence';
  const ringing = timers.find((t) => t.state === 'ringing') || alarmRings[0];
  const running = timers.filter((t) => t.state === 'running').sort((a, b) => a.endAt - b.endAt);
  if (ringing) {
    const name = ringing.title || `${timerName(ringing)} is done`;
    title = `🔔 ${name} — Cadence`;
    progress = 1; mode = 'error';
    tooltip = name;
  } else if (running.length) {
    const t = running[0];
    const left = t.endAt - now;
    title = `${fmtClock(left)} · ${timerName(t)} — Cadence`;
    progress = t.duration ? 1 - left / t.duration : 0;
    tooltip = `${timerName(t)}: ${fmtClock(left)} left (ends ${fmtTime(new Date(t.endAt))})`;
  } else {
    const paused = timers.find((t) => t.state === 'paused');
    const cur = occurrencesOverlapping(new Date(now), 1).find((o) => o.start <= now && o.end > now);
    if (paused) { title = `⏸ ${fmtClock(paused.remaining)} · ${timerName(paused)} — Cadence`; progress = paused.duration ? 1 - paused.remaining / paused.duration : 0; mode = 'paused'; }
    else if (cur) title = `${cur.title} until ${fmtTime(cur.end)} — Cadence`;
    tooltip = title.replace(' — Cadence', '');
  }
  const sig = `${title}|${progress == null ? '' : progress.toFixed(3)}|${mode}|${tooltip}`;
  if (sig === lastStatus) return;
  lastStatus = sig;
  window.cadence.status({ title, progress, mode, tooltip });
}
