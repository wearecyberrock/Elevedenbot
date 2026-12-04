#!/usr/bin/env bash
# Build Open Design (components/opendesign) daemon + web UI from source.
# Built files stay out of git (.gitignore). Works on Desktop (Windows Git Bash / macOS / Linux) and VPS.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIVE="${ASSIMILIS_LIVE:-$(cd "$SCRIPT_DIR/../.." && pwd)}"
SRC="$LIVE/components/opendesign"
OUT_CLI="$SRC/apps/daemon/dist/cli.js"

[ -f "$SRC/package.json" ] || { echo "Open Design: submodule not checked out at $SRC" >&2; exit 1; }

if [ "${1:-}" != "--force" ] && [ -f "$OUT_CLI" ]; then
  echo "Open Design: up to date ($OUT_CLI)"
  exit 0
fi

command -v node >/dev/null 2>&1 || { echo "Open Design: Node.js is required." >&2; exit 1; }

run_pnpm() {
  if command -v pnpm >/dev/null 2>&1; then
    pnpm "$@"
  else
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 npx --yes pnpm@10.33.2 "$@"
  fi
}

(
  cd "$SRC"
  run_pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=false \
    || run_pnpm install --ignore-scripts --config.engine-strict=false
  run_pnpm --filter "@open-design/daemon" rebuild better-sqlite3 || true
  run_pnpm --filter "@open-design/daemon..." build
  run_pnpm --filter "@open-design/web..." build || true
)

[ -f "$OUT_CLI" ] || { echo "Open Design: build finished without $OUT_CLI" >&2; exit 1; }
echo "Open Design: built into $OUT_CLI"
