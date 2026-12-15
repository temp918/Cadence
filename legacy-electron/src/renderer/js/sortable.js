// Drag-to-reorder for lists and grids. The dragged element itself moves through the
// list as you drag (no floating copy), then onDrop gets the new order of ids.
import { $$ } from './util.js';

/**
 * listEl:  the container whose direct children are the items
 * item:    selector for the items
 * handle:  selector for the drag handle inside an item
 * idOf:    item element -> id
 * onDrop:  (ids in new order) => void, only called when the order changed
 */
export function makeSortable(listEl, { item, handle, idOf, onDrop }) {
  if (!listEl) return;
  const items = () => $$(`:scope > ${item}`, listEl);
  listEl.addEventListener('pointerdown', (e) => {
    const h = e.target.closest(handle);
    if (!h || e.button !== 0 || !listEl.contains(h)) return;
    const el = h.closest(item);
    if (!el || el.parentElement !== listEl) return;
    e.preventDefault();
    h.setPointerCapture?.(e.pointerId);
    const before = items().map(idOf).join();
    const scroller = listEl.closest('.view') || document.scrollingElement;
    let started = false;
    let skip = null; // the item we just swapped with; ignored until the pointer leaves it
    const x0 = e.clientX, y0 = e.clientY;
    let lastY = e.clientY;
    let scrollTimer = null;

    const hit = (x, y) => items().find((c) => {
      if (c === el) return false;
      const b = c.getBoundingClientRect();
      return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    });
    const reorderAt = (x, y) => {
      const over = hit(x, y);
      if (!over) { skip = null; return; }
      if (over === skip) return;
      const list = items();
      const from = list.indexOf(el), to = list.indexOf(over);
      listEl.insertBefore(el, from < to ? over.nextSibling : over);
      skip = over;
    };
    const move = (ev) => {
      if (!started) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
        started = true;
        el.classList.add('sorting-item');
        listEl.classList.add('sorting');
        document.body.classList.add('is-sorting');
      }
      lastY = ev.clientY;
      reorderAt(ev.clientX, ev.clientY);
      // Scroll the page when dragging near its top or bottom edge.
      clearInterval(scrollTimer);
      const r = scroller.getBoundingClientRect();
      const edge = 48;
      const dir = lastY < r.top + edge ? -1 : lastY > r.bottom - edge ? 1 : 0;
      if (dir) scrollTimer = setInterval(() => { scroller.scrollTop += dir * 14; reorderAt(ev.clientX, lastY); }, 16);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      clearInterval(scrollTimer);
      el.classList.remove('sorting-item');
      listEl.classList.remove('sorting');
      document.body.classList.remove('is-sorting');
      if (!started || !el.isConnected) return;
      const ids = items().map(idOf);
      if (ids.join() !== before) onDrop(ids);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}
