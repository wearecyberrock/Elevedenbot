"use strict";
const { STRATEGIES } = require("./strategies"),
  { sma, bollinger } = require("./indicators");
const { sequenceStress } = require("./sequenceStress");
const { riskDiagnostics } = require("./riskDiagnostics");
const { createHash } = require("crypto");
const { version } = require("../../package.json");
const { simulate, validatePrices } = require("./backtest");
const robust = require("./robustStats");
// Frozen original Quantgent hypotheses for an honest before/after comparison.
const LEGACY = {
  legacy_trend: {
    name: "Previous SMA 5/20 cross",
    warmup: 25,
    duration: 5,
    durationUnit: "t",
    signal(p) {
      const before = p.slice(0, -1),
        f = sma(p, 5),
        s = sma(p, 20),
        fp = sma(before, 5),
        sp = sma(before, 20);
      return fp <= sp && f > s
        ? { type: "CALL" }
        : fp >= sp && f < s
          ? { type: "PUT" }
          : null;
    },
  },
  legacy_reversion: {
    name: "Previous 2-SD reversion",
    warmup: 25,
    duration: 5,
    durationUnit: "t",
    signal(p) {
      const b = bollinger(p);
      return !b?.sd
        ? null
        : p.at(-1) <= b.lower
          ? { type: "CALL" }
          : p.at(-1) >= b.upper
            ? { type: "PUT" }
            : null;
    },
  },
};
function bootstrap(trades) {
  if (trades.length < 20) return null;
  const returns = trades.map((t) => t.profit / t.stake),
    n = returns.length,
    block = Math.max(2, Math.floor(Math.sqrt(n))),
    samples = [];
  let seed = 5731;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let b = 0; b < 300; b++) {
    let sum = 0,
      k = 0;
    while (k < n) {
      const start = Math.floor(rnd() * n);
      for (let j = 0; j < block && k < n; j++, k++)
        sum += returns[(start + j) % n];
    }
    samples.push(sum / n);
  }
  samples.sort((a, b) => a - b);
  return {
    lower: samples[7],
    upper: samples[292],
    blockLength: block,
    method:
      "Circular block bootstrap of return per unit staked; descriptive 95% interval, not a future-profit guarantee",
  };
}
function compareStrategies({
  prices,
  netPayout = 0.95,
  startingBalance = 1000,
  pipSize = 2,
  entryDelayTicks = 1,
  tickIntervalMs = 1000,
  risk = {},
  times,
  datasetKind = "unverified",
} = {}) {
  validatePrices(prices);
  if (!["unverified", "generated-practice"].includes(datasetKind))
    throw new Error("Invalid dataset kind.");
  const opts = {
    netPayout,
    startingBalance,
    pipSize,
    entryDelayTicks,
    tickIntervalMs,
    risk,
    ...(times ? { times } : {}),
  };
  const split = Math.floor(prices.length * 0.7),
    rows = [],
    settled = [];
  // The tick comparison covers Quantgent's own strategies. Bot-repo rules are compared in
  // research/dbot_strategies.py, and candle-only strategies (zone bounce) in research/walkforward.py.
  const tickStrategies = Object.fromEntries(Object.entries(STRATEGIES).filter(([, s]) => typeof s.signal === "function" && !s.botRule && !s.candleOnly && !s.xmlBot));
  for (const [id, s] of Object.entries({ ...LEGACY, ...tickStrategies })) {
    const result = simulate(prices, s, split, prices.length, opts),
      { tradesDetail, ...holdout } = result;
    settled.push({ id, legacy: id.startsWith("legacy_"), trades: tradesDetail });
    const windows = [];
    for (let w = 0; w < 3; w++) {
      const start = split + Math.floor(((prices.length - split) * w) / 3),
        end = split + Math.floor(((prices.length - split) * (w + 1)) / 3);
      const { tradesDetail: _, ...metrics } = simulate(
        prices,
        s,
        start,
        end,
        opts,
      );
      windows.push({ start, end, ...metrics });
    }
    rows.push({
      id,
      name: s.name,
      legacy: id.startsWith("legacy_"),
      holdout,
      windows,
      returnPerStake95: bootstrap(tradesDetail),
      sequenceStress: sequenceStress(tradesDetail, startingBalance),
      riskDiagnostics: riskDiagnostics(
        tradesDetail,
        startingBalance,
        netPayout,
      ),
      equityPath: [
        { tick: split, balance: startingBalance },
        ...tradesDetail.map((t) => ({ tick: t.exitIndex, balance: t.balance })),
        { tick: prices.length - 1, balance: holdout.finalBalance },
      ],
    });
  }
  return {
    simulationOnly: true,
    engineVersion: version,
    dataset: {
      kind: datasetKind,
      sha256: createHash("sha256")
        .update(JSON.stringify({ prices, times: times || null }))
        .digest("hex"),
      timestamped: !!times,
      identityMethod:
        "SHA-256 of canonical JSON {prices,times}; times is null when absent. Same bytes identify the input, not its quality or origin.",
    },
    splitIndex: split,
    ticks: prices.length,
    assumptions: {
      netPayout,
      startingBalance,
      pipSize,
      entryDelayTicks,
      tickIntervalMs,
      risk,
      clock: times ? "recorded timestamps" : "assumed tick interval",
    },
    results: rows,
    selection: selectionEvidence(settled, split, prices.length),
    notes: [
      "Fixed strategies evaluated on exactly the same held-out ticks, payout, latency and risk rules. No automatic strategy selection.",
      "Three later chronological windows restart simulated capital independently; results are not added to the full holdout.",
      "Repeated tuning on these results contaminates holdout. Collect new untouched data.",
      "No annualized Sharpe or future winning probability is inferred from tick sequences.",
      "Shuffled-order drawdown uses fixed recorded P&L amounts; it does not replay strategy decisions or enforce risk limits on shuffled paths.",
      "Downside tails and losing streaks describe settled outcomes only. Payout sensitivity holds those outcomes fixed; it does not rerun strategy or risk decisions.",
      "Picking the best of many strategies flatters it: the selection block deflates the best Sharpe ratio for the number compared and estimates the probability of backtest overfitting (CSCV). Description only; no strategy is promoted by it.",
    ],
  };
}
// How much of the winner's lead is luck? Uses the held-out settled returns of every current strategy (the frozen
// previous algorithms are only a reference). Read-only: no gate or strategy reads this.
function selectionEvidence(settled, start, end) {
  const current = settled.filter((r) => !r.legacy && r.trades.length >= 10);
  const out = {
    compared: current.length,
    method:
      "Per-trade Sharpe of return per unit staked. Deflated Sharpe: Bailey & Lopez de Prado (2014), trials = strategies compared. " +
      "Overfitting: CSCV over 32 equal slices of the held-out ticks in 8 blocks (70 splits), Bailey et al. (2015).",
  };
  if (current.length < 2) return { ...out, note: "Fewer than 2 current strategies with 10+ held-out trades." };
  const returns = current.map((r) => r.trades.map((t) => t.profit / t.stake));
  const sharpes = returns.map(robust.sharpe);
  const best = sharpes.indexOf(Math.max(...sharpes));
  const deflated = robust.deflatedSharpe(returns[best], { trialSharpes: sharpes });
  out.best = { id: current[best].id, perTradeSharpe: sharpes[best], trades: returns[best].length };
  out.probabilisticSharpe = robust.probabilisticSharpe(returns[best])?.probability ?? null;
  out.deflatedSharpe = deflated ? { probability: deflated.probability, luckBenchmark: deflated.luckBenchmark } : null;
  const slices = 32, width = (end - start) / slices;
  const matrix = Array.from({ length: slices }, () => new Array(current.length).fill(0));
  current.forEach((r, j) => {
    for (const t of r.trades) {
      const k = Math.min(slices - 1, Math.max(0, Math.floor((t.exitIndex - start) / width)));
      matrix[k][j] += t.profit / t.stake;
    }
  });
  const pbo = robust.probabilityOfOverfitting(matrix, { blocks: 8, metric: "mean" });
  out.overfitting = { probability: pbo.probability, splits: pbo.splits, outOfSampleLossRate: pbo.outOfSampleLossRate };
  return out;
}
module.exports = { compareStrategies, bootstrap, LEGACY, selectionEvidence };
