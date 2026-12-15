// App shell: navigation, title bar live pills, the tick loop, shortcuts and theme.
import { state, loadStore, onChange, flushSync, undo, settings, canUndo } from './store.js';
import { tick as alarmTick, initAlarms, timerName, renderOverlay } from './alarms.js';
import { occurrencesOverlapping } from './schedule.js';
import { openBlockEditor } from './editor.js';
import { topModal, closeMenus, toast } from './ui.js';
import { icon, esc, fmtClock, fmtTime, dateKey, minutesOf, colorVar, $ } from './util.js';
import * as today from './views/today.js';
import * as todoView from './views/todo.js';
import * as goalsView from './views/goals.js';
import * as cardsView from './views/cards.js';
import { totalDue } from './flashcards.js';
import { referencedImageIds } from './images.js';
import * as calendar from './views/calendar.js';
import * as routine from './views/routine.js';
import * as trackers from './views/trackers.js';
import * as timers from './views/timers.js';
import * as settingsView from './views/settings.js';

const VIEWS = {
  today: { mod: today, label: 'Today', icon: 'today' },
  todo: { mod: todoView, label: 'To-do', icon: 'todo' },
  goals: { mod: goalsView, label: 'Goals', icon: 'goal' },
  cards: { mod: cardsView, label: 'Flashcards', icon: 'cards' },
  calendar: { mod: calendar, label: 'Calendar', icon: 'calendar' },
  routine: { mod: routine, label: 'Weekly routine', icon: 'routine' },
  trackers: { mod: trackers, label: 'Trackers', icon: 'trackers' },
  timers: { mod: timers, label: 'Timers', icon: 'timers' },
  settings: { mod: settingsView, label: 'Settings', icon: 'settings' },
};
const ORDER = ['today', 'todo', 'goals', 'cards', 'calendar', 'routine', 'trackers', 'timers'];

let current = null;
const viewEl = () => document.getElementById('view');

function routeName() {
  const h = location.hash.replace('#', '');
  return VIEWS[h] ? h : 'today';
}

/** Re-render the current view, keeping typed text in [data-keep] inputs and the scroll position. */
function renderView() {
  const el = viewEl();
  const kept = {};
  let focused = null;
  el.querySelectorAll('[data-keep]').forEach((i) => { kept[i.dataset.keep] = i.value; if (i === document.activeElement) focused = i.dataset.keep; });
  const scroll = el.scrollTop;
  VIEWS[current].mod.render(el);
  el.querySelectorAll('[data-keep]').forEach((i) => { if (kept[i.dataset.keep] != null) i.value = kept[i.dataset.keep]; });
  if (focused) el.querySelector(`[data-keep="${focused}"]`)?.focus();
  el.scrollTop = scroll;
}

function navigate() {
  const name = routeName();
  if (current && current !== name) VIEWS[current].mod.unmount?.();
  const changed = current !== name;
  current = name;
  document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.view === name));
  closeMenus();
  if (changed) viewEl().scrollTop = 0;
  renderView();
}

function buildShell() {
  const nav = (k) => `<a class="nav-item" href="#${k}" data-view="${k}">${icon(VIEWS[k].icon, 19)}<span>${VIEWS[k].label}</span></a>`;
  document.getElementById('app').innerHTML = `
    <div class="titlebar">
      <div class="brand"><img src="../assets/icon.png" alt="" width="20" height="20"><span>Cadence</span></div>
      <div class="live-pills" data-pills></div>
    </div>
    <aside class="sidebar">
      <nav class="nav">${ORDER.map(nav).join('')}</nav>
      <nav class="nav nav-bottom">${nav('settings')}</nav>
    </aside>
    <main class="view" id="view"></main>`;
}

// ---------- title bar pills: running timers + the current block, always visible ----------
let pillSig = '';
function updatePills(now) {
  const box = document.querySelector('[data-pills]');
  if (!box) return;
  const ts = state.data.timers.filter((t) => t.state !== 'ringing').sort((a, b) => (a.state === 'paused') - (b.state === 'paused') || (a.endAt ?? Infinity) - (b.endAt ?? Infinity));
  const cur = occurrencesOverlapping(new Date(now), 1).filter((o) => o.start <= now && o.end > now).slice(0, 1);
  const sig = ts.map((t) => t.id + t.state).join() + '|' + cur.map((o) => o.key).join();
  if (sig !== pillSig) {
    pillSig = sig;
    const timerPills = ts.slice(0, 3).map((t) => `<a class="pill-live ${t.state}" href="#timers" data-pill-timer="${t.id}" title="${esc(timerName(t))}${t.state === 'running' ? ` · ends ${fmtTime(new Date(t.endAt))}` : ' · paused'}">
      ${icon(t.state === 'paused' ? 'pause' : 'timers', 14)}<b data-pill-clock></b><span>${esc(timerName(t))}</span></a>`);
    if (ts.length > 3) timerPills.push(`<a class="pill-live more" href="#timers">+${ts.length - 3}</a>`);
    const blockPills = cur.map((o) => `<a class="pill-live block" href="#today" style="--c:${colorVar(o.color)}" title="${esc(o.title)} until ${fmtTime(o.end)}" data-pill-until="${o.end.getTime()}">
      <i></i><span>${esc(o.title)}</span><b data-pill-clock></b></a>`);
    box.innerHTML = [...blockPills, ...timerPills].join('');
  }
  box.querySelectorAll('[data-pill-timer]').forEach((p) => {
    const t = state.data.timers.find((x) => x.id === p.dataset.pillTimer);
    if (t) p.querySelector('[data-pill-clock]').textContent = fmtClock(t.state === 'running' ? t.endAt - now : t.remaining);
  });
  box.querySelectorAll('[data-pill-until]').forEach((p) => { p.querySelector('[data-pill-clock]').textContent = `${fmtClock(+p.dataset.pillUntil - now)} left`; });
}

// ---------- theme & settings sync ----------
const media = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = settings().theme;
  document.documentElement.dataset.theme = t === 'system' ? (media.matches ? 'dark' : 'light') : t;
}
media.addEventListener('change', applyTheme);
let lastApplied = '';
function syncSettings() {
  const s = settings();
  applyTheme();
  const payload = { closeToTray: s.closeToTray, theme: s.theme, launchAtLogin: s.launchAtLogin };
  const sig = JSON.stringify(payload);
  if (sig !== lastApplied) { lastApplied = sig; window.cadence.applySettings(payload); }
}

// ---------- sidebar badges ----------
let badgeSig = '';
function updateBadges() {
  const due = totalDue();
  const sig = String(due);
  if (sig === badgeSig) return;
  badgeSig = sig;
  const a = document.querySelector('.nav-item[data-view="cards"]');
  if (!a) return;
  a.querySelector('.nav-badge')?.remove();
  if (due) a.insertAdjacentHTML('beforeend', `<span class="nav-badge" title="${due} flashcards due for review">${due}</span>`);
}

// ---------- keyboard ----------
function typing(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}
document.addEventListener('keydown', (e) => {
  if (topModal() || document.getElementById('alarm-root').classList.contains('open')) return;
  if (e.ctrlKey && !e.shiftKey && !e.altKey && /^[1-8]$/.test(e.key)) {
    e.preventDefault();
    location.hash = `#${ORDER[+e.key - 1]}`;
    return;
  }
  if (e.ctrlKey && e.key === ',') { e.preventDefault(); location.hash = '#settings'; return; }
  if (typing(e)) return;
  if (e.ctrlKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (canUndo()) { undo(); toast('Undone'); }
    return;
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const k = e.key.toLowerCase();
  if (k === 'n' && current !== 'cards') {
    e.preventDefault();
    const d = new Date();
    const start = Math.min(23 * 60, Math.ceil((minutesOf(d) + 1) / 30) * 30);
    openBlockEditor({ date: dateKey(d), start, end: (start + 60) % 1440 });
    return;
  }
  if (current === 'calendar') {
    const map = { d: 'day', w: 'week', m: 'month', y: 'year' };
    if (map[k]) { calendar.cal.view = map[k]; renderView(); }
    else if (k === 't') { calendar.cal.anchor = new Date(new Date().setHours(0, 0, 0, 0)); renderView(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { calendar.step(e.key === 'ArrowLeft' ? -1 : 1); renderView(); }
  }
});

// Forms never navigate; each form handles its own submit event.
document.addEventListener('submit', (e) => e.preventDefault(), true);

// ---------- boot ----------
async function boot() {
  await loadStore();
  buildShell();
  syncSettings();
  initAlarms();
  updateBadges();
  onChange(() => {
    updateBadges();
    syncSettings();
    renderView();
    renderOverlay();
    updatePills(Date.now());
  });
  window.addEventListener('hashchange', navigate);
  window.addEventListener('beforeunload', () => flushSync());
  navigate();
  // Picture files nothing refers to any more (deleted items, replaced pictures) are removed at startup.
  window.cadence.images.gc(referencedImageIds(state.data)).catch((e) => console.warn('picture cleanup skipped', e));

  let lastSecond = 0;
  let lastDay = dateKey(new Date());
  const loop = () => {
    const now = Date.now();
    alarmTick(now);
    const sec = Math.floor(now / 1000);
    if (sec !== lastSecond) {
      lastSecond = sec;
      const day = dateKey(new Date(now));
      if (day !== lastDay) { lastDay = day; renderView(); }
      updateBadges(); // study sessions save quietly, so check every second
      const mod = VIEWS[current].mod;
      if (mod.tick && mod.tick() === true) renderView();
      updatePills(now);
    }
  };
  loop();
  setInterval(loop, 250);
  document.body.classList.add('ready');
}

boot().catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<div class="fatal"><h1>Cadence couldn’t start</h1><pre>${esc(e.stack || e)}</pre></div>`;
});
