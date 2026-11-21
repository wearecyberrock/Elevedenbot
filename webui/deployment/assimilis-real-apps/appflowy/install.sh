#!/usr/bin/env bash
# Installs AppFlowy's own GUI and backend natively, built from the full source kept in this repo, no Docker (owner,
# 2026-11-21: "use the original GUI, keep their backend, fit Assimilis's backend where it can"). Run as root on the
# VPS (Ubuntu 24.04). The steps are the ones tested in the build session (see README.md):
#   components/appflowy-cloud  -> appflowy_cloud (Rust)        127.0.0.1:7492
#   components/appflowy-auth   -> GoTrue, AppFlowy's sign-in    127.0.0.1:9999
#   components/appflowy-web    -> the GUI, static files served by nginx-appflowy-8447.conf
#   assimilis_s3.py            -> AppFlowy's files, kept by Assimilis (MinIO is archived)   127.0.0.1:7491
#   appflowy_gaps.py           -> what the newer GUI asks and the public backend lacks       127.0.0.1:7493
# PostgreSQL (with pgvector) and Redis are the server's own. All of it uses about 160 MB of RAM while running.
# Running it again rebuilds from newer copies of the folders; data and secrets are kept.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "$HERE/../../../.." && pwd)
COMP=${ASSIMILIS_COMPONENTS:-$REPO/components}
HOST=${ASSIMILIS_HOST:-elevedenbot.tech}
OWNER_EMAIL=${ASSIMILIS_OWNER_EMAIL:-owner@$HOST}
BASE="https://${HOST}:8447"
APPS=/opt/assimilis-apps
APP=$APPS/appflowy
STATE=/var/lib/assimilis-appflowy
ETC=/etc/assimilis-appflowy
NODE_VERSION=20.18.1
NODE=$APPS/node-$NODE_VERSION
for c in appflowy-cloud appflowy-auth appflowy-web; do [ -f "$COMP/$c/SOURCE.json" ] || { echo "missing $COMP/$c" >&2; exit 1; }; done

apt-get install -y build-essential pkg-config libssl-dev protobuf-compiler curl git postgresql postgresql-contrib \
    postgresql-16-pgvector redis-server golang-go python3
id assimilis-appflowy >/dev/null 2>&1 || useradd --system --home "$STATE" --shell /usr/sbin/nologin assimilis-appflowy
install -d -m 0755 "$APPS" "$APP" "$APP/bin"
install -d -o assimilis-appflowy -g assimilis-appflowy -m 0750 "$STATE" "$STATE/files"
install -d -m 0750 -g assimilis-appflowy "$ETC"
systemctl enable --now postgresql redis-server

# Secrets, made once on the server and never committed or printed.
secret() { [ -s "$STATE/$1" ] || (umask 077; head -c 64 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c "$2" > "$STATE/$1"); cat "$STATE/$1"; }
DB_PW=$(secret db-password 32)
JWT=$(secret jwt-secret 48)
S3_KEY=$(secret s3-access-key 20)
S3_SECRET=$(secret s3-secret-key 40)
OWNER_PW=$(secret owner-password 24)
chown assimilis-appflowy "$STATE"/db-password "$STATE"/jwt-secret "$STATE"/s3-access-key "$STATE"/s3-secret-key "$STATE"/owner-password

# The database: an ordinary owner role; the two extensions AppFlowy's migrations ask for are made here, as the
# superuser, so AppFlowy itself never needs superuser rights.
runuser -u postgres -- psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='assimilis_appflowy') THEN
  CREATE ROLE assimilis_appflowy LOGIN PASSWORD '${DB_PW}'; END IF; END \$\$;
SELECT 'CREATE DATABASE assimilis_appflowy OWNER assimilis_appflowy' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname='assimilis_appflowy')\gexec
\c assimilis_appflowy
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION assimilis_appflowy;
ALTER SCHEMA public OWNER TO assimilis_appflowy;
SQL
DB="postgres://assimilis_appflowy:${DB_PW}@127.0.0.1:5432/assimilis_appflowy"

# Build: GoTrue (Go), AppFlowy-Cloud (Rust, its rust-toolchain.toml), the GUI (pnpm, Node 20).
command -v cargo >/dev/null 2>&1 || [ -x /root/.cargo/bin/cargo ] || curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal
export PATH="/root/.cargo/bin:$PATH"
if [ ! -x "$NODE/bin/node" ]; then
  install -d "$NODE"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.gz" | tar -xzf - -C "$NODE" --strip-components=1
fi
BUILD=$APP/build
install -d "$BUILD"
for c in appflowy-cloud appflowy-auth appflowy-web; do
  install -d "$BUILD/$c"
  (cd "$COMP/$c" && tar --exclude=./ASSIMILIS.md --exclude=./SOURCE.json -cf - .) | tar -xf - -C "$BUILD/$c"
done
(cd "$BUILD/appflowy-auth" && CGO_ENABLED=0 go build -o "$APP/bin/gotrue" .)
rm -rf "$APP/gotrue-migrations" && cp -r "$BUILD/appflowy-auth/migrations" "$APP/gotrue-migrations"
(cd "$BUILD/appflowy-cloud" && CARGO_TARGET_DIR="$BUILD/target" SQLX_OFFLINE=true cargo build --release --bin appflowy_cloud)
install -m 0755 "$BUILD/target/release/appflowy_cloud" "$APP/bin/appflowy_cloud"
(cd "$BUILD/appflowy-web" && PATH="$NODE/bin:$PATH" corepack enable --install-directory "$NODE/bin" \
  && PATH="$NODE/bin:$PATH" pnpm install --frozen-lockfile \
  && PATH="$NODE/bin:$PATH" NODE_OPTIONS=--max-old-space-size=6144 pnpm run build)
# The GUI's three addresses, plus Assimilis single sign-on (owner gate signs straight into AppFlowy, no second login).
rm -rf "$APPS/appflowy-web/dist.new" && install -d "$APPS/appflowy-web" && cp -r "$BUILD/appflowy-web/dist" "$APPS/appflowy-web/dist.new"
printf '%s\n' "${OWNER_EMAIL}" > "$STATE/owner-email" && chown assimilis-appflowy "$STATE/owner-email" && chmod 0640 "$STATE/owner-email"
if [ -f /root/.local/state/assimilis-webui/assimilis-provider-key.json ]; then
  install -m 0600 -o assimilis-appflowy -g assimilis-appflowy /root/.local/state/assimilis-webui/assimilis-provider-key.json "$STATE/assimilis-provider-key.json"
fi
SSO_SNIPPET="(function(){try{var raw=localStorage.getItem('token');var tok=raw?JSON.parse(raw):null;if(!tok||!tok.access_token||(tok.expires_at&&tok.expires_at*1000<Date.now()+60000)){var x=new XMLHttpRequest();x.open('GET','/api/assimilis/sso',false);x.send(null);if(x.status===200){var s=JSON.parse(x.responseText);if(s&&s.access_token){localStorage.setItem('token',JSON.stringify(s));}}}}catch(_){}})();"
sed -i "s|</head>|<script>window.__APP_CONFIG__={APPFLOWY_BASE_URL:'${BASE}',APPFLOWY_GOTRUE_BASE_URL:'${BASE}/gotrue',APPFLOWY_WS_BASE_URL:'wss://${HOST}:8447/ws/v2',APPFLOWY_MCP_BASE_URL:''};${SSO_SNIPPET}</script></head>|" "$APPS/appflowy-web/dist.new/index.html"
rm -rf "$APPS/appflowy-web/dist.old"; [ -d "$APPS/appflowy-web/dist" ] && mv "$APPS/appflowy-web/dist" "$APPS/appflowy-web/dist.old"
mv "$APPS/appflowy-web/dist.new" "$APPS/appflowy-web/dist" && chmod -R a+rX "$APPS/appflowy-web"
install -m 0644 "$HERE/assimilis_s3.py" "$HERE/appflowy_gaps.py" "$APP/"

# Settings (root and the service user only).
(umask 027
cat > "$ETC/gotrue.env" <<ENV
GOTRUE_DB_DRIVER=postgres
DATABASE_URL=${DB}?search_path=auth
GOTRUE_JWT_SECRET=${JWT}
GOTRUE_JWT_EXP=604800
GOTRUE_JWT_ADMIN_GROUP_NAME=supabase_admin
GOTRUE_SITE_URL=${BASE}
GOTRUE_URI_ALLOW_LIST=${BASE}/**
API_EXTERNAL_URL=${BASE}/gotrue
GOTRUE_MAILER_AUTOCONFIRM=true
GOTRUE_DISABLE_SIGNUP=true
GOTRUE_EXTERNAL_EMAIL_ENABLED=true
PORT=9999
GOTRUE_API_HOST=127.0.0.1
ENV
cat > "$ETC/cloud.env" <<ENV
APPFLOWY_ENVIRONMENT=production
APPFLOWY_APPLICATION_PORT=7492
APPFLOWY_APPLICATION_HOST=127.0.0.1
APPFLOWY_BASE_URL=${BASE}
APPFLOWY_WEB_URL=${BASE}
APPFLOWY_WEBSOCKET_BASE_URL=wss://${HOST}:8447/ws/v2
APPFLOWY_DATABASE_URL=${DB}
APPFLOWY_DATABASE_MAX_CONNECTIONS=20
APPFLOWY_REDIS_URI=redis://127.0.0.1:6379/7
APPFLOWY_GOTRUE_BASE_URL=http://127.0.0.1:9999
APPFLOWY_GOTRUE_JWT_SECRET=${JWT}
APPFLOWY_ACCESS_CONTROL=true
APPFLOWY_S3_USE_MINIO=true
APPFLOWY_S3_CREATE_BUCKET=true
APPFLOWY_S3_MINIO_URL=http://127.0.0.1:7491
APPFLOWY_S3_ACCESS_KEY=${S3_KEY}
APPFLOWY_S3_SECRET_KEY=${S3_SECRET}
APPFLOWY_S3_BUCKET=appflowy
APPFLOWY_S3_PRESIGNED_URL_ENDPOINT=${BASE}/minio-api
APPFLOWY_MAILER_SMTP_HOST=localhost
APPFLOWY_MAILER_SMTP_PORT=25
APPFLOWY_MAILER_SMTP_USERNAME=none
APPFLOWY_MAILER_SMTP_EMAIL=none@localhost
APPFLOWY_MAILER_SMTP_PASSWORD=none
APPFLOWY_MAILER_SMTP_TLS_KIND=none
RUST_LOG=info
ENV
cat > "$ETC/s3.env" <<ENV
ASSIMILIS_S3_DIR=${STATE}/files
ASSIMILIS_S3_ACCESS_KEY=${S3_KEY}
ASSIMILIS_S3_PORT=7491
ENV
)
chgrp assimilis-appflowy "$ETC"/*.env

# GoTrue's tables, and the owner's AppFlowy account (sign-ups from others are off).
(cd "$APP" && set -a && . "$ETC/gotrue.env" && set +a && ln -sfn "$APP/gotrue-migrations" migrations \
  && runuser -u assimilis-appflowy --preserve-environment -- "$APP/bin/gotrue" migrate \
  && { runuser -u assimilis-appflowy --preserve-environment -- "$APP/bin/gotrue" admin createuser --admin --confirm "$OWNER_EMAIL" "$OWNER_PW" 2>&1 \
       | grep -qi "already exists\|created" || true; })

for unit in "$HERE"/assimilis-appflowy-*.service "$HERE/assimilis-appflowy.target"; do
  install -m 0644 "$unit" /etc/systemd/system/
done
systemctl daemon-reload
systemctl enable assimilis-appflowy.target
systemctl restart assimilis-appflowy.target
echo "Installed AppFlowy (its own GUI and backend) from components/. Add nginx-appflowy-8447.conf (see README.md),"
echo "then sign in as ${OWNER_EMAIL} with the password in ${STATE}/owner-password."
