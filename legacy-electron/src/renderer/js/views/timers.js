// Timers: presets, custom durations, running timers, and today's schedule countdowns & alarms.
import { state, commit } from '../store.js';
import { startTimer, pauseTimer, resumeTimer, addTime, restartTimer, cancelTimer, timerRemaining, timerName, loggableTrackers, timerTracker } from '../alarms.js';
import { startStopwatch, pauseStopwatch, resumeStopwatch, finishStopwatch, restartStopwatch, removeStopwatch, swElapsed, swName, swTracker } from '../stopwatch.js';
import { alarmPoints, occurrencesOverlapping } from '../schedule.js';
import { toast } from '../ui.js';
import { esc, icon, fmtClock, fmtTime, fmtLength, fmtRange, fmtDuration, colorVar, startOfDay, addDays, atMinutes, hhmmToMin, minToHHMM, $, $$, MIN } from '../util.js';
import { goToDay } from './calendar.js';

let root = null;
let editingPresets = false;
// Custom timer input: 'length' (hr / min / sec) or 'until' (a clock time like 3:00 PM).
export const customTimer = { mode: 'length' };

/** When a timer set "until HH:MM" should end: today, or tomorrow if that time has passed. */
export function untilTarget(hhmm, now = Date.now()) {
  const min = hhMMToMinutes(hhmm);
  if (min == null) return null;
  let t = atMinutes(startOfDay(new Date(now)), min);
  if (t.getTime() <= now) t = atMinutes(addDays(startOfDay(new Date(now)), 1), min);
  return t;
}
const hhMMToMinutes = (v) => (v ? hhmmToMin(v) : null);
const isCurrentMinute = (hhmm, now = Date.now()) => { const n = new Date(now); return hhMMToMinutes(hhmm) === n.getHours() * 60 + n.getMinutes(); };
const nowHHMM = () => { const n = new Date(); return minToHHMM(n.getHours() * 60 + n.getMinutes()); };

function untilHint(now = Date.now()) {
  const input = root && $('[data-until-time]', root);
  const nowEl = root && $('[data-now-clock]', root);
  if (nowEl) nowEl.textContent = new Date(now).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: state.data.settings.hour12 });
  const hint = root && $('[data-until-hint]', root);
  if (!hint || !input) return;
  const t = untilTarget(input.value, now);
  if (!t) { hint.textContent = 'Pick the time it should ring.'; return; }
  if (isCurrentMinute(input.value, now)) { hint.textContent = 'That’s the time right now. Set when it should ring.'; return; }
  const tomorrow = t.getDate() !== new Date(now).getDate();
  hint.innerHTML = `Rings at <b>${esc(fmtTime(t))}</b>${tomorrow ? ' tomorrow' : ''} · in <b>${esc(fmtDuration(t.getTime() - now, { seconds: t.getTime() - now < 3600000 }))}</b>`;
}
const R = 54, C = 2 * Math.PI * R;

/** Accepts "25" (minutes), "1:30" (h:mm), "1:30:00", "1h 30m", "90m", "45s", "1.5h". Returns seconds or null. */
export function parseDuration(str) {
  const s = String(str).trim().toLowerCase();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s) * 60);
  if (/^\d+:\d{1,2}(:\d{1,2})?$/.test(s)) {
    const p = s.split(':').map(Number);
    return p.length === 2 ? p[0] * 3600 + p[1] * 60 : p[0] * 3600 + p[1] * 60 + p[2];
  }
  const re = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\b/g;
  let total = 0, matched = '', m;
  while ((m = re.exec(s))) {
    const v = parseFloat(m[1]);
    total += m[2][0] === 'h' ? v * 3600 : m[2][0] === 'm' ? v * 60 : v;
    matched += m[0];
  }
  if (!matched || matched.replace(/\s/g, '').length !== s.replace(/\s/g, '').length) return null;
  return Math.round(total);
}

export function timerCardHtml(t, now = Date.now(), { compact = false } = {}) {
  const left = timerRemaining(t, now);
  const frac = t.duration ? Math.max(0, Math.min(1, left / t.duration)) : 0;
  const status = t.state === 'paused' ? 'Paused' : t.state === 'ringing' ? 'Done' : `Ends ${new Date(t.endAt).toDateString() !== new Date(now).toDateString() ? 'tomorrow ' : ''}${fmtTime(new Date(t.endAt))}`;
  const tr = timerTracker(t);
  const logs = tr ? `<div class="timer-logs" data-logs>${icon(tr.type === 'tap' ? 'tap' : 'stopwatch', 12)}${t.logged ? 'Logged to' : 'Logs to'} “${esc(tr.name)}”${t.logged ? '' : ' when it ends'}</div>` : '';
  return `<div class="timer-card ${t.state} ${compact ? 'compact' : ''}" data-timer="${t.id}">
    <div class="timer-ring">
      <svg viewBox="0 0 128 128" aria-hidden="true"><circle class="ring-track" cx="64" cy="64" r="${R}"/>
        <circle class="ring-fill" cx="64" cy="64" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}" data-ring/></svg>
      <div class="timer-clock ${timerRemaining(t, now) >= 36000000 ? 'long' : ''}" data-clock>${t.state === 'ringing' ? '0:00' : fmtClock(left)}</div>
    </div>
    <div class="timer-info">
      <div class="timer-name">${esc(timerName(t))}</div>
      <div class="timer-status" data-status>${status}</div>
      ${logs}
      <div class="timer-actions">
        ${t.state === 'running' ? `<button class="icon-btn" data-t="pause" title="Pause" aria-label="Pause">${icon('pause', 16)}</button>` : ''}
        ${t.state === 'paused' ? `<button class="icon-btn" data-t="resume" title="Resume" aria-label="Resume">${icon('play', 16)}</button>` : ''}
        <button class="btn sm" data-t="add1" title="Add one minute">+1 min</button>
        <button class="icon-btn" data-t="restart" title="Restart" aria-label="Restart">${icon('restart', 16)}</button>
        <button class="icon-btn" data-t="cancel" title="Remove timer" aria-label="Remove timer">${icon('close', 16)}</button>
      </div>
    </div>
  </div>`;
}

/** A stopwatch card: counts up; Done stops it (and logs it to its tracker), ✕ discards it. */
export function swCardHtml(s, now = Date.now(), { compact = false } = {}) {
  const el = swElapsed(s, now);
  const tr = swTracker(s);
  const status = s.state === 'paused' ? 'Paused' : s.state === 'done' ? `Done at ${fmtTime(new Date(s.doneAt))}` : `Started ${fmtTime(new Date(s.startedAt))}`;
  const logs = tr ? `<div class="timer-logs" data-logs>${icon(tr.type === 'tap' ? 'tap' : 'stopwatch', 12)}${s.logged ? 'Logged to' : 'Logs to'} “${esc(tr.name)}”${s.logged || s.state === 'done' ? '' : ' when done'}</div>` : '';
  const frac = s.state === 'done' ? 1 : (el % 60000) / 60000;
  return `<div class="timer-card sw-card ${s.state} ${compact ? 'compact' : ''}" data-stopwatch="${s.id}">
    <div class="timer-ring">
      <svg viewBox="0 0 128 128" aria-hidden="true"><circle class="ring-track" cx="64" cy="64" r="${R}"/>
        <circle class="ring-fill" cx="64" cy="64" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}" data-ring/></svg>
      <div class="timer-clock ${el >= 36000000 ? 'long' : ''}" data-clock>${fmtClock(el)}</div>
    </div>
    <div class="timer-info">
      <div class="timer-name">${icon('stopwatch', 14)}<span>${esc(swName(s))}</span></div>
      <div class="timer-status">${status}</div>
      ${logs}
      <div class="timer-actions">
        ${s.state === 'running' ? `<button class="icon-btn" data-swa="pause" title="Pause" aria-label="Pause">${icon('pause', 16)}</button>` : ''}
        ${s.state === 'paused' ? `<button class="icon-btn" data-swa="resume" title="Resume" aria-label="Resume">${icon('play', 16)}</button>` : ''}
        ${s.state === 'done' ? `<button class="icon-btn" data-swa="restart" title="Start again from zero" aria-label="Start again">${icon('restart', 16)}</button>`
    : `<button class="btn sm primary" data-swa="done" title="${tr ? `Stop and log to “${esc(tr.name)}”` : 'Stop'}">${icon('check', 14)}Done</button>`}
        <button class="icon-btn" data-swa="remove" title="${s.state === 'done' ? 'Remove' : 'Discard (nothing is logged)'}" aria-label="${s.state === 'done' ? 'Remove stopwatch' : 'Discard stopwatch'}">${icon('close', 16)}</button>
      </div>
    </div>
  </div>`;
}

export function handleTimerClick(e) {
  const sb = e.target.closest('[data-swa]');
  if (sb) {
    const id = sb.closest('[data-stopwatch]').dataset.stopwatch;
    const a = sb.dataset.swa;
    if (a === 'pause') pauseStopwatch(id);
    else if (a === 'resume') resumeStopwatch(id);
    else if (a === 'done') finishStopwatch(id);
    else if (a === 'restart') restartStopwatch(id);
    else if (a === 'remove') removeStopwatch(id);
    return true;
  }
  const b = e.target.closest('[data-t]');
  if (!b) return false;
  const id = b.closest('[data-timer]').dataset.timer;
  const a = b.dataset.t;
  if (a === 'pause') pauseTimer(id);
  else if (a === 'resume') resumeTimer(id);
  else if (a === 'add1') addTime(id, MIN);
  else if (a === 'restart') restartTimer(id);
  else if (a === 'cancel') cancelTimer(id);
  return true;
}

/** Live-update timer cards in `scope` without re-rendering. */
export function tickTimers(scope) {
  if (!scope) return;
  const now = Date.now();
  for (const el of scope.querySelectorAll('[data-timer]')) {
    const t = state.data.timers.find((x) => x.id === el.dataset.timer);
    if (!t) continue;
    const left = timerRemaining(t, now);
    const clock = el.querySelector('[data-clock]');
    if (clock && t.state !== 'ringing') clock.textContent = fmtClock(left);
    const ring = el.querySelector('[data-ring]');
    if (ring && t.duration) ring.setAttribute('stroke-dashoffset', C * (1 - Math.max(0, Math.min(1, left / t.duration))));
  }
  for (const el of scope.querySelectorAll('[data-stopwatch]')) {
    const sw = state.data.stopwatches.find((x) => x.id === el.dataset.stopwatch);
    if (!sw || sw.state !== 'running') continue;
    const ms = swElapsed(sw, now);
    const clock = el.querySelector('[data-clock]');
    if (clock) { clock.textContent = fmtClock(ms); clock.classList.toggle('long', ms >= 36000000); }
    const ring = el.querySelector('[data-ring]');
    if (ring) ring.setAttribute('stroke-dashoffset', C * (1 - (ms % 60000) / 60000));
  }
  for (const el of scope.querySelectorAll('[data-until]')) {
    el.textContent = fmtClock(+el.dataset.until - now);
  }
  for (const el of scope.querySelectorAll('[data-prog-from]')) {
    const a = +el.dataset.progFrom, b = +el.dataset.progTo;
    el.style.width = `${Math.max(0, Math.min(100, ((now - a) / (b - a)) * 100))}%`;
  }
}

/** "Log to a tracker" picker for a new timer or stopwatch. */
function trackerField(attr, keep, label) {
  const trs = loggableTrackers();
  if (!trs.length) return `<p class="muted small log-none">Make a <a href="#trackers">tracker</a>, and this can add a point to it when it’s done.</p>`;
  return `<label class="field"><span>${label} <em class="muted">(optional)</em></span>
    <select ${attr} data-keep="${keep}"><option value="">Don’t log anything</option>${trs.map((tr) => `<option value="${tr.id}">${esc(tr.name)}${tr.type === 'tap' ? '' : ' (its length)'}</option>`).join('')}</select></label>`;
}

function presetsHtml() {
  const ps = [...state.data.presets].sort((a, b) => a - b);
  return `<div class="presets ${editingPresets ? 'editing' : ''}">
    ${ps.map((s) => `<button class="preset" data-preset="${s}" title="${editingPresets ? 'Remove preset' : `Start a ${fmtLength(s)} timer`}">${esc(fmtLength(s))}${editingPresets ? icon('close', 13) : ''}</button>`).join('')}
    ${editingPresets ? `<form class="preset-add" data-preset-form><input type="text" placeholder="e.g. 20 or 1:30" aria-label="New preset length" data-preset-input><button class="btn sm" type="submit">Add</button></form>` : ''}
    ${!ps.length && !editingPresets ? '<span class="muted">No presets. Press Edit to add some.</span>' : ''}
  </div>`;
}

export function render(container) {
  root = container;
  const now = Date.now();
  const timers = [...state.data.timers].sort((a, b) => {
    const order = { ringing: 0, running: 1, paused: 2 };
    return order[a.state] - order[b.state] || timerRemaining(a, now) - timerRemaining(b, now);
  });
  const sws = sortedStopwatches();
  container.innerHTML = `
    <div class="page timers-page">
      <header class="toolbar">
        <div class="tb-left"><div><h1>Timers</h1><p class="sub">Start a timer from a preset or any length. It rings when done, even when Cadence is in the background.</p></div></div>
      </header>
      <div class="timers-layout">
        <div class="timers-left">
        <section class="card start-card">
          <div class="card-head"><h2>Start a timer</h2></div>
          <label class="field"><span>Label <em class="muted">(optional)</em></span><input type="text" data-label data-keep="timer-label" maxlength="60" placeholder="e.g. Laundry, Focus, Tea"></label>
          ${trackerField('data-timer-tracker', 'timer-tracker', 'When it ends, log to')}
          <div class="field">
            <div class="field-head"><span>Presets</span><button class="link" data-edit-presets>${editingPresets ? 'Done' : 'Edit'}</button></div>
            <div data-presets>${presetsHtml()}</div>
          </div>
          <div class="field">
            <div class="field-head"><span>Custom</span>
              <div class="seg sm" role="tablist" aria-label="Custom timer type">
                <button type="button" data-cmode="length" class="${customTimer.mode === 'length' ? 'on' : ''}" role="tab" aria-selected="${customTimer.mode === 'length'}">Hr · Min · Sec</button>
                <button type="button" data-cmode="until" class="${customTimer.mode === 'until' ? 'on' : ''}" role="tab" aria-selected="${customTimer.mode === 'until'}">End time</button>
              </div>
            </div>
            <form class="custom-until" data-until-form ${customTimer.mode === 'until' ? '' : 'hidden'}>
              <label class="until-field"><input type="time" data-until-time data-keep="timer-until" aria-label="Ring at"><small>ring at</small></label>
              <div class="until-now"><small>now</small><b data-now-clock></b></div>
              <button class="btn primary" type="submit">${icon('play', 16)}Start</button>
            </form>
            <div class="until-hint" data-until-hint ${customTimer.mode === 'until' ? '' : 'hidden'}></div>
            <form class="custom-time" data-custom ${customTimer.mode === 'length' ? '' : 'hidden'}>
              <label><input type="number" min="0" max="99" step="1" data-h data-keep="timer-h" placeholder="0" aria-label="Hours"><small>hr</small></label>
              <label><input type="number" min="0" max="59" step="1" data-m data-keep="timer-m" placeholder="0" aria-label="Minutes"><small>min</small></label>
              <label><input type="number" min="0" max="59" step="1" data-s data-keep="timer-s" placeholder="0" aria-label="Seconds"><small>sec</small></label>
              <button class="btn primary" type="submit">${icon('play', 16)}Start</button>
            </form>
            <div class="form-error" data-err></div>
          </div>
        </section>
        <section class="card sw-start-card">
          <div class="card-head"><h2>Stopwatch</h2></div>
          <label class="field"><span>Label <em class="muted">(optional)</em></span><input type="text" data-sw-label data-keep="sw-label" maxlength="60" placeholder="e.g. Fasting, Reading"></label>
          ${trackerField('data-sw-tracker', 'sw-tracker', 'When you press Done, log to')}
          <button class="btn primary" data-sw-start>${icon('stopwatch', 16)}Start stopwatch</button>
        </section>
        </div>
        <div class="timers-right">
          <section class="card">
            <div class="card-head"><h2>Running</h2><span class="muted">${timers.length + sws.length || ''}</span></div>
            ${timers.length || sws.length ? `<div class="timer-list">${timers.map((t) => timerCardHtml(t, now)).join('')}${sws.map((x) => swCardHtml(x, now)).join('')}</div>`
    : `<div class="empty-state"><div class="empty-icon">${icon('timers', 26)}</div><p class="muted">No timers or stopwatches running. Pick a preset to start one.</p></div>`}
          </section>
          ${scheduleSection(now)}
        </div>
      </div>
    </div>`;
  bind(container);
  // After the shell restores what you typed (data-keep), fill in "now" only if the box is still empty.
  queueMicrotask(() => {
    const until = root && $('[data-until-time]', root);
    if (!until) return;
    if (!until.value) until.value = nowHHMM();
    untilHint();
  });
}

/** Countdown to the end of whatever is scheduled now, plus today's block alarms. */
export function scheduleSection(now) {
  const today = startOfDay(new Date(now));
  const current = occurrencesOverlapping(today, 1).filter((o) => o.start <= now && o.end > now);
  const pts = alarmPoints(today, 1).filter((p) => p.at >= today.getTime() && p.at < addDays(today, 1).getTime());
  return `<section class="card">
    <div class="card-head"><h2>Schedule countdowns</h2><button class="link" data-go-cal>Open today</button></div>
    ${current.length ? current.map((o) => `<div class="countdown" style="--c:${colorVar(o.color)}">
      <div class="cd-top"><span class="cd-title"><i></i>${esc(o.title)}</span><span class="cd-left"><b data-until="${o.end.getTime()}">${fmtClock(o.end - now)}</b> left</span></div>
      <div class="cd-bar"><div data-prog-from="${o.start.getTime()}" data-prog-to="${o.end.getTime()}" style="width:${((now - o.start) / (o.end - o.start)) * 100}%"></div></div>
      <div class="cd-sub">${esc(fmtRange(o.start, o.end))} · ends ${fmtTime(o.end)}${o.alarmEnd ? ` · ${icon('bell', 12)} rings at end` : ''}</div>
    </div>`).join('') : '<p class="muted pad">Nothing scheduled right now.</p>'}
    <div class="sub-head">Today’s alarms</div>
    ${pts.length ? `<ul class="alarm-list">${pts.map((p) => `<li class="${p.at <= now ? 'past' : ''}">
      <span class="al-time">${fmtTime(new Date(p.at))}</span>
      <span class="al-name"><i style="background:${colorVar(p.occ.color)}"></i>${esc(p.occ.title)} ${p.edge === 'start' ? 'starts' : 'ends'}</span>
      <span class="al-in">${p.at > now ? `in <b data-until="${p.at}">${fmtClock(p.at - now)}</b>` : 'done'}</span></li>`).join('')}</ul>`
    : '<p class="muted pad">No alarms today. Turn on “Ring when it ends” on any block to get one.</p>'}
  </section>`;
}

/** Stopwatches still counting first, finished ones after. */
export function sortedStopwatches() {
  const order = { running: 0, paused: 1, done: 2 };
  return [...state.data.stopwatches].sort((a, b) => order[a.state] - order[b.state] || b.startedAt - a.startedAt);
}

function bind(container) {
  const page = container.querySelector('.page');
  const label = $('[data-label]', container);
  const err = $('[data-err]', container);
  // The tracker picked for the next timer (cleared once it starts, so later timers don't log by accident).
  const takeTracker = () => {
    const sel = $('[data-timer-tracker]', container);
    const id = sel?.value || null;
    if (sel) sel.value = '';
    return id;
  };
  const trackerName = (id) => (id ? state.data.trackers.find((x) => x.id === id)?.name || '' : '');
  const logsTo = (id) => (id ? ` · logs to “${trackerName(id)}”` : '');
  // A timer with no label but a tracker is named after the tracker ("Fasting").
  const nameFor = (lbl, trk) => (lbl.trim() || trackerName(trk));
  page.addEventListener('click', (e) => {
    if (handleTimerClick(e)) return;
    if (e.target.closest('[data-sw-start]')) {
      const lblIn = $('[data-sw-label]', container);
      const sel = $('[data-sw-tracker]', container);
      const trk = sel?.value || null;
      const lbl = nameFor(lblIn.value, trk);
      lblIn.value = '';
      if (sel) sel.value = '';
      startStopwatch(lbl, { trackerId: trk });
      toast(`Stopwatch started${lbl ? ` · ${lbl}` : ''}${logsTo(trk)}`);
      return;
    }
    if (e.target.closest('[data-go-cal]')) {
      goToDay(new Date());
      location.hash = '#calendar';
      return;
    }
    if (e.target.closest('[data-edit-presets]')) {
      editingPresets = !editingPresets;
      e.target.closest('[data-edit-presets]').textContent = editingPresets ? 'Done' : 'Edit';
      $('[data-presets]', container).innerHTML = presetsHtml();
      bindPresetForm();
      return;
    }
    const p = e.target.closest('[data-preset]');
    if (p) {
      const secs = +p.dataset.preset;
      if (editingPresets) {
        commit((d) => { d.presets = d.presets.filter((x) => x !== secs); }, { silent: true });
        $('[data-presets]', container).innerHTML = presetsHtml();
        bindPresetForm();
      } else {
        const trk = takeTracker();
        const lbl = nameFor(label.value, trk);
        label.value = '';
        startTimer(secs, lbl, { trackerId: trk });
        toast(`Started ${fmtLength(secs)} timer${lbl.trim() ? ` · ${lbl.trim()}` : ''}${logsTo(trk)}`);
      }
    }
  });
  $$('[data-cmode]', container).forEach((b) => b.addEventListener('click', () => {
    customTimer.mode = b.dataset.cmode;
    const isUntil = customTimer.mode === 'until';
    $$('[data-cmode]', container).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
    $('[data-custom]', container).hidden = isUntil;
    $('[data-until-form]', container).hidden = !isUntil;
    $('[data-until-hint]', container).hidden = !isUntil;
    err.textContent = '';
    if (isUntil) {
      // Start from the current time so you only nudge it to when you want it to ring.
      const input = $('[data-until-time]', container);
      input.value = nowHHMM();
      untilHint();
      input.focus();
    } else $('[data-h]', container).focus();
  }));
  $('[data-until-time]', container).addEventListener('input', () => untilHint());
  $('[data-until-form]', container).addEventListener('submit', () => {
    const now = Date.now();
    const t = untilTarget($('[data-until-time]', container).value, now);
    if (!t) { err.textContent = 'Pick the time it should ring.'; return; }
    if (isCurrentMinute($('[data-until-time]', container).value, now)) { err.textContent = 'Set a time later than now.'; return; }
    err.textContent = '';
    const trk = takeTracker();
    const lbl = nameFor(label.value, trk) || `Until ${fmtTime(t)}`;
    label.value = '';
    startTimer((t.getTime() - now) / 1000, lbl, { trackerId: trk });
    toast(`Timer set for ${fmtTime(t)}${t.getDate() !== new Date(now).getDate() ? ' tomorrow' : ''}${logsTo(trk)}`);
  });
  $('[data-custom]', container).addEventListener('submit', () => {
    const v = (sel, max) => Math.max(0, Math.min(max, parseInt($(sel, container).value || '0', 10) || 0));
    const secs = v('[data-h]', 99) * 3600 + v('[data-m]', 59) * 60 + v('[data-s]', 59);
    if (!secs) { err.textContent = 'Enter how long the timer should run.'; return; }
    err.textContent = '';
    const trk = takeTracker();
    const lbl = nameFor(label.value, trk);
    for (const sel of ['[data-label]', '[data-h]', '[data-m]', '[data-s]']) $(sel, container).value = '';
    startTimer(secs, lbl, { trackerId: trk });
    toast(`Started ${fmtLength(secs)} timer${logsTo(trk)}`);
  });
  function bindPresetForm() {
    const f = $('[data-preset-form]', container);
    if (!f) return;
    const input = $('[data-preset-input]', f);
    input.focus();
    f.addEventListener('submit', () => {
      const secs = parseDuration(input.value);
      if (!secs || secs < 1 || secs > 99 * 3600) { err.textContent = 'Preset not understood. Try 20, 1:30, or 45s.'; return; }
      err.textContent = '';
      if (!state.data.presets.includes(secs)) commit((d) => d.presets.push(secs), { silent: true });
      $('[data-presets]', container).innerHTML = presetsHtml();
      bindPresetForm();
    });
  }
  bindPresetForm();
}

export function tick() {
  tickTimers(root);
  if (customTimer.mode === 'until') untilHint();
}

export function unmount() { root = null; }
