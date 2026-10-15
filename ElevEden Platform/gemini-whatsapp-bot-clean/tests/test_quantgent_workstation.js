"use strict";
const assert = require("assert/strict"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  http = require("http"),
  { EventEmitter } = require("events"),
  express = require("express");
const {
  analyzeCandles,
  pivots,
  validateCandles,
} = require("../modules/quantgent/chartAnalysis");
const {
  compareStrategies,
} = require("../modules/quantgent/strategyComparison");
const { setupQuantgent } = require("../modules/quantgent/quantRoutes");
const { DerivClient } = require("../modules/quantgent/derivClient");
const { WebSocketServer } = require("ws");
const candles = () =>
  Array.from({ length: 100 }, (_, i) => ({
    time: 1700000000 + i * 60,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 0,
  }));
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
};
const tick = () => new Promise((r) => setImmediate(r));
function fixtureFactory(log, chartSource = candles) {
  return ({ token }) => {
    const c = new EventEmitter();
    c.authorized = {
      loginid: token?.startsWith("live") ? "CR12345" : "VRTC12345",
      currency: "USD",
      balance: 100,
      isVirtual: !token?.startsWith("live"),
    };
    c.connect = async () => c.authorized;
    c.balance = async () => ({
      balance: 100,
      currency: "USD",
      loginid: c.authorized.loginid,
    });
    c.marketStatus=async()=>({siteStatus:"up",available:true,checkedAt:Date.now()});
    c.subscribeTicks = async () => async () => {};
    c.history = async (symbol, o) =>
      o.style === "candles"
        ? chartSource()
        : {
            prices: Array.from(
              { length: 500 },
              (_, i) => 100 + Math.sin(i / 8),
            ),
            times: Array.from({ length: 500 }, (_, i) => 1700000000 + i * 2),
            pipSize: 2,
          };
    c.proposal = async (o) => ({
      id: "proposal-" + log.length,
      ask: o.amount,
      payout: o.amount * 1.95,
    });
    c.buyAndSettle = async (o) => {
      log.push(o);
      c.emit("bought", { contractId: 12345, transactionId: 789 });
      return { contractId: 12345, profit: -o.maxPrice };
    };
    c.portfolio = async () => [];
    c.statement = async () => [
      {
        transaction_time: 1700000000,
        action_type: "buy",
        contract_id: 12345,
        amount: -0.35,
      },
    ];
    c.contract = async (id) => ({
      contract_id: Number(id),
      underlying: "R_100",
      contract_type: "CALL",
      buy_price: 0.35,
      purchase_time: Math.floor(Date.now() / 1000),
      is_sold: 1,
      profit: -0.35,
    });
    c.close = () => (c.closed = true);
    return c;
  };
}
async function startFixture({ chartSource = candles } = {}) {
  const log = [],
    app = express(),
    root = fs.mkdtempSync(path.join(os.tmpdir(), "quant-workstation-")),
    io = { of: () => ({ to: () => ({ emit() {} }), on() {} }) };
  app.use("/eden", express.static(path.join(__dirname, "../public/eden")));
  const setup = setupQuantgent(app, io, {
    root,
    clientFactory: fixtureFactory(log, chartSource),
  });
  app.get("/socket.io/socket.io.js", (q, r) =>
    r.type("js").send("window.io=()=>({on(){},disconnect(){}});"),
  );
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    app,
    server,
    setup,
    root,
    log,
    base: "http://127.0.0.1:" + server.address().port,
  };
}
async function main() {
  const a = analyzeCandles(candles());
  assert(Math.abs(a.atr14 - 2) < 1e-10);
  assert.equal(a.rsi14, 50);
  assert.equal(a.channel.slope, 0);
  assert.equal(a.vwap, null);
  const spiked = candles();
  spiked[6].high = 120;
  assert(!pivots(spiked.slice(0, 9)).some((p) => p.index === 6));
  const pivot = pivots(spiked.slice(0, 10)).find((p) => p.index === 6);
  assert(pivot && pivot.confirmedAt === spiked[9].time);
  assert.throws(() =>
    validateCandles([{ ...candles()[0], close: 999 }, candles()[1]]),
  );
  const compare = compareStrategies({
    prices: Array.from({ length: 500 }, (_, i) => 100 + Math.sin(i / 7)),
  });
  assert.equal(compare.results.length, 6);
  assert(compare.results.filter((r) => r.legacy).length === 2);
  assert(compare.results.every((r) => r.windows.length === 3));
  assert.equal(compare.dataset.kind,'unverified');
  assert.equal(compareStrategies({prices:Array(100).fill(100),datasetKind:'generated-practice'}).dataset.kind,'generated-practice');
  assert.throws(()=>compareStrategies({prices:Array(100).fill(100),datasetKind:'verified-live-data'}));
  console.log(
    "PASS chart mathematics: ATR, flat RSI, missing volume, confirmed-pivot delay and six-strategy comparison.",
  );
  const wss = new WebSocketServer({ port: 0 });
  wss.on("connection", (ws) =>
    ws.on("message", (raw) => {
      const m = JSON.parse(raw),
        r = { req_id: m.req_id };
      if (m.ticks_history && m.style === "candles")
        r.candles = candles().map((c) => ({ ...c, epoch: c.time }));
      else if (m.ticks_history)
        r.history = {
          prices: ["100.10", "100.20"],
          times: [1700000000, 1700000002],
        };
      else if (m.portfolio) r.portfolio = { contracts: [] };
      else if (m.buy)
        r.error = { code: "PriceMoved", message: "Price rejected" };
      ws.send(JSON.stringify(r));
    }),
  );
  const client = new DerivClient({
    appId: "test",
    url: "ws://127.0.0.1:" + wss.address().port,
  });
  try {
    await client.connect();
    assert.equal(
      (await client.history("R_100", { style: "candles", count: 100 })).length,
      100,
    );
    assert.equal(
      (await client.history("R_100", { count: 2 })).prices[1],
      100.2,
    );
    assert.deepEqual(await client.portfolio(), []);
    await assert.rejects(
      () => client.buyAndSettle({ proposalId: "rejected", maxPrice: 1 }),
      (e) => e.orderRejected === true,
    );
  } finally {
    client.close();
    await new Promise((r) => wss.close(r));
  }
  console.log(
    "PASS Deriv wire adapter: candle/tick history, portfolio, local proxy exemption and validation.",
  );
  const f = await startFixture();
  let cookie = "";
  const call = async (route, body, jar = cookie) => {
    const r = await fetch(f.base + "/api/quant/" + route, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", cookie: jar },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.headers.get("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    return { code: r.status, data: await r.json() };
  };
  try {
    assert.equal((await call("workspace")).code, 401);
    await call("signup", {
      email: "desk@example.com",
      password: "test-password123",
    });
    const ownerCookie = cookie;
    const html = await fetch(f.base + "/quantgent/trader");
    assert.equal(html.status, 200);
    assert((await html.text()).includes("TradingView"));
    assert.equal((await fetch(f.base + "/api/quant/chart-lib.js")).status, 200);
    assert.equal((await call("settings", { appId: "12345" })).code, 200);
    const m = await call("market?symbol=R_100&granularity=60");
    assert.equal(m.code, 200);
    assert(Math.abs(m.data.analysis.atr14 - 2) < 1e-10);
    assert.equal((await call("market?symbol=http://127.0.0.1")).code, 400);
    assert.equal(
      (
        await call("jse/import", {
          symbol: "JSE:NCBFG",
          candles: candles(),
          source: "Fixture broker export",
          currency: "JMD",
        })
      ).code,
      200,
    );
    assert.equal(
      (
        await call("workspace", {
          symbol: "JSE:NCBFG",
          drawings: [
            { kind: "horizontal", points: [{ time: 1700000000, price: 100 }] },
          ],
          journalNote: "My thesis <script>not executable</script>",
        })
      ).code,
      200,
    );
    assert.equal(
      (await call("workspace")).data.drawings["JSE:NCBFG"].length,
      1,
    );
    assert.equal((await call('equities/import',{symbol:'US:AAPL',candles:candles(),source:'Fixture US export',currency:'USD'})).code,200);
    assert.equal((await call('market?symbol=US:AAPL')).data.execution,false);
    assert.equal((await call('equities/import',{symbol:'US:AAPL',candles:candles(),source:'Fixture US export',currency:'JMD'})).code,400);
    const connected = await call("connect-deriv", {
      appId: "12345",
      token: "demo-token-for-fixture",
    });
    assert.equal(connected.code, 200);
    assert(!JSON.stringify(connected.data).includes("demo-token-for-fixture"));
    assert(
      !fs
        .readFileSync(path.join(f.root, "traders.json"), "utf8")
        .includes("demo-token-for-fixture"),
    );
    const quote = await call("order/quote", {
      symbol: "R_100",
      type: "CALL",
      duration: 5,
      stake: 0.35,
      risk: { tradeCooldownSeconds: 0 },
    });
    assert.equal(quote.code, 200);
    assert.equal(f.log.length, 0, "preview does not buy");
    assert(quote.data.breakEvenWinRatePct > 51);
    const bought = await call("order/buy", { quoteId: quote.data.quoteId });
    assert.equal(bought.code, 202);
    await tick();
    assert.equal(f.log.length, 1);
    assert.equal(
      (await call("order/buy", { quoteId: quote.data.quoteId })).code,
      400,
      "intent cannot be replayed",
    );
    const status = (await call("status")).data.status;
    assert.equal(status.mode, "manual");
    assert.equal(status.stats.losses, 1);
    assert.equal(status.recentTrades[0].contractId, "12345");
    await call("stop", {});
    const account = (await call("account")).data;
    assert.equal(account.saved.stats.losses, 1);
    assert.equal(account.statement.length, 1);
    const rec = account.saved;
    rec.pendingTrade = {
      contractId: "99999",
      symbol: "R_100",
      type: "CALL",
      stake: 0.35,
      submittedAt: Date.now(),
    };
    const { TradingStateStore } = require("../modules/quantgent/tradingState");
    const store = new TradingStateStore(path.join(f.root, "trading-state"));
    store.save("desk@example.com", "VRTC12345", rec);
    assert.equal(
      (await call("reconcile", { contractId: "22222" })).code,
      400,
      "reject wrong contract",
    );
    const reconciled = await call("reconcile", { contractId: "99999" });
    assert.equal(reconciled.code, 200);
    assert(reconciled.data.resolved);
    assert.equal(reconciled.data.status.stats.losses, 2);
    assert(reconciled.data.status.risk.killSwitch);
    await call("signup", {
      email: "other@example.com",
      password: "test-password123",
    });
    const other = await call("workspace");
    assert.equal(other.data.journal.length, 0);
    assert.equal(other.data.imports["JSE:NCBFG"], undefined);
    assert.equal(
      (
        await call("connect-deriv", {
          appId: "12345",
          token: "demo-other-token",
        })
      ).code,
      400,
      "same broker account cannot evade prior risk state through another user",
    );
    cookie = ownerCookie;
    await call("connect-deriv", {
      appId: "12345",
      token: "live-token-fixture",
    });
    assert.equal(
      (await call("start", { strategyId: "trend_follow" })).code,
      400,
      "no live access by default",
    );
    f.setup.accounts.approveLive("desk@example.com", true);
    assert.equal(
      (await call("start", { strategyId: "trend_follow" })).code,
      400,
      "live account ID confirmation required",
    );
    assert.equal(
      (
        await call("start", {
          strategyId: "digit_differ",
          liveConfirmation: "CR12345",
        })
      ).code,
      400,
      "digit baseline remains demo only",
    );
    const live = await call("start", {
      strategyId: "trend_follow",
      liveConfirmation: "CR12345",
    });
    assert.equal(live.code, 200);
    await call("stop", {});
    assert.equal(
      f.log.length,
      1,
      "starting a fixture without ticks does not place an order",
    );
    console.log(
      "PASS workstation routes: chart assets, credentials, imported JSE data, drawings, tenant isolation, quote-before-buy, replay rejection, journal, broker reconciliation and explicit live permissions.",
    );
  } finally {
    for (const { engine, client } of f.setup.engines.values()) {
      if (engine) await engine.stop();
      client.close();
    }
    await new Promise((r) => f.server.close(r));
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
module.exports = { startFixture, candles };
