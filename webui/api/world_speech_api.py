"""Speech for other tools: an OpenAI-shaped /v1/audio/speech on the voice studio's voices (VoiceStudio · assimilated).

Written fresh as our own code (VoiceStudio is AGPL-3.0, NOTICE.md). A tool sends the owner's speech key as
`Authorization: Bearer aspk_…` (made and deleted on the voice studio card, kept only as a SHA-256 in
webui/api/world_voice.py). The key can do two things and nothing else:

* POST /v1/audio/speech {model, input, voice, response_format?, speed?}: the OpenAI request shape. `voice` is a
  saved voice profile's name, an Edge voice name ("en-GB-RyanNeural"), or one of OpenAI's names, which map to
  Edge voices below. `response_format` is mp3 (streamed piece by piece as each sentence is made) or wav (needs
  ffmpeg). `model` and `instructions` are accepted and not used.
* GET /v1/audio/voices: the profiles, the favourites and the OpenAI-name mapping.

nginx serves these at /assimilis-speech/v1/audio/{speech,voices}, rate limited, with no cookies; the app checks the
key and allows 20 requests a minute for each key. Every sound made here is AI speech from the server's own engine.
"""

from __future__ import annotations

import collections
import re
import subprocess
import tempfile
import threading
import time
from pathlib import Path

from api import world_voice as V

MAX_INPUT = 4096                     # OpenAI's own limit for one request
PER_MINUTE = 20
PIECE = 400                          # characters a streamed piece holds, at sentence ends
OPENAI_VOICES = {"alloy": "en-US-JennyNeural", "ash": "en-US-AndrewNeural", "ballad": "en-GB-ThomasNeural",
                 "coral": "en-US-EmmaNeural", "echo": "en-US-GuyNeural", "fable": "en-GB-RyanNeural",
                 "nova": "en-US-AriaNeural", "onyx": "en-US-ChristopherNeural", "sage": "en-GB-SoniaNeural",
                 "shimmer": "en-US-MichelleNeural", "verse": "en-US-BrianNeural"}
FORMATS = {"mp3": "audio/mpeg", "wav": "audio/wav"}

_calls: dict = collections.defaultdict(collections.deque)
_calls_lock = threading.Lock()


class SpeechApiError(Exception):
    def __init__(self, status: int, message: str, code: str = "invalid_request_error"):
        super().__init__(message)
        self.status, self.message, self.code = status, message, code

    def body(self) -> dict:
        return {"error": {"message": self.message, "type": self.code, "param": None, "code": None}}


def bearer(headers) -> str:
    raw = (headers.get("Authorization") if headers is not None else "") or ""
    m = re.match(r"^Bearer\s+(\S+)$", raw.strip())
    return m.group(1) if m else ""


def authorize(headers) -> dict:
    key = V.verify_key(bearer(headers))
    if not key:
        raise SpeechApiError(401, "Send a speech key from the voice studio as 'Authorization: Bearer aspk_…'.",
                             "authentication_error")
    now = time.time()
    with _calls_lock:
        q = _calls[key["id"]]
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= PER_MINUTE:
            raise SpeechApiError(429, f"{PER_MINUTE} requests a minute for each key. Wait a moment.", "rate_limit_error")
        q.append(now)
    return key


def _voice(name) -> tuple:
    """(edge voice, rate %, pitch Hz) for a profile name or id, an Edge voice, or an OpenAI voice name."""
    name = str(name or "").strip()
    if not name:
        raise SpeechApiError(400, "Say which voice: a voice profile's name, an Edge voice, or alloy, echo, fable…")
    with V._lock:
        profiles = V._load()["profiles"]
    prof = next((p for p in profiles if p.get("id") == name or str(p.get("name", "")).lower() == name.lower()), None)
    if prof:
        return prof["voice"], int(prof.get("rate") or 0), int(prof.get("pitch") or 0)
    if name.lower() in OPENAI_VOICES:
        return OPENAI_VOICES[name.lower()], 0, 0
    if V._VOICE.match(name):
        return name, 0, 0
    from api import local_tts
    if local_tts.configured() and local_tts.takes_voice(name):
        return name, 0, 0                # one of the local engine's own voices: sent to it as it is
    raise SpeechApiError(400, f"There's no voice called '{name[:60]}'. Use a profile's name, an Edge voice like "
                              "en-GB-RyanNeural, or one of: " + ", ".join(sorted(OPENAI_VOICES)) + ".")


def _speed(raw) -> int:
    if raw is None:
        return 0
    try:
        speed = float(raw)
    except (TypeError, ValueError):
        raise SpeechApiError(400, "speed is a number from 0.25 to 4.0")
    if not 0.25 <= speed <= 4.0:
        raise SpeechApiError(400, "speed is a number from 0.25 to 4.0")
    return max(-50, min(100, round((speed - 1.0) * 100)))      # the engine takes -50% to +100%


def speech(body, speak) -> tuple[str, object]:
    """(content type, an iterator of sound bytes). The MP3 comes out a sentence group at a time."""
    if not isinstance(body, dict):
        raise SpeechApiError(400, "Send a JSON body like {\"model\": \"tts-1\", \"input\": \"Hello\", \"voice\": \"alloy\"}")
    if not speak:
        raise SpeechApiError(503, "This server has no speech engine (the edge-tts package, or a local engine at "
                                  "ASSIMILIS_LOCAL_TTS_URL).", "server_error")
    text = " ".join(str(body.get("input") or "").split())
    if not text:
        raise SpeechApiError(400, "input is the words to say, and it's empty")
    if len(text) > MAX_INPUT:
        raise SpeechApiError(400, f"input is {len(text):,} characters; {MAX_INPUT:,} at most")
    fmt = str(body.get("response_format") or "mp3").lower()
    if fmt not in FORMATS:
        raise SpeechApiError(400, "response_format here is mp3 or wav")
    if fmt == "wav" and not V.has_ffmpeg():
        raise SpeechApiError(400, "wav needs ffmpeg on the server; ask for mp3")
    voice, rate, pitch = _voice(body.get("voice"))
    rate = max(-50, min(100, rate + _speed(body.get("speed"))))
    pieces = V._split(text, PIECE)

    def mp3():
        from api import local_tts
        for piece in pieces:
            try:
                audio = speak(piece, voice, V._rate(rate), V._pitch(pitch))
            except local_tts.LocalTtsError as e:      # the owner's local engine: say what it said
                raise SpeechApiError(502, str(e), "server_error")
            if audio:
                yield audio

    if fmt == "mp3":
        return FORMATS["mp3"], mp3()
    with tempfile.TemporaryDirectory(prefix="assimilis-speech-") as tmp:
        src, out = Path(tmp) / "speech.mp3", Path(tmp) / "speech.wav"
        src.write_bytes(b"".join(mp3()))
        r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-c:a", "pcm_s16le",
                            "-metadata", f"comment={V.AI_TAG}", str(out)], capture_output=True, timeout=600)
        if r.returncode != 0 or not out.is_file():
            raise SpeechApiError(500, "ffmpeg couldn't make the wav", "server_error")
        data = out.read_bytes()
    return FORMATS["wav"], iter([data])


def voices() -> dict:
    with V._lock:
        db = V._load()
    return {"profiles": [{"name": p.get("name"), "voice": p.get("voice"), "speed": p.get("rate"), "pitch": p.get("pitch")}
                         for p in db["profiles"]],
            "favourites": db["favourites"], "openai": OPENAI_VOICES}

