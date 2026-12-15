// Quotes: words (or a picture of them) to keep seeing. Each day one is picked at random for Today
// ("Your quote"), and it can come up once a day at a set time. Managed from the quote card on Today.
import { state, commit } from './store.js';
import { dateKey } from './util.js';

export const quotes = () => state.data.quotes;
export const findQuote = (id) => state.data.quotes.find((q) => q.id === id);

/** A short name for a quote: its first words, or who said it. */
export function quoteLabel(q) {
  const t = (q.text || '').replace(/\s+/g, ' ').trim();
  if (t) return t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t;
  return q.by ? `Quote by ${q.by}` : 'Quote';
}

/** A random quote, other than the one with id `not` when there is a choice. */
function randomQuote(list, not) {
  const pool = list.length > 1 ? list.filter((q) => q.id !== not) : list;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Today's quote: picked at random the first time it's needed each day, then kept (in the data, so Today
 * and the daily reminder show the same one, also after a restart). Null when there are no quotes.
 */
export function quoteOfTheDay(now = new Date()) {
  const list = quotes();
  if (!list.length) return null;
  const k = dateKey(now);
  const pick = state.data.quotePick;
  const kept = pick && findQuote(pick.id);
  if (kept && pick.date === k) return kept;
  const q = randomQuote(list, pick?.id); // a new day doesn't repeat yesterday's quote
  commit((d) => { d.quotePick = { date: k, id: q.id }; }, { silent: true });
  return q;
}

/** Swap today's quote for another one at random. */
export function shuffleQuote(now = new Date()) {
  const list = quotes();
  if (list.length < 2) return;
  const q = randomQuote(list, state.data.quotePick?.id);
  commit((d) => { d.quotePick = { date: dateKey(now), id: q.id }; });
}
