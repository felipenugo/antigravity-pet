---

name: pet
description: Show, hide, toggle, or open the Antigravity Pet control center. Use when the user runs /pet or asks to toggle/show/hide/open their floating pet.
---

# /pet

Quickly control the user's floating **Antigravity Pet** companion:

- If the user says `/pet` (no arguments) or asks to toggle/show/hide the pet, call the MCP tool `pet_toggle` (from server `antigravity-pet_pet`) with `action: "toggle"` (or `"show"` / `"hide"` if specified).
- If the user wants the visual control center inside Antigravity (skins, approval gate, shortcut, demo), call `open_pet_control` so it opens in the side pane.
- Reply briefly with the pet's status and remind them they can also press **`Alt+Shift+A`** anywhere on Windows to toggle the floating mascot.
