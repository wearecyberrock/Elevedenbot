#!/usr/bin/env bash
# Run ON THE VPS: pull the latest code, install, restart the bot service.
set -euo pipefail
cd "$(dirname "$0")/.."
git -C "$(git rev-parse --show-toplevel)" pull --ff-only
npm ci --omit=dev --no-audit --no-fund
sudo systemctl restart eleveden
sleep 3
systemctl is-active eleveden && echo "ElevEden restarted."
