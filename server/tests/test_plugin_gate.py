"""DAOP phase 5, slice 2: the plugin gate's nginx config.

A plugin's own GUI is reached only at /assimilis-plugins/<id>/, after the accounts service says this person may use it.
The plugin never sees Assimilis's cookies or Authorization header, can't set cookies here, and runs sandboxed in an
opaque origin, so its scripts can't call the Assimilis API as the person signed in."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GATE = ROOT / "server/deployment/assimilis-plugin-gate"
CONF = (GATE / "nginx-plugin-gate.conf").read_text(encoding="utf-8")
PROXY = (GATE / "plugin-proxy.conf").read_text(encoding="utf-8")
CATALOG = {p["id"]: p for p in json.loads((ROOT / "server/static/assimilis-plugins.json").read_text(encoding="utf-8"))["plugins"]}


def blocks():
    return {m.group(1): m.group(2) for m in re.finditer(r"location /assimilis-plugins/([a-z0-9-]+)/ \{(.*?)\n\}", CONF, re.S)}


def test_the_check_asks_the_accounts_service_and_is_internal():
    check = CONF.split("location = /_assimilis_plugin_check {", 1)[1].split("\n}", 1)[0]
    assert "internal;" in check
    assert "proxy_pass http://127.0.0.1:8793/v1/business/plugins/$assimilis_plugin_id/access;" in check
    assert "proxy_pass_request_body off;" in check and 'proxy_set_header Content-Length "";' in check
    assert "proxy_set_header Cookie $http_cookie;" in check                  # the sign-in goes to the check, only


def test_every_plugin_location_is_gated_and_matches_the_catalog():
    found = blocks()
    assert "roamies" in found
    for pid, block in found.items():
        assert pid in CATALOG, pid
        assert f"set $assimilis_plugin_id {pid};" in block
        assert "include /opt/assimilis/webui/deployment/assimilis-plugin-gate/plugin-proxy.conf;" in block
        assert f"proxy_redirect / /assimilis-plugins/{pid}/;" in block
        upstream = re.search(r"proxy_pass (http://127\.0\.0\.1:\d+)/;", block)
        assert upstream, pid                                                 # loopback only
        if CATALOG[pid]["connect"].get("url", "").startswith("http://127.0.0.1:"):
            assert upstream.group(1) == CATALOG[pid]["connect"]["url"], pid
    assert "auth_request" not in "".join(found.values())                    # it comes from the shared file, always


def test_nothing_of_the_sign_in_reaches_the_plugin_and_it_runs_sandboxed():
    assert "auth_request /_assimilis_plugin_check;" in PROXY and "error_page 401 = @assimilis_signin;" in PROXY
    for header in ("Cookie", "Authorization", "Remote-User", "X-Assimilis-Owner"):
        assert f'proxy_set_header {header} "";' in PROXY, header
    assert "proxy_hide_header Set-Cookie;" in PROXY
    csp = re.search(r'add_header Content-Security-Policy "([^"]+)" always;', PROXY).group(1)
    assert csp.startswith("sandbox ") and "allow-same-origin" not in csp
    assert 'add_header X-Frame-Options "SAMEORIGIN" always;' in PROXY


def test_the_docs_and_server_steps_say_how_to_turn_it_on():
    docs = (ROOT / "docs/PLUGIN-OBJECTS.md").read_text(encoding="utf-8")
    assert "## The plugin gate" in docs and "include /opt/assimilis/webui/deployment/assimilis-plugin-gate/nginx-plugin-gate.conf;" in docs
    steps = (ROOT / "plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md").read_text(encoding="utf-8")
    assert "## 27. DAOP phase 5, slice 2: the plugin gate" in steps and "sudo nginx -t && sudo systemctl reload nginx" in steps
