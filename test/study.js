// End-to-end tests for Study's folders, the ready-made German, Japanese, Spanish and Chinese decks, speech, the writing pad
// and the geography games.
// Every launch uses a throwaway data folder (real data is never touched) and opens on the second monitor
// without focus. Speech uses test/fake-piper.js in place of Piper; nothing makes a sound in tests.
const { launch, removeDir, sleep, ROOT } = require('./harness');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const FAKE = path.join(__dirname, 'fake-piper.js');
const ENGINE = JSON.stringify([process.execPath, FAKE]);
// The real Piper download (zip, voice, voice config) saved earlier, served from a local web server for the install test.
const PIPER_FILES = process.env.PIPER_FILES || '';

let passed = 0;
function ok(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  passed++;
  console.log(`  ✓ ${msg}`);
}
const T = (win, name, ...args) => win.evaluate(([n, a]) => window.__cadenceTest[n](...a), [name, args]);
const data = (win) => T(win, 'data');
// Change the data with a function run in the page (as source text: functions can't be passed as values).
const commit = (win, fn) => win.evaluate(`window.__cadenceTest.commit(${fn.toString()})`);
const go = (win, hash) => win.evaluate((h) => { location.hash = h; }, hash);
// Back out of decks and folders to the Study list.
async function toList(win) {
  for (let i = 0; i < 6; i++) {
    if (await win.$('.fc-page [data-new-folder]')) return;
    const b = await win.$('.fc-set-page [data-back], .fc-folder-page [data-back], .geo-page [data-geo-back]');
    if (b) await b.click();
    else await win.keyboard.press('Escape');
    await sleep(150);
  }
}
const shot = (win, name) => win.screenshot({ path: path.join(SHOTS, `${name}.png`) });
async function waitFor(fn, what, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}
const fakeLog = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

// ------------------------------------------------------------------ 1. library, folders, speech
async function libraryAndFolders() {
  console.log('Ready-made German decks, folders and speech');
  const log = path.join(os.tmpdir(), `cadence-e2e-piper-${process.pid}.log`);
  fs.rmSync(log, { force: true });
  const app = await launch({ env: { CADENCE_TEST_LIBRARY: '1', CADENCE_TTS_ENGINE: ENGINE, FAKE_PIPER_LOG: log } });
  const { win } = app;
  try {
    await waitFor(async () => (await data(win)).libraryAdded?.german, 'the German decks to be added');
    let d = await data(win);
    const german = d.decks.filter((x) => x.folder === 'lib-german');
    ok(d.folders.some((f) => f.id === 'lib-german' && f.title === 'German'), 'the German folder is added once, on first start');
    ok(german.length === 12, `12 German decks are in it (${german.length})`);
    const top = (n) => german.find((x) => x.id === `lib-de-words-${n}`);
    ok(top(1000).cards.length >= 1000 && top(2500).cards.length >= 2500 && top(5000).cards.length >= 5000, 'top 1,000 / 2,500 / 5,000 word decks have at least that many cards');
    ok(['a1', 'a2', 'b1', 'b2', 'c1'].every((l) => german.find((x) => x.id === `lib-de-excerpts-${l}`)?.cards.length >= 100), 'every excerpt deck (A1 to C1) has at least 100 excerpts');
    ok(['a1', 'a2', 'b1', 'b2'].every((l) => german.find((x) => x.id === `lib-de-sentences-${l}`)?.cards.length >= 100), 'sentence decks A1 to B2 are there');
    ok(german.every((x) => x.lang === 'de'), 'all German decks read their terms aloud');
    // The cards' text stays in the app's library files; the data keeps only a marker and progress.
    const lib1000 = JSON.parse(fs.readFileSync(path.join(ROOT, 'ui', 'renderer', 'library', 'german', 'de-words-1000.json'), 'utf8')).cards;
    ok(lib1000.some((c) => /^(der|die|das) /.test(c.term)) && lib1000.some((c) => c.ex), 'nouns carry their article and cards have example sentences');
    await T(win, 'saveNow');
    const saved = fs.readFileSync(path.join(app.userData, 'cadence-data.json'), 'utf8');
    ok(top(1000).cards.every((c) => c.l === 1) && !saved.includes('"ex":'), `library cards are saved by reference, without their text (${(saved.length / 1048576).toFixed(1)} MB saved)`);

    // Second start: not added again.
    // (Once every ready-made folder has been added: they come in one after another.)
    await waitFor(async () => { const a = (await data(win)).libraryAdded || {}; return a.german && a.japanese && a.spanish && a.chinese && a.aplus && a.exercise; }, 'every folder to be added');
    await T(win, 'saveNow');
    const count = (dd) => ['german', 'japanese', 'spanish', 'chinese', 'aplus', 'exercise'].map((l) => dd.decks.filter((x) => x.library === l).length).join(' ');
    const before = count(await data(win));
    await win.reload();
    await win.waitForSelector('body.ready');
    await sleep(1500);
    const after = count(await data(win));
    ok(after === before && before === '12 16 13 37 12 4',`the decks are not added a second time (${after})`);

    await go(win, 'cards');
    await win.waitForSelector('.fc-page .geo-tile');
    ok(await win.$('[data-open-folder="lib-german"]'), 'Study shows the German folder and the Geography tile');
    await shot(win, 'study-list');
    await win.click('[data-open-folder="lib-german"]');
    await win.waitForSelector('.fc-folder-page');
    ok((await win.$$('.fc-folder-page [data-open-set]')).length === 12, 'the folder page lists its 12 decks');
    await win.click('[data-open-set="lib-de-words-5000"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    const nDe = (await data(win)).decks.find((x) => x.id === 'lib-de-words-5000').cards.length;
    await win.waitForFunction((n) => document.querySelectorAll('.fc-row').length === n, nDe, { timeout: 15000 });
    ok(!(await win.$('[data-show-more]')), `a big deck shows all its cards by itself, with nothing to press (${nDe})`);
    // Searching the deck: the list filters as you type.
    const deTerm = await win.$eval('.fc-row:nth-child(40) .fc-term', (e) => e.textContent.trim());
    await win.fill('[data-card-search]', deTerm);
    await waitFor(async () => (await win.$$eval('.fc-row:not([hidden])', (els) => els.length)) < 40, 'the list to filter');
    const seen = await win.$$eval('.fc-row:not([hidden]) .fc-term', (els) => els.map((e) => e.textContent.trim()));
    ok(seen.includes(deTerm) && (await win.$eval('[data-card-match]', (e) => e.textContent)).includes(`of ${nDe.toLocaleString('en-US')}`), `searching the deck for “${deTerm}” leaves ${seen.length} cards, and says how many match`);
    await win.fill('[data-card-search]', '');
    await waitFor(async () => (await win.$$eval('.fc-row:not([hidden])', (els) => els.length)) === nDe, 'the list to come back');
    ok(await win.$('.fc-row .fc-extra .fc-ex'), 'cards show their example sentence');
    await shot(win, 'study-german-deck');

    // Speaker on a card: the stand-in engine gets the word.
    const term = await win.$eval('.fc-row .speak-btn', (b) => b.dataset.speak);
    await win.click('.fc-row .speak-btn');
    await waitFor(async () => (await app.hook('ttsInfo')).last?.text === term, 'the word to be spoken');
    ok(fakeLog(log).some((l) => l.text === term && !l.slow && !l.language), `the speaker reads the word aloud (“${term}”)`);

    // Back goes to the folder, then to Study.
    await win.click('.fc-set-page [data-back]');
    await win.waitForSelector('.fc-folder-page');
    ok(true, 'back from a deck in a folder returns to the folder');

    // Slow speech from Settings.
    await go(win, 'settings');
    await win.waitForSelector('[data-toggle="ttsSlow"]', { state: 'attached' });
    await win.waitForFunction(() => !document.querySelector('[data-voice-desc]').textContent.includes('…'));
    ok(await win.$eval('[data-voice-desc]', (e) => !e.textContent.includes('…')), 'Settings shows the German voice row');
    await win.click('[data-toggle="ttsSlow"] + span');
    await waitFor(async () => (await data(win)).settings.ttsSlow === true, 'slow speech to be saved');
    await go(win, 'cards');
    await toList(win);
    await win.click('[data-open-folder="lib-german"]');
    await win.click('[data-open-set="lib-de-sentences-a1"]');
    await win.waitForSelector('.fc-set-page');
    // Flashcards: a Listen button under the card.
    await win.click('[data-flip]');
    await win.waitForSelector('.flip-listen [data-speak]');
    const said = await win.$eval('.flip-listen [data-speak]', (b) => b.dataset.speak);
    await win.click('.flip-listen [data-speak]');
    await waitFor(() => fakeLog(log).some((l) => l.text === said && l.slow), 'slow speech');
    ok(true, 'Flashcards has a Listen button, and “Read German slowly” slows it down');
    await shot(win, 'study-flip-listen');
    await win.keyboard.press('Escape');

    // Folders: make one, move a deck in and out, delete it.
    await toList(win);
    await win.waitForSelector('[data-new-folder]');
    await win.click('[data-new-folder]');
    await win.fill('.modal [name=title]', 'Italian');
    await win.click('.modal .btn.primary');
    await win.waitForSelector('.fc-folder-page');
    d = await data(win);
    const sp = d.folders.find((f) => f.title === 'Italian');
    ok(sp, 'New folder makes a folder and opens it');
    await win.click('.fc-folder-page .tb-right [data-new-set]');
    await win.waitForSelector('[data-set-title]');
    await win.fill('[data-set-title]', 'Verbs');
    await win.fill('[data-card] [data-term]', 'hablar');
    await win.fill('[data-card] [data-def]', 'to speak');
    await win.click('[data-done]');
    await win.waitForSelector('.fc-set-page');
    d = await data(win);
    const verbs = d.decks.find((x) => x.title === 'Verbs');
    ok(verbs && verbs.folder === sp.id, 'a deck made inside a folder goes in that folder');
    await win.click('[data-set-menu]');
    await win.click('.menu button:has-text("Move to folder")');
    await win.click('.modal .style-opt:has-text("No folder")');
    await win.click('.modal .btn.primary');
    await waitFor(async () => !(await data(win)).decks.find((x) => x.id === verbs.id).folder, 'the deck to move out');
    ok(true, 'Move to folder… takes a deck out of its folder');
    await win.click('[data-set-menu]');
    await win.click('.menu button:has-text("Move to folder")');
    await win.click('.modal .style-opt:has-text("Italian")');
    await win.click('.modal .btn.primary');
    await waitFor(async () => (await data(win)).decks.find((x) => x.id === verbs.id).folder === sp.id, 'the deck to move in');
    ok(true, 'and back into a folder');
    await win.click('.fc-set-page [data-back]');
    await win.waitForSelector('.fc-folder-page');
    await win.click('[data-folder-menu]');
    await win.click('.menu button:has-text("Delete folder (keep its decks)")');
    await win.click('.modal .btn.danger');
    await win.waitForSelector('.fc-page [data-open-geo]');
    d = await data(win);
    ok(!d.folders.find((f) => f.id === sp.id) && d.decks.find((x) => x.id === verbs.id && !x.folder), 'deleting a folder keeps its decks (moved out)');

    // Ready-made decks: re-add a deleted one.
    await commit(win, (x) => { x.decks = x.decks.filter((k) => k.id !== 'lib-de-excerpts-c1'); });
    await win.click('[data-list-menu]');
    await win.click('.menu button:has-text("Ready-made decks")');
    await win.waitForSelector('.lib-modal [data-lib-add="de-excerpts-c1"]');
    ok((await win.$$('.lib-modal [data-lib-add]')).length === 1, 'Ready-made decks offers back only the deck that was removed');
    await win.click('[data-lib-add="de-excerpts-c1"]');
    await waitFor(async () => (await data(win)).decks.some((x) => x.id === 'lib-de-excerpts-c1' && x.folder === 'lib-german'), 're-adding');
    ok(true, 'and adds it back into the German folder');
    await win.keyboard.press('Escape');

    // Language select in the editor.
    await commit(win, (x) => { x.decks.push({ id: 'plain', title: 'Plain', color: 1, cards: [{ id: 'p1', term: 'Hund', def: 'dog' }], createdAt: 1 }); });
    await win.evaluate(() => document.querySelector('[data-open-set="plain"]')?.click());
    await win.waitForSelector('.fc-set-page');
    ok(!(await win.$('.fc-row .speak-btn')), 'decks without a language have no speaker');
    await win.click('[data-edit]');
    await win.selectOption('[data-set-lang]', 'de');
    await win.click('[data-done]');
    await win.waitForSelector('.fc-row .speak-btn');
    ok((await data(win)).decks.find((x) => x.id === 'plain').lang === 'de', '“The terms are German” in the editor adds speakers');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
    fs.rmSync(log, { force: true });
  }
}

// ------------------------------------------------------------------ 1b. restarting keeps folders
// Cadence 2.0.5 dropped the folder list (and Geography scores) on every restart, so the German decks
// showed up loose. A restart must keep them, and data that already lost them is repaired.
async function restartKeepsFolders() {
  console.log('Restarting keeps folders');
  let app = await launch({ env: { CADENCE_TEST_LIBRARY: '1' } });
  const dir = app.userData;
  try {
    await waitFor(async () => (await data(app.win)).libraryAdded?.german, 'the German decks to be added');
    await commit(app.win, (d) => {
      d.folders.push({ id: 'mine', title: 'My folder', color: 2 });
      d.decks.push({ id: 'own', title: 'Own deck', folder: 'mine', cards: [{ id: 'c1', term: 'a', def: 'b' }] });
      d.geo = { best: { 'all:names:europe': { s: 9, t: 60, at: 1 } } };
    });
    await T(app.win, 'saveNow');
    await app.close({ keep: true });
    app = await launch({ userData: dir, env: { CADENCE_TEST_LIBRARY: '1' } });
    await sleep(800);
    let d = await data(app.win);
    ok(d.folders.some((f) => f.id === 'lib-german') && d.folders.some((f) => f.id === 'mine'), 'after a restart both folders are still there');
    ok(d.decks.filter((x) => x.library === 'german').every((x) => x.folder === 'lib-german'), 'and every German deck is still in the German folder');
    ok(d.libraryAdded?.german && d.geo?.best?.['all:names:europe']?.s === 9, 'and Cadence remembers German was added, and the Geography best score');
    await go(app.win, '#cards');
    await sleep(400);
    ok(!(await app.win.$('.fc-set[data-open-set^="lib-de-"]')), 'the Study list shows no loose German decks');
    await app.close({ keep: true });
    // The data 2.0.5 left behind: decks pointing at folders that are gone.
    const f = path.join(dir, 'cadence-data.json');
    const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
    raw.folders = [];
    delete raw.libraryAdded;
    delete raw.geo;
    fs.writeFileSync(f, JSON.stringify(raw));
    app = await launch({ userData: dir, env: { CADENCE_TEST_LIBRARY: '1' } });
    await sleep(800);
    d = await data(app.win);
    const gf = d.folders.find((x) => x.id === 'lib-german');
    ok(gf && gf.title === 'German', 'a German folder that went missing comes back');
    ok(d.folders.some((x) => x.id === 'mine') && d.decks.find((x) => x.id === 'own').folder === 'mine', 'so does a lost folder of your own, with its deck');
    ok(d.libraryAdded?.german && d.decks.filter((x) => x.library === 'german').length === 12, 'German is marked added and isn’t added twice');
    await go(app.win, '#cards');
    await sleep(400);
    ok(!(await app.win.$('.fc-set[data-open-set^="lib-de-"]')) && (await app.win.$('[data-open-folder="lib-german"]')), 'the Study list shows the German folder, not loose decks');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
    await removeDir(dir);
  }
}

// ------------------------------------------------------------------ 2. downloading the voice
async function voiceInstall() {
  if (!PIPER_FILES || !fs.existsSync(PIPER_FILES)) {
    console.log('Voice download: skipped (set PIPER_FILES to a folder with the real Piper files)');
    return;
  }
  console.log('Downloading the German voice (from a local copy of the real files)');
  const map = { 'piper_windows_amd64.zip': 'piper.zip', 'de_DE-thorsten-medium.onnx': 'de.onnx', 'de_DE-thorsten-medium.onnx.json': 'de.onnx.json' };
  const server = http.createServer((req, res) => {
    const f = map[decodeURIComponent(req.url.slice(1))];
    if (!f) { res.writeHead(404); res.end(); return; }
    const p = path.join(PIPER_FILES, f);
    res.writeHead(200, { 'Content-Length': fs.statSync(p).size });
    fs.createReadStream(p).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-e2e-tts-'));
  const log = path.join(dir, 'fake.log');
  const app = await launch({ env: { CADENCE_TTS_DIR: dir, CADENCE_TTS_BASE_URL: `http://127.0.0.1:${server.address().port}`, CADENCE_TTS_ENGINE: ENGINE, FAKE_PIPER_LOG: log } });
  const { win } = app;
  try {
    ok((await app.invoke('tts_status')).installed === false, 'the voice starts out not downloaded');
    await commit(win, (x) => { x.decks.push({ id: 'de', title: 'Deutsch', color: 2, lang: 'de', cards: [{ id: 'c1', term: 'guten Morgen', def: 'good morning' }], createdAt: 1 }); });
    await go(win, 'cards');
    await win.waitForSelector('[data-open-set="de"]');
    await win.click('[data-open-set="de"]');
    await win.click('.fc-row .speak-btn');
    await win.waitForSelector('.tts-modal');
    ok(true, 'listening before the voice is there offers the download');
    await shot(win, 'tts-install');
    await win.click('.tts-modal .btn.primary');
    await waitFor(async () => (await app.invoke('tts_status')).installing || (await app.invoke('tts_status')).installed, 'the download to start');
    await win.waitForSelector('.tts-modal [data-progress]:not([hidden])');
    ok(true, 'it shows its progress');
    await waitFor(async () => { const st = await app.invoke('tts_status'); return st.installed && !st.installing; }, 'the download to finish', 120000);
    ok(fs.existsSync(path.join(dir, 'piper', 'piper.exe')) && fs.existsSync(path.join(dir, 'de_DE-thorsten-medium.onnx')), 'Piper and the voice are unpacked into the voice folder');
    ok(!fs.existsSync(path.join(dir, 'piper_windows_amd64.zip')), 'the zip is removed after unpacking');
    await waitFor(async () => (await app.hook('ttsInfo')).last?.text === 'guten Morgen', 'the waiting phrase to be spoken');
    ok(true, 'the phrase that was waiting is read once the voice is ready');
    await win.waitForSelector('.tts-modal', { state: 'detached' });
    await go(win, 'settings');
    await win.waitForSelector('[data-tts-remove]');
    await win.click('[data-tts-remove]');
    await win.click('.modal .btn.danger');
    await waitFor(async () => !(await app.invoke('tts_status')).installed, 'removal');
    ok(!fs.existsSync(path.join(dir, 'piper')), 'Settings → Remove deletes Piper and the voice');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
    server.close();
    await removeDir(dir);
  }
}

// ------------------------------------------------------------------ 3. geography
async function geography() {
  console.log('Geography');
  const app = await launch();
  const { win } = app;
  const geo = () => T(win, 'geo');
  const page = async () => (await geo()).game;
  const startGame = async (kind, arg, region) => {
    const gen = (await geo()).gen;
    await T(win, 'geoStart', kind, `${arg}|${region}`);
    await waitFor(async () => { const g = await geo(); return g.gen > gen && g.game && !g.loading; }, `${kind} to start`, 30000);
    await win.waitForSelector(`.geo-game[data-gen="${(await geo()).gen}"]`);
    await sleep(150);
  };
  const live = async (text) => {
    await win.fill('[data-live]', '');
    await win.type('[data-live]', text, { delay: 5 });
    await sleep(60);
  };
  // Click a place on the map by its id (its centre on screen).
  const clickPlace = async (id) => {
    const box = await win.evaluate((i) => {
      const el = document.querySelector(`.geo-map [data-id="${i}"]`) || document.querySelector(`.geo-map [data-a="${i}"]`);
      el.scrollIntoView();
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, id);
    await win.evaluate((i) => {
      const el = document.querySelector(`.geo-map [data-id="${i}"]`) || document.querySelector(`.geo-map [data-a="${i}"]`);
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, id);
    return box;
  };
  try {
    // Text matching and the projection.
    const norm = (s) => T(win, 'geoNorm', s);
    ok(await norm("Côte d'Ivoire") === 'cote divoire' && await norm('St. Paul') === await norm('Saint Paul') && await norm('The Gambia') === 'gambia', 'answers ignore accents, punctuation, “the” and Saint/St.');
    await go(win, 'cards');
    await win.waitForSelector('[data-open-geo]');
    await win.click('[data-open-geo]');
    await win.waitForSelector('.geo-hub');
    ok((await win.$$('.geo-hub [data-region]')).length === 9, 'the hub has World, six continents, US states and China');
    await shot(win, 'geo-hub');
    await win.click('[data-region="eu"]');
    await win.waitForSelector('[data-region="eu"].on');
    ok((await geo()).region === 'eu', 'picking a region');

    // ---- Name them all (Europe)
    await win.click('[data-start="all:names"]');
    await waitFor(async () => (await page())?.kind === 'all', 'Name them all');
    await win.waitForSelector('.geo-all .gm-c');
    let g = await page();
    ok(g.total === 47 && g.limit > 0, `Europe has 47 countries and a timer (${g.total})`);
    await live('France');
    ok((await page()).found === 1, 'typing a country fills it in');
    ok(await win.$eval('.geo-map [data-id="FRA"]', (e) => e.classList.contains('found')), 'and colours it on the map');
    ok(await win.$eval('[data-live]', (e) => e.value === ''), 'the box clears for the next one');
    await live('germany');
    await live('the united kingdom');
    await win.press('[data-live]', 'Enter');
    await sleep(60);
    ok((await page()).found === 3, 'lowercase and “the …” are fine');
    await live('Czechia');
    await live('Bosnia');
    ok((await page()).found === 4, '“Bosnia” waits in case the full name is coming');
    await sleep(1100);
    ok((await page()).found === 5 && await win.$eval('[data-live]', (e) => e.value === ''), 'then counts, and the box is empty');
    await live('North Macedonia');
    ok((await page()).found === 6, 'aliases and long names work');
    await shot(win, 'geo-all-europe');
    // Zoom with the wheel, then reset.
    const v0 = (await geo()).view;
    const box = await win.$eval('.geo-map', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await win.mouse.move(box.x, box.y);
    await win.mouse.wheel(0, -400);
    await sleep(100);
    const v1 = (await geo()).view;
    ok(v1[2] < v0[2] * 0.8, 'the mouse wheel zooms in');
    await win.mouse.move(box.x, box.y);
    await win.mouse.down();
    await win.mouse.move(box.x + 120, box.y + 40, { steps: 5 });
    await win.mouse.up();
    const v2 = (await geo()).view;
    ok(v2[0] < v1[0] && Math.abs(v2[2] - v1[2]) < 0.01, 'dragging moves the map');
    await win.click('[data-zoom="reset"]');
    ok(Math.abs((await geo()).view[2] - v0[2]) < 0.01, 'the reset button shows the whole region');
    await win.click('[data-giveup]');
    await win.waitForSelector('.geo-result');
    g = await page();
    ok(g.done && (await win.$$('.geo-map .gm-c.miss')).length === 41, 'Give up shows the 41 missed in red');
    ok((await data(win)).geo.best['all:names:eu'].s === 6, 'the best score is saved');

    // Niger vs Nigeria: a name that starts a longer one waits a moment.
    await startGame('all', 'names', 'af');
    await live('Niger');
    ok((await page()).found === 0, '“Niger” waits, in case it becomes “Nigeria”');
    await win.type('[data-live]', 'ia', { delay: 5 });
    await sleep(80);
    g = await page();
    ok(g.found === 1, '“Nigeria” is taken');
    await live('Niger');
    await win.press('[data-live]', 'Enter');
    await sleep(80);
    ok((await page()).found === 2, 'Enter takes “Niger” right away');
    await live('Guinea');
    await sleep(1100);
    ok((await page()).found === 3, 'or a short pause does');

    // Capitals and flags.
    await startGame('all', 'capitals', 'sa');
    await live('Lima');
    await live('Bogota');
    await live('la paz');
    ok((await page()).found === 3, 'capitals: Lima, Bogotá (no accent) and La Paz (Bolivia has two)');
    ok((await win.$$('.geo-map .gm-cap.on')).length >= 3, 'named capitals get a dot on the map');
    await shot(win, 'geo-all-capitals');
    await startGame('all', 'flags', 'oc');
    ok((await win.$$('.geo-flags figure')).length === 14, 'flags: a grid of the 14 flags of Oceania');
    await live('Australia');
    ok(await win.$eval('.geo-flags figure.found figcaption', (e) => e.textContent === 'Australia'), 'a named flag shows its country');
    await startGame('all', 'names', 'us');
    ok((await page()).total === 50, 'US states: 50 of them');
    await live('Texas');
    await live('Rhode Island');
    ok((await page()).found === 2, 'typing states works');

    // ---- Find it on the map
    await startGame('find', 'names', 'sa');
    g = await page();
    await clickPlace(g.target);
    g = await page();
    ok(g.results[0] === 0 && g.idx === 1, 'clicking the right country counts on the first try');
    const wrong = (await win.$$eval('.geo-map .gm-c:not(.out)', (els) => els.map((e) => e.dataset.id))).find((x) => x !== g.target);
    await clickPlace(wrong);
    ok(await win.$eval('.geo-panel', (e) => /tries left/.test(e.textContent)), 'a wrong click says which country it was and how many tries are left');
    await clickPlace(wrong);
    await clickPlace(wrong);
    await win.waitForSelector('.geo-map .gm-c.reveal');
    ok((await page()).results[1] === 3, 'three wrong tries shows where it was');
    await waitFor(async () => (await page()).idx === 2, 'the next question', 4000);
    await shot(win, 'geo-find');
    await startGame('find', 'flags', 'world');
    ok(await win.$('.geo-flag-ask'), 'Find by flag shows the flag');
    await startGame('find', 'capitals', 'us');
    ok(await win.$eval('.geo-prompt', (e) => /capital is/.test(e.textContent)), 'Find by capital names the capital');

    // ---- One at a time
    await startGame('one', 'names', 'world');
    g = await page();
    ok(await win.$('.geo-outline path'), 'outline mode shows the country’s shape');
    await win.fill('[data-answer-input]', g.answer.toLowerCase());
    await win.press('[data-answer-input]', 'Enter');
    await sleep(80);
    ok((await page()).right === 1, 'typing its name is right');
    await waitFor(async () => (await page()).idx === 1, 'the next outline', 3000);
    await win.fill('[data-answer-input]', 'Atlantis');
    await win.press('[data-answer-input]', 'Enter');
    await win.waitForSelector('[data-override]');
    ok(await win.$eval('.learn-fb.wrong', (e) => e.textContent.includes('Atlantis')), 'a wrong answer shows the right one');
    await win.click('[data-override]');
    await waitFor(async () => (await page()).idx === 2, 'override');
    ok((await page()).right === 2, '“I was right” counts it');
    await shot(win, 'geo-one-outline');
    // Multiple choice capitals.
    await win.click('[data-geo-hub]');
    await win.waitForSelector('.geo-hub');
    await win.click('[data-choice="1"]');
    await win.waitForSelector('[data-choice="1"].on');
    await win.click('[data-region="eu"]');
    await win.waitForSelector('[data-region="eu"].on');
    await win.click('[data-start="one:capitals"]');
    await waitFor(async () => (await page())?.kind === 'one', 'capitals quiz');
    await win.waitForSelector('.geo-opts .test-opt');
    g = await page();
    ok(g.options.length === 4 && g.options.includes(g.answer.split(' / ')[0]), 'multiple choice offers 4 capitals, one right');
    await win.keyboard.press(String(g.options.indexOf(g.answer.split(' / ')[0]) + 1));
    await sleep(80);
    ok((await page()).right === 1, 'number keys pick an answer');
    ok(await win.$('.geo-outline circle'), 'after answering, the capital is marked on the outline');
    await shot(win, 'geo-one-capitals');
    await startGame('one', 'flags', 'af');
    ok(await win.$('.geo-flag-big'), 'flags one at a time');

    // ---- Pin the capital
    await startGame('pin', '', 'eu');
    g = await page();
    const target = g.target;
    const pt = await win.evaluate((cp) => {
      const svg = document.querySelector('.geo-map');
      const p = svg.createSVGPoint();
      p.x = cp[0]; p.y = cp[1];
      const s = p.matrixTransform(svg.getScreenCTM());
      return { x: s.x, y: s.y };
    }, target.cp[0]);
    await win.mouse.click(pt.x, pt.y);
    await sleep(80);
    g = await page();
    ok(g.cur && g.cur.km < 60 && g.cur.pts >= 85, `pinning right on ${target.cap[0]} scores high (${g.cur && Math.round(g.cur.km)} km)`);
    await shot(win, 'geo-pin');
    await win.keyboard.press('Enter');
    await sleep(50);
    ok((await page()).idx === 1, 'Enter goes to the next round');
    const inv = await T(win, 'geoInverse', 1007.7, 191.3);
    ok(Math.abs(inv[0] - 48.87) < 0.05 && Math.abs(inv[1] - 2.33) < 0.05, 'the map’s projection runs backwards correctly (Paris)');

    // ---- Hot and cold
    await startGame('globle', '', 'world');
    g = await page();
    // Distance is border to border, so guess a country with no land borders (neighbours would be 0 km).
    const guess = g.target === 'New Zealand' ? 'France' : 'New Zealand';
    await win.fill('[data-guess-input]', guess);
    await win.press('[data-guess-input]', 'Enter');
    await sleep(80);
    g = await page();
    ok(g.guesses.length === 1 && g.guesses[0][1] > 0, `a guess shows its distance (${guess}: ${Math.round(g.guesses[0][1])} km)`);
    await win.fill('[data-guess-input]', 'Frnace');
    await win.press('[data-guess-input]', 'Enter');
    await sleep(80);
    ok((await page()).guesses.length === (guess === 'France' ? 1 : 2), 'small typos still find the country (or say it was guessed)');
    await win.fill('[data-guess-input]', g.target);
    await win.press('[data-guess-input]', 'Enter');
    await sleep(100);
    ok((await page()).won, 'guessing the mystery country wins');
    ok((await data(win)).geo.globle.wins === 1, 'wins are counted');
    await shot(win, 'geo-globle');
    await win.click('.geo-stats [data-again]');
    await waitFor(async () => { const x = await page(); return x && x.kind === 'globle' && !x.won && x.guesses.length === 0; }, 'a new country');
    ok(true, 'New country starts again (unlimited)');

    // ---- Neighbors
    await startGame('nb', '', 'eu');
    g = await page();
    for (const n of g.neighbors) await live(n);
    g = await page();
    ok(g.done && g.streak === 1, `naming all of ${g.target}’s neighbors finishes the round`);
    await shot(win, 'geo-neighbors');
    await win.click('.geo-stats [data-next]');
    await sleep(60);
    ok(!(await page()).done, 'Next country');

    // ---- Higher or lower
    await startGame('hilo', 'pop', 'world');
    for (let i = 0; i < 3; i++) {
      g = await page();
      await win.click(`[data-hilo="${g.b > g.a ? 'up' : 'down'}"]`);
      await waitFor(async () => (await page()).streak === i + 1, 'streak');
      await sleep(1400);
    }
    ok((await page()).streak === 3, 'three right in a row');
    g = await page();
    await win.click(`[data-hilo="${g.b > g.a ? 'down' : 'up'}"]`);
    await sleep(80);
    ok((await page()).over, 'a wrong pick ends the game');
    ok((await data(win)).geo.best['hilo:pop:world'].s === 3, 'the best streak is saved');
    await shot(win, 'geo-hilo');

    // ---- Area codes: a quiz, with a map to study
    await startGame('ac', 'study', 'world');
    ok((await win.$eval('.geo-title', (e) => e.textContent)).includes('Study the map'), 'area codes: the study map opens');
    await live('312');
    g = await page();
    ok(g.sel.length >= 1 && g.seen >= 1 && (await win.$eval('.geo-panel', (e) => /Chicago/.test(e.textContent))), 'study: 312 is Chicago, and stays marked as seen');
    const acOther = await win.evaluate(() => [...document.querySelectorAll('.geo-map [data-a]')].map((e) => e.dataset.a).find((a) => !document.querySelector(`.geo-map [data-a="${a}"]`).classList.contains('hl')));
    await clickPlace(acOther);
    await sleep(100);
    g = await page();
    const acLabels = await win.$$eval('.geo-map [data-labels] .gm-label', (e) => e.length);
    ok(g.sel[0] === Number(acOther) && g.seen >= 2 && (await win.$$eval('.geo-map .gm-a.seen', (e) => e.length)) >= 1 && acLabels >= 2, `clicking another area shows its codes; the ones seen stay shaded and labelled (${g.seen} seen)`);
    ok(/Around .+: \d{3}/.test(await win.$eval('.geo-panel', (e) => e.textContent)), 'the panel names the place and its codes');
    await win.click('[data-study-all]');
    await sleep(150);
    g = await page();
    const allLabels = await win.$$eval('.geo-map [data-labels] .gm-label', (e) => e.length);
    ok(g.all && allLabels > 150, `Show all labels every area (${allLabels})`);
    await shot(win, 'geo-ac-study');
    await win.click('[data-study-clear]');
    await sleep(100);
    g = await page();
    ok(!g.all && g.seen === 0 && g.sel.length === 0, 'Clear starts the map over');
    await win.click('[data-start="ac:find"]');
    await waitFor(async () => (await page())?.mode === 'find', 'Quiz me to start Find the code');
    g = await page();
    ok(g.mode === 'find' && g.code, 'Quiz me starts Find the code');
    await clickPlace(g.code.b[0]);
    g = await page();
    ok(g.results[0] === 0, 'find the code: clicking its area is right');
    await shot(win, 'geo-ac-find');
    for (let k = 0; k < 25 && !(g = await page()).done; k++) {
      if (g.code) await clickPlace(g.code.b[0]);
      await sleep(60);
    }
    await win.waitForSelector('.geo-result [data-start="ac:study"]');
    ok(true, 'the results offer Study the map');
    await startGame('ac', 'name', 'world');
    g = await page();
    await win.fill('[data-answer-input]', g.area.codes[0]);
    await win.press('[data-answer-input]', 'Enter');
    await sleep(80);
    ok((await page()).results[0] === 0, 'name the code: typing a code for the area is right');
    await startGame('ac', 'state', 'world');
    await win.click('[data-pick-state="NV"]');
    await sleep(100);
    g = await page();
    ok(g.st === 'NV' && g.stateCodes.length >= 3, `state by state: Nevada has ${g.stateCodes.length} codes`);
    for (const c of g.stateCodes) await live(c);
    g = await page();
    ok(g.done && g.found === g.stateCodes.length, 'typing them all finishes the state');
    await shot(win, 'geo-ac-state');

    // Esc leaves a game, then Geography.
    await win.keyboard.press('Escape');
    await win.waitForSelector('.geo-hub');
    ok(await win.evaluate(() => {
      const [quizzes, games] = document.querySelectorAll('.geo-hub .geo-tiles');
      return !!quizzes.querySelector('[data-start="ac:study"]') && !!quizzes.querySelector('[data-start="ac:find"]') && !games.querySelector('[data-start^="ac:"]');
    }), 'US area codes is with the quizzes, not the games, with Study the map');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-page [data-open-geo]');
    ok(true, 'Esc goes back to Geography, then to Study');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
  }
}

// ------------------------------------------------------------------ 3b. geography: China and the Chinese mode
async function geographyChinese() {
  console.log('Geography: China’s provinces and the Chinese mode');
  const app = await launch();
  const { win } = app;
  const geo = () => T(win, 'geo');
  const page = async () => (await geo()).game;
  const startGame = async (kind, arg, region) => {
    const gen = (await geo()).gen;
    await T(win, 'geoStart', kind, `${arg}|${region}`);
    await waitFor(async () => { const g = await geo(); return g.gen > gen && g.game && !g.loading; }, `${kind} to start`, 30000);
    await win.waitForSelector(`.geo-game[data-gen="${(await geo()).gen}"]`);
    await sleep(150);
  };
  const live = async (text) => {
    await win.fill('[data-live]', '');
    await win.type('[data-live]', text, { delay: 5 });
    await sleep(60);
  };
  const clickPlace = (id) => win.evaluate((i) => {
    const el = document.querySelector(`.geo-map [data-id="${i}"]`);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }, id);
  const toastText = () => win.$eval('#toast', (e) => (e.classList.contains('show') ? e.textContent : ''));
  try {
    await go(win, 'cards');
    await win.waitForSelector('[data-open-geo]');
    ok(await win.$eval('[data-open-geo]', (e) => /Chinese provinces/.test(e.textContent) && /中文/.test(e.textContent)), 'the Geography tile mentions China’s provinces and 中文');
    await win.click('[data-open-geo]');
    await win.waitForSelector('.geo-hub');
    await win.click('[data-region="cn"]');
    await win.waitForSelector('[data-region="cn"].on');
    ok(await win.$('[data-start="all:names"]') && !(await win.$('[data-start="all:flags"]')) && (await win.$eval('[data-start="all:names"]', (e) => e.textContent === 'Provinces')), 'China: quizzes on Provinces and Capitals (no flags)');
    ok(await win.$eval('.geo-hub', (e) => /uses the world map/.test(e.textContent)), 'Neighbors says it uses the world map');

    // ---- English first: the China map.
    await startGame('all', 'names', 'cn');
    let g = await page();
    ok(g.total === 33 && !g.zh, `China has 33 to name (${g.total}): provinces, regions, municipalities, Hong Kong, Macau`);
    ok((await win.$$('.geo-map .gm-c')).length === 33, 'all 33 are drawn on the China map');
    await live('Guangdong');
    await live('Inner Mongolia');
    await live('Shaanxi');
    await live('Shanxi');
    ok((await page()).found === 4, 'English names work, Shanxi and Shaanxi apart');
    await shot(win, 'geo-china-en');
    await win.click('[data-giveup]');
    await win.waitForSelector('.geo-result');
    await startGame('all', 'capitals', 'cn');
    ok((await page()).total === 27, 'Capitals: the 27 with one (not the 4 municipalities, Hong Kong or Macau)');
    await live('Chengdu');
    await live('Canton');
    ok((await page()).found === 2, 'Chengdu, and Canton for Guangzhou');

    // ---- the Chinese mode
    await win.click('[data-geo-hub]');
    await win.waitForSelector('.geo-hub');
    await win.click('[data-lang="zh"]');
    await win.waitForSelector('[data-lang="zh"].on');
    ok((await data(win)).geo.zh === true && (await win.$('[data-py]')), '中文 is saved, and shows a Pinyin switch');
    await shot(win, 'geo-hub-zh');
    await startGame('all', 'names', 'cn');
    g = await page();
    ok(g.zh && g.zhNames.length === 33 && g.zhNames.every((z) => z[0] && z[1]), 'every province has its Chinese name and pinyin');
    ok(await win.$eval('[data-live]', (e) => /Chinese or pinyin/.test(e.placeholder)), 'the box asks for Chinese or pinyin');
    await live('广东');
    ok((await page()).found === 1, 'characters: 广东');
    ok(await win.$eval('.geo-map', (e) => e.textContent.includes('广东')), 'the map labels it in Chinese');
    await live('sichuan');
    ok((await page()).found === 2, 'pinyin without tones: sichuan');
    await live('Xīnjiāng');
    ok((await page()).found === 3, 'pinyin with tone marks: Xīnjiāng');
    await live('shanxi');
    await win.press('[data-live]', 'Enter');
    await sleep(80);
    ok((await page()).found === 3 && /Add the tones/.test(await toastText()), '“shanxi” could be 山西 or 陕西: Enter asks for the tones');
    await live('shan1xi1');
    g = await page();
    ok(g.found === 4 && g.foundText.some((t) => t === '山西'), 'shan1xi1 is 山西');
    await live('shaanxi');
    g = await page();
    ok(g.found === 5 && g.foundText.some((t) => t === '陕西'), 'and shaanxi (the official spelling) is 陕西');
    await live('内蒙古自治区');
    await live('xianggang');
    ok((await page()).found === 7, 'full names (内蒙古自治区) and Hong Kong (xianggang)');
    await live('Guangdong');
    ok((await page()).found === 7, 'a province already named isn’t counted twice');
    // An input method: nothing counts while composing, then it does.
    await win.fill('[data-live]', '');
    await win.evaluate(() => {
      const i = document.querySelector('[data-live]');
      i.value = '云南';
      i.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    });
    await sleep(60);
    ok((await page()).found === 7, 'while an input method is composing, nothing is checked');
    await win.evaluate(() => document.querySelector('[data-live]').dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '云南' })));
    await sleep(60);
    ok((await page()).found === 8, 'and when it puts in 云南, it counts');
    await shot(win, 'geo-china-zh');
    await win.click('[data-giveup]');
    await win.waitForSelector('.geo-result');
    ok(await win.$eval('.geo-result', (e) => /[一-鿿]/.test(e.textContent) && /Guizhou|Guìzhōu/.test(e.textContent)), 'the missed list shows Chinese, pinyin and English');
    let d = await data(win);
    ok(d.geo.best['all:names:cn:zh'].s === 8 && d.geo.best['all:names:cn'].s === 4, 'Chinese scores are kept apart from English ones');

    await startGame('all', 'capitals', 'cn');
    await live('广州');
    await live('chengdu');
    await live("xi'an");
    ok((await page()).found === 3, 'capitals in Chinese: 广州, chengdu, xi’an');

    // World countries in Chinese.
    await startGame('all', 'names', 'world');
    await live('法国');
    await live('meiguo');
    await live('刚果金');
    await live('Zhōngguó');
    g = await page();
    ok(g.found === 4 && g.foundText.includes('刚果民主共和国'), 'countries: 法国, meiguo, 刚果金 (shown as 刚果民主共和国), Zhōngguó');
    await live('Germany');
    await win.press('[data-live]', 'Enter');
    await sleep(60);
    ok((await page()).found === 4, 'English names aren’t taken in the Chinese mode (Germany)');
    await startGame('all', 'names', 'us');
    await live('得克萨斯州');
    await live('jiazhou');
    ok((await page()).found === 2, 'US states: 得克萨斯州, and jiazhou (加州)');
    await startGame('all', 'flags', 'eu');
    await live('德国');
    ok(await win.$eval('.geo-flags figure.found figcaption', (e) => e.textContent === '德国'), 'flags named in Chinese show the Chinese name');

    // ---- One at a time, typed
    await startGame('one', 'names', 'cn');
    g = await page();
    ok(g.zh && g.total === 33, 'One at a time on China in Chinese');
    await win.fill('[data-answer-input]', g.zhAnswer[0]);
    await win.press('[data-answer-input]', 'Enter');
    await sleep(80);
    ok((await page()).right === 1, `typing the characters is right (${g.zhAnswer[0]})`);
    ok(await win.$eval('.learn-fb.right', (e, en) => e.textContent.includes(en), g.english), `the answer shows the English too (${g.english})`);
    await waitFor(async () => (await page()).idx === 1, 'the next province', 3000);
    g = await page();
    await win.fill('[data-answer-input]', g.zhAnswer[1]);
    await win.press('[data-answer-input]', 'Enter');
    await sleep(80);
    ok((await page()).right === 2, `typing the pinyin is right (${g.zhAnswer[1]})`);
    await waitFor(async () => (await page()).idx === 2, 'the next province', 3000);
    g = await page();
    const other = g.zhAnswer[0] === '广东' ? '广西' : '广东';
    await win.fill('[data-answer-input]', other);
    await win.press('[data-answer-input]', 'Enter');
    await win.waitForSelector('.learn-fb.wrong');
    ok((await page()).right === 2 && (await win.$eval('.learn-fb.wrong', (e, z) => e.textContent.includes(z), g.zhAnswer[0])), `another province is wrong, and the right one is shown (${g.zhAnswer[0]})`);
    await shot(win, 'geo-one-zh');
    // ---- One at a time, multiple choice capitals
    await win.click('[data-geo-hub]');
    await win.waitForSelector('.geo-hub');
    await win.click('[data-choice="1"]');
    await win.waitForSelector('[data-choice="1"].on');
    await win.click('[data-region="eu"]');
    await win.waitForSelector('[data-region="eu"].on');
    await win.click('[data-start="one:capitals"]');
    await waitFor(async () => (await page())?.kind === 'one', 'capitals quiz');
    await win.waitForSelector('.geo-opts .test-opt');
    g = await page();
    ok(g.options.length === 4 && g.options.includes(g.zhAnswer[0]) && g.optPy.every((x) => x), `four capitals in Chinese with pinyin (${g.options.join(', ')})`);
    ok(await win.$eval('.geo-q', (e) => /[一-鿿]/.test(e.textContent)), 'the question names the country in Chinese');
    await win.keyboard.press(String(g.options.indexOf(g.zhAnswer[0]) + 1));
    await sleep(80);
    ok((await page()).right === 1, 'picking the right one counts');
    await shot(win, 'geo-one-choice-zh');
    await win.click('[data-geo-hub]');
    await win.waitForSelector('.geo-hub');
    await win.click('[data-choice="0"]');
    await win.waitForSelector('[data-choice="0"].on');

    // ---- Pinyin off: questions show characters only.
    await win.click('[data-py]');
    await waitFor(async () => (await data(win)).geo.py === false, 'pinyin off to be saved');
    await startGame('find', 'names', 'cn');
    g = await page();
    ok(g.zh && !(await win.$('.geo-prompt .geo-py')) && (await win.$eval('.geo-prompt', (e) => /[一-鿿]/.test(e.textContent))), 'with Pinyin off, Find shows only the characters');
    await clickPlace(g.target);
    ok((await page()).results[0] === 0, 'clicking the right province counts');
    await win.click('[data-geo-hub]');
    await win.waitForSelector('.geo-hub');
    await win.click('[data-py]');
    await waitFor(async () => (await data(win)).geo.py === true, 'pinyin on to be saved');
    await startGame('find', 'names', 'cn');
    ok(await win.$('.geo-prompt .geo-py'), 'with it on, the pinyin shows');

    // ---- Pin the capital on the China map
    await startGame('pin', '', 'cn');
    g = await page();
    ok(g.target.cap.length > 0, 'Pin asks for capitals (municipalities skipped)');
    const pt = await win.evaluate((cp) => {
      const svg = document.querySelector('.geo-map');
      const p = svg.createSVGPoint();
      p.x = cp[0]; p.y = cp[1];
      const s = p.matrixTransform(svg.getScreenCTM());
      return { x: s.x, y: s.y };
    }, g.target.cp[0]);
    await win.mouse.click(pt.x, pt.y);
    await sleep(80);
    g = await page();
    ok(g.cur && g.cur.km < 40 && g.cur.pts >= 85, `pinning right on it scores high (${g.cur && Math.round(g.cur.km)} km)`);
    ok(await win.$eval('.geo-prompt', (e) => /[一-鿿]/.test(e.textContent)), 'and names it in Chinese');
    await shot(win, 'geo-pin-china');

    // ---- Higher or lower: area only, no flag
    await startGame('hilo', 'area', 'cn');
    ok(!(await win.$('.geo-hl img')) && (await win.$eval('.geo-hl h3', (e) => /[一-鿿]/.test(e.textContent))), 'Higher or lower on China: Chinese names, no flags');
    g = await page();
    await win.click(`[data-hilo="${g.b > g.a ? 'up' : 'down'}"]`);
    await waitFor(async () => (await page()).streak === 1, 'streak');
    ok(true, 'and it plays');

    // ---- Hot and cold and Neighbors in Chinese
    await startGame('globle', '', 'world');
    g = await page();
    ok(g.zh && (await win.$$eval('#geo-names option', (els) => els.some((o) => o.value === '法国'))), 'Hot and cold lists the countries in Chinese');
    await win.fill('[data-guess-input]', 'Atlantis');
    await win.press('[data-guess-input]', 'Enter');
    await sleep(80);
    ok((await page()).guesses.length === 0 && /No country/.test(await toastText()), 'an unknown name says so');
    await win.fill('[data-guess-input]', g.zhTarget[0]);
    await win.press('[data-guess-input]', 'Enter');
    await sleep(100);
    ok((await page()).won, `typing the mystery country in Chinese wins (${g.zhTarget[0]})`);
    await startGame('nb', '', 'cn');
    g = await page();
    for (const z of g.zhNeighbors) await live(z[1]);
    g = await page();
    ok(g.done && g.streak === 1, `naming ${g.target}’s neighbors in pinyin finishes the round`);
    await shot(win, 'geo-nb-zh');

    // ---- Back to English
    await win.click('[data-geo-hub]');
    await win.waitForSelector('.geo-hub');
    await win.click('[data-lang="en"]');
    await win.waitForSelector('[data-lang="en"].on');
    ok(!(await win.$('[data-py]')) && (await data(win)).geo.zh === false, 'English again: the Pinyin switch goes away');
    await startGame('all', 'names', 'eu');
    await live('France');
    ok((await page()).found === 1 && !(await page()).zh, 'and names are typed in English');
    // A typo is forgiven, but not another country's name.
    await startGame('one', 'names', 'af');
    g = await page();
    ok(!g.zh, 'One at a time is English again');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
  }
}

// ------------------------------------------------------------------ 3b2. Study the map
async function geographyStudy() {
  console.log('Geography: Study the map (click a place to see its answer)');
  const app = await launch();
  const { win } = app;
  const geo = () => T(win, 'geo');
  const page = async () => (await geo()).game;
  const startGame = async (kind, arg, region) => {
    const gen = (await geo()).gen;
    await T(win, 'geoStart', kind, `${arg}|${region}`);
    await waitFor(async () => { const g = await geo(); return g.gen > gen && g.game && !g.loading; }, `${kind} to start`, 30000);
    await win.waitForSelector(`.geo-game[data-gen="${(await geo()).gen}"]`);
    await sleep(150);
  };
  const clickPlace = (id) => win.evaluate((i) => {
    const el = document.querySelector(`.geo-map [data-id="${i}"]`);
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }, id);
  const labels = () => win.$$eval('.geo-map [data-labels] text', (els) => els.map((e) => e.textContent));
  const panel = () => win.$eval('.geo-panel', (e) => e.textContent);
  const cls = (id) => win.$eval(`.geo-map .gm-c[data-id="${id}"]`, (e) => e.getAttribute('class'));
  try {
    await go(win, 'cards');
    await win.waitForSelector('[data-open-geo]');
    await win.click('[data-open-geo]');
    await win.waitForSelector('.geo-hub');
    await win.click('[data-region="eu"]');
    await win.waitForSelector('[data-region="eu"].on');
    ok(await win.$eval('.geo-hub .geo-tile', (e) => /Study the map/.test(e.textContent)), 'Study the map is the first quiz tile');
    ok((await win.$$('.geo-hub [data-start^="study:"]')).length === 3, 'it has Countries, Capitals and Flags');

    // ---- Countries in Europe: click to see the name.
    await win.click('[data-start="study:names"]');
    await waitFor(async () => (await page())?.kind === 'study', 'Study to start', 30000);
    await win.waitForSelector('.geo-study .gm-c');
    let g = await page();
    ok(g.total === 47 && g.seen === 0 && g.sel === null && !g.all, `47 countries to study, none seen yet (${g.total})`);
    ok(/Click any country/.test(await panel()) && (await labels()).length === 0, 'it starts with a hint and no names on the map');
    await clickPlace('FRA');
    g = await page();
    ok(g.sel === 'FRA' && g.seen === 1, 'clicking France selects it');
    ok(/France/.test(await panel()) && /Paris/.test(await panel()), 'the panel shows its name and capital');
    ok((await labels()).join('|') === 'France' && /target/.test(await cls('FRA')), 'its name goes on the map, the country highlighted');
    await clickPlace('DEU');
    ok(/seen/.test(await cls('FRA')) && /target/.test(await cls('DEU')), 'the next click moves the highlight; France stays shaded as seen');
    ok((await labels()).sort().join('|') === 'France|Germany', 'both names stay on the map');
    await clickPlace('FRA');
    ok((await page()).seen === 2, 'clicking one again doesn’t count it twice');
    await clickPlace('CHN');
    ok((await page()).sel === 'FRA', 'places outside the region do nothing');
    await win.click('[data-study-all]');
    ok((await page()).all && (await labels()).length === 47, 'Show all puts all 47 names on the map');
    await shot(win, 'geo-study-all');
    await win.click('[data-study-all]');
    ok((await labels()).length === 2, 'Hide all goes back to the ones clicked');
    await win.click('[data-study-clear]');
    g = await page();
    ok(g.seen === 0 && g.sel === null && (await labels()).length === 0, 'Clear starts over');
    // Small countries are dots: they can be clicked too.
    const dot = await win.$eval('.geo-map .gm-dot:not(.out)', (e) => e.dataset.id);
    await win.evaluate((i) => document.querySelector(`.geo-map .gm-dot[data-id="${i}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true })), dot);
    ok((await page()).sel === dot, `a tiny country’s dot can be clicked (${dot})`);
    // A real mouse click (not only a synthetic event).
    // (Spain's box takes in the Canary Islands: find a point that is on Spain itself.)
    const box = await win.$eval('.geo-map [data-id="ESP"]', (e) => {
      const r = e.getBoundingClientRect();
      for (let fy = 0.1; fy < 1; fy += 0.1) for (let fx = 0.1; fx < 1; fx += 0.1) {
        const x = r.x + r.width * fx, y = r.y + r.height * fy;
        if (document.elementFromPoint(x, y) === e) return { x, y };
      }
      return null;
    });
    ok(box, 'Spain can be found on screen');
    await win.mouse.click(box.x, box.y);
    await sleep(80);
    ok((await page()).sel === 'ESP', 'a real click on Spain selects Spain');
    await shot(win, 'geo-study');
    // Quiz me: Find it on the map, same category and region.
    await win.click('[data-start="find:names"]');
    await waitFor(async () => (await page())?.kind === 'find', 'Quiz me');
    ok((await page()).total === 47, 'Quiz me starts Find it on the map in Europe');

    // ---- Capitals in South America: the capital is the answer.
    await startGame('study', 'capitals', 'sa');
    await clickPlace('BRA');
    ok((await labels()).join('|') === 'Brasília' && /capital of/.test(await panel()) && /Brazil/.test(await panel()), 'capitals: Brasília on the map, “capital of Brazil” in the panel');
    ok((await win.$$('.geo-map .gm-cap.on')).length === 1, 'with a dot where the capital is');

    // ---- Flags in Oceania: the flag is shown big.
    await startGame('study', 'flags', 'oc');
    await clickPlace('AUS');
    ok(await win.$('.geo-panel img.geo-flag-ask') && /Australia/.test(await panel()), 'flags: the flag shows big with the name');

    // ---- US states and China's provinces.
    await startGame('study', 'names', 'us');
    g = await page();
    ok(g.total === 50, 'US states: 50 to study');
    await clickPlace(g.ids[0]);
    ok((await page()).seen === 1 && (await labels()).length === 1, 'clicking a state shows its name');
    await startGame('study', 'capitals', 'cn');
    g = await page();
    const muni = await win.evaluate(() => [...document.querySelectorAll('.geo-map .gm-c')].map((e) => e.dataset.id));
    const noCap = muni.find((id) => !g.ids.includes(id));
    if (noCap) {
      await clickPlace(noCap);
      ok(/no separate capital/.test(await panel()) && (await page()).seen === 0, `a municipality shows its name, says it has no separate capital, and isn’t counted (${noCap})`);
    }

    // ---- The Chinese mode.
    await to(win);
    await win.click('[data-lang="zh"]');
    await win.waitForSelector('[data-lang="zh"].on');
    await startGame('study', 'names', 'eu');
    g = await page();
    ok(g.zh, 'Study follows the Chinese mode');
    await clickPlace('FRA');
    ok((await labels()).join('|') === '法国' && /法国/.test(await panel()) && /fǎ/i.test(await panel()) && /France/.test(await panel()), 'Chinese: 法国 on the map; the panel adds pinyin and the English');
    await to(win);
    await win.click('[data-lang="en"]');
    await win.waitForSelector('[data-lang="en"].on');

    // ---- After a quiz: a button to study that map.
    await startGame('all', 'names', 'eu');
    await win.click('[data-giveup]');
    await win.waitForSelector('.geo-result [data-start="study:names"]');
    await win.click('.geo-result [data-start="study:names"]');
    await waitFor(async () => (await page())?.kind === 'study', 'Study from the results');
    ok((await page()).total === 47, 'the results of a quiz offer Study the map for the same map');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.geo-hub');
    ok((await geo()).game === null, 'Esc goes back to the Geography page');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
  }
}
// Back to the Geography page from a game.
async function to(win) {
  await win.keyboard.press('Escape');
  await win.waitForSelector('.geo-hub');
}

// ------------------------------------------------------------------ 3c. the Archive
async function archive() {
  console.log('The Archive: putting folders and decks away');
  let app = await launch({ env: { CADENCE_TEST_LIBRARY: '1' } });
  const dir = app.userData;
  try {
    let { win } = app;
    await waitFor(async () => (await data(win)).libraryAdded?.german, 'the German decks to be added');
    await commit(win, (d) => {
      d.decks.push({ id: 'loose', title: 'Loose deck', color: 1, cards: [{ id: 'l1', term: 'Zebrastreifen', def: 'crosswalk' }], createdAt: 1 });
      d.folders.push({ id: 'mine', title: 'My folder', color: 2, createdAt: 1 });
      d.decks.push({ id: 'inmine', title: 'In my folder', color: 3, folder: 'mine', cards: [{ id: 'm1', term: 'Quokka', def: 'a small wallaby' }], createdAt: 1 });
      d.decks.push({ id: 'inmine2', title: 'Also in my folder', color: 4, folder: 'mine', cards: [{ id: 'm2', term: 'Wombat', def: 'a burrowing marsupial' }], createdAt: 1 });
    });
    await go(win, 'cards');
    await win.waitForSelector('[data-open-folder="lib-german"]');
    ok(!(await win.$('[data-open-archive]')), 'with nothing archived there’s no Archive link');

    // Archive the German folder from its menu.
    await win.click('[data-open-folder="lib-german"]');
    await win.waitForSelector('.fc-folder-page');
    await win.click('[data-folder-menu]');
    await win.click('.menu button:has-text("Archive folder")');
    await win.waitForSelector('.fc-page [data-open-geo]');
    let d = await data(win);
    const german = d.decks.filter((x) => x.library === 'german');
    ok(d.folders.find((f) => f.id === 'lib-german').archived > 0 && german.length === 12 && german.every((x) => x.folder === 'lib-german'), 'Archive folder marks it archived and keeps all 12 decks in it');
    ok(!(await win.$('[data-open-folder="lib-german"]')) && !(await win.$('[data-open-set^="lib-de-"]')), 'Study no longer shows the German folder or its decks');
    ok(await win.$eval('[data-open-archive]', (e) => /1 folder/.test(e.textContent)), 'an Archive link at the bottom says what’s in it');
    await shot(win, 'archive-study');

    // Archive a loose deck from its menu.
    await win.click('[data-open-set="loose"]');
    await win.waitForSelector('.fc-set-page');
    await win.click('[data-set-menu]');
    await win.click('.menu button:has-text("Archive deck")');
    await win.waitForSelector('.fc-page [data-open-geo]');
    ok((await data(win)).decks.find((x) => x.id === 'loose').archived > 0 && !(await win.$('[data-open-set="loose"]')), 'Archive deck takes a loose deck out of Study');
    ok(await win.$eval('[data-open-archive]', (e) => /1 folder, 1 deck/.test(e.textContent)), 'the link counts 1 folder, 1 deck');

    // A deck archived inside a folder that's still in Study.
    await win.click('[data-open-folder="mine"]');
    await win.waitForSelector('.fc-folder-page');
    await win.click('[data-open-set="inmine"]');
    await win.waitForSelector('.fc-set-page');
    await win.click('[data-set-menu]');
    await win.click('.menu button:has-text("Archive deck")');
    await win.waitForSelector('.fc-folder-page');
    ok(!(await win.$('[data-open-set="inmine"]')) && (await win.$('[data-open-set="inmine2"]')), 'archiving a deck in a folder goes back to the folder, without it');
    ok(await win.$eval('.fc-folder-page [data-open-archive]', (e) => /1 archived deck/.test(e.textContent)), 'the folder says it has 1 archived deck');

    // Searching Study skips the Archive.
    await toList(win);
    ok(await win.$eval('[data-open-folder="mine"] .fc-set-meta', (e) => e.textContent.startsWith('1 deck ')), 'the folder’s tile in Study counts only the deck it shows');
    await win.fill('[data-study-search]', 'Zebrastreifen');
    await sleep(600);
    ok(!(await win.$$eval('.fc-hit', (els) => els.some((e) => e.dataset.hitDeck === 'loose'))), 'Study’s search leaves out archived decks');
    await win.fill('[data-study-search]', '');

    // The Archive page.
    await win.click('[data-open-archive]');
    await win.waitForSelector('.fc-archive-page');
    ok((await win.$('.fc-archive-page [data-open-folder="lib-german"]')) && (await win.$('.fc-archive-page [data-open-set="loose"]')) && (await win.$('.fc-archive-page [data-open-set="inmine"]')), 'the Archive lists the German folder and both archived decks');
    await shot(win, 'archive-page');
    await win.fill('[data-study-search]', 'Zebrastreifen');
    await win.waitForSelector('.fc-hit');
    ok(await win.$$eval('.fc-hit', (els) => els.length > 0 && els.every((e) => e.dataset.hitDeck === 'loose')), 'the Archive’s search finds what’s archived');
    await win.fill('[data-study-search]', '');
    // Open an archived folder and a deck in it; Back returns to the Archive.
    await win.click('[data-open-folder="lib-german"]');
    await win.waitForSelector('.fc-folder-page .fc-archive-note');
    ok((await win.$$('.fc-folder-page [data-open-set^="lib-de-"]')).length === 12, 'an archived folder opens with all its decks and an “in the Archive” note');
    await win.click('[data-open-set="lib-de-a1-basics"], .fc-folder-page [data-open-set^="lib-de-"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    ok(true, 'its decks open and work as usual');
    await win.click('.fc-set-page [data-back]');
    await win.waitForSelector('.fc-folder-page');
    await win.click('.fc-folder-page [data-back]');
    await win.waitForSelector('.fc-archive-page');
    ok(true, 'Back from an archived folder goes to the Archive');
    await win.click('.fc-archive-page [data-open-set="loose"]');
    await win.waitForSelector('.fc-set-page .fc-archive-note [data-unarchive-deck]');
    ok(true, 'an archived deck says it’s in the Archive, with Unarchive');
    await win.click('.fc-set-page [data-back]');
    await win.waitForSelector('.fc-archive-page');
    ok(true, 'and from an archived deck, too');

    // Restart: the Archive is kept.
    await T(win, 'saveNow');
    await app.close({ keep: true });
    app = await launch({ userData: dir, env: { CADENCE_TEST_LIBRARY: '1' } });
    win = app.win;
    await sleep(800);
    d = await data(win);
    ok(d.folders.find((f) => f.id === 'lib-german').archived > 0 && d.decks.find((x) => x.id === 'loose').archived > 0 && d.decks.find((x) => x.id === 'inmine').archived > 0, 'after a restart everything archived stays archived');
    ok(d.decks.filter((x) => x.library === 'german').every((x) => x.folder === 'lib-german'), 'and the German decks are still in their folder');
    await go(win, 'cards');
    await win.waitForSelector('[data-open-archive]');
    ok(!(await win.$('[data-open-folder="lib-german"]')), 'Study still hides the German folder');

    // Unarchive.
    await win.click('[data-open-archive]');
    await win.waitForSelector('.fc-archive-page');
    await win.click('[data-open-folder="lib-german"]');
    await win.waitForSelector('.fc-archive-note [data-unarchive-folder]');
    await win.click('[data-unarchive-folder]');
    await waitFor(async () => !(await data(win)).folders.find((f) => f.id === 'lib-german').archived, 'unarchiving');
    ok(true, 'Unarchive on the folder’s note brings it back');
    await toList(win);
    ok(await win.$('[data-open-folder="lib-german"]'), 'and it’s in Study again');
    await win.click('[data-open-archive]');
    await win.waitForSelector('.fc-archive-page');
    await win.click('.fc-archive-page [data-open-set="loose"]');
    await win.waitForSelector('.fc-set-page');
    await win.click('[data-set-menu]');
    await win.click('.menu button:has-text("Unarchive")');
    await waitFor(async () => !(await data(win)).decks.find((x) => x.id === 'loose').archived, 'unarchiving the deck');
    ok(true, 'Unarchive in a deck’s menu brings it back');
    // Undo works on archiving.
    await toList(win);
    await win.click('[data-open-folder="mine"]');
    await win.waitForSelector('.fc-folder-page');
    await win.click('[data-folder-menu]');
    await win.click('.menu button:has-text("Archive folder")');
    await win.waitForSelector('.fc-page [data-open-geo]');
    await win.click('#toast .toast-btn');
    await waitFor(async () => !(await data(win)).folders.find((f) => f.id === 'mine').archived, 'undo');
    ok(true, 'Undo takes an archive back');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
    await removeDir(dir);
  }
}

// ------------------------------------------------------------------ 4. Japanese
async function japanese() {
  console.log('Japanese: a path for a new learner, kanji, the guide and writing');
  const log = path.join(os.tmpdir(), `cadence-e2e-piper-ja-${process.pid}.log`);
  fs.rmSync(log, { force: true });
  const app = await launch({ env: { CADENCE_TEST_LIBRARY: '1', CADENCE_TTS_ENGINE: ENGINE, FAKE_PIPER_LOG: log } });
  const { win } = app;
  const LIB = path.join(ROOT, 'ui', 'renderer', 'library');
  const libFile = (key) => JSON.parse(fs.readFileSync(path.join(LIB, 'japanese', key + '.json'), 'utf8')).cards;
  const sesQ = async () => { const s = await T(win, 'fcSession'); return s && s.q && !s.answered ? s.q : null; };
  const ses = () => T(win, 'fcSession');
  // Draw on the open writing pad once its stroke data has loaded.
  const trace = (o) => waitFor(async () => { const r = await T(win, 'writeTrace', o); return r && (r.verdicts.length || r.finished) ? r : null; }, 'the stroke data to load');
  const answerRight = async () => {
    const q = await sesQ();
    if (q.type === 'choice') await win.keyboard.press(String(q.options.findIndex((o) => o.key === q.answerKey) + 1));
    else { await win.fill('[data-answer]', q.answer); await win.press('[data-answer]', 'Enter'); }
    return q;
  };
  try {
    await waitFor(async () => (await data(win)).libraryAdded?.japanese, 'the Japanese decks to be added');
    const d = await data(win);
    const ja = d.decks.filter((x) => x.folder === 'lib-japanese');
    const index = JSON.parse(fs.readFileSync(path.join(LIB, 'japanese.json'), 'utf8'));
    ok(d.folders.some((f) => f.id === 'lib-japanese' && f.title === 'Japanese'), 'the Japanese folder is added on first start, next to German');
    ok(ja.length === 16 && index.decks.length === 16 && ja.every((x) => x.lang === 'ja'), `16 Japanese decks are in it (${ja.length}), all read aloud in Japanese`);
    ok(index.decks.map((x) => x.title).every((t, i) => t.startsWith(`Japanese ${i + 1} · `)), 'the decks are numbered as one path: ' + index.decks.slice(0, 5).map((x) => x.title.replace('Japanese ', '')).join(', ') + ', …');

    // Kanji: all the jōyō kanji, in school order.
    const kanji = ja.find((x) => x.id === 'lib-ja-kanji');
    const kf = libFile('ja-kanji');
    ok(kanji && kanji.cards.length === 2136 && kf.length === 2136 && new Set(kf.map((c) => c.term)).size === 2136, 'the Kanji deck has all 2,136 jōyō (daily-use) kanji, once each');
    const jaDecks = d.decks.filter((x) => x.library === 'japanese');
    const hira = JSON.parse(fs.readFileSync(path.join(ROOT, 'ui', 'renderer', 'library', 'japanese', 'ja-hiragana.json'), 'utf8'));
    const hc = hira.cards || hira;
    ok(jaDecks.every((x) => new Set(x.cards.map((c) => c.id)).size === x.cards.length) && ['お', 'を', 'じ', 'ぢ', 'ず', 'づ'].every((k) => hc.some((c) => c.term === k)) && new Set(hc.map((c) => c.id)).size === hc.length,
      'every card has its own id (お and を, じ and ぢ, ず and づ are separate cards)');
    ok(kf[0].term === '日' && kf.slice(0, 80).every((c) => c.note.includes('school grade 1')) && kf.slice(1026).every((c) => c.note.includes('secondary school')), 'they come in school order: grade 1 (日 first) through grade 6, then secondary school');
    ok(kf.every((c) => c.def && /\d+ strokes?/.test(c.note) && /On:|Kun:/.test(c.note)) && kf.filter((c) => c.exRb).length >= 2100, 'each has its meaning, readings and stroke count, and nearly all a common word that uses it');
    const strokes = JSON.parse(fs.readFileSync(path.join(LIB, 'strokes.json'), 'utf8'));
    ok(kf.every((c) => strokes[c.term]) && libFile('ja-hiragana').every((c) => [...c.term].every((ch) => strokes[ch])), 'every kanji and kana has its stroke order for the writing pad');
    const all = fs.readdirSync(path.join(LIB, 'japanese')).map((f) => fs.readFileSync(path.join(LIB, 'japanese', f), 'utf8')).join('');
    ok(!/"(rom|exRom)":/.test(all), 'no deck carries romaji: Japanese is shown in kana and kanji with furigana');
    ok(['n5', 'n4', 'n3', 'n2'].every((l) => libFile(`ja-excerpts-${l}`).length >= 100 && libFile(`ja-excerpts-${l}`).every((c) => c.rb && !/[一-鿿]/.test(c.rb.replace(/\[[^\]]*\]/g, '')))), 'reading decks N5 to N2 have at least 100 texts each, with furigana on every kanji');

    // The folder page: the path in order and the Guide.
    await go(win, 'cards');
    await win.waitForSelector('[data-open-folder="lib-japanese"]');
    await win.click('[data-open-folder="lib-japanese"]');
    await win.waitForSelector('.fc-folder-page .guide-tile[data-guide]');
    const order = await win.$$eval('.fc-folder-page [data-open-set]', (els) => els.map((e) => e.dataset.openSet));
    ok(order.slice(0, 4).join() === 'lib-ja-hiragana,lib-ja-katakana,lib-ja-kanji,lib-ja-words-1000', 'the folder lists the path in order: hiragana, katakana, kanji, the first 1,000 words, …');
    ok(true, 'and has a Guide tile');
    await shot(win, 'ja-folder');
    await win.click('.guide-tile[data-guide]');
    await win.waitForSelector('.guide-sec');
    const nSec = (await win.$$('.guide-sec')).length, nRuby = (await win.$$('.guide ruby')).length;
    ok(nSec === 15 && (await win.$('#g-more .guide-links')) && nRuby > 200, `the guide has its 14 sections and a list of more guides, with furigana throughout (${nRuby} words with furigana)`);
    const guideText = await win.$eval('.guide', (e) => e.textContent);
    ok(!(await win.$('.g-ex .g-rom')) && !/romaji/i.test(guideText), 'its examples show Japanese and English only (no romaji)');
    ok(guideText.includes('3 Kanji') && guideText.includes('2,136'), 'it starts with the path, kanji included');
    await win.click('.guide [data-toc]');
    await win.click('.guide-links a[data-ext]');
    await waitFor(async () => /^https?:\/\//.test((await app.hook('lastUrl')) || ''), 'the link to open');
    ok(true, `a guide link opens in the browser (${await app.hook('lastUrl')})`);
    await shot(win, 'ja-guide');
    await win.click('.guide-page [data-back], [data-back]');
    await win.waitForSelector('.fc-folder-page');

    // The kanji deck: plain Japanese, no romaji switch.
    await win.click('[data-open-set="lib-ja-kanji"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    ok((await win.$eval('.fc-row .fc-term', (e) => e.textContent)).includes('日') && (await win.$$('.fc-row .fc-ex ruby')).length > 0, 'the kanji deck opens on 日, with its example word in furigana');
    ok(!(await win.$('[data-romaji], .ja-tog, .ja-r')), 'there is no romaji switch anywhere');
    await shot(win, 'ja-kanji-deck');

    // Learn: Mixed asks a new kanji as multiple choice, with no pad after it.
    await win.click('[data-learn]');
    let q = await waitFor(sesQ, 'the first question');
    ok(q.prompt === '日' && q.type === 'choice', `Mixed asks the meaning of a new kanji first, as multiple choice (${q.answer})`);
    await answerRight();
    await sleep(300);
    ok(!(await win.$('.learn-writing, [data-write-skip]')), 'and a right answer no longer opens a writing step after it');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-set-page');

    // Learn options: Writing is a question type, Mixed explains it; there is no separate Writing option.
    await win.click('[data-learn-options]');
    const m = win.locator('.modal').last();
    ok(await m.locator('[name=questions]').count() === 5 && await m.locator('[name=questions][value=write]').count() === 1
      && (await m.locator('label.style-opt:has([value=write]) b').textContent()) === 'Writing', 'Questions offer Writing as its own question type');
    ok((await m.locator('label.style-opt:has([value=mixed]) small').textContent()).includes('write them by hand') && !(await m.locator('[name=write]').count()), 'Mixed says it moves on to writing; the old “Writing” option is gone');
    await shot(win, 'ja-learn-options');
    await m.locator('[name=questions][value=write]').check();
    await m.locator('.btn.primary').click();
    await waitFor(async () => (await data(win)).decks.find((x) => x.id === 'lib-ja-kanji')?.learn?.questions === 'write', 'the style to be saved');
    ok((await win.$eval('[data-learn] .sm-style', (e) => e.textContent)).startsWith('Writing'), 'the Learn tile says Writing');

    // A Writing question: the meaning is the prompt; write the kanji on the pad.
    await win.click('[data-learn]');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'write' && x; }, 'a writing question');
    ok(q.answer === '日' && q.promptLabel === 'Meaning' && q.prompt.length > 0 && (await win.$eval('.learn-tag', (e) => e.textContent)) === 'Write it', `it shows the meaning (“${q.prompt}”) and asks you to write it`);
    ok((await win.$eval('.learn-writing .lwr-head', (e) => e.textContent)).includes('kanji') && (await win.$eval('[data-write-level]', (e) => e.dataset.writeLevel)) === '1'
      && (await win.$eval('.lwr-copy', (e) => e.textContent)) === '日' && (await win.$eval('.learn-writing .lwr-head b', (e) => e.textContent)) === 'Copy it', '日 has been seen once, so it’s copied: the kanji is shown next to the pad (level 2 of 3)');
    ok(await win.$eval('[data-w-outline]', (e) => e.getAttribute('aria-pressed')) === 'false' && (await win.$$eval('.wpad-chip', (els) => els.map((e) => e.textContent).join(''))) === '', 'with no outline on the pad, and the boxes above it stay empty until it’s written');
    await win.waitForSelector('.learn-writing canvas');
    await shot(win, 'ja-learn-write');
    let tr = await trace({ jitter: 1.5 });
    ok(tr.finished && tr.misses === 0 && tr.helped === 0 && tr.verdicts.length === 4, `writing its 4 strokes in order, with a shaky hand, finishes it with no misses (${JSON.stringify(tr)})`);
    let s = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the writing to be graded');
    ok(s.log[s.log.length - 1].correct === true && s.log[s.log.length - 1].given === 'Written', 'and it counts as a right answer');
    await waitFor(async () => (await data(win)).decks.find((x) => x.id === 'lib-ja-kanji').cards.find((c) => c.id === q.cardId)?.right >= 2, 'the card to move up');
    ok(true, 'the card moves up a stage');
    await shot(win, 'ja-learn-written');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.cardId !== s.q?.cardId && x.type === 'write' && x; }, 'the next question', 5000);
    ok((await win.$eval('[data-write-level]', (e) => e.dataset.writeLevel)) === '0' && (await win.$eval('[data-w-outline]', (e) => e.getAttribute('aria-pressed'))) === 'true'
      && !(await win.$('.lwr-copy, [data-peek]')) && !(await win.$eval('.learn-card', (e, a) => e.textContent.includes(a), q.answer)), `a new kanji (${q.answer}) is traced over its outline (level 1), and isn’t written out as text`);
    await shot(win, 'ja-learn-trace');
    tr = await trace({ jitter: 1, wrong: 0, times: 1 });
    ok(tr.finished && tr.verdicts[0] === 'miss' && tr.helped === 0, `a stroke drawn backwards is caught (${q.answer}); drawing it again the right way carries on`);
    s = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'one slip to be graded');
    ok(s.log[s.log.length - 1].correct === true, 'and one slip still counts as right');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.cardId !== s.q?.cardId && x.type === 'write' && x; }, 'the third question', 5000);
    tr = await trace({ jitter: 1, wrong: 0, times: 3 });
    ok(tr.helped === 1, 'missing the same stroke three times shows it');
    s = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the writing to need help');
    const last = s.log[s.log.length - 1];
    ok(last.correct === false && last.given === 'Writing needed help' && s.queue.filter((x) => x === last.cardId).length === 2, 'a kanji that needed help counts as missed and comes back later in the round');
    ok((await win.$eval('.learn-fb', (e) => e.textContent)).includes('needed help') && (await win.$eval('.lw-answer', (e) => e.textContent)).includes(q.answer), 'and the answer is shown');
    await shot(win, 'ja-learn-help');
    await win.click('[data-override]');
    s = await waitFor(async () => { const x = await ses(); return x.log[x.log.length - 1].correct && x; }, '“I wrote it right”');
    ok(s.queue.filter((x) => x === last.cardId).length === 1, '“I wrote it right” overrides it, and the card no longer comes back');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'write' && x; }, 'the fourth question', 5000);
    await win.click('.learn-writing [data-dont-know]');
    s = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'don’t know');
    ok(s.log[s.log.length - 1].correct === false && (await win.$eval('.lw-answer', (e) => e.textContent)).includes(q.answer), '“Don’t know” shows the kanji and counts it as missed');
    await win.keyboard.press('Escape');
    await sleep(300);
    // Back to Mixed for the rest.
    await commit(win, (d) => { const x = d.decks.find((y) => y.id === 'lib-ja-kanji'); x.learn.questions = 'mixed'; });

    // Mixed: once a card is past new, it's asked as writing (traced over an outline at stage 1).
    await commit(win, (d) => { const x = d.decks.find((y) => y.id === 'lib-ja-kanji'); for (const c of x.cards) Object.assign(c, { stage: 1, level: -1, due: null }); });
    await win.click('[data-learn]');
    q = await waitFor(sesQ, 'a Mixed question on a card being learned');
    ok(q.type === 'write' && await win.locator('.learn-writing canvas').count() > 0 && (await win.$eval('[data-write-level]', (e) => e.dataset.writeLevel)) === '0', 'Mixed asks a card you’re learning as writing, starting with tracing');
    await win.keyboard.press('Escape');
    await sleep(300);

    // From memory (a review in Mixed): nothing but the pad and a Peek.
    await commit(win, (d) => { const x = d.decks.find((y) => y.id === 'lib-ja-kanji'); for (const c of x.cards) Object.assign(c, { stage: 3, level: 0, due: '2000-01-01' }); });
    await win.click('[data-learn]');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'write' && x; }, 'a review to write from memory');
    ok((await win.$eval('[data-write-level]', (e) => e.dataset.writeLevel)) === '2' && (await win.$eval('.learn-writing .lwr-head b', (e) => e.textContent)) === 'From memory'
      && !(await win.$('[data-w-outline], [data-w-anim], [data-w-hint], .lwr-copy')) && await win.$eval('[data-peek-target]', (e) => e.hidden), 'a review is written from memory: no outline, stroke order or hint, and the character is hidden (level 3)');
    await shot(win, 'ja-learn-memory');
    await win.click('[data-peek]');
    ok(!(await win.$eval('[data-peek-target]', (e) => e.hidden)) && (await win.$eval('[data-peek-target]', (e) => e.textContent)) === q.answer, 'Peek shows it');
    await shot(win, 'ja-learn-peek');
    await waitFor(async () => win.$eval('[data-peek-target]', (e) => e.hidden), 'the peek to end', 4000);
    ok(true, 'for a moment only');
    tr = await trace({ jitter: 1 });
    s = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the peeked writing to be graded');
    ok(tr.finished && s.log[s.log.length - 1].correct === false && s.log[s.log.length - 1].given === 'Written after a peek' && await win.locator('[data-override]').count() === 1, `writing it after a peek counts as a miss (it comes back), with “I wrote it right” to overrule that (${JSON.stringify([tr, s.log[s.log.length - 1]])})`);
    await win.keyboard.press('Escape');
    await sleep(300);
    await commit(win, (d) => { const x = d.decks.find((y) => y.id === 'lib-ja-kanji'); for (const c of x.cards) { delete c.stage; delete c.level; delete c.due; } });

    // Flashcards: Write.
    await toList(win);
    await win.click('[data-open-folder="lib-japanese"]');
    await win.click('[data-open-set="lib-ja-hiragana"]');
    await win.waitForSelector('.fc-set-page');
    await win.click('[data-flip]');
    await win.waitForSelector('[data-flip-write]');
    await win.click('[data-flip-write]');
    await win.waitForSelector('.flip-pad canvas');
    tr = await trace({ jitter: 1 });
    ok(tr.finished && tr.misses === 0, 'in Flashcards, Write opens the pad for the card (あ) and checks it');
    await shot(win, 'ja-flip-write');
    await win.keyboard.press('Escape');

    // Settings: the Japanese voice, no romaji option.
    await go(win, 'settings');
    await win.waitForSelector('[data-voice-desc="ja"]');
    ok(!(await win.$('[data-toggle="jaRomaji"]')) && (await win.$('[data-toggle="writeCheck"]')), 'Settings has the Japanese voice and handwriting check, and no romaji option');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
    fs.rmSync(log, { force: true });
  }
}

// ------------------------------------------------------------------ 5. downloading the Japanese voice
// From a local copy of the real files, served on this machine. The engine is unpacked but never run:
// speaking goes through the stand-in engine.
async function voiceInstallJa() {
  const JA_FILES = process.env.JA_TTS_FILES || '';
  if (!JA_FILES || !fs.existsSync(JA_FILES)) {
    console.log('Japanese voice download: skipped (set JA_TTS_FILES to a folder with the real files)');
    return;
  }
  console.log('Downloading the Japanese voice (from a local copy of the real files)');
  const names = ['piper-plus-cpp-windows-x64.zip', 'tsukuyomi-chan-6lang-fp16.onnx', 'config.json'];
  const asked = [];
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.slice(1));
    asked.push(url);
    const f = url.startsWith('ja/') && names.includes(url.slice(3)) ? url.slice(3) : null;
    if (!f) { res.writeHead(404); res.end(); return; }
    const p = path.join(JA_FILES, f);
    res.writeHead(200, { 'Content-Length': fs.statSync(p).size });
    fs.createReadStream(p).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-e2e-tts-'));
  const log = path.join(dir, 'fake.log');
  const app = await launch({ env: { CADENCE_TTS_DIR: dir, CADENCE_TTS_BASE_URL: `http://127.0.0.1:${server.address().port}`, CADENCE_TTS_ENGINE: ENGINE, FAKE_PIPER_LOG: log } });
  const { win } = app;
  try {
    ok((await app.invoke('tts_status', { lang: 'ja' })).installed === false, 'the Japanese voice starts out not downloaded');
    await commit(win, (x) => { x.decks.push({ id: 'jp', title: 'Nihongo', color: 2, lang: 'ja', cards: [{ id: 'c1', term: 'おはよう', def: 'good morning' }], createdAt: 1 }); });
    await go(win, 'cards');
    await win.waitForSelector('[data-open-set="jp"]');
    await win.click('[data-open-set="jp"]');
    await win.click('.fc-row .speak-btn');
    await win.waitForSelector('.tts-modal');
    ok((await win.$eval('.tts-modal', (e) => e.textContent)).includes('Japanese'), 'listening offers to download the Japanese voice');
    await win.click('.tts-modal .btn.primary');
    await waitFor(async () => { const st = await app.invoke('tts_status', { lang: 'ja' }); return st.installed && !st.installing; }, 'the download to finish', 180000);
    ok(names.every((n) => asked.includes('ja/' + n)), 'it fetches the engine, the voice and its config');
    ok(fs.existsSync(path.join(dir, 'ja', 'piper-plus', 'bin', 'piper-plus.exe')) && fs.existsSync(path.join(dir, 'ja', 'tsukuyomi-chan-6lang-fp16.onnx')), 'and unpacks them into their own folder');
    await waitFor(async () => (await app.hook('ttsInfo')).last?.text === 'おはよう', 'the waiting phrase to be spoken');
    ok(fakeLog(log).some((l) => l.text === 'おはよう。' && l.language === 'ja'), 'the phrase that was waiting is read once the voice is ready, as Japanese (with a full stop, so a lone word reads like one)');
    ok(fakeLog(log).some((l) => l.text === 'おはよう。' && l.scale === 1.5), 'at a learner’s pace: the voice is slowed to 1.5× its trained length (it was too fast)');
    await commit(win, (x) => { x.settings.ttsSlow = true; });
    await win.click('.fc-row .speak-btn');
    await waitFor(() => fakeLog(log).some((l) => l.text === 'おはよう。' && l.scale > 1.9), 'slower speech');
    ok(true, `and “Read slowly” slows it further (${fakeLog(log).map((l) => l.scale).join(' → ')})`);
    await commit(win, (x) => { x.settings.ttsSlow = false; });
    ok((await app.invoke('tts_status', { lang: 'de' })).installed === false, 'the German voice is untouched');
    await go(win, 'settings');
    await win.waitForSelector('[data-tts-remove="ja"]');
    await win.click('[data-tts-remove="ja"]');
    await win.click('.modal .btn.danger');
    await waitFor(async () => !(await app.invoke('tts_status', { lang: 'ja' })).installed, 'removal');
    ok(!fs.existsSync(path.join(dir, 'ja', 'piper-plus')), 'Settings → Remove deletes the Japanese voice');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
    server.close();
    await removeDir(dir);
  }
}

// ------------------------------------------------------------------ 6. Spanish
async function spanish() {
  console.log('Spanish: 8,500 words in three tiers, sentences and reading A1–C1, the guide and the voice');
  const log = path.join(os.tmpdir(), `cadence-e2e-piper-es-${process.pid}.log`);
  fs.rmSync(log, { force: true });
  const app = await launch({ env: { CADENCE_TEST_LIBRARY: '1', CADENCE_TTS_ENGINE: ENGINE, FAKE_PIPER_LOG: log } });
  const { win } = app;
  const LIB = path.join(ROOT, 'ui', 'renderer', 'library');
  const libFile = (key) => JSON.parse(fs.readFileSync(path.join(LIB, 'spanish', key + '.json'), 'utf8')).cards;
  const sesQ = async () => { const s = await T(win, 'fcSession'); return s && s.q && !s.answered ? s.q : null; };
  const ses = () => T(win, 'fcSession');
  try {
    await waitFor(async () => (await data(win)).libraryAdded?.spanish, 'the Spanish decks to be added');
    const d = await data(win);
    const es = d.decks.filter((x) => x.folder === 'lib-spanish');
    const index = JSON.parse(fs.readFileSync(path.join(LIB, 'spanish.json'), 'utf8'));
    ok(d.folders.some((f) => f.id === 'lib-spanish' && f.title === 'Spanish') && d.libraryAdded?.german && d.libraryAdded?.japanese, 'the Spanish folder is added on first start, next to German and Japanese');
    ok(es.length === 13 && index.decks.length === 13 && es.every((x) => x.lang === 'es'), `13 Spanish decks are in it (${es.length}), all read aloud in Spanish`);
    ok(index.decks.map((x) => x.key).join() === 'es-words-1,es-sentences-a1,es-excerpts-a1,es-words-2,es-sentences-a2,es-excerpts-a2,es-words-3,es-sentences-b1,es-excerpts-b1,es-sentences-b2,es-excerpts-b2,es-sentences-c1,es-excerpts-c1'
      && index.decks.every((x, i) => x.title.startsWith(`Spanish ${i + 1} · `)), 'the decks are numbered as one path: words, then sentences and reading at each level');
    ok(es.every((x) => new Set(x.cards.map((c) => c.id)).size === x.cards.length), 'every card has its own id');

    // The three word tiers: 1,000, then the next 2,500, then the next 5,000.
    const w = [1, 2, 3].map((n) => libFile(`es-words-${n}`));
    ok(w[0].length === 1000 && w[1].length === 2500 && w[2].length === 5000, 'the word decks hold the 1,000 most common words, then the next 2,500, then the next 5,000');
    const allW = w.flat();
    ok(new Set(allW.map((c) => c.id)).size === 8500, 'with no word in two tiers (8,500 different words)');
    ok(w[0].slice(0, 12).map((c) => c.term).join(' ').startsWith('el de que en y a ser un '), `most common first: ${w[0].slice(0, 9).map((c) => c.term).join(', ')}, …`);
    const nouns = allW.filter((c) => /^noun/.test(c.note || ''));
    ok(nouns.length > 3000 && nouns.filter((c) => /^(el|la|los|las|el\/la) /.test(c.term)).length / nouns.length > 0.99, `nouns come with el or la (el/la for either; months without) (${nouns.length} nouns)`);
    ok(w[0].find((c) => c.id === 'es-agua')?.term === 'el agua' && /feminine/.test(w[0].find((c) => c.id === 'es-agua').note), 'agua is “el agua”, marked feminine');
    const verbs = allW.filter((c) => /^verb/.test(c.note || ''));
    const note = (id) => allW.find((c) => c.id === id)?.note || '';
    ok(note('es-hablar').startsWith('verb, regular -ar') && /irregular: yo tengo, yo tuve/.test(note('es-tener')) && /stem-changing e → ie: yo pienso/.test(note('es-pensar')) && /spelling: yo busqué/.test(note('es-buscar')),
      'verbs say regular (hablar), irregular with the yo forms (tengo, tuve), stem-changing (pienso) or spelling-only (busqué)');
    ok(verbs.length > 1200 && allW.every((c) => c.def && c.note), `every word has a meaning and a note (${verbs.length} verbs)`);
    const withEx = allW.filter((c) => c.ex && c.exT);
    ok(withEx.length > 6500 && w[0].filter((c) => c.ex).length > 950, `nearly every word has an example sentence with its English (${withEx.length})`);
    // Sentences and reading.
    const avg = (cs) => cs.reduce((n, c) => n + c.term.split(/\s+/).length, 0) / cs.length;
    const lv = ['a1', 'a2', 'b1', 'b2', 'c1'];
    const sents = lv.map((l) => libFile(`es-sentences-${l}`)), reads = lv.map((l) => libFile(`es-excerpts-${l}`));
    ok(sents.every((s) => s.length === 400 && s.every((c) => c.term && c.def)) && avg(sents[0]) < avg(sents[2]) && avg(sents[2]) < avg(sents[4]), `400 sentences at each of the five levels, getting longer (${sents.map((s) => avg(s).toFixed(1)).join(', ')} words)`);
    ok(reads.every((r) => r.length >= 100 && r.every((c) => c.term && c.def)) && avg(reads[0]) < avg(reads[2]) && avg(reads[2]) < avg(reads[4]), `and at least 100 reading texts at each level (${reads.map((r) => r.length).join(', ')}), longer as they go`);

    // The folder page, the guide.
    await go(win, 'cards');
    await win.waitForSelector('[data-open-folder="lib-spanish"]');
    await win.click('[data-open-folder="lib-spanish"]');
    await win.waitForSelector('.fc-folder-page .guide-tile[data-guide]');
    const order = await win.$$eval('.fc-folder-page [data-open-set]', (els) => els.map((e) => e.dataset.openSet));
    ok(order.slice(0, 3).join() === 'lib-es-words-1,lib-es-sentences-a1,lib-es-excerpts-a1', 'the folder lists the path in order, with a Guide tile');
    await shot(win, 'es-folder');
    await win.click('.guide-tile[data-guide]');
    await win.waitForSelector('.guide-sec');
    const nSec = (await win.$$('.guide-sec')).length, nRules = (await win.$$('.g-rule')).length;
    ok(nSec === 19 && nRules === 56 && (await win.$$('.guide-links li')).length >= 10, `the guide has 18 sections, 56 numbered grammar rules and a list of more guides (${nSec - 1}, ${nRules})`);
    const gt = await win.$eval('.guide', (e) => e.textContent);
    ok(['ser', 'estar', 'preterite', 'subjunctive', 'Por and para', 'gustar'].every((k) => gt.includes(k)), 'it covers sounds, stress, gender, ser and estar, the past tenses, the subjunctive, gustar, por and para');
    await shot(win, 'es-guide');
    const say = await win.$eval('.guide .g-ex .speak-btn', (e) => e.dataset.speak);
    await win.click('.guide .g-ex .speak-btn');
    await waitFor(() => fakeLog(log).some((l) => l.text === say), 'an example to be read');
    ok(fakeLog(log).some((l) => l.text === say && l.model === 'es_MX-claude-high.onnx' && !l.language), `its examples are read aloud with the Spanish voice (“${say}”)`);
    await win.click('.guide-links a[data-ext]');
    await waitFor(async () => /^https?:\/\//.test((await app.hook('lastUrl')) || ''), 'the link to open');
    ok(true, `a source link opens in the browser (${await app.hook('lastUrl')})`);
    await win.click('.guide-page [data-back], [data-back]');
    await win.waitForSelector('.fc-folder-page');

    // The first word deck.
    await win.click('[data-open-set="lib-es-words-1"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    ok((await win.$eval('.fc-row .fc-term', (e) => e.textContent)).trim() === 'el' && (await win.$$('.fc-row .fc-ex')).length > 0, 'the first deck opens on “el”, with example sentences shown');
    await shot(win, 'es-words-deck');
    await win.click('[data-learn]');
    let q = await waitFor(sesQ, 'the first question');
    ok(q.type === 'choice' && q.prompt === 'el', 'Learn asks a new word as multiple choice first');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-set-page');
    // Typing a Spanish answer: accents may be left out.
    await commit(win, (x) => { const s = x.decks.find((y) => y.id === 'lib-es-words-1'); s.answerWithTerm = true; s.learn.questions = 'typed'; const i = s.cards.findIndex((c) => c.id === 'es-también'); s.cards.unshift(...s.cards.splice(i, 1)); });
    await win.click('[data-learn]');
    q = await waitFor(sesQ, 'a typed question');
    ok(q.answer === "también" && q.type === "written", `asked for the Spanish (“${q.prompt}”), it’s typed`);
    await win.fill('[data-answer]', 'tambien');
    await win.press('[data-answer]', 'Enter');
    const s = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the answer to be graded');
    ok(s.log[s.log.length - 1].correct === true, '“tambien” without the accent is accepted for también');
    await win.keyboard.press('Escape');

    // Settings and the voice.
    await go(win, 'settings');
    await win.waitForSelector('[data-voice-desc="es"]');
    ok((await win.$eval('[data-voice-desc="es"]', (e) => e.closest('.set-row').textContent)).includes('Spanish voice'), 'Settings lists the Spanish voice');
    ok((await data(win)).voiceAuto?.es === true, 'the Spanish voice is set to download by itself once (here it’s the stand-in engine, so nothing is fetched)');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
    fs.rmSync(log, { force: true });
  }
}

// ------------------------------------------------------------------ 7. the Spanish voice downloads by itself
// From a local copy of the real files, served on this machine. Piper is unpacked but never run.
async function voiceInstallEs() {
  const ES_FILES = process.env.ES_TTS_FILES || '';
  if (!ES_FILES || !PIPER_FILES || !fs.existsSync(ES_FILES) || !fs.existsSync(PIPER_FILES)) {
    console.log('Spanish voice download: skipped (set ES_TTS_FILES and PIPER_FILES to folders with the real files)');
    return;
  }
  console.log('The Spanish voice downloads by itself when the Spanish folder is added');
  const files = { 'piper_windows_amd64.zip': path.join(PIPER_FILES, 'piper.zip'), 'es_MX-claude-high.onnx': path.join(ES_FILES, 'es_MX-claude-high.onnx'), 'es_MX-claude-high.onnx.json': path.join(ES_FILES, 'es_MX-claude-high.onnx.json') };
  const asked = [];
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.slice(1));
    asked.push(url);
    const p = url.startsWith('es/') && files[url.slice(3)];
    if (!p) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Length': fs.statSync(p).size });
    fs.createReadStream(p).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-e2e-tts-'));
  const log = path.join(dir, 'fake.log');
  const env = { CADENCE_TEST_LIBRARY: '1', CADENCE_TTS_DIR: dir, CADENCE_TTS_BASE_URL: `http://127.0.0.1:${server.address().port}`, CADENCE_TTS_ENGINE: ENGINE, FAKE_PIPER_LOG: log };
  let app = await launch({ env });
  const userData = app.userData;
  try {
    await waitFor(async () => (await data(app.win)).libraryAdded?.spanish, 'the Spanish decks to be added');
    await waitFor(async () => (await app.invoke('tts_status', { lang: 'es' })).installing || (await app.invoke('tts_status', { lang: 'es' })).installed, 'the download to start', 20000);
    ok(true, 'with nothing clicked, the Spanish voice starts downloading in the background');
    const note = await waitFor(() => app.win.evaluate(() => { const t = document.querySelector('#toast.show'); return t && /Spanish voice/.test(t.textContent) && t.textContent; }), 'a note about the voice');
    ok(true, `a note says so (“${note}”)`);
    await shot(app.win, 'es-voice-auto');
    await waitFor(async () => { const st = await app.invoke('tts_status', { lang: 'es' }); return st.installed && !st.installing; }, 'the download to finish', 180000);
    ok(Object.keys(files).every((n) => asked.includes('es/' + n)) && !asked.some((u) => !u.startsWith('es/') && !u.startsWith('zh/')), 'it fetches Piper and the Mexican Spanish voice (and, for the Chinese folder, asks for the Chinese voice, which this server doesn’t have)');
    ok(fs.existsSync(path.join(dir, 'es', 'piper', 'piper.exe')) && fs.existsSync(path.join(dir, 'es', 'es_MX-claude-high.onnx')) && !fs.existsSync(path.join(dir, 'es', 'piper_windows_amd64.zip')), 'and unpacks them into their own folder');
    ok(!(await app.invoke('tts_status', { lang: 'de' })).installed && !(await app.invoke('tts_status', { lang: 'ja' })).installed, 'the German and Japanese voices are left alone');
    await go(app.win, 'cards');
    await app.win.waitForSelector('[data-open-folder="lib-spanish"]');
    await app.win.click('[data-open-folder="lib-spanish"]');
    await app.win.click('[data-open-set="lib-es-words-1"]');
    await app.win.waitForSelector('.fc-row .speak-btn');
    await app.win.click('.fc-row .speak-btn');
    await waitFor(() => fakeLog(log).some((l) => l.text === 'el'), 'the word to be read');
    ok(fakeLog(log).some((l) => l.text === 'el' && l.model === 'es_MX-claude-high.onnx'), 'a word is read with the Spanish voice, with no download prompt');
    // Removed in Settings, it isn't fetched again on the next start.
    await go(app.win, 'settings');
    await app.win.waitForSelector('[data-tts-remove="es"]');
    await app.win.click('[data-tts-remove="es"]');
    await app.win.click('.modal .btn.danger');
    await waitFor(async () => !(await app.invoke('tts_status', { lang: 'es' })).installed, 'removal');
    await T(app.win, 'saveNow');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
    await app.close({ keep: true });
    asked.length = 0;
    app = await launch({ userData, env });
    await sleep(3000);
    ok(asked.length === 0 && !(await app.invoke('tts_status', { lang: 'es' })).installing, 'after Settings → Remove, the next start doesn’t download it again');
  } finally {
    await app.close();
    server.close();
    await removeDir(dir);
    if (fs.existsSync(userData)) await removeDir(userData);
  }
}

// ------------------------------------------------------------------ 8. Mandarin Chinese
async function chinese() {
  console.log('Mandarin Chinese: pinyin and tones, characters, the HSK 1 to 7–9 words, sentences and reading, the pinyin switch and converter, the upgrade from the old decks');
  const log = path.join(os.tmpdir(), `cadence-e2e-piper-zh-${process.pid}.log`);
  fs.rmSync(log, { force: true });
  const env = { CADENCE_TEST_LIBRARY: '1', CADENCE_TTS_ENGINE: ENGINE, FAKE_PIPER_LOG: log };
  let app = await launch({ env });
  let win = app.win;
  const userData = app.userData;
  const LIB = path.join(ROOT, 'ui', 'renderer', 'library');
  const libFile = (key) => JSON.parse(fs.readFileSync(path.join(LIB, 'chinese', key + '.json'), 'utf8')).cards;
  const sesQ = async () => { const s = await T(win, 'fcSession'); return s && s.q && !s.answered ? s.q : null; };
  const ses = () => T(win, 'fcSession');
  const deck = async (id) => (await data(win)).decks.find((x) => x.id === id);
  const han = (s) => [...s].filter((c) => /[〇㐀-鿿]/.test(c));
  try {
    await waitFor(async () => (await data(win)).libraryAdded?.chinese, 'the Chinese decks to be added');
    const d = await data(win);
    const zh = d.decks.filter((x) => x.folder === 'lib-chinese');
    const index = JSON.parse(fs.readFileSync(path.join(LIB, 'chinese.json'), 'utf8'));
    ok(d.folders.some((f) => f.id === 'lib-chinese' && f.title === 'Mandarin Chinese') && d.libraryAdded?.german && d.libraryAdded?.japanese && d.libraryAdded?.spanish, 'the Mandarin Chinese folder is added on first start, next to German, Japanese and Spanish');
    ok(zh.length === 37 && index.decks.length === 37 && zh.every((x) => x.lang === 'zh'), `37 Chinese decks are in it (${zh.length}), all read aloud in Chinese`);
    const KEYS = 'zh-sounds,zh-hanzi,zh-words-hsk1,zh-words-hsk2,zh-sentences-hsk2,zh-excerpts-hsk2,zh-words-hsk3,zh-sentences-hsk3,zh-excerpts-hsk3,zh-words-hsk4,zh-sentences-hsk4,zh-excerpts-hsk4,zh-words-hsk5,zh-sentences-hsk5,zh-excerpts-hsk5,zh-words-hsk6,zh-sentences-hsk6,zh-excerpts-hsk6,zh-words-hsk7,zh-sentences-hsk7,zh-excerpts-hsk7,zh-topics,zh-idioms,zh-tones,zh-measure,zh-radicals,zh-grammar,zh-dictation-hsk2,zh-dictation-hsk3,zh-dictation-hsk4,zh-dictation-hsk5,zh-dictation-hsk6,zh-dictation-hsk7,zh-speakers-hsk1-4,zh-speakers-hsk5-6,zh-speakers-hsk7,zh-numbers';
    const NEW_KEYS = 'zh-tones,zh-measure,zh-radicals,zh-grammar,zh-dictation-hsk2,zh-dictation-hsk3,zh-dictation-hsk4,zh-dictation-hsk5,zh-dictation-hsk6,zh-dictation-hsk7,zh-speakers-hsk1-4,zh-speakers-hsk5-6,zh-speakers-hsk7,zh-numbers'.split(',');
    ok(index.decks.map((x) => x.key).join() === KEYS && index.decks.every((x, i) => x.title.startsWith(`Chinese ${i + 1} · `)), 'the decks are numbered as one path: pinyin and tones, characters, then words, sentences and reading at each HSK level, the everyday words by topic and the idioms, then tone pairs, measure words, radicals, grammar, dictation, real speakers and numbers');
    ok(zh.every((x) => new Set(x.cards.map((c) => c.id)).size === x.cards.length), 'every card has its own id');

    // Words: the HSK 3.0 lists as tested from 2026, a deck per level, each with its pinyin.
    const w = [1, 2, 3, 4, 5, 6, 7].map((n) => libFile(`zh-words-hsk${n}`));
    const allW = w.flat();
    const HSK = path.join(ROOT, 'build', '.cache', 'zh', 'hsk', 'newest');
    const lists = [1, 2, 3, 4, 5, 6, 7].map((n) => (fs.existsSync(HSK) ? JSON.parse(fs.readFileSync(path.join(HSK, `${n}.json`), 'utf8')).map((e) => e.simplified) : null));
    ok(w.map((x) => x.length).join() === '295,197,487,972,1547,1684,4876' && new Set(allW.map((c) => c.term)).size === allW.length, `the word decks hold the HSK 1, 2, 3, 4, 5, 6 and 7–9 lists (${w.map((x) => x.length).join(' / ')} words, HSK 1 with 你好 added), no word twice`);
    ok(!lists[0] || w.every((x, i) => x.filter((c) => c.term !== '你好').map((c) => c.term).sort().join() === [...lists[i]].sort().join()), 'each deck is exactly its level’s official list');
    ok(w[0].slice(0, 6).map((c) => c.term).join('') === '的是在了我和' && w[6][0].term !== w[0][0].term, `most used first in each: ${w[0].slice(0, 8).map((c) => c.term).join(' ')} …`);
    ok(['你好', '谢谢', '再见', '对不起', '名字', '中文'].every((t) => w[0].some((c) => c.term === t)) && w[0].findIndex((c) => c.term === '你好') < 30, 'a beginner’s words (你好, 谢谢, 再见, 对不起, 名字, 中文) are in HSK 1, 你好 early');
    ok(['离谱儿', '做主', '把手'].every((t) => !/^(erhua|variant of|see |\(literary\))/.test(allW.find((c) => c.term === t).def)), `a word that only points at another shows that word’s meaning (离谱儿 “${allW.find((c) => c.term === '离谱儿').def}”)`);
    ok(allW.every((c) => c.def && c.py && c.rd && c.rd.split(' ').length === han(c.term).length), 'every word has a meaning and its pinyin, one syllable per character');
    const ni = w[0].find((c) => c.term === '你好'), xie = w[0].find((c) => c.term === '谢谢');
    ok(ni.py === 'nǐhǎo' && xie.py === 'xièxie' && w[0].find((c) => c.term === '人').def.startsWith('person'), `pinyin is written as words, with tone marks (你好 ${ni.py}, 谢谢 ${xie.py})`);
    ok(allW.filter((c) => c.ex && c.exT && c.exPy).length > 6000 && w[0].filter((c) => c.ex).length > 280 && w[3].filter((c) => c.ex).length > 850, `most words up to HSK 6 have an example sentence with its pinyin and English (${w.map((x) => x.filter((c) => c.ex).length).join(' / ')})`);
    ok(allW.every((c) => !c.ex || c.exRd.split(' ').length === han(c.ex).length), 'and every example has a syllable for each character');

    // Characters, sounds, sentences, reading.
    const hz = libFile('zh-hanzi');
    const strokes = JSON.parse(fs.readFileSync(path.join(LIB, 'strokes-zh.json'), 'utf8'));
    ok(hz.length === 2500 && new Set(hz.map((c) => c.term)).size === 2500 && hz[0].term === '的', 'the Characters deck has the 2,500 most used characters, 的 first');
    ok(hz.every((c) => c.def && /\d+ strokes?/.test(c.note) && strokes[c.term]), 'each with its meaning, stroke count and stroke order for the writing pad');
    ok(hz.filter((c) => /gives the meaning/.test(c.note)).length > 1000 && hz.find((c) => c.term === '妈').note.includes('女'), `and how it’s built: 妈 is “${hz.find((c) => c.term === '妈').note.split(' · ').find((x) => x.includes('女'))}”`);
    const snd = libFile('zh-sounds');
    ok(snd.length === 69 && snd.every((c) => c.say && c.def) && snd.filter((c) => c.id.startsWith('zhsound-tone')).length === 5, 'the Pinyin and tones deck has the 4 tones and the light one, every initial and final, and the tone changes, each with a word to hear');
    const lv = ['hsk2', 'hsk3', 'hsk4', 'hsk5', 'hsk6', 'hsk7'];
    const len = (cs) => cs.reduce((n, c) => n + han(c.term).length, 0) / cs.length;
    const sents = lv.map((l) => libFile(`zh-sentences-${l}`)), reads = lv.map((l) => libFile(`zh-excerpts-${l}`));
    ok(sents.every((s) => s.length === 400 && s.every((c) => c.def && c.rd.split(' ').length === han(c.term).length)) && len(sents[0]) < len(sents[5]), `400 sentences at each of the six levels, with pinyin (${sents.map((s) => len(s).toFixed(1)).join(', ')} characters)`);
    ok(reads.every((r) => r.length >= 100 && r.every((c) => c.def && c.rd.split(' ').length === han(c.term).length)) && len(reads[0]) < len(reads[2]) && len(reads[2]) < len(reads[4]) && len(reads[4]) < len(reads[5]), `and at least 100 reading texts at each level (${reads.map((r) => r.length).join(', ')}), longer as they go`);
    const back = reads[1].find((c) => c.term.includes('一会儿就还回来'));
    ok(back && back.py.includes('huán') && reads[0].find((c) => c.term.startsWith('我叫王明')).py.startsWith('wǒ jiào Wáng Míng'), 'readings that depend on the meaning are right (还 huán “give back”), names are capitalised');

    // The folder page and the guide, with the converter.
    await go(win, 'cards');
    await win.waitForSelector('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-folder="lib-chinese"]');
    await win.waitForSelector('.fc-folder-page .guide-tile[data-guide]');
    const order = await win.$$eval('.fc-folder-page [data-open-set]', (els) => els.map((e) => e.dataset.openSet));
    ok(order.join() === KEYS.split(',').map((k) => 'lib-' + k).join(), 'the folder lists the path in order (pinyin and tones first), with a Guide tile');
    await shot(win, 'zh-folder');
    await win.click('.guide-tile[data-guide]');
    await win.waitForSelector('.guide-sec');
    const nSec = (await win.$$('.guide-sec')).length, nRules = (await win.$$('.g-rule')).length, nEx = (await win.$$('.guide .g-ex')).length;
    ok(nSec === 24 && nRules > 80 && nEx >= 40 && (await win.$$('.guide-links li')).length >= 15, `the guide has ${nSec - 1} sections, ${nRules} numbered rules, ${nEx} examples and a list of more guides`);
    const gt = await win.$eval('.guide', (e) => e.textContent);
    ok(['four tones', 'measure word', '把', 'Complements', 'Mistakes English speakers make'].every((k) => gt.includes(k)) && (await win.$eval('.guide .g-ex .g-py', (e) => e.textContent)).length > 0, 'it covers the sounds, tones, characters, measure words, time words, complements and 把, and gives every example its pinyin');
    await shot(win, 'zh-guide');
    // The converter.
    await win.waitForSelector('[data-pinyin-tool] [data-py-in]');
    await win.fill('[data-py-in]', '我会说中文，他去银行了。');
    await waitFor(async () => (await win.$eval('[data-py-line]', (e) => e.textContent)).includes('yínháng'), 'the converter');
    const line = await win.$eval('[data-py-line]', (e) => e.textContent);
    ok(line === 'wǒ huì shuō Zhōngwén, tā qù yínháng le.', `the pinyin converter reads any Chinese, word by word (“${line}”)`);
    ok((await win.$$('[data-py-ruby] ruby')).length === 10, 'with pinyin over each character');
    await win.click('[data-py-say]');
    await waitFor(() => fakeLog(log).some((l) => l.text.startsWith('我会说中文')), 'the converter to read it');
    ok(fakeLog(log).some((l) => l.text.startsWith('我会说中文') && l.model === 'zh_CN-huayan-medium.onnx' && l.speaker_id === undefined), 'and reads it aloud with the Chinese voice');
    await win.fill('[data-py-in]', 'ni3 hao3, lv4 se4');
    await waitFor(async () => (await win.$eval('[data-py-line]', (e) => e.textContent)) === 'nǐ hǎo, lǜ sè', 'numbers to marks');
    ok(true, 'and turns tone numbers into marks (ni3 hao3, lv4 se4 → nǐ hǎo, lǜ sè)');
    await shot(win, 'zh-guide-converter');
    await win.click('.guide-page [data-back], [data-back]');
    await win.waitForSelector('.fc-folder-page');

    // Searching all of Study: “airplane” finds 飞机 first; clicking it opens its deck, searched.
    await toList(win);
    await win.waitForSelector('[data-study-search]');
    await win.fill('[data-study-search]', 'airplane');
    await win.waitForSelector('.fc-hit', { timeout: 20000 });
    const hits = await win.$$eval('.fc-hit', (els) => els.map((e) => [e.dataset.hitTerm, e.dataset.hitDeck]));
    ok(hits[0][0] === '飞机' && hits[0][1] === 'lib-zh-words-hsk1' && (await win.$eval('.fc-page', (e) => e.classList.contains('fc-searching'))), `searching all decks for “airplane” finds 飞机 first, in HSK 1 words (then ${hits.slice(1, 4).map((h) => h[0]).join(', ')})`);
    await shot(win, 'study-search');
    await win.fill('[data-study-search]', 'fei1ji1');
    await waitFor(async () => (await win.$eval('.fc-hit', (e) => e.dataset.hitTerm).catch(() => '')) === '飞机', 'a pinyin search');
    ok(true, 'pinyin with tone numbers (fei1ji1) finds it too');
    await win.click('.fc-hit');
    await win.waitForSelector('.fc-set-page [data-card-search]');
    await waitFor(async () => (await win.$$eval('.fc-row:not([hidden])', (els) => els.length)) === 1 && (await win.$$eval('.fc-row', (els) => els.length)) === 295, 'the deck to open searched');
    ok((await win.$eval('[data-card-search]', (e) => e.value)) === '飞机', 'clicking it opens HSK 1 words with all 295 cards loaded, searched for 飞机');
    await win.fill('[data-card-search]', 'xiexie');
    await waitFor(async () => (await win.$$eval('.fc-row:not([hidden]) .fc-term', (els) => els.map((e) => e.textContent).join())).includes('谢'), 'pinyin without tones');
    ok((await win.$$eval('.fc-row:not([hidden])', (els) => els.length)) <= 3, 'searching a deck by pinyin without tones (xiexie) finds 谢谢');
    await win.fill('[data-card-search]', '');
    ok((await T(win, 'libFilled')).includes('lib-zh-words-hsk1'), 'the open deck’s card text is in memory');
    await win.click('[data-back]');
    await win.waitForSelector('.fc-folder-page');
    await waitFor(async () => (await T(win, 'libFilled')).length === 0 && !(await deck('lib-zh-words-hsk1')).cards.some((c) => c.term), 'the text to be dropped');
    ok(true, 'and leaving the deck drops it again (it stays in the library file)');
    await win.fill('[data-study-search]', 'tea');
    await win.waitForSelector('.fc-hit');
    ok((await win.$$eval('.fc-hit', (els) => els.every((e) => e.dataset.hitDeck.startsWith('lib-zh-')))), 'a folder’s search box looks only in that folder');
    await win.fill('[data-study-search]', '');

    // The pinyin switch on a deck.
    await win.click('[data-open-set="lib-zh-words-hsk1"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    ok((await win.$eval('.fc-row .fc-term', (e) => e.textContent)).includes('的') && (await win.$$('.fc-row .fc-term ruby')).length > 0 && (await win.$eval('[data-pinyin-mode="over"]', (e) => e.getAttribute('aria-pressed'))) === 'true', 'a Chinese deck shows pinyin over the characters to start with');
    await shot(win, 'zh-words-over');
    await win.click('[data-pinyin-mode="only"]');
    await waitFor(async () => (await deck('lib-zh-words-hsk1')).pinyin === 'only', 'the switch to be saved');
    ok((await win.$$('.fc-row .fc-term ruby')).length === 0 && (await win.$eval('.fc-row .fc-term .py-only', (e) => e.textContent)) === 'de' && (await win.$$('.fc-row .fc-ex .py-only')).length > 0, '“Pinyin only” shows every card and example in pinyin');
    await shot(win, 'zh-words-pinyin');
    await win.click('[data-pinyin-mode="off"]');
    await waitFor(async () => (await deck('lib-zh-words-hsk1')).pinyin === 'off', 'characters only');
    ok((await win.$$('.fc-row ruby, .fc-row .py-only')).length === 0 && (await win.$eval('.fc-row .fc-term', (e) => e.textContent)).trim() === '的', '“Characters only” shows the characters alone');
    await win.click('[data-pinyin-mode="over"]');
    await waitFor(async () => (await deck('lib-zh-words-hsk1')).pinyin === 'over', 'pinyin above');

    // Learn: multiple choice first; P changes the way the question shows.
    await win.click('[data-learn]');
    let q = await waitFor(sesQ, 'the first question');
    ok(q.type === 'choice' && q.prompt === '的' && (await win.$$('.learn-card ruby')).length > 0, 'Learn asks a new word as multiple choice, with its pinyin over it');
    await win.keyboard.press('p');
    await waitFor(async () => (await deck('lib-zh-words-hsk1')).pinyin === 'off', 'P');
    ok((await win.$$('.learn-card ruby')).length === 0, 'P turns the pinyin off mid-session');
    await win.keyboard.press('p');
    await waitFor(async () => (await deck('lib-zh-words-hsk1')).pinyin === 'only', 'P again');
    ok((await win.$eval('.learn-card', (e) => e.textContent)).includes('de') && !(await win.$eval('.learn-card', (e) => e.textContent)).includes('的'), 'and again to study in pinyin only');
    await shot(win, 'zh-learn-pinyin');
    await win.click('[data-pinyin-cycle]');
    await waitFor(async () => (await deck('lib-zh-words-hsk1')).pinyin === 'over', 'the header button');
    ok(true, 'the 拼 button in the header does the same');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-set-page');

    // Typing answers: characters, pinyin with marks or numbers; wrong tones are shown.
    await commit(win, (x) => { const s = x.decks.find((y) => y.id === 'lib-zh-words-hsk1'); s.answerWithTerm = true; s.learn.questions = 'typed'; for (const t of ['你好', '谢谢']) { const i = s.cards.findIndex((c) => c.term === t); s.cards.unshift(...s.cards.splice(i, 1)); } });
    await win.click('[data-learn]');
    let lastCard = null;
    const typed = async (text) => {
      // A right answer moves on by itself; one to look at (tones to watch) waits for Enter.
      await sleep(1500);
      if ((await ses())?.answered) await win.keyboard.press('Enter');
      const q1 = await waitFor(async () => { const x = await sesQ(); return x && x.cardId !== lastCard && x; }, 'a typed question');
      lastCard = q1.cardId;
      await win.fill('[data-answer]', typeof text === 'function' ? text(q1) : text);
      await win.press('[data-answer]', 'Enter');
      const s = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the answer to be graded');
      const fb = await win.$eval('.learn-fb', (e) => e.textContent).catch(() => '');
      return { q: q1, a: s.log[s.log.length - 1], fb };
    };
    let r = await typed('xie4xie');
    ok(r.q.answer === '谢谢' && r.a.correct === true, `asked for the Chinese (“${r.q.prompt}”), typing pinyin with tone numbers (xie4xie) is right`);
    r = await typed('nihao');
    ok(r.q.answer === '你好' && r.a.correct === true && r.fb.includes('Watch the tones: nǐhǎo'), `without tones (nihao) it counts, and shows the tones to watch (“${r.fb}”)`);
    await shot(win, 'zh-learn-tones');
    r = await typed((x) => x.answer);
    ok(r.a.correct === true, `typing the characters themselves (${r.q.answer}) is right too`);
    r = await typed('ma1');
    ok(r.a.correct === false, `and a wrong answer is wrong (ma1 for ${r.q.answer})`);
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-set-page');

    // Writing a character, with the Chinese stroke order.
    await toList(win);
    await win.click('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-set="lib-zh-hanzi"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    await commit(win, (x) => { x.decks.find((y) => y.id === 'lib-zh-hanzi').learn.questions = 'write'; });
    await win.click('[data-learn]');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'write' && x; }, 'a writing question');
    ok(q.answer === '的' && (await win.$eval('.learn-writing .lwr-head', (e) => e.textContent)).includes('Write the characters · de') && (await win.$eval('.wpad', (e) => e.getAttribute('lang'))) === 'zh', 'a Writing question asks for the character (的, de) on a Chinese pad');
    await win.waitForSelector('.learn-writing canvas');
    const tr = await waitFor(async () => { const x = await T(win, 'writeTrace', { jitter: 1.5 }); return x && (x.verdicts.length || x.finished) ? x : null; }, 'the stroke data to load');
    ok(tr.finished && tr.misses === 0 && tr.verdicts.length === 8, `its 8 strokes, in the standard Chinese order, are checked one by one (${JSON.stringify(tr)})`);
    const s = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the writing to be graded');
    ok(s.log[s.log.length - 1].correct === true, 'and it counts as right');
    await shot(win, 'zh-learn-write');
    await win.keyboard.press('Escape');
    await sleep(300);

    // ---- Tone pairs: hear a word, pick its tones.
    // The card's text as read, without the pinyin over the characters.
    const cardText = () => win.$eval('.learn-card', (e) => { const c = e.cloneNode(true); c.querySelectorAll('rt, rp').forEach((r) => r.remove()); return c.textContent; });
    const tonesLib = libFile('zh-tones');
    ok(tonesLib.length === 192 && [11, 12, 13, 14, 21, 22, 23, 24, 31, 32, 33, 34, 41, 42, 43, 44].every((p) => tonesLib.filter((c) => c.note.startsWith(`tones ${String(p)[0]} + ${String(p)[1]}`)).length === 12), 'the tone-pair deck has 192 words, 12 for each of the 16 pairs');
    ok(tonesLib.every((c) => [...c.term].length === 2 && c.rd.split(' ').length === 2 && c.def) && tonesLib.slice(0, 16).map((c) => c.note.slice(6, 11)).join() === '1 + 1,1 + 2,1 + 3,1 + 4,2 + 1,2 + 2,2 + 3,2 + 4,3 + 1,3 + 2,3 + 3,3 + 4,4 + 1,4 + 2,4 + 3,4 + 4', 'every word is two syllables with its pinyin and meaning, and the pairs take turns');
    await toList(win);
    await win.click('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-set="lib-zh-tones"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    await waitFor(async () => (await deck('lib-zh-tones')).cards[0]?.term, 'the text to be filled in');
    // A 3 + 3 word first: its first syllable is said with a 2nd tone.
    await commit(win, (x) => { const s = x.decks.find((y) => y.id === 'lib-zh-tones'); const i = s.cards.findIndex((c) => c.note.startsWith('tones 3 + 3')); s.cards.unshift(...s.cards.splice(i, 1)); });
    await win.click('[data-learn]');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'tones' && x; }, 'a tones question');
    ok(q.listen && q.answerKey === '33' && q.promptLabel === 'Listen', `a Tones question asks for the tones of a word you hear (${q.prompt}, ${q.answer})`);
    await waitFor(async () => (await app.hook('ttsInfo')).last?.text === q.prompt, 'the word to be said by itself');
    ok(!(await cardText()).includes(q.prompt) && (await win.$$('.learn-tones .lt-opt')).length === 10 && (await win.$('[data-tones-check][disabled]')), 'it’s said as the question opens, the word isn’t shown, and each syllable has five tones to pick (Check waits for both)');
    await shot(win, 'zh-tones-ask');
    await win.click('[data-tone="0:2"]');
    await win.click('[data-tone="1:3"]');
    ok((await ses()).tonePick.join() === '2,3' && !(await win.$('[data-tones-check][disabled]')), 'clicking picks a tone for each syllable');
    await win.click('[data-tones-check]');
    let st = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the tones to be graded');
    let fb = await win.$eval('.learn-fb', (e) => e.textContent);
    ok(st.grade === 'spoken' && st.log[st.log.length - 1].correct === true && fb.includes('as it’s said') && fb.includes(q.answer), `2 + 3 counts for a 3 + 3 word, as it’s said, and shows how it’s written (“${fb}”)`);
    ok((await cardText()).includes(q.prompt) && (await cardText()).includes(tonesLib.find((c) => c.term === q.prompt).def), 'the word and its meaning are shown once it’s answered');
    await shot(win, 'zh-tones-spoken');
    await win.keyboard.press('Enter');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'tones' && x.cardId !== st.log[st.log.length - 1].cardId && x; }, 'the next tones question');
    for (const d of q.answerKey) await win.keyboard.press(d);
    await win.keyboard.press('Enter');
    st = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the keys to be graded');
    ok(st.grade === 'exact' && st.log[st.log.length - 1].correct, `the keys 1–4 pick the tones in order and Enter checks (${q.answerKey} for ${q.prompt}: right)`);
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'tones' && x.cardId !== st.log[st.log.length - 1].cardId && x; }, 'a third tones question');
    await win.keyboard.press('4');
    await win.keyboard.press('Backspace');
    ok((await ses()).tonePick.join() === '0,0', 'Backspace takes a tone back');
    const wrongTones = q.answerKey === '11' ? '44' : '11';
    for (const d of wrongTones) await win.keyboard.press(d);
    await win.keyboard.press('Enter');
    st = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the wrong tones to be graded');
    fb = await win.$eval('.learn-fb', (e) => e.textContent);
    ok(st.grade === 'wrong' && st.log[st.log.length - 1].correct === false && fb.includes('Not quite') && (await cardText()).includes(q.answer), `wrong tones are wrong, with the right ones shown (${wrongTones} for ${q.answer})`);
    await shot(win, 'zh-tones-wrong');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-set-page');

    // ---- Dictation: hear a sentence, type it.
    const dict2 = libFile('zh-dictation-hsk2');
    ok(['hsk2', 'hsk3', 'hsk4', 'hsk5', 'hsk6', 'hsk7'].every((l) => { const c = libFile('zh-dictation-' + l); return c.length === 200 && new Set(c.map((x) => x.term)).size === 200 && c.every((x) => x.py && x.def); }), 'six dictation decks (HSK 1–2 to HSK 7–9), 200 sentences each, none twice, each with pinyin and English');
    await toList(win);
    await win.click('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-set="lib-zh-dictation-hsk2"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    await waitFor(async () => (await deck('lib-zh-dictation-hsk2')).cards[0]?.term, 'the text to be filled in');
    await win.click('[data-learn]');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'dictate' && x; }, 'a dictation question');
    await waitFor(async () => (await app.hook('ttsInfo')).last?.text === q.prompt, 'the sentence to be read');
    ok(q.listen && !(await cardText()).includes(q.prompt) && (await win.$eval('[data-answer]', (e) => e.placeholder)) === 'Type what you hear (characters or pinyin)', `the sentence is read aloud, not shown (“${q.prompt}”)`);
    await win.click('.listen-slow');
    await waitFor(async () => { const l = (await app.hook('ttsInfo')).last; return l?.text === q.prompt && l.slow; }, 'the sentence to be read slowly');
    ok(true, 'Slowly reads it again, slowly');
    await shot(win, 'zh-dictation-ask');
    await win.fill('[data-answer]', q.prompt.replace(/[。，？！、]/g, ''));
    await win.press('[data-answer]', 'Enter');
    st = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the dictation to be graded');
    ok(st.grade === 'exact' && st.log[st.log.length - 1].correct, 'typing the characters is right (punctuation doesn’t matter)');
    await sleep(1500);
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'dictate' && x.cardId !== st.log[st.log.length - 1].cardId && x; }, 'the next sentence');
    const toneless = dict2.find((c) => c.id === q.cardId).py.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ü/g, 'v');
    await win.fill('[data-answer]', toneless);
    await win.press('[data-answer]', 'Enter');
    st = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the pinyin to be graded');
    fb = await win.$eval('.learn-fb', (e) => e.textContent);
    ok(st.grade === 'tones' && st.log[st.log.length - 1].correct && fb.includes('Watch the tones'), `pinyin without tones counts, with the tones to watch (“${toneless}”: ${fb})`);
    await win.keyboard.press('Enter');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'dictate' && x.cardId !== st.log[st.log.length - 1].cardId && x; }, 'a third sentence');
    const half = [...q.prompt].slice(0, 2).join('');
    await win.fill('[data-answer]', half);
    await win.press('[data-answer]', 'Enter');
    st = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the half sentence to be graded');
    const missed = await win.$$eval('.dict-diff mark', (m) => m.map((x) => x.textContent).join(''));
    ok(st.grade === 'wrong' && !st.log[st.log.length - 1].correct && missed.length > 0 && [...missed].length <= [...q.prompt].length - 2 && (await win.$('[data-override]')), `half a sentence is wrong: what was missed is marked (${missed}), and “I was right” is there`);
    ok((await cardText()).includes(dict2.find((c) => c.id === q.cardId).def), 'and the sentence’s meaning is shown');
    await shot(win, 'zh-dictation-wrong');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-set-page');

    // ---- Real speakers: hear a recording, say what it means.
    const spk1 = libFile('zh-speakers-hsk1-4'), spk2 = libFile('zh-speakers-hsk5-6'), spk3 = libFile('zh-speakers-hsk7');
    const audioOk = (c) => /^chinese-audio\/(fl|tt)-\d+\.ogg$/.test(c.audio) && fs.statSync(path.join(LIB, c.audio)).size > 2000;
    ok(spk1.length >= 50 && spk2.length === 150 && spk3.length === 150 && [...spk1, ...spk2, ...spk3].every((c) => audioOk(c) && c.def && c.py && !c.note), `real recordings at every level (${spk1.length}, ${spk2.length}, ${spk3.length}), each with its Chinese, pinyin and English, and no note about who spoke it`);
    ok(new Set([...spk1, ...spk2, ...spk3].map((c) => c.audio)).size === spk1.length + spk2.length + spk3.length, 'no recording twice');
    await toList(win);
    await win.click('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-set="lib-zh-speakers-hsk5-6"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    await waitFor(async () => (await deck('lib-zh-speakers-hsk5-6')).cards[0]?.term, 'the text to be filled in');
    await win.click('[data-learn]');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.listen && x.type === 'self' && x; }, 'a recording to translate');
    const rec = spk2.find((c) => c.id === q.cardId);
    const clip = await waitFor(async () => { const c = (await app.hook('ttsInfo')).clip; return c?.path === 'library/' + rec.audio && c; }, 'the recording to play');
    ok(clip.secs > 0.5 && clip.rate > 8000, `the recording plays as the question opens (${clip.secs.toFixed(1)} s)`);
    ok(!(await cardText()).includes(rec.term) && (await win.$('.learn-card [data-clip]')) && (await win.$('[data-translation]')), 'the Chinese isn’t shown; Play again and a box for your translation are');
    await shot(win, 'zh-speakers-ask');
    await win.fill('[data-translation]', 'my guess at it');
    await win.press('[data-translation]', 'Enter');
    await waitFor(async () => (await ses()).revealed, 'the answer to be shown');
    const shownText = await cardText();
    ok(shownText.includes(rec.def) && shownText.includes('my guess at it') && han(shownText).join('').includes(han(rec.term).join('')), 'Enter shows the Chinese, the translation, and what you wrote');
    await shot(win, 'zh-speakers-answer');
    await win.click('[data-self="yes"]');
    st = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the self-grade');
    ok(st.log[st.log.length - 1].correct === true, 'and you say whether you understood it');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-set-page');

    // ---- Grammar, measure words, radicals.
    const gram = libFile('zh-grammar'), meas = libFile('zh-measure'), rad = libFile('zh-radicals');
    ok(gram.length >= 150 && gram.every((c) => c.def && c.ex && c.exT && c.exPy && c.say === c.ex && /HSK/.test(c.note)) && gram[0].term === 'A 是 B', `${gram.length} grammar patterns, easiest first, each with what it does, an example to hear and its level`);
    ok(meas.length >= 60 && meas.find((c) => c.term === '节').py === 'jié' && meas.find((c) => c.term === '本').def.includes('book') && meas.every((c) => c.ex && c.exT && c.exPy), `${meas.length} measure words with what they count and an example phrase (节 jié, 本 for books)`);
    ok(rad.length >= 70 && rad[0].term === '扌' && rad.every((c) => c.say && c.ex && [...c.ex.replace(/ /g, '')].length >= 3 && !/\(/.test(c.exT)), `${rad.length} radicals, most used first, each with its name and example characters`);

    const nums = libFile('zh-numbers');
    const num = (t) => nums.find((c) => c.term === t);
    ok(nums.length >= 40 && nums.every((c) => c.def && c.note && c.ex && c.exT && c.exPy && c.py) && nums.slice(0, 11).map((c) => c.term).join('') === '零一二两三四五六七八九', `${nums.length} number cards, 0 to 10 first, each saying how to say it, with an example`);
    ok(num('一万').py === 'yīwàn' && num('一万').note.includes('yíwàn') && num('两').py === 'liǎng' && num('幺').py === 'yāo' && num('一百零五').py.replace(/ /g, '') === 'yībǎilíngwǔ' && num('二零二五年').py.replace(/ /g, '') === 'èrlíngèrwǔnián', 'the numbers have the right pinyin (一万 yíwàn, 两 liǎng, 幺 yāo, 105, the year 2025)');

    // ---- Any Chinese deck can be studied by ear.
    await toList(win);
    await win.click('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-set="lib-zh-words-hsk1"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    await commit(win, (x) => { x.decks.find((y) => y.id === 'lib-zh-words-hsk1').learn.questions = 'listen'; });
    await win.click('[data-learn]');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.listen && x; }, 'a listening question');
    ok(q.promptLabel === 'Listen' && ['choice', 'written'].includes(q.type) && !(await cardText()).includes(q.prompt), `the HSK 1 words in the Listen style: hear the word, then give its meaning (${q.type})`);
    if (q.type === 'choice') {
      await win.keyboard.press(String(q.options.findIndex((o) => o.key === q.answerKey) + 1));
    } else {
      await win.fill('[data-answer]', q.answer);
      await win.press('[data-answer]', 'Enter');
    }
    st = await waitFor(async () => { const x = await ses(); return x.answered && x; }, 'the listening answer');
    ok(st.log[st.log.length - 1].correct === true && (await cardText()).includes(q.prompt), 'the right meaning counts, and the word is shown after');
    await shot(win, 'zh-listen-words');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-set-page');
    await commit(win, (x) => { x.decks.find((y) => y.id === 'lib-zh-words-hsk1').learn.questions = 'mixed'; });
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);

    // ---- Literal English under each word (英, or E).
    const glossDict = JSON.parse(fs.readFileSync(path.join(LIB, 'gloss-zh.json'), 'utf8'));
    ok(Object.keys(glossDict).length > 90000 && glossDict['被'] === 'by (passive)' && glossDict['自行车'] === 'bicycle' && glossDict['画蛇添足'] === 'draw legs on a snake', 'the literal-English dictionary has every word the pinyin converter knows (被 by, 自行车 bicycle, 画蛇添足 draw legs on a snake)');
    await toList(win);
    await win.click('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-set="lib-zh-sentences-hsk2"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    await waitFor(async () => (await deck('lib-zh-sentences-hsk2')).cards[0]?.term, 'the text to be filled in');
    ok(!(await win.$('.zg')) && (await win.$eval('[data-gloss-toggle]', (e) => e.getAttribute('aria-pressed'))) === 'false', 'a Chinese deck has an English switch next to the pinyin one, off at first');
    await win.click('[data-gloss-toggle]');
    await waitFor(async () => (await deck('lib-zh-sentences-hsk2')).gloss === true, 'the switch to be saved');
    await win.waitForSelector('.fc-row .zg-e');
    const rowGloss = await win.$$eval('.fc-row', (rows) => {
      const word = (z) => { const w = z.querySelector('.zg-w').cloneNode(true); w.querySelectorAll('rt').forEach((r) => r.remove()); return w.textContent; };
      const r = rows.find((x) => [...x.querySelectorAll('.zg')].some((z) => word(z) === '我'));
      return r ? [...r.querySelectorAll('.zg')].map((z) => [word(z), z.querySelector('.zg-e').textContent]) : null;
    });
    ok(rowGloss && rowGloss.some(([w, g]) => w === '我' && g === 'I / me') && rowGloss.every(([, g]) => g.trim()), `with it on, each word has its English under it (${rowGloss?.map(([w, g]) => `${w} ${g}`).join(' · ')})`);
    ok((await win.$$('.fc-row .zg ruby')).length > 0, 'and the pinyin stays above the characters');
    await shot(win, 'zh-gloss-deck');
    await commit(win, (x) => { x.decks.find((y) => y.id === 'lib-zh-sentences-hsk2').learn.questions = 'choice'; });
    await win.click('[data-learn]');
    q = await waitFor(async () => { const x = await sesQ(); return x && x.type === 'choice' && x; }, 'a choice question');
    ok(!(await win.$('.learn-card .zg')), 'Learn shows no English under the sentence until it’s answered (it would give the answer away)');
    await win.keyboard.press(String(q.options.findIndex((o) => o.key === q.answerKey) + 1));
    await waitFor(async () => (await ses()).answered, 'the answer');
    await win.waitForSelector('.learn-card .zg-e');
    ok(true, 'once answered, the sentence shows its English word by word');
    await shot(win, 'zh-gloss-learn');
    await win.keyboard.press('e');
    await waitFor(async () => (await deck('lib-zh-sentences-hsk2')).gloss === false, 'E to turn it off');
    ok(!(await win.$('.learn-card .zg')), 'E turns it off');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-set-page');
    await win.keyboard.press('E');
    await waitFor(async () => (await deck('lib-zh-sentences-hsk2')).gloss === true, 'E on the deck page');
    await win.click('[data-flip]');
    await win.waitForSelector('.flip-face .zg-e');
    ok(true, 'and E on the deck’s page turns it back on: Flashcards show it too');
    await shot(win, 'zh-gloss-flip');
    await win.keyboard.press('Escape');
    await win.waitForSelector('.fc-set-page');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);

    // The sounds deck says a word for each sound.
    await toList(win);
    await win.click('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-set="lib-zh-sounds"]');
    await win.waitForSelector('.fc-row .speak-btn');
    ok((await win.$eval('.fc-row .fc-term', (e) => e.textContent)).trim() === 'mā', 'the first sound card is the first tone, mā');
    await win.click('.fc-row .speak-btn');
    await waitFor(() => fakeLog(log).some((l) => l.text === '妈。'), 'the sound to be read');
    ok(fakeLog(log).some((l) => l.text === '妈。' && l.model === 'zh_CN-huayan-medium.onnx'), 'its speaker reads the word 妈 (not the letters), as Chinese');
    await shot(win, 'zh-sounds');

    // Settings.
    await go(win, 'settings');
    await win.waitForSelector('[data-voice-desc="zh"]');
    ok((await win.$eval('[data-voice-desc="zh"]', (e) => e.closest('.set-row').textContent)).includes('Chinese voice') && (await data(win)).voiceAuto?.zh === true, 'Settings lists the Chinese voice, set to download by itself once');
    ok((await win.$eval('.settings, main', (e) => e.textContent)).includes('pinyin'), 'and the P shortcut for pinyin');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);

    // The pinyin setting is kept across a restart.
    await commit(win, (x) => { x.decks.find((y) => y.id === 'lib-zh-hanzi').pinyin = 'only'; });
    await T(win, 'saveNow');
    await app.close({ keep: true });
    app = await launch({ userData, env });
    win = app.win;
    await sleep(800);
    ok((await deck('lib-zh-hanzi')).pinyin === 'only' && (await data(win)).decks.filter((x) => x.library === 'chinese').length === 37, 'after a restart a deck’s pinyin setting is kept, and Chinese isn’t added twice');
    await go(win, 'cards');
    await win.waitForSelector('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-set="lib-zh-hanzi"]');
    await win.waitForSelector('.fc-row .fc-term .py-only');
    ok(true, 'and the deck opens in pinyin');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
    await app.close({ keep: true });

    // Data from 2.0.12–2.0.13: the old word decks by frequency, with some progress, a renamed deck and
    // a card of your own. Opening it moves everything onto the HSK decks.
    const file = path.join(userData, 'cadence-data.json');
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const libDeck = (key, title, cards, extra = {}) => ({ id: `lib-${key}`, title, description: 'old', color: 5, answerWithTerm: false, cards, createdAt: 1, folder: 'lib-chinese', library: 'chinese', lang: 'zh', learn: { questions: 'mixed', order: 'deck', round: 10, retry: true }, write: true, ...extra });
    const s3 = libFile('zh-sentences-hsk3');
    const others = raw.decks.filter((x) => x.library !== 'chinese');
    raw.decks = [others[0], libDeck('zh-sounds', 'Chinese 1 · Pinyin and tones', [{ id: 'zhsound-tone-1', l: 1, stage: 3, seen: 5, right: 5, last: 1 }]),
      libDeck('zh-hanzi', 'Chinese 2 · Characters', []),
      libDeck('zh-words-1', 'Chinese 3 · First 1,000 words', [{ id: 'zh-的', l: 1, stage: 1, seen: 1, wrong: 1, last: 2 }, { id: 'zh-谢谢', l: 1, stage: 2, seen: 3, right: 3, due: '2026-12-20', last: 3 }, { id: 'zh-是', l: 1 }]),
      libDeck('zh-words-2', 'Chinese 6 · Next 2,500 words', [{ id: 'zh-离谱儿', l: 1, stage: 1, seen: 2, last: 4 }, { id: 'zh-mine', term: '我的词', def: 'my own word' }]),
      libDeck('zh-words-3', 'Chinese 9 · Next 5,000 words', []),
      libDeck('zh-sentences-hsk3', 'My sentences', [{ id: s3[0].id, l: 1, stage: 1, seen: 1, last: 5 }, { id: 'zhsent-hsk3-1', l: 1, stage: 4, seen: 9 }], { pinyin: 'over' }),
      ...others.slice(1)];
    raw.libraryAdded.chinese = 1;
    fs.writeFileSync(file, JSON.stringify(raw));
    app = await launch({ userData, env });
    win = app.win;
    await waitFor(async () => (await data(win)).libraryAdded?.chinese === 6, 'the Chinese decks to be brought up to date');
    let up = await data(win);
    let ups = up.decks.filter((x) => x.folder === 'lib-chinese');
    ok(ups.filter((x) => x.library === 'chinese').map((x) => x.id.slice(4)).join() === KEYS && up.decks.indexOf(ups[0]) === 1, 'the old Chinese decks become the 37 decks, in path order, where the folder’s decks were');
    const card = (deckId, id) => ups.find((x) => x.id === deckId)?.cards.find((c) => c.id === id);
    ok(card('lib-zh-words-hsk1', 'zh-谢谢')?.stage === 2 && card('lib-zh-words-hsk1', 'zh-谢谢').due === '2026-12-20' && card('lib-zh-words-hsk1', 'zh-的')?.seen === 1 && card('lib-zh-words-hsk7', 'zh-离谱儿')?.stage === 1, 'progress moves with each word to its HSK deck (谢谢 and 的 to HSK 1, 离谱儿 to HSK 7–9)');
    ok(card('lib-zh-sounds', 'zhsound-tone-1')?.stage === 3 && card('lib-zh-sentences-hsk3', s3[0].id)?.seen === 1 && !card('lib-zh-sentences-hsk3', 'zhsent-hsk3-1'), 'progress in decks that stay is kept, and a sentence no longer in a deck leaves it');
    const sh3 = ups.find((x) => x.id === 'lib-zh-sentences-hsk3');
    ok(sh3.title === 'My sentences' && sh3.pinyin === 'over' && ups.find((x) => x.id === 'lib-zh-words-hsk1').title === 'Chinese 3 · HSK 1 words' && ups.find((x) => x.id === 'lib-zh-sounds').description !== 'old', 'a title you gave and a pinyin setting stay; the library’s titles follow the new numbering');
    const own = ups.find((x) => x.id === 'zh-words-2-own');
    ok(own && !own.library && own.cards.length === 1 && own.cards[0].term === '我的词' && !ups.some((x) => /^lib-zh-words-[123]$/.test(x.id)), 'the old word decks are gone, apart from a card of your own, kept in a deck of its own');
    ok(ups.every((x) => new Set(x.cards.map((c) => c.id)).size === x.cards.length) && ups.find((x) => x.id === 'lib-zh-words-hsk7').cards.length === 4876, 'no card twice, and every new card is there');
    await go(win, 'cards');
    await win.waitForSelector('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-set="lib-zh-words-hsk1"]');
    await win.waitForSelector('.fc-set-page .fc-row .fc-term ruby');
    await waitFor(async () => (await deck('lib-zh-words-hsk1')).cards.find((c) => c.id === 'zh-谢谢')?.term === '谢谢', 'the text to be filled in');
    ok((await win.$$('.fc-row')).length > 100, 'the new decks open with their text, carried-over cards too');
    await T(win, 'saveNow');
    await app.close({ keep: true });
    app = await launch({ userData, env });
    win = app.win;
    await sleep(1200);
    up = await data(win);
    ok(up.decks.filter((x) => x.folder === 'lib-chinese').length === 38 && up.decks.find((x) => x.id === 'lib-zh-words-hsk1').cards.find((c) => c.id === 'zh-谢谢').stage === 2, 'after a restart it isn’t done again, and the progress is still there');

    // Everyday words by topic: a list to look things up in, every level.
    const topics = libFile('zh-topics');
    const ice = topics.find((c) => c.term === '冰淇淋');
    ok(topics.length > 800 && ice && ice.py === 'bīngqílín' && ice.def === 'ice cream' && ice.note.startsWith('Food: snacks and sweets · not on the HSK lists'), `the topic deck has ${topics.length} words; 冰淇淋 bīngqílín “ice cream” is under Food: snacks and sweets, not on the HSK lists`);
    ok(topics.find((c) => c.term === '饺子').note.includes('HSK 1') && topics.find((c) => c.term === '月饼').note.includes('Food: dishes and staples · HSK') && topics.every((c) => c.py && c.rd.split(' ').length === [...c.term].length), 'each card names its topic and HSK level, with pinyin for every character');
    ok(topics.find((c) => c.term === '听音乐').py === 'tīng yīnyuè' && topics.find((c) => c.term === '听音乐').note.includes('a phrase'), 'a phrase gets its pinyin word by word (听音乐 tīng yīnyuè)');
    await win.click('[data-open-set="lib-zh-topics"]').catch(async () => { await go(win, 'cards'); await win.click('[data-open-folder="lib-chinese"]'); await win.click('[data-open-set="lib-zh-topics"]'); });
    await win.waitForSelector('.fc-set-page .fc-row');
    await waitFor(async () => (await deck('lib-zh-topics')).cards[0]?.term, 'the text to be filled in');
    await win.fill('[data-card-search]', 'ice cream');
    await sleep(400);
    const shown = await win.$$eval('.fc-row', (rows) => rows.filter((r) => r.offsetParent).map((r) => [...r.querySelector('.fc-term').textContent].filter((ch) => /[\u3400-\u9fff]/.test(ch)).join('')));
    ok(shown.join() === '冰淇淋,雪糕', `searching “ice cream” finds 冰淇淋 and 雪糕 (${shown.join(', ')})`);
    await win.fill('[data-card-search]', 'Festivals and traditions');
    await sleep(400);
    const fest = await win.$$eval('.fc-row', (rows) => rows.filter((r) => r.offsetParent).length);
    ok(fest >= 30, `searching a topic lists its words (${fest} for Festivals and traditions)`);
    await shot(win, 'zh-topics');
    await win.fill('[data-card-search]', '');
    await T(win, 'saveNow');
    await app.close({ keep: true });

    // Data from 2.0.19 (Chinese 2, without the topic deck): the topic deck is added, at the end of the
    // folder, and nothing else changes.
    const raw2 = JSON.parse(fs.readFileSync(file, 'utf8'));
    raw2.decks = raw2.decks.filter((x) => x.id !== 'lib-zh-topics' && x.id !== 'lib-zh-idioms' && !NEW_KEYS.includes(x.id.slice(4)));
    raw2.libraryAdded.chinese = 2;
    fs.writeFileSync(file, JSON.stringify(raw2));
    app = await launch({ userData, env });
    win = app.win;
    await waitFor(async () => (await data(win)).libraryAdded?.chinese === 6, 'the topic and idiom decks to be added');
    up = await data(win);
    ups = up.decks.filter((x) => x.folder === 'lib-chinese');
    ok(ups.length === 38 && ups.filter((x) => x.library === 'chinese').map((x) => x.id.slice(4)).join() === KEYS, `the topic, idiom and listening decks are added after the path’s last deck (${ups.map((x) => x.id.slice(4)).slice(-3).join(', ')})`);
    ok(up.decks.find((x) => x.id === 'lib-zh-topics').title === 'Chinese 22 · Everyday words by topic' && up.decks.find((x) => x.id === 'lib-zh-topics').cards.length === topics.length, 'titled “Chinese 22 · Everyday words by topic”, with every word');
    ok(up.decks.find((x) => x.id === 'lib-zh-words-hsk1').cards.find((c) => c.id === 'zh-谢谢').stage === 2 && up.decks.find((x) => x.id === 'lib-zh-sentences-hsk3').title === 'My sentences', 'progress and your own titles stay');

    // Popular idioms (成语): to memorize, most used first, with what each says word for word and its story.
    const idioms = libFile('zh-idioms');
    const snake = idioms.find((c) => c.term === '画蛇添足');
    ok(idioms.length >= 200 && new Set(idioms.map((c) => c.term)).size === idioms.length && idioms.every((c) => [...c.term].length >= 4 && c.py && c.rd.split(' ').length === [...c.term].length), `the idiom deck has ${idioms.length} idioms, none twice, each with pinyin for every character`);
    ok(snake.py === 'huàshétiānzú' && snake.def.includes('adding what isn’t needed') && snake.note.startsWith('literally “draw a snake and add feet” · in a race') && snake.note.includes('Fables and stories'), '画蛇添足 huàshétiānzú: its meaning, what it says word for word, its story and its theme');
    ok(idioms.filter((c) => c.ex).length >= 40 && idioms.filter((c) => c.ex).every((c) => c.ex.includes(c.term) && c.exT && c.exPy), `${idioms.filter((c) => c.ex).length} have an example sentence that uses them, with pinyin and English`);
    ok(!idioms.some((c) => c.ex && /shit|French/.test(c.exT)) && !idioms.find((c) => c.term === '胡说八道').ex, 'no crude or unkind example');
    ok(up.decks.find((x) => x.id === 'lib-zh-idioms').title === 'Chinese 23 · Popular idioms (成语)' && up.decks.find((x) => x.id === 'lib-zh-idioms').cards.length === idioms.length, 'titled “Chinese 23 · Popular idioms (成语)”, with every idiom');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
    await T(win, 'saveNow');
    await app.close({ keep: true });

    // Data from 2.0.22 (Chinese 4): the 14 study, listening and number decks are added at the end, nothing else changes.
    const raw3 = JSON.parse(fs.readFileSync(file, 'utf8'));
    raw3.decks = raw3.decks.filter((x) => !NEW_KEYS.includes(x.id.slice(4)));
    raw3.libraryAdded.chinese = 4;
    fs.writeFileSync(file, JSON.stringify(raw3));
    app = await launch({ userData, env });
    win = app.win;
    await waitFor(async () => (await data(win)).libraryAdded?.chinese === 6, 'the new decks to be added');
    up = await data(win);
    ups = up.decks.filter((x) => x.folder === 'lib-chinese');
    ok(ups.length === 38 && ups.filter((x) => x.library === 'chinese').map((x) => x.id.slice(4)).join() === KEYS, `the 14 new decks are added after the idioms, in order (${ups.map((x) => x.id.slice(4)).slice(-4).join(', ')})`);
    ok(up.decks.find((x) => x.id === 'lib-zh-words-hsk1').cards.find((c) => c.id === 'zh-谢谢').stage === 2 && up.decks.find((x) => x.id === 'lib-zh-sentences-hsk3').title === 'My sentences' && up.decks.find((x) => x.id === 'lib-zh-idioms').cards.length === idioms.length, 'progress, your own titles and the other decks stay as they were');
    const titles = NEW_KEYS.map((k) => up.decks.find((x) => x.id === 'lib-' + k));
    ok(titles.every((x, i) => x.title.startsWith(`Chinese ${24 + i} · `) && x.cards.length === libFile(NEW_KEYS[i]).length && x.learn?.questions), `titled Chinese 24 to 37, every card in, each with its own way of asking (${titles.map((x) => x.learn?.questions).join(' ')})`);
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
    fs.rmSync(log, { force: true });
    if (fs.existsSync(userData)) await removeDir(userData);
  }
}

// ------------------------------------------------------------------ 9. the Chinese voice downloads by itself
// From a local copy of the real files, served on this machine. Piper is unpacked but never run.
async function voiceInstallZh() {
  const ZH_FILES = process.env.ZH_TTS_FILES || '';
  if (!ZH_FILES || !PIPER_FILES || !fs.existsSync(ZH_FILES) || !fs.existsSync(PIPER_FILES)) {
    console.log('Chinese voice download: skipped (set ZH_TTS_FILES and PIPER_FILES to folders with the real files)');
    return;
  }
  console.log('The Chinese voice downloads by itself when the Chinese folder is added');
  const files = { 'piper_windows_amd64.zip': path.join(PIPER_FILES, 'piper.zip'), 'zh_CN-huayan-medium.onnx': path.join(ZH_FILES, 'zh_CN-huayan-medium.onnx'), 'zh_CN-huayan-medium.onnx.json': path.join(ZH_FILES, 'zh_CN-huayan-medium.onnx.json') };
  const asked = [];
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.slice(1));
    asked.push(url);
    const p = url.startsWith('zh/') && files[url.slice(3)];
    if (!p) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Length': fs.statSync(p).size });
    fs.createReadStream(p).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-e2e-tts-'));
  const log = path.join(dir, 'fake.log');
  const app = await launch({ env: { CADENCE_TEST_LIBRARY: '1', CADENCE_TTS_DIR: dir, CADENCE_TTS_BASE_URL: `http://127.0.0.1:${server.address().port}`, CADENCE_TTS_ENGINE: ENGINE, FAKE_PIPER_LOG: log } });
  const { win } = app;
  try {
    await waitFor(async () => (await data(win)).libraryAdded?.chinese, 'the Chinese decks to be added');
    await waitFor(async () => { const st = await app.invoke('tts_status', { lang: 'zh' }); return st.installing || st.installed; }, 'the download to start', 20000);
    ok(true, 'with nothing clicked, the Chinese voice starts downloading in the background');
    await waitFor(async () => { const st = await app.invoke('tts_status', { lang: 'zh' }); return st.installed && !st.installing; }, 'the download to finish', 180000);
    ok(Object.keys(files).every((n) => asked.includes('zh/' + n)), 'it fetches Piper and the Mandarin voice (each file checked by size and checksum)');
    ok(fs.existsSync(path.join(dir, 'zh', 'piper', 'piper.exe')) && fs.existsSync(path.join(dir, 'zh', 'piper', 'espeak-ng-data', 'cmn_dict')) && fs.existsSync(path.join(dir, 'zh', 'zh_CN-huayan-medium.onnx')), 'and unpacks them into their own folder, with the Mandarin pronunciation data');
    await go(win, 'cards');
    await win.waitForSelector('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-set="lib-zh-words-hsk1"]');
    await win.waitForSelector('.fc-row .speak-btn');
    await win.click('.fc-row .speak-btn');
    await waitFor(() => fakeLog(log).some((l) => l.text === '的。'), 'the word to be read');
    const l = fakeLog(log).find((x) => x.text === '的。');
    ok(l.model === 'zh_CN-huayan-medium.onnx' && l.speaker_id === undefined && l.scale === 1.1, `a word is read with the Mandarin voice, a little slower than it was trained (${l.scale}×), with no download prompt`);
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
    server.close();
    await removeDir(dir);
  }
}

// ------------------------------------------------------------------ 10. the mouse's back button
// Goes back inside the tab (Learn → deck → folder → Study), never to the tab visited before.
async function mouseBack() {
  console.log('The mouse back button goes back within the tab');
  const app = await launch({ env: { CADENCE_TEST_LIBRARY: '1', CADENCE_TTS_ENGINE: ENGINE } });
  const { win } = app;
  try {
    await waitFor(async () => (await data(win)).libraryAdded?.spanish, 'the library');
    const cdp = await win.context().newCDPSession(win);
    const side = async (button) => {
      const b = { back: 8, forward: 16 }[button];
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 700, y: 420, button, buttons: b, clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 700, y: 420, button, buttons: 0, clickCount: 1 });
      await sleep(350);
    };
    const hash = () => win.evaluate(() => location.hash);
    await go(win, 'today');
    await sleep(200);
    await go(win, 'goals');
    await sleep(200);
    await go(win, 'cards');
    await win.waitForSelector('[data-open-folder="lib-spanish"]');
    await win.click('[data-open-folder="lib-spanish"]');
    await win.click('[data-open-set="lib-es-words-1"]');
    await win.waitForSelector('.fc-set-page');
    await win.click('[data-learn-options]');
    await win.waitForSelector('.modal');
    await side('back');
    ok(!(await win.$('.modal')) && (await win.$('.fc-set-page')) && (await hash()) === '#cards', 'back closes a dialog and stays on the deck');
    await win.click('[data-learn]');
    await waitFor(async () => (await T(win, 'fcSession'))?.q, 'a Learn question');
    await side('back');
    ok(!(await T(win, 'fcSession')) && (await win.$('.fc-set-page')) && (await hash()) === '#cards', 'back leaves Learn for the deck');
    await side('back');
    ok((await win.$('.fc-folder-page')) && (await hash()) === '#cards', 'back goes from the deck to its folder');
    await side('back');
    ok((await win.$('.fc-page [data-new-folder]')) && (await hash()) === '#cards', 'then to the Study list');
    await side('back');
    await side('back');
    ok((await win.$('.fc-page [data-new-folder]')) && (await hash()) === '#cards', 'and from there it stays on Study instead of going to the tabs visited before (Goals, Today)');
    await side('forward');
    ok((await hash()) === '#cards', 'the forward button doesn’t switch tabs either');
    await go(win, 'trackers');
    await sleep(200);
    await side('back');
    ok((await hash()) === '#trackers', 'on a tab with nothing to go back to, it does nothing');
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
  }
}

// ------------------------------------------------------------------ the study folders: CompTIA A+ and Exercise basics
async function studyFolders() {
  console.log('Study folders: CompTIA A+ and Exercise basics, with readings, pictures, animations and decks');
  const app = await launch({ env: { CADENCE_TEST_LIBRARY: '1' } });
  const { win } = app;
  const LIB = path.join(ROOT, 'ui', 'renderer', 'library');
  const sesQ = async () => { const s = await T(win, 'fcSession'); return s && s.q && !s.answered ? s.q : null; };
  // Every picture in the open reading has loaded (none broken).
  const picsLoaded = () => win.evaluate(async () => {
    const imgs = [...document.querySelectorAll('.guide img')];
    for (const i of imgs) { i.loading = 'eager'; if (!i.complete) await new Promise((r) => { i.onload = i.onerror = r; }); }
    return { n: imgs.length, broken: imgs.filter((i) => !i.naturalWidth).map((i) => i.getAttribute('src')) };
  });
  const openGuide = async (lib, key) => {
    await win.click(`.guide-tile[data-guide="${lib}:${key}"]`);
    await win.waitForSelector('.guide-sec');
  };
  const backToFolder = async () => {
    await win.click('.guide-page [data-back], [data-back]');
    await win.waitForSelector('.fc-folder-page .guide-tile');
  };
  try {
    await waitFor(async () => { const a = (await data(win)).libraryAdded || {}; return a.aplus && a.exercise; }, 'the study folders to be added');
    const d = await data(win);
    for (const [lib, folder, title, n, nGuides] of [['aplus', 'lib-aplus', 'CompTIA A+', 12, 11], ['exercise', 'lib-exercise', 'Exercise basics', 4, 12]]) {
      const index = JSON.parse(fs.readFileSync(path.join(LIB, lib + '.json'), 'utf8'));
      const decks = d.decks.filter((x) => x.folder === folder);
      ok(d.folders.some((f) => f.id === folder && f.title === title) && decks.length === n && index.guides.length === nGuides, `the ${title} folder is added with ${n} decks and ${nGuides} readings (${decks.length}, ${index.guides.length})`);
      ok(decks.every((x) => x.learn.questions === 'choice' && x.cards.length >= 10 && new Set(x.cards.map((c) => c.id)).size === x.cards.length), 'its decks ask multiple choice, and every card has its own id');
    }
    const acr = JSON.parse(fs.readFileSync(path.join(LIB, 'aplus', 'ap-acronyms.json'), 'utf8')).cards;
    const def = (t) => acr.find((c) => c.term === t)?.def;
    ok(acr.length === 200 && def('NAT') === 'Network Address Translation' && def('CAC') === 'Common Access Card' && def('XSS') === 'Cross-site Scripting' && def('IMAP') === 'Internet Message Access Protocol',
      `the Acronyms deck has all 200 acronyms, with the official list’s mistakes corrected (NAT ${def('NAT')}, CAC ${def('CAC')}, XSS ${def('XSS')}, IMAP ${def('IMAP')})`);

    // ---- A+: the folder page and its readings
    await go(win, 'cards');
    await win.waitForSelector('[data-open-folder="lib-aplus"]');
    await win.click('[data-open-folder="lib-aplus"]');
    await win.waitForSelector('.fc-folder-page .guide-tile[data-guide]');
    const tiles = await win.$$eval('.fc-folder-page .guide-tile[data-guide]', (els) => els.map((e) => e.dataset.guide));
    ok(tiles.length === 11 && tiles[0] === 'aplus:map' && tiles[1] === 'aplus:start' && (await win.$$('.fc-folder-page [data-open-set]')).length === 12, `the folder page shows the 11 readings first (the syllabus map leading), then the 12 decks (${tiles.length})`);
    await shot(win, 'aplus-folder');
    await openGuide('aplus', 'map');
    const mapText = await win.$eval('.guide', (e) => e.textContent);
    const nMapSec = (await win.$$('.guide-sec')).length, nMapItems = (await win.$$('.g-map li')).length;
    ok(nMapSec === 11 && nMapItems >= 40 && ['13%', '23%', '25%', '11%', '28%', '21%'].every((x) => mapText.includes(x)), `the syllabus map has every domain of both exams with its weight, cut down to its components (${nMapSec} sections, ${nMapItems} components)`);
    const nLinks = (await win.$$('.guide .g-res a[data-ext]')).length;
    ok(nLinks >= 50, `each domain lists resources to go deeper (${nLinks} links)`);
    await win.click('.guide .g-res a[data-ext]');
    await waitFor(async () => /^https:\/\//.test((await app.hook('lastUrl')) || ''), 'the link to open');
    ok(true, `a resource link opens in the browser (${await app.hook('lastUrl')})`);
    await shot(win, 'aplus-map');
    await backToFolder();
    await openGuide('aplus', 'c1-network');
    ok((await win.$$('.guide .g-fig.demo svg animate, .guide .g-fig.demo svg animateTransform')).length > 10 && (await win.$$('.guide .g-fig.demo')).length >= 4, 'the networking reading has its animated diagrams');
    ok((await win.$$('.guide .g-check details')).length >= 20, 'and self-check questions that open on a click');
    await win.click('.guide .g-check summary');
    ok(await win.$eval('.guide .g-check details', (e) => e.open), 'a self-check answer opens');
    await shot(win, 'aplus-network');
    await backToFolder();
    await openGuide('aplus', 'c1-hardware');
    let p = await picsLoaded();
    ok(p.n === 9 && !p.broken.length, `the hardware reading’s photos all load (${p.n}${p.broken.length ? ', broken: ' + p.broken.join(' ') : ''})`);
    ok((await win.$$('.guide .g-credit')).length === p.n, 'and each photo is credited');
    await shot(win, 'aplus-hardware');
    await backToFolder();
    // Learn on the ports deck: four choices, one right.
    await win.click('[data-open-set="lib-ap-ports"]');
    await win.waitForSelector('.fc-set-page [data-learn]');
    await win.click('[data-learn]');
    const q = await waitFor(sesQ, 'a question');
    ok(q.type === 'choice' && q.options.length === 4 && q.options.some((o) => o.key === q.answerKey), `Learn asks the ports as multiple choice (“${q.prompt}”)`);
    await win.keyboard.press(String(q.options.findIndex((o) => o.key === q.answerKey) + 1));
    await waitFor(async () => (await T(win, 'fcSession')).log.length === 1, 'the answer');
    ok((await T(win, 'fcSession')).log[0].correct, 'the right choice is marked right');
    await shot(win, 'aplus-learn');
    await win.keyboard.press('Escape');
    await sleep(300);

    // ---- Exercise basics
    await go(win, 'cards');
    await toList(win);
    await win.waitForSelector('[data-open-folder="lib-exercise"]');
    await win.click('[data-open-folder="lib-exercise"]');
    await win.waitForSelector('.fc-folder-page .guide-tile[data-guide]');
    ok((await win.$$('.fc-folder-page .guide-tile[data-guide]')).length === 12 && (await win.$$('.fc-folder-page [data-open-set]')).length === 4, 'the Exercise folder shows its 12 readings and 4 decks');
    await shot(win, 'exercise-folder');
    let total = 0;
    for (const key of ['start', 'muscles', 'bones', 'heart', 'lungs', 'energy', 'nerves', 'recovery', 'exercises']) {
      await openGuide('exercise', key);
      p = await picsLoaded();
      total += p.n;
      ok(!p.broken.length, `${key}: its ${p.n} pictures load${p.broken.length ? ' (broken: ' + p.broken.join(' ') + ')' : ''}`);
      if (key === 'muscles') await shot(win, 'exercise-muscles');
      if (key === 'exercises') {
        ok((await win.$$('.guide .g-fig.demo svg')).length === 8 && p.n === 16, 'the exercise library has an animation and start and end illustrations for every exercise');
        await shot(win, 'exercise-library');
      }
      await backToFolder();
    }
    ok(total === 37, `every picture in the Exercise readings loads (${total})`);
    await openGuide('exercise', 'map');
    ok((await win.$$('.guide-sec')).length === 9 && (await win.$$('.guide .g-res .k-paper')).length <= 6, 'the syllabus map covers the nine cornerstone topics, with only a few optional papers');
    await shot(win, 'exercise-map');
    await backToFolder();
    ok(app.errors.length === 0, `no errors (${app.errors.join(' | ')})`);
  } finally {
    await app.close();
  }
}

// ------------------------------------------------------------------ resetting a deck's progress
async function resetProgress() {
  console.log('Resetting the progress on one deck (a ready-made HSK deck and a deck of your own)');
  let app = await launch({ env: { CADENCE_TEST_LIBRARY: '1' } });
  let win = app.win;
  const userData = app.userData;
  const deck = async (id) => (await data(win)).decks.find((x) => x.id === id);
  const studied = (dk) => dk.cards.filter((c) => c.stage > 0 || c.seen > 0).length;
  try {
    await waitFor(async () => (await data(win)).libraryAdded?.chinese, 'the Chinese decks to be added');
    // Progress on HSK 1 and HSK 2, and on a deck of my own.
    await commit(win, (d) => {
      const today = new Date();
      const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      for (const id of ['lib-zh-words-hsk1', 'lib-zh-words-hsk2']) {
        const dk = d.decks.find((x) => x.id === id);
        dk.cards.slice(0, 40).forEach((c, i) => Object.assign(c, { stage: 1 + (i % 3), level: i % 5, seen: 3, right: 2, wrong: 1, last: Date.now(), due: i % 3 === 2 ? key : null }));
        dk.lastTest = { right: 8, total: 10, at: Date.now() };
      }
      d.decks.push({ id: 'mine', title: 'My words', notes: 'remember: tones!', answerWithTerm: true, cards: [
        { id: 'm1', term: 'cat', def: 'gato', stage: 3, level: 4, due: key, seen: 5, right: 5, wrong: 0, last: Date.now() },
        { id: 'm2', term: 'dog', def: 'perro', stage: 2, level: 1, seen: 2, right: 1, wrong: 1, last: Date.now() },
        { id: 'm3', term: 'bird', def: 'pájaro' },
      ] });
    });
    const hsk2Before = await deck('lib-zh-words-hsk2');
    ok(studied(await deck('lib-zh-words-hsk1')) === 40 && studied(hsk2Before) === 40, 'HSK 1 and HSK 2 have 40 studied cards each');

    await go(win, 'cards');
    await win.waitForSelector('[data-open-folder="lib-chinese"]');
    await win.click('[data-open-folder="lib-chinese"]');
    await win.waitForSelector('.fc-folder-page');
    await win.click('[data-open-set="lib-zh-words-hsk1"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    ok(await win.$('.fc-progress [data-reset-progress]'), 'a studied deck’s Progress card has a Reset button');
    await shot(win, 'reset-progress-button');
    // Cancel changes nothing.
    await win.click('[data-reset-progress]');
    await win.waitForSelector('.modal .btn.danger');
    const msg = await win.evaluate(() => [...document.querySelectorAll('.modal-backdrop .modal')].pop()?.textContent || '');
    ok(msg.includes('Reset progress on “') && msg.includes('HSK 1 words”?') && msg.includes('The 40 cards you’ve studied go back to Not studied') && msg.includes('scratchpad'), 'it asks first, naming the deck and the 40 studied cards, and says the cards and scratchpad stay');
    await shot(win, 'reset-progress-confirm');
    await win.keyboard.press('Escape');
    await sleep(250);
    ok(studied(await deck('lib-zh-words-hsk1')) === 40, 'cancelling keeps the progress');
    // Reset.
    await win.click('[data-reset-progress]');
    await win.waitForSelector('.modal .btn.danger');
    await win.click('.modal .btn.danger');
    await sleep(300);
    let h1 = await deck('lib-zh-words-hsk1');
    ok(h1.cards.every((c) => c.stage === 0 && c.level === -1 && c.due == null && c.seen === 0 && c.right === 0 && c.wrong === 0 && c.last == null) && !('lastTest' in h1), 'every HSK 1 card is back to Not studied, with no review date, no answer counts and no last test score');
    ok(h1.cards.length === 295 && h1.cards.every((c) => c.term), `the cards themselves are all still there (${h1.cards.length})`);
    const h2 = await deck('lib-zh-words-hsk2');
    ok(studied(h2) === 40 && h2.lastTest?.right === 8, 'HSK 2 isn’t touched');
    ok(!(await win.$('.fc-progress [data-reset-progress]')), 'with nothing to reset, the Reset button goes away');
    ok((await win.$eval('.fc-progress', (e) => e.textContent)).includes('Not studied'), 'the Progress card shows the cards as not studied');
    ok(!(await win.$eval('.fc-set-page', (e) => e.textContent)).includes('last score'), 'and Test no longer shows the old score');
    // Reset from the ⋯ menu too, and Undo puts it back.
    await commit(win, (d) => { d.decks.find((x) => x.id === 'lib-zh-words-hsk1').cards.slice(0, 5).forEach((c) => Object.assign(c, { stage: 2, seen: 1, right: 1 })); });
    await win.click('[data-set-menu]');
    await win.click('.menu .menu-item:has-text("Reset progress")');
    await win.waitForSelector('.modal .btn.danger');
    await win.click('.modal .btn.danger');
    await win.waitForSelector('#toast.show button');
    // Read from the page, quickly: the Undo toast only stays a few seconds.
    await win.waitForSelector('.fc-progress [data-reset-progress]', { state: 'detached' });
    ok(true, 'Reset progress in the ⋯ menu does the same (nothing left to reset)');
    await win.click('#toast.show button');
    await sleep(300);
    ok(studied(await deck('lib-zh-words-hsk1')) === 5, 'Undo puts the progress back');
    await win.click('[data-reset-progress]');
    await win.waitForSelector('.modal .btn.danger');
    await win.click('.modal .btn.danger');
    await sleep(300);
    ok(studied(await deck('lib-zh-words-hsk1')) === 0, 'and it can be reset again');

    // A deck of my own: its cards, notes and settings stay.
    await toList(win);
    await win.click('[data-open-set="mine"]');
    await win.waitForSelector('.fc-set-page .fc-row');
    await win.click('[data-reset-progress]');
    await win.waitForSelector('.modal .btn.danger');
    ok((await win.evaluate(() => [...document.querySelectorAll('.modal-backdrop .modal')].pop()?.textContent || '')).includes('The 2 cards you’ve studied go back'), 'my deck: it counts the 2 studied cards');
    await win.click('.modal .btn.danger');
    await sleep(300);
    const mine = await deck('mine');
    ok(mine.cards.map((c) => `${c.term}=${c.def}`).join() === 'cat=gato,dog=perro,bird=pájaro' && mine.notes === 'remember: tones!' && mine.answerWithTerm === true && mine.title === 'My words', 'its cards, scratchpad and settings are kept');
    ok(mine.cards.every((c) => !c.stage && !c.seen && c.due == null), 'and every card is not studied');

    // A Learn round left open on a deck doesn't bring the old answers back after a reset.
    await win.click('[data-learn]');
    await win.waitForSelector('.learn-card');
    await win.keyboard.press('Escape');
    await sleep(300);
    const openBefore = (await T(win, 'fcSession'))?.setId === 'mine';
    await commit(win, (d) => { const c = d.decks.find((x) => x.id === 'mine').cards[0]; Object.assign(c, { stage: 2, seen: 1, right: 1 }); });
    if (!(await win.$('.fc-set-page [data-reset-progress]'))) { await toList(win); await win.click('[data-open-set="mine"]'); await win.waitForSelector('.fc-set-page'); }
    await win.click('[data-reset-progress]');
    await win.waitForSelector('.modal .btn.danger');
    await win.click('.modal .btn.danger');
    await sleep(300);
    ok((await T(win, 'fcSession')) == null, `an open Learn round on the deck is ended (it was ${openBefore ? 'open' : 'already closed'})`);

    await T(win, 'saveNow');
    const errs = [...app.errors];
    await app.close({ keep: true });
    app = await launch({ userData, env: { CADENCE_TEST_LIBRARY: '1' } });
    win = app.win;
    await waitFor(async () => (await data(win))?.decks?.length, 'data to load');
    ok(studied(await deck('lib-zh-words-hsk1')) === 0 && studied(await deck('lib-zh-words-hsk2')) === 40 && studied(await deck('mine')) === 0, 'after a restart HSK 1 and my deck stay reset, HSK 2 keeps its progress');
    errs.push(...app.errors);
    ok(errs.length === 0, `no errors (${errs.join(' | ')})`);
  } finally {
    await app.close();
    await removeDir(userData);
  }
}

(async () => {
  const only = process.argv[2];
  try {
    if (!only || only === 'library') await libraryAndFolders();
    if (!only || only === 'library' || only === 'restart') await restartKeepsFolders();
    if (!only || only === 'voice') await voiceInstall();
    if (!only || only === 'geo') await geography();
    if (!only || only === 'geo' || only === 'geozh') await geographyChinese();
    if (!only || only === 'geo' || only === 'geostudy') await geographyStudy();
    if (!only || only === 'archive' || only === 'restart') await archive();
    if (!only || only === 'ja') await japanese();
    if (!only || only === 'jvoice') await voiceInstallJa();
    if (!only || only === 'es') await spanish();
    if (!only || only === 'esvoice') await voiceInstallEs();
    if (!only || only === 'zh') await chinese();
    if (!only || only === 'zhvoice') await voiceInstallZh();
    if (!only || only === 'books') await studyFolders();
    if (!only || only === 'reset') await resetProgress();
    if (!only || only === 'mouse') await mouseBack();
    console.log(`\nAll ${passed} study checks passed.`);
  } catch (e) {
    console.error(e);
    console.log(`\n${passed} passed before the failure.`);
    process.exit(1);
  }
})();
