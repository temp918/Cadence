// Lightweight SVG charts with hover tooltips. Colors come from CSS palette vars so
// light/dark modes each use their own validated steps.
import { esc, fmtHourLabel } from './util.js';

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
function niceTimeStep(maxMs) {
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 720].map((m) => m * 60000);
  const target = maxMs / 4;
  return steps.find((s) => s >= target) || steps[steps.length - 1];
}
/** Bar path with 4px rounded top corners, square base. */
function barPath(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  if (h <= 0) return '';
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function attachTooltip(container, svg) {
  let tip = container.querySelector('.chart-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'chart-tip';
    container.appendChild(tip);
  }
  const hide = () => { tip.style.opacity = 0; svg.querySelectorAll('.hot').forEach((n) => n.classList.remove('hot')); };
  svg.addEventListener('mousemove', (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) return hide();
    svg.querySelectorAll('.hot').forEach((n) => n !== t && n.classList.remove('hot'));
    t.classList.add('hot');
    tip.innerHTML = t.dataset.tip;
    tip.style.opacity = 1;
    const cr = container.getBoundingClientRect();
    let x = e.clientX - cr.left + 14, y = e.clientY - cr.top + 14;
    if (x + tip.offsetWidth > cr.width - 4) x = e.clientX - cr.left - tip.offsetWidth - 14;
    if (y + tip.offsetHeight > cr.height + 40) y = e.clientY - cr.top - tip.offsetHeight - 10;
    tip.style.transform = `translate(${x}px, ${y}px)`;
  });
  svg.addEventListener('mouseleave', hide);
}

/**
 * Stacked/simple bar chart.
 * bars: [{ label, values: [number per series], tip: html }]
 * series: [{ name, color }] (color = CSS color)
 * yKind: 'count' | 'duration'
 */
export function barChart(container, { bars, series, yKind = 'count', height = 220, empty = 'No data in this range' }) {
  const W = Math.max(280, container.clientWidth || 600), H = height;
  const m = { l: 44, r: 8, t: 10, b: 26 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const totals = bars.map((b) => b.values.reduce((a, v) => a + v, 0));
  const max = Math.max(0, ...totals);
  if (!bars.length || max === 0) {
    container.innerHTML = `<div class="chart-empty" style="height:${H}px">${esc(empty)}</div>`;
    return;
  }
  let step, fmt;
  if (yKind === 'duration') {
    step = niceTimeStep(max);
    fmt = (v) => (step >= 3600000 ? `${+(v / 3600000).toFixed(1)}h` : `${Math.round(v / 60000)}m`);
  } else {
    step = Math.max(1, niceStep(max / 4));
    fmt = (v) => `${+v.toFixed(2)}`;
  }
  const top = Math.ceil(max / step) * step;
  const y = (v) => m.t + ih - (v / top) * ih;
  const slot = iw / bars.length;
  const bw = Math.max(2, Math.min(28, slot - 2)); // 2px gap between adjacent bars
  let g = '';
  for (let v = 0; v <= top + 1e-9; v += step) {
    g += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`;
    g += `<text class="axis" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  }
  const labelEvery = Math.ceil(bars.length / Math.max(1, Math.floor(iw / 64)));
  bars.forEach((b, i) => {
    const cx = m.l + slot * i + slot / 2;
    if (i % labelEvery === 0) g += `<text class="axis" x="${cx}" y="${H - 6}" text-anchor="middle">${esc(b.label)}</text>`;
    let acc = 0;
    const lastIdx = b.values.reduce((li, v, si) => (v > 0 ? si : li), -1);
    let segs = '';
    b.values.forEach((v, si) => {
      if (v <= 0) return;
      const y0 = y(acc), y1 = y(acc + v);
      acc += v;
      // Lower segments give up 2px at their top: the surface gap between stacked fills.
      const h = y0 - y1 - (si === lastIdx ? 0 : 2);
      if (h <= 0) return;
      const yTop = si === lastIdx ? y1 : y1 + 2;
      segs += si === lastIdx
        ? `<path d="${barPath(cx - bw / 2, yTop, bw, h, 4)}" fill="${series[si].color}"/>`
        : `<rect x="${cx - bw / 2}" y="${yTop}" width="${bw}" height="${h}" fill="${series[si].color}"/>`;
    });
    // hit target spans the whole column so thin bars are easy to hover
    g += `<g class="bar" data-tip="${esc(b.tip)}"><rect class="hit" x="${m.l + slot * i}" y="${m.t}" width="${slot}" height="${ih}"/>${segs}</g>`;
  });
  g += `<line class="baseline" x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}"/>`;
  const legend = series.length > 1
    ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  container.innerHTML = `${legend}<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  attachTooltip(container, container.querySelector('svg'));
}

/**
 * Time-of-day chart: one column per day, midnight at top (like a calendar).
 * items: [{ day: index, start: minutes, end?: minutes, color, tip }]
 * Point items (no end) draw as dots; ranges draw as rounded bars.
 */
export function timeOfDayChart(container, { days, items, height = 260, empty = 'No data in this range' }) {
  const W = Math.max(280, container.clientWidth || 600), H = height;
  const m = { l: 52, r: 8, t: 8, b: 26 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  if (!items.length) {
    container.innerHTML = `<div class="chart-empty" style="height:${H}px">${esc(empty)}</div>`;
    return;
  }
  const y = (min) => m.t + (min / 1440) * ih;
  const slot = iw / days.length;
  let g = '';
  for (let h = 0; h <= 24; h += 6) {
    g += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(h * 60)}" y2="${y(h * 60)}"/>`;
    g += `<text class="axis" x="${m.l - 8}" y="${y(h * 60) + 4}" text-anchor="end">${fmtHourLabel(h % 24)}</text>`;
  }
  const labelEvery = Math.ceil(days.length / Math.max(1, Math.floor(iw / 64)));
  days.forEach((d, i) => {
    if (i % labelEvery === 0) g += `<text class="axis" x="${m.l + slot * i + slot / 2}" y="${H - 6}" text-anchor="middle">${esc(d)}</text>`;
  });
  const bw = Math.max(3, Math.min(14, slot - 2));
  const r = Math.max(3, Math.min(5, slot / 2 - 0.5));
  for (const it of items) {
    const cx = m.l + slot * it.day + slot / 2;
    if (it.end == null) {
      g += `<g data-tip="${esc(it.tip)}"><circle class="hit" cx="${cx}" cy="${y(it.start)}" r="${Math.max(8, r + 4)}"/><circle class="dot" cx="${cx}" cy="${y(it.start)}" r="${r}" fill="${it.color}"/></g>`;
    } else {
      const y0 = y(it.start), y1 = Math.max(y(it.end), y0 + 2);
      g += `<g data-tip="${esc(it.tip)}"><rect class="hit" x="${cx - Math.max(bw, 10) / 2}" y="${y0 - 3}" width="${Math.max(bw, 10)}" height="${y1 - y0 + 6}"/><rect class="span" x="${cx - bw / 2}" y="${y0}" width="${bw}" height="${y1 - y0}" rx="${Math.min(4, bw / 2, (y1 - y0) / 2)}" fill="${it.color}"/></g>`;
    }
  }
  container.innerHTML = `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  attachTooltip(container, container.querySelector('svg'));
}
