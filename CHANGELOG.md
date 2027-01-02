# Changelog

All notable changes to **Antigravity Pet** are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [2.10.0] - 2027-01-02

### Added

- **Quick-chat quota & error UX:** when sending a message while out of credits/tokens (or when Antigravity silently fails to start a new chat), the comic speech bubble now briefly shows `Thinking…` and then displays a clear coral-tinted error message with an **Open Antigravity** button instead of doing nothing.
- **API & hook quota detection:** `createConversation()` parses HTTP 429 / `RESOURCE_EXHAUSTED` / quota error bodies (`mode: 'error'`), `Stop` hooks recognize quota/credit/rate-limit termination reasons with friendly messages, and `scheduleQuickChatCheck()` catches pet-initiated chats that drop immediately to `RUN_STATE_IDLE` with no reply.
- **Agent-friendly GitHub governance:** added `.github/CODEOWNERS` and configured a GitHub Repository Ruleset on `main` requiring PRs, Conventional PR titles, CI/test matrix, and CodeQL checks (with admin emergency bypass).

### Fixed

- **Reliable `antigravity-pet restart`:** added a brief settle delay after `/api/health` stops responding in `stopRunningPet()` so Electron finishes releasing its single-instance lock before the new process launches.

## [2.9.2] - 2026-12-29

### Added

- **GitHub release & dependency automation:** added `.github/workflows/release.yml` (verifies tag matches `package.json`/`plugin.json`, runs build/check/audit/tests, and publishes a GitHub Release with generated notes) and `.github/dependabot.yml` (weekly npm & GitHub Actions updates).
- Added CI status badge to `README.md` and `src/mcp-app/panel.js` version-sync verification to `tools/validate-plugin.mjs`.

### Changed

- **Hardened CI pipeline (`.github/workflows/ci.yml`):** added least-privilege `permissions: contents: read`, `concurrency` cancellation, `timeout-minutes: 5`, committed bundle freshness check (`git diff --exit-code mcp/app.html`), `npm audit --omit=dev --audit-level=high`, and Node 20 + 22 coverage.
- Updated `.github/PULL_REQUEST_TEMPLATE.md` for the `src/mcp-app/` layout and strict plugin checks.

### Fixed

- **Eliminated flaky Windows CI test:** replaced hardcoded `120ms` sleep in `test/hook-bridge.test.mjs` with bounded polling so slower CI runners never fail waiting for the spawned hook bridge.

## [2.9.1] - 2026-12-29

### Fixed

- **Recover stuck `thinking` / `working` sessions:** the 25s heartbeat now calls `reconcileStaleSessions()` to query Antigravity's `GetConversation` API after 45s of inactivity (or reset to `idle` after 5 minutes when the API is unavailable) whenever a `Stop` hook is missed, leaving actively running turns and pending approvals untouched.
- **Clean daemon upgrades & restarts:** added authenticated `POST /api/quit` (preserving auto-launch when `restart: true`) and `antigravity-pet restart`, and updated `setup` / `npx` to gracefully restart an already-running pet daemon so older processes never keep trying to load moved renderer paths.

## [2.9.0] - 2026-12-29

### Changed

- **Cleaner project layout:** separated dev-only tooling and the 2D Design Studio into `tools/` (keeping `scripts/` strictly for `hook-bridge.mjs` and public install scripts `install.ps1`/`install.sh`), moved MCP App source to `src/mcp-app/panel.js`, and organized `src/renderer/` into `shared/`, `pet/`, `panel/`, and `chat/`.
- **Modularized renderer & main process:** split `pixel-art.js` into `src/renderer/pet/sprites.js` (loaded by both pet & panel thumbnails) and `src/renderer/pet/renderer.js` (animation/action engine), and extracted `src/main/settings.mjs`, `src/main/demo.mjs`, and `src/main/tray.mjs` out of `server.mjs` and `main.mjs`.
- Updated `CONTRIBUTING.md` and `README.md` with accurate structure maps and Bun dev commands, and added unit tests for `normalizeSettings` in `test/settings.test.mjs`.

### Fixed

- **Non-Bun install scripts:** updated `scripts/install.ps1` and `scripts/install.sh` to run `npm install --omit=dev --no-fund --no-audit` and skip `npm run build` (using committed prebuilt `mcp/app.html` and `assets/tray-icon.png`).
- **Bun typecheck script shadowing:** switched `package.json` `check` and `typecheck` scripts to `bun --check` so `npm run check` invokes Bun's typechecker directly once instead of recursing through the `"check"` script.
- Cleared all remaining `bun lint` warnings (`0 errors, 0 warnings`).

## [2.8.1] - 2026-12-29

### Fixed

- **Zero npm vulnerabilities & cleaner install:** upgraded `electron` from `35.7.5` to `45.8.2` (removes 59 transitive deps, eliminates `boolean@3.2.0` deprecation and both high-severity CVEs in `electron`/`extract-zip` → `found 0 vulnerabilities`).
- Added explicit `"files"` allowlist in `package.json` (removes `npm warn gitignore-fallback No .npmignore file found`).
- Passed `--no-fund --no-audit` during `npx` setup in `bin/cli.mjs`.
- Verified cleanly with Google's official `agy plugin validate --strict .` (`agy 1.6.5` — `✔ Validation passed`).

## [2.8.0] - 2026-12-29

### Added

- **Google Antigravity Marketplace readiness:** added `SECURITY.md`, zero-dependency `scripts/validate-plugin.mjs` (`npm run validate-plugin`), `homepage` in `plugin.json`, ~10% transparent safe margin & border on `assets/logo.svg`, and `README.md`/`LICENSE` in installed plugin bundle.
- **`uninstall --purge`** in `bin/cli.mjs` to cleanly remove `~/.antigravity-pet/app` and `install.json` alongside the plugin folder.

### Changed

- **Bun dev toolchain:** adopted Bun (`bun build`, `bun lint`, `bun fmt`, and typechecking) for development and CI while keeping end-user installation and runtime 100% Node-only with zero external dependencies.
- Hardened `maybeAutoLaunch()` in `scripts/hook-bridge.mjs` to verify the `electron` binary name and `package.json` before spawning, cleaned up `skills/*/SKILL.md` frontmatter, and added offline setup hint inside the MCP App control center.

## [2.7.0] - 2026-12-29

### Added

- **Flying animation while dragging:** Byte Owl flaps wide wings with air puffs, Astro-Neko fires mini-jetpack thrusters, and Nova Fox glides with a fluttering scarf and stardust trail, accompanied by a smaller airborne ground shadow.
- **TypeScript `checkJs` + Biome:** added `tsconfig.json`, `src/types.d.ts`, and `biome.json` (`npm run typecheck`, `npm run lint`, `npm run format`), integrated into `npm run check` and GitHub Actions CI with zero build step and zero runtime overhead.

### Fixed

- **Zero-drift drag on Windows DPI scaling:** replaced incremental renderer `screenX/screenY` deltas with `screen.getCursorScreenPoint()` absolute grab-offset tracking in Electron main process so the pet stays locked under the cursor.
- **Removed greenish hover tint:** deleted `#pet-hit:hover` background rectangle behind the pet sprite.

## [2.6.1] - 2026-12-29

### Fixed

- **Honest idle-tab composer UX:** replaced the misleading text input on idle existing conversations (where Antigravity's `ConversationService` does not expose a message-injection RPC) with clear **Continue in Antigravity** and **+ New chat** buttons.
- **Comic bubble placeholder clarity:** clearly indicates whether sending will start a new chat, queue onto an active turn, or ask a new question.

## [2.6.0] - 2026-12-29

### Added

- **Comic speech bubble quick chat (`chatWin`):** clicking the hover dock's chat icon opens a compact comic speech bubble right above/below the pet (with a directional tail pointing at it) where you can type directly and read live replies, typing dots, and inline Allow/Deny controls without opening the full panel.
- **Lively hover animations:** Astro-Neko, Nova Fox, and Byte Owl perk up, wave, bounce briefly, and sparkle when hovered while returning to 0% CPU calm idle immediately on unhover.
- **Panel session bar (`+` & chat browser):** added `+` New Chat and browse buttons powered by `GET /api/conversations` (`ListConversations`) and `POST /api/sessions/select`.

### Fixed

- **Idle tab messaging safety:** `POST /api/followup` no longer silently redirects a message for an existing idle conversation (e.g. `OFF TOPIC`) into a brand-new chat; it returns `mode: 'open_in_app'` so the panel clearly copies & opens Antigravity instead.
- **Cold-open blank panel flash & heartbeat DOM thrashing:** panel now fetches `/api/state` immediately on boot and memoizes tab/response/activity signatures across 25 s SSE heartbeats; `#response-card` now flex-fills available height.

### Changed

- **Internal architecture & dead-code audit:** extracted `src/main/antigravity-api.mjs` and shared `src/renderer/markdown.js`, unified lazy popup creation in `src/main/main.mjs`, removed unused `readToken` in `src/main/auth.mjs`, avoided scanning unrelated pet directories in `src/main/pet-catalog.mjs`, wired `ackSession` properly, normalized `sound.js` to LF, and cleaned up stale version fallbacks and `EventSource` unload leaks.

## [2.5.0] - 2026-12-29

### Fixed

- **Windows click-to-focus bug:** removed `SwitchToThisWindow` (which minimized/deactivated Antigravity when already foreground) and replaced it with safe `GetForegroundWindow` + `AttachThreadInput` + `BringWindowToTop` + `SetForegroundWindow`.
- **Quick New Chat end-to-end:** seeded in-memory Language Server credentials via `initialLsEnv` and `POST /api/ls-env` (synced from `mcp/server.mjs`), omitted `outside-of-project`, retried once without `projectId` on failure, and fixed the lazy `panelWin` cold-open mode race via `initialMode` + top-level `onPanelMode`.

### Changed

- **Expressive pixel-art animations:** replaced the generic `#status-dot` circle with handcrafted pixel-art action props and 4-frame animations across Astro-Neko, Nova Fox, and Byte Owl — holographic typing mini-terminal when `working`, pixel thought cloud + pulsing Gemini star when `thinking`, bobbing amber `!` badge on `approval`, victory pose + unread sparkle on `done`, pixel sweat-drop on `error`, and crisp pixel `zZ` on `sleeping` — keeping `idle` calm and low-power.
- **Hover dock Mute toggle:** replaced the Approval Gate dock icon with a 1-click Mute / Unmute Chimes speaker button.

## [2.4.0] - 2026-12-29

### Added

- **Hover quick-action dock:** hovering the pet reveals 3 icon-only buttons underneath (New Chat, Approval Gate toggle, Open Panel) with dynamic Windows `setShape()` hit-testing so unhovered areas stay click-through.
- **Quick New Chat flow:** `POST /api/new-chat` always starts a new Antigravity conversation (even while another session is busy), falling back to clipboard + focus when offline; panel opens directly into a focused New Chat composer mode.

### Changed

- **Click pet to focus Antigravity:** single-clicking the pet now restores and focuses Antigravity immediately, matching Codex Pet's interaction model.

## [2.3.0] - 2026-12-29

### Fixed

- Eliminated the Windows 11 white `Pet` title bar on the floating overlay (`type: 'toolbar'`, `roundedCorners: false`, `backgroundMaterial: 'none'`, `setShape`, empty `<title>`, popup menu without `{ window: petWin }`, and `app.disableHardwareAcceleration()`).

### Changed

- **Lower idle RAM & CPU:** lazy `panelWin` creation with 45 s auto-destroy on hide, disabled GPU process, V8 `--max-old-space-size=64`, and low-power `setTimeout` rendering while idle (uses `requestAnimationFrame` only for brief bursts).
- **Redesigned Control Panel (`344×468`):** layered dark surfaces, inline SVG icons, main view vs. settings view, hero approval card, clickable shortcut pills, pill composer, and clean empty state.
- **Security hardening:** loopback-only `lsEnv.address`, strict `resolveApproval` action enum (`400` on invalid), strict accelerator regex, `sandbox: true` + navigation lockdown on Electron windows, tightened CSP, `electron` binary validation in `mcp/server.mjs`, `shell: false` for `git` and `REPO_URL` allowlist in `bin/cli.mjs`, and CSP/Referrer headers on JSON responses.
- Rewrote `README.md` in a concise developer voice with `# Antigravity Pet` title.

## [2.2.0] - 2026-12-29

### Added

- Root-level Antigravity plugin layout (`plugin.json`, `hooks.json`, `mcp_config.json`, `mcp/`, `skills/`, `scripts/hook-bridge.mjs`, `assets/logo.svg`) enabling direct installation via `agy plugin install https://github.com/felipenugo/antigravity-pet`.
- Zero-clone installer command `npx -y github:felipenugo/antigravity-pet` (`cmdSetup` in `bin/cli.mjs`) that sets up a persistent copy in `~/.antigravity-pet/app`, registers the plugin, and launches the floating pet.
- Official `$schema` and `suggestedPrompts` in `plugin.json`.

### Changed

- Rewrote `README.md` into a concise, visual, `better-claude`-inspired layout focused on zero-clone install commands and clean feature tables.

## [2.1.0] - 2026-12-29

### Added

- **2D Design Studio** (`design-studio/` + `npm run studio` on `http://127.0.0.1:47890`) featuring 3 original 48×48 Google/Gemini/Antigravity pixel-art concepts (**Gravita**, **Geminyx**, and **Aero-A**), Codex side-by-side scale reference, backdrop switcher, calm/lively cadence toggle, all 11 poses strip, and PNG spritesheet export.
- Open-source repository structure: verified preview screenshots in `docs/assets/`, `CONTRIBUTING.md`, `CHANGELOG.md`, GitHub issue templates, and PR template.

### Fixed

- In-place plugin installation in `bin/cli.mjs` no longer fails with `EPERM` on Windows when Antigravity holds an open handle to the active MCP server directory.

## [2.0.3] - 2026-12-29

### Fixed

- Cleared unread session dot on `petWin` when opening the panel (`ackAll`) or switching session tabs (`POST /api/sessions/:id/ack`).
- Prevented `.skin-row` DOM thrashing on SSE ticks (thumbnails built once; only `.active` toggles).
- Fixed panel toggle bounce right after `blur` auto-hide (`250ms` guard).
- Made System Tray tooltip dynamically reflect the configured global shortcut.
- Added `safeFetchJson` error handling + toast feedback across all panel actions and disabled approval buttons on click to prevent duplicate submits.
- Added legacy v1 skin migrations (`astroneko → astro`, `lumi → nova`, `ghosty → bit`), dynamic `package.json` version reading, and strict `.snapshots/*.png` filename validation.
- Fixed MCP `pet_toggle` offline launch race by polling `/api/health` for up to 3 s before returning snapshot; read MCP `serverInfo.version` from `plugin.json`.
- Improved Windows window activation in `window-focus.mjs` (`SwitchToThisWindow` + 6 s timeout).
- Polished pet pointer UX (`4px` cumulative drag threshold, `210ms` click debounce canceled on `dblclick`, and catalog refresh on SSE reconnect).
- Added `design-studio/` to `scripts/check.mjs` and expanded regression tests (15/15 passing).

## [2.0.2] - 2026-12-29

### Fixed

- Added `flex-shrink: 0` to panel header, session tabs, approval card, and controls so multi-session tabs never compress vertically.

## [2.0.1] - 2026-12-29

### Fixed

- Auto-open `panelWin` when interactive demo triggers a simulated approval card.

## [2.0.0] - 2026-12-29

### Added

- Two-window Electron architecture: tight `104×104` `petWin` (`thickFrame: false`, `focusable: false`, draggable to `y = 0`) and separate `360×516` frosted `panelWin`.
- Calm 32×32 pixel-art pets (**Astro-Neko**, **Nova Fox**, **Byte Owl**) + automatic discovery of Codex v1/v2 spritesheets in `~/.codex/pets/` and `~/.antigravity-pet/pets/`.
- Global keyboard shortcut (`Alt+Shift+A`, configurable to `Ctrl+Alt+P`, `Alt+Shift+P`, or Off).
- Native Antigravity MCP App sidebar/side-pane control center (`plugin/mcp/app.html` + `plugin/mcp/server.mjs`) and `/pet` slash command.
- Local security hardening: per-user 256-bit Bearer token, loopback `Host` header check, no wildcard CORS (`OPTIONS` → `403`), path-traversal guard on spritesheets, multi-session state aggregation, argument shrinking, and atomic config writes.
- GitHub Actions CI matrix (`ubuntu`, `windows`, `macos`), `.editorconfig`, `.gitattributes`, and syntax check script.

## [1.0.1] - 2026-12-29

### Fixed

- Explicit `{"decision":"allow"}` returned on `PreToolUse` passthrough and fail-open paths (fixing Antigravity treating `{}` as deny).

## [1.0.0] - 2026-12-29

### Added

- Initial release: local bridge server, Antigravity lifecycle hooks, transparent floating Electron overlay, CLI, and Windows/macOS/Linux one-command installers.
