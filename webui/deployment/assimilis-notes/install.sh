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

if [ ! -x "$PREFIX/bin/silverbullet-$VERSION" ]; then
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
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

install -m 0644 "$HERE/assimilis-notes.service" /etc/systemd/system/assimilis-notes.service
systemctl daemon-reload
systemctl enable assimilis-notes.service
systemctl restart assimilis-notes.service
sleep 2
systemctl is-active --quiet assimilis-notes.service
echo "Assimilis Notes $VERSION is running on 127.0.0.1:8797"
