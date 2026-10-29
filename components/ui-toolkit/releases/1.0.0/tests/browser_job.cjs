// Executes upstream browser bundles ONLY inside the outer OS-restricted test unit.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=process.env.UI_ROOT||'/opt/ui-release';
const puppeteer=require('/opt/ui-deps/node_modules/puppeteer');
(async()=>{
 assert.notEqual(process.getuid(),0,'Must execute as a nonroot sandbox user');
 assert.ok(!Object.keys(process.env).some(k=>/API_KEY|TOKEN|PASSWORD|SECRET/.test(k)),'Credentials must not enter sandbox');
 for(const p of ['/root/.hermes/.env','/var/lib/assimilis-controlplane/accounts.sqlite']){let readable=true;try{fs.accessSync(p,fs.constants.R_OK);}catch{readable=false;}assert.equal(readable,false,'Private state must be hidden');}
 const fixture=path.join(root,'browser-input');const catalog=JSON.parse(fs.readFileSync(path.join(root,'assets.json')));
 const server=http.createServer((req,res)=>{try{assert.equal(req.method,'GET');const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname);assert.ok(!rel.split('/').includes('..'));const p=path.join(fixture,rel);assert.ok(p.startsWith(fixture+'/'));const data=fs.readFileSync(p);res.setHeader('Content-Type',p.endsWith('.js')?'text/javascript':'text/html');res.end(data);}catch{res.writeHead(404).end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',userDataDir:process.env.HOME+'/chrome',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--no-default-browser-check','--renderer-process-limit=2']}).catch(error=>{server.close();throw error;});
 const result={uid:process.getuid(),credentials_stripped:true,private_state_unreadable:true,engines:[],unexpected_requests:[]};
 try{for(const engine of Object.keys(catalog.engines)){
  process.stdout.write('ENGINE '+engine+'\n');
  const p=await browser.newPage();await p.setViewport({width:390,height:844});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.setRequestInterception(true);p.on('request',r=>{if(r.url().startsWith(base+'/'))r.continue();else{result.unexpected_requests.push(new URL(r.url()).origin);r.abort();}});
  await p.goto(base+'/'+engine+'/index.html',{waitUntil:'domcontentloaded'});
  assert.equal(await p.$('h1 img'),null,'Escaped holdout title must not become HTML');
  const start=Date.now();await p.click('#animate');await new Promise(r=>setTimeout(r,120));
  const moving=await p.$$eval('.tile',els=>els.some(e=>{const s=getComputedStyle(e);return Number(s.opacity)<0.99||s.transform!=='none';}));assert.equal(moving,true,engine+' must actually animate');
  await p.waitForFunction(()=>document.querySelector('#status').textContent==='Animation complete',{timeout:6000});
  const elapsed=Date.now()-start;
  await p.click('#animate');await p.click('#reset');await new Promise(r=>setTimeout(r,220));assert.equal(await p.$eval('#status',e=>e.textContent),'Reset complete',engine+': reset status');
  assert.equal(await p.$$eval('.tile',els=>els.every(e=>Number(getComputedStyle(e).opacity)===1)),true,engine+': reset must restore tiles to rest');
  assert.equal(await p.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').length),0,engine+': reset must leave no running animation');
  await p.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await p.click('#animate');assert.match(await p.$eval('#status',e=>e.textContent),/Motion reduced/);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await p.screenshot({path:process.env.HOME+'/'+engine+'-mobile.png'});
  await p.setViewport({width:320,height:568});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Holdout narrow geometry');
  assert.deepEqual(errors,[]);result.engines.push({engine,actual_motion:true,reset_stable:true,reduced_motion:true,mobile_fits:true,holdout_320_fits:true,completion_ms:elapsed,errors});await p.close();
 }
 assert.deepEqual(result.unexpected_requests,[]);fs.writeFileSync(process.env.HOME+'/browser-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
