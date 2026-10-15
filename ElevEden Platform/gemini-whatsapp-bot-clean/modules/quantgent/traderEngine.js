'use strict';
/**
 * Quantgent Trader engine: ties a Deriv connection + a strategy + the risk engine together.
 * Streams ticks, runs the strategy, checks risk, buys one contract at a time on the connected
 * account (demo by default), waits for it to settle, records the real profit, and keeps honest
 * stats. Everything it does is logged as an event the dashboard shows live.
 */
const { EventEmitter } = require('events');
const { STRATEGIES } = require('./strategies');
const { RiskEngine } = require('./riskEngine');

class TraderEngine extends EventEmitter {
  constructor({ client, strategyId, symbol = 'R_100', risk = {}, maxHistory = 200 } = {}) {
    super();
    this.client = client;
    this.strategy = STRATEGIES[strategyId];
    if (!this.strategy) throw new Error('Unknown strategy: ' + strategyId);
    this.strategyId = strategyId;
    this.symbol = symbol;
    this.prices = [];
    this.maxHistory = maxHistory;
    this.running = false;
    this.inTrade = false;
    this.stopTicks = null;
    this.account = client.authorized || null;
    this.risk = new RiskEngine({ ...risk, startingBalance: this.account?.balance || 0 });
    this.stats = { startBalance: this.account?.balance || 0, balance: this.account?.balance || 0, peak: this.account?.balance || 0,
      trades: 0, wins: 0, losses: 0, grossWin: 0, grossLoss: 0, maxDrawdown: 0, netProfit: 0 };
    this.trades = [];
  }

  async start() {
    if (this.running) return;
    this.running = true;
    const bal = await this.client.balance().catch(() => null);
    if (bal) { this.account = { ...(this.account || {}), balance: bal.balance, currency: bal.currency, loginid: bal.loginid }; this.stats.balance = bal.balance; this.stats.startBalance = this.stats.startBalance || bal.balance; this.stats.peak = Math.max(this.stats.peak, bal.balance); this.risk.dayStartBalance = this.risk.dayStartBalance || bal.balance; }
    this.log('start', 'Started ' + this.strategy.name + ' on ' + this.symbol + (this.account?.isVirtual ? ' (demo)' : '') + '. ' + this.strategy.blurb);
    this.stopTicks = await this.client.subscribeTicks(this.symbol, (t) => this.onTick(t.quote));
    this.emit('state', this.status());
  }

  async stop() {
    this.running = false;
    if (this.stopTicks) { try { await this.stopTicks(); } catch {} this.stopTicks = null; }
    this.log('stop', 'Stopped.');
    this.emit('state', this.status());
  }

  async onTick(price) {
    if (!this.running) return;
    this.prices.push(price); if (this.prices.length > this.maxHistory) this.prices.shift();
    this.emit('tick', { price, at: Date.now() });
    if (this.inTrade || this.prices.length < this.strategy.warmup) return;
    const signal = this.strategy.signal(this.prices);
    if (!signal) return;
    const gate = this.risk.allows(this.stats.balance);
    if (!gate.allowed) { this.log('blocked', 'Signal (' + signal.reason + ') but skipped: ' + gate.reason); return; }
    await this.trade(signal, gate.stake);
  }

  async trade(signal, stake) {
    this.inTrade = true;
    try {
      const prop = await this.client.proposal({ type: signal.type, amount: stake, symbol: this.symbol,
        duration: signal.duration || this.strategy.duration, durationUnit: signal.durationUnit || this.strategy.durationUnit, barrier: signal.barrier });
      this.log('buy', 'Buy ' + label(signal.type) + ' $' + stake.toFixed(2) + ' — ' + signal.reason + ' (payout $' + prop.payout.toFixed(2) + ')');
      const result = await this.client.buyAndSettle({ proposalId: prop.id, maxPrice: prop.ask });
      this.settle(signal, stake, result);
    } catch (e) {
      this.log('error', 'Trade failed: ' + e.message);
    } finally {
      this.inTrade = false;
      this.emit('state', this.status());
    }
  }

  settle(signal, stake, result) {
    const profit = round2(result.profit);
    this.risk.record(profit);
    const s = this.stats;
    s.trades++; s.netProfit = round2(s.netProfit + profit); s.balance = round2(s.balance + profit);
    s.peak = Math.max(s.peak, s.balance);
    const dd = s.peak > 0 ? (s.peak - s.balance) / s.peak * 100 : 0; s.maxDrawdown = Math.max(s.maxDrawdown, round2(dd));
    if (profit >= 0) { s.wins++; s.grossWin = round2(s.grossWin + profit); } else { s.losses++; s.grossLoss = round2(s.grossLoss + Math.abs(profit)); }
    const t = { at: Date.now(), type: signal.type, stake, profit, balance: s.balance, reason: signal.reason, result: profit >= 0 ? 'win' : 'loss' };
    this.trades.push(t); if (this.trades.length > 500) this.trades.shift();
    this.log(profit >= 0 ? 'win' : 'loss', (profit >= 0 ? 'WON +$' : 'LOST -$') + Math.abs(profit).toFixed(2) + ' · balance $' + s.balance.toFixed(2));
    this.emit('trade', t);
    const gate = this.risk.allows(s.balance);
    if (!gate.allowed && /loss limit|Kill|Cooling/i.test(gate.reason)) this.log('halt', gate.reason + ' Auto-stopping.'), this.stop();
  }

  // Honest stats — profit first, not just win rate.
  honestStats() {
    const s = this.stats, closed = s.wins + s.losses;
    const avgWin = s.wins ? s.grossWin / s.wins : 0, avgLoss = s.losses ? s.grossLoss / s.losses : 0;
    const winRate = closed ? s.wins / closed : 0;
    const expectancy = closed ? (winRate * avgWin - (1 - winRate) * avgLoss) : 0;
    return {
      netProfit: round2(s.netProfit), balance: round2(s.balance), startBalance: round2(s.startBalance),
      returnPct: s.startBalance ? round2((s.balance - s.startBalance) / s.startBalance * 100) : 0,
      trades: closed, wins: s.wins, losses: s.losses,
      winRatePct: round2(winRate * 100), avgWin: round2(avgWin), avgLoss: round2(avgLoss),
      expectancyPerTrade: round2(expectancy), maxDrawdownPct: round2(s.maxDrawdown)
    };
  }

  status() {
    return { running: this.running, inTrade: this.inTrade, strategy: { id: this.strategyId, name: this.strategy.name }, symbol: this.symbol,
      account: this.account ? { loginid: this.account.loginid, currency: this.account.currency, isVirtual: this.account.isVirtual, balance: round2(this.stats.balance) } : null,
      stats: this.honestStats(), risk: this.risk.snapshot(), recentTrades: this.trades.slice(-15).reverse() };
  }
  setKillSwitch(on) { this.risk.killSwitch = !!on; this.log('kill', on ? 'KILL SWITCH ON — no new trades.' : 'Kill switch off.'); if (on && this.running) this.stop(); this.emit('state', this.status()); }
  log(kind, msg) { const e = { kind, msg, at: Date.now() }; this.emit('log', e); }
}

const label = (t) => ({ CALL: 'Rise', PUT: 'Fall', DIGITEVEN: 'Even', DIGITODD: 'Odd', DIGITOVER: 'Over', DIGITUNDER: 'Under' }[t] || t);
const round2 = (n) => Math.round(n * 100) / 100;
module.exports = { TraderEngine };
