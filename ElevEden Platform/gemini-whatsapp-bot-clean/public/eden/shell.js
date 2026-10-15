(() => {
  'use strict';
  // Shared top bar: Home · Toolkit (the apps) · Skills (one-click jobs for Eden). Admin tools live in the gear menu.
  // Exposes window.AppShell.ready -> Promise<actor>.
  const NAV = [
    { href: '/hub', label: 'Home', c: 'var(--brand-1)', match: p => p === '/hub' || p === '/' }
  ];
  const TOOLS = [
    { href: '/studio', label: 'Wahgwan Bot', sub: 'Customer bots, chats and staff', c: 'var(--wa)', match: p => /^\/(studio|bots|business|burmonte)/.test(p) },
    { href: '/chappa/', label: 'Chappa', sub: 'Cyber defence, Super OSINT, God’s Eye', c: 'var(--chappa)', match: p => p.startsWith('/chappa') },
    { href: '/quantgent/', label: 'Quantgent', sub: 'Trading desk and market research', c: 'var(--quant)', match: p => p.startsWith('/quantgent') }
  ];
  // Skills run through Eden's console, the same as typing the command.
  const SKILLS = [
    { label: 'Make a new WhatsApp bot', cmd: 'make a new bot' },
    { label: 'Open my WhatsApp bots', cmd: 'open my whatsapp bots' },
    { label: 'Which bots are live?', cmd: 'which bots are live?' },
    { label: 'Open Chappa (OSINT scan)', cmd: 'open chappa' },
    { label: 'Open the trading desk', cmd: 'open quantgent' },
    { label: 'What can Eden do?', cmd: 'help' }
  ];
  const root = document.documentElement;
  const theme = () => root.dataset.theme === 'light' ? 'light' : 'dark';

  const top = document.createElement('header');
  top.className = 'app-top';
  top.innerHTML = '<div class="app-top-in"><a class="app-brand" href="/hub"><img src="/logo-mark.png" alt=""><b>Elev<span>Eden</span></b></a>' +
    '<nav class="app-nav" aria-label="Main"></nav>' +
    '<div class="app-user"><details class="app-admin" hidden><summary aria-label="Administration"></summary><nav class="app-admin-links" aria-label="Administration"><a href="/system">System</a><a href="/?tab=settings">Settings</a><a href="/access">Users &amp; access</a><a href="/angel">Angel</a></nav></details><span class="app-who"></span><button type="button" class="btn btn-sm btn-ghost app-theme" aria-label="Toggle theme"></button><button type="button" class="btn btn-sm app-out">Sign out</button></div></div>';
  document.body.prepend(top);
  const gear = top.querySelector('.app-admin summary'); if (window.EdenIcon) gear.append(window.EdenIcon('gear', 18)); else gear.textContent = 'Admin';
  const nav = top.querySelector('.app-nav');
  const themeBtn = top.querySelector('.app-theme');

  // Icons come from /eden/icons.js; plain words if it has not loaded.
  const glyph = (name, word) => window.EdenIcon ? window.EdenIcon(name, 17) : document.createTextNode(word);
  function paintTheme() { const dark = theme() === 'dark'; themeBtn.replaceChildren(glyph(dark ? 'sun' : 'moon', dark ? 'Light' : 'Dark')); themeBtn.title = dark ? 'Light mode' : 'Dark mode'; }
  paintTheme();
  themeBtn.onclick = () => { root.dataset.theme = theme() === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('eleveden-theme', root.dataset.theme); } catch {} paintTheme(); };

  function renderNav(actor) {
    const admin = top.querySelector('.app-admin');
    admin.hidden = actor?.role !== 'admin';
    if (admin.hidden) admin.open = false;
    nav.replaceChildren();
    const path = location.pathname;
    for (const item of NAV) {
      if (item.admin && actor?.role !== 'admin') continue;
      const a = document.createElement('a');
      a.href = item.href; a.style.setProperty('--c', item.c);
      a.innerHTML = '<i></i>';
      a.append(item.label);
      if (item.match(path)) a.setAttribute('aria-current', 'page');
      nav.append(a);
    }
    const menu = (label, cls) => {
      const d = document.createElement('details'); d.className = 'app-menu ' + cls;
      const s = document.createElement('summary'); s.textContent = label; d.append(s);
      const list = document.createElement('div'); list.className = 'app-menu-list'; d.append(list);
      nav.append(d); return [d, list];
    };
    const [toolkit, tools] = menu('Toolkit', 'app-toolkit');
    for (const t of TOOLS) {
      const a = document.createElement('a'); a.href = t.href; a.style.setProperty('--c', t.c);
      a.innerHTML = '<i></i><span><b></b><small></small></span>';
      a.querySelector('b').textContent = t.label; a.querySelector('small').textContent = t.sub;
      if (t.match(path)) { a.setAttribute('aria-current', 'page'); toolkit.dataset.current = ''; }
      tools.append(a);
    }
    const [, skills] = menu('Skills', 'app-skills');
    for (const s of SKILLS) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = s.label;
      b.onclick = () => { closeMenus(); if (window.EdenConsole) window.EdenConsole.ask(s.cmd); else location.href = '/hub'; };
      skills.append(b);
    }
  }
  function closeMenus(except) { top.querySelectorAll('details[open]').forEach(d => { if (d !== except) d.open = false; }); }
  // One menu open at a time; a pick or an outside click closes it.
  top.addEventListener('toggle', e => { if (e.target.open) closeMenus(e.target); }, true);
  // Capture on document, registered before Eden's workspace (which stops link clicks once it takes over navigation).
  document.addEventListener('click', e => { if (e.target.closest?.('.app-menu-list a')) closeMenus(); }, true);
  document.addEventListener('click', e => { if (!top.contains(e.target)) closeMenus(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && top.querySelector('.app-menu[open]')) closeMenus(); });
  renderNav(null);
  const adminMenu = top.querySelector('.app-admin');
  document.addEventListener('click', event => {
    if (!adminMenu.contains(event.target)) adminMenu.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && adminMenu.open) {
      adminMenu.open = false;
      adminMenu.querySelector('summary').focus();
    }
  });
  top.addEventListener('focusout', event => {
    if (!adminMenu.contains(event.relatedTarget)) adminMenu.open = false;
  });

  top.querySelector('.app-out').onclick = async () => {
    try { const r = await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-Eleveden-Request': '1' } }); if (r.ok) return location.href = '/login'; } catch {}
    alert('Could not sign out. Try again.');
  };

  const ready = fetch('/api/auth/me', { headers: { 'X-Eleveden-Request': '1' } })
    .then(r => r.ok ? r.json() : null).catch(() => null)
    .then(actor => {
      if (actor) {
        const who = top.querySelector('.app-who');
        who.innerHTML = '<b></b> · ';
        who.querySelector('b').textContent = actor.username;
        who.append(actor.role);
      }
      renderNav(actor);
      return actor;
    });
  window.AppShell = { ready };
})();
