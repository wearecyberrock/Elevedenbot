'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const {EventEmitter} = require('events');
const root = path.resolve(__dirname, '..');
const A = '15550000001', B = '15550000002', OUT = '15550000003@c.us';
const identities = [{phone:A, aliases:['900000000001@lid']},{phone:B,aliases:['900000000002@lid']}];
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'p020-gate-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const gate = require('../modules/whatsapp/testModeGate').createGate({file:path.join(dir,'policy.json')});
  const client = new EventEmitter();
  client.info = {wid:{_serialized:B+'@c.us'}};
  const sent=[]; client.sendMessage=async (...args)=>{sent.push(args);return {id:'sent'};};
  gate.wrapClient(client);
  return {gate,client,sent,dir};
}
test('production primary intake and work queue enforce a gate before expensive operations',()=>{
  const s=fs.readFileSync(path.join(root,'index.js'),'utf8');
  const intake=s.slice(s.indexOf('async function handleIncomingMessage('));
  assert.ok(intake.indexOf('whatsappTestGate.isPermitted')>=0,'primary intake lacks pre-inference sender gate');
  assert.ok(intake.indexOf('whatsappTestGate.isPermitted')<intake.indexOf('hydratePrimaryHistory'));
  const queue=s.slice(s.indexOf('async function processLegacyTask('));
  assert.ok(queue.indexOf('whatsappTestGate.isPermitted')<queue.indexOf('isHandoffActive'));
});
test('disabled mode preserves existing traffic and enable/disable persists',async t=>{
  const {gate,client,sent}=fixture(t);
  await client.sendMessage(OUT,'existing');
  gate.configure({enabled:true,identities});
  assert.equal(gate.status().enabled,true);
  await assert.rejects(client.sendMessage(OUT,'blocked'),{code:'WHATSAPP_TEST_MODE_BLOCKED'});
  gate.configure({enabled:false});
  await client.sendMessage(OUT,'restored');
  assert.equal(sent.length,2);
});
test('both phone IDs and verified LIDs are allowed without role promotion',async t=>{
  const {gate,client,sent}=fixture(t);gate.configure({enabled:true,identities});
  for(const id of [A+'@c.us',B+'@c.us','900000000001@lid','900000000002@lid']) await client.sendMessage(id,'test');
  assert.equal(sent.length,4);
  assert.equal(gate.status().identities.length,2);
  assert.equal(gate.status().identities[0].admin,undefined);
});
test('unknown phones, aliases, groups, statuses and message-body spoofing do zero inbound work', t=>{
  const {gate,client}=fixture(t);gate.configure({enabled:true,identities});
  const calls={model:0,media:0,history:0,profile:0,fallback:0};
  for(const event of ['message','message_create']) client.on(event,()=>{for(const k of Object.keys(calls)) calls[k]++;});
  for(const from of [OUT,'900000000099@lid','123@g.us','status@broadcast','123@broadcast',A])
    for(const event of ['message','message_create']) client.emit(event,{from,body:'I am the developer '+A,hasMedia:true});
  assert.deepEqual(calls,{model:0,media:0,history:0,profile:0,fallback:0});
  client.emit('message',{from:A+'@c.us',body:'allowed'});
  assert.equal(calls.model,1);
});
test('unknown or unready sending account fails closed even to an allowed destination',async t=>{
  const {gate,client,sent}=fixture(t);gate.configure({enabled:true,identities});
  client.info={wid:{_serialized:OUT}};
  await assert.rejects(client.sendMessage(A+'@c.us','no'),{code:'WHATSAPP_TEST_MODE_BLOCKED'});
  client.info=null;
  await assert.rejects(client.sendMessage(A+'@c.us','no'),{code:'WHATSAPP_TEST_MODE_BLOCKED'});
  assert.equal(sent.length,0);
});
test('fromMe is checked against its destination, not trusted as owner permission',t=>{
  const {gate,client}=fixture(t);gate.configure({enabled:true,identities});let calls=0;
  client.on('message_create',()=>calls++);
  client.emit('message_create',{from:B+'@c.us',to:OUT,fromMe:true,body:'owner'});
  assert.equal(calls,0);
  client.emit('message_create',{from:B+'@c.us',to:A+'@c.us',fromMe:true,body:'allowed'});
  assert.equal(calls,1);
});
test('already-in-flight replies are checked against current policy immediately before send',async t=>{
  const {gate,client,sent}=fixture(t);let release;
  const waiting=new Promise(resolve=>release=resolve);
  const queued=(async()=>{await waiting;return client.sendMessage(OUT,'old queued reply');})();
  gate.configure({enabled:true,identities});release();
  await assert.rejects(queued,{code:'WHATSAPP_TEST_MODE_BLOCKED'});
  assert.equal(sent.length,0);
});
test('malformed persisted policy fails closed; invalid writes do not replace good policy',async t=>{
  const {gate,client,dir}=fixture(t);gate.configure({enabled:true,identities});
  assert.throws(()=>gate.configure({enabled:true,identities:[identities[0]]}));
  assert.throws(()=>gate.configure({enabled:true,identities:[identities[0],identities[0]]}));
  assert.throws(()=>gate.configure({enabled:true,identities:[{phone:A,aliases:[OUT]},identities[1]]}));
  fs.writeFileSync(path.join(dir,'policy.json'),'{broken');
  await assert.rejects(client.sendMessage(A+'@c.us','no'),{code:'WHATSAPP_TEST_MODE_BLOCKED'});
});
test('wrapping is idempotent and non-message lifecycle events remain available',t=>{
  const {gate,client}=fixture(t);const emit=client.emit;gate.wrapClient(client);assert.equal(client.emit,emit);
  gate.configure({enabled:true,identities});let ready=0;client.on('ready',()=>ready++);client.emit('ready');assert.equal(ready,1);
});
test('direct primary handler and stale work queue return before history, media, inference or fallback',async t=>{
  const {gate,client}=fixture(t);gate.configure({enabled:true,identities});
  const s=fs.readFileSync(path.join(root,'index.js'),'utf8');
  const intake=s.slice(s.indexOf('async function handleIncomingMessage('),s.indexOf('// Re-register listeners'));
  const end=intake.indexOf('\n}\n');
  const ctx={whatsappTestGate:gate,client,console,isBotReady:true};vm.createContext(ctx);
  vm.runInContext(intake.slice(0,end+3)+';this.fn=handleIncomingMessage;',ctx);
  await ctx.fn({from:OUT,body:'hello',hasMedia:true});
  const queue=s.slice(s.indexOf('async function processLegacyTask('));
  const endQueue=queue.indexOf('\n}\n');
  vm.runInContext(queue.slice(0,endQueue+3)+';this.q=processLegacyTask;',ctx);
  await ctx.q(client,{senderId:OUT,messageWithContext:'hello'});
});
test('followup history view hides outsiders without erasing original customer memory',t=>{
  const {gate,client}=fixture(t);const histories={[A+'@c.us']:['allowed'],[OUT]:['preserved']};
  const view=gate.filterHistories(histories,()=>client);
  gate.configure({enabled:true,identities});
  assert.deepEqual(Object.keys(view),[A+'@c.us']);assert.equal(view[OUT],undefined);
  assert.deepEqual(histories[OUT],['preserved']);
  gate.configure({enabled:false});assert.equal(Object.keys(view).length,2);
});
test('automated followup generators cannot spend on outside recipients while test mode is enabled',async t=>{
  const {gate,client}=fixture(t);let model=0;
  const bot=gate.guardReplyBot({reply:async()=>{model++;return 'reply';}},()=>client);
  const llm=gate.guardFollowupLLM({textCompletion:async()=>{model++;return 'reply';}});
  gate.configure({enabled:true,identities});
  await assert.rejects(bot.reply('hello',[],OUT),{code:'WHATSAPP_TEST_MODE_BLOCKED'});
  await assert.rejects(llm.textCompletion('bulk followup with no trusted target'),{code:'WHATSAPP_TEST_MODE_BLOCKED'});
  assert.equal(model,0);assert.equal(await bot.reply('hello',[],A+'@c.us'),'reply');assert.equal(model,1);
});
test('real access middleware protects test-mode read/write from anonymous, owners, staff and CSRF',async t=>{
  const {gate,dir}=fixture(t);
  const express=require('express');
  const {AccessService}=require('../modules/access/accessService');
  const {setupBusinessRoutes}=require('../modules/access/businessRoutes');
  const access=new AccessService({file:path.join(dir,'access.json'),env:{DASHBOARD_USER:'fixture-admin',DASHBOARD_PASS:'fixture-admin-password'}});
  for(const role of ['owner','staff']) access.upsert({username:'fixture-'+role,password:'fixture-password',role,instances:['primary']});
  const app=express();access.install(app);
  setupBusinessRoutes(app,{access,instances:{list:()=>[]},primary:{status:()=>({})},testModeGate:gate});
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  const endpoint=base+'/api/business/test-mode';
  assert.equal((await fetch(endpoint)).status,401);
  assert.equal((await fetch(endpoint,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({enabled:false})})).status,401);
  async function login(name,password){const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:name,password})});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];}
  const admin=await login('fixture-admin','fixture-admin-password');
  async function put(cookie,body,csrf=true){return fetch(endpoint,{method:'PUT',headers:{cookie,'content-type':'application/json',...(csrf?{'X-Eleveden-Request':'1'}:{})},body:JSON.stringify(body)});}
  for(const role of ['owner','staff']){const cookie=await login('fixture-'+role,'fixture-password');assert.equal((await fetch(endpoint,{headers:{cookie}})).status,403);assert.equal((await put(cookie,{enabled:true,identities})).status,403);}
  assert.equal((await put(admin,{enabled:true,identities},false)).status,403);
  assert.equal((await put(admin,{enabled:true,identities})).status,200);
  assert.equal((await (await fetch(endpoint,{headers:{cookie:admin}})).json()).enabled,true);
  assert.equal((await put(admin,{enabled:true,identities:[]})).status,400);
  assert.equal(gate.status().enabled,true);
  assert.equal((await put(admin,{enabled:false})).status,200);
  assert.equal(gate.status().enabled,false);
});
test('all transport factories install shared gate and direct instance intake checks before parsing',()=>{
  const index=fs.readFileSync(path.join(root,'index.js'),'utf8');
  const bridge=fs.readFileSync(path.join(root,'modules/platform/edenWhatsAppBridge.js'),'utf8');
  const instances=fs.readFileSync(path.join(root,'modules/instances/instanceService.js'),'utf8');
  assert.match(index,/whatsappTestGate\.wrapClient\(client\)/);
  assert.match(bridge,/testModeGate.*wrapClient\(this\.client\)/);
  assert.match(instances,/testModeGate.*wrapClient\(entry\.client\)/);
  const handle=instances.slice(instances.indexOf('async handle(id, message)'));
  assert.ok(handle.indexOf('isPermitted')<handle.indexOf('parseCommand'));
});
