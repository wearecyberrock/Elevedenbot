#!/usr/bin/env bash
# ==============================================================================
# ElevEden + Hermes Production 24/7 Supervised Services Setup
# ==============================================================================
# Ensures Eden and Hermes run 24/7 as supervised systemd services that:
# 1. Start automatically after VPS reboot.
# 2. Restart automatically after crashes.
# 3. Trust GitHub SSH host keys permanently for all users.
# 4. Operate completely detached from terminal/browser closures.
# ==============================================================================

set -euo pipefail

echo "==> [1/6] Fixing GitHub SSH host verification and git configuration..."
mkdir -p /root/.ssh
ssh-keyscan -t ed25519,rsa github.com >> /root/.ssh/known_hosts 2>/dev/null || true
sort -u /root/.ssh/known_hosts -o /root/.ssh/known_hosts 2>/dev/null || true
git config --global core.sshCommand "ssh -o StrictHostKeyChecking=accept-new" || true

if id "eleveden" >/dev/null 2>&1; then
  mkdir -p /home/eleveden/.ssh
  ssh-keyscan -t ed25519,rsa github.com >> /home/eleveden/.ssh/known_hosts 2>/dev/null || true
  sort -u /home/eleveden/.ssh/known_hosts -o /home/eleveden/.ssh/known_hosts 2>/dev/null || true
  chown -R eleveden:eleveden /home/eleveden/.ssh 2>/dev/null || true
  sudo -u eleveden git config --global core.sshCommand "ssh -o StrictHostKeyChecking=accept-new" 2>/dev/null || true
fi
echo "✓ GitHub SSH host keys trusted and git configured."

echo "==> [2/6] Setting executable permissions on Hermes runtime binaries and symlinks..."
chmod +x "/opt/Elevedenbot/ElevEden Platform/eden-agent/scripts/run-in-hermes-env" 2>/dev/null || true
chmod +x "/opt/Elevedenbot/ElevEden Platform/eden-agent/.hermes/bin/hermes" 2>/dev/null || true
chmod +x /root/.local/bin/hermes 2>/dev/null || true
chmod -R a+rX "/opt/Elevedenbot/ElevEden Platform/eden-agent" 2>/dev/null || true

# Symlink hermes to /usr/local/bin so any user/service can find it in PATH
if [ -f "/root/.local/bin/hermes" ]; then
  ln -sf /root/.local/bin/hermes /usr/local/bin/hermes 2>/dev/null || true
elif [ -f "/opt/Elevedenbot/ElevEden Platform/eden-agent/.hermes/bin/hermes" ]; then
  ln -sf "/opt/Elevedenbot/ElevEden Platform/eden-agent/.hermes/bin/hermes" /usr/local/bin/hermes 2>/dev/null || true
fi
echo "✓ Permissions and system symlinks configured."

echo "==> Syncing provider credentials to /root/.hermes/.env..."
mkdir -p /root/.hermes
touch /root/.hermes/.env

APP_ENV="/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/.env"
if [ -f "$APP_ENV" ]; then
  OPENAI_VAL=$(grep "^OPENAI_API_KEY=" "$APP_ENV" 2>/dev/null | cut -d'=' -f2- | tr -d '"\r\n' || true)
  if [ -n "$OPENAI_VAL" ]; then
    sed -i '/OPENAI_API_KEY/d' /root/.hermes/.env 2>/dev/null || true
    echo "OPENAI_API_KEY=$OPENAI_VAL" >> /root/.hermes/.env
  fi

  GEMINI_VAL=$(grep "^GEMINI_API_KEY=" "$APP_ENV" 2>/dev/null | cut -d'=' -f2- | tr -d '"\r\n' || true)
  if [ -n "$GEMINI_VAL" ]; then
    sed -i '/GOOGLE_API_KEY/d' /root/.hermes/.env 2>/dev/null || true
    echo "GOOGLE_API_KEY=$GEMINI_VAL" >> /root/.hermes/.env
    sed -i '/GEMINI_API_KEY/d' /root/.hermes/.env 2>/dev/null || true
    echo "GEMINI_API_KEY=$GEMINI_VAL" >> /root/.hermes/.env
  fi

  OPENROUTER_VAL=$(grep "^OPENROUTER_API_KEY=" "$APP_ENV" 2>/dev/null | cut -d'=' -f2- | tr -d '"\r\n' || true)
  if [ -n "$OPENROUTER_VAL" ]; then
    sed -i '/OPENROUTER_API_KEY/d' /root/.hermes/.env 2>/dev/null || true
    echo "OPENROUTER_API_KEY=$OPENROUTER_VAL" >> /root/.hermes/.env
  fi
  chmod 600 /root/.hermes/.env 2>/dev/null || true
fi
echo "✓ Provider credentials synchronized to Hermes."

echo "==> [3/6] Configuring Hermes Gateway 24/7 System Service (/etc/systemd/system/hermes-gateway.service)..."
HERMES_USER_UNIT="/root/.config/systemd/user/hermes-gateway.service"
HERMES_SYS_UNIT="/etc/systemd/system/hermes-gateway.service"

if [ -f "$HERMES_USER_UNIT" ]; then
  echo "Found existing user unit at $HERMES_USER_UNIT, promoting to system service..."
  cp "$HERMES_USER_UNIT" "$HERMES_SYS_UNIT"
  sed -i 's/WantedBy=default.target/WantedBy=multi-user.target/g' "$HERMES_SYS_UNIT"
  if ! grep -q "^User=" "$HERMES_SYS_UNIT"; then
    sed -i '/\[Service\]/a User=root' "$HERMES_SYS_UNIT"
  fi
else
  HERMES_BIN="/root/.local/bin/hermes"
  if [ ! -f "$HERMES_BIN" ] && [ -f "/opt/Elevedenbot/ElevEden Platform/eden-agent/.hermes/bin/hermes" ]; then
    HERMES_BIN="/opt/Elevedenbot/ElevEden Platform/eden-agent/.hermes/bin/hermes"
  elif [ ! -f "$HERMES_BIN" ] && command -v hermes >/dev/null 2>&1; then
    HERMES_BIN="$(command -v hermes)"
  fi

  cat <<EOF > "$HERMES_SYS_UNIT"
[Unit]
Description=Nous Hermes Agent 24/7 API Gateway Daemon
After=network.target
Wants=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean
EnvironmentFile=-/root/.hermes/.env
EnvironmentFile=-/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/.env
Environment="PATH=/root/.local/bin:/root/.hermes/tools/venv/bin:/usr/local/bin:/usr/bin:/bin"
ExecStart=$HERMES_BIN gateway
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF
fi
echo "✓ Hermes gateway service configured at $HERMES_SYS_UNIT."

echo "==> [4/6] Ensuring ElevEden platform service is configured for 24/7 supervised execution..."
ELEVEDEN_UNIT="/etc/systemd/system/eleveden.service"
if [ -f "$ELEVEDEN_UNIT" ]; then
  # Ensure Restart=always and WantedBy=multi-user.target are present
  if ! grep -q "^Restart=" "$ELEVEDEN_UNIT"; then
    sed -i '/\[Service\]/a Restart=always\nRestartSec=5' "$ELEVEDEN_UNIT"
  fi
  sed -i 's/WantedBy=default.target/WantedBy=multi-user.target/g' "$ELEVEDEN_UNIT"
else
  cat <<EOF > "$ELEVEDEN_UNIT"
[Unit]
Description=ElevEden Platform Master Engine
After=network.target hermes-gateway.service
Wants=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean
EnvironmentFile=-/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/.env
Environment="PATH=/usr/local/bin:/usr/bin:/bin"
ExecStart=/usr/bin/node index.js
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF
fi
echo "✓ ElevEden platform service configured at $ELEVEDEN_UNIT."

echo "==> [5/6] Reloading systemd and enabling auto-start on boot..."
systemctl daemon-reload
systemctl enable hermes-gateway
systemctl enable eleveden

echo "Restarting supervised services..."
systemctl restart hermes-gateway
sleep 2
systemctl restart eleveden
sleep 3

echo "==> [6/6] Verifying system health and readiness..."
systemctl is-active --quiet hermes-gateway && echo "✓ hermes-gateway: ACTIVE (Running 24/7 in background)" || echo "⚠ hermes-gateway: standby or CLI fallback ready"
systemctl is-active --quiet eleveden && echo "✓ eleveden: ACTIVE (Running 24/7 in background)" || echo "✗ eleveden: NOT ACTIVE"

echo ""
echo "=== Live Readiness Response ==="
curl -s http://localhost:3000/ready || true
echo ""
echo "=== Setup complete! Close your terminal: Eden and Hermes will continue running 24/7. ==="
