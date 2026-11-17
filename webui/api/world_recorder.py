"""The recorder in the World (Cap · assimilated). Our own code: Cap is AGPL-3.0, so none of its code is copied.

The owner records the screen, the camera, or both, in the World (the browser does the recording). Each recording
gets a watch page with its own secret link, like a Loom.

Owner side
* POST /api/world/recorder {op: state | new | finish | update | new_link | delete | delete_comment | folders |
  transcribe | ai | export | forget_export}
* POST /api/world/recorder/chunk?id=<id>&seq=<n>, with the raw bytes. Instant mode sends a piece every 2 seconds
  while recording, so the link works the moment recording stops. Studio mode sends the pieces after editing.
* GET /api/world/recorder/<file|poster|vtt|mp4|gif>/<id> plays or downloads a recording (seeking works: Range).
* Edits: trim, cuts, crop, a background with padding, zooms. Trim and cuts apply while playing. Crop, background
  and zooms apply when the owner exports an MP4 (ffmpeg). A current MP4 export is what the watch page then plays.
* Captions: the audio goes to the server's own speech to text in 15-second pieces, which become WebVTT captions.
  A model writes a title, a summary and chapters from them.

Public side, /api/public/watch/<token> (nginx: /v/<token>, rate limited, no cookies forwarded)
* GET shows the watch page: the video with captions, chapters, the summary, reactions and comments. ?embed=1 is a
  bare player that other sites may frame. A password, when set, is asked first; the page then carries a key that
  lasts six hours.
* POST adds a comment or a reaction, checks the password, or (from the page's own script) says how far a viewer got.
* Views are counted, and viewers are told apart by a salted hash of their address and browser. No address is kept.

ffmpeg is optional. Without it, recordings still record, share and play; the exports, captions and the fixed
duration of browser recordings need it (the card says so).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import html
import json
import os
import re
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from pathlib import Path
from urllib.parse import parse_qs, urlencode

ID = re.compile(r"^rec-[a-f0-9]{12}$")
TOKEN = re.compile(r"^[A-Za-z0-9_-]{20,64}$")
VIEWER = re.compile(r"^[A-Za-z0-9]{8,32}$")
KINDS = {"video/webm": ("video", "webm"), "video/mp4": ("video", "mp4"), "image/png": ("shot", "png"),
         "image/jpeg": ("shot", "jpg")}
MIMES = {"webm": "video/webm", "mp4": "video/mp4", "png": "image/png", "jpg": "image/jpeg",
         "gif": "image/gif", "vtt": "text/vtt; charset=utf-8"}
MAX_CHUNK = 8 * 1024 * 1024
MAX_ITEMS = 500
MAX_COMMENTS = 500
MAX_NEW_PUBLIC_PER_DAY = 1000      # comments and reactions, all videos together
MAX_WATCHERS = 5000
MAX_FOLDERS = 50
REACTIONS = ("👍", "❤️", "😂", "😮", "🎉", "👀")
# Export backgrounds: the brand's navy and green, and plain ones (ffmpeg colours, not CSS).
BACKGROUNDS = {"navy": "0x171b26", "green": "0x3d8c6e", "white": "0xf6f7f9", "black": "0x000000", "magenta": "0xe61478"}
SEGMENT = 15                        # seconds of audio per speech-to-text piece
KEY_HOURS = 6
GIF_SECONDS = 30

_lock = threading.Lock()
_ffmpeg_slot = threading.Semaphore(1)


class RecorderError(Exception):
    pass


def _mb(env, default):
    try:
        return max(1, int(os.environ.get(env, default))) * 1024 * 1024
    except ValueError:
        return default * 1024 * 1024


def max_video_bytes() -> int:
    return _mb("ASSIMILIS_RECORDER_MAX_MB", 2048)


def max_total_bytes() -> int:
    return _mb("ASSIMILIS_RECORDER_TOTAL_MB", 20480)


# --- Storage -----------------------------------------------------------------------------------------------------

def _dir() -> Path:
    override = os.environ.get("ASSIMILIS_RECORDER_DIR")
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-recorder"


def _load() -> dict:
    try:
        data = json.loads((_dir() / "index.json").read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("videos"), dict):
            data.setdefault("folders", [])
            data.setdefault("day", {})
            return data
    except (OSError, ValueError):
        pass
    return {"videos": {}, "folders": [], "day": {}, "salt": secrets.token_hex(16), "key": secrets.token_hex(32)}


def _save(data: dict) -> None:
    d = _dir()
    d.mkdir(parents=True, exist_ok=True)
    tmp = d / "index.json.tmp"
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, d / "index.json")


def _path(vid: str, what: str) -> Path:
    if not ID.match(vid or ""):
        raise RecorderError("No such recording")
    return _dir() / f"{vid}.{what}"


def _file_of(v: dict) -> Path:
    return _path(v["id"], v["ext"])


def _text(v, n) -> str:
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(v if v is not None else "")).strip()[:n]


def _num(v, lo, hi, default):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return default
    if x != x:  # NaN
        return default
    return max(lo, min(hi, x))


def _used(data) -> int:
    total = 0
    for v in data["videos"].values():
        total += int(v.get("bytes") or 0)
        total += sum(int(e.get("bytes") or 0) for e in (v.get("exports") or {}).values())
    return total


def has_ffmpeg() -> bool:
    return bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


def _today() -> str:
    return time.strftime("%Y-%m-%d", time.gmtime())


# --- Edits -------------------------------------------------------------------------------------------------------

def clean_edits(raw, duration: float) -> dict:
    """Trim, cuts, crop, background and zooms, all checked against the recording's length."""
    raw = raw if isinstance(raw, dict) else {}
    dur = max(0.0, float(duration or 0))
    top = dur if dur > 0 else 86400.0
    out: dict = {}
    t = raw.get("trim")
    if isinstance(t, (list, tuple)) and len(t) == 2:
        a, b = _num(t[0], 0, top, 0), _num(t[1], 0, top, top)
        if b - a >= 0.5 and (a > 0 or b < top):
            out["trim"] = [round(a, 2), round(b, 2)]
    cuts = []
    for c in (raw.get("cuts") or [])[:50]:
        if isinstance(c, (list, tuple)) and len(c) == 2:
            a, b = sorted((_num(c[0], 0, top, 0), _num(c[1], 0, top, 0)))
            if b - a >= 0.1:
                cuts.append([round(a, 2), round(b, 2)])
    if cuts:
        out["cuts"] = sorted(cuts)
    c = raw.get("crop")
    if isinstance(c, (list, tuple)) and len(c) == 4:
        x, y = _num(c[0], 0, 0.9, 0), _num(c[1], 0, 0.9, 0)
        w, h = _num(c[2], 0.1, 1 - x, 1 - x), _num(c[3], 0.1, 1 - y, 1 - y)
        if (x, y, w, h) != (0, 0, 1, 1):
            out["crop"] = [round(x, 4), round(y, 4), round(w, 4), round(h, 4)]
    bg = raw.get("bg")
    if isinstance(bg, dict) and bg.get("colour") in BACKGROUNDS:
        pad = _num(bg.get("pad"), 0, 0.3, 0.08)
        if pad > 0:
            out["bg"] = {"colour": bg["colour"], "pad": round(pad, 3)}
    zooms = []
    for z in (raw.get("zooms") or [])[:30]:
        if not isinstance(z, dict):
            continue
        at = z.get("at")
        if not (isinstance(at, (list, tuple)) and len(at) == 2):
            continue
        a, b = sorted((_num(at[0], 0, top, 0), _num(at[1], 0, top, 0)))
        if b - a < 0.3:
            continue
        zooms.append({"at": [round(a, 2), round(b, 2)], "z": round(_num(z.get("z"), 1.1, 4, 2), 2),
                      "x": round(_num(z.get("x"), 0, 1, 0.5), 3), "y": round(_num(z.get("y"), 0, 1, 0.5), 3)})
    if zooms:
        out["zooms"] = sorted(zooms, key=lambda z: z["at"][0])
    return out


def keep_segments(edits: dict, duration: float) -> list:
    """The parts of the recording that play: the trim, less the cuts."""
    dur = float(duration or 0)
    a, b = (edits.get("trim") or [0.0, dur if dur > 0 else 0.0])
    if b <= 0:
        return []
    segs = [[a, b]]
    for ca, cb in edits.get("cuts") or []:
        nxt = []
        for sa, sb in segs:
            if cb <= sa or ca >= sb:
                nxt.append([sa, sb])
                continue
            if ca > sa:
                nxt.append([sa, ca])
            if cb < sb:
                nxt.append([cb, sb])
        segs = nxt
    return [[round(x, 3), round(y, 3)] for x, y in segs if y - x >= 0.05]


def out_time(t: float, segs: list) -> float | None:
    """Where an original moment lands after the cuts (None when it was cut)."""
    passed = 0.0
    for a, b in segs:
        if a <= t <= b:
            return passed + (t - a)
        passed += b - a
    return None


def edits_key(edits: dict) -> str:
    return hashlib.sha256(json.dumps(edits, sort_keys=True).encode()).hexdigest()[:16]


def _even(n) -> int:
    n = int(n)
    return max(2, n - (n % 2))


def export_filters(edits: dict, duration: float, size: tuple, has_audio: bool, fmt: str) -> tuple[str, list]:
    """The ffmpeg filter graph for an export, and the output maps."""
    w, h = size
    has_audio = has_audio and fmt != "gif"          # a GIF has no sound, and an unused audio branch is an error
    segs = keep_segments(edits, duration) or [[0.0, float(duration or 0)]]
    parts, ins = [], []
    for i, (a, b) in enumerate(segs):
        parts.append(f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS[v{i}]")
        ins.append(f"[v{i}]")
        if has_audio:
            parts.append(f"[0:a]atrim=start={a:.3f}:end={b:.3f},asetpts=PTS-STARTPTS[a{i}]")
            ins.append(f"[a{i}]")
    n = len(segs)
    parts.append("".join(ins) + f"concat=n={n}:v=1:a={1 if has_audio else 0}[vc]" + ("[ac]" if has_audio else ""))
    chain = []
    cw, ch = _even(w), _even(h)
    crop = edits.get("crop")
    if crop:
        x, y, cwf, chf = crop
        cw, ch = _even(w * cwf), _even(h * chf)
        chain.append(f"crop={cw}:{ch}:{int(w * x)}:{int(h * y)}")
    zooms = []
    for z in edits.get("zooms") or []:
        a, b = out_time(z["at"][0], segs), out_time(z["at"][1], segs)
        if a is not None and b is not None and b > a:
            zooms.append((a, b, z))
    if zooms:
        zexpr, xexpr, yexpr = "1", "0.5", "0.5"
        for a, b, z in reversed(zooms):
            cond = f"between(it,{a:.3f},{b:.3f})"
            zexpr = f"if({cond},{z['z']},{zexpr})"
            xexpr = f"if({cond},{z['x']},{xexpr})"
            yexpr = f"if({cond},{z['y']},{yexpr})"
        chain.append(f"zoompan=z='{zexpr}':x='(iw-iw/zoom)*{xexpr}':y='(ih-ih/zoom)*{yexpr}':d=1:s={cw}x{ch}:fps=30,setpts=N/30/TB")
    bg = edits.get("bg")
    if bg:
        pw, ph = _even(cw * (1 + 2 * bg["pad"])), _even(ch * (1 + 2 * bg["pad"]))
        chain.append(f"pad={pw}:{ph}:(ow-iw)/2:(oh-ih)/2:color={BACKGROUNDS[bg['colour']]}")
    if fmt == "gif":
        chain.append("fps=10,scale='min(640,iw)':-2:flags=lanczos,split[g1][g2];[g1]palettegen=stats_mode=diff[p];"
                     "[g2][p]paletteuse=dither=bayer")
        parts.append("[vc]" + ",".join(chain) + "[vo]")
        return ";".join(parts), ["-map", "[vo]"]
    chain.append("scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p")
    parts.append("[vc]" + ",".join(chain) + "[vo]")
    return ";".join(parts), ["-map", "[vo]"] + (["-map", "[ac]"] if has_audio else [])


# --- ffmpeg ------------------------------------------------------------------------------------------------------

def _run(args: list, timeout: int = 1800) -> subprocess.CompletedProcess:
    return subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, timeout=timeout, check=False)


def _last_line(err: bytes | None) -> str:
    lines = [x for x in (err or b"").decode("utf-8", "replace").splitlines() if x.strip()]
    return lines[-1].strip()[:200] if lines else ""


def probe(path: Path) -> dict:
    r = _run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height",
              "-of", "json", str(path)], timeout=60)
    try:
        info = json.loads(r.stdout or b"{}")
    except ValueError:
        info = {}
    streams = info.get("streams") or []
    vs = next((s for s in streams if s.get("codec_type") == "video"), {})
    try:
        dur = float((info.get("format") or {}).get("duration") or 0)
    except ValueError:
        dur = 0.0
    return {"duration": dur, "width": int(vs.get("width") or 0), "height": int(vs.get("height") or 0),
            "audio": any(s.get("codec_type") == "audio" for s in streams)}


def _remux(v: dict) -> None:
    """Browser recordings have no length or seek index; a copy through ffmpeg adds both."""
    src = _file_of(v)
    tmp = src.with_name(src.name + ".fix." + v["ext"])
    extra = ["-movflags", "+faststart"] if v["ext"] == "mp4" else []
    r = _run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-c", "copy", *extra, str(tmp)])
    if r.returncode == 0 and tmp.exists() and tmp.stat().st_size > 0:
        os.replace(tmp, src)
    else:
        tmp.unlink(missing_ok=True)


def _poster_from(v: dict, at: float) -> None:
    out = _path(v["id"], "poster.jpg")
    _run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{max(0.0, at):.2f}", "-i", str(_file_of(v)),
          "-frames:v", "1", "-vf", "scale='min(640,iw)':-2", str(out)], timeout=120)


def _set(vid: str, **fields) -> dict | None:
    with _lock:
        data = _load()
        v = data["videos"].get(vid)
        if not v:
            return None
        for k, val in fields.items():
            if k == "job":
                name, status = val
                v.setdefault("jobs", {})[name] = status
            else:
                v[k] = val
        _save(data)
        return v


def _finish_job(vid: str) -> None:
    with _lock:
        v = _load()["videos"].get(vid)
    if not v:
        return
    try:
        with _ffmpeg_slot:
            if v["kind"] == "video":
                _remux(v)
                info = probe(_file_of(v))
                fields = {"width": info["width"], "height": info["height"], "audio": info["audio"]}
                if info["duration"] > 0:
                    fields["duration"] = round(info["duration"], 2)
                if not _path(vid, "poster.jpg").exists():
                    _poster_from(v, min(1.0, (fields.get("duration") or v.get("duration") or 0) / 2))
                fields["bytes"] = _file_of(v).stat().st_size
                _set(vid, state="ready", job=("finish", "done"), **fields)
                return
    except Exception as e:  # keep the recording playable whatever went wrong
        _set(vid, state="ready", job=("finish", f"error: {type(e).__name__}"))
        return
    _set(vid, state="ready", job=("finish", "done"))


def _cues_from(texts: list, duration: float) -> list:
    """One speech-to-text piece per SEGMENT seconds, split into short captions spread over the piece."""
    cues = []
    for i, text in enumerate(texts):
        words = str(text or "").split()
        if not words:
            continue
        start = i * SEGMENT
        end = min((i + 1) * SEGMENT, duration) if duration else (i + 1) * SEGMENT
        if end <= start:
            end = start + SEGMENT
        groups = [words[j:j + 12] for j in range(0, len(words), 12)]
        step = (end - start) / len(groups)
        for g, ws in enumerate(groups):
            cues.append({"start": round(start + g * step, 2), "end": round(start + (g + 1) * step, 2),
                         "text": " ".join(ws)})
    return cues


def _stamp(t: float, vtt=True) -> str:
    t = max(0.0, float(t))
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:06.3f}" if vtt else f"{int(m) + 60 * int(h)}:{int(s):02d}"


def vtt(cues: list, segs: list | None = None) -> str:
    """WebVTT captions; with segs, moved onto the cut version's timeline (cut lines are dropped)."""
    lines = ["WEBVTT", ""]
    for c in cues:
        a, b = c["start"], c["end"]
        if segs is not None:
            a2, b2 = out_time(a, segs), out_time(b, segs)
            if a2 is None and b2 is None:
                continue
            a = a2 if a2 is not None else (b2 - (b - a) if b2 is not None else 0)
            b = b2 if b2 is not None else a + (c["end"] - c["start"])
        text = str(c["text"]).replace("-->", "→")
        lines += [f"{_stamp(a)} --> {_stamp(max(b, a + 0.2))}", text, ""]
    return "\n".join(lines)


def _transcribe_job(vid: str, stt) -> None:
    with _lock:
        v = _load()["videos"].get(vid)
    if not v:
        return
    try:
        with _ffmpeg_slot, tempfile.TemporaryDirectory(prefix="assimilis-rec-") as tmp:
            r = _run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(_file_of(v)), "-vn", "-ac", "1",
                      "-ar", "16000", "-f", "segment", "-segment_time", str(SEGMENT), "-c:a", "pcm_s16le",
                      str(Path(tmp) / "part%04d.wav")])
            pieces = sorted(Path(tmp).glob("part*.wav"))
            if r.returncode != 0 or not pieces:
                raise RecorderError("This recording has no sound to caption")
            texts = []
            for p in pieces:
                res = stt(str(p))
                if isinstance(res, dict):
                    if not res.get("success", True):
                        raise RecorderError(str(res.get("error") or "Speech to text failed")[:200])
                    res = res.get("transcript")
                texts.append(str(res or "").strip())
        cues = _cues_from(texts, float(v.get("duration") or 0))
        _path(vid, "vtt").write_text(vtt(cues), encoding="utf-8")
        _set(vid, transcript=cues, job=("transcribe", "done"))
    except RecorderError as e:
        _set(vid, job=("transcribe", f"error: {e}"))
    except Exception as e:
        _set(vid, job=("transcribe", f"error: {type(e).__name__}"))


AI_SYSTEM = ("You name and summarise screen recordings from their captions. Answer with JSON only: "
             '{"title": "...", "summary": "...", "chapters": [{"at": seconds, "title": "..."}]}. '
             "The title is under 80 characters. The summary is 2 to 4 plain sentences. Chapters start at 0, are in "
             "order, and only mark real changes of topic (at most 12).")


def parse_ai(text: str, duration: float) -> dict:
    m = re.search(r"\{.*\}", str(text or ""), re.S)
    if not m:
        raise RecorderError("The model's answer had no title or summary")
    try:
        raw = json.loads(m.group(0))
    except ValueError:
        raise RecorderError("The model's answer wasn't readable")
    top = float(duration or 0) or 86400.0
    chapters, seen = [], set()
    for c in (raw.get("chapters") or [])[:12]:
        if not isinstance(c, dict):
            continue
        at = round(_num(c.get("at"), 0, top, -1), 1)
        title = _text(c.get("title"), 80)
        if at < 0 or not title or at in seen:
            continue
        seen.add(at)
        chapters.append({"at": at, "title": title})
    chapters.sort(key=lambda c: c["at"])
    out = {"title": _text(raw.get("title"), 100), "summary": _text(raw.get("summary"), 1500), "chapters": chapters}
    if not out["title"] and not out["summary"]:
        raise RecorderError("The model's answer had no title or summary")
    return out


def _ai_job(vid: str, llm) -> None:
    with _lock:
        v = _load()["videos"].get(vid)
    if not v:
        return
    try:
        lines = [f"[{_stamp(c['start'], vtt=False)}] {c['text']}" for c in v.get("transcript") or []]
        text = "\n".join(lines)[:12000]
        answer = llm(AI_SYSTEM, f"The recording is {round(float(v.get('duration') or 0))} seconds long. Captions:\n{text}")
        _set(vid, ai=parse_ai(answer, float(v.get("duration") or 0)), job=("ai", "done"))
    except RecorderError as e:
        _set(vid, job=("ai", f"error: {e}"))
    except Exception as e:
        _set(vid, job=("ai", f"error: {type(e).__name__}"))


def _export_job(vid: str, fmt: str) -> None:
    with _lock:
        v = _load()["videos"].get(vid)
    if not v:
        return
    out = _path(vid, f"export.{fmt}")
    tmp = out.with_name(out.name + ".part." + fmt)
    edits = v.get("edits") or {}
    try:
        with _ffmpeg_slot:
            info = probe(_file_of(v))
            if not info["width"]:
                raise RecorderError("ffmpeg can't read this recording")
            graph, maps = export_filters(edits, info["duration"] or float(v.get("duration") or 0),
                                         (info["width"], info["height"]), info["audio"], fmt)
            codec = (["-t", str(GIF_SECONDS), "-loop", "0"] if fmt == "gif" else
                     ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-movflags", "+faststart"]
                     + (["-c:a", "aac", "-b:a", "128k"] if info["audio"] else []))
            r = _run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(_file_of(v)),
                      "-filter_complex", graph, *maps, *codec, str(tmp)])
            if r.returncode != 0 or not tmp.exists():
                raise RecorderError(_last_line(r.stderr) or "ffmpeg failed")
            os.replace(tmp, out)
        exp = {"bytes": out.stat().st_size, "made": int(time.time()), "edits": edits_key(edits)}
        with _lock:
            data = _load()
            v2 = data["videos"].get(vid)
            if v2:
                v2.setdefault("exports", {})[fmt] = exp
                v2.setdefault("jobs", {})[f"export_{fmt}"] = "done"
                _save(data)
    except RecorderError as e:
        tmp.unlink(missing_ok=True)
        _set(vid, job=(f"export_{fmt}", f"error: {e}"))
    except Exception as e:
        tmp.unlink(missing_ok=True)
        _set(vid, job=(f"export_{fmt}", f"error: {type(e).__name__}"))


def _start(target, args, sync: bool) -> None:
    if sync:
        target(*args)
    else:
        threading.Thread(target=target, args=args, daemon=True, name="assimilis-recorder").start()


# --- Owner side --------------------------------------------------------------------------------------------------

def _hash_pw(pw: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pw.encode("utf-8"), bytes.fromhex(salt), 200_000).hex()


def _export_current(v: dict, fmt: str) -> bool:
    e = (v.get("exports") or {}).get(fmt)
    return bool(e) and e.get("edits") == edits_key(v.get("edits") or {}) and _path(v["id"], f"export.{fmt}").exists()


def _stats(v: dict) -> dict:
    st = v.get("stats") or {}
    dur = float(v.get("duration") or 0)
    watched = list((st.get("watch") or {}).values())
    done = round(100 * sum(min(1.0, s / dur) for s in watched) / len(watched)) if watched and dur else None
    return {"views": int(st.get("views") or 0), "viewers": len(st.get("seen") or []), "watched_pct": done,
            "watchers": len(watched)}


def owner_view(v: dict) -> dict:
    out = {k: v.get(k) for k in ("id", "kind", "title", "description", "folder", "created", "mime", "ext", "bytes",
                                  "duration", "state", "token", "public", "comments_on", "downloads", "edits",
                                  "transcript", "ai", "reactions", "jobs", "width", "height", "audio")}
    out["has_password"] = bool(v.get("password"))
    out["has_poster"] = _path(v["id"], "poster.jpg").exists()
    out["exports"] = {f: dict(e, current=_export_current(v, f)) for f, e in (v.get("exports") or {}).items()}
    out["comments"] = [{k: c.get(k) for k in ("id", "name", "text", "at", "created")} for c in v.get("comments") or []]
    out["stats"] = _stats(v)
    return out


def state() -> dict:
    with _lock:
        data = _load()
    vids = sorted(data["videos"].values(), key=lambda v: v.get("created") or 0, reverse=True)
    return {"videos": [owner_view(v) for v in vids], "folders": data["folders"], "ffmpeg": has_ffmpeg(),
            "used": _used(data), "max_total": max_total_bytes(), "max_video": max_video_bytes(),
            "reactions": list(REACTIONS), "backgrounds": list(BACKGROUNDS)}


def _new(body: dict) -> dict:
    mime = str(body.get("mime") or "").split(";")[0].strip().lower()
    if mime not in KINDS:
        raise RecorderError("This browser records in a format the recorder doesn't keep (WebM, MP4, PNG or JPEG)")
    kind, ext = KINDS[mime]
    with _lock:
        data = _load()
        if len(data["videos"]) >= MAX_ITEMS:
            raise RecorderError(f"The library is full ({MAX_ITEMS} recordings). Delete some first.")
        if _used(data) >= max_total_bytes():
            raise RecorderError("The recordings use all the space set aside for them. Delete some first.")
        vid = "rec-" + uuid.uuid4().hex[:12]
        folder = _text(body.get("folder"), 60)
        v = {"id": vid, "kind": kind, "mime": mime, "ext": ext, "created": int(time.time()),
             "title": _text(body.get("title"), 120) or ("Screenshot " if kind == "shot" else "Recording ")
             + time.strftime("%d %b %Y %H:%M", time.localtime()),
             "description": "", "folder": folder if folder in data["folders"] else "", "bytes": 0, "duration": 0,
             "state": "recording", "next_seq": 0, "token": secrets.token_urlsafe(18), "public": True,
             "comments_on": True, "downloads": False, "edits": {}, "reactions": {}, "comments": [], "stats": {}}
        data["videos"][vid] = v
        _save(data)
    _path(vid, ext).write_bytes(b"")
    return owner_view(v)


def put_chunk(vid: str, seq, chunk: bytes) -> dict:
    """Add the next piece of a recording. Pieces must come in order; a repeat of the last one is ignored."""
    try:
        seq = int(seq)
    except (TypeError, ValueError):
        raise RecorderError("Bad piece number")
    if len(chunk) > MAX_CHUNK:
        raise RecorderError("That piece is too big")
    with _lock:
        data = _load()
        v = data["videos"].get(vid) if ID.match(vid or "") else None
        if not v:
            raise RecorderError("No such recording")
        if v["state"] != "recording":
            raise RecorderError("This recording is finished")
        if seq == v["next_seq"] - 1:
            return {"ok": True, "next": v["next_seq"], "bytes": v["bytes"]}
        if seq != v["next_seq"]:
            raise RecorderError(f"Piece {seq} came out of order (expected {v['next_seq']})")
        if v["bytes"] + len(chunk) > max_video_bytes():
            raise RecorderError("This recording reached the size limit")
        if _used(data) + len(chunk) > max_total_bytes():
            raise RecorderError("The recordings use all the space set aside for them")
        with open(_file_of(v), "ab") as f:
            f.write(chunk)
        v["next_seq"] += 1
        v["bytes"] += len(chunk)
        _save(data)
        return {"ok": True, "next": v["next_seq"], "bytes": v["bytes"]}


def _poster_bytes(data_url) -> bytes | None:
    m = re.match(r"^data:image/(jpeg|png);base64,([A-Za-z0-9+/=]+)$", str(data_url or ""))
    if not m or len(m.group(2)) > 2_000_000:
        return None
    try:
        raw = base64.b64decode(m.group(2), validate=True)
    except ValueError:
        return None
    if raw[:3] == b"\xff\xd8\xff" or raw[:8] == b"\x89PNG\r\n\x1a\n":
        return raw
    return None


def _finish(body: dict, sync: bool) -> dict:
    vid = str(body.get("id") or "")
    poster = _poster_bytes(body.get("poster"))
    with _lock:
        data = _load()
        v = data["videos"].get(vid) if ID.match(vid) else None
        if not v:
            raise RecorderError("No such recording")
        if v["state"] != "recording":
            return owner_view(v)
        if v["bytes"] <= 0:
            raise RecorderError("Nothing was recorded")
        v["duration"] = round(_num(body.get("duration"), 0, 86400, 0), 2)
        v["state"] = "processing" if (v["kind"] == "video" and has_ffmpeg()) else "ready"
        if v["state"] == "processing":
            v.setdefault("jobs", {})["finish"] = "working"
        _save(data)
    if poster:
        _path(vid, "poster.jpg").write_bytes(poster)
    if v["state"] == "processing":
        _start(_finish_job, (vid,), sync)
    with _lock:
        return owner_view(_load()["videos"][vid])


def _update(body: dict) -> dict:
    vid = str(body.get("id") or "")
    f = body.get("fields") if isinstance(body.get("fields"), dict) else {}
    with _lock:
        data = _load()
        v = data["videos"].get(vid) if ID.match(vid) else None
        if not v:
            raise RecorderError("No such recording")
        if "title" in f:
            v["title"] = _text(f["title"], 120) or v["title"]
        if "description" in f:
            v["description"] = _text(f["description"], 2000)
        if "folder" in f:
            folder = _text(f["folder"], 60)
            v["folder"] = folder if folder in data["folders"] else ""
        for k in ("public", "comments_on", "downloads"):
            if k in f:
                v[k] = bool(f[k])
        if "password" in f:
            pw = str(f["password"] or "")
            if pw:
                if len(pw) < 4 or len(pw) > 200:
                    raise RecorderError("A password is 4 to 200 characters")
                salt = secrets.token_hex(16)
                v["password"] = {"salt": salt, "hash": _hash_pw(pw, salt)}
            else:
                v.pop("password", None)
        if "edits" in f:
            v["edits"] = clean_edits(f["edits"], float(v.get("duration") or 0))
        _save(data)
        return owner_view(v)


def _job(body: dict, name: str, sync: bool, runner, *args) -> dict:
    vid = str(body.get("id") or "")
    with _lock:
        data = _load()
        v = data["videos"].get(vid) if ID.match(vid) else None
        if not v:
            raise RecorderError("No such recording")
        if v["kind"] != "video" or v["state"] != "ready":
            raise RecorderError("Wait until the recording is ready")
        if (v.get("jobs") or {}).get(name) == "working":
            raise RecorderError("That is already running")
        v.setdefault("jobs", {})[name] = "working"
        _save(data)
    _start(runner, (vid, *args), sync)
    with _lock:
        return owner_view(_load()["videos"][vid])


def handle(body, llm=None, stt=None, sync: bool = False) -> tuple[dict, int]:
    """Owner calls from the World. llm(system, user) -> text and stt(path) -> {success, transcript} come from routes."""
    body = body if isinstance(body, dict) else {}
    op = str(body.get("op") or "state")
    try:
        if op == "state":
            return state(), 200
        if op == "new":
            return {"video": _new(body)}, 200
        if op == "finish":
            return {"video": _finish(body, sync)}, 200
        if op == "update":
            return {"video": _update(body)}, 200
        if op == "new_link":
            vid = str(body.get("id") or "")
            with _lock:
                data = _load()
                v = data["videos"].get(vid) if ID.match(vid) else None
                if not v:
                    raise RecorderError("No such recording")
                v["token"] = secrets.token_urlsafe(18)
                _save(data)
                return {"video": owner_view(v)}, 200
        if op == "delete":
            vid = str(body.get("id") or "")
            with _lock:
                data = _load()
                if not ID.match(vid) or vid not in data["videos"]:
                    raise RecorderError("No such recording")
                del data["videos"][vid]
                _save(data)
            for p in _dir().glob(vid + ".*"):
                p.unlink(missing_ok=True)
            return {"ok": True}, 200
        if op == "delete_comment":
            vid, cid = str(body.get("id") or ""), str(body.get("comment") or "")
            with _lock:
                data = _load()
                v = data["videos"].get(vid) if ID.match(vid) else None
                if not v:
                    raise RecorderError("No such recording")
                v["comments"] = [c for c in v.get("comments") or [] if c.get("id") != cid]
                _save(data)
                return {"video": owner_view(v)}, 200
        if op == "folders":
            names = []
            for n in body.get("folders") or []:
                n = _text(n, 60)
                if n and n not in names:
                    names.append(n)
            with _lock:
                data = _load()
                data["folders"] = names[:MAX_FOLDERS]
                for v in data["videos"].values():
                    if v.get("folder") and v["folder"] not in data["folders"]:
                        v["folder"] = ""
                _save(data)
            return state(), 200
        if op in ("transcribe", "ai", "export"):
            if not has_ffmpeg() and op != "ai":
                raise RecorderError("This needs ffmpeg on the server (see the VPS steps)")
            if op == "transcribe":
                if stt is None:
                    raise RecorderError("Speech to text is unavailable on this server")
                return {"video": _job(body, "transcribe", sync, _transcribe_job, stt)}, 200
            if op == "ai":
                if llm is None:
                    raise RecorderError("No model is set up on this server")
                with _lock:
                    v = _load()["videos"].get(str(body.get("id") or ""))
                if not v or not v.get("transcript"):
                    raise RecorderError("Make the captions first: the title, summary and chapters come from them")
                return {"video": _job(body, "ai", sync, _ai_job, llm)}, 200
            fmt = str(body.get("format") or "")
            if fmt not in ("mp4", "gif"):
                raise RecorderError("Export as mp4 or gif")
            return {"video": _job(body, f"export_{fmt}", sync, _export_job, fmt)}, 200
        if op == "forget_export":
            vid, fmt = str(body.get("id") or ""), str(body.get("format") or "")
            if fmt not in ("mp4", "gif"):
                raise RecorderError("Export as mp4 or gif")
            with _lock:
                data = _load()
                v = data["videos"].get(vid) if ID.match(vid) else None
                if not v:
                    raise RecorderError("No such recording")
                (v.get("exports") or {}).pop(fmt, None)
                (v.get("jobs") or {}).pop(f"export_{fmt}", None)
                _save(data)
            _path(vid, f"export.{fmt}").unlink(missing_ok=True)
            with _lock:
                return {"video": owner_view(_load()["videos"][vid])}, 200
        return {"error": "Unknown op"}, 400
    except RecorderError as e:
        return {"error": str(e)}, 400


def owner_file(kind: str, vid: str) -> tuple[Path, str, str | None] | None:
    """(path, type, download name) for the owner's player and downloads."""
    with _lock:
        v = _load()["videos"].get(vid) if ID.match(vid or "") else None
    if not v:
        return None
    if kind == "file":
        p, mime = _file_of(v), v["mime"]
    elif kind == "poster":
        p, mime = _path(vid, "poster.jpg"), "image/jpeg"
    elif kind == "vtt":
        p, mime = _path(vid, "vtt"), MIMES["vtt"]
    elif kind in ("mp4", "gif"):
        p, mime = _path(vid, f"export.{kind}"), MIMES[kind]
    else:
        return None
    if not p.exists():
        return None
    name = re.sub(r"[^A-Za-z0-9 ._-]", "", v.get("title") or "recording").strip()[:80] or "recording"
    return p, mime, (f"{name}.{kind}" if kind in ("mp4", "gif") else None)


# --- Sending files (Range, so the player can seek) ----------------------------------------------------------------

def send_file(handler, path: Path, mime: str, headers: dict | None = None, download: str | None = None) -> bool:
    size = path.stat().st_size
    start, end, status = 0, size - 1, 200
    rng = str(handler.headers.get("Range") or "")
    m = re.match(r"^bytes=(\d*)-(\d*)$", rng.strip())
    if m and (m.group(1) or m.group(2)):
        if m.group(1):
            start = int(m.group(1))
            end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
        else:
            start = max(0, size - int(m.group(2)))
        if start > end or start >= size:
            handler.send_response(416)
            handler.send_header("Content-Range", f"bytes */{size}")
            handler.send_header("Content-Length", "0")
            handler.end_headers()
            return True
        status = 206
    length = end - start + 1 if size else 0
    handler.send_response(status)
    handler.send_header("Content-Type", mime)
    handler.send_header("Accept-Ranges", "bytes")
    handler.send_header("Content-Length", str(length))
    if status == 206:
        handler.send_header("Content-Range", f"bytes {start}-{end}/{size}")
    handler.send_header("Cache-Control", "private, no-cache")
    handler.send_header("X-Content-Type-Options", "nosniff")
    if download:
        handler.send_header("Content-Disposition", f'attachment; filename="{download}"')
    for k, val in (headers or {}).items():
        handler.send_header(k, val)
    handler.end_headers()
    if getattr(handler, "command", "GET") == "HEAD" or not length:
        return True
    try:
        with open(path, "rb") as f:
            f.seek(start)
            left = length
            while left > 0:
                buf = f.read(min(65536, left))
                if not buf:
                    break
                handler.wfile.write(buf)
                left -= len(buf)
    except (BrokenPipeError, ConnectionResetError):
        pass
    return True


# --- Public side -------------------------------------------------------------------------------------------------

E = lambda s: html.escape(str(s if s is not None else ""), quote=True)
STYLE = """:root{color-scheme:light dark;--bg:#f6f7f9;--panel:#fff;--text:#14181f;--muted:#5b6472;--line:#d9dee6;--accent:#2f7a5d}
@media (prefers-color-scheme:dark){:root{--bg:#121820;--panel:#171b26;--text:#e8ecf2;--muted:#9aa4b2;--line:#2a3140;--accent:#6cc39c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:960px;margin:0 auto;padding:24px 16px 48px}h1{font-size:1.5em;margin:0 0 4px}h2{font-size:1.1em;margin:20px 0 8px}
.muted{color:var(--muted)}.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:16px;margin:12px 0}
.stage{background:#000;border-radius:12px;overflow:hidden}video,.stage img{display:block;width:100%;max-height:78vh;background:#000}
button,.btn{display:inline-block;padding:8px 12px;border:1px solid var(--accent);border-radius:8px;color:var(--text);
text-decoration:none;background:transparent;font:inherit;cursor:pointer}button:hover,.btn:hover{background:color-mix(in srgb,var(--accent) 15%,transparent)}
button.go{background:var(--accent);color:var(--bg)}label{display:block;margin:10px 0 4px}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
input,textarea{width:100%;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--text);font:inherit}
.chapters{list-style:none;padding:0;margin:0}.chapters li{margin:4px 0}.chapters button{border-color:var(--line);text-align:left;width:100%}
.comment{border-top:1px solid var(--line);padding:10px 0}.comment b{margin-right:8px}.hp{position:absolute;left:-9999px}
.err{color:#c0392b}@media (prefers-color-scheme:dark){.err{color:#ff8a80}}
body.embed main{max-width:none;padding:0}body.embed .stage{border-radius:0}body.embed video{max-height:100vh}"""

WATCH_JS = r"""(function(){var v=document.getElementById('v');if(!v)return;var E={};try{E=JSON.parse(v.getAttribute('data-edits')||'{}')}catch(e){}
var keep=E.keep||null;function seg(t){for(var i=0;i<keep.length;i++){if(t>=keep[i][0]-0.05&&t<keep[i][1])return i}return -1}
function jump(){if(!keep||!keep.length)return;var t=v.currentTime;if(seg(t)>=0)return;for(var i=0;i<keep.length;i++){if(keep[i][0]>t){v.currentTime=keep[i][0];return}}if(!v.paused){v.pause()}}
if(keep&&keep.length){v.addEventListener('loadedmetadata',function(){if(v.currentTime<keep[0][0])v.currentTime=keep[0][0]});v.addEventListener('timeupdate',jump);v.addEventListener('seeked',jump)}
document.querySelectorAll('[data-at]').forEach(function(b){b.addEventListener('click',function(){v.currentTime=parseFloat(b.getAttribute('data-at'))||0;v.play()})});
var f=document.getElementById('cf');if(f){f.addEventListener('submit',function(){var a=f.querySelector('[name=at]');if(a)a.value=String(Math.round(v.currentTime*10)/10)})}
var w='';try{w=sessionStorage.getItem('aw')||''}catch(e){}if(!/^[A-Za-z0-9]{8,32}$/.test(w)){w=Math.random().toString(36).slice(2,12)+Date.now().toString(36);try{sessionStorage.setItem('aw',w)}catch(e){}}
var most=0,sent=-1,k=v.getAttribute('data-k')||'';v.addEventListener('timeupdate',function(){if(v.currentTime>most)most=v.currentTime});
function beat(){if(most-sent<2||!navigator.sendBeacon)return;sent=most;var p=new URLSearchParams({op:'progress',w:w,s:String(Math.round(most)),k:k});navigator.sendBeacon(location.pathname+location.search,p)}
setInterval(beat,5000);document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden')beat()})})();"""


def csp(nonce: str = "", embed: bool = False) -> str:
    script = f"'nonce-{nonce}'" if nonce else "'none'"
    ancestors = "*" if embed else "'self'"
    return (f"default-src 'none'; style-src 'unsafe-inline'; script-src {script}; media-src 'self'; img-src 'self' data:; "
            f"connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors {ancestors}")


def _page(title: str, body: str, nonce: str = "", embed: bool = False) -> str:
    s = f'<script nonce="{nonce}">{WATCH_JS}</script>' if nonce else ""
    return (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
            f'<meta name="robots" content="noindex"><title>{E(title)}</title><style>{STYLE}</style></head>'
            f'<body{" class=embed" if embed else ""}><main>{body}</main>{s}</body></html>')


def _html(status: int, title: str, body: str, nonce: str = "", embed: bool = False) -> tuple:
    return ("page", status, _page(title, body, nonce, embed), {"Content-Type": "text/html; charset=utf-8",
                                                                 "Content-Security-Policy": csp(nonce, embed)})


def _missing() -> tuple:
    return _html(404, "Not here", '<h1>This recording isn\'t here</h1><p class="muted">The link may have been '
                                  'replaced or switched off by its owner.</p>')


def _by_token(data: dict, token: str) -> dict | None:
    if not TOKEN.match(token or ""):
        return None
    found = None
    for v in data["videos"].values():
        if secrets.compare_digest(str(v.get("token") or ""), token):
            found = v
    if found and found.get("public") and found.get("state") in ("ready", "processing"):
        return found
    return None


def _key(data: dict, v: dict, exp: int) -> str:
    mac = hmac.new(bytes.fromhex(data["key"]), f"{v['id']}:{v['token']}:{exp}".encode(), hashlib.sha256).hexdigest()[:32]
    return f"{exp}.{mac}"


def _key_ok(data: dict, v: dict, k: str) -> bool:
    if not v.get("password"):
        return True
    m = re.match(r"^(\d{9,12})\.([a-f0-9]{32})$", str(k or ""))
    if not m or int(m.group(1)) < time.time():
        return False
    return hmac.compare_digest(_key(data, v, int(m.group(1))), str(k))


def _q(**kw) -> str:
    kw = {a: b for a, b in kw.items() if b not in (None, "")}
    return "?" + urlencode(kw) if kw else "?"


def _password_page(v: dict, error: str = "", embed: bool = False) -> tuple:
    err = f'<p class="err">{E(error)}</p>' if error else ""
    return _html(403 if error else 200, v["title"], f"""<h1>{E(v['title'])}</h1><div class="card"><form method="post">
<input type="hidden" name="op" value="password"><input type="hidden" name="embed" value="{'1' if embed else ''}">
<label for="pw">This recording has a password</label><input id="pw" name="pw" type="password" autocomplete="current-password" required>
{err}<p><button class="go" type="submit">Watch</button></p></form></div>""", embed=embed)


def _show_export(v: dict) -> bool:
    return v["kind"] == "video" and _export_current(v, "mp4")


def _shown_length(v: dict) -> float:
    """The length a viewer sees: the export's, which is the trim less the cuts, when the export is what plays."""
    dur = float(v.get("duration") or 0)
    if not _show_export(v):
        return dur
    return sum(b - a for a, b in keep_segments(v.get("edits") or {}, dur)) or dur


def _watch(data: dict, v: dict, k: str, embed: bool, note: str = "") -> tuple:
    nonce = secrets.token_urlsafe(16)
    kq = {"k": k} if v.get("password") else {}
    title = v["title"]
    if v["kind"] == "shot":
        media = f'<div class="stage"><img src="{E(_q(file=1, **kq))}" alt="{E(title)}"></div>'
    else:
        baked = _show_export(v)
        edits = {} if baked else {"keep": keep_segments(v.get("edits") or {}, float(v.get("duration") or 0))
                                  if (v.get("edits") or {}).get("trim") or (v.get("edits") or {}).get("cuts") else None}
        track = (f'<track kind="captions" srclang="en" label="Captions" src="{E(_q(vtt=1, **kq))}" default>'
                 if v.get("transcript") else "")
        poster = f' poster="{E(_q(poster=1, **kq))}"' if _path(v["id"], "poster.jpg").exists() else ""
        media = (f'<div class="stage"><video id="v" controls playsinline preload="metadata" src="{E(_q(file=1, **kq))}"{poster} '
                 f'data-edits="{E(json.dumps(edits))}" data-k="{E(k)}">{track}</video></div>')
    if embed:
        return _html(200, title, media, nonce, embed=True)
    ai = v.get("ai") or {}
    parts = [f"<h1>{E(title)}</h1>",
             f'<p class="muted">{E(time.strftime("%d %b %Y", time.localtime(v.get("created") or 0)))}'
             + (f" · {E(_stamp(_shown_length(v), vtt=False))}" if v["kind"] == "video" and v.get("duration") else "")
             + "</p>", media]
    if note:
        parts.append(f'<p class="err">{E(note)}</p>')
    if v.get("description"):
        parts.append(f'<p>{E(v["description"])}</p>')
    if ai.get("summary"):
        parts.append(f'<div class="card"><h2>Summary</h2><p>{E(ai["summary"])}</p></div>')
    if ai.get("chapters") and v["kind"] == "video":
        items = "".join(f'<li><button type="button" data-at="{c["at"]}">{E(_stamp(c["at"], vtt=False))} · {E(c["title"])}</button></li>'
                        for c in ai["chapters"])
        parts.append(f'<div class="card"><h2>Chapters</h2><ol class="chapters">{items}</ol></div>')
    counts = v.get("reactions") or {}
    buttons = "".join(f'<button type="submit" name="r" value="{E(r)}" aria-label="React {E(r)}">{E(r)} {int(counts.get(r) or 0)}</button>'
                      for r in REACTIONS)
    parts.append(f'<form method="post" class="row"><input type="hidden" name="op" value="react">'
                 f'<input type="hidden" name="k" value="{E(k)}">{buttons}</form>')
    if v.get("downloads") and v["kind"] == "video" and _export_current(v, "mp4"):
        parts.append(f'<p><a class="btn" href="{E(_q(download=1, **kq))}">Download</a></p>')
    comments = v.get("comments") or []
    if v.get("comments_on") or comments:
        lst = "".join(f'<div class="comment"><b>{E(c["name"])}</b>'
                      + (f'<button type="button" data-at="{c["at"]}">{E(_stamp(c["at"], vtt=False))}</button> '
                         if v["kind"] == "video" and c.get("at") is not None else "")
                      + f'<span class="muted">{E(time.strftime("%d %b %H:%M", time.localtime(c.get("created") or 0)))}</span>'
                      f'<div>{E(c["text"])}</div></div>' for c in comments[-200:])
        form = (f"""<form method="post" id="cf"><input type="hidden" name="op" value="comment"><input type="hidden" name="k" value="{E(k)}">
<input type="hidden" name="at" value=""><div class="hp" aria-hidden="true"><label>Website <input name="website" tabindex="-1" autocomplete="off"></label></div>
<label for="cn">Your name</label><input id="cn" name="name" maxlength="60" required autocomplete="name">
<label for="ct">Comment</label><textarea id="ct" name="text" maxlength="1000" rows="3" required></textarea>
<p class="muted">Your comment is shown to everyone with this link, at the moment of the video you're at.</p>
<p><button class="go" type="submit">Comment</button></p></form>""" if v.get("comments_on") else "")
        parts.append(f'<div class="card" id="comments"><h2>Comments ({len(comments)})</h2>{lst or "<p class=muted>No comments yet.</p>"}{form}</div>')
    parts.append('<p class="muted">Shared from Assimilis. Views are counted; no address is kept.</p>')
    return _html(200, title, "".join(parts), nonce)


def _count_view(data: dict, v: dict, viewer: str) -> None:
    st = v.setdefault("stats", {})
    st["views"] = int(st.get("views") or 0) + 1
    if viewer:
        h = hashlib.sha256((data.get("salt", "") + viewer).encode()).hexdigest()[:16]
        seen = st.setdefault("seen", [])
        if h not in seen and len(seen) < MAX_WATCHERS:
            seen.append(h)


def public_get(token: str, query: dict, viewer: str = "") -> tuple:
    """("page", status, html, headers) or ("file", path, type, headers, download name)."""
    q = {a: (b[0] if isinstance(b, list) else b) for a, b in (query or {}).items()}
    embed = q.get("embed") == "1"
    with _lock:
        data = _load()
        v = _by_token(data, token)
        if not v:
            return _missing()
        k = str(q.get("k") or "")
        if not _key_ok(data, v, k):
            if any(q.get(x) for x in ("file", "poster", "vtt", "download")):
                return _html(403, "Password", "<h1>This recording has a password</h1>")
            return _password_page(v, embed=embed)
        if any(q.get(x) for x in ("file", "poster", "vtt", "download")):
            hdr = {"Content-Security-Policy": "default-src 'none'; sandbox", "Referrer-Policy": "no-referrer"}
            if q.get("poster"):
                p = _path(v["id"], "poster.jpg")
                return ("file", p, "image/jpeg", hdr, None) if p.exists() else _missing()
            if q.get("vtt"):
                cues = v.get("transcript") or []
                if not cues:
                    return _missing()
                segs = keep_segments(v.get("edits") or {}, float(v.get("duration") or 0)) if _show_export(v) else None
                return ("page", 200, vtt(cues, segs), {"Content-Type": MIMES["vtt"], **hdr})
            if q.get("download"):
                if not (v.get("downloads") and _show_export(v)):
                    return _missing()
                name = re.sub(r"[^A-Za-z0-9 ._-]", "", v["title"]).strip()[:80] or "recording"
                return ("file", _path(v["id"], "export.mp4"), "video/mp4", hdr, f"{name}.mp4")
            if _show_export(v):
                return ("file", _path(v["id"], "export.mp4"), "video/mp4", hdr, None)
            return ("file", _file_of(v), v["mime"], hdr, None)
        _count_view(data, v, viewer)
        _save(data)
        return _watch(data, v, k, embed)


def _day_ok(data: dict) -> bool:
    day = data.setdefault("day", {})
    if day.get("date") != _today():
        day.clear()
        day["date"] = _today()
    if int(day.get("n") or 0) >= MAX_NEW_PUBLIC_PER_DAY:
        return False
    day["n"] = int(day.get("n") or 0) + 1
    return True


def _see(k: str, anchor: str = "") -> tuple:
    return ("page", 303, "", {"Location": _q(k=k, seen=1) + anchor, "Content-Type": "text/plain; charset=utf-8"})


def public_post(token: str, raw: bytes, viewer: str = "") -> tuple:
    if len(raw or b"") > 16384:
        return ("page", 413, "Too large", {"Content-Type": "text/plain; charset=utf-8"})
    form = {a: b[0] for a, b in parse_qs((raw or b"").decode("utf-8", "replace"), keep_blank_values=True).items()}
    op = form.get("op") or ""
    with _lock:
        data = _load()
        v = _by_token(data, token)
        if not v:
            return _missing()
        if op == "password":
            pw = form.get("pw") or ""
            p = v.get("password")
            embed = form.get("embed") == "1"
            if not p:
                return _see("")
            if not pw or not hmac.compare_digest(_hash_pw(pw, p["salt"]), p["hash"]):
                return _password_page(v, "That password isn't right", embed=embed)
            k = _key(data, v, int(time.time()) + KEY_HOURS * 3600)
            return ("page", 303, "", {"Location": _q(k=k, embed="1" if embed else ""), "Content-Type": "text/plain; charset=utf-8"})
        k = form.get("k") or ""
        if not _key_ok(data, v, k):
            return _password_page(v, "Type the password first")
        if op == "progress":
            w, dur = form.get("w") or "", float(v.get("duration") or 0)
            if VIEWER.match(w):
                watch = v.setdefault("stats", {}).setdefault("watch", {})
                if w in watch or len(watch) < MAX_WATCHERS:
                    s = _num(form.get("s"), 0, dur or 86400, 0)
                    watch[w] = max(float(watch.get(w) or 0), s)
                    _save(data)
            return ("page", 204, "", {"Content-Type": "text/plain; charset=utf-8"})
        if op == "react":
            r = form.get("r") or ""
            if r not in REACTIONS:
                return _watch(data, v, k, False, "Pick one of the reactions")
            if not _day_ok(data):
                return _watch(data, v, k, False, "Too many reactions today. Try again tomorrow.")
            v.setdefault("reactions", {})[r] = int(v["reactions"].get(r) or 0) + 1
            _save(data)
            return _see(k)
        if op == "comment":
            if form.get("website"):
                return _see(k, "#comments")
            if not v.get("comments_on"):
                return _watch(data, v, k, False, "Comments are off for this recording")
            name, text = _text(form.get("name"), 60), _text(form.get("text"), 1000)
            if not name or not text:
                return _watch(data, v, k, False, "Write your name and a comment")
            if len(v.get("comments") or []) >= MAX_COMMENTS or not _day_ok(data):
                return _watch(data, v, k, False, "No more comments can be added here for now")
            at = _num(form.get("at"), 0, float(v.get("duration") or 0) or 86400, None) if form.get("at") else None
            v.setdefault("comments", []).append({"id": "c-" + uuid.uuid4().hex[:10], "name": name, "text": text,
                                                 "at": at, "created": int(time.time())})
            _save(data)
            return _see(k, "#comments")
        return _watch(data, v, k, False, "That didn't work")
