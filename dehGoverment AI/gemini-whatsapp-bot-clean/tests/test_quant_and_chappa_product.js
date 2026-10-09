const assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {fetchMarketData,analyzeChartConfluence}=require('../modules/quantgent/quantgentEngine');
const {QuantEngine}=require('../modules/quantgent/quantEngine');
const {JsonHistoryDB}=require('../modules/chappa-bot/historyJsonDB');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'eleveden-quant-'));
 try{
  let paidCalls=0;const fake=Array.from({length:50},(_,i)=>[Date.now()-(49-i)*60000,100+i,102+i,99+i,101+i,5,Date.now()+60000]);
  let d=await fetchMarketData('BTCUSDT','1m',{fetch:async()=>({ok:true,json:async()=>fake})});assert.equal(d.available,true);assert.equal(d.rsi,100);assert.equal(d.windowCandles,50);assert.equal(d.high24h,undefined);
  d=await fetchMarketData('EURUSD','15m',{fetch:async()=>({ok:false,status:400})});assert.equal(d.available,false);assert.equal(d.currentPrice,undefined);
  d=await fetchMarketData('BTCUSDT','1m',{fetch:async()=>{throw new Error('offline')}});assert.equal(d.available,false);
  d=await fetchMarketData('BTCUSDT','1m',{fetch:async()=>({ok:true,json:async()=>fake.map(c=>{const x=[...c];x[6]=1;return x})})});assert.equal(d.available,false);assert.match(d.reason,/stale/);
  const result=await analyzeChartConfluence({symbol:'EURUSD',timeframe:'15m'},{marketData:async()=>({available:false,reason:'Unavailable'}),llm:{textCompletion:()=>paidCalls++}});assert.equal(result.success,false);assert.equal(paidCalls,0);
  let date=new Date('2026-10-08T10:00:00Z');const opts={journalFile:path.join(root,'journal.json'),clock:()=>date,startingBalance:20};let q=new QuantEngine(opts);
  for(const bad of [{units:-1},{units:NaN},{entryPrice:Infinity},{type:'INVALID'},{stopLossPrice:102}])assert.equal(q.validateOrderRisk({symbol:'BTCUSDT',type:'BUY',entryPrice:100,stopLossPrice:99,units:.2,...bad}).allowed,false);
  await assert.rejects(q.placePaperOrder({symbol:'BTCUSDT',side:'BUY',entryPrice:100,stopLossPrice:99,takeProfitPrice:90,units:.2}));
  await q.placePaperOrder({symbol:'BTCUSDT',side:'BUY',entryPrice:100,stopLossPrice:99,takeProfitPrice:105,units:.2});q=new QuantEngine(opts);assert.equal(q.openPositions.length,1);const closed=q.evaluatePriceTick('BTCUSDT',94);assert.equal(closed[0].exitPrice,94);assert.equal(q.getStatus().isHalted,true);date=new Date('2026-10-09T10:00:00Z');assert.equal(q.getStatus().dailyLossUsd,0);assert.equal(q.getStatus().isHalted,false);q.setKillSwitch(true);q.setKillSwitch(false);assert.equal(q.getStatus().isHalted,false);
  q=new QuantEngine(opts);assert.equal(q.balance,18.8);assert.equal(q.openPositions.length,0);assert.throws(()=>q.evaluatePriceTick('BTCUSDT',NaN));
  const file=path.join(root,'chappa.db');let db=new JsonHistoryDB(file);db.insertRun({id:'run1',tool_id:'ls',start_time:100,args:['-l'],field_values:{},stdout:''});db.updateRun('run1',{stdout:'real output',exit_code:0});db.saveAction({id:'action1',name:'Check files'});db.saveChain({id:'chain1',name:'Check',commands:['pwd']});db=new JsonHistoryDB(file);assert.equal(db.getRecentRuns()[0].stdout,'real output');assert.equal(db.getAuditLogs({tool_id:'ls'}).length,1);assert.equal(db.getSavedActions().length,1);assert.equal(db.getChains().length,1);db.deleteChain('chain1');db.deleteSavedAction('action1');assert.equal(new JsonHistoryDB(file).getChains().length,0);
  if(process.platform!=='win32'){
    const {ToolLoader}=require('../modules/chappa-bot/loader'),{CommandRunner}=require('../modules/chappa-bot/runner'),{EventEmitter}=require('events');
    const loader=new ToolLoader(path.join(__dirname,'..','modules','chappa-bot','tools'));loader.loadAll();const io=new EventEmitter(),runner=new CommandRunner(loader,db,io);
    const run=await runner.runCommand({toolId:'ls',commandId:'list_details',fieldValues:{path:root},cwd:root});assert.equal(run.exitCode,0);assert.match(run.stdout,/journal/);assert.equal(db.getRecentRuns()[0].exit_code,0);
    const completion=new Promise(resolve=>io.once('run_completed',resolve));runner.startChainCommand({chainName:'Local smoke',compiledCommand:'printf native-chain-ok',cwd:root});assert.match((await completion).stdout,/native-chain-ok/);
  }
  console.log('PASS: feed outages and stale data produce no fake prices or paid analysis; paper risk rejects invalid orders, persists positions, resets daily limits, models stop gaps; Chappa history survives restart and catalog/chain commands execute natively on Linux.');
 }finally{fs.rmSync(root,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
