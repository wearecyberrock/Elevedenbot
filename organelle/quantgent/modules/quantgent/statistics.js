"use strict";
// Two-sided 95% Wilson interval: describes historical Bernoulli outcomes, not future odds.
function wilson(wins, n, z = 1.959963984540054) {
  if (
    !Number.isInteger(n) ||
    n <= 0 ||
    !Number.isInteger(wins) ||
    wins < 0 ||
    wins > n
  )
    return null;
  const p = wins / n,
    denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half =
    (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}
function payoutMath(ask, payout, winProbability = null) {
  if (![ask, payout].every(Number.isFinite) || ask <= 0 || payout <= ask)
    throw new Error("Invalid proposal price or payout.");
  const netWin = payout - ask,
    breakEvenWinRate = ask / payout;
  if (
    winProbability !== null &&
    (!Number.isFinite(winProbability) ||
      winProbability < 0 ||
      winProbability > 1)
  )
    throw new Error("Invalid win probability.");
  return {
    netWin,
    breakEvenWinRate,
    expectedProfit:
      winProbability === null ? null : winProbability * payout - ask,
  };
}
function performance(trades, initialBalance, finalBalance, maxDrawdownPct) {
  const wins = trades.filter((t) => t.profit > 0),
    losses = trades.filter((t) => t.profit < 0);
  const grossWin = wins.reduce((a, t) => a + t.profit, 0),
    grossLoss = -losses.reduce((a, t) => a + t.profit, 0);
  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    refunds: trades.length - wins.length - losses.length,
    netProfit: round(finalBalance - initialBalance),
    finalBalance: round(finalBalance),
    returnPct: round((finalBalance / initialBalance - 1) * 100),
    winRatePct: trades.length
      ? round((wins.length / trades.length) * 100)
      : null,
    winRate95: wilson(wins.length, trades.length),
    expectancyPerTrade: trades.length
      ? round((finalBalance - initialBalance) / trades.length, 4)
      : null,
    profitFactor: grossLoss ? round(grossWin / grossLoss, 4) : null,
    maxDrawdownPct: round(maxDrawdownPct),
  };
}
const round = (n, dp = 2) => Number(n.toFixed(dp));
module.exports = { wilson, payoutMath, performance };
