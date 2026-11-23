"""Safe image proxy for CORS-clean Bayer4 photo dithering in Assimilis Ink.

Only fetches external ``https://`` raster images verified by ``api.outbound_guard``
(refusing loopback, private, link-local, metadata IPs, and HTTP redirects), enforces
strict ``image/*`` MIME validation (no HTML/JS/SVG passthrough), and caps payload size.
"""
from __future__ import annotations

import urllib.error
import urllib.parse
import urllib.request
from typing import Callable, Optional, Tuple

from api import outbound_guard

MAX_IMAGE_BYTES = 6 * 1024 * 1024  # 6 MB
ALLOWED_IMAGE_TYPES = frozenset({
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/gif",
    "image/avif",
    "image/bmp",
    "image/x-icon",
    "image/vnd.microsoft.icon",
})


def fetch_image(
    url: str,
    *,
    opener_fn: Optional[Callable[[], urllib.request.OpenerDirector]] = None,
    resolver: Optional[Callable] = None,
    max_bytes: int = MAX_IMAGE_BYTES,
    timeout: float = 15.0,
) -> Tuple[bytes, str, int, str]:
    """Fetch a public HTTPS raster image safely.

    Returns ``(data, content_type, status, error_message)``.
    """
    raw_url = str(url or "").strip()
    if not raw_url:
        return b"", "", 400, "Missing url parameter."
    if len(raw_url) > 2048:
        return b"", "", 400, "Image URL is too long."
    try:
        parts = urllib.parse.urlsplit(raw_url)
    except ValueError:
        return b"", "", 400, "Invalid image URL."
    if parts.scheme.lower() != "https":
        return b"", "", 400, "Image proxy only supports https:// URLs."

    res_fn = resolver if resolver is not None else outbound_guard._default_resolver
    reason = outbound_guard.check_url(raw_url, resolver=res_fn)
    if reason:
        return b"", "", 403, reason

    req = urllib.request.Request(
        raw_url,
        method="GET",
        headers={
            "User-Agent": "AssimilisWorldImageProxy/1.0",
            "Accept": "image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
        },
    )
    opener = (opener_fn or outbound_guard.opener)()
    try:
        with opener.open(req, timeout=timeout) as resp:
            status = getattr(resp, "status", None) or (resp.getcode() if hasattr(resp, "getcode") else 200)
            if status and int(status) >= 300:
                return b"", "", 502, f"Upstream returned status {status}."
            raw_ct = ""
            if hasattr(resp, "headers") and resp.headers:
                raw_ct = str(resp.headers.get("Content-Type") or "")
            mime = raw_ct.split(";", 1)[0].strip().lower()
            if mime not in ALLOWED_IMAGE_TYPES:
                return b"", "", 415, f"Unsupported content type: {mime or 'unknown'}."
            cl_hdr = resp.headers.get("Content-Length") if hasattr(resp, "headers") and resp.headers else None
            if cl_hdr:
                try:
                    if int(cl_hdr) > max_bytes:
                        return b"", "", 413, "Image exceeds maximum allowed size."
                except ValueError:
                    pass
            chunks = []
            total = 0
            while True:
                chunk = resp.read(65536)
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    return b"", "", 413, "Image exceeds maximum allowed size."
                chunks.append(chunk)
            return b"".join(chunks), mime, 200, ""
    except urllib.error.HTTPError as exc:
        if 300 <= exc.code < 400:
            return b"", "", 403, "Redirects are not permitted by the image proxy."
        return b"", "", 502, f"Upstream returned HTTP {exc.code}."
    except Exception as exc:
        return b"", "", 502, f"Image fetch failed: {exc}"
