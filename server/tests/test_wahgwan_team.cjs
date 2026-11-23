'use strict';
// Real frontend + disposable HTTPS WSGI backend. No live accounts/providers.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
let fixture,browser,info;
before(async()=>{
 fixture=spawn('/usr/bin/python3',['-B',__dirname+'/wahgwan_setup_fixture.py'],{env:process.env,stdio:['ignore','pipe','pipe']});
 info=await new Promise((resolve,reject)=>{readline.createInterface({input:fixture.stdout}).once('line',line=>resolve(JSON.parse(line)));fixture.once('exit',code=>reject(Error('fixture exit '+code)));});
 browser=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--ignore-certificate-errors']});
});
after(async()=>{if(browser)await browser.close();if(fixture){const exit=new Promise(r=>fixture.once('exit',r));fixture.kill('SIGTERM');await exit;}});
async function page(who=''){
 const context=await browser.createBrowserContext();const p=await context.newPage();p.setDefaultTimeout(10000);
 await p.goto(info.origin+'/__fixture/login'+(who?'?'+who:''));await p.goto(info.origin+'/wahgwan');
 await p.waitForFunction(()=>document.body.dataset.ready==='true');await p.click('#nav [data-view="inbox"]');return p;
}
// Owners pick from the composer select; staff pick from their assigned bot list.
async function choose(p){await p.select('#account-select',info.cloud);if(await p.$('#bot-select'))await p.select('#bot-select',info.bot);else await p.click('#bot-list button');}
async function refresh(p){await p.waitForFunction(()=>{const b=document.querySelector('#refresh-team');return !!b&&!b.disabled;});await p.evaluate(()=>document.querySelector('#refresh-team').click());await p.waitForFunction(()=>document.querySelector('#team-status')?.dataset.loaded==='true');}
async function mutation(p,id){await p.click(id);await p.waitForFunction(()=>document.querySelector('#team-status')?.dataset.loaded==='true');}
test('owner grants exact bot; staff claims handoff; revoke clears canonical desk and logout fences UI',async()=>{
 const owner=await page(),staff=await page('staff');
 await choose(owner);await refresh(owner);
 assert.deepEqual(await owner.$$eval('#staff-user-id option',es=>es.filter(e=>e.value).map(e=>e.textContent)),['staff']);
 await owner.select('#staff-user-id',info.staff);await mutation(owner,'#grant-staff');
 await refresh(staff);await choose(staff);
 assert.equal(await staff.$('#cloud-credentials'),null);
 assert.equal(await staff.$('#staff-user-id'),null);
 assert.match(await staff.$eval('#messages',e=>e.textContent),/Synthetic support/);
 await owner.$eval('#conversation',e=>{e.value='support-chat';e.dispatchEvent(new Event('change'));});
 await owner.type('#handoff-reason','Payment needs review');await mutation(owner,'#open-handoff');
 // Staff have no composer; they open conversations from their assigned list.
 await staff.waitForFunction(()=>[...document.querySelectorAll('#conversation-list button')].some(b=>b.textContent.includes('support-chat')));
 await staff.evaluate(()=>[...document.querySelectorAll('#conversation-list button')].find(b=>b.textContent.includes('support-chat')).click());
 await refresh(staff);await staff.type('#handoff-reason','Taking over');await mutation(staff,'#claim-handoff');
 assert.match(await staff.$eval('#handoff-status',e=>e.textContent),/assigned.*AI paused/i);
 assert.equal(await staff.$('#queue'),null,'staff never get the AI queue composer');
 for(const [width,height,name] of [[1440,1000,'desktop'],[375,812,'mobile']]){
  await staff.setViewport({width,height});
  assert.equal(await staff.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await staff.screenshot({path:'/root/.local/state/assimilis-build/wahgwan/04-team-'+name+'.png',fullPage:true});
 }
 await owner.select('#staff-user-id',info.staff);await mutation(owner,'#revoke-staff');
 await refresh(staff);
 assert.equal(await staff.$$eval('#bot-list button',es=>es.length),0);
 assert.doesNotMatch(await staff.$eval('#messages',e=>e.textContent),/Synthetic support/);
 await staff.click('#logout');await staff.waitForFunction(()=>location.pathname==='/assimilis-login');
 await owner.close();await staff.close();
});
test('staff opens a transcript-free handoff and finds its resolved archive',async()=>{
 const owner=await page(),staff=await page('staff');
 await choose(owner);await refresh(owner);
 await owner.select('#staff-user-id',info.staff);await mutation(owner,'#grant-staff');
 await owner.$eval('#conversation',e=>{e.value='no-transcript';e.dispatchEvent(new Event('change'));});
 await owner.type('#handoff-reason','Review without a local transcript');await mutation(owner,'#open-handoff');
 await refresh(staff);
 await staff.click('#nav-more summary');await staff.click('nav button[data-view="handoffs"]');
 await staff.waitForSelector('#handoff-list button');
 await staff.evaluate(()=>[...document.querySelectorAll('#handoff-list button')].find(b=>b.textContent.includes('no-transcript')).click());
 await staff.waitForSelector('#claim-handoff');
 assert.doesNotMatch(await staff.$eval('#messages',e=>e.textContent),/Synthetic support/,'does not show a different conversation');
 await staff.type('#handoff-reason','Taking this request');await mutation(staff,'#claim-handoff');
 await staff.type('#handoff-reason','Resolved offline');await mutation(staff,'#resolve-handoff');
 await staff.click('#nav-more summary');await staff.click('nav button[data-view="handoffs"]');
 await staff.select('#handoff-filter','resolved');
 await staff.waitForFunction(()=>[...document.querySelectorAll('#handoff-list button')].some(b=>b.textContent.includes('no-transcript')));
 assert.doesNotMatch(await staff.$eval('#handoff-list',e=>e.textContent),/Waiting \d/,'resolved work is not still waiting');
 await staff.emulateMediaFeatures([{name:'prefers-color-scheme',value:'dark'}]);
 for(const [width,height,name]of [[1440,1000,'desktop'],[320,812,'mobile']]){
  await staff.setViewport({width,height});
  await staff.$eval('#handoff-filter',e=>e.scrollIntoView({block:'center'}));
  assert.equal(await staff.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await staff.$eval('#handoff-filter',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),true);
  await staff.screenshot({path:require('node:os').tmpdir()+'/wahgwan-archive-'+name+'.png',fullPage:true});
 }
 await staff.evaluate(()=>[...document.querySelectorAll('#handoff-list button')].find(b=>b.textContent.includes('no-transcript')).click());
 assert.match(await staff.$eval('#handoff-status',e=>e.textContent),/resolved.*Future AI admission allowed/);
 await owner.close();await staff.close();
});
test('delayed canonical desk cannot repopulate handoffs after logout',async()=>{
 const p=await page('staff');await refresh(p);
 await p.evaluate(()=>{
  const original=window.fetch.bind(window);let release;
  const gate=new Promise(r=>release=r);window.releaseDesk=release;
  window.fetch=async(url,options)=>{
   const response=await original(url,options);
   if(String(url).endsWith('/wahgwan/desk')){await response.clone().text();window.deskHeld=true;await gate;window.deskReturned=true;}
   return response;
  };
 });
 await p.click('#refresh-team');await p.waitForFunction(()=>window.deskHeld);
 // Hold navigation only so the old document's continuation can be examined.
 await p.setRequestInterception(true);p.on('request',r=>r.isNavigationRequest()&&r.url().endsWith('/assimilis-login')?r.respond({status:204}):r.continue());
 await p.click('#logout');await p.waitForFunction(()=>document.querySelector('#workspace').hidden);
 await p.evaluate(()=>window.releaseDesk());await p.waitForFunction(()=>window.deskReturned);
 await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 assert.equal(await p.$$eval('#handoff-list button',es=>es.length),0);
 assert.equal(await p.$('#team-panel'),null);
 assert.equal(await p.$eval('#workspace',e=>e.hidden),true);
 await p.close();
});
test('sales studio persists a draft through real HTTP, reloads its fields and requires separate approval',async()=>{
 const p=await page();try{
  await choose(p);await p.click('#nav [data-view=bots]');await p.waitForSelector('#sales-builder');
  const read=()=>p.evaluate(async id=>(await (await fetch('/assimilis-api/v1/wahgwan/bots/'+id+'/config')).json()).bot,info.bot);
  const initial=await read();
  await p.type('#sales-business','Fixture Services');await p.type('#sales-offers','Setup session | JMD 5000 | One-hour consultation');
  p.on('dialog',d=>d.accept());await p.click('#sales-build');
  const built=await p.$eval('#playbook-draft',e=>e.value);assert.match(built,/Fixture Services/);
  await p.$eval('#bot-name',e=>{e.value='Fixture Sales Desk';});await p.click('#save-playbook');
  await p.waitForSelector('#approve-playbook');const draft=await read();
  assert.equal(draft.approved_version,initial.approved_version);assert.equal(draft.approved_playbook,initial.approved_playbook);assert.equal(draft.playbook,built);assert.equal(draft.label,'Fixture Sales Desk');
  await p.reload();await p.waitForFunction(()=>document.body.dataset.ready==='true');await choose(p);await p.click('#nav [data-view=bots]');await p.waitForSelector('#sales-business');
  assert.equal(await p.$eval('#sales-business',e=>e.value),'Fixture Services');
  assert.equal(await p.$eval('#sales-offers',e=>e.value),'Setup session | JMD 5000 | One-hour consultation');
  await p.click('#approve-playbook');await p.waitForFunction(()=>!document.querySelector('#approve-playbook'));
  const approved=await read();assert.equal(approved.approved_playbook,built);assert.equal(approved.approved_version,draft.playbook_version);
  await p.emulateMediaFeatures([{name:'prefers-color-scheme',value:'dark'},{name:'prefers-reduced-motion',value:'reduce'}]);
  for(const width of [1440,390,320]){await p.setViewport({width,height:900});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await p.screenshot({path:'/root/workspace/wahgwan-flagship/sales-studio-'+width+'.png',fullPage:true});}
 }finally{await p.close();}
});
