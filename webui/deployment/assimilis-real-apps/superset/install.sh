#!/usr/bin/env bash
# Installs the real Apache Superset natively, built from the full source kept in this repo (components/superset), no
# Docker (owner, 2026-11-21: "use the actual GUI", "put the full code and GUI in like Open Design"). Run as root on the
# VPS (Ubuntu 24.04). It follows Superset's own build (components/superset/Dockerfile, the "lean" image): the frontend
# with npm (Node from superset-frontend/.nvmrc), then requirements/base.txt and the package itself on Python 3.11
# (installed with uv). Building the frontend needs about 6 GB of RAM for a few minutes; running needs about 0.6 GB.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "$HERE/../../../.." && pwd)
SRC=${ASSIMILIS_COMPONENTS:-$REPO/components}/superset
APP=/opt/assimilis-apps/superset
STATE=/var/lib/assimilis-superset
NODE_VERSION=$(tr -d 'v \n' < "$SRC/superset-frontend/.nvmrc")
NODE=/opt/assimilis-apps/node-$NODE_VERSION
[ -f "$SRC/SOURCE.json" ] || { echo "missing $SRC" >&2; exit 1; }

apt-get install -y --no-install-recommends build-essential libssl-dev libffi-dev libsasl2-dev libldap2-dev pkg-config curl zstd
id assimilis-superset >/dev/null 2>&1 || useradd --system --home "$STATE" --shell /usr/sbin/nologin assimilis-superset
install -d -o assimilis-superset -g assimilis-superset -m 0750 "$STATE"
install -d -m 0755 "$APP" "$APP/src"
if [ ! -x "$NODE/bin/node" ]; then
  install -d "$NODE"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.gz" | tar -xzf - -C "$NODE" --strip-components=1
fi
command -v uv >/dev/null 2>&1 || curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin sh

# The app: a copy of the component folder, then its frontend build and its Python package (editable, as its image does).
(cd "$SRC" && tar --exclude=./ASSIMILIS.md --exclude=./SOURCE.json -cf - .) | tar -xf - -C "$APP/src"
(cd "$APP/src/superset-frontend" && PATH="$NODE/bin:$PATH" NODE_OPTIONS=--max-old-space-size=6144 npm ci \
  && PATH="$NODE/bin:$PATH" NODE_OPTIONS=--max-old-space-size=6144 npm run build)
UV_PYTHON_INSTALL_DIR="$APP/python" uv venv --python 3.11 --allow-existing "$APP/venv"
(cd "$APP/src" && uv pip install --python "$APP/venv/bin/python" -r requirements/base.txt \
  && uv pip install --python "$APP/venv/bin/python" -e . --no-deps)

# The secret key: made once, kept on the server, never printed or committed.
if [ ! -s "$STATE/secret_key" ]; then
  (umask 077; "$APP/venv/bin/python" -c 'import secrets; print(secrets.token_urlsafe(48))' > "$STATE/secret_key")
fi
chown assimilis-superset:assimilis-superset "$STATE/secret_key"; chmod 0600 "$STATE/secret_key"

export SUPERSET_HOME="$STATE" SUPERSET_CONFIG_PATH="$HERE/superset_config.py" FLASK_APP=superset
run() { cd "$STATE" && runuser -u assimilis-superset -- env SUPERSET_HOME="$STATE" SUPERSET_CONFIG_PATH="$HERE/superset_config.py" FLASK_APP=superset "$@"; }
run "$APP/venv/bin/superset" db upgrade
if [ ! -s "$STATE/admin-password" ]; then
  (umask 077; "$APP/venv/bin/python" -c 'import secrets; print(secrets.token_urlsafe(18))' > "$STATE/admin-password")
  chown assimilis-superset:assimilis-superset "$STATE/admin-password"
  run "$APP/venv/bin/superset" fab create-admin --username owner --firstname Assimilis --lastname Owner \
      --email owner@localhost --password "$(cat "$STATE/admin-password")"
fi
run "$APP/venv/bin/superset" init

install -m 0644 "$HERE/assimilis-superset.socket" "$HERE/assimilis-superset-proxy.service" "$HERE/assimilis-superset.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-superset.socket
echo "Installed Apache Superset from components/superset. Sign in as 'owner' with the password in ${STATE}/admin-password (change it in Superset)."
echo "Then add nginx-superset-8446.conf (see README.md) so the Superset tab opens https://<your host>:8446/."
