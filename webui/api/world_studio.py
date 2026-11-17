"""The studio: AI images and videos from the World (Open Higgsfield · assimilated, coded in as our own code).

POST /api/world/studio {op: status | image | video | gallery | forget}

* status: whether this server can make images and videos. It uses the same backends the agent's image_generate and
  video_generate tools use (FAL, or a provider plugin the owner set up), so the studio works wherever the agent can.
  No key ever reaches the browser.
* image: {prompt, aspect, seed?} makes one image. video: {prompt, aspect, duration?, resolution?} makes one video.
  Each run costs what the owner's backend charges, the same as when the agent makes one.
* gallery: the last runs, newest first, kept in <STATE_DIR>/assimilis-studio.json (200 at most).
* forget: {id} takes one run out of the gallery. The file stays where the backend saved it.

At most two runs go at once, so a double click never pays twice. A local result is shown through /api/media, which
only serves files under the agent's own folders.

Open Higgsfield (wide-trace/open-higgsfield) has no licence file. The studio follows its idea (one prompt bar, each
model's settings, one gallery) in our own code; none of its code is copied (NOTICE.md).
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
import uuid
from pathlib import Path
from urllib.parse import quote

MAX_PROMPT = 2000
MAX_GALLERY = 200
# The World's aspect names -> the image tool's three shapes. Videos take the ratio itself.
IMAGE_SHAPE = {"1:1": "square", "16:9": "landscape", "21:9": "landscape", "4:3": "landscape", "3:2": "landscape",
               "9:16": "portrait", "4:5": "portrait", "3:4": "portrait", "2:3": "portrait",
               "square": "square", "landscape": "landscape", "portrait": "portrait"}
VIDEO_RATIOS = ("16:9", "9:16", "1:1", "4:3", "3:4", "21:9")
VIDEO_RESOLUTIONS = ("480p", "720p", "1080p")

_lock = threading.Lock()
_runs = threading.BoundedSemaphore(2)


class StudioError(Exception):
    pass


def _state_file() -> Path:
    override = os.environ.get("ASSIMILIS_STUDIO_DIR")
    if override:
        return Path(override) / "assimilis-studio.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-studio.json"


def _read_gallery() -> list:
    try:
        data = json.loads(_state_file().read_text(encoding="utf-8"))
        return [r for r in data.get("runs", []) if isinstance(r, dict) and r.get("id")] if isinstance(data, dict) else []
    except (OSError, ValueError):
        return []


def _write_gallery(runs: list) -> None:
    f = _state_file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps({"runs": runs[:MAX_GALLERY]}, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _tools():
    """The agent's own image and video tools (Hermes), imported only when used."""
    from tools import image_generation_tool as images  # noqa: WPS433
    try:
        from tools import video_generation_tool as videos  # noqa: WPS433
    except Exception:  # pragma: no cover - a build without video generation
        videos = None
    return images, videos


def browser_url(where: str) -> str:
    """A link the World can show: a web address as it is, a file on this server through /api/media."""
    w = str(where or "").strip()
    if re.match(r"^https://", w):
        return w
    if w.startswith("/") or re.match(r"^[A-Za-z]:[\\/]", w):
        return "api/media?path=" + quote(w, safe="")
    return ""


def _clean_prompt(raw) -> str:
    p = re.sub(r"\s+", " ", str(raw or "")).strip()
    if not p:
        raise StudioError("Say what to make")
    return p[:MAX_PROMPT]


def status() -> dict:
    try:
        images, videos = _tools()
    except Exception as e:  # the agent runtime isn't importable here
        return {"image": False, "video": False, "why": f"The agent's tools aren't available on this server ({type(e).__name__})"}
    out = {"image": False, "video": False, "why": ""}
    try:
        out["image"] = bool(images.check_image_generation_requirements())
    except Exception:
        out["image"] = False
    try:
        out["video"] = bool(videos and videos.check_video_generation_requirements())
    except Exception:
        out["video"] = False
    if not out["image"]:
        try:
            out["why"] = str(images._build_no_backend_setup_message())[:600]
        except Exception:
            out["why"] = "No image model is set up on this server. Set one up for the agent (FAL, or a provider plugin)."
    return out


def _record(run: dict) -> dict:
    with _lock:
        runs = _read_gallery()
        runs.insert(0, run)
        _write_gallery(runs)
    return run


def _run(kind: str, fn, prompt: str, extra: dict) -> dict:
    if not _runs.acquire(blocking=False):
        raise StudioError("Two runs are going already. Wait for one to finish.")
    t0 = time.time()
    try:
        raw = fn()
    finally:
        _runs.release()
    try:
        res = json.loads(raw) if isinstance(raw, str) else (raw or {})
    except ValueError:
        res = {}
    if not isinstance(res, dict) or not res.get("success"):
        why = (res.get("error") if isinstance(res, dict) else "") or "The backend didn't make it"
        raise StudioError(str(why)[:400])
    where = res.get(kind) or ""
    if kind == "image" and isinstance(res.get("host_image"), str):
        where = res["host_image"]
    url = browser_url(where)
    if not url:
        raise StudioError("The backend answered, but without a file or link")
    run = {"id": "run-" + uuid.uuid4().hex[:12], "kind": kind, "prompt": prompt, "url": url,
           "model": str(res.get("model") or "")[:120], "at": int(time.time()), "ms": int((time.time() - t0) * 1000)}
    run.update(extra)
    return _record(run)


def make_image(body: dict) -> dict:
    prompt = _clean_prompt(body.get("prompt"))
    aspect = str(body.get("aspect") or "1:1").strip().lower()
    shape = IMAGE_SHAPE.get(aspect)
    if not shape:
        raise StudioError("Choose 1:1, 16:9, 9:16 or 4:5")
    seed = body.get("seed")
    seed = int(seed) if isinstance(seed, (int, float)) and 0 <= int(seed) < 2 ** 31 else None
    images, _ = _tools()
    return _run("image", lambda: images.image_generate_tool(prompt=prompt, aspect_ratio=shape, seed=seed),
                prompt, {"aspect": aspect})


def make_video(body: dict) -> dict:
    prompt = _clean_prompt(body.get("prompt"))
    aspect = str(body.get("aspect") or "16:9").strip()
    if aspect not in VIDEO_RATIOS:
        raise StudioError("Choose 16:9, 9:16, 1:1, 4:3, 3:4 or 21:9")
    resolution = str(body.get("resolution") or "720p").strip()
    if resolution not in VIDEO_RESOLUTIONS:
        raise StudioError("Choose 480p, 720p or 1080p")
    duration = body.get("duration")
    duration = int(duration) if isinstance(duration, (int, float)) and 1 <= int(duration) <= 20 else None
    _, videos = _tools()
    if videos is None:
        raise StudioError("Video generation isn't part of this server")
    args = {"prompt": prompt, "aspect_ratio": aspect, "resolution": resolution}
    if duration:
        args["duration"] = duration
    return _run("video", lambda: videos._handle_video_generate(args), prompt,
                {"aspect": aspect, "resolution": resolution, "duration": duration or 0})


def gallery(limit=60) -> dict:
    try:
        n = max(1, min(MAX_GALLERY, int(limit)))
    except (TypeError, ValueError):
        n = 60
    return {"runs": _read_gallery()[:n]}


def forget(run_id) -> dict:
    rid = str(run_id or "")
    with _lock:
        runs = _read_gallery()
        kept = [r for r in runs if r.get("id") != rid]
        if len(kept) == len(runs):
            raise StudioError("That run isn't in the gallery")
        _write_gallery(kept)
    return {"ok": True}


def handle(body) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    try:
        if op == "status":
            return status(), 200
        if op == "image":
            return {"ok": True, "run": make_image(body)}, 200
        if op == "video":
            return {"ok": True, "run": make_video(body)}, 200
        if op == "gallery":
            return gallery(body.get("limit", 60)), 200
        if op == "forget":
            return forget(body.get("id")), 200
    except StudioError as e:
        return {"error": str(e)}, 400
    except ImportError:
        return {"error": "The agent's image and video tools aren't available on this server"}, 400
    return {"error": "Unknown op"}, 400
