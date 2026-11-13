"use strict";
const { STRATEGIES } = require("./strategies"),
  { sma, bollinger } = require("./indicators");
const { sequenceStress } = require("./sequenceStress");
const { riskDiagnostics } = require("./riskDiagnostics");
const { createHash } = require("crypto");
const { version } = require("../../package.json");
const { simulate, validatePrices } = require("./backtest");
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
    rows = [];
  // The tick comparison covers Quantgent's own strategies. Bot-repo rules are compared in
  // research/dbot_strategies.py, and candle-only strategies (zone bounce) in research/walkforward.py.
  const tickStrategies = Object.fromEntries(Object.entries(STRATEGIES).filter(([, s]) => typeof s.signal === "function" && !s.botRule && !s.candleOnly && !s.xmlBot));
  for (const [id, s] of Object.entries({ ...LEGACY, ...tickStrategies })) {
    const result = simulate(prices, s, split, prices.length, opts),
      { tradesDetail, ...holdout } = result;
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
    notes: [
      "Fixed strategies evaluated on exactly the same held-out ticks, payout, latency and risk rules. No automatic strategy selection.",
      "Three later chronological windows restart simulated capital independently; results are not added to the full holdout.",
      "Repeated tuning on these results contaminates holdout. Collect new untouched data.",
      "No annualized Sharpe or future winning probability is inferred from tick sequences.",
      "Shuffled-order drawdown uses fixed recorded P&L amounts; it does not replay strategy decisions or enforce risk limits on shuffled paths.",
      "Downside tails and losing streaks describe settled outcomes only. Payout sensitivity holds those outcomes fixed; it does not rerun strategy or risk decisions.",
    ],
  };
}
module.exports = { compareStrategies, bootstrap, LEGACY };
