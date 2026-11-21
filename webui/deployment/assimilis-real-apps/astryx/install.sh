#!/usr/bin/env bash
# Native installer for Astryx from components/astryx (no Docker, on-demand socket activation).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_ASTRYX_SRC:-$HERE/../../../../components/astryx}
DEST=/opt/assimilis-apps/astryx
STATE=/var/lib/assimilis-astryx

id -u assimilis-astryx >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-astryx
install -d -o assimilis-astryx -g assimilis-astryx -m 0750 "$STATE" "$DEST"
rsync -a --exclude .git --exclude node_modules "$SRC/" "$DEST/"
install -m 0755 "$HERE/astryx_studio_server.py" "$DEST/astryx_studio_server.py"
chown -R assimilis-astryx:assimilis-astryx "$DEST"
install -m 0644 "$HERE"/assimilis-astryx*.service "$HERE"/assimilis-astryx.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-astryx.socket
echo "Astryx installed (on-demand on :8457). Copy nginx-astryx-8457.conf and reload nginx."
