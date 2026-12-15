#!/usr/bin/env node
// Builds the ready-made Spanish folder in Study: ui/renderer/library/spanish.json (the folder, its
// decks, its guide) and spanish/<deck>.json (each deck's cards, read when the deck is opened).
// One path for a beginner, numbered:
//   Words      the 1,000 most used Spanish words, then the next 2,500, then the next 5,000 (each
//              word once), ranked by how often all its forms are used; each with an example
//   Sentences  Tatoeba sentences at five levels (A1–C1), by the rarest word in them
//   Reading    short original texts written for Cadence at A1–C1, with English
// Sources: wordfreq (CC BY-SA 4.0), Wiktionary via kaikki.org (CC BY-SA 4.0), Tatoeba (CC BY 2.0 FR).
// Run node build/es/dict.js once first (it reads the 100 MB Wiktionary extract into a cache).
'use strict';
const fs = require('fs');
const path = require('path');
const { rank, usable, CRUDE, PLURAL_ONLY } = require('./es/rank');
const DEFS = require('./es/defs');

const CACHE = path.join(__dirname, '.cache', 'es');
const OUT = process.env.LIB_OUT || path.join(__dirname, '..', 'ui', 'renderer', 'library');
const CREDIT = 'Word ranks from wordfreq by Robyn Speer (CC BY-SA 4.0); meanings, genders and verb forms from Wiktionary via kaikki.org (CC BY-SA 4.0); example sentences from Tatoeba (CC BY 2.0 FR); reading texts and guide written for Cadence.';

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// Feminine nouns that start with a stressed a take "el" in the singular (el agua, las aguas).
// Words the dictionary lists first as one part of speech but that are mostly used as another.
const PREFER_POS = Object.assign(Object.create(null), { partido: 'noun', derecho: 'noun', hecho: 'noun', dicho: 'noun', estado: 'noun', resultado: 'noun', sentido: 'noun', contenido: 'noun', mercado: 'noun', cuidado: 'noun', pasado: 'noun', significado: 'noun', vestido: 'noun', helado: 'noun', puesto: 'noun', resto: 'noun' });
const DETS = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'del', 'al', 'este', 'ese', 'aquel', 'esta', 'esa', 'su', 'sus', 'mi', 'mis', 'tu', 'tus', 'nuestro', 'nuestra', 'cada', 'otro', 'otra', 'ningún', 'algún', 'buen', 'mal', 'gran', 'primer', 'último', 'mismo', 'nuevo']);
// Meanings put more plainly than the dictionary's first senses.
const GLOSS = Object.assign(Object.create(null), { hecho: ['fact', 'event', 'act, deed'], estado: ['state', 'condition', 'status'], pasado: ['past'] });
const USUAL_GENDER = Object.assign(Object.create(null), { fin: 'm', arte: 'm', color: 'm', mar: 'm', calor: 'm', radio: 'f', web: 'f', app: 'f', final: 'm', tema: 'm', sartén: 'f', maratón: 'm', interrogante: 'm', margen: 'm', orden: 'm', frente: 'm', cometa: 'm', capital: 'f', cólera: 'f' });
const EL_FEM = new Set(['agua', 'alma', 'arma', 'área', 'aula', 'ala', 'águila', 'hambre', 'hacha', 'habla', 'hada', 'ancla', 'asma', 'arpa', 'alba', 'ama', 'ave', 'aguja', 'álgebra', 'ánima', 'ansia', 'acta', 'asa', 'haba', 'hampa', 'aria', 'alza', 'ánfora']);
const MONTHS = new Set(['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'setiembre', 'octubre', 'noviembre', 'diciembre']);
// Examples avoid sentences with these (Tatoeba has a few that are crude or unkind about people).
const UNKIND = new Set(['negros', 'negras', 'gorda', 'gordas', 'gordos', 'gordo', 'feo', 'fea', 'feas', 'feos', 'estúpido', 'estúpida', 'idiota', 'idiotas', 'imbécil', 'violar', 'violación', 'violó', 'suicidio', 'suicidarse', 'sexo', 'sexual', 'desnudo', 'desnuda', 'nazi', 'nazis', 'droga', 'drogas', 'matar', 'mató', 'asesinar', 'asesinó', 'cadáver', 'mierda']);
const POS_NAME = { noun: 'noun', verb: 'verb', adj: 'adjective', adv: 'adverb', pron: 'pronoun', prep: 'preposition', conj: 'conjunction', det: 'determiner', article: 'article', num: 'number', intj: 'interjection', contraction: 'contraction', particle: 'particle' };

/** Whether a verb's yo forms are the regular ones (hablar → hablo, hablé). */
function verbNote(lemma, vf) {
  const base = lemma.replace(/se$/, '');
  const m = base.match(/^(.*)(ar|er|ir|ír)$/);
  if (!m || !vf || !vf.yo) return 'verb';
  const [, stem, end] = m;
  // Compare without a reflexive pronoun (quejarse → yo me quejo); show the forms with it.
  vf = { yo: vf.yo.replace(/^me /, ''), pret: vf.pret && vf.pret.replace(/^me /, ''), shown: vf };
  const reg = { yo: stem + 'o', pret: stem + (end === 'ar' ? 'é' : 'í') };
  const forms = [`yo ${vf.shown.yo}`, vf.shown.pret ? `yo ${vf.shown.pret} (past)` : ''].filter(Boolean).join(', ');
  const regular = vf.yo === reg.yo && (!vf.pret || vf.pret === reg.pret);
  if (regular) return `verb, regular -${end}`;
  // Spelling-only changes keep the sound regular: marcar → marqué, llegar → llegué, empezar → empecé,
  // coger → cojo, seguir → sigo is not one (stem change), distinguir → distingo, vencer → venzo.
  const spell = { yo: reg.yo, pret: reg.pret };
  if (end === 'ar') spell.pret = (/gu$/.test(stem) ? stem.replace(/gu$/, 'gü') : stem.replace(/c$/, 'qu').replace(/g$/, 'gu').replace(/z$/, 'c')) + 'é';
  if (/[gc]$/.test(stem) && end !== 'ar') spell.yo = stem.replace(/g$/, 'j').replace(/([^aeiouáéíóú])c$/, '$1z') + 'o';
  if (/gu$/.test(stem) && end !== 'ar') spell.yo = stem.replace(/gu$/, 'g') + 'o';
  const yoOk = vf.yo === reg.yo || vf.yo === spell.yo;
  const pretOk = !vf.pret || vf.pret === reg.pret || vf.pret === spell.pret;
  if (yoOk && pretOk && stem !== '' ) {
    const changed = [vf.yo !== reg.yo ? `yo ${vf.shown.yo}` : '', vf.pret && vf.pret !== reg.pret ? `yo ${vf.shown.pret} (past)` : ''].filter(Boolean).join(', ');
    return `verb, regular -${end}, spelling: ${changed}`;
  }
  // Stem-changing: the last stem vowel becomes ie, ue or i when stressed (empezar → empiezo).
  if (pretOk || (end !== 'ar' && vf.pret === reg.pret)) {
    for (const [from, to] of [['e', 'ie'], ['o', 'ue'], ['u', 'ue'], ['e', 'i']]) {
      const i = stem.lastIndexOf(from);
      if (i < 0 || /[aeiouáéíóú]/.test(stem.slice(i + 1).replace(/([gq])u$/, '$1'))) continue;
      const st = stem.slice(0, i) + to + stem.slice(i + 1);
      const yoStem = (/[gc]$/.test(st) && end !== 'ar') ? st.replace(/g$/, 'j').replace(/([^aeiouáéíóú])c$/, '$1z') : st.replace(/gu$/, end === 'ar' ? 'gu' : 'g');
      if (vf.yo === st + 'o' || vf.yo === yoStem + 'o') return `verb, stem-changing ${from} → ${to}: ${forms}`;
    }
  }
  return `verb, irregular: ${forms}`;
}

/** The card for a word. */
function wordCard(lemma, entries, dict) {
  const use = usable(entries);
  const e = use.find((x) => x.pos === PREFER_POS[lemma]) || use[0];
  if (Object.hasOwn(DEFS, lemma) || !e) {
    if (!Object.hasOwn(DEFS, lemma)) throw new Error(`no meaning for ${lemma}`);
    const [def, note] = DEFS[lemma];
    const c = { id: `es-${lemma}`, term: lemma, def, note };
    return { card: c, wiki: use.find((x) => x.ex)?.ex };
  }
  // "apocopic form of ninguno" → ninguno's meaning, said plainly.
  const plain = (gl) => gl.map((g) => {
    const m = g.match(/^apocopic form of (\S+)$/);
    const base = m && (dict.lemmas[m[1]] || []).find((x) => !x.rare);
    return base ? `${base.gl[0]} (short form of ${m[1]}, before a noun)` : g;
  });
  // Drop slang senses named after proper nouns ("Club Atlético River Plate fan") when others remain.
  const named = (g) => /\b[A-ZÁÉÍÓÚ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚ][a-záéíóúñ]+)+/.test(g);
  if (e.gl.some((g) => !named(g))) e.gl = e.gl.filter((g) => !named(g));
  e.gl = plain(e.gl);
  if (GLOSS[lemma] && e.pos === 'noun') e.gl = GLOSS[lemma];
  let term = lemma;
  const notes = [];
  if (e.pos === 'noun') {
    // Nouns the dictionary marks as either gender but that are nearly always one in everyday use
    // (la mar and la calor are poetic or regional; el radio is a radius).
    const g = Object.hasOwn(USUAL_GENDER, lemma) ? USUAL_GENDER[lemma] : e.g;
    if (MONTHS.has(lemma)) term = lemma;
    else if (PLURAL_ONLY.has(lemma)) term = (g === 'f' ? 'las ' : 'los ') + lemma;
    else if (e.pl && PLURAL_ONLY.has(e.pl)) term = (g === 'f' ? 'las ' : 'los ') + e.pl; // las vacaciones
    else if (g === 'f') term = (EL_FEM.has(lemma) ? 'el ' : 'la ') + lemma;
    else if (g === 'm') term = 'el ' + lemma;
    else if (g === 'mf') term = 'el/la ' + lemma;
    const bits = [g === 'f' ? (EL_FEM.has(lemma) ? 'noun, feminine (el in the singular)' : 'noun, feminine') : g === 'm' ? 'noun, masculine' : g === 'mf' ? 'noun, masculine or feminine' : 'noun'];
    if (e.fem && g === 'm') bits.push(`la ${e.fem} (f.)`);
    if (PLURAL_ONLY.has(lemma) || (e.pl && PLURAL_ONLY.has(e.pl))) bits.push('used in the plural');
    else if (e.pl && e.pl !== lemma + 's' && e.pl !== lemma + 'es') bits.push(`plural ${e.pl}`);
    notes.push(bits.join(' · '));
  } else if (e.pos === 'verb') {
    notes.push(verbNote(lemma, e.vf));
  } else if (e.pos === 'adj') {
    notes.push(e.fem ? `adjective · ${e.fem} (f.)` : 'adjective');
  } else {
    notes.push(POS_NAME[e.pos] || e.pos);
  }
  // A second, different use of the same word (ser: to be · also a noun, being).
  const CONTENT_POS = ['noun', 'verb', 'adj', 'adv'];
  const other = use.find((x) => x.pos !== e.pos && CONTENT_POS.includes(x.pos) && CONTENT_POS.includes(e.pos) && x.gl[0].length <= 30 && !e.gl.includes(x.gl[0]));
  if (other) notes.push(`also ${POS_NAME[other.pos] || other.pos}: ${other.gl.slice(0, 2).join('; ')}`);
  // Each meaning once ("to see, to spot; to see, to look at" → "to see; to spot; to look at").
  const parts = [];
  for (const g of e.gl) for (const p of g.split(/,\s*(?![^()]*\))|;\s*/)) if (p.trim() && !parts.includes(p.trim())) parts.push(p.trim());
  const c = { id: `es-${lemma}`, term, def: parts.slice(0, 4).join('; '), note: notes.join(' · ') };
  return { card: c, wiki: use.find((x) => x.ex)?.ex };
}

// ---------------------------------------------------------------- Tatoeba

function readTsv(file, fn) {
  const text = fs.readFileSync(path.join(CACHE, file), 'utf8');
  let i = 0;
  while (i < text.length) {
    let j = text.indexOf('\n', i);
    if (j < 0) j = text.length;
    fn(text.slice(i, j).replace(/\r$/, '').split('\t'));
    i = j + 1;
  }
}

/** Spanish sentences that have an English translation: [{ id, es, en }]. */
function tatoeba() {
  const spa = new Map();
  readTsv('spa_sentences.tsv', ([id, lang, text]) => { if (lang === 'spa' && text) spa.set(id, clean(text)); });
  const link = new Map();
  readTsv('spa-eng_links.tsv', ([a, b]) => { if (spa.has(a) && !link.has(a)) link.set(a, b); });
  const want = new Set(link.values());
  const eng = new Map();
  readTsv('eng_sentences.tsv', ([id, , text]) => { if (want.has(id)) eng.set(id, clean(text)); });
  const out = [];
  for (const [id, es] of spa) {
    const en = eng.get(link.get(id));
    if (en) out.push({ id: +id, es, en });
  }
  return out;
}

const TOKEN = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g;

function build() {
  const t0 = Date.now();
  const dict = require('./es/dict').load();
  const { order, lemmaOf } = rank(dict);
  const rankOf = new Map(order.map((w, i) => [w, i + 1]));

  // Every sentence: how hard it is (the rank of its rarest word) and which words it uses.
  const sents = [];
  for (const s of tatoeba()) {
    const words = s.es.match(TOKEN) || [];
    if (words.length < 3 || words.length > 16 || !/[.!?]$/.test(s.es)) continue;
    if (words.some((w) => UNKIND.has(w.toLowerCase()) || CRUDE.includes(w.toLowerCase()))) continue;
    let max = 0;
    const lemmas = new Set();
    const shown = new Set();
    const asNoun = new Set();
    let ok = true;
    for (const [k, w] of words.entries()) {
      const lw = w.toLowerCase();
      const l = lemmaOf(lw);
      const r = l && rankOf.get(l);
      if (!r) {
        // A name (capitalised, not first) is fine; any other unknown word rules the sentence out.
        if (k > 0 && /^[A-ZÁÉÍÓÚÑ]/.test(w)) continue;
        ok = false;
        break;
      }
      lemmas.add(l);
      if ((lw === l || PLURAL_ONLY.has(lw)) && (k === 0 || w === lw)) shown.add(l);
      if (k > 0 && DETS.has(words[k - 1].toLowerCase())) asNoun.add(l);
      if (r > max) max = r;
    }
    if (ok) sents.push({ ...s, max, lemmas, shown, asNoun, n: words.length });
  }
  // The easiest good sentence for each word: few rare words, a comfortable length.
  const best = new Map();
  for (const s of sents) {
    if (s.n < 4 || s.n > 12) continue;
    const base = s.max + Math.abs(s.n - 7) * 40;
    for (const l of s.lemmas) {
      // Better a sentence with the word as the card shows it (casa, not casas; but any verb form).
      const isVerb = (dict.lemmas[l] || []).some((e) => e.pos === 'verb' && !e.rare) && /(ar|er|ir|ír)$/.test(l);
      // Nouns, adjectives and the rest must appear as the card shows them.
      if (!isVerb && !s.shown.has(l)) continue;
      // A participle kept as a noun (el estado, el hecho) needs a sentence that uses it as one.
      if (PREFER_POS[l] === 'noun' && !s.asNoun.has(l)) continue;
      const cost = base;
      const b = best.get(l);
      if (!b || cost < b.cost || (cost === b.cost && s.id < b.s.id)) best.set(l, { s, cost });
    }
  }

  // ---- words: 1–1,000, then the next 2,500, then the next 5,000
  const TIERS = [['es-words-1', 0, 1000, 'First 1,000 words', 'The 1,000 most used Spanish words, most used first'],
    ['es-words-2', 1000, 3500, 'Next 2,500 words', 'Words 1,001 to 3,500 by how often they’re used'],
    ['es-words-3', 3500, 8500, 'Next 5,000 words', 'Words 3,501 to 8,500 by how often they’re used']];
  const deckFiles = {};
  const decks = [];
  let withEx = 0;
  const usedEx = new Set();
  for (const [key, from, to, name, about] of TIERS) {
    const cards = [];
    for (const lemma of order.slice(from, to)) {
      const { card, wiki } = wordCard(lemma, dict.lemmas[lemma], dict);
      const b = best.get(lemma);
      if (b && b.s.max <= Math.max(to, 1500)) {
        card.ex = b.s.es;
        card.exT = b.s.en;
      } else if (wiki) {
        card.ex = wiki[0];
        card.exT = wiki[1];
      }
      if (card.ex) { withEx++; usedEx.add(card.ex); }
      cards.push(card);
    }
    deckFiles[key] = cards;
    decks.push({ key, name, description: `${about}, each with an example sentence`, lang: 'es', learn: { questions: 'mixed', order: 'deck', round: 10, retry: true } });
  }

  // ---- sentences by level (the rank of the rarest word): 400 each, easiest levels first
  const LEVELS = [['a1', 'Beginner', 600, 4, 8], ['a2', 'Elementary', 1500, 5, 10], ['b1', 'Intermediate', 3500, 6, 12], ['b2', 'Upper-intermediate', 6000, 8, 14], ['c1', 'Advanced', 9000, 10, 16]];
  const seen = new Set();
  let lo = 0;
  for (const [lvl, word, hi, minN, maxN] of LEVELS) {
    // Mostly sentences that need this level's words, a mix of lengths, no repeats of the word decks' examples.
    const pool = sents.filter((s) => s.max > lo * 0.6 && s.max <= hi && s.n >= minN && s.n <= maxN && !seen.has(s.es.toLowerCase()) && !usedEx.has(s.es));
    pool.sort((a, b) => ((a.id * 2654435761) % 4294967296) - ((b.id * 2654435761) % 4294967296));
    const cards = [];
    const words = new Map();
    for (const s of pool) {
      if (cards.length >= 400) break;
      // Spread over many words: no more than 3 sentences built around the same rarest word.
      const top = [...s.lemmas].sort((a, b) => rankOf.get(b) - rankOf.get(a))[0];
      if ((words.get(top) || 0) >= 3) continue;
      words.set(top, (words.get(top) || 0) + 1);
      seen.add(s.es.toLowerCase());
      cards.push({ s, card: { id: `essent-${lvl}-${s.id}`, term: s.es, def: s.en } });
    }
    cards.sort((a, b) => a.s.max - b.s.max || a.s.n - b.s.n);
    deckFiles[`es-sentences-${lvl}`] = cards.map((x) => x.card);
    decks.push({ key: `es-sentences-${lvl}`, name: `${word} sentences`, level: lvl, description: `${cards.length} ${word.toLowerCase()} sentences to read aloud and translate, easier ones first`, lang: 'es', learn: { questions: 'self', order: 'deck', round: 10, retry: true } });
    lo = hi;
  }

  // ---- reading: texts written for Cadence
  const EXN = { a1: 'Beginner', a2: 'Elementary', b1: 'Intermediate', b2: 'Upper-intermediate', c1: 'Advanced' };
  for (const [lvl, word] of Object.entries(EXN)) {
    const file = path.join(__dirname, 'spanish-excerpts', lvl + '.js');
    if (!fs.existsSync(file)) { if (process.env.ES_DRAFT) continue; throw new Error(`missing ${file}`); }
    const list = require(file);
    const cards = list.map(([es, en], j) => ({ id: `esex-${lvl}-${j + 1}`, term: clean(es), def: clean(en) }));
    const dup = cards.length - new Set(cards.map((c) => c.term)).size;
    if (dup) throw new Error(`${lvl}: ${dup} duplicate texts`);
    if (cards.length < 100 && !process.env.ES_DRAFT) throw new Error(`${lvl}: only ${cards.length} texts`);
    deckFiles[`es-excerpts-${lvl}`] = cards;
    decks.push({ key: `es-excerpts-${lvl}`, name: `${word} reading`, level: lvl, description: `${cards.length} short ${word.toLowerCase()} texts to read, hear and translate`, lang: 'es', learn: { questions: 'self', order: 'deck', round: 5, retry: true } });
  }

  // ---- one numbered path
  const PATH = ['es-words-1', 'es-sentences-a1', 'es-excerpts-a1', 'es-words-2', 'es-sentences-a2', 'es-excerpts-a2', 'es-words-3', 'es-sentences-b1', 'es-excerpts-b1', 'es-sentences-b2', 'es-excerpts-b2', 'es-sentences-c1', 'es-excerpts-c1'].filter((k) => deckFiles[k]);
  const COLORS = [4, 0, 7, 5, 1, 7, 6, 2, 7, 3, 7, 8, 7];
  const index = PATH.map((key, i) => {
    const d = decks.find((x) => x.key === key);
    const { name, level, ...rest } = d;
    return { ...rest, title: `Spanish ${i + 1} · ${name}${level ? ` (${level.toUpperCase()})` : ''}`, color: COLORS[i], count: deckFiles[key].length };
  });

  const dir = path.join(OUT, 'spanish');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const key of PATH) fs.writeFileSync(path.join(dir, key + '.json'), JSON.stringify({ cards: deckFiles[key] }));
  const guide = fs.existsSync(path.join(__dirname, 'es', 'guide.js')) ? require('./es/guide') : null;
  const lib = { id: 'spanish', version: 1, folder: { id: 'lib-spanish', title: 'Spanish', color: 1 }, credit: CREDIT, voice: 'es', autoVoice: true, guide, decks: index };
  fs.writeFileSync(path.join(OUT, 'spanish.json'), JSON.stringify(lib));
  for (const d of index) console.log('[spanish]', d.title.padEnd(44), d.count);
  const words = TIERS.reduce((a, [k]) => a + deckFiles[k].length, 0);
  const size = fs.readdirSync(dir).reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0);
  console.log('[spanish] words', words, '· with an example', withEx, '· sentences usable', sents.length, '· decks', (size / 1048576).toFixed(1), 'MB ·', ((Date.now() - t0) / 1000).toFixed(0), 's');
}

build();
