import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPetServer } from '../src/main/server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bridgePath = path.resolve(__dirname, '../plugin/scripts/hook-bridge.mjs');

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
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(JSON.stringify(stdinObj));
  });
}

test('hook-bridge fails open with explicit allow decision when pet server is offline', async () => {
  const res = await runBridge(
    'PreToolUse',
    {
      conversationId: 'offline-conv',
      toolCall: { id: 't1', name: 'run_command', args: { CommandLine: 'echo hi' } },
    },
    { ANTIGRAVITY_PET_PORT: '47999' },
  );
  assert.equal(res.code, 0);
  assert.equal(res.stderr, '');
  assert.deepEqual(JSON.parse(res.stdout.trim()), { decision: 'allow' });
});

test('hook-bridge forwards PreInvocation and PreToolUse approval to live server', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agypet-bridge-test-'));
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    focusWindow: async () => ({ ok: true, platform: 'test' }),
  });
  const port = await srv.start();

  try {
    const preInv = await runBridge(
      'PreInvocation',
      {
        conversationId: 'live-conv',
        lastUserInput: '<USER_REQUEST>Check bridge</USER_REQUEST>',
      },
      { ANTIGRAVITY_PET_PORT: String(port) },
    );
    assert.equal(preInv.code, 0);
    assert.deepEqual(JSON.parse(preInv.stdout.trim()), {});
    assert.equal(srv.getPublicState().lastPrompt, 'Check bridge');

    srv.updateSettings({ gateMode: 'all' });

    const preToolPromise = runBridge(
      'PreToolUse',
      {
        conversationId: 'live-conv',
        toolCall: { id: 'bt1', name: 'edit_file', args: { Path: 'app.js' } },
      },
      { ANTIGRAVITY_PET_PORT: String(port) },
    );

    await new Promise((r) => setTimeout(r, 120));
    const state = srv.getPublicState();
    assert.equal(state.pendingApprovals.length, 1);
    srv.resolveApproval(state.pendingApprovals[0].id, 'allow');

    const preToolRes = await preToolPromise;
    assert.equal(preToolRes.code, 0);
    assert.deepEqual(JSON.parse(preToolRes.stdout.trim()), { decision: 'allow' });
  } finally {
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
