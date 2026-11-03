#!/bin/sh
# Installs Assimilis Notes: the pinned SilverBullet binary, the Assimilis add-ons in the vault, and the service.
# nginx is not touched here; include nginx-notes.conf by hand (see README.md), then `nginx -t`.
# Safe to run again: it only replaces what it installed.
set -eu
VERSION=2.12.1
SHA256=0ea5c0575021de354b79bf53fb85f170aca93e228b5593959869ff8841dbb1d3
URL=https://github.com/silverbulletmd/silverbullet/releases/download/$VERSION/silverbullet-server-linux-x86_64.zip
HERE=$(cd "$(dirname "$0")" && pwd)
PREFIX=/opt/assimilis-notes
VAULT=${ASSIMILIS_NOTES_VAULT:-/root/workspace/assimilis-memory}

[ "$(id -u)" = 0 ] || { echo "run as root" >&2; exit 1; }
[ -d "$VAULT" ] || { echo "no vault at $VAULT" >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [ ! -x "$PREFIX/bin/silverbullet-$VERSION" ]; then
  curl -fsSL -o "$work/sb.zip" "$URL"
  echo "$SHA256  $work/sb.zip" | sha256sum -c -
  mkdir -p "$work/x" "$PREFIX/bin"
  unzip -q "$work/sb.zip" -d "$work/x"
  install -m 0755 "$work/x/silverbullet" "$PREFIX/bin/silverbullet-$VERSION"
fi
ln -sfn "silverbullet-$VERSION" "$PREFIX/bin/silverbullet"

# The add-ons live in the vault so they work offline on every device; files in _assimilis/ are overwritten.
mkdir -p "$VAULT/_assimilis"
cp -a "$HERE/space/_assimilis/." "$VAULT/_assimilis/"

# The lab (maths lens, graphs, runnable code, diagrams), built from the pinned lockfile in a scratch folder,
# never in the live tree. Pyodide is downloaded and every file checked against lab/pyodide.sha256.
build="$work/lab"
mkdir -p "$build"
(cd "$HERE/lab" && tar --exclude=node_modules -cf - .) | (cd "$build" && tar -xf -)
(cd "$build" && npm ci --ignore-scripts --no-audit --no-fund >/dev/null && LAB_OUT="$build/out" node build.mjs >/dev/null)
LIB="$VAULT/_assimilis/lib"
mkdir -p "$LIB/pyodide"
rm -rf "$LIB/chunks"
cp -a "$build/out/." "$LIB/"
grep -v '^#' "$HERE/lab/pyodide.sha256" > "$build/pyodide.sha256"
while read -r sum file; do
  if ! echo "$sum  $LIB/pyodide/$file" | sha256sum -c --status - 2>/dev/null; then
    curl -fsSL -o "$build/$file" "https://cdn.jsdelivr.net/pyodide/v314.0.7/full/$file"
    echo "$sum  $build/$file" | sha256sum -c --quiet -
    mv "$build/$file" "$LIB/pyodide/$file"
  fi
done < "$build/pyodide.sha256"
cp "$HERE/lab/local-packages.json" "$LIB/pyodide/local-packages.json"

# SilverBullet's settings page: keeps the add-ons on each device for offline use. Never overwrites your edits.
if [ ! -e "$VAULT/CONFIG.md" ]; then
  cp "$HERE/space/CONFIG.md" "$VAULT/CONFIG.md"
elif ! grep -q 'assimilis-notes-config: v1' "$VAULT/CONFIG.md"; then
  echo "note: $VAULT/CONFIG.md exists without the Assimilis settings; see space/CONFIG.md" >&2
fi

install -m 0644 "$HERE/assimilis-notes.service" /etc/systemd/system/assimilis-notes.service
# remember(...) and due(...) written in notes: applied every 5 minutes, each once.
install -m 0644 "$HERE/assimilis-notes-directives.service" "$HERE/assimilis-notes-directives.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-notes-directives.timer
systemctl enable assimilis-notes.service
systemctl restart assimilis-notes.service
sleep 2
systemctl is-active --quiet assimilis-notes.service
echo "Assimilis Notes $VERSION is running on 127.0.0.1:8797"
