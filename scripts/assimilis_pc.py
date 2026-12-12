#!/usr/bin/env python3
"""Assimilis Native PC & Real-Browser Controller (zero external deps, Chrome/Edge CDP + Win32).

Gives every Assimilis agent (Antigravity `agy`, Hermes, Codex, Claude Code, OpenCode,
OpenMausBot, Companion) instant, fast control over:
  1. Real installed Chrome/Edge browser via CDP (VISIBLE foreground desktop window by default,
     or --headless), persisting across commands on a dedicated profile + debug port (default 9229).
  2. One-shot compound commands (`browser youtube "naruto" --play 1`, `browser run '[...]'`)
     with smart DOM polling so multi-step browsing finishes in ~3-5s instead of 4 slow AI turns.
  3. Native Windows desktop actions (open apps/URLs, list/focus windows, send keys,
     real desktop screenshot).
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
import urllib.parse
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


def _win32_bring_browser_to_front(title_hint: str = "") -> bool:
    """Force the Assimilis Chrome/Edge window visibly to the foreground on Windows via user32.dll."""
    if os.name != "nt":
        return False
    try:
        import ctypes
        from ctypes import wintypes

        user32 = ctypes.windll.user32
        SW_RESTORE = 9
        SW_SHOW = 5
        HWND_TOPMOST = -1
        HWND_NOTOPMOST = -2
        SWP_NOMOVE = 0x0002
        SWP_NOSIZE = 0x0001
        SWP_SHOWWINDOW = 0x0040

        matched: list[int] = []
        hint_low = (title_hint or "").strip().lower()

        @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        def _enum_cb(hwnd, _lparam):
            if not user32.IsWindowVisible(hwnd):
                return True
            length = user32.GetWindowTextLengthW(hwnd)
            if length <= 0:
                return True
            buf = ctypes.create_unicode_buffer(length + 1)
            user32.GetWindowTextW(hwnd, buf, length + 1)
            title = buf.value
            low = title.lower()
            if hint_low and hint_low in low:
                matched.insert(0, hwnd)
            elif "google chrome" in low or "microsoft\u200b edge" in low or "microsoft edge" in low or "youtube" in low:
                if "assimilis" not in low:
                    matched.append(hwnd)
            return True

        user32.EnumWindows(_enum_cb, 0)
        if not matched:
            return False
        hwnd = matched[0]
        if user32.IsIconic(hwnd):
            user32.ShowWindow(hwnd, SW_RESTORE)
        else:
            user32.ShowWindow(hwnd, SW_SHOW)
        # Brief topmost toggle guarantees Windows brings the window above other apps
        user32.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW)
        user32.SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW)
        user32.SetForegroundWindow(hwnd)
        return True
    except Exception:
        return False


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


def _cdp_get_json(port: int, path: str, timeout: float = 2.0):
    with NO_PROXY_OPENER.open(f"http://127.0.0.1:{port}{path}", timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _close_browser(port: int) -> bool:
    try:
        ver = _cdp_get_json(port, "/json/version", timeout=1.5)
        ws_url = ver.get("webSocketDebuggerUrl")
        if ws_url:
            ws = _CDPWebSocket(ws_url, timeout=5.0)
            ws.call("Browser.close")
            ws.close()
            time.sleep(0.4)
            return True
    except Exception:
        pass
    return False


_EXPLORER_LAUNCH_PS = r'''
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class AssimilisExplorerLaunch {
    [ComImport, Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39")]
    private class ShellWindows {}

    [ComImport, Guid("85CB6900-4D95-11CF-960C-0080C7F4EE85"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface IShellWindows {
        int Count { get; }
        [return: MarshalAs(UnmanagedType.IDispatch)] object Item(object index);
        [return: MarshalAs(UnmanagedType.IUnknown)] object _NewEnum();
        void Register([MarshalAs(UnmanagedType.IDispatch)] object pid, int hwnd, int swClass, out int plCookie);
        void RegisterPending(int lThreadId, ref object pvarloc, ref object pvarlocRoot, int swClass, out int plCookie);
        void Revoke(int lCookie);
        void OnNavigate(int lCookie, ref object pvarloc);
        void OnActivated(int lCookie, bool fActive);
        [return: MarshalAs(UnmanagedType.IDispatch)]
        object FindWindowSW(ref object pvarloc, ref object pvarlocRoot, int swClass, out int pHWND, int swfwOptions);
    }

    [ComImport, Guid("6D5140C1-7436-11CE-8034-00AA006009FA"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IServiceProvider {
        void QueryService(ref Guid guidService, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object ppvObject);
    }

    [ComImport, Guid("000214E2-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellBrowser {
        void GetWindow(out IntPtr phwnd);
        void ContextSensitiveHelp(bool fEnterMode);
        void InsertMenusSB(IntPtr a, IntPtr b);
        void SetMenuSB(IntPtr a, IntPtr b, IntPtr c);
        void RemoveMenusSB(IntPtr a);
        void SetStatusTextSB([MarshalAs(UnmanagedType.LPWStr)] string s);
        void EnableModelessSB(bool f);
        void TranslateAcceleratorSB(IntPtr p, ushort w);
        void BrowseObject(IntPtr p, uint w);
        void GetViewStateStream(uint g, out IntPtr p);
        void GetControlWindow(uint i, out IntPtr p);
        void SendControlMsg(uint i, uint u, IntPtr w, IntPtr l, out IntPtr r);
        void QueryActiveShellView([MarshalAs(UnmanagedType.Interface)] out IShellView ppshv);
    }

    [ComImport, Guid("000214E3-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellView {
        void GetWindow(out IntPtr phwnd);
        void ContextSensitiveHelp(bool f);
        void TranslateAccelerator(IntPtr p);
        void EnableModeless(bool f);
        void UIActivate(uint u);
        void Refresh();
        void CreateViewWindow(IntPtr a, IntPtr b, IntPtr c, IntPtr d, out IntPtr e);
        void DestroyViewWindow();
        void GetCurrentInfo(IntPtr p);
        void AddPropertySheetPages(uint d, IntPtr p, IntPtr l);
        void SaveViewState();
        void SelectItem(IntPtr p, uint u);
        void GetItemObject(uint uItem, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object ppv);
    }

    [ComImport, Guid("E7A1AF80-4D96-11CF-960C-0080C7F4EE85"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface IShellFolderViewDual {
        object Application { [return: MarshalAs(UnmanagedType.IDispatch)] get; }
    }

    [ComImport, Guid("A4C6892C-3BA9-11D2-9DEA-00C04FB16162"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface IShellDispatch2 {
        object Application { [return: MarshalAs(UnmanagedType.IDispatch)] get; }
        object Parent { [return: MarshalAs(UnmanagedType.IDispatch)] get; }
        object NameSpace(object vDir);
        object BrowseForFolder(int h, string t, int o, object r);
        object Windows();
        void Open(object d);
        void Explore(object d);
        void MinimizeAll();
        void UndoMinimizeALL();
        void FileRun();
        void CascadeWindows();
        void TileVertically();
        void TileHorizontally();
        void ShutdownWindows();
        void Suspend();
        void EjectPC();
        void SetTime();
        void TrayProperties();
        void Help();
        void FindFiles();
        void FindComputer();
        void RefreshMenu();
        void ControlPanelItem(string s);
        int IsRestricted(string g, string r);
        void ShellExecute(string File, object vArgs, object vDir, object vOperation, object vShow);
    }

    public static void Launch(string exe, string args, string workDir, int showCmd) {
        var sw = (IShellWindows)new ShellWindows();
        object empty = Type.Missing;
        int hwnd;
        // SWC_DESKTOP = 8, SWFO_NEEDDISPATCH = 1 -> executes inside explorer.exe out-of-process!
        object disp = sw.FindWindowSW(ref empty, ref empty, 8, out hwnd, 1);
        var sp = (IServiceProvider)disp;
        Guid sidTopLevel = new Guid("4C96BE40-915C-11CF-99D3-00AA004AE837");
        Guid iidShellBrowser = new Guid("000214E2-0000-0000-C000-000000000046");
        object browserObj;
        sp.QueryService(ref sidTopLevel, ref iidShellBrowser, out browserObj);
        IShellView view;
        ((IShellBrowser)browserObj).QueryActiveShellView(out view);
        Guid iidDispatch = new Guid("00020400-0000-0000-C000-000000000046");
        object bgObj;
        view.GetItemObject(0, ref iidDispatch, out bgObj);
        ((IShellDispatch2)((IShellFolderViewDual)bgObj).Application).ShellExecute(exe, args, workDir, "open", showCmd);
    }
}
"@
[AssimilisExplorerLaunch]::Launch($env:ASSIMILIS_L_EXE, $env:ASSIMILIS_L_ARGS, $env:ASSIMILIS_L_CWD, [int]$env:ASSIMILIS_L_SHOW)
'''


def _win32_explorer_launch(exe: str, args_str: str = "", work_dir: str = "", show_cmd: int = 1) -> bool:
    """Ask Windows explorer.exe (out-of-process COM) to launch a visible GUI app.

    Because explorer.exe itself creates the process on the user's interactive desktop:
      1. The spawned app (e.g. Chrome) is completely OUTSIDE any agent CLI Job Object
         (e.g. agy.exe / Codex / Claude Code), so it NEVER closes ("x's off") when the
         agent turn exits.
      2. Zero stdio pipe handles are inherited, so the calling shell returns immediately
         instead of hanging until Chrome closes.
    """
    if os.name != "nt":
        return False
    env = dict(os.environ)
    for k in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"):
        env.pop(k, None)
    env["ASSIMILIS_L_EXE"] = str(exe)
    env["ASSIMILIS_L_ARGS"] = str(args_str or "")
    env["ASSIMILIS_L_CWD"] = str(work_dir or str(REPO_ROOT))
    env["ASSIMILIS_L_SHOW"] = str(int(show_cmd))
    try:
        r = subprocess.run(
            ["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", _EXPLORER_LAUNCH_PS],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env=env,
            timeout=12,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return r.returncode == 0
    except Exception:
        return False


def _spawn_detached_browser(argv: list[str], *, headless: bool, env: dict) -> None:
    """Spawn Chrome/Edge completely detached from caller pipes & Windows Job Objects."""
    if os.name == "nt":
        # Visible browser: prefer out-of-process explorer.exe COM launch so it survives
        # strict KILL_ON_JOB_CLOSE Job Objects used by CLI runtimes (agy, codex, claude).
        if not headless:
            args_str = subprocess.list2cmdline(argv[1:])
            if _win32_explorer_launch(argv[0], args_str, str(REPO_ROOT), show_cmd=1):
                return

        # Fallback (and primary for headless): direct Popen with DEVNULL stdio, close_fds,
        # and CREATE_BREAKAWAY_FROM_JOB so caller termination won't kill Chrome.
        si = subprocess.STARTUPINFO()
        si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        si.wShowWindow = 0 if headless else 1  # SW_HIDE vs SW_SHOWNORMAL
        CREATE_BREAKAWAY_FROM_JOB = 0x01000000
        base_kwargs: dict = {
            "stdin": subprocess.DEVNULL,
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
            "close_fds": True,
            "env": env,
            "startupinfo": si,
        }
        for flags in (
            CREATE_BREAKAWAY_FROM_JOB | subprocess.CREATE_NEW_PROCESS_GROUP,
            subprocess.CREATE_NEW_PROCESS_GROUP,
        ):
            try:
                subprocess.Popen(argv, creationflags=flags, **base_kwargs)
                return
            except PermissionError:
                continue
        raise RuntimeError("Failed to launch browser process on Windows.")

    subprocess.Popen(
        argv,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        close_fds=True,
        start_new_session=True,
        env=env,
    )


def ensure_browser(port: int = DEFAULT_PORT, *, headless: bool = False) -> dict:
    """Connect to running Assimilis Chrome/Edge on `port`, or launch it visibly on desktop."""
    try:
        ver = _cdp_get_json(port, "/json/version", timeout=1.2)
        ua = str(ver.get("User-Agent") or "")
        is_running_headless = "HeadlessChrome" in ua
        # If a previous headless instance is sitting on this port but caller wants a VISIBLE window,
        # restart Chrome visibly so the user actually sees it on their desktop!
        if not headless and is_running_headless:
            _close_browser(port)
        else:
            targets = _cdp_get_json(port, "/json/list", timeout=1.2)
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
        "--window-size=1280,820",
        "--window-position=80,40",
    ]
    if headless:
        argv.append("--headless=new")
    else:
        argv.append("--new-window")
    argv.append("about:blank")

    env = dict(os.environ)
    for k in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"):
        env.pop(k, None)

    _spawn_detached_browser(argv, headless=headless, env=env)

    deadline = time.time() + 18.0
    while time.time() < deadline:
        try:
            targets = _cdp_get_json(port, "/json/list", timeout=1.2)
            pages = [t for t in targets if t.get("type") == "page" and t.get("webSocketDebuggerUrl")]
            if pages:
                return pages[0]
        except Exception:
            time.sleep(0.2)
    raise RuntimeError(f"Browser launched ({exe}) but CDP port {port} did not become ready.")


def _eval_js(ws: _CDPWebSocket, expr: str):
    res = ws.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
    if "exceptionDetails" in res:
        raise RuntimeError(f"JS exception: {res['exceptionDetails']}")
    return (res.get("result") or {}).get("value")


def _wait_ready(ws: _CDPWebSocket, selector: str = "", timeout: float = 8.0) -> None:
    """Fast smart poll instead of blind sleep: returns as soon as page + optional selector is ready."""
    deadline = time.time() + max(0.5, timeout)
    sel_js = json.dumps(selector) if selector else "''"
    while time.time() < deadline:
        try:
            ok = _eval_js(
                ws,
                f"(() => {{ const r = document.readyState; const s = {sel_js}; "
                f"if (s) return Boolean(document.querySelector(s)); "
                f"return r === 'complete' || r === 'interactive'; }})()",
            )
            if ok:
                return
        except Exception:
            pass
        time.sleep(0.18)


def _extract_links(ws: _CDPWebSocket, flt: str = "", limit: int = 12) -> dict:
    flt_json = json.dumps((flt or "").strip().lower())
    lim = int(limit or 12)
    js = f"""
    (() => {{
      const flt = {flt_json};
      const out = [];
      const seen = new Set();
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
    return _eval_js(ws, js) or {"ok": False, "links": []}


def _navigate(ws: _CDPWebSocket, url: str, *, headless: bool, wait_selector: str = "", max_wait: float = 6.0) -> dict:
    if not url.startswith(("http://", "https://", "about:")):
        url = "https://" + url
    ws.call("Page.navigate", {"url": url})
    time.sleep(0.35)
    _wait_ready(ws, wait_selector, timeout=max_wait)
    info = _eval_js(ws, "({title: document.title, url: location.href, readyState: document.readyState})") or {}
    if not headless:
        try:
            ws.call("Page.bringToFront")
        except Exception:
            pass
        _win32_bring_browser_to_front(str(info.get("title") or ""))
    return info


def cmd_browser(args: argparse.Namespace) -> dict:
    port = args.port
    if args.action == "close":
        closed = _close_browser(port)
        return {"ok": True, "action": "close", "closed": closed}

    page = ensure_browser(port, headless=args.headless)
    ws = _CDPWebSocket(page["webSocketDebuggerUrl"], timeout=25.0)
    try:
        ws.call("Page.enable")
        ws.call("Runtime.enable")

        if args.action == "open":
            info = _navigate(ws, args.url, headless=args.headless, max_wait=args.wait)
            return {"ok": True, "action": "open", "browser": find_browser(), "port": port, "visible": not args.headless, **info}

        if args.action == "youtube":
            # One-shot fast YouTube search + optional play top/Nth video in ONE call (~4s total!)
            q = urllib.parse.quote_plus(args.query)
            sort_param = "&sp=CAI%253D" if args.recent else ""
            search_url = f"https://www.youtube.com/results?search_query={q}{sort_param}"
            _navigate(ws, search_url, headless=args.headless, wait_selector="a#video-title[href*='/watch'], a#video-title-link[href*='/watch']", max_wait=12.0)
            time.sleep(0.5)
            res = _extract_links(ws, "", limit=10)
            links = res.get("links") or []
            chosen = None
            if args.play and links:
                idx = max(0, min(len(links) - 1, int(args.play) - 1))
                chosen = links[idx]
                vinfo = _navigate(ws, chosen["href"], headless=args.headless, wait_selector="video", max_wait=8.0)
                return {
                    "ok": True,
                    "action": "youtube",
                    "visible": not args.headless,
                    "query": args.query,
                    "played": chosen,
                    "page": vinfo,
                    "top_results": links[:5],
                }
            return {
                "ok": True,
                "action": "youtube",
                "visible": not args.headless,
                "query": args.query,
                "url": res.get("url"),
                "title": res.get("title"),
                "top_results": links[:8],
            }

        if args.action == "links":
            return _extract_links(ws, args.filter, limit=args.limit)

        if args.action == "type":
            sel_json = json.dumps(args.selector)
            txt_json = json.dumps(args.text)
            submit_js = "true" if args.submit else "false"
            _wait_ready(ws, args.selector.split(",")[0].strip(), timeout=5.0)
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
            if not args.headless:
                _win32_bring_browser_to_front(str((out or {}).get("title") or ""))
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
            out = _eval_js(ws, js)
            if not args.headless:
                _win32_bring_browser_to_front("")
            return out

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
        if not _win32_explorer_launch(args.target, "", str(REPO_ROOT), show_cmd=1):
            subprocess.Popen(
                ["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", f"Start-Process -FilePath {json.dumps(args.target)}"],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                close_fds=True,
                creationflags=subprocess.CREATE_NEW_PROCESS_GROUP,
            )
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
        ok = _win32_bring_browser_to_front(args.title)
        if not ok:
            title = args.title.replace("'", "''")
            ps = f"$ws = New-Object -ComObject WScript.Shell; if ($ws.AppActivate('{title}')) {{ 'OK' }} else {{ 'NOT_FOUND' }}"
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
    pb.add_argument("--headless", action="store_true", help="Run browser headless instead of a visible desktop window")
    bsub = pb.add_subparsers(dest="action", required=True)

    p_open = bsub.add_parser("open")
    p_open.add_argument("url")
    p_open.add_argument("--wait", type=float, default=6.0)

    p_yt = bsub.add_parser("youtube", help="Fast 1-shot YouTube search + optional play video")
    p_yt.add_argument("query")
    p_yt.add_argument("--recent", action="store_true", help="Sort by upload date")
    p_yt.add_argument("--play", type=int, default=0, help="Immediately open result #N (e.g. --play 1)")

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
    p_links.add_argument("--limit", type=int, default=12)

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
