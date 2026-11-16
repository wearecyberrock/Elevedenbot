'use strict';
const { EventEmitter } = require('events');
const { STRATEGIES } = require('./strategies');
const { RiskEngine } = require('./riskEngine');
const { wilson, payoutMath } = require('./statistics');
const { MarketContext } = require('./marketContext');
const { catalog } = require('./markets');
const structure = require('./structure');
const { detectAllPatterns } = require('./patterns');
const { scoreConfluence, checkEarlyExit } = require('./confluenceEngine');
const { generatePineScript } = require('./pineGenerator');

class TraderEngine extends EventEmitter {
  constructor({ client, strategyId, symbol = 'R_100', risk = {}, maxHistory = 200, state = null, persist = () => {}, mode = 'auto', adaptiveRisk = false,
    contract = null, granularity = 3600, maxHoldBars = 24, maxExposurePct = 10, plotHistory = null, patternPerformance = null, enableEarlyExit = null } = {}) {
    super();
    this.client = client; this.strategy = Object.hasOwn(STRATEGIES, strategyId) ? STRATEGIES[strategyId] : null;
    if (this.strategy?.instantiate) this.strategy = this.strategy.instantiate();   // bots keep per-session state
    if (!this.strategy) throw new Error('Unknown strategy: ' + strategyId);
    this.strategyId = strategyId; this.symbol = symbol; this.prices = []; this.times = []; this.mode = mode;
    // Contract per market: synthetic indices trade Rise/Fall on ticks, every other market (gold first)
    // trades Multipliers on closed candles with a broker-side stop-loss and take-profit.
    this.contract = contract || (this.strategy.candleOnly ? 'multiplier' : catalog.contractMode(symbol));
    if (!['risefall', 'multiplier'].includes(this.contract)) throw new Error('Unknown contract mode');
    if (this.contract === 'risefall' && !catalog.isSynthetic(symbol)) throw new Error('Rise/Fall is only offered here on synthetic indices; this market trades Multipliers');
    if (this.contract === 'risefall' && this.strategy.candleOnly) throw new Error('This strategy needs candles and trades Multipliers');
    if (this.contract === 'multiplier' && this.strategy.tickOnly) throw new Error('This strategy needs ticks and only trades Rise/Fall on synthetic indices');
    if (![60, 300, 900, 1800, 3600, 14400, 86400].includes(granularity)) throw new Error('Unsupported candle timeframe');
    if (this.strategy.granularity) granularity = this.strategy.granularity;   // e.g. the London breakout is H1 by design
    this.granularity = granularity; this.maxHoldBars = Math.max(1, Math.min(200, Math.floor(maxHoldBars)));
    this.maxExposurePct = Math.max(1, Math.min(20, maxExposurePct)); this.candles = []; this.forming = null; this.lastPrice = null;
    this.maxHistory = Math.max(200, Math.min(1000, maxHistory));
    this.running = false; this.inTrade = false; this.stopTicks = null; this.generation = 0;
    this.currentTrade = null; this.pendingTrade = state?.pendingTrade || null; this.persistState = persist;
    this.plotHistory = plotHistory;
    this.patternPerformance = patternPerformance;
    this.enableEarlyExit = enableEarlyExit !== null ? Boolean(enableEarlyExit) : strategyId === 'ultimate_confluence';
    this.lastDetection = null;
    this.lastConfluence = null;
    this.lastPineScript = '';
    this._earlyExitRequested = false;
    this.account = client.authorized || null;
    this.risk = new RiskEngine({ ...risk, startingBalance: this.account?.balance || 0, state: state?.risk });
    this.stats = state?.stats ? { ...state.stats } : { startBalance: this.account?.balance || 0, balance: this.account?.balance || 0, peak: this.account?.balance || 0,
      trades: 0, wins: 0, losses: 0, refunds: 0, grossWin: 0, grossLoss: 0, maxDrawdown: 0, netProfit: 0 };
    if (Object.values(this.stats).some(v => !Number.isFinite(v))) throw new Error('Invalid saved trading statistics.');
    this.stats.refunds ||= 0;
    this.trades = Array.isArray(state?.recentTrades) ? state.recentTrades.slice(-500) : [];
    this.lastProposal = null; this.pipSize = 2;
    this.context = new MarketContext({client,symbol,adaptiveEnabled:mode!=='manual'&&adaptiveRisk});
    this.onDisconnect = () => { this.log('halt', 'Broker connection lost. Entries stopped; verify any unsettled contract.'); void this.stop(); };
    this.onSocketError = e => { this.log('error', 'Broker connection error: ' + e.message); void this.stop(); };
    this.onBought = bought => { if(this.pendingTrade){this.pendingTrade.contractId=String(bought.contractId);this.pendingTrade.transactionId=bought.transactionId;this.save();} };
    if (typeof client.on === 'function') { client.on('close', this.onDisconnect); client.on('error', this.onSocketError); client.on('bought',this.onBought); }
  }
  save() { this.persistState(this.exportState()); }
  exportState() { return { version: 1, risk: this.risk.exportState(), stats: this.stats, recentTrades: this.trades, pendingTrade: this.pendingTrade }; }
  async availableBudget() {
    const [balance,open]=await Promise.all([this.client.balance(),typeof this.client.portfolio==='function'?this.client.portfolio():[],this.context.verifyBroker()]);
    this.context.assertBroker();
    if(!Number.isFinite(balance?.balance)||balance.balance<=0)throw new Error('Broker available balance is invalid or empty.');
    if(open.length)throw new Error('Broker reports another open contract. No new exposure is allowed.');
    const gate=this.risk.allows(Math.min(this.stats.balance,balance.balance));
    if(gate.allowed){gate.stake=this.context.cap(gate.stake);if(gate.stake<(this.minimumStake??.01))return{allowed:false,reason:this.minimumStake?'Risk-adjusted budget is below the configured minimum contract stake.':'Adaptive stake cap is below one cent.'};}
    return gate;
  }

  async start() {
    if (this.running) return;
    if (this.inTrade || this.pendingTrade) throw new Error('A previous contract needs settlement reconciliation in the broker account before restart.');
    if (this.risk.killSwitch) throw new Error('Kill switch is on. Clear it explicitly before restarting.');
    if (this.strategy.demoOnly && !this.account?.isVirtual) throw new Error('This baseline strategy is demo-only.');
    const generation = ++this.generation;
    this.running = true;
    try {
      const [bal] = await Promise.all([this.client.balance(),this.context.verifyBroker()]);
      if (![bal?.balance].every(Number.isFinite) || bal.balance <= 0) throw new Error('Broker returned an invalid balance.');
      if (!this.running || generation !== this.generation) return;
      this.account = { ...(this.account || {}), balance: bal.balance, currency: bal.currency, loginid: bal.loginid };
      this.stats.balance = bal.balance; this.stats.startBalance = this.stats.startBalance || bal.balance;
      this.stats.peak = Math.max(this.stats.peak, bal.balance);
      this.risk.rollDay(bal.balance); this.risk.dayStartBalance ||= bal.balance;
      this.risk.peakBalance = Math.max(this.risk.peakBalance, bal.balance);
      const gate = this.risk.allows(bal.balance);
      if (!gate.allowed) throw new Error(gate.reason);
      if (this.contract === 'multiplier') await this.loadCandles();
      else if (this.strategy.xmlBot && typeof this.client.history === 'function') {
        try { const h = await this.client.history(this.symbol, { count: 1000 }); this.prices = (h.prices || []).slice(-this.maxHistory); this.times = (h.times || []).slice(-this.maxHistory); if (Number.isInteger(h.pipSize)) this.pipSize = h.pipSize; }
        catch (e) { this.log('info', 'Tick history unavailable; the bot warms up from live ticks.'); }
      }
      this.save();
      this.log('start', (this.mode==='manual'?'Manual order session ready':('Started ' + this.strategy.name)) + ' on ' + this.symbol + (this.account?.isVirtual ? ' (demo)' : '') + '.');
      if(this.mode!=='manual') {
        const stop = await this.client.subscribeTicks(this.symbol, t => this.onTick(t.quote, t));
        if (!this.running || generation !== this.generation) await stop(); else {
          this.stopTicks = stop;this.context.startedAt=Date.now();
          this.feedWatchdog=setInterval(()=>{if(this.running&&!this.context.fresh()){this.log('halt','No fresh broker ticks for 30 seconds. Entries stopped.');void this.stop();}},2000);
          this.feedWatchdog.unref?.();
        }
      }
      this.emit('state', this.status());
    } catch (e) { this.running = false; ++this.generation; throw e; }
  }
  async loadCandles() {
    const rows = await this.client.history(this.symbol, { style: 'candles', granularity: this.granularity, count: 500 });
    const now = Date.now() / 1000, g = this.granularity;
    const valid = (rows || []).filter(c => [c.time, c.open, c.high, c.low, c.close].every(Number.isFinite) && c.time % g === 0)
      .sort((a, b) => a.time - b.time);
    this.candles = valid.filter(c => c.time + g <= now).slice(-500);
    const last = valid.at(-1); this.forming = last && last.time + g > now ? { ...last } : null;
    if (this.candles.length < this.strategy.warmup) this.log('info', 'Waiting for ' + this.strategy.warmup + ' closed candles (have ' + this.candles.length + ').');
  }
  /** Fold a tick into the forming candle (accumulating tick-density & tick-delta proxies); true when a candle has just closed. */
  updateCandles(price, epoch) {
    const g = this.granularity, bucket = Math.floor(epoch / g) * g;
    if (!this.forming) {
      this.forming = { time: bucket, open: price, high: price, low: price, close: price, tickVolume: 1, upTicks: 0, downTicks: 0, tickDelta: 0 };
      return false;
    }
    if (bucket === this.forming.time) {
      const f = this.forming;
      f.tickVolume = (f.tickVolume || 0) + 1;
      if (price > f.close) f.upTicks = (f.upTicks || 0) + 1;
      else if (price < f.close) f.downTicks = (f.downTicks || 0) + 1;
      f.tickDelta = (f.upTicks || 0) - (f.downTicks || 0);
      f.high = Math.max(f.high, price); f.low = Math.min(f.low, price); f.close = price;
      return false;
    }
    if (bucket < this.forming.time) return false;
    if (!this.candles.length || this.forming.time > this.candles.at(-1).time) { this.candles.push(this.forming); if (this.candles.length > 1000) this.candles.shift(); }
    this.forming = { time: bucket, open: price, high: price, low: price, close: price, tickVolume: 1, upTicks: 0, downTicks: 0, tickDelta: 0 };
    return true;
  }
  /** The strategy's decision at the last CLOSED candle, as an up/down Multiplier with a stop distance. */
  decideCandles() {
    if (this.candles.length >= 25) {
      try {
        this.lastDetection = detectAllPatterns(this.candles, {
          symbol: this.symbol,
          previousPatterns: this.lastDetection?.patterns,
        });
        this.lastConfluence = scoreConfluence(this.candles, {
          symbol: this.symbol,
          detection: this.lastDetection,
          patternPerformance: this.patternPerformance,
        });
        this.lastPineScript = generatePineScript({
          symbol: this.symbol,
          timeframe: String(this.granularity) + 's',
          candles: this.candles,
          detection: this.lastDetection,
          confluence: this.lastConfluence,
        });
      } catch {}
    }
    const sig = this.decideCandlesInner();
    if (this.plotHistory && this.lastDetection && (sig || this.lastConfluence?.verdict !== 'WAIT' || this.candles.length % 5 === 0)) {
      try {
        const snap = this.plotHistory.recordSnapshot({
          symbol: this.symbol,
          timeframe: String(this.granularity) + 's',
          barTime: this.lastDetection.barTime,
          price: this.lastDetection.price,
          detection: this.lastDetection,
          confluence: this.lastConfluence,
          pineScript: this.lastPineScript,
          reason: sig ? 'trade_signal' : 'bar_close',
        });
        if (sig) {
          sig.snapshotId = snap.snapshotId;
          if (!sig.patterns) sig.patterns = this.lastDetection.patterns;
        }
      } catch {}
    }
    const read = structure.explain(structure.analyse(this.candles));
    this.insight = { at: Date.now(), candle: this.candles.at(-1)?.time ?? null, structure: read,
      decision: sig ? (sig.type === 'MULTUP' ? 'BUY UP' : 'BUY DOWN') + ' — ' + sig.reason : 'No trade on this candle: ' + this.strategy.name + ' found no entry.' };
    this.log('insight', this.insight.decision);
    return sig;
  }
  decideCandlesInner() {
    if (this.candles.length < this.strategy.warmup) return null;
    if (typeof this.strategy.candleSignal === 'function') {
      return this.strategy.candleSignal(this.candles, {
        symbol: this.symbol,
        patternPerformance: this.patternPerformance,
        detection: this.lastDetection,
      });
    }
    const s = this.strategy.signal(this.candles.map(c => c.close), { pipSize: this.pipSize });
    if (!s || !['CALL', 'PUT'].includes(s.type)) return null;
    const atr = structure.atr(this.candles.map(structure.norm)).at(-1);
    if (!(atr > 0)) return null;
    return { type: s.type === 'CALL' ? 'MULTUP' : 'MULTDOWN', stopDistance: 1.5 * atr, rr: 2, atr, reason: s.reason + ' (on closed candles, 1.5 ATR stop)' };
  }
  /** Size a Multiplier so the money lost at the strategy's stop is at most `risk`.
   *  loss at stop = stake x multiplier x stopDistance / entry, so multiplier <= risk x entry / (stake x stopDistance).
   *  The stake is what a gap straight through the stop could lose, so it is capped at maxExposurePct of the balance. */
  multiplierOrder(signal, risk, balance, entry) {
    const minStake = this.multiplierMinStake ?? 1, cap = floor2(balance * this.maxExposurePct / 100);
    const stake = round2(Math.max(minStake, risk));
    if (stake > cap + 1e-9) return { skip: 'The broker minimum stake (' + minStake + ') is above the ' + this.maxExposurePct + '% exposure cap for this balance.' };
    if (!(signal.stopDistance > 0) || !(entry > 0)) return { skip: 'No valid stop distance.' };
    const stopLoss = floor2(risk); if (stopLoss < 0.1) return { skip: 'Risk budget is below the broker minimum stop-loss (0.10).' };
    const allowed = [...(catalog.multipliers(this.symbol) || [50, 100, 150, 200, 250, 500])].sort((a, b) => a - b);
    const need = risk * entry / (stake * signal.stopDistance), multiplier = allowed.filter(m => m <= need).at(-1);
    if (!multiplier) return { skip: 'The stop is too wide for the risk budget even at the smallest multiplier (' + allowed[0] + ').' };
    return { stake, multiplier, stopLoss, takeProfit: floor2((signal.rr || 2) * stopLoss), cap };
  }
  async quoteMultiplier(signal, order) {
    const q = o => this.client.proposal({ type: signal.type, amount: o.stake, symbol: this.symbol, currency: this.account?.currency || 'USD',
      multiplier: o.multiplier, stopLoss: o.stopLoss, takeProfit: o.takeProfit });
    try { return await q(order); } catch (e) {
      const m = /Accepts ([\d,\s]+)/.exec(e.message || ''); if (!m) throw e;
      const item = catalog.get(this.symbol); if (item) item.multipliers = m[1].split(',').map(Number).filter(Number.isFinite);
      return null;                                        // the caller re-sizes with the broker's list once
    }
  }
  async stop() {
    this.running = false; ++this.generation;
    clearInterval(this.feedWatchdog);this.feedWatchdog=null;
    const stop = this.stopTicks; this.stopTicks = null;
    if (stop) { try { await stop(); } catch {} }
    this.log('stop', this.inTrade ? 'Stopped new entries; awaiting any submitted contract.' : 'Stopped.');
    this.emit('state', this.status());
  }
  async onTick(price, tick = {}) {
    if (!this.running || !Number.isFinite(price) || price <= 0) return;
    if(Number.isFinite(tick.epoch)) {
      const age=Date.now()/1000-tick.epoch;
      if(age>30||age< -10){this.log('halt','Stale or future-dated broker tick. Entries stopped.');await this.stop();return;}
      if(this.lastTickEpoch&&tick.epoch<this.lastTickEpoch)return;
      this.lastTickEpoch=tick.epoch;
    }
    if (Number.isInteger(tick.pip_size) && tick.pip_size >= 0 && tick.pip_size <= 8) this.pipSize = tick.pip_size;
    this.prices.push(price); this.times.push(Number.isFinite(tick.epoch) ? tick.epoch : Math.floor(Date.now() / 1000));
    if (this.prices.length > this.maxHistory) { this.prices.shift(); this.times.shift(); }
    const wasStressed=this.context.adaptive.stressed,wasWarm=this.context.adaptive.warmed;this.context.observe(this.prices);
    if(wasStressed!==this.context.adaptive.stressed||wasWarm!==this.context.adaptive.warmed)this.emit('state',this.status());
    this.emit('tick', { price, at: Date.now() });
    this.lastPrice = price;
    if (this.contract === 'multiplier') {
      const closed = this.updateCandles(price, Number.isFinite(tick.epoch) ? tick.epoch : Date.now() / 1000);
      if (!closed) return;
      if (this.inTrade) {
        if (this.enableEarlyExit && this.position && !this._earlyExitRequested && this.candles.length >= 30) {
          const activeDir = this.position.type === 'MULTUP' ? 'UP' : 'DOWN';
          const exitCheck = checkEarlyExit(this.candles, activeDir, { symbol: this.symbol });
          if (exitCheck.shouldExit) {
            this._earlyExitRequested = true;
            this.log('insight', 'Early exit triggered: ' + exitCheck.reason);
            try { await this.sellOpen(); } catch (e) { this.log('error', 'Early exit sell failed: ' + e.message); }
          }
        }
        return;
      }
      const sig = this.decideCandles();
      if (sig) await this.trade(sig);
      return;
    }
    if (this.inTrade || this.prices.length < this.strategy.warmup) return;
    const signal = this.strategy.signal(this.prices, { pipSize: this.pipSize, epoch: tick.epoch, times: this.times, balance: this.stats.balance });
    if (signal) { this.insight = { at: Date.now(), decision: 'BUY ' + (signal.type === 'CALL' ? 'RISE' : signal.type === 'PUT' ? 'FALL' : signal.type) + ' — ' + signal.reason, structure: null }; await this.trade(signal); }
  }
  trade(signal, { proposal, requestedStake } = {}) {
    if (!this.running || this.inTrade || this.pendingTrade) return Promise.resolve();
    const gate = this.risk.allows(this.stats.balance);
    if (!gate.allowed) { this.log('blocked', gate.reason); return Promise.resolve(); }
    const stake=requestedStake===undefined?gate.stake:requestedStake;
    if(!Number.isFinite(stake)||stake<=0||stake>gate.stake+1e-9) return Promise.reject(new Error('Stake exceeds the risk budget.'));
    this.inTrade = true;
    const pending = this.execute(signal, stake, this.generation, proposal);
    this.currentTrade = pending;
    return pending.finally(() => { if (this.currentTrade === pending) this.currentTrade = null; });
  }
  async execute(signal, stake, generation, suppliedProposal) {
    let submitted = false;
    try {
      const beforeQuote=await this.availableBudget();
      if(!beforeQuote.allowed)throw new Error(beforeQuote.reason);
      stake=Math.min(stake,beforeQuote.stake);
      if (signal.type === 'MULTUP' || signal.type === 'MULTDOWN') return await this.executeMultiplier(signal, stake, generation, () => { submitted = true; });
      const prop = suppliedProposal || await this.client.proposal({ type: signal.type, amount: stake, symbol: this.symbol, currency: this.account?.currency || 'USD',
        duration: signal.duration || this.strategy.duration, durationUnit: signal.durationUnit || this.strategy.durationUnit, barrier: signal.barrier });
      const math = payoutMath(prop.ask, prop.payout);
      const gate = await this.availableBudget();
      // Re-check AFTER the asynchronous quote, immediately before submitting the order.
      if (!this.running || generation !== this.generation || !gate.allowed) { this.log('blocked', 'Entry cancelled: stopped or risk limits changed while pricing.'); return; }
      if(this.mode!=='manual'&&this.lastTickEpoch&&Date.now()/1000-this.lastTickEpoch>30)throw new Error('Broker signal became stale while pricing.');
      if (!prop.id || prop.ask > stake + 1e-9 || prop.ask > gate.stake + 1e-9) throw new Error('Quoted stake exceeds the current risk budget.');
      if(prop.validUntil&&Date.now()>prop.validUntil)throw new Error('The confirmed quote expired before purchase.');
      this.lastProposal = { breakEvenWinRatePct: round2(math.breakEvenWinRate * 100), ask: prop.ask, payout: prop.payout };
      this.pendingTrade = { proposalId: prop.id, submittedAt: Date.now(), stake: prop.ask, symbol: this.symbol, type:signal.type, duration:signal.duration||this.strategy.duration, durationUnit:signal.durationUnit||this.strategy.durationUnit };
      this.save(); // Persist uncertainty BEFORE the network buy, so a crash cannot silently reopen risk.
      submitted = true;
      this.log('buy', 'Buy ' + signal.type + ' ' + prop.ask.toFixed(2) + ' ' + (this.account?.currency || 'USD') + ' — ' + signal.reason);
      const dur = signal.duration || this.strategy.duration, unit = signal.durationUnit || this.strategy.durationUnit;
      const seconds = unit === 't' ? dur * 2 : unit === 's' ? dur : unit === 'm' ? dur * 60 : 60;
      const result = await this.client.buyAndSettle({ proposalId: prop.id, maxPrice: prop.ask }, { timeoutMs: Math.max(120000, (seconds + 60) * 1000) });
      if (!Number.isFinite(result?.profit)) throw new Error('Invalid settlement; verify the contract in the broker account.');
      this.settle(signal, prop.ask, result);
      this.pendingTrade = null; this.save();
    } catch (e) {
      if (submitted && e.orderRejected) { this.pendingTrade=null; try{this.save();}catch{this.risk.killSwitch=true;void this.stop();} }
      else if (submitted) { this.risk.killSwitch = true; try { this.save(); } catch {} void this.stop(); }
      else this.pendingTrade = null;
      this.log('error', 'Trade failed: ' + e.message + (submitted && !e.orderRejected ? ' Restart blocked until the broker contract is reconciled.' : ''));
    } finally { this.inTrade = false; this.emit('state', this.status()); }
  }
  async executeMultiplier(signal, risk, generation, markSubmitted) {
    const entry = this.lastPrice || this.candles.at(-1)?.close;
    let order = this.multiplierOrder(signal, risk, this.stats.balance, entry);
    if (order.skip) { this.log('blocked', 'Multiplier skipped: ' + order.skip); return; }
    let prop = await this.quoteMultiplier(signal, order);
    if (!prop) { order = this.multiplierOrder(signal, risk, this.stats.balance, entry); if (order.skip) { this.log('blocked', 'Multiplier skipped: ' + order.skip); return; } prop = await this.quoteMultiplier(signal, order); }
    if (!prop) throw new Error('Broker refused the multiplier values.');
    const gate = await this.availableBudget();
    if (!this.running || generation !== this.generation || !gate.allowed) { this.log('blocked', 'Entry cancelled: stopped or risk limits changed while pricing.'); return; }
    if (!prop.id || !prop.stopLoss || prop.stopLoss.amount > Math.min(risk, gate.stake) + 0.01) throw new Error('Quoted stop-loss exceeds the risk budget.');
    if (prop.ask > order.stake + 1e-9 || prop.ask > order.cap + 1e-9) throw new Error('Quoted stake exceeds the exposure cap.');
    this.lastProposal = { ask: prop.ask, multiplier: order.multiplier, stopLoss: prop.stopLoss, takeProfit: prop.takeProfit, commission: prop.commission };
    this._earlyExitRequested = false;
    this.position = { type: signal.type, entry: prop.spot ?? entry, stopPrice: prop.stopLoss?.price ?? null, targetPrice: prop.takeProfit?.price ?? null,
      stopOutPrice: prop.stopOut?.price ?? null, stake: prop.ask, stopLoss: order.stopLoss, takeProfit: order.takeProfit, multiplier: order.multiplier, openedAt: Date.now(), reason: signal.reason };
    this.pendingTrade = { proposalId: prop.id, submittedAt: Date.now(), stake: prop.ask, symbol: this.symbol, type: signal.type, multiplier: order.multiplier,
      stopLoss: order.stopLoss, takeProfit: order.takeProfit, maxHoldSeconds: (signal.holdBars || this.maxHoldBars) * this.granularity, snapshotId: signal.snapshotId || null };
    this.save();
    markSubmitted();
    this.log('buy', 'Buy ' + signal.type + ' x' + order.multiplier + ' stake ' + prop.ask.toFixed(2) + ', stop-loss ' + order.stopLoss.toFixed(2) + ', take-profit ' + order.takeProfit.toFixed(2) + ' — ' + signal.reason);
    const result = await this.client.buyAndSettle({ proposalId: prop.id, maxPrice: prop.ask }, { sellAfterMs: (signal.holdBars || this.maxHoldBars) * this.granularity * 1000 });
    if (!Number.isFinite(result?.profit)) throw new Error('Invalid settlement; verify the contract in the broker account.');
    this.position = null;
    this._earlyExitRequested = false;
    this.settle(signal, prop.ask, result);
    this.pendingTrade = null; this.save();
  }
  settle(signal, stake, result) {
    const profit = round2(result.profit), s = this.stats;
    this.risk.rollDay(s.balance); this.risk.record(profit);
    s.trades++; s.netProfit = round2(s.netProfit + profit); s.balance = round2(s.balance + profit);
    s.peak = Math.max(s.peak, s.balance); this.risk.peakBalance = Math.max(this.risk.peakBalance, s.balance);
    const dd = s.peak > 0 ? (s.peak - s.balance) / s.peak * 100 : 0; s.maxDrawdown = Math.max(s.maxDrawdown, round2(dd));
    if (profit > 0) { s.wins++; s.grossWin = round2(s.grossWin + profit); }
    else if (profit < 0) { s.losses++; s.grossLoss = round2(s.grossLoss + Math.abs(profit)); } else s.refunds++;
    const t = { at: Date.now(), contractId:result.contractId?String(result.contractId):null, type: signal.type, stake, profit, balance: s.balance, reason: signal.reason, result: profit > 0 ? 'win' : profit < 0 ? 'loss' : 'refund',
      symbol: this.symbol, strategyId: this.strategyId, contract: this.contract, entrySpot: Number.isFinite(result.entrySpot) ? result.entrySpot : null, exitSpot: Number.isFinite(result.exitSpot) ? result.exitSpot : null, snapshotId: signal.snapshotId || null };
    this.trades.push(t); if (this.trades.length > 500) this.trades.shift();

    const rrRealized = stake > 0 ? round2(profit / stake) : null;
    if (this.plotHistory && (signal.snapshotId || t.contractId)) {
      try {
        this.plotHistory.attachOutcome(signal.snapshotId || t.contractId, {
          pnl: profit,
          win: profit > 0,
          rrRealized,
          contractId: t.contractId,
          exitReason: this._earlyExitRequested ? 'early_choch' : 'settlement',
        });
      } catch {}
    }
    const activePatterns = Array.isArray(signal.patterns) ? signal.patterns : (this.lastDetection?.patterns || []);
    if (this.patternPerformance && activePatterns.length) {
      try {
        this.patternPerformance.recordTradeOutcome({ patterns: activePatterns, pnl: profit, rr: rrRealized, win: profit > 0 });
      } catch {}
    }

    try { this.strategy.afterTrade?.(t); } catch (e) { this.log('error', 'Bot after-trade logic failed: ' + e.message); }
    this.log(profit > 0 ? 'win' : profit < 0 ? 'loss' : 'refund', 'Settled ' + (profit >= 0 ? '+' : '') + profit.toFixed(2) + ' · balance ' + s.balance.toFixed(2));
    this.emit('trade', t);
    const gate = this.risk.allows(s.balance);
    if (!gate.allowed && !/Trade cooldown/.test(gate.reason)) { this.log('halt', gate.reason); void this.stop(); }
  }
  honestStats() {
    const s = this.stats, n = s.trades, avgWin = s.wins ? s.grossWin / s.wins : 0, avgLoss = s.losses ? s.grossLoss / s.losses : 0;
    return { netProfit: round2(s.netProfit), balance: round2(s.balance), startBalance: round2(s.startBalance),
      returnPct: s.startBalance ? round2(s.netProfit / s.startBalance * 100) : 0,
      trades: n, wins: s.wins, losses: s.losses, refunds: s.refunds, winRatePct: n ? round2(s.wins / n * 100) : 0,
      winRate95: wilson(s.wins, s.wins + s.losses), profitFactor: s.grossLoss ? round2(s.grossWin / s.grossLoss) : null,
      avgWin: round2(avgWin), avgLoss: round2(avgLoss), expectancyPerTrade: n ? round2(s.netProfit / n) : 0, maxDrawdownPct: round2(s.maxDrawdown) };
  }
  status() {
    return { running: this.running, mode:this.mode, inTrade: this.inTrade, pendingReconciliation: !!this.pendingTrade && !this.inTrade,
      strategy: { id: this.strategyId, name: this.strategy.name }, symbol: this.symbol, contract: this.contract,
      granularity: this.contract === 'multiplier' ? this.granularity : null, candles: this.contract === 'multiplier' ? this.candles.length : null,
      insight: this.insight || null, position: this.position || null,
      confluence: this.lastConfluence ? { verdict: this.lastConfluence.verdict, netScore: this.lastConfluence.netScore, bullScore: this.lastConfluence.bullScore, bearScore: this.lastConfluence.bearScore, agreeingCategories: this.lastConfluence.agreeingCategories, riskReward: this.lastConfluence.riskReward, stopLoss: this.lastConfluence.stopLoss, takeProfit: this.lastConfluence.takeProfit } : null,
      patternsSummary: this.lastDetection ? { counts: this.lastDetection.counts, dataQuality: this.lastDetection.dataQuality, barTime: this.lastDetection.barTime } : null,
      patternPerformance: this.patternPerformance ? this.patternPerformance.getReport() : null,
      account: this.account ? { loginid: this.account.loginid, currency: this.account.currency, isVirtual: this.account.isVirtual, balance: round2(this.stats.balance) } : null,
      marketContext:this.context.snapshot(), stats: this.honestStats(), risk: this.risk.snapshot(), lastProposal: this.lastProposal, recentTrades: this.trades.slice(-15).reverse() };
  }
  /** Close the open contract at the market now (owner request). Closing risk is always allowed, demo or real. */
  async sellOpen() {
    const id = this.pendingTrade?.contractId;
    if (!id) throw new Error('No open contract to close.');
    if (typeof this.client.sell !== 'function') throw new Error('This broker connection cannot sell.');
    this.log('sell', 'Closing contract ' + id + ' at the market (owner request).');
    const r = await this.client.sell(id);
    this.log('sell', 'Sell accepted' + (Number.isFinite(r?.soldFor) ? ' for ' + r.soldFor.toFixed(2) : '') + '; waiting for settlement.');
    return r;
  }
  setKillSwitch(on) { this.risk.killSwitch = !!on; this.save(); if (on) void this.stop(); this.log('kill', on ? 'KILL SWITCH ON — no new entries; submitted contracts still settle.' : 'Kill switch off.'); this.emit('state', this.status()); }
  log(kind, msg) { this.emit('log', { kind, msg, at: Date.now() }); }
}
const round2 = n => Math.round(n * 100) / 100;
const floor2 = n => Math.floor((n + 1e-10) * 100) / 100;
module.exports = { TraderEngine };
