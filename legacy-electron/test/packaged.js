// Smoke test the packaged exe: boots, loads all pages, no errors, saves data.
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-pkg-'));
  const exe = path.join(__dirname, '..', 'dist', 'win-unpacked', 'Cadence.exe');
  const app = await electron.launch({ executablePath: exe, env: { ...process.env, CADENCE_USER_DATA: ud, CADENCE_SHOW: '1' } });
  const win = await app.firstWindow();
  const errs = [];
  win.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  win.on('pageerror', (e) => errs.push(e.message));
  await win.waitForSelector('body.ready');
  for (const v of ['today', 'todo', 'goals', 'cards', 'calendar', 'routine', 'trackers', 'timers', 'settings']) {
    await win.evaluate((h) => { location.hash = '#' + h; }, v);
    await win.waitForTimeout(200);
    if (!(await win.locator(`.page.${v === 'routine' ? 'routine' : v}-page, .page`).count())) errs.push('page missing: ' + v);
  }
  // Every bundled sound file loads from inside the packaged app (without playing it).
  const bad = await win.evaluate(async () => {
    const { SOUNDS } = await import('./js/sounds.js');
    const out = [];
    for (const s of SOUNDS.filter((x) => x.file)) {
      const a = new Audio(`../assets/sounds/${s.file}`);
      const okLoad = await new Promise((res) => { a.onloadedmetadata = () => res(a.duration > 1); a.onerror = () => res(false); setTimeout(() => res(false), 5000); });
      if (!okLoad) out.push(s.file);
    }
    return out;
  });
  if (bad.length) errs.push('sounds failed to load: ' + bad.join(', '));
  // The default quote's picture loads from inside the packaged app.
  await win.evaluate(() => { location.hash = '#today'; });
  await win.waitForTimeout(400);
  const quoteImg = await win.evaluate(() => new Promise((res) => {
    const i = document.querySelector('.quote-today img.cimg');
    if (!i) return res('missing');
    const done = () => res(i.naturalWidth === 928 ? 'ok' : `width ${i.naturalWidth}`);
    if (i.complete) done(); else { i.onload = done; i.onerror = () => res('error'); }
  }));
  if (quoteImg !== 'ok') errs.push('default quote picture: ' + quoteImg);
  await win.evaluate(async () => { const s = await import('./js/store.js'); s.commit((d) => d.presets.push(42)); await s.saveNow(); });
  await app.close();
  const saved = JSON.parse(fs.readFileSync(path.join(ud, 'cadence-data.json'), 'utf8'));
  fs.rmSync(ud, { recursive: true, force: true });
  console.log(errs.length ? 'ERRORS: ' + errs.join(' | ') : 'packaged app OK: all pages render, no errors, data saved =', saved.presets.includes(42));
})().catch((e) => { console.error(e); process.exit(1); });
