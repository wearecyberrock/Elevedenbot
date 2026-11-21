#!/usr/bin/env bash
# Installs Open Higgsfield's own app as an on-demand, owner-gated page at /higgsfield/.
#   sudo ./install.sh
# It builds a copy of components/open-higgsfield (the repo's copy is never changed), so it needs node 20 or newer and
# network access to the npm registry for the app's own dependencies (next, react, zustand: free, about 400 MB).
# This script has NOT been run. Its steps were done by hand on a Mac on 2026-11-17 (copy, basePath, npm install,
# next build, next start, the key as a cookie) and the app worked; the units and the nginx rules were not run.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_OPEN_HIGGSFIELD_SRC:-$HERE/../../../components/open-higgsfield}
DEST=${ASSIMILIS_OPEN_HIGGSFIELD_HOME:-/opt/assimilis-open-higgsfield}
WORLD_STATE=${ASSIMILIS_WORLD_STATE:-/root/.local/state/assimilis-webui}
KEYFILE=$WORLD_STATE/open-higgsfield-platform-key.json
SNIPPET=/etc/nginx/snippets/assimilis-open-higgsfield-key.conf

[ -f "$SRC/package.json" ] || { echo "no Open Higgsfield source at $SRC" >&2; exit 1; }
[ -d "$WORLD_STATE" ]      || { echo "the World's state folder is not at $WORLD_STATE (set ASSIMILIS_WORLD_STATE)" >&2; exit 1; }

echo "copying the source to $DEST"
mkdir -p "$DEST"
rsync -a --delete --exclude node_modules --exclude .next "$SRC/" "$DEST/"
# The one change to the copy: serve everything under /higgsfield (the original has an empty config).
cat > "$DEST/next.config.ts" <<'CONFIG'
import type { NextConfig } from "next";

// Written by webui/deployment/assimilis-open-higgsfield/install.sh: Assimilis serves this app at /higgsfield/.
const nextConfig: NextConfig = { basePath: "/higgsfield" };

export default nextConfig;
CONFIG
/usr/bin/python3 "$HERE/patch-shared-models.py" "$DEST"

echo "installing the app's own dependencies and building it (a few minutes)"
cd "$DEST"
# corepack no longer comes with newer Node. Without it, npm installs the same packages from package.json (this is
# what the Mac check on 2026-11-17 used: next 16.4.6, react 19.3.1).
if command -v corepack >/dev/null 2>&1; then
  corepack pnpm install --frozen-lockfile
else
  npm install --no-audit --no-fund
fi
# The build reads no key. HF_API_BASE_URL is only read when a run is sent, from the service's environment.
NEXT_TELEMETRY_DISABLED=1 node node_modules/next/dist/bin/next build
chmod -R a+rX "$DEST"

# The platform key is the World's own (api/open_higgsfield/platform.py makes the same file the same way).
if [ ! -s "$KEYFILE" ]; then
  /usr/bin/python3 - "$KEYFILE" <<'PY'
import json, os, secrets, sys, time
fd = os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, "w") as f:
    json.dump({"id": secrets.token_hex(6), "secret": secrets.token_hex(24), "made": int(time.time())}, f)
PY
  chown --reference="$WORLD_STATE" "$KEYFILE"
fi
install -d -m 0755 /etc/nginx/snippets
/usr/bin/python3 - "$KEYFILE" "$SNIPPET" <<'PY'
import json, os, sys
from urllib.parse import quote
d = json.load(open(sys.argv[1]))
cookie = quote(json.dumps({"apiKey": d["id"] + ":" + d["secret"]}, separators=(",", ":")), safe="")
fd = os.open(sys.argv[2], os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, "w") as f:
    f.write("# Written by assimilis-open-higgsfield/install.sh. The app's one cookie: this server's platform key.\n")
    f.write('proxy_set_header Cookie "api_key=%s";\n' % cookie)
PY

for unit in assimilis-open-higgsfield.service assimilis-open-higgsfield-proxy.service assimilis-open-higgsfield.socket; do
  install -m 0644 "$HERE/$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload
# Enable the SOCKET only: the app starts on the first request and stops when idle.
systemctl enable --now assimilis-open-higgsfield.socket
systemctl disable assimilis-open-higgsfield.service 2>/dev/null || true

echo
echo "installed. Add nginx-open-higgsfield.conf to the elevedenbot.tech server block above"
echo "  location /assimilis/  — then: nginx -t && systemctl reload nginx"
echo "Check it with:  curl -s -o /dev/null -w '%{http_code}\\n' http://127.0.0.1:7466/higgsfield"
echo "(the first request takes a few seconds while the app starts)"
