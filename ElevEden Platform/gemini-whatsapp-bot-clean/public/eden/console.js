(() => {
  'use strict';
  // Eden command console: a typed, modern-AI prompt area. No voice, no speech.
  // It routes commands ("open my whatsapp dashboard", "make a new bot", "open chappa",
  // "sign out") to the right workspace, and sends anything else to Eden for an answer.
  // Navigation respects the signed-in person's permissions (the server re-checks on open).
  if (window.top !== window.self) return;            // don't render inside embedded iframes
  if (window.__edenConsole) return; window.__edenConsole = true;

  const CSS = `
  .edc-launch{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:flex;align-items:center;gap:9px;
    padding:11px 16px;border:0;border-radius:40px;cursor:pointer;color:#fff;font:600 14px/1 system-ui,-apple-system,"Segoe UI",sans-serif;
    background:linear-gradient(120deg,#2f7cf6,#7c5cff);box-shadow:0 10px 30px rgba(44,60,120,.35);transition:transform .15s,box-shadow .15s}
  .edc-launch:hover{transform:translateY(-2px);box-shadow:0 16px 40px rgba(44,60,120,.45)}
  .edc-launch img{border-radius:6px;background:#fff2;padding:1px}
  .edc-orb{width:34px;height:34px;margin:-6px 0 -6px -8px;display:grid;place-items:center;flex:0 0 auto}
  /* Eden morphs between pages (see EdenMorph below): the Home reactor flies into this corner orb and back. */
  .edc-launch.edc-arrive{animation:edcArrive .55s cubic-bezier(.2,.8,.2,1) both}
  @keyframes edcArrive{from{opacity:0;transform:translate(var(--fx,-40vw),var(--fy,-40vh)) scale(3.2)}to{opacity:1;transform:none}}
  @media(prefers-reduced-motion:reduce){.edc-launch.edc-arrive{animation:none}}
  .edc-launch kbd{font:600 10px/1 ui-monospace,monospace;background:#ffffff2e;padding:3px 6px;border-radius:5px;letter-spacing:.5px}
  .edc-launch[aria-expanded=true],.edc-launch[hidden],.edc-home[hidden]{display:none!important}
  @media(max-width:560px){.edc-launch span{display:none}.edc-launch kbd{display:none}}

  .edc-panel{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:min(420px,calc(100vw - 32px));height:min(560px,calc(100vh - 40px));
    display:flex;flex-direction:column;overflow:hidden;border-radius:20px;color:#0A2540;
    background:#ffffff;border:1px solid #d9e1e7;box-shadow:0 30px 80px rgba(20,34,59,.35);
    opacity:0;transform:translateY(14px) scale(.98);transition:opacity .18s,transform .18s}
  .edc-panel.in{opacity:1;transform:none}
  .edc-panel[hidden]{display:none!important}
  @media(prefers-color-scheme:dark){.edc-panel{background:#0B2239;color:#E7F0F7;border-color:#1D3B58}}
  html[data-theme=dark] .edc-panel,[data-theme=dark] .edc-panel{background:#0B2239;color:#E7F0F7;border-color:#1D3B58}

  .edc-head{display:flex;align-items:center;gap:8px;padding:13px 15px;background:var(--panel-2,#171c26);border-bottom:1px solid var(--line,#ffffff14);color:var(--ink,#e9edef)}
  .edc-head b{font:700 15px system-ui}.edc-head small{opacity:.85;font-size:12px;margin-right:auto}
  .edc-dot{width:9px;height:9px;border-radius:50%;background:#58f0a8;box-shadow:0 0 0 3px #58f0a833}
  .edc-x{margin-left:auto;background:#ffffff26;border:0;color:#fff;width:28px;height:28px;border-radius:8px;cursor:pointer;font-size:18px;line-height:1}
  .edc-x:hover{background:#ffffff44}

  .edc-log{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
  .edc-msg{max-width:85%;padding:10px 13px;border-radius:14px;white-space:pre-wrap;word-break:break-word}
  .edc-user{align-self:flex-end;background:#2f7cf6;color:#fff;border-bottom-right-radius:4px}
  .edc-bot{align-self:flex-start;background:#eef2f7;color:#0A2540;border-bottom-left-radius:4px}
  [data-theme=dark] .edc-bot,@media(prefers-color-scheme:dark){}
  html[data-theme=dark] .edc-bot,[data-theme=dark] .edc-bot{background:#0F2B47;color:#E7F0F7}
  .edc-think{opacity:.7;font-style:italic}

  .edc-chips{display:flex;gap:7px;flex-wrap:wrap;padding:0 14px 10px}
  .edc-chip{border:1px solid #d9e1e7;background:transparent;color:inherit;padding:6px 11px;border-radius:20px;font:600 12px system-ui;cursor:pointer;opacity:.9}
  .edc-chip:hover{border-color:#2f7cf6;color:#2f7cf6}
  html[data-theme=dark] .edc-chip,[data-theme=dark] .edc-chip{border-color:#1D3B58}

  .edc-form{display:flex;align-items:flex-end;gap:8px;padding:12px 14px;border-top:1px solid #d9e1e7}
  html[data-theme=dark] .edc-form,[data-theme=dark] .edc-form{border-color:#1D3B58}
  .edc-input{flex:1;resize:none;border:1px solid #d9e1e7;border-radius:12px;padding:10px 12px;font:14px system-ui;color:inherit;background:#f4f7f9;max-height:140px}
  .edc-input:focus{outline:2px solid #2f7cf6;border-color:#2f7cf6}
  html[data-theme=dark] .edc-input,[data-theme=dark] .edc-input{background:#0F2B47;border-color:#1D3B58}
  .edc-send{flex:0 0 auto;width:40px;height:40px;border:0;border-radius:12px;background:var(--accent,#2f7cf6);color:#fff;font-size:18px;cursor:pointer}
  .edc-send:hover{filter:brightness(1.08)}
  @media(prefers-reduced-motion:reduce){.edc-panel,.edc-launch{transition:none}}
  .eden-switch,.eden-switch-panel{display:none!important}
  .edc-home{position:fixed;right:20px;bottom:76px;z-index:2147483000;display:flex;align-items:center;gap:6px;padding:8px 13px;border-radius:30px;
    text-decoration:none;color:#fff;font:600 13px system-ui,-apple-system,"Segoe UI",sans-serif;background:#0b1530e6;border:1px solid #ffffff22;box-shadow:0 8px 24px rgba(0,0,0,.3)}
  .edc-home:hover{background:#18244a}
  `;
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);

  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  let registry = [], actor = null;
  window.addEventListener('eden-workspaces-ready', e => { registry = e.detail.workspaces || []; actor = e.detail.actor || actor; });
  fetch('/api/auth/me', { headers: { 'X-Eleveden-Request': '1' } }).then(r => r.ok ? r.json() : null).then(a => { if (a && !actor) actor = a; }).catch(() => {});

  // ---------- UI ----------
  const launcher = document.createElement('button');
  launcher.type = 'button'; launcher.className = 'edc-launch'; launcher.setAttribute('aria-expanded', 'false');
  launcher.innerHTML = '<span class="edc-orb" aria-hidden="true"></span><span>Ask&nbsp;Eden</span><kbd>Ctrl K</kbd>';
  // A live mini reactor in the launcher (falls back to nothing if core.js can't load).
  let orb = null;
  const startOrb = () => { if (window.EdenWorkspace?.core) { orb = window.EdenWorkspace.core; return; } try { orb = window.EdenCore.create(launcher.querySelector('.edc-orb')); } catch {} };
  if (window.EdenCore) startOrb(); else { const sc = document.createElement('script'); sc.src = '/eden/core.js'; sc.onload = startOrb; document.head.append(sc); }

  const panel = document.createElement('section');
  panel.className = 'edc-panel'; panel.hidden = true; panel.setAttribute('aria-label', 'Eden command console');
  panel.innerHTML =
    '<header class="edc-head"><span class="edc-dot" aria-hidden="true"></span><b>Eden</b><small>your AI orchestrator</small><button type="button" class="edc-x" aria-label="Close">×</button></header>' +
    '<div class="edc-log" role="log" aria-live="polite"></div>' +
    '<div class="edc-chips"></div>' +
    '<form class="edc-form"><textarea rows="1" class="edc-input" placeholder="Type a command or ask Eden…  e.g. open my whatsapp bots" autocomplete="off"></textarea><button type="submit" class="edc-send" aria-label="Send">↑</button></form>';

  document.body.append(launcher, panel);
  // Pages outside the app shell (Chappa, Quantgent, bot consoles) get a way back home.
  if (!document.querySelector('.app-top') && location.pathname !== '/hub' && !/^\/login/.test(location.pathname)) {
    const home = document.createElement('a'); home.className = 'edc-home'; home.href = '/hub'; home.textContent = 'Home';
    document.body.append(home);
    launcher.addEventListener('click', () => { home.hidden = true; });
    panel.querySelector('.edc-x').addEventListener('click', () => { home.hidden = false; });
  }
  const log = panel.querySelector('.edc-log');
  const form = panel.querySelector('.edc-form');
  const input = panel.querySelector('.edc-input');
  const chipRow = panel.querySelector('.edc-chips');

  const CHIPS = [
    // Starter jobs (same as the top bar's Skills). Opening apps is the Toolkit's job.
    ['Make a new WhatsApp bot', 'make a new bot'],
    ['Which bots are live?', 'which bots are live?'],
    ['What can Eden do?', 'help']
  ];
  for (const [label, cmd] of CHIPS) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'edc-chip'; b.textContent = label;
    b.onclick = () => { input.value = cmd; submit(); };
    chipRow.append(b);
  }

  function bubble(role, text) {
    const d = document.createElement('div'); d.className = 'edc-msg edc-' + role;
    d.textContent = text; log.append(d); log.scrollTop = log.scrollHeight; return d;
  }
  let panelRaf = 0, panelFocus = 0, panelClose = 0;
  function open() {
    clearTimeout(panelClose);cancelAnimationFrame(panelRaf);clearTimeout(panelFocus);
    orb?.pulse(0.6);
    panel.hidden = false; launcher.setAttribute('aria-expanded', 'true');
    panelRaf = requestAnimationFrame(() => panel.classList.add('in'));
    if (!log.childElementCount) bubble('bot', 'Hi, I’m Eden. Tell me what to open or ask me anything. Try “open my whatsapp bots”.');
    panelFocus = setTimeout(() => { if (!panel.hidden) input.focus(); }, 60);
  }
  function close() { cancelAnimationFrame(panelRaf);clearTimeout(panelFocus);clearTimeout(panelClose);panel.classList.remove('in'); launcher.setAttribute('aria-expanded', 'false'); panelClose=setTimeout(() => { panel.hidden = true; }, 180); }
  function toggle() { panel.hidden ? open() : close(); }
  launcher.onclick = toggle;
  panel.querySelector('.edc-x').onclick = close;
  // A page with its own Eden prompt (Home) owns Ctrl+K and doesn't need the floating launcher.
  const homePrompt = () => document.querySelector('[data-eden-prompt]');
  if (homePrompt()) launcher.hidden = true;
  window.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); const hp = homePrompt(); if (hp && panel.hidden) { hp.focus(); return; } panel.hidden ? open() : input.focus(); }
    if (e.key === 'Escape' && !panel.hidden) close();
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
  input.addEventListener('input', () => { orb?.pulse(0.2); input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; });
  form.addEventListener('submit', e => { e.preventDefault(); submit(); });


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
    const fullClient = actor && actor.role === 'owner' && (actor.instances || []).includes('*');
    const locked = id => registry.some(w => w.bot && w.bot.id === id && w.accessible === false);

    if (!nav && !makeBot) return null; // a longer sentence that isn't a command -> ask Eden
    if (makeBot || /\b(bot generator|whats ?app generator|new bot)\b/.test(t)) {
      if (actor && !admin && !fullClient) return say('Only an administrator can launch new bots. Your bots are in Wahgwan Bot.', 'refuse');
      return go('/instances/', 'the new-bot launcher');
    }
    if (/\bburmonte\b|\bbermonte\b/.test(t)) return go('/burmonte', 'Burmonte');
    if (/\bchappa|hacker|security|terminal|red channel\b/.test(t))
      return locked('chappa') ? say('You don’t have permission for Chappa. Ask an administrator for access.', 'refuse') : go('/chappa/', 'Chappa');
    if (/\bquantgent|market|trading|chart\b/.test(t))
      return locked('quantgent') ? say('You don’t have permission for Quantgent. Ask an administrator for access.', 'refuse') : go('/quantgent/', 'Quantgent');
    if (/\b(customer|customers|leads|ledger)\b/.test(t)) return go('/customers', 'Customers');
    if (/\b(handoff|handoffs|staff desk)\b/.test(t)) return go('/business', 'Staff handoffs');
    if (/\b(whats ?app|wah ?gw?aa?n(?: ?bot)?|studio|my bots?|my dashboard|whatsapp dashboard)\b/.test(t)) return go('/studio', 'Wahgwan Bot');
    if (/\b(health|diagnostic|diagnostics)\b/.test(t) && admin) { try { localStorage.setItem('eden_tab', 'health'); } catch {} return go('/', 'System health'); }
    if (/\b(users|access|permissions|accounts)\b/.test(t) && admin) return go('/access', 'Users & access');
    if (/\b(catalog|catalogue|downloads)\b/.test(t)) return go('/catalog', 'Catalog');
    if (/\b(platform|jobs|budget|budgets|cost|tasks)\b/.test(t)) return go('/platform', 'Tasks & budgets');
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
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.reply) return say(data.error || 'I couldn’t reach my brain just now. You can still use commands like “open my whatsapp bots”.', 'error');
      history.push({ role: 'user', content: message }, { role: 'assistant', content: data.reply });
      return say(data.reply, 'ai');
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

  // ---------- Side panel rendering ----------
  async function submit() {
    const text = input.value.trim(); if (!text) return;
    bubble('user', text); input.value = ''; input.style.height = 'auto';
    let thinking = null;
    if (isQuestion(text)) { thinking = bubble('bot', 'Eden is thinking…'); thinking.classList.add('edc-think'); orb?.setState('thinking'); }
    const r = await handle(text);
    thinking?.remove();
    orb?.setState(r.kind === 'go' ? 'navigating' : r.tone === 'refuse' || r.tone === 'error' ? 'error' : 'answering'); setTimeout(() => orb?.setState('idle'), 1500);
    bubble('bot', describe(r));
    const failed = await perform(r);
    if (failed) bubble('bot', failed.text);
  }

  // ---------- Eden morph: the Home reactor flies into the corner orb when you leave, and back ----------
  const EdenMorph = (() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, KEY = 'eden-morph';
    const put = v => { try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
    const take = () => { try { const v = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); return v; } catch { return null; } };
    const corner = () => ({ x: innerWidth - 20 - 23, y: innerHeight - 20 - 23, w: 46 }); // centre of the orb
    const hubCore = () => document.querySelector('.jarvis-core');
    function go(url, delay = 250) {
      if (window.EdenWorkspace?.navigate(url)) return;
      const core = hubCore();
      if (core && !reduce) {
        const r = core.getBoundingClientRect(), c = corner();
        core.style.transition = 'transform .45s cubic-bezier(.5,0,.2,1), opacity .45s';
        core.style.transform = 'translate(' + (c.x - (r.left + r.width / 2)) + 'px,' + (c.y - (r.top + r.height / 2)) + 'px) scale(' + (c.w / r.width) + ')';
        put({ from: 'hub', x: r.left + r.width / 2, y: r.top + r.height / 2 });
        setTimeout(() => { location.href = url; }, Math.max(delay, 430));
      } else { put({ from: 'corner' }); setTimeout(() => { location.href = url; }, delay); }
    }
    // Arriving on a page
    const arrived = take();
    if (arrived && !reduce) {
      const core = hubCore();
      if (core) requestAnimationFrame(() => { // back on Home: grow out of the corner into the centre
        const r = core.getBoundingClientRect(), c = corner();
        core.style.transition = 'none'; core.style.opacity = '.35';
        core.style.transform = 'translate(' + (c.x - (r.left + r.width / 2)) + 'px,' + (c.y - (r.top + r.height / 2)) + 'px) scale(' + (c.w / r.width) + ')';
        requestAnimationFrame(() => requestAnimationFrame(() => { core.style.transition = 'transform .6s cubic-bezier(.2,.8,.2,1), opacity .6s'; core.style.transform = ''; core.style.opacity = ''; }));
      });
      else if (arrived.from === 'hub' && !launcher.hidden) { // left Home: the orb materialises from where the reactor was
        const c = corner();
        launcher.style.setProperty('--fx', (arrived.x - c.x) + 'px'); launcher.style.setProperty('--fy', (arrived.y - c.y) + 'px');
        launcher.classList.add('edc-arrive'); launcher.addEventListener('animationend', () => launcher.classList.remove('edc-arrive'), { once: true });
        setTimeout(() => orb?.pulse(0.9), 400);
      }
    }
    // Plain links: on Home they trigger the fly-out; elsewhere they remember the orb was in the corner.
    document.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank' || a.hasAttribute('download')) return;
      const href = a.getAttribute('href'); if (!href || href.startsWith('#')) return;
      let url; try { url = new URL(href, location.href); } catch { return; }
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      if (hubCore() && !reduce) { e.preventDefault(); go(url.href, 0); } else put({ from: 'corner' });
    });
    return { go };
  })();

  // Public API: the boot opens the panel; Home drives its own core with handle/perform.
  window.EdenConsole = { open, close, toggle, handle, perform, describe, isQuestion, morph: EdenMorph, ask: t => { open(); input.value = t; submit(); } };
  window.addEventListener('eden-open-console', open);
})();
