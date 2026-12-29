const hit = document.getElementById('pet-hit');
const canvas = document.getElementById('pet-canvas');
const dot = document.getElementById('status-dot');
const dock = document.getElementById('quick-dock');
const btnQChat = document.getElementById('btn-q-chat');
const btnQGate = document.getElementById('btn-q-gate');
const btnQPanel = document.getElementById('btn-q-panel');
const renderer = new window.PixelPetRenderer(canvas);

let apiBase = 'http://127.0.0.1:47821';
let token = '';
let petsCatalog = [];
let lastSoundSeq = 0;
let currentGateMode = 'auto';
let dockVisible = false;
let hideDockTimer = null;
let previewHover = false;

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
  if (!dragging) setDockVisible(true);
}

function scheduleHideDock() {
  if (hideDockTimer) clearTimeout(hideDockTimer);
  hideDockTimer = setTimeout(() => {
    hideDockTimer = null;
    if (!previewHover && !hit.matches(':hover') && !dock.matches(':hover')) {
      setDockVisible(false);
    }
  }, 180);
}

function updateGateButton(mode) {
  currentGateMode = mode || 'auto';
  btnQGate.classList.toggle('gate-smart', currentGateMode === 'smart');
  btnQGate.classList.toggle('gate-all', currentGateMode === 'all');
  if (currentGateMode === 'smart') {
    btnQGate.title = 'Gate: Smart (click for Auto)';
  } else if (currentGateMode === 'all') {
    btnQGate.title = 'Gate: All (click for Auto)';
  } else {
    btnQGate.title = 'Gate: Auto (click for Smart)';
  }
}

function updateDot(agg, hasUnread) {
  const s = agg?.status || 'idle';
  if (s === 'idle' || s === 'sleeping' || (s === 'done' && !hasUnread)) {
    dot.className = 'status-dot hidden';
    return;
  }
  dot.className = `status-dot ${s}`;
}

function applyState(state) {
  if (!state) return;
  const muted = Boolean(state.settings?.muted);
  window.petSound.muted = muted;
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

  renderer.setState({
    petId,
    status: state.aggregate?.status || 'idle',
    spriteUrl,
    cellWidth: meta?.cellWidth || 192,
    cellHeight: meta?.cellHeight || 208,
  });

  const hasUnread = (state.sessions || []).some((s) => !s.acknowledged && (s.status === 'done' || s.status === 'error'));
  updateDot(state.aggregate, hasUnread);
  updateGateButton(state.settings?.gateMode || 'auto');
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
  window.petApi?.openPanel('new-chat');
});

btnQGate.addEventListener('click', async (e) => {
  e.stopPropagation();
  const nextMode = currentGateMode === 'auto' ? 'smart' : 'auto';
  try {
    const res = await fetch(`${apiBase}/api/settings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ gateMode: nextMode }),
    });
    if (res.ok) {
      updateGateButton(nextMode);
      window.petSound.play('pat');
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
  const es = new EventSource(`${apiBase}/api/events?token=${encodeURIComponent(token)}`);
  es.onmessage = (e) => {
    try {
      applyState(JSON.parse(e.data));
    } catch {
      // ignore
    }
  };
  es.onerror = () => {
    es.close();
    setTimeout(async () => {
      await refreshPets();
      connectEvents();
    }, 1800);
  };
}

async function init() {
  const boot = await window.petApi?.getBootstrap();
  if (boot?.port) apiBase = `http://127.0.0.1:${boot.port}`;
  if (boot?.token) token = boot.token;
  window.petApi?.onPreviewHover?.((on) => {
    previewHover = Boolean(on);
    setDockVisible(previewHover);
  });
  await refreshPets();
  connectEvents();
}

init();
