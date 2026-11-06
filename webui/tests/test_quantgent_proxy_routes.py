"""Unit tests for Assimilis Quantgent Proxy and route dispatch."""
import io
import json
import unittest
from unittest.mock import patch, MagicMock

from api import quantgent_proxy


class QuantgentProxyUnitTests(unittest.TestCase):
    @patch("api.quantgent_proxy.QuantgentUnixConnection")
    def test_get_status_success(self, mock_conn_cls):
        mock_conn = MagicMock()
        mock_resp = MagicMock()
        mock_resp.status = 200
        mock_resp.read.return_value = json.dumps({"trading": {"running": True}}).encode("utf-8")
        mock_conn.getresponse.return_value = mock_resp
        mock_conn_cls.return_value = mock_conn

        res = quantgent_proxy.get_status()
        self.assertTrue(res.get("ok"))
        self.assertTrue(res.get("available"))
        self.assertTrue(res["trading"]["running"])
        mock_conn.request.assert_called_once_with("GET", "/api/status", headers={"X-Assimilis-Owner": "1"})

    @patch("api.quantgent_proxy.QuantgentUnixConnection")
    def test_get_status_unavailable(self, mock_conn_cls):
        mock_conn = MagicMock()
        mock_conn.request.side_effect = ConnectionRefusedError("Socket offline")
        mock_conn_cls.return_value = mock_conn

        res = quantgent_proxy.get_status()
        self.assertFalse(res.get("available"))
        self.assertIn("error", res)

    @patch("api.quantgent_proxy.QuantgentUnixConnection")
    def test_post_control_allowed_actions(self, mock_conn_cls):
        mock_conn = MagicMock()
        mock_resp = MagicMock()
        mock_resp.status = 200
        mock_resp.read.return_value = json.dumps({"status": "ok"}).encode("utf-8")
        mock_conn.getresponse.return_value = mock_resp
        mock_conn_cls.return_value = mock_conn

        for action in ("start", "stop", "kill"):
            res = quantgent_proxy.post_control(action, {"symbol": "R_100"})
            self.assertTrue(res.get("ok"))
            mock_conn.request.assert_called_with(
                "POST",
                f"/api/{action}",
                body=json.dumps({"symbol": "R_100"}).encode("utf-8"),
                headers={
                    "X-Assimilis-Owner": "1",
                    "Origin": "https://elevedenbot.tech",
                    "Content-Type": "application/json",
                },
            )

    def test_post_control_unsupported_action(self):
        res = quantgent_proxy.post_control("format_c", {})
        self.assertFalse(res.get("ok"))
        self.assertIn("Invalid Quantgent action", res.get("error", ""))


if __name__ == "__main__":
    unittest.main()
