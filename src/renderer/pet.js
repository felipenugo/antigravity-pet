const hit = document.getElementById('pet-hit');
const canvas = document.getElementById('pet-canvas');
const dock = document.getElementById('quick-dock');
const btnQChat = document.getElementById('btn-q-chat');
const btnQMute = document.getElementById('btn-q-mute');
const iconVolOn = document.getElementById('icon-vol-on');
const iconVolOff = document.getElementById('icon-vol-off');
const btnQPanel = document.getElementById('btn-q-panel');
const renderer = new window.PixelPetRenderer(canvas);

let apiBase = 'http://127.0.0.1:47821';
let token = '';
let petsCatalog = [];
let lastSoundSeq = 0;
let isMuted = false;
let dockVisible = false;
let hideDockTimer = null;
let previewHover = false;
let previewStatusOverride = '';
let lastServerState = null;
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

  const hasUnread = (state.sessions || []).some((s) => !s.acknowledged && (s.status === 'done' || s.status === 'error'));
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

// Dragging moves the toolbar window directly (supports dragging all the way to y = 0!)
let dragging = false;
let moved = false;
let totalDx = 0;
let totalDy = 0;
let lastScreenX = 0;
let lastScreenY = 0;

hit.addEventListener('mouseenter', showDock);
hit.addEventListener('mouseleave', scheduleHideDock);
dock.addEventListener('mouseenter', showDock);
dock.addEventListener('mouseleave', scheduleHideDock);

hit.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  moved = false;
  totalDx = 0;
  totalDy = 0;
  lastScreenX = e.screenX;
  lastScreenY = e.screenY;
  hit.setPointerCapture(e.pointerId);
});

hit.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.screenX - lastScreenX;
  const dy = e.screenY - lastScreenY;
  totalDx += dx;
  totalDy += dy;
  if (Math.hypot(totalDx, totalDy) > 4) {
    if (!moved) {
      moved = true;
      hit.classList.add('dragging');
      setDockVisible(false);
      renderer.setHovered(false);
    }
  }
  if (moved && (dx !== 0 || dy !== 0)) {
    lastScreenX = e.screenX;
    lastScreenY = e.screenY;
    window.petApi?.dragMove(dx, dy);
  }
});

hit.addEventListener('pointerup', () => {
  if (!dragging) return;
  dragging = false;
  hit.classList.remove('dragging');
  if (moved) {
    window.petApi?.dragEnd();
    return;
  }
  renderer.pat();
  window.petSound.play('pat');
  window.petApi?.focusAntigravity();
});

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
