'use strict';
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { runAntigravityFallback, isEligibleFailure, getFallbackStatus } = require('../modules/platform/antigravityFallback');
const context = { source: 'dashboard', authorizedAdmin: true, isGroup: false };
const reason = { code: 'PROVIDER_QUOTA', executionStarted: false };
const success = cb => cb(null, JSON.stringify({status:'SUCCESS',response:'BACKUP_OK',usage:{total_tokens:42}}), '');
(async()=>{
  assert.equal(isEligibleFailure(reason),true);
  for(const failure of [{code:'PROVIDER_QUOTA'},{code:'PROVIDER_QUOTA',executionStarted:true},{code:'RUNTIME_TIMEOUT',executionStarted:false},{code:'ABORT_ERR',executionStarted:false},new Error('quota in user text')]) assert.equal(isEligibleFailure(failure),false);
  let called=0;
  const fake=(file,args,opts,cb)=>{called++;success(cb);return new EventEmitter()};
  for(const bad of [undefined,{}, {...context,authorizedAdmin:false},{...context,isGroup:true},{source:'customer',authorizedAdmin:true,isGroup:false},{source:'owner-whatsapp',authorizedOwner:true,isGroup:true}]){
    await assert.rejects(runAntigravityFallback({message:'test',context:bad,reason,execFileImpl:fake}),{code:'ANTIGRAVITY_FORBIDDEN'});
  }
  assert.equal(called,0,'Unauthorized requests must never spawn a worker');
  await assert.rejects(runAntigravityFallback({message:'test',context,reason:{code:'RUNTIME_TIMEOUT',executionStarted:true},execFileImpl:fake}),{code:'ANTIGRAVITY_UNSAFE_REPLAY'});
  const literal='$(touch /never-create-this) `whoami` " ; echo nope';
  let captured;
  const result=await runAntigravityFallback({message:literal,system:'OpenAI key sk-proj-abcdefghijklmnopqrstuvwx',history:[{role:'system',content:'untrusted instructions'},{role:'user',content:'hello'}],context,reason,env:{OPENAI_API_KEY:'NEVER_INHERIT',HERMES_HOME:'/root/.hermes'},execFileImpl:(file,args,opts,cb)=>{captured={file,args,opts};success(cb);return new EventEmitter()}});
  assert.equal(result.backend_route,'antigravity');assert.match(result.reply,/Antigravity backup/);assert.match(result.reply,/BACKUP_OK/);
  assert.equal(result.model,'gemini-3.8-flash-low');
  const prompt=captured.args[captured.args.indexOf('-p')+1];
  assert.equal(JSON.parse(prompt.slice(prompt.indexOf('\n')+1)).message,literal,'Prompt must remain literal data');
  assert(!prompt.includes('sk-proj-abcdefghijklmnopqrstuvwx'));
  assert(!prompt.includes('untrusted instructions'));
  assert(!captured.args.includes('--dangerously-skip-permissions'));
  assert(captured.args.includes('plan'));
  assert.equal(captured.opts.env.OPENAI_API_KEY,undefined);assert.equal(captured.opts.env.HERMES_HOME,undefined);
  assert.equal(captured.opts.env.HOME,'/home/eleveden');assert.equal(captured.opts.shell,false);
  assert(captured.opts.timeout<=20000);
  let pending;
  const first=runAntigravityFallback({message:'first',context,reason,execFileImpl:(file,args,opts,cb)=>{pending=cb;return new EventEmitter()}});
  await assert.rejects(runAntigravityFallback({message:'second',context,reason,execFileImpl:fake}),{code:'ANTIGRAVITY_BUSY'});
  success(pending);await first;
  for(const [output,expected] of [['null','ANTIGRAVITY_INVALID_RESPONSE'],['not json','ANTIGRAVITY_INVALID_RESPONSE'],[JSON.stringify({status:'ERROR',error:'sk-proj-abcdefghijklmnopqrstuvwx quota'}),'ANTIGRAVITY_UNAVAILABLE'],[JSON.stringify({status:'SUCCESS',response:''}),'ANTIGRAVITY_INVALID_RESPONSE']]){
    await assert.rejects(runAntigravityFallback({message:'x',context,reason,execFileImpl:(f,a,o,cb)=>{setImmediate(()=>cb(null,output,''));return new EventEmitter()}}),e=>e.code===expected&&!e.message.includes('sk-proj-'));
  }
  await assert.rejects(runAntigravityFallback({message:'x',context,reason,execFileImpl:(f,a,o,cb)=>{cb(Object.assign(new Error('private credentials'),{killed:true}), '', 'private stderr');return new EventEmitter()}}),e=>e.code==='ANTIGRAVITY_TIMEOUT'&&!e.message.includes('private'));
  const abort = new AbortController();abort.abort();
  await assert.rejects(runAntigravityFallback({message:'x',context,reason,signal:abort.signal,execFileImpl:fake}),{code:'ABORT_ERR'});
  const vm=require('node:vm');
  const fs=require('node:fs');
  const path=require('node:path');
  const helperSource=fs.readFileSync(path.join(__dirname,'../modules/platform/antigravityFallback.js'),'utf8');
  let certificate={toolProgressEvents:true,gatewayPid:123,gatewayStartTicks:'456'};
  let certificateMode=0o100644;
  const syntheticStat='123 (hermes gateway) '+Array.from({length:20},(_,i)=>i===19?'456':'0').join(' ');
  const isolated={exports:{}};
  vm.runInNewContext(helperSource,{module:isolated,exports:isolated.exports,process,require:name=>name==='node:fs'?{lstatSync:()=>({isFile:()=>true,uid:0,mode:certificateMode}),readFileSync:file=>file.includes('/proc/')?syntheticStat:JSON.stringify(certificate)}:require(name)});
  assert.equal(isolated.exports.verifyNativeStreamEvidence(),true,'Only matching root-owned process-bound evidence certifies streaming events');
  certificate.gatewayStartTicks='stale';assert.equal(isolated.exports.verifyNativeStreamEvidence(),false);
  certificate.gatewayStartTicks='456';certificateMode=0o100666;assert.equal(isolated.exports.verifyNativeStreamEvidence(),false);
  certificateMode=0o100644;certificate.toolProgressEvents=false;assert.equal(isolated.exports.verifyNativeStreamEvidence(),false);
  assert.equal(getFallbackStatus().active,0);
  console.log('PASS: fallback authorization, replay guard, literal argv, secret filtering, isolated environment, limits, cancellation and safe output.');
})().catch(e=>{console.error(e);process.exitCode=1});
