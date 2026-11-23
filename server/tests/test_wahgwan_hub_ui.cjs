'use strict';
// Isolated HTTP fixtures only. Never contacts the canonical service or legacy UI.
const {test, before, after, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const puppeteer = require(process.env.WAHGWAN_PUPPETEER||'/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
// Test the checkout under review, never the live deploy tree.
const root = require('node:path').join(__dirname, '..', 'deployment') + '/';
let server, browser, origin;
const fixtureLogs=[];
afterEach(()=>{for(const log of fixtureLogs.splice(0)){assert.deepEqual(log.unexpected,[],'no legacy or external resources');assert.deepEqual(log.pageErrors,[],'no browser exceptions');}});
const sleep = ms => new Promise(r => setTimeout(r, ms));
before(async () => {
 server = http.createServer((req,res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/assimilis-login') {res.end('Fixture login'); return;}
  const file = pathname === '/wahgwan' ? 'wahgwan.html' : pathname==='/assimilis-help.css'?'help.css':pathname==='/assimilis-help.js'?'help.js':pathname.slice(1);
  if (!['wahgwan.html','wahgwan.css','wahgwan.js','help.css','help.js'].includes(file) || !fs.existsSync(root + file)) {res.writeHead(404);res.end('Not found');return;}
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
  let bytes=fs.readFileSync(root+file);if(file==='wahgwan.html'&&new URL(req.url,'http://localhost').searchParams.has('help'))bytes=Buffer.from(bytes.toString().replace('</head>','<link rel="stylesheet" href="/assimilis-help.css"><script defer src="/assimilis-help.js"></script></head>'));res.end(bytes);
 });
 await new Promise(r => server.listen(0,'127.0.0.1',r));
 origin = `http://127.0.0.1:${server.address().port}`;
 browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
});
after(async () => {if(browser) await browser.close();if(server) await new Promise(r => server.close(r));});
async function fixture(options = {}) {
 const page = await browser.newPage();
 const calls = [], unexpected = [], pageErrors = [];
 page.setDefaultTimeout(5000);
 page.on('pageerror',error=>pageErrors.push(error.message));
 const state = {accounts: options.accounts || [], bots: options.bots || [], messages: options.messages || [], replies: [], configs: options.configs || {}, configWrites: [], deliveries: options.deliveries || [], confirms: [], customers: options.customers || [], customerQueries: [], customerWrites: [], policy: options.policy || {paused:false,retention_days:null,global_kill:false}, policyWrites: [],
  desk: options.desk || {bots:options.bots||[],accounts:options.accounts||[],messages:options.messages||[],grants:[],handoffs:[]}};
 await page.setRequestInterception(true);
 page.on('request', async req => {
  const url = new URL(req.url());
  // The signed-in Chat window: owner probe, then the embedded chat page.
  if(options.withHelp&&url.origin===origin&&url.pathname==='/assimilis/static/assimilis-tools.json')return req.respond({status:200,contentType:'application/json',body:'{"tools":[]}'});
  if(options.withHelp&&url.origin===origin&&url.pathname==='/assimilis/')return req.respond({status:200,contentType:'text/html',body:'<!doctype html><title>chat</title><main id="real-chat">Chat</main>'});
  if(url.origin!==origin || (!url.pathname.startsWith('/assimilis-api/') && !['/wahgwan','/wahgwan.js','/wahgwan.css','/assimilis-help.css','/assimilis-help.js','/assimilis-login','/favicon.ico'].includes(url.pathname))) {unexpected.push(req.url());return req.abort();}
  if (!url.pathname.startsWith('/assimilis-api/')) return req.continue();
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  calls.push({path:url.pathname, query:url.search, method:req.method(), body});
  let status=200, data;
  if(url.pathname.endsWith('/me')) {status=options.anonymous?401:200;data={user:options.user || {username:'Asha',role:'client',enabled:true,status:'Display label',tenant_id:'tenant-server'}};}
  else if((options.missing||[]).some(pattern=>pattern.test(url.pathname))) {status=404;data={error:'not_found'};}
  else if(url.pathname.endsWith('/wahgwan/channels')&&options.channels) data={channels:options.channels};
  else if(url.pathname.endsWith('/wahgwan/system')) {if(options.system){data={system:options.system};}else{status=404;data={error:'not_found'};}}
  else if(options.failLogout && url.pathname.endsWith('/logout')) {status=503;data={error:'Logout fixture unavailable'};}
  else if(options.fail) {status=503;data={error:'Fixture unavailable'};}
  else if(options.rejectPost && body && !url.pathname.endsWith('/logout')) {status=options.rejectPost;data={error:'Fixture write rejected'};}
  else if(url.pathname.endsWith('/credentials')&&options.credentials) data={credentials:options.credentials};
  else if(url.pathname.endsWith('/status')) data={status:{transports_active:0,customer_runtime_available:false,capacity:{max_accounts:64,max_bots:256,max_pending:256,max_payload_bytes:65536}}};
  else if(url.pathname.endsWith('/accounts')) {
   if(body) {const account={id:'new-account',...body,connection_status:'not_connected'};state.accounts.push(account);data={account};} else data={accounts:state.accounts};
  } else if(url.pathname.endsWith('/bots')) {
   if(body) {const bot={id:'new-bot',...body};state.bots.push(bot);data={bot};} else data={bots:state.bots};
  } else if(url.pathname.endsWith('/messages')) {
   if(body) {const message={id:'local-message',...body,status:'queued_local'};state.messages.push(message);data={message};}
   else {if(options.delayAccount === url.searchParams.get('account_id')) await sleep(400);data={messages:state.messages.filter(m => m.account_id === url.searchParams.get('account_id'))};}
  } else if(/\/bots\/[^/]+\/(config|capability|versions|settings|playbook|approve|clone)$/.test(url.pathname)) {
   const [,id,action]=url.pathname.match(/\/bots\/([^/]+)\/([a-z]+)$/);
   const config=state.configs[id]||={id,account_id:'a',label:id,revision:0,playbook_version:1,approved_version:1,playbook:'',approved_playbook:'',provider:null,model:'',enabled:true,daily_allowance_usd:0,task_allowance_usd:0};
   state.configWrites.push({action,body});
   if(action==='capability') data={capability:{bot_id:id,ready:false,reasons:state.reasons||['provider_not_selected','contained_runtime_unavailable']}};
   else if(action==='versions') data={versions:Array.from({length:config.playbook_version},(_,n)=>({version:n+1}))};
   else if(action==='clone') {const bot={...config,...body,id:'clone-bot',enabled:false};state.bots.push(bot);status=201;data={bot};}
   else data={bot:config};
  } else if(url.pathname.endsWith('/customers')) {state.customerQueries.push(url.search);data={total:state.customers.length,customers:state.customers.filter(c=>!url.searchParams.get('query')||c.address.includes(url.searchParams.get('query')))};}
  else if(/\/customers\/(correct|delete)$/.test(url.pathname)) {state.customerWrites.push({path:url.pathname.split('/').pop(),body});if(url.pathname.endsWith('delete'))state.customers=[];data={};}
  else if(url.pathname.endsWith('/policy')) {if(body){state.policyWrites.push(body);Object.assign(state.policy,body);}data={policy:state.policy};}
  else if(url.pathname.endsWith('/policy/purge')) {state.policyWrites.push('purge');data={retention:{purged:0,held:0}};}
  else if(url.pathname.endsWith('/deliveries')) data={deliveries:state.deliveries};
  else if(/\/deliveries\/[^/]+\/confirm$/.test(url.pathname)) {state.confirms.push({path:url.pathname,body});data={delivery:{}};}
  else if(url.pathname.endsWith('/desk')) data={desk:state.desk};
  else if(url.pathname.endsWith('/team-members')) data={members:options.members||[]};
  else if(url.pathname.endsWith('/handoffs')) data={handoff:{...body}};
  else if(url.pathname.endsWith('/handoff-replies')) {
   state.replies.push(body);await sleep(options.replyDelay||0);
   if(state.replies.length<=(options.rejectReplies||0)) {status=409;data={error:'conflict'};} else data={delivery:{id:'op-1',status:'approved',origin:'human'}};
  } else if(url.pathname.endsWith('/logout')) data={ok:true};
  else {status=404;data={error:'Unexpected fixture API'};}
  if(options.delayPost && body && url.pathname.endsWith('/messages')) await sleep(400);
  try {await req.respond({status,contentType:'application/json',body:JSON.stringify(data)});} catch {}
 });
 await page.evaluateOnNewDocument(() => {localStorage.setItem('role','developer');localStorage.setItem('tenant_id','attacker-tenant');localStorage.setItem('isCreator','true');});
 await page.goto(origin + '/wahgwan?role=developer&tenant_id=attacker-tenant'+(options.withHelp?'&help=1':''));
 return {page,calls,state};
}
async function ready(page) {await page.waitForFunction(() => document.body.dataset.ready === 'true', {timeout:5000});await go(page,'inbox');}
test('setup-first landing gives device priority, bot customisation and honest local API disclosure',async()=>{
 const {page,calls}=await fixture();try{
  await page.waitForFunction(()=>document.body.dataset.ready==='true');
  assert.equal(await page.evaluate(()=>document.body.dataset.view),'start');
  for(const id of ['start-connect','start-bot','start-api'])assert.equal(await page.$eval('#'+id,e=>parseFloat(getComputedStyle(e).minHeight)>=44&&e.getBoundingClientRect().height>=43.99),true,id+' has a 44px minimum touch target');
  await page.click('#start-api');
  assert.match(await page.$eval('#local-api-info',e=>e.textContent),/not available/i);
  assert.equal(calls.filter(c=>c.method==='POST').length,0);
  await page.click('#start-connect');
  assert.equal(await page.evaluate(()=>document.body.dataset.view),'phones');
  assert.equal(await page.$eval('#account-setup details',e=>e.open),true);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'account-label');
 }finally{await page.close();}
});
test('setup bot action guides empty workspaces and opens scoped creation for an existing device',async()=>{
 for(const existing of [false,true]){
  const {page,calls}=await fixture(existing?{accounts:sampleAccounts,bots:sampleBots}:{});try{
   await page.waitForFunction(()=>document.body.dataset.ready==='true');await page.click('#start-bot');
   assert.equal(await page.evaluate(()=>document.body.dataset.view),'bots');
   if(existing){assert.equal(await page.$eval('#account-select',e=>e.value),'a');assert.equal(await page.$eval('#bot-setup details',e=>e.open),true);}
   else assert.match(await page.$eval('#bot-start-note',e=>e.textContent),/Connect or select a device first/);
   assert.equal(calls.filter(c=>c.method==='POST').length,0,'entry alone never creates or modifies a bot');
  }finally{await page.close();}
 }
});
for(const width of [1440,768,390,320])test(`setup website ${width}px scrolls naturally and has reachable navigation`,async()=>{
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots});try{
  await page.setViewport({width,height:700});await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:'dark'},{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.waitForFunction(()=>document.body.dataset.ready==='true');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await page.$eval('body',e=>getComputedStyle(e).overflowY),'visible');
  assert.equal(await page.$eval('.setup-page',e=>getComputedStyle(e).animationName),'none');
  await page.screenshot({path:`${process.env.WAHGWAN_EVIDENCE||'/root/workspace'}/wahgwan-ui-${width}.png`,fullPage:true});
  await page.focus('#nav-more summary');await page.keyboard.press('Enter');
  assert.equal(await page.$eval('#nav-more',e=>e.open),true);
  const bounds=await page.$eval('.nav-dropdown',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;});assert.equal(bounds,true);
  await page.keyboard.press('Escape');assert.equal(await page.$eval('#nav-more',e=>e.open),false);
  assert.equal(await page.evaluate(()=>document.activeElement===document.querySelector('#nav-more summary')),true);
  await page.click('#nav-more summary');await page.click('.setup-heading');assert.equal(await page.$eval('#nav-more',e=>e.open),false);
  await go(page,'inbox');await page.select('#account-select','a');await page.select('#bot-select','bot-a');await page.type('#draft','Keep my draft');
  await go(page,'start');await page.click('#start-inbox');assert.equal(await page.$eval('#draft',e=>e.value),'Keep my draft');
 }finally{await page.close();}
});
test('sales studio builds an editable Burmonte-method draft without activating or copying client facts',async()=>{
 const {page,calls}=await fixture({accounts:sampleAccounts,bots:sampleBots});try{
  await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await go(page,'bots');
  await page.waitForSelector('#sales-builder');
  await page.click('#sales-template');
  assert.equal(await page.$eval('#sales-business',e=>e.value),'');
  await page.type('#sales-business','Island Studio');await page.type('#sales-offers','Consultation | JMD 5000 | One-hour assessment');
  await page.type('#sales-facts','Open Monday to Friday. No weekend appointments.');
  await page.click('#sales-build');
  const draft=await page.$eval('#playbook-draft',e=>e.value);
  assert.match(draft,/Island Studio/);assert.match(draft,/JMD 5000/);assert.match(draft,/Answer.*first/i);assert.match(draft,/clear refusal/i);
  assert.doesNotMatch(draft,/25,000|100,000|track\.deriv|NCB/);
  assert.equal(calls.filter(c=>c.method==='POST').length,0,'template and preview are local edits, never implicit mutations');
  await page.click('#save-playbook');await page.waitForFunction(()=>document.querySelector('#save-playbook')&&!document.querySelector('#save-playbook').disabled);
  const proposal=calls.find(c=>c.path.endsWith('/playbook')&&c.body);assert.equal(proposal.body.playbook,draft);
  assert.equal(calls.some(c=>c.path.endsWith('/approve')&&c.body),false);
 }finally{await page.close();}
});
test('flagship design restores chat doodles and loads the verified Motion engine',async()=>{
 const {page}=await fixture();try{await ready(page);assert.equal(await page.evaluate(()=>typeof window.Motion?.animate),'function');
 assert.match(await page.$eval('.thread',e=>getComputedStyle(e,'::before').backgroundImage),/svg/);
 await go(page,'start');assert.match(await page.$eval('.connect-panel',e=>getComputedStyle(e,'::before').backgroundImage),/svg/);
 }finally{await page.close();}
});
test('failed provider-key write never announces success and always clears the secret field',async()=>{
 const {page,calls}=await fixture({accounts:sampleAccounts,bots:sampleBots,credentials:[],rejectPost:503});try{
  await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await go(page,'bots');await page.waitForSelector('#save-key');
  await page.select('#bot-provider','openai');await page.type('#bot-key','sk-fixture-only-not-a-real-key');await page.click('#save-key');
  await page.waitForFunction(()=>document.querySelector('#error').textContent.includes('Fixture write rejected'));
  await page.waitForFunction(()=>document.querySelector('#save-key')&&!document.querySelector('#save-key').disabled);
  assert.doesNotMatch(await page.$eval('#config-status',e=>e.textContent),/Key saved/);
  assert.equal(await page.$eval('#bot-key',e=>e.value),'');
  assert.equal(calls.filter(c=>c.path.endsWith('/credentials/openai')&&c.method==='POST').length,1);
 }finally{await page.close();}
});
test('sales template import validates its schema, preserves bot scoping and makes no server writes',async()=>{
 const dir=fs.mkdtempSync('/root/.hermes/cache/scratch/wahgwan-template-');const good=dir+'/good.json',bad=dir+'/bad.json';
 fs.writeFileSync(good,JSON.stringify({version:1,kind:'wahgwan-sales-template',fields:{business:'Private fixture business',offers:'Session | USD 30 | Consultation'}}));
 fs.writeFileSync(bad,JSON.stringify({version:1,kind:'wahgwan-sales-template',fields:{business:'Wrong business',api_key:'must-not-import'}}));
 const {page,calls}=await fixture({accounts:sampleAccounts,bots:sampleBots});try{
  await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await go(page,'bots');await page.waitForSelector('#sales-import');
  page.on('dialog',d=>d.accept());await (await page.$('#sales-import')).uploadFile(good);await page.waitForFunction(()=>document.querySelector('#sales-business').value==='Private fixture business');
  await (await page.$('#sales-import')).uploadFile(bad);await page.waitForFunction(()=>document.querySelector('#sales-status').textContent.includes('not imported'));
  assert.equal(await page.$eval('#sales-business',e=>e.value),'Private fixture business');
  await page.select('#studio-account','b');
  await page.evaluate(()=>[...document.querySelectorAll('#studio article')].find(e=>e.textContent.includes('Mail desk')).querySelector('button').click());
  await page.waitForSelector('#sales-business');assert.equal(await page.$eval('#sales-business',e=>e.value),'');
  assert.equal(calls.filter(c=>c.method==='POST').length,0);
 }finally{await page.close();fs.rmSync(dir,{recursive:true,force:true});}
});
test('latest sales-template import wins when file reads finish out of order',async()=>{
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots});try{
  await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await go(page,'bots');await page.waitForSelector('#sales-import');page.on('dialog',d=>d.accept());
  await page.evaluate(()=>{const input=document.querySelector('#sales-import');const make=name=>JSON.stringify({version:1,kind:'wahgwan-sales-template',fields:{business:name,offers:'Call | USD 10 | Consultation'}});const first=new File([make('Older')],'a.json',{type:'application/json'});first.text=()=>new Promise(resolve=>window.releaseOlder=()=>resolve(make('Older')));Object.defineProperty(input,'files',{configurable:true,value:[first]});input.dispatchEvent(new Event('change'));const latest=new File([make('Latest')],'b.json',{type:'application/json'});Object.defineProperty(input,'files',{configurable:true,value:[latest]});input.dispatchEvent(new Event('change'));});
  await page.waitForFunction(()=>document.querySelector('#sales-business').value==='Latest');await page.evaluate(()=>window.releaseOlder());await sleep(100);
  assert.equal(await page.$eval('#sales-business',e=>e.value),'Latest');
 }finally{await page.close();}
});
test('unrelated failed key saves preserve playbook and settings drafts',async()=>{
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots,credentials:[],rejectPost:503});try{
  await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await go(page,'bots');await page.waitForSelector('#sales-builder');
  await page.type('#sales-business','Draft Business');await page.type('#sales-offers','Call | USD 10 | Consultation');await page.click('#sales-build');const text=await page.$eval('#playbook-draft',e=>e.value);
  await page.type('#bot-model','unsaved-model');await page.select('#bot-provider','openai');await page.type('#bot-key','sk-fixture-only');await page.click('#save-key');await page.waitForFunction(()=>document.querySelector('#config-status').textContent.includes('not confirmed'));
  assert.equal(await page.$eval('#playbook-draft',e=>e.value),text);assert.equal(await page.$eval('#bot-model',e=>e.value),'unsaved-model');
 }finally{await page.close();}
});
test('rebuilding confirms before replacing manual changes to a generated playbook',async()=>{
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots});try{
  await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await go(page,'bots');await page.waitForSelector('#sales-builder');await page.type('#sales-business','Draft Business');await page.type('#sales-offers','Call | USD 10 | Consultation');await page.click('#sales-build');
  await page.$eval('#playbook-draft',e=>{e.value='MANUAL CORRECTION\n'+e.value;e.dispatchEvent(new Event('input',{bubbles:true}));});const edited=await page.$eval('#playbook-draft',e=>e.value);let confirmations=0;page.on('dialog',d=>{confirmations++;return d.dismiss();});
  await page.click('#sales-build');assert.equal(confirmations,1);assert.equal(await page.$eval('#playbook-draft',e=>e.value),edited);
 }finally{await page.close();}
});
test('Motion view transitions settle, reduced motion cancels them, and inbox stays untransformed',async()=>{
 const {page}=await fixture();try{
  await ready(page);await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);await go(page,'start');
  assert.equal(await page.evaluate(()=>document.body.dataset.motion),'motion-14.7.1');
  await page.waitForFunction(()=>Math.abs(parseFloat(getComputedStyle(document.querySelector('[data-for=start]')).opacity)-1)<.001);
  await go(page,'phones');await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await sleep(100);
  assert.equal(await page.$eval('[data-for=phones]',e=>getComputedStyle(e).opacity),'1');
  await go(page,'inbox');assert.equal(await page.$eval('[data-for=inbox]',e=>getComputedStyle(e).transform),'none');
  assert.equal(await page.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').length),0);
 }finally{await page.close();}
});
test('sales template export downloads only the selected bot business fields',async()=>{
 const dir=fs.mkdtempSync('/root/.hermes/cache/scratch/wahgwan-export-');const {page,calls}=await fixture({accounts:sampleAccounts,bots:sampleBots});try{
  await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await go(page,'bots');await page.waitForSelector('#sales-business');await page.type('#sales-business','Export Fixture');
  const session=await page.createCDPSession();await session.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir});await page.$eval('#sales-import',e=>{e.closest('details').open=true;});await page.click('#sales-export');
  const file=dir+'/wahgwan-sales-template.json';for(let n=0;n<30&&!fs.existsSync(file);n++)await sleep(100);assert.equal(fs.existsSync(file),true);
  const value=JSON.parse(fs.readFileSync(file,'utf8'));assert.deepEqual(Object.keys(value).sort(),['fields','kind','version']);assert.equal(value.fields.business,'Export Fixture');assert.equal(value.kind,'wahgwan-sales-template');assert.equal(value.version,1);
  assert.equal(Object.keys(value.fields).some(k=>/key|token|account|history|conversation/i.test(k)),false);assert.equal(calls.filter(c=>c.method==='POST').length,0);
 }finally{await page.close();fs.rmSync(dir,{recursive:true,force:true});}
});
test('composed mobile shell with the production Chat window keeps it bounded and preserves drafts',async()=>{
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots,withHelp:true});try{
  await page.setViewport({width:320,height:700});await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await page.type('#draft','Preserve this customer reply');
  await page.waitForSelector('#assimilis-help-open');await page.click('#assimilis-help-open');
  await page.waitForSelector('#assimilis-help-window:not([hidden])');assert.equal(await page.$eval('#assimilis-help-window',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),true);
  await page.click('#assimilis-help-close');assert.equal(await page.$eval('#draft',e=>e.value),'Preserve this customer reply');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }finally{await page.close();}
});
// Views are real navigation: open the one a step needs, the way a person would.
async function go(page,view) {const selector='#nav [data-view="'+view+'"]';if(await page.$eval(selector,e=>!!e.closest('details')))await page.$eval('#nav-more',e=>{e.open=true;});await page.click(selector);await page.waitForFunction(v=>document.body.dataset.view===v,{},view);}

test('metadata setup creates scoped accounts and bots, then queues a local record without delivery claims', async () => {
 const {page,calls} = await fixture();
 try {
  await ready(page);
  await go(page,'phones');
  await page.click('#account-setup summary');
  await page.type('#account-label','My phone');
  await page.select('#channel','gmail');
  assert.equal(await page.$eval('#connection-mode',e=>e.value),'oauth');
  assert.match(await page.$eval('#connection-help',e=>e.textContent),/OAuth required/);
  await page.select('#channel','whatsapp');
  await page.select('#connection-mode','cloud');
  await page.click('#account-form button[type=submit]');
  await page.waitForFunction(()=>document.querySelector('#account-select').value==='new-account');
  const creation = calls.find(c=>c.path.endsWith('/accounts')&&c.body);
  assert.deepEqual(creation.body,{label:'My phone',channel:'whatsapp',connection_mode:'cloud'});
  assert.equal(await page.$eval('#queue',e=>e.disabled),true);
  await go(page,'bots');
  await page.click('#bot-setup summary');
  await page.type('#bot-label','Reception');
  await page.type('#playbook','Be helpful.');
  await page.click('#bot-form button[type=submit]');
  await page.waitForFunction(()=>document.querySelector('#bot-select').value==='new-bot');
  await go(page,'inbox');
  await page.type('#conversation','local-example');
  await page.type('#draft','Hello <img src=x onerror=alert(1)>');
  await page.click('#queue');
  await page.waitForFunction(()=>document.querySelector('#messages').textContent.includes('Local queue · Not delivered'));
  const queued = calls.find(c=>c.path.endsWith('/messages')&&c.body).body;
  assert.equal(queued.account_id,'new-account'); assert.equal(queued.bot_id,'new-bot');
  assert.equal(queued.conversation_id,'local-example');
  assert.match(queued.event_id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.equal(await page.$('#messages img'),null);
  assert.match(await page.$eval('#composer',e=>e.textContent),/No customer delivery or inference/);
  assert.equal(await page.$$eval('input[type=password]',es=>es.every(e=>e.value==='')),true);
  assert.equal(await page.$eval('#save-credentials',e=>e.disabled),true,'missing connector backend must not permit configuration');
 } finally {await page.close();}
});

test('configured capacity is readable without raw JSON or horizontal clipping',async()=>{
 const {page}=await fixture();try{await ready(page);const text=await page.$eval('#readiness + p',e=>e.textContent);assert.match(text,/Account slots: 64/);assert.doesNotMatch(text,/[{}]/);assert.equal(await page.$eval('#readiness + p',e=>e.scrollWidth<=e.clientWidth),true);}finally{await page.close();}
});
test('channel metadata options match the server registry and exclude unsupported Other',async()=>{
 const {page}=await fixture();try{await ready(page);assert.deepEqual(await page.$$eval('#channel option',es=>es.map(e=>e.value).sort()),['whatsapp','telegram','discord','slack','email','gmail','signal','matrix','teams','webchat'].sort());}finally{await page.close();}
});
const sampleAccounts=[{id:'a',label:'Alpha phone',channel:'whatsapp'},{id:'b',label:'Beta mail',channel:'gmail'}];
const sampleBots=[{id:'bot-a',account_id:'a',label:'Reception'},{id:'bot-a2',account_id:'a',label:'Support'},{id:'bot-b',account_id:'b',label:'Mail desk'}];

test('Studio initials, channel selection and scoped case-insensitive conversation search work by keyboard',async()=>{
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots,messages:[
  {account_id:'a',bot_id:'bot-a',conversation_id:'Alpha-Chat',text:'Local record'},
  {account_id:'a',bot_id:'bot-a2',conversation_id:'Other-Bot',text:'Not in selected bot'},
  {account_id:'b',bot_id:'bot-b',conversation_id:'Alpha-Foreign',text:'Not in selected account'}]});
 try {
  await ready(page);await page.select('#channel-filter','whatsapp');
  assert.deepEqual(await page.$$eval('#account-select option',es=>es.map(e=>e.value)),['','a']);
  await page.select('#account-select','a');await page.select('#bot-select','bot-a');
  assert.equal(await page.$eval('#bot-list .avatar',e=>e.textContent),'R');
  await page.type('#conversation-search','aLPHa');
  assert.match(await page.$eval('#conversation-list',e=>e.textContent),/Alpha-Chat/);
  assert.doesNotMatch(await page.$eval('#conversation-list',e=>e.textContent),/Other-Bot|Foreign/);
  await page.focus('#conversation-list button');await page.keyboard.press('Enter');
  assert.equal(await page.$eval('#conversation',e=>e.value),'Alpha-Chat');
  await page.$eval('#conversation-search',e=>{e.value='missing';e.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.match(await page.$eval('#conversation-list',e=>e.textContent),/No matching local conversation IDs/);
  await page.select('#channel-filter','gmail');
  assert.equal(await page.$eval('#account-select',e=>e.value),'');
  assert.equal(await page.$eval('#conversation-search',e=>e.value),'');
  assert.equal(await page.$('#messages .message'),null);
 }finally{await page.close();}
});

test('bot switching fences delayed queue responses and preserves each unsent draft',async()=>{
 const {page,calls}=await fixture({accounts:sampleAccounts,bots:sampleBots,delayPost:true});
 try {
  await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');
  await page.type('#conversation','first');await page.type('#draft','First draft');await page.click('#queue');
  await page.waitForFunction(()=>document.querySelector('#queue').disabled);
  await page.select('#bot-select','bot-a2');await page.type('#conversation','second');await page.type('#draft','Second draft');
  assert.equal(await page.$eval('#queue',e=>e.disabled),false,'switching bot releases old request ownership immediately');
  await sleep(600);
  assert.equal(await page.$eval('#draft',e=>e.value),'Second draft');
  assert.equal(await page.$eval('#queue',e=>e.disabled),false);
  await page.select('#bot-select','bot-a');assert.equal(await page.$eval('#draft',e=>e.value),'First draft');
  assert.equal(calls.filter(c=>c.path.endsWith('/messages')&&c.body).length,1);
 } finally {await page.close();}
});

test('anonymous session redirects before any workspace API is requested',async()=>{
 const {page,calls}=await fixture({anonymous:true});try{await page.waitForFunction(()=>location.pathname==='/assimilis-login');assert.deepEqual(calls.map(c=>c.path),['/assimilis-api/v1/me']);}finally{await page.close();}
});
test('staff readiness has no hidden creator grants or account CRUD requests',async()=>{
 const {page,calls}=await fixture({user:{username:'Staff',role:'staff',enabled:true,status:'Display label',tenant_id:'staff-tenant',is_creator:true,workspace:{role:'developer'}}});try{await ready(page);assert.equal(await page.$('#account-form'),null);assert.equal(await page.$('#bot-form'),null);assert.equal(await page.$('#composer'),null);assert.equal(await page.$eval('#staff-notice',e=>e.hidden),false);assert.deepEqual(calls.map(c=>c.path.split('/').pop()),['me','status','desk']);assert.match(await page.$eval('#identity',e=>e.textContent),/staff-tenant/);assert.doesNotMatch(await page.$eval('#identity',e=>e.textContent),/attacker/);}finally{await page.close();}
});
for(const role of ['client','admin','developer']) test(`${role} uses only server-derived tenant scope without creator tools`,async()=>{
 const {page,calls}=await fixture({user:{username:'Scoped',role,enabled:true,status:'Display label',tenant_id:role==='admin'?null:'server-'+role,workspace:{tenant_id:'not-authority'}}});try{await ready(page);const identity=await page.$eval('#identity',e=>e.textContent);assert.match(identity,role==='admin'?/Personal workspace \(server-scoped\)/:new RegExp('server-'+role));assert.doesNotMatch(identity,/attacker|not-authority/);assert.equal(await page.$('[name=tenant_id]'),null);assert.ok(calls.every(c=>!c.query.includes('tenant')&&!c.path.includes('invites')));assert.equal(await page.$('[data-creator]'),null);}finally{await page.close();}
});
const deskAccount={id:'a',label:'Phone',channel:'whatsapp',connection_mode:'cloud'};
const deskBot={id:'bot-a',account_id:'a',label:'Reception'};
const deskMessage={id:'m1',account_id:'a',bot_id:'bot-a',conversation_id:'chat-1',text:'Need a person',status:'queued_local'};
const held=(assignee_id)=>({bot_id:'bot-a',account_id:'a',conversation_id:'chat-1',status:assignee_id?'assigned':'waiting',assignee_id,ai_paused:true,version:2,reason:'Help',updated_at:1});
const staffDesk=(assignee_id)=>({bots:[deskBot],accounts:[deskAccount],messages:[deskMessage],grants:[],handoffs:[held(assignee_id)]});
async function openDeskConversation(page){
 await page.select('#account-select','a');
 await page.waitForFunction(()=>[...document.querySelectorAll('#bot-list button')].some(b=>b.textContent.includes('Reception')));
 await page.evaluate(()=>[...document.querySelectorAll('#bot-list button')].find(b=>b.textContent.includes('Reception')).click());
 await page.waitForFunction(()=>[...document.querySelectorAll('#conversation-list button')].some(b=>b.textContent.includes('chat-1')));
 await page.evaluate(()=>[...document.querySelectorAll('#conversation-list button')].find(b=>b.textContent.includes('chat-1')).click());
 await page.waitForFunction(()=>document.querySelector('#handoff-status')?.textContent.includes('assigned'));
}
const staffUser={id:'staff-1',username:'Staff',role:'staff',enabled:true,status:'Display label',tenant_id:'t'};
test('assigned staff reply sends once per composed reply and retries keep the request identity',async()=>{
 const {page,state}=await fixture({user:staffUser,desk:staffDesk('staff-1'),replyDelay:300,rejectReplies:1});
 try{
  await ready(page);await openDeskConversation(page);
  await page.type('#reply-recipient','+18765550101');await page.type('#reply-text','On it <b>now</b>');
  await page.$eval('#send-reply',b=>{b.click();b.click();});
  await page.waitForFunction(()=>document.querySelector('#team-status').textContent.includes('not confirmed'));
  assert.equal(state.replies.length,1);
  assert.match(state.replies[0].request_id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.equal(await page.$('#send-reply'),null,'failed change must not leave controls on an unverified snapshot');
  await page.click('#refresh-team');await page.waitForFunction(()=>document.querySelector('#team-status').dataset.loaded==='true');
  await openDeskConversation(page);
  assert.equal(await page.$eval('#reply-text',e=>e.value),'On it <b>now</b>');
  await page.click('#send-reply');
  await page.waitForFunction(()=>document.querySelector('#team-status').dataset.loaded==='true');
  assert.equal(state.replies.length,2);
  assert.deepEqual(state.replies[1],{...state.replies[0]});
  assert.deepEqual(Object.keys(state.replies[1]).sort(),['bot_id','conversation_id','recipient','request_id','text']);
  assert.equal(state.replies[1].text,'On it <b>now</b>');
  assert.equal(await page.$eval('#reply-text',e=>e.value),'');
  assert.equal(await page.$eval('#reply-recipient',e=>e.value),'+18765550101');
  await page.type('#reply-text','Second answer');await page.click('#send-reply');
  await page.waitForFunction(()=>document.querySelector('#team-status').dataset.loaded==='true'&&document.querySelector('#reply-text').value==='');
  assert.notEqual(state.replies[2].request_id,state.replies[1].request_id);
 }finally{await page.close();}
});
test('handoff wait and overdue state are shown from the server snapshot',async()=>{
 const desk=staffDesk('staff-1');Object.assign(desk.handoffs[0],{wait_seconds:545,overdue:true,first_reply_at:null});
 const {page}=await fixture({user:staffUser,desk});
 try{await ready(page);await openDeskConversation(page);assert.match(await page.$eval('#handoff-status',e=>e.textContent),/Waiting 9 min · Overdue \(as of last refresh\)/);}finally{await page.close();}
});
test('verified customer is fixed and never typed into the reply',async()=>{
 const desk=staffDesk('staff-1');desk.handoffs[0].customer='+18765550101';
 const {page,state}=await fixture({user:staffUser,desk});
 try{await ready(page);await openDeskConversation(page);assert.equal(await page.$('#reply-recipient'),null);
  assert.match(await page.$eval('#reply-customer',e=>e.textContent),/\+18765550101/);
  await page.type('#reply-text','Hello');await page.click('#send-reply');
  await page.waitForFunction(()=>document.querySelector('#team-status').dataset.loaded==='true');
  assert.deepEqual(Object.keys(state.replies[0]).sort(),['bot_id','conversation_id','request_id','text']);}finally{await page.close();}
});
test('attachments show honest status and only stored media is downloadable',async()=>{
 const desk=staffDesk('staff-1');desk.messages[0]={...deskMessage,attachments:[{kind:'image',status:'stored'},{kind:'document',status:'pending'},{kind:'audio',status:'failed'}]};
 desk.messages.push({...deskMessage,id:'m2',text:'',unsupported_type:'video',attachments:[]});
 const {page}=await fixture({user:staffUser,desk});
 try{await ready(page);await openDeskConversation(page);
  const text=await page.$eval('#messages',e=>e.textContent);
  assert.match(text,/document · downloading/);assert.match(text,/audio · could not be downloaded/);assert.match(text,/Unsupported video message, content not read/);
  assert.deepEqual(await page.$$eval('#messages a.attachment',as=>as.map(a=>a.getAttribute('href'))),['/assimilis-api/v1/wahgwan/messages/m1/attachments/0']);
 }finally{await page.close();}
});
test('staff without the assignment get no reply or claim controls',async()=>{
 const {page,calls}=await fixture({user:staffUser,desk:staffDesk('peer')});
 try{await ready(page);await openDeskConversation(page);assert.equal(await page.$('#bot-readiness'),null);assert.ok(calls.every(c=>!/\/bots\/|\/customers/.test(c.path)));assert.equal(await page.$('#customers-panel'),null);assert.equal(await page.$('#send-reply'),null);assert.equal(await page.$('#claim-handoff'),null);assert.equal(await page.$('#resolve-handoff'),null);assert.ok(calls.every(c=>!c.path.endsWith('/handoff-replies')));}finally{await page.close();}
});
test('owner reassigns an assigned handoff and replies only while it is unassigned',async()=>{
 for(const [assignee,replyVisible] of [['staff-1',false],[null,true]]){
  const {page,calls}=await fixture({accounts:[deskAccount],bots:[deskBot],messages:[deskMessage],desk:staffDesk(assignee)});
  try{
   await ready(page);await page.click('#refresh-team');await page.waitForFunction(()=>document.querySelector('#team-status').dataset.loaded==='true');
   await page.select('#account-select','a');
   await page.waitForFunction(()=>!!document.querySelector('#conversation'));
   await page.evaluate(()=>[...document.querySelectorAll('#bot-list button')].find(b=>b.textContent.includes('Reception')).click());
   await page.waitForFunction(()=>[...document.querySelectorAll('#conversation-list button')].some(b=>b.textContent.includes('chat-1')));
   await page.evaluate(()=>[...document.querySelectorAll('#conversation-list button')].find(b=>b.textContent.includes('chat-1')).click());
   await page.waitForFunction(()=>!!document.querySelector('#assign-handoff'));
   assert.equal(!!await page.$('#send-reply'),replyVisible);
   await page.type('#handoff-reason','Peer covers this');await page.type('#assign-staff-id','peer');await page.click('#assign-handoff');
   await page.waitForFunction(()=>document.querySelector('#team-status').dataset.loaded==='true');
   const change=calls.find(c=>c.path.endsWith('/handoffs')&&c.body);
   assert.deepEqual(change.body,{bot_id:'bot-a',conversation_id:'chat-1',action:'assign',version:2,reason:'Peer covers this',assignee_id:'peer'});
  }finally{await page.close();}
 }
});
test('owner bot settings approve drafts explicitly and save validated settings',async()=>{
 const configs={'bot-a':{id:'bot-a',account_id:'a',label:'Reception',revision:3,playbook_version:2,approved_version:1,playbook:'Draft text',approved_playbook:'Live text',provider:null,model:'',enabled:true,daily_allowance_usd:5,task_allowance_usd:1,hold_enabled:true,hold_minutes:10,hold_text:null}};
 const {page,state}=await fixture({accounts:[deskAccount],bots:[deskBot],messages:[deskMessage],configs});
 try{
  await ready(page);await page.select('#account-select','a');
  await page.waitForFunction(()=>!!document.querySelector('#conversation'));
  await page.evaluate(()=>[...document.querySelectorAll('#bot-list button')].find(b=>b.textContent.includes('Reception')).click());
  await page.waitForFunction(()=>!!document.querySelector('#bot-readiness'));
  assert.match(await page.$eval('#bot-readiness',e=>e.textContent),/Not ready: No AI provider selected · Customer AI runtime is not available yet/);
  assert.equal(await page.$eval('#playbook-draft',e=>e.value),'Draft text');
  await go(page,'bots');
  await page.click('#approve-playbook');
  await page.waitForFunction(()=>!!document.querySelector('#save-settings')&&!document.querySelector('#save-settings').disabled);
  assert.deepEqual(state.configWrites.find(w=>w.action==='approve').body,{revision:3,version:2});
  await page.select('#bot-provider','anthropic');await page.type('#bot-model','fixture-model');
  await page.$eval('#bot-hold-minutes',e=>{e.value='15';});await page.type('#bot-hold-text','Hold on ({ref})');
  await page.click('#save-settings');
  await page.waitForFunction(()=>!!document.querySelector('#save-settings')&&!document.querySelector('#save-settings').disabled);
  assert.deepEqual(state.configWrites.find(w=>w.action==='settings').body,{revision:3,provider:'anthropic',model:'fixture-model',enabled:true,daily_allowance_usd:5,task_allowance_usd:1,hold_enabled:true,hold_minutes:15,hold_text:'Hold on ({ref})',auto_reply:true,hunt_playbook:'',identity:'assistant',identity_name:'',identity_soul:'',fallbacks:[],follow_up_minutes:0,reply_only_to:[]});
  await page.type('#clone-label','Night shift');await page.click('#clone-bot');
  await page.waitForFunction(()=>document.querySelector('#config-status')?.textContent.includes('switched off'));
  assert.deepEqual(state.configWrites.find(w=>w.action==='clone').body,{label:'Night shift',account_id:'a'});
  assert.ok([...await page.$$eval('#bot-list button',bs=>bs.map(b=>b.textContent))].some(t=>t.includes('Night shift')));
 }finally{await page.close();}
});
test('recent sends show honest outcomes and uncertain sends need a person to confirm',async()=>{
 const deliveries=[{id:'d1',bot_id:'bot-a',text:'Booked',status:'provider_accepted',origin:'human'},{id:'d2',bot_id:'bot-a',text:'Where?',status:'delivery_unknown'},{id:'d3',bot_id:'other',text:'Not mine',status:'failed'}];
 const {page,state}=await fixture({accounts:[deskAccount],bots:[deskBot],messages:[deskMessage],deliveries});
 try{
  await ready(page);await page.select('#account-select','a');await page.waitForFunction(()=>!!document.querySelector('#conversation'));
  await page.evaluate(()=>[...document.querySelectorAll('#bot-list button')].find(b=>b.textContent.includes('Reception')).click());
  await page.waitForFunction(()=>document.querySelectorAll('#delivery-list article').length===2);
  const rows=await page.$$eval('#delivery-list article',rs=>rs.map(r=>r.textContent));
  assert.match(rows[0],/AI reply · Outcome unknown/);assert.match(rows[1],/Staff reply · Accepted by provider · not yet confirmed delivered/);
  assert.ok(rows.every(r=>!r.includes('Not mine')));
  await go(page,'bots');
  await page.click('.confirm-delivery[data-delivered=false]');
  await page.waitForFunction(()=>!!document.querySelector('#save-settings')&&!document.querySelector('#save-settings').disabled);
  assert.deepEqual(state.confirms,[{path:'/assimilis-api/v1/wahgwan/deliveries/d2/confirm',body:{delivered:false}}]);
 }finally{await page.close();}
});
test('owner customer directory corrects details and deletes only after typed confirmation',async()=>{
 const customers=[{account_id:'a',conversation_id:'wa:+18765550101',address:'+18765550101',first_seen:1,last_seen:2,message_count:3,name:null,stage:null,notes:null}];
 const {page,state,calls}=await fixture({accounts:[deskAccount],bots:[deskBot],customers});
 try{
  await ready(page);await page.waitForFunction(()=>document.querySelectorAll('#customer-list button').length===1);
  assert.match(await page.$eval('#customer-list',e=>e.textContent),/\+18765550101.*3 messages/);
  await go(page,'customers');
  await page.click('#customer-list button');await page.type('#customer-name','Ann Brown');await page.select('#customer-stage','won');
  await page.click('#save-customer');await page.waitForFunction(()=>!!document.querySelector('#save-customer')&&!document.querySelector('#save-customer').disabled);
  assert.deepEqual(state.customerWrites[0],{path:'correct',body:{account_id:'a',conversation_id:'wa:+18765550101',notes:'',name:'Ann Brown',stage:'won'}});
  await page.type('#delete-confirm','+1876');await page.click('#delete-customer');
  assert.equal(state.customerWrites.length,1,'partial confirmation must not delete');
  await page.type('#delete-confirm','5550101');await page.click('#delete-customer');
  await page.waitForFunction(()=>document.querySelector('#customer-list').textContent.includes('No customers yet'));
  assert.deepEqual(state.customerWrites[1],{path:'delete',body:{account_id:'a',conversation_id:'wa:+18765550101',confirm:'+18765550101'}});
  assert.equal(await page.$eval('#export-csv',e=>e.getAttribute('href')),'/assimilis-api/v1/wahgwan/customers.csv');
  assert.ok(calls.every(c=>!c.query.includes('tenant')));
 }finally{await page.close();}
});
test('workspace sending controls save pause and retention and show the platform stop',async()=>{
 const {page,state}=await fixture({accounts:[deskAccount],bots:[deskBot],policy:{paused:false,retention_days:null,global_kill:true}});
 try{
  await ready(page);await page.waitForFunction(()=>!!document.querySelector('#save-policy'));
  assert.match(await page.$eval('#workspace-controls',e=>e.textContent),/stopped platform-wide/);
  assert.equal(await page.$eval('#purge-retention',e=>e.disabled),true);
  await go(page,'settings');  await page.click('#workspace-paused');await page.select('#retention-days','90');await page.click('#save-policy');
  await page.waitForFunction(()=>!document.querySelector('#purge-retention').disabled);
  assert.deepEqual(state.policyWrites,[{paused:true,retention_days:90}]);
  await page.click('#purge-retention');await page.waitForFunction(()=>!!document.querySelector('#purge-retention')&&!document.querySelector('#purge-retention').disabled);
  assert.equal(state.policyWrites[1],'purge');
 }finally{await page.close();}
});
test('unknown role fails closed despite client-side developer hints',async()=>{
 const {page,calls}=await fixture({user:{username:'Unknown',role:'owner',enabled:true,status:'Display label',tenant_id:'t'}});try{await page.waitForFunction(()=>document.querySelector('#error').textContent.length>0);assert.equal(await page.$eval('#workspace',e=>e.hidden),true);assert.equal(calls.length,1);assert.equal(await page.$('#account-form'),null);}finally{await page.close();}
});
test('API failure never exposes ghost-ready metadata or creation controls',async()=>{
 const {page}=await fixture({fail:true});try{await page.waitForFunction(()=>document.querySelector('#error').textContent.includes('Fixture unavailable'));assert.equal(await page.$eval('#workspace',e=>e.hidden),true);assert.equal(await page.$('#account-form'),null);}finally{await page.close();}
});
for(const status of [403,409,429]) test(`write ${status} is honest, retains draft and creates no fake queued record`,async()=>{
 const {page,calls}=await fixture({accounts:sampleAccounts,bots:sampleBots,rejectPost:status});try{await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await page.type('#conversation','example');await page.type('#draft','Keep this unsent');await page.click('#queue');await page.waitForFunction(()=>document.querySelector('#error').textContent.length>0);const error=await page.$eval('#error',e=>e.textContent);assert.match(error,/Fixture write rejected/);if(status===429)assert.match(error,/Configured local capacity/);if(status===409)assert.match(error,/conflict/);assert.equal(await page.$eval('#draft',e=>e.value),'Keep this unsent');assert.equal(await page.$('#messages .message'),null);assert.equal(calls.filter(c=>c.body).length,1);}finally{await page.close();}
});
test('account switching aborts delayed history and restores bot-specific unsent draft',async()=>{
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots,delayAccount:'a',messages:[{account_id:'a',bot_id:'bot-a',conversation_id:'private',text:'ALPHA PRIVATE',status:'queued_local'},{account_id:'b',bot_id:'bot-b',conversation_id:'mail',text:'BETA RECORD',status:'queued_local'}]});try{await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await page.type('#conversation','draft-a');await page.type('#draft','Alpha unsent');await page.select('#account-select','b');await sleep(600);assert.doesNotMatch(await page.$eval('#messages',e=>e.textContent),/ALPHA PRIVATE/);assert.match(await page.$eval('#messages',e=>e.textContent),/BETA RECORD/);await page.select('#account-select','a');await page.select('#bot-select','bot-a');assert.equal(await page.$eval('#draft',e=>e.value),'Alpha unsent');assert.equal(await page.$eval('#conversation',e=>e.value),'draft-a');}finally{await page.close();}
});
test('canonical logout fences delayed history and redirects only after logout API',async()=>{
 const {page,calls}=await fixture({accounts:sampleAccounts,bots:sampleBots,delayAccount:'a'});try{await ready(page);await page.select('#account-select','a');await page.click('#logout');await page.waitForFunction(()=>location.pathname==='/assimilis-login');assert.ok(calls.some(c=>c.path==='/assimilis-api/v1/logout'&&c.method==='POST'));await sleep(500);assert.equal(await page.$('#workspace'),null);}finally{await page.close();}
});
test('conversation changes preserve independent unsent drafts',async()=>{
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots,messages:[{account_id:'a',bot_id:'bot-a',conversation_id:'one',text:'One record',status:'queued_local'},{account_id:'a',bot_id:'bot-a',conversation_id:'two',text:'Two record',status:'queued_local'}]});
 try{await ready(page);await page.select('#account-select','a');await page.waitForFunction(()=>document.querySelector('#conversation-list').textContent.includes('one'));await page.select('#bot-select','bot-a');await page.waitForFunction(()=>document.querySelector('#conversation-list').textContent.includes('one'));await page.evaluate(()=>[...document.querySelectorAll('#conversation-list button')].find(b=>b.textContent.startsWith('one')).click());await page.type('#draft','Draft for one');await page.evaluate(()=>[...document.querySelectorAll('#conversation-list button')].find(b=>b.textContent.startsWith('two')).click());assert.equal(await page.$eval('#draft',e=>e.value),'');await page.type('#draft','Draft for two');await page.evaluate(()=>[...document.querySelectorAll('#conversation-list button')].find(b=>b.textContent.startsWith('one')).click());assert.equal(await page.$eval('#draft',e=>e.value),'Draft for one');}finally{await page.close();}
});

for(const width of [1440,768,320]) test(`layout ${width}px has independent transcript scroll, no horizontal overflow and reachable composer`,async()=>{
 const messages=Array.from({length:80},(_,i)=>({account_id:'a',bot_id:'bot-a',conversation_id:'fixture-thread',text:`Fixture local record ${i+1}. A sample message, not a live customer conversation.`,status:'queued_local'}));
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots,messages});
 try{
  await page.setViewport({width,height:900});await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');
  await page.waitForFunction(()=>document.querySelectorAll('.message').length===80);
  const geometry=await page.evaluate(()=>{const m=document.querySelector('#messages'),q=document.querySelector('#composer');return{overflow:document.documentElement.scrollWidth>innerWidth,scroll:m.scrollHeight>m.clientHeight,composerHeight:q.getBoundingClientRect().height,composerBottom:q.getBoundingClientRect().bottom,bodyHeight:innerHeight};});
  assert.equal(geometry.overflow,false);assert.equal(geometry.scroll,true);assert.ok(geometry.composerHeight>0);
  if(width>760) assert.ok(geometry.composerBottom<=geometry.bodyHeight,'composer must stay in desktop viewport');
  await page.$eval('#composer',e=>e.scrollIntoView({block:'end'}));
  assert.ok(await page.$eval('#queue',e=>{const r=e.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight;}));
  assert.equal(await page.$$eval('input,select,textarea',fields=>fields.every(f=>f.labels.length>0)),true);
  await page.$eval('#messages',e=>{e.scrollTop=e.scrollHeight;});
  assert.ok(await page.$eval('#messages',e=>e.scrollTop>0));
  if(process.env.WAHGWAN_SCREENSHOT_DIR){fs.mkdirSync(process.env.WAHGWAN_SCREENSHOT_DIR,{recursive:true});const screenshot=process.env.WAHGWAN_SCREENSHOT_DIR+`/wahgwan-${width}.png`;await page.screenshot({path:screenshot,fullPage:true});console.log('Screenshot: '+screenshot);}
 }finally{await page.close();}
});

test('failed logout scrubs sensitive drafts and records without claiming a successful sign-out',async()=>{
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots,failLogout:true});
 try{await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await page.type('#draft','Sensitive unsent');await page.click('#logout');await page.waitForFunction(()=>document.querySelector('#error').textContent.includes('Logout fixture unavailable'));assert.equal(new URL(page.url()).pathname,'/wahgwan');assert.equal(await page.$eval('#workspace',e=>e.hidden),true);assert.equal(await page.$('#draft'),null);assert.equal(await page.$eval('#account-list',e=>e.childElementCount),0);assert.match(await page.$eval('#identity',e=>e.textContent),/not confirmed/);}finally{await page.close();}
});

test('editing conversation ownership fences a pending local queue response',async()=>{
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots,delayPost:true});try{await ready(page);await page.select('#account-select','a');await page.select('#bot-select','bot-a');await page.type('#conversation','original');await page.type('#draft','Unsent text');await page.click('#queue');await page.$eval('#conversation',e=>{e.value='replacement';e.dispatchEvent(new Event('input',{bubbles:true}));});await sleep(600);assert.equal(await page.$eval('#draft',e=>e.value),'Unsent text');assert.doesNotMatch(await page.$eval('#messages',e=>e.textContent),/Unsent text/);}finally{await page.close();}
});

test('authenticated workspace uses server identity, honest readiness and canonical APIs', async () => {
 const {page,calls} = await fixture();
 try {
  await ready(page);
  assert.equal(await page.$eval('h1', e => e.textContent), 'Wha Gwan');
  assert.match(await page.$eval('#identity',e=>e.textContent), /tenant-server/);
  assert.match(await page.$eval('#readiness',e=>e.textContent), /no phone connected/i);
  assert.equal(calls[0].path,'/assimilis-api/v1/me');
  assert.ok(calls.some(c=>c.path==='/assimilis-api/v1/wahgwan/accounts'));
  assert.match(await page.$eval('footer',e=>e.textContent),/Hermes.*Nous/);
 } finally {await page.close();}
});

for(const width of [1440,320])test(`long conversation list ${width}px scrolls independently without moving thread`,async()=>{
 const messages=Array.from({length:60},(_,i)=>({account_id:'a',bot_id:'bot-a',conversation_id:'Local-ID-'+i,text:'Synthetic local record',status:'queued_local'}));
 const {page}=await fixture({accounts:sampleAccounts,bots:sampleBots,messages});
 try{
  await page.setViewport({width,height:900});await ready(page);await page.select('#account-select','a');
  await page.waitForFunction(()=>document.querySelectorAll('#conversation-list button').length===60);
  const before=await page.$eval('.thread',e=>e.getBoundingClientRect().top);
  // The chat list scrolls inside the sidebar; the controls above it stay put.
  const scroll=await page.$eval('#conversation-list',e=>{const overflow=e.scrollHeight>e.clientHeight;e.scrollTop=e.scrollHeight;return {overflow,top:e.scrollTop};});
  assert.equal(scroll.overflow,true);assert.ok(scroll.top>0);
  assert.equal(await page.$eval('.thread',e=>e.getBoundingClientRect().top),before);
  await page.focus('#conversation-list button:last-child');await page.keyboard.press('Enter');
  assert.equal(await page.$eval('#conversation',e=>e.value),'Local-ID-59');
 }finally{await page.close();}
});

// Redesign: menu per role, staged-route gating, channels and system overview.
const visibleViews=page=>page.$$eval('#nav [data-view]',es=>es.filter(e=>!e.hidden).map(e=>e.dataset.view));
test('staged routes that answer 404 hide their panels instead of showing an error',async()=>{
 const {page,state}=await fixture({accounts:sampleAccounts,bots:sampleBots,missing:[/\/wahgwan\/(desk|policy|customers|deliveries|team-members)$/,/\/bots\/[^/]+\/(config|capability|versions)$/]});
 try{
  await ready(page);await page.select('#account-select','a');
  await page.evaluate(()=>[...document.querySelectorAll('#bot-list button')].find(b=>b.textContent.includes('Reception')).click());
  await page.waitForFunction(()=>document.querySelector('#nav [data-view=customers]').hidden);
  await page.click('#refresh-team');
  await page.waitForFunction(()=>document.querySelector('#nav [data-view=handoffs]').hidden);
  assert.equal(await page.$eval('#error',e=>e.textContent),'','no red bar for routes the server has not switched on');
  assert.equal(await page.$eval('#team-panel',e=>e.hidden),true);
  await go(page,'bots');
  assert.match(await page.$eval('#bot-config',e=>e.textContent),/not switched on/i);
  await go(page,'settings');
  assert.equal(await page.$('#workspace-controls button'),null);
  await go(page,'inbox');
  await page.type('#conversation','chat-9');await page.type('#draft','Still works');await page.click('#queue');
  await page.waitForFunction(()=>document.querySelector('#messages').textContent.includes('Still works'));
  assert.equal(state.messages.at(-1).text,'Still works');
  assert.equal(await page.$eval('#error',e=>e.textContent),'');
 }finally{await page.close();}
});
for(const [role,views] of [
 ['staff',['inbox','handoffs']],
 ['client',['start','inbox','phones','bots','customers','handoffs','channels','connections','ai','memory','tools','settings']],
 ['admin',['start','inbox','phones','bots','customers','handoffs','channels','connections','ai','memory','tools','settings','system']],
 ['developer',['start','inbox','phones','bots','customers','handoffs','channels','connections','ai','memory','tools','settings','system']],
])test(`${role} menu shows only the views its role allows`,async()=>{
 const user={id:role+'-1',username:role,role,enabled:true,status:'Display label',tenant_id:'t'};
 const {page,calls}=await fixture({user,accounts:sampleAccounts,bots:sampleBots,system:{tenants:[],totals:{},daily:[]}});
 try{
  await ready(page);
  assert.deepEqual(await visibleViews(page),views);
  assert.equal(await page.evaluate(()=>document.body.dataset.view),'inbox');
  if(!views.includes('system'))assert.equal(calls.some(c=>c.path.endsWith('/wahgwan/system')),false,'no system request below admin');
 }finally{await page.close();}
});
test('channels page shows WhatsApp and Gmail live and labels the rest coming soon',async()=>{
 const {page}=await fixture({accounts:[...sampleAccounts,{id:'c',label:'Second phone',channel:'whatsapp',connection_mode:'qr'}],bots:sampleBots});
 try{
  await ready(page);await go(page,'channels');
  const cards=await page.$$eval('#channel-cards article',es=>es.map(e=>({name:e.querySelector('h3').textContent,badge:e.querySelector('.tag').textContent,text:e.textContent})));
  assert.deepEqual(cards.slice(0,2).map(c=>c.name),['WhatsApp','Gmail']);
  assert.match(cards[0].text,/2 phones/);assert.match(cards[1].text,/1 mailbox/);
  const soon=cards.slice(2);
  assert.deepEqual(soon.map(c=>c.name),['Telegram','Discord','Slack','Signal','Matrix','Microsoft Teams','Web chat']);
  assert.ok(soon.every(c=>c.badge==='Coming soon'),'unbuilt channels never claim to be connected');
  assert.equal(await page.$$eval('#channel-cards article.soon button',es=>es.length),0,'coming-soon cards have no setup buttons');
  assert.deepEqual(await page.$$eval('#channel-cards article:not(.soon) button',es=>es.map(e=>e.textContent)),['Set up WhatsApp','Set up Gmail']);
 }finally{await page.close();}
});
test('system overview shows server totals and charts for developers only',async()=>{
 const system={totals:{tenants:2,accounts:3,bots:4,handoffs_waiting:1,handoffs_overdue:1,sends_failed:1,sends_uncertain:0},
  tenants:[{tenant_id:'alpha',label:'Alpha Ltd',accounts:2,bots:3,connected:1,handoffs_waiting:1,sends_failed:1,sends_uncertain:0,playbook_versions:[2,1,1]},{tenant_id:'beta',label:'Beta',accounts:1,bots:1,connected:0,handoffs_waiting:0,sends_failed:0,sends_uncertain:0,playbook_versions:[1]}],
  daily:[{day:'2026-10-24',messages:5,handoffs:1,sends_sent:3,sends_failed:1,first_response_seconds:240},{day:'2026-10-25',messages:9,handoffs:0,sends_sent:6,sends_failed:0,first_response_seconds:null}]};
 const {page}=await fixture({user:{id:'dev-1',username:'Dev',role:'developer',enabled:true,status:'x',tenant_id:'t'},system});
 try{
  await ready(page);await go(page,'system');
  await page.waitForFunction(()=>document.querySelectorAll('#system-tenants tbody tr').length===2);
  assert.match(await page.$eval('#system-totals',e=>e.textContent),/2\s*clients/);
  assert.match(await page.$eval('#system-tenants',e=>e.textContent),/Alpha Ltd/);
  assert.equal(await page.$$eval('#system-charts svg',es=>es.length)>=3,true);
  assert.doesNotMatch(await page.$eval('#system',e=>e.textContent),/Need a person|Synthetic/,'aggregates only, never message text');
 }finally{await page.close();}
});

test('staff whose desk is not switched on see a notice, not an error bar',async()=>{
 const {page}=await fixture({user:{id:'staff-1',username:'Staff',role:'staff',enabled:true,status:'x',tenant_id:'t'},missing:[/\/wahgwan\/desk$/]});
 try{
  await ready(page);
  assert.equal(await page.$eval('#error',e=>e.textContent),'');
  assert.match(await page.$eval('#staff-notice',e=>e.textContent),/not switched on/i);
  assert.deepEqual(await visibleViews(page),['inbox']);
 }finally{await page.close();}
});
test('channels page follows the server adapter list when the route is switched on',async()=>{
 const channels=[{id:'whatsapp',name:'WhatsApp',status:'live',capabilities:['send_text']},{id:'gmail',name:'Gmail',status:'live',capabilities:['send_text']},{id:'telegram',name:'Telegram',status:'coming_soon',capabilities:[]}];
 const {page,calls}=await fixture({accounts:sampleAccounts,bots:sampleBots,channels});
 try{
  await ready(page);await go(page,'channels');
  await page.waitForFunction(()=>document.querySelectorAll('#channel-cards article').length===3);
  assert.deepEqual(await page.$$eval('#channel-cards h3',es=>es.map(e=>e.textContent)),['WhatsApp','Gmail','Telegram']);
  assert.equal(await page.$eval('#channel-cards article.soon .tag',e=>e.textContent),'Coming soon');
  assert.ok(calls.some(c=>c.path.endsWith('/wahgwan/channels')));
 }finally{await page.close();}
});

