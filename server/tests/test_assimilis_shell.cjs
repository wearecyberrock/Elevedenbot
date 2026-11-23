const test=require('node:test');
const assert=require('node:assert/strict');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
test('Assimilis tools open only same-origin preview tools and preserve keyboard/mobile behavior',async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();await page.setViewport({width:1440,height:900});await page.setExtraHTTPHeaders({'X-Assimilis-Owner':'owner-browser-regression'});
  await page.goto('http://127.0.0.1:8790/classic',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.as-tools-btn');
  assert.equal(await page.title(),'Assimilis');
  const tools=JSON.parse(fs.readFileSync(path.join(root,'static/assimilis-tools.json'),'utf8'));
  const w=tools.tools.find(t=>t.id==='wahgwan');assert.equal(w.status,'live');assert.equal(w.url,'/wahgwan');
  assert.equal(tools.tools[0].url,'/wahgwan','Wha Gwan leads; the retired Classic workspace tile is gone');
  assert.equal(tools.tools.findIndex(t=>t.id==='dashboard'),-1,'Classic workspace is retired from Tools');
  const h=tools.tools.find(t=>t.id==='hes');assert.equal(h.status,'preview');assert.equal(h.url,'/hes');
  assert.equal(tools.tools.findIndex(t=>t.id==='hes'),tools.tools.findIndex(t=>t.id==='wahgwan')+1,'HES sits right after Wha Gwan');
  await page.click('.rail .as-tools-btn');await page.waitForSelector('#assimilisToolsMenu');
  assert.equal(await page.$eval('.rail .as-tools-btn',e=>e.getAttribute('aria-expanded')),'true');
  assert.deepEqual(await page.$$eval('#assimilisToolsMenu a.as-tool',es=>es.map(e=>[e.getAttribute('href'),e.target,e.rel])),[['/wahgwan','_blank','noopener'],['/hes','_blank','noopener'],['/quantgent','_blank','noopener'],['/design','_blank','noopener']]);
  assert.equal(await page.$$eval('#assimilisToolsMenu div.as-tool[aria-disabled="true"]',es=>es.length),tools.tools.filter(t=>t.status==='queued').length,'queued tools stay disabled');
  assert.match(await page.$eval('#assimilisToolsMenu .as-attrib',e=>e.textContent),/Live tools open in a new tab/);
  assert.equal(await page.$eval('#assimilisToolsMenu',e=>e.contains(document.activeElement)),true);
  await page.keyboard.press('Escape');assert.equal(await page.$('#assimilisToolsMenu'),null);
  assert.equal(await page.$eval('.rail .as-tools-btn',e=>e===document.activeElement),true);
  await page.click('.rail .advanced-toggle');await page.waitForSelector('.as-navigation input');
  await page.type('.as-navigation input','skills');
  assert.equal(await page.$$eval('.as-navigation-results button',es=>es.map(e=>e.textContent).join(',')),'Skills');
  await page.keyboard.press('Escape');assert.equal(await page.$('.as-navigation'),null);
  await page.screenshot({path:'/root/.hermes/cache/scratch/assimilis-shell-desktop.png'});
  await page.setViewport({width:390,height:844});await page.evaluate(()=>document.querySelector('.as-tools-btn').click());await page.waitForSelector('#assimilisToolsMenu');
  const box=await page.$eval('#assimilisToolsMenu',e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,bottom:r.bottom};});
  assert.ok(box.left>=0&&box.right<=390&&box.bottom<=844,JSON.stringify(box));
  await page.keyboard.press('Escape');
  await page.$eval('#msg',e=>{e.value='Unsent owner draft';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.evaluate(()=>document.querySelector('.as-tools-btn').click());await page.waitForSelector('#assimilisToolsMenu');await page.keyboard.press('Escape');
  assert.equal(await page.$eval('#msg',e=>e.value),'Unsent owner draft');
  await page.screenshot({path:'/root/.hermes/cache/scratch/assimilis-shell-mobile.png'});
 }finally{await browser.close();}
});
test('Assimilis tools link only same-origin single-segment paths for preview or live tools',async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();await page.setViewport({width:1440,height:900});await page.setExtraHTTPHeaders({'X-Assimilis-Owner':'owner-browser-regression'});
  // Serve a hostile registry in place of the real one; everything else goes to the local shell untouched.
  const registry={tools:[
   {id:'ok-preview',name:'Ok preview',icon:'OK',desc:'same origin',status:'preview',url:'/ok-preview'},
   {id:'ok-live',name:'Ok live',icon:'OL',desc:'same origin live',status:'live',url:'/ok-live'},
   {id:'queued',name:'Queued url',icon:'QU',desc:'queued with url',status:'queued',url:'/queued'},
   {id:'abs',name:'Absolute',icon:'AB',desc:'cross origin',status:'preview',url:'https://evil.example'},
   {id:'proto',name:'Protocol relative',icon:'PR',desc:'cross origin',status:'preview',url:'//x'},
   {id:'js',name:'Script url',icon:'JS',desc:'script',status:'live',url:'javascript:alert(1)'},
   {id:'deep',name:'Nested path',icon:'NP',desc:'nested',status:'preview',url:'/a/b'},
   {id:'query',name:'Query',icon:'QS',desc:'query',status:'preview',url:'/x?next=//evil.example'},
   {id:'upper',name:'Upper',icon:'UP',desc:'uppercase',status:'preview',url:'/Evil'},
   {id:'nonstr',name:'Non string',icon:'NS',desc:'object url',status:'preview',url:{toString:'/x'}},
   {id:'nourl',name:'No url',icon:'NU',desc:'missing',status:'preview'}]};
  await page.setRequestInterception(true);
  page.on('request',req=>{if(new URL(req.url()).pathname.endsWith('/assimilis-tools.json'))return req.respond({status:200,contentType:'application/json',body:JSON.stringify(registry)});req.continue();});
  await page.goto('http://127.0.0.1:8790/classic',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.as-tools-btn');
  await page.click('.rail .as-tools-btn');await page.waitForSelector('#assimilisToolsMenu .as-tool');
  assert.deepEqual(await page.$$eval('#assimilisToolsMenu a.as-tool',es=>es.map(e=>e.getAttribute('href'))),['/ok-preview','/ok-live']);
  assert.equal(await page.$$eval('#assimilisToolsMenu div.as-tool[aria-disabled="true"]',es=>es.length),registry.tools.length-2);
  assert.equal(await page.$$eval('#assimilisToolsMenu [href]',es=>es.filter(e=>!/^\/[a-z0-9-]+$/.test(e.getAttribute('href'))).length),0,'no cross-origin or script link rendered');
  await page.keyboard.press('Escape');assert.equal(await page.$('#assimilisToolsMenu'),null);
 }finally{await browser.close();}
});
