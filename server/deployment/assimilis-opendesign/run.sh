#!/usr/bin/env bash
# Starts the OpenDesign daemon serving its web UI on loopback. No electron, no browser.
set -euo pipefail
HOME_DIR=${ASSIMILIS_OPENDESIGN_HOME:-/opt/assimilis/components/opendesign}
PORT=${OD_PORT:-7457}
HOST=${OD_BIND_HOST:-127.0.0.1}
[ -n "${TMPDIR:-}" ] && mkdir -p "$TMPDIR"
cd "$HOME_DIR"
# Apply only the reviewed, hash-pinned ACP compatibility repair. Unknown builds fail closed.
/usr/bin/python3 "$(dirname "${BASH_SOURCE[0]}")/patch-acp-resources.py" "$HOME_DIR"
# --serve-web serves the built Next.js bundle over the same port; --no-open keeps it headless.
exec /usr/bin/node apps/daemon/dist/cli.js daemon start --serve-web --no-open --host "$HOST" --port "$PORT"
