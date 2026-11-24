#!/usr/bin/env bash
# Build the real Grokbot Override GUI (components/botkit -> server/static/botkit-real).
# Mirrors components/carmic/build.sh: built files stay out of git (.gitignore).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
OUT="${BOTKIT_STATIC_DIR:-$ROOT/server/static/botkit-real}"

if [[ "${1:-}" != "--force" && -f "$OUT/index.html" && -f "$OUT/botkit-app.js" ]]; then
  newer="$(find "$HERE/src" "$HERE/assimilis-sdk.tsx" "$HERE/assimilis-main.tsx" "$HERE/package-lock.json" \
    -type f -newer "$OUT/botkit-app.js" -print -quit 2>/dev/null || true)"
  if [[ -z "$newer" ]]; then
    echo "Bot Kit real GUI: up to date ($OUT)"
    exit 0
  fi
fi

command -v node >/dev/null 2>&1 || { echo "Bot Kit real GUI: Node.js is required." >&2; exit 1; }

cd "$HERE"
if [[ ! -d node_modules/esbuild || ! -d node_modules/react ]]; then
  npm ci --no-audit --no-fund --registry=https://registry.npmjs.org
fi

mkdir -p "$OUT.new"
node -e '
const path = require("node:path");
const { build } = require("esbuild");
const here = process.cwd();
const outFile = path.resolve(process.argv[1], "botkit-app.js");
build({
  entryPoints: [path.join(here, "assimilis-main.tsx")],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": "\"production\"",
    "__GBO_PROBE__": "false"
  },
  alias: {
    "@hermes/plugin-sdk": path.join(here, "assimilis-sdk.tsx")
  },
  plugins: [{
    name: "resolve-novnc",
    setup(b) {
      b.onResolve({ filter: /novnc-rfb\.mjs$/ }, () => ({
        path: path.join(here, "vendor", "novnc-rfb.mjs")
      }));
    }
  }],
  outfile: outFile
}).catch(err => { console.error(err); process.exit(1); });
' "$OUT.new"

cat > "$OUT.new/index.html" <<'HTML'
<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Bot Kit · Assimilis</title>
  <link rel="icon" type="image/svg+xml" href="/static/favicon.svg">
</head>
<body>
  <div id="botkit-root"></div>
  <script type="module" src="/botkit/botkit-app.js"></script>
</body>
</html>
HTML

cp "$HERE/LICENSE-APACHE-2.0" "$HERE/LICENSE-HERMES-AGENT-MIT" "$HERE/LICENSE-THIRD-PARTY-MIT" "$HERE/NOTICE.md" "$HERE/NOTICE-computer-viewer.md" "$OUT.new/"

rm -rf "$OUT.old"
[[ -e "$OUT" ]] && mv "$OUT" "$OUT.old"
mv "$OUT.new" "$OUT"
rm -rf "$OUT.old"
echo "Bot Kit real GUI: built into $OUT"
