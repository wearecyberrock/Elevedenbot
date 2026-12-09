#!/usr/bin/env bash
# Start Assimilis Desktop directly from source (macOS / Linux / WSL / Git Bash).
# Uses a local .venv (hash-stamped so repeat boots skip installs in 0ms), a clean gitignored
# data/ folder, and a stable port (default http://127.0.0.1:8780/world).
#
#   ./start.sh                 start local Assimilis World + accounts service
#   ./start.sh --mcp           start stdio MCP server (for Antigravity / Claude / Codex / OpenMausBot)
#   ASSIMILIS_PORT=9000 ./start.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV="$ROOT/.venv"
STAMP="$VENV/.assimilis-deps.sha256"

# Detect --mcp so zero non-JSON lines go to stdout
IS_MCP=0
for arg in "$@"; do
  if [ "$arg" = "--mcp" ]; then IS_MCP=1; fi
done
log() {
  if [ "$IS_MCP" = "1" ]; then echo "$*" >&2; else echo "$*"; fi
}

# Find system Python 3.12+
SYS_PY="${PYTHON:-}"
if [ -z "$SYS_PY" ]; then
  for cand in python3 python; do
    if command -v "$cand" >/dev/null 2>&1; then SYS_PY="$cand"; break; fi
  done
fi
if [ -z "$SYS_PY" ]; then
  log "[assimilis] Error: Python 3.12+ is required. Install Python or uv first."
  exit 1
fi

# Locate venv python
venv_py() {
  if [ -x "$VENV/bin/python" ]; then echo "$VENV/bin/python"
  elif [ -x "$VENV/Scripts/python.exe" ]; then echo "$VENV/Scripts/python.exe"
  else echo ""; fi
}

PY="$(venv_py)"
if [ -z "$PY" ]; then
  log "[assimilis] Creating local .venv..."
  if command -v uv >/dev/null 2>&1; then
    uv venv "$VENV" --python "$SYS_PY" >&2
  else
    "$SYS_PY" -m venv "$VENV" >&2
  fi
  PY="$(venv_py)"
fi

WANT_HASH="$("$PY" "$ROOT/scripts/bootstrap_local.py" --print-deps-hash)"
HAVE_HASH="$(cat "$STAMP" 2>/dev/null || true)"

if [ "$WANT_HASH" != "$HAVE_HASH" ]; then
  log "[assimilis] Installing/updating Python dependencies into .venv (one-time)..."
  REQ_TMP="$VENV/.hermes-reqs.txt"
  OVR_TMP="$VENV/.hermes-overrides.txt"
  "$PY" - "$ROOT/hermes-agent/pyproject.toml" "$REQ_TMP" "$OVR_TMP" <<'PYEOF'
import re, sys, tomllib
data = tomllib.load(open(sys.argv[1], "rb"))
reqs = []
for raw in data.get("project", {}).get("dependencies", []):
    # hermes-agent pins python_version >= '3.14' for upstream updater compat;
    # strip that gate on Python 3.11-3.13 so core deps (ruamel.yaml, openai, croniter, ...) install cleanly.
    if raw.startswith("ruamel.yaml.clib"):
        continue
    cleaned = re.sub(r";\s*python_version\s*>=\s*['\"]3\.14['\"]\s*$", "", raw)
    cleaned = re.sub(r"python_version\s*>=\s*['\"]3\.14['\"]\s+and\s+", "", cleaned)
    cleaned = re.sub(r"\s+and\s+python_version\s*>=\s*['\"]3\.14['\"]", "", cleaned)
    reqs.append(cleaned)
open(sys.argv[2], "w", encoding="utf-8").write("\n".join(reqs) + "\n")
overrides = data.get("tool", {}).get("uv", {}).get("override-dependencies", [])
open(sys.argv[3], "w", encoding="utf-8").write("\n".join(overrides) + "\n")
PYEOF
  if command -v uv >/dev/null 2>&1; then
    uv pip install --python "$PY" -q -r "$ROOT/server/requirements.txt" >&2
    uv pip install --python "$PY" -q --override "$OVR_TMP" -r "$REQ_TMP" >&2
  else
    "$PY" -m pip install --disable-pip-version-check -q -r "$ROOT/server/requirements.txt" >&2
    "$PY" -m pip install --disable-pip-version-check -q -r "$REQ_TMP" >&2
  fi
  printf '%s\n' "$WANT_HASH" > "$STAMP"
fi

exec "$PY" "$ROOT/scripts/bootstrap_local.py" "$@"
