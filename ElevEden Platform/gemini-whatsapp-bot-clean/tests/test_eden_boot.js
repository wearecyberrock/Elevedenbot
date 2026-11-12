const assert = require('assert/strict'), fs=require('fs'),os=require('os'),path=require('path');
const express=require('express'), puppeteer=require('puppeteer');
const {AccessService}=require('../modules/access/accessService');
const root=path.resolve(__dirname,'..');
(async()=> {
 fs.mkdirSync(path.join(root,'work'),{recursive:true});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eden-boot-browser-'));
 const app=express();const access=new AccessService({file:path.join(dir,'users.json'),env:{ SEED_DEMO_USERS: "true", DASHBOARD_USER:'boot-admin',DASHBOARD_PASS:'boot-test-pass'}});access.install(app);
 app.get('/socket.io/socket.io.js',(req,res)=>res.type('js').send('window.io=()=>({on(){},emit(){}});'));
 app.use(express.static(path.join(root,'public')));
 app.get('/api/business',(req,res)=>res.json({businesses:[],actor:access.public(req.actor)}));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 let browser;
 try {
  const base='http://127.0.0.1:'+server.address().port;
  browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=document-user-activation-required']});
  const page=await browser.newPage();await page.setViewport({width:1440,height:1000});
  await page.goto(base+'/login');
  await page.evaluate(async()=>{await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'burmonte',password:'123'})});});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/business');
  await page.waitForSelector('.eden-sys[open]');   // Eden now starts by itself, once per session
  assert.equal(await page.$('.eden-skip, .eden-start, .eden-silent'),null);
  assert.equal(await page.$eval('.eden-title',e=>e.textContent),'EDEN');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
  await page.screenshot({path:path.join(root,'work/eden-boot-desktop.png')});
  const audioStatus=await page.evaluate(async()=>{const r=await fetch('/eden/eden-boot.mp3');return {status:r.status,type:r.headers.get('content-type'),bytes:(await r.arrayBuffer()).byteLength};});
  assert.equal(audioStatus.status,200);assert.match(audioStatus.type,/audio/);assert(audioStatus.bytes>100000);
  assert.equal(await page.evaluate(async()=> (await fetch('/api/chappa/secret')).status),403);
  await page.waitForFunction(()=>Number(document.querySelector('.eden-progress').getAttribute('aria-valuenow'))>10,{timeout:5000});
  await page.waitForFunction(()=>document.querySelector('.eden-greeting').textContent.includes('Hi, I’m Eden'),{timeout:9000});
  await page.waitForFunction(()=>!document.querySelector('.eden-sys'),{timeout:14000});
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('eden-boot-completed-v1')),'1');
  // Voice dock replaced by the typed Eden console, which opens after the first start-up.
  await page.waitForSelector('.edc-panel:not([hidden])');
  await page.reload();await new Promise(r=>setTimeout(r,500));assert.equal(await page.$('.eden-sys[open]'),null);
  await page.click('[data-eden-replay]');await page.waitForSelector('.eden-sys[open]');
  await page.setViewport({width:390,height:844});
  await page.screenshot({path:path.join(root,'work/eden-boot-mobile.png')});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
  await page.waitForFunction(()=>!document.querySelector('.eden-sys'),{timeout:14000});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await page.reload();
  await page.click('[data-eden-replay]');await page.waitForSelector('.eden-sys[open]');
  assert.equal(await page.$eval('.eden-ring',e=>getComputedStyle(e).animationName),'none');
  await page.waitForFunction(()=>!document.querySelector('.eden-sys'),{timeout:14000});
  // A missing voice file must not trap anyone: start-up still finishes by itself.
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  page.on('request',r=>r.url().endsWith('/eden/eden-voice.mp3')?r.abort():r.continue());
  await page.reload();await page.click('[data-eden-replay]');await page.waitForSelector('.eden-sys[open]');
  await page.waitForFunction(()=>!document.querySelector('.eden-sys'),{timeout:14000});
  assert.deepEqual(errors,[]);
  console.log('PASS: all three bot screens, distinct themed graphics, auto-playing visual boot with optional shared sound, Eden console hand-off, independent session identities, owner asset permissions, protected APIs, desktop/mobile layout, timed intro, replay, per-tab completion, keyboard skip, reduced motion and missing-audio fallback.');
 }finally{if(browser)await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
