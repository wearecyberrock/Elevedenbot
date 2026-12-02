"""HES V2 Hermes plugin tools: connects directly to the local or VPS HesStore (100% local-first, zero VPS required)."""
from __future__ import annotations

import json
import os
from pathlib import Path
import sqlite3
import sys


def _ok(**data) -> str:
    return json.dumps({"ok": True, **data}, ensure_ascii=False)


def _err(message: str) -> str:
    return json.dumps({"ok": False, "error": message}, ensure_ascii=False)


def _find_repo_root() -> Path | None:
    here = Path(__file__).resolve()
    for p in here.parents:
        if (p / "organelle" / "hes" / "store.py").is_file():
            return p
    agent_dir = os.environ.get("HERMES_WEBUI_AGENT_DIR", "").strip()
    if agent_dir:
        cand = Path(agent_dir).resolve().parent
        if (cand / "organelle" / "hes" / "store.py").is_file():
            return cand
    for cand in (Path("/opt/assimilis"),):
        if (cand / "organelle" / "hes" / "store.py").is_file():
            return cand
    return None


def _accounts_state_dir() -> Path:
    if os.environ.get("ASSIMILIS_ACCOUNTS_STATE"):
        return Path(os.environ["ASSIMILIS_ACCOUNTS_STATE"]).expanduser()
    if os.environ.get("ASSIMILIS_HES_DIR"):
        return Path(os.environ["ASSIMILIS_HES_DIR"]).expanduser().parent
    hermes_home = os.environ.get("HERMES_HOME", "").strip()
    if hermes_home:
        # Desktop layout: <dataDir>/home -> <dataDir>/accounts
        cand = Path(hermes_home).expanduser().parent / "accounts"
        if (cand / "hes" / "hes.sqlite3").is_file() or (cand / "accounts.sqlite").is_file():
            return cand
    for cand in (Path.home() / ".assimilis" / "accounts", Path("/var/lib/assimilis-controlplane")):
        if (cand / "hes" / "hes.sqlite3").is_file() or (cand / "accounts.sqlite").is_file():
            return cand
    return Path.home() / ".assimilis" / "accounts"


def _hes_dir() -> Path:
    if os.environ.get("ASSIMILIS_HES_DIR"):
        return Path(os.environ["ASSIMILIS_HES_DIR"]).expanduser()
    return _accounts_state_dir() / "hes"


def _resolve_owner_and_store():
    root = _find_repo_root()
    if root is None:
        raise RuntimeError("HES module (organelle/hes) not found in runtime")
    org = str(root / "organelle")
    if org not in sys.path:
        sys.path.insert(0, org)
    from hes import HesStore  # type: ignore

    state_dir = _accounts_state_dir()
    acc_db = state_dir / "accounts.sqlite"
    owner = {"id": "owner-local", "username": os.environ.get("ASSIMILIS_OWNER_USERNAME", "SHAKIRCREATOR"), "role": "developer", "enabled": True}
    if acc_db.is_file():
        con = sqlite3.connect(acc_db, timeout=10)
        try:
            row = con.execute("SELECT id, username, role, enabled FROM users WHERE role='developer' ORDER BY created_at LIMIT 1").fetchone()
            if not row:
                row = con.execute("SELECT id, username, role, enabled FROM users ORDER BY created_at LIMIT 1").fetchone()
            if row:
                owner = {"id": row[0], "username": row[1], "role": row[2], "enabled": bool(row[3])}
        finally:
            con.close()

    def resolver(uid):
        if uid == owner["id"]:
            return owner
        if acc_db.is_file():
            con = sqlite3.connect(acc_db, timeout=10)
            try:
                r = con.execute("SELECT id, username, role, enabled FROM users WHERE id=?", (uid,)).fetchone()
                if r:
                    return {"id": r[0], "username": r[1], "role": r[2], "enabled": bool(r[3])}
            finally:
                con.close()
        return owner

    store = HesStore(_hes_dir(), resolver)
    return store, owner


def hes_read_telemetry(args: dict, **kwargs) -> str:
    try:
        store, actor = _resolve_owner_and_store()
        days = max(1, min(90, int(args.get("days") or 7)))
        return _ok(telemetry=store.get_telemetry(actor, days=days))
    except Exception as exc:
        return _err(str(exc))


def hes_read_journal(args: dict, **kwargs) -> str:
    try:
        store, actor = _resolve_owner_and_store()
        entries = store.list_journal(
            actor,
            days=max(1, min(365, int(args.get("days") or 30))),
            q=args.get("q"),
            tag=args.get("tag"),
            limit=max(1, min(100, int(args.get("limit") or 25))),
        )
        return _ok(entries=entries)
    except Exception as exc:
        return _err(str(exc))


def hes_write_journal(args: dict, **kwargs) -> str:
    try:
        store, actor = _resolve_owner_and_store()
        res = store.add_journal(
            actor,
            args.get("text", ""),
            source="agent",
            summary=args.get("summary"),
            mood=args.get("mood"),
            energy=args.get("energy"),
            domains=args.get("domains"),
            triggers=args.get("triggers"),
            lessons=args.get("lessons"),
        )
        return _ok(**res)
    except Exception as exc:
        return _err(str(exc))


def hes_get_mirror(args: dict, **kwargs) -> str:
    try:
        store, actor = _resolve_owner_and_store()
        days = max(1, min(90, int(args.get("days") or 14)))
        return _ok(mirror=store.mirror(actor, days=days))
    except Exception as exc:
        return _err(str(exc))


def hes_set_class(args: dict, **kwargs) -> str:
    try:
        store, actor = _resolve_owner_and_store()
        res = store.set_class(actor, args.get("name", ""), args.get("reason", ""), by="agent")
        return _ok(dynamic_class=res)
    except Exception as exc:
        return _err(str(exc))


def hes_manage_rules(args: dict, **kwargs) -> str:
    try:
        store, actor = _resolve_owner_and_store()
        action = str(args.get("action") or "list").lower()
        if action == "list":
            return _ok(rules=store.list_rules(actor))
        if action == "upsert":
            return _ok(rule=store.upsert_rule(actor, args.get("rule") or {}))
        if action == "delete":
            return _ok(**store.delete_rule(actor, str(args.get("rule_id") or "")))
        return _err("action must be list, upsert, or delete")
    except Exception as exc:
        return _err(str(exc))


def hes_create_quest_or_trial(args: dict, **kwargs) -> str:
    try:
        store, actor = _resolve_owner_and_store()
        kind = str(args.get("kind") or "quest").lower()
        if kind == "plan":
            op = {
                "op": "plan",
                "title": args.get("title", ""),
                "date": args.get("date", ""),
                "start": args.get("start", "18:00"),
                "end": args.get("end", "19:00"),
            }
            if args.get("module"):
                op["module"] = args["module"]
        else:
            op = {"op": "propose_mission", "type": "side", "title": args.get("title", "")}
            for k in ("module", "target", "unit", "due"):
                if args.get(k) is not None:
                    op[k] = args[k]
        res = store.apply_ops(actor, [op], "agent")
        return _ok(result=res)
    except Exception as exc:
        return _err(str(exc))


def hes_evolve_domain(args: dict, **kwargs) -> str:
    try:
        store, actor = _resolve_owner_and_store()
        dom = str(args.get("domain") or "").strip()
        if not dom or dom.lower() == "auto":
            return _ok(**store.run_auto_evolution(actor))
        evo = store.evolve_domain(
            actor,
            dom,
            title=args.get("title"),
            goal=args.get("goal"),
            schedule=args.get("schedule"),
            recommendations=args.get("recommendations"),
            skill_instructions=args.get("skill_instructions"),
            reason="Agent evolved domain via hes_evolve_domain",
        )
        return _ok(evolution=evo)
    except Exception as exc:
        return _err(str(exc))


def hes_log_domain_record(args: dict, **kwargs) -> str:
    try:
        store, actor = _resolve_owner_and_store()
        res = store.add_domain_record(
            actor,
            args.get("domain", ""),
            args.get("kind") or "session",
            args.get("data") or {},
        )
        return _ok(**res)
    except Exception as exc:
        return _err(str(exc))


def hes_push_popup(args: dict, **kwargs) -> str:
    try:
        store, actor = _resolve_owner_and_store()
        pop = store.push_popup(actor, args)
        return _ok(popup=pop)
    except Exception as exc:
        return _err(str(exc))


def hes_context_hook(is_first_turn: bool = False, **kwargs):
    """Inject lightweight HES V2 state (dynamic class, active evolved domains, focus reality) on turn 1."""
    if not is_first_turn:
        return None
    try:
        if not (_hes_dir() / "hes.sqlite3").is_file():
            return None
        store, actor = _resolve_owner_and_store()
        evo = store.get_evolution(actor)
        tel = store.get_telemetry(actor, days=3)
        subj = store.subject(actor)
        lines = ["[HES V2 live context]"]
        if subj.get("onboarded"):
            prof = store.profile(actor)
            u = prof.get("user") or {}
            lines.append(f"- Current real-life Class: {u.get('class', 'Unproven')}" + (f" ({u.get('class_reason')})" if u.get("class_reason") else ""))
        doms = evo.get("domains") or []
        if doms:
            summaries = [f"{d['title']} ({(d.get('next_recommendation') or {}).get('headline', '')})" for d in doms[:4]]
            lines.append("- Active auto-evolved domains: " + "; ".join(summaries))
        tot = tel.get("totals") or {}
        if float(tot.get("tracked_min") or 0) > 0:
            lines.append(
                f"- Last 3d telemetry: {tot.get('productive_min', 0):.0f}m focused vs {tot.get('distraction_min', 0):.0f}m distraction "
                f"(focus {tot.get('focus_ratio_pct', 0):.0f}%)."
            )
        lines.append("- Use `hes_write_journal`, `hes_set_class`, `hes_evolve_domain`, `hes_log_domain_record`, and `hes_push_popup` proactively when personal events, habits, or slips come up.")
        return {"context": "\n".join(lines)}
    except Exception:
        return None
