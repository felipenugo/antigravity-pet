const GATE_HINTS = {
  auto: 'Observe only — tools run without waiting here.',
  smart: 'Read-only tools run freely; commands and edits ask here.',
  all: 'Every tool asks here until allowed for the session.',
};

const el = {
  dot: document.getElementById('status-dot'),
  title: document.getElementById('status-title'),
  meta: document.getElementById('status-meta'),
  btnFocus: document.getElementById('btn-focus'),
  btnSettings: document.getElementById('btn-settings'),
  btnClose: document.getElementById('btn-close'),
  viewMain: document.getElementById('view-main'),
  viewSettings: document.getElementById('view-settings'),
  tabs: document.getElementById('session-tabs'),
  approvalBox: document.getElementById('approval-box'),
  queuedBar: document.getElementById('queued-bar'),
  queuedText: document.getElementById('queued-text'),
  btnClearQueue: document.getElementById('btn-clear-queue'),
  responseCard: document.getElementById('response-card'),
  responseLabel: document.getElementById('response-label'),
  responseBody: document.getElementById('response-body'),
  btnCopy: document.getElementById('btn-copy'),
  activityCard: document.getElementById('activity-card'),
  activityCount: document.getElementById('activity-count'),
  activityList: document.getElementById('activity-list'),
  emptyState: document.getElementById('empty-state'),
  emptyPetImg: document.getElementById('empty-pet-img'),
  btnEmptyDemo: document.getElementById('btn-empty-demo'),
  toast: document.getElementById('toast'),
  settingsToast: document.getElementById('settings-toast'),
  newChatBar: document.getElementById('new-chat-bar'),
  btnCancelNewChat: document.getElementById('btn-cancel-new-chat'),
  followupForm: document.getElementById('followup-form'),
  followupInput: document.getElementById('followup-input'),
  followupBtn: document.getElementById('followup-btn'),
  skinGrid: document.getElementById('skin-grid'),
  gateSwitch: document.getElementById('gate-switch'),
  gateHint: document.getElementById('gate-hint'),
  shortcutPills: document.getElementById('shortcut-pills'),
  btnMuteToggle: document.getElementById('btn-mute-toggle'),
  btnDemo: document.getElementById('btn-demo'),
  btnHide: document.getElementById('btn-hide'),
};

let apiBase = 'http://127.0.0.1:47821';
let token = '';
let state = null;
let petsCatalog = [];
let selectedSessionId = '';
let lastApprovalId = '';
let settingsOpen = false;
let newChatMode = false;
let skinGridBuilt = false;
let toastTimer = null;

function headers(json = false) {
  const h = { Authorization: `Bearer ${token}` };
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

function showToast(msg) {
  el.toast.textContent = msg;
  el.settingsToast.textContent = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.textContent = '';
    el.settingsToast.textContent = '';
  }, 2200);
}

async function safeFetchJson(url, opts = {}) {
  try {
    const res = await fetch(url, opts);
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      showToast(data?.error || `Request failed (${res.status})`);
      return null;
    }
    return data;
  } catch {
    showToast('Pet daemon unreachable');
    return null;
  }
}

function setSettingsView(open) {
  settingsOpen = Boolean(open);
  el.viewMain.classList.toggle('hidden', settingsOpen);
  el.viewSettings.classList.toggle('hidden', !settingsOpen);
  el.btnSettings.classList.toggle('active', settingsOpen);
}

function syncComposerPlaceholder(active) {
  if (newChatMode) {
    el.followupBtn.title = 'Start new chat';
    el.followupInput.placeholder = 'Ask anything to start a new chat…';
    return;
  }
  const busy = active && ['thinking', 'working', 'approval'].includes(active.status) && !active.isDemo;
  el.followupBtn.title = busy ? 'Queue follow-up' : 'Send';
  el.followupInput.placeholder = busy ? 'Queue next prompt…' : 'Message Antigravity…';
}

function setNewChatMode(enabled) {
  newChatMode = Boolean(enabled);
  if (newChatMode) setSettingsView(false);
  el.newChatBar.classList.toggle('hidden', !newChatMode);
  el.followupForm.classList.toggle('new-chat-mode', newChatMode);
  syncComposerPlaceholder(state ? pickSession(state) : null);
  if (newChatMode) {
    setTimeout(() => el.followupInput.focus(), 20);
  }
}

function escapeHtml(s) {
  return String(s || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderMiniMarkdown(text) {
  const escaped = escapeHtml(text);
  const lines = escaped.split(/\r?\n/);
  const parts = [];
  let inList = false;

  const fmtInline = (line) =>
    line
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        parts.push('</ul>');
        inList = false;
      }
      continue;
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!inList) {
        parts.push('<ul>');
        inList = true;
      }
      parts.push(`<li>${fmtInline(line.slice(2))}</li>`);
    } else {
      if (inList) {
        parts.push('</ul>');
        inList = false;
      }
      parts.push(`<p>${fmtInline(line)}</p>`);
    }
  }
  if (inList) parts.push('</ul>');
  return parts.join('');
}

function formatTokens(tokens) {
  const n = tokens?.total || 0;
  if (!n) return '';
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k tok` : `${n} tok`;
}

function pickSession(s) {
  const list = s.sessions || [];
  if (selectedSessionId) {
    const found = list.find((x) => x.id === selectedSessionId);
    if (found) return found;
  }
  if (s.aggregate?.sessionId) {
    const agg = list.find((x) => x.id === s.aggregate.sessionId);
    if (agg) return agg;
  }
  return list[0] || null;
}

function renderSkinGrid(activeId) {
  if (!skinGridBuilt && petsCatalog.length > 0) {
    el.skinGrid.innerHTML = '';
    for (const pet of petsCatalog) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.petId = pet.id;
      btn.className = 'skin-btn';
      btn.title = pet.description || pet.name;

      const img = document.createElement('img');
      if (pet.format === 'builtin') {
        img.src = window.renderPetThumbnailDataUrl(pet.id, 48);
      } else {
        img.src = `${apiBase}/api/pets/${encodeURIComponent(pet.id)}/sprite?token=${encodeURIComponent(token)}`;
        img.style.objectFit = 'cover';
        img.style.objectPosition = '0 0';
      }
      const label = document.createElement('span');
      label.textContent = pet.name.split(' ')[0];
      btn.append(img, label);

      btn.addEventListener('click', async () => {
        const res = await safeFetchJson(`${apiBase}/api/settings`, {
          method: 'POST',
          headers: headers(true),
          body: JSON.stringify({ petId: pet.id }),
        });
        if (res) showToast(`Pet: ${pet.name}`);
      });
      el.skinGrid.appendChild(btn);
    }
    skinGridBuilt = true;
  }
  el.skinGrid.querySelectorAll('.skin-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.petId === activeId);
  });
}

function renderApprovals(list) {
  if (!list || list.length === 0) {
    el.approvalBox.classList.add('hidden');
    el.approvalBox.innerHTML = '';
    lastApprovalId = '';
    return;
  }
  const first = list[0];
  if (first.id === lastApprovalId) return;
  lastApprovalId = first.id;

  // Always jump back to main view when an approval needs attention.
  if (settingsOpen) setSettingsView(false);

  el.approvalBox.classList.remove('hidden');
  el.approvalBox.innerHTML = `
    <div class="approval-head">
      <span class="chip">${escapeHtml(first.toolName)}${first.isDemo ? ' · Demo' : ''}</span>
      <span class="approval-meta">${list.length > 1 ? `+${list.length - 1} waiting` : 'Needs approval'}</span>
    </div>
    <div class="approval-detail">${escapeHtml(first.detail || first.label)}</div>
    <input id="deny-note" class="deny-note" type="text" placeholder="Optional note if denying…" />
    <div class="btn-row">
      <button type="button" class="btn btn-allow" data-action="allow">Allow</button>
      <button type="button" class="btn btn-always" data-action="allow_session">Always</button>
      <button type="button" class="btn btn-deny" data-action="deny">Deny</button>
      <button type="button" class="btn btn-app" data-action="ask">App</button>
    </div>
  `;

  const actionBtns = el.approvalBox.querySelectorAll('button[data-action]');
  actionBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.action;
      const reason = document.getElementById('deny-note')?.value || '';
      actionBtns.forEach((b) => { b.disabled = true; });
      const res = await safeFetchJson(`${apiBase}/api/approvals/${encodeURIComponent(first.id)}`, {
        method: 'POST',
        headers: headers(true),
        body: JSON.stringify({ action, reason }),
      });
      if (res) {
        showToast(action === 'deny' ? 'Denied' : action === 'ask' ? 'Opening Antigravity…' : 'Approved');
      } else {
        actionBtns.forEach((b) => { b.disabled = false; });
      }
    });
  });
}

function applyState(next) {
  if (!next) return;
  state = next;

  const active = pickSession(next);
  const agg = next.aggregate || { status: 'idle', statusText: 'Ready' };
  const petId = next.settings?.petId || 'astro';
  const petMeta = petsCatalog.find((p) => p.id === petId);

  el.dot.className = `dot ${active?.status || agg.status}`;
  el.title.textContent = active?.statusText || agg.statusText || 'Ready';

  const meta = [petMeta?.name || petId];
  if (active?.model) meta.push(active.model);
  const tok = formatTokens(active?.tokens);
  if (tok) meta.push(tok);
  el.meta.textContent = meta.join(' · ');

  // Session tabs
  const sessions = next.sessions || [];
  if (sessions.length > 1) {
    el.tabs.classList.remove('hidden');
    el.tabs.innerHTML = '';
    for (const s of sessions.slice(0, 6)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `session-tab${active && s.id === active.id ? ' active' : ''}`;
      b.textContent = s.title || 'Chat';
      b.addEventListener('click', () => {
        selectedSessionId = s.id;
        if (!s.acknowledged) {
          safeFetchJson(`${apiBase}/api/sessions/${encodeURIComponent(s.id)}/ack`, {
            method: 'POST',
            headers: headers(),
          });
        }
        applyState(state);
      });
      el.tabs.appendChild(b);
    }
  } else {
    el.tabs.classList.add('hidden');
  }

  renderApprovals(next.pendingApprovals || []);

  // Queued follow-up
  if (active?.queuedFollowUp) {
    el.queuedBar.classList.remove('hidden');
    el.queuedText.textContent = `Queued: ${active.queuedFollowUp}`;
  } else {
    el.queuedBar.classList.add('hidden');
  }

  // Response / error / prompt
  let hasContent = (next.pendingApprovals || []).length > 0;
  if (active?.lastResponse) {
    hasContent = true;
    el.responseCard.classList.remove('hidden');
    el.responseLabel.textContent = 'Response';
    el.responseBody.innerHTML = renderMiniMarkdown(active.lastResponse);
    el.btnCopy.classList.remove('hidden');
  } else if (active?.errorText) {
    hasContent = true;
    el.responseCard.classList.remove('hidden');
    el.responseLabel.textContent = 'Error';
    el.responseBody.innerHTML = renderMiniMarkdown(active.errorText);
    el.btnCopy.classList.add('hidden');
  } else if (active?.lastPrompt) {
    hasContent = true;
    el.responseCard.classList.remove('hidden');
    el.responseLabel.textContent = 'Prompt';
    el.responseBody.innerHTML = renderMiniMarkdown(active.lastPrompt);
    el.btnCopy.classList.add('hidden');
  } else {
    el.responseCard.classList.add('hidden');
  }

  // Tool steps
  const tools = active?.recentTools || [];
  if (tools.length > 0) {
    hasContent = true;
    el.activityCard.classList.remove('hidden');
    el.activityCount.textContent = String(tools.length);
    el.activityList.innerHTML = tools
      .slice(0, 8)
      .map(
        (t) => `<div class="activity-item"><span class="lbl">${escapeHtml(t.label)}</span><span class="st ${escapeHtml(t.status)}">${escapeHtml(t.status)}</span></div>`,
      )
      .join('');
  } else {
    el.activityCard.classList.add('hidden');
  }

  // Empty state
  if (!hasContent) {
    el.emptyState.classList.remove('hidden');
    if (!petMeta || petMeta.format === 'builtin') {
      el.emptyPetImg.src = window.renderPetThumbnailDataUrl(petId, 64);
    } else {
      el.emptyPetImg.src = `${apiBase}/api/pets/${encodeURIComponent(petId)}/sprite?token=${encodeURIComponent(token)}`;
    }
  } else {
    el.emptyState.classList.add('hidden');
  }

  // Settings controls
  const mode = next.settings?.gateMode || 'auto';
  el.gateSwitch.querySelectorAll('button[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  el.gateHint.textContent = GATE_HINTS[mode] || GATE_HINTS.auto;

  const sc = next.settings?.shortcut ?? 'Alt+Shift+A';
  el.shortcutPills.querySelectorAll('button[data-shortcut]').forEach((b) => {
    b.classList.toggle('active', b.dataset.shortcut === sc);
  });

  el.btnMuteToggle.setAttribute('aria-pressed', String(!next.settings?.muted));
  renderSkinGrid(petId);

  // Composer placeholder
  syncComposerPlaceholder(active);
}

// Header actions
el.btnClose.addEventListener('click', () => window.petApi?.closePanel());
el.btnFocus.addEventListener('click', () => window.petApi?.focusAntigravity());
el.btnSettings.addEventListener('click', () => setSettingsView(!settingsOpen));

// Main actions
el.btnCopy.addEventListener('click', async () => {
  const active = pickSession(state || {});
  if (!active?.lastResponse) return;
  await window.petApi?.copyText(active.lastResponse);
  showToast('Copied');
});
el.btnClearQueue.addEventListener('click', () => {
  const active = pickSession(state || {});
  const qs = active ? `?conversationId=${encodeURIComponent(active.id)}` : '';
  safeFetchJson(`${apiBase}/api/followup${qs}`, { method: 'DELETE', headers: headers() });
});
el.btnEmptyDemo.addEventListener('click', () =>
  safeFetchJson(`${apiBase}/api/demo`, { method: 'POST', headers: headers() }),
);

// Settings actions
el.gateSwitch.querySelectorAll('button[data-mode]').forEach((b) => {
  b.addEventListener('click', async () => {
    const res = await safeFetchJson(`${apiBase}/api/settings`, {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ gateMode: b.dataset.mode }),
    });
    if (res) showToast(`Gate: ${b.dataset.mode}`);
  });
});

el.shortcutPills.querySelectorAll('button[data-shortcut]').forEach((b) => {
  b.addEventListener('click', async () => {
    const val = b.dataset.shortcut;
    const res = await safeFetchJson(`${apiBase}/api/settings`, {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ shortcut: val }),
    });
    if (res) showToast(val ? `Shortcut: ${val}` : 'Shortcut off');
  });
});

el.btnMuteToggle.addEventListener('click', () =>
  safeFetchJson(`${apiBase}/api/settings`, {
    method: 'POST',
    headers: headers(true),
    body: JSON.stringify({ muted: !state?.settings?.muted }),
  }),
);

el.btnDemo.addEventListener('click', async () => {
  setSettingsView(false);
  await safeFetchJson(`${apiBase}/api/demo`, { method: 'POST', headers: headers() });
});

el.btnHide.addEventListener('click', () => window.petApi?.hidePet());
el.btnCancelNewChat.addEventListener('click', () => setNewChatMode(false));

// Composer submit
el.followupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = el.followupInput.value.trim();
  if (!text) return;
  el.followupInput.value = '';
  if (newChatMode) {
    const data = await safeFetchJson(`${apiBase}/api/new-chat`, {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ text }),
    });
    if (!data) return;
    setNewChatMode(false);
    if (data.conversationId) selectedSessionId = data.conversationId;
    if (data.mode === 'created_conversation') {
      showToast('Started new chat');
    } else if (data.mode === 'clipboard') {
      await window.petApi?.copyText(text);
      await window.petApi?.focusAntigravity();
      showToast('Copied — paste in New Chat');
    }
    return;
  }
  const active = pickSession(state || {});
  const data = await safeFetchJson(`${apiBase}/api/followup`, {
    method: 'POST',
    headers: headers(true),
    body: JSON.stringify({ text, conversationId: active?.id }),
  });
  if (!data) return;
  if (data.mode === 'queued') showToast('Queued for end of turn');
  else if (data.mode === 'created_conversation') showToast('Started new chat');
  else if (data.mode === 'clipboard') {
    await window.petApi?.copyText(text);
    await window.petApi?.focusAntigravity();
    showToast('Copied & opened Antigravity');
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (settingsOpen) setSettingsView(false);
    else if (newChatMode && el.followupInput.value.trim()) el.followupInput.value = '';
    else {
      setNewChatMode(false);
      window.petApi?.closePanel();
    }
  }
});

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
    setTimeout(connectEvents, 1800);
  };
}

function applyPanelMode(mode) {
  if (mode === 'new-chat') {
    setNewChatMode(true);
  } else if (mode === 'settings') {
    setNewChatMode(false);
    setSettingsView(true);
  } else {
    setNewChatMode(false);
    setSettingsView(false);
  }
}

window.petApi?.onPanelMode?.(applyPanelMode);

async function init() {
  const boot = await window.petApi?.getBootstrap();
  if (boot?.port) apiBase = `http://127.0.0.1:${boot.port}`;
  if (boot?.token) token = boot.token;
  if (boot?.initialMode) applyPanelMode(boot.initialMode);
  try {
    const res = await fetch(`${apiBase}/api/pets`, { headers: headers() });
    if (res.ok) petsCatalog = (await res.json()).pets || [];
  } catch {
    // ignore
  }
  connectEvents();
}

init();
