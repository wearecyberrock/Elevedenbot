'use strict';
// Live chat for a linked phone: real Application, HubStore and LinkService; no network.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
let fixture,browser,info;
before(async()=>{
 fixture=spawn('/usr/bin/python3',['-B',__dirname+'/wahgwan_live_fixture.py'],{env:process.env,stdio:['ignore','pipe','inherit']});
 info=await new Promise((resolve,reject)=>{readline.createInterface({input:fixture.stdout}).once('line',line=>resolve(JSON.parse(line)));fixture.once('exit',code=>reject(Error('fixture exit '+code)));});
 browser=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--ignore-certificate-errors']});
});
after(async()=>{if(browser)await browser.close();if(fixture){const exit=new Promise(r=>fixture.once('exit',r));fixture.kill('SIGTERM');await exit;}});
async function post(path,body){const p=await browser.newPage();await p.goto(info.origin+'/__fixture/login');const result=await p.evaluate(async(path,body)=>(await fetch(path,{method:'POST',body:JSON.stringify(body)})).status,path,body);await p.close();return result;}
async function state(){const p=await browser.newPage();await p.goto(info.origin+'/__fixture/login');const data=await p.evaluate(async()=>(await fetch('/__fixture/state')).json());await p.close();return data;}
async function page(width=1440,height=900){
 const context=await browser.createBrowserContext();const p=await context.newPage();p.setDefaultTimeout(6000);await p.setViewport({width,height});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.errors=errors;
 await p.goto(info.origin+'/__fixture/login');await p.goto(info.origin+'/wahgwan');
 await p.waitForFunction(()=>document.body.dataset.ready==='true');
 await p.click('#nav [data-view=inbox]');
 await p.select('#account-select',info.account);
 await p.waitForFunction(()=>document.body.dataset.live==='true'&&document.querySelectorAll('#conversation-list .chat-row').length>=2);
 return p;
}
const open=(p,name)=>p.evaluate(name=>[...document.querySelectorAll('#conversation-list .chat-row')].find(b=>b.textContent.includes(name)).click(),name);
const bubbles=p=>p.$$eval('#messages .message',es=>es.map(e=>({origin:e.dataset.origin,text:e.querySelector('p').textContent})));

test('chat list shows customers by name with previews, and a chat reads both sides',async()=>{
 const p=await page();
 const rows=await p.$$eval('#conversation-list .chat-row',es=>es.map(e=>e.querySelector('.title').textContent+' | '+e.querySelector('.preview').textContent+' | '+e.querySelector('.badges').textContent));
 assert.deepEqual(rows,['Keisha | AI: Hi! How can we help? | ','Andre | AI: Answer 13 from the AI | Hunt']);
 await open(p,'Andre');await p.waitForFunction(()=>document.querySelectorAll('#messages .message').length===28);
 const all=await bubbles(p);
 assert.deepEqual(all.slice(-2),[{origin:'inbound',text:'Question 13 about the mentorship'},{origin:'ai',text:'Answer 13 from the AI'}]);
 assert.equal(await p.$eval('#thread-context',e=>e.textContent),'+18765550000 · Jamaica');
 assert.equal(await p.$eval('#messages .message:last-child .tick',e=>e.getAttribute('aria-label')),'sent');
 assert.equal(await p.$eval('#messages',e=>Math.abs(e.scrollHeight-e.scrollTop-e.clientHeight)<4),true,'opens at the newest message');
 assert.deepEqual(p.errors,[]);
 await p.close();
});

test('new messages appear without reloading and never yank a reader who scrolled up',async()=>{
 const p=await page();
 await open(p,'Andre');await p.waitForFunction(()=>document.querySelectorAll('#messages .message').length>=28);
 await p.$eval('#messages',e=>{e.scrollTop=0;});
 assert.equal(await post('/__fixture/inbound',{number:'+18765550000',text:'Are you still there?'}),200);
 await p.waitForFunction(()=>[...document.querySelectorAll('#messages .message p')].some(e=>e.textContent==='Are you still there?'),{timeout:8000});
 assert.equal(await p.$eval('#messages',e=>e.scrollTop),0,'stays where the reader is');
 await p.waitForSelector('#new-messages');await p.click('#new-messages');
 assert.equal(await p.$eval('#messages',e=>Math.abs(e.scrollHeight-e.scrollTop-e.clientHeight)<4),true);
 await p.close();
});

test('owner reply pauses AI, shows as You, and AI can be switched back on',async()=>{
 const p=await page();
 await open(p,'Keisha');await p.waitForSelector('#live-text');
 assert.match(await p.$eval('#live-ai',e=>e.textContent),/AI on/);
 await p.type('#live-text','Hi Keisha, Shakir here. Calling you now.');
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>[...document.querySelectorAll('#messages .message.human p')].some(e=>e.textContent==='Hi Keisha, Shakir here. Calling you now.'));
 assert.match(await p.$eval('#live-ai',e=>e.textContent),/AI off/);
 assert.equal(await p.$eval('#live-text',e=>e.value),'');
 assert.match(await p.$eval('#conversation-list .chat-row[aria-current=true] .badges',e=>e.textContent),/Human/);
 assert.ok((await state()).deliveries.includes('approved'),'queued for the send loop');
 await p.click('#live-ai');
 await p.waitForFunction(()=>/AI on/.test(document.querySelector('#live-ai').textContent));
 await p.close();
});

test('hunt switch and profile edits are saved per customer',async()=>{
 const p=await page();
 await open(p,'Keisha');await p.waitForSelector('#live-hunt');
 assert.equal(await p.$eval('#live-hunt',e=>e.textContent),'Hunt off');
 await p.click('#live-menu');await p.click('#live-hunt');await p.waitForFunction(()=>document.querySelector('#live-hunt')?.textContent==='Hunt on');
 await p.waitForFunction(()=>/Hunt/.test(document.querySelector('#conversation-list .chat-row[aria-current=true] .badges').textContent));
 await p.click('#live-menu');await p.click('#live-profile');await p.waitForSelector('#profile-panel');
 const facts=await p.$$eval('#profile-panel dd',es=>es.map(e=>e.textContent));
 assert.deepEqual(facts.slice(0,2),['Keisha','United Kingdom']);
 await p.select('#profile-stage','interested');await p.type('#profile-notes','Wants a callback');
 await p.click('#profile-form button[type=submit]');
 await p.waitForFunction(()=>[...document.querySelectorAll('#profile-panel dd')].some(e=>e.textContent==='interested'));
 assert.equal(await p.$eval('#live-send',e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e;}),true,'the profile never covers Send');
 await p.close();
});

test('phone layout: chat list, then a full-screen chat with a back button',async()=>{
 const p=await page(390,844);
 assert.equal(await p.$eval('.thread',e=>getComputedStyle(e).display),'none');
 await open(p,'Andre');await p.waitForSelector('#live-text');
 assert.equal(await p.$eval('.inbox',e=>getComputedStyle(e).display),'none');
 for(const id of ['#live-send','#live-text','#live-ai'])assert.equal(await p.$eval(id,e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),true,id+' visible');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await p.click('#live-actions .back');
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.inbox')).display!=='none');
 await p.close();
});

test('phones view shows the QR to scan, then the linked number',async()=>{
 const qr='data:image/png;base64,'+'iVBORw0KGgo'.padEnd(200,'A');
 const p=await page();
 await p.evaluate(()=>document.querySelector('#nav [data-view=phones]').click());
 await p.waitForSelector('#link-start');
 assert.match(await p.$eval('#link-status',e=>e.textContent),/Not linked/);
 await p.click('#link-start');
 await p.waitForFunction(()=>!!document.querySelector('#link-stop'));
 assert.equal((await state()).link.enabled,true);
 await post('/__fixture/link',{state:'waiting_for_scan',qr});
 await p.waitForSelector('#link-qr',{timeout:8000});
 assert.equal(await p.$eval('#link-qr',e=>e.getAttribute('src')),qr);
 assert.match(await p.$eval('#link-status',e=>e.textContent),/Scan the QR code/);
 await post('/__fixture/link',{state:'connected',number:'+18765550100'});
 await p.waitForFunction(()=>/Linked as \+18765550100/.test(document.querySelector('#link-status')?.textContent||''),{timeout:8000});
 assert.equal(await p.$('#link-qr'),null,'the QR is gone once linked');
 await p.close();
});

test('the client saves their own AI key; it is sent once and never shown again',async()=>{
 const p=await page();
 await p.evaluate(()=>document.querySelector('#nav [data-view=bots]').click());
 await p.waitForSelector('#bot-key');
 await p.select('#bot-provider','openai');
 await p.type('#bot-key','sk-fixture-only-key-123');
 await p.click('#save-key');
 await p.waitForFunction(()=>/Saved keys: openai/.test(document.querySelector('#key-status')?.textContent||''));
 assert.equal(await p.$eval('#bot-key',e=>e.value),'');
 assert.equal(await p.evaluate(()=>document.body.innerHTML.includes('sk-fixture-only-key-123')),false);
 assert.deepEqual((await state()).credentials.map(c=>c.provider),['openai']);
 await p.close();
});

test('bot settings save fallbacks and the testing number list',async()=>{
 const p=await page();
 await p.evaluate(()=>document.querySelector('#nav [data-view=bots]').click());
 await p.waitForSelector('#bot-fallback-provider-0');
 await p.select('#bot-provider','openai');await p.type('#bot-model','gpt-4.1-mini');
 await p.select('#bot-fallback-provider-0','anthropic');await p.type('#bot-fallback-model-0','claude-haiku-4-5');
 await p.type('#bot-test-numbers','+18768127690');
 await p.click('#save-settings');
 await p.waitForFunction(()=>document.querySelector('#save-settings')?.disabled===false&&document.querySelector('#bot-fallback-model-0')?.value==='claude-haiku-4-5'&&document.querySelector('#bot-test-numbers')?.value==='+18768127690',{timeout:8000});
 assert.equal(await p.$eval('#bot-fallback-provider-1',e=>e.value),'');
 const persisted=await p.evaluate(async id=>(await (await fetch('/assimilis-api/v1/wahgwan/bots/'+id+'/config')).json()).bot,info.bot);
 assert.deepEqual(persisted.fallbacks,[{provider:'anthropic',model:'claude-haiku-4-5'}]);assert.equal(persisted.reply_only_to[0],await p.$eval('#bot-test-numbers',e=>e.value));
 await p.close();
});

// ---- The Assimilis dashboard (/assimilis-app) ----
async function dashboard(login = '/__fixture/login', view) {
 const ctx = await browser.createBrowserContext(); const p = await ctx.newPage();
 p.setDefaultTimeout(8000); await p.setViewport({width: 1280, height: 1000});
 await p.goto(info.origin + login); await p.goto(info.origin + '/assimilis-app');
 await p.waitForFunction(() => document.body.dataset.ready === 'true');
 if (view) await p.click('#nav [data-view=' + view + ']');
 return p;
}

test('Wha Gwan links to the Assimilis dashboard instead of hosting it', async () => {
 const p = await browser.createBrowserContext().then(c => c.newPage()); p.setDefaultTimeout(8000);
 await p.goto(info.origin + '/__fixture/login'); await p.goto(info.origin + '/wahgwan');
 await p.waitForFunction(() => document.body.dataset.ready === 'true');
 assert.equal(await p.$('#nav [data-view=agent]'), null);
 assert.equal(await p.$eval('#assimilis-link', e => !e.hidden && e.getAttribute('href')), '/assimilis-app');
 await p.close();
});

test('dashboard chat: nothing is sent until a model is chosen, with a clear message', async () => {
 const p = await dashboard();
 assert.match(await p.$eval('#agent-note', e => e.textContent), /choose an AI model/i);
 await p.type('#agent-text', 'Make me a spending sheet'); await p.keyboard.press('Enter');
 await p.waitForFunction(() => /Nothing was sent/.test(document.querySelector('#agent-note').textContent));
 assert.equal(await p.$$eval('#agent-log .message', es => es.length), 0);
 await p.click('#dashboard-model');
 await p.waitForSelector('#model-form');
 await p.select('#agent-provider', 'chatgpt');
 assert.equal(await p.$eval('#agent-model', e => e.value), 'gpt-6.1-sol', 'a sensible model is suggested');
 await p.click('#agent-save');
 await p.click('#nav [data-view=chat]');
 await p.waitForFunction(() => /ChatGPT subscription/.test(document.querySelector('#agent-note').textContent));
 await p.close();
});

test('dashboard: tool key never shown again, MCP server, schedule and payment link', async () => {
 const p = await dashboard('/__fixture/login', 'tools');
 await p.waitForSelector('#tool-list [data-tool=AGENTMAIL_API_KEY] input');
 assert.equal(await p.$('#tool-list [data-tool=GOOGLE_BRIDGE_TOKEN]'), null, 'bridge keys live under Connect');
 await p.type('#tool-list [data-tool=AGENTMAIL_API_KEY] input', 'am_fixture_browser_key');
 await p.click('#tool-list [data-tool=AGENTMAIL_API_KEY] button');
 await p.waitForFunction(() => /Saved/.test(document.querySelector('#tool-list [data-tool=AGENTMAIL_API_KEY]').textContent));
 assert.doesNotMatch(await p.content(), /am_fixture_browser_key/);
 await p.click('#dashboard-mcp');
 await p.type('#mcp-name', 'everything'); await p.select('#mcp-kind', 'npm'); await p.type('#mcp-target', '@modelcontextprotocol/server-everything');
 await p.click('#mcp-form button[type=submit]');
 await p.waitForFunction(() => /npm @modelcontextprotocol\/server-everything/.test(document.querySelector('#mcp-list').textContent));
 await p.click('#nav [data-view=schedules]');
 await p.waitForSelector('#schedule-form');
 await p.type('#schedule-prompt', 'Email me a summary of yesterday');
 await p.click('#schedule-form button[type=submit]');
 await p.waitForFunction(() => /Every day at 09:00/.test(document.querySelector('#schedule-list').textContent));
 await p.click('#schedule-list .delete-schedule');
 await p.waitForFunction(() => /No schedules yet/.test(document.querySelector('#schedule-list').textContent));
 await p.click('#nav [data-view=payments]');
 await p.select('#payment-method', 'lynk'); await p.type('#payment-details', 'Pay @burmonte on Lynk');
 await p.click('#payment-form button[type=submit]');
 await p.waitForFunction(() => /Pay @burmonte on Lynk/.test(document.querySelector('#payment-list').textContent));
 await p.close();
});

test('dashboard Connect: integrations map, Google Bridge setup and creator-saved Google client', async () => {
 const creator = await browser.createBrowserContext().then(c => c.newPage()); creator.setDefaultTimeout(8000);
 await creator.goto(info.origin + '/__fixture/login-creator'); await creator.goto(info.origin + '/wahgwan');
 await creator.waitForFunction(() => document.body.dataset.ready === 'true');
 await creator.click('#nav-more summary');await creator.click('#nav [data-view=system]'); await creator.waitForSelector('#google-client-form');
 await creator.type('#google-client-id', '123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com');
 await creator.type('#google-client-secret', 'GOCSPX-fixture-secret-value-0001');
 await creator.click('#google-client-form button[type=submit]');
 await creator.waitForFunction(() => /Google is set up/.test(document.querySelector('#google-setup').textContent));
 assert.doesNotMatch(await creator.content(), /GOCSPX-fixture/);
 await creator.close();
 const p = await dashboard('/__fixture/login', 'connect');
 await p.waitForSelector('#integrations [data-integration=instagram]');
 assert.match(await p.$eval('#integrations [data-integration=instagram]', e => e.textContent), /Planned/);
 assert.match(await p.$eval('#integrations [data-integration=payments]', e => e.textContent), /Live|Ready/);
 assert.match(await p.$eval('#integrations [data-integration=whatsapp]', e => e.textContent), /Live|Ready/);
 assert.match(await p.$eval('#integrations [data-integration=stripe-api]', e => e.textContent), /Admin/, 'app connections need an admin');
 await p.waitForSelector('#google-card input[data-part=gmail]');
 await p.waitForSelector('#clawlink-card #clawlink-begin');
 assert.match(await p.$eval('#integrations [data-integration=clawlink]', e => e.textContent), /ClawLink[\s\S]*Use Connect ClawLink below/);
 await p.waitForSelector('#bridge-form');
 await p.type('#bridge-url', 'https://script.google.com/macros/s/fixture/exec');
 await p.click('#bridge-form button[type=submit]');
 await p.waitForFunction(() => /Connected/.test(document.querySelector('#bridge-card').textContent));
 const code = await p.evaluate(async () => (await fetch('/assimilis-google-bridge.gs')).text());
 assert.match(code, /function doPost/); assert.match(code, /request\.token !== SECRET/);
 // Once connected, changing only the URL must leave the saved secret alone; pasting the script's SECRET line saves just the secret.
 const saves = []; p.on('request', r => {if (r.method() === 'POST' && r.url().endsWith('/agent/tool-keys')) saves.push(JSON.parse(r.postData()));});
 await p.waitForSelector('#bridge-change');
 await p.type('#bridge-new-url', 'https://script.google.com/macros/s/fixture2/exec');
 await p.click('#bridge-change button[type=submit]');
 await p.waitForFunction(() => document.querySelector('#bridge-new-url')?.value === '');
 await p.type('#bridge-secret', "const SECRET = 'abcdefabcdefabcdefabcdef1234';");
 await p.click('#bridge-change button[type=submit]');
 await p.waitForFunction(() => document.querySelector('#bridge-secret')?.value === '');
 assert.deepEqual(saves, [{name: 'GOOGLE_BRIDGE_URL', key: 'https://script.google.com/macros/s/fixture2/exec'},
  {name: 'GOOGLE_BRIDGE_TOKEN', key: 'abcdefabcdefabcdefabcdef1234'}]);
 await p.type('#bridge-secret', 'short');
 await p.click('#bridge-change button[type=submit]');
 await p.waitForFunction(() => /too short/.test(document.querySelector('#error').textContent));
 assert.equal(saves.length, 2, 'a too-short secret is never saved');
 await p.close();
});

test('AI model keeps several keys per provider, Memory keeps facts, and every connection has its own section and inbox',async()=>{
 const context=await browser.createBrowserContext();const p=await context.newPage();p.setDefaultTimeout(8000);await p.setViewport({width:1280,height:900});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 try{
  await p.goto(info.origin+'/__fixture/login');await p.goto(info.origin+'/wahgwan#ai');
  await p.waitForSelector('.ai-provider[data-provider=gemini] form');
  for(const [label,key] of [['Work','gm-fixture-work-0001'],['Home','gm-fixture-home-0001']]){
   await p.waitForSelector('.ai-provider[data-provider=gemini] form button:not(:disabled)');
   await p.type('.ai-provider[data-provider=gemini] input:not([type=password])',label);
   await p.type('.ai-provider[data-provider=gemini] input[type=password]',key);
   await p.click('.ai-provider[data-provider=gemini] form button');
   await p.waitForFunction(l=>[...document.querySelectorAll('.ai-provider[data-provider=gemini] .ai-key-label')].some(e=>e.textContent===l),{},label);
  }
  assert.equal(await p.$eval('.ai-provider[data-provider=gemini] .ai-in-use',e=>e.closest('li').querySelector('.ai-key-label').textContent),'Work');
  await p.evaluate(()=>[...document.querySelectorAll('.ai-provider[data-provider=gemini] li')].find(li=>li.textContent.includes('Home')).querySelector('button').click());
  await p.waitForFunction(()=>document.querySelector('.ai-provider[data-provider=gemini] .ai-in-use')?.closest('li').textContent.includes('Home'));
  assert.doesNotMatch(await p.$eval('#ai-setup',e=>e.textContent),/gm-fixture/);
  await p.click('#nav [data-view=memory]');await p.waitForSelector('#memory-text');
  await p.type('#memory-text','Orders over 5000 JMD ship free');await p.type('#memory-why','big orders cover the courier');await p.click('#memory-add button');
  await p.waitForFunction(()=>document.querySelector('.memory-list')?.textContent.includes('Orders over 5000 JMD ship free'));
  assert.equal(await p.$eval('.memory-list .memory-why',e=>e.textContent),'Why: big orders cover the courier');
  assert.match(await p.$eval('.memory-mode',e=>e.textContent),/headline of every kept memory/);
  assert.equal(await p.$eval('#memory-review',e=>e.checked),false,'no approval step by default');
  await p.evaluate(()=>document.querySelector('#memory-review').click());await p.waitForFunction(()=>{const t=document.querySelector('#memory-review');return t&&t.checked&&!t.disabled;});
  await p.evaluate(()=>document.querySelector('#memory-review').click());await p.waitForFunction(()=>{const t=document.querySelector('#memory-review');return t&&!t.checked&&!t.disabled;});
  assert.match(await p.$eval('.trace-chips',e=>e.textContent),/Assimilating/);
  await p.click('#nav [data-view=start]');await p.waitForSelector('.connection-block[data-connection=clawlink]');
  assert.ok(await p.$('.connection-block[data-connection=composio] .connection-hero h3'));
  await p.evaluate(()=>document.querySelector('.connection-block[data-connection=clawlink] .connection-steps .setup-action:last-child button').click());
  await p.waitForSelector('.channel-pane');
  assert.match(await p.$eval('.channel-head h2',e=>e.textContent),/ClawLink inbox/);
  await p.click('#nav [data-view=tools]');await p.waitForSelector('#mcp-add');
  await p.type('#mcp-name','notes');await p.type('#mcp-target','https://mcp.example.test/sse');await p.type('#mcp-key','mcp-fixture-secret-1');
  await p.click('#mcp-add .primary');
  await p.waitForFunction(()=>document.querySelector('.tools-list')?.textContent.includes('Key linked'));
  assert.doesNotMatch(await p.$eval('#tools-board',e=>e.textContent),/mcp-fixture-secret/);
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
});
