"""The student's profile: name, student ID, programme and faculty.

These are personal details, so they live in a private file beside the vault
(``<vault dir>/uwi_profile.json``, mode 600), never in the code. Set them with
``python -m uwi_academic.cli profile-set``. Missing fields stay empty.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Optional

from . import paths
from .vault import _write_private

DEFAULT_INSTITUTION = "University of the West Indies, Mona"
DEFAULT_VLE_URL = "https://vle.mona.uwi.edu"
FIELDS = ("name", "student_id", "program", "faculty", "institution", "vle_url")


def profile_path() -> Path:
    return paths.vault_dir() / "uwi_profile.json"


def load_profile(path: Optional[Path] = None) -> dict:
    p = Path(path or profile_path())
    data: dict = {}
    if p.exists():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            data = {}
    profile = {k: str(data.get(k) or "") for k in FIELDS}
    profile["institution"] = profile["institution"] or DEFAULT_INSTITUTION
    profile["vle_url"] = profile["vle_url"] or DEFAULT_VLE_URL
    return profile


def save_profile(updates: dict, path: Optional[Path] = None) -> dict:
    p = Path(path or profile_path())
    current = load_profile(p)
    for key in FIELDS:
        if updates.get(key) is not None:
            current[key] = str(updates[key]).strip()
    _write_private(p, json.dumps(current, indent=2).encode("utf-8"))
    return current
