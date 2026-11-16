"use strict";
const assert = require("assert/strict"),
  http = require("http"),
  { EventEmitter } = require("events"),
  { WebSocketServer } = require("ws");
const {
  detectRegimes,
  pathMetrics,
} = require("../third_party/vibe-trading/regime");
const { AdaptiveRisk } = require("../modules/quantgent/adaptiveRisk");
const { MarketContext } = require("../modules/quantgent/marketContext");
const { sequenceStress } = require("../modules/quantgent/sequenceStress");
const { riskDiagnostics } = require("../modules/quantgent/riskDiagnostics");
const {
  compareStrategies,
} = require("../modules/quantgent/strategyComparison");
const { TraderEngine } = require("../modules/quantgent/traderEngine");
const { DerivClient } = require("../modules/quantgent/derivClient");
const golden = require("./fixtures/vibe-trading-golden.json");
const close = (a, b) => assert(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
function client() {
  const c = new EventEmitter();
  c.orders = [];
  c.authorized = {
    balance: 100,
    currency: "USD",
    loginid: "VRTC_IMPORT_TEST",
    isVirtual: true,
  };
  c.balance = async () => c.authorized;
  c.portfolio = async () => [];
  c.marketStatus = async () => ({
    siteStatus: "up",
    available: true,
    checkedAt: Date.now(),
  });
  c.subscribeTicks = async () => async () => {};
  c.proposal = async ({ amount }) => ({
    id: "fixture",
    ask: amount,
    payout: amount * 1.95,
  });
  c.buyAndSettle = async ({ maxPrice }) => {
    c.orders.push(maxPrice);
    return { contractId: 1, profit: -maxPrice };
  };
  return c;
}
async function main() {
  for (const c of golden.regimes) {
    const actual = detectRegimes(c.density, { smoothWindow: c.smoothWindow });
    for (let i = 0; i < actual.length; i++) {
      assert.equal(actual[i].fused, c.expected[i].fused);
      if (c.expected[i].smoothed === null)
        assert.equal(actual[i].smoothed, null);
      else close(actual[i].smoothed, c.expected[i].smoothed);
    }
  }
  for (const c of golden.paths) {
    const m = pathMetrics(c.pnls, c.initialCapital);
    close(m.sharpe, c.expected.sharpe);
    close(m.max_dd, c.expected.max_dd);
  }
  assert.throws(() =>
    detectRegimes([0.1], { enterThreshold: 0.4, exitThreshold: 0.5 }),
  );
  const sequence = [null, 0.8, 0.7, 0.5, 0.4, 0.1];
  assert.deepEqual(
    detectRegimes(sequence).slice(0, 4),
    detectRegimes(sequence.slice(0, 4)),
    "regime decisions cannot read future values",
  );
  const trades = Array.from({ length: 30 }, (_, i) => ({
    profit: i % 3 ? -1 : 1.95,
    stake: 1,
  }));
  const stress = sequenceStress(trades, 100);
  assert.equal(stress.samples, 300);
  assert.deepEqual(sequenceStress(trades, 100), stress);
  assert(stress.shuffledDrawdownP95Pct >= stress.shuffledDrawdownMedianPct);
  assert.equal(sequenceStress(trades.slice(0, 10), 100), null);
  const riskSample = [-1, -0.5, ...Array(23).fill(0.9)].map((profit) => ({
    profit,
    stake: 1,
  }));
  const diagnostics = riskDiagnostics(riskSample, 100, 0.9);
  close(diagnostics.tail.lower05ReturnPerStake, -0.5);
  close(diagnostics.tail.worst05MeanReturnPerStake, -0.9);
  close(diagnostics.tail.expectedShortfall95LossPerStake, 0.9);
  assert.equal(diagnostics.longestLosingStreak, 2);
  assert.equal(diagnostics.longestUnderwaterTrades, 3);
  close(diagnostics.recoveryFromMaxDrawdownPct, (1.5 / 98.5) * 100);
  close(
    diagnostics.payoutSensitivity[2].outcomeReplayPerStake,
    (23 * 0.9 - 2) / 25,
  );
  assert(
    diagnostics.payoutSensitivity[0].outcomeReplayPerStake <
      diagnostics.payoutSensitivity[2].outcomeReplayPerStake,
  );
  assert.equal(riskDiagnostics([], 100, 0.95), null);
  assert.equal(riskDiagnostics(riskSample.slice(0, 5), 100, 0.95).tail, null);
  const bankrupt = riskDiagnostics([{ profit: -100, stake: 100 }], 100, 0.95);
  assert(bankrupt.recoveryUnbounded);
  assert.equal(bankrupt.recoveryFromMaxDrawdownPct, null);
  const gains = riskDiagnostics(
    Array.from({ length: 20 }, () => ({ profit: 1, stake: 1 })),
    100,
    1,
  );
  assert.equal(gains.tail.expectedShortfall95LossPerStake, 0);
  assert.equal(gains.longestUnderwaterTrades, 0);
  assert.equal(
    riskDiagnostics(
      [
        { profit: -1, stake: 1 },
        { profit: 0, stake: 1 },
        { profit: -1, stake: 1 },
      ],
      100,
      1,
    ).longestLosingStreak,
    1,
  );
  assert.throws(() => riskDiagnostics([{ profit: NaN, stake: 1 }], 100, 1));
  assert.throws(() => riskDiagnostics([{ profit: 1, stake: 0 }], 100, 1));
  const samePrices = Array.from({ length: 100 }, (_, i) => 100 + Math.sin(i));
  const identity = compareStrategies({ prices: samePrices }).dataset.sha256;
  assert.equal(
    compareStrategies({ prices: [...samePrices] }).dataset.sha256,
    identity,
  );
  assert.notEqual(
    compareStrategies({ prices: [...samePrices.slice(0, -1), 200] }).dataset
      .sha256,
    identity,
  );
  assert.notEqual(
    compareStrategies({
      prices: samePrices,
      times: samePrices.map((_, i) => 1700000000 + i),
    }).dataset.sha256,
    identity,
  );
  console.log(
    "PASS research diagnostics: exact fractional tail mass, streaks/refunds, underwater duration, recovery, payout sensitivity and dataset fingerprint stability.",
  );
  console.log(
    "PASS imported code: Python-reference golden parity for hysteresis and equity-path metrics, causality and reproducible ordering stress.",
  );
  const prices = [100];
  for (let i = 0; i < 80; i++)
    prices.push(
      prices.at(-1) *
        Math.exp(i < 60 ? (i % 2 ? 0.0001 : -0.0001) : i % 2 ? 0.015 : -0.015),
    );
  const a = new AdaptiveRisk({ enabled: true });
  for (let i = 1; i <= prices.length; i++) a.update(prices.slice(0, i));
  assert(a.snapshot().stressed);
  assert(a.cap(2) < 1);
  assert(a.cap(2) <= 2);
  assert.equal(new AdaptiveRisk({ enabled: false }).cap(2), 2);
  assert(a.pressure.length <= 3);
  let time = 1000;
  const ctx = new MarketContext({
    client: client(),
    symbol: "R_100",
    clock: () => time,
  });
  assert(ctx.fresh());
  time = 32000;
  assert(!ctx.fresh());
  ctx.observe([100]);
  assert(ctx.fresh());
  const c = client(),
    engine = new TraderEngine({
      client: c,
      strategyId: "trend_follow",
      adaptiveRisk: true,
    });
  await engine.start();
  engine.strategy = { ...engine.strategy, signal: () => null };
  for (const p of prices) await engine.onTick(p);
  await engine.trade({ type: "CALL", reason: "fixture signal" });
  assert(c.orders.length === 1 && c.orders[0] < 1);
  await engine.stop();
  assert.equal(engine.feedWatchdog, null);
  const down = client();
  down.marketStatus = async () => ({
    siteStatus: "down",
    available: false,
    checkedAt: Date.now(),
  });
  await assert.rejects(
    () =>
      new TraderEngine({ client: down, strategyId: "trend_follow" }).start(),
    /unavailable/,
  );
  assert.equal(down.orders.length, 0);
  const moved = client();
  moved.proposal = async ({ amount }) => {
    moved.marketStatus = async () => ({
      siteStatus: "down",
      available: false,
      checkedAt: Date.now(),
    });
    return { id: "moved", ask: amount, payout: amount * 1.95 };
  };
  const cancelled = new TraderEngine({
    client: moved,
    strategyId: "trend_follow",
  });
  await cancelled.start();
  await cancelled.trade({ type: "CALL", reason: "fixture" });
  assert.equal(moved.orders.length, 0);
  assert.equal(cancelled.stats.trades, 0);
  await cancelled.stop();
  const stale = client();
  stale.marketStatus = async () => ({
    siteStatus: "up",
    available: true,
    checkedAt: Date.now() - 25000,
  });
  await assert.rejects(
    () =>
      new TraderEngine({ client: stale, strategyId: "trend_follow" }).start(),
    /stale/,
  );
  for (const response of [null, {siteStatus:"up",available:1,checkedAt:Date.now()}]) {
    const malformed = client();
    malformed.marketStatus = async()=>response;
    await assert.rejects(()=>new TraderEngine({client:malformed,strategyId:"trend_follow"}).start(), /unavailable/);
    assert.equal(malformed.orders.length,0);
  }
  const silent = new TraderEngine({
    client: client(),
    strategyId: "trend_follow",
  });
  await silent.start();
  silent.context.startedAt = Date.now() - 31000;
  await new Promise((r) => setTimeout(r, 2100));
  assert.equal(silent.running, false);
  assert.equal(silent.feedWatchdog, null);
  console.log(
    "PASS automatic guards: optional volatility cap only reduces stakes, silent-feed detection, timer cleanup, broker-down/stale checks and post-quote availability rejection.",
  );
  const wss = new WebSocketServer({ port: 0 });
  let statusCalls = 0,
    up = true,
    suspended = 0;
  wss.on("connection", (ws) =>
    ws.on("message", (raw) => {
      const m = JSON.parse(raw),
        r = { req_id: m.req_id };
      if (m.active_symbols) {
        statusCalls++;
        if (!up) { ws.send(JSON.stringify({...r,error:{code:'InternalError',message:'Broker unavailable'}})); return; }
      }
      if (m.active_symbols)
        r.active_symbols = [
          {
            underlying_symbol: "R_100",
            exchange_is_open: 1,
            is_trading_suspended: suspended,
          },
        ];
      ws.send(JSON.stringify(r));
    }),
  );
  const wire = new DerivClient({
    url: "ws://127.0.0.1:" + wss.address().port,
    appId: "fixture",
  });
  try {
    await wire.connect();
    assert((await wire.marketStatus("R_100")).available);
    await wire.marketStatus("R_100");
    assert.equal(statusCalls, 1, "status requests use bounded cache");
    wire.marketStatusCache = null;
    suspended = 1;
    assert.equal((await wire.marketStatus("R_100")).available, false);
    wire.marketStatusCache = null;
    up = false;
    await assert.rejects(()=>wire.marketStatus("R_100"),/Broker unavailable/);
  } finally {
    wire.close();
    await new Promise((r) => wss.close(r));
  }
  console.log(
    "PASS Deriv protocol fixture: current active_symbols messages, account-market availability, fail-closed errors and cache behavior. No live broker orders.",
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
