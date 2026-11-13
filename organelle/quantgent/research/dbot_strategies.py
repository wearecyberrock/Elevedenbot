"""Part B: entry rules from the Deriv bot repositories, as strategies that can be backtested.

Each rule below was read from the decompiled bot files (dbot_xml.py) and rewritten
here from scratch as a pure function of the tick history. No code was copied from
the bots and nothing in a bot file is executed. Only the ENTRY rule is kept: every
bot's stake and recovery logic is dropped, and stakes come from
synthetic_risk.stake_for() instead. Martingale and other stake-raising recoveries
are rejected, not adapted (see BOTS_REPORT.md).

Contract model (Deriv Rise/Fall on ticks, as the live proposal states it):
* the rule sees ticks 0..i and decides at tick i;
* the entry spot is the next tick (i+1) and the exit spot is `duration` ticks later;
* CALL wins only if exit > entry, PUT only if exit < entry: a tie loses;
* one contract at a time, so the next decision is at the exit tick.

Win rates come with Wilson intervals and a one-sided test against the break-even
win rate implied by the payout. With many rules tested, p-values are Holm-adjusted.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Callable

import synthetic_risk as sr

# -- causal indicator arrays (value at i uses prices 0..i) ---------------------


def sma(p: list[float], n: int) -> list[float | None]:
    out: list[float | None] = [None] * len(p)
    s = 0.0
    for i, x in enumerate(p):
        s += x
        if i >= n:
            s -= p[i - n]
        if i >= n - 1:
            out[i] = s / n
    return out


def ema(p: list[float], n: int) -> list[float | None]:
    out: list[float | None] = [None] * len(p)
    k = 2 / (n + 1)
    for i, x in enumerate(p):
        if i == n - 1:
            out[i] = sum(p[:n]) / n
        elif i >= n:
            out[i] = x * k + out[i - 1] * (1 - k)
    return out


def ema_of(values: list[float | None], n: int) -> list[float | None]:
    """EMA over a series that starts with Nones."""
    out: list[float | None] = [None] * len(values)
    start = next((i for i, v in enumerate(values) if v is not None), None)
    if start is None:
        return out
    seg = ema([v for v in values[start:]], n)            # type: ignore[misc]
    out[start:] = seg
    return out


def wma(p: list[float], n: int) -> list[float | None]:
    w = list(range(1, n + 1))
    den = sum(w)
    return [None if i < n - 1 else sum(a * b for a, b in zip(p[i - n + 1:i + 1], w)) / den for i in range(len(p))]


def rsi(p: list[float], n: int = 14) -> list[float | None]:
    """Wilder's RSI."""
    out: list[float | None] = [None] * len(p)
    gain = loss = 0.0
    for i in range(1, len(p)):
        ch = p[i] - p[i - 1]
        g, l = max(ch, 0.0), max(-ch, 0.0)
        if i <= n:
            gain += g / n
            loss += l / n
        else:
            gain = (gain * (n - 1) + g) / n
            loss = (loss * (n - 1) + l) / n
        if i >= n:
            out[i] = 100.0 if loss == 0 else 100 - 100 / (1 + gain / loss)
    return out


def bollinger(p: list[float], n: int = 20, k: float = 2.0) -> tuple[list, list, list]:
    mid = sma(p, n)
    up: list[float | None] = [None] * len(p)
    lo: list[float | None] = [None] * len(p)
    for i in range(n - 1, len(p)):
        w = p[i - n + 1:i + 1]
        sd = math.sqrt(sum((x - mid[i]) ** 2 for x in w) / n)
        up[i], lo[i] = mid[i] + k * sd, mid[i] - k * sd
    return up, mid, lo


def macd(p: list[float], fast: int, slow: int, signal: int) -> tuple[list, list]:
    f, s = ema(p, fast), ema(p, slow)
    line = [None if a is None or b is None else a - b for a, b in zip(f, s)]
    return line, ema_of(line, signal)


def last_digit(price: float, decimals: int = 3) -> int:
    return int(round(price * 10 ** decimals)) % 10


# -- strategies ---------------------------------------------------------------
Rule = Callable[[int], "str | None"]


@dataclass(frozen=True)
class Strategy:
    key: str
    title: str
    sources: tuple[str, ...]
    duration: int                               # ticks
    rule_text: str
    build: Callable[[list[float], list[int]], Rule]


def _always(direction):
    return lambda p, t: (lambda i: direction)


def _streak(n, follow=True):
    def build(p, t):
        def rule(i):
            if i < n:
                return None
            ups = all(p[i - j] > p[i - j - 1] for j in range(n))
            downs = all(p[i - j] < p[i - j - 1] for j in range(n))
            if ups:
                return "CALL" if follow else "PUT"
            if downs:
                return "PUT" if follow else "CALL"
            return None
        return rule
    return build


def _extreme_fade(period):
    def build(p, t):
        def rule(i):
            if i < period:
                return None
            w = p[i - period + 1:i + 1]
            if p[i] == max(w):
                return "PUT"
            if p[i] == min(w):
                return "CALL"
            return None
        return rule
    return build


def _lookback(k):
    def build(p, t):
        return lambda i: None if i < k else "CALL" if p[i - k] < p[i] else "PUT" if p[i - k] > p[i] else None
    return build


def _sma_follow(n):
    def build(p, t):
        m = sma(p, n)
        return lambda i: None if m[i] is None else "CALL" if p[i] > m[i] else "PUT" if p[i] < m[i] else None
    return build


def _rsi_sma(rn, fast, slow, hi=65, lo=30):
    def build(p, t):
        r, a, b = rsi(p, rn), sma(p, fast), sma(p, slow)

        def rule(i):
            if r[i] is None or a[i] is None or b[i] is None:
                return None
            if r[i] > hi and p[i] > a[i] > b[i]:
                return "CALL"
            if r[i] < lo and p[i] < a[i] < b[i]:
                return "PUT"
            return None
        return rule
    return build


def _bb_revert(n=20, k=2.0):
    def build(p, t):
        up, _, lo = bollinger(p, n, k)
        return lambda i: None if up[i] is None else "PUT" if p[i] >= up[i] else "CALL" if p[i] <= lo[i] else None
    return build


def _macd_sign(fast, slow, sig):
    def build(p, t):
        line, signal = macd(p, fast, slow, sig)
        return lambda i: None if signal[i] is None else "CALL" if line[i] > signal[i] else "PUT" if line[i] < signal[i] else None
    return build


def _wma_sma_cross(wn=14, sn=10):
    def build(p, t):
        w, s = wma(p, wn), sma(p, sn)

        def rule(i):
            if i < 1 or None in (w[i], s[i], w[i - 1], s[i - 1]):
                return None
            if w[i - 1] < s[i - 1] and w[i] > s[i]:
                return "CALL"
            if w[i - 1] > s[i - 1] and w[i] < s[i]:
                return "PUT"
            return None
        return rule
    return build


def _tick_majority(n=5):
    def build(p, t):
        def rule(i):
            if i < n:
                return None
            up = sum(1 for j in range(i - n + 1, i + 1) if p[j] > p[j - 1])
            down = n - up
            return "CALL" if up > down else "PUT" if down > up else None
        return rule
    return build


_PARITY = {"22222": "CALL", "11111": "PUT", "12121": "CALL", "21212": "PUT",
           "22122": "PUT", "11211": "CALL", "11122": "PUT", "22211": "CALL"}


def _digit_parity(p, t):
    """Last five digits as even(2)/odd(1), newest first, matched against the bots' pattern table."""
    def rule(i):
        if i < 4:
            return None
        code = "".join("2" if last_digit(p[i - j]) % 2 == 0 else "1" for j in range(5))
        return _PARITY.get(code)
    return rule


def _clock(p, t):
    def rule(i):
        s = t[i] % 60
        return "PUT" if s < 2 else "CALL" if 28 < s < 32 else None
    return rule


def _candle_colour(seconds=60):
    def build(p, t):
        def rule(i):
            if i < 1 or t[i] // seconds == t[i - 1] // seconds:
                return None                               # act once, on the first tick of a new candle
            prev = t[i - 1] // seconds
            j = i - 1
            while j > 0 and t[j - 1] // seconds == prev:
                j -= 1
            o, c = p[j], p[i - 1]
            return "CALL" if c > o else "PUT" if c < o else None
        return rule
    return build


def _binogator(p, t):
    """A falling run after a peak, then a tick back above the run's middle: buy the reversal (and the mirror)."""
    def rule(i):
        if i < 4:
            return None
        t2, t3, t4, t5 = p[i - 1], p[i - 2], p[i - 3], p[i - 4]
        if t2 < t3 < t4 and t4 > t5:
            return "CALL" if p[i] > t3 else None
        if t2 > t3 > t4 and t4 < t5:
            return "PUT" if p[i] < t3 else None
        return None
    return rule


def _candle_sma2(seconds=60):
    def build(p, t):
        def rule(i):
            cur = t[i] // seconds
            j = i
            while j > 0 and t[j - 1] // seconds == cur:
                j -= 1
            if j == 0:
                return None
            prev_close = p[j - 1]                           # close of the last finished candle
            m = (prev_close + p[i]) / 2                     # SMA(2) of closes, the forming candle's close is the tick
            return "CALL" if p[i] > m else "PUT" if p[i] < m else None
        return rule
    return build


def _bb_mid_streak(n=20, run=6):
    def build(p, t):
        _, mid, _ = bollinger(p, n, 2.0)

        def rule(i):
            if i < run or mid[i - run + 1] is None:
                return None
            w = range(i - run + 1, i + 1)
            if all(p[j] > mid[i] for j in w) or all(p[j] < mid[i] for j in w):
                first, last = p[i - run + 1], p[i]
                return "PUT" if first > last else "CALL" if first < last else None
            return None
        return rule
    return build


def _premium_nest(p, t):
    s50, s40, s12, s5 = sma(p, 50), sma(p, 40), sma(p, 12), sma(p, 5)
    r10, r3 = rsi(p, 10), rsi(p, 3)

    def rule(i):
        if None in (s50[i], r10[i]):
            return None
        if s40[i] > s50[i]:
            if s5[i] > s12[i]:
                return "CALL" if r3[i] > r10[i] else None
            return "PUT" if r3[i] > 85 else None
        if s40[i] < s50[i]:
            if s5[i] < s12[i]:
                return "PUT" if r3[i] < r10[i] else None
            return "CALL" if r3[i] < 15 else None
        return None
    return rule


STRATEGIES: tuple[Strategy, ...] = (
    Strategy("always_call", "Buy Rise on every contract", (
        "free-dbots/BULL-MARKET-AUTO-BOT TRADER.XML", "free-dbots/Tick-Pip Rf.xml",
        "free-dbots/Exponential Strategy Bot 2.0.xml (both branches buy CALL)",
        "free-dbots/MPSU-SMART UP-DOWN AUTO-BOT.XML (Rise Equal either way)",
        "free-dbots/Insync_Equals BinaryBot.xml (Rise Equal on either cross)"), 5,
        "no signal: CALL every time (the control every rule must beat)", _always("CALL")),
    Strategy("always_put", "Buy Fall on every contract", (
        "free-dbots/Volatility-Index-Techinical-Analysis-premium-bot.xml (all four branches buy PUT)",
        "free-dbots/BEAR-MARKET-AUTO-BOT-TRADER.XML"), 10, "no signal: PUT every time", _always("PUT")),
    Strategy("binogator_reversal", "Reversal after a three-tick run", ("deriv-bots-xml/Binogator Scuba v22.0.29.xml",), 10,
        "two falling ticks after a peak, then a tick above the middle one -> CALL; the mirror -> PUT", _binogator),
    Strategy("candle_sma2", "Tick against the 2-candle average of 1-minute closes", ("free-dbots/Bonus Bot2.xml",), 5,
        "tick > SMA(2) of 1-minute closes -> CALL, below -> PUT", _candle_sma2(60)),
    Strategy("bb_mid_streak", "Six ticks on one side of the Bollinger middle, fade the drift", (
        "free-dbots/RF CONTIGENCY B-BOT 1.0.xml",), 1,
        "6 ticks all above (or all below) the BB(20) middle: drifted down -> CALL, drifted up -> PUT", _bb_mid_streak(20, 6)),
    Strategy("premium_sma_rsi", "Nested averages and RSI", ("free-dbots/binary-bot Premium Rise_Fall .xml",), 7,
        "SMA40 > SMA50 and SMA5 > SMA12 and RSI3 > RSI10 -> CALL (else RSI3 > 85 -> PUT); mirror for the downtrend",
        _premium_nest),
    Strategy("streak3_follow", "Three ticks the same way, follow them", (
        "free-dbots/TIC-TAC RF V2.0.xml", "free-dbots/24-MKZ RF PREMIUM BOT.xml", "free-dbots/RF-MARBLE B-BOT.xml"), 2,
        "3 rising ticks -> CALL, 3 falling -> PUT", _streak(3, True)),
    Strategy("streak3_fade", "Three ticks the same way, fade them", ("free-dbots/Atrium Binary Deriv Bot.xml (inverse rule)",), 5,
        "3 rising ticks -> PUT, 3 falling -> CALL", _streak(3, False)),
    Strategy("extreme_fade", "Fade a new 20-tick high or low ('worm head')", (
        "free-dbots/Rf-Hi-Lo DBot.xml", "free-dbots/Atrium Binary Deriv Bot.xml"), 8,
        "tick is the 20-tick high -> PUT, the 20-tick low -> CALL", _extreme_fade(20)),
    Strategy("lookback10", "Price above where it was 10 ticks ago", (
        "free-dbots/Flex Period Bot - Short to Longer - by DailyPro.xml",
        "free-dbots/Flex Period Bot - Long to Shorter  - by DailyPro.xml",
        "free-dbots/Flex Period Bot - Short & Long Repeated Turn - by DailyPro.xml"), 3,
        "tick > tick 10 back -> CALL, below -> PUT (the bots change the lookback after losses; not kept)", _lookback(10)),
    Strategy("sma3_follow", "Price above its 3-tick average", (
        "free-dbots/House of Rise_Fall Auto_Bots.xml", "free-dbots/Mavic-Air-RF Vix Bot.xml"), 7,
        "tick > SMA(3) -> CALL, below -> PUT", _sma_follow(3)),
    Strategy("rsi_sma_trend", "RSI and two averages agree", (
        "free-dbots/RF_Market-Monitor.xml", "free-dbots/Stoch and RSI Bot.xml"), 5,
        "RSI(14) > 65 and tick > SMA(30) > SMA(70) -> CALL; RSI < 30 and tick < SMA(30) < SMA(70) -> PUT",
        _rsi_sma(14, 30, 70)),
    Strategy("rsi_sma_sensei", "RSI and two short averages agree (50-tick hold)", ("free-dbots/SENSEI-RF-BINARYBOT.xml",), 50,
        "RSI(14) > 65 and tick > SMA(14) > SMA(21) -> CALL; mirror -> PUT", _rsi_sma(14, 14, 21)),
    Strategy("bb_revert", "Fade the Bollinger bands", ("free-dbots/Pulse-up-down-AutoBot.xml",), 5,
        "tick >= upper BB(20, 2) -> PUT, <= lower -> CALL (the bot buys Rise/Fall Equal; tested as Rise/Fall)",
        _bb_revert(20, 2.0)),
    Strategy("macd_12_26_9", "MACD above its signal line", ("free-dbots/Bot Sniper.xml",), 5,
        "MACD(12,26) > signal(9) -> CALL, below -> PUT (the bot reads the oldest MACD value, which looks like a "
        "bug; the latest is used here)", _macd_sign(12, 26, 9)),
    Strategy("macd_3_5_5", "Fast MACD above its signal line", ("free-dbots/Price_Rover RF Strategy.xml",), 7,
        "MACD(3,5) > signal(5) -> CALL, below -> PUT", _macd_sign(3, 5, 5)),
    Strategy("wma_sma_cross", "Weighted average crosses the simple average", (
        "free-dbots/RF-ARRAY-autobot.xml",), 3,
        "WMA(14) crosses above SMA(10) -> CALL, below -> PUT", _wma_sma_cross(14, 10)),
    Strategy("tick_majority5", "Most of the last 5 ticks went one way", ("free-dbots/RF Black_Out 1.0 Deriv DBot.xml",), 5,
        "more up-ticks than down-ticks in the last 5 -> CALL, more down -> PUT", _tick_majority(5)),
    Strategy("digit_parity", "Even/odd pattern of the last five digits", (
        "free-dbots/RF-Compressor Signal Bot V1.0.1.xml", "free-dbots/Russ Cobetckar Deriv Bot.xml"), 5,
        "eight even/odd patterns of the last 5 digits mapped to CALL or PUT", _digit_parity),
    Strategy("clock_rule", "Second of the minute", ("free-dbots/Bonus- intel-RF-auto-bot (1).xml",), 5,
        "seconds 0-1 of the minute -> PUT, seconds 29-31 -> CALL", _clock),
    Strategy("candle_colour", "Follow the colour of the last 1-minute candle", (
        "free-dbots/RF Heist B-Bot.xml", "ddbot/.../examples/random/green_or_red_on_new_candle.xml"), 55,
        "on the first tick of a new minute: last candle green -> CALL, red -> PUT", _candle_colour(60)),
)


# -- backtest -----------------------------------------------------------------
def backtest(prices: list[float], times: list[int], strategy: Strategy, *, duration: int | None = None) -> list[dict]:
    """Non-overlapping contracts: decide at i, entry spot i+1, exit spot i+1+duration."""
    n = duration or strategy.duration
    rule = strategy.build(prices, times)
    out, i = [], 0
    last = len(prices) - n - 2
    while i <= last:
        side = rule(i)
        if side is None:
            i += 1
            continue
        e, x = i + 1, i + 1 + n
        move = prices[x] - prices[e]
        win = move > 0 if side == "CALL" else move < 0
        out.append(dict(i=i, t=times[i], side=side, win=win, tie=move == 0))
        i = x
    return out


def binom_sf(k: int, n: int, p: float) -> float:
    """P(X >= k) for X ~ Binomial(n, p), via a normal approximation with continuity correction
    for large n and exact summation (in log space) for small n."""
    if k <= 0:
        return 1.0
    if n <= 2000:
        lp, lq = math.log(p), math.log1p(-p)
        terms = [math.lgamma(n + 1) - math.lgamma(j + 1) - math.lgamma(n - j + 1) + j * lp + (n - j) * lq for j in range(k, n + 1)]
        m = max(terms)
        return min(1.0, math.exp(m) * sum(math.exp(x - m) for x in terms))
    mu, sd = n * p, math.sqrt(n * p * (1 - p))
    z = (k - 0.5 - mu) / sd
    return 0.5 * math.erfc(z / math.sqrt(2))


def holm(pvalues: dict[str, float]) -> dict[str, float]:
    items = sorted(pvalues.items(), key=lambda kv: kv[1])
    m, out, running = len(items), {}, 0.0
    for rank, (k, p) in enumerate(items):
        running = max(running, min(1.0, (m - rank) * p))
        out[k] = running
    return out


def evaluate(prices: list[float], times: list[int], strategy: Strategy, *, payout_ratio: float,
             start_balance: float = 20.0, base_fraction: float = 0.005, sessions: int = 100, paths: int = 2000,
             seed: int = 7) -> dict:
    from history_match import wilson
    trades = backtest(prices, times, strategy)
    n = len(trades)
    wins = sum(t["win"] for t in trades)
    ties = sum(t["tie"] for t in trades)
    breakeven = 1 / (1 + payout_ratio)
    half = n // 2
    p1 = sum(t["win"] for t in trades[:half]) / half if half else None
    p2 = sum(t["win"] for t in trades[half:]) / (n - half) if n - half else None
    res = dict(key=strategy.key, title=strategy.title, duration=strategy.duration, contracts=n, wins=wins, ties=ties,
               win_rate=wins / n if n else None, win_rate_ci=wilson(wins, n) if n else None,
               first_half=p1, second_half=p2, breakeven=breakeven,
               p_value_vs_breakeven=binom_sf(wins, n, breakeven) if n else None)
    if n:
        p = min(max(wins / n, 1e-6), 1 - 1e-6)
        res["ev_per_unit"] = sr.expected_value(p, payout_ratio)
        res["ev_per_unit_ci"] = tuple(sr.expected_value(min(max(x, 1e-6), 1 - 1e-6), payout_ratio) for x in res["win_rate_ci"])
        sim = sr.simulate(start_balance=start_balance, win_prob=p, payout_ratio=payout_ratio, base_fraction=base_fraction,
                          sessions=sessions, paths=paths, seed=seed)
        res["simulation"] = dict(start=start_balance, sessions=sessions, paths=paths, ruin_probability=sim.ruin_probability,
                                 median_final=sim.median_final, worst_5pct_final=sim.worst_5pct_final,
                                 best_5pct_final=sim.best_5pct_final, stopped=sim.stopped,
                                 mean_contracts_per_session=sim.mean_contracts_per_session)
    return res
