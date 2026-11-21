#!/usr/bin/env bash
# Native installer for Open Generative AI from components/open-generative-ai (no Docker, on-demand socket activation).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_OGAI_SRC:-$HERE/../../../../components/open-generative-ai}
DEST=/opt/assimilis-apps/open-generative-ai
STATE=/var/lib/assimilis-ogai
ETC=/etc/assimilis-apps

id -u assimilis-ogai >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-ogai
install -d -o assimilis-ogai -g assimilis-ogai -m 0750 "$STATE" "$DEST"
install -d -m 0750 "$ETC"

BUILD=$(mktemp -d /tmp/build-ogai.XXXXXX)
trap 'rm -rf "$BUILD"' EXIT
rsync -a --exclude node_modules --exclude .next --exclude .git "$SRC/" "$BUILD/"
cd "$BUILD"
npm install --no-audit --no-fund
NEXT_TELEMETRY_DISABLED=1 npm run build:studio || true
NEXT_TELEMETRY_DISABLED=1 npm run build
rsync -a --delete "$BUILD/" "$DEST/"
chown -R assimilis-ogai:assimilis-ogai "$DEST"

MUAPI_KEY=""
if [ -f /root/.hermes/.env ]; then
  MUAPI_KEY=$(grep -E '^MUAPI_API_KEY=' /root/.hermes/.env | head -1 | cut -d= -f2- | tr -d '"' || true)
fi
(umask 027; cat > "$ETC/open-generative-ai.env" <<ENV
NODE_ENV=production
PORT=7527
HOSTNAME=127.0.0.1
MUAPI_API_KEY=${MUAPI_KEY}
ASSIMILIS_PROVIDER_URL=http://127.0.0.1:8790/api/public/assimilis/v1
NEXT_TELEMETRY_DISABLED=1
ENV
chown root:assimilis-ogai "$ETC/open-generative-ai.env")
bash "$HERE/../sync-provider-env.sh" --no-restart

install -m 0644 "$HERE"/assimilis-open-generative-ai*.service "$HERE"/assimilis-open-generative-ai.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-open-generative-ai.socket
echo "Open Generative AI installed (on-demand on :8453). Copy nginx-open-generative-ai-8453.conf and reload nginx."
