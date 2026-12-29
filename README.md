# Antigravity Pet

[![CI](https://github.com/felipenugo/antigravity-pet/actions/workflows/ci.yml/badge.svg)](https://github.com/felipenugo/antigravity-pet/actions/workflows/ci.yml)

A calm floating pixel-art companion for Google Antigravity.

It sits next to Codex's pet, stays quiet while idle, and lets you check progress, approve or deny tool calls, read replies, and queue follow-ups without bringing Antigravity back to the front.

<p align="center">
  <img src="./docs/assets/preview-panel.png" alt="Antigravity Pet panel" width="300" />
  &nbsp;&nbsp;
  <img src="./docs/assets/preview-studio.png" alt="2D Design Studio" width="520" />
</p>

## Install

```bash
npx -y github:felipenugo/antigravity-pet
```

Or via Antigravity CLI:

```bash
agy plugin install https://github.com/felipenugo/antigravity-pet
```

<details>
<summary>Other install options</summary>

**Windows (PowerShell):**

```powershell
iex "& { $(irm https://raw.githubusercontent.com/felipenugo/antigravity-pet/main/scripts/install.ps1) }"
```

**macOS / Linux:**

```bash
git clone https://github.com/felipenugo/antigravity-pet.git
cd antigravity-pet
bash ./scripts/install.sh
```

</details>

## Usage

| Action                                  | Shortcut / Gesture                                |
| --------------------------------------- | ------------------------------------------------- |
| Show or hide the pet                    | `Alt+Shift+A` (configurable)                      |
| Toggle from Antigravity                 | `/pet` or open **Antigravity Pet** in the sidebar |
| Focus Antigravity                       | Click the pet                                     |
| Quick actions (Comic chat, Mute, Panel) | Hover the pet                                     |
| Move                                    | Drag anywhere on screen                           |
| Quick menu                              | Right-click the pet or tray icon                  |

### Approval gates

- **`Auto`** _(default)_ — observe only, never blocks tool calls.
- **`Smart`** — lets read-only tools run and asks on the pet for commands and file edits.
- **`All`** — asks for every tool until allowed for the session.

If the pet isn't running, hooks return `{"decision":"allow"}` immediately so Antigravity keeps working. Sandbox denials inside Antigravity stay enforced in the main app.

## Pets

Three built-in pixel pets are included: **Astro-Neko**, **Nova Fox**, and **Byte Owl**.

Any Codex spritesheet in `~/.codex/pets/` or custom pet in `~/.antigravity-pet/pets/` (`pet.json` + `.png`/`.webp`/`.gif`) shows up automatically in the companion picker and tray menu.

To preview or tweak the 48×48 Google / Gemini / Antigravity concepts (**Gravita**, **Geminyx**, **Aero-A**) against a Codex reference:

```bash
npm run studio
```

## Security & footprint

- Listens on `127.0.0.1:47821` only, authenticated with a random 256-bit token at `~/.antigravity-pet/token` (`0600`).
- Rejects non-loopback `Host` headers, cross-origin `OPTIONS` requests, invalid approval actions, and non-loopback `lsEnv` addresses.
- Sandboxed Electron renderers with strict CSP and blocked navigation.
- Hardware acceleration disabled and the control panel window is created lazily and destroyed 45s after hiding to keep idle RAM low.
- Pet animations sleep on `setTimeout` when idle and only use `requestAnimationFrame` during short transitions.
- See [SECURITY.md](SECURITY.md) for the full threat model and vulnerability reporting.

## Development

End-user installation only requires Node.js (zero Bun dependency at install or runtime). Development uses [Bun](https://bun.sh) for bundling, linting, formatting, and type-checking:

```bash
npm run build            # bundle MCP App (Bun.build) & generate tray icon
npm run validate-plugin  # strict Google Antigravity plugin & Marketplace check
npm run check            # syntax, plugin validation, bun lint, bun fmt --check, bun --check
npm run typecheck        # bun --check (strict checkJs)
npm run lint             # bun lint
npm run format           # bun fmt
npm test                 # unit, hook, settings, catalog & MCP tests (Node.js)
```

### Project layout

```text
bin/          CLI & zero-clone npx installer
mcp/          Shipped MCP stdio server + prebuilt app.html
scripts/      Runtime hook bridge & install scripts (install.ps1 / install.sh)
skills/       Native Antigravity skills (/pet)
src/main/     Electron main process, local HTTP/SSE bridge, tray, settings, demo
src/renderer/ Per-window UIs (pet/, panel/, chat/) and shared/ helpers
src/mcp-app/  Sidebar MCP App source bundled into mcp/app.html
tools/        Dev-only build, check, validator & 2D Design Studio
test/         Node-only unit & integration tests
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

MIT © [felipenugo](https://github.com/felipenugo)
