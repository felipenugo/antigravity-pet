const shell = /** @type {HTMLElement} */ (document.getElementById('bubble-shell'));
const chatDot = /** @type {HTMLElement} */ (document.getElementById('chat-dot'));
const chatName = /** @type {HTMLElement} */ (document.getElementById('chat-name'));
const btnOpenPanel = /** @type {HTMLButtonElement} */ (document.getElementById('btn-open-panel'));
const btnClose = /** @type {HTMLButtonElement} */ (document.getElementById('btn-close-chat'));
const replyArea = /** @type {HTMLElement} */ (document.getElementById('reply-area'));
const userEcho = /** @type {HTMLElement} */ (document.getElementById('user-echo'));
const typingRow = /** @type {HTMLElement} */ (document.getElementById('typing-row'));
const typingLabel = /** @type {HTMLElement} */ (document.getElementById('typing-label'));
const bubbleApproval = /** @type {HTMLElement} */ (document.getElementById('bubble-approval'));
const replyBody = /** @type {HTMLElement} */ (document.getElementById('reply-body'));
const replyActions = /** @type {HTMLElement} */ (document.getElementById('reply-actions'));
const btnOpenApp = /** @type {HTMLButtonElement} */ (document.getElementById('btn-open-app'));
const btnCopyReply = /** @type {HTMLButtonElement} */ (document.getElementById('btn-copy-reply'));
const chatToast = /** @type {HTMLElement} */ (document.getElementById('chat-toast'));
const chatForm = /** @type {HTMLFormElement} */ (document.getElementById('chat-form'));
const chatInput = /** @type {HTMLInputElement} */ (document.getElementById('chat-input'));

let apiBase = 'http://127.0.0.1:47821';
let token = '';
/** @type {import('../../types.d.ts').PublicState | null} */
let state = null;
/** @type {import('../../types.d.ts').PetCatalogItem[]} */
let petsCatalog = [];
let activeChatId = '';
let lastPromptText = '';
let lastReplySig = '';
let lastApprovalId = '';
let pendingSend = false;
let localError = '';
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
  chatToast.textContent = msg;
  chatToast.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    chatToast.classList.add('hidden');
  }, 2200);
}

function renderBubble(next) {
  if (!next) return;
  state = next;

  const petId = next.settings?.petId || 'astro';
  const meta = petsCatalog.find((p) => p.id === petId);
  const name = meta?.name || 'Antigravity';
  chatName.textContent = name;
  const session = activeChatId ? (next.sessions || []).find((s) => s.id === activeChatId) : null;
  const status = session?.status || 'idle';
  const isBusyChat = session && ['thinking', 'working', 'approval'].includes(session.status);
  chatDot.className = `dot ${status}`;
  if (!activeChatId) {
    chatInput.placeholder = `Ask ${name.split(' ')[0]}…`;
  } else if (isBusyChat) {
    chatInput.placeholder = 'Queue follow-up…';
  } else {
    chatInput.placeholder = 'Ask another question (new chat)…';
  }

  if (!activeChatId && !lastPromptText && !pendingSend && !localError) {
    replyArea.classList.add('hidden');
    return;
  }

  replyArea.classList.remove('hidden');
  if (lastPromptText) {
    userEcho.textContent = lastPromptText;
    userEcho.classList.remove('hidden');
  } else {
    userEcho.classList.add('hidden');
  }

  // Inline approval scoped to this comic chat conversation
  const appr = (next.pendingApprovals || []).find((a) => !activeChatId || a.conversationId === activeChatId);
  if (appr) {
    if (lastApprovalId !== appr.id) {
      lastApprovalId = appr.id;
      bubbleApproval.classList.remove('hidden');
      bubbleApproval.innerHTML = `
        <div><strong>${window.escapeHtml(appr.label || appr.toolName)}</strong></div>
        <div class="appr-row">
          <button type="button" class="appr-allow" data-act="allow">Allow</button>
          <button type="button" class="appr-deny" data-act="deny">Deny</button>
        </div>
      `;
      bubbleApproval.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', async () => {
          bubbleApproval.querySelectorAll('button').forEach((b) => {
            b.disabled = true;
          });
          await fetch(`${apiBase}/api/approvals/${encodeURIComponent(appr.id)}`, {
            method: 'POST',
            headers: headers(true),
            body: JSON.stringify({ action: btn.dataset.act }),
          }).catch(() => {});
        });
      });
    }
  } else {
    lastApprovalId = '';
    bubbleApproval.classList.add('hidden');
    bubbleApproval.innerHTML = '';
  }

  const busy = pendingSend || (session && ['thinking', 'working', 'approval'].includes(session.status));
  const errMsg =
    localError ||
    session?.errorText ||
    (session?.status === 'error' ? 'Something went wrong — open Antigravity to check.' : '');
  if (busy) {
    typingRow.classList.remove('hidden');
    typingLabel.textContent = session?.statusText || 'Thinking…';
    replyBody.classList.add('hidden');
    replyBody.classList.remove('is-error');
    replyActions.classList.add('hidden');
    btnOpenApp.classList.add('hidden');
    btnCopyReply.classList.add('hidden');
    lastReplySig = '';
    replyArea.scrollTop = replyArea.scrollHeight;
  } else if (errMsg) {
    chatDot.className = 'dot error';
    typingRow.classList.add('hidden');
    replyBody.classList.remove('hidden');
    replyBody.classList.add('is-error');
    replyActions.classList.remove('hidden');
    btnOpenApp.classList.remove('hidden');
    btnCopyReply.classList.add('hidden');
    const sig = `err:${errMsg}`;
    if (sig !== lastReplySig) {
      lastReplySig = sig;
      replyBody.innerHTML = window.renderMiniMarkdown(errMsg);
      replyArea.scrollTop = replyArea.scrollHeight;
    }
  } else if (session?.lastResponse) {
    typingRow.classList.add('hidden');
    replyBody.classList.remove('hidden');
    replyBody.classList.remove('is-error');
    replyActions.classList.remove('hidden');
    btnOpenApp.classList.add('hidden');
    btnCopyReply.classList.remove('hidden');
    const sig = `ok:${session.lastResponse}`;
    if (sig !== lastReplySig) {
      lastReplySig = sig;
      replyBody.innerHTML = window.renderMiniMarkdown(session.lastResponse);
      replyArea.scrollTop = 0;
    }
  } else if (activeChatId && session && session.status === 'idle') {
    const idleErr = 'No response received — open Antigravity to check your chat or credits.';
    chatDot.className = 'dot error';
    typingRow.classList.add('hidden');
    replyBody.classList.remove('hidden');
    replyBody.classList.add('is-error');
    replyActions.classList.remove('hidden');
    btnOpenApp.classList.remove('hidden');
    btnCopyReply.classList.add('hidden');
    const sig = `idle:${idleErr}`;
    if (sig !== lastReplySig) {
      lastReplySig = sig;
      replyBody.innerHTML = window.renderMiniMarkdown(idleErr);
      replyArea.scrollTop = replyArea.scrollHeight;
    }
  } else if (activeChatId && !session) {
    typingRow.classList.remove('hidden');
    typingLabel.textContent = 'Starting…';
    replyBody.classList.add('hidden');
    replyBody.classList.remove('is-error');
    replyActions.classList.add('hidden');
  } else {
    typingRow.classList.add('hidden');
    replyBody.classList.add('hidden');
    replyBody.classList.remove('is-error');
    replyActions.classList.add('hidden');
  }
}

btnClose.addEventListener('click', () => window.petApi?.closeQuickChat());
btnOpenPanel.addEventListener('click', () => window.petApi?.openPanel('default'));
btnOpenApp.addEventListener('click', () => window.petApi?.focusAntigravity());

btnCopyReply.addEventListener('click', async () => {
  const session = (state?.sessions || []).find((s) => s.id === activeChatId);
  if (!session?.lastResponse) return;
  await window.petApi?.copyText(session.lastResponse);
  showToast('Copied');
});

chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;
  chatInput.value = '';
  pendingSend = true;
  localError = '';
  lastPromptText = text;
  lastReplySig = '';
  renderBubble(state);

  const sentAt = Date.now();
  const session = activeChatId ? (state?.sessions || []).find((s) => s.id === activeChatId) : null;
  const busy = session && ['thinking', 'working', 'approval'].includes(session.status) && !session.isDemo;

  const waitBriefThinking = async () => {
    const remaining = 380 - (Date.now() - sentAt);
    if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
  };

  try {
    const endpoint = busy ? '/api/followup' : '/api/new-chat';
    const payload = busy ? { text, conversationId: activeChatId } : { text };
    const res = await fetch(`${apiBase}${endpoint}`, {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.ok || data.mode === 'error') {
      await waitBriefThinking();
      pendingSend = false;
      activeChatId = '';
      localError = data?.error || 'Could not send message — check Antigravity.';
      renderBubble(state);
      return;
    }
    if (data.mode === 'created_conversation' && data.conversationId) {
      pendingSend = false;
      localError = '';
      activeChatId = data.conversationId;
      renderBubble(state);
    } else if (data.mode === 'queued') {
      pendingSend = false;
      showToast('Queued for end of turn');
      renderBubble(state);
    } else if (data.mode === 'clipboard') {
      pendingSend = false;
      activeChatId = '';
      localError = '';
      await window.petApi?.copyText(text);
      await window.petApi?.focusAntigravity();
      showToast('Copied — paste in Antigravity');
      renderBubble(state);
    }
  } catch {
    await waitBriefThinking();
    pendingSend = false;
    localError = 'Pet daemon unreachable.';
    renderBubble(state);
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.petApi?.closeQuickChat();
});

window.addEventListener('beforeunload', () => {
  eventSource?.close();
});

window.petApi?.onChatTail?.((side) => {
  shell.classList.toggle('tail-bottom', side !== 'top');
  shell.classList.toggle('tail-top', side === 'top');
});

window.petApi?.onChatOpen?.(() => {
  setTimeout(() => chatInput.focus(), 20);
});

function connectEvents() {
  eventSource?.close();
  eventSource = new EventSource(`${apiBase}/api/events?token=${encodeURIComponent(token)}`);
  eventSource.onmessage = (e) => {
    try {
      renderBubble(JSON.parse(e.data));
    } catch {
      // ignore
    }
  };
  eventSource.onerror = () => {
    eventSource?.close();
    setTimeout(connectEvents, 1800);
  };
}

async function init() {
  const boot = await window.petApi?.getBootstrap();
  if (boot?.port) apiBase = `http://127.0.0.1:${boot.port}`;
  if (boot?.token) token = boot.token;
  try {
    const [petsRes, stateRes] = await Promise.all([
      fetch(`${apiBase}/api/pets`, { headers: headers() }),
      fetch(`${apiBase}/api/state`, { headers: headers() }),
    ]);
    if (petsRes.ok) petsCatalog = (await petsRes.json()).pets || [];
    if (stateRes.ok) renderBubble(await stateRes.json());
  } catch {
    // ignore
  }
  connectEvents();
  chatInput.focus();
}

init();
