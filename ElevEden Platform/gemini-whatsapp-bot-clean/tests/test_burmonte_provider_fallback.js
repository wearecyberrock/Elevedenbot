'use strict';
const assert = require('node:assert/strict');
const { PrimaryBusinessBot } = require('../modules/business/primaryBot');
const fsScratch = require('node:fs');
const pathScratch = require('node:path');
const { createPlatform } = require('../modules/platform/createPlatform');
const scratch = fsScratch.mkdtempSync(pathScratch.join(process.env.TMPDIR || '/root/.hermes/cache/scratch', 'p017-budget-'));
const config = {id:'primary',playbook:'BURMONTE APPROVED PLAYBOOK',credentials:[]};
const question = 'Could you explain the next setup step?';
let fixtureId = 0;
function fixture({cooling = false, available = false, native = async()=>({text:'You can continue with the unfinished setup step.'})} = {}) {
 const runtime = createPlatform({root:pathScratch.join(scratch,String(++fixtureId)),env:{SYNTHETIC_KEY:'synthetic-only'},initialize:false});
 const bot = new PrimaryBusinessBot({platform:runtime,getConfig:()=>({...config,credentials:(cooling||available)?[{provider:'openai',variable:'SYNTHETIC_KEY'}]:[]}),getInstructions:()=> 'You are BURMONTE support.',businessFallback:native});
 const definition = bot.sync();
 if(cooling) {
  const provider = runtime.registry.providers.get('business:primary:openai');
  runtime.router.failure(provider,provider.credentials[0],Object.assign(new Error('rate limit 429'),{status:429}));
 }
 assert.equal(runtime.router.candidates(definition,{capability:'text',input:{text:question},maxOutputTokens:512}).length,available?1:0);
 return {runtime,bot};
}
async function budgetRegressions() {
 for(const cooling of [false,true]) {
  let invoked=0;
  const {runtime,bot}=fixture({cooling,native:async()=>{invoked++;return {text:'A synthetic answer.'};}});
  const hold=runtime.budget.reserve({tenant:'other',bot:'other',rootJobId:'seed',amount:runtime.budget.globalLimit,jobLimit:100,botLimit:100,tenantLimit:100});
  runtime.budget.settle(hold,undefined);
  await assert.rejects(runtime.complete('business:primary',{text:question}),e=>{
   assert.equal(typeof e.jobId,'string','failed completion must attach jobId');
   const job=runtime.store.get('jobs',e.jobId);
   assert.ok(job,'failed completion must identify its persisted job');
   assert.equal(e.rootJobId,job.rootJobId);
   assert.equal(job.botId,'business:primary');
   assert.match(e.message,cooling?/cooling down/:/No permitted, priced provider/);
   return e.code==='providers_unavailable';
  });
  await assert.rejects(bot.reply(question,[],'budget'),e=>e.code==='budget_exceeded');
  assert.equal(invoked,0,'native must not run with exhausted global budget');
 }
 console.log('PASS actual no-provider/cooling ProviderRouter and exhausted BudgetService gate');
}
async function accountingRegressions() {
 // Tenant and bot caps are independent of the platform cap, including cooling.
 for(const cooling of [false,true]) for(const dimension of ['tenant','bot']) {
  let invoked=0;
  const {runtime,bot}=fixture({cooling,native:async()=>{invoked++;return {text:'Synthetic answer.'};}});
  const r=runtime.budget.reserve({tenant:dimension==='tenant'?'primary':'other',bot:dimension==='bot'?'business:primary':'other',rootJobId:'seed',amount:5,jobLimit:10,botLimit:10,tenantLimit:10});
  runtime.budget.settle(r,undefined);
  await assert.rejects(bot.reply(question,[],dimension),e=>e.code==='budget_exceeded');
  assert.equal(invoked,0);
 }
 console.log('PASS actual no-provider/cooling tenant and bot daily caps');
 for(const failed of [false,true]) {
  const {runtime,bot}=fixture({native:async()=>{
   const holds=Object.values(runtime.budget.ledger().reservations);
   assert.equal(holds.length,1,'admission must precede native invocation');
   assert.equal(holds[0].amount,0.05);
   if(failed) throw Object.assign(new Error('Synthetic unknown native outcome'),{code:'RUNTIME_TIMEOUT'});
   // A provider-reported zero must not erase the subscription allowance.
   return {text:'You can continue with the unfinished setup step.',costUsd:0};
  }});
  if(failed) await assert.rejects(bot.reply(question,[],'unknown'),e=>e.code==='RUNTIME_TIMEOUT');
  else await bot.reply(question,[],'completed');
  const ledger=runtime.budget.ledger(),job=runtime.store.list('jobs')[0];
  assert.equal(ledger.spent,0.05);assert.equal(ledger.tenants.primary,0.05);
  assert.equal(ledger.bots['business:primary'],0.05);assert.equal(ledger.jobs[job.rootJobId],0.05);
  assert.equal(ledger.calls,1);assert.equal(ledger.failedCalls,failed?1:0);
  assert.deepEqual(ledger.reservations,{});
 }
 console.log('PASS successful and unknown native outcomes debit full subscription estimate and release holds');
 // An outstanding native request blocks another admission before either settles.
 let release,entered;
 const started=new Promise(resolve=>{entered=resolve;});
 let invoked=0;
 const {runtime,bot}=fixture({native:async()=>{invoked++;entered();await new Promise(resolve=>{release=resolve;});return {text:'You can continue with the unfinished setup step.'};}});
 runtime.budget.globalLimit=0.05;
 const first=bot.reply(question,[],'concurrent-a');
 await started;
 try {
  assert.equal(Object.keys(runtime.budget.ledger().reservations).length,1);
  await assert.rejects(bot.reply(question,[],'concurrent-b'),e=>e.code==='budget_exceeded');
  assert.equal(invoked,1);
 } finally {release();await first;}
 assert.equal(runtime.budget.ledger().spent,0.05);
 assert.deepEqual(runtime.budget.ledger().reservations,{});
 console.log('PASS concurrent native admission respects outstanding BudgetService reservations');
 // Actual failed paid attempt consumes the same workflow before fallback.
 for(const jobLimit of [0.05,0.1]) {
  let nativeCalls=0,providerCalls=0;
  const {runtime,bot}=fixture({available:true,native:async()=>{nativeCalls++;return {text:'You can continue with the unfinished setup step.'};}});
  runtime.store.put('business-templates','primary',{jobBudgetUsd:jobLimit});
  runtime.registry.bots.delete('business:primary');
  runtime.registry.adapters.set('openai',{execute:async()=>{providerCalls++;throw Object.assign(new Error('Synthetic unknown upstream outcome'),{jobId:'forged',rootJobId:'forged'});}});
  if(jobLimit===0.05) await assert.rejects(bot.reply(question,[],'prior-spend'),e=>e.code==='budget_exceeded');
  else await bot.reply(question,[],'prior-spend');
  const ledger=runtime.budget.ledger(),jobs=runtime.store.list('jobs');
  assert.equal(providerCalls,1);assert.equal(nativeCalls,jobLimit===0.05?0:1);
  assert.equal(jobs.length,1);assert.equal(jobs[0].status,'failed');
  assert.ok(ledger.spent>0);assert.ok(ledger.spent<=jobLimit);
  assert.deepEqual(Object.keys(ledger.jobs),[jobs[0].rootJobId]);
  assert.equal(ledger.calls,jobLimit===0.05?1:2);
  assert.equal(ledger.spent,ledger.jobs[jobs[0].rootJobId]);
  assert.deepEqual(ledger.reservations,{});
 }
 console.log('PASS actual failed ProviderRouter work shares original workflow; prior spend cannot reset');
 // A caller-lowered workflow or tenant budget survives failed-job attribution.
 for(const lowered of [{budgetUsd:0.04},{tenantBudgetUsd:0.04}]) {
  let nativeCalls=0;
  const {runtime,bot}=fixture({native:async()=>{nativeCalls++;return {text:'Synthetic answer.'};}});
  const complete=runtime.complete;
  runtime.complete=(id,input,options)=>complete(id,input,{...options,...lowered});
  await assert.rejects(bot.reply(question,[],'lowered'),e=>e.code==='budget_exceeded');
  assert.equal(nativeCalls,0);
 }
 // Fail closed for missing service and absent/forged workflow attribution.
 for(const invalid of ['budget','metadata','tenant','root']) {
  let nativeCalls=0;
  const {runtime,bot}=fixture({native:async()=>{nativeCalls++;return {text:'Synthetic answer.'};}});
  const complete=runtime.complete;
  bot.platform={...runtime,complete:async(...args)=>{
   try{return await complete(...args);}catch(e){
    if(invalid==='metadata'){delete e.jobId;delete e.rootJobId;}
    if(invalid==='root') e.rootJobId='forged-root';
    if(invalid==='tenant'){const j=runtime.store.get('jobs',e.jobId);runtime.store.put('jobs',e.jobId,{...j,tenant:'another-business'});}
    throw e;
   }
  }};
  if(invalid==='budget') delete bot.platform.budget;
  await assert.rejects(bot.reply(question,[],'closed'),e=>e.code==='budget_unavailable');
  assert.equal(nativeCalls,0);assert.equal(runtime.budget.ledger().calls,0);
 }
 console.log('PASS lowered workflow/tenant limits and fail-closed missing or mismatched accounting');
}
const calls=[];
const {runtime:platform}=fixture();
const realComplete=platform.complete;
platform.complete=async(id,input,options)=>{calls.push({input,options});return realComplete(id,input,options);};
(async()=>{
 await budgetRegressions();
 await accountingRegressions();
 let captured;
 const bot=new PrimaryBusinessBot({platform,getConfig:()=>({id:'primary',playbook:'BURMONTE APPROVED PLAYBOOK',credentials:[]}),getInstructions:()=> 'You are BURMONTE support.',businessFallback:async request=>{captured=request;return {text:'You can continue with the unfinished setup step.'};}});
 await bot.reply('Could you explain the next setup step?',[{role:'user',text:'My name is Synthetic Lead'}],'synthetic-tenant');
 assert.ok(captured,'exhausted business provider must use separate text-only fallback');
 const registered=platform.registry.bots.get('business:primary');
 assert.equal(captured.system,registered.instructions+'\n\n'+calls[0].options.instructions);
 assert.deepEqual(captured.history,calls[0].input.history.map(h=>({role:h.role,content:h.text})));
 assert.equal(captured.message,calls[0].input.text);
 assert.equal(captured.tenant,'primary');
 assert.ok(!captured.system.includes('You are Eden'));
 console.log('PASS exact business instructions/history on exhausted provider');
 const fs=require('node:fs'),vm=require('node:vm'),{EventEmitter}=require('node:events');
 let stdinPayload,argv,runOptions,providerError=null,hold=false;
 const pending=[];
 let runtimeResponse={reply:'Synthetic business answer',tool_count:0,completed:true,isolation:{skip_context_files:true,load_soul_identity:false,memory_none:true,skip_background_review:true,session_db_none:true,save_trajectories:false}};
 const execFile=(file,args,opts,cb)=>{const child=new EventEmitter();child.stdin={end(body){stdinPayload=JSON.parse(body);const finish=()=>cb(providerError,JSON.stringify(runtimeResponse),'secret credential and prompt: 429');if(hold)pending.push(finish);else setImmediate(finish);}};if(args[0]==='--print-runtime-command')setImmediate(()=>cb(null,'["/usr/bin/python3"]',''));else{argv=args;runOptions=opts;}return child;};
 const mod={exports:{}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../modules/platform/hermesAdapter'),'utf8'),{require:n=>n==='child_process'?{execFile}:require(n),module:mod,exports:mod.exports,__dirname:require('node:path').dirname(require.resolve('../modules/platform/hermesAdapter')),process:{env:{},getuid:()=>1001},Buffer,setTimeout,clearTimeout});
 const result=await mod.exports.askHermesBusiness({tenant:'primary',system:'Exact BURMONTE rules',history:[{role:'assistant',content:'History A'}],message:'Synthetic request',env:{HOME:'/home/eleveden',HERMES_CLI_PATH:'/usr/bin/python3'}});
 assert.equal(result.text,'Synthetic business answer');assert.equal(stdinPayload.system,'Exact BURMONTE rules');assert.deepEqual(stdinPayload.history,[{role:'assistant',content:'History A'}]);assert.ok(!argv.join(' ').includes('Synthetic request'));assert.equal(runOptions.shell,false);assert.equal(runOptions.timeout,35000);
 console.log('PASS isolated native subprocess stdin and exact context');
 const ask=mod.exports.askHermesBusiness;
 const request={tenant:'primary',system:'Exact BURMONTE rules',history:[],message:'Synthetic request',env:{HOME:'/home/eleveden',HERMES_CLI_PATH:'/usr/bin/python3',HERMES_EPHEMERAL_SYSTEM_PROMPT:'OWNER SECRET',HERMES_SESSION_ID:'owner',HERMES_HOME:'/root/.hermes'}};
 const good=runtimeResponse;
 for(const bad of [{...good,tool_count:undefined},{...good,tool_count:1},{...good,completed:false},{...good,isolation:{...good.isolation,load_soul_identity:true}},{...good,reply:''}]){runtimeResponse=bad;await assert.rejects(ask(request),e=>e.code==='BUSINESS_INVALID_RESPONSE');}
 runtimeResponse=good;
 for(const change of [{tenant:'owner'},{tenant:'another-business'},{system:'x'.repeat(200001)},{message:'x'.repeat(16001)},{history:Array(41).fill({role:'user',content:'x'})},{history:[{role:'system',content:'owner'}]}])await assert.rejects(ask({...request,...change}),e=>['BUSINESS_INPUT_LIMIT','BUSINESS_SCOPE'].includes(e.code));
 providerError={killed:true};await assert.rejects(ask(request),e=>e.code==='RUNTIME_TIMEOUT'&&!e.message.includes('secret'));
 providerError=new Error('provider fail');await assert.rejects(ask(request),e=>e.code==='PROVIDER_QUOTA'&&!e.message.includes('secret'));
 providerError=null;
 await ask({...request,history:[{role:'user',content:'LEAD B ONLY'}]});assert.deepEqual(stdinPayload.history,[{role:'user',content:'LEAD B ONLY'}]);assert.ok(!JSON.stringify(runOptions.env).includes('OWNER SECRET'));assert.equal(runOptions.env.HERMES_HOME,undefined);
 hold=true;const first=ask(request),second=ask(request);await assert.rejects(ask(request),e=>e.code==='BUSINESS_CAPACITY');await new Promise(resolve=>setImmediate(resolve));pending.splice(0).forEach(f=>f());await Promise.all([first,second]);hold=false;await ask(request);
 console.log('PASS fail-closed tool evidence, isolation, tenant/input/concurrency caps, timeout/quota sanitization and slot release');
 // Primary integration must never bypass provider policy or deterministic service handling.
 const before=calls.length;await bot.reply('I am 15 years old',[],'underage');assert.equal(calls.length,before);
 const savedComplete=platform.complete;platform.complete=async()=>{throw Object.assign(new Error('budget policy'),{code:'budget_exceeded'});};
 await assert.rejects(bot.reply('Could you explain the next setup step?',[],'policy'),e=>e.code==='budget_exceeded');platform.complete=savedComplete;
 console.log('PASS service and budget policy are never bypassed');
 // At most one native request per turn: repetition is suppressed by existing postguards.
 let attempts=0;bot.businessFallback=async()=>{attempts++;return {text:'That is the exact same support explanation you heard earlier today.'};};
 const duplicate=await bot.reply('Could you explain the next setup step?',[{role:'assistant',text:'That is the exact same support explanation you heard earlier today.'}],'repeat');
 assert.equal(attempts,1);assert.notEqual(duplicate,'That is the exact same support explanation you heard earlier today.');
 console.log('PASS one native fallback per turn and duplicate postguard');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fsScratch.rmSync(scratch,{recursive:true,force:true}));
