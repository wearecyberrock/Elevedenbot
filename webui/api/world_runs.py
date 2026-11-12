"""Object World run gate and run journal.

Every object run that reaches the server (MCP tool, HTTP request, native ASCI
code) passes through here:

* ``gate(body)`` decides whether the run may start. A person clicking an
  object's Run button is a ``manual`` run. Runs started by the canvas itself
  (a TRIG wire, a flow, the AI) must carry ``world_approved: true``, which the
  client only sets after the person approved that step. Anything else is
  refused: unknown is not allowed.
* ``journaled(...)`` runs the handler and appends one line to an append-only
  journal with what ran, why, and how it ended. Arguments, bodies, headers and
  URL query strings are never written, because they can hold secrets.

The journal lives in the WebUI state directory and is capped in size.
"""

from __future__ import annotations

import gzip
import json
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit

CAUSES = {"manual", "trigger", "flow", "ai"}
KINDS = {"mcp", "http", "asci"}
JOURNAL_NAME = "world_runs.jsonl"
MAX_BYTES = 512 * 1024      # rotate past this size
KEEP_LINES = 400            # lines kept on rotation
_LOCK = threading.Lock()


def _journal_path() -> Path:
    from api.config import STATE_DIR
    return Path(STATE_DIR) / JOURNAL_NAME


def gate(body) -> dict | None:
    """Return a refusal payload, or None when the run may start."""
    if not isinstance(body, dict):
        return None  # the handler reports the bad body itself
    cause = body.get("world_cause", "manual")
    if cause not in CAUSES:
        return {
            "status": "refused",
            "error": "Unknown run cause; expected one of: " + ", ".join(sorted(CAUSES)),
            "elapsed_ms": 0.0,
        }
    if cause != "manual" and body.get("world_approved") is not True:
        return {
            "status": "needs_approval",
            "needs_approval": True,
            "error": "This run was started by the canvas, not by a click, and was not approved.",
            "elapsed_ms": 0.0,
        }
    return None


def _clip(value, n) -> str:
    text = str(value or "")
    return text if len(text) <= n else text[: n - 1] + "…"


def _target(kind: str, body: dict) -> str:
    if kind == "mcp":
        server = _clip(body.get("server"), 60)
        tool = _clip(body.get("tool"), 80)
        return f"{server} · {tool}" if server else tool
    if kind == "http":
        method = str(body.get("method") or "GET").upper()[:8]
        try:
            parts = urlsplit(str(body.get("url") or ""))
            where = (parts.hostname or "") + (parts.path or "")
        except ValueError:
            where = "(invalid url)"
        return f"{method} {_clip(where, 120)}"
    if kind == "asci":
        return _clip(body.get("language") or "python", 30)
    return ""


def _outcome(payload) -> tuple[str, str]:
    """Map a handler payload to ('ok' | 'error' | 'refused' | 'needs_approval', error text)."""
    if not isinstance(payload, dict):
        return "error", "no JSON response"
    status = payload.get("status")
    err = payload.get("error") or ""
    if status in ("needs_approval", "refused", "disabled"):
        return ("refused" if status != "needs_approval" else "needs_approval"), _clip(err, 200)
    if isinstance(status, int) and status >= 400:
        return "error", _clip(err or f"HTTP {status}", 200)
    if status == "error" or err:
        return "error", _clip(err, 200)
    return "ok", ""


def record(entry: dict) -> None:
    path = _journal_path()
    line = json.dumps(entry, ensure_ascii=False) + "\n"
    with _LOCK:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as fh:
            fh.write(line)
        try:
            if path.stat().st_size > MAX_BYTES:
                lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
                tmp = path.with_suffix(".tmp")
                tmp.write_text("".join(lines[-KEEP_LINES:]), encoding="utf-8")
                tmp.replace(path)
        except OSError:
            pass


def recent(limit: int = 50) -> list[dict]:
    path = _journal_path()
    limit = max(1, min(int(limit or 50), KEEP_LINES))
    with _LOCK:
        if not path.exists():
            return []
        lines = path.read_text(encoding="utf-8").splitlines()
    out = []
    for raw in reversed(lines):
        try:
            out.append(json.loads(raw))
        except ValueError:
            continue
        if len(out) >= limit:
            break
    return out


class _Tee:
    def __init__(self, inner, sink: list):
        self._inner = inner
        self._sink = sink

    def write(self, data):
        self._sink.append(bytes(data))
        return self._inner.write(data)

    def __getattr__(self, name):
        return getattr(self._inner, name)


class ResponseTap:
    """Wraps a request handler and keeps a copy of the response it sends.

    Attribute reads and writes go to the real handler, so the response helpers
    behave exactly as without the tap.
    """

    def __init__(self, inner):
        object.__setattr__(self, "_inner", inner)
        object.__setattr__(self, "tap_status", None)
        object.__setattr__(self, "tap_headers", {})
        object.__setattr__(self, "tap_chunks", [])

    def __getattr__(self, name):
        return getattr(self._inner, name)

    def __setattr__(self, name, value):
        setattr(self._inner, name, value)

    def send_response(self, code, message=None):
        object.__setattr__(self, "tap_status", code)
        return self._inner.send_response(code, message)

    def send_header(self, key, value):
        self.tap_headers[str(key).lower()] = str(value)
        return self._inner.send_header(key, value)

    @property
    def wfile(self):
        return _Tee(self._inner.wfile, self.tap_chunks)

    def payload(self):
        raw = b"".join(self.tap_chunks)
        if self.tap_headers.get("content-encoding") == "gzip":
            try:
                raw = gzip.decompress(raw)
            except OSError:
                return None
        try:
            return json.loads(raw.decode("utf-8")) if raw else None
        except ValueError:
            return None


def journaled(handler, kind: str, body, run):
    """Run ``run(handler)`` with a response tap and journal the outcome."""
    body = body if isinstance(body, dict) else {}
    tap = ResponseTap(handler)
    t0 = time.time()
    try:
        return run(tap)
    finally:
        outcome, err = _outcome(tap.payload())
        try:
            record({
                "ts": round(t0, 3),
                "kind": kind,
                "object_id": _clip(body.get("world_object_id"), 64),
                "object_title": _clip(body.get("world_object_title"), 80),
                "cause": body.get("world_cause", "manual") if body.get("world_cause", "manual") in CAUSES else "unknown",
                "approved": body.get("world_approved") is True,
                "target": _target(kind, body),
                "outcome": outcome,
                "error": err,
                "elapsed_ms": round((time.time() - t0) * 1000, 1),
            })
        except OSError:
            pass  # journaling must never break the run itself
