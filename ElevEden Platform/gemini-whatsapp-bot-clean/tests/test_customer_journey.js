'use strict';
const assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {EventEmitter}=require('events');
const vm=require('vm');
const {deriveJourney,journeyContext,continuationViolation,continuationFallback}=require('../modules/business/customerJourney');
const {PrimaryBusinessBot}=require('../modules/business/primaryBot');
const {createPlatform}=require('../modules/platform/createPlatform');
const {InstanceService}=require('../modules/instances/instanceService');
const {getCustomerContext}=require('../customerService');
const f=require('./fixtures/customer_journey_conversations');
async function main(){
 const cases=[[f.day,'decision'],[f.selected,'timeline'],[f.payment,'payment'],[f.reported,'payment_review'],[f.week,'onboarding'],[f.staffFirst,'route'],[f.intervention,'onboarding']];
 for(const [history,stage]of cases){const s=deriveJourney(history,'what is next?');assert.equal(s.stage,stage);assert.equal(s.facts.account.value,'existing');assert.match(journeyContext(s),/takes precedence/);assert(s.facts.account.text);}
 assert.equal(deriveJourney(f.day.slice(0,4)).stage,'experience');
 for(const text of ['Mi have a Deriv account already, wah next?', 'I already have an account. What do I do next?']) {
  assert.equal(deriveJourney([],text).facts.account?.value,'existing','mixed statement/question preserves declared account progress');
 }
 assert.equal(deriveJourney([],'My name is Jamal. Have I paid already?').facts.paymentReported,undefined,'question after a declaration is not payment evidence');
 assert.equal(deriveJourney([{role:'user',text:'My name is Jamal. I completed the Deriv account setup.'}]).stage,'verification');
 assert.equal(deriveJourney(f.day.slice(0,10)).stage,'offer');
 const conditional=deriveJourney([...f.payment,f.turn(1,0,'assistant','Once your payment is verified, I will send your course access.','alex')]);assert.equal(conditional.stage,'payment');
 const fake=deriveJourney([{role:'assistant',text:'You signed up and paid already.'}]);assert.equal(fake.facts.account,undefined);assert.equal(fake.facts.paymentReported,undefined);
 const corrected=deriveJourney([...f.selected,f.turn(1,0,'user','I choose Starter.')]);assert.equal(corrected.facts.selectedPackage.value,'starter');
 const negated=deriveJourney([...f.day,f.turn(1,0,'user','I have not created an account.')]);assert.equal(negated.facts.account.value,'not_created');
 const paused=deriveJourney([...f.selected,f.turn(1,0,'user',"I don't want to buy anymore.")]);assert.equal(paused.facts.purchasePaused.value,true);
 const onboarding=deriveJourney(f.intervention);assert(continuationViolation('Once the payment is completed, send your receipt.',onboarding,'What next?'));assert(!continuationViolation(continuationFallback(onboarding),onboarding,'What next?'));
 const restored=deriveJourney([], 'What next?',JSON.parse(JSON.stringify(deriveJourney(f.week))));assert.equal(restored.stage,'onboarding');
 assert.equal(deriveJourney([]).facts.selectedPackage,undefined);
 assert.equal(deriveJourney(f.reported).facts.paymentVerified,undefined);
 assert.equal(getCustomerContext('What did human staff say earlier?').intent,'history_recall');
 const declined=deriveJourney([{role:'model',text:'May I have your name?' }],'stop');
 assert.equal(declined.facts.name,undefined,'a service refusal is not a customer name');
 assert.equal(declined.service.hold,'opt_out');
 assert.equal(deriveJourney([], 'ok', JSON.parse(JSON.stringify(declined))).service.hold,'opt_out','refusal survives truncated history/restart');
 assert.equal(deriveJourney([], 'I want to sign up now',declined).service.hold,null,'only explicit re-engagement resets refusal');
 const minor=deriveJourney([], 'send me the link', {}, {fields:{age:{value:15,source:'customer',observedAt:Date.now()}}});
 assert.equal(minor.service.underage,true,'saved profile age protects returning minors');
 assert.equal(deriveJourney([], 'I am 25 now, send me the link',minor).service.underage,true,'unverified age correction cannot erase safeguarding');
 for(const reply of ['Our team will reply today.','Your payment has cleared.','Your refund is approved.'])assert(continuationViolation(reply,deriveJourney([]),'help'),'no invented operational confirmation: '+reply);
 // Execute the production primary queue function with staff entering mid-generation.
 const source=fs.readFileSync(path.join(__dirname,'../index.js'),'utf8');
 let held=false,finish,primaryStarted;const starting=new Promise(r=>primaryStarted=r);
 const ctx={isHandoffActive:()=>held,activeRolloutMode:{capped:false},userHistories:{},generateAIResponse:async()=>{primaryStarted();return new Promise(r=>finish=()=>r('Outdated qualification'))},saveMemory:()=>{},Date};
 vm.createContext(ctx);vm.runInContext(source.slice(source.indexOf('async function processLegacyTask('),source.indexOf('// Function to initialize WhatsApp client')),ctx);
 const task=ctx.processLegacyTask(null,{senderId:'18765550000@c.us',messageWithContext:'What next?',msgObject:{body:'What next?',timestamp:Date.now()/1000,id:{_serialized:'primary-current'}}});
 await starting;held=true;finish();await task;
 assert.equal(ctx.userHistories['18765550000@c.us'].length,1);assert.equal(ctx.userHistories['18765550000@c.us'][0].role,'user');
 // Phone staff intervention persists, pauses AI, suppresses in-flight stale output,
 // survives restart and continues after explicit handoff resolution.
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'journey-phone-'));
 try{
  const runtime=createPlatform({root:path.join(root,'platform'),env:{JOURNEY_TEST_KEY:'synthetic-key'},initialize:false});
  let modelCalls=0;runtime.registry.registerAdapter('openai',{execute:async({request})=>{modelCalls++;assert(request.instructions.length<70000);assert.match(request.instructions,/CUSTOMER PROGRESS/);return {text:'Please make the payment and send your receipt before onboarding.',usage:{inputTokens:0,outputTokens:0}};}});
  let persisted;const primary=new PrimaryBusinessBot({platform:runtime,getConfig:()=>({playbook:'Use the playbook',provider:'openai',models:{openai:'gpt-4o-mini'},credentials:[{provider:'openai',variable:'JOURNEY_TEST_KEY'}]}),getInstructions:()=> 'Long scripts '.repeat(10000),getJourney:()=>persisted,saveJourney:(_,s)=>{persisted=s;}});
  const repaired=await primary.reply('What is next?',f.intervention,'primary-customer');assert.equal(modelCalls,2);assert.equal(persisted.stage,'onboarding');assert.match(repaired,/course access/);assert(!/payment|receipt/.test(repaired));
  class Phone extends EventEmitter {async initialize(){}async destroy(){}async sendMessage(chat,text){this.sent||=[];this.sent.push({chat,text});this.emit('message_create',{fromMe:true,to:chat,body:text,timestamp:Math.floor(Date.now()/1000),id:{_serialized:'echo-'+this.sent.length}});}}
  let release,started;const begin=new Promise(r=>started=r);
  const service=new InstanceService({root,clientFactory:()=>new Phone(),providerFactory:()=>({status:()=>[],complete:async()=>{started();return new Promise(r=>{release=()=>r({text:'Stale sales reply',tokens:0,estimatedCostUsd:0})})}})});
  service.create({id:'shop',playbook:'Approved business playbook'});service.create({id:'other',playbook:'Other business'});await service.start('shop');await new Promise(r=>setImmediate(r));const entry=service.entry('shop');entry.client.emit('ready');const chat='18765551234@c.us';entry.state.chats[chat]=f.payment.map(h=>({...h}));
  const pending=service.handle('shop',{id:'new-input',chat,text:'What is next?'});await begin;
  entry.client.emit('message_create',{fromMe:true,to:chat,body:'Your selected package is Pro. I will send your course access tomorrow.',timestamp:Date.now()/1000,id:{_serialized:'staff-live'}});
  release();assert.equal((await pending).paused,true);assert.equal(entry.client.sent?.length||0,0);assert(entry.state.attention[chat]);assert.equal(entry.state.profiles[chat].journey.stage,'onboarding');
  entry.client.emit('message_create',{fromMe:true,to:chat,body:'Your selected package is Pro. I will send your course access tomorrow.',timestamp:Date.now()/1000,id:{_serialized:'staff-live'}});assert.equal(entry.state.chats[chat].filter(h=>h.whatsappId==='staff-live').length,1);
  assert.equal(service.entry('other').state.profiles[chat],undefined);
  await service.stop('shop');const rebooted=new InstanceService({root});assert.equal(rebooted.entry('shop').state.profiles[chat].journey.stage,'onboarding');rebooted.resume('shop',chat);assert(!rebooted.entry('shop').state.attention[chat]);assert.equal(deriveJourney(rebooted.entry('shop').state.chats[chat]).stage,'onboarding');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
 console.log('PASS: day/week progress, staff-first and intervention, next unfinished actions, corrections, no inferred signup/payment, restart/tenant isolation, phone staff memory, echo deduplication and suppressed stale in-flight replies.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
