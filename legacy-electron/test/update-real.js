// Real update test: a packaged Cadence (on a throwaway data folder) presses Settings > Updates > "Update now"
// for a newer installer, quits, and the installer updates the installed Cadence and reopens it normally.
// Usage: node test/update-real.js <folder with packaged Cadence.exe> <expected new version>
// This really installs the update over the installed Cadence (and closes it while installing).
const { _electron: electron } = require('playwright');
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const [appDir, expect] = process.argv.slice(2);
const installedExe = path.join(process.env.LOCALAPPDATA, 'Programs', 'Cadence', 'Cadence.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const installedVersion = () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${installedExe}').VersionInfo.ProductVersion`]).toString().trim();
const running = () => execFileSync('powershell', ['-NoProfile', '-Command', "Get-Process Cadence -ErrorAction SilentlyContinue | ForEach-Object { $_.Path }"]).toString().split(/\r?\n/).filter(Boolean);

(async () => {
  const fail = (m) => { console.error('FAIL: ' + m); process.exit(1); };
  console.log(`installed before: ${installedVersion()}`);
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-upd-real-'));
  const app = await electron.launch({ executablePath: path.join(appDir, 'Cadence.exe'), env: { ...process.env, CADENCE_USER_DATA: ud, CADENCE_SHOW: '1', CADENCE_UPDATE_REAL: '1' } });
  const win = await app.firstWindow();
  await win.waitForSelector('body.ready');
  await win.evaluate(async () => { const s = await import('./js/store.js'); s.commit((d) => { d.settings.sound = 'none'; d.settings.quoteRemind = false; }); });
  await win.evaluate(() => { location.hash = '#settings'; });
  await win.waitForSelector('[data-updates] [data-upd-install]', { timeout: 8000 }).catch(() => {});
  const text = (await win.locator('[data-updates]').textContent()).replace(/\s+/g, ' ');
  console.log(`settings says: ${text.slice(0, 160)}`);
  if (!text.includes(`Version ${expect} is ready`)) fail('the update was not offered');
  // Watch the process itself: Playwright's own 'close' only fires once the installer, which inherits its pipes, ends.
  const pid = app.process().pid;
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  await win.click('[data-upd-install]');
  await win.locator('.modal .btn.primary').click();
  const t0 = Date.now();
  for (let i = 0; i < 100 && alive(); i++) await sleep(50);
  if (alive()) fail('Cadence did not close for the update');
  console.log(`test copy closed after ${Date.now() - t0} ms`);
  // The installer replaces the installed app, then opens it again (normal data folder).
  let v = '';
  let procs = [];
  for (let i = 0; i < 120; i++) {
    await sleep(1000);
    v = installedVersion();
    procs = running();
    if (v.startsWith(expect) && procs.some((p) => p.toLowerCase() === installedExe.toLowerCase())) break;
  }
  console.log(`installed after: ${v}; running: ${[...new Set(procs)].join(', ') || 'nothing'} (${Math.round((Date.now() - t0) / 1000)} s)`);
  if (!v.startsWith(expect)) fail('the installed version did not change');
  if (!procs.some((p) => p.toLowerCase() === installedExe.toLowerCase())) fail('the installed Cadence was not reopened');
  if (procs.some((p) => p.toLowerCase().startsWith(appDir.toLowerCase().replace(/\//g, '\\')))) fail('the test copy is still running');
  console.log('real update OK');
})().catch((e) => { console.error(e); process.exit(1); });
