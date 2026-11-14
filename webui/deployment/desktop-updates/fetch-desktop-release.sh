#!/usr/bin/env bash
# Keeps a copy of the newest Assimilis Desktop installers on this server, so the app can update itself from YOUR
# server (the repo is private, so the app never holds a GitHub token). Run by assimilis-desktop-updates.timer.
#
# Needs a read-only GitHub token (fine-grained: this repository, "Contents: read") in
#   /etc/assimilis/github-release-token   (owner root, mode 600)
# Copies the "desktop-latest" release's latest.json and installers to $DEST, checking every file's SHA-512 against
# latest.json, and swaps them in only when all are good.
set -euo pipefail
REPO="${ASSIMILIS_REPO:-wearecyberrock/Elevedenbot}"
TAG="${ASSIMILIS_DESKTOP_TAG:-desktop-latest}"
DEST="${ASSIMILIS_DESKTOP_UPDATES_DIR:-/opt/assimilis/state/desktop-updates}"
TOKEN_FILE="${ASSIMILIS_GITHUB_TOKEN_FILE:-/etc/assimilis/github-release-token}"
API="${ASSIMILIS_GITHUB_API:-https://api.github.com}/repos/$REPO"

[ -r "$TOKEN_FILE" ] || { echo "no token at $TOKEN_FILE (see plans/pending/2026-11-14-vps-agent-desktop-updates.md)" >&2; exit 2; }
TOKEN="$(tr -d '[:space:]' < "$TOKEN_FILE")"
auth=(-H "Authorization: Bearer $TOKEN" -H "X-GitHub-Api-Version: 2022-11-28")

release="$(curl -fsSL "${auth[@]}" -H "Accept: application/vnd.github+json" "$API/releases/tags/$TAG")"
asset_id() { python3 -c 'import json,sys; r=json.load(sys.stdin); print(next((str(a["id"]) for a in r.get("assets",[]) if a["name"]==sys.argv[1]),""))' "$1" <<<"$release"; }
fetch() { curl -fsSL "${auth[@]}" -H "Accept: application/octet-stream" -o "$2" "$API/releases/assets/$1"; }

mkdir -p "$DEST"
work="$(mktemp -d "$DEST/.incoming.XXXXXX")"
trap 'rm -rf "$work"' EXIT
id="$(asset_id latest.json)"; [ -n "$id" ] || { echo "the release has no latest.json yet" >&2; exit 3; }
fetch "$id" "$work/latest.json"
if [ -f "$DEST/latest.json" ] && cmp -s "$work/latest.json" "$DEST/latest.json"; then exit 0; fi   # nothing new

# Every installer named in latest.json, checked against its SHA-512.
python3 - "$work/latest.json" > "$work/files.txt" <<'PY'
import json, re, sys
m = json.load(open(sys.argv[1]))
for f in m.get("files", {}).values():
    name = f["name"]
    if not re.fullmatch(r"Assimilis-[A-Za-z0-9._-]+\.(exe|dmg|AppImage)", name):
        raise SystemExit(f"refusing odd file name {name!r}")
    print(name, f["sha512"])
PY
while read -r name sha; do
  id="$(asset_id "$name")"; [ -n "$id" ] || { echo "missing $name in the release" >&2; exit 4; }
  fetch "$id" "$work/$name"
  got="$(openssl dgst -sha512 -binary "$work/$name" | openssl base64 -A)"
  [ "$got" = "$sha" ] || { echo "checksum mismatch for $name" >&2; exit 5; }
done < "$work/files.txt"

# All good: move the installers in first, latest.json last (so the app never sees a version without its file).
while read -r name _; do mv -f "$work/$name" "$DEST/$name"; done < "$work/files.txt"
mv -f "$work/latest.json" "$DEST/latest.json"
chmod 644 "$DEST"/latest.json "$DEST"/Assimilis-* 2>/dev/null || true
# Old versions go.
keep="$(cut -d' ' -f1 "$work/files.txt" | tr '\n' '|')"
for f in "$DEST"/Assimilis-*; do case "|$keep" in *"|$(basename "$f")|"*) ;; *) rm -f "$f";; esac; done
echo "desktop updates: $(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["version"])' "$DEST/latest.json")"
