"""The trading plan's pure-math cores: the synthetic risk engine and structure."""
import math
import random
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import synthetic_risk as sr  # noqa: E402
import structure as st  # noqa: E402


class SyntheticRiskTests(unittest.TestCase):
    def test_rise_fall_has_negative_value_and_kelly_says_do_not_bet(self):
        ev = sr.expected_value(0.5, 0.95)                 # a typical Rise/Fall payout
        self.assertAlmostEqual(ev, -0.025)
        self.assertEqual(sr.kelly_fraction(0.5, 0.95), 0.0)
        self.assertGreater(sr.kelly_fraction(0.55, 1.0), 0)   # only a real edge gets a Kelly stake

    def test_stake_shrinks_in_drawdown_and_respects_minimum(self):
        self.assertEqual(sr.stake_for(1000, 0.005, 1000), 5.0)
        self.assertEqual(sr.stake_for(850, 0.005, 1000), 2.12)   # 15% below peak: halved
        self.assertEqual(sr.stake_for(20, 0.005, 20), 0.35)      # platform minimum
        with self.assertRaises(ValueError):
            sr.stake_for(100, 0.2, 100)

    def test_simulation_is_reproducible_and_honest(self):
        a = sr.simulate(start_balance=20, win_prob=0.5, payout_ratio=0.95, base_fraction=0.005, sessions=30, paths=400, seed=1)
        b = sr.simulate(start_balance=20, win_prob=0.5, payout_ratio=0.95, base_fraction=0.005, sessions=30, paths=400, seed=1)
        self.assertEqual(a, b)
        self.assertLess(a.expected_value_per_unit, 0)
        self.assertLess(a.median_final, 20)                 # a zero-edge game drifts down
        self.assertLessEqual(a.worst_5pct_final, a.median_final)
        self.assertGreater(sum(a.stopped.values()), 0)

    def test_tighter_rules_lower_the_risk_of_ruin(self):
        loose = sr.simulate(start_balance=20, win_prob=0.5, payout_ratio=0.95, base_fraction=0.05, paths=500, sessions=60,
                            rules=sr.SessionRules(target_pct=0.5, loss_limit_pct=0.5, max_losing_streak=99, max_contracts=200, rest_sessions_after_loss=0))
        tight = sr.simulate(start_balance=20, win_prob=0.5, payout_ratio=0.95, base_fraction=0.005, paths=500, sessions=60)
        self.assertGreater(loose.ruin_probability, tight.ruin_probability)

    def test_bad_inputs_are_refused(self):
        for bad in (0, 1, -0.1, 1.5):
            with self.assertRaises(ValueError):
                sr.expected_value(bad, 0.95)


def walk(n=400, seed=3, start=2000.0):
    rng = random.Random(seed)
    out, p = [], start
    for i in range(n):
        o = p
        p = p + rng.gauss(0, 4) + 3 * math.sin(i / 25)        # swings around a wave
        h, l = max(o, p) + abs(rng.gauss(0, 1.5)), min(o, p) - abs(rng.gauss(0, 1.5))
        out.append(dict(t=i, o=o, h=h, l=l, c=p))
    return out


class StructureTests(unittest.TestCase):
    def test_atr_and_swings_alternate_and_never_look_ahead(self):
        cs = walk()
        a = st.atr(cs)
        self.assertIsNone(a[12]); self.assertGreater(a[20], 0)
        sw = st.swings(cs, k=2.0)
        self.assertGreater(len(sw), 4)
        kinds = [s["kind"] for s in sw]
        self.assertTrue(all(x != y for x, y in zip(kinds, kinds[1:])))          # high, low, high...
        self.assertTrue(all(s["confirmed_at"] > s["index"] for s in sw))      # known only later

    def test_zones_cluster_repeated_levels(self):
        sw = [dict(kind="high", index=i, t=i, price=p, confirmed_at=i + 3) for i, p in enumerate([100.0, 100.4, 99.8, 110.0])] + \
             [dict(kind="low", index=10 + i, t=10 + i, price=p, confirmed_at=13 + i) for i, p in enumerate([90.0, 90.3])]
        zs = st.zones(sw, atr_value=2.0, width=0.5)
        self.assertEqual(zs[0]["touches"], 3)
        self.assertEqual(zs[0]["role"], "resistance")
        self.assertEqual(zs[1]["role"], "support")
        self.assertEqual(zs[0]["known_at"], 5)

    def test_trendline_fits_rising_lows(self):
        lows = [dict(kind="low", index=i * 10, t=i * 10, price=100 + i * 5, confirmed_at=i * 10 + 2) for i in range(4)]
        tl = st.trendline(lows, "low")
        self.assertAlmostEqual(tl["slope"], 0.5)
        self.assertEqual((tl["r2"], tl["touches"]), (1.0, 4))
        self.assertIsNone(st.trendline(lows[:1], "low"))


if __name__ == "__main__":
    unittest.main()
