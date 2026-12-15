// Pinyin helpers for the Chinese build: numbered pinyin ("hao3") to tone marks ("hǎo"), and the
// converter that gives any Chinese text its pinyin: split it into the likeliest words (common words
// cost little, rare ones more, characters outside the dictionary most; the split that costs least
// wins) and read each word the way it's most often read. The app does the same with the same
// dictionary (ui/renderer/library/pinyin.json: word → "ni3 hao3|7", the number how common the word
// is, 0–8; web/src/zh.rs).
'use strict';

const MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', 'ü': 'ǖǘǚǜ' };

/** One numbered syllable ("lu:4", "lv4", "nü3", "hao3", "r5", "de5") with its tone mark. */
function mark(syl) {
  const m = String(syl).match(/^([A-Za-zÜü:]+?)([1-5])?$/);
  if (!m) return syl;
  let [, s, t] = m;
  s = s.replace(/u:|v/g, 'ü').replace(/U:|V/g, 'Ü');
  if (s === 'r' || s === 'R') return s; // erhua: 哪儿 nǎr
  const tone = Number(t || 5);
  if (tone === 5) return s;
  const low = s.toLowerCase();
  // a or e takes the mark; in "ou" the o; otherwise the last vowel.
  let at = low.search(/[ae]/);
  if (at < 0) at = low.indexOf('ou');
  if (at < 0) {
    for (let i = low.length - 1; i >= 0; i--) if ('iouü'.includes(low[i])) { at = i; break; }
  }
  if (at < 0) return s;
  const v = low[at];
  let ch = MARKS[v][tone - 1];
  if (s[at] !== v) ch = ch.toUpperCase();
  return s.slice(0, at) + ch + s.slice(at + 1);
}

/** Numbered pinyin, syllables separated by spaces ("ni3 hao3") → marked syllables (["nǐ", "hǎo"]). */
const marked = (py) => py.trim().split(/\s+/).map(mark);

const isHan = (c) => /[\u3007\u3400-\u9fff\uf900-\ufaff]/.test(c);

/** A dictionary entry ("ni3 hao3|7") → { py: ["ni3", "hao3"], f: 7 }. */
function entry(v) {
  const [py, f] = v.split('|');
  return { py: py.split(' '), f: Number(f || 0) };
}
const UNKNOWN = 12;
const cost = (f) => 10 - f;

/** Split a run of Chinese characters into words, the cheapest way. */
function split(chars, dict) {
  const n = chars.length;
  const best = new Array(n + 1).fill(Infinity);
  const from = new Array(n + 1).fill(null);
  best[0] = 0;
  for (let i = 0; i < n; i++) {
    if (best[i] === Infinity) continue;
    for (let k = 1; k <= Math.min(6, n - i); k++) {
      const w = chars.slice(i, i + k).join('');
      const e = Object.hasOwn(dict, w) ? entry(dict[w]) : null;
      if (!e && k > 1) continue;
      if (e && e.py.length !== k) continue;
      const c = best[i] + (e ? cost(e.f) : UNKNOWN);
      if (c < best[i + k]) { best[i + k] = c; from[i + k] = { i, w, py: e ? e.py : null }; }
    }
  }
  const out = [];
  for (let j = n; j > 0; j = from[j].i) out.unshift({ text: from[j].w, py: from[j].py });
  return out;
}

/** A converter over `dict` (word → "ni3 hao3|7"). */
function converter(dict) {
  /** [{ text, py: [numbered syllables] | null }]: words and the bits between them. */
  function segment(text) {
    const chars = [...text];
    const out = [];
    let i = 0;
    while (i < chars.length) {
      let j = i;
      const han = isHan(chars[i]);
      while (j < chars.length && isHan(chars[j]) === han) j++;
      if (han) out.push(...split(chars.slice(i, j), dict));
      else out.push({ text: chars.slice(i, j).join(''), py: null });
      i = j;
    }
    return out;
  }
  /** One syllable per Chinese character, numbered ("" for one it doesn't know). */
  function syllables(text) {
    const out = [];
    for (const t of segment(text)) {
      if (t.py && t.py.length === [...t.text].length) out.push(...t.py);
      else for (const c of t.text) if (isHan(c)) out.push('');
    }
    return out;
  }
  return { segment, syllables };
}

const PUNCT = { '，': ',', '。': '.', '？': '?', '！': '!', '：': ':', '；': ';', '、': ',', '“': '"', '”': '"', '「': '"', '」': '"', '‘': "'", '’': "'", '（': '(', '）': ')', '《': '"', '》': '"', '…': '…', '—': '—', '～': '~' };

/** A word's syllables written together, with ' before a syllable starting with a, o or e (xī'ān). */
const joinWord = (syls) => syls.map((s, i) => (i > 0 && /^[A-ZĀÁǍÀŌÓǑÒĒÉĚÈ]/.test(s) ? ' ' : i > 0 && /^[aoeāáǎàōóǒòēéěè]/i.test(s) ? "'" : '') + s).join('');

/** Pinyin as it's written: each word's syllables together, words apart, punctuation in English.
 * `segs` from segment(); `syl` the marked syllables, one per Chinese character. */
function display(segs, syl) {
  let k = 0;
  let out = '';
  for (const t of segs) {
    const chars = [...t.text];
    if (chars.some(isHan)) {
      const w = joinWord(chars.filter(isHan).map(() => syl[k++] || '?'));
      if (out && !/[\s("]$/.test(out)) out += ' ';
      out += w;
    } else {
      out += chars.map((c) => PUNCT[c] || c).join('');
    }
  }
  return out
    .replace(/([,.?!:;…])(?=[^\s,.?!:;…")'])/g, '$1 ')
    .replace(/\s+([,.?!:;)])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = { mark, marked, isHan, converter, display, joinWord, entry };
