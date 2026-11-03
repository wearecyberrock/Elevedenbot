'use strict';
const { EventEmitter } = require('events');
const { STRATEGIES } = require('./strategies');
const { RiskEngine } = require('./riskEngine');
const { wilson, payoutMath } = require('./statistics');
const { MarketContext } = require('./marketContext');

class TraderEngine extends EventEmitter {
  constructor({ client, strategyId, symbol = 'R_100', risk = {}, maxHistory = 200, state = null, persist = () => {}, mode = 'auto', adaptiveRisk = false } = {}) {
    super();
    this.client = client; this.strategy = Object.hasOwn(STRATEGIES, strategyId) ? STRATEGIES[strategyId] : null;
    if (!this.strategy) throw new Error('Unknown strategy: ' + strategyId);
    this.strategyId = strategyId; this.symbol = symbol; this.prices = []; this.mode = mode;
    this.maxHistory = Math.max(200, Math.min(1000, maxHistory));
    this.running = false; this.inTrade = false; this.stopTicks = null; this.generation = 0;
    this.currentTrade = null; this.pendingTrade = state?.pendingTrade || null; this.persistState = persist;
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
    this.prices.push(price); if (this.prices.length > this.maxHistory) this.prices.shift();
    const wasStressed=this.context.adaptive.stressed,wasWarm=this.context.adaptive.warmed;this.context.observe(this.prices);
    if(wasStressed!==this.context.adaptive.stressed||wasWarm!==this.context.adaptive.warmed)this.emit('state',this.status());
    this.emit('tick', { price, at: Date.now() });
    if (this.inTrade || this.prices.length < this.strategy.warmup) return;
    const signal = this.strategy.signal(this.prices, { pipSize: this.pipSize });
    if (signal) await this.trade(signal);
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
      const result = await this.client.buyAndSettle({ proposalId: prop.id, maxPrice: prop.ask });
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
  settle(signal, stake, result) {
    const profit = round2(result.profit), s = this.stats;
    this.risk.rollDay(s.balance); this.risk.record(profit);
    s.trades++; s.netProfit = round2(s.netProfit + profit); s.balance = round2(s.balance + profit);
    s.peak = Math.max(s.peak, s.balance); this.risk.peakBalance = Math.max(this.risk.peakBalance, s.balance);
    const dd = s.peak > 0 ? (s.peak - s.balance) / s.peak * 100 : 0; s.maxDrawdown = Math.max(s.maxDrawdown, round2(dd));
    if (profit > 0) { s.wins++; s.grossWin = round2(s.grossWin + profit); }
    else if (profit < 0) { s.losses++; s.grossLoss = round2(s.grossLoss + Math.abs(profit)); } else s.refunds++;
    const t = { at: Date.now(), contractId:result.contractId?String(result.contractId):null, type: signal.type, stake, profit, balance: s.balance, reason: signal.reason, result: profit > 0 ? 'win' : profit < 0 ? 'loss' : 'refund' };
    this.trades.push(t); if (this.trades.length > 500) this.trades.shift();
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
      strategy: { id: this.strategyId, name: this.strategy.name }, symbol: this.symbol,
      account: this.account ? { loginid: this.account.loginid, currency: this.account.currency, isVirtual: this.account.isVirtual, balance: round2(this.stats.balance) } : null,
      marketContext:this.context.snapshot(), stats: this.honestStats(), risk: this.risk.snapshot(), lastProposal: this.lastProposal, recentTrades: this.trades.slice(-15).reverse() };
  }
  setKillSwitch(on) { this.risk.killSwitch = !!on; this.save(); if (on) void this.stop(); this.log('kill', on ? 'KILL SWITCH ON — no new entries; submitted contracts still settle.' : 'Kill switch off.'); this.emit('state', this.status()); }
  log(kind, msg) { this.emit('log', { kind, msg, at: Date.now() }); }
}
const round2 = n => Math.round(n * 100) / 100;
module.exports = { TraderEngine };
