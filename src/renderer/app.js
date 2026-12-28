const params = new URLSearchParams(window.location.search);
const PORT = params.get('port') || '47821';
const API_BASE = `http://127.0.0.1:${PORT}`;

const SKIN_ORDER = ['astroneko', 'lumi', 'ghosty'];
const SKIN_LABELS = {
  astroneko: 'Astro-Neko',
  lumi: 'Lumi Orb',
  ghosty: 'Pixel Ghosty',
};

const el = {
  popover: document.getElementById('popover'),
  petDock: document.getElementById('pet-dock'),
  petCanvas: document.getElementById('pet-canvas'),
  headerDot: document.getElementById('header-dot'),
  headerStatus: document.getElementById('header-status'),
  headerMeta: document.getElementById('header-meta'),
  pillDot: document.getElementById('pill-dot'),
  pillText: document.getElementById('pill-text'),
  gateSwitch: document.getElementById('gate-switch'),
  approvalContainer: document.getElementById('approval-container'),
  queuedBanner: document.getElementById('queued-banner'),
  queuedText: document.getElementById('queued-text'),
  btnClearQueue: document.getElementById('btn-clear-queue'),
  previewCard: document.getElementById('preview-card'),
  previewLabel: document.getElementById('preview-label'),
  previewText: document.getElementById('preview-text'),
  btnCopyResponse: document.getElementById('btn-copy-response'),
  timelineCard: document.getElementById('timeline-card'),
  timeline: document.getElementById('timeline'),
  followupForm: document.getElementById('followup-form'),
  followupInput: document.getElementById('followup-input'),
  followupBtn: document.getElementById('followup-btn'),
  toast: document.getElementById('toast'),
  btnDemo: document.getElementById('btn-demo'),
  btnSkin: document.getElementById('btn-skin'),
  btnMute: document.getElementById('btn-mute'),
  btnFocus: document.getElementById('btn-focus'),
  btnClose: document.getElementById('btn-close'),
};

const renderer = new window.PetRenderer(el.petCanvas);

let currentState = null;
let popoverOpen = false;
let lastSoundSeq = 0;
let lastApprovalId = '';
let lastStatus = 'idle';
let toastTimer = null;
let currentIgnore = true;

function showToast(msg) {
  el.toast.textContent = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.textContent = '';
  }, 2400);
}

function setPopover(open) {
  popoverOpen = Boolean(open);
  el.popover.classList.toggle('hidden', !popoverOpen);
  updateMousePassthrough();
}

function formatTokens(tokens) {
  const total = tokens?.total || 0;
  if (total <= 0) return '';
  if (total >= 1000) return `${(total / 1000).toFixed(1)}k tok`;
  return `${total} tok`;
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderApproval(approvals) {
  if (!approvals || approvals.length === 0) {
    el.approvalContainer.classList.add('hidden');
    el.approvalContainer.innerHTML = '';
    lastApprovalId = '';
    return;
  }

  const first = approvals[0];
  if (first.id === lastApprovalId) return; // avoid wiping user's typed deny note!
  lastApprovalId = first.id;

  el.approvalContainer.classList.remove('hidden');
  el.approvalContainer.innerHTML = `
    <div class="approval-card">
      <div class="approval-head">
        <span class="tool-chip">${escapeHtml(first.toolName)}${first.isDemo ? ' • DEMO' : ''}</span>
        <span style="font-size:10px;color:#ffe399;">${approvals.length > 1 ? `+${approvals.length - 1} waiting` : 'Approval required'}</span>
      </div>
      <div class="approval-detail">${escapeHtml(first.detail || first.label)}</div>
      <input id="deny-reason-input" class="deny-note" type="text" placeholder="Optional note if denying…" />
      <div class="btn-row">
        <button type="button" class="btn btn-allow" data-action="allow">Allow</button>
        <button type="button" class="btn btn-always" data-action="allow_session">Always</button>
        <button type="button" class="btn btn-deny" data-action="deny">Deny</button>
        <button type="button" class="btn btn-app" data-action="ask">App ↗</button>
      </div>
    </div>
  `;

  el.approvalContainer.querySelectorAll('button[data-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.action;
      const reasonInput = document.getElementById('deny-reason-input');
      const reason = reasonInput ? reasonInput.value : '';
      try {
        await fetch(`${API_BASE}/api/approvals/${encodeURIComponent(first.id)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, reason }),
        });
        showToast(
          action === 'deny'
            ? 'Denied from pet'
            : action === 'ask'
              ? 'Opening Antigravity…'
              : action === 'allow_session'
                ? `Allowed ${first.toolName} for session`
                : 'Approved!',
        );
      } catch {
        showToast('Failed to send decision');
      }
    });
  });
}

function applyState(next) {
  if (!next) return;
  const prevStatus = lastStatus;
  currentState = next;
  lastStatus = next.status;

  window.petSound.muted = Boolean(next.muted);
  if (next.soundCue && next.soundCue.seq > lastSoundSeq) {
    lastSoundSeq = next.soundCue.seq;
    window.petSound.play(next.soundCue.type);
  }

  renderer.setState({
    skin: next.skin,
    status: next.status,
    toolIcon: next.currentTool?.icon || 'wrench',
  });

  // Status dots & labels
  el.headerDot.className = `status-dot ${next.status}`;
  el.pillDot.className = `status-dot ${next.status}`;
  el.headerStatus.textContent = next.statusText || next.status;
  el.pillText.textContent = next.statusText || next.status;

  const metaParts = [SKIN_LABELS[next.skin] || next.skin];
  if (next.model) metaParts.push(next.model);
  const tokStr = formatTokens(next.tokens);
  if (tokStr) metaParts.push(tokStr);
  el.headerMeta.textContent = metaParts.join(' • ');

  // Mute icon
  el.btnMute.textContent = next.muted ? '✕' : '♪';
  el.btnMute.title = next.muted ? 'Unmute chimes' : 'Mute chimes';

  // Gate mode switch
  el.gateSwitch.querySelectorAll('button[data-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === next.gateMode);
  });

  // Auto-open popover when an approval arrives or a task finishes
  if (next.pendingApprovals && next.pendingApprovals.length > 0 && !popoverOpen) {
    setPopover(true);
  } else if (prevStatus !== 'done' && next.status === 'done' && next.lastResponse && !popoverOpen) {
    setPopover(true);
  }

  renderApproval(next.pendingApprovals || []);

  // Queued follow-up banner
  if (next.queuedFollowUp) {
    el.queuedBanner.classList.remove('hidden');
    el.queuedText.textContent = `Queued: ${next.queuedFollowUp}`;
  } else {
    el.queuedBanner.classList.add('hidden');
  }

  // Response / Prompt preview
  if (next.lastResponse) {
    el.previewCard.classList.remove('hidden');
    el.previewLabel.textContent = next.status === 'error' ? 'Error Detail' : 'Latest Response';
    el.previewText.textContent = next.lastResponse;
    el.btnCopyResponse.classList.remove('hidden');
  } else if (next.errorText) {
    el.previewCard.classList.remove('hidden');
    el.previewLabel.textContent = 'Error Detail';
    el.previewText.textContent = next.errorText;
    el.btnCopyResponse.classList.add('hidden');
  } else if (next.lastPrompt) {
    el.previewCard.classList.remove('hidden');
    el.previewLabel.textContent = 'Current Prompt';
    el.previewText.textContent = next.lastPrompt;
    el.btnCopyResponse.classList.add('hidden');
  } else {
    el.previewCard.classList.add('hidden');
  }

  // Recent tool timeline
  const tools = next.recentTools || [];
  if (tools.length > 0) {
    el.timelineCard.classList.remove('hidden');
    el.timeline.innerHTML = tools
      .slice(0, 6)
      .map(
        (t) => `
        <div class="tool-item">
          <span class="name" title="${escapeHtml(t.detail || t.label)}">${escapeHtml(t.label)}</span>
          <span class="tool-state ${escapeHtml(t.status)}">${escapeHtml(t.status)}</span>
        </div>`,
      )
      .join('');
  } else {
    el.timelineCard.classList.add('hidden');
  }

  // Follow-up button label
  const isActive = next.status === 'thinking' || next.status === 'working' || next.status === 'approval';
  el.followupBtn.textContent = isActive ? 'Queue' : 'Send';
  el.followupInput.placeholder = isActive
    ? 'Queue a follow-up for when it finishes…'
    : 'Ask Antigravity something new…';
}

// Dynamic click-through so transparent areas never block Windows or Codex's pet
let dragging = false;
let dragMoved = false;
let lastScreenX = 0;
let lastScreenY = 0;

function isPointInteractive(clientX, clientY) {
  if (dragging) return true;
  const hit = document.elementFromPoint(clientX, clientY);
  if (!hit) return false;
  return Boolean(hit.closest('.interactive'));
}

let lastMouseX = -1;
let lastMouseY = -1;

function updateMousePassthrough() {
  if (dragging) {
    if (currentIgnore) {
      currentIgnore = false;
      window.petApi?.setIgnoreMouse(false);
    }
    return;
  }
  const over = isPointInteractive(lastMouseX, lastMouseY);
  const shouldIgnore = !over;
  if (shouldIgnore !== currentIgnore) {
    currentIgnore = shouldIgnore;
    window.petApi?.setIgnoreMouse(shouldIgnore);
  }
}

window.addEventListener('mousemove', (e) => {
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
  if (dragging) {
    const dx = e.screenX - lastScreenX;
    const dy = e.screenY - lastScreenY;
    if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
      dragMoved = true;
      lastScreenX = e.screenX;
      lastScreenY = e.screenY;
      window.petApi?.moveBy(dx, dy);
    }
    return;
  }
  updateMousePassthrough();
});

// Dragging & clicking on the pet
el.petDock.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  dragMoved = false;
  lastScreenX = e.screenX;
  lastScreenY = e.screenY;
  window.petApi?.setIgnoreMouse(false);
  currentIgnore = false;
});

window.addEventListener('pointerup', (e) => {
  if (!dragging) return;
  dragging = false;
  if (dragMoved) {
    window.petApi?.savePosition();
  } else if (e.target.closest('#pet-dock')) {
    renderer.pat();
    window.petSound.play('pat');
    setPopover(!popoverOpen);
  }
  updateMousePassthrough();
});

el.petDock.addEventListener('dblclick', () => {
  window.petApi?.focusAntigravity();
  showToast('Focusing Antigravity…');
});

el.petDock.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.petApi?.showContextMenu();
});

// Header buttons
el.btnClose.addEventListener('click', () => setPopover(false));
el.btnFocus.addEventListener('click', () => {
  window.petApi?.focusAntigravity();
  showToast('Opening Antigravity…');
});
el.btnDemo.addEventListener('click', async () => {
  await fetch(`${API_BASE}/api/demo`, { method: 'POST' });
  setPopover(true);
});
el.btnSkin.addEventListener('click', async () => {
  const idx = SKIN_ORDER.indexOf(currentState?.skin || 'astroneko');
  const nextSkin = SKIN_ORDER[(idx + 1) % SKIN_ORDER.length];
  await fetch(`${API_BASE}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ skin: nextSkin }),
  });
  renderer.pat();
  showToast(`Skin: ${SKIN_LABELS[nextSkin]}`);
});
el.btnMute.addEventListener('click', async () => {
  await fetch(`${API_BASE}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ muted: !currentState?.muted }),
  });
});

// Gate mode toggle
el.gateSwitch.querySelectorAll('button[data-mode]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const mode = btn.dataset.mode;
    await fetch(`${API_BASE}/api/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gateMode: mode }),
    });
    showToast(`Gate Mode: ${mode.toUpperCase()}`);
  });
});

// Clear queued follow-up
el.btnClearQueue.addEventListener('click', async () => {
  await fetch(`${API_BASE}/api/followup`, { method: 'DELETE' });
  showToast('Queue cleared');
});

// Copy latest response
el.btnCopyResponse.addEventListener('click', async () => {
  const text = currentState?.lastResponse || '';
  if (!text) return;
  await window.petApi?.copyText(text);
  showToast('Copied response!');
});

// Follow-up submit
el.followupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = el.followupInput.value.trim();
  if (!text) return;
  el.followupInput.value = '';
  try {
    const res = await fetch(`${API_BASE}/api/followup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    const data = await res.json();
    if (data.mode === 'queued') {
      showToast('Queued for end of turn!');
    } else if (data.mode === 'created_conversation') {
      showToast('Started new Antigravity chat!');
    } else if (data.mode === 'clipboard') {
      await window.petApi?.copyText(text);
      await window.petApi?.focusAntigravity();
      showToast('Copied & focused Antigravity!');
    }
  } catch {
    showToast('Could not send follow-up');
  }
});

// Main-process tray actions
window.petApi?.onAction((action) => {
  if (action?.type === 'toggle-popover') setPopover(!popoverOpen);
  if (action?.type === 'open-popover') setPopover(true);
});

// Connect SSE stream with automatic reconnect
function connectEvents() {
  const es = new EventSource(`${API_BASE}/api/events`);
  es.onmessage = (event) => {
    try {
      applyState(JSON.parse(event.data));
    } catch {
      // ignore malformed frame
    }
  };
  es.onerror = () => {
    es.close();
    setTimeout(connectEvents, 1800);
  };
}

connectEvents();
