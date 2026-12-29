// Antigravity lifecycle hook → Antigravity Pet bridge.
//
// Contract (see Antigravity hooks docs):
//   * stdin: hook payload JSON; stdout: exactly one protojson object; never log to stdout.
//   * PreToolUse MUST return an explicit decision — `{}` is treated as a denial.
//   * Always fail open: if the pet is closed or anything goes wrong, allow and move on fast.
//
// Zero dependencies on purpose: this file is copied as-is into ~/.gemini/config/plugins.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_PORT = 47821;
const port = Number(process.env.ANTIGRAVITY_PET_PORT || DEFAULT_PORT);
const endpoint = `http://127.0.0.1:${port}/api/hook`;
const dataDir = process.env.ANTIGRAVITY_PET_HOME || path.join(os.homedir(), '.antigravity-pet');
const eventArg = process.argv[2] || '';

const MAX_ARG_STRING = 1500;
const LAUNCH_THROTTLE_MS = 90_000;
const RESPECT_QUIT_MS = 2 * 60 * 60 * 1000;

function emit(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function defaultOutput(evt) {
  return evt === 'PreToolUse' ? { decision: 'allow' } : {};
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readToken() {
  try {
    const t = fs.readFileSync(path.join(dataDir, 'token'), 'utf8').trim();
    return /^[a-f0-9]{64}$/.test(t) ? t : '';
  } catch {
    return '';
  }
}

function cleanUserPrompt(raw) {
  if (typeof raw !== 'string') return '';
  const match = raw.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  if (match) return match[1].trim();
  return raw
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, '')
    .replace(/<SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/gi, '')
    .trim();
}

/** Read only the tail of transcript.jsonl and summarize it (prompt, answer, model, tokens). */
function summarizeTranscript(transcriptPath) {
  if (!transcriptPath || typeof transcriptPath !== 'string') return null;
  try {
    const stat = fs.statSync(transcriptPath);
    if (!stat.isFile()) return null;
    const maxBytes = 512 * 1024;
    let raw;
    if (stat.size > maxBytes) {
      const fd = fs.openSync(transcriptPath, 'r');
      try {
        const buf = Buffer.alloc(maxBytes);
        fs.readSync(fd, buf, 0, maxBytes, stat.size - maxBytes);
        raw = buf.toString('utf8');
        const nl = raw.indexOf('\n');
        if (nl !== -1) raw = raw.slice(nl + 1);
      } finally {
        fs.closeSync(fd);
      }
    } else {
      raw = fs.readFileSync(transcriptPath, 'utf8');
    }

    const out = {
      lastPrompt: '',
      lastResponse: '',
      model: '',
      stepCount: 0,
      tokens: { input: 0, output: 0, cacheRead: 0, total: 0 },
    };
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let e;
      try {
        e = JSON.parse(line);
      } catch {
        continue;
      }
      if (typeof e.step_index === 'number') out.stepCount = Math.max(out.stepCount, e.step_index + 1);
      if (e.type === 'USER_INPUT' && typeof e.content === 'string') {
        const p = cleanUserPrompt(e.content);
        if (p) out.lastPrompt = p;
      } else if (e.type === 'PLANNER_RESPONSE') {
        if (typeof e.content === 'string' && e.content.trim()) out.lastResponse = e.content.trim();
        if (typeof e.model === 'string' && e.model) out.model = e.model;
        if (Number.isFinite(e.input_tokens)) out.tokens.input += e.input_tokens;
        if (Number.isFinite(e.output_tokens)) out.tokens.output += e.output_tokens;
        if (Number.isFinite(e.cache_read_tokens)) out.tokens.cacheRead += e.cache_read_tokens;
      }
    }
    out.tokens.total = out.tokens.input + out.tokens.output;
    if (out.lastResponse.length > 20_000) out.lastResponse = `${out.lastResponse.slice(0, 20_000)}…`;
    return out;
  } catch {
    return null;
  }
}

/** Keep hook payloads small: write_file content can be megabytes. */
function shrink(value, depth = 0) {
  if (typeof value === 'string') {
    return value.length > MAX_ARG_STRING
      ? `${value.slice(0, MAX_ARG_STRING)}… (+${value.length - MAX_ARG_STRING} chars)`
      : value;
  }
  if (!value || typeof value !== 'object') return value;
  if (depth >= 3) return Array.isArray(value) ? `[${value.length} items]` : '{…}';
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => shrink(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value).slice(0, 30)) out[k] = shrink(v, depth + 1);
  return out;
}

function sanitizeResponse(evt, data) {
  if (!data || typeof data !== 'object') return defaultOutput(evt);
  if (evt === 'PreToolUse') {
    if (!['allow', 'deny', 'ask', 'force_ask'].includes(data.decision)) return { decision: 'allow' };
    const out = { decision: data.decision };
    if (typeof data.reason === 'string' && data.reason.trim()) out.reason = data.reason.trim();
    return out;
  }
  if (evt === 'Stop' && data.decision === 'continue') {
    const out = { decision: 'continue' };
    if (typeof data.reason === 'string' && data.reason.trim()) out.reason = data.reason.trim();
    return out;
  }
  return {};
}

/**
 * Optionally open the pet when Antigravity starts working and it is not running yet.
 * Throttled, respects "Open with Antigravity" and a recent explicit Quit.
 */
function maybeAutoLaunch() {
  try {
    const config = readJson(path.join(dataDir, 'config.json')) || {};
    if (config.autoLaunch === false) return;
    if (Number.isFinite(config.lastQuitAt) && Date.now() - config.lastQuitAt < RESPECT_QUIT_MS) return;
    const info = readJson(path.join(dataDir, 'install.json'));
    if (
      !info?.electronPath ||
      !info?.appPath ||
      !/^electron(\.exe)?$/i.test(path.basename(info.electronPath)) ||
      !fs.existsSync(info.electronPath) ||
      !fs.existsSync(path.join(info.appPath, 'package.json'))
    ) {
      return;
    }

    const stamp = path.join(dataDir, 'last-launch');
    try {
      const last = Number(fs.readFileSync(stamp, 'utf8'));
      if (Number.isFinite(last) && Date.now() - last < LAUNCH_THROTTLE_MS) return;
    } catch {
      // first launch
    }
    fs.writeFileSync(stamp, String(Date.now()));
    const child = spawn(info.electronPath, [info.appPath], { detached: true, stdio: 'ignore', windowsHide: false });
    child.on('error', () => {});
    child.unref();
  } catch {
    // never let auto-launch break a hook
  }
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8').trim();
  return text ? JSON.parse(text) : {};
}

async function main() {
  let payload;
  try {
    payload = await readStdin();
  } catch {
    emit(defaultOutput(eventArg));
    return;
  }

  const evt = eventArg || String(payload?.hookEventName || '');
  const firstInvocation = evt === 'PreInvocation' && Number(payload?.invocationNum) === 0;
  const wantsTranscript = evt === 'Stop' || evt === 'SessionStart' || firstInvocation;

  if (evt === 'PreToolUse' && payload?.toolCall?.args) {
    payload = { ...payload, toolCall: { ...payload.toolCall, args: shrink(payload.toolCall.args) } };
  }

  const lsEnv =
    process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN
      ? {
          address: process.env.ANTIGRAVITY_LS_ADDRESS,
          csrfToken: process.env.ANTIGRAVITY_CSRF_TOKEN,
          projectId: process.env.ANTIGRAVITY_PROJECT_ID || '',
        }
      : null;

  const token = readToken();
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        eventName: evt,
        payload,
        transcript: wantsTranscript ? summarizeTranscript(payload?.transcriptPath) : null,
        lsEnv,
      }),
      // PreToolUse may wait for the user to click Allow/Deny on the pet (hook timeout is 300s).
      signal: AbortSignal.timeout(evt === 'PreToolUse' ? 290_000 : 2500),
    });
    emit(res.ok ? sanitizeResponse(evt, await res.json()) : defaultOutput(evt));
  } catch (err) {
    emit(defaultOutput(evt));
    const e = /** @type {{ code?: string, cause?: { code?: string } } | null} */ (err);
    const offline = e?.cause?.code === 'ECONNREFUSED' || e?.code === 'ECONNREFUSED';
    if (offline && (evt === 'SessionStart' || firstInvocation)) maybeAutoLaunch();
  }
}

main().catch(() => emit(defaultOutput(eventArg)));
