"""Tool schemas for Assimilis Universal Multi-Agent Delegation."""

LIST_ASSIMILIS_AGENTS = {
    "name": "list_assimilis_agents",
    "description": (
        "List every real autonomous agent available inside Assimilis, grouped cleanly by type "
        "(Personal & Bots, Coding & Engine, Design), alongside the 4-pillar catalog of "
        "Tool Objects, System Objects, and External Objects."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "category": {
                "type": "string",
                "enum": ["all", "personal", "coding", "design"],
                "description": "Optional agent type filter (default: all).",
            },
        },
        "required": [],
    },
}

DELEGATE_TO_AGENT = {
    "name": "delegate_to_agent",
    "description": (
        "Delegate a task to any real Assimilis autonomous agent — including multi-agent systems "
        "that manage their own teams of bots. Supported agent targets: "
        "'hermes' (core orchestrator), 'openmausbot' (personal & multi-bot workspace), "
        "'opencode' (coding/debugging/refactoring), 't3code' (Claude Code/Codex/OpenCode/Cursor control plane), "
        "'bothq' (All Agents in One specialist squad), 'botkit' (Bot Mode, email drafts, remote Mac & Slack), "
        "'opendesign' (UI/brand/design briefs), 'companion' (Roamies desktop assistant), "
        "or 'auto' (let Assimilis pick the best agent). Tools (Carmic, Higgsfield, Agent Reach, Holo Studio) "
        "and Systems (Wha Gwan, Chappa, HES, Memory) are NOT agents — delegate to an agent to operate them."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "agent": {
                "type": "string",
                "description": (
                    "Target agent id or 'auto' ('hermes', 'openmausbot', 'opencode', 't3code', "
                    "'bothq', 'botkit', 'opendesign', 'companion', or 'auto')."
                ),
            },
            "task": {
                "type": "string",
                "description": "Clear, actionable task description for the target agent.",
            },
            "bot_name": {
                "type": "string",
                "description": "Optional bot/profile name inside a multi-bot agent (e.g. a specific bot inside OpenMausBot or Bot Kit).",
            },
            "bots": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Optional specialist roles for multi-agent squads like Bot HQ (e.g. ['Lead', 'Coder', 'Reviewer']).",
            },
            "model": {
                "type": "string",
                "description": "Optional model override from the unified catalog (including @antigravity:..., openmausbot:..., opencode:..., or 'auto').",
            },
            "context": {
                "type": "string",
                "description": "Optional background context, constraints, or prior findings to hand to the agent.",
            },
            "show_panel": {
                "type": "boolean",
                "description": "If true, also summon the delegated result onto the Core hologram HUD.",
            },
            "orchestrate": {
                "type": "boolean",
                "description": "If true (or agent='team'/'manager'), the selected Manager plans and dispatches to multiple specialist agents in parallel while streaming live thoughts and summaries in the Delegation Object.",
            },
            "manager": {
                "type": "string",
                "description": "Optional Manager agent id for orchestrated runs (defaults to the owner's selected Manager in the Delegation Object).",
            },
            "agents": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Optional explicit list of specialist agent ids when orchestrate=true.",
            },
        },
        "required": ["agent", "task"],
    },
}
