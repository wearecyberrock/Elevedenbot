"""Part A 1.2: the structure and geometry engine (pure code, no look-ahead).

Input is a list of candles: dicts with t (time), o, h, l, c. Output objects carry
the time they became known, so a backtest can never use a swing before it was
confirmed.

* atr: average true range (Wilder).
* swings: highs and lows that moved at least k x ATR against the prior extreme
  (a zigzag). A swing is "confirmed_at" the candle where the reversal reached k x ATR.
* zones: support and resistance zones made by clustering swing prices that lie
  within width x ATR of each other, with touches, first and last touch and strength.
* trendline: least-squares line through the last swing lows (or highs) with R²,
  slope per candle and how many swings touch it.
"""
from __future__ import annotations


def atr(candles: list[dict], period: int = 14) -> list[float | None]:
    out: list[float | None] = [None] * len(candles)
    trs = []
    for i, c in enumerate(candles):
        prev = candles[i - 1]["c"] if i else c["c"]
        trs.append(max(c["h"] - c["l"], abs(c["h"] - prev), abs(c["l"] - prev)))
        if i + 1 == period:
            out[i] = sum(trs) / period
        elif i + 1 > period:
            out[i] = (out[i - 1] * (period - 1) + trs[-1]) / period
    return out


def swings(candles: list[dict], k: float = 2.0, period: int = 14) -> list[dict]:
    """Zigzag swings that reversed by at least k x ATR. Each has kind, index, price, confirmed_at."""
    a = atr(candles, period)
    out: list[dict] = []
    direction = 0            # 1 looking for a high, -1 for a low
    ext_i = None
    for i, c in enumerate(candles):
        if a[i] is None:
            continue
        if ext_i is None:
            ext_i, direction = i, 1
            continue
        move = k * a[i]
        if direction == 1:
            if c["h"] >= candles[ext_i]["h"]:
                ext_i = i
            elif candles[ext_i]["h"] - c["l"] >= move:
                out.append(dict(kind="high", index=ext_i, t=candles[ext_i]["t"], price=candles[ext_i]["h"], confirmed_at=i))
                ext_i, direction = i, -1
        else:
            if c["l"] <= candles[ext_i]["l"]:
                ext_i = i
            elif c["h"] - candles[ext_i]["l"] >= move:
                out.append(dict(kind="low", index=ext_i, t=candles[ext_i]["t"], price=candles[ext_i]["l"], confirmed_at=i))
                ext_i, direction = i, 1
    return out


def zones(swing_list: list[dict], atr_value: float, width: float = 0.5, min_touches: int = 2) -> list[dict]:
    """Cluster swing prices within width x ATR into zones, strongest first."""
    if atr_value <= 0:
        raise ValueError("atr_value must be positive")
    pts = sorted(swing_list, key=lambda s: s["price"])
    clusters: list[list[dict]] = []
    for s in pts:
        if clusters and s["price"] - clusters[-1][-1]["price"] <= width * atr_value:
            clusters[-1].append(s)
        else:
            clusters.append([s])
    out = []
    for cl in clusters:
        if len(cl) < min_touches:
            continue
        prices = [s["price"] for s in cl]
        highs = sum(1 for s in cl if s["kind"] == "high")
        out.append(dict(low=min(prices), high=max(prices), mid=sum(prices) / len(prices), touches=len(cl),
                        role="resistance" if highs > len(cl) / 2 else "support" if highs < len(cl) / 2 else "flip",
                        first_index=min(s["index"] for s in cl), last_index=max(s["index"] for s in cl),
                        known_at=max(s["confirmed_at"] for s in cl)))
    out.sort(key=lambda z: (z["touches"], z["last_index"]), reverse=True)
    return out


def trendline(swing_list: list[dict], kind: str = "low", last: int = 4, tolerance: float | None = None) -> dict | None:
    """Least-squares line through the last `last` swings of one kind, with R² and touches."""
    pts = [s for s in swing_list if s["kind"] == kind][-last:]
    if len(pts) < 2:
        return None
    xs = [s["index"] for s in pts]
    ys = [s["price"] for s in pts]
    n = len(pts)
    mx, my = sum(xs) / n, sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    if sxx == 0:
        return None
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sxx
    icpt = my - slope * mx
    ss_tot = sum((y - my) ** 2 for y in ys)
    ss_res = sum((y - (icpt + slope * x)) ** 2 for x, y in zip(xs, ys))
    r2 = 1.0 if ss_tot == 0 else max(0.0, 1 - ss_res / ss_tot)
    tol = tolerance if tolerance is not None else (max(ys) - min(ys)) * 0.05 or 1e-9
    touches = sum(1 for x, y in zip(xs, ys) if abs(y - (icpt + slope * x)) <= tol)
    return dict(kind=kind, slope=slope, intercept=icpt, r2=round(r2, 4), touches=touches,
                from_index=xs[0], to_index=xs[-1], known_at=max(s["confirmed_at"] for s in pts))
