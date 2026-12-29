# Contributing to Antigravity Pet

Thanks for helping make **Antigravity Pet** better. End-user installation only requires Node.js; development uses [Bun](https://bun.sh) for bundling, linting, formatting, and type-checking.

## Development Setup

```bash
git clone https://github.com/felipenugo/antigravity-pet.git
cd antigravity-pet
npm install
npm run build
npm run check
npm test
```

_(On newer npm versions with `allowScripts`, if Electron's binary wasn't extracted automatically, run `node node_modules/electron/install.js` or use `scripts/install.ps1` on Windows.)_

## Project Structure

```text
├── bin/cli.mjs                  # CLI & zero-clone npx installer
├── mcp/                         # Shipped runtime MCP stdio server + built app.html
├── scripts/                     # Runtime hook bridge & public install scripts
│   ├── hook-bridge.mjs
│   ├── install.ps1
│   └── install.sh
├── skills/                      # Native Antigravity skills (/pet, overview)
├── src/
│   ├── main/                    # Electron main process, bridge server, tray, settings, demo
│   ├── renderer/
│   │   ├── shared/              # Shared markdown & WebAudio helpers
│   │   ├── pet/                 # Floating pet overlay, sprites.js, renderer.js
│   │   ├── panel/               # Lazy control panel window
│   │   └── chat/                # Comic speech bubble quick chat window
│   ├── mcp-app/                 # Sidebar MCP App source (bundled to mcp/app.html)
│   └── types.d.ts               # Shared TypeScript checkJs ambient types
├── tools/                       # Dev-only build, check, validator & 2D Design Studio
│   ├── design-studio/
│   ├── build-mcp-app.mjs
│   ├── check.mjs
│   ├── gen-tray-icon.mjs
│   ├── studio-server.mjs
│   └── validate-plugin.mjs
└── test/                        # Node-only unit & integration tests
```

## Useful Scripts

| Command                   | Purpose                                                                      |
| :------------------------ | :--------------------------------------------------------------------------- |
| `npm run start`           | Launch the floating desktop companion (`petWin` + lazy `panelWin`/`chatWin`) |
| `npm run studio`          | Open the 2D Design Studio on `http://127.0.0.1:47890`                        |
| `npm run build`           | Bundle `src/mcp-app/panel.js` to `mcp/app.html` & regenerate tray icon       |
| `npm run validate-plugin` | Strict Google Antigravity plugin & Marketplace check                         |
| `npm run check`           | Syntax, plugin validation, `bun lint`, `bun fmt --check`, and `bun --check`  |
| `npm run typecheck`       | Run strict `checkJs` type checking via `bun --check`                         |
| `npm run lint`            | Run `bun lint`                                                               |
| `npm run format`          | Format files with `bun fmt`                                                  |
| `npm test`                | Run unit, hook-bridge, settings, catalog, and MCP tests (Node only)          |
| `npm run install-plugin`  | Install/update the native Antigravity plugin in-place                        |

Before publishing a release, also verify with the official CLI:

```bash
agy plugin validate --strict .
```

## Adding or Refining Pets

1. **Quick visual iteration:** Edit `tools/design-studio/concepts.js` and preview live at `http://127.0.0.1:47890` via `npm run studio`.
2. **External Codex-compatible pets:** Drop any v1 (`8×9`, `192×208` px cells) or v2 (`8×11`) pet folder containing `pet.json` + `.png`/`.webp`/`.gif` into `~/.antigravity-pet/pets/` or `~/.codex/pets/`.
3. **Built-in overlay pets:** Update `src/renderer/pet/sprites.js` and `BUILTIN_PETS` in `src/main/pet-catalog.mjs`.

## Git & PR Workflow

- Branch off `main` using descriptive names (`feat/...`, `fix/...`, `refactor/...`, `chore/...`).
- Follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `refactor:`, `chore:`, `docs:`, `test:`).
- Ensure `npm run build`, `npm run check`, and `npm test` pass before opening a pull request.
- Merge feature branches with `--no-ff` so history stays readable.
