# Antigravity Pet

> A **€0, open-source** floating desktop companion & native plugin for **Google Antigravity** — designed to sit right beside Codex's pet on your screen so you can minimize Antigravity, monitor live progress, approve/deny tool calls directly from your mascot, read final answers, and queue follow-up prompts.

![License](https://img.shields.io/badge/license-MIT-7ce8ff)
![Cost](https://img.shields.io/badge/budget-%E2%82%AC0%20free-34d399)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-a78bfa)

---

## Why Antigravity Pet?

| Feature | Codex Pet | Antigravity Pet |
| :--- | :---: | :---: |
| Floating always-on-top transparent mascot | Yes | **Yes** |
| Dynamic click-through (never blocks your desktop) | Yes | **Yes** |
| Live states (`idle`, `sleeping`, `thinking`, `working`, `approval`, `done`, `error`) | Yes | **Yes** |
| Animated tool orbiters (terminal, edit, search, web, MCP) | — | **Yes** |
| **Inline tool approval cards** (`Allow`, `Always`, `Deny` + note, `Open App`) | — | **Yes** (`Smart` / `All` Gate Mode) |
| Final response preview + one-click Copy without un-minimizing | — | **Yes** |
| Queue follow-up prompt right from the mascot (`Stop` hook continuation) | — | **Yes** |
| Token counter + active model badge | — | **Yes** |
| 3 switchable animated skins (**Astro-Neko**, **Lumi Orb**, **Pixel Ghosty**) | Custom | **3 built-in** |
| Subtle Web Audio chimes + System Tray menu | — | **Yes** |
| **Cost** | Subscription | **€0 / MIT** |

---

## One-Command Install

### Windows (PowerShell)

```powershell
git clone https://github.com/felipenugo/antigravity-pet.git
cd antigravity-pet
powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1 -CreateShortcut
```

Or install remotely once pushed to GitHub:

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

## How It Works

```mermaid
flowchart LR
    A["Antigravity Agent"] -->|Lifecycle Hooks JSON| B["hook-bridge.mjs<br/>(~/.gemini/config/plugins/antigravity-pet)"]
    B -->|POST /api/hook| C["Local Bridge Server<br/>(127.0.0.1:47821)"]
    C -->|SSE /api/events| D["Electron Floating Mascot<br/>(Astro-Neko / Lumi / Ghosty)"]
    D -->|Allow / Always / Deny / Queue| C
    C -->|Strict protojson stdout| B
    B --> A
```

1. **Native Antigravity plugin** (`plugin/` → `~/.gemini/config/plugins/antigravity-pet/`):
   - Uses `hooks.json` at the plugin root for all 6 lifecycle events: `SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `PostInvocation`, and `Stop`.
   - Zero dependencies in `hook-bridge.mjs`.
   - **Always fails open** (`{}`) within milliseconds if the desktop pet is closed — never breaks Antigravity.
2. **Local Bridge Server** (`src/main/server.mjs`):
   - Bound strictly to `127.0.0.1:47821` (configurable via `ANTIGRAVITY_PET_PORT`).
   - Streams live updates over SSE to the floating overlay.
   - Parses `transcript.jsonl` to surface the latest prompt, final assistant response, active model, and token totals.
3. **Floating Overlay** (`src/main/main.mjs`, `src/renderer/`):
   - Transparent, frameless, always-on-top window with dynamic mouse click-through so transparent areas never block Windows or Codex's pet.
   - Remembers its last dragged position in `~/.antigravity-pet/config.json`.

---

## Approval Gate Modes

Toggle directly from the floating panel or the System Tray menu:

- **`Auto` (default):** Observe only — never blocks Antigravity tool calls.
- **`Smart`:** Auto-allows read-only tools (`read_file`, `search_web`, `grep_search`, etc.) and asks inside the floating pet before mutating/command tools (`run_command`, `write_file`, `edit_file`, `call_mcp_tool`, etc.).
- **`All`:** Gates every tool not marked **Always** (for the current session).

> **Honest note about native Antigravity permissions:** `PreToolUse` hooks can approve/deny calls *before* execution, and return `{"decision":"allow"}` / `{"decision":"deny"}` / `{"decision":"ask"}`. Hard OS/sandbox host-execution refusals inside Antigravity itself remain fail-closed inside the main app; clicking **App ↗** on any approval card immediately restores and focuses the Antigravity window.

---

## CLI Commands

```bash
node bin/cli.mjs start [--demo] [--detached]   # Launch the floating mascot
node bin/cli.mjs install                       # Install plugin to ~/.gemini/config/plugins/antigravity-pet
node bin/cli.mjs uninstall                     # Remove plugin
node bin/cli.mjs status                        # Check plugin and running pet daemon
node bin/cli.mjs demo                          # Preview thinking -> editing -> approval -> done
npm test                                       # Run unit & hook-bridge integration tests
```

---

## Skins

Click the **`◈`** icon in the panel (or use the System Tray → **Pet Skin**) to cycle between:

- **Astro-Neko** (`astroneko`): Zero-gravity space cat with glowing visor, blinking eyes, wagging tail, and orbiting Gemini stars.
- **Lumi Orb** (`lumi`): Sleek floating star spirit with dual orbital rings.
- **Pixel Ghosty** (`ghosty`): Pastel cyber-ghost wearing mini headphones.

---

## Controls

- **Single-click pet:** Pat + toggle the command & response panel.
- **Double-click pet:** Restore & focus Antigravity immediately.
- **Drag pet:** Reposition anywhere on screen (saved automatically).
- **Right-click pet / System Tray:** Quick menu for Gate Mode, Skins, Mute, Demo, Reset Position, Hide/Show, Quit.

---

## Development & Git Notes

- Run tests: `npm test` (uses Node's built-in test runner, zero extra test deps).
- Regenerate tray icon: `node scripts/gen-tray-icon.mjs`.
- **Node 24+/26 & npm `allowScripts` note:** Newer npm versions may skip `electron`'s `postinstall` script. `scripts/install.ps1` automatically handles downloading and extracting the prebuilt Electron binary from the local cache if needed.

---

## License

[MIT](./LICENSE) — 100% free and open source (€0).
