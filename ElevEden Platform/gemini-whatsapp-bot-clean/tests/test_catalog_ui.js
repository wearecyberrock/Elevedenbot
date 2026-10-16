'use strict';
const assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),express=require('express'),puppeteer=require('puppeteer');
const {createPlatform,syncBusiness}=require('../modules/platform/createPlatform');
const {InstanceService}=require('../modules/instances/instanceService');
const {AccessService}=require('../modules/access/accessService');
const {installPlatformRoutes}=require('../modules/platform/routes');
const {installBotRoutes}=require('../modules/access/botRoutes');
const {installCatalogRoutes}=require('../modules/catalog/routes');
(async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eden-catalog-ui-'));let server,browser;
try {
 const runtime=createPlatform({root:path.join(dir,'platform'),env:{}}),instances=new InstanceService({root:path.join(dir,'instances'),platform:runtime}),access=new AccessService({file:path.join(dir,'users.json'),env:{ SEED_DEMO_USERS: "true", DASHBOARD_USER:'root',DASHBOARD_PASS:'test'}});
 const sync=()=>{syncBusiness(runtime,{id:'primary',label:'BURMONTE',playbook:'Primary SOP'});for(const entry of instances.entries.values())syncBusiness(runtime,entry.config);};sync();
 const app=express();access.install(app);installPlatformRoutes(app,runtime,{sync});installBotRoutes(app,{runtime,access,sync});installCatalogRoutes(app,{runtime,instances,sync});app.get('/api/business',(req,res)=>res.json({actor:access.public(req.actor),businesses:[]}));app.use(express.static(path.join(__dirname,'../public')));
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium',headless:true,args:['--no-sandbox']});const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setExtraHTTPHeaders({authorization:'Basic '+Buffer.from('root:test').toString('base64')});await page.goto(base+'/catalog');await page.waitForFunction(()=>!document.getElementById('admin').hidden && document.getElementById('botTools').options.length>0);
 const fill=async(id,value)=>page.$eval('#'+id,(el,value)=>el.value=value,value);
 const saved=()=>page.waitForFunction(()=>document.getElementById('message').textContent.startsWith('Saved.'));
 await fill('botId','fresh-business');await fill('botName','Fresh business');await fill('botInstructions','Customer rules');await page.click('#botForm button');await saved();assert(instances.entries.has('fresh-business'));
 await fill('botId','planned-tool');await fill('botName','Planned application');await page.select('#botCategory','software_tool');await page.select('#botImplementation','future');await page.click('#botForm button');await page.waitForFunction(()=>Array.from(document.getElementById('duplicateSource').options).some(o=>o.value==='bots/planned-tool'));assert.equal(runtime.registry.bots.get('planned-tool').implemented,false);
 await fill('toolId','new-function');await fill('toolName','New function');await page.select('#toolImplementation','calculator');await page.click('#toolForm button');await page.waitForFunction(()=>Array.from(document.getElementById('toolExisting').options).some(o=>o.value==='new-function'));assert.equal(runtime.registry.tools.get('new-function').implementationId,'calculator');
 const file=path.join(dir,'setup.zip');fs.writeFileSync(file,'Browser upload test package');await fill('downloadId','setup');await fill('downloadName','Setup package');const input=await page.$('#downloadFile');await input.uploadFile(file);await page.click('#downloadForm button');await page.waitForFunction(()=>document.querySelector('#downloads a')?.textContent.startsWith('Download'));assert.equal(runtime.store.get('downloads','setup').size,27);
 await page.select('#duplicateSource','bots/business:fresh-business');await fill('duplicateId','fresh-copy');await fill('duplicateName','Fresh copy');await page.click('#duplicateForm button');await page.waitForFunction(()=>Array.from(document.getElementById('duplicateSource').options).some(o=>o.value==='bots/business:fresh-copy'));
 // Business bots belong to Wahgwan Bot (BURMONTE + the two catalog-created bots).
 await page.goto(base+'/studio');await page.waitForFunction(()=>Array.from(document.querySelectorAll('.bot .n')).some(el=>el.textContent==='Fresh copy'));assert.equal(await page.$$eval('.bot',els=>els.length),3);
 // Add through API while the hub is open; discovery must update without navigation or restart.
 await page.evaluate(async()=>{const r=await fetch('/api/catalog/bots',{method:'POST',headers:{'content-type':'application/json','X-Eleveden-Request':'1'},body:JSON.stringify({id:'live-bot',name:'Live bot',category:'business_bot',instructions:'Local test'})});if(!r.ok)throw Error('Live create failed');});
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('.bot .n')).some(el=>el.textContent==='Live bot'),{timeout:12000});
 // Other registered items (planned apps, tools, downloads) appear under "More" on Home; business bots do not.
 await page.goto(base+'/hub');await page.waitForFunction(()=>document.querySelectorAll('#more .tile[data-category=download]').length===1);assert(await page.$$eval('#more h3',els=>els.some(e=>e.textContent==='Planned application')));assert.equal(await page.$$eval('#more h3',els=>els.filter(e=>['Fresh copy','Live bot','BURMONTE'].includes(e.textContent)).length),0);
 await page.setViewport({width:390,height:844});await page.goto(base+'/catalog');await page.waitForFunction(()=>!document.getElementById('admin').hidden);if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))console.error(await page.evaluate(()=>Array.from(document.querySelectorAll('body *')).filter(el=>el.getBoundingClientRect().right>innerWidth).map(el=>({tag:el.tagName,id:el.id,width:el.getBoundingClientRect().width,right:el.getBoundingClientRect().right})).slice(0,25)));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.setExtraHTTPHeaders({authorization:'Basic '+Buffer.from('staff:123').toString('base64')});await page.goto(base+'/catalog');await page.waitForFunction(()=>document.querySelector('#downloads a')?.textContent.startsWith('Download'));assert.equal(await page.$eval('#admin',el=>el.hidden),true);assert.equal(await page.evaluate(async()=> (await fetch('/api/catalog/bots',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status),403);
 assert.deepEqual(errors,[]);console.log('PASS: admin catalog forms, business/application/function creation, streaming package upload, safe duplicate workflow, category filters, automatic hub discovery, staff download access and mobile layout.');
} finally {if(browser)await browser.close();if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
