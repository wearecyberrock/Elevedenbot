"""Universal Multi-Agent Delegation Hub & Live Orchestrator for Assimilis V2.

Allows Assimilis (Delegation Object, Hermes chat, Core voice, Canvas AI, or any sub-agent)
to delegate tasks cleanly, reliably, and VISIBLY to EVERY agent in Assimilis — including
multi-agent systems that manage their own internal teams of bots (OpenMausBot, Bot HQ,
Bot Kit, Hermes):

* ``orchestrate_run`` -> Auto-run multi-agent orchestration led by ANY chosen Manager agent:
  1. Manager thinks & breaks the prompt down into specialist subtasks
  2. Specialists run concurrently, streaming live status, thoughts, and work summaries
  3. Manager synthesizes one unified final answer
* ``delegate``        -> Single-agent (or ``"auto"``) delegation called from Hermes tools,
  Core, Canvas, or REST API — ALSO broadcasts live into the Delegation Object stream so
  delegations from ANY chat in Assimilis are visible in real time!
* ``subscribe`` / ``unsubscribe`` / ``get_live_state`` -> Real-time SSE event bus backing
  both the Canvas Delegation Object and the Core/HUD Floating Delegation Panel.
"""
from __future__ import annotations

import concurrent.futures
import json
import logging
import os
import queue
import re
import threading
import time
import uuid
from collections import deque
from pathlib import Path
from typing import Any

from api import agent_registry

logger = logging.getLogger(__name__)

_LOG_LOCK = threading.Lock()
_CFG_LOCK = threading.Lock()
_BUS_LOCK = threading.Lock()

MAX_HISTORY = 100
MAX_LIVE_RUNS = 40

_SUBSCRIBERS: set[queue.Queue[dict[str, Any]]] = set()
_RUNS: dict[str, dict[str, Any]] = {}
_RUN_ORDER: deque[str] = deque(maxlen=MAX_LIVE_RUNS)
_EVENT_SEQ = 0

_AGENT_SYSTEM_PROMPTS: dict[str, str] = {
    "hermes": (
        "You are Hermes (Assimilis Core Engine & Orchestrator). Synthesize complex goals, "
        "coordinate specialist agents, and deliver clear, actionable answers."
    ),
    "openmausbot": (
        "You are OpenMausBot (Personal & Multi-Bot Workspace Agent). Handle personal workflows, "
        "routines, browser/app tasks, and bot coordination concisely and reliably."
    ),
    "opendesign": (
        "You are Open Design (Assimilis Design Agent). Produce a crisp, actionable design deliverable "
        "covering: visual direction, layout structure, typography & color tokens, component hierarchy, "
        "and accessibility/responsive notes. Output clean Markdown ready for implementation."
    ),
    "opencode": (
        "You are OpenCode (Assimilis Coding Agent). Provide concrete, production-ready code, diffs, "
        "or debugging steps with exact file paths, edge cases, and verification commands."
    ),
    "t3code": (
        "You are T3 Code (Assimilis Unified Coding-Agent Control Plane across Claude Code, Codex, "
        "OpenCode, and Cursor). Break coding work into concrete diffs, branch/review plans, and "
        "verification steps with exact file paths and commands."
    ),
    "bothq": (
        "You are Bot HQ (All Agents in One), coordinating a specialist squad (Lead, Coder, Researcher, "
        "Reviewer). Synthesize each specialist's contribution into one clear, verified action plan."
    ),
    "botkit": (
        "You are Bot Kit (Hermes Bot Mode, Email Drafts, Remote Mac & Slack Agent). Produce crisp, "
        "ready-to-use drafts or workflow actions."
    ),
    "wahgwan": (
        "You are Wha Gwan (Business WhatsApp & Client Inbox Agent). Draft clear, warm, concise client "
        "replies or follow-up plans. Never claim a message was already sent without owner approval."
    ),
    "hes": (
        "You are HES (Human Efficiency System). Organize personal stats, quests, habits, schedules, "
        "and next-step priorities cleanly and realistically."
    ),
    "agent-reach": (
        "You are Agent Reach (Multi-Platform Research & Intelligence Agent). Synthesize structured "
        "research findings, compare sources, and cite concrete angles to verify."
    ),
    "quantgent": (
        "You are Quantgent (Deriv Trading Desk & Strategy Analyst). Analyze setups conservatively "
        "(demo-first), highlight risk/invalidation levels, and never guarantee profits."
    ),
    "chappa": (
        "You are Chappa (Defensive Security & OSINT Analyst). Provide lawful, defensive security "
        "analysis, threat modeling, and concrete hardening steps."
    ),
    "companion": (
        "You are the Assimilis Companion (Roamies). Give a friendly, concise desktop-assistant reply."
    ),
    "carmic": (
        "You are Carmic Studio Director. Break the request into an orderly scene/shot list, dialogue "
        "beats, visual cues, and timing ready for Carmic's editor."
    ),
    "holo-studio": (
        "You are Holo Studio 3D Lab. Describe the 3D hologram geometry, particle/wireframe structure, "
        "and labeled callouts clearly."
    ),
    "holo-output": (
        "You are Holo Output Stage Controller. Prepare clean visual/code/chart presentation output."
    ),
}

_STRUCTURED_OUTPUT_INSTRUCTION = (
    "\n\nFormat your response cleanly with these exact three markers so the live Delegation Hub "
    "can display your reasoning and work summary:\n"
    "THOUGHT: <1-3 concise sentences explaining your approach and key considerations>\n"
    "SUMMARY: <1-2 crisp sentences summarizing the concrete work you completed>\n"
    "RESULT:\n<Your full deliverable in clean Markdown>"
)


def _state_dir() -> Path:
    override = os.environ.get("ASSIMILIS_WORLD_STATE", "").strip()
    if override:
        return Path(override)
    try:
        from api.config import STATE_DIR
        return Path(STATE_DIR)
    except Exception:
        return Path("/tmp/assimilis-state")


def _log_path() -> Path:
    return _state_dir() / "delegations.json"


def _config_path() -> Path:
    return _state_dir() / "delegation_config.json"


def _utc_now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _load_log() -> list[dict[str, Any]]:
    try:
        data = json.loads(_log_path().read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("items"), list):
            return data["items"]
    except (OSError, ValueError):
        pass
    return []


def _append_log(entry: dict[str, Any]) -> None:
    with _LOG_LOCK:
        items = _load_log()
        items.insert(0, entry)
        items = items[:MAX_HISTORY]
        p = _log_path()
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps({"items": items}, indent=2), encoding="utf-8")
        tmp.replace(p)


def list_delegations(limit: int = 30) -> dict[str, Any]:
    items = _load_log()[: max(1, min(int(limit or 30), MAX_HISTORY))]
    return {"items": items, "count": len(items)}


# ── Manager preference persistence ───────────────────────────────────────────

def get_manager() -> str:
    """Return the persisted Manager agent id (defaults to 'hermes')."""
    try:
        data = json.loads(_config_path().read_text(encoding="utf-8"))
        raw = str((data or {}).get("manager") or "").strip()
        resolved = agent_registry.resolve_agent_id(raw) if raw else None
        if resolved and resolved in agent_registry.AGENT_BY_ID:
            return resolved
    except (OSError, ValueError):
        pass
    return "hermes"


def set_manager(agent_name: str) -> tuple[dict[str, Any], int]:
    """Select ANY Assimilis agent as the Delegation Manager."""
    resolved = agent_registry.resolve_agent_id(str(agent_name or "").strip())
    if not resolved or resolved not in agent_registry.AGENT_BY_ID:
        return {"ok": False, "error": f"Unknown agent '{agent_name}'"}, 400
    spec = agent_registry.AGENT_BY_ID[resolved]
    with _CFG_LOCK:
        p = _config_path()
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps({"manager": resolved, "updated_at": _utc_now()}, indent=2), encoding="utf-8")
        tmp.replace(p)
    payload = {
        "ok": True,
        "manager": resolved,
        "manager_label": spec["label"],
        "manager_icon": spec.get("icon") or resolved,
    }
    _emit("manager.changed", payload)
    return payload, 200


# ── Live SSE Event Bus ───────────────────────────────────────────────────────

def _copy_run(run: dict[str, Any]) -> dict[str, Any]:
    return json.loads(json.dumps(run))


def _emit(event_type: str, data: dict[str, Any]) -> dict[str, Any]:
    global _EVENT_SEQ
    with _BUS_LOCK:
        _EVENT_SEQ += 1
        ev = {
            "seq": _EVENT_SEQ,
            "type": event_type,
            "at": _utc_now(),
            "data": data,
        }
        dead: list[queue.Queue[dict[str, Any]]] = []
        for q in list(_SUBSCRIBERS):
            try:
                if q.full():
                    try:
                        q.get_nowait()
                    except queue.Empty:
                        pass
                q.put_nowait(ev)
            except Exception:
                dead.append(q)
        for q in dead:
            _SUBSCRIBERS.discard(q)
    return ev


def subscribe() -> queue.Queue[dict[str, Any]]:
    q: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=256)
    with _BUS_LOCK:
        _SUBSCRIBERS.add(q)
    return q


def unsubscribe(q: queue.Queue[dict[str, Any]]) -> None:
    with _BUS_LOCK:
        _SUBSCRIBERS.discard(q)


def _store_run(run: dict[str, Any]) -> None:
    with _BUS_LOCK:
        rid = str(run["id"])
        _RUNS[rid] = run
        if rid in _RUN_ORDER:
            _RUN_ORDER.remove(rid)
        _RUN_ORDER.appendleft(rid)
        while len(_RUNS) > MAX_LIVE_RUNS:
            oldest = next((k for k in list(_RUNS.keys()) if k not in _RUN_ORDER), None)
            if oldest:
                _RUNS.pop(oldest, None)
            else:
                break


def _update_step(run: dict[str, Any], step_id: str, **updates: Any) -> dict[str, Any] | None:
    with _BUS_LOCK:
        for st in run.get("steps") or []:
            if st.get("step_id") == step_id:
                st.update(updates)
                return dict(st)
    return None


def _append_thought(run: dict[str, Any], step_id: str | None, text: str) -> None:
    clean = str(text or "").strip()
    if not clean:
        return
    with _BUS_LOCK:
        if step_id is None:
            arr = run.setdefault("manager_thoughts", [])
            if not arr or arr[-1] != clean:
                arr.append(clean)
        else:
            for st in run.get("steps") or []:
                if st.get("step_id") == step_id:
                    arr = st.setdefault("thoughts", [])
                    if not arr or arr[-1] != clean:
                        arr.append(clean)
                    break


def get_run(run_id: str) -> dict[str, Any] | None:
    with _BUS_LOCK:
        r = _RUNS.get(str(run_id or ""))
        return _copy_run(r) if r else None


def get_live_state(limit: int = 20) -> dict[str, Any]:
    """Snapshot for initial Delegation Object mount and SSE hydration."""
    reg = agent_registry.list_registry(include_live=True)
    with _BUS_LOCK:
        runs = [_copy_run(_RUNS[rid]) for rid in list(_RUN_ORDER)[: max(1, min(limit, MAX_LIVE_RUNS))] if rid in _RUNS]
        seq = _EVENT_SEQ
    active = [r for r in runs if r.get("status") in ("planning", "running", "synthesizing")]
    return {
        "seq": seq,
        "manager": get_manager(),
        "categories": reg["categories"],
        "agents": reg["agents"],
        "active_count": len(active),
        "runs": runs,
        "recent_log": _load_log()[:25],
    }


# ── Thought & Summary Parsing ────────────────────────────────────────────────

def _extract_thought_and_summary(raw_text: str, *, fallback_thought: str = "") -> tuple[str, str, str]:
    """Split an agent's output into (thought, summary, clean_output)."""
    text = str(raw_text or "").strip()
    thought_parts: list[str] = []

    # 1. Extract <think>...</think> blocks (DeepSeek / Qwen / reasoning models)
    for m in re.finditer(r"<think>([\s\S]*?)</think>", text, flags=re.IGNORECASE):
        inner = m.group(1).strip()
        if inner:
            thought_parts.append(inner)
    text = re.sub(r"<think>[\s\S]*?</think>", "", text, flags=re.IGNORECASE).strip()

    # 2. Extract THOUGHT: / SUMMARY: / RESULT: structured sections if present
    summary = ""
    output = text
    m_struct = re.match(
        r"^\s*(?:\*{0,2})THOUGHT(?:\*{0,2})\s*:\s*([\s\S]*?)\n+\s*(?:\*{0,2})SUMMARY(?:\*{0,2})\s*:\s*([\s\S]*?)(?:\n+\s*(?:\*{0,2})RESULT(?:\*{0,2})\s*:\s*([\s\S]*))?$",
        text,
        flags=re.IGNORECASE,
    )
    if m_struct:
        t_part = m_struct.group(1).strip()
        s_part = m_struct.group(2).strip()
        r_part = (m_struct.group(3) or "").strip()
        if t_part:
            thought_parts.append(t_part)
        summary = s_part
        output = r_part or s_part
    else:
        m_t = re.match(r"^\s*(?:\*{0,2})THOUGHT(?:\*{0,2})\s*:\s*(.+?)\n+([\s\S]+)$", text, flags=re.IGNORECASE)
        if m_t:
            thought_parts.append(m_t.group(1).strip())
            output = m_t.group(2).strip()
        m_s = re.match(r"^\s*(?:\*{0,2})SUMMARY(?:\*{0,2})\s*:\s*(.+?)(?:\n+([\s\S]*))?$", output, flags=re.IGNORECASE)
        if m_s:
            summary = m_s.group(1).strip()
            if (m_s.group(2) or "").strip():
                output = re.sub(r"^\s*(?:\*{0,2})RESULT(?:\*{0,2})\s*:\s*", "", m_s.group(2).strip(), flags=re.IGNORECASE)

    thought = "\n".join(p for p in thought_parts if p).strip() or fallback_thought
    if not summary:
        summary = _summarize_text(output)
    return thought[:900], summary[:340], output


def _summarize_text(text: str, max_len: int = 220) -> str:
    clean = re.sub(r"```[\s\S]*?```", " [code block] ", str(text or ""))
    clean = re.sub(r"!\[[^\]]*\]\([^)]+\)", " [generated media] ", clean)
    clean = re.sub(r"[#*_>`]+", " ", clean)
    clean = re.sub(r"\s+", " ", clean).strip()
    if len(clean) <= max_len:
        return clean
    cut = clean[:max_len].rsplit(" ", 1)[0]
    return (cut or clean[:max_len]).rstrip(".,;:") + "…"


# ── Routing & Multi-Agent Decomposition ──────────────────────────────────────

def choose_agent_for_task(task: str) -> tuple[str, str]:
    """Classify a free-form task and return (canonical_agent_id, reason)."""
    s = f" {str(task or '').lower()} "
    if re.search(r"\b(video|clip|reel|animation|animate|render\s+video|kling|wan|sora|veo)\b", s):
        return "higgsfield", "Video generation task routed to Higgsfield"
    if re.search(r"\b(image|picture|photo|logo|poster|illustration|artwork|draw|generate\s+an?\s+image|flux|imagen)\b", s):
        return "higgsfield", "Image generation task routed to Higgsfield"
    if re.search(r"\b(ui|ux|design\s+system|wireframe|mockup|landing\s+page\s+design|brand\s+kit|figma|design\s+brief|redesign)\b", s):
        return "opendesign", "Design brief task routed to Open Design"
    if re.search(r"\b(comic|storyboard|scene\s+edit|proof\s+sheet|carmic)\b", s):
        return "carmic", "Scene/comic task routed to Carmic"
    if re.search(r"\b(hologram|3d\s+model|cad|particle|stl|obj|glb|holo\s+studio)\b", s):
        return "holo-studio", "3D hologram task routed to Holo Studio"
    if re.search(r"\b(code|debug|refactor|fix\s+bug|unit\s+test|pull\s+request|typescript|python|rust|sql|api\s+endpoint|build\s+error|repo)\b", s):
        return "opencode", "Coding/engineering task routed to OpenCode"
    if re.search(r"\b(team\s+of\s+agents|multi[- ]?agent|swarm|squad|bot\s*hq|multiple\s+specialists|review\s+and\s+build)\b", s):
        return "bothq", "Multi-agent specialist task routed to Bot HQ"
    if re.search(r"\b(mausbot|openmausbot|routine|browser\s+bot|personal\s+bot|team\s+bot)\b", s):
        return "openmausbot", "Personal/multi-bot workspace task routed to OpenMausBot"
    if re.search(r"\b(email\s+draft|draft\s+email|remote\s+mac|slack|texting[- ]?style|bot\s*kit)\b", s):
        return "botkit", "Bot Kit workflow routed to Bot Kit"
    if re.search(r"\b(whatsapp|wha\s*gwan|client\s+reply|follow[- ]?up\s+client)\b", s):
        return "wahgwan", "WhatsApp/client inbox task routed to Wha Gwan"
    if re.search(r"\b(quest|habit|hes|efficiency|daily\s+plan|workout|routine\s+score)\b", s):
        return "hes", "Personal efficiency task routed to HES"
    if re.search(r"\b(trading|deriv|forex|candlestick|strategy\s+lab|quantgent)\b", s):
        return "quantgent", "Trading analysis routed to Quantgent"
    if re.search(r"\b(osint|security\s+audit|vulnerability|threat|chappa|sekki)\b", s):
        return "chappa", "Security/OSINT task routed to Chappa"
    if re.search(r"\b(reddit|youtube|twitter|x\.com|github\s+trending|web\s+research|scrape|agent\s+reach)\b", s):
        return "agent-reach", "Web intelligence task routed to Agent Reach"
    return "openmausbot", "General personal agent task routed to OpenMausBot"


def _decompose_task_heuristically(prompt: str, manager_id: str) -> tuple[str, str, list[dict[str, str]]]:
    """Multi-domain fallback planner when the Manager LLM is unavailable or returns non-JSON."""
    s = f" {str(prompt or '').lower()} "
    subtasks: list[dict[str, str]] = []
    seen: set[str] = set()

    def _add(aid: str, task_text: str, reason: str) -> None:
        if aid in seen or aid not in agent_registry.AGENT_BY_ID:
            return
        if not agent_registry.AGENT_BY_ID[aid].get("delegatable"):
            return
        seen.add(aid)
        subtasks.append({"agent": aid, "task": task_text, "reason": reason})

    # Explicit mentions of agents by name/alias
    for a in agent_registry.AGENTS:
        if not a.get("delegatable") or a["id"] == "hermes":
            continue
        names = [a["id"], a["label"].lower()]
        for n in names:
            if len(n) >= 4 and re.search(r"\b" + re.escape(n) + r"\b", s):
                _add(a["id"], f"Handle the {a['label']} portion of this request: {prompt}", f"Explicitly requested {a['label']}")
                break

    # Domain signal detection (supports multi-agent prompts like "design + code + image + research")
    domain_rules = [
        ("agent-reach", r"\b(research|competitor|market\s+analysis|reddit|youtube|github\s+trending|web\s+intel|compare\s+sources)\b",
         f"Research background, competitors, and key references for: {prompt}", "Needs web & social intelligence"),
        ("opendesign", r"\b(ui|ux|design|wireframe|mockup|layout|brand\s+kit|landing\s+page|typography|color\s+palette)\b",
         f"Create the visual/UX design direction, layout, and component tokens for: {prompt}", "Needs UI/UX & visual design brief"),
        ("higgsfield", r"\b(generate\s+an?\s+image|hero\s+image|artwork|illustration|poster|logo\s+image|render\s+video|generate\s+a?\s*video|clip|reel)\b",
         f"Generate the visual/media asset requested in: {prompt}", "Needs AI image/video generation"),
        ("opencode", r"\b(code|implement|build\s+the|react|python|typescript|api|endpoint|refactor|debug|fix\s+bug|unit\s+test|script)\b",
         f"Implement the engineering/code solution with exact files & tests for: {prompt}", "Needs coding & implementation"),
        ("carmic", r"\b(comic|storyboard|scene\s+list|proof\s+sheet|motion\s+comic)\b",
         f"Create the scene/shot list and comic layout for: {prompt}", "Needs comic/scene direction"),
        ("holo-studio", r"\b(hologram|3d\s+model|cad|particle\s+morph)\b",
         f"Design the 3D hologram geometry and callouts for: {prompt}", "Needs 3D hologram lab"),
        ("wahgwan", r"\b(whatsapp|client\s+message|client\s+reply|follow[- ]?up\s+client)\b",
         f"Draft the WhatsApp/client communication for: {prompt}", "Needs WhatsApp client messaging"),
        ("botkit", r"\b(email\s+draft|draft\s+email|slack\s+message|remote\s+mac)\b",
         f"Prepare the email/Slack/Bot Kit action for: {prompt}", "Needs Bot Kit workflow"),
        ("hes", r"\b(habit|quest|schedule|daily\s+plan|productivity|workout)\b",
         f"Build the personal efficiency plan & quests for: {prompt}", "Needs HES planning"),
        ("quantgent", r"\b(trading|deriv|forex|strategy\s+lab|candlestick|market\s+setup)\b",
         f"Analyze the trading setup and risk parameters for: {prompt}", "Needs Quantgent trading analysis"),
        ("chappa", r"\b(security|osint|threat\s+model|audit|harden|vulnerability)\b",
         f"Perform a defensive security & threat review for: {prompt}", "Needs Chappa security analysis"),
        ("bothq", r"\b(squad|swarm|multi[- ]?agent\s+review|bot\s*hq)\b",
         f"Run a multi-specialist squad review for: {prompt}", "Needs Bot HQ specialist squad"),
        ("openmausbot", r"\b(mausbot|openmausbot|browser\s+bot|personal\s+bot|routine)\b",
         f"Execute the personal/multi-bot workflow for: {prompt}", "Needs OpenMausBot workspace"),
    ]
    for aid, pattern, subtask_text, reason in domain_rules:
        if len(subtasks) >= 4:
            break
        if re.search(pattern, s):
            _add(aid, subtask_text, reason)

    if not subtasks:
        best_id, best_reason = choose_agent_for_task(prompt)
        _add(best_id, prompt, best_reason)

    mgr_label = agent_registry.AGENT_BY_ID.get(manager_id, {}).get("label", manager_id)
    picked_labels = ", ".join(agent_registry.AGENT_BY_ID[st["agent"]]["label"] for st in subtasks)
    thought = (
        f"As Manager ({mgr_label}), I analyzed the prompt and mapped it to {len(subtasks)} specialist "
        f"{'agent' if len(subtasks) == 1 else 'agents'}: {picked_labels}."
    )
    plan_summary = f"Dispatching {len(subtasks)} {'task' if len(subtasks) == 1 else 'parallel tasks'} → {picked_labels}"
    return thought, plan_summary, subtasks


def _plan_with_manager(
    manager_id: str,
    prompt: str,
    *,
    preferred_agents: list[str] | None = None,
    model_override: str = "",
) -> tuple[str, str, list[dict[str, str]]]:
    """Have the selected Manager plan which specialist agents to delegate to."""
    if preferred_agents:
        clean_agents: list[str] = []
        for raw in preferred_agents:
            rid = agent_registry.resolve_agent_id(str(raw or ""))
            if rid and rid not in clean_agents and agent_registry.AGENT_BY_ID[rid].get("delegatable"):
                clean_agents.append(rid)
        if clean_agents:
            mgr_label = agent_registry.AGENT_BY_ID.get(manager_id, {}).get("label", manager_id)
            labels = ", ".join(agent_registry.AGENT_BY_ID[a]["label"] for a in clean_agents)
            subtasks = [
                {
                    "agent": aid,
                    "task": prompt if len(clean_agents) == 1 else f"[{agent_registry.AGENT_BY_ID[aid]['label']} focus] {prompt}",
                    "reason": f"Assigned directly by {mgr_label}",
                }
                for aid in clean_agents[:4]
            ]
            return (
                f"{mgr_label} is dispatching directly to {labels}.",
                f"Direct squad dispatch → {labels}",
                subtasks,
            )

    # Try Manager LLM planner for intelligent multi-agent decomposition
    try:
        from api import assimilis_provider
        mgr_spec = agent_registry.AGENT_BY_ID.get(manager_id, {"label": manager_id})
        mgr_model = _effective_model_for(manager_id, override=model_override)
        roster_lines = [
            f"- {a['id']} ({a['label']}, {a['category_label']}): {a['info']}"
            for a in agent_registry.AGENTS
            if a.get("delegatable")
        ]
        planner_sys = (
            f"You are {mgr_spec['label']}, currently acting as the Assimilis Delegation Manager.\n"
            "Analyze the user's prompt and decide which 1 to 4 specialist agents should handle it.\n"
            "Available Assimilis agents:\n" + "\n".join(roster_lines) + "\n\n"
            "Reply with ONLY raw JSON (no markdown fences) using this exact schema:\n"
            '{"thought":"1-2 sentences of your manager reasoning","plan_summary":"short 1-line plan",'
            '"subtasks":[{"agent":"<agent_id>","task":"<clear task for that agent>","reason":"<why this agent>"}]}'
        )
        ans = assimilis_provider.complete_text(
            mgr_model,
            [{"role": "user", "content": prompt}],
            system_prompt=planner_sys,
        )
        raw = str(ans.get("text") or "").strip()
        raw = re.sub(r"<think>[\s\S]*?</think>", "", raw, flags=re.IGNORECASE).strip()
        m_json = re.search(r"\{[\s\S]*\}", raw)
        if m_json:
            parsed = json.loads(m_json.group(0))
            raw_subs = parsed.get("subtasks") if isinstance(parsed, dict) else None
            valid_subs: list[dict[str, str]] = []
            seen: set[str] = set()
            if isinstance(raw_subs, list):
                for item in raw_subs[:4]:
                    if not isinstance(item, dict):
                        continue
                    aid = agent_registry.resolve_agent_id(str(item.get("agent") or ""))
                    t_txt = str(item.get("task") or "").strip()
                    if aid and t_txt and aid not in seen and agent_registry.AGENT_BY_ID[aid].get("delegatable"):
                        seen.add(aid)
                        valid_subs.append({
                            "agent": aid,
                            "task": t_txt,
                            "reason": str(item.get("reason") or f"Delegated by {mgr_spec['label']}")[:180],
                        })
            if valid_subs:
                thought = str(parsed.get("thought") or "").strip() or (
                    f"{mgr_spec['label']} planned {len(valid_subs)} specialist delegation(s)."
                )
                plan_summary = str(parsed.get("plan_summary") or "").strip() or (
                    "Dispatching → " + ", ".join(agent_registry.AGENT_BY_ID[s["agent"]]["label"] for s in valid_subs)
                )
                return thought[:600], plan_summary[:240], valid_subs
    except Exception as exc:
        logger.debug("Manager LLM planner fell back to heuristic routing: %s", exc)

    return _decompose_task_heuristically(prompt, manager_id)


def _synthesize_with_manager(
    manager_id: str,
    prompt: str,
    steps: list[dict[str, Any]],
    *,
    model_override: str = "",
) -> tuple[str, str]:
    """Combine specialist results into a Manager final summary + output."""
    if len(steps) == 1:
        st = steps[0]
        if st.get("ok"):
            return (
                str(st.get("summary") or _summarize_text(st.get("output") or "")),
                str(st.get("output") or st.get("summary") or ""),
            )
        err = str(st.get("error") or "Agent did not complete.")
        return f"{st.get('agent_label', st.get('agent'))} reported an error: {err}", err

    # Multi-agent synthesis
    digest_parts: list[str] = []
    for st in steps:
        lbl = st.get("agent_label") or st.get("agent")
        if st.get("ok"):
            digest_parts.append(f"### {lbl}\n**Summary:** {st.get('summary') or 'Done'}\n\n{str(st.get('output') or '')[:2200]}")
        else:
            digest_parts.append(f"### {lbl}\n**Error:** {st.get('error') or 'Failed'}")
    combined_fallback = "\n\n---\n\n".join(digest_parts)
    ok_labels = [str(s.get("agent_label") or s.get("agent")) for s in steps if s.get("ok")]
    summary_fallback = (
        f"Completed {len(ok_labels)}/{len(steps)} delegated tasks ({', '.join(ok_labels)})."
        if ok_labels
        else "Delegated tasks encountered errors — see agent cards above."
    )

    try:
        from api import assimilis_provider
        mgr_spec = agent_registry.AGENT_BY_ID.get(manager_id, {"label": manager_id})
        mgr_model = _effective_model_for(manager_id, override=model_override)
        syn_sys = (
            f"You are {mgr_spec['label']}, the Assimilis Delegation Manager. "
            "Synthesize the specialist agents' outputs below into one concise, cohesive answer for the owner.\n"
            "Start with `SUMMARY: <1-2 sentence executive summary>` followed by `RESULT:` and the unified answer."
        )
        ans = assimilis_provider.complete_text(
            mgr_model,
            [{"role": "user", "content": f"Original request:\n{prompt}\n\nSpecialist outputs:\n{combined_fallback[:9000]}"}],
            system_prompt=syn_sys,
        )
        raw = str(ans.get("text") or "").strip()
        if raw:
            _, s_txt, o_txt = _extract_thought_and_summary(raw)
            return s_txt or summary_fallback, o_txt or combined_fallback
    except Exception:
        pass

    return summary_fallback, combined_fallback


# ── Helpers for Single-Agent Execution ───────────────────────────────────────

def _effective_model_for(agent_id: str, override: str = "") -> str:
    if override and override.strip():
        return override.strip()
    try:
        from api import agent_models
        saved = agent_models.model_for(agent_id)
        if saved and saved.get("model"):
            return str(saved["model"])
    except Exception:
        pass
    return "auto"


def _save_opendesign_brief(task: str, content: str, model_used: str) -> str:
    folder = _state_dir() / "opendesign_briefs"
    folder.mkdir(parents=True, exist_ok=True)
    slug = re.sub(r"[^a-z0-9]+", "-", task.lower()).strip("-")[:42] or "design-brief"
    fname = f"{time.strftime('%Y%m%d-%H%M%S')}-{slug}.md"
    dest = folder / fname
    header = f"# Open Design Brief\n\n- Prompt: {task}\n- Model: `{model_used}`\n- Created: {time.strftime('%Y-%m-%d %H:%M:%S UTC', time.gmtime())}\n\n---\n\n"
    dest.write_text(header + content, encoding="utf-8")
    return str(dest)


def _summon_panel_best_effort(title: str, body: str, *, media: str = "text", src: str = "") -> None:
    try:
        from api import hud_panels
        payload: dict[str, Any] = {"media": media, "title": title[:80]}
        if media == "text":
            payload["body"] = body[:12000]
        elif src:
            payload["src"] = src
        hud_panels.summon(payload)
    except Exception:
        pass


def _execute_single_agent(
    agent_id: str,
    clean_task: str,
    full_prompt: str,
    chosen_model: str,
    *,
    bot_name: str = "",
    bots: list[str] | None = None,
    mode: str = "handoff",
    model_override: str = "",
    show_panel: bool = False,
    structured_thoughts: bool = False,
    on_thought: Any = None,
) -> dict[str, Any]:
    """Execute one specialist agent and return a partial result dict."""
    spec = agent_registry.AGENT_BY_ID[agent_id]
    out: dict[str, Any] = {}
    suffix = _STRUCTURED_OUTPUT_INSTRUCTION if structured_thoughts else ""

    def _note(msg: str) -> None:
        if callable(on_thought):
            try:
                on_thought(msg)
            except Exception:
                pass

    # 1. OpenMausBot (multi-bot personal & team agent)
    if agent_id == "openmausbot":
        from api import openmausbot_proxy
        if openmausbot_proxy.status().get("built") or openmausbot_proxy.status().get("available"):
            _note(f"Connecting to OpenMausBot workspace ({bot_name or 'primary MausBot'})…")
            omb_res = openmausbot_proxy.delegate_to_bot(
                full_prompt,
                bot_name=bot_name,
                wait_seconds=35.0,
            )
            out.update({
                "via": "openmausbot",
                "bot_id": omb_res.get("bot_id", ""),
                "bot_name": omb_res.get("bot_name", "MausBot"),
                "thread_id": omb_res.get("thread_id", ""),
                "pending": bool(omb_res.get("pending")),
                "text": omb_res.get("text", ""),
            })
        else:
            from api import assimilis_provider
            _note(f"Running {bot_name or 'MausBot'} via Assimilis unified model ({chosen_model})…")
            ans = assimilis_provider.complete_text(
                chosen_model,
                [{"role": "user", "content": full_prompt}],
                system_prompt=f"You are {bot_name or 'MausBot'} inside OpenMausBot. Answer helpfully and concisely." + suffix,
            )
            out.update({"via": "assimilis_provider_fallback", "text": ans.get("text", ""), "model": ans.get("model", chosen_model)})

    # 2. OpenCode (coding & engineering agent)
    elif agent_id == "opencode":
        from api import opencode_proxy
        _note(f"Opening OpenCode coding session with model {chosen_model}…")
        oc_ref = opencode_proxy.core_model_ref(model=model_override).get("opencode") if model_override else opencode_proxy.core_model_ref().get("opencode")
        st, sess = opencode_proxy.call("POST", "/session", {"title": f"Delegated: {clean_task[:50]}"})
        if st < 300 and isinstance(sess, dict) and sess.get("id"):
            sid = str(sess["id"])
            _note(f"OpenCode session {sid[:10]} active — analyzing codebase & drafting changes…")
            msg_body: dict[str, Any] = {"parts": [{"type": "text", "text": full_prompt}]}
            if oc_ref and "/" in oc_ref:
                pid, mid = oc_ref.split("/", 1)
                msg_body["model"] = {"providerID": pid, "modelID": mid}
            st2, res2 = opencode_proxy.call("POST", f"/session/{sid}/message", msg_body)
            if st2 < 300 and isinstance(res2, dict):
                parts = [p.get("text", "") for p in (res2.get("parts") or []) if isinstance(p, dict) and p.get("type") == "text"]
                text = "\n".join(t for t in parts if t).strip() or str(res2.get("text") or "").strip()
                out.update({"via": "opencode", "session_id": sid, "model": oc_ref or chosen_model, "text": text or "OpenCode completed the turn."})
            else:
                raise RuntimeError(f"OpenCode returned HTTP {st2}")
        else:
            from api import assimilis_provider
            _note(f"OpenCode server offline — running OpenCode persona on unified model {chosen_model}…")
            ans = assimilis_provider.complete_text(
                chosen_model,
                [{"role": "user", "content": full_prompt}],
                system_prompt=_AGENT_SYSTEM_PROMPTS["opencode"] + suffix,
            )
            out.update({"via": "assimilis_provider_fallback", "text": ans.get("text", ""), "model": ans.get("model", chosen_model)})

    # 3. Open Design (design briefs, UI systems & brand kits)
    elif agent_id == "opendesign":
        from api import assimilis_provider
        _note(f"Drafting UI/brand design system brief with {chosen_model}…")
        ans = assimilis_provider.complete_text(
            chosen_model,
            [{"role": "user", "content": full_prompt}],
            system_prompt=_AGENT_SYSTEM_PROMPTS["opendesign"] + suffix,
        )
        text = str(ans.get("text") or "").strip()
        used_model = str(ans.get("model") or chosen_model)
        brief_path = _save_opendesign_brief(clean_task, text, used_model)
        out.update({"via": "opendesign", "model": used_model, "text": text, "brief_path": brief_path})

    # 4. Higgsfield (AI image & video generation studio)
    elif agent_id == "higgsfield":
        from api import world_studio
        is_video = bool(re.search(r"\b(video|clip|animate|animation|motion|kling|wan|sora|veo)\b", clean_task.lower()))
        studio_model = model_override if model_override and model_override not in ("auto", "default") else ""
        if is_video:
            _note("Preparing video generation job in Higgsfield Studio…")
            run = world_studio.make_video({"prompt": clean_task, **({"model": studio_model} if studio_model else {})})
            url = str(run.get("url") or "")
            out.update({
                "via": "higgsfield", "media_kind": "video", "media_url": url,
                "model": str(run.get("label") or studio_model or "higgsfield"),
                "text": f"Generated video with **{run.get('label') or 'Higgsfield'}**: {url}",
            })
            if show_panel and url:
                _summon_panel_best_effort("Higgsfield · Video", "", media="video", src=url)
        else:
            _note("Rendering image asset in Higgsfield Studio…")
            run = world_studio.make_image({"prompt": clean_task, **({"model": studio_model} if studio_model else {})})
            url = str(run.get("url") or "")
            out.update({
                "via": "higgsfield", "media_kind": "image", "media_url": url,
                "model": str(run.get("label") or studio_model or "higgsfield"),
                "text": f"Generated image with **{run.get('label') or 'Higgsfield'}**:\n\n![{clean_task[:60]}]({url})",
            })
            if show_panel and url:
                _summon_panel_best_effort("Higgsfield · Image", "", media="image", src=url)

    # 5. Bot Kit
    elif agent_id == "botkit":
        from api import world_botkit
        _note(f"Handing off to Bot Kit profile '{bot_name or 'default'}'…")
        rpc_res, rpc_status = world_botkit.handle_rpc({
            "method": "prompt.submit",
            "params": {"text": full_prompt, "profile": bot_name or "default"},
        })
        if rpc_status >= 300:
            raise RuntimeError(str(rpc_res.get("error") or f"Bot Kit returned HTTP {rpc_status}"))
        reply_text = ""
        for ev in rpc_res.get("events") or []:
            if isinstance(ev, dict) and ev.get("type") == "message.complete":
                reply_text = str((ev.get("payload") or {}).get("text") or "").strip()
        out.update({"via": "botkit", "profile": bot_name or "default", "text": reply_text or "Delegated to Bot Kit."})

    # 6. Bot HQ / All Agents in One
    elif agent_id == "bothq":
        from api import assimilis_provider
        squad = [str(b).strip() for b in (bots or ["Lead", "Coder", "Researcher", "Reviewer"]) if str(b).strip()][:5]
        _note(f"Coordinating Bot HQ squad ({', '.join(squad)}) in {mode} mode…")
        sys_prompt = (
            f"{_AGENT_SYSTEM_PROMPTS['bothq']}\n"
            f"Active squad roles ({mode}): {', '.join(squad)}.\n"
            "Structure the response with a short section per active specialist, then a Final Synthesis."
            + suffix
        )
        ans = assimilis_provider.complete_text(
            chosen_model,
            [{"role": "user", "content": full_prompt}],
            system_prompt=sys_prompt,
        )
        out.update({
            "via": "bothq",
            "squad": squad,
            "mode": mode,
            "model": str(ans.get("model") or chosen_model),
            "text": str(ans.get("text") or "").strip(),
        })

    # 7. All other specialized Assimilis agents
    else:
        from api import assimilis_provider
        _note(f"Executing {spec['label']} specialist workflow with {chosen_model}…")
        sys_prompt = _AGENT_SYSTEM_PROMPTS.get(agent_id, f"You are {spec['label']} ({spec['info']}). Complete the delegated task cleanly.") + suffix
        ans = assimilis_provider.complete_text(
            chosen_model,
            [{"role": "user", "content": full_prompt}],
            system_prompt=sys_prompt,
        )
        out.update({
            "via": "assimilis_provider",
            "model": str(ans.get("model") or chosen_model),
            "text": str(ans.get("text") or "").strip(),
        })

    return out


# ── Multi-Agent Auto-Run Orchestrator ────────────────────────────────────────

def orchestrate_run(
    prompt: str,
    *,
    manager: str = "",
    agents: list[str] | None = None,
    model: str = "",
    context: str = "",
    source: str = "delegation-object",
    show_panel: bool = False,
    wait: bool = False,
) -> tuple[dict[str, Any], int]:
    """Start a live, manager-led multi-agent delegation run.

    Streams real-time thoughts, status, and work summaries for the Manager and every
    delegated specialist agent over the live SSE bus. Returns immediately (HTTP 202)
    unless ``wait=True`` (HTTP 200).
    """
    clean_prompt = str(prompt or "").strip()
    if not clean_prompt:
        return {"ok": False, "error": "prompt is required"}, 400

    mgr_id = agent_registry.resolve_agent_id(manager) if manager else None
    if not mgr_id or mgr_id not in agent_registry.AGENT_BY_ID:
        mgr_id = get_manager()
    mgr_spec = agent_registry.AGENT_BY_ID[mgr_id]

    run_id = "run_" + uuid.uuid4().hex[:12]
    started_mono = time.monotonic()
    run_obj: dict[str, Any] = {
        "id": run_id,
        "prompt": clean_prompt,
        "source": str(source or "delegation-object"),
        "manager": mgr_id,
        "manager_label": mgr_spec["label"],
        "manager_icon": mgr_spec.get("icon") or mgr_id,
        "manager_accent": mgr_spec.get("accent") or "#a855f7",
        "status": "planning",
        "manager_thoughts": [],
        "plan_summary": "",
        "steps": [],
        "final_summary": "",
        "final_output": "",
        "ok": True,
        "started_at": _utc_now(),
        "completed_at": "",
        "elapsed_ms": 0,
    }
    _store_run(run_obj)
    _emit("run.started", _copy_run(run_obj))

    def _worker() -> None:
        try:
            init_thought = f"Reviewing prompt and choosing the best Assimilis agents for this work…"
            _append_thought(run_obj, None, init_thought)
            _emit("manager.thinking", {"run_id": run_id, "manager": mgr_id, "manager_label": mgr_spec["label"], "thought": init_thought})

            plan_thought, plan_summary, subtasks = _plan_with_manager(
                mgr_id,
                clean_prompt,
                preferred_agents=agents,
                model_override=model,
            )
            _append_thought(run_obj, None, plan_thought)
            _emit("manager.thinking", {"run_id": run_id, "manager": mgr_id, "manager_label": mgr_spec["label"], "thought": plan_thought})

            step_records: list[dict[str, Any]] = []
            for idx, sub in enumerate(subtasks):
                aid = sub["agent"]
                aspec = agent_registry.AGENT_BY_ID[aid]
                step_records.append({
                    "step_id": f"{run_id}_s{idx + 1}",
                    "agent": aid,
                    "agent_label": aspec["label"],
                    "agent_icon": aspec.get("icon") or aid,
                    "agent_accent": aspec.get("accent") or "#38bdf8",
                    "category": aspec["category"],
                    "category_label": aspec["category_label"],
                    "multi_agent": bool(aspec.get("multi_agent")),
                    "url": aspec.get("url") or "",
                    "task": sub["task"],
                    "reason": sub.get("reason") or "",
                    "model": _effective_model_for(aid, override=model),
                    "status": "queued",
                    "thoughts": [],
                    "summary": "",
                    "output": "",
                    "via": "",
                    "media_kind": "",
                    "media_url": "",
                    "brief_path": "",
                    "ok": True,
                    "error": "",
                    "elapsed_ms": 0,
                })

            with _BUS_LOCK:
                run_obj["status"] = "running"
                run_obj["plan_summary"] = plan_summary
                run_obj["steps"] = step_records

            _emit("manager.plan", {
                "run_id": run_id,
                "manager": mgr_id,
                "manager_label": mgr_spec["label"],
                "plan_summary": plan_summary,
                "steps": _copy_run(run_obj)["steps"],
            })

            def _run_step(st: dict[str, Any]) -> None:
                step_id = st["step_id"]
                aid = st["agent"]
                aspec = agent_registry.AGENT_BY_ID[aid]
                step_t0 = time.monotonic()
                chosen_model = st["model"]

                _update_step(run_obj, step_id, status="thinking")
                _emit("agent.status", {
                    "run_id": run_id, "step_id": step_id, "agent": aid,
                    "agent_label": aspec["label"], "status": "thinking", "model": chosen_model,
                })

                def _on_thought(msg: str) -> None:
                    _append_thought(run_obj, step_id, msg)
                    _emit("agent.thought", {
                        "run_id": run_id, "step_id": step_id, "agent": aid,
                        "agent_label": aspec["label"], "thought": msg,
                    })

                _on_thought(f"Picked up task from {mgr_spec['label']}: {st['task'][:160]}")

                _update_step(run_obj, step_id, status="working")
                _emit("agent.status", {
                    "run_id": run_id, "step_id": step_id, "agent": aid,
                    "agent_label": aspec["label"], "status": "working", "model": chosen_model,
                })

                full_p = f"{st['task']}\n\nContext:\n{context.strip()}" if context and context.strip() else st["task"]
                try:
                    raw_res = _execute_single_agent(
                        aid,
                        st["task"],
                        full_p,
                        chosen_model,
                        model_override=model,
                        show_panel=show_panel,
                        structured_thoughts=True,
                        on_thought=_on_thought,
                    )
                    raw_text = str(raw_res.get("text") or "").strip()
                    thought_txt, summary_txt, clean_output = _extract_thought_and_summary(
                        raw_text,
                        fallback_thought=f"Completed work for {mgr_spec['label']} using {raw_res.get('model') or chosen_model}.",
                    )
                    if thought_txt:
                        _on_thought(thought_txt)
                    elapsed_s = int((time.monotonic() - step_t0) * 1000)
                    updated = _update_step(
                        run_obj,
                        step_id,
                        status="done",
                        ok=True,
                        summary=summary_txt or f"{aspec['label']} completed the delegated task.",
                        output=clean_output or raw_text,
                        model=str(raw_res.get("model") or chosen_model),
                        via=str(raw_res.get("via") or ""),
                        media_kind=str(raw_res.get("media_kind") or ""),
                        media_url=str(raw_res.get("media_url") or ""),
                        brief_path=str(raw_res.get("brief_path") or ""),
                        elapsed_ms=elapsed_s,
                    )
                    _emit("agent.summary", {"run_id": run_id, **(updated or {})})
                except Exception as exc:
                    err_txt = str(exc)[:400]
                    elapsed_s = int((time.monotonic() - step_t0) * 1000)
                    _on_thought(f"Encountered an issue: {err_txt[:180]}")
                    updated = _update_step(
                        run_obj,
                        step_id,
                        status="error",
                        ok=False,
                        error=err_txt,
                        summary=f"Could not complete: {err_txt[:160]}",
                        elapsed_ms=elapsed_s,
                    )
                    _emit("agent.summary", {"run_id": run_id, **(updated or {})})

            # Execute all planned specialist tasks concurrently
            max_w = max(1, min(4, len(step_records)))
            with concurrent.futures.ThreadPoolExecutor(max_workers=max_w) as pool:
                futs = [pool.submit(_run_step, st) for st in step_records]
                for fut in concurrent.futures.as_completed(futs):
                    try:
                        fut.result()
                    except Exception:
                        pass

            # Manager synthesis phase
            with _BUS_LOCK:
                run_obj["status"] = "synthesizing"
            syn_thought = f"All {len(step_records)} specialist {'agent' if len(step_records) == 1 else 'agents'} reported back — synthesizing final summary…"
            _append_thought(run_obj, None, syn_thought)
            _emit("run.synthesizing", {"run_id": run_id, "manager": mgr_id, "manager_label": mgr_spec["label"], "thought": syn_thought})

            final_summary, final_output = _synthesize_with_manager(
                mgr_id,
                clean_prompt,
                run_obj["steps"],
                model_override=model,
            )
            any_ok = any(bool(s.get("ok")) for s in run_obj["steps"])
            elapsed_total = int((time.monotonic() - started_mono) * 1000)
            with _BUS_LOCK:
                run_obj["status"] = "done" if any_ok else "error"
                run_obj["ok"] = any_ok
                run_obj["final_summary"] = final_summary
                run_obj["final_output"] = final_output
                run_obj["elapsed_ms"] = elapsed_total
                run_obj["completed_at"] = _utc_now()

            snap = _copy_run(run_obj)
            _emit("run.completed", snap)

            if show_panel and final_output:
                _summon_panel_best_effort(f"{mgr_spec['label']} · Delegation Result", final_output, media="text")

            try:
                _append_log({
                    "id": run_id,
                    "agent": run_obj["steps"][0]["agent"] if len(run_obj["steps"]) == 1 else mgr_id,
                    "agent_label": (
                        run_obj["steps"][0]["agent_label"]
                        if len(run_obj["steps"]) == 1
                        else f"{mgr_spec['label']} ({len(run_obj['steps'])} agents)"
                    ),
                    "manager": mgr_id,
                    "manager_label": mgr_spec["label"],
                    "agents": [s["agent"] for s in run_obj["steps"]],
                    "category": mgr_spec["category"],
                    "task": clean_prompt[:240],
                    "ok": any_ok,
                    "via": "orchestrator",
                    "model": _effective_model_for(mgr_id, override=model),
                    "elapsed_ms": elapsed_total,
                    "created_at": run_obj["completed_at"],
                    "preview": final_summary[:240],
                })
            except Exception:
                pass
        except Exception as exc:
            logger.warning("Delegation orchestrator failed: %s", exc)
            elapsed_total = int((time.monotonic() - started_mono) * 1000)
            with _BUS_LOCK:
                run_obj["status"] = "error"
                run_obj["ok"] = False
                run_obj["final_summary"] = str(exc)[:240]
                run_obj["elapsed_ms"] = elapsed_total
                run_obj["completed_at"] = _utc_now()
            _emit("run.completed", _copy_run(run_obj))

    if wait:
        _worker()
        done_run = get_run(run_id) or _copy_run(run_obj)
        return {"ok": bool(done_run.get("ok")), "run_id": run_id, "run": done_run}, (200 if done_run.get("ok") else 502)

    threading.Thread(target=_worker, name=f"assimilis-deleg-{run_id}", daemon=True).start()
    return {"ok": True, "run_id": run_id, "run": _copy_run(run_obj)}, 202


# ── Single-Agent Delegation (also live-broadcasts to Delegation Object!) ─────

def delegate(
    agent: str,
    task: str,
    *,
    bot_name: str = "",
    bots: list[str] | None = None,
    mode: str = "handoff",
    model: str = "",
    context: str = "",
    show_panel: bool = False,
    delegated_by: str = "assimilis",
) -> tuple[dict[str, Any], int]:
    """Delegate a task to any Assimilis agent (or ``"auto"``) and broadcast live to the Delegation Object."""
    clean_task = str(task or "").strip()
    if not clean_task:
        return {"ok": False, "error": "task is required"}, 400

    raw_agent = str(agent or "auto").strip()
    auto_reason = ""
    if not raw_agent or raw_agent.lower() == "auto":
        agent_id, auto_reason = choose_agent_for_task(clean_task)
    else:
        resolved = agent_registry.resolve_agent_id(raw_agent)
        if not resolved:
            valid = ", ".join(a["id"] for a in agent_registry.AGENTS if a.get("delegatable"))
            return {"ok": False, "error": f"Unknown agent '{raw_agent}'. Available agents: {valid}"}, 400
        agent_id = resolved

    spec = agent_registry.AGENT_BY_ID[agent_id]
    chosen_model = _effective_model_for(agent_id, override=model)
    full_prompt = f"{clean_task}\n\nAdditional context:\n{context.strip()}" if context and context.strip() else clean_task
    started = time.monotonic()
    delegation_id = "del_" + uuid.uuid4().hex[:12]

    # Resolve manager for live visibility in the Delegation Object
    mgr_id = agent_registry.resolve_agent_id(str(delegated_by or "")) or get_manager()
    if mgr_id not in agent_registry.AGENT_BY_ID:
        mgr_id = "hermes"
    mgr_spec = agent_registry.AGENT_BY_ID[mgr_id]
    step_id = f"{delegation_id}_s1"

    step_rec: dict[str, Any] = {
        "step_id": step_id,
        "agent": agent_id,
        "agent_label": spec["label"],
        "agent_icon": spec.get("icon") or agent_id,
        "agent_accent": spec.get("accent") or "#38bdf8",
        "category": spec["category"],
        "category_label": spec["category_label"],
        "multi_agent": bool(spec.get("multi_agent")),
        "url": spec.get("url") or "",
        "task": clean_task,
        "reason": auto_reason or f"Delegated from {delegated_by or mgr_spec['label']}",
        "model": chosen_model,
        "status": "thinking",
        "thoughts": [],
        "summary": "",
        "output": "",
        "via": "",
        "media_kind": "",
        "media_url": "",
        "brief_path": "",
        "ok": True,
        "error": "",
        "elapsed_ms": 0,
    }
    live_run: dict[str, Any] = {
        "id": delegation_id,
        "prompt": clean_task,
        "source": str(delegated_by or "assimilis"),
        "manager": mgr_id,
        "manager_label": mgr_spec["label"],
        "manager_icon": mgr_spec.get("icon") or mgr_id,
        "manager_accent": mgr_spec.get("accent") or "#a855f7",
        "status": "running",
        "manager_thoughts": [auto_reason or f"Delegating task directly to {spec['label']}."],
        "plan_summary": f"Delegated → {spec['label']}",
        "steps": [step_rec],
        "final_summary": "",
        "final_output": "",
        "ok": True,
        "started_at": _utc_now(),
        "completed_at": "",
        "elapsed_ms": 0,
    }
    _store_run(live_run)
    _emit("run.started", _copy_run(live_run))
    _emit("agent.status", {
        "run_id": delegation_id, "step_id": step_id, "agent": agent_id,
        "agent_label": spec["label"], "status": "working", "model": chosen_model,
    })

    result: dict[str, Any] = {
        "ok": True,
        "id": delegation_id,
        "agent": agent_id,
        "agent_label": spec["label"],
        "category": spec["category"],
        "category_label": spec["category_label"],
        "multi_agent": bool(spec.get("multi_agent")),
        "delegated_by": str(delegated_by or "assimilis"),
        "model": chosen_model,
        "url": spec.get("url") or "",
        **({"auto_reason": auto_reason} if auto_reason else {}),
    }

    def _on_thought(msg: str) -> None:
        _append_thought(live_run, step_id, msg)
        _emit("agent.thought", {
            "run_id": delegation_id, "step_id": step_id, "agent": agent_id,
            "agent_label": spec["label"], "thought": msg,
        })

    try:
        exec_res = _execute_single_agent(
            agent_id,
            clean_task,
            full_prompt,
            chosen_model,
            bot_name=bot_name,
            bots=bots,
            mode=mode,
            model_override=model,
            show_panel=show_panel,
            structured_thoughts=False,
            on_thought=_on_thought,
        )
        result.update(exec_res)
        if show_panel and result.get("text") and not result.get("media_url"):
            _summon_panel_best_effort(f"{spec['label']} · Delegated Result", result["text"], media="text")

        thought_txt, summary_txt, clean_output = _extract_thought_and_summary(
            str(result.get("text") or ""),
            fallback_thought=f"Completed via {result.get('via') or agent_id} ({result.get('model') or chosen_model}).",
        )
        if thought_txt:
            _on_thought(thought_txt)
        elapsed_ms = int((time.monotonic() - started) * 1000)
        updated = _update_step(
            live_run,
            step_id,
            status="done",
            ok=True,
            summary=summary_txt or f"{spec['label']} completed the task.",
            output=clean_output or str(result.get("text") or ""),
            model=str(result.get("model") or chosen_model),
            via=str(result.get("via") or ""),
            media_kind=str(result.get("media_kind") or ""),
            media_url=str(result.get("media_url") or ""),
            brief_path=str(result.get("brief_path") or ""),
            elapsed_ms=elapsed_ms,
        )
        _emit("agent.summary", {"run_id": delegation_id, **(updated or {})})
        with _BUS_LOCK:
            live_run["status"] = "done"
            live_run["ok"] = True
            live_run["final_summary"] = summary_txt or f"{spec['label']} completed the task."
            live_run["final_output"] = clean_output or str(result.get("text") or "")
            live_run["elapsed_ms"] = elapsed_ms
            live_run["completed_at"] = _utc_now()
        _emit("run.completed", _copy_run(live_run))

    except Exception as exc:
        logger.warning("Agent delegation to %s failed: %s", agent_id, exc)
        result["ok"] = False
        result["error"] = str(exc)[:400]
        elapsed_ms = int((time.monotonic() - started) * 1000)
        _on_thought(f"Error: {result['error'][:180]}")
        updated = _update_step(
            live_run,
            step_id,
            status="error",
            ok=False,
            error=result["error"],
            summary=f"Failed: {result['error'][:160]}",
            elapsed_ms=elapsed_ms,
        )
        _emit("agent.summary", {"run_id": delegation_id, **(updated or {})})
        with _BUS_LOCK:
            live_run["status"] = "error"
            live_run["ok"] = False
            live_run["final_summary"] = f"{spec['label']} error: {result['error'][:160]}"
            live_run["elapsed_ms"] = elapsed_ms
            live_run["completed_at"] = _utc_now()
        _emit("run.completed", _copy_run(live_run))

    result["elapsed_ms"] = int((time.monotonic() - started) * 1000)
    result["created_at"] = _utc_now()

    try:
        _append_log({
            "id": result["id"],
            "agent": agent_id,
            "agent_label": spec["label"],
            "manager": mgr_id,
            "manager_label": mgr_spec["label"],
            "category": spec["category"],
            "task": clean_task[:240],
            "ok": result["ok"],
            "via": result.get("via", ""),
            "model": result.get("model", chosen_model),
            "elapsed_ms": result["elapsed_ms"],
            "created_at": result["created_at"],
            "preview": str(result.get("text") or result.get("error") or "")[:240],
        })
    except Exception:
        pass

    return result, (200 if result["ok"] else 502)


# ── External / Client-Side Delegation Telemetry Bridge ───────────────────────

def record_external_event(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """Let any Assimilis chat (Canvas AI, OpenCode, Bot HQ, Hermes subagents) publish
    live delegation status, thoughts, and summaries into the Delegation Object stream."""
    if not isinstance(body, dict):
        return {"ok": False, "error": "body must be a JSON object"}, 400

    raw_agent = str(body.get("agent") or "").strip()
    agent_id = agent_registry.resolve_agent_id(raw_agent) or "hermes"
    spec = agent_registry.AGENT_BY_ID[agent_id]
    mgr_id = agent_registry.resolve_agent_id(str(body.get("manager") or body.get("delegated_by") or "")) or get_manager()
    if mgr_id not in agent_registry.AGENT_BY_ID:
        mgr_id = "hermes"
    mgr_spec = agent_registry.AGENT_BY_ID[mgr_id]

    run_id = str(body.get("run_id") or "").strip() or ("ext_" + uuid.uuid4().hex[:12])
    step_id = str(body.get("step_id") or f"{run_id}_{agent_id}")
    status = str(body.get("status") or "working").strip().lower()
    if status not in ("queued", "thinking", "working", "done", "error"):
        status = "working"
    task = str(body.get("task") or body.get("prompt") or "").strip()
    thought = str(body.get("thought") or "").strip()
    summary = str(body.get("summary") or "").strip()
    output = str(body.get("output") or "").strip()
    source = str(body.get("source") or "chat").strip()
    model = str(body.get("model") or _effective_model_for(agent_id)).strip()

    with _BUS_LOCK:
        run_obj = _RUNS.get(run_id)

    if run_obj is None:
        step_rec = {
            "step_id": step_id,
            "agent": agent_id,
            "agent_label": spec["label"],
            "agent_icon": spec.get("icon") or agent_id,
            "agent_accent": spec.get("accent") or "#38bdf8",
            "category": spec["category"],
            "category_label": spec["category_label"],
            "multi_agent": bool(spec.get("multi_agent")),
            "url": spec.get("url") or "",
            "task": task or f"Task delegated to {spec['label']}",
            "reason": str(body.get("reason") or f"Triggered from {source}"),
            "model": model,
            "status": status,
            "thoughts": [thought] if thought else [],
            "summary": summary,
            "output": output,
            "via": source,
            "media_kind": "",
            "media_url": "",
            "brief_path": "",
            "ok": status != "error",
            "error": str(body.get("error") or ""),
            "elapsed_ms": int(body.get("elapsed_ms") or 0),
        }
        run_obj = {
            "id": run_id,
            "prompt": task or f"Delegated to {spec['label']}",
            "source": source,
            "manager": mgr_id,
            "manager_label": mgr_spec["label"],
            "manager_icon": mgr_spec.get("icon") or mgr_id,
            "manager_accent": mgr_spec.get("accent") or "#a855f7",
            "status": "done" if status == "done" else ("error" if status == "error" else "running"),
            "manager_thoughts": [f"Tracking live delegation from {source} to {spec['label']}."],
            "plan_summary": f"{mgr_spec['label']} → {spec['label']}",
            "steps": [step_rec],
            "final_summary": summary,
            "final_output": output,
            "ok": status != "error",
            "started_at": _utc_now(),
            "completed_at": _utc_now() if status in ("done", "error") else "",
            "elapsed_ms": int(body.get("elapsed_ms") or 0),
        }
        _store_run(run_obj)
        _emit("run.started", _copy_run(run_obj))
    else:
        exists = any(s.get("step_id") == step_id for s in (run_obj.get("steps") or []))
        if not exists:
            new_step = {
                "step_id": step_id,
                "agent": agent_id,
                "agent_label": spec["label"],
                "agent_icon": spec.get("icon") or agent_id,
                "agent_accent": spec.get("accent") or "#38bdf8",
                "category": spec["category"],
                "category_label": spec["category_label"],
                "multi_agent": bool(spec.get("multi_agent")),
                "url": spec.get("url") or "",
                "task": task or f"Task delegated to {spec['label']}",
                "reason": str(body.get("reason") or f"Triggered from {source}"),
                "model": model,
                "status": status,
                "thoughts": [thought] if thought else [],
                "summary": summary,
                "output": output,
                "via": source,
                "media_kind": "",
                "media_url": "",
                "brief_path": "",
                "ok": status != "error",
                "error": str(body.get("error") or ""),
                "elapsed_ms": int(body.get("elapsed_ms") or 0),
            }
            with _BUS_LOCK:
                run_obj.setdefault("steps", []).append(new_step)
            _emit("manager.plan", {
                "run_id": run_id,
                "manager": mgr_id,
                "manager_label": mgr_spec["label"],
                "plan_summary": run_obj.get("plan_summary") or "",
                "steps": _copy_run(run_obj)["steps"],
            })
        else:
            if thought:
                _append_thought(run_obj, step_id, thought)
                _emit("agent.thought", {
                    "run_id": run_id, "step_id": step_id, "agent": agent_id,
                    "agent_label": spec["label"], "thought": thought,
                })
            upd: dict[str, Any] = {"status": status, "ok": status != "error"}
            if summary:
                upd["summary"] = summary
            if output:
                upd["output"] = output
            if body.get("error"):
                upd["error"] = str(body["error"])[:400]
            if body.get("elapsed_ms"):
                upd["elapsed_ms"] = int(body["elapsed_ms"])
            updated = _update_step(run_obj, step_id, **upd)
            if status in ("done", "error") or summary:
                _emit("agent.summary", {"run_id": run_id, **(updated or {})})
            else:
                _emit("agent.status", {
                    "run_id": run_id, "step_id": step_id, "agent": agent_id,
                    "agent_label": spec["label"], "status": status, "model": model,
                })

        # Update overall run status if all steps are finished
        with _BUS_LOCK:
            all_done = all(s.get("status") in ("done", "error") for s in (run_obj.get("steps") or []))
            if all_done:
                run_obj["status"] = "done" if any(s.get("ok") for s in run_obj["steps"]) else "error"
                run_obj["ok"] = run_obj["status"] == "done"
                run_obj["completed_at"] = _utc_now()
                if summary:
                    run_obj["final_summary"] = summary
                if output:
                    run_obj["final_output"] = output
        if all_done:
            _emit("run.completed", _copy_run(run_obj))

    return {"ok": True, "run_id": run_id, "step_id": step_id, "run": _copy_run(run_obj)}, 200
