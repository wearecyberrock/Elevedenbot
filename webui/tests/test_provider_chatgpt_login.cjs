const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const source=fs.readFileSync(__dirname+'/../static/panels.js','utf8');
function functions(){let out='';for(const name of ['_attachCodexProviderLogin','_buildProviderCard']){const at=source.indexOf('function '+name+'(');if(at<0)continue;const rest=source.slice(at);const next=rest.slice(1).search(/\n(?:async )?function /);out+=rest.slice(0,next<0?undefined:next+1)+'\n';}return out;}
async function fixture(status='success',provider={}){
 const browser=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 const page=await browser.newPage();await page.setViewport({width:390,height:700});
 await page.setContent('<textarea id="msg">Keep my unsent draft</textarea><div id="cards"></div>');
 await page.evaluate(status=>{window.calls=[];window.t=s=>s;window.esc=s=>String(s||'').replaceAll('<','&lt;');window.refreshes=0;window.loadProvidersPanel=async()=>{window.refreshes++};window.api=async(path,opts)=>{window.calls.push({path,opts});if(path.endsWith('/start'))return {flow_id:'fixture-flow',user_code:'TEST-CODE',verification_uri:'https://auth.openai.com/codex/device',poll_interval_seconds:.001};if(path.includes('/poll'))return {status,error:status==='error'?'Fixture authorization failed':undefined};return {status:'cancelled'};};},status);
 await page.addScriptTag({content:functions()});
 await page.evaluate(provider=>{const card=_buildProviderCard({id:'openai-codex',display_name:'ChatGPT / Codex',is_oauth:true,has_key:false,models:[],...provider});document.getElementById('cards').append(card);card.classList.add('open');},provider);
 return {browser,page};
}
test('native provider card offers ChatGPT login and uses scoped device endpoints without losing draft',async()=>{
 const {browser,page}=await fixture();try{
 const button=await page.$('[data-codex-login]');assert.ok(button,'missing ChatGPT sign-in button in provider card');
 await button.click();await page.waitForSelector('[data-codex-code]');
 assert.equal(await page.$eval('[data-codex-code]',e=>e.textContent),'TEST-CODE');
 assert.equal(await page.$eval('[data-codex-url]',e=>e.href),'https://auth.openai.com/codex/device');
 await page.waitForFunction(()=>window.refreshes===1,{timeout:6000});
 const calls=await page.evaluate(()=>window.calls);assert.equal(calls.filter(c=>c.path.endsWith('/start')).length,1);
 assert.deepEqual(JSON.parse(calls[0].opts.body),{provider:'openai-codex'});
 assert.ok(calls.some(c=>c.path==='/api/onboarding/oauth/poll?flow_id=fixture-flow'));
 assert.equal(await page.$eval('#msg',e=>e.value),'Keep my unsent draft');
 assert.equal(await page.$('[data-codex-code]'),null);
 }finally{await browser.close();}
});

test('cancel clears the displayed code and prevents later success refresh',async()=>{
 const {browser,page}=await fixture();try{
 await page.click('[data-codex-login]');await page.waitForSelector('[data-codex-code]');await page.click('[data-codex-cancel]');
 await new Promise(r=>setTimeout(r,1300));
 assert.equal(await page.$('[data-codex-code]'),null);assert.equal(await page.evaluate(()=>window.refreshes),0);
 const calls=await page.evaluate(()=>window.calls);assert.equal(calls.filter(c=>c.path.endsWith('/cancel')).length,1);
 assert.equal(await page.$eval('[data-codex-login]',e=>e.disabled),false);
 }finally{await browser.close();}
});

for(const status of ['expired','error'])test('authorization '+status+' is shown truthfully and permits retry',async()=>{
 const {browser,page}=await fixture(status);try{
 await page.click('[data-codex-login]');await page.waitForSelector('[data-codex-code]');await page.waitForFunction(()=>!document.querySelector('[data-codex-login]').disabled,{timeout:6000});
 assert.equal(await page.evaluate(()=>window.refreshes),0);assert.equal(await page.$('[data-codex-code]'),null);
 assert.match(await page.$eval('#cards',e=>e.textContent),status==='expired'?/Code expired/:/Fixture authorization failed/);
 assert.equal(await page.$eval('#msg',e=>e.value),'Keep my unsent draft');
 }finally{await browser.close();}
});

test('removing the provider card cancels the scoped flow and ignores stale replies',async()=>{
 const {browser,page}=await fixture();try{
 await page.click('[data-codex-login]');await page.waitForSelector('[data-codex-code]');
 await page.evaluate(()=>document.getElementById('cards').replaceChildren());await new Promise(r=>setTimeout(r,1300));
 assert.equal(await page.evaluate(()=>window.refreshes),0);assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.path.endsWith('/cancel')).length),1);
 }finally{await browser.close();}
});

test('a connected or failing ChatGPT card keeps its real status next to the sign-in button',async()=>{
 for(const [provider,want,button] of [
  [{has_key:true},/providers_oauth_hint/,'Reconnect ChatGPT subscription'],
  [{has_key:true,auth_error:'Token expired. Sign in again.'},/Token expired\. Sign in again\./,'Reconnect ChatGPT subscription'],
  [{has_key:false},/Connect your own ChatGPT subscription/,'Sign in with ChatGPT']]){
  const {browser,page}=await fixture('success',provider);try{
   assert.match(await page.$eval('.provider-card-hint',e=>e.textContent),want,JSON.stringify(provider));
   assert.equal(await page.$eval('[data-codex-login]',e=>e.textContent),button);
  }finally{await browser.close();}
 }
});
