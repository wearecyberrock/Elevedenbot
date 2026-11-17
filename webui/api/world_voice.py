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
Every file made here carries the tag "AI-generated speech (Assimilis)".

State: <STATE_DIR>/assimilis-voice.json and <STATE_DIR>/assimilis-voice/ (ASSIMILIS_VOICE_DIR overrides both).
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from pathlib import Path

MAX_PROJECTS = 300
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
        "txt": "text/plain; charset=utf-8", "m4a": "audio/mp4", "webm": "video/webm", "ogg": "audio/ogg",
        "mov": "video/quicktime", "mkv": "video/x-matroska", "flac": "audio/flac"}
_VOICE = re.compile(r"^[a-z]{2,3}-[A-Za-z0-9]{2,8}(-[A-Za-z0-9]+)?-[A-Za-z]+Neural$")
_PID = re.compile(r"^v-[0-9a-f]{10}$")
_FNAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,80}\.[a-z0-9]{2,4}$")
_SPEAKER = re.compile(r"^([A-Z][\w'. -]{0,39}):\s+(.+)$")
_TAG = re.compile(r"\[([a-z][a-z ]{0,20}?)(?:\s+(\d+(?:\.\d+)?)\s*s?)?\]", re.I)
_MOOD = re.compile(r"^\((\w+)\)\s*")

_lock = threading.Lock()
_hooks: dict = {}
_worker: threading.Thread | None = None
_wake = threading.Event()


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


def _load() -> dict:
    try:
        data = json.loads(_db_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    return {"profiles": [x for x in data.get("profiles", []) if isinstance(x, dict)],
            "favourites": [x for x in data.get("favourites", []) if isinstance(x, str)],
            "projects": [x for x in data.get("projects", []) if isinstance(x, dict) and _PID.match(str(x.get("id")))]}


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
    if not speak:
        raise VoiceError("No speech engine on this server")
    with _lock:
        profiles = {x["id"]: x for x in _load()["profiles"]}
    script = parse_script(p.get("script"))
    pdir = _dir(p["id"])
    pdir.mkdir(parents=True, exist_ok=True)
    plan = []
    for ci, ch in enumerate(script["chapters"]):
        for line in ch["lines"]:
            if line["text"]:
                v, r, pi = _voice_for(p, profiles, line["speaker"], line["mood"])
                plan.append((ci, pdir / f"piece-{_key(v, r, pi, line['text'])}.mp3", v, r, pi, line["text"], line["after"]))
            elif plan:
                plan[-1] = plan[-1][:6] + (plan[-1][6] + line["after"],)
    if not plan:
        raise VoiceError("The script has nothing to say")
    if len(plan) > MAX_PIECES:
        raise VoiceError(f"{MAX_PIECES} pieces at most: split it into two projects")
    for n, (_, f, v, r, pi, text, _) in enumerate(plan):
        if (_get(p["id"]) or {}).get("status") != "working":
            return                                               # cancelled: the pieces made so far are kept
        if not f.exists():                                       # resume: pieces already made are kept
            audio = speak(text, v, _rate(r), _pitch(pi))
            if not audio:
                raise VoiceError("The speech engine gave no sound")
            tmp = f.with_suffix(".part")
            tmp.write_bytes(audio)
            os.replace(tmp, f)
        _update(p["id"], progress={"done": n + 1, "total": len(plan)})
    outputs = []
    for ci, ch in enumerate(script["chapters"]):
        items = [(f, after) for (c, f, *_rest, after) in plan if c == ci]
        if len(script["chapters"]) > 1 and items:
            name = f"chapter-{ci + 1:02d}.mp3"
            _join(pdir, items, pdir / name)
            outputs.append({"file": name, "title": ch["title"] or f"Chapter {ci + 1}"})
    _join(pdir, [(f, after) for (_, f, *_rest, after) in plan], pdir / "full.mp3")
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
    stt = _hooks.get("stt")
    if not stt:
        raise VoiceError("No speech to text on this server")
    if not has_ffmpeg():
        raise VoiceError("Transcribing a file needs ffmpeg on the server")
    src = _dir(p["id"]) / p["source"]
    total = _duration(src)
    with tempfile.TemporaryDirectory(prefix="assimilis-voice-") as tmp:
        r = _run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000",
                  "-f", "segment", "-segment_time", str(SEGMENT), "-c:a", "pcm_s16le", str(Path(tmp) / "part%04d.wav")])
        pieces = sorted(Path(tmp).glob("part*.wav"))
        if r.returncode != 0 or not pieces:
            raise VoiceError("This file has no sound to transcribe")
        segs = []
        for i, piece in enumerate(pieces):
            if (_get(p["id"]) or {}).get("status") != "working":
                return
            res = stt(str(piece))
            if isinstance(res, dict):
                if not res.get("success", True):
                    raise VoiceError(str(res.get("error") or "Speech to text failed")[:200])
                res = res.get("transcript")
            start = i * SEGMENT
            segs.append({"start": float(start), "end": float(min(total or start + SEGMENT, start + SEGMENT)), "text": " ".join(str(res or "").split())})
            _update(p["id"], progress={"done": i + 1, "total": len(pieces)})
    p = {**p, "segments": segs}
    _write_transcript(p)
    _update(p["id"], status="done", error="", segments=segs, duration=total, video=_has_video(src),
            outputs=[{"file": "transcript.srt", "title": "Captions (SRT)"}, {"file": "transcript.txt", "title": "Text"}])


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
        {"narration": _render_narration, "transcript": _render_transcript, "dub": _render_dub}[p["kind"]](p)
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
            "profile", "unsupported", "language", "source_project", "source_name", "duration", "video", "exports")
    return {k: p[k] for k in keep if k in p}


def state() -> dict:
    with _lock:
        db = _load()
    return {"profiles": db["profiles"], "favourites": db["favourites"], "projects": [summary(p) for p in db["projects"]],
            "ffmpeg": has_ffmpeg(), "speech": bool(_hooks.get("speak")), "stt": bool(_hooks.get("stt")),
            "moods": sorted(MOODS), "pauses": sorted(TAG_PAUSE)}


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

def handle(body, speak=None, voices=None, stt=None, llm=None) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    _hooks.update(speak=speak, stt=stt, llm=llm)
    op = body.get("op")
    try:
        if op == "state":
            return state(), 200
        if op == "voices":
            return {"voices": voice_list(voices, bool(body.get("refresh")))}, 200
        if op == "project":
            return {"project": project(body.get("id"))}, 200
        if op == "preview":
            if not speak:
                raise VoiceError("No speech engine on this server")
            with _lock:
                prof = next((x for x in _load()["profiles"] if x["id"] == body.get("profile")), None)
            voice = prof["voice"] if prof else _check_voice(body.get("voice"))
            rate = prof["rate"] if prof else _int(body.get("rate"), -50, 100, "Speed")
            pitch = prof["pitch"] if prof else _int(body.get("pitch"), -50, 50, "Pitch")
            text = " ".join(str(body.get("text") or "Hello! This is how I sound. I can read your stories, scripts and notes.").split())[:300]
            audio = speak(text, voice, _rate(rate), _pitch(pitch))
            pdir = _dir("previews")
            pdir.mkdir(parents=True, exist_ok=True)
            for old in sorted(pdir.glob("*.mp3"), key=lambda f: f.stat().st_mtime)[:-20]:
                old.unlink(missing_ok=True)
            name = f"{_key(voice, rate, pitch, text)}.mp3"
            (pdir / name).write_bytes(audio or b"")
            return {"file": name}, 200
        with _lock:
            db = _load()
            extra = {}
            if op == "profile_save":
                extra["profile"] = profile_save(db, body.get("profile"))
            elif op == "profile_delete":
                prof = _find(db["profiles"], body.get("id"), "voice profile")
                db["profiles"] = [x for x in db["profiles"] if x["id"] != prof["id"]]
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
                p = _new_project(db, "transcript", name.rsplit(".", 1)[0][:120])
                p.update(status="uploading", source=f"source.{ext}", source_name=name, size=size, received=0)
                _dir(p["id"]).mkdir(parents=True, exist_ok=True)
                extra["project"] = summary(p)
            elif op == "upload_done":
                p = _find(db["projects"], body.get("id"), "upload")
                if p.get("status") != "uploading":
                    raise VoiceError("That upload has finished")
                if not (_dir(p["id"]) / p["source"]).is_file():
                    raise VoiceError("Nothing arrived")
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
        if op in ("render", "upload_done", "dub"):
            _kick()
        return {"ok": True, **extra, "state": state()}, 200
    except VoiceError as e:
        return {"error": str(e)}, 400
