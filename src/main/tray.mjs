import { Menu, nativeImage, Tray } from 'electron';
import { listPets } from './pet-catalog.mjs';
import { focusAntigravityWindow } from './window-focus.mjs';

export function buildTrayMenu(ctx) {
  const petServer = ctx.getPetServer();
  const s = petServer
    ? petServer.getSettings()
    : { gateMode: 'auto', petId: 'astro', muted: false, shortcut: 'Alt+Shift+A' };
  const visible = ctx.isPetVisible();
  const pets = listPets();

  return Menu.buildFromTemplate([
    {
      label: visible ? 'Hide Pet' : 'Show Pet',
      accelerator: s.shortcut || undefined,
      click: () => ctx.togglePet(),
    },
    {
      label: 'Open Control Panel',
      click: () => ctx.showPanel('default'),
    },
    {
      label: 'New Chat',
      click: () => ctx.showPanel('new-chat'),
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
        ctx.showPanel();
        petServer?.startDemo();
      },
    },
    {
      label: 'Focus Antigravity',
      click: () => focusAntigravityWindow().catch(() => {}),
    },
    {
      label: 'Reset Position',
      click: () => ctx.resetPosition(),
    },
    { type: 'separator' },
    {
      label: 'Quit Antigravity Pet',
      click: () => ctx.quit(),
    },
  ]);
}

export function createTrayController(ctx) {
  /** @type {Tray | null} */
  let tray = null;

  function refresh() {
    if (!tray || tray.isDestroyed()) return;
    const petServer = ctx.getPetServer();
    const s = petServer ? petServer.getSettings() : { shortcut: 'Alt+Shift+A' };
    tray.setToolTip(s.shortcut ? `Antigravity Pet (${s.shortcut})` : 'Antigravity Pet');
    tray.setContextMenu(buildTrayMenu(ctx));
  }

  function create(iconPath) {
    const icon = nativeImage.createFromPath(iconPath);
    tray = new Tray(icon);
    refresh();
    tray.on('click', () => {
      if (!ctx.isPetVisible()) ctx.showPet();
      else ctx.togglePanel();
    });
    return tray;
  }

  function popup() {
    // Do NOT pass `{ window: petWin }`: on Windows 11 it triggers WM_NCACTIVATE
    // which can paint a white non-client title bar over a frameless transparent window.
    buildTrayMenu(ctx).popup();
  }

  return { create, refresh, popup };
}
