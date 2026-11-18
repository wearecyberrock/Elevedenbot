"""Unit tests for the SSRF-guarded Assimilis Ink image proxy."""
import io
import os
import sys
import unittest
from pathlib import Path
from unittest import mock

WEBUI = Path(__file__).resolve().parent.parent
if str(WEBUI) not in sys.path:
    sys.path.insert(0, str(WEBUI))

from api import world_image_proxy


class _FakeResp:
    def __init__(self, body: bytes, content_type: str = "image/png", status: int = 200, content_length: str | None = None):
        self._stream = io.BytesIO(body)
        self.status = status
        hdrs = {"Content-Type": content_type}
        if content_length is not None:
            hdrs["Content-Length"] = content_length
        self.headers = hdrs

    def read(self, n: int = -1):
        return self._stream.read(n)

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class _FakeOpener:
    def __init__(self, resp):
        self._resp = resp

    def open(self, req, timeout=15.0):
        return self._resp


class TestWorldImageProxy(unittest.TestCase):
    def setUp(self):
        self._orig_allow = os.environ.get("ASSIMILIS_HTTP_PROXY_ALLOW_PRIVATE")
        os.environ.pop("ASSIMILIS_HTTP_PROXY_ALLOW_PRIVATE", None)

    def tearDown(self):
        if self._orig_allow is None:
            os.environ.pop("ASSIMILIS_HTTP_PROXY_ALLOW_PRIVATE", None)
        else:
            os.environ["ASSIMILIS_HTTP_PROXY_ALLOW_PRIVATE"] = self._orig_allow

    def test_rejects_non_https_and_private_ips(self):
        _, _, status, _ = world_image_proxy.fetch_image("")
        self.assertEqual(status, 400)

        _, _, status, err = world_image_proxy.fetch_image("http://example.com/a.png")
        self.assertEqual(status, 400)
        self.assertIn("https://", err)

        _, _, status, _ = world_image_proxy.fetch_image(
            "https://127.0.0.1/secret.png",
            resolver=lambda host, port: ["127.0.0.1"],
        )
        self.assertEqual(status, 403)

        _, _, status, _ = world_image_proxy.fetch_image(
            "https://metadata.internal/latest",
            resolver=lambda host, port: ["169.254.169.254"],
        )
        self.assertEqual(status, 403)

    def test_rejects_non_image_or_svg_and_oversized(self):
        data, _, status, _ = world_image_proxy.fetch_image(
            "https://example.com/page.html",
            resolver=lambda host, port: ["93.184.216.34"],
            opener_fn=lambda: _FakeOpener(_FakeResp(b"<html></html>", content_type="text/html; charset=utf-8")),
        )
        self.assertEqual(status, 415)
        self.assertEqual(data, b"")

        _, _, status, _ = world_image_proxy.fetch_image(
            "https://example.com/vec.svg",
            resolver=lambda host, port: ["93.184.216.34"],
            opener_fn=lambda: _FakeOpener(_FakeResp(b"<svg/>", content_type="image/svg+xml")),
        )
        self.assertEqual(status, 415)

        _, _, status, _ = world_image_proxy.fetch_image(
            "https://example.com/huge.png",
            resolver=lambda host, port: ["93.184.216.34"],
            opener_fn=lambda: _FakeOpener(_FakeResp(b"x" * 200, content_type="image/png")),
            max_bytes=64,
        )
        self.assertEqual(status, 413)

    def test_fetches_valid_public_raster_image(self):
        payload = b"\x89PNG\r\n\x1a\nfake"
        data, ct, status, err = world_image_proxy.fetch_image(
            "https://upload.wikimedia.org/test.png",
            resolver=lambda host, port: ["93.184.216.34"],
            opener_fn=lambda: _FakeOpener(_FakeResp(payload, content_type="image/png; charset=binary")),
        )
        self.assertEqual(status, 200)
        self.assertEqual(err, "")
        self.assertEqual(ct, "image/png")
        self.assertEqual(data, payload)

    def test_route_wired_in_routes_py(self):
        routes_py = (WEBUI / "api" / "routes.py").read_text(encoding="utf-8")
        self.assertIn('"/api/world/image-proxy"', routes_py)


if __name__ == "__main__":
    unittest.main()
