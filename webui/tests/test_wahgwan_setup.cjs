'use strict';
// Actual temporary WSGI stores/vault/manager and loopback HTTP provider. No live auth.
const {test,before,after,afterEach}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const fs=require('node:fs');
const http=require('node:https');
const fetch=(url,options={})=>new Promise((resolve,reject)=>{assert.equal(new URL(url).hostname,'127.0.0.1');const headers={...options.headers,...(options.body?{'Content-Length':Buffer.byteLength(options.body)}:{})};const r=http.request(url,{...options,headers,rejectUnauthorized:false},res=>{let raw='';res.on('data',b=>raw+=b);res.on('end',()=>resolve({status:res.statusCode,json:async()=>JSON.parse(raw)}));});r.on('error',reject);r.end(options.body);});
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
let processFixture,browser,info;
const pages=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
before(async()=>{
 processFixture=spawn('/usr/bin/python3',['-B',__dirname+'/wahgwan_setup_fixture.py'],{env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'},stdio:['ignore','pipe','pipe']});
 let errors='';processFixture.stderr.on('data',b=>errors+=b);
 info=await new Promise((resolve,reject)=>{const lines=readline.createInterface({input:processFixture.stdout});lines.once('line',line=>{resolve(JSON.parse(line));lines.close();});processFixture.once('exit',code=>reject(Error('Fixture exited '+code+': '+errors)));});
 browser=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--ignore-certificate-errors']});
});
afterEach(async()=>{const errors=pages.flatMap(p=>p.fixtureErrors);for(const p of pages.splice(0)) await p.close();await control({disabled:false,delay:0,provider_failure:false});assert.deepEqual(errors,[]);});
after(async()=>{if(browser)await browser.close();if(processFixture){const exited=new Promise(r=>processFixture.once('exit',r));processFixture.kill('SIGTERM');await exited;}});
async function control(body){const r=await fetch(info.origin+'/__fixture/control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,200);}
async function page(user='alice'){
 const p=await browser.newPage();pages.push(p);p.setDefaultTimeout(5000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.fixtureErrors=errors;
 await p.goto(info.origin+'/__fixture/login'+(user==='bob'?'?bob':''));await p.goto(info.origin+'/wahgwan');
 await p.waitForFunction(()=>document.body.dataset.ready==='true');return p;
}
async function select(p,id){await p.select('#account-select',id);await p.waitForFunction(()=>document.querySelector('#connection-status')?.dataset.loaded==='true');await p.click('#private-setup summary');}
async function fillCloud(p){for(const [id,value]of Object.entries({'access-token':'SYNTHETIC_ACCESS_ONLY','phone-number-id':'12345','graph-version':'v23.0','app-secret':'SYNTHETIC_APP_ONLY','verify-token':'SYNTHETIC_VERIFY_ONLY'})){await p.$eval('#'+id,(e,v)=>{e.value=v;},value);}}
async function save(p){await fillCloud(p);await p.click('#save-credentials');await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('Saved configuration'));}

// Delay delivery, not execution: every held response comes from the real WSGI
// backend. Barriers let writes/readbacks finish before an older GET is consumed.
async function holdResponse(p,action,method='GET'){
 await p.evaluate(({action,method})=>{
  if(!window.fixtureOriginalFetch)window.fixtureOriginalFetch=window.fetch.bind(window);
  const key=method+':'+action;
  window.fixtureHolds ||= {};
  let release;const gate=new Promise(resolve=>release=resolve);
  window.fixtureHolds[key]={release,gate,held:false,returned:false,armed:true};
  window.fetch=async(url,options={})=>{
   const item=window.fixtureHolds[(options.method||'GET')+':'+String(url).split('/').pop()];
   const hold=item?.armed;if(hold)item.armed=false;
   const response=await window.fixtureOriginalFetch(url,options);
   if(hold){await response.clone().text();item.held=true;await item.gate;item.returned=true;}
   return response;
  };
 },{action,method});
}
async function waitHeld(p,action,method='GET'){
 await p.waitForFunction(key=>window.fixtureHolds?.[key]?.held,{},method+':'+action);
}
async function releaseResponse(p,action,method='GET'){
 await p.evaluate(key=>window.fixtureHolds[key].release(),method+':'+action);
 await p.waitForFunction(key=>window.fixtureHolds[key].returned,{},method+':'+action);
 // Drain fetch/JSON continuations and a paint before inspecting visible state.
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
async function backendConfigured(p){return p.evaluate(async id=>(await(await fetch('/assimilis-api/v1/wahgwan/accounts/'+id+'/connection')).json()).connection.configured,info.cloud);}

test('same-account stale disconnected response cannot overwrite saved configuration',async()=>{
 const p=await page();
 await p.evaluate(async id=>{const r=await fetch('/assimilis-api/v1/wahgwan/accounts/'+id+'/disconnect',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok)throw Error('fixture reset failed');},info.cloud);
 await holdResponse(p,'connection');await p.select('#account-select',info.cloud);await waitHeld(p,'connection');
 await p.click('#private-setup summary');await save(p);
 await releaseResponse(p,'connection');
 assert.match(await p.$eval('#connection-status',e=>e.textContent),/Saved configuration/);
 assert.equal(await p.$eval('#verify-connection',e=>e.disabled),false);
 assert.equal(await backendConfigured(p),true);
 await p.click('#disconnect-connection');await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('Local credentials removed'));
});

test('same-account stale configured refresh cannot overwrite local disconnect',async()=>{
 const p=await page();await select(p,info.cloud);await save(p);
 await holdResponse(p,'connection');await p.click('#refresh-connection');await waitHeld(p,'connection');
 await p.click('#disconnect-connection');await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('Local credentials removed'));
 await releaseResponse(p,'connection');
 assert.match(await p.$eval('#connection-status',e=>e.textContent),/Local credentials removed/);
 assert.equal(await p.$eval('#verify-connection',e=>e.disabled),true);
 assert.equal(await backendConfigured(p),false);
 // Explicit refresh still recovers canonical status; no automatic write retry.
 await p.click('#refresh-connection');await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('No saved configuration'));
});

test('same-account refresh cannot unlock controls while verification is pending',async()=>{
 const p=await page();await select(p,info.cloud);await save(p);
 await holdResponse(p,'connection');await p.click('#refresh-connection');await waitHeld(p,'connection');
 await holdResponse(p,'verify','POST');await p.click('#verify-connection');await waitHeld(p,'verify','POST');
 await releaseResponse(p,'connection');
 assert.equal(await p.$$eval('#connection-setup button',es=>es.every(e=>e.disabled)),true,'old refresh must not release mutation-owned controls');
 assert.doesNotMatch(await p.$eval('#connection-status',e=>e.textContent),/Account identity verified/);
 const before=await(await fetch(info.origin+'/__fixture/counts')).json();
 await p.click('#verify-connection');await p.click('#refresh-connection');
 assert.deepEqual(await(await fetch(info.origin+'/__fixture/counts')).json(),before);
 await releaseResponse(p,'verify','POST');
 await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('Account identity verified'));
 assert.equal(await p.$$eval('#connection-setup button',es=>es.every(e=>!e.disabled)),true);
 await p.click('#disconnect-connection');await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('Local credentials removed'));
});

test('same-account stale unavailable refresh cannot overwrite a successful save or disable controls',async()=>{
 const p=await page();await select(p,info.cloud);
 await control({disabled:true});await holdResponse(p,'connection');await p.click('#refresh-connection');await waitHeld(p,'connection');
 await control({disabled:false});await save(p);await releaseResponse(p,'connection');
 assert.match(await p.$eval('#connection-status',e=>e.textContent),/Saved configuration/);
 assert.equal(await p.$eval('#save-credentials',e=>e.disabled),false);
 assert.equal(await p.$eval('#verify-connection',e=>e.disabled),false);
 assert.equal(await backendConfigured(p),true);
 await p.click('#disconnect-connection');await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('Local credentials removed'));
});

test('Cloud private setup saves safe metadata, explicitly verifies identity and locally disconnects',async()=>{
 const p=await page();await select(p,info.cloud);
 assert.match(await p.$eval('#connection-status',e=>e.textContent),/No saved configuration/);
 assert.equal(await p.$$eval('#connection-setup input[type=password]',es=>es.length),3);
 await save(p);
 assert.equal(await p.$$eval('#connection-setup input[type=password]',es=>es.every(e=>!e.value)),true);
 assert.match(await p.$eval('#connection-status',e=>e.textContent),/not verified/i);
 assert.doesNotMatch(await p.$eval('#connection-setup',e=>e.textContent),/SYNTHETIC_ACCESS_ONLY/);
 assert.equal(await p.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('SYNTHETIC')),false);
 await p.click('#verify-connection');await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('Account identity verified'));
 assert.match(await p.$eval('#connection-status',e=>e.textContent),/not listening|No active messaging/i);
 await p.click('#disconnect-connection');await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('Local credentials removed'));
 assert.match(await p.$eval('#connection-status',e=>e.textContent),/not provider revocation/);
 assert.equal(await p.$eval('#verify-connection',e=>e.disabled),true,'local removal must disable verification until another saved configuration');
 assert.deepEqual(p.fixtureErrors,[]);
});
test('unavailable backend and provider failure never claim setup success or automatically retry',async()=>{
 const p=await page();await control({disabled:true});await select(p,info.cloud);
 assert.match(await p.$eval('#connection-status',e=>e.textContent),/unavailable/);
 assert.equal(await p.$eval('#save-credentials',e=>e.disabled),true);
 await control({disabled:false});await p.click('#refresh-connection');
 await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('No saved configuration'));
 assert.equal(await p.$eval('#save-credentials',e=>e.disabled),false);
 await save(p);await control({provider_failure:true});
 const before=await (await fetch(info.origin+'/__fixture/counts')).json();
 await fillCloud(p);await p.click('#verify-connection');await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('No automatic retry'));
 assert.equal(await p.$$eval('#connection-setup input[type=password]',es=>es.every(e=>!e.value)),true);
 assert.doesNotMatch(await p.$eval('#connection-status',e=>e.textContent),/identity verified/);
 const after=await (await fetch(info.origin+'/__fixture/counts')).json();assert.equal(after.cloud-before.cloud,1);
});
test('foreign accounts are absent and cannot configure; stale verification cannot repaint switched account or logout',async()=>{
 const p=await page();
 assert.equal(await p.$$eval('#account-select option',(es,id)=>es.some(e=>e.value===id),info.foreign),false);
 const denied=await p.evaluate(async id=>{const r=await fetch('/assimilis-api/v1/wahgwan/accounts/'+id+'/credentials',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential:{access_token:'SYNTHETIC_ACCESS_ONLY',phone_number_id:'12345',graph_version:'v23.0'}})});return r.status;},info.foreign);assert.equal(denied,404);
 await select(p,info.cloud);await save(p);await fillCloud(p);await control({delay:.5});await p.click('#verify-connection');
 await p.select('#account-select',info.mail);await sleep(700);
 assert.doesNotMatch(await p.$eval('#connection-status',e=>e.textContent),/identity verified/);
 assert.equal(await p.$('#access-token'),null);
 await select(p,info.cloud);await p.click('#verify-connection');await p.click('#logout');await p.waitForFunction(()=>location.pathname==='/assimilis-login');await sleep(700);
 assert.equal(await p.$('#connection-setup'),null);
});
test('Strict-cookie cross-site callback lands without cookie, scrubs query and exchanges once using fresh same-origin auth',async()=>{
 const p=await page();
 await select(p,info.mail);
 let authorization;
 // Synthetic Google landing only: no request ever reaches Google.
 await p.setRequestInterception(true);
 p.on('request',r=>{if(new URL(r.url()).origin===info.origin)return r.continue();if(r.isNavigationRequest()&&new URL(r.url()).origin==='https://accounts.google.com'){authorization=r.url();const target=info.origin+'/wahgwan-oauth-callback?code=synthetic-code&state='+new URL(authorization).searchParams.get('state');return r.respond({status:200,contentType:'text/html',body:'<title>Synthetic authorization landing</title><a id="return-to-app" href="'+target+'">Return to first-party setup</a>'});}return r.abort();});
 await Promise.all([p.waitForNavigation(),p.click('#start-oauth')]);
 assert.equal(new URL(authorization).origin,'https://accounts.google.com');
 const landings=await (await fetch(info.origin+'/__fixture/counts')).json();
 await Promise.all([p.waitForNavigation(),p.click('#return-to-app')]);
 await p.waitForFunction(()=>document.querySelector('#callback-status')?.textContent.includes('Account identity verified'));
 assert.equal(new URL(p.url()).search,'');
 assert.equal(await p.evaluate(()=>sessionStorage.getItem('wahgwan.oauth.context')),null);
 assert.doesNotMatch(await p.$eval('body',e=>e.innerText),/synthetic-code|SYNTHETIC|state=/);
 const before=await (await fetch(info.origin+'/__fixture/counts')).json();
 assert.equal(before.landing_without_cookie,landings.landing_without_cookie+1,'Strict cookie must not be needed for the cross-site landing document');
 assert.equal(before.landing_with_cookie,landings.landing_with_cookie);
 await p.reload();await p.waitForFunction(()=>document.querySelector('#callback-status').textContent.includes('Restart'));
 const after=await (await fetch(info.origin+'/__fixture/counts')).json();assert.equal(after.exchange,before.exchange);
});
test('callback missing context, changed login, forged state and anonymous login fail closed without exposing auth data',async()=>{
 const p=await page();
 const counts=async()=>await (await fetch(info.origin+'/__fixture/counts')).json();const before=await counts();
 for(const mode of ['missing','changed','forged','anonymous']){
  await p.goto(info.origin+'/__fixture/login');
  const script=await p.evaluateOnNewDocument(({mode,info})=>{sessionStorage.removeItem('wahgwan.oauth.context');if(mode!=='missing')sessionStorage.setItem('wahgwan.oauth.context',JSON.stringify({principal_id:info.principal,account_id:info.mail}));},{mode,info});
  if(mode==='changed')await p.goto(info.origin+'/__fixture/login?bob');
  if(mode==='anonymous')await p.deleteCookie({name:'assimilis_session',url:info.origin});
  await p.goto(info.origin+'/wahgwan-oauth-callback?code=synthetic-code&state='+('A'.repeat(43)));
  await p.waitForFunction(()=>document.querySelector('#callback-status')?.textContent.includes('Restart'));
  assert.equal(new URL(p.url()).search,'');assert.equal(await p.evaluate(()=>sessionStorage.length),0);
  await p.removeScriptToEvaluateOnNewDocument(script.identifier);
 }
 assert.equal((await counts()).exchange,before.exchange);
});

test('bot context change cancels setup request but keeps private setup usable and clears secrets',async()=>{
 const p=await page();await select(p,info.cloud);await save(p);await control({delay:.5});
 await p.click('#verify-connection');await p.select('#bot-select',await p.$eval('#bot-select option:last-child',e=>e.value));
 await sleep(700);await control({delay:0});
 // A cancelled operation must neither repaint success nor leave a permanently busy form.
 assert.doesNotMatch(await p.$eval('#connection-status',e=>e.textContent),/identity verified/);
 await fillCloud(p);await p.click('#save-credentials');
 await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('Saved configuration'));
 assert.equal(await p.$$eval('#connection-setup input[type=password]',es=>es.every(e=>!e.value)),true);
 await fillCloud(p);await p.select('#account-select',info.mail);
 assert.equal(await p.$('#access-token'),null);
 await p.evaluate(()=>sessionStorage.setItem('wahgwan.oauth.context',JSON.stringify({principal_id:'synthetic',account_id:'synthetic'})));
 await p.click('#logout');await p.waitForFunction(()=>location.pathname==='/assimilis-login');
 assert.equal(await p.evaluate(()=>sessionStorage.getItem('wahgwan.oauth.context')),null);
});

test('Gmail authorization refuses tampered targets without navigation or context persistence',async()=>{
 for(const target of ['https://evil.example/o/oauth2/v2/auth','https://accounts.google.com.evil.example/o/oauth2/v2/auth','https://accounts.google.com/redirect','https://accounts.google.com/o/oauth2/v2/auth?redirect_uri=https%3A%2F%2Fevil.example%2Fwahgwan-oauth-callback']){
  const p=await page();await select(p,info.mail);await p.setRequestInterception(true);
  p.on('request',r=>{const u=new URL(r.url());if(u.origin!==info.origin)return r.abort();if(u.pathname.endsWith('/oauth/start'))return r.respond({status:200,contentType:'application/json',body:JSON.stringify({oauth:{authorization_url:target,expires_at:Math.floor(Date.now()/1000)+60}})});return r.continue();});
  await p.click('#start-oauth');await p.waitForFunction(()=>document.querySelector('#connection-status').textContent.includes('Restart setup'));
  assert.equal(new URL(p.url()).pathname,'/wahgwan');assert.equal(await p.evaluate(()=>sessionStorage.getItem('wahgwan.oauth.context')),null);
 }
});

for(const width of [1440,320])test(`private setup ${width}px has labelled masked inputs and reachable save action`,async()=>{
 const p=await page();await p.setViewport({width,height:900});await select(p,info.cloud);
 assert.equal(await p.$$eval('#cloud-credentials input',es=>es.every(e=>e.labels.length>0)),true);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await p.$eval('#save-credentials',e=>e.scrollIntoView({block:'center'}));
 assert.equal(await p.$eval('#save-credentials',e=>{const r=e.getBoundingClientRect();return r.width>0&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;}),true);
 if(process.env.WAHGWAN_SCREENSHOT_DIR){fs.mkdirSync(process.env.WAHGWAN_SCREENSHOT_DIR,{recursive:true});const path=process.env.WAHGWAN_SCREENSHOT_DIR+`/wahgwan-setup-${width}.png`;await p.screenshot({path,fullPage:true});console.log('Screenshot: '+path);}
});
