import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { cleanUserPrompt, parseTranscript } from './transcript.mjs';
import { focusAntigravityWindow } from './window-focus.mjs';

export const DEFAULT_PORT = 47821;
export const DEFAULT_APPROVAL_TIMEOUT_MS = 285_000;
export const MAX_RECENT_TOOLS = 24;

export const VALID_GATE_MODES = new Set(['auto', 'smart', 'all']);
export const VALID_SKINS = new Set(['astroneko', 'lumi', 'ghosty']);

export const READ_ONLY_TOOLS = new Set([
  'read_file',
  'grep_search',
  'find_by_name',
  'list_dir',
  'view_file',
  'view_file_outline',
  'view_code_item',
  'update_focus',
  'update_steps',
  'list_resources',
  'read_resource',
  'search_web',
  'list_plugin_accounts',
  'search_marketplace',
  'manage_task',
  'manage_subagents',
]);

export function getDefaultConfigPath() {
  return path.join(os.homedir(), '.antigravity-pet', 'config.json');
}

function loadConfig(configPath) {
  const defaults = {
    gateMode: 'auto',
    skin: 'astroneko',
    muted: false,
    windowPos: null,
  };
  try {
    if (!fs.existsSync(configPath)) return defaults;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return {
      gateMode: VALID_GATE_MODES.has(raw.gateMode) ? raw.gateMode : defaults.gateMode,
      skin: VALID_SKINS.has(raw.skin) ? raw.skin : defaults.skin,
      muted: typeof raw.muted === 'boolean' ? raw.muted : defaults.muted,
      windowPos:
        raw.windowPos &&
        typeof raw.windowPos.x === 'number' &&
        typeof raw.windowPos.y === 'number'
          ? { x: Math.round(raw.windowPos.x), y: Math.round(raw.windowPos.y) }
          : null,
    };
  } catch {
    return defaults;
  }
}

function saveConfig(configPath, config) {
  try {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
  } catch {
    // non-fatal
  }
}

function truncate(str, max = 96) {
  if (typeof str !== 'string') return '';
  const single = str.replace(/\s+/g, ' ').trim();
  return single.length > max ? `${single.slice(0, max - 1)}…` : single;
}

function baseName(filePath) {
  if (typeof filePath !== 'string' || !filePath) return '';
  return filePath.split(/[\\/]/).pop() || filePath;
}

/**
 * Turn an Antigravity tool call into a short label + icon category for the pet UI.
 */
export function summarizeTool(name, args = {}) {
  const toolName = String(name || 'tool');
  const safeArgs = args && typeof args === 'object' ? args : {};

  switch (toolName) {
    case 'run_command': {
      const cmd = safeArgs.toolSummary || safeArgs.CommandLine || '';
      return {
        label: cmd ? `Running: ${truncate(cmd, 42)}` : 'Running command',
        detail: truncate(safeArgs.CommandLine || cmd || '', 320),
        icon: 'terminal',
      };
    }
    case 'write_file': {
      const file = baseName(safeArgs.Path || safeArgs.TargetFile || '');
      return {
        label: file ? `Writing ${file}` : 'Writing file',
        detail: safeArgs.Path || safeArgs.TargetFile || '',
        icon: 'pencil',
      };
    }
    case 'edit_file':
    case 'replace_file_content':
    case 'multi_replace_file_content': {
      const file = baseName(safeArgs.Path || safeArgs.TargetFile || '');
      return {
        label: file ? `Editing ${file}` : 'Editing file',
        detail: safeArgs.Path || safeArgs.TargetFile || '',
        icon: 'pencil',
      };
    }
    case 'read_file':
    case 'view_file': {
      const file = baseName(safeArgs.Path || safeArgs.AbsolutePath || '');
      return {
        label: file ? `Reading ${file}` : 'Reading file',
        detail: safeArgs.Path || safeArgs.AbsolutePath || '',
        icon: 'search',
      };
    }
    case 'search_web': {
      return {
        label: safeArgs.query ? `Searching: ${truncate(safeArgs.query, 34)}` : 'Searching the web',
        detail: safeArgs.query || '',
        icon: 'globe',
      };
    }
    case 'grep_search':
    case 'find_by_name':
    case 'list_dir': {
      return {
        label: 'Exploring workspace',
        detail: truncate(JSON.stringify(safeArgs), 180),
        icon: 'search',
      };
    }
    case 'call_mcp_tool': {
      const tool = safeArgs.ToolName || safeArgs.ServerName || 'MCP tool';
      return {
        label: `MCP: ${truncate(tool, 34)}`,
        detail: `${safeArgs.ServerName || ''}${safeArgs.ToolName ? ` → ${safeArgs.ToolName}` : ''}`,
        icon: 'wrench',
      };
    }
    case 'invoke_subagent': {
      return {
        label: safeArgs.Role ? `Subagent: ${truncate(safeArgs.Role, 32)}` : 'Launching subagent',
        detail: truncate(safeArgs.Prompt || '', 240),
        icon: 'sparkle',
      };
    }
    default: {
      return {
        label: truncate(toolName.replaceAll('_', ' '), 38),
        detail: truncate(JSON.stringify(safeArgs), 240),
        icon: 'wrench',
      };
    }
  }
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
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
      if (!text) {
        resolve({});
        return;
      }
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
  const json = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(json);
}

/**
 * Create the local Antigravity Pet bridge server and state engine.
 */
export function createPetServer(options = {}) {
  const port = options.port ?? Number(process.env.ANTIGRAVITY_PET_PORT || DEFAULT_PORT);
  const host = '127.0.0.1';
  const version = options.version || '1.0.0';
  const configPath = options.configPath || getDefaultConfigPath();
  const approvalTimeoutMs = options.approvalTimeoutMs ?? DEFAULT_APPROVAL_TIMEOUT_MS;
  const focusFn = options.focusWindow || focusAntigravityWindow;
  const onConfigChange = options.onConfigChange || (() => {});

  const config = loadConfig(configPath);

  /** @type {Set<http.ServerResponse>} */
  const sseClients = new Set();

  /**
   * In-memory only credentials for optional ConversationService CreateConversation.
   * Never persisted to disk.
   */
  let lsCredentials = {
    address: '',
    csrfToken: '',
    projectId: '',
  };

  /**
   * Pending PreToolUse approvals waiting for user action in the pet UI.
   * @type {Map<string, { id: string, toolName: string, args: object, label: string, detail: string, icon: string, conversationId: string, createdAt: number, isDemo?: boolean, resolve: (decision: object) => void, timer: NodeJS.Timeout | null }>}
   */
  const pendingApprovals = new Map();

  /** @type {Set<string>} */
  const sessionAllowedTools = new Set();

  /** @type {Array<ReturnType<typeof setTimeout>>} */
  const demoTimers = [];

  const state = {
    status: 'idle', // idle | sleeping | thinking | working | approval | done | error
    statusText: 'Ready to float',
    currentTool: null, // { name, label, detail, icon }
    recentTools: [], // [{ id, name, label, detail, icon, status, error?, at }]
    lastPrompt: '',
    lastResponse: '',
    model: '',
    tokens: {
      input: 0,
      output: 0,
      cacheRead: 0,
      total: 0,
    },
    stepCount: 0,
    activeConversationId: '',
    queuedFollowUp: '',
    errorText: '',
    lastEventAt: Date.now(),
    soundCue: null, // { type, seq }
    soundSeq: 0,
    isDemo: false,
  };

  function clearDemoTimers() {
    while (demoTimers.length) {
      clearTimeout(demoTimers.pop());
    }
  }

  function triggerSound(type) {
    state.soundSeq += 1;
    state.soundCue = { type, seq: state.soundSeq };
  }

  function getPublicState() {
    return {
      version,
      status: state.status,
      statusText: state.statusText,
      currentTool: state.currentTool,
      pendingApprovals: Array.from(pendingApprovals.values()).map((a) => ({
        id: a.id,
        toolName: a.toolName,
        args: a.args,
        label: a.label,
        detail: a.detail,
        icon: a.icon,
        conversationId: a.conversationId,
        createdAt: a.createdAt,
        isDemo: Boolean(a.isDemo),
      })),
      recentTools: state.recentTools,
      lastPrompt: state.lastPrompt,
      lastResponse: state.lastResponse,
      model: state.model,
      tokens: state.tokens,
      stepCount: state.stepCount,
      activeConversationId: state.activeConversationId,
      queuedFollowUp: state.queuedFollowUp,
      errorText: state.errorText,
      lastEventAt: state.lastEventAt,
      soundCue: state.soundCue,
      isDemo: state.isDemo,
      gateMode: config.gateMode,
      skin: config.skin,
      muted: config.muted,
      sessionAllowedTools: Array.from(sessionAllowedTools),
      hasConversationApi: Boolean(lsCredentials.address && lsCredentials.csrfToken),
    };
  }

  function broadcastState() {
    const payload = `data: ${JSON.stringify(getPublicState())}\n\n`;
    for (const res of sseClients) {
      if (res.writableEnded || res.destroyed) {
        sseClients.delete(res);
        continue;
      }
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function updateTranscriptMeta(payload, preParsedTranscript) {
    const tx =
      preParsedTranscript && typeof preParsedTranscript === 'object'
        ? preParsedTranscript
        : payload?.transcriptPath
          ? parseTranscript(payload.transcriptPath)
          : null;

    if (payload?.lastUserInput && typeof payload.lastUserInput === 'string') {
      const cleaned = cleanUserPrompt(payload.lastUserInput);
      if (cleaned) state.lastPrompt = cleaned;
    } else if (tx?.lastPrompt) {
      state.lastPrompt = tx.lastPrompt;
    }

    if (tx?.lastResponse) {
      state.lastResponse = tx.lastResponse;
    }
    if (tx?.model) {
      state.model = tx.model;
    } else if (payload?.modelName && payload.modelName !== 'auto') {
      state.model = String(payload.modelName);
    }
    if (tx?.tokens && tx.tokens.total > 0) {
      state.tokens = tx.tokens;
    }
    if (typeof tx?.stepCount === 'number' && tx.stepCount > 0) {
      state.stepCount = tx.stepCount;
    }
  }

  function pushRecentTool(entry) {
    state.recentTools.unshift(entry);
    if (state.recentTools.length > MAX_RECENT_TOOLS) {
      state.recentTools.length = MAX_RECENT_TOOLS;
    }
  }

  function shouldGateTool(toolName) {
    if (config.gateMode === 'auto') return false;
    if (sessionAllowedTools.has(toolName)) return false;
    if (config.gateMode === 'all') return true;
    // smart mode: auto-allow read-only tools, gate mutating/command tools
    return !READ_ONLY_TOOLS.has(toolName);
  }

  function resolveApproval(id, action, reason = '') {
    const item = pendingApprovals.get(id);
    if (!item) return { ok: false, error: 'approval_not_found' };

    if (item.timer) clearTimeout(item.timer);
    pendingApprovals.delete(id);

    let decisionPayload = { decision: 'allow' };
    if (action === 'allow_session') {
      sessionAllowedTools.add(item.toolName);
      decisionPayload = { decision: 'allow' };
    } else if (action === 'deny') {
      decisionPayload = {
        decision: 'deny',
        reason: reason.trim() || `Denied by user from Antigravity Pet (${item.toolName}).`,
      };
    } else if (action === 'ask') {
      decisionPayload = {
        decision: 'ask',
        reason: 'Switched to Antigravity app for review.',
      };
    }

    item.resolve(decisionPayload);

    if (pendingApprovals.size === 0) {
      state.status = action === 'deny' ? 'thinking' : 'working';
      state.statusText =
        action === 'deny' ? `Denied ${item.toolName}` : item.label;
    }
    state.lastEventAt = Date.now();
    broadcastState();

    if (action === 'ask') {
      Promise.resolve(focusFn()).catch(() => {});
    }

    return { ok: true, id, action, toolName: item.toolName };
  }

  function updateSettings(patch = {}) {
    if (typeof patch.gateMode === 'string' && VALID_GATE_MODES.has(patch.gateMode)) {
      config.gateMode = patch.gateMode;
    }
    if (typeof patch.skin === 'string' && VALID_SKINS.has(patch.skin)) {
      config.skin = patch.skin;
    }
    if (typeof patch.muted === 'boolean') {
      config.muted = patch.muted;
    }
    if (
      patch.windowPos &&
      typeof patch.windowPos.x === 'number' &&
      typeof patch.windowPos.y === 'number'
    ) {
      config.windowPos = {
        x: Math.round(patch.windowPos.x),
        y: Math.round(patch.windowPos.y),
      };
    }
    saveConfig(configPath, config);
    onConfigChange({ ...config });
    broadcastState();
    return { ...config };
  }

  function handlePreToolUse(payload, res) {
    const toolCall = payload?.toolCall || {};
    const toolName = String(toolCall.name || 'tool');
    const toolArgs = toolCall.args || {};
    const summary = summarizeTool(toolName, toolArgs);
    const toolId = String(toolCall.id || crypto.randomUUID());

    state.currentTool = {
      name: toolName,
      ...summary,
    };

    pushRecentTool({
      id: toolId,
      name: toolName,
      label: summary.label,
      detail: summary.detail,
      icon: summary.icon,
      status: shouldGateTool(toolName) ? 'pending' : 'running',
      at: Date.now(),
    });

    if (!shouldGateTool(toolName)) {
      state.status = 'working';
      state.statusText = summary.label;
      state.lastEventAt = Date.now();
      broadcastState();
      sendJson(res, 200, { decision: 'allow' });
      return;
    }

    const approvalId = crypto.randomUUID();
    state.status = 'approval';
    state.statusText = `Needs approval: ${summary.label}`;
    state.lastEventAt = Date.now();
    triggerSound('approval');

    const cleanupOnDisconnect = () => {
      const pending = pendingApprovals.get(approvalId);
      if (!pending) return;
      if (pending.timer) clearTimeout(pending.timer);
      pendingApprovals.delete(approvalId);
      if (pendingApprovals.size === 0 && state.status === 'approval') {
        state.status = 'thinking';
        state.statusText = 'Waiting...';
      }
      broadcastState();
    };

    res.on('close', () => {
      if (!res.writableEnded) {
        cleanupOnDisconnect();
      }
    });

    const timer = setTimeout(() => {
      resolveApproval(approvalId, 'ask');
    }, approvalTimeoutMs);
    timer.unref?.();

    pendingApprovals.set(approvalId, {
      id: approvalId,
      toolName,
      args: toolArgs,
      label: summary.label,
      detail: summary.detail,
      icon: summary.icon,
      conversationId: String(payload?.conversationId || ''),
      createdAt: Date.now(),
      isDemo: false,
      timer,
      resolve: (decisionPayload) => {
        const recent = state.recentTools.find((t) => t.id === toolId);
        if (recent) {
          recent.status =
            decisionPayload.decision === 'deny'
              ? 'denied'
              : decisionPayload.decision === 'ask'
                ? 'app'
                : 'running';
        }
        sendJson(res, 200, decisionPayload);
      },
    });

    broadcastState();
  }

  function handleHookRequest(body, res) {
    const eventName = String(body?.eventName || body?.payload?.hookEventName || '');
    const payload = body?.payload || {};
    const lsEnv = body?.lsEnv;

    if (lsEnv && typeof lsEnv === 'object') {
      if (typeof lsEnv.address === 'string' && lsEnv.address.trim()) {
        lsCredentials.address = lsEnv.address.trim();
      }
      if (typeof lsEnv.csrfToken === 'string' && lsEnv.csrfToken.trim()) {
        lsCredentials.csrfToken = lsEnv.csrfToken.trim();
      }
      if (typeof lsEnv.projectId === 'string' && lsEnv.projectId.trim()) {
        lsCredentials.projectId = lsEnv.projectId.trim();
      }
    }

    if (payload.conversationId && typeof payload.conversationId === 'string') {
      state.activeConversationId = payload.conversationId;
    }

    state.isDemo = false;
    clearDemoTimers();
    updateTranscriptMeta(payload, body?.transcript);

    switch (eventName) {
      case 'SessionStart': {
        state.status = 'idle';
        state.statusText = 'Session started ✨';
        state.errorText = '';
        state.currentTool = null;
        state.lastEventAt = Date.now();
        broadcastState();
        sendJson(res, 200, {});
        return;
      }
      case 'PreInvocation': {
        state.status = 'thinking';
        state.statusText = 'Thinking…';
        state.errorText = '';
        state.lastEventAt = Date.now();
        broadcastState();
        sendJson(res, 200, {});
        return;
      }
      case 'PreToolUse': {
        handlePreToolUse(payload, res);
        return;
      }
      case 'PostToolUse': {
        const toolCall = payload?.toolCall || {};
        const toolId = String(toolCall.id || '');
        const existing = state.recentTools.find((t) => t.id && t.id === toolId);
        if (existing) {
          existing.status = payload?.error ? 'error' : 'done';
          if (payload?.error) existing.error = String(payload.error);
        }
        state.status = payload?.error ? 'thinking' : 'working';
        state.statusText = payload?.error
          ? `Tool error (${toolCall.name || 'tool'})`
          : 'Processing result…';
        state.lastEventAt = Date.now();
        broadcastState();
        sendJson(res, 200, {});
        return;
      }
      case 'PostInvocation': {
        state.status = 'thinking';
        state.statusText = 'Wrapping up…';
        state.lastEventAt = Date.now();
        broadcastState();
        sendJson(res, 200, {});
        return;
      }
      case 'Stop': {
        const reason = String(payload?.terminationReason || '');
        const hasError = reason === 'ERROR' || Boolean(payload?.error);

        // If user queued a follow-up from the pet while agent was busy, inject it once!
        if (!payload?.continuationActive && state.queuedFollowUp && !hasError) {
          const nextPrompt = state.queuedFollowUp;
          state.queuedFollowUp = '';
          state.status = 'thinking';
          state.statusText = 'Running queued follow-up…';
          state.lastPrompt = nextPrompt;
          state.lastEventAt = Date.now();
          broadcastState();
          sendJson(res, 200, {
            decision: 'continue',
            reason: `User follow-up from Antigravity Pet: ${nextPrompt}`,
          });
          return;
        }

        state.currentTool = null;
        if (hasError) {
          state.status = 'error';
          state.statusText = 'Hit a snag!';
          state.errorText = truncate(payload?.error || reason || 'Unknown error', 220);
          triggerSound('error');
        } else {
          state.status = 'done';
          state.statusText = 'Done! ✨';
          state.errorText = '';
          triggerSound('done');
        }
        state.lastEventAt = Date.now();
        broadcastState();
        sendJson(res, 200, {});
        return;
      }
      default: {
        state.lastEventAt = Date.now();
        broadcastState();
        sendJson(res, 200, {});
      }
    }
  }

  async function handleFollowUp(body) {
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) return { ok: false, error: 'empty_prompt' };

    const isActive =
      state.status === 'thinking' ||
      state.status === 'working' ||
      state.status === 'approval';

    if (isActive) {
      state.queuedFollowUp = text;
      state.lastEventAt = Date.now();
      broadcastState();
      return { ok: true, mode: 'queued', text };
    }

    if (lsCredentials.address && lsCredentials.csrfToken) {
      try {
        const reqBody = {
          title: truncate(text, 48),
          prompt: [{ text }],
        };
        if (lsCredentials.projectId) {
          reqBody.projectId = lsCredentials.projectId;
        }

        const apiRes = await fetch(
          `http://${lsCredentials.address}/product.v1.ConversationService/CreateConversation`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Connect-Protocol-Version': '1',
              'x-antigravity-csrf-token': lsCredentials.csrfToken,
            },
            body: JSON.stringify(reqBody),
            signal: AbortSignal.timeout(6000),
          },
        );

        if (apiRes.ok) {
          const data = await apiRes.json();
          const newId = data?.conversation?.id || '';
          if (newId) state.activeConversationId = newId;
          state.status = 'thinking';
          state.statusText = 'Started new chat…';
          state.lastPrompt = text;
          state.lastEventAt = Date.now();
          broadcastState();
          return { ok: true, mode: 'created_conversation', conversationId: newId, text };
        }
      } catch {
        // Fall through to clipboard mode cleanly.
      }
    }

    return { ok: true, mode: 'clipboard', text };
  }

  function startDemoSequence() {
    clearDemoTimers();
    state.isDemo = true;
    state.errorText = '';
    state.lastPrompt = 'Add floating pet animations and verify tests';
    state.lastResponse = '';
    state.model = 'gemini-demo';
    state.tokens = { input: 14200, output: 1850, cacheRead: 9800, total: 16050 };
    state.stepCount = 4;
    state.recentTools = [];
    state.status = 'thinking';
    state.statusText = 'Thinking…';
    state.currentTool = null;
    state.lastEventAt = Date.now();
    broadcastState();

    demoTimers.push(
      setTimeout(() => {
        const s = summarizeTool('edit_file', { Path: 'src/renderer/pets.js' });
        state.status = 'working';
        state.statusText = s.label;
        state.currentTool = { name: 'edit_file', ...s };
        pushRecentTool({
          id: 'demo-edit',
          name: 'edit_file',
          ...s,
          status: 'done',
          at: Date.now(),
        });
        state.lastEventAt = Date.now();
        broadcastState();
      }, 1500),
    );

    demoTimers.push(
      setTimeout(() => {
        const approvalId = `demo-${crypto.randomUUID().slice(0, 8)}`;
        const s = summarizeTool('run_command', {
          CommandLine: 'npm test',
          toolSummary: 'Run unit tests',
        });
        state.status = 'approval';
        state.statusText = `Needs approval: ${s.label}`;
        state.currentTool = { name: 'run_command', ...s };
        pushRecentTool({
          id: 'demo-cmd',
          name: 'run_command',
          ...s,
          status: 'pending',
          at: Date.now(),
        });
        triggerSound('approval');

        const finishDemo = (outcomeText) => {
          const item = state.recentTools.find((t) => t.id === 'demo-cmd');
          if (item) item.status = outcomeText.includes('Denied') ? 'denied' : 'done';
          state.status = 'done';
          state.statusText = 'Done! ✨';
          state.currentTool = null;
          state.lastResponse = `${outcomeText}\n\nAstro-Neko is floating beside Codex, monitoring every Antigravity hook, and ready for inline approvals!`;
          state.lastEventAt = Date.now();
          triggerSound('done');
          broadcastState();
        };

        pendingApprovals.set(approvalId, {
          id: approvalId,
          toolName: 'run_command',
          args: { CommandLine: 'npm test', toolSummary: 'Run unit tests' },
          ...s,
          conversationId: 'demo',
          createdAt: Date.now(),
          isDemo: true,
          timer: setTimeout(() => {
            if (pendingApprovals.has(approvalId)) {
              pendingApprovals.delete(approvalId);
              finishDemo('Demo timed out — welcome to Antigravity Pet!');
            }
          }, 30_000),
          resolve: (decisionPayload) => {
            if (decisionPayload.decision === 'deny') {
              finishDemo('Denied command cleanly from the pet! 🛡️');
            } else {
              finishDemo('All 12 tests passed after pet approval! 🎉');
            }
          },
        });
        pendingApprovals.get(approvalId).timer.unref?.();
        broadcastState();
      }, 3200),
    );
  }

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${host}`);
    const pathname = reqUrl.pathname;

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { ok: true, version, status: state.status });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/state') {
        sendJson(res, 200, getPublicState());
        return;
      }

      if (req.method === 'GET' && pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'Access-Control-Allow-Origin': '*',
        });
        res.write(`data: ${JSON.stringify(getPublicState())}\n\n`);
        sseClients.add(res);
        req.on('close', () => {
          sseClients.delete(res);
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/hook') {
        const body = await readJsonBody(req);
        handleHookRequest(body, res);
        return;
      }

      if (req.method === 'POST' && pathname.startsWith('/api/approvals/')) {
        const id = decodeURIComponent(pathname.slice('/api/approvals/'.length));
        const body = await readJsonBody(req);
        const result = resolveApproval(id, String(body?.action || 'allow'), String(body?.reason || ''));
        sendJson(res, result.ok ? 200 : 404, result);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/settings') {
        const body = await readJsonBody(req);
        const updated = updateSettings(body);
        sendJson(res, 200, { ok: true, config: updated, state: getPublicState() });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/followup') {
        const body = await readJsonBody(req);
        const result = await handleFollowUp(body);
        sendJson(res, result.ok ? 200 : 400, result);
        return;
      }

      if (req.method === 'DELETE' && pathname === '/api/followup') {
        state.queuedFollowUp = '';
        broadcastState();
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/focus') {
        const focusRes = await focusFn();
        sendJson(res, 200, focusRes);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/demo') {
        startDemoSequence();
        sendJson(res, 200, { ok: true, status: 'demo_started' });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/reset-session') {
        sessionAllowedTools.clear();
        state.status = 'idle';
        state.statusText = 'Ready to float';
        state.errorText = '';
        state.currentTool = null;
        broadcastState();
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/welcome') {
        const body = await readJsonBody(req);
        state.status = 'done';
        state.statusText = body?.statusText || 'Ready! ✨';
        state.lastResponse =
          body?.message ||
          '¡Hola! Soy Astro-Neko, tu mascota flotante para Antigravity. Arrástrame junto al pet de Codex, haz clic para ver el panel o prueba el modo Demo.';
        state.lastEventAt = Date.now();
        broadcastState();
        sendJson(res, 200, { ok: true });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'not_found' });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: String(err?.message || err) });
    }
  });

  // Periodic keep-alive ping + automatic sleep after 10 minutes idle
  const heartbeat = setInterval(() => {
    if (
      (state.status === 'idle' || state.status === 'done') &&
      Date.now() - state.lastEventAt > 10 * 60 * 1000
    ) {
      state.status = 'sleeping';
      state.statusText = 'Zzz…';
      broadcastState();
    }
    for (const res of sseClients) {
      if (!res.writableEnded && !res.destroyed) {
        try {
          res.write(': keepalive\n\n');
        } catch {
          sseClients.delete(res);
        }
      }
    }
  }, 20_000);
  heartbeat.unref?.();

  async function start() {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
    const addr = server.address();
    return typeof addr === 'object' && addr ? addr.port : port;
  }

  async function stop() {
    clearInterval(heartbeat);
    clearDemoTimers();
    for (const item of pendingApprovals.values()) {
      if (item.timer) clearTimeout(item.timer);
      item.resolve({ decision: 'ask', reason: 'Pet server shutting down.' });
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
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    server,
    start,
    stop,
    getPublicState,
    getConfig: () => ({ ...config }),
    updateSettings,
    startDemoSequence,
    resolveApproval,
  };
}
