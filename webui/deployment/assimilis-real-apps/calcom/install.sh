#!/usr/bin/env bash
# Native installer for Cal.com from components/calcom (no Docker, on-demand socket activation).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_CALCOM_SRC:-$HERE/../../../../components/calcom}
DEST=/opt/assimilis-apps/calcom
STATE=/var/lib/assimilis-calcom
ETC=/etc/assimilis-apps
HOST=${ASSIMILIS_HOST:-elevedenbot.tech}
BASE="https://${HOST}:8454"

id -u assimilis-calcom >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-calcom
install -d -o assimilis-calcom -g assimilis-calcom -m 0750 "$STATE" "$DEST"
install -d -m 0750 "$ETC"
secret() { [ -s "$STATE/$1" ] || openssl rand -hex "$2" > "$STATE/$1"; chmod 0600 "$STATE/$1"; chown assimilis-calcom "$STATE/$1"; cat "$STATE/$1"; }
DB_PW=$(secret db-password 24)
NEXTAUTH_SECRET=$(secret nextauth-secret 32)
CALENDSO_KEY=$(secret calendso-key 16)

sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='calcom'" | grep -q 1 || sudo -u postgres psql -c "CREATE ROLE calcom LOGIN PASSWORD '${DB_PW}';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='calcom'" | grep -q 1 || sudo -u postgres createdb -O calcom calcom

(umask 027; cat > "$ETC/calcom.env" <<ENV
NODE_ENV=production
PORT=7528
NEXT_PUBLIC_WEBAPP_URL=${BASE}
NEXTAUTH_URL=${BASE}
NEXTAUTH_SECRET=${NEXTAUTH_SECRET}
CALENDSO_ENCRYPTION_KEY=${CALENDSO_KEY}
DATABASE_URL=postgresql://calcom:${DB_PW}@127.0.0.1:5432/calcom
DATABASE_DIRECT_URL=postgresql://calcom:${DB_PW}@127.0.0.1:5432/calcom
NEXT_TELEMETRY_DISABLED=1
ENV
chown root:assimilis-calcom "$ETC/calcom.env")

BUILD=$(mktemp -d /tmp/build-calcom.XXXXXX)
trap 'rm -rf "$BUILD"' EXIT
rsync -a --exclude node_modules --exclude .next --exclude .git "$SRC/" "$BUILD/"
cd "$BUILD"
set -a; source "$ETC/calcom.env"; set +a
corepack enable || true
yarn install --immutable || yarn install
yarn workspace @calcom/prisma db-deploy || true
NODE_OPTIONS=--max-old-space-size=4096 yarn workspace @calcom/web build
rsync -a --delete "$BUILD/" "$DEST/"
chown -R assimilis-calcom:assimilis-calcom "$DEST"

install -m 0644 "$HERE"/assimilis-calcom*.service "$HERE"/assimilis-calcom.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-calcom.socket
echo "Cal.com installed (on-demand on :8454). Copy nginx-calcom-8454.conf and reload nginx."
