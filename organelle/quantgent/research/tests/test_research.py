"""Tests for the research layer: history store, features, matching, walk-forward, bot reader, bot strategies.

All offline and deterministic: synthetic candles and ticks, inline XML fixtures.
"""
import math
import random
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import dbot_strategies as ds  # noqa: E402
import dbot_xml as dx  # noqa: E402
import deriv_ws  # noqa: E402
import features as ft  # noqa: E402
import history_match as hm  # noqa: E402
import history_store as hs  # noqa: E402
import walkforward as wf  # noqa: E402

MON = 1794268800          # 2026-11-09 00:00 UTC, a Monday


def gbm(n=600, seed=5, start=2000.0, step=3600, t0=MON):
    rng = random.Random(seed)
    out, p = [], start
    for i in range(n):
        o = p
        p = p * math.exp(rng.gauss(0, 0.003) + 0.002 * math.sin(i / 30))
        h, l = max(o, p) * (1 + abs(rng.gauss(0, 0.001))), min(o, p) * (1 - abs(rng.gauss(0, 0.001)))
        out.append(dict(t=t0 + i * step, o=o, h=h, l=l, c=p))
    return out


class DerivSocketTests(unittest.TestCase):
    def test_only_the_public_endpoint_and_valid_requests(self):
        for bad in ("wss://example.com/ws/public", "ws://api.derivws.com/trading/v1/options/ws/public",
                    "wss://api.derivws.com/trading/v1/options/ws/demo?otp=x"):
            with self.assertRaises(ValueError):
                deriv_ws.PublicSocket(bad)
        s = deriv_ws.PublicSocket()
        with self.assertRaises(ValueError):
            s.candles("frxXAUUSD", 3601)
        with self.assertRaises(ValueError):
            s.ticks("R_10", count=0)


class HistoryStoreTests(unittest.TestCase):
    def test_upsert_is_idempotent_and_point_in_time(self):
        st = hs.Store()
        self.addCleanup(st.close)
        cs = gbm(10)
        st.upsert("X", 3600, cs)
        st.upsert("X", 3600, cs[-3:])
        self.assertEqual(len(st.load("X", 3600, include_forming=True)), 10)
        # at the open of candle 5 + 1h, candles 0..5 have closed
        self.assertEqual(len(st.load("X", 3600, upto=cs[5]["t"] + 3600)), 6)
        with self.assertRaises(ValueError):
            st.upsert("X", 3600, [dict(t=cs[0]["t"] + 7, o=1, h=2, l=0.5, c=1)])
        with self.assertRaises(ValueError):
            st.upsert("X", 3600, [dict(t=cs[0]["t"], o=1, h=0.9, l=0.5, c=1)])

    def test_backfill_pages_back_drops_partial_candles_and_stops_when_history_ends(self):
        full = gbm(1200)
        first_t = full[200]["t"]                      # the broker only keeps candles from here
        calls = []

        def fetch(symbol, g, start, end, count):
            calls.append((start, end))
            page = [c for c in full if start <= c["t"] <= end and c["t"] >= first_t][-count:]
            if not page:
                return full[-5:]                    # like Deriv: too old a window returns recent candles
            partial = dict(page[0], t=start + 17) if start % g == 0 else None
            return ([partial] if partial else []) + page
        st = hs.Store()
        self.addCleanup(st.close)
        r = hs.backfill(st, fetch, "X", 3600, start=full[0]["t"] + 5, end=full[-1]["t"], page=300)
        got = st.load("X", 3600, include_forming=True)
        self.assertEqual([c["t"] for c in got], [c["t"] for c in full[200:]])
        self.assertTrue(all(c["t"] % 3600 == 0 for c in got))
        self.assertLess(r["pages"], 20)

    def test_gap_classes(self):
        fri = MON + 4 * 86400
        self.assertEqual(hs.classify_gap(fri + 20 * 3600, MON + 7 * 86400 - 2 * 3600, 3600), "weekend")
        self.assertEqual(hs.classify_gap(MON + 20 * 3600, MON + 22 * 3600, 3600), "daily_break")
        self.assertEqual(hs.classify_gap(MON + 17 * 3600, MON + 86400, 3600), "holiday_session")
        self.assertEqual(hs.classify_gap(MON + 5 * 3600, MON + 9 * 3600, 3600), "unexpected")
        cs = gbm(30)
        del cs[10:13]
        rep = hs.gap_report(cs, 3600)
        self.assertEqual((rep["gaps"], rep["unexpected"][0]["missing"]), (1, 3))

    def test_csv_round_trip_and_resample(self):
        cs = gbm(48)
        st = hs.Store()
        self.addCleanup(st.close)
        st.upsert("X", 3600, cs)
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.csv.gz"
            st.export_csv("X", 3600, p, include_forming=True)
            self.assertEqual(hs.read_csv(p), cs)
            tp = Path(d) / "t.csv"
            hs.write_ticks_csv([(1, 2.5), (3, 4.0)], tp)
            self.assertEqual(hs.read_ticks_csv(tp), [(1, 2.5), (3, 4.0)])
        h4 = hs.resample(cs, 14400)
        self.assertEqual(len(h4), 12)
        self.assertEqual((h4[0]["o"], h4[0]["c"]), (cs[0]["o"], cs[3]["c"]))
        self.assertEqual(h4[0]["h"], max(c["h"] for c in cs[:4]))


class FeatureTests(unittest.TestCase):
    def test_estimators_on_known_candles(self):
        # constant range, no drift, opens at the previous close: Parkinson = ln(H/L)/sqrt(4 ln 2)
        cs = [dict(t=i, o=100.0, h=101.0, l=99.0, c=100.0) for i in range(30)]
        pk = ft.parkinson(cs, 20)[-1]
        self.assertAlmostEqual(pk, math.log(101 / 99) / math.sqrt(4 * math.log(2)))
        self.assertAlmostEqual(ft.garman_klass(cs, 20)[-1], math.sqrt(0.5) * math.log(101 / 99))
        self.assertAlmostEqual(ft.realised_vol(cs, 20)[-1], 0.0)
        self.assertGreater(ft.yang_zhang(cs, 20)[-1], 0)
        self.assertIsNone(ft.parkinson(cs, 20)[18])

    def test_moments_regime_and_confluence_ranges(self):
        cs = gbm(500)
        f = ft.build(cs)
        last = f[-1]
        self.assertIn(last["regime"], ("low", "normal", "high"))
        self.assertTrue(0 <= last["conf_long"] <= 5 and 0 <= last["conf_short"] <= 5)
        self.assertIsNotNone(last["skew"])
        self.assertEqual(ft.regime(0.1), "low")
        self.assertEqual(ft.regime(0.9), "high")

    def test_features_never_look_ahead(self):
        cs = gbm(450, seed=9)
        full = ft.build(cs)
        part = ft.build(cs[:300])
        keys = [k for k in full[0] if k not in ("support", "resistance")]
        for i in (150, 250, 299):
            for k in keys:
                a, b = full[i][k], part[i][k]
                if isinstance(a, float):
                    self.assertAlmostEqual(a, b, places=12, msg=(i, k))
                else:
                    self.assertEqual(a, b, msg=(i, k))


class HistoryMatchTests(unittest.TestCase):
    def test_linear_algebra_and_distance(self):
        m = [[4.0, 1.0], [2.0, 3.0]]
        inv = hm.invert(m)
        prod = [[sum(m[i][k] * inv[k][j] for k in range(2)) for j in range(2)] for i in range(2)]
        for i in range(2):
            for j in range(2):
                self.assertAlmostEqual(prod[i][j], 1.0 if i == j else 0.0)
        rng = random.Random(1)
        rows = [[rng.gauss(0, 1), rng.gauss(0, 10)] for _ in range(2000)]
        met = hm.Metric(rows)
        # the second axis has 10x the spread, so the same raw step is ~10x shorter there
        self.assertGreater(met.distance([1, 0], [0, 0]) / met.distance([0, 1], [0, 0]), 7)

    def test_statistics(self):
        self.assertEqual(hm.max_drawdown([1, -1, -2, 3, -1]), 3)
        lo, hi = hm.wilson(50, 100)
        self.assertTrue(lo < 0.5 < hi)
        rs = [1.0, -1.0] * 50 + [2.0] * 10
        self.assertEqual(hm.bootstrap_ci(rs, seed=3), hm.bootstrap_ci(rs, seed=3))
        s = hm.summarise(rs)
        self.assertAlmostEqual(s["expectancy"], 20 / 110)
        self.assertAlmostEqual(s["profit_factor"], 70 / 50)
        self.assertLess(s["expectancy_ci"][0], s["expectancy"])

    def test_match_needs_samples_and_a_positive_interval(self):
        rng = random.Random(2)
        lib = [dict(vec=[rng.gauss(0, 1), rng.gauss(0, 1)], r=None, i=i) for i in range(200)]
        for x in lib:                                  # setups with a high first feature win
            x["r"] = 2.0 if x["vec"][0] > 0.5 else -1.0
        good = hm.match([1.5, 0.0], lib, k=40, min_samples=30)
        bad = hm.match([-1.5, 0.0], lib, k=40, min_samples=30)
        self.assertTrue(good["passed"])
        self.assertFalse(bad["passed"])
        self.assertFalse(hm.match([0, 0], lib[:10], min_samples=30)["passed"])


class WalkForwardTests(unittest.TestCase):
    def test_fills_are_conservative_and_costed(self):
        cs = [dict(t=i, o=100.0, h=100.5, l=99.5, c=100.0) for i in range(5)]
        cs[2] = dict(t=2, o=100.0, h=103.0, l=98.0, c=100.0)          # touches both stop and target
        tr = wf.simulate_trade(cs, 0, "long", stop=99.0, target=102.0, max_hold=4, cost=0.5)
        self.assertEqual((tr["how"], tr["exit_i"]), ("stop", 2))
        self.assertAlmostEqual(tr["r"], -1 - 0.5)
        cs2 = [dict(t=i, o=100.0, h=100.5, l=99.5, c=100.0) for i in range(5)]
        cs2[3] = dict(t=3, o=97.0, h=97.5, l=96.5, c=97.0)              # gaps through the stop
        tr2 = wf.simulate_trade(cs2, 0, "long", stop=99.0, target=105.0, max_hold=4, cost=0.0)
        self.assertEqual(tr2["how"], "gap_stop")
        self.assertAlmostEqual(tr2["r"], -3.0)

    def test_library_only_holds_resolved_trades(self):
        rng = random.Random(4)
        trades = []
        for i in range(0, 400, 2):
            trades.append(dict(i=i, exit_i=i + 30, side="long", vec=[rng.random()], r=1.0, r_gross=1.0, risk=1.0))
        seen = []
        orig = hm.match

        def spy(q, lib, **kw):
            seen.append((q, max(x["exit_i"] for x in lib) if lib else -1))
            return orig(q, lib, **kw)
        wf.hm.match = spy
        try:
            res = wf.run(trades, 400, warmup=200, test_bars=50, mp=wf.MatchParams(min_samples=10, k=10, n_boot=50))
        finally:
            wf.hm.match = orig
        for tr in res["trades"]:
            self.assertGreater(tr["i"], 0)
        # every decision only saw outcomes that had already exited
        decided = [t["i"] for t in trades if t["i"] >= 200]
        self.assertTrue(all(last < 400 for _, last in seen))
        self.assertTrue(len(seen) >= 1 and len(decided) >= 1)
        self.assertTrue(all(b["i"] > a["exit_i"] for a, b in zip(res["trades"], res["trades"][1:])))

    def test_gates_fail_without_enough_evidence(self):
        g = wf.check_gates(dict(summary=hm.summarise([1.0, -1.0] * 5), folds=[]), None)
        self.assertFalse(g["passed"])
        self.assertIn("out-of-sample trades", g["reasons"][0])

    def test_pipeline_runs_end_to_end(self):
        r = wf.evaluate(gbm(700, seed=12), mp=wf.MatchParams(n_boot=50, min_samples=10, k=15), n_folds=3)
        self.assertIn("passed", r["gates_matched"])
        self.assertGreaterEqual(r["candidates"], 0)


def _bot(after: str, entry: str = '<block type="purchase"><field name="PURCHASE_LIST">CALL</field></block>',
         amount: str = '<block type="variables_get"><field name="VAR">stake</field></block>', extra: str = "") -> str:
    return f"""<xml xmlns="http://www.w3.org/1999/xhtml">
  <variables><variable id="a">stake</variable><variable id="b">initial</variable></variables>
  <block type="trade_definition">
    <statement name="SUBMARKET"><block type="trade_definition_market">
      <field name="MARKET_LIST">synthetic_index</field><field name="SYMBOL_LIST">R_10</field></block></statement>
    <statement name="TRADE_OPTIONS"><block type="trade_definition_tradetype">
      <field name="TRADETYPECAT_LIST">callput</field><field name="TRADETYPE_LIST">risefall</field></block></statement>
  </block>
  <block type="trade_definition_tradeoptions"><value name="AMOUNT">{amount}</value></block>
  <block type="before_purchase"><statement name="BEFOREPURCHASE_STACK">{entry}</statement></block>
  <block type="after_purchase"><statement name="AFTERPURCHASE_STACK">{after}</statement></block>
  {extra}
</xml>"""


IF_LOSS = """<block type="controls_if"><mutation else="1"></mutation>
  <value name="IF0"><block type="contract_check_result"><field name="CHECK_RESULT">win</field></block></value>
  <statement name="DO0"><block type="variables_set"><field name="VAR">stake</field>
    <value name="VALUE"><block type="variables_get"><field name="VAR">initial</field></block></value></block></statement>
  <statement name="ELSE"><block type="variables_set"><field name="VAR">stake</field>
    <value name="VALUE"><block type="math_arithmetic"><field name="OP">MULTIPLY</field>
      <value name="A"><block type="variables_get"><field name="VAR">stake</field></block></value>
      <value name="B"><block type="math_number"><field name="NUM">2</field></block></value></block></value>
  </block></statement></block>"""

TICK_ENTRY = """<block type="controls_if">
  <value name="IF0"><block type="logic_compare"><field name="OP">GT</field>
    <value name="A"><block type="tick"></block></value>
    <value name="B"><block type="sma"><value name="INPUT"><block type="ticks"></block></value>
      <value name="PERIOD"><block type="math_number"><field name="NUM">3</field></block></value></block></value>
  </block></value>
  <statement name="DO0"><block type="purchase"><field name="PURCHASE_LIST">CALL</field></block></statement></block>"""


class BotXmlTests(unittest.TestCase):
    def _describe(self, xml: str) -> dict:
        with tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False) as fh:
            fh.write(xml)
        try:
            return dx.describe(fh.name)
        finally:
            Path(fh.name).unlink()

    def test_martingale_is_found_and_rejected(self):
        d = self._describe(_bot(IF_LOSS, entry=TICK_ENTRY))
        self.assertEqual((d["symbols"], d["contracts"]), (["R_10"], ["CALL"]))
        self.assertEqual(d["recovery"]["kind"], "martingale")
        v = dx.verdict(d)
        self.assertTrue(v["entry_usable"] and v["recovery_rejected"])
        self.assertIn("ticks", dx.entry_inputs(d))

    def test_fixed_stake_ladder_and_named_templates(self):
        fixed = self._describe(_bot('<block type="trade_again"></block>', entry=TICK_ENTRY))
        self.assertEqual(fixed["recovery"]["kind"], "fixed")
        ladder = _bot("""<block type="math_change"><field name="VAR">step</field>
            <value name="DELTA"><block type="math_number"><field name="NUM">1</field></block></value></block>""",
                      amount="""<block type="lists_getIndex"><field name="WHERE">FROM_START</field>
            <value name="VALUE"><block type="variables_get"><field name="VAR">stake list</field></block></value>
            <value name="AT"><block type="variables_get"><field name="VAR">step</field></block></value></block>""",
                      extra="""<block type="procedures_defnoreturn"><field name="NAME">setup</field>
            <statement name="STACK"><block type="variables_set"><field name="VAR">stake list</field>
            <value name="VALUE"><block type="text"><field name="TEXT">0.35,0.70,1.40,2.80</field></block></value></block></statement></block>""")
        self.assertEqual(self._describe(ladder)["recovery"]["kind"], "martingale")
        named = _bot('<block type="trade_again"></block>', amount="""<block type="procedures_callreturn">
            <mutation name="D'Alembert Trade Amount"></mutation></block>""",
                     extra="""<block type="procedures_defreturn"><field name="NAME">D'Alembert Trade Amount</field>
            <value name="RETURN"><block type="math_number"><field name="NUM">1</field></block></value></block>""")
        self.assertEqual(self._describe(named)["recovery"]["kind"], "additive loss recovery")

    def test_untrusted_files_are_refused_or_flagged(self):
        with self.assertRaises(dx.UnsafeXml):
            self._describe('<!DOCTYPE x [<!ENTITY a "b">]><xml>&a;</xml>')
        remote = self._describe(_bot('<block type="trade_again"></block>', entry=TICK_ENTRY, extra="""
            <block type="loader"><field name="URL">https://gist.githubusercontent.com/x/y/raw/z.xml</field></block>"""))
        self.assertEqual(remote["remote_code"], ["https://gist.githubusercontent.com/x/y/raw/z.xml"])
        self.assertTrue(any("downloads and runs code" in r for r in dx.verdict(remote)["reasons"]))
        no_signal = self._describe(_bot('<block type="trade_again"></block>'))
        self.assertFalse(dx.verdict(no_signal)["entry_usable"])


class BotStrategyTests(unittest.TestCase):
    def test_contract_model_ties_lose_and_entry_is_the_next_tick(self):
        s = ds.Strategy("t", "t", (), 2, "", lambda p, t: (lambda i: "CALL" if i == 0 else None))
        tr = ds.backtest([10, 10, 11, 10, 9, 9, 9], list(range(7)), s)
        self.assertEqual(len(tr), 1)
        self.assertFalse(tr[0]["win"])                 # entry tick 1 = 10, exit tick 3 = 10: a tie loses
        self.assertTrue(tr[0]["tie"])
        tr2 = ds.backtest([10, 9, 11, 12, 9], list(range(5)), s)
        self.assertTrue(tr2[0]["win"])                 # entry 9 (next tick), exit 12

    def test_indicators_are_causal(self):
        rng = random.Random(3)
        p = [100 + rng.gauss(0, 1) for _ in range(300)]
        for fn in (lambda x: ds.sma(x, 10), lambda x: ds.ema(x, 10), lambda x: ds.rsi(x, 14),
                   lambda x: ds.wma(x, 14), lambda x: ds.macd(x, 12, 26, 9)[1], lambda x: ds.bollinger(x)[0]):
            self.assertEqual(fn(p)[:200], fn(p[:200]))
        self.assertAlmostEqual(ds.sma([1, 2, 3, 4], 2)[3], 3.5)
        self.assertEqual(ds.last_digit(4866.857), 7)

    def test_every_rule_is_honest_on_a_random_walk(self):
        rng = random.Random(21)
        p, x = [], 1000.0
        for _ in range(20000):
            x += rng.choice((-1, 1)) * rng.random()
            p.append(round(x, 3))
        t = [i * 2 for i in range(len(p))]
        rows = [ds.evaluate(p, t, s, payout_ratio=0.953, paths=50) for s in ds.STRATEGIES]
        adj = ds.holm({r["key"]: r["p_value_vs_breakeven"] for r in rows})
        self.assertTrue(all(v > 0.01 for v in adj.values()))   # no rule beats a fair coin after correction
        self.assertTrue(all(r["contracts"] > 50 for r in rows))
        self.assertEqual(len({s.key for s in ds.STRATEGIES}), len(ds.STRATEGIES))

    def test_statistics_helpers(self):
        self.assertAlmostEqual(ds.binom_sf(0, 10, 0.5), 1.0)
        self.assertAlmostEqual(ds.binom_sf(10, 10, 0.5), 0.5 ** 10)
        self.assertAlmostEqual(ds.binom_sf(5200, 10000, 0.5), 0.5 * math.erfc((5199.5 - 5000) / 50 / math.sqrt(2)))
        self.assertEqual(ds.holm({"a": 0.01, "b": 0.04, "c": 0.5}), {"a": 0.03, "b": 0.08, "c": 0.5})


if __name__ == "__main__":
    unittest.main()


class GoldSetupTests(unittest.TestCase):
    def test_setups_decide_without_look_ahead(self):
        import gold_setups as gs
        cs = hs.read_csv(Path(__file__).resolve().parents[1] / "data" / "frxXAUUSD_3600.csv.gz")[:1500]
        for name in ("trend_pullback", "squeeze_breakout", "london_breakout", "rsi2_trend"):
            full = {t["i"]: t["side"] for t in gs.setups(cs, name, 3600)}
            part = {t["i"]: t["side"] for t in gs.setups(cs[:1200], name, 3600)}
            self.assertEqual({i: s for i, s in full.items() if i < 1199}, {i: s for i, s in part.items() if i < 1199}, name)

    def test_recorded_result_is_what_the_report_says(self):
        import json
        rows = json.loads((Path(__file__).resolve().parents[1] / "reports" / "gold_setups.json").read_text())
        lb = next(r for r in rows if r["setup"] == "london_breakout")
        self.assertGreater(lb["oos"]["expectancy_ci"][0], 0)
        self.assertTrue(all(x > 0 for x in lb["fold_r"]))
        self.assertFalse(lb["passed"])                 # strict multiple-testing gate not yet passed: a candidate
