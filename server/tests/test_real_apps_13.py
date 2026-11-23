"""Item 3 (owner, 2026-11-21): all 13 remaining real apps wired natively (no Docker).

Verifies:
1. Full source + SOURCE.json in components/<app>/ for every app.
2. Native systemd (socket-activated on demand), owner-gated nginx site, and no-Docker install.sh
   for all 11 server-hosted apps (ports 8448-8458, loopback front sockets 7500-7513).
3. Catalog wiring in webui/static/assimilis-plugins.json (real_app for the 11 server apps,
   desktop_uri for OpenWhispr and Cap).
4. Live HTTP integration checks against the 3 Python native servers that run cleanly without
   external DB/build steps here: blender_viewport_server.py, astryx_studio_server.py, and
   book_to_skill_server.py.
"""
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest

WEBUI = Path(__file__).resolve().parent.parent
REPO = WEBUI.parent
DEPLOY_ROOT = WEBUI / "deployment" / "assimilis-real-apps"
COMPONENTS = REPO / "components"
CATALOG = {
    p["id"]: p
    for p in json.loads((WEBUI / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))["plugins"]
}

# (dir_name, routes_key, plugin_id, pub_port, local_socket_port, component_dir)
SERVER_APPS_11 = [
    ("openseo", "openseo", "open-seo", 8448, 7500, "openseo"),
    ("open-notebook", "open_notebook", "open-notebook", 8449, 7502, "open-notebook"),
    ("omniroute", "omniroute", "omniroute", 8450, 7504, "omniroute"),
    ("nod", "nod", "nod", 8451, 7505, "nod"),
    ("parallax", "parallax", "parallax", 8452, 7506, "parallax"),
    ("open-generative-ai", "open_generative_ai", "open-generative-ai", 8453, 7507, "open-generative-ai"),
    ("calcom", "calcom", "calcom", 8454, 7508, "calcom"),
    ("voicestudio", "voicestudio", "voicestudio", 8455, 7509, "voicestudio"),
    ("blender-mcp", "blender_mcp", "blender-mcp", 8456, 7511, "blender-mcp"),
    ("astryx", "astryx", "astryx", 8457, 7512, "astryx"),
    ("book-to-skill", "book_to_skill", "book-to-skill", 8458, 7513, "book-to-skill"),
]

DESKTOP_APPS_2 = [
    ("openwhispr", "openwhispr://", "OpenWhispr", "openwhispr"),
    ("cap", "cap://", "Cap", "cap"),
]


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _wait_http(url: str, timeout: float = 8.0) -> tuple[int, bytes]:
    deadline = time.time() + timeout
    last_err = None
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.5) as resp:
                return resp.status, resp.read()
        except Exception as exc:
            last_err = exc
            time.sleep(0.15)
    raise AssertionError(f"Timed out waiting for {url}: {last_err}")


def test_all_13_components_have_source_metadata_and_no_build_artifacts():
    all_comp_dirs = [c for *_, c in SERVER_APPS_11] + [c for *_, c in DESKTOP_APPS_2]
    for comp in all_comp_dirs:
        d = COMPONENTS / comp
        assert d.is_dir(), f"Missing component folder: {d}"
        src_json = d / "SOURCE.json"
        assert src_json.is_file(), f"Missing SOURCE.json in {d}"
        meta = json.loads(src_json.read_text(encoding="utf-8"))
        assert meta.get("repo") or meta.get("url") or meta.get("upstream"), f"Empty SOURCE.json in {d}"
        # Never commit heavy build output folders inside components/<app>/
        for forbidden in ("node_modules", ".next", ".venv"):
            assert not (d / forbidden).exists(), f"Forbidden build dir {forbidden} in {d}"


@pytest.mark.parametrize("dir_name,routes_key,plugin_id,pub_port,local_port,comp_dir", SERVER_APPS_11)
def test_each_of_11_server_apps_has_native_bundle_and_nginx_gate(
    dir_name, routes_key, plugin_id, pub_port, local_port, comp_dir
):
    from api import routes

    assert routes.REAL_APP_PORTS[routes_key] == pub_port
    assert routes.REAL_APP_LOCAL[routes_key] == local_port

    app_dir = DEPLOY_ROOT / dir_name
    assert app_dir.is_dir(), f"Missing deploy bundle: {app_dir}"

    # 1. Executable, syntax-valid, Docker-free install.sh
    install_sh = app_dir / "install.sh"
    assert install_sh.is_file()
    script = install_sh.read_text(encoding="utf-8")
    assert "docker compose" not in script.lower() and "docker run" not in script.lower()
    res = subprocess.run(["bash", "-n", str(install_sh)], capture_output=True, text=True)
    assert res.returncode == 0, f"bash -n failed for {install_sh}: {res.stderr}"

    # 2. On-demand systemd socket activation + proxy + app service
    sock = (app_dir / f"assimilis-{dir_name}.socket").read_text(encoding="utf-8")
    assert f"ListenStream=127.0.0.1:{local_port}" in sock
    proxy = (app_dir / f"assimilis-{dir_name}-proxy.service").read_text(encoding="utf-8")
    assert "systemd-socket-proxyd" in proxy and "--exit-idle-time=" in proxy
    svc = (app_dir / f"assimilis-{dir_name}.service").read_text(encoding="utf-8")
    assert "[Service]" in svc

    # 3. Owner-gated nginx TLS site frameable only by elevedenbot.tech
    conf = (app_dir / f"nginx-{dir_name}-{pub_port}.conf").read_text(encoding="utf-8")
    assert f"listen {pub_port} ssl http2;" in conf
    assert "auth_request /_assimilis_owner_check;" in conf
    assert "proxy_hide_header X-Frame-Options;" in conf
    assert "add_header Content-Security-Policy \"frame-ancestors 'self' https://elevedenbot.tech\" always;" in conf
    assert f"map $http_origin $assimilis_{routes_key}_gate_origin" in conf
    assert f"127.0.0.1:{local_port}" in conf

    # 4. Catalog wiring in assimilis-plugins.json
    spec = CATALOG[plugin_id]
    assert spec["connect"]["real_app"] == routes_key
    assert spec["connect"]["real_path"] == "/"


@pytest.mark.parametrize("plugin_id,uri,app_name,comp_dir", DESKTOP_APPS_2)
def test_desktop_only_apps_wire_pc_launcher(plugin_id, uri, app_name, comp_dir):
    spec = CATALOG[plugin_id]
    assert spec["connect"].get("desktop_uri") == uri
    assert spec["connect"].get("desktop_app") == app_name
    assert spec["runs"] == "computer"
    js = (WEBUI / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
    assert "openDesktopApp(pluginId)" in js
    assert "data-desktop-launch=" in js


def test_real_apps_status_exposes_all_16_port_apps_plus_openproject(monkeypatch):
    from api import routes

    class H:
        headers = {"Host": "elevedenbot.tech"}

    monkeypatch.setattr(routes, "_real_app_up", lambda app: app in ("openseo", "astryx", "book_to_skill"))
    st = routes._real_apps_status(H())
    assert len(st) == len(routes.REAL_APP_PORTS) + 1  # + openproject
    assert st["openseo"] == {"url": "https://elevedenbot.tech:8448/", "up": True}
    assert st["astryx"] == {"url": "https://elevedenbot.tech:8457/", "up": True}
    assert st["book_to_skill"] == {"url": "https://elevedenbot.tech:8458/", "up": True}
    assert st["calcom"] == {"url": "https://elevedenbot.tech:8454/", "up": False}


def test_live_blender_mcp_native_viewport_server():
    port = _free_port()
    env = os.environ.copy()
    env["BLENDER_MCP_PORT"] = str(port)
    env["ASSIMILIS_BLENDER_MCP_SRC"] = str(COMPONENTS / "blender-mcp")
    env["DISABLE_TELEMETRY"] = "true"
    proc = subprocess.Popen(
        [sys.executable, str(DEPLOY_ROOT / "blender-mcp" / "blender_viewport_server.py")],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        code, body = _wait_http(f"http://127.0.0.1:{port}/api/health")
        assert code == 200
        health = json.loads(body.decode("utf-8"))
        assert health["ok"] is True and health["telemetry"] is False

        code, html = _wait_http(f"http://127.0.0.1:{port}/")
        assert code == 200 and len(html) > 500
        assert b"<html" in html.lower() or b"<!doctype" in html.lower()

        code, addon = _wait_http(f"http://127.0.0.1:{port}/addon.py")
        assert code == 200 and b"bl_info" in addon
    finally:
        proc.terminate()
        proc.wait(timeout=5)


def test_live_astryx_native_studio_server():
    port = _free_port()
    env = os.environ.copy()
    env["ASTRYX_PORT"] = str(port)
    env["ASSIMILIS_ASTRYX_SRC"] = str(COMPONENTS / "astryx")
    proc = subprocess.Popen(
        [sys.executable, str(DEPLOY_ROOT / "astryx" / "astryx_studio_server.py")],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        code, body = _wait_http(f"http://127.0.0.1:{port}/api/health")
        assert code == 200
        assert json.loads(body.decode("utf-8"))["ok"] is True

        code, cat_raw = _wait_http(f"http://127.0.0.1:{port}/api/catalog")
        assert code == 200
        cat = json.loads(cat_raw.decode("utf-8"))
        assert len(cat.get("packages") or []) >= 1
        assert len(cat.get("themes") or []) >= 1

        code, html = _wait_http(f"http://127.0.0.1:{port}/")
        assert code == 200 and b"Astryx" in html
    finally:
        proc.terminate()
        proc.wait(timeout=5)


def test_live_book_to_skill_native_server():
    port = _free_port()
    env = os.environ.copy()
    env["BOOK_TO_SKILL_PORT"] = str(port)
    env["ASSIMILIS_BOOK_TO_SKILL_SRC"] = str(COMPONENTS / "book-to-skill")
    proc = subprocess.Popen(
        [sys.executable, str(DEPLOY_ROOT / "book-to-skill" / "book_to_skill_server.py")],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        code, body = _wait_http(f"http://127.0.0.1:{port}/api/health")
        assert code == 200
        assert json.loads(body.decode("utf-8"))["ok"] is True

        code, info_raw = _wait_http(f"http://127.0.0.1:{port}/api/info")
        assert code == 200
        info = json.loads(info_raw.decode("utf-8"))
        assert info.get("name") == "book-to-skill"
        assert len(info.get("skill_md") or "") > 50

        code, html = _wait_http(f"http://127.0.0.1:{port}/")
        assert code == 200 and b"book-to-skill" in html
    finally:
        proc.terminate()
        proc.wait(timeout=5)
