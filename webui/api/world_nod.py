"""Errands (nod · assimilated): Nod's own errand skills, and a plan drafted from one with the server's own model.

POST /api/world/nod {op: skills | skill | draft}

* skills: Nod's skills, each with its own name and description (src/runtime/skills/*/SKILL.md, copied unchanged
  into api/nod/skills/ by webui/scripts/gen_nod.mjs; NOTICE.md). The ones that describe Nod's own machine (its
  workspace files, its app connections, its schedules) are listed as "core": readable, but not drafted from.
* skill: {id} gives one skill's text and its reference files.
* draft: {id, task} asks the server's own model for a plan for that errand, with the skill's text as its guide. The
  model has no tools here: it writes what to check first, the steps, which of them would need the person's yes
  before they are done, and any message as a draft. Nothing is sent, booked, paid or cancelled.

Nod (wearecyberrock/nod, a fork of n8n-io/nod) is Apache-2.0; its LICENSE and NOTICE are beside the skills. Nod
itself is an agent with its own computer and browser: that part is in components/nod/ and does not run here. This
file is our own code.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

SKILLS = Path(__file__).resolve().parent / "nod" / "skills"
GENERATED = json.loads((SKILLS / "GENERATED.json").read_text(encoding="utf-8"))
SOURCE = GENERATED["source"]
MAX_TASK = 4000
# Skills that only make sense inside Nod: a connected n8n account, and the visual views of Nod's own chat.
ONLY_NOD = {"n8n", "visual-replies"}
_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,60}$")
_FRONT = re.compile(r"\A---\n(.*?)\n---\n", re.S)

FRAME = (
    "You are drafting a plan for an errand, for the person who asked. You cannot act: you have no tools, no accounts and "
    "no browser here, so nothing you write is sent, booked, paid or cancelled.\n"
    "Follow the guide below. It is the \"{name}\" skill from Nod, an agent that does such errands and asks before it acts.\n"
    "Write, in plain language:\n"
    "1. What to check or find out first, and where.\n"
    "2. The steps, in order. Mark each step that changes something for the person (sends, pays, cancels, books, "
    "deletes, signs) with \"Needs your yes\".\n"
    "3. Any message, email or form text, as a draft the person can edit.\n"
    "Use only facts the person gave. Where one is missing, say what is missing instead of making it up. Never say that "
    "something was done.\n\n--- The guide ---\n{guide}"
)


class NodError(Exception):
    pass


def _parse(text: str) -> tuple[dict, str]:
    m = _FRONT.match(text)
    if not m:
        return {}, text
    meta = {}
    for line in m.group(1).splitlines():
        key, sep, value = line.partition(":")
        if sep:
            meta[key.strip()] = value.strip()
    return meta, text[m.end():]


def _title(body: str, fallback: str) -> str:
    m = re.search(r"^#\s+(.+)$", body, re.M)
    return (m.group(1).strip() if m else fallback.replace("-", " ").capitalize())[:80]


_CACHE: list | None = None


def skills() -> list:
    global _CACHE
    if _CACHE is None:
        out = []
        for d in sorted(p for p in SKILLS.iterdir() if p.is_dir()):
            f = d / "SKILL.md"
            if not f.is_file():
                continue
            meta, body = _parse(f.read_text(encoding="utf-8"))
            refs = sorted(str(r.relative_to(d)) for r in d.rglob("*.md") if r.name != "SKILL.md")
            out.append({"id": d.name, "title": _title(body, d.name), "description": meta.get("description", "")[:600],
                        # A skill with a description is an errand Nod offers; one without tells Nod how its own
                        # machine works, and two more are about Nod's own surroundings (ONLY_NOD).
                        "kind": "errand" if meta.get("description") and d.name not in ONLY_NOD else "core", "references": refs,
                        "chars": len(body)})
        _CACHE = out
    return _CACHE


def _skill(skill_id) -> tuple[dict, str, Path]:
    sid = str(skill_id or "")
    if not _ID.match(sid):
        raise NodError("Choose a skill")
    hit = next((s for s in skills() if s["id"] == sid), None)
    if not hit:
        raise NodError("Nod has no skill by that name")
    d = SKILLS / sid
    _, body = _parse((d / "SKILL.md").read_text(encoding="utf-8"))
    return hit, body.strip(), d


def skill(skill_id) -> dict:
    hit, body, d = _skill(skill_id)
    refs = [{"file": r, "text": (d / r).read_text(encoding="utf-8")[:20000]} for r in hit["references"]]
    return {**hit, "text": body, "reference_texts": refs,
            "file": f"src/runtime/skills/{hit['id']}/SKILL.md", "source": SOURCE}


def draft(skill_id, task, llm) -> dict:
    hit, body, d = _skill(skill_id)
    if hit["kind"] != "errand":
        raise NodError(f"\"{hit['title']}\" tells Nod how its own machine works; it isn't an errand to plan")
    ask = re.sub(r"[ \t]+", " ", str(task or "")).strip()
    if not ask:
        raise NodError("Say what the errand is")
    if len(ask) > MAX_TASK:
        raise NodError(f"Keep it under {MAX_TASK} characters")
    if llm is None:
        raise NodError("The server's own model isn't available here")
    guide = body + "".join(f"\n\n--- {r} ---\n{(d / r).read_text(encoding='utf-8')[:8000]}" for r in hit["references"][:4])
    try:
        plan = llm(FRAME.format(name=hit["title"], guide=guide[:30000]), ask)
    except Exception as e:  # the model call failed: say so, without its internals
        raise NodError(f"The server's model didn't answer ({type(e).__name__})") from None
    plan = str(plan or "").strip()
    if not plan:
        raise NodError("The server's model gave no answer")
    return {"ok": True, "skill": hit["id"], "title": hit["title"], "plan": plan[:20000]}


def handle(body, llm=None) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**body, "app": "nod"})
    try:
        if op == "skills":
            return {"source": SOURCE, "skills": skills()}, 200
        if op == "skill":
            return skill(body.get("id")), 200
        if op == "draft":
            return draft(body.get("id"), body.get("task"), llm), 200
    except NodError as e:
        return {"error": str(e)}, 400
    return {"error": "Unknown op"}, 400
