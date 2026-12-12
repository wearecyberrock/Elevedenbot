"""Live Browser objects on the canvas: a real Chromium on this machine, one tab per object, streamed into the canvas.

Web pages refuse to load inside an iframe (X-Frame-Options / CSP frame-ancestors), so the World cannot show the web
directly. Instead this server runs headless Chromium, the tab's screen is streamed as JPEG frames (Chrome DevTools
Protocol screencast), and clicks, scrolls, typing and keys go back to the tab. Agents use the same tabs through the
``op`` API (``read`` returns the page text), so the owner watches them browse and can take over.

Only http(s) pages open; file:, chrome:, javascript: and data: never do. The routes are behind the Assimilis login.
No third-party packages: a small WebSocket client below talks to Chromium's DevTools socket on 127.0.0.1.
"""
from __future__ import annotations

import base64
import json
import os
import re
import shutil
import socket
import struct
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import urlparse

IDLE_TAB_S = 300        # a tab nobody watched for 5 minutes is closed
IDLE_BROWSER_S = 600    # Chromium with no tabs for 10 minutes is stopped
MAX_TABS = 8
AGENT_OPS = {"open", "navigate", "read", "click", "type", "key", "scroll", "back", "forward", "reload", "state", "close"}
_SID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_KEYS = {
    "Enter": (13, "\r"), "Backspace": (8, ""), "Tab": (9, "\t"), "Escape": (27, ""), "Delete": (46, ""),
    "ArrowLeft": (37, ""), "ArrowUp": (38, ""), "ArrowRight": (39, ""), "ArrowDown": (40, ""),
    "Home": (36, ""), "End": (35, ""), "PageUp": (33, ""), "PageDown": (34, ""),
}


class BrowserError(Exception):
    pass


def safe_url(raw: str) -> str:
    """An http(s) URL to open, or about:blank. Bare words become a search; bare hosts get https://."""
    u = " ".join(str(raw or "").split())[:2000]
    if not u or u == "about:blank":
        return "about:blank"
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", u):
        if " " in u or "." not in u:
            from urllib.parse import quote_plus
            return "https://duckduckgo.com/?q=" + quote_plus(u)
        u = "https://" + u
    p = urlparse(u)
    if p.scheme not in ("http", "https") or not p.netloc:
        raise BrowserError("Only http and https pages can be opened")
    return u


# ── a minimal WebSocket client (RFC 6455, text frames, client masking) ──────────────────────────────────────────────

class _WS:
    def __init__(self, url: str, timeout: float = 10.0):
        p = urlparse(url)
        self.sock = socket.create_connection((p.hostname, p.port or 80), timeout=timeout)
        key = base64.b64encode(os.urandom(16)).decode()
        path = p.path + (("?" + p.query) if p.query else "")
        req = (f"GET {path} HTTP/1.1\r\nHost: {p.hostname}:{p.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
               f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n")
        self.sock.sendall(req.encode())
        head = b""
        while b"\r\n\r\n" not in head:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise BrowserError("DevTools socket closed during handshake")
            head += chunk
        if b" 101 " not in head.split(b"\r\n", 1)[0]:
            raise BrowserError("DevTools refused the connection")
        self.buf = head.split(b"\r\n\r\n", 1)[1]
        self.sock.settimeout(None)
        self.lock = threading.Lock()

    def send(self, text: str) -> None:
        data = text.encode()
        n = len(data)
        head = bytes([0x81])
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            head += bytes([0x80 | 127]) + struct.pack(">Q", n)
        mask = os.urandom(4)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        with self.lock:
            self.sock.sendall(head + mask + masked)

    def _read(self, n: int) -> bytes:
        while len(self.buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise BrowserError("DevTools socket closed")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def recv(self) -> str:
        parts = []
        while True:
            b1, b2 = self._read(2)
            op, n = b1 & 0x0F, b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read(8))[0]
            if b2 & 0x80:
                mask = self._read(4)
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(self._read(n)))
            else:
                payload = self._read(n)
            if op == 0x8:
                raise BrowserError("DevTools socket closed")
            if op == 0x9:  # ping -> pong
                with self.lock:
                    self.sock.sendall(bytes([0x8A, 0x80 | len(payload)]) + os.urandom(4) + payload)
                continue
            if op in (0x1, 0x2, 0x0):
                parts.append(payload)
                if b1 & 0x80:
                    return b"".join(parts).decode("utf-8", "replace")

    def close(self) -> None:
        try:
            self.sock.close()
        except OSError:
            pass


# ── Chromium and its tabs ───────────────────────────────────────────────────────────────────────────────────────────

def _chromium_executable() -> str | None:
    env = os.environ.get("ASSIMILIS_CHROMIUM", "").strip()
    if env and os.path.isfile(env):
        return env
    try:  # Hermes's own lookup (browser.executable_path, its packaged Chromium)
        from tools.browser_launcher import _resolve_executable  # type: ignore
        exe = _resolve_executable()
        if exe:
            return exe
    except Exception:
        pass
    for name in ("chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "msedge", "chrome"):
        found = shutil.which(name)
        if found:
            return found
    cands = [
        "/opt/pw-browsers/chromium",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ]
    if os.name == "nt":
        pf = os.environ.get("ProgramFiles", r"C:\Program Files")
        pfx86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
        local = os.environ.get("LOCALAPPDATA", "")
        cands = [
            os.path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(pfx86, "Google", "Chrome", "Application", "chrome.exe"),
            os.path.join(local, "Google", "Chrome", "Application", "chrome.exe") if local else "",
            os.path.join(pfx86, "Microsoft", "Edge", "Application", "msedge.exe"),
            os.path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
        ] + cands
    for cand in cands:
        if cand and os.path.isfile(cand):
            return cand
    return None


def _clear_stale_profile(profile: str) -> None:
    """Stop a Chromium left over from an earlier server run (it holds this profile's lock) and drop stale locks.

    The profile is Assimilis's own (STATE_DIR/holo-browser/profile), so a browser holding it is always ours."""
    lock = Path(profile) / "SingletonLock"
    try:
        target = os.readlink(lock)  # "<host>-<pid>"
    except OSError:
        target = ""
    pid = int(target.rsplit("-", 1)[-1]) if target and target.rsplit("-", 1)[-1].isdigit() else 0
    if pid and os.name != "nt":
        try:
            cmd = Path(f"/proc/{pid}/cmdline").read_bytes().decode("utf-8", "replace") if Path(f"/proc/{pid}").exists() else ""
        except OSError:
            cmd = ""
        if profile in cmd or (not Path("/proc").exists()):
            try:
                os.kill(pid, 15)
                for _ in range(30):
                    time.sleep(0.1)
                    os.kill(pid, 0)
            except OSError:
                pass
    for name in ("SingletonLock", "SingletonCookie", "SingletonSocket"):
        try:
            (Path(profile) / name).unlink()
        except OSError:
            pass


class _Tab:
    def __init__(self, sid: str, target: str, session: str):
        self.sid, self.target, self.session = sid, target, session
        self.frame = b""
        self.seq = 0
        self.width, self.height = 1280, 800
        self.url, self.title = "about:blank", ""
        self.loading = False
        self.seen = time.time()
        self.cond = threading.Condition()


class BrowserHub:
    """One Chromium for every Live Browser object; one tab (CDP target) per object."""

    def __init__(self):
        self.lock = threading.RLock()
        self.proc: subprocess.Popen | None = None
        self.ws: _WS | None = None
        self.tabs: dict[str, _Tab] = {}
        self.by_session: dict[str, _Tab] = {}
        self.pending: dict[int, dict] = {}
        self.next_id = 0
        self.profile = ""
        self.last_used = time.time()
        self.reaper: threading.Thread | None = None

    # -- process -----------------------------------------------------------------------------------------------------

    def _start(self) -> None:
        if self.ws:
            return
        exe = _chromium_executable()
        if not exe:
            raise BrowserError("No Chromium on this machine. Install Chromium or Chrome, or set ASSIMILIS_CHROMIUM.")
        try:
            from api.config import STATE_DIR
            base = Path(STATE_DIR) / "holo-browser"
        except Exception:
            base = Path(tempfile.gettempdir()) / "assimilis-holo-browser"
        base.mkdir(parents=True, exist_ok=True)
        self.profile = str(base / "profile")
        argv = [exe, "--remote-debugging-port=0", f"--user-data-dir={self.profile}", "--headless=new",
                "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
                "--disable-component-update", "--disable-default-apps", "--disable-sync",
                "--disable-features=Translate", "--hide-scrollbars", "--mute-audio", "--password-store=basic"]
        if os.name != "nt" and (hasattr(os, "geteuid") and os.geteuid() == 0 or os.path.exists("/.dockerenv")):
            argv += ["--no-sandbox", "--disable-dev-shm-usage"]
        argv.append("about:blank")
        _clear_stale_profile(self.profile)
        port_file = Path(self.profile) / "DevToolsActivePort"
        try:
            port_file.unlink()
        except OSError:
            pass
        self.proc = subprocess.Popen(argv, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                     start_new_session=os.name != "nt")
        deadline = time.time() + 30
        while time.time() < deadline:
            if self.proc.poll() is not None:
                raise BrowserError("Chromium exited at start-up")
            try:
                lines = port_file.read_text().split("\n")
                if len(lines) >= 2 and lines[0].strip() and lines[1].strip():
                    port, path = int(lines[0]), lines[1].strip()
                    break
            except (OSError, ValueError):
                pass
            time.sleep(0.1)
        else:
            self._kill()
            raise BrowserError("Chromium did not open its DevTools port")
        self.ws = _WS(f"ws://127.0.0.1:{port}{path}")
        if not getattr(self, "_atexit", False):
            import atexit
            atexit.register(self.stop)  # never leave a Chromium holding the profile when the server exits
            self._atexit = True
        threading.Thread(target=self._reader, name="holo-browser-cdp", daemon=True).start()
        if not self.reaper or not self.reaper.is_alive():
            self.reaper = threading.Thread(target=self._reap, name="holo-browser-reaper", daemon=True)
            self.reaper.start()

    def _kill(self) -> None:
        if self.ws:
            self.ws.close()
        self.ws = None
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        self.proc = None
        self.tabs.clear()
        self.by_session.clear()
        for waiter in self.pending.values():
            waiter["error"] = "Chromium stopped"
            waiter["event"].set()
        self.pending.clear()

    def stop(self) -> None:
        with self.lock:
            self._kill()

    def _reap(self) -> None:
        while True:
            time.sleep(15)
            with self.lock:
                if not self.ws:
                    return
                now = time.time()
                for sid in [s for s, t in self.tabs.items() if now - t.seen > IDLE_TAB_S]:
                    try:
                        self._close_tab(sid)
                    except BrowserError:
                        pass
                if not self.tabs and now - self.last_used > IDLE_BROWSER_S:
                    self._kill()
                    return

    # -- protocol ----------------------------------------------------------------------------------------------------

    def _reader(self) -> None:
        ws = self.ws
        try:
            while ws is self.ws and ws is not None:
                msg = json.loads(ws.recv())
                if "id" in msg:
                    waiter = self.pending.pop(msg["id"], None)
                    if waiter:
                        waiter["msg"] = msg
                        waiter["event"].set()
                    continue
                self._event(msg)
        except (BrowserError, OSError, ValueError):
            with self.lock:
                if ws is self.ws:
                    self._kill()

    def _event(self, msg: dict) -> None:
        tab = self.by_session.get(msg.get("sessionId", ""))
        method, params = msg.get("method", ""), msg.get("params") or {}
        if not tab:
            return
        if method == "Page.screencastFrame":
            try:
                data = base64.b64decode(params.get("data", ""))
            except ValueError:
                data = b""
            with tab.cond:
                tab.frame = data
                tab.seq += 1
                tab.cond.notify_all()
            try:
                self._send("Page.screencastFrameAck", {"sessionId": params.get("sessionId")}, session=tab.session, wait=False)
            except BrowserError:
                pass
        elif method == "Page.frameNavigated" and not (params.get("frame") or {}).get("parentId"):
            tab.url = (params.get("frame") or {}).get("url", tab.url)
        elif method == "Page.loadEventFired":
            tab.loading = False
        elif method == "Page.frameStartedLoading":
            tab.loading = True

    def _send(self, method: str, params: dict | None = None, *, session: str = "", wait: bool = True,
              timeout: float = 20.0) -> dict:
        if not self.ws:
            raise BrowserError("Chromium is not running")
        self.next_id += 1
        mid = self.next_id
        msg = {"id": mid, "method": method, "params": params or {}}
        if session:
            msg["sessionId"] = session
        waiter = {"event": threading.Event()}
        if wait:
            self.pending[mid] = waiter
        self.ws.send(json.dumps(msg))
        if not wait:
            return {}
        if not waiter["event"].wait(timeout):
            self.pending.pop(mid, None)
            raise BrowserError(f"Chromium did not answer {method}")
        if waiter.get("error"):
            raise BrowserError(waiter["error"])
        reply = waiter.get("msg") or {}
        if "error" in reply:
            raise BrowserError(str((reply["error"] or {}).get("message") or "DevTools error"))
        return reply.get("result") or {}

    # -- tabs --------------------------------------------------------------------------------------------------------

    def _tab(self, sid: str) -> _Tab:
        tab = self.tabs.get(sid)
        if not tab:
            raise BrowserError("This browser tab is closed; open it again")
        tab.seen = self.last_used = time.time()
        return tab

    def open(self, sid: str, url: str, width: int = 1280, height: int = 800) -> dict:
        if not _SID.match(sid or ""):
            raise BrowserError("bad tab id")
        target_url = safe_url(url)
        with self.lock:
            self._start()
            if sid in self.tabs:
                self.resize(sid, width, height)
                if url:
                    self.navigate(sid, target_url)
                return self.state(sid)
            if len(self.tabs) >= MAX_TABS:
                oldest = min(self.tabs.values(), key=lambda t: t.seen)
                self._close_tab(oldest.sid)
            target = self._send("Target.createTarget", {"url": "about:blank"})["targetId"]
            session = self._send("Target.attachToTarget", {"targetId": target, "flatten": True})["sessionId"]
            tab = _Tab(sid, target, session)
            self.tabs[sid] = tab
            self.by_session[session] = tab
            self._send("Page.enable", session=session)
            self.resize(sid, width, height)
            if target_url != "about:blank":
                self.navigate(sid, target_url)
            return self.state(sid)

    def resize(self, sid: str, width: int, height: int) -> None:
        tab = self._tab(sid)
        w, h = max(320, min(int(width or 1280), 2560)), max(240, min(int(height or 800), 1600))
        tab.width, tab.height = w, h
        self._send("Emulation.setDeviceMetricsOverride",
                   {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": False}, session=tab.session)
        try:
            self._send("Page.stopScreencast", session=tab.session)
        except BrowserError:
            pass
        self._send("Page.startScreencast", {"format": "jpeg", "quality": 62, "maxWidth": w, "maxHeight": h,
                                            "everyNthFrame": 1}, session=tab.session)

    def navigate(self, sid: str, url: str) -> None:
        tab = self._tab(sid)
        tab.loading = True
        self._send("Page.navigate", {"url": safe_url(url)}, session=tab.session)

    def _close_tab(self, sid: str) -> None:
        tab = self.tabs.pop(sid, None)
        if not tab:
            return
        self.by_session.pop(tab.session, None)
        try:
            self._send("Target.closeTarget", {"targetId": tab.target}, timeout=5)
        except BrowserError:
            pass

    def close(self, sid: str) -> None:
        with self.lock:
            self._close_tab(sid)

    def state(self, sid: str) -> dict:
        tab = self._tab(sid)
        try:
            info = self._send("Runtime.evaluate", {"expression": "[location.href, document.title]", "returnByValue": True},
                              session=tab.session, timeout=5)
            val = (info.get("result") or {}).get("value") or []
            if len(val) == 2:
                tab.url, tab.title = str(val[0]), str(val[1])
        except BrowserError:
            pass
        return {"id": sid, "url": tab.url, "title": tab.title, "loading": tab.loading, "seq": tab.seq,
                "width": tab.width, "height": tab.height}

    def frame(self, sid: str, since: int, wait_s: float = 8.0) -> tuple[bytes, int]:
        tab = self._tab(sid)
        with tab.cond:
            if tab.seq <= since:
                tab.cond.wait_for(lambda: tab.seq > since or sid not in self.tabs, timeout=wait_s)
            return tab.frame, tab.seq

    # -- input -------------------------------------------------------------------------------------------------------

    def _mouse(self, tab: _Tab, kind: str, x: float, y: float, button: str = "left", clicks: int = 1, **extra) -> None:
        self._send("Input.dispatchMouseEvent", {"type": kind, "x": x, "y": y, "button": button, "clickCount": clicks,
                                                **extra}, session=tab.session)

    def op(self, body: dict) -> dict:
        op = str(body.get("op") or "")
        sid = str(body.get("id") or "")
        if op == "status":
            return {"chromium": bool(_chromium_executable()), "running": bool(self.ws), "tabs": len(self.tabs)}
        if op == "open":
            return self.open(sid, str(body.get("url") or ""), int(body.get("width") or 1280), int(body.get("height") or 800))
        if op == "close":
            self.close(sid)
            return {"ok": True}
        with self.lock:
            tab = self._tab(sid)
            x, y = float(body.get("x") or 0), float(body.get("y") or 0)
            if op == "navigate":
                self.navigate(sid, str(body.get("url") or ""))
            elif op in ("back", "forward"):
                hist = self._send("Page.getNavigationHistory", session=tab.session)
                i = int(hist.get("currentIndex", 0)) + (-1 if op == "back" else 1)
                entries = hist.get("entries") or []
                if 0 <= i < len(entries):
                    self._send("Page.navigateToHistoryEntry", {"entryId": entries[i]["id"]}, session=tab.session)
            elif op == "reload":
                self._send("Page.reload", session=tab.session)
            elif op == "resize":
                self.resize(sid, int(body.get("width") or tab.width), int(body.get("height") or tab.height))
            elif op == "click":
                n = 2 if body.get("double") else 1
                btn = "right" if body.get("button") == "right" else "left"
                self._mouse(tab, "mouseMoved", x, y, "none", 0)
                self._mouse(tab, "mousePressed", x, y, btn, n)
                self._mouse(tab, "mouseReleased", x, y, btn, n)
            elif op == "move":
                self._mouse(tab, "mouseMoved", x, y, "none", 0)
            elif op == "scroll":
                self._mouse(tab, "mouseWheel", x, y, "none", 0, deltaX=float(body.get("dx") or 0),
                            deltaY=float(body.get("dy") or 0))
            elif op == "type":
                text = str(body.get("text") or "")[:2000]
                if text:
                    self._send("Input.insertText", {"text": text}, session=tab.session)
            elif op == "key":
                key = str(body.get("key") or "")
                if key not in _KEYS:
                    raise BrowserError("Unsupported key")
                code, text = _KEYS[key]
                down = {"type": "keyDown", "key": key, "windowsVirtualKeyCode": code, "nativeVirtualKeyCode": code}
                if text:
                    down["text"] = text
                self._send("Input.dispatchKeyEvent", down, session=tab.session)
                self._send("Input.dispatchKeyEvent", {"type": "keyUp", "key": key, "windowsVirtualKeyCode": code,
                                                      "nativeVirtualKeyCode": code}, session=tab.session)
            elif op == "state":
                return self.state(sid)
            elif op == "read":
                r = self._send("Runtime.evaluate", {"expression": "document.body ? document.body.innerText : ''",
                                                    "returnByValue": True}, session=tab.session)
                text = str((r.get("result") or {}).get("value") or "")
                st = self.state(sid)
                return {**st, "text": text[:20000], "truncated": len(text) > 20000}
            else:
                raise BrowserError("Unknown browser op")
            return self.state(sid)


HUB = BrowserHub()


def handle(body: dict) -> tuple[dict, int]:
    try:
        return HUB.op(body if isinstance(body, dict) else {}), 200
    except BrowserError as e:
        return {"error": str(e)}, 400


def send_frame(handler, sid: str, since: int) -> bool:
    """GET: the newest JPEG of a tab after ``since`` (waits up to 8 s for a new one). 204 when nothing new."""
    try:
        data, seq = HUB.frame(sid, since)
    except BrowserError as e:
        body = json.dumps({"error": str(e)}).encode()
        handler.send_response(404)
        handler.send_header("Content-Type", "application/json")
        handler.send_header("Content-Length", str(len(body)))
        handler.end_headers()
        handler.wfile.write(body)
        return True
    if not data or seq <= since:
        handler.send_response(204)
        handler.send_header("X-Frame-Seq", str(seq))
        handler.end_headers()
        return True
    handler.send_response(200)
    handler.send_header("Content-Type", "image/jpeg")
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("X-Frame-Seq", str(seq))
    handler.end_headers()
    handler.wfile.write(data)
    return True
