"""A role's data scopes, enforced on the server (DAOP phase 1).

The owner of a business gives each position a role, and a role lists which memory stores, files and connections it
may reach: "*" (everything), "own" (the member's own), exact ids or "prefix/*" (controlplane/role_policy.py). The
World only offered what a role allows; nothing stopped a call made by hand. This module is where the server says no.

Each signed-in account has its own World server, started for it by the accounts service
(controlplane/native_workspace.py) and reached only through a gate that names the account. That server can't read
the business's team file, so it asks the shared-model broker over its own private socket: the broker knows which
account the socket belongs to, so a member can't ask for someone else's role.

Who is bound:
  * a World server nobody manages (the owner's own, a desktop, a test): no role policy, today's access;
  * an owner, the creator, or a member on a position without a tier: the broker answers "no role", today's access;
  * a member on a tiered position: the role's scopes;
  * a managed server that can't reach the broker, or gets an answer it can't read: nothing (closed, never open).
    A World that has just started waits a few seconds for the broker's socket before it gives up;
  * a broker from before data scopes (it answers 403 or 404 for /v1/role): today's access, until it's restarted.

Memory stores are enforced first (api/world_memory.py). Every store on a member's own World server is the member's
own, so "own" allows them all there; an empty list allows none and ids allow only the stores named.
"""
from __future__ import annotations

import http.client
import json
import os
import socket
import threading
import time

KINDS = ("memory", "files", "connections")
SOCKET_ENV = "ASSIMILIS_SHARED_MODELS_SOCKET"
DEFAULT_SOCKET = "/ipc/m.sock"
TTL = 30.0            # a role change reaches a running World within this many seconds
RETRY = 3.0           # after a failed ask, try again this soon
START_TRIES = 4       # a World that has just started waits for the broker to make its socket (it looks every 3 s)
START_WAIT = 1.2
CLOSED = {"tier": "guest", "closed": True, "scopes": {k: [] for k in KINDS}}

_LOCK = threading.Lock()
_cache = {"at": 0.0, "ttl": 0.0, "policy": None, "set": False}


def managed() -> bool:
    """Is this World server one the accounts service started for a single account?"""
    return os.environ.get("HERMES_WEBUI_TRUSTED_AUTH_HEADER", "").strip().lower() == "x-assimilis-client"


class _UnixConnection(http.client.HTTPConnection):
    def __init__(self, path, timeout):
        super().__init__("assimilis-shared.invalid", timeout=timeout)
        self._path = path

    def connect(self):
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            sock.settimeout(self.timeout)
            sock.connect(self._path)
        except OSError:
            sock.close()
            raise
        self.sock = sock


def _ask(path: str, timeout: float = 3.0) -> tuple[int, bytes]:
    conn = _UnixConnection(path, timeout)
    try:
        conn.request("GET", "/v1/role")
        res = conn.getresponse()
        return res.status, res.read(65536)
    finally:
        conn.close()


def _read(status: int, raw: bytes):
    """The broker's answer as (policy, sure). `sure` is False for an answer worth asking again soon."""
    if status in (403, 404):
        return None, True                      # a broker from before data scopes
    if status != 200:
        return dict(CLOSED), False
    try:
        role = json.loads(raw.decode("utf-8")).get("role")
    except (ValueError, AttributeError, UnicodeDecodeError):
        return dict(CLOSED), False
    if role is None:
        return None, True
    scopes = role.get("scopes") if isinstance(role, dict) else None
    if not isinstance(scopes, dict) or role.get("closed"):
        return dict(CLOSED), True
    clean = {}
    for k in KINDS:
        names = scopes.get(k)
        if not isinstance(names, list) or not all(isinstance(n, str) for n in names):
            return dict(CLOSED), True
        clean[k] = list(names)
    return {"tier": str(role.get("tier") or ""), "closed": False, "scopes": clean}, True


def policy(ask=None, now=None):
    """The role policy that binds this World server's account, or None when none does."""
    if not managed():
        return None
    now = time.monotonic() if now is None else now
    with _LOCK:
        if _cache["set"] and now - _cache["at"] < _cache["ttl"]:
            return _cache["policy"]
        tries = 1 if _cache["set"] else START_TRIES
    for attempt in range(tries):
        try:
            pol, sure = _read(*(ask or _ask)(os.environ.get(SOCKET_ENV) or DEFAULT_SOCKET))
            break
        except (OSError, http.client.HTTPException):
            pol, sure = dict(CLOSED), False
            if attempt + 1 < tries:
                time.sleep(START_WAIT)
    with _LOCK:
        _cache.update(at=now, ttl=TTL if sure else RETRY, policy=pol, set=True)
    return pol


def forget() -> None:
    """Drop the remembered policy (tests, and after a role change is known)."""
    with _LOCK:
        _cache.update(at=0.0, ttl=0.0, policy=None, set=False)


def matches(names, value: str) -> bool:
    """The same rule as controlplane/role_policy.allows: "*", an exact name, or a "prefix/*" entry."""
    for n in names or ():
        if n == "*" or n == value or (n.endswith("/*") and value.startswith(n[:-1])):
            return True
    return False


def scope_allows(pol, kind: str, name: str, own: bool = False) -> bool:
    """The same rule as controlplane/role_policy.scope_allows (a test keeps the two in step)."""
    if pol is None:
        return True
    if kind not in KINDS or pol.get("closed"):
        return False
    names = (pol.get("scopes") or {}).get(kind) or []
    if own and "own" in names:
        return True
    return matches([n for n in names if n != "own"], str(name or ""))


def allowed(kind: str, name: str, own: bool = False) -> bool:
    return scope_allows(policy(), kind, name, own)


# ---- Files and connections (docs/ROLE-DATA-SCOPES.md) -------------------------
# What the kinds mean on a member's own World server (decided 2026-11-17):
#   files        the member's workspace, by path from its root. "*" and "own" are the whole workspace (it is the
#                member's own); "docs/*" is that folder and all inside it; "notes.md" is that one file.
#   connections  the MCP servers set up on that server, by name. "*" and "own" are all of them.
# An empty list is none of that kind: the routes below answer 403.
REFUSED = {"files": "Your role doesn't allow files. The business owner can change that in People.",
           "connections": "Your role doesn't allow connections. The business owner can change that in People."}


def route_kind(path: str):
    """Which kind of data a World server route reaches: "files", "connections" or None."""
    p = str(path or "").lower().rstrip("/")
    if p in ("/api/list", "/api/file", "/api/upload", "/api/workspaces") or p.startswith(
            ("/api/file/", "/api/upload/", "/api/workspace/", "/api/workspaces/")):
        return "files"
    if p == "/api/mcp" or p.startswith("/api/mcp/"):
        return "connections"
    return None


def reaches_any(kind: str) -> bool:
    """May this server's account reach anything of this kind at all?"""
    pol = policy()
    if pol is None:
        return True
    return not pol.get("closed") and bool((pol.get("scopes") or {}).get(kind))


def connection_allowed(name: str) -> bool:
    # Every MCP server on a member's own World server is the member's own.
    return allowed("connections", str(name or ""), own=True)


def file_allowed(rel: str) -> bool:
    """May this account reach the workspace path `rel` (from the workspace root, with forward slashes)?"""
    pol = policy()
    if pol is None:
        return True
    names = (pol.get("scopes") or {}).get("files") or []
    if pol.get("closed") or not names:
        return False
    if "*" in names or "own" in names:
        return True
    rel = str(rel or "").strip("/")
    if rel in ("", "."):
        return False                             # a role with named folders can't browse the whole workspace
    for n in names:
        if n == rel or (n.endswith("/*") and (rel == n[:-2] or rel.startswith(n[:-1]))):
            return True
    return False


def route_refusal(path: str, name: str | None = None):
    """Why this route is refused for this account, or None. `name`: the connection a route names in its path."""
    kind = route_kind(path)
    if kind is None or policy() is None:
        return None
    if not reaches_any(kind):
        return REFUSED[kind]
    if kind == "connections" and name and not connection_allowed(name):
        return "Your role doesn't allow this connection. The business owner can change that in People."
    return None
