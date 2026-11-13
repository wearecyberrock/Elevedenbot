"""Part A 1.4: statistical history matching (pure code, seeded, no look-ahead).

Given the feature vector of the setup in front of us and a library of past setups
whose outcomes are already known (their exit happened before now), find the most
similar past setups and say honestly what they did:

* distance: Mahalanobis, using the covariance of the library itself (with a small
  ridge so it always inverts). With identity covariance it is plain standardised
  Euclidean distance.
* a minimum sample size: fewer than `min_samples` neighbours means "not enough
  history", never a guess.
* outcomes in R-multiples (profit divided by the planned risk, after costs):
  expectancy with a bootstrap confidence interval, win rate with a Wilson interval,
  profit factor, the worst drawdown of the sequence in R, and the R distribution.

Everything is deterministic for a given seed. Standard library only.
"""
from __future__ import annotations

import math
import random


# -- linear algebra (small dense matrices) -----------------------------------
def mean_vector(rows: list[list[float]]) -> list[float]:
    n = len(rows)
    return [sum(r[j] for r in rows) / n for j in range(len(rows[0]))]


def covariance(rows: list[list[float]], ridge: float = 1e-6) -> list[list[float]]:
    m = mean_vector(rows)
    d, n = len(m), len(rows)
    cov = [[0.0] * d for _ in range(d)]
    for r in rows:
        dev = [r[j] - m[j] for j in range(d)]
        for a in range(d):
            for b in range(a, d):
                cov[a][b] += dev[a] * dev[b]
    for a in range(d):
        for b in range(a, d):
            cov[a][b] /= max(1, n - 1)
            cov[b][a] = cov[a][b]
    scale = max(1e-12, sum(cov[j][j] for j in range(d)) / d)
    for j in range(d):
        cov[j][j] += ridge * scale
    return cov


def invert(mat: list[list[float]]) -> list[list[float]]:
    """Gauss-Jordan with partial pivoting."""
    n = len(mat)
    a = [row[:] + [1.0 if i == j else 0.0 for j in range(n)] for i, row in enumerate(mat)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(a[r][col]))
        if abs(a[piv][col]) < 1e-15:
            raise ValueError("singular matrix")
        a[col], a[piv] = a[piv], a[col]
        p = a[col][col]
        a[col] = [x / p for x in a[col]]
        for r in range(n):
            if r != col and a[r][col]:
                f = a[r][col]
                a[r] = [x - f * y for x, y in zip(a[r], a[col])]
    return [row[n:] for row in a]


class Metric:
    """Mahalanobis distance fitted on a library of vectors (fit uses the library only)."""

    def __init__(self, rows: list[list[float]], ridge: float = 1e-3, diagonal: bool = False):
        if len(rows) < 2:
            raise ValueError("need at least two rows")
        self.mean = mean_vector(rows)
        cov = covariance(rows, ridge)
        if diagonal:
            cov = [[cov[i][j] if i == j else 0.0 for j in range(len(cov))] for i in range(len(cov))]
        self.inv = invert(cov)

    def distance(self, x: list[float], y: list[float]) -> float:
        d = [a - b for a, b in zip(x, y)]
        q = sum(d[i] * sum(self.inv[i][j] * d[j] for j in range(len(d))) for i in range(len(d)))
        return math.sqrt(max(0.0, q))


# -- statistics ----------------------------------------------------------------
def wilson(wins: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return (0.0, 1.0)
    p = wins / n
    den = 1 + z * z / n
    mid = (p + z * z / (2 * n)) / den
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den
    return (max(0.0, mid - half), min(1.0, mid + half))


def bootstrap_ci(values: list[float], *, stat=None, n_boot: int = 2000, alpha: float = 0.05,
                 seed: int = 11) -> tuple[float, float]:
    """Percentile bootstrap interval for `stat` (default: the mean)."""
    if not values:
        return (float("nan"), float("nan"))
    stat = stat or (lambda xs: sum(xs) / len(xs))
    rng = random.Random(seed)
    n = len(values)
    boots = sorted(stat([values[rng.randrange(n)] for _ in range(n)]) for _ in range(n_boot))
    lo = boots[int(alpha / 2 * n_boot)]
    hi = boots[min(n_boot - 1, int((1 - alpha / 2) * n_boot))]
    return (lo, hi)


def max_drawdown(rs: list[float]) -> float:
    """Largest peak-to-trough fall of the cumulative R curve (a positive number of R)."""
    peak = cum = dd = 0.0
    for r in rs:
        cum += r
        peak = max(peak, cum)
        dd = max(dd, peak - cum)
    return dd


def quantile(xs: list[float], q: float) -> float:
    s = sorted(xs)
    if not s:
        return float("nan")
    pos = q * (len(s) - 1)
    lo = int(math.floor(pos))
    hi = min(len(s) - 1, lo + 1)
    return s[lo] + (s[hi] - s[lo]) * (pos - lo)


def summarise(rs: list[float], *, seed: int = 11, n_boot: int = 2000) -> dict:
    """Expectancy (with bootstrap CI), win rate (Wilson CI), PF, drawdown and R distribution."""
    n = len(rs)
    if n == 0:
        return dict(n=0)
    wins = sum(1 for r in rs if r > 0)
    gross_win = sum(r for r in rs if r > 0)
    gross_loss = -sum(r for r in rs if r < 0)
    mean = sum(rs) / n
    sd = math.sqrt(sum((r - mean) ** 2 for r in rs) / (n - 1)) if n > 1 else 0.0
    downside = math.sqrt(sum(min(0.0, r) ** 2 for r in rs) / n)
    lo, hi = bootstrap_ci(rs, seed=seed, n_boot=n_boot)
    wl, wh = wilson(wins, n)
    return dict(
        n=n, win_rate=wins / n, win_rate_ci=(wl, wh), expectancy=mean, expectancy_ci=(lo, hi),
        profit_factor=(gross_win / gross_loss) if gross_loss else float("inf"),
        total_r=sum(rs), max_drawdown_r=max_drawdown(rs),
        sharpe_per_trade=mean / sd if sd else 0.0, sortino_per_trade=mean / downside if downside else 0.0,
        r_quantiles={q: quantile(rs, q) for q in (0.05, 0.25, 0.5, 0.75, 0.95)},
    )


# -- matching ----------------------------------------------------------------
def neighbours(query: list[float], library: list[dict], *, k: int = 40, max_distance: float | None = None,
               metric: Metric | None = None) -> list[tuple[float, dict]]:
    """The k nearest library items (each a dict with 'vec' and 'r'), optionally within max_distance."""
    metric = metric or Metric([x["vec"] for x in library])
    scored = sorted(((metric.distance(query, x["vec"]), x) for x in library), key=lambda p: (p[0], p[1].get("i", 0)))
    if max_distance is not None:
        scored = [p for p in scored if p[0] <= max_distance]
    return scored[:k]


def match(query: list[float], library: list[dict], *, k: int = 40, min_samples: int = 30,
          max_distance: float | None = None, min_edge: float = 0.0, seed: int = 11, n_boot: int = 1000) -> dict:
    """What similar past setups did, and whether that history clears the gate.

    Gate: at least `min_samples` neighbours AND the lower end of the 95% bootstrap
    interval for expectancy above `min_edge` R.
    """
    if len(library) < max(2, min_samples):
        return dict(passed=False, reason=f"library has {len(library)} resolved setups, needs {min_samples}", n=len(library))
    nb = neighbours(query, library, k=k, max_distance=max_distance)
    if len(nb) < min_samples:
        return dict(passed=False, reason=f"only {len(nb)} similar setups, needs {min_samples}", n=len(nb))
    s = summarise([x["r"] for _, x in nb], seed=seed, n_boot=n_boot)
    s["mean_distance"] = sum(d for d, _ in nb) / len(nb)
    passed = s["expectancy_ci"][0] > min_edge
    s.update(passed=passed, reason="history clears the gate" if passed else
             f"expectancy CI lower bound {s['expectancy_ci'][0]:+.3f}R is not above {min_edge:+.2f}R")
    return s
