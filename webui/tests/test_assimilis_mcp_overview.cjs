const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const puppeteer=require('/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
test('MCP overview shows a full small inventory and separates authentication from endpoint',async()=>{
 const b=await puppeteer.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const p=await b.newPage();await p.setRequestInterception(true);p.on('request',r=>r.abort());await p.setContent('<div id="mcpServerList"></div><input id="mcpToolSearch"><div id="mcpToolToolbar"></div><div id="mcpToolList"></div><div id="mcpToolPager"></div>');
 await p.evaluate(()=>{window.$=id=>document.getElementById(id);window.esc=x=>String(x).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');window.t=(key,...args)=>key+' '+args.join(' ');window.showToast=()=>{};window.api=async()=>({servers:[{name:'fixture',transport:'http',url:'https://mcp.example.test',headers:{Authorization:'synthetic-secret-not-for-display'},status:'active',enabled:true,tool_count:16}],toggle_supported:true});});
 const js=fs.readFileSync(path.join(__dirname,'../static/panels.js'),'utf8');const start=js.indexOf('function _mcpStatusLabel('),end=js.indexOf('\n}',js.indexOf('function loadMcpTools(){'))+2;assert.ok(start>0&&end>start);await p.addScriptTag({content:js.slice(start,end)});
 await p.evaluate(()=>{loadMcpServers();_mcpToolsCache=Array.from({length:16},(_,i)=>({name:'fixture_tool_'+i,server:'fixture',status:'active',description:'Fixture tool',schema_summary:[]}));_renderMcpTools(_mcpToolsCache,'');});
 assert.equal(await p.$$eval('.mcp-tool-row',es=>es.length),16,'A small inventory should not be buried over four pages');assert.ok(!(await p.$eval('#mcpServerList',e=>e.textContent)).includes('synthetic-secret-not-for-display'));assert.ok(await p.$('[data-mcp-view-tools]'),'Each server needs a view-tools action');await p.click('[data-mcp-view-tools]');assert.equal(await p.$eval('#mcpToolSearch',e=>e.value),'fixture');
 }finally{await b.close();}
});
