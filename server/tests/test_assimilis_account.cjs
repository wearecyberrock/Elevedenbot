const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root = path.resolve(__dirname, '..');
const evidence = process.env.ASSIMILIS_EVIDENCE || '/root/.hermes/cache/scratch';
async function harness(run, prefix = '') {
 const browser = await puppeteer.launch({headless:true, executablePath:'/usr/bin/google-chrome', timeout:120000, args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--renderer-process-limit=1']});
 try {
  const page = await browser.newPage();
  await page.setViewport({width:1024,height:640});
  await page.setRequestInterception(true);
  let identity = {logged_in:true, user:'owner-fixture', auth_type:'trusted'};
  const shell = fs.readFileSync(path.join(root,'static/index.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  page.on('request', r => {
   const u = new URL(r.url());
   if (u.hostname !== 'account.test') return r.abort();
   if (prefix && !u.pathname.startsWith(prefix+'/')) return r.respond({status:404,body:''});
   const localPath = prefix ? u.pathname.slice(prefix.length) : u.pathname;
   if(localPath === '/') return r.respond({status:200,contentType:'text/html',body:shell});
   if(localPath === '/api/auth/status') return r.respond({status:200,contentType:'application/json',body:JSON.stringify(identity)});
   const asset = path.join(root,localPath);
   if(localPath.startsWith('/static/') && fs.existsSync(asset) && fs.statSync(asset).isFile()) return r.respond({status:200,body:fs.readFileSync(asset),contentType:asset.endsWith('.css')?'text/css':'text/plain'});
   return r.respond({status:404,body:''});
  });
  await page.goto('http://account.test'+prefix+'/',{waitUntil:'load'});
  await page.evaluate(()=>{window.S={activeProfile:'research-fixture',session:{profile:'session-fixture'}};window.nativeCalls=[];window.switchPanel=(p)=>window.nativeCalls.push(p);document.querySelector('#msg').value='Unsent fixture draft';});
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'static/assimilis.js'),'utf8')});
  await run(page, value=>{identity=value;});
 } finally {await browser.close();}
}
for (const prefix of ['/assimilis','/assimilis-client']) test(`direct account tab binds session for ${prefix}`,()=>harness(async page=>{
 const expected=prefix==='/assimilis'?'creator':'account';
 const selector='.rail [data-account-portal]';
 assert.ok(await page.$(selector),'A direct account tab must exist');
 assert.equal(await page.$eval(selector,e=>e.getAttribute('href')),`/assimilis-account?session=${expected}`);
 await page.click('.rail [data-panel="settings"]');await page.waitForSelector('#mainSettings #assimilisAccountMenu');
 assert.equal(await page.$eval('[data-account-action="account"]',e=>e.getAttribute('href')),`/assimilis-account?session=${expected}`);
 assert.equal(await page.$eval('#msg',e=>e.value),'Unsent fixture draft');
},prefix));

test('Settings opens straight away with the profile card at the top; no popup in between',()=>harness(async (page,setIdentity)=>{
 const anchor='.rail > [data-panel="settings"]';
 const open=async selector=>{await page.click(selector);await page.waitForSelector('#mainSettings #assimilisAccountMenu',{timeout:1500});await page.waitForFunction(()=>!document.querySelector('[data-account-user]').textContent.includes('Loading'));};
 await open(anchor);
 assert.deepEqual(await page.evaluate(()=>nativeCalls),['settings'],'one click reaches the native settings page');
 assert.equal(await page.$('dialog#assimilisAccountMenu'),null,'no dialog');
 assert.equal(await page.$eval('[data-account-user]',e=>e.textContent),'owner-fixture');
 assert.equal(await page.$eval('[data-account-profile]',e=>e.textContent),'research-fixture');
 assert.match(await page.$eval("#assimilisAccountMenu",e=>e.textContent),/Assimilis account/);
 assert.equal(await page.$eval('[data-account-action="keys"]',e=>e.getAttribute('href')),'/wahgwan#ai');
 // The fixture never shows the native page, so press the card's button directly.
 await page.$eval('[data-account-action="profiles"]',e=>e.click());
 assert.deepEqual(await page.evaluate(()=>nativeCalls),['settings','profiles']);
 await open(anchor);
 assert.equal(await page.$$eval('#assimilisAccountMenu',e=>e.length),1,'the card is reused, never duplicated');
 setIdentity({logged_in:false,user:'must-not-display',username:'also-wrong'});
 await page.evaluate(()=>{document.querySelector('[data-account-user]').textContent='Loading…';});
 await open(anchor);assert.equal(await page.$eval('[data-account-user]',e=>e.textContent),'Not signed in');
 setIdentity({logged_in:true,username:'must-not-display'});
 await page.evaluate(()=>{S.activeProfile='';S.session.profile='session-fallback';document.querySelector('[data-account-user]').textContent='Loading…';});
 await open(anchor);assert.equal(await page.$eval('[data-account-user]',e=>e.textContent),'Account unavailable');
 assert.equal(await page.$eval('[data-account-profile]',e=>e.textContent),'session-fallback');
 assert.equal(await page.$eval('#msg',e=>e.value),'Unsent fixture draft');
}));
test('identity lookup stays within the deployed Assimilis prefix',()=>harness(async page=>{
 await page.click('.rail > [data-panel="settings"]');
 await page.waitForSelector('#mainSettings #assimilisAccountMenu');
 await page.waitForFunction(()=>!document.querySelector('[data-account-user]').textContent.includes('Loading'));
 assert.equal(await page.$eval('[data-account-user]',e=>e.textContent),'owner-fixture');
},'/assimilis'));

test('navigation names are readable without hover at desktop and mobile sizes',()=>harness(async page=>{
 for (const width of [1440,800,390,320]) {
  await page.setViewport({width,height:500});
  if(width<641) await page.evaluate(()=>document.querySelector('.sidebar').classList.add('mobile-open'));
  const nav=width<641?'.sidebar-nav':'.rail';
  await page.screenshot({path:path.join(evidence,`assimilis-nav-${process.env.EVIDENCE_PHASE || 'after'}-${width}.png`)});
  for(const panel of ['chat','profiles','settings']) {
   const selector=`${nav} [data-panel="${panel}"] .as-nav-label`;
   assert.ok(await page.$(selector), `Visible text missing: ${panel} at ${width}`);
   assert.ok(await page.$eval(selector,e=>{const r=e.getBoundingClientRect(),b=e.parentElement.getBoundingClientRect();return r.width>0&&r.left>=b.left&&r.right<=b.right;}),`Label clipped: ${panel} at ${width}`);
  }
  assert.ok(await page.$eval(`${nav} > [data-panel="settings"]`,e=>e.getBoundingClientRect().bottom<=innerHeight),'Settings stays above viewport bottom');
 }
}));
test('Install Assimilis stays at the bottom outside scrolling navigation on desktop and phone',()=>harness(async page=>{
 await page.addStyleTag({path:path.join(root,'static/assimilis-install.css')});
 await page.addScriptTag({path:path.join(root,'static/pwa-startup.js')});
 await page.addScriptTag({path:path.join(root,'static/assimilis-install.js')});
 for(const [width,height] of [[1440,640],[390,700],[320,430]]){
  await page.setViewport({width,height});
  if(width<641)await page.evaluate(()=>document.querySelector('.sidebar').classList.add('mobile-open'));
  const nav=width<641?'.sidebar-nav':'.rail';
  const before=await page.$eval(nav,e=>{const install=e.querySelector('[data-dashboard-link]'),r=install.getBoundingClientRect();return {footer:install.parentElement===e,last:e.lastElementChild===install,y:r.y,bottom:r.bottom,height:r.height};});
  assert.equal(before.footer,true,'Install must not be inside the scrolling navigation');assert.equal(before.last,true,'Install is the final footer control');assert.ok(before.y>=0&&before.bottom<=height&&before.height>=44,JSON.stringify(before));
  await page.$eval(nav+' .as-nav-scroll',e=>e.scrollTop=e.scrollHeight);
  assert.equal(await page.$eval(nav+' [data-dashboard-link]',e=>e.getBoundingClientRect().y),before.y,'scrolling navigation must not move Install');
  // Native ordering can relocate nodes; the footer must repair without losing its listener.
  await page.$eval(nav,e=>e.querySelector('.as-nav-scroll').append(e.querySelector('[data-dashboard-link]')));
  await page.waitForFunction(sel=>{const n=document.querySelector(sel);return n.querySelector('[data-dashboard-link]')===n.lastElementChild;},{timeout:1500},nav);
  await page.click(nav+' [data-dashboard-link]');await page.waitForSelector('.assimilis-install-dialog[open]');await page.keyboard.press('Escape');
  assert.equal(await page.$eval('#msg',e=>e.value),'Unsent fixture draft');
  await page.screenshot({path:path.join(evidence,`install-footer-${width}.png`)});
 }
},'/assimilis'));

test('short rail keeps settings reachable while native navigation scrolls without shrinking',()=>harness(async page=>{
 await page.screenshot({path:path.join(evidence,`assimilis-account-${process.env.EVIDENCE_PHASE || 'after'}-desktop.png`)});
 const bounds = await page.$eval('.rail [data-panel="settings"]', e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};});
 assert.ok(bounds.bottom<=640 && bounds.top>=0,`Settings clipped: ${JSON.stringify(bounds)}`);
 assert.ok(await page.$eval('.rail .as-nav-scroll',e=>e.scrollHeight>e.clientHeight),'Navigation scrolls internally');
 assert.ok(await page.$eval('.rail [data-panel="chat"]',e=>e.getBoundingClientRect().height)>=44);
 await page.$eval('.rail [data-panel="logs"]',e=>e.scrollIntoView());
 await page.click('.rail [data-panel="logs"]');
 assert.deepEqual(await page.evaluate(()=>nativeCalls),['logs']);
 // Simulate native _applyTabOrder moving a button back into its container.
 await page.evaluate(()=>{const rail=document.querySelector('.rail');rail.insertBefore(rail.querySelector('[data-panel="skills"]'),rail.querySelector('.rail-spacer'));});
 await new Promise(r=>setTimeout(r,30));
 assert.ok(await page.$('.rail .as-nav-scroll [data-panel="skills"]'));
 await page.$eval('.rail .as-tools-btn',e=>e.scrollIntoView());
 await page.click('.rail .as-tools-btn');await page.waitForSelector('#assimilisToolsMenu');
 await page.keyboard.press('Escape');assert.equal(await page.$('#assimilisToolsMenu'),null);
 await page.click('.rail .advanced-toggle');await page.waitForSelector('.as-navigation input');
 await page.type('.as-navigation input','skills');
 assert.equal(await page.$$eval('.as-navigation-results button',es=>es.map(e=>e.textContent).join(',')),'Skills');
 await page.keyboard.press('Escape');assert.equal(await page.$('.as-navigation'),null);
}));
