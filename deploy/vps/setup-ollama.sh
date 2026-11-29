#!/usr/bin/env bash
# Ollama on a Linux machine, set up for Assimilis: an option, never run by a deployment (owner, 2026-11-29: "I won't
# use Ollama on the VPS, I just want it to be an option so when I put it on the desktop I can use it").
# Run it by hand, as root, only where you want local models: bash deploy/vps/setup-ollama.sh
# (On a Mac or Windows PC, install Ollama from ollama.com instead; Assimilis connects it the same way.)
# Safe to run again: it only does what is missing.
#
#   * Installs Ollama with its official installer when it is not there, or when it is older than Codex needs (0.13.4).
#   * Keeps it private and light: it listens on 127.0.0.1 only (never the internet), loads one model at a time, runs
#     one request at a time and unloads a model after 5 idle minutes, so the rest of Assimilis keeps its memory.
#   * Pulls models that fit this server's memory (override: ASSIMILIS_OLLAMA_MODELS="llama3.2:3b qwen2.5-coder:7b").
#   * Assimilis connects to it by itself (server/api/ollama_local.py): every agent can then use these models.
# Opt out: ASSIMILIS_OLLAMA=0 (or create /etc/assimilis/no-ollama).
set -uo pipefail
log() { printf '%s ollama: %s\n' "$(date -u +%FT%TZ)" "$*"; }
[ "${ASSIMILIS_OLLAMA:-1}" != "0" ] && [ ! -e /etc/assimilis/no-ollama ] || { log "skipped (turned off)"; exit 0; }
[ "$(id -u)" = 0 ] || { log "run as root"; exit 1; }
NEED=0.13.4
UNITS=${ASSIMILIS_SYSTEMD_DIR:-/etc/systemd/system}

version() { ollama --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1; }
older() { [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$1" ] && [ "$1" != "$2" ]; }

# 1. Install or update.
have=$(version || true)
if [ -z "$have" ] || older "$have" "$NEED"; then
  log "installing Ollama (had: ${have:-none})"
  installer=$(mktemp)
  if curl -fsSL --retry 3 -o "$installer" https://ollama.com/install.sh; then
    sh "$installer" || { log "the Ollama installer failed"; rm -f "$installer"; exit 1; }
  else
    log "could not download the Ollama installer"; rm -f "$installer"; exit 1
  fi
  rm -f "$installer"
  have=$(version || true)
  log "installed Ollama ${have:-?}"
fi

# 2. Private and light (a systemd drop-in, so the installer's own unit stays as it is).
if [ -d "$UNITS" ]; then
  mkdir -p "$UNITS/ollama.service.d"
  cat > "$UNITS/ollama.service.d/assimilis.conf" <<'EOF'
[Service]
Environment=OLLAMA_HOST=127.0.0.1:11434
Environment=OLLAMA_MAX_LOADED_MODELS=1
Environment=OLLAMA_NUM_PARALLEL=1
Environment=OLLAMA_KEEP_ALIVE=5m
EOF
  systemctl daemon-reload
  systemctl enable --now ollama >/dev/null 2>&1 || true
  systemctl restart ollama
fi
for _ in $(seq 1 30); do curl -s -m 2 http://127.0.0.1:11434/api/version >/dev/null && break; sleep 1; done
curl -s -m 2 http://127.0.0.1:11434/api/version >/dev/null || { log "Ollama did not start"; exit 1; }

# 3. Models that fit this server.
mem_gb=$(awk '/MemTotal/ {printf "%d", $2/1024/1024}' /proc/meminfo)
free_gb=$(df -P /usr/share/ollama 2>/dev/null /var/lib 2>/dev/null | awk 'NR==2 {printf "%d", $4/1024/1024}')
if [ -n "${ASSIMILIS_OLLAMA_MODELS:-}" ]; then
  models=$ASSIMILIS_OLLAMA_MODELS
elif [ "${mem_gb:-0}" -ge 16 ]; then models="llama3.2:3b qwen2.5-coder:7b"
elif [ "${mem_gb:-0}" -ge 8 ]; then models="llama3.2:3b qwen2.5-coder:1.5b"
elif [ "${mem_gb:-0}" -ge 4 ]; then models="llama3.2:1b qwen2.5-coder:1.5b"
else models="qwen2.5:0.5b"
fi
log "server has ${mem_gb:-?} GB memory and ${free_gb:-?} GB free disk; models: $models"
if [ "${free_gb:-0}" -lt 6 ] && [ -z "${ASSIMILIS_OLLAMA_MODELS:-}" ]; then
  log "less than 6 GB free disk: pulling only the first model"; models=${models%% *}
fi
for m in $models; do
  if ollama list 2>/dev/null | awk 'NR>1 {print $1}' | grep -qx "$m"; then
    log "$m is already here"
  else
    log "pulling $m (this can take a few minutes)"
    timeout 1800 ollama pull "$m" >/dev/null 2>&1 && log "$m ready" || log "could not pull $m (try: ollama pull $m)"
  fi
done
log "done: $(ollama list 2>/dev/null | awk 'NR>1 {print $1}' | tr '\n' ' ')"
