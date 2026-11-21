#!/usr/bin/env bash
# Installs the real ERPNext and Frappe HRMS (GPL-3.0) natively with Frappe's own bench, no Docker (owner, 2026-11-21:
# "use the actual GUI"). Their own programs: no Frappe code is copied into Assimilis. Run as root on the VPS
# (Ubuntu 24.04). One Frappe site (erp.localhost) holds both: ERPNext at /app, HRMS at /hrms, on
# https://elevedenbot.tech:8444 (nginx-frappe-8444.conf). Frappe cannot live under a path, so it has its own port.
# Needs about 2-3 GB of RAM while running. NOT tested in the build session; follow its output.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
HOST=${ASSIMILIS_HOST:-elevedenbot.tech}
BENCH=/opt/assimilis-apps/frappe-bench
SITE=erp.localhost
BRANCH=version-15
SECRETS=/var/lib/assimilis-frappe

apt-get install -y git python3-dev python3-venv python3-pip pipx redis-server mariadb-server mariadb-client \
    libmariadb-dev pkg-config nodejs npm xvfb libfontconfig1 cron curl
npm install -g yarn
id frappe >/dev/null 2>&1 || useradd --create-home --shell /bin/bash frappe
install -d -m 0700 "$SECRETS"
pw() { [ -s "$SECRETS/$1" ] || (umask 077; python3 -c 'import secrets; print(secrets.token_urlsafe(18))' > "$SECRETS/$1"); cat "$SECRETS/$1"; }
DB_ROOT=$(pw mariadb-root)
ADMIN=$(pw admin-password)

# Frappe's MariaDB settings (its documented my.cnf), then a root password for bench's site creation.
cat > /etc/mysql/mariadb.conf.d/99-frappe.cnf <<CNF
[mysqld]
character-set-client-handshake = FALSE
character-set-server = utf8mb4
collation-server = utf8mb4_unicode_ci
bind-address = 127.0.0.1
[mysql]
default-character-set = utf8mb4
CNF
systemctl restart mariadb
mariadb -u root -e "ALTER USER 'root'@'localhost' IDENTIFIED VIA mysql_native_password USING PASSWORD('${DB_ROOT}'); FLUSH PRIVILEGES;" 2>/dev/null \
  || mariadb -u root -p"${DB_ROOT}" -e "SELECT 1" >/dev/null

as_frappe() { runuser -u frappe -- bash -lc "$*"; }
as_frappe "pipx install frappe-bench && pipx ensurepath"
install -d -o frappe -g frappe "$(dirname "$BENCH")"
[ -d "$BENCH" ] || as_frappe "~/.local/bin/bench init --frappe-branch $BRANCH --skip-redis-config-generation $BENCH"
as_frappe "cd $BENCH && ( [ -d apps/erpnext ] || ~/.local/bin/bench get-app --branch $BRANCH erpnext )"
as_frappe "cd $BENCH && ( [ -d apps/hrms ] || ~/.local/bin/bench get-app --branch $BRANCH hrms )"
as_frappe "cd $BENCH && ~/.local/bin/bench set-config -g redis_cache redis://127.0.0.1:6379/1 \
  && ~/.local/bin/bench set-config -g redis_queue redis://127.0.0.1:6379/2 \
  && ~/.local/bin/bench set-config -g redis_socketio redis://127.0.0.1:6379/3 \
  && ~/.local/bin/bench set-config -g socketio_port 9000 && ~/.local/bin/bench set-config -g webserver_port 8000"
if [ ! -d "$BENCH/sites/$SITE" ]; then
  as_frappe "cd $BENCH && ~/.local/bin/bench new-site $SITE --db-root-password '$DB_ROOT' --admin-password '$ADMIN' \
    --install-app erpnext --install-app hrms"
fi
as_frappe "cd $BENCH && ~/.local/bin/bench use $SITE && ~/.local/bin/bench --site $SITE set-config host_name https://${HOST}:8444 \
  && ~/.local/bin/bench --site $SITE enable-scheduler && ~/.local/bin/bench build --production"

install -m 0644 "$HERE"/assimilis-frappe-*.service "$HERE/assimilis-frappe.target" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-frappe.target
echo "Installed ERPNext + Frappe HRMS (site $SITE). Sign in as Administrator with the password in $SECRETS/admin-password."
echo "Then add nginx-frappe-8444.conf (see README.md); the ERP tab opens /app, the HRMS tab /hrms."
