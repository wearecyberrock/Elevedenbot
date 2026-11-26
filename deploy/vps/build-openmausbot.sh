#!/usr/bin/env bash
# Build OpenMausBot (components/openmausbot) on the server/host into dist/ and dist-server/.
# Built files stay out of git (.gitignore). Runs as nobody in a systemd sandbox when run as root.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIVE="${ASSIMILIS_LIVE:-$(cd "$SCRIPT_DIR/../.." && pwd)}"
SRC="$LIVE/components/openmausbot"
DIST_OUT="${OPENMAUSBOT_STATIC_DIR:-$SRC/dist}"
SERVER_OUT="${OPENMAUSBOT_SERVER_DIR:-$SRC/dist-server}"
WORK="${ASSIMILIS_OPENMAUSBOT_BUILD:-/var/lib/assimilis-openmausbot-build}"

[ -f "$SRC/build.sh" ] || { echo "no OpenMausBot source at $SRC"; exit 1; }
if [ "$(id -u)" != 0 ]; then exec bash "$SRC/build.sh" "$@"; fi

if [ "${1:-}" != "--force" ] && [ -f "$DIST_OUT/index.html" ] && [ -f "$SERVER_OUT/index.js" ]; then
  newer=$(find "$SRC/src" "$SRC/server" "$SRC/shared" "$SRC/package.json" "$SRC/vite.config.ts" \
    -type f \( -newer "$DIST_OUT/index.html" -o -newer "$SERVER_OUT/index.js" \) -print -quit 2>/dev/null || true)
  [ -n "$newer" ] || { echo "OpenMausBot: up to date ($DIST_OUT, $SERVER_OUT)"; exit 0; }
fi

group=nogroup; getent group nogroup >/dev/null 2>&1 || group=nobody
rm -rf "$WORK"
mkdir -p "$WORK/components" "$WORK/home"
cp -R "$SRC" "$WORK/components/openmausbot"
rm -rf "$WORK/components/openmausbot/node_modules" "$WORK/components/openmausbot/dist" "$WORK/components/openmausbot/dist-server"
chown -R "nobody:$group" "$WORK"

systemd-run --wait --pipe --quiet --collect -p User=nobody -p Group="$group" -p ProtectSystem=strict -p ProtectHome=yes \
  -p PrivateTmp=yes -p NoNewPrivileges=yes -p ReadWritePaths="$WORK" -p RuntimeMaxSec=1200 -p MemoryMax=4G -p TasksMax=512 \
  /usr/bin/env -i PATH=/usr/local/bin:/usr/bin:/bin HOME="$WORK/home" npm_config_cache="$WORK/home/.npm" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
  bash "$WORK/components/openmausbot/build.sh" --force

[ -f "$WORK/components/openmausbot/dist/index.html" ] && [ -f "$WORK/components/openmausbot/dist-server/index.js" ] || {
  echo "OpenMausBot: build produced no output" >&2
  exit 1
}

for pair in "$WORK/components/openmausbot/dist:$DIST_OUT" "$WORK/components/openmausbot/dist-server:$SERVER_OUT"; do
  from="${pair%%:*}"
  to="${pair#*:}"
  rm -rf "$to.new" "$to.old"
  cp -R "$from" "$to.new"
  chown -R root:root "$to.new"
  chmod -R a+rX,go-w "$to.new"
  [ -e "$to" ] && mv "$to" "$to.old"
  mv "$to.new" "$to"
  rm -rf "$to.old"
done
rm -rf "$WORK"
echo "OpenMausBot: built into $DIST_OUT and $SERVER_OUT"
