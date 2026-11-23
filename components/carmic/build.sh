#!/usr/bin/env bash
# Build Carmic's editor from its source (components/carmic/build: Vite, Pixi, mp4-muxer) into the engine's static
# folder (server/static/carmic), where the World loads it. The output is not committed (.gitignore).
#
#   components/carmic/build.sh            build if the output is missing or older than the source
#   components/carmic/build.sh --force    build again whatever is there
#
# Needs Node.js 20.19+ and, the first time, the npm registry (packages come from the lock file, with their install
# scripts off). start.sh and deploy/vps/deploy.sh call this; it is safe to run by hand.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
SRC="$HERE/build"
DIST="$HERE/dist"
OUT="${CARMIC_STATIC_DIR:-$ROOT/server/static/carmic}"

if [[ "${1:-}" != "--force" && -f "$OUT/index.html" ]]; then
  newer="$(find "$SRC/src" "$SRC/index.html" "$SRC/package-lock.json" "$SRC/vite.config.ts" "$SRC/public" "$HERE/adapter.mjs" \
    -type f -newer "$OUT/index.html" -print -quit 2>/dev/null || true)"
  if [[ -z "$newer" ]]; then echo "Carmic editor: up to date ($OUT)"; exit 0; fi
fi

command -v node >/dev/null 2>&1 || { echo "Carmic editor: Node.js is needed to build it (20.19 or newer)." >&2; exit 1; }

# The limits live in one block in adapter.mjs; the editor source carries a copy (tests/limits.cjs checks it).
cmp -s "$HERE/adapter.mjs" "$SRC/src/adapter.mjs" || cp "$HERE/adapter.mjs" "$SRC/src/adapter.mjs"

cd "$SRC"
if [[ ! -f node_modules/vite/bin/vite.js || package-lock.json -nt node_modules/.package-lock.json ]]; then
  npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org
fi
node node_modules/vite/bin/vite.js build --configLoader runner --emptyOutDir

# Swap the new build in whole, with Carmic's notice and its dependencies' licences beside it, as V1 shipped it.
rm -rf "$OUT.new"
mkdir -p "$(dirname "$OUT")"
cp -R "$DIST" "$OUT.new"
cp "$HERE/PROPRIETARY-NOTICE.txt" "$OUT.new/PROPRIETARY-NOTICE.txt"
cp -R "$HERE/THIRD_PARTY_NOTICES" "$OUT.new/THIRD_PARTY_NOTICES"
# The editor's icons are Lucide's (ISC): their licence goes beside the others in the built folder.
cp "$SRC/src/icons-lucide-LICENSE.txt" "$OUT.new/THIRD_PARTY_NOTICES/lucide-static__LICENSE"
# A list of what was built (file hashes), beside the build: handy for comparing two machines. Skipped without a hash tool.
if command -v shasum >/dev/null 2>&1; then HASH="shasum -a 256"; elif command -v sha256sum >/dev/null 2>&1; then HASH="sha256sum"; else HASH=""; fi
if [[ -n "$HASH" ]]; then ( cd "$OUT.new" && find . -type f ! -name BUILD-SHA256.txt | LC_ALL=C sort | while IFS= read -r f; do $HASH "$f"; done > BUILD-SHA256.txt ); fi
rm -rf "$OUT.old"
[[ -e "$OUT" ]] && mv "$OUT" "$OUT.old"
mv "$OUT.new" "$OUT"
rm -rf "$OUT.old"
echo "Carmic editor: built into $OUT"
