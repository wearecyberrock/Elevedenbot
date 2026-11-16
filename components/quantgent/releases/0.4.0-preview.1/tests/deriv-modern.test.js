'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DerivClient,DEFAULT_URL}=require('../modules/quantgent/derivClient');
test('verified real socket remains read-only until purchase permission is present and revocation is checked at send time',async()=>{
 let permitted=false;const f=fixture({real:true,otpReal:true}),c=new DerivClient({...f,token:'FIXTURE_PAT',appId:'123',accountId:'demo-1',accountType:'real',realPermission:()=>permitted});
 try{assert.equal((await c.connect()).isVirtual,false);await assert.rejects(()=>c.send({buy:'fixture-proposal',price:1}),/permission/i);assert.equal(f.messages.filter(m=>m.buy).length,0);permitted=true;await c.send({buy:'fixture-proposal',price:1});assert.equal(f.messages.filter(m=>m.buy).length,1);permitted=false;await assert.rejects(()=>c.send({buy:'fixture-proposal',price:1}),/permission/i);assert.equal(f.messages.filter(m=>m.buy).length,1);}finally{c.close();}
});

function fixture({real=false,otpReal=false,invalidProfit=false}={}) {
 const calls=[],messages=[],urls=[];
 const fetch=async(url,options={})=>{
  calls.push({url,options});
  return {ok:true,status:200,json:async()=>url.endsWith('/otp')?{data:{url:`wss://api.derivws.com/trading/v1/options/ws/${otpReal?'real':'demo'}?otp=SECRET_OTP`}}:{data:[{account_id:'demo-1',account_type:real?'real':'demo',status:'active',balance:1000,currency:'USD'}]}};
 };
 const wsFactory=url=>{
  urls.push(url);
  const ws={readyState:1,close(){this.readyState=3;this.onclose?.();},send(raw){const m=JSON.parse(raw);messages.push(m);let out={};
   if(m.buy)out={buy:{contract_id:42,buy_price:1,payout:1.95}};
   if(m.proposal_open_contract)out={proposal_open_contract:{contract_id:42,is_sold:1,status:'sold',profit:invalidProfit?null:.95,payout:1.95}};
   if(m.balance)out={balance:{balance:1000,currency:'USD',loginid:'VRTC1'}};
   if(m.proposal)out={proposal:{id:'p1',ask_price:m.amount,payout:m.amount*1.9,spot:100}};
   if(m.ping)out={ping:'pong'};
   queueMicrotask(()=>ws.onmessage({data:JSON.stringify({...out,req_id:m.req_id})}));
  }};
  queueMicrotask(()=>ws.onopen());return ws;
 };
 return {fetch,wsFactory,calls,messages,urls};
}
test('null settlement profit is not converted into a fabricated refund or retried',async()=>{const f=fixture({invalidProfit:true}),c=new DerivClient({...f,token:'FIXTURE_PAT',appId:'123',accountId:'demo-1'});try{await c.connect();await assert.rejects(()=>c.buyAndSettle({proposalId:'fixture-proposal',maxPrice:1}),/Invalid settlement/i);assert.equal(f.messages.filter(m=>m.buy).length,1);}finally{c.close();}});
test('public connection requires no auth and proposal uses underlying_symbol',async()=>{
 const f=fixture(),c=new DerivClient(f);try{await c.connect();assert.equal(f.urls[0],'wss://api.derivws.com/trading/v1/options/ws/public');await c.proposal({type:'CALL',amount:1,symbol:'R_100'});const m=f.messages.find(m=>m.proposal);assert.equal(m.underlying_symbol,'R_100');assert.equal(m.symbol,undefined);assert(!f.messages.some(m=>m.authorize));}finally{c.close();}
});
test('PAT verifies demo account then obtains fresh OTP on every connect',async()=>{
 const f=fixture(),c=new DerivClient({...f,token:'TEST_PAT',appId:'123',accountId:'demo-1'});
 try{const a=await c.connect();assert.equal(a.isVirtual,true);assert.equal(a.balance,1000);assert(!f.messages.some(m=>m.authorize));assert.equal(f.calls[0].options.headers['Deriv-App-ID'],'123');assert.equal(f.calls[0].options.headers.Authorization,'Bearer TEST_PAT');c.close();await c.connect();assert.equal(f.calls.filter(c=>c.url.endsWith('/otp')).length,2);}finally{c.close();}
});
test('real account rejected before OTP in demo mode',async()=>{
 const f=fixture({real:true}),c=new DerivClient({...f,token:'TEST_PAT',appId:'123',accountId:'demo-1'});await assert.rejects(()=>c.connect(),/demo/i);assert.equal(f.urls.length,0);assert(!f.calls.some(c=>c.url.endsWith('/otp')));
});
test('real OTP endpoint rejected even when account metadata says demo',async()=>{
 const f=fixture({otpReal:true}),c=new DerivClient({...f,token:'TEST_PAT',appId:'123',accountId:'demo-1'});await assert.rejects(()=>c.connect(),/demo|OTP/i);assert.equal(f.urls.length,0);
});
test('PAT requires account and app identifiers, never falls back to legacy authorize',async()=>{
 const f=fixture(),c=new DerivClient({...f,token:'TEST_PAT',appId:'123'});await assert.rejects(()=>c.connect(),/account/i);assert.equal(f.urls.length,0);
});
test('market availability uses current active_symbols shape, not removed website_status',async()=>{
 const c=new DerivClient(),sent=[];
 c.send=async m=>{sent.push(m);assert.equal(m.website_status,undefined);assert.equal(m.product_type,undefined);return {active_symbols:[{underlying_symbol:'R_100',exchange_is_open:1,is_trading_suspended:0}]};};
 const s=await c.marketStatus('R_100');assert.equal(s.available,true);assert.equal(s.siteStatus,'up');assert.equal(sent.length,1);
});
test('client maintains keepalive ping and handles pong',async()=>{
 const f=fixture(),c=new DerivClient({...f,pingIntervalMs:50});
 try{
  await c.connect();
  const pong=await c.ping();
  assert.equal(pong.ping,'pong');
  assert(f.messages.some(m=>m.ping===1));
 }finally{c.close();}
});
