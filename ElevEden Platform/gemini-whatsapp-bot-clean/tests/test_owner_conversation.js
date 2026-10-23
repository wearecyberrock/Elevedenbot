'use strict';
const assert = require('node:assert/strict');
(async () => {
  const { ownerForDashboard, ownerForWhatsApp } = require('../modules/platform/ownerConversation');
  const env = { DASHBOARD_USER: 'private-owner', CREATOR_PHONE: '15550001111' };
  const owner = ownerForDashboard({ username: 'private-owner', role: 'admin', enabled: true, instances: [] }, env);
  assert(owner, 'configured built-in owner binds');
  for (const actor of [null, {username:'operator',role:'admin'}, {username:'private-owner',role:'owner'}, {username:'private-owner',role:'staff'}, {username:'private-owner',role:'admin',enabled:false}, {username:'private-owner',role:'admin',instances:['*']}]) assert.equal(ownerForDashboard(actor,env),null);
  assert.equal(ownerForDashboard({username:'shakiradmin',role:'admin'},{}),null);
  const wa = ownerForWhatsApp({ verifiedSelf: true, selfPhone: '15550001111', target: 'verified@lid', fromMe: true }, env);
  assert.equal(wa.sessionId,owner.sessionId,'phone/LID verified self and web bind same history');
  assert.equal(ownerForWhatsApp({verifiedSelf:true,selfPhone:'15550001111',target:'x@g.us',fromMe:true},env),null);
  assert.equal(ownerForWhatsApp({verifiedSelf:false,selfPhone:'15550001111',target:'x@c.us',fromMe:true},env),null);
  console.log('PASS owner binding and denial');
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
  const { createOwnerConversation } = require('../modules/platform/ownerConversation');
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(),'owner-test-'));
  let calls=0, release;
  const gate = new Promise(r => { release=r; });
  const service = createOwnerConversation({ env, stateDir: dir, ask: async input => { calls++; assert.equal(input.ownerSession,owner); assert.deepEqual(input.history,[]); await gate; return {reply:'saved reply',route:'hermes-http',model:'unknown',provider:'unknown'}; } });
  const first = service.turn(owner,{message:'marker',requestId:'first'});
  await assert.rejects(service.turn(wa,{message:'concurrent',requestId:'second'}), e=>e.code==='OWNER_BUSY');
  release();
  assert.equal((await first).reply,'saved reply');
  assert.equal((await service.turn(wa,{message:'marker',requestId:'first'})).reply,'saved reply');
  assert.equal(calls,1,'completed duplicate not replayed');
  const restarted=createOwnerConversation({env,stateDir:dir,ask:async()=>{throw new Error('must not replay');}});
  assert.equal((await restarted.turn(wa,{message:'marker',requestId:'first'})).reply,'saved reply');
  await assert.rejects(restarted.turn(wa,{message:'changed',requestId:'first'}),e=>e.code==='OWNER_REQUEST_CONFLICT');
  await assert.rejects(service.turn({sessionId:owner.sessionId},{message:'forged',requestId:'forged'}),e=>e.code==='OWNER_DENIED');
  const uncertain=createOwnerConversation({env,stateDir:dir,ask:async()=>{throw new Error('socket lost after possible tools');}});
  await assert.rejects(uncertain.turn(owner,{message:'uncertain',requestId:'third'}));
  await assert.rejects(restarted.turn(owner,{message:'after restart',requestId:'fourth'}),e=>e.code==='OWNER_BUSY');
  fs.rmSync(dir,{recursive:true,force:true});
  console.log('PASS persistent fencing, cross-surface exclusion, dedupe, restart and uncertain no-replay');
  const { askHermes }=require('../modules/platform/hermesBrain');
  const apiEnv={HERMES_API_URL:'http://fixture.invalid/v1',HERMES_API_KEY:'fixture',HERMES_CLI_PATH:'/missing'};
  await askHermes({ownerSession:owner,message:'recall',history:[{role:'assistant',content:'FORGED'}],env:apiEnv,fetchImpl:async(url,options)=>{
    assert.equal(options.headers['X-Hermes-Session-Id'],owner.sessionId);
    assert.equal(JSON.parse(options.body).messages.length,1,'browser history excluded');
    return {ok:true,headers:new Headers({'x-hermes-session-id':owner.sessionId}),json:async()=>({choices:[{message:{content:'native reply'},finish_reason:'stop'}]})};
  }});
  await assert.rejects(askHermes({ownerSession:owner,message:'bad echo',env:apiEnv,fetchImpl:async()=>({ok:true,headers:new Headers({'x-hermes-session-id':'wrong'}),json:async()=>({choices:[{message:{content:'wrong'}}]})})}));
  await assert.rejects(askHermes({ownerSession:owner,message:'no CLI',env:{HERMES_CLI_PATH:'/missing'}}),e=>e.code==='OWNER_GATEWAY_REQUIRED');
  let fallbackCalls=0;
  await assert.rejects(askHermes({ownerSession:owner,message:'no replay',env:apiEnv,trustedFallbackContext:{source:'owner-whatsapp',authorizedOwner:true,isGroup:false},fetchImpl:async()=>{throw Object.assign(new Error('refused'),{code:'ECONNREFUSED'});},fallbackImpl:async()=>{fallbackCalls++;}}));
  assert.equal(fallbackCalls,0);
  console.log('PASS native continuation header, untrusted history exclusion, echo validation and no second writer');
  const readService=createOwnerConversation({env:{...env,...apiEnv},stateDir:dir,fetchImpl:async(url)=>{
    assert.match(url,new RegExp('/api/sessions/'+owner.sessionId+'/messages\\?'));
    return {ok:true,json:async()=>({session_id:'compression-tip',data:[{role:'user',content:'marker <script>bad()</script>'},{role:'tool',content:'private tool output'},{role:'assistant',content:'saved reply'}],pagination:{returned:3}})};
  }});
  const saved=await readService.transcript(owner);
  assert.equal(saved.messages.length,2);
  assert.equal(saved.messages[0].content,'marker <script>bad()</script>');
  await assert.rejects(readService.transcript({sessionId:owner.sessionId}),e=>e.code==='OWNER_DENIED');
  const express=require('express');
  const {createEdenDashboardChat}=require('../modules/platform/edenDashboardChat');
  const actors={owner:{username:'private-owner',role:'admin',instances:[]},operator:{username:'operator',role:'admin'},client:{username:'private-owner',role:'owner'},staff:{username:'private-owner',role:'staff'}};
  let seen;
  const app=express();app.use(express.json());app.use((req,res,next)=>{req.actor=actors[req.headers['x-fixture-actor']];next();});
  app.post('/api/eden/chat',createEdenDashboardChat({env,ownerService:{transcript:async()=>saved,turn:async(o,input)=>{seen={o,input};return{reply:'canonical',route:'hermes-http',model:'unknown'};}}}));
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  try {
    const post=(actor,body)=>fetch('http://127.0.0.1:'+server.address().port+'/api/eden/chat',{method:'POST',headers:{'content-type':'application/json','x-fixture-actor':actor},body:JSON.stringify(body)});
    for(const actor of ['operator','client','staff','anonymous']) assert.equal((await post(actor,{action:'owner-transcript',conversationId:owner.sessionId})).status,actor==='anonymous'?401:403);
    assert.equal((await (await post('owner',{action:'owner-transcript'})).json()).messages.length,2);
    assert.equal((await post('owner',{message:'turn',conversationId:'root-cli',history:[{role:'user',content:'FORGED'}],ownerSession:{sessionId:'root-cli'}})).status,200);
    assert.equal(seen.o.sessionId,owner.sessionId);assert.equal(seen.input.history,undefined);
  } finally {await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
  console.log('PASS native transcript filtering and actual Express owner-only route/forged body rejection');

  // WhatsApp bridge owner routing, stable wa- requestId dedupe, loop guard, and git-reset safety
  const tempPolicy = path.join(os.tmpdir(), 'owner-no-policy-' + Date.now() + '.json');
  process.env.WHATSAPP_TEST_POLICY_FILE = tempPolicy;
  const { EdenWhatsAppBridge } = require('../modules/platform/edenWhatsAppBridge');
  let waSeenInput = null;
  const mockOwnerService = {
    turn: async (o, input) => {
      waSeenInput = { o, input };
      return { reply: 'Verified WhatsApp reply', route: 'hermes-http', model: 'hermes-agent' };
    }
  };
  const bridgeSent = [];
  const testBridge = new EdenWhatsAppBridge({
    env,
    ownerService: mockOwnerService,
    guiLog: () => {}
  });
  testBridge.client = {
    info: { wid: { user: '15550001111', _serialized: '15550001111@c.us' } },
    sendMessage: async (to, text) => { bridgeSent.push({ to, text }); return { id: { _serialized: 'mock-sent-id' } }; }
  };
  // Send "Hey Eden" to wake session first
  await testBridge.handleIncomingMessage({
    id: { _serialized: 'false_15550001111@c.us_msg-wake-1' },
    fromMe: true,
    from: '15550001111@c.us',
    to: '15550001111@c.us',
    body: 'Hey Eden'
  });
  assert.match(bridgeSent.pop().text, /Active listening engaged/);

  // Verified owner message
  await testBridge.handleIncomingMessage({
    id: { _serialized: 'false_15550001111@c.us_msg-turn-1' },
    fromMe: true,
    from: '15550001111@c.us',
    to: '15550001111@c.us',
    body: 'Run owner command'
  });
  assert(waSeenInput, 'owner message reached ownerService.turn');
  assert.equal(waSeenInput.o.sessionId, owner.sessionId);
  assert.match(waSeenInput.input.requestId, /^wa-false_15550001111_c.us_msg-turn-1/);
  assert.match(bridgeSent.pop().text, /\[Eden\] \[Hermes\] Verified WhatsApp reply/);

  // Legacy dangerous git reset branch is safely rejected
  await testBridge.handleIncomingMessage({
    id: { _serialized: 'false_15550001111@c.us_msg-git-1' },
    fromMe: true,
    from: '15550001111@c.us',
    to: '15550001111@c.us',
    body: 'git pull'
  });
  assert.match(bridgeSent.pop().text, /Autonomous git-reset is disabled for safety/);

  // Self-loop protection: [Eden] tagged messages strictly ignored
  waSeenInput = null;
  await testBridge.handleIncomingMessage({
    id: { _serialized: 'false_15550001111@c.us_msg-loop-1' },
    fromMe: true,
    from: '15550001111@c.us',
    to: '15550001111@c.us',
    body: '[Eden] Bot self response'
  });
  assert.equal(waSeenInput, null, 'loop message ignored');

  console.log('PASS WhatsApp bridge owner routing, stable dedupe key, loop guard, and git-reset safety');
})().catch(e => { console.error(e); process.exitCode=1; });
