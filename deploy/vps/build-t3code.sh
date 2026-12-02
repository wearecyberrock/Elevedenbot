#!/usr/bin/env bash
# Build T3 Code (components/t3code) web UI + server ESM bundle (apps/server/dist/bin.mjs) from source.
# Built files stay out of git (.gitignore). Works on Desktop (Windows Git Bash / macOS / Linux) and VPS.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIVE="${ASSIMILIS_LIVE:-$(cd "$SCRIPT_DIR/../.." && pwd)}"
SRC="$LIVE/components/t3code"
OUT_ENTRY="$SRC/apps/server/dist/bin.mjs"

[ -f "$SRC/package.json" ] || { echo "T3 Code: submodule not checked out at $SRC" >&2; exit 1; }

if [ "${1:-}" != "--force" ] && [ -f "$OUT_ENTRY" ]; then
  echo "T3 Code: up to date ($OUT_ENTRY)"
  exit 0
fi

command -v node >/dev/null 2>&1 || { echo "T3 Code: Node.js is required." >&2; exit 1; }

run_pnpm() {
  if command -v pnpm >/dev/null 2>&1; then
    pnpm "$@"
  else
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 npx --yes pnpm@10.33.0 "$@"
  fi
}

(
  cd "$SRC"
  run_pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=false \
    || run_pnpm install --ignore-scripts --config.engine-strict=false
  run_pnpm --filter "@t3tools/web..." build || true
  run_pnpm --filter "t3..." run build:bundle || run_pnpm --filter "t3..." run build
)

[ -f "$OUT_ENTRY" ] || { echo "T3 Code: build finished without $OUT_ENTRY" >&2; exit 1; }
echo "T3 Code: built into $OUT_ENTRY"
