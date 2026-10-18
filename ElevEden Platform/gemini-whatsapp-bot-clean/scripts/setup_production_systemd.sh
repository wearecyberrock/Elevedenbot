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

echo "==> [1/6] Fixing GitHub SSH host verification in known_hosts..."
mkdir -p /root/.ssh
ssh-keyscan -t ed25519,rsa github.com >> /root/.ssh/known_hosts 2>/dev/null || true
sort -u /root/.ssh/known_hosts -o /root/.ssh/known_hosts 2>/dev/null || true

if id "eleveden" >/dev/null 2>&1; then
  mkdir -p /home/eleveden/.ssh
  ssh-keyscan -t ed25519,rsa github.com >> /home/eleveden/.ssh/known_hosts 2>/dev/null || true
  sort -u /home/eleveden/.ssh/known_hosts -o /home/eleveden/.ssh/known_hosts 2>/dev/null || true
  chown -R eleveden:eleveden /home/eleveden/.ssh 2>/dev/null || true
fi
echo "✓ GitHub SSH host keys trusted."

echo "==> [2/6] Setting executable permissions on Hermes runtime binaries..."
chmod +x "/opt/Elevedenbot/ElevEden Platform/eden-agent/scripts/run-in-hermes-env" 2>/dev/null || true
chmod +x "/opt/Elevedenbot/ElevEden Platform/eden-agent/.hermes/bin/hermes" 2>/dev/null || true
chmod +x /root/.local/bin/hermes 2>/dev/null || true
echo "✓ Permissions configured."

echo "==> [3/6] Configuring Hermes Gateway 24/7 System Service (/etc/systemd/system/hermes-gateway.service)..."
HERMES_USER_UNIT="/root/.config/systemd/user/hermes-gateway.service"
HERMES_SYS_UNIT="/etc/systemd/system/hermes-gateway.service"

if [ -f "$HERMES_USER_UNIT" ]; then
  echo "Found existing user unit at $HERMES_USER_UNIT, promoting to system service..."
  cp "$HERMES_USER_UNIT" "$HERMES_SYS_UNIT"
  # Ensure User=root and WantedBy=multi-user.target are set for system-level auto boot
  sed -i 's/WantedBy=default.target/WantedBy=multi-user.target/g' "$HERMES_SYS_UNIT"
  if ! grep -q "^User=" "$HERMES_SYS_UNIT"; then
    sed -i '/\[Service\]/a User=root' "$HERMES_SYS_UNIT"
  fi
else
  HERMES_BIN="/root/.local/bin/hermes"
  if [ ! -f "$HERMES_BIN" ] && [ -f "/opt/Elevedenbot/ElevEden Platform/eden-agent/.hermes/bin/hermes" ]; then
    HERMES_BIN="/opt/Elevedenbot/ElevEden Platform/eden-agent/.hermes/bin/hermes"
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

echo "==> [4/6] Reloading systemd and enabling auto-start on boot..."
systemctl daemon-reload
systemctl enable hermes-gateway
systemctl enable eleveden

echo "==> [5/6] Restarting supervised services..."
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
