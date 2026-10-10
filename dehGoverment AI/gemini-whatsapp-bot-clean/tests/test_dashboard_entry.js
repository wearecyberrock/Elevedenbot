const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict'),express=require('express'),puppeteer=require('puppeteer');
const {AccessService}=require('../modules/access/accessService');const root=path.resolve(__dirname,'..');fs.mkdirSync(path.join(root,'work'),{recursive:true});
(async()=>{
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dashboard-entry-'));const app=express();const access=new AccessService({file:path.join(dir,'users.json'),env:{DASHBOARD_USER:'test-admin',DASHBOARD_PASS:'test-pass'}});access.install(app);
app.get('/socket.io/socket.io.js',(req,res)=>res.type('js').send('window.io=()=>({on(){},emit(){}});'));
app.use(express.static(path.join(root,'public')));app.get('/api/business',(req,res)=>res.json({actor:access.public(req.actor),businesses:[]}));
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{
const page=await browser.newPage();await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith(base)?r.continue():r.respond({status:200,body:''}));
await page.goto(base+'/login');await page.type('#username','burmonte');await page.type('#password','123');await Promise.all([page.waitForNavigation(),page.click('#login button')]);
assert(page.url().endsWith('/business'));await page.waitForSelector('#dashboard');assert.equal(await page.$eval('.eden-boot',e=>e.open),false);
await Promise.all([page.waitForNavigation(),page.click('#dashboard')]);assert(page.url().includes('view=dashboard'));assert.equal(await page.$eval('#loginHeading',e=>e.textContent),'ElevEden dashboard');
await page.type('#username','burmonte');await page.type('#password','123');await page.click('#login button');await page.waitForFunction(()=>document.querySelector('#error').textContent.includes('business-only'));assert(page.url().includes('view=dashboard'));
await page.$eval('#username',e=>e.value='');await page.$eval('#password',e=>e.value='');await page.type('#username','test-admin');await page.type('#password','test-pass');await Promise.all([page.waitForNavigation(),page.click('#login button')]);
assert.equal(new URL(page.url()).pathname,'/');await page.waitForSelector('.brand');assert.equal(await page.$eval('.eden-boot',e=>e.open),false);
await page.setViewport({width:1440,height:1000});await page.screenshot({path:path.join(root,'work/original-dashboard-visible.png')});
console.log('PASS: owner desk opens directly, Full dashboard links to admin login, owner account stays scoped, administrator sees the original dashboard without an intro.');
}finally{await browser.close();await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
