const { app, BrowserWindow, ipcMain, Tray, Menu, Notification, nativeTheme, dialog, shell, nativeImage, screen, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

// Pictures attached to blocks, to-dos, goals, trackers and flashcards are files in the data folder,
// served to the pages as cadence-img://i/<id> (full size) and cadence-img://t/<id> (thumbnail).
protocol.registerSchemesAsPrivileged([{ scheme: 'cadence-img', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

const APP_ID = 'com.geovian.cadence';
// Tests point this at a throwaway folder so they never touch real data.
if (process.env.CADENCE_USER_DATA) app.setPath('userData', process.env.CADENCE_USER_DATA);
const IS_TEST = !!process.env.CADENCE_USER_DATA;

let win = null;
let tray = null;
let quitting = false;
let closeToTray = true;
let trayHintShown = false;

const dataFile = () => path.join(app.getPath('userData'), 'cadence-data.json');

// ---------- persistence ----------
function readData() {
  for (const f of [dataFile(), dataFile() + '.bak']) {
    try {
      if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch (e) {
      console.error('Could not read', f, e);
    }
  }
  return null;
}

// ---------- memory ----------
// Cadence is flat 2D UI, so software rendering is plenty. Skipping GPU acceleration saves ~70 MB,
// and running the network service in the main process (Cadence only loads its own files) saves a
// whole process. Settings > "Graphics acceleration" turns the GPU back on (after a restart).
const GPU_ON = (() => {
  if (process.env.CADENCE_GPU) return process.env.CADENCE_GPU === '1';
  try { return readData()?.settings?.gpu === true; } catch { return false; }
})();
if (!GPU_ON) app.disableHardwareAcceleration();
// Alarm sounds play in the main process too, instead of an audio process that lingers after the first alarm.
app.commandLine.appendSwitch('enable-features', 'NetworkServiceInProcess2');
app.commandLine.appendSwitch('disable-features', 'AudioServiceOutOfProcess');
// Lets the window tidy up its memory when it goes to the tray (see app:background).
app.commandLine.appendSwitch('js-flags', '--expose-gc');
ipcMain.on('app:relaunch', () => { app.relaunch(); quitting = true; app.quit(); });

function writeData(json) {
  // Validate before touching disk so a bad payload can never clobber good data.
  JSON.parse(json);
  const f = dataFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, json, 'utf8');
  if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak');
  fs.renameSync(tmp, f);
}

// ---------- window ----------
function overlayColors() {
  const dark = nativeTheme.shouldUseDarkColors;
  return { color: dark ? '#1c1c1e' : '#f6f6f7', symbolColor: dark ? '#e8e8ea' : '#2a2a2e', height: 44 };
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/**
 * Tests run on a second monitor when there is one, so they stay out of the way on the main screen.
 * CADENCE_TEST_DISPLAY=primary keeps them on the main screen.
 */
function testDisplay() {
  if (!IS_TEST || process.env.CADENCE_TEST_DISPLAY === 'primary') return null;
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().find((d) => d.id !== primary.id) || null;
}

function createWindow() {
  const td = testDisplay();
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    ...(td ? { x: td.workArea.x + 40, y: td.workArea.y + 40 } : {}),
    minWidth: 980,
    minHeight: 640,
    title: 'Cadence',
    show: false,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#f6f6f7',
    titleBarStyle: 'hidden',
    titleBarOverlay: overlayColors(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Timers and alarms must keep running while minimized / in the tray.
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      spellcheck: false,
    },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { if (!IS_TEST) win.show(); else if (process.env.CADENCE_SHOW) win.showInactive(); });

  win.on('close', (e) => {
    if (!quitting && closeToTray && tray && !IS_TEST) {
      e.preventDefault();
      win.hide();
      if (!trayHintShown && Notification.isSupported()) {
        trayHintShown = true;
        new Notification({ title: 'Cadence is still running', body: 'Timers and alarms keep working. Open Cadence from the tray icon.', icon: path.join(__dirname, 'assets', 'icon.png') }).show();
      }
    }
  });
  win.on('closed', () => { win = null; if (popup) popup.destroy(); });
  // The pop-up stands in for the window: hide it while Cadence itself is in front.
  for (const ev of ['focus', 'blur', 'show', 'hide', 'minimize', 'restore']) win.on(ev, () => syncPopup());
  // Hidden or minimized: free what the page no longer needs (it keeps running for alarms).
  for (const ev of ['hide', 'minimize']) win.on(ev, () => { if (win) win.webContents.send('app:background'); });

  // Keep links out of the app window.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')));
  tray.setToolTip('Cadence');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Cadence', click: showWindow },
    { type: 'separator' },
    { label: 'Quit Cadence', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
}

// ---------- alarm pop-up ----------
// A small always-on-top card in the corner of the screen (like the Windows Clock timer pop-up).
// It never takes focus, so it can't interrupt typing; clicks on it still work.
let popup = null;
let popupState = { items: [], dark: false };
const POPUP_W = 380;
const POPUP_MARGIN = 14;
let popupHeight = 160;

function mainWindowInFront() {
  if (IS_TEST && typeof global.cadenceMainFocused === 'boolean') return global.cadenceMainFocused;
  return !!(win && win.isVisible() && !win.isMinimized() && win.isFocused());
}

function placePopup() {
  if (!popup) return;
  const { workArea } = testDisplay() || screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const h = Math.min(popupHeight, workArea.height - POPUP_MARGIN * 2);
  popup.setBounds({
    x: Math.round(workArea.x + workArea.width - POPUP_W - POPUP_MARGIN),
    y: Math.round(workArea.y + workArea.height - h - POPUP_MARGIN),
    width: POPUP_W,
    height: Math.round(h),
  });
}

function createPopup() {
  popup = new BrowserWindow({
    width: POPUP_W,
    height: popupHeight,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    title: 'Cadence alarm',
    backgroundColor: popupState.dark ? '#222225' : '#ffffff',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'popup-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  popup.setAlwaysOnTop(true, 'pop-up-menu');
  popup.removeMenu();
  // Tests run it invisibly so nothing flashes on the user's screen.
  if (IS_TEST && !process.env.CADENCE_POPUP_VISIBLE) { popup.setOpacity(0); popup.setIgnoreMouseEvents(true); }
  popup.loadFile(path.join(__dirname, 'renderer', 'popup.html'));
  popup.webContents.on('did-finish-load', () => popup && popup.webContents.send('popup:state', popupState));
  popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  popup.webContents.on('will-navigate', (e) => e.preventDefault());
  popup.on('closed', () => { popup = null; });
}

let popupFreeTimer = null;
const POPUP_FREE_MS = IS_TEST ? +(process.env.CADENCE_POPUP_FREE_MS || 15000) : 15000;
function syncPopup() {
  const show = popupState.items.length > 0 && !mainWindowInFront();
  clearTimeout(popupFreeTimer);
  if (!show) {
    if (popup && popup.isVisible()) popup.hide();
    // Nothing ringing: close the pop-up so its renderer process doesn't sit in memory all day.
    if (popup && !popupState.items.length) popupFreeTimer = setTimeout(() => { if (popup && !popup.isVisible()) popup.destroy(); }, POPUP_FREE_MS);
    return;
  }
  if (!popup) {
    createPopup();
    // Show once its content has painted, so a fresh pop-up never flashes empty.
    popup.once('ready-to-show', () => { if (popup && !popup.isVisible() && popupState.items.length && !mainWindowInFront()) { placePopup(); popup.showInactive(); } });
    return;
  }
  popup.webContents.send('popup:state', popupState);
  if (!popup.isVisible()) {
    placePopup();
    popup.showInactive();
  }
}
if (IS_TEST) global.cadenceSyncPopup = syncPopup;

ipcMain.on('popup:update', (_e, st) => {
  popupState = { items: Array.isArray(st.items) ? st.items : [], dark: !!st.dark };
  if (popup) popup.setBackgroundColor(popupState.dark ? '#222225' : '#ffffff');
  syncPopup();
});
ipcMain.on('popup:size', (_e, h) => {
  const next = Math.max(96, Math.min(640, Math.ceil(+h || 0)));
  if (next === popupHeight) return;
  popupHeight = next;
  if (popup && popup.isVisible()) placePopup();
});
ipcMain.on('popup:action', (_e, act) => {
  if (act && act.a === 'open') { showWindow(); return; }
  if (win) win.webContents.send('popup:action', act);
});

// ---------- IPC ----------
ipcMain.handle('data:load', () => readData());
ipcMain.handle('data:save', (_e, json) => { writeData(json); return true; });
ipcMain.on('data:save-sync', (e, json) => {
  try { writeData(json); e.returnValue = true; } catch (err) { console.error(err); e.returnValue = false; }
});

ipcMain.on('notify', (_e, { title, body }) => {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(__dirname, 'assets', 'icon.png'), silent: true });
  n.on('click', showWindow);
  n.show();
});

ipcMain.on('attention', (_e, { focus }) => {
  if (!win) return;
  if (focus) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.moveTop();
    win.focus();
  }
  if (!win.isFocused()) win.flashFrame(true);
});

ipcMain.on('status', (_e, { title, progress, mode, tooltip }) => {
  if (!win) return;
  win.setTitle(title || 'Cadence');
  if (progress == null) win.setProgressBar(-1);
  else win.setProgressBar(Math.max(0, Math.min(1, progress)), { mode: mode || 'normal' });
  if (tray) tray.setToolTip(tooltip || 'Cadence');
});

ipcMain.on('settings:apply', (_e, s) => {
  closeToTray = !!s.closeToTray;
  nativeTheme.themeSource = s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system';
  if (win) {
    try { win.setTitleBarOverlay(overlayColors()); } catch { /* not supported */ }
    win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#f6f6f7');
  }
  if (app.isPackaged && !IS_TEST) app.setLoginItemSettings({ openAtLogin: !!s.launchAtLogin });
});

nativeTheme.on('updated', () => {
  if (win) { try { win.setTitleBarOverlay(overlayColors()); } catch { /* ignore */ } }
});

ipcMain.handle('file:save', async (_e, { defaultName, content, filters }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), defaultName), filters });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, content, 'utf8');
  return r.filePath;
});

ipcMain.handle('file:open', async (_e, { filters }) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
  if (r.canceled || !r.filePaths.length) return null;
  return fs.readFileSync(r.filePaths[0], 'utf8');
});

// ---------- images ----------
// ids look like "im-lx2k9a7f3q.jpg"; built-in pictures (the default quote) live in assets/images.
const IMG_ID = /^im-[a-z0-9]{6,32}\.(jpg|png|gif|webp)$/;
const BUILTIN_IMG = /^[a-z0-9-]+\.(jpg|png)$/;
const imagesDir = () => path.join(app.getPath('userData'), 'images');
const thumbOf = (id) => id.replace(/\.[a-z]+$/, '.t.jpg');
function imagePath(id, thumb) {
  if (IMG_ID.test(id)) {
    const t = thumb && path.join(imagesDir(), thumbOf(id));
    if (t && fs.existsSync(t)) return t;
    return path.join(imagesDir(), id);
  }
  if (BUILTIN_IMG.test(id)) return path.join(__dirname, 'assets', 'images', id);
  return null;
}
function newImageId(ext) {
  return `im-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}`;
}
function registerImageProtocol() {
  protocol.handle('cadence-img', (req) => {
    const u = new URL(req.url);
    const id = decodeURIComponent(u.pathname.replace(/^\//, ''));
    const p = imagePath(id, u.hostname === 't');
    if (!p || !fs.existsSync(p)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(p).toString());
  });
}
ipcMain.handle('images:save', (_e, { bytes, ext, thumb }) => {
  if (!['jpg', 'png', 'gif', 'webp'].includes(ext)) throw new Error('unsupported image type');
  const buf = Buffer.from(bytes);
  if (!buf.length || buf.length > 40 * 1024 * 1024) throw new Error('image too large');
  fs.mkdirSync(imagesDir(), { recursive: true });
  const id = newImageId(ext);
  fs.writeFileSync(path.join(imagesDir(), id), buf);
  if (thumb && thumb.byteLength) fs.writeFileSync(path.join(imagesDir(), thumbOf(id)), Buffer.from(thumb));
  return id;
});
// Backups carry the pictures inside the backup file.
ipcMain.handle('images:read', (_e, id) => {
  if (!IMG_ID.test(id)) return null;
  const p = path.join(imagesDir(), id);
  return fs.existsSync(p) ? fs.readFileSync(p).toString('base64') : null;
});
ipcMain.handle('images:write', (_e, { id, base64 }) => {
  if (!IMG_ID.test(id) || typeof base64 !== 'string') return false;
  fs.mkdirSync(imagesDir(), { recursive: true });
  fs.writeFileSync(path.join(imagesDir(), id), Buffer.from(base64, 'base64'));
  fs.rmSync(path.join(imagesDir(), thumbOf(id)), { force: true }); // the full picture stands in until a new thumbnail exists
  return true;
});
// Remove pictures nothing refers to any more (run once at startup, when there is no undo history).
ipcMain.handle('images:gc', (_e, keep) => {
  const dir = imagesDir();
  if (!fs.existsSync(dir)) return 0;
  // "im-abc.png" and its thumbnail "im-abc.t.jpg" share the name before the first dot.
  const keepNames = new Set((keep || []).filter((id) => IMG_ID.test(id)).map((id) => id.split('.')[0]));
  let removed = 0;
  for (const f of fs.readdirSync(dir)) {
    if (keepNames.has(f.split('.')[0])) continue;
    const p = path.join(dir, f);
    try {
      // Anything added in the last 10 minutes might belong to a change that's still being made.
      if (Date.now() - fs.statSync(p).mtimeMs < 10 * 60 * 1000) continue;
      fs.rmSync(p, { force: true });
      removed++;
    } catch { /* in use: try again next time */ }
  }
  return removed;
});

ipcMain.on('open-data-folder', () => shell.openPath(app.getPath('userData')));

// ---------- updates ----------
// An update is a newer "Cadence Setup X.Y.Z.exe" (what `npm run dist` builds). Cadence looks for one in the
// update folder (by default Desktop\Cadence\dist), then runs it silently and quits; the installer replaces
// the app and opens it again (--force-run). Data lives in the user's AppData folder, so it isn't touched.
const INSTALLER = /^Cadence Setup (\d+)\.(\d+)\.(\d+)\.exe$/i;
const defaultUpdateDir = () => path.join(app.getPath('desktop'), 'Cadence', 'dist');
const versionParts = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);
function compareVersions(a, b) {
  const x = versionParts(a), y = versionParts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}
const installerVersion = (file) => { const m = INSTALLER.exec(path.basename(file)); return m ? `${+m[1]}.${+m[2]}.${+m[3]}` : null; };

ipcMain.handle('update:info', () => ({ version: app.getVersion(), defaultDir: defaultUpdateDir(), installed: app.isPackaged || IS_TEST }));
ipcMain.handle('update:check', (_e, dir) => {
  const folder = dir || defaultUpdateDir();
  let files = [];
  try { files = fs.readdirSync(folder); } catch { return { dir: folder, missing: true, found: null, newer: false }; }
  let best = null;
  for (const f of files) {
    const v = installerVersion(f);
    if (v && (!best || compareVersions(v, best.version) > 0)) best = { version: v, path: path.join(folder, f) };
  }
  return { dir: folder, missing: false, found: best, newer: !!best && compareVersions(best.version, app.getVersion()) > 0 };
});
ipcMain.handle('update:pick-dir', async (_e, current) => {
  const r = await dialog.showOpenDialog(win, { title: 'Folder with Cadence installers', defaultPath: current || defaultUpdateDir(), properties: ['openDirectory'] });
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
});
ipcMain.handle('update:pick-file', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a Cadence installer', defaultPath: app.getPath('downloads'), properties: ['openFile'], filters: [{ name: 'Cadence installer', extensions: ['exe'] }] });
  if (r.canceled || !r.filePaths.length) return null;
  return { path: r.filePaths[0], version: installerVersion(r.filePaths[0]) };
});
ipcMain.handle('update:install', (_e, file) => {
  if (typeof file !== 'string' || !/\.exe$/i.test(file) || !fs.existsSync(file)) return { ok: false, error: 'The installer wasn’t found.' };
  const args = ['/S', '--updated', '--force-run'];
  // Tests record the install instead of running it (CADENCE_UPDATE_REAL=1 runs it for real).
  if (IS_TEST && process.env.CADENCE_UPDATE_REAL !== '1') { global.cadenceLastUpdate = { file, args }; return { ok: true, test: true }; }
  try {
    const { spawn } = require('child_process');
    // The reopened Cadence must be the normal one, never a test copy pointed at a throwaway data folder.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CADENCE_/i.test(k) && !/^ELECTRON_/i.test(k)));
    spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true, env }).unref();
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
  // Leave quickly so the installer can replace the files; it opens Cadence again when it's done.
  quitting = true;
  setTimeout(() => app.quit(), 300);
  return { ok: true };
});
ipcMain.on('window:focus-from-renderer', showWindow);

// ---------- lifecycle ----------
if (!IS_TEST && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  app.setAppUserModelId(APP_ID);
  app.whenReady().then(() => {
    registerImageProtocol();
    createWindow();
    if (!IS_TEST) createTray();
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => app.quit());
  app.on('activate', () => { if (!win) createWindow(); else showWindow(); });
}
