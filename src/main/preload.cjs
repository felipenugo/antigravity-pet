const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petApi', {
  getBootstrap: () => ipcRenderer.invoke('pet:bootstrap'),
  dragMove: (dx, dy) => ipcRenderer.send('pet:drag-move', { dx: Number(dx) || 0, dy: Number(dy) || 0 }),
  dragEnd: () => ipcRenderer.send('pet:drag-end'),
  togglePanel: () => ipcRenderer.send('pet:toggle-panel'),
  openPanel: (mode = 'default') => ipcRenderer.send('pet:open-panel', String(mode || 'default')),
  closePanel: () => ipcRenderer.send('pet:close-panel'),
  setHoverExpanded: (expanded) => ipcRenderer.send('pet:set-hover-expanded', Boolean(expanded)),
  focusAntigravity: () => ipcRenderer.invoke('pet:focus-antigravity'),
  copyText: (text) => ipcRenderer.invoke('pet:copy-text', String(text || '')),
  showContextMenu: () => ipcRenderer.send('pet:show-context-menu'),
  hidePet: () => ipcRenderer.send('pet:hide-pet'),
  onPanelMode: (cb) => {
    const fn = (_e, mode) => cb(String(mode || 'default'));
    ipcRenderer.on('panel:mode', fn);
    return () => ipcRenderer.removeListener('panel:mode', fn);
  },
  onPreviewHover: (cb) => {
    const fn = (_e, on) => cb(Boolean(on));
    ipcRenderer.on('pet:preview-hover', fn);
    return () => ipcRenderer.removeListener('pet:preview-hover', fn);
  },
  onPreviewState: (cb) => {
    const fn = (_e, st) => cb(st || null);
    ipcRenderer.on('pet:preview-state', fn);
    return () => ipcRenderer.removeListener('pet:preview-state', fn);
  },
});
