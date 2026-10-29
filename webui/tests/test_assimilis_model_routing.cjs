const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root=path.resolve(__dirname,'..');
test('same model-role panel uses its own prefixed runtime, preserves drafts, and fits mobile',async()=>{
 const script=path.join(root,'static/assimilis-model-routing.js');
 assert.ok(fs.existsSync(script),'Shared native model-role panel is missing');
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 try{
  const page=await browser.newPage(),requested=[];let deny=false;
  await page.setRequestInterception(true);
  page.on('request',r=>{
   const url=new URL(r.url());
   if(url.pathname.endsWith('/api/model-routing')){
    requested.push(url.pathname);return r.respond({status:deny?403:200,contentType:'application/json',body:JSON.stringify(deny?{error:'denied'}:{scope:'current_runtime_profile',state:'saved_configuration',primary:{provider:'fixture',model:'fixture-primary'},delegation:{provider:'openrouter',model:'qwen/qwen3-coder-next'},fallbacks:[],auxiliary:{vision:{provider:'openrouter',model:'google/gemini-3.8-flash'}},aliases:[{name:'manual',provider:'openrouter',model:'<img src=x>'}]})});
   }
   if(url.pathname.endsWith('.css'))return r.respond({status:200,contentType:'text/css',body:fs.readFileSync(path.join(root,'static/assimilis-model-routing.css'),'utf8')});
   return r.respond({status:200,contentType:'text/html',body:'<!doctype html><html><head><link rel="stylesheet" href="static/assimilis-model-routing.css"></head><body><textarea id="msg">Unsent private draft</textarea></body></html>'});
  });
  for(const prefix of ['/assimilis/','/assimilis-client/']){
   await page.goto('https://dashboard.test'+prefix);
   await page.addScriptTag({content:fs.readFileSync(script,'utf8')});
   for(const width of [1440,390,320]){
    await page.setViewport({width,height:width===320?568:800});
    await page.evaluate(()=>window.AssimilisModelRouting.open());
    await page.waitForSelector('[data-routing-ready="true"]');
    assert.match(await page.$eval('#assimilisModelRouting',e=>e.textContent),/qwen\/qwen3-coder-next/);
    assert.equal(await page.$$eval('#assimilisModelRouting img',e=>e.length),0);
    const bounds=await page.$eval('#assimilisModelRouting',e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight};});
    assert.ok(bounds.left>=0&&bounds.right<=bounds.width&&bounds.bottom<=bounds.height,JSON.stringify(bounds));
    await page.click('#assimilisModelRouting [data-routing-close]');
    assert.equal(await page.$eval('#msg',e=>e.value),'Unsent private draft');
   }
  }
  assert.ok(requested.includes('/assimilis-client/api/model-routing'));
  assert.ok(!requested.includes('/api/model-routing'));
  deny=true;await page.evaluate(()=>window.AssimilisModelRouting.open());
  await page.waitForFunction(()=>document.querySelector('#assimilisModelRouting')?.textContent.includes('HTTP 403'));
  assert.equal(await page.$$eval('[data-routing-ready="true"]',e=>e.length),0);
 }finally{await browser.close();}
});
