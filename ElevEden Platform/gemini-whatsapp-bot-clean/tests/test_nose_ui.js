'use strict';
// Offline browser fixtures: no scanners, terminals, pairing, providers or map services.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const puppeteer = require('puppeteer');
const ROOT = path.join(__dirname, '..');
const fixtureResult = {
  schemaVersion: 1, target: {kind:'domain',value:'example.test'},
  summary: 'One observed address, one unverified candidate and a reference. Some sources are unavailable.',
  findings: [
    {id:'f1',kind:'dns_address',classification:'observed',summary:'Resolved network address',value:'192.0.2.1',evidenceIds:['s1'],entityIds:['e1','e2'],confidence:{level:'observed',reason:'Recorded DNS response.'},limitations:['A network address does not establish ownership.']},
    {id:'f2',kind:'profile',classification:'candidate',summary:'<img src=x onerror="window.__injected=true"> candidate',value:'Unverified account',evidenceIds:['s2'],entityIds:['e3'],confidence:{level:'unverified',reason:'HTTP status only.'},limitations:['Not a verified person.']},
    {id:'f3',kind:'search',classification:'reference',summary:'Search reference',value:'Reference only',evidenceIds:['s3'],entityIds:['e1'],confidence:{level:'reference',reason:'No incident verification.'},limitations:[]},
    {id:'f4',kind:'hosting_hint',classification:'candidate',inferred:true,summary:'Hosting-like location near fixture data centers',evidenceIds:['s1','s4'],entityIds:['e2'],confidence:{level:'low',reason:'Offline geographic comparison.'},limitations:['A nearby data center does not establish who owns the address.']},
  ],
  entities:[
    {id:'e1',type:'domain',value:'example.test',evidenceIds:['s1']},
    {id:'e2',type:'ip',value:'192.0.2.1',evidenceIds:['s1'],geo:{lat:0,lon:0,approximate:true,method:'IP network geolocation',sourceId:'s1'}},
    {id:'e3',type:'profile',value:'<script>window.__injected=true</script>',evidenceIds:['s2']},
    {id:'e4',type:'ip',value:'invalid geo',evidenceIds:[],geo:{lat:null,lon:null}},
  ],
  relationships:[{id:'r1',fromEntityId:'e1',toEntityId:'e2',relation:'resolves_to',evidenceIds:['s1'],inferred:false},{id:'r2',fromEntityId:'missing',toEntityId:'e1',relation:'unsupported',evidenceIds:[],inferred:true}],
  sources:[
    {id:'s1',module:'dns',name:'DNS fixture',url:'https://example.test/source',observedAt:'2026-01-01T00:00:00Z',status:'completed'},
    {id:'s2',module:'profiles',name:'Candidate fixture',url:'javascript:window.__injected=true',observedAt:'2026-01-01T00:00:00Z',status:'completed'},
    {id:'s3',module:'threat',name:'Threat reputation',status:'unavailable',error:'No provider is configured.'},
    {id:'s4',module:'redeye',name:'OpenStreetMap data-center fixture',url:'https://www.openstreetmap.org/copyright',observedAt:'2026-01-01T00:00:00Z',status:'completed'},
  ],
  fusion:{version:1,entities:{e2:{region:{admin1:'<img src=x onerror="window.__injected=true">',country:'Fixture country',iso2:'FC'},datacenters:[]}},attribution:['Data-center locations: © OpenStreetMap contributors (ODbL 1.0), via God\'s Eye View by Bilawal Sidhu','<script>window.__injected=true</script> fixture credit']},
  modules:[{id:'dns',status:'completed'},{id:'threat',status:'unavailable'}],warnings:['Threat reputation is unknown, not clean.'],errors:[],counts:{observed:999,candidate:999,reference:999},
};
(async()=>{
  const requests=[];let jobs=[];let technicalReads=0;let viewerLoads=0;let viewerState={configured:false,state:'not_configured'};let delayedList=false;let signalDelayedList=null;let worldLoads=0;let delayedRead=null;let signalDelayedRead=null;let browser;
  const server=http.createServer(async(req,res)=>{
    requests.push({method:req.method,url:req.url});
    const send=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
    if(req.url==='/'){
      res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/nose.css"><style>html,body{margin:0;background:#101016}#app{width:100%;}</style></head><body><main id="app"></main><script src="/nose.js"></script><script>window.__summaries=[];window.__selected=[];window.__nose=ChappaNose.mount(document.getElementById("app"),{pollInterval:60,autoViewerStatus:false,onSummary:(text,scan)=>__summaries.push({text,id:scan.id}),onSelectFinding:f=>__selected.push(f.id),viewerStatus:{configured:false,state:"not_configured",reason:"Viewer build has not been installed."}});</script></body></html>');return;
    }
    if(req.url==='/nose.js'||req.url==='/nose.css'){res.writeHead(200,{'Content-Type':req.url.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'});res.end(fs.readFileSync(path.join(ROOT,'modules/chappa-bot/public',req.url.slice(1))));return;}
    if(req.url==='/chappa/vendor/nose-map/world.json'){worldLoads++;return send({type:'FeatureCollection',features:[{type:'Feature',properties:{name:'Offline fixture boundary'},geometry:{type:'Polygon',coordinates:[[[-20,-20],[20,-20],[20,20],[-20,20],[-20,-20]]]}},{type:'Feature',properties:{name:'Date line fixture'},geometry:{type:'MultiPolygon',coordinates:[[[[170,-10],[-170,-10],[-170,10],[170,10],[170,-10]]]]}}]});}
    if(req.url==='/api/godeye/status')return send(viewerState);
    if(req.url==='/viewer/'||req.url==='/chappa/viewer/?embed=1'){viewerLoads++;res.writeHead(200,{'Content-Type':'text/html'});res.end('<p>Offline viewer fixture. No pins.</p>');return;}
    const fusionExport=req.url.match(/^\/api\/chappa\/fusion\/([^/]+)\/(geojson|scene\.json|report\.md)$/);
    if(fusionExport){const scan=jobs.find(job=>job.id===fusionExport[1]);if(!scan?.result)return send({error:'Investigation result not found.'},404);assert.equal(req.method,'GET');return send({fixtureExport:fusionExport[2],scanId:scan.id});}
    if(req.url==='/api/chappa/nose/capabilities')return send({capabilities:[{id:'person',name:'Username candidates',available:true,description:'Candidate profile links only.'},{id:'phone',name:'Phone',available:false,description:'No provider installed.'}]});
    if(req.url==='/api/chappa/nose/scans'&&req.method==='GET'){const scans=structuredClone(jobs);if(delayedList){delayedList=false;if(signalDelayedList)signalDelayedList();await new Promise(resolve=>setTimeout(resolve,180));}return send({scans});}
    if(req.url==='/api/chappa/nose/scans'&&req.method==='POST'){
      assert.equal(req.headers['x-eleveden-request'],'1','mutation identifies application request');
      let body='';for await(const part of req)body+=part;
      const input=JSON.parse(body);assert.equal(input.activeProbes,false);assert.equal(input.type,'domain');
      const scan={schemaVersion:1,id:'scan-'+(jobs.length+1),caseId:'case-1',target:{kind:'domain',value:input.target},status:'running',createdAt:'2026-01-01T00:00:00Z',startedAt:'2026-01-01T00:00:00Z',modules:[],sourceProgress:[{module:'dns',name:'DNS lookup',status:'completed',observedAt:'2026-01-01T00:00:00Z'}],warnings:[],errors:[],result:null};jobs.unshift(scan);return send({scan},202);
    }
    const found=req.url.match(/^\/api\/chappa\/nose\/scans\/([^/]+)(\/cancel|\/technical|\/export)?$/);
    if(found){const scan=jobs.find(job=>job.id===found[1]);if(!scan)return send({error:'Investigation not found.'},404);
      if(found[2]==='/cancel'){scan.status='cancelled';return send({scan});}
      if(found[2]==='/technical'){technicalReads++;return send({artifact:{stdout:'<script>window.__injected=true</script>',stderr:'source unavailable',exitCode:0}});}
      if(found[2]==='/export')return send({schemaVersion:1,scan});
      if(scan.id==='scan-1'){scan.status='partial';scan.result=fixtureResult;scan.modules=fixtureResult.modules;scan.warnings=fixtureResult.warnings;}
      if(delayedRead===scan.id){delayedRead=null;const snapshot=structuredClone(scan);if(signalDelayedRead)signalDelayedRead();await new Promise(resolve=>setTimeout(resolve,180));return send({scan:snapshot});}
      return send({scan});
    }
    send({error:'Unexpected endpoint'},404);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  try{
    browser=await puppeteer.launch({headless:true,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
    const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.setViewport({width:1280,height:720});await page.goto(origin);await page.waitForSelector('.nose-capabilities');
    assert.equal(requests.filter(req=>req.method==='POST').length,0,'opening Nose does not start scans');
    for(const tab of ['Findings','Relationships','Map','Sources','Overview'])await page.evaluate(name=>__nose.showTab(name),tab);
    assert.equal(requests.filter(req=>req.method==='POST').length,0,'view switching is read-only');
    assert.equal(await page.$('.nose-fusion-export'),null,'no fusion exports are offered before a result exists');
    await page.select('[name=nose-type]','phone');assert(await page.$eval('.nose-button--primary',b=>b.disabled));
    assert((await page.$eval('.nose-scope-note',e=>e.textContent)).includes('unavailable'));
    await page.select('[name=nose-type]','domain');await page.type('[name=nose-target]','example.test');await page.click('.nose-button--primary');
    await page.waitForFunction(()=>__nose.getScan()?.status==='partial');
    assert.deepEqual(await page.$$eval('.nose-stat strong',nodes=>nodes.map(node=>node.textContent)),['1','2','3','1'],'counts derive from evidence, including inferred findings, not advertised counters');
    assert((await page.$eval('.nose-panel:not([hidden])',e=>e.textContent)).includes('unknown, not clean'));
    await page.evaluate(()=>__nose.showTab('Findings'));
    assert.equal(await page.$$eval('.nose-table tbody tr',nodes=>nodes.length),4);
    await page.select('select[aria-label="Evidence classification"]','candidate');assert.equal(await page.$$eval('.nose-table tbody tr',nodes=>nodes.length),2);
    await page.click('.nose-finding-link');assert.equal(await page.evaluate(()=>window.__injected),undefined,'HTML-like evidence never executes');
    assert.equal(await page.$('.nose-evidence-detail a[href^="javascript:"]'),null,'unsafe source URL is not a link');
    assert((await page.$eval('.nose-evidence-detail',e=>e.textContent)).includes('Not a verified person.'));
    await page.select('select[aria-label="Finding source"]','s4');assert.equal(await page.$$eval('.nose-table tbody tr',nodes=>nodes.length),1);
    await page.click('.nose-finding-link');
    assert((await page.$eval('.nose-evidence-detail',e=>e.textContent)).includes('OpenStreetMap data-center fixture'),'derived findings retain their named source');
    assert((await page.$eval('.nose-evidence-detail .nose-entity-region',e=>e.textContent)).includes('Fixture country'),'entity detail exposes region inferred from map coordinates');
    assert.equal(await page.$('.nose-entity-region img'),null,'region markup remains text');
    await page.select('select[aria-label="Finding source"]','all');
    await page.evaluate(()=>__nose.showTab('Relationships'));assert.equal(await page.$$eval('.nose-relationships li',nodes=>nodes.length),1,'relationships must resolve real entity IDs');
    assert.equal(await page.$('.nose-graph script'),null);
    await page.evaluate(()=>__nose.showTab('Map'));
    assert((await page.$eval('.nose-map-panel',e=>e.textContent)).includes('Viewer build has not been installed.'));
    assert((await page.$eval('.nose-map-attribution',e=>e.textContent)).includes('© OpenStreetMap contributors'),'map credits remain visible without the optional viewer');
    assert((await page.$eval('.nose-map-attribution',e=>e.textContent)).includes('Bilawal Sidhu'));
    assert.equal(await page.$('.nose-map-attribution script'),null,'attribution markup never creates elements');
    assert((await page.$eval('.nose-location .nose-entity-region',e=>e.textContent)).includes('inferred; does not establish identity or ownership'));
    assert.equal(await page.$eval('.nose-location code',e=>e.textContent),'0.00000, 0.00000','zero coordinates remain valid');
    await page.waitForSelector('.nose-world-countries path');
    assert.equal(await page.$$eval('.nose-map-pin',nodes=>nodes.length),1,'only valid recorded coordinates create map pins');
    assert.equal(await page.$eval('.nose-map-pin',node=>node.getAttribute('transform')),'translate(500 250)','zero coordinates plot at their true world position');
    await page.$eval('.nose-map-pin',node=>node.focus());await page.keyboard.press('Enter');
    assert((await page.$eval('.nose-map-selection',node=>node.textContent)).includes('Recorded DNS response.'));
    assert((await page.$eval('.nose-map-selection .nose-entity-region',node=>node.textContent)).includes('Fixture country'),'selected map evidence keeps region detail');
    assert.equal(await page.$eval('.nose-map-pin',node=>node.getAttribute('aria-pressed')),'true','keyboard pin selection opens linked evidence');
    await page.evaluate(()=>__nose.showTab('Findings'));await page.evaluate(()=>__nose.showTab('Map'));
    assert.equal(await page.$eval('.nose-map-pin',node=>node.getAttribute('aria-pressed')),'true','location selection survives view switches');
    assert.equal(worldLoads,1,'local country data loads once');
    assert((await page.$eval('.nose-map-panel',e=>e.textContent)).includes('1 located entity · 3 unlocated entities'),await page.$eval('.nose-map-panel',e=>e.textContent));
    await page.evaluate(()=>{const frame=document.createElement('iframe');frame.src='/viewer/';frame.title='Offline viewer';__nose.mountViewer(frame);__nose.setViewerStatus({state:'reachable',serviceReachable:true,rendererReady:false,bridgeAvailable:false});});
    await page.waitForSelector('.nose-viewer-slot:not([hidden]) iframe');await page.$eval('.nose-viewer-slot iframe',node=>node.scrollIntoView());await page.waitForFunction(()=>document.querySelector('.nose-viewer-slot iframe').contentDocument?.body.textContent.includes('Offline viewer'));
    for(const tab of ['Overview','Map','Sources','Map'])await page.evaluate(name=>__nose.showTab(name),tab);
    await page.evaluate(()=>__nose.setViewerStatus({state:'reachable',serviceReachable:true,rendererReady:false,bridgeAvailable:false}));
    assert.equal(viewerLoads,1,'switching tabs and status refresh preserves viewer document');
    assert((await page.$eval('.nose-map-panel',e=>e.textContent)).includes('have not been sent'));
    await page.evaluate(()=>__nose.showTab('Sources'));assert.equal(technicalReads,0,'technical artifacts load only on explicit disclosure');
    assert.deepEqual(await page.$$eval('.nose-fusion-export',nodes=>nodes.map(node=>new URL(node.href).pathname)),['/api/chappa/fusion/scan-1/geojson','/api/chappa/fusion/scan-1/scene.json','/api/chappa/fusion/scan-1/report.md']);
    assert.equal(requests.filter(req=>req.url.startsWith('/api/chappa/fusion/')).length,0,'rendering export links does not download or start work');
    assert.deepEqual(await page.$$eval('.nose-fusion-export',nodes=>nodes.map(node=>node.download)),['nose-map.geojson','nose-flythrough.json','nose-report.md']);
    for(const endpoint of ['geojson','scene.json','report.md']){
      assert.equal(await page.$eval('a.nose-fusion-export[href$="/'+endpoint+'"]',async node=>(await fetch(node.href,{credentials:'same-origin'})).status),200,'explicit '+endpoint+' link reaches its same-origin download endpoint');
    }
    assert.equal(requests.filter(req=>req.url.startsWith('/api/chappa/fusion/')&&req.method!=='GET').length,0,'export actions only read recorded results');
    await page.evaluate(()=>{[...document.querySelectorAll('summary')].find(node=>node.textContent==='Raw scanner artifacts').click();});
    await page.waitForFunction(()=>[...document.querySelectorAll('.nose-raw')].some(e=>e.textContent.includes('source unavailable')));
    assert.equal(technicalReads,1);assert.equal(await page.evaluate(()=>window.__injected),undefined);
    const artifactDir=process.env.NOSE_UI_ARTIFACT_DIR||path.join(os.tmpdir(),'nose-ui-artifacts');fs.mkdirSync(artifactDir,{recursive:true});
    for(const width of [1280,800,390,320]){
      await page.setViewport({width,height:720});
      for(const tab of ['Overview','Findings','Relationships','Map','Sources']){
        await page.evaluate(name=>__nose.showTab(name),tab);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,tab+' has no horizontal overflow at '+width);
        assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.nose-workspace *')].filter(node=>node.getBoundingClientRect().width&&/^(auto|scroll)$/.test(getComputedStyle(node).overflowY)).map(node=>node.className)),[],tab+' uses document scroll');
      }
      await page.evaluate(()=>__nose.showTab('Overview'));await page.screenshot({path:path.join(artifactDir,'nose-'+width+'.png'),fullPage:true});
    }
    await page.setViewport({width:1280,height:720});await page.click('.nose-button--primary');await page.waitForFunction(()=>__nose.getScan()?.id==='scan-2');
    await page.click('.nose-run-actions .nose-button:not(.nose-button--primary)');await page.waitForFunction(()=>__nose.getScan()?.status==='cancelled');
    await page.evaluate(()=>__nose.showTab('Sources'));assert.equal(await page.$('.nose-fusion-export'),null,'cancelled scans with no result do not offer derived downloads');
    assert.equal(requests.filter(req=>req.method==='POST'&&req.url.endsWith('/scans')).length,2,'each explicit Run creates exactly one scan');
    assert.equal(requests.filter(req=>req.method==='POST'&&req.url.endsWith('/cancel')).length,1,'Cancel targets current scan');
    assert.equal(requests.some(req=>/^\/api\/(run|pty|chains|osint)/.test(req.url)),false,'Nose does not bypass job service or use terminal execution');
    assert.equal(await page.evaluate(()=>__summaries.length),2,'each finished investigation adds one conversation summary');
    viewerState={configured:true,state:'reachable',running:true,serviceReachable:true,rendererReady:false,bridgeAvailable:false,url:'/chappa/viewer/',reason:'Expected service is reachable; renderer has not been verified.'};
    await page.evaluate(()=>{__nose.destroy();window.__nose=ChappaNose.mount(document.getElementById('app'),{pollInterval:1000});__nose.showTab('Map');});
    await page.waitForSelector('.nose-viewer-slot:not([hidden]) iframe');await page.$eval('.nose-viewer-slot iframe',node=>node.scrollIntoView());
    await page.waitForFunction(()=>document.querySelector('.nose-viewer-slot iframe').contentDocument?.body.textContent.includes('Offline viewer'));
    const currentLoads=viewerLoads;
    assert.equal(await page.$eval('.nose-viewer-slot iframe',node=>new URL(node.src).pathname),'/chappa/viewer/','viewer uses authenticated same-origin route without an advertised extra port');
    assert.equal(await page.$eval('.nose-viewer-slot iframe',node=>new URL(node.src).searchParams.get('embed')),'1','viewer opens its actual globe-only embed mode');
    for(const tab of ['Overview','Map','Findings','Map'])await page.evaluate(name=>__nose.showTab(name),tab);
    assert.equal(viewerLoads,currentLoads,'automatic map transport keeps the same frame instance');
    assert((await page.$eval('.nose-map-panel',node=>node.textContent)).includes('not been verified'));
    const delayedStarted=new Promise(resolve=>{signalDelayedList=resolve;});delayedList=true;
    await page.evaluate(()=>{void __nose.refresh();});await delayedStarted;
    await page.$eval('[name=nose-target]',node=>{node.value='new-target.test';});await page.select('[name=nose-type]','domain');await page.click('.nose-button--primary');
    await page.waitForFunction(()=>__nose.getScan()?.id==='scan-3');
    await new Promise(resolve=>setTimeout(resolve,250));
    assert.equal(await page.evaluate(()=>__nose.getScan()?.id),'scan-3','a stale investigation-list response cannot replace a newly started scan');
    assert.equal(await page.evaluate(()=>__nose.getScan()?.target.value),'new-target.test');
    const readStarted=new Promise(resolve=>{signalDelayedRead=resolve;});delayedRead='scan-3';await page.evaluate(()=>{void __nose.loadScan('scan-3',true);});await readStarted;
    await page.click('.nose-run-actions .nose-button:not(.nose-button--primary)');await page.waitForFunction(()=>__nose.getScan()?.status==='cancelled');
    await new Promise(resolve=>setTimeout(resolve,250));assert.equal(await page.evaluate(()=>__nose.getScan()?.status),'cancelled','a late running poll cannot revive a cancelled investigation');
    assert.equal(worldLoads,1,'remount reuses local geography without third-party tiles');
    assert.deepEqual(errors,[]);
    console.log('Nose UI: offline evidence/world map, fusion provenance/region/credits/download links, safe rendering, stable selection, scan race, job actions and 1280/800/390/320 page flow passed.');
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
