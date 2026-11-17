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

// Deriv's markets, in two families (owner, 2026-11-15: "group by real market and fake"):
//  * REAL markets follow real-world prices and news: forex, metals and energy, stock indices, crypto.
//  * SYNTHETIC markets are Deriv's own simulated prices (a random-number generator with a fixed, audited
//    volatility): they trade 24/7 and are unaffected by real-world news.
// The live active_symbols list (refresh) adds anything Deriv lists that is not here, in the right family.
const m = (id, name, market, submarket, extra) => Object.assign({ id, name, market, submarket }, extra || {});
const STATIC = [
  // ---- Real: commodities ----
  m('frxXAUUSD', 'Gold/USD', 'commodities', 'metals', { primary: true }),
  m('frxXAGUSD', 'Silver/USD', 'commodities', 'metals'),
  m('frxXPTUSD', 'Platinum/USD', 'commodities', 'metals'),
  m('frxXPDUSD', 'Palladium/USD', 'commodities', 'metals'),
  m('frxBROUSD', 'Oil/USD (Brent)', 'commodities', 'energy'),
  // ---- Real: forex ----
  ...[['EURUSD', 'EUR/USD'], ['GBPUSD', 'GBP/USD'], ['USDJPY', 'USD/JPY'], ['AUDUSD', 'AUD/USD'], ['USDCAD', 'USD/CAD'], ['USDCHF', 'USD/CHF']]
    .map(([s, n]) => m('frx' + s, n, 'forex', 'major_pairs')),
  ...[['NZDUSD', 'NZD/USD'], ['EURGBP', 'EUR/GBP'], ['EURJPY', 'EUR/JPY'], ['GBPJPY', 'GBP/JPY'], ['AUDJPY', 'AUD/JPY'], ['EURAUD', 'EUR/AUD'], ['EURCAD', 'EUR/CAD'], ['EURCHF', 'EUR/CHF'], ['GBPAUD', 'GBP/AUD'], ['AUDCAD', 'AUD/CAD']]
    .map(([s, n]) => m('frx' + s, n, 'forex', 'minor_pairs')),
  // ---- Real: stock indices ----
  ...[['OTC_DJI', 'Wall Street 30'], ['OTC_SPC', 'US 500'], ['OTC_NDX', 'US Tech 100'], ['OTC_FTSE', 'UK 100'], ['OTC_GDAXI', 'Germany 40'],
    ['OTC_FCHI', 'France 40'], ['OTC_SX5E', 'Euro 50'], ['OTC_N225', 'Japan 225'], ['OTC_AS51', 'Australia 200'], ['OTC_HSI', 'Hong Kong 50'], ['OTC_AEX', 'Netherlands 25'], ['OTC_SSMI', 'Swiss 20']]
    .map(([s, n]) => m(s, n, 'indices', 'stock_indices')),
  // ---- Real: crypto ----
  ...[['cryBTCUSD', 'BTC/USD'], ['cryETHUSD', 'ETH/USD'], ['cryLTCUSD', 'LTC/USD'], ['cryBCHUSD', 'BCH/USD'], ['cryXRPUSD', 'XRP/USD']]
    .map(([s, n]) => m(s, n, 'cryptocurrency', 'non_stable_coin')),
  // ---- Synthetic: Volatility ----
  ...[10, 25, 50, 75, 100].map((v) => m('R_' + v, 'Volatility ' + v + ' Index', 'synthetic_index', 'random_index')),
  ...[10, 15, 25, 30, 50, 75, 90, 100, 150, 250].map((v) => m('1HZ' + v + 'V', 'Volatility ' + v + ' (1s) Index', 'synthetic_index', 'random_index')),
  // ---- Synthetic: Crash/Boom ----
  ...[['BOOM300N', 'Boom 300'], ['BOOM500', 'Boom 500'], ['BOOM600', 'Boom 600'], ['BOOM900', 'Boom 900'], ['BOOM1000', 'Boom 1000'],
    ['CRASH300N', 'Crash 300'], ['CRASH500', 'Crash 500'], ['CRASH600', 'Crash 600'], ['CRASH900', 'Crash 900'], ['CRASH1000', 'Crash 1000']]
    .map(([s, n]) => m(s, n + ' Index', 'synthetic_index', 'crash_index')),
  // ---- Synthetic: Jump, Step, Range Break, DEX, Drift Switch, Bull/Bear ----
  ...[10, 25, 50, 75, 100].map((v) => m('JD' + v, 'Jump ' + v + ' Index', 'synthetic_index', 'jump_index')),
  m('stpRNG', 'Step Index 100', 'synthetic_index', 'step_index'),
  ...[2, 3, 4, 5].map((v) => m('stpRNG' + v, 'Step Index ' + v + '00', 'synthetic_index', 'step_index')),
  m('RB100', 'Range Break 100 Index', 'synthetic_index', 'range_break'), m('RB200', 'Range Break 200 Index', 'synthetic_index', 'range_break'),
  ...[600, 900, 1500].flatMap((v) => [m('DEX' + v + 'UP', 'DEX ' + v + ' Up Index', 'synthetic_index', 'dex_index'), m('DEX' + v + 'DN', 'DEX ' + v + ' Down Index', 'synthetic_index', 'dex_index')]),
  ...[10, 20, 30].map((v) => m('DSI' + v, 'Drift Switch Index ' + v, 'synthetic_index', 'drift_switch')),
  m('RDBULL', 'Bull Market Index', 'synthetic_index', 'daily_reset'), m('RDBEAR', 'Bear Market Index', 'synthetic_index', 'daily_reset'),
];

// The two families and their groups, in the order the market browser shows them.
const SYNTHETIC_MARKETS = new Set(['synthetic_index', 'derived', 'basket_index']);
const GROUPS = [
  { family: 'real', key: 'metals', label: 'Metals' }, { family: 'real', key: 'energy', label: 'Energy' },
  { family: 'real', key: 'major_pairs', label: 'Forex majors' }, { family: 'real', key: 'minor_pairs', label: 'Forex minors' },
  { family: 'real', key: 'exotic_pairs', label: 'Forex exotics' }, { family: 'real', key: 'stock_indices', label: 'Stock indices' },
  { family: 'real', key: 'non_stable_coin', label: 'Crypto' },
  { family: 'synthetic', key: 'random_index', label: 'Volatility' }, { family: 'synthetic', key: 'crash_index', label: 'Crash / Boom' },
  { family: 'synthetic', key: 'jump_index', label: 'Jump' }, { family: 'synthetic', key: 'step_index', label: 'Step' },
  { family: 'synthetic', key: 'range_break', label: 'Range Break' }, { family: 'synthetic', key: 'dex_index', label: 'DEX' },
  { family: 'synthetic', key: 'drift_switch', label: 'Drift Switch' }, { family: 'synthetic', key: 'daily_reset', label: 'Bull / Bear' },
];
function familyOf(item) { return SYNTHETIC_MARKETS.has(String(item && item.market)) ? 'synthetic' : 'real'; }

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
  isSynthetic(symbol) { return familyOf(this.get(symbol)) === 'synthetic'; }
  /** How this market trades: Rise/Fall on ticks (synthetics) or Multipliers on candles (everything else). */
  contractMode(symbol) { this.assert(symbol); return this.isSynthetic(symbol) ? 'risefall' : 'multiplier'; }
  multipliers(symbol) { return this.get(symbol)?.multipliers || DEFAULT_MULTIPLIERS[symbol] || null; }
  primary() { return [...this.items.values()].find(m => m.primary)?.id || 'frxXAUUSD'; }
  list() {
    const order = { commodities: 0, synthetic_index: 1, forex: 2 };
    return [...this.items.values()].map(m => ({ ...m, family: familyOf(m), mode: familyOf(m) === 'synthetic' ? 'risefall' : 'multiplier' }))
      .sort((a, b) => (b.primary ? 1 : 0) - (a.primary ? 1 : 0) || (order[a.market] ?? 9) - (order[b.market] ?? 9) || a.name.localeCompare(b.name));
  }
  /** The market browser: Real and Synthetic, each split into its groups (unknown submarkets go to "Other"). */
  grouped() {
    const out = { real: [], synthetic: [] };
    const items = this.list();
    for (const fam of ['real', 'synthetic']) {
      const famItems = items.filter((i) => i.family === fam);
      const known = new Set();
      for (const g of GROUPS.filter((x) => x.family === fam)) {
        const list = famItems.filter((i) => i.submarket === g.key).map((i) => ({ id: i.id, name: i.name, open: i.open, suspended: i.suspended }));
        list.forEach((i) => known.add(i.id));
        if (list.length) out[fam].push({ key: g.key, label: g.label, markets: list });
      }
      const other = famItems.filter((i) => !known.has(i.id)).map((i) => ({ id: i.id, name: i.name, open: i.open, suspended: i.suspended }));
      if (other.length) out[fam].push({ key: 'other', label: 'Other', markets: other });
    }
    return out;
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
module.exports = { familyOf, GROUPS, MarketCatalog, catalog, SYMBOL_RE, STATIC, GRANULARITIES, DEFAULT_MULTIPLIERS };
