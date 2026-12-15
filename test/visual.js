// Screenshot comparison: the Electron build (legacy-electron/) and the Rust build (target/) side by side, every view and the
// main dialogs, light and dark, with the same data, a frozen clock and seeded randomness.
// Writes test/shots/visual/{electron,rust,diff}/*.png and prints how much of each screen differs.
//   node test/visual.js            both apps, then compare
//   node test/visual.js compare    compare existing shots only
const { _electron: electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PNG } = require('pngjs');
const pixelmatch = require('pixelmatch');
const { launch, removeDir, ROOT, sleep } = require('./harness');

const OUT = path.join(__dirname, 'shots', 'visual');
// One "now" for both apps, kept with the shots so `node test/visual.js rust` matches an earlier electron run.
const NOW_FILE = path.join(OUT, 'now.json');
if (process.argv[2] === 'rust' && fs.existsSync(NOW_FILE)) process.env.CADENCE_FIXTURE_NOW = JSON.parse(fs.readFileSync(NOW_FILE, 'utf8')).now;
const { NOW, fixture } = require('./fixture');
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(NOW_FILE, JSON.stringify({ now: NOW, local: new Date(NOW).toString() }));

const W = 1400;
const H = 900;
// The window's caption buttons: Windows draws them over the Electron page, the Rust build draws them in it.
const MASKS = [{ x: W - 150, y: 0, w: 150, h: 44 }];
const LIMIT = 0.5; // % of pixels allowed to differ (font hinting differences between Chromium builds)

// Same "random" numbers in both apps: shuffles, picks and ids line up.
const INIT = `(() => {
  Date.now = (() => ${NOW});
  const RealDate = Date;
  class FixedDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(${NOW}); } static now() { return ${NOW}; } }
  globalThis.Date = FixedDate;
  let s = 0x2545f491;
  Math.random = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
})();`;

const modal = (p) => p.locator('.modal').last();
const go = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await sleep(250); };
// Back out of a page's inner screens (a flashcard set, Learn, a tracker's charts) to its list.
const home = async (p, hash) => {
  await closeModals(p);
  await go(p, hash);
  for (let i = 0; i < 4; i++) {
    const b = p.locator('[data-exit]:visible, [data-back]:visible, [data-done]:visible, [data-geo-hub]:visible, [data-geo-back]:visible').first();
    if (!(await b.count())) break;
    await b.click();
    await sleep(250);
    await closeModals(p);
  }
};
const closeModals = async (p) => { for (let i = 0; i < 3 && (await p.locator('.modal').count()); i++) { await p.keyboard.press('Escape'); await sleep(200); } };

const SCENES = [
  ['today', (p) => go(p, '#today')],
  ['todo', (p) => go(p, '#todo')],
  ['goals', (p) => go(p, '#goals')],
  ['goals-achieved', async (p) => { await go(p, '#goals'); await p.click('[data-tab="achieved"]'); await sleep(200); }],
  ['cards', async (p) => { await go(p, '#cards'); }, { changed: 'Flashcards became Study (decks), with folders and Geography' }],
  ['cards-set', async (p) => { await go(p, '#cards'); await p.locator('[data-open-set]').first().click(); await sleep(250); }, { changed: 'study-mode tiles: Flashcards, Learn, Test' }],
  ['cards-edit', async (p) => { await p.locator('[data-edit]').first().click(); await sleep(250); }, { changed: '“Read aloud” language row (German, Japanese)' }],
  ['cards-learn', async (p) => { await home(p, '#cards'); await p.locator('[data-open-set]').first().click(); await sleep(200); await p.locator('[data-learn]').first().click(); await sleep(300); }, { changed: 'Scratchpad + Learn options in the header' }],
  ['cards-learn-answered', async (p) => { const opt = p.locator('[data-opt]').first(); if (await opt.count()) await opt.click(); else { await p.keyboard.type('hablar'); await p.keyboard.press('Enter'); } await sleep(300); }, { changed: 'Scratchpad + Learn options in the header' }],
  ['cards-flip', async (p) => { await home(p, '#cards'); await p.locator('[data-open-set]').first().click(); await sleep(200); await p.locator('[data-flip]').first().click(); await sleep(300); }, { changed: 'Scratchpad button; the card fills the window' }],
  ['calendar-week', async (p) => { await home(p, '#cards'); await go(p, '#calendar'); await p.locator('.seg button', { hasText: 'Week' }).click(); await sleep(250); }],
  ['calendar-day', async (p) => { await p.locator('.seg button', { hasText: 'Day' }).click(); await sleep(250); }],
  ['calendar-month', async (p) => { await p.locator('.seg button', { hasText: 'Month' }).click(); await sleep(400); }],
  ['calendar-year', async (p) => { await p.locator('.seg button', { hasText: 'Year' }).click(); await sleep(300); }],
  ['routine', async (p) => { await go(p, '#calendar'); await p.locator('.seg button', { hasText: 'Week' }).click(); await go(p, '#routine'); }],
  ['routine-editor', async (p) => { await go(p, '#routine'); await p.locator('.ev:not(.ev-ghost)', { hasText: 'Deep work' }).first().click(); await sleep(300); }],
  ['event-new', async (p) => { await closeModals(p); await go(p, '#calendar'); await p.click('[data-new]'); await sleep(300); }],
  ['trackers', (p) => home(p, '#trackers')],
  ['tracker-detail', async (p) => { await p.locator('[data-open]').first().click(); await sleep(500); }, { changed: 'tracker page: streak tile, 7-day average, day-of-week and hour charts, a year of days, statistics' }],
  ['tracker-detail-2', async (p) => { await home(p, '#trackers'); await p.locator('[data-open]').nth(1).click(); await sleep(500); }, { changed: 'tracker page: streak tile, day-of-week and session-length charts, a year of days, statistics' }],
  ['tracker-editor', async (p) => { await home(p, '#trackers'); await p.locator('[data-new]').first().click(); await sleep(300); }, { changed: 'Number and Words tracker types' }],
  ['timers', async (p) => { await home(p, '#trackers'); await go(p, '#timers'); }],
  ['settings', async (p) => { await go(p, '#settings'); }, { changed: 'Study section: speech, voices, handwriting check' }],
  ['settings-bottom', async (p) => { await p.evaluate(() => { const v = document.querySelector('#view'); const s = [...document.querySelectorAll('#view, #view *')].find((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)); (s || v).scrollTop = 99999; }); await sleep(200); }, { changed: 'Study credits (German, Japanese, kanji, maps)' }],
  ['goal-editor', async (p) => { await go(p, '#goals'); await p.locator('[data-new-goal]').first().click(); await sleep(300); }],
  ['reminder-editor', async (p) => { await closeModals(p); await go(p, '#todo'); await p.locator('[data-new-rem]').first().click(); await sleep(300); }],
  ['quote-settings', async (p) => { await closeModals(p); await go(p, '#today'); await p.click('[data-quote-settings]'); await sleep(300); }],
  ['dark-today', async (p) => { await closeModals(p); await setTheme(p, 'dark'); await go(p, '#today'); }],
  ['dark-calendar', async (p) => { await go(p, '#calendar'); await p.locator('.seg button', { hasText: 'Week' }).click(); await sleep(250); }],
  ['dark-goals', (p) => go(p, '#goals')],
  ['dark-trackers', async (p) => { await home(p, '#trackers'); await p.locator('[data-open]').nth(1).click(); await sleep(500); }, { changed: 'tracker page: streak tile, more charts, statistics' }],
  ['dark-settings', (p) => go(p, '#settings'), { changed: 'Study section: speech, voices, handwriting check' }],
  ['dark-editor', async (p) => { await go(p, '#routine'); await p.locator('.ev:not(.ev-ghost)', { hasText: 'Gym' }).first().click(); await sleep(300); }],
  // New in Cadence 2 (no Electron counterpart): the multiple-choice Test. Last, so the shared scenes see the same random numbers.
  ['geo-hub', async (p) => { await home(p, '#cards'); await p.locator('[data-open-geo]').click(); await sleep(300); }, { rustOnly: true }],
  ['geo-map', async (p) => { await p.locator('[data-start="all:names"]').click(); await p.waitForSelector('.geo-all .gm-c'); await p.locator('[data-live]').fill('Canada'); await sleep(400); }, { rustOnly: true }],
  ['study-test', async (p) => { await home(p, '#cards'); await p.locator('[data-open-set]').first().click(); await sleep(200); await p.locator('[data-test]').click(); await sleep(300); }, { rustOnly: true }],
  ['study-test-answered', async (p) => { await p.keyboard.press('2'); await sleep(450); }, { rustOnly: true }],
  ['study-test-results', async (p) => {
    for (let i = 0; i < 40 && !(await p.locator('.test-results').count()); i++) {
      if (await p.locator('[data-tnext]').count()) await p.keyboard.press('Enter'); else await p.keyboard.press(String((i % 2) + 1));
      await sleep(120);
    }
    await sleep(400);
  }, { rustOnly: true }],
];

async function setTheme(p, theme) {
  await go(p, '#settings');
  await p.click(`[data-setting="theme"] [data-v="${theme}"]`);
  await sleep(300);
}

async function seedFolder() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-visual-'));
  fs.writeFileSync(path.join(dir, 'cadence-data.json'), JSON.stringify(fixture()));
  return dir;
}

async function capture(name, page, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const log = [];
  for (const [scene, act, opt = {}] of SCENES) {
    if (opt.rustOnly && name !== 'rust') continue;
    try {
      await act(page);
      await page.mouse.move(W - 2, H - 2);
      await sleep(150);
      await page.screenshot({ path: path.join(dir, `${scene}.png`), scale: 'css', animations: 'disabled' });
    } catch (e) {
      log.push(`${scene}: ${e.message.split('\n')[0]}`);
    }
  }
  if (log.length) console.log(`${name} scene errors:\n  ${log.join('\n  ')}`);
}

async function runElectron() {
  const userData = await seedFolder();
  const app = await electron.launch({ args: [path.join(ROOT, 'legacy-electron')], env: { ...process.env, CADENCE_USER_DATA: userData, CADENCE_SHOW: '1' } });
  const win = await app.firstWindow();
  await win.waitForSelector('body.ready');
  await win.setViewportSize({ width: W, height: H });
  await win.addInitScript(INIT);
  await win.reload();
  await win.waitForSelector('body.ready');
  await sleep(500);
  await capture('electron', win, path.join(OUT, 'electron'));
  await app.close();
  await removeDir(userData);
}

async function runRust() {
  const userData = await seedFolder();
  const app = await launch({ userData });
  await app.hook('setSize', [W, H]);
  await app.win.setViewportSize({ width: W, height: H });
  await app.ctx.addInitScript(INIT);
  await app.win.reload();
  await app.win.waitForSelector('body.ready');
  await sleep(500);
  await capture('rust', app.win, path.join(OUT, 'rust'));
  if (app.errors.length) console.log('rust console errors:', app.errors);
  await app.close();
  await removeDir(userData);
}

function compare() {
  const dDir = path.join(OUT, 'diff');
  fs.mkdirSync(dDir, { recursive: true });
  const rows = [];
  let worst = 0;
  for (const [scene, , opt = {}] of SCENES) {
    const fa = path.join(OUT, 'electron', `${scene}.png`);
    const fb = path.join(OUT, 'rust', `${scene}.png`);
    if (opt.rustOnly) { rows.push([scene, fs.existsSync(fb) ? 'new' : 'missing', 'Rust only, look by eye']); if (!fs.existsSync(fb)) worst = 100; continue; }
    if (!fs.existsSync(fa) || !fs.existsSync(fb)) { rows.push([scene, 'missing']); worst = 100; continue; }
    const a = PNG.sync.read(fs.readFileSync(fa));
    const b = PNG.sync.read(fs.readFileSync(fb));
    if (a.width !== b.width || a.height !== b.height) { rows.push([scene, `size ${a.width}x${a.height} vs ${b.width}x${b.height}`]); worst = 100; continue; }
    for (const m of MASKS) {
      for (let y = m.y; y < Math.min(a.height, m.y + m.h); y++) {
        for (let x = m.x; x < Math.min(a.width, m.x + m.w); x++) {
          const i = (y * a.width + x) * 4;
          for (let k = 0; k < 4; k++) b.data[i + k] = a.data[i + k];
        }
      }
    }
    const diff = new PNG({ width: a.width, height: a.height });
    const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.12, includeAA: false });
    const pct = (100 * n) / (a.width * a.height);
    // electron | rust | diff, for a look by eye
    const side = new PNG({ width: a.width * 3, height: a.height });
    for (const [img, off] of [[a, 0], [b, a.width], [diff, a.width * 2]]) PNG.bitblt(img, side, 0, 0, a.width, a.height, off, 0);
    fs.writeFileSync(path.join(dDir, `${scene}.png`), PNG.sync.write(side));
    if (!opt.changed) worst = Math.max(worst, pct);
    rows.push([scene, `${pct.toFixed(3)}%`, opt.changed ? `changed on purpose (${opt.changed})` : pct > LIMIT ? 'DIFFERENT' : 'same']);
  }
  console.log('\nscreen                 differing pixels');
  for (const r of rows) console.log(`  ${r[0].padEnd(20)} ${r.slice(1).join('  ')}`);
  const bad = rows.filter((r) => r[1] === 'missing' || r[1].startsWith('size') || r[2] === 'DIFFERENT');
  const same = rows.filter((r) => r[2] === 'same').length;
  const compared = rows.filter((r) => r[2] === 'same' || r[2] === 'DIFFERENT').length;
  console.log(`\n${same}/${compared} unchanged screens match (limit ${LIMIT}% of pixels); worst ${worst.toFixed(3)}%; ${rows.length - compared - bad.length} changed or new on purpose`);
  return bad.length === 0;
}

(async () => {
  const only = process.argv[2]; // electron | rust | compare
  if (only !== 'compare') {
    if (only !== 'rust') { fs.rmSync(path.join(OUT, 'electron'), { recursive: true, force: true }); await runElectron(); }
    if (only !== 'electron') { fs.rmSync(path.join(OUT, 'rust'), { recursive: true, force: true }); await runRust(); }
  }
  process.exit(compare() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
