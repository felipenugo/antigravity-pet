// Zero-dependency MCP stdio server + MCP App UI for Antigravity Pet.
// Exposes the sidebar/aux_pane control center (`open_pet_control`) and tools
// (`pet_toggle`, `pet_status`, `pet_configure`, `pet_approve`, `pet_demo`).

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = 'ui://antigravity-pet/panel.html';
const APP_HTML_PATH = process.env.ANTIGRAVITY_PET_APP_HTML || path.join(__dirname, 'app.html');
const PORT = Number(process.env.ANTIGRAVITY_PET_PORT || 47821);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DATA_DIR = process.env.ANTIGRAVITY_PET_HOME || path.join(os.homedir(), '.antigravity-pet');
const PLUGIN_VERSION = readJson(path.join(__dirname, '..', 'plugin.json'))?.version || '2.10.0';

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readToken() {
  try {
    const t = fs.readFileSync(path.join(DATA_DIR, 'token'), 'utf8').trim();
    return /^[a-f0-9]{64}$/.test(t) ? t : '';
  } catch {
    return '';
  }
}

/**
 * @param {string} pathname
 * @param {{ method?: string, body?: any }} [opts]
 */
async function api(pathname, { method = 'GET', body = undefined } = {}) {
  const token = readToken();
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE_URL}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`Pet HTTP ${res.status}`);
  return res.json();
}

async function syncLsEnv() {
  const address = process.env.ANTIGRAVITY_LS_ADDRESS || '';
  const csrfToken = process.env.ANTIGRAVITY_CSRF_TOKEN || '';
  if (!address || !csrfToken) return;
  try {
    await api('/api/ls-env', {
      method: 'POST',
      body: {
        address,
        csrfToken,
        projectId: process.env.ANTIGRAVITY_PROJECT_ID || '',
      },
    });
  } catch {
    // Pet may be offline; ignore silently.
  }
}

async function getSnapshot() {
  try {
    const [state, petsRes] = await Promise.all([api('/api/state'), api('/api/pets')]);
    return {
      online: true,
      state,
      pets: petsRes.pets || [],
    };
  } catch {
    return {
      online: false,
      state: null,
      pets: [
        { id: 'astro', name: 'Astro-Neko' },
        { id: 'nova', name: 'Nova Fox' },
        { id: 'bit', name: 'Byte Owl' },
      ],
    };
  }
}

function tryLaunchPet() {
  const info = readJson(path.join(DATA_DIR, 'install.json'));
  if (
    !info?.electronPath ||
    !info?.appPath ||
    !/^electron(\.exe)?$/i.test(path.basename(info.electronPath)) ||
    !fs.existsSync(info.electronPath) ||
    !fs.existsSync(path.join(info.appPath, 'package.json'))
  ) {
    return {
      ok: false,
      error:
        'Floating pet is not set up yet. Run `npx -y github:felipenugo/antigravity-pet` once to install and launch it.',
    };
  }
  const child = spawn(info.electronPath, [info.appPath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.on('error', () => {});
  child.unref();
  return { ok: true, launched: true };
}

async function waitForPetReady(timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(400) });
      if (res.ok) return true;
    } catch {
      // still starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

const TOOLS = [
  {
    name: 'open_pet_control',
    title: 'Antigravity Pet',
    description:
      'Open the Antigravity Pet control center to show/hide the floating mascot, switch skins, change shortcut or approval gate mode, and approve pending tools.',
    inputSchema: { type: 'object', properties: {} },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'Antigravity Pet' },
          { type: 'global', title: 'Antigravity Pet' },
        ],
      },
    },
  },
  {
    name: 'pet_status',
    title: 'Get pet status',
    description:
      'Return whether the floating Antigravity Pet is running, its current state, available pets, and pending approvals.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'pet_toggle',
    title: 'Show, hide, or toggle the floating pet',
    description:
      'Show, hide, or toggle the floating desktop pet window. Launches the pet automatically if it is not running yet.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['show', 'hide', 'toggle'], description: 'Window action (default: toggle)' },
      },
    },
  },
  {
    name: 'pet_configure',
    title: 'Configure Antigravity Pet',
    description: 'Change pet skin, approval gate mode, global keyboard shortcut, or chime mute state.',
    inputSchema: {
      type: 'object',
      properties: {
        petId: { type: 'string' },
        gateMode: { type: 'string', enum: ['auto', 'smart', 'all'] },
        shortcut: { type: 'string' },
        muted: { type: 'boolean' },
      },
    },
  },
  {
    name: 'pet_approve',
    title: 'Resolve a pending tool approval',
    description:
      'Allow, always-allow for session, deny, or escalate to app for a pending approval inside Antigravity Pet.',
    inputSchema: {
      type: 'object',
      required: ['id', 'action'],
      properties: {
        id: { type: 'string' },
        action: { type: 'string', enum: ['allow', 'allow_session', 'deny', 'ask'] },
        reason: { type: 'string' },
      },
    },
  },
  {
    name: 'pet_demo',
    title: 'Run Antigravity Pet demo',
    description: 'Trigger the interactive demo sequence (thinking → editing → approval → done) on the floating pet.',
    inputSchema: { type: 'object', properties: {} },
  },
];

async function handleToolCall(name, args = {}) {
  try {
    if (name === 'open_pet_control' || name === 'pet_status') {
      await syncLsEnv();
      const snap = await getSnapshot();
      const summary = snap.online
        ? `Antigravity Pet is online (${snap.state?.aggregate?.status || 'idle'} — ${snap.state?.aggregate?.statusText || 'Ready'}). Shortcut: ${snap.state?.settings?.shortcut || 'Alt+Shift+A'}.`
        : 'Antigravity Pet is currently offline.';
      return {
        content: [{ type: 'text', text: summary }],
        structuredContent: snap,
      };
    }

    if (name === 'pet_toggle') {
      const action = ['show', 'hide', 'toggle'].includes(args?.action) ? args.action : 'toggle';
      try {
        const res = await api('/api/window', { method: 'POST', body: { action } });
        if (action !== 'hide') await syncLsEnv();
        const snap = await getSnapshot();
        return {
          content: [{ type: 'text', text: `Floating pet is now ${res.visible ? 'visible' : 'hidden'}.` }],
          structuredContent: snap,
        };
      } catch {
        if (action === 'hide') {
          return {
            content: [{ type: 'text', text: 'Floating pet is already closed.' }],
            structuredContent: await getSnapshot(),
          };
        }
        const launch = tryLaunchPet();
        if (launch.ok) await waitForPetReady(3000);
        const snap = await getSnapshot();
        return {
          content: [
            {
              type: 'text',
              text: launch.ok
                ? snap.online
                  ? 'Antigravity Pet is now running.'
                  : 'Launching Antigravity Pet…'
                : launch.error,
            },
          ],
          structuredContent: snap,
          isError: !launch.ok,
        };
      }
    }

    if (name === 'pet_configure') {
      await api('/api/settings', { method: 'POST', body: args });
      const snap = await getSnapshot();
      return {
        content: [{ type: 'text', text: 'Updated Antigravity Pet settings.' }],
        structuredContent: snap,
      };
    }

    if (name === 'pet_approve') {
      await api(`/api/approvals/${encodeURIComponent(String(args.id || ''))}`, {
        method: 'POST',
        body: { action: args.action, reason: args.reason || '' },
      });
      const snap = await getSnapshot();
      return {
        content: [{ type: 'text', text: `Resolved approval with "${args.action}".` }],
        structuredContent: snap,
      };
    }

    if (name === 'pet_demo') {
      await api('/api/demo', { method: 'POST' });
      const snap = await getSnapshot();
      return {
        content: [{ type: 'text', text: 'Started interactive demo on Antigravity Pet.' }],
        structuredContent: snap,
      };
    }

    return {
      content: [{ type: 'text', text: `Unknown tool: ${name}` }],
      isError: true,
    };
  } catch (err) {
    return {
      content: [{ type: 'text', text: String(err instanceof Error ? err.message : err) }],
      structuredContent: await getSnapshot(),
      isError: true,
    };
  }
}

function writeMsg(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function respond(id, result) {
  writeMsg({ jsonrpc: '2.0', id, result });
}

function respondError(id, code, message) {
  writeMsg({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;

  // Notifications have no id and expect no response.
  if (id === undefined || id === null) return;

  switch (method) {
    case 'initialize':
      return respond(id, {
        protocolVersion: params?.protocolVersion || '2025-03-26',
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false },
        },
        serverInfo: {
          name: 'antigravity-pet',
          version: PLUGIN_VERSION,
        },
      });
    case 'ping':
      return respond(id, {});
    case 'tools/list':
      return respond(id, { tools: TOOLS });
    case 'tools/call':
      return respond(id, await handleToolCall(params?.name, params?.arguments || {}));
    case 'resources/list':
      return respond(id, {
        resources: [
          {
            uri: APP_URI,
            name: 'Antigravity Pet Control Center',
            mimeType: 'text/html;profile=mcp-app',
          },
        ],
      });
    case 'resources/read': {
      if (params?.uri !== APP_URI) {
        return respondError(id, -32002, `Resource not found: ${params?.uri}`);
      }
      const html = fs.existsSync(APP_HTML_PATH)
        ? fs.readFileSync(APP_HTML_PATH, 'utf8')
        : '<!doctype html><html><body>Run npm run build to generate app.html</body></html>';
      return respond(id, {
        contents: [
          {
            uri: APP_URI,
            mimeType: 'text/html;profile=mcp-app',
            text: html,
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      });
    }
    default:
      return respondError(id, -32601, `Method not found: ${method}`);
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
syncLsEnv();
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return;
  }
  handleMessage(parsed).catch((err) => {
    if (parsed?.id !== undefined) respondError(parsed.id, -32603, String(err?.message || err));
  });
});
