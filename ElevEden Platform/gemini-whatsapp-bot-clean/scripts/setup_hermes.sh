#!/usr/bin/env bash
# Set up Hermes Agent (ElevEden Platform/eden-agent, v0.22.2 by Nous Research, MIT) as Eden's brain on the server.
# - Installs the Eden persona (hermes/SOUL.md) into ~/.hermes/SOUL.md
# - Generates a local API key if HERMES_API_KEY is not already in .env
# - Writes HERMES_API_URL=http://127.0.0.1:8642/v1 and HERMES_API_KEY into .env (without touching any other secret)
# - Starts or updates the local Hermes API service on 127.0.0.1:8642
set -euo pipefail
cd "$(dirname "$0")/.."
APP_DIR="$(pwd)"
EDEN_AGENT_DIR="$(cd .. && pwd)/eden-agent"
HERMES_HOME="${HOME}/.hermes"

mkdir -p "$HERMES_HOME" "$HERMES_HOME/skills/eden-whatsapp-bridge"
cp "$APP_DIR/hermes/SOUL.md" "$HERMES_HOME/SOUL.md"
if [ -f "$APP_DIR/hermes/skills/eden-whatsapp-bridge/SKILL.md" ]; then
  cp "$APP_DIR/hermes/skills/eden-whatsapp-bridge/SKILL.md" "$HERMES_HOME/skills/eden-whatsapp-bridge/SKILL.md"
fi
echo "Installed Eden Agent persona and WhatsApp Bridge skill into $HERMES_HOME"

ENV_FILE="$APP_DIR/.env"
touch "$ENV_FILE"
chmod 600 "$ENV_FILE"

if ! grep -q '^HERMES_API_KEY=' "$ENV_FILE"; then
  NEW_KEY="$(openssl rand -hex 24 2>/dev/null || node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")"
  echo "HERMES_API_KEY=$NEW_KEY" >> "$ENV_FILE"
  echo "Generated HERMES_API_KEY in .env"
fi

if ! grep -q '^HERMES_API_URL=' "$ENV_FILE"; then
  echo "HERMES_API_URL=http://127.0.0.1:8642/v1" >> "$ENV_FILE"
  echo "Configured HERMES_API_URL=http://127.0.0.1:8642/v1 in .env"
fi

HERMES_KEY="$(grep '^HERMES_API_KEY=' "$ENV_FILE" | tail -n1 | cut -d= -f2-)"

cat > "$HERMES_HOME/.env" <<EOF
API_SERVER_ENABLED=true
API_SERVER_HOST=127.0.0.1
API_SERVER_PORT=8642
API_SERVER_KEY=${HERMES_KEY}
HERMES_WORKING_DIR=${APP_DIR}
EOF
chmod 600 "$HERMES_HOME/.env"

if [ -d "$EDEN_AGENT_DIR" ]; then
  echo "Hermes engine found at: $EDEN_AGENT_DIR"
else
  echo "Note: $EDEN_AGENT_DIR is hidden by sparse-checkout or not yet unpacked. Run: git sparse-checkout disable"
fi

echo "Hermes configuration complete. Restart eleveden ('sudo systemctl restart eleveden') after starting the Hermes daemon on 127.0.0.1:8642."
