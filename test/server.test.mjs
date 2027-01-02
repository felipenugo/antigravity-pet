import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createPetServer } from '../src/main/server.mjs';
import { cleanUserPrompt, parseTranscript } from '../src/main/transcript.mjs';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'agypet-server-test-'));
}

async function reqJson(url, { method = 'GET', token = '', body, headers = {} } = {}) {
  const hdrs = { ...headers };
  if (token) hdrs.Authorization = `Bearer ${token}`;
  if (body !== undefined) hdrs['Content-Type'] = 'application/json';
  const res = await fetch(url, {
    method,
    headers: hdrs,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

test('cleanUserPrompt strips Antigravity XML wrappers', () => {
  const raw = `<USER_REQUEST>\nFix failing tests please\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nTime: now\n</ADDITIONAL_METADATA>`;
  assert.equal(cleanUserPrompt(raw), 'Fix failing tests please');
});

test('parseTranscript reads prompts, assistant output, model, tokens, and clamps huge responses', () => {
  const dir = makeTempDir();
  try {
    const file = path.join(dir, 'transcript.jsonl');
    const huge = 'x'.repeat(25_000);
    const lines = [
      JSON.stringify({
        step_index: 0,
        type: 'USER_INPUT',
        content: '<USER_REQUEST>Build a mascot</USER_REQUEST>',
      }),
      JSON.stringify({
        step_index: 1,
        type: 'PLANNER_RESPONSE',
        model: 'gemini-test-model',
        input_tokens: 1000,
        output_tokens: 250,
        cache_read_tokens: 400,
        content: huge,
      }),
    ];
    fs.writeFileSync(file, lines.join('\n'), 'utf8');

    const summary = parseTranscript(file);
    assert.equal(summary.lastPrompt, 'Build a mascot');
    assert.equal(summary.lastResponse.length, 20_001);
    assert.equal(summary.model, 'gemini-test-model');
    assert.equal(summary.stepCount, 2);
    assert.equal(summary.tokens.total, 1250);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('server enforces token auth, loopback Host header, and rejects CORS OPTIONS', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Health stays open
    const health = await reqJson(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);

    // State requires Bearer token
    const unauth = await reqJson(`${base}/api/state`);
    assert.equal(unauth.status, 401);

    const badToken = await reqJson(`${base}/api/state`, { token: '0'.repeat(64) });
    assert.equal(badToken.status, 401);

    const ok = await reqJson(`${base}/api/state`, { token: srv.token });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.settings.shortcut, 'Alt+Shift+A');

    // OPTIONS returns 403 (no CORS)
    const opt = await reqJson(`${base}/api/state`, { method: 'OPTIONS' });
    assert.equal(opt.status, 403);

    // DNS rebinding Host header is rejected (use raw http.request since fetch strips Host)
    const badHostStatus = await new Promise((resolve, reject) => {
      const r = http.request(
        {
          host: '127.0.0.1',
          port,
          path: '/api/health',
          headers: { Host: 'evil.example.com' },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      r.on('error', reject);
      r.end();
    });
    assert.equal(badHostStatus, 403);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('server aggregates multi-session priority correctly', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  const tok = srv.token;

  try {
    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: { eventName: 'PreInvocation', payload: { conversationId: 'c-think', invocationNum: 0 } },
    });
    assert.equal(srv.getPublicState().aggregate.status, 'thinking');

    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'PreToolUse',
        payload: { conversationId: 'c-work', toolCall: { id: 't1', name: 'read_file', args: { Path: 'a.js' } } },
      },
    });
    assert.equal(srv.getPublicState().aggregate.status, 'working');

    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: { eventName: 'Stop', payload: { conversationId: 'c-err', terminationReason: 'ERROR', error: 'boom' } },
    });
    // working > error > thinking
    assert.equal(srv.getPublicState().aggregate.status, 'working');

    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: { eventName: 'Stop', payload: { conversationId: 'c-work', terminationReason: 'NO_TOOL_CALL' } },
    });
    // thinking > error > done
    assert.equal(srv.getPublicState().aggregate.status, 'thinking');

    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: { eventName: 'Stop', payload: { conversationId: 'c-think', terminationReason: 'NO_TOOL_CALL' } },
    });
    // error > done
    assert.equal(srv.getPublicState().aggregate.status, 'error');
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('smart gate auto-allows read-only tools and gates mutating tools with explicit allow', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    focusWindow: async () => ({ ok: true, platform: 'test' }),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  const tok = srv.token;

  try {
    await reqJson(`${base}/api/settings`, { method: 'POST', token: tok, body: { gateMode: 'smart' } });

    const readRes = await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'PreToolUse',
        payload: { conversationId: 'c2', toolCall: { id: 'r1', name: 'read_file', args: { Path: 'README.md' } } },
      },
    });
    assert.deepEqual(readRes.json, { decision: 'allow' });

    const pendingPromise = reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'PreToolUse',
        payload: {
          conversationId: 'c2',
          toolCall: { id: 'c1', name: 'run_command', args: { CommandLine: 'npm test' } },
        },
      },
    });
    await new Promise((r) => setTimeout(r, 40));
    let state = srv.getPublicState();
    assert.equal(state.aggregate.status, 'approval');
    const id = state.pendingApprovals[0].id;
    await reqJson(`${base}/api/approvals/${id}`, { method: 'POST', token: tok, body: { action: 'allow_session' } });
    assert.deepEqual((await pendingPromise).json, { decision: 'allow' });

    // Session-allowed tool now passes through immediately with explicit allow
    const second = await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'PreToolUse',
        payload: {
          conversationId: 'c2',
          toolCall: { id: 'c2', name: 'run_command', args: { CommandLine: 'npm run check' } },
        },
      },
    });
    assert.deepEqual(second.json, { decision: 'allow' });

    // Deny with custom note
    const denyPromise = reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'PreToolUse',
        payload: { conversationId: 'c2', toolCall: { id: 'w1', name: 'write_file', args: { Path: 'danger.txt' } } },
      },
    });
    await new Promise((r) => setTimeout(r, 40));
    state = srv.getPublicState();
    await reqJson(`${base}/api/approvals/${state.pendingApprovals[0].id}`, {
      method: 'POST',
      token: tok,
      body: { action: 'deny', reason: 'Nope' },
    });
    assert.deepEqual((await denyPromise).json, { decision: 'deny', reason: 'Nope' });
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Stop hook delivers queued follow-up once and avoids continuation loops', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  const tok = srv.token;

  try {
    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: { eventName: 'PreInvocation', payload: { conversationId: 'c3', invocationNum: 0 } },
    });
    const q = await reqJson(`${base}/api/followup`, {
      method: 'POST',
      token: tok,
      body: { text: 'Update changelog', conversationId: 'c3' },
    });
    assert.equal(q.json.mode, 'queued');

    const guarded = await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'Stop',
        payload: { conversationId: 'c3', terminationReason: 'NO_TOOL_CALL', continuationActive: true },
      },
    });
    assert.deepEqual(guarded.json, {});

    const first = await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'Stop',
        payload: { conversationId: 'c3', terminationReason: 'NO_TOOL_CALL', continuationActive: false },
      },
    });
    assert.equal(first.json.decision, 'continue');
    assert.match(first.json.reason, /Update changelog/);

    const second = await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'Stop',
        payload: { conversationId: 'c3', terminationReason: 'NO_TOOL_CALL', continuationActive: false },
      },
    });
    assert.deepEqual(second.json, {});
    assert.equal(srv.getPublicState().aggregate.status, 'done');
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('/api/window routes show/hide/toggle to onCommand handler', async () => {
  const dir = makeTempDir();
  const seen = [];
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    onCommand: async (cmd) => {
      seen.push(cmd);
      return { ok: true, visible: cmd.action !== 'hide' };
    },
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  try {
    const r = await reqJson(`${base}/api/window`, {
      method: 'POST',
      token: srv.token,
      body: { action: 'toggle' },
    });
    assert.equal(r.status, 200);
    assert.deepEqual(seen, [{ type: 'window', action: 'toggle' }]);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('legacy v1 skin names migrate cleanly to v2 pet IDs', async () => {
  const dir = makeTempDir();
  const cfgPath = path.join(dir, 'config.json');
  try {
    for (const [legacy, expected] of [
      ['astroneko', 'astro'],
      ['lumi', 'nova'],
      ['ghosty', 'bit'],
    ]) {
      fs.writeFileSync(cfgPath, JSON.stringify({ skin: legacy }), 'utf8');
      const srv = createPetServer({
        port: 0,
        configPath: cfgPath,
        tokenPath: path.join(dir, 'token'),
      });
      assert.equal(srv.getSettings().petId, expected);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('ackAll and POST /api/ack-all clear unread session flags', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  try {
    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: srv.token,
      body: { eventName: 'Stop', payload: { conversationId: 's-unread', terminationReason: 'NO_TOOL_CALL' } },
    });
    assert.equal(srv.getPublicState().sessions[0].acknowledged, false);

    srv.ackAll();
    assert.equal(srv.getPublicState().sessions[0].acknowledged, true);

    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: srv.token,
      body: { eventName: 'Stop', payload: { conversationId: 's-unread', terminationReason: 'NO_TOOL_CALL' } },
    });
    assert.equal(srv.getPublicState().sessions[0].acknowledged, false);

    const res = await reqJson(`${base}/api/ack-all`, { method: 'POST', token: srv.token });
    assert.equal(res.status, 200);
    assert.equal(srv.getPublicState().sessions[0].acknowledged, true);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('/api/snapshot routes snapshot command safely to onCommand handler', async () => {
  const dir = makeTempDir();
  const seen = [];
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    onCommand: async (cmd) => {
      seen.push(cmd);
      if (typeof cmd.path === 'string' && cmd.path.includes('..')) {
        return { ok: false, error: 'invalid_snapshot_filename' };
      }
      return { ok: true };
    },
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  try {
    const r = await reqJson(`${base}/api/snapshot`, {
      method: 'POST',
      token: srv.token,
      body: { path: 'pet.png' },
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.deepEqual(seen, [{ type: 'snapshot', path: 'pet.png' }]);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('security hardening: rejects invalid approval action, invalid shortcut, and non-loopback lsEnv', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  const tok = srv.token;

  try {
    // Unknown approval action must return 400 (never silently allow)
    const badAct = await reqJson(`${base}/api/approvals/nonexistent`, {
      method: 'POST',
      token: tok,
      body: { action: 'maybe_allow' },
    });
    assert.equal(badAct.status, 400);
    assert.equal(badAct.json.error, 'invalid_action');

    // Invalid shortcut accelerator is ignored cleanly
    await reqJson(`${base}/api/settings`, {
      method: 'POST',
      token: tok,
      body: { shortcut: 'not-a-valid-shortcut!!!' },
    });
    assert.equal(srv.getSettings().shortcut, 'Alt+Shift+A');

    // Non-loopback lsEnv.address is rejected (SSRF protection)
    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'PreInvocation',
        payload: { conversationId: 'sec-1', invocationNum: 0 },
        lsEnv: { address: 'evil.example.com:443', csrfToken: 'secret' },
      },
    });
    assert.equal(srv.getPublicState().hasConversationApi, false);

    // Loopback lsEnv.address is accepted
    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'PreInvocation',
        payload: { conversationId: 'sec-1', invocationNum: 0 },
        lsEnv: { address: '127.0.0.1:5387', csrfToken: 'secret' },
      },
    });
    assert.equal(srv.getPublicState().hasConversationApi, true);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('POST /api/new-chat creates a new conversation even while another session is busy, and falls back to clipboard', async () => {
  const dir = makeTempDir();
  const calls = [];
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return {
        ok: true,
        json: async () => ({ conversation: { id: 'conv-new-1' } }),
      };
    },
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  const tok = srv.token;

  try {
    // Empty prompt rejected
    const empty = await reqJson(`${base}/api/new-chat`, {
      method: 'POST',
      token: tok,
      body: { text: '   ' },
    });
    assert.equal(empty.status, 400);
    assert.equal(empty.json.error, 'empty_prompt');

    // Offline fallback without lsEnv
    const offline = await reqJson(`${base}/api/new-chat`, {
      method: 'POST',
      token: tok,
      body: { text: 'Offline prompt' },
    });
    assert.equal(offline.status, 200);
    assert.deepEqual(offline.json, { ok: true, mode: 'clipboard', text: 'Offline prompt' });

    // Start a busy session with loopback lsEnv
    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'PreInvocation',
        payload: { conversationId: 'busy-1', invocationNum: 0 },
        lsEnv: { address: '127.0.0.1:5387', csrfToken: 'tok-abc' },
      },
    });

    // POST /api/new-chat must create a brand-new conversation instead of queueing
    const created = await reqJson(`${base}/api/new-chat`, {
      method: 'POST',
      token: tok,
      body: { text: 'Fresh question' },
    });
    assert.equal(created.status, 200);
    assert.deepEqual(created.json, { ok: true, mode: 'created_conversation', conversationId: 'conv-new-1' });
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/product\.v1\.ConversationService\/CreateConversation$/);
    assert.ok(srv.getPublicState().sessions.some((s) => s.id === 'conv-new-1'));
    assert.equal(srv.getPublicState().sessions.find((s) => s.id === 'busy-1').queuedFollowUp, '');
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('POST /api/ls-env enforces loopback and /api/new-chat strips outside-of-project + retries without projectId', async () => {
  const dir = makeTempDir();
  const seenBodies = [];
  let attempt = 0;
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    fetch: async (_url, init) => {
      const b = JSON.parse(init.body);
      seenBodies.push(b);
      attempt += 1;
      if (b.projectId === 'bad-proj') {
        return { ok: false, status: 400, json: async () => ({ error: 'invalid_project' }) };
      }
      return { ok: true, json: async () => ({ conversation: { id: `conv-retry-${attempt}` } }) };
    },
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  const tok = srv.token;

  try {
    // Rejects non-loopback address
    const bad = await reqJson(`${base}/api/ls-env`, {
      method: 'POST',
      token: tok,
      body: { address: 'evil.example.com:443', csrfToken: 'x' },
    });
    assert.equal(bad.status, 200);
    assert.equal(bad.json.hasConversationApi, false);

    // Accepts loopback and strips outside-of-project
    const ok1 = await reqJson(`${base}/api/ls-env`, {
      method: 'POST',
      token: tok,
      body: { address: 'localhost:63888', csrfToken: 'secret-1', projectId: 'outside-of-project' },
    });
    assert.equal(ok1.json.hasConversationApi, true);

    const r1 = await reqJson(`${base}/api/new-chat`, {
      method: 'POST',
      token: tok,
      body: { text: 'Hello world' },
    });
    assert.equal(r1.json.mode, 'created_conversation');
    assert.equal('projectId' in seenBodies[0], false);

    // Retries once without projectId when CreateConversation returns 400
    await reqJson(`${base}/api/ls-env`, {
      method: 'POST',
      token: tok,
      body: { address: 'localhost:63888', csrfToken: 'secret-1', projectId: 'bad-proj' },
    });
    const r2 = await reqJson(`${base}/api/new-chat`, {
      method: 'POST',
      token: tok,
      body: { text: 'Retry chat' },
    });
    assert.equal(r2.json.mode, 'created_conversation');
    assert.equal(seenBodies[1].projectId, 'bad-proj');
    assert.equal('projectId' in seenBodies[2], false);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('idle existing session never silently spawns a new chat; /api/conversations & /api/sessions/select work', async () => {
  const dir = makeTempDir();
  let createCalls = 0;
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    fetch: async (url) => {
      if (url.endsWith('/CreateConversation')) {
        createCalls += 1;
        return { ok: true, json: async () => ({ conversation: { id: 'should-not-happen' } }) };
      }
      if (url.endsWith('/ListConversations')) {
        return {
          ok: true,
          json: async () => ({
            conversations: [
              {
                id: 'c-list-1',
                annotations: { title: 'OFF TOPIC' },
                state: { runState: 'RUN_STATE_IDLE', updateTime: '2026-12-29T12:00:00Z' },
              },
              { id: 'c-list-2', state: { summary: 'Refactor auth', runState: 'RUN_STATE_RUNNING' } },
            ],
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  const tok = srv.token;

  try {
    await reqJson(`${base}/api/ls-env`, {
      method: 'POST',
      token: tok,
      body: { address: 'localhost:63888', csrfToken: 'tok-123' },
    });

    // List conversations
    const listed = await reqJson(`${base}/api/conversations`, { token: tok });
    assert.equal(listed.status, 200);
    assert.equal(listed.json.available, true);
    assert.equal(listed.json.conversations.length, 2);
    assert.equal(listed.json.conversations[0].title, 'OFF TOPIC');
    assert.equal(listed.json.conversations[1].title, 'Refactor auth');

    // Select an existing idle conversation
    const sel = await reqJson(`${base}/api/sessions/select`, {
      method: 'POST',
      token: tok,
      body: { id: 'c-list-1', title: 'OFF TOPIC', runState: 'RUN_STATE_IDLE' },
    });
    assert.equal(sel.status, 200);
    assert.equal(sel.json.session.id, 'c-list-1');
    assert.equal(sel.json.session.title, 'OFF TOPIC');

    // Posting /api/followup targeting an idle existing session must return open_in_app (no CreateConversation)
    const fu = await reqJson(`${base}/api/followup`, {
      method: 'POST',
      token: tok,
      body: { text: 'Reply inside OFF TOPIC', conversationId: 'c-list-1' },
    });
    assert.equal(fu.status, 200);
    assert.equal(fu.json.mode, 'open_in_app');
    assert.equal(fu.json.conversationId, 'c-list-1');
    assert.equal(createCalls, 0);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('reconcileStaleSessions resets stuck thinking session via GetConversation and preserves running/approval sessions', async () => {
  const dir = makeTempDir();
  const states = {
    'c-stuck': 'RUN_STATE_IDLE',
    'c-live': 'RUN_STATE_RUNNING',
    'c-appr': 'RUN_STATE_IDLE',
  };
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    staleCheckMs: 30,
    staleActiveMs: 10_000,
    initialLsEnv: { address: 'localhost:63889', csrfToken: 'tok-reconcile' },
    fetch: async (_url, opts) => {
      const body = JSON.parse(String(opts?.body || '{}'));
      const runState = states[body.conversationId] || 'RUN_STATE_IDLE';
      return {
        ok: true,
        status: 200,
        json: async () => ({ conversation: { id: body.conversationId, state: { runState } } }),
      };
    },
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  const tok = srv.token;

  try {
    srv.updateSettings({ gateMode: 'all' });
    for (const id of ['c-stuck', 'c-live', 'c-appr']) {
      await reqJson(`${base}/api/hook`, {
        method: 'POST',
        token: tok,
        body: { eventName: 'PreInvocation', payload: { conversationId: id, invocationNum: 0 } },
      });
    }
    const apprReq = reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: {
        eventName: 'PreToolUse',
        payload: { conversationId: 'c-appr', toolCall: { id: 't1', name: 'run_command' } },
      },
    });
    await new Promise((r) => setTimeout(r, 60));

    const changed = await srv.reconcileStaleSessions();
    assert.equal(changed, true);

    const byId = Object.fromEntries(srv.getPublicState().sessions.map((s) => [s.id, s]));
    assert.equal(byId['c-stuck'].status, 'idle');
    assert.equal(byId['c-stuck'].statusText, 'Ready');
    assert.equal(byId['c-live'].status, 'thinking');
    assert.equal(byId['c-appr'].status, 'approval');

    const pendingId = srv.getPublicState().pendingApprovals[0].id;
    srv.resolveApproval(pendingId, 'allow');
    await apprReq;
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('reconcileStaleSessions falls back to staleActiveMs timeout when ls is unavailable', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    staleCheckMs: 1000,
    staleActiveMs: 40,
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;
  const tok = srv.token;

  try {
    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: tok,
      body: { eventName: 'PreInvocation', payload: { conversationId: 'c-offline', invocationNum: 0 } },
    });
    assert.equal(srv.getPublicState().sessions[0].status, 'thinking');
    await new Promise((r) => setTimeout(r, 70));

    const changed = await srv.reconcileStaleSessions();
    assert.equal(changed, true);
    assert.equal(srv.getPublicState().sessions[0].status, 'idle');
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('POST /api/quit requires auth and forwards restart flag to onCommand', async () => {
  const dir = makeTempDir();
  /** @type {any[]} */
  const commands = [];
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    onCommand: async (cmd) => {
      commands.push(cmd);
      return { ok: true };
    },
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;

  try {
    const unauth = await reqJson(`${base}/api/quit`, { method: 'POST', body: { restart: true } });
    assert.equal(unauth.status, 401);
    const ok = await reqJson(`${base}/api/quit`, { method: 'POST', token: srv.token, body: { restart: true } });
    assert.equal(ok.status, 200);
    assert.deepEqual(commands, [{ type: 'quit', restart: true }]);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('POST /api/new-chat surfaces friendly quota_exceeded error instead of silent clipboard fallback', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    initialLsEnv: { address: 'localhost:63890', csrfToken: 'tok-quota' },
    fetch: async () => ({
      ok: false,
      status: 429,
      text: async () => JSON.stringify({ code: 'RESOURCE_EXHAUSTED', message: 'Daily credits exhausted' }),
    }),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;

  try {
    const res = await reqJson(`${base}/api/new-chat`, {
      method: 'POST',
      token: srv.token,
      body: { text: 'Hello with no credits' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.mode, 'error');
    assert.equal(res.json.code, 'quota_exceeded');
    assert.match(res.json.error, /Out of credits or token limit reached/i);
    assert.match(res.json.error, /Daily credits exhausted/i);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Stop hook formats MAX_TOKEN_BUDGET_EXCEEDED as friendly quota error', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;

  try {
    await reqJson(`${base}/api/hook`, {
      method: 'POST',
      token: srv.token,
      body: {
        eventName: 'Stop',
        payload: { conversationId: 'conv-quota', terminationReason: 'MAX_TOKEN_BUDGET_EXCEEDED' },
      },
    });
    const s = srv.getPublicState().sessions.find((x) => x.id === 'conv-quota');
    assert.equal(s.status, 'error');
    assert.equal(s.statusText, 'Out of credits / quota');
    assert.match(s.errorText, /Out of credits or token limit reached/i);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('quick-chat conversation that drops immediately to idle reports a clear error', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    quickChatCheckMs: 35,
    initialLsEnv: { address: 'localhost:63891', csrfToken: 'tok-idle' },
    fetch: async (url) => {
      if (url.endsWith('/CreateConversation')) {
        return { ok: true, status: 200, json: async () => ({ conversation: { id: 'conv-silent-fail' } }) };
      }
      if (url.endsWith('/GetConversation')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ conversation: { id: 'conv-silent-fail', state: { runState: 'RUN_STATE_IDLE' } } }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;

  try {
    const created = await reqJson(`${base}/api/new-chat`, {
      method: 'POST',
      token: srv.token,
      body: { text: 'Silent fail test' },
    });
    assert.equal(created.json.mode, 'created_conversation');
    await new Promise((r) => setTimeout(r, 90));
    const s = srv.getPublicState().sessions.find((x) => x.id === 'conv-silent-fail');
    assert.equal(s.status, 'error');
    assert.equal(s.statusText, 'Could not start chat');
    assert.match(s.errorText, /credits\/tokens/i);
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
