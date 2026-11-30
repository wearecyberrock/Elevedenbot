"""Tool schemas for the Assimilation Engine. Descriptions are forceful on purpose: they decide when the agent uses them."""

ASSIMILATE = {
    "name": "assimilate",
    "description": (
        "Assimilate something into Assimilis, or study it to build something new. ALWAYS use this when the owner says "
        "assimilate, absorb, take in, study this repo/app/package, reverse engineer, or copy the style of a website. "
        "Targets: a git URL, a local folder, npm:<name>, pypi:<name>, an app/binary file, or a website URL. "
        "Code gets a pinned source, licence verdict, security and prompt-injection scan, entry points, the Assimilis "
        "socket it fits, an adapter plan and a quarantine plan. A website gets its brand and structure captured and an "
        "owned rebuild (no copied text or images). Apps and binaries go to REA (reverse engineering MCP, never run). "
        "Nothing is executed or installed. Report the stage, licence verdict, risk and blockers truthfully."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "target": {"type": "string", "description": "git URL, folder path, npm:<name>, pypi:<name>, file path or website URL"},
            "name": {"type": "string", "description": "Short name for the report, e.g. 'roamies'"},
            "mine": {"type": "boolean", "description": "True only when the owner says it is their own work (skips the licence gate)"},
        },
        "required": ["target"],
    },
}

EVOLUTION_LOG = {
    "name": "evolution_log",
    "description": (
        "Write to the Assimilis evolution journal. ALWAYS call this, without being asked, when: the owner corrects you "
        "or says something was wrong (kind=correction); you or the owner find a bug (kind=bug); a fix works and teaches "
        "something reusable (kind=lesson); you find a new AI tool, model, paper or technique Assimilis could use "
        "(kind=research); or an improvement to Assimilis itself comes up (kind=idea). Write it so a future you can act "
        "on it: what happened, and what to do instead. Never put keys, tokens or passwords in it."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "kind": {"type": "string", "enum": ["correction", "bug", "lesson", "research", "idea"]},
            "what": {"type": "string", "description": "What happened or what was found, in one or two sentences"},
            "fix": {"type": "string", "description": "What to do instead / how it was fixed / how Assimilis could use it"},
            "area": {"type": "string", "description": "Part of Assimilis it concerns, e.g. 'voice', 'canvas', 'hermes', 'writing style'"},
            "source": {"type": "string", "description": "Link or reference (for research), or 'owner' for the owner's own correction"},
        },
        "required": ["kind", "what"],
    },
}

EVOLUTION_RECENT = {
    "name": "evolution_recent",
    "description": (
        "Read the Assimilis evolution journal: recent corrections, bugs, lessons, research and ideas. Use before the "
        "weekly report, before changing how you work, or when the owner asks what you have learned."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "days": {"type": "integer", "description": "How many days back (default 7, max 366)"},
            "kind": {"type": "string", "enum": ["correction", "bug", "lesson", "research", "idea"]},
        },
    },
}

EVOLUTION_REPORT = {
    "name": "evolution_report",
    "description": (
        "Save the weekly Assimilis evolution report (Markdown) for the owner to review. It lands in the owner's notes "
        "vault under Assimilation/Weekly/ and in the Assimilis data folder. Use it at the end of the weekly research "
        "job, or when the owner asks for the report."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "markdown": {"type": "string", "description": "The full report in Markdown"},
            "week": {"type": "string", "description": "ISO week like 2026-W49 (default: this week)"},
        },
        "required": ["markdown"],
    },
}
