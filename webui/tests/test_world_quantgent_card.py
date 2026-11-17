"""Quantgent pass (2026-11-16): the World's Quantgent card and the slim status it polls.

Software only (the task file's Quantgent rules): no broker sign-in, no trades, and no change to strategies, stakes,
risk limits or promotion gates. The card shows the service's own numbers honestly, asks for a 1 KB status instead of
about 140 KB, and stops asking while the tab is hidden. What Start runs is unchanged and now said on the card."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from api import quantgent_proxy

REPO = Path(__file__).resolve().parent.parent
JS = (REPO / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (REPO / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
ROUTES = (REPO / "api" / "routes.py").read_text(encoding="utf-8")

FULL = {
    "mode": "demo", "realEnabled": False, "configured": True, "busy": False, "lastError": None,
    "limits": {"stake": 1}, "defaults": {"strategyId": "london_breakout"},
    "strategies": [{"id": "trend_follow", "name": "Trend Follow", "blurb": "x" * 900, "retired": False},
                   {"id": "other", "name": "Other", "blurb": "y" * 900}] * 70,
    "markets": [{"symbol": "R_100", "name": "Volatility 100"}] * 86,
    "trading": {
        "running": True, "mode": "auto", "inTrade": False, "pendingReconciliation": False, "symbol": "R_100", "contract": "risefall",
        "strategy": {"id": "trend_follow", "name": "Trend Follow"}, "insight": {"long": "z" * 4000},
        "account": {"loginid": "VRTC123", "currency": "EUR", "isVirtual": True, "balance": 10012.5},
        "stats": {"trades": 4, "wins": 3, "losses": 1, "winRatePct": 75, "netProfit": 1.2, "balance": 10012.5, "avgWin": 1},
        "risk": {"stateLabel": "ACTIVE", "killSwitch": False, "remainingLossBudget": 9.5, "tradesToday": 4, "maxTradesPerDay": 50, "dayPnl": 1.2},
        "recentTrades": [{"type": "CALL", "profit": 0.9, "contractId": 7, "buyPrice": 1}, {"type": "PUT", "profit": -1}],
        "marketContext": {"big": "w" * 5000}},
}


class CardViewTests(unittest.TestCase):
    def test_card_view_keeps_only_what_the_card_shows(self):
        out = quantgent_proxy.card_view(dict(FULL, ok=True, available=True))
        self.assertNotIn("strategies", out)
        self.assertNotIn("markets", out)
        self.assertNotIn("limits", out)
        t = out["trading"]
        self.assertEqual(t["account"], {"currency": "EUR", "isVirtual": True, "balance": 10012.5})        # no login id
        self.assertEqual(t["risk"]["stateLabel"], "ACTIVE")
        self.assertNotIn("dayPnl", t["risk"])
        self.assertEqual(t["recentTrades"], [{"type": "CALL", "profit": 0.9, "contractId": 7}])
        self.assertNotIn("insight", t)
        self.assertEqual(out["quick"], {"id": "trend_follow", "name": "Trend Follow", "retired": False})
        self.assertTrue(out["available"] and out["mode"] == "demo")
        full, slim = len(json.dumps(FULL)), len(json.dumps(out))
        self.assertLess(slim, 2000)
        self.assertGreater(full / slim, 50)

    def test_no_engine_yet_and_odd_shapes(self):
        out = quantgent_proxy.card_view({"ok": True, "available": True, "mode": "real", "trading": None, "strategies": "nope"})
        self.assertIsNone(out["trading"])
        self.assertEqual(out["quick"], {"id": "trend_follow", "name": "", "retired": False})
        out = quantgent_proxy.card_view({"trading": {"strategy": "x", "account": 3, "recentTrades": ["a", {"type": "CALL"}]}})
        self.assertEqual(out["trading"]["strategy"], {})
        self.assertEqual(out["trading"]["recentTrades"], [])

    @patch("api.quantgent_proxy.QuantgentUnixConnection")
    def test_get_status_card_view_and_default(self, conn_cls):
        conn = MagicMock()
        resp = MagicMock(status=200)
        resp.read.return_value = json.dumps(FULL).encode("utf-8")
        conn.getresponse.return_value = resp
        conn_cls.return_value = conn
        self.assertIn("strategies", quantgent_proxy.get_status())                    # the HUD still gets everything
        slim = quantgent_proxy.get_status("card")
        self.assertNotIn("strategies", slim)
        self.assertTrue(slim["ok"] and slim["available"])
        conn.request.assert_called_with("GET", "/api/status", headers={"X-Assimilis-Owner": "1"})

    def test_route_and_world_use_the_card_view(self):
        self.assertIn('quantgent_proxy.get_status("card" if view == "card" else "")', ROUTES)
        self.assertEqual(JS.count("/api/assimilis/quantgent/status?view=card"), 2)
        self.assertNotIn("'/api/assimilis/quantgent/status')", JS)


def _node(script):
    if not shutil.which("node"):
        pytest.skip("node is not installed")
    out = subprocess.run(["node", "-e", script], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


SECTION = JS[JS.index("  function qgRt(obj) {"):JS.index("  // ---- Agent Reach: 14-platform web reader native in the World ----")]
ESC = JS[JS.index("  function escHtml(s) {"):JS.index("  // A value inside a quoted string in an inline handler")]
JSSTR_START = JS.index("  function jsStr(v) {")
JSSTR = JS[JSSTR_START:JS.index("\n  }\n", JSSTR_START) + 4]

HARNESS = ESC + JSSTR + """
const qgRuntime = new Map();
const svgIcon = () => '', toast = () => {}, getObject = () => null, assimilisApi = async () => ({});
global.setTimeout = () => 0;
const document = { getElementById: () => null, addEventListener: () => {}, hidden: false };
""" + SECTION + """
const card = (data, error) => { qgRuntime.set('q', { loaded: true, busy: false, data, error: error || '', timer: null }); return buildQuantgentHtml({ id: 'q' }); };
"""


def test_card_tells_the_truth_in_every_state():
    slim = quantgent_proxy.card_view(dict(FULL, ok=True, available=True))
    out = _node(HARNESS + "const slim = " + json.dumps(slim) + ";" + """
    const killed = JSON.parse(JSON.stringify(slim)); killed.trading.running = false; killed.trading.risk = { stateLabel: 'KILL SWITCH', killSwitch: true };
    const pending = JSON.parse(JSON.stringify(slim)); pending.trading.running = false; pending.trading.pendingReconciliation = true;
    const realNoAccount = { ok: true, available: true, mode: 'real', trading: null, quick: { id: 'trend_follow', name: 'Trend Follow' } };
    const evil = JSON.parse(JSON.stringify(slim)); evil.trading.symbol = '<img src=x onerror=alert(1)>'; evil.trading.recentTrades = [];
    evil.trading.strategy.name = '"><script>alert(2)</script>';
    console.log(JSON.stringify({
      checking: card(null, ''), off: card({ ok: false, available: false, error: 'Quantgent service is not running' }, 'Quantgent service is not running'),
      running: card(slim), killed: card(killed), pending: card(pending), real: card(realNoAccount), evil: card(evil),
      eur: qgMoney(-3.5, 'EUR', true), crypto: qgMoney(2, 'eUSDT'), nan: qgMoney('x', 'USD') }));
    """)
    assert "Checking…" in out["checking"] and "disabled" in out["checking"]
    off = out["off"]
    assert "Not connected" in off and "STOPPED" not in off and "Stopped" not in off
    assert "Can't reach the Quantgent service" in off and ">·<" in off                   # no made-up $0.00
    run = out["running"]
    assert "Running" in run and "Demo" in run and "Pause" in run and "75.0%" in run and "(3W/1L)" in run
    assert "€" in run and "$" not in run                                                  # the account's own currency
    assert "ACTIVE" in run and "loss budget left today" in run and "4 of 50 trades today" in run
    assert "Last trade: won +" in run
    killed = out["killed"]
    assert "Kill switch on" in killed and "clear it in the Desk first" in killed
    assert 'disabled title="The kill switch is on' in killed
    assert "Needs reconciling" in out["pending"] and "An order needs reconciling in the Desk first" in out["pending"]
    real = out["real"]
    assert "Real money" in real and ">Demo<" not in real                                  # never labelled Demo
    assert "Start runs Trend Follow on R_100, automatically, on the real money account" in real
    evil = out["evil"]
    assert "<img src=x" not in evil and "<script>" not in evil and "&lt;img src=x onerror=alert(1)&gt;" in evil
    assert out["eur"].startswith("−") and "3.50" in out["eur"]
    assert out["crypto"] == "2.00 eUSDT" and out["nan"] == "·"


def test_start_still_runs_the_same_bot_and_every_gate_stays_on_the_server():
    assert "const QG_QUICK = { strategyId: 'trend_follow', symbol: 'R_100', executionMode: 'auto' };" in JS
    assert "const body = action === 'start' ? Object.assign({}, QG_QUICK) : {};" in JS
    assert 'CARD_STRATEGY = "trend_follow"' in (REPO / "api" / "quantgent_proxy.py").read_text(encoding="utf-8")
    assert "if (action === 'kill' && !window.confirm('Activate Emergency Kill Switch for Quantgent?')) return;" in JS


def test_polling_stops_while_hidden_and_redraws_only_on_change():
    refresh = JS[JS.index("  async function qgRefresh(obj) {"):JS.index("  const QG_QUICK = ")]
    assert "if (document.hidden) { rt.paused = true; return; }" in refresh
    assert "document.addEventListener('visibilitychange'" in refresh and "if (!rt.paused) return;" in refresh
    render = JS[JS.index("  function qgRender(obj) {"):JS.index("  async function qgRefresh(obj) {")]
    assert "if (rt.html === html && body.innerHTML) return;" in render


def test_every_card_class_is_styled():
    for cls in ("qg-dot", "qg-mode", "qg-risk", "qg-note", "qg-badge.killed", "qg-badge.pending", "qg-badge.off", "qg-mode.real"):
        assert "." + cls in CSS, cls
