#!/usr/bin/env bash
# Build OpenCode (components/opencode) into components/opencode/bin/opencode[.exe].
# Built binaries stay out of git (.gitignore). Works on Desktop (Windows Git Bash / macOS / Linux) and VPS.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIVE="${ASSIMILIS_LIVE:-$(cd "$SCRIPT_DIR/../.." && pwd)}"
SRC="$LIVE/components/opencode"
EXE="opencode"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) EXE="opencode.exe" ;; esac
OUT_BIN="${OPENCODE_BIN_OUT:-$SRC/bin/$EXE}"

[ -f "$SRC/package.json" ] || { echo "OpenCode: submodule not checked out at $SRC" >&2; exit 1; }

if [ "${1:-}" != "--force" ] && [ -x "$OUT_BIN" ]; then
  echo "OpenCode: up to date ($OUT_BIN)"
  exit 0
fi

command -v bun >/dev/null 2>&1 || { echo "OpenCode: bun is required to build from source." >&2; exit 1; }

(
  cd "$SRC"
  bun install --frozen-lockfile || bun install
  bun run --cwd packages/cli script/build.ts --single
)

BUILT="$(find "$SRC/packages/cli/dist" -type f -name "$EXE" 2>/dev/null | head -1 || true)"
[ -n "$BUILT" ] && [ -f "$BUILT" ] || { echo "OpenCode: build produced no $EXE binary" >&2; exit 1; }

mkdir -p "$(dirname "$OUT_BIN")"
cp "$BUILT" "$OUT_BIN"
chmod +x "$OUT_BIN" 2>/dev/null || true
echo "OpenCode: built into $OUT_BIN"
