#!/usr/bin/env bash
# Deploy a reviewed commit to the live tree: test gate, state backup, health
# check and automatic rollback. Never resets or cleans; refuses a dirty tree.
#   controlplane/deploy_live.sh [--check] [REF]   (default REF: origin/main)
set -euo pipefail

LIVE=${ASSIMILIS_LIVE:-/opt/assimilis}
STATE=/var/lib/assimilis-controlplane
ORIGIN=https://elevedenbot.tech
CHECK_ONLY=0
if [ "${1:-}" = --check ]; then CHECK_ONLY=1; shift; fi
REF=${1:-origin/main}

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
die() { log "FAILED: $*"; exit 1; }

cd "$LIVE"
git fetch -q origin
[ -z "$(git status --porcelain --untracked-files=no)" ] || die "live tree has uncommitted tracked changes; commit them on a branch first"
prev=$(git rev-parse HEAD)
next=$(git rev-parse --verify "$REF^{commit}")
log "live=$prev target=$next"

run_tests() {
  local tree=$1
  export TMPDIR=/tmp/wg; mkdir -p "$TMPDIR"
  ( cd "$tree"
    python3 -m unittest discover -s controlplane/tests -p 'test_*.py'
    python3 -m unittest discover -s organelle/channels/wahgwan/tests -p 'test_*.py'
    for t in runtime/test_*.py; do python3 "$t" >/dev/null; done
    node --test webui/tests/test_wahgwan_hub_ui.cjs webui/tests/test_wahgwan_setup.cjs \
      webui/tests/test_owner_gate.mjs webui/tests/test_wahgwan_team.cjs >/dev/null )
}

# Test the exact target commit in a disposable worktree, never in the live tree.
scratch=$(mktemp -d /tmp/assimilis-deploy-XXXXXX)
trap 'git -C "$LIVE" worktree remove --force "$scratch" 2>/dev/null || true' EXIT
git worktree add -q --detach "$scratch" "$next"
ln -s "$LIVE/runtime/hermes-release" "$scratch/runtime/hermes-release"
log "running test suites on $next"
run_tests "$scratch" > "$scratch.log" 2>&1 || die "tests failed on $next; see $scratch.log"
log "all suites passed"
[ "$CHECK_ONLY" = 1 ] && { log "check only; nothing deployed"; exit 0; }
[ "$prev" = "$next" ] && { log "already deployed"; exit 0; }

backup=/var/backups/assimilis-deploy-$(date +%F-%H%M%S)
mkdir -m 700 -p "$backup"
cp -a "$STATE" "$backup/state"
echo "$prev" > "$backup/previous-commit"
changed=$(git diff --name-only "$prev" "$next")
# Keep the owner of every existing file git is about to rewrite.
while IFS= read -r f; do [ -e "$f" ] && stat -c '%U:%G %n' "$f"; done <<<"$changed" > "$backup/owners.txt"
log "backup in $backup"

switch_to() {
  git checkout -q --detach "$1"
  git switch -q -C deploy
  while read -r owner path; do [ -e "$path" ] && chown -h "$owner" "$path"; done < "$backup/owners.txt"
}

services() {
  local list=()
  grep -qE '^(controlplane|organelle)/' <<<"$changed" && list+=(assimilis-accounts)
  grep -qE '^webui/deployment/owner-gate' <<<"$changed" && list+=(assimilis-webui-gate)
  # Static UI files and tests are read per request; anything else in webui/ needs a restart.
  [ -n "$(grep -E '^webui/' <<<"$changed" | grep -vE '^webui/(deployment/[^/]+\.(js|css|html)|deployment/owner-gate\.mjs|tests/)' || true)" ] && list+=(assimilis-webui)
  printf '%s\n' "${list[@]}"
}

healthy() {
  local code
  for _ in $(seq 1 20); do
    code=$(curl -s -o /dev/null -m 3 -w '%{http_code}' http://127.0.0.1:8793/__health || true)
    [ "$code" = 200 ] && break; sleep 1
  done
  [ "$code" = 200 ] || return 1
  [ "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/assimilis-login")" = 200 ] || return 1
  [ "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/wahgwan")" = 200 ] || return 1
  case "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/")" in 200|302) ;; *) return 1;; esac
  [ "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' -X POST -H 'Content-Type: application/json' \
      -H "Origin: $ORIGIN" -d '{"username":"deploy-health-check","password":"not-a-real-password"}' \
      "$ORIGIN/v1/login")" = 401 ] || return 1
}

restart() { local s; for s in $(services); do log "restarting $s"; systemctl restart "$s"; done; }

switch_to "$next"
restart
if healthy; then
  log "deployed $next; healthy"
  exit 0
fi
log "health check failed; rolling back to $prev"
switch_to "$prev"
restart
healthy && die "rolled back to $prev; healthy again" || die "rolled back to $prev but STILL UNHEALTHY; check services now"
