#!/usr/bin/env node
// Builds the ready-made Mandarin Chinese folder in Study: ui/renderer/library/chinese.json (the
// folder, its decks, its guide), chinese/<deck>.json (each deck's cards), gloss-zh.json (literal English
// for each word), pinyin.json (the pinyin
// converter's dictionary) and strokes-zh.json (how to write every character the decks use).
// One numbered path for a beginner who speaks English:
//   Sounds     pinyin and the four tones, each with a word to hear
//   Hanzi      the 2,500 most used characters, most used first, with readings, meanings, memory
//              aids and writing practice
//   Words      the HSK 3.0 word lists as revised for the exams from 2026, one deck per level:
//              HSK 1 to HSK 6, then HSK 7–9 (each word once, at its level; most used first)
//   Sentences  Tatoeba sentences at six levels (HSK 1–2 to HSK 7–9), by the HSK level of the
//              hardest word in them
//   Reading    short original texts written for Cadence at the same levels, with English
// Every card carries its pinyin (rd: one syllable per character, for pinyin over the characters;
// py: the pinyin as it's written), so a deck can be shown with pinyin, without, or in pinyin only.
// Sources (build/.cache/zh): the HSK lists from complete-hsk-vocabulary (hsk/newest, MIT), wordfreq
// large_zh (CC BY-SA 4.0), CC-CEDICT (CC BY-SA 4.0), Tatoeba (CC BY 2.0 FR), Make Me a Hanzi
// (strokes: Arphic Public License; character notes: LGPL).
'use strict';
const fs = require('fs');
const path = require('path');
const { loadFreq } = require('./ja/freq');
const cedict = require('./zh/cedict');
const { mark, isHan, converter, display, joinWord } = require('./zh/pinyin');
const GLOSS = require('./zh/gloss');

const CACHE = path.join(__dirname, '.cache', 'zh');
const OUT = process.env.LIB_OUT || path.join(__dirname, '..', 'ui', 'renderer', 'library');
const CREDIT = 'HSK 3.0 word lists (2026 exams) from complete-hsk-vocabulary by Yanis Zafirópulos (MIT); word ranks from wordfreq by Robyn Speer (CC BY-SA 4.0); meanings and pinyin from CC-CEDICT (MDBG, CC BY-SA 4.0); example sentences from Tatoeba (CC BY 2.0 FR); recordings of native speakers from FLEURS by Google (CC BY 4.0) and from Tatoeba by GlossaMatik and zhoucantd (CC BY-NC 4.0); radicals from Make Me a Hanzi; stroke order from Make Me a Hanzi (Shaunak Kishore; strokes under the Arphic Public License, character notes LGPL); reading texts, grammar patterns, measure words, number notes and guide written for Cadence.';

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const hanOf = (s) => [...s].filter(isHan);

// Words left out of the word decks: vulgar, or anatomy a first word list can do without.
const SKIP = new Set(['阴道', '阴茎', '做爱', '性交', '色情', '强奸', '妓女', '婊子', '傻逼', '他妈的', '操', '屌', '鸡巴', '奶子', '淫', '肏', '屄']);
// Examples avoid sentences with these.
const UNKIND = ['台湾', '西藏', '新疆', '共产党', '法轮', '天安门', '独立', '杀', '自杀', '强奸', '毒品', '性交', '裸', '屎', '尸体', '他妈', '妈的', '操', '傻逼', '白痴', '笨蛋', '婊子', '黑鬼', '蠢', '丑', '胖子', '死了', '去死', '尿', '屁', '枪', '谋杀', '性', '毒'];
// A person's name in the dictionary: a surname, a "(name)", or someone's years.
const PERSON = /^surname |\(name\)|given name|\b1\d\d\d[-–]|\b(?:emperor|poet|writer|novelist|politician|president|philosopher|actor|actress|singer|painter|general|king of)\b/i;

// A meaning that only points at another word: an erhua (-儿) form, a variant, "see …".
const POINTER = /^(?:erhua (?:form|variant) of|(?:old |archaic |Japanese )?variant of|see(?: also)?|used in|same as)\s+([\u3007\u3400-\u9fff]+)/i;
// A specialist sense, in brackets at the start.
const DOMAIN = /^\((?:zoology|botany|chemistry|physics|medicine|math\.?|mathematics|biology|anatomy|computing|linguistics|geology|Buddhism|Taoism|Chinese medicine|TCM|textiles|banking|finance|sports|baseball|cricket|music|law|military|electricity|astronomy|geography|statistics|economics|meteorology|technical|of a batter)/i;

/** Meanings of a group of entries (one reading), plainly: at most `max` parts and about `len` letters. */
function meaning(entries, max = 4, len = 80) {
  const parts = [];
  const plain = (e) => !e.proper && !cedict.weak(e) && !e.defs.some((d) => /\((?:old|archaic|literary|classical|obsolete)\)/.test(d));
  const all = [];
  for (const e of entries.filter((x, i) => i === 0 || plain(x))) {
    for (let d of e.defs) {
      if (cedict.BAD.test(d) || POINTER.test(d) || /^surname [A-Z]/.test(d) || /^\(Note:/.test(d)) continue;
      d = d.replace(/\s*\(Taiwan pr\.[^)]*\)/g, '').replace(/\(bound form\)\s*/g, '').replace(/\s*\(used in [^)]*\)$/, '').trim();
      if (!d || all.some((x) => x.d === d)) continue;
      // An idiom's figurative meaning before its literal one; specialist senses after everyday ones.
      const rank = /^\(fig\.\)|\(fig\.\)/.test(d) ? 0 : /^\(lit\.\)/.test(d) ? 3 : DOMAIN.test(d) ? 2 : 1;
      all.push({ d: d.replace(/^\(fig\.\)\s*/, ''), rank, i: all.length });
    }
  }
  all.sort((a, b) => a.rank - b.rank || a.i - b.i);
  for (const { d } of all) {
    if (parts.includes(d)) continue;
    if (parts.length >= max || (parts.length && (parts.join('; ') + d).length > len)) continue;
    parts.push(d);
  }
  if (!parts.length) {
    // Only a pointer or a name: say what it is.
    const d = entries[0].defs.find((x) => x) || '';
    return d.replace(/\s*\(Taiwan pr\.[^)]*\)/g, '');
  }
  return parts.join('; ');
}

function build() {
  const t0 = Date.now();
  const { bySimp, trad } = cedict.load();
  const sents = cedict.tatoeba();
  const { usual, tally } = cedict.readings(sents);


  // ---- the converter's dictionary: every simplified word (all Chinese characters, up to 6) read
  // the usual way. Words with very rare characters are left out (they'd only make it bigger).
  const freq = loadFreq(path.join(CACHE, 'large_zh.msgpack.gz'));
  const known = new Set();
  const topWords = new Set();
  for (const { word } of freq.slice(0, 150000)) {
    topWords.add(word);
    for (const c of word) if (isHan(c)) known.add(c);
  }
  for (const s of sents) for (const c of s.zh) if (isHan(c)) known.add(c);
  // How common each word is, 0–8 (wordfreq's Zipf scale): the converter splits text by it.
  const zipf = new Map();
  for (const { word, freq: f } of freq) if (!zipf.has(word)) zipf.set(word, Math.max(0, Math.min(8, Math.round(Math.log10(f) + 9))));
  const dict = {};
  for (const [w, es] of bySimp) {
    const ch = [...w];
    if (ch.length > 6 || !ch.every(isHan) || ch.some((c) => trad.has(c))) continue;
    if (ch.length > 1 && !ch.every((c) => known.has(c))) continue;
    if (ch.length > 1 && es.every((e) => e.proper) && !topWords.has(w)) continue; // names nobody writes
    const u = usual(w);
    if (!u || u.py.length !== ch.length) continue;
    const f = zipf.get(w) || 0;
    dict[w] = u.py.map((s) => s.replace(/u:/g, 'v')).join(' ') + (f ? `|${f}` : '');
  }
  const conv = converter(dict);
  /** The pinyin of any text: { rd: marked syllables, one per character; py: as written }. */
  const pinyin = (text, over) => {
    const segs = conv.segment(text);
    let syl = conv.syllables(text);
    if (over) syl = syl.map((s, i) => over[i] || s);
    const rd = syl.map((s) => (s ? mark(s) : ''));
    return { rd: rd.join(' '), py: display(segs, rd), unknown: syl.filter((s) => !s).length };
  };
  /** Text whose readings can be set where the usual one is wrong: "还[huan2]钱" → 还钱, huán qián. */
  const readMarked = (raw) => {
    const over = [];
    let text = '';
    const src = clean(raw);
    const re = /(.)\[([A-Za-zü:]+[1-5])\]/gu;
    let last = 0;
    let m;
    while ((m = re.exec(src))) {
      text += src.slice(last, m.index) + m[1];
      over[hanOf(text).length - 1] = m[2];
      last = re.lastIndex;
    }
    text += src.slice(last);
    return { text, ...pinyin(text, over) };
  };

  // ---- ranked words
  const wide = []; // enough words to rank the characters; the decks use the first 9,000
  const seenW = new Set();
  for (const { word, freq: f } of freq) {
    if (wide.length >= 40000) break;
    const ch = [...word];
    if (!ch.length || !ch.every(isHan) || ch.some((c) => trad.has(c)) || SKIP.has(word) || seenW.has(word)) continue;
    const u = usual(word);
    if (!u) continue;
    const strong = u.entries.filter((e) => !cedict.weak(e));
    if (!strong.length) continue;
    if (strong.every((e) => e.proper) && strong.every((e) => PERSON.test(e.defs.join('/')))) continue;
    if (strong.some((e) => e.defs.some((d) => /\(vulgar\)|\(offensive\)/.test(d)))) continue;
    seenW.add(word);
    wide.push({ word, f, u });
  }
  const ranked = wide.slice(0, 9000);
  const rankOf = new Map(ranked.map((r, i) => [r.word, i + 1]));
  const freqRank = new Map();
  freq.forEach(({ word }, i) => { if (!freqRank.has(word)) freqRank.set(word, i + 1); });

  // ---- the HSK 3.0 word lists (HSK 1–6, then the 7–9 band as one), as revised for the exams from
  // 2026. Each word is at the first level that has it.
  const HSK = path.join(CACHE, 'hsk', 'newest');
  const hskLevel = new Map();
  const hskWords = [];
  for (let l = 1; l <= 7; l++) {
    for (const e of JSON.parse(fs.readFileSync(path.join(HSK, `${l}.json`), 'utf8'))) {
      const w = e.simplified;
      if (hskLevel.has(w) || ![...w].every(isHan)) continue;
      hskLevel.set(w, l);
      hskWords.push({ level: l, word: w, e });
    }
  }
  // Within a level, most used first.
  const byUse = (a, b) => (freqRank.get(a.word) || 1e9) - (freqRank.get(b.word) || 1e9) || (a.e.frequency || 1e9) - (b.e.frequency || 1e9);
  hskWords.sort((a, b) => a.level - b.level || byUse(a, b));
  // 你好 isn't on the lists (it's 你 + 好, both HSK 1), but it's the first thing anyone says: early in HSK 1.
  const EXTRA = [{ level: 1, word: '你好', at: 20, note: 'not on the HSK list itself (it’s 你 + 好), but the first thing everyone says' }];
  for (const x of EXTRA) {
    if (hskLevel.has(x.word)) continue;
    hskWords.splice(hskWords.findIndex((y) => y.level === x.level) + x.at, 0, { level: x.level, word: x.word, e: { forms: [] }, extra: x.note });
  }
  /** A word not on the lists, as list words (我们的 → 我们 + 的), the easiest way; null if it can't be. */
  const splitHsk = (w) => {
    const ch = [...w];
    const best = [{ lvl: 0, parts: [] }];
    for (let i = 1; i <= ch.length; i++) {
      for (let k = 1; k <= Math.min(6, i); k++) {
        const prev = best[i - k];
        const part = ch.slice(i - k, i).join('');
        if (!prev || !hskLevel.has(part)) continue;
        const lvl = Math.max(prev.lvl, hskLevel.get(part));
        if (!best[i] || lvl < best[i].lvl) best[i] = { lvl, parts: [...prev.parts, part] };
      }
    }
    return best[ch.length] || null;
  };
  /** How hard a piece of text is: its easiest split into words (list words at their level, a -儿
   *  form at its base word's, a person's name free, a place as HSK 5, any other word by how much
   *  it's used), and the hardest word in that split. 8 = beyond the lists. */
  const tokenLevel = (t) => {
    if (hskLevel.has(t)) return hskLevel.get(t);
    if (t === '儿') return 1;
    if (t.length > 1 && t.endsWith('儿') && hskLevel.has(t.slice(0, -1))) return hskLevel.get(t.slice(0, -1));
    const es = bySimp.get(t) || [];
    if (es.length && es.every((e) => e.proper)) {
      if (es.some((e) => PERSON.test(e.defs.join('/')))) return 1;
      const r = rankOf.get(t);
      return r ? Math.max(1, LEVEL_BY_RANK.find(([n]) => r <= n)[1] - 1) : 5; // a well-known place (北京) is easy
    }
    if ([...t].length > 1 && !dict[t]) return null;
    const r = rankOf.get(t);
    return r ? LEVEL_BY_RANK.find(([n]) => r <= n)[1] : 8;
  };
  const textLevel = (text) => {
    let worst = 1;
    for (const run of text.match(/[\u3007\u3400-\u9fff]+/g) || []) {
      const ch = [...run];
      const best = [{ mx: 1, n: 0 }];
      for (let i = 1; i <= ch.length; i++) {
        for (let k = 1; k <= Math.min(6, i); k++) {
          const prev = best[i - k];
          const lv = prev && tokenLevel(ch.slice(i - k, i).join(''));
          if (!lv) continue;
          const c = { mx: Math.max(prev.mx, lv), n: prev.n + 1 };
          if (!best[i] || c.mx < best[i].mx || (c.mx === best[i].mx && c.n < best[i].n)) best[i] = c;
        }
      }
      worst = Math.max(worst, best[ch.length] ? best[ch.length].mx : 8);
    }
    return worst;
  };
  const LEVEL_BY_RANK = [[300, 1], [500, 2], [1000, 3], [2000, 4], [3600, 5], [5400, 6], [9000, 7]];
  /** A word's HSK level (7 = 7–9): from the lists, else from its parts, else about where its use puts it; 8 = beyond. */
  const wordLevel = (w) => {
    if (hskLevel.has(w)) return hskLevel.get(w);
    const sp = splitHsk(w);
    if (sp) return sp.lvl;
    const r = rankOf.get(w);
    return r ? LEVEL_BY_RANK.find(([n]) => r <= n)[1] : 8;
  };
  const charF = new Map();
  const charRead = new Map(); // character → reading → weight, from the words it's in
  const wordsWith = new Map(); // character → the most used words with it
  for (const r of wide) {
    const ch = [...r.word];
    ch.forEach((c, i) => {
      charF.set(c, (charF.get(c) || 0) + r.f);
      const m = charRead.get(c) || new Map();
      const s = r.u.py[i].toLowerCase();
      m.set(s, (m.get(s) || 0) + r.f);
      charRead.set(c, m);
      if (ch.length > 1) {
        const l = wordsWith.get(c) || [];
        if (l.length < 3) l.push(r);
        wordsWith.set(c, l);
      }
    });
  }
  /** How often `word` is read `py`: a character by the words it's in, a word by Tatoeba. */
  const otherShare = (word, py) => {
    const k = py.join(' ').toLowerCase();
    const m = [...word].length === 1 ? charRead.get(word) : tally.get(word);
    if (!m) return 0;
    const all = [...m.values()].reduce((a, b) => a + b, 0);
    return (m.get(k) || 0) / all;
  };

  // ---- every sentence: its words, how hard it is (the rank of its rarest word)
  const usable = [];
  for (const s of sents) {
    if (!s.en || !/[。！？]$/.test(s.zh)) continue;
    const han = hanOf(s.zh);
    if (han.length < 3 || han.length > 30) continue;
    if (UNKIND.some((u) => s.zh.includes(u))) continue;
    if (/[A-Za-z0-9０-９]/.test(s.zh)) continue;
    let max = 0;
    let lvl = 1;
    let ok = true;
    const words = new Set();
    for (const t of conv.segment(s.zh)) {
      if (!t.py) {
        if ([...t.text].some(isHan)) { ok = false; break; }
        continue;
      }
      const w = t.text;
      const r = rankOf.get(w);
      if (!r && !hskLevel.has(w)) {
        // A person's name (汤姆) is fine; a place (潮州) counts as a harder word.
        const es = bySimp.get(w) || [];
        if (es.length && es.every((e) => e.proper)) {
          if (!es.some((e) => PERSON.test(e.defs.join('/')))) { max = Math.max(max, 3000); lvl = Math.max(lvl, 5); }
          continue;
        }
      }
      // A rarer dictionary word makes it too hard for the sentence decks; it's still fine as an example.
      max = Math.max(max, r || (hskLevel.has(w) ? 9000 : 20000));
      lvl = Math.max(lvl, wordLevel(w));
      if (r || hskLevel.has(w)) words.add(w);
      const sp = !hskLevel.has(w) && splitHsk(w);
      if (sp) for (const p of sp.parts) words.add(p);
    }
    if (ok) usable.push({ ...s, max, lvl: Math.max(lvl === 8 ? 8 : 1, textLevel(s.zh)), words, n: han.length });
  }
  // Good example sentences for each word: few rare words, a comfortable length; the best few kept.
  const cands = new Map();
  for (const s of usable) {
    if (s.n < 4 || s.n > 22) continue;
    const cost = s.max + Math.abs(s.n - 9) * 40 + (s.n > 16 ? 400 : 0);
    for (const w of s.words) {
      // 你好 only as a greeting, at the start of what's said (not 对你好 “good for you”).
      if (w === '你好' && /[^，。！？：、“"\s]你好/.test(s.zh)) continue;
      // A sentence well above the word's own level is a poor example for it.
      const over = Math.max(0, s.lvl - (hskLevel.get(w) || 7) - 1);
      const l = cands.get(w) || [];
      l.push({ s, cost: cost + over * 2500 });
      cands.set(w, l);
    }
  }
  for (const l of cands.values()) l.sort((a, b) => a.cost - b.cost || a.s.id - b.s.id).splice(12);
  // Each sentence used as rarely as possible: one already used costs more, and so does one that
  // differs from a used one only by who (我是你的 / 我是她的).
  const shape = (zh) => 'shape:' + zh.replace(/[我你您他她它们]/g, 'X');
  const uses = new Map();
  const best = new Map();
  for (const r of hskWords) {
    const l = cands.get(r.word);
    if (!l) continue;
    let pick = null;
    for (const c of l) {
      const cost = c.cost + ((uses.get(c.s.id) || 0) + (uses.get(shape(c.s.zh)) || 0)) * 600;
      if (!pick || cost < pick.cost) pick = { s: c.s, cost };
    }
    uses.set(pick.s.id, (uses.get(pick.s.id) || 0) + 1);
    uses.set(shape(pick.s.zh), (uses.get(shape(pick.s.zh)) || 0) + 1);
    best.set(r.word, pick);
  }

  const deckFiles = {};
  const decks = [];
  const usedEx = new Set();

  // ---- words: one deck per HSK level
  const wordCard = (r) => {
    const { word, u } = r;
    const rd = u.py.map(mark);
    const gl = GLOSS[word];
    const card = { id: `zh-${word}`, term: word, def: gl ? gl[0] : meaning(u.entries), rd: rd.join(' '), py: joinWord(rd) };
    const notes = [];
    if (gl && gl[1]) notes.push(gl[1]);
    const cl = [...new Set(u.entries.flatMap((e) => e.cl))];
    if (cl.length) notes.push(`measure word: ${cl.slice(0, 3).join(', ')}`);
    // Another reading, when it's a common one (还 huán: to give back; not 的 dí).
    for (const g of gl ? [] : u.others) {
      const m = meaning(g, 2, 40);
      const n = otherShare(word, g[0].py);
      if (!g.every((e) => cedict.weak(e) || e.proper) && realEntries(g) && m && n >= 0.05) { notes.push(`also ${joinWord(g[0].py.map(mark))}: ${m}`); break; }
    }
    const tr = u.trad || u.entries[0].trad;
    if (tr !== word) notes.push(`traditional ${tr}`);
    if (notes.length) card.note = notes.join(' · ');
    return card;
  };
  /** What a word means: its usual reading's entries; another reading's if the usual one only points
   *  elsewhere (节 jiē "see 节骨眼" → jié); or the word a pointer names (离谱儿 → 离谱, 做主 → 作主). */
  const realDef = (d) => !cedict.BAD.test(d) && !POINTER.test(d) && !/^surname [A-Z]/.test(d) && !/^\((?:Note:|used in)/.test(d);
  const realEntries = (es) => es.some((e) => e.defs.some(realDef));
  // Everyday, not only a literary or archaic sense (把手 bǎshou "handle", not bǎshǒu "to clasp hands").
  const everyday = (es) => es.some((e) => e.defs.some((d) => realDef(d) && !/^\((?:literary|archaic|old|classical)\)/.test(d)));
  const resolve = (word, u, depth = 0) => {
    const swap = (g) => ({ u: { ...u, py: g[0].py, entries: g, others: [u.entries, ...u.others.filter((x) => x !== g)] } });
    if (everyday(u.entries)) return { u };
    const g = u.others.find(everyday) || (!realEntries(u.entries) && u.others.find(realEntries));
    if (g) return swap(g);
    if (realEntries(u.entries)) return { u };
    if (depth > 1) return null;
    for (const e of [...u.entries, ...u.others.flat()]) {
      for (const d of e.defs) {
        const m = d.match(POINTER);
        const t = m && m[1] !== word && usual(m[1]);
        const r = t && resolve(m[1], t, depth + 1);
        if (r) return { u: { ...u, entries: r.u.entries, others: [], trad: u.entries[0].trad }, via: { erhua: /^erhua/i.test(d), word: m[1] } };
      }
    }
    return null;
  };
  /** A list word the dictionary can't read: from the list's own entry. */
  const listCard = ({ word, e }) => {
    const f = e.forms[0];
    const rd = f.transcriptions.numeric.split(' ').map(mark);
    const means = f.meanings.filter((m) => !POINTER.test(m) && !cedict.BAD.test(m));
    const card = { id: `zh-${word}`, term: word, def: (means.length ? means : f.meanings).slice(0, 3).join('; '), rd: rd.join(' '), py: joinWord(rd) };
    if (f.traditional && f.traditional !== word) card.note = `traditional ${f.traditional}`;
    return card;
  };
  // Examples no harder than they need to be: two levels above a beginner word at most.
  const exampleFor = (card, word, level) => {
    const b = best.get(word);
    if (!b || b.s.lvl > (level <= 2 ? 4 : level <= 4 ? 6 : 8)) return;
    const p = pinyin(b.s.zh);
    Object.assign(card, { ex: b.s.zh, exRd: p.rd, exPy: p.py, exT: b.s.en });
    usedEx.add(b.s.zh);
  };
  const HSK_LEVELS = [[1, 'HSK 1'], [2, 'HSK 2'], [3, 'HSK 3'], [4, 'HSK 4'], [5, 'HSK 5'], [6, 'HSK 6'], [7, 'HSK 7–9']];
  let withEx = 0;
  const fromList = [];
  for (const [l, label] of HSK_LEVELS) {
    const key = `zh-words-hsk${l}`;
    const cards = hskWords.filter((x) => x.level === l).map((x) => {
      const u0 = usual(x.word);
      const r = u0 && u0.py.length === [...x.word].length ? resolve(x.word, u0) : null;
      if (!r) fromList.push(x.word);
      const c = r ? wordCard({ word: x.word, u: r.u }) : listCard(x);
      if (r && r.via) {
        const base = usual(r.via.word);
        const how = r.via.erhua ? `with the -儿 (-r) ending of northern speech; also said ${r.via.word}` : `also written ${r.via.word}`;
        c.note = [how + (base ? ` (${joinWord(base.py.map(mark))})` : ''), c.note].filter(Boolean).join(' · ');
      }
      if (x.extra) c.note = [x.extra, c.note].filter(Boolean).join(' · ');
      exampleFor(c, x.word, l);
      if (c.ex) withEx++;
      return c;
    });
    deckFiles[key] = cards;
    const listed = hskWords.filter((x) => x.level === l && !x.extra).length.toLocaleString('en-US');
    const about = l === 7
      ? `The ${listed} words of the advanced HSK 7–9 band`
      : `The ${listed} new words of ${label}${l === 1 ? ', the first level (and 你好)' : ''}`;
    decks.push({ key, name: `${label} words`, description: `${about} (HSK 3.0, as tested from 2026), most used first, each with its pinyin and, where there is a good one, an example sentence. Write them too`, lang: 'zh', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true } });
  }
  if (fromList.length) console.log(`[chinese] ${fromList.length} list words read from the list itself: ${fromList.slice(0, 12).join(' ')}`);

  // ---- hanzi: the 2,500 most used characters
  const strokesAll = new Map();
  for (const line of fs.readFileSync(path.join(CACHE, 'graphics.txt'), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const g = JSON.parse(line);
    strokesAll.set(g.character, g.medians);
  }
  const mmah = new Map();
  for (const line of fs.readFileSync(path.join(CACHE, 'dictionary.txt'), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const g = JSON.parse(line);
    mmah.set(g.character, g);
  }
  const chars = [...charF.entries()].filter(([c]) => strokesAll.has(c) && bySimp.has(c)).sort((a, b) => b[1] - a[1]).slice(0, 2500).map(([c]) => c);
  const hanzi = chars.map((c) => {
    const reads = [...charRead.get(c).entries()].sort((a, b) => b[1] - a[1]);
    const es = bySimp.get(c);
    const pick = (s) => es.filter((e) => e.py[0].toLowerCase() === s && !cedict.weak(e) && !e.proper);
    let main = reads.find(([s]) => pick(s).length);
    const rdN = main ? main[0] : usual(c).py[0];
    let def = main ? meaning(pick(rdN), 3, 60) : meaning(usual(c).entries, 3, 60);
    if (!def) def = (mmah.get(c) || {}).definition || '';
    if (GLOSS[c]) def = GLOSS[c][0];
    const card = { id: `hanzi-${c.codePointAt(0).toString(16)}`, term: c, def, rd: mark(rdN), py: mark(rdN) };
    const notes = [];
    const total = reads.reduce((a, [, w]) => a + w, 0);
    const other = reads.filter(([s, w]) => s !== rdN && pick(s).length && w / total >= 0.03).slice(0, 2).map(([s]) => mark(s));
    if (other.length) notes.push(`also read ${other.join(', ')}`);
    notes.push(`${strokesAll.get(c).length} stroke${strokesAll.get(c).length === 1 ? '' : 's'}`);
    const m = mmah.get(c);
    if (m && m.etymology) {
      const et = m.etymology;
      if (et.type === 'pictophonetic' && et.semantic && et.phonetic) {
        const ph = dict[et.phonetic] ? mark(dict[et.phonetic].split(/[ |]/)[0]) : '';
        notes.push(`${et.semantic}${et.hint ? ` (${et.hint})` : ''} gives the meaning, ${et.phonetic}${ph ? ` (${ph})` : ''} the sound`);
      } else if (et.type === 'pictophonetic' && et.semantic) {
        notes.push(`${et.semantic}${et.hint ? ` (${et.hint})` : ''} gives the meaning`);
      } else if (et.hint && et.hint.split(' ').length > 2) {
        notes.push(et.hint.replace(/blanklets/g, 'blankets').replace(/\s+/g, ' ').trim());
      }
    }
    card.note = notes.join(' · ');
    const w = (wordsWith.get(c) || [])[0];
    if (w) {
      const wr = w.u.py.map(mark);
      Object.assign(card, { ex: w.word, exRd: wr.join(' '), exPy: joinWord(wr), exT: meaning(w.u.entries, 2, 50) });
    }
    return card;
  });
  deckFiles['zh-hanzi'] = hanzi;
  decks.push({ key: 'zh-hanzi', name: 'Characters', description: `The ${hanzi.length.toLocaleString('en-US')} most used Chinese characters (hanzi), most used first. Each has its pinyin, its meaning, a memory aid from its parts, a common word that uses it and writing practice. Go at your own pace, alongside the word decks`, lang: 'zh', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true } });

  // ---- sounds
  deckFiles['zh-sounds'] = require('./zh/sounds').cards();
  decks.push({ key: 'zh-sounds', name: 'Pinyin and tones', description: 'Start here. The four tones and every sound of Mandarin as pinyin spells it, explained for English speakers, each with a word to hear', lang: 'zh', learn: { questions: 'choice', order: 'deck', round: 10, retry: true } });

  // ---- sentences by level: 400 each, easiest first
  const LEVELS = [['hsk2', 'Beginner', 'HSK 1–2', 2, 4, 10], ['hsk3', 'Elementary', 'HSK 3', 3, 5, 14], ['hsk4', 'Intermediate', 'HSK 4', 4, 6, 18], ['hsk5', 'Upper-intermediate', 'HSK 5', 5, 8, 24], ['hsk6', 'Advanced', 'HSK 6', 6, 10, 30], ['hsk7', 'Mastery', 'HSK 7–9', 7, 10, 30]];
  const seen = new Set();
  const hardest = (s) => [...s.words].sort((a, b) => wordLevel(b) - wordLevel(a) || (freqRank.get(b) || 1e9) - (freqRank.get(a) || 1e9))[0];
  for (const [lvl, word, hsk, hi, minN, maxN] of LEVELS) {
    // Sentences whose hardest word is at this level (a few from the level below if there aren't enough).
    const fits = (s, lo) => s.lvl > lo && s.lvl <= hi && s.n >= minN && s.n <= maxN && !seen.has(s.zh) && !usedEx.has(s.zh);
    let pool = usable.filter((s) => fits(s, hi === 2 ? 0 : hi - 1));
    if (pool.length < 400) pool = pool.concat(usable.filter((s) => s.lvl === hi - 1 && fits(s, 0)));
    pool.sort((a, b) => ((a.id * 2654435761) % 4294967296) - ((b.id * 2654435761) % 4294967296));
    const picked = [];
    const per = new Map();
    for (const s of pool) {
      if (picked.length >= 400) break;
      const top = hardest(s);
      if ((per.get(top) || 0) >= 3) continue;
      per.set(top, (per.get(top) || 0) + 1);
      seen.add(s.zh);
      picked.push(s);
    }
    picked.sort((a, b) => a.lvl - b.lvl || a.max - b.max || a.n - b.n);
    deckFiles[`zh-sentences-${lvl}`] = picked.map((s) => {
      const p = pinyin(s.zh);
      return { id: `zhsent-${lvl}-${s.id}`, term: s.zh, def: s.en, rd: p.rd, py: p.py };
    });
    decks.push({ key: `zh-sentences-${lvl}`, name: `${word} sentences`, level: hsk, description: `${picked.length} ${word.toLowerCase()} sentences to read aloud and understand, easier ones first (their words are all from ${hsk} or below, apart from names)`, lang: 'zh', learn: { questions: 'self', order: 'deck', round: 10, retry: true } });
    if (picked.length < 400) console.warn(`[chinese] ${lvl}: only ${picked.length} sentences`);
  }

  // ---- reading: texts written for Cadence. A reading can be set in the text: 还[huan2].
  const misread = [];
  for (const [lvl, word, hsk] of LEVELS) {
    const file = path.join(__dirname, 'chinese-excerpts', lvl + '.js');
    if (!fs.existsSync(file)) { if (process.env.ZH_DRAFT) continue; throw new Error(`missing ${file}`); }
    const list = require(file);
    const cards = list.map(([zhRaw, en], j) => {
      const p = readMarked(zhRaw);
      const text = p.text;
      if (/[[\]]/.test(text)) throw new Error(`${lvl} #${j + 1}: broken reading markup: ${zhRaw}`);
      if ([...text].some((c) => trad.has(c))) throw new Error(`${lvl} #${j + 1}: traditional characters: ${text}`);
      if (p.unknown) misread.push(`${lvl} #${j + 1}: no pinyin for ${hanOf(text).filter((c, i) => !p.rd.split(' ')[i]).join('')}`);
      return { id: `zhex-${lvl}-${j + 1}`, term: text, def: clean(en), rd: p.rd, py: p.py };
    });
    const dup = cards.length - new Set(cards.map((c) => c.term)).size;
    if (dup) throw new Error(`${lvl}: ${dup} duplicate texts`);
    if (cards.length < 100 && !process.env.ZH_DRAFT) throw new Error(`${lvl}: only ${cards.length} texts`);
    // How hard the texts are by the HSK lists: the level of the hardest word in each (names aside).
    const lv = cards.map((c) => textLevel(c.term));
    const hist = [1, 2, 3, 4, 5, 6, 7, 8].map((l) => lv.filter((x) => x === l).length);
    console.log(`[chinese] ${lvl} reading, hardest word per text at HSK 1–7(–9), 8=beyond: ${hist.join(' ')}`);
    if (process.env.ZH_LEVELS) {
      const cap = Number(lvl.slice(3)) + 1;
      cards.forEach((c, i) => {
        if (lv[i] <= cap) return;
        const hard = conv.segment(c.term).filter((x) => x.py && textLevel(x.text) > cap).map((x) => `${x.text}${textLevel(x.text)}`);
        console.log(`  ${lvl} #${i + 1} ${hard.join(' ')} | ${c.term.slice(0, 30)}`);
      });
    }
    deckFiles[`zh-excerpts-${lvl}`] = cards;
    decks.push({ key: `zh-excerpts-${lvl}`, name: `${word} reading`, level: hsk, description: `${cards.length} short ${word.toLowerCase()} texts written for Cadence, to read, hear and understand`, lang: 'zh', learn: { questions: 'self', order: 'deck', round: 5, retry: true } });
  }
  if (misread.length) throw new Error('readings missing:\n' + misread.join('\n'));

  // ---- one numbered path
  // ---- everyday words by topic (food, festivals, hobbies…): a list to look things up in, every level.
  // The words and their English are in zh/topics.js; pinyin, measure words and traditional forms come
  // from CC-CEDICT, the level from the HSK lists. A word the dictionary doesn't have stops the build.
  {
    const TOPICS = require('./zh/topics');
    const cards = [];
    const missing = [];
    TOPICS.forEach(([topic, words], ti) => {
      for (const [word, en, extra] of words) {
        const u0 = usual(word);
        const r = u0 && u0.py.length === [...word].length ? resolve(word, u0) : null;
        if (!r) {
          // A phrase (听音乐, 吃了吗): its pinyin word by word, each word from the dictionary.
          const segs = conv.segment(word);
          const p = pinyin(word);
          const syl = p.rd.split(' ');
          if (!segs.every((sg) => sg.py && sg.py.length === [...sg.text].length) || p.unknown || syl.length !== [...word].length) { missing.push(word); continue; }
          const notes = [topic, 'a phrase'];
          if (extra) notes.push(extra);
          cards.push({ id: `zh-topic${ti + 1}-${word}`, term: word, def: en, rd: p.rd, py: p.py.replace(/[.。?？!！]$/, ''), note: notes.join(' · ') });
          continue;
        }
        const rd = r.u.py.map(mark);
        const lv = hskLevel.get(word);
        const notes = [topic, lv ? (lv === 7 ? 'HSK 7–9' : `HSK ${lv}`) : 'not on the HSK lists'];
        if (extra) notes.push(extra);
        const cl = [...new Set(r.u.entries.flatMap((e) => e.cl))];
        if (cl.length) notes.push(`measure word: ${cl.slice(0, 2).join(', ')}`);
        const tr = r.u.trad || r.u.entries[0].trad;
        if (tr && tr !== word) notes.push(`traditional ${tr}`);
        cards.push({ id: `zh-topic${ti + 1}-${word}`, term: word, def: en, rd: rd.join(' '), py: joinWord(rd), note: notes.join(' · ') });
      }
    });
    if (missing.length) throw new Error(`topic words CC-CEDICT doesn't have: ${missing.join(' ')}`);
    deckFiles['zh-topics'] = cards;
    const off = cards.filter((c) => c.note.includes('not on the HSK lists')).length;
    decks.push({ key: 'zh-topics', name: 'Everyday words by topic', description: `A word list to look things up in, beside the numbered path: ${cards.length.toLocaleString('en-US')} everyday words in ${TOPICS.length} topics (food and drink, festivals and traditions, hobbies, sports, family, home, shopping, travel, feelings and more), every level, ${off} of them words the HSK lists leave out. Each card names its topic and its HSK level. Search the deck for a word in English, pinyin or characters, or for a topic`, lang: 'zh', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true } });
    console.log('[chinese] everyday words by topic:', cards.length, 'words,', TOPICS.length, 'topics,', off, 'not on the HSK lists');
  }

  // ---- popular idioms (成语) to memorize, most used first: the meaning, what it says word for word and
  // the story behind it are in zh/idioms.js; pinyin and traditional forms from CC-CEDICT, the level from
  // the HSK lists, and an example from Tatoeba where a sentence uses the idiom.
  {
    const IDIOMS = require('./zh/idioms');
    const NO_IDIOM_EX = new Set(['胡说八道', '自以为是', '大惊小怪', '理所当然', '持之以恒', '自强不息', '马马虎虎', '花言巧语', '一劳永逸']);
    const seen = new Set();
    const missing = [];
    const list = [];
    IDIOMS.forEach(([theme, items]) => {
      for (const [word, meaningEn, literal, story] of items) {
        if (seen.has(word)) continue; // in two themes: once, at the first
        seen.add(word);
        const u0 = usual(word);
        const r = u0 && u0.py.length === [...word].length ? resolve(word, u0) : null;
        if (!r) { missing.push(word); continue; }
        list.push({ word, meaningEn, literal, story, theme, r, f: zipf.get(word) || 0, i: list.length });
      }
    });
    if (missing.length) throw new Error(`idioms CC-CEDICT doesn't have: ${missing.join(' ')}`);
    list.sort((a, b) => b.f - a.f || a.i - b.i);
    const exUsed = new Set();
    let withEx = 0;
    const cards = list.map(({ word, meaningEn, literal, story, theme, r }) => {
      const rd = r.u.py.map(mark);
      const lv = hskLevel.get(word);
      const notes = [`literally “${literal}”`];
      if (story) notes.push(story);
      notes.push(theme, lv ? (lv === 7 ? 'HSK 7–9' : `HSK ${lv}`) : 'not on the HSK lists');
      const tr = r.u.trad || r.u.entries[0].trad;
      if (tr && tr !== word) notes.push(`traditional ${tr}`);
      const card = { id: `zh-idiom-${word}`, term: word, def: meaningEn, rd: rd.join(' '), py: joinWord(rd), note: notes.join(' · ') };
      // The shortest kind, everyday sentence that uses it (and isn't already another idiom's example).
      // None for these: the only short sentences are crude, unkind or translated wrongly.
      let ex = null;
      for (const st of NO_IDIOM_EX.has(word) ? [] : sents) {
        if (!st.en || !st.zh.includes(word) || exUsed.has(st.zh) || !/[。！？]$/.test(st.zh)) continue;
        const n = hanOf(st.zh).length;
        if (n > 24 || n < word.length + 2 || /[A-Za-z0-9０-９]/.test(st.zh) || UNKIND.some((x) => st.zh.includes(x))) continue;
        if (!ex || n < hanOf(ex.zh).length || (n === hanOf(ex.zh).length && st.id < ex.id)) ex = st;
      }
      if (ex) {
        exUsed.add(ex.zh);
        const p = pinyin(ex.zh);
        Object.assign(card, { ex: ex.zh, exRd: p.rd, exPy: p.py, exT: ex.en });
        withEx++;
      }
      return card;
    });
    deckFiles['zh-idioms'] = cards;
    decks.push({ key: 'zh-idioms', name: 'Popular idioms (成语)', description: `${cards.length} popular Chinese idioms (chengyu) to memorize, most used first: what each one means, what it says word for word, the story behind the famous ones, and an example sentence where there is a good one (${withEx}). In 9 themes (fables and stories, numbers, animals, effort and learning, character, feelings, talking, situations, wishes and greetings): search the deck for one`, lang: 'zh', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true } });
    console.log('[chinese] popular idioms:', cards.length, '· with an example', withEx);
  }

  // ---- tone pairs: two-syllable words to hear and name the tones of, all 16 pairs of full tones
  // (no neutral tone: the voice doesn't always say it lightly). Words with 一 or 不 are left out
  // (their tones change with the next one), and so are words read more than one way.
  const toneOf = (s) => { const m = s.match(/[1-5]$/); return m ? +m[0] : 5; };
  {
    const byPair = new Map();
    for (const x of hskWords) {
      if (x.level > 4 || [...x.word].length !== 2 || /[一不]/.test(x.word)) continue;
      const u = usual(x.word);
      if (!u || u.py.length !== 2 || u.others.some((g) => !g.every((e) => cedict.weak(e) || e.proper) && realEntries(g) && otherShare(x.word, g[0].py) >= 0.05)) continue;
      if (u.py.some((y) => !/^[a-z:]+[1-5]$/i.test(y))) continue;
      const tones = u.py.map(toneOf);
      if (tones.some((t) => t === 5)) continue;
      const r = resolve(x.word, u);
      if (!r || r.via) continue;
      const k = tones.join('');
      const l = byPair.get(k) || [];
      if (l.length < 12) l.push({ x, r });
      byPair.set(k, l);
    }
    const pairs = [...byPair.keys()].sort();
    if (pairs.length !== 16) throw new Error(`tone pairs: only ${pairs.length} of the 16 pairs`);
    const cards = [];
    for (let i = 0; i < 12; i++) {
      for (const k of pairs) {
        const e = byPair.get(k)[i];
        if (!e) continue;
        const c = wordCard({ word: e.x.word, u: e.r.u });
        const t = k.split('');
        const said = k === '33' ? ' · two 3rd tones in a row: the first is said as a 2nd tone' : '';
        c.id = `zh-tones-${e.x.word}`;
        c.note = [`tones ${t.join(' + ')}${said}`, `HSK ${e.x.level}`, c.note].filter(Boolean).join(' · ');
        cards.push(c);
      }
    }
    deckFiles['zh-tones'] = cards;
    decks.push({ key: 'zh-tones', name: 'Tone pairs (声调)', description: `Hear a word and pick the tone of each syllable: ${cards.length} everyday two-syllable words from HSK 1–4, through all 16 pairs of tones (1+1 to 4+4), mixed so every round has all kinds. Tones can be picked by clicking or with the keys 1–4`, lang: 'zh', learn: { questions: 'tones', order: 'deck', round: 10, retry: true } });
    console.log('[chinese] tone pairs:', cards.length, 'words,', pairs.map((k) => `${k}:${byPair.get(k).length}`).join(' '));
  }

  // ---- measure words (量词): what each counts, the nouns it goes with, and a phrase (zh/measure.js)
  {
    const MW = require('./zh/measure');
    const cards = MW.map(([word, def, nouns, ex, exT], i) => {
      const p = readMarked(word);
      if (p.unknown) throw new Error(`measure word ${word}: no pinyin`);
      const lv = hskLevel.get(p.text);
      const e = readMarked(ex);
      if (e.unknown) throw new Error(`measure word ${word}: no pinyin for its example ${ex}`);
      const notes = [`with ${nouns}`, lv ? (lv === 7 ? 'HSK 7–9' : `HSK ${lv}`) : 'not on the HSK lists'];
      return { id: `zh-mw-${i + 1}`, term: p.text, def, rd: p.rd, py: p.py, note: notes.join(' · '), ex: e.text, exRd: e.rd, exPy: e.py, exT };
    });
    deckFiles['zh-measure'] = cards;
    decks.push({ key: 'zh-measure', name: 'Measure words (量词)', description: `${cards.length} measure words, most useful first: in Chinese a number or 这 / 那 needs one before the noun (三本书, 这张桌子). Each card says what it counts, the nouns it goes with and a phrase that uses it`, lang: 'zh', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true } });
    console.log('[chinese] measure words:', cards.length);
  }

  // ---- numbers (数字): how to say each, and the rules for building them (zh/numbers.js)
  {
    const NUM = require('./zh/numbers');
    // Pinyin written as words (二十五 èrshíwǔ): the same syllables as read, spaced differently.
    const bare = (x) => x.replace(/[\s'’]/g, '').toLowerCase();
    const used = new Set();
    const spaced = (p) => {
      const w = NUM.PY[p.text];
      if (!w) return p;
      if (bare(w) !== bare(p.py)) throw new Error(`numbers: pinyin for ${p.text} is “${w}”, but it reads “${p.py}”`);
      used.add(p.text);
      return { ...p, py: w };
    };
    const cards = NUM.map(([num, def, how, ex, exT], i) => {
      const p = spaced(readMarked(num));
      if (p.unknown) throw new Error(`number ${num}: no pinyin`);
      const e = spaced(readMarked(ex));
      if (e.unknown) throw new Error(`number ${num}: no pinyin for its example ${ex}`);
      return { id: `zh-num-${i + 1}`, term: p.text, def, rd: p.rd, py: p.py, note: how, ex: e.text, exRd: e.rd, exPy: e.py, exT };
    });
    if (new Set(cards.map((c) => c.term)).size !== cards.length) throw new Error('numbers: a number twice');
    for (const k of Object.keys(NUM.PY)) if (!used.has(k)) throw new Error(`numbers: pinyin given for ${k}, which isn’t in the deck`);
    deckFiles['zh-numbers'] = cards;
    decks.push({ key: 'zh-numbers', name: 'Numbers (数字)', description: `${cards.length} cards on Chinese numbers, simplest first: 0 to 10, then how bigger numbers are built (tens, hundreds, 零 for gaps, 万 and 亿), 二 or 两, decimals, fractions, per cent, dates, times, prices and estimates. Each card says how to say it, with its tones and the rule behind it, and has an example to hear`, lang: 'zh', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true } });
    console.log('[chinese] numbers:', cards.length);
  }

  // ---- radicals (部首): the parts characters are built from, most used first, with example characters
  {
    const RAD = require('./zh/radicals');
    const hanziByChar = new Map(deckFiles['zh-hanzi'].map((c) => [c.term, c]));
    const rows = RAD.map(([form, forms, rdN, def, name, nameRd, where]) => {
      const set = new Set([...forms]);
      const uses = chars.filter((c) => c !== form && !set.has(c) && mmah.get(c) && set.has(mmah.get(c).radical));
      // Examples: characters whose meaning comes from the radical (河 water, 说 speech) first.
      const sem = (c) => { const et = mmah.get(c).etymology; return et && et.type === 'pictophonetic' && et.semantic && set.has(et.semantic) ? 0 : 1; };
      uses.sort((x, y) => sem(x) - sem(y) || chars.indexOf(x) - chars.indexOf(y));
      return { form, rdN, def, name, nameRd, where, uses };
    });
    // A radical that hardly any common character has isn't worth a card.
    const few = rows.filter((r) => r.uses.length < 3).map((r) => r.form);
    if (few.length) console.log('[chinese] radicals left out (in fewer than 3 common characters):', few.join(' '));
    rows.splice(0, rows.length, ...rows.filter((r) => r.uses.length >= 3));
    rows.sort((a, b) => b.uses.length - a.uses.length);
    // A short gloss of a character: its first meaning, without notes in brackets.
    const gloss = (def) => {
      const first = def.split(';')[0];
      const plain = first.replace(/\([^)]*\)/g, '').split(',')[0].replace(/\s+/g, ' ').trim();
      return plain || first.replace(/[()]/g, '').trim();
    };
    const cards = rows.map(({ form, rdN, def, name, nameRd, where, uses }) => {
      if (!uses.length) throw new Error(`radical ${form}: no example characters`);
      // Four examples, ones that a few words can gloss first.
      const short = uses.filter((c) => gloss(hanziByChar.get(c).def).length <= 22);
      const ex = (short.length >= 3 ? short : uses).slice(0, 4);
      const nameMarks = nameRd.split(' ').map(mark);
      if (nameMarks.length !== [...name].length) throw new Error(`radical ${form}: the name ${name} and its reading don’t match`);
      const notes = [`called ${name} ${joinWord(nameMarks)}`];
      if (where) notes.push(where);
      notes.push(`in ${uses.length} of the ${chars.length.toLocaleString('en-US')} most used characters`);
      return {
        id: `zh-rad-${form.codePointAt(0).toString(16)}`, term: form, def, rd: mark(rdN), py: mark(rdN), say: name, note: notes.join(' · '),
        ex: ex.join(' '), exRd: ex.map((c) => hanziByChar.get(c).rd).join(' '), exPy: ex.map((c) => hanziByChar.get(c).rd).join(' '), exT: ex.map((c) => gloss(hanziByChar.get(c).def)).join(' · '),
      };
    });
    deckFiles['zh-radicals'] = cards;
    decks.push({ key: 'zh-radicals', name: 'Radicals (部首)', description: `The ${cards.length} radicals that come up most, the parts characters are built from: 氵 water in 河 and 海, 讠 speech in 说 and 话. Each card gives its meaning, its everyday name and characters that use it, most common first. Knowing them makes characters easier to remember and to look up`, lang: 'zh', write: true, learn: { questions: 'mixed', order: 'deck', round: 10, retry: true } });
    console.log('[chinese] radicals:', cards.length, cards.slice(0, 8).map((c) => c.term).join(''));
  }

  // ---- grammar patterns (语法), easiest first (zh/grammar.js)
  {
    const G = require('./zh/grammar');
    const lvName = (l) => (l === 7 ? 'HSK 7–9' : `HSK ${l}`);
    const cards = G.map(([band, pat, def, how, ex, exT], i) => {
      const p = readMarked(pat);
      const e = readMarked(ex);
      if (p.unknown || e.unknown) throw new Error(`grammar ${pat}: no pinyin for some characters`);
      // Its level: the hardest word in the pattern (A, V, … aside), at least the band it's taught in.
      const lv = Math.min(7, Math.max(band, textLevel(p.text)));
      const exLv = textLevel(e.text);
      if (exLv > lv + 1 && exLv < 8) console.warn(`[chinese] grammar ${pat}: its example is HSK ${exLv}`);
      return { id: `zh-gram-${i + 1}`, term: p.text, def, rd: p.rd, py: p.py, say: e.text, note: `${how} · ${lvName(lv)}`, ex: e.text, exRd: e.rd, exPy: e.py, exT, lv };
    });
    cards.sort((a, b) => a.lv - b.lv);
    for (const c of cards) delete c.lv;
    deckFiles['zh-grammar'] = cards;
    decks.push({ key: 'zh-grammar', name: 'Grammar patterns (语法)', description: `${cards.length} grammar patterns from the first steps (是, 不, 吗) to HSK 7–9, easiest first: the pattern, what it means, how it works and an example sentence to hear. A and B stand for nouns, V for a verb, Adj for an adjective`, lang: 'zh', learn: { questions: 'self', order: 'deck', round: 10, retry: true } });
    console.log('[chinese] grammar patterns:', cards.length);
  }

  // ---- dictation: hear a sentence and type what it says, at six levels. Other Tatoeba sentences than
  // the sentence decks where there are enough; none with a person's name (汤姆 is hard to spell by ear).
  const DICTATION = [['hsk2', 'HSK 1–2', 2, 4, 10], ['hsk3', 'HSK 3', 3, 5, 12], ['hsk4', 'HSK 4', 4, 6, 14], ['hsk5', 'HSK 5', 5, 7, 16], ['hsk6', 'HSK 6', 6, 8, 18], ['hsk7', 'HSK 7–9', 7, 8, 20]];
  {
    const named = (s) => conv.segment(s.zh).some((t) => { const es = t.py && !hskLevel.has(t.text) ? bySimp.get(t.text) || [] : []; return es.length && es.every((e) => e.proper); });
    const usedD = new Set();
    for (const [lvl, hsk, hi, minN, maxN] of DICTATION) {
      const ok = (s, fresh) => s.lvl <= hi && s.lvl >= (hi === 2 ? 1 : hi) && s.n >= minN && s.n <= maxN && !usedD.has(s.zh) && (!fresh || (!seen.has(s.zh) && !usedEx.has(s.zh))) && !named(s);
      let pool = usable.filter((s) => ok(s, true));
      if (pool.length < 200) pool = pool.concat(usable.filter((s) => ok(s, false) && !pool.includes(s)));
      pool.sort((a, b) => ((a.id * 2246822519) % 4294967296) - ((b.id * 2246822519) % 4294967296));
      const picked = [];
      const per = new Map();
      for (const s of pool) {
        if (picked.length >= 200) break;
        const top = hardest(s);
        if ((per.get(top) || 0) >= 2) continue;
        per.set(top, (per.get(top) || 0) + 1);
        usedD.add(s.zh);
        picked.push(s);
      }
      picked.sort((a, b) => a.lvl - b.lvl || a.n - b.n || a.max - b.max);
      deckFiles[`zh-dictation-${lvl}`] = picked.map((s) => {
        const p = pinyin(s.zh);
        return { id: `zhdict-${lvl}-${s.id}`, term: s.zh, def: s.en, rd: p.rd, py: p.py };
      });
      decks.push({ key: `zh-dictation-${lvl}`, name: 'Dictation', level: hsk, description: `Hear ${picked.length} sentences at ${hsk} read aloud and type what you hear, in characters or in pinyin (tones optional), shortest first. Play it again, or slowly, as often as you like`, lang: 'zh', learn: { questions: 'dictation', order: 'deck', round: 10, retry: true } });
      if (picked.length < 200) console.warn(`[chinese] dictation ${lvl}: only ${picked.length} sentences`);
    }
  }

  // ---- real speakers: recordings of native speakers to listen to and translate, by level. FLEURS
  // (Google, CC BY 4.0: Mandarin speakers reading sentences that were translated from English, with
  // the English) and Tatoeba recordings whose speakers let them be reused (CC BY-NC 4.0).
  {
    const AUDIO = path.join(CACHE, 'audio-ogg');
    fs.mkdirSync(AUDIO, { recursive: true });
    const clips = [];
    const tsv = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => l.split('\t'));
    for (const split of ['dev', 'test', 'train']) {
      const en = new Map(tsv(path.join(CACHE, 'fleurs', `en_${split}.tsv`)).map((c) => [c[0], c[2]]));
      const enAll = (id) => en.get(id) || ['dev', 'test', 'train'].map((s) => s !== split && tsv(path.join(CACHE, 'fleurs', `en_${s}.tsv`)).find((c) => c[0] === id)).find(Boolean)?.[2];
      const bySent = new Map();
      for (const [id, file, raw, , , samples, gender] of tsv(path.join(CACHE, 'fleurs', `cmn_${split}.tsv`))) {
        const l = bySent.get(id) || [];
        l.push({ file, raw: clean(raw), secs: +samples / 16000, gender });
        bySent.set(id, l);
      }
      for (const [id, recs] of bySent) {
        const zh = recs[0].raw;
        if (/[A-Za-z]/.test(zh) || [...zh].some((c) => trad.has(c)) || UNKIND.some((u) => zh.includes(u))) continue;
        const english = en.get(id) || enAll(id);
        if (!english) continue;
        const n = hanOf(zh).length;
        // Long sentences are too much to take in by ear (and to read out of the converter).
        if (n < 6 || n > 40) continue;
        // The recording at the most even pace (not the fastest or the slowest reader).
        recs.sort((a, b) => Math.abs(n / a.secs - 4.5) - Math.abs(n / b.secs - 4.5));
        const r = recs[0];
        clips.push({ id: `zhrec-fl-${id}`, zh: /[。！？]$/.test(zh) ? zh : zh + '。', en: clean(english), src: path.join(CACHE, 'fleurs', split, split, r.file) });
      }
    }
    const tat = new Map(sents.map((s) => [String(s.id), s]));
    for (const [sid, aid, user, lic] of tsv(path.join(CACHE, 'cmn_sentences_with_audio.tsv'))) {
      if (!/^CC BY/.test(lic || '')) continue;
      const s = tat.get(sid);
      const f = path.join(CACHE, 'tatoeba-audio', `${aid}.mp3`);
      if (!s || !s.en || !fs.existsSync(f) || UNKIND.some((u) => s.zh.includes(u))) continue;
      clips.push({ id: `zhrec-tt-${aid}`, zh: s.zh, en: s.en, src: f, tatoeba: true });
    }
    for (const c of clips) c.lvl = textLevel(c.zh);
    const BANDS = [['hsk1-4', 'HSK 1–4', 1, 4, 200], ['hsk5-6', 'HSK 5–6', 5, 6, 150], ['hsk7', 'HSK 7–9', 7, 7, 150]];
    const outDir = path.join(OUT, 'chinese-audio');
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const { execFileSync } = require('child_process');
    let bytes = 0;
    for (const [key, hsk, lo, hi, max] of BANDS) {
      // Tatoeba's short everyday sentences first, then FLEURS, easiest first; the same mix each build.
      const pool = clips.filter((c) => c.lvl >= lo && c.lvl <= hi);
      pool.sort((a, b) => (b.tatoeba ? 1 : 0) - (a.tatoeba ? 1 : 0) || ((parseInt(a.id.replace(/\D/g, ''), 10) * 2654435761) % 4294967296) - ((parseInt(b.id.replace(/\D/g, ''), 10) * 2654435761) % 4294967296));
      const picked = pool.slice(0, max).sort((a, b) => a.lvl - b.lvl || hanOf(a.zh).length - hanOf(b.zh).length);
      const cards = picked.map((c) => {
        const name = `${c.id.replace(/^zhrec-/, '')}.ogg`;
        const cached = path.join(AUDIO, name);
        if (!fs.existsSync(cached)) {
          // Mono, 22 kHz, quiet ends trimmed, even loudness, Ogg Vorbis (what Cadence plays).
          execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', c.src, '-af', 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.15,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.25,areverse,loudnorm=I=-18:TP=-2:LRA=11', '-ac', '1', '-ar', '22050', '-c:a', 'libvorbis', '-q:a', '1', cached]);
        }
        fs.copyFileSync(cached, path.join(outDir, name));
        bytes += fs.statSync(cached).size;
        const p = pinyin(c.zh);
        return { id: c.id, term: c.zh, def: c.en, rd: p.rd, py: p.py, audio: `chinese-audio/${name}` };
      });
      deckFiles[`zh-speakers-${key}`] = cards;
      decks.push({ key: `zh-speakers-${key}`, name: 'Real speakers', level: hsk, description: `${cards.length} recordings of native Mandarin speakers at ${hsk}: listen (again as often as you like), write what you understood in English, then see the Chinese, its pinyin and a translation, and say whether you got it`, lang: 'zh', learn: { questions: 'translate', order: 'deck', round: 10, retry: true } });
      console.log(`[chinese] real speakers ${hsk}: ${cards.length} (of ${pool.length}; ${picked.filter((c) => c.tatoeba).length} from Tatoeba)`);
    }
    console.log('[chinese] recordings:', (bytes / 1048576).toFixed(1), 'MB');
  }

  const PATH = ['zh-sounds', 'zh-hanzi', 'zh-words-hsk1', 'zh-words-hsk2', 'zh-sentences-hsk2', 'zh-excerpts-hsk2'];
  for (const l of [3, 4, 5, 6, 7]) PATH.push(`zh-words-hsk${l}`, `zh-sentences-hsk${l}`, `zh-excerpts-hsk${l}`);
  PATH.push('zh-topics', 'zh-idioms', 'zh-tones', 'zh-measure', 'zh-radicals', 'zh-grammar');
  for (const [l] of DICTATION) PATH.push(`zh-dictation-${l}`);
  PATH.push('zh-speakers-hsk1-4', 'zh-speakers-hsk5-6', 'zh-speakers-hsk7', 'zh-numbers');
  for (const k of PATH) if (!deckFiles[k] && !process.env.ZH_DRAFT) throw new Error(`no deck ${k}`);
  PATH.splice(0, PATH.length, ...PATH.filter((k) => deckFiles[k]));
  // One colour per level: its words, sentences and reading.
  const LEVEL_COLOR = { 1: 4, 2: 4, 3: 1, 4: 6, 5: 2, 6: 3, 7: 8 };
  const colorOf = (k) => (k === 'zh-sounds' || k === 'zh-tones' ? 0 : k === 'zh-hanzi' || k === 'zh-radicals' ? 7 : k === 'zh-topics' || k === 'zh-measure' ? 5 : k === 'zh-idioms' || k === 'zh-grammar' ? 3 : k === 'zh-speakers-hsk1-4' ? 4 : k === 'zh-speakers-hsk5-6' ? 2 : k === 'zh-numbers' ? 1 : LEVEL_COLOR[Number(k.slice(-1))]);
  const index = PATH.map((key, i) => {
    const d = decks.find((x) => x.key === key);
    const { name, level, ...rest } = d;
    return { ...rest, title: `Chinese ${i + 1} · ${name}${level ? ` (${level})` : ''}`, color: colorOf(key), count: deckFiles[key].length };
  });
  for (const [k, cards] of Object.entries(deckFiles)) {
    const ids = new Set(cards.map((c) => c.id));
    if (ids.size !== cards.length) throw new Error(`${k}: card ids repeat`);
  }

  // ---- strokes for every character the writing decks use, on a 109-unit box like KanjiVG's
  const need = new Set();
  for (const d of index) if (d.write) for (const c of deckFiles[d.key]) for (const ch of c.term) if (isHan(ch)) need.add(ch);
  const strokes = {};
  const S = 109 / 1024;
  const pt = ([x, y]) => [x * S, (900 - y) * S];
  const f1 = (v) => (Math.round(v * 10) / 10).toString();
  for (const ch of need) {
    const med = strokesAll.get(ch);
    if (!med) continue;
    // Each stroke's centre line, smoothed into curves (Catmull-Rom).
    strokes[ch] = med.map((m) => {
      const p = m.map(pt);
      if (p.length < 3) return `M${p.map((q) => q.map(f1).join(',')).join(' L')}`;
      let d = `M${f1(p[0][0])},${f1(p[0][1])}`;
      for (let i = 0; i < p.length - 1; i++) {
        const p0 = p[i - 1] || p[i];
        const p1 = p[i];
        const p2 = p[i + 1];
        const p3 = p[i + 2] || p2;
        const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
        const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
        d += ` C${f1(c1[0])},${f1(c1[1])} ${f1(c2[0])},${f1(c2[1])} ${f1(p2[0])},${f1(p2[1])}`;
      }
      return d;
    });
  }
  const noStrokes = [...need].filter((c) => !strokes[c]);

  // ---- write it all
  const dir = path.join(OUT, 'chinese');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const key of PATH) fs.writeFileSync(path.join(dir, key + '.json'), JSON.stringify({ cards: deckFiles[key] }));
  const guide = fs.existsSync(path.join(__dirname, 'zh', 'guide.js')) ? require('./zh/guide')(readMarked) : null;
  const lib = { id: 'chinese', version: 6, resync: 6, folder: { id: 'lib-chinese', title: 'Mandarin Chinese', color: 3 }, credit: CREDIT, voice: 'zh', autoVoice: true, guide, decks: index };
  fs.writeFileSync(path.join(OUT, 'chinese.json'), JSON.stringify(lib));
  fs.writeFileSync(path.join(OUT, 'pinyin.json'), JSON.stringify(dict));
  // The literal English under each word (the 英 switch), for every word the converter knows.
  fs.writeFileSync(path.join(OUT, 'gloss-zh.json'), JSON.stringify(require('./zh/glossdict')(dict, usual, cedict.weak)));
  fs.writeFileSync(path.join(OUT, 'strokes-zh.json'), JSON.stringify(strokes));
  for (const d of index) console.log('[chinese]', d.title.padEnd(52), d.count);
  const size = (f) => (fs.statSync(f).size / 1048576).toFixed(2) + ' MB';
  const dsize = fs.readdirSync(dir).reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0);
  console.log('[chinese] words with an example', withEx, '· usable sentences', usable.length, '· decks', (dsize / 1048576).toFixed(1), 'MB · pinyin.json', size(path.join(OUT, 'pinyin.json')), `(${Object.keys(dict).length} words)`,
    '· strokes-zh.json', size(path.join(OUT, 'strokes-zh.json')), `(${Object.keys(strokes).length} characters${noStrokes.length ? `; none for ${noStrokes.length}: ${noStrokes.slice(0, 20).join('')}` : ''})`, '·', ((Date.now() - t0) / 1000).toFixed(0), 's');
}

build();
