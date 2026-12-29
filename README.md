# Antigravity Pet

> A **€0, open-source** calm pixel-art floating desktop companion & native **Google Antigravity** plugin — designed to sit cleanly right beside Codex's pet (even at `y = 0` at the top of your screen), toggle from anywhere with **`Alt+Shift+A`**, live inside Antigravity's sidebar and **`/pet`** command, approve/deny tools inline, preview responses with safe Markdown, and queue follow-up prompts.

![License](https://img.shields.io/badge/license-MIT-6be7ff)
![Cost](https://img.shields.io/badge/budget-%E2%82%AC0%20free-34d399)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-a78bfa)
![Version](https://img.shields.io/badge/version-2.1.0-fbbc05)

<p align="center">
  <img src="./docs/assets/preview-panel.png" alt="Antigravity Pet floating control panel" width="320" />
  &nbsp;&nbsp;
  <img src="./docs/assets/preview-studio.png" alt="Antigravity Pet 2D Design Studio concepts" width="540" />
</p>

---

## Why Antigravity Pet?

| Feature | Codex Pet | Antigravity Pet |
| :--- | :---: | :---: |
| Tight floating always-on-top transparent mascot (`y = 0` draggable) | Yes | **Yes (`104×104`, no ghost title bar)** |
| Calm idle animation (rare blink + 1px breathe, zero hyperactive bounce) | Yes | **Yes** |
| Global show/hide shortcut | Yes | **Yes (`Alt+Shift+A`, configurable)** |
| Native sidebar & side-pane panel + `/pet` slash command | Yes | **Yes (MCP App + `/pet`)** |
| **Inline tool approval cards** (`Allow`, `Always`, `Deny` + note, `App ↗`) | — | **Yes (`Auto` / `Smart` / `All` Gate Mode)** |
| Multi-session tabs, safe Markdown preview & one-click Copy | — | **Yes** |
| Queue follow-up prompts right from the mascot (`Stop` hook continuation) | — | **Yes** |
| Built-in pixel pets + **Codex v1/v2 spritesheet compatibility** | Custom | **Yes** |
| Interactive 2D Design Studio playground (`npm run studio`) | — | **Yes** |
| **Cost** | Subscription | **€0 / MIT** |

---

## One-Command Install

### Windows (PowerShell)

```powershell
git clone https://github.com/felipenugo/antigravity-pet.git
cd antigravity-pet
powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1 -CreateShortcut
```

Or install remotely in one line:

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

## Repository Structure

```text
antigravity-pet/
├── assets/                 # Generated tray icon (tray-icon.png)
├── bin/cli.mjs             # CLI: start, show, hide, toggle, install, status, demo
├── design-studio/          # 48×48 Google/Gemini/Antigravity 2D Design Studio playground
├── docs/assets/            # README preview screenshots
├── mcp-app/src/            # MCP App UI source (@modelcontextprotocol/ext-apps)
├── plugin/                 # Native Antigravity plugin (copied to ~/.gemini/config/plugins/)
│   ├── assets/logo.svg
│   ├── hooks.json          # Lifecycle hooks (SessionStart, Pre/PostToolUse, Stop, ...)
│   ├── mcp/                # Zero-dep stdio MCP server + bundled app.html
│   ├── mcp_config.json
│   ├── plugin.json
│   ├── scripts/hook-bridge.mjs
│   └── skills/             # /pet command & antigravity-pet skill
├── scripts/                # Build, check, tray-icon, studio server & OS installers
├── src/
│   ├── main/               # Electron main process, auth, server, catalog, transcript, focus
│   └── renderer/           # petWin (104×104), panelWin (360×516), pixel-art & audio
├── test/                   # Node built-in test runner suite (15 tests)
├── .github/                # CI matrix + issue & PR templates
├── CHANGELOG.md
├── CONTRIBUTING.md
└── LICENSE                 # MIT (€0)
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

## 2D Design Studio (Iterate Cheaply Before Packaging)

Preview 3 brand-inspired 48×48 concepts (**Gravita**, **Geminyx**, and **Aero-A**) side-by-side against a **Codex scale reference** with every animation and pose strip:

```bash
npm run studio
# → http://127.0.0.1:47890
```

You can also open `design-studio/index.html` directly over `file://`, test `Calmado` vs `Vivo` cadence, switch backdrops (*Antigravity Dark*, *Junto a Codex*, *Light*, *Transparency*), and export a PNG spritesheet.

---

## Approval Gate Modes

- **`Auto` (default):** Observe only — `PreToolUse` always emits explicit `{"decision":"allow"}`.
- **`Smart`:** Auto-allows read-only tools and asks inside the floating pet before mutating/command tools.
- **`All`:** Gates every tool not marked **Always** for the current session.

*(Hard OS/sandbox host-execution refusals inside Antigravity remain fail-closed inside the main app; clicking **App ↗** focuses Antigravity immediately.)*

---

## Security Model

- Bridge server binds strictly to **`127.0.0.1:47821`**.
- Every non-health endpoint requires a per-user 256-bit Bearer token stored at `~/.antigravity-pet/token` (`0600`).
- Loopback `Host` header validation prevents DNS rebinding; **no wildcard CORS** (`OPTIONS` → `403`).
- Strict path-traversal validation on custom/Codex spritesheets and `.snapshots/*.png` output.
- Safe mini-Markdown renderer (no raw HTML injection).
- `hook-bridge.mjs` **always fails open** (`{"decision":"allow"}` for `PreToolUse`) if the pet is closed.

---

## Using Custom or Codex Pets

Drop any Codex v1 (`8×9`, `192×208` px cells) or v2 (`8×11`) pet folder containing `pet.json` + `.png`/`.webp`/`.gif` spritesheet into:
- `~/.codex/pets/` *(discovered automatically)*
- or `~/.antigravity-pet/pets/`

They appear automatically in the skin picker, System Tray menu, and Antigravity sidebar.

---

## CLI & Development

```bash
node bin/cli.mjs start [--demo] [--detached]   # Launch the floating mascot
node bin/cli.mjs show | hide | toggle          # Control visibility
node bin/cli.mjs install                       # Install/update plugin in-place
node bin/cli.mjs status                        # Check plugin & running pet
node bin/cli.mjs demo                          # Trigger interactive demo sequence
npm run studio                                 # Open 2D Design Studio on :47890
npm run build                                  # Bundle MCP App & regenerate tray icon
npm run check                                  # Syntax-check all JS files
npm test                                       # Run all 15 tests
```

---

## Contributing & Changelog

- See [CONTRIBUTING.md](./CONTRIBUTING.md) for setup and PR guidelines.
- See [CHANGELOG.md](./CHANGELOG.md) for version history.

## License

[MIT](./LICENSE) — 100% free and open source (€0).
