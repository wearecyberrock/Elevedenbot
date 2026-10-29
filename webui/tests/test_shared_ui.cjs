const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const SCRIPT=__dirname+'/../static/assimilis-shared-models.js';
async function page(){const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});return browser;}
test('shared password flow preserves draft, selects explicit custom provider and never exposes keys',async()=>{
 const browser=await page();
 try{const p=await browser.newPage();await p.setViewport({width:390,height:700});let granted=false;const calls=[];
 await p.setRequestInterception(true);p.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/assimilis-shared-api/')){calls.push({path:u.pathname,headers:r.headers(),body:r.postData()});if(u.pathname.endsWith('/unlock'))granted=true;return r.respond({status:200,contentType:'application/json',body:JSON.stringify({configured:true,enabled:true,granted,models:['fixture/model'],daily_limit_usd:5,used_micros:0,remaining_micros:5000000,is_creator:false,subscription_daily_limit:20,subscription_requests_used:0})});}return r.respond({status:200,contentType:'text/html',body:'<!doctype html><html><body><textarea id="msg">Unsent private draft</textarea><div><div><button id="composerModelChip">Model</button><select id="modelSelect"></select></div></div><script>document.getElementById("modelSelect").onchange=()=>{window.picked=document.getElementById("modelSelect").value};</script></body></html>'});});
 await p.goto('https://shared.test/assimilis-client/');await p.addScriptTag({path:SCRIPT});await p.click('#asSharedChatButton');await p.waitForSelector('#assimilisSharedModels input[type=password]');await p.type('#assimilisSharedModels input[type=password]','Disposable-fixture-password');await p.click('#assimilisSharedModels button[type=submit]');await p.waitForFunction(()=>document.querySelector('#assimilisSharedModels').textContent.includes('Unlocked.'));await p.evaluate(()=>[...document.querySelectorAll('#assimilisSharedModels button')].find(x=>x.textContent==='Use in current chat').click());
 assert.equal(await p.$eval('#msg',n=>n.value),'Unsent private draft');assert.equal(await p.evaluate(()=>window.picked),'@custom:creator-shared:fixture/model');assert.equal(calls.find(x=>x.path.endsWith('/unlock')).headers['x-assimilis-session'],'account');assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal(await p.$('#assimilisSharedModels'),null);
 }finally{await browser.close();}
});
test('creator panel lists both paid-API and subscription models with a separate request cap',async()=>{
 const browser=await page();
 try{const p=await browser.newPage();await p.setViewport({width:520,height:900});
 await p.setRequestInterception(true);p.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/assimilis-shared-api/'))return r.respond({status:200,contentType:'application/json',body:JSON.stringify({configured:true,enabled:true,granted:false,is_creator:true,api_configured:true,models:[],available_models:['paid/api-model'],available_subscriptions:['oauth/openai-codex/gpt-6.1-sol'],subscription_daily_limit:20,subscription_requests_used:0,remaining_micros:5000000})});return r.respond({status:200,contentType:'text/html',body:'<!doctype html><html><body><div id="onboardingNotice"></div><div><button id="composerModelChip">M</button><select id="modelSelect"></select></div></body></html>'});});
 await p.goto('https://shared.test/assimilis/');await p.addScriptTag({path:SCRIPT});await p.evaluate(()=>window.AssimilisSharedModels.open());
 await p.waitForSelector('#assimilisSharedModels select[multiple]');
 const values=await p.$$eval('#assimilisSharedModels select[multiple] option',os=>os.map(o=>o.value));
 assert.ok(values.includes('paid/api-model'));assert.ok(values.includes('oauth/openai-codex/gpt-6.1-sol'));
 const groups=await p.$$eval('#assimilisSharedModels optgroup',gs=>gs.map(g=>g.label));assert.ok(groups.some(g=>/Subscription/i.test(g)));
 const cap=await p.$eval('#assimilisSharedModels input[type=number]',e=>e.value);assert.equal(cap,'20');
 const text=await p.$eval('#assimilisSharedModels',n=>n.innerText);assert.ok(/plan quota|usage consumes/i.test(text),'must disclose subscription quota use');
 const configure=[];p.on('request',r=>{if(new URL(r.url()).pathname.endsWith('/configure'))configure.push({body:JSON.parse(r.postData()),headers:r.headers()});});
 await p.type('input[type=password]','Disposable-fixture-password');await p.select('select[multiple]','paid/api-model','oauth/openai-codex/gpt-6.1-sol');await p.$eval('input[type=number]',e=>e.value='7');await p.click('button[type=submit]');await new Promise(r=>setTimeout(r,150));
 assert.equal(configure.length,1,await p.$eval('#assimilisSharedModels',e=>e.innerText));assert.equal(configure[0].headers['x-assimilis-session'],'creator');assert.deepEqual(configure[0].body.models,['paid/api-model','oauth/openai-codex/gpt-6.1-sol']);assert.equal(configure[0].body.subscription_daily_limit,7);assert.equal(configure[0].body.enabled,true);assert.equal(await p.$eval('input[type=password]',e=>e.value),'');
 }finally{await browser.close();}
});
