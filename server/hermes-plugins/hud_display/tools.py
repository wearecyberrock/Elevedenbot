"""Handlers: POST to the Assimilis engine's /api/public/hud/summon (ported from wearecyberrock/jarvis_ai, MIT).

The engine keeps the panel for every open Core screen (server/api/hud_panels.py).
Settings (environment of the Hermes process):
  ASSIMILIS_HUD_URL    default http://127.0.0.1:8787/api/public/hud/summon
  ASSIMILIS_HUD_TOKEN  the token; if unset, read from ASSIMILIS_HUD_TOKEN_FILE
                       (default ~/.hermes/webui/hud_token, the engine's own state directory)
"""
import json
import os
import urllib.request
from pathlib import Path

SUMMON_URL = os.environ.get("ASSIMILIS_HUD_URL", "http://127.0.0.1:8787/api/public/hud/summon")


def _token() -> str:
    value = os.environ.get("ASSIMILIS_HUD_TOKEN", "")
    if value:
        return value
    path = os.environ.get("ASSIMILIS_HUD_TOKEN_FILE") or str(
        Path(os.environ.get("HERMES_WEBUI_STATE_DIR") or (Path.home() / ".hermes" / "webui")) / "hud_token")
    try:
        return Path(path).read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def _post(payload: dict) -> str:
    req = urllib.request.Request(
        SUMMON_URL, data=json.dumps(payload).encode(), method="POST",
        headers={"Content-Type": "application/json", "X-Assimilis-Hud-Token": _token()},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            res = json.loads(r.read().decode())
    except Exception as e:
        return json.dumps({"error": f"Assimilis screen unreachable: {e}"})
    if not res.get("ok"):
        return json.dumps({"error": res.get("error") or "not displayed"})
    return json.dumps({"ok": True, **{k: payload.get(k) for k in ("title", "media", "reaction", "text") if k in payload}})


def hud_display(args: dict, **kwargs) -> str:
    media = args.get("media", "iframe")
    payload = {
        "media": media,
        "title": (args.get("title") or "INCOMING FEED")[:48],
        "position": args.get("position", "center"),
    }
    if media in ("chart", "text", "code", "3d", "html"):
        body = args.get("body")
        if not body:
            return json.dumps({"error": "body is required for chart, text, code, 3d and html panels"})
        payload["body"] = body if isinstance(body, str) else json.dumps(body)
    else:
        src = (args.get("src") or "").strip()
        if not src.startswith(("http://", "https://")):
            return json.dumps({"error": "src must be a full http(s) URL"})
        payload["src"] = src
    return _post(payload)


def hud_dismiss(args: dict, **kwargs) -> str:
    return _post({"action": "dismiss"})


def core_react(args: dict, **kwargs) -> str:
    reaction = str(args.get("reaction") or "sphere").strip()[:24]
    payload: dict = {"action": "core_react", "reaction": reaction}
    if args.get("text") is not None:
        payload["text"] = str(args.get("text"))[:16]
    if args.get("angle") is not None:
        try:
            payload["angle"] = float(args["angle"])
        except (TypeError, ValueError):
            pass
    if args.get("target"):
        payload["target"] = str(args["target"])[:120]
    if isinstance(args.get("data"), list):
        nums = []
        for v in args["data"][:24]:
            try:
                nums.append(float(v))
            except (TypeError, ValueError):
                pass
        if nums:
            payload["data"] = nums
    if isinstance(args.get("spec"), dict):
        payload["spec"] = args["spec"]
    if isinstance(args.get("annotations"), list):
        payload["annotations"] = [a for a in args["annotations"][:32] if isinstance(a, dict)]
    if args.get("src"):
        payload["src"] = str(args["src"]).strip()[:250_000]
    if isinstance(args.get("imageOpts"), dict):
        payload["imageOpts"] = args["imageOpts"]
    if args.get("duration_ms") is not None:
        try:
            payload["duration_ms"] = max(0, min(120000, int(args["duration_ms"])))
        except (TypeError, ValueError):
            pass
    return _post(payload)


def holo_model(args: dict, **kwargs) -> str:
    """Show a realistic 3D hologram on the canvas: a built-in model or a spec built from real references."""
    spec = args.get("spec")
    if isinstance(spec, str) and spec.strip().startswith("{"):
        try:
            spec = json.loads(spec)
        except ValueError:
            return json.dumps({"error": "spec is not valid JSON"})
    if not isinstance(spec, dict):
        spec = {}
    model = str(args.get("model") or spec.get("model") or "").strip()
    if model:
        spec["model"] = model
    if not spec.get("model") and not spec.get("parts"):
        return json.dumps({"error": "give a built-in model (human, armor, batsignal, sportscar) or a spec with parts"})
    title = str(args.get("title") or spec.get("title") or spec.get("model") or "HOLOGRAM")[:48]
    spec.setdefault("title", title)
    if args.get("replace"):
        spec["replace"] = True
    body = json.dumps(spec)
    if len(body) > 200_000:
        return json.dumps({"error": "spec is too large (keep it under 200 kB)"})
    return _post({"media": "hologram", "title": title, "body": body})


def ui_control(args: dict, **kwargs) -> str:
    """Send a live UI self-control command (open, close, move, resize, arrange, pan/zoom, switch view) to Assimilis."""
    if not isinstance(args, dict) or not str(args.get("action") or "").strip():
        return json.dumps({"error": "ui_control requires an action"})
    cmd = {k: v for k, v in args.items() if v is not None}
    return _post({"action": "ui_control", "command": cmd})
