#!/usr/bin/env bash
set -euo pipefail
# Install T3 Code (npm `t3`, MIT, fork: wearecyberrock/t3code) and its socket-activated loopback units.
if ! command -v t3 >/dev/null 2>&1; then
  npm install -g t3
fi
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p /var/lib/assimilis-t3code
cp "$HERE/assimilis-t3code.service" /etc/systemd/system/assimilis-t3code.service
cp "$HERE/assimilis-t3code.socket" /etc/systemd/system/assimilis-t3code.socket
cp "$HERE/assimilis-t3code-proxy.service" /etc/systemd/system/assimilis-t3code-proxy.service
systemctl daemon-reload
systemctl enable --now assimilis-t3code.socket
echo "T3 Code installed and socket-activated on 127.0.0.1:7460 (backend 7461), served at /t3code/."
