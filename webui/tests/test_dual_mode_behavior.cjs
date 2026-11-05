'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root=path.resolve(__dirname,'../static');
test('Explicit AI toggle routes once without a runnable scan tool and renders structured results',async()=>{
 const posts=[];const answer='Fixture response\n```datatable\n'+JSON.stringify({columns:['Name','Status'],rows:[['alpha','OPEN'],['beta','CLOSED']]})+'\n```\n```nodegraph\n'+JSON.stringify({nodes:[{id:'one',label:'alpha.example'}],edges:[]})+'\n```';
 const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://fixture').pathname;
  if(p.startsWith('/api/')){res.setHeader('Content-Type','application/json');if(req.method==='POST'){let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{posts.push({p,body:JSON.parse(raw)});res.end(JSON.stringify(p==='/api/session/new'?{session_id:'synthetic-session'}:p==='/api/chat'?{answer}:{ok:true,result:{scans:[]}}));});return;}res.end(JSON.stringify({ok:true,available:true,cases:[],jobs:[],tools:[{id:'nose',name:'Nose',available:false,targetTypes:['auto']}],capabilities:[]}));return;}
  if(p.startsWith('/static/')){const f=path.resolve(root,p.slice(8));if(!f.startsWith(root+path.sep)||!fs.existsSync(f)){res.writeHead(404).end();return;}res.setHeader('Content-Type',f.endsWith('.css')?'text/css':'application/javascript');res.end(fs.readFileSync(f));return;}
  res.end('<!doctype html><head><style>body{margin:0}#host{height:100dvh}</style><link rel="stylesheet" href="/static/assimilis-chappa.css"><link rel="stylesheet" href="/static/assimilis-redeye.css"></head><body><main id="host" class="as-chappa"></main><script src="/static/assimilis-chappa.js"></script><script src="/static/assimilis-chappa-osint.js"></script><script>AssimilisChappaOSINT.mount(document.querySelector("#host"))</script></body>');
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width:1440,height:900});await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForSelector('[data-fuse-target]');await new Promise(r=>setTimeout(r,100));
  assert.equal(await page.$eval('[data-input-mode-badge]',n=>n.dataset.mode),'cmd');
  await page.focus('[data-fuse-target]');await page.keyboard.press('Tab');assert.equal(await page.$eval('[data-input-mode-badge]',n=>n.dataset.mode),'ai');
  await page.click('[data-input-mode-badge]');assert.equal(await page.$eval('[data-input-mode-badge]',n=>n.dataset.mode),'cmd');
  await page.click('[data-input-mode-badge]');await page.type('[data-fuse-target]','Explain these synthetic results');await page.keyboard.press('Enter');
  await page.waitForSelector('.gre-datatable-card',{timeout:3000});assert.equal(posts.filter(x=>x.p==='/api/chat').length,1);assert.equal(posts.filter(x=>x.p.includes('investigate')).length,0);
  assert.equal(await page.$eval('[data-fuse-run]',n=>n.disabled),false);assert.equal(await page.$eval('.gre-intel-panel',n=>n.classList.contains('open')),true);
  assert.equal(await page.$$eval('.gre-datatable-table tbody tr',ns=>ns.length),2);await page.type('.gre-datatable-filter','beta');assert.equal(await page.$$eval('.gre-datatable-table tbody tr',ns=>ns.length),1);
  await page.click('.gre-nodegraph-canvas g');assert.equal(await page.$eval('[data-fuse-target]',n=>n.value),'alpha.example');assert.deepEqual(errors,[]);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
