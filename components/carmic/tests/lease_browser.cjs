const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
test('editor leases revoke permanently and close waits for confirmed save',async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});try{
 const page=await browser.newPage();await page.setRequestInterception(true);page.on('request',r=>{const u=new URL(r.url());if(u.pathname.endsWith('/api/file'))return r.respond({status:404,body:'{}'});return r.respond({status:200,contentType:'text/html',body:'<!doctype html><body>Private test frame</body>'});});
 await page.goto('https://lease.test/assimilis/');await page.evaluate(()=>{window.S={session:{session_id:'one'}};});await page.addScriptTag({content:fs.readFileSync('/opt/assimilis/webui/static/assimilis-carmic.js','utf8')});
 await page.evaluate(()=>AssimilisCarmic.open());await page.waitForSelector('iframe');
 await page.evaluate(()=>{const f=document.querySelector('iframe');window.firstLease=AssimilisCarmic.claimEditor(f.contentWindow,'one');f.contentWindow.CarmicEditor={prepareClose:()=>new Promise(r=>window.finishSave=r)};window.closePromise=AssimilisCarmic.close();});
 assert.ok(await page.$('.as-carmic'));await page.evaluate(()=>finishSave());assert.equal(await page.evaluate(()=>closePromise),true);
 assert.equal(await page.evaluate(()=>firstLease.signal.aborted),true);assert.equal(await page.$('.as-carmic'),null);
 await page.evaluate(()=>AssimilisCarmic.open());await page.waitForSelector('iframe');
 const permanent=await page.evaluate(()=>{const f=document.querySelector('iframe');const lease=AssimilisCarmic.claimEditor(f.contentWindow,'one');S.session={session_id:'away'};try{lease.check();}catch(_){}S.session={session_id:'one'};let refused=false;try{lease.check();}catch(_){refused=true;}return{refused,aborted:lease.signal.aborted};});
 assert.deepEqual(permanent,{refused:true,aborted:true});
 await page.evaluate(()=>AssimilisCarmic.open());await page.waitForSelector('iframe');
 await page.evaluate(()=>{document.querySelector('iframe').contentWindow.CarmicEditor={prepareClose:async()=>{throw Error('save rejected');}};});
 assert.equal(await page.evaluate(()=>AssimilisCarmic.close()),false);assert.ok(await page.$('.as-carmic'));
 assert.match(await page.$eval('.as-carmic>span',e=>e.textContent),/save rejected/);
 }finally{await browser.close();}
});
