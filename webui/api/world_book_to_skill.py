"""Book-to-Skill Converter (book-to-skill · assimilated).

POST /api/world/book_to_skill {op: ...}

Runs the real MIT-licensed upstream book_to_skill extraction, Unicode
sanitization, chapter/structure detection, multi-host Agent Skills validator
(Claude Code, GitHub Copilot CLI, Amp, Hermes Agent, OpenClaw, OpenCode), and
security/authority scanner directly inside Assimilis, paired with Hermes LLM
knowledge synthesis (or deterministic structural distillation when offline).

Ops:
  state            Full workspace state (deps, jobs, generated skills, modes, lenses)
  extract          Extract & sanitize uploaded/pasted document via upstream extract_single_file
  analyze          Mode 2 (Analyze Only): structured extraction report without generating files
  convert          Mode 1 (Full), Mode 3 (From Prior Analysis), or Mode 4 (Update / Fold-in)
  skill_detail     Return all files in a generated skill folder (SKILL.md, chapters/, etc.)
  skill_save_file  Save edited Markdown content inside a skill folder and re-validate/re-scan
  validate         Run upstream validate_skill.py (all 6 lenses) + scan_generated_skill.py
  install          Install a scanned generated skill into Hermes skills directory ($HERMES_HOME/skills)
  export_bundle    Return a zip archive (base64) of all generated skill files
  delete_skill     Delete a generated skill directory from Assimilis store
  delete_job       Delete an extraction job
"""

from __future__ import annotations

import base64
import contextlib
import io
import json
import os
import re
import shutil
import threading
import time
import uuid
import zipfile
from pathlib import Path
from typing import Any, Callable

from api import book_to_skill as bts

MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB max upload per document
MAX_TEXT_CHARS = 4_000_000
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+){0,30}$")
RESERVED_NAME_WORDS = {"anthropic", "claude"}

_lock = threading.Lock()


class BookToSkillError(ValueError):
    pass


def _data_root() -> Path:
    override = os.environ.get("ASSIMILIS_BOOK_SKILL_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-book-to-skill"


def _jobs_dir() -> Path:
    p = _data_root() / "jobs"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _skills_dir() -> Path:
    p = _data_root() / "skills"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _index_file() -> Path:
    _data_root().mkdir(parents=True, exist_ok=True)
    return _data_root() / "index.json"


def _hermes_skills_root() -> Path:
    override = os.environ.get("ASSIMILIS_HERMES_SKILLS_DIR")
    if override:
        return Path(override)
    hermes_home = os.environ.get("HERMES_HOME")
    if hermes_home:
        return Path(hermes_home).expanduser() / "skills"
    return Path.home() / ".hermes" / "skills"


def _read_index() -> dict[str, Any]:
    path = _index_file()
    if not path.is_file():
        return {"jobs": {}, "skills": {}}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            data.setdefault("jobs", {})
            data.setdefault("skills", {})
            return data
    except Exception:
        pass
    return {"jobs": {}, "skills": {}}


def _write_index(data: dict[str, Any]) -> None:
    path = _index_file()
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def _slugify(raw: str, fallback: str = "book-skill") -> str:
    s = re.sub(r"[^a-z0-9]+", "-", str(raw or "").lower()).strip("-")
    parts = [p for p in s.split("-") if p and p not in RESERVED_NAME_WORDS]
    s = "-".join(parts)[:64].strip("-")
    if not s or not SLUG_RE.match(s):
        return fallback
    return s


def _safe_filename(name: str, default: str = "document.txt") -> str:
    base = Path(str(name or default)).name
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    if not cleaned:
        return default
    if "." not in cleaned:
        cleaned += ".txt"
    return cleaned[:120]


def _run_validation_and_scan(skill_dir: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    skill_md = skill_dir / "SKILL.md"
    lenses_report: dict[str, Any] = {}
    total_errors = 0
    total_warnings = 0
    for lens_id, meta in bts.VALIDATE_LENSES.items():
        errors, warns = bts.validate_audit(skill_md, lens=lens_id)
        lenses_report[lens_id] = {
            "label": meta["label"],
            "ok": len(errors) == 0,
            "errors": errors,
            "warnings": warns,
        }
        total_errors += len(errors)
        total_warnings += len(warns)

    validation = {
        "ok": total_errors == 0,
        "error_count": total_errors,
        "warning_count": total_warnings,
        "lenses": lenses_report,
    }

    try:
        findings = bts.scan_generated_skill(skill_dir)
        unscanned = bts.unscanned_markdown(skill_dir)
        security_scan = {
            "ok": True,
            "clean": len(findings) == 0,
            "finding_count": len(findings),
            "findings": [
                {
                    "path": f.path,
                    "line": f.line,
                    "rule_id": f.rule_id,
                    "message": f.message,
                }
                for f in findings
            ],
            "unscanned": unscanned,
        }
    except bts.ScanError as exc:
        security_scan = {
            "ok": False,
            "clean": False,
            "finding_count": 1,
            "findings": [{"path": "", "line": 0, "rule_id": "scan.error", "message": str(exc)}],
            "unscanned": [],
        }

    return validation, security_scan


def _extract_to_job(
    *,
    filename: str,
    raw_bytes: bytes,
    book_type: str = "text",
    title: str = "",
) -> dict[str, Any]:
    if not raw_bytes:
        raise BookToSkillError("Provide a document file or paste document text to extract")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise BookToSkillError(f"Document exceeds {MAX_UPLOAD_BYTES // (1024 * 1024)} MB upload limit")

    mode = "technical" if str(book_type or "").lower() == "technical" else "text"
    safe_name = _safe_filename(filename)
    ext = Path(safe_name).suffix.lower()
    if ext not in bts.config.SUPPORTED_EXTENSIONS:
        raise BookToSkillError(
            f"Unsupported extension '{ext}'. Supported formats: {bts.config.supported_formats_message()}"
        )

    job_id = f"job-{uuid.uuid4().hex[:10]}"
    job_dir = _jobs_dir() / job_id
    input_dir = job_dir / "input"
    input_dir.mkdir(parents=True, exist_ok=True)
    input_path = input_dir / safe_name
    input_path.write_bytes(raw_bytes)

    buf_out = io.StringIO()
    buf_err = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf_out), contextlib.redirect_stderr(buf_err):
            res = bts.extract_single_file(input_path, extraction_mode=mode, install_mode="no")
    except bts.ExtractionError as exc:
        shutil.rmtree(job_dir, ignore_errors=True)
        raise BookToSkillError(str(exc)) from exc
    except Exception as exc:
        shutil.rmtree(job_dir, ignore_errors=True)
        raise BookToSkillError(f"Extraction failed: {exc}") from exc

    text = res.get("text") or ""
    if len(text) > MAX_TEXT_CHARS:
        text = text[:MAX_TEXT_CHARS]
    chapters = bts.split_extracted_chapters(text, res)
    (job_dir / "full_text.txt").write_text(text, encoding="utf-8", newline="\n")

    chapter_summaries = [
        {
            "index": ch["index"],
            "title": ch["title"],
            "start_line": ch["start_line"],
            "end_line": ch["end_line"],
            "words": ch["words"],
            "estimated_tokens": ch["estimated_tokens"],
            "preview": ch["text"][:420],
        }
        for ch in chapters
    ]
    (job_dir / "chapters.json").write_text(json.dumps(chapters, indent=2, ensure_ascii=False), encoding="utf-8")

    meta_payload = {
        k: v
        for k, v in res.items()
        if k != "text"
    }
    meta_payload["job_id"] = job_id
    meta_payload["title"] = str(title or Path(safe_name).stem).strip() or Path(safe_name).stem
    meta_payload["extraction_mode"] = mode
    meta_payload["created_at"] = time.time()
    meta_payload["chapter_summaries"] = chapter_summaries
    meta_payload["logs"] = (buf_out.getvalue() + "\n" + buf_err.getvalue()).strip()[:4000]
    (job_dir / "metadata.json").write_text(json.dumps(meta_payload, indent=2, ensure_ascii=False), encoding="utf-8")

    with _lock:
        idx = _read_index()
        idx["jobs"][job_id] = meta_payload
        _write_index(idx)
    return meta_payload


def _load_job(job_id: str) -> tuple[dict[str, Any], str, list[dict[str, Any]]]:
    jid = str(job_id or "").strip()
    if not jid or not re.match(r"^job-[a-f0-9]{10}$", jid):
        raise BookToSkillError("Select a valid extraction job")
    job_dir = _jobs_dir() / jid
    meta_path = job_dir / "metadata.json"
    text_path = job_dir / "full_text.txt"
    ch_path = job_dir / "chapters.json"
    if not meta_path.is_file() or not text_path.is_file():
        raise BookToSkillError("Extraction job files were not found")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    text = text_path.read_text(encoding="utf-8")
    chapters = json.loads(ch_path.read_text(encoding="utf-8")) if ch_path.is_file() else []
    return meta, text, chapters


def _heuristic_extract_signals(text: str, title: str, chapters: list[dict[str, Any]]) -> dict[str, Any]:
    """Extract grounded structural signals (headings, imperative rules, definitions, anti-patterns) offline."""
    principles: list[str] = []
    anti_patterns: list[str] = []
    techniques: list[str] = []
    glossary: list[tuple[str, str]] = []

    for line in text.splitlines():
        clean = line.strip()
        if not clean or len(clean) > 220:
            continue
        low = clean.lower()
        if re.match(r"^(?:[-*•]|\d+\.)\s+", clean):
            item = re.sub(r"^(?:[-*•]|\d+\.)\s+", "", clean).strip()
            if any(k in low for k in ("avoid", "never", "don't", "do not", "anti-pattern", "pitfall", "mistake")):
                if item not in anti_patterns and len(anti_patterns) < 12:
                    anti_patterns.append(item)
            elif any(k in low for k in ("step", "first", "then", "check", "verify", "use ", "measure", "write", "run ")):
                if item not in techniques and len(techniques) < 12:
                    techniques.append(item)
            elif len(principles) < 12 and len(item) >= 18:
                principles.append(item)
        elif ":" in clean and not clean.startswith("http"):
            head, _, tail = clean.partition(":")
            head_s = head.strip("#* `")
            tail_s = tail.strip()
            if 2 <= len(head_s) <= 45 and 12 <= len(tail_s) <= 180 and len(glossary) < 16:
                glossary.append((head_s, tail_s))

    if not principles:
        for ch in chapters[:6]:
            first_para = next((p.strip() for p in ch["text"].split("\n\n") if len(p.strip()) > 30), "")
            if first_para:
                principles.append(f"{ch['title']}: {first_para[:180]}")

    if not techniques:
        for ch in chapters[:5]:
            techniques.append(f"Apply **{ch['title']}** checkpoints before finalizing outputs.")

    if not anti_patterns:
        anti_patterns.append(f"Applying concepts from {title} as vague summaries instead of concrete decision criteria.")

    return {
        "principles": principles,
        "techniques": techniques,
        "anti_patterns": anti_patterns,
        "glossary": glossary,
    }


def _short_description(title: str) -> str:
    clean_title = re.sub(r"\s+", " ", str(title or "book").strip())
    base = f"Applied frameworks and rules from {clean_title}"
    if len(base) <= 58:
        return base
    avail = max(12, 58 - len("Frameworks from "))
    return f"Frameworks from {clean_title[:avail].rstrip()}."


def _sanitize_md(content: str) -> str:
    cleaned, _ = bts.sanitize_extracted_text(content)
    return cleaned.replace("\r\n", "\n")


def _build_analysis_report(
    meta: dict[str, Any],
    text: str,
    chapters: list[dict[str, Any]],
    focus_notes: str = "",
    llm: Callable[[str, str], str] | None = None,
) -> tuple[str, str]:
    title = meta.get("title") or meta.get("filename") or "Source Document"
    signals = _heuristic_extract_signals(text, title, chapters)

    if llm is not None:
        excerpt_parts = []
        for ch in chapters[:8]:
            excerpt_parts.append(f"## {ch['title']}\n{ch['text'][:1800]}")
        digest = "\n\n".join(excerpt_parts)[:14000] or text[:14000]
        system = (
            "You are book-to-skill (Mode 2: Analyze Only). Extract actionable structure — "
            "NOT a book summary. Follow these five sections precisely: "
            "1. Named Frameworks, 2. Actionable Principles, 3. Step-by-Step Techniques, "
            "4. Anti-Patterns, 5. Voice & Reasoning Calibration. Keep exact terminology from the source."
        )
        user = (
            f"Document title: {title}\n"
            f"Source file: {meta.get('filename')}\n"
            f"Mode: {meta.get('extraction_mode')} | Words: {meta.get('words')} | Chapters: {len(chapters)}\n"
            + (f"Focus / audience notes: {focus_notes}\n\n" if focus_notes else "\n")
            + f"--- EXTRACTED CHAPTER EXCERPTS ---\n{digest}"
        )
        try:
            ans = _sanitize_md(str(llm(system, user) or "").strip())
            if len(ans) > 120:
                return ans, "llm"
        except Exception:
            pass

    lines = [
        f"# Analysis Report — {title}",
        "",
        f"- **Source**: `{meta.get('filename')}` (`{meta.get('extraction_method')}`, sha256 `{str(meta.get('sha256') or '')[:12]}`)",
        f"- **Scale**: {meta.get('words', 0):,} words · ~{meta.get('estimated_tokens', 0):,} tokens · {len(chapters)} section(s)",
    ]
    if focus_notes:
        lines.append(f"- **Focus**: {focus_notes}")
    lines += ["", "## 1. Named Frameworks & Structure", ""]
    for ch in chapters[:12]:
        lines.append(f"- **{ch['title']}** ({ch['words']} words)")
    lines += ["", "## 2. Actionable Principles", ""]
    for p in signals["principles"][:8]:
        lines.append(f"- {p}")
    lines += ["", "## 3. Step-by-Step Techniques", ""]
    for t in signals["techniques"][:8]:
        lines.append(f"- {t}")
    lines += ["", "## 4. Anti-Patterns", ""]
    for a in signals["anti_patterns"][:8]:
        lines.append(f"- {a}")
    if signals["glossary"]:
        lines += ["", "## 5. Key Terms & Definitions", ""]
        for term, defn in signals["glossary"][:10]:
            lines.append(f"- **{term}**: {defn}")
    return _sanitize_md("\n".join(lines)), "heuristic"


def _slug_for_chapter(index: int, title: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", str(title or "").lower()).strip("-")[:42]
    return f"ch{index:02d}-{s or f'section-{index}'}.md"


def _synthesize_skill_files(
    *,
    slug: str,
    title: str,
    meta: dict[str, Any] | None,
    chapters: list[dict[str, Any]],
    analysis_text: str = "",
    focus_notes: str = "",
    existing_dir: Path | None = None,
    llm: Callable[[str, str], str] | None = None,
) -> tuple[dict[str, str], str]:
    """Generate complete Agent Skill files (SKILL.md, chapters/*.md, glossary.md, patterns.md, cheatsheet.md)."""
    full_corpus = "\n\n".join(ch["text"] for ch in chapters) if chapters else analysis_text
    signals = _heuristic_extract_signals(full_corpus, title, chapters)

    llm_used = "heuristic"
    core_sections_md = ""
    if llm is not None:
        digest = (
            analysis_text[:8000]
            if analysis_text
            else "\n\n".join(f"### {ch['title']}\n{ch['text'][:1200]}" for ch in chapters[:8])[:12000]
        )
        system = (
            "You are book-to-skill (Full Conversion). Write high-signal Agent Skill content: "
            "Decision Rules, Core Frameworks, Step-by-Step Application Workflows, Anti-Patterns, and Output Checklist. "
            "Do NOT write a YAML frontmatter block (it will be prepended). Do NOT include HTML system tags or tool override phrases."
        )
        user = (
            f"Skill slug: {slug}\nTitle: {title}\n"
            + (f"Focus: {focus_notes}\n" if focus_notes else "")
            + f"\nChapters: {', '.join(ch['title'] for ch in chapters[:15])}\n\n"
            + f"Source material:\n{digest}"
        )
        try:
            generated = _sanitize_md(str(llm(system, user) or "").strip())
            # Strip accidental frontmatter if LLM included one
            if generated.startswith("---"):
                end_idx = generated.find("\n---", 3)
                if end_idx != -1:
                    generated = generated[end_idx + 4 :].lstrip()
            if len(generated) > 160:
                core_sections_md = "\n".join(generated.splitlines()[:280])
                llm_used = "llm"
        except Exception:
            pass

    if not core_sections_md:
        blocks = [
            f"# {title}",
            "",
            "Actionable frameworks, decision rules, and workflows distilled via **book-to-skill** for on-demand agent execution.",
            "",
            "## When to Apply",
            "",
            f"- Designing, reviewing, or debugging decisions covered by *{title}*",
            "- Auditing work against explicit principles and documented anti-patterns",
            f"- Navigating detailed chapter references under `chapters/` on demand",
            "",
            "## Core Principles",
            "",
        ]
        for p in signals["principles"][:8]:
            blocks.append(f"- {p}")
        blocks += ["", "## Techniques & Execution Steps", ""]
        for i, t in enumerate(signals["techniques"][:8], start=1):
            blocks.append(f"{i}. {t}")
        blocks += ["", "## Anti-Patterns to Avoid", ""]
        for a in signals["anti_patterns"][:8]:
            blocks.append(f"- {a}")
        if analysis_text:
            blocks += ["", "## Synthesized Notes", ""]
            for ln in analysis_text.splitlines()[:40]:
                if not ln.startswith("---"):
                    blocks.append(ln)
        core_sections_md = "\n".join(blocks)

    files: dict[str, str] = {}
    existing_chapter_names: list[str] = []
    if existing_dir and (existing_dir / "chapters").is_dir():
        for p in sorted((existing_dir / "chapters").glob("*.md")):
            rel = f"chapters/{p.name}"
            files[rel] = p.read_text(encoding="utf-8")
            existing_chapter_names.append(rel)

    chapter_index_lines: list[str] = []
    offset = len(existing_chapter_names)
    for idx, ch in enumerate(chapters[:24], start=1):
        fname = _slug_for_chapter(offset + idx, ch["title"])
        rel = f"chapters/{fname}"
        ch_body = [
            f"# {ch['title']}",
            "",
            f"Words: {ch['words']} · Estimated tokens: {ch['estimated_tokens']}",
            "",
            "## Key Points & Extracted Text",
            "",
            ch["text"][:16000],
            "",
        ]
        files[rel] = _sanitize_md("\n".join(ch_body))
        chapter_index_lines.append(f"- [{ch['title']}]({rel}) ({ch['words']} words)")

    for rel in existing_chapter_names:
        chapter_index_lines.insert(0, f"- [{rel}]({rel}) (prior edition)")

    # Supporting files (glossary.md, patterns.md, cheatsheet.md)
    glossary_lines = [f"# Glossary — {title}", ""]
    if existing_dir and (existing_dir / "glossary.md").is_file():
        glossary_lines.append((existing_dir / "glossary.md").read_text(encoding="utf-8").strip())
        glossary_lines.append("")
        glossary_lines.append("## Folded-in Terms")
        glossary_lines.append("")
    if signals["glossary"]:
        for term, defn in signals["glossary"]:
            glossary_lines.append(f"- **{term}**: {defn}")
    else:
        for ch in chapters[:10]:
            glossary_lines.append(f"- **{ch['title']}**: Core domain section covering {ch['words']} words.")
    files["glossary.md"] = _sanitize_md("\n".join(glossary_lines) + "\n")

    patterns_lines = [f"# Design & Decision Patterns — {title}", ""]
    if existing_dir and (existing_dir / "patterns.md").is_file():
        patterns_lines.append((existing_dir / "patterns.md").read_text(encoding="utf-8").strip())
        patterns_lines.append("")
        patterns_lines.append("## Folded-in Patterns")
        patterns_lines.append("")
    patterns_lines.append("## Recommended Practices")
    patterns_lines.append("")
    for t in signals["techniques"]:
        patterns_lines.append(f"- {t}")
    patterns_lines.append("")
    patterns_lines.append("## Anti-Patterns")
    patterns_lines.append("")
    for a in signals["anti_patterns"]:
        patterns_lines.append(f"- {a}")
    files["patterns.md"] = _sanitize_md("\n".join(patterns_lines) + "\n")

    cheatsheet_lines = [f"# Quick Reference Cheatsheet — {title}", ""]
    for i, p in enumerate(signals["principles"][:10], start=1):
        cheatsheet_lines.append(f"{i}. {p}")
    cheatsheet_lines += ["", "## Pre-Flight Verification", ""]
    for a in signals["anti_patterns"][:5]:
        cheatsheet_lines.append(f"- [ ] Confirm none of: {a}")
    files["cheatsheet.md"] = _sanitize_md("\n".join(cheatsheet_lines) + "\n")

    desc = _short_description(title)
    safe_desc = desc.replace('"', "'")
    frontmatter = "\n".join(
        [
            "---",
            f"name: {slug}",
            f'description: "{safe_desc}"',
            "license: MIT",
            "---",
            "",
        ]
    )
    nav_footer = [
        "",
        "## Supporting References (Load on Demand)",
        "",
        "- [Quick Reference Cheatsheet](cheatsheet.md)",
        "- [Patterns & Anti-Patterns](patterns.md)",
        "- [Glossary](glossary.md)",
        "",
        "### Chapters",
        "",
        *(chapter_index_lines[:40] or ["- Extracted directly into rules above."]),
        "",
    ]
    full_skill = frontmatter + core_sections_md.strip() + "\n" + "\n".join(nav_footer)
    # Keep <= 480 lines so validator's 500-line soft performance threshold always passes
    skill_lines = full_skill.splitlines()[:480]
    files["SKILL.md"] = _sanitize_md("\n".join(skill_lines) + "\n")

    return files, llm_used


def _skill_summary(slug: str, skill_dir: Path, meta: dict[str, Any] | None = None) -> dict[str, Any]:
    files = sorted(
        p.relative_to(skill_dir).as_posix()
        for p in skill_dir.rglob("*.md")
        if p.is_file() and not p.is_symlink()
    )
    validation, scan = _run_validation_and_scan(skill_dir)
    installed_path = _hermes_skills_root() / slug
    info = dict(meta or {})
    skill_md_text = (skill_dir / "SKILL.md").read_text(encoding="utf-8") if (skill_dir / "SKILL.md").is_file() else ""
    return {
        "slug": slug,
        "title": info.get("title") or slug.replace("-", " ").title(),
        "source_filename": info.get("source_filename") or "",
        "book_type": info.get("book_type") or "text",
        "mode": info.get("mode") or "full",
        "engine": info.get("engine") or "heuristic",
        "created_at": info.get("created_at") or time.time(),
        "updated_at": info.get("updated_at") or time.time(),
        "file_count": len(files),
        "files": files,
        "chapter_count": len([f for f in files if f.startswith("chapters/")]),
        "chars": len(skill_md_text),
        "installed": installed_path.is_dir() and (installed_path / "SKILL.md").is_file(),
        "installed_path": str(installed_path),
        "validation": validation,
        "security_scan": scan,
    }


def _state_payload() -> dict[str, Any]:
    with _lock:
        idx = _read_index()
    jobs_list = sorted(idx.get("jobs", {}).values(), key=lambda j: j.get("created_at", 0), reverse=True)[:20]

    skills_out = []
    sdir = _skills_dir()
    known_meta = idx.get("skills", {})
    if sdir.is_dir():
        for entry in sorted(sdir.iterdir()):
            if entry.is_dir() and not entry.is_symlink() and (entry / "SKILL.md").is_file():
                skills_out.append(_skill_summary(entry.name, entry, known_meta.get(entry.name)))
    skills_out.sort(key=lambda s: s.get("updated_at", 0), reverse=True)

    return {
        "source": bts.GENERATED_INFO.get("source", {}),
        "version": "1.4.0",
        "supported_extensions": sorted(bts.config.SUPPORTED_EXTENSIONS),
        "dependencies": bts.dependency_status(),
        "lenses": [
            {"id": k, "label": v["label"]}
            for k, v in bts.VALIDATE_LENSES.items()
        ],
        "jobs": jobs_list,
        "skills": skills_out,
    }


def handle(body: dict[str, Any] | None, llm: Callable[[str, str], str] | None = None) -> tuple[dict[str, Any], int]:
    req = body if isinstance(body, dict) else {}
    op = str(req.get("op") or "state").strip().lower()
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**req, "app": "book_to_skill"})

    try:
        if op == "state":
            return _state_payload(), 200

        if op == "extract":
            b64 = req.get("content_base64")
            txt = req.get("content_text")
            if b64:
                try:
                    raw_bytes = base64.b64decode(str(b64), validate=True)
                except Exception as exc:
                    raise BookToSkillError(f"Invalid base64 document payload: {exc}") from exc
                fname = str(req.get("filename") or "uploaded.pdf")
            elif txt is not None:
                raw_bytes = str(txt).encode("utf-8")
                fname = str(req.get("filename") or "pasted-book.md")
            else:
                raise BookToSkillError("Upload a document file or paste text first")
            job = _extract_to_job(
                filename=fname,
                raw_bytes=raw_bytes,
                book_type=str(req.get("book_type") or "text"),
                title=str(req.get("title") or ""),
            )
            return {"job": job, "state": _state_payload()}, 200

        if op == "analyze":
            job_id = str(req.get("job_id") or "").strip()
            if not job_id:
                txt = req.get("content_text")
                b64 = req.get("content_base64")
                if not txt and not b64:
                    raise BookToSkillError("Select an extracted job or provide a document first")
                raw_bytes = base64.b64decode(str(b64), validate=True) if b64 else str(txt).encode("utf-8")
                fname = str(req.get("filename") or ("uploaded.pdf" if b64 else "pasted-book.md"))
                job = _extract_to_job(
                    filename=fname,
                    raw_bytes=raw_bytes,
                    book_type=str(req.get("book_type") or "text"),
                    title=str(req.get("title") or ""),
                )
                job_id = job["job_id"]
            meta, text, chapters = _load_job(job_id)
            report, engine = _build_analysis_report(
                meta,
                text,
                chapters,
                focus_notes=str(req.get("focus_notes") or ""),
                llm=llm,
            )
            meta["analysis_report"] = report
            meta["analysis_engine"] = engine
            meta["analyzed_at"] = time.time()
            (_jobs_dir() / job_id / "metadata.json").write_text(
                json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8"
            )
            with _lock:
                idx = _read_index()
                idx["jobs"][job_id] = meta
                _write_index(idx)
            return {"job_id": job_id, "analysis": report, "engine": engine, "job": meta}, 200

        if op == "convert":
            mode = str(req.get("mode") or "full").strip().lower()
            focus_notes = str(req.get("focus_notes") or "").strip()
            job_id = str(req.get("job_id") or "").strip()
            analysis_text = str(req.get("analysis_text") or "").strip()
            title = str(req.get("title") or "").strip()
            book_type = str(req.get("book_type") or "text").strip().lower()

            meta: dict[str, Any] | None = None
            chapters: list[dict[str, Any]] = []
            if job_id:
                meta, _text, chapters = _load_job(job_id)
                title = title or meta.get("title") or Path(meta.get("filename", "book")).stem
            elif req.get("content_base64") or req.get("content_text"):
                b64 = req.get("content_base64")
                raw_bytes = base64.b64decode(str(b64), validate=True) if b64 else str(req.get("content_text")).encode("utf-8")
                fname = str(req.get("filename") or ("uploaded.pdf" if b64 else "pasted-book.md"))
                meta = _extract_to_job(filename=fname, raw_bytes=raw_bytes, book_type=book_type, title=title)
                job_id = meta["job_id"]
                meta, _text, chapters = _load_job(job_id)
                title = title or meta.get("title") or Path(fname).stem
            elif mode == "from_analysis" and analysis_text:
                title = title or "Prior Analysis Skill"
                san_analysis, _ = bts.sanitize_extracted_text(analysis_text)
                struct = bts.detect_structure(san_analysis)
                chapters = bts.split_extracted_chapters(san_analysis, struct)
            else:
                raise BookToSkillError("Provide a document, extracted job, or prior analysis notes to convert")

            target_raw = req.get("target_slug") if mode == "update" else req.get("slug")
            slug = _slugify(target_raw or req.get("slug") or title, fallback=f"book-{uuid.uuid4().hex[:6]}")
            skill_dir = _skills_dir() / slug
            existing_dir = skill_dir if (mode == "update" and skill_dir.is_dir()) else None

            files, engine = _synthesize_skill_files(
                slug=slug,
                title=title,
                meta=meta,
                chapters=chapters,
                analysis_text=analysis_text or (meta.get("analysis_report", "") if meta else ""),
                focus_notes=focus_notes,
                existing_dir=existing_dir,
                llm=llm,
            )

            skill_dir.mkdir(parents=True, exist_ok=True)
            for rel, content in files.items():
                dest = (skill_dir / rel).resolve()
                if not str(dest).startswith(str(skill_dir.resolve())):
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_text(content, encoding="utf-8", newline="\n")

            now = time.time()
            skill_meta = {
                "slug": slug,
                "title": title,
                "source_filename": (meta or {}).get("filename", ""),
                "book_type": (meta or {}).get("extraction_mode", book_type),
                "mode": mode,
                "engine": engine,
                "created_at": now,
                "updated_at": now,
                "job_id": job_id,
            }
            with _lock:
                idx = _read_index()
                if slug in idx["skills"]:
                    skill_meta["created_at"] = idx["skills"][slug].get("created_at", now)
                idx["skills"][slug] = skill_meta
                _write_index(idx)

            summary = _skill_summary(slug, skill_dir, skill_meta)
            return {"skill": summary, "job_id": job_id, "state": _state_payload()}, 200

        if op == "skill_detail":
            slug = _slugify(req.get("slug") or "", fallback="")
            if not slug:
                raise BookToSkillError("Give a valid skill slug")
            skill_dir = _skills_dir() / slug
            if not skill_dir.is_dir() or not (skill_dir / "SKILL.md").is_file():
                raise BookToSkillError(f"Skill '{slug}' was not found")
            with _lock:
                idx = _read_index()
            summary = _skill_summary(slug, skill_dir, idx.get("skills", {}).get(slug))
            file_entries = []
            for rel in summary["files"]:
                fp = skill_dir / rel
                content = fp.read_text(encoding="utf-8")
                file_entries.append(
                    {
                        "path": rel,
                        "bytes": fp.stat().st_size,
                        "lines": len(content.splitlines()),
                        "content": content,
                    }
                )
            return {"skill": summary, "files": file_entries}, 200

        if op == "skill_save_file":
            slug = _slugify(req.get("slug") or "", fallback="")
            rel = str(req.get("path") or "").strip().lstrip("/")
            content = str(req.get("content") or "")
            if not slug or not rel.endswith(".md"):
                raise BookToSkillError("Give a valid skill slug and Markdown file path")
            skill_dir = (_skills_dir() / slug).resolve()
            dest = (skill_dir / rel).resolve()
            if not str(dest).startswith(str(skill_dir) + os.sep) or not skill_dir.is_dir():
                raise BookToSkillError("Invalid skill file path")
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(_sanitize_md(content), encoding="utf-8", newline="\n")
            with _lock:
                idx = _read_index()
                if slug in idx["skills"]:
                    idx["skills"][slug]["updated_at"] = time.time()
                    _write_index(idx)
                meta = idx.get("skills", {}).get(slug)
            return {"skill": _skill_summary(slug, skill_dir, meta)}, 200

        if op == "validate":
            slug = _slugify(req.get("slug") or "", fallback="")
            skill_dir = _skills_dir() / slug
            if not slug or not (skill_dir / "SKILL.md").is_file():
                raise BookToSkillError(f"Skill '{slug}' was not found")
            validation, security_scan = _run_validation_and_scan(skill_dir)
            return {"slug": slug, "validation": validation, "security_scan": security_scan}, 200

        if op == "install":
            slug = _slugify(req.get("slug") or "", fallback="")
            skill_dir = _skills_dir() / slug
            if not slug or not (skill_dir / "SKILL.md").is_file():
                raise BookToSkillError(f"Skill '{slug}' was not found")
            validation, security_scan = _run_validation_and_scan(skill_dir)
            if not security_scan["ok"]:
                raise BookToSkillError("Cannot install: generated skill security scan failed")
            if not validation["lenses"]["hermes"]["ok"]:
                raise BookToSkillError(
                    "Hermes validation error: " + "; ".join(validation["lenses"]["hermes"]["errors"])
                )
            dest_root = _hermes_skills_root()
            dest_root.mkdir(parents=True, exist_ok=True)
            dest = (dest_root / slug).resolve()
            if not str(dest).startswith(str(dest_root.resolve()) + os.sep):
                raise BookToSkillError("Invalid destination slug")
            if dest.is_symlink():
                raise BookToSkillError("Destination is a symlink; refusing overwrite")
            if dest.exists():
                shutil.rmtree(dest)
            shutil.copytree(skill_dir, dest, symlinks=False)
            return {
                "installed": True,
                "slug": slug,
                "destination": str(dest),
                "validation": validation,
                "security_scan": security_scan,
                "state": _state_payload(),
            }, 200

        if op == "export_bundle":
            slug = _slugify(req.get("slug") or "", fallback="")
            skill_dir = _skills_dir() / slug
            if not slug or not (skill_dir / "SKILL.md").is_file():
                raise BookToSkillError(f"Skill '{slug}' was not found")
            mem = io.BytesIO()
            with zipfile.ZipFile(mem, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
                for p in sorted(skill_dir.rglob("*.md")):
                    if p.is_file() and not p.is_symlink():
                        zf.write(p, arcname=f"{slug}/{p.relative_to(skill_dir).as_posix()}")
            return {
                "slug": slug,
                "filename": f"{slug}-skill.zip",
                "content_base64": base64.b64encode(mem.getvalue()).decode("ascii"),
            }, 200

        if op == "delete_skill":
            slug = _slugify(req.get("slug") or "", fallback="")
            skill_dir = _skills_dir() / slug
            if slug and skill_dir.is_dir():
                shutil.rmtree(skill_dir, ignore_errors=True)
            with _lock:
                idx = _read_index()
                idx["skills"].pop(slug, None)
                _write_index(idx)
            return {"deleted": slug, "state": _state_payload()}, 200

        if op == "delete_job":
            jid = str(req.get("job_id") or "").strip()
            if re.match(r"^job-[a-f0-9]{10}$", jid):
                shutil.rmtree(_jobs_dir() / jid, ignore_errors=True)
                with _lock:
                    idx = _read_index()
                    idx["jobs"].pop(jid, None)
                    _write_index(idx)
            return {"deleted": jid, "state": _state_payload()}, 200

        raise BookToSkillError(f"Unknown book_to_skill op '{op}'")
    except BookToSkillError as exc:
        return {"error": str(exc)}, 400
