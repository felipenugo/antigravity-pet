# Security Policy

## Architecture & Threat Model

**Antigravity Pet** is a local-only desktop companion and plugin. It makes **zero external network calls**, collects **no telemetry**, and stores all runtime state under `~/.antigravity-pet/` (or `$ANTIGRAVITY_PET_HOME`).

### Local Bridge Hardening

- Listens exclusively on `127.0.0.1:47821` (never `0.0.0.0`).
- Every non-health endpoint requires a random 256-bit Bearer token stored at `~/.antigravity-pet/token` (`0600`), compared with `crypto.timingSafeEqual`.
- Validates loopback `Host` headers (`127.0.0.1`, `localhost`, `[::1]`) to mitigate DNS rebinding.
- Sends no CORS headers and rejects `OPTIONS` preflight requests with `403`.
- Adds `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`, and `Referrer-Policy: no-referrer` on JSON responses.
- Keeps Antigravity Language Server credentials (`ANTIGRAVITY_LS_ADDRESS`, `ANTIGRAVITY_CSRF_TOKEN`) in memory only and accepts loopback addresses only.

### Hook & Process Safety

- `scripts/hook-bridge.mjs` fails open with explicit `{"decision":"allow"}` for `PreToolUse` whenever the pet daemon is offline or errors occur, so tool calls are never unexpectedly blocked.
- Auto-launch (`maybeAutoLaunch` and MCP `tryLaunchPet`) strictly validates that `install.json`'s `electronPath` points to an `electron`/`electron.exe` binary and that `appPath/package.json` exists before spawning.
- Approval actions are strictly allowlisted (`allow`, `allow_session`, `deny`, `ask`); invalid values return HTTP `400`.
- Spritesheet discovery enforces canonical prefix checks and rejects path traversal (`..`).

### Electron Renderer Isolation

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `spellcheck: false` on all windows.
- Strict CSP (`default-src 'none'`, local self scripts and loopback bridge only).
- `setWindowOpenHandler` denies all popups and `will-navigate` blocks external navigation.

## Reporting a Vulnerability

Please report security issues privately via [GitHub Security Advisories](https://github.com/felipenugo/antigravity-pet/security/advisories/new) instead of opening a public issue.
