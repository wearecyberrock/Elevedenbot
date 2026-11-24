#!/usr/bin/env bash
# Build Hermes WebUI (hermes-agent/web) into hermes-agent/hermes_cli/web_dist on the host.
# Built files stay out of git (Assimilis V2 rule). Works on both desktop (non-root) and VPS (as root).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIVE="${ASSIMILIS_LIVE:-$(cd "$SCRIPT_DIR/../.." && pwd)}"
AGENT="$LIVE/hermes-agent"
SRC="$AGENT/web"
OUT="${HERMES_WEB_DIST:-$AGENT/hermes_cli/web_dist}"
WORK="${ASSIMILIS_HERMES_WEB_BUILD:-/var/lib/assimilis-hermes-web-build}"

[ -f "$SRC/package.json" ] || { echo "no Hermes WebUI source at $SRC"; exit 1; }

if [ "${1:-}" != "--force" ] && [ -f "$OUT/index.html" ]; then
  newer=$(find "$SRC/src" "$SRC/index.html" "$SRC/package.json" "$SRC/vite.config.ts" \
    -type f -newer "$OUT/index.html" -print -quit 2>/dev/null || true)
  [ -n "$newer" ] || { echo "Hermes WebUI: up to date ($OUT)"; exit 0; }
fi

PNPM_BIN="$(command -v pnpm || true)"
if [ -z "$PNPM_BIN" ] && command -v corepack >/dev/null 2>&1; then
  PNPM_BIN="corepack pnpm"
fi
[ -n "$PNPM_BIN" ] || { echo "Hermes WebUI: pnpm is required (corepack enable && corepack prepare pnpm@latest --activate)." >&2; exit 1; }

if [ "$(id -u)" != 0 ]; then
  echo "Building Hermes WebUI locally into $OUT ..."
  (
    cd "$AGENT"
    $PNPM_BIN --config.engine-strict=false install --filter ./web... --frozen-lockfile --ignore-scripts || $PNPM_BIN --config.engine-strict=false install --filter ./web... --ignore-scripts
    $PNPM_BIN --config.engine-strict=false --dir web exec vite build
  )
  if [ -f "$AGENT/hermes_cli/web_dist/index.html" ]; then
    echo "Hermes WebUI: built into $OUT"
    exit 0
  fi
  if [ -f "$SRC/dist/index.html" ]; then
    rm -rf "$OUT"
    cp -R "$SRC/dist" "$OUT"
    echo "Hermes WebUI: built into $OUT"
    exit 0
  fi
  echo "Hermes WebUI: build finished without index.html" >&2
  exit 1
fi

group=nogroup; getent group nogroup >/dev/null 2>&1 || group=nobody
rm -rf "$WORK"
mkdir -p "$WORK/hermes-agent/hermes_cli" "$WORK/home"
cp "$AGENT/package.json" "$AGENT/pnpm-lock.yaml" "$AGENT/pnpm-workspace.yaml" "$WORK/hermes-agent/"
cp -R "$SRC" "$WORK/hermes-agent/web"
[ -d "$AGENT/apps/shared" ] && mkdir -p "$WORK/hermes-agent/apps" && cp -R "$AGENT/apps/shared" "$WORK/hermes-agent/apps/shared"
rm -rf "$WORK/hermes-agent/web/node_modules" "$WORK/hermes-agent/web/dist"
chown -R "nobody:$group" "$WORK"

systemd-run --wait --pipe --quiet --collect -p User=nobody -p Group="$group" -p ProtectSystem=strict -p ProtectHome=yes \
  -p PrivateTmp=yes -p NoNewPrivileges=yes -p ReadWritePaths="$WORK" -p RuntimeMaxSec=900 -p MemoryMax=2G -p TasksMax=512 \
  /usr/bin/env -i PATH=/usr/local/bin:/usr/bin:/bin HOME="$WORK/home" \
  bash -lc "cd '$WORK/hermes-agent' && ($PNPM_BIN --config.engine-strict=false install --filter ./web... --frozen-lockfile --ignore-scripts || $PNPM_BIN --config.engine-strict=false install --filter ./web... --ignore-scripts) && $PNPM_BIN --config.engine-strict=false --dir web exec vite build"

BUILT="$WORK/hermes-agent/hermes_cli/web_dist"
[ -f "$BUILT/index.html" ] || BUILT="$WORK/hermes-agent/web/dist"
[ -f "$BUILT/index.html" ] || { echo "Hermes WebUI: build made no index.html" >&2; exit 1; }

rm -rf "$OUT.new" "$OUT.old"
cp -R "$BUILT" "$OUT.new"
chown -R root:root "$OUT.new"
chmod -R a+rX,go-w "$OUT.new"
if [ -e "$OUT" ]; then mv "$OUT" "$OUT.old"; fi
mv "$OUT.new" "$OUT"
rm -rf "$OUT.old" "$WORK"
echo "Hermes WebUI: built into $OUT"
