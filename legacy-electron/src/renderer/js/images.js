// Pictures on blocks, to-dos, reminders, goals, quotes, trackers and flashcards.
//
// Paste a picture (Ctrl+V) into a text box, drop one on it, or use "Add picture".
// Pictures are shrunk to at most 2048 px, saved as files in the data folder (with a small
// thumbnail for lists), and items keep only a reference: { id, w, h }.
import { esc, icon, $, $$ } from './util.js';
import { toast } from './ui.js';

const MAX_SIDE = 2048;
const THUMB_SIDE = 360;
const MAX_INPUT = 40 * 1024 * 1024;

export const imgUrl = (im, thumb = false) => `cadence-img://${thumb ? 't' : 'i'}/${encodeURIComponent(im.id)}`;
export const hasImages = (list) => Array.isArray(list) && list.length > 0;
export const cleanImages = (list) => (Array.isArray(list) ? list.filter((im) => im && typeof im.id === 'string') : []);
export const sameImages = (a, b) => JSON.stringify(cleanImages(a).map((x) => x.id)) === JSON.stringify(cleanImages(b).map((x) => x.id));

/** Every picture id the data refers to (used to clean up unused files and to build backups). */
export function referencedImageIds(data) {
  const ids = new Set();
  JSON.stringify(data, (k, v) => {
    if (v && typeof v === 'object' && typeof v.id === 'string' && /^im-[a-z0-9]+\.(jpg|png|gif|webp)$/.test(v.id)) ids.add(v.id);
    return v;
  });
  return [...ids];
}

// ---------------------------------------------------------------- saving
/** Shrink and save one picture file. Resolves to { id, w, h }. */
export async function ingest(file) {
  if (!file || !/^image\//.test(file.type)) throw new Error('That isn’t a picture.');
  if (file.size > MAX_INPUT) throw new Error('That picture is too big (over 40 MB).');
  const bmp = await createImageBitmap(file);
  const w0 = bmp.width, h0 = bmp.height;
  const encode = async (side, type, quality) => {
    const s = Math.min(1, side / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * s)), h = Math.max(1, Math.round(h0 * s));
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext('2d');
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, w, h);
    return { bytes: new Uint8Array(await (await c.convertToBlob({ type, quality })).arrayBuffer()), w, h };
  };
  try {
    let main;
    let ext;
    if (file.type === 'image/gif' && file.size <= 15 * 1024 * 1024) {
      // Keep GIFs as they are so animations still play.
      main = { bytes: new Uint8Array(await file.arrayBuffer()), w: w0, h: h0 };
      ext = 'gif';
    } else if (file.type === 'image/png') {
      main = await encode(MAX_SIDE, 'image/png'); // keeps transparency (screenshots, logos)
      ext = 'png';
      // A photo saved as PNG can be enormous; JPEG is plenty for those.
      if (main.bytes.length > 6 * 1024 * 1024) { main = await encode(MAX_SIDE, 'image/jpeg', 0.9); ext = 'jpg'; }
    } else {
      main = await encode(MAX_SIDE, 'image/jpeg', 0.9);
      ext = 'jpg';
    }
    const thumb = Math.max(w0, h0) > THUMB_SIDE ? (await encode(THUMB_SIDE, 'image/jpeg', 0.85)).bytes : null;
    const id = await window.cadence.images.save(main.bytes, ext, thumb);
    return { id, w: main.w, h: main.h };
  } finally {
    bmp.close();
  }
}

/** Open the file picker for pictures; resolves to the chosen files (empty if cancelled). */
export function pickImageFiles({ multiple = true } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = multiple;
    input.addEventListener('change', () => resolve([...input.files]), { once: true });
    input.addEventListener('cancel', () => resolve([]), { once: true });
    input.click();
  });
}

/** Picture files in a paste or drop (clipboard pictures from a browser or screenshot tool count too). */
export function imageFilesFrom(dt) {
  if (!dt) return [];
  const out = [];
  for (const it of dt.items || []) {
    if (it.kind === 'file' && it.type.startsWith('image/')) { const f = it.getAsFile(); if (f) out.push(f); }
  }
  if (!out.length) for (const f of dt.files || []) if (f.type.startsWith('image/')) out.push(f);
  return out;
}

/** Save several files; failures show a toast and are skipped. */
export async function ingestAll(files) {
  const out = [];
  for (const f of files) {
    try { out.push(await ingest(f)); } catch (e) { console.warn('picture not added', e); toast(e.message && !/decode|source/i.test(e.message) ? e.message : 'That picture couldn’t be read.'); }
  }
  return out;
}

/**
 * Call `onFiles(files, target)` when a picture is pasted into, or dropped on, `el`.
 * Pasted text still pastes normally.
 */
export function onImagePaste(el, onFiles) {
  el.addEventListener('paste', (e) => {
    const files = imageFilesFrom(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    onFiles(files, e.target);
  });
  el.addEventListener('dragover', (e) => {
    if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
  });
  el.addEventListener('drop', (e) => {
    const files = imageFilesFrom(e.dataTransfer);
    if (!files.length) return;
    e.preventDefault();
    onFiles(files, e.target);
  });
}

// ---------------------------------------------------------------- showing
/**
 * A row of pictures. Clicking one opens it full size.
 * opts: { cls, thumb (use thumbnails, default true), still (not clickable, for use inside buttons) }
 */
export function imagesHtml(list, { cls = '', thumb = true, still = false } = {}) {
  const ims = cleanImages(list);
  if (!ims.length) return '';
  return `<div class="imgs ${cls}" data-imgs="${esc(JSON.stringify(ims.map((x) => x.id)))}">${ims.map((im) => {
    const img = `<img class="cimg" src="${imgUrl(im, thumb)}" alt="" draggable="false" decoding="async" ${im.w && im.h ? `width="${im.w}" height="${im.h}" style="aspect-ratio:${im.w}/${im.h}"` : ''}>`;
    return still ? `<span class="img-thumb">${img}</span>`
      : `<button type="button" class="img-thumb" data-img-view="${esc(im.id)}" title="View picture" aria-label="View picture">${img}</button>`;
  }).join('')}</div>`;
}

// A broken picture (e.g. a backup restored without its files) hides instead of showing a broken icon.
document.addEventListener('error', (e) => {
  const t = e.target;
  if (t && t.tagName === 'IMG' && t.classList.contains('cimg')) t.closest('.img-thumb')?.classList.add('broken');
}, true);

// ---------------------------------------------------------------- full-size viewer
let lightbox = null;
function openViewer(ids, i) {
  closeViewer();
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Picture');
  const draw = () => {
    box.innerHTML = `<img class="lb-img" src="${imgUrl({ id: ids[i] })}" alt="">
      <button class="icon-btn lb-close" data-lb-close aria-label="Close" title="Close (Esc)">${icon('close')}</button>
      ${ids.length > 1 ? `<button class="icon-btn lb-prev" data-lb="-1" aria-label="Previous picture">${icon('left')}</button>
        <button class="icon-btn lb-next" data-lb="1" aria-label="Next picture">${icon('right')}</button>
        <div class="lb-count">${i + 1} / ${ids.length}</div>` : ''}`;
  };
  const step = (d) => { i = (i + d + ids.length) % ids.length; draw(); };
  box.addEventListener('click', (e) => {
    const s = e.target.closest('[data-lb]');
    if (s) { step(+s.dataset.lb); return; }
    if (e.target.closest('.lb-img')) return;
    closeViewer();
  });
  const onKey = (e) => {
    if (e.key === 'Escape') closeViewer();
    else if (e.key === 'ArrowLeft' && ids.length > 1) step(-1);
    else if (e.key === 'ArrowRight' && ids.length > 1) step(1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('keydown', onKey, true);
  box._onKey = onKey;
  draw();
  document.body.appendChild(box);
  lightbox = box;
}
export function closeViewer() {
  if (!lightbox) return;
  window.removeEventListener('keydown', lightbox._onKey, true);
  lightbox.remove();
  lightbox = null;
}
// Capture phase, so opening a picture never also triggers the card or row it sits on.
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-img-view]');
  if (!b || b.closest('.img-field')) return;
  e.preventDefault();
  e.stopPropagation();
  const ids = JSON.parse(b.closest('[data-imgs]')?.dataset.imgs || '[]');
  const i = Math.max(0, ids.indexOf(b.dataset.imgView));
  openViewer(ids.length ? ids : [b.dataset.imgView], i);
}, true);

// ---------------------------------------------------------------- editing (dialogs)
const fields = new WeakMap(); // field element -> { list, max, busy }

/** The picture area of a form. Pair with bindImageFields(). */
export function imageFieldHtml(name, list, { max = 8, label = 'Pictures' } = {}) {
  return `<div class="field img-field" data-img-field="${esc(name)}" data-max="${max}" data-init="${esc(JSON.stringify(cleanImages(list)))}">
    <span>${esc(label)} <em class="opt">optional</em></span>
    <div class="img-field-body">
      <div class="img-field-list" data-img-list></div>
      <button type="button" class="img-add" data-img-add title="Add a picture from a file">${icon('image', 18)}<span>Add picture</span></button>
    </div>
    <small class="img-hint">Tip: paste a picture into any box here with Ctrl+V, or drop one on it.</small>
  </div>`;
}

function drawField(f) {
  const st = fields.get(f);
  $('[data-img-list]', f).innerHTML = st.list.map((im, i) => `<div class="img-chip">
      <button type="button" class="img-thumb" data-img-view="${esc(im.id)}" data-img-local title="View picture"><img class="cimg" src="${imgUrl(im, true)}" alt="" draggable="false"></button>
      <button type="button" class="img-rm" data-img-rm="${i}" aria-label="Remove picture" title="Remove picture">${icon('close', 12)}</button>
    </div>`).join('') + (st.busy ? `<div class="img-chip busy" aria-label="Adding picture"><span class="spinner"></span></div>` : '');
  $('[data-img-add]', f).hidden = st.list.length + st.busy >= st.max;
}

async function addTo(f, files) {
  const st = fields.get(f);
  const room = st.max - st.list.length;
  if (room <= 0 && st.max > 1) { toast(`Up to ${st.max} pictures`); return; }
  // A single-picture field swaps its picture for the new one.
  const take = files.slice(0, Math.max(1, room));
  st.busy = take.length;
  drawField(f);
  const added = await ingestAll(take);
  st.busy = 0;
  if (st.max === 1) { if (added.length) st.list = added.slice(0, 1); } else st.list = [...st.list, ...added];
  drawField(f);
  f.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Wire every picture field inside `scope`; pasting or dropping a picture anywhere in `scope` adds it. */
export function bindImageFields(scope) {
  const all = $$('[data-img-field]', scope);
  for (const f of all) {
    fields.set(f, { list: JSON.parse(f.dataset.init || '[]'), max: +f.dataset.max || 8, busy: 0 });
    drawField(f);
    $('[data-img-add]', f).addEventListener('click', async () => {
      const files = await pickImageFiles({ multiple: (+f.dataset.max || 8) > 1 });
      if (files.length) addTo(f, files);
    });
    f.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-img-rm]');
      if (rm) {
        fields.get(f).list.splice(+rm.dataset.imgRm, 1);
        drawField(f);
        f.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      const v = e.target.closest('[data-img-local]');
      if (v) {
        const ids = fields.get(f).list.map((x) => x.id);
        openViewer(ids, Math.max(0, ids.indexOf(v.dataset.imgView)));
      }
    });
  }
  if (!all.length) return;
  onImagePaste(scope, (files, target) => {
    const f = target.closest?.('[data-img-scope]')?.querySelector('[data-img-field]') || all[0];
    addTo(f, files);
  });
}

/** The pictures currently in field `name`. */
export function readImages(scope, name) {
  const f = $(`[data-img-field="${name}"]`, scope);
  return f && fields.get(f) ? fields.get(f).list.map((x) => ({ ...x })) : [];
}
/** True while a picture is still being saved. */
export function imagesBusy(scope) {
  return $$('[data-img-field]', scope).some((f) => fields.get(f)?.busy);
}
