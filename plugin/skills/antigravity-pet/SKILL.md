---
name: antigravity-pet
description: Launch, inspect, or demo the floating Antigravity Pet desktop companion. Use when the user asks about their floating mascot, Astro-Neko, pet status, approval gate mode, or running the pet demo.
---

# Antigravity Pet

The **Antigravity Pet** plugin connects Antigravity's lifecycle hooks (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `PostInvocation`, `Stop`) to a lightweight floating desktop mascot running on `http://127.0.0.1:47821`.

## Quick Checks

- Check if the pet is running:
  ```bash
  curl -sS http://127.0.0.1:47821/api/health
  ```
- Inspect live state:
  ```bash
  curl -sS http://127.0.0.1:47821/api/state
  ```
- Trigger the interactive demo sequence (thinking → editing → inline approval card → done):
  ```bash
  curl -sS -X POST http://127.0.0.1:47821/api/demo
  ```

## Approval Gate Modes

The user can toggle Gate Mode directly inside the pet popover or from its system tray menu:

- **Auto**: Observability only; the pet never blocks tool execution.
- **Smart**: Auto-allows read-only tools and asks for approval inside the floating pet before mutating/command tools.
- **All**: Asks for approval before every tool call not marked "Always allow (session)".

If the desktop pet is closed, the hook bridge always **fails open** (`{}`) within milliseconds so it never disrupts Antigravity.
