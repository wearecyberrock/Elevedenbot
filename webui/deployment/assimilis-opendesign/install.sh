#!/usr/bin/env bash
# Installs Assimilis Design (OpenDesign) as an on-demand, owner-gated workspace.
#   sudo ASSIMILIS_OPENDESIGN_SRC=/path/to/open-design ./install.sh
# The source must already be built:
#   corepack pnpm install --frozen-lockfile
#   corepack pnpm --filter @open-design/daemon build
#   corepack pnpm --filter @open-design/web build
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_OPENDESIGN_SRC:?set ASSIMILIS_OPENDESIGN_SRC to a built OpenDesign checkout}
DEST=${ASSIMILIS_OPENDESIGN_HOME:-/opt/assimilis-opendesign}

[ -f "$SRC/apps/daemon/dist/cli.js" ] || { echo "daemon is not built: $SRC/apps/daemon/dist/cli.js missing" >&2; exit 1; }
[ -d "$SRC/apps/web/.next" ]        || { echo "web is not built: $SRC/apps/web/.next missing" >&2; exit 1; }

echo "copying the built workspace to $DEST (this is large; node_modules included)"
mkdir -p "$DEST"
# --delete keeps the destination an exact copy; .od (its data dir) is kept out of the way.
rsync -a --delete --exclude '.git' --exclude '.od' "$SRC/" "$DEST/"
/usr/bin/python3 "$HERE/patch-acp-resources.py" "$DEST"

install -d -m 0750 /var/lib/assimilis-opendesign
for unit in assimilis-opendesign.service assimilis-opendesign-proxy.service assimilis-opendesign.socket; do
  install -m 0644 "$HERE/$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload
# Enable the SOCKET only: the workspace itself starts on the first request and stops when idle.
systemctl enable --now assimilis-opendesign.socket
systemctl disable assimilis-opendesign.service 2>/dev/null || true

echo
echo "installed. Add nginx-opendesign.conf to the elevedenbot.tech server block above"
echo "  location /assimilis/  — then: nginx -t && systemctl reload nginx"
echo "Check it with:  curl -s -o /dev/null -w '%{http_code}\\n' http://127.0.0.1:7456/"
echo "(the first request takes a few seconds while the workspace starts)"
