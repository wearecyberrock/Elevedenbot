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
export HERMES_WEBUI_CSP_FRAME_EXTRA="${HERMES_WEBUI_CSP_FRAME_EXTRA:-https://*.youtube.com https://*.youtube-nocookie.com https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com}"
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

# 2. Bundled Hermes plugins (hud_display + hermes-bot-kit: texting-style, email-drafts, remote-cua, slack-http).
if [[ -d "$HERMES_HOME" ]]; then
  mkdir -p "$HERMES_HOME/plugins"
  for pdir in "$ROOT/server/hermes-plugins"/*; do
    [[ -d "$pdir" ]] || continue
    pname="$(basename "$pdir")"
    rm -rf "$HERMES_HOME/plugins/$pname"
    cp -R "$pdir" "$HERMES_HOME/plugins/$pname"
  done
  touch "$HERMES_HOME/.env"
  grep -q '^ASSIMILIS_HUD_URL=' "$HERMES_HOME/.env" || echo "ASSIMILIS_HUD_URL=$ASSIMILIS_HUD_URL" >> "$HERMES_HOME/.env"
  grep -q '^ASSIMILIS_HUD_TOKEN_FILE=' "$HERMES_HOME/.env" || echo "ASSIMILIS_HUD_TOKEN_FILE=$ASSIMILIS_HUD_TOKEN_FILE" >> "$HERMES_HOME/.env"
else
  echo "Note: no Hermes home at $HERMES_HOME yet. Install Hermes Agent, then run ./start.sh again for the bundled plugins."
fi

# 2b. Hermes Agent: the copy in this repository (hermes-agent/, the Assimilis build with the TUI), and its bundled
#     skills installed into the Hermes home (the Core shows them as nodes).
export HERMES_WEBUI_AGENT_DIR="${HERMES_WEBUI_AGENT_DIR:-$ROOT/hermes-agent}"
export HERMES_WEBUI_PYTHON="${HERMES_WEBUI_PYTHON:-$(command -v "$PY")}"
mkdir -p "$HERMES_HOME"
( cd "$HERMES_WEBUI_AGENT_DIR" && "$PY" -c "from tools.skills_sync import sync_skills; sync_skills(quiet=True)" ) \
  || echo "Note: could not install the Hermes skills (are the agent's packages installed? see README)."
for plug in hud_display assimilis_canvas assimilis_evolution hes_system agent_delegation texting-style email-drafts remote-cua slack-check slack-connect; do
  ( cd "$HERMES_WEBUI_AGENT_DIR" && "$PY" -m hermes_cli.main plugins enable "$plug" >/dev/null 2>&1 ) || true
done
if [[ -f "$ROOT/components/botkit/build.sh" ]] && command -v node >/dev/null 2>&1; then
  bash "$ROOT/components/botkit/build.sh" || echo "Note: Bot Kit real GUI was not built (run components/botkit/build.sh)."
fi
if [[ -f "$ROOT/components/openmausbot/build.sh" ]] && command -v node >/dev/null 2>&1; then
  bash "$ROOT/components/openmausbot/build.sh" || echo "Note: OpenMausBot was not built (run components/openmausbot/build.sh)."
fi

# 2c. Wha Gwan's linked phones (WhatsApp Web through Chrome): the link runs as you, its sockets in a private folder.
LINK_DIR="$ROOT/organelle/channels/wahgwan/link"
export ASSIMILIS_LINK_RUN="$ASSIMILIS_HOME/run"
# A Unix socket path must stay short (about 104 characters): a deep home folder uses /tmp/assimilis-<uid> instead.
if [ ${#ASSIMILIS_LINK_RUN} -gt 70 ]; then
  short="/tmp/assimilis-$(id -u)"
  mkdir -p -m 700 "$short"
  if [ ! -L "$short" ] && [ -O "$short" ]; then ASSIMILIS_LINK_RUN="$short"; fi
fi
mkdir -p "$ASSIMILIS_LINK_RUN" "$ASSIMILIS_HOME/wahgwan-link" && chmod 700 "$ASSIMILIS_LINK_RUN" "$ASSIMILIS_HOME/wahgwan-link"
CHROME="${CHROME:-}"
for c in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "/Applications/Chromium.app/Contents/MacOS/Chromium" \
         "$(command -v google-chrome 2>/dev/null)" "$(command -v chromium 2>/dev/null)" "$(command -v chromium-browser 2>/dev/null)" \
         /opt/pw-browsers/chromium; do
  [ -z "$CHROME" ] && [ -n "$c" ] && [ -x "$c" ] && CHROME="$c"
done
WAHGWAN_LINK=0
if command -v node >/dev/null 2>&1 && [ -n "$CHROME" ]; then
  if [ ! -d "$LINK_DIR/node_modules/whatsapp-web.js" ]; then
    ( cd "$LINK_DIR" && PUPPETEER_SKIP_DOWNLOAD=1 npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent ) || true
  fi
  [ -d "$LINK_DIR/node_modules/whatsapp-web.js" ] && WAHGWAN_LINK=1
fi
if [ "$WAHGWAN_LINK" = 1 ]; then
  export ASSIMILIS_WAHGWAN_LINK=1 ASSIMILIS_WAHGWAN_LINK_UID="$(id -u)" ASSIMILIS_OWNER_UID="$(id -u)" ASSIMILIS_DESKTOP=1
else
  echo "Note: Wha Gwan's linked phones are off (they need Node.js and Google Chrome or Chromium). The rest of Wha Gwan works."
fi

# 2d. Carmic's editor: built from its source the first time, and again when the source is newer (never committed).
if command -v node >/dev/null 2>&1; then
  bash "$ROOT/components/carmic/build.sh" || echo "Note: Carmic's editor was not built (see components/carmic/build.sh). The rest of Assimilis works."
else
  echo "Note: Carmic's editor needs Node.js to be built once. The rest of Assimilis works."
fi

# 3. The accounts service (login, HES, Wha Gwan hub) in the background; the engine in the foreground.
( cd "$ROOT/controlplane" && exec "$PY" deployment_app.py ) &
ACCOUNTS_PID=$!
LINK_PID=""
if [ "$WAHGWAN_LINK" = 1 ]; then
  sleep 1
  ( cd "$LINK_DIR" && LINK_STATE="$ASSIMILIS_HOME/wahgwan-link" LINK_SOCKET="$ASSIMILIS_LINK_RUN/accounts.sock" \
      CHROME="$CHROME" PUPPETEER_SKIP_DOWNLOAD=1 HERMES_PYTHON="$(command -v "$PY")" HERMES_AGENT="$HERMES_WEBUI_AGENT_DIR" \
      exec node link.cjs ) &
  LINK_PID=$!
fi
trap 'kill $ACCOUNTS_PID $LINK_PID 2>/dev/null || true' EXIT INT TERM
echo "Assimilis: http://127.0.0.1:${PORT}/"
cd "$ROOT/server"
"$PY" server.py
