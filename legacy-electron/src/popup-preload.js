// The alarm pop-up only shows what the main window sends it and reports button clicks back.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('popup', {
  onState: (fn) => ipcRenderer.on('popup:state', (_e, st) => fn(st)),
  action: (act) => ipcRenderer.send('popup:action', act),
  resize: (h) => ipcRenderer.send('popup:size', h),
});
