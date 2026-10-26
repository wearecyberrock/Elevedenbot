const test=require('node:test');
const assert=require('node:assert/strict');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
test('Assimilis tools open only the scoped communications preview and preserve keyboard/mobile behavior',async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();await page.setViewport({width:1440,height:900});await page.setExtraHTTPHeaders({'X-Assimilis-Owner':'owner-browser-regression'});
  await page.goto('http://127.0.0.1:8790/',{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.as-tools-btn');
  assert.equal(await page.title(),'Assimilis');
  const tools=JSON.parse(fs.readFileSync(path.join(root,'static/assimilis-tools.json'),'utf8'));
  const w=tools.tools.find(t=>t.id==='wahgwan');assert.equal(w.status,'live');assert.equal(w.url,'/wahgwan');
  assert.equal(tools.tools[0].url,'/assimilis-app','the dashboard comes first');
  await page.click('.rail .as-tools-btn');await page.waitForSelector('#assimilisToolsMenu');
  assert.equal(await page.$eval('.rail .as-tools-btn',e=>e.getAttribute('aria-expanded')),'true');
  assert.deepEqual(await page.$$eval('#assimilisToolsMenu a.as-tool',es=>es.map(e=>e.getAttribute('href'))),['/assimilis-app','/wahgwan']);
  assert.equal(await page.$eval('#assimilisToolsMenu a.as-tool',e=>e.target),'_blank');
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
