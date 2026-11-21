#!/usr/bin/env bash
# Native installer for Parallax from components/parallax (no Docker, on-demand socket activation).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_PARALLAX_SRC:-$HERE/../../../../components/parallax}
DEST=/opt/assimilis-apps/parallax
STATE=/var/lib/assimilis-parallax
ETC=/etc/assimilis-apps

id -u assimilis-parallax >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-parallax
install -d -o assimilis-parallax -g assimilis-parallax -m 0750 "$STATE" "$DEST"
install -d -m 0750 "$ETC"

BUILD=$(mktemp -d /tmp/build-parallax.XXXXXX)
trap 'rm -rf "$BUILD"' EXIT
rsync -a --exclude node_modules --exclude .next --exclude .git "$SRC/" "$BUILD/"
cd "$BUILD"
npm ci --no-audit --no-fund
NEXT_TELEMETRY_DISABLED=1 npm run build
rsync -a --delete "$BUILD/" "$DEST/"
chown -R assimilis-parallax:assimilis-parallax "$DEST"

PROV_KEY=""
if [ -f /root/.local/state/assimilis-webui/assimilis-provider-key.json ]; then
  PROV_KEY=$(python3 -c 'import json; print(json.load(open("/root/.local/state/assimilis-webui/assimilis-provider-key.json")).get("key",""))')
fi
(umask 027; cat > "$ETC/parallax.env" <<ENV
NODE_ENV=production
PORT=7526
HOSTNAME=127.0.0.1
OPENAI_BASE_URL=http://127.0.0.1:8790/api/public/assimilis/v1
OPENAI_API_KEY=${PROV_KEY}
NEXT_TELEMETRY_DISABLED=1
ENV
chown root:assimilis-parallax "$ETC/parallax.env")
bash "$HERE/../sync-provider-env.sh" --no-restart

install -m 0644 "$HERE"/assimilis-parallax*.service "$HERE"/assimilis-parallax.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-parallax.socket
echo "Parallax installed (on-demand on :8452). Copy nginx-parallax-8452.conf and reload nginx."
