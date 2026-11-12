"""Credential vault for UWI Mona VLE access.

The vault holds the student's VLE username and password, and a cache of the
logged-in session cookies. Both are secrets: whoever holds them can act as the
student. They are stored encrypted (Fernet, from the ``cryptography`` package)
in files readable only by their owner (mode 600).

Encryption key, in order of preference:

1. ``UWI_ACADEMIC_VAULT_KEY``: a Fernet key supplied by the service manager
   (for example a systemd credential). The key then never sits beside the vault.
2. ``<vault dir>/uwi.key``: created on first save, mode 600. This protects a
   vault file that is copied or backed up on its own, but not someone who can
   read the whole folder.

Older vaults written as plain JSON still load, so nothing breaks on upgrade.
``is_encrypted()`` reports them, and ``python -m uwi_academic.cli vault-migrate``
rewrites them encrypted.
"""
from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from . import paths

KEY_ENV = "UWI_ACADEMIC_VAULT_KEY"
VAULT_FORMAT = "uwi-vault-v2"
DEFAULT_VLE_URL = "https://vle.mona.uwi.edu"


def default_vault_path() -> Path:
    return paths.vault_dir() / "uwi.json"


@dataclass(frozen=True)
class UwiCredentials:
    username: str
    password: str
    vle_base_url: str = DEFAULT_VLE_URL
    moodle_user_id: Optional[int] = None
    full_name: str = ""

    def __repr__(self) -> str:
        # Never print the password, even in logs or tracebacks.
        return f"UwiCredentials(user='{self.username}', base='{self.vle_base_url}')"

    def __str__(self) -> str:
        return self.__repr__()


class VaultError(ValueError):
    """The vault exists but cannot be used (unreadable, tampered, wrong key)."""


def _write_private(path: Path, data: bytes) -> None:
    if not path.parent.exists():
        path.parent.mkdir(parents=True, mode=0o700)
    tmp = path.with_name(path.name + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
    except Exception:
        tmp.unlink(missing_ok=True)
        raise
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


def _tighten(path: Path) -> None:
    mode = path.stat().st_mode & 0o777
    if mode & 0o077:
        os.chmod(path, 0o600)


class UwiVault:
    def __init__(self, vault_path: Optional[Path] = None):
        self.vault_path = Path(vault_path or default_vault_path())
        self.session_cache_path = self.vault_path.with_name("uwi_session.json")
        self.key_path = self.vault_path.with_name("uwi.key")

    # ---- key ---------------------------------------------------------------

    def _fernet(self, create: bool):
        try:
            from cryptography.fernet import Fernet
        except ImportError as exc:  # pragma: no cover - depends on install
            raise VaultError("The 'cryptography' package is needed to use the UWI vault.") from exc
        env_key = os.environ.get(KEY_ENV, "").strip()
        if env_key:
            return Fernet(env_key.encode("ascii"))
        if self.key_path.exists():
            _tighten(self.key_path)
            return Fernet(self.key_path.read_bytes().strip())
        if not create:
            raise VaultError(
                f"The vault is encrypted but no key was found (set {KEY_ENV} or restore {self.key_path})."
            )
        key = Fernet.generate_key()
        _write_private(self.key_path, key)
        return Fernet(key)

    def _seal(self, payload: dict) -> bytes:
        token = self._fernet(create=True).encrypt(json.dumps(payload).encode("utf-8"))
        return json.dumps({"format": VAULT_FORMAT, "token": token.decode("ascii")}).encode("utf-8")

    def _open(self, raw: dict) -> dict:
        from cryptography.fernet import InvalidToken
        try:
            plain = self._fernet(create=False).decrypt(str(raw.get("token", "")).encode("ascii"))
        except InvalidToken as exc:
            raise VaultError("The vault could not be decrypted (wrong key or the file was changed).") from exc
        return json.loads(plain.decode("utf-8"))

    # ---- credentials ---------------------------------------------------------

    def is_configured(self) -> bool:
        return self.vault_path.exists() and self.vault_path.stat().st_size > 0

    def _read_raw(self) -> dict:
        _tighten(self.vault_path)
        try:
            return json.loads(self.vault_path.read_text(encoding="utf-8"))
        except Exception as exc:
            raise VaultError(f"Failed to read the UWI credential vault: {exc}") from exc

    def is_encrypted(self) -> bool:
        return self.is_configured() and self._read_raw().get("format") == VAULT_FORMAT

    def load_credentials(self) -> UwiCredentials:
        if not self.vault_path.exists():
            raise FileNotFoundError(
                f"UWI credential vault not found at {self.vault_path}. "
                "Set credentials with: python -m uwi_academic.cli vault-set"
            )
        raw = self._read_raw()
        data = self._open(raw) if raw.get("format") == VAULT_FORMAT else raw
        username = data.get("username")
        password = data.get("password")
        if not username or not password:
            raise VaultError("The UWI vault is missing the username or password.")
        user_id = data.get("moodle_user_id")
        return UwiCredentials(
            username=str(username),
            password=str(password),
            vle_base_url=str(data.get("vle_base_url") or DEFAULT_VLE_URL),
            moodle_user_id=int(user_id) if user_id not in (None, "") else None,
            full_name=str(data.get("full_name") or ""),
        )

    def save_credentials(self, creds: UwiCredentials) -> None:
        payload = {
            "username": creds.username,
            "password": creds.password,
            "vle_base_url": creds.vle_base_url,
            "moodle_user_id": creds.moodle_user_id,
            "full_name": creds.full_name,
        }
        _write_private(self.vault_path, self._seal(payload))

    def migrate(self) -> bool:
        """Rewrite a plain-JSON vault encrypted. Returns True when it changed anything."""
        if not self.is_configured() or self.is_encrypted():
            return False
        self.save_credentials(self.load_credentials())
        return True

    # ---- session cookie cache -------------------------------------------------

    def save_session_cookies(self, cookies: dict, sesskey: Optional[str] = None) -> None:
        payload = {"cookies": cookies, "sesskey": sesskey, "cached_at": time.time()}
        _write_private(self.session_cache_path, self._seal(payload))

    def load_session_cookies(self, max_age_seconds: int = 14400) -> Optional[tuple[dict, Optional[str]]]:
        if not self.session_cache_path.exists():
            return None
        try:
            raw = json.loads(self.session_cache_path.read_text(encoding="utf-8"))
            data = self._open(raw) if raw.get("format") == VAULT_FORMAT else raw
            if time.time() - float(data.get("cached_at", 0)) > max_age_seconds:
                return None
            return data.get("cookies", {}), data.get("sesskey")
        except Exception:
            # A stale, unreadable or tampered cache only costs a fresh login.
            return None

    def clear_session_cookies(self) -> None:
        self.session_cache_path.unlink(missing_ok=True)
