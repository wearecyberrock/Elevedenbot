#!/bin/sh
# Starts Assimilis Notes (SilverBullet, single space) on the notes vault.
# Settings live here, not in SilverBullet's dashboard, so the service is the same after every restart.
#   ASSIMILIS_NOTES_BIN    the pinned SilverBullet binary (install.sh puts it here)
#   ASSIMILIS_NOTES_VAULT  the vault folder (the one Syncthing shares)
#   ASSIMILIS_NOTES_PORT   loopback port; nginx's owner gate is the only way in
set -eu
BIN=${ASSIMILIS_NOTES_BIN:-/opt/assimilis-notes/bin/silverbullet}
VAULT=${ASSIMILIS_NOTES_VAULT:-/root/workspace/assimilis-memory}

export SB_HOSTNAME=127.0.0.1
export SB_PORT=${ASSIMILIS_NOTES_PORT:-8797}
export SB_URL_PREFIX=${ASSIMILIS_NOTES_PREFIX:-/assimilis/notes}
export SB_NAME="Assimilis Notes"
export SB_DESCRIPTION="Your notes, offline on every device, remembered by Assimilis"
export SB_THEME_COLOR="#07040a"
export SB_INDEX_PAGE=Assimilis
# Never run commands on the server from a note, and no server-side browser.
export SB_SHELL_BACKEND=off
export SB_RUNTIME_API=0
# Obsidian settings, its plugins' caches and Syncthing's own files stay out of the notes list.
export SB_SPACE_IGNORE="$(printf '%s\n' .obsidian/ .smart-env/ .copilot/ copilot/ .stfolder/ .stversions/ .stignore '.syncthing.*' '.assimilis-*.tmp' .trash/)"
# SilverBullet's own login stays off: nginx's owner gate decides who gets in.
exec env -u SB_USER -u SB_AUTH_TOKEN "$BIN" --single "$VAULT"
