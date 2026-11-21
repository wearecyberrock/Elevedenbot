#!/usr/bin/env bash
# Native installer for Open SEO from components/openseo (no Docker, on-demand socket activation).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_OPENSEO_SRC:-$HERE/../../../../components/openseo}
DEST=/opt/assimilis-apps/openseo
STATE=/var/lib/assimilis-openseo
ETC=/etc/assimilis-apps
HOST=${ASSIMILIS_HOST:-elevedenbot.tech}
BASE="https://${HOST}:8448"

id -u assimilis-openseo >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-openseo
install -d -o assimilis-openseo -g assimilis-openseo -m 0750 "$STATE" "$DEST"
install -d -m 0750 "$ETC"
secret() { [ -s "$STATE/$1" ] || openssl rand -hex "$2" > "$STATE/$1"; chmod 0600 "$STATE/$1"; chown assimilis-openseo "$STATE/$1"; cat "$STATE/$1"; }
DB_PW=$(secret db-password 24)
AUTH_SECRET=$(secret auth-secret 32)

sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='openseo'" | grep -q 1 || sudo -u postgres psql -c "CREATE ROLE openseo LOGIN PASSWORD '${DB_PW}';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='openseo'" | grep -q 1 || sudo -u postgres createdb -O openseo openseo

BUILD=$(mktemp -d /tmp/build-openseo.XXXXXX)
trap 'rm -rf "$BUILD"' EXIT
rsync -a --exclude node_modules --exclude .next --exclude .git "$SRC/" "$BUILD/"
cd "$BUILD"
corepack enable || true
pnpm install --frozen-lockfile
API_URL=http://127.0.0.1:7501 NEXT_PUBLIC_APP_URL="$BASE" NEXT_PUBLIC_API_URL="$BASE" NEXT_TELEMETRY_DISABLED=1 pnpm --filter @openseo/app build
rsync -a --delete "$BUILD/" "$DEST/"
chown -R assimilis-openseo:assimilis-openseo "$DEST"

(umask 027; cat > "$ETC/openseo.env" <<ENV
NODE_ENV=production
PORT=7501
HOST=127.0.0.1
API_URL=http://127.0.0.1:7501
NEXT_PUBLIC_APP_URL=${BASE}
NEXT_PUBLIC_API_URL=${BASE}
DATABASE_URL=postgresql://openseo:${DB_PW}@127.0.0.1:5432/openseo
AUTH_SECRET=${AUTH_SECRET}
OPENAI_BASE_URL=http://127.0.0.1:8790/api/public/assimilis/v1
NEXT_TELEMETRY_DISABLED=1
ENV
chown root:assimilis-openseo "$ETC/openseo.env")
bash "$HERE/../sync-provider-env.sh" --no-restart

sudo -u assimilis-openseo bash -c "set -a; source $ETC/openseo.env; set +a; cd $DEST && pnpm db:migrate || true"
install -m 0644 "$HERE"/assimilis-openseo*.service "$HERE"/assimilis-openseo.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-openseo.socket
echo "Open SEO installed (on-demand on :8448). Copy nginx-openseo-8448.conf and reload nginx."
