import fs from 'node:fs';

/**
 * Strip Antigravity XML wrappers from raw USER_INPUT content.
 * @param {string} raw
 * @returns {string}
 */
export function cleanUserPrompt(raw) {
  if (typeof raw !== 'string') return '';
  const match = raw.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  if (match) return match[1].trim();
  return raw
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, '')
    .replace(/<SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/gi, '')
    .trim();
}

/**
 * Parse an Antigravity transcript.jsonl file safely.
 * Returns summary metadata without throwing on missing or malformed lines.
 * @param {string | undefined | null} transcriptPath
 * @param {number} maxBytes
 */
export function parseTranscript(transcriptPath, maxBytes = 1024 * 1024) {
  const empty = {
    lastPrompt: '',
    lastResponse: '',
    model: '',
    stepCount: 0,
    tokens: {
      input: 0,
      output: 0,
      cacheRead: 0,
      total: 0,
    },
  };

  if (!transcriptPath || typeof transcriptPath !== 'string') return empty;

  let raw;
  try {
    const stat = fs.statSync(transcriptPath);
    if (!stat.isFile()) return empty;
    if (stat.size > maxBytes) {
      const fd = fs.openSync(transcriptPath, 'r');
      try {
        const buffer = Buffer.alloc(maxBytes);
        fs.readSync(fd, buffer, 0, maxBytes, stat.size - maxBytes);
        raw = buffer.toString('utf8');
        const firstNewline = raw.indexOf('\n');
        if (firstNewline !== -1) {
          raw = raw.slice(firstNewline + 1);
        }
      } finally {
        fs.closeSync(fd);
      }
    } else {
      raw = fs.readFileSync(transcriptPath, 'utf8');
    }
  } catch {
    return empty;
  }

  let lastPrompt = '';
  let lastResponse = '';
  let model = '';
  let stepCount = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;

  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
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
      if (typeof entry.input_tokens === 'number' && Number.isFinite(entry.input_tokens)) {
        inputTokens += entry.input_tokens;
      }
      if (typeof entry.output_tokens === 'number' && Number.isFinite(entry.output_tokens)) {
        outputTokens += entry.output_tokens;
      }
      if (typeof entry.cache_read_tokens === 'number' && Number.isFinite(entry.cache_read_tokens)) {
        cacheReadTokens += entry.cache_read_tokens;
      }
    }
  }

  const MAX_RESPONSE_CHARS = 20_000;
  if (lastResponse.length > MAX_RESPONSE_CHARS) {
    lastResponse = `${lastResponse.slice(0, MAX_RESPONSE_CHARS)}…`;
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
}
