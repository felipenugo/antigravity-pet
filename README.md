# Antigravity Pet v2

> A **€0, open-source** calm pixel-art floating desktop companion & native **Google Antigravity** plugin — designed to sit cleanly right beside Codex's pet (even at `y = 0` at the top of your screen!), toggle from anywhere with **`Alt+Shift+A`**, live inside Antigravity's sidebar and **`/pet`** command, approve/deny tools inline, read responses with safe Markdown, and queue follow-up prompts.

![License](https://img.shields.io/badge/license-MIT-6be7ff)
![Cost](https://img.shields.io/badge/budget-%E2%82%AC0%20free-34d399)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-a78bfa)
![Version](https://img.shields.io/badge/version-2.0.0-ffcb57)

---

## What's New in v2.0.0

- **Two-window architecture (zero ghost title bar, zero giant hitbox):**
  - `petWin`: tight **`104×104`** frameless transparent window (`thickFrame: false`, `focusable: false`). Drag it all the way to **`y = 0`** right beside Codex's pet — never steals focus, never blocks your desktop, never flashes a Windows caption bar.
  - `panelWin`: separate **`360×516`** frosted-glass popover that smartly opens **below** the pet near the top edge or **above** the pet near the bottom edge.
- **Calm, studio-grade 32×32 pixel art:** Crisp 3× integer scaling (`96×96`), **completely calm while idle** (1px breathing frame every ~3.2s + rare natural blink), brief happy hop on `done`, amber wave on `approval`.
  - 3 original built-in pets: **Astro-Neko** (`astro`), **Nova Fox** (`nova`), **Byte Owl** (`bit`).
  - Automatic discovery of custom & **Codex v1/v2 spritesheets** (`~/.codex/pets/` and `~/.antigravity-pet/pets/`).
- **Global Keyboard Shortcut (`Alt+Shift+A`):** Show/hide the floating pet from anywhere (configurable to `Ctrl+Alt+P`, `Alt+Shift+P`, or Off).
- **Native Antigravity Sidebar, Side Pane & `/pet` Command:** Ships an official **MCP App** (`plugin/mcp/app.html`) bundled with `@modelcontextprotocol/ext-apps` + zero-dependency stdio MCP server (`plugin/mcp/server.mjs`) with both `global` (left sidebar) and `aux_pane` (side pane) entrypoints.
- **Hardened local security model:**
  - Bound strictly to `127.0.0.1:47821`.
  - Protected by a per-user 256-bit Bearer token (`~/.antigravity-pet/token`).
  - DNS-rebinding `Host` header validation and **no wildcard CORS** (`OPTIONS` returns `403`).
  - Strict path-traversal validation on custom/Codex spritesheet serving.
  - Safe mini-Markdown renderer (no raw HTML injection).
  - Multi-session priority aggregation (`approval > working > thinking > error > done > idle > sleeping`).
  - Explicit `{"decision":"allow"}` on `PreToolUse` passthrough & fail-open.

---

## One-Command Install

### Windows (PowerShell)

```powershell
git clone https://github.com/felipenugo/antigravity-pet.git
cd antigravity-pet
powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1 -CreateShortcut
```

Or remotely once pushed to GitHub:

```powershell
iex "& { $(irm https://raw.githubusercontent.com/felipenugo/antigravity-pet/main/scripts/install.ps1) }"
```

### macOS / Linux

```bash
git clone https://github.com/felipenugo/antigravity-pet.git
cd antigravity-pet
bash ./scripts/install.sh
```

---

## Architecture

```mermaid
flowchart LR
    A["Antigravity Agent"] -->|Lifecycle Hooks| B["hook-bridge.mjs<br/>(zero-dep, token auth)"]
    A <-->|MCP stdio / UI App| M["plugin/mcp/server.mjs<br/>(sidebar + /pet)"]
    B -->|POST /api/hook| C["Bridge Server<br/>(127.0.0.1:47821)"]
    M -->|Bearer token HTTP| C
    C -->|SSE /api/events| P["petWin (104×104)<br/>Calm Pixel Sprite"]
    C -->|SSE /api/events| D["panelWin (360×516)<br/>Frosted Control Panel"]
    D -->|Allow / Always / Deny / Queue| C
    C -->|Explicit protojson| B
    B --> A
```

---

## Everyday Controls

| Action | How |
| :--- | :--- |
| Show / hide floating pet globally | **`Alt+Shift+A`** (or `Ctrl+Alt+P` / `Alt+Shift+P` / System Tray) |
| Toggle inside Antigravity | Type **`/pet`** or open **Antigravity Pet** from the sidebar |
| Open frosted panel / pat pet | Single-click the floating mascot |
| Restore & focus Antigravity | Double-click the mascot (or click **`↗`**) |
| Reposition anywhere (including `y = 0`) | Drag the mascot |
| Quick menu (Gate, Pet, Shortcut, Mute, Demo, Quit) | Right-click the mascot or System Tray icon |

---

## Approval Gate Modes

- **`Auto` (default):** Observe only — `PreToolUse` always emits explicit `{"decision":"allow"}`.
- **`Smart`:** Auto-allows read-only tools and asks inside the floating pet before mutating/command tools.
- **`All`:** Gates every tool not marked **Always** for the current session.

*(Note: Hard OS/sandbox host-execution refusals inside Antigravity remain fail-closed inside the main app; clicking **App ↗** focuses Antigravity immediately).*

---

## Using Custom or Codex Pets

Drop any Codex v1 (`8×9`, `192×208` px cells) or v2 (`8×11`) pet folder containing `pet.json` + `.png`/`.webp` spritesheet into:
- `~/.codex/pets/` *(discovered automatically!)*
- or `~/.antigravity-pet/pets/`

They appear automatically in the skin picker, System Tray menu, and Antigravity sidebar.

---

## CLI & Development

```bash
node bin/cli.mjs start [--demo] [--detached]   # Launch the floating mascot
node bin/cli.mjs show | hide | toggle          # Control visibility
node bin/cli.mjs install                       # Install plugin (hooks + MCP sidebar + /pet)
node bin/cli.mjs status                        # Check plugin & running pet
node bin/cli.mjs demo                          # Trigger demo sequence
npm run build                                  # Bundle MCP App HTML & regenerate tray icon
npm run check                                  # Syntax check all JS files
npm test                                       # Run unit + hook-bridge + MCP integration tests
```

---

## License

[MIT](./LICENSE) — 100% free and open source (€0).
