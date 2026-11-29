#!/usr/bin/env bash
# Switch the server from Assimilis V1 to V2. Run ONCE, as root, on the server, after V2 is on main:
#
#   sudo bash /opt/assimilis/deploy/vps/switch-to-v2.sh        (after: git -C /opt/assimilis fetch origin)
#   or:  git -C /opt/assimilis fetch origin && git -C /opt/assimilis show origin/main:deploy/vps/switch-to-v2.sh | sudo bash
#
# What it does:
#   1. Backs up: the accounts state (SQLite online backup), the V1 commit, every assimilis unit file, the nginx site.
#   2. Puts /opt/assimilis on V2 (origin/main). Your data folders are not touched: same login, HES, Wha Gwan,
#      Hermes home and engine state.
#   3. Retires the V1-only services (Chappa, Sekki, Quantgent, hacking tools, Open Design, the old notes app, the old
#      owner gate) and repoints services whose files moved from webui/ to server/.
#   4. Installs the V2 engine service and the V2 nginx site.
#   5. Restarts, checks health, and ROLLS BACK to V1 automatically if V2 is not healthy.
#
# Undo by hand later: bash /var/backups/assimilis-v1-*/rollback.sh
set -euo pipefail

LIVE=${ASSIMILIS_LIVE:-/opt/assimilis}
STATE=${ASSIMILIS_STATE:-/var/lib/assimilis-controlplane}
ORIGIN=https://elevedenbot.tech
REF=${1:-origin/main}
BACKUP=/var/backups/assimilis-v1-$(date +%F-%H%M%S)
UNITS_DIR=/etc/systemd/system
RETIRE='^assimilis-(chappa|sekki|quantgent|hackingtools|toolbox-inventory|opendesign|notes|webui-gate|desktop-updates)'

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
die() { log "FAILED: $*"; exit 1; }
[ "$(id -u)" = 0 ] || die "run as root"
cd "$LIVE"
git fetch -q origin
next=$(git rev-parse --verify "$REF^{commit}")
git cat-file -e "$next:server/server.py" 2>/dev/null || die "$REF is not Assimilis V2 (no server/server.py); nothing changed"
prev=$(git rev-parse HEAD)
[ "$prev" != "$next" ] || die "already on $next"

# 1. Backups.
mkdir -p "$BACKUP/units" "$BACKUP/nginx"
echo "$prev" > "$BACKUP/previous-commit"
python3 -I "$LIVE/controlplane/state_backup.py" "$STATE" "$BACKUP/accounts-state" || die "state backup failed; nothing changed"
cp -a "$UNITS_DIR"/assimilis-* "$BACKUP/units/" 2>/dev/null || true
cp -a /etc/nginx/sites-available "$BACKUP/nginx/" 2>/dev/null || true
cp -a /etc/nginx/sites-enabled "$BACKUP/nginx/" 2>/dev/null || true
systemctl list-units --type=service,timer --all --no-legend 'assimilis-*' | awk '{print $1}' > "$BACKUP/units-before.txt"
systemctl list-unit-files --no-legend 'assimilis-*' | awk '$2=="enabled"{print $1}' > "$BACKUP/enabled-before.txt"
cat > "$BACKUP/rollback.sh" <<EOF
#!/usr/bin/env bash
# Back to Assimilis V1 as it was before the switch (code, units, nginx). Data was never changed by the switch.
set -e
cd "$LIVE" && git checkout -q --detach "$prev" && git switch -q -C deploy
rm -f /etc/nginx/sites-enabled/assimilis-v2 /etc/nginx/sites-available/assimilis-v2
cp -a "$BACKUP/nginx/sites-available/." /etc/nginx/sites-available/
cp -a "$BACKUP/nginx/sites-enabled/." /etc/nginx/sites-enabled/
cp -a "$BACKUP/units/." "$UNITS_DIR/"
systemctl daemon-reload
while read -r u; do systemctl enable --now "\$u" || true; done < "$BACKUP/enabled-before.txt"
systemctl restart assimilis-accounts assimilis-webui || true
nginx -t && systemctl reload nginx
echo "Rolled back to V1 ($prev)."
EOF
chmod 700 "$BACKUP/rollback.sh"
log "backups in $BACKUP (rollback: $BACKUP/rollback.sh)"

rollback() { log "V2 IS NOT HEALTHY: rolling back to V1"; bash "$BACKUP/rollback.sh" || die "ROLLBACK FAILED; see $BACKUP"; die "rolled back to V1 ($prev); V2 was not healthy"; }

# 2. The code.
git checkout -q --detach "$next" && git switch -q -C deploy || die "checkout failed"
log "code is V2 ($next)"

# 3. Services: retire V1-only ones, repoint webui/ -> server/, retire any whose program is gone.
for unit in $(cat "$BACKUP/units-before.txt"); do
  case "$unit" in assimilis-webui.service|assimilis-accounts.service) continue;; esac
  if [[ "$unit" =~ $RETIRE ]]; then
    systemctl disable --now "$unit" >/dev/null 2>&1 || true; log "retired $unit"; continue
  fi
  frag=$(systemctl show -p FragmentPath --value "$unit" 2>/dev/null || true)
  [ -n "$frag" ] && [ -f "$frag" ] || continue
  if grep -q '/opt/assimilis/webui/' "$frag"; then sed -i 's#/opt/assimilis/webui/#/opt/assimilis/server/#g' "$frag"; log "repointed $unit to server/"; fi
  prog=$(grep -m1 '^ExecStart=' "$frag" | grep -o '/opt/assimilis/[^ "]*' | head -1 || true)
  if [ -n "$prog" ] && [ ! -e "$prog" ]; then systemctl disable --now "$unit" >/dev/null 2>&1 || true; log "retired $unit (its program is not in V2: $prog)"; fi
done
# Drop-ins of the old engine (they set webui paths); V2's unit carries its own settings.
rm -rf "$UNITS_DIR/assimilis-webui.service.d"

# 4. The V2 engine and nginx site.
install -m 644 "$LIVE/deploy/vps/assimilis-webui.service" "$UNITS_DIR/assimilis-webui.service"
install -m 644 -D "$LIVE/deploy/vps/assimilis-v2-proxy.conf" /etc/nginx/snippets/assimilis-v2-proxy.conf
install -m 644 "$LIVE/deploy/vps/nginx-site.conf" /etc/nginx/sites-available/assimilis-v2
for f in /etc/nginx/sites-enabled/*; do
  if grep -q 'elevedenbot.tech' "$f" 2>/dev/null; then rm -f "$f"; log "disabled the V1 nginx site $(basename "$f")"; fi
done
ln -sf /etc/nginx/sites-available/assimilis-v2 /etc/nginx/sites-enabled/assimilis-v2
nginx -t || rollback
systemctl daemon-reload

# Hermes: bundled skills and plugins (hud_display + hermes-bot-kit), with the installed Hermes.
HERMES_BIN=/root/.local/bin/hermes
if [ -x "$HERMES_BIN" ]; then
  mkdir -p /root/.hermes/plugins
  for pdir in "$LIVE/server/hermes-plugins"/*; do
    [ -d "$pdir" ] || continue
    pname=$(basename "$pdir")
    rm -rf "/root/.hermes/plugins/$pname"
    cp -R "$pdir" "/root/.hermes/plugins/$pname"
  done
  for plug in hud_display assimilis_canvas texting-style email-drafts remote-cua slack-check slack-connect; do
    HERMES_HOME=/root/.hermes "$HERMES_BIN" plugins enable "$plug" >/dev/null 2>&1 || log "note: could not enable $plug"
  done
  for kv in "ASSIMILIS_HUD_URL=http://127.0.0.1:8790/api/public/hud/summon" "ASSIMILIS_HUD_TOKEN_FILE=/root/.local/state/assimilis-webui/hud_token"; do
    grep -q "^${kv%%=*}=" /root/.hermes/.env 2>/dev/null || echo "$kv" >> /root/.hermes/.env
  done
fi

# 5. Restart and check.
systemctl restart assimilis-accounts || rollback
systemctl enable assimilis-webui >/dev/null 2>&1 || true
systemctl restart assimilis-webui || rollback
systemctl reload nginx || rollback
healthy() {
  local code
  for _ in $(seq 1 40); do
    code=$(curl -s -o /dev/null -m 3 -w '%{http_code}' http://127.0.0.1:8793/__health) || code=000
    [ "$code" = 200 ] && break; sleep 1
  done
  [ "$code" = 200 ] || return 1
  for _ in $(seq 1 60); do
    code=$(curl -s -o /dev/null -m 3 -w '%{http_code}' http://127.0.0.1:8790/health) || code=000
    [ "$code" = 200 ] && break; sleep 1
  done
  [ "$code" = 200 ] || return 1
  [ "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/assimilis-login")" = 200 ] || return 1
  [ "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/hes")" = 200 ] || return 1
  [ "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/wahgwan")" = 200 ] || return 1
  # Signed out, the Core must send you to sign in (the owner gate is on).
  [ "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' "$ORIGIN/")" = 302 ] || return 1
  [ "$(curl -sk -o /dev/null -m 10 -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
        -d '{"username":"deploy-health-check","password":"not-a-real-password"}' "$ORIGIN/assimilis-api/v1/login")" = 401 ] || return 1
}
healthy || rollback
log "ASSIMILIS V2 IS LIVE ($next). V1 retired; backups and rollback in $BACKUP."
log "Still running from V1's list (kept): $(systemctl list-units --type=service --state=running --no-legend 'assimilis-*' | awk '{print $1}' | tr '\n' ' ')"
