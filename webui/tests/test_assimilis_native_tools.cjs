const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const source=fs.readFileSync('/opt/assimilis/webui/static/assimilis.js','utf8');
test('native tool actions use a fixed dispatch table, never a registry-supplied function or URL',async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  const tools=[
   {id:'memory',name:'System map',desc:'system graph',status:'preview',action:'system-map'},
   {id:'carmic',name:'Carmic',desc:'creative editor',status:'preview',action:'carmic'},
   {id:'hostile',name:'Hostile',desc:'must stay inert',status:'preview',action:'alert',url:'javascript:alert(1)'},
   {id:'queued',name:'Queued',desc:'not enabled',status:'queued',action:'carmic'},
   {id:'missing',name:'Missing',desc:'no loader',status:'preview',action:'unknown'}
  ];
  await page.setRequestInterception(true);
  page.on('request',r=>{const u=new URL(r.url());if(u.pathname.endsWith('assimilis-tools.json'))return r.respond({status:200,contentType:'application/json',body:JSON.stringify({tools})});return r.respond({status:200,contentType:'text/html',body:'<!doctype html><html><body><nav class="rail"><button data-panel="chat">Chat</button></nav><textarea id="msg">Preserved draft</textarea></body></html>'});});
  await page.goto('https://native-tools.test/assimilis/');
  await page.evaluate(()=>{window.calls=[];window.AssimilisSystemMap={open:()=>calls.push('system-map')};window.AssimilisCarmic={open:()=>calls.push('carmic')};});
  await page.addScriptTag({content:source});
  await page.click('.as-tools-btn');await page.waitForSelector('#assimilisToolsMenu');
  assert.deepEqual(await page.$$eval('#assimilisToolsMenu button.as-tool',es=>es.map(e=>e.dataset.toolAction)),['system-map','carmic']);
  assert.equal(await page.$$eval('#assimilisToolsMenu [aria-disabled="true"]',es=>es.length),3);
  await page.click('[data-tool-action="system-map"]');assert.equal(await page.$('#assimilisToolsMenu'),null);
  await page.click('.as-tools-btn');await page.waitForSelector('[data-tool-action="carmic"]');await page.click('[data-tool-action="carmic"]');
  assert.deepEqual(await page.evaluate(()=>calls),['system-map','carmic']);
  assert.equal(await page.$eval('#msg',e=>e.value),'Preserved draft');
  assert.equal(await page.$eval('.as-tools-btn',e=>e.getAttribute('aria-expanded')),'false');
 }finally{await browser.close();}
});
