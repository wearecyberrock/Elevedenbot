import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {pathToFileURL} from 'node:url';
test('owner access gate denies anonymous, tenant, disabled, cross-origin and failed upstream',async()=>{
 const {authorize}=await import('../deployment/owner-gate.mjs');
 const h={host:'elevedenbot.tech','x-original-method':'GET'};
 const actor={username:'configured-owner',role:'admin',instances:[],enabled:true};
 const options={resolveActor:async()=>actor};
 assert.equal((await authorize(h,options)).status,204);
 assert.equal((await authorize({...h,'sec-fetch-site':'cross-site','sec-fetch-mode':'navigate','sec-fetch-dest':'document'},options)).status,204);
 assert.equal((await authorize({...h,'sec-fetch-site':'cross-site','sec-fetch-mode':'navigate','sec-fetch-dest':'document'},{resolveActor:async()=>null})).status,401);
 assert.equal((await authorize({...h,'sec-fetch-site':'cross-site','sec-fetch-mode':'cors'},options)).status,403);
 for(const a of [null,{...actor,role:'staff'},{...actor,instances:['*']},{...actor,role:'owner'},{...actor,enabled:false}]){
  assert.ok([401,403].includes((await authorize(h,{resolveActor:async()=>a})).status));
 }
 assert.equal((await authorize({...h,'x-original-method':'POST'},options)).status,403);
 assert.equal((await authorize({...h,'x-original-method':'POST',origin:'https://evil.example'},options)).status,403);
 assert.equal((await authorize({...h,'x-original-method':'POST',origin:'https://elevedenbot.tech'},options)).status,204);
 assert.equal((await authorize(h,{resolveActor:async()=>{throw Error('offline');}})).status,503);
});
