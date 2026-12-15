#!/usr/bin/env node
// Builds the ready-made Japanese folder in Study: ui/renderer/library/japanese.json (the folder, its
// decks and the guide) and ui/renderer/library/japanese/<deck>.json (each deck's cards), plus
// ui/renderer/library/strokes.json (how to write every character the decks use).
//   Words      the 1,000 / 2,500 / 5,000 / 10,000 most common words (cumulative), with readings,
//              meanings and an example sentence
//   Kana       hiragana and katakana, to read and to write
//   Sentences  example sentences grouped by how common their words are (about JLPT N5 … N1)
//   Excerpts   short original texts written for Cadence at N5 … N1, with English translations
//   Guide      a short guide to the writing system and basic grammar, with links to fuller guides
// Sources (in build/.cache/ja, see build/japanese-sources.md):
//   wordfreq's large_ja.msgpack.gz (word frequencies; CC BY-SA 4.0, Robyn Speer et al.)
//   JMdict with examples, from scriptin/jmdict-simplified (EDRDG, CC BY-SA 4.0; examples from Tatoeba)
//   Tatoeba's Japanese transcriptions (readings for the example sentences; CC BY 2.0 FR)
//   KanjiVG (stroke order and shapes; CC BY-SA 3.0, Ulrich Apel)
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { loadFreq } = require('./ja/freq');
const { loadDict, candidates, pickEntry, kataToHira, isKana, hasKanji } = require('./ja/dict');
const { kanaToRomaji, segment, plainOf } = require('./ja/romaji');

const CACHE = path.join(__dirname, '.cache', 'ja');
const OUT = path.join(__dirname, '..', 'ui', 'renderer', 'library');
const CREDIT = 'Word frequencies from wordfreq (Robyn Speer et al., CC BY-SA 4.0). Meanings and readings from JMdict (EDRDG, CC BY-SA 4.0). Example sentences and their readings from Tatoeba (CC BY 2.0 FR). Kanji meanings and readings from KANJIDIC2 (EDRDG, CC BY-SA 4.0). Stroke order from KanjiVG (Ulrich Apel, CC BY-SA 3.0).';

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

// ------------------------------------------------------------------ words

// Grammar pieces that aren't words on their own, and spellings whose usual meaning isn't the
// dictionary's first pick.
const SKIP = new Set(['た', 'う', 'い', 'み', 'ま', 'ず', 'て', 'な', 'ん', 'れ', 'っ', 'じ', 'ぬ', 'ゆ']);
const PREFER = {
  'ます': (e) => e.pos.includes('aux-v'),
  'たい': (e) => e.pos.includes('aux-adj'),
  'かも': (e) => e.pos.includes('prt') || e.pos.includes('exp'),
  'ため': (e) => e.kanji.some((k) => k.text === '為'),
  'もの': (e) => e.kanji.some((k) => k.text === '物'),
  '本': (e) => e.kana[0].text === 'ほん',
  '中': (e) => e.kana[0].text === 'なか',
  '分': (e) => e.kana[0].text === 'ふん',
  '後': (e) => e.kana[0].text === 'あと',
  '方': (e) => e.kana[0].text === 'ほう',
  '他': (e) => e.kana[0].text === 'ほか',
  '日': (e) => e.kana[0].text === 'ひ',
  '月': (e) => e.kana[0].text === 'つき',
  '上': (e) => e.kana[0].text === 'うえ',
  '下': (e) => e.kana[0].text === 'した',
  '前': (e) => e.kana[0].text === 'まえ',
  '今日': (e) => e.kana[0].text === 'きょう',
  '明日': (e) => e.kana[0].text === 'あした',
  '一': (e) => e.kana[0].text === 'いち',
  '人': (e) => e.kana[0].text === 'ひと',
  '何': (e) => e.kana[0].text === 'なに',
  '私': (e) => e.kana[0].text === 'わたし',
  '気': (e) => e.kana[0].text === 'き',
  '事': (e) => e.kana[0].text === 'こと',
  '時': (e) => e.kana[0].text === 'とき',
  '大': (e) => e.kana[0].text === 'だい',
  'すぎ': (e) => e.kana.some((k) => k.text === 'すぎる'),
};
const BAD_MISC = new Set(['X', 'vulg', 'derog', 'sens']);
const POS_LABEL = [
  [/^v5/, 'u-verb'], [/^v1/, 'ru-verb'], [/^vk$/, 'irregular verb (来る)'], [/^vs-i$|^vs-s$/, 'irregular verb (する)'], [/^vs$/, 'noun · add する to make a verb'],
  [/^adj-i/, 'い-adjective'], [/^adj-na$/, 'な-adjective'], [/^adj-no$/, 'noun (takes の)'], [/^adv/, 'adverb'], [/^prt$/, 'particle'], [/^conj$/, 'conjunction'],
  [/^int$/, 'interjection'], [/^pn$/, 'pronoun'], [/^aux/, 'grammar ending'], [/^suf$/, 'suffix'], [/^pref$/, 'prefix'], [/^ctr$/, 'counter'], [/^num$/, 'number'],
  [/^exp$/, 'expression'], [/^n/, 'noun'], [/^cop/, 'copula (is)'],
];
function posLabel(pos) {
  const out = [];
  for (const p of pos) {
    const hit = POS_LABEL.find(([re]) => re.test(p));
    if (hit && !out.includes(hit[1])) out.push(hit[1]);
  }
  // "noun · add する" already says noun.
  if (out.includes('noun · add する to make a verb')) return out.filter((x) => x !== 'noun').slice(0, 2).join(', ');
  return out.slice(0, 2).join(', ');
}

function rankWords(dict) {
  const freq = loadFreq(path.join(CACHE, 'large_ja.msgpack.gz'));
  const agg = new Map();
  for (const { word, freq: f } of freq.slice(0, 90000)) {
    if (SKIP.has(word)) continue;
    if (/^[0-9０-９a-zA-Zａ-ｚＡ-Ｚ\p{P}\p{S}ー々〜]+$/u.test(word)) continue;
    const cands = candidates(word, dict);
    if (!cands.length) continue;
    // Best reading of this token: a common word beats a rare one; a word fragment's verb beats a noun.
    let best = null;
    for (const c of cands) {
      let entries = c.entries;
      const pref = PREFER[c.form];
      if (pref && entries.some(pref)) entries = entries.filter(pref);
      const e = pickEntry(c.form, entries);
      let s = (e.common ? 10 : 0) + Math.min(4, e.nEx / 3);
      if (c.how === 'frag') s += 30;
      else if (c.how === 'exact') s += 3;
      if (!best || s > best.s) best = { s, e, form: c.form };
    }
    const { e, form } = best;
    if (e.sense.some((sn) => sn.misc.some((m) => BAD_MISC.has(m)))) continue;
    if (e.sense.every((sn) => sn.misc.includes('arch') || sn.misc.includes('obs'))) continue;
    const a = agg.get(e.id) || { e, f: 0, forms: new Map() };
    a.f += f;
    a.forms.set(form, (a.forms.get(form) || 0) + f);
    agg.set(e.id, a);
  }
  return [...agg.values()].sort((a, b) => b.f - a.f);
}

function loadTranscriptions() {
  const map = new Map();
  for (const line of fs.readFileSync(path.join(CACHE, 'jpn_transcriptions.tsv'), 'utf8').split('\n')) {
    const p = line.split('\t');
    if (p.length >= 5 && p[2] === 'Hrkt') map.set(p[0], p[4].trim());
  }
  return map;
}

/** The written form and reading a card shows. */
function spelling(a) {
  const e = a.e;
  const forms = [...a.forms].sort((x, y) => y[1] - x[1]);
  let term = forms[0][0];
  // Write it the way it's usually written: in kana when the dictionary says so.
  if (hasKanji(term) && e.uk && e.kana.length) term = e.kana[0].text;
  if (!hasKanji(term) && !e.uk && e.kanji.length && e.kanji[0].common && !isKana(forms[0][0])) term = e.kanji[0].text;
  // A word found in kana that's normally written with kanji: show the kanji (しる → 知る).
  if (isKana(term) && !e.uk && e.kanji.length && e.kanji.some((k) => k.common) && !/[ァ-ヶ]/.test(term)) {
    const k = e.kanji.find((x) => x.common);
    const r = e.kana.find((x) => x.text === term && (x.appliesToKanji.includes('*') || x.appliesToKanji.includes(k.text)));
    if (r) term = k.text;
  }
  let rd;
  if (hasKanji(term)) {
    const r = e.kana.find((x) => x.common && (x.appliesToKanji.includes('*') || x.appliesToKanji.includes(term))) ||
      e.kana.find((x) => x.appliesToKanji.includes('*') || x.appliesToKanji.includes(term)) || e.kana[0];
    rd = r.text;
  } else {
    rd = term;
  }
  return { term, rd };
}

function meanings(e, term) {
  const senses = e.sense.filter((s) => (s.appliesToKanji.includes('*') || s.appliesToKanji.includes(term) || !hasKanji(term)) && s.gloss.length);
  const parts = [];
  for (const s of senses.slice(0, 3)) {
    for (const g of s.gloss.slice(0, s === senses[0] ? 3 : 2)) {
      const t = clean(g.text);
      if (t && !parts.includes(t) && parts.join('; ').length < 70) parts.push(t);
    }
  }
  return parts.join('; ');
}

function example(e, trans, dict) {
  const all = [];
  e.sense.forEach((s, si) => (s.examples || []).forEach((x) => {
    const ja = x.sentences.find((y) => y.lang === 'jpn');
    const en = x.sentences.find((y) => y.lang === 'eng');
    if (ja && en) all.push({ si, id: x.source && x.source.value, ja: clean(ja.text), en: clean(en.text) });
  }));
  if (!all.length) return null;
  all.sort((a, b) => a.si - b.si || a.ja.length - b.ja.length);
  const hasRb = (x) => { const r = trans.get(String(x.id)); return r && plainOf(r) === x.ja; };
  const pick = all.find((x) => x.ja.length <= 40 && hasRb(x)) || all.find((x) => x.ja.length <= 40) || all[0];
  const rb = trans.get(String(pick.id));
  const ruby = rb && plainOf(rb) === pick.ja ? rb : null;
  const out = { ex: pick.ja, exT: pick.en };
  if (ruby) out.exRb = ruby;
  return out;
}

// ------------------------------------------------------------------ kanji

/** All jōyō (daily-use) kanji from KANJIDIC2, in the order Japanese schools teach them: grades 1-6,
 * then secondary school; the most common first within each grade. Each card has the meanings, the
 * readings, how many strokes, and the most common word in the list that uses it. */
function kanjiDeck(ranked) {
  const kd = JSON.parse(fs.readFileSync(path.join(CACHE, 'kanjidic2-en-3.6.2.json'), 'utf8'));
  const joyo = kd.characters.filter((c) => c.misc.grade && c.misc.grade <= 8);
  if (joyo.length !== 2136) throw new Error(`expected 2,136 jōyō kanji, found ${joyo.length}`);
  joyo.sort((a, b) => a.misc.grade - b.misc.grade || (a.misc.frequency || 9999) - (b.misc.frequency || 9999));
  // The most common word using each kanji (from the ranked word list, in its usual spelling).
  const firstWord = new Map();
  for (const a of ranked) {
    const sp = spelling(a);
    if (!hasKanji(sp.term)) continue;
    for (const ch of new Set(sp.term)) {
      if (firstWord.has(ch)) continue;
      const def = meanings(a.e, sp.term);
      if (def) firstWord.set(ch, { term: sp.term, rd: sp.rd, def });
    }
  }
  const kun = (r) => r.replace(/^-|-$/g, '').replace(/\.(.+)$/, '($1)');
  return joyo.map((c) => {
    const rm = (c.readingMeaning && c.readingMeaning.groups[0]) || { readings: [], meanings: [] };
    const on = rm.readings.filter((r) => r.type === 'ja_on').map((r) => r.value).slice(0, 4);
    const ku = [...new Set(rm.readings.filter((r) => r.type === 'ja_kun').map((r) => kun(r.value)))].slice(0, 3);
    const means = rm.meanings.filter((m) => m.lang === 'en').map((m) => clean(m.value)).filter((m) => !/radical \(no/.test(m));
    const def = means.reduce((acc, m) => (acc.length < 3 && (acc.join('; ') + m).length < 60 ? [...acc, m] : acc), []).join('; ') || means[0] || '';
    const g = c.misc.grade;
    const note = [
      on.length ? `On: ${on.join('、')}` : '', ku.length ? `Kun: ${ku.join('、')}` : '',
      `${c.misc.strokeCounts[0]} stroke${c.misc.strokeCounts[0] === 1 ? '' : 's'}`, g <= 6 ? `school grade ${g}` : 'secondary school',
    ].filter(Boolean).join(' · ');
    const card = { id: `kanji-${c.literal.codePointAt(0).toString(16)}`, term: c.literal, def, note };
    const w = firstWord.get(c.literal);
    if (w) {
      // Furigana over the kanji part only: [忙|いそが]しい.
      const tail = (w.term.match(/[ぁ-ゖ]+$/) || [''])[0];
      const head = w.term.slice(0, w.term.length - tail.length);
      const rb = w.rd === w.term ? w.term
        : tail && w.rd.endsWith(tail) && hasKanji(head) && !/[ぁ-ゖァ-ヺ]/.test(head) ? `[${head}|${w.rd.slice(0, w.rd.length - tail.length)}]${tail}` : `[${w.term}|${w.rd}]`;
      Object.assign(card, { ex: w.term, exRb: rb, exT: w.def });
    }
    return card;
  });
}

// ------------------------------------------------------------------ kana

const HIRA_ROWS = [
  'あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'やゆよ', 'らりるれろ', 'わをん',
  'がぎぐげご', 'ざじずぜぞ', 'だぢづでど', 'ばびぶべぼ', 'ぱぴぷぺぽ',
];
const YOON = ['きゃ', 'きゅ', 'きょ', 'しゃ', 'しゅ', 'しょ', 'ちゃ', 'ちゅ', 'ちょ', 'にゃ', 'にゅ', 'にょ', 'ひゃ', 'ひゅ', 'ひょ', 'みゃ', 'みゅ', 'みょ', 'りゃ', 'りゅ', 'りょ', 'ぎゃ', 'ぎゅ', 'ぎょ', 'じゃ', 'じゅ', 'じょ', 'びゃ', 'びゅ', 'びょ', 'ぴゃ', 'ぴゅ', 'ぴょ'];
const toKata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
const KANA_NOTE = { 'を': 'said "o"; only used as the object particle', 'ぢ': 'rare; usually じ', 'づ': 'rare; usually ず', 'ヲ': 'said "o"; very rare', 'ヂ': 'rare; usually ジ', 'ヅ': 'rare; usually ズ', 'ん': 'the only kana that is just a consonant', 'ン': 'the only kana that is just a consonant' };
function kanaDeck(kata) {
  const cards = [];
  const add = (h, group) => {
    const ch = kata ? toKata(h) : h;
    // を, ぢ and づ sound like お, じ and ず: their ids say how they're written, so every card's id is its own.
    const idSound = { 'を': 'wo', 'ぢ': 'di', 'づ': 'du' }[h] || kanaToRomaji(h);
    const c = { id: `${kata ? 'kata' : 'hira'}-${idSound}`, term: ch, def: kanaToRomaji(h), rd: ch, note: group };
    if (KANA_NOTE[ch]) c.note += ' · ' + KANA_NOTE[ch];
    cards.push(c);
  };
  HIRA_ROWS.slice(0, 10).forEach((r) => [...r].forEach((h) => add(h, 'basic')));
  HIRA_ROWS.slice(10).forEach((r) => [...r].forEach((h) => add(h, h.match(/[ぱぴぷぺぽ]/) ? 'with ゜ (handakuten)' : 'with ゛ (dakuten)')));
  YOON.forEach((h) => add(h, 'combined with small ゃ ゅ ょ'));
  return cards;
}

// ------------------------------------------------------------------ strokes

/** Stroke paths (SVG, on KanjiVG's 109×109 grid) for every character `chars` needs. */
function strokes(chars) {
  const xml = zlib.gunzipSync(fs.readFileSync(path.join(CACHE, 'kanjivg.xml.gz'))).toString('utf8');
  const out = {};
  const re = /<kanji id="kvg:kanji_([0-9a-f]{5})">([\s\S]*?)<\/kanji>/g;
  let m;
  while ((m = re.exec(xml))) {
    const ch = String.fromCodePoint(parseInt(m[1], 16));
    if (!chars.has(ch)) continue;
    const paths = [];
    const pr = /<path id="kvg:[0-9a-f]{5}-s(\d+)"[^>]*?d="([^"]+)"/g;
    let p;
    while ((p = pr.exec(m[2]))) paths.push([Number(p[1]), p[2].replace(/\s+/g, ' ').trim()]);
    paths.sort((a, b) => a[0] - b[0]);
    if (paths.length) out[ch] = paths.map((x) => x[1]);
  }
  return out;
}

// ------------------------------------------------------------------ build

function build() {
  const t0 = Date.now();
  const dict = loadDict(path.join(CACHE, 'jmdict-examples-eng-3.6.2.json'));
  const trans = loadTranscriptions();
  const ranked = rankWords(dict);
  const decks = [];
  const deckFiles = {};
  const addDeck = (meta, cards) => {
    deckFiles[meta.key] = cards;
    decks.push({ ...meta, count: cards.length });
  };

  // Words.
  const words = [];
  const seenTerm = new Set();
  for (const a of ranked) {
    if (words.length >= 10000) break;
    const sp = spelling(a);
    if (seenTerm.has(sp.term + '|' + sp.rd)) continue;
    const def = meanings(a.e, sp.term);
    if (!def) continue;
    seenTerm.add(sp.term + '|' + sp.rd);
    const c = { id: `ja-${a.e.id}`, term: sp.term, def, rd: sp.rd };
    const note = [posLabel(a.e.pos), a.e.uk && hasKanji(a.e.kanji[0] ? a.e.kanji[0].text : '') ? `usually written in kana (kanji: ${a.e.kanji[0].text})` : ''].filter(Boolean).join(' · ');
    if (note) c.note = note;
    Object.assign(c, example(a.e, trans, dict) || {});
    words.push(c);
  }
  if (words.length < 10000) throw new Error(`only ${words.length} words`);
  const WORD_DECKS = [[1000, 4], [2500, 5], [5000, 6], [10000, 7]];
  for (const [n, color] of WORD_DECKS) {
    addDeck({
      key: `ja-words-${n}`, title: `Japanese · Top ${n.toLocaleString('en-US')} words`,
      description: n === 1000
        ? 'The 1,000 most common Japanese words, most common first, each with its reading in hiragana and an example sentence'
        : `The ${n.toLocaleString('en-US')} most common Japanese words (including the ones before), most common first, with readings and an example sentence`,
      color, lang: 'ja', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true },
    }, words.slice(0, n).map((c) => ({ ...c, id: `ja${n}-${c.id.slice(3)}` })));
  }

  // Kana.
  addDeck({
    key: 'ja-hiragana', title: 'Hiragana', description: 'Start here. All hiragana: the 46 basic ones, then the ゛ and ゜ versions and the combinations. Read them, hear them and write them',
    color: 0, lang: 'ja', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true },
  }, kanaDeck(false));
  addDeck({
    key: 'ja-katakana', title: 'Katakana', description: 'All katakana, for words from other languages and names: the 46 basic ones, then the ゛ and ゜ versions and the combinations. Read them, hear them and write them',
    color: 1, lang: 'ja', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true },
  }, kanaDeck(true));

  // Kanji.
  const kanji = kanjiDeck(ranked);
  addDeck({
    key: 'ja-kanji', title: 'Kanji',
    description: `All ${kanji.length.toLocaleString('en-US')} jōyō (daily-use) kanji in the order Japanese schools teach them: grade 1 first, the most common first within each grade. Each has its meaning, its readings, a common word that uses it and writing practice. Go at your own pace, alongside the word decks`,
    color: 2, lang: 'ja', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true },
  }, kanji);
  console.log('[japanese] kanji with an example word', kanji.filter((k) => k.ex).length, 'of', kanji.length);

  // Sentences, by the rarest word they use: every example sentence of every word in the list.
  const rankByEntry = new Map();
  ranked.forEach((a, i) => rankByEntry.set(a.e.id, i + 1));
  const LEVELS = [['N5', 1000, 'beginner'], ['N4', 2000, 'elementary'], ['N3', 4000, 'intermediate'], ['N2', 7000, 'upper intermediate'], ['N1', 12000, 'advanced']];
  const pools = LEVELS.map(() => []);
  const seen = new Set(words.map((w) => w.ex));
  for (const a of ranked.slice(0, 10000)) {
    for (const sn of a.e.sense) {
      for (const x of sn.examples || []) {
        const ja = x.sentences.find((y) => y.lang === 'jpn');
        const en = x.sentences.find((y) => y.lang === 'eng');
        if (!ja || !en) continue;
        const text = clean(ja.text);
        if (seen.has(text) || text.length < 5 || text.length > 60) continue;
        seen.add(text);
        const rb0 = trans.get(String(x.source && x.source.value));
        const rb = rb0 && plainOf(rb0) === text ? rb0 : null;
        if (!rb) continue; // readings from Tatoeba, so the furigana is right
        const raw = segment(rb, dict, { raw: true });
        if (!raw) continue;
        let worst = 0;
        for (const t of raw) {
          if (t.sym || t.isAux || t.fixed || !/[\u3040-\u9fff]/.test(t.s)) continue;
          if (!t.entry && /^[\u30a0-\u30ffー]+$/.test(t.s)) continue; // a name (トム), not vocabulary
          const r = t.entry ? rankByEntry.get(t.entry.id) : undefined;
          worst = Math.max(worst, r === undefined ? 99999 : r);
        }
        const li = LEVELS.findIndex(([, max]) => worst <= max);
        if (li < 0) continue;
        pools[li].push({ term: text, def: clean(en.text), rb, len: text.length });
      }
    }
  }
  LEVELS.forEach(([lvl, max, word], i) => {
    const cards = pools[i].sort((a, b) => a.len - b.len).slice(0, 400).map((s, j) => {
      const c = { id: `jasent-${lvl.toLowerCase()}-${j + 1}`, term: s.term, def: s.def };
      if (s.rb) c.rb = s.rb;
      return c;
    });
    addDeck({
      key: `ja-sentences-${lvl.toLowerCase()}`, title: `Japanese sentences · ${lvl}`,
      description: `${cards.length} ${word} sentences with furigana to read aloud and understand (their words are all among the ${max.toLocaleString('en-US')} most common)`,
      color: [0, 1, 2, 3, 8][i], lang: 'ja', learn: { questions: 'self', order: 'random', round: 10, retry: true },
    }, cards);
  });

  // Excerpts written for Cadence, with furigana.
  const EX = [['N5', 'beginner'], ['N4', 'elementary'], ['N3', 'intermediate'], ['N2', 'upper intermediate']];
  EX.forEach(([lvl, word], i) => {
    if (process.env.JA_DRAFT) return; // trying out the word lists before the excerpts exist
    const list = require(path.join(__dirname, 'japanese-excerpts', lvl.toLowerCase() + '.js'));
    const cards = list.map(([ja, en], j) => {
      const term = plainOf(clean(ja));
      const bare = clean(ja).replace(/\[[^\]]*\]/g, '');
      if (hasKanji(bare) || /[[\]|]/.test(bare)) throw new Error(`${lvl} #${j + 1}: a kanji without furigana, or broken markup: ${ja}`);
      return { id: `jaex-${lvl.toLowerCase()}-${j + 1}`, term, def: clean(en), rb: clean(ja) };
    });
    const dup = cards.length - new Set(cards.map((c) => c.term)).size;
    if (dup) throw new Error(`${lvl}: ${dup} duplicate excerpts`);
    if (cards.length < 100) throw new Error(`${lvl}: only ${cards.length} excerpts`);
    addDeck({
      key: `ja-excerpts-${lvl.toLowerCase()}`, title: `Japanese excerpts · ${lvl}`,
      description: `${cards.length} short ${word} texts with furigana to read, hear and understand`,
      color: [7, 0, 1, 2, 3][i], lang: 'ja', learn: { questions: 'self', order: 'deck', round: 5, retry: true },
    }, cards);
  });

  // One path for a new learner: kana, then at each level words, sentences and reading.
  const PATH = [
    ['ja-hiragana', 'Hiragana'], ['ja-katakana', 'Katakana'], ['ja-kanji', 'Kanji'],
    ['ja-words-1000', 'First 1,000 words'], ['ja-sentences-n5', 'Beginner sentences'], ['ja-excerpts-n5', 'Beginner reading'],
    ['ja-words-2500', 'Top 2,500 words'], ['ja-sentences-n4', 'Elementary sentences'], ['ja-excerpts-n4', 'Elementary reading'],
    ['ja-words-5000', 'Top 5,000 words'], ['ja-sentences-n3', 'Intermediate sentences'], ['ja-excerpts-n3', 'Intermediate reading'],
    ['ja-words-10000', 'Top 10,000 words'], ['ja-sentences-n2', 'Upper-intermediate sentences'], ['ja-excerpts-n2', 'Upper-intermediate reading'],
    ['ja-sentences-n1', 'Advanced sentences'],
  ].filter(([k]) => deckFiles[k]);
  if (PATH.length !== decks.length) throw new Error('a deck is missing from the path');
  const ordered = PATH.map(([key, name], i) => {
    const d = decks.find((x) => x.key === key);
    const lvl = (key.match(/-(n\d)$/) || [])[1];
    return { ...d, title: `Japanese ${i + 1} · ${name}${lvl ? ` (${lvl.toUpperCase()})` : ''}` };
  });
  decks.splice(0, decks.length, ...ordered);

  // Stroke data for every character the writing decks use (all the jōyō kanji among them).
  const chars = new Set();
  for (const d of decks) if (d.write) for (const c of deckFiles[d.key]) for (const ch of c.term) chars.add(ch);
  const strokeData = strokes(chars);
  const missing = [...chars].filter((ch) => !strokeData[ch] && /[ぁ-鿿]/.test(ch));

  // Write it all.
  const dir = path.join(OUT, 'japanese');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const [key, cards] of Object.entries(deckFiles)) fs.writeFileSync(path.join(dir, key + '.json'), JSON.stringify({ cards }));
  const guide = process.env.JA_DRAFT ? null : require('./ja/guide');
  const lib = {
    id: 'japanese', version: 2, folder: { id: 'lib-japanese', title: 'Japanese', color: 8 }, credit: CREDIT,
    voice: 'ja', guide, decks,
  };
  fs.writeFileSync(path.join(OUT, 'japanese.json'), JSON.stringify(lib));
  fs.writeFileSync(path.join(OUT, 'strokes.json'), JSON.stringify(strokeData));
  for (const d of decks) console.log('[japanese]', d.title.padEnd(34), d.count);
  const size = (f) => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';
  const dirSize = fs.readdirSync(dir).reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0);
  console.log('[japanese] japanese.json', size(path.join(OUT, 'japanese.json')), '· decks', (dirSize / 1048576).toFixed(1), 'MB · strokes.json', size(path.join(OUT, 'strokes.json')), `(${Object.keys(strokeData).length} characters; no strokes for ${missing.length}: ${missing.slice(0, 30).join('')})`);
  console.log('[japanese] words with an example', words.filter((w) => w.ex).length, '· with furigana', words.filter((w) => w.exRb).length, '·', ((Date.now() - t0) / 1000).toFixed(0), 's');
}

build();
