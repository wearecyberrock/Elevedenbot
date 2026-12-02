"""OpenAI-compatible tool schemas for the HES V2 Hermes plugin."""

READ_TELEMETRY = {
    "name": "hes_read_telemetry",
    "description": "Read mined Phone + Desktop PC behavioral telemetry (productive vs distraction minutes, top apps/domains, sleep, steps, workouts, GPS places, and paired devices).",
    "parameters": {
        "type": "object",
        "properties": {
            "days": {"type": "integer", "minimum": 1, "maximum": 90, "description": "Number of recent days (default 7)."},
        },
    },
}

READ_JOURNAL = {
    "name": "hes_read_journal",
    "description": "Search and read entries from the owner's Living Journal (moods, energy, triggers, lessons, life domains).",
    "parameters": {
        "type": "object",
        "properties": {
            "days": {"type": "integer", "minimum": 1, "maximum": 365, "description": "Lookback days (default 30)."},
            "q": {"type": "string", "description": "Optional text search query."},
            "tag": {"type": "string", "description": "Optional tag or domain filter (e.g., gym, study, social)."},
            "limit": {"type": "integer", "minimum": 1, "maximum": 100, "description": "Max entries to return (default 25)."},
        },
    },
}

WRITE_JOURNAL = {
    "name": "hes_write_journal",
    "description": "Save a personal event, reflection, win, struggle, or mood into the Living Journal. Automatically detects domains and triggers HES Auto-Evolution when recurring habits emerge.",
    "parameters": {
        "type": "object",
        "properties": {
            "text": {"type": "string", "description": "Journal text (required)."},
            "summary": {"type": "string", "description": "Optional concise summary."},
            "mood": {"type": "integer", "minimum": 1, "maximum": 5},
            "energy": {"type": "integer", "minimum": 1, "maximum": 5},
            "domains": {"type": "array", "items": {"type": "string"}, "description": "Life domains (e.g., gym, looksmaxing, study, social)."},
            "triggers": {"type": "array", "items": {"type": "string"}, "description": "Behavioral triggers (e.g., late_night, doomscrolling, stress)."},
            "lessons": {"type": "array", "items": {"type": "string"}, "description": "Key lessons extracted."},
        },
        "required": ["text"],
    },
}

GET_MIRROR = {
    "name": "hes_get_mirror",
    "description": "Get the HES Self-Mirror pattern report: trigger chains, productive vs distraction reality, honest blindspots, mood correlations, 2-minute nightly debrief, and weekly intel.",
    "parameters": {
        "type": "object",
        "properties": {
            "days": {"type": "integer", "minimum": 1, "maximum": 90, "description": "Lookback window in days (default 14)."},
        },
    },
}

SET_CLASS = {
    "name": "hes_set_class",
    "description": "Dynamically assign, promote, or demote the owner's real-life HES Class based on real discipline, character, physique, focus, and wealth (e.g., Trash, Bum, Beta, Poor Man, Drifter, Grinder, Working Man, Righteous Man, Alpha, Rich Man, Apex Man). Never use fantasy RPG classes.",
    "parameters": {
        "type": "object",
        "properties": {
            "name": {"type": "string", "description": "Real-life class/title (e.g., Grinder, Righteous Man, Alpha, Bum)."},
            "reason": {"type": "string", "description": "Clear, honest behavioral reason for this class assignment."},
        },
        "required": ["name", "reason"],
    },
}

MANAGE_RULES = {
    "name": "hes_manage_rules",
    "description": "List, add, update, pause, or delete synced HES reflex rules (blocked domains, app limits, bedtime lockouts, soft vs hard mode) enforced on both HES Mobile and Desktop PC.",
    "parameters": {
        "type": "object",
        "properties": {
            "action": {"type": "string", "enum": ["list", "upsert", "delete"], "description": "Operation to perform."},
            "rule": {"type": "object", "description": "Rule object when action='upsert' (name, kind, mode, patterns, lock_seconds, daily_limit_min, enabled, message, quest_title)."},
            "rule_id": {"type": "string", "description": "Rule ID when action='delete'."},
        },
        "required": ["action"],
    },
}

CREATE_QUEST = {
    "name": "hes_create_quest_or_trial",
    "description": "Issue a real-life HES side quest, multi-day Trial, or scheduled calendar block.",
    "parameters": {
        "type": "object",
        "properties": {
            "kind": {"type": "string", "enum": ["quest", "plan"], "description": "quest (mission/trial) or plan (calendar slot)."},
            "title": {"type": "string", "description": "Clear actionable title."},
            "module": {"type": "string", "description": "Optional HES tracker module id."},
            "target": {"type": "number", "description": "Target quantity (for quests)."},
            "unit": {"type": "string", "description": "Unit (e.g., min, reps, days)."},
            "due": {"type": "string", "description": "YYYY-MM-DD due date (for quests/trials)."},
            "date": {"type": "string", "description": "YYYY-MM-DD date (for calendar plan)."},
            "start": {"type": "string", "description": "HH:MM start time (for calendar plan)."},
            "end": {"type": "string", "description": "HH:MM end time (for calendar plan)."},
        },
        "required": ["title"],
    },
}

EVOLVE_DOMAIN = {
    "name": "hes_evolve_domain",
    "description": "Autonomously evolve HES around a discovered life domain (e.g., gym, looksmaxing, study, boxing, piano): creates/updates a real Hermes SKILL.md, creates a HES tracker, schedules upcoming calendar blocks, computes progressive recommendations, and rearranges HES dashboard priorities.",
    "parameters": {
        "type": "object",
        "properties": {
            "domain": {"type": "string", "description": "Domain slug (e.g., gym, looksmaxing, study, social, boxing). Omit or pass 'auto' to run automatic discovery."},
            "title": {"type": "string", "description": "Display title for this evolved system."},
            "goal": {"type": "string", "description": "Concrete real-life goal."},
            "schedule": {"type": "array", "items": {"type": "object"}, "description": "Weekly calendar slots: [{weekday: 0..6, start: '17:30', end: '18:45', title: 'Gym: Push Day'}]."},
            "recommendations": {"type": "array", "items": {"type": "string"}, "description": "Concrete next recommendations."},
            "skill_instructions": {"type": "string", "description": "Custom standing instructions for the generated Hermes SKILL.md."},
        },
    },
}

LOG_DOMAIN_RECORD = {
    "name": "hes_log_domain_record",
    "description": "Store structured data for an evolved HES domain (e.g., gym workout split, exercises, sets, reps, weights, PRs) and immediately recalculate progressive next-session recommendations and update the domain's Hermes skill.",
    "parameters": {
        "type": "object",
        "properties": {
            "domain": {"type": "string", "description": "Domain slug (e.g., gym, study, looksmaxing)."},
            "kind": {"type": "string", "description": "Record kind (e.g., workout, session, pr, check_in)."},
            "data": {"type": "object", "description": "Structured payload (for gym: {split, duration_min, exercises: [{name, sets, reps, weight}], notes})."},
        },
        "required": ["domain", "data"],
    },
}

PUSH_POPUP = {
    "name": "hes_push_popup",
    "description": "Live-code and dispatch an HMAC-signed System popup overlay to the owner's paired Android phone and/or Desktop PC in soft or hard mode. Pass custom HTML/CSS/JS (with window.HES bridge) or title+message for instant holographic styling.",
    "parameters": {
        "type": "object",
        "properties": {
            "title": {"type": "string", "description": "Popup title."},
            "message": {"type": "string", "description": "Direct intervention message / fallback text."},
            "mode": {"type": "string", "enum": ["soft", "hard"], "description": "soft (confront & acknowledge) or hard (force-exit offending app + cooldown lock)."},
            "lock_seconds": {"type": "integer", "minimum": 0, "maximum": 300, "description": "Cooldown seconds in hard mode."},
            "force_exit_app": {"type": "boolean", "description": "Force-exit offending app/tab when delivered."},
            "quest_title": {"type": "string", "description": "Optional emergency quest button shown in the popup."},
            "html": {"type": "string", "description": "Optional custom live-coded HTML/CSS/JS screen rendered inside the transparent WebView overlay."},
            "target_platform": {"type": "string", "enum": ["all", "android", "desktop"], "description": "Where to display the popup (default all)."},
        },
        "required": ["title"],
    },
}
