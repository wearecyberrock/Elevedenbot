#!/usr/bin/env bash
# Preview by default; --yes applies the reviewed Hermes + REA setup.
set -euo pipefail
exec node "$(dirname "$0")/setup_hermes.js" "$@"
