"""Hologram media panels (ported from wearecyberrock/jarvis_ai, MIT): the AI puts a video, web page, image, chart,
text or code ON THE OWNER'S SCREEN as a panel in the Core.

Two doors:

* ``POST /api/public/hud/summon`` - for the Hermes ``hud_display`` plugin (``server/hermes-plugins/hud_display``).
  Loopback only, and it must carry the HUD token (``X-Assimilis-Hud-Token``), which lives in
  ``<STATE_DIR>/hud_token`` (made on first use, 0600). jarvis_ai broadcast over a WebSocket; this server has no
  WebSockets, so panels go into a short in-memory queue instead.
* ``GET /api/hud/poll?since=N`` - for the open Core screens (signed in). Answers the events after ``N``.
  ``POST /api/hud/summon`` does the same as the public door for a signed-in page (the Core itself, the Canvas).

Event: {"seq", "type": "summon_panel" | "dismiss_panels", "media", "src", "title", "position", "body", "at"}
media: video | iframe | image | chart | text | code | hologram. ``src`` is an http(s) URL (or a same-origin path) for
video / iframe / image; ``body`` carries the content for chart (JSON {labels, series|values, kind}), text and code,
and for hologram the JSON spec of a realistic 3D hologram (assimilis-holo-models.js) that opens on the canvas.
"""
from __future__ import annotations

import hmac
import os
import secrets
import threading
import time
from collections import deque
from pathlib import Path

MEDIA = ("video", "iframe", "image", "chart", "text", "code", "3d", "html", "audio", "cad", "hologram")
POSITIONS = ("center", "left", "right")
MAX_EVENTS = 200
MAX_BODY = 200_000
_LOCK = threading.Lock()
_EVENTS: deque = deque(maxlen=MAX_EVENTS)
_SEQ = [0]


def _state_dir() -> Path:
    override = os.environ.get("ASSIMILIS_HUD_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def token() -> str:
    """The HUD token the Hermes plugin sends. Made once, kept 0600 in the state directory."""
    path = _state_dir() / "hud_token"
    try:
        value = path.read_text(encoding="utf-8").strip()
        if value:
            return value
    except OSError:
        pass
    value = "hud-" + secrets.token_urlsafe(24)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(value)
    except OSError:
        pass
    return value


def token_ok(given: str) -> bool:
    return bool(given) and hmac.compare_digest(str(given), token())


def _clean_src(src: str) -> str:
    src = str(src or "").strip()
    if src.startswith(("http://", "https://")) or (src.startswith("/") and not src.startswith("//")):
        return src[:4000]
    return ""


def summon(body: dict) -> tuple[dict, int]:
    """Queue one panel (or a dismiss). Returns (answer, status)."""
    if not isinstance(body, dict):
        return {"error": "body must be an object"}, 400
    if body.get("action") == "dismiss":
        event = {"type": "dismiss_panels"}
    elif body.get("action") == "ui_control":
        import json
        cmd = body.get("command") if isinstance(body.get("command"), dict) else {
            k: v for k, v in body.items() if k != "action"
        }
        if not isinstance(cmd, dict) or not str(cmd.get("action") or "").strip():
            return {"error": "ui_control requires a command object with an action"}, 400
        raw_cmd = json.dumps(cmd, ensure_ascii=False)
        if len(raw_cmd) > 64_000:
            return {"error": "ui_control command too large"}, 400
        event = {"type": "ui_control", "command": cmd}
    elif body.get("action") == "core_react":
        reaction = str(body.get("reaction") or body.get("kind") or "sphere").strip()[:24] or "sphere"
        event = {"type": "core_react", "reaction": reaction}
        if body.get("text") is not None:
            event["text"] = str(body.get("text")).strip()[:16]
        if body.get("angle") is not None:
            try:
                event["angle"] = float(body["angle"])
            except (TypeError, ValueError):
                pass
        if body.get("target"):
            event["target"] = str(body.get("target")).strip()[:120]
        raw_data = body.get("data") if body.get("data") is not None else body.get("values")
        if isinstance(raw_data, list):
            nums = []
            for v in raw_data[:24]:
                try:
                    nums.append(float(v))
                except (TypeError, ValueError):
                    pass
            if nums:
                event["data"] = nums
        if isinstance(body.get("spec"), dict):
            import json
            raw_spec = json.dumps(body["spec"])
            if len(raw_spec) <= 60_000:
                event["spec"] = body["spec"]
        if isinstance(body.get("annotations"), list):
            import json
            anns = [a for a in body["annotations"][:32] if isinstance(a, dict)]
            if len(json.dumps(anns)) <= 24_000:
                event["annotations"] = anns
        if body.get("src"):
            src = str(body.get("src") or "").strip()
            if src.startswith(("http://", "https://", "data:image/")) or (src.startswith("/") and not src.startswith("//")):
                event["src"] = src[:250_000]
        if isinstance(body.get("imageOpts"), dict):
            event["imageOpts"] = {k: body["imageOpts"][k] for k in ("depth", "edgeWeight", "bgCutout", "colorMode", "ghostOpacity") if k in body["imageOpts"]}
        raw_ms = body.get("duration_ms") if body.get("duration_ms") is not None else body.get("ms")
        if raw_ms is not None:
            try:
                event["ms"] = max(0, min(120000, int(raw_ms)))
            except (TypeError, ValueError):
                pass
    else:
        media = str(body.get("media") or body.get("type") or "iframe")
        if media not in MEDIA:
            return {"error": "media must be one of " + ", ".join(MEDIA)}, 400
        src = _clean_src(body.get("src", ""))
        content = body.get("body", "")
        if not isinstance(content, str):
            import json
            content = json.dumps(content)
        content = content[:MAX_BODY]
        if media in ("video", "iframe", "image", "audio") and not src:
            return {"error": "src must be a full http(s) URL for " + media}, 400
        if media in ("chart", "text", "code", "html", "3d", "hologram") and not content:
            return {"error": "body is required for " + media}, 400
        if media == "hologram":
            import json
            try:
                spec = json.loads(content)
            except ValueError:
                spec = None
            if not isinstance(spec, dict):
                return {"error": "a hologram body is a JSON object (a model name or a spec)"}, 400
        position = body.get("position") if body.get("position") in POSITIONS else "center"
        event = {"type": "summon_panel", "media": media, "src": src,
                 "title": str(body.get("title") or "INCOMING FEED")[:48], "position": position, "body": content}
    with _LOCK:
        _SEQ[0] += 1
        event.update(seq=_SEQ[0], at=time.time())
        _EVENTS.append(event)
        seq = _SEQ[0]
    return {"ok": True, "seq": seq}, 200


def poll(since: int) -> dict:
    """Events after ``since``. A new screen (since < 0) gets only the current sequence number, not old panels."""
    with _LOCK:
        latest = _SEQ[0]
        if since < 0:
            return {"seq": latest, "events": []}
        return {"seq": latest, "events": [e for e in _EVENTS if e["seq"] > since]}
