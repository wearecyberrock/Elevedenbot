#!/usr/bin/env bash
# Deploy a newer V2 commit on the server (after switch-to-v2.sh has run once). As root:
#   bash /opt/assimilis/deploy/vps/deploy.sh [REF]     (default origin/main)
# Refuses a dirty tree, backs up the accounts state, switches the code, restarts, checks health, rolls code back if
# unhealthy. Code only: data is never rolled back (the backup is there to restore by hand).
set -euo pipefail
LIVE=${ASSIMILIS_LIVE:-/opt/assimilis}
STATE=${ASSIMILIS_STATE:-/var/lib/assimilis-controlplane}
ORIGIN=https://elevedenbot.tech
REF=${1:-origin/main}
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
die() { log "FAILED: $*"; exit 1; }
cd "$LIVE"
exec 9>"$(git rev-parse --git-common-dir)/assimilis-deploy.lock"; flock -n 9 || die "another deployment is running"
git fetch -q origin
[ -z "$(git status --porcelain --untracked-files=no)" ] || die "live tree has uncommitted changes"
prev=$(git rev-parse HEAD); next=$(git rev-parse --verify "$REF^{commit}")
[ "$prev" != "$next" ] || { log "already on $next"; exit 0; }
backup=/var/backups/assimilis-deploy-$(date +%F-%H%M%S)
python3 -I controlplane/state_backup.py "$STATE" "$backup" || die "state backup failed; nothing deployed"
echo "$prev" > "$backup/previous-commit"
healthy() {
  local code
  for _ in $(seq 1 60); do code=$(curl -s -o /dev/null -m 3 -w '%{http_code}' http://127.0.0.1:8790/health) || code=000; [ "$code" = 200 ] && break; sleep 1; done
  [ "$code" = 200 ] || return 1
  [ "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/assimilis-login")" = 200 ] || return 1
  [ "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/")" = 302 ] || return 1
}
go() { git checkout -q --detach "$1" && git switch -q -C deploy && systemctl restart assimilis-accounts assimilis-webui; }
if go "$next" && healthy; then log "deployed $next; healthy"; exit 0; fi
log "unhealthy: rolling code back to $prev (data not restored; backup $backup)"
go "$prev" && healthy && die "rolled back to $prev; healthy again"
die "rolled back to $prev but STILL UNHEALTHY; manual recovery needed"
