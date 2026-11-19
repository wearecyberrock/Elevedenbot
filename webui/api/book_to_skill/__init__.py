"""Bridge to the MIT-licensed upstream book-to-skill Python package and tools.

All upstream modules in `webui/api/book_to_skill/upstream/` are mirrored
byte-for-byte from `components/book-to-skill/` by
`webui/scripts/gen_book_to_skill.mjs`. We import them with
`sys.dont_write_bytecode = True` so no `.pyc` files are ever created inside
`upstream/`.
"""

from __future__ import annotations

import importlib
import json
import shutil
import sys
from pathlib import Path
from typing import Any

UPSTREAM_DIR = Path(__file__).resolve().parent / "upstream"
GENERATED_META_PATH = UPSTREAM_DIR / "GENERATED.json"


def _ensure_upstream_loaded():
    if str(UPSTREAM_DIR) not in sys.path:
        sys.path.insert(0, str(UPSTREAM_DIR))
    prev_bytecode = sys.dont_write_bytecode
    sys.dont_write_bytecode = True
    try:
        config_mod = importlib.import_module("book_to_skill.config")
        deps_mod = importlib.import_module("book_to_skill.dependencies")
        exc_mod = importlib.import_module("book_to_skill.exceptions")
        san_mod = importlib.import_module("book_to_skill.sanitize")
        utils_mod = importlib.import_module("book_to_skill.utils")
        validate_mod = importlib.import_module("tools.validate_skill")
        scan_mod = importlib.import_module("tools.scan_generated_skill")
    finally:
        sys.dont_write_bytecode = prev_bytecode
    return {
        "config": config_mod,
        "deps": deps_mod,
        "exc": exc_mod,
        "sanitize": san_mod,
        "utils": utils_mod,
        "validate": validate_mod,
        "scan": scan_mod,
    }


_MODS = _ensure_upstream_loaded()

config = _MODS["config"]
dependencies = _MODS["deps"]
ExtractionError = _MODS["exc"].ExtractionError
sanitize_extracted_text = _MODS["sanitize"].sanitize_extracted_text
is_invisible_codepoint = _MODS["sanitize"].is_invisible_codepoint
extract_single_file = _MODS["utils"].extract_single_file
detect_structure = _MODS["utils"].detect_structure
chapter_line_ranges = _MODS["utils"].chapter_line_ranges
estimate_tokens = _MODS["utils"].estimate_tokens

validate_audit = _MODS["validate"].audit
VALIDATE_LENSES = _MODS["validate"].LENSES
scan_generated_skill = _MODS["scan"].scan_generated_skill
unscanned_markdown = _MODS["scan"].unscanned_markdown
ScanError = _MODS["scan"].ScanError

GENERATED_INFO: dict[str, Any] = json.loads(GENERATED_META_PATH.read_text(encoding="utf-8"))
UPSTREAM_SKILL_MD: str = (UPSTREAM_DIR / "SKILL.md").read_text(encoding="utf-8")


def dependency_status() -> list[dict[str, Any]]:
    """Return live availability for each upstream parser dependency group."""
    groups = []
    for group in dependencies.DEPENDENCY_GROUPS:
        py_items = [
            {
                "module": mod,
                "package": config.PYTHON_DEPENDENCIES.get(mod, mod),
                "available": bool(dependencies.python_module_available(mod)),
            }
            for mod in group.get("modules", [])
        ]
        sys_items = [
            {
                "command": cmd,
                "package": pkg,
                "available": bool(shutil.which(cmd)),
            }
            for cmd, pkg, _hint in group.get("system", [])
        ]
        any_of = bool(group.get("any_of_modules", False))
        any_tool = bool(group.get("any_tool_suffices", False))
        py_ok = (any(p["available"] for p in py_items) if any_of else all(p["available"] for p in py_items)) if py_items else True
        sys_ok = (any(s["available"] for s in sys_items) if sys_items else True)
        if any_tool:
            ready = any(p["available"] for p in py_items) or any(s["available"] for s in sys_items)
        else:
            ready = py_ok and sys_ok
        groups.append(
            {
                "label": group["label"],
                "ready": ready,
                "required": bool(group.get("required", False)),
                "note": group.get("note", ""),
                "python": py_items,
                "system": sys_items,
            }
        )
    return groups


def split_extracted_chapters(text: str, structure: dict[str, Any], max_chapters: int = 24) -> list[dict[str, Any]]:
    """Split extracted book text cleanly into chapter sections using upstream structure metadata."""
    lines = text.splitlines()
    total_lines = len(lines)
    chapter_titles = structure.get("chapter_titles") or []
    ranges = structure.get("chapter_ranges")

    if chapter_titles and not ranges:
        ranges = chapter_line_ranges(text, chapter_titles)

    sections: list[dict[str, Any]] = []
    if ranges and isinstance(ranges, list):
        for idx, item in enumerate(ranges[:max_chapters], start=1):
            if isinstance(item, dict):
                start = max(1, int(item.get("start_line") or 1))
                end = min(total_lines, int(item.get("end_line") or total_lines))
                title = str(item.get("title") or f"Section {idx}").strip()
            elif isinstance(item, (list, tuple)) and len(item) >= 3:
                title, start, end = str(item[0]).strip(), max(1, int(item[1])), min(total_lines, int(item[2]))
            else:
                continue
            chunk = "\n".join(lines[start - 1 : end]).strip()
            if chunk:
                sections.append(
                    {
                        "index": len(sections) + 1,
                        "title": title[:140] or f"Section {len(sections) + 1}",
                        "start_line": start,
                        "end_line": end,
                        "words": len(chunk.split()),
                        "estimated_tokens": int(estimate_tokens(chunk)),
                        "text": chunk,
                    }
                )

    if not sections:
        sample = [str(s).strip() for s in (structure.get("chapter_headings_sample") or []) if str(s).strip()]
        if sample:
            starts: list[tuple[int, str]] = []
            cursor = 0
            for heading in sample:
                for li in range(cursor, total_lines):
                    if lines[li].strip() == heading or heading in lines[li]:
                        starts.append((li, heading))
                        cursor = li + 1
                        break
            if starts:
                for idx, (start_idx, heading) in enumerate(starts[:max_chapters]):
                    end_idx = starts[idx + 1][0] if idx + 1 < len(starts) else total_lines
                    chunk = "\n".join(lines[start_idx:end_idx]).strip()
                    if chunk:
                        sections.append(
                            {
                                "index": len(sections) + 1,
                                "title": heading.lstrip("#= ").strip()[:140] or f"Section {len(sections) + 1}",
                                "start_line": start_idx + 1,
                                "end_line": end_idx,
                                "words": len(chunk.split()),
                                "estimated_tokens": int(estimate_tokens(chunk)),
                                "text": chunk,
                            }
                        )

    if not sections:
        # Fallback: clean markdown/chunk boundaries (~1800 words each)
        words_per_chunk = 1800
        paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
        buf: list[str] = []
        buf_words = 0
        for p in paragraphs:
            pw = len(p.split())
            if buf and buf_words + pw > words_per_chunk and len(sections) < max_chapters - 1:
                chunk = "\n\n".join(buf)
                first_line = buf[0].splitlines()[0].lstrip("#= ").strip()
                sections.append(
                    {
                        "index": len(sections) + 1,
                        "title": first_line[:90] or f"Part {len(sections) + 1}",
                        "start_line": 1,
                        "end_line": total_lines,
                        "words": len(chunk.split()),
                        "estimated_tokens": int(estimate_tokens(chunk)),
                        "text": chunk,
                    }
                )
                buf = [p]
                buf_words = pw
            else:
                buf.append(p)
                buf_words += pw
        if buf:
            chunk = "\n\n".join(buf)
            first_line = buf[0].splitlines()[0].lstrip("#= ").strip()
            sections.append(
                {
                    "index": len(sections) + 1,
                    "title": first_line[:90] or f"Part {len(sections) + 1}",
                    "start_line": 1,
                    "end_line": total_lines,
                    "words": len(chunk.split()),
                    "estimated_tokens": int(estimate_tokens(chunk)),
                    "text": chunk,
                }
            )
    return sections
