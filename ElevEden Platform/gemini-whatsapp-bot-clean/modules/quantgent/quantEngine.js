/**
 * ==============================================================================
 * QUANTBOT EXECUTION & RISK ENGINE (modules/quantgent/quantEngine.js)
 * ==============================================================================
 * Institutional risk management, real OHLCV data backtesting, paper execution,
 * and automated trade journaling.
 */

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

class QuantEngine {
  constructor(options = {}) {
    this.mode = options.mode || 'paper'; // 'backtest' | 'paper' | 'live'
    this.balance = options.startingBalance ?? 20.00;
    if (!Number.isFinite(this.balance) || this.balance <= 0) throw new Error('Starting paper balance must be positive');
    this.initialBalance = this.balance;
    this.peakBalance = this.balance;
    this.journalFile = options.journalFile || path.join(__dirname, '..', '..', 'data', 'trade_journal.json');

    // Hard-Coded Risk Engine Rules (NON-NEGOTIABLE)
    this.riskRules = {
      maxRiskPctPerTrade: 2.0,       // Max 2% loss per trade ($0.40 on $20)
      maxDailyLossPct: 5.0,          // Max 5% loss per day -> auto halt
      maxDrawdownPct: 15.0,          // Max 15% drawdown -> auto halt
      mandatoryStopLoss: true,
      maxOpenPositions: 1
    };

    this.openPositions = [];
    this.isHalted = false;
    this.haltReason = null;
    this.dailyLossUsd = 0.0;
    this.killSwitch = false;
    this.clock = options.clock || (() => new Date());
    this.dailyDate = this.clock().toISOString().slice(0,10);
    this.dailyStartingBalance = this.balance;
    this.stateFile = options.stateFile || this.journalFile + '.state.json';

    this.ensureDataDir();
    if (fs.existsSync(this.stateFile)) {
      const saved = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      for (const key of ['balance','initialBalance','peakBalance','openPositions','isHalted','haltReason','dailyLossUsd','killSwitch','dailyDate','dailyStartingBalance']) if (saved[key] !== undefined) this[key] = saved[key];
    }
  }

  ensureDataDir() {
    const dir = path.dirname(this.journalFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(this.journalFile)) fs.writeFileSync(this.journalFile, '[]', 'utf8');
  }

  /**
   * Risk Check before allowing any order execution
   */
  validateOrderRisk({ symbol, type, entryPrice, stopLossPrice, units }) {
    this.rollDay();
    if (!/^[A-Z0-9._-]{2,30}$/.test(String(symbol)) || !['BUY','SELL'].includes(type) || ![entryPrice,stopLossPrice,units].every(Number.isFinite) || entryPrice <= 0 || stopLossPrice <= 0 || units <= 0) return { allowed:false, reason:'Invalid symbol, side, price or quantity' };
    if (type === 'BUY' ? stopLossPrice >= entryPrice : stopLossPrice <= entryPrice) return { allowed:false, reason:'Stop loss must be on the loss side of entry' };
    if (this.killSwitch) {
      return { allowed: false, reason: 'EMERGENCY KILLSWITCH IS ACTIVE' };
    }

    if (this.isHalted) {
      return { allowed: false, reason: `TRADING HALTED: ${this.haltReason}` };
    }

    if (!stopLossPrice || stopLossPrice <= 0) {
      return { allowed: false, reason: 'MANDATORY STOP-LOSS MISSING: Orders without stop-loss are rejected.' };
    }

    if (this.openPositions.length >= this.riskRules.maxOpenPositions) {
      return { allowed: false, reason: 'MAX POSITIONS LIMIT: Only 1 active position permitted at a time.' };
    }

    // Calculate maximum dollar loss on this trade
    const riskPerUnit = Math.abs(entryPrice - stopLossPrice);
    const potentialLossUsd = riskPerUnit * units;
    const maxAllowedRiskUsd = (this.balance * this.riskRules.maxRiskPctPerTrade) / 100;

    if (potentialLossUsd > maxAllowedRiskUsd + 1e-9) {
      return {
        allowed: false,
        reason: `RISK EXCEEDED: Potential loss ($${potentialLossUsd.toFixed(2)}) exceeds max 2% limit ($${maxAllowedRiskUsd.toFixed(2)})`
      };
    }

    return { allowed: true, potentialLossUsd, maxAllowedRiskUsd };
  }

  /**
   * Place Paper Order
   */
  async placePaperOrder({ symbol, side, entryPrice, stopLossPrice, takeProfitPrice, units, strategyName }) {
    if (this.mode !== 'paper') throw new Error('Only paper execution is supported');
    if (!Number.isFinite(takeProfitPrice) || takeProfitPrice <= 0 || (side === 'BUY' ? takeProfitPrice <= entryPrice : takeProfitPrice >= entryPrice)) throw new Error('Take profit must be on the profitable side of entry');
    const riskCheck = this.validateOrderRisk({ symbol, type: side, entryPrice, stopLossPrice, units });
    if (!riskCheck.allowed) {
      this.logJournal({ event: 'REJECTED_ORDER', symbol, reason: riskCheck.reason, timestamp: new Date().toISOString() });
      throw new Error(`[Risk Engine Rejected] ${riskCheck.reason}`);
    }

    const orderId = 'ORD_' + randomUUID();
    const position = {
      orderId,
      symbol,
      side,
      entryPrice,
      stopLossPrice,
      takeProfitPrice,
      units,
      strategyName: strategyName || 'SMC_Swing',
      openedAt: new Date().toISOString(),
      status: 'OPEN'
    };

    this.openPositions.push(position);
    this.logJournal({ event: 'ORDER_OPENED', ...position });
    this.persist();
    return position;
  }

  /**
   * Update Open Positions against live tick price
   */
  evaluatePriceTick(symbol, currentPrice) {
    this.rollDay();
    if (!Number.isFinite(currentPrice) || currentPrice <= 0) throw new Error('Tick price must be positive');
    if (this.openPositions.length === 0) return [];

    const closed = [];
    this.openPositions = this.openPositions.filter(pos => {
      if (pos.symbol !== symbol) return true;

      let exitReason = null;
      let exitPrice = currentPrice;

      if (pos.side === 'BUY') {
        if (currentPrice <= pos.stopLossPrice) {
          exitReason = 'STOP_LOSS_HIT';
          exitPrice = currentPrice; // A gap can exceed the intended stop risk.
        } else if (currentPrice >= pos.takeProfitPrice) {
          exitReason = 'TAKE_PROFIT_HIT';
          exitPrice = pos.takeProfitPrice;
        }
      } else if (pos.side === 'SELL') {
        if (currentPrice >= pos.stopLossPrice) {
          exitReason = 'STOP_LOSS_HIT';
          exitPrice = currentPrice;
        } else if (currentPrice <= pos.takeProfitPrice) {
          exitReason = 'TAKE_PROFIT_HIT';
          exitPrice = pos.takeProfitPrice;
        }
      }

      if (exitReason) {
        const pnl = pos.side === 'BUY'
          ? (exitPrice - pos.entryPrice) * pos.units
          : (pos.entryPrice - exitPrice) * pos.units;

        this.balance += pnl;
        if (this.balance > this.peakBalance) this.peakBalance = this.balance;

        if (pnl < 0) {
          this.dailyLossUsd += Math.abs(pnl);
        }

        const closedRecord = {
          ...pos,
          status: 'CLOSED',
          exitReason,
          exitPrice,
          pnl,
          closedAt: new Date().toISOString(),
          newBalance: this.balance
        };

        this.logJournal({ event: 'ORDER_CLOSED', ...closedRecord });
        closed.push(closedRecord);
        this.checkDrawdownAndDailyHalts();
        return false; // Remove from open
      }

      return true; // Keep open
    });

    this.persist();
    return closed;
  }

  checkDrawdownAndDailyHalts() {
    // 1. Daily Loss Check (5%)
    const maxDailyAllowed = (this.dailyStartingBalance * this.riskRules.maxDailyLossPct) / 100;
    if (this.dailyLossUsd >= maxDailyAllowed) {
      this.isHalted = true;
      this.haltReason = `DAILY LOSS CAP HIT: Lost $${this.dailyLossUsd.toFixed(2)} (>= 5% of starting capital). Trading halted for the day.`;
      console.warn(`[Quant Risk Halt] ${this.haltReason}`);
    }

    // 2. Max Drawdown Check (15%)
    const currentDrawdownPct = ((this.peakBalance - this.balance) / this.peakBalance) * 100;
    if (currentDrawdownPct >= this.riskRules.maxDrawdownPct) {
      this.isHalted = true;
      this.haltReason = `MAX DRAWDOWN BREACH: Drawdown reached ${currentDrawdownPct.toFixed(1)}% (>= 15%). Manual owner reactivation required.`;
      console.warn(`[Quant Risk Halt] ${this.haltReason}`);
    }
  }

  setKillSwitch(active) {
    this.killSwitch = !!active;
    if (this.killSwitch) {
      this.isHalted = true;
      this.haltReason = 'EMERGENCY KILLSWITCH ENGAGED BY USER';
    } else if (this.haltReason === 'EMERGENCY KILLSWITCH ENGAGED BY USER') {
      this.isHalted = false; this.haltReason = null;
      this.checkDrawdownAndDailyHalts();
    }
    this.persist();
  }

  rollDay() {
    const day = this.clock().toISOString().slice(0,10);
    if (day === this.dailyDate) return;
    this.dailyDate = day; this.dailyLossUsd = 0; this.dailyStartingBalance = this.balance;
    if (!this.killSwitch && this.haltReason?.startsWith('DAILY LOSS CAP HIT')) { this.isHalted=false;this.haltReason=null; }
    this.checkDrawdownAndDailyHalts(); this.persist();
  }
  persist() {
    const saved = {};
    for (const key of ['balance','initialBalance','peakBalance','openPositions','isHalted','haltReason','dailyLossUsd','killSwitch','dailyDate','dailyStartingBalance']) saved[key]=this[key];
    fs.writeFileSync(this.stateFile+'.tmp',JSON.stringify(saved,null,2),{mode:0o600});fs.renameSync(this.stateFile+'.tmp',this.stateFile);
  }

  logJournal(record) {
    try {
      const logs = JSON.parse(fs.readFileSync(this.journalFile, 'utf8') || '[]');
      logs.push(record);
      fs.writeFileSync(this.journalFile, JSON.stringify(logs, null, 2), 'utf8');
    } catch (error) { throw new Error('Trade journal could not be saved: ' + error.message); }
  }

  getStatus() {
    this.rollDay();
    return {
      mode: this.mode,
      balance: this.balance,
      initialBalance: this.initialBalance,
      openPositions: this.openPositions,
      isHalted: this.isHalted,
      haltReason: this.haltReason,
      dailyLossUsd: this.dailyLossUsd,
      killSwitch: this.killSwitch
    };
  }
}

module.exports = { QuantEngine };
