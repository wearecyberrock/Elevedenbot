'use strict';
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const {createPlatform} = require('../modules/platform/createPlatform');
const {PrimaryBusinessBot} = require('../modules/business/primaryBot');
async function main() {
 const live = process.argv.includes('--live');
 const provider = process.env.MEMORY_TEST_PROVIDER || 'openai';
 assert(['openai','gemini'].includes(provider),'Choose openai or gemini');
 const keyNames = provider === 'gemini' ? ['GEMINI_API_KEY'] : ['BOT_OPENAI_API_KE','BOT_OPENAI_API_KEY','OPENAI_API_KEY'];
 const variable = process.env.MEMORY_TEST_KEY_NAME || keyNames.find(n=>process.env[n]);
 if(live) assert(variable && process.env[variable],`${provider} credential binding required`);
 const root = fs.mkdtempSync(path.join(os.tmpdir(),'memory-production-'));
 try {
  const env = live ? process.env : {TEST_MEMORY_KEY:'synthetic-key'};
  const runtime = createPlatform({root,env,initialize:false});
  const calls=[];
  if(!live) runtime.registry.registerAdapter(provider,{execute:async({request})=>{
   calls.push(request);
   assert.match(request.instructions,/Whats a cat/);
   assert.match(request.instructions,/Oct 2, 2026, 10:07:00 PM/);
   assert.match(request.instructions,/yeh man/);
   assert.match(request.instructions,/CONVERSATION RECORDS/);
   assert.match(request.instructions,/END SAVED HISTORY/);
   return {text:'fixture response',usage:{inputTokens:0,outputTokens:0}};
  }});
  const config={id:'primary',label:'BURMONTE',provider,openaiBaseURL:process.env.MEMORY_TEST_BASE_URL,playbook:'Answer the customer using saved conversation evidence.',credentials:[{provider,variable:live?variable:'TEST_MEMORY_KEY'}],models:{openai:process.env.MEMORY_TEST_MODEL || 'gpt-4o-mini',gemini:process.env.MEMORY_TEST_MODEL || 'gemini-3.5-flash-lite'},dailyBudgetUsd:5};
  // Exceeds both the recent window and the platform's 40k instruction cutoff.
  const history=Array.from({length:600},(_,i)=>({role:i%2?'model':'user',time:Date.parse('2026-10-01T12:00:00Z')+i*60000,parts:[{text:('Unrelated conversation '+i+' ').repeat(15)}]}));
  history[140]={role:'user',time:Date.parse('2026-10-03T03:07:00Z'),parts:[{text:'<customer_message>Whats a cat</customer_message>'}]};
  history[141]={role:'model',time:Date.parse('2026-10-03T03:08:00Z'),staff:'alex',parts:[{text:'A cat is a small domesticated mammal. Your appointment remains Friday at 3 PM.'}]};
  history[142]={role:'user',time:Date.parse('2026-10-03T03:09:00Z'),parts:[{text:'yeh man'}]};
  const bot=new PrimaryBusinessBot({platform:runtime,getConfig:()=>config,getInstructions:()=> 'You are Alexander Vinci. '.repeat(2500)});
  const questions=['when was Whats a cat said? give the date and time', 'what day and time was that?', 'Have I said "yeh man" before? When?', 'What did human staff say after "Whats a cat"?', 'What was the oldest message I sent? Give its date and time.'];
  for(const [i,q] of questions.entries()) {
   let reply;
   try {reply=await bot.reply(q,history,'synthetic-customer');}
   catch(error) {
    const states=runtime.router.status().flatMap(p=>p.credentials || []).map(c=>c.accountHealth?.state || c.health?.state).filter(Boolean);
    throw new Error(`Memory response failed: ${[...new Set(states)].join(', ') || error.message}`);
   }
   if(live) {
    if(i<2){assert.match(reply,/Oct(?:ober)?\s+2(?:nd)?,?\s+2026/i);assert.match(reply,/10:07/);}
    if(i===2){assert.match(reply,/yeh man/i);assert.match(reply,/10:09/);assert(!/haven.t|have not|never said/i.test(reply));}
    if(i===3)assert.match(reply,/small domesticated mammal|Friday at 3 PM/i);
    if(i===4){assert.match(reply,/Unrelated conversation 0/);assert.match(reply,/Oct(?:ober)?\s+1(?:st)?,?\s+2026/i);assert.match(reply,/7:00/);}
    console.log(JSON.stringify({question:q,reply,status:'PASS'}));
   }
   history.push({role:'user',time:Date.now(),parts:[{text:q}]},{role:'model',time:Date.now(),parts:[{text:reply}]});
  }
  if(live) {
   const missing=await bot.reply('What day and time did I send my oldest message?', [{role:'user',parts:[{text:'Legacy hello'}]}], 'synthetic-missing-time');
   assert.match(missing,/unavailable|missing|not recorded|no.*timestamp|don.t have|isn.t|not available/i);
   console.log(JSON.stringify({question:'Oldest message with missing timestamp',reply:missing,status:'PASS'}));
  }
  if(!live) assert.equal(calls.length,questions.length);
  console.log(`PASS: ${live?'live AI':'actual platform adapter'} receives phrase, date/time and staff history despite >40k base instructions and >40 recent messages.`);
 } finally {fs.rmSync(root,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
