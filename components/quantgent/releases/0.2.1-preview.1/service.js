'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {DerivClient}=require('./modules/quantgent/derivClient');
const {TraderEngine}=require('./modules/quantgent/traderEngine');
const {TradingStateStore}=require('./modules/quantgent/tradingState');
const {persistCredentials,validateCredentials}=require("./credentials");
const {listStrategies,STRATEGIES}=require('./modules/quantgent/strategies');
function loadCredentials(file){
 if(!file)return {};
 const text=fs.readFileSync(file,'utf8'),out={};
 for(const line of text.split(/\r?\n/)){const m=line.match(/^(DERIV_PAT|DERIV_APP_ID|DERIV_ACCOUNT_ID|DERIV_REVISION)=([^\r\n]*)$/);if(m)out[m[1]]=m[2].trim();}
 return out;
}
function createService({stateDir,credentials={},clientFactory=o=>new DerivClient(o),marketClientFactory=()=>new DerivClient(),credentialWriter=persistCredentials,origin='https://elevedenbot.tech'}={}){
 fs.mkdirSync(stateDir,{recursive:true,mode:0o700});
 const store=new TradingStateStore(path.join(stateDir,'accounts'));
 let engine=null,client=null,busy=false,lastError=null,activePolicy=null,cancelRequested=false,entry=null,verifiedAccount=null,eventId=0;
 const events=[];let reloadPending=false;
 const redact=value=>{let text=String(value).replace(/wss?:\/\/[^\s"'<>]+/gi,'[redacted WebSocket URL]');if(credentials.DERIV_PAT)text=text.split(credentials.DERIV_PAT).join('[redacted]');return text;};
 const configured=()=>['DERIV_PAT','DERIV_APP_ID','DERIV_ACCOUNT_ID'].every(k=>typeof credentials[k]==='string'&&credentials[k].length>0);
 const status=()=>({mode:'demo',realEnabled:false,configured:configured(),busy,lastError,limits:activePolicy,strategies:listStrategies(),trading:engine?.status()||null,defaults:{strategyId:'trend_follow',symbol:'R_100',stake:1,dailyLoss:10},warning:'Experimental strategies. Demo results do not prove a profitable edge. Real trading is disabled.'});
 const audit=(event,data={})=>{const record=JSON.parse(JSON.stringify({at:Date.now(),event,...data},(k,v)=>typeof v==='string'?redact(v):v));events.push({...record,id:++eventId});if(events.length>100)events.shift();fs.appendFileSync(path.join(stateDir,'audit.jsonl'),JSON.stringify(record)+'\n',{mode:0o600});};
 async function stop(){
  if(engine){await engine.stop();if(engine.currentTrade)await engine.currentTrade;}
  client?.close();client=null;entry=null;
 }
 async function start(body){
  if(reloadPending)throw Object.assign(Error('Credentials are reloading; wait before starting'),{status:409});
  if(body.mode&&body.mode!=='demo')throw Object.assign(Error('Real trading is disabled; requires separate approval and validation'),{status:403});
  if(!configured())throw Object.assign(Error('Add demo credentials to /etc/assimilis/quantgent.env'),{status:409});
  if(busy||engine?.running||engine?.inTrade||engine?.pendingTrade)throw Object.assign(Error('An active or unreconciled session already exists'),{status:409});
  const strategyId=body.strategyId||'trend_follow',symbol=body.symbol||'R_100';
  if(!Object.hasOwn(STRATEGIES,strategyId)||!/^R_(10|25|50|75|100)$/.test(symbol))throw Error('Unsupported strategy or symbol');
  const stake=body.stake??1,dailyLoss=body.dailyLoss??10;
  if(!Number.isFinite(stake)||stake<0.35||stake>10||!Number.isFinite(dailyLoss)||dailyLoss<stake||dailyLoss>100)throw Error('Demo stake must be 0.35–10 and daily loss cap between stake and 100 account-currency units');
  busy=true;lastError=null;cancelRequested=false;
  try{
   await stop();
   client=clientFactory({token:credentials.DERIV_PAT,appId:credentials.DERIV_APP_ID,accountId:credentials.DERIV_ACCOUNT_ID,autoReconnect:false});
   const account=await client.connect();
   if(cancelRequested)throw Error('Demo start cancelled by owner');
   if(account?.isVirtual!==true)throw Error('Broker did not verify a demo account');
   verifiedAccount={...account,appId:credentials.DERIV_APP_ID};
   const saved=store.load('owner',credentials.DERIV_ACCOUNT_ID);
   // Policy persists with risk state; restarting/switching cannot loosen same-day limits.
   const today=new Date().toISOString().slice(0,10);
   const policy=saved?.risk?.day===today&&saved.policy?{stake:Math.min(stake,saved.policy.stake),dailyLoss:Math.min(dailyLoss,saved.policy.dailyLoss)}:{stake,dailyLoss};
   activePolicy=policy;
   engine=new TraderEngine({client,strategyId,symbol,mode:body.executionMode==='manual'?'manual':'auto',adaptiveRisk:true,state:saved,risk:{maxStakePctPerTrade:1,dailyLossLimitPct:2,maxDrawdownPct:5,maxTradesPerDay:50,maxConsecutiveLosses:3,coolOffMinutes:30,tradeCooldownSeconds:60},persist:s=>store.save('owner',credentials.DERIV_ACCOUNT_ID,{...s,policy})});
   entry={client,engine};
   const baseStake=engine.risk.stakeFor.bind(engine.risk);
   engine.risk.stakeFor=balance=>Math.max(0,Math.floor(Math.min(baseStake(balance),policy.stake,Math.max(0,policy.dailyLoss+engine.risk.dayPnl))*100)/100);
   engine.on('log',entry=>audit('engine',entry));
   engine.on('trade',trade=>audit('settled',trade));
   await engine.start();audit('started',{strategyId,symbol,mode:'demo',policy});
  }catch(e){lastError='Demo start failed: '+redact(e.message);client?.close();throw Object.assign(Error(redact(e.message)),{status:e.status});}finally{busy=false;}
 }
 const brokerClientFactory=()=>clientFactory({token:credentials.DERIV_PAT,appId:credentials.DERIV_APP_ID,accountId:credentials.DERIV_ACCOUNT_ID,autoReconnect:false});
 const controller={start,status,configured,entry:()=>entry,events:()=>events,account:()=>verifiedAccount,
  settings:()=>({patSet:!!credentials.DERIV_PAT,appId:credentials.DERIV_APP_ID||'',accountId:credentials.DERIV_ACCOUNT_ID||'',revision:credentials.DERIV_REVISION||'',reloadPending}),
  saveCredentials:async(body)=>{
   if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['pat','appId','accountId'].includes(k)))throw Error('Provide only PAT, App ID and demo account ID');
   if(busy||reloadPending||engine?.running||engine?.inTrade||engine?.pendingTrade)throw Object.assign(Error('Stop the session and reconcile outstanding orders before changing credentials'),{status:409});
   if(credentials.DERIV_ACCOUNT_ID&&store.load('owner',credentials.DERIV_ACCOUNT_ID)?.pendingTrade)throw Object.assign(Error('Reconcile the saved order before changing credentials'),{status:409});
   const values=validateCredentials({DERIV_PAT:body.pat||credentials.DERIV_PAT||'',DERIV_APP_ID:body.appId,DERIV_ACCOUNT_ID:body.accountId});
   busy=true;reloadPending=true;
   try{const saved=await credentialWriter(values);if(saved?.saved!==true||! /^[a-f0-9-]{36}$/.test(saved.revision))throw Error('Credential persistence was not confirmed');reloadPending=true;verifiedAccount=null;audit('credential-settings-saved');return {saved:true,revision:saved.revision,restarting:true};}catch{throw Error('Credential save could not be confirmed. Check settings before retrying.');}finally{busy=false;}
  },
  acceptReconciledState:()=>{if(!engine?.running&&!engine?.inTrade){engine=null;entry=null;}},
  cancel:async()=>{cancelRequested=true;if(!busy)await stop();},
  kill:async()=>{cancelRequested=true;engine?.setKillSwitch(true);audit('kill');},
  clearKill:async()=>{if(busy||engine?.inTrade||engine?.pendingTrade)throw Error('Stop and reconcile before clearing the kill switch');const saved=store.load('owner',credentials.DERIV_ACCOUNT_ID);if(saved?.pendingTrade)throw Error('Reconcile the saved contract before clearing the kill switch');if(engine)engine.setKillSwitch(false);else if(saved){saved.risk.killSwitch=false;store.save('owner',credentials.DERIV_ACCOUNT_ID,saved);}audit('kill-cleared');},
  verify:async()=>{if(reloadPending)throw Object.assign(Error('Credentials are reloading; wait before verification'),{status:409});if(!configured())throw Error('Add demo credentials in /etc/assimilis/quantgent.env');if(busy)throw Error('A connection is already in progress');if(entry)return;busy=true;let c;try{c=brokerClientFactory();const a=await c.connect();if(a?.isVirtual!==true)throw Error('An active demo account is required');verifiedAccount={...a,appId:credentials.DERIV_APP_ID};}finally{c?.close();busy=false;}}
 };
 const workstation=require('./workstationAdapter').createOwnerWorkstation({controller,credentials,stateDir,store,marketClientFactory,brokerClientFactory,redact});
 function reply(res,code,value){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));}
 const server=http.createServer(async(req,res)=>{
  if(!req.headers['x-assimilis-owner'])return reply(res,401,{error:'Owner authentication required'});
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
   else if(pathname==='/api/kill'){cancelRequested=true;engine?.setKillSwitch(true);audit('kill');}
   else {cancelRequested=true;if(!busy)await stop();audit('stopped');}
   reply(res,200,status());
  }catch(e){reply(res,e.status||400,{error:redact(e.message)});}
 });
 return {server,status,start,stop,shutdown:async()=>{await stop();workstation.close();}};
}
if(require.main===module){
 const file=process.env.CREDENTIALS_DIRECTORY?path.join(process.env.CREDENTIALS_DIRECTORY,'deriv.env'):null;
 const app=createService({stateDir:process.env.STATE_DIRECTORY||'/var/lib/assimilis-quantgent',credentials:loadCredentials(file)});
 const socket=process.env.RUNTIME_DIRECTORY?path.join(process.env.RUNTIME_DIRECTORY,'http.sock'):null;
 if(!socket)throw Error('Run using the isolated systemd service');
 try{fs.unlinkSync(socket);}catch(e){if(e.code!=='ENOENT')throw e;}
 app.server.listen(socket,()=>{fs.chmodSync(socket,0o660);console.log('Quantgent owner service ready; demo-only, stopped by default');});
 for(const s of ['SIGTERM','SIGINT'])process.on(s,()=>{app.shutdown().finally(()=>app.server.close(()=>process.exit(0)));});
}
module.exports={createService,loadCredentials};
