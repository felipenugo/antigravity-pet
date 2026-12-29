const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petApi', {
  getBootstrap: () => ipcRenderer.invoke('pet:bootstrap'),
  dragStart: () => ipcRenderer.send('pet:drag-start'),
  dragMove: () => ipcRenderer.send('pet:drag-move'),
  dragEnd: () => ipcRenderer.send('pet:drag-end'),
  togglePanel: () => ipcRenderer.send('pet:toggle-panel'),
  openPanel: (mode = 'default') => ipcRenderer.send('pet:open-panel', String(mode || 'default')),
  closePanel: () => ipcRenderer.send('pet:close-panel'),
  openQuickChat: () => ipcRenderer.send('pet:open-quick-chat'),
  closeQuickChat: () => ipcRenderer.send('pet:close-quick-chat'),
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
  onChatOpen: (cb) => {
    const fn = (_e, payload) => cb(payload || {});
    ipcRenderer.on('chat:open', fn);
    return () => ipcRenderer.removeListener('chat:open', fn);
  },
  onChatTail: (cb) => {
    const fn = (_e, side) => cb(String(side || 'bottom'));
    ipcRenderer.on('chat:tail', fn);
    return () => ipcRenderer.removeListener('chat:tail', fn);
  },
  onPreviewHover: (cb) => {
    const fn = (_e, on) => cb(Boolean(on));
    ipcRenderer.on('pet:preview-hover', fn);
    return () => ipcRenderer.removeListener('pet:preview-hover', fn);
  },
  onPreviewHoverAnim: (cb) => {
    const fn = (_e, on) => cb(Boolean(on));
    ipcRenderer.on('pet:preview-hover-anim', fn);
    return () => ipcRenderer.removeListener('pet:preview-hover-anim', fn);
  },
  onPreviewDrag: (cb) => {
    const fn = (_e, on) => cb(Boolean(on));
    ipcRenderer.on('pet:preview-drag', fn);
    return () => ipcRenderer.removeListener('pet:preview-drag', fn);
  },
  onPreviewState: (cb) => {
    const fn = (_e, st) => cb(st || null);
    ipcRenderer.on('pet:preview-state', fn);
    return () => ipcRenderer.removeListener('pet:preview-state', fn);
  },
});
