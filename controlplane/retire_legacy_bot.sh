#!/usr/bin/env bash
# Retire the old ElevEden WhatsApp bot: keep its data, remove its code.
#
# Run this ONLY after Assimilis Wha Gwan sends WhatsApp messages on the server, because
# removing the bot ends its WhatsApp line. Before running it, on the server:
#   1. python3 controlplane/legacy_import.py archive --source "<old bot>" --out /root/old-bot-archive.tar.gz
#   2. python3 controlplane/legacy_import.py extract ... then apply / apply-instance (see that file)
#   3. python3 controlplane/memory_unify.py --eden "<old bot>/hermes/MEMORY.md" --hermes-home /root/.hermes --apply
#   4. sudo systemctl stop eleveden && sudo systemctl disable eleveden
#
# Usage, from the repository root:   bash controlplane/retire_legacy_bot.sh            (dry run)
#                                    bash controlplane/retire_legacy_bot.sh --do-it    (stage the change)
# --do-it moves the bot's tracked data files to legacy-data/eleveden-bot/ and removes the rest of its
# code from git. Nothing is committed: review with `git status`, then commit. Files git does not track
# (chats, contacts, sessions, media, the Angel board) stay on disk where they are.
set -euo pipefail

BOT="ElevEden Platform/gemini-whatsapp-bot-clean"
KEEP_DIR="legacy-data/eleveden-bot"
# Tracked files that are data, not code: kept.
DATA=(knowledge prompts hermes config variant_assignments.json devices.backup.json
      BURMONTE_Upgraded_Prompt_ID.txt BURMONTE_Bot_Export.zip contacts.json.example devices.json.example
      LEGACY.md)

[ -d "$BOT" ] && git rev-parse --show-toplevel >/dev/null 2>&1 || { echo "Run from the repository root (\"$BOT\" not found)." >&2; exit 1; }
[ "$(git rev-parse --show-toplevel)" = "$PWD" ] || { echo "Run from the repository root." >&2; exit 1; }

DO_IT=0
[ "${1:-}" = "--do-it" ] && DO_IT=1

echo "Data kept in $KEEP_DIR/:"
for item in "${DATA[@]}"; do
  if git ls-files --error-unmatch "$BOT/$item" >/dev/null 2>&1 || [ -n "$(git ls-files "$BOT/$item")" ]; then
    echo "  $item ($(git ls-files "$BOT/$item" | wc -l) files)"
  fi
done
total=$(git ls-files "$BOT" | wc -l)
echo "Code removed from git: the rest of $BOT ($total tracked files in the folder now)."

if [ "$DO_IT" -ne 1 ]; then
  echo "Dry run. Nothing changed. Add --do-it to stage the change."
  exit 0
fi

mkdir -p "$KEEP_DIR"
for item in "${DATA[@]}"; do
  if [ -n "$(git ls-files "$BOT/$item")" ]; then
    git mv "$BOT/$item" "$KEEP_DIR/$item"
  fi
done
# git rm removes only tracked files; untracked runtime data in the folder stays on disk.
if [ -n "$(git ls-files "$BOT")" ]; then
  git rm -r -q -- "$BOT"
fi
echo "Staged. Review with: git status"
echo "After committing:"
echo "  - Carmic rendering: set CARMIC_PUPPETEER to a Puppeteer install (or npm install -g puppeteer)."
echo "  - Angel's Eden-only commands (propose, co-audit, hermes_run) go with the bot; the board itself keeps working."
echo "  - The terminal's 'assimilated vigil' shows the last saved state only."
