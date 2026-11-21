#!/usr/bin/env bash
# Installs the real Apache Superset (Apache-2.0), natively, no Docker (owner, 2026-11-21). Run as root on the VPS.
# Tested on Ubuntu 24.04: Superset 4.1.2 on Python 3.11 (installed with uv; Ubuntu's 3.12 is too new for it).
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
VERSION=4.1.2
APP=/opt/assimilis-apps/superset
STATE=/var/lib/assimilis-superset

apt-get install -y --no-install-recommends build-essential libssl-dev libffi-dev libsasl2-dev libldap2-dev pkg-config curl
id assimilis-superset >/dev/null 2>&1 || useradd --system --home "$STATE" --shell /usr/sbin/nologin assimilis-superset
install -d -o assimilis-superset -g assimilis-superset -m 0750 "$STATE"
install -d -m 0755 "$APP"
command -v uv >/dev/null 2>&1 || curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin sh
UV_PYTHON_INSTALL_DIR="$APP/python" uv venv --python 3.11 --allow-existing "$APP/venv"
# setuptools<81 (Superset 4.1 imports pkg_resources) and marshmallow<4 (Superset 4.1 breaks on 4): found by testing.
uv pip install --python "$APP/venv/bin/python" "apache-superset==${VERSION}" gunicorn "setuptools<81" "marshmallow<4"

# The secret key: made once, kept on the server, never printed or committed.
if [ ! -s "$STATE/secret_key" ]; then
  (umask 077; "$APP/venv/bin/python" -c 'import secrets; print(secrets.token_urlsafe(48))' > "$STATE/secret_key")
fi
chown assimilis-superset:assimilis-superset "$STATE/secret_key"; chmod 0600 "$STATE/secret_key"

export SUPERSET_HOME="$STATE" SUPERSET_CONFIG_PATH="$HERE/superset_config.py" FLASK_APP=superset
run() { runuser -u assimilis-superset -- env SUPERSET_HOME="$STATE" SUPERSET_CONFIG_PATH="$HERE/superset_config.py" FLASK_APP=superset "$@"; }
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
echo "Installed Apache Superset ${VERSION}. Sign in as 'owner' with the password in ${STATE}/admin-password (change it in Superset)."
echo "Then add nginx-superset-8446.conf (see README.md) so the Superset tab opens https://<your host>:8446/."
