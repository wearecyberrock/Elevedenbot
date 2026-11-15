'use strict';
const express=require('express'),fs=require('node:fs'),path=require('node:path');
const {registerWorkstation}=require('./modules/quantgent/workstationRoutes');
const {analyzeCandles,validateCandles}=require('./modules/quantgent/chartAnalysis');
const {backtest}=require('./modules/quantgent/backtest');
const {listStrategies}=require('./modules/quantgent/strategies');
const {SYMBOLS}=require('./modules/quantgent/quantRoutes');
const {catalog}=require('./modules/quantgent/markets');
const {detectAllPatterns}=require('./modules/quantgent/patterns');
const {scoreConfluence}=require('./modules/quantgent/confluenceEngine');
const {generatePineScript}=require('./modules/quantgent/pineGenerator');
const FIXED_RISK={maxStakePctPerTrade:1,dailyLossLimitPct:2,maxDrawdownPct:5,maxTradesPerDay:50,maxConsecutiveLosses:3,coolOffMinutes:30,tradeCooldownSeconds:60};
function createOwnerWorkstation({controller,credentials,stateDir,store,marketClientFactory,brokerClientFactory,redact,plotHistory=null,patternPerformance=null}){
 const app=express(),json=express.json({limit:'256kb'}),locks=new Set();
 app.disable('x-powered-by');
 app.use((_q,r,next)=>{r.setHeader('Cache-Control','no-store');r.setHeader('X-Content-Type-Options','nosniff');next();});
 const owner={email:'owner',plan:'free',appId:'public-data',get liveApproved(){return controller.status().realEnabled;},get deriv(){return controller.account();}};
 const wrap=fn=>async(req,res,next)=>{try{await fn(req,res,next);}catch(e){res.status(e.status||400).json({error:redact(e.message)});}};
 const need=()=>owner;
 const engines={get:()=>controller.entry(),has:()=>!!controller.entry()};
 const publicUser=()=>({email:'owner',plan:'free',liveApproved:controller.status().realEnabled,appId:'public-data',deriv:controller.account(),configured:controller.configured(),publicData:true});
 async function withPublic(fn){const c=marketClientFactory();try{await c.connect();return await fn(c);}finally{c.close();}}
 app.get('/api/quant/demo-allocation',(_q,r)=>r.json({allocation:controller.demoAllocation()}));
 app.post('/api/quant/demo-allocation',json,wrap((q,r)=>{if(locks.size)throw Error('Reconciliation is in progress');r.json(controller.setDemoAllocation(q.body));}));
 app.get('/api/quant/account',(_q,r,next)=>{const send=r.json.bind(r);r.json=value=>send({...value,allocation:controller.demoAllocation()});next();});
 app.get('/api/quant/credentials',(_q,r)=>r.json(controller.settings()));
 app.post('/api/quant/credentials',express.json({limit:'8kb'}),wrap(async(q,r)=>{if(locks.size)throw Error('Account reconciliation is in progress');r.json(await controller.saveCredentials(q.body));}));
 app.get('/api/quant/live-permission',(_q,r)=>r.json(controller.livePermission()));
 app.post('/api/quant/live-permission',json,wrap(async(q,r)=>{if(locks.size&&q.body?.action!=='disable')throw Object.assign(Error('Reconciliation is in progress'),{status:409});r.json(await controller.setLivePermission(q.body));}));
 app.post('/api/quant/readiness-review',json,wrap(async(q,r)=>{if(locks.size)throw Error('Reconciliation is in progress');r.json(await controller.reviewReadiness(q.body));}));
 app.get('/api/quant/me',(_q,r)=>r.json({user:publicUser()}));
 app.get('/api/quant/strategies',(_q,r)=>r.json({strategies:listStrategies(),symbols:catalog.list(),primary:catalog.primary()}));
 app.get('/api/quant/review',(_q,r)=>r.json(require('./modules/quantgent/review').build(controller.status(),{trades:controller.entry()?.engine?.trades})));
 app.get('/api/quant/research-gates',(_q,r)=>r.json(require('./modules/quantgent/researchGates').gates()));
 let catalogRefresh=null;
 app.get('/api/quant/markets',wrap(async(_q,r)=>{if(!catalog.refreshedAt||Date.now()-catalog.refreshedAt>600000){catalogRefresh??=withPublic(c=>catalog.refresh(c)).finally(()=>{catalogRefresh=null;});try{await catalogRefresh;}catch{}}r.json({primary:catalog.primary(),markets:catalog.list(),refreshedAt:catalog.refreshedAt});}));
 app.get('/api/quant/status',(_q,r)=>{const s=controller.status();r.json({running:!!s.trading?.running,starting:s.busy,status:s.trading,configured:s.configured,limits:s.limits});});
 app.get('/api/quant/events',(_q,r)=>r.json({events:controller.events()}));
 app.post('/api/quant/start',json,wrap(async(q,r)=>{if(locks.size)throw Error('Reconciliation is in progress');await controller.start({...q.body,mode:q.body.mode||controller.status().mode,executionMode:'auto',stake:q.body.stakeCap});r.json({status:controller.status().trading});}));
 app.post('/api/quant/order/sell',json,wrap(async(_q,r)=>{const e=controller.entry()?.engine;if(!e)throw Error('No session is running.');r.json({ok:true,sell:await e.sellOpen(),status:controller.status().trading});}));
 app.post('/api/quant/stop',wrap(async(_q,r)=>{await controller.cancel();r.json({ok:true});}));
 app.post('/api/quant/kill',json,wrap(async(q,r)=>{if(q.body.on===false)await controller.clearKill();else await controller.kill();r.json({ok:true});}));
 app.post('/api/quant/connect-deriv',json,wrap(async(q,r)=>{if(Object.keys(q.body||{}).length)throw Error('Use the Deriv credential settings form to save a token. This endpoint only verifies saved credentials');await controller.verify();r.json({user:publicUser()});}));
 app.post('/api/quant/disconnect-deriv',wrap(async(_q,r)=>{await controller.cancel();r.json({ok:true});}));
 app.post('/api/quant/settings',(_q,r)=>r.status(400).json({error:'Use Settings → Deriv connection settings. Public charts need no credentials'}));
 app.get('/api/quant/market',wrap(async(q,r,next)=>{
  const symbol=String(q.query.symbol||catalog.primary());
  if(/^(JSE|US):/.test(symbol))return next();
  if(!catalog.isValid(symbol))throw Error('Unsupported market');
  const granularity=Number(q.query.granularity||60);if(![60,300,900,1800,3600,14400,86400].includes(granularity))throw Error('Unsupported timeframe');
  const key=symbol+':'+granularity,previous=cache.get(key);let pending;
  if(previous&&Date.now()-previous.at<10000)pending=previous.promise;else{pending=withPublic(c=>c.history(symbol,{count:300,style:'candles',granularity}));cache.set(key,{at:Date.now(),promise:pending});}
  let rows;try{rows=await pending;}catch(e){cache.delete(key);throw e;}
  const candles=validateCandles(rows).filter(c=>c.time+granularity<=Date.now()/1000);if(candles.length<30)throw Error('Insufficient closed broker candles');
  let bot=null;try{bot=require('./modules/quantgent/structure').overlay(candles);}catch{}
  let patterns=null,confluence=null,pineScript='';
  try{
   patterns=detectAllPatterns(candles,{symbol});
   confluence=scoreConfluence(candles,{symbol,detection:patterns,patternPerformance});
   pineScript=generatePineScript({symbol,timeframe:String(granularity)+'s',candles,detection:patterns,confluence});
   snapshotCache.set(symbol+':'+granularity,{candles,detection:patterns,confluence,pineScript,at:Date.now()});
  }catch{}
  r.json({symbol,source:'Deriv public market data',execution:true,granularity,candles,analysis:analyzeCandles(candles),bot,patterns,confluence,pineScript,asOf:candles.at(-1).time,observedAt:Date.now()});
 }));
 const cache=new Map(),snapshotCache=new Map();
 app.get('/api/quant/history',wrap(async(q,r)=>{const symbol=String(q.query.symbol||catalog.primary()),end=q.query.end?Number(q.query.end):'latest';if(!catalog.isValid(symbol)||end!=='latest'&&(!Number.isInteger(end)||end<1||end>Date.now()/1000+60))throw Error('Invalid history request');const data=await withPublic(c=>c.history(symbol,{count:5000,end}));r.json({...data,symbol,source:'Deriv public historical ticks',downloadedAt:Date.now()});}));
 app.post('/api/quant/backtest',json,wrap((q,r)=>r.json(backtest({...q.body,risk:FIXED_RISK}))));
 let streams=0;const closers=new Set();
 app.get('/api/quant/stream',async(q,r)=>{
  const symbol=String(q.query.symbol||catalog.primary());if(!catalog.isValid(symbol)||streams>=4)return r.status(429).json({error:'Invalid market or too many streams'});
  streams++;const c=marketClientFactory();let closed=false,stop=null;
  const end=()=>{if(closed)return;closed=true;streams--;closers.delete(end);clearInterval(heartbeat);stop?.().catch(()=>{});c.close();r.end();};
  const emit=(event,data)=>{if(!closed)r.write('event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n');};
  r.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'});r.flushHeaders();
  const heartbeat=setInterval(()=>{if(!closed)r.write(': heartbeat\n\n');},10000);heartbeat.unref?.();r.on('close',end);closers.add(end);
  c.on?.('close',()=>{emit('feed-error',{message:'Broker feed disconnected; reconnecting'});end();});
  c.on?.('error',()=>{emit('feed-error',{message:'Broker feed unavailable'});end();});
  try{await c.connect();if(closed){c.close();return;}stop=await c.subscribeTicks(symbol,t=>emit('tick',{...t,symbol}));if(closed){stop?.().catch(()=>{});c.close();}}
  catch{emit('feed-error',{message:'Live feed unavailable; no replacement data generated'});end();}
 });
 const stateStore={load:(email,id)=>store.load(email,id),save:(email,id,value)=>{const old=store.load(email,id);store.save(email,id,{...value,...(value.policy?{}:old?.policy?{policy:old.policy}:{})});if(old?.pendingTrade&&!value.pendingTrade)controller.acceptReconciledState();}};
 registerWorkstation(app,{accounts:{dir:stateDir,derivToken:()=>credentials.DERIV_PAT,_save(){}},engines,stateStore,clientFactory:brokerClientFactory,need,wrap,sanitizeRisk:()=>controller.fixedRisk(),operationLocks:locks,options:{plotHistory,patternPerformance,snapshotCache},
  startSession:async(_u,config)=>{if(locks.size)throw Error('Reconciliation is in progress');await controller.start({...config,mode:controller.status().mode,executionMode:config.mode||'manual'});return controller.entry();},stopEngine:()=>controller.cancel()});
 app.use('/assets',express.static(path.join(__dirname,'owner-assets'),{fallthrough:false}));
 app.use((err,q,r,_next)=>r.status(err.status||400).json({error:q.path==='/api/quant/credentials'?'Unable to save credentials. Check the fields and connection status.':redact(err.message)}));
 return {app,close:()=>{for(const end of [...closers])end();}};
}
module.exports={createOwnerWorkstation,FIXED_RISK};
