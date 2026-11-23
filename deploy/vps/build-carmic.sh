#!/usr/bin/env bash
# Build Carmic's editor on the server (its built files are not in git). As root:
#   bash /opt/assimilis/deploy/vps/build-carmic.sh
# deploy.sh runs this after it switches the code; a failure here never stops a deployment (Carmic's screen then says
# the editor is not built). Packages downloaded from npm are never run as root (components/carmic/SOURCE.md): the
# build runs as "nobody" in a systemd sandbox on a copy of the source, and root only copies the result into place.
# Needs Node.js 20.19+ and the npm registry.
set -euo pipefail
LIVE=${ASSIMILIS_LIVE:-/opt/assimilis}
WORK=${ASSIMILIS_CARMIC_BUILD:-/var/lib/assimilis-carmic-build}
OUT="$LIVE/server/static/carmic"
SRC="$LIVE/components/carmic"
[ -f "$SRC/build.sh" ] || { echo "no Carmic source at $SRC"; exit 1; }
if [ "$(id -u)" != 0 ]; then exec bash "$SRC/build.sh" "$@"; fi

# Nothing to do when the built editor is newer than every source file.
if [ "${1:-}" != "--force" ] && [ -f "$OUT/index.html" ]; then
  newer=$(find "$SRC/build/src" "$SRC/build/index.html" "$SRC/build/package-lock.json" "$SRC/build/vite.config.ts" \
    "$SRC/build/public" "$SRC/adapter.mjs" -type f -newer "$OUT/index.html" -print -quit 2>/dev/null || true)
  [ -n "$newer" ] || { echo "Carmic editor: up to date ($OUT)"; exit 0; }
fi

group=nogroup; getent group nogroup >/dev/null 2>&1 || group=nobody
rm -rf "$WORK"
mkdir -p "$WORK/components" "$WORK/home"
cp -R "$SRC" "$WORK/components/carmic"
rm -rf "$WORK/components/carmic/build/node_modules" "$WORK/components/carmic/dist"
chown -R "nobody:$group" "$WORK"
systemd-run --wait --pipe --quiet --collect -p User=nobody -p Group="$group" -p ProtectSystem=strict -p ProtectHome=yes \
  -p PrivateTmp=yes -p NoNewPrivileges=yes -p ReadWritePaths="$WORK" -p RuntimeMaxSec=900 -p MemoryMax=2G -p TasksMax=512 \
  /usr/bin/env -i PATH=/usr/local/bin:/usr/bin:/bin HOME="$WORK/home" npm_config_cache="$WORK/home/.npm" \
  CARMIC_STATIC_DIR="$WORK/out" bash "$WORK/components/carmic/build.sh" --force
[ -f "$WORK/out/index.html" ] || { echo "Carmic editor: the build made no index.html"; exit 1; }

rm -rf "$OUT.new" "$OUT.old"
cp -R "$WORK/out" "$OUT.new"
chown -R root:root "$OUT.new"
chmod -R a+rX,go-w "$OUT.new"
if [ -e "$OUT" ]; then mv "$OUT" "$OUT.old"; fi
mv "$OUT.new" "$OUT"
rm -rf "$OUT.old" "$WORK"
echo "Carmic editor: built into $OUT"
