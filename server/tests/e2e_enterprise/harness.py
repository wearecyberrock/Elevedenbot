"""Canonical Opaque-Box Test Harness & Dual Tenant Isolation Sandbox (`webui/tests/e2e_enterprise/harness.py`).

Enforces Single-Module Identity (`api.world_*`) and Dual Tenant Isolation (`at_root()` + env vars)
so every test runs inside an isolated temporary directory with zero external network or repo side effects.
"""
from __future__ import annotations

import base64
import contextlib
import io
import json
import os
import re
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile
import zlib
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[3]
WEBUI_ROOT = REPO_ROOT / "server"
AGENT_ROOT = REPO_ROOT / "ElevEden Platform" / "eden-agent"
CONTROLPLANE_ROOT = REPO_ROOT / "controlplane"

# Prepend `<repo>/webui` at index 0 so `from api import world_*` is the single canonical module identity
for _p in (REPO_ROOT, CONTROLPLANE_ROOT, AGENT_ROOT, WEBUI_ROOT):
    if str(_p) in sys.path:
        sys.path.remove(str(_p))
    sys.path.insert(0, str(_p))


class EnterpriseSandbox:
    """Isolated temporary directory context manager for multi-domain enterprise testing."""

    def __init__(self, prefix: str = "assimilis_e2e_"):
        self._tmp = tempfile.TemporaryDirectory(prefix=prefix)
        self.root = Path(self._tmp.name)
        self._stack = contextlib.ExitStack()
        self._saved_env: dict[str, str | None] = {}
        self._saved_state_dir: Any = None
        self._saved_mem_root: Any = None

    def __enter__(self) -> "EnterpriseSandbox":
        import api.config as api_config
        from api import (
            world_booking,
            world_canvas,
            world_chatwoot,
            world_erp,
            world_hrms,
            world_memory,
            world_messaging,
            world_notebook,
            world_poster,
            world_projects,
            world_promises,
            world_records,
            world_seo,
            world_studio,
            world_superset,
            world_workspace,
        )

        env_map = {
            "HERMES_WEBUI_STATE_DIR": str(self.root),
            "ASSIMILIS_ERP_DIR": str(self.root / "erp"),
            "ASSIMILIS_HRMS_DIR": str(self.root / "hrms"),
            "ASSIMILIS_SUPERSET_DIR": str(self.root / "superset"),
            "ASSIMILIS_CHATWOOT_DIR": str(self.root / "chatwoot"),
            "ASSIMILIS_MESSAGING_DIR": str(self.root / "messaging"),
            "ASSIMILIS_POSTER_DIR": str(self.root / "poster"),
            "ASSIMILIS_PROJECTS_DIR": str(self.root / "projects"),
            "ASSIMILIS_BOOKING_DIR": str(self.root / "booking"),
            "ASSIMILIS_PROMISES_DIR": str(self.root / "promises"),
            "ASSIMILIS_SEO_DIR": str(self.root / "seo"),
            "ASSIMILIS_STUDIO_DIR": str(self.root / "studio"),
            "ASSIMILIS_WORKSPACE_DIR": str(self.root / "workspace"),
            "ASSIMILIS_NOTEBOOK_DIR": str(self.root / "notebook"),
            "ASSIMILIS_WORLD_CANVAS_DIR": str(self.root / "canvas"),
        }
        for sub in env_map.values():
            Path(sub).mkdir(parents=True, exist_ok=True)
        (self.root / "records").mkdir(parents=True, exist_ok=True)
        (self.root / "memory").mkdir(parents=True, exist_ok=True)

        for k, v in env_map.items():
            self._saved_env[k] = os.environ.get(k)
            os.environ[k] = v

        self._saved_state_dir = getattr(api_config, "STATE_DIR", None)
        api_config.STATE_DIR = self.root
        self._saved_mem_root = getattr(world_memory, "_root", None)
        world_memory._root = lambda: self.root / "memory"

        self._stack.__enter__()
        for mod, sub in (
            (world_records, self.root / "records"),
            (world_erp, self.root / "erp"),
            (world_hrms, self.root / "hrms"),
            (world_superset, self.root / "superset"),
            (world_chatwoot, self.root / "chatwoot"),
            (world_messaging, self.root / "messaging"),
            (world_poster, self.root / "poster"),
            (world_projects, self.root / "projects"),
            (world_booking, self.root / "booking"),
            (world_promises, self.root / "promises"),
        ):
            if hasattr(mod, "at_root"):
                self._stack.enter_context(mod.at_root(sub))
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        import api.config as api_config
        from api import world_memory

        try:
            self._stack.__exit__(exc_type, exc_val, exc_tb)
        finally:
            for k, old_v in self._saved_env.items():
                if old_v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = old_v
            if self._saved_state_dir is not None:
                api_config.STATE_DIR = self._saved_state_dir
            if self._saved_mem_root is not None:
                world_memory._root = self._saved_mem_root
            self._tmp.cleanup()


def call_world(mod: Any, body: Any) -> tuple[dict[str, Any], int]:
    """Normalize `(dict, int)` and `world_superset`'s bare dict / `SupersetError` into `(payload, status)`."""
    try:
        out = mod.handle(body)
    except Exception as exc:
        return {"error": str(exc)}, 400
    if isinstance(out, tuple) and len(out) == 2:
        payload, status = out
        return (payload if isinstance(payload, dict) else {"result": payload}), int(status)
    if isinstance(out, dict):
        return out, (400 if "error" in out and not out.get("ok") else 200)
    return {"result": out}, 200


def extract_pdf_text(pdf_bytes: bytes) -> str:
    """Decompress FlateDecode streams from raw PDF bytes and return extracted ASCII text."""
    chunks: list[str] = []
    for m in re.finditer(rb"stream\r?\n([\s\S]*?)\r?\nendstream", pdf_bytes):
        raw_stream = m.group(1)
        try:
            decomp = zlib.decompress(raw_stream)
            chunks.append(decomp.decode("latin1", errors="ignore"))
        except Exception:
            chunks.append(raw_stream.decode("latin1", errors="ignore"))
    return "\n".join(chunks)


class EnterpriseTestCase(unittest.TestCase):
    """Base TestCase that automatically enters an isolated `EnterpriseSandbox` per test."""

    def setUp(self) -> None:
        super().setUp()
        self.sandbox = EnterpriseSandbox()
        self.sandbox.__enter__()
        self.root = self.sandbox.root

    def tearDown(self) -> None:
        self.sandbox.__exit__(None, None, None)
        super().tearDown()
