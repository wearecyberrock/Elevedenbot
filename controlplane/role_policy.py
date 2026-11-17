"""Roles for the people in a business (DAOP phase 1): what each role may use, and how much.

A business owner (the CEO, a `client` account) gives each staff member a position. A position made with a tier
(admin, manager, staff or guest) carries a role policy:
  - models: the shared models it may call ("*" for all, "prefix/*", or exact ids; empty means none);
  - budget: daily and monthly dollars and daily subscription requests (0 means no extra limit beyond the system's);
  - scopes: which memory stores, files and connections it may reach ("*", "own", or ids);
  - objects and templates: which World objects and templates it may add ("*" or names);
  - approval: who approves risky actions ("auto", "ask" the member, or the "owner");
  - canvas: the canvas type its World starts with.

This module is the single place that validates a policy and finds a member's policy. The shared-model ledger
enforces models and budgets on the server, where a member's own World cannot change them. Data scopes are enforced
by the member's own World server, which asks the shared-model broker for them (webui/api/role_scopes.py; memory
stores first). Positions made before roles existed (no tier) keep today's limits until the owner gives them a tier.
"""
from __future__ import annotations

import json
import re
import sqlite3
from contextlib import closing
from pathlib import Path

TIERS = ("admin", "manager", "staff", "guest")
APPROVALS = ("auto", "ask", "owner")
CANVASES = ("general", "sales", "marketing", "accounting", "it", "security", "ops", "hr", "support", "projects",
            "research")
SCOPE_KEYS = ("memory", "files", "connections")
BUDGET_KEYS = ("daily_usd", "monthly_usd", "daily_requests")
NAME_RE = re.compile(r"^(\*|own|[A-Za-z0-9][A-Za-z0-9_.:/@-]{0,119}(/\*)?)$")
MAX_ITEMS = 100
MAX_USD = 10_000
MAX_REQUESTS = 1000

TEMPLATES = {
    "admin": {"models": ["*"], "budget": {"daily_usd": 5, "monthly_usd": 100, "daily_requests": 100},
              "scopes": {"memory": ["*"], "files": ["*"], "connections": ["*"]},
              "objects": ["*"], "templates": ["*"], "approval": "ask", "canvas": "general"},
    "manager": {"models": ["*"], "budget": {"daily_usd": 3, "monthly_usd": 60, "daily_requests": 60},
                "scopes": {"memory": ["*"], "files": ["*"], "connections": ["own"]},
                "objects": ["*"], "templates": ["*"], "approval": "ask", "canvas": "general"},
    "staff": {"models": ["*"], "budget": {"daily_usd": 1, "monthly_usd": 20, "daily_requests": 20},
              "scopes": {"memory": ["own"], "files": ["own"], "connections": []},
              "objects": ["*"], "templates": ["*"], "approval": "ask", "canvas": "general"},
    "guest": {"models": [], "budget": {"daily_usd": 0, "monthly_usd": 0, "daily_requests": 0},
              "scopes": {"memory": [], "files": [], "connections": []},
              "objects": [], "templates": [], "approval": "owner", "canvas": "general"},
}


def templates() -> dict:
    """Copies of the starting policy for each tier, for the owner's role editor."""
    return json.loads(json.dumps(TEMPLATES))


def _names(value, what):
    if not isinstance(value, list) or len(value) > MAX_ITEMS:
        raise ValueError(f"{what} must be a list of up to {MAX_ITEMS} names")
    out = []
    for item in value:
        if not isinstance(item, str) or not NAME_RE.match(item):
            raise ValueError(f"Each {what} entry is *, own, or a name of up to 120 letters, numbers and ._:/@-")
        if item not in out:
            out.append(item)
    return out


def _amount(value, cap, what):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= cap:
        raise ValueError(f"{what} must be a number from 0 to {cap}")
    return round(float(value), 2) if isinstance(value, float) else int(value)


def normalize(tier, data=None) -> dict:
    """A complete, valid policy for `tier`: the tier's template with the owner's changes. Raises ValueError."""
    if tier not in TIERS:
        raise ValueError("Use a tier of admin, manager, staff or guest")
    data = data if isinstance(data, dict) else {}
    unknown = set(data) - {"models", "budget", "scopes", "objects", "templates", "approval", "canvas"}
    if unknown:
        raise ValueError("Unknown role settings: " + ", ".join(sorted(unknown))[:120])
    pol = templates()[tier]
    if "models" in data:
        pol["models"] = _names(data["models"], "models")
    if "budget" in data:
        b = data["budget"]
        if not isinstance(b, dict) or set(b) - set(BUDGET_KEYS):
            raise ValueError("budget takes daily_usd, monthly_usd and daily_requests")
        for k in ("daily_usd", "monthly_usd"):
            if k in b:
                pol["budget"][k] = _amount(b[k], MAX_USD, k)
        if "daily_requests" in b:
            v = b["daily_requests"]
            if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= MAX_REQUESTS:
                raise ValueError(f"daily_requests must be a whole number from 0 to {MAX_REQUESTS}")
            pol["budget"]["daily_requests"] = v
    if "scopes" in data:
        s = data["scopes"]
        if not isinstance(s, dict) or set(s) - set(SCOPE_KEYS):
            raise ValueError("scopes take memory, files and connections")
        for k in SCOPE_KEYS:
            if k in s:
                pol["scopes"][k] = _names(s[k], "scope")
    for k in ("objects", "templates"):
        if k in data:
            pol[k] = _names(data[k], k)
    if "approval" in data:
        if data["approval"] not in APPROVALS:
            raise ValueError("approval is auto, ask or owner")
        pol["approval"] = data["approval"]
    if "canvas" in data:
        if data["canvas"] not in CANVASES:
            raise ValueError("canvas is one of " + ", ".join(CANVASES))
        pol["canvas"] = data["canvas"]
    return dict(pol, tier=tier)


def allows(names, value: str) -> bool:
    """True when `value` matches the list: "*", an exact name, or a "prefix/*" entry."""
    for n in names or ():
        if n == "*" or n == value or (n.endswith("/*") and value.startswith(n[:-1])):
            return True
    return False


def scope_allows(policy, kind: str, name: str, own: bool = False) -> bool:
    """May this role reach one memory store, file or connection?

    No policy (the owner, the creator, a position without a tier) keeps today's access. Otherwise the role's list for
    `kind` decides: "*" is everything, "own" is what belongs to the member (the caller says so with `own`), and any
    other entry is an exact id or a "prefix/*". An empty list, an unknown kind or a closed policy allows nothing.
    """
    if policy is None:
        return True
    if kind not in SCOPE_KEYS or policy.get("closed"):
        return False
    names = (policy.get("scopes") or {}).get(kind) or []
    if own and "own" in names:
        return True
    return allows([n for n in names if n != "own"], str(name or ""))


def model_allowed(policy, model: str) -> bool:
    return policy is None or allows(policy.get("models"), str(model or ""))


# A staff member whose position can't be read gets nothing, never more.
CLOSED = dict(normalize("guest"), closed=True)


def for_user(accounts, business_root, uid):
    """The role policy that binds `uid`, or None when no role policy applies.

    None for the creator, system admins, business owners and staff on a position without a tier (today's limits
    still apply to them). A staff member's tiered position gives its policy. If the member's team file can't be read,
    the result is CLOSED.
    """
    invites = []
    try:
        with closing(sqlite3.connect("file:" + str(accounts) + "?mode=ro", uri=True)) as d:
            row = d.execute("SELECT role,tenant_id,enabled FROM users WHERE id=?", (uid,)).fetchone()
            if row and row[0] == "staff" and row[1]:
                try:
                    invites = [r[0] for r in d.execute("SELECT id FROM invites WHERE redeemed_by=? AND tenant_id=?", (uid, row[1]))]
                except sqlite3.OperationalError:
                    invites = []
    except sqlite3.OperationalError as e:
        if "no such column" in str(e):
            return None                      # an older account store without businesses
        raise
    if not row or row[2] != 1 or row[0] != "staff" or not row[1]:
        return None
    team_file = Path(business_root) / str(row[1]) / "team.json"
    if not re.match(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$", str(row[1])):
        return CLOSED
    if not team_file.exists():
        return None
    try:
        team = json.loads(team_file.read_text(encoding="utf-8"))
        name = team.get("members", {}).get(uid)
        if not name:                         # invited onto a position, not yet settled by the business service
            name = next((team.get("pending", {})[i] for i in invites if i in team.get("pending", {})), None)
        pos = team.get("positions", {}).get(name) if name else None
    except (OSError, ValueError, AttributeError):
        return CLOSED
    role = (pos or {}).get("role")
    if not role:
        return None
    try:
        return normalize(role.get("tier"), {k: v for k, v in role.items() if k != "tier"})
    except (ValueError, AttributeError):
        return CLOSED
