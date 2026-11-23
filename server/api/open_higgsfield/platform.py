"""Higgsfield's platform, answered by this server, so Open Higgsfield's own app works here without a Higgsfield key.

Open Higgsfield's app (components/open-higgsfield, a Next.js app) sends every run to "the platform" at the address in
its HF_API_BASE_URL setting, with a key of the form id:secret (src/generation/platform.ts):

    POST {base}/{model path}            the run's settings        -> {"request_id", "status", "status_url", "cancel_url"}
    GET  {base}/requests/{id}/status                              -> {"request_id", "status", "images": [{"url"}],
                                                                      "video": {"url"}, "error"}

Higgsfield's own platform needs a paid key. This module answers the same two calls from this server's studio
(api/world_studio.py), which runs a catalog model through the agent's FAL backend where FAL has the same model
(open_higgsfield.HERE). Point the app's HF_API_BASE_URL at /api/public/higgsfield and it is the same app, with
its runs made here.

* The key is this server's own (made once, kept in the studio's folder, mode 600). Only someone who has it can
  start a run. The route is for the app's server on this machine: nginx doesn't publish it.
* Which model a path means comes from the original's own mapper (platform_paths.json, written by
  webui/scripts/gen_open_higgsfield.mjs by running src/generation/to-platform.ts).
* A model that isn't on this server, or a run with pictures, videos or sound as inputs (the studio takes none yet),
  is taken and then reported as a failed run with the reason. The app shows a failed run's reason on its tile. It
  does not show the reason of a refused request: a production build of the app replaces it with a generic error
  (seen running the real app, 2026-11-17).
"""
from __future__ import annotations

import hmac
import json
import os
import re
import secrets
import socket
import threading
import time
import uuid
from pathlib import Path

from api import open_higgsfield as ohf

PATHS = json.loads(Path(__file__).with_name("platform_paths.json").read_text(encoding="utf-8"))["paths"]
REQUEST_RE = re.compile(r"^req-[0-9a-f]{16}$")
MAX_REQUESTS = 400
# Platform field -> the catalog's setting of the same meaning (the reverse of to-platform.ts).
PLAIN = {"aspect_ratio": "aspectRatio", "resolution": "resolution", "duration": "duration", "cfg_scale": "cfgScale",
         "multi_shots": "multiShots", "enhance_prompt": "enhancePrompt", "generate_audio": "generateAudio",
         "output_format": "outputFormat", "character_orientation": "characterOrientation"}
MEDIA = ("image_url", "last_image_url", "end_image_url", "first_frame_url", "last_frame_url", "image_urls",
         "video_url", "video_urls", "audio_urls")

_lock = threading.Lock()
_requests: dict[str, dict] = {}


class Refused(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status, self.detail = status, detail


def _key_file() -> Path:
    from api import world_studio
    return world_studio._state_file().with_name("open-higgsfield-platform-key.json")


def key() -> str:
    """This server's platform key, id:secret, made the first time it's asked for."""
    p = _key_file()
    with _lock:
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            if re.fullmatch(r"[0-9a-f]{12}", data.get("id", "")) and re.fullmatch(r"[0-9a-f]{48}", data.get("secret", "")):
                return f"{data['id']}:{data['secret']}"
        except (OSError, ValueError, AttributeError):
            pass
        data = {"id": secrets.token_hex(6), "secret": secrets.token_hex(24), "made": int(time.time())}
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f)
        tmp.replace(p)
        return f"{data['id']}:{data['secret']}"


def authorize(headers) -> None:
    given = str((headers.get("Authorization") if headers else "") or "")
    if not given.startswith("Key ") or not hmac.compare_digest(given[4:].strip().encode(), key().encode()):
        raise Refused(401, "This isn't this server's platform key")


def _settings(model: dict, body: dict) -> dict:
    declared = model.get("settings") or {}
    out = {}
    for field, name in PLAIN.items():
        if field in body and name in declared:
            out[name] = body[field]
    if "batch_size" in body and "batchSize" in declared:
        out["batchSize"] = str(body["batch_size"])
    if "sound" in body and "sound" in declared:
        out["sound"] = body["sound"] == "on"
    if "keep_original_sound" in body and "keepOriginalSound" in declared:
        out["keepOriginalSound"] = body["keep_original_sound"] == "yes"
    return out


def submit(path: str, body) -> dict:
    from api import world_studio
    model_id = PATHS.get(str(path or "").strip("/"))
    if not model_id:
        raise Refused(404, "This server doesn't know that model")
    if not isinstance(body, dict):
        raise Refused(400, "The run's settings are missing")
    model = ohf.get_model(model_id)

    def cannot(reason: str) -> dict:
        """A run this server can't make: taken, and failed with the reason, so the app's tile says why."""
        rid = "req-" + uuid.uuid4().hex[:16]
        with _lock:
            _requests[rid] = {"jobs": [], "kind": model["surface"], "at": time.time(), "refused": reason}
        return {"request_id": rid, "status": "queued", "status_url": f"/requests/{rid}/status",
                "cancel_url": f"/requests/{rid}/cancel"}

    if any(body.get(k) for k in MEDIA):
        return cannot(f"{model['label']} was given a picture, video or sound to start from. This server's studio "
                      "makes runs from words only so far.")
    try:
        count = int(str(body.get("batch_size") or 1))
    except ValueError:
        count = 1
    try:
        started = world_studio.start({"model": model_id, "settings": _settings(model, body), "prompt": body.get("prompt"),
                                      "count": max(1, min(4, count))})
    except world_studio.StudioError as e:
        return cannot(str(e))
    except ohf.CatalogError as e:
        raise Refused(400, str(e)) from None
    rid = "req-" + uuid.uuid4().hex[:16]
    with _lock:
        _requests[rid] = {"jobs": [j["id"] for j in started["jobs"]], "kind": model["surface"], "at": time.time()}
        for old in sorted(_requests, key=lambda k: _requests[k]["at"])[:-MAX_REQUESTS]:
            _requests.pop(old, None)
    return {"request_id": rid, "status": "queued", "status_url": f"/requests/{rid}/status",
            "cancel_url": f"/requests/{rid}/cancel"}


def submit_assimilis(body) -> dict:
    """Run any non-Higgsfield model (Text, Code, Audio, Embedding, OpenCode, or Open Generative AI)
    picked inside Open Higgsfield's real GUI through Assimilis."""
    from api import assimilis_provider, world_studio

    if not isinstance(body, dict):
        raise Refused(400, "The run's settings are missing")
    model_id = str(body.get("model") or "").strip()
    prompt = str(body.get("prompt") or "").strip()
    if not model_id:
        raise Refused(400, "A model id is required")
    if not prompt:
        raise Refused(400, "Write a prompt first")

    target = assimilis_provider.resolve_target(model_id)
    if target["kind"] == "studio":
        try:
            started = world_studio.start({"model": target["studio_model"], "prompt": prompt, "count": 1})
        except world_studio.StudioError as e:
            rid = "req-" + uuid.uuid4().hex[:16]
            with _lock:
                _requests[rid] = {"jobs": [], "kind": target["type"], "at": time.time(), "refused": str(e)}
            return {"request_id": rid, "status": "queued", "status_url": f"/requests/{rid}/status",
                    "cancel_url": f"/requests/{rid}/cancel"}
        rid = "req-" + uuid.uuid4().hex[:16]
        with _lock:
            _requests[rid] = {"jobs": [j["id"] for j in started["jobs"]], "kind": target["type"], "at": time.time()}
            for old in sorted(_requests, key=lambda k: _requests[k]["at"])[:-MAX_REQUESTS]:
                _requests.pop(old, None)
        return {"request_id": rid, "status": "queued", "status_url": f"/requests/{rid}/status",
                "cancel_url": f"/requests/{rid}/cancel"}

    # Text / Code / Audio / Embedding / OpenCode model -> answer in text via Assimilis.
    rid = "req-" + uuid.uuid4().hex[:16]
    entry = {"jobs": [], "kind": "text", "at": time.time(), "state": "in_progress", "model": model_id,
             "text": "", "error": ""}
    with _lock:
        _requests[rid] = entry
        for old in sorted(_requests, key=lambda k: _requests[k]["at"])[:-MAX_REQUESTS]:
            _requests.pop(old, None)

    def _run_text():
        try:
            res = assimilis_provider.complete_text(model_id, [{"role": "user", "content": prompt}])
            with _lock:
                entry["state"] = "completed"
                entry["text"] = str(res.get("text") or "").strip() or "(Empty reply)"
                if res.get("media_url"):
                    entry["media_url"] = _url(str(res["media_url"]))
                    entry["media_kind"] = str(res.get("media_kind") or "image")
        except Exception as exc:
            with _lock:
                entry["state"] = "failed"
                entry["error"] = str(exc)[:400]

    threading.Thread(target=_run_text, name=f"ohf-assimilis-{rid}", daemon=True).start()
    return {"request_id": rid, "status": "queued", "status_url": f"/requests/{rid}/status",
            "cancel_url": f"/requests/{rid}/cancel"}


def _url(u: str) -> str:
    """A run's link as the app's page can load it: a web address as it is, a file here under the World's address."""
    if not u or u.startswith("https://"):
        return u
    return os.environ.get("ASSIMILIS_WORLD_PUBLIC_BASE", "/assimilis/").rstrip("/") + "/" + u.lstrip("/")


def status(request_id: str) -> dict:
    from api import world_studio
    with _lock:
        req = _requests.get(request_id) if REQUEST_RE.fullmatch(str(request_id or "")) else None
    if not req:
        raise Refused(404, "No such run. If this server restarted while it was waiting, start it again.")
    if req.get("refused"):
        return {"request_id": request_id, "status": "failed", "error": req["refused"]}
    if req.get("kind") == "text":
        st = req.get("state") or "in_progress"
        if st == "in_progress":
            return {"request_id": request_id, "status": "in_progress"}
        if st == "completed":
            out = {"request_id": request_id, "status": "completed", "text": req.get("text") or ""}
            if req.get("media_url"):
                if req.get("media_kind") == "video":
                    out["video"] = {"url": req["media_url"]}
                else:
                    out["images"] = [{"url": req["media_url"]}]
            return out
        return {"request_id": request_id, "status": "failed", "error": req.get("error") or "The run didn't finish"}
    jobs = world_studio.jobs(req["jobs"])["jobs"]
    states = [j.get("status") for j in jobs]
    out = {"request_id": request_id}
    if any(s in ("queued", "running") for s in states):
        out["status"] = "queued" if all(s == "queued" for s in states) else "in_progress"
        return out
    urls = [_url((j.get("run") or {}).get("url", "")) for j in jobs if j.get("status") == "done"]
    urls = [u for u in urls if u]
    if urls:
        out["status"] = "completed"
        if req["kind"] == "image":
            out["images"] = [{"url": u} for u in urls]
        else:
            out["video"] = {"url": urls[0]}
        return out
    why = next((str(j.get("error")) for j in jobs if j.get("error")), "The run didn't finish")
    out["status"] = ("canceled" if all(s == "canceled" for s in states)
                     else "nsfw" if world_studio.REFUSED.search(why) else "failed")
    out["error"] = why
    return out


def handle(method: str, path: str, headers, body=None) -> tuple[dict, int]:
    """One platform call. `path` is what follows /api/public/higgsfield."""
    try:
        authorize(headers)
        path = "/" + str(path or "").strip("/")
        if method == "GET" and path == "/models":
            from api import model_catalog
            return model_catalog.catalog(), 200
        m = re.fullmatch(r"/requests/([^/]+)/status", path)
        if method == "GET" and m:
            return status(m.group(1)), 200
        if method == "POST" and path == "/assimilis/run":
            return submit_assimilis(body), 200
        if method == "POST" and not path.startswith("/requests/"):
            return submit(path, body), 200
        return {"detail": "Not a platform call this server answers"}, 404
    except Refused as e:
        return {"detail": e.detail}, e.status


# ---- Where Open Higgsfield's own app runs on this server (webui/deployment/assimilis-open-higgsfield/) ----
def gui() -> dict:
    """The app's address for the World's card, and whether something answers there."""
    url = os.environ.get("ASSIMILIS_OPEN_HIGGSFIELD_URL", "/higgsfield")     # no trailing slash: Next redirects it away
    try:
        port = int(os.environ.get("ASSIMILIS_OPEN_HIGGSFIELD_PORT", "7466"))
    except ValueError:
        port = 7466
    up = False
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.3):
            up = True
    except OSError:
        up = False
    return {"url": url, "up": up, "port": port}
