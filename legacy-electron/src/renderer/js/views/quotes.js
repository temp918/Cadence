// The quote card on Today, and its settings: the list of quotes, adding and editing them, and the daily reminder.
import { state, commit, newId, undo, onChange, settings, quoteNotifiedFor } from '../store.js';
import { openModal, toast, confirmDialog } from '../ui.js';
import { quotes, findQuote, quoteLabel, quoteOfTheDay, shuffleQuote } from '../quotes.js';
import { imagesHtml, imageFieldHtml, bindImageFields, readImages, imagesBusy, imgUrl, cleanImages } from '../images.js';
import { esc, icon, minToHHMM, hhmmToMin, dateKey, $ } from '../util.js';

/** The words of a quote (or a picture of them) and who said it. */
export function quoteBody(q, { thumb = false } = {}) {
  return `${imagesHtml(q.images, { cls: 'quote-imgs', thumb })}
    ${q.text ? `<blockquote class="quote-text">${esc(q.text)}</blockquote>` : ''}
    ${q.by ? `<div class="quote-by">— ${esc(q.by)}</div>` : ''}`;
}

/** "Your quote" on Today: one picked at random each day, a button for another, and the settings button. */
export function quoteCardHtml() {
  const q = quoteOfTheDay();
  const n = quotes().length;
  const head = `<div class="card-head"><h2 class="quote-label">${icon('quote', 16)}Your quote</h2>
      <div class="quote-nav">
        ${n > 1 ? `<button class="icon-btn sm" data-quote-shuffle aria-label="Show another quote" title="Show another quote">${icon('shuffle', 16)}</button>` : ''}
        <button class="icon-btn sm" data-quote-settings aria-label="Quote settings" title="Quote settings">${icon('settings', 16)}</button>
      </div></div>`;
  if (!q) {
    return `<section class="card quote-today empty">${head}
      <div class="quote-empty"><p class="muted">Add a quote you want to see every day.</p>
      <button class="btn sm" data-quote-add>${icon('plus', 14)}Add a quote</button></div></section>`;
  }
  return `<section class="card quote-today" data-quote="${q.id}">${head}${quoteBody(q)}</section>`;
}

/** Clicks on the quote card. True when handled. */
export function handleQuoteClick(e) {
  if (e.target.closest('[data-quote-shuffle]')) { shuffleQuote(); return true; }
  if (e.target.closest('[data-quote-settings]')) { openQuoteSettings(); return true; }
  if (e.target.closest('[data-quote-add]')) { openQuoteEditor(); return true; }
  return false;
}

// ---------------------------------------------------------------- settings
function listHtml() {
  const list = quotes();
  if (!list.length) return '<p class="muted quote-none">No quotes yet. Add one, and Cadence shows it on Today.</p>';
  const todayId = state.data.quotePick?.date === dateKey(new Date()) ? state.data.quotePick.id : null;
  return `<ul class="quote-list">${list.map((q) => {
    const im = cleanImages(q.images)[0];
    return `<li class="quote-row" data-qid="${q.id}">
      <span class="qr-thumb">${im ? `<img class="cimg" src="${imgUrl(im, true)}" alt="" draggable="false">` : icon('quote', 18)}</span>
      <span class="qr-main"><span class="qr-text">${esc(q.text ? quoteLabel(q) : im ? 'Picture' : 'Quote')}</span>${q.by ? `<span class="qr-by">— ${esc(q.by)}</span>` : ''}</span>
      ${q.id === todayId ? '<span class="qr-today">Today</span>' : ''}
      <button type="button" class="icon-btn sm" data-q-edit aria-label="Edit quote" title="Edit">${icon('edit', 16)}</button>
      <button type="button" class="icon-btn sm" data-q-del aria-label="Delete quote" title="Delete">${icon('trash', 16)}</button>
    </li>`;
  }).join('')}</ul>`;
}

export function openQuoteSettings() {
  const s = settings();
  const body = `<div class="form quote-settings">
    <div class="field">
      <span>Daily reminder</span>
      <div class="remind-row">
        <label class="check"><input type="checkbox" name="qremind" ${s.quoteRemind ? 'checked' : ''}><span>Show me my quote every day at</span></label>
        <input type="time" name="qtime" value="${minToHHMM(s.quoteTime)}" aria-label="Reminder time" ${s.quoteRemind ? '' : 'disabled'}>
      </div>
      <small class="hint">Each day Cadence picks one of your quotes at random for Today.</small>
    </div>
    <div class="field"><span>Your quotes <b class="qcount" data-qcount>${quotes().length || ''}</b></span><div data-qlist>${listHtml()}</div></div>
  </div>`;
  const m = openModal({
    title: 'Quote settings',
    width: 520,
    body,
    actions: [
      { label: 'Add quote', icon: 'plus', left: true, onClick: () => { openQuoteEditor(); return true; } },
      { label: 'Done', kind: 'primary' },
    ],
    onMount(el) {
      const remind = $('[name=qremind]', el);
      const time = $('[name=qtime]', el);
      const saveReminder = () => {
        const t = hhmmToMin(time.value) ?? settings().quoteTime;
        time.disabled = !remind.checked;
        commit((d) => {
          d.settings.quoteRemind = remind.checked;
          d.settings.quoteTime = t;
          d.quoteNotified = quoteNotifiedFor(t); // a time already past today waits for tomorrow
        });
      };
      remind.addEventListener('change', saveReminder);
      time.addEventListener('change', saveReminder);
      el.addEventListener('click', async (e) => {
        const row = e.target.closest('[data-qid]');
        if (!row) return;
        if (e.target.closest('[data-q-edit]')) openQuoteEditor(row.dataset.qid);
        else if (e.target.closest('[data-q-del]')) deleteQuote(row.dataset.qid);
      });
    },
  });
  // Keep the list current while it's open (added, edited, deleted or undone).
  const off = onChange(() => {
    $('[data-qlist]', m.el).innerHTML = listHtml();
    $('[data-qcount]', m.el).textContent = quotes().length || '';
  });
  m.done.then(off);
  return m;
}

async function deleteQuote(id) {
  const q = findQuote(id);
  if (!q) return;
  if (!(await confirmDialog('Delete this quote?', `“${quoteLabel(q)}” will be removed.`))) return;
  commit((d) => { d.quotes = d.quotes.filter((x) => x.id !== id); }, { undo: true });
  toast('Quote deleted', { action: { label: 'Undo', fn: undo } });
}

// ---------------------------------------------------------------- editor
export function openQuoteEditor(id = null) {
  const q = id ? findQuote(id) : null;
  const body = `<form class="form quote-form">
    <label class="field"><span>Quote <em class="opt">or paste a picture of it</em></span><textarea name="qtext" rows="3" maxlength="1000" placeholder="Type the quote, or paste a picture of it here (Ctrl+V)" autofocus>${esc(q?.text || '')}</textarea></label>
    <label class="field"><span>By <em class="opt">optional</em></span><input type="text" name="qby" maxlength="100" placeholder="Who said or wrote it" value="${esc(q?.by || '')}"></label>
    ${imageFieldHtml('images', q?.images || [])}
    <div class="form-error" data-err></div>
  </form>`;
  return openModal({
    title: q ? 'Edit quote' : 'New quote',
    width: 480,
    body,
    actions: [
      ...(q ? [{ label: 'Delete', kind: 'danger-ghost', icon: 'trash', left: true, onClick: (close) => { close(); deleteQuote(q.id); return true; } }] : []),
      { label: 'Cancel', kind: 'ghost' },
      { label: q ? 'Save' : 'Add quote', kind: 'primary', onClick: (close, api) => (save(api.el, close) ? undefined : true) },
    ],
    onMount(el) { bindImageFields(el); },
  });

  function save(el, close) {
    const err = $('[data-err]', el);
    if (imagesBusy(el)) { err.textContent = 'One moment, the picture is still being added.'; return false; }
    const images = readImages(el, 'images');
    const text = $('[name=qtext]', el).value.trim();
    if (!text && !images.length) { err.textContent = 'Type the quote, or paste a picture of it.'; return false; }
    const fields = { text, by: $('[name=qby]', el).value.trim(), images };
    if (q) commit((d) => Object.assign(d.quotes.find((x) => x.id === q.id), fields));
    else {
      commit((d) => d.quotes.push({ id: newId(), ...fields, createdAt: Date.now() }));
      toast(quotes().length > 1 ? 'Quote added · one is picked at random each day' : 'Quote added');
    }
    close();
    return true;
  }
}
