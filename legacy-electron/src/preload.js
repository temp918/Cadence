const { contextBridge, ipcRenderer, webFrame } = require('electron');

// Sent when the window is hidden to the tray or minimized: collect garbage and drop cached
// images, fonts and styles, so a Cadence sitting in the tray all day stays small.
let bgTimer = null;
ipcRenderer.on('app:background', () => {
  clearTimeout(bgTimer);
  bgTimer = setTimeout(() => {
    try { if (typeof globalThis.gc === 'function') globalThis.gc(); } catch {}
    webFrame.clearCache();
  }, 1500);
});

contextBridge.exposeInMainWorld('cadence', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (json) => ipcRenderer.invoke('data:save', json),
  saveSync: (json) => ipcRenderer.sendSync('data:save-sync', json),
  notify: (title, body) => ipcRenderer.send('notify', { title, body }),
  attention: (focus) => ipcRenderer.send('attention', { focus }),
  status: (s) => ipcRenderer.send('status', s),
  applySettings: (s) => ipcRenderer.send('settings:apply', s),
  saveFile: (defaultName, content, filters) => ipcRenderer.invoke('file:save', { defaultName, content, filters }),
  openFile: (filters) => ipcRenderer.invoke('file:open', { filters }),
  openDataFolder: () => ipcRenderer.send('open-data-folder'),
  relaunch: () => ipcRenderer.send('app:relaunch'),
  popupUpdate: (st) => ipcRenderer.send('popup:update', st),
  onPopupAction: (fn) => ipcRenderer.on('popup:action', (_e, act) => fn(act)),
  update: {
    info: () => ipcRenderer.invoke('update:info'),
    check: (dir) => ipcRenderer.invoke('update:check', dir),
    pickDir: (current) => ipcRenderer.invoke('update:pick-dir', current),
    pickFile: () => ipcRenderer.invoke('update:pick-file'),
    install: (file) => ipcRenderer.invoke('update:install', file),
  },
  images: {
    save: (bytes, ext, thumb) => ipcRenderer.invoke('images:save', { bytes, ext, thumb }),
    read: (id) => ipcRenderer.invoke('images:read', id),
    write: (id, base64) => ipcRenderer.invoke('images:write', { id, base64 }),
    gc: (keep) => ipcRenderer.invoke('images:gc', keep),
  },
});
