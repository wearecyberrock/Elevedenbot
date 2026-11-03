'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createService}=require('../service');
test('reconcile an uncertain demo order then explicitly clear kill without resetting losses',async()=>{
 const {EventEmitter}=require('node:events');const root=fs.mkdtempSync(path.join(os.tmpdir(),'quant-recovery-'));let failed=false;
 const app=createService({stateDir:root,credentials:{DERIV_PAT:'FIXTURE',DERIV_APP_ID:'123',DERIV_ACCOUNT_ID:'demo-1'},clientFactory:()=>{const c=new EventEmitter();c.authorized={loginid:'demo-1',balance:1000,currency:'USD',isVirtual:true};c.connect=async()=>c.authorized;c.close=()=>{};c.balance=async()=>({balance:1000,currency:'USD',loginid:'demo-1'});c.portfolio=async()=>[];c.marketStatus=async()=>({siteStatus:'up',available:true,checkedAt:Date.now()});c.proposal=async({amount})=>({id:'fixture-proposal',ask:amount,payout:amount*1.95});c.buyAndSettle=async()=>{failed=true;throw Error('Fixture connection lost after submission');};c.contract=async()=>({contract_id:42,underlying_symbol:'R_100',contract_type:'CALL',buy_price:.35,purchase_time:Date.now()/1000,is_sold:1,profit:-.35});return c;}});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const post=async(route,body={})=>{const r=await fetch(base+'/api/quant/'+route,{method:'POST',headers:{'X-Assimilis-Owner':'fixture-owner',Origin:'https://elevedenbot.tech','Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};};
 try{assert.equal((await post('connect-deriv')).status,200);const q=await post('order/quote',{symbol:'R_100',type:'CALL',duration:5,stake:.35});assert.equal(q.status,200);assert.equal((await post('order/buy',{quoteId:q.body.quoteId})).status,202);await new Promise(r=>setImmediate(r));assert(failed);await post('stop');const rec=await post('reconcile',{contractId:'42'});assert.equal(rec.status,200);assert.equal(rec.body.resolved,true);assert.equal((await post('kill',{on:false})).status,200);const {TradingStateStore}=require('../modules/quantgent/tradingState');const saved=new TradingStateStore(path.join(root,'accounts')).load('owner','demo-1');assert.equal(saved.risk.dayPnl,-.35);assert.equal(saved.risk.killSwitch,false);assert.equal(saved.policy.stake,1);
 }finally{await app.shutdown();await new Promise(r=>app.server.close(r));}
});
test('owner workstation restores chart assets, public candles, research and workspace without broker credentials',async()=>{
 const candles=Array.from({length:90},(_,i)=>({time:1700000000+i*60,open:100+i*.1,high:101+i*.1,low:99+i*.1,close:100.5+i*.1,volume:0}));
 const app=createService({stateDir:fs.mkdtempSync(path.join(os.tmpdir(),'quant-owner-api-')),marketClientFactory:()=>({connect:async()=>{},close(){},history:async()=>candles})});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port,headers={'X-Assimilis-Owner':'fixture-owner'};
 try{
  const home=await fetch(base+'/',{headers});const html=await home.text();assert(html.includes('id="chart"'));assert(html.includes('id="view-research"'));assert(!html.includes('src="/eden/'));
  const me=await(await fetch(base+'/api/quant/me',{headers})).json();assert.equal(me.user.email,'owner');assert.equal(me.user.deriv,null);
  const market=await(await fetch(base+'/api/quant/market?symbol=R_100',{headers})).json();assert.equal(market.candles.length,90);assert(market.analysis);
  assert.equal((await fetch(base+'/api/quant/chart-lib.js',{headers})).status,200);
  assert.equal((await fetch(base+'/assets/workstation.js',{headers})).status,200);
  const workspace=await(await fetch(base+'/api/quant/workspace',{headers})).json();assert(workspace.watchlist.includes('R_100'));
  const real=await fetch(base+'/api/quant/start',{method:'POST',headers:{...headers,Origin:'https://elevedenbot.tech','Content-Type':'application/json'},body:JSON.stringify({mode:'real'})});assert.equal(real.status,403);
  const blocked=await fetch(base+'/api/quant/connect-deriv',{method:'POST',headers:{...headers,Origin:'https://elevedenbot.tech','Content-Type':'application/json'},body:JSON.stringify({token:'NEVER_ACCEPT_IN_BROWSER'})});assert.equal(blocked.status,400);
 }finally{await app.stop();await new Promise(r=>app.server.close(r));}
});
