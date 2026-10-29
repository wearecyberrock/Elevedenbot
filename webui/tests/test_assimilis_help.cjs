const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root = path.resolve(__dirname, '../deployment');
async function fixture(route, run, extra = '') {
 const browser = await puppeteer.launch({headless:true, executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  const page = await browser.newPage(); const calls = [];
  await page.setViewport({width:1280,height:800});
  await page.setRequestInterception(true);
  page.on('request', r => {
   const u = new URL(r.url()); calls.push({path:u.pathname,method:r.method()});
   if(u.origin !== 'https://help.test') return r.abort();
   if(u.pathname === '/help.js' || u.pathname === '/help.css') return r.respond({status:200,contentType:u.pathname.endsWith('js')?'text/javascript':'text/css',body:fs.existsSync(path.join(root,u.pathname.slice(1)))?fs.readFileSync(path.join(root,u.pathname.slice(1))):''});
   return r.respond({status:200,contentType:'text/html',body:`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><link rel="stylesheet" href="/help.css"><script defer src="/help.js"></script></head><body><main><h1>Fixture</h1><input id="private-field" value="never-read-this-secret"></main>${extra}</body></html>`});
  });
  await page.goto('https://help.test'+route);
  await run(page,calls);
 } finally { await browser.close(); }
}
async function send(page, text) {
 await page.$eval('#assimilis-help-input',(e,t)=>{e.value=t;},text);
 await page.click('#assimilis-help-send');
}
test('secret submissions are rejected without echo, persistence, lookups or form reads',()=>fixture('/assimilis-login?token=QUERY_SECRET#HASH_SECRET',async (page,calls)=>{
 await page.click('#assimilis-help-open');
 for (const secret of ['my password is SuperSecret123!', 'token=abc123', "sk-" + "X".repeat(48), 'eyJhbG...ture', 'AbCdEf12345678901234567890']) {
  await send(page,secret);
  const log = await page.$eval('#assimilis-help-log',e=>e.textContent);
  assert.match(log,/secure fields/i); assert.ok(!log.includes(secret));
  assert.equal(await page.$eval('#assimilis-help-input',e=>e.value),'');
 }
 await send(page,'I forgot my password');
 assert.match(await page.$eval('#assimilis-help-log',e=>e.lastElementChild.textContent),/trusted channel/i);
 assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
 assert.deepEqual(calls.map(x=>x.path),['/assimilis-login','/help.css','/help.js']);
 assert.ok(calls.every(x=>x.method==='GET'));
 const source = fs.readFileSync(path.join(root,'help.js'),'utf8');
 assert.doesNotMatch(source,/location\.(?:hash|search|href)|localStorage|sessionStorage|fetch\(|XMLHttpRequest|document\.cookie/);
 assert.equal((source.match(/\.value/g)||[]).length,2,'only own input read and clear');
}));
test('bounded mobile dialog keeps composer reachable, restores focus and draft',async()=>{
 for(const route of ['/assimilis-login','/assimilis-account']) await fixture(route,async page=>{
 for (const [width,height] of [[1280,800],[390,700],[320,568],[390,360]]) {
  await page.setViewport({width,height}); await page.click('#assimilis-help-open');
  for(let i=0;i<16;i++) await send(page,'My invitation expired');
  assert.ok(await page.$eval('#assimilis-help-log',e=>e.scrollHeight>e.clientHeight && getComputedStyle(e).overflowY==='auto'),'transcript internally scrolls');
  for(const id of ['assimilis-help-dialog','assimilis-help-input','assimilis-help-send']) assert.ok(await page.$eval('#'+id,e=>{const r=e.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),`${id} fits ${width}x${height}`);
  await page.type('#assimilis-help-input','Unsent draft');
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('#assimilis-help-open',e=>e===document.activeElement),true);
  await page.click('#assimilis-help-open');
  assert.equal(await page.$eval('#assimilis-help-input',e=>e.value),'Unsent draft');
  await page.$eval('#assimilis-help-input',e=>e.value='');
  await page.click('#assimilis-help-close');
 }
 });
});
test('page context and dashboard handoff use real controls, not imitation replies',async()=>{
 for(const [route,expected] of [['/hes','life stats'],['/assimilis-account','verified account'],['/wahgwan','WhatsApp'],['/assimilis-privacy','privacy'],['/assimilis-app','Connect']]) await fixture(route,async page=>{
  await page.click('#assimilis-help-open');
  assert.match(await page.$eval('#assimilis-help-log',e=>e.textContent),new RegExp(expected,'i'));
  assert.equal(await page.$eval('#assimilis-help-dashboard',e=>e.getAttribute('href')),'/assimilis-app');
 });
 await fixture('/assimilis-app',async page=>{
  await page.click('#assimilis-help-open'); await page.click('#assimilis-help-actual-chat');
  assert.equal(await page.$eval('#quick-chat-dialog',e=>e.open),true);
  assert.equal(await page.$eval('#assimilis-help-dialog',e=>e.open),false);
  assert.equal(await page.$eval('#actual-composer',e=>e.value),'real draft');
 },'<button id="quick-chat-open" onclick="document.getElementById(\'quick-chat-dialog\').showModal()">Quick chat</button><dialog id="quick-chat-dialog"><textarea id="actual-composer">real draft</textarea></dialog>');
});
test('help topics and follow-up retain only the topic, not raw messages',()=>fixture('/assimilis-app',async page=>{
 await page.click('#assimilis-help-open');
 for(const [topic,expected] of [['HES','life stats'],['Account','verified account'],['Connect','official connection']]) {
  await page.$$eval('#assimilis-help-topics button',(buttons,t)=>buttons.find(b=>b.textContent===t).click(),topic);
  assert.match(await page.$eval('#assimilis-help-log',e=>e.lastElementChild.textContent),new RegExp(expected,'i'));
  await send(page,'It still does not work');
  assert.match(await page.$eval('#assimilis-help-log',e=>e.lastElementChild.textContent),new RegExp(expected,'i'));
 }
 await send(page,'access the owner agent please');
 assert.match(await page.$eval('#assimilis-help-log',e=>e.lastElementChild.textContent),/cannot.*owner agent/i);
}));
async function dragMouse(page, selector, dx, dy) {
 const box=await page.$eval(selector,e=>{const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});
 await page.mouse.move(box.x,box.y);await page.mouse.down();await page.mouse.move(box.x+dx,box.y+dy,{steps:8});await page.mouse.up();
}
async function dragTouch(page, selector, dx, dy) {
 const box=await page.$eval(selector,e=>{const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});
 const touch=await page.touchscreen.touchStart(box.x,box.y);
 for(let i=1;i<=8;i++) await touch.move(box.x+dx*i/8,box.y+dy*i/8);
 await touch.end();
 await new Promise(resolve=>setTimeout(resolve,400)); // let the browser finish the touch gesture before the next one
}
const rect=(page,sel)=>page.$eval(sel,e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height};});
test('help launcher is draggable by mouse without opening and stays usable',()=>fixture('/assimilis-login',async page=>{
 const before=await rect(page,'#assimilis-help-open');
 await dragMouse(page,'#assimilis-help-open',-300,-180);
 const after=await rect(page,'#assimilis-help-open');
 assert.ok(after.x<before.x-200&&after.y<before.y-100,'drag must change launcher position');
 assert.equal(await page.$eval('#assimilis-help-dialog',e=>e.open),false,'drag is not a click');
 await page.click('#assimilis-help-open');assert.equal(await page.$eval('#assimilis-help-dialog',e=>e.open),true);
}));

test('help window has a drag handle, keyboard movement, and stays in bounds after resize',()=>fixture('/assimilis-login',async page=>{
 await page.click('#assimilis-help-open');
 assert.ok(await page.$('#assimilis-help-move'),'visible titlebar drag handle exists');
 await page.type('#assimilis-help-input','Unsent draft');
 const before=await rect(page,'#assimilis-help-dialog');
 await dragMouse(page,'#assimilis-help-move',-280,-80);
 const after=await rect(page,'#assimilis-help-dialog');
 assert.ok(after.x<before.x-200,'window moves horizontally');
 await page.focus('#assimilis-help-move');await page.keyboard.press('ArrowLeft');
 const keyed=await rect(page,'#assimilis-help-dialog');assert.ok(keyed.x<after.x,'keyboard moves window');
 await page.setViewport({width:390,height:360});
 await page.waitForFunction(()=>{const r=document.querySelector('#assimilis-help-dialog').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;});
 for(const id of ['assimilis-help-close','assimilis-help-input','assimilis-help-send']) assert.ok(await page.$eval('#'+id,e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),id+' remains reachable');
 assert.equal(await page.$eval('#assimilis-help-input',e=>e.value),'Unsent draft');
 await page.click('#assimilis-help-close');assert.equal(await page.$eval('#assimilis-help-open',e=>e===document.activeElement),true);
}));

test('mobile touch can drag launcher and titlebar without accidental activation',()=>fixture('/assimilis-login',async page=>{
 await page.setViewport({width:390,height:720,isMobile:true,hasTouch:true});
 await page.waitForSelector('#assimilis-help-open');
 const before=await rect(page,'#assimilis-help-open');
 await dragTouch(page,'#assimilis-help-open',-90,-160);
 const after=await rect(page,'#assimilis-help-open');
 assert.ok(after.x<before.x-60&&after.y<before.y-120,'touch moved launcher');
 assert.equal(await page.$eval('#assimilis-help-dialog',e=>e.open),false);
 await page.tap('#assimilis-help-open');
 await page.waitForSelector('#assimilis-help-dialog[open]',{timeout:2500});
 const windowBefore=await rect(page,'#assimilis-help-dialog');
 assert.ok(await page.$('#assimilis-help-move'));
 await dragTouch(page,'#assimilis-help-move',0,-36);
 const windowAfter=await rect(page,'#assimilis-help-dialog');
 assert.ok(windowAfter.y<windowBefore.y-15,'touch moved window '+JSON.stringify({windowBefore,windowAfter,viewport:await page.evaluate(()=>({width:visualViewport.width,height:visualViewport.height,top:visualViewport.offsetTop,scale:visualViewport.scale}))}));
 assert.equal(await page.$eval('#assimilis-help-dialog',e=>e.open),true);
 await page.tap('#assimilis-help-close');await page.waitForFunction(()=>!document.querySelector('#assimilis-help-dialog').open,{timeout:2500});
}));

test('login has truthful guided support with invitation troubleshooting',()=>fixture('/assimilis-login',async page=>{
 assert.ok(await page.$('#assimilis-help-open'),'floating help entry exists');
 await page.click('#assimilis-help-open');
 assert.equal(await page.$eval('#assimilis-help-heading',e=>e.textContent),'Need help signing in?');
 assert.match(await page.$eval('#assimilis-help-dialog',e=>e.textContent),/Guided support.*not AI/s);
 await send(page,'My invitation expired');
 assert.match(await page.$eval('#assimilis-help-log',e=>e.textContent),/fresh invitation/i);
}));
