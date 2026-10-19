(() => {
 'use strict';
 function createHUD() {
  const host=document.querySelector('#core.jarvis-core');
  if(!host||!window.EdenCore)return null;
  const core=window.EdenCore.create(host),homePage=document.querySelector('main.page');
  const homeSlot=document.createComment('Eden home');host.before(homeSlot);
  const presence=document.createElement('button');presence.type='button';presence.className='hud-presence';presence.hidden=true;
  presence.setAttribute('aria-label','Ask Eden');presence.title='Ask Eden · Ctrl K';presence.setAttribute('aria-expanded','false');
  const surface=document.createElement('section');surface.className='hud-surface';surface.hidden=true;surface.setAttribute('aria-label','App workspace');
  surface.innerHTML='<header class="hud-head"><button type="button" class="btn btn-sm hud-back">← Back</button><div><span class="hud-parent">Workspace / </span><h1 class="hud-title"></h1></div><p class="hud-status" role="status"></p><i class="hud-progress" aria-hidden="true"></i></header><div class="hud-loading" role="status" hidden><b class="hud-loading-title"></b><p class="hud-loading-note"></p><button type="button" class="btn btn-sm hud-retry" hidden>Try again</button></div><div class="hud-content"><iframe data-eden-app title="App workspace" scrolling="no"></iframe></div>';
  document.body.append(surface,presence);
  const frame=surface.querySelector('iframe'),status=surface.querySelector('.hud-status'),loader=surface.querySelector('.hud-loading');
  const appHero=document.createElement('div');appHero.className='hud-app-hero';appHero.hidden=true;
  surface.querySelector('.hud-content').prepend(appHero);
  let presentation='compact',destinations=['/hub'];
  let current=null,loadTimer,appObserver,detachFrame,conversation=null,conversationSlot=null,chatOpen=false;
  let savedScroll=0,savedFocus=null,lowPower=false,loadTick,loadStarted=0;
  let loadVersion=0,loadAttempts=0,retryPending=false,pendingDocument=null;
  const appDocuments=new Set();
  const accents={eden:['#33c3f0','#7c5cff'],whatsapp:['#25d366','#138f64'],chappa:['#ff475c','#24cb87'],quantgent:['#e9b958','#36bab0'],angel:['#559bff','#335fd0']};
  try{lowPower=localStorage.getItem('eden-low-power')==='true';}catch{}
  core.disable(lowPower);document.body.dataset.lowPower=String(lowPower);
  function power(value){lowPower=!!value;core.disable(lowPower);document.body.dataset.lowPower=String(lowPower);try{localStorage.setItem('eden-low-power',String(lowPower));}catch{}}
  function allowed(value){
   let u;try{u=new URL(value,location.href);}catch{return null;}
   if(u.origin!==location.origin||!/^https?:$/.test(u.protocol)||/^\/(?:api|downloads|socket\.io)(?:\/|$)/.test(u.pathname)||/\.[a-z0-9]+$/i.test(u.pathname))return null;
   return u;
  }
  function identity(u){
   const p=u.pathname,bot=u.searchParams.get('bot');
   if(/chappa/.test(p)||bot==='chappa')return ['chappa','Chappa'];
   if(/quantgent/.test(p)||bot==='quantgent')return ['quantgent','Quantgent'];
   if(/^\/hermes-ui/.test(p))return ['eden','Eden Brain'];
    if(/^\/angel/.test(p))return ['angel','Angel'];
   if(/^\/(studio|bots|business|burmonte|customers|instances)(\/|$)/.test(p))return ['whatsapp','Wahgwan Bot'];
   return ['eden',p==='/system'?'System':p==='/access'?'Users & access':p==='/catalog'?'Catalog':p==='/platform'?'Tasks & budgets':/^\/apps\/?$/.test(p)?'Eden Apps':p==='/login'?'Sign in':'Eden'];
  }
  function paint(u){
   const [mode,title]=identity(u),[accent,secondary]=accents[mode];
   document.body.dataset.hudMode=mode;
   document.body.style.setProperty('--accent',accent);document.body.style.setProperty('--edge',accent+'44');
   core.setColors({blue:accent,cyan:accent,violet:secondary,orange:secondary});
   if(mode==='chappa')core.setColors({blue:accent,cyan:'#ff7484',violet:'#9e2648',orange:'#24cb87',ink:'#fff1f4',soft:'#e0a3ae'});
   core.setIdentity?.(mode==='chappa'?{eyebrow:'CHAPPA MODE',label:'E.D.E.N.'}:{});
   surface.querySelector('.hud-title').textContent=title;frame.title=title+' workspace';
   document.querySelectorAll('.app-nav a').forEach(a=>{const p=new URL(a.href).pathname;const active=p!=='/hub'&&u.pathname.startsWith(p);a.toggleAttribute('data-hud-current',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
   document.querySelector('.app-toolkit')?.toggleAttribute('data-current',mode!=='eden');
   const gear=document.querySelector('a.app-admin');if(gear){if(mode==='eden'||mode==='angel')gear.setAttribute('aria-current','page');else gear.removeAttribute('aria-current');}
   document.title=title+' · ElevEden';
  }
  function morph(from){
   host.getAnimations().forEach(a=>a.cancel());host.style.transformOrigin='top left';const to=host.getBoundingClientRect();
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   if(from.width&&to.width)host.animate(reduced?[{opacity:.45},{opacity:1}]:[{transform:`translate(${from.left-to.left}px,${from.top-to.top}px) scale(${from.width/to.width})`},{transform:'none'}],{duration:reduced?100:360,easing:'cubic-bezier(.2,.8,.2,1)'});
   core.resize?.();
  }
  function setPresentation({workspace,mode='compact',identity:brand}={}){
   if(!current||workspace!=='chappa'||identity(new URL(current,location.origin))[0]!==workspace)return false;
   if(!['hero','compact'].includes(mode))return false;
   presentation=mode;
   surface.dataset.presentation=mode;
   // Results may arrive while Eden's global conversation is open. Remember the
   // app's latest layout without taking the shared core away from that conversation.
   if(chatOpen){appHero.hidden=mode!=='hero';return true;}
   const from=host.getBoundingClientRect();
   appHero.hidden=mode!=='hero';presence.hidden=mode==='hero';
   (mode==='hero'?appHero:presence).append(host);
   core.setIdentity?.(brand||{eyebrow:'CHAPPA MODE',label:'E.D.E.N.'});
   morph(from);return true;
  }
  function setHistory(push=true){
   const state={edenHud:true,url:current||'/hub',conversation:chatOpen,destinations:[...destinations]};
   history[push?'pushState':'replaceState'](state,'',state.url);
   const previous=destinations.at(-2);
   surface.querySelector('.hud-back').textContent=!previous||previous==='/hub'?'← Back to Home':'← Back';
  }
  function rememberDestination(url){
   if(destinations.at(-1)!==url)destinations.push(url);
   if(destinations.length>100)destinations.shift();
  }
  function attachConversation(panel,slot){conversation=panel;conversationSlot=slot;}
  function openConversation(push=true){
   if(!current||chatOpen)return false;
   const from=host.getBoundingClientRect();savedScroll=scrollY;
   savedFocus=frame.contentDocument?.activeElement||document.activeElement;
   try{while(savedFocus?.tagName==='IFRAME'&&savedFocus.contentDocument?.activeElement)savedFocus=savedFocus.contentDocument.activeElement;}catch{}
   chatOpen=true;surface.hidden=true;homePage.hidden=true;presence.hidden=true;
   core.setIdentity?.({});
   conversation.hidden=false;document.body.append(conversation);conversation.querySelector('.edc-core-slot').append(host);
   document.body.dataset.edenConversation='true';presence.setAttribute('aria-expanded','true');
   scrollTo(0,0);morph(from);if(push)setHistory();return true;
  }
  function closeConversation(push=true){
   if(!chatOpen)return false;
   const from=host.getBoundingClientRect();chatOpen=false;
   delete document.body.dataset.edenConversation;conversation.hidden=true;conversationSlot.after(conversation);
   surface.hidden=false;presence.hidden=presentation==='hero';(presentation==='hero'?appHero:presence).append(host);presence.setAttribute('aria-expanded','false');
   if(identity(new URL(current,location.origin))[0]==='chappa')core.setIdentity?.({eyebrow:'CHAPPA MODE',label:'E.D.E.N.'});
   morph(from);if(push)setHistory();
   const restoring=current;
   requestAnimationFrame(()=>{if(chatOpen||current!==restoring)return;savedFocus?.isConnected&&savedFocus.focus?.({preventScroll:true});scrollTo(0,savedScroll);});
   return true;
  }
  function loading(title){
   clearInterval(loadTick);loadStarted=Date.now();loader.hidden=false;frame.hidden=true;document.body.dataset.hudLoading='true';
   loader.dataset.state='loading';
   loader.querySelector('b').textContent='Opening '+title+'…';loader.querySelector('p').textContent='';loader.querySelector('button').hidden=true;
   loadTick=setInterval(()=>{const seconds=Math.round((Date.now()-loadStarted)/1000);if(seconds>=5)loader.querySelector('p').textContent='Still loading · '+seconds+'s';if(seconds>=10)loader.querySelector('button').hidden=false;},1000);
  }
  function loaded(){clearInterval(loadTick);clearTimeout(loadTimer);retryPending=false;loader.dataset.state='ready';loader.hidden=true;frame.hidden=false;delete document.body.dataset.hudLoading;}
  function requestFrame(){
   if(!current)return;
   const version=++loadVersion;retryPending=false;
   appObserver?.disconnect();
   clearTimeout(loadTimer);loading(frame.title.replace(/ workspace$/,''));
   try{pendingDocument=frame.contentDocument;}catch{pendingDocument=null;}
   detachFrame?.();detachFrame=window.EdenFrame?.fit(frame,{onDocument:bindDocument});
   loadTimer=setTimeout(()=>{if(current&&version===loadVersion)failedFrame();},15000);
   try{if(frame.hasAttribute('src'))frame.contentWindow.location.replace(new URL(current,location.origin).href);else frame.src=current;}catch{frame.src=current;}
  }
  function failedFrame(){
   if(!current||retryPending)return;
   clearInterval(loadTick);clearTimeout(loadTimer);delete document.body.dataset.hudLoading;
   frame.hidden=true;loader.hidden=false;loader.querySelector('button').hidden=false;
   const title=frame.title.replace(/ workspace$/,'');
   if(loadAttempts<2){
    loadAttempts++;retryPending=true;loader.dataset.state='retrying';
    loader.querySelector('b').textContent='Reconnecting to '+title+'…';
    loader.querySelector('p').textContent='Connection interrupted. Retrying '+loadAttempts+' of 2.';
    const version=loadVersion,url=current;
    loadTimer=setTimeout(()=>{if(current===url&&version===loadVersion)requestFrame();},700*loadAttempts);
   }else{
    loader.dataset.state='error';loader.querySelector('b').textContent='Could not open '+title+'.';
    loader.querySelector('p').textContent='Check your connection and try again.';
   }
   if(identity(new URL(current,location.origin))[0]==='chappa')setPresentation({workspace:'chappa',mode:'hero'});
   core.setState('error');
  }
  function home(push=true,remember=true){
   if(chatOpen)closeConversation(false);
   if(!current)return;const from=host.getBoundingClientRect();current=null;
   ++loadVersion;pendingDocument=null;loadAttempts=0;
   detachFrame?.();detachFrame=null;appObserver?.disconnect();clearTimeout(loadTimer);loaded();
   frame.removeAttribute('src');surface.hidden=true;presence.hidden=true;homePage.hidden=false;homeSlot.after(host);
   appHero.hidden=true;presentation='compact';delete surface.dataset.presentation;core.setIdentity?.({});
   if(conversation){conversation.hidden=false;conversationSlot.after(conversation);}
   document.body.dataset.hudState='home';delete document.body.dataset.edenConversation;
   document.body.dataset.hudMode='eden';document.body.style.removeProperty('--accent');document.body.style.removeProperty('--edge');
   core.pause(false);core.setColors({});core.setState('idle');document.title='ElevEden · Home';
   document.querySelectorAll('.app-nav a').forEach(a=>{a.removeAttribute('data-hud-current');if(new URL(a.href).pathname==='/hub')a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
   document.querySelector('.app-toolkit')?.removeAttribute('data-current');document.querySelector('a.app-admin')?.removeAttribute('aria-current');
   if(remember)rememberDestination('/hub');
   scrollTo(0,0);morph(from);if(push)setHistory();window.dispatchEvent(new CustomEvent('eden-hud-home'));
  }
  function navigate(value,{push=true,remember=true}={}){
   const u=allowed(value);if(!u)return false;
   if(u.pathname==='/hub'&&!u.search){home(push,remember);return true;}
   if(chatOpen)closeConversation(false);
   const url=u.pathname+u.search+u.hash;if(current===url)return true;
   if(remember)rememberDestination(url);
   document.querySelectorAll('.app-menu[open]').forEach(m=>m.open=false);
   const from=host.getBoundingClientRect();current=url;homePage.hidden=true;presence.hidden=false;presence.append(host);surface.hidden=false;
   appHero.hidden=true;presentation='compact';delete surface.dataset.presentation;
   if(conversation)conversation.hidden=true;
   document.body.dataset.hudState='app';paint(u);scrollTo(0,0);morph(from);core.setState('navigating');
   status.textContent='';if(push)setHistory();loadAttempts=0;requestFrame();
   return true;
  }
  function intercept(e){
   const a=e.target.closest?.('a[href]');
   if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.hasAttribute('download')||(a.target&&a.target!=='_self')||a.getAttribute('href').startsWith('#')||a.classList.contains('locked'))return;
   const url=new URL(a.href,location.href);
   if(url.pathname===location.pathname&&url.search===location.search&&url.hash)return;
   if(navigate(url.href)){e.preventDefault();e.stopPropagation();}
  }
  function keyboard(e){
   if(e.defaultPrevented||e.target.closest?.('dialog[open]')||document.querySelector('.app-menu[open]'))return;
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();e.stopImmediatePropagation();window.EdenConsole?.open();}
   if(e.key==='Escape'&&chatOpen){e.preventDefault();e.stopImmediatePropagation();window.EdenConsole?.close();}
  }
  function bindDocument(doc){
   appDocuments.add(doc);doc.documentElement.dataset.theme=document.documentElement.dataset.theme||'dark';
   const activity=e=>{if(e.target.closest?.('input,textarea,select,[contenteditable=true]'))core.pulse(e.type==='input'?.16:.08);};
   doc.addEventListener('click',intercept);doc.addEventListener('keydown',keyboard);doc.addEventListener('focusin',activity);doc.addEventListener('input',activity);
   return ()=>{appDocuments.delete(doc);doc.removeEventListener('click',intercept);doc.removeEventListener('keydown',keyboard);doc.removeEventListener('focusin',activity);doc.removeEventListener('input',activity);};
  }
  document.addEventListener('click',intercept,true);document.addEventListener('keydown',keyboard);
  presence.onclick=()=>{
    if(identity(new URL(current,location.origin))[0]==='chappa'){
      try{
        const chappaDoc = frame.contentDocument;
        if(chappaDoc){
          const convBtn = chappaDoc.querySelector('[data-chappa-view="conversation"]');
          if(convBtn){ convBtn.click(); return; }
        }
      }catch{}
    }
    window.EdenConsole?.open();
  };
  surface.querySelector('.hud-back').onclick=()=>{
   // Iframes participate in browser history too, so history.go(n) cannot reliably
   // count shell destinations. Keep a separate trail and preserve it in each state.
   if(destinations.length>1)destinations.pop();
   navigate(destinations.at(-1)||'/hub',{remember:false});
  };
  surface.querySelector('.hud-retry').onclick=()=>{if(!current)return;loadAttempts=0;requestFrame();};
  frame.addEventListener('load',()=>{
   if(!current)return;
   let doc,u;
   try{doc=frame.contentDocument;u=new URL(frame.contentWindow.location.href);}catch{failedFrame();return;}
   // A reused iframe can deliver its initial/previous document's load event
   // while the requested app is still arriving. Neither is a failed app load.
   if(u.href==='about:blank'||doc&&doc===pendingDocument)return;
   if(u.origin!==location.origin||!doc?.body){failedFrame();return;}
   if(u.pathname==='/hub'){home();return;}
   clearTimeout(loadTimer);pendingDocument=null;loadAttempts=0;
   try{
    appObserver?.disconnect();
    current=u.pathname+u.search+u.hash;paint(u);setHistory(false);
    const signIn=()=>{const auth=doc.querySelector('#auth,#credentials,[data-signin]');surface.dataset.signin=String(!!auth&&!auth.hidden&&frame.contentWindow.getComputedStyle(auth).display!=='none');};
    appObserver=new MutationObserver(signIn);appObserver.observe(doc.body,{subtree:true,attributes:true,attributeFilter:['hidden','class']});signIn();
    core.pause(false);core.setState('idle');
   }catch(error){
    // Presentation failures must not hide a successfully loaded app or invite
    // a connection retry that reloads its working forms and ongoing sessions.
    status.textContent='Workspace opened. Refresh to restore all interface controls.';
    console.warn('[Eden] Workspace interface setup failed:',error?.name||'Error');
   }finally{loaded();}
  });
  window.addEventListener('popstate',e=>{
   const url=e.state?.url||location.pathname+location.search+location.hash;
   if(Array.isArray(e.state?.destinations))destinations=e.state.destinations.slice(-100).filter(value=>typeof value==='string'&&allowed(value));
   else destinations=url==='/hub'?['/hub']:['/hub',url];
   if(url==='/hub'){home(false,false);return;}
   if(current!==url)navigate(url,{push:false,remember:false});
   if(e.state?.conversation){window.EdenConsole?.open(false);}else if(chatOpen)window.EdenConsole?.close(false);
  });
  new MutationObserver(()=>{for(const doc of appDocuments)doc.documentElement.dataset.theme=document.documentElement.dataset.theme;}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  const reopen=new URLSearchParams(location.search).get('open');history.replaceState({edenHud:true,url:'/hub',destinations:['/hub']},'','/hub');document.body.dataset.hudState='home';
  if(reopen&&allowed(reopen))navigate(reopen);
  
  function updateFaceDim(){
    const scroll = window.scrollY || document.documentElement.scrollTop || 0;
    const dim = Math.min(1, Math.max(0, scroll / 180));
    document.body.style.setProperty('--face-dim', dim.toFixed(3));
  }
  window.addEventListener('scroll', updateFaceDim, { passive: true });
  window.addEventListener('resize', updateFaceDim, { passive: true });
  updateFaceDim();
  return {navigate,home,core,power,setPresentation,attachConversation,openConversation,closeConversation,current:()=>current,conversation:()=>chatOpen};
 }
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
