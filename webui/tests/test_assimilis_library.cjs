const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root = path.resolve(__dirname,'..');
test('Library shows published images, previews and real download links without losing the draft', async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1']});
 try {
  const page=await browser.newPage();
  const downloads=fs.mkdtempSync('/root/.hermes/cache/scratch/library-download-');
  const cdp=await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  const items=[{id:'fixture-panel',title:'NO TRANSPORT',filename:'panel.png',path:'.assimilis-library/assets/panel.png',mime:'image/png'}];
  const png=fs.readFileSync('/root/workspace/text-panels/01-no-transport.png');
  page.on('request',r=>{
   const u=new URL(r.url());
   if(u.hostname!=='library.test')return r.abort();
   if(u.pathname==='/assimilis/')return r.respond({status:200,contentType:'text/html',body:'<html class="dark"><head><link rel="stylesheet" href="/assimilis/static/style.css"><link rel="stylesheet" href="/assimilis/static/assimilis.css"><link rel="stylesheet" href="/assimilis/static/assimilis-library.css"></head><body><div class="layout"><nav class="rail"><div class="as-nav-scroll"></div></nav><aside class="sidebar mobile-open"><div class="sidebar-nav"><div class="as-nav-scroll"></div></div></aside><textarea id="msg">Unsent creative draft</textarea></div></body></html>'});
   if(u.pathname==='/assimilis/api/file'){
    if(u.searchParams.get('session_id')!=='fixture-session') return r.respond({status:400,body:'missing session'});
    return r.respond({status:200,contentType:'application/json',body:JSON.stringify({content:JSON.stringify({version:1,items:[...items,{id:'bad',title:'Must not load',filename:'evil.png',path:'../../private.png',mime:'image/png'}]})})});
   }
   if(u.pathname==='/assimilis/api/file/raw')return r.respond({status:200,contentType:'image/png',body:png});
   if(u.pathname.startsWith('/assimilis/static/')){
    const f=path.join(root,'static',path.basename(u.pathname));
    if(fs.existsSync(f))return r.respond({status:200,contentType:f.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(f)});
   }
   r.respond({status:404,body:''});
  });
  await page.goto('http://library.test/assimilis/');
  await page.evaluate(()=>window.S={workspace:'/root/workspace',activeProfile:'default',session:{session_id:'fixture-session'}});
  // Before implementation the production script is absent: this must fail RED.
  assert.ok(fs.existsSync(path.join(root,'static/assimilis-library.js')),'Library implementation missing');
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'static/assimilis-library.js'),'utf8')});
  for(const width of [1280,390]){
   await page.setViewport({width,height:780});
   const nav=width>640?'.rail':'.sidebar-nav';
   await page.click(nav+' [data-open-library]');
   await page.waitForSelector('.as-library-card img');
   assert.equal(await page.$eval('.as-library-card h3',e=>e.textContent),'NO TRANSPORT');
   assert.ok(await page.$eval('.as-library-card img',e=>e.complete&&e.naturalWidth>0));
   const href=await page.$eval('.as-library-card a[download]',e=>e.href);
   assert.ok(href.startsWith('http://library.test/assimilis/api/file/raw?'));
   assert.equal(new URL(href).searchParams.get('path'),items[0].path);
   assert.equal(await page.$$eval('.as-library-card',cards=>cards.length),1,'Unsafe paths must not appear');
   if(width===1280){
    await page.click('.as-library-card a[download]');
    const file=path.join(downloads,'panel.png');
    for(let i=0;i<60&&!fs.existsSync(file);i++)await new Promise(r=>setTimeout(r,50));
    assert.ok(fs.existsSync(file),'Click must save a real file');
    assert.deepEqual(fs.readFileSync(file),png,'Downloaded bytes must match the image');
   }
   await page.click('[data-library-preview]');
   assert.ok(await page.$eval('.as-library-preview img',e=>e.complete&&e.naturalWidth>0));
   assert.ok(await page.$eval('#assimilisLibrary',e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;}));
   await page.screenshot({path:`/root/.hermes/cache/scratch/library-${width}.png`});
   await page.keyboard.press('Escape');
   assert.equal(await page.$('#assimilisLibrary'),null);
   assert.equal(await page.$eval('#msg',e=>e.value),'Unsent creative draft');
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
