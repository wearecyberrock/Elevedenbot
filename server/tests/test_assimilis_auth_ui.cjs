'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root = path.resolve(__dirname, '../deployment');
const tests = [];
const test = (name, fn) => tests.push({name, fn});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let browser;
async function fixture({role='client', width=1280, anonymous=false, fail={}, user={}, invites=[], empty=[], delay={}}={}) {
  const page = await browser.newPage();
  await page.setViewport({width, height:800});
  const calls=[], errors=[], requests=[];
  let rows=invites.slice();
  await page.setRequestInterception(true);
  page.on('pageerror', () => errors.push('Browser script error'));
  page.on('request', async req => {
    const u=new URL(req.url()); requests.push(u.pathname);
    if(u.pathname.startsWith('/assimilis-api/v1/')) {
      const endpoint=u.pathname.slice('/assimilis-api/v1/'.length);
      const body=req.postData() ? JSON.parse(req.postData()) : null;
      calls.push({endpoint, method:req.method(), body, headers:req.headers()});
      let status=200, data={};
      if(fail[endpoint]) { status=fail[endpoint]; data={error:'Request could not be completed.'}; }
      else if(endpoint==='login') data={authenticated:true,session:role==='developer'&&user.is_creator!==false?'creator':'account'};
      else if(endpoint==='me') {status=anonymous?401:200; data={user:{username:'fixture-user',role,is_creator:role==='developer',tenant_id:role==='developer'||role==='admin'?null:'business-a',status:'active',...user}};}
      else if(endpoint==='invites' && req.method()==='GET') data={invites:rows};
      else if(endpoint==='invites' && req.method()==='POST') data={invite:{token:'fixture-'+'secret-once',id:'new-id',...body}};
      else if(endpoint.startsWith('invites/') && req.method()==='DELETE') rows=rows.filter(x=>x.id!==decodeURIComponent(endpoint.slice(8)));
      if(delay[req.method()+' '+endpoint]) await sleep(delay[req.method()+' '+endpoint]);
      await req.respond({status:empty.includes(endpoint)?204:status,contentType:'application/json',body:empty.includes(endpoint)?'':JSON.stringify(data)}).catch(()=>{}); return;
    }
    if(u.pathname.startsWith('/assimilis-brand/')){const f=path.join(root,'../static/brand',path.basename(u.pathname));if(fs.existsSync(f))return req.respond({status:200,contentType:f.endsWith('.js')?'application/javascript':f.endsWith('.svg')?'image/svg+xml':'image/png',body:fs.readFileSync(f)});}
    if(u.pathname==='/assimilis-shared-models.js')return req.respond({status:200,contentType:'application/javascript',body:fs.readFileSync(path.join(root,'../static/assimilis-shared-models.js'))});
    const match=u.pathname.match(/^\/assimilis-(login|account)(?:\.(js|css))?$/);
    if(match) {const ext=match[2]||'html',file=path.join(root,`${match[1]}.${ext}`); await req.respond({status:200,contentType:{html:'text/html',js:'application/javascript',css:'text/css'}[ext],body:fs.existsSync(file)?fs.readFileSync(file):'<!doctype html><title>Missing shell</title>'}); return;}
    await req.respond({status:200,contentType:'text/html',body:'<!doctype html><title>Fixture destination</title>'});
  });
  const open=async name=>page.goto(`https://fixture.test/assimilis-${name}`,{waitUntil:'networkidle0'});
  const wait=async fn=>page.waitForFunction(fn,{timeout:2500});
  const fill=async(selector,value)=>{await page.waitForSelector(selector,{timeout:2000}); await page.$eval(selector,(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));},value);};
  return {page,calls,errors,requests,open,wait,fill,close:()=>page.close()};
}
for (const session of ['creator','account']) test(`account portal binds ${session} for reads and sign-out`,async()=>{
 const f=await fixture({role:session==='creator'?'developer':'admin'});try{
 await f.page.goto(`https://fixture.test/assimilis-account?session=${session}`,{waitUntil:'networkidle0'});
 await f.wait(()=>!document.getElementById('account-panel').hidden);
 assert.equal(f.calls[0].headers['x-assimilis-session'],session);
 assert.equal(await f.page.$eval('#open-dashboard',e=>e.getAttribute('href')),session==='creator'?'/assimilis/':'/assimilis-client/');
 await f.page.click('#logout');await f.wait(()=>location.pathname==='/assimilis-login');
 assert.ok(f.calls.length>=2);
 for(const call of f.calls) assert.equal(call.headers['x-assimilis-session'],session,call.endpoint+' must not silently select another cookie');
 }finally{await f.close();}
});
for(const role of ['developer','admin','client','staff']) test(`sign in routes trusted ${role} only`,async()=>{
 const f=await fixture({role}); try {
 await f.open('login'); await f.fill('#username','fixture-user'); await f.fill('#password','fixture-password-123'); await f.page.click('#submit');
 await sleep(150); assert.equal(f.calls[0]?.endpoint,'login','must use the new session API');
 await f.wait(()=>location.pathname!=='/assimilis-login');
 assert.equal(new URL(f.page.url()).pathname,{developer:'/assimilis/'}[role]||'/assimilis-client/','every non-creator role opens the same native dashboard');
 assert.deepEqual(f.calls.slice(0,2).map(x=>x.endpoint),['login','me']);
 assert.deepEqual(f.calls[0].body,{username:'fixture-user',password:'fixture-password-123'});
 assert.equal(f.calls[1].headers['x-assimilis-session'],role==='developer'?'creator':'account','asks about the cookie just set');
 assert.match(f.calls[0].headers['content-type'],/application\/json/);
 assert(!f.requests.some(x=>x.includes('/static/favicon'))); assert.equal(f.errors.length,0);
 } finally {await f.close();}
});
test('non-creator developer signs into its own account workspace',async()=>{const f=await fixture({role:'developer',user:{is_creator:false}});try{await f.open('login');await f.fill('#username','fixture-dev');await f.fill('#password','fixture-password-123');await f.page.click('#submit');await f.wait(()=>location.pathname==='/assimilis-client/');assert.equal(f.calls[1].headers['x-assimilis-session'],'account');assert.equal(f.errors.length,0);}finally{await f.close();}});
test('invitation registration is redeemed only with full details then signs in',async()=>{
 const f=await fixture({width:320}); try {
 await f.open('login'); await f.page.click('#show-register');
 assert.equal(await f.page.$('#register select'),null,'registration must not choose authority');
 await f.fill('#invite-token','fixture-registration-key'); await sleep(100); assert.equal(f.calls.length,0,'key must not be prevalidated');
 await f.fill('#register-username','new-user'); await f.fill('#register-password','short');
 await f.page.click('#register-submit'); assert.equal(f.calls.length,0,'short passwords must not submit');
 await f.fill('#register-password','fixture-password-123'); await f.fill('#display-name','New user');
 await f.page.click('#register-submit'); await sleep(100); assert.equal(f.calls.length,0,'the privacy notice must be accepted first');
 await f.page.click('#accept-privacy'); await f.page.click('#register-submit'); await f.wait(()=>document.getElementById('registration-status').textContent.includes('Account created'));
 assert.deepEqual(f.calls[0].body,{token:'fixture-registration-key',username:'new-user',password:'fixture-password-123',accept_privacy:true,display_name:'New user'});
 assert.equal(f.calls[0].endpoint,'register'); assert.equal(await f.page.$eval('#invite-token',e=>e.value),'');
 assert.equal(await f.page.$eval('#username',e=>e.value),'new-user');
 await f.fill('#password','fixture-password-123'); await f.page.click('#submit'); await f.wait(()=>location.pathname==='/assimilis-client/');
 assert.equal(f.errors.length,0);
 }finally{await f.close();}
});
test('invite link prefills registration and clears the key from the address bar',async()=>{
 const f=await fixture(); try {
 await f.page.goto('https://fixture.test/assimilis-login#invite=fixture-link-key',{waitUntil:'networkidle0'});
 assert.equal(await f.page.$eval('#register-panel',e=>e.hidden),false);
 assert.equal(await f.page.$eval('#invite-token',e=>e.value),'fixture-link-key');
 assert.equal(await f.page.evaluate(()=>location.href),'https://fixture.test/assimilis-login');
 assert.equal(f.calls.length,0,'key must not be prevalidated');
 }finally{await f.close();}
});
test('registration and sign-in errors are accessible text without redirect',async()=>{
 const f=await fixture({fail:{login:401,register:400}}); try {
 await f.open('login'); await f.fill('#username','fixture-user'); await f.fill('#password','wrong'); await f.page.click('#submit');
 await f.wait(()=>document.getElementById('error').textContent.length>0); assert.equal(new URL(f.page.url()).pathname,'/assimilis-login');
 await f.page.click('#show-register'); await f.fill('#invite-token','invalid-key'); await f.fill('#register-username','new-user'); await f.fill('#register-password','fixture-password-123');
 await f.page.click('#accept-privacy'); await f.page.click('#register-submit'); await f.wait(()=>document.getElementById('register-error').textContent.length>0);
 assert.equal(await f.page.$eval('#register-submit',e=>e.disabled),false); assert.equal(f.errors.length,0);
 }finally{await f.close();}
});
for(const role of ['developer','admin','client','staff','unknown']) test(`account shell scopes ${role} from me`,async()=>{
 const f=await fixture({role,user:{username:'<img src=x onerror=alert(1)>'}}); try {
 await f.open('account'); await f.wait(()=>!document.getElementById('account-panel').hidden);
 assert.equal(await f.page.$eval('#account-username',e=>e.textContent),'<img src=x onerror=alert(1)>');
 assert.equal(await f.page.$eval('#account-status',e=>e.textContent),'active');
 assert.equal(await f.page.$('#account-username img'),null);
 assert.equal(await f.page.$eval('#creator-panel',e=>e.hidden),role!=='developer');
 assert.equal(await f.page.$eval('#team-panel',e=>e.hidden),role!=='client','only business owners see their team panel');
 assert.equal(await f.page.$$eval('a[href="/assimilis/"]',es=>es.filter(e=>e.getClientRects().length).length),role==='developer'?1:0);
 assert.match(await f.page.$eval('#runtime-status',e=>e.textContent),role==='developer'?/full server\/root authority/i:/own private sandbox/i);
 assert.equal(await f.page.$eval('#open-dashboard',e=>e.getAttribute('href')),'/assimilis-client/');
 assert.equal(await f.page.$('#open-classic'),null,'the classic workspace link is gone');
 assert.equal(f.calls[0].endpoint,'me'); assert.equal(f.errors.length,0);
 await f.page.click('#logout'); await f.wait(()=>location.pathname==='/assimilis-login');
 const call=f.calls.find(x=>x.endpoint==='logout'); assert.equal(call.method,'POST'); assert.deepEqual(call.body,{});
 }finally{await f.close();}
});
test('anonymous account redirects to sign in',async()=>{
 const f=await fixture({anonymous:true}); try{await f.open('account');await f.wait(()=>location.pathname==='/assimilis-login');assert.equal(f.calls[0].endpoint,'me');}finally{await f.close();}
});
test('account verification and logout failures stay honest',async()=>{
 const f=await fixture({fail:{me:503}});try{await f.open('account');await f.wait(()=>document.getElementById('account-error').textContent.length>0);assert.equal(await f.page.$eval('#account-panel',e=>e.hidden),true);assert.equal(await f.page.$eval('#creator-panel',e=>e.hidden),true);}finally{await f.close();}
 const g=await fixture({fail:{logout:503}});try{await g.open('account');await g.page.click('#logout');await g.wait(()=>document.getElementById('account-error').textContent.length>0);assert.equal(new URL(g.page.url()).pathname,'/assimilis-account');assert.equal(await g.page.$eval('#logout',e=>e.disabled),false);}finally{await g.close();}
});
for(const role of ['admin','client','staff']) test(`creator issues ${role} invitation and clears one-time key`,async()=>{
 const f=await fixture({role:'developer',width:320,invites:[{id:'old-id',role:'staff',tenant_id:'<b>business-a</b>',expires_at:'2099-01-01',status:'active'}]}); try{
 await f.open('account'); await f.page.waitForSelector('#invite-role',{timeout:2000});
 await f.page.select('#invite-role',role); if(role!=='admin') await f.fill('#invite-tenant','business-a');
 await f.page.select('#invite-ttl','86400'); await f.page.click('#issue-invite');
 await f.wait(()=>document.getElementById('token-dialog').open);
 const issued=f.calls.find(x=>x.endpoint==='invites'&&x.method==='POST');
 assert.deepEqual(issued.body,{role,...(role==='admin'?{}:{tenant_id:'business-a'}),ttl_seconds:86400});
 assert.equal(await f.page.$eval('#issued-token',e=>e.value.length>0),true);
 assert.equal(await f.page.evaluate(()=>Object.keys(localStorage).length+Object.keys(sessionStorage).length),0);
 assert.equal(new URL(f.page.url()).search,'');
 await f.page.click('#copy-token'); await f.wait(()=>document.getElementById('copy-status').textContent.length>0);
 await f.page.keyboard.press('Escape'); assert.equal(await f.page.$eval('#issued-token',e=>e.value),'');
 assert.equal(await f.page.$('#invite-list b'),null,'server strings must be text');
 await f.page.click('#invite-list button'); await f.wait(()=>document.getElementById('invite-list').textContent.includes('No invitations'));
 assert(f.calls.some(x=>x.endpoint==='invites/old-id'&&x.method==='DELETE'));
 await f.page.click('#issue-invite'); await f.wait(()=>document.getElementById('token-dialog').open);
 await f.page.click('#close-token'); assert.equal(await f.page.$eval('#issued-token',e=>e.value),'');
 assert.equal(f.errors.length,0);
 }finally{await f.close();}
});
test('creator invitation API failures do not claim success',async()=>{
 const f=await fixture({role:'developer',fail:{invites:403}});try{
 await f.open('account'); await f.wait(()=>document.getElementById('invite-error').textContent.length>0);
 await f.page.select('#invite-role','admin'); await f.page.click('#issue-invite');await sleep(100);
 assert.equal(await f.page.$eval('#token-dialog',e=>e.open),false);assert.equal(await f.page.$eval('#issue-invite',e=>e.disabled),false);
 }finally{await f.close();}
});
for (const width of [1280,390,320]) for (const shell of ['login','account']) test(`${shell} accessible layout at ${width}px`,async()=>{
 const f=await fixture({role:'developer',width});try{
 await f.open(shell);
 if(shell==='login'){await f.page.click('#show-register');}
 const audit=await f.page.evaluate(()=>{
  const visible=e=>e.getClientRects().length>0;
  return {overflow:document.documentElement.scrollWidth>innerWidth,unlabelled:[...document.querySelectorAll('input,select')].filter(visible).filter(e=>!e.labels?.length).length,smallTargets:[...document.querySelectorAll('button,input,select')].filter(visible).filter(e=>(e.type==='checkbox'&&e.closest('label')?e.closest('label'):e).getBoundingClientRect().height<44).length,attribution:document.querySelector('footer').textContent};
 });
 assert.equal(audit.overflow,false);assert.equal(audit.unlabelled,0);assert.equal(audit.smallTargets,0);assert.match(audit.attribution,/Assimilis by Agentsar/);
 if(shell==='login'){await f.page.click('#show-signin');await f.page.keyboard.press('Tab');assert.equal(await f.page.evaluate(()=>document.activeElement.id),'show-forgot');await f.page.keyboard.press('Tab');assert.equal(await f.page.evaluate(()=>document.activeElement.id),'password');}
 if(process.env.AUTH_UI_SCREENSHOTS){const out=path.join(process.env.TMPDIR||'/root/.hermes/cache/scratch',`assimilis-${shell}-${width}.png`);await f.page.screenshot({path:out,fullPage:true});console.log(`SCREENSHOT ${out}`);}
 assert.equal(f.errors.length,0);
 }finally{await f.close();}
});
test('sign in ignores untrusted browser role and return URL',async()=>{
 const f=await fixture({role:'staff'});try{
 await f.page.goto('https://fixture.test/assimilis-login?return=https://example.invalid/&role=developer',{waitUntil:'networkidle0'});
 await f.page.evaluate(()=>{localStorage.setItem('role','developer');});
 await f.fill('#username','fixture-user');await f.fill('#password','fixture-password-123');await f.page.click('#submit');await f.wait(()=>location.pathname==='/assimilis-client/');
 assert.equal(new URL(f.page.url()).origin,'https://fixture.test');assert.notEqual(new URL(f.page.url()).pathname,'/assimilis/');
 }finally{await f.close();}
});
test('successful empty logout and revoke responses are accepted',async()=>{
 const f=await fixture({role:'developer',empty:['logout','invites/old-id'],invites:[{id:'old-id',role:'client'}]});try{
 await f.open('account');await f.page.click('#invite-list button');await f.wait(()=>document.getElementById('invite-list').textContent.includes('No invitations'));
 await f.page.click('#logout');await f.wait(()=>location.pathname==='/assimilis-login');
 }finally{await f.close();}
});
test('logout clears keys and fences a pending invitation response',async()=>{
 const f=await fixture({role:'developer',fail:{logout:503},delay:{'POST invites':300}});try{
 await f.open('account');await f.page.select('#invite-role','admin');await f.page.click('#issue-invite');await f.page.click('#logout');await sleep(450);
 assert.equal(await f.page.$eval('#issued-token',e=>e.value.length),0,'pending key must not reappear after sign out');
 assert.equal(await f.page.$eval('#token-dialog',e=>e.open),false);
 }finally{await f.close();}
 const g=await fixture({role:'developer',fail:{logout:503}});try{
 await g.open('account');await g.page.select('#invite-role','admin');await g.page.click('#issue-invite');await g.wait(()=>document.getElementById('token-dialog').open);
 await g.page.evaluate(()=>document.getElementById('logout').click());await sleep(100);assert.equal(await g.page.$eval('#issued-token',e=>e.value.length),0);
 }finally{await g.close();}
});
test('blank optional display name is omitted for server-side username fallback',async()=>{
 const f=await fixture();try{
 await f.open('login');await f.page.click('#show-register');await f.fill('#invite-token','fixture-registration-key');await f.fill('#register-username','new-user');await f.fill('#register-password','fixture-password-123');await f.page.click('#accept-privacy');await f.page.click('#register-submit');await f.wait(()=>document.getElementById('registration-status').textContent.includes('Account created'));
 await sleep(150);const call=f.calls.find(x=>x.endpoint==='register');assert.ok(call);assert.equal(Object.hasOwn(call.body,'display_name'),false);
 }finally{await f.close();}
});
test('failed verification after login cannot route to owner workspace',async()=>{
 const f=await fixture({role:'developer',fail:{me:503}});try{
 await f.open('login');await f.fill('#username','fixture-user');await f.fill('#password','fixture-password-123');await f.page.click('#submit');await f.wait(()=>document.getElementById('error').textContent.length>0);
 assert.equal(new URL(f.page.url()).pathname,'/assimilis-login');
 }finally{await f.close();}
});
(async()=>{browser=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,TMPDIR:process.env.TMPDIR||'/root/.hermes/cache/scratch'}});let failures=0;try{for(const t of tests){try{await t.fn();console.log(`PASS ${t.name}`);}catch(e){failures++;console.log(`FAIL ${t.name}: ${e.message.split('\n')[0]}`);}}}finally{await browser.close();}console.log(`${tests.length-failures}/${tests.length} passed; ${failures} failed`);process.exitCode=failures?1:0;})();

test('a business owner invites staff for their own business only',async()=>{
 const f=await fixture({role:'client',user:{tenant_id:'business-a'}}); try{
 await f.open('account'); await f.page.waitForSelector('#team-panel:not([hidden])',{timeout:2000});
 await f.page.click('#issue-team-invite'); await f.wait(()=>document.getElementById('token-dialog').open);
 const issued=f.calls.find(x=>x.endpoint==='invites'&&x.method==='POST');
 assert.deepEqual(issued.body,{role:'staff',tenant_id:'business-a',ttl_seconds:86400});
 assert.equal(await f.page.$eval('#issued-token',e=>e.value),'fixture-secret-once');
 await f.page.click('#close-token'); assert.equal(await f.page.$eval('#issued-token',e=>e.value),'');
 }finally{await f.close();}
});

test('privacy page names the Google Limited Use policy and loads with no script',async()=>{
 const html=fs.readFileSync(path.join(root,'privacy.html'),'utf8');
 assert.match(html,/Google API Services User Data Policy/);assert.match(html,/Limited Use/);
 assert.doesNotMatch(html,/<script/i,'a static page: no script');
 assert.doesNotMatch(html,/@[a-z0-9-]+\.[a-z]/i,'no personal email published without asking');
});
