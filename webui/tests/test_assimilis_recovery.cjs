const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root = path.resolve(__dirname, '../deployment');
async function fixture(run, fail=false) {
 const browser = await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try {
  const page=await browser.newPage(); const requests=[]; const errors=[];
  page.on('console',m=>errors.push(m.text())); page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', r=>{
   const u=new URL(r.url()); requests.push({url:r.url(),method:r.method(),body:r.postData()});
   const files={'/assimilis-login':'login.html','/assimilis-login.js':'login.js','/assimilis-login.css':'login.css'};
   if(u.hostname==='recovery.test' && files[u.pathname]) return r.respond({status:200,contentType:u.pathname.endsWith('.js')?'text/javascript':u.pathname.endsWith('.css')?'text/css':'text/html',body:fs.readFileSync(path.join(root,files[u.pathname]))});
   if(u.hostname==='recovery.test' && u.pathname==='/assimilis-api/v1/recover') return r.respond({status:fail?400:200,contentType:'application/json',body:JSON.stringify(fail?{error:'invalid_request'}:{changed:true})});
   return r.abort();
  });
  await page.goto('https://recovery.test/assimilis-login#recovery=FixtureRecoveryToken');
  await run(page,requests,errors);
 } finally {await browser.close();}
}
test('fragment recovery scrubs URL, stays memory-only, confirms password and signs in after success',()=>fixture(async(page,requests,errors)=>{
 assert.equal(new URL(page.url()).hash,'');
 assert.equal(await page.$eval('#reset-panel',e=>e.hidden),false);
 assert.equal(await page.evaluate(()=>document.documentElement.outerHTML.includes('FixtureRecoveryToken')),false);
 assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 await page.type('#reset-password','Fixture-new-password-123'); await page.type('#reset-confirm','Fixture-other-password-456');
 await page.click('#reset-submit');
 assert.match(await page.$eval('#reset-error',e=>e.textContent),/match/);
 assert.equal(requests.filter(r=>r.method==='POST').length,0);
 await page.$eval('#reset-confirm',e=>e.value='Fixture-new-password-123'); await page.click('#reset-submit');
 await page.waitForFunction(()=>document.getElementById('reset-success').hidden===false);
 const posts=requests.filter(r=>r.method==='POST'); assert.equal(posts.length,1);
 assert.deepEqual(JSON.parse(posts[0].body),{token:'FixtureRecoveryToken',password:'Fixture-new-password-123'});
 assert.equal(await page.$eval('#reset-password',e=>e.value),'');
 assert.equal(await page.$eval('#reset-signin',e=>e.getAttribute('href')),'/assimilis-login');
 // CDP includes the navigation fragment; actual HTTP request targets do not.
 assert.equal(requests.every(r=>{const u=new URL(r.url);return !(u.pathname+u.search).includes('FixtureRecoveryToken');}),true);
 assert.equal(errors.some(e=>e.includes('FixtureRecoveryToken')||e.includes('Fixture-new-password-123')),false);
 for (const width of [1280,390,320]) {
  await page.setViewport({width,height:700});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }
}));
test('same-tab recovery link reloads safely and uses the new token',()=>fixture(async(page,requests)=>{
 await page.evaluate(()=>{ location.hash='recovery=ReplacementFixtureToken'; });
 await page.waitForFunction(()=>location.hash==='',{timeout:2500});
 await page.waitForSelector('#reset-panel:not([hidden])');
 await page.type('#reset-password','Fixture-new-password-123');
 await page.type('#reset-confirm','Fixture-new-password-123');
 await page.click('#reset-submit');
 await page.waitForFunction(()=>!document.querySelector('#reset-success').hidden);
 assert.equal(JSON.parse(requests.find(r=>r.method==='POST').body).token,'ReplacementFixtureToken');
}));

test('invalid grant shows generic failure without account details',()=>fixture(async page=>{
 await page.type('#reset-password','Fixture-new-password-123');await page.type('#reset-confirm','Fixture-new-password-123');await page.click('#reset-submit');
 await page.waitForFunction(()=>document.getElementById('reset-error').textContent.length>0);
 assert.match(await page.$eval('#reset-error',e=>e.textContent),/invalid or expired/i);
 assert.equal(await page.$eval('#reset-success',e=>e.hidden),true);
},true));
