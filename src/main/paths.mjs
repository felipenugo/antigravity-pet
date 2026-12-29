import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Root directory for all Antigravity Pet runtime data (config, token, install info). */
export function getDataDir() {
  return process.env.ANTIGRAVITY_PET_HOME || path.join(os.homedir(), '.antigravity-pet');
}

export function getConfigPath(dataDir = getDataDir()) {
  return path.join(dataDir, 'config.json');
}

export function getTokenPath(dataDir = getDataDir()) {
  return path.join(dataDir, 'token');
}

/** Written by the Electron app on startup so hooks / MCP server know how to relaunch it. */
export function getInstallInfoPath(dataDir = getDataDir()) {
  return path.join(dataDir, 'install.json');
}

export function getCustomPetsDir(dataDir = getDataDir()) {
  return path.join(dataDir, 'pets');
}

export function getCodexPetsDir() {
  return process.env.CODEX_PETS_DIR || path.join(os.homedir(), '.codex', 'pets');
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * @param {string} file
 * @param {any} [fallback]
 * @returns {any}
 */
export function readJsonSafe(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Atomic-ish JSON write: write to a temp file then rename, so readers never see partial JSON. */
export function writeJsonAtomic(file, data) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}
