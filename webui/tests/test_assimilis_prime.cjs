const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root=path.resolve(__dirname,'..');
test('Prime badge requires canonical creator status and never claims the pending chat bridge is live',async()=>{
 const script=fs.readFileSync(path.join(root,'static/assimilis-prime.js'),'utf8');
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();let user={username:'SHAKIRCREATOR',role:'developer',workspace:{label:'Prime',chat_link:'pending'}};
  await page.setRequestInterception(true);
  page.on('request',r=>{
   if(new URL(r.url()).pathname==='/assimilis-api/v1/me')return r.respond({status:200,contentType:'application/json',body:JSON.stringify({user})});
   return r.respond({status:200,contentType:'text/html',body:'<div class="app-titlebar-inner"><span id="appTitlebarTitle">Assimilis</span></div><textarea id="msg">Unsent draft</textarea>'});
  });
  await page.goto('https://prime.test/assimilis/');await page.addStyleTag({path:path.join(root,'static/assimilis-prime.css')});await page.addScriptTag({content:script});
  await page.waitForSelector('#assimilisPrimeBadge');
  assert.match(await page.$eval('#assimilisPrimeBadge',e=>e.textContent),/Prime/);
  assert.match(await page.$eval('#assimilisPrimeBadge',e=>e.title),/not.*connected|pending/i);
  assert.equal(await page.$eval('#msg',e=>e.value),'Unsent draft');
  for(const width of [1280,320]){await page.setViewport({width,height:640});assert.equal(await page.$eval('#assimilisPrimeBadge',e=>e.getBoundingClientRect().right<=innerWidth),true);}
  for(const actor of [{username:'SHAKIRCREATOR',role:'client',workspace:{label:'Prime'}},{username:'other',role:'developer',workspace:{label:'Prime'}}]){
   user=actor;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForFunction(()=>!document.getElementById('assimilisPrimeBadge'));
  }
 }finally{await browser.close();}
});
