#!/usr/bin/env bash
# Assimilis Agent CLI Bootstrapper (Desktop & VPS)
# Checks and optionally downloads/installs Claude Code, OpenAI Codex CLI,
# OpenCode, and Antigravity CLI so fresh installs always work out of the box.
#
# Usage:
#   ./bin/install-agent-clis.sh --check
#   ./bin/install-agent-clis.sh --all
#   ./bin/install-agent-clis.sh --install claude,codex,opencode,antigravity,obsidian,obsidian-mcp
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
export PATH="$REPO_ROOT/components/opencode/bin:$REPO_ROOT/hermes-agent/.hermes/bin:$HOME/.local/bin:$HOME/.npm-global/bin:/usr/local/bin:$PATH"

MODE="check"
TARGETS=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --check) MODE="check"; shift ;;
    --all) MODE="install"; TARGETS="claude,codex,opencode,antigravity,obsidian-mcp"; shift ;;
    --install) MODE="install"; TARGETS="${2:-}"; shift 2 ;;
    -h|--help)
      echo "Usage: $0 [--check | --all | --install claude,codex,opencode,antigravity,obsidian,obsidian-mcp]"
      exit 0
      ;;
    *) echo "Unknown arg: $1" >&2; exit 1 ;;
  esac
done

check_one() {
  local id="$1" bin="$2" label="$3" hint="$4"
  if command -v "$bin" >/dev/null 2>&1; then
    local p ver
    p="$(command -v "$bin")"
    ver="$("$bin" --version 2>&1 | head -n 1 || true)"
    printf "  [OK]      %-18s %s (%s)\n" "$label" "$p" "${ver:-installed}"
    return 0
  else
    printf "  [MISSING] %-18s -> install with: %s\n" "$label" "$hint"
    return 1
  fi
}

install_one() {
  local id="$1"
  case "$id" in
    claude)
      if command -v claude >/dev/null 2>&1; then
        echo "[skip] Claude Code already installed: $(command -v claude)"
        return 0
      fi
      echo "[install] Installing Claude Code..."
      if command -v npm >/dev/null 2>&1; then
        npm install -g @anthropic-ai/claude-code
      else
        curl -fsSL https://claude.ai/install.sh | bash
      fi
      ;;
    codex)
      if command -v codex >/dev/null 2>&1; then
        echo "[skip] OpenAI Codex CLI already installed: $(command -v codex)"
        return 0
      fi
      echo "[install] Installing OpenAI Codex CLI..."
      if command -v npm >/dev/null 2>&1; then
        npm install -g @openai/codex
      else
        echo "[error] npm is required to install @openai/codex. Install Node.js first." >&2
        return 1
      fi
      ;;
    opencode)
      if command -v opencode >/dev/null 2>&1; then
        echo "[skip] OpenCode already available: $(command -v opencode)"
        return 0
      fi
      echo "[install] Installing OpenCode..."
      curl -fsSL https://opencode.ai/install | bash || npm install -g opencode-ai
      ;;
    antigravity)
      if command -v agy >/dev/null 2>&1; then
        echo "[skip] Antigravity CLI (agy) already installed: $(command -v agy)"
        return 0
      fi
      echo "[info] Antigravity CLI (agy) is distributed with Google Antigravity."
      if [[ "$(uname -s)" == "Darwin" && -x "/Applications/Antigravity.app/Contents/Resources/app/bin/agy" ]]; then
        mkdir -p "$HOME/.local/bin"
        ln -sf "/Applications/Antigravity.app/Contents/Resources/app/bin/agy" "$HOME/.local/bin/agy"
        echo "[ok] Linked agy from Antigravity.app -> $HOME/.local/bin/agy"
        return 0
      fi
      if command -v npm >/dev/null 2>&1 && npm view @google/antigravity-cli version >/dev/null 2>&1; then
        npm install -g @google/antigravity-cli
        return 0
      fi
      echo "[action] Download Antigravity from https://antigravity.google and run 'agy auth login'."
      return 1
      ;;
    obsidian-mcp)
      echo "[install] Provisioning Assimilis direct Obsidian Vault MCP & initializing vault..."
      REPO_ROOT="$REPO_ROOT" python3 - <<'PY'
import os, sys
from pathlib import Path
repo = Path(os.environ["REPO_ROOT"])
sys.path.insert(0, str(repo / "server"))
from api import cli_installer
res = cli_installer.provision_obsidian_mcp()
print(res)
sys.exit(0 if res.get("ok") else 1)
PY
      ;;
    obsidian)
      if command -v obsidian >/dev/null 2>&1 || [[ -d "/Applications/Obsidian.app" ]] || [[ -x "$HOME/.local/bin/Obsidian.AppImage" ]]; then
        echo "[skip] Obsidian Desktop already installed."
        "$0" --install obsidian-mcp || true
        return 0
      fi
      OS_NAME="$(uname -s)"
      if [[ "$OS_NAME" == "Darwin" ]] && command -v brew >/dev/null 2>&1; then
        echo "[install] Installing Obsidian Desktop via Homebrew..."
        brew install --cask obsidian
      elif [[ "$OS_NAME" == "Linux" ]]; then
        if [[ -z "${DISPLAY:-}" && -z "${WAYLAND_DISPLAY:-}" ]]; then
          echo "[info] Headless Linux server detected — Obsidian Desktop GUI is optional here."
          echo "[info] Provisioning Assimilis direct Obsidian Vault MCP instead (zero-GUI native vault access)..."
          "$0" --install obsidian-mcp
          return 0
        fi
        if command -v flatpak >/dev/null 2>&1; then
          flatpak install -y flathub md.obsidian.Obsidian
        else
          echo "[action] Download Obsidian AppImage from https://obsidian.md/download to ~/.local/bin/Obsidian.AppImage"
        fi
      else
        echo "[action] Download Obsidian Desktop from https://obsidian.md/download (or winget install Obsidian.Obsidian)."
      fi
      "$0" --install obsidian-mcp || true
      ;;
    *)
      echo "[warn] Unknown CLI target: $id" >&2
      return 1
      ;;
  esac
}

if [[ "$MODE" == "check" ]]; then
  echo "Assimilis Agent CLI & Vault Check:"
  MISSING=0
  check_one claude claude "Claude Code" "npm install -g @anthropic-ai/claude-code" || MISSING=$((MISSING+1))
  check_one codex codex "OpenAI Codex CLI" "npm install -g @openai/codex" || MISSING=$((MISSING+1))
  check_one antigravity agy "Antigravity CLI" "https://antigravity.google (agy)" || MISSING=$((MISSING+1))
  check_one opencode opencode "OpenCode" "bundled in components/opencode/bin/opencode" || MISSING=$((MISSING+1))
  check_one hermes hermes "Hermes Agent" "bash bin/install-cli.sh" || MISSING=$((MISSING+1))
  if [[ -f "$HOME/.assimilis/mcp_config.json" ]] && grep -q "assimilis-obsidian-vault" "$HOME/.assimilis/mcp_config.json" 2>/dev/null; then
    printf "  [OK]      %-18s %s\n" "Obsidian Vault MCP" "$REPO_ROOT/server/mcp/assimilis_hub_mcp.py"
  else
    printf "  [MISSING] %-18s -> install with: %s\n" "Obsidian Vault MCP" "bash bin/install-agent-clis.sh --install obsidian-mcp"
    MISSING=$((MISSING+1))
  fi
  if command -v obsidian >/dev/null 2>&1 || [[ -d "/Applications/Obsidian.app" ]] || [[ -x "$HOME/.local/bin/Obsidian.AppImage" ]]; then
    printf "  [OK]      %-18s %s\n" "Obsidian Desktop" "installed"
  else
    printf "  [OPTIONAL] %-17s -> Desktop GUI viewer (optional on headless VPS): https://obsidian.md/download\n" "Obsidian Desktop"
  fi
  if [[ "$MISSING" -gt 0 ]]; then
    echo ""
    echo "Run: $0 --all   (or install from Assimilis Settings -> Agent CLIs)"
  else
    echo ""
    echo "All agent CLIs and Obsidian Vault MCP are installed and ready."
  fi
  exit 0
fi

IFS=',' read -ra LIST <<< "$TARGETS"
for item in "${LIST[@]}"; do
  item="$(echo "$item" | tr -d '[:space:]')"
  [[ -z "$item" ]] && continue
  install_one "$item" || true
done

echo ""
echo "Post-install verification:"
"$0" --check
