// CC-CEDICT (CC BY-SA 4.0, mdbg.net) for the Chinese build: every simplified word's readings and
// meanings, and which reading is the usual one. That comes from Tatoeba's pinyin transcriptions
// (how each word is actually read in thousands of sentences); a word they never use falls back to
// its plainest dictionary entry.
'use strict';
const fs = require('fs');
const path = require('path');
const { mark, isHan } = require('./pinyin');

const CACHE = path.join(__dirname, '..', '.cache', 'zh');
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/** "個|个[ge4]" or "个[ge4]" in a meaning → "个 (gè)". */
const refs = (s) => s.replace(/(?:[^\s[\]|,;/]+\|)?([^\s[\]|,;/]+)\[([A-Za-z0-9: ]+)\]/g, (_, w, py) => `${w} (${py.trim().split(/\s+/).map(mark).join(' ')})`);

/** One entry's meanings, cleaned: measure words apart, cross-references readable. */
function parseDefs(raw) {
  const defs = [];
  const cl = [];
  for (let d of raw) {
    d = clean(d);
    if (!d) continue;
    // Measure words: on their own, in brackets or at the end of a meaning
    // ("CL:個|个[ge4]", "person; people (CL:個|个[ge4],位[wei4])", "year; CL:個|个[ge4]").
    const addCl = (list) => {
      for (const m of list.split(',')) {
        const x = m.match(/(?:[^|[]+\|)?([^|[]+)\[([A-Za-z0-9: ]+)\]/);
        if (x) cl.push(`${x[1].trim()} ${x[2].split(' ').map(mark).join(' ')}`);
      }
    };
    d = d.replace(/\s*\(CL:([^)]*)\)/g, (_, list) => { addCl(list); return ''; }).trim();
    const at = d.search(/(?:^|;\s*)CL:/);
    if (at >= 0) {
      addCl(d.slice(at).replace(/^;\s*/, '').slice(3));
      d = d.slice(0, at).trim();
    }
    if (!d) continue;
    if (/^Taiwan pr\./.test(d)) continue;
    defs.push(refs(d));
  }
  return { defs, cl };
}

const BAD = /^(old variant of|variant of|archaic variant|Japanese variant|erroneous variant|see [^ ]+$|see also|used in |\(archaic\)|\(old\))/i;

let cached = null;
/** { bySimp: Map(simp → [{ trad, py, defs, cl, proper }]), trad: Set of traditional-only characters }. */
function load() {
  if (cached) return cached;
  const bySimp = new Map();
  const simpChars = new Set();
  const tradChars = new Set();
  for (const line of fs.readFileSync(path.join(CACHE, 'cedict.txt'), 'utf8').split('\n')) {
    if (!line || line[0] === '#') continue;
    const m = line.match(/^(\S+) (\S+) \[([^\]]+)\] \/(.*)\/\s*$/);
    if (!m) continue;
    const [, trad, simp, py, rest] = m;
    for (const c of simp) simpChars.add(c);
    for (const c of trad) tradChars.add(c);
    const { defs, cl } = parseDefs(rest.split('/'));
    const syl = py.trim().split(/\s+/);
    const e = { trad, simp, py: syl, defs, cl, proper: /^[A-Z]/.test(syl[0]) };
    if (!bySimp.has(simp)) bySimp.set(simp, []);
    bySimp.get(simp).push(e);
  }
  const trad = new Set([...tradChars].filter((c) => !simpChars.has(c) && isHan(c)));
  cached = { bySimp, trad };
  return cached;
}

/** Whether an entry is only a pointer elsewhere, a surname or a rare variant. */
function weak(e) {
  const real = e.defs.filter((d) => !BAD.test(d) && !/^surname [A-Z]/.test(d) && !/^\(?(?:abbr|name(?: of|\))|Cantonese|dialect|Taiwan)/i.test(d));
  return real.length === 0;
}

// A syllable's key without its tone, and 不/一 put back to their usual tones (Tatoeba sometimes
// writes the spoken change, bu2 before a fourth tone).
const key = (s) => s.toLowerCase().replace(/u:|v/g, 'ü').replace(/[1-5]$/, '');
function citation(chars, syl) {
  return syl.map((s, i) => {
    const l = s.toLowerCase();
    if (chars[i] === '不' && /^bu[1-5]$/.test(l)) return 'bu4';
    if (chars[i] === '一' && /^yi[1-5]$/.test(l)) return 'yi1';
    return l.replace(/u:|v/g, 'ü');
  });
}

/** Tatoeba: Mandarin sentences in simplified characters with English, and their pinyin. */
function tatoeba() {
  const { trad } = load();
  const readTsv = (file, fn) => {
    const text = fs.readFileSync(path.join(CACHE, file), 'utf8');
    let i = 0;
    while (i < text.length) {
      let j = text.indexOf('\n', i);
      if (j < 0) j = text.length;
      fn(text.slice(i, j).replace(/\r$/, '').split('\t'));
      i = j + 1;
    }
  };
  const cmn = new Map();
  readTsv('cmn_sentences.tsv', ([id, lang, text]) => {
    if (lang !== 'cmn' || !text) return;
    const t = clean(text);
    if ([...t].some((c) => trad.has(c))) return; // traditional characters
    cmn.set(id, t);
  });
  const py = new Map();
  readTsv('cmn_transcriptions.tsv', ([id, , script, , text]) => { if (script === 'Latn' && cmn.has(id) && text) py.set(id, text.trim()); });
  const link = new Map();
  readTsv('cmn-eng_links.tsv', ([a, b]) => { if (cmn.has(a) && !link.has(a)) link.set(a, b); });
  const want = new Set(link.values());
  const eng = new Map();
  readTsv(path.join('..', 'es', 'eng_sentences.tsv'), ([id, , text]) => { if (want.has(id)) eng.set(id, clean(text)); });
  const out = [];
  for (const [id, zh] of cmn) {
    const han = [...zh].filter(isHan);
    let syl = null;
    const p = py.get(id);
    if (p) {
      const s = p.match(/[A-Za-zÜü:]+[1-5]/g) || [];
      if (s.length === han.length) syl = citation(han, s);
    }
    out.push({ id: +id, zh, en: eng.get(link.get(id)) || '', syl });
  }
  return out;
}

/** For every simplified word: its entries and the usual one. `sents` from tatoeba() (with `syl`). */
function readings(sents) {
  const { bySimp } = load();
  const tally = new Map();
  const segmentRaw = (text) => {
    const chars = [...text];
    const out = [];
    let i = 0;
    while (i < chars.length) {
      if (!isHan(chars[i])) { i++; continue; }
      let n = Math.min(6, chars.length - i);
      for (; n > 1; n--) if (chars.slice(i, i + n).every(isHan) && bySimp.has(chars.slice(i, i + n).join(''))) break;
      out.push(chars.slice(i, i + n).join(''));
      i += n;
    }
    return out;
  };
  for (const s of sents) {
    if (!s.syl) continue;
    let k = 0;
    for (const w of segmentRaw(s.zh)) {
      const n = [...w].length;
      const said = s.syl.slice(k, k + n);
      k += n;
      const es = bySimp.get(w);
      if (!es || said.length !== n) continue;
      // The entry this reading is: same tones best, else same sounds.
      let best = null;
      let bestScore = -1;
      for (const e of es) {
        if (e.py.length !== n) continue;
        let score = 0;
        let same = true;
        for (let j = 0; j < n; j++) {
          if (key(e.py[j]) !== key(said[j])) { same = false; break; }
          const et = (e.py[j].match(/[1-5]$/) || ['5'])[0];
          if (said[j].endsWith(et)) score++;
        }
        if (same && score > bestScore) { best = e; bestScore = score; }
      }
      if (!best) continue;
      const t = tally.get(w) || new Map();
      const pk = best.py.join(' ').toLowerCase();
      t.set(pk, (t.get(pk) || 0) + 1);
      tally.set(w, t);
    }
  }
  /** The usual entry of `w` and how sure that is. */
  function usual(w) {
    const es = bySimp.get(w);
    if (!es) return null;
    const t = tally.get(w);
    const groups = new Map(); // one reading can have several entries (的 de: particle; 的 dí: really)
    for (const e of es) {
      const pk = e.py.join(' ').toLowerCase();
      if (!groups.has(pk)) groups.set(pk, []);
      groups.get(pk).push(e);
    }
    const score = (pk) => {
      const g = groups.get(pk);
      const n = t ? t.get(pk) || 0 : 0;
      const strong = g.some((e) => !weak(e)) ? 1 : 0;
      const common = g.some((e) => !e.proper) ? 1 : 0;
      const defs = g.reduce((a, e) => a + e.defs.length, 0);
      return n * 1000 + strong * 100 + common * 50 + Math.min(defs, 20);
    };
    // Within one reading: real meanings before pointers, common words before names, fuller first.
    const old = (e) => e.defs.filter((d) => /\((?:old|archaic|literary|classical|obsolete)\)/.test(d)).length;
    const rankE = (e) => (weak(e) ? 0 : 100) + (e.proper ? 0 : 50) + Math.min(e.defs.length, 20) - 15 * old(e) + (e.trad === e.simp ? 2 : 0);
    for (const g of groups.values()) g.sort((a, b) => rankE(b) - rankE(a));
    const pks = [...groups.keys()].sort((a, b) => score(b) - score(a));
    const top = pks[0];
    return { py: groups.get(top)[0].py, entries: groups.get(top), others: pks.slice(1).map((pk) => groups.get(pk)), seen: t ? t.get(top) || 0 : 0, total: t ? [...t.values()].reduce((a, b) => a + b, 0) : 0 };
  }
  return { usual, tally };
}

module.exports = { load, tatoeba, readings, weak, parseDefs, BAD };
