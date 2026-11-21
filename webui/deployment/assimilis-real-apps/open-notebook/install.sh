#!/usr/bin/env bash
# Native installer for Open Notebook from components/open-notebook (no Docker, on-demand socket activation).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_OPEN_NOTEBOOK_SRC:-$HERE/../../../../components/open-notebook}
DEST=/opt/assimilis-apps/open-notebook
STATE=/var/lib/assimilis-open-notebook
ETC=/etc/assimilis-apps

id -u assimilis-open-notebook >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-open-notebook
install -d -o assimilis-open-notebook -g assimilis-open-notebook -m 0750 "$STATE" "$DEST"
install -d -m 0750 "$ETC"

BUILD=$(mktemp -d /tmp/build-open-notebook.XXXXXX)
trap 'rm -rf "$BUILD"' EXIT
rsync -a --exclude node_modules --exclude .next --exclude .venv --exclude .git "$SRC/" "$BUILD/"
python3 -m venv "$BUILD/.venv"
"$BUILD/.venv/bin/pip" install --upgrade pip
"$BUILD/.venv/bin/pip" install -e "$BUILD"
(cd "$BUILD/frontend" && npm ci --no-audit --no-fund && API_URL=http://127.0.0.1:7503 NEXT_TELEMETRY_DISABLED=1 npm run build)
rsync -a --delete "$BUILD/" "$DEST/"
chown -R assimilis-open-notebook:assimilis-open-notebook "$DEST"

PROV_KEY=""
if [ -f /root/.local/state/assimilis-webui/assimilis-provider-key.json ]; then
  PROV_KEY=$(python3 -c 'import json; print(json.load(open("/root/.local/state/assimilis-webui/assimilis-provider-key.json")).get("key",""))')
fi
(umask 027; cat > "$ETC/open-notebook.env" <<ENV
API_URL=http://127.0.0.1:7503
INTERNAL_API_URL=http://127.0.0.1:7503
DATA_FOLDER=${STATE}
OPENAI_API_BASE=http://127.0.0.1:8790/api/public/assimilis/v1
OPENAI_BASE_URL=http://127.0.0.1:8790/api/public/assimilis/v1
OPENAI_API_KEY=${PROV_KEY}
NEXT_TELEMETRY_DISABLED=1
ENV
chown root:assimilis-open-notebook "$ETC/open-notebook.env")
bash "$HERE/../sync-provider-env.sh" --no-restart

install -m 0644 "$HERE"/assimilis-open-notebook*.service "$HERE"/assimilis-open-notebook.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-open-notebook.socket
echo "Open Notebook installed (on-demand on :8449). Copy nginx-open-notebook-8449.conf and reload nginx."
