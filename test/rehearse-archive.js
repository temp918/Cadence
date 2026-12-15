// One-off rehearsal: a copy of the real data with German, Japanese and Spanish archived, opened in the
// test build. The real data is only read (copied), never written.
const { launch, removeDir, sleep } = require('./harness');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-rehearse-'));
  fs.copyFileSync(path.join(process.env.APPDATA, 'Cadence', 'cadence-data.json'), path.join(dir, 'cadence-data.json'));
  console.log(execFileSync(process.execPath, [process.argv[2], path.join(dir, 'cadence-data.json')], { encoding: 'utf8' }));
  let app = await launch({ userData: dir });
  const T = (name, ...a) => app.win.evaluate(([n, x]) => window.__cadenceTest[n](...x), [name, a]);
  try {
    await sleep(1500);
    await app.win.evaluate(() => { location.hash = 'cards'; });
    await app.win.waitForSelector('[data-open-archive]', { timeout: 20000 });
    const shown = await app.win.$$eval('.fc-browse [data-open-folder]', (els) => els.map((e) => e.dataset.openFolder));
    console.log('Study shows folders:', shown.join(', '));
    console.log('Archive link:', await app.win.$eval('[data-open-archive]', (e) => e.textContent));
    await app.win.screenshot({ path: path.join(__dirname, 'shots', 'rehearse-study.png') });
    await app.win.click('[data-open-archive]');
    await app.win.waitForSelector('.fc-archive-page');
    console.log('Archive has:', (await app.win.$$eval('.fc-archive-page [data-open-folder]', (els) => els.map((e) => e.dataset.openFolder))).join(', '));
    await T('saveNow');
    await app.close({ keep: true });
    app = await launch({ userData: dir });
    await sleep(1500);
    const d = await app.win.evaluate(() => window.__cadenceTest.data());
    console.log('after restart:', d.folders.map((f) => `${f.id}=${f.archived ? 'archived' : 'shown'}`).join(', '), '| decks', d.decks.length);
    console.log('errors:', app.errors.length ? app.errors.join(' | ') : 'none');
  } finally {
    await app.close();
    await removeDir(dir);
  }
})().catch((e) => { console.error(e); process.exit(1); });
