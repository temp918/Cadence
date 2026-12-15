// Quick check: the Rust build boots, every view renders without errors, and data saves.
const { launch, sleep } = require('./harness');
const path = require('path');
const fs = require('fs');

(async () => {
  const app = await launch();
  const { win } = app;
  await app.hook('setSize', [1400, 900]);
  await sleep(300);
  const shots = path.join(__dirname, 'shots', 'smoke');
  fs.mkdirSync(shots, { recursive: true });
  for (const v of ['today', 'todo', 'goals', 'cards', 'calendar', 'routine', 'trackers', 'timers', 'settings']) {
    await win.evaluate((h) => { location.hash = `#${h}`; }, v);
    await sleep(300);
    const n = await win.locator('#view > *').count();
    console.log(`${v}: ${n ? 'ok' : 'EMPTY'}`);
    await win.screenshot({ path: path.join(shots, `${v}.png`) });
  }
  await win.evaluate(() => window.__cadenceTest.commit((d) => { d.tasks.push({ id: 'x1', text: 'smoke', date: '2026-01-01', done: false }); }));
  await win.evaluate(() => window.__cadenceTest.saveNow());
  const saved = JSON.parse(fs.readFileSync(path.join(app.userData, 'cadence-data.json'), 'utf8'));
  console.log('saved todo:', saved.tasks.some((t) => t.text === 'smoke'));
  console.log('errors:', app.errors.length ? app.errors : 'none');
  await app.close();
  process.exit(app.errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
