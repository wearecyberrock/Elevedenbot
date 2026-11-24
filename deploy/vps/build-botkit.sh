#!/usr/bin/env bash
# Build the real Bot Kit (Grokbot Override) GUI on the server/host into server/static/botkit-real.
# Mirrors deploy/vps/build-carmic.sh (runs npm/esbuild as nobody in a systemd sandbox when run as root).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIVE="${ASSIMILIS_LIVE:-$(cd "$SCRIPT_DIR/../.." && pwd)}"
SRC="$LIVE/components/botkit"
OUT="${BOTKIT_STATIC_DIR:-$LIVE/server/static/botkit-real}"
WORK="${ASSIMILIS_BOTKIT_BUILD:-/var/lib/assimilis-botkit-build}"

[ -f "$SRC/build.sh" ] || { echo "no Bot Kit source at $SRC"; exit 1; }
if [ "$(id -u)" != 0 ]; then exec bash "$SRC/build.sh" "$@"; fi

if [ "${1:-}" != "--force" ] && [ -f "$OUT/index.html" ] && [ -f "$OUT/botkit-app.js" ]; then
  newer=$(find "$SRC/src" "$SRC/assimilis-sdk.tsx" "$SRC/assimilis-main.tsx" "$SRC/package-lock.json" \
    -type f -newer "$OUT/botkit-app.js" -print -quit 2>/dev/null || true)
  [ -n "$newer" ] || { echo "Bot Kit real GUI: up to date ($OUT)"; exit 0; }
fi

group=nogroup; getent group nogroup >/dev/null 2>&1 || group=nobody
rm -rf "$WORK"
mkdir -p "$WORK/components" "$WORK/home"
cp -R "$SRC" "$WORK/components/botkit"
rm -rf "$WORK/components/botkit/node_modules"
chown -R "nobody:$group" "$WORK"

systemd-run --wait --pipe --quiet --collect -p User=nobody -p Group="$group" -p ProtectSystem=strict -p ProtectHome=yes \
  -p PrivateTmp=yes -p NoNewPrivileges=yes -p ReadWritePaths="$WORK" -p RuntimeMaxSec=900 -p MemoryMax=2G -p TasksMax=512 \
  /usr/bin/env -i PATH=/usr/local/bin:/usr/bin:/bin HOME="$WORK/home" npm_config_cache="$WORK/home/.npm" \
  BOTKIT_STATIC_DIR="$WORK/out" bash "$WORK/components/botkit/build.sh" --force

[ -f "$WORK/out/index.html" ] && [ -f "$WORK/out/botkit-app.js" ] || { echo "Bot Kit real GUI: build produced no output" >&2; exit 1; }

rm -rf "$OUT.new" "$OUT.old"
cp -R "$WORK/out" "$OUT.new"
chown -R root:root "$OUT.new"
chmod -R a+rX,go-w "$OUT.new"
if [ -e "$OUT" ]; then mv "$OUT" "$OUT.old"; fi
mv "$OUT.new" "$OUT"
rm -rf "$OUT.old" "$WORK"
echo "Bot Kit real GUI: built into $OUT"
