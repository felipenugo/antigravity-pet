export const LEGACY_PET_MAP = {
  astroneko: 'astro',
  lumi: 'nova',
  ghosty: 'bit',
};

export const VALID_GATE_MODES = new Set(['auto', 'smart', 'all']);

export const DEFAULT_SETTINGS = Object.freeze({
  gateMode: 'auto',
  petId: 'astro',
  muted: false,
  shortcut: 'Alt+Shift+A',
  autoLaunch: true,
  launchAtLogin: true,
  notifications: true,
  anchor: null, // { x, y } = bottom-right corner of the pet window on screen
  lastQuitAt: 0,
});

export const SHORTCUT_RE = /^(?:(?:CommandOrControl|Ctrl|Control|Alt|Option|Shift|Super|Meta)\+){1,3}[A-Za-z0-9]$/;

export function normalizeSettings(raw = {}) {
  /** @type {import('../types.d.ts').PetSettings} */
  const s = { ...DEFAULT_SETTINGS };
  if (VALID_GATE_MODES.has(raw.gateMode)) s.gateMode = raw.gateMode;
  // v1 used `skin`; keep users' choice working.
  const pet = typeof raw.petId === 'string' ? raw.petId : typeof raw.skin === 'string' ? raw.skin : '';
  if (/^[\w.:-]{1,80}$/.test(pet)) s.petId = LEGACY_PET_MAP[pet] || pet;
  for (const key of ['muted', 'autoLaunch', 'launchAtLogin', 'notifications']) {
    if (typeof raw[key] === 'boolean') s[key] = raw[key];
  }
  if (typeof raw.shortcut === 'string' && (raw.shortcut === '' || SHORTCUT_RE.test(raw.shortcut))) {
    s.shortcut = raw.shortcut;
  }
  if (raw.anchor && Number.isFinite(raw.anchor.x) && Number.isFinite(raw.anchor.y)) {
    s.anchor = { x: Math.round(raw.anchor.x), y: Math.round(raw.anchor.y) };
  }
  if (Number.isFinite(raw.lastQuitAt)) s.lastQuitAt = raw.lastQuitAt;
  return s;
}
