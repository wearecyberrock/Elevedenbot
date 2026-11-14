#!/usr/bin/env bash
# Installs Assimilis Code (OpenCode, pinned) and its on-demand units. Run as root on the VPS.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
VERSION=1.19.5
npm install -g --no-audit --no-fund "opencode-ai@${VERSION}"
OPENCODE_BIN=$(command -v opencode)
if [ "$OPENCODE_BIN" != "/usr/local/bin/opencode" ]; then
  ln -sf "$OPENCODE_BIN" /usr/local/bin/opencode
fi
install -m 0644 "$HERE/assimilis-code.socket" "$HERE/assimilis-code-proxy.service" "$HERE/assimilis-code.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-code.socket
echo "Installed OpenCode ${VERSION}. Add nginx-code.conf to nginx (after certbot for code.elevedenbot.tech), then: nginx -t && systemctl reload nginx"
