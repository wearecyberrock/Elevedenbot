#!/usr/bin/env bash
# Run ON THE VPS: pull the latest code and apply it with the least disruption.
#  - Reinstalls packages only when package.json / package-lock.json changed (npm ci wipes node_modules,
#    including Puppeteer's Chrome, so running it on every push is slow).
#  - Restarts the service only when server code changed. Pages, styles, docs, tests and the Angel task
#    snapshot are served or read from disk, so they go live without a restart (browsers re-check them).
#  - FORCE_RESTART=1 restarts anyway.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(git rev-parse --show-toplevel)"
PREFIX="$(git rev-parse --show-prefix)"   # this app's folder inside the repo

before="$(git -C "$ROOT" rev-parse HEAD)"
git -C "$ROOT" pull --ff-only
after="$(git -C "$ROOT" rev-parse HEAD)"
if [ "$before" = "$after" ] && [ "${FORCE_RESTART:-0}" != "1" ]; then echo "Already up to date."; exit 0; fi

changed="$(git -C "$ROOT" diff --name-only "$before" "$after" -- "$PREFIX" | sed "s#^$PREFIX##")"
echo "Changed in this app:"; echo "${changed:-  (nothing)}"

if echo "$changed" | grep -qE '^package(-lock)?\.json$'; then
  echo "Packages changed: installing."
  npm ci --omit=dev --no-audit --no-fund
fi

# Chappa's 3D map: God's Eye View (vendored next to this app). ElevEden starts it with the server; it needs its own
# packages, installed when missing or when its lock file changed. Its dev tools are needed to serve it (vite), and
# Puppeteer's browser download is skipped (the viewer does not need it). A failed install only disables the 3D map.
GEV="$ROOT/${PREFIX%/}/../gods-eye-view"
if [ -f "$GEV/package.json" ]; then
  if [ ! -d "$GEV/node_modules" ] || git -C "$ROOT" diff --name-only "$before" "$after" | grep -q 'gods-eye-view/package-lock.json'; then
    echo "Installing God's Eye View packages."
    (cd "$GEV" && PUPPETEER_SKIP_DOWNLOAD=1 npm ci --no-audit --no-fund) && FORCE_RESTART=1 || echo "God's Eye View install failed; Chappa falls back to its evidence map."
  fi
fi

# Anything outside these paths is server code and needs a restart.
needs_restart="$(echo "$changed" | grep -vE '^(public/|modules/[^/]+/public/|docs/|tests/|angel/TASKS\.md$|angel/cloud/|[^/]+\.md$|\.agents/)' | grep -v '^$' || true)"
if [ -n "$needs_restart" ] || [ "${FORCE_RESTART:-0}" = "1" ]; then
  echo "Server code changed: restarting."
  sudo systemctl restart eleveden
  sleep 3
  systemctl is-active eleveden && echo "ElevEden restarted."
else
  echo "Only pages, styles or docs changed: live without a restart."
fi
