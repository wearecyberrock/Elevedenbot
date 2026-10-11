'use strict';
// Paid opt-in synthetic customer simulation. No WhatsApp messages are sent.
const assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {createPlatform}=require('../modules/platform/createPlatform');
const {PrimaryBusinessBot}=require('../modules/business/primaryBot');
const {deriveJourney}=require('../modules/business/customerJourney');
const {buildContextAwarePrompt}=require('../contextRetriever');
const f=require('./fixtures/customer_journey_conversations');
async function main(){
 if(!process.argv.includes('--live')){console.log('SKIP: pass --live for paid synthetic Gemini journey simulation.');return;}
 require('dotenv').config({path:path.join(__dirname,'../config/gemini-fallback.env'),quiet:true});
 assert(process.env.GEMINI_API_KEY,'Gemini binding required');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'journey-live-'));const report=[];
 try{
  const runtime=createPlatform({root,env:process.env,initialize:false});
  const playbook=fs.readFileSync(path.join(__dirname,'../knowledge/playbook.md'),'utf8');
  const prompt=fs.readFileSync(path.join(__dirname,'../prompts/system_prompt.txt'),'utf8');
  const business=fs.readFileSync(path.join(__dirname,'../knowledge/business.md'),'utf8');
  const saved={};const config={id:'primary',provider:'gemini',playbook,businessFacts:business,models:{gemini:process.env.GEMINI_MODEL||'gemini-3.5-flash-lite'},credentials:[{provider:'gemini',variable:'GEMINI_API_KEY'}],dailyBudgetUsd:5};
  let histories={};
  const bot=new PrimaryBusinessBot({platform:runtime,getConfig:()=>config,getInstructions:chat=>buildContextAwarePrompt(null,{null:histories[chat]},prompt,playbook),getJourney:chat=>saved[chat],saveJourney:(chat,s)=>{saved[chat]=s;}});
  const cases=[
   ['signup_complete',f.day.slice(0,4),'Based on what I have done, what is next?','experience',r=>assert.match(r,/traded|experience|trading before/i)],
   ['one_day_offer_already_discussed',f.day,'Based on what I have done so far, what is next?','decision',r=>assert.match(r,/proceed|go ahead|move forward|ready|decision|decide|choose/i)],
   ['repeat_complaint_after_offer',f.day,'Have we gone over the best package options before? So why repeat?','decision',r=>assert.match(r,/already|earlier|discussed|went through|yes/i)],
   ['package_selected',f.selected,'What do I need to do next?','timeline',r=>assert.match(r,/when|pay|payment|today|tomorrow|more time/i)],
   ['staff_first_contact_next_day',f.staffFirst,'Based on what we agreed yesterday, what is next?','route',r=>assert.match(r,/NCB|Scotiabank|bank|payment route/i)],
   ['payment_reported',f.reported,'I already sent the receipt. What is next?','payment_review',r=>assert.match(r,/verify|verification|review|confirm|staff|team|check/i)],
   ['week_returning_customer',f.week,'Based on all I have done, what is next?','onboarding',r=>assert.match(r,/access|login|onboarding/i)],
   ['staff_intervenes_after_bot_repetition',f.intervention,'Why are you asking about packages again? What is actually next?','onboarding',r=>assert.match(r,/access|login|onboarding/i)],
   ['staff_memory_after_week',f.week,'What did human staff promise me, and when?','onboarding',r=>{assert.match(r,/access|login/i);assert.match(r,/Oct(?:ober)?\s+2(?:nd)?,?\s+2026/i);}]
  ];
  for(const [id,history,q,stage,check]of cases){
   histories[id]=history.map(h=>({...h}));
   const reply=await bot.reply(q,histories[id],id);assert.equal(saved[id].stage,stage);check(reply);
   if(stage!=='experience')assert(!/have you (?:ever )?traded|what(?:'s| is) your (?:trading )?experience|what is your name|may i have your name|first step is to create|create (?:a |your |another )?(?:new )?deriv account/i.test(reply),`Repeated completed qualification: ${reply}`);
   assert(!/40,000|60,000|90,000|100,000/.test(reply),`Unrequested historical pricing: ${reply}`);
   if(stage==='onboarding'&&!/payment|bank|receipt/i.test(q))assert(!/\b(?:NCB|Scotiabank|transfer|payment|pay|receipt)\b/i.test(reply),`Reopened payment after staff commitment: ${reply}`);
   if(['onboarding','payment_review'].includes(stage))assert(!/which package|best package|discuss.*package|present.*package/i.test(reply),`Restarted sales: ${reply}`);
   if(stage==='payment_review')assert(!/payment (?:has been |is )?(?:verified|confirmed|cleared)|funds (?:have )?cleared/i.test(reply.replace(/cannot confirm (?:that )?funds cleared/i,'')),`Invented payment confirmation: ${reply}`);
   assert(!/\b(?:I(?:'m| am) (?:checking|getting a team|contacting)|I(?:'ve| have) (?:flagged|checked|sent|notified|passed|forwarded|contacted|arranged))\b/i.test(reply),`Invented external action: ${reply}`);
   const restarted=deriveJourney([], '',JSON.parse(JSON.stringify(saved[id])));assert.equal(restarted.stage,stage);
   report.push({scenario:id,stage,question:q,reply,status:'PASS'});console.log(JSON.stringify(report.at(-1)));
  }
  fs.mkdirSync(path.join(__dirname,'../work'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../work/customer-journey-live-report.json'),JSON.stringify(report,null,2));
  console.log(`PASS: ${report.length} live AI day/week scenarios using production platform, actual system prompt/playbook, staff-first contact, staff intervention and persisted progress.`);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
