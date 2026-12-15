// Spanish dictionary for the Spanish folder, from Wiktionary (English edition, via kaikki.org,
// CC BY-SA 4.0): one pass over kaikki-spanish.jsonl.gz, keeping only what the decks use.
//   lemmas  word → [{ pos, g (gender), gl (meanings), pl (plural), ex ([Spanish, English]), vf (verb forms) }]
//   forms   inflected form → the lemmas it belongs to (está → estar, casas → casa)
// The result is cached in build/.cache/es/dict.json (rebuilt only when it's missing).
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const readline = require('readline');

const CACHE = path.join(__dirname, '..', '.cache', 'es');
const SRC = path.join(CACHE, 'kaikki-spanish.jsonl.gz');
const OUT = path.join(CACHE, 'dict.json');

// Parts of speech that make a word worth learning on its own.
const POS = new Set(['noun', 'verb', 'adj', 'adv', 'pron', 'prep', 'conj', 'det', 'article', 'num', 'intj', 'contraction', 'particle']);
// Senses to leave out of a card's meaning (or to use only if nothing else is left).
const RARE = new Set(['obsolete', 'archaic', 'rare', 'dated', 'historical', 'nonstandard', 'misspelling', 'proscribed', 'uncommon', 'Internet', 'vulgar', 'derogatory', 'offensive', 'slur', 'euphemistic', 'pejorative']);
// Forms that don't count when linking an inflection to its word.
const SKIP_FORM = /alternative|obsolete|archaic|misspelling|nonstandard|abbreviation|eye-dialect|pronunciation-spelling/;

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/** A sense's meaning, short: "to talk; to speak; to communicate using words" → "to talk; to speak". */
function gloss(s) {
  let g = clean((s.glosses || []).slice(-1)[0]);
  if (!g) return '';
  g = g.replace(/\s*\((?:[^()]|\([^()]*\))*\)\s*/g, ' ').replace(/\s+([,;.])/g, '$1').trim();
  g = g.replace(/[.:]$/, '');
  return g;
}

function verbForms(o) {
  const pick = (want, not = []) => {
    const f = (o.forms || []).find((x) => want.every((t) => (x.tags || []).includes(t)) && !not.some((t) => (x.tags || []).includes(t)) && !SKIP_FORM.test((x.tags || []).join(' ')));
    return f ? clean(f.form) : '';
  };
  return {
    yo: pick(['first-person', 'singular', 'present', 'indicative']),
    pret: pick(['first-person', 'singular', 'preterite', 'indicative']),
    part: pick(['participle', 'past', 'masculine', 'singular']) || pick(['participle', 'past']),
  };
}

function gender(o) {
  const head = clean(((o.head_templates || [])[0] || {}).expansion);
  const h = head.replace(/\([^)]*\)/g, '');
  if (/\bm or f\b|\bm and f\b|\bmf\b|by sense/.test(h)) return 'mf';
  if (/ f\b/.test(h) && / m\b/.test(h)) return 'mf';
  if (/ m\b/.test(h)) return 'm';
  if (/ f\b/.test(h)) return 'f';
  const tags = new Set((o.senses || []).flatMap((s) => s.tags || []));
  if (tags.has('masculine') && tags.has('feminine')) return 'mf';
  if (tags.has('masculine')) return 'm';
  if (tags.has('feminine')) return 'f';
  return '';
}

async function build() {
  const lemmas = Object.create(null);
  const forms = Object.create(null);
  const names = new Set();
  const addForm = (form, lemma) => {
    form = clean(form).toLowerCase();
    if (!form || form === lemma) return;
    const l = forms[form] || (forms[form] = []);
    if (!l.includes(lemma)) l.push(lemma);
  };
  const rl = readline.createInterface({ input: fs.createReadStream(SRC).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  let n = 0;
  for await (const line of rl) {
    n++;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.pos === 'name' && o.word) names.add(clean(o.word).toLowerCase());
    if (!POS.has(o.pos) || !o.word) continue;
    const word = clean(o.word);
    // Inflections: link them to their word.
    for (const s of o.senses || []) {
      if (!s.form_of) continue;
      const tags = (s.tags || []).join(' ');
      if (SKIP_FORM.test(tags)) continue;
      for (const f of s.form_of) if (f.word) addForm(word, clean(f.word).toLowerCase());
    }
    const real = (o.senses || []).filter((s) => !s.form_of && !(s.tags || []).includes('form-of') && gloss(s) && !/\bname of the\b.*\bletter\b|^letter\b/i.test(gloss(s)));
    if (!real.length) continue;
    // A rare tag next to both genders is about using the word with one of them ("la fin" is archaic),
    // not about the word.
    const isRare = (s) => { const t = s.tags || []; return t.some((x) => RARE.has(x)) && !(t.includes('feminine') && t.includes('masculine')); };
    const common = real.filter((s) => !isRare(s));
    const use = (common.length ? common : real);
    const gl = [];
    for (const s of use) {
      for (const part of gloss(s).split(/;\s*/)) {
        const p = part.trim();
        if (p && !gl.includes(p) && gl.join('; ').length + p.length < 70) gl.push(p);
      }
      if (gl.length >= 3) break;
    }
    if (!gl.length) continue;
    const e = { pos: o.pos, gl: gl.slice(0, 3), rare: !common.length };
    if (o.pos === 'noun') {
      e.g = gender(o);
      const pl = (o.forms || []).find((f) => (f.tags || []).includes('plural') && !SKIP_FORM.test((f.tags || []).join(' ')));
      if (pl) e.pl = clean(pl.form);
    }
    if (o.pos === 'verb') e.vf = verbForms(o);
    // The feminine of an adjective or a noun for people (rojo → roja, niño → niña).
    if (o.pos === 'adj' || o.pos === 'noun') {
      const f = (o.forms || []).find((x) => (x.tags || []).includes('feminine') && !(x.tags || []).includes('plural') && !SKIP_FORM.test((x.tags || []).join(' ')) && !/\s/.test(clean(x.form)));
      if (f && clean(f.form) !== word) e.fem = clean(f.form);
    }
    // A short example with its English, from Wiktionary's own examples (not quotations).
    for (const s of use) {
      const x = (s.examples || []).find((x) => x.type === 'example' && (x.english || x.translation) && clean(x.text).length <= 90 && !/[[\]]/.test(x.text));
      if (x) { e.ex = [clean(x.text), clean(x.english || x.translation)]; break; }
    }
    // Its regular forms point back to it too (plurals, feminine and verb forms).
    for (const f of o.forms || []) {
      const tags = (f.tags || []).join(' ');
      if (SKIP_FORM.test(tags) || /table-tags|inflection-template|romanization/.test(tags) || /\s/.test(clean(f.form))) continue;
      addForm(f.form, word.toLowerCase());
    }
    (lemmas[word.toLowerCase()] || (lemmas[word.toLowerCase()] = [])).push(e);
  }
  fs.writeFileSync(OUT, JSON.stringify({ lemmas, forms, names: [...names] }));
  console.log('[es dict]', n, 'entries read ·', Object.keys(lemmas).length, 'words ·', Object.keys(forms).length, 'forms ·', (fs.statSync(OUT).size / 1048576).toFixed(1), 'MB');
}

function load() {
  if (!fs.existsSync(OUT)) throw new Error('run node build/es/dict.js first');
  const d = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  // Plain lookups that never reach Object's own properties ("constructor" is a Spanish word too).
  const own = (o) => Object.assign(Object.create(null), o);
  return { lemmas: own(d.lemmas), forms: own(d.forms), names: new Set(d.names || []) };
}

if (require.main === module) build().catch((e) => { console.error(e); process.exit(1); });
module.exports = { load };
