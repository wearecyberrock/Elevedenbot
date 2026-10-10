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
 async function load(){
  if(loaded)return;
  const r=await fetch('/api/business');if(!r.ok)throw new Error('Could not load assigned workspaces.');const d=await r.json();
  registry=[{name:'Workspace hub',url:'/hub',aliases:['hub','workspace hub','all bots','dashboard']}];
  if(d.actor.role==='admin')registry.push({name:'Eden · Platform console',url:'/',aliases:['full dashboard','full console','eden dashboard','eden','eden bot']},{name:'Chappa',url:'/chappa/',aliases:['chappa','chappa bot','chopper','chopper bot','chapa']},{name:'Quantgent',url:'/quantgent/',aliases:['quantgent','quantgent bot','quantum','quantum bot','quant gent','quant agent']});
  for(const b of d.businesses){const aliases=[b.label,b.label+' bot',b.id];if(normal(b.label)==='burmonte')aliases.push('bermo','bermonte','burmo','bur monte','burmonte bot','burmonte desk','staff desk');registry.push({name:b.label,url:'/business?business='+encodeURIComponent(b.id),aliases:aliases.map(normal),business:b});}
  registry.push({name:'Platform · Jobs & budgets',url:'/platform',aliases:['platform','jobs','cost controls']});
  if(d.actor.role==='admin')registry.push({name:'Burmonte · Master AI Console',url:'/burmonte',aliases:['burmonte console','business console','master console','ai console','engineering console']});
  try{const response=await fetch('/api/platform/catalogue');if(response.ok){const catalogue=await response.json();for(const b of catalogue.bots){if(!b.enabled||['eden','chappa','quantgent'].includes(b.id)||b.id.startsWith('business:'))continue;registry.push({name:b.name,url:b.workspace||'/platform?botId='+encodeURIComponent(b.id),aliases:[b.id,b.name,b.name+' bot'].map(normal),platformBot:true,capabilities:b.capabilities});}}}catch{}
  const links=panel.querySelector('.eden-switch-links');links.replaceChildren();
  for(const item of registry){const a=document.createElement('a');a.href=item.url;a.textContent=item.name;links.append(a);}
  loaded=true;
  window.dispatchEvent(new CustomEvent('eden-workspaces-ready',{detail:{actor:d.actor,workspaces:registry}}));
 }
 load().catch(()=>say('Workspaces unavailable. Try refreshing.'));
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 function stop(){enabled=false;clearTimeout(restart);recognition?.abort();mic.setAttribute('aria-pressed','false');mic.textContent='◉ Voice';}
 function listen(){
  if(!enabled)return;recognition=new Recognition();recognition.lang='en-US';recognition.continuous=true;recognition.interimResults=false;
  recognition.onresult=async e=>{for(let i=e.resultIndex;i<e.results.length;i++){if(!e.results[i].isFinal)continue;const spoken=normal(e.results[i][0].transcript);const match=spoken.match(/^(?:please )?(?:open|launch|switch to|go to|show)(?: the)? (.+?)(?: please)?$/);if(!match)continue;await load().catch(()=>{});const target=match[1].replace(/ (?:bot|workspace)$/,'');const matches=registry.filter(w=>w.aliases.some(a=>normal(a).replace(/ (?:bot|workspace)$/,'')===target));const found=matches.length===1?matches[0]:null;if(found){stop();say('Opening '+found.name+'…');location.href=found.url;return;}say('No matching workspace. Say “open” and a name from Workspaces.');}};
  recognition.onerror=e=>{if(e.error==='not-allowed'||e.error==='service-not-allowed'||e.error==='audio-capture'){stop();say('Microphone unavailable. Use the Workspaces menu.');}else if(e.error!=='no-speech'&&e.error!=='aborted'){stop();say('Voice unavailable. Use the Workspaces menu.');}};
  recognition.onend=()=>{if(enabled)restart=setTimeout(listen,400);};
  try{recognition.start();}catch{stop();say('Could not start voice. Try again.');}
 }
 mic.onclick=async()=>{if(enabled){stop();say('Voice navigation off.');return;}if(!Recognition){say('Voice navigation needs a supported browser, such as Chrome. Use Workspaces instead.');return;}try{await load();enabled=true;mic.setAttribute('aria-pressed','true');mic.textContent='◉ Listening';say('Listening. Say “open” and your bot or business name.');listen();}catch{say('Could not load workspaces. Try refreshing.');}};
 window.addEventListener('pagehide',stop);
})();
