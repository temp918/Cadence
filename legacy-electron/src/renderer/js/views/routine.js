// Weekly routine: the Sunday–Saturday template that repeats every week.
import { state, commit, undo, settings } from '../store.js';
import { editRoutine, blockLength, crossesMidnight } from '../schedule.js';
import { timeGridHtml, bindGridDrag, HH } from '../timegrid.js';
import { openBlockEditor } from '../editor.js';
import { toast } from '../ui.js';
import { imagesHtml, hasImages } from '../images.js';
import { esc, icon, addDays, startOfWeek, atMinutes, dateKey, fmtRange, fmtDuration, colorVar, DAY_SHORT, MIN, $ } from '../util.js';

let root = null;
let scrollTop = null;

/** Routines in effect from today onward (ended series from "this and following" splits are hidden). */
function activeRoutines() {
  const today = dateKey(new Date());
  return state.data.routines.filter((r) => !r.until || r.until >= today);
}

export function daysLabel(days) {
  const s = [...days].sort().join();
  if (s === '0,1,2,3,4,5,6') return 'Every day';
  if (s === '1,2,3,4,5') return 'Weekdays';
  if (s === '0,6') return 'Weekends';
  return [...days].sort().map((d) => DAY_SHORT[d]).join(', ');
}

/** Template occurrences on a reference week (exceptions and date limits ignored). */
function templateOccs(week, routines) {
  const out = [];
  for (const r of routines) {
    for (const wd of r.days) {
      const day = week[wd];
      const start = atMinutes(day, r.start);
      const end = atMinutes(crossesMidnight(r.start, r.end) ? addDays(day, 1) : day, r.end);
      out.push({ key: `tpl:${r.id}:${wd}`, kind: 'routine', id: r.id, date: dateKey(day), startMin: r.start, endMin: r.end, start, end, title: r.title, color: r.color, images: r.images || [], alarmStart: r.alarmStart, alarmEnd: r.alarmEnd });
    }
  }
  // Overnight blocks from Saturday wrap around to Sunday morning of the template.
  for (const r of routines) {
    if (r.days.includes(6) && crossesMidnight(r.start, r.end)) {
      const day = addDays(week[0], -1);
      out.push({ key: `tpl:${r.id}:-1`, kind: 'routine', id: r.id, date: dateKey(day), startMin: r.start, endMin: r.end, start: atMinutes(day, r.start), end: atMinutes(week[0], r.end), title: r.title, color: r.color, images: r.images || [], alarmStart: r.alarmStart, alarmEnd: r.alarmEnd });
    }
  }
  return out;
}

export function render(container) {
  root = container;
  const routines = activeRoutines().slice().sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
  const week = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(new Date()), i));
  const occs = templateOccs(week, routines);
  container.innerHTML = `
    <div class="page routine-page">
      <header class="toolbar">
        <div class="tb-left">
          <div>
            <h1>Weekly routine</h1>
            <p class="sub">Blocks here repeat every week, Sunday to Saturday, on every calendar view.</p>
          </div>
        </div>
        <div class="tb-right">
          <button class="btn primary" data-add>${icon('plus', 16)}Add block</button>
        </div>
      </header>
      <div class="routine-layout">
        <div class="card routine-grid" data-grid>${timeGridHtml(week, occs, { template: true })}</div>
        <aside class="card routine-list">
          <div class="card-head"><h2>Blocks</h2><span class="muted">${routines.length}</span></div>
          ${routines.length ? `<ul class="rlist">${routines.map((r) => `
            <li><button class="rrow ${hasImages(r.images) ? 'has-img' : ''}" data-edit="${r.id}">
              <i class="rbar" style="background:${colorVar(r.color)}"></i>
              <span class="rmain">
                <span class="rtitle">${esc(r.title)}${r.alarmStart || r.alarmEnd ? `<span class="ev-bell">${icon('bell', 12)}</span>` : ''}</span>
                <span class="rmeta">${esc(fmtRange(r.start, r.end))} · ${fmtDuration(blockLength(r.start, r.end) * MIN, { seconds: false })}</span>
                <span class="rdays">${esc(daysLabel(r.days))}</span>
              </span>
              ${imagesHtml((r.images || []).slice(0, 1), { cls: 'row-img', still: true })}
            </button></li>`).join('')}</ul>`
    : `<div class="empty-state">
              <div class="empty-icon">${icon('routine', 28)}</div>
              <p><strong>No routine yet</strong></p>
              <p class="muted">Add things you do every week, like sleep or work hours. Drag on the grid or press <em>Add block</em>.</p>
            </div>`}
        </aside>
      </div>
    </div>`;

  const grid = $('[data-grid]', container);
  const scroll = $('[data-scroll]', grid);
  scroll.scrollTop = scrollTop ?? Math.max(0, settings().scrollHour * HH - 10);
  scroll.addEventListener('scroll', () => { scrollTop = scroll.scrollTop; });

  bindGridDrag(grid, week, occs, {
    canChangeDay: () => false,
    onCreate: (col, s, e) => openBlockEditor({ newRoutine: true, days: [week[col].getDay()], start: s, end: e }),
    onOpen: (occ) => openBlockEditor({ routineId: occ.id }),
    onDrop: async (occ, res) => {
      commit((d) => editRoutine(d, occ.id, null, { start: res.startMin, end: res.endMin }, 'all'), { undo: true });
      toast(`Updated “${occ.title}” on all its days`, { action: { label: 'Undo', fn: undo } });
      return true;
    },
    redraw: () => render(root),
  });

  container.querySelector('[data-add]').addEventListener('click', () => openBlockEditor({ newRoutine: true, days: [0, 1, 2, 3, 4, 5, 6], start: 9 * 60, end: 10 * 60 }));
  container.querySelector('.routine-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit]');
    if (b) openBlockEditor({ routineId: b.dataset.edit });
  });
}

export function unmount() { root = null; }
