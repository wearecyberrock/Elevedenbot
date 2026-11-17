"use strict";
const { pathMetrics } = require("../../third_party/vibe-trading/regime");
function sequenceStress(
  trades,
  startingBalance,
  { samples = 300, seed = 7371 } = {},
) {
  if (trades.length < 20) return null;
  const pnls = trades.map((t) => t.profit),
    actual = pathMetrics(pnls, startingBalance),
    drawdowns = [];
  let s = seed >>> 0;
  const random = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < samples; i++) {
    const shuffled = pnls.slice();
    for (let j = shuffled.length - 1; j > 0; j--) {
      const k = Math.floor(random() * (j + 1));
      [shuffled[j], shuffled[k]] = [shuffled[k], shuffled[j]];
    }
    drawdowns.push(-pathMetrics(shuffled, startingBalance).max_dd * 100);
  }
  drawdowns.sort((a, b) => a - b);
  return {
    samples,
    seed,
    perContractSharpe: actual.sharpe,
    observedDrawdownPct: -actual.max_dd * 100,
    shuffledDrawdownMedianPct: drawdowns[Math.floor(samples * 0.5)],
    shuffledDrawdownP95Pct: drawdowns[Math.floor(samples * 0.95)],
    method:
      "Order sensitivity of fixed recorded P&L; no strategy replay or risk-limit enforcement. Per-contract Sharpe is unannualized; this is not a future-profit probability.",
  };
}
module.exports = { sequenceStress };
