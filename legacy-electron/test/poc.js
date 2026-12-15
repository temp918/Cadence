const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-poc-'));
  const exe = path.join(__dirname, '..', 'target', 'debug', 'cadence.exe');
  const proc = spawn(exe, [], { env: { ...process.env, CADENCE_USER_DATA: userData, CADENCE_CDP_PORT: '9333', CADENCE_SHOW: '1' }, stdio: 'inherit' });
  let browser;
  for (let i = 0; i < 100 && !browser; i++) { try { browser = await chromium.connectOverCDP('http://127.0.0.1:9333'); } catch { await new Promise((r) => setTimeout(r, 200)); } }
  const ctx = browser.contexts()[0];
  let page = ctx.pages().find((p) => p.url().includes('index.html'));
  for (let i = 0; !page && i < 50; i++) { await new Promise((r) => setTimeout(r, 200)); page = ctx.pages().find((p) => p.url().includes('index.html')); }
  console.log('url', page.url());
  await page.waitForSelector('body.ready');
  const n = () => page.evaluate(() => +document.getElementById('n').textContent);
  const inv = (cmd, args) => page.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a), [cmd, args]);
  let a = await n(); await page.waitForTimeout(5000); let b = await n(); console.log('visible ticks/5s', b - a);
  await inv('test_hook', { name: 'hideMain' }); a = await n(); await page.waitForTimeout(20000); b = await n(); console.log('hidden ticks/20s', b - a);
  await inv('test_hook', { name: 'showMain' });
  await inv('win_minimize'); a = await n(); await page.waitForTimeout(10000); b = await n(); console.log('minimized ticks/10s', b - a);
  const s = await page.evaluate(() => getComputedStyle(document.querySelector('.titlebar')).webkitAppRegion || getComputedStyle(document.querySelector('.titlebar')).getPropertyValue('app-region'));
  console.log('app-region', s);
  proc.kill();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
