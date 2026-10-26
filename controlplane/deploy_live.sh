#!/usr/bin/env bash
# Deploy a reviewed commit: test gate, consistent state backup, health check
# and code rollback. Never resets or cleans; refuses a dirty tree. Rolling back
# code does not undo DB writes or migrations; the backup is restored by hand.
#   controlplane/deploy_live.sh [--check] [REF]   (default REF: origin/main)
set -euo pipefail

LIVE=${ASSIMILIS_LIVE:-/opt/assimilis}
STATE=${ASSIMILIS_STATE:-/var/lib/assimilis-controlplane}
BACKUPS=${ASSIMILIS_BACKUPS:-/var/backups}
ORIGIN=https://elevedenbot.tech
CHECK_ONLY=0
if [ "${1:-}" = --check ]; then CHECK_ONLY=1; shift; fi
REF=${1:-origin/main}

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
die() { log "FAILED: $*"; exit 1; }

cd "$LIVE"
# All invocations (including --check) serialize through the shared Git dir.
# Advisory lock: operators must still refrain from concurrent manual edits.
common=$(git rev-parse --git-common-dir)
exec 9>"$common/assimilis-deploy.lock"
flock -n 9 || die "another deployment is in progress"
git fetch -q origin
status=$(git status --porcelain --untracked-files=no) || die "cannot inspect live status"
[ -z "$status" ] || die "live tree has uncommitted tracked changes; commit them on a branch first"
prev=$(git rev-parse HEAD)
next=$(git rev-parse --verify "$REF^{commit}")
log "live=$prev target=$next"

run_tests() {
  local tree=$1
  # This function is called in an OR-list: Bash disables errexit throughout
  # its body. Every stage must therefore propagate failure explicitly.
  ( cd "$tree" || exit 1
    export TMPDIR=${TMPDIR:-/tmp}
    python3 -m unittest discover -s controlplane/tests -p 'test_*.py' || exit 1
    python3 -m unittest discover -s organelle/channels/wahgwan/tests -p 'test_*.py' || exit 1
    python3 -m unittest discover -s organelle/hes/tests -t organelle -p 'test_*.py' || exit 1
    for t in runtime/test_*.py; do python3 "$t" >/dev/null || exit 1; done
    node --test webui/tests/test_wahgwan_hub_ui.cjs webui/tests/test_wahgwan_setup.cjs \
      webui/tests/test_owner_gate.mjs webui/tests/test_wahgwan_team.cjs \
      webui/tests/test_assimilis_auth_ui.cjs webui/tests/test_wahgwan_live.cjs \
      webui/tests/test_hes_ui.cjs webui/tests/test_hes_static.cjs \
      organelle/channels/wahgwan/link/test_link.cjs >/dev/null )
}

# Test the exact target commit in a disposable worktree, never in the live tree.
# Repo code only, under a world-traversable parent: the worker test runs a
# step as a non-root user that must read it. Test temp files go to $TMPDIR.
scratch=$(mktemp -d "${ASSIMILIS_SCRATCH:-/tmp}/assimilis-deploy-XXXXXX")
chmod 755 "$scratch"
trap 'git -C "$LIVE" worktree remove --force "$scratch" 2>/dev/null || true; rm -rf -- "$scratch"' EXIT
git worktree add -q --detach "$scratch" "$next"
ln -s "$LIVE/runtime/hermes-release" "$scratch/runtime/hermes-release"
log "running test suites on $next"
run_tests "$scratch" > "$scratch.log" 2>&1 || die "tests failed on $next; see $scratch.log"
log "all suites passed"
current=$(git rev-parse HEAD) || die "cannot inspect live revision after tests"
[ "$current" = "$prev" ] || die "live revision changed during tests"
status=$(git status --porcelain --untracked-files=no) || die "cannot inspect live status after tests"
[ -z "$status" ] || die "live tree changed during tests"
[ "$CHECK_ONLY" = 1 ] && { log "check only; nothing deployed"; exit 0; }
[ "$prev" = "$next" ] && { log "already deployed"; exit 0; }

# SQLite online backup from the tested target, never cp -a of a running store.
backup=$BACKUPS/assimilis-deploy-$(date +%F-%H%M%S)-$$
python3 -I "$scratch/controlplane/state_backup.py" "$STATE" "$backup" || die "state backup failed; nothing deployed"
echo "$prev" > "$backup/previous-commit"
log "state backup in $backup"
changed=$(git diff --name-only "$prev" "$next")
# Keep the owner of every existing file git is about to rewrite.
owners="$backup/owners.txt"
while IFS= read -r f; do
  if [ -e "$f" ]; then stat -c '%U:%G %n' "$f"; fi
done <<<"$changed" > "$owners"

switch_to() {
  git checkout -q --detach "$1" || return 1
  git switch -q -C deploy || return 1
  while read -r owner path; do
    if [ -e "$path" ]; then chown -h "$owner" "$path" || return 1; fi
  done < "$owners"
}

services() {
  local list=()
  grep -qE '^(controlplane|organelle)/' <<<"$changed" && list+=(assimilis-accounts)
  grep -qE '^webui/deployment/owner-gate' <<<"$changed" && list+=(assimilis-webui-gate)
  grep -qE '^organelle/channels/wahgwan/link/' <<<"$changed" && systemctl cat assimilis-wahgwan-link >/dev/null 2>&1 && list+=(assimilis-wahgwan-link)
  grep -qE '^controlplane/owner_agent\.py$' <<<"$changed" && systemctl cat assimilis-owner-agent >/dev/null 2>&1 && list+=(assimilis-owner-agent)
  grep -qE '^controlplane/assimilis_parallel\.py$' <<<"$changed" && systemctl cat assimilis-parallel >/dev/null 2>&1 && list+=(assimilis-parallel)
  # Static UI files and tests are read per request; anything else in webui/ needs a restart.
  [ -n "$(grep -E '^webui/' <<<"$changed" | grep -vE '^webui/(deployment/[^/]+\.(js|css|html)|deployment/owner-gate\.mjs|tests/)' || true)" ] && list+=(assimilis-webui)
  printf '%s\n' "${list[@]}"
}

healthy() {
  local code
  for _ in {1..20}; do
    # Curl can print a status and still fail (e.g. a truncated response).
    code=$(curl -s -o /dev/null -m 3 -w '%{http_code}' http://127.0.0.1:8793/__health) || code=000
    [ "$code" = 200 ] && break
    sleep 1
  done
  [ "$code" = 200 ] || return 1
  code=$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/assimilis-login") || return 1
  [ "$code" = 200 ] || return 1
  code=$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/wahgwan") || return 1
  [ "$code" = 200 ] || return 1
  code=$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/") || return 1
  case "$code" in 200|302) ;; *) return 1;; esac
  code=$(curl -sk -o /dev/null -m 10 -w '%{http_code}' -X POST -H 'Content-Type: application/json' \
      -H "Origin: $ORIGIN" -d '{"username":"deploy-health-check","password":"not-a-real-password"}' \
      "$ORIGIN/assimilis-api/v1/login") || return 1
  [ "$code" = 401 ] || return 1
}

restart() {
  local s
  for s in $(services); do
    log "restarting $s"
    systemctl restart "$s" || return 1
  done
}

# Functions in this conditional must propagate failures explicitly, too.
if switch_to "$next" && restart && healthy; then
  log "deployed $next; healthy"
  exit 0
fi
log "deployment failed; rolling back CODE to $prev; DB state was not restored (backup: $backup)"
switch_to "$prev" || die "CODE ROLLBACK FAILED for $prev; manual recovery required; DB state was not restored (backup: $backup)"
if restart && healthy; then
  die "code rolled back to $prev; healthy again; DB state was not restored (backup: $backup)"
fi
die "code rolled back to $prev but STILL UNHEALTHY; manual recovery required; DB state was not restored (backup: $backup)"
