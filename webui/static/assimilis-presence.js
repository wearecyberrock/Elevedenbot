/* Assimilis visual presence: interface state, not simulated feelings or hidden reasoning. */
(function(){'use strict';
function init(){
 const main=document.querySelector('.main');if(!main)return;
 const host=document.querySelector('.messages-shell'),messages=document.getElementById('messages');if(!host||!messages)return;
 host.classList.add('as-reactor-host');
 const face=document.createElement('section');face.id='assimilisPresence';face.setAttribute('aria-label','Assimilis reactor');face.dataset.state='ready';face.dataset.engaged='false';
 face.innerHTML=`<div class="as-reactor-assembly" aria-hidden="true"><svg viewBox="0 0 512 512" focusable="false"><defs><radialGradient id="asCoreField"><stop stop-color="#ff1f3d" stop-opacity=".13"/><stop offset=".7" stop-color="#ff1f3d" stop-opacity=".025"/><stop offset="1" stop-color="#ff1f3d" stop-opacity="0"/></radialGradient></defs><circle cx="256" cy="256" r="232" fill="url(#asCoreField)"/><g fill="none" class="as-reactor-ring-outer"><circle cx="256" cy="256" r="226" stroke="#ff1f3d" stroke-width="1" opacity=".3"/><circle cx="256" cy="256" r="217" stroke="#ff1f3d" stroke-width="4" stroke-dasharray="140 18 48 14 90 36"/><path d="M256.00 57.00L256.00 43.00 M277.32 53.12L278.26 44.17 M298.41 56.46L300.29 47.65 M319.04 61.98L321.82 53.42 M338.97 69.64L342.63 61.41 M355.50 83.66L362.50 71.54 M375.91 90.96L381.20 83.68 M392.50 104.40L398.52 97.71 M407.60 119.50L414.29 113.48 M421.04 136.09L428.32 130.80 M428.34 156.50L440.46 149.50 M442.36 173.03L450.59 169.37 M450.02 192.96L458.58 190.18 M455.54 213.59L464.35 211.71 M458.88 234.68L467.83 233.74 M455.00 256.00L469.00 256.00 M458.88 277.32L467.83 278.26 M455.54 298.41L464.35 300.29 M450.02 319.04L458.58 321.82 M442.36 338.97L450.59 342.63 M428.34 355.50L440.46 362.50 M421.04 375.91L428.32 381.20 M407.60 392.50L414.29 398.52 M392.50 407.60L398.52 414.29 M375.91 421.04L381.20 428.32 M355.50 428.34L362.50 440.46 M338.97 442.36L342.63 450.59 M319.04 450.02L321.82 458.58 M298.41 455.54L300.29 464.35 M277.32 458.88L278.26 467.83 M256.00 455.00L256.00 469.00 M234.68 458.88L233.74 467.83 M213.59 455.54L211.71 464.35 M192.96 450.02L190.18 458.58 M173.03 442.36L169.37 450.59 M156.50 428.34L149.50 440.46 M136.09 421.04L130.80 428.32 M119.50 407.60L113.48 414.29 M104.40 392.50L97.71 398.52 M90.96 375.91L83.68 381.20 M83.66 355.50L71.54 362.50 M69.64 338.97L61.41 342.63 M61.98 319.04L53.42 321.82 M56.46 298.41L47.65 300.29 M53.12 277.32L44.17 278.26 M57.00 256.00L43.00 256.00 M53.12 234.68L44.17 233.74 M56.46 213.59L47.65 211.71 M61.98 192.96L53.42 190.18 M69.64 173.03L61.41 169.37 M83.66 156.50L71.54 149.50 M90.96 136.09L83.68 130.80 M104.40 119.50L97.71 113.48 M119.50 104.40L113.48 97.71 M136.09 90.96L130.80 83.68 M156.50 83.66L149.50 71.54 M173.03 69.64L169.37 61.41 M192.96 61.98L190.18 53.42 M213.59 56.46L211.71 47.65 M234.68 53.12L233.74 44.17" stroke="#ff1f3d" stroke-width="1.4" opacity=".75"/></g><g fill="none" class="as-reactor-ring-inner"><circle cx="256" cy="256" r="186" stroke="#19d3f2" stroke-width="2" stroke-dasharray="74 18 20 75" opacity=".65"/><circle cx="256" cy="256" r="174" stroke="#ff1f3d" stroke-width="1" opacity=".3"/><path d="M256 82V112M430 256H400M256 430V400M82 256H112" stroke="#19d3f2" stroke-width="3"/></g><g fill="none" stroke="#ff1f3d"><circle cx="256" cy="256" r="147" stroke-width="1" opacity=".18"/><circle class="as-reactor-state-arc" cx="256" cy="256" r="155" stroke-width="3" stroke-dasharray="42 930"/><path d="M176 333H336M166 342H205M307 342H346" stroke-width="1" opacity=".55"/></g><g class="as-reactor-core"><path d="M204 315L256 171L308 315M222 266H290" fill="none" stroke="#ff1f3d" stroke-width="11" stroke-linejoin="miter"/><path d="M197 315L249 171" fill="none" stroke="#19d3f2" stroke-width="2" opacity=".75"/><circle class="as-reactor-dot-halo" cx="256" cy="229" r="17" fill="#ff1f3d" opacity=".12"/><circle id="assimilisReactorDot" cx="256" cy="229" r="6" fill="#19d3f2"/><circle cx="256" cy="229" r="2" fill="#eaffff"/></g></svg></div><div class="as-reactor-footer"><div class="as-face-caption"><span>ASSIMILIS</span><strong id="assimilisMood" aria-live="polite" aria-atomic="true">Ready</strong></div><div class="as-face-actions"><button id="asTalk" type="button">Talk</button><button id="asStopVoice" type="button" hidden>Stop voice</button><button id="asBack" type="button">Ambient · Esc</button></div></div>`;
 host.prepend(face);
 const toolbar=document.createElement('div');toolbar.className='as-presence-toolbar';
 const faceBtn=document.createElement('button');faceBtn.id='assimilisFaceButton';faceBtn.type='button';faceBtn.textContent='Face';faceBtn.setAttribute('aria-label','Toggle Assimilis reactor');faceBtn.setAttribute('aria-expanded','false');faceBtn.setAttribute('aria-controls','assimilisPresence');
 const initiativeBtn=document.createElement('button');initiativeBtn.type='button';initiativeBtn.id='assimilisInitiativeButton';initiativeBtn.textContent='Initiative: off';
 toolbar.append(faceBtn,initiativeBtn);document.querySelector('.app-titlebar')?.appendChild(toolbar);
 const greeting=document.createElement('div');greeting.id='assimilisGreeting';greeting.setAttribute('role','status');greeting.textContent='Welcome back, Shakir.';
 document.querySelector('.main')?.prepend(greeting);
 const notice=document.createElement('div');notice.id='assimilisPresenceNotice';notice.setAttribute('role','status');document.body.appendChild(notice);
 let explicit=false,lastVoice=false,voiceSuppressed=false,stateTimer=null,lastState='';
 function front(value){
  if(face.dataset.engaged===String(value))return;
  const top=messages.scrollTop;
  const readingOlder=messages.scrollHeight>messages.clientHeight+80&&top+messages.clientHeight<messages.scrollHeight-80;
  face.dataset.engaged=String(value);host.classList.toggle('as-reactor-engaged',value);
  faceBtn.setAttribute('aria-expanded',String(value));faceBtn.textContent=value?'Ambient':'Face';
  if(readingOlder){
   const restore=()=>{messages.scrollTop=top;};restore();requestAnimationFrame(restore);
   face.addEventListener('transitionend',restore,{once:true});
  }
 }
 function show(){explicit=true;voiceSuppressed=false;front(true);tick();}
 function hide(){explicit=false;voiceSuppressed=!!window._voiceModeActive?.();front(false);}
 faceBtn.addEventListener('click',()=>face.dataset.engaged==='true'?hide():show());
 document.getElementById('asBack').addEventListener('click',hide);
 document.getElementById('asTalk').addEventListener('click',()=>{if(!window._voiceModeActive?.())document.getElementById('btnVoiceMode')?.click();tick();});
 document.getElementById('asStopVoice').addEventListener('click',()=>{
  const ta=document.getElementById('msg'),draft=ta?.value||'';window._voiceModeDeactivate?.();
  if(ta){ta.value=draft;ta.dispatchEvent(new Event('input',{bubbles:true}));}tick();
 });
 function say(text){notice.textContent=text;notice.classList.add('visible');setTimeout(()=>notice.classList.remove('visible'),10000);}
 function tick(){
  if(document.hidden)return;
  const voice=!!window._voiceModeActive?.();let state='ready';
  if(voice){const indicator=document.getElementById('voiceModeIndicator');for(const s of ['listening','thinking','speaking'])if(indicator?.classList.contains(s))state=s;}
  else if(typeof S!=='undefined'&&S.busy)state='thinking';
  if(lastState!==state){face.dataset.state=state;document.getElementById('assimilisMood').textContent=state[0].toUpperCase()+state.slice(1);lastState=state;}
  document.getElementById('asStopVoice').hidden=!voice;document.getElementById('asTalk').hidden=voice;
  if(voice!==lastVoice){if(!voice)voiceSuppressed=false;lastVoice=voice;}
  front(explicit||(voice&&!voiceSuppressed));
 }
 function watch(){if(stateTimer)clearInterval(stateTimer);stateTimer=null;face.dataset.sleeping=String(document.hidden);if(!document.hidden){tick();stateTimer=setInterval(tick,700);}}
 document.addEventListener('visibilitychange',watch);watch();
 if(typeof IntersectionObserver!=='undefined')new IntersectionObserver(entries=>{face.dataset.offscreen=String(!entries[0].isIntersecting);}).observe(host);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&face.dataset.engaged==='true'){e.preventDefault();hide();}},true);
 const controller=window.AssimilisInitiative&&window.AssimilisInitiative((...args)=>api(...args));
 async function initiative(action){
  if(!controller){say('Initiative controller is unavailable.');return;}
  initiativeBtn.disabled=true;
  try{
   let result;
   if(action==='on'){
    const agree=window.confirm('Enable a planning trial: one suggestion every 6 hours, up to 4 runs. Uses your configured model and may consume quota. No execution tools or external delivery. Plans appear in Tasks and native completion notifications. Use /initiative off to pause. Continue?');if(!agree)return;
    result=await controller.enable(typeof S!=='undefined'?(S.messages||[]):[]);
   }else if(action==='off')result=await controller.disable();else result=await controller.status();
   initiativeBtn.textContent='Initiative: '+(result.enabled?'on':'off');initiativeBtn.dataset.enabled=result.enabled?'true':'false';
   say(result.enabled?'Initiative on: a six-hour planning trial is saved. Results appear under Tasks.':'Initiative is off. Default welcome greeting remains on.');
  }catch(e){say('Initiative could not be configured: '+(e.message||String(e)));}finally{initiativeBtn.disabled=false;}
 }
 initiativeBtn.addEventListener('click',()=>initiative(initiativeBtn.dataset.enabled==='true'?'off':'on'));
 controller?.status().then(r=>{initiativeBtn.textContent='Initiative: '+(r.enabled?'on':'off');initiativeBtn.dataset.enabled=r.enabled?'true':'false';}).catch(()=>{initiativeBtn.textContent='Initiative: unavailable';});
 function command(){const ta=document.getElementById('msg'),v=ta?.value.trim().toLowerCase();
  if(v==='/face'||v==='show your face'||v==='show me your face'){ta.value='';ta.dispatchEvent(new Event('input',{bubbles:true}));show();return true;}
  const m=/^\/initiative(?:\s+(on|off|status))?$/.exec(v||'');if(m){ta.value='';ta.dispatchEvent(new Event('input',{bubbles:true}));initiative(m[1]||'status');return true;}return false;
 }
 document.getElementById('msg')?.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&command()){e.preventDefault();e.stopImmediatePropagation();}},true);
 document.getElementById('btnSend')?.addEventListener('click',e=>{if(command()){e.preventDefault();e.stopImmediatePropagation();}},true);
 const emptyTitle=document.querySelector('[data-i18n="empty_title"]');if(emptyTitle){emptyTitle.removeAttribute('data-i18n');emptyTitle.textContent='What are we working on, Shakir?';}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
