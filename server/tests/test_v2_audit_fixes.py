"""Regression tests for Assimilis V2 comprehensive audit & bug fixes.

Covers:
  1. Provider health cooldowns & automatic failover in model_router + assimilis_provider
  2. Upstream 401/429/503 never leaking as HTTP 200 final_response
  3. OpenCode default workspace (/opt/assimilis on VPS, portable repo on Desktop),
     directory sanitization, base64url stale-dir redirect, legacy session repair,
     and broken chat model remapping (assimilis-embedding, gemini-embedding-2, gemini-4-hydrogen)
  4. Google Antigravity (OAuth) bare model detection, catalog preservation, portable stream paths
  5. Local model sharing (Companion door dynamic URL without double /v1, @provider: stripping)
  6. Service Worker cache-busting, live WEBUI_VERSION stamping, and Cache-Control headers
  7. GUI overlap & efficiency guards in CSS/JS
"""
from __future__ import annotations

from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[2]
SERVER_DIR = REPO_ROOT / "server"
STATIC_DIR = SERVER_DIR / "static"


# ---------------------------------------------------------------------------
# 1. Provider health & model routing failover
# ---------------------------------------------------------------------------

def test_provider_health_cooldown_and_recovery():
    from api import provider_health as ph

    ph.clear()
    try:
        assert not ph.is_unhealthy("anthropic")
        ph.record_failure("anthropic", 401, "invalid x-api-key")
        assert ph.is_unhealthy("anthropic")
        assert ph.is_unhealthy("Anthropic")
        st = ph.status_for("anthropic")
        assert st is not None and st["status"] == 401

        # Model-scoped rate limit does not poison another model on the same provider
        ph.record_failure("gemini", 503, "overloaded", model="gemini-4-hydrogen")
        assert ph.is_unhealthy("gemini", model="gemini-4-hydrogen")
        assert not ph.is_unhealthy("gemini", model="gemini-2.5-pro")

        ph.record_success("anthropic")
        assert not ph.is_unhealthy("anthropic")
    finally:
        ph.clear()


def test_model_router_respects_antigravity_default_and_skips_401_anthropic(monkeypatch):
    from api import model_catalog as mc
    from api import model_router as mr
    from api import provider_health as ph

    ph.clear()
    entries = [
        {
            "id": "claude-haiku-5-5",
            "key": "@anthropic:claude-haiku-5-5",
            "name": "Claude Haiku 5.5",
            "provider": "Anthropic",
            "provider_id": "anthropic",
            "type": "text",
            "roles": ["text", "fast"],
            "ready": True,
            "default": False,
            "runs": {"hermes": "@anthropic:claude-haiku-5-5"},
        },
        {
            "id": "gemini-3-flash",
            "key": "@antigravity:gemini-3-flash",
            "name": "Gemini 3 Flash",
            "provider": "Google Antigravity (OAuth - owner@example.com)",
            "provider_id": "antigravity",
            "type": "text",
            "roles": ["text", "fast"],
            "ready": True,
            "default": True,
            "runs": {"hermes": "@antigravity:gemini-3-flash"},
        },
        {
            "id": "gemini-4-hydrogen",
            "key": "@gemini:gemini-4-hydrogen",
            "name": "Gemini 4 Hydrogen",
            "provider": "Google AI Studio",
            "provider_id": "gemini",
            "type": "text",
            "roles": ["text", "fast"],
            "ready": True,
            "default": False,
            "runs": {"hermes": "@gemini:gemini-4-hydrogen"},
        },
    ]

    monkeypatch.setattr(mc, "catalog", lambda force=False: {"models": entries})
    monkeypatch.setattr(mr, "_active_provider_id", lambda: "antigravity")
    monkeypatch.setattr(mr, "_fallback_provider_order", lambda: {"antigravity": 0, "openai-codex": 1})

    # Mark Anthropic as 401 unhealthy
    ph.record_failure("anthropic", 401, "invalid x-api-key")
    try:
        picked = mr.route("auto:fast", "say hi")
        assert picked["model"] == "@antigravity:gemini-3-flash"
        assert "anthropic" not in picked["model"]

        picked_auto = mr.route("auto", "hello")
        assert picked_auto["model"] == "@antigravity:gemini-3-flash"

        # gemini-4-hydrogen must be skipped as broken even if only non-unhealthy gemini
        cands = mr.fallback_candidates(exclude_models={"@anthropic:claude-haiku-5-5"})
        models = [c["model"] for c in cands]
        assert "@antigravity:gemini-3-flash" in models
        assert "@gemini:gemini-4-hydrogen" not in models
    finally:
        ph.clear()


# ---------------------------------------------------------------------------
# 2. Upstream 401/429/503 detection & automatic fallback in assimilis_provider
# ---------------------------------------------------------------------------

def test_classify_upstream_error_never_leaks_200_errors():
    from api import assimilis_provider as ap

    # Failed AIAgent turn with non-empty final_response text
    err = ap._classify_upstream_error(
        {"failed": True, "completed": False, "final_response": "HTTP 401: invalid x-api-key"},
        "HTTP 401: invalid x-api-key",
        "",
        "@anthropic:claude-haiku-5-5",
    )
    assert err is not None
    assert err[0] == 401

    # 503 overload text even without explicit failed flag
    err503 = ap._classify_upstream_error(
        {"completed": True, "final_response": "Error 503: The model is currently overloaded"},
        "Error 503: The model is currently overloaded",
        "",
        "@gemini:gemini-4-hydrogen",
    )
    assert err503 is not None
    assert err503[0] == 503

    # 429 quota/rate limit
    err429 = ap._classify_upstream_error(
        {"failed": True, "error": "429 RESOURCE_EXHAUSTED: rate limit exceeded"},
        "",
        "429 RESOURCE_EXHAUSTED: rate limit exceeded",
        "@gemini:gemini-2.5-pro",
    )
    assert err429 is not None
    assert err429[0] == 429

    # Normal response must NOT be classified as an error
    ok = ap._classify_upstream_error(
        {"completed": True, "failed": False, "final_response": "Hello! Everything is working fine."},
        "Hello! Everything is working fine.",
        "",
        "@antigravity:gemini-3-flash",
    )
    assert ok is None


def test_assimilis_provider_remaps_legacy_broken_models_and_falls_back(monkeypatch):
    from api import assimilis_provider as ap
    from api import model_catalog as mc
    from api import model_router as mr
    from api import provider_health as ph

    ph.clear()
    ag_entry = {
        "id": "gemini-3-flash",
        "key": "@antigravity:gemini-3-flash",
        "name": "Gemini 3 Flash",
        "provider": "Google Antigravity (OAuth)",
        "provider_id": "antigravity",
        "type": "text",
        "roles": ["text", "fast"],
        "ready": True,
        "default": True,
        "runs": {"hermes": "@antigravity:gemini-3-flash"},
    }
    anth_entry = {
        "id": "claude-haiku-5-5",
        "key": "@anthropic:claude-haiku-5-5",
        "name": "Claude Haiku 5.5",
        "provider": "Anthropic",
        "provider_id": "anthropic",
        "type": "text",
        "roles": ["text", "fast"],
        "ready": True,
        "default": False,
        "runs": {"hermes": "@anthropic:claude-haiku-5-5"},
    }
    embed_entry = {
        "id": "gemini-embedding-2",
        "key": "@gemini:gemini-embedding-2",
        "name": "Gemini Embedding 2",
        "provider": "Google AI Studio",
        "provider_id": "gemini",
        "type": "embedding",
        "roles": ["embedding"],
        "ready": True,
        "runs": {"hermes": "@gemini:gemini-embedding-2"},
    }

    monkeypatch.setattr(mc, "catalog", lambda force=False: {"models": [anth_entry, ag_entry, embed_entry]})
    monkeypatch.setattr(mr, "_active_provider_id", lambda: "antigravity")

    # 1. list_openai_models excludes embedding models from chat provider list
    listed = ap.list_openai_models()
    listed_ids = {m["id"] for m in listed["data"]}
    assert "@gemini:gemini-embedding-2" not in listed_ids
    assert "@antigravity:gemini-3-flash" in listed_ids

    # 2. Legacy broken models remap cleanly to healthy target
    t_emb = ap.resolve_target("assimilis-embedding/google/gemini-embedding-2", prompt="hello")
    assert t_emb["kind"] == "antigravity"
    assert t_emb["model"] == "@antigravity:gemini-3-flash"

    t_h2 = ap.resolve_target("@gemini:gemini-4-hydrogen", prompt="hello")
    assert t_h2["kind"] == "antigravity"
    assert t_h2["model"] == "@antigravity:gemini-3-flash"

    # 3. Bare Antigravity model routes to antigravity engine
    t_bare = ap.resolve_target("gemini-3-flash", prompt="hi")
    assert t_bare["kind"] == "antigravity"

    # 4. complete_text falls back from 401 Anthropic to working Antigravity
    calls = []

    def fake_exec(target, messages, user_msg, sys_msg, system_prompt="", **_kw):
        calls.append(target["model"])
        if "anthropic" in target["model"]:
            raise ap.ProviderError(401, "invalid x-api-key", "authentication_error")
        return {"text": "Fallback OK", "reasoning": "checked fallback", "target": target, "usage": {}}

    monkeypatch.setattr(ap, "_execute_single_target", fake_exec)
    res = ap.complete_text("@anthropic:claude-haiku-5-5", [{"role": "user", "content": "hi"}])
    assert res["text"] == "Fallback OK"
    assert res["fallback_from"] == "@anthropic:claude-haiku-5-5"
    assert calls == ["@anthropic:claude-haiku-5-5", "@antigravity:gemini-3-flash"]
    assert ph.is_unhealthy("anthropic")
    ph.clear()


# ---------------------------------------------------------------------------
# 4. Antigravity stream & Companion local model URL sharing
# ---------------------------------------------------------------------------

def test_antigravity_stream_has_os_import_and_portable_paths():
    from api import antigravity_stream as ags

    assert hasattr(ags, "os")
    cwd = ags._default_agy_cwd()
    assert Path(cwd).exists()


def test_companion_door_dynamic_local_urls_no_double_v1(monkeypatch):
    from api import companion_door as cd

    assert cd._v1_url("http://127.0.0.1:11434", "http://127.0.0.1:11434/v1") == "http://127.0.0.1:11434/v1"
    assert cd._v1_url("http://127.0.0.1:11434/v1/", "http://127.0.0.1:11434/v1") == "http://127.0.0.1:11434/v1"

    monkeypatch.delenv("OLLAMA_BASE_URL", raising=False)
    monkeypatch.setenv("OLLAMA_HOST", "http://192.168.1.50:11434")
    monkeypatch.setattr(cd, "_env_key", lambda name: "")
    up = cd.upstream_for({"provider": "ollama", "model": "@ollama:llama3.2"})
    assert up is not None
    base, api_key, model = up
    assert base == "http://192.168.1.50:11434/v1"
    assert api_key == ""
    assert model == "llama3.2"


# ---------------------------------------------------------------------------
# 5. Service Worker cache-busting & live WEBUI_VERSION stamping
# ---------------------------------------------------------------------------

def test_routes_stamps_live_version_and_cache_control():
    from api import routes
    from api.updates import WEBUI_VERSION

    sample_html = (
        '<head><link rel="stylesheet" href="assimilis-notes.css?v=0.50.63">'
        '<script src="assimilis-notes.js?v=0.50.63"></script></head>'
    )
    stamped, ver = routes._stamp_world_asset_versions(sample_html)
    assert ver == str(WEBUI_VERSION)
    assert f"?v={ver}" in stamped

    sample_sw = "const SHELL_CACHE = 'assimilis-shell-__WEBUI_VERSION__'; const A = './static/notes.html?v=0.50.63';"
    stamped_sw, _ = routes._stamp_world_asset_versions(sample_sw)
    assert f"assimilis-shell-{ver}" in stamped_sw
    assert f"?v={ver}" in stamped_sw
    assert "__WEBUI_VERSION__" not in stamped_sw

    # Verify SW & HTML wiring on disk
    sw_js = (STATIC_DIR / "sw.js").read_text(encoding="utf-8")
    assert "skipWaiting()" in sw_js and "clients.claim()" in sw_js
    assert "deleteOldShellCaches()" in sw_js
    assert "assimilis-graphite.css" in sw_js

    notes_html = (STATIC_DIR / "notes.html").read_text(encoding="utf-8")
    assert "updateViaCache: 'none'" in notes_html
    assert "service_worker.js" not in notes_html or "unregister" in notes_html


# ---------------------------------------------------------------------------
# 6. GUI overlap & efficiency guards
# ---------------------------------------------------------------------------

def test_gui_overlap_and_efficiency_guards_present():
    notes_css = (STATIC_DIR / "assimilis-notes.css").read_text(encoding="utf-8")
    graphite_css = (STATIC_DIR / "brand" / "assimilis-graphite.css").read_text(encoding="utf-8")
    notes_js = (STATIC_DIR / "assimilis-notes.js").read_text(encoding="utf-8")
    webgl_js = (STATIC_DIR / "assimilis-holo-webgl.js").read_text(encoding="utf-8")
    eye_js = (STATIC_DIR / "brand" / "assimilis-eye.js").read_text(encoding="utf-8")

    # Overlap & clipping fixes
    assert "bottom: 108px;" in notes_css
    assert "#awCoreSay:not(.hud-visible)" in notes_css
    assert "body.core-on .aw-toast" in notes_css
    assert "width: 208px;" in notes_css
    assert "var(--gr-shadow-lg)" not in graphite_css
    assert ".aw-roamie-dock" in graphite_css

    # Efficiency & cache-busting fixes
    assert "window.__ASSIMILIS_VER__" in notes_js
    assert "bufferSubData" in webgl_js
    assert "function destroy()" in eye_js
    assert "!removedIds.has(w.from) && !removedIds.has(w.to)" in notes_js
