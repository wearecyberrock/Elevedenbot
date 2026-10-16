#!/usr/bin/env bash
# Starts God's Eye View (by Bilawal Sidhu, MIT; vendored in ../gods-eye-view) as Chappa's 3D map viewer on
# 127.0.0.1:4173 under /chappa/viewer/, framable only by pages of the same origin. ElevEden proxies it behind its
# own login at /chappa/viewer/ and Nose posts each investigation's fused findings into it as pins.
#
#   CHAPPA_GODEYE_DIR   the God's Eye View checkout (default: ../gods-eye-view next to this app)
#   PORT                default 4173 (must match CHAPPA_GODEYE_URL)
#
# With a production build present (cd "$CHAPPA_GODEYE_DIR" && npx vite build --base /chappa/viewer/) the built
# files are served with `vite preview`; otherwise the development server runs (slower first loads).
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
DIR="${CHAPPA_GODEYE_DIR:-$HERE/../gods-eye-view}"
PORT="${PORT:-4173}"
[ -f "$DIR/package.json" ] || { echo "God's Eye View was not found at $DIR (set CHAPPA_GODEYE_DIR)." >&2; exit 1; }
[ -d "$DIR/node_modules" ] || { echo "Install it first: cd \"$DIR\" && npm install" >&2; exit 1; }
cd "$DIR"
export GEV_EMBED_FRAME_ANCESTORS="'self'"
if [ -f dist/index.html ]; then
  exec npx vite preview --base /chappa/viewer/ --host 127.0.0.1 --port "$PORT" --strictPort
fi
exec npx vite --base /chappa/viewer/ --host 127.0.0.1 --port "$PORT" --strictPort
