#!/bin/sh
set -eu
P=/opt/assimilis/components/carmic
cp "$P/adapter.mjs" "$P/build/src/adapter.mjs"
# No downloaded package is run by root. Read-only source; output only writable.
systemd-run --wait --pipe --quiet -p User=nobody -p Group=nogroup -p PrivateNetwork=yes -p ProtectSystem=strict -p ReadWritePaths="$P/dist" -p WorkingDirectory="$P/build" -p RuntimeMaxSec=120 -p MemoryMax=1G -p CPUQuota=100% -p PrivateTmp=yes -p NoNewPrivileges=yes /usr/bin/env -i PATH=/usr/bin:/bin HOME=/tmp node node_modules/vite/bin/vite.js build --configLoader runner --emptyOutDir
python3 -c "from pathlib import Path;import shutil;p=Path('/opt/assimilis/components/carmic');d=Path('/opt/assimilis/webui/static/carmic');assert not d.is_symlink();shutil.rmtree(d);shutil.copytree(p/'dist',d);shutil.copyfile(p/'PROPRIETARY-NOTICE.txt',d/'PROPRIETARY-NOTICE.txt');shutil.copytree(p/'THIRD_PARTY_NOTICES',d/'THIRD_PARTY_NOTICES')"
systemd-run --wait --pipe --quiet -p User=nobody -p Group=nogroup -p PrivateNetwork=yes -p ProtectSystem=strict -p ReadWritePaths="$P/render-out" -p RuntimeMaxSec=100 -p MemoryMax=2G -p CPUQuota=150% -p TasksMax=256 -p PrivateTmp=yes -p NoNewPrivileges=yes /usr/bin/env -i PATH=/usr/bin:/bin HOME=/tmp node "$P/tests/render.cjs"
python3 "$P/tests/verify_render.py"
