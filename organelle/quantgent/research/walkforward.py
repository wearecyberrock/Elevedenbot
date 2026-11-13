"""Part A 1.4-1.8: setups with realistic costs, then walk-forward validation with gates.

Setup (zone bounce, both sides), decided at the CLOSE of bar i from features known then:
* long when the long confluence score >= min_conf and the close is within `near`
  ATR above a support zone; short is the mirror at resistance;
* entry at the OPEN of bar i+1 (never at the signal close);
* stop beyond the zone: zone low - stop_atr x ATR (long), so risk R = entry - stop;
  setups whose risk is under min_risk_atr x ATR or over max_risk_atr x ATR are skipped;
* target at entry + rr x R; time exit at the close of the last bar after max_hold bars.

Fills are conservative: a bar that touches both stop and target counts as a stop;
an open beyond the stop (weekend or news gap) fills at that open, not at the stop.
Costs: `cost` price units per round trip (spread plus slippage) are subtracted from
every trade, expressed in R. Each trade records `exit_i`, the bar its outcome became
known; the history library at decision bar i only holds trades with exit_i < i, so
no outcome is used before it happened (this is the purge).

Walk-forward: the bars after a warm-up are cut into consecutive test windows. In a
test window each candidate is taken only if history matching on the resolved
library clears the gate, and only one position is open at a time. The report
compares that with taking every candidate, at 1x and 2x costs, and checks strict
promotion gates.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import features as ft
import history_match as hm

MATCH_FEATURES = ("vol_pct", "skew", "kurt", "d_near", "near_touches", "d_far", "tl_dist", "tl_r2", "mom5", "mom20", "conf")


@dataclass
class SetupParams:
    min_conf: int = 2
    near: float = 1.0
    stop_atr: float = 0.5
    rr: float = 2.0
    max_hold: int = 24
    min_risk_atr: float = 0.5
    max_risk_atr: float = 4.0
    cost: float = 0.6              # gold: about 0.4 spread + 2 x 0.1 slippage, USD per ounce, round trip


@dataclass
class Gates:
    min_trades: int = 30
    min_profit_factor: float = 1.2
    max_drawdown_r: float = 10.0
    min_positive_fold_share: float = 0.6
    require_ci_above_zero: bool = True
    require_stress_positive: bool = True     # still positive expectancy at 2x costs


@dataclass
class MatchParams:
    k: int = 40
    min_samples: int = 30
    min_edge: float = 0.0
    lookback_bars: int | None = None          # None: all resolved history (expanding window)
    seed: int = 11
    n_boot: int = 400


def side_vector(f: dict, side: str) -> list[float] | None:
    """Mirror features so a long at support and a short at resistance read the same way."""
    s = 1 if side == "long" else -1
    near, far = ("support", "resistance") if side == "long" else ("resistance", "support")
    tl = "tl_low" if side == "long" else "tl_high"
    vals = dict(vol_pct=f["vol_pct"], skew=None if f["skew"] is None else s * f["skew"], kurt=f["kurt"],
                d_near=f[f"d_{near}"], near_touches=f[f"{near}_touches"],
                d_far=10.0 if f[f"d_{far}"] is None else min(10.0, f[f"d_{far}"]),
                tl_dist=None if f[f"d_{tl}"] is None else s * f[f"d_{tl}"], tl_r2=f[f"{tl}_r2"],
                mom5=None if f["mom5"] is None else s * f["mom5"], mom20=None if f["mom20"] is None else s * f["mom20"],
                conf=f["conf_long" if side == "long" else "conf_short"])
    v = [vals[k] for k in MATCH_FEATURES]
    return None if any(x is None for x in v) else [float(x) for x in v]


def simulate_trade(candles: list[dict], i: int, side: str, stop: float, target: float, max_hold: int,
                   cost: float) -> dict | None:
    if i + 1 >= len(candles):
        return None
    s = 1 if side == "long" else -1
    entry = candles[i + 1]["o"]
    risk = s * (entry - stop)
    if risk <= 0:
        return None
    last = min(len(candles) - 1, i + max_hold)
    exit_px, exit_i, how = candles[last]["c"], last, "time"
    for j in range(i + 1, last + 1):
        c = candles[j]
        if j > i + 1 and s * (c["o"] - stop) <= 0:            # gapped through the stop
            exit_px, exit_i, how = c["o"], j, "gap_stop"
            break
        hit_stop = (c["l"] <= stop) if s == 1 else (c["h"] >= stop)
        hit_tgt = (c["h"] >= target) if s == 1 else (c["l"] <= target)
        if hit_stop:                                          # both in one bar: assume the stop came first
            exit_px, exit_i, how = stop, j, "stop"
            break
        if hit_tgt:
            exit_px, exit_i, how = target, j, "target"
            break
    gross = s * (exit_px - entry) / risk
    return dict(entry=entry, exit=exit_px, exit_i=exit_i, how=how, risk=risk, r_gross=gross, r=gross - cost / risk)


def candidates(candles: list[dict], feats: list[dict], p: SetupParams | None = None) -> list[dict]:
    """Every zone-bounce setup in the history, with its outcome and when it became known."""
    p = p or SetupParams()
    out = []
    for i, f in enumerate(feats):
        if not f["atr"]:
            continue
        for side in ("long", "short"):
            zone = f["support"] if side == "long" else f["resistance"]
            d = f["d_support"] if side == "long" else f["d_resistance"]
            conf = f["conf_long"] if side == "long" else f["conf_short"]
            if zone is None or d is None or d > p.near or conf < p.min_conf:
                continue
            vec = side_vector(f, side)
            if vec is None:
                continue
            a = f["atr"]
            stop = zone["low"] - p.stop_atr * a if side == "long" else zone["high"] + p.stop_atr * a
            entry_guess = candles[i + 1]["o"] if i + 1 < len(candles) else f["close"]
            risk_guess = abs(entry_guess - stop)
            if not (p.min_risk_atr * a <= risk_guess <= p.max_risk_atr * a):
                continue
            target = entry_guess + p.rr * risk_guess if side == "long" else entry_guess - p.rr * risk_guess
            tr = simulate_trade(candles, i, side, stop, target, p.max_hold, p.cost)
            if tr is None:
                continue
            tr.update(i=i, t=f["t"], side=side, vec=vec, regime=f["regime"], conf=conf)
            out.append(tr)
    return out


def _restate_costs(trades: list[dict], multiple: float, base_cost: float) -> list[dict]:
    return [dict(t, r=t["r_gross"] - multiple * base_cost / t["risk"]) for t in trades]


def run(trades: list[dict], n_bars: int, *, warmup: int, test_bars: int, mp: MatchParams | None = None,
        use_matching: bool = True) -> dict:
    """Walk forward through consecutive test windows after `warmup` bars."""
    mp = mp or MatchParams()
    folds = []
    taken: list[dict] = []
    busy_until = -1
    start = warmup
    while start < n_bars:
        end = min(n_bars, start + test_bars)
        fold_trades = []
        for tr in (x for x in trades if start <= x["i"] < end):
            if tr["i"] <= busy_until:
                continue                      # one position at a time
            if use_matching:
                lib = [x for x in trades if x["exit_i"] < tr["i"] and x["side"] == tr["side"]
                       and (mp.lookback_bars is None or x["i"] >= tr["i"] - mp.lookback_bars)]
                m = hm.match(tr["vec"], lib, k=mp.k, min_samples=mp.min_samples, min_edge=mp.min_edge,
                             seed=mp.seed, n_boot=mp.n_boot)
                if not m["passed"]:
                    continue
            fold_trades.append(tr)
            busy_until = tr["exit_i"]
        rs = [x["r"] for x in fold_trades]
        folds.append(dict(start=start, end=end, n=len(rs), total_r=sum(rs),
                          expectancy=(sum(rs) / len(rs)) if rs else None))
        taken += fold_trades
        start = end
    return dict(folds=folds, trades=taken, summary=hm.summarise([x["r"] for x in taken], seed=mp.seed))


def check_gates(result: dict, stress: dict | None, g: Gates | None = None) -> dict:
    g = g or Gates()
    s = result["summary"]
    reasons = []
    if s.get("n", 0) < g.min_trades:
        reasons.append(f"only {s.get('n', 0)} out-of-sample trades (needs {g.min_trades})")
    else:
        if g.require_ci_above_zero and s["expectancy_ci"][0] <= 0:
            reasons.append(f"expectancy 95% CI {s['expectancy_ci'][0]:+.3f}..{s['expectancy_ci'][1]:+.3f}R includes zero or worse")
        if s["profit_factor"] < g.min_profit_factor:
            reasons.append(f"profit factor {s['profit_factor']:.2f} < {g.min_profit_factor}")
        if s["max_drawdown_r"] > g.max_drawdown_r:
            reasons.append(f"max drawdown {s['max_drawdown_r']:.1f}R > {g.max_drawdown_r}R")
        active = [f for f in result["folds"] if f["n"]]
        share = sum(1 for f in active if f["total_r"] >= 0) / len(active) if active else 0
        if share < g.min_positive_fold_share:
            reasons.append(f"only {share:.0%} of active folds were flat or positive (needs {g.min_positive_fold_share:.0%})")
        if g.require_stress_positive and stress is not None and stress["summary"].get("n", 0) and stress["summary"]["expectancy"] <= 0:
            reasons.append(f"at 2x costs expectancy is {stress['summary']['expectancy']:+.3f}R")
    return dict(passed=not reasons, reasons=reasons)


def evaluate(candles: list[dict], *, setup: SetupParams | None = None, mp: MatchParams | None = None,
             gates: Gates | None = None, warmup_share: float = 0.4, n_folds: int = 6) -> dict:
    """Full pipeline: features, setups, walk-forward with and without matching, 2x cost stress, gates."""
    setup = setup or SetupParams()
    feats = ft.build(candles)
    trades = candidates(candles, feats, setup)
    n = len(candles)
    warmup = int(n * warmup_share)
    test_bars = max(1, math.ceil((n - warmup) / n_folds))
    matched = run(trades, n, warmup=warmup, test_bars=test_bars, mp=mp, use_matching=True)
    stressed_trades = _restate_costs(trades, 2.0, setup.cost)
    matched_2x = run(stressed_trades, n, warmup=warmup, test_bars=test_bars, mp=mp, use_matching=True)
    every = run(trades, n, warmup=warmup, test_bars=test_bars, mp=mp, use_matching=False)
    every_2x = run(stressed_trades, n, warmup=warmup, test_bars=test_bars, mp=mp, use_matching=False)
    in_sample = hm.summarise([x["r"] for x in trades if x["i"] < warmup])
    return dict(
        bars=n, warmup=warmup, test_bars=test_bars, candidates=len(trades), in_sample=in_sample,
        matched=matched, matched_2x=matched_2x, every=every, every_2x=every_2x,
        gates_matched=check_gates(matched, matched_2x, gates), gates_every=check_gates(every, every_2x, gates),
    )
