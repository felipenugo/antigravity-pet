#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const pluginSrc = path.join(repoRoot, 'plugin');
const pluginTarget = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'antigravity-pet');
const dataDir = process.env.ANTIGRAVITY_PET_HOME || path.join(os.homedir(), '.antigravity-pet');
const port = Number(process.env.ANTIGRAVITY_PET_PORT || 47821);
const apiBase = `http://127.0.0.1:${port}`;

function readToken() {
  try {
    const t = fs.readFileSync(path.join(dataDir, 'token'), 'utf8').trim();
    return /^[a-f0-9]{64}$/.test(t) ? t : '';
  } catch {
    return '';
  }
}

function authHeaders(json = false) {
  const h = { Authorization: `Bearer ${readToken()}` };
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirRecursive(srcPath, destPath);
    else fs.copyFileSync(srcPath, destPath);
  }
}

function getElectronExecutable() {
  const distDir = path.join(repoRoot, 'node_modules', 'electron', 'dist');
  const rel =
    process.platform === 'win32'
      ? 'electron.exe'
      : process.platform === 'darwin'
        ? 'Electron.app/Contents/MacOS/Electron'
        : 'electron';
  const candidate = path.join(distDir, rel);
  return fs.existsSync(candidate) ? candidate : null;
}

function saveInstallInfo() {
  const electronPath = getElectronExecutable();
  if (!electronPath) return;
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    path.join(dataDir, 'install.json'),
    JSON.stringify({ electronPath, appPath: repoRoot, updatedAt: Date.now() }, null, 2),
    'utf8',
  );
}

function removeStaleFiles(srcDir, destDir) {
  if (!fs.existsSync(destDir)) return;
  for (const entry of fs.readdirSync(destDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (!fs.existsSync(srcPath)) {
      try {
        fs.rmSync(destPath, { recursive: true, force: true });
      } catch {
        // Ignore locked files on Windows when Antigravity holds an MCP handle open.
      }
    } else if (entry.isDirectory()) {
      removeStaleFiles(srcPath, destPath);
    }
  }
}

async function cmdInstall() {
  copyDirRecursive(pluginSrc, pluginTarget);
  removeStaleFiles(pluginSrc, pluginTarget);
  saveInstallInfo();
  console.log(`Installed Antigravity Pet v2 plugin to: ${pluginTarget}`);
  console.log('Includes: lifecycle hooks, Antigravity sidebar/side-pane MCP App, and /pet command.');
}

async function cmdUninstall() {
  if (fs.existsSync(pluginTarget)) {
    fs.rmSync(pluginTarget, { recursive: true, force: true });
    console.log(`Removed plugin from: ${pluginTarget}`);
  } else {
    console.log(`Plugin not installed at: ${pluginTarget}`);
  }
}

async function cmdStatus() {
  const installed = fs.existsSync(path.join(pluginTarget, 'plugin.json'));
  const mcpBuilt = fs.existsSync(path.join(pluginTarget, 'mcp', 'app.html'));
  console.log(`Plugin installed: ${installed ? 'yes' : 'no'} (${pluginTarget})`);
  console.log(`Sidebar MCP App: ${mcpBuilt ? 'yes' : 'no'}`);
  try {
    const health = await (await fetch(`${apiBase}/api/health`, { signal: AbortSignal.timeout(1500) })).json();
    const state = await (
      await fetch(`${apiBase}/api/state`, { headers: authHeaders(), signal: AbortSignal.timeout(1500) })
    ).json();
    console.log(`Pet daemon: running (${apiBase}) v${health.version}`);
    console.log(`Status: ${state.aggregate?.status} — ${state.aggregate?.statusText}`);
    console.log(
      `Pet: ${state.settings?.petId} | Gate: ${state.settings?.gateMode} | Shortcut: ${state.settings?.shortcut || 'Off'} | Muted: ${state.settings?.muted}`,
    );
  } catch {
    console.log(`Pet daemon: offline (${apiBase})`);
  }
}

async function cmdWindow(action) {
  try {
    const res = await fetch(`${apiBase}/api/window`, {
      method: 'POST',
      headers: authHeaders(true),
      body: JSON.stringify({ action }),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    console.log(`Floating pet is now ${data.visible ? 'visible' : 'hidden'}.`);
  } catch {
    if (action === 'hide') {
      console.log('Antigravity Pet is not running.');
      return;
    }
    await cmdStart(['--detached']);
  }
}

async function cmdDemo() {
  try {
    const res = await fetch(`${apiBase}/api/demo`, {
      method: 'POST',
      headers: authHeaders(),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    console.log('Triggered interactive demo on Antigravity Pet!');
  } catch {
    console.error('Antigravity Pet is not running yet. Start it with: antigravity-pet start');
    process.exit(1);
  }
}

async function cmdStart(extraArgs = []) {
  const electronExe = getElectronExecutable();
  if (!electronExe) {
    console.error('Electron binary not found. Run `npm install` (or `node node_modules/electron/install.js`).');
    process.exit(1);
  }
  saveInstallInfo();
  const detached = extraArgs.includes('--detached');
  const childArgs = [repoRoot, ...extraArgs.filter((a) => a !== '--detached')];
  const child = spawn(electronExe, childArgs, {
    detached,
    stdio: detached ? 'ignore' : 'inherit',
    windowsHide: false,
  });
  if (detached) {
    child.unref();
    console.log(`Launched Antigravity Pet in background (PID ${child.pid}).`);
  } else {
    child.on('exit', (code) => process.exit(code ?? 0));
  }
}

function cmdHelp() {
  console.log(`Antigravity Pet v2 CLI

Usage:
  antigravity-pet <command>

Commands:
  start [--demo] [--detached]   Launch the floating desktop companion
  show | hide | toggle          Control floating pet visibility
  install                       Install plugin (hooks + MCP sidebar + /pet) to ~/.gemini/config/plugins/antigravity-pet
  uninstall                     Remove the installed plugin
  status                        Show plugin installation and live pet status
  demo                          Trigger an interactive demo on the running pet
  help                          Show this help message
`);
}

const [, , command = 'help', ...rest] = process.argv;

switch (command) {
  case 'install':
    await cmdInstall();
    break;
  case 'uninstall':
    await cmdUninstall();
    break;
  case 'status':
    await cmdStatus();
    break;
  case 'show':
  case 'hide':
  case 'toggle':
    await cmdWindow(command);
    break;
  case 'demo':
    await cmdDemo();
    break;
  case 'start':
    await cmdStart(rest);
    break;
  case 'help':
  case '--help':
  case '-h':
  default:
    cmdHelp();
    break;
}
