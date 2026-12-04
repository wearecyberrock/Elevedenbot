#!/usr/bin/env bash
# Wire system/user CLI symlinks directly into this Assimilis codebase (/opt/assimilis/bin).
set -euo pipefail

BIN_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
REPO_ROOT="$(cd -P "$BIN_DIR/.." >/dev/null 2>&1 && pwd)"

chmod +x "$BIN_DIR/assimilis" "$BIN_DIR/assimilis-tui-pane" "$BIN_DIR/assimilis-autotext" "$BIN_DIR/install-cli.sh"

mkdir -p "${HOME}/.local/bin" "${HOME}/.local/share/assimilis"
ln -sfn "$BIN_DIR/assimilis" "${HOME}/.local/bin/assimilis"
ln -sfn "$BIN_DIR/assimilis" "${HOME}/.local/bin/assimlis"
ln -sfn "$BIN_DIR/assimilis-tui-pane" "${HOME}/.local/share/assimilis/tui-pane"

if [ -x "$REPO_ROOT/hermes-agent/.hermes/bin/hermes" ]; then
  ln -sfn "$REPO_ROOT/hermes-agent/.hermes/bin/hermes" "${HOME}/.local/bin/hermes"
  # Keep user systemd hermes-gateway.service pointed at this repo's bundled Hermes binary so the TUI always attaches.
  if [ -f "${HOME}/.config/systemd/user/hermes-gateway.service" ] && command -v systemctl >/dev/null 2>&1; then
    "$REPO_ROOT/hermes-agent/.hermes/bin/hermes" gateway restart >/dev/null 2>&1 || true
    systemctl --user enable hermes-gateway.service >/dev/null 2>&1 || true
  fi
fi
if [ -x "$REPO_ROOT/hermes-agent/.hermes/bin/hermes-acp" ]; then
  ln -sfn "$REPO_ROOT/hermes-agent/.hermes/bin/hermes-acp" "${HOME}/.local/bin/hermes-acp"
fi

if [ "$(id -u)" -eq 0 ] && [ -d /usr/local/bin ]; then
  ln -sfn "$BIN_DIR/assimilis" /usr/local/bin/assimilis
  ln -sfn "$BIN_DIR/assimilis-autotext" /usr/local/bin/assimilis-autotext
  ln -sfn "$REPO_ROOT/controlplane/memory_cli.py" /usr/local/bin/assimilis-memory
  ln -sfn "$REPO_ROOT/controlplane/assimilis_release_manager.py" /usr/local/bin/assimilis-update
  # Remove broken V1 dangling symlink if present.
  if [ -L /usr/local/bin/assimilis-ctl ] && [ ! -e /usr/local/bin/assimilis-ctl ]; then
    rm -f /usr/local/bin/assimilis-ctl
  fi
fi

echo "Assimilis CLI & TUI symlinks wired to $REPO_ROOT"
