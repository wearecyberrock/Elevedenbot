#!/usr/bin/env bash
# Native installer for Blender MCP from components/blender-mcp (no Docker, telemetry disabled).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_BLENDER_MCP_SRC:-$HERE/../../../../components/blender-mcp}
DEST=/opt/assimilis-apps/blender-mcp
STATE=/var/lib/assimilis-blender-mcp

id -u assimilis-blender-mcp >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-blender-mcp
install -d -o assimilis-blender-mcp -g assimilis-blender-mcp -m 0750 "$STATE" "$DEST"
rsync -a --exclude .git --exclude .venv "$SRC/" "$DEST/"
install -m 0755 "$HERE/blender_viewport_server.py" "$DEST/blender_viewport_server.py"
python3 -m venv "$DEST/.venv"
"$DEST/.venv/bin/pip" install --upgrade pip
"$DEST/.venv/bin/pip" install -e "$DEST"
chown -R assimilis-blender-mcp:assimilis-blender-mcp "$DEST"
install -m 0644 "$HERE"/assimilis-blender-mcp*.service "$HERE"/assimilis-blender-mcp.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-blender-mcp.socket
echo "Blender MCP installed (on-demand on :8456, MCP CLI at $DEST/.venv/bin/mcp-for-blender). Copy nginx-blender-mcp-8456.conf and reload nginx."
