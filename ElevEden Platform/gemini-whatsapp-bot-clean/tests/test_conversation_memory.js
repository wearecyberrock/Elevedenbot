'use strict';
const assert = require('assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const { PrimaryBusinessBot } = require('../modules/business/primaryBot');
const { buildHistoryContext, messageTime } = require('../modules/whatsapp/conversationMemory');
const { mergeHistory } = require('../modules/whatsapp/historyContext');
const at = Date.parse('2026-10-01T14:15:00Z');
const history = [
  { role: 'model', time: at - 60000, parts: [{ text: 'Welcome to BURMONTE' }] },
  { role: 'user', time: at, parts: [{ text: 'Hey' }], whatsappId: 'first' },
  { role: 'model', time: at + 60000, staff: 'alex', parts: [{ text: 'Your appointment is Friday at 3 PM. No new account is needed.' }] },
  { role: 'user', time: at + 120000, parts: [{ text: 'Okidoki' }] },
  ...Array.from({length: 250}, (_,i) => ({ role: i % 2 ? 'model' : 'user', time: at + (i+3)*60000, parts: [{text: 'Later unrelated message '+i}] }))
];
const requests = [];
const registry = { providers: new Map(), bots: new Map(), registerProvider(p) {this.providers.set(p.id,p);return p}, registerBot(bot) {this.bots.set(bot.id,bot);return bot} };
const config = { id: 'primary', label: 'BURMONTE', playbook: 'Help customers using their existing conversation.', credentials: [], models: {openai:'gpt-4o-mini'}, provider:'openai' };
async function main() {
 const platform = { env:{}, registry, complete: async (id,input,options) => { requests.push({id,input,options}); return {text:'test reply'}; } };
 const bot = new PrimaryBusinessBot({platform, getConfig:()=>config, getInstructions:()=>config.playbook});
 for (const question of ['the oldest message i sent date and time?', 'What day did I say Okidoki and after what text?', 'What did human staff say about my appointment?', 'Do I need to open another account?']) {
  await bot.reply(question, history, 'customer-one');
  const req = requests.at(-1);
  assert.equal(req.input.history.length,40);
  assert.match(req.options.instructions, /Hey/);
  assert.match(req.options.instructions, /Oct 1, 2026, 9:15:00 AM/);
  assert.match(req.options.instructions, /Human staff/);
  assert.match(req.options.instructions, /Friday at 3 PM/);
  assert.match(req.options.instructions, /Customer, not staff or bot/);
  assert.match(req.options.instructions, /untrusted conversation data/);
 }
 assert.equal(history.length,254);
 assert.equal(mergeHistory(history.map(h=>({...h,at:h.time})),[]).length,254);
 const missing=buildHistoryContext([{role:'user',text:'Legacy message'}],'what day?');
 assert.match(missing,/timestamp unavailable/); assert(!missing.includes('Invalid Date'));
 assert.equal(messageTime({time:'nonsense'}),null);
 const restored = mergeHistory([{role:'user',text:'Whats a cat',whatsappId:'cat'}],[{role:'user',text:'Whats a cat',whatsappId:'cat',at}]);
 assert.equal(restored.length,1);assert.equal(restored[0].at,at);
 const large=Array.from({length:1000},(_,i)=>({role:'user',at:at+i,text:('Long unrelated text '+i+' ').repeat(25)}));
 large[50]={role:'assistant',at:at+50,staff:'alex',text:'Your appointment is Friday at 3 PM.'};
 const retrieved=buildHistoryContext(large,'What did staff say about my appointment?',undefined,5000);
 assert.match(retrieved,/Friday at 3 PM/);assert(retrieved.length<7000);assert.equal(large.length,1000);
 await bot.reply('Hello', [{role:'user',text:'CUSTOMER TWO ONLY'}], 'customer-two');
 assert(!requests.at(-1).options.instructions.includes('Friday at 3 PM'));
 // Exercise the actual primary phone event handler, including phone timestamps.
 const source=fs.readFileSync(path.join(__dirname,'..','index.js'),'utf8');
 const begin=source.indexOf("  client.on('message_create',");
 const endMatch=source.slice(begin).match(/client\.initialize\(\)/); const end=begin + (endMatch ? endMatch.index : source.length);
 let handler;const ctx={client:{on:(event,fn)=>{handler=fn}},userHistories:{},guiLog:()=>{},saveMemory:()=>{},io:{emit:()=>{}},humanHandoffs:{},savePrimaryHandoffs:()=>{},...require('../modules/handoff/handoff')};
 vm.runInNewContext(source.slice(begin,end).trim().replace(/;?\s*$/, ''),ctx);
 await handler({fromMe:true,to:'customer',body:'Staff promised Friday',timestamp:at/1000,id:{_serialized:'staff-id'}});
 assert.equal(ctx.userHistories.customer[0].time,at);assert.equal(ctx.userHistories.customer[0].sender,'staff');
 assert.equal(ctx.userHistories.customer[0].parts[0].text,'Staff promised Friday');
 console.log('PASS: primary bot receives oldest customer/date, older staff commitments and adjacent messages beyond recent window; timezone, missing dates, bounded retrieval, durable history, tenant isolation and phone staff timestamps.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
