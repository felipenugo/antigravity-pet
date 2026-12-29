#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${ANTIGRAVITY_PET_REPO:-https://github.com/felipenugo/antigravity-pet.git}"
INSTALL_DIR="${ANTIGRAVITY_PET_DIR:-$HOME/.antigravity-pet/app}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> Installing Antigravity Pet"

command -v node >/dev/null 2>&1 || { echo "Node.js 20+ is required."; exit 1; }
command -v git >/dev/null 2>&1 || { echo "Git is required."; exit 1; }

if [[ -f "$SCRIPT_DIR/../package.json" ]]; then
  APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
elif [[ -d "$INSTALL_DIR/.git" ]]; then
  APP_DIR="$INSTALL_DIR"
  git -C "$APP_DIR" pull --ff-only
else
  mkdir -p "$(dirname "$INSTALL_DIR")"
  git clone "$REPO_URL" "$INSTALL_DIR"
  APP_DIR="$INSTALL_DIR"
fi

cd "$APP_DIR"
npm install --omit=dev --no-fund --no-audit
node node_modules/electron/install.js || true
if [[ ! -f assets/tray-icon.png && -f tools/gen-tray-icon.mjs ]]; then
  node tools/gen-tray-icon.mjs
fi
node bin/cli.mjs install
node bin/cli.mjs start --detached

echo "Done! Press Alt+Shift+A anytime to show/hide, or type /pet in Antigravity."
