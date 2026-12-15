// The literal-English dictionary (library/gloss-zh.json): every word the pinyin converter knows →
// a word or two of English, shown under the word when a deck's "英" switch is on. From zh/literal.js
// where that has the word, else the first everyday CC-CEDICT meaning, shortened.
'use strict';
const LITERAL = require('./literal');

// Meanings that don't say what the word means.
const SKIP = /^(?:old variant of|variant of|archaic variant|Japanese variant|erroneous variant|see |see also|used in |same as |erhua|abbr\. for|surname [A-Z]|\(Note:|CL:|also pr\.|also written|Taiwan pr\.|\(Tw\)|\(dialect\)|\(Cantonese\)|\(old\)|\(archaic\)|\(literary\)|\(classical\))/i;
const MAX = 22;

/** One meaning made short: its first part, no brackets, no "to " or "a ". */
function shorten(d, max = MAX) {
  if (/^classifier for /i.test(d) || /^measure word/i.test(d)) return '(MW)';
  // An idiom's word-for-word meaning (lit. …) is what this is for.
  let s = d.split(';')[0].replace(/^lit\. /, '');
  // Brackets out, nested ones too, then any left unmatched.
  let prev;
  do { prev = s; s = s.replace(/\([^()]*\)/g, ''); } while (s !== prev);
  s = s.replace(/[()]/g, '').split(',')[0].replace(/\s+/g, ' ').trim();
  s = s.replace(/^(?:to|a|an|the) (?=\S)/i, '').replace(/\s*\.\.\.$/, '').replace(/\s*…$/, '').trim();
  if (!s || /^(?:particle|interjection|suffix|prefix|structural|aspect|modal|used |marker)/i.test(s)) return '';
  if (s.length > max) s = s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
  return s;
}

/** @param dict the converter's dictionary (word → reading); @param usual cedict.readings(…).usual; @param weak cedict.weak */
module.exports = function glossDict(dict, usual, weak) {
  const out = {};
  for (const w of Object.keys(dict)) {
    if (LITERAL[w]) {
      out[w] = LITERAL[w];
      continue;
    }
    const u = usual(w);
    if (!u) continue;
    const entries = [...u.entries.filter((e) => !e.proper && !weak(e)), ...u.entries];
    let g = '';
    for (const e of entries) {
      for (const d of e.defs) {
        if (SKIP.test(d)) continue;
        g = shorten(d, [...w].length >= 4 ? 34 : MAX);
        if (g) break;
      }
      if (g) break;
    }
    if (g) out[w] = g;
  }
  return out;
};
