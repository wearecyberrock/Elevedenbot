(() => {
  'use strict';
  // Eden's top bar: the only global navigation (docs/NAVIGATION.md).
  //   Home · Toolkit (the apps) · Skills (one-click jobs) ...... gear (System, admins) · name · theme · Sign out
  // Exposes window.AppShell.ready -> Promise<actor>.
  const VERSION_TAG = 'Beta';
  const NAV = [
    { href: '/hub', label: 'Home', c: 'var(--brand-1)', match: p => p === '/hub' }
  ];
  const TOOLS = [
    { href: '/studio', label: 'Wahgwan Bot', sub: 'WhatsApp bots, chats and staff handoffs', c: 'var(--wa)', match: p => /^\/(studio|bots|business|burmonte|customers|instances)/.test(p) },
    { href: '/chappa/', label: 'Chappa', tag: 'Alpha', sub: 'Cyber defence, Super OSINT, God’s Eye', c: 'var(--chappa)', match: p => p.startsWith('/chappa') },
    { href: '/quantgent/', label: 'Quantgent', tag: 'Alpha', sub: 'Trading desk and market research', c: 'var(--quant)', match: p => p.startsWith('/quantgent') },
    { href: '/angel/network', label: 'Angel Network', tag: 'New', sub: 'Obsidian interactive node map & auto-heal', c: 'var(--cyan)', match: p => p.startsWith('/angel/network') },
    { href: '/hermes-ui', label: 'Hermes Brain UI', tag: 'Brain', sub: 'Original NousResearch Hermes Web UI', c: 'var(--brand-1)', match: p => p.startsWith('/hermes-ui') }
  ];
  // Skills are jobs Eden does (sent through its console). Opening an app is the Toolkit's job, not a skill.
  const SKILLS = [
    { label: 'Make a new WhatsApp bot', cmd: 'make a new bot' },
    { label: 'Which bots are live?', cmd: 'which bots are live?' },
    { label: 'What can Eden do?', cmd: 'help' }
  ];
  const ROLE = { admin: 'Admin', owner: 'Client', staff: 'Staff' };
  const root = document.documentElement;
  const theme = () => root.dataset.theme === 'light' ? 'light' : 'dark';

  const top = document.createElement('header');
  top.className = 'app-top';
  top.innerHTML = '<div class="app-top-in"><a class="app-brand" href="/hub"><img src="/logo-mark.png" alt=""><b>Elev<span>Eden</span></b><span class="app-tag"></span></a>' +
    '<nav class="app-nav" aria-label="Main"></nav>' +
    '<div class="app-user"><a class="app-admin" href="/system" hidden aria-label="System" title="System"></a><span class="app-who"></span><button type="button" class="btn btn-sm btn-ghost app-theme" aria-label="Toggle theme"></button><button type="button" class="btn btn-sm app-out" aria-label="Sign out" title="Sign out">Sign out</button></div></div>';
  document.body.prepend(top);
  top.querySelector('.app-tag').textContent = VERSION_TAG;
  const gear = top.querySelector('.app-admin'); if (window.EdenIcon) gear.append(window.EdenIcon('gear', 18)); else gear.textContent = 'System';
  const nav = top.querySelector('.app-nav');
  const themeBtn = top.querySelector('.app-theme');

  // Icons come from /eden/icons.js; plain words if it has not loaded.
  const glyph = (name, word) => window.EdenIcon ? window.EdenIcon(name, 17) : document.createTextNode(word);
  function paintTheme() { const dark = theme() === 'dark'; themeBtn.replaceChildren(glyph(dark ? 'sun' : 'moon', dark ? 'Light' : 'Dark')); themeBtn.title = dark ? 'Light mode' : 'Dark mode'; }
  paintTheme();
  themeBtn.onclick = () => { root.dataset.theme = theme() === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('eleveden-theme', root.dataset.theme); } catch {} paintTheme(); };

  function renderNav(actor) {
    gear.hidden = actor?.role !== 'admin';
    nav.replaceChildren();
    const path = location.pathname;
    for (const item of NAV) {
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
      if (t.tag) { const tag = document.createElement('em'); tag.className = 'app-tag'; tag.textContent = t.tag; a.querySelector('b').append(tag); }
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
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && top.querySelector('.app-menu[open]')) { closeMenus(); e.preventDefault(); } });
  renderNav(null);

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
        who.append(ROLE[actor.role] || actor.role);
      }
      renderNav(actor);
      return actor;
    });
  window.AppShell = { ready };
})();
