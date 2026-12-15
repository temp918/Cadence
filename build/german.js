#!/usr/bin/env node
// Builds the ready-made German folder in Study: ui/renderer/library/german.json (the folder, its
// decks and their sizes) and german/<deck>.json (each deck's cards, read when the deck is opened).
//   Words      the 1,000 / 2,500 / 5,000 most common German words (cumulative), each with an example
//   Sentences  the example sentences, grouped by CEFR level (A1–B2), to translate
//   Excerpts   short original texts written for Cadence at A1–C1, with English translations
// Word list: "Mein Wortschatz" german_vocab.csv (https://github.com/Jana-DADS/mein-wortschatz),
// CC BY-SA 4.0, built from Wiktionary (via kaikki.org), Tatoeba (CC BY 2.0 FR), FrequencyWords and
// the Leipzig Corpora Collection. Saved in build/.cache/german_vocab.csv.
'use strict';
const fs = require('fs');
const path = require('path');

const CACHE = path.join(__dirname, '.cache');
const OUT = path.join(__dirname, '..', 'ui', 'renderer', 'library');
const CREDIT = 'Words and example sentences from “Mein Wortschatz” by Jana-DADS (CC BY-SA 4.0), built from Wiktionary, Tatoeba (CC BY 2.0 FR), FrequencyWords and the Leipzig Corpora Collection.';

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0]) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
/** English meanings separated with "; " so typing any one of them counts. */
const meanings = (en) => clean(en).split(/\s*[;,]\s*(?![^()]*\))/).filter(Boolean).join('; ');

function wordCard(r, prefix) {
  const info = clean(r.info);
  const dash = info.indexOf('—');
  const kind = (dash >= 0 ? info.slice(0, dash) : info).trim();
  const detail = dash >= 0 ? info.slice(dash + 1).trim() : '';
  let term = clean(r.de);
  let note = '';
  if (/^n\./.test(kind) && detail) {
    // "n. — das Jahr, pl. Jahre": show the noun with its article, keep the plural as a note.
    const [first, ...rest] = detail.split(/,\s*/);
    if (/^(der|die|das)\s/.test(first)) term = first;
    // (The list sometimes adds a made-up feminine form, like "f. die Männin"; leave those out.)
    note = rest.join(', ').split(/;\s*/).filter((x) => !/^f\.\s/.test(x)).join('; ');
  } else if (detail) {
    note = detail;
  } else if (kind && !/^(adj|adv)\.$/.test(kind)) {
    note = kind;
  }
  const c = { id: `${prefix}-${r.id}`, term, def: meanings(r.en) };
  if (note) c.note = note;
  if (clean(r.de_sentence)) {
    c.ex = clean(r.de_sentence);
    c.exT = clean(r.en_sentence);
  }
  return c;
}

function build() {
  const rows = parseCsv(fs.readFileSync(path.join(CACHE, 'german_vocab.csv'), 'utf8').replace(/^﻿/, ''));
  const head = rows[0].map((h) => h.replace(/^﻿/, '').trim());
  const all = rows.slice(1).map((v) => Object.fromEntries(head.map((h, i) => [h, v[i] || ''])));
  all.forEach((r) => { r.id = +r.id; r.order = +r.order; });
  all.sort((a, b) => a.order - b.order);
  // Extra senses (ids above 5000) sit right after their word in `order`; they share its rank.
  let rank = 0;
  for (const r of all) {
    if (r.id <= 5000) rank = r.id;
    r.rank = rank;
  }
  const decks = [];
  const words = (n, color) => {
    const list = all.filter((r) => r.rank <= n);
    decks.push({
      key: `de-words-${n}`, title: `German · Top ${n.toLocaleString('en-US')} words`,
      description: `The ${n.toLocaleString('en-US')} most common German words, most common first, each with an example sentence`,
      color, lang: 'de', learn: { questions: 'mixed', order: 'deck', round: 10, retry: true },
      cards: list.map((r) => wordCard(r, `de${n}`)),
    });
  };
  words(1000, 4);
  words(2500, 5);
  words(5000, 6);

  // Sentences to translate, by the level of the word they illustrate.
  const seen = new Set();
  const LEVELS = { A1: 'beginner', A2: 'elementary', B1: 'intermediate', B2: 'upper intermediate' };
  Object.entries(LEVELS).forEach(([lvl, word], i) => {
    const cards = [];
    for (const r of all.filter((x) => x.level === lvl)) {
      const de = clean(r.de_sentence);
      if (!de || seen.has(de)) continue;
      seen.add(de);
      cards.push({ id: `desent-${lvl.toLowerCase()}-${r.id}`, term: de, def: clean(r.en_sentence) });
    }
    decks.push({
      key: `de-sentences-${lvl.toLowerCase()}`, title: `German sentences · ${lvl}`,
      description: `${cards.length.toLocaleString('en-US')} ${word} sentences to translate into English`,
      color: [0, 1, 2, 3][i], lang: 'de', learn: { questions: 'self', order: 'random', round: 10, retry: true }, cards,
    });
  });

  // Excerpts written for Cadence.
  const EX = { A1: 'Beginner', A2: 'Elementary', B1: 'Intermediate', B2: 'Upper intermediate', C1: 'Advanced' };
  Object.entries(EX).forEach(([lvl, word], i) => {
    const file = path.join(__dirname, 'german-excerpts', lvl.toLowerCase() + '.js');
    const list = require(file);
    const cards = list.map(([de, en], j) => ({ id: `deex-${lvl.toLowerCase()}-${j + 1}`, term: clean(de), def: clean(en) }));
    const dup = cards.length - new Set(cards.map((c) => c.term)).size;
    if (dup) throw new Error(`${lvl}: ${dup} duplicate excerpts`);
    if (cards.length < 100) throw new Error(`${lvl}: only ${cards.length} excerpts`);
    decks.push({
      key: `de-excerpts-${lvl.toLowerCase()}`, title: `German excerpts · ${lvl}`,
      description: `${cards.length} short ${word.toLowerCase()} texts to read, hear and translate`,
      color: [7, 0, 1, 2, 3][i], lang: 'de', learn: { questions: 'self', order: 'deck', round: 5, retry: true }, cards,
    });
  });

  const out = process.env.LIB_OUT || OUT;
  const dir = path.join(out, 'german');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const d of decks) fs.writeFileSync(path.join(dir, d.key + '.json'), JSON.stringify({ cards: d.cards }));
  const index = decks.map(({ cards, ...d }) => ({ ...d, count: cards.length }));
  const lib = { id: 'german', version: 2, folder: { id: 'lib-german', title: 'German', color: 5 }, credit: CREDIT, voice: 'de', decks: index };
  fs.writeFileSync(path.join(out, 'german.json'), JSON.stringify(lib));
  for (const d of decks) console.log('[german]', d.title.padEnd(32), d.cards.length);
  const size = fs.readdirSync(dir).reduce((a, f) => a + fs.statSync(path.join(dir, f)).size, 0);
  console.log('[german] german.json + german/', (size / 1024).toFixed(0), 'KB');
}

build();
