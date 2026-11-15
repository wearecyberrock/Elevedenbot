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
    this.maxDailyStops = Math.floor(bounded(opts.maxDailyStops, 1, 20, 3));
    this.recoveryWinsRequired = Math.floor(bounded(opts.recoveryWinsRequired, 1, 10, 2));
    this.enableRecovery = opts.enableRecovery !== false;
    this.clock = opts.clock || Date.now;
    this.killSwitch = false;
    this.peakBalance = Number.isFinite(opts.startingBalance) && opts.startingBalance > 0 ? opts.startingBalance : 0;
    this.reset(this.peakBalance);
    if (opts.state) this.restore(opts.state);
  }
  reset(startBalance) {
    this.day = this._today(); this.dayStartBalance = startBalance;
    this.dayPnl = 0; this.trades = 0; this.lossStreak = 0; this.coolOffUntil = 0; this.nextTradeAt = 0;
    this.dailyStops = 0; this.recoveryMode = false; this.recoveryWins = 0; this.hardStopToday = false;
  }
  _today() { return new Date(this.clock()).toISOString().slice(0, 10); }
  rollDay(balance) { if (this._today() !== this.day) this.reset(balance); }
  remainingLossBudget() { return Math.max(0, this.dayStartBalance * this.dailyLossLimitPct / 100 + this.dayPnl); }
  // Round DOWN so a small account never exceeds its risk cap through cent rounding.
  stakeFor(balance) {
    if (!Number.isFinite(balance) || balance <= 0) return 0;
    const drawdownBudget = Math.max(0, balance - this.peakBalance * (1 - this.maxDrawdownPct / 100));
    const base = floor2(Math.min(balance, balance * this.maxStakePctPerTrade / 100, this.remainingLossBudget(), drawdownBudget));
    return this.enableRecovery && this.recoveryMode ? floor2(base * 0.5) : base;
  }
  allows(balance) {
    if (!Number.isFinite(balance) || balance <= 0) return no('Balance must be finite and positive.');
    this.rollDay(balance);
    this.peakBalance = Math.max(this.peakBalance, balance);
    if (this.killSwitch) return no('Kill switch is on.');
    if (this.hardStopToday) return no('Hard stop active for today after ' + this.dailyStops + ' risk stops. Resumes next UTC day.');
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
    if (profit < 0) {
      if (this.recoveryMode) this.recoveryWins = 0;
      this.lossStreak++;
      if (this.lossStreak >= this.maxConsecutiveLosses) {
        this.coolOffUntil = this.clock() + this.coolOffMinutes * 60000;
        this.dailyStops++;
        if (this.enableRecovery) { this.recoveryMode = true; this.recoveryWins = 0; }
        if (this.dailyStops >= this.maxDailyStops) this.hardStopToday = true;
      }
    } else if (profit > 0) {
      this.lossStreak = 0;
      if (this.recoveryMode) {
        this.recoveryWins++;
        if (this.recoveryWins >= this.recoveryWinsRequired) {
          this.recoveryMode = false;
          this.recoveryWins = 0;
        }
      }
    }
  }
  exportState() {
    return Object.fromEntries(['day','dayStartBalance','dayPnl','trades','lossStreak','coolOffUntil','nextTradeAt','peakBalance','killSwitch','dailyStops','recoveryMode','recoveryWins','hardStopToday'].map(k => [k, this[k]]));
  }
  restore(state) {
    if (!state || !/^\d{4}-\d{2}-\d{2}$/.test(state.day) || typeof state.killSwitch !== 'boolean') throw new Error('Invalid saved risk state; inspect it before restarting.');
    for (const key of ['dayStartBalance','dayPnl','trades','lossStreak','coolOffUntil','nextTradeAt','peakBalance']) {
      if (!Number.isFinite(state[key]) || (key !== 'dayPnl' && state[key] < 0)) throw new Error('Invalid saved risk state: ' + key);
    }
    Object.assign(this, {
      day: state.day,
      dayStartBalance: state.dayStartBalance,
      dayPnl: state.dayPnl,
      trades: state.trades,
      lossStreak: state.lossStreak,
      coolOffUntil: state.coolOffUntil,
      nextTradeAt: state.nextTradeAt,
      peakBalance: state.peakBalance,
      killSwitch: state.killSwitch,
      dailyStops: Number.isFinite(state.dailyStops) ? state.dailyStops : 0,
      recoveryMode: Boolean(state.recoveryMode),
      recoveryWins: Number.isFinite(state.recoveryWins) ? state.recoveryWins : 0,
      hardStopToday: Boolean(state.hardStopToday),
    });
  }
  snapshot() {
    const now = this.clock();
    const coolingOff = now < this.coolOffUntil;
    const stateLabel = this.killSwitch ? 'KILL SWITCH' : this.hardStopToday ? 'HARD STOP' : coolingOff ? 'COOLDOWN' : this.recoveryMode ? 'RECOVERY 0.5x' : 'ACTIVE';
    return { ...this.exportState(), maxStakePctPerTrade: this.maxStakePctPerTrade, dailyLossLimitPct: this.dailyLossLimitPct, maxDrawdownPct: this.maxDrawdownPct,
      maxTradesPerDay: this.maxTradesPerDay, maxConsecutiveLosses: this.maxConsecutiveLosses, tradesToday: this.trades,
      tradeCooldownSeconds: this.tradeCooldownSeconds, maxDailyStops: this.maxDailyStops, recoveryWinsRequired: this.recoveryWinsRequired,
      remainingLossBudget: round2(this.remainingLossBudget()), coolingOff, stateLabel };
  }
}
const no = reason => ({ allowed: false, reason });
const bounded = (v, lo, hi, fallback) => Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : fallback;
const round2 = n => Math.round(n * 100) / 100;
const floor2 = n => Math.floor((n + 1e-10) * 100) / 100;
module.exports = { RiskEngine };
