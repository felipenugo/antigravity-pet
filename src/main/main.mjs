import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  Notification,
  nativeImage,
  screen,
  Tray,
} from 'electron';
import { getInstallInfoPath, writeJsonAtomic } from './paths.mjs';
import { listPets, resolvePetSprite } from './pet-catalog.mjs';
import { createPetServer, DEFAULT_PORT } from './server.mjs';
import { focusAntigravityWindow } from './window-focus.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const PET_SPRITE = 104;
const PET_PAD_X = 4;
const PET_W = 112; // 4px pad + 104px sprite + 4px pad
const PET_H = 140; // 104px sprite + 4px bridge + 30px hover dock + 2px pad
const PANEL_W = 344;
const PANEL_H = 468;
const CHAT_W = 292;
const CHAT_H = 264;
const GAP = 10;
const PANEL_IDLE_DESTROY_MS = 45_000;
const VALID_PANEL_MODES = new Set(['default', 'new-chat', 'settings']);

// Enforce single floating pet instance.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

// Low-RAM & Windows 11 DWM stability: eliminates the ~130 MB GPU process and
// prevents DWM GPU-surface white title bar artifacts on transparent frameless windows.
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=64');
app.commandLine.appendSwitch('disable-extensions');
app.commandLine.appendSwitch('disable-background-networking');

/** @type {BrowserWindow | null} */
let petWin = null;
/** @type {BrowserWindow | null} */
let panelWin = null;
/** @type {BrowserWindow | null} */
let chatWin = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let panelDestroyTimer = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let chatDestroyTimer = null;
/** @type {Tray | null} */
let tray = null;
/** @type {ReturnType<typeof import('./server.mjs').createPetServer> | null} */
let petServer = null;
let isQuitting = false;
let currentPort = Number(process.env.ANTIGRAVITY_PET_PORT || DEFAULT_PORT);
let registeredShortcut = '';
let lastPanelBlurAt = 0;
let petHoverExpanded = false;
let currentPanelMode = 'default';
/** @type {{ x: number, y: number } | null} */
let dragOffset = null;

function applyPetShape(expanded) {
  const next = Boolean(expanded);
  if (next === petHoverExpanded && process.platform === 'win32') return;
  petHoverExpanded = next;
  if (process.platform !== 'win32' || !petWin || petWin.isDestroyed()) return;
  if (next) {
    petWin.setShape([
      { x: PET_PAD_X, y: 0, width: PET_SPRITE, height: PET_SPRITE },
      { x: PET_PAD_X, y: PET_SPRITE, width: PET_SPRITE, height: PET_H - PET_SPRITE },
    ]);
  } else {
    petWin.setShape([{ x: PET_PAD_X, y: 0, width: PET_SPRITE, height: PET_SPRITE }]);
  }
}

function lockDownWebContents(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
}

function clampPetPos(x, y) {
  const display = screen.getDisplayNearestPoint({ x, y }) || screen.getPrimaryDisplay();
  const b = display.bounds; // Full display bounds so the pet can sit all the way at y = 0.
  return {
    x: Math.round(Math.max(b.x, Math.min(b.x + b.width - PET_W, x))),
    y: Math.round(Math.max(b.y, Math.min(b.y + b.height - PET_H, y))),
  };
}

function getDefaultPetPos() {
  const wa = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(wa.x + wa.width - PET_W - 136),
    y: Math.round(wa.y + wa.height - PET_H - 6),
  };
}

function positionPanelNextToPet() {
  if (!petWin || petWin.isDestroyed() || !panelWin || panelWin.isDestroyed()) return;
  const [px, py] = petWin.getPosition();
  const display =
    screen.getDisplayNearestPoint({ x: px + PET_W / 2, y: py + PET_SPRITE / 2 }) || screen.getPrimaryDisplay();
  const wa = display.workArea;

  let x = px + PET_PAD_X + PET_SPRITE - PANEL_W;
  x = Math.max(wa.x + 8, Math.min(wa.x + wa.width - PANEL_W - 8, x));

  const spaceBelow = wa.y + wa.height - (py + PET_H + 6);
  const spaceAbove = py - GAP - wa.y;
  let y;
  if (spaceAbove >= PANEL_H || spaceAbove >= spaceBelow) {
    y = py - PANEL_H - GAP;
  } else {
    y = py + PET_H + 6;
  }
  y = Math.max(wa.y + 8, Math.min(wa.y + wa.height - PANEL_H - 8, y));
  panelWin.setBounds({ x: Math.round(x), y: Math.round(y), width: PANEL_W, height: PANEL_H }, false);
}

function cancelPanelDestroyTimer() {
  if (panelDestroyTimer) {
    clearTimeout(panelDestroyTimer);
    panelDestroyTimer = null;
  }
}

function schedulePanelDestroy() {
  cancelPanelDestroyTimer();
  panelDestroyTimer = setTimeout(() => {
    panelDestroyTimer = null;
    if (panelWin && !panelWin.isDestroyed() && !panelWin.isVisible()) {
      panelWin.destroy();
      panelWin = null;
    }
  }, PANEL_IDLE_DESTROY_MS);
}

function createPopupWindow(width, height, htmlRelPath) {
  const win = new BrowserWindow({
    title: '',
    width,
    height,
    show: false,
    transparent: true,
    frame: false,
    thickFrame: false,
    hasShadow: false,
    roundedCorners: false,
    backgroundMaterial: 'none',
    useContentSize: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.removeMenu();
  win.setMenuBarVisibility(false);
  win.setAlwaysOnTop(true, 'screen-saver');
  lockDownWebContents(win);
  win.loadFile(path.resolve(__dirname, htmlRelPath));
  return win;
}

function positionChatBubbleNextToPet() {
  if (!petWin || petWin.isDestroyed() || !chatWin || chatWin.isDestroyed()) return;
  const [px, py] = petWin.getPosition();
  const display =
    screen.getDisplayNearestPoint({ x: px + PET_W / 2, y: py + PET_SPRITE / 2 }) || screen.getPrimaryDisplay();
  const wa = display.workArea;

  let x = px + PET_W / 2 - CHAT_W / 2;
  x = Math.max(wa.x + 8, Math.min(wa.x + wa.width - CHAT_W - 8, x));

  const spaceAbove = py - 6 - wa.y;
  const spaceBelow = wa.y + wa.height - (py + PET_SPRITE + 8);
  let y;
  let tailSide = 'bottom';
  if (spaceAbove >= CHAT_H || spaceAbove >= spaceBelow) {
    y = py - CHAT_H - 6;
    tailSide = 'bottom';
  } else {
    y = py + PET_SPRITE + 8;
    tailSide = 'top';
  }
  y = Math.max(wa.y + 8, Math.min(wa.y + wa.height - CHAT_H - 8, y));
  chatWin.setBounds({ x: Math.round(x), y: Math.round(y), width: CHAT_W, height: CHAT_H }, false);
  if (!chatWin.webContents.isLoading()) {
    chatWin.webContents.send('chat:tail', tailSide);
  } else {
    chatWin.webContents.once('did-finish-load', () => {
      if (chatWin && !chatWin.isDestroyed()) chatWin.webContents.send('chat:tail', tailSide);
    });
  }
}

function cancelChatDestroyTimer() {
  if (chatDestroyTimer) {
    clearTimeout(chatDestroyTimer);
    chatDestroyTimer = null;
  }
}

function scheduleChatDestroy() {
  cancelChatDestroyTimer();
  chatDestroyTimer = setTimeout(() => {
    chatDestroyTimer = null;
    if (chatWin && !chatWin.isDestroyed() && !chatWin.isVisible()) {
      chatWin.destroy();
      chatWin = null;
    }
  }, PANEL_IDLE_DESTROY_MS);
}

function ensureChatWin() {
  if (chatWin && !chatWin.isDestroyed()) return chatWin;
  chatWin = createPopupWindow(CHAT_W, CHAT_H, '../renderer/chat.html');

  chatWin.on('blur', () => {
    if (!chatWin || chatWin.isDestroyed()) return;
    const st = petServer?.getPublicState();
    const busy =
      (st?.pendingApprovals?.length || 0) > 0 ||
      Boolean(st?.aggregate?.status && ['thinking', 'working'].includes(st.aggregate.status));
    if (!busy) {
      chatWin.hide();
      scheduleChatDestroy();
    }
  });

  chatWin.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      hideChatBubble();
    }
  });

  return chatWin;
}

function showChatBubble() {
  hidePanel();
  cancelChatDestroyTimer();
  showPet();
  const win = ensureChatWin();
  positionChatBubbleNextToPet();
  const open = () => {
    if (!win.isDestroyed()) {
      positionChatBubbleNextToPet();
      win.show();
      win.focus();
      win.webContents.send('chat:open', {});
    }
  };
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', open);
  else open();
}

function hideChatBubble() {
  if (chatWin && !chatWin.isDestroyed() && chatWin.isVisible()) {
    chatWin.hide();
    scheduleChatDestroy();
  }
}

function ensurePanelWin() {
  if (panelWin && !panelWin.isDestroyed()) return panelWin;

  panelWin = createPopupWindow(PANEL_W, PANEL_H, '../renderer/panel.html');

  panelWin.on('blur', () => {
    const pending = petServer?.getPublicState()?.pendingApprovals?.length || 0;
    if (pending === 0 && panelWin && !panelWin.isDestroyed()) {
      lastPanelBlurAt = Date.now();
      panelWin.hide();
      schedulePanelDestroy();
    }
  });

  panelWin.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      hidePanel();
    }
  });

  return panelWin;
}

function showPet() {
  if (!petWin || petWin.isDestroyed()) return;
  petWin.showInactive();
  petWin.setAlwaysOnTop(true, 'screen-saver');
  refreshTray();
}

function hidePet() {
  hidePanel();
  hideChatBubble();
  if (petWin && !petWin.isDestroyed()) petWin.hide();
  refreshTray();
}

function togglePet() {
  if (!petWin || petWin.isDestroyed()) return { ok: false };
  if (petWin.isVisible()) {
    hidePet();
    return { ok: true, visible: false };
  }
  showPet();
  return { ok: true, visible: true };
}

function showPanel(mode = 'default') {
  const safeMode = VALID_PANEL_MODES.has(mode) ? mode : 'default';
  currentPanelMode = safeMode;
  hideChatBubble();
  cancelPanelDestroyTimer();
  showPet();
  const win = ensurePanelWin();
  positionPanelNextToPet();
  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', () => {
      if (!win.isDestroyed()) {
        positionPanelNextToPet();
        win.show();
        win.focus();
        win.webContents.send('panel:mode', safeMode);
      }
    });
  } else {
    win.show();
    win.focus();
    win.webContents.send('panel:mode', safeMode);
  }
  petServer?.ackAll?.();
}

function hidePanel() {
  if (panelWin && !panelWin.isDestroyed() && panelWin.isVisible()) {
    panelWin.hide();
    schedulePanelDestroy();
  }
}

function togglePanel() {
  if (panelWin && !panelWin.isDestroyed() && panelWin.isVisible()) {
    hidePanel();
    return;
  }
  // Ignore bounce when clicking the pet right after panel blur auto-hid it.
  if (Date.now() - lastPanelBlurAt < 250) return;
  showPanel();
}

function syncShortcut(shortcut) {
  if (registeredShortcut) {
    try {
      globalShortcut.unregister(registeredShortcut);
    } catch {
      // ignore
    }
    registeredShortcut = '';
  }
  if (!shortcut) return;
  try {
    const ok = globalShortcut.register(shortcut, () => togglePet());
    if (ok) registeredShortcut = shortcut;
  } catch {
    // invalid accelerator ignored safely
  }
}

function syncLoginItem(enabled) {
  try {
    if (process.platform === 'win32' || process.platform === 'darwin') {
      app.setLoginItemSettings({
        openAtLogin: Boolean(enabled),
        path: process.execPath,
        args: [REPO_ROOT],
      });
    }
  } catch {
    // ignore in restricted environments
  }
}

function buildTrayMenu() {
  const s = petServer
    ? petServer.getSettings()
    : { gateMode: 'auto', petId: 'astro', muted: false, shortcut: 'Alt+Shift+A' };
  const visible = petWin && !petWin.isDestroyed() && petWin.isVisible();
  const pets = listPets();

  return Menu.buildFromTemplate([
    {
      label: visible ? 'Hide Pet' : 'Show Pet',
      accelerator: s.shortcut || undefined,
      click: () => togglePet(),
    },
    {
      label: 'Open Control Panel',
      click: () => showPanel('default'),
    },
    {
      label: 'New Chat',
      click: () => showPanel('new-chat'),
    },
    { type: 'separator' },
    {
      label: 'Approval Gate',
      submenu: [
        {
          label: 'Auto (Observe only)',
          type: 'radio',
          checked: s.gateMode === 'auto',
          click: () => petServer?.updateSettings({ gateMode: 'auto' }),
        },
        {
          label: 'Smart (Commands & Edits)',
          type: 'radio',
          checked: s.gateMode === 'smart',
          click: () => petServer?.updateSettings({ gateMode: 'smart' }),
        },
        {
          label: 'All Tools',
          type: 'radio',
          checked: s.gateMode === 'all',
          click: () => petServer?.updateSettings({ gateMode: 'all' }),
        },
      ],
    },
    {
      label: 'Pet',
      submenu: pets.map((p) => ({
        label: p.name,
        type: 'radio',
        checked: s.petId === p.id,
        click: () => petServer?.updateSettings({ petId: p.id }),
      })),
    },
    {
      label: s.muted ? 'Unmute Chimes' : 'Mute Chimes',
      type: 'checkbox',
      checked: s.muted,
      click: () => petServer?.updateSettings({ muted: !s.muted }),
    },
    { type: 'separator' },
    {
      label: 'Run Demo',
      click: () => {
        showPanel();
        petServer?.startDemo();
      },
    },
    {
      label: 'Focus Antigravity',
      click: () => focusAntigravityWindow().catch(() => {}),
    },
    {
      label: 'Reset Position',
      click: () => {
        if (!petWin || petWin.isDestroyed()) return;
        const pos = getDefaultPetPos();
        petWin.setBounds({ x: pos.x, y: pos.y, width: PET_W, height: PET_H }, false);
        petServer?.updateSettings({ anchor: { x: pos.x + PET_PAD_X + PET_SPRITE, y: pos.y + PET_SPRITE } });
        if (panelWin?.isVisible()) positionPanelNextToPet();
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Antigravity Pet',
      click: () => {
        petServer?.updateSettings({ lastQuitAt: Date.now() });
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function refreshTray() {
  if (!tray || tray.isDestroyed()) return;
  const s = petServer ? petServer.getSettings() : { shortcut: 'Alt+Shift+A' };
  tray.setToolTip(s.shortcut ? `Antigravity Pet (${s.shortcut})` : 'Antigravity Pet');
  tray.setContextMenu(buildTrayMenu());
}

function createPetWindow() {
  if (!petServer) return;
  const s = petServer.getSettings();
  const initialPos = s.anchor
    ? clampPetPos(s.anchor.x - PET_SPRITE - PET_PAD_X, s.anchor.y - PET_SPRITE)
    : getDefaultPetPos();

  // Fixed toolbar window with dynamic setShape(): sprite drags to y = 0,
  // zero hitbox leakage below the pet until hovered for the 3-icon dock.
  petWin = new BrowserWindow({
    title: '',
    width: PET_W,
    height: PET_H,
    x: initialPos.x,
    y: initialPos.y,
    type: process.platform === 'win32' ? 'toolbar' : undefined,
    transparent: true,
    frame: false,
    thickFrame: false,
    hasShadow: false,
    roundedCorners: false,
    backgroundMaterial: 'none',
    useContentSize: true,
    focusable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  petWin.removeMenu();
  petWin.setMenuBarVisibility(false);
  petWin.setAlwaysOnTop(true, 'screen-saver');
  petHoverExpanded = true; // force initial applyPetShape(false) to call setShape
  applyPetShape(false);
  lockDownWebContents(petWin);
  petWin.loadFile(path.resolve(__dirname, '../renderer/pet.html'));

  petWin.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      hidePet();
    }
  });
}

function createTray() {
  const iconPath = path.resolve(__dirname, '../../assets/tray-icon.png');
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(icon);
  refreshTray();
  tray.on('click', () => {
    if (!petWin?.isVisible()) showPet();
    else togglePanel();
  });
}

function registerIpc() {
  ipcMain.handle('pet:bootstrap', () => ({
    port: currentPort,
    token: petServer?.token || '',
    initialMode: currentPanelMode,
  }));

  ipcMain.on('pet:drag-start', () => {
    if (!petWin || petWin.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    const [wx, wy] = petWin.getPosition();
    dragOffset = { x: cursor.x - wx, y: cursor.y - wy };
  });

  ipcMain.on('pet:drag-move', () => {
    if (!petWin || petWin.isDestroyed()) return;
    const cursor = screen.getCursorScreenPoint();
    if (!dragOffset) {
      const [wx, wy] = petWin.getPosition();
      dragOffset = { x: cursor.x - wx, y: cursor.y - wy };
    }
    const next = clampPetPos(cursor.x - dragOffset.x, cursor.y - dragOffset.y);
    petWin.setBounds({ x: next.x, y: next.y, width: PET_W, height: PET_H }, false);
    if (panelWin?.isVisible()) positionPanelNextToPet();
    if (chatWin?.isVisible()) positionChatBubbleNextToPet();
  });

  ipcMain.on('pet:drag-end', () => {
    dragOffset = null;
    if (!petWin || petWin.isDestroyed()) return;
    const [x, y] = petWin.getPosition();
    petServer?.updateSettings({ anchor: { x: x + PET_PAD_X + PET_SPRITE, y: y + PET_SPRITE } });
  });

  ipcMain.on('pet:toggle-panel', () => togglePanel());
  ipcMain.on('pet:open-panel', (_e, mode) => {
    const m = VALID_PANEL_MODES.has(mode) ? mode : 'default';
    if (m === 'default' && panelWin && !panelWin.isDestroyed() && panelWin.isVisible()) {
      hidePanel();
      return;
    }
    if (m === 'default' && Date.now() - lastPanelBlurAt < 250) return;
    showPanel(m);
  });
  ipcMain.on('pet:open-quick-chat', () => {
    if (chatWin && !chatWin.isDestroyed() && chatWin.isVisible()) {
      hideChatBubble();
      return;
    }
    showChatBubble();
  });
  ipcMain.on('pet:close-quick-chat', () => hideChatBubble());
  ipcMain.on('pet:set-hover-expanded', (_e, expanded) => applyPetShape(Boolean(expanded)));
  ipcMain.on('pet:close-panel', () => hidePanel());
  ipcMain.on('pet:hide-pet', () => hidePet());

  ipcMain.handle('pet:focus-antigravity', async () => {
    petServer?.ackAll?.();
    return focusAntigravityWindow();
  });
  ipcMain.handle('pet:copy-text', (_e, text) => {
    clipboard.writeText(String(text || ''));
    return true;
  });

  ipcMain.on('pet:show-context-menu', () => {
    // Do NOT pass `{ window: petWin }`: on Windows 11 it triggers WM_NCACTIVATE
    // which can paint a white non-client title bar over a frameless transparent window.
    buildTrayMenu().popup();
  });
}

async function handleCommand(cmd) {
  if (cmd?.type === 'window') {
    if (cmd.action === 'show') {
      showPet();
      return { ok: true, visible: true };
    }
    if (cmd.action === 'hide') {
      hidePet();
      return { ok: true, visible: false };
    }
    return togglePet();
  }
  if (cmd?.type === 'snapshot') {
    const snapDir = path.join(REPO_ROOT, '.snapshots');
    fs.mkdirSync(snapDir, { recursive: true });
    let safePetName = 'pet.png';
    if (typeof cmd.path === 'string' && cmd.path.trim()) {
      const base = path.basename(cmd.path.trim());
      if (!/^[\w.-]+\.png$/i.test(base)) {
        return { ok: false, error: 'invalid_snapshot_filename' };
      }
      safePetName = base;
    }
    if (cmd.previewStatus && petWin && !petWin.isDestroyed()) {
      petWin.webContents.send('pet:preview-state', { status: cmd.previewStatus });
      await new Promise((r) => setTimeout(r, 220));
    }
    if (cmd.previewHoverAnim && petWin && !petWin.isDestroyed()) {
      petWin.webContents.send('pet:preview-hover-anim', true);
      await new Promise((r) => setTimeout(r, 160));
    }
    if (cmd.previewDrag && petWin && !petWin.isDestroyed()) {
      petWin.webContents.send('pet:preview-drag', true);
      await new Promise((r) => setTimeout(r, 160));
    }
    if (cmd.hover && petWin && !petWin.isDestroyed()) {
      petWin.webContents.send('pet:preview-hover', true);
      await new Promise((r) => setTimeout(r, 180));
    }
    if (cmd.chatBubble) {
      showChatBubble();
      await new Promise((r) => setTimeout(r, 280));
    }
    if (cmd.panelMode) {
      showPanel(cmd.panelMode);
      await new Promise((r) => setTimeout(r, 250));
    }
    const petImg = petWin && !petWin.isDestroyed() ? await petWin.webContents.capturePage() : null;
    if (cmd.hover && petWin && !petWin.isDestroyed()) {
      petWin.webContents.send('pet:preview-hover', false);
    }
    if (cmd.previewDrag && petWin && !petWin.isDestroyed()) {
      petWin.webContents.send('pet:preview-drag', false);
    }
    if (cmd.previewHoverAnim && petWin && !petWin.isDestroyed()) {
      petWin.webContents.send('pet:preview-hover-anim', false);
    }
    if (cmd.previewStatus && petWin && !petWin.isDestroyed()) {
      petWin.webContents.send('pet:preview-state', null);
    }
    const panelImg =
      panelWin && !panelWin.isDestroyed() && panelWin.isVisible() ? await panelWin.webContents.capturePage() : null;
    const chatImg =
      chatWin && !chatWin.isDestroyed() && chatWin.isVisible() ? await chatWin.webContents.capturePage() : null;
    const saved = {};
    if (petImg) {
      const p = path.join(snapDir, safePetName);
      fs.writeFileSync(p, petImg.toPNG());
      saved.pet = p;
    }
    if (panelImg) {
      const p = path.join(snapDir, 'panel.png');
      fs.writeFileSync(p, panelImg.toPNG());
      saved.panel = p;
    }
    if (chatImg) {
      const p = path.join(snapDir, 'chat.png');
      fs.writeFileSync(p, chatImg.toPNG());
      saved.chat = p;
    }
    return { ok: true, saved, bounds: petWin?.getBounds() };
  }
  return { ok: false, error: 'unknown_command' };
}

function handleNotify(evt) {
  const s = petServer?.getSettings();
  if (evt?.type === 'approval') {
    showPanel();
  }
  if (s?.notifications && !petWin?.isVisible() && Notification.isSupported()) {
    try {
      const n = new Notification({
        title:
          evt.type === 'approval'
            ? 'Antigravity needs approval'
            : evt.type === 'error'
              ? 'Antigravity error'
              : 'Antigravity finished',
        body: evt.text || evt.title || '',
      });
      n.on('click', () => showPanel());
      n.show();
    } catch {
      // ignore
    }
  }
}

app.on('second-instance', () => {
  showPet();
  showPanel();
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);

  writeJsonAtomic(getInstallInfoPath(), {
    electronPath: process.execPath,
    appPath: REPO_ROOT,
    updatedAt: Date.now(),
  });

  petServer = createPetServer({
    port: currentPort,
    initialLsEnv: {
      address: process.env.ANTIGRAVITY_LS_ADDRESS || '',
      csrfToken: process.env.ANTIGRAVITY_CSRF_TOKEN || '',
      projectId: process.env.ANTIGRAVITY_PROJECT_ID || '',
    },
    getPets: () => listPets(),
    getPetSprite: (petId) => resolvePetSprite(petId),
    onCommand: handleCommand,
    onNotify: handleNotify,
    onSettingsChange: (s) => {
      syncShortcut(s.shortcut);
      syncLoginItem(s.launchAtLogin);
      refreshTray();
    },
  });
  currentPort = await petServer.start();

  registerIpc();
  createPetWindow();
  createTray();

  const s = petServer.getSettings();
  syncShortcut(s.shortcut);
  syncLoginItem(s.launchAtLogin);

  if (process.argv.includes('--demo')) {
    setTimeout(() => {
      showPanel();
      petServer?.startDemo();
    }, 500);
  }
});

app.on('will-quit', () => {
  cancelPanelDestroyTimer();
  cancelChatDestroyTimer();
  globalShortcut.unregisterAll();
});

app.on('before-quit', async () => {
  isQuitting = true;
  cancelPanelDestroyTimer();
  cancelChatDestroyTimer();
  if (petServer) {
    try {
      await petServer.stop();
    } catch {
      // ignore
    }
    petServer = null;
  }
});

app.on('window-all-closed', () => {
  // Keep running in the system tray until explicit Quit.
});
