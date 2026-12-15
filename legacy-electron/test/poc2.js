const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-poc-'));
  const exe = path.join(__dirname, '..', 'target', 'debug', 'cadence.exe');
  const proc = spawn(exe, [], { env: { ...process.env, CADENCE_USER_DATA: userData, CADENCE_CDP_PORT: '9333', CADENCE_SHOW: '1' }, stdio: 'inherit' });
  let browser;
  for (let i = 0; i < 100 && !browser; i++) { try { browser = await chromium.connectOverCDP('http://127.0.0.1:9333'); } catch { await new Promise((r) => setTimeout(r, 200)); } }
  await new Promise((r) => setTimeout(r, 4000)); const page = browser.contexts()[0].pages()[0]; console.log('pages', browser.contexts()[0].pages().map((p) => p.url()));
  page.on('console', (m) => console.log('console', m.type(), m.text()));
  console.log(await page.evaluate(async () => { try { const m = await import('./pkg/cadence_web.js'); await m.default({ module_or_path: new URL('./pkg/cadence_web_bg.wasm', location.href) }); return 'ok'; } catch (e) { return 'ERR ' + e + ' ' + e.stack; } }));
  await page.waitForTimeout(3000);
  console.log(await page.evaluate(() => document.body.className + ' | ' + document.getElementById('app').innerHTML.slice(0, 200)));
  proc.kill(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
