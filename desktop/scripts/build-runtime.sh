#!/usr/bin/env bash
# Builds the Assimilis runtime that ships inside the desktop app (plan: 2026-11-15-JARVIS-COMPLETE-PLAN.md, phase A):
# a private Python 3.14 (python-build-standalone, through uv), the engine (server/) and the Hermes agent
# (hermes-agent/), plus the accounts service (controlplane/), HES and Wha Gwan (organelle/) and the vault seed, with their dependencies. The same code as the VPS; the desktop starts it on 127.0.0.1.
#   bash scripts/build-runtime.sh [out-dir]      (default: runtime/ next to this app)
# It also carries Open Higgsfield's own app as a small Node server (step 3b), run by the desktop app's own Node.
# Needs: uv, rsync or cp, network for pip; node and npm for step 3b. Works on Linux, macOS and Windows (Git Bash on the CI runner).
set -euo pipefail

APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="$(cd "$APP/.." && pwd)"
OUT="${1:-$APP/runtime}"
AGENT_SRC="$REPO/hermes-agent"

rm -rf "$OUT"; mkdir -p "$OUT"

# 1. The interpreter: uv's standalone CPython 3.14, copied (it is relocatable).
uv python install 3.14 >/dev/null
PYBIN="$(uv python find 3.14)"
PYDIR="$(cd "$(dirname "$PYBIN")" && pwd -P)"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) ROOT="$PYDIR" ;; *) ROOT="$(dirname "$PYDIR")" ;; esac
cp -a "$ROOT/." "$OUT/python/"
find "$OUT/python" -name EXTERNALLY-MANAGED -delete
if [ -x "$OUT/python/python.exe" ]; then PY="$OUT/python/python.exe"; else PY="$(ls "$OUT"/python/bin/python3.14 | head -1)"; fi

# 2. Dependencies: the World's, then the agent's own list (the agent runs from its source folder, as on the VPS),
#    and the free neural voice.
"$PY" -m pip install --disable-pip-version-check --no-warn-script-location -q -r "$REPO/server/requirements.txt"
"$PY" - "$AGENT_SRC/pyproject.toml" "$OUT/agent-overrides.txt" > "$OUT/agent-requirements.txt" <<'PYEOF'
import sys, tomllib
project = tomllib.load(open(sys.argv[1], "rb"))
for r in project["project"]["dependencies"]:
    print(r)
# The agent's own uv overrides (e.g. Pillow 13 over browser-harness's exact pillow pin): pip cannot apply them, uv can.
with open(sys.argv[2], "w") as f:
    f.write("\n".join(project.get("tool", {}).get("uv", {}).get("override-dependencies", [])) + "\n")
PYEOF
uv pip install --python "$PY" --break-system-packages -q --override "$OUT/agent-overrides.txt" -r "$OUT/agent-requirements.txt" edge-tts

# 3. The code: the World server and the agent, without tests, docs or caches.
copy_tree() {  # src dst, then excludes
  local src="$1" dst="$2"; shift 2
  mkdir -p "$dst"
  (cd "$src" && tar --exclude-vcs "$@" --exclude='__pycache__' --exclude='*.pyc' --exclude='node_modules' -cf - .) | (cd "$dst" && tar -xf -)
}
# Build in-repo agent GUIs/bundles before copying server/ and hermes-agent/ (Assimilis V3 Slice 2: Desktop = VPS parity).
if command -v node >/dev/null 2>&1; then
  bash "$REPO/components/carmic/build.sh" || echo "note: Carmic's editor not built (its screen will say so)"
  if [ -f "$REPO/components/botkit/build.sh" ]; then
    bash "$REPO/components/botkit/build.sh" || echo "note: Bot Kit GUI not built (fallback screen stays active)"
  fi
  if [ -f "$REPO/deploy/vps/build-hermes-web.sh" ]; then
    bash "$REPO/deploy/vps/build-hermes-web.sh" || echo "note: Hermes WebUI frontend not built"
  fi
fi
copy_tree "$REPO/server" "$OUT/server" --exclude='./tests' --exclude='./docs' --exclude='./.venv' --exclude='./CHANGELOG.md' --exclude='./deployment/desktop-updates'
# Assimilis V2/V3: the accounts service (the one login, HES, Wha Gwan hub), the agents and the vault seed, laid out as in the
# repository so their path lookups work unchanged.
copy_tree "$REPO/controlplane" "$OUT/controlplane" --exclude='./tests'
copy_tree "$REPO/organelle" "$OUT/organelle" --exclude='./*/tests' --exclude='./channels/wahgwan/tests'
# Wha Gwan's linked phones: the link's packages (Chrome itself is the one installed on the computer; no download).
if command -v npm >/dev/null 2>&1; then
  (cd "$OUT/organelle/channels/wahgwan/link" && PUPPETEER_SKIP_DOWNLOAD=1 npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent) \
    || echo "note: Wha Gwan link packages not installed (linked phones will be off)"
fi
# OpenMausBot: self-contained ESM server bundle (dist-server/) + web UI (dist/), launched by Electron's own Node.
if command -v node >/dev/null 2>&1 && [ -f "$REPO/components/openmausbot/build.sh" ]; then
  if bash "$REPO/components/openmausbot/build.sh"; then
    mkdir -p "$OUT/components/openmausbot"
    copy_tree "$REPO/components/openmausbot/dist" "$OUT/components/openmausbot/dist"
    copy_tree "$REPO/components/openmausbot/dist-server" "$OUT/components/openmausbot/dist-server"
    for f in LICENSE NOTICE LICENSING.md package.json; do
      [ -f "$REPO/components/openmausbot/$f" ] && cp "$REPO/components/openmausbot/$f" "$OUT/components/openmausbot/$f"
    done
    echo "openmausbot ok"
  else
    echo "note: OpenMausBot not built"
  fi
fi
# Assimilis V3 Slice 3: OpenCode, Open Design & T3 Code built from pinned components/ submodules.
if [ "${ASSIMILIS_SKIP_OPENCODE:-}" != "1" ] && command -v bun >/dev/null 2>&1 && [ -f "$REPO/components/opencode/package.json" ]; then
  if bash "$REPO/deploy/vps/build-opencode.sh"; then
    mkdir -p "$OUT/components/opencode/bin"
    cp -a "$REPO/components/opencode/bin/." "$OUT/components/opencode/bin/"
    [ -f "$REPO/components/opencode/LICENSE" ] && cp "$REPO/components/opencode/LICENSE" "$OUT/components/opencode/LICENSE"
    echo "opencode ok"
  else
    echo "note: OpenCode not built"
  fi
fi
if [ "${ASSIMILIS_SKIP_OPENDESIGN:-}" != "1" ] && command -v node >/dev/null 2>&1 && [ -f "$REPO/components/opendesign/package.json" ]; then
  if bash "$REPO/deploy/vps/build-opendesign.sh"; then
    mkdir -p "$OUT/components/opendesign/apps/daemon"
    copy_tree "$REPO/components/opendesign/apps/daemon/dist" "$OUT/components/opendesign/apps/daemon/dist"
    [ -d "$REPO/components/opendesign/apps/web/out" ] && copy_tree "$REPO/components/opendesign/apps/web/out" "$OUT/components/opendesign/apps/web/out"
    [ -d "$REPO/components/opendesign/apps/web/dist" ] && copy_tree "$REPO/components/opendesign/apps/web/dist" "$OUT/components/opendesign/apps/web/dist"
    for f in LICENSE NOTICE package.json; do
      [ -f "$REPO/components/opendesign/$f" ] && cp "$REPO/components/opendesign/$f" "$OUT/components/opendesign/$f"
    done
    echo "opendesign ok"
  else
    echo "note: Open Design not built"
  fi
fi
if [ "${ASSIMILIS_SKIP_T3CODE:-}" != "1" ] && command -v node >/dev/null 2>&1 && [ -f "$REPO/components/t3code/package.json" ]; then
  if bash "$REPO/deploy/vps/build-t3code.sh"; then
    mkdir -p "$OUT/components/t3code/apps/server"
    copy_tree "$REPO/components/t3code/apps/server/dist" "$OUT/components/t3code/apps/server/dist"
    [ -d "$REPO/components/t3code/apps/web/dist" ] && copy_tree "$REPO/components/t3code/apps/web/dist" "$OUT/components/t3code/apps/web/dist"
    for f in LICENSE NOTICE package.json; do
      [ -f "$REPO/components/t3code/$f" ] && cp "$REPO/components/t3code/$f" "$OUT/components/t3code/$f"
    done
    echo "t3code ok"
  else
    echo "note: T3 Code not built"
  fi
fi
# Folders V1 had and V2 may not (runtime/ is gone in V2): copied when they exist.
for extra in runtime assimilis-memory assimilis-vault; do
  if [ -d "$REPO/$extra" ]; then copy_tree "$REPO/$extra" "$OUT/$extra"; fi
done
copy_tree "$AGENT_SRC" "$OUT/hermes" --exclude='./tests' --exclude='./contributors' --exclude='./website' --exclude='./docs' --exclude='./.venv' --exclude='./venv'
find "$OUT/python" -type d -name '__pycache__' -prune -exec rm -rf {} + 2>/dev/null || true
find "$OUT/python" -type d \( -name 'tests' -o -name 'test' \) -path '*site-packages*' -prune -exec rm -rf {} + 2>/dev/null || true

# 3b. Open Higgsfield's own app (components/open-higgsfield, a Next.js app), built as a self-contained server that the
#     desktop app starts beside the World's, so its real screen works on this computer with no server elsewhere
#     (components/open-higgsfield/ASSIMILIS.md). Needs node and npm, and the npm registry for the app's own packages.
#       ASSIMILIS_SKIP_OPEN_HIGGSFIELD=1         leave it out (the card then shows the Assimilis studio only)
#       ASSIMILIS_OPEN_HIGGSFIELD_BUILD=<dir>    build in a copy that already has its packages installed
if [ "${ASSIMILIS_SKIP_OPEN_HIGGSFIELD:-}" != "1" ]; then
  OHF_BUILD="${ASSIMILIS_OPEN_HIGGSFIELD_BUILD:-}"
  if [ -z "$OHF_BUILD" ]; then
    OHF_BUILD="$(mktemp -d)/open-higgsfield"
    copy_tree "$REPO/components/open-higgsfield" "$OHF_BUILD"
    (cd "$OHF_BUILD" && npm install --no-audit --no-fund --loglevel=error)
  fi
  # The one change to the copy: its address under the World's, and a server that carries what it needs.
  cat > "$OHF_BUILD/next.config.ts" <<'CONFIG'
import type { NextConfig } from "next";

// Written by components/assimilis-desktop/scripts/build-runtime.sh: Assimilis serves this app at /higgsfield.
const nextConfig: NextConfig = { basePath: "/higgsfield", output: "standalone" };

export default nextConfig;
CONFIG
  (cd "$OHF_BUILD" && rm -rf .next && NEXT_TELEMETRY_DISABLED=1 node node_modules/next/dist/bin/next build >/dev/null)
  rm -rf "$OUT/open-higgsfield"; mkdir -p "$OUT/open-higgsfield/.next"
  cp -a "$OHF_BUILD/.next/standalone/." "$OUT/open-higgsfield/"
  cp -a "$OHF_BUILD/.next/static" "$OUT/open-higgsfield/.next/static"
  if [ -d "$OHF_BUILD/public" ]; then cp -a "$OHF_BUILD/public" "$OUT/open-higgsfield/public"; fi
  test -f "$OUT/open-higgsfield/server.js" && echo "open-higgsfield ok"
fi

# 4. Prove it starts: import the agent from the bundle.
(cd "$OUT/hermes" && "$PY" -c "import sys; sys.path.insert(0, '.'); import run_agent; print('runtime ok')")
du -sh "$OUT" 2>/dev/null || true
