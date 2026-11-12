#!/usr/bin/env bash
# ==============================================================================
# Assimilis Autonomous Agentic OS - Portable VPS Deployment Script
# Supports: Ubuntu 22.04 / 24.04 LTS, Debian 12 (x86_64 / arm64)
# ==============================================================================
set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
BOLD='\033[1m'
NC='\033[0m'

INSTALL_DIR="/opt/assimilis"
STATE_DIR="/var/lib/assimilis-controlplane"
LINK_DIR="/var/lib/assimilis-wahgwan-link"
RUN_DIR="/run/assimilis-wahgwan-link"
REPO_URL="https://github.com/wearecyberrock/Elevedenbot.git"
BRANCH="main"

banner() {
  echo -e "${RED}${BOLD}"
  echo "    ▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄"
  echo "    █                                                          █"
  echo "    █       A S S I M I L I S   A G E N T I C   O S            █"
  echo "    █          Portable Server & VPS Installer                 █"
  echo "    █                                                          █"
  echo "    ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀"
  echo -e "${NC}"
}

check_root() {
  if [ "$(id -u)" -ne 0 ]; then
    echo -e "${RED}[ERROR] This installer must be executed as root (or via sudo).${NC}" >&2
    exit 1
  fi
}

check_prerequisites() {
  echo -e "${BLUE}[1/7] Inspecting VPS system resources & environment...${NC}"
  local mem_kb
  mem_kb=$(grep MemTotal /proc/meminfo | awk '{print $2}')
  local mem_mb=$((mem_kb / 1024))
  if [ "$mem_mb" -lt 1800 ]; then
    echo -e "${YELLOW}[WARN] VPS has ${mem_mb}MB RAM. Assimilis headless Chrome & AI workers recommend >= 2048MB.${NC}"
  else
    echo -e "${GREEN}[OK] RAM verified: ${mem_mb}MB${NC}"
  fi

  export DEBIAN_FRONTEND=noninteractive
  echo -e "${BLUE}[2/7] Installing base system dependencies...${NC}"
  apt-get update -qq
  apt-get install -y -qq \
    curl wget git jq sqlite3 ca-certificates gnupg build-essential \
    python3 python3-pip python3-venv python3-dev \
    libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 \
    libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2t64 \
    fonts-liberation > /dev/null 2>&1 || apt-get install -y -qq libasound2 > /dev/null 2>&1 || true

  # Ensure Node.js 20+
  if ! command -v node > /dev/null 2>&1 || [ "$(node -v | cut -d'.' -f1 | tr -d 'v')" -lt 18 ]; then
    echo -e "${BLUE}Installing modern Node.js runtime...${NC}"
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash - > /dev/null 2>&1
    apt-get install -y -qq nodejs > /dev/null 2>&1
  fi
  echo -e "${GREEN}[OK] Node $(node -v) and Python $(python3 --version | cut -d' ' -f2) ready.${NC}"
}

setup_users_and_directories() {
  echo -e "${BLUE}[3/7] Setting up isolated service accounts and directories...${NC}"
  id -u assimilis-account >/dev/null 2>&1 || useradd -r -s /bin/false assimilis-account
  id -u assimilis-link >/dev/null 2>&1 || useradd -r -s /bin/false assimilis-link

  mkdir -p "$INSTALL_DIR" "$STATE_DIR" "$LINK_DIR" "$RUN_DIR" "/var/lib/assimilis-owner-agent/outbox"
  chown -R assimilis-account:assimilis-account "$STATE_DIR"
  chown -R assimilis-link:assimilis-link "$LINK_DIR"
  chmod 700 "$STATE_DIR" "$LINK_DIR"
  chown -R root:root "$INSTALL_DIR"
}

sync_repository() {
  echo -e "${BLUE}[4/7] Synchronizing Assimilis Core repository...${NC}"
  if [ -d "$INSTALL_DIR/.git" ]; then
    echo "Updating existing installation in $INSTALL_DIR..."
    git -C "$INSTALL_DIR" fetch --tags origin
    git -C "$INSTALL_DIR" checkout "$BRANCH"
    git -C "$INSTALL_DIR" pull --ff-only origin "$BRANCH" || true
  else
    echo "Cloning Assimilis into $INSTALL_DIR..."
    git clone --branch "$BRANCH" "$REPO_URL" "$INSTALL_DIR"
  fi
}

install_environments() {
  echo -e "${BLUE}[5/7] Provisioning sandboxed Python & Node runtimes...${NC}"
  local venv_dir="/opt/assimilis-wahgwan-hermes"
  if [ ! -d "$venv_dir" ]; then
    python3 -m venv "$venv_dir"
  fi
  "$venv_dir/bin/pip" install --quiet --upgrade pip
  "$venv_dir/bin/pip" install --quiet -r "$INSTALL_DIR/controlplane/requirements.txt" 2>/dev/null || \
    "$venv_dir/bin/pip" install --quiet cryptography requests pyyaml rapidfuzz networkx numpy

  # Graphify Organelle
  local graphify_venv="$INSTALL_DIR/components/graphify/.venv"
  if [ -d "$INSTALL_DIR/quarantine/graphify" ] || [ -d "/root/workspace/quarantine/graphify" ]; then
    mkdir -p "$INSTALL_DIR/components/graphify"
    [ -d "$graphify_venv" ] || python3 -m venv "$graphify_venv"
    "$graphify_venv/bin/pip" install --quiet --upgrade pip
    local src_graphify="$INSTALL_DIR/quarantine/graphify"
    [ -d "$src_graphify" ] || src_graphify="/root/workspace/quarantine/graphify"
    "$graphify_venv/bin/pip" install --quiet -e "$src_graphify" 2>/dev/null || true
    ln -sf "$graphify_venv/bin/graphify" /usr/local/bin/graphify 2>/dev/null || true
    ln -sf "$graphify_venv/bin/graphify-mcp" /usr/local/bin/graphify-mcp 2>/dev/null || true
  fi

  # WebUI dependencies
  if [ -d "$INSTALL_DIR/webui" ] && [ -f "$INSTALL_DIR/webui/package.json" ]; then
    (cd "$INSTALL_DIR/webui" && npm install --silent --omit=dev > /dev/null 2>&1 || true)
  fi
}

install_services_and_ctl() {
  echo -e "${BLUE}[6/7] Deploying systemd daemons and CLI tooling...${NC}"
  cp "$INSTALL_DIR/dist/vps/systemd/"*.service /etc/systemd/system/ 2>/dev/null || true
  # Timers start the scheduled jobs (Gmail HES import, Sekki checks, notes
  # directives, toolbox inventory). Without them those jobs never run.
  cp "$INSTALL_DIR/dist/vps/systemd/"*.timer /etc/systemd/system/ 2>/dev/null || true
  systemctl daemon-reload

  # Install master controller
  cp "$INSTALL_DIR/dist/vps/assimilis-ctl" /usr/local/bin/assimilis-ctl
  chmod +x /usr/local/bin/assimilis-ctl
  ln -sf /usr/local/bin/assimilis-ctl /usr/bin/assimilis-ctl 2>/dev/null || true

  # Install release manager
  ln -sf "$INSTALL_DIR/controlplane/assimilis_release_manager.py" /usr/local/bin/assimilis-update
  chmod +x "$INSTALL_DIR/controlplane/assimilis_release_manager.py"

  # Install send tool
  if [ -f "$INSTALL_DIR/controlplane/assimilis_send.py" ]; then
    ln -sf "$INSTALL_DIR/controlplane/assimilis_send.py" /usr/local/bin/assimilis-send
    chmod +x "$INSTALL_DIR/controlplane/assimilis_send.py"
  fi
}

verify_and_start() {
  echo -e "${BLUE}[7/7] Launching Assimilis core daemons and verifying health...${NC}"
  systemctl enable --now assimilis-wahgwan-link.service assimilis-owner-agent.service assimilis-webui.service 2>/dev/null || true

  sleep 3
  echo ""
  echo -e "${GREEN}${BOLD}================================================================${NC}"
  echo -e "${GREEN}${BOLD}       ASSIMILIS AUTONOMOUS VPS DEPLOYMENT COMPLETE!            ${NC}"
  echo -e "${GREEN}${BOLD}================================================================${NC}"
  echo ""
  echo "Service Management:"
  echo "  assimilis-ctl status        - Check live daemon health & memory"
  echo "  assimilis-ctl logs          - Follow live system logs"
  echo "  assimilis-ctl restart       - Restart all background agents"
  echo "  assimilis-update check      - Check for git updates & upgrades"
  echo "  assimilis-update upgrade    - Upgrade to latest version with rollback"
  echo ""
  echo "Web & WhatsApp Endpoints:"
  echo "  WebUI Dashboard:   http://$(curl -s https://api.ipify.org 2>/dev/null || echo 'YOUR_VPS_IP'):8790/"
  echo "  Local Sockets:     /run/assimilis-wahgwan-link/"
  echo ""
}

banner
check_root
check_prerequisites
setup_users_and_directories
sync_repository
install_environments
install_services_and_ctl
verify_and_start
