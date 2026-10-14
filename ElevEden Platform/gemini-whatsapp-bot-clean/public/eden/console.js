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
  .edc-launch kbd{font:600 10px/1 ui-monospace,monospace;background:#ffffff2e;padding:3px 6px;border-radius:5px;letter-spacing:.5px}
  .edc-launch[aria-expanded=true]{display:none}
  @media(max-width:560px){.edc-launch span{display:none}.edc-launch kbd{display:none}}

  .edc-panel{position:fixed;right:20px;bottom:20px;z-index:2147483000;width:min(420px,calc(100vw - 32px));height:min(560px,calc(100vh - 40px));
    display:flex;flex-direction:column;overflow:hidden;border-radius:20px;color:#0A2540;
    background:#ffffff;border:1px solid #d9e1e7;box-shadow:0 30px 80px rgba(20,34,59,.35);
    opacity:0;transform:translateY(14px) scale(.98);transition:opacity .18s,transform .18s}
  .edc-panel.in{opacity:1;transform:none}
  @media(prefers-color-scheme:dark){.edc-panel{background:#0B2239;color:#E7F0F7;border-color:#1D3B58}}
  html[data-theme=dark] .edc-panel,[data-theme=dark] .edc-panel{background:#0B2239;color:#E7F0F7;border-color:#1D3B58}

  .edc-head{display:flex;align-items:center;gap:8px;padding:13px 15px;background:linear-gradient(120deg,#2f7cf6,#7c5cff);color:#fff}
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
  .edc-send{flex:0 0 auto;width:40px;height:40px;border:0;border-radius:12px;background:linear-gradient(120deg,#2f7cf6,#7c5cff);color:#fff;font-size:18px;cursor:pointer}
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
  launcher.innerHTML = '<img src="/logo-mark.png" alt="" width="22" height="22"><span>Ask&nbsp;Eden</span><kbd>Ctrl K</kbd>';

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
    const home = document.createElement('a'); home.className = 'edc-home'; home.href = '/hub'; home.textContent = '\u2302 Home';
    document.body.append(home);
    launcher.addEventListener('click', () => { home.hidden = true; });
    panel.querySelector('.edc-x').addEventListener('click', () => { home.hidden = false; });
  }
  const log = panel.querySelector('.edc-log');
  const form = panel.querySelector('.edc-form');
  const input = panel.querySelector('.edc-input');
  const chipRow = panel.querySelector('.edc-chips');

  const CHIPS = [
    ['WhatsApp Studio', 'open my whatsapp bots'],
    ['Make a new bot', 'make a new bot'],
    ['Open Chappa', 'open chappa'],
    ['Open Quantgent', 'open quantgent'],
    ['System', 'open system']
  ];
  for (const [label, cmd] of CHIPS) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'edc-chip'; b.textContent = label;
    b.onclick = () => { input.value = cmd; submit(); };
    chipRow.append(b);
  }

  let history = [];
  function bubble(role, text) {
    const d = document.createElement('div'); d.className = 'edc-msg edc-' + role;
    d.textContent = text; log.append(d); log.scrollTop = log.scrollHeight; return d;
  }
  function open() {
    panel.hidden = false; launcher.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => panel.classList.add('in'));
    if (!log.childElementCount) bubble('bot', 'Hi, I’m Eden. Tell me what to open or ask me anything. Try “open my whatsapp bots”.');
    setTimeout(() => input.focus(), 60);
  }
  function close() { panel.classList.remove('in'); launcher.setAttribute('aria-expanded', 'false'); setTimeout(() => { panel.hidden = true; }, 180); }
  function toggle() { panel.hidden ? open() : close(); }
  launcher.onclick = toggle;
  panel.querySelector('.edc-x').onclick = close;
  window.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); panel.hidden ? open() : input.focus(); }
    if (e.key === 'Escape' && !panel.hidden) close();
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; });
  form.addEventListener('submit', e => { e.preventDefault(); submit(); });

  // ---------- Command routing ----------
  function go(url, name) { bubble('bot', 'Opening ' + (name || url) + '…'); setTimeout(() => { location.href = url; }, 250); }

  async function logout() {
    bubble('bot', 'Signing you out…');
    try { const r = await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-Eleveden-Request': '1' } }); if (r.ok) return location.href = '/login'; } catch {}
    bubble('bot', 'Could not sign out — try the Sign out button.');
  }

  // Fixed intents first, then the live workspace registry (business names, tools, downloads).
  function route(raw) {
    const t = norm(raw);
    if (!t) return true;
    if (/^(help|what can you do|commands|\?)$/.test(t)) {
      bubble('bot', 'I can open your workspaces and answer questions. Try: “open my whatsapp bots”, “open burmonte”, “make a new bot”, “open chappa”, “open quantgent”, “open system”, “go home”, or “sign out”. You can also just ask me a question.');
      return true;
    }
    if (/\b(sign ?out|log ?out|logout)\b/.test(t)) { logout(); return true; }
    if (/\breplay( the)? intro\b/.test(t)) { if (window.Eden?.replay) { close(); window.Eden.replay(); } else bubble('bot', 'No intro to replay here.'); return true; }

    const wantsOpen = /\b(open|launch|show|go to|take me to|switch to|start)\b/.test(t) || /\b(dashboard|generator|console|desk|bot|page)\b/.test(t);
    const makeBot = /\b(make|create|build|new|add|generate)\b/.test(t) && /\b(bot|business|whats ?app|client|customer)\b/.test(t);

    const admin = actor && actor.role === 'admin';
    if (makeBot || /\b(bot generator|whats ?app generator|new bot)\b/.test(t)) {
      if (actor && !admin) { bubble('bot', 'Only an administrator can launch new bots. Your bots are in WhatsApp Studio.'); return true; }
      go('/instances/', 'the new-bot launcher'); return true;
    }
    if (/\bburmonte\b|\bbermonte\b/.test(t)) { go('/burmonte', 'Burmonte'); return true; }
    const locked = id => registry.some(w => w.bot && w.bot.id === id && w.accessible === false);
    if (/\bchappa|hacker|security|terminal|red channel\b/.test(t)) {
      if (locked('chappa')) { bubble('bot', 'You don’t have permission for Chappa. Ask an administrator for access.'); return true; }
      go('/chappa/', 'Chappa'); return true;
    }
    if (/\bquantgent|market|trading|chart\b/.test(t)) {
      if (locked('quantgent')) { bubble('bot', 'You don’t have permission for Quantgent. Ask an administrator for access.'); return true; }
      go('/quantgent/', 'Quantgent'); return true;
    }
    if (/\b(customer|customers|leads|ledger)\b/.test(t)) { go('/customers', 'Customers'); return true; }
    if (/\b(handoff|handoffs|staff desk)\b/.test(t)) { go('/business', 'Staff handoffs'); return true; }
    if (/\b(whats ?app|studio|my bots?|my dashboard|whatsapp dashboard)\b/.test(t)) { go('/studio', 'WhatsApp Studio'); return true; }
    if (/\b(health|diagnostic|diagnostics)\b/.test(t) && admin) { try { localStorage.setItem('eden_tab', 'health'); } catch {} go('/', 'System health'); return true; }
    if (/\b(users|access|permissions|accounts)\b/.test(t) && admin) { go('/access', 'Users & access'); return true; }
    if (/\b(catalog|catalogue|downloads)\b/.test(t)) { go('/catalog', 'Catalog'); return true; }
    if (/\b(platform|jobs|budget|budgets|cost|tasks)\b/.test(t)) { go('/platform', 'Tasks & budgets'); return true; }
    if (/\b(system|settings|admin|eden console)\b/.test(t)) {
      if (actor && !admin) { bubble('bot', 'System settings are for administrators.'); return true; }
      go('/system', 'System'); return true;
    }
    if (/\b(hub|home|workspaces|apps)\b/.test(t)) { go('/hub', 'Home'); return true; }

    // Live registry: match a business/tool/download by its name or alias.
    if (wantsOpen && registry.length) {
      const target = t.replace(/^(please )?(open|launch|show|go to|take me to|switch to|start)( the| my)? /, '').replace(/ (bot|workspace|dashboard|please)$/g, '').trim();
      const hit = registry.filter(w => (w.aliases || []).some(a => norm(a).replace(/ (bot|workspace)$/, '') === target) || norm(w.name) === target);
      if (hit.length === 1) {
        if (hit[0].accessible === false) { bubble('bot', 'You don’t have permission for ' + hit[0].name + '. Ask an administrator for access.'); return true; }
        go(hit[0].url, hit[0].name); return true;
      }
      if (hit.length > 1) { bubble('bot', 'I found a few: ' + hit.map(h => h.name).join(', ') + '. Which one?'); return true; }
    }
    return false; // not a command -> ask Eden
  }

  async function ask(message) {
    const thinking = bubble('bot', 'Eden is thinking…'); thinking.classList.add('edc-think');
    try {
      const r = await fetch('/api/eden/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'X-Eleveden-Request': '1' },
        body: JSON.stringify({ message, history: history.slice(-8) })
      });
      const data = await r.json().catch(() => ({}));
      thinking.remove();
      if (!r.ok || !data.reply) { bubble('bot', data.error || 'I couldn’t reach my brain just now. You can still use commands like “open my whatsapp bots”.'); return; }
      bubble('bot', data.reply);
      history.push({ role: 'user', content: message }, { role: 'assistant', content: data.reply });
    } catch {
      thinking.remove();
      bubble('bot', 'I’m offline right now, but commands still work — try “open chappa” or “make a new bot”.');
    }
  }

  function submit() {
    const text = input.value.trim(); if (!text) return;
    bubble('user', text); input.value = ''; input.style.height = 'auto';
    if (!route(text)) ask(text);
  }

  // Let other scripts (the silent boot) open the console.
  window.EdenConsole = { open, close, toggle, ask: t => { open(); input.value = t; submit(); } };
  window.addEventListener('eden-open-console', open);
})();
