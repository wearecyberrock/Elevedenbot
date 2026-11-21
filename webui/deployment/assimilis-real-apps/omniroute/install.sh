#!/usr/bin/env bash
# Native installer for OmniRoute from components/omniroute (no Docker, on-demand socket activation).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_OMNIROUTE_SRC:-$HERE/../../../../components/omniroute}
DEST=/opt/assimilis-apps/omniroute
STATE=/var/lib/assimilis-omniroute
ETC=/etc/assimilis-apps

id -u assimilis-omniroute >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-omniroute
install -d -o assimilis-omniroute -g assimilis-omniroute -m 0750 "$STATE" "$DEST"
install -d -m 0750 "$ETC"
secret() { [ -s "$STATE/$1" ] || openssl rand -hex "$2" > "$STATE/$1"; chmod 0600 "$STATE/$1"; chown assimilis-omniroute "$STATE/$1"; cat "$STATE/$1"; }
JWT_SECRET=$(secret jwt-secret 32)
STORAGE_SECRET=$(secret storage-secret 32)

BUILD=$(mktemp -d /tmp/build-omniroute.XXXXXX)
trap 'rm -rf "$BUILD"' EXIT
rsync -a --exclude node_modules --exclude .next --exclude .git "$SRC/" "$BUILD/"
cd "$BUILD"
npm install --no-audit --no-fund
NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=3072 npm run build
rsync -a --delete "$BUILD/" "$DEST/"
chown -R assimilis-omniroute:assimilis-omniroute "$DEST"

(umask 027; cat > "$ETC/omniroute.env" <<ENV
NODE_ENV=production
PORT=7524
HOSTNAME=127.0.0.1
DATA_DIR=${STATE}
JWT_SECRET=${JWT_SECRET}
STORAGE_ENCRYPTION_KEY=${STORAGE_SECRET}
ASSIMILIS_PROVIDER_URL=http://127.0.0.1:8790/api/public/assimilis/v1
NEXT_TELEMETRY_DISABLED=1
ENV
chown root:assimilis-omniroute "$ETC/omniroute.env")
bash "$HERE/../sync-provider-env.sh" --no-restart

install -m 0644 "$HERE"/assimilis-omniroute*.service "$HERE"/assimilis-omniroute.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-omniroute.socket
echo "OmniRoute installed (on-demand on :8450). Copy nginx-omniroute-8450.conf and reload nginx."
