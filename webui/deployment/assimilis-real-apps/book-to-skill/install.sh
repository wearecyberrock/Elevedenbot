#!/usr/bin/env bash
# Native installer for book-to-skill from components/book-to-skill (no Docker, on-demand socket activation).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${ASSIMILIS_BOOK_TO_SKILL_SRC:-$HERE/../../../../components/book-to-skill}
DEST=/opt/assimilis-apps/book-to-skill
STATE=/var/lib/assimilis-book-to-skill

id -u assimilis-book-to-skill >/dev/null 2>&1 || useradd -r -m -d "$STATE" -s /usr/sbin/nologin assimilis-book-to-skill
install -d -o assimilis-book-to-skill -g assimilis-book-to-skill -m 0750 "$STATE" "$DEST"
rsync -a --exclude .git --exclude .venv "$SRC/" "$DEST/"
install -m 0755 "$HERE/book_to_skill_server.py" "$DEST/book_to_skill_server.py"
python3 -m venv "$DEST/.venv"
"$DEST/.venv/bin/pip" install --upgrade pip
"$DEST/.venv/bin/pip" install -e "$DEST"
chown -R assimilis-book-to-skill:assimilis-book-to-skill "$DEST"
install -m 0644 "$HERE"/assimilis-book-to-skill*.service "$HERE"/assimilis-book-to-skill.socket /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now assimilis-book-to-skill.socket
echo "book-to-skill installed (on-demand on :8458, CLI at $DEST/.venv/bin/book-to-skill). Copy nginx-book-to-skill-8458.conf and reload nginx."
