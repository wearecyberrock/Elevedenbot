"""A minimal, read-only Deriv public WebSocket client (standard library only).

This is the network side of the Gold history store. It is kept apart from the
maths on purpose: history_store.py and everything after it only ever see plain
candle dicts, so research can run offline from recorded fixture files.

* Public endpoint only. It never sends a token, never logs in and has no buy or
  sell call. The one request it makes is ticks_history.
* Goes through the HTTPS proxy in HTTPS_PROXY / https_proxy when one is set (a
  CONNECT tunnel), and verifies TLS with the system trust store (or
  SSL_CERT_FILE / REQUESTS_CA_BUNDLE when set).
* RFC 6455 client framing: masked text frames out; text, continuation, ping and
  close frames in.
"""
from __future__ import annotations

import base64
import json
import os
import socket
import ssl
import struct
import time
from urllib.parse import urlsplit

PUBLIC_URL = "wss://api.derivws.com/trading/v1/options/ws/public"
GRANULARITIES = (60, 120, 180, 300, 600, 900, 1800, 3600, 7200, 14400, 28800, 86400)


class DerivError(RuntimeError):
    pass


class PublicSocket:
    def __init__(self, url: str = PUBLIC_URL, timeout: float = 30.0):
        parts = urlsplit(url)
        if parts.scheme != "wss" or parts.hostname != "api.derivws.com" or not parts.path.endswith("/public"):
            raise ValueError("only Deriv's public wss endpoint is allowed")
        self.host, self.port, self.path = parts.hostname, parts.port or 443, parts.path
        self.timeout = timeout
        self.sock: ssl.SSLSocket | None = None
        self._req = 0

    # -- connection ---------------------------------------------------------
    def _raw(self) -> socket.socket:
        proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
        if not proxy:
            return socket.create_connection((self.host, self.port), self.timeout)
        p = urlsplit(proxy if "://" in proxy else "http://" + proxy)
        s = socket.create_connection((p.hostname, p.port or 80), self.timeout)
        hdr = f"CONNECT {self.host}:{self.port} HTTP/1.1\r\nHost: {self.host}:{self.port}\r\n"
        if p.username:
            cred = base64.b64encode(f"{p.username}:{p.password or ''}".encode()).decode()
            hdr += f"Proxy-Authorization: Basic {cred}\r\n"
        s.sendall((hdr + "\r\n").encode())
        resp = self._read_headers(s)
        if not resp.split(b"\r\n", 1)[0].split()[1:2] == [b"200"]:
            s.close()
            raise DerivError("proxy refused the tunnel: " + resp.split(b"\r\n", 1)[0].decode(errors="replace"))
        return s

    @staticmethod
    def _read_headers(s) -> bytes:
        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = s.recv(1)
            if not chunk:
                raise DerivError("connection closed during handshake")
            buf += chunk
            if len(buf) > 65536:
                raise DerivError("handshake headers too large")
        return buf

    def connect(self) -> "PublicSocket":
        ctx = ssl.create_default_context(cafile=os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE") or None)
        self.sock = ctx.wrap_socket(self._raw(), server_hostname=self.host)
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall((f"GET {self.path} HTTP/1.1\r\nHost: {self.host}\r\nUpgrade: websocket\r\n"
                           f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n"
                           "Origin: https://api.derivws.com\r\n\r\n").encode())
        head = self._read_headers(self.sock)
        if b" 101 " not in head.split(b"\r\n", 1)[0] + b" ":
            raise DerivError("websocket upgrade refused: " + head.split(b"\r\n", 1)[0].decode(errors="replace"))
        return self

    def close(self) -> None:
        if self.sock:
            try:
                self._send_frame(0x8, b"")
            except OSError:
                pass
            self.sock.close()
            self.sock = None

    def __enter__(self):
        return self.connect()

    def __exit__(self, *exc):
        self.close()

    # -- framing ------------------------------------------------------------
    def _send_frame(self, opcode: int, payload: bytes) -> None:
        mask = os.urandom(4)
        n = len(payload)
        head = bytes([0x80 | opcode])
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            head += bytes([0x80 | 127]) + struct.pack(">Q", n)
        self.sock.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload)))

    def _recv_exact(self, n: int) -> bytes:
        buf = b""
        while len(buf) < n:
            chunk = self.sock.recv(n - len(buf))
            if not chunk:
                raise DerivError("connection closed")
            buf += chunk
        return buf

    def _recv_message(self) -> str:
        parts: list[bytes] = []
        while True:
            b1, b2 = self._recv_exact(2)
            fin, opcode, n = b1 & 0x80, b1 & 0x0F, b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._recv_exact(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._recv_exact(8))[0]
            mask = self._recv_exact(4) if b2 & 0x80 else None
            data = self._recv_exact(n)
            if mask:
                data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
            if opcode == 0x9:
                self._send_frame(0xA, data)
                continue
            if opcode == 0xA:
                continue
            if opcode == 0x8:
                raise DerivError("server closed the connection")
            parts.append(data)
            if fin:
                return b"".join(parts).decode()

    # -- requests -----------------------------------------------------------
    def request(self, payload: dict) -> dict:
        self._req += 1
        payload = dict(payload, req_id=self._req)
        self._send_frame(0x1, json.dumps(payload).encode())
        while True:
            msg = json.loads(self._recv_message())
            if msg.get("req_id") != self._req:
                continue
            if msg.get("error"):
                err = msg["error"]
                raise DerivError(f"{err.get('code')}: {err.get('message')}")
            return msg

    def candles(self, symbol: str, granularity: int, *, start: int | None = None, end: int | str = "latest",
                count: int = 5000, retries: int = 4, backoff: float = 15.0) -> list[dict]:
        """One ticks_history page of candles as dicts with t, o, h, l, c (oldest first)."""
        if granularity not in GRANULARITIES:
            raise ValueError("unsupported granularity")
        if not 1 <= count <= 5000:
            raise ValueError("count must be 1..5000")
        payload = {"ticks_history": symbol, "style": "candles", "granularity": granularity, "end": end,
                   "count": count, "adjust_start_time": 1}
        if start is not None:
            payload["start"] = int(start)
        msg = self._polite(payload, retries, backoff)
        return [dict(t=int(c["epoch"]), o=float(c["open"]), h=float(c["high"]), l=float(c["low"]), c=float(c["close"]))
                for c in msg.get("candles") or []]

    def ticks(self, symbol: str, *, start: int | None = None, end: int | str = "latest", count: int = 5000,
              retries: int = 4, backoff: float = 15.0) -> tuple[list[tuple[int, float]], int | None]:
        """One ticks_history page of ticks: ([(epoch, price)...] oldest first, pip_size)."""
        if not 1 <= count <= 5000:
            raise ValueError("count must be 1..5000")
        payload = {"ticks_history": symbol, "style": "ticks", "end": end, "count": count}
        if start is not None:
            payload["start"] = int(start)
        msg = self._polite(payload, retries, backoff)
        h = msg.get("history") or {}
        pairs = [(int(t), float(p)) for t, p in zip(h.get("times") or [], h.get("prices") or [])]
        return pairs, msg.get("pip_size")

    def _polite(self, payload: dict, retries: int, backoff: float) -> dict:
        for attempt in range(retries + 1):
            try:
                return self.request(payload)
            except DerivError as e:                      # be polite: back off on the rate limit
                if not str(e).startswith("RateLimit") or attempt == retries:
                    raise
                time.sleep(backoff * 2 ** attempt)
        raise DerivError("unreachable")
