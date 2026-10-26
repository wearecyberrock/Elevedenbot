#!/usr/bin/env bash
# Install or update the Wha Gwan link service. Idempotent; run as root after deploying.
#   organelle/channels/wahgwan/link/install.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
prefix=/opt/assimilis-wahgwan-link

id -u assimilis-link >/dev/null 2>&1 || useradd --system --home-dir /var/lib/assimilis-wahgwan-link --shell /usr/sbin/nologin assimilis-link

# Dependencies from the pinned lockfile; no install scripts, no browser download (system Chrome is used).
install -d -m 755 "$prefix"
if ! cmp -s "$here/package-lock.json" "$prefix/package-lock.json"; then
  cp "$here/package.json" "$here/package-lock.json" "$prefix/"
  (cd "$prefix" && PUPPETEER_SKIP_DOWNLOAD=1 npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
fi
chown -R root:root "$prefix"

install -m 644 "$here/deploy/assimilis-wahgwan-link.service" /etc/systemd/system/assimilis-wahgwan-link.service
install -d -m 755 /etc/systemd/system/assimilis-accounts.service.d
{ cat "$here/deploy/accounts-link.conf"; echo "Environment=ASSIMILIS_WAHGWAN_LINK_UID=$(id -u assimilis-link)"; } > /etc/systemd/system/assimilis-accounts.service.d/wahgwan-link.conf
chmod 644 /etc/systemd/system/assimilis-accounts.service.d/wahgwan-link.conf
systemctl daemon-reload
systemctl restart assimilis-accounts
systemctl enable --now assimilis-wahgwan-link
systemctl restart assimilis-wahgwan-link
echo "link service installed: systemctl status assimilis-wahgwan-link"
