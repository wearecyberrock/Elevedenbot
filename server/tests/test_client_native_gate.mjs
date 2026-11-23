import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createBroker as createNativeBroker,resolveClientActor,requestPolicy} from '../deployment/client-native-gate.mjs';
// Protocol fixtures do not implement native authentication. The cookie fixture
// and real contained browser harness exercise the production bootstrap path.
const createBroker=options=>createNativeBroker({...options,bootstrapNativeSession:false});
const actor={id:'fixture-client-a',username:'Fixture A',role:'client',enabled:true};
const headers={Host:'elevedenbot.tech',Cookie:'__Host-assimilis_account=fixture-account',Origin:'https://elevedenbot.tech'};
test('canonical developers may mutate their runtime; other roles and forged role headers cannot',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-dev-authority-'));const socket=path.join(root,'worker.sock');let role='developer',dispatched=0;
 const worker=await listen(http.createServer((q,r)=>{dispatched++;r.end('own-runtime-change');}),socket);const broker=await listen(createBroker({resolveActor:async()=>({...actor,role}),ensureWorker:async()=>socket}));
 try{for(role of ['developer','admin','staff','client']){const status=await new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port:broker.address().port,path:'/api/GATEWAY/restart',method:'POST',headers:{...headers,'X-Assimilis-Role':'developer'}},r=>{r.resume();r.on('end',()=>resolve(r.statusCode));});q.on('error',reject);q.end('{}');});assert.equal(status,role==='developer'?200:403);}assert.equal(dispatched,1);}finally{await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
test('developer demoted during startup cannot dispatch a privileged mutation',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-dev-demote-'));const socket=path.join(root,'worker.sock');let role='developer',dispatched=0;
 const worker=await listen(http.createServer((q,r)=>{dispatched++;r.end();}),socket);const broker=await listen(createBroker({resolveActor:async()=>({...actor,role}),ensureWorker:async()=>{role='client';return socket;}}));
 try{const status=await new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port:broker.address().port,path:'/api/gateway/restart',method:'POST',headers},r=>{r.resume();r.on('end',()=>resolve(r.statusCode));});q.on('error',reject);q.end('{}');});assert.equal(status,403);assert.equal(dispatched,0);}finally{await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
test('every enabled non-creator role receives the same native worker interface',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-parity-'));const socket=path.join(root,'worker.sock');let role='client';
 const worker=await listen(http.createServer((q,r)=>r.end('same-native-dashboard')),socket);
 const broker=await listen(createBroker({resolveActor:async()=>({...actor,role}),ensureWorker:async()=>socket}));
 try{for(role of ['client','admin','staff','developer']){const r=await get(broker.address().port);assert.equal(r.status,200,role+' must receive the native dashboard');assert.equal(r.text,'same-native-dashboard');}}
 finally{await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
test('case-insensitive native platform routes cannot bypass non-creator command policy',()=>{
 for(const url of ['/API/UPDATE/apply','/api/%75pdate/restart','/api/GATEWAY/restart'])assert.equal(requestPolicy({method:'POST',url,headers}),403,url);
});
async function listen(s,address=0){await new Promise(r=>s.listen(address,typeof address==='number'?'127.0.0.1':undefined,r));return s;}
async function close(s){s.closeAllConnections?.();await new Promise(r=>s.close(r));}
async function get(port,url='/',extra={}){
 return new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port,path:url,headers:{...headers,...extra}},r=>{let text='';r.on('data',c=>text+=c);r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,text}));});q.on('error',reject);q.end();});
}
test('client identity resolver sends only canonical account cookie with explicit account selector',async()=>{
 let seen;
 const identity=await listen(http.createServer((q,r)=>{seen=q.headers;r.setHeader('Content-Type','application/json');r.end(JSON.stringify({user:actor}));}));
 try{
  const u='http://127.0.0.1:'+identity.address().port+'/v1/me';
  assert.deepEqual(await resolveClientActor({cookie:headers.Cookie+'; __Host-assimilis_creator=fixture-creator'}, {url:u}),actor);
  assert.equal(seen.cookie,headers.Cookie);assert.equal(seen.host,'elevedenbot.tech');assert.equal(seen['x-assimilis-session'],'account');
  for(const cookie of ['', '__Host-assimilis_creator=fixture-creator',headers.Cookie+'; '+headers.Cookie])assert.equal(await resolveClientActor({cookie},{url:u}),null);
 }finally{await close(identity);}
});
test('policy rejects client-asserted authority, foreign host/origin and protected platform changes',()=>{
 assert.equal(requestPolicy({method:'GET',url:'/',headers}),200);
 assert.equal(requestPolicy({method:'POST',url:'/api/chat',headers:{...headers,origin:undefined}}),403);
 assert.equal(requestPolicy({method:'GET',url:'/',headers:{host:'evil.invalid'}}),403);
 for(const url of ['/api/update/apply','/api/update/restart','/api/updates/apply'])assert.equal(requestPolicy({method:'POST',url,headers}),403);
});
test('broker selects workspace from trusted actor and strips upstream authority and cookies',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-gate-'));const socket=path.join(root,'worker.sock');let seen,selected;
 const worker=await listen(http.createServer((q,r)=>{seen={headers:q.headers,url:q.url};r.setHeader('Set-Cookie','untrusted=bad');r.end('native-ui-fixture');}),socket);
 const broker=await listen(createBroker({resolveActor:async()=>actor,ensureWorker:async id=>{selected=id;return socket;},recheckMs:100}));
 try{
  const r=await get(broker.address().port,'/static/index.js',{'X-Assimilis-Client':'forged','X-Forwarded-For':'forged','Remote-User':'owner'});
  assert.equal(r.status,200);assert.equal(r.text,'native-ui-fixture');assert.equal(selected,actor.id);
  assert.equal(seen.headers.cookie,undefined);assert.equal(seen.headers['remote-user'],undefined);assert.equal(seen.headers['x-forwarded-for'],undefined);
  assert.equal(seen.headers['x-assimilis-client'],actor.id);assert.equal(r.headers['set-cookie'],undefined);assert.equal(seen.url,'/static/index.js');
 }finally{await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
test('anonymous, disabled and unknown roles cannot start a client workspace',async()=>{
 let current=null,starts=0;const broker=await listen(createBroker({resolveActor:async()=>current,ensureWorker:async()=>{starts++;throw Error('must not start');}}));
 try{
  assert.equal((await get(broker.address().port,'/api/sessions')).status,401);
  for(current of [{...actor,enabled:false},{...actor,role:'unknown'},{...actor,enabled:1}])assert.equal((await get(broker.address().port,'/api/sessions')).status,403);
  assert.equal(starts,0);
 }finally{await close(broker);}
});
test('identity revoked during worker startup cannot dispatch an HTTP mutation',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-start-'));const socket=path.join(root,'worker.sock');let active=true,dispatched=0;
 const worker=await listen(http.createServer((q,r)=>{dispatched++;r.end('must not run');}),socket);
 const broker=await listen(createBroker({resolveActor:async()=>active?actor:null,ensureWorker:async()=>{active=false;return socket;},recheckMs:10000}));
 try{
  const result=await new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port:broker.address().port,path:'/api/chat',method:'POST',headers},r=>{r.resume();r.on('end',()=>resolve(r.statusCode));});q.on('error',reject);q.end('{}');});
  assert.equal(result,401);assert.equal(dispatched,0);
 }finally{await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
test('pending WebSocket handshake checks revocation before upgrade',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-ws-pending-'));const socket=path.join(root,'worker.sock');let active=true,checks=0,upstreamSocket;
 const worker=http.createServer();worker.on('upgrade',(q,s)=>{upstreamSocket=s;active=false;});await listen(worker,socket);
 const broker=await listen(createBroker({resolveActor:async()=>{checks++;return active?actor:null;},ensureWorker:async()=>socket,recheckMs:20,headerTimeoutMs:100}));
 try{
  await new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port:broker.address().port,path:'/ws',headers:{...headers,Connection:'Upgrade',Upgrade:'websocket'}});q.on('error',()=>resolve());q.on('close',resolve);q.end();setTimeout(()=>reject(Error('pending handshake survived revoked identity')),400).unref();});
  assert.ok(checks>1);
 }finally{upstreamSocket?.destroy();await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
test('native cookies remain server-owned and preserve browser CSRF across requests',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-cookie-'));const socket=path.join(root,'worker.sock');
 const worker=await listen(http.createServer((q,r)=>{
  const cookie='hermes_session=native-'+q.headers['x-assimilis-client'];
  if(q.url==='/api/auth/status'||q.method==='GET'){r.setHeader('Set-Cookie',[cookie+'; HttpOnly; Secure; Path=/','untrusted=ignored']);r.end('native UI');return;}
  r.statusCode=q.headers.cookie===cookie&&q.headers['x-hermes-csrf-token']==='fixture-csrf'?200:403;r.end('native write');
 }),socket);
 const broker=await listen(createNativeBroker({resolveActor:async h=>({...actor,id:String(h.cookie).includes('clientb')?'b':'a'}),ensureWorker:async()=>socket}));
 const port=broker.address().port;
 try{
  for(const suffix of ['clienta','clientb']){
   const h={...headers,Cookie:'__Host-assimilis_account='+suffix+'; hermes_session=browser-forged'};
   const initial=await get(port,'/',h);assert.equal(initial.status,200);assert.equal(initial.headers['set-cookie'],undefined);
   const status=await new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port,path:'/api/session/new',method:'POST',headers:{...h,'X-Hermes-CSRF-Token':'fixture-csrf'}},r=>{r.resume();r.on('end',()=>resolve(r.statusCode));});q.on('error',reject);q.end('{}');});
   assert.equal(status,200,'native writes must receive only their own server-owned session cookie');
  }
 }finally{await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
test('stalled HTTP response headers have a bounded deadline',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-deadline-'));const socket=path.join(root,'worker.sock');
 const worker=await listen(http.createServer(()=>{}),socket);
 const broker=await listen(createBroker({resolveActor:async()=>actor,ensureWorker:async()=>socket,headerTimeoutMs:40}));
 try{assert.equal((await get(broker.address().port,'/api/sessions')).status,504);}
 finally{await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
test('disconnect before WebSocket upgrade closes its pending upstream',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-disconnect-'));const socket=path.join(root,'worker.sock');let upstreamSocket,clientRequest;
 let gotUpgrade;const received=new Promise(r=>{gotUpgrade=r;});
 const worker=http.createServer();worker.on('upgrade',(q,s)=>{upstreamSocket=s;s.on('end',()=>s.destroy());s.resume();gotUpgrade();});await listen(worker,socket);
 const broker=await listen(createBroker({resolveActor:async()=>actor,ensureWorker:async()=>socket,headerTimeoutMs:1000}));
 try{
  clientRequest=http.request({host:'127.0.0.1',port:broker.address().port,path:'/ws',headers:{...headers,Connection:'Upgrade',Upgrade:'websocket'}});clientRequest.on('error',()=>{});clientRequest.end();
  await received;
  const closed=new Promise((resolve,reject)=>{upstreamSocket.on('close',resolve);setTimeout(()=>reject(Error('upstream remained open after client disconnect')),300).unref();});
  clientRequest.destroy();await closed;
 }finally{clientRequest?.destroy();upstreamSocket?.destroy();await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
test('overlapping principals select separate native workers despite foreign query claims',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-two-'));
 const sockets={a:path.join(root,'a.sock'),b:path.join(root,'b.sock')};
 const workers=await Promise.all(Object.entries(sockets).map(async([id,s])=>listen(http.createServer((q,r)=>r.end(id+' private session')),s)));
 const broker=await listen(createBroker({resolveActor:async h=>({...actor,id:h.cookie==='client-b'?'b':'a'}),ensureWorker:async id=>sockets[id]}));
 try{
  const [a,b]=await Promise.all([get(broker.address().port,'/api/sessions?principal=b',{Cookie:'client-a'}),get(broker.address().port,'/api/sessions?principal=a',{Cookie:'client-b'})]);
  assert.equal(a.text,'a private session');assert.equal(b.text,'b private session');
 }finally{await close(broker);await Promise.all(workers.map(close));await fs.rm(root,{recursive:true,force:true});}
});
test('real WebSocket upgrade uses the scoped worker and closes on revocation',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-ws-'));const socket=path.join(root,'worker.sock');let active=true,upstreamSocket;
 const worker=http.createServer();worker.on('upgrade',(req,s)=>{
  upstreamSocket=s;assert.equal(req.headers['x-assimilis-client'],actor.id);assert.equal(req.headers.cookie,undefined);
  const accept=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  s.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
  s.write(Buffer.from([0x81,2,79,75]));s.on('error',()=>{});
 });await listen(worker,socket);
 const broker=await listen(createBroker({resolveActor:async()=>active?actor:null,ensureWorker:async()=>socket,recheckMs:25}));
 try{
  await new Promise((resolve,reject)=>{
   const q=http.request({host:'127.0.0.1',port:broker.address().port,path:'/ws',headers:{...headers,Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':'ZmFrZS1maXh0dXJlLWtleQ=='}});
   q.on('upgrade',(r,s,head)=>{assert.equal(r.statusCode,101);const receive=c=>{assert.ok(c.includes(Buffer.from('OK')));active=false;};if(head.length)receive(head);else s.once('data',receive);s.on('close',resolve);s.on('error',()=>{});});
   q.on('response',r=>reject(Error('upgrade refused '+r.statusCode)));q.on('error',reject);q.end();setTimeout(()=>reject(Error('websocket survived revocation')),1500).unref();
  });
 }finally{upstreamSocket?.destroy();await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
test('active response is cut off when canonical client identity is revoked',async()=>{
 const root=await fs.mkdtemp(path.join(process.env.TMPDIR||os.tmpdir(),'native-stream-'));const socket=path.join(root,'worker.sock');let active=true;
 const worker=await listen(http.createServer((q,r)=>{r.writeHead(200,{'Content-Type':'text/event-stream'});const t=setInterval(()=>r.write('data: fixture\n\n'),10);r.on('close',()=>clearInterval(t));}),socket);
 const broker=await listen(createBroker({resolveActor:async()=>active?actor:null,ensureWorker:async()=>socket,recheckMs:25}));
 try{
  await new Promise((resolve,reject)=>{const q=http.request({host:'127.0.0.1',port:broker.address().port,headers},r=>{r.once('data',()=>{active=false;});r.on('close',resolve);r.on('error',()=>{});});q.on('error',reject);q.end();setTimeout(()=>reject(Error('stream survived revocation')),1500).unref();});
 }finally{await close(broker);await close(worker);await fs.rm(root,{recursive:true,force:true});}
});
