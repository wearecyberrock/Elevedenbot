'use strict';
// Real shell and Quantgent sign-up. Local fixtures only: no broker, AI or messaging calls.
const assert=require('assert/strict'),fs=require('fs'),path=require('path'),express=require('express'),puppeteer=require('puppeteer');
const {startFixture}=require('./test_quantgent_workstation');
const {AccessService}=require('../modules/access/accessService');
const root=path.resolve(__dirname,'..');
(async()=>{
 const f=await startFixture();
 let browser;
 try{
 const access=new AccessService({file:path.join(f.root,'users.json'),env:{ SEED_DEMO_USERS: "true", DASHBOARD_USER:'hud-admin',DASHBOARD_PASS:'fixture-password'}});access.install(f.app);
 f.app.get('/api/business',(q,r)=>r.json({actor:access.public(q.actor),businesses:[]}));
 f.app.get('/api/platform/catalogue',(q,r)=>r.json({bots:[{id:'chappa',name:'Chappa',tenant:'chappa',enabled:true,accessible:true},{id:'quantgent',name:'Quantgent',tenant:'quantgent',owner_view:'/quantgent/trader',enabled:true,accessible:true}],tools:[]}));
 f.app.get('/chappa/',(q,r)=>r.send('<!doctype html><style>body{margin:0;padding:24px;background:#100c12;color:#efe6eb;font:16px system-ui}input{padding:12px}#long p{padding:24px;border-bottom:1px solid #433}iframe{width:100%;border:0}</style><h1>Command desk</h1><label>Command <input id="command"></label><div id="long">'+Array.from({length:24},(_,i)=>'<p>Finding '+i+'</p>').join('')+'</div><div id="nested"></div><script src="/eden/core.js"></script><script>let h=document.createElement("div");document.body.append(h);EdenCore.create(h);</script>'));
 f.app.get('/frame-sample',(q,r)=>r.send('<!doctype html><body style="margin:0"><div id="height" style="height:1600px">Nested settings<input id="nested-draft"></div><script src="/eden/core.js"></script><script>let h=document.createElement("div");document.body.append(h);EdenCore.create(h);</script></body>'));
 let releaseHeld,heldResponse;
 const heldRequest=new Promise(resolve=>releaseHeld=resolve);
 f.app.get('/held-workspace',(q,r)=>{heldResponse=r;releaseHeld();});
 let presentationLoads=0;
 f.app.get('/presentation-fault',(q,r)=>{presentationLoads++;r.send('<!doctype html><body><input id="working-app"><script>const core=parent.EdenWorkspace.core,original=core.setColors;core.setColors=(...args)=>{core.setColors=original;throw new Error("Optional presentation fixture");};</script></body>');});
 f.app.use(express.static(path.join(root,'public')));
  browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1280,height:720});await page.setRequestInterception(true);
  let documentFailures=0,documentAttempts=0;
  page.on('request',r=>{
   const u=new URL(r.url());
   if(u.origin===f.base&&r.resourceType()==='document'&&u.searchParams.has('eden-recovery')){
    documentAttempts++;
    if(documentFailures>0){documentFailures--;return r.abort('connectionfailed');}
   }
   return r.url().startsWith(f.base)?r.continue():r.respond({status:200,body:''});
  });
  await page.goto(f.base+'/login');await page.evaluate(async()=>fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'hud-admin',password:'fixture-password'})}));
  await page.goto(f.base+'/hub');await page.waitForFunction(()=>!!window.EdenWorkspace&&!!window.EdenConsole);
  await page.evaluate(()=>{
   window.originalCanvas=document.querySelector('#core canvas');window.originalDocument=document;
   window.corePixels=()=>{const c=document.querySelector('#core canvas'),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let hash=2166136261;for(let i=0;i<p.length;i+=16)hash=Math.imul(hash^p[i],16777619);return hash>>>0;};
  });
  const moving=async()=>{const before=await page.evaluate(()=>corePixels());await page.waitForFunction(value=>corePixels()!==value,{timeout:2000},before);};
  const frame=()=>page.frames().find(x=>x.parentFrame()===page.mainFrame());
  const stable=async()=>assert.equal(await page.evaluate(()=>document===window.originalDocument&&document.querySelector('#core canvas')===window.originalCanvas&&document.querySelectorAll('canvas.eden-core-canvas').length===1),true);
  async function open(url,selector){await page.evaluate(u=>window.EdenWorkspace.navigate(u),url);await frame().waitForSelector(selector);await page.waitForFunction(()=>!document.body.dataset.hudLoading);}
  await open('/chappa/','#command');await stable();
  await page.waitForFunction(()=>parseFloat(document.querySelector('iframe[data-eden-app]').style.height)>1800);
  const corner=await page.$eval('.hud-presence',e=>{const r=e.getBoundingClientRect();return [r.right,r.top,r.width];});assert(corner[0]>1200&&corner[1]<20&&corner[2]<=52);
  assert.equal(await frame().evaluate(()=>parent.EdenWorkspace.setPresentation({workspace:'chappa',mode:'hero',identity:{eyebrow:'CHAPPA MODE',label:'E.D.E.N.'}})),true);
  await page.waitForFunction(()=>document.querySelector('.hud-app-hero #core')?.clientWidth>160);await stable();
  assert.equal(await frame().$$('canvas.eden-core-canvas').then(x=>x.length),0,'the hero stays parent-owned');
  assert.equal(await page.$eval('#core',e=>e.dataset.coreIdentity),'E.D.E.N.');
  await page.evaluate(()=>EdenConsole.open());await page.waitForFunction(()=>EdenWorkspace.conversation());
  await page.evaluate(()=>EdenConsole.close());await page.waitForFunction(()=>!!document.querySelector('.hud-app-hero #core'));await stable();
  await frame().evaluate(()=>parent.EdenWorkspace.setPresentation({workspace:'chappa',mode:'compact'}));
  await page.waitForFunction(()=>!document.querySelector('.hud-presence').hidden);
  assert.equal(await frame().evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2),true,'app has no independent vertical scroll');
  await page.mouse.move(600,400);await page.mouse.wheel({deltaY:500});await page.waitForFunction(()=>scrollY>250);assert.equal(await frame().evaluate(()=>scrollY),0);
  // Opening Eden keeps the actual app document, typed draft, and outer page position.
  await frame().type('#command','keep this draft');await page.evaluate(()=>scrollTo(0,650));
  assert.equal(await page.$eval('#core',e=>e.dataset.paused),'false','typing in an embedded form must not freeze Eden');
  await moving();
  assert.equal(await frame().evaluate(()=>document.activeElement.id),'command','the animation resumes without moving focus or clicking');
  await frame().evaluate(()=>window.savedDoc=document);const before=await page.evaluate(()=>scrollY);
  await page.click('.hud-presence');await page.waitForFunction(()=>window.EdenWorkspace.conversation());
  await page.waitForFunction(()=>document.querySelector('.edc-core-slot #core').getBoundingClientRect().width>160);await stable();
  await page.type('#ask','help');await page.keyboard.press('Enter');await page.waitForFunction(()=>[...document.querySelectorAll('.edc-bot')].some(e=>e.textContent.includes('I can open')));
  await page.focus('#ask');assert.equal(await page.$eval('#core',e=>e.dataset.paused),'false');await moving();
  await page.type('#ask','15% of 30000');await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelector('.edc-log').textContent.includes('4,500'));
  assert.equal(await page.$$('.edc-user').then(x=>x.length),2);
  assert.equal(await page.evaluate(()=>document.querySelector('.edc-log').compareDocumentPosition(document.querySelector('.edc-form'))&Node.DOCUMENT_POSITION_FOLLOWING),4,'answers precede composer');
  fs.mkdirSync(path.join(root,'work'),{recursive:true});await page.screenshot({path:path.join(root,'work/gui-conversation.png'),fullPage:true});
  // A long response expands the document; safe renderer does not interpret HTML.
  await page.evaluate(()=>{const node=document.createElement('article');node.className='edc-msg edc-bot';const body=document.createElement('div');body.className='edc-content out-body rendered';body.append(EdenRender(Array.from({length:60},(_,i)=>'Paragraph '+i+'\n\n').join('')+'<img src=x onerror="window.hacked=true">'));node.append(body);document.querySelector('.edc-log').append(node);});
  assert.equal(await page.$eval('.edc-log',e=>e.scrollHeight<=e.clientHeight+2&&getComputedStyle(e).overflowY==='visible'),true);
  assert.equal(await page.evaluate(()=>!!window.hacked||!!document.querySelector('.edc-log img')),false);
  await page.click('.app-toolkit summary');await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>window.EdenWorkspace.conversation()),true,'Escape closes the menu first');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!window.EdenWorkspace.conversation());
  assert.equal(await frame().evaluate(()=>document===window.savedDoc&&document.querySelector('#command').value==='keep this draft'),true);
  await page.waitForFunction(y=>Math.abs(scrollY-y)<3,{},before);await stable();
  // Ctrl K from the embedded form opens the same conversation and Back closes it.
  await frame().focus('#command');await page.keyboard.down('Control');await page.keyboard.press('k');await page.keyboard.up('Control');await page.waitForFunction(()=>window.EdenWorkspace.conversation());
  await page.goBack();await page.waitForFunction(()=>!window.EdenWorkspace.conversation());assert.equal(new URL(page.url()).pathname,'/chappa/');
  await frame().evaluate(()=>document.querySelector('#long').remove());await page.waitForFunction(()=>parseFloat(document.querySelector('iframe[data-eden-app]').style.height)<600);
  await frame().evaluate(()=>{const i=document.createElement('iframe');i.src='/frame-sample';document.querySelector('#nested').append(i);});
  await page.waitForFunction(()=>parseFloat(document.querySelector('iframe[data-eden-app]').style.height)>1600);
  const nested=()=>page.frames().find(x=>x.url().endsWith('/frame-sample'));
  await nested().type('#nested-draft','nested draft');await nested().focus('#nested-draft');
  assert.equal(await page.$eval('#core',e=>e.dataset.paused),'false','nested form input keeps the shared face alive');await moving();
  await page.keyboard.down('Control');await page.keyboard.press('k');await page.keyboard.up('Control');await page.waitForFunction(()=>window.EdenWorkspace.conversation());await page.keyboard.press('Escape');await page.waitForFunction(()=>!window.EdenWorkspace.conversation());
  await page.waitForFunction(()=>document.querySelector('iframe[data-eden-app]').contentDocument.querySelector('#nested iframe').contentDocument.activeElement.id==='nested-draft');
  assert.equal(await nested().$$('canvas.eden-core-canvas').then(x=>x.length),0);
  await frame().evaluate(()=>document.querySelector('#nested').replaceChildren());await page.waitForFunction(()=>parseFloat(document.querySelector('iframe[data-eden-app]').style.height)<600);
  // Real trading sign-in stays in the same app document and renders without a second core.
  await open('/quantgent/trader','#authForm');await frame().evaluate(()=>window.savedDoc=document);
  await frame().click('#tabSignup');await frame().type('#email','gui@test.com');await frame().type('#password','fixture-password123');await frame().click('#authGo');await frame().waitForSelector('#desk:not([hidden])');
  assert.equal(await frame().evaluate(()=>document===window.savedDoc),true);await stable();
  await frame().click('[data-view=connections]');await frame().waitForSelector('#view-connections:not([hidden])');
  assert.equal(await frame().$$('canvas.eden-core-canvas').then(x=>x.length),0);
  // Small-height and phone layouts use the same document model, not a special Focus mode.
  for(const [width,height]of [[800,600],[390,844]]){
   await page.setViewport({width,height});await open('/chappa/','#command');
   await page.waitForFunction(()=>parseFloat(document.querySelector('iframe[data-eden-app]').style.height)>1800);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.mouse.move(width/2,Math.min(height-100,400));await page.mouse.wheel({deltaY:450});await page.waitForFunction(()=>scrollY>200);
   await page.click('.hud-presence');await page.waitForFunction(()=>window.EdenWorkspace.conversation());await stable();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,JSON.stringify(await page.evaluate(()=>({w:innerWidth,sw:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>[e.className,e.getBoundingClientRect().x,e.getBoundingClientRect().width]).slice(0,12)}))));await page.click('.edc-x');
  }
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await page.click('.hud-presence');await page.waitForFunction(()=>window.EdenWorkspace.conversation());
  await page.click('.hud-power');assert.equal(await page.$eval('#core canvas',e=>e.hidden),true);await page.click('.edc-x');
  await open('/studio','#newBtn');await stable();
  await page.click('.hud-presence');await page.click('.hud-power');await page.click('.edc-x');
  // One theme preference follows through to the current app.
  const theme=await frame().evaluate(()=>document.documentElement.dataset.theme);await page.evaluate(()=>document.querySelector('.app-theme').click());
  await page.waitForFunction(t=>document.querySelector('iframe[data-eden-app]').contentDocument.documentElement.dataset.theme!==t,{},theme);
  fs.mkdirSync(path.join(root,'work'),{recursive:true});await page.screenshot({path:path.join(root,'work/gui-phone.png'),fullPage:true});
  await page.setViewport({width:1280,height:720});await page.screenshot({path:path.join(root,'work/gui-desktop.png'),fullPage:true});
  // The visible Back control returns through workspace destinations, skipping
  // assistant-only history states; the ordinary browser history remains intact.
  await page.evaluate(()=>EdenWorkspace.home());
  await open('/studio','#newBtn');await open('/chappa/','#command');
  await page.evaluate(()=>EdenConsole.open());await page.evaluate(()=>EdenConsole.close());
  await page.click('.hud-back');
  await page.waitForFunction(()=>EdenWorkspace.current()==='/studio');await frame().waitForSelector('#newBtn');
  assert.equal(await page.$eval('#eden-binary',e=>e.hidden),true,'returning to another app hides the Chappa effect');
  await page.click('.hud-back');await page.waitForFunction(()=>EdenWorkspace.current()===null);await stable();
  // Blank iframe events during startup cannot turn a pending app into an error.
  await page.waitForFunction(()=>document.querySelector('iframe[data-eden-app]').contentWindow.location.href==='about:blank');
  await page.evaluate(()=>EdenWorkspace.navigate('/held-workspace'));await heldRequest;
  await page.evaluate(()=>document.querySelector('iframe[data-eden-app]').dispatchEvent(new Event('load')));
  assert.equal(await page.$eval('.hud-loading',e=>e.dataset.state),'loading');
  heldResponse.send('<!doctype html><body><input id="held-ready"></body>');
  await frame().waitForSelector('#held-ready');await page.waitForFunction(()=>!document.body.dataset.hudLoading);
  // A real interrupted document load retries only the GET navigation. Persistent
  // failures stop after two retries; manual Retry and navigating away both work.
  documentFailures=1;documentAttempts=0;
  await open('/chappa/?eden-recovery=transient','#command');
  assert.equal(documentAttempts,2,'one failed load is recovered automatically');await stable();
  documentFailures=Infinity;documentAttempts=0;
  await page.evaluate(()=>EdenWorkspace.navigate('/chappa/?eden-recovery=offline'));
  await page.waitForSelector('.hud-loading[data-state=error]',{timeout:60000});
  assert.equal(documentAttempts,3,'automatic reconnect is bounded to two retries');
  assert.equal(await page.$eval('.hud-retry',e=>e.hidden),false);await stable();
  documentFailures=0;await page.click('.hud-retry');
  await frame().waitForSelector('#command');await page.waitForFunction(()=>document.querySelector('.hud-loading').dataset.state==='ready');
  assert.equal(documentAttempts,4,'manual retry recovers the same shell');
  documentFailures=1;documentAttempts=0;
  await open('/studio?eden-recovery=whatsapp','#newBtn');
  assert.equal(documentAttempts,2,'Wahgwan Bot recovers through the shared loader too');await stable();
  await open('/presentation-fault','#working-app');
  assert.equal(await page.$eval('iframe[data-eden-app]',e=>e.hidden),false,'optional shell errors cannot hide a healthy app');
  await frame().type('#working-app','Keep the working form');
  assert.equal(presentationLoads,1,'presentation errors do not reload working app state');
  assert.match(await page.$eval('.hud-status',e=>e.textContent),/Workspace opened/);
  documentFailures=Infinity;documentAttempts=0;
  await page.evaluate(()=>EdenWorkspace.navigate('/chappa/?eden-recovery=cancel'));
  await page.waitForSelector('.hud-loading[data-state=retrying]',{timeout:20000});
  await page.evaluate(()=>EdenWorkspace.home());const cancelled=documentAttempts;
  await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,1700)));
  assert.equal(documentAttempts,cancelled,'leaving cancels pending reconnects');await stable();
  await page.goto(f.base+'/hub?open='+encodeURIComponent('/studio'));await page.waitForFunction(()=>location.pathname==='/studio'&&!!window.EdenWorkspace);await frame().waitForSelector('#newBtn');
  await page.evaluateOnNewDocument(()=>{HTMLCanvasElement.prototype.getContext=()=>null;});await page.goto(f.base+'/hub');await page.waitForFunction(()=>!!window.EdenWorkspace);await open('/studio','#newBtn');await page.click('.hud-presence');assert.equal(await page.$eval('#core',e=>e.dataset.coreUnavailable),'true');
  assert.deepEqual(errors,[]);console.log('PASS: shared and nested typing stay animated, blank loads are ignored, transport retries recover and stop/cancel safely, plus page scrolling, core morph, conversation/drafts/history, Quantgent sign-in, mobile, themes, low power and unavailable canvas.');
 }finally{
  // The fixture already owns a listening server before Chrome starts. Missing
  // Chrome must fail and exit instead of leaving the master harness waiting.
  try{if(browser)await browser.close();}
  finally{
   try{f.server.closeAllConnections();await new Promise(r=>f.server.close(r));}
   finally{fs.rmSync(f.root,{recursive:true,force:true});}
  }
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
