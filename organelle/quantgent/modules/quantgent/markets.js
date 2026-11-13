'use strict';
/**
 * Market catalog: which Deriv markets Quantgent may chart and trade, and how.
 *
 * * Gold (frxXAUUSD) is the primary market and the default.
 * * Synthetic indices trade Rise/Fall on ticks (the existing path): the strategy sees ticks.
 * * Every other market (metals, forex, stock indices, crypto) trades Multipliers on candles:
 *   the strategy sees closed candles and every position carries a stop-loss and take-profit.
 *   Rise/Fall on these markets pays too little (gold: 17.40 per 10 staked, break-even 57.5%).
 *
 * The static list is always available; refresh() widens it with Deriv's live active_symbols,
 * so any market Deriv lists can be selected. A symbol must match a strict pattern AND be in
 * the catalog before any request uses it.
 */
const SYMBOL_RE = /^[A-Za-z0-9_]{2,24}$/;

const STATIC = [
  { id: 'frxXAUUSD', name: 'Gold/USD', market: 'commodities', submarket: 'metals', primary: true },
  { id: 'frxXAGUSD', name: 'Silver/USD', market: 'commodities', submarket: 'metals' },
  { id: 'frxXPTUSD', name: 'Platinum/USD', market: 'commodities', submarket: 'metals' },
  { id: 'frxXPDUSD', name: 'Palladium/USD', market: 'commodities', submarket: 'metals' },
  { id: 'R_10', name: 'Volatility 10 Index', market: 'synthetic_index', submarket: 'random_index' },
  { id: 'R_25', name: 'Volatility 25 Index', market: 'synthetic_index', submarket: 'random_index' },
  { id: 'R_50', name: 'Volatility 50 Index', market: 'synthetic_index', submarket: 'random_index' },
  { id: 'R_75', name: 'Volatility 75 Index', market: 'synthetic_index', submarket: 'random_index' },
  { id: 'R_100', name: 'Volatility 100 Index', market: 'synthetic_index', submarket: 'random_index' },
  { id: '1HZ10V', name: 'Volatility 10 (1s) Index', market: 'synthetic_index', submarket: 'random_index' },
  { id: '1HZ25V', name: 'Volatility 25 (1s) Index', market: 'synthetic_index', submarket: 'random_index' },
  { id: '1HZ50V', name: 'Volatility 50 (1s) Index', market: 'synthetic_index', submarket: 'random_index' },
  { id: '1HZ75V', name: 'Volatility 75 (1s) Index', market: 'synthetic_index', submarket: 'random_index' },
  { id: '1HZ100V', name: 'Volatility 100 (1s) Index', market: 'synthetic_index', submarket: 'random_index' },
  { id: 'frxEURUSD', name: 'EUR/USD', market: 'forex', submarket: 'major_pairs' },
  { id: 'frxGBPUSD', name: 'GBP/USD', market: 'forex', submarket: 'major_pairs' },
  { id: 'frxUSDJPY', name: 'USD/JPY', market: 'forex', submarket: 'major_pairs' },
];

// Multiplier values Deriv accepted for gold on the current API (verified by public proposal).
const DEFAULT_MULTIPLIERS = { frxXAUUSD: [50, 100, 150, 250, 500] };
const GRANULARITIES = [60, 300, 900, 1800, 3600, 14400, 86400];

class MarketCatalog {
  constructor(list = STATIC) {
    this.items = new Map(list.map(m => [m.id, { ...m }]));
    this.refreshedAt = null;
  }
  isValid(symbol) { return typeof symbol === 'string' && SYMBOL_RE.test(symbol) && this.items.has(symbol); }
  assert(symbol) { if (!this.isValid(symbol)) throw new Error('Unsupported market'); return this.items.get(symbol); }
  get(symbol) { return this.items.get(symbol) || null; }
  isSynthetic(symbol) { return this.get(symbol)?.market === 'synthetic_index'; }
  /** How this market trades: Rise/Fall on ticks (synthetics) or Multipliers on candles (everything else). */
  contractMode(symbol) { this.assert(symbol); return this.isSynthetic(symbol) ? 'risefall' : 'multiplier'; }
  multipliers(symbol) { return this.get(symbol)?.multipliers || DEFAULT_MULTIPLIERS[symbol] || null; }
  primary() { return [...this.items.values()].find(m => m.primary)?.id || 'frxXAUUSD'; }
  list() {
    const order = { commodities: 0, synthetic_index: 1, forex: 2 };
    return [...this.items.values()].map(m => ({ ...m, mode: m.market === 'synthetic_index' ? 'risefall' : 'multiplier' }))
      .sort((a, b) => (b.primary ? 1 : 0) - (a.primary ? 1 : 0) || (order[a.market] ?? 9) - (order[b.market] ?? 9) || a.name.localeCompare(b.name));
  }
  /** Merge Deriv's active_symbols (public). Known entries keep their flags; nothing is removed. */
  merge(activeSymbols) {
    let added = 0;
    for (const s of Array.isArray(activeSymbols) ? activeSymbols : []) {
      const id = s?.underlying_symbol || s?.symbol;
      if (!SYMBOL_RE.test(String(id || '')) || !s.market) continue;
      const prev = this.items.get(id);
      this.items.set(id, { ...(prev || {}), id, name: String(s.underlying_symbol_name || s.display_name || prev?.name || id).slice(0, 60),
        market: String(s.market), submarket: String(s.submarket || ''), open: s.exchange_is_open === 1 || s.exchange_is_open === true,
        suspended: s.is_trading_suspended === 1 || s.is_trading_suspended === true });
      if (!prev) added++;
    }
    this.refreshedAt = Date.now();
    return added;
  }
  async refresh(client) {
    const r = await client.send({ active_symbols: 'brief' }, { timeoutMs: 10000 });
    return this.merge(r.active_symbols);
  }
}

const catalog = new MarketCatalog();
module.exports = { MarketCatalog, catalog, SYMBOL_RE, STATIC, GRANULARITIES, DEFAULT_MULTIPLIERS };
