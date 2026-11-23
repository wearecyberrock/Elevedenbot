const test=require('node:test'),assert=require('node:assert/strict');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
test('reactor engages inline without masking UI, stealing focus, changing draft or stopping voice',async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const p=await browser.newPage();await p.setViewport({width:1440,height:900});await p.setExtraHTTPHeaders({'X-Assimilis-Owner':'owner-reactor-regression'});
  await p.goto('http://127.0.0.1:8790/classic',{waitUntil:'domcontentloaded'});await p.waitForSelector('#assimilisPresence');
  const mounted=await p.$eval('#assimilisPresence',e=>!!e.closest('.messages-shell'));assert.equal(mounted,true,'reactor must be mounted inside output area, not on body');
  assert.equal(await p.$eval('#assimilisGreeting',e=>e.textContent),'Welcome back.');
  await p.$eval('#msg',e=>e.value='Keep this draft');
  await p.screenshot({path:'/root/.hermes/cache/scratch/assimilis-reactor-ambient.png'});
  const geometry=()=>p.evaluate(()=>Object.fromEntries(['.app-titlebar','.rail','#msg'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [s,{x:r.x,y:r.y,w:r.width,h:r.height}];})));
  const before=await geometry();
  await p.click('#assimilisFaceButton');await new Promise(r=>setTimeout(r,700));
  assert.equal(await p.$eval('#assimilisPresence',e=>e.dataset.engaged),'true');
  assert.notEqual(await p.$eval('#assimilisPresence',e=>e.getAttribute('role')),'dialog');
  assert.equal(await p.$eval('#assimilisPresence',e=>e.hasAttribute('aria-modal')),false);
  const after=await geometry();for(const s of Object.keys(before))for(const k of ['x','y','w','h'])assert.ok(Math.abs(before[s][k]-after[s][k])<2,`${s} ${k} moved`);
  assert.equal(await p.$eval('.layout',e=>getComputedStyle(e).filter),'none');
  assert.equal(await p.$eval('.app-titlebar',e=>getComputedStyle(e).opacity),'1');
  assert.equal(await p.$eval('#msg',e=>e.value),'Keep this draft');
  assert.equal(await p.$eval('#assimilisReactorDot',e=>Number(e.getAttribute('cy'))<256),true,'dot belongs in upper A opening');
  await p.screenshot({path:'/root/.hermes/cache/scratch/assimilis-reactor-desktop.png'});
  await p.evaluate(()=>{window._voiceModeActive=()=>true;window._voiceModeDeactivate=()=>window.__reactorStopped=true;document.getElementById('voiceModeIndicator').className='voice-mode-indicator listening';});
  await p.waitForFunction(()=>document.getElementById('assimilisMood').textContent==='Listening');
  await p.keyboard.press('Escape');await new Promise(r=>setTimeout(r,800));
  assert.equal(await p.evaluate(()=>!!window.__reactorStopped),false,'hiding visual must not stop voice');
  assert.equal(await p.$eval('#assimilisPresence',e=>e.dataset.engaged),'false');
  await p.click('#assimilisFaceButton');await new Promise(r=>setTimeout(r,700));await p.click('#asStopVoice');
  assert.equal(await p.evaluate(()=>window.__reactorStopped),true);
  await p.evaluate(()=>window._voiceModeActive=()=>false);await p.keyboard.press('Escape');
  await p.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  assert.equal(await p.$eval('.as-reactor-ring-outer',e=>getComputedStyle(e).animationName),'none');
  for(const [width,height] of [[768,1024],[390,844]]){
   await p.setViewport({width,height});await p.click('#assimilisFaceButton');await new Promise(r=>setTimeout(r,700));
   const r=await p.$eval('#assimilisPresence',e=>{const b=e.getBoundingClientRect();return {left:b.left,right:b.right,bottom:b.bottom};});
   assert.ok(r.left>=0&&r.right<=width&&r.bottom<=height,JSON.stringify(r));
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await p.screenshot({path:`/root/.hermes/cache/scratch/assimilis-reactor-${width}.png`});await p.keyboard.press('Escape');
  }
  // Geometry fixture only: no model request, fabricated conversation, or saved history.
  await p.setViewport({width:1440,height:900});await p.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
  await p.evaluate(()=>{document.getElementById('emptyState').hidden=true;const inner=document.getElementById('msgInner');const f=document.createElement('div');f.id='reactorScrollFixture';f.style.height='3000px';f.textContent='Temporary geometry test';inner.appendChild(f);const m=document.getElementById('messages');m.scrollTop=240;m.dispatchEvent(new Event('scroll'));});
  await p.hover('#messages');await p.mouse.wheel({deltaY:-1200});await new Promise(r=>setTimeout(r,350));
  const scrollBefore=await p.$eval('#messages',e=>e.scrollTop);
  assert.equal(await p.$eval('#messages',e=>e.scrollTop+e.clientHeight<e.scrollHeight-80),true,'fixture must be reading older messages, not pinned to latest');
  await p.click('#assimilisFaceButton');await new Promise(r=>setTimeout(r,750));
  const scrollAfter=await p.$eval('#messages',e=>e.scrollTop);
  assert.ok(Math.abs(scrollAfter-scrollBefore)<2,`older-message scroll position changed: ${scrollBefore} -> ${scrollAfter}`);
  await p.keyboard.press('Escape');await new Promise(r=>setTimeout(r,750));
  assert.ok(Math.abs((await p.$eval('#messages',e=>e.scrollTop))-scrollBefore)<2,'ambient transition changed reading position');
  const ambientDuration=await p.$eval('.as-reactor-ring-outer',e=>getComputedStyle(e).animationDuration);assert.equal(ambientDuration,'64s');
  const transformBefore=await p.$eval('.as-reactor-ring-outer',e=>getComputedStyle(e).transform);await new Promise(r=>setTimeout(r,250));assert.notEqual(await p.$eval('.as-reactor-ring-outer',e=>getComputedStyle(e).transform),transformBefore,'reactor must actually animate');
  const other=await browser.newPage();await other.bringToFront();await new Promise(r=>setTimeout(r,100));
  assert.equal(await p.$eval('#assimilisPresence',e=>e.dataset.sleeping),'true');
  assert.equal(await p.$eval('.as-reactor-ring-outer',e=>getComputedStyle(e).animationPlayState),'paused');
  await p.bringToFront();await other.close();
 }finally{await browser.close();}
});
