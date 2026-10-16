const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict'),express=require('express'),puppeteer=require('puppeteer');
const {AccessService}=require('../modules/access/accessService');const root=path.resolve(__dirname,'..');fs.mkdirSync(path.join(root,'work'),{recursive:true});
(async()=>{
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dashboard-entry-'));const app=express();const access=new AccessService({file:path.join(dir,'users.json'),env:{ SEED_DEMO_USERS: "true", DASHBOARD_USER:'test-admin',DASHBOARD_PASS:'test-pass'}});access.install(app);
const runtime=require('../modules/platform/createPlatform').createPlatform({root:path.join(dir,'platform'),env:{}});
require('../modules/platform/createPlatform').syncBusiness(runtime,{id:'primary',label:'BURMONTE',playbook:'Business SOP',credentials:[]});
require('../modules/platform/routes').installPlatformRoutes(app,runtime);
require('../modules/access/botRoutes').installBotRoutes(app,{runtime,access});
app.get('/socket.io/socket.io.js',(req,res)=>res.type('js').send('window.__dashboardSocketEvents={};window.__dashboardSocketWrites=[];window.io=()=>({on:(name,fn)=>(window.__dashboardSocketEvents[name]||=[]).push(fn),emit:(name,data)=>window.__dashboardSocketWrites.push({name,data})});'));
app.get('/burmonte',(req,res)=>res.sendFile(path.join(root,'public/index.html')));
app.get('/pairing-layout-fixture',(req,res)=>res.type('html').send('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}iframe{display:block;width:100%;border:0}</style></head><body><iframe id="pairingFrame" data-eden-app src="/burmonte" title="Pairing layout fixture"></iframe><script src="/eden/frame.js"></script><script>EdenFrame.fit(document.getElementById("pairingFrame"));</script></body></html>'));
app.use(express.static(path.join(root,'public')));app.get('/api/business',(req,res)=>res.json({actor:access.public(req.actor),businesses:[{id:'primary',label:'BURMONTE',status:'disconnected'}]}));
app.get('/api/business/primary/chats',(req,res)=>res.json({chats:{'customer@lid':[{role:'user',text:'Hello again'},{role:'assistant',text:'Welcome back'}]},attention:{},closed:[]}));app.get('/api/business/primary/staff',(req,res)=>res.json({users:[]}));app.get('/api/business/primary/admin-numbers',(req,res)=>res.json({adminNumbers:[]}));
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium',headless:true,args:['--no-sandbox','--autoplay-policy=document-user-activation-required']});
try{
const page=await browser.newPage();const errors=[];page.on('pageerror',e=>{errors.push(e.message);});await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith(base)?r.continue():r.respond({status:200,body:''}));
await page.evaluateOnNewDocument(()=>{document.addEventListener('DOMContentLoaded',()=>{const style=document.createElement('style');style.textContent='button{transition:none!important}';document.head.append(style);});window.SpeechRecognition=class {constructor(){window.testRecognition=this;}start(){}abort(){this.onend?.();}};});
async function skip(){await page.waitForSelector('.eden-boot[open]');assert.equal(await page.$eval('#credentials',e=>e.hidden),true);await page.click('.eden-skip');await page.waitForSelector('#credentials:not([hidden])');}
async function checkPairingCard(){
  const pairing=await browser.newPage();pairing.on('pageerror',e=>errors.push(e.message));
  await pairing.setRequestInterception(true);pairing.on('request',r=>r.url().startsWith(base)?r.continue():r.respond({status:200,body:''}));
  await pairing.evaluateOnNewDocument(()=>{localStorage.setItem('burmonte_tab','settings');window.__pairingAlerts=[];window.alert=text=>window.__pairingAlerts.push(text);});
  try{
    await pairing.goto(base+'/pairing-layout-fixture');
    await pairing.waitForFunction(()=>document.querySelector('#pairingFrame').contentWindow.__dashboardSocketEvents?.pairing_code);
    const frame=pairing.frames().find(f=>new URL(f.url()).pathname==='/burmonte');
    const image='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="white"/><path d="M24 24h60v60H24zM156 24h60v60h-60zM24 156h60v60H24z" fill="black"/></svg>');
    async function fits(width,state){
      await pairing.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const result=await frame.evaluate(()=>{
        const card=document.querySelector('.panel.qr').getBoundingClientRect();
        const selectors=['.qrframe','#qrcode','.pairing-block','.pairing-row','#pairPhoneInput','#getPairCodeBtn','.pairing-links','.pairing-links a','#pairCodeBox'];
        const outside=selectors.flatMap(s=>[...document.querySelectorAll(s)]).filter(e=>e.getClientRects().length).filter(e=>{const r=e.getBoundingClientRect();return r.left<card.left-1||r.right>card.right+1||r.bottom>card.bottom+1;}).map(e=>e.id||e.className||e.tagName);
        const qr=document.querySelector('.qrframe').getBoundingClientRect(),button=document.getElementById('getPairCodeBtn');
        return {outside,square:Math.abs(qr.width-qr.height)<=1,buttonFits:button.scrollWidth<=button.clientWidth+1,nowrap:getComputedStyle(button).whiteSpace==='nowrap',pageFits:document.documentElement.scrollWidth<=innerWidth};
      });
      assert.deepEqual(result,{outside:[],square:true,buttonFits:true,nowrap:true,pageFits:true},'pairing fits '+width+'px '+state);
      assert(await pairing.evaluate(()=>{const f=document.getElementById('pairingFrame'),d=f.contentDocument;return f.getBoundingClientRect().height+2>=d.body.getBoundingClientRect().height;}),'outer frame contains pairing '+width+'px '+state);
    }
    for(const width of [1280,1100,1024,980,960,390,320]){
      await pairing.setViewport({width,height:720});
      await frame.evaluate(url=>{document.getElementById('pairCodeBox').style.display='none';document.getElementById('getPairCodeBtn').textContent='Get Code';document.getElementById('getPairCodeBtn').disabled=false;for(const fn of window.__dashboardSocketEvents.qr)fn(url);document.getElementById('qrAge').textContent='Code refreshed 0s ago. It renews on its own.';},image);
      await frame.waitForFunction(()=>document.getElementById('qrcode').complete&&document.getElementById('qrcode').naturalWidth>0);
      await pairing.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await fits(width,'QR');
      const initialHeight=await pairing.$eval('#pairingFrame',e=>e.getBoundingClientRect().height);
      await frame.evaluate(()=>{const b=document.getElementById('getPairCodeBtn');b.textContent='Requesting...';b.disabled=true;});
      await fits(width,'requesting');
      await frame.evaluate(()=>{for(const fn of window.__dashboardSocketEvents.pairing_code)fn({code:'ABCD-1234'});});
      await pairing.waitForFunction(h=>document.getElementById('pairingFrame').getBoundingClientRect().height>h+20,{},initialHeight);
      await fits(width,'code');
      await frame.evaluate(()=>{document.getElementById('pairCodeBox').style.display='none';});
      await pairing.waitForFunction(h=>document.getElementById('pairingFrame').getBoundingClientRect().height<=h+2,{},initialHeight);
      await frame.evaluate(()=>{for(const fn of window.__dashboardSocketEvents.pairing_code_error)fn({error:'Mock pairing unavailable'});});
      assert.equal(await frame.evaluate(()=>window.__pairingAlerts.at(-1)),'Pairing Code Error: Mock pairing unavailable');
      assert.equal(await frame.$eval('#getPairCodeBtn',e=>e.disabled),false);
      await fits(width,'error');
      await frame.evaluate(()=>{showTab('live');showTab('settings');});
    }
    assert.equal(await frame.evaluate(()=>window.__dashboardSocketWrites.filter(e=>e.name==='request_pairing_code').length),0,'rendering and navigation never request pairing');
  }finally{await pairing.close();}
}
await page.goto(base+'/chappa/');assert(page.url().includes('bot=chappa'));await page.waitForSelector('.eden-chappa[open]');assert.equal(await page.$eval('.eden-title',e=>e.textContent),'CHAPPA');await skip();
await page.goto(base+'/login');await page.waitForSelector('.eden-sys[open]');assert.equal(await page.$eval('#credentials',e=>e.hidden),true);assert.equal(await page.evaluate(async()=> (await fetch('/eden/eden-boot.mp3')).status),200);assert.equal(await page.evaluate(async()=> (await fetch('/api/business')).status),401);assert.equal(await page.$('.eden-skip, .eden-start'),null);await page.waitForFunction(()=>document.querySelector('.eden-greeting').textContent.includes('Hi, I’m Eden'),{timeout:9000});await page.waitForSelector('#credentials:not([hidden])',{timeout:14000});
await page.click('#voice');await page.evaluate(()=>window.testRecognition.onresult({results:[[{transcript:'login as creator'}]]}));assert.equal(await page.$eval('[data-role=admin]',e=>e.getAttribute('aria-pressed')),'true');await page.click('[data-role=owner]');
await page.$eval('#username',e=>e.value='');await page.type('#username','burmonte');await page.type('#password','123');await Promise.all([page.waitForNavigation(),page.click('#login button')]);assert(page.url().endsWith('/hub'));
// Home: owners see the three apps (no System); Chappa is locked for this owner.
await page.waitForFunction(()=>document.querySelector('#apps .tile.locked h3')?.textContent==='Chappa');assert.deepEqual(await page.$$eval('#apps .tile h3',e=>e.map(x=>x.textContent)),['Wahgwan Bot','Chappa','Quantgent']);assert.equal(await page.$('.app-nav a[href="/system"]'),null);assert.equal(await page.$eval('.app-admin',e=>e.hidden),true);
// Eden console refuses an app the owner can't open, without leaving Home.
await page.waitForFunction(()=>!!window.EdenConsole);await page.evaluate(()=>window.EdenConsole.ask('open chappa'));await page.waitForFunction(()=>[...document.querySelectorAll('.edc-bot')].some(b=>b.textContent.includes('permission for Chappa')));assert(page.url().endsWith('/hub'));
// Wahgwan Bot lists Burmonte as the flagship bot; owners get no New bot button.
await page.evaluate(()=>window.EdenConsole.ask('open my whatsapp bots'));await page.waitForSelector('.hud-surface:not([hidden]) iframe');await page.waitForFunction(()=>location.pathname==='/studio');await page.goto(base+'/studio');assert.equal(new URL(page.url()).pathname,'/studio');await page.waitForSelector('.bot .badge');assert.equal(await page.$eval('.bot .n',e=>e.textContent),'BURMONTE');assert.equal(await page.$eval('#newBtn',e=>e.hidden),true);assert.equal(await page.$('.bot-new'),null);
await Promise.all([page.waitForNavigation(),page.click('.bot .btn-primary')]);assert(page.url().includes('/bots/business%3Aprimary/owner'));await page.waitForSelector('#desk:not([hidden])');await Promise.all([page.waitForNavigation(),page.click('#desk')]);assert(page.url().includes('/business?business=primary'));await page.waitForFunction(()=>document.querySelector('#statMessages').textContent==='2');assert.equal(await page.$('.eden-sys[open]'),null);await page.setViewport({width:1440,height:1000});if(await page.$eval('html',e=>e.dataset.theme)!=='dark')await page.click('#theme');await page.evaluate(()=>document.querySelector('#chats details').open=true);await page.screenshot({path:path.join(root,'work/business-desk-dark.png')});
await page.click('#theme');const theme=await page.$eval('html',e=>e.dataset.theme);await page.reload();assert.equal(await page.$eval('html',e=>e.dataset.theme),theme);if(theme!=='light')await page.click('#theme');await page.waitForFunction(()=>document.querySelector('#statMessages').textContent==='2');await page.screenshot({path:path.join(root,'work/business-desk-light.png')});await page.setViewport({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:path.join(root,'work/business-desk-mobile.png')});
await Promise.all([page.waitForNavigation(),page.click('#dashboard')]);assert(new URL(page.url()).pathname==='/hub');
await page.evaluate(async()=>fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'test-admin',password:'test-pass'})}));await page.reload();
// Admin tools: the gear is one link straight to System (docs/NAVIGATION.md); Studio gets the New bot launcher.
await page.waitForFunction(()=>!document.querySelector('.app-admin').hidden);
assert.equal(await page.$$('.app-nav a').then(a=>a.length),4);
assert.deepEqual(await page.$$eval('#apps .tile h3',e=>e.map(x=>x.textContent)),['Wahgwan Bot','Chappa','Quantgent']);
assert.equal(await page.$eval('.app-admin',e=>e.tagName+' '+e.getAttribute('href')),'A /system');
assert.equal(await page.$$('.app-admin-links').then(a=>a.length),0,'no second admin menu');
// Skills are jobs only; apps are opened from the Toolkit (no duplicates).
await page.click('.app-skills summary');assert.deepEqual(await page.$$eval('.app-skills .app-menu-list button',e=>e.map(x=>x.textContent)),['Make a new WhatsApp bot','Which bots are live?','What can Eden do?']);await page.keyboard.press('Escape');
assert.equal(await page.$$('.eden-switch').then(a=>a.length),0,'old Workspaces widget removed');
await page.setViewport({width:390,height:844});
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
assert.equal(await page.$eval('.app-admin',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;}),true);
await page.setViewport({width:1440,height:1000});
// Eden core: reactor renders, questions vs commands are told apart, and a reply transforms the core into the output panel.
assert(await page.$('#core canvas.eden-core-canvas'));await page.waitForFunction(()=>!!window.EdenConsole&&!!window.EdenCore);
assert.deepEqual(await page.evaluate(()=>['what is chappa for?','open chappa','chappa','make a new bot'].map(t=>window.EdenConsole.isQuestion(t))),[true,false,false,false]);
await page.type('#ask','x');assert.equal(await page.$eval('#core',e=>e.dataset.state),'listening');await page.$eval('#ask',e=>e.value='');
await page.$eval('#ask',e=>e.value='help');await page.$eval('#prompt',f=>f.requestSubmit());await page.waitForFunction(()=>[...document.querySelectorAll('.edc-bot')].some(e=>e.textContent.includes('I can open')));
assert.equal(await page.$eval('.edc-log',e=>getComputedStyle(e).overflowY),'visible');
// Tools before AI: these never reach the AI.
const toolAnswers=await page.evaluate(async()=>{const h=window.EdenConsole.handle;return [(await h('15% of 30000')).text,(await h('what is (250*12)+500?')).text,(await h('which bots are live?')).text,(await h('15% of 30000')).tone];});assert.match(toolAnswers[0],/^15% of 30000 = 4,500/);assert.match(toolAnswers[1],/= 3,500/);assert.match(toolAnswers[2],/of 1 bots are live[^]*BURMONTE/);assert.equal(toolAnswers[3],'tool');assert.equal(await page.$('.app-nav a[href="/system"]'),null);await page.setViewport({width:1440,height:1000});await page.screenshot({path:path.join(root,'work/workspace-hub.png')});await page.click('.app-theme');await page.screenshot({path:path.join(root,'work/workspace-hub-alt-theme.png')});
await page.goto(base+'/studio');await page.waitForSelector('.bot .n');assert.equal(await page.$eval('#newBtn',e=>e.hidden),false);assert.equal(await page.$eval('#newBtn',e=>e.getAttribute('href')),'/instances/');assert.equal(await page.$('.bot-new'),null,'one way to add a bot');
await page.goto(base+'/system');await page.waitForSelector('#tiles .tile');await Promise.all([page.waitForNavigation(),page.evaluate(()=>[...document.querySelectorAll('#tiles .tile')].find(t=>t.querySelector('h3').textContent==='Settings').click())]);
await page.waitForFunction(()=>document.querySelector('.tabs [data-tab=settings]').getAttribute('aria-selected')==='true');
assert.equal(await page.$eval('.panel.keys',e=>getComputedStyle(e).display!=='none'),true);
await checkPairingCard();
await page.goto(base+'/system');await page.waitForSelector('#tiles .tile');assert.deepEqual(await page.$$eval('#tiles .tile h3',e=>e.map(x=>x.textContent)),['Eden console','Tasks & budgets','System health','Settings','Angel · agent board','Users & access','Catalog & downloads']);await page.waitForFunction(()=>document.querySelectorAll('#tools .tile').length>0&&!document.getElementById('toolsWrap').hidden);
await Promise.all([page.waitForNavigation(),page.click('#tiles .tile')]);assert.equal(new URL(page.url()).pathname,'/');await page.waitForSelector('.brand');assert.equal(await page.$('.eden-sys[open]'),null);
for(const variant of ['eden','chappa','quantgent']){await page.goto(base+'/login?bot='+variant);await page.waitForSelector('.eden-'+variant+'[open]');await page.setViewport({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:path.join(root,'work/login-'+variant+'-mobile.png')});if(variant==='eden')await page.waitForSelector('#credentials:not([hidden])',{timeout:14000});else await skip();}assert.deepEqual(errors,[]);console.log('PASS: boot before credentials, automatic Eden start-up with live checks, voice role selection, Home apps scoped by role, Eden console routing and permission refusal, Wahgwan Bot with flagship Burmonte, admin System page, theme persistence and mobile layout.');
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
