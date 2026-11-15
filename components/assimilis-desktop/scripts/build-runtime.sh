#!/usr/bin/env bash
# Builds the Assimilis runtime that ships inside the desktop app (plan: 2026-11-15-JARVIS-COMPLETE-PLAN.md, phase A):
# a private Python 3.14 (python-build-standalone, through uv), the World server (webui) and the Hermes agent
# (eden-agent) with their dependencies. The same code as the VPS; the desktop starts it on 127.0.0.1.
#   bash scripts/build-runtime.sh [out-dir]      (default: runtime/ next to this app)
# Needs: uv, rsync or cp, network for pip. Works on Linux, macOS and Windows (Git Bash on the CI runner).
set -euo pipefail

APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="$(cd "$APP/../.." && pwd)"
OUT="${1:-$APP/runtime}"
AGENT_SRC="$REPO/ElevEden Platform/eden-agent"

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
"$PY" -m pip install --disable-pip-version-check --no-warn-script-location -q -r "$REPO/webui/requirements.txt"
"$PY" - "$AGENT_SRC/pyproject.toml" > "$OUT/agent-requirements.txt" <<'PYEOF'
import sys, tomllib
for r in tomllib.load(open(sys.argv[1], "rb"))["project"]["dependencies"]:
    print(r)
PYEOF
"$PY" -m pip install --disable-pip-version-check --no-warn-script-location -q -r "$OUT/agent-requirements.txt" edge-tts

# 3. The code: the World server and the agent, without tests, docs or caches.
copy_tree() {  # src dst, then excludes
  local src="$1" dst="$2"; shift 2
  mkdir -p "$dst"
  (cd "$src" && tar --exclude-vcs "$@" --exclude='__pycache__' --exclude='*.pyc' --exclude='node_modules' -cf - .) | (cd "$dst" && tar -xf -)
}
copy_tree "$REPO/webui" "$OUT/webui" --exclude='./tests' --exclude='./docs' --exclude='./.venv' --exclude='./CHANGELOG.md' --exclude='./deployment/desktop-updates'
copy_tree "$AGENT_SRC" "$OUT/hermes" --exclude='./tests' --exclude='./contributors' --exclude='./website' --exclude='./docs' --exclude='./.venv' --exclude='./venv'
find "$OUT/python" -type d -name '__pycache__' -prune -exec rm -rf {} + 2>/dev/null || true
find "$OUT/python" -type d \( -name 'tests' -o -name 'test' \) -path '*site-packages*' -prune -exec rm -rf {} + 2>/dev/null || true

# 4. Prove it starts: import the agent from the bundle.
(cd "$OUT/hermes" && "$PY" -c "import sys; sys.path.insert(0, '.'); import run_agent; print('runtime ok')")
du -sh "$OUT" 2>/dev/null || true
