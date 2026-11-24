#!/usr/bin/env bash
# Build Hermes WebUI (hermes-agent/web) into hermes-agent/hermes_cli/web_dist on the host.
# Built files stay out of git (Assimilis V2 rule). Uses the pinned pnpm workspace in hermes-agent/
# and works on both desktop (non-root) and VPS (as root, running in a nobody systemd sandbox).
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

PNPM_VER=$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print((d.get("packages") or {}).get("pnpm",{}).get("version") or "12.15.0")' "$AGENT/pm/lock.json" 2>/dev/null || echo "12.15.0")

# Prefer Hermes's managed Node >=26 if present, else system node.
NODE_DIR=""
for cand in /root/.hermes/tools/node-26*/bin "${HOME:-/nonexistent}/.hermes/tools/node-26*/bin"; do
  if [ -x "$cand/node" ]; then
    NODE_DIR="$cand"
    break
  fi
done

if [ "$(id -u)" != 0 ]; then
  echo "Building Hermes WebUI locally into $OUT (pnpm@$PNPM_VER) ..."
  (
    cd "$AGENT"
    [ -n "$NODE_DIR" ] && export PATH="$NODE_DIR:$PATH"
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 npx --yes "pnpm@$PNPM_VER" install --filter web... --frozen-lockfile --config.engine-strict=false
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 HERMES_WEB_BUILD_LIGHT=1 npx --yes "pnpm@$PNPM_VER" --filter web run build
  )
  [ -f "$OUT/index.html" ] || { echo "Hermes WebUI: build finished without index.html" >&2; exit 1; }
  echo "Hermes WebUI: built into $OUT"
  exit 0
fi

group=nogroup; getent group nogroup >/dev/null 2>&1 || group=nobody
rm -rf "$WORK"
mkdir -p "$WORK/hermes-agent/hermes_cli" "$WORK/hermes-agent/apps" "$WORK/hermes-agent/pm" "$WORK/hermes-agent/scripts" "$WORK/home"
cp "$AGENT/package.json" "$AGENT/pnpm-workspace.yaml" "$AGENT/pnpm-lock.yaml" "$WORK/hermes-agent/"
[ -f "$AGENT/.npmrc" ] && cp "$AGENT/.npmrc" "$WORK/hermes-agent/"
[ -f "$AGENT/pm/lock.json" ] && cp "$AGENT/pm/lock.json" "$WORK/hermes-agent/pm/"
cp -R "$AGENT/apps/shared" "$WORK/hermes-agent/apps/shared"
cp -R "$AGENT/scripts/build" "$WORK/hermes-agent/scripts/build"
cp -R "$SRC" "$WORK/hermes-agent/web"
rm -rf "$WORK/hermes-agent/web/node_modules" "$WORK/hermes-agent/web/dist"

SANDBOX_PATH="/usr/local/bin:/usr/bin:/bin"
if [ -n "$NODE_DIR" ]; then
  mkdir -p "$WORK/node-tool"
  cp -R "$(dirname "$NODE_DIR")"/* "$WORK/node-tool/"
  SANDBOX_PATH="$WORK/node-tool/bin:$SANDBOX_PATH"
fi
chown -R "nobody:$group" "$WORK"

systemd-run --wait --pipe --quiet --collect -p User=nobody -p Group="$group" -p ProtectSystem=strict -p ProtectHome=yes \
  -p PrivateTmp=yes -p NoNewPrivileges=yes -p ReadWritePaths="$WORK" -p RuntimeMaxSec=900 -p MemoryMax=2G -p TasksMax=512 \
  /usr/bin/env -i PATH="$SANDBOX_PATH" HOME="$WORK/home" npm_config_cache="$WORK/home/.npm" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 HERMES_WEB_BUILD_LIGHT=1 \
  bash -lc "cd '$WORK/hermes-agent' && npx --yes 'pnpm@$PNPM_VER' install --filter web... --frozen-lockfile --config.engine-strict=false && npx --yes 'pnpm@$PNPM_VER' --filter web run build"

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
