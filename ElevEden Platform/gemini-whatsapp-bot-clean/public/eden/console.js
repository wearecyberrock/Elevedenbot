(() => {
  'use strict';
  // Eden command console: a typed, modern-AI prompt area. No voice, no speech.
  // It routes commands ("open my whatsapp dashboard", "make a new bot", "open chappa",
  // "sign out") to the right workspace, and sends anything else to Eden for an answer.
  // Navigation respects the signed-in person's permissions (the server re-checks on open).
  if (window.top !== window.self) return;            // don't render inside embedded iframes
  if (window.__edenConsole) return; window.__edenConsole = true;

  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  let registry = [], actor = null;
  window.addEventListener('eden-workspaces-ready', e => { registry = e.detail.workspaces || []; actor = e.detail.actor || actor; });
  fetch('/api/auth/me', { headers: { 'X-Eleveden-Request': '1' } }).then(r => r.ok ? r.json() : null).then(a => { if (a && !actor) actor = a; }).catch(() => {});

  const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href='/eden/conversation.css';document.head.append(sheet);
  const launcher=document.createElement('button');launcher.type='button';launcher.className='edc-launch';launcher.setAttribute('aria-expanded','false');launcher.setAttribute('aria-label','Ask Eden');
  launcher.innerHTML='<span class="edc-orb" aria-hidden="true"></span><span class="edc-launch-label">Eden</span>';
  let orb=window.EdenWorkspace?.core||null;
  if(!orb){const start=()=>{orb=window.EdenCore.create(launcher.querySelector('.edc-orb'));};if(window.EdenCore)start();else{const sc=document.createElement('script');sc.src='/eden/core.js';sc.onload=start;document.head.append(sc);}}
  const panel=document.createElement('section');panel.className='edc-panel';panel.setAttribute('aria-label','Eden conversation');
  panel.innerHTML='<header class="edc-head"><div><span class="eyebrow">YOUR WORKSPACE ASSISTANT</span><h2>Eden</h2></div><button type="button" class="btn btn-sm hud-power" aria-pressed="false">Low power</button><button type="button" class="btn btn-sm edc-x">Back to workspace</button></header><div class="edc-core-slot"></div><div class="edc-log" role="log" aria-live="polite" aria-label="Conversation"></div>';
  const existingForm=document.querySelector('#prompt');
  const form=existingForm||document.createElement('form');
  if(!existingForm)form.innerHTML='<div class="prompt-box"><textarea rows="2" class="edc-input" aria-label="Ask Eden" placeholder="What would you like to do?"></textarea><button type="submit" class="prompt-send" aria-label="Send">↑</button></div>';
  form.classList.add('edc-form');
  const input=form.querySelector('textarea');input.classList.add('edc-input');
  const sendButton=form.querySelector('[type=submit]');
  if(existingForm)existingForm.before(panel);else document.body.append(panel);
  const slot=document.createComment('Eden conversation home');panel.before(slot);panel.append(form);document.body.append(launcher);
  const log=panel.querySelector('.edc-log'),power=panel.querySelector('.hud-power');
  log.id='edenConsoleLog';
  const jump=document.createElement('button');jump.type='button';jump.className='btn btn-sm edc-latest';jump.textContent='Jump to latest ↓';jump.hidden=true;jump.setAttribute('aria-controls',log.id);form.before(jump);
  const nearBottom=()=>log.scrollHeight-log.clientHeight-log.scrollTop<=80;
  let following=true;
  const paintLatest=()=>{jump.hidden=nearBottom();};
  const latest=()=>{log.scrollTop=log.scrollHeight;following=true;paintLatest();};
  log.addEventListener('scroll',()=>{following=nearBottom();paintLatest();},{passive:true});
  jump.onclick=latest;
  const resize=new ResizeObserver(()=>{if(panel.hidden)return;if(following)latest();else paintLatest();});resize.observe(log);
  function updateLog(render){
    const follow=nearBottom(),top=log.scrollTop;render();
    for(const child of log.children)resize.observe(child);
    if(follow)latest();else{log.scrollTop=top;following=false;paintLatest();}
  }
  const homeMode=!!existingForm;
  panel.hidden=!!window.EdenWorkspace?.current()||!homeMode;
  panel.classList.add('in');launcher.hidden=homeMode;
  window.EdenWorkspace?.attachConversation(panel,slot);
  let pending=false,standaloneChildren=[],standaloneFocus=null,standaloneScroll=0;
  const transcript=[];
  function bubble(role,text){
    const item=document.createElement('article');item.className='edc-msg edc-'+role;
    const label=document.createElement('h3');label.textContent=role==='user'?'You':'Eden';
    const content=document.createElement('div');content.className='edc-content out-body rendered';
    if(role==='bot'&&window.EdenRender)content.append(window.EdenRender(text));else content.textContent=text;
    item.append(label,content);updateLog(()=>log.append(item));return item;
  }
  function setContent(item,text){const content=item.querySelector('.edc-content');updateLog(()=>content.replaceChildren(window.EdenRender?window.EdenRender(text):document.createTextNode(text)));}
  function paintPower(){power.setAttribute('aria-pressed',String(document.body.dataset.lowPower==='true'));}
  paintPower();power.onclick=()=>{const on=power.getAttribute('aria-pressed')!=='true';if(window.EdenWorkspace)window.EdenWorkspace.power(on);else{orb?.disable(on);document.body.dataset.lowPower=String(on);}paintPower();};
  function open(push=true){
    launcher.setAttribute('aria-expanded','true');
    if(window.EdenWorkspace){window.EdenWorkspace.openConversation(push);}
    else if(panel.hidden){
      standaloneFocus=document.activeElement;standaloneScroll=scrollY;standaloneChildren=[];
      for(const child of document.body.children)if(child!==panel&&child!==launcher&&!['SCRIPT','STYLE','LINK'].includes(child.tagName)){standaloneChildren.push([child,child.hidden]);child.hidden=true;}
      const local=launcher.querySelector('.edc-orb');if(local)panel.querySelector('.edc-core-slot').append(local);
      document.body.dataset.edenConversation='true';panel.hidden=false;scrollTo(0,0);
    }
    panel.hidden=false;panel.querySelector('.edc-x').hidden=homeMode&&!window.EdenWorkspace?.current();
    latest();requestAnimationFrame(()=>{if(!panel.hidden)latest();});
    input.focus({preventScroll:true});orb?.pulse(.4);
  }
  function close(push=true){
    launcher.setAttribute('aria-expanded','false');
    if(window.EdenWorkspace){window.EdenWorkspace.closeConversation(push);return;}
    if(homeMode)return;
    panel.hidden=true;delete document.body.dataset.edenConversation;
    const local=panel.querySelector('.edc-orb');if(local)launcher.prepend(local);
    for(const [child,hidden]of standaloneChildren)child.hidden=hidden;
    standaloneFocus?.focus?.({preventScroll:true});scrollTo(0,standaloneScroll);
  }
  function toggle(){window.EdenWorkspace?.conversation()||(!homeMode&&!panel.hidden)?close():open();}
  launcher.onclick=toggle;panel.querySelector('.edc-x').onclick=()=>close();
  if(homeMode)panel.querySelector('.edc-x').hidden=true;
  input.addEventListener('input',()=>{input.style.height='auto';input.style.height=input.scrollHeight+'px';orb?.setState('listening');orb?.pulse(.15);});
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit();}});
  form.addEventListener('submit',e=>{e.preventDefault();submit();});
  window.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.target.closest?.('dialog[open]')||document.querySelector('.app-menu[open]'))return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();open();}
    if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close();}
  });

  // ---------- Command resolution (no UI) ----------
  // Every input becomes one result:
  //   { kind:'go', url, name }            open a page
  //   { kind:'say', text, tone }          tone: 'info' | 'ai' | 'refuse' | 'error'
  //   { kind:'logout' } | { kind:'replay' }
  // The side panel and the Home core both render these.
  const say = (text, tone = 'info') => ({ kind: 'say', text, tone });
  const go = (url, name) => ({ kind: 'go', url, name: name || url });

  function resolve(raw) {
    const t = norm(raw);
    if (!t) return say('Type a command or a question.');
    if (/^(help|what can you do|commands|\?)$/.test(t))
      return say('I can open your workspaces and answer questions. Try: “open my whatsapp bots”, “open burmonte”, “make a new bot”, “open chappa”, “open quantgent”, “open system”, “go home”, or “sign out”. You can also just ask me a question.');
    // Questions go to Eden's AI even when they mention an app ("what is Wahgwan Bot for?").
    // Navigation needs an explicit verb ("open chappa") or a short command ("chappa", "my bots").
    const question = /\?\s*$/.test(String(raw).trim()) || /^(what|whats|how|why|who|when|where|which|can|could|should|would|will|is|are|does|do|did|explain|tell me|describe|summari[sz]e|compare|in (one|two|three|\d+) sentences?)\b/.test(t);
    const explicit = /\b(open|launch|show me|go to|goto|take me to|switch to|bring up|navigate to|start)\b/.test(t);
    const nav = explicit || (!question && t.split(' ').length <= 4);
    if (!nav && question) return null;

    if (/\b(sign ?out|log ?out|logout)\b/.test(t)) return { kind: 'logout' };
    if (/\breplay( the)? intro\b/.test(t)) return window.Eden?.replay ? { kind: 'replay' } : say('No intro to replay here.');

    const wantsOpen = nav;
    const makeBot = /\b(make|create|build|new|add|generate|launch)\b/.test(t) && /\b(bot|business|whats ?app|client|customer)\b/.test(t);
    const admin = actor && actor.role === 'admin';
    const specialist = (id, name, adminUrl) => {
      if (admin) return go(adminUrl, name);
      const workspace = registry.find(w => w.bot?.id === id && w.accessible === true);
      return workspace ? go(workspace.url, workspace.name) : say('You don’t have verified permission for ' + name + '. Ask an administrator for access.', 'refuse');
    };

    if (!nav && !makeBot) return null; // a longer sentence that isn't a command -> ask Eden
    if (makeBot || /\b(bot generator|whats ?app generator|new bot)\b/.test(t)) {
      if (!admin) return say('Only an administrator can launch new bots. Your permitted bots are in Wahgwan Bot.', 'refuse');
      return go('/instances/', 'the new-bot launcher');
    }
    if (/\bburmonte\b|\bbermonte\b/.test(t)) return go('/burmonte', 'Burmonte');
    if (/\bchappa|hacker|security|terminal|red channel\b/.test(t))
      return specialist('chappa', 'Chappa', '/chappa/');
    if (/\bquantgent|market|trading|chart\b/.test(t))
      return specialist('quantgent', 'Quantgent', '/quantgent/');
    if (/\b(customer|customers|leads|ledger)\b/.test(t)) return go('/customers', 'Customers');
    if (/\b(handoff|handoffs|staff desk)\b/.test(t)) return go('/business', 'Staff handoffs');
    if (/\b(whats ?app|wah ?gw?aa?n(?: ?bot)?|studio|my bots?|my dashboard|whatsapp dashboard)\b/.test(t)) return go('/studio', 'Wahgwan Bot');
    if (/\b(health|diagnostic|diagnostics)\b/.test(t) && admin) { try { localStorage.setItem('eden_tab', 'health'); } catch {} return go('/', 'System health'); }
    if (/\b(users|access|permissions|accounts)\b/.test(t) && admin) return go('/access', 'Users & access');
    if (/\b(catalog|catalogue|downloads)\b/.test(t)) return go('/catalog', 'Catalog');
    if (/\b(platform|jobs|budget|budgets|cost|tasks)\b/.test(t)) return go('/platform', 'Tasks & budgets');
    if (/\b(hermes|hermes ui|brain ui|hermes brain)\b/.test(t) && admin) return go('/hermes-ui', 'the Hermes Brain UI');
    if (/\b(angel network|network map)\b/.test(t) && admin) return go('/angel/network', 'Angel Network');
    if (/\b(angel|agent board)\b/.test(t) && admin) return go('/angel', 'Angel');
    if (/\b(system|settings|admin|eden console)\b/.test(t))
      return actor && !admin ? say('System settings are for administrators.', 'refuse') : go('/system', 'System');
    if (/\b(hub|home|workspaces|apps)\b/.test(t)) return go('/hub', 'Home');

    // Live registry: match a business/tool/download by its name or alias.
    if (wantsOpen && registry.length) {
      const target = t.replace(/^(please )?(open|launch|show|go to|take me to|switch to|start)( the| my)? /, '').replace(/ (bot|workspace|dashboard|please)$/g, '').trim();
      const hit = registry.filter(w => (w.aliases || []).some(a => norm(a).replace(/ (bot|workspace)$/, '') === target) || norm(w.name) === target);
      if (hit.length === 1) return hit[0].accessible === false ? say('You don’t have permission for ' + hit[0].name + '. Ask an administrator for access.', 'refuse') : go(hit[0].url, hit[0].name);
      if (hit.length > 1) return say('I found a few: ' + hit.map(h => h.name).join(', ') + '. Which one?');
    }
    return null; // not a command -> ask Eden
  }

  let history = [];
  async function askEden(message) {
    try {
      const r = await fetch('/api/eden/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'X-Eleveden-Request': '1' },
        body: JSON.stringify({ message, history: history.slice(-8) })
      });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data || typeof data.reply !== 'string' || !data.reply.trim()) {
        const error = typeof data?.error === 'string' && data.error.trim()
          ? data.error : 'Eden could not complete that request: the server did not return a valid reply.';
        return say(error, 'error');
      }
      history.push({ role: 'user', content: message }, { role: 'assistant', content: data.reply });
      const modelTag = data.model ? `\n\n[Model: ${data.model}]` : '';
      return say(data.reply + modelTag, 'ai');
    } catch {
      return say('I’m offline right now, but commands still work — try “open chappa” or “make a new bot”.', 'error');
    }
  }

  // handle(text) -> result (commands resolve instantly; questions go to Eden's AI).
  // ---------- Tools before AI: answers we can compute ourselves cost no tokens ----------
  const TOOL_NOTE = '\n\nAnswered by a tool, so no AI cost.';
  function calc(expr) { // safe arithmetic: numbers, + - * / ^ ( ), "x% of y"
    let s = String(expr).toLowerCase().replace(/,/g, '').replace(/\bjmd|usd|\$/g, '').replace(/\btimes\b|×/g, '*').replace(/÷/g, '/')
      .replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/g, '($1/100*$2)').replace(/(\d+(?:\.\d+)?)\s*%/g, '($1/100)').trim();
    if (!/^[\d\s+\-*/^().]+$/.test(s) || !/\d/.test(s) || !/[+\-*/^]/.test(s)) return null;
    const t = s.match(/\d+(?:\.\d+)?|[+\-*/^()]/g); let i = 0;
    const peek = () => t[i], eat = () => t[i++];
    const prim = () => { const x = eat(); if (x === '(') { const v = add(); if (eat() !== ')') throw 0; return v; } if (x === '-') return -prim(); if (x === '+') return prim(); const n = Number(x); if (!Number.isFinite(n)) throw 0; return n; };
    const pow = () => { let v = prim(); while (peek() === '^') { eat(); v = v ** prim(); } return v; };
    const mul = () => { let v = pow(); while (peek() === '*' || peek() === '/') { const o = eat(), r = pow(); v = o === '*' ? v * r : v / r; } return v; };
    const add = () => { let v = mul(); while (peek() === '+' || peek() === '-') { const o = eat(), r = mul(); v = o === '+' ? v + r : v - r; } return v; };
    try { const v = add(); if (i !== t.length || !Number.isFinite(v)) return null; return Math.round(v * 1e6) / 1e6; } catch { return null; }
  }
  async function tools(raw) {
    const t = norm(raw), plain = String(raw).replace(/^(what(?:'s| is)|calculate|calc|work out|how much is)\s+/i, '').replace(/[?=]+\s*$/, '');
    const n = calc(plain);
    if (n !== null) return say(plain.trim() + ' = ' + n.toLocaleString('en-JM') + TOOL_NOTE, 'tool');
    if (/\b(what time|time is it|what(?:'s| is) the date|today'?s date|what day is it)\b/.test(t))
      return say(new Date().toLocaleString('en-JM', { timeZone: 'America/Jamaica', dateStyle: 'full', timeStyle: 'short' }) + ' (Jamaica time).' + TOOL_NOTE, 'tool');
    if (/\b(who|what) are you\b|\b(tell me about|introduce|describe) yourself\b|\b(are you|is eden) (powered by|built on|self aware)\b|\b(what|who) (powers|built|created|made) (you|eden|your brain)\b|\b(powered by hermes|nous ?research|original dev)\b/.test(t)) {
      const identity = 'I’m Eden, your ElevEden workspace assistant, built on Hermes Agent by Nous Research. I can help you navigate and understand the system within your account’s permissions.';
      if (actor?.role !== 'admin') return say(identity, 'ai');
      try {
        const r = await fetch('/api/eden/self-awareness', { headers: { 'X-Eleveden-Request': '1' } });
        if (r.ok) { const d = await r.json(); if (d && d.reply) return say(d.reply, 'ai'); }
      } catch {}
      return say(identity, 'ai');
    }
    if (/\b(bot|bots) (status|live|online|connected)\b|\b(status of|how are) (my )?bots\b|\bwhich bots\b|\bbot status\b/.test(t)) {
      try { const r = await fetch('/api/business'); if (!r.ok) throw 0; const d = await r.json(); const b = d.businesses || [];
        const live = b.filter(x => x.status === 'connected');
        return say(b.length ? live.length + ' of ' + b.length + ' bots are live.\n' + b.map(x => '- ' + (x.label || x.id) + ' — ' + (x.status === 'connected' ? 'live' : 'offline') + (x.connection === 'cloud' ? ' (official API)' : '')).join('\n') + TOOL_NOTE : 'You have no bots yet.' + TOOL_NOTE, 'tool');
      } catch { return null; }
    }
    if (/\b(who|which customers?|anyone) (needs?|waiting|wants) (a )?(human|person|staff|help)\b|\bhandoffs? waiting\b|\bwaiting for (a )?(human|staff)\b/.test(t)) {
      try { const r = await fetch('/api/instances'); if (!r.ok) throw 0; const d = await r.json(); const rows = (d.instances || []).filter(i => i.attentionCount);
        return say(rows.length ? rows.map(i => i.label + ': ' + i.attentionCount + ' waiting').join('\n') + '\nOpen Staff handoffs to reply.' + TOOL_NOTE : 'Nobody is waiting for a person right now.' + TOOL_NOTE, 'tool');
      } catch { return null; }
    }
    return null;
  }


  async function handle(text) { return resolve(text) || await tools(text) || askEden(text); }
  // isQuestion(text) -> true when handle() will call the AI (lets the UI show "thinking").
  const isQuestion = text => !resolve(text);

  async function logout() {
    try { const r = await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-Eleveden-Request': '1' } }); if (r.ok) { location.href = '/login'; return true; } } catch {}
    return false;
  }
  // perform(result) carries out the side effect of a result (navigation, sign-out, replay).
  async function perform(r, delay = 250) {
    if (!r) return;
    if (r.kind === 'go') EdenMorph.go(r.url, delay);
    else if (r.kind === 'logout') { if (!await logout()) return say('Could not sign out — try the Sign out button.', 'error'); }
    else if (r.kind === 'replay') { close(); window.Eden.replay(); }
  }
  const describe = r => r.kind === 'go' ? 'Opening ' + r.name + '…' : r.kind === 'logout' ? 'Signing you out…' : r.kind === 'replay' ? 'Replaying the intro…' : r.text;


  async function submit(text=input.value){
    text=String(text||'').trim();if(!text||pending)return;
    pending=true;sendButton.disabled=true;input.value='';input.style.height='auto';
    transcript.push({role:'user',text});bubble('user',text);
    const reply=bubble('bot','Working on it…');reply.classList.add('edc-think');orb?.setState('thinking');
    try{
      const r=await handle(text);const answer=describe(r);reply.classList.remove('edc-think');setContent(reply,answer);transcript.push({role:'assistant',text:answer});
      orb?.setState(r.kind==='go'?'navigating':r.tone==='error'||r.tone==='refuse'?'error':'answering');
      const failed=await perform(r,0);if(failed){bubble('bot',failed.text);transcript.push({role:'assistant',text:failed.text});}
    }catch{reply.classList.remove('edc-think');setContent(reply,'Eden could not finish that request. Your workspace is still open. Try again.');orb?.setState('error');}
    finally{pending=false;sendButton.disabled=false;setTimeout(()=>orb?.setState('idle'),600);}
  }
  const EdenMorph={go(url){if(!window.EdenWorkspace?.navigate(url))location.href=url;}};
  window.EdenConsole={open,close,toggle,handle,perform,describe,isQuestion,morph:EdenMorph,core:orb,transcript,ask:text=>{open();return submit(text);},send:submit};
  window.addEventListener('eden-open-console',()=>open());

})();
