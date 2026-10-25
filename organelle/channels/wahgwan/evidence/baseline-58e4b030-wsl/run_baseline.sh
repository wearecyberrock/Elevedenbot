#!/usr/bin/env bash
# Baseline test run for Assimilis / Wha Gwan at one exact revision, inside WSL Ubuntu.
# Copies the sparse worktree into the Linux filesystem (real POSIX permissions), uses an isolated venv,
# hard timeouts per suite, and writes logs + a summary next to this script.
set -u
SRC=/mnt/c/Users/shaki/Documents/assimilis-work
OUT=/mnt/c/Users/shaki/Documents/assimilis-evidence
WORK=$HOME/assimilis-baseline
VENV=$HOME/.venvs/assimilis
REV=$(git -C "$SRC" rev-parse HEAD 2>/dev/null || cat "$OUT/rev.txt")

rm -rf "$WORK" && mkdir -p "$WORK"
for d in controlplane organelle runtime webui digestion integration; do cp -r "$SRC/$d" "$WORK/"; done
[ -x "$VENV/bin/python" ] || python3 -m venv "$VENV"
"$VENV/bin/pip" install -q --disable-pip-version-check cryptography waitress packaging >/dev/null 2>&1
PY="$VENV/bin/python"
export TMPDIR=/tmp  # the VPS environment sets TMPDIR; the tests require it

S="$OUT/baseline-58e4b030-linux.txt"
{
  echo "revision: $REV"
  echo "host: WSL2 $(. /etc/os-release; echo "$PRETTY_NAME"), $($PY --version), node $(node --version)"
  echo "packages: $($PY -c 'import importlib.metadata as m; print("cryptography", m.version("cryptography"), "/ waitress", m.version("waitress"))')"
  echo "run at: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
} > "$S"

run() { # name, timeout, command...
  local name=$1 t=$2; shift 2
  echo "=== $name" >> "$S"
  (cd "$WORK" && PYTHONDONTWRITEBYTECODE=1 timeout "$t" "$@") > "$OUT/$name.log" 2>&1
  local code=$?
  echo "exit: $code$([ $code = 124 ] && echo ' (TIMED OUT)')" >> "$S"
  grep -E "^(Ran [0-9]+ tests|OK|FAILED|# (tests|pass|fail|skipped|todo|cancelled) )" "$OUT/$name.log" | tail -8 >> "$S"
}

run py-controlplane 900 "$PY" -B -m unittest discover -s controlplane/tests
run py-wahgwan 900 "$PY" -B -m unittest discover -s organelle/channels/wahgwan/tests
for t in "$WORK"/runtime/test_*.py; do
  n=$(basename "$t" .py)
  run "py-runtime-$n" 600 "$PY" -B -m unittest discover -s runtime -t runtime -p "$n.py" # runtime/ on the import path, as the tests expect
done
run node-wahgwan-service 600 node --test organelle/channels/wahgwan/tests/service.test.mjs
run node-webui 600 node --test webui/tests/test_wahgwan_hub_ui.cjs webui/tests/test_wahgwan_setup.cjs webui/tests/test_owner_gate.mjs
echo "done: $S"
