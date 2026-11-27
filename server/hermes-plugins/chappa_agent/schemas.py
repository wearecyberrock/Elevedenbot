"""JSON schemas for Assimilis ↔ Chappa V2 Hermes tools."""

CHAPPA_STATUS = {
    "name": "chappa_status",
    "description": "Get live status from Chappa V2 (3D Hacker Mask state, open Vigil SOC cases, God's Eye Globe pins, and active bridges).",
    "parameters": {"type": "object", "properties": {}, "required": []},
}

CHAPPA_TRIAGE = {
    "name": "chappa_triage",
    "description": "Send a defensive security alert or IOC to Chappa V2's Vigil AI SOC for triage, MITRE ATT&CK mapping, and optional 3D globe pinning.",
    "parameters": {
        "type": "object",
        "properties": {
            "title": {"type": "string", "description": "Short defensive alert or incident title"},
            "target": {"type": "string", "description": "Affected host, IP, or IOC"},
            "severity": {"type": "string", "enum": ["critical", "high", "medium", "low", "info"]},
            "lat": {"type": "number", "description": "Optional latitude for God's Eye View pin"},
            "lon": {"type": "number", "description": "Optional longitude for God's Eye View pin"},
        },
        "required": ["title"],
    },
}

CHAPPA_GLOBE_FOCUS = {
    "name": "chappa_globe_focus",
    "description": "Fly Chappa V2's God's Eye View 3D globe camera to specific coordinates and label.",
    "parameters": {
        "type": "object",
        "properties": {
            "lat": {"type": "number"},
            "lon": {"type": "number"},
            "label": {"type": "string"},
        },
        "required": ["lat", "lon"],
    },
}

CHAPPA_DEFENSIVE_CHECK = {
    "name": "chappa_defensive_check",
    "description": "Run a read-only defensive posture audit (DNS, TLS certificate, and HTTP security headers) on an authorized hostname and log findings to Full Vigil SOC & Full God's Eye View.",
    "parameters": {
        "type": "object",
        "properties": {
            "host": {"type": "string", "description": "Authorized hostname to inspect (e.g. example.com)"},
        },
        "required": ["host"],
    },
}

CHAPPA_VIGIL_WORKFLOWS = {
    "name": "chappa_vigil_workflows",
    "description": "List available Markdown WORKFLOW.md incident-response playbooks loaded in Chappa V2's Full Vigil AI SOC.",
    "parameters": {"type": "object", "properties": {}, "required": []},
}

CHAPPA_VIGIL_FINDINGS = {
    "name": "chappa_vigil_findings",
    "description": "List recent security findings stored in Chappa V2's Full Vigil AI SOC PostgreSQL database.",
    "parameters": {"type": "object", "properties": {}, "required": []},
}
