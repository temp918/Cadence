// Writes a study library (folder + readings + decks) into ui/renderer/library, after checking it all:
// sound HTML, pictures present, outside links alive (YouTube titles printed for a look-over), cards
// with no term or answer twice in a deck.
'use strict';
const fs = require('fs');
const path = require('path');
const { checkGuide, cards, checkDefs } = require('./html');
const { fetchImages } = require('./images');
const { checkLinks } = require('./links');

const OUT = process.env.LIB_OUT || path.join(__dirname, '..', '..', 'ui', 'renderer', 'library');

// lib: { id, version, folder, credit, images: [...], guides: [g or (credits) => g], decks: [{ key, title, description, prefix, rows, learn? }] }
async function writeLibrary(lib, { offline = false } = {}) {
  const dir = path.join(OUT, lib.id);
  const imgDir = path.join(dir, 'img');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(imgDir, { recursive: true });
  const pics = await fetchImages(lib.images || [], imgDir);
  // Diagrams drawn for Cadence as files (rare; most are inline).
  for (const [file, svg] of Object.entries(lib.svgFiles || {})) fs.writeFileSync(path.join(imgDir, file), svg);
  // A guide may be a function of the pictures' credits, and may return several guides.
  const guides = lib.guides.flatMap((g) => (typeof g === 'function' ? g(pics) : g));
  const used = new Set();
  const keys = new Set();
  for (const g of guides) {
    if (keys.has(g.key)) throw new Error(`guide key ${g.key} twice`);
    keys.add(g.key);
    for (const f of checkGuide(g, lib.id, imgDir)) used.add(f);
  }
  for (const f of Object.keys(pics)) if (!used.has(f) && !(lib.cardPics || []).includes(f)) throw new Error(`picture ${f} isn’t used`);
  const urls = guides.flatMap((g) => [...(g.links || []).map((l) => l.url), ...g.sections.flatMap((s) => [...s.html.matchAll(/href="(https:[^"]+)"/g)].map((m) => m[1]))]);
  if (!offline) {
    const videos = await checkLinks(urls, { allowBlocked: lib.allowBlocked || [] });
    if (process.env.SHOW_VIDEOS) for (const [u, v] of Object.entries(videos)) console.log(`  ${v.channel} · ${v.title}  ${u}`);
  }
  const index = [];
  const allIds = new Set();
  for (const d of lib.decks) {
    const list = cards(d.prefix, d.rows);
    if (!d.allowSameAnswer) checkDefs(d.key, list);
    for (const c of list) {
      if (allIds.has(c.id)) throw new Error(`card id ${c.id} in two decks`);
      allIds.add(c.id);
    }
    fs.writeFileSync(path.join(dir, d.key + '.json'), JSON.stringify({ cards: list }));
    index.push({ key: d.key, title: d.title, description: d.description, learn: d.learn || { questions: 'choice', order: 'deck', round: 10, retry: true }, color: d.color ?? lib.folder.color, count: list.length });
  }
  const out = { id: lib.id, version: lib.version, folder: lib.folder, credit: lib.credit, guides, decks: index };
  fs.writeFileSync(path.join(OUT, lib.id + '.json'), JSON.stringify(out));
  const words = guides.reduce((n, g) => n + g.sections.reduce((m, s) => m + s.html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length, 0), 0);
  console.log(`${lib.id}: ${guides.length} readings (${words.toLocaleString('en')} words, ${used.size} pictures), ${index.length} decks, ${allIds.size} cards`);
  return out;
}

module.exports = { writeLibrary };
