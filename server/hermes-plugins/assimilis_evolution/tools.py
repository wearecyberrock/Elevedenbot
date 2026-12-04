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

KINDS = ("correction", "bug", "bug_status", "lesson", "research", "idea")
BUG_STATUSES = ("open", "in_progress", "fixed", "wontfix")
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


# ── Assimilis V4 /bug tracker (backed by evolution/journal.jsonl + Vault) ───

def _all_journal_rows() -> list[dict]:
    p = journal_path()
    if not p.exists():
        return []
    rows = []
    with p.open(encoding="utf-8") as f:
        for line in f:
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if isinstance(e, dict):
                rows.append(e)
    return rows


def _next_bug_number(rows: list[dict]) -> int:
    hi = 0
    for e in rows:
        bid = str(e.get("bug_id") or "")
        m = re.fullmatch(r"BUG-(\d+)", bid)
        if m:
            hi = max(hi, int(m.group(1)))
    return hi + 1


def list_bugs(status: str | None = None, limit: int = 100) -> list[dict]:
    """Return bugs merged with any bug_status updates, newest first."""
    rows = _all_journal_rows()
    by_id: dict[str, dict] = {}
    anon_seq = 0
    for e in rows:
        kind = e.get("kind")
        if kind == "bug":
            bid = str(e.get("bug_id") or "")
            if not bid:
                anon_seq += 1
                bid = f"BUG-J{anon_seq:03d}"
            ts = float(e.get("at") or 0)
            by_id[bid] = {
                "bug_id": bid,
                "status": str(e.get("status") or "open"),
                "what": str(e.get("what") or ""),
                "fix": str(e.get("fix") or ""),
                "area": str(e.get("area") or ""),
                "source": str(e.get("source") or ""),
                "by": str(e.get("by") or "owner"),
                "context": e.get("context") if isinstance(e.get("context"), dict) else {},
                "at": ts,
                "updated_at": ts,
                "when": datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%d %H:%M UTC") if ts else "",
            }
        elif kind == "bug_status":
            bid = str(e.get("bug_id") or "")
            if bid in by_id:
                st = str(e.get("status") or "").lower()
                if st in BUG_STATUSES:
                    by_id[bid]["status"] = st
                if e.get("fix"):
                    by_id[bid]["fix"] = str(e["fix"])
                ts = float(e.get("at") or 0)
                if ts:
                    by_id[bid]["updated_at"] = ts
    bugs = sorted(by_id.values(), key=lambda x: x.get("at", 0), reverse=True)
    if status and status != "all":
        want = str(status).lower()
        bugs = [b for b in bugs if b.get("status") == want]
    return bugs[: max(1, min(500, int(limit or 100)))]


def sync_bugs_markdown() -> list[str]:
    """Mirror all bugs into ~/.assimilis/evolution/bugs.md and <vault>/Assimilation/Bugs.md."""
    bugs = list_bugs(status="all", limit=500)
    open_bugs = [b for b in bugs if b.get("status") in ("open", "in_progress")]
    closed_bugs = [b for b in bugs if b.get("status") in ("fixed", "wontfix")]
    lines = [
        "# Assimilis V4 — Evolution Bug Tracker",
        "",
        f"Open: **{len(open_bugs)}** · Closed: **{len(closed_bugs)}** · Total: **{len(bugs)}**",
        "",
        "## Open Bugs",
        "",
    ]
    if not open_bugs:
        lines.append("_No open bugs._")
    else:
        for b in open_bugs:
            area = f" `[{b['area']}]`" if b.get("area") else ""
            src = f" *(via {b['source']})*" if b.get("source") else ""
            lines.append(f"- **{b['bug_id']}** ({b['status']}){area}: {b['what']} — {b['when']}{src}")
    lines.extend(["", "## Fixed / Closed Bugs", ""])
    if not closed_bugs:
        lines.append("_None yet._")
    else:
        for b in closed_bugs:
            fix = f" → Fix: {b['fix']}" if b.get("fix") else ""
            lines.append(f"- ~~**{b['bug_id']}**~~ ({b['status']}): {b['what']}{fix} — {b['when']}")
    body = "\n".join(lines) + "\n"
    saved = []
    targets = [home() / "evolution" / "bugs.md"]
    v = _vault()
    if v is not None:
        targets.append(v / "Assimilation" / "Bugs.md")
    for path in targets:
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(body, encoding="utf-8")
            saved.append(str(path))
        except OSError:
            pass
    return saved


def _sanitize_context(ctx) -> dict:
    if not isinstance(ctx, dict):
        return {}
    out = {}
    for k in ("view", "canvas", "model", "provider", "url", "app", "version"):
        if ctx.get(k) is not None:
            v = _clean(ctx.get(k), 160)
            if v and not _SECRET.search(v):
                out[k] = v
    errs = ctx.get("errors")
    if isinstance(errs, list):
        clean_errs = []
        for item in errs[:5]:
            s = _clean(item, 240)
            if s and not _SECRET.search(s):
                clean_errs.append(s)
        if clean_errs:
            out["errors"] = clean_errs
    return out


def log_bug(what: str, *, area: str = "", source: str = "chat", by: str = "owner",
            context: dict | None = None, fix: str = "") -> tuple[dict, list[str]]:
    """Log a bug directly into the Assimilis Evolution journal + Vault markdown."""
    clean_what = _clean(what, 1000)
    clean_fix = _clean(fix, 1000)
    clean_area = _clean(area, 60)
    clean_source = _clean(source, 80) or "chat"
    clean_by = _clean(by, 30) or "owner"
    if not clean_what:
        raise ValueError("Describe the bug after /bug (e.g. /bug sidebar won't close)")
    if any(_SECRET.search(s) for s in (clean_what, clean_fix, clean_source)):
        raise ValueError("That looks like a key, token or password. Never log secrets in /bug.")
    clean_ctx = _sanitize_context(context)
    p = journal_path()
    with _LOCK:
        p.parent.mkdir(parents=True, exist_ok=True)
        rows = _all_journal_rows()
        bug_id = f"BUG-{_next_bug_number(rows):03d}"
        ts = time.time()
        entry = {
            "at": ts,
            "kind": "bug",
            "bug_id": bug_id,
            "status": "open",
            "what": clean_what,
            "fix": clean_fix,
            "area": clean_area,
            "source": clean_source,
            "by": clean_by,
            "context": clean_ctx,
        }
        with p.open("a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    files = sync_bugs_markdown()
    entry["when"] = datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    return entry, files


def update_bug_status(bug_id: str, status: str, *, fix: str = "", by: str = "owner") -> tuple[dict, list[str]]:
    """Update a bug's status (open|in_progress|fixed|wontfix) via append-only journal event."""
    bid = _clean(bug_id, 32).upper()
    st = _clean(status, 24).lower()
    clean_fix = _clean(fix, 1000)
    if st not in BUG_STATUSES:
        raise ValueError("status must be one of: " + ", ".join(BUG_STATUSES))
    if clean_fix and _SECRET.search(clean_fix):
        raise ValueError("Fix note looks like a secret; refusing to store.")
    existing = {b["bug_id"]: b for b in list_bugs(status="all", limit=500)}
    if bid not in existing:
        raise ValueError(f"Bug '{bid}' not found")
    p = journal_path()
    with _LOCK:
        p.parent.mkdir(parents=True, exist_ok=True)
        ev = {
            "at": time.time(),
            "kind": "bug_status",
            "bug_id": bid,
            "status": st,
            "what": existing[bid]["what"],
            "fix": clean_fix,
            "area": existing[bid].get("area", ""),
            "source": "evolution_ui",
            "by": _clean(by, 30) or "owner",
        }
        with p.open("a", encoding="utf-8") as f:
            f.write(json.dumps(ev, ensure_ascii=False) + "\n")
        if st == "fixed" and clean_fix:
            lesson = {
                "at": time.time(),
                "kind": "lesson",
                "what": f"Fixed {bid}: {existing[bid]['what']}",
                "fix": clean_fix,
                "area": existing[bid].get("area", ""),
                "source": bid,
                "by": _clean(by, 30) or "owner",
            }
            with p.open("a", encoding="utf-8") as f:
                f.write(json.dumps(lesson, ensure_ascii=False) + "\n")
    files = sync_bugs_markdown()
    updated = next((b for b in list_bugs(status="all", limit=500) if b["bug_id"] == bid), existing[bid])
    return updated, files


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
