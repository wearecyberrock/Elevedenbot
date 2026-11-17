'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {DerivClient}=require('./modules/quantgent/derivClient');
const {TraderEngine}=require('./modules/quantgent/traderEngine');
const {TradingStateStore}=require('./modules/quantgent/tradingState');
const {persistCredentials,validateCredentials}=require("./credentials");
const {listStrategies,STRATEGIES}=require('./modules/quantgent/strategies');
const {catalog}=require('./modules/quantgent/markets');
function loadCredentials(file){
 if(!file)return {};
 const text=fs.readFileSync(file,'utf8'),out={};
 for(const line of text.split(/\r?\n/)){const m=line.match(/^(DERIV_PAT|DERIV_APP_ID|DERIV_ACCOUNT_ID|DERIV_ACCOUNT_TYPE|DERIV_REVISION)=([^\r\n]*)$/);if(m)out[m[1]]=m[2].trim();}
 return out;
}
function createService({stateDir,credentials={},clientFactory=o=>new DerivClient(o),marketClientFactory=()=>new DerivClient(),credentialWriter=persistCredentials,independentReview=()=>require('./liveReadiness').reviewApproved(),origin='https://elevedenbot.tech'}={}){
 fs.mkdirSync(stateDir,{recursive:true,mode:0o700});
 const accountType=credentials.DERIV_ACCOUNT_TYPE||'demo';
 const allocation=new (require('./demoAllocation').DemoAllocation)({dir:stateDir,accountId:credentials.DERIV_ACCOUNT_ID||'',accountType});
 const originalStore=new TradingStateStore(path.join(stateDir,'accounts'));
 const plotHistory=new (require('./modules/quantgent/plotHistoryStore').PlotHistoryStore)({stateDir});
 const patternPerformance=new (require('./modules/quantgent/patternPerformance').PatternPerformance)({stateDir});
 const store={load:(u,id)=>originalStore.load(u,allocation.key(id)),save:(u,id,value)=>originalStore.save(u,allocation.key(id),value)};
 const fixedRisk=()=>({maxStakePctPerTrade:allocation.active()?2:1,dailyLossLimitPct:2,maxDrawdownPct:5,maxTradesPerDay:50,maxConsecutiveLosses:3,coolOffMinutes:30,tradeCooldownSeconds:60});
 const demoAllocation=()=>allocation.info(store.load('owner',credentials.DERIV_ACCOUNT_ID));
 let engine=null,client=null,busy=false,lastError=null,activePolicy=null,cancelRequested=false,entry=null,verifiedAccount=null,eventId=0;
 const events=[];let reloadPending=false,liveGrant=null,shuttingDown=false;if(!['demo','real'].includes(accountType))throw Error('Invalid credential environment');
 const {LiveReadiness,verifyDemoSettlement,evidenceSignature}=require('./liveReadiness');
 const readiness=new LiveReadiness({dir:stateDir,signature:evidenceSignature()}),proofTasks=new Set(),reviewPassed=independentReview()===true;
 const readinessStatus=()=>{const s=readiness.status();s.reviewApproved=reviewPassed;if(!reviewPassed){s.ready=false;s.reasons.push('Independent code review approval is pending for this release');}return s;};
 const readinessTimer=setInterval(()=>readiness.checkpoint(),60000);readinessTimer.unref();
 const realEnabled=()=>!!liveGrant&&liveGrant.accountId===credentials.DERIV_ACCOUNT_ID&&liveGrant.revision===(credentials.DERIV_REVISION||'')&&!reloadPending;
 const canSpend=payload=>{if(!realEnabled()||!engine?.running||engine.account?.isVirtual!==false||engine.account.loginid!==liveGrant.accountId||engine.account.currency!==liveGrant.currency)return false;const gate=engine.risk.allows(engine.stats.balance);const cap=engine.contract==='multiplier'?liveGrant.exposure:Math.min(gate.stake,liveGrant.stake);return gate.allowed&&Number.isFinite(cap)&&Number.isFinite(payload.price)&&payload.price>0&&payload.price<=cap+1e-9;};
 const redact=value=>{let text=String(value).replace(/wss?:\/\/[^\s"'<>]+/gi,'[redacted WebSocket URL]');if(credentials.DERIV_PAT)text=text.split(credentials.DERIV_PAT).join('[redacted]');return text;};
 const configured=()=>['DERIV_PAT','DERIV_APP_ID','DERIV_ACCOUNT_ID'].every(k=>typeof credentials[k]==='string'&&credentials[k].length>0);
 const status=()=>({mode:accountType,realEnabled:realEnabled(),configured:configured(),busy,lastError,limits:activePolicy,strategies:listStrategies(),trading:engine?.status()||null,markets:catalog.list(),defaults:{strategyId:'london_breakout',symbol:catalog.primary(),granularity:3600,maxHoldBars:24,stake:allocation.active()?allocation.config.stake:1,dailyLoss:allocation.active()?allocation.config.dailyLoss:10},allocation:demoAllocation(),warning:'Experimental strategies. Demo results do not prove a profitable edge. Real losses are possible. Enabling permission is not a profit guarantee.'});
 const audit=(event,data={})=>{const record=JSON.parse(JSON.stringify({at:Date.now(),event,...data},(k,v)=>typeof v==='string'?redact(v):v));events.push({...record,id:++eventId});if(events.length>100)events.shift();fs.appendFileSync(path.join(stateDir,'audit.jsonl'),JSON.stringify(record)+'\n',{mode:0o600});};
 async function stop(preserveGrant=false){
  if(!preserveGrant)liveGrant=null;
  if(engine&&(engine.running||engine.inTrade)){await engine.stop();if(engine.currentTrade)await engine.currentTrade;}
  readiness.running(false);await Promise.allSettled([...proofTasks]);client?.close();client=null;entry=null;
 }
 async function start(body){
  if(allocation.writeUncertain)throw Object.assign(Error('Demo allocation save is uncertain; reload the service before trading'),{status:503});
  if(shuttingDown)throw Object.assign(Error('Service is stopping; new entries are blocked'),{status:503});
  if(reloadPending)throw Object.assign(Error('Credentials are reloading; wait before starting'),{status:409});
  if(body.mode&&body.mode!==accountType)throw Object.assign(Error('Requested mode does not match the saved '+accountType+' account environment'),{status:403});
  if(accountType==='real'&&!realEnabled())throw Object.assign(Error('Real trading requires verified account, demo evidence and explicit owner permission'),{status:403});
  if(!configured())throw Object.assign(Error('Add demo credentials to /etc/assimilis/quantgent.env'),{status:409});
  if(busy||engine?.running||engine?.inTrade||engine?.pendingTrade)throw Object.assign(Error('An active or unreconciled session already exists'),{status:409});
  const symbol=body.symbol||'R_100',strategyId=body.strategyId||(catalog.isSynthetic(symbol)?'trend_follow':'london_breakout');
  if(!Object.hasOwn(STRATEGIES,strategyId)||!catalog.isValid(symbol))throw Error('Unsupported strategy or symbol');
  if(STRATEGIES[strategyId].retired)throw Error('This bot was retired: in the replay it lost clearly more than the house edge');
  const contract=body.contract==='multiplier'||STRATEGIES[strategyId].candleOnly||!catalog.isSynthetic(symbol)?'multiplier':'risefall';
  const granularity=body.granularity===undefined?3600:Number(body.granularity),maxHoldBars=body.maxHoldBars===undefined?24:Number(body.maxHoldBars);
  if(contract==='multiplier'&&(![60,300,900,1800,3600,14400,86400].includes(granularity)||!Number.isInteger(maxHoldBars)||maxHoldBars<1||maxHoldBars>200))throw Error('Choose a candle timeframe and a maximum hold of 1-200 candles');
  // Real money stays on the reviewed Rise/Fall path. Multipliers (gold and other candle markets) are demo-only
  // until a setup passes the research gates (research/reports/GOLD_REPORT.md) and the owner approves it.
  if(accountType==='real'&&realEnabled()&&(liveGrant.contract||'risefall')!==contract)throw Object.assign(Error('Enable fresh real permission for this contract type'),{status:403});
  if(accountType==='real'&&(liveGrant.strategyId!==strategyId||liveGrant.symbol!==symbol))throw Error('Enable fresh real permission for this strategy and market');
  const stake=body.stake??(accountType==='real'?liveGrant.stake:allocation.active()?allocation.config.stake:1),dailyLoss=body.dailyLoss??(accountType==='real'?liveGrant.dailyLoss:allocation.active()?allocation.config.dailyLoss:10);
  if(allocation.active()&&(stake>allocation.config.stake||dailyLoss>allocation.config.dailyLoss))throw Error('Requested risk exceeds the configured demo allocation limits');
  if(allocation.active()&&originalStore.load('owner',credentials.DERIV_ACCOUNT_ID)?.pendingTrade)throw Error('Reconcile the original broker-account ledger before using an allocation');
  if(accountType==='real'&&(stake>liveGrant.stake||dailyLoss>liveGrant.dailyLoss))throw Error('Requested risk exceeds the explicitly authorized real limits');
  if(!Number.isFinite(stake)||stake<0.35||stake>10||!Number.isFinite(dailyLoss)||dailyLoss<stake||dailyLoss>100)throw Error('Demo stake must be 0.35–10 and daily loss cap between stake and 100 account-currency units');
  busy=true;lastError=null;cancelRequested=false;
  try{
   await stop(true);
   client=clientFactory({token:credentials.DERIV_PAT,appId:credentials.DERIV_APP_ID,accountId:credentials.DERIV_ACCOUNT_ID,accountType,realPermission:canSpend,autoReconnect:false});
   const account=await client.connect();
   if(cancelRequested)throw Error('Demo start cancelled by owner');
   if(account?.isVirtual!==(accountType==='demo')||account.loginid!==credentials.DERIV_ACCOUNT_ID)throw Error('Broker did not verify the selected '+accountType+' account');
   if(accountType==='real'&&(!realEnabled()||account.currency!==liveGrant.currency))throw Error('Real permission or account currency changed');
   verifiedAccount={...account,appId:credentials.DERIV_APP_ID};
   const saved=store.load('owner',credentials.DERIV_ACCOUNT_ID);
   // Policy persists with risk state; restarting/switching cannot loosen same-day limits.
   const today=new Date().toISOString().slice(0,10);
   const policy=saved?.risk?.day===today&&saved.policy?{stake:Math.min(stake,saved.policy.stake),dailyLoss:Math.min(dailyLoss,saved.policy.dailyLoss)}:{stake,dailyLoss};
   activePolicy=policy;
   const budget=allocation.wrap(client,saved);
   engine=new TraderEngine({client:budget.client,strategyId,symbol,contract,granularity,maxHoldBars,mode:body.executionMode==='manual'?'manual':'auto',adaptiveRisk:true,state:saved,risk:fixedRisk(),plotHistory,patternPerformance,persist:s=>store.save('owner',credentials.DERIV_ACCOUNT_ID,{...s,policy})});
   if(allocation.active())engine.minimumStake=allocation.config.minimumStake;
   budget.bind(engine);entry={client:budget.client,engine};
   const baseStake=engine.risk.stakeFor.bind(engine.risk);
   engine.risk.stakeFor=balance=>{const amount=Math.max(0,Math.floor(Math.min(baseStake(balance),policy.stake,Math.max(0,policy.dailyLoss+engine.risk.dayPnl))*100)/100);return allocation.active()&&amount<allocation.config.minimumStake?0:amount;};
   engine.on('log',entry=>audit('engine',entry));
   engine.on('state',s=>{if(account.isVirtual)readiness.running(!!s.running);else if(!s.running)liveGrant=null;});
   engine.on('trade',trade=>{audit('settled',{...trade,accountType,accountId:account.loginid});if(account.isVirtual){const meta={accountId:account.loginid,symbol,strategyId,type:trade.type};readiness.recordTrade(trade,meta);const task=verifyDemoSettlement(client,trade,meta).then(()=>readiness.reconciled(trade.contractId,account.loginid)).catch(()=>audit('demo-proof-pending',{contractId:trade.contractId}));if(allocation.active()&&engine.risk.stakeFor(engine.stats.balance)<allocation.config.minimumStake)void engine.stop();proofTasks.add(task);task.finally(()=>proofTasks.delete(task)).catch(()=>{liveGrant=null;void engine?.stop().catch(()=>{});});}});
   await engine.start();if(cancelRequested||!engine.running)throw Error('Trading start cancelled or halted');audit('started',{strategyId,symbol,contract,granularity:contract==='multiplier'?granularity:null,mode:accountType,policy});
  }catch(e){if(accountType==='real')liveGrant=null;readiness.running(false);lastError=accountType+' start failed: '+redact(e.message);if(engine?.running)await engine.stop().catch(()=>{});client?.close();throw Object.assign(Error(redact(e.message)),{status:e.status});}finally{busy=false;}
 }
 const brokerClientFactory=()=>clientFactory({token:credentials.DERIV_PAT,appId:credentials.DERIV_APP_ID,accountId:credentials.DERIV_ACCOUNT_ID,accountType,autoReconnect:false});
 const livePermission=()=>({enabled:realEnabled(),accountType,accountId:verifiedAccount?.loginid||null,currency:verifiedAccount?.currency||null,limits:liveGrant?{stake:liveGrant.stake,dailyLoss:liveGrant.dailyLoss}:null,scope:liveGrant?{strategyId:liveGrant.strategyId,symbol:liveGrant.symbol,contract:liveGrant.contract,exposure:liveGrant.exposure,validated:liveGrant.validated}:null,readiness:readinessStatus()});
 const controller={start,status,configured,livePermission,demoAllocation,fixedRisk,
  setDemoAllocation:body=>{
   if(allocation.writeUncertain||busy||reloadPending||engine?.running||engine?.inTrade||engine?.pendingTrade)throw Object.assign(Error('Stop, reconcile and confirm allocation persistence before changing demo allocation'),{status:409});
   const original=originalStore.load('owner',credentials.DERIV_ACCOUNT_ID),saved=store.load('owner',credentials.DERIV_ACCOUNT_ID);
   if(original?.pendingTrade||saved?.pendingTrade)throw Object.assign(Error('Reconcile outstanding orders first'),{status:409});
   if(!allocation.active()&&(original?.stats?.trades||0)>0)throw Error('Existing broker-account trade history needs a separate allocation migration; nothing was reset');
   allocation.configure(body,verifiedAccount);liveGrant=null;audit('demo-allocation-saved',{capital:body.capital,stake:body.stake,dailyLoss:body.dailyLoss});return{allocation:demoAllocation(),started:false};
  },
  setLivePermission:async body=>{
   if(body?.action==='disable'){liveGrant=null;cancelRequested=true;if(!busy)await stop();audit('real-permission-revoked');return livePermission();}
   if(body?.action!=='enable')throw Error('Choose enable or disable');
   if(reloadPending||busy||engine?.running||engine?.inTrade||engine?.pendingTrade||store.load('owner',credentials.DERIV_ACCOUNT_ID)?.pendingTrade)throw Object.assign(Error('Stop and reconcile before changing real permission'),{status:409});
   if(accountType!=='real'||verifiedAccount?.isVirtual!==false)throw Object.assign(Error('Save and verify a real account before enabling its permission'),{status:409});
   const evidence=readinessStatus();if(!evidence.ready)throw Object.assign(Error('Demo readiness checks are incomplete: '+evidence.reasons.join('; ')),{status:409});
   if(body.accountId!==credentials.DERIV_ACCOUNT_ID||body.accountId!==verifiedAccount.loginid||body.currency!==verifiedAccount.currency||body.acknowledgeLoss!==true)throw Error('Confirm the exact real account, currency and risk of losing money');
   if(!Number.isFinite(body.stake)||body.stake<0.35||body.stake>10||!Number.isFinite(body.dailyLoss)||body.dailyLoss<body.stake||body.dailyLoss>100)throw Error('Set stake 0.35–10 and daily loss between stake and 100 account-currency units');
   if(STRATEGIES[body.strategyId]?.demoOnly)throw Object.assign(Error('The selected baseline strategy is demo-only'),{status:409});
   // Real money is an option for every market and strategy (gold and Multipliers included). Each scope still needs
   // its own reconciled demo trade, and anything without validated research needs an explicit extra acknowledgement.
   if(!Object.hasOwn(STRATEGIES,body.strategyId)||!catalog.isValid(body.symbol))throw Error('Unsupported strategy or market');
   if(!readiness.data.trades.some(t=>t.reconciled&&t.strategyId===body.strategyId&&t.symbol===body.symbol))throw Object.assign(Error('Run and reconcile at least one demo trade with this strategy on this market first'),{status:409});
   const contract=STRATEGIES[body.strategyId].candleOnly||!catalog.isSynthetic(body.symbol)?'multiplier':'risefall';
   const validated=contract==='multiplier'?require('./modules/quantgent/researchGates').gates().gold.passed===true:evidence.report?.symbol===body.symbol&&evidence.report.results.some(r=>r.id===body.strategyId&&r.holdout?.trades>0&&r.holdout?.netProfit>0);
   if(!validated&&body.acknowledgeUnvalidated!==true)throw Object.assign(Error('This strategy has no validated edge on this market. Confirm that you accept trading it with real money anyway'),{status:409});
   const exposure=contract==='multiplier'?Number(body.exposure):null;
   if(contract==='multiplier'&&(!Number.isFinite(exposure)||exposure<1||exposure>10))throw Error('Set the maximum Multiplier stake (what a gap through the stop could lose) between 1 and 10');
   const grant={accountId:body.accountId,currency:body.currency,stake:body.stake,dailyLoss:body.dailyLoss,strategyId:body.strategyId,symbol:body.symbol,contract,exposure,validated,revision:credentials.DERIV_REVISION||''};audit('real-permission-enabled',{accountId:body.accountId,currency:body.currency,stake:body.stake,dailyLoss:body.dailyLoss,strategyId:body.strategyId,symbol:body.symbol,contract,exposure,validated});liveGrant=grant;return livePermission();
  },
  reviewReadiness:async body=>{
   if(busy||reloadPending||engine?.running||engine?.inTrade)throw Object.assign(Error('Stop the session before generating its readiness review'),{status:409});
   const symbol=body?.symbol||'R_100',netPayout=body?.netPayout;if(!catalog.isValid(symbol)||!catalog.isSynthetic(symbol)||!Number.isFinite(netPayout)||netPayout<=0||netPayout>5)throw Error('Select a supported market and explicit assumed net payout');
   busy=true;liveGrant=null;let c;try{
    if(accountType==='demo'&&configured()){c=brokerClientFactory();await c.connect();for(const t of readiness.data.trades.filter(t=>!t.reconciled&&t.accountId===credentials.DERIV_ACCOUNT_ID)){await verifyDemoSettlement(c,t,t);readiness.reconciled(t.contractId,t.accountId);}c.close();}
    c=marketClientFactory();await c.connect();const h=await c.history(symbol,{count:5000});const report=require('./modules/quantgent/strategyComparison').compareStrategies({...h,netPayout,startingBalance:1000,pipSize:h.pipSize??2,risk:{maxStakePctPerTrade:1,dailyLossLimitPct:2,maxDrawdownPct:5,maxTradesPerDay:50,maxConsecutiveLosses:3,coolOffMinutes:30,tradeCooldownSeconds:60}});
    readiness.research({...report,symbol,source:'Deriv public historical ticks; simulated fills and assumed payout'});audit('readiness-report-generated',{symbol});return livePermission();
   }finally{c?.close();busy=false;}
  },
  entry:()=>entry,events:()=>events,account:()=>verifiedAccount,
  settings:()=>({accountType,patSet:!!credentials.DERIV_PAT,appId:credentials.DERIV_APP_ID||'',accountId:credentials.DERIV_ACCOUNT_ID||'',revision:credentials.DERIV_REVISION||'',reloadPending}),
  saveCredentials:async(body)=>{
   if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['pat','appId','accountId','accountType'].includes(k)))throw Error('Provide only PAT, App ID and demo account ID');
   if(busy||reloadPending||engine?.running||engine?.inTrade||engine?.pendingTrade)throw Object.assign(Error('Stop the session and reconcile outstanding orders before changing credentials'),{status:409});
   if(credentials.DERIV_ACCOUNT_ID&&store.load('owner',credentials.DERIV_ACCOUNT_ID)?.pendingTrade)throw Object.assign(Error('Reconcile the saved order before changing credentials'),{status:409});
   const values=validateCredentials({DERIV_PAT:body.pat||credentials.DERIV_PAT||'',DERIV_APP_ID:body.appId,DERIV_ACCOUNT_ID:body.accountId,...(body.accountType!==undefined?{DERIV_ACCOUNT_TYPE:body.accountType}:credentials.DERIV_ACCOUNT_TYPE?{DERIV_ACCOUNT_TYPE:credentials.DERIV_ACCOUNT_TYPE}:{})});
   busy=true;reloadPending=true;liveGrant=null;
   try{const saved=await credentialWriter(values);if(saved?.saved!==true||! /^[a-f0-9-]{36}$/.test(saved.revision))throw Error('Credential persistence was not confirmed');reloadPending=true;verifiedAccount=null;audit('credential-settings-saved');return {saved:true,revision:saved.revision,restarting:true};}catch{throw Error('Credential save could not be confirmed. Check settings before retrying.');}finally{busy=false;}
  },
  acceptReconciledState:()=>{if(!engine?.running&&!engine?.inTrade){engine=null;entry=null;}},
  cancel:async()=>{cancelRequested=true;liveGrant=null;if(!busy)await stop();},
  kill:async()=>{cancelRequested=true;liveGrant=null;engine?.setKillSwitch(true);audit('kill');},
  clearKill:async()=>{if(busy||engine?.inTrade||engine?.pendingTrade)throw Error('Stop and reconcile before clearing the kill switch');const saved=store.load('owner',credentials.DERIV_ACCOUNT_ID);if(saved?.pendingTrade)throw Error('Reconcile the saved contract before clearing the kill switch');if(engine)engine.setKillSwitch(false);else if(saved){saved.risk.killSwitch=false;store.save('owner',credentials.DERIV_ACCOUNT_ID,saved);}audit('kill-cleared');},
  verify:async()=>{if(reloadPending)throw Object.assign(Error('Credentials are reloading; wait before verification'),{status:409});if(!configured())throw Error('Add demo credentials in /etc/assimilis/quantgent.env');if(busy)throw Error('A connection is already in progress');if(entry)return;busy=true;let c;try{c=brokerClientFactory();const a=await c.connect();if(a?.isVirtual!==(accountType==='demo')||a.loginid!==credentials.DERIV_ACCOUNT_ID)throw Error('An active '+accountType+' account is required');verifiedAccount={...a,appId:credentials.DERIV_APP_ID};}finally{c?.close();busy=false;}}
 };
 const workstation=require('./workstationAdapter').createOwnerWorkstation({controller,credentials,stateDir,store,marketClientFactory,brokerClientFactory,redact,plotHistory,patternPerformance});
 function reply(res,code,value){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));}
 const server=http.createServer(async(req,res)=>{
  if(!req.headers['x-assimilis-owner'])return reply(res,401,{error:'Owner authentication required'});
  if(shuttingDown&&!['GET','HEAD'].includes(req.method))return reply(res,503,{error:'Service is stopping; new entries are blocked'});
  if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin)return reply(res,403,{error:'Same-origin owner action required'});
  const pathname=new URL(req.url,'http://localhost').pathname;
  try{
   if(pathname.startsWith('/api/quant/')||pathname.startsWith('/assets/'))return workstation.app(req,res);
   if(req.method==='GET'&&pathname==='/api/status')return reply(res,200,status());
   if(req.method==='GET'&&(pathname==='/'||pathname==='/index.html')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'",'X-Content-Type-Options':'nosniff'});return res.end(fs.readFileSync(path.join(__dirname,'workstation.html')));}
   if(req.method!=='POST'||!['/api/start','/api/stop','/api/kill'].includes(pathname))return reply(res,404,{error:'Not found'});
   let text='';for await(const chunk of req){text+=chunk;if(text.length>4096)return reply(res,413,{error:'Request too large'});}
   const body=text?JSON.parse(text):{};
   if(pathname==='/api/start')await start(body);
   else if(pathname==='/api/kill'){cancelRequested=true;liveGrant=null;engine?.setKillSwitch(true);audit('kill');}
   else {cancelRequested=true;liveGrant=null;if(!busy)await stop();audit('stopped');}
   reply(res,200,status());
  }catch(e){reply(res,e.status||400,{error:redact(e.message)});}
 });
 return {server,status,start,stop,shutdown:async()=>{shuttingDown=true;cancelRequested=true;liveGrant=null;clearInterval(readinessTimer);await stop();workstation.close();}};
}
if(require.main===module){
 const file=process.env.CREDENTIALS_DIRECTORY?path.join(process.env.CREDENTIALS_DIRECTORY,'deriv.env'):null;
 const app=createService({stateDir:process.env.STATE_DIRECTORY||'/var/lib/assimilis-quantgent',credentials:loadCredentials(file)});
 const socket=process.env.RUNTIME_DIRECTORY?path.join(process.env.RUNTIME_DIRECTORY,'http.sock'):null;
 if(!socket)throw Error('Run using the isolated systemd service');
 try{fs.unlinkSync(socket);}catch(e){if(e.code!=='ENOENT')throw e;}
 app.server.listen(socket,()=>{fs.chmodSync(socket,0o660);console.log('Quantgent owner service ready; stopped by default, real execution permission gated');});
 for(const s of ['SIGTERM','SIGINT'])process.on(s,()=>{app.shutdown().finally(()=>app.server.close(()=>process.exit(0)));});
}
module.exports={createService,loadCredentials};
