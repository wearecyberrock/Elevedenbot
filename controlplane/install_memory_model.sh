#!/bin/sh
# Install the meaning model for Assimilis memory (Model2Vec potion-base-8M, MIT, about 30 MB).
# Files come from the pinned Hugging Face revision and must match the SHA-256 sums in memory_meaning.py.
# The accounts service picks the model up within a minute; no restart. --off removes it (memory then matches words).
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
DATA=${ASSIMILIS_DATA:-/var/lib/assimilis-controlplane}
OWNER=${ASSIMILIS_ACCOUNT_USER:-assimilis-account}
eval "$(python3 -I -c "
import sys; sys.path.insert(0, '$HERE'); import memory_meaning as m
print('MODEL=%s REVISION=%s' % (m.MODEL, m.REVISION))
print('FILES=\"%s\"' % ' '.join('%s:%s' % kv for kv in m.FILES.items()))")"
TARGET="$DATA/models/$MODEL"

if [ "${1:-}" = "--off" ]; then
  rm -rf "$TARGET"
  echo "Meaning model removed; memory matches by words until it is installed again."
  exit 0
fi

[ "$(id -u)" = 0 ] || { echo "Run as root." >&2; exit 1; }
WORK=$(mktemp -d "$DATA/.model-XXXXXX")
trap 'rm -rf "$WORK"' EXIT
for entry in $FILES; do
  name=${entry%%:*}; sum=${entry#*:}
  curl -fsSL --proto '=https' --max-time 300 -o "$WORK/$name" "https://huggingface.co/minishlab/$MODEL/resolve/$REVISION/$name"
  echo "$sum  $WORK/$name" | sha256sum -c --quiet - || { echo "Checksum mismatch for $name; nothing installed." >&2; exit 1; }
done
chown -R "$OWNER:$OWNER" "$WORK"
chmod 700 "$WORK"; chmod 600 "$WORK"/*
mkdir -p "$DATA/models"; chown "$OWNER:$OWNER" "$DATA/models"; chmod 700 "$DATA/models"
rm -rf "$TARGET"; mv "$WORK" "$TARGET"
trap - EXIT
runuser -u "$OWNER" -- python3 -I -c "
import sys; sys.path.insert(0, '$HERE'); import memory_meaning as m
model = m.load('$TARGET')
if model is None: sys.exit('The model did not load')
print('Meaning model ready: %s, %d word pieces. Memory now recalls by meaning within a minute.' % (m.MODEL, model.rows))"
