#!/usr/bin/env node
"use strict";
// Offline only. No application bootstrap, environment loading, broker connection or AI calls.
const fs = require("fs");
const { backtest } = require("../modules/quantgent/backtest");
try {
  const args = process.argv.slice(2),
    opts = {};
  for (let i = 0; i < args.length; i += 2) {
    if (
      ![
        "--file",
        "--strategy",
        "--payout",
        "--balance",
        "--pips",
        "--delay",
        "--interval",
      ].includes(args[i]) ||
      args[i + 1] === undefined
    )
      throw new Error(
        "Usage: npm run quant:backtest -- --file ticks.json --strategy trend_follow [--payout 0.95 --balance 1000 --pips 2 --delay 1 --interval 1000]",
      );
    opts[args[i]] = args[i + 1];
  }
  if (!opts["--file"] || !opts["--strategy"])
    throw new Error(
      "Supply --file ticks.json and --strategy (trend_follow, mean_reversion, donchian_breakout or digit_differ).",
    );
  if (fs.statSync(opts["--file"]).size > 256000)
    throw new Error("Tick file must be smaller than 256 KB.");
  const config = {
    prices: JSON.parse(fs.readFileSync(opts["--file"], "utf8")),
    strategyId: opts["--strategy"],
  };
  for (const [flag, name] of Object.entries({
    "--payout": "netPayout",
    "--balance": "startingBalance",
    "--pips": "pipSize",
    "--delay": "entryDelayTicks",
    "--interval": "tickIntervalMs",
  }))
    if (opts[flag] !== undefined) config[name] = Number(opts[flag]);
  console.log(JSON.stringify(backtest(config), null, 2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
