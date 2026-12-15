// Reusable UI primitives: modal dialogs, choice prompts, toasts, popover menus.
import { esc, icon } from './util.js';
import { closeColorPicker } from './colorpicker.js';

const modalStack = [];

/**
 * Open a modal. `body` is an HTML string. `actions` are buttons rendered in the footer:
 * { label, kind: 'primary'|'danger'|'ghost', value, onClick(close) => keepOpen?, left }
 * Returns { el, close, done: Promise<value> }.
 */
export function openModal({ title, body = '', actions = [], width = 460, onMount, className = '', dismissible = true }) {
  const root = document.getElementById('modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal ${className}" role="dialog" aria-modal="true" style="width:${width}px">
      ${title ? `<div class="modal-head"><h2>${esc(title)}</h2>${dismissible ? `<button class="icon-btn" data-x aria-label="Close">${icon('close')}</button>` : ''}</div>` : ''}
      <div class="modal-body">${body}</div>
      ${actions.length ? `<div class="modal-foot">
        <div class="left">${actions.filter((a) => a.left).map(btn).join('')}</div>
        <div class="right">${actions.filter((a) => !a.left).map(btn).join('')}</div>
      </div>` : ''}
    </div>`;
  function btn(a) {
    const i = actions.indexOf(a);
    return `<button class="btn ${a.kind || ''}" data-act="${i}">${a.icon ? icon(a.icon, 16) : ''}${esc(a.label)}</button>`;
  }
  let resolve;
  const done = new Promise((r) => (resolve = r));
  const prevFocus = document.activeElement;
  let closed = false;
  function close(value = null) {
    if (closed) return;
    closed = true;
    closeColorPicker();
    wrap.classList.add('closing');
    const i = modalStack.indexOf(api);
    if (i >= 0) modalStack.splice(i, 1);
    setTimeout(() => wrap.remove(), 120);
    if (prevFocus && prevFocus.focus) prevFocus.focus();
    resolve(value);
  }
  const api = { el: wrap.querySelector('.modal') || wrap, close, done, dismissible, submit: null };
  modalStack.push(api);
  root.appendChild(wrap);

  wrap.addEventListener('mousedown', (e) => {
    if (e.target === wrap && dismissible) wrap.dataset.downOnBackdrop = '1';
  });
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap && wrap.dataset.downOnBackdrop) close(null);
    delete wrap.dataset.downOnBackdrop;
    if (e.target.closest('[data-x]')) close(null);
    const b = e.target.closest('[data-act]');
    if (b) {
      const a = actions[+b.dataset.act];
      if (a.onClick) {
        const keep = a.onClick(close, api);
        if (keep === true) return;
      }
      close(a.value ?? a.label);
    }
  });
  const primary = actions.find((a) => a.kind === 'primary');
  if (primary) {
    api.submit = () => wrap.querySelector(`[data-act="${actions.indexOf(primary)}"]`).click();
  }
  if (onMount) onMount(api.el, api);
  requestAnimationFrame(() => {
    const f = api.el.querySelector('[autofocus]') || api.el.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select');
    if (f) { f.focus(); if (f.select && f.type === 'text') f.select(); }
  });
  return api;
}

export function topModal() { return modalStack[modalStack.length - 1]; }

document.addEventListener('keydown', (e) => {
  const m = topModal();
  if (!m) return;
  if (document.getElementById('alarm-root')?.classList.contains('open')) return; // the ringing alarm has the keyboard
  if (e.key === 'Escape' && m.dismissible) { e.preventDefault(); m.close(null); }
  else if (e.key === 'Enter' && m.submit && !e.shiftKey && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    m.submit();
  }
}, true);

/** Ask the user to pick one option. Resolves to the option's value, or null if dismissed. */
export function choose(title, message, options) {
  return openModal({
    title,
    width: 420,
    body: `${message ? `<p class="muted">${esc(message)}</p>` : ''}
      <div class="choice-list">${options.map((o, i) => `<button class="choice ${o.kind || ''}" data-choice="${i}">
        <span class="choice-label">${esc(o.label)}</span>${o.hint ? `<span class="choice-hint">${esc(o.hint)}</span>` : ''}</button>`).join('')}</div>`,
    actions: [{ label: 'Cancel', kind: 'ghost', value: null }],
    onMount(el, api) {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-choice]');
        if (b) api.close(options[+b.dataset.choice].value);
      });
    },
  }).done;
}

export function confirmDialog(title, message, okLabel = 'Delete', kind = 'danger') {
  return openModal({
    title,
    width: 400,
    body: `<p class="muted">${esc(message)}</p>`,
    actions: [{ label: 'Cancel', kind: 'ghost', value: false }, { label: okLabel, kind, value: true }],
  }).done.then((v) => v === true);
}

/** Scope prompt for editing/deleting one day of a repeating block. */
export function chooseScope(verb, allowOne = true) {
  const opts = [];
  if (allowOne) opts.push({ label: 'This day only', hint: 'Other days stay as they are', value: 'one' });
  opts.push({ label: 'This and following days', hint: 'Earlier days keep the old schedule', value: 'following' });
  opts.push({ label: 'All days', hint: 'Change the whole weekly routine', value: 'all' });
  return choose(`${verb} repeating block`, null, opts);
}

let toastTimer = null;
export function toast(message, { action, timeout = 4500 } = {}) {
  const el = document.getElementById('toast');
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button class="toast-btn">${esc(action.label)}</button>` : ''}`;
  el.classList.add('show');
  if (action) el.querySelector('.toast-btn').onclick = () => { hideToast(); action.fn(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, timeout);
}
export function hideToast() {
  document.getElementById('toast').classList.remove('show');
}

/** Small popover menu anchored to an element. items: { label, icon, danger, fn } | 'sep' */
export function popMenu(anchor, items) {
  closeMenus();
  const m = document.createElement('div');
  m.className = 'menu';
  m.innerHTML = items.map((it, i) => (it === 'sep' ? '<div class="menu-sep"></div>'
    : `<button class="menu-item ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? icon(it.icon, 16) : ''}<span>${esc(it.label)}</span></button>`)).join('');
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const mw = m.offsetWidth, mh = m.offsetHeight;
  let left = r.right - mw, top = r.bottom + 4;
  if (left < 8) left = r.left;
  if (top + mh > window.innerHeight - 8) top = r.top - mh - 4;
  m.style.left = `${left}px`;
  m.style.top = `${top}px`;
  m.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    closeMenus();
    items[+b.dataset.i].fn();
  });
  setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
  function outside(e) {
    if (!m.contains(e.target)) closeMenus();
  }
  m._outside = outside;
}
export function closeMenus() {
  closeColorPicker();
  document.querySelectorAll('.menu').forEach((m) => {
    document.removeEventListener('mousedown', m._outside, true);
    m.remove();
  });
}

export { swatches } from './colorpicker.js';
