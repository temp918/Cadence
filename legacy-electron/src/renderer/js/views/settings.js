// Settings: appearance, alarms, app behavior, backups.
import { state, commit, replaceData, settings, flushSync } from '../store.js';
import { SOUNDS, playSound, stopSound, isPlaying } from '../sounds.js';
import { confirmDialog, toast } from '../ui.js';
import { esc, icon, fmtHourLabel, dateKey, $ } from '../util.js';
import { referencedImageIds } from '../images.js';

let root = null;

function seg(name, value, options) {
  return `<div class="seg" data-setting="${name}">${options.map(([v, l]) => `<button data-v="${v}" class="${String(value) === String(v) ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
}
function toggle(name, on) {
  return `<label class="switch"><input type="checkbox" data-toggle="${name}" ${on ? 'checked' : ''}><span></span></label>`;
}
function row(title, desc, control) {
  return `<div class="set-row"><div class="set-text"><div class="set-title">${title}</div>${desc ? `<div class="set-desc">${desc}</div>` : ''}</div><div class="set-ctl">${control}</div></div>`;
}

export function render(container) {
  root = container;
  const s = settings();
  container.innerHTML = `
    <div class="page settings-page">
      <header class="toolbar"><div class="tb-left"><h1>Settings</h1></div></header>
      <div class="settings-wrap">
        <section class="card">
          <div class="card-head"><h2>Appearance</h2></div>
          ${row('Theme', '', seg('theme', s.theme, [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]))}
          ${row('Time format', '', seg('hour12', s.hour12, [[true, '12-hour'], [false, '24-hour']]))}
          ${row('Calendar opens at', 'The hour the Day, Week and Routine grids scroll to.', `<select data-select="scrollHour">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${s.scrollHour === h ? 'selected' : ''}>${fmtHourLabel(h)}</option>`).join('')}</select>`)}
        </section>
        <section class="card">
          <div class="card-head"><h2>Alarms</h2></div>
          ${row('Sound', 'Recorded sounds play through once, then repeat gently while the alarm is up.', `<div class="inline"><select data-select="sound" aria-label="Alarm sound">${soundOptions(s.sound)}</select><button class="btn sm" data-test>${icon('play', 14)}Play</button></div>`)}
          ${row('Volume', '', `<input type="range" min="0" max="1" step="0.05" value="${s.volume}" data-range="volume" aria-label="Volume">`)}
          ${row('Pop-up when a timer is done', 'A small window in the corner of your screen with Dismiss and snooze buttons, even while you’re in another app.', toggle('popup', s.popup !== false))}
          ${row('Bring Cadence to the front', 'Also bring the whole Cadence window on top when something rings.', toggle('bringToFront', s.bringToFront))}
        </section>
        <section class="card">
          <div class="card-head"><h2>App</h2></div>
          ${row('Keep running in the tray', 'Closing the window keeps timers and alarms running. Quit from the tray icon.', toggle('closeToTray', s.closeToTray))}
          ${row('Open at sign-in', 'Start Cadence when you sign in to Windows (installed app only).', toggle('launchAtLogin', s.launchAtLogin))}
          ${row('Graphics acceleration', 'Use the graphics card for drawing. Slightly smoother animation, but about 70 MB more memory. Off keeps Cadence light. Applies after a restart.', toggle('gpu', s.gpu))}
        </section>
        <section class="card">
          <div class="card-head"><h2>Data</h2></div>
          ${row('Backup', 'Save everything (routine, blocks, trackers, timers, settings and pictures) to a file.', `<button class="btn" data-export>${icon('download', 16)}Export backup</button>`)}
          ${row('Restore', 'Replace all current data with a backup file.', `<button class="btn" data-import>${icon('upload', 16)}Import backup</button>`)}
          ${row('Data folder', 'Where Cadence saves automatically.', `<button class="btn" data-folder>${icon('folder', 16)}Open folder</button>`)}
        </section>
        <section class="card">
          <div class="card-head"><h2>Updates</h2></div>
          <div data-updates>${updatesHtml()}</div>
        </section>
        <section class="card">
          <div class="card-head"><h2>Keyboard shortcuts</h2></div>
          <div class="shortcuts">
            ${[['Ctrl + 1 … 8', 'Today, To-do, Goals, Flashcards, Calendar, Routine, Trackers, Timers'], ['N', 'New block'], ['T', 'Calendar: go to today'], ['D / W / M / Y', 'Calendar: Day / Week / Month / Year'], ['← / →', 'Calendar: previous / next'], ['Ctrl + Z', 'Undo last change'], ['1 – 4 · Enter', 'Learn: pick an answer · continue'], ['Space · ← →', 'Flashcards: flip · previous / next'], ['Esc', 'Close dialog · dismiss alarm · leave study']]
    .map(([k, d]) => `<div><kbd>${k}</kbd><span>${d}</span></div>`).join('')}
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h2>Sound credits</h2></div>
          <p class="muted small credits-intro">The recorded sounds come from Wikimedia Commons. They were trimmed and evened out in volume for Cadence.</p>
          <ul class="credits">${SOUNDS.filter((x) => x.credit).map((x) => `<li><b>${esc(x.label)}</b> · <a href="${esc(x.credit.url)}" target="_blank" rel="noopener">${esc(x.credit.title)}</a> by ${esc(x.credit.by)} · ${esc(x.credit.license)}</li>`).join('')}</ul>
        </section>
        <p class="muted small center">Cadence <span data-version>${esc(upd.info?.version || '')}</span> · data saved at every change</p>
      </div>
    </div>`;

  const page = $('.page', container);
  page.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-setting] [data-v]');
    if (b) {
      const name = b.closest('[data-setting]').dataset.setting;
      let v = b.dataset.v;
      if (name === 'hour12') v = v === 'true';
      commit((d) => { d.settings[name] = v; });
      return;
    }
    if (e.target.closest('[data-test]')) return previewToggle();
    if (e.target.closest('[data-export]')) {
      // Pictures go inside the backup, so restoring it on another computer brings them along.
      const pictures = {};
      for (const id of referencedImageIds(state.data)) {
        const b64 = await window.cadence.images.read(id);
        if (b64) pictures[id] = b64;
      }
      const backup = Object.keys(pictures).length ? { ...state.data, pictures } : state.data;
      const p = await window.cadence.saveFile(`cadence-backup-${dateKey(new Date())}.json`, JSON.stringify(backup, null, 2), [{ name: 'Cadence backup', extensions: ['json'] }]);
      if (p) toast('Backup saved');
      return;
    }
    if (e.target.closest('[data-import]')) {
      const text = await window.cadence.openFile([{ name: 'Cadence backup', extensions: ['json'] }]);
      if (text == null) return;
      let parsed;
      try { parsed = JSON.parse(text); } catch { toast('That file isn’t a valid backup'); return; }
      if (!parsed || typeof parsed !== 'object' || !('routines' in parsed || 'trackers' in parsed || 'events' in parsed)) { toast('That file isn’t a Cadence backup'); return; }
      if (!(await confirmDialog('Replace all data?', 'Everything currently in Cadence will be replaced by the backup. Export a backup first if you want to keep it.', 'Replace'))) return;
      const pictures = parsed.pictures && typeof parsed.pictures === 'object' ? parsed.pictures : {};
      delete parsed.pictures;
      for (const [id, b64] of Object.entries(pictures)) await window.cadence.images.write(id, b64);
      replaceData(parsed);
      toast('Backup restored');
      return;
    }
    if (e.target.closest('[data-folder]')) window.cadence.openDataFolder();
    if (e.target.closest('[data-upd-check]')) return checkUpdates();
    if (e.target.closest('[data-upd-install]')) return upd.result?.found && installUpdate(upd.result.found.path, upd.result.found.version);
    if (e.target.closest('[data-upd-dir]')) {
      const dir = await window.cadence.update.pickDir(settings().updateDir || upd.info?.defaultDir);
      if (dir) { commit((d) => { d.settings.updateDir = dir; }, { silent: true }); checkUpdates(); }
      return;
    }
    if (e.target.closest('[data-upd-file]')) {
      const f = await window.cadence.update.pickFile();
      if (f) installUpdate(f.path, f.version);
    }
  });
  checkUpdates();
  page.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-select]');
    if (sel) {
      const name = sel.dataset.select;
      const v = name === 'scrollHour' ? +sel.value : sel.value;
      commit((d) => { d.settings[name] = v; });
      if (name === 'sound') { stopSound(); if (v !== 'none') playSound(v); }
    }
    const tg = e.target.closest('[data-toggle]');
    if (tg) {
      commit((d) => { d.settings[tg.dataset.toggle] = tg.checked; });
      if (tg.dataset.toggle === 'gpu') toast('Restart Cadence to apply', { action: { label: 'Restart now', fn: () => { flushSync(); window.cadence.relaunch(); } } });
    }
    const rg = e.target.closest('[data-range]');
    if (rg) {
      commit((d) => { d.settings[rg.dataset.range] = +rg.value; }, { silent: true });
      playSound(settings().sound === 'none' ? 'chime' : settings().sound);
    }
  });
}

// ---------------------------------------------------------------- updates
const upd = { info: null, result: null, checking: false };
const versionParts = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);
function compareVersions(a, b) {
  const x = versionParts(a), y = versionParts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

function updatesHtml() {
  const info = upd.info;
  const r = upd.result;
  const dir = r?.dir || settings().updateDir || info?.defaultDir || '';
  let desc;
  let ctl = `<button class="btn" data-upd-check ${upd.checking ? 'disabled' : ''}>${icon('restart', 16)}Check again</button>`;
  if (!info || (upd.checking && !r)) desc = 'Looking for updates…';
  else if (r?.missing) desc = 'The update folder doesn’t exist. Choose the folder your Cadence installers are saved in.';
  else if (r?.newer) {
    desc = `<b class="upd-ready">Version ${esc(r.found.version)} is ready to install.</b> Cadence closes, updates and opens again in a few seconds. Your data stays as it is.`;
    ctl = `<button class="btn primary" data-upd-install ${info.installed ? '' : 'disabled'}>${icon('download', 16)}Update now</button>`;
  } else if (r?.found) desc = `You have the newest version. The newest installer in the update folder is ${esc(r.found.version)}.`;
  else desc = 'No Cadence installers in the update folder yet.';
  if (info && !info.installed) desc += ' Updates install over the installed app, so they’re off while Cadence runs from its source code.';
  return row(`Cadence ${esc(info?.version || '')}`, desc, ctl)
    + row('Update folder', `<span class="upd-dir" title="${esc(dir)}">${esc(dir)}</span>`, `<button class="btn" data-upd-dir>${icon('folder', 16)}Change…</button>`)
    + row('Install from a file', 'Use a Cadence installer you downloaded or were sent.', `<button class="btn" data-upd-file ${info && !info.installed ? 'disabled' : ''}>${icon('upload', 16)}Choose installer…</button>`);
}

function drawUpdates() {
  const box = root && root.querySelector('[data-updates]');
  if (box) box.innerHTML = updatesHtml();
  const v = root && root.querySelector('[data-version]');
  if (v && upd.info) v.textContent = upd.info.version;
}

async function checkUpdates() {
  upd.checking = true;
  drawUpdates();
  try {
    upd.info ??= await window.cadence.update.info();
    upd.result = await window.cadence.update.check(settings().updateDir || null);
  } catch (e) {
    console.error('update check failed', e);
    upd.result = null;
  }
  upd.checking = false;
  drawUpdates();
}

async function installUpdate(file, version) {
  const cur = upd.info?.version || '';
  const older = version && cur && compareVersions(version, cur) <= 0;
  const ok = await confirmDialog(
    version ? `Update to Cadence ${version}?` : 'Install this file?',
    older ? `This installer is version ${version}, and you already have ${cur}. Install it anyway? Cadence closes and opens again in a few seconds.`
      : `Cadence closes, installs ${version ? 'the update' : 'it'}, and opens again in a few seconds. Your data stays as it is.`,
    older ? 'Install anyway' : 'Update now', 'primary');
  if (!ok) return;
  flushSync();
  const r = await window.cadence.update.install(file);
  if (!r || !r.ok) { toast(r?.error || 'The update couldn’t start'); return; }
  toast('Updating… Cadence will open again in a few seconds', { timeout: 10000 });
}

function soundOptions(sel) {
  const opt = (v, l) => `<option value="${v}" ${sel === v ? 'selected' : ''}>${esc(l)}</option>`;
  const group = (g) => SOUNDS.filter((x) => x.group === g).map((x) => opt(x.id, x.label)).join('');
  return `<optgroup label="Gentle">${group('gentle')}</optgroup><optgroup label="Classic">${group('classic')}</optgroup>${opt('none', 'Silent')}`;
}

/** Play the chosen sound, or stop it if it's already playing. */
function previewToggle() {
  if (isPlaying()) { stopSound(); return; }
  playSound(settings().sound === 'none' ? 'bowl' : settings().sound);
}

export function unmount() { root = null; stopSound(); }
export const _root = () => root;
