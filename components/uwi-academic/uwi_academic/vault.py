"""Secure credential vault for UWI Mona VLE access.
Ensures credentials live in an isolated chmod 600 file and are never leaked to logs or stdout.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

DEFAULT_VAULT_PATH = Path("/root/.hermes/vault/uwi.json")
DEFAULT_SESSION_CACHE_PATH = Path("/root/.hermes/vault/uwi_session.json")


@dataclass(frozen=True)
class UwiCredentials:
    username: str
    password: str
    vle_base_url: str = "https://vle.mona.uwi.edu"
    moodle_user_id: Optional[int] = 24975
    full_name: str = "Shakir Russell"

    def __repr__(self) -> str:
        # Prevent accidental leakage in logs/traces
        return f"UwiCredentials(user='{self.username}', base='{self.vle_base_url}', full_name='{self.full_name}')"

    def __str__(self) -> str:
        return self.__repr__()


class UwiVault:
    def __init__(self, vault_path: Optional[Path] = None):
        self.vault_path = Path(vault_path or DEFAULT_VAULT_PATH)

    def is_configured(self) -> bool:
        return self.vault_path.exists() and self.vault_path.stat().st_size > 0

    def load_credentials(self) -> UwiCredentials:
        if not self.vault_path.exists():
            raise FileNotFoundError(
                f"UWI credential vault not found at {self.vault_path}. "
                "Please configure credentials securely."
            )

        # Enforce secure file permissions (0600 or 0400)
        mode = self.vault_path.stat().st_mode & 0o777
        if mode not in (0o600, 0o400):
            try:
                os.chmod(self.vault_path, 0o600)
            except OSError:
                pass

        try:
            with open(self.vault_path, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception as e:
            raise ValueError(f"Failed to read UWI credential vault: {e}") from e

        username = data.get("username")
        password = data.get("password")
        if not username or not password:
            raise ValueError("UWI credentials vault missing username or password.")

        return UwiCredentials(
            username=str(username),
            password=str(password),
            vle_base_url=data.get("vle_base_url", "https://vle.mona.uwi.edu"),
            moodle_user_id=data.get("moodle_user_id", 24975),
            full_name=data.get("full_name", "Shakir Russell"),
        )

    def save_session_cookies(self, cookies: dict, sesskey: Optional[str] = None) -> None:
        cache_path = DEFAULT_SESSION_CACHE_PATH
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "cookies": cookies,
            "sesskey": sesskey,
            "cached_at": __import__("time").time(),
        }
        with open(cache_path, "w", encoding="utf-8") as f:
            json.dump(payload, f)
        os.chmod(cache_path, 0o600)

    def load_session_cookies(self, max_age_seconds: int = 14400) -> Optional[tuple[dict, Optional[str]]]:
        cache_path = DEFAULT_SESSION_CACHE_PATH
        if not cache_path.exists():
            return None
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            cached_at = data.get("cached_at", 0)
            if __import__("time").time() - cached_at > max_age_seconds:
                return None
            return data.get("cookies", {}), data.get("sesskey")
        except Exception:
            return None
