"""Plugin cards whose original comes in as files only (copy-first, 2026-11-17; docs/COPY-LEDGER.md says why for each).

For each: the copy is there with its licence, its SOURCE.json names the commit that NOTICE.md and the ledger name, and
nothing in Assimilis imports or runs it.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NOTICE = (ROOT / "NOTICE.md").read_text(encoding="utf-8")
LEDGER = (ROOT / "docs" / "COPY-LEDGER.md").read_text(encoding="utf-8")
CATALOG = {p["id"]: p for p in json.loads((ROOT / "webui" / "static" / "assimilis-plugins.json").read_text())["plugins"]}

FILES_ONLY = {
    # card id: (folder under components/, a line its LICENSE starts with; None where the original has no licence file)
    "strix": ("strix", "Apache License"),
    "private-agent": ("private-agent", None),
}


def _our_code():
    for base in ("webui/api", "webui/scripts", "webui/static"):
        for f in (ROOT / base).rglob("*"):
            if f.suffix in (".py", ".js", ".mjs", ".sh", ".html") and f.is_file():
                yield f


def test_each_copy_is_in_with_its_licence_and_source():
    for card, (folder, licence_start) in FILES_ONLY.items():
        comp = ROOT / "components" / folder
        if licence_start is None:                         # no licence: NOTICE.md says so, and no file was made up
            assert not (comp / "LICENSE").exists() and "**It has no licence file**" in NOTICE, card
            assert CATALOG[card]["licence"] == "none", card
        else:
            assert (comp / "LICENSE").read_text(encoding="utf-8").lstrip().startswith(licence_start), card
        src = json.loads((comp / "SOURCE.json").read_text(encoding="utf-8"))
        assert re.fullmatch(r"[0-9a-f]{40}", src["commit"]), card
        assert src["runs"].startswith("nothing"), card
        assert src["repo"] == CATALOG[card]["repo"], card
        # NOTICE.md has the full commit; the ledger has its first 12 characters and says files only.
        assert src["commit"] in NOTICE, card
        row = next(line for line in LEDGER.splitlines() if line.startswith(f"| {CATALOG[card]['software']} |"))
        assert src["commit"][:12] in row and "files only" in row, card
        assert f"components/{folder}/" in CATALOG[card]["licence_note"], card


def test_nothing_in_assimilis_imports_or_runs_them():
    for card, (folder, _) in FILES_ONLY.items():
        mod = re.escape(folder.replace("-", "_"))
        needle = re.compile(rf"components[/\\]{re.escape(folder)}\b|from\s+{mod}\b|import\s+{mod}\b")
        hits = [str(f.relative_to(ROOT)) for f in _our_code() if needle.search(f.read_text(encoding="utf-8", errors="ignore"))]
        assert hits == [], (card, hits)


def test_strix_stays_owner_only():
    assert CATALOG["strix"]["owner_only"] is True
    assert CATALOG["strix"]["connect"]["protocol"] == "none"


def test_private_agents_files_carry_no_keys_or_signing_material():
    comp = ROOT / "components" / "private-agent"
    names = {f.name for f in comp.rglob("*") if f.is_file()}
    assert not names & {"key.properties", "google-services.json", "local.properties"}
    assert not [n for n in names if n.endswith((".jks", ".keystore", ".pem"))]
