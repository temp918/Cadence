// Flashcards: make sets of cards, then study them with Learn (multiple choice → typing from
// memory → spaced reviews) or flip through them as classic flashcards.
import { state, commit, undo, newId } from '../store.js';
import { openModal, toast, popMenu, confirmDialog } from '../ui.js';
import { swatches, readSwatch } from '../colorpicker.js';
import { makeSortable } from '../sortable.js';
import {
  STAGES, sets, findSet, setStats, newCard, questionFor, nextRound, recordAnswer,
  gradeTyped, resetProgress, daysUntil, parseImport, sideOf, cardHasContent,
} from '../flashcards.js';
import { imagesHtml, onImagePaste, ingestAll, pickImageFiles } from '../images.js';
import { esc, icon, colorVar, dateKey, $, $$ } from '../util.js';
import { shortDate } from '../todo.js';

/** Page state survives switching tabs, so a Learn session can be resumed. */
export const fc = { mode: 'list', setId: null, session: null, flip: null };
let root = null;
let advanceTimer = null;
const STAGE_COLORS = ['var(--text-3)', 'var(--c1)', 'var(--c3)', 'var(--c5)'];
const set = () => findSet(fc.setId);
const go = (mode, setId = fc.setId) => { fc.mode = mode; fc.setId = setId; render(root); };
const silent = (fn) => commit(fn, { silent: true });

// ---------------------------------------------------------------- shared bits
function masteryBar(st, { big = false } = {}) {
  if (!st.total) return `<div class="fc-bar ${big ? 'big' : ''}"></div>`;
  return `<div class="fc-bar ${big ? 'big' : ''}" role="img" aria-label="${STAGES.map((s, i) => `${st.counts[i]} ${s}`).join(', ')}">${
    [3, 2, 1, 0].map((i) => (st.counts[i] ? `<div style="width:${(st.counts[i] / st.total) * 100}%;background:${STAGE_COLORS[i]}" title="${st.counts[i]} ${STAGES[i]}"></div>` : '')).join('')}</div>`;
}
function reviewLine(st) {
  if (!st.total) return 'No cards yet';
  if (st.due) return `<b class="fc-due">${st.due} due for review</b>`;
  if (st.mastered === st.total && st.next) {
    const n = daysUntil(st.next);
    return `All mastered · next review ${n <= 1 ? 'tomorrow' : `in ${n} days`}`;
  }
  return `${st.mastered} of ${st.total} mastered`;
}
/** The picture on one side of a card in the editor, with a remove button. */
function sideImgHtml(c, side) {
  const ims = c[`${side}Images`] || [];
  return ims.length ? `<span class="img-chip">${imagesHtml(ims)}<button type="button" class="img-rm" data-side-rm aria-label="Remove picture" title="Remove picture">${icon('close', 12)}</button></span>` : '';
}
const stagePill = (c) => `<span class="fc-pill" style="--pc:${STAGE_COLORS[c.stage || 0]}">${STAGES[c.stage || 0]}</span>`;

// ---------------------------------------------------------------- set list
function renderList(container) {
  const all = sets();
  container.innerHTML = `
    <div class="page fc-page">
      <header class="toolbar">
        <div class="tb-left"><div><h1>Flashcards</h1><p class="sub">Make sets of cards, then study them with Learn: multiple choice, then typing from memory, then spaced reviews so it sticks.</p></div></div>
        <div class="tb-right">
          <button class="btn" data-import-new>${icon('upload', 16)}Import</button>
          <button class="btn primary" data-new-set>${icon('plus', 16)}New set</button>
        </div>
      </header>
      ${all.length ? `<div class="fc-grid">${all.map((s) => {
    const st = setStats(s);
    return `<button class="card fc-set" data-open-set="${s.id}" style="--sc:${colorVar(s.color)}">
          <div class="fc-set-title">${esc(s.title || 'Untitled set')}</div>
          <div class="fc-set-meta">${st.total} ${st.total === 1 ? 'card' : 'cards'}${s.description ? ` · ${esc(s.description)}` : ''}</div>
          ${masteryBar(st)}
          <div class="fc-set-foot">${reviewLine(st)}</div>
        </button>`;
  }).join('')}</div>` : `<div class="card empty-state fc-empty">
        <div class="empty-icon">${icon('cards', 24)}</div>
        <h3>Make your first set</h3>
        <p class="muted">A set is a group of cards on one topic, like “Spanish verbs” or “Biology ch. 4”. Type the cards in, or paste a list to import them.</p>
        <button class="btn primary" data-new-set>${icon('plus', 16)}New set</button>
      </div>`}
    </div>`;
  $('.page', container).addEventListener('click', (e) => {
    if (e.target.closest('[data-new-set]')) return createSet();
    if (e.target.closest('[data-import-new]')) return openImport(null);
    const o = e.target.closest('[data-open-set]');
    if (o) go('set', o.dataset.openSet);
  });
}

function createSet(cards = null) {
  const used = new Set(sets().map((s) => s.color));
  const s = {
    id: newId(), title: '', description: '', color: [0, 1, 2, 3, 4, 5, 6, 7].find((i) => !used.has(i)) ?? 0,
    answerWithTerm: false, cards: cards || [newCard(), newCard(), newCard()], createdAt: Date.now(),
  };
  commit((d) => d.decks.unshift(s), { silent: true });
  go('edit', s.id);
  requestAnimationFrame(() => $('[data-set-title]', root)?.focus());
}

/** Sets left with no title and no card text are dropped (e.g. "New set" then leaving). */
function dropIfEmpty(id) {
  const s = findSet(id);
  if (s && !s.title.trim() && !s.description.trim() && s.cards.every((c) => !cardHasContent(c))) {
    silent((d) => { d.decks = d.decks.filter((x) => x.id !== id); });
    return true;
  }
  return false;
}
/** Drop blank rows and give an untitled set a name. */
function tidy(id) {
  silent((d) => {
    const s = d.decks.find((x) => x.id === id);
    if (!s) return;
    s.cards = s.cards.filter(cardHasContent);
    if (!s.title.trim()) s.title = 'Untitled set';
  });
}

// ---------------------------------------------------------------- one set
function renderSet(container, s) {
  const st = setStats(s);
  const todayK = dateKey(new Date());
  const learnLabel = st.due ? `Review ${st.due} due` : st.mastered === st.total && st.total ? 'Learn (all mastered)' : 'Learn';
  container.innerHTML = `
    <div class="page fc-page fc-set-page" style="--sc:${colorVar(s.color)}">
      <header class="toolbar">
        <div class="tb-left">
          <button class="icon-btn" data-back aria-label="All sets" title="All sets">${icon('back')}</button>
          <div><h1>${esc(s.title || 'Untitled set')}</h1><p class="sub">${s.description ? `${esc(s.description)} · ` : ''}${st.total} ${st.total === 1 ? 'card' : 'cards'}</p></div>
        </div>
        <div class="tb-right">
          <button class="btn" data-edit>${icon('edit', 16)}Edit</button>
          <button class="btn" data-flip ${st.total ? '' : 'disabled'}>${icon('cards', 16)}Flashcards</button>
          <button class="btn primary" data-learn ${st.total ? '' : 'disabled'}>${icon('play', 16)}${learnLabel}</button>
          <button class="icon-btn" data-set-menu aria-label="More" title="More">${icon('more')}</button>
        </div>
      </header>
      <section class="card fc-progress">
        <div class="card-head"><h2>Progress</h2><span class="muted">${reviewLine(st)}</span></div>
        ${masteryBar(st, { big: true })}
        <div class="fc-stages">${STAGES.map((name, i) => `
          <div class="fc-stage"><span class="dot" style="background:${STAGE_COLORS[i]}"></span><b>${st.counts[i]}</b><span>${name}</span></div>`).join('')}
        </div>
      </section>
      <section class="card">
        <div class="card-head"><h2>Cards</h2><span class="muted">${s.answerWithTerm ? 'You see the definition and answer with the term' : 'You see the term and answer with the definition'}</span></div>
        ${s.cards.length ? `<ol class="fc-list">${s.cards.map((c) => `
          <li class="fc-row">
            <div class="fc-term">${esc(c.term)}${imagesHtml(c.termImages, { cls: 'fc-row-imgs' })}</div>
            <div class="fc-def">${esc(c.def)}${imagesHtml(c.defImages, { cls: 'fc-row-imgs' })}</div>
            <div class="fc-row-meta">${stagePill(c)}${c.stage === 3 && c.due ? `<small>${c.due <= todayK ? 'Review due' : `Review ${esc(shortDate(c.due))}`}</small>` : ''}</div>
          </li>`).join('')}</ol>` : `<p class="muted pad">No cards yet. <button class="link" data-edit>Add some</button></p>`}
      </section>
    </div>`;
  $('.page', container).addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) return go('list', null);
    if (e.target.closest('[data-edit]')) return go('edit');
    if (e.target.closest('[data-learn]')) return startLearn(s.id);
    if (e.target.closest('[data-flip]')) return startFlip(s.id);
    const mb = e.target.closest('[data-set-menu]');
    if (mb) {
      popMenu(mb, [
        { label: 'Practice all cards (doesn’t change progress)', icon: 'restart', fn: () => startLearn(s.id, true) },
        { label: s.answerWithTerm ? 'Answer with the definition' : 'Answer with the term', icon: 'routine', fn: () => commit((d) => { const x = d.decks.find((y) => y.id === s.id); x.answerWithTerm = !x.answerWithTerm; }) },
        { label: 'Add cards from a list', icon: 'upload', fn: () => openImport(s.id) },
        'sep',
        { label: 'Reset progress', icon: 'restart', fn: async () => {
          if (!(await confirmDialog('Reset progress?', 'Every card goes back to Not studied and review dates are cleared.', 'Reset'))) return;
          commit((d) => resetProgress(d.decks.find((x) => x.id === s.id)), { undo: true });
          toast('Progress reset', { action: { label: 'Undo', fn: undo } });
        } },
        { label: 'Delete set', icon: 'trash', danger: true, fn: async () => {
          if (!(await confirmDialog(`Delete “${s.title || 'Untitled set'}”?`, `All ${s.cards.length} cards and their progress will be removed.`))) return;
          commit((d) => { d.decks = d.decks.filter((x) => x.id !== s.id); }, { undo: true });
          go('list', null);
          toast('Set deleted', { action: { label: 'Undo', fn: undo } });
        } },
      ]);
    }
  });
}

// ---------------------------------------------------------------- editor (saves as you type)
function renderEdit(container, s) {
  container.innerHTML = `
    <div class="page fc-page fc-edit" style="--sc:${colorVar(s.color)}">
      <header class="toolbar">
        <div class="tb-left"><div><h1>${s.title ? 'Edit set' : 'New set'}</h1><p class="sub">Changes save as you type. Press Tab in the last box to add another card.</p></div></div>
        <div class="tb-right">
          <button class="btn" data-import>${icon('upload', 16)}Import list</button>
          <button class="btn primary" data-done>${icon('check', 16)}Done</button>
        </div>
      </header>
      <section class="card fc-meta">
        <label class="field"><span>Title</span><input type="text" data-set-title data-keep="fc-title" maxlength="80" placeholder="e.g. Spanish verbs" value="${esc(s.title)}"></label>
        <label class="field"><span>Description <em class="opt">optional</em></span><input type="text" data-set-desc data-keep="fc-desc" maxlength="160" placeholder="What's this set for?" value="${esc(s.description)}"></label>
        <div class="field"><span>Color</span>${swatches('setcolor', s.color)}</div>
      </section>
      <ol class="fc-edit-list" data-edit-list>${s.cards.map((c, i) => `
        <li class="card fc-edit-row" data-card="${c.id}">
          <div class="fc-edit-num"><span class="grip" data-card-grip title="Drag to reorder">${icon('grip', 15)}</span><b>${i + 1}</b></div>
          ${['term', 'def'].map((side) => `<div class="fc-edit-field" data-side="${side}">
            <div class="fc-edit-box">
              <textarea rows="1" ${side === 'term' ? 'data-term' : 'data-def'} data-keep="fc-${side === 'term' ? 't' : 'd'}-${c.id}" maxlength="${side === 'term' ? 500 : 1000}" placeholder="${side === 'term' ? 'Term' : 'Definition'}" aria-label="${side === 'term' ? 'Term' : 'Definition'}">${esc(side === 'term' ? c.term : c.def)}</textarea>
              <button type="button" class="icon-btn sm fc-pic" data-side-pic tabindex="-1" title="Add a picture (or paste one into the box)" aria-label="Add a picture to the ${side === 'term' ? 'term' : 'definition'}">${icon('image', 16)}</button>
            </div>
            <div class="fc-side-img" data-side-img>${sideImgHtml(c, side)}</div>
            <small>${side === 'term' ? 'Term' : 'Definition'}</small>
          </div>`).join('')}
          <button class="icon-btn sm" data-del-card aria-label="Delete card" title="Delete card">${icon('trash', 15)}</button>
        </li>`).join('')}
      </ol>
      <button class="btn fc-add" data-add-card>${icon('plus', 16)}Add card</button>
      <p class="muted small center">Paste a picture into a term or definition box (Ctrl+V) to put it on that side of the card.</p>
    </div>`;
  const grow = (ta) => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; };
  $$('textarea', container).forEach(grow);
  const page = $('.page', container);
  page.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-set-title]')) return silent((d) => { d.decks.find((x) => x.id === s.id).title = t.value; });
    if (t.matches('[data-set-desc]')) return silent((d) => { d.decks.find((x) => x.id === s.id).description = t.value; });
    const row = t.closest('[data-card]');
    if (row && t.tagName === 'TEXTAREA') {
      grow(t);
      const field = t.matches('[data-term]') ? 'term' : 'def';
      silent((d) => { const c = d.decks.find((x) => x.id === s.id).cards.find((y) => y.id === row.dataset.card); if (c) c[field] = t.value; });
    }
  });
  page.addEventListener('change', (e) => {
    if (e.target.closest('[data-swatches="setcolor"]')) {
      const c = readSwatch(page, 'setcolor', s.color);
      silent((d) => { d.decks.find((x) => x.id === s.id).color = c; });
      page.style.setProperty('--sc', colorVar(c));
    }
  });
  const addCard = () => {
    silent((d) => d.decks.find((x) => x.id === s.id).cards.push(newCard()));
    render(root);
    const rows = $$('[data-card]', root);
    $('[data-term]', rows[rows.length - 1])?.focus();
  };
  page.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.shiftKey || !e.target.matches('[data-def]')) return;
    const rows = $$('[data-card]', page);
    if (e.target.closest('[data-card]') === rows[rows.length - 1]) { e.preventDefault(); addCard(); }
  });
  // Pictures: paste or drop into a term/definition box, or use the picture button beside it.
  const setPicture = async (cardId, side, files) => {
    const box = () => $(`[data-card="${cardId}"] [data-side="${side}"] [data-side-img]`, page);
    if (box()) box().innerHTML = '<span class="img-chip busy"><span class="spinner"></span></span>';
    const [im] = await ingestAll(files.slice(0, 1));
    if (im) silent((d) => { const c = d.decks.find((x) => x.id === s.id)?.cards.find((y) => y.id === cardId); if (c) c[`${side}Images`] = [im]; });
    const c = findSet(s.id)?.cards.find((y) => y.id === cardId);
    if (box() && c) box().innerHTML = sideImgHtml(c, side);
  };
  onImagePaste(page, (files, target) => {
    const row = target.closest?.('[data-card]');
    const side = target.closest?.('[data-side]')?.dataset.side;
    if (row && side) setPicture(row.dataset.card, side, files);
  });
  page.addEventListener('click', (e) => {
    if (e.target.closest('[data-add-card]')) return addCard();
    if (e.target.closest('[data-import]')) return openImport(s.id);
    const pic = e.target.closest('[data-side-pic]');
    if (pic) {
      const cardId = pic.closest('[data-card]').dataset.card, side = pic.closest('[data-side]').dataset.side;
      pickImageFiles({ multiple: false }).then((files) => { if (files.length) setPicture(cardId, side, files); });
      return;
    }
    const rmPic = e.target.closest('[data-side-rm]');
    if (rmPic) {
      const cardId = rmPic.closest('[data-card]').dataset.card, side = rmPic.closest('[data-side]').dataset.side;
      silent((d) => { const c = d.decks.find((x) => x.id === s.id).cards.find((y) => y.id === cardId); if (c) delete c[`${side}Images`]; });
      rmPic.closest('[data-side-img]').innerHTML = '';
      return;
    }
    if (e.target.closest('[data-done]')) {
      if (dropIfEmpty(s.id)) return go('list', null);
      tidy(s.id);
      return go('set');
    }
    const del = e.target.closest('[data-del-card]');
    if (del) {
      const id = del.closest('[data-card]').dataset.card;
      commit((d) => { const x = d.decks.find((y) => y.id === s.id); x.cards = x.cards.filter((c) => c.id !== id); }, { undo: true });
      toast('Card deleted', { action: { label: 'Undo', fn: undo } });
    }
  });
  makeSortable($('[data-edit-list]', container), {
    item: '.fc-edit-row', handle: '[data-card-grip]', idOf: (el) => el.dataset.card,
    onDrop: (ids) => commit((d) => {
      const x = d.decks.find((y) => y.id === s.id);
      const byId = new Map(x.cards.map((c) => [c.id, c]));
      x.cards = ids.map((id) => byId.get(id)).filter(Boolean);
    }),
  });
}

function openImport(setId) {
  openModal({
    title: setId ? 'Add cards from a list' : 'Import a set',
    width: 560,
    body: `<form class="form">
      <label class="field"><span>Paste your cards, one per line</span>
        <textarea name="text" rows="9" placeholder="hola - hello&#10;gracias - thank you&#10;perro: dog" autofocus></textarea></label>
      <p class="hint">Put the term and definition on one line, separated by a tab (as copied from a spreadsheet), “ - ”, “ = ” or “:”.</p>
      <div class="fc-import-count muted" data-count>No cards found yet.</div>
    </form>`,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      { label: 'Import', kind: 'primary', onClick: (close, api) => {
        const found = parseImport($('[name=text]', api.el).value);
        if (!found.length) { $('[data-count]', api.el).textContent = 'No cards found. Use one line per card, like “term - definition”.'; return true; }
        const cards = found.map((x) => newCard(x.term, x.def));
        if (setId) {
          silent((d) => {
            const s = d.decks.find((y) => y.id === setId);
            s.cards = [...s.cards.filter(cardHasContent), ...cards];
          });
          render(root);
        } else createSet(cards);
        close();
        toast(`Imported ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}`);
        return true;
      } },
    ],
    onMount(el) {
      $('[name=text]', el).addEventListener('input', (e) => {
        const n = parseImport(e.target.value).length;
        $('[data-count]', el).textContent = n ? `${n} ${n === 1 ? 'card' : 'cards'} found` : 'No cards found yet.';
      });
    },
  });
}

// ---------------------------------------------------------------- Learn
function startLearn(setId, practice = false) {
  const s = findSet(setId);
  if (!s || !s.cards.length) return;
  fc.session = { setId, practice, round: 0, queue: [], idx: 0, q: null, answered: null, results: [], repeats: {}, summary: false, empty: false };
  newRound();
  go('learn', setId);
}
function newRound() {
  const ses = fc.session;
  const s = findSet(ses.setId);
  ses.queue = nextRound(s, { practice: ses.practice });
  ses.idx = 0;
  ses.results = [];
  ses.repeats = {};
  ses.summary = false;
  ses.round++;
  ses.empty = !ses.queue.length;
  ses.answered = null;
  ses.revealed = false;
  ses.q = ses.empty ? null : questionFor(s, s.cards.find((c) => c.id === ses.queue[0]), { practice: ses.practice });
}
function answer(given) {
  const ses = fc.session;
  if (!ses || ses.answered || !ses.q) return;
  const q = ses.q;
  const grade = q.type === 'choice' ? (given === q.answerKey ? 'exact' : 'wrong')
    : q.type === 'self' ? (given === 'yes' ? 'exact' : 'wrong') : gradeTyped(given, q.answer);
  const correct = grade !== 'wrong';
  const before = JSON.stringify(findSet(ses.setId).cards.find((c) => c.id === q.cardId));
  let stage = 0;
  silent((d) => { stage = recordAnswer(d.decks.find((x) => x.id === ses.setId).cards.find((c) => c.id === q.cardId), correct, { practice: ses.practice }); });
  ses.answered = { given, grade, correct, before, stage };
  ses.results.push({ cardId: q.cardId, correct });
  // Missed cards come back later this round (up to twice).
  if (!correct && (ses.repeats[q.cardId] || 0) < 2) {
    ses.repeats[q.cardId] = (ses.repeats[q.cardId] || 0) + 1;
    ses.queue.push(q.cardId);
  }
  render(root);
  clearTimeout(advanceTimer);
  if (grade === 'exact') advanceTimer = setTimeout(() => { if (fc.session === ses && ses.answered) advance(); }, 1100);
}
/** "I was right": count a typed answer that was marked wrong as correct. */
function overrideCorrect() {
  const ses = fc.session;
  const a = ses && ses.answered;
  if (!a || a.correct) return;
  const q = ses.q;
  silent((d) => {
    const s = d.decks.find((x) => x.id === ses.setId);
    const i = s.cards.findIndex((c) => c.id === q.cardId);
    s.cards[i] = JSON.parse(a.before);
    a.stage = recordAnswer(s.cards[i], true, { practice: ses.practice });
  });
  const qi = ses.queue.lastIndexOf(q.cardId);
  if (qi > ses.idx) ses.queue.splice(qi, 1);
  ses.repeats[q.cardId] = Math.max(0, (ses.repeats[q.cardId] || 1) - 1);
  ses.results[ses.results.length - 1].correct = true;
  Object.assign(a, { correct: true, grade: 'override' });
  advance();
}
function advance() {
  const ses = fc.session;
  clearTimeout(advanceTimer);
  if (!ses) return;
  ses.idx++;
  ses.answered = null;
  ses.revealed = false;
  const s = findSet(ses.setId);
  // Skip cards deleted mid-session.
  while (ses.idx < ses.queue.length && !s.cards.some((c) => c.id === ses.queue[ses.idx])) ses.idx++;
  if (ses.idx >= ses.queue.length) { ses.summary = true; ses.q = null; }
  else ses.q = questionFor(s, s.cards.find((c) => c.id === ses.queue[ses.idx]), { practice: ses.practice });
  render(root);
}
function exitLearn() {
  clearTimeout(advanceTimer);
  fc.session = null;
  go('set');
}

function renderLearn(container, s) {
  const ses = fc.session;
  const st = setStats(s);
  const head = `
    <header class="learn-top">
      <button class="icon-btn" data-exit aria-label="End session" title="End session (Esc)">${icon('close')}</button>
      <div class="learn-title"><b>${esc(s.title)}</b><span>${ses.practice ? 'Practice' : 'Learn'}${ses.empty ? '' : ` · Round ${ses.round}`}</span></div>
      <div class="learn-progress" title="${st.mastered} of ${st.total} mastered">${masteryBar(st)}<small>${st.mastered}/${st.total} mastered</small></div>
    </header>`;
  let body;
  if (ses.empty) {
    body = `<div class="learn-card learn-done">
      <div class="learn-done-icon">${icon('check', 30)}</div>
      <h2>You’re all caught up</h2>
      <p class="muted">Every card is mastered. ${st.next ? `The next review is ${daysUntil(st.next) <= 1 ? 'tomorrow' : `on ${esc(shortDate(st.next))}`}. Reviews show up here when they’re due.` : ''}</p>
      <div class="learn-actions"><button class="btn" data-exit>Back to set</button><button class="btn primary" data-practice>Practice anyway</button></div>
    </div>`;
  } else if (ses.summary) {
    const right = ses.results.filter((r) => r.correct).length;
    const allDone = !ses.practice && st.mastered === st.total && !st.due;
    body = `<div class="learn-card learn-done">
      <div class="learn-done-icon ${allDone ? 'gold' : ''}">${icon(allDone ? 'goal' : 'check', 30)}</div>
      <h2>${allDone ? 'You mastered this set!' : `Round ${ses.round} done`}</h2>
      <p class="muted">${right} of ${ses.results.length} answers right this round.${allDone ? ' These cards will come back for spaced review, starting tomorrow.' : ''}</p>
      <div class="fc-stages compact">${STAGES.map((name, i) => `<div class="fc-stage"><span class="dot" style="background:${STAGE_COLORS[i]}"></span><b>${st.counts[i]}</b><span>${name}</span></div>`).join('')}</div>
      <div class="learn-actions">
        <button class="btn" data-exit>Back to set</button>
        ${allDone ? '' : `<button class="btn primary" data-continue autofocus>Continue${ses.practice ? '' : ` · round ${ses.round + 1}`}</button>`}
      </div>
    </div>`;
  } else {
    const q = ses.q;
    const a = ses.answered;
    const tag = q.review ? '<span class="learn-tag review">Spaced review</span>' : q.type === 'written' ? '<span class="learn-tag">Type the answer</span>' : '<span class="learn-tag">Choose the answer</span>';
    let answerUi;
    const answerSide = `${q.answer ? `<div class="lw-answer">${esc(q.answer)}</div>` : ''}${imagesHtml(q.answerImages, { cls: 'learn-imgs', thumb: false })}`;
    if (q.type === 'choice') {
      answerUi = `<div class="learn-options ${q.options.some((o) => o.images.length) ? 'with-imgs' : ''}">${q.options.map((o, i) => {
        let cls = '';
        if (a) cls = o.key === q.answerKey ? 'right' : o.key === a.given ? 'wrong' : 'dim';
        return `<button class="learn-opt ${cls}" data-opt="${i}" ${a ? 'disabled' : ''}><kbd>${i + 1}</kbd><span>${esc(o.text)}${imagesHtml(o.images, { cls: 'opt-imgs', still: true })}</span></button>`;
      }).join('')}</div>`;
    } else if (q.type === 'self') {
      answerUi = !ses.revealed ? `<div class="learn-actions"><button class="btn primary" data-reveal autofocus>Show the ${esc(q.answerLabel)} <kbd class="kbd-inline">Enter</kbd></button></div>`
        : `<div class="learn-written ${a ? (a.correct ? 'right' : 'wrong') : ''}"><div class="lw-row"><small>${q.promptLabel === 'Term' ? 'Definition' : 'Term'}</small>${answerSide}</div></div>
          ${a ? '' : '<div class="learn-actions"><button class="btn" data-self="no">Not yet</button><button class="btn primary" data-self="yes">I knew it</button></div>'}`;
    } else if (!a) {
      answerUi = `<form class="learn-write" data-write>
        <input type="text" data-answer data-keep="learn-answer" autocomplete="off" spellcheck="false" placeholder="Type the ${q.answerLabel}" aria-label="Your answer">
        <div class="learn-actions"><button type="button" class="btn ghost" data-dont-know>Don’t know</button><button type="submit" class="btn primary">Answer</button></div>
      </form>`;
    } else {
      answerUi = `<div class="learn-written ${a.correct ? 'right' : 'wrong'}">
        ${a.correct && a.grade !== 'typo' ? '' : `<div class="lw-row"><small>You said</small><div class="lw-given ${a.grade === 'typo' ? 'typo' : ''}">${a.given ? esc(a.given) : '<em>Skipped</em>'}</div></div>`}
        <div class="lw-row"><small>${a.correct ? 'Answer' : 'Correct answer'}</small>${answerSide}</div>
      </div>`;
    }
    const fb = !a ? '' : a.grade === 'exact' ? `<div class="learn-fb right">${icon('check', 16)}${['Nice!', 'Correct!', 'You got it!', 'Great job!'][ses.idx % 4]}</div>`
      : a.grade === 'typo' ? `<div class="learn-fb right">${icon('check', 16)}Correct. Watch the spelling: <b>${esc(q.answer)}</b></div>`
        : `<div class="learn-fb wrong">${icon('close', 16)}${q.type === 'written' && a.given ? 'Not quite.' : q.type === 'self' ? 'No problem.' : 'Let’s learn this one.'} It’ll come back later this round.</div>`;
    const next = a && a.grade !== 'exact' ? `<div class="learn-actions">
        ${!a.correct && q.type === 'written' && a.given ? '<button class="btn ghost" data-override>I was right</button>' : ''}
        <button class="btn primary" data-next autofocus>Continue <kbd class="kbd-inline">Enter</kbd></button></div>`
      : a ? '<div class="learn-actions"><button class="btn ghost" data-next>Next <kbd class="kbd-inline">Enter</kbd></button></div>' : '';
    body = `<div class="learn-card" data-q="${q.cardId}">
      <div class="learn-meta"><small>${esc(q.promptLabel)}</small>${tag}<span class="learn-count">${ses.idx + 1} / ${ses.queue.length}</span></div>
      ${q.prompt ? `<div class="learn-prompt">${esc(q.prompt)}</div>` : ''}
      ${imagesHtml(q.promptImages, { cls: 'learn-imgs prompt', thumb: false })}
      ${answerUi}
      ${fb}
      ${next}
    </div>`;
  }
  container.innerHTML = `<div class="page fc-page learn-page" style="--sc:${colorVar(s.color)}">${head}<div class="learn-wrap">${body}</div></div>`;
  const page = $('.page', container);
  page.addEventListener('click', (e) => {
    if (e.target.closest('[data-exit]')) return exitLearn();
    if (e.target.closest('[data-practice]')) { fc.session.practice = true; newRound(); return render(root); }
    if (e.target.closest('[data-continue]')) { newRound(); return render(root); }
    const o = e.target.closest('[data-opt]');
    if (o) return answer(ses.q.options[+o.dataset.opt].key);
    if (e.target.closest('[data-reveal]')) { ses.revealed = true; return render(root); }
    const sf = e.target.closest('[data-self]');
    if (sf) return answer(sf.dataset.self);
    if (e.target.closest('[data-dont-know]')) return answer('');
    if (e.target.closest('[data-override]')) return overrideCorrect();
    if (e.target.closest('[data-next]')) advance();
  });
  const wf = $('[data-write]', page);
  if (wf) {
    wf.addEventListener('submit', () => {
      const v = $('[data-answer]', wf).value;
      if (!v.trim()) return;
      $('[data-answer]', wf).value = '';
      answer(v);
    });
    requestAnimationFrame(() => $('[data-answer]', page)?.focus());
  }
  const af = $('[autofocus]', page);
  if (af) requestAnimationFrame(() => af.focus());
}

// ---------------------------------------------------------------- classic flip cards
function startFlip(setId) {
  const s = findSet(setId);
  if (!s || !s.cards.length) return;
  fc.flip = { order: s.cards.map((c) => c.id), i: 0, flipped: false, shuffled: false };
  go('flip', setId);
}
function renderFlip(container, s) {
  const f = fc.flip;
  f.order = f.order.filter((id) => s.cards.some((c) => c.id === id));
  if (!f.order.length) return go('set');
  f.i = Math.min(f.i, f.order.length - 1);
  const c = s.cards.find((x) => x.id === f.order[f.i]);
  const front = sideOf(c, s.answerWithTerm ? 'def' : 'term'), back = sideOf(c, s.answerWithTerm ? 'term' : 'def');
  const face = (sd) => `${sd.text ? `<div>${esc(sd.text)}</div>` : ''}${imagesHtml(sd.images, { cls: 'flip-imgs', thumb: false, still: true })}`;
  container.innerHTML = `
    <div class="page fc-page flip-page" style="--sc:${colorVar(s.color)}">
      <header class="learn-top">
        <button class="icon-btn" data-exit aria-label="Back to set" title="Back to set (Esc)">${icon('close')}</button>
        <div class="learn-title"><b>${esc(s.title)}</b><span>Flashcards</span></div>
        <div class="flip-tools"><button class="btn sm ${f.shuffled ? 'on' : ''}" data-shuffle aria-pressed="${f.shuffled}">${icon('routine', 14)}Shuffle</button></div>
      </header>
      <div class="flip-wrap">
        <button class="flip-card ${f.flipped ? 'flipped' : ''}" data-flip-card aria-label="Flip card">
          <div class="flip-face front"><small>${s.answerWithTerm ? 'Definition' : 'Term'}</small>${face(front)}</div>
          <div class="flip-face back"><small>${s.answerWithTerm ? 'Term' : 'Definition'}</small>${face(back)}</div>
        </button>
        <div class="flip-nav">
          <button class="icon-btn" data-prev aria-label="Previous card" ${f.i === 0 ? 'disabled' : ''}>${icon('left')}</button>
          <span class="flip-count">${f.i + 1} / ${f.order.length}</span>
          <button class="icon-btn" data-next-card aria-label="Next card" ${f.i === f.order.length - 1 ? 'disabled' : ''}>${icon('right')}</button>
        </div>
        <p class="muted small center">Click the card or press Space to flip · ← → to move</p>
      </div>
    </div>`;
  $('.page', container).addEventListener('click', (e) => {
    if (e.target.closest('[data-exit]')) return go('set');
    if (e.target.closest('[data-flip-card]')) { f.flipped = !f.flipped; $('[data-flip-card]', container).classList.toggle('flipped', f.flipped); return; }
    if (e.target.closest('[data-prev]')) return flipStep(-1);
    if (e.target.closest('[data-next-card]')) return flipStep(1);
    if (e.target.closest('[data-shuffle]')) {
      f.shuffled = !f.shuffled;
      const ids = s.cards.map((x) => x.id);
      if (f.shuffled) for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      Object.assign(f, { order: ids, i: 0, flipped: false });
      render(root);
    }
  });
}
function flipStep(d) {
  const f = fc.flip;
  const n = Math.max(0, Math.min(f.order.length - 1, f.i + d));
  if (n === f.i) return;
  Object.assign(f, { i: n, flipped: false });
  render(root);
}

// ---------------------------------------------------------------- keyboard
document.addEventListener('keydown', (e) => {
  if (!root || !root.isConnected || !$('.fc-page', root)) return;
  if (document.querySelector('.modal-backdrop, #alarm-root.open')) return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const inInput = e.target.matches?.('input, textarea, select');
  if (fc.mode === 'learn' && fc.session) {
    const ses = fc.session;
    if (e.key === 'Escape') { e.preventDefault(); return exitLearn(); }
    if (ses.q && !ses.answered && ses.q.type === 'choice' && /^[1-4]$/.test(e.key) && ses.q.options[+e.key - 1] !== undefined) {
      e.preventDefault();
      return answer(ses.q.options[+e.key - 1].key);
    }
    if (ses.q && ses.q.type === 'self' && !ses.revealed && e.key === 'Enter' && !inInput) { e.preventDefault(); ses.revealed = true; return render(root); }
    if (e.key === 'Enter' && !inInput && ses.answered) { e.preventDefault(); return advance(); }
    if (e.key === 'Enter' && !inInput && ses.summary && !e.target.closest?.('button')) { e.preventDefault(); newRound(); return render(root); }
  } else if (fc.mode === 'flip' && fc.flip && !inInput) {
    if (e.key === 'Escape') { e.preventDefault(); return go('set'); }
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); $('[data-flip-card]', root)?.click(); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); return flipStep(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); return flipStep(1); }
  }
});

// ---------------------------------------------------------------- page entry
export function render(container) {
  root = container;
  const s = fc.setId ? set() : null;
  if (!s && fc.mode !== 'list') { fc.mode = 'list'; fc.setId = null; fc.session = null; }
  if (fc.mode === 'edit') return renderEdit(container, s);
  if (fc.mode === 'learn' && fc.session && fc.session.setId === s.id) return renderLearn(container, s);
  if (fc.mode === 'flip' && fc.flip) return renderFlip(container, s);
  if (fc.mode !== 'list' && s) { fc.mode = 'set'; return renderSet(container, s); }
  return renderList(container);
}

export function unmount() {
  clearTimeout(advanceTimer);
  // Leaving the editor: drop a set that never got any content, tidy the rest.
  if (fc.mode === 'edit' && fc.setId) {
    if (dropIfEmpty(fc.setId)) { fc.mode = 'list'; fc.setId = null; } else { tidy(fc.setId); fc.mode = 'set'; }
  }
  // A Learn session or flip-through is kept so you can come back to it.
  root = null;
}

