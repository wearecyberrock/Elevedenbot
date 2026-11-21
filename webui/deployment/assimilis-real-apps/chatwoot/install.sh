#!/usr/bin/env bash
# Installs the real Chatwoot (MIT, without its enterprise folder) natively with Chatwoot's own Linux installer, no Docker
# (owner, 2026-11-21: "use the actual GUI"). Run as root on the VPS (Ubuntu 24.04). Chatwoot then answers on
# 127.0.0.1:3000; nginx-chatwoot-8445.conf puts it at https://elevedenbot.tech:8445 behind the owner gate.
# Needs about 1.5 GB of RAM while running. NOT tested in the build session; follow its output.
#
# Its installer asks two questions. Answer:
#   "Would you like to configure a domain and SSL for Chatwoot?"  -> no   (Assimilis's nginx is in front)
#   "Install PostgreSQL and Redis?"                               -> yes  (unless you want to point it at your own)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
HOST=${ASSIMILIS_HOST:-elevedenbot.tech}

curl -fsSL -o /usr/local/bin/cwctl https://get.chatwoot.app/linux/install.sh
chmod +x /usr/local/bin/cwctl
cwctl --install

# Its address as the browser sees it, and no sign-ups from strangers.
ENV=/home/chatwoot/chatwoot/.env
sed -i "s#^FRONTEND_URL=.*#FRONTEND_URL=https://${HOST}:8445#" "$ENV"
grep -q '^ENABLE_ACCOUNT_SIGNUP=' "$ENV" && sed -i 's#^ENABLE_ACCOUNT_SIGNUP=.*#ENABLE_ACCOUNT_SIGNUP=false#' "$ENV" \
  || echo 'ENABLE_ACCOUNT_SIGNUP=false' >> "$ENV"
cwctl --restart

echo "Installed Chatwoot. Add nginx-chatwoot-8445.conf (see README.md), open the Chatwoot tab and create the first"
echo "(owner) account there. Upgrades later: cwctl --upgrade."
