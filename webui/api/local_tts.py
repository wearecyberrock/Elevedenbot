"""A local speech engine behind an OpenAI-shaped endpoint (plan section 4, item 2: Chatterbox or Qwen3-TTS).

When ASSIMILIS_LOCAL_TTS_URL is set, Assimilis speaks through that engine instead of the Edge voices: the voice
studio, the speech API other tools use (/v1/audio/speech with a speech key) and the Assimilis model provider
(/api/public/assimilis/v1/audio/speech). The engine runs wherever the owner put it (this machine, or a GPU box on the
LAN or Tailscale); Assimilis only sends it the OpenAI request:

    POST <url>/v1/audio/speech  {"model", "input", "voice", "response_format": "mp3", "speed"}

Settings (environment; none is ever shown to the page):
* ASSIMILIS_LOCAL_TTS_URL      the engine's address, with or without /v1 (http://127.0.0.1:8880, http://gpu:8880/v1)
* ASSIMILIS_LOCAL_TTS_MODEL    the model name to send (default "tts-1"; Chatterbox and Qwen3-TTS servers name theirs)
* ASSIMILIS_LOCAL_TTS_VOICE    the engine's voice to use when Assimilis asks for an Edge voice or an OpenAI voice
                               name the engine does not have (default "default")
* ASSIMILIS_LOCAL_TTS_VOICES   optional JSON, {"a name Assimilis uses": "the engine's own name"}
* ASSIMILIS_LOCAL_TTS_KEY      optional bearer key for the engine
* ASSIMILIS_LOCAL_TTS_TIMEOUT  seconds to wait for one piece (default 120)

What it cannot do, said plainly: the OpenAI request has a speed but no pitch, so a voice profile's pitch is not
sent. When the engine is down or answers something that is not sound, the error names the engine; Assimilis does not
quietly fall back to another voice, because the owner chose this one.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

_EDGE = re.compile(r"^[a-z]{2,3}-[A-Za-z0-9]{2,8}(-[A-Za-z0-9]+)?-[A-Za-z]+Neural$")
_SAFE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _.\-]{0,63}$")
OPENAI_NAMES = ("alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse")


class LocalTtsError(Exception):
    pass


def base_url() -> str:
    """The engine's address, or "" when none is set or it is not an http(s) address."""
    raw = (os.environ.get("ASSIMILIS_LOCAL_TTS_URL") or "").strip().rstrip("/")
    try:
        u = urlsplit(raw)
    except ValueError:
        return ""
    return raw if u.scheme in ("http", "https") and u.hostname else ""


def configured() -> bool:
    return bool(base_url())


def endpoint() -> str:
    base = base_url()
    if base.endswith("/audio/speech"):
        return base
    return base + ("/audio/speech" if base.endswith("/v1") else "/v1/audio/speech")


def where() -> str:
    """The engine's host and port, for messages: never the path, a key or a password in the address."""
    u = urlsplit(base_url())
    return (u.hostname or "") + (f":{u.port}" if u.port else "")


def model() -> str:
    return (os.environ.get("ASSIMILIS_LOCAL_TTS_MODEL") or "tts-1").strip()[:120]


def _map() -> dict:
    try:
        m = json.loads(os.environ.get("ASSIMILIS_LOCAL_TTS_VOICES") or "{}")
    except ValueError:
        return {}
    return {str(k).lower(): str(v) for k, v in m.items()} if isinstance(m, dict) else {}


def local_voice(voice) -> str:
    """The engine's own voice for a name Assimilis uses. A name in the owner's map goes to its match; an Edge voice
    or one of OpenAI's names (which the engine may not have) goes to the default voice; any other safe name is taken
    to be the engine's own and is sent as it is."""
    name = str(voice or "").strip()
    mapped = _map().get(name.lower())
    if mapped:
        return mapped
    default = (os.environ.get("ASSIMILIS_LOCAL_TTS_VOICE") or "default").strip()[:120]
    if not name or _EDGE.match(name) or name.lower() in OPENAI_NAMES or not _SAFE.match(name):
        return default
    return name


def takes_voice(name) -> bool:
    """May this voice name be asked of the local engine as its own? (A safe name: letters, digits, space, _ . -)"""
    return bool(_SAFE.match(str(name or "")))


def speed_of(rate) -> float:
    """OpenAI's speed (0.25 to 4.0) from the studio's rate ("+20%", "-10%")."""
    m = re.match(r"^([+-]?\d{1,3})%$", str(rate or "").strip())
    pct = int(m.group(1)) if m else 0
    return max(0.25, min(4.0, round(1.0 + pct / 100.0, 2)))


def _as_mp3(data: bytes) -> bytes:
    """The callers join pieces as MP3. An engine that answers WAV whatever was asked is turned into MP3 here."""
    if data[:4] != b"RIFF":
        return data
    if not shutil.which("ffmpeg"):
        raise LocalTtsError(f"The local speech engine at {where()} answered WAV, and ffmpeg is not on this machine to "
                            "turn it into MP3")
    with tempfile.TemporaryDirectory(prefix="assimilis-local-tts-") as tmp:
        src, out = Path(tmp) / "in.wav", Path(tmp) / "out.mp3"
        src.write_bytes(data)
        r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-c:a", "libmp3lame",
                            "-b:a", "128k", str(out)], stdin=subprocess.DEVNULL, capture_output=True, timeout=300)
        if r.returncode != 0 or not out.is_file() or out.stat().st_size == 0:
            raise LocalTtsError(f"ffmpeg could not turn the local speech engine's WAV into MP3 ({where()})")
        return out.read_bytes()


def speak(text: str, voice: str, rate: str = "+0%", pitch: str = "+0Hz") -> bytes:
    """MP3 bytes for the words, from the local engine. Same shape as the Edge engine's speak(), so either can be
    handed to the voice studio and the speech API. `pitch` is taken and not sent (the request has no place for it)."""
    if not configured():
        raise LocalTtsError("No local speech engine is set (ASSIMILIS_LOCAL_TTS_URL)")
    body = json.dumps({"model": model(), "input": str(text or ""), "voice": local_voice(voice),
                       "response_format": "mp3", "speed": speed_of(rate)}).encode("utf-8")
    headers = {"Content-Type": "application/json", "Accept": "audio/mpeg, audio/*"}
    key = (os.environ.get("ASSIMILIS_LOCAL_TTS_KEY") or "").strip()
    if key:
        headers["Authorization"] = "Bearer " + key
    try:
        wait = max(5.0, min(900.0, float(os.environ.get("ASSIMILIS_LOCAL_TTS_TIMEOUT") or 120)))
    except ValueError:
        wait = 120.0
    req = urllib.request.Request(endpoint(), data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=wait) as res:
            ctype = str(res.headers.get("Content-Type") or "").lower()
            data = res.read(64 * 1024 * 1024)
    except urllib.error.HTTPError as e:
        detail = ""
        try:
            detail = e.read(500).decode("utf-8", "replace").strip().replace("\n", " ")[:200]
        except OSError:
            pass
        raise LocalTtsError(f"The local speech engine at {where()} answered {e.code}" + (f": {detail}" if detail else ""))
    except (urllib.error.URLError, OSError, ValueError) as e:
        reason = getattr(e, "reason", e)
        raise LocalTtsError(f"The local speech engine at {where()} did not answer ({str(reason)[:120]})")
    if not data or ctype.startswith(("application/json", "text/")):
        raise LocalTtsError(f"The local speech engine at {where()} answered no sound")
    return _as_mp3(data)


def info() -> dict:
    """What the voice studio can say about the engine in use. No address path, key or password."""
    if not configured():
        return {"engine": "", "where": "", "model": "", "voice": ""}
    return {"engine": "local", "where": where(), "model": model(), "voice": local_voice("")}
