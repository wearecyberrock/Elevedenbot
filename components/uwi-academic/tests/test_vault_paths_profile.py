"""Tests for UWI Academic's credential vault, paths and student profile.

Run: python -m pytest components/uwi-academic/tests   (needs the 'cryptography' package)
"""
import json
import os
import stat
import sys
import time
from pathlib import Path

import pytest

COMPONENT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(COMPONENT))

pytest.importorskip("cryptography")

from uwi_academic import paths  # noqa: E402
from uwi_academic.profile import load_profile, save_profile  # noqa: E402
from uwi_academic.vault import KEY_ENV, UwiCredentials, UwiVault, VaultError  # noqa: E402


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("UWI_ACADEMIC_VAULT_DIR", str(tmp_path / "vault"))
    monkeypatch.setenv("UWI_ACADEMIC_DATA", str(tmp_path / "data"))
    monkeypatch.delenv(KEY_ENV, raising=False)
    return tmp_path


def _mode(p: Path) -> int:
    return stat.S_IMODE(p.stat().st_mode)


def _creds():
    return UwiCredentials(username="student123", password="s3cret-Pa55", moodle_user_id=42, full_name="Test Student")


def test_saved_vault_is_encrypted_private_and_round_trips(isolated):
    v = UwiVault()
    v.save_credentials(_creds())
    raw = v.vault_path.read_text()
    assert "s3cret-Pa55" not in raw and "student123" not in raw
    assert json.loads(raw)["format"] == "uwi-vault-v2"
    assert _mode(v.vault_path) == 0o600
    assert _mode(v.key_path) == 0o600
    loaded = v.load_credentials()
    assert (loaded.username, loaded.password, loaded.moodle_user_id) == ("student123", "s3cret-Pa55", 42)
    assert v.is_encrypted()


def test_key_from_environment_is_used_and_never_written(isolated, monkeypatch):
    from cryptography.fernet import Fernet
    monkeypatch.setenv(KEY_ENV, Fernet.generate_key().decode())
    v = UwiVault()
    v.save_credentials(_creds())
    assert not v.key_path.exists()
    assert v.load_credentials().password == "s3cret-Pa55"


def test_wrong_key_is_refused(isolated, monkeypatch):
    from cryptography.fernet import Fernet
    v = UwiVault()
    v.save_credentials(_creds())
    monkeypatch.setenv(KEY_ENV, Fernet.generate_key().decode())
    with pytest.raises(VaultError):
        v.load_credentials()


# Long and distinctive: a short value like "p1" can appear by chance inside
# random encrypted text and make the "not stored in plain text" checks flaky.
PLAIN_PASSWORD = "plaintext-Password-0451"


def test_old_plain_vault_still_loads_and_migrates(isolated):
    v = UwiVault()
    v.vault_path.parent.mkdir(parents=True)
    v.vault_path.write_text(json.dumps({"username": "u1", "password": PLAIN_PASSWORD}))
    os.chmod(v.vault_path, 0o644)
    assert not v.is_encrypted()
    assert v.load_credentials().password == PLAIN_PASSWORD
    assert _mode(v.vault_path) == 0o600  # tightened on read
    assert v.migrate() is True
    assert v.is_encrypted() and PLAIN_PASSWORD not in v.vault_path.read_text()
    assert v.load_credentials().password == PLAIN_PASSWORD
    assert v.migrate() is False


def test_no_personal_defaults_in_credentials(isolated):
    v = UwiVault()
    v.vault_path.parent.mkdir(parents=True)
    v.vault_path.write_text(json.dumps({"username": "u1", "password": PLAIN_PASSWORD}))
    c = v.load_credentials()
    assert c.moodle_user_id is None and c.full_name == ""
    assert PLAIN_PASSWORD not in repr(c)


def test_session_cache_sits_beside_the_vault_encrypted_and_expires(isolated):
    v = UwiVault(isolated / "elsewhere" / "uwi.json")
    v.save_session_cookies({"MoodleSession": "abc123"}, "sk1")
    assert v.session_cache_path.parent == isolated / "elsewhere"
    assert "abc123" not in v.session_cache_path.read_text()
    assert v.load_session_cookies() == ({"MoodleSession": "abc123"}, "sk1")
    assert v.load_session_cookies(max_age_seconds=-1) is None


def test_paths_follow_environment(isolated):
    assert paths.vault_dir() == isolated / "vault"
    assert paths.db_path() == isolated / "data" / "uwi_academic.db"
    assert paths.storage_root() == isolated / "data" / "storage"


def test_no_hardcoded_server_paths_or_identity_in_code():
    sources = list((COMPONENT / "uwi_academic").glob("*.py"))
    sources.append(COMPONENT.parent.parent / "webui" / "api" / "uwi_academic_api.py")
    for src in sources:
        text = src.read_text(encoding="utf-8")
        assert '"/opt/assimilis' not in text, src
        assert '"/root/' not in text, src
        assert "620181663" not in text, src
        assert "Shakir" not in text, src


def test_profile_is_private_and_defaults_empty(isolated):
    prof = load_profile()
    assert prof["name"] == "" and prof["student_id"] == ""
    assert prof["institution"].startswith("University of the West Indies")
    save_profile({"name": "Test Student", "student_id": "123"})
    p = isolated / "vault" / "uwi_profile.json"
    assert _mode(p) == 0o600
    assert load_profile()["name"] == "Test Student"


def test_briefing_uses_profile_and_recorded_courses(isolated):
    from uwi_academic.briefing import AcademicBriefing
    from uwi_academic.db import AcademicDatabase
    db = AcademicDatabase(isolated / "data" / "t.db")
    db.upsert_course(1, "COMP1000", "Intro to Testing", "https://vle.example/course/1")
    save_profile({"name": "Test Student", "student_id": "123"})
    text = AcademicBriefing(db).get_llm_system_context()
    assert "Test Student" in text and "ID 123" in text
    assert "COMP1000 (Intro to Testing)" in text


def test_cli_vault_set_never_takes_password_as_argument(isolated, monkeypatch, capsys):
    pytest.importorskip("requests")
    from uwi_academic import cli
    monkeypatch.setattr("getpass.getpass", lambda prompt="": "typed-secret")
    assert cli.main(["vault-set", "--username", "student9"]) == 0
    assert UwiVault().load_credentials().password == "typed-secret"
    assert "typed-secret" not in capsys.readouterr().out
