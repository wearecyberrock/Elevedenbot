"""Assimilis devices: pair a phone or laptop with the notes vault from the signed-in owner page.

The server's Syncthing (assimilis-notes-sync.service) shares one folder, the assimilis-memory vault. Approving a
device here adds it to Syncthing and shares that folder with it. New devices are protected: the server's folder
turns send-only (it sends notes out, takes nothing in) until every new device has the notes in full and is
offering nothing the server lacks; then two-way sync comes back by itself (settle). A device whose folder path
is wrong (a whole user folder, say) can therefore never push its files into the vault.

Talks to Syncthing's REST API on localhost with the key from its config file. The key never leaves this
process. Only the owner's server can read that config; anywhere else devices are simply unavailable.
"""
from __future__ import annotations

import json
import os
import re
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

FOLDER = "assimilis-notes"
ID_SHAPE = re.compile(r"^[A-Z2-7]{7}(-[A-Z2-7]{7}){7}$")
_lock = threading.Lock()
_watch = {"thread": None}


def config_path() -> Path:
    return Path(os.environ.get("ASSIMILIS_SYNCTHING_CONFIG", "/var/lib/assimilis-notes-sync/config.xml"))


def base_url() -> str:
    return os.environ.get("ASSIMILIS_SYNCTHING_URL", "http://127.0.0.1:8384").rstrip("/")


def state_path() -> Path:
    default = Path(os.environ.get("HERMES_WEBUI_STATE_DIR", Path.home() / ".local/state/assimilis-webui")) / "assimilis-devices.json"
    return Path(os.environ.get("ASSIMILIS_DEVICES_STATE", default))


class Unavailable(Exception):
    """No Syncthing for this account (not the owner's server, or the service is down)."""


def _key() -> str:
    try:
        text = config_path().read_text(encoding="utf-8")
    except OSError:
        raise Unavailable("Device sync is not set up on this account") from None
    m = re.search(r"<apikey>([^<]+)</apikey>", text)
    if not m:
        raise Unavailable("Device sync is not set up on this account")
    return m.group(1).strip()


def _call(method: str, path: str, body=None, params=None):
    url = base_url() + path + ("?" + urllib.parse.urlencode(params) if params else "")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"X-API-Key": _key(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            raw = r.read()
    except urllib.error.HTTPError as e:
        raise ValueError((e.read() or b"").decode("utf-8", "replace")[:200] or f"Syncthing answered {e.code}") from None
    except (urllib.error.URLError, OSError):
        raise Unavailable("Device sync is not running right now") from None
    return json.loads(raw) if raw.strip() else None


def _state() -> dict:
    try:
        data = json.loads(state_path().read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _save_state(data: dict) -> None:
    p = state_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=p.parent, prefix=".devices-")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f)
    os.chmod(tmp, 0o600)
    os.replace(tmp, p)


def normal_id(device_id: object) -> str:
    """A Syncthing device ID, checked by shape here and by its check digits in Syncthing."""
    if not isinstance(device_id, str):
        raise ValueError("A device ID is required")
    cleaned = re.sub(r"\s+", "", device_id).upper()
    if not ID_SHAPE.match(cleaned):
        raise ValueError("That is not a device ID (it looks like XXXXXXX-XXXXXXX-… in 8 groups)")
    answer = _call("GET", "/rest/svc/deviceid", params={"id": cleaned}) or {}
    if answer.get("error") or not answer.get("id"):
        raise ValueError("That device ID has a typo (its check letters do not match)")
    return answer["id"]


def _clean_name(name: object) -> str:
    text = re.sub(r"[\x00-\x1f<>]+", " ", name if isinstance(name, str) else "").strip()[:40]
    return text or "device"


def status() -> dict:
    """Server ID, the notes folder and every paired device with plain words for its state."""
    me = (_call("GET", "/rest/system/status") or {}).get("myID", "")
    folder = _call("GET", f"/rest/config/folders/{FOLDER}") or {}
    names = {d["deviceID"]: d.get("name") or "device" for d in (_call("GET", "/rest/config/devices") or [])}
    conns = (_call("GET", "/rest/system/connections") or {}).get("connections", {})
    db = _call("GET", "/rest/db/status", params={"folder": FOLDER}) or {}
    protected = set(_state().get("protect", {}))
    devices = []
    for entry in folder.get("devices", []):
        did = entry["deviceID"]
        if did == me:
            continue
        c = conns.get(did, {})
        comp = _call("GET", "/rest/db/completion", params={"folder": FOLDER, "device": did}) or {}
        remote = comp.get("remoteState", "unknown")
        pct = round(float(comp.get("completion", 0)))
        if not c.get("connected"):
            words = "Offline (Syncthing is not running on it, or it has no connection)"
        elif remote == "notSharing":
            words = "Connected, but it has not accepted the “Assimilis notes” folder yet"
        elif pct >= 100:
            words = "Connected · up to date"
        else:
            words = f"Connected · getting your notes ({pct}%)"
        devices.append(dict(id=did, name=names.get(did, "device"), connected=bool(c.get("connected")), completion=pct,
                            folder=remote, words=words, protected=did in protected))
    pending = [dict(id=did, name=(info or {}).get("name") or "device")
               for did, info in ((_call("GET", "/rest/cluster/pending/devices") or {}).items()) if did not in names]
    incoming = int(db.get("needFiles", 0)) + int(db.get("needDirectories", 0))
    return dict(available=True, server_id=me, folder=dict(id=FOLDER, label=folder.get("label", ""), type=folder.get("type", ""),
                paused=bool(folder.get("paused"))), two_way=folder.get("type") == "sendreceive", devices=devices,
                pending=pending, offered_incoming=incoming,
                warning=(f"A device is offering {incoming} file{'s' if incoming != 1 else ''} the server does not have. "
                         "Check that its folder is a new, empty “Assimilis notes” folder, not a whole user folder."
                         if incoming and folder.get("type") != "sendreceive" else ""))


def _set_type(kind: str) -> None:
    _call("PATCH", f"/rest/config/folders/{FOLDER}", {"type": kind})


def approve(device_id: object, name: object) -> dict:
    """Pair a device: add it, share the notes folder with it, and protect the vault until its first full sync."""
    with _lock:
        did = normal_id(device_id)
        me = (_call("GET", "/rest/system/status") or {}).get("myID", "")
        if did == me:
            raise ValueError("That is the server's own ID; enter the ID shown on your phone or laptop")
        label = _clean_name(name)
        known = {d["deviceID"] for d in (_call("GET", "/rest/config/devices") or [])}
        if did not in known:
            _call("POST", "/rest/config/devices", dict(deviceID=did, name=label, addresses=["dynamic"], autoAcceptFolders=False))
        folder = _call("GET", f"/rest/config/folders/{FOLDER}") or {}
        if did not in {d["deviceID"] for d in folder.get("devices", [])}:
            devices = folder.get("devices", []) + [dict(deviceID=did, introducedBy="", encryptionPassword="")]
            _call("PATCH", f"/rest/config/folders/{FOLDER}", {"devices": devices})
            data = _state()
            data.setdefault("protect", {})[did] = int(time.time())
            if folder.get("type") == "sendreceive":
                data["two_way_before"] = True
                _set_type("sendonly")
            _save_state(data)
        _start_watch()
    return status()


def remove(device_id: object) -> dict:
    """Unpair a device: stop sharing and forget it. Its own copy of the notes stays on it."""
    with _lock:
        did = normal_id(device_id)
        me = (_call("GET", "/rest/system/status") or {}).get("myID", "")
        if did == me:
            raise ValueError("The server cannot remove itself")
        folder = _call("GET", f"/rest/config/folders/{FOLDER}") or {}
        _call("PATCH", f"/rest/config/folders/{FOLDER}", {"devices": [d for d in folder.get("devices", []) if d["deviceID"] != did]})
        if did in {d["deviceID"] for d in (_call("GET", "/rest/config/devices") or [])}:
            _call("DELETE", f"/rest/config/devices/{did}")
        data = _state()
        data.get("protect", {}).pop(did, None)
        _save_state(data)
    settle()
    return status()


def settle() -> dict:
    """Bring two-way sync back once every new device has the notes in full and nothing unexpected is incoming."""
    with _lock:
        data = _state()
        protect = data.get("protect", {})
        if not protect and not data.get("two_way_before"):
            return dict(changed=False)
        folder = _call("GET", f"/rest/config/folders/{FOLDER}") or {}
        shared = {d["deviceID"] for d in folder.get("devices", [])}
        for did in list(protect):
            if did not in shared:
                protect.pop(did)
                continue
            comp = _call("GET", "/rest/db/completion", params={"folder": FOLDER, "device": did}) or {}
            if comp.get("remoteState") == "valid" and float(comp.get("completion", 0)) >= 100:
                protect.pop(did)
        db = _call("GET", "/rest/db/status", params={"folder": FOLDER}) or {}
        incoming = int(db.get("needFiles", 0)) + int(db.get("needDirectories", 0))
        changed = False
        if not protect and data.get("two_way_before") and not incoming and folder.get("type") == "sendonly":
            _set_type("sendreceive")
            data.pop("two_way_before", None)
            changed = True
        elif not protect and folder.get("type") == "sendreceive":
            data.pop("two_way_before", None)
        _save_state(data)
        return dict(changed=changed, waiting=sorted(protect), incoming=incoming)


def two_way_now() -> dict:
    """The owner's override: two-way sync now, without waiting for the new devices."""
    with _lock:
        _set_type("sendreceive")
        _save_state({})
    return status()


def _start_watch(interval: int = 60) -> None:
    """While any device is protected, check every minute (survives no restart; settle also runs on each status)."""
    if _watch["thread"] and _watch["thread"].is_alive():
        return

    def run():
        while True:
            time.sleep(interval)
            try:
                if not _state().get("protect") and not _state().get("two_way_before"):
                    return
                settle()
            except Exception:
                pass

    _watch["thread"] = threading.Thread(target=run, daemon=True, name="assimilis-devices-settle")
    _watch["thread"].start()
