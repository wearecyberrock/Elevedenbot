"""ComfyUI on the owner's GPU box as a local image and video provider (plan section 4, item 1).

When COMFYUI_BASE_URL is set, Assimilis lists the workflows in api/comfyui/workflows/ as models ("comfyui:<id>") in the
shared model catalogue and runs them from the studio. ComfyUI runs wherever the owner put it (a GPU box on the LAN or
Tailscale); Assimilis only talks to its own HTTP API:

    POST /upload/image     an input picture, for image-to-video
    POST /prompt           {"prompt": <the workflow, API format>, "client_id"}  ->  {"prompt_id"}
    GET  /history/<id>     nothing until the run ends, then its outputs and status
    GET  /queue            whether the run is waiting or going
    POST /queue, /interrupt   cancel
    GET  /view             the saved file
    GET  /system_stats, /object_info   what the box is, and which nodes and model files it has

A workflow is data: one JSON file with the graph ComfyUI's "Export (API)" gives, and where the prompt, seed, size,
length and input picture go in it (see workflows/README.md). The owner adds his own in COMFYUI_WORKFLOWS_DIR.

Settings (environment; none is ever shown to the page):
* COMFYUI_BASE_URL       ComfyUI's address (http://gpu-box:8188). Unset: nothing in Assimilis changes.
* COMFYUI_API_KEY        optional bearer key, when a proxy in front of ComfyUI asks for one
* COMFYUI_TIMEOUT        seconds one run may take before Assimilis stops it (default 1800)
* COMFYUI_WORKFLOWS_DIR  a folder of the owner's own workflow files; one with a built-in's id replaces it
* COMFYUI_FILES          optional JSON, {"<model id>": {"<slot>": "the file name on the box"}}, when the box has a
                         model under another file name (an FP8 build, say)
* COMFYUI_OUTPUT_DIR     where fetched results are kept (default <STATE_DIR>/assimilis-comfyui)

Every message names ComfyUI's host and port, never the path, a key or a password in the address. When ComfyUI is
down, a node or a model file is missing, or a run fails, the message says that; nothing falls back to a paid model.
"""

from __future__ import annotations

import base64
import copy
import json
import os
import re
import threading
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from urllib.parse import quote, urlencode, urlsplit

PREFIX = "comfyui:"
HERE = Path(__file__).resolve().parent
BUILTIN = HERE / "workflows"
POLL_S = 1.0                     # how often a waiting run asks ComfyUI
GONE_POLLS = 3                   # in neither the queue nor the history this many times in a row: the run is lost
MAX_INPUT_IMAGE = 25 * 1024 * 1024
MAX_OUTPUT = 1024 * 1024 * 1024
IMAGE_EXT = ("png", "jpg", "jpeg", "webp")
VIDEO_EXT = ("mp4", "webm", "mov", "mkv")
ANIMATED_EXT = ("webp", "gif")   # what an older "save animated" node writes; taken when a run has no real video
_ID = re.compile(r"^[a-z0-9][a-z0-9._-]{0,63}$")
_BINDINGS = ("prompt", "negative", "seed", "width", "height", "length", "image", "filename_prefix")

_lock = threading.Lock()
_up: dict = {"at": 0.0, "key": "", "data": None}


class ComfyError(Exception):
    pass


class ComfyDown(ComfyError):
    """ComfyUI did not answer at all (as against answering with an error)."""


class ComfyCanceled(ComfyError):
    pass


# --- the address ------------------------------------------------------------------------------------------------

def _split():
    raw = (os.environ.get("COMFYUI_BASE_URL") or "").strip()
    try:
        u = urlsplit(raw)
        port = u.port
    except ValueError:
        return None
    if u.scheme not in ("http", "https") or not u.hostname:
        return None
    return u, port


def base_url() -> str:
    """ComfyUI's address without a name, a password, a query or a trailing slash; "" when none is set."""
    got = _split()
    if not got:
        return ""
    u, port = got
    host = f"[{u.hostname}]" if ":" in u.hostname else u.hostname
    return f"{u.scheme}://{host}" + (f":{port}" if port else "") + u.path.rstrip("/")


def configured() -> bool:
    return bool(base_url())


def where() -> str:
    """ComfyUI's host and port, for messages."""
    got = _split()
    if not got:
        return ""
    u, port = got
    return u.hostname + (f":{port}" if port else "")


def _auth() -> dict:
    key = (os.environ.get("COMFYUI_API_KEY") or "").strip()
    if key:
        return {"Authorization": "Bearer " + key}
    got = _split()
    if got and got[0].username:
        pair = f"{got[0].username}:{got[0].password or ''}".encode("utf-8")
        return {"Authorization": "Basic " + base64.b64encode(pair).decode("ascii")}
    return {}


def timeout_s() -> float:
    try:
        return max(30.0, min(7200.0, float(os.environ.get("COMFYUI_TIMEOUT") or 1800)))
    except ValueError:
        return 1800.0


def out_dir() -> Path:
    override = (os.environ.get("COMFYUI_OUTPUT_DIR") or "").strip()
    if override:
        return Path(override)
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-comfyui"


# --- one request ------------------------------------------------------------------------------------------------

def _call(method: str, path: str, *, body=None, data: bytes | None = None, ctype: str = "", timeout: float = 20,
          limit: int = 64 * 1024 * 1024, into: Path | None = None):
    """(status, bytes, content type) from ComfyUI. An HTTP error status is returned, not raised: /prompt explains
    itself in a 400. Only "it did not answer" raises."""
    if not configured():
        raise ComfyError("No ComfyUI is set (COMFYUI_BASE_URL)")
    headers = {"Accept": "*/*", **_auth()}
    if body is not None:
        data, ctype = json.dumps(body).encode("utf-8"), "application/json"
    if ctype:
        headers["Content-Type"] = ctype
    req = urllib.request.Request(base_url() + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            kind = str(res.headers.get("Content-Type") or "").lower()
            if into is None:
                return res.status, res.read(limit), kind
            size = 0
            with open(into, "wb") as f:
                while True:
                    chunk = res.read(1024 * 1024)
                    if not chunk:
                        break
                    size += len(chunk)
                    if size > limit:
                        raise ComfyError(f"The file ComfyUI at {where()} saved is over {limit // (1024 * 1024)} MB")
                    f.write(chunk)
            return res.status, b"", kind
    except urllib.error.HTTPError as e:
        try:
            got = e.read(256 * 1024)
        except OSError:
            got = b""
        return e.code, got, str(e.headers.get("Content-Type") or "").lower()
    except (urllib.error.URLError, OSError, ValueError) as e:
        reason = re.sub(r"\s+", " ", str(getattr(e, "reason", e)))[:120]
        with _lock:
            _up["at"] = 0.0                            # a kept "it is up" is wrong now: the model list asks again
        raise ComfyDown(f"ComfyUI at {where()} did not answer ({reason})") from None


def _json(method: str, path: str, **kw):
    status, raw, _ = _call(method, path, **kw)
    try:
        return status, json.loads(raw.decode("utf-8")) if raw.strip() else {}
    except (ValueError, UnicodeDecodeError):
        if status >= 400:
            return status, {}
        raise ComfyError(f"ComfyUI at {where()} answered something that is not JSON. Is that address a ComfyUI?") from None


# --- the workflows, as data -------------------------------------------------------------------------------------

def _check(t, name: str) -> dict:
    """A workflow file, checked. Raises ComfyError with what is wrong."""
    if not isinstance(t, dict):
        raise ComfyError(f"{name}: not a JSON object")
    if not _ID.match(str(t.get("id") or "")):
        raise ComfyError(f"{name}: \"id\" must be lower-case letters, digits, . _ or -")
    if t.get("kind") not in ("image", "video"):
        raise ComfyError(f"{name}: \"kind\" must be image or video")
    graph = t.get("workflow")
    if not isinstance(graph, dict) or not graph:
        raise ComfyError(f"{name}: \"workflow\" must be the graph ComfyUI's Export (API) gives")
    for nid, node in graph.items():
        if not isinstance(node, dict) or not isinstance(node.get("class_type"), str) or not isinstance(node.get("inputs"), dict):
            raise ComfyError(f"{name}: node {nid} needs a class_type and inputs (is this the API export, not the "
                             "saved workflow?)")
        for key, v in node["inputs"].items():
            if isinstance(v, list) and len(v) == 2 and isinstance(v[0], str) and isinstance(v[1], int) and v[0] not in graph:
                raise ComfyError(f"{name}: node {nid} input {key} links to node {v[0]}, which is not in the workflow")

    def places(what, spots):
        if not isinstance(spots, list) or not spots:
            raise ComfyError(f"{name}: \"{what}\" must list [node id, input name] pairs")
        for spot in spots:
            if not (isinstance(spot, list) and len(spot) == 2 and str(spot[0]) in graph and isinstance(spot[1], str)):
                raise ComfyError(f"{name}: \"{what}\" points at {spot}, which is not a node of the workflow")

    inputs = t.get("inputs")
    if not isinstance(inputs, dict) or "prompt" not in inputs:
        raise ComfyError(f"{name}: \"inputs\" must say where the prompt goes")
    for what, spots in inputs.items():
        if what not in _BINDINGS:
            raise ComfyError(f"{name}: \"inputs\" has no \"{what}\" (it takes {', '.join(_BINDINGS)})")
        places(what, spots)
    for slot, spot in (t.get("files") or {}).items():
        places(f"files.{slot}", [spot])
    for opt, o in (t.get("options") or {}).items():
        if not isinstance(o, dict):
            raise ComfyError(f"{name}: option {opt} must be an object")
        places(f"options.{opt}", o.get("at"))
        if not (isinstance(o.get("choices"), list) and o["choices"]) and not (
                isinstance(o.get("min"), (int, float)) and isinstance(o.get("max"), (int, float))):
            raise ComfyError(f"{name}: option {opt} needs \"choices\", or \"min\" and \"max\"")
    sizes = t.get("sizes")
    if not isinstance(sizes, dict) or not sizes or not all(
            isinstance(v, list) and len(v) == 2 and all(isinstance(n, int) and 16 <= n <= 8192 for n in v) for v in sizes.values()):
        raise ComfyError(f"{name}: \"sizes\" must give [width, height] for each shape it offers")
    if t["kind"] == "video":
        f = t.get("frames")
        if not isinstance(f, dict) or not all(isinstance(f.get(k), int) and f[k] > 0 for k in ("fps", "step", "default", "max")):
            raise ComfyError(f"{name}: a video workflow needs \"frames\": fps, step, default and max")
    return t


_builtin_cache: dict = {}


def _load_dir(folder: Path, cache: dict | None = None) -> tuple[dict, list]:
    found, bad = {}, []
    try:
        files = sorted(p for p in folder.iterdir() if p.suffix == ".json" and p.is_file())
    except OSError as e:
        return {}, [{"file": folder.name, "why": f"The folder can't be read ({type(e).__name__})"}]
    for p in files:
        try:
            stamp = p.stat().st_mtime_ns
            if cache is not None and cache.get(p.name, (None,))[0] == stamp:
                t = cache[p.name][1]
            else:
                t = _check(json.loads(p.read_text(encoding="utf-8")), p.name)
                if cache is not None:
                    cache[p.name] = (stamp, t)
            found[t["id"]] = t
        except ComfyError as e:
            bad.append({"file": p.name, "why": str(e)})
        except (OSError, ValueError) as e:
            bad.append({"file": p.name, "why": f"{p.name}: not readable JSON ({type(e).__name__})"})
    return found, bad


def workflows() -> tuple[dict, list]:
    """({id: workflow}, [files that were left out and why]). The owner's folder is read each time: he edits it live."""
    with _lock:
        found, bad = _load_dir(BUILTIN, _builtin_cache)
    found = dict(found)
    own = (os.environ.get("COMFYUI_WORKFLOWS_DIR") or "").strip()
    if own:
        mine, mine_bad = _load_dir(Path(own))
        for t in mine.values():
            t.setdefault("tested", False)
            t["own"] = True
        found.update(mine)
        bad = list(bad) + mine_bad
    return found, bad


def get_model(model_id) -> dict:
    mid = str(model_id or "")
    mid = mid[len(PREFIX):] if mid.startswith(PREFIX) else mid
    t = workflows()[0].get(mid)
    if not t:
        raise ComfyError(f"There is no ComfyUI workflow called {mid or '(nothing)'}")
    return t


def label_of(t: dict) -> str:
    return str(t.get("label") or t["id"])[:80]


def needs_image(t: dict) -> bool:
    return "image" in t["inputs"]


def seconds_offered(t: dict) -> dict:
    """The lengths a video workflow is offered in: whole seconds up to its longest, and the one it starts on."""
    f = t["frames"]
    longest = (f["max"] - 1) / f["fps"]
    default = round((f["default"] - 1) / f["fps"], 2)
    whole = list(range(1, int(longest) + 1))
    if len(whole) > 12:                                 # a long workflow: twelve steps, not sixty
        every = -(-len(whole) // 12)
        whole = [n for n in whole if n % every == 0]
    choices = sorted({*whole, int(default) if default == int(default) else default} - {0}) or [default]
    return {"choices": choices, "default": int(default) if default == int(default) else default, "max": round(longest, 2)}


def offers(t: dict) -> dict:
    """What a page needs to ask for a run of this workflow: its shapes, its lengths and its own extra settings.
    All of it is read from the workflow file, so the owner's own workflows show their own choices."""
    out = {"aspects": list(t["sizes"]), "sizes": {a: list(v) for a, v in t["sizes"].items()}}
    if isinstance(t.get("about"), str) and t["about"].strip():
        out["about"] = t["about"].strip()[:300]
    if t["kind"] == "video":
        out["seconds"] = seconds_offered(t)
    options = {}
    for name, o in (t.get("options") or {}).items():
        one = {"label": str(o.get("label") or name.replace("_", " ").capitalize())[:60]}
        if o.get("choices"):
            one["choices"] = list(o["choices"])
        else:
            one.update({"min": o["min"], "max": o["max"]})
            if isinstance(o.get("step"), (int, float)) and not isinstance(o.get("step"), bool) and o["step"] > 0:
                one["step"] = o["step"]
        if o.get("default") is not None:
            one["default"] = o["default"]
        options[name] = one
    if options:
        out["options"] = options
    return out


def models() -> list[dict]:
    """What the shared model catalogue lists, and what the studio card offers for each. Empty when no ComfyUI is set."""
    if not configured():
        return []
    return [{"id": PREFIX + t["id"], "label": label_of(t), "type": t["kind"], "needs_image": needs_image(t),
             "tested": bool(t.get("tested")), "own": bool(t.get("own")), **offers(t)}
            for t in sorted(workflows()[0].values(), key=lambda t: (t["kind"], label_of(t).lower()))]


def _file_names(t: dict) -> tuple[dict, list]:
    """({slot: the file name to ask for}, [what is wrong in COMFYUI_FILES for this model])."""
    names = {slot: str(t["workflow"][str(spot[0])]["inputs"].get(spot[1]) or "") for slot, spot in (t.get("files") or {}).items()}
    raw = (os.environ.get("COMFYUI_FILES") or "").strip()
    if not raw:
        return names, []
    try:
        mine = json.loads(raw)
    except ValueError:
        return names, ["COMFYUI_FILES is not JSON, so it is not used"]
    mine = mine.get(t["id"]) if isinstance(mine, dict) else None
    wrong = []
    for slot, name in (mine.items() if isinstance(mine, dict) else []):
        if slot not in names:
            wrong.append(f"COMFYUI_FILES names \"{slot}\" for {t['id']}, which has {', '.join(names) or 'no files'}")
        elif isinstance(name, str) and name.strip() and len(name) < 300:
            names[slot] = name.strip()
    return names, wrong


def size_for(t: dict, aspect) -> tuple[str, int, int]:
    sizes = t["sizes"]
    a = str(aspect or "").strip() or next(iter(sizes))
    if a not in sizes:
        raise ComfyError(f"{label_of(t)} is set up for {', '.join(sizes)}")
    return a, sizes[a][0], sizes[a][1]


def frames_for(t: dict, duration) -> int:
    """How many frames for this many seconds, on the grid the model takes (4n+1 for Wan, 8n+1 for LTX-Video)."""
    f = t["frames"]
    if not isinstance(duration, (int, float)) or isinstance(duration, bool) or duration <= 0:
        return f["default"]
    n = int(round(duration * f["fps"] / f["step"])) * f["step"] + 1
    return max(f["step"] + 1, min(f["max"], n))


def clean_options(t: dict, raw) -> dict:
    """The workflow's own extra settings (a camera move, say), checked against what it offers."""
    out, raw = {}, (raw if isinstance(raw, dict) else {})
    for name, o in (t.get("options") or {}).items():
        v = raw.get(name, o.get("default"))
        if v is None:
            continue
        if o.get("choices"):
            if v not in o["choices"]:
                raise ComfyError(f"{label_of(t)}: {name} is one of {', '.join(str(c) for c in o['choices'])}")
        elif not isinstance(v, (int, float)) or isinstance(v, bool) or not o["min"] <= v <= o["max"]:
            raise ComfyError(f"{label_of(t)}: {name} is a number from {o['min']} to {o['max']}")
        out[name] = v
    return out


def fill(t: dict, *, prompt: str, negative: str | None = None, seed: int | None = None, width: int | None = None,
         height: int | None = None, length: int | None = None, image: str | None = None, options: dict | None = None,
         prefix: str | None = None) -> dict:
    """The workflow with this run's values in it. Nothing is sent; this is the graph POST /prompt gets."""
    graph = copy.deepcopy(t["workflow"])

    def put(spots, value):
        for node, key in spots or []:
            graph[str(node)]["inputs"][key] = value

    names, _ = _file_names(t)
    for slot, spot in (t.get("files") or {}).items():
        put([spot], names[slot])
    put(t["inputs"]["prompt"], prompt)
    if negative is not None:
        put(t["inputs"].get("negative"), negative)
    for what, value in (("seed", seed), ("width", width), ("height", height), ("length", length), ("image", image),
                        ("filename_prefix", prefix)):
        if value is not None:
            put(t["inputs"].get(what), value)
    for name, value in (options or {}).items():
        put(t["options"][name]["at"], value)
    return graph


# --- talking to ComfyUI -----------------------------------------------------------------------------------------

def _sniff(data: bytes) -> str:
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return ""


def upload_image(data: bytes) -> str:
    """Put an input picture in ComfyUI's input folder; the name its LoadImage node takes."""
    ext = _sniff(data or b"")
    if not ext:
        raise ComfyError("The input picture must be a PNG, JPEG or WebP")
    if len(data) > MAX_INPUT_IMAGE:
        raise ComfyError(f"The input picture is over {MAX_INPUT_IMAGE // (1024 * 1024)} MB")
    name = f"assimilis-{uuid.uuid4().hex[:16]}.{ext}"
    edge = "assimilis" + uuid.uuid4().hex
    mime = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}[ext]
    parts = [f'--{edge}\r\nContent-Disposition: form-data; name="image"; filename="{name}"\r\nContent-Type: {mime}\r\n\r\n'.encode() + data + b"\r\n"]
    for key, value in (("type", "input"), ("overwrite", "true")):
        parts.append(f'--{edge}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
    parts.append(f"--{edge}--\r\n".encode())
    status, got = _json("POST", "/upload/image", data=b"".join(parts), ctype=f"multipart/form-data; boundary={edge}", timeout=120)
    if status >= 300 or not isinstance(got, dict) or not got.get("name"):
        raise ComfyError(f"ComfyUI at {where()} did not take the input picture (it answered {status})")
    return (str(got["subfolder"]) + "/" if got.get("subfolder") else "") + str(got["name"])


def _refusal(status: int, got) -> str:
    """Why POST /prompt said no, in plain words: a missing node, a missing model file, or what ComfyUI itself said."""
    host = where()
    err = got.get("error") if isinstance(got, dict) else None
    err = err if isinstance(err, dict) else {"message": str(err or "")}
    message, kind = str(err.get("message") or ""), str(err.get("type") or "")
    missing = re.search(r"node (.+?) does not exist", message)          # ComfyUI before it had "missing_node_type"
    if kind == "missing_node_type" or missing:
        node = str((err.get("extra_info") or {}).get("class_type") or (missing.group(1) if missing else "") or "it uses")
        return (f"ComfyUI at {host} does not have the node {node}. A custom node pack is not installed there, or its "
                "ComfyUI is older than this workflow.")
    why = []
    node_errors = got.get("node_errors") if isinstance(got, dict) else None
    for node in (node_errors.values() if isinstance(node_errors, dict) else []):
        cls = str(node.get("class_type") or "a node")
        for e in node.get("errors") or []:
            info = e.get("extra_info") or {}
            name, value = str(info.get("input_name") or ""), info.get("received_value")
            if e.get("type") == "value_not_in_list" and re.search(r"(_name\d*|^image|^video|^audio)$", name) and isinstance(value, str):
                what = "the input file" if cls.startswith("Load") else "the model file"
                why.append(f"does not have {what} {value} ({cls}, {name})")
            elif e.get("type") == "required_input_missing":
                why.append(f"asks for an input this workflow does not give ({cls}, {name}): its version of the node is different")
            else:
                why.append(f"refused {cls}: {str(e.get('message') or '')} {str(e.get('details') or '')[:160]}".strip())
    if why:
        return f"ComfyUI at {host} " + "; ".join(dict.fromkeys(why))[:600]
    detail = re.sub(r"\s+", " ", f"{message} {err.get('details') or ''}").strip()[:300]
    return f"ComfyUI at {host} refused the workflow ({status})" + (f": {detail}" if detail else "")


def submit(graph: dict) -> str:
    status, got = _json("POST", "/prompt", body={"prompt": graph, "client_id": "assimilis-" + uuid.uuid4().hex[:12]}, timeout=60)
    if status == 200 and isinstance(got, dict) and got.get("prompt_id"):
        return str(got["prompt_id"])
    raise ComfyError(_refusal(status, got))


def queue_state(prompt_id: str) -> tuple[str, int]:
    """("running", 0), ("queued", how many are ahead) or ("gone", 0)."""
    status, got = _json("GET", "/queue")
    if status >= 300 or not isinstance(got, dict):
        raise ComfyError(f"ComfyUI at {where()} did not give its queue (it answered {status})")

    def ids(key):
        return [str(item[1]) for item in got.get(key) or [] if isinstance(item, list) and len(item) > 1]

    running, pending = ids("queue_running"), ids("queue_pending")
    if prompt_id in running:
        return "running", 0
    if prompt_id in pending:
        return "queued", len(running) + pending.index(prompt_id)
    return "gone", 0


def cancel(prompt_id: str) -> bool:
    """Take the run out of ComfyUI's queue, or stop it if it is the one going. True when ComfyUI was told."""
    try:
        state, _ = queue_state(prompt_id)
        _call("POST", "/queue", body={"delete": [prompt_id]})
        if state == "running":                 # an older ComfyUI stops whatever is going, so only when it is ours
            _call("POST", "/interrupt", body={"prompt_id": prompt_id})
        return True
    except ComfyError:
        return False


def _failure(entry: dict) -> str:
    host = where()
    messages = ((entry.get("status") or {}).get("messages")) or []
    for m in messages:
        if isinstance(m, list) and len(m) == 2 and m[0] == "execution_error" and isinstance(m[1], dict):
            node = str(m[1].get("node_type") or "a node")
            text = str(m[1].get("exception_message") or "").strip()
            first = re.sub(r"\s+", " ", text.split("\n")[0])[:300]
            if "out of memory" in text.lower() or "outofmemory" in str(m[1].get("exception_type") or "").lower():
                return (f"The GPU on {host} ran out of memory in {node}. Use a smaller size or a shorter clip, or a "
                        "lighter model file there (FP8 or GGUF).")
            return f"ComfyUI at {host} failed in {node}: {first or m[1].get('exception_type') or 'no reason given'}"
    if any(isinstance(m, list) and m and m[0] == "execution_interrupted" for m in messages):
        return f"The run was stopped on ComfyUI at {host}"
    return f"ComfyUI at {host} said the run failed, without a reason"


def wait(prompt_id: str, *, stop: threading.Event | None = None, limit: float | None = None) -> dict:
    """Follow one run to its end: its history entry. Raises when it fails, is lost, is canceled or takes too long."""
    limit = timeout_s() if limit is None else limit
    t0, gone, silent = time.monotonic(), 0, 0
    while True:
        if stop is not None and stop.is_set():
            told = cancel(prompt_id)
            raise ComfyCanceled("Canceled" + (f"; ComfyUI at {where()} was told to stop it" if told else
                                              f", but ComfyUI at {where()} did not answer, so it may still finish there"))
        try:
            status, got = _json("GET", "/history/" + quote(prompt_id, safe=""))
            entry = got.get(prompt_id) if status == 200 and isinstance(got, dict) else None
            if isinstance(entry, dict):
                st = entry.get("status") or {}
                if st.get("status_str") == "error" or (st and st.get("completed") is False):
                    raise ComfyError(_failure(entry))
                return entry
            state, _ = queue_state(prompt_id)
            silent = 0
        except ComfyDown:
            silent += 1
            if silent >= 3:
                raise ComfyError(f"ComfyUI at {where()} stopped answering while the run was going. It may still finish there.") from None
            state = "unknown"
        gone = gone + 1 if state == "gone" else 0
        if gone >= GONE_POLLS:
            raise ComfyError(f"ComfyUI at {where()} no longer has this run: it is in neither its queue nor its history "
                             "(it was restarted, or its history was cleared)")
        if time.monotonic() - t0 > limit:
            told = cancel(prompt_id)
            raise ComfyError(f"It took over {int(limit // 60) or 1} minutes on ComfyUI at {where()}, so the run was "
                             + ("stopped there" if told else "left; ComfyUI did not answer the stop") + " (COMFYUI_TIMEOUT)")
        if stop is not None:
            stop.wait(POLL_S)
        else:
            time.sleep(POLL_S)


def saved_file(entry: dict, kind: str) -> dict:
    """The file a finished run saved: {"filename", "subfolder", "type"}. ComfyUI lists saved pictures and videos
    under different keys from node to node (images, gifs, video), so every list of files is looked at."""
    found = []
    outputs = entry.get("outputs") if isinstance(entry.get("outputs"), dict) else {}
    for node in outputs.values():
        for files in (node.values() if isinstance(node, dict) else []):
            for f in (files if isinstance(files, list) else []):
                if isinstance(f, dict) and isinstance(f.get("filename"), str) and "." in f["filename"]:
                    found.append({"filename": f["filename"], "subfolder": str(f.get("subfolder") or ""),
                                  "type": str(f.get("type") or "output")})
    kept = [f for f in found if f["type"] != "temp"] or found

    def ext(f):
        return f["filename"].rsplit(".", 1)[1].lower()

    for group in ((VIDEO_EXT, ANIMATED_EXT) if kind == "video" else (IMAGE_EXT,)):
        for f in kept:
            if ext(f) in group:
                return f
    raise ComfyError(f"ComfyUI at {where()} finished the run but saved no {kind}. The workflow needs a save node for "
                     "it; a run with the same seed as the last one can also come back empty from ComfyUI's cache.")


def fetch(f: dict, stem: str) -> Path:
    """Bring a saved file to this server (the page can't reach the GPU box, and shouldn't)."""
    ext = f["filename"].rsplit(".", 1)[1].lower()
    folder = out_dir() / time.strftime("%Y-%m")
    folder.mkdir(parents=True, exist_ok=True)
    dest = folder / f"{re.sub(r'[^a-z0-9._-]', '-', stem.lower())[:60]}-{uuid.uuid4().hex[:10]}.{ext}"
    tmp = dest.with_suffix(dest.suffix + ".part")
    try:
        status, _, _ = _call("GET", "/view?" + urlencode({"filename": f["filename"], "subfolder": f["subfolder"], "type": f["type"]}),
                             timeout=600, limit=MAX_OUTPUT, into=tmp)
        if status != 200 or tmp.stat().st_size == 0:
            raise ComfyError(f"ComfyUI at {where()} did not hand over the file it saved ({f['filename']}; it answered {status})")
        os.replace(tmp, dest)
    finally:
        tmp.unlink(missing_ok=True)
    return dest


def generate(model_id, prompt: str, *, aspect=None, seed=None, duration=None, negative=None, image: bytes | None = None,
             options=None, stop: threading.Event | None = None) -> dict:
    """One run, from the prompt to a file on this server. Shaped as the agent's tools answer, for the studio."""
    t = get_model(model_id)
    kind = t["kind"]
    if needs_image(t) and not image:
        raise ComfyError(f"{label_of(t)} starts from a picture. Send one with the prompt.")
    aspect, width, height = size_for(t, aspect)
    length = frames_for(t, duration) if kind == "video" else None
    opts = clean_options(t, options)
    if not isinstance(seed, int) or isinstance(seed, bool) or not 0 <= seed < 2 ** 53:
        seed = int.from_bytes(os.urandom(6), "big")
    name = upload_image(image) if needs_image(t) else None
    run = uuid.uuid4().hex[:12]
    graph = fill(t, prompt=prompt, negative=negative, seed=seed, width=width, height=height, length=length, image=name,
                 options=opts, prefix=("video/" if kind == "video" else "") + f"Assimilis/{t['id']}-{run}")
    prompt_id = submit(graph)
    entry = wait(prompt_id, stop=stop)
    path = fetch(saved_file(entry, kind), t["id"])
    out = {"success": True, kind: str(path), "model": f"{label_of(t)} · ComfyUI", "seed": seed, "aspect": aspect,
           "width": width, "height": height, "prompt_id": prompt_id}
    if kind == "video":
        out.update({"frames": length, "fps": t["frames"]["fps"], "seconds": round((length - 1) / t["frames"]["fps"], 2)})
    if opts:
        out["options"] = opts
    return out


# --- what the box is and has ------------------------------------------------------------------------------------

def _gb(n):
    return round(n / 1024 ** 3, 1) if isinstance(n, (int, float)) and not isinstance(n, bool) else None


def reachable(force: bool = False) -> dict:
    """{"ok", "why", "version", "devices"}, asked of ComfyUI at most every 30 s (the model list reads this). A "not
    reachable" is kept 5 s only, so a GPU box that was just switched on is offered as up when the page looks again."""
    key = base_url()
    with _lock:
        if (not force and _up["data"] is not None and _up["key"] == key
                and time.time() - _up["at"] < (30 if _up["data"]["ok"] else 5)):
            return _up["data"]
    out = {"ok": False, "why": "", "version": "", "devices": []}
    try:
        status, got = _json("GET", "/system_stats", timeout=5)
        if status == 200 and isinstance(got, dict) and isinstance(got.get("devices"), list):
            out["ok"] = True
            out["version"] = str((got.get("system") or {}).get("comfyui_version") or "")[:40]
            for d in got["devices"][:8]:
                if isinstance(d, dict):
                    out["devices"].append({"name": str(d.get("name") or "")[:120], "type": str(d.get("type") or "")[:20],
                                           "vram_total_gb": _gb(d.get("vram_total")), "vram_free_gb": _gb(d.get("vram_free"))})
        elif status in (401, 403):
            out["why"] = f"ComfyUI at {where()} asks for a key ({status}). Set COMFYUI_API_KEY."
        else:
            out["why"] = f"The address {where()} answered {status}, not as a ComfyUI does"
    except ComfyError as e:
        out["why"] = str(e)
    with _lock:
        _up.update(at=time.time(), key=key, data=out)
    return out


def _choices(spec):
    """The values a node input takes when it is a list (model files, say); None when it is not a list."""
    if isinstance(spec, list) and spec:
        if isinstance(spec[0], list):
            return spec[0]
        if spec[0] == "COMBO" and len(spec) > 1 and isinstance(spec[1], dict) and isinstance(spec[1].get("options"), list):
            return spec[1]["options"]
    return None


def readiness(t: dict, nodes: dict) -> dict:
    """Which of a workflow's nodes and model files this ComfyUI lacks, from its own /object_info."""
    missing_nodes = sorted({n["class_type"] for n in t["workflow"].values() if n["class_type"] not in nodes})
    names, wrong = _file_names(t)
    missing_files = []
    for slot, spot in (t.get("files") or {}).items():
        info = nodes.get(t["workflow"][str(spot[0])]["class_type"]) or {}
        inputs = info.get("input") if isinstance(info.get("input"), dict) else {}
        spec = (inputs.get("required") or {}).get(spot[1]) or (inputs.get("optional") or {}).get(spot[1])
        have = _choices(spec)
        if have is not None and names[slot] not in have:
            missing_files.append(names[slot])
    return {"ready": not missing_nodes and not missing_files, "missing_nodes": missing_nodes,
            "missing_files": missing_files, **({"settings": wrong} if wrong else {})}


def status(deep: bool = False) -> dict:
    """What the studio says about ComfyUI. With deep, each workflow is checked against the box's nodes and files."""
    if not configured():
        return {"configured": False, "why": "No ComfyUI is set (COMFYUI_BASE_URL)"}
    up = reachable(force=deep)
    found, bad = workflows()
    out = {"configured": True, "where": where(), "ok": up["ok"], "why": up["why"], "version": up["version"],
           "devices": up["devices"], "models": models(), "timeout_s": int(timeout_s())}
    if bad:
        out["left_out"] = bad
    if not (deep and up["ok"]):
        return out
    try:
        state, got = _json("GET", "/queue")
        if state == 200 and isinstance(got, dict):
            out["queue"] = {"running": len(got.get("queue_running") or []), "waiting": len(got.get("queue_pending") or [])}
        state, nodes = _json("GET", "/object_info", timeout=60, limit=256 * 1024 * 1024)
        if state != 200 or not isinstance(nodes, dict) or not nodes:
            raise ComfyError(f"ComfyUI at {where()} did not list its nodes (it answered {state})")
        for m in out["models"]:
            m.update(readiness(found[m["id"][len(PREFIX):]], nodes))
    except ComfyError as e:
        out["check"] = str(e)
    return out
