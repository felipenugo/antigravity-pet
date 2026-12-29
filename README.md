# antigravity-pet

Calm pixel-art floating desktop companion and native plugin for **Google Antigravity** — sits right beside Codex's pet, toggles with `Alt+Shift+A`, lives in Antigravity's sidebar and `/pet` command, and lets you approve tools, preview responses, and queue follow-ups without un-minimizing the app.

<p align="center">
  <img src="./docs/assets/preview-panel.png" alt="Antigravity Pet floating control panel" width="300" />
  &nbsp;&nbsp;
  <img src="./docs/assets/preview-studio.png" alt="Antigravity Pet 2D Design Studio" width="520" />
</p>

## Install

Install directly from GitHub without cloning the repo manually:

```bash
# Recommended — installs the app, registers the plugin, and launches the floating pet
npx -y github:felipenugo/antigravity-pet
```

Or install the plugin directly via **Antigravity CLI (`agy`)**:

```bash
agy plugin install https://github.com/felipenugo/antigravity-pet
```

<details>
<summary>Alternative install scripts (PowerShell / Bash / Manual)</summary>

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

**Manual:**
```bash
git clone https://github.com/felipenugo/antigravity-pet.git
cd antigravity-pet
npm install && npm run build && node bin/cli.mjs install && node bin/cli.mjs start
```

</details>

> **Note:** On **Antigravity CLI** (`agy plugin install`), the plugin registers hooks, the sidebar MCP App, and `/pet`. Run `npx -y github:felipenugo/antigravity-pet` once if you also want the standalone floating Electron overlay window on your desktop.

## What you get

| Feature | What it does |
| :--- | :--- |
| **Floating Pixel Pet** | Tight `104×104` frameless always-on-top window (`thickFrame: false`, `focusable: false`) — drags all the way to `y = 0` beside Codex's pet, with calm idle animation (1px breath & rare blink). |
| **Inline Tool Approvals** | Separate `360×516` frosted panel with **Allow**, **Always**, **Deny** (with optional note), and **App ↗** buttons across `Auto`, `Smart`, and `All` gate modes. |
| **Sidebar & `/pet`** | Built-in **MCP App** control center in Antigravity's left sidebar and side pane, plus the `/pet` slash command. |
| **Multi-session & Queue** | Session tabs with priority status aggregation, safe Markdown response previews, copy button, token counter, and follow-up prompt queueing via the `Stop` hook. |
| **Codex Pet Support** | 3 built-in pixel pets (**Astro-Neko**, **Nova Fox**, **Byte Owl**) plus automatic discovery of Codex v1/v2 spritesheets in `~/.codex/pets/` and `~/.antigravity-pet/pets/`. |
| **2D Design Studio** | Browser playground (`npm run studio`) comparing 3 48×48 Google / Gemini / Antigravity concepts (**Gravita**, **Geminyx**, **Aero-A**) side-by-side against a Codex scale reference. |

## Controls

| Action | How |
| :--- | :--- |
| Show / hide pet globally | `Alt+Shift+A` (configurable to `Ctrl+Alt+P`, `Alt+Shift+P`, or Off) |
| Toggle inside Antigravity | `/pet` or open **Antigravity Pet** from the sidebar |
| Open panel / pat pet | Single-click the floating mascot |
| Restore & focus Antigravity | Double-click the mascot (or click `↗`) |
| Reposition anywhere | Drag the mascot (saves position automatically) |
| Quick menu | Right-click the mascot or the System Tray icon |

## Approval Gate Modes

- **`Auto` (default):** Observe only — `PreToolUse` always emits explicit `{"decision":"allow"}`.
- **`Smart`:** Auto-allows read-only tools and asks on the pet before mutating or shell commands.
- **`All`:** Gates every tool not marked **Always** for the current session.

If the floating pet is closed, `scripts/hook-bridge.mjs` fails open immediately with `{"decision":"allow"}` so Antigravity is never blocked. Hard OS/sandbox refusals inside Antigravity always remain fail-closed in the main app.

## Custom & Codex Pets

Drop any Codex v1 (`8×9`, `192×208` px cells) or v2 (`8×11`) pet folder (`pet.json` + `.png`/`.webp`/`.gif`) into `~/.codex/pets/` or `~/.antigravity-pet/pets/`. It appears automatically in the skin picker, tray menu, and sidebar.

## Security

- Bridge server binds strictly to `127.0.0.1:47821`.
- Every non-health endpoint requires a per-user 256-bit Bearer token stored at `~/.antigravity-pet/token` (`0600`).
- Loopback `Host` header check blocks DNS rebinding; no wildcard CORS (`OPTIONS` returns `403`).
- Strict path-traversal guards on custom spritesheets and `.snapshots/*.png`.

## Development

```bash
npm run studio   # 2D Design Studio on http://127.0.0.1:47890
npm run build    # Bundle MCP App (mcp/app.html) & tray icon
npm run check    # Syntax-check every JS file
npm test         # Unit, hook-bridge, pet-catalog & MCP integration tests
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

MIT © [felipenugo](https://github.com/felipenugo)
