#!/usr/bin/env bash
# Opens the Track Builder: edit .mrg level packs, make new tracks and test-ride them in the game.
# Packs are saved in ./tracks (set GD_EDITOR_DIR to use another folder). The built-in packs and the
# archive open read-only; "Save as" puts a copy in your tracks folder.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Error: Node.js and npm are required to run the Track Builder." >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Installing dependencies..."
  npm install
fi

# The file API answers only this machine, so the builder listens on localhost alone.
exec npx vite --host 127.0.0.1 --open /editor.html "$@"
