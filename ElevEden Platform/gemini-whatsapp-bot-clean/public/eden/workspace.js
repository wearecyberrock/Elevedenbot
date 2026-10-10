(() => {
 'use strict';
 if(window.top!==window.self)return;
 const normal=s=>String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
 const widget=document.createElement('div');widget.className='eden-switch';widget.innerHTML='<button type="button" class="eden-switch-open" aria-expanded="false" aria-controls="eden-switch-panel">◈ Workspaces</button><button type="button" class="eden-switch-mic" aria-pressed="false">◉ Voice</button>';
 const panel=document.createElement('section');panel.id='eden-switch-panel';panel.className='eden-switch-panel';panel.hidden=true;panel.innerHTML='<button type="button" class="eden-close" aria-label="Close workspaces">×</button><h2>Your workspaces</h2><div class="eden-switch-links"></div><p>Enable Voice, then say “open Chappa”, “open Quantgent” or “open” followed by your business name.</p>';
 const status=document.createElement('div');status.className='eden-switch-status';status.setAttribute('role','status');
 document.body.append(widget,panel,status);
 const opener=widget.querySelector('.eden-switch-open'),mic=widget.querySelector('.eden-switch-mic');
 function toggle(){panel.hidden=!panel.hidden;opener.setAttribute('aria-expanded',String(!panel.hidden));}
 opener.onclick=toggle;panel.querySelector('.eden-close').onclick=toggle;
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)toggle();});
 let registry=[],loaded=false,enabled=false,recognition,restart=0,messageTimer;
 function say(text){clearTimeout(messageTimer);status.textContent=text;messageTimer=setTimeout(()=>status.textContent='',8000);}
 async function load(force=false){
  if(loaded&&!force)return;
  const r=await fetch('/api/business');if(!r.ok)throw new Error('Could not load assigned workspaces.');const d=await r.json();
  registry=[{name:'Workspace hub',url:'/hub',aliases:['hub','workspace hub','all bots','dashboard']}];
  registry.push({name:'Eden · System dashboard',url:'/',aliases:['full dashboard','full console','eden dashboard','eden'],accessible:d.actor.role==='admin'});
  let catalogue;
  try{const response=await fetch('/api/platform/catalogue');if(response.ok)catalogue=await response.json();}catch{}
  const bots=catalogue?.bots || [
   {id:'chappa',name:'Chappa',tenant:'chappa',capabilities:[],enabled:true},
   {id:'quantgent',name:'Quantgent',tenant:'quantgent',capabilities:[],enabled:true},
   ...d.businesses.map(b=>({id:'business:'+b.id,name:b.label,tenant:b.id,capabilities:[],enabled:true}))
  ];
  for(const b of bots){
   if(b.id==='eden')continue;
   const accessible=b.accessible ?? (d.actor.role==='admin'||d.actor.instances.includes(b.tenant));
   const view=d.actor.role==='staff'?'staff':'owner';
   const url=b[view+'_view'] || '/bots/'+encodeURIComponent(b.id)+'/'+view;
   const aliases=[b.id,b.name,b.name+' bot'];if(normal(b.name)==='burmonte')aliases.push('bermo','bermonte','burmo','bur monte','burmonte desk','staff desk');
   registry.push({name:b.name,url,aliases:aliases.map(normal),platformBot:true,category:b.category||"software_tool",readiness:b.readiness,capabilities:b.capabilities,accessible:accessible&&b.enabled,bot:b});
  }
  registry.push({name:'Tasks & budgets',url:'/platform',aliases:['platform','jobs','cost controls'],accessible:true});
  for(const tool of catalogue?.tools || []) registry.push({name:tool.name || tool.id,url:'/tools/'+encodeURIComponent(tool.id),aliases:[tool.id,tool.name||tool.id].map(normal),tool:true,category:"software_tool",readiness:tool.readiness,accessible:tool.accessible,capabilities:tool.capabilities});
  try{const r=await fetch('/api/catalog/downloads');if(r.ok){const d=await r.json();for(const item of d.downloads)registry.push({name:item.name,url:'/catalog',aliases:[normal(item.name)],category:'download',readiness:item.readiness,accessible:item.accessible,download:item});}}catch{}
  const links=panel.querySelector('.eden-switch-links');links.replaceChildren();
  for(const item of registry){const a=document.createElement('a');a.href=item.url;a.textContent=item.name+(item.accessible===false?' · Permission required':'');links.append(a);}
  loaded=true;
  window.dispatchEvent(new CustomEvent('eden-workspaces-ready',{detail:{actor:d.actor,workspaces:registry}}));
 }
 load().catch(()=>say('Workspaces unavailable. Try refreshing.'));
 if(location.pathname==='/hub'){setInterval(()=>{if(!document.hidden)load(true).catch(()=>{});},5000);window.addEventListener('focus',()=>load(true).catch(()=>{}));}
 window.addEventListener('eden-refresh-workspaces',()=>load(true).catch(()=>{}));
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 function stop(){enabled=false;clearTimeout(restart);recognition?.abort();mic.setAttribute('aria-pressed','false');mic.textContent='◉ Voice';}
 function listen(){
  if(!enabled)return;recognition=new Recognition();recognition.lang='en-US';recognition.continuous=true;recognition.interimResults=false;
  recognition.onresult=async e=>{for(let i=e.resultIndex;i<e.results.length;i++){if(!e.results[i].isFinal)continue;const spoken=normal(e.results[i][0].transcript);const match=spoken.match(/^(?:please )?(?:open|launch|switch to|go to|show)(?: the)? (.+?)(?: please)?$/);if(!match)continue;await load().catch(()=>{});const target=match[1].replace(/ (?:bot|workspace)$/,'');const matches=registry.filter(w=>w.aliases.some(a=>normal(a).replace(/ (?:bot|workspace)$/,'')===target));const found=matches.length===1?matches[0]:null;if(found?.accessible===false){say('Permission required for '+found.name+'.');return;}if(found){stop();say('Opening '+found.name+'…');location.href=found.url;return;}say('No matching workspace. Say “open” and a name from Workspaces.');}};
  recognition.onerror=e=>{if(e.error==='not-allowed'||e.error==='service-not-allowed'||e.error==='audio-capture'){stop();say('Microphone unavailable. Use the Workspaces menu.');}else if(e.error!=='no-speech'&&e.error!=='aborted'){stop();say('Voice unavailable. Use the Workspaces menu.');}};
  recognition.onend=()=>{if(enabled)restart=setTimeout(listen,400);};
  try{recognition.start();}catch{stop();say('Could not start voice. Try again.');}
 }
 mic.onclick=async()=>{if(enabled){stop();say('Voice navigation off.');return;}if(!Recognition){say('Voice navigation needs a supported browser, such as Chrome. Use Workspaces instead.');return;}try{await load();enabled=true;mic.setAttribute('aria-pressed','true');mic.textContent='◉ Listening';say('Listening. Say “open” and your bot or business name.');listen();}catch{say('Could not load workspaces. Try refreshing.');}};
 window.addEventListener('pagehide',stop);
})();
