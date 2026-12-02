#!/usr/bin/env bash
# Build OpenMausBot (components/openmausbot -> dist/ + dist-server/) from source.
# Built files stay out of git (.gitignore). Works on Desktop (macOS/Linux) and VPS.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_DIR="${OPENMAUSBOT_STATIC_DIR:-$HERE/dist}"
SERVER_DIR="${OPENMAUSBOT_SERVER_DIR:-$HERE/dist-server}"

if [[ "${1:-}" != "--force" && -f "$DIST_DIR/index.html" && -f "$SERVER_DIR/index.js" ]]; then
  newer="$(find "$HERE/src" "$HERE/server" "$HERE/shared" "$HERE/package.json" "$HERE/vite.config.ts" \
    -type f \( -newer "$DIST_DIR/index.html" -o -newer "$SERVER_DIR/index.js" \) -print -quit 2>/dev/null || true)"
  if [[ -z "$newer" ]]; then
    echo "OpenMausBot: up to date ($DIST_DIR, $SERVER_DIR)"
    exit 0
  fi
fi

command -v node >/dev/null 2>&1 || { echo "OpenMausBot: Node.js is required." >&2; exit 1; }

run_pnpm() {
  if command -v pnpm >/dev/null 2>&1; then
    pnpm "$@"
  else
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 npx --yes pnpm@10.33.0 "$@"
  fi
}

cd "$HERE"
if [[ ! -x node_modules/.bin/vite || ! -d node_modules/esbuild ]]; then
  run_pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=false
fi

echo "OpenMausBot: building web UI into $DIST_DIR ..."
NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=4096" node ./node_modules/vite/bin/vite.js build --outDir "$DIST_DIR"

echo "OpenMausBot: bundling server into $SERVER_DIR ..."
node scripts/bundle-server.mjs

if [[ "$SERVER_DIR" != "$HERE/dist-server" ]]; then
  rm -rf "$SERVER_DIR.new" "$SERVER_DIR.old"
  cp -R "$HERE/dist-server" "$SERVER_DIR.new"
  [[ -e "$SERVER_DIR" ]] && mv "$SERVER_DIR" "$SERVER_DIR.old"
  mv "$SERVER_DIR.new" "$SERVER_DIR"
  rm -rf "$SERVER_DIR.old"
fi

[[ -f "$DIST_DIR/index.html" && -f "$SERVER_DIR/index.js" ]] || {
  echo "OpenMausBot: build produced incomplete output" >&2
  exit 1
}
echo "OpenMausBot: built ($DIST_DIR + $SERVER_DIR)"
