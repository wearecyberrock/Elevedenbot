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


def test_other_installs_keep_the_classic_home_when_present(env, monkeypatch, tmp_path):
    fake_index = tmp_path / "index.html"
    fake_index.write_text("<html></html>", encoding="utf-8")
    monkeypatch.setattr(routes.api_config, "get_index_html_path", lambda: fake_index)
    assert home("/") == "classic"


def test_the_assimilis_deployment_opens_the_world(env, monkeypatch, tmp_path):
    # Once static/index.html is retired, World is the only home regardless of query params.
    assert home("/") == "world"
    assert home("/classic") == "world"
    # If a classic index.html exists (e.g., fresh upstream install), env & rollback work.
    fake_index = tmp_path / "index.html"
    fake_index.write_text("<html></html>", encoding="utf-8")
    monkeypatch.setattr(routes.api_config, "get_index_html_path", lambda: fake_index)
    env.setenv("HERMES_WEBUI_TRUSTED_AUTH_HEADER", "X-Assimilis-Owner")
    assert home("/") == "world"
    assert home("/?session=abc123") == "classic"
    env.setenv("ASSIMILIS_HOME", "classic")
    assert home("/") == "classic"


def test_explicit_setting_wins(env, monkeypatch, tmp_path):
    fake_index = tmp_path / "index.html"
    fake_index.write_text("<html></html>", encoding="utf-8")
    monkeypatch.setattr(routes.api_config, "get_index_html_path", lambda: fake_index)
    env.setenv("ASSIMILIS_HOME", "world")
    assert home("/") == "world"
    env.setenv("ASSIMILIS_HOME", "nonsense")
    assert home("/") == "classic"


def test_routes_serve_the_world_and_point_classic_to_world():
    # DAOP2: the home page is the agent navbar shell; the World itself is at /world (and /classic points there).
    assert 'if parsed.path in ("/world", "/classic"):\n        return _serve_world_home(handler)' in ROUTES
    assert 'if parsed.path in ("/", "/index.html") and _assimilis_home(parsed) == "world":\n        return _serve_world_home(handler, "shell")' in ROUTES
    assert 'if not api_config.get_index_html_path().exists():\n            return _serve_world_home(handler)' in ROUTES
    assert '("assimilis-shell.html" if page == "shell" else "notes.html")' in ROUTES
    assert '<base href="static/">' in ROUTES                     # assets resolve before any script runs
    # The World's base-href script resolves its assets from /assimilis/ as well as /assimilis/static/.
    assert "p.startsWith('/assimilis') ? '/assimilis/static/'" in NOTES_HTML
    assert "../classic" not in NOTES_HTML
    assert 'id="backToAssimilisLink"' in NOTES_HTML


def test_world_settings_panel():
    assert 'id="settingsBtn"' in NOTES_HTML and "AssimilisWorld.openSettings()" in NOTES_HTML
    i = JS.index("function settingsHtml(models)")
    panel = JS[i:JS.index("let settingsModels = null;", i)]
    for part in ("<h3>Appearance</h3>", "<h3>Model</h3>", "<h3>Memory</h3>", "<h3>Connections</h3>", "<h3>Account</h3>",
                 "settingsFontSize(", "saveDefaultModel()", "openMemoryFromSettings()", "/wahgwan", "/hes",
                 "/assimilis-account?session=creator", "AssimilisWorld.signOut()"):
        assert part in panel, part
    assert "../classic" not in panel
    assert "assimilisApi('/api/default-model', { model: sel.value" in JS
    assert "assimilisApi('/api/auth/logout', {})" in JS
    assert "get('panel') !== 'settings'" in BOOT and "switchPanel('settings')" in BOOT


@pytest.mark.parametrize("page", ["login", "account"])
def test_sign_in_and_account_pages_use_the_design_language(page):
    html = (DEPLOY / f"{page}.html").read_text(encoding="utf-8")
    css = (DEPLOY / f"{page}.css").read_text(encoding="utf-8")
    js = (DEPLOY / f"{page}.js").read_text(encoding="utf-8")
    # The animated logo from the public brand path (signed-out visitors cannot load /assimilis/static/).
    assert "/assimilis-brand/assimilis-logo-animated.svg" in html and "/assimilis/static/" not in html
    assert "--accent: #3d8c6e" in css and ':root[data-theme="light"]' in css and '[data-skin="charcoal"]' in css
    assert "#ed1637" not in css                                    # the old red Eden palette is gone
    assert "localStorage.getItem('hermes-theme')" in js and "localStorage.getItem('hermes-skin')" in js
    assert "<script>" not in html                                   # the pages' CSP allows no inline script


def test_sign_in_and_account_pages_keep_every_control():
    login = (DEPLOY / "login.html").read_text(encoding="utf-8")
    for ident in ("login", "username", "password", "submit", "error", "show-register", "register", "invite-token",
                  "register-username", "register-password", "display-name", "register-submit", "register-error",
                  "show-signin", "reset-panel", "reset-form", "reset-password", "reset-confirm", "reset-submit",
                  "reset-error", "reset-success", "registration-status", "show-forgot", "forgot-panel", "forgot-form",
                  "forgot-login", "code-form", "code", "code-password", "code-confirm", "resend", "register-email",
                  "accept-privacy"):
        assert re.search(r'id="%s"' % ident, login), ident
    account = (DEPLOY / "account.html").read_text(encoding="utf-8")
    for ident in ("logout", "verification-status", "account-error", "account-panel", "account-username", "account-role",
                  "account-tenant", "account-status", "open-dashboard", "team-panel", "team-form", "creator-panel",
                  "launch-workspace", "invite-form", "invite-role", "invite-tenant", "invite-ttl", "issue-invite",
                  "invite-list", "token-dialog", "issued-token", "copy-token", "close-token", "email-panel", "email-form",
                  "email-address", "email-password"):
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
    assert "speakReply(assistantMsg);" in JS and "new SpeechSynthesisUtterance(" in JS and "jarvisSpeak(" in JS
    assert "_current_password: current.value, _set_password: next.value" in JS
    assert "if (!prefs.password_auth_enabled)" in JS                                 # account sign-in: no local password
    assert 'id="cmdMic"' in NOTES_HTML and "AssimilisWorld.toggleVoiceInput()" in NOTES_HTML
    assert "apiRoot() + 'api/transcribe'" in JS and "window.SpeechRecognition || window.webkitSpeechRecognition" in JS


def test_one_system_map_and_a_real_assimilis_memory():
    # The galaxy of server parts is the System Map; its health strip and recent changes live there.
    assert "function sysmapRecentHtml()" in JS and "liveMapCache.recent" in JS
    assert "liveMapCache.mood" in JS and "hud.devices_ready" in JS and "hud.chats" in JS
    assert 'href="../live-map"' not in JS                                       # no second system view
    assert "sysmap:      { icon: '🌌', label: 'System Map'," in JS
    # The old Live map address opens the System Map; ?open=memory opens Assimilis Memory (owner, 2026-11-21).
    assert '"static/notes.html?open=map"' in ROUTES
    assert "urlParams.get('open') === 'map'" in JS and "urlParams.get('open') === 'memory'" in JS
    # Assimilis Memory is a real object on the real files, not a modal of session-only snapshots.
    assert "memory:      { icon: '🧠', label: 'Assimilis Memory'," in JS
    assert ".assimilis-memory/index.json" not in JS and ".assimilis-memory/coordination.json" not in JS
    assert "AssimilisWorld.openMemory()" in JS
    assert 'if parsed.path in ("/devices", "/devices/"):' in ROUTES             # device pairing still has its page


def test_one_settings_button_and_the_canvas_menu_lives_in_settings():
    assert 'id="worldMenuBtn"' not in NOTES_HTML                  # no second "settings" icon in the top bar
    assert NOTES_HTML.count('data-ic="sliders"') == 1
    i = JS.index("function settingsHtml(models)")
    panel = JS[i:JS.index("let settingsModels = null;", i)]
    for part in ("<h3>This canvas</h3>", "freshStart()", "openRunHistory()", "setMascotVisible(", "exportWorldJson()",
                 "exportTopology('markdown')", "exportTopology('python')", "clearWorldConfirm()"):
        assert part in panel, part
    assert "openWorldMenu(ev) {" in JS and "this.openSettings();" in JS          # old callers land in Settings


def test_remaining_agent_settings_are_in_the_world_and_followed():
    for part in ("<h3>Agent</h3>", "<h3>Notifications</h3>", "<h3>Privacy and updates</h3>"):
        assert part in JS
    for key in ("bot_name", "max_tokens", "default_workspace", "send_key", "show_thinking"):
        assert key in JS[JS.index("async saveAgentSettings(form)"):JS.index("async saveToggle(key, on)")]
    assert "['notifications_enabled', 'sound_enabled', 'api_redact_enabled', 'check_for_updates'].includes(key)" in JS
    assert 'onkeydown="AssimilisWorld.commandKey(event)"' in NOTES_HTML         # Enter follows "Send with"
    assert "!(settingsPrefs && settingsPrefs.show_thinking === false)" in JS     # thinking can be hidden
    assert "announceReply(aiObj, assistantMsg);" in JS and "new Notification(" in JS


def test_account_password_and_greeting_by_name():
    assert "accountApi('password/change', { current_password: current.value, password: next.value })" in JS
    assert "'X-Assimilis-Session': 'creator'" in JS
    assert "title.textContent = name ? `${greet}, ${name}` : greet;" in JS
    assert "`${greet}, Assimilis`" not in JS                                    # never greets the app instead of the person


def test_animations_sleep_when_there_is_nothing_to_draw():
    logo = (REPO / "static" / "brand" / "assimilis-logo-live.js").read_text(encoding="utf-8")
    assert "if (visible && !reduced()) requestAnimationFrame(frame);" in logo
    assert "else logoSleeping = true;" in logo and "wake: wakeLogo" in logo
    assert "reducedMotion: reducedMotionPreferred" in JS                       # the World's single query
    assert "else mascotSleeping = true;" in JS and "wake: wakeMascot" in JS
    assert "mascotSleeping = true;          // a still picture" in JS            # reduced motion: one still frame
    assert "reducedMotionQuery.addEventListener('change', wakeAll)" in JS
    assert "if (logoCtrl) logoCtrl.wake();" in JS                               # the welcome screen wakes the logo
    brand = (REPO / "static" / "brand" / "assimilis-brand-reference.jpg")
    assert brand.exists() and brand.stat().st_size > 10000


def test_world_home_carries_the_csrf_token():
    # The World used to scrape the token from the classic home page; with the World as home it must carry it itself.
    i = ROUTES.index("def _serve_world_home(handler, page: str = \"notes.html\"):")
    serve = ROUTES[i:ROUTES.index("\ndef ", i + 10)]
    assert "csrf_token_for_session(cookie_val)" in serve and "verify_session(cookie_val)" in serve
    assert "window.__HERMES_CONFIG__=Object.assign(window.__HERMES_CONFIG__||{},{csrfToken:%s});" in serve
    assert '.replace("<", "\\\\u003c")' in serve                       # the token cannot close the script tag


def test_sign_in_is_one_flat_centred_column_with_no_mascot():
    html = (DEPLOY / "login.html").read_text(encoding="utf-8")
    css = (DEPLOY / "login.css").read_text(encoding="utf-8")
    assert "<aside" not in html and "mascot" not in html                     # owner: no mascot panel
    assert "grid-template-columns" not in css and "box-shadow" not in css     # no split screen, no nested card
    assert "Assimilis by Agentsar" in html and 'href="/assimilis-privacy"' in html
    assert "Pick up where you left off." in html                              # the owner kept the words


def test_privacy_page_covers_privacy_terms_and_licences():
    html = (DEPLOY / "privacy.html").read_text(encoding="utf-8")
    for anchor in ("summary", "collect", "ai", "google", "email", "help", "cookies", "keep", "security", "rights",
                   "terms", "licences", "contact"):
        assert f'id="{anchor}"' in html, anchor
    assert "Limited Use requirements" in html                                 # Google's required statement
    assert "PolyForm Noncommercial License 1.0.0" in html and "Required Notice: Copyright (c) 2026" in html
    assert "VERSION 2026-11-14" in html
    import sys
    sys.path.insert(0, str(DEPLOY.parent.parent / "controlplane"))
    import email_reset
    assert email_reset.PRIVACY_VERSION == "2026-11-14"                         # acceptances record this version
