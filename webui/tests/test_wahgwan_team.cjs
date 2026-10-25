'use strict';
// Real frontend + disposable HTTPS WSGI backend. No live accounts/providers.
const {test,before,after,afterEach}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const readline=require('node:readline');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
let fixture,browser,info;
const contexts=[],pageErrors=[];
before(async()=>{
 fixture=spawn('/usr/bin/python3',['-B',__dirname+'/wahgwan_setup_fixture.py'],{env:process.env,stdio:['ignore','pipe','pipe']});
 info=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Disposable fixture startup exceeded 15s')),15000);
  const lines=readline.createInterface({input:fixture.stdout});
  fixture.stderr.pipe(process.stderr);
  lines.once('line',line=>{clearTimeout(timer);lines.close();try{resolve(JSON.parse(line));}catch(error){reject(error);}});
  fixture.once('error',error=>{clearTimeout(timer);reject(error);});
  fixture.once('exit',code=>{clearTimeout(timer);reject(Error('fixture exit '+code));});
 });
 browser=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--ignore-certificate-errors']});
});
afterEach(async()=>{
 for(const context of contexts.splice(0))await context.close();
 assert.deepEqual(pageErrors.splice(0),[],'Actual frontend must not emit uncaught page errors');
});
after(async()=>{
 if(browser)await browser.close();
 if(fixture&&fixture.exitCode===null&&fixture.signalCode===null){
  await new Promise(resolve=>{const timer=setTimeout(()=>{fixture.kill('SIGKILL');resolve();},8000);fixture.once('exit',()=>{clearTimeout(timer);resolve();});fixture.kill('SIGTERM');});
 }
});
async function page(who=''){
 const context=await browser.createBrowserContext();contexts.push(context);const p=await context.newPage();p.setDefaultTimeout(15000);p.on('pageerror',error=>pageErrors.push(error.message));
 await p.goto(info.origin+'/__fixture/login'+(who?'?'+who:''));await p.goto(info.origin+'/wahgwan');
 await p.waitForFunction(()=>document.body.dataset.ready==='true');return p;
}
async function choose(p){await p.select('#account-select',info.cloud);await p.select('#bot-select',info.bot);}
async function refresh(p){await p.click('#refresh-team');await p.waitForFunction(()=>document.querySelector('#team-status')?.dataset.loaded==='true');}
async function mutation(p,id){await p.click(id);await p.waitForFunction(()=>document.querySelector('#team-status')?.dataset.loaded==='true');}
test('owner grants exact bot; staff claims handoff; revoke clears canonical desk and logout fences UI',async()=>{
 const owner=await page(),staff=await page('staff');
 await choose(owner);await refresh(owner);
 assert.deepEqual(await owner.$$eval('#staff-user-id option',es=>es.filter(e=>e.value).map(e=>e.textContent)),['staff']);
 await owner.select('#staff-user-id',info.staff);await mutation(owner,'#grant-staff');
 await refresh(staff);await choose(staff);
 await staff.waitForFunction(()=>document.querySelector('#messages').textContent.includes('Synthetic support'));
 assert.equal(await staff.$('#cloud-credentials'),null);
 assert.equal(await staff.$('#staff-user-id'),null);
 assert.match(await staff.$eval('#messages',e=>e.textContent),/Synthetic support/);
 await owner.$eval('#conversation',e=>{e.value='support-chat';e.dispatchEvent(new Event('change'));});
 await owner.type('#handoff-reason','Payment needs review');await mutation(owner,'#open-handoff');
 await staff.$eval('#conversation',e=>{e.value='support-chat';e.dispatchEvent(new Event('change'));});
 await refresh(staff);await staff.type('#handoff-reason','Taking over');await mutation(staff,'#claim-handoff');
 assert.match(await staff.$eval('#handoff-status',e=>e.textContent),/assigned.*AI paused/i);
 assert.equal(await staff.$eval('#queue',e=>e.disabled),true);
 await refresh(owner);await owner.select('#staff-user-id',info.staff);await owner.type('#handoff-reason','Owner reassignment');await mutation(owner,'#assign-handoff');
 await refresh(staff);
 assert.match(await staff.$eval('#handoff-timer',e=>e.textContent),/Waiting.*snapshot/i);
 assert.match(await staff.$eval('#team-audit',e=>e.textContent),/handoff_assign/);
 for(const [width,height,name] of [[1440,1000,'desktop'],[375,812,'mobile']]){
  await staff.setViewport({width,height});
  assert.equal(await staff.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(name==='mobile'){
   await staff.$eval('#resolve-handoff',e=>e.scrollIntoView({block:'center'}));
   assert.equal(await staff.$eval('#resolve-handoff',e=>{const b=e.getBoundingClientRect(),p=e.closest('.pane').getBoundingClientRect();return b.top>=p.top&&b.bottom<=p.bottom;}),true);
  }
  await staff.screenshot({path:'/root/.local/state/assimilis-build/wahgwan/04-team-'+name+'.png',fullPage:true});
 }
 await owner.select('#staff-user-id',info.staff);await mutation(owner,'#revoke-staff');
 await refresh(staff);
 assert.equal(await staff.$$eval('#bot-list button',es=>es.length),0);
 assert.doesNotMatch(await staff.$eval('#messages',e=>e.textContent),/Synthetic support/);
 await staff.click('#logout');await staff.waitForFunction(()=>location.pathname==='/assimilis-login');
 await owner.close();await staff.close();
});

test('context exit releases team refresh ownership and late desk response cannot repaint logout',async()=>{
 const p=await page();await choose(p);await refresh(p);
 await p.evaluate(()=>{
  const original=fetch.bind(window);let release;window.teamGate=new Promise(r=>release=r);window.releaseTeam=release;
  window.fetch=async(url,options)=>{const response=await original(url,options);if(String(url).endsWith('/desk')){await response.clone().text();window.teamHeld=true;await window.teamGate;}return response;};
 });
 await p.click('#refresh-team');await p.waitForFunction(()=>window.teamHeld===true);
 await p.select('#account-select',info.mail);
 assert.equal(await p.$eval('#refresh-team',e=>e.disabled),false,'context exit must release abandoned team controls');
 await p.click('#logout');await p.waitForFunction(()=>location.pathname==='/assimilis-login');
 assert.equal(await p.$('#team-panel'),null);await p.close();
});

test('clean clone and reviewed metadata versions exercise actual HTTP without copying conversations',async()=>{
 const p=await page();await choose(p);
 assert.ok(await p.$('#bot-settings'),'Selected bot must have a metadata/version editor');
 await p.$eval('#bot-settings',e=>e.open=true);
 await p.type('#clone-label','Clean synthetic copy');await p.click('#clone-bot');
 await p.waitForFunction(()=>document.querySelector('#bot-metadata-status')?.textContent.includes('verified'));
 assert.equal(await p.$eval('#edit-bot-label',e=>e.value),'Clean synthetic copy');
 assert.doesNotMatch(await p.$eval('#messages',e=>e.textContent),/Synthetic support/);
 await p.$eval('#edit-bot-playbook',e=>e.value='Reviewed copy instructions');await p.click('#save-bot-edit');
 await p.waitForFunction(()=>document.querySelector('#bot-metadata-status')?.textContent.includes('version 2'));
 await p.click('#load-bot-versions');
 await p.waitForSelector('#bot-version-list button');
 assert.equal(await p.$$eval('#bot-version-list button',es=>es.length),2);
 await p.click('#bot-version-list button');
 assert.equal(await p.$eval('#edit-bot-playbook',e=>e.value),'Synthetic test instructions.');
 await p.click('#save-bot-edit');
 await p.waitForFunction(()=>document.querySelector('#bot-metadata-status')?.textContent.includes('version 3'));
 for(const [width,height,name]of [[1440,1000,'desktop'],[320,812,'mobile']]){
  await p.setViewport({width,height});await p.$eval('#save-bot-edit',e=>e.scrollIntoView({block:'center'}));
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await p.$eval('#save-bot-edit',e=>{const b=e.getBoundingClientRect(),pane=e.closest('.pane').getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=pane.top&&b.bottom<=pane.bottom;}),true);
  await p.screenshot({path:'/root/.local/state/assimilis-build/wahgwan/04-config-'+name+'.png',fullPage:true});
 }
 await p.click('#logout');await p.waitForFunction(()=>location.pathname==='/assimilis-login');
 await p.close();
});

test('clone navigation cannot select a stale bot after leaving its delayed account readback',async()=>{
 const p=await page();await choose(p);await p.$eval('#bot-settings',e=>e.open=true);
 await p.evaluate((cloud,mail)=>{
  const original=fetch.bind(window);let release;window.cloneGate=new Promise(r=>release=r);window.releaseClone=release;
  window.mailReads=0;
  window.fetch=async(url,options)=>{if(String(url).includes(mail+'/connection'))window.mailReads++;const response=await original(url,options);if(String(url).includes('/messages?account_id=')&&!String(url).includes(cloud)&&!String(url).includes(mail)){await response.clone().text();window.cloneHeld=true;await window.cloneGate;}return response;};
 },info.cloud,info.mail);
 await p.type('#clone-label','Delayed clean copy');await p.click('#clone-bot');
 await p.waitForFunction(()=>window.cloneHeld===true);
 await p.select('#account-select',info.mail);await p.evaluate(()=>window.releaseClone());
 await new Promise(r=>setTimeout(r,150));
 assert.equal(await p.$eval('#account-select',e=>e.value),info.mail);
 assert.equal(await p.$eval('#bot-select',e=>e.value),'');
 assert.equal(await p.$('#bot-settings'),null);
 assert.equal(await p.evaluate(()=>window.mailReads),1,'stale clone continuation must not invalidate/reload the newly selected account');
 await p.close();
});

test('conversation exit releases delayed metadata controls and late history cannot repaint',async()=>{
 const p=await page();await choose(p);await p.$eval('#bot-settings',e=>e.open=true);
 await p.waitForSelector('#conversation-list button');
 await p.evaluate(()=>{
  const original=fetch.bind(window);let release;window.versionGate=new Promise(r=>release=r);window.releaseVersion=release;
  window.fetch=async(url,options)=>{const response=await original(url,options);if(String(url).endsWith('/bot-versions')){await response.clone().text();window.versionHeld=true;await window.versionGate;}return response;};
 });
 await p.click('#load-bot-versions');await p.waitForFunction(()=>window.versionHeld===true);
 await p.click('#conversation-list button');
 assert.equal(await p.$eval('#save-bot-edit',e=>e.disabled),false,'context exit must release abandoned metadata controls');
 await p.evaluate(()=>window.releaseVersion());await new Promise(r=>setTimeout(r,100));
 assert.equal(await p.$$eval('#bot-version-list button',es=>es.length),0);
 await p.close();
});

test('logout fences a committed handoff mutation and its late readback',async()=>{
 const p=await page();await choose(p);await refresh(p);
 await p.$eval('#conversation',e=>{e.value='logout-race-chat';e.dispatchEvent(new Event('change'));});
 await p.evaluate(()=>{
  const original=fetch.bind(window);let releaseMutation,releaseLogout;
  window.mutationGate=new Promise(r=>releaseMutation=r);window.releaseMutation=releaseMutation;
  window.logoutGate=new Promise(r=>releaseLogout=r);window.releaseLogout=releaseLogout;
  window.fetch=async(url,options)=>{const response=await original(url,options);if(String(url).endsWith('/handoffs')){await response.clone().text();window.mutationHeld=true;await window.mutationGate;}if(String(url).endsWith('/logout')){await response.clone().text();window.logoutHeld=true;await window.logoutGate;}return response;};
 });
 await p.type('#handoff-reason','Hold from actual committed request');await p.click('#open-handoff');
 await p.waitForFunction(()=>window.mutationHeld===true);await p.click('#logout');
 await p.waitForFunction(()=>window.logoutHeld===true);
 await p.evaluate(()=>window.releaseMutation());await new Promise(r=>setTimeout(r,100));
 assert.equal(await p.$eval('#workspace',e=>e.hidden),true);
 assert.equal(await p.$('#team-panel'),null);
 assert.equal(await p.$$eval('#bot-list button',es=>es.length),0);
 await p.evaluate(()=>window.releaseLogout());await p.waitForFunction(()=>location.pathname==='/assimilis-login');
 await p.close();
});

test('local setup guide explains missing prerequisites and closes using the keyboard',async()=>{
 const p=await page();
 assert.ok(await p.$('#workspace-help'),'Usable setup needs local prerequisite instructions');
 await p.$eval('#workspace-help summary',e=>e.focus());await p.keyboard.press('Enter');
 assert.equal(await p.$eval('#workspace-help',e=>e.open),true);
 assert.match(await p.$eval('#workspace-help',e=>e.textContent),/operator.*privately.*Google OAuth app/i);
 assert.match(await p.$eval('#workspace-help',e=>e.textContent),/never.*chat/i);
 await p.keyboard.press('Enter');assert.equal(await p.$eval('#workspace-help',e=>e.open),false);
 await p.close();
});

test('scoped handoff queue discovers conversations without messages and retains a resolved archive',async()=>{
 const p=await page();await choose(p);await refresh(p);
 await p.$eval('#conversation',e=>{e.value='queue-only-conversation';e.dispatchEvent(new Event('change'));});
 await p.type('#handoff-reason','Discoverable without a transcript');await mutation(p,'#open-handoff');
 assert.ok(await p.$('#handoff-queue-filter'),'A real handoff needs discoverable queue/archive navigation');
 await p.$eval('#conversation',e=>{e.value='different-context';e.dispatchEvent(new Event('change'));});
 assert.match(await p.$eval('#handoff-queue',e=>e.textContent),/queue-only-conversation/);
 await p.$eval('#handoff-queue button',e=>e.focus());await p.keyboard.press('Enter');
 await p.waitForFunction(()=>document.querySelector('#conversation').value==='queue-only-conversation');
 assert.match(await p.$eval('#handoff-status',e=>e.textContent),/waiting.*AI paused/i);
 await p.type('#handoff-reason','Resolved without any customer send');await mutation(p,'#resolve-handoff');
 assert.doesNotMatch(await p.$eval('#handoff-queue',e=>e.textContent),/queue-only-conversation/);
 await p.select('#handoff-queue-filter','resolved');
 assert.match(await p.$eval('#handoff-queue',e=>e.textContent),/queue-only-conversation.*resolved/i);
 await p.$eval('#conversation',e=>{e.value='different-context';e.dispatchEvent(new Event('change'));});
 await p.click('#handoff-queue button');
 await p.waitForFunction(()=>document.querySelector('#conversation').value==='queue-only-conversation');
 assert.match(await p.$eval('#handoff-status',e=>e.textContent),/resolved.*Future AI admission allowed/i);
 assert.equal(await p.$$eval('#messages .message',es=>es.length),0,'Queue navigation must not invent a transcript');
 await p.click('#logout');await p.waitForFunction(()=>location.pathname==='/assimilis-login');
 assert.equal(await p.$('#handoff-queue'),null);await p.close();
});
