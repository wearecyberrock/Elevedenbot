#!/usr/bin/env python3
"""Assimilis Native PC & Real-Browser Controller (zero external deps, Chrome/Edge CDP + Win32).

Gives every Assimilis agent (Antigravity `agy`, Hermes, Codex, Claude Code, OpenCode,
Companion) instant control over:
  1. Real installed Chrome/Edge browser via CDP (visible headed window or headless),
     persisting across commands on a dedicated profile + debug port (default 9229).
  2. Native Windows desktop actions (open apps/URLs, list/focus windows, send keys,
     take screenshots) without requiring Playwright's bundled Chromium download.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

REPO_ROOT = Path(__file__).resolve().parent.parent
STATE_DIR = REPO_ROOT / "data" / "pc-control"
PROFILE_DIR = STATE_DIR / "chrome-profile"
DEFAULT_PORT = int(os.environ.get("ASSIMILIS_CDP_PORT", "9229"))
NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def find_browser() -> str | None:
    env_bin = os.environ.get("ASSIMILIS_CHROMIUM", "").strip()
    if env_bin and os.path.isfile(env_bin):
        return env_bin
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
            os.path.join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
        ]
        for c in cands:
            if c and os.path.isfile(c):
                return c
    else:
        for c in (
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/usr/bin/google-chrome",
            "/usr/bin/chromium",
            "/usr/bin/chromium-browser",
        ):
            if os.path.isfile(c):
                return c
    for name in ("chrome", "google-chrome", "msedge", "chromium", "chromium-browser"):
        found = shutil.which(name)
        if found:
            return found
    return None


class _CDPWebSocket:
    """Minimal RFC 6455 WebSocket client for Chrome DevTools Protocol (stdlib only)."""

    def __init__(self, ws_url: str, timeout: float = 15.0):
        u = urlparse(ws_url)
        self.sock = socket.create_connection((u.hostname or "127.0.0.1", u.port or 80), timeout=timeout)
        key = base64.b64encode(os.urandom(16)).decode()
        path = (u.path or "/") + (("?" + u.query) if u.query else "")
        req = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {u.hostname}:{u.port}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode("utf-8"))
        head = b""
        while b"\r\n\r\n" not in head:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise RuntimeError("CDP WebSocket closed during handshake")
            head += chunk
        if b" 101 " not in head.split(b"\r\n", 1)[0]:
            raise RuntimeError(f"CDP WebSocket refused: {head[:200]!r}")
        self.buf = head.split(b"\r\n\r\n", 1)[1]
        self._seq = 0

    def _send(self, text: str) -> None:
        data = text.encode("utf-8")
        n = len(data)
        frame = bytearray([0x81])
        if n < 126:
            frame.append(0x80 | n)
        elif n < 65536:
            frame.append(0x80 | 126)
            frame.extend(struct.pack(">H", n))
        else:
            frame.append(0x80 | 127)
            frame.extend(struct.pack(">Q", n))
        mask = os.urandom(4)
        frame.extend(mask)
        frame.extend(bytes(b ^ mask[i & 3] for i, b in enumerate(data)))
        self.sock.sendall(bytes(frame))

    def _read_exact(self, n: int) -> bytes:
        while len(self.buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise RuntimeError("CDP WebSocket closed unexpectedly")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def _recv_text(self) -> str:
        parts: list[bytes] = []
        while True:
            b1, b2 = self._read_exact(2)
            op = b1 & 0x0F
            length = b2 & 0x7F
            if length == 126:
                length = struct.unpack(">H", self._read_exact(2))[0]
            elif length == 127:
                length = struct.unpack(">Q", self._read_exact(8))[0]
            if b2 & 0x80:
                mask = self._read_exact(4)
                payload = bytes(b ^ mask[i & 3] for i, b in enumerate(self._read_exact(length)))
            else:
                payload = self._read_exact(length)
            if op == 0x8:
                raise RuntimeError("CDP WebSocket closed by browser")
            if op == 0x9:
                # Pong
                continue
            if op in (0x0, 0x1, 0x2):
                parts.append(payload)
                if b1 & 0x80:
                    return b"".join(parts).decode("utf-8", errors="replace")

    def call(self, method: str, params: dict | None = None) -> dict:
        self._seq += 1
        cid = self._seq
        self._send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self._recv_text())
            if msg.get("id") == cid:
                if "error" in msg:
                    raise RuntimeError(f"CDP {method} error: {msg['error']}")
                return msg.get("result") or {}

    def close(self) -> None:
        try:
            self.sock.close()
        except OSError:
            pass


def _cdp_get_json(port: int, path: str, timeout: float = 3.0):
    with NO_PROXY_OPENER.open(f"http://127.0.0.1:{port}{path}", timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def ensure_browser(port: int = DEFAULT_PORT, *, headless: bool = False) -> dict:
    """Connect to running Assimilis Chrome/Edge on `port`, or launch it."""
    try:
        targets = _cdp_get_json(port, "/json/list", timeout=1.5)
        pages = [t for t in targets if t.get("type") == "page" and t.get("webSocketDebuggerUrl")]
        if pages:
            return pages[0]
    except Exception:
        pass

    exe = find_browser()
    if not exe:
        raise RuntimeError("No Chrome/Edge/Chromium executable found on this machine.")

    PROFILE_DIR.mkdir(parents=True, exist_ok=True)
    argv = [
        exe,
        f"--remote-debugging-port={port}",
        f"--user-data-dir={PROFILE_DIR}",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-networking",
        "--disable-features=Translate",
        "--window-size=1366,860",
    ]
    if headless:
        argv.append("--headless=new")
    argv.append("about:blank")

    env = dict(os.environ)
    for k in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"):
        env.pop(k, None)

    creationflags = 0
    if os.name == "nt":
        creationflags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
    subprocess.Popen(
        argv,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        env=env,
        creationflags=creationflags,
        start_new_session=(os.name != "nt"),
    )

    deadline = time.time() + 20.0
    while time.time() < deadline:
        try:
            targets = _cdp_get_json(port, "/json/list", timeout=1.5)
            pages = [t for t in targets if t.get("type") == "page" and t.get("webSocketDebuggerUrl")]
            if pages:
                return pages[0]
        except Exception:
            time.sleep(0.25)
    raise RuntimeError(f"Browser launched ({exe}) but CDP port {port} did not become ready.")


def _eval_js(ws: _CDPWebSocket, expr: str):
    res = ws.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
    if "exceptionDetails" in res:
        raise RuntimeError(f"JS exception: {res['exceptionDetails']}")
    return (res.get("result") or {}).get("value")


def cmd_browser(args: argparse.Namespace) -> dict:
    port = args.port
    if args.action == "close":
        try:
            ver = _cdp_get_json(port, "/json/version", timeout=2.0)
            ws_url = ver.get("webSocketDebuggerUrl")
            if ws_url:
                ws = _CDPWebSocket(ws_url)
                ws.call("Browser.close")
                ws.close()
                return {"ok": True, "action": "close"}
        except Exception:
            pass
        return {"ok": True, "action": "close", "note": "not running"}

    page = ensure_browser(port, headless=args.headless)
    ws = _CDPWebSocket(page["webSocketDebuggerUrl"], timeout=25.0)
    try:
        ws.call("Page.enable")
        ws.call("Runtime.enable")

        if args.action == "open":
            url = args.url
            if not url.startswith(("http://", "https://", "about:")):
                url = "https://" + url
            ws.call("Page.navigate", {"url": url})
            time.sleep(args.wait)
            if not args.headless and os.name == "nt":
                try:
                    ws.call("Page.bringToFront")
                    subprocess.run(
                        ["powershell", "-NoProfile", "-Command",
                         "$ws = New-Object -ComObject WScript.Shell; $null = $ws.AppActivate('Chrome'); $null = $ws.AppActivate('Edge')"],
                        capture_output=True, timeout=4, check=False,
                    )
                except Exception:
                    pass
            info = _eval_js(ws, "({title: document.title, url: location.href, readyState: document.readyState})")
            return {"ok": True, "action": "open", "browser": find_browser(), "port": port, "visible": not args.headless, **(info or {})}

        if args.action == "links":
            flt = json.dumps((args.filter or "").strip().lower())
            lim = int(args.limit or 15)
            js = f"""
            (() => {{
              const flt = {flt};
              const out = [];
              const seen = new Set();
              // Prefer YouTube video title links when on YouTube
              const yt = [...document.querySelectorAll('a#video-title, a#video-title-link, ytd-video-renderer a#video-title')];
              const nodes = yt.length ? yt : [...document.querySelectorAll('a[href]')];
              for (const a of nodes) {{
                const text = (a.getAttribute('title') || a.innerText || a.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim();
                const href = a.href || '';
                if (!text || !href || href.startsWith('javascript:') || seen.has(href)) continue;
                if (flt && !text.toLowerCase().includes(flt) && !href.toLowerCase().includes(flt)) continue;
                seen.add(href);
                const card = a.closest('ytd-video-renderer, ytd-rich-item-renderer, article, li');
                const meta = card ? (card.querySelector('#metadata-line, .inline-metadata-item')?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 80) : '';
                out.push({{index: out.length + 1, title: text.slice(0, 120), meta, href}});
                if (out.length >= {lim}) break;
              }}
              return {{ok: true, title: document.title, url: location.href, count: out.length, links: out}};
            }})()
            """
            return _eval_js(ws, js)

        if args.action == "type":
            sel_json = json.dumps(args.selector)
            txt_json = json.dumps(args.text)
            submit_js = "true" if args.submit else "false"
            js = f"""
            (() => {{
              const sels = {sel_json}.split(',').map(s => s.trim()).filter(Boolean);
              let el = null;
              for (const s of sels) {{
                const cands = [...document.querySelectorAll(s)];
                el = cands.find(e => e.offsetParent !== null) || cands[0];
                if (el) break;
              }}
              if (!el) return {{ok: false, error: 'Element not found for selector: ' + {sel_json}}};
              el.scrollIntoView({{block: 'center'}});
              el.focus();
              const proto = Object.getPrototypeOf(el);
              const desc = Object.getOwnPropertyDescriptor(proto, 'value') || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
              if (desc && desc.set) desc.set.call(el, {txt_json});
              else el.value = {txt_json};
              el.dispatchEvent(new Event('input', {{bubbles: true}}));
              el.dispatchEvent(new Event('change', {{bubbles: true}}));
              if ({submit_js}) {{
                el.dispatchEvent(new KeyboardEvent('keydown', {{key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true}}));
                if (el.form) el.form.submit();
              }}
              return {{ok: true, title: document.title, url: location.href, tag: el.tagName, value: el.value}};
            }})()
            """
            out = _eval_js(ws, js)
            return out if isinstance(out, dict) else {"ok": False, "raw": out}

        if args.action == "click":
            target_json = json.dumps(args.target)
            js = f"""
            (() => {{
              let el = null;
              try {{ el = document.querySelector({target_json}); }} catch (e) {{}}
              if (!el) {{
                const want = {target_json}.toLowerCase();
                el = [...document.querySelectorAll('a,button,[role="button"],input[type="submit"]')].find(e =>
                  (e.innerText || e.getAttribute('aria-label') || e.value || '').trim().toLowerCase().includes(want)
                );
              }}
              if (!el) return {{ok: false, error: 'Not found: ' + {target_json}}};
              el.scrollIntoView({{block: 'center'}});
              el.click();
              return {{ok: true, clicked: (el.innerText || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 80), url: location.href}};
            }})()
            """
            return _eval_js(ws, js)

        if args.action == "read":
            sel_json = json.dumps(args.selector or "body")
            js = f"""
            (() => {{
              const el = document.querySelector({sel_json}) || document.body;
              const inputs = [...document.querySelectorAll('input,textarea')].slice(0, 12).map(i => ({{
                name: i.name || i.id || i.getAttribute('aria-label') || '',
                type: i.type || i.tagName,
                value: i.value || ''
              }}));
              return {{
                ok: true,
                title: document.title,
                url: location.href,
                text: (el ? el.innerText : '').trim().slice(0, 3000),
                inputs
              }};
            }})()
            """
            return _eval_js(ws, js)

        if args.action == "eval":
            return {"ok": True, "value": _eval_js(ws, args.expr)}

        if args.action == "screenshot":
            res = ws.call("Page.captureScreenshot", {"format": "png"})
            out_path = Path(args.out)
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(base64.b64decode(res["data"]))
            return {"ok": True, "path": str(out_path.resolve()), "bytes": out_path.stat().st_size}

        raise RuntimeError(f"Unknown browser action: {args.action}")
    finally:
        ws.close()


def cmd_desktop(args: argparse.Namespace) -> dict:
    if os.name != "nt":
        return {"ok": False, "error": "Desktop Win32 helper currently supports Windows."}

    if args.action == "open":
        subprocess.Popen(["powershell", "-NoProfile", "-Command", f"Start-Process -FilePath {json.dumps(args.target)}"])
        return {"ok": True, "opened": args.target}

    if args.action == "windows":
        ps = "Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object ProcessName, Id, MainWindowTitle | ConvertTo-Json -Compress"
        proc = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=15)
        raw = (proc.stdout or "").strip()
        items = json.loads(raw) if raw else []
        if isinstance(items, dict):
            items = [items]
        return {"ok": True, "windows": items}

    if args.action == "focus":
        title = args.title.replace("'", "''")
        ps = (
            "$ws = New-Object -ComObject WScript.Shell; "
            f"$ok = $ws.AppActivate('{title}'); "
            "if ($ok) { 'OK' } else { 'NOT_FOUND' }"
        )
        proc = subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=10)
        ok = "OK" in (proc.stdout or "")
        return {"ok": ok, "focused": args.title}

    if args.action == "keys":
        keys = args.keys.replace("'", "''")
        ps = f"Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('{keys}')"
        subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=10, check=False)
        return {"ok": True, "sent": args.keys}

    if args.action == "screenshot":
        out_path = str(Path(args.out).resolve()).replace("'", "''")
        ps = (
            "Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; "
            "$b = [System.Windows.Forms.SystemInformation]::VirtualScreen; "
            "$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height; "
            "$g = [System.Drawing.Graphics]::FromImage($bmp); "
            "$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); "
            f"$bmp.Save('{out_path}', [System.Drawing.Imaging.ImageFormat]::Png); "
            "$g.Dispose(); $bmp.Dispose()"
        )
        subprocess.run(["powershell", "-NoProfile", "-Command", ps], capture_output=True, text=True, timeout=15, check=True)
        return {"ok": True, "path": str(Path(args.out).resolve())}

    return {"ok": False, "error": f"Unknown desktop action: {args.action}"}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Assimilis Native Browser (Chrome/Edge CDP) & Desktop Controller")
    sub = parser.add_subparsers(dest="domain", required=True)

    pb = sub.add_parser("browser", help="Control real installed Chrome/Edge via CDP")
    pb.add_argument("--port", type=int, default=DEFAULT_PORT)
    pb.add_argument("--headless", action="store_true", help="Run browser headless instead of a visible window")
    bsub = pb.add_subparsers(dest="action", required=True)

    p_open = bsub.add_parser("open")
    p_open.add_argument("url")
    p_open.add_argument("--wait", type=float, default=2.5)

    p_type = bsub.add_parser("type")
    p_type.add_argument("selector")
    p_type.add_argument("text")
    p_type.add_argument("--submit", action="store_true")

    p_click = bsub.add_parser("click")
    p_click.add_argument("target")

    p_read = bsub.add_parser("read")
    p_read.add_argument("--selector", default="body")

    p_links = bsub.add_parser("links")
    p_links.add_argument("filter", nargs="?", default="")
    p_links.add_argument("--limit", type=int, default=15)

    p_eval = bsub.add_parser("eval")
    p_eval.add_argument("expr")

    p_shot = bsub.add_parser("screenshot")
    p_shot.add_argument("out")

    bsub.add_parser("close")

    pd = sub.add_parser("desktop", help="Control Windows apps, windows, keys, and screenshots")
    dsub = pd.add_subparsers(dest="action", required=True)
    dsub.add_parser("open").add_argument("target")
    dsub.add_parser("windows")
    dsub.add_parser("focus").add_argument("title")
    dsub.add_parser("keys").add_argument("keys")
    dsub.add_parser("screenshot").add_argument("out")

    args = parser.parse_args(argv)
    try:
        res = cmd_browser(args) if args.domain == "browser" else cmd_desktop(args)
        print(json.dumps(res, ensure_ascii=False))
        return 0 if res.get("ok", True) else 1
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
