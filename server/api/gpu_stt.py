"""Speech to text on a GPU machine (from wearecyberrock/jarvis_ai's worker/stt_server.py, MIT).

When ``ASSIMILIS_STT_WORKER_URL`` is set (e.g. http://192.168.1.20:8768, or a Tailscale address), recorded speech is
sent to that worker's ``POST /stt`` (raw 16 kHz mono 16-bit audio; header ``x-jarvis-token`` from
``ASSIMILIS_STT_WORKER_TOKEN``) and its big Whisper model answers in a fraction of a second. If the worker is off or
fails, the caller falls back to the usual transcriber, exactly as jarvis_ai falls back to its local model. So the
same code runs on a laptop, the VPS and a GPU box: having a GPU is a setting, not a different build.

The worker itself: ``server/gpu-worker/stt_server.py`` (run it on the GPU machine).
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import urllib.error
import urllib.request

TIMEOUT = float(os.getenv("ASSIMILIS_STT_WORKER_TIMEOUT", "20"))


def configured() -> bool:
    return bool(os.getenv("ASSIMILIS_STT_WORKER_URL", "").strip())


def _pcm16k(path: str) -> bytes | None:
    """Any recording (webm, ogg, wav, mp3) as raw 16 kHz mono s16le, through ffmpeg."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None
    try:
        out = subprocess.run([ffmpeg, "-v", "error", "-i", path, "-f", "s16le", "-ac", "1", "-ar", "16000", "-"],
                             capture_output=True, timeout=60, check=True)
    except (subprocess.SubprocessError, OSError):
        return None
    return out.stdout


def transcribe(path: str) -> str | None:
    """The transcript from the GPU worker, or None (not set up, unreachable, or failed): then use the usual one."""
    url = os.getenv("ASSIMILIS_STT_WORKER_URL", "").strip().rstrip("/")
    if not url:
        return None
    pcm = _pcm16k(path)
    if pcm is None:
        return None
    req = urllib.request.Request(url + "/stt", data=pcm, method="POST",
                                 headers={"Content-Type": "application/octet-stream",
                                          "x-jarvis-token": os.getenv("ASSIMILIS_STT_WORKER_TOKEN", "")})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            data = json.loads(resp.read() or b"{}")
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return None
    text = data.get("text") if isinstance(data, dict) else None
    return str(text).strip() if isinstance(text, str) else None
