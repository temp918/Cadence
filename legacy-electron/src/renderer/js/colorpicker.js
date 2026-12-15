// Color choice for anything color-coded (blocks, trackers, intervals, goals).
// A color is either a palette index 0–7 (theme-aware light/dark steps) or any "#rrggbb".
import { state } from './store.js';
import { esc, icon, isHex, colorVar, COLOR_NAMES, $, $$ } from './util.js';

/** Custom colors already used anywhere, most common first, so they're one click away. */
export function customColorsInUse() {
  const d = state.data;
  const count = new Map();
  const add = (c) => { if (isHex(c)) { const k = c.toLowerCase(); count.set(k, (count.get(k) || 0) + 1); } };
  for (const r of d.routines) add(r.color);
  for (const e of d.events) add(e.color);
  for (const days of Object.values(d.exceptions || {})) for (const x of Object.values(days)) add(x && x.color);
  for (const t of d.trackers) { add(t.color); (t.phaseColors || []).forEach(add); }
  for (const g of d.goals || []) add(g.color);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c).slice(0, 8);
}

/** Resolve any color (palette index included) to "#rrggbb" for the current theme. */
export function toHex(c) {
  if (isHex(c)) return c.toLowerCase();
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--c${(c | 0) || 0}`).trim();
  return isHex(v) ? v.toLowerCase() : '#257de0';
}

// ---------------------------------------------------------------- HSV helpers
function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), dl = max - min;
  let h = 0;
  if (dl) {
    if (max === r) h = ((g - b) / dl) % 6;
    else if (max === g) h = (b - r) / dl + 2;
    else h = (r - g) / dl + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: max ? dl / max : 0, v: max };
}
function hsvToHex({ h, s, v }) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0');
  };
  return `#${f(5)}${f(3)}${f(1)}`;
}

// ---------------------------------------------------------------- picker popover
let openPicker = null;
export function closeColorPicker() {
  if (!openPicker) return;
  const p = openPicker;
  openPicker = null;
  p.cleanup();
}

/**
 * Show the picker next to `anchor`. onPick(color) runs live as the color changes:
 * a palette index for palette swatches, or "#rrggbb".
 */
export function openColorPicker(anchor, current, onPick) {
  closeColorPicker();
  let hsv = hexToHsv(toHex(current));
  const recent = customColorsInUse();
  const el = document.createElement('div');
  el.className = 'cpick';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Choose a color');
  el.innerHTML = `
    <div class="cp-swatches">
      ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<button type="button" class="cp-sw" data-cp-pal="${i}" style="--sw:var(--c${i})" title="${COLOR_NAMES[i]}" aria-label="${COLOR_NAMES[i]}"></button>`).join('')}
    </div>
    ${recent.length ? `<div class="cp-label">Your colors</div><div class="cp-swatches">${recent.map((c) => `<button type="button" class="cp-sw" data-cp-hex="${c}" style="--sw:${c}" title="${c}" aria-label="${c}"></button>`).join('')}</div>` : ''}
    <div class="cp-label">Any color</div>
    <div class="cp-sv" data-cp-sv><div class="cp-knob"></div></div>
    <input type="range" class="cp-hue" min="0" max="359" step="1" aria-label="Hue" data-cp-hue>
    <div class="cp-row">
      <span class="cp-preview"></span>
      <input type="text" class="cp-hex" maxlength="7" spellcheck="false" aria-label="Hex color" data-cp-text>
      <button type="button" class="btn sm primary" data-cp-done>Done</button>
    </div>`;
  document.body.appendChild(el);

  const sv = $('[data-cp-sv]', el), knob = $('.cp-knob', el), hue = $('[data-cp-hue]', el), text = $('[data-cp-text]', el), preview = $('.cp-preview', el);
  const draw = (fromText = false) => {
    const hex = hsvToHex(hsv);
    sv.style.setProperty('--hue', hsv.h);
    knob.style.left = `${hsv.s * 100}%`;
    knob.style.top = `${(1 - hsv.v) * 100}%`;
    knob.style.background = hex;
    hue.value = Math.round(hsv.h);
    preview.style.background = hex;
    if (!fromText) text.value = hex;
    return hex;
  };
  const pick = (c) => { onPick(c); };
  draw();

  // Saturation / brightness square
  const fromPointer = (e) => {
    const r = sv.getBoundingClientRect();
    hsv = { ...hsv, s: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), v: Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)) };
    pick(draw());
  };
  sv.addEventListener('pointerdown', (e) => {
    sv.setPointerCapture(e.pointerId);
    fromPointer(e);
    const move = (ev) => fromPointer(ev);
    const up = () => { sv.removeEventListener('pointermove', move); sv.removeEventListener('pointerup', up); };
    sv.addEventListener('pointermove', move);
    sv.addEventListener('pointerup', up);
  });
  hue.addEventListener('input', () => {
    hsv = { ...hsv, h: +hue.value };
    // Picking a hue from gray would do nothing visible; give it some color.
    if (hsv.s < 0.05) hsv.s = 0.65;
    if (hsv.v < 0.05) hsv.v = 0.85;
    pick(draw());
  });
  text.addEventListener('input', () => {
    let v = text.value.trim();
    if (!v.startsWith('#')) v = `#${v}`;
    if (/^#[0-9a-f]{3}$/i.test(v)) v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
    if (!isHex(v)) return;
    hsv = hexToHsv(v.toLowerCase());
    draw(true);
    pick(v.toLowerCase());
  });
  el.addEventListener('click', (e) => {
    const pal = e.target.closest('[data-cp-pal]');
    if (pal) { pick(+pal.dataset.cpPal); return closeColorPicker(); }
    const hx = e.target.closest('[data-cp-hex]');
    if (hx) { pick(hx.dataset.cpHex); return closeColorPicker(); }
    if (e.target.closest('[data-cp-done]')) closeColorPicker();
  });

  // Place it below the anchor (or above when there's no room), kept on screen.
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  let left = Math.min(window.innerWidth - w - 8, Math.max(8, r.left));
  let top = r.bottom + 6;
  if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;

  const outside = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) closeColorPicker(); };
  const keys = (e) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && e.target === text)) {
      e.preventDefault();
      e.stopPropagation(); // don't close the dialog underneath
      closeColorPicker();
    }
  };
  setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
  document.addEventListener('keydown', keys, true);
  openPicker = {
    cleanup() {
      document.removeEventListener('mousedown', outside, true);
      document.removeEventListener('keydown', keys, true);
      el.remove();
      anchor.focus?.();
    },
  };
  text.focus();
  text.select();
  return el;
}

// ---------------------------------------------------------------- swatch fields in forms
/** Swatch picker markup: the 8 palette colors, your custom colors, and "+" for any color. */
export function swatches(name, selected) {
  const sel = isHex(selected) ? selected.toLowerCase() : selected;
  const customs = customColorsInUse();
  if (isHex(sel) && !customs.includes(sel)) customs.unshift(sel);
  const sw = (val, bg, title) => `
    <label class="swatch" style="--sw:${bg}" title="${esc(title)}"><input type="radio" name="${name}" value="${val}" ${val === sel ? 'checked' : ''} aria-label="${esc(title)}"><span></span></label>`;
  return `<div class="swatches" role="radiogroup" data-swatches="${name}">
    ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => sw(i, `var(--c${i})`, COLOR_NAMES[i])).join('')}
    ${customs.map((c) => sw(c, c, c)).join('')}
    <button type="button" class="swatch-add" data-swatch-add title="Pick any color" aria-label="Pick any color">${icon('plus', 14)}</button>
  </div>`;
}

/** The chosen color from a swatch field: palette index or "#rrggbb". */
export function readSwatch(scope, name = 'color', fallback = 0) {
  const r = $(`[data-swatches="${name}"] input[type=radio]:checked`, scope);
  if (!r) return fallback;
  return isHex(r.value) ? r.value.toLowerCase() : +r.value;
}

function selectInGroup(group, c) {
  const name = group.dataset.swatches;
  let input = $$('input[type=radio]', group).find((i) => (isHex(c) ? i.value.toLowerCase() === c : i.value === String(c)));
  if (!input) {
    // Reuse the swatch made by this picking session, or add a new one before "+".
    let label = $('.swatch[data-picked]', group);
    if (!label) {
      label = document.createElement('label');
      label.className = 'swatch';
      label.dataset.picked = '1';
      label.innerHTML = `<input type="radio" name="${name}"><span></span>`;
      group.insertBefore(label, $('[data-swatch-add]', group));
    }
    input = $('input', label);
    input.value = c;
    label.style.setProperty('--sw', c);
    label.title = c;
    input.setAttribute('aria-label', c);
  }
  input.checked = true;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

document.addEventListener('click', (e) => {
  const add = e.target.closest('[data-swatch-add]');
  if (!add) return;
  const group = add.closest('[data-swatches]');
  $$('.swatch[data-picked]', group).forEach((l) => delete l.dataset.picked);
  const cur = readSwatch(group.parentElement, group.dataset.swatches, 0);
  openColorPicker(add, cur, (c) => selectInGroup(group, c));
});
