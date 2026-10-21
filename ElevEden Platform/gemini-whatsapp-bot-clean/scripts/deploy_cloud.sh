#!/usr/bin/env bash
# Run on the VPS. Validate the exact incoming revision before touching the live tree.
set -euo pipefail
cd "$(dirname "$0")/.."
APP_DIR="$(pwd)"
ROOT="$(git rev-parse --show-toplevel)"
PREFIX="$(git rev-parse --show-prefix)"
GUARD="$APP_DIR/modules/platform/liveHardeningGuard.js"
node -e 'const r=require(process.argv[1]).isGitBusy(process.argv[2]); if(r.busy){console.error(r.reason);process.exit(1)}' "$GUARD" "$APP_DIR"
DEPLOY_LOCK="$(git rev-parse --path-format=absolute --git-path eleveden-deploy.lock)"
if ! mkdir "$DEPLOY_LOCK"; then echo "Another deployment holds $DEPLOY_LOCK; deferred."; exit 1; fi
trap 'rmdir "$DEPLOY_LOCK" 2>/dev/null || true' EXIT
if [ -n "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ]; then
  echo "Local edits are present; deployment deferred without overwriting them."
  exit 1
fi
which unzip >/dev/null 2>&1 || (sudo apt-get update -qq && sudo apt-get install -y -qq unzip 2>/dev/null || true)
before="$(git -C "$ROOT" rev-parse HEAD)"
git -C "$ROOT" fetch origin
after="$(git -C "$ROOT" rev-parse '@{upstream}')"
if [ "$before" = "$after" ] && [ "${FORCE_RESTART:-0}" != "1" ]; then echo "Already up to date."; exit 0; fi
node -e 'const r=require(process.argv[1]).verifyGitRevisionSyntaxAndConflicts(process.argv[2],process.argv[3]);if(!r.ok){console.error(JSON.stringify(r));process.exit(1)}' "$GUARD" "$APP_DIR" "$after"
if [ "$(git -C "$ROOT" rev-parse HEAD)" != "$before" ] || [ -n "$(git -C "$ROOT" status --porcelain --untracked-files=no)" ]; then
  echo "Another editor changed the repository during validation; deployment deferred."
  exit 1
fi
git -C "$ROOT" merge --ff-only "$after"
changed="$(git -C "$ROOT" diff --name-only "$before" "$after" -- "${PREFIX:-.}" | sed "s#^$PREFIX##")"
echo "Changed in this app:"
echo "${changed:-  (nothing)}"
packages_changed=0
if echo "$changed" | grep -qE '^package(-lock)?\.json$'; then packages_changed=1; fi

rollback() {
  # reset --keep refuses conflicting local edits; the HEAD lease protects new commits.
  if [ "$(git -C "$ROOT" rev-parse HEAD)" != "$after" ]; then
    echo "Rollback deferred: another commit arrived. Preserve it and recover the service manually."
    return 1
  fi
  if ! git -C "$ROOT" reset --keep "$before"; then
    echo "Rollback refused because local edits conflict. No edits were discarded."
    return 1
  fi
  if [ "$packages_changed" = "1" ]; then npm ci --omit=dev --no-audit --no-fund || return 1; fi
  sudo systemctl restart eleveden || return 1
  systemctl is-active --quiet eleveden
}

if [ "$packages_changed" = "1" ]; then
  if ! npm ci --omit=dev --no-audit --no-fund; then
    echo "Dependency installation failed; attempting guarded recovery."
    rollback || echo "Recovery needs operator attention."
    exit 1
  fi
fi
needs_restart="$(echo "$changed" | grep -vE '^(public/|modules/[^/]+/public/|docs/|tests/|angel/TASKS\.md$|angel/cloud/|[^/]+\.md$|\.agents/|vigil$)' | grep -v '^$' || true)"
if [ -n "$needs_restart" ] || [ "${FORCE_RESTART:-0}" = "1" ]; then
  if sudo systemctl restart eleveden && sleep 4 && systemctl is-active --quiet eleveden; then
    echo "ElevEden restarted cleanly."
  else
    echo "Service health check failed; attempting guarded recovery to $before."
    rollback || echo "Recovery needs operator attention; existing edits were preserved."
    exit 1
  fi
else
  echo "Only pages, styles or docs changed: live without a restart."
fi
