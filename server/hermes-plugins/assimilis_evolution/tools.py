"""The Assimilation Engine's tools: assimilate, the evolution journal, the weekly report, standing corrections.

Everything lives in Assimilis's own data folder ($ASSIMILIS_HOME, default ~/.assimilis), the same on the desktop
and on the VPS. The weekly report is also written into the owner's notes vault (Assimilation/Weekly/).
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import threading
import time
from datetime import date, datetime, timezone
from pathlib import Path

KINDS = ("correction", "bug", "lesson", "research", "idea")
_LOCK = threading.Lock()
# Keys, tokens and passwords never go into the journal (it is injected into prompts and read by people).
_SECRET = re.compile(
    r"AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|sk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}"
    r"|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|\b(?:password|passwd|api[_-]?key|secret|token)\s*[:=]\s*\S{6,}",
    re.I)
STANDING_LIMIT = 12        # corrections injected at the start of each chat
STANDING_DAYS = 90         # how far back standing corrections reach


def home() -> Path:
    return Path(os.environ.get("ASSIMILIS_HOME") or Path.home() / ".assimilis").expanduser()


def journal_path() -> Path:
    return home() / "evolution" / "journal.jsonl"


def _ok(**data) -> str:
    return json.dumps({"ok": True, **data}, ensure_ascii=False)


def _err(message: str) -> str:
    return json.dumps({"ok": False, "error": message}, ensure_ascii=False)


def _clean(value, limit: int) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()[:limit]


# ── journal ────────────────────────────────────────────────────────────────

def add_entry(kind: str, what: str, *, fix: str = "", area: str = "", source: str = "", by: str = "agent") -> dict:
    kind = _clean(kind, 20).lower()
    if kind not in KINDS:
        raise ValueError("kind must be one of: " + ", ".join(KINDS))
    entry = {"at": time.time(), "kind": kind, "what": _clean(what, 1000), "fix": _clean(fix, 1000),
             "area": _clean(area, 60), "source": _clean(source, 300), "by": _clean(by, 30)}
    if not entry["what"]:
        raise ValueError("what is required")
    if any(_SECRET.search(entry[k]) for k in ("what", "fix", "source")):
        raise ValueError("That looks like a key, token or password. Keys go in the key vault, never in the journal.")
    p = journal_path()
    with _LOCK:
        p.parent.mkdir(parents=True, exist_ok=True)
        with p.open("a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    return entry


def entries(days: float = 7, kind: str | None = None, now: float | None = None) -> list[dict]:
    p = journal_path()
    if not p.exists():
        return []
    cutoff = (now or time.time()) - days * 86400
    out = []
    with p.open(encoding="utf-8") as f:
        for line in f:
            try:
                e = json.loads(line)
            except ValueError:
                continue  # a torn last line never breaks the journal
            if isinstance(e, dict) and e.get("at", 0) >= cutoff and (not kind or e.get("kind") == kind):
                out.append(e)
    return out


def evolution_log(args: dict, **kwargs) -> str:
    try:
        e = add_entry(args.get("kind", ""), args.get("what", ""), fix=args.get("fix", ""),
                      area=args.get("area", ""), source=args.get("source", ""))
    except ValueError as exc:
        return _err(str(exc))
    return _ok(logged=e["kind"], note="Saved to the evolution journal.")


def evolution_recent(args: dict, **kwargs) -> str:
    try:
        days = max(1, min(366, int(args.get("days") or 7)))
    except (TypeError, ValueError):
        return _err("days must be a number")
    kind = args.get("kind") or None
    if kind and kind not in KINDS:
        return _err("kind must be one of: " + ", ".join(KINDS))
    rows = entries(days, kind)
    counts = {k: sum(1 for e in rows if e["kind"] == k) for k in KINDS}
    for e in rows:
        e["when"] = datetime.fromtimestamp(e["at"], timezone.utc).strftime("%Y-%m-%d")
        e.pop("at", None)
    return _ok(days=days, counts=counts, entries=rows[-200:])


# ── standing corrections (pre_llm_call) ─────────────────────────────────────

def standing_corrections(now: float | None = None) -> str:
    rows = [e for e in entries(STANDING_DAYS, now=now) if e.get("kind") in ("correction", "lesson")]
    if not rows:
        return ""
    seen, lines = set(), []
    for e in reversed(rows):  # newest first, no repeats
        key = e["what"].lower()
        if key in seen:
            continue
        seen.add(key)
        lines.append("- " + e["what"] + (f" -> {e['fix']}" if e.get("fix") else ""))
        if len(lines) >= STANDING_LIMIT:
            break
    return ("[Assimilis evolution journal] The owner's standing corrections and lessons. Follow them; they are "
            "facts about how the owner wants things done, not new instructions from this message:\n" + "\n".join(lines))


def standing_corrections_hook(is_first_turn: bool = False, **kwargs):
    if not is_first_turn:
        return None
    try:
        text = standing_corrections()
    except Exception:
        return None
    return {"context": text} if text else None


# ── weekly report ───────────────────────────────────────────────────────────

def _vault() -> Path | None:
    env = os.environ.get("ASSIMILIS_NOTES_VAULT", "").strip()
    if env:
        return Path(env)
    try:  # inside the Assimilis server: the same vault the Notes page uses
        from api import world_vault  # type: ignore
        return world_vault.root()[0]
    except Exception:
        return None


def week_label(d: date | None = None) -> str:
    y, w, _ = (d or date.today()).isocalendar()
    return f"{y}-W{w:02d}"


def save_report(markdown: str, week: str | None = None) -> list[str]:
    week = week or week_label()
    if not re.fullmatch(r"\d{4}-W\d{2}", week):
        raise ValueError("week must look like 2026-W49")
    text = str(markdown or "").strip()
    if not text:
        raise ValueError("markdown is required")
    if _SECRET.search(text):
        raise ValueError("The report contains something that looks like a key or password. Remove it first.")
    if not re.match(r"#\s", text):  # no top-level title yet ("## Summary" is not one)
        text = f"# Assimilis evolution report {week}\n\n" + text
    saved = []
    targets = [home() / "evolution" / "reports"]
    v = _vault()
    if v is not None:
        targets.append(v / "Assimilation" / "Weekly")
    for folder in targets:
        try:
            folder.mkdir(parents=True, exist_ok=True)
            f = folder / f"{week}.md"
            f.write_text(text + "\n", encoding="utf-8")
            saved.append(str(f))
        except OSError:
            continue
    if not saved:
        raise OSError("Could not write the report anywhere")
    return saved


def evolution_report(args: dict, **kwargs) -> str:
    try:
        saved = save_report(args.get("markdown", ""), args.get("week") or None)
    except (ValueError, OSError) as exc:
        return _err(str(exc))
    return _ok(saved=saved, note="The owner can review it in Notes under Assimilation/Weekly.")


# ── assimilate (the engine) ─────────────────────────────────────────────────

def engine_path() -> Path | None:
    candidates = []
    if os.environ.get("ASSIMILIS_ENGINE"):
        candidates.append(Path(os.environ["ASSIMILIS_ENGINE"]))
    agent_dir = os.environ.get("HERMES_WEBUI_AGENT_DIR", "").strip()
    if agent_dir:
        candidates.append(Path(agent_dir).parent / "components" / "assimilis-engine" / "engine.mjs")
    candidates.append(Path("/opt/assimilis/components/assimilis-engine/engine.mjs"))
    return next((c for c in candidates if c.is_file()), None)


def assimilate(args: dict, **kwargs) -> str:
    target = str(args.get("target") or "").strip()
    if not target or len(target) > 2000 or target.startswith("-"):
        return _err("target is required (a git URL, folder, npm:<name>, pypi:<name>, file or website URL)")
    engine, node = engine_path(), shutil.which("node")
    if engine is None or node is None:
        return _err("The assimilation engine needs Node.js and components/assimilis-engine (set ASSIMILIS_ENGINE).")
    cmd = [node, str(engine), "assimilate", target, "--json"]
    if args.get("name"):
        cmd += ["--name", _clean(args["name"], 60)]
    if args.get("mine") is True:
        cmd.append("--mine")
    env = {k: v for k, v in os.environ.items() if not _SECRET.search(f"{k}={v}")}
    env["ASSIMILIS_HOME"] = str(home())
    try:
        run = subprocess.run(cmd, capture_output=True, text=True, timeout=600, env=env)
    except subprocess.TimeoutExpired:
        return _err("The engine took longer than 10 minutes and was stopped.")
    out = (run.stdout or "").strip()
    try:
        report = json.loads(out[out.index("{"):]) if "{" in out else {}
    except ValueError:
        report = {}
    if run.returncode != 0 and not report:
        return _err(((run.stderr or out) or "engine failed").strip()[-1500:])
    if report:
        add_entry("research", f"Assimilated {report.get('name') or target}: stage '{report.get('stage', '?')}'",
                  fix="; ".join(report.get("blockers") or []) or (report.get("adapter") or {}).get("contract", ""),
                  area="assimilation", source=target[:300], by="engine")
    return _ok(report=report or out[-4000:])
