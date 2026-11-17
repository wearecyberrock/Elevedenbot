'use strict';

/**
 * Self-Calibrating Pattern Performance Engine.
 *
 * Tracks per-pattern and per-category outcomes across live/demo/backtest trades
 * and dynamically calibrates weights (`0.35 .. 1.45`). Weak setups with sufficient
 * sample size (`>= 8` trades and win rate < 35% or negative expectancy) are
 * automatically demoted so they stop dragging down confluence decisions.
 */

const fs = require('node:fs');
const path = require('node:path');

class PatternPerformance {
  constructor(options = {}) {
    this.stateDir = options.stateDir || null;
    this.filePath = this.stateDir ? path.join(this.stateDir, 'pattern-performance.json') : null;
    this.minSamplesForDemote = Number(options.minSamplesForDemote) || 8;
    this.minSamplesForBoost = Number(options.minSamplesForBoost) || 6;
    this.patterns = {};
    this.categories = {};
    if (this.filePath) {
      this._load();
    }
  }

  _load() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        this.patterns = parsed.patterns || {};
        this.categories = parsed.categories || {};
      }
    } catch {
      this.patterns = {};
      this.categories = {};
    }
  }

  _save() {
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(
      this.filePath,
      JSON.stringify({ updatedAt: new Date().toISOString(), patterns: this.patterns, categories: this.categories }, null, 2),
      'utf8'
    );
  }

  _recomputeEntry(entry) {
    const trades = entry.trades || 0;
    const wins = entry.wins || 0;
    const winRatePct = trades > 0 ? (wins / trades) * 100 : 50;
    const avgRR = entry.rrCount > 0 ? entry.rrSum / entry.rrCount : 0;
    const avgPnl = trades > 0 ? entry.pnlTotal / trades : 0;
    const expectancy = trades > 0 ? (wins / trades) * Math.max(0.5, avgRR || 1.5) - ((trades - wins) / trades) : 0;

    let dynamicWeight = 1.0;
    let demoted = false;
    let boosted = false;

    if (trades >= this.minSamplesForDemote && (winRatePct < 35 || expectancy < -0.15)) {
      demoted = true;
      dynamicWeight = Math.max(0.35, 0.35 + (winRatePct / 100) * 0.6);
    } else if (trades >= this.minSamplesForBoost && winRatePct >= 58 && expectancy > 0.15) {
      boosted = true;
      dynamicWeight = Math.min(1.45, 1.0 + ((winRatePct - 50) / 100) * 1.1);
    } else if (trades >= 4) {
      dynamicWeight = Math.max(0.6, Math.min(1.25, 0.8 + (winRatePct / 100) * 0.4));
    }

    entry.winRatePct = Number(winRatePct.toFixed(1));
    entry.avgRR = Number(avgRR.toFixed(2));
    entry.avgPnl = Number(avgPnl.toFixed(2));
    entry.expectancy = Number(expectancy.toFixed(3));
    entry.dynamicWeight = Number(dynamicWeight.toFixed(3));
    entry.demoted = demoted;
    entry.boosted = boosted;
  }

  recordTradeOutcome({ patterns = [], pnl = 0, rr = null, win = null } = {}) {
    const isWin = win !== null ? Boolean(win) : Number(pnl) > 0;
    const pnlNum = Number(pnl) || 0;
    const rrNum = Number.isFinite(Number(rr)) ? Number(rr) : (isWin ? 1.5 : -1.0);
    const seenNames = new Set();
    const seenCats = new Set();

    for (const p of patterns) {
      if (!p || !p.name) continue;
      if (!seenNames.has(p.name)) {
        seenNames.add(p.name);
        if (!this.patterns[p.name]) {
          this.patterns[p.name] = {
            name: p.name,
            category: p.category || 'unknown',
            trades: 0,
            wins: 0,
            losses: 0,
            pnlTotal: 0,
            rrSum: 0,
            rrCount: 0,
            winRatePct: 50,
            avgRR: 0,
            avgPnl: 0,
            expectancy: 0,
            dynamicWeight: 1.0,
            demoted: false,
            boosted: false,
          };
        }
        const entry = this.patterns[p.name];
        entry.trades += 1;
        if (isWin) entry.wins += 1;
        else entry.losses += 1;
        entry.pnlTotal = Number((entry.pnlTotal + pnlNum).toFixed(4));
        entry.rrSum += rrNum;
        entry.rrCount += 1;
        this._recomputeEntry(entry);
      }

      const cat = p.category || 'unknown';
      if (!seenCats.has(cat)) {
        seenCats.add(cat);
        if (!this.categories[cat]) {
          this.categories[cat] = {
            category: cat,
            trades: 0,
            wins: 0,
            losses: 0,
            pnlTotal: 0,
            rrSum: 0,
            rrCount: 0,
            winRatePct: 50,
            avgRR: 0,
            avgPnl: 0,
            expectancy: 0,
            dynamicWeight: 1.0,
            demoted: false,
            boosted: false,
          };
        }
        const ce = this.categories[cat];
        ce.trades += 1;
        if (isWin) ce.wins += 1;
        else ce.losses += 1;
        ce.pnlTotal = Number((ce.pnlTotal + pnlNum).toFixed(4));
        ce.rrSum += rrNum;
        ce.rrCount += 1;
        this._recomputeEntry(ce);
      }
    }

    this._save();
    return this.getReport();
  }

  getWeight(name, category) {
    const p = this.patterns[name];
    const c = this.categories[category];
    if (p && p.trades >= 4) return p.dynamicWeight;
    if (c && c.trades >= 4) return c.dynamicWeight;
    return 1.0;
  }

  getReport() {
    const patternList = Object.values(this.patterns).sort(
      (a, b) => b.trades - a.trades || b.winRatePct - a.winRatePct
    );
    const categoryList = Object.values(this.categories).sort(
      (a, b) => b.trades - a.trades || b.winRatePct - a.winRatePct
    );
    return {
      totalTrackedPatterns: patternList.length,
      demotedCount: patternList.filter((p) => p.demoted).length,
      boostedCount: patternList.filter((p) => p.boosted).length,
      patterns: patternList,
      categories: categoryList,
    };
  }
}

module.exports = { PatternPerformance };
