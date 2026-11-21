#!/usr/bin/env bash
# Installs the real Chatwoot natively, built from the full source kept in this repo (components/chatwoot: everything
# outside enterprise/), no Docker (owner, 2026-11-21: "use the actual GUI", "put the full code and GUI in like Open
# Design"). Run as root on the VPS (Ubuntu 24.04). It follows Chatwoot's own Linux setup
# (components/chatwoot/deployment/setup_20.04.sh): Ruby from .ruby-version, Node 24 and pnpm, PostgreSQL with pgvector,
# Redis, then rails (port 3000) and sidekiq. nginx-chatwoot-8445.conf puts it at https://elevedenbot.tech:8445 behind
# the owner gate. Needs about 1.5 GB of RAM while running. Running it again rebuilds from a newer copy and migrates.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "$HERE/../../../.." && pwd)
SRC=${ASSIMILIS_COMPONENTS:-$REPO/components}/chatwoot
HOST=${ASSIMILIS_HOST:-elevedenbot.tech}
APPS=/opt/assimilis-apps
APP=$APPS/chatwoot
STATE=/var/lib/assimilis-chatwoot
RUBY_VERSION=$(cat "$SRC/.ruby-version")
NODE_VERSION=24.11.1
RUBY=$APPS/ruby-$RUBY_VERSION
NODE=$APPS/node-$NODE_VERSION
[ -f "$SRC/SOURCE.json" ] || { echo "missing $SRC" >&2; exit 1; }
[ ! -d "$SRC/enterprise" ] || { echo "$SRC/enterprise exists: it has its own licence and must stay out" >&2; exit 1; }

apt-get install -y build-essential git curl libssl-dev libreadline-dev zlib1g-dev libyaml-dev libffi-dev libgmp-dev \
    libpq-dev postgresql postgresql-contrib postgresql-16-pgvector redis-server imagemagick libvips42
id chatwoot >/dev/null 2>&1 || useradd --create-home --shell /bin/bash chatwoot
install -d -m 0755 "$APPS"
install -d -o chatwoot -g chatwoot -m 0750 "$STATE" "$APP"
systemctl enable --now postgresql redis-server

if [ ! -x "$RUBY/bin/ruby" ]; then
  [ -d "$APPS/ruby-build" ] || git clone --depth 1 https://github.com/rbenv/ruby-build.git "$APPS/ruby-build"
  "$APPS/ruby-build/bin/ruby-build" "$RUBY_VERSION" "$RUBY"
fi
if [ ! -x "$NODE/bin/node" ]; then
  install -d "$NODE"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.gz" | tar -xzf - -C "$NODE" --strip-components=1
fi

# Database role (Chatwoot enables its own extensions, pgvector among them, so it needs superuser, as in its setup).
pw() { [ -s "$STATE/$1" ] || (umask 077; head -c 64 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c "$2" > "$STATE/$1"); cat "$STATE/$1"; }
DB_PW=$(pw db-password 32)
SECRET=$(pw secret-key-base 63)
chown chatwoot:chatwoot "$STATE"/db-password "$STATE"/secret-key-base
runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='chatwoot'" | grep -q 1 \
  || runuser -u postgres -- psql -c "CREATE ROLE chatwoot LOGIN SUPERUSER PASSWORD '${DB_PW}'"

# The app: a copy of the component folder (enterprise/ is not in it), its .env, then its own build.
(cd "$SRC" && tar --exclude=./ASSIMILIS.md --exclude=./SOURCE.json -cf - .) | runuser -u chatwoot -- tar -xf - -C "$APP"
ENV=$APP/.env
[ -f "$ENV" ] || runuser -u chatwoot -- cp "$APP/.env.example" "$ENV"
setenv() { if grep -q "^$1=" "$ENV"; then sed -i "s#^$1=.*#$1=$2#" "$ENV"; else echo "$1=$2" >> "$ENV"; fi; }
setenv SECRET_KEY_BASE "$SECRET"
setenv FRONTEND_URL "https://${HOST}:8445"
setenv REDIS_URL redis://127.0.0.1:6379/5
setenv POSTGRES_HOST 127.0.0.1
setenv POSTGRES_USERNAME chatwoot
setenv POSTGRES_PASSWORD "$DB_PW"
setenv RAILS_ENV production
setenv NODE_ENV production
setenv RAILS_LOG_TO_STDOUT true
setenv ENABLE_ACCOUNT_SIGNUP false
setenv INSTALLATION_ENV linux_script
chmod 0600 "$ENV"; chown chatwoot:chatwoot "$ENV"

as_cw() { runuser -u chatwoot -- env -i HOME=/home/chatwoot PATH="$RUBY/bin:$NODE/bin:/usr/bin:/bin" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 bash -c "cd $APP && $*"; }
as_cw "gem install --no-document bundler -v \$(tail -1 Gemfile.lock | tr -d ' ')"
as_cw "bundle config set --local path vendor/bundle && bundle config set --local without 'test development' && bundle install --jobs=4 --retry=3"
as_cw "mkdir -p $APP/.bin && corepack enable --install-directory $APP/.bin && PATH=$APP/.bin:\$PATH pnpm install --frozen-lockfile"
as_cw "PATH=$APP/.bin:\$PATH RAILS_ENV=production NODE_OPTIONS=--max-old-space-size=4096 bundle exec rake assets:precompile"
as_cw "RAILS_ENV=production POSTGRES_STATEMENT_TIMEOUT=600s bundle exec rails db:chatwoot_prepare"

for unit in assimilis-chatwoot-web.service assimilis-chatwoot-worker.service; do
  sed -e "s#@APP@#$APP#g" -e "s#@RUBY@#$RUBY#g" -e "s#@NODE@#$NODE#g" "$HERE/$unit" > "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable --now assimilis-chatwoot-web.service assimilis-chatwoot-worker.service
systemctl restart assimilis-chatwoot-web.service assimilis-chatwoot-worker.service

echo "Installed Chatwoot from components/chatwoot. Add nginx-chatwoot-8445.conf (see README.md), open the Chatwoot tab"
echo "and create the first (owner) account there; sign-ups from others are off."
