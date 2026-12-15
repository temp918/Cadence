// Memory check: measures Cadence's whole process tree (the app plus its WebView2 processes) at idle, after using
// every page, while an alarm rings, after it's dismissed, and while hidden in the tray. Silent and never takes focus.
//   node test/memory.js           the Rust build
//   node test/memory.js --compare the Rust build, then the old Electron build (legacy-electron/), side by side
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, removeDir, sleep } = require('./harness');

function tree(rootPid) {
  const ps = `$all = Get-CimInstance Win32_Process; $ids = @(${rootPid}); do { $n = $ids.Count; $ids = @($ids + ($all | ? { $ids -contains $_.ParentProcessId } | % ProcessId) | Select -Unique) } while ($ids.Count -ne $n); $all | ? { $ids -contains $_.ProcessId } | % { $t = if ($_.CommandLine -match '--type=([a-z-]+)') { $matches[1] } else { $_.Name }; '{0}|{1}|{2}' -f $t, $_.PrivatePageCount, $_.WorkingSetSize }`;
  return execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean)
    .map((l) => { const [type, p, w] = l.split('|'); return { type, priv: +p / 1048576, ws: +w / 1048576 }; });
}
const sum = (procs) => ({ priv: procs.reduce((n, p) => n + p.priv, 0), ws: procs.reduce((n, p) => n + p.ws, 0), n: procs.length });
const PAGES = ['todo', 'goals', 'cards', 'calendar', 'routine', 'trackers', 'timers', 'settings', 'today'];

async function rust() {
  const app = await launch({ env: { CADENCE_POPUP_FREE_MS: '3000' } });
  const { win } = app;
  const pid = app.proc.pid;
  const out = {};
  const mark = (label) => { out[label] = sum(tree(pid)); };
  await app.hook('setMainFocused', false);
  await win.evaluate(() => window.__cadenceTest.commit((d) => { d.settings.volume = 0.0001; d.settings.sound = 'bowl'; d.settings.bringToFront = false; d.settings.quoteRemind = false; }));
  await sleep(4000);
  mark('Idle after start');
  for (const v of PAGES) { await win.evaluate((h) => { location.hash = h; }, `#${v}`); await sleep(400); }
  await sleep(3000);
  mark('After visiting every page');
  await win.evaluate(() => window.__cadenceTest.startTimer(1, 'Memory check'));
  await sleep(3500);
  mark('Alarm ringing (pop-up + sound)');
  const pp = app.popup();
  if (pp) await pp.click('[data-a="dismiss"]');
  await sleep(9000);
  mark('8 s after dismissing');
  const popupGone = !app.popup();
  await app.hook('hideMain');
  await sleep(5000);
  mark('Hidden in the tray');
  await app.close();
  return { out, popupGone };
}

async function electron() {
  const { _electron } = require('playwright');
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-mem-'));
  const app = await _electron.launch({ args: [path.join(__dirname, '..', 'legacy-electron')], env: { ...process.env, CADENCE_USER_DATA: userData, CADENCE_SHOW: '1', CADENCE_POPUP_FREE_MS: '3000' } });
  const pid = app.process().pid;
  const win = await app.firstWindow();
  await win.waitForSelector('body.ready');
  const out = {};
  const mark = (label) => { out[label] = sum(tree(pid)); };
  await app.evaluate(() => { global.cadenceMainFocused = false; });
  await win.evaluate(async () => { const s = await import('./js/store.js'); s.commit((d) => { d.settings.volume = 0.0001; d.settings.sound = 'bowl'; d.settings.bringToFront = false; d.settings.quoteRemind = false; }); });
  await sleep(4000);
  mark('Idle after start');
  for (const v of PAGES) { await win.evaluate((h) => { location.hash = h; }, `#${v}`); await sleep(400); }
  await sleep(3000);
  mark('After visiting every page');
  await win.evaluate(async () => { (await import('./js/alarms.js')).startTimer(1, 'Memory check'); });
  await sleep(3500);
  mark('Alarm ringing (pop-up + sound)');
  const pp = app.windows().find((w) => w.url().includes('popup.html'));
  if (pp) await pp.click('[data-a="dismiss"]');
  await sleep(9000);
  mark('8 s after dismissing');
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().forEach((w) => w.hide()); });
  await sleep(5000);
  mark('Hidden in the tray');
  await app.close();
  await removeDir(userData);
  return { out };
}

(async () => {
  const compare = process.argv.includes('--compare');
  const r = await rust();
  const e = compare ? await electron() : null;
  console.log(`\n${'private MB (working set MB) procs'.padEnd(34)} ${'Rust'.padStart(16)}${e ? `${'Electron'.padStart(19)}` : ''}`);
  for (const label of Object.keys(r.out)) {
    const f = (x) => `${x.priv.toFixed(0).padStart(5)} (${x.ws.toFixed(0).padStart(4)}) ${String(x.n).padStart(2)}p`;
    console.log(`${label.padEnd(34)} ${f(r.out[label])}${e ? `   ${f(e.out[label])}` : ''}`);
  }
  console.log(`\npop-up window freed after the alarm: ${r.popupGone}`);
  process.exit(r.popupGone ? 0 : 1);
})().catch((err) => { console.error(err); process.exit(1); });
