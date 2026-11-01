'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
test('Wha Gwan text navigation and dropdown remain reachable at short and narrow viewports',async()=>{
 const b=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const p=await b.newPage();await p.setRequestInterception(true);p.on('request',r=>r.abort());
 const root=path.join(__dirname,'../deployment');const html=fs.readFileSync(path.join(root,'wahgwan.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,'');
 await p.setContent(html);await p.addStyleTag({content:fs.readFileSync(path.join(root,'wahgwan.css'),'utf8')});await p.evaluate(()=>{document.querySelector('#workspace').hidden=false;for(const e of document.querySelectorAll('#nav [hidden]'))e.hidden=false;document.body.dataset.view='start';});
 for(const [width,height] of [[1024,500],[1440,640],[390,700],[320,568],[760,500]]){
  await p.setViewport({width,height});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  // Phones swipe one row of tabs: each tab must be reachable (scrolled into view) and full size.
  const failures=await p.$$eval('#nav>button,#nav-more>summary',es=>es.filter(e=>!e.hidden).filter(e=>{e.scrollIntoView({inline:'nearest',block:'nearest',behavior:'instant'});const r=e.getBoundingClientRect();return r.height<44||r.width<44||r.left<-0.5||r.right>innerWidth+0.5||e.scrollWidth>e.clientWidth;}).map(e=>e.textContent));
  assert.deepEqual(failures,[],`${width}x${height} navigation targets`);
  await p.$eval('#nav-more',e=>{e.open=true;});
  await p.$eval('[data-view=system]',e=>e.scrollIntoView({block:'nearest'}));
  assert.equal(await p.$eval('[data-view=system]',e=>{const r=e.getBoundingClientRect();return r.height>=44&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),true);
  await p.screenshot({path:path.join(process.env.ASSIMILIS_EVIDENCE||'/root/.hermes/cache/scratch',`wahgwan-nav-after-${width}.png`)});
  await p.$eval('#nav-more',e=>{e.open=false;});
 }
 }finally{await b.close();}
});
