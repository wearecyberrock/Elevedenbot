"""Assimilis devices: pairing phones and laptops with the notes vault, protected until their first full sync."""
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import pytest

import api.assimilis_devices as devices
import api.routes as routes

SERVER = "DOT2HNR-53T5DYP-M7TDLEA-XGDRXIG-VZX4RQR-S4B2JDT-NTQJ5HG-ZF2BWA6"
LAPTOP = "CW3KE6E-VPKNYV4-PQUSQ2C-MSWXKWY-JMNC7JL-PKWSESR-OVRIGII-RITLTAE"
PHONE = "5GIUTHO-5VX3IJE-JWU45RR-RFUOZBZ-CUAGSBN-FQ2JDQ2-GVDLTKG-XJVLSAW"
KEY = "fixture-api-key"


class FakeSyncthing:
    """The parts of Syncthing's REST API the pairing uses, with check-digit validation by a fixed list."""

    def __init__(self):
        self.devices = {SERVER: dict(deviceID=SERVER, name="Assimilis server")}
        self.folder = dict(id="assimilis-notes", label="Assimilis notes", type="sendreceive", paused=False,
                           devices=[dict(deviceID=SERVER)])
        self.completion = {}
        self.connected = set()
        self.need = 0
        self.pending = {}
        self.calls = []
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _send(self, code, payload):
                data = json.dumps(payload).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def _route(self, method):
                if self.headers.get("X-API-Key") != KEY:
                    return self._send(403, {"error": "bad key"})
                u = urlparse(self.path)
                q = {k: v[0] for k, v in parse_qs(u.query).items()}
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"null")
                fake.calls.append((method, u.path, body))
                p = u.path
                if p == "/rest/svc/deviceid":
                    ok = q["id"] in (SERVER, LAPTOP, PHONE)
                    return self._send(200, {"id": q["id"]} if ok else {"error": "check digit incorrect"})
                if p == "/rest/system/status":
                    return self._send(200, {"myID": SERVER})
                if p == "/rest/config/devices" and method == "GET":
                    return self._send(200, list(fake.devices.values()))
                if p == "/rest/config/devices" and method == "POST":
                    fake.devices[body["deviceID"]] = body
                    return self._send(200, {})
                if p.startswith("/rest/config/devices/") and method == "DELETE":
                    fake.devices.pop(p.rsplit("/", 1)[-1], None)
                    return self._send(200, {})
                if p == "/rest/config/folders/assimilis-notes" and method == "GET":
                    return self._send(200, fake.folder)
                if p == "/rest/config/folders/assimilis-notes" and method == "PATCH":
                    fake.folder.update(body)
                    return self._send(200, {})
                if p == "/rest/system/connections":
                    return self._send(200, {"connections": {d: {"connected": d in fake.connected} for d in fake.devices}})
                if p == "/rest/db/completion":
                    c = fake.completion.get(q["device"], ("notSharing", 0))
                    return self._send(200, {"remoteState": c[0], "completion": c[1], "needItems": 0})
                if p == "/rest/db/status":
                    return self._send(200, {"needFiles": fake.need, "needDirectories": 0, "localFiles": 205, "globalFiles": 205 + fake.need})
                if p == "/rest/cluster/pending/devices":
                    return self._send(200, fake.pending)
                return self._send(404, {"error": "no route"})

            def do_GET(self):
                self._route("GET")

            def do_POST(self):
                self._route("POST")

            def do_PATCH(self):
                self._route("PATCH")

            def do_DELETE(self):
                self._route("DELETE")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = "http://127.0.0.1:%d" % self.server.server_address[1]

    def close(self):
        self.server.shutdown()
        self.server.server_close()


@pytest.fixture
def st(tmp_path, monkeypatch):
    fake = FakeSyncthing()
    cfg = tmp_path / "config.xml"
    cfg.write_text("<configuration><gui><apikey>%s</apikey></gui></configuration>" % KEY)
    monkeypatch.setenv("ASSIMILIS_SYNCTHING_CONFIG", str(cfg))
    monkeypatch.setenv("ASSIMILIS_SYNCTHING_URL", fake.url)
    monkeypatch.setenv("ASSIMILIS_DEVICES_STATE", str(tmp_path / "devices.json"))
    monkeypatch.setattr(devices, "_start_watch", lambda interval=60: None)
    yield fake
    fake.close()


def shared(fake):
    return [d["deviceID"] for d in fake.folder["devices"]]


def test_pairing_adds_the_device_shares_the_folder_and_protects_the_vault(st):
    out = devices.approve(" cw3ke6e-vpknyv4-pqusq2c-mswxkwy-jmnc7jl-pkwsesr-ovrigii-ritltae ", "laptop")
    assert st.devices[LAPTOP]["name"] == "laptop" and st.devices[LAPTOP]["autoAcceptFolders"] is False
    assert shared(st) == [SERVER, LAPTOP]
    assert st.folder["type"] == "sendonly", "nothing comes in from a new device until its first full sync"
    assert out["server_id"] == SERVER and out["two_way"] is False
    assert [(d["name"], d["protected"], d["words"]) for d in out["devices"]] == [("laptop", True, "Offline (Syncthing is not running on it, or it has no connection)")]
    again = devices.approve(LAPTOP, "laptop")
    assert shared(st) == [SERVER, LAPTOP], "pairing twice changes nothing"
    assert again["devices"][0]["id"] == LAPTOP


def test_two_way_comes_back_only_after_every_new_device_has_everything(st):
    devices.approve(LAPTOP, "laptop")
    devices.approve(PHONE, "phone")
    st.connected |= {LAPTOP, PHONE}
    st.completion[LAPTOP] = ("valid", 100)
    st.completion[PHONE] = ("notSharing", 0)
    assert devices.settle()["waiting"] == [PHONE] and st.folder["type"] == "sendonly"
    words = {d["name"]: d["words"] for d in devices.status()["devices"]}
    assert words == {"laptop": "Connected · up to date", "phone": "Connected, but it has not accepted the “Assimilis notes” folder yet"}
    st.completion[PHONE] = ("valid", 60)
    assert devices.status()["devices"][1]["words"] == "Connected · getting your notes (60%)"
    st.completion[PHONE] = ("valid", 100)
    assert devices.settle()["changed"] is True and st.folder["type"] == "sendreceive"
    assert devices.settle()["changed"] is False


def test_a_device_offering_unexpected_files_keeps_the_vault_send_only_and_says_so(st):
    devices.approve(LAPTOP, "laptop")
    st.connected.add(LAPTOP)
    st.completion[LAPTOP] = ("valid", 100)
    st.need = 6000
    assert devices.settle()["incoming"] == 6000 and st.folder["type"] == "sendonly"
    assert "offering 6000 files" in devices.status()["warning"]
    assert devices.two_way_now()["two_way"] is True, "the owner can still decide"


def test_refusals_and_removal(st):
    for bad, why in (("hello", "That is not a device ID"), (LAPTOP[:-1] + "A", "has a typo"), (SERVER, "server's own ID")):
        with pytest.raises(ValueError, match=why):
            devices.approve(bad, "x")
    devices.approve(PHONE, "phone")
    out = devices.remove(PHONE)
    assert PHONE not in st.devices and shared(st) == [SERVER] and out["devices"] == []
    with pytest.raises(ValueError):
        devices.remove(SERVER)


def test_pending_devices_are_listed_for_approval(st):
    st.pending = {PHONE: {"name": "SM-A145M", "address": "x"}}
    assert devices.status()["pending"] == [{"id": PHONE, "name": "SM-A145M"}]


def call(handler_fn, *args):
    captured = {}
    orig_j, orig_bad = routes.j, routes.bad
    routes.j = lambda h, payload, status=200, **k: captured.update(payload=payload, status=status)
    routes.bad = lambda h, msg, status=400: captured.update(payload={"error": msg}, status=status)
    try:
        handler_fn(object(), *args)
    finally:
        routes.j, routes.bad = orig_j, orig_bad
    return captured["status"], captured["payload"]


def test_routes_answer_in_plain_words(st):
    status, out = call(routes._handle_devices_post, "approve", {"device_id": LAPTOP, "name": "laptop"})
    assert status == 200 and out["devices"][0]["id"] == LAPTOP
    status, out = call(routes._handle_devices_post, "approve", {"device_id": "nope", "name": "x"})
    assert status == 400 and "not a device ID" in out["error"]
    status, out = call(routes._handle_devices_get)
    assert status == 200 and out["available"] is True and out["folder"]["type"] == "sendonly"


def test_without_syncthing_devices_are_unavailable_not_an_error(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_SYNCTHING_CONFIG", str(tmp_path / "missing.xml"))
    status, out = call(routes._handle_devices_get)
    assert status == 200 and out == {"available": False, "error": "Device sync is not set up on this account", "devices": []}
    status, out = call(routes._handle_devices_post, "approve", {"device_id": LAPTOP})
    assert status == 503
