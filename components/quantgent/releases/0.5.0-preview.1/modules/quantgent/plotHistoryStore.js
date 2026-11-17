'use strict';

/**
 * Persistent Plot-as-Code History Store.
 *
 * Stores every closed-bar / trade-decision snapshot as structured JSON PLUS generated
 * TradingView Pine Script v5 code (`pineScript`) alongside trade outcomes (`outcome`),
 * so both the deterministic performance engine and AI historical analyzer can learn
 * from past plots.
 */

const fs = require('node:fs');
const path = require('node:path');

class PlotHistoryStore {
  constructor(options = {}) {
    this.stateDir = options.stateDir || null;
    this.filePath = this.stateDir ? path.join(this.stateDir, 'plot-history.jsonl') : null;
    this.maxEntries = Math.max(50, Number(options.maxEntries) || 300);
    this.entries = [];
    if (this.filePath) {
      this._load();
    }
  }

  _load() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const byId = new Map();
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const obj = JSON.parse(trimmed);
          if (obj && obj.snapshotId) byId.set(obj.snapshotId, obj);
        } catch {
          // ignore malformed trailing line
        }
      }
      this.entries = Array.from(byId.values()).slice(-this.maxEntries);
    } catch {
      this.entries = [];
    }
  }

  _persistAll() {
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const data = this.entries.map((e) => JSON.stringify(e)).join('\n') + (this.entries.length ? '\n' : '');
    fs.writeFileSync(this.filePath, data, 'utf8');
  }

  recordSnapshot({
    snapshotId,
    symbol = 'frxXAUUSD',
    timeframe = '15m',
    barTime = null,
    price = null,
    detection = null,
    confluence = null,
    pineScript = '',
    aiVerdict = null,
    tradeId = null,
    reason = 'bar_close',
  } = {}) {
    const id = snapshotId || `plot-${barTime || Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const compactPatterns = (detection?.patterns || []).map((p) => ({
      id: p.id,
      category: p.category,
      name: p.name,
      direction: p.direction,
      status: p.status,
      confidence: p.confidence,
      invalidationPrice: p.invalidationPrice,
      targetPrice: p.targetPrice,
    }));

    const record = {
      snapshotId: id,
      recordedAt: new Date().toISOString(),
      symbol,
      timeframe,
      barTime,
      price,
      reason,
      tradeId,
      verdict: confluence?.verdict || 'WAIT',
      netScore: confluence?.netScore ?? 0,
      bullScore: confluence?.bullScore ?? 0,
      bearScore: confluence?.bearScore ?? 0,
      agreeingCategories: confluence?.agreeingCategories || [],
      riskReward: confluence?.riskReward ?? null,
      stopLoss: confluence?.stopLoss ?? null,
      takeProfit: confluence?.takeProfit ?? null,
      mtf: confluence?.mtf || null,
      indicators: detection?.indicators || {},
      dataQuality: detection?.dataQuality || null,
      patterns: compactPatterns,
      pineScript: String(pineScript || ''),
      aiVerdict: aiVerdict || null,
      outcome: null,
    };

    const idx = this.entries.findIndex((e) => e.snapshotId === id);
    if (idx >= 0) this.entries[idx] = { ...this.entries[idx], ...record };
    else this.entries.push(record);

    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
      this._persistAll();
    } else if (this.filePath) {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.appendFileSync(this.filePath, JSON.stringify(record) + '\n', 'utf8');
    }

    return record;
  }

  attachOutcome(snapshotOrTradeId, outcome = {}) {
    if (!snapshotOrTradeId) return null;
    const entry = this.entries.find(
      (e) => e.snapshotId === snapshotOrTradeId || (e.tradeId && e.tradeId === snapshotOrTradeId)
    );
    if (!entry) return null;
    entry.outcome = {
      settledAt: new Date().toISOString(),
      pnl: Number(outcome.pnl || 0),
      win: Boolean(outcome.win ?? (Number(outcome.pnl || 0) > 0)),
      exitReason: outcome.exitReason || 'settlement',
      rrRealized: Number.isFinite(Number(outcome.rrRealized)) ? Number(outcome.rrRealized) : null,
      contractId: outcome.contractId || null,
    };
    this._persistAll();
    return entry;
  }

  getById(snapshotId) {
    return this.entries.find((e) => e.snapshotId === snapshotId) || null;
  }

  query({ limit = 30, symbol = null, withOutcomeOnly = false, includePine = true } = {}) {
    let list = this.entries;
    if (symbol) list = list.filter((e) => e.symbol === symbol);
    if (withOutcomeOnly) list = list.filter((e) => e.outcome !== null);
    const sliced = list.slice(-Math.max(1, Number(limit) || 30)).reverse();
    if (includePine) return sliced;
    return sliced.map(({ pineScript: _p, ...rest }) => rest);
  }

  summarizeForAI(limit = 12) {
    const settled = this.entries.filter((e) => e.outcome !== null);
    const pool = (settled.length ? settled : this.entries).slice(-limit);
    return pool.map((e) => ({
      snapshotId: e.snapshotId,
      barTime: e.barTime,
      timeframe: e.timeframe,
      price: e.price,
      verdict: e.verdict,
      netScore: e.netScore,
      agreeingCategories: e.agreeingCategories,
      patternNames: (e.patterns || []).slice(0, 12).map((p) => `${p.name}(${p.direction}/${p.status})`),
      outcome: e.outcome,
      pineHead: String(e.pineScript || '').split('\n').slice(0, 28).join('\n'),
    }));
  }
}

module.exports = { PlotHistoryStore };
