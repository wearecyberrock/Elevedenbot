"""Part A 1.3: feature engineering (pure code, point-in-time, no look-ahead).

Every feature at bar i uses candles 0..i only (the bar has closed). A test checks
this directly: features computed on a prefix equal features computed on the full
history for the same bars.

Volatility estimators (per bar, not annualised; window n):
* realised: sample standard deviation of close-to-close log returns;
* Parkinson (1980): sqrt( mean( ln(H/L)^2 ) / (4 ln 2) );
* Garman-Klass (1980): sqrt( mean( 0.5 ln(H/L)^2 - (2 ln 2 - 1) ln(C/O)^2 ) );
* Yang-Zhang (2000): sqrt( s_overnight^2 + k s_open-close^2 + (1-k) s_RS^2 ),
  k = 0.34 / (1.34 + (n+1)/(n-1)), with the Rogers-Satchell term
  ln(H/C) ln(H/O) + ln(L/C) ln(L/O). "Overnight" is the gap from the previous close
  to this open, which matters for gold around the daily break and weekends.

Volatility regime: the trailing percentile of today's Yang-Zhang volatility among
the previous `regime_lookback` values: low (< 1/3), normal, high (> 2/3). Trailing
ranks need no fitted model, so nothing is learnt from the future.

Higher moments: rolling sample skewness and excess kurtosis of log returns.

Structure (from structure.py, using only swings confirmed by bar i):
* distance from the close to the nearest support zone below and resistance zone
  above, in ATRs, and those zones' touch counts;
* distance to the rising trendline through recent swing lows (and the falling one
  through swing highs), in ATRs, with its R² and slope per bar in ATRs.

Momentum: 5- and 20-bar log returns divided by realised volatility (a z-score).

Confluence: separate long and short scores, each a count of independent agreeing
conditions (0-5), defined in confluence().
"""
from __future__ import annotations

import math

import structure as st

FEATURE_NAMES = (
    "rv", "parkinson", "garman_klass", "yang_zhang", "vol_pct", "skew", "kurt",
    "d_support", "d_resistance", "support_touches", "resistance_touches",
    "d_tl_low", "tl_low_r2", "tl_low_slope", "d_tl_high", "tl_high_r2", "tl_high_slope",
    "mom5", "mom20", "conf_long", "conf_short",
)


def _mean(xs):
    return sum(xs) / len(xs)


def _var(xs):
    m = _mean(xs)
    return sum((x - m) ** 2 for x in xs) / (len(xs) - 1)


def log_returns(candles: list[dict]) -> list[float | None]:
    return [None] + [math.log(b["c"] / a["c"]) for a, b in zip(candles, candles[1:])]


def realised_vol(candles: list[dict], n: int = 20) -> list[float | None]:
    r = log_returns(candles)
    return [None if i < n else math.sqrt(_var(r[i - n + 1:i + 1])) for i in range(len(candles))]


def parkinson(candles: list[dict], n: int = 20) -> list[float | None]:
    hl = [math.log(c["h"] / c["l"]) ** 2 for c in candles]
    k = 1 / (4 * math.log(2))
    return [None if i < n - 1 else math.sqrt(k * _mean(hl[i - n + 1:i + 1])) for i in range(len(candles))]


def garman_klass(candles: list[dict], n: int = 20) -> list[float | None]:
    term = [0.5 * math.log(c["h"] / c["l"]) ** 2 - (2 * math.log(2) - 1) * math.log(c["c"] / c["o"]) ** 2
            for c in candles]
    return [None if i < n - 1 else math.sqrt(max(0.0, _mean(term[i - n + 1:i + 1]))) for i in range(len(candles))]


def yang_zhang(candles: list[dict], n: int = 20) -> list[float | None]:
    out: list[float | None] = [None] * len(candles)
    k = 0.34 / (1.34 + (n + 1) / (n - 1))
    on = [None] + [math.log(b["o"] / a["c"]) for a, b in zip(candles, candles[1:])]
    oc = [math.log(c["c"] / c["o"]) for c in candles]
    rs = [math.log(c["h"] / c["c"]) * math.log(c["h"] / c["o"]) + math.log(c["l"] / c["c"]) * math.log(c["l"] / c["o"])
          for c in candles]
    for i in range(n, len(candles)):
        w = slice(i - n + 1, i + 1)
        out[i] = math.sqrt(max(0.0, _var(on[w]) + k * _var(oc[w]) + (1 - k) * _mean(rs[w])))
    return out


def trailing_percentile(xs: list[float | None], lookback: int = 250) -> list[float | None]:
    """Share of the previous `lookback` values strictly below x[i] (ties count half)."""
    out: list[float | None] = [None] * len(xs)
    for i, x in enumerate(xs):
        if x is None:
            continue
        hist = [v for v in xs[max(0, i - lookback):i] if v is not None]
        if len(hist) >= max(20, lookback // 5):
            below = sum(1 for v in hist if v < x) + 0.5 * sum(1 for v in hist if v == x)
            out[i] = below / len(hist)
    return out


def regime(pct: float | None) -> str | None:
    if pct is None:
        return None
    return "low" if pct < 1 / 3 else "high" if pct > 2 / 3 else "normal"


def rolling_moments(candles: list[dict], n: int = 50) -> tuple[list, list]:
    """Rolling sample skewness and excess kurtosis of log returns."""
    r = log_returns(candles)
    sk: list[float | None] = [None] * len(candles)
    ku: list[float | None] = [None] * len(candles)
    for i in range(n, len(candles)):
        w = r[i - n + 1:i + 1]
        m = _mean(w)
        s2 = sum((x - m) ** 2 for x in w) / n
        if s2 <= 0:
            continue
        sk[i] = (sum((x - m) ** 3 for x in w) / n) / s2 ** 1.5
        ku[i] = (sum((x - m) ** 4 for x in w) / n) / s2 ** 2 - 3
    return sk, ku


def structure_at(candles: list[dict], i: int, swing_list: list[dict], atr_i: float, *, max_swings: int = 40,
                 zone_width: float = 0.5, min_touches: int = 2) -> dict:
    """Zones and trendlines known at bar i (swings confirmed at or before i)."""
    known = [s for s in swing_list if s["confirmed_at"] <= i][-max_swings:]
    close = candles[i]["c"]
    out = dict(d_support=None, d_resistance=None, support_touches=0, resistance_touches=0, support=None,
               resistance=None, d_tl_low=None, tl_low_r2=None, tl_low_slope=None, d_tl_high=None,
               tl_high_r2=None, tl_high_slope=None)
    if not known or not atr_i:
        return out
    zs = st.zones(known, atr_i, width=zone_width, min_touches=min_touches)
    # support: the highest zone that starts below the close; resistance: the lowest that ends above it.
    # A close inside a zone is at distance 0 from it.
    sup = max((z for z in zs if z["low"] < close), key=lambda z: z["high"], default=None)
    res = min((z for z in zs if z["high"] > close), key=lambda z: z["low"], default=None)
    if sup:
        out.update(d_support=max(0.0, close - sup["high"]) / atr_i, support_touches=sup["touches"], support=sup)
    if res:
        out.update(d_resistance=max(0.0, res["low"] - close) / atr_i, resistance_touches=res["touches"], resistance=res)
    for kind, key in (("low", "tl_low"), ("high", "tl_high")):
        tl = st.trendline(known, kind, last=4, tolerance=0.5 * atr_i)
        if tl:
            line = tl["intercept"] + tl["slope"] * i
            out[f"d_{key}"] = (close - line) / atr_i
            out[f"{key}_r2"] = tl["r2"]
            out[f"{key}_slope"] = tl["slope"] / atr_i
    return out


def confluence(f: dict, *, near: float = 1.0, min_touches: int = 3, r2: float = 0.7, room: float = 2.0) -> tuple[int, int]:
    """Long and short confluence: how many independent conditions agree (each 0-5).

    Long:  1 near support (<= near ATR above it);
           2 that support was touched >= min_touches times;
           3 a rising, well-fitted (R² >= r2) swing-low trendline within `near` ATR;
           4 room to run: no resistance within `room` ATR;
           5 20-bar momentum stretched down (z <= -1), so the bounce is against an extended move.
    Short: the mirror image at resistance, with a falling swing-high trendline.
    """
    def side(d_near, touches, d_far, d_tl, tl_r2, tl_slope, sign, mom):
        return sum([d_near is not None and d_near <= near,
                    d_near is not None and d_near <= 2 * near and touches >= min_touches,
                    tl_r2 is not None and tl_r2 >= r2 and sign * (tl_slope or 0) > 0 and abs(d_tl) <= near,
                    d_far is None or d_far >= room,
                    mom is not None and sign * mom <= -1])
    lo = side(f["d_support"], f["support_touches"], f["d_resistance"], f["d_tl_low"], f["tl_low_r2"],
              f["tl_low_slope"], 1, f["mom20"])
    hi = side(f["d_resistance"], f["resistance_touches"], f["d_support"], f["d_tl_high"], f["tl_high_r2"],
              f["tl_high_slope"], -1, f["mom20"])
    return lo, hi


def build(candles: list[dict], *, vol_n: int = 20, moment_n: int = 50, regime_lookback: int = 250,
          swing_k: float = 2.0, atr_period: int = 14) -> list[dict]:
    """One feature dict per bar (None where there is not yet enough history)."""
    atr = st.atr(candles, atr_period)
    sw = st.swings(candles, k=swing_k, period=atr_period)
    rv = realised_vol(candles, vol_n)
    pk, gk, yz = parkinson(candles, vol_n), garman_klass(candles, vol_n), yang_zhang(candles, vol_n)
    pct = trailing_percentile(yz, regime_lookback)
    sk, ku = rolling_moments(candles, moment_n)
    out = []
    for i, c in enumerate(candles):
        f = dict(i=i, t=c["t"], close=c["c"], atr=atr[i], rv=rv[i], parkinson=pk[i], garman_klass=gk[i],
                 yang_zhang=yz[i], vol_pct=pct[i], regime=regime(pct[i]), skew=sk[i], kurt=ku[i])
        f["mom5"] = math.log(c["c"] / candles[i - 5]["c"]) / (rv[i] * math.sqrt(5)) if i >= 5 and rv[i] else None
        f["mom20"] = math.log(c["c"] / candles[i - 20]["c"]) / (rv[i] * math.sqrt(20)) if i >= 20 and rv[i] else None
        s = structure_at(candles, i, sw, atr[i]) if atr[i] else structure_at(candles, i, [], 0)
        f.update(s)
        f["conf_long"], f["conf_short"] = confluence(f)
        out.append(f)
    return out


def vector(f: dict, names: tuple[str, ...]) -> list[float] | None:
    """A numeric feature vector, or None if any feature is missing at this bar."""
    v = [f.get(n) for n in names]
    return None if any(x is None for x in v) else [float(x) for x in v]
