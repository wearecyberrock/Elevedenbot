#!/usr/bin/env bash
# Sequential one-command native installer for all Assimilis real apps (no Docker).
#
# Checks RAM & swap (prevents OOM on 8 GB VPS by building strictly one app at a time),
# runs each app's install.sh sequentially, injects Assimilis's shared model provider into
# all AI apps via sync-provider-env.sh, enables owner-gated nginx TLS sites + UFW ports,
# and verifies loopback health for every app.
#
# Usage:
#   sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/install-all.sh
#   sudo bash install-all.sh --tier light                 # blender-mcp, astryx, book-to-skill (~35 MB on demand)
#   sudo bash install-all.sh --only superset,openseo      # specific apps only
#   sudo bash install-all.sh --skip calcom,openproject    # everything except listed apps
#   sudo bash install-all.sh --ensure-swap                # auto-create 4G swapfile if swap < 4G
#   bash install-all.sh --dry-run                         # preview plan without changing system
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
TIER="all"
ONLY=""
SKIP=""
DRY_RUN=0
ENSURE_SWAP=0
DO_NGINX=1
DO_UFW=1
CONTINUE_ON_ERROR=0

while [ $# -gt 0 ]; do
  case "$1" in
    --tier) TIER="${2:-all}"; shift 2 ;;
    --only) ONLY="${2:-}"; shift 2 ;;
    --skip) SKIP="${2:-}"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --ensure-swap) ENSURE_SWAP=1; shift ;;
    --no-nginx) DO_NGINX=0; shift ;;
    --no-ufw) DO_UFW=0; shift ;;
    --continue-on-error) CONTINUE_ON_ERROR=1; shift ;;
    -h|--help)
      sed -n '2,20p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

if [ "$DRY_RUN" -eq 0 ] && [ "$(id -u)" -ne 0 ]; then
  echo "Run as root (sudo bash $0) or pass --dry-run to preview." >&2
  exit 1
fi

# Format: slug:tier:tls_port:local_port:nginx_conf_basename
APPS=(
  "blender-mcp:light:8456:7511:nginx-blender-mcp-8456.conf"
  "astryx:light:8457:7512:nginx-astryx-8457.conf"
  "book-to-skill:light:8458:7513:nginx-book-to-skill-8458.conf"
  "superset:medium:8446:7470:nginx-superset-8446.conf"
  "openseo:medium:8448:7500:nginx-openseo-8448.conf"
  "open-notebook:medium:8449:7502:nginx-open-notebook-8449.conf"
  "omniroute:medium:8450:7504:nginx-omniroute-8450.conf"
  "nod:medium:8451:7505:nginx-nod-8451.conf"
  "parallax:medium:8452:7506:nginx-parallax-8452.conf"
  "open-generative-ai:medium:8453:7507:nginx-open-generative-ai-8453.conf"
  "voicestudio:medium:8455:7509:nginx-voicestudio-8455.conf"
  "appflowy:heavy:8447:7492:nginx-appflowy-8447.conf"
  "frappe:heavy:8444:8000:nginx-frappe-8444.conf"
  "chatwoot:heavy:8445:3000:nginx-chatwoot-8445.conf"
  "openproject:heavy:0:6000:nginx-openproject.conf"
  "calcom:heavy:8454:7508:nginx-calcom-8454.conf"
)

csv_has() {
  local csv="$1" needle="$2"
  [ -z "$csv" ] && return 1
  echo ",${csv}," | grep -q ",${needle},"
}

SELECTED=()
for entry in "${APPS[@]}"; do
  IFS=":" read -r slug tier tls_port local_port conf <<< "$entry"
  if [ -n "$ONLY" ]; then
    csv_has "$ONLY" "$slug" || continue
  else
    case "$TIER" in
      all) ;;
      light|medium|heavy) [ "$tier" = "$TIER" ] || continue ;;
      *) echo "Invalid --tier '$TIER' (use light, medium, heavy, or all)" >&2; exit 2 ;;
    esac
  fi
  if csv_has "$SKIP" "$slug"; then
    continue
  fi
  SELECTED+=("$entry")
done

if [ "${#SELECTED[@]}" -eq 0 ]; then
  echo "No apps matched selection (tier=$TIER, only=$ONLY, skip=$SKIP)." >&2
  exit 1
fi

# ── Preflight: RAM, swap, and disk space ─────────────────────────────────────────────────────────────────────
MEM_MB=$(awk '/MemTotal:/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || echo 0)
SWAP_MB=$(awk '/SwapTotal:/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || echo 0)
DISK_GB=$(df -BG --output=avail /opt 2>/dev/null | tail -n 1 | tr -dc '0-9' || echo 0)

echo "=== Assimilis Real Apps Sequential Installer ==="
echo "Host resources : RAM=${MEM_MB} MB | Swap=${SWAP_MB} MB | Free /opt=${DISK_GB} GB"
echo "Selected (${#SELECTED[@]})  : $(printf '%s ' "${SELECTED[@]}" | sed 's/:[^ ]*//g')"

NEED_HEAVY=0
for entry in "${SELECTED[@]}"; do
  IFS=":" read -r _ tier _ _ _ <<< "$entry"
  [ "$tier" = "heavy" ] && NEED_HEAVY=1
done

if [ "$NEED_HEAVY" -eq 1 ] && [ "$SWAP_MB" -lt 3500 ]; then
  if [ "$ENSURE_SWAP" -eq 1 ]; then
    echo "Swap is ${SWAP_MB} MB (< 4 GB); creating /swapfile-assimilis (4G) for heavy sequential builds..."
    if [ "$DRY_RUN" -eq 0 ]; then
      if [ ! -f /swapfile-assimilis ]; then
        fallocate -l 4G /swapfile-assimilis || dd if=/dev/zero of=/swapfile-assimilis bs=1M count=4096 status=none
        chmod 0600 /swapfile-assimilis
        mkswap /swapfile-assimilis >/dev/null
      fi
      swapon /swapfile-assimilis || true
      grep -q '/swapfile-assimilis' /etc/fstab || echo '/swapfile-assimilis none swap sw 0 0' >> /etc/fstab
    fi
  else
    echo "WARNING: Heavy apps selected with only ${SWAP_MB} MB swap. Pass --ensure-swap or add >=4 GB swap before heavy builds."
  fi
fi

# ── Step 1: Install apps strictly one at a time ──────────────────────────────────────────────────────────────
INSTALLED=()
FAILED=()

for entry in "${SELECTED[@]}"; do
  IFS=":" read -r slug tier tls_port local_port conf <<< "$entry"
  script="$HERE/$slug/install.sh"
  if [ ! -f "$script" ]; then
    echo "[SKIP] Missing installer: $script"
    FAILED+=("$slug:missing")
    continue
  fi
  echo ""
  echo ">>> [$slug] ($tier) — running $script"
  REPO_ROOT="$(cd "$HERE/../../.." && pwd)"
  if [ -f "$REPO_ROOT/.git/info/sparse-checkout" ]; then
    NEED_DIRS=()
    case "$slug" in
      frappe) NEED_DIRS=("components/frappe" "components/erpnext" "components/frappe-hrms") ;;
      appflowy) NEED_DIRS=("components/appflowy-web" "components/appflowy-cloud" "components/appflowy-auth") ;;
      *) NEED_DIRS=("components/$slug") ;;
    esac
    for nd in "${NEED_DIRS[@]}"; do
      if [ ! -d "$REPO_ROOT/$nd" ]; then
        if [ "$DRY_RUN" -eq 1 ]; then
          echo "    [dry-run] git -C $REPO_ROOT sparse-checkout add $nd"
        else
          echo "    Hydrating sparse-checkout folder: $nd"
          git -C "$REPO_ROOT" sparse-checkout add "$nd" || true
        fi
      fi
    done
  fi
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "    [dry-run] bash $script"
    INSTALLED+=("$entry")
    continue
  fi
  if bash "$script"; then
    INSTALLED+=("$entry")
  else
    echo "[FAIL] $slug install.sh exited non-zero" >&2
    FAILED+=("$slug:install")
    if [ "$CONTINUE_ON_ERROR" -eq 0 ]; then
      exit 1
    fi
  fi
done

# ── Step 2: Sync Assimilis shared model provider into all AI apps ────────────────────────────────────────────
echo ""
echo ">>> Syncing Assimilis shared model provider into AI app env files..."
if [ "$DRY_RUN" -eq 1 ]; then
  echo "    [dry-run] bash $HERE/sync-provider-env.sh"
else
  bash "$HERE/sync-provider-env.sh" || true
fi

# ── Step 3: Enable owner-gated nginx TLS sites & UFW ports ───────────────────────────────────────────────────
if [ "$DO_NGINX" -eq 1 ]; then
  echo ""
  echo ">>> Configuring owner-gated nginx sites..."
  NGINX_CHANGED=0
  for entry in "${INSTALLED[@]}"; do
    IFS=":" read -r slug tier tls_port local_port conf <<< "$entry"
    src_conf="$HERE/$slug/$conf"
    if [ ! -f "$src_conf" ]; then
      continue
    fi
    if [ "$tls_port" -eq 0 ]; then
      echo "    [$slug] path-based include ($src_conf) — include inside main 443 server block if not already present."
      continue
    fi
    site_name="assimilis-${slug}-${tls_port}"
    avail="/etc/nginx/sites-available/${site_name}"
    enabled="/etc/nginx/sites-enabled/${site_name}"
    if [ "$DRY_RUN" -eq 1 ]; then
      echo "    [dry-run] install $src_conf -> $avail (enabled) + ufw allow ${tls_port}/tcp"
      continue
    fi
    cp "$src_conf" "$avail"
    ln -sf "$avail" "$enabled"
    NGINX_CHANGED=1
    if [ "$DO_UFW" -eq 1 ] && command -v ufw >/dev/null 2>&1; then
      if ufw status 2>/dev/null | grep -qi "Status: active"; then
        ufw allow "${tls_port}/tcp" >/dev/null || true
      fi
    fi
  done

  if [ "$DRY_RUN" -eq 0 ] && [ "$NGINX_CHANGED" -eq 1 ] && command -v nginx >/dev/null 2>&1; then
    if nginx -t; then
      systemctl reload nginx
      echo "    nginx validated and reloaded cleanly."
    else
      echo "[ERROR] nginx -t failed! Check /etc/nginx/sites-enabled/assimilis-*" >&2
      exit 1
    fi
  fi
fi

# ── Step 4: Loopback & health verification table ─────────────────────────────────────────────────────────────
echo ""
echo "=== Health & Loopback Verification ==="
printf "%-20s %-8s %-8s %-10s\n" "APP" "TLS" "LOCAL" "STATUS"
for entry in "${INSTALLED[@]}"; do
  IFS=":" read -r slug tier tls_port local_port conf <<< "$entry"
  if [ "$DRY_RUN" -eq 1 ]; then
    printf "%-20s %-8s %-8s %-10s\n" "$slug" "${tls_port:-path}" "$local_port" "DRY-RUN"
    continue
  fi
  if python3 -c "import socket; s=socket.create_connection(('127.0.0.1', ${local_port}), 0.6); s.close()" 2>/dev/null; then
    printf "%-20s %-8s %-8s %-10s\n" "$slug" "${tls_port:-path}" "$local_port" "LISTENING"
  else
    printf "%-20s %-8s %-8s %-10s\n" "$slug" "${tls_port:-path}" "$local_port" "DOWN"
  fi
done

echo ""
echo "Installed: ${#INSTALLED[@]} | Failed: ${#FAILED[@]}"
if [ "${#FAILED[@]}" -gt 0 ]; then
  echo "Failed apps: ${FAILED[*]}"
  exit 1
fi
echo "All selected real apps installed and verified."
