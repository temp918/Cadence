// Launches the Rust build of Cadence for tests: a throwaway data folder (real data is never touched),
// the window on the second monitor without taking focus, and Playwright attached over CDP.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');

const ROOT = path.join(__dirname, '..');
const EXE = process.env.CADENCE_EXE || path.join(ROOT, 'target', process.env.CADENCE_PROFILE || 'debug', 'cadence.exe');

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Delete a folder, waiting for WebView2 to let go of its files. */
async function removeDir(dir) {
  for (let i = 0; i < 40; i++) {
    try { fs.rmSync(dir, { recursive: true, force: true }); return; } catch { await sleep(250); }
  }
}

/**
 * Start Cadence. Returns { proc, browser, win, popup(), invoke, hook, errors, close }.
 * opts.userData reuses a data folder (for restart tests); opts.env adds environment variables.
 */
async function launch(opts = {}) {
  const ownData = !opts.userData;
  const userData = opts.userData || fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-test-'));
  const port = await freePort();
  const env = { ...process.env, CADENCE_USER_DATA: userData, CADENCE_CDP_PORT: String(port), CADENCE_SHOW: '1', ...(opts.env || {}) };
  const proc = spawn(EXE, opts.args || [], { env, stdio: ['ignore', 'inherit', 'inherit'] });
  let exited = false;
  proc.on('exit', () => { exited = true; });
  let browser;
  for (let i = 0; i < 150 && !browser && !exited; i++) {
    try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch { await sleep(100); }
  }
  if (!browser) throw new Error('Cadence did not start (no CDP)');
  const ctx = browser.contexts()[0];
  const find = (name) => ctx.pages().find((p) => p.url().endsWith(`/${name}`) || p.url().includes(`/${name}#`) || p.url().includes(`/${name}?`));
  let win;
  for (let i = 0; i < 100 && !(win = find('index.html')); i++) await sleep(100);
  if (!win) throw new Error('main window page not found');
  const errors = [];
  const watch = (p, prefix) => {
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`${prefix}${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`${prefix}pageerror: ${e.message}`));
  };
  watch(win, '');
  win.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  ctx.on('page', (p) => watch(p, 'popup: '));
  await win.waitForSelector('body.ready', { timeout: 20000 });
  const invoke = (cmd, args) => win.evaluate(([c, a]) => window.__TAURI_INTERNALS__.invoke(c, a || {}), [cmd, args]);
  const hook = (name, value) => invoke('test_hook', { name, value });
  const popup = () => find('popup.html') || null;
  // keep: leave the data folder (a restart test launches again on it).
  const close = async ({ keep = false } = {}) => {
    try { await browser.close(); } catch {}
    if (!exited) {
      proc.kill();
      for (let i = 0; i < 50 && !exited; i++) await sleep(100);
    }
    if (ownData && !keep) await removeDir(userData);
  };
  return { proc, browser, ctx, win, popup, invoke, hook, errors, close, userData, isExited: () => exited };
}

module.exports = { launch, removeDir, ROOT, EXE, sleep };
