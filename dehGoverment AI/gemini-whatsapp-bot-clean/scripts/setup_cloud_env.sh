#!/usr/bin/env bash
# Repeatable Node/Chromium setup. Existing installed Chromium is reused.
set -euo pipefail
app_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
cd "$app_dir"
browser_binary=''
for candidate in chromium chromium-browser google-chrome-stable google-chrome; do
  if command -v "$candidate" >/dev/null 2>&1; then browser_binary=$(command -v "$candidate"); break; fi
done
if [[ -z "$browser_binary" ]]; then
  if ! command -v apt-get >/dev/null 2>&1; then
    echo 'Install Chromium or set PUPPETEER_EXECUTABLE_PATH before running the bot.' >&2
    exit 1
  fi
  if [[ $(id -u) == 0 ]]; then
    apt-get update
    apt-get install -y chromium ca-certificates fonts-liberation
  else
    sudo -n apt-get update
    sudo -n apt-get install -y chromium ca-certificates fonts-liberation
  fi
  browser_binary=$(command -v chromium)
fi
export PUPPETEER_EXECUTABLE_PATH="$browser_binary"
export PUPPETEER_SKIP_DOWNLOAD=true
node --version
npm ci
node --check index.js
"$browser_binary" --version
printf 'Dependencies verified. Set dashboard credentials and business API bindings before starting.\n'
printf 'For isolated business instances: SKIP_PRIMARY_WHATSAPP=true NODE_USE_ENV_PROXY=1 npm start\n'
printf 'Chromium path: %s\n' "$browser_binary"
