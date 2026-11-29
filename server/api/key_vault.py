"""One encrypted key vault for every Assimilis agent (owner, 2026-11-29: "see all keys").

What it holds:
* **Keys:** API keys, tokens and passwords, by name (OPENAI_API_KEY, ELEVENLABS_API_KEY, GITHUB_TOKEN, ...).
* **MCP servers:** the owner adds a server once and every agent gets it: Hermes (config.yaml ``mcp_servers``),
  OpenCode (opencode.json ``mcp``), OpenMausBot (config.json ``mcpServers``), and every Claude Code / Codex run.

Encryption and storage:
* The vault file (<STATE_DIR>/key_vault/vault.enc) is encrypted with Fernet (AES-128-CBC + HMAC-SHA256,
  ``cryptography``).
* The master key is ASSIMILIS_VAULT_KEY when set; otherwise <STATE_DIR>/key_vault/master.key (0600).
* So a copied vault file or backup is useless on its own. Someone with the whole machine can still read it, as with
  any server-held key; the owner can keep the master key outside the state folder with ASSIMILIS_VAULT_KEY.

One source, kept in sync:
* Hermes reads its keys from ~/.hermes/.env. Every key saved here is written there too.
* Keys already in .env (set through Settings → Providers before the vault existed) are brought into the vault on first
  use.
* So the providers keep working unchanged and the vault always has every key.

Every agent may list and read every key (the owner's decision). Each read is recorded in an audit log (who read what,
when) that the owner can see. Agents cannot change keys; only the signed-in owner can.
"""
from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

NAME_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,80}$")
MCP_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,40}$")
SECRET_NAME_RE = re.compile(r"(KEY|TOKEN|SECRET|PASSWORD|PASS|CREDENTIALS?|AUTH)(_|$)")
MAX_VALUE = 16384
MAX_AUDIT = 2000
RESERVED_MCP = {"assimilis-hub"}
_LOCK = threading.RLock()


class VaultError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


# ── storage ──────────────────────────────────────────────────────────────────────────────────────────────────

def _dir() -> Path:
    from api import agent_delegation
    p = Path(os.environ.get("ASSIMILIS_VAULT_DIR", "") or (agent_delegation._state_dir() / "key_vault"))
    p.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(p, 0o700)
    except OSError:
        pass
    return p


def _write_private(path: Path, data: bytes) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "wb") as fh:
        fh.write(data)
    os.replace(tmp, path)


def _fernet():
    from cryptography.fernet import Fernet
    env = os.environ.get("ASSIMILIS_VAULT_KEY", "").strip()
    if env:
        return Fernet(env.encode())
    p = _dir() / "master.key"
    if not p.is_file():
        _write_private(p, Fernet.generate_key())
    return Fernet(p.read_bytes().strip())


def _load() -> dict:
    p = _dir() / "vault.enc"
    if not p.is_file():
        return {"keys": {}, "mcp_servers": {}, "imported_env": False}
    try:
        data = json.loads(_fernet().decrypt(p.read_bytes()).decode("utf-8"))
    except Exception as exc:
        raise VaultError(500, f"The key vault could not be opened (wrong master key?): {type(exc).__name__}") from exc
    data.setdefault("keys", {})
    data.setdefault("mcp_servers", {})
    return data


def _save(data: dict) -> None:
    _write_private(_dir() / "vault.enc", _fernet().encrypt(json.dumps(data).encode("utf-8")))


def _hermes_env_path() -> Path | None:
    try:
        from api import providers
        return providers._get_hermes_home() / ".env"
    except Exception:
        return None


def _mirror_to_env(updates: dict[str, str | None]) -> None:
    """Keep Hermes's .env in step, so the providers (and Hermes) use the same keys."""
    path = _hermes_env_path()
    if path is None:
        return
    try:
        from api import providers
        providers._write_env_file(path, updates)
    except Exception as exc:
        logger.warning("key vault: could not update Hermes .env: %s", exc)


def _ensure_imported(data: dict) -> dict:
    """The first time, bring the keys already in Hermes's .env into the vault."""
    if data.get("imported_env"):
        return data
    path = _hermes_env_path()
    if path is not None and path.is_file():
        try:
            from api import providers
            for name, value in providers._load_env_file(path).items():
                if NAME_RE.match(name) and SECRET_NAME_RE.search(name) and value and name not in data["keys"]:
                    data["keys"][name] = {"value": value, "note": "", "source": "hermes-env", "updated": time.time()}
        except Exception as exc:
            logger.debug("key vault import: %s", exc)
    data["imported_env"] = True
    _save(data)
    return data


def _vault() -> dict:
    with _LOCK:
        return _ensure_imported(_load())


def _audit(caller: str, action: str, name: str) -> None:
    p = _dir() / "audit.jsonl"
    line = json.dumps({"at": time.time(), "who": caller or "unknown", "action": action, "name": name})
    with _LOCK:
        try:
            lines = p.read_text(encoding="utf-8").splitlines()[-(MAX_AUDIT - 1):] if p.is_file() else []
        except OSError:
            lines = []
        lines.append(line)
        _write_private(p, ("\n".join(lines) + "\n").encode("utf-8"))


def _mask(value: str) -> str:
    v = str(value or "")
    return (v[:4] + "…" + v[-4:]) if len(v) > 12 else "•" * min(len(v), 8)


# ── keys ─────────────────────────────────────────────────────────────────────────────────────────────────────

def list_keys() -> list[dict]:
    """Every key's name, where it came from, when it changed and a masked preview (never the value)."""
    keys = _vault()["keys"]
    return [{"name": n, "preview": _mask(k.get("value", "")), "note": k.get("note", ""), "source": k.get("source", ""),
             "updated": k.get("updated", 0)} for n, k in sorted(keys.items())]


def get_key(name: str, *, caller: str = "") -> str:
    """One key's value. Every read is recorded in the audit log."""
    name = str(name or "").strip().upper()
    keys = _vault()["keys"]
    if name not in keys:
        raise VaultError(404, f"No key named {name} in the vault. Keys: {', '.join(sorted(keys)) or 'none yet'}")
    _audit(caller, "read", name)
    return str(keys[name].get("value") or "")


def set_key(name: str, value: str, *, note: str = "", caller: str = "owner") -> dict:
    name = str(name or "").strip().upper()
    value = str(value or "").strip()
    if not NAME_RE.match(name):
        raise VaultError(400, "A key name is CAPITALS_WITH_UNDERSCORES, e.g. OPENAI_API_KEY")
    if not value or len(value) > MAX_VALUE or "\n" in value or "\r" in value:
        raise VaultError(400, f"A key value is one line of 1 to {MAX_VALUE} characters")
    with _LOCK:
        data = _vault()
        data["keys"][name] = {"value": value, "note": str(note or "")[:200], "source": "vault", "updated": time.time()}
        _save(data)
    _mirror_to_env({name: value})
    _audit(caller, "set", name)
    return {"name": name, "preview": _mask(value)}


def delete_key(name: str, *, caller: str = "owner") -> bool:
    name = str(name or "").strip().upper()
    with _LOCK:
        data = _vault()
        if name not in data["keys"]:
            return False
        data["keys"].pop(name)
        _save(data)
    _mirror_to_env({name: None})
    _audit(caller, "delete", name)
    return True


# ── MCP servers: added once, given to every agent ────────────────────────────────────────────────────────────

def _clean_mcp(spec: dict) -> dict:
    if not isinstance(spec, dict):
        raise VaultError(400, "an MCP server is an object")
    if spec.get("url"):
        url = str(spec["url"]).strip()
        if not url.startswith(("https://", "http://127.0.0.1", "http://localhost")):
            raise VaultError(400, "a remote MCP server needs an https:// address (or a local one)")
        headers = {str(k)[:80]: str(v)[:4000] for k, v in (spec.get("headers") or {}).items()} if isinstance(spec.get("headers"), dict) else {}
        return {"type": "http", "url": url[:500], "headers": headers}
    command = str(spec.get("command") or "").strip()
    if not command:
        raise VaultError(400, "an MCP server needs a command (local) or a url (remote)")
    args = [str(a)[:500] for a in (spec.get("args") or [])][:40] if isinstance(spec.get("args"), list) else []
    env = {str(k)[:80]: str(v)[:4000] for k, v in (spec.get("env") or {}).items()} if isinstance(spec.get("env"), dict) else {}
    return {"command": command[:300], "args": args, "env": env}


def _resolve_refs(value: str, keys: dict) -> str:
    """``${vault:NAME}`` inside an MCP server's env or headers is filled in from the vault when it is handed out."""
    return re.sub(r"\$\{vault:([A-Z][A-Z0-9_]{1,80})\}", lambda m: str((keys.get(m.group(1)) or {}).get("value") or ""), value)


def mcp_servers(*, resolved: bool = True) -> dict[str, dict]:
    """The owner's MCP servers, ready for an agent's config (vault references filled in when ``resolved``)."""
    data = _vault()
    out = {}
    for name, spec in data["mcp_servers"].items():
        s = json.loads(json.dumps(spec))
        if resolved:
            for field in ("env", "headers"):
                if isinstance(s.get(field), dict):
                    s[field] = {k: _resolve_refs(v, data["keys"]) for k, v in s[field].items()}
        out[name] = s
    return out


def add_mcp_server(name: str, spec: dict, *, caller: str = "owner") -> dict:
    name = str(name or "").strip().lower()
    if not MCP_NAME_RE.match(name) or name in RESERVED_MCP:
        raise VaultError(400, "an MCP server name is lowercase letters, digits, - or _ (and not assimilis-hub)")
    clean = _clean_mcp(spec)
    with _LOCK:
        data = _vault()
        data["mcp_servers"][name] = clean
        _save(data)
    _audit(caller, "mcp-add", name)
    apply_mcp_everywhere()
    return {"name": name, **({k: v for k, v in clean.items() if k not in ("env", "headers")})}


def remove_mcp_server(name: str, *, caller: str = "owner") -> bool:
    with _LOCK:
        data = _vault()
        if name not in data["mcp_servers"]:
            return False
        data["mcp_servers"].pop(name)
        _save(data)
    _audit(caller, "mcp-remove", name)
    apply_mcp_everywhere()
    return True


def apply_mcp_everywhere() -> dict[str, str]:
    """Give the owner's MCP servers to every agent that keeps its own config (best effort; reports what happened)."""
    done: dict[str, str] = {}
    try:
        from api import opencode_proxy
        done["opencode"] = "ok" if opencode_proxy.write_runtime_opencode_config() else "no config path"
    except Exception as exc:
        done["opencode"] = f"skipped: {type(exc).__name__}"
    try:
        from api import openmausbot_proxy
        openmausbot_proxy._seed_config_before_boot()
        done["openmausbot"] = "ok (applies when it next starts)"
    except Exception as exc:
        done["openmausbot"] = f"skipped: {type(exc).__name__}"
    try:
        done["hermes"] = _apply_to_hermes()
    except Exception as exc:
        done["hermes"] = f"skipped: {type(exc).__name__}"
    return done


def _apply_to_hermes() -> str:
    from hermes_cli.config import load_config, save_config
    cfg = load_config() or {}
    servers = dict(cfg.get("mcp_servers") or {})
    owned = set(cfg.get("assimilis_vault_mcp") or [])
    for name in owned - set(mcp_servers(resolved=False)):
        servers.pop(name, None)
    for name, spec in mcp_servers().items():
        servers[name] = ({"url": spec["url"], "headers": spec.get("headers", {})} if spec.get("url")
                         else {"command": spec["command"], "args": spec.get("args", []), "env": spec.get("env", {})})
    cfg["mcp_servers"] = servers
    cfg["assimilis_vault_mcp"] = sorted(mcp_servers(resolved=False))
    save_config(cfg)
    return "ok"


def audit(limit: int = 100) -> list[dict]:
    p = _dir() / "audit.jsonl"
    try:
        rows = [json.loads(line) for line in p.read_text(encoding="utf-8").splitlines() if line.strip()]
    except (OSError, ValueError):
        rows = []
    return rows[-max(1, min(int(limit or 100), MAX_AUDIT)):][::-1]


# ── HTTP ─────────────────────────────────────────────────────────────────────────────────────────────────────

def handle(body: dict, *, caller: str = "", owner: bool = False) -> tuple[dict, int]:
    """Agents (``owner=False``): list_keys, get_key, list_mcp. The signed-in owner also: set_key, delete_key,
    add_mcp, remove_mcp, apply_mcp, audit."""
    if not isinstance(body, dict):
        return {"error": "body must be an object"}, 400
    op = str(body.get("op") or "")
    try:
        if op == "list_keys":
            return {"ok": True, "keys": list_keys()}, 200
        if op == "get_key":
            return {"ok": True, "name": str(body.get("name") or "").upper(),
                    "value": get_key(str(body.get("name") or ""), caller=caller or ("owner" if owner else "agent"))}, 200
        if op == "list_mcp":
            return {"ok": True, "mcp_servers": {n: {k: v for k, v in s.items() if k not in ("env", "headers")}
                                                for n, s in mcp_servers(resolved=False).items()}}, 200
        if not owner and op in ("set_key", "delete_key", "add_mcp", "remove_mcp", "apply_mcp", "audit"):
            return {"ok": False, "error": "Only the signed-in owner can change the vault"}, 403
        if op == "set_key":
            return {"ok": True, "key": set_key(str(body.get("name") or ""), str(body.get("value") or ""), note=str(body.get("note") or ""))}, 200
        if op == "delete_key":
            return {"ok": True, "deleted": delete_key(str(body.get("name") or ""))}, 200
        if op == "add_mcp":
            return {"ok": True, "server": add_mcp_server(str(body.get("name") or ""), body.get("server") or {})}, 200
        if op == "remove_mcp":
            return {"ok": True, "removed": remove_mcp_server(str(body.get("name") or ""))}, 200
        if op == "apply_mcp":
            return {"ok": True, "applied": apply_mcp_everywhere()}, 200
        if op == "audit":
            return {"ok": True, "audit": audit(int(body.get("limit") or 100))}, 200
    except VaultError as exc:
        return {"ok": False, "error": str(exc)}, exc.status
    return {"ok": False, "error": "unknown op"}, 400
