#!/usr/bin/env bash
# Native installer for Nod from components/nod (no Docker, on-demand socket activation).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_NOD_SRC:-$HERE/../../../../components/nod}
DEST=/opt/assimilis-apps/nod
STATE=/var/lib/assimilis-nod
ETC=/etc/assimilis-apps

id -u assimilis-nod >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-nod
install -d -o assimilis-nod -g assimilis-nod -m 0750 "$STATE" "$DEST"
install -d -m 0750 "$ETC"

BUILD=$(mktemp -d /tmp/build-nod.XXXXXX)
trap 'rm -rf "$BUILD"' EXIT
rsync -a --exclude node_modules --exclude dist --exclude .git "$SRC/" "$BUILD/"
cd "$BUILD"
corepack enable || true
pnpm install --frozen-lockfile
pnpm run build
rsync -a --delete "$BUILD/" "$DEST/"
chown -R assimilis-nod:assimilis-nod "$DEST"

PROV_KEY=""
if [ -f /root/.local/state/assimilis-webui/assimilis-provider-key.json ]; then
  PROV_KEY=$(python3 -c 'import json; print(json.load(open("/root/.local/state/assimilis-webui/assimilis-provider-key.json")).get("key",""))')
fi
(umask 027; cat > "$ETC/nod.env" <<ENV
NODE_ENV=production
PORT=7525
HOST=127.0.0.1
NOD_DATA_DIR=${STATE}
OPENAI_BASE_URL=http://127.0.0.1:8790/api/public/assimilis/v1
OPENAI_API_KEY=${PROV_KEY}
ENV
chown root:assimilis-nod "$ETC/nod.env")
bash "$HERE/../sync-provider-env.sh" --no-restart

install -m 0644 "$HERE"/assimilis-nod*.service "$HERE"/assimilis-nod.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-nod.socket
echo "Nod installed (on-demand on :8451). Copy nginx-nod-8451.conf and reload nginx."
