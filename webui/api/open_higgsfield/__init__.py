"""Open Higgsfield's model catalog and settings parser, for the World's studio (copy-first, 2026-11-17).

The original is copied whole into components/open-higgsfield/ (wide-trace/open-higgsfield, commit b16a0efe4d7e, no
licence file: NOTICE.md). Its catalog comes here as catalog.json, made from its own TypeScript files by
webui/scripts/gen_open_higgsfield.mjs; the browser loads the same files as static/vendor/open-higgsfield/.

* parse_settings is a line-for-line port of src/generation/catalog/parse-settings.ts, with its error text kept.
* get_model is index.ts's getModel, with its error text kept.
* HERE says which catalog models this server can run itself. Open Higgsfield sends every run to Higgsfield's own
  platform with the owner's key; Assimilis runs through the agent's own backends instead. A model is listed only
  where the agent's FAL catalog has the same model and version (same endpoint family), so a run is what the name
  says. The rest stay in the picker, marked as not on this server.
"""

from __future__ import annotations

import json
from pathlib import Path

_CATALOG = json.loads((Path(__file__).with_name("catalog.json")).read_text(encoding="utf-8"))
SOURCE = _CATALOG["source"]
MODELS: list[dict] = _CATALOG["models"]
_BY_ID = {m["id"]: m for m in MODELS}

# Catalog id -> the agent's own backend for the same model. Images: a model id in the image tool's FAL catalog
# (tools/image_generation_catalog.py). Videos: a family id in the FAL video plugin (plugins/video_gen/fal).
HERE: dict[str, tuple[str, str]] = {
    # images: Open Higgsfield's path -> the same FAL endpoint
    "flux-2": ("image", "fal-ai/flux-2-pro"),                          # "flux-2-pro"
    "z-image-turbo": ("image", "fal-ai/z-image/turbo"),                # "z-image/turbo"
    "recraft-4.1": ("image", "fal-ai/recraft/v4.1/text-to-image"),     # "recraft/v4.1/text-to-image"
    # videos
    "seedance-2.5": ("video", "seedance-2.5"),                         # bytedance/seedance-2.5
    "seedance-2": ("video", "seedance-2.0"),                           # bytedance/seedance-2.0
    "seedance-2-mini": ("video", "seedance-2.0-mini"),                 # bytedance/seedance-2.0/mini
    "kling-3-std": ("video", "kling-v3"),                              # Kling 3.0 standard
    "kling-3-pro": ("video", "kling-v3-pro"),                          # Kling 3.0 pro
    "kling-3-4k": ("video", "kling-v3-4k"),                            # Kling 3.0 4K
    "kling-o3": ("video", "kling-o3"),                                 # Kling O3 (here from text, not first-last frame)
    "wan-3": ("video", "wan-3.0"),                                     # alibaba/wan-3.0
    "wan-3-prime": ("video", "wan-3.0-prime"),                         # alibaba/wan-3.0-prime
    "happy-horse-1.1": ("video", "happy-horse"),                       # alibaba/happy-horse/v1.1
    "minimax-h3": ("video", "minimax-h3"),                             # minimax/h3
    "flux-3": ("video", "flux-3"),                                     # blackforestlabs/flux-3
    "ltx-2.5-fast": ("video", "ltx-2.5"),                              # lightricks/ltx-2.5/.../fast
    "pixverse-6": ("video", "pixverse-v6"),                            # pixverse v6
    "grok-imagine-video-1.5": ("video", "grok-imagine-1.5"),           # xai/grok-imagine-video/v1.5 (here from text)
}


class CatalogError(ValueError):
    pass


def get_model(model_id) -> dict:
    model = _BY_ID.get(str(model_id or ""))
    if not model:
        raise CatalogError(f"Unknown model: {model_id}")
    return model


def parse_settings(model: dict, raw) -> dict:
    """parse-settings.ts: each setting the model declares, from raw or its default; anything else is dropped."""
    raw = raw if isinstance(raw, dict) else {}
    out: dict = {}
    for key, field in model["settings"].items():
        value = raw.get(key)
        if field["type"] == "enum":
            picked = value if isinstance(value, str) else field["default"]
            if picked not in field["values"]:
                raise CatalogError(f"Invalid {key}")
            out[key] = picked
            continue
        if field["type"] == "range":
            is_number = isinstance(value, (int, float)) and not isinstance(value, bool)
            picked = value if is_number else field["default"]
            if picked < field["min"] or picked > field["max"]:
                raise CatalogError(f"Invalid {key}")
            out[key] = picked
            continue
        out[key] = value if isinstance(value, bool) else field["default"]
    return out


def runs_here(model_id) -> tuple[str, str] | None:
    return HERE.get(str(model_id or ""))
