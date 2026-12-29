const hit = /** @type {HTMLElement} */ (document.getElementById('pet-hit'));
const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('pet-canvas'));
const dock = /** @type {HTMLElement} */ (document.getElementById('quick-dock'));
const btnQChat = /** @type {HTMLButtonElement} */ (document.getElementById('btn-q-chat'));
const btnQMute = /** @type {HTMLButtonElement} */ (document.getElementById('btn-q-mute'));
const iconVolOn = /** @type {SVGElement} */ (/** @type {unknown} */ (document.getElementById('icon-vol-on')));
const iconVolOff = /** @type {SVGElement} */ (/** @type {unknown} */ (document.getElementById('icon-vol-off')));
const btnQPanel = /** @type {HTMLButtonElement} */ (document.getElementById('btn-q-panel'));
const renderer = new window.PixelPetRenderer(canvas);

let apiBase = 'http://127.0.0.1:47821';
let token = '';
/** @type {import('../../types.d.ts').PetCatalogItem[]} */
let petsCatalog = [];
let lastSoundSeq = 0;
let isMuted = false;
let dockVisible = false;
/** @type {ReturnType<typeof setTimeout> | null} */
let hideDockTimer = null;
let previewHover = false;
/** @type {import('../../types.d.ts').PetStatus | ''} */
let previewStatusOverride = '';
/** @type {import('../../types.d.ts').PublicState | null} */
let lastServerState = null;
/** @type {EventSource | null} */
let eventSource = null;

function setDockVisible(visible) {
  const next = Boolean(visible);
  if (next === dockVisible) return;
  dockVisible = next;
  dock.classList.toggle('visible', next);
  window.petApi?.setHoverExpanded(next);
}

function showDock() {
  if (hideDockTimer) {
    clearTimeout(hideDockTimer);
    hideDockTimer = null;
  }
  if (!dragging) {
    setDockVisible(true);
    renderer.setHovered(true);
  }
}

function scheduleHideDock() {
  if (hideDockTimer) clearTimeout(hideDockTimer);
  hideDockTimer = setTimeout(() => {
    hideDockTimer = null;
    if (!previewHover && !hit.matches(':hover') && !dock.matches(':hover')) {
      setDockVisible(false);
      renderer.setHovered(false);
    }
  }, 180);
}

function updateMuteButton(muted) {
  isMuted = Boolean(muted);
  btnQMute.classList.toggle('is-muted', isMuted);
  iconVolOn.classList.toggle('hidden', isMuted);
  iconVolOff.classList.toggle('hidden', !isMuted);
  btnQMute.title = isMuted ? 'Unmute chimes' : 'Mute chimes';
}

function applyState(state) {
  if (!state) return;
  lastServerState = state;
  const muted = Boolean(state.settings?.muted);
  window.petSound.muted = muted;
  updateMuteButton(muted);
  if (state.soundCue && state.soundCue.seq > lastSoundSeq) {
    lastSoundSeq = state.soundCue.seq;
    window.petSound.play(state.soundCue.type);
  }

  const petId = state.settings?.petId || 'astro';
  const meta = petsCatalog.find((p) => p.id === petId);
  const spriteUrl =
    meta && meta.format === 'codex-sheet'
      ? `${apiBase}/api/pets/${encodeURIComponent(petId)}/sprite?token=${encodeURIComponent(token)}`
      : '';

  const hasUnread = (state.sessions || []).some(
    (s) => !s.acknowledged && (s.status === 'done' || s.status === 'error'),
  );
  const displayStatus = previewStatusOverride || state.aggregate?.status || 'idle';

  renderer.setState({
    petId,
    status: displayStatus,
    hasUnread,
    spriteUrl,
    cellWidth: meta?.cellWidth || 192,
    cellHeight: meta?.cellHeight || 208,
  });

  hit.title = `${state.aggregate?.statusText || 'Ready'} — Click: open Antigravity • Drag: move`;
}

// Dragging uses cursor screen position in Electron main process (zero DPI drift!)
let dragging = false;
let moved = false;
let startScreenX = 0;
let startScreenY = 0;

hit.addEventListener('mouseenter', showDock);
hit.addEventListener('mouseleave', scheduleHideDock);
dock.addEventListener('mouseenter', showDock);
dock.addEventListener('mouseleave', scheduleHideDock);

hit.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  moved = false;
  startScreenX = e.screenX;
  startScreenY = e.screenY;
  window.petApi?.dragStart();
  hit.setPointerCapture(e.pointerId);
});

hit.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  if (!moved && Math.hypot(e.screenX - startScreenX, e.screenY - startScreenY) > 4) {
    moved = true;
    hit.classList.add('dragging');
    setDockVisible(false);
    renderer.setHovered(false);
    renderer.setDragging(true);
  }
  if (moved) {
    window.petApi?.dragMove();
  }
});

function finishPointer(allowClick) {
  if (!dragging) return;
  dragging = false;
  hit.classList.remove('dragging');
  renderer.setDragging(false);
  if (moved) {
    window.petApi?.dragEnd();
    return;
  }
  if (allowClick) {
    renderer.pat();
    window.petSound.play('pat');
    window.petApi?.focusAntigravity();
  }
}

hit.addEventListener('pointerup', () => finishPointer(true));
hit.addEventListener('pointercancel', () => finishPointer(false));

hit.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.petApi?.showContextMenu();
});

btnQChat.addEventListener('click', (e) => {
  e.stopPropagation();
  setDockVisible(false);
  renderer.setHovered(false);
  window.petApi?.openQuickChat();
});

btnQMute.addEventListener('click', async (e) => {
  e.stopPropagation();
  const nextMuted = !isMuted;
  try {
    const res = await fetch(`${apiBase}/api/settings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ muted: nextMuted }),
    });
    if (res.ok) {
      updateMuteButton(nextMuted);
      window.petSound.muted = nextMuted;
      if (!nextMuted) window.petSound.play('pat');
    }
  } catch {
    // ignore
  }
});

btnQPanel.addEventListener('click', (e) => {
  e.stopPropagation();
  setDockVisible(false);
  window.petApi?.openPanel('default');
});

async function refreshPets() {
  try {
    const res = await fetch(`${apiBase}/api/pets`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) {
      const data = await res.json();
      petsCatalog = data.pets || [];
    }
  } catch {
    // ignore
  }
}

function connectEvents() {
  eventSource?.close();
  eventSource = new EventSource(`${apiBase}/api/events?token=${encodeURIComponent(token)}`);
  eventSource.onmessage = (e) => {
    try {
      applyState(JSON.parse(e.data));
    } catch {
      // ignore
    }
  };
  eventSource.onerror = () => {
    eventSource?.close();
    setTimeout(async () => {
      await refreshPets();
      connectEvents();
    }, 1800);
  };
}

window.addEventListener('beforeunload', () => {
  eventSource?.close();
});

async function init() {
  const boot = await window.petApi?.getBootstrap();
  if (boot?.port) apiBase = `http://127.0.0.1:${boot.port}`;
  if (boot?.token) token = boot.token;
  window.petApi?.onPreviewHover?.((on) => {
    previewHover = Boolean(on);
    setDockVisible(previewHover);
  });
  window.petApi?.onPreviewHoverAnim?.((on) => {
    renderer.setHovered(Boolean(on));
  });
  window.petApi?.onPreviewDrag?.((on) => {
    renderer.setDragging(Boolean(on));
  });
  window.petApi?.onPreviewState?.((st) => {
    previewStatusOverride = st?.status || '';
    if (lastServerState) applyState(lastServerState);
    else {
      renderer.setState({
        petId: renderer.petId,
        status: previewStatusOverride || 'idle',
        hasUnread: previewStatusOverride === 'done',
      });
    }
  });
  await refreshPets();
  connectEvents();
}

init();
