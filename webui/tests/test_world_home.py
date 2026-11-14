"""Retiring the old web UI, step one: Assimilis World is the home page of the Assimilis deployment, the
classic chat stays at /classic (and for its own deep links) as the rollback, the World has one settings
panel, and the sign-in and account pages use the Assimilis design language."""
import re
from pathlib import Path
from urllib.parse import urlparse

import pytest

from api import routes

REPO = Path(__file__).resolve().parent.parent
ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
NOTES_HTML = (REPO / "static" / "notes.html").read_text(encoding="utf-8")
BOOT = (REPO / "static" / "boot.js").read_text(encoding="utf-8")
DEPLOY = REPO / "deployment"


@pytest.fixture
def env(monkeypatch):
    monkeypatch.delenv("ASSIMILIS_HOME", raising=False)
    monkeypatch.delenv("HERMES_WEBUI_TRUSTED_AUTH_HEADER", raising=False)
    return monkeypatch


def home(url):
    return routes._assimilis_home(urlparse(url))


def test_other_installs_keep_the_classic_home(env):
    assert home("/") == "classic"


def test_the_assimilis_deployment_opens_the_world(env):
    env.setenv("HERMES_WEBUI_TRUSTED_AUTH_HEADER", "X-Assimilis-Owner")
    assert home("/") == "world"
    assert home("/?session=abc123") == "classic"          # old chat links still open that chat
    env.setenv("ASSIMILIS_HOME", "classic")                # one-line rollback
    assert home("/") == "classic"


def test_explicit_setting_wins(env):
    env.setenv("ASSIMILIS_HOME", "world")
    assert home("/") == "world"
    env.setenv("ASSIMILIS_HOME", "nonsense")
    assert home("/") == "classic"


def test_routes_serve_the_world_and_keep_classic_paths():
    assert 'if parsed.path in ("/", "/index.html") and _assimilis_home(parsed) == "world":' in ROUTES
    assert '"/classic", "/sessions"' in ROUTES and 'parsed.path.startswith("/session/")' in ROUTES
    assert 'Path(__file__).parent.parent / "static" / "notes.html"' in ROUTES
    assert '<base href="static/">' in ROUTES                     # assets resolve before any script runs
    # The World's base-href script resolves its assets from /assimilis/ as well as /assimilis/static/.
    assert "p.startsWith('/assimilis') ? '/assimilis/static/'" in NOTES_HTML
    assert 'href="../classic"' in NOTES_HTML                # the logo opens the classic chat (rollback)


def test_world_settings_panel():
    assert 'id="settingsBtn"' in NOTES_HTML and "AssimilisWorld.openSettings()" in NOTES_HTML
    i = JS.index("function settingsHtml(models)")
    panel = JS[i:JS.index("let settingsModels = null;", i)]
    for part in ("<h3>Appearance</h3>", "<h3>Model</h3>", "<h3>Memory</h3>", "<h3>Connections</h3>", "<h3>Account</h3>",
                 "settingsFontSize(", "saveDefaultModel()", "openMemoryFromSettings()", "/wahgwan", "/hes",
                 "/assimilis-account?session=creator", "../classic?panel=settings", "AssimilisWorld.signOut()"):
        assert part in panel, part
    assert "assimilisApi('/api/default-model', { model: sel.value" in JS
    assert "assimilisApi('/api/auth/logout', {})" in JS
    assert "get('panel') !== 'settings'" in BOOT and "switchPanel('settings')" in BOOT


@pytest.mark.parametrize("page", ["login", "account"])
def test_sign_in_and_account_pages_use_the_design_language(page):
    html = (DEPLOY / f"{page}.html").read_text(encoding="utf-8")
    css = (DEPLOY / f"{page}.css").read_text(encoding="utf-8")
    js = (DEPLOY / f"{page}.js").read_text(encoding="utf-8")
    assert "/assimilis/static/brand/assimilis-icon-64.png" in html
    assert "--accent: #3d8c6e" in css and ':root[data-theme="light"]' in css and '[data-skin="charcoal"]' in css
    assert "#ed1637" not in css                                    # the old red Eden palette is gone
    assert "localStorage.getItem('hermes-theme')" in js and "localStorage.getItem('hermes-skin')" in js
    assert "<script>" not in html                                   # the pages' CSP allows no inline script


def test_sign_in_and_account_pages_keep_every_control():
    login = (DEPLOY / "login.html").read_text(encoding="utf-8")
    for ident in ("login", "username", "password", "submit", "error", "show-register", "register", "invite-token",
                  "register-username", "register-password", "display-name", "register-submit", "register-error",
                  "show-signin", "reset-panel", "reset-form", "reset-password", "reset-confirm", "reset-submit",
                  "reset-error", "reset-success", "registration-status"):
        assert re.search(r'id="%s"' % ident, login), ident
    account = (DEPLOY / "account.html").read_text(encoding="utf-8")
    for ident in ("logout", "verification-status", "account-error", "account-panel", "account-username", "account-role",
                  "account-tenant", "account-status", "open-dashboard", "team-panel", "team-form", "creator-panel",
                  "launch-workspace", "invite-form", "invite-role", "invite-tenant", "invite-ttl", "issue-invite",
                  "invite-list", "token-dialog", "issued-token", "copy-token", "close-token"):
        assert re.search(r'id="%s"' % ident, account), ident


def test_world_past_chats_search_rename_archive_delete():
    i = JS.index("async function showPastChats(includeArchived)")
    block = JS[i:JS.index("function messageText(content)", i)]
    assert "'/api/sessions/search?content=1&q=' + encodeURIComponent(q)" in block   # titles and messages
    assert "if (ticket !== pastChatsSearch) return;" in block                      # a stale search never wins
    assert "assimilisApi('/api/session/rename', { session_id: s.session_id, title })" in block
    assert "assimilisApi('/api/session/archive', { session_id: s.session_id, archived: !s.archived })" in block
    assert "assimilisApi('/api/session/delete', { session_id: s.session_id })" in block
    assert "window.confirm(" in block                                               # delete asks first
    assert "c.sessionId === s.session_id" in block                                  # its canvas conversation follows
    for name in ("searchPastChats,", "renamePastChat,", "archivePastChat,", "deletePastChat,"):
        assert name in JS


def test_world_settings_providers_voice_password_and_mic():
    for part in ("<h3>Providers and keys</h3>", "<h3>Voice</h3>", "<h3>Password</h3>"):
        assert part in JS
    assert "assimilisApi('/api/providers', { provider, api_key: key })" in JS      # keys are write-only
    assert "assimilisApi('/api/providers/delete', { provider })" in JS
    assert "p.key_source !== 'env'" in JS                                            # server keys are not editable here
    assert "tts_enabled: Boolean(auto && auto.checked), tts_auto_read:" in JS
    assert "speakReply(assistantMsg);" in JS and "new SpeechSynthesisUtterance(text)" in JS
    assert "_current_password: current.value, _set_password: next.value" in JS
    assert "if (!prefs.password_auth_enabled)" in JS                                 # account sign-in: no local password
    assert 'id="cmdMic"' in NOTES_HTML and "AssimilisWorld.toggleVoiceInput()" in NOTES_HTML
    assert "apiRoot() + 'api/transcribe'" in JS and "window.SpeechRecognition || window.webkitSpeechRecognition" in JS


def test_one_system_view_is_assimilis_memory():
    # The live map's health strip and recent changes are part of Assimilis Memory now.
    assert "function sysmapRecentHtml()" in JS and "liveMapCache.recent" in JS
    assert "liveMapCache.mood" in JS and "hud.devices_ready" in JS and "hud.chats" in JS
    assert 'href="../live-map"' not in JS                                       # no second system view
    # The old Live map address and the classic Memory hub button open it.
    assert '"static/notes.html?open=memory"' in ROUTES
    assert "urlParams.get('open') === 'memory'" in JS
    hub = (REPO / "static" / "assimilis-memory.js").read_text(encoding="utf-8")
    assert "static/notes.html?open=memory" in hub
    assert 'if parsed.path in ("/devices", "/devices/"):' in ROUTES             # device pairing still has its page
