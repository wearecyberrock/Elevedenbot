// Isolated browser regression: no live server, sessions, or authentication.
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root = path.resolve(__dirname, '..');
let browser;
before(async () => { browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']}); });
after(async () => { await browser?.close(); });
async function fixture(t, mobile=false) {
  const page = await browser.newPage(); t.after(() => page.close());
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  t.after(()=>assert.deepEqual(errors,[], 'no browser script errors'));
  await page.setViewport({width:mobile?390:1280,height:mobile?844:900,isMobile:mobile,hasTouch:mobile});
  if(mobile) await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1');
  const requests=[]; page.on('request',r=>requests.push(r.url()));
  await page.setRequestInterception(true);
  const index=fs.readFileSync(path.join(root,'static/index.html'),'utf8');
  const buttons=[...index.matchAll(/<button\b[^>]*data-dashboard-link[^>]*>[\s\S]*?<\/button>/g)].map(x=>x[0]).join('');
  assert.ok(buttons.includes('dashboardRailBtn'));
  page.on('request', async r => {
    const url=new URL(r.url());
    if(url.pathname==='/assimilis/') return r.respond({contentType:'text/html',body:`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="static/assimilis-install.css"></head><body>${buttons}<textarea id="draft">unsent draft</textarea><script>window.oldCalls=0;window.openHermesDashboard=()=>{oldCalls++;window.open('http://127.0.0.1:9119')};window.promptCalls=0;</script><script src="static/pwa-startup.js"></script><script src="static/assimilis-install.js"></script></body></html>`});
    const file=path.join(root,url.pathname.replace('/assimilis/',''));
    return r.respond({status:fs.existsSync(file)?200:404,contentType:file.endsWith('.css')?'text/css':'application/javascript',body:fs.existsSync(file)?fs.readFileSync(file):''});
  });
  await page.goto('https://assimilis.test/assimilis/');
  return {page,requests};
}

async function installEvent(page,outcome='accepted') {
  await page.evaluate(outcome=>{
    const event=new Event('beforeinstallprompt',{cancelable:true});
    event.prompt=()=>{promptCalls++;}; event.userChoice=Promise.resolve({outcome});
    window.dispatchEvent(event);
  },outcome);
}
test('native prompt is user-initiated; acceptance waits for installed event',async t=>{
  const {page}=await fixture(t); await installEvent(page);
  await page.click('#dashboardRailBtn');
  assert.equal(await page.evaluate(()=>promptCalls),0);
  await page.click('[data-assimilis-install-action]');
  await page.waitForFunction(()=>document.querySelector('[data-assimilis-install-status]').textContent.includes('accepted'));
  assert.equal(await page.evaluate(()=>promptCalls),1);
  assert.ok(!(await page.$eval('[data-assimilis-install-status]',e=>e.textContent)).includes('installed'));
  await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
  await page.waitForFunction(()=>document.querySelector('[data-assimilis-install-status]').textContent.includes('installed'));
  assert.equal(await page.$eval('[data-assimilis-install-action]',b=>b.hidden),true);
});
test('dismissed prompt stays truthful and supports a fresh browser event',async t=>{
  const {page}=await fixture(t); await installEvent(page,'dismissed');
  await page.click('#dashboardRailBtn'); await page.click('[data-assimilis-install-action]');
  await page.waitForFunction(()=>document.querySelector('[data-assimilis-install-status]').textContent.includes('dismissed'));
  assert.equal(await page.$eval('[data-assimilis-install-action]',b=>b.hidden),true);
  await installEvent(page); await page.waitForFunction(()=>!document.querySelector('[data-assimilis-install-action]').hidden);
  await page.click('[data-assimilis-install-action]'); assert.equal(await page.evaluate(()=>promptCalls),2);
});
test('mobile and desktop unavailable instructions, backdrop close, and focus restore',async t=>{
  for(const mobile of [false,true]) {
    const {page}=await fixture(t,mobile);
    await page.click(mobile?'#dashboardMobileBtn':'#dashboardRailBtn');
    const text=await page.$eval('dialog',d=>d.textContent);
    assert.match(text,/Chrome.*Edge/); assert.match(text,/Android/); assert.match(text,/Safari/); assert.match(text,/Add to Home Screen/); assert.match(text,/Pin to taskbar/);
    assert.match(text,/not available/);
    assert.equal(await page.$eval('[data-assimilis-install-action]',b=>b.hidden),true);
    assert.equal(await page.$eval('[data-assimilis-ios]',e=>e.hidden),!mobile);
    assert.equal(await page.$eval('dialog',d=>d.scrollWidth<=d.clientWidth),true);
    if (process.env.ASSIMILIS_INSTALL_SCREENSHOTS) {
      fs.mkdirSync(process.env.ASSIMILIS_INSTALL_SCREENSHOTS,{recursive:true});
      await page.screenshot({path:path.join(process.env.ASSIMILIS_INSTALL_SCREENSHOTS,mobile?'install-mobile.png':'install-desktop.png')});
    }
    await page.mouse.click(2,2); assert.equal(await page.$eval('dialog',d=>d.open),false);
    assert.equal(await page.evaluate(()=>document.activeElement.id),mobile?'dashboardMobileBtn':'dashboardRailBtn');
    assert.equal(await page.$eval('#draft',e=>e.value),'unsent draft');
  }
});

test('manifest brands Assimilis and resolves launches and real PNG icons under a prefix',async()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'static/manifest.json'),'utf8'));
  assert.equal(manifest.name,'Assimilis'); assert.equal(manifest.short_name,'Assimilis');
  const base='https://assimilis.test/assimilis/manifest.json';
  assert.equal(new URL(manifest.scope,base).pathname,'/assimilis/');
  assert.equal(new URL(manifest.start_url,base).pathname,'/assimilis/');
  for(const icon of manifest.icons.filter(i=>i.type==='image/png')){
    assert.ok(new URL(icon.src,base).pathname.startsWith('/assimilis/static/assimilis-app-'));
    const png=fs.readFileSync(path.join(root,icon.src));
    assert.equal(png.subarray(1,4).toString(),'PNG');
    const size=Number(icon.sizes.split('x')[0]); assert.equal(png.readUInt32BE(16),size); assert.equal(png.readUInt32BE(20),size);
  }
  assert.ok(manifest.icons.some(i=>i.sizes==='192x192')); assert.ok(manifest.icons.some(i=>i.sizes==='512x512'));
  assert.ok(!JSON.stringify(manifest).includes('Hermes'));
});

test('install labels stay accessible without overflowing compact icon controls',async t=>{
  const {page}=await fixture(t,true);
  assert.equal(await page.$eval('#dashboardMobileBtn .assimilis-install-label',e=>getComputedStyle(e).display),'none');
  assert.equal(await page.$eval('#dashboardMobileBtn',e=>e.getAttribute('data-tooltip')),'Install Assimilis');
});

test('dialog inherits light and dark Assimilis surface tokens',async t=>{
  const {page}=await fixture(t);
  await page.addStyleTag({content:fs.readFileSync(path.join(root,'static/assimilis.css'),'utf8')});
  await page.click('#dashboardRailBtn');
  for(const dark of [false,true]) {
    await page.evaluate(d=>document.documentElement.classList.toggle('dark',d),dark);
    const colors=await page.$eval('dialog',d=>({bg:getComputedStyle(d).backgroundColor,text:getComputedStyle(d).color}));
    assert.equal(colors.bg,dark?'rgb(18, 7, 11)':'rgb(255, 255, 255)');
  }
});

test('install modal stays centered with the real native reset stylesheet',async t=>{
  const {page}=await fixture(t);
  for(const file of ['style.css','assimilis.css','assimilis-install.css']) await page.addStyleTag({content:fs.readFileSync(path.join(root,'static',file),'utf8')});
  await page.click('#dashboardRailBtn');
  const rect=await page.$eval('dialog',d=>{const r=d.getBoundingClientRect();return {center:r.left+r.width/2,viewport:innerWidth};});
  assert.ok(Math.abs(rect.center-rect.viewport/2)<2,JSON.stringify(rect));
});

test('standalone launch reports app mode and does not offer a second install',async t=>{
  const {page}=await fixture(t);
  await page.evaluate(()=>{Object.defineProperty(navigator,'standalone',{value:true,configurable:true});HermesPWA.syncMode();});
  await page.click('#dashboardRailBtn');
  assert.match(await page.$eval('[data-assimilis-install-status]',e=>e.textContent),/app mode/);
  assert.equal(await page.$eval('[data-assimilis-install-action]',e=>e.hidden),true);
  assert.equal(await page.evaluate(()=>promptCalls),0);
  await page.click('.assimilis-install-close');
  assert.equal(await page.$eval('dialog',e=>e.open),false);
});

test('dashboard status sync cannot hide or rename install controls; observer settles',async t=>{
  const {page}=await fixture(t);
  const ui=fs.readFileSync(path.join(root,'static/ui.js'),'utf8');
  const apply=ui.slice(ui.indexOf('function _applyDashboardStatus('),ui.indexOf('async function refreshDashboardStatus('));
  await page.evaluate(code=>{
    window.t=()=> 'Hermes Dashboard'; window._dashboardBrowserUrl=()=> 'http://127.0.0.1:9119';
    window._dashboardIsBrowserLoopback=()=>true; window._dashboardUrlIsLoopback=()=>true;
    (0,eval)(code); _applyDashboardStatus({running:false});
  },apply);
  await page.waitForFunction(()=>[...document.querySelectorAll('[data-dashboard-link]')].every(b=>b.getAttribute('aria-label')==='Install Assimilis' && getComputedStyle(b).display!=='none'));
  await page.evaluate(()=>{window.changes=0; new MutationObserver(r=>changes+=r.length).observe(document.body,{subtree:true,attributes:true,childList:true});});
  await new Promise(r=>setTimeout(r,150));
  assert.equal(await page.evaluate(()=>changes),0);
  await page.evaluate(()=>{const b=document.createElement('button');b.dataset.dashboardLink='';b.textContent='Dashboard';document.body.appendChild(b);});
  await page.waitForFunction(()=>document.querySelectorAll('.assimilis-install-control').length===3);
});

test('all dashboard controls open accessible install dialog without navigation or losing drafts',async t=>{
  const {page,requests}=await fixture(t);
  const buttons=await page.$$('[data-dashboard-link]'); assert.equal(buttons.length,2);
  for(const button of buttons){
    assert.equal(await button.evaluate(b=>b.getAttribute('aria-label')),'Install Assimilis');
    assert.ok(await button.$('svg'));
    await button.click();
    assert.equal(await page.$eval('dialog',d=>d.open),true);
    assert.equal(await page.$eval('dialog',d=>d.getAttribute('aria-labelledby')),'assimilis-install-title');
    await page.keyboard.press('Escape');
    assert.equal(await button.evaluate(b=>document.activeElement===b),true);
  }
  // A legacy handler reattached immediately before an SVG-child click is still suppressed.
  await page.$eval('[data-dashboard-link]',b=>{
    b.setAttribute('onclick','openHermesDashboard(event)');
    b.querySelector('path').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
  });
  assert.equal(await page.$eval('dialog',d=>d.open),true);
  await page.click('.assimilis-install-close');
  assert.equal(await page.$eval('#draft',e=>e.value),'unsent draft');
  assert.equal(await page.evaluate(()=>oldCalls),0);
  assert.equal(page.url(),'https://assimilis.test/assimilis/');
  assert.ok(!requests.some(u=>u.includes('127.0.0.1')));
});
