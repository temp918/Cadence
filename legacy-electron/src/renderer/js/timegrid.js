// Shared hour-by-hour grid used by the calendar (Day/Week) and the weekly routine editor.
// Supports click/drag to create, drag to move, and dragging the bottom edge to resize.
import { segmentsForDay } from './schedule.js';
import {
  esc, icon, dateKey, addDays, startOfDay, sameDay, minutesOf, atMinutes,
  fmtTime, fmtHourLabel, fmtRange, DAY_SHORT, colorVar, clamp, $, MIN,
} from './util.js';

export const HH = 48; // pixels per hour
const SNAP = 15; // minutes

const snap = (min, mode = 'round') => Math[mode](min / SNAP) * SNAP;

/**
 * opts: { template: bool (weekday headers only, no dates/now line), scrollTop }
 */
export function timeGridHtml(days, occs, { template = false } = {}) {
  const today = new Date();
  const now = Date.now();
  return `
    <div class="tg ${days.length === 1 ? 'tg-single' : ''}" style="--cols:${days.length}; --hh:${HH}px">
      <div class="tg-head">
        <div class="tg-gutter"></div>
        ${days.map((d) => (template
    ? `<div class="tg-dayhead static"><span class="dow wide">${DAY_SHORT[d.getDay()]}</span></div>`
    : `<button class="tg-dayhead ${sameDay(d, today) ? 'today' : ''}" data-goto="${dateKey(d)}" title="Open day">
            <span class="dow">${DAY_SHORT[d.getDay()]}</span><span class="num">${d.getDate()}</span></button>`)).join('')}
      </div>
      <div class="tg-scroll" data-scroll>
        <div class="tg-grid" style="height:${24 * HH}px">
          <div class="tg-hours">${Array.from({ length: 24 }, (_, h) => `<div class="tg-hour" style="top:${h * HH}px">${h ? fmtHourLabel(h) : ''}</div>`).join('')}</div>
          <div class="tg-cols" data-cols>
            ${days.map((d, i) => `<div class="tg-col ${!template && sameDay(d, today) ? 'today' : ''}" data-col="${i}" data-date="${dateKey(d)}">
              ${segmentsForDay(occs, d).map((s) => segHtml(s, !template && s.occ.end < now)).join('')}
              ${!template && sameDay(d, today) ? `<div class="now-line" style="top:${(minutesOf(today) / 60) * HH}px"></div>` : ''}
            </div>`).join('')}
          </div>
        </div>
      </div>
    </div>`;
}

function segHtml(s, past) {
  const o = s.occ;
  const h = ((s.bottom - s.top) / 60) * HH;
  const compact = h < 40;
  const cls = ['ev', o.kind, compact ? 'compact' : '', s.isStart ? '' : 'cont-top', s.isEnd ? '' : 'cont-bottom', past ? 'past' : '', o.modified ? 'modified' : ''].join(' ');
  const time = fmtRange(o.start, o.end);
  return `<div class="${cls}" data-key="${esc(o.key)}" style="--c:${colorVar(o.color)}; top:${(s.top / 60) * HH + 1}px; height:${Math.max(14, h - 2)}px; left:calc(${(s.col / s.cols) * 100}% + 2px); width:calc(${100 / s.cols}% - 4px)" title="${esc(o.title)} · ${esc(time)}">
    <div class="ev-title">${o.alarmStart || o.alarmEnd ? `<span class="ev-bell">${icon('bell', 11)}</span>` : ''}${o.images && o.images.length ? `<span class="ev-bell" title="Has pictures">${icon('image', 11)}</span>` : ''}${esc(o.title)}</div>
    ${compact ? '' : `<div class="ev-time">${esc(time)}</div>`}
    ${s.isEnd ? '<div class="ev-resize" data-resize></div>' : ''}
  </div>`;
}

export function updateNowLine(root) {
  const line = root && root.querySelector('.now-line');
  if (line) line.style.top = `${(minutesOf(new Date()) / 60) * HH}px`;
}

/**
 * handlers:
 *  onCreate(dayIndex, startMin, endMin, wasDrag)
 *  onOpen(occ)
 *  onDrop(occ, { startMin, endMin, date }) -> Promise<boolean> (false = cancelled, redraw)
 *  redraw()
 *  canChangeDay(occ) -> bool
 */
export function bindGridDrag(gridRoot, days, occs, h) {
  const cols = $('[data-cols]', gridRoot);
  const byKey = new Map(occs.map((o) => [o.key, o]));
  let drag = null;

  const pointerPos = (e) => {
    const r = cols.getBoundingClientRect();
    const colW = r.width / days.length;
    return {
      col: clamp(Math.floor((e.clientX - r.left) / colW), 0, days.length - 1),
      min: clamp(((e.clientY - r.top) / HH) * 60, 0, 1440),
    };
  };

  cols.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const p = pointerPos(e);
    const evEl = e.target.closest('.ev');
    if (evEl) {
      const occ = byKey.get(evEl.dataset.key);
      if (!occ) return;
      drag = { type: e.target.closest('[data-resize]') ? 'resize' : 'move', occ, el: evEl, x: e.clientX, y: e.clientY, p0: p, moved: false };
    } else {
      drag = { type: 'create', col: p.col, startMin: Math.min(1440 - SNAP, snap(p.min, 'floor')), x: e.clientX, y: e.clientY, moved: false };
    }
    cols.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  cols.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.moved = true;
    const p = pointerPos(e);
    if (drag.type === 'create') {
      const a = drag.startMin, b = snap(p.min);
      drag.range = b < a ? { s: b, e: a + SNAP } : { s: a, e: Math.max(b, a + SNAP) };
      showGhost(drag.col, drag.range.s, drag.range.e, '', 0);
    } else if (drag.type === 'move') {
      const o = drag.occ;
      let delta = snap(p.min - drag.p0.min);
      const dDays = h.canChangeDay(o) ? p.col - drag.p0.col : 0;
      // A block that can't change day stays anchored to its own day.
      if (!h.canChangeDay(o)) delta = clamp(delta, -o.startMin, 1440 - SNAP - o.startMin);
      const ns = new Date(o.start.getTime() + delta * MIN);
      const start = atMinutes(addDays(ns, dDays), minutesOf(ns));
      const len = Math.round((o.end - o.start) / MIN);
      drag.result = { start, len };
      setGhosted(o.key, true);
      const colIdx = days.findIndex((d) => sameDay(d, start));
      if (colIdx >= 0) {
        showGhost(colIdx, minutesOf(start), Math.min(1440, minutesOf(start) + len), o.title, o.color,
          `${fmtTime(start)} – ${fmtTime(new Date(start.getTime() + len * MIN))}`);
      } else removeGhost();
    } else if (drag.type === 'resize') {
      const o = drag.occ;
      const endDay = startOfDay(new Date(o.end.getTime() - 1));
      const colIdx = days.findIndex((d) => sameDay(d, endDay));
      const dayStart = colIdx >= 0 ? days[colIdx] : endDay;
      let end = dayStart.getTime() + snap(p.min) * MIN;
      end = clamp(end, o.start.getTime() + SNAP * MIN, o.start.getTime() + (1440 - SNAP) * MIN);
      drag.result = { end: new Date(end) };
      const top = o.start < dayStart ? 0 : minutesOf(o.start);
      const bottomMin = Math.min(1440, (end - dayStart.getTime()) / MIN);
      drag.el.style.height = `${Math.max(14, ((bottomMin - top) / 60) * HH - 2)}px`;
      drag.el.classList.add('resizing');
      const t = drag.el.querySelector('.ev-time');
      if (t) t.textContent = fmtRange(o.start, new Date(end));
    }
  });

  const finish = async (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    try { cols.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    if (e.type === 'pointercancel') { removeGhost(); h.redraw(); return; }
    if (d.type === 'create') {
      removeGhost();
      if (!d.moved) {
        const s = Math.min(1410, Math.floor(pointerPos(e).min / 30) * 30);
        h.onCreate(d.col, s, (s + 60) % 1440, false);
      } else {
        h.onCreate(d.col, d.range.s, d.range.e % 1440, true);
      }
      return;
    }
    if (!d.moved) { h.onOpen(d.occ); return; }
    let res = null;
    if (d.type === 'move' && d.result && d.result.start.getTime() !== d.occ.start.getTime()) {
      const { start, len } = d.result;
      const end = new Date(start.getTime() + len * MIN);
      res = { startMin: minutesOf(start), endMin: minutesOf(end), date: dateKey(start) };
    } else if (d.type === 'resize' && d.result && d.result.end.getTime() !== d.occ.end.getTime()) {
      res = { startMin: d.occ.startMin, endMin: minutesOf(d.result.end) };
    }
    if (!res) { removeGhost(); h.redraw(); return; }
    const ok = await h.onDrop(d.occ, res);
    if (!ok) h.redraw();
  };
  cols.addEventListener('pointerup', finish);
  cols.addEventListener('pointercancel', finish);

  function setGhosted(key, on) {
    cols.querySelectorAll(`.ev[data-key="${CSS.escape(key)}"]`).forEach((el) => el.classList.toggle('ghosted', on));
  }
  function showGhost(colIdx, s, en, label, color, timeText) {
    let g = cols.querySelector('.ev-ghost');
    if (!g) {
      g = document.createElement('div');
      g.className = 'ev ev-ghost';
    }
    const col = cols.querySelector(`[data-col="${colIdx}"]`);
    if (g.parentElement !== col) col.appendChild(g);
    g.style.cssText = `--c:${colorVar(color)}; top:${(s / 60) * HH + 1}px; height:${Math.max(14, ((en - s) / 60) * HH - 2)}px; left:2px; width:calc(100% - 4px)`;
    g.innerHTML = `<div class="ev-title">${esc(label || 'New block')}</div><div class="ev-time">${esc(timeText || `${fmtTime(s)} – ${fmtTime(en % 1440)}`)}</div>`;
  }
  function removeGhost() {
    cols.querySelector('.ev-ghost')?.remove();
  }
}
