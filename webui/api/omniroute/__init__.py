"""OmniRoute's own gateway, routing engine, price table and Caveman compression, for the World's routing card
(copy-first, 2026-11-17).

The originals are copied into components/omniroute/ (diegosouzapw/OmniRoute, MIT, commit 16c9247c236d; NOTICE.md).
webui/scripts/gen_omniroute.mjs makes engine/*.mjs from their TypeScript (types erased, nothing else changed) and
vendor/js-yaml/ from js-yaml 5.4.2 (MIT), and run.mjs runs them in Node:

* the self-hosted OpenAI-compatible gateway (open-sse/services/selfHostedEntry.ts), with its provider adapters
  (OpenAI, Anthropic and local) and its deterministic routing engine (routingStrategies.ts: blacklist, whitelist,
  the cooldown breaker, cheapest first, fastest first and the fallback chain, each decision explained in one line);
* Caveman compression (open-sse/services/compression/caveman.ts, with every language's rule files);
* the price table (src/shared/constants/pricing.ts: 40 providers, about a thousand models).

OmniRoute's own tests for these files run against the build (tests/test_world_omniroute.py). Three small stand-ins are
ours or cut from the original (shims/): see each one's header for why.

The worker stays running, as the gateway expects, so the breaker and the latency samples carry from one request to
the next and reset when it restarts. It gets only PATH, HOME, the locale and the time zone from this process's
environment; provider keys go to it inside each request and nowhere else.
"""
from __future__ import annotations

import json
import os
import queue
import shutil
import subprocess
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
RUN = HERE / "run.mjs"
ENGINE = HERE / "engine"
GENERATED = json.loads((HERE / "GENERATED.json").read_text(encoding="utf-8"))
SOURCE = GENERATED["source"]
ASSIMILIS_BASE = "http://assimilis.model/v1"
KEEP_ENV = ("PATH", "HOME", "LANG", "LC_ALL", "LC_CTYPE", "TZ", "TMPDIR", "SYSTEMROOT")


class OmniRouteError(Exception):
    pass


def node_path() -> str | None:
    return os.environ.get("OMNIROUTE_NODE") or shutil.which("node")


class Worker:
    """One Node process running run.mjs; one request at a time."""

    def __init__(self) -> None:
        self._proc: subprocess.Popen | None = None
        self._lines: queue.Queue = queue.Queue()
        self._lock = threading.Lock()
        self._next = 0

    def _start(self) -> None:
        node = node_path()
        if not node:
            raise OmniRouteError("The routing card runs OmniRoute's gateway in Node, and Node isn't installed on this server.")
        env = {k: os.environ[k] for k in KEEP_ENV if k in os.environ}
        # cwd is the engine folder: OmniRoute's rule loader looks for open-sse/services/compression/rules from there.
        self._proc = subprocess.Popen([node, str(RUN)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                      stderr=subprocess.DEVNULL, text=True, bufsize=1, env=env, cwd=str(ENGINE))
        lines = self._lines = queue.Queue()
        proc = self._proc

        def read() -> None:
            for line in proc.stdout:
                lines.put(line)
            lines.put(None)
        threading.Thread(target=read, name="omniroute-worker", daemon=True).start()

    def stop(self) -> None:
        proc, self._proc = self._proc, None
        if proc and proc.poll() is None:
            proc.kill()

    def call(self, msg: dict, on_model=None, timeout: float = 240.0) -> dict:
        with self._lock:
            if not self._proc or self._proc.poll() is not None:
                self._start()
            self._next += 1
            mid = self._next
            try:
                self._proc.stdin.write(json.dumps({**msg, "id": mid}) + "\n")
                self._proc.stdin.flush()
            except (BrokenPipeError, OSError):
                self.stop()
                raise OmniRouteError("OmniRoute's worker stopped; try again.") from None
            end = time.monotonic() + timeout
            while True:
                left = end - time.monotonic()
                if left <= 0:
                    self.stop()     # its state is lost with it, as on any restart
                    raise OmniRouteError("OmniRoute's gateway took too long and was stopped.")
                try:
                    line = self._lines.get(timeout=left)
                except queue.Empty:
                    continue
                if line is None:
                    self.stop()
                    raise OmniRouteError("OmniRoute's worker stopped; try again.")
                try:
                    out = json.loads(line)
                except ValueError:
                    continue
                if out.get("id") != mid:
                    continue
                if out.get("need") == "model":
                    status, answer = (on_model(out.get("body") or {}) if on_model else
                                      (502, {"error": {"message": "the server's own model isn't available here"}}))
                    self._proc.stdin.write(json.dumps({"id": mid, "call": out.get("call"), "status": status,
                                                       "json": answer}) + "\n")
                    self._proc.stdin.flush()
                    continue
                if not out.get("ok"):
                    raise OmniRouteError(str(out.get("error") or "OmniRoute's worker gave no answer"))
                return out


WORKER = Worker()


def route(providers: list, strategy: dict, body: dict, pin: str | None = None, compress: dict | None = None,
          on_model=None, timeout: float = 240.0) -> dict:
    """OmniRoute's handleSelfHostedCompletions: {status, body, decision, attempts, compression}."""
    return WORKER.call({"op": "route", "providers": providers, "strategy": strategy or {}, "body": body,
                        **({"pin": pin} if pin else {}), **({"compress": compress} if compress else {})},
                       on_model=on_model, timeout=timeout)


def compress(body: dict, intensity: str = "lite", language: str | None = None) -> dict:
    """OmniRoute's cavemanCompress: {compressed, body, stats}."""
    return WORKER.call({"op": "compress", "body": body, "intensity": intensity,
                        **({"language": language} if language else {})}, timeout=60)


_PRICES: dict | None = None


def prices() -> dict:
    """OmniRoute's price table: {provider: {model: {input, output, cached?, ...}}} in dollars per million tokens."""
    global _PRICES
    if _PRICES is None:
        _PRICES = WORKER.call({"op": "prices"}, timeout=60)["pricing"]
    return _PRICES
