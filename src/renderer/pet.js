const hit = document.getElementById('pet-hit');
const canvas = document.getElementById('pet-canvas');
const dot = document.getElementById('status-dot');
const renderer = new window.PixelPetRenderer(canvas);

let apiBase = 'http://127.0.0.1:47821';
let token = '';
let petsCatalog = [];
let lastSoundSeq = 0;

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
  hit.title = `${state.aggregate?.statusText || 'Ready'} — Click: panel • Double-click: Antigravity • Drag: move`;
}

// Dragging moves the tight 104x104 window directly (supports dragging all the way to y = 0!)
let dragging = false;
let moved = false;
let totalDx = 0;
let totalDy = 0;
let lastScreenX = 0;
let lastScreenY = 0;
let clickTimer = null;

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
  if (Math.hypot(totalDx, totalDy) > 4) moved = true;
  if (moved && (dx !== 0 || dy !== 0)) {
    lastScreenX = e.screenX;
    lastScreenY = e.screenY;
    window.petApi?.dragMove(dx, dy);
  }
});

hit.addEventListener('pointerup', () => {
  if (!dragging) return;
  dragging = false;
  if (moved) {
    window.petApi?.dragEnd();
    return;
  }
  if (clickTimer) clearTimeout(clickTimer);
  clickTimer = setTimeout(() => {
    clickTimer = null;
    renderer.pat();
    window.petSound.play('pat');
    window.petApi?.togglePanel();
  }, 210);
});

hit.addEventListener('dblclick', () => {
  if (clickTimer) {
    clearTimeout(clickTimer);
    clickTimer = null;
  }
  window.petApi?.focusAntigravity();
});

hit.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.petApi?.showContextMenu();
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
  await refreshPets();
  connectEvents();
}

init();
