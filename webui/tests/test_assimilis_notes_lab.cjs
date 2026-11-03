// Assimilis Notes lab: ```math shows every form with its graph and steps, ```graph draws, ```python and ```js run
// (JS walled off from the notes), ```mermaid draws, /equation writes LaTeX into the note, and all of it still
// works with the server down. Needs the pinned binary and a built lab (lab/: npm ci && npm run build, plus
// Pyodide in space/_assimilis/lib/pyodide, which install.sh fetches).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),net=require('node:net'),os=require('node:os');
const {spawn}=require('node:child_process');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const HERE=path.resolve(__dirname,'../deployment/assimilis-notes');
const LIB=path.join(HERE,'space/_assimilis/lib');
const BIN=process.env.ASSIMILIS_NOTES_BIN||'/opt/assimilis-notes/bin/silverbullet';
const skip=!fs.existsSync(BIN)?'SilverBullet binary not installed':!fs.existsSync(path.join(LIB,'pyodide/pyodide.mjs'))?'lab not built (see the header of this file)':false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const get=url=>new Promise((res,rej)=>http.get(url,r=>{r.resume();r.on('end',()=>res(r.statusCode));}).on('error',rej));

const NOTE=['# Lab','','```math','(x+1)^2','x^2-1','2x+3=7','```','','```graph','y = sin(x)','y = x^2/10','x: -6..6','```','',
 '```python','import numpy as np','import matplotlib.pyplot as plt','print("sum", np.arange(5).sum())','plt.plot([1, 2, 3], [1, 4, 9])','x = 41','x + 1','```','',
 '```js','console.log("hello", 2 + 2)','let reach = "blocked"','try { reach = parent.document.title } catch (e) {}','let notes = "blocked"','try { notes = String((await fetch("/assimilis/notes/.fs/Lab.md")).status) } catch (e) {}','return { reach, notes }','```','',
 '```mermaid','graph TD','  A[Notes] --> B[Maths]','```','','end of note',''].join('\n');

function makeSpace(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'assimilis-lab-'));
 fs.cpSync(path.join(HERE,'space/_assimilis'),path.join(dir,'_assimilis'),{recursive:true});
 fs.copyFileSync(path.join(HERE,'space/CONFIG.md'),path.join(dir,'CONFIG.md'));
 fs.writeFileSync(path.join(dir,'Assimilis.md'),'# Assimilis\n');
 fs.writeFileSync(path.join(dir,'Lab.md'),NOTE);
 return dir;
}
async function startNotes(space,port){
 const proc=spawn(path.join(HERE,'run.sh'),[],{env:{...process.env,ASSIMILIS_NOTES_BIN:BIN,ASSIMILIS_NOTES_VAULT:space,ASSIMILIS_NOTES_PORT:String(port)},stdio:'ignore'});
 for(let i=0;i<50;i++){try{if(await get(`http://127.0.0.1:${port}/assimilis/notes/`)===200)return proc;}catch{}await sleep(200);}
 proc.kill();throw new Error('Assimilis Notes did not start');
}
const launch=()=>puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
async function open(p,port){
 // Tall enough that CodeMirror renders every block (it skips what's far off screen).
 await p.setViewport({width:1100,height:3600});
 await p.goto(`http://127.0.0.1:${port}/assimilis/notes/Lab`,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>document.querySelectorAll('.as-lens .as-form').length>=8&&document.querySelectorAll('.as-graph-plot svg').length>=4&&document.querySelector('.as-diagram svg'),{timeout:90000});
}
// A real mouse click, as a person would: SilverBullet's hover buttons must not be in the way.
async function run(p,index){
 const button=(await p.$$('.as-code .as-btn-run'))[index];
 await button.hover();await button.click();
}
const out=(p,index)=>p.$$eval('.as-code',(c,i)=>c[i].querySelector('.as-out').innerText,index);

test('the maths lens shows every form, the graph and the rules; graph and diagram blocks draw',{skip,timeout:150000},async()=>{
 const space=makeSpace(),port=await freePort(),proc=await startNotes(space,port),b=await launch();
 try{const p=await b.newPage();await open(p,port);
  const r=await p.evaluate(()=>{
   const lines=[...document.querySelectorAll('.as-lens-line')].map(l=>({
    forms:Object.fromEntries([...l.querySelectorAll('.as-form')].map(f=>[f.querySelector('.as-form-label').textContent,f.querySelector('.katex-mathml annotation')?.textContent.replace(/\s+/g,'')])),
    curves:l.querySelectorAll('.as-graph-plot path.line').length,steps:l.querySelector('.as-steps-box summary')?.textContent}));
   return {lines,graphBlockCurves:document.querySelector('.as-graph-block .as-graph-plot')?.querySelectorAll('path.line').length,text:document.querySelector('.cm-content').innerText};});
  const [square,difference,linear]=r.lines;
  assert.equal(square.forms['Expanded · same'],'x^{2}+2x+1','(x+1)^2 expands to x^2+2x+1');
  assert.equal(square.forms.Factored,'{\\left(x+1\\right)}^{2}');
  assert.equal(difference.forms.Factored,'\\left(x-1\\right)\\left(x+1\\right)','x^2-1 factors to (x-1)(x+1)');
  assert.equal(linear.forms.Solution,'x=2');
  assert.equal(linear.curves,2,'both sides of the equation are drawn');
  assert.match(linear.steps,/Show steps to solve \(6 steps\)/);
  assert.equal(r.graphBlockCurves,2);
  assert.ok(!/null/.test(r.text),'no stray "null" text');
  // Opening the steps shows each rule by name, and the block stays a widget (the cursor didn't jump in).
  const summary=(await p.$$('.as-lens-line'))[2];
  await (await summary.$('.as-steps-box summary')).click();
  const rules=await p.$$eval('.as-lens-line',(l)=>[...l[2].querySelectorAll('.as-step-rule')].map(e=>e.textContent));
  assert.deepEqual(rules.slice(0,2),['Subtract the same amount from both sides','Simplify the left side']);
  assert.ok(await p.$('.as-lens'),'the lens is still showing');
 }finally{await b.close();proc.kill();fs.rmSync(space,{recursive:true,force:true});}
});

test('Run: Python prints, returns and plots; JS runs walled off from the page and the notes',{skip,timeout:240000},async()=>{
 const space=makeSpace(),port=await freePort(),proc=await startNotes(space,port),b=await launch();
 try{const p=await b.newPage();await open(p,port);
  await run(p,1);
  await p.waitForFunction(()=>/"notes"/.test(document.querySelectorAll('.as-code')[1].querySelector('.as-out').innerText),{timeout:20000});
  const js=await out(p,1);
  assert.match(js,/hello 4/);
  assert.match(js,/"reach": "blocked"/,'JS cannot touch the editor page');
  assert.match(js,/"notes": "blocked"/,'JS cannot read the notes');
  await run(p,0);
  await p.waitForFunction(()=>document.querySelector('.as-code .as-out img'),{timeout:180000});
  const py=await out(p,0);
  assert.match(py,/sum 10/);assert.match(py,/^42$/m,'the last line\'s value is shown');
  assert.doesNotMatch(py,/Warning|Error/);
  assert.equal(fs.readFileSync(path.join(space,'Lab.md'),'utf8'),NOTE,'running code never changes the note');
 }finally{await b.close();proc.kill();fs.rmSync(space,{recursive:true,force:true});}
});

test('/equation opens a maths keyboard and its LaTeX is saved into the note',{skip,timeout:120000},async()=>{
 const space=makeSpace(),port=await freePort(),proc=await startNotes(space,port),b=await launch();
 try{const p=await b.newPage();await open(p,port);
  const last=await p.$$('.cm-line');await last[last.length-1].click();
  await p.keyboard.press('End');await p.keyboard.type(' /equation');await sleep(800);await p.keyboard.press('Enter');
  await p.waitForSelector('.as-eq-overlay math-field',{timeout:30000});
  await p.waitForFunction(()=>customElements.get('math-field'),{timeout:30000});
  await p.evaluate(()=>{const f=document.querySelector('.as-eq-overlay math-field');f.value='\\frac{1}{2}x^2';f.dispatchEvent(new Event('input'));});
  await p.waitForSelector('.as-eq-lens .as-form',{timeout:30000});
  await p.click('.as-eq-overlay .as-btn-run');
  let saved='';for(let i=0;i<30&&!saved.includes('$\\frac{1}{2}x^2$');i++){await sleep(500);saved=fs.readFileSync(path.join(space,'Lab.md'),'utf8');}
  assert.match(saved,/\$\\frac\{1\}\{2\}x\^2\$/);
  assert.doesNotMatch(saved,/\/equation/,'the slash command text is replaced');
  assert.equal(await p.$('.as-eq-overlay'),null,'the keyboard closes');
 }finally{await b.close();proc.kill();fs.rmSync(space,{recursive:true,force:true});}
});

test('with the server down, maths, graphs, diagrams and Python still work after a reload',{skip,timeout:300000},async()=>{
 const space=makeSpace(),port=await freePort();let proc=await startNotes(space,port);const b=await launch();
 try{const p=await b.newPage();await open(p,port);
  // The first visit keeps the add-ons on the device (sync.documents); give that sync time to finish.
  await sleep(45000);
  proc.kill('SIGTERM');await sleep(1500);
  assert.notEqual(await get(`http://127.0.0.1:${port}/assimilis/notes/`).catch(()=>'down'),200,'the server is really down');
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>document.querySelectorAll('.as-lens .as-form').length>=8&&document.querySelectorAll('.as-graph-plot svg').length>=4&&document.querySelector('.as-diagram svg'),{timeout:90000});
  await run(p,0);
  await p.waitForFunction(()=>document.querySelector('.as-code .as-out img')||/rror/.test(document.querySelector('.as-code .as-out')?.innerText||''),{timeout:180000});
  assert.match(await out(p,0),/sum 10/,'Python runs offline');
 }finally{await b.close();proc.kill();fs.rmSync(space,{recursive:true,force:true});}
});

test('note-language calls show as chips, but not inside code',{skip,timeout:90000},async()=>{
 const space=makeSpace(),port=await freePort();
 fs.writeFileSync(path.join(space,'Calls.md'),'# Calls\n\nremember(exam on Dec 3)\n\nMy grade is private(a C) ok\n\ndue(Nov 20 3pm, COMP2140 assignment)\n\nUse `plan(3)` in code.\n\n```python\nremember = plan(2)\n```\n');
 const proc=await startNotes(space,port),b=await launch();
 try{const p=await b.newPage();await p.setViewport({width:1100,height:1200});
  await p.goto(`http://127.0.0.1:${port}/assimilis/notes/Calls`,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>document.querySelectorAll('.as-dir').length>=3,{timeout:60000});
  await sleep(1000);
  const chips=await p.$$eval('.as-dir',c=>c.map(e=>[e.className,e.textContent]));
  assert.deepEqual(chips,[['as-dir as-dir-keep','🧠 remember · exam on Dec 3'],['as-dir as-dir-private','🔒 private · a C'],['as-dir as-dir-due','📅 due · Nov 20 3pm, COMP2140 assignment']]);
 }finally{await b.close();proc.kill();fs.rmSync(space,{recursive:true,force:true});}
});
