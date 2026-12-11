"""Assimilis V2 Bot Kit backend: live bridge over the bundled hermes-bot-kit Hermes plugins.

Exposes the 4 hermes-bot-kit plugins (texting-style, email-drafts, remote-cua, slack-http) plus
hud_display as one clean API behind Assimilis's owner login (/api/world/botkit):

* state               -> Hermes version, plugin install/enable state, texting-style settings,
                         real email-drafts queue & rules, remote-cua take-over lease, Slack readiness,
                         and bot roster / profiles.
* sync_plugins        -> copy server/hermes-plugins/* into $HERMES_HOME/plugins/
* toggle_plugin       -> enable/disable a plugin in $HERMES_HOME/config.yaml (atomic write)
* save_texting_style  -> save texting-style config in $HERMES_HOME/config.yaml
* draft_create        -> create a pending draft in email-drafts' real store (never auto-sends)
* draft_discard       -> discard a pending/failed draft in email-drafts' real store
* draft_send          -> explicitly send a draft via email-drafts' engine (user-clicked Send only)
* draft_rules         -> update email-drafts rules.json (mode + allowed recipients)
* lease_take          -> take human control lease in remote-cua/lease.json
* lease_release       -> release human control lease back to the agent
* slack_test          -> verify SLACK_BOT_TOKEN via Slack auth.test (secrets never echoed)
"""
from __future__ import annotations

import importlib.util
import json
import logging
import os
import re
import shutil
import sys
import tempfile
import time
import urllib.request
import io
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

try:
    import yaml as _pyyaml  # type: ignore[import-untyped]
except ModuleNotFoundError:
    _pyyaml = None

try:
    from ruamel.yaml import YAML as _RuamelYAML  # type: ignore[import-untyped]
except ModuleNotFoundError:
    _RuamelYAML = None

SERVER_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = SERVER_DIR.parent
BUNDLED_PLUGINS_DIR = SERVER_DIR / "hermes-plugins"
HERMES_AGENT_DIR = REPO_DIR / "hermes-agent"

# Directory name -> Hermes plugin manifest name
KNOWN_PLUGINS: list[dict[str, str]] = [
    {
        "dir": "texting-style",
        "name": "texting-style",
        "title": "Texting Style",
        "summary": "Short, quick SMS-register bot replies in Bot Mode chats",
        "default_enabled": "1",
    },
    {
        "dir": "email-drafts",
        "name": "email-drafts",
        "title": "Email Drafts",
        "summary": "Bots write emails as draft cards; nothing sends until you click Send",
        "default_enabled": "1",
    },
    {
        "dir": "remote-cua",
        "name": "remote-cua",
        "title": "Remote Mac (CUA)",
        "summary": "Native computer_use on a remote Mac over SSH with human take-over lease",
        "default_enabled": "1",
    },
    {
        "dir": "slack-http",
        "name": "slack-platform",
        "title": "Slack HTTP Transport",
        "summary": "Events API HTTP transport add-on for Hermes's Slack platform",
        "default_enabled": "0",
    },
    {
        "dir": "hud_display",
        "name": "hud_display",
        "title": "Hologram Panels (HUD)",
        "summary": "Lets Hermes summon videos, pages, images, charts & code onto the Core",
        "default_enabled": "1",
    },
]
KNOWN_NAMES = {p["name"] for p in KNOWN_PLUGINS}
_DRAFT_ID_RE = re.compile(r"^ed_[0-9a-f]{16}$")


def _hermes_home() -> Path:
    env = os.environ.get("HERMES_HOME", "").strip()
    if env:
        return Path(env).expanduser()
    return Path.home() / ".hermes"


def _hermes_version() -> str:
    vendored = HERMES_AGENT_DIR / "VENDORED.md"
    if vendored.is_file():
        m = re.search(r"release tag `(v[0-9]+\.[0-9]+\.[0-9]+)`", vendored.read_text(encoding="utf-8", errors="ignore"))
        if m:
            return m.group(1)
    return "v0.23.3"


def _read_yaml(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    try:
        raw = path.read_text(encoding="utf-8")
        if _pyyaml is not None:
            data = _pyyaml.safe_load(raw) or {}
        elif _RuamelYAML is not None:
            loader = _RuamelYAML(typ="safe")
            data = loader.load(raw) or {}
        else:
            return {}
        return dict(data) if isinstance(data, dict) else {}
    except Exception:
        return {}


def _atomic_write_yaml(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if _pyyaml is not None:
        text = _pyyaml.safe_dump(data, sort_keys=False, allow_unicode=True)
    elif _RuamelYAML is not None:
        dumper = _RuamelYAML()
        dumper.default_flow_style = False
        dumper.allow_unicode = True
        buf = io.StringIO()
        dumper.dump(data, buf)
        text = buf.getvalue()
    else:
        raise RuntimeError("No YAML library (PyYAML or ruamel.yaml) available in Python environment")
    fd, tmp = tempfile.mkstemp(prefix=".config.", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            try:
                os.unlink(tmp)
            except OSError:
                pass


def _read_dotenv(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.is_file():
        return out
    for raw in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def _env_val(key: str, home: Path) -> str:
    v = os.environ.get(key, "").strip()
    if v:
        return v
    return _read_dotenv(home / ".env").get(key, "").strip()


def _load_plugin_module(plugin_dir: str, module_name: str):
    """Load a helper module directly from server/hermes-plugins/<plugin_dir>/<module_name>.py."""
    pkg_dir = BUNDLED_PLUGINS_DIR / plugin_dir
    pkg_key = f"_assimilis_botkit_{plugin_dir.replace('-', '_')}"
    if pkg_key not in sys.modules:
        pkg_spec = importlib.util.spec_from_file_location(
            pkg_key, str(pkg_dir / "__init__.py"), submodule_search_locations=[str(pkg_dir)]
        )
        if pkg_spec is None:
            raise RuntimeError(f"Cannot locate plugin package {plugin_dir}")
        pkg_mod = importlib.util.module_from_spec(pkg_spec)
        pkg_mod.__path__ = [str(pkg_dir)]  # type: ignore[attr-defined]
        sys.modules[pkg_key] = pkg_mod
    full_key = f"{pkg_key}.{module_name}"
    if full_key in sys.modules:
        return sys.modules[full_key]
    mod_path = pkg_dir / f"{module_name}.py"
    spec = importlib.util.spec_from_file_location(full_key, str(mod_path))
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot load {mod_path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[full_key] = mod
    spec.loader.exec_module(mod)
    return mod


def _sync_bundled_plugins(home: Path) -> list[str]:
    dst_root = home / "plugins"
    dst_root.mkdir(parents=True, exist_ok=True)
    synced: list[str] = []
    if not BUNDLED_PLUGINS_DIR.is_dir():
        return synced
    for pdir in sorted(BUNDLED_PLUGINS_DIR.iterdir()):
        if not pdir.is_dir() or not (pdir / "plugin.yaml").is_file():
            continue
        dst = dst_root / pdir.name
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(pdir, dst)
        synced.append(pdir.name)
    return synced


def _enabled_set(cfg: dict[str, Any]) -> set[str]:
    plugins_cfg = cfg.get("plugins")
    if not isinstance(plugins_cfg, dict):
        return set()
    raw = plugins_cfg.get("enabled")
    if isinstance(raw, list):
        return {str(x).strip() for x in raw if str(x).strip()}
    return set()


def _plugin_rows(home: Path, cfg: dict[str, Any]) -> list[dict[str, Any]]:
    enabled = _enabled_set(cfg)
    rows = []
    for meta in KNOWN_PLUGINS:
        installed = (home / "plugins" / meta["dir"] / "plugin.yaml").is_file()
        bundled = (BUNDLED_PLUGINS_DIR / meta["dir"] / "plugin.yaml").is_file()
        rows.append({
            "dir": meta["dir"],
            "name": meta["name"],
            "title": meta["title"],
            "summary": meta["summary"],
            "bundled": bundled,
            "installed": installed,
            "enabled": meta["name"] in enabled,
        })
    return rows


def _texting_style_cfg(cfg: dict[str, Any]) -> dict[str, Any]:
    plugins_cfg = cfg.get("plugins") if isinstance(cfg.get("plugins"), dict) else {}
    ts = plugins_cfg.get("texting-style") if isinstance(plugins_cfg.get("texting-style"), dict) else {}
    return {
        "enabled": bool(ts.get("enabled", True)),
        "bot_chat_only": bool(ts.get("bot_chat_only", True)),
        "platforms": str(ts.get("platforms", "") or ""),
        "extra_rules": str(ts.get("extra_rules", "") or ""),
    }


def _email_drafts_state(home: Path) -> dict[str, Any]:
    data_dir = home / "plugin-data" / "email-drafts"
    drafts_dir = data_dir / "drafts"
    drafts: list[dict[str, Any]] = []
    if drafts_dir.is_dir():
        for fp in sorted(drafts_dir.glob("ed_*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
            try:
                d = json.loads(fp.read_text(encoding="utf-8"))
                if isinstance(d, dict):
                    drafts.append({
                        "id": d.get("id") or fp.stem,
                        "to": d.get("to") or [],
                        "cc": d.get("cc") or [],
                        "subject": d.get("subject") or "",
                        "body": d.get("body") or "",
                        "status": d.get("status") or "pending",
                        "error": d.get("error") or "",
                        "created_at": d.get("created_at") or 0,
                        "sent_at": d.get("sent_at") or 0,
                    })
            except Exception:
                continue
    rules = {"mode": "approval", "allowed": []}
    rules_path = data_dir / "rules.json"
    if rules_path.is_file():
        try:
            r = json.loads(rules_path.read_text(encoding="utf-8"))
            if isinstance(r, dict):
                rules["mode"] = str(r.get("mode") or "approval")
                rules["allowed"] = [str(x) for x in (r.get("allowed") or []) if str(x).strip()]
        except Exception:
            pass
    return {"drafts": drafts[:50], "rules": rules, "data_dir": str(data_dir)}


def _remote_cua_state(home: Path, cfg: dict[str, Any]) -> dict[str, Any]:
    lease_mod = _load_plugin_module("remote-cua", "lease")
    lease_obj = lease_mod.read(home)
    cu = cfg.get("computer_use") if isinstance(cfg.get("computer_use"), dict) else {}
    rc = cu.get("remote_cua") if isinstance(cu.get("remote_cua"), dict) else {}
    return {
        "backend": str(cu.get("backend") or ""),
        "host": str(rc.get("host") or ""),
        "user": str(rc.get("user") or ""),
        "lease": lease_obj.to_dict(),
    }


def _slack_state(home: Path, cfg: dict[str, Any]) -> dict[str, Any]:
    mode = _env_val("SLACK_CONNECTION_MODE", home) or "socket"
    return {
        "mode": mode,
        "bot_token_set": bool(_env_val("SLACK_BOT_TOKEN", home)),
        "app_token_set": bool(_env_val("SLACK_APP_TOKEN", home)),
        "signing_secret_set": bool(_env_val("SLACK_SIGNING_SECRET", home)),
        "http_plugin_enabled": "slack-platform" in _enabled_set(cfg),
    }


def _bot_roster(home: Path) -> list[dict[str, Any]]:
    bots: list[dict[str, Any]] = [
        {
            "id": "default",
            "name": "Assimilis Bot",
            "role": "Primary Bot Mode chat",
            "pinned": True,
            "color": "#3d8c6e",
        }
    ]
    profiles_dir = home / "profiles"
    if profiles_dir.is_dir():
        palette = ["#7c6cf0", "#2893b3", "#e0a43a", "#c48b7c", "#5fb08f"]
        for idx, pdir in enumerate(sorted(profiles_dir.iterdir())):
            if not pdir.is_dir() or pdir.name.startswith("."):
                continue
            bots.append({
                "id": pdir.name,
                "name": pdir.name.replace("-", " ").replace("_", " ").title(),
                "role": "Hermes profile",
                "pinned": idx < 3,
                "color": palette[idx % len(palette)],
            })
    return bots


def get_state() -> dict[str, Any]:
    home = _hermes_home()
    cfg = _read_yaml(home / "config.yaml")
    return {
        "ok": True,
        "hermes_version": _hermes_version(),
        "hermes_home": str(home),
        "plugins": _plugin_rows(home, cfg),
        "texting_style": _texting_style_cfg(cfg),
        "email_drafts": _email_drafts_state(home),
        "remote_cua": _remote_cua_state(home, cfg),
        "slack": _slack_state(home, cfg),
        "bots": _bot_roster(home),
    }


def handle(body: dict[str, Any] | None) -> tuple[dict[str, Any], int]:
    req = body if isinstance(body, dict) else {}
    op = str(req.get("op") or "state").strip().lower()
    home = _hermes_home()
    cfg_path = home / "config.yaml"

    if op == "state":
        return get_state(), 200

    if op == "sync_plugins":
        synced = _sync_bundled_plugins(home)
        st = get_state()
        st["synced"] = synced
        return st, 200

    if op == "toggle_plugin":
        name = str(req.get("name") or "").strip()
        if name not in KNOWN_NAMES:
            return {"ok": False, "error": f"Unknown plugin: {name}"}, 400
        want = bool(req.get("enabled"))
        cfg = _read_yaml(cfg_path)
        plugins_cfg = cfg.get("plugins")
        if not isinstance(plugins_cfg, dict):
            plugins_cfg = {}
            cfg["plugins"] = plugins_cfg
        enabled_list = [str(x).strip() for x in (plugins_cfg.get("enabled") or []) if str(x).strip()]
        if want and name not in enabled_list:
            # Ensure plugin files are present in $HERMES_HOME/plugins/ before enabling
            meta = next(m for m in KNOWN_PLUGINS if m["name"] == name)
            src = BUNDLED_PLUGINS_DIR / meta["dir"]
            dst = home / "plugins" / meta["dir"]
            if src.is_dir() and not (dst / "plugin.yaml").is_file():
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copytree(src, dst)
            enabled_list.append(name)
        elif not want:
            enabled_list = [x for x in enabled_list if x != name]
        plugins_cfg["enabled"] = enabled_list
        _atomic_write_yaml(cfg_path, cfg)
        return get_state(), 200

    if op == "save_texting_style":
        cfg = _read_yaml(cfg_path)
        plugins_cfg = cfg.get("plugins")
        if not isinstance(plugins_cfg, dict):
            plugins_cfg = {}
            cfg["plugins"] = plugins_cfg
        plugins_cfg["texting-style"] = {
            "enabled": bool(req.get("enabled", True)),
            "bot_chat_only": bool(req.get("bot_chat_only", True)),
            "platforms": str(req.get("platforms") or "").strip()[:200],
            "extra_rules": str(req.get("extra_rules") or "").strip()[:2000],
        }
        _atomic_write_yaml(cfg_path, cfg)
        return get_state(), 200

    if op == "draft_create":
        store_mod = _load_plugin_module("email-drafts", "store")
        try:
            to_addrs = store_mod.normalize_addresses(req.get("to"), "to")
            cc_addrs = store_mod.normalize_addresses(req.get("cc"), "cc")
            if not to_addrs:
                return {"ok": False, "error": "At least one recipient (to) is required"}, 400
            subject = store_mod.clean_subject(req.get("subject"))
            body_text = store_mod.clean_body(req.get("body"))
            draft_id = store_mod.new_draft_id()
            draft_dir = home / "plugin-data" / "email-drafts" / "drafts"
            draft_dir.mkdir(parents=True, exist_ok=True)
            draft = {
                "id": draft_id,
                "to": to_addrs,
                "cc": cc_addrs,
                "bcc": [],
                "subject": subject,
                "body": body_text,
                "attachments": [],
                "status": "pending",
                "created_at": store_mod.now(),
                "error": "",
            }
            (draft_dir / f"{draft_id}.json").write_text(json.dumps(draft, indent=2), encoding="utf-8")
            st = get_state()
            st["draft_id"] = draft_id
            return st, 200
        except Exception as exc:
            return {"ok": False, "error": str(exc)}, 400

    if op == "draft_discard":
        draft_id = str(req.get("draft_id") or "").strip()
        if not _DRAFT_ID_RE.match(draft_id):
            return {"ok": False, "error": "Invalid draft_id"}, 400
        fp = home / "plugin-data" / "email-drafts" / "drafts" / f"{draft_id}.json"
        if not fp.is_file():
            return {"ok": False, "error": "Draft not found"}, 404
        d = json.loads(fp.read_text(encoding="utf-8"))
        if d.get("status") not in ("pending", "failed"):
            return {"ok": False, "error": f"Cannot discard draft in state {d.get('status')}"}, 409
        d["status"] = "discarded"
        fp.write_text(json.dumps(d, indent=2), encoding="utf-8")
        return get_state(), 200

    if op == "draft_send":
        draft_id = str(req.get("draft_id") or "").strip()
        if not _DRAFT_ID_RE.match(draft_id):
            return {"ok": False, "error": "Invalid draft_id"}, 400
        fp = home / "plugin-data" / "email-drafts" / "drafts" / f"{draft_id}.json"
        if not fp.is_file():
            return {"ok": False, "error": "Draft not found"}, 404
        cfg = _read_yaml(cfg_path)
        plugins_cfg = cfg.get("plugins") if isinstance(cfg.get("plugins"), dict) else {}
        ed_cfg = plugins_cfg.get("email-drafts") if isinstance(plugins_cfg.get("email-drafts"), dict) else {}
        sender = str(ed_cfg.get("sender") or "composio")
        from_addr = str(ed_cfg.get("from_address") or "").strip()
        if not from_addr:
            return {
                "ok": False,
                "error": (
                    f"Configure plugins.email-drafts.from_address in {cfg_path} "
                    f"(sender={sender}) before sending mail."
                ),
            }, 400
        try:
            engine_mod = _load_plugin_module("email-drafts", "engine")
            res = engine_mod.send_draft(draft_id, config=ed_cfg, home=home)
            st = get_state()
            st["send_result"] = res
            return st, 200
        except Exception as exc:
            return {"ok": False, "error": str(exc)}, 400

    if op == "draft_rules":
        mode = str(req.get("mode") or "approval").strip().lower()
        if mode not in ("approval", "allow", "disabled"):
            return {"ok": False, "error": "mode must be approval, allow, or disabled"}, 400
        raw_allowed = req.get("allowed") or []
        if isinstance(raw_allowed, str):
            raw_allowed = [x.strip() for x in re.split(r"[\n,;]+", raw_allowed) if x.strip()]
        allowed = [str(x).strip() for x in raw_allowed if str(x).strip()][:100]
        rules_path = home / "plugin-data" / "email-drafts" / "rules.json"
        rules_path.parent.mkdir(parents=True, exist_ok=True)
        rules_path.write_text(json.dumps({"mode": mode, "allowed": allowed}, indent=2), encoding="utf-8")
        return get_state(), 200

    if op == "lease_take":
        lease_mod = _load_plugin_module("remote-cua", "lease")
        viewer = str(req.get("viewer") or "assimilis-owner").strip()
        try:
            lease_mod.take(viewer, home=home)
            return get_state(), 200
        except Exception as exc:
            return {"ok": False, "error": str(exc)}, 409

    if op == "lease_release":
        lease_mod = _load_plugin_module("remote-cua", "lease")
        viewer = str(req.get("viewer") or "assimilis-owner").strip()
        force = bool(req.get("force", True))
        try:
            cur = lease_mod.read(home)
            if force and cur.holder == lease_mod.HUMAN:
                lease_mod.release(viewer, home=home, force=True, expect_epoch=cur.epoch)
            else:
                lease_mod.release(viewer, home=home)
            return get_state(), 200
        except Exception as exc:
            return {"ok": False, "error": str(exc)}, 409

    if op == "slack_test":
        token = _env_val("SLACK_BOT_TOKEN", home)
        if not token:
            return {
                "ok": False,
                "error": "SLACK_BOT_TOKEN is not set in ~/.hermes/.env yet.",
                "slack": _slack_state(home, _read_yaml(cfg_path)),
            }, 200
        try:
            req_http = urllib.request.Request(
                "https://slack.com/api/auth.test",
                method="POST",
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=utf-8"},
                data=b"{}",
            )
            with urllib.request.urlopen(req_http, timeout=6.0) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="ignore"))
            if data.get("ok"):
                return {
                    "ok": True,
                    "team": data.get("team") or "",
                    "user": data.get("user") or "",
                    "bot_id": data.get("bot_id") or "",
                    "slack": _slack_state(home, _read_yaml(cfg_path)),
                }, 200
            return {
                "ok": False,
                "error": f"Slack auth.test failed: {data.get('error') or 'unknown_error'}",
                "slack": _slack_state(home, _read_yaml(cfg_path)),
            }, 200
        except Exception as exc:
            return {"ok": False, "error": f"Slack connection check error: {exc}"}, 200

    return {"ok": False, "error": f"Unknown op: {op}"}, 400


# ── Real Grokbot Override GUI JSON-RPC Bridge (/api/world/botkit/rpc) ────────

_SAFE_NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$")


def _sessions_dir(home: Path) -> Path:
    d = home / "plugin-data" / "botkit-sessions"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _profile_home(home: Path, name: str) -> Path:
    n = str(name or "default").strip()
    if not n or n == "default" or not _SAFE_NAME_RE.match(n):
        return home
    return home / "profiles" / n


def _load_session(home: Path, sid: str) -> dict[str, Any]:
    fp = _sessions_dir(home) / f"{sid}.json"
    if fp.is_file():
        try:
            data = json.loads(fp.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {"session_id": sid, "title": "Bot Chat", "profile": "default", "messages": [], "updated_at": time.time()}


def _save_session(home: Path, sess: dict[str, Any]) -> None:
    sid = str(sess.get("session_id") or "").strip()
    if not sid:
        return
    sess["updated_at"] = time.time()
    fp = _sessions_dir(home) / f"{sid}.json"
    fp.write_text(json.dumps(sess, indent=2), encoding="utf-8")


def _canonical_session_for(home: Path, profile_name: str) -> dict[str, Any]:
    sid = f"botchat-{re.sub(r'[^a-zA-Z0-9_-]+', '-', profile_name or 'default')}"
    sess = _load_session(home, sid)
    sess.setdefault("profile", profile_name or "default")
    sess.setdefault("title", "Bot Chat")
    msgs = sess.get("messages") or []
    last_msg = msgs[-1] if msgs else None
    preview = str(last_msg.get("content") or "")[:120] if isinstance(last_msg, dict) else ""
    return {
        "id": sid,
        "session_id": sid,
        "title": sess.get("title") or "Bot Chat",
        "preview": preview,
        "started_at": sess.get("started_at") or sess.get("updated_at") or time.time(),
        "last_active": sess.get("updated_at") or time.time(),
        "message_count": len(msgs),
    }


def _list_rpc_profiles(home: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()

    def _entry(name: str, p_home: Path, is_default: bool = False) -> dict[str, Any]:
        cfg = _read_yaml(p_home / "config.yaml")
        model_cfg = cfg.get("model") if isinstance(cfg.get("model"), dict) else {}
        bot_cfg = cfg.get("bot") if isinstance(cfg.get("bot"), dict) else {}
        model_name = str(model_cfg.get("default") or model_cfg.get("name") or "")
        provider_name = str(model_cfg.get("provider") or "")
        display = str(bot_cfg.get("display_name") or ("Assimilis" if is_default else name.replace("-", " ").title()))
        canon = _canonical_session_for(home, name)
        return {
            "name": name,
            "display_name": display,
            "handle": f"@{name}",
            "active": is_default,
            "default": is_default,
            "model": model_name,
            "provider": provider_name,
            "bio": str(bot_cfg.get("bio") or ""),
            "color": str(bot_cfg.get("color") or ""),
            "emoji": str(bot_cfg.get("emoji") or ""),
            "canonical_session": canon,
            "last_session": canon,
        }

    rows.append(_entry("default", home, is_default=True))
    seen.add("default")
    profiles_dir = home / "profiles"
    if profiles_dir.is_dir():
        for child in sorted(profiles_dir.iterdir()):
            if child.is_dir() and child.name not in seen and _SAFE_NAME_RE.match(child.name):
                rows.append(_entry(child.name, child, is_default=False))
                seen.add(child.name)
    return rows


def _cron_file(home: Path) -> Path:
    d = home / "cron"
    d.mkdir(parents=True, exist_ok=True)
    return d / "jobs.json"


def _load_cron_jobs(home: Path) -> list[dict[str, Any]]:
    fp = _cron_file(home)
    if not fp.is_file():
        return []
    try:
        raw = json.loads(fp.read_text(encoding="utf-8"))
        if isinstance(raw, list):
            return raw
        if isinstance(raw, dict) and isinstance(raw.get("jobs"), list):
            return raw["jobs"]
    except Exception:
        pass
    return []


def _save_cron_jobs(home: Path, jobs: list[dict[str, Any]]) -> None:
    _cron_file(home).write_text(json.dumps({"jobs": jobs}, indent=2), encoding="utf-8")


def _run_bot_reply(profile_name: str, text: str, *, model: str = "") -> str:
    """Ask Assimilis's configured Hermes engine / unified provider for a bot reply (honoring explicit or Core model choice)."""
    chosen_model = str(model or "").strip()
    if not chosen_model or chosen_model in ("auto", "default"):
        chosen_model = "auto"
        try:
            from api import agent_models
            saved = agent_models.model_for("botkit")
            if saved and saved.get("model"):
                chosen_model = str(saved["model"]).strip()
        except Exception:
            pass
    try:
        from api import assimilis_provider
        res = assimilis_provider.complete_text(
            chosen_model,
            [{"role": "user", "content": text}],
            system_prompt=f"You are {profile_name or 'Assimilis'}, a concise texting-style Hermes bot.",
        )
        msg = str((res or {}).get("text") or "").strip()
        if msg:
            return msg
    except Exception as exc:
        logger.debug("Bot Kit unified reply fallback: %s", exc)
    try:
        from api import hermes_bridge
        if hasattr(hermes_bridge, "quick_ask"):
            ans = hermes_bridge.quick_ask(text, profile=profile_name)
            if ans:
                return str(ans)
    except Exception:
        pass
    return (
        f"Received: \"{text}\"\n\n"
        "Bot Kit is connected. Configure a model API key in Assimilis Settings (or right-click Bot Kit on the Core "
        "to choose any Assimilis, Antigravity, or OpenMausBot model) to get live LLM responses here."
    )


def handle_rpc(body: dict[str, Any]) -> tuple[dict[str, Any], int]:
    """Handle Hermes TUI-gateway JSON-RPC calls from the real Grokbot Override UI."""
    req = body if isinstance(body, dict) else {}
    method = str(req.get("method") or "").strip()
    params = req.get("params") if isinstance(req.get("params"), dict) else {}
    route = req.get("route") if isinstance(req.get("route"), dict) else {}
    home = _hermes_home()
    profile_name = str(params.get("profile") or route.get("profile") or route.get("targetProfile") or "default").strip() or "default"

    if method == "profiles.list":
        return {"result": {"profiles": _list_rpc_profiles(home), "bot_mode_protocol": True}}, 200

    if method == "profiles.describe":
        name = str(params.get("name") or profile_name)
        p_home = _profile_home(home, name)
        cfg = _read_yaml(p_home / "config.yaml")
        model_cfg = cfg.get("model") if isinstance(cfg.get("model"), dict) else {}
        bot_cfg = cfg.get("bot") if isinstance(cfg.get("bot"), dict) else {}
        return {
            "result": {
                "name": name,
                "display_name": str(bot_cfg.get("display_name") or ("Assimilis" if name == "default" else name)),
                "model": str(model_cfg.get("default") or model_cfg.get("name") or ""),
                "provider": str(model_cfg.get("provider") or ""),
                "bio": str(bot_cfg.get("bio") or ""),
                "color": str(bot_cfg.get("color") or ""),
                "emoji": str(bot_cfg.get("emoji") or ""),
                "skills": [],
                "tools": [],
            }
        }, 200

    if method in ("profiles.create", "profiles.configure"):
        name = str(params.get("name") or profile_name).strip()
        if not _SAFE_NAME_RE.match(name):
            return {"error": "Invalid bot profile name"}, 400
        p_home = _profile_home(home, name)
        p_home.mkdir(parents=True, exist_ok=True)
        cfg_fp = p_home / "config.yaml"
        cfg = _read_yaml(cfg_fp)
        bot_cfg = cfg.get("bot") if isinstance(cfg.get("bot"), dict) else {}
        for k in ("display_name", "bio", "color", "emoji"):
            if params.get(k) is not None:
                bot_cfg[k] = str(params[k])
        if bot_cfg:
            cfg["bot"] = bot_cfg
        if params.get("model") is not None or params.get("provider") is not None:
            model_cfg = cfg.get("model") if isinstance(cfg.get("model"), dict) else {}
            if params.get("model") is not None:
                model_cfg["default"] = str(params["model"])
            if params.get("provider") is not None:
                model_cfg["provider"] = str(params["provider"])
            cfg["model"] = model_cfg
        _write_yaml(cfg_fp, cfg)
        return {"result": {"ok": True, "name": name}}, 200

    if method in ("profiles.get_asset", "profiles.set_asset"):
        return {"result": {"ok": True, "data_url": None}}, 200

    if method == "session.list":
        canon = _canonical_session_for(home, profile_name)
        canon["root_title"] = canon.get("title") or "Bot Chat"
        return {"result": {"sessions": [canon]}}, 200

    if method == "session.create":
        sid = f"botchat-{re.sub(r'[^a-zA-Z0-9_-]+', '-', profile_name)}"
        sess = _load_session(home, sid)
        sess["profile"] = profile_name
        sess["title"] = str(params.get("title") or "Bot Chat")
        _save_session(home, sess)
        return {"result": {"session_id": sid, "id": sid, "title": sess["title"]}}, 200

    if method == "session.title":
        sid = str(params.get("session_id") or f"botchat-{profile_name}")
        sess = _load_session(home, sid)
        sess["title"] = str(params.get("title") or "Bot Chat")
        _save_session(home, sess)
        return {"result": {"ok": True, "session_id": sid, "title": sess["title"]}}, 200

    if method == "session.resume":
        sid = str(params.get("session_id") or f"botchat-{profile_name}")
        sess = _load_session(home, sid)
        msgs = sess.get("messages") or []
        return {
            "result": {
                "session_id": sid,
                "id": sid,
                "title": sess.get("title") or "Bot Chat",
                "profile": sess.get("profile") or profile_name,
                "messages": msgs,
                "history": msgs,
                "running": False,
                "has_more": False,
            }
        }, 200

    if method in ("session.active_list", "session.status"):
        sid = str(params.get("session_id") or params.get("current_session_id") or f"botchat-{profile_name}")
        return {"result": {"sessions": [], "session_id": sid, "running": False}}, 200

    if method == "prompt.submit":
        sid = str(params.get("session_id") or f"botchat-{profile_name}")
        text = str(params.get("text") or "").strip()
        if not text:
            return {"error": "text is required"}, 400
        sess = _load_session(home, sid)
        now = time.time()
        turn_id = f"turn-{int(now * 1000)}"
        sess.setdefault("messages", []).append({"role": "user", "content": text, "timestamp": now})
        reply = _run_bot_reply(sess.get("profile") or profile_name, text, model=str(params.get("model") or ""))
        sess["messages"].append({"role": "assistant", "content": reply, "timestamp": time.time()})
        _save_session(home, sess)
        events = [
            {"type": "message.start", "session_id": sid, "payload": {"turn_id": turn_id}},
            {"type": "message.delta", "session_id": sid, "payload": {"turn_id": turn_id, "text": reply}},
            {"type": "message.complete", "session_id": sid, "payload": {"turn_id": turn_id, "text": reply, "status": "ok"}},
        ]
        return {"result": {"ok": True, "session_id": sid, "turn_id": turn_id}, "events": events}, 200

    if method == "cron.list":
        return {"result": {"jobs": _load_cron_jobs(home)}}, 200

    if method == "cron.create":
        jobs = _load_cron_jobs(home)
        jid = f"job-{int(time.time() * 1000)}"
        job = {
            "job_id": jid,
            "id": jid,
            "name": str(params.get("name") or "Scheduled task"),
            "schedule": str(params.get("schedule") or "Every day at 9:00 AM"),
            "prompt": str(params.get("prompt") or ""),
            "profile": profile_name,
            "enabled": True,
        }
        jobs.append(job)
        _save_cron_jobs(home, jobs)
        return {"result": {"ok": True, "job": job}}, 200

    if method in ("cron.toggle", "cron.pause", "cron.resume"):
        jid = str(params.get("job_id") or params.get("id") or "")
        jobs = _load_cron_jobs(home)
        for job in jobs:
            if str(job.get("job_id") or job.get("id")) == jid:
                if method == "cron.pause":
                    job["enabled"] = False
                elif method == "cron.resume":
                    job["enabled"] = True
                else:
                    job["enabled"] = not bool(job.get("enabled", True))
                job["state"] = "active" if job["enabled"] else "paused"
        _save_cron_jobs(home, jobs)
        return {"result": {"ok": True, "jobs": jobs}}, 200

    if method == "cron.delete":
        jid = str(params.get("job_id") or params.get("id") or "")
        jobs = [j for j in _load_cron_jobs(home) if str(j.get("job_id") or j.get("id")) != jid]
        _save_cron_jobs(home, jobs)
        return {"result": {"ok": True}}, 200

    if method in ("models.list", "model.list"):
        models_out = []
        try:
            from api import assimilis_provider, model_catalog
            cat = model_catalog.catalog()
            for m in cat.get("models") or []:
                cid = assimilis_provider.canonical_model_id(m)
                models_out.append({
                    "id": cid,
                    "label": str(m.get("label") or cid),
                    "provider": str(m.get("provider") or "Assimilis"),
                    "type": str(m.get("type") or "text"),
                    "sources": list(m.get("sources") or []),
                })
        except Exception:
            pass
        return {"result": {"models": models_out, "providers": []}}, 200

    if method == "config.set":
        return {"result": {"ok": True}}, 200

    if method in ("skills.list", "skills.manage"):
        return {"result": {"skills": [], "results": []}}, 200

    if method == "mcp.catalog":
        return {"result": {"servers": []}}, 200

    if method == "groups.list":
        return {"result": {"groups": [], "rooms": []}}, 200

    if method == "groups.create":
        return {"result": {"ok": True, "room_id": str(params.get("room_id") or f"room-{int(time.time())}")}}, 200

    if method == "slash.exec":
        cmd = str(params.get("command") or "").strip()
        if cmd.startswith("/email-drafts"):
            drafts = _list_drafts(home)
            return {"result": {"ok": True, "output": json.dumps({"drafts": drafts}), "drafts": drafts}}, 200
        return {"result": {"ok": True, "output": ""}}, 200

    if method.startswith("display."):
        return {"result": {"ok": True, "status": _remote_cua_state(home, _read_yaml(home / "config.yaml"))}}, 200

    if method in ("approval.pending", "complete.slash", "image.generate"):
        return {"result": {"pending": [], "items": [], "available": False}}, 200

    return {"result": {"ok": True}}, 200

