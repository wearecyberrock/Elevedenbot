#!/bin/sh
# Turn on Assimilis memory in the owner's own Hermes: the /assimilis/ main chat, the WhatsApp
# self chat (owner agent) and the gateway. Hermes keeps its built-in notepad as well.
# Run as root after the deploy that ships controlplane/hermes_plugins/assimilis.
#   controlplane/install_owner_memory.sh          turn on
#   controlplane/install_owner_memory.sh --off    back to Hermes memory only
set -eu
HOME_DIR=${HERMES_HOME:-/root/.hermes}
PLUGIN=/opt/assimilis/controlplane/hermes_plugins/assimilis
SOCKET=/run/assimilis-wahgwan-link/memory.sock
cp -p "$HOME_DIR/config.yaml" "$HOME_DIR/config.yaml.before-assimilis-memory-$(date +%Y%m%d%H%M%S)"
if [ "${1:-}" = "--off" ]; then
  HERMES_HOME=$HOME_DIR hermes config unset memory.provider
  rm -f "$HOME_DIR/plugins/assimilis"
else
  [ -f "$PLUGIN/__init__.py" ] || { echo "Deploy first: $PLUGIN is missing" >&2; exit 1; }
  [ -S "$SOCKET" ] || { echo "The accounts service has no memory socket yet ($SOCKET): deploy first" >&2; exit 1; }
  ln -sfn "$PLUGIN" "$HOME_DIR/plugins/assimilis"
  HERMES_HOME=$HOME_DIR hermes config set memory.provider assimilis
fi
systemctl restart assimilis-webui assimilis-owner-agent
provider=$(HERMES_HOME=$HOME_DIR hermes config get memory.provider 2>/dev/null || true)
echo "memory.provider: ${provider:-builtin (Hermes memory only)}"
