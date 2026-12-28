import fs from 'node:fs';

const DEFAULT_PORT = 47821;
const port = Number(process.env.ANTIGRAVITY_PET_PORT || DEFAULT_PORT);
const endpoint = `http://127.0.0.1:${port}/api/hook`;
const eventName = process.argv[2] || '';

function emit(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function defaultOutput(evt) {
  // Antigravity requires an explicit decision on PreToolUse; {} is treated as deny.
  return evt === 'PreToolUse' ? { decision: 'allow' } : {};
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

function extractTranscriptSummary(transcriptPath) {
  if (!transcriptPath || typeof transcriptPath !== 'string') return null;
  try {
    const stat = fs.statSync(transcriptPath);
    if (!stat.isFile()) return null;
    const maxBytes = 512 * 1024;
    let raw;
    if (stat.size > maxBytes) {
      const fd = fs.openSync(transcriptPath, 'r');
      try {
        const buffer = Buffer.alloc(maxBytes);
        fs.readSync(fd, buffer, 0, maxBytes, stat.size - maxBytes);
        raw = buffer.toString('utf8');
        const idx = raw.indexOf('\n');
        if (idx !== -1) raw = raw.slice(idx + 1);
      } finally {
        fs.closeSync(fd);
      }
    } else {
      raw = fs.readFileSync(transcriptPath, 'utf8');
    }

    let lastPrompt = '';
    let lastResponse = '';
    let model = '';
    let stepCount = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;

    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let entry;
      try {
        entry = JSON.parse(trimmed);
      } catch {
        continue;
      }
      if (typeof entry.step_index === 'number') {
        stepCount = Math.max(stepCount, entry.step_index + 1);
      } else {
        stepCount += 1;
      }
      if (entry.type === 'USER_INPUT' && typeof entry.content === 'string') {
        const cleaned = cleanUserPrompt(entry.content);
        if (cleaned) lastPrompt = cleaned;
      } else if (entry.type === 'PLANNER_RESPONSE') {
        if (typeof entry.content === 'string' && entry.content.trim()) {
          lastResponse = entry.content.trim();
        }
        if (typeof entry.model === 'string' && entry.model.trim()) {
          model = entry.model.trim();
        }
        if (typeof entry.input_tokens === 'number') inputTokens += entry.input_tokens;
        if (typeof entry.output_tokens === 'number') outputTokens += entry.output_tokens;
        if (typeof entry.cache_read_tokens === 'number') cacheReadTokens += entry.cache_read_tokens;
      }
    }

    return {
      lastPrompt,
      lastResponse,
      model,
      stepCount,
      tokens: {
        input: inputTokens,
        output: outputTokens,
        cacheRead: cacheReadTokens,
        total: inputTokens + outputTokens,
      },
    };
  } catch {
    return null;
  }
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  return JSON.parse(text);
}

function sanitizeResponse(evt, data) {
  if (!data || typeof data !== 'object') return defaultOutput(evt);

  if (evt === 'PreToolUse') {
    const allowedDecisions = new Set(['allow', 'deny', 'ask', 'force_ask']);
    if (!allowedDecisions.has(data.decision)) return { decision: 'allow' };
    const out = { decision: data.decision };
    if (typeof data.reason === 'string' && data.reason.trim()) {
      out.reason = data.reason.trim();
    }
    if (Array.isArray(data.permissionOverrides)) {
      out.permissionOverrides = data.permissionOverrides.filter((v) => typeof v === 'string');
    }
    return out;
  }

  if (evt === 'Stop') {
    if (data.decision === 'continue') {
      const out = { decision: 'continue' };
      if (typeof data.reason === 'string' && data.reason.trim()) {
        out.reason = data.reason.trim();
      }
      return out;
    }
    return {};
  }

  return {};
}

async function main() {
  let payload = {};
  try {
    payload = await readStdin();
  } catch {
    emit(defaultOutput(eventName));
    return;
  }

  const resolvedEvent = eventName || String(payload?.hookEventName || '');
  const transcript =
    resolvedEvent === 'Stop' || resolvedEvent === 'PreInvocation' || resolvedEvent === 'SessionStart'
      ? extractTranscriptSummary(payload?.transcriptPath)
      : null;

  // Passed strictly in memory to the localhost pet daemon; never written to disk by the server.
  const lsEnv =
    process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN
      ? {
          address: process.env.ANTIGRAVITY_LS_ADDRESS,
          csrfToken: process.env.ANTIGRAVITY_CSRF_TOKEN,
          projectId: process.env.ANTIGRAVITY_PROJECT_ID || '',
        }
      : null;

  const timeoutMs = resolvedEvent === 'PreToolUse' ? 290_000 : 2500;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventName: resolvedEvent,
        payload,
        transcript,
        lsEnv,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      emit(defaultOutput(resolvedEvent));
      return;
    }

    const data = await res.json();
    emit(sanitizeResponse(resolvedEvent, data));
  } catch {
    // Always fail open when desktop pet is offline or unreachable.
    emit(defaultOutput(resolvedEvent));
  }
}

main().catch(() => {
  emit(defaultOutput(eventName));
});
