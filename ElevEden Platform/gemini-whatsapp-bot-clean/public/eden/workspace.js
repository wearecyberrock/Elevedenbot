(() => {
 'use strict';

 // Home owns the browsing surface; embedded apps keep their own runtime and forms.
 // Only same-origin HTML links enter the HUD. Downloads, APIs, and new tabs stay native.
 function createHUD() {
  const host=document.querySelector('#core.jarvis-core');
  if(!host||!window.EdenCore)return null;
  const core=window.EdenCore.create(host), homePage=document.querySelector('main.page');
  const homeSlot=document.createComment('Eden core home slot');host.before(homeSlot);
  const presence=document.createElement('button');presence.type='button';presence.className='hud-presence';presence.hidden=true;presence.setAttribute('aria-label','Return to Home');
  const surface=document.createElement('section');surface.className='hud-surface';surface.hidden=true;surface.setAttribute('aria-label','App workspace');
  // Layout: Eden's column on the left (dimmed core, status, Ask Eden); the open tool fills the panel on the right.
  surface.innerHTML='<header class="hud-head"><div><span class="eyebrow">TOOL</span><h1 class="hud-title"></h1></div><button type="button" class="btn btn-sm hud-wide" aria-pressed="false" title="Give the tool the whole window">Focus</button><i class="hud-progress" aria-hidden="true"></i></header><div class="hud-content"><iframe data-eden-app title="App workspace"></iframe><div class="hud-loading" role="status" hidden><div class="hud-spinner"></div><b class="hud-loading-title">Loading…</b><p class="hud-loading-note"></p><div class="hud-loading-actions" hidden><button type="button" class="btn btn-sm hud-retry">Try again</button></div></div></div>';
  const side=document.createElement('aside');side.className='hud-side';side.hidden=true;side.setAttribute('aria-label','Eden');
  side.innerHTML='<div class="hud-context"><h2>Eden</h2><p class="hud-status" role="status">Ready</p><button type="button" class="btn hud-command">Ask Eden · Ctrl K</button><button type="button" class="btn hud-power" aria-pressed="false">Low power</button><p class="hud-hint">Esc or the core takes you Home.</p></div>';
  side.prepend(presence);
  document.body.append(side,surface);
  const frame=surface.querySelector('iframe'),status=side.querySelector('.hud-status'),power=side.querySelector('.hud-power');
  const loader=surface.querySelector('.hud-loading'),wide=surface.querySelector('.hud-wide');
  let loadStarted=0,loadTick;
  // Always show that something is happening: spinner, elapsed time, and a way out when the server is slow.
  function showLoading(title){
   loadStarted=Date.now();document.body.dataset.hudLoading='true';loader.hidden=false;loader.querySelector('.hud-spinner').hidden=false;
   loader.querySelector('.hud-loading-title').textContent='Opening '+title+'…';
   loader.querySelector('.hud-loading-actions').hidden=true;
   clearInterval(loadTick);
   const note=loader.querySelector('.hud-loading-note');note.textContent='';
   loadTick=setInterval(()=>{const s=Math.round((Date.now()-loadStarted)/1000);
    note.textContent=s<4?'':s<10?s+'s · still loading':s+'s · the server is slow right now. It is still working.';
    if(s>=10)loader.querySelector('.hud-loading-actions').hidden=false;},1000);
  }
  function hideLoading(){clearInterval(loadTick);loader.hidden=true;delete document.body.dataset.hudLoading;}
  surface.querySelector('.hud-retry').onclick=()=>{const u=current;if(!u)return;showLoading(frame.title.replace(/ workspace$/,''));frame.src=u;};
  let isWide=false;try{isWide=localStorage.getItem('eden-hud-wide')==='true';}catch{}
  function applyWide(){document.body.dataset.hudWide=String(isWide);wide.setAttribute('aria-pressed',String(isWide));wide.textContent=isWide?'Exit focus':'Focus';presence.title=isWide?'Eden · Home':'';}
  applyWide();
  wide.onclick=()=>{isWide=!isWide;applyWide();try{localStorage.setItem('eden-hud-wide',String(isWide));}catch{}};
  const accents={eden:['#33c3f0','#7c5cff'],whatsapp:['#25d366','#138f64'],chappa:['#ff475c','#24cb87'],quantgent:['#e9b958','#be822d'],angel:['#559bff','#335fd0']};
  let current=null,previousFocus=null,lowPower=false,loadTimer,appObserver;
  try{lowPower=localStorage.getItem('eden-low-power')==='true';}catch{}
  function applyPower(){core.disable(lowPower);power.setAttribute('aria-pressed',String(lowPower));document.body.dataset.lowPower=String(lowPower);}
  applyPower();
  function allowed(value){
   let u;try{u=new URL(value,location.href);}catch{return null;}
   if(u.origin!==location.origin||!/^https?:$/.test(u.protocol)||/^\/(?:api|downloads|socket\.io)(?:\/|$)/.test(u.pathname)||/\.[a-z0-9]+$/i.test(u.pathname))return null;
   return u;
  }
  function identity(u){
   const p=u.pathname,bot=u.searchParams.get('bot');
   if(/chappa/.test(p)||bot==='chappa')return ['chappa','Chappa'];
   if(/quantgent/.test(p)||bot==='quantgent')return ['quantgent','Quantgent'];
   if(/^\/angel/.test(p))return ['angel','Angel'];
   if(/^\/(studio|bots|business|burmonte)/.test(p))return ['whatsapp','Wahgwan Bot'];
   return ['eden',p==='/system'?'System':p==='/access'?'Users & access':p==='/login'?'Sign in':'Eden'];
  }
  function paint(u){
   const [mode,title]=identity(u),[accent,secondary]=accents[mode];
   document.body.dataset.hudMode=mode;document.body.dataset.hudState=u.pathname==='/login'?'signin':'app';
   document.body.style.setProperty('--accent',accent);document.body.style.setProperty('--edge',accent+'66');
   core.setColors({blue:accent,cyan:accent,violet:secondary,orange:secondary});
   surface.querySelector('.hud-title').textContent=title;frame.title=title+' workspace';
   document.querySelectorAll('.app-nav a').forEach(a=>{const p=new URL(a.href).pathname;const active=p!=='/hub'&&u.pathname.startsWith(p);a.toggleAttribute('data-hud-current',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
   const tk=document.querySelector('.app-toolkit');if(tk)tk.toggleAttribute('data-current',!!tk.querySelector('a[data-hud-current]'));
   const gearLink=document.querySelector('a.app-admin');if(gearLink){if(/^\/(system|access|catalog|platform|angel|tools)(\/|$)/.test(u.pathname)||u.pathname==='/')gearLink.setAttribute('aria-current','page');else gearLink.removeAttribute('aria-current');}
   document.title=title+' · ElevEden';
  }
  function morph(from){
   const to=host.getBoundingClientRect(),reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
   host.getAnimations().forEach(a=>a.cancel());
   if(from.width&&to.width)host.animate(reduce?[{opacity:.25},{opacity:1}]:[
    {transform:`translate(${from.left-to.left}px,${from.top-to.top}px) scale(${from.width/to.width})`},
    {transform:'translate(0,0) scale(1)'}],{duration:reduce?120:400,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
  function home(push=true){
   if(!current)return;hideLoading();
   const from=host.getBoundingClientRect();
   window.EdenConsole?.close();
   current=null;appObserver?.disconnect();clearTimeout(loadTimer);frame.removeAttribute('src');surface.hidden=true;side.hidden=true;presence.hidden=true;hideLoading();
   homePage.hidden=false;homeSlot.after(host);document.body.dataset.hudState='home';
   document.body.dataset.hudMode='eden';document.body.style.removeProperty('--accent');document.body.style.removeProperty('--edge');
   morph(from);core.pause(false);core.setColors({});core.setState('idle');document.title='ElevEden · Home';
   document.querySelectorAll('.app-nav a').forEach(a=>{a.removeAttribute('data-hud-current');if(new URL(a.href).pathname==='/hub')a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
   document.querySelector('.app-toolkit')?.removeAttribute('data-current');document.querySelector('a.app-admin')?.removeAttribute('aria-current');
   if(push)history.pushState({edenHud:true,url:'/hub'},'', '/hub');
   (previousFocus?.isConnected?previousFocus:document.querySelector('#ask'))?.focus();
   window.dispatchEvent(new CustomEvent('eden-hud-home'));
  }
  function navigate(value,{push=true}={}){
   const u=allowed(value);if(!u)return false;
   if(u.pathname==='/hub'&&!u.search){home(push);return true;}
   const url=u.pathname+u.search+u.hash;
   if(current===url)return true;
   if(!current)previousFocus=document.activeElement;
   document.querySelectorAll('.app-admin[open]').forEach(menu=>menu.open=false);
   const from=host.getBoundingClientRect();
   current=url;homePage.hidden=true;presence.hidden=false;side.hidden=false;presence.append(host);surface.hidden=false;
   paint(u);morph(from);core.setState('navigating');status.textContent='Opening '+frame.title+'…';showLoading(frame.title.replace(/ workspace$/,''));
   // Panels accept input immediately; their entrance never delays navigation.
   const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
   surface.getAnimations().forEach(a=>a.cancel());
   surface.animate(reduce?[{opacity:.65},{opacity:1}]:[{opacity:.65,transform:'translateX(18px)'},{opacity:1,transform:'translateX(0)'}],{duration:reduce?120:400});
   if(push)history.pushState({edenHud:true,url},'',url);
   const loading=()=>{try{frame.contentWindow.location.replace(u.href);}catch{frame.src=u.href;}};
   if(frame.hasAttribute('src'))loading();else frame.src=u.href;
   clearTimeout(loadTimer);loadTimer=setTimeout(()=>{status.textContent='Still loading. The server is slow; you can wait or try again.';},10000);
   return true;
  }
  function intercept(e){
   const a=e.target.closest?.('a[href]');
   if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.hasAttribute('download')||(a.target&&a.target!=='_self')||a.getAttribute('href').startsWith('#')||a.classList.contains('locked'))return;
   const url=new URL(a.href,location.href);
   if(url.pathname===location.pathname&&url.search===location.search&&url.hash)return;
   if(navigate(url.href)){e.preventDefault();e.stopPropagation();}
  }
  // Capture before the legacy fly-away morph so the original canvas stays mounted.
  document.addEventListener('click',intercept,true);
  presence.onclick=()=>home();
  side.querySelector('.hud-command').onclick=()=>window.EdenConsole?.open();
  power.onclick=()=>{lowPower=!lowPower;applyPower();try{localStorage.setItem('eden-low-power',String(lowPower));}catch{}};
  function keyboard(e){
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&current){e.preventDefault();e.stopImmediatePropagation();window.EdenConsole?.open();}
   if(e.key==='Escape'&&current&&!e.defaultPrevented){
    if(document.querySelector('.edc-launch')?.getAttribute('aria-expanded')==='true'){e.preventDefault();e.stopImmediatePropagation();window.EdenConsole?.close();return;}
    e.preventDefault();
    if(isWide&&document.body.dataset.hudState==='app'){isWide=false;applyWide();try{localStorage.setItem('eden-hud-wide','false');}catch{}return;}
    home();
   }
  }
  document.addEventListener('keydown',keyboard);
  frame.addEventListener('load',()=>{
   if(!current)return;hideLoading();
   clearTimeout(loadTimer);
   try{
    appObserver?.disconnect();
    const doc=frame.contentDocument,u=new URL(frame.contentWindow.location.href);
    if(u.origin!==location.origin)throw new Error('External page');
    if(u.pathname==='/hub'){home();return;}
    current=u.pathname+u.search+u.hash;paint(u);history.replaceState({edenHud:true,url:current},'',current);
    // Same-origin app controls remain untouched; only duplicate shell chrome is hidden.
    const style=doc.createElement('style');style.textContent='html:not(.wa),html:not(.wa) body{background:transparent!important}html:not(.wa) body::before,.app-top,.edc-launch,.edc-panel,.edc-home,.eden-audio-dock{display:none!important}.page{padding-top:20px}.eden-specialist-core,.es-orbit,.es-identity,.es-presence-footer{display:none!important}.es-grid{grid-template-columns:minmax(0,1fr)!important}.es-presence{padding:12px!important}.auth-story{display:none!important}.auth-shell:not([hidden]){display:block!important;width:min(480px,100%);min-height:0!important;margin:auto}.auth-form{background:#121b2bea;border:1px solid #e9b95866;border-radius:18px;padding:28px!important}body{min-height:100vh}';doc.head.append(style);
    doc.documentElement.classList.add('in-eden');
    const theme=document.documentElement.dataset.theme;if(theme)doc.documentElement.dataset.theme=theme;
    doc.addEventListener('click',intercept);
    doc.addEventListener('keydown',keyboard);
    doc.addEventListener('focusin',e=>core.pause(!!e.target.closest('input,textarea,select,[contenteditable=true]')));
    doc.addEventListener('focusout',()=>core.pause(false));
    core.pause(false);core.setState('idle');status.textContent=u.pathname==='/login'?'Sign in to continue.':'Workspace ready';
    const syncSignIn=()=>{
     const auth=doc.querySelector('#auth, #credentials, [data-signin]');
     const signin=!!auth&&!auth.hidden&&frame.contentWindow.getComputedStyle(auth).display!=='none';
     const next=signin?'signin':'app';
     if(document.body.dataset.hudState!==next){
      const from=host.getBoundingClientRect();document.body.dataset.hudState=next;morph(from);core.pulse(.3);
      surface.animate([{opacity:.65},{opacity:1}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?120:400});
     }
    };
    appObserver=new MutationObserver(syncSignIn);appObserver.observe(doc.body,{subtree:true,attributes:true,attributeFilter:['hidden','class','style']});syncSignIn();
    frame.focus();
   }catch{status.textContent='This page could not open. Try again.';core.setState('error');loader.hidden=false;loader.querySelector('.hud-spinner').hidden=true;loader.querySelector('.hud-loading-title').textContent='This page could not load here.';loader.querySelector('.hud-loading-note').textContent='The server may be down or slow, or the page blocks embedding.';loader.querySelector('.hud-loading-actions').hidden=false;}
  });
  window.addEventListener('popstate',()=>{
   const u=location.pathname+location.search+location.hash;
   if(u==='/hub')home(false);else navigate(u,{push:false});
  });
  history.replaceState({edenHud:true,url:'/hub'},'');document.body.dataset.hudState='home';
  // One theme switch for everything: the open app follows the top bar immediately.
  new MutationObserver(()=>{try{const t=document.documentElement.dataset.theme;if(t&&frame.contentDocument)frame.contentDocument.documentElement.dataset.theme=t;}catch{}}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  // App pages loaded directly (or reloaded) come back here as /hub?open=<path> and reopen inside Eden.
  const reopen=new URLSearchParams(location.search).get('open');
  if(reopen&&allowed(reopen)){history.replaceState({edenHud:true,url:'/hub'},'','/hub');navigate(reopen);}
  return {navigate,home,core,current:()=>current};
 }
 // The HUD exists only in the top-level page; pages inside its panel still load the workspace registry below.
 window.EdenWorkspace=window.top===window.self?createHUD():null;

 // Workspace registry: Studio, System and Home read it through the eden-workspaces-ready event.
 // (The old floating Workspaces/Voice widget was removed: the top bar's Toolkit is the one place to open apps.)
 let registry=[],loaded=false;
 async function load(force=false){
  if(loaded&&!force)return;
  const r=await fetch('/api/business');if(!r.ok)throw new Error('Could not load assigned workspaces.');const d=await r.json();
  registry=[{name:'Workspace hub',url:'/hub'}];
  registry.push({name:'Eden · System dashboard',url:'/',accessible:d.actor.role==='admin'});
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
   registry.push({name:b.name,url,platformBot:true,category:b.category||'software_tool',readiness:b.readiness,capabilities:b.capabilities,accessible:accessible&&b.enabled,bot:b});
  }
  registry.push({name:'Tasks & budgets',url:'/platform',accessible:true});
  for(const tool of catalogue?.tools || []) registry.push({name:tool.name || tool.id,url:'/tools/'+encodeURIComponent(tool.id),tool:true,category:'software_tool',readiness:tool.readiness,accessible:tool.accessible,capabilities:tool.capabilities});
  try{const r=await fetch('/api/catalog/downloads');if(r.ok){const d=await r.json();for(const item of d.downloads)registry.push({name:item.name,url:'/catalog',category:'download',readiness:item.readiness,accessible:item.accessible,download:item});}}catch{}
  loaded=true;
  window.dispatchEvent(new CustomEvent('eden-workspaces-ready',{detail:{actor:d.actor,workspaces:registry}}));
 }
 load().catch(()=>{});
 if(location.pathname==='/hub'){setInterval(()=>{if(!document.hidden&&!window.EdenWorkspace?.current?.())load(true).catch(()=>{});},30000);window.addEventListener('focus',()=>load(true).catch(()=>{}));}
 window.addEventListener('eden-refresh-workspaces',()=>load(true).catch(()=>{}));
})();
