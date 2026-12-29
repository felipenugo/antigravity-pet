const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petApi', {
  getBootstrap: () => ipcRenderer.invoke('pet:bootstrap'),
  dragMove: (dx, dy) => ipcRenderer.send('pet:drag-move', { dx: Number(dx) || 0, dy: Number(dy) || 0 }),
  dragEnd: () => ipcRenderer.send('pet:drag-end'),
  togglePanel: () => ipcRenderer.send('pet:toggle-panel'),
  closePanel: () => ipcRenderer.send('pet:close-panel'),
  focusAntigravity: () => ipcRenderer.invoke('pet:focus-antigravity'),
  copyText: (text) => ipcRenderer.invoke('pet:copy-text', String(text || '')),
  showContextMenu: () => ipcRenderer.send('pet:show-context-menu'),
  hidePet: () => ipcRenderer.send('pet:hide-pet'),
});
