import { app, BrowserWindow, Tray, Menu, screen, ipcMain, clipboard, nativeImage } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPetServer, DEFAULT_PORT } from './server.mjs';
import { focusAntigravityWindow } from './window-focus.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WINDOW_WIDTH = 420;
const WINDOW_HEIGHT = 560;

// Prevent multiple floating pets from fighting over port 47821.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

// Keep transparent overlay crisp and stable on Windows GPU drivers.
app.commandLine.appendSwitch('disable-gpu-sandbox');

let mainWindow = null;
let tray = null;
let petServer = null;
let isQuitting = false;
let currentPort = Number(process.env.ANTIGRAVITY_PET_PORT || DEFAULT_PORT);

function clampToWorkArea(x, y) {
  const display = screen.getDisplayNearestPoint({ x, y }) || screen.getPrimaryDisplay();
  const wa = display.workArea;
  const maxX = wa.x + wa.width - WINDOW_WIDTH;
  const maxY = wa.y + wa.height - WINDOW_HEIGHT;
  return {
    x: Math.round(Math.max(wa.x - 40, Math.min(maxX + 12, x))),
    y: Math.round(Math.max(wa.y, Math.min(maxY, y))),
  };
}

function getDefaultPosition() {
  const wa = screen.getPrimaryDisplay().workArea;
  // Leave a little breathing room on the far right so it sits comfortably next to Codex's pet.
  return {
    x: Math.round(wa.x + wa.width - WINDOW_WIDTH - 130),
    y: Math.round(wa.y + wa.height - WINDOW_HEIGHT),
  };
}

function sendAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pet:action', action);
  }
}

function buildContextMenu() {
  const cfg = petServer ? petServer.getConfig() : { gateMode: 'auto', skin: 'astroneko', muted: false };
  const visible = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible();

  return Menu.buildFromTemplate([
    {
      label: visible ? 'Hide Pet' : 'Show Pet',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (mainWindow.isVisible()) {
          mainWindow.hide();
        } else {
          mainWindow.show();
          mainWindow.setAlwaysOnTop(true, 'screen-saver');
        }
        refreshTrayMenu();
      },
    },
    {
      label: 'Toggle Panel',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (!mainWindow.isVisible()) mainWindow.show();
        sendAction({ type: 'toggle-popover' });
      },
    },
    { type: 'separator' },
    {
      label: 'Approval Gate Mode',
      submenu: [
        {
          label: 'Auto (Observe only)',
          type: 'radio',
          checked: cfg.gateMode === 'auto',
          click: () => petServer?.updateSettings({ gateMode: 'auto' }),
        },
        {
          label: 'Smart Gate (Commands & Edits)',
          type: 'radio',
          checked: cfg.gateMode === 'smart',
          click: () => petServer?.updateSettings({ gateMode: 'smart' }),
        },
        {
          label: 'Gate All Tools',
          type: 'radio',
          checked: cfg.gateMode === 'all',
          click: () => petServer?.updateSettings({ gateMode: 'all' }),
        },
      ],
    },
    {
      label: 'Pet Skin',
      submenu: [
        {
          label: 'Astro-Neko (Space Cat)',
          type: 'radio',
          checked: cfg.skin === 'astroneko',
          click: () => petServer?.updateSettings({ skin: 'astroneko' }),
        },
        {
          label: 'Lumi Orb (Star Spirit)',
          type: 'radio',
          checked: cfg.skin === 'lumi',
          click: () => petServer?.updateSettings({ skin: 'lumi' }),
        },
        {
          label: 'Pixel Ghosty (Cyber Ghost)',
          type: 'radio',
          checked: cfg.skin === 'ghosty',
          click: () => petServer?.updateSettings({ skin: 'ghosty' }),
        },
      ],
    },
    {
      label: cfg.muted ? 'Unmute Chimes' : 'Mute Chimes',
      type: 'checkbox',
      checked: cfg.muted,
      click: () => petServer?.updateSettings({ muted: !cfg.muted }),
    },
    { type: 'separator' },
    {
      label: 'Run Interactive Demo',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
          mainWindow.show();
        }
        petServer?.startDemoSequence();
        sendAction({ type: 'open-popover' });
      },
    },
    {
      label: 'Focus Antigravity',
      click: () => {
        focusAntigravityWindow().catch(() => {});
      },
    },
    {
      label: 'Reset Position',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const pos = getDefaultPosition();
        mainWindow.setPosition(pos.x, pos.y);
        petServer?.updateSettings({ windowPos: pos });
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Antigravity Pet',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(buildContextMenu());
}

function createWindow() {
  const saved = petServer.getConfig().windowPos;
  const startPos = saved ? clampToWorkArea(saved.x, saved.y) : getDefaultPosition();

  mainWindow = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    x: startPos.x,
    y: startPos.y,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  const indexPath = path.resolve(__dirname, '../renderer/index.html');
  mainWindow.loadFile(indexPath, { query: { port: String(currentPort) } });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      refreshTrayMenu();
    }
  });
}

function createTray() {
  const iconPath = path.resolve(__dirname, '../../assets/tray-icon.png');
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(icon);
  tray.setToolTip('Antigravity Pet');
  tray.setContextMenu(buildContextMenu());
  tray.on('click', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.isVisible()) {
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
    } else {
      sendAction({ type: 'toggle-popover' });
    }
    refreshTrayMenu();
  });
}

function registerIpc() {
  ipcMain.on('pet:set-ignore-mouse', (_event, ignore) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });

  ipcMain.on('pet:move-by', (_event, delta) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const [cx, cy] = mainWindow.getPosition();
    const next = clampToWorkArea(cx + (delta?.dx || 0), cy + (delta?.dy || 0));
    mainWindow.setPosition(next.x, next.y, false);
  });

  ipcMain.on('pet:save-position', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const [x, y] = mainWindow.getPosition();
    petServer?.updateSettings({ windowPos: { x, y } });
  });

  ipcMain.handle('pet:get-window-pos', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { x: 0, y: 0 };
    const [x, y] = mainWindow.getPosition();
    return { x, y };
  });

  ipcMain.handle('pet:focus-antigravity', async () => {
    return focusAntigravityWindow();
  });

  ipcMain.handle('pet:copy-text', (_event, text) => {
    clipboard.writeText(String(text || ''));
    return true;
  });

  ipcMain.on('pet:show-context-menu', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    buildContextMenu().popup({ window: mainWindow });
  });

  ipcMain.on('pet:hide-window', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.hide();
    refreshTrayMenu();
  });
}

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    sendAction({ type: 'open-popover' });
  }
});

app.whenReady().then(async () => {
  petServer = createPetServer({
    port: currentPort,
    onConfigChange: () => refreshTrayMenu(),
  });
  currentPort = await petServer.start();
  registerIpc();
  createWindow();
  createTray();

  if (process.argv.includes('--demo')) {
    setTimeout(() => {
      petServer?.startDemoSequence();
      sendAction({ type: 'open-popover' });
    }, 600);
  }
});

app.on('before-quit', async () => {
  isQuitting = true;
  if (petServer) {
    try {
      await petServer.stop();
    } catch {
      // ignore
    }
    petServer = null;
  }
});

app.on('window-all-closed', (e) => {
  if (!isQuitting) e.preventDefault();
});
