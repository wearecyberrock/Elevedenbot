"""Canonical Assimilis V2 4-Pillar Object Taxonomy & Agent Registry.

Single source of truth for:
* The Core (server/static/assimilis-command.js) — separate rings & directory for Agents, Tools, Systems, External
* Universal Delegation (server/api/agent_delegation.py & server/hermes-plugins/agent_delegation) — ONLY real Agents
* Unified Model Assignment (server/api/agent_models.py & GET /api/agents/registry)

4 Pillars (owner-defined 2026-11-26):
  1. agent    — Real autonomous Agents & multi-agent workspaces (ONLY these 8 are delegatable)
                  • personal: OpenMausBot, Bot Kit, Companion (Roamies)
                  • coding:   Hermes, OpenCode, T3 Code, Bot HQ
                  • design:   Open Design
  2. tool     — Tool Objects used by humans AND agents (NOT agents):
                Carmic, Open Higgsfield, VoiceStudio, OpenWhispr, Cap, Agent Reach, Holo Studio, Holo Output
  3. system   — System Objects / Assimilis OS centers & modes (NOT agents):
                Wha Gwan (Communication Center), Assimilis Memory, Chappa (Security & OSINT mode),
                HES, UWI Academic, Hermes WebUI
  4. external — External Objects / standalone apps & outside services connected from outside:
                Saved external connectors (Quantgent, Vigil AI SOC, external CRM/ERP/MCP services)
"""
from __future__ import annotations

from typing import Any

PILLARS: list[dict[str, Any]] = [
    {
        "id": "agent",
        "label": "Agent Objects",
        "short": "Agents",
        "description": "Autonomous AI agents and multi-agent workspaces that plan, use tools, and take delegated tasks.",
        "order": 0,
    },
    {
        "id": "tool",
        "label": "Tool Objects",
        "short": "Tools",
        "description": "Creative studios, editors, voice/capture utilities, and research tools used by humans and agents.",
        "order": 1,
    },
    {
        "id": "system",
        "label": "System Objects",
        "short": "System",
        "description": "Assimilis OS centers, modes, and administration surfaces (Communication Center, Memory, Chappa, HES).",
        "order": 2,
    },
    {
        "id": "external",
        "label": "External Objects",
        "short": "External",
        "description": "Standalone products and outside services Assimilis connects to from the outside via HTTP, API, or MCP.",
        "order": 3,
    },
]

AGENT_CATEGORIES: list[dict[str, Any]] = [
    {
        "id": "personal",
        "label": "Personal & Bots",
        "short": "Personal",
        "description": "Multi-bot personal/team workspaces, Bot Mode/email/Mac automation, and desktop companion.",
        "order": 0,
    },
    {
        "id": "coding",
        "label": "Coding & Engine",
        "short": "Coding",
        "description": "Core Hermes orchestrator, coding agents, coding control planes, and specialist dev squads.",
        "order": 1,
    },
    {
        "id": "design",
        "label": "Design",
        "short": "Design",
        "description": "UI/UX, design systems, layout, and brand direction agent.",
        "order": 2,
    },
]

CATEGORY_BY_ID: dict[str, dict[str, Any]] = {c["id"]: c for c in AGENT_CATEGORIES}

# ── Pillar 1: REAL AGENTS ONLY (8) ───────────────────────────────────────────
AGENTS: list[dict[str, Any]] = [
    # Personal & Bots
    {
        "id": "openmausbot",
        "label": "OpenMausBot",
        "icon": "mausbot",
        "accent": "#c084fc",
        "kind": "agent",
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
        "id": "botkit",
        "label": "Bot Kit",
        "icon": "botkit",
        "accent": "#fb923c",
        "kind": "agent",
        "category": "personal",
        "category_label": "Personal",
        "info": "Bot Mode chat, Email Drafts, Remote Mac CUA & Slack agent",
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
        "id": "companion",
        "label": "Companion",
        "icon": "companion",
        "accent": "#f472b6",
        "kind": "agent",
        "category": "personal",
        "category_label": "Personal",
        "info": "Roamies, the Assimilis Companion agent on your desktop",
        "url": "",
        "engine": False,
        "app_id": "",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text", "audio"],
        "aliases": ["roamies", "roamie", "desktop-companion", "pet"],
    },
    # Coding & Engine
    {
        "id": "hermes",
        "label": "Hermes",
        "icon": "hermes",
        "accent": "#a855f7",
        "kind": "agent",
        "category": "coding",
        "category_label": "Coding",
        "info": "The core agent engine: orchestrates agents, tools, skills, memory & Antigravity",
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
        "kind": "agent",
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
        "kind": "agent",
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
        "kind": "agent",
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
        "id": "chappa-v2",
        "label": "Chappa V2",
        "icon": "chappa",
        "accent": "#08b6e8",
        "kind": "agent",
        "category": "coding",
        "category_label": "Security",
        "info": "Autonomous Cybersecurity Agent (3D Hacker Mask · HackingTool v2 · God's Eye View · Vigil AI SOC)",
        "url": "../chappa-v2/",
        "engine": True,
        "app_id": "chappa-v2",
        "multi_agent": False,
        "tool": False,
        "delegatable": True,
        "preferred_model_types": ["text", "code"],
        "aliases": ["chappa2", "cyber-agent", "vigil", "hackingtool", "godseye", "gods-eye"],
    },
    # Design
    {
        "id": "opendesign",
        "label": "Open Design",
        "icon": "opendesign",
        "accent": "#ec4899",
        "kind": "agent",
        "category": "design",
        "category_label": "Design",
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
]

# ── Pillar 2: TOOL OBJECTS (Studios, editors & utilities — NOT agents) ───────
TOOLS: list[dict[str, Any]] = [
    {
        "id": "carmic",
        "label": "Carmic",
        "icon": "carmic",
        "accent": "#60a5fa",
        "kind": "tool",
        "category": "tool",
        "category_label": "Tool",
        "sub": "Creative Studio",
        "info": "Motion comics, video editor, proof sheets & clips (for human + agent use)",
        "url": "../world?solo=carmic",
        "engine": True,
        "app_id": "carmic",
        "tool": True,
        "delegatable": False,
        "aliases": ["carmic-studio", "comics", "clips", "video-editor"],
    },
    {
        "id": "higgsfield",
        "label": "Open Higgsfield",
        "icon": "higgsfield",
        "accent": "#f59e0b",
        "kind": "tool",
        "category": "tool",
        "category_label": "Tool",
        "sub": "Creative Studio",
        "info": "AI image & video generation studio (Flux, Kling, Wan, ComfyUI)",
        "url": "../higgsfield",
        "engine": True,
        "app_id": "",
        "tool": True,
        "delegatable": False,
        "aliases": ["open-higgsfield", "studio", "image-studio", "video-studio"],
    },
    {
        "id": "voicestudio",
        "label": "VoiceStudio",
        "icon": "voicestudio",
        "accent": "#a78bfa",
        "kind": "tool",
        "category": "tool",
        "category_label": "Tool",
        "sub": "Audio & Capture",
        "info": "AI voice studio (Fish Audio + Edge Neural): profiles, stories, transcripts & dubs",
        "url": "../world?solo=voicestudio",
        "engine": True,
        "app_id": "",
        "tool": True,
        "delegatable": False,
        "aliases": ["voice-studio", "tts", "dubbing"],
    },
    {
        "id": "openwhispr",
        "label": "OpenWhispr",
        "icon": "openwhispr",
        "accent": "#34d399",
        "kind": "tool",
        "category": "tool",
        "category_label": "Tool",
        "sub": "Audio & Capture",
        "info": "Voice typing & dictation across apps with local or cloud speech models",
        "url": "../world?solo=openwhispr",
        "engine": True,
        "app_id": "",
        "tool": True,
        "delegatable": False,
        "aliases": ["dictation", "whisper-flow"],
    },
    {
        "id": "cap",
        "label": "Cap",
        "icon": "cap",
        "accent": "#f87171",
        "kind": "tool",
        "category": "tool",
        "category_label": "Tool",
        "sub": "Audio & Capture",
        "info": "Screen & webcam recorder with shareable clips",
        "url": "../world?solo=cap",
        "engine": True,
        "app_id": "",
        "tool": True,
        "delegatable": False,
        "aliases": ["screen-recorder", "recorder"],
    },
    {
        "id": "agent-reach",
        "label": "Agent Reach",
        "icon": "agent-reach",
        "accent": "#67e8f9",
        "kind": "tool",
        "category": "tool",
        "category_label": "Tool",
        "sub": "Web & Research",
        "info": "Multi-platform web & social reader (GitHub, YouTube, Reddit, X, jobs, stocks)",
        "url": "../world?solo=agent-reach",
        "engine": True,
        "app_id": "agent-reach",
        "tool": True,
        "delegatable": False,
        "aliases": ["reach", "web-reader", "intel"],
    },
    {
        "id": "holo-studio",
        "label": "Holo Forge",
        "icon": "holo-studio",
        "accent": "#22d3ee",
        "kind": "tool",
        "category": "tool",
        "category_label": "Tool",
        "sub": "3D Worlds & Hologram",
        "info": "Unified one-prompt 3D worlds, parametric CAD, animated signs, live code, charts & media",
        "url": "../world?solo=holo_morph",
        "engine": True,
        "app_id": "holo-studio",
        "tool": True,
        "delegatable": False,
        "aliases": ["holo", "hologram", "holo-forge", "holo-output", "holo-morph", "output", "3d", "cad"],
    },
]

# ── Pillar 3: SYSTEM OBJECTS (OS centers, modes & admin — NOT agents) ────────
SYSTEMS: list[dict[str, Any]] = [
    {
        "id": "wahgwan",
        "label": "Wha Gwan",
        "icon": "wahgwan",
        "accent": "#4ade80",
        "kind": "system",
        "category": "system",
        "category_label": "System",
        "sub": "Communication Center",
        "info": "Assimilis Communication Center: business WhatsApp, client inbox, hunt mode & follow-ups",
        "url": "/wahgwan",
        "engine": False,
        "app_id": "wahgwan",
        "tool": False,
        "delegatable": False,
        "aliases": ["wha-gwan", "whatsapp", "inbox", "messaging", "comms"],
    },
    {
        "id": "memory",
        "label": "Assimilis Memory",
        "icon": "memory",
        "accent": "#a3b8d6",
        "kind": "system",
        "category": "system",
        "category_label": "System",
        "sub": "Knowledge & Vault",
        "info": "Unified Assimilis Memory, Obsidian Markdown vault, Graphify & Supermemory",
        "url": "../world?solo=memory",
        "engine": True,
        "app_id": "memory",
        "tool": False,
        "delegatable": False,
        "aliases": ["vault", "obsidian", "graphify", "supermemory"],
    },
    {
        "id": "chappa",
        "label": "Chappa",
        "icon": "chappa",
        "accent": "#f87171",
        "kind": "system",
        "category": "system",
        "category_label": "System",
        "sub": "Security Mode",
        "info": "Security & OSINT system mode (God's Red Eye, Blue Team Sekki) — NOT an agent",
        "url": "../chappa",
        "engine": True,
        "app_id": "chappa",
        "tool": False,
        "delegatable": False,
        "aliases": ["security", "osint", "sekki"],
    },
    {
        "id": "hes",
        "label": "HES",
        "icon": "hes",
        "accent": "#34d399",
        "kind": "system",
        "category": "system",
        "category_label": "System",
        "sub": "Personal OS",
        "info": "Human Efficiency System — stats, quests, habits & life operations",
        "url": "/hes",
        "engine": False,
        "app_id": "hes",
        "tool": False,
        "delegatable": False,
        "aliases": ["human-efficiency", "human-efficiency-system", "quests", "habits"],
    },
    {
        "id": "uwi",
        "label": "UWI Academic",
        "icon": "uwi",
        "accent": "#7fa3c4",
        "kind": "system",
        "category": "system",
        "category_label": "System",
        "sub": "Personal OS",
        "info": "UWI Mona Academic Intelligence — courses, coursework, timetable & study planner",
        "url": "../uwi",
        "engine": True,
        "app_id": "uwi",
        "tool": False,
        "delegatable": False,
        "aliases": ["uwi-academic", "academics", "study-desk"],
    },
    {
        "id": "hermes-ui",
        "label": "Hermes WebUI",
        "icon": "hermes-ui",
        "accent": "#94a3b8",
        "kind": "system",
        "category": "system",
        "category_label": "System",
        "sub": "Engine Admin",
        "info": "Full Hermes v0.23.3 admin dashboard & native Plugins view",
        "url": "../hermes-ui/",
        "engine": True,
        "app_id": "hermes-ui",
        "tool": False,
        "delegatable": False,
        "aliases": ["hermes-webui", "hermesui", "plugins"],
    },
]

AGENT_BY_ID: dict[str, dict[str, Any]] = {a["id"]: a for a in AGENTS}
TOOL_BY_ID: dict[str, dict[str, Any]] = {t["id"]: t for t in TOOLS}
SYSTEM_BY_ID: dict[str, dict[str, Any]] = {s["id"]: s for s in SYSTEMS}
OBJECT_BY_ID: dict[str, dict[str, Any]] = {**AGENT_BY_ID, **TOOL_BY_ID, **SYSTEM_BY_ID}

_ALIAS_MAP: dict[str, str] = {}
for _a in AGENTS:
    _ALIAS_MAP[_a["id"].lower()] = _a["id"]
    _ALIAS_MAP[_a["label"].lower()] = _a["id"]
    if _a.get("app_id"):
        _ALIAS_MAP[str(_a["app_id"]).lower()] = _a["id"]
    for _al in _a.get("aliases") or []:
        _ALIAS_MAP[str(_al).lower()] = _a["id"]

_OBJECT_ALIAS_MAP: dict[str, str] = {}
for _obj in (*AGENTS, *TOOLS, *SYSTEMS):
    _OBJECT_ALIAS_MAP[_obj["id"].lower()] = _obj["id"]
    _OBJECT_ALIAS_MAP[_obj["label"].lower()] = _obj["id"]
    if _obj.get("app_id"):
        _OBJECT_ALIAS_MAP[str(_obj["app_id"]).lower()] = _obj["id"]
    for _al in _obj.get("aliases") or []:
        _OBJECT_ALIAS_MAP[str(_al).lower()] = _obj["id"]


def _resolve_from(mapping: dict[str, str], name: str) -> str | None:
    clean = str(name or "").strip().lower()
    if not clean:
        return None
    if clean in mapping:
        return mapping[clean]
    compact = clean.replace(" ", "-").replace("_", "-")
    if compact in mapping:
        return mapping[compact]
    squished = clean.replace(" ", "").replace("-", "").replace("_", "")
    for key, oid in mapping.items():
        if key.replace(" ", "").replace("-", "").replace("_", "") == squished:
            return oid
    return None


def resolve_agent_id(name: str) -> str | None:
    """Resolve any canonical id, display name, appId, or alias to a REAL Agent id only."""
    return _resolve_from(_ALIAS_MAP, name)


def resolve_object_id(name: str) -> str | None:
    """Resolve an Agent, Tool, or System object id by name or alias."""
    return _resolve_from(_OBJECT_ALIAS_MAP, name)


def get_agent(name: str) -> dict[str, Any] | None:
    aid = resolve_agent_id(name)
    return dict(AGENT_BY_ID[aid]) if aid else None


def get_object(name: str) -> dict[str, Any] | None:
    oid = resolve_object_id(name)
    return dict(OBJECT_BY_ID[oid]) if oid else None


def list_registry(*, include_live: bool = True) -> dict[str, Any]:
    """Return the canonical 4-pillar taxonomy enriched with assigned models, live status, and external apps."""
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
        try:
            from api import chappa_proxy
            live_map["chappa-v2"] = bool(chappa_proxy.status().get("available"))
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

    tools_out = [dict(t) for t in TOOLS]
    systems_out: list[dict[str, Any]] = []
    for s in SYSTEMS:
        row = dict(s)
        if s["id"] in live_map:
            row["running"] = live_map[s["id"]]
        systems_out.append(row)

    external_out: list[dict[str, Any]] = []
    try:
        from api import world_external
        external_out = world_external.list_items()
    except Exception:
        external_out = []

    categories_out = [
        {**c, "count": len(grouped.get(c["id"], [])), "agents": grouped.get(c["id"], [])}
        for c in AGENT_CATEGORIES
    ]
    pillar_counts = {
        "agent": len(agents_out),
        "tool": len(tools_out),
        "system": len(systems_out),
        "external": len(external_out),
    }
    pillars_out = [{**p, "count": pillar_counts.get(p["id"], 0)} for p in PILLARS]

    return {
        "pillars": pillars_out,
        "categories": categories_out,
        "agents": agents_out,
        "tools": tools_out,
        "systems": systems_out,
        "external": external_out,
        "total": len(agents_out),
    }
