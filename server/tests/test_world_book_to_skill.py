"""Tests for Book to Skill · assimilated (virgiliojr94/book-to-skill, MIT).

Covers:
1. Full upstream source copy, attribution (NOTICE.md, SOURCE.json, ASSIMILIS.md, BOOK-TO-SKILL-LICENSE),
   and byte-for-byte identity between `components/book-to-skill/` and `webui/api/book_to_skill/upstream/`.
2. Reproducible asset generator (`gen_book_to_skill.mjs --check`), scoped `.bts-app` CSS, `window.BookToSkillUI`,
   canvas card (`PLUG_NATIVE.book_to_skill`), standalone `/book-to-skill`, and live `BroadcastChannel` sync.
3. Real upstream Python engine via `world_book_to_skill.handle(...)`:
   - Unicode sanitization (stripping invisible bidi/zero-width injection characters)
   - Multi-chapter Markdown/HTML, synthetic DOCX, and synthetic EPUB extraction
   - Mode 2 Analyze Only, Mode 1 Full Conversion, Mode 3 From Prior Analysis, Mode 4 Update / Fold-in
   - Real upstream 6-host validation (`claude`, `copilot`, `amp`, `hermes`, `openclaw`, `opencode`)
   - Real upstream `scan_generated_skill.py` security & authority scan
   - File inspection (`skill_detail`), editing + path-traversal rejection (`skill_save_file`),
     installation into `$HERMES_HOME/skills` (`ASSIMILIS_HERMES_SKILLS_DIR`), zip bundle export, and deletion.
4. HTTP routing in `routes.py` (`GET /book-to-skill`, `POST /api/world/book_to_skill`).
"""

from __future__ import annotations

import base64
import filecmp
import io
import json
import shutil
import subprocess
import zipfile
from pathlib import Path

import pytest

WEBUI = Path(__file__).resolve().parents[1]
REPO = WEBUI.parent
COMPS = REPO / "components" / "book-to-skill"
UPSTREAM_MIRROR = WEBUI / "api" / "book_to_skill" / "upstream"
VENDOR = WEBUI / "static" / "vendor" / "book-to-skill"
NODE = shutil.which("node")
needs_node = pytest.mark.skipif(not NODE, reason="Node.js required for JS/generator checks")


def _make_minimal_docx(paragraphs: list[str]) -> bytes:
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        'Target="word/document.xml"/>'
        "</Relationships>"
    )
    p_xml = "".join(f"<w:p><w:r><w:t>{p}</w:t></w:r></w:p>" for p in paragraphs)
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{p_xml}</w:body>"
        "</w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("word/document.xml", doc_xml)
    return buf.getvalue()


def _make_minimal_epub(title: str, chapter_html: str) -> bytes:
    container = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
        "<rootfiles>"
        '<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>'
        "</rootfiles>"
        "</container>"
    )
    opf = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="BookId" version="2.0">'
        f'<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>{title}</dc:title></metadata>'
        "<manifest>"
        '<item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>'
        "</manifest>"
        "<spine><itemref idref=\"ch1\"/></spine>"
        "</package>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_STORED) as zf:
        zf.writestr("mimetype", "application/epub+zip")
        zf.writestr("META-INF/container.xml", container)
        zf.writestr("OEBPS/content.opf", opf)
        zf.writestr("OEBPS/ch1.xhtml", chapter_html)
    return buf.getvalue()


def test_source_copy_attribution_and_byte_identity():
    assert COMPS.is_dir()
    for rel in (
        "SOURCE.json",
        "ASSIMILIS.md",
        "LICENSE.md",
        "SKILL.md",
        "scripts/extract.py",
        "book_to_skill/__init__.py",
        "tools/validate_skill.py",
        "tools/scan_generated_skill.py",
    ):
        assert (COMPS / rel).is_file(), f"Missing components/book-to-skill/{rel}"

    source = json.loads((COMPS / "SOURCE.json").read_text(encoding="utf-8"))
    assert "book-to-skill" in source["repo"]
    assert source["licence"] == "MIT"

    assert (WEBUI / "static" / "third_party" / "BOOK-TO-SKILL-LICENSE").is_file()
    notice = (REPO / "NOTICE.md").read_text(encoding="utf-8")
    assert "book-to-skill" in notice and "MIT" in notice

    catalog = json.loads((WEBUI / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
    plug = next(p for p in catalog["plugins"] if p["id"] == "book-to-skill")
    assert plug["native"] == "book_to_skill"
    assert plug["comes_in"] == "code"
    assert plug["licence"] == "MIT"
    assert plug["connect"]["gui"] == "../book-to-skill"

    # Byte-for-byte identity between components/book-to-skill and webui/api/book_to_skill/upstream
    upstream_rel_files = (
        list((UPSTREAM_MIRROR / "book_to_skill").rglob("*.py"))
        + [
            UPSTREAM_MIRROR / "scripts" / "extract.py",
            UPSTREAM_MIRROR / "tools" / "validate_skill.py",
            UPSTREAM_MIRROR / "tools" / "scan_generated_skill.py",
            UPSTREAM_MIRROR / "tools" / "discovery_tax.py",
            UPSTREAM_MIRROR / "SKILL.md",
            UPSTREAM_MIRROR / "LICENSE.md",
        ]
    )
    assert len(upstream_rel_files) >= 15
    for dst in upstream_rel_files:
        rel = dst.relative_to(UPSTREAM_MIRROR)
        src = COMPS / rel
        assert src.is_file(), f"Missing original file {src}"
        assert filecmp.cmp(src, dst, shallow=False), f"Upstream mirror diverged: {rel}"


@needs_node
def test_generator_assets_tokens_and_exports():
    res = subprocess.run(
        [NODE, str(WEBUI / "scripts" / "gen_book_to_skill.mjs"), "--check"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, res.stdout + res.stderr

    css = (VENDOR / "book-to-skill.css").read_text(encoding="utf-8")
    scoped = (VENDOR / "book-to-skill-scoped.css").read_text(encoding="utf-8")
    assert ".bts-app" in css
    assert ".bts-header" in css
    assert ".bts-app" in scoped
    assert (VENDOR / "assets" / "logo.png").is_file()
    assert (VENDOR / "assets" / "booklin.png").is_file()

    for js_file in (
        VENDOR / "book-to-skill.js",
        WEBUI / "static" / "book-to-skill-app.js",
        WEBUI / "static" / "assimilis-notes.js",
    ):
        chk = subprocess.run([NODE, "--check", str(js_file)], capture_output=True, text=True, check=False)
        assert chk.returncode == 0, f"{js_file.name}: {chk.stderr}"

    vm_res = subprocess.run(
        [
            NODE,
            "-e",
            f"const ui = require({json.dumps(str(VENDOR / 'book-to-skill.js'))}); "
            "console.log(JSON.stringify({version: ui.version, modes: ui.modes.length, lenses: ui.lenses.length, exts: ui.supportedExtensions.length}));",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    info = json.loads(vm_res.stdout)
    assert info["version"] == "1.4.0"
    assert info["modes"] == 4
    assert info["lenses"] == 6
    assert info["exts"] >= 10


def test_canvas_and_standalone_sync_wiring():
    notes_js = (WEBUI / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
    app_js = (WEBUI / "static" / "book-to-skill-app.js").read_text(encoding="utf-8")
    bts_html = (WEBUI / "static" / "book-to-skill.html").read_text(encoding="utf-8")

    assert "PLUG_NATIVE.book_to_skill" in notes_js
    assert 'class="bts-app"' in notes_js
    assert "btsToggleEmbed" in notes_js
    assert "btsAnalyze" in notes_js
    assert "btsConvert" in notes_js
    assert "btsInstall" in notes_js
    assert "BroadcastChannel('assimilis-book-to-skill')" in notes_js

    bts_slice = notes_js[notes_js.index("function btsCardHtml") : notes_js.index("PLUG_NATIVE.book_to_skill")]
    assert "Where it runs" not in bts_slice
    assert "Run your own" not in bts_slice

    assert "BroadcastChannel('assimilis-book-to-skill')" in app_js
    assert "api/world/book_to_skill" in app_js

    assert "vendor/book-to-skill/book-to-skill.css" in bts_html
    assert "vendor/book-to-skill/book-to-skill.js" in bts_html
    assert "book-to-skill-app.js" in bts_html


@pytest.fixture()
def bts_mod(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_BOOK_SKILL_DIR", str(tmp_path / "book_skill_store"))
    monkeypatch.setenv("ASSIMILIS_HERMES_SKILLS_DIR", str(tmp_path / "hermes_skills"))
    from api import world_book_to_skill
    return world_book_to_skill


def test_backend_extract_sanitize_analyze_convert_validate_install_zip(bts_mod, tmp_path):
    st, code = bts_mod.handle({"op": "state"})
    assert code == 200
    assert st["version"] == "1.4.0"
    assert len(st["lenses"]) == 6
    assert {l["id"] for l in st["lenses"]} == {"claude", "copilot", "amp", "hermes", "openclaw", "opencode"}
    assert isinstance(st["dependencies"], list) and len(st["dependencies"]) >= 2

    # 1. Extract multi-chapter Markdown with invisible Unicode injection (\u200b, \u202e, \u2060)
    md_doc = (
        "# Chapter 1: Systems Thinking\n\n"
        "- Measure bottlenecks before optimizing local\u200b steps.\n"
        "- Never optimize an unmeasured\u202e subsystem before profiling\u2060.\n"
        "Bottleneck: The single constraint governing end-to-end throughput.\n\n"
        "# Chapter 2: Feedback Loops\n\n"
        "1. First verify boundary conditions and latency budgets.\n"
        "2. Avoid hidden global state across concurrent workers.\n"
    )
    ext_res, code = bts_mod.handle(
        {"op": "extract", "filename": "systems-book.md", "content_text": md_doc, "book_type": "technical", "title": "Systems Engineering"}
    )
    assert code == 200
    job = ext_res["job"]
    assert job["job_id"].startswith("job-")
    assert job["sha256"]
    assert "invisible Unicode" in job["logs"]
    extracted_txt = (tmp_path / "book_skill_store" / "jobs" / job["job_id"] / "full_text.txt").read_text(encoding="utf-8")
    assert "\u200b" not in extracted_txt
    assert "\u202e" not in extracted_txt
    assert "\u2060" not in extracted_txt
    assert len(job["chapter_summaries"]) >= 2

    # 2. Mode 2: Analyze Only (no skill directory created yet)
    ana_res, code = bts_mod.handle(
        {"op": "analyze", "job_id": job["job_id"], "focus_notes": "Focus on throughput and concurrency"}
    )
    assert code == 200
    assert "Named Frameworks" in ana_res["analysis"]
    assert "Actionable Principles" in ana_res["analysis"]

    # 3. Mode 1: Full Conversion + 6-lens Validation + Security Scan
    conv_res, code = bts_mod.handle(
        {"op": "convert", "mode": "full", "job_id": job["job_id"], "slug": "systems-engineering"}
    )
    assert code == 200
    skill = conv_res["skill"]
    assert skill["slug"] == "systems-engineering"
    assert skill["validation"]["ok"] is True, skill["validation"]
    for lens_id, lens_res in skill["validation"]["lenses"].items():
        assert lens_res["ok"] is True, f"{lens_id} failed: {lens_res}"
    assert skill["security_scan"]["ok"] is True
    assert skill["security_scan"]["clean"] is True
    assert "SKILL.md" in skill["files"]
    assert "glossary.md" in skill["files"]
    assert "patterns.md" in skill["files"]
    assert "cheatsheet.md" in skill["files"]
    assert skill["chapter_count"] >= 2

    # 4. skill_detail & skill_save_file (including path traversal rejection)
    det_res, code = bts_mod.handle({"op": "skill_detail", "slug": "systems-engineering"})
    assert code == 200
    assert any(f["path"] == "SKILL.md" for f in det_res["files"])

    bad_res, code = bts_mod.handle(
        {"op": "skill_save_file", "slug": "systems-engineering", "path": "../../evil.md", "content": "nope"}
    )
    assert code == 400 and "Invalid" in bad_res["error"]

    save_res, code = bts_mod.handle(
        {
            "op": "skill_save_file",
            "slug": "systems-engineering",
            "path": "cheatsheet.md",
            "content": "# Quick Reference\n\n- Measure twice.\n",
        }
    )
    assert code == 200 and save_res["skill"]["validation"]["ok"] is True

    # 5. Mode 4: Update / Fold-in new edition
    upd_doc = "# Chapter 3: Queueing Theory\n\n- Keep utilization below saturation threshold to bound tail latency.\n"
    upd_res, code = bts_mod.handle(
        {
            "op": "convert",
            "mode": "update",
            "target_slug": "systems-engineering",
            "filename": "appendix.md",
            "content_text": upd_doc,
        }
    )
    assert code == 200
    assert upd_res["skill"]["chapter_count"] >= 3
    assert upd_res["skill"]["validation"]["ok"] is True

    # 6. Install into temp HERMES_SKILLS_DIR & export zip bundle
    inst_res, code = bts_mod.handle({"op": "install", "slug": "systems-engineering"})
    assert code == 200 and inst_res["installed"] is True
    installed_skill_md = tmp_path / "hermes_skills" / "systems-engineering" / "SKILL.md"
    assert installed_skill_md.is_file()

    zip_res, code = bts_mod.handle({"op": "export_bundle", "slug": "systems-engineering"})
    assert code == 200
    raw_zip = base64.b64decode(zip_res["content_base64"])
    with zipfile.ZipFile(io.BytesIO(raw_zip)) as zf:
        names = zf.namelist()
        assert "systems-engineering/SKILL.md" in names
        assert "systems-engineering/glossary.md" in names

    # 7. Mode 3: From Prior Analysis (using analysis text directly without job_id)
    m3_res, code = bts_mod.handle(
        {
            "op": "convert",
            "mode": "from_analysis",
            "title": "Clean Architecture",
            "analysis_text": ana_res["analysis"],
        }
    )
    assert code == 200
    assert m3_res["skill"]["slug"] == "clean-architecture"
    assert m3_res["skill"]["validation"]["ok"] is True

    # 8. Delete skill & job
    del_res, code = bts_mod.handle({"op": "delete_skill", "slug": "clean-architecture"})
    assert code == 200
    assert all(s["slug"] != "clean-architecture" for s in del_res["state"]["skills"])


def test_backend_extracts_synthetic_docx_epub_and_html(bts_mod):
    docx_bytes = _make_minimal_docx(
        [
            "Chapter 1: Foundations",
            "First measure baseline throughput before tuning cache sizes.",
            "Chapter 2: Resilience",
            "Avoid cascading retries without jittered exponential backoff.",
        ]
    )
    docx_res, code = bts_mod.handle(
        {
            "op": "extract",
            "filename": "guide.docx",
            "content_base64": base64.b64encode(docx_bytes).decode("ascii"),
        }
    )
    assert code == 200, docx_res
    assert docx_res["job"]["words"] >= 10
    assert "docx" in docx_res["job"]["extraction_method"]

    epub_bytes = _make_minimal_epub(
        "Field Manual",
        "<html><body><h1>Chapter 1: Triage</h1><p>Check health probes and error budgets first.</p></body></html>",
    )
    epub_res, code = bts_mod.handle(
        {
            "op": "extract",
            "filename": "manual.epub",
            "content_base64": base64.b64encode(epub_bytes).decode("ascii"),
        }
    )
    assert code == 200, epub_res
    assert epub_res["job"]["words"] >= 6
    assert epub_res["job"]["format"] == "epub"
    assert epub_res["job"]["extraction_method"] in ("zipfile", "ebooklib")

    html_res, code = bts_mod.handle(
        {
            "op": "extract",
            "filename": "notes.html",
            "content_text": "<html><body><h1>Rule 1</h1><p>Use deterministic builds and strict checksums.</p></body></html>",
        }
    )
    assert code == 200, html_res
    assert html_res["job"]["words"] >= 6


def test_routes_wiring():
    routes_src = (WEBUI / "api" / "routes.py").read_text(encoding="utf-8")
    assert '"/book-to-skill"' in routes_src
    assert '"/book-to-skill.html"' in routes_src
    assert '"/api/world/book_to_skill"' in routes_src
    assert "world_book_to_skill.handle" in routes_src
