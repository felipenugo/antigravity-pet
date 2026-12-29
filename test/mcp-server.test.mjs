import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createPetServer } from '../src/main/server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mcpServerPath = path.resolve(__dirname, '../mcp/server.mjs');

function createClient(env) {
  const child = spawn(process.execPath, [mcpServerPath], {
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const pending = new Map();
  let nextId = 1;
  const rl = readline.createInterface({ input: child.stdout });
  rl.on('line', (line) => {
    const msg = JSON.parse(line);
    const entry = pending.get(msg.id);
    if (entry) {
      pending.delete(msg.id);
      entry.resolve(msg);
    }
  });
  return {
    request(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
    close() {
      child.kill();
    },
  };
}

test('MCP server exposes sidebar/aux_pane entrypoints, HTML resource, and live controls', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agypet-mcp-test-'));
  const srv = createPetServer({
    port: 0,
    configPath: path.join(dir, 'config.json'),
    tokenPath: path.join(dir, 'token'),
  });
  const port = await srv.start();
  const client = createClient({
    ANTIGRAVITY_PET_PORT: String(port),
    ANTIGRAVITY_PET_HOME: dir,
  });

  try {
    const init = await client.request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0' },
    });
    assert.equal(init.result.serverInfo.name, 'antigravity-pet');
    assert.ok(init.result.capabilities.resources);
    assert.ok(init.result.capabilities.tools);

    const tools = await client.request('tools/list');
    const openTool = tools.result.tools.find((t) => t.name === 'open_pet_control');
    assert.ok(openTool);
    assert.equal(openTool._meta.ui.resourceUri, 'ui://antigravity-pet/panel.html');
    const types = openTool._meta['com.google.antigravity/ui'].entrypoints.map((e) => e.type);
    assert.ok(types.includes('global'));
    assert.ok(types.includes('aux_pane'));

    const resRead = await client.request('resources/read', { uri: 'ui://antigravity-pet/panel.html' });
    assert.equal(resRead.result.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.ok(resRead.result.contents[0].text.includes('<!doctype html>'));

    const status = await client.request('tools/call', { name: 'pet_status', arguments: {} });
    assert.equal(status.result.structuredContent.online, true);

    const cfg = await client.request('tools/call', {
      name: 'pet_configure',
      arguments: { petId: 'nova', gateMode: 'smart' },
    });
    assert.equal(cfg.result.structuredContent.state.settings.petId, 'nova');
    assert.equal(cfg.result.structuredContent.state.settings.gateMode, 'smart');
  } finally {
    client.close();
    await srv.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
