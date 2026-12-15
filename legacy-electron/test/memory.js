// Memory check: measures Cadence's whole process tree at idle, after using every page,
// while an alarm rings, after it's dismissed, and while hidden in the tray.
// Silent (volume ~0) and never takes focus. Run: node test/memory.js [--gpu]
const { _electron: electron } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-mem-'));
const GPU = process.argv.includes('--gpu');

function tree(rootPid) {
  const ps = `$all = Get-CimInstance Win32_Process; $ids = @(${rootPid}); do { $n = $ids.Count; $ids = @($ids + ($all | ? { $ids -contains $_.ParentProcessId } | % ProcessId) | Select -Unique) } while ($ids.Count -ne $n); $all | ? { $ids -contains $_.ProcessId } | % { $t = if ($_.CommandLine -match '--type=([a-z-]+)') { $matches[1] } else { 'main' }; if ($_.CommandLine -match '--utility-sub-type=([a-zA-Z.]+)') { $t += ':' + $matches[1] }; '{0}|{1}|{2}' -f $t, $_.PrivatePageCount, $_.WorkingSetSize }`;
  return execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean)
    .map((l) => { const [type, p, w] = l.split('|'); return { type, priv: +p / 1048576, ws: +w / 1048576 }; });
}
const results = [];
function report(label, procs) {
  const priv = procs.reduce((n, p) => n + p.priv, 0), ws = procs.reduce((n, p) => n + p.ws, 0);
  results.push({ label, priv, ws, n: procs.length });
  if (process.env.MEM_DETAIL) for (const p of procs) console.log(`    ${p.type.padEnd(30)} ${p.priv.toFixed(1)} / ${p.ws.toFixed(1)}`);
  console.log(`${label.padEnd(34)} private ${priv.toFixed(0).padStart(4)} MB   working set ${ws.toFixed(0).padStart(4)} MB   ${procs.length} processes  (${procs.map((p) => p.type.replace('utility:', '')).join(', ')})`);
}

(async () => {
  const app = await electron.launch({ args: [ROOT], env: { ...process.env, CADENCE_USER_DATA: userData, CADENCE_SHOW: '1', CADENCE_GPU: GPU ? '1' : '0', CADENCE_POPUP_FREE_MS: '3000' } });
  const pid = app.process().pid;
  const win = await app.firstWindow();
  await win.waitForSelector('body.ready');
  await app.evaluate(() => { global.cadenceMainFocused = false; });
  // Practically inaudible, but still runs the real audio paths.
  await win.evaluate(async () => { const s = await import('./js/store.js'); s.commit((d) => { d.settings.volume = 0.0001; d.settings.sound = 'bowl'; d.settings.bringToFront = false; }); });
  const wait = (ms) => win.waitForTimeout(ms);
  // Sound still works with audio running in the main process: both playback clocks advance.
  const audioOk = await win.evaluate(async () => {
    const a = new Audio('../assets/sounds/singing-bowl.ogg');
    a.volume = 0.0001;
    await a.play();
    const ac = new AudioContext();
    const o = ac.createOscillator(), g = ac.createGain();
    g.gain.value = 0.0001; o.connect(g).connect(ac.destination); o.start();
    await new Promise((r) => setTimeout(r, 1200));
    const res = { recording: a.currentTime, synth: ac.currentTime, state: ac.state };
    a.pause(); o.stop(); await ac.close();
    return res;
  });
  console.log('audio check:', JSON.stringify(audioOk));
  if (!(audioOk.recording > 0.8 && audioOk.synth > 0.8 && audioOk.state === 'running')) { console.error('FAIL: audio did not play'); process.exit(1); }
  const gcOk = await win.evaluate(() => typeof gc === 'function');
  console.log('page can tidy up when hidden:', gcOk);
  await wait(4000);
  report('Idle after start', tree(pid));

  for (const v of ['todo', 'goals', 'cards', 'calendar', 'routine', 'trackers', 'timers', 'settings', 'today']) { await win.evaluate((h) => { location.hash = h; }, `#${v}`); await wait(400); }
  await wait(3000);
  report('After visiting every page', tree(pid));

  await win.evaluate(async () => { (await import('./js/alarms.js')).startTimer(1, 'Memory check'); });
  await wait(3500);
  const ringing = tree(pid);
  report('Alarm ringing (pop-up + sound)', ringing);
  const popupPage = app.windows().find((w) => w.url().includes('popup.html'));
  if (popupPage) await popupPage.click('[data-a="dismiss"]');
  await win.evaluate(async () => { (await import('./js/sounds.js')).playSound('chime', 0.0001); });
  await wait(9000);
  const after = tree(pid);
  report('8 s after dismissing', after);

  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().forEach((w) => w.hide()); });
  await wait(5000);
  report('Hidden in the tray', tree(pid));

  const popupGone = !app.windows().some((w) => w.url().includes('popup.html'));
  const renderers = after.filter((p) => p.type === 'renderer').length;
  const audio = after.filter((p) => /audio/i.test(p.type)).length;
  console.log(`\npop-up window freed: ${popupGone} · renderers after dismiss: ${renderers} · audio processes after dismiss: ${audio}`);
  // A later alarm brings the freed pop-up back, already filled in.
  await win.evaluate(async () => { (await import('./js/alarms.js')).startTimer(1, 'Second alarm'); });
  await wait(3500);
  const pp = app.windows().find((w) => w.url().includes('popup.html'));
  const back = !!pp && (await pp.locator('.pp-title').first().textContent()) === 'Second alarm'
    && await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.getTitle() === 'Cadence alarm' && w.isVisible()));
  console.log('pop-up comes back for the next alarm:', back);
  if (!back) { console.error('FAIL: pop-up did not come back'); process.exit(1); }
  await app.close();
  fs.rmSync(userData, { recursive: true, force: true });
  if (!popupGone || renderers > 1) { console.error('FAIL: something stayed in memory after the alarm'); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
