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


class QuantgentAiReviewTests(unittest.TestCase):
    packet = {"ok": True, "session": {"symbol": "frxXAUUSD"}, "performance": {"trades": 3}, "risk": {}, "verdict": ["3 trades"],
              "research": {"gold": {"summary": "No gold setup has passed."}, "synthetic": {"summary": "no edge"}}}

    @patch("api.quantgent_proxy.get_review")
    def test_ai_review_explains_the_packet_with_a_teaching_only_prompt(self, mock_review):
        mock_review.return_value = dict(self.packet)
        seen = {}

        def llm(system, user):
            seen["system"], seen["user"] = system, user
            return "Explanation"
        res = quantgent_proxy.ai_review(llm)
        self.assertTrue(res["ok"])
        self.assertEqual(res["text"], "Explanation")
        self.assertIn("never decide trades", seen["system"])
        self.assertIn("frxXAUUSD", seen["user"])
        self.assertIn("No gold setup has passed.", seen["user"])

    @patch("api.quantgent_proxy.get_review")
    def test_ai_review_survives_model_failure_and_service_down(self, mock_review):
        mock_review.return_value = dict(self.packet)

        def broken(system, user):
            raise RuntimeError("provider down")
        res = quantgent_proxy.ai_review(broken)
        self.assertFalse(res["ok"])
        self.assertIn("review", res)
        mock_review.return_value = {"ok": False, "error": "offline"}
        self.assertFalse(quantgent_proxy.ai_review(lambda s, u: "x")["ok"])


class QuantgentAiHistoryTests(unittest.TestCase):
    @patch("api.quantgent_proxy.QuantgentUnixConnection")
    def test_get_quant_json_success(self, mock_conn_cls):
        mock_conn = MagicMock()
        mock_resp = MagicMock()
        mock_resp.status = 200
        mock_resp.read.return_value = json.dumps({"entries": [{"snapshotId": "s1"}]}).encode("utf-8")
        mock_conn.getresponse.return_value = mock_resp
        mock_conn_cls.return_value = mock_conn

        res = quantgent_proxy.get_quant_json("/api/quant/plot-history?limit=5")
        self.assertTrue(res.get("ok"))
        self.assertEqual(res["entries"][0]["snapshotId"], "s1")
        mock_conn.request.assert_called_once_with(
            "GET",
            "/api/quant/plot-history?limit=5",
            headers={"X-Assimilis-Owner": "1"},
        )

    @patch("api.quantgent_proxy.get_quant_json")
    def test_ai_analyze_history_includes_pine_plot_and_history(self, mock_get_json):
        mock_get_json.side_effect = [
            {"ok": True, "confluence": {"verdict": "BUY", "netScore": 4.2}, "pineScript": "//@version=5\nplot(close)"},
            {"ok": True, "entries": [{"snapshotId": "plot-1", "outcome": {"win": True, "pnl": 2.5}}]},
            {"ok": True, "totalTrackedPatterns": 3, "patterns": []},
        ]
        seen = {}

        def llm(system, user):
            seen["system"], seen["user"] = system, user
            return "Historical plot analysis complete."

        res = quantgent_proxy.ai_analyze_history(llm, {"symbol": "frxXAUUSD", "granularity": 900})
        self.assertTrue(res["ok"])
        self.assertEqual(res["text"], "Historical plot analysis complete.")
        self.assertIn("NEVER place trades", seen["system"])
        self.assertIn("//@version=5", seen["user"])
        self.assertIn("plot-1", seen["user"])

    @patch("api.quantgent_proxy.get_quant_json")
    def test_ai_analyze_history_offline(self, mock_get_json):
        mock_get_json.return_value = {"ok": False, "error": "offline"}
        res = quantgent_proxy.ai_analyze_history(lambda s, u: "x", {})
        self.assertFalse(res["ok"])


class QuantgentCsrfGateTests(unittest.TestCase):
    """Same-origin trusted-owner POSTs to /api/assimilis/quantgent/* pass without a WebUI CSRF token."""

    def _handler(self, headers: dict[str, str], client_ip: str = "127.0.0.1"):
        from types import SimpleNamespace

        return SimpleNamespace(headers=headers, client_address=(client_ip, 51234))

    def test_trusted_owner_same_origin_quantgent_post_allowed(self):
        from api import routes

        handler = self._handler({
            "Host": "elevedenbot.tech",
            "Origin": "https://elevedenbot.tech",
            "Sec-Fetch-Site": "same-origin",
            "X-Assimilis-Owner": "SHAKIRCREATOR",
        })
        with patch.dict(
            "os.environ",
            {"HERMES_WEBUI_TRUSTED_AUTH_HEADER": "X-Assimilis-Owner", "HERMES_WEBUI_TRUSTED_PROXY_CIDRS": "127.0.0.1/32"},
        ):
            self.assertTrue(routes._is_trusted_owner_quantgent_post(handler, "/api/assimilis/quantgent/ai-review"))
            self.assertTrue(routes._is_trusted_owner_quantgent_post(handler, "/api/assimilis/quantgent/ai-analyze-history"))
            self.assertFalse(routes._is_trusted_owner_quantgent_post(handler, "/api/session/new"))

    def test_cross_origin_or_missing_provenance_or_untrusted_peer_rejected(self):
        from api import routes

        with patch.dict(
            "os.environ",
            {"HERMES_WEBUI_TRUSTED_AUTH_HEADER": "X-Assimilis-Owner", "HERMES_WEBUI_TRUSTED_PROXY_CIDRS": "127.0.0.1/32"},
        ):
            cross = self._handler({
                "Host": "elevedenbot.tech",
                "Origin": "https://evil.invalid",
                "Sec-Fetch-Site": "cross-site",
                "X-Assimilis-Owner": "SHAKIRCREATOR",
            })
            self.assertFalse(routes._is_trusted_owner_quantgent_post(cross, "/api/assimilis/quantgent/ai-review"))

            no_origin = self._handler({
                "Host": "elevedenbot.tech",
                "X-Assimilis-Owner": "SHAKIRCREATOR",
            })
            self.assertFalse(routes._is_trusted_owner_quantgent_post(no_origin, "/api/assimilis/quantgent/ai-review"))

            untrusted_peer = self._handler({
                "Host": "elevedenbot.tech",
                "Origin": "https://elevedenbot.tech",
                "Sec-Fetch-Site": "same-origin",
                "X-Assimilis-Owner": "SHAKIRCREATOR",
            }, client_ip="203.0.113.10")
            self.assertFalse(routes._is_trusted_owner_quantgent_post(untrusted_peer, "/api/assimilis/quantgent/ai-review"))


if __name__ == "__main__":
    unittest.main()
