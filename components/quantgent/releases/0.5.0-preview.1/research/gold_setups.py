"""More gold setups, pre-registered (parameters fixed before any result was seen), tested once.

Each setup decides at a bar's close using only closed bars, enters at the next open, and exits by stop,
target or time through walkforward.simulate_trade (stop first when a bar hits both, gap fills, costs).

1 trend_pullback: uptrend = close > EMA200 and EMA50 rising over 10 bars; the bar's low touches EMA20 and
  it closes back above EMA20 as an up bar. Stop 0.25 ATR below that low, target 2R, 24 bars. Mirror for shorts.
2 squeeze_breakout: Yang-Zhang volatility in its lowest third (trailing percentile), close breaks the prior
  20-bar high (low). Stop 1 ATR, target 2R, 24 bars.
3 london_breakout (H1 only): Asian range = 00:00-06:59 UTC; between 07:00 and 10:59 UTC the first close
  above (below) it. Stop at the range middle, target 1.5x the range, exit by 20:00 UTC.
4 rsi2_trend: close > EMA200 and RSI(2) < 10 (long); mirror short (> 90). Stop 2 ATR, target 1R, 10 bars.

Walk-forward, out of sample, the same gates as walkforward.py. Four setups on two timeframes are 8 tests,
so a pass also needs the expectancy interval to clear zero at the Bonferroni level (99.4%).
"""
from __future__ import annotations

import math
from datetime import datetime, timezone

import features as ft
import history_match as hm
import structure as st
import walkforward as wf


def ema(xs, n):
    out, k = [None] * len(xs), 2 / (n + 1)
    for i, x in enumerate(xs):
        out[i] = x if i == 0 else x * k + out[i - 1] * (1 - k)
    return [None if i < n - 1 else v for i, v in enumerate(out)]


def rsi(xs, n=2):
    out, g, l = [None] * len(xs), 0.0, 0.0
    for i in range(1, len(xs)):
        ch = xs[i] - xs[i - 1]
        if i <= n:
            g += max(ch, 0) / n
            l += max(-ch, 0) / n
        else:
            g = (g * (n - 1) + max(ch, 0)) / n
            l = (l * (n - 1) + max(-ch, 0)) / n
        if i >= n:
            out[i] = 100.0 if l == 0 else 100 - 100 / (1 + g / l)
    return out


def _trade(cs, i, side, stop, rr, hold, cost, name):
    entry = cs[i + 1]["o"] if i + 1 < len(cs) else None
    if entry is None:
        return None
    risk = (entry - stop) if side == "long" else (stop - entry)
    if risk <= 0:
        return None
    target = entry + rr * risk if side == "long" else entry - rr * risk
    tr = wf.simulate_trade(cs, i, side, stop, target, hold, cost)
    if tr:
        tr.update(i=i, side=side, setup=name)
    return tr


def setups(cs: list[dict], name: str, granularity: int, cost: float = 0.6) -> list[dict]:
    closes = [c["c"] for c in cs]
    a = st.atr(cs)
    e20, e50, e200 = ema(closes, 20), ema(closes, 50), ema(closes, 200)
    out = []
    if name == "trend_pullback":
        for i in range(210, len(cs) - 1):
            c = cs[i]
            if None in (e20[i], e50[i - 10], e200[i], a[i]):
                continue
            up = c["c"] > e200[i] and e50[i] > e50[i - 10]
            dn = c["c"] < e200[i] and e50[i] < e50[i - 10]
            if up and c["l"] <= e20[i] < c["c"] and c["c"] > c["o"]:
                out.append(_trade(cs, i, "long", c["l"] - 0.25 * a[i], 2.0, 24, cost, name))
            elif dn and c["h"] >= e20[i] > c["c"] and c["c"] < c["o"]:
                out.append(_trade(cs, i, "short", c["h"] + 0.25 * a[i], 2.0, 24, cost, name))
    elif name == "squeeze_breakout":
        pct = ft.trailing_percentile(ft.yang_zhang(cs, 20), 250)
        for i in range(260, len(cs) - 1):
            if pct[i - 1] is None or a[i] is None or pct[i - 1] >= 1 / 3:
                continue
            hi, lo = max(x["h"] for x in cs[i - 20:i]), min(x["l"] for x in cs[i - 20:i])
            if cs[i]["c"] > hi:
                out.append(_trade(cs, i, "long", cs[i]["c"] - a[i], 2.0, 24, cost, name))
            elif cs[i]["c"] < lo:
                out.append(_trade(cs, i, "short", cs[i]["c"] + a[i], 2.0, 24, cost, name))
    elif name == "london_breakout" and granularity == 3600:
        day, rng, done = None, None, False
        for i in range(1, len(cs) - 1):
            t = datetime.fromtimestamp(cs[i]["t"], tz=timezone.utc)
            if t.date() != day:
                day, done = t.date(), False
                asian = [x for x in cs[max(0, i - 30):i + 8] if datetime.fromtimestamp(x["t"], tz=timezone.utc).date() == day
                         and datetime.fromtimestamp(x["t"], tz=timezone.utc).hour < 7]
                rng = (max(x["h"] for x in asian), min(x["l"] for x in asian)) if len(asian) >= 5 else None
            if done or rng is None or not 7 <= t.hour <= 10 or not all(
                    datetime.fromtimestamp(x["t"], tz=timezone.utc).hour >= 0 for x in cs[i:i + 1]):
                continue
            hi, lo = rng
            if t.hour < 7:
                continue
            hold = max(1, 20 - t.hour)
            if cs[i]["c"] > hi:
                out.append(_trade(cs, i, "long", (hi + lo) / 2, 1.5 * (hi - lo) / max(1e-9, cs[i]["c"] - (hi + lo) / 2), hold, cost, name))
                done = True
            elif cs[i]["c"] < lo:
                out.append(_trade(cs, i, "short", (hi + lo) / 2, 1.5 * (hi - lo) / max(1e-9, (hi + lo) / 2 - cs[i]["c"]), hold, cost, name))
                done = True
    elif name == "rsi2_trend":
        r2 = rsi(closes, 2)
        for i in range(210, len(cs) - 1):
            if None in (r2[i], e200[i], a[i]):
                continue
            if closes[i] > e200[i] and r2[i] < 10:
                out.append(_trade(cs, i, "long", closes[i] - 2 * a[i], 1.0, 10, cost, name))
            elif closes[i] < e200[i] and r2[i] > 90:
                out.append(_trade(cs, i, "short", closes[i] + 2 * a[i], 1.0, 10, cost, name))
    return [t for t in out if t]


def evaluate(cs: list[dict], name: str, granularity: int, *, cost: float = 0.6, warmup_share: float = 0.4, n_folds: int = 6,
             tests: int = 8) -> dict:
    trades = setups(cs, name, granularity, cost)
    n = len(cs)
    warmup = int(n * warmup_share)
    test_bars = max(1, math.ceil((n - warmup) / n_folds))
    oos = wf.run(trades, n, warmup=warmup, test_bars=test_bars, use_matching=False)
    stressed = [dict(t, r=t["r_gross"] - 2 * cost / t["risk"]) for t in trades]
    oos2 = wf.run(stressed, n, warmup=warmup, test_bars=test_bars, use_matching=False)
    g = wf.check_gates(oos, oos2)
    rs = [t["r"] for t in oos["trades"]]
    strict = hm.bootstrap_ci(rs, alpha=0.05 / tests, n_boot=4000) if len(rs) > 1 else (float("nan"), float("nan"))
    passed = g["passed"] and strict[0] > 0
    reasons = list(g["reasons"]) + ([] if strict[0] > 0 or not rs else [f"Bonferroni ({tests} tests) interval {strict[0]:+.3f}..{strict[1]:+.3f}R includes zero"])
    return dict(setup=name, granularity=granularity, candidates=len(trades),
                in_sample=hm.summarise([t["r"] for t in trades if t["i"] < warmup]), oos=oos["summary"], oos_2x=oos2["summary"],
                folds=[f["n"] for f in oos["folds"]], fold_r=[round(f["total_r"], 2) for f in oos["folds"]],
                bonferroni_ci=strict, passed=passed, reasons=reasons)
