"""The studio: AI images and videos from the World (Open Higgsfield · assimilated, coded in as our own code).

POST /api/world/studio {op: status | image | video | gallery | forget}

* status: whether this server can make images and videos. It uses the same backends the agent's image_generate and
  video_generate tools use (FAL, or a provider plugin the owner set up), so the studio works wherever the agent can.
  No key ever reaches the browser.
* image: {prompt, aspect, seed?} makes one image. video: {prompt, aspect, duration?, resolution?} makes one video.
  Each run costs what the owner's backend charges, the same as when the agent makes one.
* gallery: the last runs, newest first, kept in <STATE_DIR>/assimilis-studio.json (200 at most).
* forget: {id} or {ids} takes runs out of the gallery. The file stays where the backend saved it.
* start: {kind, prompt, aspect, resolution?, duration?, count 1-4} queues runs in the background and answers at once
  with their jobs; jobs: {ids} says how each is doing (the card asks every 4 s); cancel: {id} stops waiting for one.
  A run can't be stopped at the backend once it is sent, so a canceled run that still finishes goes into the gallery,
  marked late. Failed and refused runs are kept as tiles with the reason and their settings, for a retry.
* favorite: {ids, on} marks runs; favorites are kept past the 200-run cap.

At most two runs go at once, so a double click never pays twice. A local result is shown through /api/media, which
only serves files under the agent's own folders.

* A run can name a model from Open Higgsfield's catalog: {model, settings}. The settings are checked by its own
  parser (api/open_higgsfield, ported from parse-settings.ts), and the model runs through the agent's FAL backend when
  FAL has the same model and version (open_higgsfield.HERE); status lists those as catalog.here. Without a model, a
  run uses the server's one configured model, as before.

* A run can also name a model from Open Generative AI's catalog ({model: "ogai:<id>", settings}): 91 image and 121
  video models that its own MuAPI client runs (api/open_generative_ai), with the owner's MuAPI key from the server's
  MUAPI_API_KEY setting. status lists them as ogai; ogai_catalog gives the models with the settings each one offers.

* With a ComfyUI set on the server (COMFYUI_BASE_URL: the owner's GPU box), a run can name one of its workflows
  ({model: "comfyui:<id>", aspect, duration?, seed?, image?, settings?}): Flux, Wan and LTX-Video, run locally
  through api/comfyui. An image-to-video model takes a start picture as {image: a data: URL} or {image_run: the id of
  an earlier picture in the gallery}. status lists them as comfyui, each with what the card offers for it (aspects,
  sizes, seconds, options); {op: "comfyui"} checks each one against the nodes and model files that ComfyUI has.
  Canceling one of these runs stops it on ComfyUI too. A run that fails is a "failed" tile, never a "refused" one.

Open Higgsfield (wide-trace/open-higgsfield) has no licence file. Its source is copied whole into
components/open-higgsfield/, and its catalog, settings parser and labels run here and in the card (NOTICE.md). The
rest of this file is our own code.
"""

from __future__ import annotations

import base64
import binascii
import json
import os
import re
import threading
import time
import uuid
from pathlib import Path
from urllib.parse import quote, unquote

from api import comfyui as comfy
from api import open_generative_ai as ogai
from api import open_higgsfield as ohf

MAX_PROMPT = 2000
MAX_GALLERY = 200
MAX_FAVORITES = 500
MAX_WAITING = 8                 # queued or running jobs at once
DEADLINE_S = 600                # the card gives up waiting after 10 minutes
MAX_WHY = 700                   # a failed run's reason, kept whole: ComfyUI's names the box, the node and the files
REFUSED = re.compile(r"nsfw|safety|content polic|moderat|not allowed|refus", re.I)
# The World's aspect names -> the image tool's three shapes. Videos take the ratio itself.
IMAGE_SHAPE = {"1:1": "square", "16:9": "landscape", "21:9": "landscape", "4:3": "landscape", "3:2": "landscape",
               "9:16": "portrait", "4:5": "portrait", "3:4": "portrait", "2:3": "portrait",
               "square": "square", "landscape": "landscape", "portrait": "portrait"}
VIDEO_RATIOS = ("16:9", "9:16", "1:1", "4:3", "3:4", "21:9")
VIDEO_RESOLUTIONS = ("480p", "720p", "1080p")

_lock = threading.Lock()
_runs = threading.BoundedSemaphore(2)
_jobs: dict = {}                 # id -> job, in this process only (a restart loses the waiting ones)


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
    favs = {r["id"] for r in [r for r in runs if r.get("fav")][:MAX_FAVORITES]}
    rest = {r["id"] for r in [r for r in runs if not r.get("fav")][:MAX_GALLERY]}
    runs = [r for r in runs if r["id"] in favs or r["id"] in rest]   # favorites are kept past the cap
    tmp.write_text(json.dumps({"runs": runs}, ensure_ascii=False), encoding="utf-8")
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


def _own_app() -> dict:
    """Open Higgsfield's own app, if this server runs it: its address, and whether it answers."""
    from api.open_higgsfield import platform as ohf_platform
    return {k: v for k, v in ohf_platform.gui().items() if k != "port"}


def status() -> dict:
    try:
        images, videos = _tools()
    except Exception as e:  # the agent runtime isn't importable here
        return {"image": False, "video": False, "why": f"The agent's tools aren't available on this server ({type(e).__name__})",
                "ogai": ogai_status(), "gui": _own_app(), **_comfy_status()}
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
    video_backend = _video_provider_name(videos) if out["video"] else ""
    out["catalog"] = {
        "source": ohf.SOURCE["repo"], "commit": ohf.SOURCE["commit"], "models": len(ohf.MODELS),
        "video_backend": video_backend,
        # A catalog model can run here when the agent's FAL backend has it: images through the image tool's FAL
        # path, videos when the active video backend is FAL.
        "here": [mid for mid, (kind, _) in ohf.HERE.items()
                 if (kind == "image" and out["image"]) or (kind == "video" and video_backend == "fal")],
    }
    out["ogai"] = ogai_status()
    out["gui"] = _own_app()
    out.update(_comfy_status())
    return out


def _comfy_status() -> dict:
    """ComfyUI on the owner's GPU box, when one is set. Nothing at all when none is: the status is as it was."""
    return {"comfyui": comfy.status()} if comfy.configured() else {}


def _comfy_image(body: dict, label: str) -> bytes:
    """The start picture of an image-to-video run: sent with it, or an earlier picture in the gallery."""
    raw = body.get("image")
    if isinstance(raw, str) and raw.strip():
        m = re.match(r"^data:image/(?:png|jpeg|webp);base64,", raw)
        if not m:
            raise StudioError("Send the start picture as a PNG, JPEG or WebP data: URL")
        try:
            data = base64.b64decode(raw[m.end():], validate=True)
        except (binascii.Error, ValueError):
            raise StudioError("The start picture isn't readable") from None
        return data
    run_id = str(body.get("image_run") or "").strip()
    if not run_id:
        raise StudioError(f"{label} starts from a picture. Send one with the prompt.")
    run = next((r for r in _read_gallery() if r.get("id") == run_id and r.get("kind") == "image"), None)
    if not run:
        raise StudioError("That picture isn't in the gallery")
    url = str(run.get("url") or "")
    if not url.startswith("api/media?path="):
        raise StudioError("That picture isn't kept on this server. Send the picture itself.")
    path = Path(unquote(url[len("api/media?path="):]))
    try:
        if path.suffix.lower().lstrip(".") not in comfy.IMAGE_EXT or path.stat().st_size > comfy.MAX_INPUT_IMAGE:
            raise StudioError("That picture can't be used as a start picture (PNG, JPEG or WebP, up to 25 MB)")
        return path.read_bytes()
    except OSError:
        raise StudioError("That picture's file is gone from this server") from None


def _comfy_pick(body: dict, kind: str):
    """A ComfyUI workflow a run names, or None for any other model."""
    if not str(body.get("model") or "").startswith(comfy.PREFIX):
        return None
    if not comfy.configured():
        raise StudioError("No ComfyUI is set on this server (COMFYUI_BASE_URL)")
    try:
        model = comfy.get_model(body["model"])
        if model["kind"] != kind:
            raise StudioError(f"{comfy.label_of(model)} makes {model['kind']}s")
        aspect = comfy.size_for(model, body.get("aspect") or (body.get("settings") or {}).get("aspect_ratio"))[0]
        options = comfy.clean_options(model, body.get("settings"))
    except comfy.ComfyError as e:
        raise StudioError(str(e)) from None
    return model, aspect, options


def _comfy_call(kind: str, pick, prompt: str, body: dict):
    model, aspect, options = pick
    label = comfy.label_of(model)
    image = _comfy_image(body, label) if comfy.needs_image(model) else None
    seed = body.get("seed")
    if not (isinstance(seed, (int, float)) and not isinstance(seed, bool) and 0 <= int(seed) < 2 ** 53):
        seed = int.from_bytes(os.urandom(6), "big")    # chosen here, so the gallery can say which seed made it
    seed = int(seed)
    duration = body.get("duration", (body.get("settings") or {}).get("duration"))
    duration = duration if isinstance(duration, (int, float)) and not isinstance(duration, bool) and 0 < duration <= 60 else None
    negative = body.get("negative")
    negative = str(negative)[:MAX_PROMPT] if isinstance(negative, str) else None
    stop = threading.Event()

    def go():
        try:
            return comfy.generate(model["id"], prompt, aspect=aspect, seed=seed, duration=duration, negative=negative,
                                  image=image, options=options, stop=stop)
        except comfy.ComfyError as e:
            return {"success": False, "error": str(e)}

    go.stop = stop.set                                 # cancel() calls this: the run is stopped on ComfyUI too
    extra = {"aspect": aspect, "comfyui": model["id"], "label": f"{label} · ComfyUI", "settings": options, "seed": seed}
    picked = str(body.get("image_run") or "").strip()
    if image is not None and picked and not (isinstance(body.get("image"), str) and body["image"].strip()):
        extra["image_run"] = picked[:40]               # the gallery picture it started from, so a retry can send it again
    if kind == "video":
        frames = comfy.frames_for(model, duration)
        extra.update({"resolution": "", "duration": round((frames - 1) / model["frames"]["fps"], 2)})
    return go, prompt, extra


def ogai_status() -> dict:
    """Open Generative AI's catalog: whether it can run here (a MuAPI key and Node), and how many models it has."""
    out = {"source": ogai.SOURCE["repo"], "commit": ogai.SOURCE["commit"], "ready": False, "image": 0, "video": 0,
           "why": ""}
    try:
        cat = ogai.catalog()
        out["image"], out["video"] = len(cat["image"]), len(cat["video"])
    except ogai.OgaiError as e:
        out["why"] = str(e)
        return out
    out["ready"] = ogai.has_key()
    if not out["ready"]:
        out["why"] = f"Needs a MuAPI key on this server ({ogai.KEY_ENV})"
    return out


def _ogai_pick(body: dict, kind: str):
    """An Open Generative AI model a run names: (model, checked settings), or None for any other model."""
    if not str(body.get("model") or "").startswith(ogai.PREFIX):
        return None
    try:
        mkind, model = ogai.get_model(body["model"])
    except ogai.OgaiError as e:
        raise StudioError(str(e)) from None
    if mkind != kind:
        raise StudioError(f"{model['name']} makes {mkind}s")
    if not ogai.has_key():
        raise StudioError(f"{model['name']} runs on MuAPI, and this server has no MuAPI key ({ogai.KEY_ENV})")
    return model, ogai.clean_settings(model, kind, body.get("settings"))


def _ogai_call(kind: str, model: dict, prompt: str, settings: dict):
    def go():
        try:
            return ogai.generate(kind, model, prompt, settings)
        except ogai.OgaiError as e:
            return {"success": False, "error": str(e)}
    extra = {"aspect": settings.get("aspect_ratio") or model.get("defaultAspect") or ("16:9" if kind == "video" else "1:1"),
             "ogai": model["id"], "label": f"{model['name']} · MuAPI", "settings": settings}
    if kind == "video":
        extra.update({"resolution": settings.get("resolution") or model.get("defaultResolution") or "",
                      "duration": settings.get("duration") or model.get("defaultDuration") or 0})
    return go, prompt, extra


def _video_provider_name(videos) -> str:
    try:
        provider = videos._resolve_active_provider() if videos else None
        return str(getattr(provider, "name", "") or "") if provider else ""
    except Exception:
        return ""


def _catalog_pick(body: dict, kind: str):
    """The catalog model a run names, its checked settings and the agent's backend for it; None without a model."""
    if not body.get("model"):
        return None
    try:
        model = ohf.get_model(body.get("model"))
        settings = ohf.parse_settings(model, body.get("settings"))
    except ohf.CatalogError as e:
        raise StudioError(str(e)) from None
    if model["surface"] != kind:
        raise StudioError(f"{model['label']} makes {model['surface']}s")
    here = ohf.runs_here(model["id"])
    if not here:
        raise StudioError(f"{model['label']} isn't on this server. Open Higgsfield runs it on Higgsfield's own platform.")
    return model, settings, here[1]


def _record(run: dict) -> dict:
    with _lock:
        runs = _read_gallery()
        runs.insert(0, run)
        _write_gallery(runs)
    return run


def _run(kind: str, fn, prompt: str, extra: dict, wait: float = 0) -> dict:
    if not (_runs.acquire(timeout=wait) if wait > 0 else _runs.acquire(blocking=False)):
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
        raise StudioError(str(why)[:MAX_WHY])
    if kind == "text":
        answer = str(res.get("text") or "").strip()
        if not answer:
            raise StudioError("The model returned an empty reply")
        run = {"id": "run-" + uuid.uuid4().hex[:12], "kind": "text", "prompt": prompt, "url": "",
               "text": answer, "model": str(res.get("model") or "")[:120], "at": int(time.time()),
               "ms": int((time.time() - t0) * 1000)}
        run.update(extra)
        return _record(run)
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


def _image_call(body: dict):
    prompt = _clean_prompt(body.get("prompt"))
    comfy_pick = _comfy_pick(body, "image")
    if comfy_pick:
        return _comfy_call("image", comfy_pick, prompt, body)
    ogai_pick = _ogai_pick(body, "image")
    if ogai_pick:
        return _ogai_call("image", ogai_pick[0], prompt, ogai_pick[1])
    pick = _catalog_pick(body, "image")
    if pick:
        model, settings, fal_model = pick
        aspect = str(settings.get("aspectRatio") or "1:1")
        aspect = "1:1" if aspect == "auto" else aspect           # the image tool takes a shape, so "auto" is square
        seed = body.get("seed")
        seed = int(seed) if isinstance(seed, (int, float)) and 0 <= int(seed) < 2 ** 31 else None
        images, _ = _tools()
        shape = IMAGE_SHAPE.get(aspect, "square")
        return ((lambda: images.image_generate_tool(prompt=prompt, aspect_ratio=shape, seed=seed, fal_model=fal_model)),
                prompt, {"aspect": aspect, "ohf": model["id"], "label": model["label"], "settings": settings})
    aspect = str(body.get("aspect") or "1:1").strip().lower()
    shape = IMAGE_SHAPE.get(aspect)
    if not shape:
        raise StudioError("Choose 1:1, 16:9, 9:16 or 4:5")
    seed = body.get("seed")
    seed = int(seed) if isinstance(seed, (int, float)) and 0 <= int(seed) < 2 ** 31 else None
    images, _ = _tools()
    return (lambda: images.image_generate_tool(prompt=prompt, aspect_ratio=shape, seed=seed)), prompt, {"aspect": aspect}


def make_image(body: dict) -> dict:
    fn, prompt, extra = _image_call(body)
    return _run("image", fn, prompt, extra)


def _video_call(body: dict):
    prompt = _clean_prompt(body.get("prompt"))
    comfy_pick = _comfy_pick(body, "video")
    if comfy_pick:
        return _comfy_call("video", comfy_pick, prompt, body)
    ogai_pick = _ogai_pick(body, "video")
    if ogai_pick:
        return _ogai_call("video", ogai_pick[0], prompt, ogai_pick[1])
    pick = _catalog_pick(body, "video")
    if pick:
        model, settings, family = pick
        _, videos = _tools()
        provider = videos._resolve_active_provider() if videos else None
        name = str(getattr(provider, "name", "") or "") if provider else ""
        if name != "fal":
            raise StudioError(f"{model['label']} runs through FAL here, and this server's video backend is "
                              f"{name or 'not set up'}")
        aspect = str(settings.get("aspectRatio") or "16:9")
        args = {"model": family, "aspect_ratio": aspect}
        if settings.get("resolution"):
            args["resolution"] = settings["resolution"]
        if isinstance(settings.get("duration"), (int, float)):
            args["duration"] = int(settings["duration"])
        audio = settings.get("generateAudio", settings.get("sound"))
        if isinstance(audio, bool):
            args["audio"] = audio
        return ((lambda: provider.generate(prompt=prompt, **args)), prompt,
                {"aspect": aspect, "resolution": args.get("resolution", ""), "duration": args.get("duration", 0),
                 "ohf": model["id"], "label": model["label"], "settings": settings})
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
    return (lambda: videos._handle_video_generate(args)), prompt, {"aspect": aspect, "resolution": resolution,
                                                                   "duration": duration or 0}


def make_video(body: dict) -> dict:
    fn, prompt, extra = _video_call(body)
    return _run("video", fn, prompt, extra)


# --- background runs for the studio card ------------------------------------------------------------------------

def _job_view(j: dict) -> dict:
    out = {k: j[k] for k in ("id", "kind", "prompt", "status", "started", "error", "run") if k in j}
    out.update(j["extra"])
    if j["status"] in ("queued", "running") and time.time() - j["started"] > DEADLINE_S:
        out["status"] = "timeout"
        out["error"] = "It took over 10 minutes. If it still finishes, it goes into the gallery."
    return out


def _work(job_id: str, kind: str, fn, prompt: str, extra: dict) -> None:
    with _lock:
        _jobs[job_id]["status"] = "running"
    try:
        run = _run(kind, fn, prompt, extra, wait=DEADLINE_S)
        with _lock:
            j = _jobs[job_id]
            late = j["status"] == "canceled"
            j.update({"status": "canceled" if late else "done", "run": run})
        if late:                                       # paid for anyway: keep it, marked late
            with _lock:
                runs = _read_gallery()
                for r in runs:
                    if r["id"] == run["id"]:
                        r["late"] = True
                _write_gallery(runs)
    except Exception as e:                             # the backend failed or refused: a tile with the reason
        why = str(e)[:MAX_WHY] if isinstance(e, StudioError) else f"The backend failed ({type(e).__name__})"
        # "Refused" is a model saying no to the prompt. A ComfyUI run has nobody to say that: "Connection refused" and
        # "refused the workflow" are the GPU box being off or the workflow not fitting it, so those are "failed".
        refused = bool(REFUSED.search(why)) and not extra.get("comfyui")
        tile = {"id": "run-" + uuid.uuid4().hex[:12], "kind": kind, "prompt": prompt, "url": "",
                "status": "refused" if refused else "failed", "error": why, "at": int(time.time()), **extra}
        with _lock:
            j = _jobs[job_id]
            if j["status"] == "canceled":
                return
            # The tile is in the gallery before the job says "failed", so a card that sees the failure finds its tile.
            runs = _read_gallery()
            runs.insert(0, tile)
            _write_gallery(runs)
            j.update({"status": "failed", "error": why})


def _text_call(body: dict):
    from api import assimilis_provider
    prompt = _clean_prompt(body.get("prompt"))
    model_id = str(body.get("model") or "").strip()
    label = str(body.get("label") or model_id or "Assimilis")[:120]

    def run_fn():
        try:
            res = assimilis_provider.complete_text(model_id, [{"role": "user", "content": prompt}])
            return {"success": True, "text": res.get("text") or "", "model": res.get("model") or model_id}
        except Exception as exc:
            return {"success": False, "error": str(exc)[:400]}

    return run_fn, prompt, {"label": label, "model": model_id}


def start(body: dict) -> dict:
    raw_model = str(body.get("model") or "").strip()
    kind = body.get("kind") if body.get("kind") in ("image", "video", "text") else "image"
    is_assimilis_text = (
        kind == "text"
        or raw_model.startswith(("@", "assimilis:", "opencode:"))
    )
    if is_assimilis_text:
        kind = "text"
    elif raw_model.startswith(comfy.PREFIX):
        try:
            kind = comfy.get_model(raw_model)["kind"]
        except comfy.ComfyError as e:
            raise StudioError(str(e)) from None
    elif raw_model.startswith(ogai.PREFIX):
        try:
            kind = ogai.get_model(raw_model)[0]
        except ogai.OgaiError as e:
            raise StudioError(str(e)) from None
    elif raw_model:                                    # a catalog model decides image or video, as in Open Higgsfield
        try:
            kind = ohf.get_model(raw_model)["surface"]
        except ohf.CatalogError:
            kind = "text"                              # any other shared model answers in text via Assimilis
    try:
        count = max(1, min(4, int(body.get("count") or 1)))
    except (TypeError, ValueError):
        count = 1
    if kind == "text":
        count = 1
    with _lock:
        waiting = sum(1 for j in _jobs.values() if j["status"] in ("queued", "running"))
    if waiting + count > MAX_WAITING:
        raise StudioError(f"{waiting} runs are waiting already. Wait for some to finish.")
    out = []
    for i in range(count):
        b = dict(body)
        if kind == "image" and count > 1 and not isinstance(body.get("seed"), (int, float)):
            b["seed"] = int.from_bytes(os.urandom(4), "big") % (2 ** 31)   # a different picture each
        fn, prompt, extra = (_text_call if kind == "text" else (_image_call if kind == "image" else _video_call))(b)
        job = {"id": "job-" + uuid.uuid4().hex[:12], "kind": kind, "prompt": prompt, "status": "queued",
               "started": time.time(), "extra": extra, "stop": getattr(fn, "stop", None)}
        with _lock:
            _jobs[job["id"]] = job
            for old in [k for k, v in _jobs.items() if v["status"] not in ("queued", "running")
                        and time.time() - v["started"] > 3600]:
                _jobs.pop(old, None)                   # finished jobs are forgotten after an hour
        threading.Thread(target=_work, args=(job["id"], kind, fn, prompt, extra), daemon=True).start()
        out.append(_job_view(job))
    return {"ok": True, "jobs": out}


def jobs(ids) -> dict:
    ids = [str(i) for i in ids][:32] if isinstance(ids, list) else []
    with _lock:
        return {"jobs": [_job_view(_jobs[i]) if i in _jobs else {"id": i, "status": "lost",
                         "error": "The server restarted while this was waiting"} for i in ids]}


def cancel(job_id) -> dict:
    with _lock:
        j = _jobs.get(str(job_id or ""))
        if not j:
            raise StudioError("That run isn't waiting")
        if j["status"] not in ("queued", "running"):
            return {"ok": True, "job": _job_view(j)}
        j["status"] = "canceled"
        view = _job_view(j)
    if j.get("stop"):
        j["stop"]()                                    # a ComfyUI run is stopped on the GPU box, not only here
    _record({"id": "run-" + uuid.uuid4().hex[:12], "kind": j["kind"], "prompt": j["prompt"], "url": "",
             "status": "canceled", "error": "Canceled before it finished", "at": int(time.time()), **j["extra"]})
    return {"ok": True, "job": view}


def favorite(ids, on) -> dict:
    want = {str(i) for i in ids} if isinstance(ids, list) else set()
    with _lock:
        runs = _read_gallery()
        n = 0
        for r in runs:
            if r["id"] in want:
                if on:
                    r["fav"] = True
                else:
                    r.pop("fav", None)
                n += 1
        if on and sum(1 for r in runs if r.get("fav")) > MAX_FAVORITES:
            raise StudioError(f"Up to {MAX_FAVORITES} favorites")
        _write_gallery(runs)
    return {"ok": True, "changed": n}


def gallery(limit=60) -> dict:
    try:
        n = max(1, min(MAX_GALLERY + MAX_FAVORITES, int(limit)))
    except (TypeError, ValueError):
        n = 60
    return {"runs": _read_gallery()[:n]}


def forget(run_id, ids=None) -> dict:
    want = {str(i) for i in ids} if isinstance(ids, list) and ids else {str(run_id or "")}
    with _lock:
        runs = _read_gallery()
        kept = [r for r in runs if r.get("id") not in want]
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
            return forget(body.get("id"), body.get("ids")), 200
        if op == "start":
            return start(body), 200
        if op == "jobs":
            return jobs(body.get("ids")), 200
        if op == "cancel":
            return cancel(body.get("id")), 200
        if op == "favorite":
            return favorite(body.get("ids"), bool(body.get("on"))), 200
        if op == "comfyui":
            return comfy.status(deep=True), 200
        if op == "ogai_catalog":
            try:
                return {"source": ogai.SOURCE, **ogai.catalog()}, 200
            except ogai.OgaiError as e:
                return {"error": str(e)}, 503
    except StudioError as e:
        return {"error": str(e)}, 400
    except ImportError:
        return {"error": "The agent's image and video tools aren't available on this server"}, 400
    return {"error": "Unknown op"}, 400
