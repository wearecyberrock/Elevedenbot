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
    for plug in hud_display assimilis_canvas assimilis_evolution hes_system agent_delegation texting-style email-drafts remote-cua slack-check slack-connect; do
      HERMES_HOME=/root/.hermes /root/.local/bin/hermes plugins enable "$plug" >/dev/null 2>&1 || true
    done
  fi
}
# In-repo agents & TUI built from source on the server (built files stay out of git; external studios like Carmic/Open Higgsfield live in their own repos).
cli_install() { [ ! -f bin/install-cli.sh ] || bash bin/install-cli.sh || log "note: CLI symlinks not refreshed"; }
hermes_tui() {
  if [ -d hermes-agent/ui-tui ] && [ ! -f hermes-agent/ui-tui/dist/entry.js ] && command -v node >/dev/null 2>&1; then
    (cd hermes-agent && timeout 600 node scripts/build/tui.mjs) || log "note: Assimilis custom TUI (ui-tui) was not built"
  fi
}
botkit_real() { [ ! -f deploy/vps/build-botkit.sh ] || timeout 1200 bash deploy/vps/build-botkit.sh || log "note: Bot Kit real GUI was not built (run deploy/vps/build-botkit.sh)"; }
hermes_web() { [ ! -f deploy/vps/build-hermes-web.sh ] || timeout 1200 bash deploy/vps/build-hermes-web.sh || log "note: Hermes WebUI was not built (run deploy/vps/build-hermes-web.sh)"; }
openmausbot() { [ ! -f deploy/vps/build-openmausbot.sh ] || timeout 1200 bash deploy/vps/build-openmausbot.sh || log "note: OpenMausBot was not built (run deploy/vps/build-openmausbot.sh)"; }
opencode_build() { [ ! -f deploy/vps/build-opencode.sh ] || timeout 1200 bash deploy/vps/build-opencode.sh || log "note: OpenCode was not built (run deploy/vps/build-opencode.sh)"; }
opendesign_build() { [ ! -f deploy/vps/build-opendesign.sh ] || timeout 1200 bash deploy/vps/build-opendesign.sh || log "note: Open Design was not built (run deploy/vps/build-opendesign.sh)"; }
t3code_build() { [ ! -f deploy/vps/build-t3code.sh ] || timeout 1200 bash deploy/vps/build-t3code.sh || log "note: T3 Code was not built (run deploy/vps/build-t3code.sh)"; }
sync_agent_units() {
  local changed=0
  for spec in \
    "assimilis-code:assimilis-code.service" \
    "assimilis-code:assimilis-code.socket" \
    "assimilis-code:assimilis-code-proxy.service" \
    "assimilis-opendesign:assimilis-opendesign.service" \
    "assimilis-opendesign:assimilis-opendesign.socket" \
    "assimilis-opendesign:assimilis-opendesign-proxy.service" \
    "assimilis-t3code:assimilis-t3code.service" \
    "assimilis-t3code:assimilis-t3code.socket" \
    "assimilis-t3code:assimilis-t3code-proxy.service"; do
    local dir="${spec%%:*}" unit="${spec#*:}"
    if [ -f "/etc/systemd/system/$unit" ] && [ -f "$LIVE/server/deployment/$dir/$unit" ]; then
      install -m 0644 "$LIVE/server/deployment/$dir/$unit" "/etc/systemd/system/$unit"
      changed=1
    fi
  done
  if [ "$changed" = 1 ]; then
    systemctl daemon-reload
    systemctl try-restart assimilis-code.service assimilis-opendesign.service assimilis-t3code.service || true
  fi
}
cli_check() { [ ! -x bin/install-agent-clis.sh ] || bash bin/install-agent-clis.sh --check || true; }
go() { git checkout -q --detach "$1" && git switch -q -C deploy && { cli_install || true; } && { sync_plugins || true; } && { sync_agent_units || true; } && { hermes_tui || true; } && { botkit_real || true; } && { hermes_web || true; } && { openmausbot || true; } && { opencode_build || true; } && { opendesign_build || true; } && { t3code_build || true; } && { cli_check || true; } && systemctl restart assimilis-accounts assimilis-webui; }
if go "$next" && healthy; then log "deployed $next; healthy"; exit 0; fi
log "unhealthy: rolling code back to $prev (data not restored; backup $backup)"
go "$prev" && healthy && die "rolled back to $prev; healthy again"
die "rolled back to $prev but STILL UNHEALTHY; manual recovery needed"
