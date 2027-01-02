const GATE_HINTS = {
  auto: 'Observe only — tools run without waiting here.',
  smart: 'Read-only tools run freely; commands and edits ask here.',
  all: 'Every tool asks here until allowed for the session.',
};

/** @param {string} id @returns {any} */
const byId = (id) => document.getElementById(id);

const el = {
  dot: /** @type {HTMLElement} */ (byId('status-dot')),
  title: /** @type {HTMLElement} */ (byId('status-title')),
  meta: /** @type {HTMLElement} */ (byId('status-meta')),
  btnFocus: /** @type {HTMLButtonElement} */ (byId('btn-focus')),
  btnSettings: /** @type {HTMLButtonElement} */ (byId('btn-settings')),
  btnClose: /** @type {HTMLButtonElement} */ (byId('btn-close')),
  viewMain: /** @type {HTMLElement} */ (byId('view-main')),
  viewSettings: /** @type {HTMLElement} */ (byId('view-settings')),
  tabs: /** @type {HTMLElement} */ (byId('session-tabs')),
  btnBarNew: /** @type {HTMLButtonElement} */ (byId('btn-bar-new')),
  btnBarBrowse: /** @type {HTMLButtonElement} */ (byId('btn-bar-browse')),
  chatPicker: /** @type {HTMLElement} */ (byId('chat-picker')),
  btnPickerClose: /** @type {HTMLButtonElement} */ (byId('btn-picker-close')),
  pickerList: /** @type {HTMLElement} */ (byId('picker-list')),
  approvalBox: /** @type {HTMLElement} */ (byId('approval-box')),
  queuedBar: /** @type {HTMLElement} */ (byId('queued-bar')),
  queuedText: /** @type {HTMLElement} */ (byId('queued-text')),
  btnClearQueue: /** @type {HTMLButtonElement} */ (byId('btn-clear-queue')),
  responseCard: /** @type {HTMLElement} */ (byId('response-card')),
  responseLabel: /** @type {HTMLElement} */ (byId('response-label')),
  responseBody: /** @type {HTMLElement} */ (byId('response-body')),
  btnCopy: /** @type {HTMLButtonElement} */ (byId('btn-copy')),
  activityCard: /** @type {HTMLDetailsElement} */ (byId('activity-card')),
  activityCount: /** @type {HTMLElement} */ (byId('activity-count')),
  activityList: /** @type {HTMLElement} */ (byId('activity-list')),
  emptyState: /** @type {HTMLElement} */ (byId('empty-state')),
  emptyPetImg: /** @type {HTMLImageElement} */ (byId('empty-pet-img')),
  btnEmptyDemo: /** @type {HTMLButtonElement} */ (byId('btn-empty-demo')),
  toast: /** @type {HTMLElement} */ (byId('toast')),
  settingsToast: /** @type {HTMLElement} */ (byId('settings-toast')),
  newChatBar: /** @type {HTMLElement} */ (byId('new-chat-bar')),
  btnCancelNewChat: /** @type {HTMLButtonElement} */ (byId('btn-cancel-new-chat')),
  idleChatBar: /** @type {HTMLElement} */ (byId('idle-chat-bar')),
  btnIdleContinue: /** @type {HTMLButtonElement} */ (byId('btn-idle-continue')),
  btnIdleNew: /** @type {HTMLButtonElement} */ (byId('btn-idle-new')),
  followupForm: /** @type {HTMLFormElement} */ (byId('followup-form')),
  followupInput: /** @type {HTMLInputElement} */ (byId('followup-input')),
  followupBtn: /** @type {HTMLButtonElement} */ (byId('followup-btn')),
  skinGrid: /** @type {HTMLElement} */ (byId('skin-grid')),
  gateSwitch: /** @type {HTMLElement} */ (byId('gate-switch')),
  gateHint: /** @type {HTMLElement} */ (byId('gate-hint')),
  shortcutPills: /** @type {HTMLElement} */ (byId('shortcut-pills')),
  btnMuteToggle: /** @type {HTMLButtonElement} */ (byId('btn-mute-toggle')),
  btnDemo: /** @type {HTMLButtonElement} */ (byId('btn-demo')),
  btnHide: /** @type {HTMLButtonElement} */ (byId('btn-hide')),
};

let apiBase = 'http://127.0.0.1:47821';
let token = '';
/** @type {import('../../types.d.ts').PublicState | null} */
let state = null;
/** @type {import('../../types.d.ts').PetCatalogItem[]} */
let petsCatalog = [];
let selectedSessionId = '';
let lastApprovalId = '';
let lastTabsSig = '';
let lastResponseSig = '';
let lastActivitySig = '';
let settingsOpen = false;
let newChatMode = false;
let pickerOpen = false;
let skinGridBuilt = false;
/** @type {ReturnType<typeof setTimeout> | null} */
let toastTimer = null;
/** @type {EventSource | null} */
let eventSource = null;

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

/**
 * @param {string} url
 * @param {RequestInit} [opts]
 * @returns {Promise<any>}
 */
async function safeFetchJson(url, opts = {}) {
  try {
    const res = await fetch(url, opts);
    /** @type {any} */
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

function shortLabel(s, max = 18) {
  const raw = String(s || 'chat')
    .replace(/\s+/g, ' ')
    .trim();
  return raw.length > max ? `${raw.slice(0, max - 1)}…` : raw;
}

function syncComposerPlaceholder(active) {
  const isExistingIdle =
    !newChatMode && Boolean(active) && !active.isDemo && !['thinking', 'working', 'approval'].includes(active.status);

  el.idleChatBar.classList.toggle('hidden', !isExistingIdle);
  el.followupForm.classList.toggle('hidden', isExistingIdle);
  if (isExistingIdle) return;

  if (newChatMode) {
    el.followupBtn.title = 'Start new chat';
    el.followupInput.placeholder = 'Ask anything to start a new chat…';
    return;
  }
  const busy = active && ['thinking', 'working', 'approval'].includes(active.status) && !active.isDemo;
  if (busy) {
    el.followupBtn.title = 'Queue follow-up';
    el.followupInput.placeholder = `Queue in ${shortLabel(active.title, 18)}`;
  } else {
    el.followupBtn.title = 'Start new chat';
    el.followupInput.placeholder = 'Start a new chat…';
  }
}

function setNewChatMode(enabled) {
  newChatMode = Boolean(enabled);
  if (newChatMode) {
    setSettingsView(false);
    setPickerOpen(false);
  }
  el.btnBarNew.classList.toggle('active', newChatMode);
  el.newChatBar.classList.toggle('hidden', !newChatMode);
  el.followupForm.classList.toggle('new-chat-mode', newChatMode);
  syncComposerPlaceholder(state ? pickSession(state) : null);
  if (newChatMode) {
    setTimeout(() => el.followupInput.focus(), 20);
  }
}

function setPickerOpen(open) {
  pickerOpen = Boolean(open);
  el.chatPicker.classList.toggle('hidden', !pickerOpen);
  el.btnBarBrowse.classList.toggle('active', pickerOpen);
  if (pickerOpen) loadConversationsPicker();
}

async function loadConversationsPicker() {
  el.pickerList.innerHTML = '<div class="picker-empty">Loading…</div>';
  const data = await safeFetchJson(`${apiBase}/api/conversations`, { headers: headers() });
  if (!data) {
    el.pickerList.innerHTML = '<div class="picker-empty">Could not load chats</div>';
    return;
  }
  el.pickerList.innerHTML = '';

  const newBtn = document.createElement('button');
  newBtn.type = 'button';
  newBtn.className = 'picker-item new-item';
  newBtn.innerHTML = '<span class="p-title">+ New chat</span>';
  newBtn.addEventListener('click', () => {
    setPickerOpen(false);
    setNewChatMode(true);
  });
  el.pickerList.appendChild(newBtn);

  const list = data.conversations || [];
  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'picker-empty';
    empty.textContent = data.available ? 'No recent conversations' : 'Open Antigravity to browse chats';
    el.pickerList.appendChild(empty);
    return;
  }

  for (const conv of list) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'picker-item';
    const dotCls = conv.runState === 'RUN_STATE_RUNNING' ? 'working' : 'idle';
    item.innerHTML = `<span class="tab-dot ${dotCls}"></span><span class="p-title">${window.escapeHtml(conv.title)}</span>`;
    item.addEventListener('click', async () => {
      const res = await safeFetchJson(`${apiBase}/api/sessions/select`, {
        method: 'POST',
        headers: headers(true),
        body: JSON.stringify({ id: conv.id, title: conv.title, runState: conv.runState }),
      });
      if (res?.ok) {
        selectedSessionId = conv.id;
        setNewChatMode(false);
        setPickerOpen(false);
        showToast(`Selected: ${shortLabel(conv.title, 22)}`);
      }
    });
    el.pickerList.appendChild(item);
  }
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
  el.skinGrid.querySelectorAll('.skin-btn').forEach((node) => {
    const btn = /** @type {HTMLButtonElement} */ (node);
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
      <span class="chip">${window.escapeHtml(first.toolName)}${first.isDemo ? ' · Demo' : ''}</span>
      <span class="approval-meta">${list.length > 1 ? `+${list.length - 1} waiting` : 'Needs approval'}</span>
    </div>
    <div class="approval-detail">${window.escapeHtml(first.detail || first.label)}</div>
    <input id="deny-note" class="deny-note" type="text" placeholder="Optional note if denying…" />
    <div class="btn-row">
      <button type="button" class="btn btn-allow" data-action="allow">Allow</button>
      <button type="button" class="btn btn-always" data-action="allow_session">Always</button>
      <button type="button" class="btn btn-deny" data-action="deny">Deny</button>
      <button type="button" class="btn btn-app" data-action="ask">App</button>
    </div>
  `;

  /** @type {NodeListOf<HTMLButtonElement>} */
  const actionBtns = el.approvalBox.querySelectorAll('button[data-action]');
  actionBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.action;
      const noteEl = /** @type {HTMLInputElement | null} */ (document.getElementById('deny-note'));
      const reason = noteEl?.value || '';
      actionBtns.forEach((b) => {
        b.disabled = true;
      });
      const res = await safeFetchJson(`${apiBase}/api/approvals/${encodeURIComponent(first.id)}`, {
        method: 'POST',
        headers: headers(true),
        body: JSON.stringify({ action, reason }),
      });
      if (res) {
        showToast(action === 'deny' ? 'Denied' : action === 'ask' ? 'Opening Antigravity…' : 'Approved');
      } else {
        actionBtns.forEach((b) => {
          b.disabled = false;
        });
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

  // Session tabs (memoized to avoid DOM thrashing on 25s heartbeat)
  const sessions = (next.sessions || []).slice(0, 6);
  const tabsSig = sessions.map((s) => `${s.id}:${s.status}:${s.title}:${active?.id === s.id ? 1 : 0}`).join('|');
  if (tabsSig !== lastTabsSig) {
    lastTabsSig = tabsSig;
    el.tabs.innerHTML = '';
    for (const s of sessions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `session-tab${active && s.id === active.id ? ' active' : ''}`;
      b.innerHTML = `<span class="tab-dot ${window.escapeHtml(s.status)}"></span><span class="tab-label">${window.escapeHtml(s.title || 'Chat')}</span>`;
      b.title = s.title || 'Chat';
      b.addEventListener('click', () => {
        selectedSessionId = s.id;
        setNewChatMode(false);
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
  }

  renderApprovals(next.pendingApprovals || []);

  // Queued follow-up
  if (active?.queuedFollowUp) {
    el.queuedBar.classList.remove('hidden');
    el.queuedText.textContent = `Queued: ${active.queuedFollowUp}`;
  } else {
    el.queuedBar.classList.add('hidden');
  }

  // Response / error / prompt (memoized so scroll position and text selection survive heartbeats)
  let hasContent = (next.pendingApprovals || []).length > 0;
  let respLabel = '';
  let respText = '';
  let showCopy = false;
  if (active?.lastResponse) {
    hasContent = true;
    respLabel = 'Response';
    respText = active.lastResponse;
    showCopy = true;
  } else if (active?.errorText) {
    hasContent = true;
    respLabel = 'Error';
    respText = active.errorText;
  } else if (active?.lastPrompt) {
    hasContent = true;
    respLabel = 'Prompt';
    respText = active.lastPrompt;
  }

  if (respLabel) {
    el.responseCard.classList.remove('hidden');
    el.responseLabel.textContent = respLabel;
    el.btnCopy.classList.toggle('hidden', !showCopy);
    const respSig = `${active?.id}:${respLabel}:${respText}`;
    if (respSig !== lastResponseSig) {
      lastResponseSig = respSig;
      el.responseBody.innerHTML = window.renderMiniMarkdown(respText);
    }
  } else {
    lastResponseSig = '';
    el.responseCard.classList.add('hidden');
  }

  // Tool steps (memoized)
  const tools = active?.recentTools || [];
  if (tools.length > 0) {
    hasContent = true;
    el.activityCard.classList.remove('hidden');
    el.activityCount.textContent = String(tools.length);
    const actSig = tools
      .slice(0, 8)
      .map((t) => `${t.id}:${t.status}:${t.label}`)
      .join('|');
    if (actSig !== lastActivitySig) {
      lastActivitySig = actSig;
      el.activityList.innerHTML = tools
        .slice(0, 8)
        .map(
          (t) =>
            `<div class="activity-item"><span class="lbl">${window.escapeHtml(t.label)}</span><span class="st ${window.escapeHtml(t.status)}">${window.escapeHtml(t.status)}</span></div>`,
        )
        .join('');
    }
  } else {
    lastActivitySig = '';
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
  el.gateSwitch.querySelectorAll('button[data-mode]').forEach((node) => {
    const b = /** @type {HTMLButtonElement} */ (node);
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  el.gateHint.textContent = GATE_HINTS[mode] || GATE_HINTS.auto;

  const sc = next.settings?.shortcut ?? 'Alt+Shift+A';
  el.shortcutPills.querySelectorAll('button[data-shortcut]').forEach((node) => {
    const b = /** @type {HTMLButtonElement} */ (node);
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
el.gateSwitch.querySelectorAll('button[data-mode]').forEach((node) => {
  const b = /** @type {HTMLButtonElement} */ (node);
  b.addEventListener('click', async () => {
    const res = await safeFetchJson(`${apiBase}/api/settings`, {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ gateMode: b.dataset.mode }),
    });
    if (res) showToast(`Gate: ${b.dataset.mode}`);
  });
});

el.shortcutPills.querySelectorAll('button[data-shortcut]').forEach((node) => {
  const b = /** @type {HTMLButtonElement} */ (node);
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
el.btnBarNew.addEventListener('click', () => setNewChatMode(!newChatMode));
el.btnBarBrowse.addEventListener('click', () => setPickerOpen(!pickerOpen));
el.btnPickerClose.addEventListener('click', () => setPickerOpen(false));
el.btnIdleContinue.addEventListener('click', () => window.petApi?.focusAntigravity());
el.btnIdleNew.addEventListener('click', () => setNewChatMode(true));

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
    } else if (data.mode === 'error') {
      showToast(data.error || 'Could not start chat');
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
  if (data.mode === 'queued') {
    showToast('Queued for end of turn');
  } else if (data.mode === 'created_conversation') {
    if (data.conversationId) selectedSessionId = data.conversationId;
    showToast('Started new chat');
  } else if (data.mode === 'open_in_app') {
    await window.petApi?.copyText(text);
    await window.petApi?.focusAntigravity();
    showToast('Copied — paste in Antigravity chat');
  } else if (data.mode === 'error') {
    showToast(data.error || 'Could not start chat');
  } else if (data.mode === 'clipboard') {
    await window.petApi?.copyText(text);
    await window.petApi?.focusAntigravity();
    showToast('Copied & opened Antigravity');
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (pickerOpen) setPickerOpen(false);
    else if (settingsOpen) setSettingsView(false);
    else if (newChatMode && el.followupInput.value.trim()) el.followupInput.value = '';
    else {
      setNewChatMode(false);
      window.petApi?.closePanel();
    }
  }
});

window.addEventListener('beforeunload', () => {
  eventSource?.close();
});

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
    const [petsRes, stateRes] = await Promise.all([
      fetch(`${apiBase}/api/pets`, { headers: headers() }),
      fetch(`${apiBase}/api/state`, { headers: headers() }),
    ]);
    if (petsRes.ok) petsCatalog = (await petsRes.json()).pets || [];
    if (stateRes.ok) applyState(await stateRes.json());
  } catch {
    // ignore
  }
  connectEvents();
}

init();
