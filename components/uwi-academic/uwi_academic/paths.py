"""Where UWI Academic keeps its data and secrets.

One place for every path, so the component runs from any checkout and each
account can be given its own folders. Defaults match the production layout:

* data (database, downloaded materials, quizzes): ``<component>/data``,
  overridden by ``UWI_ACADEMIC_DATA``;
* secrets (credential vault, session cache, encryption key): ``~/.hermes/vault``
  for the account the server runs as, overridden by ``UWI_ACADEMIC_VAULT_DIR``.
"""
from __future__ import annotations

import os
from pathlib import Path

COMPONENT_ROOT = Path(__file__).resolve().parent.parent


def data_root() -> Path:
    return Path(os.environ.get("UWI_ACADEMIC_DATA") or (COMPONENT_ROOT / "data"))


def vault_dir() -> Path:
    return Path(os.environ.get("UWI_ACADEMIC_VAULT_DIR") or (Path.home() / ".hermes" / "vault"))


def timetable_seed_path() -> Path:
    return Path(os.environ.get("UWI_ACADEMIC_TIMETABLE_SEED")
                or (Path.home() / "workspace" / "hes-timetable-import.json"))


def db_path() -> Path:
    return data_root() / "uwi_academic.db"


def storage_root() -> Path:
    return data_root() / "storage"


def quizzes_dir() -> Path:
    return data_root() / "quizzes"
