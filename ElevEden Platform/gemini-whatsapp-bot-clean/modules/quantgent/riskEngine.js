'use strict';
// Risk budgets are independent of the entry strategy. No loss-chasing or martingale sizing.
class RiskEngine {
  constructor(opts = {}) {
    this.maxStakePctPerTrade = bounded(opts.maxStakePctPerTrade, 0.1, 10, 2);
    this.dailyLossLimitPct = bounded(opts.dailyLossLimitPct, 1, 50, 10);
    this.maxDrawdownPct = bounded(opts.maxDrawdownPct, 1, 50, 15);
    this.maxTradesPerDay = Math.floor(bounded(opts.maxTradesPerDay, 1, 1000, 100));
    this.maxConsecutiveLosses = Math.floor(bounded(opts.maxConsecutiveLosses, 1, 100, 5));
    this.coolOffMinutes = bounded(opts.coolOffMinutes, 1, 240, 15);
    this.tradeCooldownSeconds = bounded(opts.tradeCooldownSeconds, 0, 3600, 0);
    this.clock = opts.clock || Date.now;
    this.killSwitch = false;
    this.peakBalance = Number.isFinite(opts.startingBalance) && opts.startingBalance > 0 ? opts.startingBalance : 0;
    this.reset(this.peakBalance);
    if (opts.state) this.restore(opts.state);
  }
  reset(startBalance) {
    this.day = this._today(); this.dayStartBalance = startBalance;
    this.dayPnl = 0; this.trades = 0; this.lossStreak = 0; this.coolOffUntil = 0; this.nextTradeAt = 0;
  }
  _today() { return new Date(this.clock()).toISOString().slice(0, 10); }
  rollDay(balance) { if (this._today() !== this.day) this.reset(balance); }
  remainingLossBudget() { return Math.max(0, this.dayStartBalance * this.dailyLossLimitPct / 100 + this.dayPnl); }
  // Round DOWN so a small account never exceeds its risk cap through cent rounding.
  stakeFor(balance) {
    if (!Number.isFinite(balance) || balance <= 0) return 0;
    const drawdownBudget = Math.max(0, balance - this.peakBalance * (1 - this.maxDrawdownPct / 100));
    return floor2(Math.min(balance, balance * this.maxStakePctPerTrade / 100, this.remainingLossBudget(), drawdownBudget));
  }
  allows(balance) {
    if (!Number.isFinite(balance) || balance <= 0) return no('Balance must be finite and positive.');
    this.rollDay(balance);
    this.peakBalance = Math.max(this.peakBalance, balance);
    if (this.killSwitch) return no('Kill switch is on.');
    const now = this.clock();
    if (now < this.coolOffUntil) return no('Cooling off after losses — ' + Math.ceil((this.coolOffUntil - now) / 60000) + ' min left.');
    if (this.coolOffUntil) { this.coolOffUntil = 0; this.lossStreak = 0; }
    if (now < this.nextTradeAt) return no('Trade cooldown is active.');
    if (this.trades >= this.maxTradesPerDay) return no('Daily trade limit reached (' + this.maxTradesPerDay + ').');
    if (this.remainingLossBudget() < 0.01) return no('Daily loss limit reached (' + this.dailyLossLimitPct + '% of today\'s start).');
    if (balance <= this.peakBalance * (1 - this.maxDrawdownPct / 100) + 1e-9) return no('Maximum drawdown limit reached.');
    const stake = this.stakeFor(balance);
    if (stake <= 0) return no('Balance too low to trade within limits.');
    return { allowed: true, stake };
  }
  record(profit) {
    if (!Number.isFinite(profit)) throw new Error('Settlement profit must be finite.');
    this.trades++; this.dayPnl = round2(this.dayPnl + profit);
    this.nextTradeAt = this.clock() + this.tradeCooldownSeconds * 1000;
    if (profit < 0) { this.lossStreak++; if (this.lossStreak >= this.maxConsecutiveLosses) this.coolOffUntil = this.clock() + this.coolOffMinutes * 60000; }
    else if (profit > 0) this.lossStreak = 0;
  }
  exportState() {
    return Object.fromEntries(['day','dayStartBalance','dayPnl','trades','lossStreak','coolOffUntil','nextTradeAt','peakBalance','killSwitch'].map(k => [k, this[k]]));
  }
  restore(state) {
    if (!state || !/^\d{4}-\d{2}-\d{2}$/.test(state.day) || typeof state.killSwitch !== 'boolean') throw new Error('Invalid saved risk state; inspect it before restarting.');
    for (const key of ['dayStartBalance','dayPnl','trades','lossStreak','coolOffUntil','nextTradeAt','peakBalance']) {
      if (!Number.isFinite(state[key]) || (key !== 'dayPnl' && state[key] < 0)) throw new Error('Invalid saved risk state: ' + key);
    }
    Object.assign(this, Object.fromEntries(Object.keys(this.exportState()).map(k => [k, state[k]])));
  }
  snapshot() {
    return { ...this.exportState(), maxStakePctPerTrade: this.maxStakePctPerTrade, dailyLossLimitPct: this.dailyLossLimitPct, maxDrawdownPct: this.maxDrawdownPct,
      maxTradesPerDay: this.maxTradesPerDay, maxConsecutiveLosses: this.maxConsecutiveLosses, tradesToday: this.trades,
      tradeCooldownSeconds: this.tradeCooldownSeconds, remainingLossBudget: round2(this.remainingLossBudget()), coolingOff: this.clock() < this.coolOffUntil };
  }
}
const no = reason => ({ allowed: false, reason });
const bounded = (v, lo, hi, fallback) => Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : fallback;
const round2 = n => Math.round(n * 100) / 100;
const floor2 = n => Math.floor((n + 1e-10) * 100) / 100;
module.exports = { RiskEngine };
