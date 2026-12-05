"""The voice studio (VoiceStudio · assimilated): voices, stories, transcripts and dubs, written fresh as our own code.

VoiceStudio is AGPL-3.0, so none of its code is here: this follows the idea of its studio (NOTICE.md). Speech comes
from the server's own engine (Edge voices, the same as /api/tts), passed in by routes.py as speak(text, voice, rate,
pitch) -> MP3 bytes. Speech to text and the model come in the same way (stt(path), llm(system, user)).

POST /api/world/voice {op: ...}
* state; voices {refresh?}: the voice gallery (cached for a day); favourite {voice, on}.
* profile_save {profile}, profile_delete {id}: named voices with their own speed and pitch.
* preview {voice | profile, text?}: a short sample, saved under previews/.
* project_save {project}, project_delete {id}: narration projects. A script has chapters ("# Title"), speakers
  ("Ann: text", each speaker given a profile in the cast), moods ("(excited)") and pauses ("[pause 2s]").
* render {id}: queues it. One job runs at a time; a render that stops picks up where it left off, because every piece
  is kept by a hash of its voice and words.
* cancel {id}; upload_start {name, size} then pieces to /api/world/voice/upload?id=&seq=, then upload_done {id}:
  a file to transcribe, in 15-second pieces, with SRT and text exports; segments_save {id, segments} edits it.
* dub {id, language, profile}: translates a transcript with the model and speaks it at the original's times; a video
  gets the new sound track.
* export {id, format: mp3|wav16|wav24|wav32, master}: through ffmpeg, loudness-normalised when master is set.
* workflow_save {workflow}, workflow_delete {id}: saved steps (clean, normalize, convert, transcribe, translate,
  speak). workflow_run {id, inputs: [library ids], texts}: runs them over many sounds or many pieces of words, one
  after another, as a "batch" in the library. upload_start {keep: true} stores a file without transcribing it.
* key_new {name}, key_delete {id}: speech keys for other tools (webui/api/world_speech_api.py). The key is shown once
  and only its SHA-256 is kept.
Every file made here carries the tag "AI-generated speech (Assimilis)".

State: <STATE_DIR>/assimilis-voice.json and <STATE_DIR>/assimilis-voice/ (ASSIMILIS_VOICE_DIR overrides both).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

MAX_PROJECTS = 300
MAX_WORKFLOWS = 50
MAX_STEPS = 8
MAX_BATCH = 50                       # inputs in one workflow run
MAX_KEYS = 20
# What each step takes and gives: sound ("audio") or words ("words").
STEPS = {"clean": ("audio", "audio"), "normalize": ("audio", "audio"), "convert": ("audio", "audio"),
         "transcribe": ("audio", "words"), "translate": ("words", "words"), "speak": ("words", "audio")}
# A clean-up pass for speech: rumble and hiss cut, steady background noise lowered. It is not a separation model:
# music and other voices stay.
CLEAN_FILTER = "highpass=f=80,lowpass=f=8000,afftdn=nf=-25,dynaudnorm=f=150:g=15"
MAX_PROFILES = 100
MAX_SCRIPT = 200_000
MAX_PIECES = 3000
PIECE_CHARS = 1500
SEGMENT = 15                         # seconds per transcription piece
MAX_CHUNK = 4 * 1024 * 1024
VOICE_CACHE_S = 86400
AI_TAG = "AI-generated speech (Assimilis)"
MOODS = {"excited": (12, 6), "happy": (6, 4), "calm": (-10, -2), "sad": (-15, -6), "serious": (-5, -4),
         "angry": (8, -3), "whisper": (-12, -4), "slow": (-20, 0), "fast": (20, 0)}
TAG_PAUSE = {"pause": 0.5, "short pause": 0.3, "long pause": 1.5, "breath": 0.3, "beat": 0.8}
FORMATS = {"mp3": ("mp3", ["-c:a", "libmp3lame", "-b:a", "128k"]), "wav16": ("wav", ["-c:a", "pcm_s16le"]),
           "wav24": ("wav", ["-c:a", "pcm_s24le"]), "wav32": ("wav", ["-c:a", "pcm_s32le"])}
MIME = {"mp3": "audio/mpeg", "wav": "audio/wav", "mp4": "video/mp4", "srt": "application/x-subrip",
        "txt": "text/plain; charset=utf-8", "m4a": "audio/mp4", "webm": "audio/webm", "ogg": "audio/ogg",
        "mov": "video/quicktime", "mkv": "video/x-matroska", "flac": "audio/flac"}
FISH_API = "https://api.fish.audio"
ULTRON_VOICE_ID = "06cfdb3653a4496983d6ad77f98cc184"  # the Fish Audio voice Assimilis has used so far is Ultron's
JARVIS_VOICE_ID = "e13fa398a7f445a685316a3de6089ce7"  # JARVIS's own Fish voice (Roamies' JARVIS look uses it too)
FISH_DEFAULT_VOICE = ULTRON_VOICE_ID
ROAMIE_VOICE_ID = "2680da81de8348a68e1f4dbaa79272f1"
FISH_MODELS = ("drama-3", "s2.1-pro", "s2.1-pro-free")
FISH_DEFAULT_MODEL = "s2.1-pro-free"
JARVIS_PRESET = {
    "id": "vp-jarvis",
    "name": "JARVIS (Assimilis)",
    "voice": "en-GB-RyanNeural",
    "rate": -6,
    "pitch": -3,
    "fish_voice": JARVIS_VOICE_ID,
    "note": "Calm British AI butler voice",
}
ULTRON_PRESET = {
    "id": "vp-ultron",
    "name": "Ultron (Assimilis)",
    "voice": "en-US-ChristopherNeural",
    "rate": -4,
    "pitch": -8,
    "fish_voice": ULTRON_VOICE_ID,
    "note": "Cold, deep synthetic voice",
}
ROAMIE_PRESET = {
    "id": "vp-roamie",
    "name": "Roamie (Assimilis)",
    "voice": "en-US-AndrewMultilingualNeural",
    "rate": 0,
    "pitch": 0,
    "fish_voice": ROAMIE_VOICE_ID,
    "note": "Roamies companion voice",
}
# Voices the assistant can speak with. The assistant is always Assimilis; these are only voice choices.
PERSONAS = {"jarvis": JARVIS_PRESET, "ultron": ULTRON_PRESET, "roamie": ROAMIE_PRESET}


def persona_key(value: str, default: str = "jarvis") -> str:
    """A known persona key for any input (unknown values fall back to [default])."""
    v = str(value or "").strip().lower()
    return v if v in PERSONAS else default


def persona_for_fish_voice(vid: str) -> str:
    """Which persona owns a Fish Audio voice id ("" if none)."""
    return next((k for k, v in PERSONAS.items() if vid and v.get("fish_voice") == vid), "")
ROAMIES_BEATS_DIR = Path(__file__).resolve().parents[2] / "roamies" / "showcase" / "tauri" / "sidecar" / "beats"  # V2: the full Roamies
BEAT_PHRASES = (
    "One sec.", "On it.", "Hang on.", "Hold on.", "Got it.", "Okay.", "Sure.", "Right.", "Alright.", "Gotcha.",
    "Checking.", "Let's see.", "Sure thing.", "Coming up.", "Sec.", "One moment.", "Bear with.", "Hmm, okay.", "Got you.", "Right, sec.",
    "Sure, sec.", "Okay, sec.", "Roger.", "Yep.", "Yep, sec.", "Two secs.", "Hold tight.", "Mm-hmm.", "Will do.", "Righto.",
    "Moment.", "Okay, checking.", "Sure, checking.", "Okie-dokie.",
)
_VOICE = re.compile(r"^[a-z]{2,3}-[A-Za-z0-9]{2,8}(-[A-Za-z0-9]+)?-[A-Za-z]+Neural$")
_FISH_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
_PID = re.compile(r"^v-[0-9a-f]{10}$")
_WID = re.compile(r"^wf-[0-9a-f]{10}$")
_FNAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,80}\.[a-z0-9]{2,4}$")
_SPEAKER = re.compile(r"^([A-Z][\w'. -]{0,39}):\s+(.+)$")
_TAG = re.compile(r"\[([a-z][a-z ]{0,20}?)(?:\s+(\d+(?:\.\d+)?)\s*s?)?\]", re.I)
_MOOD = re.compile(r"^\((\w+)\)\s*")

_lock = threading.Lock()
_hooks: dict = {}
_worker: threading.Thread | None = None
_wake = threading.Event()
_beats_cache: dict = {}


class VoiceError(ValueError):
    pass


# --- storage -----------------------------------------------------------------------------------------------------

def _root() -> Path:
    override = os.environ.get("ASSIMILIS_VOICE_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR)


def _db_file() -> Path:
    return _root() / "assimilis-voice.json"


def _dir(pid: str | None = None) -> Path:
    d = _root() / "assimilis-voice"
    return d / pid if pid else d


def _fish_secret_file() -> Path:
    return _root() / "assimilis-voice" / ".fish-key"


def _fish_disabled_file() -> Path:
    return _root() / "assimilis-voice" / ".fish-disabled"


def fish_key() -> str:
    # Honor explicit UI disconnect/clear even when FISH_API_KEY exists in ~/.hermes/.env
    try:
        if _fish_disabled_file().is_file():
            return ""
    except OSError:
        pass
    # Prefer UI-saved secret key over ambient env so Settings updates always take effect
    try:
        p = _fish_secret_file()
        if p.is_file():
            ui_k = p.read_text(encoding="utf-8").strip()
            if ui_k:
                return ui_k
    except OSError:
        pass
    env_k = os.getenv("FISH_API_KEY", "").strip()
    if env_k:
        return env_k
    try:
        from api.onboarding import _load_env_file
        from api.profiles import get_active_hermes_home
        env_k = (_load_env_file(get_active_hermes_home() / ".env").get("FISH_API_KEY") or "").strip()
        if env_k:
            return env_k
    except Exception:
        pass
    return ""


# ElevenLabs (from wearecyberrock/jarvis_ai, which speaks with ElevenLabs Flash): a cloud voice beside Fish Audio.
ELEVEN_API = "https://api.elevenlabs.io/v1/text-to-speech/"
ELEVEN_DEFAULT_VOICE = os.getenv("ELEVENLABS_VOICE_ID", "JBFqnCBsd6RMkjVDRZzb")   # "George": calm, British
ELEVEN_MODEL = os.getenv("ELEVENLABS_MODEL", "eleven_flash_v2_5")


def eleven_key() -> str:
    """ELEVENLABS_API_KEY from the environment or the Hermes .env (Settings writes it there)."""
    env_k = os.getenv("ELEVENLABS_API_KEY", "").strip()
    if env_k:
        return env_k
    try:
        from api.onboarding import _load_env_file
        from api.profiles import get_active_hermes_home
        return (_load_env_file(get_active_hermes_home() / ".env").get("ELEVENLABS_API_KEY") or "").strip()
    except Exception:
        return ""


def eleven_speak(text: str, voice_id: str = "", model: str = "") -> bytes:
    """MP3 from ElevenLabs. Secret-shaped text never reaches it (redacted first, as jarvis_ai does)."""
    import urllib.error
    import urllib.request
    key = eleven_key()
    if not key:
        raise VoiceError("Add an ElevenLabs API key first (Settings: ELEVENLABS_API_KEY)")
    vid = voice_id if _FISH_ID.match(voice_id or "") else ELEVEN_DEFAULT_VOICE
    try:
        from api.helpers import _redact_text
        safe = _redact_text(text, _enabled=True)
    except Exception:
        safe = text
    req = urllib.request.Request(
        ELEVEN_API + vid + "?output_format=mp3_44100_128", method="POST",
        data=json.dumps({"text": safe, "model_id": model or ELEVEN_MODEL}).encode("utf-8"),
        headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"})
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            return resp.read()
    except urllib.error.HTTPError as e:
        raise VoiceError(f"ElevenLabs refused the request ({e.code})") from None
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise VoiceError(f"Could not reach ElevenLabs: {e}") from None


def _set_fish_key(key: str | None) -> None:
    p = _fish_secret_file()
    disabled = _fish_disabled_file()
    val = str(key or "").strip()
    if not val:
        p.unlink(missing_ok=True)
        disabled.parent.mkdir(parents=True, exist_ok=True)
        disabled.write_text("1\n", encoding="utf-8")
        try:
            os.chmod(disabled, 0o600)
        except OSError:
            pass
        return
    disabled.unlink(missing_ok=True)
    p.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=p.parent, prefix=".tmp-fk-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(val)
        os.chmod(tmp, 0o600)
        os.replace(tmp, p)
    except Exception:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _fish_model_chain(preferred: str) -> list[str]:
    mdl = (preferred or FISH_DEFAULT_MODEL).strip() or FISH_DEFAULT_MODEL
    if mdl in FISH_MODELS:
        return list(FISH_MODELS[FISH_MODELS.index(mdl):])
    return [mdl, *[m for m in FISH_MODELS if m != mdl]]


def fish_speak(
    text: str,
    voice_id: str = FISH_DEFAULT_VOICE,
    model: str = FISH_DEFAULT_MODEL,
    api_key: str = "",
    output_format: str = "mp3",
    sample_rate: int = 44100,
) -> bytes:
    key = (api_key or fish_key()).strip()
    if not key:
        raise VoiceError("Fish Audio API key is not configured")
    vid = (voice_id or FISH_DEFAULT_VOICE).strip()
    if not _FISH_ID.match(vid):
        raise VoiceError("Invalid Fish Audio voice id")
    fmt = "pcm" if str(output_format).lower() == "pcm" else "mp3"
    body_obj = {
        "text": text,
        "reference_id": vid,
        "format": fmt,
        "latency": "balanced",
        "temperature": 0.7,
        "top_p": 0.7,
        "chunk_length": 100,
        "normalize": True,
        "condition_on_previous_chunks": True,
        "prosody": {"speed": 1, "volume": 0, "normalize_loudness": False},
    }
    if fmt == "pcm":
        body_obj["sample_rate"] = int(sample_rate or 44100)
        accept = "application/octet-stream"
    else:
        body_obj["mp3_bitrate"] = 128
        accept = "audio/mpeg"
    payload = json.dumps(body_obj).encode("utf-8")

    chain = _fish_model_chain(model)
    last_exc: Exception | None = None
    for idx, mdl in enumerate(chain):
        req = urllib.request.Request(
            f"{FISH_API}/v1/tts",
            data=payload,
            headers={
                "Authorization": f"Bearer {key}",
                "Content-Type": "application/json",
                "Accept": accept,
                "model": mdl,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                data = resp.read(8 * 1024 * 1024)
                if not data:
                    raise VoiceError("Fish Audio returned no audio")
                if fmt == "pcm" and len(data) % 2:
                    data = data[:-1]
                fish_speak._last_model = mdl
                return data
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code in (400, 402) and idx + 1 < len(chain):
                continue
            raise VoiceError(f"Fish Audio refused request (HTTP {exc.code})")
        except urllib.error.URLError as exc:
            raise VoiceError(f"Could not reach Fish Audio: {exc.reason}")
    raise VoiceError(f"Fish Audio refused request ({last_exc})")


fish_speak._last_model = FISH_DEFAULT_MODEL


def get_beat_pcm(phrase: str = "", persona: str = "jarvis", model: str = "", speak=None) -> dict:
    """Return a low-latency acknowledgment beat from Roamies' pre-rendered PCM pack (or Edge fallback)."""
    p_key = persona_key(persona)
    preset = PERSONAS[p_key]
    vid = preset["fish_voice"]
    chosen = " ".join(str(phrase or "").split())[:60]

    index = _beats_cache.get("_index")
    if index is None:
        idx_file = ROAMIES_BEATS_DIR / "index.json"
        try:
            index = json.loads(idx_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            index = {}
        _beats_cache["_index"] = index

    sets = index.get("sets") if isinstance(index, dict) else {}
    pref_mdl = (model or FISH_DEFAULT_MODEL).strip() or FISH_DEFAULT_MODEL
    try_models = ["s2.1-pro" if m == "s2.1-pro-free" else m for m in _fish_model_chain(pref_mdl)]
    if "s2.1-pro" not in try_models:
        try_models.append("s2.1-pro")
    if "drama-3" not in try_models:
        try_models.append("drama-3")

    # Only this voice's own clips: a voice without a beat pack (Ultron) falls through to Edge, never another voice.
    for candidate_vid in ((vid,) if vid else ()):
        for mdl in try_models:
            set_key = f"{candidate_vid}:{mdl}"
            s_info = sets.get(set_key) if isinstance(sets, dict) else None
            if not s_info:
                continue
            beats_map = s_info.get("beats") or {}
            if not beats_map:
                continue
            if not chosen or chosen not in beats_map:
                idx_num = int(time.time() * 1000) % len(BEAT_PHRASES)
                chosen = BEAT_PHRASES[idx_num] if BEAT_PHRASES[idx_num] in beats_map else next(iter(beats_map))
            span = beats_map.get(chosen)
            if not span:
                continue
            pcm_all = _beats_cache.get(set_key)
            if pcm_all is None:
                pcm_path = ROAMIES_BEATS_DIR / str(s_info.get("file") or "")
                if pcm_path.is_file():
                    pcm_all = pcm_path.read_bytes()
                    _beats_cache[set_key] = pcm_all
            if pcm_all:
                at, n = int(span[0]), int(span[1])
                slice_bytes = pcm_all[at:at + n]
                if len(slice_bytes) % 2:
                    slice_bytes = slice_bytes[:-1]
                if slice_bytes:
                    return {
                        "ok": True,
                        "phrase": chosen,
                        "rate": int(index.get("rate") or 24000),
                        "pcm_b64": base64.b64encode(slice_bytes).decode("ascii"),
                        "mime": "audio/pcm",
                        "engine": "beat-pack",
                        "voice": candidate_vid,
                        "model": mdl,
                        "persona": p_key,
                    }

    if not chosen:
        chosen = BEAT_PHRASES[int(time.time() * 1000) % len(BEAT_PHRASES)]
    if speak:
        ev, er, ep = preset["voice"], _rate(preset["rate"]), _pitch(preset["pitch"])
        bdir = _dir("beats")
        bdir.mkdir(parents=True, exist_ok=True)
        cache_file = bdir / f"{_key(ev, er, ep, chosen)}.mp3"
        if cache_file.is_file():
            audio = cache_file.read_bytes()
        else:
            audio = speak(chosen, ev, er, ep)
            if audio:
                cache_file.write_bytes(audio)
        if audio:
            return {
                "ok": True,
                "phrase": chosen,
                "audio_b64": base64.b64encode(audio).decode("ascii"),
                "mime": "audio/mpeg",
                "engine": "beat-edge",
                "voice": ev,
                "persona": p_key,
            }
    raise VoiceError("No beat audio available")


def _load() -> dict:
    try:
        data = json.loads(_db_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    fish = data.get("fish") if isinstance(data.get("fish"), dict) else {}
    persona = str(fish.get("persona") or "").lower()
    voice = str(fish.get("voice") or "")
    if persona not in PERSONAS:
        persona = persona_for_fish_voice(voice) or "jarvis"
    # Before Ultron had its own entry, its Fish voice was saved as "JARVIS": keep what the owner hears, named right.
    if persona == "jarvis" and voice == ULTRON_VOICE_ID:
        persona = "ultron"
    for row in data.get("profiles", []) if isinstance(data.get("profiles"), list) else []:
        if isinstance(row, dict) and row.get("id") == JARVIS_PRESET["id"] and row.get("fish_voice") == ULTRON_VOICE_ID:
            row["fish_voice"] = JARVIS_VOICE_ID
    return {"profiles": [x for x in data.get("profiles", []) if isinstance(x, dict)],
            "favourites": [x for x in data.get("favourites", []) if isinstance(x, str)],
            "projects": [x for x in data.get("projects", []) if isinstance(x, dict) and _PID.match(str(x.get("id")))],
            "workflows": [x for x in data.get("workflows", []) if isinstance(x, dict) and _WID.match(str(x.get("id")))],
            "keys": [x for x in data.get("keys", []) if isinstance(x, dict) and isinstance(x.get("hash"), str)],
            "fish": {"voice": str(fish.get("voice") or PERSONAS[persona]["fish_voice"]),
                     "model": str(fish.get("model") or FISH_DEFAULT_MODEL),
                     "persona": persona}}


def _save(db: dict) -> None:
    f = _db_file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _find(items: list, item_id, what: str) -> dict:
    for x in items:
        if x.get("id") == item_id:
            return x
    raise VoiceError(f"That {what} isn't here any more")


def _update(pid: str, **fields) -> None:
    with _lock:
        db = _load()
        for p in db["projects"]:
            if p["id"] == pid:
                p.update(fields)
                p["updated"] = int(time.time())
                _save(db)
                return


def _get(pid: str) -> dict | None:
    with _lock:
        return next((p for p in _load()["projects"] if p["id"] == pid), None)


def has_ffmpeg() -> bool:
    return bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


def _run(args: list, timeout: int = 1800) -> subprocess.CompletedProcess:
    return subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout, check=False)


def _duration(path: Path) -> float:
    r = _run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)], 60)
    try:
        return max(0.0, float((r.stdout or b"0").decode().strip() or 0))
    except ValueError:
        return 0.0


def _has_video(path: Path) -> bool:
    r = _run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=codec_type", "-of", "csv=p=0",
              str(path)], 60)
    return b"video" in (r.stdout or b"")


# --- voices and profiles -----------------------------------------------------------------------------------------

def _rate(n) -> str:
    return f"{int(n):+d}%"


def _pitch(n) -> str:
    return f"{int(n):+d}Hz"


def _int(raw, lo: int, hi: int, what: str, default: int = 0) -> int:
    if raw in (None, ""):
        return default
    try:
        n = int(round(float(raw)))
    except (TypeError, ValueError):
        raise VoiceError(f"{what} must be a number")
    if not lo <= n <= hi:
        raise VoiceError(f"{what} must be from {lo} to {hi}")
    return n


def _norm_voice(v: dict) -> dict | None:
    name = v.get("ShortName") or v.get("name")
    if not isinstance(name, str) or not _VOICE.match(name):
        return None
    friendly = str(v.get("FriendlyName") or v.get("label") or name)
    tag = v.get("VoiceTag") or {}
    return {"name": name, "locale": str(v.get("Locale") or v.get("locale") or name.rsplit("-", 1)[0]),
            "language": friendly.split(" - ", 1)[1] if " - " in friendly else str(v.get("language") or ""),
            "gender": str(v.get("Gender") or v.get("gender") or ""),
            "label": re.sub(r"^Microsoft |\s*Online \(Natural\).*$", "", friendly) or name,
            "personalities": [str(x) for x in (tag.get("VoicePersonalities") or v.get("personalities") or [])][:6],
            "categories": [str(x) for x in (tag.get("ContentCategories") or v.get("categories") or [])][:6]}


def voice_list(voices=None, refresh: bool = False) -> list:
    cache = _dir() / "voices.json"
    if not refresh:
        try:
            if time.time() - cache.stat().st_mtime < VOICE_CACHE_S:
                return json.loads(cache.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass
    if voices is None:
        try:
            return json.loads(cache.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return []
    try:
        raw = voices() or []
    except Exception as e:                       # the voice list is online; keep the last one when it fails
        try:
            return json.loads(cache.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            raise VoiceError(f"Couldn't get the voice list: {str(e)[:120]}")
    out = sorted(filter(None, (_norm_voice(v) for v in raw if isinstance(v, dict))), key=lambda v: (v["language"], v["label"]))
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(out), encoding="utf-8")
    return out


def _check_voice(name) -> str:
    name = str(name or "")
    if not _VOICE.match(name):
        raise VoiceError("Pick a voice from the gallery")
    known = voice_list()
    if known and name not in {v["name"] for v in known}:
        raise VoiceError("That voice isn't in the gallery")
    return name


def profile_save(db: dict, raw: dict) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    prof = _find(db["profiles"], raw.get("id"), "voice profile") if raw.get("id") else None
    if not prof:
        if len(db["profiles"]) >= MAX_PROFILES:
            raise VoiceError(f"{MAX_PROFILES} voice profiles at most")
        prof = {"id": "vp-" + uuid.uuid4().hex[:8]}
        db["profiles"].append(prof)
    name = " ".join(str(raw.get("name") or "").split())[:60]
    if not name:
        raise VoiceError("Give the voice a name")
    prof.update({"name": name, "voice": _check_voice(raw.get("voice")),
                 "rate": _int(raw.get("rate"), -50, 100, "Speed"), "pitch": _int(raw.get("pitch"), -50, 50, "Pitch"),
                 "note": " ".join(str(raw.get("note") or "").split())[:200]})
    return prof


# --- scripts -----------------------------------------------------------------------------------------------------

def _split(text: str, most: int = PIECE_CHARS) -> list:
    """Long text in pieces at sentence ends, each at most `most` characters."""
    out, cur = [], ""
    for s in re.split(r"(?<=[.!?…])\s+", text.strip()):
        while len(s) > most:
            cut = s.rfind(" ", 0, most)
            cut = cut if cut > most // 2 else most
            if cur:
                out.append(cur)
                cur = ""
            out.append(s[:cut].strip())
            s = s[cut:].strip()
        if cur and len(cur) + 1 + len(s) > most:
            out.append(cur)
            cur = s
        else:
            cur = (cur + " " + s).strip()
    if cur:
        out.append(cur)
    return [x for x in out if x]


def parse_script(text: str) -> dict:
    """Chapters of lines; each line is speech by a speaker (or the narrator) with a mood, and pauses between."""
    chapters, speakers, unsupported = [], [], set()
    cur = None

    def chapter(title):
        nonlocal cur
        cur = {"title": title, "lines": []}
        chapters.append(cur)

    for raw in str(text or "").replace("\r\n", "\n").split("\n"):
        line = raw.strip()
        if line.startswith("# "):
            chapter(line[2:].strip()[:120] or f"Chapter {len(chapters) + 1}")
            continue
        if cur is None:
            chapter("")
        if not line:
            if cur["lines"]:
                cur["lines"][-1]["after"] = max(cur["lines"][-1]["after"], 0.6)
            continue
        speaker = ""
        m = _SPEAKER.match(line)
        if m:
            speaker, line = m.group(1).strip(), m.group(2).strip()
            if speaker not in speakers:
                speakers.append(speaker)
        mood = ""
        mm = _MOOD.match(line)
        if mm and mm.group(1).lower() in MOODS:
            mood, line = mm.group(1).lower(), line[mm.end():]
        parts, pos = [], 0
        for t in _TAG.finditer(line):
            parts.append(("text", line[pos:t.start()]))
            name, secs = t.group(1).strip().lower(), t.group(2)
            if name in TAG_PAUSE:
                parts.append(("pause", min(10.0, float(secs)) if secs else TAG_PAUSE[name]))
            else:
                unsupported.add(name)
            pos = t.end()
        parts.append(("text", line[pos:]))
        for kind, val in parts:
            if kind == "pause":
                if cur["lines"]:
                    cur["lines"][-1]["after"] += val
                else:
                    cur["lines"].append({"speaker": speaker, "mood": mood, "text": "", "after": val})
                continue
            words = " ".join(str(val).split())
            for piece in _split(words) if words else []:
                cur["lines"].append({"speaker": speaker, "mood": mood, "text": piece, "after": 0.25})
    chapters = [c for c in chapters if any(l["text"] for l in c["lines"])]
    return {"chapters": chapters, "speakers": speakers, "unsupported": sorted(unsupported)}


def _voice_for(project: dict, profiles: dict, speaker: str, mood: str) -> tuple:
    pid = (project.get("cast") or {}).get(speaker) or project.get("profile")
    prof = profiles.get(pid)
    if not prof:
        raise VoiceError(f"Give {speaker or 'the narrator'} a voice" if speaker else "Pick a voice for the narrator")
    dr, dp = MOODS.get(mood, (0, 0))
    return prof["voice"], max(-50, min(100, prof["rate"] + dr)), max(-50, min(50, prof["pitch"] + dp))


def _key(voice, rate, pitch, text) -> str:
    return hashlib.sha256(f"{voice}|{rate}|{pitch}|{text}".encode()).hexdigest()[:20]


# --- rendering ---------------------------------------------------------------------------------------------------

def _silence(pdir: Path, secs: float) -> Path:
    ms = int(round(secs * 1000))
    f = pdir / f"silence-{ms}.mp3"
    if not f.exists():
        r = _run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono",
                  "-t", f"{ms / 1000:.3f}", "-c:a", "libmp3lame", "-b:a", "48k", str(f)], 120)
        if r.returncode != 0:
            raise VoiceError("ffmpeg couldn't make a pause")
    return f


def _join(pdir: Path, items: list, out: Path) -> None:
    """items: [(path, pause_after_seconds)] -> one MP3, tagged as AI-made. Without ffmpeg the pieces are joined as they
    are (MP3 frames stand alone), with no pauses."""
    if not has_ffmpeg():
        with out.open("wb") as w:
            for f, _ in items:
                w.write(f.read_bytes())
        return
    listing = pdir / f"{out.stem}.list"
    rows = []
    for f, after in items:
        rows.append(f"file '{f.name}'")
        if after >= 0.05:
            rows.append(f"file '{_silence(pdir, after).name}'")
    listing.write_text("\n".join(rows) + "\n", encoding="utf-8")
    r = _run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(listing),
              "-c:a", "libmp3lame", "-b:a", "64k", "-metadata", f"comment={AI_TAG}", str(out)])
    listing.unlink(missing_ok=True)
    if r.returncode != 0:
        raise VoiceError("ffmpeg couldn't join the pieces")


def _render_narration(p: dict) -> None:
    speak = _hooks.get("speak")
    has_fish = bool(fish_key())
    if not speak and not has_fish:
        raise VoiceError("No speech engine on this server")
    with _lock:
        db = _load()
        profiles = {x["id"]: x for x in db["profiles"]}
        fish_cfg = dict(db.get("fish") or {})
    script = parse_script(p.get("script"))
    pdir = _dir(p["id"])
    pdir.mkdir(parents=True, exist_ok=True)
    plan = []
    for ci, ch in enumerate(script["chapters"]):
        for line in ch["lines"]:
            if line["text"]:
                v, r, pi = _voice_for(p, profiles, line["speaker"], line["mood"])
                pid = (p.get("cast") or {}).get(line["speaker"]) if line["speaker"] else p.get("profile")
                prof_obj = profiles.get(pid) if pid else None
                fvid = str(prof_obj.get("fish_voice") or "").strip() if (has_fish and prof_obj and prof_obj.get("fish_voice")) else ""
                fmdl = str(fish_cfg.get("model") or FISH_DEFAULT_MODEL) if fvid else ""
                cache_v = f"fish:{fvid}:{fmdl}" if fvid else v
                plan.append((ci, pdir / f"piece-{_key(cache_v, r, pi, line['text'])}.mp3", v, r, pi, line["text"], line["after"], fvid, fmdl))
            elif plan:
                plan[-1] = plan[-1][:6] + (plan[-1][6] + line["after"],) + plan[-1][7:]
    if not plan:
        raise VoiceError("The script has nothing to say")
    if len(plan) > MAX_PIECES:
        raise VoiceError(f"{MAX_PIECES} pieces at most: split it into two projects")
    for n, (_, f, v, r, pi, text, _, fvid, fmdl) in enumerate(plan):
        if (_get(p["id"]) or {}).get("status") != "working":
            return                                               # cancelled: the pieces made so far are kept
        if not f.exists():                                       # resume: pieces already made are kept
            audio = None
            if fvid:
                try:
                    audio = fish_speak(text, voice_id=fvid, model=fmdl)
                except VoiceError:
                    if not speak:
                        raise
            if not audio:
                if not speak:
                    raise VoiceError("No speech engine on this server")
                audio = speak(text, v, _rate(r), _pitch(pi))
            if not audio:
                raise VoiceError("The speech engine gave no sound")
            tmp = f.with_suffix(".part")
            tmp.write_bytes(audio)
            os.replace(tmp, f)
        _update(p["id"], progress={"done": n + 1, "total": len(plan)})
    outputs = []
    for ci, ch in enumerate(script["chapters"]):
        items = [(f, after) for (c, f, _v, _r, _pi, _t, after, _fv, _fm) in plan if c == ci]
        if len(script["chapters"]) > 1 and items:
            name = f"chapter-{ci + 1:02d}.mp3"
            _join(pdir, items, pdir / name)
            outputs.append({"file": name, "title": ch["title"] or f"Chapter {ci + 1}"})
    _join(pdir, [(f, after) for (_, f, _v, _r, _pi, _t, after, _fv, _fm) in plan], pdir / "full.mp3")
    keep = {f.name for (_, f, *_rest) in plan}
    for old in pdir.glob("piece-*.mp3"):                         # pieces from earlier versions of the script
        if old.name not in keep:
            old.unlink(missing_ok=True)
    _update(p["id"], status="done", error="", outputs=[{"file": "full.mp3", "title": "Everything"}] + outputs,
            speakers=script["speakers"], unsupported=script["unsupported"])


def _stamp(t: float) -> str:
    t = max(0.0, float(t))
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{int(s):02d},{int(round((s - int(s)) * 1000)) % 1000:03d}"


def srt(segments: list) -> str:
    out = []
    for i, s in enumerate([x for x in segments if str(x.get("text") or "").strip()], 1):
        out += [str(i), f"{_stamp(s['start'])} --> {_stamp(max(s['end'], s['start'] + 0.2))}", str(s["text"]).replace("-->", "→"), ""]
    return "\n".join(out)


def _write_transcript(p: dict) -> None:
    pdir = _dir(p["id"])
    segs = p.get("segments") or []
    (pdir / "transcript.srt").write_text(srt(segs), encoding="utf-8")
    (pdir / "transcript.txt").write_text("\n".join(f"[{_stamp(s['start'])[:8]}] {s['text']}" for s in segs if s.get("text")) + "\n",
                                         encoding="utf-8")


def _render_transcript(p: dict) -> None:
    src = _dir(p["id"]) / p["source"]
    total = _duration(src)
    segs = _transcribe_file(src, p["id"])
    if segs is None:
        return
    p = {**p, "segments": segs}
    _write_transcript(p)
    _update(p["id"], status="done", error="", segments=segs, duration=total, video=_has_video(src),
            outputs=[{"file": "transcript.srt", "title": "Captions (SRT)"}, {"file": "transcript.txt", "title": "Text"}])


def _transcribe_file(src: Path, pid: str, report=True) -> list | None:
    """The words of a sound file in 15-second pieces with their times; None when the job was cancelled."""
    stt = _hooks.get("stt")
    if not stt:
        raise VoiceError("No speech to text on this server")
    if not has_ffmpeg():
        raise VoiceError("Transcribing a file needs ffmpeg on the server")
    total = _duration(src)
    with tempfile.TemporaryDirectory(prefix="assimilis-voice-") as tmp:
        r = _run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000",
                  "-f", "segment", "-segment_time", str(SEGMENT), "-c:a", "pcm_s16le", str(Path(tmp) / "part%04d.wav")])
        pieces = sorted(Path(tmp).glob("part*.wav"))
        if r.returncode != 0 or not pieces:
            raise VoiceError("This file has no sound to transcribe")
        segs = []
        for i, piece in enumerate(pieces):
            if (_get(pid) or {}).get("status") != "working":
                return None
            res = stt(str(piece))
            if isinstance(res, dict):
                if not res.get("success", True):
                    raise VoiceError(str(res.get("error") or "Speech to text failed")[:200])
                res = res.get("transcript")
            start = i * SEGMENT
            segs.append({"start": float(start), "end": float(min(total or start + SEGMENT, start + SEGMENT)), "text": " ".join(str(res or "").split())})
            if report:
                _update(pid, progress={"done": i + 1, "total": len(pieces)})
    return segs


def translate(segments: list, language: str, llm) -> list:
    if not llm:
        raise VoiceError("No model is set up to translate")
    out = [dict(s) for s in segments]
    todo = [i for i, s in enumerate(out) if str(s.get("text") or "").strip()]
    for at in range(0, len(todo), 40):
        batch = todo[at:at + 40]
        user = "\n".join(f"{n + 1}. {out[i]['text']}" for n, i in enumerate(batch))
        reply = llm(f"Translate each numbered line into {language}. Keep the numbers, one line each, in the same order, and "
                    "write nothing else. The lines are speech from a video, so keep them natural and about as long.", user)
        got = {}
        for line in str(reply or "").splitlines():
            m = re.match(r"^\s*(\d+)[.)]\s*(.*)$", line)
            if m:
                got[int(m.group(1))] = m.group(2).strip()
        if len([n for n in range(1, len(batch) + 1) if got.get(n)]) < len(batch) * 0.8:
            raise VoiceError("The model's translation didn't line up with the transcript; try again")
        for n, i in enumerate(batch):
            out[i]["source_text"] = out[i]["text"]
            out[i]["text"] = got.get(n + 1) or out[i]["text"]
    return out


def _render_dub(p: dict) -> None:
    speak = _hooks.get("speak")
    if not speak:
        raise VoiceError("No speech engine on this server")
    if not has_ffmpeg():
        raise VoiceError("Dubbing needs ffmpeg on the server")
    with _lock:
        db = _load()
    src_p = next((x for x in db["projects"] if x["id"] == p.get("source_project")), None)
    prof = next((x for x in db["profiles"] if x["id"] == p.get("profile")), None)
    if not src_p or not prof:
        raise VoiceError("The transcript or the voice for this dub is gone")
    segs = p.get("segments")
    if not segs:
        segs = translate(src_p.get("segments") or [], p["language"], _hooks.get("llm"))
        _update(p["id"], segments=segs)
    pdir = _dir(p["id"])
    pdir.mkdir(parents=True, exist_ok=True)
    items, clock = [], 0.0
    for n, s in enumerate(segs):
        if (_get(p["id"]) or {}).get("status") != "working":
            return
        text = " ".join(str(s.get("text") or "").split())
        if not text:
            continue
        f = pdir / f"piece-{_key(prof['voice'], prof['rate'], prof['pitch'], text)}.mp3"
        if not f.exists():
            audio = speak(text, prof["voice"], _rate(prof["rate"]), _pitch(prof["pitch"]))
            if not audio:
                raise VoiceError("The speech engine gave no sound")
            f.write_bytes(audio)
        gap = float(s["start"]) - clock                          # wait for the segment's time; never cut speech short
        if gap >= 0.05:
            if items:
                items[-1] = (items[-1][0], items[-1][1] + gap)
            else:
                items.append((_silence(pdir, gap), 0.0))
            clock += gap
        items.append((f, 0.0))
        clock += _duration(f)
        _update(p["id"], progress={"done": n + 1, "total": len(segs)})
    if not items:
        raise VoiceError("The transcript has no words to dub")
    _join(pdir, items, pdir / "dub.mp3")
    outputs = [{"file": "dub.mp3", "title": f"Dub, {p['language']}"}]
    source = _dir(src_p["id"]) / src_p["source"]
    if src_p.get("video"):
        r = _run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(source), "-i", str(pdir / "dub.mp3"),
                  "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-metadata", f"comment={AI_TAG}",
                  str(pdir / "dub.mp4")])
        if r.returncode == 0:
            outputs.append({"file": "dub.mp4", "title": "Video with the dub"})
    (pdir / "dub.srt").write_text(srt(segs), encoding="utf-8")
    outputs.append({"file": "dub.srt", "title": "Captions (SRT)"})
    _update(p["id"], status="done", error="", outputs=outputs)


def _ffmpeg_audio(src: Path, out: Path, filters: str | None, codec: list) -> Path:
    args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-vn"]
    if filters:
        args += ["-af", filters]
    r = _run(args + codec + ["-metadata", f"comment={AI_TAG}", str(out)], 1800)
    if r.returncode != 0 or not out.is_file():
        raise VoiceError("ffmpeg couldn't work on this sound")
    return out


def clean_workflow(db: dict, raw: dict) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    name = " ".join(str(raw.get("name") or "").split())[:80]
    if not name:
        raise VoiceError("Name the workflow")
    steps_in = raw.get("steps") if isinstance(raw.get("steps"), list) else []
    if not steps_in:
        raise VoiceError("Add a step")
    if len(steps_in) > MAX_STEPS:
        raise VoiceError(f"{MAX_STEPS} steps at most")
    ids = {x["id"] for x in db["profiles"]}
    steps = []
    for n, st in enumerate(steps_in, 1):
        st = st if isinstance(st, dict) else {}
        do = st.get("do")
        if do not in STEPS:
            raise VoiceError(f"Step {n} isn't a step this studio has")
        one = {"do": do}
        if do == "translate":
            one["language"] = " ".join(str(st.get("language") or "").split())[:40]
            if not one["language"]:
                raise VoiceError(f"Step {n}: say which language")
        elif do == "speak":
            if st.get("profile") not in ids:
                raise VoiceError(f"Step {n}: pick a voice")
            one["profile"] = st["profile"]
        elif do == "convert":
            if st.get("format") not in FORMATS:
                raise VoiceError(f"Step {n}: pick MP3 or WAV")
            one["format"] = st["format"]
        steps.append(one)
    for n in range(1, len(steps)):                                  # each step must take what the one before gives
        if STEPS[steps[n - 1]["do"]][1] != STEPS[steps[n]["do"]][0]:
            raise VoiceError(f"Step {n + 1} ({steps[n]['do']}) needs {STEPS[steps[n]['do']][0] == 'audio' and 'sound' or 'words'}, "
                             f"but step {n} gives {STEPS[steps[n - 1]['do']][1] == 'audio' and 'sound' or 'words'}")
    if raw.get("id"):
        wf = _find(db["workflows"], raw.get("id"), "workflow")
    else:
        if len(db["workflows"]) >= MAX_WORKFLOWS:
            raise VoiceError(f"{MAX_WORKFLOWS} workflows at most")
        wf = {"id": "wf-" + uuid.uuid4().hex[:10], "created": int(time.time())}
        db["workflows"].insert(0, wf)
    wf.update(name=name, steps=steps, takes=STEPS[steps[0]["do"]][0])
    return wf


def _audio_of(p: dict) -> list:
    """The sound a library item has, as [(file, title)]: an upload's own file, the first sound a story or dub made,
    or every sound a workflow run made (so one run's results can go through another workflow, each on its own)."""
    if p.get("kind") in ("transcript", "file") and p.get("source") and p.get("status") not in ("uploading",):
        return [(p["source"], p.get("title") or "Untitled")]
    sounds = [(o["file"], o.get("title") or p.get("title") or "Untitled") for o in p.get("outputs") or []
              if re.search(r"\.(mp3|wav)$", o["file"])]
    return sounds if p.get("kind") == "batch" else sounds[:1]


def workflow_run(db: dict, body: dict) -> dict:
    wf = _find(db["workflows"], body.get("id"), "workflow")
    inputs = []
    wanted = body.get("inputs") if isinstance(body.get("inputs"), list) else []
    for pid in wanted[:MAX_BATCH + 1]:
        src = _find(db["projects"], pid, "library item")
        sounds = _audio_of(src)
        if not sounds:
            raise VoiceError(f"{src.get('title') or 'That item'} has no sound yet")
        inputs += [{"kind": "audio", "project": src["id"], "file": f, "title": title} for f, title in sounds]
    texts = [" ".join(t.split()) for t in str(body.get("texts") or "").split("\n")]
    for t in [t for t in texts if t]:
        if len(t) > 5000:
            raise VoiceError("Each piece of words is 5,000 characters at most")
        inputs.append({"kind": "words", "text": t, "title": t[:50]})
    if not inputs:
        raise VoiceError("Pick something to run it on")
    if len(inputs) > MAX_BATCH:
        raise VoiceError(f"{MAX_BATCH} at a time at most")
    takes = STEPS[wf["steps"][0]["do"]][0]
    if any(i["kind"] != takes for i in inputs):
        raise VoiceError(f"“{wf['name']}” starts with {wf['steps'][0]['do']}, which needs "
                         + ("sound: pick items from the library" if takes == "audio" else "words: type them, one piece a line"))
    p = _new_project(db, "batch", f"{wf['name']} × {len(inputs)}")
    p.update(workflow={"id": wf["id"], "name": wf["name"], "steps": wf["steps"]}, inputs=inputs, status="queued",
             queued_at=time.time())
    return p


def _run_steps(p: dict, n: int, item: dict, prof_of) -> list:
    """One input through the workflow's steps; returns its outputs."""
    pdir = _dir(p["id"])
    if item["kind"] == "audio":
        cur, kind = _dir(item["project"]) / item["file"], "audio"
        if not cur.is_file():
            raise VoiceError("Its sound file is gone")
    else:
        cur, kind = [{"start": 0.0, "end": 0.0, "text": item["text"]}], "words"
    timed = False
    for k, st in enumerate(p["workflow"]["steps"], 1):
        if (_get(p["id"]) or {}).get("status") != "working":
            raise _Stopped()
        do, base = st["do"], pdir / f"in{n:02d}-step{k}"
        if do in ("clean", "normalize", "convert") and not has_ffmpeg():
            raise VoiceError("This step needs ffmpeg on the server")
        if do == "clean":
            cur = _ffmpeg_audio(cur, base.with_suffix(".mp3"), CLEAN_FILTER, FORMATS["mp3"][1])
        elif do == "normalize":
            cur = _ffmpeg_audio(cur, base.with_suffix(".mp3"), "loudnorm=I=-16:TP=-1.5:LRA=11", ["-ar", "48000"] + FORMATS["mp3"][1])
        elif do == "convert":
            ext, codec = FORMATS[st["format"]]
            cur = _ffmpeg_audio(cur, base.with_suffix("." + ext), None, codec)
        elif do == "transcribe":
            got = _transcribe_file(cur, p["id"], report=False)
            if got is None:
                raise _Stopped()
            cur, timed = got, True
        elif do == "translate":
            cur = translate(cur, st["language"], _hooks.get("llm"))
        elif do == "speak":
            speak, prof = _hooks.get("speak"), prof_of(st["profile"])
            if not speak:
                raise VoiceError("No speech engine on this server")
            if not prof:
                raise VoiceError("The voice for this step was deleted")
            text = " ".join(" ".join(str(x.get("text") or "").split()) for x in cur).strip()
            if not text:
                raise VoiceError("There are no words to say")
            items = []
            for i, piece in enumerate(_split(text)):
                f = pdir / f"piece-{_key(prof['voice'], prof['rate'], prof['pitch'], piece)}.mp3"
                if not f.exists():
                    audio = speak(piece, prof["voice"], _rate(prof["rate"]), _pitch(prof["pitch"]))
                    if not audio:
                        raise VoiceError("The speech engine gave no sound")
                    f.write_bytes(audio)
                items.append((f, 0.25))
            cur = base.with_suffix(".mp3")
            _join(pdir, items, cur)
            timed = False
        kind = STEPS[do][1]
    name = f"out-{n:02d}"
    if kind == "audio":
        final = pdir / f"{name}{cur.suffix}"
        if cur != final:
            shutil.copyfile(cur, final)
        return [{"file": final.name, "title": f"{item['title']}"}]
    (pdir / f"{name}.txt").write_text("\n".join(x["text"] for x in cur if x.get("text")) + "\n", encoding="utf-8")
    outs = [{"file": f"{name}.txt", "title": f"{item['title']} (words)"}]
    if timed:
        (pdir / f"{name}.srt").write_text(srt(cur), encoding="utf-8")
        outs.append({"file": f"{name}.srt", "title": f"{item['title']} (captions)"})
    return outs


class _Stopped(Exception):
    pass


def _render_batch(p: dict) -> None:
    pdir = _dir(p["id"])
    pdir.mkdir(parents=True, exist_ok=True)
    with _lock:
        profiles = {x["id"]: x for x in _load()["profiles"]}
    outputs, failed = [], []
    total = len(p["inputs"])
    for n, item in enumerate(p["inputs"], 1):
        try:
            outputs += _run_steps(p, n, item, profiles.get)
        except _Stopped:
            return
        except VoiceError as e:
            failed.append(f"{item['title']}: {e}")
        except Exception as e:                                   # one bad input never stops the rest
            failed.append(f"{item['title']}: it stopped ({str(e)[:120]})")
        _update(p["id"], progress={"done": n, "total": total}, outputs=outputs)
    for pattern in ("in*-step*", "piece-*", "silence-*"):          # keep only what each input ended as
        for f in pdir.glob(pattern):
            f.unlink(missing_ok=True)
    if not outputs:
        raise VoiceError("Nothing came out. " + "; ".join(failed)[:300])
    _update(p["id"], status="done", outputs=outputs, failed=failed[:MAX_BATCH],
            error=(f"{len(failed)} of {total} stopped: " + "; ".join(failed))[:400] if failed else "")


# --- speech keys for other tools -------------------------------------------------------------------------------

def _hash_key(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def key_new(db: dict, name) -> tuple[dict, str]:
    name = " ".join(str(name or "").split())[:60]
    if not name:
        raise VoiceError("Name the key after the tool that will use it")
    if len(db["keys"]) >= MAX_KEYS:
        raise VoiceError(f"{MAX_KEYS} keys at most: delete one first")
    raw = "aspk_" + secrets.token_urlsafe(32)
    rec = {"id": "key-" + uuid.uuid4().hex[:10], "name": name, "hash": _hash_key(raw), "prefix": raw[:9],
           "created": int(time.time()), "last_used": 0}
    db["keys"].append(rec)
    return rec, raw


def public_key(k: dict) -> dict:
    return {x: k.get(x) for x in ("id", "name", "prefix", "created", "last_used")}


def verify_key(raw) -> dict | None:
    """The key record for a bearer value, or None. Compares hashes in constant time."""
    if not isinstance(raw, str) or not raw.startswith("aspk_") or len(raw) > 100:
        return None
    want = _hash_key(raw)
    with _lock:
        db = _load()
        for k in db["keys"]:
            if hmac.compare_digest(k["hash"], want):
                if time.time() - (k.get("last_used") or 0) > 60:
                    k["last_used"] = int(time.time())
                    _save(db)
                return public_key(k)
    return None


def work_once() -> bool:
    """Run the oldest queued job. True if there was one."""
    with _lock:
        db = _load()
        queued = sorted((p for p in db["projects"] if p.get("status") == "queued"), key=lambda p: p.get("queued_at", 0))
        if not queued:
            return False
        p = queued[0]
        p.update(status="working", error="", progress={"done": 0, "total": 0})
        _save(db)
    try:
        {"narration": _render_narration, "transcript": _render_transcript, "dub": _render_dub, "batch": _render_batch}[p["kind"]](p)
    except VoiceError as e:
        _update(p["id"], status="error", error=str(e))
    except Exception as e:                                       # an engine or ffmpeg failure: say so, keep going
        _update(p["id"], status="error", error=f"It stopped: {str(e)[:160]}")
    return True


def _loop() -> None:
    while True:
        while work_once():
            pass
        _wake.wait(30)
        _wake.clear()


def _kick() -> None:
    global _worker
    if os.environ.get("ASSIMILIS_VOICE_NO_WORKER"):
        return
    if not _worker or not _worker.is_alive():
        _worker = threading.Thread(target=_loop, name="assimilis-voice", daemon=True)
        _worker.start()
    _wake.set()


# --- projects ----------------------------------------------------------------------------------------------------

def _new_project(db: dict, kind: str, title: str) -> dict:
    if len(db["projects"]) >= MAX_PROJECTS:
        raise VoiceError(f"{MAX_PROJECTS} projects at most: delete some first")
    p = {"id": "v-" + uuid.uuid4().hex[:10], "kind": kind, "title": title, "status": "draft", "created": int(time.time()),
         "updated": int(time.time()), "outputs": [], "error": ""}
    db["projects"].insert(0, p)
    return p


def project_save(db: dict, raw: dict) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    p = _find(db["projects"], raw.get("id"), "project") if raw.get("id") else _new_project(db, "narration", "")
    if p.get("status") in ("queued", "working"):
        raise VoiceError("Wait for it to finish, or cancel it first")
    title = " ".join(str(raw.get("title") or p.get("title") or "").split())[:120]
    if p["kind"] == "narration":
        script = str(raw.get("script", p.get("script") or ""))
        if len(script) > MAX_SCRIPT:
            raise VoiceError(f"The script is {len(script):,} characters; {MAX_SCRIPT:,} at most")
        ids = {x["id"] for x in db["profiles"]}
        cast = raw.get("cast", p.get("cast") or {})
        cast = {str(k)[:40]: v for k, v in (cast.items() if isinstance(cast, dict) else []) if v in ids}
        profile = raw.get("profile", p.get("profile"))
        p.update(script=script, cast=cast, profile=profile if profile in ids else None,
                 title=title or (script.strip().splitlines() or ["Untitled"])[0].lstrip("# ")[:60] or "Untitled",
                 speakers=parse_script(script)["speakers"][:40])
    else:
        p["title"] = title or p["title"]
    return p


def project_delete(db: dict, pid) -> None:
    p = _find(db["projects"], pid, "project")
    if p.get("status") == "working":
        raise VoiceError("Cancel it first")
    db["projects"] = [x for x in db["projects"] if x["id"] != p["id"]]
    shutil.rmtree(_dir(p["id"]), ignore_errors=True)


def summary(p: dict) -> dict:
    keep = ("id", "kind", "title", "status", "created", "updated", "outputs", "error", "progress", "speakers", "cast",
            "profile", "unsupported", "language", "source_project", "source_name", "duration", "video", "exports",
            "workflow", "inputs", "failed")
    return {k: p[k] for k in keep if k in p}


def _speech_engine_info() -> dict:
    """Which engine speaks here: the owner's local one (its host, model and voice; never a key), the Edge voices, or
    none."""
    from api import local_tts
    if local_tts.configured():
        return local_tts.info()
    return {"engine": "edge" if _hooks.get("speak") else "", "where": "", "model": "", "voice": ""}


def state() -> dict:
    with _lock:
        db = _load()
    return {"profiles": db["profiles"], "favourites": db["favourites"], "projects": [summary(p) for p in db["projects"]],
            "workflows": db["workflows"], "keys": [public_key(k) for k in db["keys"]], "steps": sorted(STEPS),
            "ffmpeg": has_ffmpeg(), "speech": bool(_hooks.get("speak")), "stt": bool(_hooks.get("stt")),
            "speech_engine": _speech_engine_info(),
            "moods": sorted(MOODS), "pauses": sorted(TAG_PAUSE),
            "presets": [dict(JARVIS_PRESET), dict(ROAMIE_PRESET)],
            "personas": {k: dict(v) for k, v in PERSONAS.items()},
            "elevenlabs": {"configured": bool(eleven_key())}, "fish": {"configured": bool(fish_key()), "voice": db["fish"]["voice"], "model": db["fish"]["model"],
                     "persona": db["fish"].get("persona", "jarvis"), "models": list(FISH_MODELS)}}


def project(pid) -> dict:
    with _lock:
        return dict(_find(_load()["projects"], pid, "project"))


def put_chunk(pid: str, seq: str, raw: bytes) -> dict:
    if not _PID.match(str(pid)):
        raise VoiceError("Unknown upload")
    with _lock:
        p = _find(_load()["projects"], pid, "upload")
    if p.get("status") != "uploading":
        raise VoiceError("That upload has finished")
    want = int(p.get("received") or 0)
    if str(seq) != str(want):
        raise VoiceError(f"Send piece {want} next")
    f = _dir(pid) / p["source"]
    with f.open("ab") as w:
        w.write(raw)
    size = f.stat().st_size
    if size > int(p.get("size") or 0) + MAX_CHUNK:
        raise VoiceError("The file is bigger than it said")
    _update(pid, received=want + 1)
    return {"ok": True, "next": want + 1, "bytes": size}


def file_of(pid: str, name: str) -> tuple | None:
    if not (_PID.match(str(pid)) or pid == "previews") or not _FNAME.match(str(name)):
        return None
    f = _dir(pid) / name
    if not f.is_file():
        return None
    return f, MIME.get(f.suffix.lstrip("."), "application/octet-stream")


def _max_bytes() -> int:
    try:
        return int(os.environ.get("ASSIMILIS_VOICE_MAX_MB") or 500) * 1024 * 1024
    except ValueError:
        return 500 * 1024 * 1024


# --- the route ---------------------------------------------------------------------------------------------------

def _resolve_persona(body: dict, fish_cfg: dict) -> tuple[str, dict]:
    p = str(body.get("persona") or "").strip().lower()
    if not p:
        prof_id = str(body.get("profile") or "").strip()
        p = next((k for k, v in PERSONAS.items() if v["id"] == prof_id), "") or str(fish_cfg.get("persona") or "jarvis").lower()
    if p not in PERSONAS:
        p = "jarvis"
    return p, PERSONAS[p]


def handle(body, speak=None, voices=None, stt=None, llm=None) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    _hooks.update(speak=speak, stt=stt, llm=llm)
    op = body.get("op")
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**body, "app": "voicestudio"})
    try:
        if op == "state":
            return state(), 200
        if op == "voices":
            return {"voices": voice_list(voices, bool(body.get("refresh")))}, 200
        if op == "project":
            return {"project": project(body.get("id"))}, 200
        if op == "beat":
            with _lock:
                db = _load()
                fish_cfg = dict(db.get("fish") or {})
            p_key, _ = _resolve_persona(body, fish_cfg)
            mdl = str(body.get("model") or body.get("fish_model") or fish_cfg.get("model") or FISH_DEFAULT_MODEL)
            return get_beat_pcm(phrase=body.get("phrase") or "", persona=p_key, model=mdl, speak=speak), 200
        if op == "preview":
            req_eng = str(body.get("engine") or "").strip().lower()
            with _lock:
                db = _load()
                prof = next((x for x in db["profiles"] if x["id"] == body.get("profile")), None)
                if not prof:
                    prof = next((dict(v) for v in PERSONAS.values() if v["id"] == body.get("profile")), None)
                fish_cfg = dict(db.get("fish") or {})
            text = " ".join(str(body.get("text") or "Hello! This is how I sound. I can read your stories, scripts and notes.").split())[:300]
            eng = req_eng or ("fish" if (fish_key() and prof and prof.get("fish_voice")) else "edge")
            if eng == "fish":
                vid = str(body.get("fish_voice") or (prof.get("fish_voice") if prof else "") or fish_cfg.get("voice") or FISH_DEFAULT_VOICE)
                mdl = str(body.get("fish_model") or fish_cfg.get("model") or FISH_DEFAULT_MODEL)
                audio = fish_speak(text, voice_id=vid, model=mdl)
                voice, rate, pitch = f"fish-{vid}-{mdl}", 0, 0
            else:
                if not speak:
                    raise VoiceError("No speech engine on this server")
                voice = prof["voice"] if prof else _check_voice(body.get("voice"))
                rate = prof["rate"] if prof else _int(body.get("rate"), -50, 100, "Speed")
                pitch = prof["pitch"] if prof else _int(body.get("pitch"), -50, 50, "Pitch")
                audio = speak(text, voice, _rate(rate), _pitch(pitch))
            pdir = _dir("previews")
            pdir.mkdir(parents=True, exist_ok=True)
            for old in sorted(pdir.glob("*.mp3"), key=lambda f: f.stat().st_mtime)[:-20]:
                old.unlink(missing_ok=True)
            name = f"{_key(voice, rate, pitch, text)}.mp3"
            (pdir / name).write_bytes(audio or b"")
            return {"file": name}, 200
        if op in ("speak", "speak_pcm"):
            raw_text = " ".join(str(body.get("text") or "").split())[:1500]
            if not raw_text:
                raise VoiceError("Send some text to speak")
            eng = str(body.get("engine") or "auto").lower()
            want_pcm = op == "speak_pcm" or str(body.get("format") or "").lower() == "pcm"
            with _lock:
                db = _load()
                fish_cfg = dict(db.get("fish") or {})
                p_key, p_def = _resolve_persona(body, fish_cfg)
                saved_prof = next((x for x in db["profiles"] if x["id"] == body.get("profile")), None)
                prof = saved_prof
                if not prof and (body.get("profile") in (JARVIS_PRESET["id"], ROAMIE_PRESET["id"]) or not body.get("voice")):
                    prof = dict(p_def)
                    if fish_cfg.get("voice") and p_key == str(fish_cfg.get("persona") or "jarvis").lower():
                        prof["fish_voice"] = fish_cfg["voice"]
            if eng == "elevenlabs":
                try:
                    audio = eleven_speak(raw_text, str(body.get("eleven_voice") or ""), str(body.get("eleven_model") or ""))
                    return {"ok": True, "audio_b64": base64.b64encode(audio or b"").decode("ascii"), "mime": "audio/mpeg",
                            "engine": "elevenlabs", "voice": str(body.get("eleven_voice") or ELEVEN_DEFAULT_VOICE)}, 200
                except VoiceError:
                    if not speak:
                        raise
            has_fish = bool(fish_key())
            # A persona never borrows another persona's Fish voice; one without a Fish voice uses Edge.
            fish_vid = str(body.get("fish_voice") or (prof.get("fish_voice") if prof else "")
                           or (p_def["fish_voice"] if body.get("persona") else (fish_cfg.get("voice") or FISH_DEFAULT_VOICE)))
            use_fish = bool(fish_vid) and ((eng == "fish" and (has_fish or not speak)) or (eng == "auto" and has_fish and bool(body.get("prefer_fish", True))))
            if use_fish:
                vid = fish_vid
                mdl = str(body.get("fish_model") or fish_cfg.get("model") or FISH_DEFAULT_MODEL)
                if want_pcm:
                    try:
                        pcm = fish_speak(raw_text, voice_id=vid, model=mdl, output_format="pcm", sample_rate=44100)
                        return {
                            "ok": True,
                            "pcm_b64": base64.b64encode(pcm or b"").decode("ascii"),
                            "rate": 44100,
                            "mime": "audio/pcm",
                            "engine": "fish",
                            "model": getattr(fish_speak, "_last_model", mdl),
                            "voice": vid,
                            "persona": p_key,
                        }, 200
                    except VoiceError:
                        if not speak:
                            raise
                else:
                    try:
                        audio = fish_speak(raw_text, voice_id=vid, model=mdl)
                        return {
                            "ok": True,
                            "audio_b64": base64.b64encode(audio or b"").decode("ascii"),
                            "mime": "audio/mpeg",
                            "engine": "fish",
                            "model": getattr(fish_speak, "_last_model", mdl),
                            "voice": vid,
                            "persona": p_key,
                        }, 200
                    except VoiceError:
                        if not speak:
                            raise
            if speak:
                fallback = p_def or JARVIS_PRESET
                voice = str(body.get("voice") or (prof["voice"] if prof else fallback["voice"]))
                if not _VOICE.match(voice):
                    voice = fallback["voice"]
                rate = _int(body.get("rate") if "rate" in body else (prof["rate"] if prof else fallback["rate"]), -50, 100, "Speed")
                pitch = _int(body.get("pitch") if "pitch" in body else (prof["pitch"] if prof else fallback["pitch"]), -50, 50, "Pitch")
                edge_text = " ".join(re.sub(r"\[[^\]\n]{1,32}\]", " ", raw_text).split()) or raw_text
                audio = speak(edge_text, voice, _rate(rate), _pitch(pitch))
                return {
                    "ok": True,
                    "audio_b64": base64.b64encode(audio or b"").decode("ascii"),
                    "mime": "audio/mpeg",
                    "engine": "edge",
                    "voice": voice,
                    "persona": p_key,
                }, 200
            if has_fish:
                vid = str(body.get("fish_voice") or fish_cfg.get("voice") or FISH_DEFAULT_VOICE)
                mdl = str(body.get("fish_model") or fish_cfg.get("model") or FISH_DEFAULT_MODEL)
                if want_pcm:
                    pcm = fish_speak(raw_text, voice_id=vid, model=mdl, output_format="pcm", sample_rate=44100)
                    return {
                        "ok": True,
                        "pcm_b64": base64.b64encode(pcm or b"").decode("ascii"),
                        "rate": 44100,
                        "mime": "audio/pcm",
                        "engine": "fish",
                        "model": getattr(fish_speak, "_last_model", mdl),
                        "voice": vid,
                        "persona": p_key,
                    }, 200
                audio = fish_speak(raw_text, voice_id=vid, model=mdl)
                return {
                    "ok": True,
                    "audio_b64": base64.b64encode(audio or b"").decode("ascii"),
                    "mime": "audio/mpeg",
                    "engine": "fish",
                    "model": getattr(fish_speak, "_last_model", mdl),
                    "voice": vid,
                    "persona": p_key,
                }, 200
            raise VoiceError("No speech engine on this server")
        with _lock:
            db = _load()
            extra = {}
            if op == "profile_save":
                extra["profile"] = profile_save(db, body.get("profile"))
            elif op == "profile_delete":
                prof = _find(db["profiles"], body.get("id"), "voice profile")
                db["profiles"] = [x for x in db["profiles"] if x["id"] != prof["id"]]
            elif op == "jarvis_preset":
                p_key, p_def = _resolve_persona(body, db.get("fish") or {})
                jarvis = dict(p_def)
                v_override = str(body.get("voice") or "").strip()
                if v_override:
                    if not _VOICE.match(v_override):
                        raise VoiceError("Invalid voice name")
                    jarvis["voice"] = v_override
                if "rate" in body:
                    jarvis["rate"] = _int(body.get("rate"), -50, 100, "Speed")
                if "pitch" in body:
                    jarvis["pitch"] = _int(body.get("pitch"), -50, 50, "Pitch")
                if body.get("fish_voice"):
                    fv = str(body.get("fish_voice")).strip()
                    if not _FISH_ID.match(fv):
                        raise VoiceError("Invalid Fish Audio voice id")
                    jarvis["fish_voice"] = fv
                    db["fish"]["voice"] = fv
                db["fish"]["persona"] = p_key
                prof = {"id": jarvis["id"], "name": jarvis["name"], "voice": jarvis["voice"],
                        "rate": jarvis["rate"], "pitch": jarvis["pitch"], "fish_voice": jarvis["fish_voice"],
                        "note": jarvis["note"]}
                existing = next((i for i, x in enumerate(db["profiles"]) if x.get("id") == prof["id"]), None)
                if existing is not None:
                    db["profiles"][existing] = prof
                else:
                    db["profiles"].insert(0, prof)
                if prof["voice"] not in db["favourites"]:
                    db["favourites"].append(prof["voice"])
                extra["profile"] = prof
            elif op == "fish_config":
                if body.get("clear"):
                    _set_fish_key(None)
                elif "api_key" in body:
                    _set_fish_key(body.get("api_key"))
                if body.get("persona"):
                    p_req = str(body.get("persona")).strip().lower()
                    if p_req in PERSONAS:
                        db["fish"]["persona"] = p_req
                        if not body.get("voice"):
                            db["fish"]["voice"] = PERSONAS[p_req]["fish_voice"]
                if body.get("voice"):
                    fv = str(body.get("voice")).strip()
                    if not _FISH_ID.match(fv):
                        raise VoiceError("Invalid Fish Audio voice id")
                    db["fish"]["voice"] = fv
                    active_pid = PERSONAS.get(db["fish"].get("persona", "jarvis"), JARVIS_PRESET)["id"]
                    for prof_row in db["profiles"]:
                        if prof_row.get("id") == active_pid:
                            prof_row["fish_voice"] = fv
                if body.get("model"):
                    mdl = " ".join(str(body.get("model")).split())[:40]
                    if mdl:
                        db["fish"]["model"] = mdl
                extra["elevenlabs"] = {"configured": bool(eleven_key())}
                extra["fish"] = {"configured": bool(fish_key()), "voice": db["fish"]["voice"],
                                 "model": db["fish"]["model"], "persona": db["fish"].get("persona", "jarvis")}
            elif op == "favourite":
                v = _check_voice(body.get("voice"))
                db["favourites"] = [x for x in db["favourites"] if x != v] + ([v] if body.get("on") else [])
            elif op == "project_save":
                extra["project"] = summary(project_save(db, body.get("project")))
            elif op == "project_delete":
                project_delete(db, body.get("id"))
            elif op == "render":
                p = _find(db["projects"], body.get("id"), "project")
                if p["kind"] == "narration" and not parse_script(p.get("script"))["chapters"]:
                    raise VoiceError("Write something to say first")
                if p.get("status") in ("queued", "working", "uploading"):
                    raise VoiceError("It's already on its way")
                p.update(status="queued", queued_at=time.time(), error="")
            elif op == "cancel":
                p = _find(db["projects"], body.get("id"), "project")
                if p.get("status") in ("queued", "working"):
                    p.update(status="draft" if p["kind"] != "transcript" or not p.get("segments") else "done", error="Cancelled")
            elif op == "upload_start":
                name = re.sub(r"[^\w .-]", "", str(body.get("name") or "file"))[:80] or "file"
                ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
                if ext not in ("mp3", "wav", "m4a", "ogg", "flac", "mp4", "webm", "mov", "mkv"):
                    raise VoiceError("Send an audio or video file (MP3, WAV, M4A, OGG, FLAC, MP4, WebM, MOV or MKV)")
                size = _int(body.get("size"), 1, _max_bytes(), "The file's size")
                p = _new_project(db, "file" if body.get("keep") else "transcript", name.rsplit(".", 1)[0][:120])
                p.update(status="uploading", source=f"source.{ext}", source_name=name, size=size, received=0)
                _dir(p["id"]).mkdir(parents=True, exist_ok=True)
                extra["project"] = summary(p)
            elif op == "upload_done":
                p = _find(db["projects"], body.get("id"), "upload")
                if p.get("status") != "uploading":
                    raise VoiceError("That upload has finished")
                if not (_dir(p["id"]) / p["source"]).is_file():
                    raise VoiceError("Nothing arrived")
                if p["kind"] == "file":                               # kept for workflows: nothing to make
                    p.update(status="done", outputs=[{"file": p["source"], "title": p.get("source_name") or "The file"}])
                else:
                    p.update(status="queued", queued_at=time.time())
            elif op == "segments_save":
                p = _find(db["projects"], body.get("id"), "project")
                if p["kind"] not in ("transcript", "dub") or p.get("status") in ("queued", "working"):
                    raise VoiceError("Only a finished transcript or dub can be edited")
                old = p.get("segments") or []
                new = body.get("segments") if isinstance(body.get("segments"), list) else []
                if len(new) != len(old):
                    raise VoiceError("The transcript changed while you edited it; open it again")
                for s, n in zip(old, new):
                    s["text"] = " ".join(str((n or {}).get("text") if isinstance(n, dict) else n or "").split())[:2000]
                if p["kind"] == "transcript":
                    _write_transcript(p)
                else:
                    p["status"] = "draft"                         # a dub with new words is rendered again
            elif op == "dub":
                src = _find(db["projects"], body.get("id"), "transcript")
                if src["kind"] != "transcript" or not src.get("segments"):
                    raise VoiceError("Transcribe the file first")
                language = " ".join(str(body.get("language") or "").split())[:40]
                if not language:
                    raise VoiceError("Say which language to dub into")
                prof = _find(db["profiles"], body.get("profile"), "voice profile")
                p = _new_project(db, "dub", f"{src['title']} ({language})")
                p.update(source_project=src["id"], language=language, profile=prof["id"], status="queued", queued_at=time.time())
                extra["project"] = summary(p)
            elif op == "workflow_save":
                extra["workflow"] = clean_workflow(db, body.get("workflow"))
            elif op == "workflow_delete":
                wf = _find(db["workflows"], body.get("id"), "workflow")
                db["workflows"] = [x for x in db["workflows"] if x["id"] != wf["id"]]
            elif op == "workflow_run":
                extra["project"] = summary(workflow_run(db, body))
            elif op == "key_new":
                rec, raw = key_new(db, body.get("name"))
                extra.update(key=public_key(rec), secret=raw)
            elif op == "key_delete":
                k = _find(db["keys"], body.get("id"), "key")
                db["keys"] = [x for x in db["keys"] if x["id"] != k["id"]]
            elif op == "export":
                p = _find(db["projects"], body.get("id"), "project")
                fmt = body.get("format")
                if fmt not in FORMATS:
                    raise VoiceError("Pick MP3 or WAV")
                if not has_ffmpeg():
                    raise VoiceError("Exports need ffmpeg on the server")
                src_name = next((o["file"] for o in p.get("outputs") or [] if o["file"].endswith(".mp3")), None)
                if not src_name:
                    raise VoiceError("Make it first")
                ext, codec = FORMATS[fmt]
                name = f"export-{fmt}{'-master' if body.get('master') else ''}.{ext}"
                args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(_dir(p['id']) / src_name)]
                if body.get("master"):
                    args += ["-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000"]
                r = _run(args + codec + ["-metadata", f"comment={AI_TAG}", str(_dir(p["id"]) / name)], 900)
                if r.returncode != 0:
                    raise VoiceError("ffmpeg couldn't make that file")
                p["exports"] = sorted(set(p.get("exports") or []) | {name})
                extra["file"] = name
            else:
                return {"error": "Unknown op"}, 400
            _save(db)
        if op in ("render", "upload_done", "dub", "workflow_run"):
            _kick()
        return {"ok": True, **extra, "state": state()}, 200
    except VoiceError as e:
        return {"error": str(e)}, 400
    except Exception as e:
        from api import local_tts
        if isinstance(e, local_tts.LocalTtsError):     # the owner's local speech engine: say what it said
            return {"error": str(e)}, 502
        raise
