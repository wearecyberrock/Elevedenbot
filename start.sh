#!/usr/bin/env bash
# Start Assimilis V2 on this machine (desktop / Mac / any Linux): the accounts service (login, HES, Wha Gwan) and the
# engine (Hermes, the Core, the Canvas), with the desktop gateway on. Open http://127.0.0.1:${PORT}/ afterwards.
#
#   ./start.sh                 start (first run asks you to set the owner password)
#   ASSIMILIS_HOME=~/x ./start.sh   keep everything in another folder
#   PORT=9000 ./start.sh
#
# On the VPS use deploy/vps/install.sh instead (nginx + systemd).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PY="${PYTHON:-python3}"
export ASSIMILIS_HOME="${ASSIMILIS_HOME:-$HOME/.assimilis}"
PORT="${PORT:-8787}"
export ASSIMILIS_ACCOUNTS_PORT="${ASSIMILIS_ACCOUNTS_PORT:-8793}"
ACCOUNTS_PORT="$ASSIMILIS_ACCOUNTS_PORT"

export HERMES_HOME="${HERMES_HOME:-$HOME/.hermes}"
export HERMES_WEBUI_STATE_DIR="${HERMES_WEBUI_STATE_DIR:-$ASSIMILIS_HOME/webui}"
export HERMES_WEBUI_HOST="${HERMES_WEBUI_HOST:-127.0.0.1}"
export HERMES_WEBUI_PORT="$PORT"
export ASSIMILIS_GATEWAY=1
export ASSIMILIS_ACCOUNTS_URL="http://127.0.0.1:${ACCOUNTS_PORT}"
export ASSIMILIS_ACCOUNTS_STATE="${ASSIMILIS_ACCOUNTS_STATE:-$ASSIMILIS_HOME/accounts}"
export ASSIMILIS_ORIGIN="${ASSIMILIS_ORIGIN:-http://127.0.0.1:${PORT}}"
export ASSIMILIS_HES="${ASSIMILIS_HES:-1}"
export ASSIMILIS_WAHGWAN_HUB="${ASSIMILIS_WAHGWAN_HUB:-1}"
export ASSIMILIS_HUD_URL="http://127.0.0.1:${PORT}/api/public/hud/summon"
export ASSIMILIS_HUD_TOKEN_FILE="$HERMES_WEBUI_STATE_DIR/hud_token"

mkdir -p "$ASSIMILIS_HOME" "$HERMES_WEBUI_STATE_DIR"
chmod 700 "$ASSIMILIS_HOME"

# 1. The one Assimilis login: the owner account, made once.
if [[ ! -f "$ASSIMILIS_ACCOUNTS_STATE/accounts.sqlite" ]]; then
  echo "First run: set the Assimilis owner password (12+ characters)."
  "$PY" "$ROOT/controlplane/accounts_cli.py" --state "$ASSIMILIS_ACCOUNTS_STATE" init-creator
fi

# 2. The hologram panels tool for Hermes (hud_display), installed into the Hermes home.
if [[ -d "$HERMES_HOME" ]]; then
  mkdir -p "$HERMES_HOME/plugins"
  rm -rf "$HERMES_HOME/plugins/hud_display"
  cp -R "$ROOT/server/hermes-plugins/hud_display" "$HERMES_HOME/plugins/hud_display"
  touch "$HERMES_HOME/.env"
  grep -q '^ASSIMILIS_HUD_URL=' "$HERMES_HOME/.env" || echo "ASSIMILIS_HUD_URL=$ASSIMILIS_HUD_URL" >> "$HERMES_HOME/.env"
  grep -q '^ASSIMILIS_HUD_TOKEN_FILE=' "$HERMES_HOME/.env" || echo "ASSIMILIS_HUD_TOKEN_FILE=$ASSIMILIS_HUD_TOKEN_FILE" >> "$HERMES_HOME/.env"
else
  echo "Note: no Hermes home at $HERMES_HOME yet. Install Hermes Agent, then run ./start.sh again for the panels tool."
fi

# 2b. Hermes Agent: the copy in this repository (hermes-agent/, the Assimilis build with the TUI), and its bundled
#     skills installed into the Hermes home (the Core shows them as nodes).
export HERMES_WEBUI_AGENT_DIR="${HERMES_WEBUI_AGENT_DIR:-$ROOT/hermes-agent}"
export HERMES_WEBUI_PYTHON="${HERMES_WEBUI_PYTHON:-$(command -v "$PY")}"
mkdir -p "$HERMES_HOME"
( cd "$HERMES_WEBUI_AGENT_DIR" && "$PY" -c "from tools.skills_sync import sync_skills; sync_skills(quiet=True)" ) \
  || echo "Note: could not install the Hermes skills (are the agent's packages installed? see README)."
( cd "$HERMES_WEBUI_AGENT_DIR" && "$PY" -m hermes_cli.main plugins enable hud_display >/dev/null 2>&1 ) || true

# 3. The accounts service (login, HES, Wha Gwan hub) in the background; the engine in the foreground.
( cd "$ROOT/controlplane" && exec "$PY" deployment_app.py ) &
ACCOUNTS_PID=$!
trap 'kill "$ACCOUNTS_PID" 2>/dev/null || true' EXIT INT TERM
echo "Assimilis: http://127.0.0.1:${PORT}/"
cd "$ROOT/server"
"$PY" server.py
