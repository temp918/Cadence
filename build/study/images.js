// Pictures for the readings, from Wikimedia Commons: each is fetched once into build/.cache/study-img
// (with its licence and author), only if its licence lets Cadence ship it, and copied into the library.
'use strict';
const fs = require('fs');
const path = require('path');

const CACHE = path.join(__dirname, '..', '.cache', 'study-img');
const UA = 'CadenceStudyBuilder/1.0 (offline study app)';
const FREE = /^(CC0|Public domain|PD|CC BY(-SA)? [1-4]\.0|CC BY(-SA)? 2\.5)/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (h) => String(h || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

async function get(url, json) {
  for (let i = 0; i < 9; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (r.ok) return json ? await r.json() : Buffer.from(await r.arrayBuffer());
      if (r.status !== 429 && r.status < 500) throw new Error(`${r.status} ${url}`);
    } catch (e) {
      if (i === 8) throw e;
    }
    await sleep(5000 * (i + 1)); // Wikimedia rate-limits (429): back off longer each time
  }
  throw new Error(`gave up on ${url}`);
}

// entries: [{ file: 'heart.jpg', title: 'File:2001 Heart Position in ThoraxN.jpg', width: 1200 }]
// Returns { file: { credit, license, title } } and copies each picture to `out`.
async function fetchImages(entries, out) {
  fs.mkdirSync(CACHE, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  const info = {};
  for (const e of entries) {
    const metaFile = path.join(CACHE, e.file + '.json');
    const imgFile = path.join(CACHE, e.file);
    let meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : null;
    // Fetched again only for another picture or a clearly different size (within 10% is close enough).
    if (!meta || meta.title !== e.title || Math.abs(meta.width - (e.width || 1200)) > 0.1 * (e.width || 1200)) {
      const q = new URLSearchParams({ action: 'query', format: 'json', prop: 'imageinfo', iiprop: 'url|size|extmetadata|mime', iiurlwidth: String(e.width || 1200), titles: e.title });
      const j = await get('https://commons.wikimedia.org/w/api.php?' + q, true);
      const page = Object.values(j.query.pages)[0];
      const ii = page.imageinfo?.[0];
      if (!ii) throw new Error(`no such picture on Commons: ${e.title}`);
      const m = ii.extmetadata || {};
      const license = strip(m.LicenseShortName?.value);
      if (!FREE.test(license)) throw new Error(`${e.title}: licence “${license}” isn’t one Cadence can ship`);
      // A drawing (SVG) comes as Commons’ PNG rendering; a photo is shrunk only if it’s bigger than asked.
      const url = ii.thumburl && (ii.mime === 'image/svg+xml' || ii.thumbwidth < ii.width) ? ii.thumburl : ii.url;
      fs.writeFileSync(imgFile, await get(url, false));
      meta = { title: e.title, width: e.width || 1200, license, artist: strip(m.Artist?.value) || 'unknown', page: `https://commons.wikimedia.org/wiki/${encodeURIComponent(e.title.replace(/ /g, '_'))}` };
      fs.writeFileSync(metaFile, JSON.stringify(meta, null, 1));
      await sleep(2500);
    }
    fs.copyFileSync(imgFile, path.join(out, e.file));
    const by = e.by || meta.artist;
    info[e.file] = { ...meta, credit: `${by}, ${meta.license}, via Wikimedia Commons` };
  }
  return info;
}

module.exports = { fetchImages };
