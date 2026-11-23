const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const fs=require('node:fs');
(async()=>{const b=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});try{
 const p=await b.newPage();await p.setViewport({width:1440,height:900});await p.setExtraHTTPHeaders({'X-Assimilis-Owner':'owner-reactor-performance'});await p.goto('http://127.0.0.1:8790/classic',{waitUntil:'domcontentloaded'});await p.waitForSelector('#assimilisPresence');await new Promise(r=>setTimeout(r,3500));
 const out={environment:'Headless Chrome on VPS, 1440x900; short samples, not GPU/power certification',samples:[]};
 for(const mode of ['ambient','engaged','animation-paused']){
  if(mode==='engaged'){await p.click('#assimilisFaceButton');await new Promise(r=>setTimeout(r,700));}
  if(mode==='animation-paused')await p.addStyleTag({content:'#assimilisPresence *{animation-play-state:paused!important}'});
  const before=await p.metrics();
  const frames=await p.evaluate(()=>new Promise(resolve=>{const start=performance.now(),times=[];let prev=start;function frame(now){times.push(now-prev);prev=now;if(now-start<2000)requestAnimationFrame(frame);else{times.sort((a,b)=>a-b);resolve({frames:times.length,elapsedMs:now-start,p95FrameGapMs:times[Math.floor(times.length*.95)]});}}requestAnimationFrame(frame);}));
  const after=await p.metrics();out.samples.push({mode,...frames,mainThreadTaskMs:(after.TaskDuration-before.TaskDuration)*1000});
 }
 fs.writeFileSync('/root/.local/state/assimilis-webui/reactor-performance.json',JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2));
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
