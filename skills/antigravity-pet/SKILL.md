---

name: antigravity-pet
description: Launch, inspect, configure, or demo the floating Antigravity Pet desktop companion. Use when the user asks about their floating mascot, Astro-Neko, Nova Fox, Byte Owl, pet status, keyboard shortcut, Codex pet support, approval gate mode, or running the pet demo.
---

# Antigravity Pet

The **Antigravity Pet** plugin connects Antigravity's lifecycle hooks and a native MCP App control center to the floating desktop mascot (`http://127.0.0.1:47821`, authenticated with `~/.antigravity-pet/token`).

## Built-In Access Points

- **Global Shortcut**: `Alt+Shift+A` (default, configurable to `Ctrl+Alt+P`, `Alt+Shift+P`, or Off).
- **Antigravity Sidebar & Side Pane**: Open **Antigravity Pet** (`open_pet_control`).
- **Slash Command**: `/pet` (`pet_toggle`).

## Tools (MCP server `antigravity-pet_pet`)

- `open_pet_control` — Opens the interactive sidebar/side-pane UI.
- `pet_toggle` — Show, hide, or toggle the floating mascot (auto-launches if offline).
- `pet_status` — Live aggregate status, sessions, skins, and pending approvals.
- `pet_configure` — Update `petId`, `gateMode` (`auto` / `smart` / `all`), `shortcut`, or `muted`.
- `pet_approve` — Resolve a pending approval (`allow`, `allow_session`, `deny`, `ask`).
- `pet_demo` — Run the interactive demo sequence.
