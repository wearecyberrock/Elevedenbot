"""Outbound address checks for the Object World HTTP proxy node.

The proxy fetches URLs on the server's behalf. Without a check, a canvas node
(or an AI edit of one) could reach services that listen only on this machine or
the private network: the account API, the gateway, cloud metadata endpoints.

``check_url`` refuses any URL whose host is, or resolves to, a loopback,
private, link-local, multicast, reserved or unspecified address. Operators who
really need a private host can set ``ASSIMILIS_HTTP_PROXY_ALLOW_PRIVATE=1``.

Residual risk: a host can resolve to a public address here and a private one at
connect time (DNS rebinding). Redirects are not followed, which closes the
common bypass; rebinding needs a pinned connection to close fully.
"""
from __future__ import annotations

import ipaddress
import os
import socket
import urllib.parse
import urllib.request
from typing import Callable, Iterable

ALLOW_PRIVATE_FLAG = "ASSIMILIS_HTTP_PROXY_ALLOW_PRIVATE"


def _allow_private() -> bool:
    return os.environ.get(ALLOW_PRIVATE_FLAG, "").strip().lower() in {"1", "true", "yes", "on"}


def _blocked(ip: ipaddress._BaseAddress) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return (
        ip.is_loopback or ip.is_private or ip.is_link_local or ip.is_multicast
        or ip.is_reserved or ip.is_unspecified
    )


def _default_resolver(host: str, port: int) -> Iterable[str]:
    infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return [info[4][0] for info in infos]


def check_url(url: str, resolver: Callable[[str, int], Iterable[str]] = _default_resolver) -> str:
    """Return "" when the URL may be fetched, else the reason it is refused."""
    try:
        parts = urllib.parse.urlsplit(url)
    except ValueError:
        return "The URL could not be read."
    if parts.scheme not in {"http", "https"}:
        return "URL must start with http:// or https://"
    host = parts.hostname
    if not host:
        return "The URL has no host."
    if parts.username or parts.password:
        return "URLs with a user name or password in them are not allowed."
    if _allow_private():
        return ""
    try:
        port = parts.port or (443 if parts.scheme == "https" else 80)
    except ValueError:
        return "The URL has an invalid port."
    try:
        addresses = list(resolver(host, port))
    except (OSError, UnicodeError):
        return f"The host {host!r} could not be resolved."
    if not addresses:
        return f"The host {host!r} could not be resolved."
    for addr in addresses:
        try:
            ip = ipaddress.ip_address(addr.split("%", 1)[0])
        except ValueError:
            return f"The host {host!r} resolved to an address that could not be checked."
        if _blocked(ip):
            return (
                f"The host {host!r} points to a private or local address ({ip}). The proxy only "
                f"reaches public addresses; an operator can allow private ones with {ALLOW_PRIVATE_FLAG}=1."
            )
    return ""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401
        return None  # surface the 3xx to the caller instead of following it


def opener() -> urllib.request.OpenerDirector:
    """An opener that never follows redirects (a redirect could point inward)."""
    return urllib.request.build_opener(_NoRedirect)
