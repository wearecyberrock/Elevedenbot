#!/usr/bin/env bash
# Starts Open Higgsfield's own Next.js app on loopback, from the built copy install.sh made.
set -euo pipefail
HOME_DIR=${ASSIMILIS_OPEN_HIGGSFIELD_HOME:-/opt/assimilis-open-higgsfield}
cd "$HOME_DIR"
[ -d .next ] || { echo "not built: $HOME_DIR/.next is missing (run install.sh)" >&2; exit 1; }
exec /usr/bin/node node_modules/next/dist/bin/next start --hostname "${HOSTNAME:-127.0.0.1}" --port "${PORT:-7467}"
