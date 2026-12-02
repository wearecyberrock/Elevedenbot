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
# Sync bundled Hermes plugins (hud_display + hermes-bot-kit) into /root/.hermes/plugins on each deploy.
sync_plugins() {
  [ -d "$LIVE/server/hermes-plugins" ] || return 0
  mkdir -p /root/.hermes/plugins
  for pdir in "$LIVE/server/hermes-plugins"/*; do
    [ -d "$pdir" ] || continue
    pname=$(basename "$pdir")
    rm -rf "/root/.hermes/plugins/$pname"
    cp -R "$pdir" "/root/.hermes/plugins/$pname"
  done
  if [ -x /root/.local/bin/hermes ]; then
    for plug in hud_display assimilis_canvas assimilis_evolution agent_delegation texting-style email-drafts remote-cua slack-check slack-connect; do
      HERMES_HOME=/root/.hermes /root/.local/bin/hermes plugins enable "$plug" >/dev/null 2>&1 || true
    done
  fi
}
# Carmic's editor is built on the server from its source (not in git). A build that fails never stops a deployment:
# Carmic's screen then says the editor is not built, and deploy/vps/build-carmic.sh can be run again by hand.
carmic() { [ ! -f deploy/vps/build-carmic.sh ] || timeout 1200 bash deploy/vps/build-carmic.sh || log "note: Carmic's editor was not built (run deploy/vps/build-carmic.sh)"; }
botkit_real() { [ ! -f deploy/vps/build-botkit.sh ] || timeout 1200 bash deploy/vps/build-botkit.sh || log "note: Bot Kit real GUI was not built (run deploy/vps/build-botkit.sh)"; }
hermes_web() { [ ! -f deploy/vps/build-hermes-web.sh ] || timeout 1200 bash deploy/vps/build-hermes-web.sh || log "note: Hermes WebUI was not built (run deploy/vps/build-hermes-web.sh)"; }
openmausbot() { [ ! -f deploy/vps/build-openmausbot.sh ] || timeout 1200 bash deploy/vps/build-openmausbot.sh || log "note: OpenMausBot was not built (run deploy/vps/build-openmausbot.sh)"; }
sync_submodules() { [ ! -f .gitmodules ] || git submodule update --init --depth 1 || log "note: agent submodules could not update"; }
opencode_build() { [ ! -f deploy/vps/build-opencode.sh ] || timeout 1200 bash deploy/vps/build-opencode.sh || log "note: OpenCode was not built (run deploy/vps/build-opencode.sh)"; }
opendesign_build() { [ ! -f deploy/vps/build-opendesign.sh ] || timeout 1200 bash deploy/vps/build-opendesign.sh || log "note: Open Design was not built (run deploy/vps/build-opendesign.sh)"; }
t3code_build() { [ ! -f deploy/vps/build-t3code.sh ] || timeout 1200 bash deploy/vps/build-t3code.sh || log "note: T3 Code was not built (run deploy/vps/build-t3code.sh)"; }
sync_opencode_unit() {
  if [ -f /etc/systemd/system/assimilis-code.service ] && [ -f "$LIVE/server/deployment/assimilis-code/assimilis-code.service" ]; then
    install -m 0644 "$LIVE/server/deployment/assimilis-code/assimilis-code.service" /etc/systemd/system/assimilis-code.service
    [ -f "$LIVE/server/deployment/assimilis-code/assimilis-code.socket" ] && install -m 0644 "$LIVE/server/deployment/assimilis-code/assimilis-code.socket" /etc/systemd/system/assimilis-code.socket
    [ -f "$LIVE/server/deployment/assimilis-code/assimilis-code-proxy.service" ] && install -m 0644 "$LIVE/server/deployment/assimilis-code/assimilis-code-proxy.service" /etc/systemd/system/assimilis-code-proxy.service
    systemctl daemon-reload
    systemctl try-restart assimilis-code.service || true
  fi
}
go() { git checkout -q --detach "$1" && git switch -q -C deploy && { sync_submodules || true; } && { sync_plugins || true; } && { sync_opencode_unit || true; } && { carmic || true; } && { botkit_real || true; } && { hermes_web || true; } && { openmausbot || true; } && { opencode_build || true; } && { opendesign_build || true; } && { t3code_build || true; } && systemctl restart assimilis-accounts assimilis-webui; }
if go "$next" && healthy; then log "deployed $next; healthy"; exit 0; fi
log "unhealthy: rolling code back to $prev (data not restored; backup $backup)"
go "$prev" && healthy && die "rolled back to $prev; healthy again"
die "rolled back to $prev but STILL UNHEALTHY; manual recovery needed"
