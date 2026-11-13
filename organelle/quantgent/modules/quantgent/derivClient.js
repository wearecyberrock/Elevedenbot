'use strict';
/**
 * Deriv API client (WebSocket) for Quantgent Trader.
 *
 * Uses the current public market-data socket and PAT + App ID -> REST OTP -> demo socket.
 * Account type and official OTP path are verified before connecting. Real purchases require
 * an explicit runtime permission callback; verifying a real socket alone never permits buying.
 * No WebSocket authorize message is sent. Secrets and OTP URLs must never be logged.
 * Tests inject fake REST and WebSocket transports, separately from the live public-data probe.
 */
const { EventEmitter } = require('events');
const { catalog } = require('./markets');

function brokerNumber(value){if(value==null||!['number','string'].includes(typeof value)||String(value).trim()===''||!Number.isFinite(Number(value)))throw Error('Invalid numeric broker response');return Number(value);}
const DEFAULT_URL = 'wss://api.derivws.com/trading/v1/options/ws/public';

class DerivClient extends EventEmitter {
  constructor({ token, appId, accountId, accountType = 'demo', realPermission = () => false, fetch: fetchImpl = globalThis.fetch, url, wsFactory, autoReconnect = false, pingIntervalMs = 30000 } = {}) {
    super();
    this.token = token;
    if(!['demo','real'].includes(accountType))throw Error('Invalid account environment');
    this.accountType=accountType;this.realPermission=realPermission;
    this.accountId = accountId;
    this.fetch = fetchImpl;
    this.appId = appId || process.env.DERIV_APP_ID || '';
    this.url = url || DEFAULT_URL;
    this.wsFactory = wsFactory || ((u) => {
      const local = ['localhost','127.0.0.1','[::1]'].includes(new URL(u).hostname);
      const proxy = local ? null : process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
      const agent = proxy ? new (require('https-proxy-agent').HttpsProxyAgent)(proxy) : undefined;
      return new (require('ws'))(u, { agent, handshakeTimeout: 15000 });
    });
    this.autoReconnect = autoReconnect;
    this.pingIntervalMs = pingIntervalMs;
    this.pingTimer = null;
    this.ws = null;
    this.nextReq = 1;
    this.pending = new Map();      // req_id -> {resolve, reject, timer}
    this.subs = new Map();         // subscription id -> handler
    this.authorized = null;        // account info after authorize
    this.closed = false;
    this.reconnectMs = 1000;
  }

  async rest(path, method = 'GET') {
    let response;
    try {
      response = await this.fetch('https://api.derivws.com/trading/v1/options' + path, {
        method, headers: { Authorization: 'Bearer ' + this.token, 'Deriv-App-ID': this.appId, 'Content-Type': 'application/json' },
        redirect: 'error', signal: AbortSignal.timeout(15000)
      });
    } catch { throw new Error('Deriv REST connection unavailable'); }
    if (!response.ok) throw Object.assign(new Error('Deriv REST request failed (HTTP ' + response.status + ')'), { status: response.status });
    let result; try { result = await response.json(); } catch { throw new Error('Invalid Deriv REST response'); }
    return result.data;
  }

  async connect() {
    this.closed = false;
    let socketUrl = this.url;
    if (this.token) {
      if (!this.accountId || !this.appId) throw new Error('Deriv account ID and App ID are required for PAT trading');
      const accounts = await this.rest('/accounts');
      const account = Array.isArray(accounts) && accounts.find(a => a.account_id === this.accountId);
      if (!account || account.account_type !== this.accountType || account.status !== 'active') throw new Error('An active '+this.accountType+' account is required');
      const otp = await this.rest('/accounts/' + encodeURIComponent(this.accountId) + '/otp', 'POST');
      let parsed; try { parsed = new URL(otp?.url); } catch { throw new Error('Invalid Deriv OTP URL'); }
      if (parsed.protocol !== 'wss:' || parsed.hostname !== 'api.derivws.com' || parsed.port || parsed.username || parsed.password || parsed.pathname !== '/trading/v1/options/ws/'+this.accountType || !parsed.searchParams.get('otp')) throw new Error('Deriv OTP must target the official '+this.accountType+' WebSocket');
      socketUrl = parsed.href;
      this.authorized = { loginid: account.account_id, currency: account.currency, balance: brokerNumber(account.balance), isVirtual: this.accountType==='demo' };
      if (!Number.isFinite(this.authorized.balance) || this.authorized.balance < 0) throw new Error('Invalid Deriv account balance');
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = this.wsFactory(socketUrl);
      this.ws = ws;
      ws.onopen = async () => {
        try {

          this.reconnectMs = 1000;
          this._startPing();
          this.emit('open', this.authorized);
          if (!settled) { settled = true; resolve(this.authorized); }
        } catch (e) { if (!settled) { settled = true; reject(e); } }
      };
      ws.onmessage = (ev) => this._onMessage(ev.data);
      ws.onerror = (err) => {
        const error = new Error(err?.message || 'socket error');
        if (!settled) { settled = true; reject(error); }
        if (this.listenerCount('error')) this.emit('error', error);
      };
      ws.onclose = () => {
        this._stopPing();
        if (!settled) { settled = true; reject(new Error('Connection closed before authorization')); }
        this.emit('close');
        for (const { reject: rj, timer } of this.pending.values()) { clearTimeout(timer); rj(new Error('Connection closed')); }
        this.pending.clear();
        if (!this.closed && this.autoReconnect) setTimeout(() => this._reconnect(), this.reconnectMs = Math.min(this.reconnectMs * 2, 30000));
      };
    });
  }

  _startPing(intervalMs = this.pingIntervalMs) {
    this._stopPing();
    if (!intervalMs || intervalMs <= 0) return;
    this.pingTimer = setInterval(async () => {
      if (this.ws && this.ws.readyState === 1) {
        try { await this.ping(); } catch {}
      }
    }, intervalMs);
    this.pingTimer.unref?.();
  }

  _stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  ping() {
    return this.send({ ping: 1 }, { timeoutMs: 10000 });
  }

  async _reconnect() {
    if (this.closed) return;
    try { await this.connect(); this.emit('reconnected'); } catch { /* onclose schedules the next try */ }
  }

  _onMessage(raw) {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (msg.req_id && this.pending.has(msg.req_id)) {
      const { resolve, reject, timer, isBuy } = this.pending.get(msg.req_id);
      this.pending.delete(msg.req_id); clearTimeout(timer);
      if (msg.error) reject(Object.assign(new Error(msg.error.message), { code: msg.error.code, orderRejected: !!isBuy && !msg.buy }));
      else resolve(msg);
    }
    const subId = msg.subscription?.id;
    if (subId && this.subs.has(subId)) this.subs.get(subId)(msg);
    if (msg.website_status) { this.emit('broker-status',{siteStatus:msg.website_status.site_status,checkedAt:Date.now()}); }
    if (msg.tick) this.emit('tick', { symbol: msg.tick.symbol, quote: Number(msg.tick.quote), epoch: msg.tick.epoch, pip_size: msg.tick.pip_size });
    if (msg.proposal_open_contract) this.emit('contract', msg.proposal_open_contract);
    if (msg.balance) this.emit('balance', { balance: Number(msg.balance.balance), currency: msg.balance.currency });
    if (msg.ping) this.emit('pong', msg);
  }

  send(payload, { timeoutMs = 20000 } = {}) {
    return new Promise((resolve, reject) => {
      if (payload.buy && (!this.authorized || this.authorized.isVirtual!==true && this.realPermission(payload)!==true))return reject(Object.assign(new Error('Real purchase permission is missing or the risk budget changed'),{orderRejected:true}));
      if (!this.ws || this.ws.readyState !== 1) return reject(new Error('Not connected'));
      const req_id = this.nextReq++;
      const timer = setTimeout(() => { this.pending.delete(req_id); reject(new Error('Deriv request timed out')); }, timeoutMs);
      this.pending.set(req_id, { resolve, reject, timer, isBuy:!!payload.buy });
      try { this.ws.send(JSON.stringify({ ...payload, req_id })); }
      catch (e) { clearTimeout(timer); this.pending.delete(req_id); reject(e); }
    });
  }

  async authorize() { throw new Error('Legacy authorize is disabled; configure PAT, App ID and demo account ID'); }

  // Live ticks for a symbol; `onTick(price)` fires on every tick. Returns a stop() function.
  async subscribeTicks(symbol, onTick) {
    const r = await this.send({ ticks: symbol, subscribe: 1 });
    const id = r.subscription?.id;
    const handler = (m) => { if (m.tick) onTick({ quote: Number(m.tick.quote), epoch: m.tick.epoch, pip_size: m.tick.pip_size }); };
    if (id) this.subs.set(id, handler);
    if (r.tick) onTick({ quote: Number(r.tick.quote), epoch: r.tick.epoch, pip_size: r.tick.pip_size });
    return async () => { if (id) { this.subs.delete(id); try { await this.send({ forget: id }); } catch {} } };
  }

  async balance() {
    const r = await this.send({ balance: 1 });
    if(this.authorized&&(r.balance.loginid!==this.authorized.loginid||r.balance.currency!==this.authorized.currency))throw Error('Broker balance account or currency does not match verified metadata');
    return { balance: brokerNumber(r.balance.balance), currency: r.balance.currency, loginid: r.balance.loginid };
  }

  async history(symbol, { count = 1000, end = 'latest', start, style = 'ticks', granularity = 60 } = {}) {
    if (!catalog.isValid(symbol) || !Number.isInteger(count) || count < 2 || count > 5000 || !['ticks','candles'].includes(style)) throw new Error('Invalid historical data request.');
    const payload = { ticks_history:symbol, count, end, style, adjust_start_time:1 };
    if (start !== undefined) payload.start = start;
    if (style === 'candles') { if (![60,120,180,300,600,900,1800,3600,7200,14400,28800,86400].includes(granularity)) throw new Error('Unsupported candle timeframe.'); payload.granularity = granularity; }
    const r = await this.send(payload);
    if (style === 'candles') return (r.candles || []).map(c => ({time:Number(c.epoch),open:Number(c.open),high:Number(c.high),low:Number(c.low),close:Number(c.close),volume:0}));
    const prices = r.history?.prices?.map(Number), times = r.history?.times?.map(Number);
    if (!prices || !times || prices.length !== times.length || prices.some(p => !Number.isFinite(p) || p <= 0) || times.some((t,i) => !Number.isFinite(t) || i && t < times[i-1])) throw new Error('Broker returned invalid tick history.');
    return { prices, times, pipSize:Number.isInteger(r.pip_size)?r.pip_size:null };
  }
  async marketStatus(symbol) {
    if(!catalog.isValid(symbol))throw new Error('Unsupported market status request.');
    const previous=this.marketStatusCache;
    if(previous&&previous.symbol===symbol&&Date.now()-previous.at<15000)return previous.promise;
    const promise=(async()=>{
      const active=await this.send({active_symbols:'brief'},{timeoutMs:5000});
      const market=active.active_symbols?.find(s=>s.underlying_symbol===symbol);
      const available=!!market&&(market.exchange_is_open===1||market.exchange_is_open===true)&&(market.is_trading_suspended===0||market.is_trading_suspended===false);
      return {siteStatus:'up',available,checkedAt:Date.now(),symbol,source:'Deriv active_symbols (successful broker response, not a global health guarantee)',reason:!available?'This market is closed, suspended or unavailable to this account.':null};
    })();
    this.marketStatusCache={symbol,at:Date.now(),promise};
    try{return await promise;}catch(e){if(this.marketStatusCache?.promise===promise)this.marketStatusCache=null;throw e;}
  }
  async contract(contractId) { const r=await this.send({proposal_open_contract:1,contract_id:Number(contractId)}); return r.proposal_open_contract; }
  async statement(limit=100) { const r=await this.send({statement:1,limit,description:1}); return r.statement?.transactions || []; }
  async portfolio() { const r=await this.send({portfolio:1}); return r.portfolio?.contracts || []; }

  // Price a contract. type: CALL | PUT | DIGITEVEN | DIGITODD | DIGITOVER | DIGITUNDER | MULTUP | MULTDOWN
  // Multipliers have no duration: they need `multiplier` and a limit_order with stop_loss and take_profit
  // (account-currency amounts). Quantgent never sends a multiplier without a stop-loss.
  async proposal({ type, amount, symbol, duration = 5, durationUnit = 't', barrier, currency = 'USD', multiplier, stopLoss, takeProfit }) {
    if (!catalog.isValid(symbol)) throw new Error('Unsupported market');
    const isMult = type === 'MULTUP' || type === 'MULTDOWN';
    const payload = { proposal: 1, amount, basis: 'stake', contract_type: type, currency, underlying_symbol: symbol };
    if (isMult) {
      if (!Number.isFinite(multiplier) || multiplier <= 0) throw new Error('A multiplier contract needs a multiplier');
      if (!Number.isFinite(stopLoss) || stopLoss <= 0 || stopLoss > amount + 1e-9) throw new Error('A multiplier contract needs a stop-loss no larger than the stake');
      payload.multiplier = multiplier;
      payload.limit_order = { stop_loss: round2(stopLoss), ...(Number.isFinite(takeProfit) && takeProfit > 0 ? { take_profit: round2(takeProfit) } : {}) };
    } else { payload.duration = duration; payload.duration_unit = durationUnit; }
    if (barrier !== undefined) payload.barrier = String(barrier);
    const r = await this.send(payload);
    const out = { id: r.proposal.id, ask: brokerNumber(r.proposal.ask_price), spot: Number(r.proposal.spot) };
    if (isMult) {
      const lo = r.proposal.limit_order || {};
      out.payout = null; out.multiplier = multiplier; out.commission = Number(r.proposal.commission) || 0;
      out.stopLoss = lo.stop_loss ? { amount: Math.abs(brokerNumber(lo.stop_loss.order_amount)), price: Number(lo.stop_loss.value) } : null;
      out.takeProfit = lo.take_profit ? { amount: brokerNumber(lo.take_profit.order_amount), price: Number(lo.take_profit.value) } : null;
      out.stopOut = lo.stop_out ? { amount: Math.abs(brokerNumber(lo.stop_out.order_amount)), price: Number(lo.stop_out.value) } : null;
      if (!out.stopLoss) throw new Error('Broker did not confirm the stop-loss; not buying');
    } else out.payout = brokerNumber(r.proposal.payout);
    return out;
  }

  // Close an open contract at the market (used for a multiplier's time exit).
  async sell(contractId) {
    if (!/^\d{1,30}$/.test(String(contractId))) throw new Error('Invalid contract ID');
    const r = await this.send({ sell: Number(contractId), price: 0 });
    return { soldFor: Number(r.sell?.sold_for), transactionId: r.sell?.transaction_id };
  }

  // Buy a priced proposal; resolves when the contract SETTLES, with the real profit.
  // sellAfterMs: for contracts without expiry (multipliers), close at the market after this long.
  async buyAndSettle({ proposalId, maxPrice }, { timeoutMs = 120000, sellAfterMs = null } = {}) {
    if (sellAfterMs) timeoutMs = Math.max(timeoutMs, sellAfterMs + 600000);
    const r = await this.send({ buy: proposalId, price: maxPrice });
    const contractId = r.buy.contract_id;
    if(!/^\d{1,30}$/.test(String(contractId)))throw Error('Invalid purchased contract ID; reconcile the submitted order');
    const actualBuyPrice=brokerNumber(r.buy.buy_price);if(actualBuyPrice<=0||actualBuyPrice>maxPrice+1e-9)throw Error('Purchased price exceeds the authorized maximum; reconcile the order');
    const bought = { contractId, buyPrice: actualBuyPrice, payout: Number(r.buy.payout), transactionId: r.buy.transaction_id, longcode: r.buy.longcode };
    this.emit('bought', bought);
    let exitTimer = null;
    const settled = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { clearTimeout(exitTimer); this.subs.delete(subId); reject(new Error('Contract settle timed out')); }, timeoutMs);
      let subId;
      if (sellAfterMs) exitTimer = setTimeout(() => { this.sell(contractId).catch(e => this.emit('sell-failed', { contractId, message: e.message })); }, sellAfterMs);
      this.send({ proposal_open_contract: 1, contract_id: contractId, subscribe: 1 }).then(resp => {
        subId = resp.subscription?.id;
        const handler = (m) => {
          const c = m.proposal_open_contract; if (!c) return;
          if (c.is_sold === 1 || c.is_expired === 1 && c.status !== 'open') {
            clearTimeout(timer); clearTimeout(exitTimer); if (subId) { this.subs.delete(subId); this.send({ forget: subId }).catch(() => {}); }
            let profit;try{profit=brokerNumber(c.profit);if(String(c.contract_id)!==String(contractId))throw Error('Contract mismatch');}catch{return reject(new Error('Invalid settlement; reconcile the submitted contract'));}
            resolve({ contractId, profit, payout: Number(c.payout), buyPrice: bought.buyPrice, status: c.status, entrySpot: Number(c.entry_spot), exitSpot: Number(c.exit_spot) });
          }
        };
        if (subId) this.subs.set(subId, handler);
        if (resp.proposal_open_contract) handler(resp);
      }).catch(e => { clearTimeout(timer); clearTimeout(exitTimer); if (subId) this.subs.delete(subId); reject(e); });
    });
    this.emit('settled', settled);
    return { ...bought, ...settled };
  }

  close() { this.closed = true; this._stopPing(); try { this.ws?.close(); } catch {} }
}

const round2 = n => Math.round(n * 100) / 100;
module.exports = { DerivClient, DEFAULT_URL };
