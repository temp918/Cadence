// Renders the corner alarm pop-up from state sent by the main window, and reports clicks back.
import { esc, icon, fmtDuration } from './util.js';

const root = document.getElementById('popup');
let items = [];

function times() {
  const now = Date.now();
  root.querySelectorAll('[data-over]').forEach((el) => {
    const ms = now - +el.dataset.over;
    el.textContent = ms >= 1000 ? `${fmtDuration(ms)} ago` : 'just now';
  });
}

function render() {
  const n = items.length;
  root.innerHTML = `
    <div class="pp-head">
      <img src="../assets/icon.png" alt=""><span class="grow">Cadence${n > 1 ? ` · ${n} alerts` : ''}</span>
      <button class="btn ghost sm" data-a="open" title="Open Cadence">Open</button>
      <button class="icon-btn" data-a="all" aria-label="${n > 1 ? 'Dismiss all' : 'Dismiss'}" title="${n > 1 ? 'Dismiss all' : 'Dismiss'}">${icon('close', 16)}</button>
    </div>
    <div class="pp-list">${items.map((it) => `
      <section class="pp-item" data-kind="${esc(it.kind)}" data-id="${esc(it.id)}">
        <div class="pp-kind">${icon('bell', 13)}${esc(it.label)}</div>
        ${it.img ? `<img class="pp-img" src="${esc(it.img)}" alt="" ${it.imgRatio ? `style="aspect-ratio:${+it.imgRatio}"` : ''}>` : ''}
        <div class="pp-title">${esc(it.title)}</div>
        ${it.sub ? `<div class="pp-sub">${esc(it.sub)}</div>` : ''}
        ${it.over ? `<div class="pp-over" data-over="${+it.over}"></div>` : ''}
        <div class="pp-actions">${it.actions.map((b) => `<button class="btn ${b.primary ? 'primary' : ''}" data-a="${esc(b.a)}">${esc(b.label)}</button>`).join('')}</div>
      </section>`).join('')}
    </div>`;
  times();
  // Full content height (the list itself scrolls only past the window size cap).
  requestAnimationFrame(() => {
    const head = root.querySelector('.pp-head');
    const list = root.querySelector('.pp-list');
    const content = [...list.children].reduce((h, c) => h + c.offsetHeight, 0);
    window.popup.resize(head.offsetHeight + content + 2);
  });
}

window.popup.onState((st) => {
  document.documentElement.dataset.theme = st.dark ? 'dark' : 'light';
  items = st.items || [];
  render();
  document.body.classList.add('ready');
});

root.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const it = b.closest('[data-kind]');
  window.popup.action({ a: b.dataset.a, kind: it ? it.dataset.kind : null, id: it ? it.dataset.id : null });
});
setInterval(times, 1000);
