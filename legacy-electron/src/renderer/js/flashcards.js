// Flashcard sets and the Learn engine.
//
// Every card climbs four mastery stages while you study:
//   0 Not studied → 1 Still learning → 2 Almost done → 3 Mastered
// New and "still learning" cards are asked as multiple choice; "almost done" cards
// must be typed from memory. A wrong answer drops the card back to Still learning
// and it comes back later in the same round.
// Mastered cards then come back for spaced review after 1, 3, 7, 16, 35, 75, 150 days;
// each correct review waits longer, a miss sends the card back to Still learning.
import { state, newId } from './store.js';
import { dateKey, parseKey, addDays, DAY } from './util.js';

export const STAGES = ['Not studied', 'Still learning', 'Almost done', 'Mastered'];
export const REVIEW_DAYS = [1, 3, 7, 16, 35, 75, 150];
export const ROUND_SIZE = 7;

export const sets = () => state.data.decks;
export const findSet = (id) => state.data.decks.find((s) => s.id === id);

export const isDue = (c, todayK = dateKey(new Date())) => c.stage === 3 && !!c.due && c.due <= todayK;
export function setStats(set, todayK = dateKey(new Date())) {
  const counts = [0, 0, 0, 0];
  let due = 0;
  for (const c of set.cards) { counts[c.stage || 0]++; if (isDue(c, todayK)) due++; }
  const next = set.cards.filter((c) => c.stage === 3 && c.due && c.due > todayK).map((c) => c.due).sort()[0] || null;
  return { counts, due, total: set.cards.length, mastered: counts[3], next };
}
export const totalDue = () => state.data.decks.reduce((n, s) => n + setStats(s).due, 0);

export function newCard(term = '', def = '') {
  return { id: newId(), term, def, stage: 0, level: -1, due: null, seen: 0, right: 0, wrong: 0, last: null };
}

// ---------------------------------------------------------------- answers
/** Lowercase, drop punctuation and extra spaces, so "The Mitochondria." matches "the mitochondria". */
export function normalize(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[“”"'‘’`.,;:!?()[\]{}]/g, '').replace(/\s+/g, ' ').trim();
}
/** Edit distance where a missing, extra, wrong, or swapped pair of letters each count as one typo. */
function lev(a, b) {
  if (a === b) return 0;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
/**
 * Grade a typed answer. Small typos in longer answers still count (and are pointed out).
 * Answers written as "a / b" or "a; b" accept either part.
 * Returns 'exact' | 'typo' | 'wrong'.
 */
export function gradeTyped(typed, answer) {
  const t = normalize(typed);
  if (!t) return 'wrong';
  const options = [answer, ...String(answer).split(/\s*[/;]\s*/)].map(normalize).filter(Boolean);
  if (options.includes(t)) return 'exact';
  for (const o of options) {
    const allowed = o.length >= 12 ? 2 : o.length >= 5 ? 1 : 0;
    if (allowed && lev(t, o) <= allowed) return 'typo';
  }
  return 'wrong';
}

// ---------------------------------------------------------------- Learn sessions
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** One side of a card: its text and its picture(s). side = 'term' | 'def'. */
export function sideOf(card, side) {
  return { text: side === 'term' ? card.term : card.def, images: (side === 'term' ? card.termImages : card.defImages) || [] };
}
export const cardHasContent = (c) => !!(c.term.trim() || c.def.trim() || c.termImages?.length || c.defImages?.length);
/** What makes two answers the same: their text, or (for a picture-only side) the picture. */
const answerKey = (sd) => normalize(sd.text) || (sd.images[0] ? `img:${sd.images[0].id}` : '');

/**
 * What a card asks: prompt side, answer side, and how you answer.
 * type: 'choice' (pick one), 'written' (type it), or 'self' (a picture-only answer can't be typed:
 * show it and say whether you knew it).
 */
export function questionFor(set, card, { practice = false } = {}) {
  const flip = !!set.answerWithTerm; // default: see the term, answer with the definition
  const ps = sideOf(card, flip ? 'def' : 'term');
  const as = sideOf(card, flip ? 'term' : 'def');
  const key = answerKey(as);
  const others = [...new Map(set.cards.filter((c) => c.id !== card.id)
    .map((c) => sideOf(c, flip ? 'term' : 'def')).map((sd) => [answerKey(sd), sd])
    .filter(([k]) => k && k !== key)).entries()].map(([k, sd]) => ({ key: k, text: sd.text, images: sd.images }));
  let type = card.stage >= 2 ? 'written' : 'choice';
  if (practice && card.stage === 3) type = 'written';
  if (type === 'choice' && others.length < 1) type = 'written';
  if (type === 'written' && !normalize(as.text)) type = 'self';
  const q = {
    cardId: card.id, prompt: ps.text, promptImages: ps.images, answer: as.text, answerImages: as.images, answerKey: key, type,
    promptLabel: flip ? 'Definition' : 'Term', answerLabel: flip ? 'term' : 'definition', review: isDue(card),
  };
  if (type === 'choice') q.options = shuffle([{ key, text: as.text, images: as.images }, ...shuffle(others).slice(0, 3)]);
  return q;
}

/** Cards for the next round: due reviews, then cards you're learning, then new ones. */
export function nextRound(set, { practice = false } = {}) {
  const todayK = dateKey(new Date());
  if (practice) return shuffle(set.cards.slice()).slice(0, ROUND_SIZE).map((c) => c.id);
  const due = shuffle(set.cards.filter((c) => isDue(c, todayK)));
  const learning = shuffle(set.cards.filter((c) => c.stage === 1 || c.stage === 2)).sort((a, b) => b.stage - a.stage);
  const fresh = set.cards.filter((c) => !c.stage); // new cards in the order you wrote them
  return [...due, ...learning, ...fresh].slice(0, ROUND_SIZE).map((c) => c.id);
}

/** Record an answer on a card (inside commit). Returns the card's new stage. */
export function recordAnswer(card, correct, { practice = false } = {}) {
  card.seen = (card.seen || 0) + 1;
  card.last = Date.now();
  if (correct) card.right = (card.right || 0) + 1; else card.wrong = (card.wrong || 0) + 1;
  if (practice) return card.stage;
  const todayK = dateKey(new Date());
  if (!correct) {
    card.stage = 1;
    card.level = -1;
    card.due = null;
    return card.stage;
  }
  if (card.stage === 3) {
    // A spaced review: wait longer next time.
    card.level = Math.min(REVIEW_DAYS.length - 1, (card.level ?? -1) + 1);
    card.due = dateKey(addDays(parseKey(todayK), REVIEW_DAYS[card.level]));
    return 3;
  }
  card.stage = (card.stage || 0) + 1;
  if (card.stage === 3) {
    card.level = 0;
    card.due = dateKey(addDays(parseKey(todayK), REVIEW_DAYS[0]));
  }
  return card.stage;
}

export function resetProgress(set) {
  for (const c of set.cards) Object.assign(c, { stage: 0, level: -1, due: null, seen: 0, right: 0, wrong: 0, last: null });
}

/** Days from today until date key k (negative = overdue). */
export const daysUntil = (k) => Math.round((parseKey(k) - parseKey(dateKey(new Date()))) / DAY);

/** Parse pasted text: one card per line, term and definition separated by a tab, " - ", " = ", or ":" . */
export function parseImport(text) {
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let m = line.split('\t');
    if (m.length < 2) m = line.split(/\s+[-–—=]\s+/);
    if (m.length < 2) { const i = line.indexOf(':'); m = i > 0 ? [line.slice(0, i), line.slice(i + 1)] : [line]; }
    const term = m[0].trim(), def = m.slice(1).join(' - ').trim();
    if (term && def) out.push({ term, def });
  }
  return out;
}
