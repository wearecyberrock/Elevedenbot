"""Tests for Chatwoot · assimilated (wearecyberrock/chatwoot, MIT outside enterprise/).

Covers:
1. Licence boundary & attribution (zero enterprise/ files, NOTICE.md, SOURCE.json, CHATWOOT-LICENSE).
2. Reproducible asset generator (`gen_chatwoot_ui.mjs --check`), Next Design System tokens (--slate-12,
   --blue-9, --solid-amber), scoped `.cwoot-app` CSS, and `window.ChatwootUI` VM exports.
3. Standalone full GUI (`chatwoot.html`, `chatwoot-app.js`) + canvas card (`PLUG_NATIVE.helpdesk`) +
   bi-directional `BroadcastChannel('assimilis-chatwoot')` live sync.
4. Backend `world_chatwoot.handle(...)` CRUD, business hours evaluation, automation rules, mentions,
   Website SDK widget snippets, KPI reports, and Hermes AI drafting / summarization.
5. HTTP routing in `routes.py` (`GET /chatwoot`, `POST /api/world/chatwoot`).
"""

from __future__ import annotations

import json
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path

import pytest

WEBUI = Path(__file__).resolve().parents[1]
REPO = WEBUI.parent
COMPS = REPO / "components" / "chatwoot"
VENDOR = WEBUI / "static" / "vendor" / "chatwoot"
NODE = shutil.which("node")
needs_node = pytest.mark.skipif(not NODE, reason="Node.js required for JS/generator checks")


def test_licence_boundary_and_attribution():
    assert COMPS.is_dir()
    # Chatwoot's LICENSE puts only the top-level enterprise/ folder under its own licence. Folders deeper in the tree
    # that happen to be named "enterprise" (app/javascript/dashboard/api/enterprise, spec/enterprise, ...) are MIT,
    # and the full app (components/chatwoot, owner 2026-11-21) needs them.
    assert not (COMPS / "enterprise").exists(), "Chatwoot's enterprise/ folder has its own licence and must stay out"
    assert "enterprise/" in (COMPS / "LICENSE").read_text(encoding="utf-8")

    source = json.loads((COMPS / "SOURCE.json").read_text(encoding="utf-8"))
    assert "wearecyberrock/chatwoot" in source["fork"]
    assert source["commit"] == "8d35314b3a0f2aa2b64f0f15a07d3b7d9e583c60"
    assert not any("enterprise/" in f for f in source["files"])

    assert (WEBUI / "static" / "third_party" / "CHATWOOT-LICENSE").is_file()
    notice = (REPO / "NOTICE.md").read_text(encoding="utf-8")
    assert "wearecyberrock/chatwoot" in notice
    assert "enterprise/" in notice

    catalog = json.loads((WEBUI / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
    cw = next(p for p in catalog["plugins"] if p["id"] == "chatwoot")
    assert cw["connect"]["gui"] == "../chatwoot"
    assert "enterprise/" in cw["licence_note"]


@needs_node
def test_ui_generator_tokens_and_exports():
    res = subprocess.run(
        [NODE, str(WEBUI / "scripts" / "gen_chatwoot_ui.mjs"), "--check"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, res.stdout + res.stderr

    css = (VENDOR / "chatwoot.css").read_text(encoding="utf-8")
    scoped = (VENDOR / "chatwoot-scoped.css").read_text(encoding="utf-8")
    for token in ("--slate-12:", "--blue-9:", "--solid-amber:"):
        assert token in css, f"Missing {token} in chatwoot.css"
        assert token in scoped, f"Missing {token} in chatwoot-scoped.css"
    assert ".cwoot-app" in scoped
    assert ".cwoot-shell" in css

    for svg in ("logo.svg", "logo_dark.svg", "no-chat.svg", "inboxes.svg", "chat.svg"):
        assert (VENDOR / "assets" / svg).is_file()

    # Syntax check generated JS + standalone app + canvas JS
    for js_file in (
        VENDOR / "chatwoot.js",
        WEBUI / "static" / "chatwoot-app.js",
        WEBUI / "static" / "assimilis-notes.js",
    ):
        chk = subprocess.run([NODE, "--check", str(js_file)], capture_output=True, text=True, check=False)
        assert chk.returncode == 0, f"{js_file.name}: {chk.stderr}"


def test_canvas_and_standalone_sync_wiring():
    notes_js = (WEBUI / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
    app_js = (WEBUI / "static" / "chatwoot-app.js").read_text(encoding="utf-8")
    cw_html = (WEBUI / "static" / "chatwoot.html").read_text(encoding="utf-8")

    assert "PLUG_NATIVE.helpdesk" in notes_js
    assert ".cwoot-app" in notes_js
    assert "Full GUI" in notes_js
    assert "cwToggleEmbed" in notes_js
    assert "cwAiDraft" in notes_js
    assert "cwSendHermes" in notes_js
    assert "getChatwootState" in notes_js
    assert "chatwootApplySync" in notes_js
    assert "BroadcastChannel('assimilis-chatwoot')" in notes_js

    assert "BroadcastChannel('assimilis-chatwoot')" in app_js
    assert "api/world/chatwoot" in app_js
    assert "getChatwootState" in app_js
    assert "chatwootApplySync" in app_js

    assert "vendor/chatwoot/chatwoot.css" in cw_html
    assert "vendor/chatwoot/chatwoot.js" in cw_html
    assert "chatwoot-app.js" in cw_html


@pytest.fixture()
def cw_mod(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_CHATWOOT_DIR", str(tmp_path))
    from api import world_chatwoot
    return world_chatwoot


def test_world_chatwoot_state_and_business_hours(cw_mod):
    snap, code = cw_mod.handle({"op": "state"})
    assert code == 200
    assert snap["ok"] is True
    assert len(snap["conversations"]) >= 2
    assert len(snap["inboxes"]) >= 3
    assert len(snap["settings"]["labels"]) >= 3
    assert snap["counts"]["all"] == len(snap["conversations"])

    # Mon 12:00 UTC is inside default 09:00-17:00; Sat 12:00 UTC is closed
    mon_open_ts = datetime(2026, 11, 16, 12, 0, tzinfo=timezone.utc).timestamp()
    sat_closed_ts = datetime(2026, 11, 21, 12, 0, tzinfo=timezone.utc).timestamp()
    hours = snap["settings"]["hours"]
    is_open, opens = cw_mod.evaluate_business_hours(hours, mon_open_ts)
    assert is_open is True and opens is None
    is_open2, opens2 = cw_mod.evaluate_business_hours(hours, sat_closed_ts)
    assert is_open2 is False and opens2 and "Monday" in opens2


def test_world_chatwoot_conversation_rules_notes_and_reports(cw_mod):
    # Force always-closed hours so simulate_customer triggers the Away Responder + automation rule
    closed_hours = {
        "on": True,
        "tz": "UTC",
        "days": {d: [] for d in cw_mod.DAYS},
        "away": "Away message for {name}; ref {ref}.",
    }
    res, code = cw_mod.handle({"op": "save_settings", "part": "hours", "value": closed_hours})
    assert code == 200
    assert res["open"] is False

    created, code = cw_mod.handle({
        "op": "conv_create",
        "name": "Samira Patel",
        "email": "samira@acme.test",
        "channel": "webchat",
        "message": "Hello, I need a refund and updated invoice please.",
    })
    assert code == 200
    conv = created["conversation"]
    cid = conv["id"]
    # Rule 'Tag billing & refund inquiries' auto-labels billing + adds @owner private note; away responder runs
    assert "billing" in conv["labels"]
    msgs = conv["messages"]
    assert any(m.get("private") and "billing" in m.get("content", "").lower() for m in msgs)
    assert any(m.get("holding") and "Samira Patel" in m.get("content", "") for m in msgs)
    assert created["counts"]["unread_mentions"] >= 1

    # Private note with @owner creates mention; mentions_read clears unread count
    replied, code = cw_mod.handle({
        "op": "conv_reply",
        "id": cid,
        "private": True,
        "content": "Checking @owner for approval",
    })
    assert code == 200
    assert any("@owner" in m["content"] and m["private"] for m in replied["conversation"]["messages"])

    read_res, code = cw_mod.handle({"op": "mentions_read"})
    assert code == 200
    assert read_res["counts"]["unread_mentions"] == 0

    # Public reply substitutes {name} and sets first_reply_at
    pub, code = cw_mod.handle({
        "op": "conv_reply",
        "id": cid,
        "private": False,
        "content": "Hi {name}, your refund is queued.",
    })
    assert code == 200
    assert "Hi Samira Patel, your refund is queued." in pub["conversation"]["messages"][-1]["content"]
    assert pub["conversation"]["first_reply_at"] is not None

    # Status, assignee, priority, labels, custom attributes, contact update, saved views
    st_res, code = cw_mod.handle({"op": "conv_status", "id": cid, "status": "resolved"})
    assert code == 200 and st_res["conversation"]["status"] == "resolved"
    as_res, code = cw_mod.handle({"op": "conv_assign", "id": cid, "assignee_id": "owner"})
    assert code == 200 and as_res["conversation"]["assignee_id"] == "owner"
    pr_res, code = cw_mod.handle({"op": "conv_priority", "id": cid, "priority": "urgent"})
    assert code == 200 and pr_res["conversation"]["priority"] == "urgent"
    lb_res, code = cw_mod.handle({"op": "conv_labels", "id": cid, "labels": ["billing", "vip"]})
    assert code == 200 and set(lb_res["conversation"]["labels"]) == {"billing", "vip"}
    at_res, code = cw_mod.handle({"op": "conv_attr", "id": cid, "attrs": {"order_id": "ORD-9001"}})
    assert code == 200 and at_res["conversation"]["custom_attributes"]["order_id"] == "ORD-9001"

    ct_res, code = cw_mod.handle({"op": "contact_update", "id": conv["contact_id"], "company_name": "Acme Corp"})
    assert code == 200
    assert any(c.get("company_name") == "Acme Corp" for c in ct_res["contacts"])

    vw_res, code = cw_mod.handle({"op": "save_view", "name": "Urgent", "filter": {"status": "open"}})
    assert code == 200
    vid = vw_res["views"][-1]["id"]
    dv_res, code = cw_mod.handle({"op": "delete_view", "id": vid})
    assert code == 200 and all(v["id"] != vid for v in dv_res["views"])

    # Inboxes & Website SDK snippet
    inb_res, code = cw_mod.handle({"op": "save_inbox", "name": "Portal Widget", "channel": "webchat"})
    assert code == 200 and any(b["name"] == "Portal Widget" for b in inb_res["inboxes"])
    snip_res, code = cw_mod.handle({"op": "widget_snippet", "base_url": "https://desk.example"})
    assert code == 200
    # Since 2026-11-19 the snippet loads the SDK from the World's own route (the old Chatwoot path is still served).
    assert '/api/world/chatwoot/sdk.js' in snip_res["snippet"] and snip_res.get("sdk_path") == "/api/world/chatwoot/sdk.js"
    assert "window.chatwootSDK.run" in snip_res["snippet"]

    # KPI Report
    rep_res, code = cw_mod.handle({"op": "report", "days": 7})
    assert code == 200
    rep = rep_res["report"]
    assert rep["conversations"] >= 3
    assert rep["messages_in"] >= 1
    assert isinstance(rep["by_day"], list) and isinstance(rep["by_label"], list) and isinstance(rep["by_agent"], list)


def test_world_chatwoot_validation_and_hermes_ai(cw_mod):
    _, code = cw_mod.handle({"op": "save_settings", "part": "hours", "value": {"on": True, "tz": "Invalid/Zone", "days": {}}})
    assert code == 400
    _, code = cw_mod.handle({"op": "save_settings", "part": "attributes", "value": [{"label": "Bad", "key": "1bad", "type": "text"}]})
    assert code == 400
    _, code = cw_mod.handle({"op": "save_settings", "part": "rules", "value": [{"name": "Empty", "when": {}, "then": {}}]})
    assert code == 400

    # AI draft & summarize with fake Hermes LLM
    calls = []

    def fake_llm(sys_p, usr_p):
        calls.append((sys_p, usr_p))
        return "Hermes drafted customer response ready to send."

    draft_res, code = cw_mod.handle({"op": "ai_draft", "id": 1001}, llm=fake_llm)
    assert code == 200
    assert draft_res["engine"] == "hermes"
    assert "Hermes drafted" in draft_res["draft"]
    assert len(calls) == 1

    # Fallback when llm is None or fails
    fb_res, code = cw_mod.handle({"op": "ai_draft", "id": 1001}, llm=None)
    assert code == 200 and fb_res["engine"] == "local-template" and fb_res["draft"]

    sum_res, code = cw_mod.handle({"op": "ai_summarize", "id": 1001}, llm=fake_llm)
    assert code == 200 and sum_res["engine"] == "hermes" and sum_res["summary"]


def test_routes_expose_chatwoot_gui_and_api(cw_mod, monkeypatch):
    routes_py = (WEBUI / "api" / "routes.py").read_text(encoding="utf-8")
    assert '"/chatwoot"' in routes_py
    assert '"/api/world/chatwoot"' in routes_py
    assert "chatwoot.html" in routes_py
    assert "world_chatwoot.handle" in routes_py

    # Verify chatwoot.html exists and can have CSRF injected seamlessly like routes.py does
    html = (WEBUI / "static" / "chatwoot.html").read_text(encoding="utf-8")
    assert "<head>" in html
    injected = html.replace("<head>", '<head>\n  <script>window.__HERMES_CONFIG__={csrfToken:"tok"};</script>', 1)
    assert 'csrfToken:"tok"' in injected
