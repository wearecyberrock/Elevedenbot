"use strict";
const { STRATEGIES } = require("./strategies");
const { lastDigit } = require("./indicators");
const { RiskEngine } = require("./riskEngine");
const { performance, payoutMath } = require("./statistics");

function validatePrices(prices) {
  if (
    !Array.isArray(prices) ||
    prices.length < 100 ||
    prices.length > 10000 ||
    prices.some((p) => !Number.isFinite(p) || p <= 0 || p > 1e12)
  ) {
    throw new Error(
      "Provide 100–10,000 chronological, positive numeric tick prices (not candles).",
    );
  }
}
function validateOptions(options) {
  const {
    startingBalance = 1000,
    netPayout = 0.95,
    pipSize = 2,
    entryDelayTicks = 1,
    tickIntervalMs = 1000,
  } = options;
  if (
    !Number.isFinite(startingBalance) ||
    startingBalance < 1 ||
    startingBalance > 1e8
  )
    throw new Error("Starting balance must be between 1 and 100,000,000.");
  if (!Number.isFinite(netPayout) || netPayout <= 0 || netPayout > 10)
    throw new Error("Net payout must be >0 and <=10 per unit staked.");
  if (!Number.isInteger(pipSize) || pipSize < 0 || pipSize > 8)
    throw new Error("Tick decimal places must be 0–8.");
  if (
    !Number.isInteger(entryDelayTicks) ||
    entryDelayTicks < 1 ||
    entryDelayTicks > 20
  )
    throw new Error("Entry delay must be 1–20 ticks.");
  if (
    !Number.isInteger(tickIntervalMs) ||
    tickIntervalMs < 1 ||
    tickIntervalMs > 60000
  )
    throw new Error("Tick interval must be 1–60,000 ms.");
  return {
    startingBalance,
    netPayout,
    pipSize,
    entryDelayTicks,
    tickIntervalMs,
  };
}
function won(type, entry, exit, pipSize) {
  if (type === "CALL") return exit > entry;
  if (type === "PUT") return exit < entry;
  if (type === "DIGITEVEN") return lastDigit(exit, pipSize) % 2 === 0;
  if (type === "DIGITODD") return lastDigit(exit, pipSize) % 2 === 1;
  throw new Error("Unsupported contract type in tick backtest.");
}
// Only prefix data reaches signal(). Entry is delayed; positions never overlap.
function simulate(prices, strategy, start, end, options) {
  const cfg = validateOptions(options);
  const times = options.times;
  if (
    times !== undefined &&
    (!Array.isArray(times) ||
      times.length !== prices.length ||
      times.some(
        (t, i) => !Number.isFinite(t) || t <= 0 || (i && t < times[i - 1]),
      ))
  )
    throw new Error(
      "Recorded times must match prices and be chronological UTC seconds.",
    );
  const timeAt = (i) =>
    times ? times[i] * 1000 : Date.UTC(2026, 0, 1) + i * cfg.tickIntervalMs;
  let now = timeAt(start),
    balance = cfg.startingBalance,
    peak = balance,
    maxDrawdown = 0;
  const risk = new RiskEngine({
    ...options.risk,
    startingBalance: balance,
    clock: () => now,
  });
  const trades = [],
    blocks = {};
  for (let i = Math.max(start, strategy.warmup - 1); i < end; i++) {
    now = timeAt(i);
    const history = prices.slice(Math.max(0, i - 199), i + 1);
    const signal = strategy.signal(history, { pipSize: cfg.pipSize });
    if (!signal) continue;
    const duration = signal.duration || strategy.duration;
    if (
      (signal.durationUnit || strategy.durationUnit) !== "t" ||
      !Number.isInteger(duration) ||
      duration < 1
    )
      throw new Error("Only tick-duration contracts are supported.");
    const entryIndex = i + cfg.entryDelayTicks,
      exitIndex = entryIndex + duration;
    if (exitIndex >= end) continue; // Never score an incomplete contract or borrow the next split.
    const gate = risk.allows(balance);
    if (!gate.allowed) {
      blocks[gate.reason] = (blocks[gate.reason] || 0) + 1;
      continue;
    }
    const profit = round2(
      won(signal.type, prices[entryIndex], prices[exitIndex], cfg.pipSize)
        ? gate.stake * cfg.netPayout
        : -gate.stake,
    );
    now = timeAt(exitIndex);
    risk.rollDay(balance);
    risk.record(profit);
    balance = round2(balance + profit);
    peak = Math.max(peak, balance);
    risk.peakBalance = Math.max(risk.peakBalance, balance);
    maxDrawdown = Math.max(maxDrawdown, ((peak - balance) / peak) * 100);
    trades.push({
      decisionIndex: i,
      entryIndex,
      exitIndex,
      type: signal.type,
      stake: gate.stake,
      profit,
      balance,
    });
    i = exitIndex;
  }
  return {
    ...performance(trades, cfg.startingBalance, balance, maxDrawdown),
    blockedSignals: blocks,
    tradesDetail: trades,
  };
}
function backtest({
  prices,
  strategyId,
  trainFraction = 0.7,
  ...options
} = {}) {
  validatePrices(prices);
  const strategy = Object.hasOwn(STRATEGIES, strategyId)
    ? STRATEGIES[strategyId]
    : null;
  if (!strategy) throw new Error("Pick a valid strategy.");
  if (strategy.xmlBot)
    throw new Error("Bot files run live on ticks; their entry ideas are backtested in research/reports/SYNTHETIC_REPORT.md.");
  if (strategy.candleOnly)
    throw new Error("This strategy trades candles; its research is in research/reports/GOLD_REPORT.md.");
  if (
    !Number.isFinite(trainFraction) ||
    trainFraction < 0.5 ||
    trainFraction > 0.8
  )
    throw new Error("Development split must be 50–80%.");
  const cfg = validateOptions(options),
    splitIndex = Math.floor(prices.length * trainFraction);
  const inSample = simulate(prices, strategy, 0, splitIndex, options);
  const outOfSample = simulate(
    prices,
    strategy,
    splitIndex,
    prices.length,
    options,
  );
  const math = payoutMath(1, 1 + cfg.netPayout, 0.5);
  const warnings = [
    "Tick simulation only: fixed assumed payout, configurable entry delay, no live quotes or execution guarantees.",
    "Development and holdout are chronological. Repeatedly tuning against this holdout invalidates its independence.",
    "Wilson intervals assume independent outcomes; serial dependence and market changes can invalidate them.",
    "Synthetic-index indicators and digit streaks do not establish a profitable edge.",
  ];
  if (outOfSample.trades < 100)
    warnings.push(
      "Fewer than 100 holdout trades: insufficient evidence for a reliable strategy assessment.",
    );
  const strip = (result) => {
    const { tradesDetail, ...summary } = result;
    return summary;
  };
  return {
    strategyId,
    simulationOnly: true,
    ticks: prices.length,
    splitIndex,
    assumptions: cfg,
    payout: {
      breakEvenWinRatePct: math.breakEvenWinRate * 100,
      expectedProfitAt50PctPerUnitStake: math.expectedProfit,
    },
    inSample: strip(inSample),
    outOfSample: strip(outOfSample),
    trades: outOfSample.tradesDetail.slice(-500),
    warnings,
  };
}
const round2 = (n) => Math.round(n * 100) / 100;
module.exports = { backtest, simulate, validatePrices };
