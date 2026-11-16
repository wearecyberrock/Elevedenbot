"use strict";
const assert = require("assert/strict");
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  http = require("http");
const express = require("express");
const {
  ema,
  rsi,
  bollinger,
  efficiencyRatio,
  lastDigit,
} = require("../modules/quantgent/indicators");
const { wilson, payoutMath } = require("../modules/quantgent/statistics");
const { STRATEGIES } = require("../modules/quantgent/strategies");
const { RiskEngine } = require("../modules/quantgent/riskEngine");
const { TraderEngine } = require("../modules/quantgent/traderEngine");
const { TradingStateStore } = require("../modules/quantgent/tradingState");
const { backtest, simulate } = require("../modules/quantgent/backtest");
const { setupQuantgent } = require("../modules/quantgent/quantRoutes");
const closeTo = (a, b, e = 1e-8) => assert(Math.abs(a - b) < e, `${a} != ${b}`);
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
const tick = () => new Promise((r) => setImmediate(r));
function stub() {
  return {
    authorized: {
      balance: 100,
      currency: "USD",
      loginid: "VRTC_TEST",
      isVirtual: true,
    },
    connect: async function () {
      return this.authorized;
    },
    balance: async () => ({
      balance: 100,
      currency: "USD",
      loginid: "VRTC_TEST",
    }),
    marketStatus: async()=>({siteStatus:"up",available:true,checkedAt:Date.now()}),
    subscribeTicks: async () => async () => {},
    proposal: async ({ amount }) => ({
      id: "test",
      ask: amount,
      payout: amount * 1.95,
    }),
    buyAndSettle: async ({ maxPrice }) => ({ profit: -maxPrice }),
    close() {
      this.closed = true;
    },
  };
}
async function main() {
  // Known numerical answers, independent of the strategy implementation.
  closeTo(ema([1, 2, 3, 4, 5], 3), 4);
  const closes = [
    44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89,
    46.03, 45.61, 46.28, 46.28,
  ];
  closeTo(rsi(closes), 70.46413502109705);
  assert.equal(rsi(Array(20).fill(5)), 50);
  assert.equal(rsi([1, 2]), null);
  const band = bollinger([1, 2, 3, 4], 4);
  closeTo(band.middle, 2.5);
  closeTo(band.sd, Math.sqrt(1.25));
  closeTo(efficiencyRatio([1, 2, 3, 4], 3), 1);
  closeTo(efficiencyRatio([1, 2, 1, 2, 1], 4), 0);
  assert.equal(lastDigit(123.4, 3), 0);
  assert.equal(lastDigit(123.45, 2), 5);
  const quote = payoutMath(1, 1.95, 0.5);
  closeTo(quote.breakEvenWinRate, 1 / 1.95);
  closeTo(quote.expectedProfit, -0.025);
  assert.throws(() => payoutMath(1, NaN));
  assert.equal(wilson(0, 0), null);
  const ci = wilson(50, 100);
  assert(ci.low < 0.5 && ci.high > 0.5 && ci.low > 0.39 && ci.high < 0.61);
  console.log(
    "PASS indicators: known EMA, Wilder RSI, bands, efficiency, digit precision; payout break-even and Wilson interval.",
  );

  let now = Date.UTC(2026, 0, 1);
  const risk = new RiskEngine({
    startingBalance: 100,
    dailyLossLimitPct: 3,
    clock: () => now,
  });
  closeTo(risk.allows(100).stake, 2);
  risk.record(-2);
  closeTo(risk.allows(98).stake, 1);
  risk.record(-1);
  assert.equal(risk.allows(97).allowed, false);
  const restored = new RiskEngine({
    startingBalance: 97,
    dailyLossLimitPct: 3,
    clock: () => now,
    state: risk.exportState(),
  });
  assert.equal(
    restored.allows(97).allowed,
    false,
    "restart cannot reset loss cap",
  );
  now += 86400000;
  assert.equal(
    restored.allows(97).allowed,
    true,
    "UTC rollover resets the daily cap",
  );
  const tiny = new RiskEngine({ startingBalance: 0.3 });
  assert.equal(
    tiny.allows(0.3).allowed,
    false,
    "cannot round 0.006 up to a cent",
  );
  assert.equal(tiny.allows(NaN).allowed, false);
  const drawdown = new RiskEngine({ startingBalance: 100, maxDrawdownPct: 5 });
  assert.equal(drawdown.allows(95).allowed, false);
  const cooling = new RiskEngine({
    startingBalance: 100,
    maxConsecutiveLosses: 2,
    clock: () => now,
    coolOffMinutes: 1,
  });
  cooling.record(-1);
  cooling.record(-1);
  assert.equal(cooling.allows(98).allowed, false);
  now += 60001;
  assert.equal(cooling.allows(98).allowed, true);
  const pause = new RiskEngine({
    startingBalance: 100,
    tradeCooldownSeconds: 2,
    clock: () => now,
  });
  pause.record(1);
  assert.equal(pause.allows(101).allowed, false);
  now += 2000;
  assert.equal(pause.allows(101).allowed, true);
  console.log(
    "PASS risk: cent rounding, remaining loss budget, drawdown, cooldowns, UTC rollover and restart persistence.",
  );

  // Stop/kill while the quote is pending must prevent the actual buy.
  for (const kind of ["stop", "kill"]) {
    const c = stub(),
      priced = deferred();
    let buys = 0;
    c.proposal = () => priced.promise;
    c.buyAndSettle = async () => {
      buys++;
      return { profit: 1 };
    };
    const engine = new TraderEngine({ client: c, strategyId: "trend_follow" });
    await engine.start();
    const trade = engine.trade({ type: "CALL", reason: "race test" });
    if (kind === "stop") await engine.stop();
    else engine.setKillSwitch(true);
    priced.resolve({ id: "test", ask: 2, payout: 3.9 });
    await trade;
    assert.equal(
      buys,
      0,
      `${kind} must prevent a purchase after a pending quote resolves`,
    );
  }
  const badQuote = stub();
  let badBuys = 0;
  badQuote.proposal = async () => ({ id: "test", ask: 99, payout: 150 });
  badQuote.buyAndSettle = async () => {
    badBuys++;
  };
  const guarded = new TraderEngine({
    client: badQuote,
    strategyId: "trend_follow",
  });
  await guarded.start();
  await guarded.trade({ type: "CALL", reason: "overbudget quote" });
  assert.equal(badBuys, 0);
  await guarded.stop();
  const rejectedClient = stub();
  rejectedClient.buyAndSettle = async () => {
    throw Object.assign(new Error("Broker rejected the price"), {
      orderRejected: true,
    });
  };
  const rejected = new TraderEngine({
    client: rejectedClient,
    strategyId: "trend_follow",
  });
  await rejected.start();
  await rejected.trade({ type: "CALL", reason: "explicit broker rejection" });
  assert.equal(rejected.pendingTrade, null);
  assert.equal(rejected.risk.killSwitch, false);
  assert.equal(rejected.stats.trades, 0);
  await rejected.stop();
  const uncertainClient = stub();
  uncertainClient.buyAndSettle = async () => {
    throw new Error("Settlement connection lost");
  };
  const uncertain = new TraderEngine({
    client: uncertainClient,
    strategyId: "trend_follow",
  });
  await uncertain.start();
  await uncertain.trade({ type: "CALL", reason: "uncertain settlement" });
  assert(uncertain.risk.killSwitch && uncertain.pendingTrade);
  await assert.rejects(() => uncertain.start(), /reconciliation/);
  const store = new TradingStateStore(
    fs.mkdtempSync(path.join(os.tmpdir(), "quant-state-")),
  );
  store.save("one@test.com", "VRTC_TEST", uncertain.exportState());
  assert.equal(
    store.load("two@test.com", "VRTC_TEST"),
    null,
    "other tenant cannot share state",
  );
  const rebooted = new TraderEngine({
    client: stub(),
    strategyId: "trend_follow",
    state: store.load("one@test.com", "VRTC_TEST"),
  });
  await assert.rejects(() => rebooted.start(), /reconciliation/);
  console.log(
    "PASS execution: stop/kill quote races, oversized quotes, uncertain settlements and isolated durable state.",
  );

  // Causal probe: signal sees exactly the observed prefix; entries are delayed and never overlap.
  const prices = Array.from({ length: 500 }, (_, i) => 100 + i * 0.01);
  const probe = {
    warmup: 2,
    duration: 3,
    durationUnit: "t",
    signal(history) {
      assert.equal(
        history.at(-1),
        prices[Math.round((history.at(-1) - 100) * 100)],
      );
      assert(history.length <= 200);
      return { type: "CALL" };
    },
  };
  const sim = simulate(prices, probe, 100, 300, {
    risk: { maxTradesPerDay: 1000 },
  });
  assert(sim.trades > 0);
  for (let i = 0; i < sim.tradesDetail.length; i++) {
    const t = sim.tradesDetail[i];
    assert.equal(t.entryIndex, t.decisionIndex + 1);
    assert.equal(t.exitIndex, t.entryIndex + 3);
    assert(t.exitIndex < 300);
    if (i) assert(t.decisionIndex > sim.tradesDetail[i - 1].exitIndex);
  }
  const altered = [...prices];
  altered.fill(1, 300);
  assert.deepEqual(
    simulate(altered, probe, 100, 300, { risk: { maxTradesPerDay: 1000 } }),
    sim,
    "future changes cannot affect past trades",
  );
  for (const strategyId of Object.keys(STRATEGIES).filter((id) => !STRATEGIES[id].candleOnly && !STRATEGIES[id].xmlBot)) {
    const a = backtest({ prices, strategyId });
    const b = backtest({
      prices: [...prices.slice(0, 350), ...Array(150).fill(90)],
      strategyId,
    });
    assert.deepEqual(
      a.inSample,
      b.inSample,
      strategyId + " holdout cannot change development results",
    );
    assert(
      a.trades.every(
        (t) => t.decisionIndex >= a.splitIndex && t.exitIndex < prices.length,
      ),
    );
  }
  const flat = backtest({
    prices: Array(500).fill(100),
    strategyId: "trend_follow",
  });
  assert.equal(flat.outOfSample.trades, 0);
  assert.equal(flat.outOfSample.winRatePct, null);
  assert.throws(() =>
    backtest({ prices: [1, NaN], strategyId: "trend_follow" }),
  );
  assert.throws(() =>
    backtest({ prices, strategyId: "trend_follow", entryDelayTicks: 0 }),
  );
  console.log(
    "PASS backtest: delayed entries, no overlapping positions, split isolation, no future leakage, zero trades and invalid input.",
  );

  // Simultaneous HTTP starts: the account slot must be reserved while connect is awaiting I/O.
  const app = express(),
    brokerConnect = deferred(),
    brokerConnecting = deferred(),
    clients = [],
    io = { of: () => ({ to: () => ({ emit() {} }), on() {} }) };
  let holdConnect = false;
  const setup = setupQuantgent(app, io, {
    root: fs.mkdtempSync(path.join(os.tmpdir(), "quant-race-")),
    clientFactory: () => {
      const c = stub();
      clients.push(c);
      if (holdConnect)
        c.connect = () => {
          brokerConnecting.resolve();
          return brokerConnect.promise;
        };
      return c;
    },
  });
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    let cookie = "";
    const call = async (route, body) => {
      const r = await fetch(base + "/api/quant/" + route, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify(body || {}),
      });
      if (r.headers.get("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      return { status: r.status, data: await r.json() };
    };
    assert.equal(
      (await call("backtest", { prices, strategyId: "trend_follow" })).status,
      401,
    );
    await call("signup", {
      email: "race@test.com",
      password: "test-password123",
    });
    assert.equal(
      (await call("backtest", { prices, strategyId: "trend_follow" })).status,
      200,
    );
    await call("connect-deriv", { token: "demo-token-12345" });
    holdConnect = true;
    const first = call("start", { strategyId: "trend_follow" });
    await Promise.race([
      brokerConnecting.promise,
      new Promise((_, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Broker connection was not reached")),
          2000,
        );
        timer.unref();
      }),
    ]);
    assert(setup.engines.has("race@test.com"));
    const second = await call("start", { strategyId: "trend_follow" });
    assert.equal(second.status, 400);
    brokerConnect.resolve(clients.at(-1).authorized);
    assert.equal((await first).status, 200);
    assert.equal(
      clients.length,
      2,
      "verification client plus exactly one trading client",
    );
    const active = setup.engines.get("race@test.com");
    const settlement = deferred();
    let bought = false;
    active.client.buyAndSettle = () => {
      bought = true;
      return settlement.promise;
    };
    const trade = active.engine.trade({
      type: "CALL",
      reason: "stop during settlement",
    });
    await tick();
    assert(bought);
    assert.equal((await call("stop")).status, 200);
    assert.equal(
      active.client.closed,
      undefined,
      "keep broker socket until settlement",
    );
    assert.equal(
      (await call("start", { strategyId: "trend_follow" })).status,
      400,
      "cannot replace an unsettled session",
    );
    settlement.resolve({ profit: -2 });
    await trade;
    await tick();
    assert.equal(active.client.closed, true);
    assert.equal(setup.engines.size, 0);
    assert.equal(
      (
        await call("start", {
          strategyId: "trend_follow",
          risk: { dailyLossLimitPct: 1, tradeCooldownSeconds: 0 },
        })
      ).status,
      400,
      "persisted losses still count after restart",
    );
  } finally {
    await new Promise((r) => server.close(r));
  }
  console.log(
    "PASS routes: authenticated research, concurrent start reservation, settlement draining, no overlap and persistent loss caps.",
  );
  console.log("PASS: Quantgent quantitative research and execution safety.");
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
