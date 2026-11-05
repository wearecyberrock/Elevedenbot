'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root=path.resolve(__dirname,'../static');
const caseId='11111111-1111-4111-8111-111111111111';
for(const width of [1440,414])test(`Dual canvas bounded layout and real drawer pointer controls at ${width}px`,async()=>{
 const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://fixture').pathname;
  if(p.startsWith('/api/assimilis/chappa/nose')){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,available:true,result:{scans:[]},cases:[{id:caseId,title:'Owned fixture',purpose:'self',permission:'Synthetic only',targets:[],revokedAt:null}],jobs:[],tools:[{id:'nose',name:'Nose',available:true,targetTypes:['auto'],license:'Local'}],capabilities:[{id:'person',name:'Public references',available:true}]}));return;}
  if(p.startsWith('/static/')){const f=path.resolve(root,p.slice(8));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)){res.writeHead(404).end();return;}res.setHeader('Content-Type',f.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(f));return;}
  res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/static/assimilis-chappa.css"><link rel="stylesheet" href="/static/assimilis-redeye.css"><style>body{margin:0}#host{height:calc(100dvh - 64px);margin-top:64px}</style></head><body><main id="host" class="as-chappa"></main><script src="/static/assimilis-chappa.js"></script><script src="/static/assimilis-chappa-osint.js"></script><script>AssimilisChappaOSINT.mount(document.querySelector("#host"))</script></body></html>');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width,height:896});await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForSelector(`[data-case-select] option[value="${caseId}"]`);
  const geometry=await page.evaluate(()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,bottom:r.bottom}};return {input:rect('[data-fuse-target]'),panel:rect('.gre-investigation'),run:rect('.gre-run-column'),toolbar:rect('.gre-toolbar'),pageWidth:document.documentElement.scrollWidth,viewport:innerWidth}});
  console.log(width,JSON.stringify(geometry));
  assert.ok(geometry.panel.bottom<=897,`workspace cut off: ${JSON.stringify(geometry)}`);
  assert.ok(geometry.input.bottom<=896,`composer cut off: ${JSON.stringify(geometry)}`);
  assert.ok(geometry.pageWidth<=width+1,'no horizontal page overflow');
  assert.ok(Math.abs(geometry.panel.width-geometry.run.width)<2,'terminal uses full workspace by default');
  if(width>900)assert.equal(geometry.toolbar.bottom-geometry.toolbar.y,42);
  await page.click('[data-testid=tool-drawer-trigger]');await page.waitForFunction(()=>document.querySelector('.gre-tool-browser').getBoundingClientRect().x>=-1);
  await page.click('[data-tool-search]');await page.type('[data-tool-search]','Subfinder');
  assert.ok(await page.$('[data-catalog-tool="information_gathering.Subfinder"]'));
  await page.keyboard.press('Escape');
  await page.click('[data-testid=inspector-toggle]');
  await page.waitForFunction(()=>document.querySelector('.gre-intel-panel').classList.contains('open'));
  await page.waitForFunction(()=>document.querySelector('.gre-intel-panel').getBoundingClientRect().right<=innerWidth+1);
  const inspector=await page.$eval('.gre-intel-panel',n=>{const r=n.getBoundingClientRect();return {width:r.width,bottom:r.bottom}});
  assert.ok(inspector.width>Math.min(300,width-24),'inspector remains usable');assert.ok(inspector.bottom<=897,'inspector bounded');
  await page.focus('[data-fuse-target]');await page.keyboard.press('Escape');assert.equal(await page.$eval('.gre-intel-panel',n=>n.classList.contains('open')),false);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
