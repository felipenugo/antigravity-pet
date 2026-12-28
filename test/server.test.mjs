import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPetServer } from '../src/main/server.mjs';
import { cleanUserPrompt, parseTranscript } from '../src/main/transcript.mjs';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'agypet-server-test-'));
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

test('cleanUserPrompt strips Antigravity XML wrappers', () => {
  const raw = `<USER_REQUEST>\nFix failing tests please\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nTime: now\n</ADDITIONAL_METADATA>`;
  assert.equal(cleanUserPrompt(raw), 'Fix failing tests please');
});

test('parseTranscript reads prompts, assistant output, model, and token sums', () => {
  const dir = makeTempDir();
  try {
    const file = path.join(dir, 'transcript.jsonl');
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
        content: 'Building Astro-Neko now!',
      }),
      JSON.stringify({
        step_index: 2,
        type: 'PLANNER_RESPONSE',
        model: 'gemini-test-model',
        input_tokens: 500,
        output_tokens: 150,
        cache_read_tokens: 300,
        content: 'All done and verified!',
      }),
    ];
    fs.writeFileSync(file, lines.join('\n'), 'utf8');

    const summary = parseTranscript(file);
    assert.equal(summary.lastPrompt, 'Build a mascot');
    assert.equal(summary.lastResponse, 'All done and verified!');
    assert.equal(summary.model, 'gemini-test-model');
    assert.equal(summary.stepCount, 3);
    assert.equal(summary.tokens.input, 1500);
    assert.equal(summary.tokens.output, 400);
    assert.equal(summary.tokens.cacheRead, 700);
    assert.equal(summary.tokens.total, 1900);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('server handles lifecycle hooks and auto-mode passthrough', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    focusWindow: async () => ({ ok: true, platform: 'test' }),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.ok, true);

    const preInv = await postJson(`${base}/api/hook`, {
      eventName: 'PreInvocation',
      payload: {
        conversationId: 'conv-1',
        lastUserInput: '<USER_REQUEST>Run tests</USER_REQUEST>',
        modelName: 'gemini-pro',
      },
    });
    assert.deepEqual(preInv.json, {});
    assert.equal(srv.getPublicState().status, 'thinking');
    assert.equal(srv.getPublicState().lastPrompt, 'Run tests');

    const preTool = await postJson(`${base}/api/hook`, {
      eventName: 'PreToolUse',
      payload: {
        conversationId: 'conv-1',
        toolCall: { id: 't1', name: 'run_command', args: { CommandLine: 'npm test' } },
      },
    });
    assert.deepEqual(preTool.json, { decision: 'allow' });
    assert.equal(srv.getPublicState().status, 'working');

    const postTool = await postJson(`${base}/api/hook`, {
      eventName: 'PostToolUse',
      payload: {
        conversationId: 'conv-1',
        toolCall: { id: 't1', name: 'run_command' },
      },
    });
    assert.deepEqual(postTool.json, {});

    const stopRes = await postJson(`${base}/api/hook`, {
      eventName: 'Stop',
      payload: {
        conversationId: 'conv-1',
        terminationReason: 'NO_TOOL_CALL',
        continuationActive: false,
      },
    });
    assert.deepEqual(stopRes.json, {});
    assert.equal(srv.getPublicState().status, 'done');
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('smart gate auto-allows read-only tools and gates mutating tools', async () => {
  const dir = makeTempDir();
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    focusWindow: async () => ({ ok: true, platform: 'test' }),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;

  try {
    await postJson(`${base}/api/settings`, { gateMode: 'smart' });

    // Read-only should pass straight through.
    const readRes = await postJson(`${base}/api/hook`, {
      eventName: 'PreToolUse',
      payload: {
        conversationId: 'conv-2',
        toolCall: { id: 'r1', name: 'read_file', args: { Path: 'README.md' } },
      },
    });
    assert.deepEqual(readRes.json, { decision: 'allow' });

    // Mutating command should wait for approval.
    const pendingPromise = postJson(`${base}/api/hook`, {
      eventName: 'PreToolUse',
      payload: {
        conversationId: 'conv-2',
        toolCall: { id: 'c1', name: 'run_command', args: { CommandLine: 'npm run build' } },
      },
    });

    // Wait briefly for server to register pending approval.
    await new Promise((r) => setTimeout(r, 40));
    let state = srv.getPublicState();
    assert.equal(state.status, 'approval');
    assert.equal(state.pendingApprovals.length, 1);

    const approvalId = state.pendingApprovals[0].id;
    await postJson(`${base}/api/approvals/${approvalId}`, { action: 'allow_session' });

    const approved = await pendingPromise;
    assert.deepEqual(approved.json, { decision: 'allow' });

    // Subsequent call to same tool in same session is auto-allowed.
    const secondCall = await postJson(`${base}/api/hook`, {
      eventName: 'PreToolUse',
      payload: {
        conversationId: 'conv-2',
        toolCall: { id: 'c2', name: 'run_command', args: { CommandLine: 'npm test' } },
      },
    });
    assert.deepEqual(secondCall.json, { decision: 'allow' });

    // A different mutating tool is still gated; test Deny with reason.
    const denyPromise = postJson(`${base}/api/hook`, {
      eventName: 'PreToolUse',
      payload: {
        conversationId: 'conv-2',
        toolCall: { id: 'w1', name: 'write_file', args: { Path: 'danger.txt' } },
      },
    });
    await new Promise((r) => setTimeout(r, 40));
    state = srv.getPublicState();
    const denyId = state.pendingApprovals[0].id;
    await postJson(`${base}/api/approvals/${denyId}`, {
      action: 'deny',
      reason: 'Do not write that file.',
    });
    const denied = await denyPromise;
    assert.deepEqual(denied.json, {
      decision: 'deny',
      reason: 'Do not write that file.',
    });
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
    focusWindow: async () => ({ ok: true, platform: 'test' }),
  });
  const port = await srv.start();
  const base = `http://127.0.0.1:${port}`;

  try {
    await postJson(`${base}/api/hook`, {
      eventName: 'PreInvocation',
      payload: { conversationId: 'conv-3' },
    });

    const queueRes = await postJson(`${base}/api/followup`, {
      text: 'Now update the changelog too',
    });
    assert.equal(queueRes.json.mode, 'queued');

    // If continuationActive is already true, Stop must NOT re-continue.
    const loopGuardRes = await postJson(`${base}/api/hook`, {
      eventName: 'Stop',
      payload: {
        conversationId: 'conv-3',
        terminationReason: 'NO_TOOL_CALL',
        continuationActive: true,
      },
    });
    assert.deepEqual(loopGuardRes.json, {});

    // On normal Stop (continuationActive: false), follow-up is popped and returned.
    const firstStop = await postJson(`${base}/api/hook`, {
      eventName: 'Stop',
      payload: {
        conversationId: 'conv-3',
        terminationReason: 'NO_TOOL_CALL',
        continuationActive: false,
      },
    });
    assert.equal(firstStop.json.decision, 'continue');
    assert.match(firstStop.json.reason, /Now update the changelog too/);

    // Next Stop returns empty object since queue is now empty.
    const secondStop = await postJson(`${base}/api/hook`, {
      eventName: 'Stop',
      payload: {
        conversationId: 'conv-3',
        terminationReason: 'NO_TOOL_CALL',
        continuationActive: false,
      },
    });
    assert.deepEqual(secondStop.json, {});
    assert.equal(srv.getPublicState().status, 'done');
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
