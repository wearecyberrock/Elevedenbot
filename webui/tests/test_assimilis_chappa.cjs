// Assimilis Chappa mode: animated title, three sides, honest states, read-only Blue detail.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const stat=path.resolve(__dirname,'../static');
async function fixture({reduced=false,sekki={available:true,at:'2026-11-03T17:00:07Z',found:['The firewall (UFW) is off.'],next:'2026-11-04T02:00:00+00:00'},width=1280}={},fn){
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();await page.setViewport({width,height:800});
  if(reduced)await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  const calls=[];await page.setRequestInterception(true);
  page.on('request',r=>{const u=new URL(r.url());calls.push(u.pathname+' '+r.method());
   if(u.pathname.endsWith('/assimilis-chappa.js'))return r.respond({status:200,contentType:'text/javascript',body:fs.readFileSync(path.join(stat,'assimilis-chappa.js'))});
   if(u.pathname.endsWith('/assimilis-chappa.css'))return r.respond({status:200,contentType:'text/css',body:fs.readFileSync(path.join(stat,'assimilis-chappa.css'))});
   if(u.pathname==='/assimilis/api/assimilis/chappa/sekki')return r.respond({status:200,contentType:'application/json',body:JSON.stringify(sekki)});
   return r.respond({status:200,contentType:'text/html',body:'<!doctype html><html><head><base href="/assimilis/"><link rel="stylesheet" href="static/assimilis-chappa.css"><script src="static/assimilis-chappa.js"></script></head><body><button id="opener">Tools</button><textarea id="msg">Preserved draft</textarea></body></html>'});});
  await page.goto('https://chappa.test/assimilis/');
  await fn(page,calls);
 }finally{await browser.close();}
}
const open=async page=>{await page.focus('#opener');await page.evaluate(()=>AssimilisChappa.open(document.getElementById('opener')));await page.waitForSelector('.as-chappa.as-chappa-ready',{timeout:4000});};

test('Chappa mode decodes its title, then shows OSINT, Blue and Red with honest states',()=>fixture({},async page=>{
 await page.evaluate(()=>AssimilisChappa.open());
 const early=await page.$eval('.as-chappa-word',e=>e.textContent);
 await page.waitForSelector('.as-chappa.as-chappa-ready',{timeout:4000});
 assert.equal(await page.$eval('.as-chappa-word',e=>e.textContent),'CHAPPA MODE');
 assert.equal(await page.$eval('.as-chappa-title',e=>e.getAttribute('aria-label')),'Chappa mode','screen readers get the words, not the noise');
 assert.notEqual(early,'CHAPPA MODE','the title animates in');
 const cards=await page.$$eval('.as-chappa-card',es=>es.map(e=>({side:e.dataset.side,name:e.querySelector('.as-chappa-name').textContent,state:e.querySelector('.as-chappa-state').textContent,button:e.tagName==='BUTTON'})));
 assert.deepEqual(cards,[
  {side:'osint',name:'God’s Red Eye',state:'moving in',button:true},
  {side:'blue',name:'Sekki',state:'building',button:true},
  {side:'red',name:'Malgent',state:'not made yet',button:false}]);
 assert.equal(await page.$eval('.as-chappa-red',e=>e.getAttribute('aria-disabled')),'true');
 assert.equal(await page.$eval('.as-chappa-blue .as-chappa-line',e=>/Vigil/.test(e.textContent)),true,'Sekki is the Vigil SOC agent');
 assert.equal(await page.$eval('.as-chappa-osint .as-chappa-line',e=>/Nose/.test(e.textContent)&&/God’s Eye map/.test(e.textContent)),true);
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.side),'osint','focus lands on the first side');
}));

test('Malgent cannot be opened',()=>fixture({},async page=>{
 await open(page);
 await page.click('.as-chappa-red');
 assert.equal(await page.$('.as-chappa-detail'),null);
 assert.equal(await page.$eval('.as-chappa-stage',e=>e.hidden),false);
}));

test('Blue shows Sekki is being built and its running server check, read-only, then goes back',()=>fixture({},async(page,calls)=>{
 await open(page);
 await page.click('.as-chappa-blue');
 await page.waitForSelector('.as-chappa-findings li');
 const text=await page.$eval('.as-chappa-detail',e=>e.textContent);
 assert.match(text,/SOC agent, built from the Vigil SOC repo/);
 assert.match(text,/Being built/);
 assert.match(text,/Running today: Sekki server check/);
 assert.match(text,/The firewall \(UFW\) is off\./);
 assert.match(text,/never changes the server/);
 assert.ok(calls.includes('/assimilis/api/assimilis/chappa/sekki GET'));
 assert.ok(!calls.some(c=>/ (POST|PUT|DELETE)$/.test(c)),'nothing is written');
 await page.click('.as-chappa-back');
 assert.equal(await page.$('.as-chappa-detail'),null);
 assert.equal(await page.evaluate(()=>document.activeElement.dataset.side),'blue','focus returns to the card');
}));

test('Blue says plainly when the check is unavailable',()=>fixture({sekki:{available:false,at:null,found:[],next:null}},async page=>{
 await open(page);await page.click('.as-chappa-blue');
 await page.waitForFunction(()=>/not available here/.test(document.querySelector('.as-chappa-detail').textContent));
 assert.equal(await page.$('.as-chappa-findings'),null);
}));

test('OSINT explains God’s Red Eye is Nose plus the God’s Eye map and is not running yet',()=>fixture({},async page=>{
 await open(page);await page.click('.as-chappa-osint');
 const text=await page.$eval('.as-chappa-detail',e=>e.textContent);
 assert.match(text,/Nose/);assert.match(text,/God’s Eye map/);assert.match(text,/Not running yet/);assert.match(text,/No case, no lookup/);
}));

test('Escape and Exit leave Chappa mode, keep the draft and return focus',()=>fixture({},async page=>{
 await open(page);await page.keyboard.press('Escape');
 assert.equal(await page.$('.as-chappa'),null);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'opener');
 await open(page);await page.click('.as-chappa-exit');
 assert.equal(await page.$('.as-chappa'),null);
 assert.equal(await page.$eval('#msg',e=>e.value),'Preserved draft');
}));

test('reduced motion shows the title at once; phones stack the three sides without sideways scroll',()=>fixture({reduced:true,width:390},async page=>{
 await page.evaluate(()=>AssimilisChappa.open());
 assert.equal(await page.$eval('.as-chappa-word',e=>e.textContent),'CHAPPA MODE');
 await page.waitForSelector('.as-chappa.as-chappa-ready');
 const xs=await page.$$eval('.as-chappa-card',es=>es.map(e=>Math.round(e.getBoundingClientRect().x)));
 assert.equal(new Set(xs).size,1,'one column');
 assert.equal(await page.$eval('.as-chappa',e=>e.scrollWidth<=e.clientWidth),true);
}));
