"""The design-system card (astryx · assimilated; copy-first, 2026-11-17): Astryx's own docs and theme palettes.

The card's data is made from Astryx's files in components/astryx/ by webui/scripts/gen_astryx.mjs. Nothing of Astryx
is built or run: it is React and StyleX, and the World is neither.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
COMP = REPO / "components" / "astryx"
VENDOR = ROOT / "static" / "vendor" / "astryx"
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CATALOG = {p["id"]: p for p in json.loads((ROOT / "static" / "assimilis-plugins.json").read_text())["plugins"]}
NODE = shutil.which("node")
DOCS = json.loads((VENDOR / "docs.json").read_text(encoding="utf-8"))
THEMES = json.loads((VENDOR / "themes.json").read_text(encoding="utf-8"))


@pytest.mark.skipif(not NODE, reason="Node isn't installed: the generator runs in Node")
def test_the_data_is_what_astryxs_files_give():
    out = subprocess.run([NODE, str(ROOT / "scripts" / "gen_astryx.mjs"), "--check"], capture_output=True, text=True, cwd=str(REPO))
    assert out.returncode == 0, out.stderr + out.stdout
    assert "up to date (342 docs, 7 themes)" in out.stdout


def test_the_copy_and_its_licence():
    src = json.loads((COMP / "SOURCE.json").read_text())
    assert src["commit"] == DOCS["source"]["commit"] == THEMES["source"]["commit"] == "d542f3925f3d6a8b689eb653f6ce97e30f088a11"
    lic = (COMP / "LICENSE").read_text()
    assert lic.startswith("MIT License") and "Meta Platforms, Inc." in lic
    assert (VENDOR / "LICENSE").read_text() == lic
    assert src["commit"] in (REPO / "NOTICE.md").read_text()
    assert src["commit"][:12] in JS                      # the card asks for this copy's data by its commit


def test_the_docs_are_astryxs_own_text():
    by = {d["name"]: d for d in DOCS["docs"]}
    assert len(DOCS["docs"]) == 342
    b = by["Button"]
    original = (COMP / b["file"]).read_text(encoding="utf-8")
    assert b["description"] in original
    assert b["dense"]["description"] == "action trigger w/ 4 variants, 3 sizes, loading state"
    assert any(p["name"] == "variant" and "'primary'" in p["type"] for p in b["props"])
    assert any(not p["do"] for p in b["practices"]) and any(p["do"] for p in b["practices"])
    kinds = {d["kind"] for d in DOCS["docs"]}
    assert kinds == {"component", "hook", "block"}
    for d in DOCS["docs"]:                               # every doc points at a file that is in the copy
        assert (COMP / d["file"]).is_file(), d["file"]
    block = next(d for d in DOCS["docs"] if d["kind"] == "block" and d["name"] == "CommentPinInMargin")
    assert block["title"] == "Comment pin in a document margin" and "CommentPin" in block["keywords"]
    assert block["examples"][0]["code"] == (COMP / "packages/lab/blocks/CommentPinInMargin.tsx").read_text()[:4000]


def test_the_palettes_are_astryxs_own_colours():
    by = {t["name"]: t for t in THEMES["themes"]}
    assert set(by) == {"butter", "chocolate", "gothic", "matcha", "neutral", "stone", "y2k"}
    assert by["gothic"]["mode"] == "dark-only" and by["chocolate"]["families"] == []
    neutral = next(f for f in by["matcha"]["families"] if f["id"] == "neutral")
    original = (COMP / "packages/themes/matcha/src/matchaPalettes.generated.ts").read_text()
    assert dict(map(tuple, neutral["light"]))[40] == "#707e46" and '"40": "#707e46"' in original
    for t in THEMES["themes"]:
        for f in t["families"]:
            for _, colour in f["light"] + f["dark"]:
                assert re.fullmatch(r"#[0-9a-f]{6,8}", colour, re.I)


def test_the_generator_loads_doc_files_as_data_only():
    gen = (ROOT / "scripts" / "gen_astryx.mjs").read_text()
    assert "if (!isData(text)) { skipped.push(rel); continue; }" in gen
    made = json.loads((VENDOR / "GENERATED.json").read_text())
    assert made["skipped"] == ["packages/lab/src/DialogHeroHeader/DialogHeroHeader.doc.mjs"]


def test_the_card_and_the_catalog():
    spec = CATALOG["astryx"]
    assert spec["native"] == "astryx" and "components/astryx/" in spec["licence_note"]
    for needle in ("PLUG_NATIVE.astryx = {", "function axBrief(d)", "ax(objId, act, a) { return axAct(objId, act, a); }",
                   "Copy for an agent", "Copy as CSS variables", "obj.plugOutput = d ? axBrief(d) : '';"):
        assert needle in JS, needle
    # Nothing the docs say is put into the page as markup: every field goes through escHtml.
    html = JS[JS.index("function axListHtml(obj, full)"):JS.index("function axCss(t, mode)")]
    for safe in ("escHtml(d.description)", "escHtml(p.text)", "escHtml(p.type)", "escHtml(d.examples[0].code)",
                 "escHtml(t.description)", "escHtml(p.description || p.dense)"):
        assert safe in html, safe
