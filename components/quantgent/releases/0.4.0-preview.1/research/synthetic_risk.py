"""Part B: the synthetic-index risk engine.

Deriv synthetic indices come from a random number generator, so there is no
directional edge to find. A Rise/Fall contract pays out less than an even bet, so
its expected value is negative. This module does not pretend otherwise. It answers
the questions that matter in a zero-edge game:

* What does one contract cost on average (expected value), and what does Kelly
  say to stake (zero when there is no edge)?
* For a given stake rule and session stop rules, how often does a session end at
  the target, at the loss limit, or by a losing streak?
* What is the chance of ruin (balance below a floor) over many sessions, and what
  are the median and worst 5% outcomes?

Everything is deterministic for a given seed, pure Python, no network.
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field


def expected_value(win_prob: float, payout_ratio: float) -> float:
    """Average profit per 1 unit staked. payout_ratio is profit per unit on a win
    (Deriv shows e.g. a 1.95 return on 1 staked, which is a 0.95 payout_ratio)."""
    _check_prob(win_prob)
    if payout_ratio <= 0:
        raise ValueError("payout_ratio must be positive")
    return win_prob * payout_ratio - (1 - win_prob)


def kelly_fraction(win_prob: float, payout_ratio: float) -> float:
    """Kelly stake as a share of the balance. With no positive edge it is 0: do not bet to win."""
    edge = expected_value(win_prob, payout_ratio)
    if edge <= 0:
        return 0.0
    return edge / payout_ratio


def stake_for(balance: float, base_fraction: float, peak: float, *, drawdown_cut: float = 0.5,
              cut_after: float = 0.1, minimum: float = 0.35) -> float:
    """A fractional stake that shrinks in drawdown.

    base_fraction: share of the balance per contract (the plan uses 0.25% to 0.5%).
    When the balance is more than cut_after below its peak, the stake is multiplied by drawdown_cut.
    Never below the platform minimum, and never more than the balance.
    """
    if not 0 < base_fraction <= 0.05:
        raise ValueError("base_fraction must be between 0 and 5%")
    stake = balance * base_fraction
    if peak > 0 and (peak - balance) / peak > cut_after:
        stake *= drawdown_cut
    return round(min(balance, max(minimum, stake)), 2)


@dataclass
class SessionRules:
    target_pct: float = 0.03          # stop for the session after +3%
    loss_limit_pct: float = 0.02      # stop after -2%
    max_losing_streak: int = 4        # stop after 4 losses in a row
    max_contracts: int = 60           # and never more than 60 contracts a session
    rest_sessions_after_loss: int = 1  # sit out the next session after a loss-limit stop


@dataclass
class SimulationResult:
    sessions: int
    stopped: dict = field(default_factory=dict)      # reason -> count
    ruin_probability: float = 0.0
    median_final: float = 0.0
    worst_5pct_final: float = 0.0
    best_5pct_final: float = 0.0
    mean_contracts_per_session: float = 0.0
    expected_value_per_unit: float = 0.0


def simulate(*, start_balance: float, win_prob: float, payout_ratio: float, base_fraction: float,
             rules: SessionRules | None = None, sessions: int = 100, paths: int = 2000,
             ruin_floor_pct: float = 0.5, seed: int = 7) -> SimulationResult:
    """Monte Carlo over many paths of `sessions` sessions each, with the stop rules applied.

    Ruin means the balance fell below ruin_floor_pct of the start at any point.
    """
    _check_prob(win_prob)
    if start_balance <= 0 or paths < 1 or sessions < 1:
        raise ValueError("start_balance, paths and sessions must be positive")
    rules = rules or SessionRules()
    rng = random.Random(seed)
    finals, ruined, contracts_total, played = [], 0, 0, 0
    stopped = {"target": 0, "loss_limit": 0, "losing_streak": 0, "max_contracts": 0, "rested": 0, "ruined": 0}
    for _ in range(paths):
        bal, peak, rest, is_ruined = start_balance, start_balance, 0, False
        for _s in range(sessions):
            if rest:
                rest -= 1
                stopped["rested"] += 1
                continue
            open_bal, streak, n, reason = bal, 0, 0, "max_contracts"
            while n < rules.max_contracts:
                stake = stake_for(bal, base_fraction, peak)
                if stake > bal:
                    break
                n += 1
                if rng.random() < win_prob:
                    bal += stake * payout_ratio
                    streak = 0
                else:
                    bal -= stake
                    streak += 1
                peak = max(peak, bal)
                if bal < start_balance * ruin_floor_pct:
                    reason, is_ruined = "ruined", True
                    break
                if bal >= open_bal * (1 + rules.target_pct):
                    reason = "target"
                    break
                if bal <= open_bal * (1 - rules.loss_limit_pct):
                    reason = "loss_limit"
                    rest = rules.rest_sessions_after_loss
                    break
                if streak >= rules.max_losing_streak:
                    reason = "losing_streak"
                    break
            stopped[reason] += 1
            contracts_total += n
            played += 1
            if is_ruined:
                break
        ruined += is_ruined
        finals.append(bal)
    finals.sort()
    pick = lambda q: round(finals[min(len(finals) - 1, int(q * len(finals)))], 2)
    return SimulationResult(sessions=sessions, stopped=stopped, ruin_probability=round(ruined / paths, 4),
                            median_final=pick(0.5), worst_5pct_final=pick(0.05), best_5pct_final=pick(0.95),
                            mean_contracts_per_session=round(contracts_total / max(1, played), 2),
                            expected_value_per_unit=round(expected_value(win_prob, payout_ratio), 4))


def _check_prob(p: float) -> None:
    if not 0 < p < 1:
        raise ValueError("win_prob must be between 0 and 1")
