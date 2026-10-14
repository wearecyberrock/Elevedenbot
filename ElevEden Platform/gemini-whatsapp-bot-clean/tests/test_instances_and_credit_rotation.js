const assert=require('assert/strict');
const fs=require('fs'),os=require('os'),path=require('path');
const {EventEmitter}=require('events');
const {InstanceService}=require('../modules/instances/instanceService');
const {ProviderPool,classifyError}=require('../modules/instances/providerPool');
const {GatewayEngine}=require('../modules/gateway/gatewayEngine');
const {setupInstances}=require('../modules/instances/routes');
const express=require('express');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'eleveden-instances-')),names=['SIM_CLIENT_A_KEY','SIM_CLIENT_B_KEY','SIM_BACKUP_KEY'];
 const saved=names.map(n=>process.env[n]);names.forEach(n=>process.env[n]='simulation-only');let server;
 try{
  let active=0,peak=0;const calls=[],clients=new Map();
  class Phone extends EventEmitter{constructor(config){super();this.config=config;this.sent=[]}async initialize(){this.emit('qr','test-pairing-'+this.config.id)}async destroy(){}async requestPairingCode(number){return this.config.id+'-'+number.slice(-4)}async sendMessage(chat,text){this.sent.push({chat,text})}}
  const service=new InstanceService({root,clientFactory:c=>{const p=new Phone(c);clients.set(c.id,p);return p},providerFactory:()=>new ProviderPool({request:async(b,c,h,m)=>{active++;peak=Math.max(peak,active);try{assert.equal(b.variable,c.id==='shop-a'?'SIM_CLIENT_A_KEY':'SIM_CLIENT_B_KEY');assert.equal(c.playbook,'BUSINESS '+c.id);assert(h.every(x=>x.text.includes(c.id)));if(m.endsWith('second'))assert.equal(h.length,2);calls.push({id:c.id,chatHistory:h.length,message:m});await sleep(8);return{text:c.id+' answer '+m,tokens:10,estimatedCostUsd:.001}}finally{active--}}})});
  for(const id of ['shop-a','shop-b'])service.create({id,label:id,playbook:'BUSINESS '+id,phone:'18760000451',credentials:[{provider:'openai',variable:id==='shop-a'?'SIM_CLIENT_A_KEY':'SIM_CLIENT_B_KEY'}]});
  assert.throws(()=>service.create({id:'../escape',playbook:'x'}));assert.throws(()=>service.create({id:'key-value',playbook:'x',credentials:[{provider:'openai',variable:'sk-proj-secret-value'}]}));
  for(const id of ['shop-a','shop-b']){await service.start(id);await sleep(1);assert.equal(service.entry(id).status,'awaiting_pairing');assert((await service.pair(id,'18760000451')).startsWith(id));clients.get(id).emit('ready')}
  const jobs=[];for(let i=0;i<20;i++){const id=i%2?'shop-b':'shop-a',chat='1876111'+i+'@c.us';for(const suffix of ['first','second'])jobs.push(service.handle(id,{id:id+'-'+i+'-'+suffix,chat,text:id+' '+suffix}))}
  const responses=await Promise.all(jobs);assert.equal(responses.filter(r=>r.sent).length,40);assert(peak>8&&peak<=2*service.gateway.maxConcurrent,'each business has its own reply lanes: peak '+peak);assert.equal(service.gateway.getStatus().waiting,0);assert.equal(service.gateway.getStatus().active,0);assert.equal(calls.length,40);
  for(const p of clients.values()){assert.equal(p.sent.length,20);for(let i=0;i<p.sent.length;i++)if(p.sent[i].text.endsWith('second')){const first=p.sent.findIndex(x=>x.chat===p.sent[i].chat&&x.text.endsWith('first'));assert(first>=0&&first<i)}}
  assert.deepEqual(await service.handle('shop-a',{id:'shop-a-0-first',chat:'18761110@c.us',text:'duplicate'}),{duplicate:true});assert.equal(calls.length,40);
  await service.handle('shop-a',{id:'human-1',chat:'187611199@c.us',text:'I want a human please'});assert(service.entry('shop-a').state.attention['187611199@c.us']);
  const hold=await service.handle('shop-a',{id:'human-2',chat:'187611199@c.us',text:'still waiting'});assert.equal(hold.paused,true);assert.equal(hold.holding,true);assert.match(hold.ref,/^EV-/);assert(clients.get('shop-a').sent.some(m=>m.chat==='187611199@c.us'&&m.text.includes(hold.ref)),'customer gets one holding message with a reference');assert.deepEqual(await service.handle('shop-a',{id:'human-3',chat:'187611199@c.us',text:'hello??'}),{paused:true},'no repeat within the hold window');assert.equal(calls.length,40,'no AI cost while waiting for staff');service.resume('shop-a','187611199@c.us');
  const entry=service.entry('shop-a');entry.state.usage.cost=entry.config.dailyBudgetUsd;await assert.rejects(service.handle('shop-a',{id:'budget',chat:'1876budget@c.us',text:'shop-a first'}));assert.equal(entry.state.processed.budget.status,'failed');assert.equal(service.entry('shop-b').state.attention['1876budget@c.us'],undefined);
  assert.throws(()=>service.update('shop-a',{label:'editing active'}));
  let now=1000;const attempts=[];const pool=new ProviderPool({clock:()=>now,request:async b=>{attempts.push(b.variable);if(b.variable==='SIM_CLIENT_A_KEY')throw Object.assign(new Error('credit_balance_exhausted'),{status:429});return{text:'backup'}}});
  const config={provider:'openai',credentials:[{provider:'openai',variable:'SIM_CLIENT_A_KEY'},{provider:'openai',variable:'SIM_BACKUP_KEY'}]};assert.equal((await pool.complete(config,[],'hello')).text,'backup');await pool.complete(config,[],'again');assert.equal(attempts.filter(n=>n==='SIM_CLIENT_A_KEY').length,1);assert.equal(pool.status(config)[0].state,'credit_exhausted');assert(!JSON.stringify(pool.status(config)).includes('simulation-only'));now+=3600001;await pool.complete(config,[],'retry');assert.equal(attempts.filter(n=>n==='SIM_CLIENT_A_KEY').length,2);
  const factual=new ProviderPool({request:async()=>{throw new Error('No paid request should be made')}});
  const proof=await factual.complete({credentials:[],verifiedEvidence:[]},[],'Show me verified case studies');assert.equal(proof.provider,'approved_factual_reply');assert.match(proof.text,/do not have any verified/);assert.equal(proof.tokens,0);assert.equal((await factual.complete({credentials:[]},[],'Can you show me verified cases where this actually worked?')).provider,'approved_factual_reply');
  const hardship=await factual.complete({credentials:[]},[],'Mi only have food money and school fees');assert.match(hardship.text,/No one can promise/);
  assert.equal(classifyError({status:401}),'authentication_failed');assert.equal(classifyError({status:429}),'rate_limited');assert.equal(classifyError({status:404}),'model_unavailable');
  const app=express();setupInstances(app,{service});server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
  let r=await fetch(base+'/api/instances');assert.equal(r.status,200);assert.equal((await r.json()).instances.length,2);
  r=await fetch(base+'/api/instances/shop-a/chats');assert.equal((await r.json()).chats['18761111@c.us'],undefined);
  r=await fetch(base+'/api/instances/../outside');assert.equal(r.status,404);
  clients.get('shop-a').emit('qr','test-qr');r=await fetch(base+'/api/instances/shop-a/qr');assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/image\/png/);assert.equal(Buffer.from(await r.arrayBuffer()).subarray(1,4).toString(),'PNG');
  await service.stop('shop-a');await service.stop('shop-b');entry.state.processed.interrupted={status:'sending',chat:'test'};service.persist(entry);const restored=new InstanceService({root});assert.equal(restored.entry('shop-a').state.processed.interrupted.status,'interrupted');assert.equal(restored.entry('shop-a').status,'stopped');assert.equal(Object.keys(restored.entry('shop-b').state.chats).length,10);
  const g=new GatewayEngine({maxConcurrent:1,maxQueue:1,queueTimeoutMs:10,maxPerMinute:100});let release;const one=g.executeQueued(()=>new Promise(r=>release=r),5,'one');const waiting=g.executeQueued(()=>1,5,'two');await assert.rejects(g.executeQueued(()=>1,5,'three'),/full/);await assert.rejects(waiting,/expired/);release();await one;
  const k=new GatewayEngine({maxConcurrent:1});let done;const running=k.executeQueued(()=>new Promise(r=>done=r),5,'running');const queued=k.executeQueued(()=>1,5,'queued');k.setKillswitch(true);done();await running;await assert.rejects(queued,/paused/);
  const learningRoot=path.join(root,'learning');
  const learning=new InstanceService({root:learningRoot,providerFactory:()=>new ProviderPool({request:async (binding,config,history,message)=>{
    assert.equal(binding.variable,'SIM_CLIENT_A_KEY');
    return {text:message.includes('Output ONLY a JSON object:')?JSON.stringify({performanceScore:80,verdict:'STRONG',whatWentWell:'Answered questions',potentialFailureMode:'Needs verified proof',learnedRule:'DECISION: Use only owner-verified case studies.',autoImplement:true}):'Simulated reply',tokens:1,estimatedCostUsd:.001};
  }})});
  for(const id of ['learn-a','learn-b'])learning.create({id,playbook:'Approved business '+id,credentials:[{provider:'openai',variable:'SIM_CLIENT_A_KEY'}]});
  const scenarioId=require('../modules/simulation/liveSimulator').SCENARIOS[0].id;
  const audit=await learning.simulate('learn-a',{scenarioId,turns:2});assert.equal(audit.learningStatus,'proposed');assert.equal(audit.auditResult.autoImplement,false);assert.equal(learning.entry('learn-a').config.playbook,'Approved business learn-a');assert.equal(learning.learnings('learn-b').length,0);
  learning.approveLesson('learn-a',audit.simId);learning.approveLesson('learn-a',audit.simId);assert.equal(learning.entry('learn-a').config.playbook.split('DECISION:').length,2);assert.equal(learning.learnings('learn-a')[0].learningStatus,'approved');assert.equal(learning.entry('learn-b').config.playbook,'Approved business learn-b');
  await assert.rejects(learning.simulate('learn-a',{scenarioId,turns:0}));assert.throws(()=>learning.approveLesson('learn-b',audit.simId));
  const {createPlatform}=require('../modules/platform/createPlatform');const {PrimaryBusinessBot}=require('../modules/business/primaryBot');
  const platform=createPlatform({root:path.join(root,'platform'),initialize:false});let primaryPaidAttempts=0;
  platform.registry.registerAdapter('openai',{execute:async()=>{primaryPaidAttempts++;throw Object.assign(new Error('credit_balance_exhausted'),{status:429});}});
  platform.registry.registerAdapter('gemini',{execute:async()=>({text:'configured backup',costUsd:0})});
  const business=new PrimaryBusinessBot({platform,getConfig:()=>({id:'primary',provider:'openai',credentials:[{provider:'openai',variable:'SIM_CLIENT_A_KEY'},{provider:'gemini',variable:'SIM_BACKUP_KEY'}]}),getInstructions:()=> 'Approved business context'});
  await business.reply('hello',[],'customer');await business.reply('again',[],'customer');assert.equal(primaryPaidAttempts,1);
  // Exercise the primary phone's real queue and send path with an injected provider.
  const vm=require('vm'),source=fs.readFileSync(path.join(__dirname,'..','index.js'),'utf8');let primaryActive=0,primaryPeak=0;const sent=[];
  const primary={ GatewayEngine, messageQueue:[], legacyReplyGateway:new GatewayEngine({maxConcurrent:4,maxPerMinute:20}),isHandoffActive:()=>false,userHistories:{},humanHandoffs:{},contactProfiles:{},
    generateAIResponse:async text=>{primaryActive++;primaryPeak=Math.max(primaryPeak,primaryActive);await sleep(5);primaryActive--;return 'Answer '+text},guardrailsEnabled:false,
    saveMemory:()=>{},extractPersonaAndMove:async()=>({bot_move:'reply',persona_profile:{experience_level:'unknown',budget_tier:'unknown'}}),apiKeys:[],currentKeyIndex:0,
    guiLog:()=>{},db:{logEvent:()=>{}},customerService:require('../customerService'),openHandoff:require('../modules/handoff/handoff').openHandoff,savePrimaryHandoffs:()=>{},activeProvider:'openai',noteDailyStat:()=>{},scheduleJudge:()=>{},sessionManager:null,isBotReady:true,
    client:{sendMessage:async(chat,text)=>sent.push({chat,text})},keyHasError:false,updateGUIKeys:()=>{},io:{emit:()=>{}},errorTracker:{logErrorEvent:()=>({})},console };
  vm.createContext(primary);vm.runInContext(source.slice(source.indexOf('function processQueue('),source.indexOf('// Function to initialize WhatsApp client')),primary);
  for(let i=0;i<20;i++)for(const t of ['first','second'])primary.messageQueue.push({senderId:'customer-'+i,messageWithContext:'customer-'+i+' '+t,msgObject:{from:'customer-'+i}});
  primary.processQueue(primary.client);while(primary.legacyReplyGateway.activeCalls||primary.legacyReplyGateway.queue.length)await sleep(2);
  assert.equal(sent.length,40);assert.equal(primaryPeak,4);for(let i=0;i<20;i++)assert.deepEqual(sent.filter(m=>m.chat==='customer-'+i).map(m=>m.text),['Answer customer-'+i+' first','Answer customer-'+i+' second']);
  console.log('PASS: 20 customers / 40 replies, four concurrent calls, ordered chats, two isolated businesses, QR/code routes, deduplication, handoff, budgets, persistence, queue bounds and credit rotation; primary send pipeline; isolated simulation and approved lessons.');
 }finally{if(server)await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});names.forEach((n,i)=>saved[i]===undefined?delete process.env[n]:process.env[n]=saved[i])}
}
main().catch(e=>{console.error(e);process.exitCode=1});
