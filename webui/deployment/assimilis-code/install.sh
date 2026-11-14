#!/usr/bin/env bash
# Installs Assimilis Code (OpenCode, pinned) and its on-demand units. Run as root on the VPS.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
VERSION=1.19.5
npm install -g --no-audit --no-fund "opencode-ai@${VERSION}"
# npm's global bin may not be on root's PATH; ask npm where it put the binary.
OPENCODE_BIN="$(npm prefix -g)/bin/opencode"
if [ "$OPENCODE_BIN" != "/usr/local/bin/opencode" ]; then
  ln -sf "$OPENCODE_BIN" /usr/local/bin/opencode
fi
INSTALLED=$(/usr/local/bin/opencode --version 2>/dev/null | tr -d '[:space:]')
if [ "$INSTALLED" != "$VERSION" ]; then echo "OpenCode reports '${INSTALLED}', expected ${VERSION}" >&2; exit 1; fi
install -m 0644 "$HERE/assimilis-code.socket" "$HERE/assimilis-code-proxy.service" "$HERE/assimilis-code.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-code.socket
# A server still running the old headless "serve" picks up "web" (the app) now.
systemctl try-restart assimilis-code.service || true
echo "Installed OpenCode ${VERSION}. Add nginx-code.conf to nginx (after certbot for code.elevedenbot.tech), then: nginx -t && systemctl reload nginx"
