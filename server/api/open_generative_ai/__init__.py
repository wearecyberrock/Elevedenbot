"""Open Generative AI's own MuAPI client and model catalog, for the World's studio (copy-first, 2026-11-17).

The original is copied into components/open-generative-ai/ (Anil-matcha/Open-Generative-AI, MIT, commit
b57f02f7ad77; NOTICE.md). Its studio package's MuAPI client (packages/studio/src/muapi.js) and the 20 files it
imports (the catalog of 91 image and 121 video models, the payload builders and the polling helper) are plain
JavaScript; webui/scripts/gen_open_generative_ai.mjs copies them unchanged into engine/, and run.mjs (ours) runs them
in Node, one process per request:

* catalog(): each text-to-image and text-to-video model with the settings its own studio offers for it.
* generate(): a run through its own generateImage / generateVideo, which build MuAPI's payload, submit it and poll
  for the result exactly as Open Generative AI does.

What the studio keeps of its own: the key. Open Generative AI asks each user for a MuAPI key in the browser; here
the owner puts it in the server's MUAPI_API_KEY setting, and it goes to the worker inside the one request and from
there only to MuAPI. The worker can reach no other address. Every run costs what MuAPI charges the owner.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
RUN = HERE / "run.mjs"
GENERATED = json.loads((HERE / "engine" / "GENERATED.json").read_text(encoding="utf-8"))
SOURCE = GENERATED["source"]
KEY_ENV = "MUAPI_API_KEY"
TEST_BASE_ENV = "ASSIMILIS_MUAPI_TEST_BASE"     # tests only: a stand-in MuAPI on this machine
KEEP_ENV = ("PATH", "HOME", "LANG", "LC_ALL", "LC_CTYPE", "TZ", "TMPDIR", "SYSTEMROOT")
PREFIX = "ogai:"                                # how the studio names these models, beside Open Higgsfield's


class OgaiError(Exception):
    pass


def node_path() -> str | None:
    return os.environ.get("OGAI_NODE") or shutil.which("node")


def has_key() -> bool:
    return bool(os.environ.get(KEY_ENV, "").strip())


def _call(msg: dict, timeout: float) -> dict:
    node = node_path()
    if not node:
        raise OgaiError("Open Generative AI's catalog runs in Node, and Node isn't installed on this server")
    env = {k: os.environ[k] for k in KEEP_ENV if k in os.environ}
    try:
        p = subprocess.run([node, str(RUN)], input=json.dumps(msg), capture_output=True, text=True, timeout=timeout,
                           env=env, cwd=str(HERE))
    except subprocess.TimeoutExpired:
        raise OgaiError("MuAPI took too long; the run was stopped here (it may still finish and be charged there)") from None
    try:
        out = json.loads((p.stdout or "").strip().splitlines()[-1])
    except (ValueError, IndexError):
        raise OgaiError("Open Generative AI's client gave no answer") from None
    if not out.get("ok"):
        raise OgaiError(str(out.get("error") or "It failed")[:400])
    return out


_CATALOG: dict | None = None


def catalog() -> dict:
    """{"image": [...], "video": [...]}: each model's id, name, provider, shapes, sizes or lengths, extra settings."""
    global _CATALOG
    if _CATALOG is None:
        out = _call({"op": "catalog"}, timeout=60)
        _CATALOG = {"image": out["image"], "video": out["video"]}
    return _CATALOG


def get_model(model_id: str) -> tuple[str, dict]:
    """(kind, model) for a studio id like "ogai:nano-banana"."""
    mid = str(model_id or "")
    mid = mid[len(PREFIX):] if mid.startswith(PREFIX) else mid
    for kind in ("image", "video"):
        for m in catalog()[kind]:
            if m["id"] == mid:
                return kind, m
    raise OgaiError(f"Open Generative AI's catalog has no model \"{mid[:80]}\"")


def clean_settings(model: dict, kind: str, raw) -> dict:
    """Only the settings this model offers, each one of its allowed values (run.mjs checks them again, with Open
    Generative AI's own normalizer)."""
    s = raw if isinstance(raw, dict) else {}
    out: dict = {}
    if s.get("aspect_ratio") in model.get("aspects", []):
        out["aspect_ratio"] = s["aspect_ratio"]
    if kind == "image" and model.get("sizeField") and s.get(model["sizeField"]) in model.get("sizes", []):
        out[model["sizeField"]] = s[model["sizeField"]]
    if kind == "video":
        if s.get("resolution") in model.get("resolutions", []):
            out["resolution"] = s["resolution"]
        if str(s.get("duration")) in [str(d) for d in model.get("durations", [])]:
            out["duration"] = s["duration"]
    for x in model.get("extra", []):
        v = s.get(x["key"])
        if v is None:
            continue
        if x.get("enum") is not None:
            if v in x["enum"]:
                out[x["key"]] = v
        elif x["type"] == "boolean":
            if isinstance(v, bool):
                out[x["key"]] = v
        elif x["type"] in ("int", "integer", "number", "float"):
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                out[x["key"]] = v
        elif isinstance(v, str):
            out[x["key"]] = v[:2000]
    return out


def generate(kind: str, model: dict, prompt: str, settings: dict) -> dict:
    """One run through Open Generative AI's own client. Shaped as the agent's tools answer, for the studio's _run."""
    key = os.environ.get(KEY_ENV, "").strip()
    if not key:
        raise OgaiError(f"No MuAPI key on this server. The owner sets {KEY_ENV} to use Open Generative AI's catalog")
    msg = {"op": "generate", "kind": kind, "model": model["id"], "prompt": prompt, "settings": settings, "key": key}
    base = os.environ.get(TEST_BASE_ENV, "").strip()
    if base:
        msg["base"] = base
    out = _call(msg, timeout=900 if kind == "video" else 240)
    return {"success": True, kind: out["url"], "model": out.get("endpoint") or model["id"]}
