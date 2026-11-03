#!/bin/sh
# Assimilis Sekki: build the Python environment for the Sekki engine (Vigil SOC on SQLite).
#   sudo organelle/chappa/sekki/install.sh [VENV]      default VENV: /opt/assimilis-sekki/venv
# Safe to re-run. Installs Vigil's own requirements plus the test tools; no services are started.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
venv=${1:-/opt/assimilis-sekki/venv}
python3 -m venv "$venv"
"$venv/bin/pip" install -q --upgrade pip
"$venv/bin/pip" install -q -r "$here/engine/requirements.txt" -r "$here/engine/requirements-dev.txt" pytest-timeout
cd "$here" && "$venv/bin/python" -c "import assimilis_sekki.store as s; s.adapt(); print('Sekki engine ready:', s.models()[2].__tablename__)"
