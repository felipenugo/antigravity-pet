import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir } from './paths.mjs';

const TOKEN_RE = /^[a-f0-9]{64}$/;

/**
 * Load the per-user API token, creating it on first run.
 * Every non-health endpoint of the local bridge requires it, so random web pages
 * (CSRF / DNS rebinding) can never approve tools or inject prompts.
 */
export function loadOrCreateToken(tokenPath) {
  try {
    const existing = fs.readFileSync(tokenPath, 'utf8').trim();
    if (TOKEN_RE.test(existing)) return existing;
  } catch {
    // fall through and create
  }
  const token = crypto.randomBytes(32).toString('hex');
  ensureDir(path.dirname(tokenPath));
  fs.writeFileSync(tokenPath, token, { encoding: 'utf8', mode: 0o600 });
  return token;
}

export function readToken(tokenPath) {
  try {
    const value = fs.readFileSync(tokenPath, 'utf8').trim();
    return TOKEN_RE.test(value) ? value : '';
  } catch {
    return '';
  }
}

export function tokensEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Extract a token from `Authorization: Bearer`, `x-pet-token`, or (SSE only) `?token=`. */
export function extractToken(req, url, { allowQuery = false } = {}) {
  const auth = req.headers.authorization || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  const header = req.headers['x-pet-token'];
  if (typeof header === 'string' && header) return header.trim();
  if (allowQuery) return url.searchParams.get('token') || '';
  return '';
}

/** Block DNS-rebinding: only accept requests addressed to loopback hostnames. */
export function isAllowedHost(hostHeader, port) {
  if (!hostHeader) return true; // non-browser clients (curl, node fetch) may omit it
  const allowed = new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]);
  return allowed.has(String(hostHeader).toLowerCase());
}
