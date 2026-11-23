#!/usr/bin/env python3
"""Retire the classic web UI once Assimilis World has replaced it (owner decision 2026-11-14: delete
automatically after the stress tests pass).

It deletes nothing unless all of this is true:
1. ``--scorecard`` is a real (not dry-run) stress-test scorecard in which every scenario passed;
2. nothing outside the classic shell still depends on it. The World must not open ``?tool=`` pages, ``/classic``
   or ``?panel=settings``, and no other page may load the classic shell's files.

The files to delete are worked out, not hard-coded: every local script and stylesheet the classic ``index.html``
loads that no other page or script references. Git history is the rollback.

    python3 webui/scripts/retire_classic_ui.py --scorecard stress-results/<run>/scorecard.json          # report
    python3 webui/scripts/retire_classic_ui.py --scorecard stress-results/<run>/scorecard.json --apply  # git rm
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

WEBUI = Path(__file__).resolve().parents[1]
STATIC = WEBUI / "static"
# Things the World (or other pages) still reach in the classic shell: each one blocks retirement.
CLASSIC_USES = [
    (re.compile(r"\?tool=[a-z0-9-]+"), "opens a tool page that lives in the classic shell (?tool=)"),
    (re.compile(r"\.\./classic\b"), "links to the classic chat (/classic)"),
    (re.compile(r"panel=settings"), "links to the classic settings"),
]


def classic_assets() -> list[str]:
    """Local scripts and stylesheets loaded by the classic shell."""
    index_path = STATIC / "index.html"
    if not index_path.is_file():
        return []
    html = index_path.read_text(encoding="utf-8")
    refs = re.findall(r'(?:src|href)="(?:static/)?([A-Za-z0-9_.-]+\.(?:js|css))(?:\?[^"]*)?"', html)
    return sorted({r for r in refs if (STATIC / r).is_file()})


def blockers() -> list[str]:
    found = []
    world = (STATIC / "assimilis-notes.js").read_text(encoding="utf-8") + (STATIC / "notes.html").read_text(encoding="utf-8")
    for rx, why in CLASSIC_USES:
        hits = sorted(set(rx.findall(world)))
        if hits:
            found.append(f"Assimilis World {why}: {', '.join(hits[:6])}")
    return found


def deletable(assets: list[str]) -> tuple[list[str], dict[str, list[str]]]:
    """Assets nothing else uses; the rest with who uses them."""
    others = [p for p in list(STATIC.glob("*.html")) + list((WEBUI / "deployment").glob("*.html")) if p.name != "index.html"]
    others += [p for p in STATIC.glob("*.js") if p.name not in assets]
    texts = {p: p.read_text(encoding="utf-8", errors="replace") for p in others}
    keep: dict[str, list[str]] = {}
    for a in assets:
        users = [p.name for p, t in texts.items() if a in t]
        if users:
            keep[a] = users
    return [a for a in assets if a not in keep] + [f for f in ("index.html", "live-map.html") if (STATIC / f).is_file()], keep


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--scorecard", required=True)
    ap.add_argument("--apply", action="store_true", help="git rm the files (otherwise only report)")
    args = ap.parse_args(argv)
    reasons = []
    try:
        card = json.loads(Path(args.scorecard).read_text())
    except (OSError, ValueError) as exc:
        card = {}
        reasons.append(f"scorecard unreadable: {exc}")
    if card.get("dry_run"):
        reasons.append("the scorecard is a dry run; run the stress tests against the live server")
    elif card and not card.get("all_passed"):
        failed = [r["title"] for r in card.get("results", []) if not r.get("passed")]
        reasons.append("stress tests not all passed: " + ", ".join(failed))
    reasons += blockers()
    files, kept = deletable(classic_assets())
    print("Classic files that would be deleted (" + str(len(files)) + "): " + ", ".join(files))
    for name, users in sorted(kept.items()):
        print(f"  kept, still used: {name} <- {', '.join(users[:4])}")
    if reasons:
        print("\nNot retiring the classic web UI yet:")
        for r in reasons:
            print("  - " + r)
        return 2
    if not files:
        print("\nClassic web UI is already retired.")
        return 0
    if not args.apply:
        print("\nReady. Re-run with --apply to delete them (git history keeps them as the rollback).")
        return 0
    subprocess.check_call(["git", "rm", "-q", "--"] + [str(STATIC / f) for f in files], cwd=WEBUI.parent)
    print("Deleted. Next: point /classic at the World, move the classic tests to World tests, commit and push.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
