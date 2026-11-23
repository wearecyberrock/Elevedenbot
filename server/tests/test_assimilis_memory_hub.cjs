const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
test('one Assimilis Memory hub reuses native memory and coordination with preserved drafts',async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});try{
 const page=await browser.newPage();await page.setViewport({width:1280,height:900});await page.setContent('<button id="anchor">Tools</button><textarea id="msg">Existing draft</textarea>');
 await page.evaluate(()=>{window.S={session:{session_id:'owner'}};window.calls=[];window.switchPanel=async p=>{calls.push(p);return true;};});
 await page.addStyleTag({content:fs.readFileSync(__dirname+'/../static/assimilis-memory.css','utf8')});
 await page.addScriptTag({content:fs.readFileSync(__dirname+'/../static/assimilis-memory.js','utf8')});
 await page.evaluate(()=>AssimilisMemory.open(document.getElementById('anchor')));
 assert.equal(await page.$eval('.as-memory h2',e=>e.textContent),'Assimilis Memory');
 await page.click('[data-memory-view="notes"]');await page.click('[data-memory-native="memory"]');
 assert.equal(await page.$('.as-memory'),null);assert.deepEqual(await page.evaluate(()=>calls),['memory']);
 await page.evaluate(()=>AssimilisMemory.open());await page.click('[data-memory-view="coordination"]');await page.click('[data-memory-native="kanban"]');
 assert.deepEqual(await page.evaluate(()=>calls),['memory','kanban']);
 await page.evaluate(()=>AssimilisMemory.open());
 assert.deepEqual(await page.$$eval('.as-memory [data-memory-live], .as-memory [data-memory-devices]',es=>es.map(e=>e.textContent)).then(t=>t.length),2,'Live map and Devices cards');
 assert.equal(await page.$('.as-memory [data-memory-map]'),null,'the old static System map card is gone');
 await page.click('[data-memory-view="notes"]');assert.match(await page.$eval('[data-memory-vault]',e=>e.textContent),/Assimilis Notes/);
 await page.keyboard.press('Escape');
 await page.setViewport({width:390,height:740});await page.evaluate(()=>AssimilisMemory.open());
 assert.ok(await page.$eval('.as-memory',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;}));
 await page.screenshot({path:'/root/.hermes/cache/scratch/assimilis-memory-hub-mobile.png'});
 await page.keyboard.press('Escape');assert.equal(await page.$('.as-memory'),null);
 assert.equal(await page.$eval('#msg',e=>e.value),'Existing draft');
 await page.evaluate(()=>AssimilisMemory.open());await page.evaluate(()=>{S.session={session_id:'other'};});
 await page.waitForFunction(()=>!document.querySelector('.as-memory'));
 const registry=JSON.parse(fs.readFileSync(__dirname+'/../static/assimilis-tools.json'));assert.equal(registry.tools.filter(t=>t.id==='memory').length,1);assert.ok(!registry.tools.some(t=>t.id==='angel'));
 }finally{await browser.close();}
});
