#!/usr/bin/env bash
# Rebuild bench/corpus: the 211 skills that ship with Hermes v0.22.2, copied from the vendored eden-agent in the
# ElevEden repo (git show, so a sparse checkout is fine). Usage: bench/make-corpus.sh <path to the ElevEden git root>
set -euo pipefail
ROOT="${1:?path to the git root that contains ElevEden Platform/eden-agent}"
P="ElevEden Platform/eden-agent"
OUT="$(cd "$(dirname "$0")" && pwd)/corpus"
git -C "$ROOT" ls-tree -r HEAD --name-only -- "$P/skills" "$P/optional-skills" | grep '/SKILL.md$' | while IFS= read -r f; do
  rel="${f#$P/}"; dest="$OUT/$(echo "$rel" | awk -F/ '{print $2"/"$(NF-1)}')"
  mkdir -p "$dest"; git -C "$ROOT" show "HEAD:$f" > "$dest/SKILL.md"
done
echo "$(find "$OUT" -name SKILL.md | wc -l) skills in $OUT (Hermes Agent, MIT, Nous Research)"
