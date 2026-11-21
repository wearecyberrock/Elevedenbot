#!/usr/bin/env bash
# Installs the real OpenProject natively, built from the full source kept in this repo (components/openproject), no
# Docker (owner, 2026-11-21: "use the actual GUI", "put the full code and GUI in like Open Design"). Run as root on the
# VPS (Ubuntu 24.04). It follows OpenProject's own production build (components/openproject/docker/prod/setup/*.sh):
# Ruby from .ruby-version, Node 20, bundle install, the frontend build, then puma and its good_job worker.
# OpenProject then answers on 127.0.0.1:6000 under /openproject; nginx-openproject.conf puts it at
# https://elevedenbot.tech/openproject/, behind the owner gate. Needs about 2 GB of RAM while running and about 4 GB
# while it builds. Running it again rebuilds from a newer copy of the component folder and migrates the database.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "$HERE/../../../.." && pwd)
SRC=${ASSIMILIS_COMPONENTS:-$REPO/components}/openproject
HOST=${ASSIMILIS_HOST:-elevedenbot.tech}
APPS=/opt/assimilis-apps
APP=$APPS/openproject
STATE=/var/lib/assimilis-openproject
ENVFILE=/etc/assimilis-openproject/env
RUBY_VERSION=$(cat "$SRC/.ruby-version")
NODE_VERSION=20.9.0                       # what OpenProject's own build uses (docker/prod/Dockerfile)
RUBY=$APPS/ruby-$RUBY_VERSION
NODE=$APPS/node-$NODE_VERSION
[ -f "$SRC/SOURCE.json" ] || { echo "missing $SRC" >&2; exit 1; }

apt-get install -y build-essential git curl libssl-dev libreadline-dev zlib1g-dev libyaml-dev libffi-dev libgmp-dev \
    libpq-dev postgresql postgresql-contrib memcached imagemagick poppler-utils unrtf tesseract-ocr catdoc
id openproject >/dev/null 2>&1 || useradd --create-home --shell /bin/bash openproject
install -d -m 0755 "$APPS"
install -d -o openproject -g openproject -m 0750 "$STATE" "$STATE/files" "$APP"

# Ruby (its .ruby-version) with ruby-build, and Node, each in its own folder: nothing else on the server changes.
if [ ! -x "$RUBY/bin/ruby" ]; then
  [ -d "$APPS/ruby-build" ] || git clone --depth 1 https://github.com/rbenv/ruby-build.git "$APPS/ruby-build"
  "$APPS/ruby-build/bin/ruby-build" "$RUBY_VERSION" "$RUBY"
fi
if [ ! -x "$NODE/bin/node" ]; then
  install -d "$NODE"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.gz" | tar -xzf - -C "$NODE" --strip-components=1
fi

# The database, and the secrets, made once on the server and never committed.
pw() { [ -s "$STATE/$1" ] || (umask 077; head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c "$2" > "$STATE/$1"); cat "$STATE/$1"; }
DB_PW=$(pw db-password 32)
SECRET=$(pw secret-key-base 96)
ADMIN_PW=$(pw admin-password 20)
chown openproject:openproject "$STATE"/db-password "$STATE"/secret-key-base "$STATE"/admin-password
runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='openproject'" | grep -q 1 \
  || runuser -u postgres -- psql -c "CREATE ROLE openproject LOGIN PASSWORD '${DB_PW}'"
runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='openproject'" | grep -q 1 \
  || runuser -u postgres -- createdb -O openproject openproject

install -d -m 0750 -g openproject "$(dirname "$ENVFILE")"
(umask 027; cat > "$ENVFILE" <<ENV
RAILS_ENV=production
DATABASE_URL=postgres://openproject:${DB_PW}@127.0.0.1/openproject
SECRET_KEY_BASE=${SECRET}
OPENPROJECT_RAILS__RELATIVE__URL__ROOT=/openproject
OPENPROJECT_HOST__NAME=${HOST}
OPENPROJECT_HTTPS=true
OPENPROJECT_RAILS__CACHE__STORE=memcache
OPENPROJECT_CACHE__MEMCACHE__SERVER=127.0.0.1:11211
OPENPROJECT_ATTACHMENTS__STORAGE__PATH=${STATE}/files
OPENPROJECT_ENABLE__INTERNAL__ASSETS__SERVER=true
OPENPROJECT_INSTALLATION__TYPE=assimilis
OPENPROJECT_DEFAULT__LANGUAGE=en
OPENPROJECT_SEED__ADMIN__USER__PASSWORD=${ADMIN_PW}
OPENPROJECT_SEED__ADMIN__USER__PASSWORD__RESET=false
ENV
)
chgrp openproject "$ENVFILE"

# The app: a copy of the component folder, then its own production build (docker/prod/setup/bundle-install.sh and
# precompile-assets.sh).
(cd "$SRC" && tar --exclude=./ASSIMILIS.md --exclude=./SOURCE.json -cf - .) | runuser -u openproject -- tar -xf - -C "$APP"
as_op() { runuser -u openproject -- env -i HOME=/home/openproject PATH="$RUBY/bin:$NODE/bin:/usr/bin:/bin" bash -c "cd $APP && $*"; }
as_op "gem install --no-document bundler -v \$(tail -1 Gemfile.lock | tr -d ' ')"
as_op "bundle config set --local path vendor/bundle && bundle config set --local without 'test development' && bundle install --jobs=4 --retry=3"
as_op "JOBS=4 npm install && SECRET_KEY_BASE=1 RAILS_ENV=production DATABASE_URL=nulldb://db \
  OPENPROJECT_RAILS__RELATIVE__URL__ROOT=/openproject bin/rails openproject:plugins:register_frontend assets:precompile"
as_op "set -a && . $ENVFILE && set +a && bin/rails db:migrate db:seed"

sed -e "s#@APP@#$APP#g" -e "s#@RUBY@#$RUBY#g" -e "s#@NODE@#$NODE#g" -e "s#@ENVFILE@#$ENVFILE#g" \
  "$HERE/assimilis-openproject-web.service" > /etc/systemd/system/assimilis-openproject-web.service
sed -e "s#@APP@#$APP#g" -e "s#@RUBY@#$RUBY#g" -e "s#@NODE@#$NODE#g" -e "s#@ENVFILE@#$ENVFILE#g" \
  "$HERE/assimilis-openproject-worker.service" > /etc/systemd/system/assimilis-openproject-worker.service
systemctl daemon-reload
systemctl enable --now memcached assimilis-openproject-web.service assimilis-openproject-worker.service
systemctl restart assimilis-openproject-web.service assimilis-openproject-worker.service

echo "Installed OpenProject from components/openproject. Add nginx-openproject.conf to the main site (see README.md)."
echo "Sign in as 'admin' with the password in $STATE/admin-password."
