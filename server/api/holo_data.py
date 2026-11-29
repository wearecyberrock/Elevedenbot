"""Live Data Feed and Sound Lab helpers for the canvas (behind the Assimilis login).

* ``fetch``: read an http(s) JSON or text source for a Live Data Feed object. Browsers block most cross-site APIs
  (CORS), so the server reads them. Size and time are capped; only http and https.
* ``sfx``: a sound effect from a description, through ElevenLabs' sound-generation API when an ElevenLabs key is set
  (the same key the voice studio uses). Without a key the Sound Lab's built-in procedural effects still work.
"""
from __future__ import annotations

import base64
import json
import urllib.error
import urllib.request

from api.holo_browser import BrowserError, safe_url

MAX_BYTES = 1024 * 1024
TIMEOUT = 12
ELEVEN_SFX = "https://api.elevenlabs.io/v1/sound-generation"


class DataError(Exception):
    pass


def fetch(url: str) -> dict:
    try:
        target = safe_url(url)
    except BrowserError as e:
        raise DataError(str(e)) from e
    if target == "about:blank":
        raise DataError("Give a URL")
    req = urllib.request.Request(target, headers={"User-Agent": "Assimilis-HoloData/1.0",
                                                  "Accept": "application/json, text/plain;q=0.8, */*;q=0.5"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            raw = r.read(MAX_BYTES + 1)
            ctype = r.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        raise DataError(f"The source answered {e.code}") from e
    except (urllib.error.URLError, OSError, ValueError) as e:
        raise DataError(f"Could not reach the source: {getattr(e, 'reason', e)}") from e
    if len(raw) > MAX_BYTES:
        raise DataError("The source sent more than 1 MB")
    text = raw.decode("utf-8", "replace")
    try:
        return {"url": target, "json": True, "data": json.loads(text)}
    except ValueError:
        return {"url": target, "json": False, "data": text[:200000], "content_type": ctype}


def sfx(text: str, seconds: float | None = None) -> dict:
    from api import world_voice
    key = world_voice.eleven_key()
    prompt = " ".join(str(text or "").split())[:400]
    if not prompt:
        raise DataError("Describe the sound")
    if not key:
        raise DataError("Sound effects from a description need an ElevenLabs key (Voice Studio). "
                        "The built-in effects work without one.")
    body = {"text": prompt}
    if seconds:
        body["duration_seconds"] = max(0.5, min(float(seconds), 22.0))
    req = urllib.request.Request(ELEVEN_SFX, data=json.dumps(body).encode(), method="POST",
                                 headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            audio = r.read(8 * 1024 * 1024)
    except urllib.error.HTTPError as e:
        raise DataError(f"ElevenLabs answered {e.code}") from e
    except (urllib.error.URLError, OSError) as e:
        raise DataError(f"Could not reach ElevenLabs: {getattr(e, 'reason', e)}") from e
    return {"ok": True, "mime": "audio/mpeg", "audio_b64": base64.b64encode(audio).decode("ascii")}


def handle(body: dict) -> tuple[dict, int]:
    body = body if isinstance(body, dict) else {}
    op = str(body.get("op") or "")
    try:
        if op == "fetch":
            return fetch(str(body.get("url") or "")), 200
        if op == "sfx":
            return sfx(str(body.get("text") or ""), body.get("seconds")), 200
        if op == "status":
            from api import world_voice
            return {"sfx": bool(world_voice.eleven_key())}, 200
        return {"error": "Unknown op"}, 400
    except DataError as e:
        return {"error": str(e)}, 400
