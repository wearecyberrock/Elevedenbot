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

# Chappa's 3D map (God's Eye View) ships as built files in modules/chappa-bot/viewer/gods-eye-build and is served
# by ElevEden itself: nothing to install here.

# Pre-flight safety gate: verify no Git merge conflict markers or JS syntax errors landed in changed files.
changed_js="$(echo "$changed" | grep -E '\.(c?js|mjs)$' || true)"
if [ -n "$changed_js" ]; then
  for jf in $changed_js; do
    if [ -f "$jf" ]; then
      if grep -qE '^(<<<<<<< |=======$|>>>>>>> )' "$jf"; then
        echo "CRITICAL: Merge conflict marker found in $jf! Rolling back to $before to protect live server."
        git -C "$ROOT" reset --hard "$before"
        exit 1
      fi
      if ! node --check "$jf"; then
        echo "CRITICAL: JS syntax check failed in $jf! Rolling back to $before to protect live server."
        git -C "$ROOT" reset --hard "$before"
        exit 1
      fi
    fi
  done
fi

# Anything outside these paths is server code and needs a restart.
needs_restart="$(echo "$changed" | grep -vE '^(public/|modules/[^/]+/public/|docs/|tests/|angel/TASKS\.md$|angel/cloud/|[^/]+\.md$|\.agents/)' | grep -v '^$' || true)"
if [ -n "$needs_restart" ] || [ "${FORCE_RESTART:-0}" = "1" ]; then
  echo "Server code changed and passed syntax checks: restarting."
  sudo systemctl restart eleveden
  sleep 4
  if systemctl is-active --quiet eleveden; then
    echo "ElevEden restarted cleanly."
  else
    echo "CRITICAL: eleveden failed to start after pull! Rolling back to $before and restarting..."
    git -C "$ROOT" reset --hard "$before"
    sudo systemctl restart eleveden
    exit 1
  fi
else
  echo "Only pages, styles or docs changed: live without a restart."
fi
