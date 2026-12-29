import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createPetServer } from '../src/main/server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bridgePath = path.resolve(__dirname, '../scripts/hook-bridge.mjs');

function runBridge(eventName, stdinObj, envOverrides = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [bridgePath, eventName], {
      env: { ...process.env, ...envOverrides },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(JSON.stringify(stdinObj));
  });
}

test('hook-bridge fails open with explicit allow decision when pet server is offline', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agypet-bridge-off-'));
  try {
    const res = await runBridge(
      'PreToolUse',
      {
        conversationId: 'offline-conv',
        toolCall: { id: 't1', name: 'run_command', args: { CommandLine: 'echo hi' } },
      },
      { ANTIGRAVITY_PET_PORT: '47999', ANTIGRAVITY_PET_HOME: dir },
    );
    assert.equal(res.code, 0);
    assert.equal(res.stderr, '');
    assert.deepEqual(JSON.parse(res.stdout.trim()), { decision: 'allow' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

async function waitFor(predicate, timeoutMs = 3000, intervalMs = 20) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return predicate();
}

test('hook-bridge authenticates via token, shrinks large args, and handles approval', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agypet-bridge-live-'));
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
    focusWindow: async () => ({ ok: true, platform: 'test' }),
  });
  const port = await srv.start();
  const env = { ANTIGRAVITY_PET_PORT: String(port), ANTIGRAVITY_PET_HOME: dir };

  try {
    const preInv = await runBridge(
      'PreInvocation',
      {
        conversationId: 'live-conv',
        invocationNum: 0,
        lastUserInput: '<USER_REQUEST>Check bridge v2</USER_REQUEST>',
      },
      env,
    );
    assert.equal(preInv.code, 0);
    assert.deepEqual(JSON.parse(preInv.stdout.trim()), {});
    assert.equal(srv.getPublicState().sessions[0].lastPrompt, 'Check bridge v2');

    srv.updateSettings({ gateMode: 'all' });

    const preToolPromise = runBridge(
      'PreToolUse',
      {
        conversationId: 'live-conv',
        toolCall: {
          id: 'bt1',
          name: 'write_file',
          args: { Path: 'big.txt', Content: 'A'.repeat(25_000) },
        },
      },
      env,
    );

    const appeared = await waitFor(() => srv.getPublicState().pendingApprovals.length === 1, 3000);
    assert.equal(appeared, true, 'pending approval should arrive from hook-bridge');
    const state = srv.getPublicState();
    assert.equal(state.pendingApprovals.length, 1);
    assert.ok(state.pendingApprovals[0].args.Content.length < 2000, 'large Content arg should be shrunk');
    srv.resolveApproval(state.pendingApprovals[0].id, 'allow');

    const preToolRes = await preToolPromise;
    assert.equal(preToolRes.code, 0);
    assert.deepEqual(JSON.parse(preToolRes.stdout.trim()), { decision: 'allow' });
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
