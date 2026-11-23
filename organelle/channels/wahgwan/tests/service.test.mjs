import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('health is public but bot state fails closed without sidecar authentication',async()=>{
 const dir=await mkdtemp(join(process.env.TMPDIR||tmpdir(),'wahgwan-test-'));
 let server;
 try{
  const {createService}=await import('../service.mjs');
  server=createService({stateDir:dir,tokenFile:join(dir,'missing.token')});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(base+'/health')).status,200);
  assert.equal((await fetch(base+'/bots')).status,503);
 }finally{if(server)await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
});

async function fixture(run){
 const dir=await mkdtemp(join(process.env.TMPDIR||tmpdir(),'wahgwan-test-'));
 const tokenFile=join(dir,'sidecar.token');await writeFile(tokenFile,'unit-test-token');
 const {createService}=await import('../service.mjs');const server=createService({stateDir:dir,tokenFile});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base=`http://127.0.0.1:${server.address().port}`;
 const call=async(path,method='GET',body,token='unit-test-token')=>{
  const r=await fetch(base+path,{method,headers:{'X-Hermes-Sidecar-Token':token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:r.status,data:await r.json()};
 };
 try{await run(call,dir);}finally{await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
}
test('authenticated operator creates and reads a durable bot; untrusted token and ids rejected',()=>fixture(async(call,dir)=>{
 assert.equal((await call('/bots','GET',undefined,'wrong')).status,401);
 assert.equal((await call('/bots','POST',{id:'../escape',label:'bad'})).status,400);
 assert.equal((await call('/bots','POST',{id:'burmonte',label:'Burmonte',playbook:'Approved baseline'})).status,201);
 const bot=await call('/bots/burmonte');assert.equal(bot.status,200);assert.equal(bot.data.config.label,'Burmonte');
 assert.equal((await call('/bots')).data.bots.length,1);
 assert.equal((await call('/bots','POST',{id:'burmonte',label:'Duplicate'})).status,409);
 const saved=JSON.parse(await readFile(join(dir,'bots/burmonte/bot.json'),'utf8'));assert.equal(saved.config.playbook,'Approved baseline');
 assert.ok((await readFile(join(dir,'audit.log'),'utf8')).includes('bot.create'));
}));

