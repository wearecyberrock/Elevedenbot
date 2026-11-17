"use strict";
const express = require("express"),
  path = require("path"),
  { randomBytes } = require("crypto");
const {
  WorkspaceStore,
  validSymbol,
  isEquitySymbol,
} = require("./workspaceStore");
const { analyzeCandles, validateCandles } = require("./chartAnalysis");
const { reconcile } = require("./reconciliation");
const { compareStrategies } = require("./strategyComparison");
const { detectAllPatterns } = require("./patterns");
const { scoreConfluence } = require("./confluenceEngine");
const { generatePineScript } = require("./pineGenerator");
const { PlotHistoryStore } = require("./plotHistoryStore");
const { PatternPerformance } = require("./patternPerformance");
const { analyzeWithAI } = require("./aiAnalyzer");

function registerWorkstation(app, ctx) {
  const {
    accounts,
    engines,
    stateStore,
    clientFactory,
    need,
    wrap,
    startSession,
    stopEngine,
    sanitizeRisk,
    options = {},
  } = ctx;
  const workspace =
    options.workspace ||
    new WorkspaceStore(path.join(accounts.dir, "workspaces"));
  const plotHistory =
    options.plotHistory ||
    new PlotHistoryStore({ stateDir: accounts?.dir || null });
  const patternPerformance =
    options.patternPerformance ||
    new PatternPerformance({ stateDir: accounts?.dir || null });
  const quotes = new Map(),
    busy = ctx.operationLocks,
    limits = new Map(),
    marketCache = new Map(),
    snapshotCache = options.snapshotCache || new Map(),
    json = express.json({ limit: "1mb" });
  function throttle(u, lane, ms) {
    const key = u.email + ":" + lane,
      now = Date.now();
    if (now - (limits.get(key) || 0) < ms)
      throw new Error("Please wait before repeating this request.");
    limits.set(key, now);
  }
  async function withBroker(u, fn) {
    const shared = engines.get(u.email);
    if (shared?.engine) return fn(shared.client);
    const appId = u.deriv?.appId || u.appId || process.env.DERIV_APP_ID;
    if (!appId)
      throw new Error("Add your Deriv application ID in Connections first.");
    const client = clientFactory({
      token: accounts.derivToken(u.email) || undefined,
      appId,
    });
    try {
      await client.connect();
      return await fn(client);
    } finally {
      client.close();
    }
  }
  function enrichCandles(symbol, candles, granularity) {
    let detection = null;
    let confluence = null;
    let pineScript = "";
    try {
      const prev = snapshotCache.get(symbol + ":" + granularity);
      detection = detectAllPatterns(candles, {
        symbol,
        previousPatterns: prev?.detection?.patterns,
      });
      confluence = scoreConfluence(candles, {
        symbol,
        detection,
        patternPerformance,
      });
      pineScript = generatePineScript({
        symbol,
        timeframe: String(granularity) + "s",
        candles,
        detection,
        confluence,
      });
      snapshotCache.set(symbol + ":" + granularity, {
        candles,
        detection,
        confluence,
        pineScript,
        at: Date.now(),
      });
    } catch {
      // keep endpoint resilient on short or degenerate fixtures
    }
    return { detection, confluence, pineScript };
  }
  app.get("/api/quant/chart-lib.js", (req, res) =>
    res.sendFile(
      path.join(
        path.dirname(require.resolve("lightweight-charts/package.json")),
        "dist/lightweight-charts.standalone.production.js",
      ),
    ),
  );
  for (const asset of ["workstation.js", "workstation.css", "guide.js"])
    app.get("/api/quant/assets/" + asset, (req, res) =>
      res.sendFile(path.join(__dirname, "public", asset)),
    );
  // Every Deriv market, grouped: real markets (forex, metals, energy, indices, crypto) and synthetic ones.
  app.get(
    "/api/quant/markets",
    wrap((req, res) => { need(req); res.json(require("./markets").catalog.grouped()); }),
  );
  app.get(
    "/api/quant/workspace",
    wrap((req, res) => res.json(workspace.get(need(req).email))),
  );
  app.post(
    "/api/quant/workspace",
    json,
    wrap((req, res) => res.json(workspace.update(need(req).email, req.body))),
  );
  app.post(
    "/api/quant/settings",
    json,
    wrap((req, res) => {
      const u = need(req);
      if (!/^\d{1,12}$/.test(String(req.body.appId || "")))
        throw new Error("Enter your numeric Deriv application ID.");
      u.appId = String(req.body.appId);
      accounts._save();
      res.json({ user: accounts.public(u) });
    }),
  );
  app.get(
    "/api/quant/market",
    wrap(async (req, res) => {
      const u = need(req),
        symbol = String(req.query.symbol || "R_100");
      if (!validSymbol(symbol)) throw new Error("Unsupported market.");
      if (isEquitySymbol(symbol)) {
        const item = workspace.get(u.email).imports[symbol];
        if (!item) throw new Error("Import OHLCV data for this equity first.");
        const enriched = enrichCandles(symbol, item.candles, 86400);
        res.json({
          symbol,
          source: item.source,
          currency: item.currency,
          execution: false,
          importedAt: item.importedAt,
          candles: item.candles,
          analysis: analyzeCandles(item.candles),
          patterns: enriched.detection,
          confluence: enriched.confluence,
          pineScript: enriched.pineScript,
          asOf: item.candles.at(-1).time,
        });
        return;
      }
      const granularity = Number(req.query.granularity || 60);
      const key = u.email + ":" + symbol + ":" + granularity;
      let cached = marketCache.get(key);
      if (!cached || Date.now() - cached.at > 5000) {
        if (marketCache.size >= 256)
          marketCache.delete(marketCache.keys().next().value);
        cached = {
          at: Date.now(),
          promise: withBroker(u, (c) =>
            c.history(symbol, { count: 300, style: "candles", granularity }),
          ),
        };
        marketCache.set(key, cached);
      }
      let rows;
      try {
        rows = await cached.promise;
      } catch (e) {
        marketCache.delete(key);
        throw e;
      }
      const candles = validateCandles(rows).filter(
        (c) => c.time + granularity <= Date.now() / 1000,
      );
      if (candles.length < 30)
        throw new Error("Not enough closed broker candles for chart analysis.");
      const enriched = enrichCandles(symbol, candles, granularity);
      res.json({
        symbol,
        source: "Deriv WebSocket historical candles",
        currency: null,
        execution: true,
        granularity,
        candles,
        analysis: analyzeCandles(candles),
        patterns: enriched.detection,
        confluence: enriched.confluence,
        pineScript: enriched.pineScript,
        asOf: candles.at(-1).time,
        observedAt: Date.now(),
      });
    }),
  );
  app.get(
    "/api/quant/patterns",
    wrap(async (req, res) => {
      need(req);
      const symbol = String(req.query.symbol || "frxXAUUSD");
      const granularity = Number(req.query.granularity || 900);
      const liveEngine = engines.get(need(req).email)?.engine;
      let snap = snapshotCache.get(symbol + ":" + granularity);
      if (!snap && liveEngine?.symbol === symbol && liveEngine?.candles?.length >= 25) {
        const enriched = enrichCandles(symbol, liveEngine.candles, liveEngine.granularity);
        snap = { candles: liveEngine.candles, ...enriched };
      }
      res.json({
        symbol,
        granularity,
        patterns: snap?.detection || null,
        confluence: snap?.confluence || null,
        pineScript: snap?.pineScript || "",
      });
    }),
  );
  app.get(
    "/api/quant/plot-history",
    wrap((req, res) => {
      need(req);
      if (req.query.snapshotId) {
        const entry = plotHistory.getById(String(req.query.snapshotId));
        if (!entry) return res.status(404).json({ error: "Snapshot not found" });
        return res.json({ snapshot: entry });
      }
      const limit = Math.min(200, Math.max(1, Number(req.query.limit || 30)));
      const symbol = req.query.symbol ? String(req.query.symbol) : null;
      const withOutcomeOnly = req.query.withOutcomeOnly === "true" || req.query.withOutcomeOnly === "1";
      const includePine = req.query.includePine !== "false" && req.query.includePine !== "0";
      res.json({
        entries: plotHistory.query({ limit, symbol, withOutcomeOnly, includePine }),
      });
    }),
  );
  app.get(
    "/api/quant/pattern-performance",
    wrap((req, res) => {
      need(req);
      res.json(patternPerformance.getReport());
    }),
  );
  app.post(
    "/api/quant/ai-analyze-history",
    json,
    wrap(async (req, res) => {
      const u = need(req);
      const symbol = String(req.body?.symbol || "frxXAUUSD");
      const granularity = Number(req.body?.granularity || 900);
      const candlesInput = Array.isArray(req.body?.candles) ? validateCandles(req.body.candles) : null;
      const liveEngine = engines.get(u.email)?.engine;
      const snap = candlesInput?.length >= 25
        ? enrichCandles(symbol, candlesInput, granularity)
        : snapshotCache.get(symbol + ":" + granularity) ||
          (liveEngine?.candles?.length >= 25
            ? enrichCandles(liveEngine.symbol, liveEngine.candles, liveEngine.granularity)
            : null);

      const detection = snap?.detection || liveEngine?.lastDetection || null;
      const confluence = snap?.confluence || liveEngine?.lastConfluence || null;
      const pineScript = snap?.pineScript || liveEngine?.lastPineScript || "";
      const historicalSummaries = plotHistory.summarizeForAI(Number(req.body?.historyLimit || 12));
      const performanceReport = patternPerformance.getReport();

      const analysis = await analyzeWithAI(
        {
          symbol,
          timeframe: String(granularity) + "s",
          detection,
          confluence,
          pineScript,
          historicalSummaries,
          performanceReport,
        },
        { llm: options.aiLlm || null }
      );

      if (detection && req.body?.recordSnapshot !== false) {
        plotHistory.recordSnapshot({
          symbol,
          timeframe: String(granularity) + "s",
          barTime: detection.barTime,
          price: detection.price,
          detection,
          confluence,
          pineScript,
          aiVerdict: analysis,
          reason: "ai_history_review",
        });
      }

      res.json({
        symbol,
        granularity,
        analysis,
        confluence,
        pineScript,
        historyCount: historicalSummaries.length,
        performance: performanceReport,
      });
    }),
  );
  app.post(
    ["/api/quant/jse/import", "/api/quant/equities/import"],
    json,
    wrap((req, res) => {
      const u = need(req);
      res.json({
        symbol: req.body.symbol,
        ...workspace.import(u.email, req.body),
        execution: false,
      });
    }),
  );
  app.get(
    "/api/quant/history",
    wrap(async (req, res) => {
      const u = need(req);
      throttle(u, "history", 2000);
      const end = req.query.end ? Number(req.query.end) : "latest";
      if (
        end !== "latest" &&
        (!Number.isInteger(end) || end < 1 || end > Date.now() / 1000 + 60)
      )
        throw new Error("Invalid historical end time.");
      const symbol = String(req.query.symbol || "R_100");
      const history = await withBroker(u, (c) =>
        c.history(symbol, { count: 5000, end }),
      );
      res.json({
        ...history,
        symbol,
        source: "Deriv historical ticks",
        downloadedAt: Date.now(),
      });
    }),
  );
  // The recorded pattern study (research/reports/pattern_evidence.json, made offline by tools/pattern-evidence.js).
  app.get(
    "/api/quant/research/patterns",
    wrap((req, res) => {
      need(req);
      res.json(require("./researchGates").readJson("pattern_evidence.json") || { sets: {} });
    }),
  );
  app.post(
    "/api/quant/research/compare",
    json,
    wrap((req, res) => {
      const u = need(req);
      throttle(u, "compare", 3000);
      res.json(
        compareStrategies({ ...req.body, risk: sanitizeRisk(req.body.risk) }),
      );
    }),
  );
  app.get(
    "/api/quant/account",
    wrap(async (req, res) => {
      const u = need(req);
      if (!u.deriv) throw new Error("Connect your Deriv account.");
      throttle(u, "account", 2000);
      const data = await withBroker(u, async (c) => ({
        balance: await c.balance(),
        portfolio: await c.portfolio(),
        statement: await c.statement(50),
      }));
      res.json({ ...data, saved: stateStore.load(u.email, u.deriv.loginid) });
    }),
  );
  app.post(
    "/api/quant/order/quote",
    json,
    wrap(async (req, res) => {
      const u = need(req);
      throttle(u, "quote", 1000);
      let entry = engines.get(u.email);
      const symbol = String(req.body.symbol || "R_100");
      if (!require("./markets").catalog.isValid(symbol))
        throw new Error("Only supported Deriv markets can be traded here.");
      if (
        entry &&
        (entry.engine?.mode !== "manual" || entry.engine.symbol !== symbol)
      )
        throw new Error(
          "Stop the current session before opening this order ticket.",
        );
      if (!entry)
        entry = await startSession(u, {
          mode: "manual",
          strategyId: "trend_follow",
          symbol,
          risk: req.body.risk,
          liveConfirmation: req.body.liveConfirmation,
        });
      const engine = entry.engine;
      if (!engine.running || engine.inTrade || engine.pendingTrade)
        throw new Error(
          "Session is stopped or a previous contract is unresolved.",
        );
      Object.assign(engine.risk, sanitizeRisk(req.body.risk));
      engine.save();
      const type = String(req.body.type),
        duration = Number(req.body.duration),
        stake = Number(req.body.stake);
      if (engine.contract === "multiplier") {
        // Gold and other candle markets: an Up/Down Multiplier. The stake field is the money at risk at the
        // stop-loss; the stop sits 1.5 ATR away and the take-profit at 2R (or the R:R asked for).
        if (!["MULTUP", "MULTDOWN"].includes(type)) throw new Error("Choose Up or Down.");
        const gateM = await engine.availableBudget();
        if (!gateM.allowed) throw new Error(gateM.reason);
        const risk = Math.min(stake, gateM.stake);
        if (!Number.isFinite(risk) || risk < 0.1) throw new Error("Risk must be at least 0.10 and within your current budget (" + gateM.stake + ").");
        const atr = require("./structure").atr(engine.candles.map(require("./structure").norm)).at(-1);
        if (!(atr > 0)) throw new Error("Not enough candles to place a stop yet.");
        const rr = Math.min(5, Math.max(1, Number(req.body.rr) || 2));
        const signal = { type, stopDistance: 1.5 * atr, rr, reason: "User-confirmed order ticket (stop 1.5 ATR, target " + rr + "R)" };
        const entryPx = engine.lastPrice || engine.forming?.close || engine.candles.at(-1)?.close;
        let order = engine.multiplierOrder(signal, risk, engine.stats.balance, entryPx);
        if (order.skip) throw new Error(order.skip);
        let proposal = await engine.quoteMultiplier(signal, order);
        if (!proposal) { order = engine.multiplierOrder(signal, risk, engine.stats.balance, entryPx); if (order.skip) throw new Error(order.skip); proposal = await engine.quoteMultiplier(signal, order); }
        if (!proposal) throw new Error("The broker refused the multiplier values.");
        for (const [id, q] of quotes) if (q.expiresAt < Date.now() || q.email === u.email) quotes.delete(id);
        const id = randomBytes(20).toString("hex"), expiresAt = Date.now() + 20000;
        proposal.validUntil = expiresAt;
        quotes.set(id, { email: u.email, entry, proposal, signal, stake: risk, expiresAt, multiplier: true });
        return res.json({ quoteId: id, expiresAt, symbol, type, contract: "multiplier", stake: proposal.ask, multiplier: order.multiplier,
          stopLoss: proposal.stopLoss, takeProfit: proposal.takeProfit, stopOut: proposal.stopOut, commission: proposal.commission,
          account: engine.account.loginid, isVirtual: engine.account.isVirtual, currency: engine.account.currency });
      }
      if (
        !["CALL", "PUT"].includes(type) ||
        !Number.isInteger(duration) ||
        duration < 5 ||
        duration > 10
      )
        throw new Error("Choose Rise/Fall and 5–10 ticks.");
      const gate = await engine.availableBudget();
      if (!gate.allowed) throw new Error(gate.reason);
      if (
        !Number.isFinite(stake) ||
        stake < 0.01 ||
        stake > gate.stake + 1e-9 ||
        Math.abs(stake * 100 - Math.round(stake * 100)) > 1e-7
      )
        throw new Error(
          "Stake must be whole cents within your current risk budget (" +
            gate.stake +
            ").",
        );
      const proposal = await entry.client.proposal({
        type,
        amount: stake,
        symbol,
        duration,
        durationUnit: "t",
        currency: engine.account.currency,
      });
      const { payoutMath } = require("./statistics");
      const math = payoutMath(proposal.ask, proposal.payout);
      if (proposal.ask > stake + 1e-9)
        throw new Error("Quoted price exceeds the requested stake.");
      for (const [id, q] of quotes)
        if (q.expiresAt < Date.now() || q.email === u.email) quotes.delete(id);
      const id = randomBytes(20).toString("hex"),
        expiresAt = Date.now() + 20000;
      proposal.validUntil = expiresAt;
      quotes.set(id, {
        email: u.email,
        entry,
        proposal,
        signal: {
          type,
          duration,
          durationUnit: "t",
          reason: "User-confirmed order ticket",
        },
        stake,
        expiresAt,
      });
      res.json({
        quoteId: id,
        expiresAt,
        symbol,
        type,
        duration,
        stake: proposal.ask,
        payout: proposal.payout,
        netWin: math.netWin,
        breakEvenWinRatePct: math.breakEvenWinRate * 100,
        account: engine.account.loginid,
        isVirtual: engine.account.isVirtual,
        currency: engine.account.currency,
      });
    }),
  );
  app.post(
    "/api/quant/order/buy",
    json,
    wrap(async (req, res) => {
      const u = need(req),
        id = String(req.body.quoteId || ""),
        q = quotes.get(id);
      if (!q || q.email !== u.email)
        throw new Error("Quote not found. Request a fresh quote.");
      if (q.expiresAt < Date.now()) {
        quotes.delete(id);
        throw new Error("Quote expired. Request a fresh quote.");
      }
      if (
        engines.get(u.email) !== q.entry ||
        !q.entry.engine.running ||
        q.entry.engine.inTrade ||
        q.entry.engine.pendingTrade
      )
        throw new Error("Session changed or another contract is active.");
      if (
        !q.entry.engine.account.isVirtual &&
        req.body.liveConfirmation !== q.entry.engine.account.loginid
      )
        throw new Error("Confirm the exact live account ID before purchase.");
      const gate = q.entry.engine.risk.allows(q.entry.engine.stats.balance);
      if (!gate.allowed || (q.multiplier ? (q.proposal.stopLoss?.amount ?? Infinity) > gate.stake + 0.01 : q.proposal.ask > gate.stake + 1e-9))
        throw new Error(
          gate.reason || "Risk budget changed. Request a new quote.",
        );
      quotes.delete(id); // single-use intent, consumed before any network operation
      const pending = q.entry.engine.trade(q.signal, {
        proposal: q.proposal,
        requestedStake: q.stake,
      });
      pending.catch(() => {});
      res.status(202).json({ accepted: true, status: q.entry.engine.status() });
    }),
  );
  app.post(
    "/api/quant/reconcile",
    json,
    wrap(async (req, res) => {
      const u = need(req);
      if (!u.deriv) throw new Error("Connect the same Deriv account first.");
      if (engines.has(u.email) || busy.has(u.email))
        throw new Error("Stop the session before reconciling.");
      busy.add(u.email);
      try {
        const state = stateStore.load(u.email, u.deriv.loginid);
        const result = await withBroker(u, (c) =>
          reconcile({
            state,
            client: c,
            contractId: req.body.contractId,
            persist: (v) => stateStore.save(u.email, u.deriv.loginid, v),
          }),
        );
        res.json(result);
      } finally {
        busy.delete(u.email);
      }
    }),
  );
}
module.exports = { registerWorkstation };
