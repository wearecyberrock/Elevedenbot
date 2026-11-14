import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {authorize,resolveCanonicalActor} from '../deployment/owner-gate.mjs';
const h={host:'elevedenbot.tech','x-original-method':'GET'};
const creator={id:'fixture-creator',username:'SHAKIRCREATOR',role:'developer',enabled:true};
const options={resolveActor:async()=>creator};
const cookie='__Host-assimilis_account=fixture-account';
async function backend(run){
 let status=200,body={user:creator},delay=0,requests=[];
 const server=http.createServer((req,res)=>{requests.push({headers:req.headers,url:req.url});const send=()=>{res.writeHead(status,{'Content-Type':'application/json','Location':'/must-not-follow'});res.end(typeof body==='string'?body:JSON.stringify(body));};if(delay)setTimeout(send,delay);else send();});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{await run({url:'http://127.0.0.1:'+server.address().port+'/v1/me',requests,set:(s,b,d=0)=>{status=s;body=b;delay=d;}});}
 finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
test('canonical enabled developer creator is allowed',async()=>assert.deepEqual(await authorize(h,options),{status:204,username:'SHAKIRCREATOR'}));
test('anonymous disabled missing enabled and non-creator roles are denied',async()=>{
 assert.equal((await authorize(h,{resolveActor:async()=>null})).status,401);
 for(const actor of [{...creator,role:'admin',instances:[]},{...creator,role:'client'},{...creator,role:'staff'},{...creator,role:'owner'},{...creator,enabled:false},{...creator,enabled:undefined},{...creator,enabled:'true'},{...creator,enabled:1},{...creator,username:'configured-owner'},{...creator,username:'shakircreator'},{...creator,username:'SHAKIRCREATOR '},{...creator,role:undefined}])assert.equal((await authorize(h,{resolveActor:async()=>actor})).status,403);
});
test('caller identity headers cannot establish or elevate an actor',async()=>{
 const spoof={...h,'x-assimilis-owner':'SHAKIRCREATOR','x-user-role':'developer','x-user-id':'fixture-creator'};
 assert.equal((await authorize(spoof,{resolveActor:async()=>null})).status,401);
 assert.equal((await authorize(spoof,{resolveActor:async()=>({...creator,role:'client'})})).status,403);
});
test('host origin and cross-site policies remain fail-closed',async()=>{
 for(const host of ['evil.example','elevedenbot.tech:443','ELEVEDENBOT.TECH','elevedenbot.tech.evil.example',undefined])assert.equal((await authorize({...h,host},options)).status,403);
 assert.equal((await authorize({...h,host:'www.elevedenbot.tech'},options)).status,204);
 assert.equal((await authorize({...h,host:'code.elevedenbot.tech'},options)).status,204);
 assert.equal((await authorize({...h,host:'code.elevedenbot.tech','x-original-method':'POST',origin:'https://code.elevedenbot.tech'},options)).status,204);
 assert.equal((await authorize({...h,host:'code.elevedenbot.tech','x-original-method':'POST',origin:'https://elevedenbot.tech'},options)).status,403);
 assert.equal((await authorize({...h,'sec-fetch-site':'cross-site','sec-fetch-mode':'navigate','sec-fetch-dest':'document'},options)).status,204);
 assert.equal((await authorize({...h,'sec-fetch-site':'cross-site','sec-fetch-mode':'cors'},options)).status,403);
 assert.equal((await authorize({...h,'x-original-method':'POST'},options)).status,403);
 assert.equal((await authorize({...h,'x-original-method':'POST',origin:'https://evil.example'},options)).status,403);
 assert.equal((await authorize({...h,'x-original-method':'POST',origin:'https://elevedenbot.tech'},options)).status,204);
 assert.equal((await authorize({...h,host:'www.elevedenbot.tech',origin:'https://elevedenbot.tech'},options)).status,403);
});
test('actual HTTP transport preserves canonical Host and forwards only the host-scoped account cookie',()=>backend(async b=>{
 assert.deepEqual(await resolveCanonicalActor({cookie:'assimilis_session=other; '+cookie+'; unrelated=x'},{url:b.url}),creator);
 assert.equal(b.requests.length,1);assert.equal(b.requests[0].headers.host,'elevedenbot.tech');assert.equal(b.requests[0].headers.cookie,cookie);assert.equal(b.requests[0].url,'/v1/me');
}));
test('creator cookie is preferred over a client account cookie in the same browser',()=>backend(async b=>{
 const creatorCookie='__Host-assimilis_creator=fixture-creator';
 assert.deepEqual(await resolveCanonicalActor({cookie:cookie+'; '+creatorCookie},{url:b.url}),creator);
 assert.equal(b.requests[0].headers.cookie,creatorCookie);assert.equal(b.requests[0].headers['x-assimilis-session'],'creator');
 await resolveCanonicalActor({cookie},{url:b.url});
 assert.equal(b.requests[1].headers.cookie,cookie);assert.equal(b.requests[1].headers['x-assimilis-session'],'account');
 assert.equal(await resolveCanonicalActor({cookie:creatorCookie+'; '+creatorCookie+'; '+cookie},{url:b.url}),null,'a duplicate creator cookie does not fall back');
 assert.equal(b.requests.length,2);
}));
test('missing legacy lookalike empty duplicate and malformed cookies make no upstream request',()=>backend(async b=>{
 for(const value of [undefined,'','assimilis_session=old','assimilis_account=old','not___Host-assimilis_account=x','__Host-assimilis_account=',cookie+'; '+cookie,'__Host-assimilis_account=x\r\nHeader: bad'])assert.equal(await resolveCanonicalActor({cookie:value},{url:b.url}),null);
 assert.equal(b.requests.length,0);
}));
test('actual upstream unauthorized redirects errors malformed and oversized bodies fail closed',()=>backend(async b=>{
 b.set(401,{});assert.equal(await resolveCanonicalActor({cookie},{url:b.url}),null);
 for(const status of [301,302,307,403,404,429,500,204]){b.set(status,{});await assert.rejects(resolveCanonicalActor({cookie},{url:b.url}));}
 b.set(200,'invalid JSON');await assert.rejects(resolveCanonicalActor({cookie},{url:b.url}));
 b.set(200,'x'.repeat(20000));await assert.rejects(resolveCanonicalActor({cookie},{url:b.url}));
 b.set(200,{});assert.equal(await resolveCanonicalActor({cookie},{url:b.url}),null);
}));
test('actual HTTP deadline cancels a stalled identity response',()=>backend(async b=>{
 b.set(200,{user:creator},80);await assert.rejects(resolveCanonicalActor({cookie},{url:b.url,timeout:20}));
}));
test('gate reports bounded denial reasons without logging session material',async()=>{
 const reasons=[];const o={...options,report:reason=>reasons.push(reason)};
 assert.equal((await authorize({...h,origin:'null'},o)).status,403);
 assert.equal((await authorize(h,{...o,resolveActor:async()=>({...creator,role:'client'})})).status,403);
 assert.equal((await authorize(h,{...o,resolveActor:async()=>null})).status,401);
 assert.deepEqual(reasons,['origin_denied','creator_required','sign_in_required']);
});
test('resolver failure returns unavailable not authorization',async()=>assert.equal((await authorize(h,{resolveActor:async()=>{throw Error('offline');}})).status,503));
