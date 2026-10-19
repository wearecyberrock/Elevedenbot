#!/usr/bin/env bash
# Repair supervised services without replacing existing users, credentials or app commands.
set -euo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UNIT_DIR=/etc/systemd/system
HERMES_USER_UNIT="/root/.config/systemd/user/hermes-gateway.service"
HERMES_UNIT="$UNIT_DIR/hermes-gateway.service"
ELEVEDEN_UNIT="$UNIT_DIR/eleveden.service"

fail() { echo "ERROR: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "Run this script as root (sudo bash scripts/setup_production_systemd.sh)."
for tool in node systemctl curl; do command -v "$tool" >/dev/null || fail "Required command missing: $tool"; done
NODE_BIN="$(command -v node)"
systemctl show-environment >/dev/null || fail "System systemd is not available."
case "$APP_DIR$NODE_BIN" in *%*|*'$'*|*$'\n'*|*\\*|*\"*) fail "Unsupported characters in the application/runtime path";; esac

# Fix only the known runtime entrypoints; never make the Hermes tree world-readable.
for binary in "$APP_DIR/../eden-agent/.hermes/bin/hermes" "/root/.local/bin/hermes"; do
  if [ -f "$binary" ]; then chmod u+x "$binary"; fi
done

echo "==> [1/5] Configuring the local connection and validating the installed runtime..."
"$NODE_BIN" "$APP_DIR/scripts/configure_local_hermes.js"
"$NODE_BIN" "$APP_DIR/scripts/start_hermes_gateway.js" --check
READINESS_URL="$("$NODE_BIN" "$APP_DIR/scripts/start_hermes_gateway.js" --readiness-url)"
TIMEOUT_SECONDS="${READINESS_TIMEOUT_SECONDS:-90}"
[[ "$TIMEOUT_SECONDS" =~ ^[0-9]+$ ]] && [ "$TIMEOUT_SECONDS" -ge 1 ] && [ "$TIMEOUT_SECONDS" -le 600 ] || fail "READINESS_TIMEOUT_SECONDS must be 1..600"

backup() {
  if [ -f "$1" ] && [ ! -e "$1.before-production-fix" ]; then
    cp -p "$1" "$1.before-production-fix"
  fi
}

echo "==> [2/5] Configuring boot targets and restart supervision..."
# Keep an existing system unit. Only promote the root user unit when none exists.
if [ ! -f "$HERMES_UNIT" ]; then
  if [ -f "$HERMES_USER_UNIT" ]; then
    cp -p "$HERMES_USER_UNIT" "$HERMES_UNIT"
    if ! grep -q '^User=' "$HERMES_UNIT"; then sed -i '/\[Service\]/a User=root' "$HERMES_UNIT"; fi
  else
    cat > "$HERMES_UNIT" <<EOF
[Unit]
Description=Hermes gateway for ElevEden
[Service]
Type=simple
User=root
WorkingDirectory=$APP_DIR
EnvironmentFile=-/root/.hermes/.env
EnvironmentFile=-"$APP_DIR/.env"
ExecStart="$NODE_BIN" "$APP_DIR/scripts/start_hermes_gateway.js"
[Install]
WantedBy=multi-user.target
EOF
  fi
fi
if [ ! -f "$ELEVEDEN_UNIT" ]; then
  cat > "$ELEVEDEN_UNIT" <<EOF
[Unit]
Description=ElevEden platform
[Service]
Type=simple
User=root
WorkingDirectory=$APP_DIR
EnvironmentFile=-"$APP_DIR/.env"
ExecStart="$NODE_BIN" "$APP_DIR/index.js"
[Install]
WantedBy=multi-user.target
EOF
fi

for service in hermes-gateway eleveden; do
  mkdir -p "$UNIT_DIR/$service.service.d"
  override="$UNIT_DIR/$service.service.d/zz-eleveden-production.conf"
  backup "$override"
  cat > "$override" <<EOF
[Unit]
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=0
[Service]
Restart=always
RestartSec=5
[Install]
WantedBy=
WantedBy=multi-user.target
EOF
done
# A foreground child must stay owned by systemd; bare `hermes gateway` is a
# management command. Preserve the unit's user, profile, env and other settings.
# Supply the incoming runtime setup's app/provider environment to the gateway
# without copying secrets into /root/.hermes/.env or rewriting profile credentials.
cat >> "$UNIT_DIR/hermes-gateway.service.d/zz-eleveden-production.conf" <<EOF
[Service]
Type=simple
WatchdogSec=0
KillMode=control-group
EnvironmentFile=-"$APP_DIR/.env"
ExecStart=
ExecStart="$NODE_BIN" "$APP_DIR/scripts/start_hermes_gateway.js"
EOF

systemctl daemon-reload
# Validate the effective policy, including any administrator drop-ins.
for service in hermes-gateway eleveden; do
  [ "$(systemctl show "$service" --property=Restart --value)" = always ] || fail "$service restart policy was overridden; inspect systemctl cat $service"
done

echo "==> [3/5] Enabling system services and removing duplicate user supervision..."
# Stop the old user service before starting the system gateway to avoid two
# processes claiming the same profile/port. SSH often omits XDG_RUNTIME_DIR.
if [ -f "$HERMES_USER_UNIT" ]; then
  if XDG_RUNTIME_DIR=/run/user/0 systemctl --user show-environment >/dev/null 2>&1; then
    XDG_RUNTIME_DIR=/run/user/0 systemctl --user disable --now hermes-gateway.service
  elif systemctl is-active --quiet user@0.service; then
    fail "Root user manager is active but cannot be reached. Stop its Hermes service before starting a second supervisor."
  else
    user_link="/root/.config/systemd/user/default.target.wants/hermes-gateway.service"
    if [ -L "$user_link" ]; then rm "$user_link"; fi
    echo "Root user manager is inactive; removed the old default-target enablement link."
  fi
fi
systemctl reenable hermes-gateway.service eleveden.service
for service in hermes-gateway eleveden; do
  systemctl is-enabled --quiet "$service" || fail "$service is not enabled at boot"
done

echo "==> [4/5] Restarting supervised services..."
systemctl restart hermes-gateway.service
systemctl restart eleveden.service

echo "==> [5/5] Waiting up to ${TIMEOUT_SECONDS}s for actual runtime readiness..."
response_file="$(mktemp)"
trap 'rm -f "$response_file"' EXIT
deadline=$((SECONDS + TIMEOUT_SECONDS))
while [ "$SECONDS" -lt "$deadline" ]; do
  if systemctl is-active --quiet hermes-gateway && systemctl is-active --quiet eleveden; then
    http_code="$(curl --silent --show-error --connect-timeout 2 --max-time 4 --output "$response_file" --write-out '%{http_code}' "$READINESS_URL" 2>/dev/null)" || http_code=000
    if [ "$http_code" = 200 ] && "$NODE_BIN" -e '
      const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));
      if(s.status!=="ready" || !["hermes","scheduler","whatsapp"].every(k=>s.checks?.[k]===true)) process.exit(1);
    ' "$response_file" 2>/dev/null; then
      echo "Verified: both services enabled and active; Hermes API, scheduler and required WhatsApp channels ready."
      echo "You can close SSH. Systemd supervises these processes independently of the terminal."
      echo "Model inference and message delivery still require an actual chat test."
      exit 0
    fi
  fi
  sleep 2
done

echo "Readiness was NOT verified. Services remain configured for supervised recovery." >&2
if [ -s "$response_file" ]; then
  # Print only the expected public readiness fields, never an arbitrary HTML/error response.
  "$NODE_BIN" -e '
    try { const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.error(JSON.stringify({status:s.status,checks:s.checks,whatsapp:s.whatsapp})); } catch {}
  ' "$response_file" >&2
fi
systemctl show hermes-gateway eleveden --property=ActiveState,SubState,Result,NRestarts,Restart --no-pager >&2 || true
echo "Inspect locally: journalctl -u hermes-gateway -u eleveden -n 100 --no-pager" >&2
echo "If WhatsApp is waiting for pairing, pair it in the dashboard and rerun this script." >&2
exit 1
