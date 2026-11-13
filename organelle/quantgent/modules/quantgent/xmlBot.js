'use strict';
/**
 * Runs a Deriv Bot's own logic inside Quantgent, safely.
 *
 * The bot files were compiled to plain JSON block trees by research/research.py bots-export (risky files,
 * the ones that download code or message Telegram, are never exported). This interpreter walks those
 * trees: there is no eval, no network, no timers and a hard step budget per decision. It understands the
 * Blockly blocks the bots use (logic, maths, lists, text, variables, procedures, ticks, candles, digits,
 * indicators, contract results).
 *
 * What is NOT the bot's: the stake. Every bot's amount, martingale and loss recovery are ignored; the
 * stake always comes from Quantgent's risk engine. trade_again, notifications and timers do nothing.
 */
const fs = require('node:fs'), path = require('node:path');
const LIB = path.join(__dirname, '..', '..', 'bots');
const { sma, ema, rsi, bands, macd } = require('./botRules');

class Budget extends Error {}
class Flow { constructor(kind) { this.kind = kind; } }

function loadManifest(dir = LIB) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch { return []; }
}
function loadTree(id, dir = LIB) {
  if (!/^xml_[0-9a-f]{10}$/.test(id)) throw new Error('Invalid bot id');
  return JSON.parse(fs.readFileSync(path.join(dir, 'library', id + '.json'), 'utf8'));
}

const num = x => (x === null || x === undefined || x === '' ? 0 : Number(x));
const listOf = x => (Array.isArray(x) ? x : x === null || x === undefined ? [] : [x]);

class XmlBot {
  constructor(tree, { seed = 7, maxSteps = 50000, params = {} } = {}) {
    this.tree = tree; this.vars = new Map(); this.maxSteps = maxSteps; this.params = params;
    this.rng = seed >>> 0; this.totalProfit = 0; this.runs = 0; this.last = null; this.balance = 0;
    const f = tree.fields || {};
    this.defaultTf = Number((f.CANDLEINTERVAL_LIST || []).find(x => /^\d+$/.test(x)) || 60);
    this.durationUnit = (f.DURATIONTYPE_LIST || ['t'])[0] || 't';
    this.ctx = { prices: [], times: [], pipSize: 2 };
    this.initialised = false;
  }
  random() { this.rng = (this.rng * 1664525 + 1013904223) >>> 0; return this.rng / 4294967296; }

  // -- public lifecycle ---------------------------------------------------------------------------------
  /** Decide on the latest tick. Returns null or {type, duration, durationUnit, barrier, reason}. */
  decide({ prices, times, pipSize = 2, balance = 0 }) {
    this.ctx = { prices, times, pipSize }; this.balance = balance; this.steps = 0; this.purchase = null;
    try {
      if (!this.initialised) { this.initialised = true; for (const s of this.tree.init) this.run(s); }
      for (const s of this.tree.tick || []) this.run(s);
      for (const s of this.tree.before || []) { this.run(s); if (this.purchase) break; }
    } catch (e) {
      if (e instanceof Budget) { this.lastError = 'step budget exceeded'; return null; }
      if (e instanceof Flow) return null;
      this.lastError = e.message; return null;
    }
    if (!this.purchase) return null;
    const type = this.purchase, o = this.tree.options || {};
    const dur = Math.round(num(this.safeEval(o.DURATION)) || 5), pred = o.PREDICTION ? Math.round(num(this.safeEval(o.PREDICTION))) : undefined;
    return { type, duration: Math.max(1, Math.min(dur, 600)), durationUnit: this.durationUnit, barrier: /^DIGIT(OVER|UNDER|MATCH|DIFF)$/.test(type) ? pred : undefined,
      reason: 'Bot logic bought ' + type };
  }
  /** Feed the settled result back so the bot's own state (direction flips, counters) stays faithful. */
  settled({ profit, type, stake, payout, entrySpot, exitSpot }) {
    this.last = { profit, win: profit > 0, type, stake, payout, entrySpot, exitSpot };
    this.totalProfit += profit; this.runs++; this.steps = 0; this.purchase = null;
    try { for (const s of this.tree.after || []) this.run(s); } catch (e) { if (!(e instanceof Flow)) this.lastError = e.message; }
  }

  // -- interpreter ---------------------------------------------------------------------------------------
  tick() { if (++this.steps > this.maxSteps) throw new Budget(); }
  safeEval(node) { try { this.steps = 0; return this.eval(node); } catch { return null; } }
  run(node) {
    for (let b = node; b; b = b.n) { this.tick(); this.stmt(b); if (this.purchase) return; }
  }
  v(b, name) { return this.eval(b.v?.[name]); }
  stmt(b) {
    const t = b.t, f = b.f || {};
    switch (t) {
      case 'variables_set': this.vars.set(f.VAR, this.v(b, 'VALUE')); return;
      case 'math_change': this.vars.set(f.VAR, num(this.vars.get(f.VAR)) + num(this.v(b, 'DELTA'))); return;
      case 'controls_if': {
        const n = Number(b.m?.elseif || 0);
        for (let i = 0; i <= n; i++) if (this.v(b, 'IF' + i)) { if (b.s?.['DO' + i]) this.run(b.s['DO' + i]); return; }
        if (b.m?.else && b.s?.ELSE) this.run(b.s.ELSE);
        return;
      }
      case 'controls_whileUntil': {
        const until = f.MODE === 'UNTIL';
        for (let i = 0; i < 1000; i++) { const c = !!this.v(b, 'BOOL'); if (until ? c : !c) break; if (this.loopBody(b.s?.DO)) break; }
        return;
      }
      case 'controls_repeat_ext': case 'controls_repeat': {
        const n = Math.min(1000, num(t === 'controls_repeat' ? f.TIMES : this.v(b, 'TIMES')));
        for (let i = 0; i < n; i++) if (this.loopBody(b.s?.DO)) break; return;
      }
      case 'controls_for': {
        const from = num(this.v(b, 'FROM')), to = num(this.v(b, 'TO')), by = Math.abs(num(this.v(b, 'BY')) || 1);
        let i = from, k = 0;
        while ((from <= to ? i <= to : i >= to) && k++ < 1000) { this.vars.set(f.VAR, i); if (this.loopBody(b.s?.DO)) break; i += from <= to ? by : -by; }
        return;
      }
      case 'controls_forEach': {
        for (const x of listOf(this.v(b, 'LIST')).slice(0, 1000)) { this.vars.set(f.VAR, x); if (this.loopBody(b.s?.DO)) break; }
        return;
      }
      case 'controls_flow_statements': throw new Flow(f.FLOW === 'CONTINUE' ? 'continue' : 'break');
      case 'purchase': case 'apollo_purchase': this.purchase = f.PURCHASE_LIST; return;
      case 'procedures_callnoreturn': this.call(b); return;
      case 'procedures_ifreturn': return;
      case 'lists_setIndex': {
        const list = listOf(this.v(b, 'LIST')), val = this.v(b, 'TO'), i = this.index(list, f.WHERE, this.v(b, 'AT'), f.MODE === 'INSERT');
        if (f.MODE === 'INSERT') list.splice(i, 0, val); else if (i >= 0 && i < list.length) list[i] = val;
        const lv = b.v?.LIST; if (lv?.t === 'variables_get' && !Array.isArray(this.vars.get(lv.f.VAR))) this.vars.set(lv.f.VAR, list);
        return;
      }
      case 'text_append': this.vars.set(f.VAR, String(this.vars.get(f.VAR) ?? '') + String(this.v(b, 'TEXT') ?? '')); return;
      case 'timeout': if (b.s?.TIMEOUTSTACK) this.run(b.s.TIMEOUTSTACK); return;        // no timers: run now
      case 'tick_analysis': return;
      case 'lists_statement': return;
      default:
        if (b.s) for (const k of Object.keys(b.s)) if (/STACK|DO|STATEMENT/.test(k) && b.s[k]) this.run(b.s[k]);
        // notify, text_print, trade_again, sell_at_market, set_sl/tp and other effects: no-ops here
    }
  }
  loopBody(body) {
    try { if (body) this.run(body); return !!this.purchase; }
    catch (e) { if (e instanceof Flow) return e.kind === 'break'; throw e; }
  }
  call(b) {
    const name = b.m?.name, p = this.tree.procedures?.[name];
    if (!p) return null;
    if ((this.depth = (this.depth || 0) + 1) > 50) { this.depth--; throw new Budget(); }
    try {
      const args = (p.args || []).map((a, i) => [a, this.eval(b.v?.['ARG' + i])]);
      for (const [a, val] of args) this.vars.set(a, val);
      if (p.body) this.run(p.body);
      return p.ret ? this.eval(p.ret) : null;
    } finally { this.depth--; }
  }
  index(list, where, at, inserting = false) {
    const n = list.length, k = Math.floor(num(at));
    switch (where) {
      case 'FIRST': return 0;
      case 'LAST': return inserting ? n : n - 1;
      case 'FROM_END': return n - k + (inserting ? 1 : 0);
      case 'RANDOM': return Math.floor(this.random() * n);
      default: return k - 1;
    }
  }
  candles(tf) {
    const g = tf === 'default' || !tf ? this.defaultTf : Number(tf), { prices, times } = this.ctx, out = [];
    for (let i = 0; i < prices.length; i++) {
      const b = Math.floor(times[i] / g) * g, last = out[out.length - 1];
      if (last && last.epoch === b) { last.high = Math.max(last.high, prices[i]); last.low = Math.min(last.low, prices[i]); last.close = prices[i]; }
      else out.push({ epoch: b, open: prices[i], high: prices[i], low: prices[i], close: prices[i] });
    }
    return out;
  }
  digit(p) { const d = this.ctx.pipSize ?? 2; return Math.round(p * 10 ** d) % 10; }
  detail(i) {
    const l = this.last || {};
    return { 1: null, 2: l.stake, 3: l.payout, 4: l.profit, 5: l.type, 6: l.entrySpot, 7: l.entrySpot, 8: l.exitSpot, 9: l.exitSpot, 10: null, 11: l.win ? 'win' : 'loss' }[Number(i)] ?? null;
  }
  eval(b) {
    if (!b) return null;
    this.tick();
    const t = b.t, f = b.f || {}, v = n => this.v(b, n), P = this.ctx.prices;
    switch (t) {
      case 'math_number': case 'math_number_positive': return num(f.NUM);
      case 'text': return f.TEXT ?? '';
      case 'logic_boolean': return f.BOOL === 'TRUE';
      case 'logic_null': return null;
      case 'variables_get': return this.vars.has(f.VAR) ? this.vars.get(f.VAR) : null;
      case 'logic_negate': return !v('BOOL');
      case 'logic_operation': return f.OP === 'AND' ? !!v('A') && !!v('B') : !!v('A') || !!v('B');
      case 'logic_ternary': return v('IF') ? v('THEN') : v('ELSE');
      case 'logic_compare': {
        const a = v('A'), c = v('B');
        switch (f.OP) { case 'EQ': return a == c; case 'NEQ': return a != c; case 'LT': return a < c; case 'LTE': return a <= c; case 'GT': return a > c; default: return a >= c; } // eslint-disable-line eqeqeq
      }
      case 'math_arithmetic': {
        const a = num(v('A')), c = num(v('B'));
        return { ADD: a + c, MINUS: a - c, MULTIPLY: a * c, DIVIDE: c === 0 ? 0 : a / c, POWER: a ** c }[f.OP] ?? 0;
      }
      case 'math_single': case 'math_round': case 'math_trig': {
        const x = num(v('NUM'));
        return { ROOT: Math.sqrt(x), ABS: Math.abs(x), NEG: -x, LN: Math.log(x), LOG10: Math.log10(x), EXP: Math.exp(x), POW10: 10 ** x,
          ROUND: Math.round(x), ROUNDUP: Math.ceil(x), ROUNDDOWN: Math.floor(x), SIN: Math.sin(x / 180 * Math.PI), COS: Math.cos(x / 180 * Math.PI), TAN: Math.tan(x / 180 * Math.PI) }[f.OP] ?? x;
      }
      case 'math_modulo': { const d = num(v('DIVISOR')); return d === 0 ? 0 : num(v('DIVIDEND')) % d; }
      case 'math_constant': return { PI: Math.PI, E: Math.E, GOLDEN_RATIO: 1.618033988749895, SQRT2: Math.SQRT2, SQRT1_2: Math.SQRT1_2, INFINITY: Infinity }[f.CONSTANT] ?? 0;
      case 'math_number_property': {
        const x = num(v('NUMBER_TO_CHECK'));
        switch (f.PROPERTY) {
          case 'EVEN': return x % 2 === 0; case 'ODD': return Math.abs(x % 2) === 1; case 'WHOLE': return Number.isInteger(x);
          case 'POSITIVE': return x > 0; case 'NEGATIVE': return x < 0; case 'DIVISIBLE_BY': { const d = num(v('DIVISOR')); return d !== 0 && x % d === 0; }
          case 'PRIME': if (x < 2 || !Number.isInteger(x)) return false; for (let i = 2; i * i <= x; i++) if (x % i === 0) return false; return true;
          default: return false;
        }
      }
      case 'math_random_int': { const a = num(v('FROM')), c = num(v('TO')); return Math.floor(this.random() * (Math.abs(c - a) + 1)) + Math.min(a, c); }
      case 'math_random_float': return this.random();
      case 'math_on_list': {
        const xs = listOf(v('LIST')).map(num); if (!xs.length) return null;
        const s = xs.reduce((a, c) => a + c, 0), m = s / xs.length, sorted = [...xs].sort((a, c) => a - c);
        return { SUM: s, MIN: sorted[0], MAX: sorted.at(-1), AVERAGE: m, MEDIAN: sorted[Math.floor((sorted.length - 1) / 2)],
          STD_DEV: Math.sqrt(xs.reduce((a, c) => a + (c - m) ** 2, 0) / xs.length), RANDOM: xs[Math.floor(this.random() * xs.length)], MODE: sorted[0] }[f.OP] ?? null;
      }
      case 'text_join': { let s = ''; for (let i = 0; i < Number(b.m?.items ?? 0); i++) s += String(v('ADD' + i) ?? ''); return s; }
      case 'text_length': return String(v('VALUE') ?? '').length;
      case 'text_charAt': { const s = String(v('VALUE') ?? ''); return s.charAt(this.index([...s], f.WHERE, v('AT'))); }
      case 'text_getSubstring': { const s = String(v('STRING') ?? ''), a = this.index([...s], f.WHERE1, v('AT1')), c = this.index([...s], f.WHERE2, v('AT2')); return s.slice(a, c + 1); }
      case 'text_prompt_ext': return this.params[String(this.eval(b.v?.TEXT) ?? '')] ?? null;
      case 'lists_create_with': { const n = Number(b.m?.items ?? 0), out = []; for (let i = 0; i < n; i++) out.push(v('ADD' + i)); return out; }
      case 'lists_create_empty': return [];
      case 'lists_repeat': return Array(Math.min(1000, num(v('NUM')))).fill(v('ITEM'));
      case 'lists_length': return listOf(v('VALUE')).length;
      case 'lists_isEmpty': return listOf(v('VALUE')).length === 0;
      case 'lists_indexOf': { const l = listOf(v('VALUE')), x = v('FIND'); return (f.END === 'LAST' ? l.lastIndexOf(x) : l.indexOf(x)) + 1; }
      case 'lists_getIndex': {
        const l = listOf(v('VALUE')), i = this.index(l, f.WHERE, v('AT')), x = l[i];
        if (/REMOVE/.test(f.MODE || '') && i >= 0 && i < l.length) l.splice(i, 1);
        return x === undefined ? null : x;
      }
      case 'lists_getSublist': { const l = listOf(v('LIST')), a = this.index(l, f.WHERE1, v('AT1')), c = this.index(l, f.WHERE2, v('AT2')); return l.slice(Math.max(0, a), c + 1); }
      case 'lists_split': return f.MODE === 'JOIN' ? listOf(v('INPUT')).join(String(v('DELIM') ?? '')) : String(v('INPUT') ?? '').split(String(v('DELIM') ?? ''));
      case 'lists_sort': { const l = [...listOf(v('LIST'))]; l.sort((a, c) => f.TYPE === 'TEXT' ? String(a).localeCompare(String(c)) : num(a) - num(c)); return f.DIRECTION === '-1' ? l.reverse() : l; }
      case 'procedures_callreturn': return this.call(b);
      // market data
      case 'tick': return P.at(-1) ?? null;
      case 'ticks': return [...P];
      case 'tick_string': return P.length ? String(P.at(-1)) : '';
      case 'last_digit': return P.length ? this.digit(P.at(-1)) : null;
      case 'lastDigitList': return P.map(p => this.digit(p));
      case 'epoch': return this.ctx.times.at(-1) ?? Math.floor(Date.now() / 1000);
      case 'check_direction': { if (P.length < 2) return false; const d = P.at(-1) - P.at(-2); return f.CHECK_DIRECTION === 'rise' ? d > 0 : f.CHECK_DIRECTION === 'fall' ? d < 0 : d === 0; }
      case 'read_ohlc': { const c = this.candles(f.CANDLEINTERVAL_LIST), k = Math.max(1, Math.floor(num(v('CANDLEINDEX')) || 1)), x = c[c.length - k]; return x ? x[f.OHLCFIELD_LIST] ?? null : null; }
      case 'read_ohlc_obj': { const o = v('OHLCOBJ'); return o ? o[f.OHLCFIELD_LIST] ?? null : null; }
      case 'ohlc_values': return this.candles(f.CANDLEINTERVAL_LIST).map(c => c[f.OHLCFIELD_LIST]);
      case 'ohlc_values_in_list': return listOf(v('OHLCLIST')).map(c => c?.[f.OHLCFIELD_LIST]);
      case 'ohlc': return this.candles(f.CANDLEINTERVAL_LIST);
      case 'get_ohlc': { const c = this.candles(f.CANDLEINTERVAL_LIST), k = Math.max(1, Math.floor(num(v('CANDLEINDEX')) || 1)); return c[c.length - k] ?? null; }
      case 'is_candle_black': { const o = v('OHLCOBJ'); return o ? o.close < o.open : false; }
      case 'sma': case 'smaa': { const a = sma(listOf(v('INPUT')).map(num), Math.max(1, num(v('PERIOD')))); return t === 'sma' ? a.at(-1) ?? null : a.filter(x => x !== null); }
      case 'ema': case 'emaa': { const a = ema(listOf(v('INPUT')).map(num), Math.max(1, num(v('PERIOD')))); return t === 'ema' ? a.at(-1) ?? null : a.filter(x => x !== null); }
      case 'rsi': case 'rsia': { const a = rsi(listOf(v('INPUT')).map(num), Math.max(1, num(v('PERIOD')))); return t === 'rsi' ? a.at(-1) ?? null : a.filter(x => x !== null); }
      case 'bb': case 'bba': {
        const a = bands(listOf(v('INPUT')).map(num), Math.max(1, num(v('PERIOD'))), num(v('UPMULTIPLIER')) || 2).filter(Boolean), key = { 0: 'mid', 1: 'up', 2: 'lo' }[f.BBRESULT_LIST] || 'mid';
        return t === 'bb' ? a.at(-1)?.[key] ?? null : a.map(x => x[key]);
      }
      case 'macda': {
        const [line, signal] = macd(listOf(v('INPUT')).map(num), num(v('FAST_EMA_PERIOD')) || 12, num(v('SLOW_EMA_PERIOD')) || 26, num(v('SIGNAL_EMA_PERIOD')) || 9);
        const rows = line.map((x, i) => (x === null || signal[i] === null ? null : { 0: x - signal[i], 1: x, 2: signal[i] })).filter(Boolean);
        return rows.map(r => r[f.MACDFIELDS_LIST ?? 1]);
      }
      // account and contract state
      case 'total_profit': return Math.round(this.totalProfit * 100) / 100;
      case 'total_runs': return this.runs;
      case 'balance': return f.BALANCE_TYPE === 'STR' ? String(this.balance) : this.balance;
      case 'contract_check_result': return this.last ? (f.CHECK_RESULT === 'win' ? this.last.win : !this.last.win) : false;
      case 'read_details': return this.detail(f.DETAIL_INDEX);
      case 'payout': case 'ask_price': case 'sell_price': case 'check_sell': return null;
      default: return null;
    }
  }
}

/** Strategy objects for the engine: one instance per session (bots keep their own state). */
function replayStats() {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'research', 'reports', 'bots_replay.json'), 'utf8'));
    return Object.fromEntries(d.rows.map(r => [r.id, r]));
  } catch { return {}; }
}
// A bot is retired (cut) when the replay shows, on BOTH indices, that it loses clearly more than the house
// edge: the 95% upper bound of its average profit per $1 is below -0.03 (Rise/Fall's house edge is about -0.024).
const CUT = -0.03;
function strategies(dir = LIB) {
  const out = {}, replay = replayStats();
  for (const m of loadManifest(dir)) {
    if (!m.runnable || !m.id) continue;
    const r = replay[m.id], sides = r ? ['R_10', 'R_25'].map(k => r[k]).filter(x => x && x.n >= 30) : [];
    const ev = sides.length ? sides.reduce((a, x) => a + x.ev, 0) / sides.length : null;
    // Also cut every bot that buys Digit Matches: that contract keeps 10.7% of each stake by design.
    const retired = (sides.length === 2 && sides.every(x => x.ci[1] < CUT)) || m.contracts.includes('DIGITMATCH');
    const digits = m.contracts.every(c => /^DIGIT/.test(c));
    out[m.id] = {
      name: 'Bot · ' + m.name + (ev === null ? ' · not enough replay trades' : ' · replay ' + (ev >= 0 ? '+' : '') + (ev * 100).toFixed(1) + '% per $1'),
      xmlBot: true, tickOnly: true, warmup: 30, source: m.file, recovery: m.recovery, retired,
      group: retired ? '9 Retired: loses more than the house edge (cut)' : digits ? '5 Synthetic · digit bots (random market, negative odds)' : '4 Synthetic · Rise/Fall bots (random market, negative odds)',
      replay: r ? { R_10: r.R_10, R_25: r.R_25, ev } : null, sortKey: ev ?? -1,
      blurb: 'The bot\'s own logic from ' + m.repo + ' (' + m.file + '), run safely by Quantgent. Its stake and ' + m.recovery +
        ' recovery are ignored: stakes come from the risk engine. Contracts: ' + m.contracts.join(', ') + '. No validated edge.',
      duration: 5, durationUnit: 't',
      instantiate() {
        const bot = new XmlBot(loadTree(m.id, dir));
        return { ...this, instantiate: undefined, bot,
          signal(prices, ctx = {}) {
            if (prices.length < this.warmup) return null;
            return bot.decide({ prices, times: ctx.times || prices.map((_, i) => i), pipSize: ctx.pipSize ?? 2, balance: ctx.balance ?? 0 });
          },
          afterTrade(t) { bot.settled({ profit: t.profit, type: t.type, stake: t.stake, entrySpot: t.entrySpot, exitSpot: t.exitSpot }); } };
      },
      signal() { throw new Error('Instantiate the bot per session'); },
    };
  }
  return out;
}

module.exports = { XmlBot, strategies, loadManifest, loadTree, LIB };
