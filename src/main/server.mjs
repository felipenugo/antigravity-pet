import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createConversation, getConversation, listConversations } from './antigravity-api.mjs';
import { extractToken, isAllowedHost, loadOrCreateToken, tokensEqual } from './auth.mjs';
import { createDemoController } from './demo.mjs';
import { getConfigPath, getTokenPath, readJsonSafe, writeJsonAtomic } from './paths.mjs';
import { DEFAULT_SETTINGS, normalizeSettings, VALID_GATE_MODES } from './settings.mjs';
import { READ_ONLY_TOOLS, sanitizeArgs, summarizeTool } from './tools.mjs';
import { cleanUserPrompt, parseTranscript } from './transcript.mjs';
import { focusAntigravityWindow } from './window-focus.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_VERSION = readJsonSafe(path.resolve(__dirname, '../../package.json'), {})?.version || '2.10.0';

export const DEFAULT_PORT = 47821;
export const DEFAULT_APPROVAL_TIMEOUT_MS = 285_000;
export const MAX_RECENT_TOOLS = 30;
export const MAX_SESSIONS = 12;
export const MAX_RESPONSE_CHARS = 20_000;
export const SLEEP_AFTER_MS = 10 * 60 * 1000;
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const STALE_CHECK_MS = 45_000;
export const STALE_ACTIVE_MS = 5 * 60 * 1000;
export const QUICK_CHAT_CHECK_MS = 8_000;

const QUOTA_ERROR_RE =
  /(MAX_TOKEN_BUDGET_EXCEEDED|RESOURCE_EXHAUSTED|QUOTA|CREDIT|RATE_LIMIT|INSUFFICIENT|BILLING|EXHAUSTED|429)/i;
const GENERIC_ERROR_RE = /^(ERROR|FAILED|UNKNOWN|MAX_TOKEN_BUDGET_EXCEEDED|QUOTA_EXCEEDED|RESOURCE_EXHAUSTED)$/i;
const NO_RESPONSE_ERROR = 'Antigravity did not respond — you may be out of credits/tokens. Open Antigravity to check.';

function isQuotaError(text = '', reason = '') {
  return QUOTA_ERROR_RE.test(`${reason} ${text}`);
}

function formatErrorText(rawError = '', reason = '') {
  const cleaned = oneLine(rawError, 240);
  if (isQuotaError(cleaned, reason)) {
    const base = 'Out of credits or token limit reached — check your quota or switch model in Antigravity.';
    if (cleaned && cleaned.length <= 160 && !GENERIC_ERROR_RE.test(cleaned)) {
      return `${base} (${cleaned})`;
    }
    return base;
  }
  if (cleaned && !GENERIC_ERROR_RE.test(cleaned)) return cleaned;
  return 'Antigravity could not complete this request — check your credits or open Antigravity for details.';
}

export { DEFAULT_SETTINGS, READ_ONLY_TOOLS, summarizeTool, VALID_GATE_MODES };

/** Higher wins when several conversations run at once. */
const STATUS_PRIORITY = {
  approval: 7,
  working: 6,
  thinking: 5,
  error: 4,
  done: 3,
  idle: 2,
  sleeping: 1,
};

const LOOPBACK_ADDR_RE = /^(127\.0\.0\.1|localhost|\[::1\]):\d{2,5}$/i;
const VALID_APPROVAL_ACTIONS = new Set(['allow', 'allow_session', 'deny', 'ask']);

function truncate(str, max) {
  if (typeof str !== 'string') return '';
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
}

function oneLine(str, max = 80) {
  return truncate(
    String(str || '')
      .replace(/\s+/g, ' ')
      .trim(),
    max,
  );
}

function readJsonBody(req, maxBytes = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('payload_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, body) {
  if (res.writableEnded || res.destroyed) return;
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
    'Referrer-Policy': 'no-referrer',
  });
  res.end(JSON.stringify(body));
}

/**
 * @param {string} id
 * @returns {import('../types.d.ts').PetSession}
 */
function createSession(id) {
  const now = Date.now();
  return {
    id,
    title: '',
    titleSource: 'none', // none | prompt | antigravity
    status: 'idle',
    statusText: 'Ready',
    currentTool: null,
    recentTools: [],
    lastPrompt: '',
    lastResponse: '',
    model: '',
    tokens: { input: 0, output: 0, cacheRead: 0, total: 0 },
    stepCount: 0,
    errorText: '',
    queuedFollowUp: '',
    allowedTools: new Set(),
    acknowledged: true,
    isDemo: false,
    createdViaPet: false,
    startedAt: now,
    turnStartedAt: 0,
    updatedAt: now,
  };
}

/**
 * Local bridge server + state engine. Bound to 127.0.0.1 only and protected by a
 * per-user token so that browsers cannot drive approvals or inject prompts.
 */
export function createPetServer(options = {}) {
  const port = options.port ?? Number(process.env.ANTIGRAVITY_PET_PORT || DEFAULT_PORT);
  const host = '127.0.0.1';
  const version = options.version || PKG_VERSION;
  const configPath = options.configPath || getConfigPath();
  const tokenPath = options.tokenPath || getTokenPath();
  const token = options.token || loadOrCreateToken(tokenPath);
  const approvalTimeoutMs = options.approvalTimeoutMs ?? DEFAULT_APPROVAL_TIMEOUT_MS;
  const staleCheckMs = options.staleCheckMs ?? STALE_CHECK_MS;
  const staleActiveMs = options.staleActiveMs ?? STALE_ACTIVE_MS;
  const quickChatCheckMs = options.quickChatCheckMs ?? QUICK_CHAT_CHECK_MS;
  const focusFn = options.focusWindow || focusAntigravityWindow;
  const onSettingsChange = options.onSettingsChange || (() => {});
  const onCommand = options.onCommand || (async () => ({ ok: false, error: 'unsupported' }));
  const onNotify = options.onNotify || (() => {});
  const getPets = options.getPets || (() => []);
  const getPetSprite = options.getPetSprite || (() => null);
  const fetchImpl = options.fetch || globalThis.fetch;

  let settings = normalizeSettings(readJsonSafe(configPath, {}) || {});
  let boundPort = port;

  /** @type {Map<string, ReturnType<typeof createSession>>} */
  const sessions = new Map();
  /** @type {Map<string, any>} */
  const pendingApprovals = new Map();
  /** @type {Set<http.ServerResponse>} */
  const sseClients = new Set();
  /** @type {Set<ReturnType<typeof setTimeout>>} */
  const quickChatTimers = new Set();

  // Credentials for ConversationService, kept in memory only (never persisted).
  const ls = { address: '', csrfToken: '', projectId: '' };

  function updateLsEnv(lsEnv) {
    if (!lsEnv || typeof lsEnv !== 'object') return false;
    let changed = false;
    if (typeof lsEnv.address === 'string' && LOOPBACK_ADDR_RE.test(lsEnv.address)) {
      ls.address = lsEnv.address;
      changed = true;
    }
    if (typeof lsEnv.csrfToken === 'string' && lsEnv.csrfToken.length > 0 && lsEnv.csrfToken.length < 512) {
      ls.csrfToken = lsEnv.csrfToken;
      changed = true;
    }
    if (typeof lsEnv.projectId === 'string' && lsEnv.projectId.length < 256) {
      ls.projectId = lsEnv.projectId;
      changed = true;
    }
    return changed;
  }

  if (options.initialLsEnv) updateLsEnv(options.initialLsEnv);

  let soundSeq = 0;
  /** @type {import('../types.d.ts').SoundCue | null} */
  let soundCue = null;
  let lastActivityAt = Date.now();
  let broadcastQueued = false;

  function cue(type) {
    soundSeq += 1;
    soundCue = { type, seq: soundSeq };
  }

  function getSession(id) {
    const key = String(id || 'default');
    let session = sessions.get(key);
    if (!session) {
      session = createSession(key);
      sessions.set(key, session);
      pruneSessions();
    }
    return session;
  }

  function pruneSessions() {
    const now = Date.now();
    const hasPending = (id) => [...pendingApprovals.values()].some((a) => a.conversationId === id);
    for (const [id, s] of sessions) {
      if (now - s.updatedAt > SESSION_TTL_MS && !hasPending(id)) sessions.delete(id);
    }
    if (sessions.size > MAX_SESSIONS) {
      const ordered = [...sessions.values()].sort((a, b) => a.updatedAt - b.updatedAt);
      for (const s of ordered) {
        if (sessions.size <= MAX_SESSIONS) break;
        if (!hasPending(s.id)) sessions.delete(s.id);
      }
    }
  }

  let reconcilingStale = false;

  async function reconcileStaleSessions() {
    if (reconcilingStale) return false;
    reconcilingStale = true;
    let changed = false;
    const hasPending = (id) => [...pendingApprovals.values()].some((a) => a.conversationId === id);
    try {
      const minAge = Math.min(staleCheckMs, staleActiveMs);
      for (const s of [...sessions.values()]) {
        if (s.isDemo || !['thinking', 'working'].includes(s.status) || hasPending(s.id)) continue;
        const snapUpdatedAt = s.updatedAt;
        const age = Date.now() - snapUpdatedAt;
        if (age < minAge) continue;

        if (ls.address && ls.csrfToken && age >= staleCheckMs) {
          const conv = await getConversation(ls, { conversationId: s.id, fetchImpl });
          if (s.updatedAt !== snapUpdatedAt || !['thinking', 'working'].includes(s.status) || hasPending(s.id)) {
            continue;
          }
          if (conv?.runState === 'RUN_STATE_RUNNING') continue;
          if (conv?.runState) {
            if (s.createdViaPet && !s.lastResponse && !s.errorText) {
              s.status = 'error';
              s.statusText = 'Could not start chat';
              s.errorText = NO_RESPONSE_ERROR;
              s.createdViaPet = false;
              cue('error');
            } else {
              s.status = 'idle';
              s.statusText = 'Ready';
              s.acknowledged = true;
            }
            s.currentTool = null;
            changed = true;
            continue;
          }
        }

        if (age >= staleActiveMs) {
          if (s.createdViaPet && !s.lastResponse && !s.errorText) {
            s.status = 'error';
            s.statusText = 'Could not start chat';
            s.errorText = NO_RESPONSE_ERROR;
            s.createdViaPet = false;
            cue('error');
          } else {
            s.status = 'idle';
            s.statusText = 'Ready';
            s.acknowledged = true;
          }
          s.currentTool = null;
          changed = true;
        }
      }
      if (changed) broadcast();
      return changed;
    } finally {
      reconcilingStale = false;
    }
  }

  function touch(session) {
    session.updatedAt = Date.now();
    lastActivityAt = session.updatedAt;
  }

  function publicSession(s) {
    return {
      id: s.id,
      title: s.title || (s.isDemo ? 'Demo' : 'Antigravity'),
      status: s.status,
      statusText: s.statusText,
      currentTool: s.currentTool,
      recentTools: s.recentTools,
      lastPrompt: s.lastPrompt,
      lastResponse: s.lastResponse,
      model: s.model,
      tokens: s.tokens,
      stepCount: s.stepCount,
      errorText: s.errorText,
      queuedFollowUp: s.queuedFollowUp,
      acknowledged: s.acknowledged,
      isDemo: s.isDemo,
      createdViaPet: Boolean(s.createdViaPet),
      startedAt: s.startedAt,
      turnStartedAt: s.turnStartedAt,
      updatedAt: s.updatedAt,
      allowedTools: [...s.allowedTools],
    };
  }

  function computeAggregate(list) {
    const now = Date.now();
    if (pendingApprovals.size > 0) {
      const first = pendingApprovals.values().next().value;
      return { status: 'approval', statusText: first.label, sessionId: first.conversationId };
    }
    /** @type {import('../types.d.ts').PetSession | null} */
    let best = null;
    for (const s of list) {
      const p = STATUS_PRIORITY[s.status] || 0;
      if (!best || p > (STATUS_PRIORITY[best.status] || 0)) best = s;
    }
    if (!best) {
      return {
        status: now - lastActivityAt > SLEEP_AFTER_MS ? 'sleeping' : 'idle',
        statusText: 'Ready',
        sessionId: '',
      };
    }
    const active = list.filter((s) => s.status === 'thinking' || s.status === 'working').length;
    let status = best.status;
    if ((status === 'idle' || status === 'done') && now - lastActivityAt > SLEEP_AFTER_MS) status = 'sleeping';
    return { status, statusText: best.statusText, sessionId: best.id, activeCount: active };
  }

  function getPublicState() {
    const list = [...sessions.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    const aggregate = computeAggregate(list);
    return {
      version,
      aggregate,
      sessions: list.map(publicSession),
      pendingApprovals: [...pendingApprovals.values()].map((a) => ({
        id: a.id,
        conversationId: a.conversationId,
        sessionTitle: sessions.get(a.conversationId)?.title || '',
        toolName: a.toolName,
        args: a.args,
        label: a.label,
        detail: a.detail,
        icon: a.icon,
        createdAt: a.createdAt,
        expiresAt: a.createdAt + approvalTimeoutMs,
        isDemo: Boolean(a.isDemo),
      })),
      settings: { ...settings },
      soundCue,
      hasConversationApi: Boolean(ls.address && ls.csrfToken),
      serverTime: Date.now(),
    };
  }

  function broadcast() {
    // Coalesce bursts of hook events into one SSE frame per tick.
    if (broadcastQueued) return;
    broadcastQueued = true;
    setImmediate(() => {
      broadcastQueued = false;
      const frame = `data: ${JSON.stringify(getPublicState())}\n\n`;
      for (const res of sseClients) {
        if (res.writableEnded || res.destroyed) {
          sseClients.delete(res);
          continue;
        }
        try {
          res.write(frame);
        } catch {
          sseClients.delete(res);
        }
      }
    });
  }

  function updateSettings(patch = {}) {
    const merged = normalizeSettings({ ...settings, ...patch });
    // normalizeSettings maps legacy keys; ignore unknown keys entirely.
    settings = merged;
    writeJsonAtomic(configPath, settings);
    onSettingsChange({ ...settings });
    broadcast();
    return { ...settings };
  }

  const TRANSCRIPT_EVENTS = new Set(['SessionStart', 'PreInvocation', 'Stop']);

  function applyTranscript(session, payload, transcript, eventName) {
    // The hook bridge parses the transcript itself; only fall back to parsing here for
    // older bridges, and never on per-tool events (that would re-read the file constantly).
    const tx =
      transcript && typeof transcript === 'object'
        ? transcript
        : transcript === undefined && TRANSCRIPT_EVENTS.has(eventName) && payload?.transcriptPath
          ? parseTranscript(payload.transcriptPath)
          : null;

    const prompt =
      typeof payload?.lastUserInput === 'string' && payload.lastUserInput
        ? cleanUserPrompt(payload.lastUserInput)
        : tx?.lastPrompt || '';
    if (prompt) {
      session.lastPrompt = truncate(prompt, 4000);
      if (session.titleSource === 'none') {
        session.title = oneLine(prompt, 64);
        session.titleSource = 'prompt';
      }
    }
    if (tx?.lastResponse) session.lastResponse = truncate(tx.lastResponse, MAX_RESPONSE_CHARS);
    if (tx?.model) session.model = tx.model;
    else if (payload?.modelName && payload.modelName !== 'auto') session.model = String(payload.modelName);
    if (tx?.tokens?.total > 0) session.tokens = tx.tokens;
    if (tx?.stepCount > 0) session.stepCount = tx.stepCount;
  }

  async function refreshTitleFromAntigravity(session) {
    if (session.isDemo) return;
    const conv = await getConversation(ls, { conversationId: session.id, fetchImpl });
    if (conv?.title) {
      session.title = oneLine(conv.title, 64);
      session.titleSource = 'antigravity';
      broadcast();
    }
  }

  function pushTool(session, entry) {
    session.recentTools.unshift(entry);
    if (session.recentTools.length > MAX_RECENT_TOOLS) session.recentTools.length = MAX_RECENT_TOOLS;
  }

  function shouldGate(session, toolName) {
    if (settings.gateMode === 'auto') return false;
    if (session.allowedTools.has(toolName)) return false;
    if (settings.gateMode === 'all') return true;
    return !READ_ONLY_TOOLS.has(toolName);
  }

  function resolveApproval(id, action, reason = '') {
    if (!VALID_APPROVAL_ACTIONS.has(action)) {
      return { ok: false, error: 'invalid_action', status: 400 };
    }
    const item = pendingApprovals.get(id);
    if (!item) return { ok: false, error: 'approval_not_found', status: 404 };
    clearTimeout(item.timer);
    pendingApprovals.delete(id);

    const session = getSession(item.conversationId);
    let decision;
    switch (action) {
      case 'allow_session':
        session.allowedTools.add(item.toolName);
        decision = { decision: 'allow' };
        break;
      case 'deny':
        decision = {
          decision: 'deny',
          reason: String(reason || '').trim() || `Denied by the user from Antigravity Pet (${item.toolName}).`,
        };
        break;
      case 'ask':
        decision = { decision: 'ask', reason: 'The user chose to review this in Antigravity.' };
        break;
      default:
        decision = { decision: 'allow' };
    }

    item.resolve(decision);
    if (![...pendingApprovals.values()].some((a) => a.conversationId === session.id)) {
      session.status = decision.decision === 'deny' ? 'thinking' : 'working';
      session.statusText = decision.decision === 'deny' ? `Denied ${item.label}` : item.label;
    }
    touch(session);
    broadcast();
    if (action === 'ask') Promise.resolve(focusFn()).catch(() => {});
    return { ok: true, id, action, toolName: item.toolName };
  }

  function handlePreToolUse(session, payload, res) {
    const toolCall = payload?.toolCall || {};
    const toolName = String(toolCall.name || 'tool');
    const rawArgs = toolCall.args && typeof toolCall.args === 'object' ? toolCall.args : {};
    const summary = summarizeTool(toolName, rawArgs);
    const toolId = String(toolCall.id || crypto.randomUUID());
    const gated = shouldGate(session, toolName);

    session.currentTool = { name: toolName, ...summary };
    pushTool(session, {
      id: toolId,
      name: toolName,
      label: summary.label,
      detail: summary.detail,
      icon: summary.icon,
      status: gated ? 'pending' : 'running',
      at: Date.now(),
    });

    if (!gated) {
      session.status = 'working';
      session.statusText = summary.label;
      touch(session);
      broadcast();
      sendJson(res, 200, { decision: 'allow' });
      return;
    }

    const approvalId = crypto.randomUUID();
    session.status = 'approval';
    session.statusText = `Needs approval · ${summary.label}`;
    session.acknowledged = false;
    touch(session);
    cue('approval');

    const markTool = (status) => {
      const t = session.recentTools.find((x) => x.id === toolId);
      if (t) t.status = status;
    };

    const timer = setTimeout(() => resolveApproval(approvalId, 'ask'), approvalTimeoutMs);
    timer.unref?.();

    pendingApprovals.set(approvalId, {
      id: approvalId,
      conversationId: session.id,
      toolName,
      args: sanitizeArgs(rawArgs),
      ...summary,
      createdAt: Date.now(),
      isDemo: false,
      timer,
      resolve: (decision) => {
        markTool(decision.decision === 'deny' ? 'denied' : decision.decision === 'ask' ? 'app' : 'running');
        sendJson(res, 200, decision);
      },
    });

    // If Antigravity cancels the turn it kills the hook process; drop the stale card.
    res.on('close', () => {
      if (res.writableEnded) return;
      const pending = pendingApprovals.get(approvalId);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingApprovals.delete(approvalId);
      markTool('cancelled');
      if (session.status === 'approval') {
        session.status = 'thinking';
        session.statusText = 'Waiting…';
      }
      broadcast();
    });

    onNotify({ type: 'approval', sessionId: session.id, title: session.title, text: summary.label });
    broadcast();
  }

  function handleHook(body, res) {
    const eventName = String(body?.eventName || body?.payload?.hookEventName || '');
    const payload = body?.payload && typeof body.payload === 'object' ? body.payload : {};

    updateLsEnv(body?.lsEnv);

    const session = getSession(payload.conversationId);
    if (session.isDemo) session.isDemo = false;
    applyTranscript(session, payload, body?.transcript, eventName);

    switch (eventName) {
      case 'SessionStart': {
        session.status = 'idle';
        session.statusText = 'Session started';
        session.errorText = '';
        session.currentTool = null;
        touch(session);
        broadcast();
        return sendJson(res, 200, {});
      }
      case 'PreInvocation': {
        if (Number(payload.invocationNum) === 0) {
          session.turnStartedAt = Date.now();
          session.recentTools = [];
          session.lastResponse = '';
          session.acknowledged = false;
        }
        session.status = 'thinking';
        session.statusText = 'Thinking…';
        session.errorText = '';
        touch(session);
        broadcast();
        return sendJson(res, 200, {});
      }
      case 'PreToolUse':
        return handlePreToolUse(session, payload, res);
      case 'PostToolUse': {
        const id = String(payload?.toolCall?.id || '');
        const t = id && session.recentTools.find((x) => x.id === id);
        if (t) {
          t.status = payload.error ? 'error' : 'done';
          if (payload.error) t.error = oneLine(payload.error, 200);
        }
        session.status = 'thinking';
        session.statusText = payload.error ? `Retrying after ${payload?.toolCall?.name || 'tool'} error` : 'Thinking…';
        touch(session);
        broadcast();
        return sendJson(res, 200, {});
      }
      case 'PostInvocation': {
        touch(session);
        broadcast();
        return sendJson(res, 200, {});
      }
      case 'Stop': {
        const reason = String(payload?.terminationReason || '');
        const canceled = reason === 'USER_CANCELED';
        const failed =
          reason === 'ERROR' ||
          reason === 'MAX_TOKEN_BUDGET_EXCEEDED' ||
          reason === 'QUOTA_EXCEEDED' ||
          reason === 'RESOURCE_EXHAUSTED' ||
          reason === 'CREDITS_EXHAUSTED' ||
          reason === 'RATE_LIMITED' ||
          reason === 'FAILED' ||
          Boolean(payload?.error);

        if (!payload?.continuationActive && session.queuedFollowUp && !failed && !canceled) {
          const next = session.queuedFollowUp;
          session.queuedFollowUp = '';
          session.lastPrompt = next;
          session.status = 'thinking';
          session.statusText = 'Sending your follow-up…';
          touch(session);
          broadcast();
          return sendJson(res, 200, {
            decision: 'continue',
            reason: `The user sent this follow-up from Antigravity Pet. Treat it as their next message: ${next}`,
          });
        }

        session.currentTool = null;
        session.acknowledged = false;
        if (failed) {
          const rawErr = String(payload?.error || '');
          session.status = 'error';
          session.statusText = isQuotaError(rawErr, reason) ? 'Out of credits / quota' : 'Something went wrong';
          session.errorText = formatErrorText(rawErr, reason);
          session.createdViaPet = false;
          cue('error');
          onNotify({ type: 'error', sessionId: session.id, title: session.title, text: session.errorText });
        } else if (canceled) {
          session.status = 'idle';
          session.statusText = 'Stopped';
          session.acknowledged = true;
          session.createdViaPet = false;
        } else {
          session.status = 'done';
          session.statusText = 'Done';
          session.errorText = '';
          session.createdViaPet = false;
          cue('done');
          onNotify({
            type: 'done',
            sessionId: session.id,
            title: session.title,
            text: oneLine(session.lastResponse, 140),
          });
        }
        touch(session);
        broadcast();
        refreshTitleFromAntigravity(session);
        return sendJson(res, 200, {});
      }
      default:
        touch(session);
        broadcast();
        return sendJson(res, 200, {});
    }
  }

  function scheduleQuickChatCheck(sessionId) {
    const timer = setTimeout(async () => {
      quickChatTimers.delete(timer);
      const s = sessions.get(sessionId);
      if (!s || !s.createdViaPet || s.status !== 'thinking' || s.lastResponse || s.errorText) return;
      if (!ls.address || !ls.csrfToken) return;
      const conv = await getConversation(ls, { conversationId: sessionId, fetchImpl });
      if (!conv?.runState || conv.runState === 'RUN_STATE_RUNNING') return;
      if (s.status !== 'thinking' || s.lastResponse || s.errorText || !s.createdViaPet) return;
      s.status = 'error';
      s.statusText = 'Could not start chat';
      s.errorText = NO_RESPONSE_ERROR;
      s.currentTool = null;
      s.createdViaPet = false;
      cue('error');
      broadcast();
    }, quickChatCheckMs);
    timer.unref?.();
    quickChatTimers.add(timer);
  }

  async function createNewConversation(text) {
    const result = await createConversation(ls, {
      text,
      title: oneLine(text, 48),
      fetchImpl,
    });
    if (result.ok) {
      const s = getSession(result.id);
      s.title = oneLine(text, 64);
      s.titleSource = 'prompt';
      s.lastPrompt = text;
      s.lastResponse = '';
      s.errorText = '';
      s.createdViaPet = true;
      s.status = 'thinking';
      s.statusText = 'Starting…';
      touch(s);
      broadcast();
      scheduleQuickChatCheck(result.id);
      return { ok: true, mode: 'created_conversation', conversationId: result.id };
    }
    if (result.reason === 'quota_exceeded' || result.reason === 'api_error') {
      const error = formatErrorText(
        result.message || '',
        result.reason === 'quota_exceeded' ? 'QUOTA_EXCEEDED' : result.code || '',
      );
      cue('error');
      broadcast();
      return { ok: true, mode: 'error', code: result.reason, error };
    }
    return { ok: true, mode: 'clipboard', text };
  }

  async function handleFollowUp(body) {
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 8000) : '';
    if (!text) return { ok: false, error: 'empty_prompt' };
    const explicitId = typeof body?.conversationId === 'string' && body.conversationId ? body.conversationId : '';
    const target =
      (explicitId && sessions.get(explicitId)) || [...sessions.values()].sort((a, b) => b.updatedAt - a.updatedAt)[0];

    const busy = target && ['thinking', 'working', 'approval'].includes(target.status) && !target.isDemo;
    if (busy) {
      target.queuedFollowUp = text;
      touch(target);
      broadcast();
      return { ok: true, mode: 'queued', conversationId: target.id };
    }

    // Never silently redirect a message meant for an existing idle conversation into a new chat.
    if (explicitId && sessions.has(explicitId) && !target?.isDemo) {
      return { ok: true, mode: 'open_in_app', conversationId: explicitId, text };
    }

    return createNewConversation(text);
  }

  async function handleNewChat(body) {
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 8000) : '';
    if (!text) return { ok: false, error: 'empty_prompt' };
    return createNewConversation(text);
  }

  const { startDemo, clearDemo } = createDemoController({
    getSession,
    createSession,
    pendingApprovals,
    summarizeTool,
    pushTool,
    touch,
    cue,
    onNotify,
    broadcast,
  });

  function authorized(req, url, opts) {
    return tokensEqual(extractToken(req, url, opts), token);
  }

  const routes = async (req, res, url) => {
    const { pathname } = url;
    const method = req.method;

    if (method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, version, app: 'antigravity-pet' });
    }

    if (method === 'GET' && pathname === '/api/events') {
      if (!authorized(req, url, { allowQuery: true })) return sendJson(res, 401, { ok: false, error: 'unauthorized' });
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(`retry: 1500\ndata: ${JSON.stringify(getPublicState())}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return undefined;
    }

    if (method === 'GET' && pathname.startsWith('/api/pets/') && pathname.endsWith('/sprite')) {
      if (!authorized(req, url, { allowQuery: true })) return sendJson(res, 401, { ok: false, error: 'unauthorized' });
      const rawId = pathname.slice('/api/pets/'.length, -'/sprite'.length);
      const petId = decodeURIComponent(rawId);
      const sprite = await getPetSprite(petId);
      if (!sprite || !sprite.filePath || !fs.existsSync(sprite.filePath)) {
        return sendJson(res, 404, { ok: false, error: 'sprite_not_found' });
      }
      res.writeHead(200, {
        'Content-Type': sprite.contentType || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      fs.createReadStream(sprite.filePath).pipe(res);
      return undefined;
    }

    if (!authorized(req, url)) return sendJson(res, 401, { ok: false, error: 'unauthorized' });

    if (method === 'GET' && pathname === '/api/state') return sendJson(res, 200, getPublicState());

    if (method === 'GET' && pathname === '/api/pets') {
      const pets = await getPets();
      return sendJson(res, 200, { pets });
    }

    if (method === 'POST' && pathname === '/api/hook') {
      const body = await readJsonBody(req);
      return handleHook(body, res);
    }

    if (method === 'POST' && pathname.startsWith('/api/approvals/')) {
      const id = decodeURIComponent(pathname.slice('/api/approvals/'.length));
      const body = await readJsonBody(req);
      const result = resolveApproval(id, String(body?.action || ''), String(body?.reason || ''));
      return sendJson(res, result.ok ? 200 : result.status || 404, result);
    }

    if (method === 'POST' && pathname === '/api/settings') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, { ok: true, settings: updateSettings(body) });
    }

    if (method === 'POST' && pathname === '/api/ls-env') {
      const body = await readJsonBody(req);
      updateLsEnv(body);
      broadcast();
      return sendJson(res, 200, { ok: true, hasConversationApi: Boolean(ls.address && ls.csrfToken) });
    }

    if (method === 'POST' && pathname === '/api/followup') {
      const body = await readJsonBody(req);
      const result = await handleFollowUp(body);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (method === 'POST' && pathname === '/api/new-chat') {
      const body = await readJsonBody(req);
      const result = await handleNewChat(body);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (method === 'DELETE' && pathname === '/api/followup') {
      const id = url.searchParams.get('conversationId');
      for (const s of sessions.values()) if (!id || s.id === id) s.queuedFollowUp = '';
      broadcast();
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/conversations') {
      const conversations = await listConversations(ls, { pageSize: 18, fetchImpl });
      return sendJson(res, 200, {
        ok: true,
        available: Boolean(ls.address && ls.csrfToken),
        conversations,
      });
    }

    if (method === 'POST' && pathname === '/api/sessions/select') {
      const body = await readJsonBody(req);
      const id = typeof body?.id === 'string' ? body.id.trim() : '';
      if (!id || id.length > 128) return sendJson(res, 400, { ok: false, error: 'invalid_session_id' });
      const s = getSession(id);
      if (s.titleSource === 'none' && typeof body?.title === 'string' && body.title.trim()) {
        s.title = oneLine(body.title, 64);
        s.titleSource = 'antigravity';
      }
      if (body?.runState === 'RUN_STATE_RUNNING' && s.status === 'idle') {
        s.status = 'working';
        s.statusText = 'Running…';
      }
      touch(s);
      broadcast();
      return sendJson(res, 200, { ok: true, session: publicSession(s) });
    }

    const sessionMatch = pathname.match(/^\/api\/sessions\/([^/]+)(\/ack)?$/);
    if (sessionMatch) {
      const id = decodeURIComponent(sessionMatch[1]);
      if (method === 'POST' && sessionMatch[2]) {
        if (!ackSession(id)) return sendJson(res, 404, { ok: false, error: 'session_not_found' });
        return sendJson(res, 200, { ok: true });
      }
      const s = sessions.get(id);
      if (!s) return sendJson(res, 404, { ok: false, error: 'session_not_found' });
      if (method === 'DELETE' && !sessionMatch[2]) {
        if ([...pendingApprovals.values()].some((a) => a.conversationId === id)) {
          return sendJson(res, 409, { ok: false, error: 'approval_pending' });
        }
        sessions.delete(id);
        broadcast();
        return sendJson(res, 200, { ok: true });
      }
    }

    if (method === 'POST' && pathname === '/api/ack-all') {
      for (const s of sessions.values()) s.acknowledged = true;
      broadcast();
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/focus') return sendJson(res, 200, await focusFn());

    if (method === 'POST' && pathname === '/api/demo') {
      startDemo();
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'POST' && pathname === '/api/window') {
      const body = await readJsonBody(req);
      const action = ['show', 'hide', 'toggle'].includes(body?.action) ? body.action : 'toggle';
      return sendJson(res, 200, await onCommand({ type: 'window', action }));
    }

    if (method === 'POST' && pathname === '/api/quit') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await onCommand({ type: 'quit', restart: Boolean(body?.restart) }));
    }

    if (method === 'POST' && pathname === '/api/snapshot') {
      const body = await readJsonBody(req);
      const cmd = { type: 'snapshot', path: body?.path };
      if (body?.hover) cmd.hover = true;
      if (body?.previewHoverAnim) cmd.previewHoverAnim = true;
      if (body?.previewDrag) cmd.previewDrag = true;
      if (body?.chatBubble) cmd.chatBubble = true;
      if (typeof body?.panelMode === 'string' && body.panelMode) cmd.panelMode = body.panelMode;
      if (typeof body?.previewStatus === 'string' && body.previewStatus) cmd.previewStatus = body.previewStatus;
      return sendJson(res, 200, await onCommand(cmd));
    }

    return sendJson(res, 404, { ok: false, error: 'not_found' });
  };

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url || '/', `http://${host}`);
    } catch {
      return sendJson(res, 400, { ok: false, error: 'bad_url' });
    }
    if (!isAllowedHost(req.headers.host, boundPort)) {
      return sendJson(res, 403, { ok: false, error: 'forbidden_host' });
    }
    if (req.method === 'OPTIONS') {
      // No CORS: browsers must never be able to talk to this API.
      res.writeHead(403);
      return res.end();
    }
    try {
      await routes(req, res, url);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: String(err instanceof Error ? err.message : err) });
    }
  });

  const heartbeat = setInterval(() => {
    void reconcileStaleSessions().catch(() => {});
    pruneSessions();
    broadcast(); // lets the UI age out "done" bubbles and enter sleep mode
    for (const res of sseClients) {
      try {
        res.write(': keepalive\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25_000);
  heartbeat.unref?.();

  async function start() {
    await new Promise(
      /** @param {(v?: void) => void} resolve */
      (resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolve();
        });
      },
    );
    const addr = server.address();
    boundPort = typeof addr === 'object' && addr ? addr.port : port;
    return boundPort;
  }

  async function stop() {
    clearInterval(heartbeat);
    clearDemo();
    for (const timer of quickChatTimers) clearTimeout(timer);
    quickChatTimers.clear();
    for (const item of pendingApprovals.values()) {
      clearTimeout(item.timer);
      try {
        item.resolve({ decision: 'ask', reason: 'Antigravity Pet is shutting down.' });
      } catch {
        // ignore
      }
    }
    pendingApprovals.clear();
    for (const res of sseClients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    server.closeAllConnections?.();
    await new Promise(
      /** @param {(v?: void) => void} resolve */
      (resolve) => server.close(() => resolve()),
    );
  }

  function ackAll() {
    let changed = false;
    for (const s of sessions.values()) {
      if (!s.acknowledged) {
        s.acknowledged = true;
        changed = true;
      }
    }
    if (changed) broadcast();
  }

  function ackSession(id) {
    const s = sessions.get(String(id || ''));
    if (!s) return false;
    if (!s.acknowledged) {
      s.acknowledged = true;
      broadcast();
    }
    return true;
  }

  return {
    server,
    token,
    start,
    stop,
    getPublicState,
    getSettings: () => ({ ...settings }),
    updateSettings,
    startDemo,
    resolveApproval,
    ackAll,
    ackSession,
    reconcileStaleSessions,
    getPort: () => boundPort,
  };
}
