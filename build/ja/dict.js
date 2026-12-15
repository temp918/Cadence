// JMdict (EDRDG, CC BY-SA 4.0), from scriptin/jmdict-simplified's "examples" edition: every entry with
// its spellings, readings, senses and the Tatoeba example sentences linked to them.
const fs = require('fs');

const kataToHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const isKana = (s) => /^[ぁ-ゟ゠-ヿー]+$/.test(s);
const hasKanji = (s) => /[㐀-鿿豈-﫿々]/.test(s);

function loadDict(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const byForm = new Map(); // surface (kanji spelling or kana) → [entry]
  const add = (k, e) => { if (!byForm.has(k)) byForm.set(k, []); byForm.get(k).push(e); };
  for (const e of raw.words) {
    e.pos = [...new Set(e.sense.flatMap((s) => s.partOfSpeech))];
    e.uk = e.sense.length > 0 && e.sense[0].misc.includes('uk');
    e.common = e.kanji.some((k) => k.common) || e.kana.some((k) => k.common);
    e.nEx = e.sense.reduce((n, s) => n + (s.examples ? s.examples.length : 0), 0);
    for (const k of e.kanji) add(k.text, e);
    for (const k of e.kana) add(k.text, e);
    const kata = e.kana.find((k) => /[ァ-ヶ]/.test(k.text));
    if (kata) add(kataToHira(kata.text), e);
  }
  return { byForm, tags: raw.tags, version: raw.version, date: raw.dictDate };
}

// MeCab splits inflected words (the tokenizer behind wordfreq): 食べ|まし|た, 言っ|て. These pieces
// map back to their dictionary words.
const FRAG = {
  'まし': 'ます', 'ませ': 'ます', 'でし': 'です', 'だっ': 'だ', 'だろ': 'だ', 'なかっ': 'ない', 'なく': 'ない', 'なけれ': 'ない',
  'たかっ': 'たい', 'たく': 'たい', 'し': 'する', 'さ': 'する', 'せ': 'する', 'き': '来る', 'こ': '来る', 'でき': 'できる', 'いっ': '行く', '行っ': '行く',
  'あっ': 'ある', 'あり': 'ある', 'いれ': '入れる', 'なっ': 'なる', 'なり': 'なる', 'なら': 'なる', 'やっ': 'やる', 'くれ': 'くれる', 'もらっ': 'もらう',
  'じゃ': 'じゃ', 'てる': 'てる', 'ちゃ': 'ちゃ', 'られ': 'られる', 'れ': 'れる', 'よう': 'よう', 'ござい': 'ござる',
};
const GODAN = {
  i: { 'き': 'く', 'ぎ': 'ぐ', 'し': 'す', 'ち': 'つ', 'に': 'ぬ', 'び': 'ぶ', 'み': 'む', 'り': 'る', 'い': 'う' },
  a: { 'か': 'く', 'が': 'ぐ', 'さ': 'す', 'た': 'つ', 'な': 'ぬ', 'ば': 'ぶ', 'ま': 'む', 'ら': 'る', 'わ': 'う' },
  e: { 'け': 'く', 'げ': 'ぐ', 'せ': 'す', 'て': 'つ', 'ね': 'ぬ', 'べ': 'ぶ', 'め': 'む', 'れ': 'る', 'え': 'う' },
  o: { 'こ': 'く', 'ご': 'ぐ', 'そ': 'す', 'と': 'つ', 'の': 'ぬ', 'ぼ': 'ぶ', 'も': 'む', 'ろ': 'る', 'お': 'う' },
};
const ONBIN = { 'っ': ['う', 'つ', 'る'], 'ん': ['む', 'ぶ', 'ぬ'], 'い': ['く', 'ぐ'] };

/** Dictionary words a token could be the start of, most likely first: [{ form, entries, how }]. */
function candidates(tok, dict) {
  const out = [];
  const push = (form, posOk, how) => {
    const es = (dict.byForm.get(form) || []).filter((e) => !posOk || e.pos.some(posOk));
    if (es.length) out.push({ form, entries: es, how });
  };
  if (FRAG[tok]) push(FRAG[tok], null, 'frag');
  const last = tok.slice(-1);
  const stem = tok.slice(0, -1);
  const isV1 = (p) => p === 'v1' || p === 'v1-s' || p === 'vk';
  const isV5 = (p) => p.startsWith('v5');
  const isAdj = (p) => p === 'adj-i' || p === 'adj-ix';
  // A one-kanji token is almost always a verb stem when that verb exists (見 → 見る, 出 → 出る).
  if (tok.length === 1 && hasKanji(tok)) push(tok + 'る', isV1, 'v1');
  push(tok, null, 'exact');
  if (stem) {
    for (const row of ['i', 'a', 'e', 'o']) if (GODAN[row][last]) push(stem + GODAN[row][last], isV5, 'v5' + row);
    if (ONBIN[last]) for (const u of ONBIN[last]) push(stem + u, isV5, 'v5te');
  }
  push(tok + 'る', isV1, 'v1');
  if (tok.endsWith('かっ')) push(tok.slice(0, -2) + 'い', isAdj, 'adj');
  if (tok.endsWith('けれ')) push(tok.slice(0, -2) + 'い', isAdj, 'adj');
  if (last === 'く' && stem) push(stem + 'い', isAdj, 'adj');
  if (hasKanji(tok) && !isKana(last)) push(tok + 'い', isAdj, 'adj');
  return out;
}

/** The best entry among several for one spelling: common ones, then the ones written that way. */
function pickEntry(form, entries) {
  const kanaForm = isKana(form);
  const score = (e) => {
    let s = 0;
    const k = e.kanji.find((x) => x.text === form);
    const r = e.kana.find((x) => x.text === form || kataToHira(x.text) === form);
    if ((k && k.common) || (r && r.common)) s += 8;
    if (kanaForm && (e.uk || e.kanji.length === 0)) s += 5;
    if (kanaForm && e.kanji.length && !e.uk) s -= 3;
    if (e.common) s += 2;
    s += Math.min(4, e.nEx / 3);
    return s;
  };
  return entries.slice().sort((a, b) => score(b) - score(a) || Number(a.id) - Number(b.id))[0];
}

module.exports = { loadDict, candidates, pickEntry, kataToHira, isKana, hasKanji };
