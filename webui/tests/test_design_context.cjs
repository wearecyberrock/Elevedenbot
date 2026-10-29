const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const root=path.resolve(__dirname,'..');
test('Design Library saves reusable brand context, reloads references and prepares a non-sending draft',async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1']});
 try{
  const page=await browser.newPage();await page.setViewport({width:1280,height:900});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const png=fs.readFileSync('/root/workspace/text-panels/01-no-transport.png');
  const items=[{id:'one',title:'Logo reference',filename:'logo.png',path:'.assimilis-library/assets/logo.png',mime:'image/png'}, {id:'two',title:'Poster reference',filename:'poster.png',path:'.assimilis-library/assets/poster.png',mime:'image/png'}];
  const records=new Map();let creates=0;
  await page.setRequestInterception(true);
  page.on('request',r=>{
   const u=new URL(r.url());const send=(data,status=200)=>r.respond({status,contentType:'application/json',body:JSON.stringify(data)});
   if(u.hostname!=='design.test')return r.abort();
   if(u.pathname==='/assimilis/')return r.respond({status:200,contentType:'text/html',body:'<html class="dark"><head><link rel="stylesheet" href="static/style.css"><link rel="stylesheet" href="static/assimilis.css"><link rel="stylesheet" href="static/assimilis-library.css"></head><body><div class="layout"><nav class="rail"><div class="as-nav-scroll"></div></nav><aside class="sidebar mobile-open"><div class="sidebar-nav"><div class="as-nav-scroll"></div></div></aside><textarea id="msg">Existing draft</textarea></div></body></html>'});
   if(u.pathname==='/assimilis/api/list')return send({entries:[...records.keys()].map(p=>({name:path.basename(p),path:p,is_dir:false}))});
   if(u.pathname==='/assimilis/api/file'){
    if(u.searchParams.get('session_id')!=='fixture')return send({error:'wrong session'},403);
    const p=u.searchParams.get('path');
    if(p==='.assimilis-library/index.json')return send({content:JSON.stringify({version:1,items})});
    return records.has(p)?send({content:records.get(p)}):send({error:'missing'},404);
   }
   if(u.pathname==='/assimilis/api/file/create'){
    const body=JSON.parse(r.postData());assert.equal(body.session_id,'fixture');
    assert.match(body.path,/^\.assimilis-library\/brand-context-[a-f0-9-]+\.json$/);
    if(records.has(body.path))return send({error:'exists'},400);
    records.set(body.path,body.content);creates++;return send({ok:true,path:body.path});
   }
   if(u.pathname==='/assimilis/api/file/raw')return r.respond({status:200,contentType:'image/png',body:png});
   if(u.pathname.startsWith('/assimilis/static/')){
    const f=path.join(root,'static',path.basename(u.pathname));
    if(fs.existsSync(f))return r.respond({status:200,contentType:f.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(f)});
   }
   return send({error:'unexpected request'},404);
  });
  await page.goto('https://design.test/assimilis/');
  await page.evaluate(()=>{window.S={session:{session_id:'fixture'}};});
  for(const file of ['assimilis-design-context.js','assimilis-library.js']){
   const f=path.join(root,'static',file);assert.ok(fs.existsSync(f),'Missing design context implementation');
   await page.addScriptTag({content:fs.readFileSync(f,'utf8')});
  }
  assert.equal(await page.$eval('.rail [data-open-library]',e=>e.textContent.trim()),'Design Library');
  await page.click('.rail [data-open-library]');
  await page.waitForSelector('[data-design-select]');
  await page.click('[data-design-select="one"]');
  await page.click('[data-design-create]');
  await page.waitForSelector('[data-design-brand]');
  await page.type('[data-design-brand]','Business A');
  await page.type('[data-design-category]','Logo');
  await page.type('[data-design-rules]','Navy and cyan, clean angular forms. Preserve the original logo.');
  await page.type('[data-design-reference="one"]','Use the cyan line and strong white lettering.');
  await page.click('[data-design-save]');
  await page.waitForFunction(()=>document.querySelector('[data-design-context-status]')?.textContent.includes('Saved'));
  assert.equal(creates,1);
  let saved=JSON.parse([...records.values()][0]);
  assert.equal(saved.brand,'Business A');assert.equal(saved.category,'Logo');assert.equal(saved.references.length,1);
  assert.equal(saved.references[0].description,'Use the cyan line and strong white lettering.');
  assert.ok(saved.references[0].path.startsWith('.assimilis-library/assets/'));
  await page.keyboard.press('Escape');
  await page.click('.rail [data-open-library]');
  await page.waitForFunction(()=>document.querySelector('[data-design-context-select]')?.options.length===2);
  await page.select('[data-design-context-select]',saved.brand_id);
  await page.click('[data-design-edit]');
  assert.equal(await page.$eval('[data-design-brand]',e=>e.value),'Business A');
  assert.equal(await page.$eval('[data-design-reference="one"]',e=>e.value),'Use the cyan line and strong white lettering.');
  await page.click('[data-design-back]');
  await page.click('[data-design-select="two"]');
  await page.click('[data-design-create]');
  await page.click('[data-design-save]');
  await page.waitForFunction(()=>document.querySelector('[data-design-context-status]')?.textContent.includes('Saved'));
  assert.equal(creates,2,'New revision, not overwrite');
  const revisions=[...records.values()].map(JSON.parse).sort((a,b)=>a.saved_at.localeCompare(b.saved_at));
  assert.equal(revisions[1].references.length,2);
  assert.equal(revisions[1].brand_id,saved.brand_id);
  await page.click('[data-design-use]');
  assert.equal(await page.$('#assimilisLibrary'),null);
  const draft=await page.$eval('#msg',e=>e.value);
  assert.ok(draft.startsWith('Existing draft'));
  assert.match(draft,/Business A/);assert.match(draft,/brand-context-/);
  assert.equal(creates,2,'Use in chat must not execute generation or send');
  await page.setViewport({width:390,height:844});
  await page.click('.sidebar-nav [data-open-library]');
  await page.waitForFunction(()=>document.querySelector('[data-design-context-select]')?.options.length===2);
  await page.select('[data-design-context-select]',saved.brand_id);
  await page.click('[data-design-edit]');
  assert.ok(await page.$eval('#assimilisLibrary',e=>e.getBoundingClientRect().right<=innerWidth));
  await page.screenshot({path:'/root/.hermes/cache/scratch/design-context-mobile.png'});
  await page.click('[data-design-back]');
  await page.select('[data-design-context-select]','');
  assert.equal(await page.$$eval('[data-design-select]:checked',es=>es.length),0,'New business starts without another business’s selection');
  await page.click('[data-design-select="two"]');await page.click('[data-design-create]');
  await page.type('[data-design-brand]','Business B');await page.type('[data-design-category]','Social posts');
  await page.type('[data-design-rules]','Yellow and red banners. No Business A logo.');
  await page.click('[data-design-save]');
  await page.waitForFunction(()=>document.querySelector('[data-design-context-status]')?.textContent.includes('Saved'));
  const b=[...records.values()].map(JSON.parse).find(r=>r.brand==='Business B');
  assert.equal(b.references.length,1);assert.equal(b.references[0].id,'two');assert.notEqual(b.brand_id,saved.brand_id);
  await page.click('[data-design-use]');
  const bDraft=await page.$eval('#msg',e=>e.value);
  assert.ok(bDraft.startsWith('Existing draft'));assert.match(bDraft,/Business B/);assert.doesNotMatch(bDraft,/Business A/);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
