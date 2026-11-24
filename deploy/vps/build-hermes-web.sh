#!/usr/bin/env bash
# Build Hermes WebUI (hermes-agent/web) into hermes-agent/hermes_cli/web_dist on the host.
# Built files stay out of git (Assimilis V2 rule). Works on both desktop (non-root) and VPS (as root,
# running npm in a nobody systemd sandbox just like deploy/vps/build-carmic.sh).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIVE="${ASSIMILIS_LIVE:-$(cd "$SCRIPT_DIR/../.." && pwd)}"
SRC="$LIVE/hermes-agent/web"
OUT="${HERMES_WEB_DIST:-$LIVE/hermes-agent/hermes_cli/web_dist}"
WORK="${ASSIMILIS_HERMES_WEB_BUILD:-/var/lib/assimilis-hermes-web-build}"

[ -f "$SRC/package.json" ] || { echo "no Hermes WebUI source at $SRC"; exit 1; }

if [ "${1:-}" != "--force" ] && [ -f "$OUT/index.html" ]; then
  newer=$(find "$SRC/src" "$SRC/index.html" "$SRC/package.json" "$SRC/vite.config.ts" \
    -type f -newer "$OUT/index.html" -print -quit 2>/dev/null || true)
  [ -n "$newer" ] || { echo "Hermes WebUI: up to date ($OUT)"; exit 0; }
fi

if [ "$(id -u)" != 0 ]; then
  echo "Building Hermes WebUI locally into $OUT ..."
  (
    cd "$SRC"
    if [ -f package-lock.json ]; then
      npm ci --no-audit --no-fund
    else
      npm install --no-audit --no-fund
    fi
    npm run build
  )
  if [ -f "$LIVE/hermes-agent/hermes_cli/web_dist/index.html" ]; then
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
cp -R "$SRC" "$WORK/hermes-agent/web"
rm -rf "$WORK/hermes-agent/web/node_modules" "$WORK/hermes-agent/web/dist"
chown -R "nobody:$group" "$WORK"

systemd-run --wait --pipe --quiet --collect -p User=nobody -p Group="$group" -p ProtectSystem=strict -p ProtectHome=yes \
  -p PrivateTmp=yes -p NoNewPrivileges=yes -p ReadWritePaths="$WORK" -p RuntimeMaxSec=900 -p MemoryMax=2G -p TasksMax=512 \
  /usr/bin/env -i PATH=/usr/local/bin:/usr/bin:/bin HOME="$WORK/home" npm_config_cache="$WORK/home/.npm" \
  bash -lc "cd '$WORK/hermes-agent/web' && (test -f package-lock.json && npm ci --no-audit --no-fund || npm install --no-audit --no-fund) && npm run build"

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
