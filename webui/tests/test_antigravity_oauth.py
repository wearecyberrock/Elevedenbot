"""Unit tests for Antigravity in-app Google OAuth and auto-provisioning."""

import json
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest

from api.oauth import (
    start_onboarding_oauth_flow,
    poll_onboarding_oauth_flow,
    exchange_onboarding_oauth_code,
    refresh_antigravity_token_if_needed,
    _start_antigravity_flow,
    _generate_google_oauth_url,
    _persist_antigravity_credentials,
)
from api.antigravity_stream import _find_or_provision_antigravity_bin


def test_generate_google_oauth_url_contains_required_pkce_params():
    auth_url, code_verifier, state = _generate_google_oauth_url()
    assert "https://accounts.google.com/o/oauth2/auth?" in auth_url
    assert "code_challenge=" in auth_url
    assert "code_challenge_method=S256" in auth_url
    assert "client_id=1071006060591" in auth_url
    assert "redirect_uri=https%3A%2F%2Fantigravity.google%2Foauth-callback" in auth_url
    assert f"state={state}" in auth_url
    assert len(code_verifier) >= 32


def test_start_antigravity_oauth_flow(tmp_path):
    res = start_onboarding_oauth_flow({"provider": "antigravity"})
    assert res["ok"] is True
    assert res["provider"] == "antigravity"
    assert res["status"] == "pending"
    assert "verification_uri" in res
    assert "accounts.google.com" in res["verification_uri"]


def test_poll_antigravity_oauth_flow():
    start = start_onboarding_oauth_flow({"provider": "antigravity"})
    flow_id = start["flow_id"]
    poll = poll_onboarding_oauth_flow(flow_id)
    assert poll["ok"] is True
    assert poll["provider"] == "antigravity"
    assert poll["status"] == "pending"


def test_exchange_code_validates_input():
    with pytest.raises(ValueError, match="flow_id and code are required"):
        exchange_onboarding_oauth_code({})

    with pytest.raises(KeyError, match="OAuth flow not found or expired"):
        exchange_onboarding_oauth_code({"flow_id": "nonexistent_flow", "code": "abc"})


def test_persist_antigravity_credentials(tmp_path, monkeypatch):
    gemini_dir = tmp_path / ".gemini" / "antigravity-cli"
    gemini_dir.mkdir(parents=True)
    monkeypatch.setattr(Path, "home", lambda: tmp_path)

    token_data = {
        "access_token": "ya29.test_access",
        "refresh_token": "1//test_refresh",
        "id_token": "test_id_token",
        "expires_in": 3600,
        "token_type": "Bearer",
    }

    hermes_home = tmp_path / ".hermes"
    hermes_home.mkdir(parents=True)

    _persist_antigravity_credentials(hermes_home, token_data)

    token_file = gemini_dir / "antigravity-oauth-token"
    assert token_file.exists()
    content = json.loads(token_file.read_text(encoding="utf-8"))
    assert content["token"]["access_token"] == "ya29.test_access"
    assert content["token"]["refresh_token"] == "1//test_refresh"
    assert content["auth_method"] == "consumer"

    auth_json = hermes_home / "auth.json"
    assert auth_json.exists()
    auth_data = json.loads(auth_json.read_text(encoding="utf-8"))
    pool_entries = auth_data["credential_pool"]["antigravity"]
    assert len(pool_entries) == 1
    assert pool_entries[0]["access_token"] == "ya29.test_access"


def test_find_antigravity_bin_finds_existing(monkeypatch):
    monkeypatch.setattr("shutil.which", lambda name: "/usr/local/bin/agy" if name == "agy" else None)
    bin_path = _find_or_provision_antigravity_bin()
    assert bin_path == "/usr/local/bin/agy"


def test_get_antigravity_account_info(tmp_path, monkeypatch):
    import base64
    from api.oauth import get_antigravity_account_info

    gemini_dir = tmp_path / ".gemini" / "antigravity-cli"
    gemini_dir.mkdir(parents=True)
    monkeypatch.setattr(Path, "home", lambda: tmp_path)

    # Fake JWT with email: testuser@gmail.com
    jwt_header = base64.urlsafe_b64encode(b'{"alg":"RS256"}').decode("ascii").rstrip("=")
    jwt_payload = base64.urlsafe_b64encode(b'{"email":"testuser@gmail.com","email_verified":true}').decode("ascii").rstrip("=")
    fake_id_token = f"{jwt_header}.{jwt_payload}.fakesig"

    token_file = gemini_dir / "antigravity-oauth-token"
    token_file.write_text(json.dumps({
        "token": {"access_token": "token123", "refresh_token": "ref123"},
        "id_token": fake_id_token,
        "auth_method": "consumer"
    }), encoding="utf-8")

    info = get_antigravity_account_info()
    assert info["connected"] is True
    assert info["email"] == "testuser@gmail.com"


def test_antigravity_provider_and_models_display(tmp_path, monkeypatch):
    import base64
    from api.providers import get_providers, invalidate_providers_cache
    from api.config import get_available_models, invalidate_models_cache

    gemini_dir = tmp_path / ".gemini" / "antigravity-cli"
    gemini_dir.mkdir(parents=True)
    monkeypatch.setattr(Path, "home", lambda: tmp_path)

    jwt_header = base64.urlsafe_b64encode(b'{"alg":"RS256"}').decode("ascii").rstrip("=")
    jwt_payload = base64.urlsafe_b64encode(b'{"email":"shakirrussel21@gmail.com"}').decode("ascii").rstrip("=")
    fake_id_token = f"{jwt_header}.{jwt_payload}.fakesig"

    token_file = gemini_dir / "antigravity-oauth-token"
    token_file.write_text(json.dumps({
        "token": {"access_token": "token123", "refresh_token": "ref123"},
        "id_token": fake_id_token,
        "auth_method": "consumer"
    }), encoding="utf-8")

    invalidate_providers_cache()
    invalidate_models_cache()

    provs = get_providers()
    ag_prov = next((p for p in provs.get("providers", []) if p.get("id") == "antigravity"), None)
    assert ag_prov is not None
    assert ag_prov["display_name"] == "Google Antigravity (OAuth)"
    assert ag_prov["is_oauth"] is True
    assert ag_prov["has_key"] is True
    assert ag_prov["key_source"] == "oauth"
    assert ag_prov["account_email"] == "shakirrussel21@gmail.com"

    models = get_available_models()
    ag_group = next((g for g in models.get("groups", []) if g.get("provider_id") == "antigravity"), None)
    assert ag_group is not None
    assert "Google Antigravity (OAuth" in ag_group["provider"]
    assert "shakirrussel21@gmail.com" in ag_group["provider"]
    assert any("· Google OAuth" in m.get("label", "") for m in ag_group["models"])
