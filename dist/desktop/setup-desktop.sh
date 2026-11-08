#!/usr/bin/env bash
# Assimilis Desktop Setup Launcher (Linux & macOS)
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
python3 "$DIR/setup_wizard.py" "$@"
