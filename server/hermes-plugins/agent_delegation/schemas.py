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
        "or 'auto' (let Assimilis pick the best agent). Each agent runs its REAL runtime (Hermes with tools, Claude "
        "Code / Codex for t3code, OpenCode, Open Design, a Bot HQ team...). The run starts at once; you get its run id "
        "and, if it finishes in time, its result. Tools (Carmic, Higgsfield, Agent Reach, Holo Studio) "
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
            "parent_run": {
                "type": "string",
                "description": "The Assimilis run you are working on (given at the top of your task), so the handoff joins that job and its limits.",
            },
            "wait_seconds": {
                "type": "number",
                "description": "Wait up to this long for the result (max 120, default 90). If it is not done, call check_agent_run later.",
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


CHECK_AGENT_RUN = {
    "name": "check_agent_run",
    "description": "Check (and optionally wait up to 120 s for) an Assimilis agent run you handed out: status, result, and the job's shared board.",
    "parameters": {
        "type": "object",
        "properties": {
            "run_id": {"type": "string"},
            "wait_seconds": {"type": "number", "description": "Wait up to this long for it to finish (max 120)."},
        },
        "required": ["run_id"],
    },
}

POST_RUN_NOTE = {
    "name": "post_run_note",
    "description": "Post a note on an Assimilis job's shared board so the other agents on it see it (findings, file paths, a question for a named agent).",
    "parameters": {
        "type": "object",
        "properties": {
            "run_id": {"type": "string"},
            "text": {"type": "string"},
            "to": {"type": "string", "description": "Optional agent id the note is for."},
        },
        "required": ["text"],
    },
}

READ_RUN_NOTES = {
    "name": "read_run_notes",
    "description": "Read an Assimilis job's shared board: what the other agents on it found and handed back.",
    "parameters": {"type": "object", "properties": {"run_id": {"type": "string"}}},
}


MEMORY_RECALL = {
    "name": "memory_recall",
    "description": "Search Assimilis's one memory, shared by every agent: facts about the owner and their work, their notes, and what agents did before.",
    "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]},
}

MEMORY_REMEMBER = {
    "name": "memory_remember",
    "description": "Save a lasting fact to Assimilis's shared memory (about the owner, their business, people, decisions or standing instructions), with why it matters. Never keys or passwords.",
    "parameters": {"type": "object", "properties": {"text": {"type": "string"}, "why": {"type": "string"},
                                                    "tags": {"type": "array", "items": {"type": "string"}}},
                   "required": ["text"]},
}


VAULT_LIST_KEYS = {
    "name": "vault_list_keys",
    "description": "List the keys in Assimilis's key vault (names and masked previews). Every agent may use them.",
    "parameters": {"type": "object", "properties": {}},
}

VAULT_GET_KEY = {
    "name": "vault_get_key",
    "description": "Read one key from Assimilis's key vault by name (e.g. GITHUB_TOKEN) to use it for a task. Reads are logged.",
    "parameters": {"type": "object", "properties": {"name": {"type": "string"}}, "required": ["name"]},
}
