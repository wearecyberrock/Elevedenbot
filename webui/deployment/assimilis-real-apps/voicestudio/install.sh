#!/usr/bin/env bash
# Native installer for VoiceStudio from components/voicestudio (no Docker, on-demand socket activation).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_VOICESTUDIO_SRC:-$HERE/../../../../components/voicestudio}
DEST=/opt/assimilis-apps/voicestudio
STATE=/var/lib/assimilis-voicestudio
ETC=/etc/assimilis-apps

id -u assimilis-voicestudio >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-voicestudio
install -d -o assimilis-voicestudio -g assimilis-voicestudio -m 0750 "$STATE" "$DEST"
install -d -m 0750 "$ETC"

BUILD=$(mktemp -d /tmp/build-voicestudio.XXXXXX)
trap 'rm -rf "$BUILD"' EXIT
rsync -a --exclude node_modules --exclude .venv --exclude .git "$SRC/" "$BUILD/"
python3 -m venv "$BUILD/.venv"
"$BUILD/.venv/bin/pip" install --upgrade pip
"$BUILD/.venv/bin/pip" install -e "$BUILD"
if command -v bun >/dev/null 2>&1; then
  (cd "$BUILD" && bun install && bun run build:web)
else
  (cd "$BUILD/electron" && npm install --no-audit --no-fund && npm run build:web)
fi
mkdir -p "$BUILD/web-dist"
for cand in "$BUILD/electron/dist-web" "$BUILD/electron/out/renderer" "$BUILD/frontend/dist"; do
  if [ -d "$cand" ]; then rsync -a "$cand/" "$BUILD/web-dist/"; break; fi
done
rsync -a --delete "$BUILD/" "$DEST/"
chown -R assimilis-voicestudio:assimilis-voicestudio "$DEST"

(umask 027; cat > "$ETC/voicestudio.env" <<ENV
VOICESTUDIO_DATA_DIR=${STATE}
VOICESTUDIO_HOST=127.0.0.1
VOICESTUDIO_PORT=7510
ENV
chown root:assimilis-voicestudio "$ETC/voicestudio.env")

install -m 0644 "$HERE"/assimilis-voicestudio*.service "$HERE"/assimilis-voicestudio.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-voicestudio.socket
echo "VoiceStudio installed (on-demand on :8455). Copy nginx-voicestudio-8455.conf and reload nginx."
