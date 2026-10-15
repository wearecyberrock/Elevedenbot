'use strict';
/**
 * Risk engine for stake-based (binary) contracts. On by default, and the thing that actually
 * protects a trader on random markets. Every "no" comes with a plain reason.
 */
class RiskEngine {
  constructor(opts = {}) {
    this.maxStakePctPerTrade = num(opts.maxStakePctPerTrade, 2);   // % of balance per trade
    this.dailyLossLimitPct = num(opts.dailyLossLimitPct, 10);      // stop for the day after losing this % of the day's start balance
    this.maxTradesPerDay = int(opts.maxTradesPerDay, 100);
    this.maxConsecutiveLosses = int(opts.maxConsecutiveLosses, 5); // cool off after this many losses in a row
    this.coolOffMinutes = int(opts.coolOffMinutes, 15);
    this.clock = opts.clock || Date.now;
    this.reset(opts.startingBalance ?? 0);
    this.killSwitch = false;
  }
  reset(startBalance) {
    this.day = this._today();
    this.dayStartBalance = startBalance;
    this.dayPnl = 0; this.trades = 0; this.lossStreak = 0; this.coolOffUntil = 0;
  }
  _today() { return new Date(this.clock()).toISOString().slice(0, 10); }
  rollDay(balance) { if (this._today() !== this.day) this.reset(balance); }

  // Stake sized to the per-trade cap; never more than the balance.
  stakeFor(balance) { return Math.max(0, Math.min(balance, round2(balance * this.maxStakePctPerTrade / 100))); }

  allows(balance) {
    this.rollDay(balance);
    if (this.killSwitch) return no('Kill switch is on.');
    const now = this.clock();
    if (now < this.coolOffUntil) return no('Cooling off after ' + this.maxConsecutiveLosses + ' losses in a row — ' + Math.ceil((this.coolOffUntil - now) / 60000) + ' min left.');
    if (this.trades >= this.maxTradesPerDay) return no('Daily trade limit reached (' + this.maxTradesPerDay + ').');
    const lossLimit = this.dayStartBalance * this.dailyLossLimitPct / 100;
    if (-this.dayPnl >= lossLimit) return no('Daily loss limit reached (' + this.dailyLossLimitPct + '% of today\'s start).');
    const stake = this.stakeFor(balance);
    if (stake <= 0) return no('Balance too low to trade within limits.');
    return { allowed: true, stake };
  }

  // Record a settled trade's profit (positive) or loss (negative).
  record(profit) {
    this.trades++; this.dayPnl += profit;
    if (profit < 0) { this.lossStreak++; if (this.lossStreak >= this.maxConsecutiveLosses) this.coolOffUntil = this.clock() + this.coolOffMinutes * 60000; }
    else if (profit > 0) this.lossStreak = 0;
  }
  snapshot() {
    return { maxStakePctPerTrade: this.maxStakePctPerTrade, dailyLossLimitPct: this.dailyLossLimitPct, maxTradesPerDay: this.maxTradesPerDay,
      maxConsecutiveLosses: this.maxConsecutiveLosses, killSwitch: this.killSwitch, tradesToday: this.trades, dayPnl: round2(this.dayPnl),
      lossStreak: this.lossStreak, coolingOff: this.clock() < this.coolOffUntil };
  }
}
const no = (reason) => ({ allowed: false, reason });
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
const int = (v, d) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : d; };
const round2 = (n) => Math.round(n * 100) / 100;
module.exports = { RiskEngine };
