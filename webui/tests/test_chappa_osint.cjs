'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os');
const puppeteer=require(process.env.CHAPPA_PUPPETEER||'puppeteer-core');
const {Chappa}=require('../../organelle/chappa/osint/app.cjs'),{createServer}=require('../../organelle/chappa/osint/server.cjs');
const root=path.resolve(__dirname,'../static');
async function fixture(width,fn){
 const state=fs.mkdtempSync(path.join(os.tmpdir(),'chappa-browser-')),app=new Chappa({root:state}),api=createServer(app);
 const server=http.createServer((req,res)=>{
  res.setHeader('Content-Security-Policy',"default-src 'self';script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:;style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;worker-src 'self' blob:;img-src 'self' data: blob:;connect-src 'self';object-src 'none';font-src 'self' data: https://fonts.gstatic.com");
  if(req.url.startsWith('/api/assimilis/chappa/nose')){req.url=req.url.replace('/api/assimilis/chappa/nose','')||'/overview';api.emit('request',req,res);return;}
  const pathname=new URL(req.url,'http://fixture').pathname;
  if(pathname.startsWith('/static/')){const file=path.resolve(root,pathname.slice(8));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404).end();return;}
   res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':'application/octet-stream');fs.createReadStream(file).pipe(res);return;}
  res.end('<!doctype html><html class="dark"><head><meta charset="utf-8"><base href="/"><link rel="stylesheet" href="static/style.css"><link rel="stylesheet" href="static/assimilis.css"><link rel="stylesheet" href="static/assimilis-chappa.css"><link rel="stylesheet" href="static/assimilis-redeye.css"><script src="static/assimilis-chappa-globe.js"></script><script src="static/assimilis-chappa-osint.js"></script><script src="static/assimilis-chappa.js"></script></head><body><textarea id="msg">Keep this draft</textarea></body></html>');
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({headless:true,executablePath:process.env.CHAPPA_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
 try{const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width,height:850});await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.goto('http://127.0.0.1:'+server.address().port);await page.evaluate(()=>AssimilisChappa.open());await page.waitForSelector('.as-chappa.as-chappa-ready');
  const geometry=await page.evaluate(()=>({width:innerWidth,overflow:document.querySelector('.as-chappa').scrollWidth>document.querySelector('.as-chappa').clientWidth,navigation:[...document.querySelectorAll('.as-chappa-card,.as-chappa-exit')].map(e=>{const b=e.getBoundingClientRect();return {label:e.textContent.trim(),left:b.left,right:b.right,height:b.height};})}));
  assert.equal(geometry.overflow,false);assert.ok(geometry.navigation.every(b=>b.left>=0&&b.right<=geometry.width+1&&b.height>=44),'the entrance cards stay reachable with touch-sized targets');
  await page.click('.as-chappa-card[data-side=osint]');await page.waitForSelector('[data-nose-case-form]');await fn(page,app);assert.deepEqual(errors,[],'no uncaught application errors');
  assert.equal(await page.$eval('.as-chappa',e=>e.scrollWidth<=e.clientWidth),true,'the side workspace does not scroll sideways');
  if(process.env.CHAPPA_SCREENSHOTS)fs.writeFileSync(path.join(process.env.CHAPPA_SCREENSHOTS,width+'-geometry.json'),JSON.stringify(geometry,null,2));
 }finally{await browser.close();app.close();await new Promise(r=>server.close(r));fs.rmSync(state,{recursive:true,force:true});}
}
test('God Red Eye uses the dashboard shell, view picker and progressive case dialog',()=>fixture(1280,async(page,app)=>{
 assert.ok(await page.$('.as-chappa.as-chappa-inside'),'choosing a side enters its workspace');
 assert.ok(await page.$('.as-chappa-nav .as-chappa-home'),'the mode bar keeps its return to the CHAPPA MODE entrance');
 assert.ok(await page.$('[data-new-case]'),'case creation belongs behind a New case action');
 assert.equal(await page.$eval('[data-nose-case-form]',e=>e.closest('dialog').open),false);
 assert.deepEqual(await page.$$eval('[data-workspace-view] option',es=>es.map(e=>e.value)),['terminal','jobs','relationships','evidence','charts','map','history','case']);
 await page.select('[data-workspace-view]','evidence');await page.select('[data-workspace-view]','history');
 assert.equal(app.nose.jobs.size,0,'view switching never starts an investigation');
 await page.click('[data-new-case]');assert.equal(await page.$eval('[data-nose-case-form]',e=>e.closest('dialog').open),true);
 await page.keyboard.press('Escape');assert.ok(await page.$('.as-chappa[open]'),'escape dismisses only the case dialog');
 assert.equal(await page.$eval('[data-nose-case-form]',e=>e.closest('dialog').open),false);
 assert.equal(await page.$eval('#msg',e=>e.value),'Keep this draft');
}));

test('Operate chrome and target composer keep full touch geometry on phone',()=>fixture(390,async(page)=>{
 const geometry=await page.evaluate(()=>({nav:[...document.querySelectorAll('.as-chappa-nav button')].filter(e=>e.getClientRects().length).map(e=>{const b=e.getBoundingClientRect();return {top:b.top,height:b.height};}),target:document.querySelector('[data-fuse-target]').getBoundingClientRect().width}));
 assert.ok(geometry.nav.every(r=>r.top>=0&&r.height>=44),'mode controls stay fully inside the viewport: '+JSON.stringify(geometry));
 assert.ok(geometry.target>=200,'mobile target field remains wide enough to enter a target');
}));

test('The fused one-box records a typed target under the case and fans out; paste runs a batch',()=>fixture(1280,async(page,app)=>{
 await createCase(page);
 assert.equal(app.nose.jobs.size,0,'the one-box starts nothing on its own');
 await page.$eval('[data-fuse-target]',e=>e.value='');await page.type('[data-fuse-target]','+18765559999');
 await page.click('[data-fuse-run]');
 await page.waitForFunction(()=>/started/i.test(document.querySelector('[data-nose-status]')?.textContent),{timeout:5000});
 assert.equal(app.nose.jobs.size,1,'one lookup started from the one-box');
 assert.ok(app.cases[0].targets.some(t=>t.kind==='phone'&&t.value==='+18765559999'),'the typed target is recorded under the case authorization');
 await page.select('[data-workspace-view]','terminal');
 await page.click('.cw-targetbar button');
 await page.$eval('[data-fuse-list]',e=>e.value='');await page.type('[data-fuse-list]','+18765551111\n+18765552222\n+18765551111');
 await page.click('[data-fuse-run-all]');
 await page.waitForFunction(()=>/started/i.test(document.querySelector('[data-nose-status]')?.textContent),{timeout:5000});
 assert.equal(app.nose.jobs.size,3,'the batch dedupes and starts one lookup per distinct target');
}));

async function createCase(page,{photos=false}={}){
 await page.click('[data-new-case]');
 await page.type('[name=caseTitle]','Authorized fixture');await page.type('[name=permission]','I own this test material and authorize this investigation.');
 if(!photos)await page.type('[name=targets]','+18765550123');else await page.click('[name=allowPhotos]');
 await page.click('[data-create-case]');await page.waitForSelector('[data-case-select] option:not([value=""])');
}
test('Nose creates an authorization case, runs the real fixed scanner, exports and revokes',()=>fixture(1280,async(page,app)=>{
 assert.equal(app.nose.jobs.size,0);await createCase(page);assert.equal(app.nose.jobs.size,0,'creating permission is not consent to start a lookup');
 await page.click('[data-fuse-run]');await page.select('[data-workspace-view]','evidence');await page.select('[data-workspace-view]','evidence');await page.waitForSelector('[data-scan-state=completed]');
 assert.equal(app.nose.jobs.size,1);assert.ok([...app.nose.jobs.values()][0].result.findings.length);
 await page.select('[data-workspace-view]','evidence');if(process.env.CHAPPA_SCREENSHOTS)await page.screenshot({path:path.join(process.env.CHAPPA_SCREENSHOTS,'desktop-evidence.png')});
 const selected=app.cases[0];const report=app.report(selected.id);assert.equal(report.authorization.permission,selected.permission);
 await page.evaluate(()=>{const create=URL.createObjectURL;URL.createObjectURL=function(blob){blob.text().then(text=>window.exportedCaseReport=JSON.parse(text));return create.call(this,blob);};});
 await page.select('[data-workspace-view]','case');await page.click('[data-export-case]');await page.waitForFunction(()=>window.exportedCaseReport?.scans.length===1);
 assert.equal(await page.evaluate(()=>window.exportedCaseReport.authorization.id),selected.id);
 assert.equal(report.scans.length,1);assert.equal(report.scans[0].result.entities.some(e=>e.geo),false);
 await page.click('[data-revoke]');assert.equal(app.cases[0].revokedAt,null);await page.click('[data-confirm-revoke]');await page.waitForFunction(()=>/revoked/i.test(document.querySelector('[data-workspace-result]').textContent));
 assert.ok(app.cases[0].revokedAt);assert.equal(await page.$eval('#msg',e=>e.value),'Keep this draft');
 assert.equal(await page.$eval('[name=permission]',e=>e.value),'','successful creation does not reuse a previous permission statement');
 const other=app.createCase({title:'Separate fixture case',purpose:'self',permission:'Owner-authorized separate synthetic material for case-switch testing.',targets:[{target:selected.targets[0].value,type:'phone'}]});
 await page.select('[data-workspace-view]','terminal');await page.select('[data-workspace-view]','evidence');await page.click('[data-nose-refresh]');await page.waitForFunction(()=>document.querySelector('[data-case-select]').options.length===3);
 await page.select('[data-case-select]',other.id);assert.equal(await page.$eval('[data-case-heading]',e=>e.textContent),other.title);assert.equal(await page.$$eval('[data-scan-id]',es=>es.length),0,'selected case cannot display the other case’s findings');assert.equal(app.nose.jobs.size,1,'switching cases never starts a lookup');
}));
function photo(){const t=Buffer.alloc(128);t.write('II');t.writeUInt16LE(42,2);t.writeUInt32LE(8,4);t.writeUInt16LE(1,8);t.writeUInt16LE(0x8825,10);t.writeUInt16LE(4,12);t.writeUInt32LE(1,14);t.writeUInt32LE(26,18);t.writeUInt16LE(4,26);
 const entry=(i,tag,type,count,value)=>{const o=28+i*12;t.writeUInt16LE(tag,o);t.writeUInt16LE(type,o+2);t.writeUInt32LE(count,o+4);if(typeof value==='string')t.write(value,o+8,'ascii');else t.writeUInt32LE(value,o+8);};entry(0,1,2,2,'N');entry(1,2,5,3,80);entry(2,3,2,2,'W');entry(3,4,5,3,104);
 for(const [o,n] of [[80,18],[88,0],[96,0],[104,77],[112,0],[120,0]]){t.writeUInt32LE(n,o);t.writeUInt32LE(1,o+4);}const exif=Buffer.concat([Buffer.from('Exif\0\0'),t]),header=Buffer.from([255,216,255,225,0,0]);header.writeUInt16BE(exif.length+2,4);return Buffer.concat([header,exif,Buffer.from([255,217])]);}
test('Authorized photo metadata reaches the actual offline 3D globe on phone width',()=>fixture(390,async(page,app)=>{
 await createCase(page,{photos:true});const caseId=app.cases[0].id;
 const fixtureFile=path.join(app.root,'synthetic-exif-fixture.jpg');fs.writeFileSync(fixtureFile,photo());
 await page.select('[data-workspace-view]','case');const fileInput=await page.$('[data-photo-upload]');await fileInput.uploadFile(fixtureFile);
 await page.select('[data-workspace-view]','evidence');await page.click('[data-nose-refresh]');await page.select('[data-workspace-view]','evidence');await page.waitForSelector('[data-scan-state=completed]');
 await page.select('[data-workspace-view]','map');await page.waitForSelector('[data-globe-ready=true]',{timeout:30000});
 assert.equal(await page.$eval('[data-globe-ready]',e=>e.dataset.pinCount),'1');
 assert.match(await page.$eval('[data-globe-status]',e=>e.textContent),/metadata|not.*live/i);
 if(process.env.CHAPPA_SCREENSHOTS)await page.screenshot({path:path.join(process.env.CHAPPA_SCREENSHOTS,'phone-map.png')});
 assert.equal(await page.$eval('.as-chappa',e=>e.scrollWidth<=e.clientWidth+1),true);
 await page.evaluate(()=>{window.destroyedGlobeCount=0;const destroy=Cesium.Viewer.prototype.destroy;Cesium.Viewer.prototype.destroy=function(){window.destroyedGlobeCount++;return destroy.call(this);};});
 await page.select('[data-case-select]',caseId);await page.select('[data-workspace-view]','terminal');assert.ok(await page.evaluate(()=>window.destroyedGlobeCount>=1));assert.equal(await page.$('.os-globe'),null);
}));
