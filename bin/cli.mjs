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
const port = Number(process.env.ANTIGRAVITY_PET_PORT || 47821);
const apiBase = `http://127.0.0.1:${port}`;

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function getElectronExecutable() {
  const electronPkgDir = path.join(repoRoot, 'node_modules', 'electron');
  const distDir = path.join(electronPkgDir, 'dist');
  const rel =
    process.platform === 'win32'
      ? 'electron.exe'
      : process.platform === 'darwin'
        ? 'Electron.app/Contents/MacOS/Electron'
        : 'electron';
  const candidate = path.join(distDir, rel);
  if (fs.existsSync(candidate)) return candidate;
  return null;
}

async function cmdInstall() {
  if (fs.existsSync(pluginTarget)) {
    fs.rmSync(pluginTarget, { recursive: true, force: true });
  }
  copyDirRecursive(pluginSrc, pluginTarget);
  console.log(`Installed Antigravity Pet plugin to: ${pluginTarget}`);
  console.log('Antigravity will pick up hooks.json automatically on the next turn or restart.');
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
  console.log(`Plugin installed: ${installed ? 'yes' : 'no'} (${pluginTarget})`);
  try {
    const health = await (await fetch(`${apiBase}/api/health`, { signal: AbortSignal.timeout(1500) })).json();
    const state = await (await fetch(`${apiBase}/api/state`, { signal: AbortSignal.timeout(1500) })).json();
    console.log(`Pet daemon: running (${apiBase}) v${health.version}`);
    console.log(`Status: ${state.status} — ${state.statusText}`);
    console.log(`Skin: ${state.skin} | Gate Mode: ${state.gateMode} | Muted: ${state.muted}`);
  } catch {
    console.log(`Pet daemon: offline (${apiBase})`);
  }
}

async function cmdDemo() {
  try {
    const res = await fetch(`${apiBase}/api/demo`, { method: 'POST', signal: AbortSignal.timeout(2000) });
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
    console.error(
      'Electron binary not found in node_modules/electron/dist. Run `npm install` (or `node node_modules/electron/install.js`).',
    );
    process.exit(1);
  }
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
  console.log(`Antigravity Pet CLI

Usage:
  antigravity-pet <command>

Commands:
  start [--demo] [--detached]   Launch the floating desktop companion
  install                       Install the native plugin into ~/.gemini/config/plugins/antigravity-pet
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
