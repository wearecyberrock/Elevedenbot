"""Handler: POST to the Assimilis engine's loopback door /api/public/holo/browser with the HUD token.

Settings (environment of the Hermes process), the same as hud_display:
  ASSIMILIS_HOLO_BROWSER_URL  default http://127.0.0.1:8787/api/public/holo/browser
  ASSIMILIS_HUD_TOKEN / ASSIMILIS_HUD_TOKEN_FILE  the engine's HUD token
"""
import json
import os
import urllib.request
from pathlib import Path

URL = os.environ.get("ASSIMILIS_HOLO_BROWSER_URL", "http://127.0.0.1:8787/api/public/holo/browser")


def _token() -> str:
    value = os.environ.get("ASSIMILIS_HUD_TOKEN", "")
    if value:
        return value
    path = os.environ.get("ASSIMILIS_HUD_TOKEN_FILE") or str(
        Path(os.environ.get("HERMES_WEBUI_STATE_DIR") or (Path.home() / ".hermes" / "webui")) / "hud_token")
    try:
        return Path(path).read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def canvas_browser(args: dict, **kwargs) -> str:
    body = {k: args[k] for k in ("op", "url", "x", "y", "text", "key", "dy") if k in args and args[k] is not None}
    body["id"] = str(args.get("tab") or "agent")
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "X-Assimilis-Hud-Token": _token()})
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            res = json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try:
            res = json.loads(e.read().decode())
        except Exception:
            res = {"error": f"HTTP {e.code}"}
    except Exception as e:
        return json.dumps({"error": f"Assimilis canvas unreachable: {e}"})
    if isinstance(res, dict) and res.get("text") and len(res["text"]) > 12000:
        res["text"] = res["text"][:12000]
        res["truncated"] = True
    return json.dumps(res)
