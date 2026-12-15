// Today: what's happening now, today's agenda, running timers and quick tracker buttons.
import { state } from '../store.js';
import { occurrencesOverlapping } from '../schedule.js';
import { openBlockEditor } from '../editor.js';
import { startTimer, timerRemaining } from '../alarms.js';
import { cardHtml, handleCardClick, tickCards, trk } from './trackers.js';
import { timerCardHtml, swCardHtml, sortedStopwatches, handleTimerClick, tickTimers } from './timers.js';
import { toast } from '../ui.js';
import { todoListHtml, bindTodoAdd, handleTodoClick } from './todo.js';
import { itemsForDay } from '../todo.js';
import { quoteCardHtml, handleQuoteClick } from './quotes.js';
import { imagesHtml, hasImages } from '../images.js';
import { esc, icon, fmtTime, fmtRange, fmtClock, fmtLength, fmtIn, colorVar, inkOn, startOfDay, sameDay, $, dateKey } from '../util.js';

let root = null;
let nowSig = '';
function todoCount() {
  const { open } = itemsForDay(dateKey(new Date()));
  return open.length ? `${open.length} left · Open list` : 'Open list';
}

function greeting(h) {
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function currentSig(now) {
  const occs = occurrencesOverlapping(new Date(now), 1);
  return occs.map((o) => `${o.key}:${o.start <= now ? (o.end > now ? 'n' : 'p') : 'f'}`).join('|');
}

export function render(container) {
  root = container;
  const nowD = new Date();
  const now = nowD.getTime();
  const today = startOfDay(nowD);
  const occs = occurrencesOverlapping(today, 1);
  nowSig = currentSig(now);
  const current = occs.filter((o) => o.start <= now && o.end > now);
  const next = occs.find((o) => o.start > now);
  const timers = [...state.data.timers].sort((a, b) => timerRemaining(a, now) - timerRemaining(b, now));
  const sws = sortedStopwatches();
  const presets = [...state.data.presets].sort((a, b) => a - b).slice(0, 8);
  const trackers = state.data.trackers;

  container.innerHTML = `
    <div class="page today-page">
      <header class="today-hero">
        <div>
          <div class="hero-greet">${greeting(nowD.getHours())}</div>
          <h1 class="hero-date">${esc(nowD.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}</h1>
        </div>
        <div class="hero-clock" data-clock>${fmtTime(nowD)}</div>
      </header>
      <div class="today-layout">
        <div class="today-main">
          ${quoteCardHtml()}
          <section class="card now-card">
            ${current.length ? current.map((o) => `
              <div class="now-block" style="--c:${colorVar(o.color)}">
                <div class="now-label">Now</div>
                <div class="now-title">${esc(o.title)}</div>
                <div class="now-meta">${esc(fmtRange(o.start, o.end))}${o.alarmEnd ? ` · ${icon('bell', 13)} rings at end` : ''}</div>
                ${imagesHtml(o.images, { cls: 'now-imgs' })}
                <div class="cd-bar big"><div data-prog-from="${o.start.getTime()}" data-prog-to="${o.end.getTime()}" style="width:${((now - o.start) / (o.end - o.start)) * 100}%"></div></div>
                <div class="now-left"><b data-until="${o.end.getTime()}">${fmtClock(o.end - now)}</b> left · ends at ${fmtTime(o.end)}</div>
              </div>`).join('')
    : `<div class="now-block free">
                <div class="now-label">Now</div>
                <div class="now-title">Free time</div>
                <div class="now-meta">${next ? `Next: <b>${esc(next.title)}</b> at ${fmtTime(next.start)} (<span data-in="${next.start.getTime()}">${fmtIn(next.start - now)}</span>)` : 'Nothing else scheduled today'}</div>
              </div>`}
            ${current.length && next ? `<div class="now-next">Up next: <b>${esc(next.title)}</b> at ${fmtTime(next.start)} · <span data-in="${next.start.getTime()}">${fmtIn(next.start - now)}</span></div>` : ''}
          </section>
          <section class="card todo-card compact">
            <div class="card-head"><h2>To-do</h2><a class="link" href="#todo">${todoCount()}</a></div>
            ${todoListHtml(dateKey(today), { compact: true })}
          </section>
          <section class="card agenda">
            <div class="card-head"><h2>Today’s schedule</h2><button class="btn sm" data-add>${icon('plus', 14)}Add</button></div>
            ${occs.length ? `<ul class="agenda-list">${occs.map((o) => {
    const st = o.end <= now ? 'past' : o.start <= now ? 'current' : '';
    const fromYesterday = !sameDay(o.start, today);
    return `<li><button class="agenda-item ${st}" data-occ="${esc(o.key)}" style="--c:${colorVar(o.color)}; --c-ink:${inkOn(o.color)}">
                <span class="ag-time">${fmtTime(o.start)}<small>${fmtTime(o.end)}</small></span>
                <i class="ag-bar"></i>
                <span class="ag-main"><span class="ag-title">${esc(o.title)}${o.alarmStart || o.alarmEnd ? `<span class="ev-bell">${icon('bell', 12)}</span>` : ''}${hasImages(o.images) ? `<span class="ev-bell" title="Has pictures">${icon('image', 12)}</span>` : ''}</span>
                <span class="ag-sub">${fromYesterday ? 'Since yesterday · ' : ''}${o.kind === 'routine' ? 'Routine' : 'One-time'}${o.modified ? ' · changed today' : ''}</span></span>
                ${st === 'current' ? '<span class="pill now">Now</span>' : ''}
              </button></li>`;
  }).join('')}</ul>`
    : `<div class="empty-state"><p class="muted">Nothing scheduled today.</p><p class="muted small">Set up your <a href="#routine">weekly routine</a> so it shows up every day.</p></div>`}
          </section>
        </div>
        <div class="today-side">
          <section class="card">
            <div class="card-head"><h2>Timers</h2><a class="link" href="#timers">All timers</a></div>
            ${timers.length || sws.length ? `<div class="timer-list compact">${timers.map((t) => timerCardHtml(t, now, { compact: true })).join('')}${sws.map((x) => swCardHtml(x, now, { compact: true })).join('')}</div>` : ''}
            <div class="presets quick">${presets.map((s) => `<button class="preset" data-quick="${s}" title="Start a ${fmtLength(s)} timer">${icon('play', 12)}${esc(fmtLength(s))}</button>`).join('')}</div>
          </section>
          <section class="card">
            <div class="card-head"><h2>Trackers</h2><a class="link" href="#trackers">${trackers.length ? 'Charts & history' : 'Create one'}</a></div>
            ${trackers.length ? `<div class="tgrid compact">${trackers.map((t) => cardHtml(t, { compact: true })).join('')}</div>`
    : '<p class="muted pad">Make buttons for things you want to log, like “Went to the bathroom”.</p>'}
          </section>
        </div>
      </div>
    </div>`;

  const byKey = new Map(occs.map((o) => [o.key, o]));
  bindTodoAdd(container);
  $('.page', container).addEventListener('click', (e) => {
    if (handleTodoClick(e)) return;
    if (handleTimerClick(e)) return;
    if (handleCardClick(e, (id) => { trk.openId = id; location.hash = '#trackers'; })) return;
    if (handleQuoteClick(e)) return;
    const q = e.target.closest('[data-quick]');
    if (q) { startTimer(+q.dataset.quick); toast(`Started ${fmtLength(+q.dataset.quick)} timer`); return; }
    const it = e.target.closest('[data-occ]');
    if (it) return openBlockEditor({ occ: byKey.get(it.dataset.occ) });
    if (e.target.closest('[data-add]')) {
      const start = Math.min(23 * 60, Math.ceil((nowD.getHours() * 60 + nowD.getMinutes() + 1) / 30) * 30);
      openBlockEditor({ date: dateKey(today), start, end: (start + 60) % 1440 });
    }
  });
}

/** Returns true when the view needs a full re-render (a block started or ended). */
export function tick() {
  if (!root) return false;
  const now = Date.now();
  const c = root.querySelector('[data-clock]');
  if (c) c.textContent = fmtTime(new Date(now));
  root.querySelectorAll('[data-in]').forEach((el) => { el.textContent = fmtIn(+el.dataset.in - now); });
  tickTimers(root);
  tickCards(root);
  const sig = currentSig(now);
  if (sig !== nowSig) { nowSig = sig; return true; }
  return false;
}

export function unmount() { root = null; }
