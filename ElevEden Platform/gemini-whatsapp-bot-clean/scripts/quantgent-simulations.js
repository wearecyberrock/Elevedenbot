#!/usr/bin/env node
"use strict";
const { backtest } = require("../modules/quantgent/backtest");
const { STRATEGIES } = require("../modules/quantgent/strategies");
function rng(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function scenarios(n = 6000, seed = 42) {
  const random = rng(seed),
    normal = () =>
      Math.sqrt(-2 * Math.log(Math.max(1e-12, random()))) *
      Math.cos(2 * Math.PI * random());
  const sets = {
    random_walk: [],
    drifting_market: [],
    ranging_market: [],
    sudden_drop: [],
  };
  let walk = 100,
    drift = 100,
    shock = 100;
  for (let i = 0; i < n; i++) {
    walk = Math.max(1, walk + normal() * 0.1);
    drift = Math.max(1, drift + 0.005 + normal() * 0.1);
    shock = Math.max(1, shock + normal() * 0.1 - (i === 4500 ? 12 : 0));
    sets.random_walk.push(Number(walk.toFixed(2)));
    sets.drifting_market.push(Number(drift.toFixed(2)));
    sets.ranging_market.push(
      Number((100 + 2 * Math.sin(i / 25) + normal() * 0.08).toFixed(2)),
    );
    sets.sudden_drop.push(Number(shock.toFixed(2)));
  }
  return sets;
}
function buildReport() {
  const results = [];
  for (const [scenario, prices] of Object.entries(scenarios()))
    for (const strategyId of Object.keys(STRATEGIES)) {
      const r = backtest({ prices, strategyId });
      results.push({
        scenario,
        strategyId,
        development: r.inSample,
        holdout: r.outOfSample,
      });
    }
  return {
    seed: 42,
    ticksPerScenario: 6000,
    startingBalance: 1000,
    netWinPayout: 0.95,
    split: "70% development / 30% holdout",
    entryDelayTicks: 1,
    warning:
      "Generated engineering scenarios, not historical market data or evidence of future returns. Fixed parameters; no tuning or automatic promotion.",
    results,
  };
}
if (require.main === module) {
  const report = buildReport();
  if (process.argv.includes("--json"))
    console.log(JSON.stringify(report, null, 2));
  else {
    console.log(report.warning);
    console.table(
      report.results.map((r) => ({
        scenario: r.scenario,
        strategy: r.strategyId,
        trades: r.holdout.trades,
        profit: r.holdout.netProfit,
        drawdownPct: r.holdout.maxDrawdownPct,
      })),
    );
  }
}
module.exports = { scenarios, buildReport };
