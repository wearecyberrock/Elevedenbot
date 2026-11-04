"use strict";

// Standard empirical risk statistics, independently implemented for settled
// Deriv contracts. QuantMind's research/risk separation informed the feature;
// no QuantMind implementation is copied. No annualization or forecast odds.
function riskDiagnostics(trades, initialBalance, netPayout) {
  if (
    !Array.isArray(trades) ||
    !Number.isFinite(initialBalance) ||
    initialBalance <= 0 ||
    !Number.isFinite(netPayout) ||
    netPayout <= 0 ||
    trades.some(
      (t) =>
        !Number.isFinite(t.profit) || !Number.isFinite(t.stake) || t.stake <= 0,
    )
  )
    throw new Error(
      "Risk diagnostics require finite settled P&L, positive stakes, capital and payout.",
    );
  if (!trades.length) return null;

  let losses = 0,
    wins = 0,
    streak = 0,
    longestLosingStreak = 0,
    balance = initialBalance,
    peak = initialBalance,
    drawdown = 0,
    underwater = 0,
    longestUnderwaterTrades = 0;
  const returns = [];
  for (const t of trades) {
    const r = t.profit / t.stake;
    if (!Number.isFinite(r))
      throw new Error("Non-finite normalized trade return.");
    returns.push(r);
    if (t.profit < 0) {
      losses++;
      streak++;
    } else {
      if (t.profit > 0) wins++;
      streak = 0;
    }
    longestLosingStreak = Math.max(longestLosingStreak, streak);
    balance += t.profit;
    peak = Math.max(peak, balance);
    // A fully lost account has no finite percentage recovery requirement.
    drawdown = Math.max(drawdown, (peak - balance) / peak);
    underwater =
      balance < peak - 1e-10 * Math.max(1, peak) ? underwater + 1 : 0;
    longestUnderwaterTrades = Math.max(longestUnderwaterTrades, underwater);
  }
  returns.sort((a, b) => a - b);
  let tail = null;
  if (returns.length >= 20) {
    // Lower empirical 5% quantile and exact worst-5% probability mass.
    // Fractional boundary weight avoids expanding a 1.25-observation tail to 2.
    const mass = returns.length * 0.05,
      whole = Math.floor(mass),
      fraction = mass - whole;
    const sum =
      returns.slice(0, whole).reduce((a, b) => a + b, 0) +
      (fraction > 0 ? fraction * returns[whole] : 0);
    const mean = sum / mass;
    tail = {
      observations: returns.length,
      lower05ReturnPerStake: returns[Math.max(0, Math.ceil(mass) - 1)],
      worst05MeanReturnPerStake: mean,
      expectedShortfall95LossPerStake: Math.max(0, -mean),
      method:
        "Empirical worst 5% mass of settled P&L / stake; descriptive sample loss, not a future risk limit",
    };
  }
  return {
    longestLosingStreak,
    longestUnderwaterTrades,
    recoveryFromMaxDrawdownPct:
      drawdown >= 1 ? null : (100 * drawdown) / (1 - drawdown),
    recoveryUnbounded: drawdown >= 1,
    tail,
    payoutSensitivity: [0.8, 0.9, 1].map((multiplier) => {
      const payout = netPayout * multiplier;
      return {
        multiplier,
        netWinPerStake: payout,
        breakEvenWinRatePct: 100 / (1 + payout),
        outcomeReplayPerStake: (wins * payout - losses) / trades.length,
      };
    }),
    payoutMethod:
      "Fixed observed win/loss/refund outcomes at alternative net payouts; equal unit stakes, before cent rounding; no strategy replay or predictive probability",
  };
}
module.exports = { riskDiagnostics };
