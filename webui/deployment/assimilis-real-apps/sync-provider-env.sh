#!/usr/bin/env bash
# Ensure Assimilis's server-local OpenAI-compatible provider key exists and inject it into
# all 6 AI real-app env files under /etc/assimilis-apps/ (openseo, open-notebook, omniroute,
# nod, parallax, open-generative-ai), plus AppFlowy's state folder if present.
#
# Usage:
#   sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/sync-provider-env.sh
#   ASSIMILIS_APPS_ETC_DIR=/tmp/test-etc ASSIMILIS_PROVIDER_KEY_FILE=/tmp/key.json bash sync-provider-env.sh --create-missing
set -euo pipefail

KEY_FILE="${ASSIMILIS_PROVIDER_KEY_FILE:-/root/.local/state/assimilis-webui/assimilis-provider-key.json}"
ETC_DIR="${ASSIMILIS_APPS_ETC_DIR:-/etc/assimilis-apps}"
PROV_URL="${ASSIMILIS_PROVIDER_BASE_URL:-http://127.0.0.1:8790/api/public/assimilis/v1}"
CREATE_MISSING=0
RESTART_RUNNING=1

for arg in "$@"; do
  case "$arg" in
    --create-missing) CREATE_MISSING=1 ;;
    --no-restart) RESTART_RUNNING=0 ;;
  esac
done

mkdir -p "$(dirname "$KEY_FILE")"

# Generate or validate the exact asim_<48-hex> key format used by webui/api/assimilis_provider.py
PROV_KEY=$(python3 - "$KEY_FILE" <<'PY'
import json, os, re, secrets, sys, time
from pathlib import Path

p = Path(sys.argv[1])
try:
    val = str(json.loads(p.read_text(encoding="utf-8")).get("key") or "").strip()
    if re.fullmatch(r"asim_[0-9a-f]{48}", val):
        print(val)
        raise SystemExit(0)
except (OSError, ValueError, AttributeError):
    pass

val = "asim_" + secrets.token_hex(24)
p.parent.mkdir(parents=True, exist_ok=True)
tmp = p.with_suffix(".tmp")
fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, "w", encoding="utf-8") as f:
    json.dump({"key": val, "made": int(time.time())}, f)
tmp.replace(p)
print(val)
PY
)

AI_APPS=(
  "openseo:openseo.env:assimilis-openseo"
  "open-notebook:open-notebook.env:assimilis-open-notebook"
  "omniroute:omniroute.env:assimilis-omniroute"
  "nod:nod.env:assimilis-nod"
  "parallax:parallax.env:assimilis-parallax"
  "open-generative-ai:open-generative-ai.env:assimilis-open-generative-ai"
)

updated=0
for entry in "${AI_APPS[@]}"; do
  IFS=":" read -r slug env_file svc <<< "$entry"
  target="${ETC_DIR}/${env_file}"
  if [ ! -f "$target" ] && [ "$CREATE_MISSING" -eq 0 ]; then
    continue
  fi
  mkdir -p "$ETC_DIR"
  changed=$(python3 - "$target" "$PROV_URL" "$PROV_KEY" <<'PY'
import os, sys
from pathlib import Path

target = Path(sys.argv[1])
prov_url = sys.argv[2]
prov_key = sys.argv[3]
desired = {
    "OPENAI_BASE_URL": prov_url,
    "OPENAI_API_BASE": prov_url,
    "OPENAI_API_KEY": prov_key,
    "ASSIMILIS_PROVIDER_URL": prov_url,
    "ASSIMILIS_PROVIDER_KEY": prov_key,
}
existing = target.read_text(encoding="utf-8", errors="ignore") if target.is_file() else ""
seen = set()
out = []
for raw in existing.splitlines():
    s = raw.strip()
    if not s or s.startswith("#") or "=" not in raw:
        out.append(raw)
        continue
    k, v = raw.split("=", 1)
    k = k.strip()
    if k in desired:
        out.append(f"{k}={desired[k]}")
        seen.add(k)
    else:
        out.append(f"{k}={v}")
for k, v in desired.items():
    if k not in seen:
        out.append(f"{k}={v}")
final = "\n".join(out).rstrip("\n") + "\n"
if final == existing:
    print("0")
    raise SystemExit(0)
tmp = target.with_suffix(".env.tmp")
fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o640)
with os.fdopen(fd, "w", encoding="utf-8") as f:
    f.write(final)
if target.is_file():
    st = target.stat()
    try:
        os.chown(tmp, st.st_uid, st.st_gid)
        os.chmod(tmp, st.st_mode)
    except PermissionError:
        pass
tmp.replace(target)
print("1")
PY
)
  if [ "$changed" = "1" ]; then
    echo "Wired Assimilis provider -> $target"
    updated=$((updated + 1))
    if [ "$RESTART_RUNNING" -eq 1 ] && command -v systemctl >/dev/null 2>&1; then
      if systemctl is-active --quiet "${svc}.service" 2>/dev/null; then
        systemctl restart "${svc}.service" || true
      fi
    fi
  fi
done

# Keep AppFlowy's copy of the provider key in sync if installed.
if [ -d /var/lib/assimilis-appflowy ] && id -u assimilis-appflowy >/dev/null 2>&1; then
  install -m 0600 -o assimilis-appflowy -g assimilis-appflowy "$KEY_FILE" /var/lib/assimilis-appflowy/assimilis-provider-key.json
fi

echo "Assimilis shared provider sync complete (${updated} env file(s) updated, provider=${PROV_URL})."
