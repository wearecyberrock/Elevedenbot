"""Canonical Assimilis V2 Agent Registry — every agent separated cleanly by type.

Single source of truth for:
* The Core (server/static/assimilis-command.js) — sub-orbit bundles, type filter pills, directory drawer
* Universal Delegation (server/api/agent_delegation.py & server/hermes-plugins/agent_delegation)
* Unified Model Assignment (server/api/agent_models.py & GET /api/agents/registry)

Categories (in display order):
  1. personal — Personal & Team Bots (OpenMausBot, Companion, Bot Kit, HES)
  2. coding   — Coding & Engineering (Hermes, OpenCode, Bot HQ, Hermes WebUI)
  3. image    — Image, Video & Design (Open Design, Higgsfield, Carmic, Holo Studio, Holo Output)
  4. ops      — Messaging, Research & Ops (Wha Gwan, Agent Reach, Quantgent, Chappa)
"""
from __future__ import annotations

from typing import Any

AGENT_CATEGORIES: list[dict[str, Any]] = [
    {
        "id": "personal",
        "label": "Personal & Bots",
        "short": "Personal",
        "description": "Personal assistants, multi-bot workspaces, desktop companion, and life/productivity systems.",
        "order": 0,
    },
    {
        "id": "coding",
        "label": "Coding & Engine",
        "short": "Coding",
        "description": "Core AI engine, coding agents, specialist dev squads, and plugin dashboards.",
        "order": 1,
    },
    {
        "id": "image",
        "label": "Image, Video & Design",
        "short": "Image & Design",
        "description": "Visual design briefs, AI image/video generation, motion comics, and 3D hologram studios.",
        "order": 2,
    },
    {
        "id": "ops",
        "label": "Messaging, Research & Ops",
        "short": "Messaging & Ops",
        "description": "Client messaging, web intelligence, trading desk, and security/OSINT operations.",
        "order": 3,
    },
]

CATEGORY_BY_ID: dict[str, dict[str, Any]] = {c["id"]: c for c in AGENT_CATEGORIES}

AGENTS: list[dict[str, Any]] = [
    # ── Personal & Bots ─────────────────────────────────────────────────────
    {
        "id": "openmausbot",
        "label": "OpenMausBot",
        "icon": "mausbot",
        "accent": "#c084fc",
        "category": "personal",
        "category_label": "Personal",
        "info": "Multi-bot personal & team workspace with built-in browser, routines & shared models",
        "url": "../mausbot/",
        "engine": True,
        "app_id": "openmausbot",
        "multi_agent": True,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text", "code"],
        "aliases": ["mausbot", "openmaus", "maus", "open-mausbot", "open_mausbot", "personal-bots"],
    },
    {
        "id": "companion",
        "label": "Companion",
        "icon": "companion",
        "accent": "#f472b6",
        "category": "personal",
        "category_label": "Personal",
        "info": "Roamies, the Assimilis Companion on your desktop",
        "url": "",
        "engine": False,
        "app_id": "",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text", "audio"],
        "aliases": ["roamies", "roamie", "desktop-companion", "pet"],
    },
    {
        "id": "botkit",
        "label": "Bot Kit",
        "icon": "botkit",
        "accent": "#fb923c",
        "category": "personal",
        "category_label": "Personal",
        "info": "Bot Mode chat, Email Drafts, Remote Mac CUA & Slack plugins",
        "url": "../botkit",
        "engine": True,
        "app_id": "botkit",
        "multi_agent": True,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text", "code"],
        "aliases": ["bot-kit", "grokbot", "email-drafts", "remote-mac", "remote-cua"],
    },
    {
        "id": "hes",
        "label": "HES",
        "icon": "hes",
        "accent": "#34d399",
        "category": "personal",
        "category_label": "Personal",
        "info": "Human Efficiency System — stats, quests, habits & life ops",
        "url": "/hes",
        "engine": False,
        "app_id": "hes",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text"],
        "aliases": ["human-efficiency", "human-efficiency-system", "quests", "habits"],
    },
    # ── Coding & Engine ─────────────────────────────────────────────────────
    {
        "id": "hermes",
        "label": "Hermes",
        "icon": "hermes",
        "accent": "#a855f7",
        "category": "coding",
        "category_label": "Coding",
        "info": "The core engine: runs every agent, skills, memory & Antigravity",
        "url": "../sessions",
        "engine": True,
        "app_id": "",
        "multi_agent": True,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text", "code"],
        "aliases": ["engine", "assimilis", "core", "main"],
    },
    {
        "id": "opencode",
        "label": "OpenCode",
        "icon": "opencode",
        "accent": "#38bdf8",
        "category": "coding",
        "category_label": "Coding",
        "info": "Full coding, debugging & refactoring agent with diffs and approvals",
        "url": "../opencode/",
        "engine": True,
        "app_id": "opencode",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["code", "text"],
        "aliases": ["open-code", "code", "coding", "assimilis-code", "coder"],
    },
    {
        "id": "t3code",
        "label": "T3 Code",
        "icon": "t3code",
        "accent": "#22d3ee",
        "category": "coding",
        "category_label": "Coding",
        "info": "Unified coding-agent control plane (Claude Code, Codex, OpenCode, Cursor)",
        "url": "../t3code/",
        "engine": True,
        "app_id": "t3code",
        "multi_agent": True,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["code", "text"],
        "aliases": ["t3", "t3-code", "t3code-gui", "codex-ui", "claude-code-ui"],
    },
    {
        "id": "bothq",
        "label": "Bot HQ",
        "icon": "bothq",
        "accent": "#818cf8",
        "category": "coding",
        "category_label": "Coding",
        "info": "All Agents in One: multi-agent specialist squad (Lead, Coder, Researcher, Reviewer)",
        "url": "../bothq",
        "engine": True,
        "app_id": "all-agents-in-one",
        "multi_agent": True,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text", "code"],
        "aliases": ["bot-hq", "all-agents-in-one", "aaio", "team", "swarm", "squad"],
    },
    {
        "id": "hermes-ui",
        "label": "Hermes WebUI",
        "icon": "hermes-ui",
        "accent": "#94a3b8",
        "category": "coding",
        "category_label": "Coding",
        "info": "Full Hermes v0.23.3 dashboard & native Plugins view (Remote Mac, Slack)",
        "url": "../hermes-ui/",
        "engine": True,
        "app_id": "hermes-ui",
        "multi_agent": False,
        "tool": True,
        "delegatable": False,
        "preferred_model_types": ["text", "code"],
        "aliases": ["hermes-webui", "hermesui", "plugins"],
    },
    # ── Image, Video & Design ───────────────────────────────────────────────
    {
        "id": "opendesign",
        "label": "Open Design",
        "icon": "opendesign",
        "accent": "#ec4899",
        "category": "image",
        "category_label": "Image & Design",
        "info": "Design agent: UI briefs, design systems, layouts & brand kits",
        "url": "../design/",
        "engine": True,
        "app_id": "opendesign",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["image", "text", "code"],
        "aliases": ["open-design", "design", "assimilis-design", "ui-design", "designer"],
    },
    {
        "id": "higgsfield",
        "label": "Higgsfield",
        "icon": "higgsfield",
        "accent": "#f59e0b",
        "category": "image",
        "category_label": "Image & Design",
        "info": "AI image & video generation studio (Flux, Kling, Wan, ComfyUI)",
        "url": "../higgsfield",
        "engine": True,
        "app_id": "",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["image", "video"],
        "aliases": ["open-higgsfield", "studio", "image", "images", "video", "media"],
    },
    {
        "id": "carmic",
        "label": "Carmic",
        "icon": "carmic",
        "accent": "#60a5fa",
        "category": "image",
        "category_label": "Image & Design",
        "info": "Motion comics, video editor, proof sheets & clips",
        "url": "../world?solo=carmic",
        "engine": True,
        "app_id": "carmic",
        "multi_agent": False,
        "tool": True,
        "delegatable": True,
        "preferred_model_types": ["image", "video"],
        "aliases": ["carmic-studio", "comics", "clips", "video-editor"],
    },
    {
        "id": "holo-studio",
        "label": "Holo Studio",
        "icon": "holo-studio",
        "accent": "#22d3ee",
        "category": "image",
        "category_label": "Image & Design",
        "info": "Interactive 3D particle morph lab: AI shape chat, Image-to-Hologram & 3D CAD",
        "url": "../world?solo=holo_morph",
        "engine": True,
        "app_id": "holo-studio",
        "multi_agent": False,
        "tool": True,
        "delegatable": True,
        "preferred_model_types": ["image", "text"],
        "aliases": ["holo", "hologram", "holo-morph", "3d", "cad"],
    },
    {
        "id": "holo-output",
        "label": "Holo Output",
        "icon": "holo-output",
        "accent": "#2dd4bf",
        "category": "image",
        "category_label": "Image & Design",
        "info": "Iron Man 3D hologram stage: car parts CAD, live code, charts, video & audio",
        "url": "../world?solo=output",
        "engine": True,
        "app_id": "holo-output",
        "multi_agent": False,
        "tool": True,
        "delegatable": True,
        "preferred_model_types": ["image", "video", "audio"],
        "aliases": ["output", "holo-stage", "hud"],
    },
    # ── Messaging, Research & Ops ───────────────────────────────────────────
    {
        "id": "wahgwan",
        "label": "Wha Gwan",
        "icon": "wahgwan",
        "accent": "#4ade80",
        "category": "ops",
        "category_label": "Messaging & Ops",
        "info": "Business WhatsApp, client inbox, AI replies & follow-ups",
        "url": "/wahgwan",
        "engine": False,
        "app_id": "wahgwan",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text"],
        "aliases": ["wha-gwan", "whatsapp", "inbox", "messaging"],
    },
    {
        "id": "agent-reach",
        "label": "Agent Reach",
        "icon": "agent-reach",
        "accent": "#67e8f9",
        "category": "ops",
        "category_label": "Messaging & Ops",
        "info": "Multi-platform web & social intelligence (GitHub, YouTube, Reddit, X)",
        "url": "../world?solo=agent-reach",
        "engine": True,
        "app_id": "agent-reach",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text"],
        "aliases": ["reach", "research", "web-reader", "intel"],
    },
    {
        "id": "quantgent",
        "label": "Quantgent",
        "icon": "quantgent",
        "accent": "#fbbf24",
        "category": "ops",
        "category_label": "Messaging & Ops",
        "info": "Deriv trading desk: live charts, strategy lab & demo-first bot",
        "url": "/assimilis/quantgent/",
        "engine": False,
        "app_id": "quantgent",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text", "code"],
        "aliases": ["trading", "deriv", "quant", "markets"],
    },
    {
        "id": "chappa",
        "label": "Chappa",
        "icon": "chappa",
        "accent": "#f87171",
        "category": "ops",
        "category_label": "Messaging & Ops",
        "info": "Security & OSINT mode (God's Red Eye, Blue Team Sekki)",
        "url": "../chappa",
        "engine": True,
        "app_id": "chappa",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text", "code"],
        "aliases": ["security", "osint", "sekki", "soc"],
    },
]

AGENT_BY_ID: dict[str, dict[str, Any]] = {a["id"]: a for a in AGENTS}
_ALIAS_MAP: dict[str, str] = {}
for _a in AGENTS:
    _ALIAS_MAP[_a["id"].lower()] = _a["id"]
    _ALIAS_MAP[_a["label"].lower()] = _a["id"]
    if _a.get("app_id"):
        _ALIAS_MAP[str(_a["app_id"]).lower()] = _a["id"]
    for _al in _a.get("aliases") or []:
        _ALIAS_MAP[str(_al).lower()] = _a["id"]


def resolve_agent_id(name: str) -> str | None:
    """Resolve any canonical id, display name, appId, or alias to a canonical agent id."""
    clean = str(name or "").strip().lower()
    if not clean:
        return None
    if clean in _ALIAS_MAP:
        return _ALIAS_MAP[clean]
    compact = clean.replace(" ", "-").replace("_", "-")
    if compact in _ALIAS_MAP:
        return _ALIAS_MAP[compact]
    squished = clean.replace(" ", "").replace("-", "").replace("_", "")
    for key, aid in _ALIAS_MAP.items():
        if key.replace(" ", "").replace("-", "").replace("_", "") == squished:
            return aid
    return None


def get_agent(name: str) -> dict[str, Any] | None:
    aid = resolve_agent_id(name)
    return dict(AGENT_BY_ID[aid]) if aid else None


def list_registry(*, include_live: bool = True) -> dict[str, Any]:
    """Return all categories and agents enriched with current assigned models & live status."""
    assigned: dict[str, dict[str, str]] = {}
    try:
        from api import agent_models
        assigned = (agent_models.load() or {}).get("agents") or {}
    except Exception:
        assigned = {}

    live_map: dict[str, bool] = {}
    if include_live:
        try:
            from api import openmausbot_proxy
            live_map["openmausbot"] = bool(openmausbot_proxy.status().get("available"))
        except Exception:
            pass
        try:
            from api import opencode_proxy
            live_map["opencode"] = bool(opencode_proxy._tcp_listening(opencode_proxy.HOST, opencode_proxy.PORT, timeout=0.15))
        except Exception:
            pass
        try:
            from api import t3code_proxy
            live_map["t3code"] = bool(t3code_proxy._tcp_listening(t3code_proxy.HOST, t3code_proxy.PORT, timeout=0.15))
        except Exception:
            pass
        try:
            from api import hermes_webui_proxy
            live_map["hermes-ui"] = bool(hermes_webui_proxy.status().get("available"))
        except Exception:
            pass

    agents_out: list[dict[str, Any]] = []
    grouped: dict[str, list[dict[str, Any]]] = {c["id"]: [] for c in AGENT_CATEGORIES}
    for a in AGENTS:
        row = dict(a)
        m = assigned.get(a["id"]) or {}
        row["model"] = str(m.get("model") or "")
        row["provider"] = str(m.get("provider") or "")
        if a["id"] in live_map:
            row["running"] = live_map[a["id"]]
        agents_out.append(row)
        grouped.setdefault(a["category"], []).append(row)

    categories_out = [
        {**c, "count": len(grouped.get(c["id"], [])), "agents": grouped.get(c["id"], [])}
        for c in AGENT_CATEGORIES
    ]
    return {
        "categories": categories_out,
        "agents": agents_out,
        "total": len(agents_out),
    }
