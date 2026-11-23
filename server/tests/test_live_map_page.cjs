// The live map page: the Assimilis core, parts coloured by live state, moving lines for work happening now,
// a "doing right now" list, drill-down into an area, and a layout that fits a phone. Data comes from
// api/live_map.build() with a faked server (systemd, health and Syncthing answers), served next to the page.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {execFileSync}=require('node:child_process');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const WEBUI=path.resolve(__dirname,'..');
const PY=fs.existsSync('/opt/assimilis/webui/.venv/bin/python')?'/opt/assimilis/webui/.venv/bin/python':'python3';

function fixture(){
 const script=`
import json, sys, tempfile, pathlib
sys.path.insert(0, ${JSON.stringify(WEBUI)})
from api import live_map
tmp = pathlib.Path(tempfile.mkdtemp())
(tmp / 'memory.sock').touch()
(tmp / 'hes').mkdir()
def unit(state='active', sub='running', cpu=0, **x):
    return {**dict(LoadState='loaded', Description='x', ActiveState=state, SubState=sub, Result='success', NRestarts='0', CPUUsageNSec=str(cpu), MemoryCurrent='52428800'), **x}
base = {p[4]: unit() for p in live_map.PARTS if p[4] and '*' not in p[4]}
for name in list(base):
    if name.endswith('.timer'):
        base[name] = unit(sub='waiting', NextElapseUSecRealtime='Tue 2026-11-03 17:00:00 UTC')
base['assimilis-speech.service'] = unit(state='failed', sub='failed', Result='signal')
looks = []
def show(units):
    looks.append(1)
    out = {u: dict(base[u], Id=u) for u in units if u in base}
    if len(looks) > 1:
        out['assimilis-wahgwan-link.service']['CPUUsageNSec'] = '400000000'
    return out
live_map._systemctl_show = show
live_map._workers = lambda: []
live_map._answers = lambda url: True
live_map.HES_DIR, live_map.NOTES_INDEX, live_map.MEMORY_SOCKET = tmp / 'hes', tmp / 'index.json', tmp / 'memory.sock'
live_map.DIRECTIVES_STATE = tmp / 'applied.json'
live_map.time.sleep = lambda s: None
status = dict(available=True, two_way=False, warning='', devices=[dict(id='ABCDEFG-HIJ', name='Phone', connected=True, completion=100, folder='idle'), dict(id='ZYXWVUT-SRQ', name='Laptop', connected=True, completion=40, folder='idle')])
print(json.dumps(live_map.build(streams=1, devices_status=status)))
`;
 return execFileSync(PY,['-c',script],{encoding:'utf8',env:{...process.env,HOME:process.env.HOME||'/root'}});
}

function serve(json){
 const page=fs.readFileSync(path.join(WEBUI,'static/live-map.html'));
 const server=http.createServer((req,res)=>{
  if(req.url.startsWith('/assimilis/api/assimilis/live-map')){res.writeHead(200,{'content-type':'application/json'});return res.end(json);}
  if(req.url.startsWith('/assimilis/live-map')){res.writeHead(200,{'content-type':'text/html'});return res.end(page);}
  res.writeHead(404);res.end();
 });
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));
}
const launch=()=>puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});

test('the live map shows live states, moving lines, what is working and drills into an area',{timeout:90000},async()=>{
 const server=await serve(fixture()),b=await launch();
 try{const p=await b.newPage();await p.setViewport({width:1400,height:900});
  await p.goto(`http://127.0.0.1:${server.address().port}/assimilis/live-map`,{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#face .core-status');
  const r=await p.evaluate(()=>({
   status:document.querySelector('#face .core-status').textContent,
   parts:document.querySelectorAll('#nodes .node').length,
   link:document.querySelector('.node[data-id="wahgwan:link"]').getAttribute('class'),
   speech:document.querySelector('.node[data-id="wahgwan:speech"]').getAttribute('class'),
   liveDots:document.querySelectorAll('.live-dot').length,
   moving:document.querySelectorAll('.edge.flow').length,
   broken:document.querySelectorAll('.edge.c-red').length,
   gauges:[...document.querySelectorAll('.gauge .v')].map(v=>v.textContent),
   doing:[...document.querySelectorAll('#inspector .item .t')].map(t=>t.textContent),
   live:document.getElementById('live').textContent}));
  assert.equal(r.status,'DOWN','a failed part turns the core red');
  assert.ok(r.parts>=34,'every part and device is drawn: '+r.parts);
  assert.match(r.link,/s-active/);assert.match(r.speech,/s-down/);
  assert.ok(r.liveDots>=3,'working parts carry a live dot');
  assert.ok(r.moving>=1,'lines from working parts move');
  assert.ok(r.broken>=1,'lines to a down part blink red');
  assert.deepEqual(r.gauges.slice(2),['1/2','1'],'devices up to date and chats being answered');
  for(const name of ['Wha Gwan link engine','Workspace app','Laptop'])assert.ok(r.doing.includes(name),name+' is listed as doing something now');
  assert.ok(r.doing.includes('Voice notes'),'the down part is listed under needs attention');
  await p.click('.node[data-id="wahgwan:link"] .core');
  const details=await p.$eval('#inspector',e=>e.innerText);
  assert.match(details,/Busy now/);assert.match(details,/CPU now/);assert.match(details,/Messages your agent sends on WhatsApp/);
  const area=await p.$('.node[data-id="notes"] .core');const box=await area.boundingBox();
  await p.mouse.click(box.x+box.width/2,box.y+box.height/2,{clickCount:2});
  await p.waitForFunction(()=>document.querySelector('#crumbs .cur')?.textContent==='Assimilis Notes');
  assert.ok(await p.$('.node[data-id="notes:device:ZYXWVUT"]'),'the notes area opens with its devices');
  assert.equal(await p.$('#face')?.then(f=>f.evaluate(e=>getComputedStyle(e.parentNode).display)),'none','the core steps aside inside an area');
  assert.ok(!JSON.stringify(await p.evaluate(()=>window.__assimilisLiveMap.state.data)).includes('HIJ'),'no full device IDs in the page');
 }finally{await b.close();server.close();}
});

test('the live map fits a phone and keeps the numbers in view',{timeout:60000},async()=>{
 const server=await serve(fixture()),b=await launch();
 try{const p=await b.newPage();await p.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
  await p.goto(`http://127.0.0.1:${server.address().port}/assimilis/live-map`,{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#mini span');
  const r=await p.evaluate(()=>({overflow:document.documentElement.scrollWidth-window.innerWidth,mini:[...document.querySelectorAll('#mini span')].map(s=>s.textContent),
   stage:document.getElementById('stage').getBoundingClientRect().height,aside:document.getElementById('inspector').getBoundingClientRect().height}));
  assert.ok(r.overflow<=0,'no sideways scrolling: '+r.overflow);
  assert.ok(r.mini.includes('1 chats now')||r.mini.some(t=>/chats now/.test(t)));
  assert.ok(r.mini.some(t=>/need attention/.test(t)));
  assert.ok(r.stage>250,'the map keeps room on a phone');
 }finally{await b.close();server.close();}
});
