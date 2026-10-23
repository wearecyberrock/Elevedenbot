'use strict';
const assert = require('node:assert/strict');
const { test, after } = require('node:test');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { PrimaryBusinessBot } = require('../modules/business/primaryBot');
const { fastReply } = require('../modules/business/salesPlaybook');
const { deriveJourney } = require('../modules/business/customerJourney');
const { createPlatform } = require('../modules/platform/createPlatform');
const ROOT = path.join(__dirname, '..');
const playbook = fs.readFileSync(path.join(ROOT, 'knowledge/playbook.md'), 'utf8');
const businessFacts = fs.readFileSync(path.join(ROOT, 'knowledge/business.md'), 'utf8');
const LINK = 'https://track.deriv.com/_qbEpCPW1Ii_xidYl18iLj2Nd7ZgqdRLk/1/';
const history = [{role:'user',text:'My name is Alex'}, {role:'model',text:'Here is your Deriv setup link: '+LINK}];
const exact = 'Thanks you very much I have completed the setup but could you explain a little more about this';
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'p019-test-'));
after(()=>fs.rmSync(scratch,{recursive:true,force:true}));
let fixtureId = 0;
function fixture(answer, {native=false, overridePlaybook=playbook}={}) {
 const calls=[];
 const runtime=createPlatform({root:path.join(scratch,String(++fixtureId)),env:{TEST_KEY:'synthetic'},initialize:false});
 const config={id:'primary',label:'BURMONTE',playbook:overridePlaybook,businessFacts,provider:'openai',models:{openai:'gpt-4o-mini'},credentials:native?[]:[{provider:'openai',variable:'TEST_KEY'}]};
 runtime.registry.registerAdapter('openai',{execute:async({request})=>{calls.push(request);return {text:typeof answer==='function'?answer(calls.length):answer,usage:{inputTokens:0,outputTokens:0}};}});
 const bot=new PrimaryBusinessBot({platform:runtime,getConfig:()=>config,getInstructions:()=> 'Approved business guidance.',businessFallback:async req=>{calls.push(req);return {text:typeof answer==='function'?answer(calls.length):answer};}});
 return {bot,calls,runtime,config};
}

test('exact mixed setup completion retains progress but cannot shortcut the explanation',()=>{
 const j=deriveJourney(history,exact);
 assert.equal(j.facts.newAccountSetup.value,true);
 assert.equal(fastReply({message:exact,history,journey:j,playbook}),null);
});

test('unpunctuated information variants cannot become greetings or stage scripts',()=>{
 for(const message of ['more info','tell me more about that','done setup please explain the academy','I am new but could you tell me more','I finished the setup and tell me how the training works']) {
  assert.equal(fastReply({message,history,journey:deriveJourney(history,message),playbook}),null,message);
  assert.equal(fastReply({message,history:[],journey:{},playbook}),null,'first contact: '+message);
 }
});

test('plain completion still advances the existing approved verification stage',()=>{
 const message='I completed the account setup';
 assert.equal(fastReply({message,history,journey:deriveJourney(history,message),playbook}).reason,'stage3_verification');
});

test('primary prompt receives canonical policy after legacy service guidance',async()=>{
 const f=fixture('The Academy includes trading education, mentorship and risk management.');
 await f.bot.reply(exact,history,'synthetic');
 assert.equal(f.calls.length,1);
 assert.match(f.calls[0].instructions,/BURMONTE_CLIENT_RESPONSE_POLICY/);
 assert.match(f.calls[0].instructions,/answer.*(?:information|question).*first/i);
});

test('ordinary beginner information does not acquire unsolicited earnings boilerplate',async()=>{
 const f=fixture('The demo account lets you practise using virtual funds. Neither trading nor training guarantees earnings. Would you like the setup guide?');
 const reply=await f.bot.reply('Please explain the demo account',history,'synthetic');
 assert.match(reply,/virtual funds/);
 assert.doesNotMatch(reply,/neither trading nor training guarantees earnings/i);
 assert.equal(f.calls.length,1,'no extra AI evaluator');
});

test('direct guarantee questions keep the honest answer',async()=>{
 const f=fixture('Neither trading nor training guarantees earnings.');
 const reply=await f.bot.reply('Can you guarantee earnings each week?',history,'synthetic');
 assert.match(reply,/Neither trading nor training guarantees earnings/i);
});

test('scripted early returns use the same final output boundary',async()=>{
 const modified=playbook.replace('Hi, thank you for reaching out','Neither trading nor training guarantees earnings. Hi, thank you for reaching out');
 const f=fixture('Unused.',{overridePlaybook:modified});
 const reply=await f.bot.reply('Hi',[],'synthetic');
 assert.match(reply,/track\.deriv\.com/);
 assert.doesNotMatch(reply,/Neither trading nor training guarantees earnings/i);
 assert.equal(f.calls.length,0);
});

test('missed explanation is repaired once using the same canonical policy',async()=>{
 const f=fixture(n=>n===1?'Perfect. Before we move forward, did you complete identity verification?':'The Academy teaches trading strategy, psychology and risk management, with mentorship.');
 const reply=await f.bot.reply(exact,history,'synthetic');
 assert.match(reply,/Academy teaches/);
 assert.equal(f.calls.length,2,'one bounded repair, not another evaluator');
 assert.ok(f.calls.every(c=>/BURMONTE_CLIENT_RESPONSE_POLICY/.test(c.instructions)));
});

test('repeated explanation miss returns approved information rather than another funnel demand',async()=>{
 const f=fixture('Before we move forward, did you complete identity verification?');
 const reply=await f.bot.reply(exact,history,'synthetic');
 assert.doesNotMatch(reply,/did you complete identity verification/i);
 assert.match(reply,/BURMONTE|Blueprint|Academy/);
 assert.ok(f.calls.length<=2);
});

test('native fallback receives the identical canonical policy and final checks',async()=>{
 const f=fixture('The Academy provides trading education and mentorship. Neither trading nor training guarantees earnings.',{native:true});
 const reply=await f.bot.reply('Tell me more about the academy',history,'synthetic');
 assert.equal(f.calls.length,1);
 assert.match(f.calls[0].system,/BURMONTE_CLIENT_RESPONSE_POLICY/);
 assert.equal(f.calls[0].tenant,'primary');
 assert.doesNotMatch(reply,/Neither trading nor training guarantees earnings/i);
 assert.equal(f.runtime.budget.ledger().spent,0.05,'existing allowance unchanged');
});

test('formatting cannot bypass the final policy boundary',async()=>{
 const f=fixture('The Academy includes training and mentorship.');
 f.bot.format=text=>text+' Neither trading nor training guarantees earnings.';
 const reply=await f.bot.reply('Please explain the academy',history,'synthetic');
 assert.doesNotMatch(reply,/Neither trading nor training guarantees earnings/i);
});

test('a brief follow-up to a direct guarantee question preserves relevant risk context',async()=>{
 const f=fixture('Neither trading nor training guarantees earnings.');
 const context=[...history,{role:'user',text:'Can you guarantee earnings?'},{role:'model',text:'No guarantees are offered.'}];
 const reply=await f.bot.reply('Yes please explain more',context,'synthetic');
 assert.match(reply,/Neither trading nor training guarantees earnings/i);
});

test('helper policy never changes another tenant output',()=>{
 const {finalizeReply,policyInstructions}=require('../modules/business/clientResponsePolicy');
 const config={id:'other-tenant'};
 const text='Neither trading nor training guarantees earnings.';
 assert.equal(finalizeReply(text,{config,message:'Explain this'}),text);
 assert.equal(policyInstructions(config),'');
});

test('safety and current pricing keep deterministic precedence',async()=>{
 const f=fixture('Should not generate.');
 for(const message of ['stop','I am 16','refund please','I only have rent money']) {
  const reply=await f.bot.reply(message,[],'synthetic-'+message);
  assert.doesNotMatch(reply,/track\.deriv\.com/);
 }
 const prices=await f.bot.reply('What are your prices?',[],'synthetic-prices');
 assert.match(prices,/JMD 25,000/);
 assert.match(prices,/USD 165/);
 assert.equal(f.calls.length,0);
});
