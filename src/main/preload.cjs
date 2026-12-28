const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petApi', {
  setIgnoreMouse: (ignore) => ipcRenderer.send('pet:set-ignore-mouse', Boolean(ignore)),
  moveBy: (dx, dy) => ipcRenderer.send('pet:move-by', { dx: Number(dx) || 0, dy: Number(dy) || 0 }),
  savePosition: () => ipcRenderer.send('pet:save-position'),
  getWindowPos: () => ipcRenderer.invoke('pet:get-window-pos'),
  focusAntigravity: () => ipcRenderer.invoke('pet:focus-antigravity'),
  copyText: (text) => ipcRenderer.invoke('pet:copy-text', String(text || '')),
  showContextMenu: () => ipcRenderer.send('pet:show-context-menu'),
  hideWindow: () => ipcRenderer.send('pet:hide-window'),
  onAction: (handler) => {
    const wrapped = (_event, payload) => handler(payload);
    ipcRenderer.on('pet:action', wrapped);
    return () => ipcRenderer.removeListener('pet:action', wrapped);
  },
});
