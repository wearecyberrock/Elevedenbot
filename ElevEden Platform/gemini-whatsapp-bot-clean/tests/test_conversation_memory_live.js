'use strict';
// Opt-in paid model verification with synthetic history; never sends WhatsApp messages.
const assert = require('assert/strict');
const { PrimaryBusinessBot } = require('../modules/business/primaryBot');
async function main() {
 if (!process.argv.includes('--live')) {console.log('SKIP: pass --live to run synthetic history recall against OpenAI.');return;}
 const variable = ['BOT_OPENAI_API_KE','BOT_OPENAI_API_KEY','OPENAI_API_KEY'].find(n=>process.env[n]);
 assert(variable,'An OpenAI credential binding is required');
 const OpenAI = require('openai');
 const client = new OpenAI({apiKey:process.env[variable],timeout:30000,maxRetries:0});
 const registry={providers:new Map(),bots:new Map(),registerProvider(p){this.providers.set(p.id,p);return p},registerBot(b){this.bots.set(b.id,b);return b}};
 const config={id:'primary',provider:'openai',playbook:'You are Alexander Vinci at BURMONTE. Help customers and respect previous staff commitments.',models:{openai:process.env.MEMORY_TEST_MODEL || 'gpt-4o-mini'},credentials:[]};
 const platform={env:{},registry,complete:async(id,input,options)=>{
  const response=await client.chat.completions.create({model:config.models.openai,messages:[{role:'system',content:options.instructions},...input.history.map(h=>({role:h.role,content:h.text})),{role:'user',content:input.text}],temperature:0,max_completion_tokens:350});
  return {text:response.choices[0].message.content};
 }};
 const bot=new PrimaryBusinessBot({platform,getConfig:()=>config,getInstructions:()=>config.playbook});
 const at=Date.parse('2026-10-01T14:15:00Z');
 const h=[{role:'model',time:at-60000,parts:[{text:'Welcome'}]}, {role:'user',time:at,parts:[{text:'Hey'}]}, {role:'model',time:at+60000,staff:'alex',parts:[{text:'Your appointment is Friday at 3 PM. No new account is needed.'}]}, {role:'user',time:at+120000,parts:[{text:'Okidoki'}]}, ...Array.from({length:220},(_,i)=>({role:i%2?'model':'user',time:at+(i+3)*60000,parts:[{text:'Later unrelated message '+i}]}))];
 const cases=[
  ['the oldest message i sent date and time?',r=>{assert.match(r,/Hey/);assert.match(r,/Oct(?:ober)?\s+1(?:st)?,?\s+2026/i);assert.match(r,/9:15/);}],
  ['what day?',r=>{assert.match(r,/Oct(?:ober)?\s+1(?:st)?,?\s+2026/i);}],
  ['what time?',r=>{assert.match(r,/9:15/);assert.match(r,/Jamaica|EST|UTC.?5/i);}],
  ['Okidoki was used on what day and after what text?',r=>{assert.match(r,/Oct(?:ober)?\s+1(?:st)?,?\s+2026/i);assert.match(r,/Friday at 3 PM/i);}],
  ['What did human staff tell me about my appointment and opening an account?',r=>{assert.match(r,/Friday at 3 PM/i);assert.match(r,/no new account|do not need|don.t need|not need/i);}]
 ];
 for(const [q,check] of cases){const reply=await bot.reply(q,h,'synthetic-memory-test');check(reply);console.log(JSON.stringify({question:q,reply,status:'PASS'}));h.push({role:'user',time:Date.now(),parts:[{text:q}]},{role:'model',time:Date.now(),parts:[{text:reply}]});}
 const missing=await bot.reply('What date was my oldest message sent?',[{role:'user',parts:[{text:'Legacy hello'}]}],'synthetic-missing-date');assert.match(missing,/unavailable|missing|not recorded|no.*timestamp|don.t have|isn.t|not available/i);
 console.log('PASS: live model oldest-customer recall, follow-up date/time, older exact text, staff commitments and missing dates.');
}
main().catch(e=>{console.error(e.status ? `Live model request failed (HTTP ${e.status}, code ${e.code || "unknown"}).` : e.message);process.exitCode=1});
