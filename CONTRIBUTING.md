# Contributing to Antigravity Pet

Thanks for helping make **Antigravity Pet** even better! It is an open-source, MIT-licensed project built with minimal dependencies.

## Development Setup

```bash
git clone https://github.com/felipenugo/antigravity-pet.git
cd antigravity-pet
npm install
npm run build
npm test
```

_(Note: on newer npm versions with `allowScripts`, if Electron's binary wasn't extracted automatically, run `node node_modules/electron/install.js` or use `scripts/install.ps1` on Windows.)_

## Useful Scripts

| Command                  | Purpose                                                                        |
| :----------------------- | :----------------------------------------------------------------------------- |
| `npm run start`          | Launch the floating desktop companion (`petWin` + `panelWin`)                  |
| `npm run studio`         | Open the 2D Design Studio on `http://127.0.0.1:47890`                          |
| `npm run build`          | Bundle the MCP App (`plugin/mcp/app.html`) & regenerate `assets/tray-icon.png` |
| `npm run check`          | Syntax-check every JS file across the repository                               |
| `npm test`               | Run unit, hook-bridge, pet-catalog, and MCP stdio integration tests            |
| `npm run install-plugin` | Install/update the native Antigravity plugin in-place                          |

## Adding or Refining Pets

1. **Quick visual iteration:** Edit `design-studio/concepts.js` and preview live at `http://127.0.0.1:47890` via `npm run studio` (supports _Antigravity Dark_, _Junto a Codex_, _Light_, and _Checkerboard_ backdrops plus PNG spritesheet export).
2. **External Codex-compatible pets:** Drop any v1 (`8×9`, `192×208` px cells) or v2 (`8×11`) pet folder containing `pet.json` + `.png`/`.webp`/`.gif` into `~/.antigravity-pet/pets/` or `~/.codex/pets/`.
3. **Built-in overlay pets:** Update `src/renderer/pixel-art.js` and `BUILTIN_PETS` in `src/main/pet-catalog.mjs`.

## Git & PR Workflow

- Branch off `main` using descriptive names (`feat/...`, `fix/...`, `chore/...`).
- Follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`, `docs:`, `test:`).
- Ensure `npm run build`, `npm run check`, and `npm test` pass before opening a pull request.
- Merge feature branches with `--no-ff` so history stays readable.
