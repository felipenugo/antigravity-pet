#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const pluginTarget = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'antigravity-pet');
const dataDir = process.env.ANTIGRAVITY_PET_HOME || path.join(os.homedir(), '.antigravity-pet');
const persistentAppDir = process.env.ANTIGRAVITY_PET_DIR || path.join(dataDir, 'app');
const REPO_URL_RE = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(\.git)?$/;
const REPO_URL = process.env.ANTIGRAVITY_PET_REPO || 'https://github.com/felipenugo/antigravity-pet.git';
const port = Number(process.env.ANTIGRAVITY_PET_PORT || 47821);
const apiBase = `http://127.0.0.1:${port}`;

// Root-level plugin entries copied into ~/.gemini/config/plugins/antigravity-pet.
const PLUGIN_ENTRIES = [
  'plugin.json',
  'README.md',
  'LICENSE',
  'hooks.json',
  'mcp_config.json',
  'assets/logo.svg',
  'scripts/hook-bridge.mjs',
  'mcp',
  'skills',
];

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

function removeStaleInDir(srcDir, destDir) {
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
      removeStaleInDir(srcPath, destPath);
    }
  }
}

function installPluginFrom(sourceRoot) {
  fs.mkdirSync(pluginTarget, { recursive: true });
  for (const rel of PLUGIN_ENTRIES) {
    const src = path.join(sourceRoot, rel);
    const dest = path.join(pluginTarget, rel);
    if (!fs.existsSync(src)) continue;
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
      copyDirRecursive(src, dest);
      removeStaleInDir(src, dest);
    } else {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
    }
  }
}

function getElectronExecutable(appRoot = repoRoot) {
  const distDir = path.join(appRoot, 'node_modules', 'electron', 'dist');
  const rel =
    process.platform === 'win32'
      ? 'electron.exe'
      : process.platform === 'darwin'
        ? 'Electron.app/Contents/MacOS/Electron'
        : 'electron';
  const candidate = path.join(distDir, rel);
  return fs.existsSync(candidate) ? candidate : null;
}

function saveInstallInfo(appRoot = repoRoot) {
  const electronPath = getElectronExecutable(appRoot);
  if (!electronPath) return;
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    path.join(dataDir, 'install.json'),
    JSON.stringify({ electronPath, appPath: appRoot, updatedAt: Date.now() }, null, 2),
    'utf8',
  );
}

function isEphemeralNpxDir(dir) {
  return /[\\/]_npx[\\/]|[\\/]npm-cache[\\/]/i.test(dir);
}

function runSync(cmd, args, cwd, useShell = false) {
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: useShell,
  });
  return res.status === 0;
}

function ensureElectronBinary(appRoot) {
  if (getElectronExecutable(appRoot)) return true;
  const installJs = path.join(appRoot, 'node_modules', 'electron', 'install.js');
  if (fs.existsSync(installJs)) {
    spawnSync(process.execPath, [installJs], { cwd: appRoot, stdio: 'inherit' });
  }
  if (getElectronExecutable(appRoot)) return true;

  // Fallback for Windows + Node 24/26 where extract-zip may exit before finishing.
  if (process.platform === 'win32') {
    const ps = [
      `$zip = Get-ChildItem -Recurse -Path "$env:LOCALAPPDATA\\electron\\Cache" -Filter "electron-*-win32-*.zip" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1`,
      `if (-not $zip) { exit 1 }`,
      `Remove-Item -Recurse -Force "node_modules\\electron\\dist" -ErrorAction SilentlyContinue`,
      `Expand-Archive -Path $zip.FullName -DestinationPath "node_modules\\electron\\dist" -Force`,
      `Set-Content -Path "node_modules\\electron\\path.txt" -Value "electron.exe" -NoNewline`,
    ].join('; ');
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      cwd: appRoot,
      stdio: 'inherit',
    });
  }
  return Boolean(getElectronExecutable(appRoot));
}

async function cmdInstall(appRoot = repoRoot) {
  installPluginFrom(appRoot);
  saveInstallInfo(appRoot);
  console.log(`Installed Antigravity Pet plugin to: ${pluginTarget}`);
  console.log('Includes: lifecycle hooks, sidebar/side-pane MCP App, and /pet command.');
}

async function cmdSetup(extraArgs = []) {
  const noStart = extraArgs.includes('--no-start');
  let appRoot = repoRoot;

  if (isEphemeralNpxDir(repoRoot)) {
    if (!REPO_URL_RE.test(REPO_URL)) {
      console.error(`Invalid ANTIGRAVITY_PET_REPO URL: ${REPO_URL}`);
      process.exit(1);
    }
    console.log(`Setting up persistent copy in ${persistentAppDir}…`);
    if (fs.existsSync(path.join(persistentAppDir, '.git'))) {
      runSync('git', ['-C', persistentAppDir, 'pull', '--ff-only'], persistentAppDir, false);
    } else {
      fs.mkdirSync(path.dirname(persistentAppDir), { recursive: true });
      if (!runSync('git', ['clone', REPO_URL, persistentAppDir], dataDir, false)) {
        console.error(`Failed to clone ${REPO_URL}. Make sure git is installed.`);
        process.exit(1);
      }
    }
    appRoot = persistentAppDir;
  }

  if (!getElectronExecutable(appRoot)) {
    console.log('Installing dependencies…');
    if (!runSync('npm', ['install', '--omit=dev', '--no-fund', '--no-audit'], appRoot, process.platform === 'win32')) {
      console.error('npm install failed.');
      process.exit(1);
    }
    if (!ensureElectronBinary(appRoot)) {
      console.error('Could not download Electron binary. Check your connection or proxy settings.');
      process.exit(1);
    }
  }

  const trayIcon = path.join(appRoot, 'assets', 'tray-icon.png');
  const genScript = path.join(appRoot, 'tools', 'gen-tray-icon.mjs');
  if (!fs.existsSync(trayIcon) && fs.existsSync(genScript)) {
    spawnSync(process.execPath, [genScript], {
      cwd: appRoot,
      stdio: 'inherit',
    });
  }

  await cmdInstall(appRoot);

  if (!noStart) {
    try {
      const health = await fetch(`${apiBase}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (health.ok) await stopRunningPet({ restart: true });
    } catch {
      // daemon not running
    }
    await cmdStart(['--detached'], appRoot);
  }
  console.log('Ready! Press Alt+Shift+A anytime to show/hide, or type /pet inside Antigravity.');
}

async function cmdUninstall(extraArgs = []) {
  const purge = extraArgs.includes('--purge');
  if (fs.existsSync(pluginTarget)) {
    fs.rmSync(pluginTarget, { recursive: true, force: true });
    console.log(`Removed plugin from: ${pluginTarget}`);
  } else {
    console.log(`Plugin not installed at: ${pluginTarget}`);
  }
  if (purge) {
    if (fs.existsSync(persistentAppDir)) {
      fs.rmSync(persistentAppDir, { recursive: true, force: true });
      console.log(`Removed app copy from: ${persistentAppDir}`);
    }
    const installJson = path.join(dataDir, 'install.json');
    if (fs.existsSync(installJson)) {
      fs.rmSync(installJson, { force: true });
      console.log(`Removed install info: ${installJson}`);
    }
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

async function stopRunningPet({ restart = true } = {}) {
  try {
    await fetch(`${apiBase}/api/quit`, {
      method: 'POST',
      headers: authHeaders(true),
      body: JSON.stringify({ restart }),
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    return;
  }
  const deadline = Date.now() + 2500;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 200));
    try {
      await fetch(`${apiBase}/api/health`, { signal: AbortSignal.timeout(400) });
    } catch {
      await new Promise((r) => setTimeout(r, 600));
      return;
    }
  }
}

async function cmdRestart(extraArgs = [], appRoot = repoRoot) {
  await stopRunningPet({ restart: true });
  await cmdStart(['--detached', ...extraArgs], appRoot);
}

async function cmdStart(extraArgs = [], appRoot = repoRoot) {
  const electronExe = getElectronExecutable(appRoot);
  if (!electronExe) {
    console.error('Electron binary not found. Run `npm install` (or `npx -y github:felipenugo/antigravity-pet`).');
    process.exit(1);
  }
  saveInstallInfo(appRoot);
  const detached = extraArgs.includes('--detached');
  const childArgs = [appRoot, ...extraArgs.filter((a) => a !== '--detached')];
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
  npx -y github:felipenugo/antigravity-pet   Zero-clone install & launch
  antigravity-pet <command>

Commands:
  setup [--no-start]            Install deps, register plugin, and launch pet
  start [--demo] [--detached]   Launch the floating desktop companion
  restart                       Gracefully restart the running floating companion
  show | hide | toggle          Control floating pet visibility
  install                       Install/update plugin in ~/.gemini/config/plugins/antigravity-pet
  uninstall [--purge]           Remove the installed plugin (--purge also removes ~/.antigravity-pet/app)
  status                        Show plugin installation and live pet status
  demo                          Trigger an interactive demo on the running pet
  help                          Show this help message
`);
}

const [, , command, ...rest] = process.argv;

if (!command) {
  // Running `npx -y github:felipenugo/antigravity-pet` with no args sets up & launches automatically.
  if (isEphemeralNpxDir(repoRoot)) {
    await cmdSetup(rest);
  } else {
    cmdHelp();
  }
  process.exit(0);
}

switch (command) {
  case 'setup':
    await cmdSetup(rest);
    break;
  case 'install':
    await cmdInstall();
    break;
  case 'uninstall':
    await cmdUninstall(rest);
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
  case 'restart':
    await cmdRestart(rest);
    break;
  case 'help':
  case '--help':
  case '-h':
  default:
    cmdHelp();
    break;
}
