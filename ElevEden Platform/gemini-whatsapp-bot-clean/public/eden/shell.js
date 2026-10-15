(() => {
  'use strict';
  // Shared top bar: Home · WhatsApp Studio · Chappa · Quantgent. Admin tools live in the gear menu.
  // Exposes window.AppShell.ready -> Promise<actor>.
  const NAV = [
    { href: '/hub', label: 'Home', c: 'var(--brand-1)', match: p => p === '/hub' || p === '/' },
    { href: '/studio', label: 'WhatsApp Studio', c: 'var(--wa)', match: p => p.startsWith('/studio') },
    { href: '/chappa/', label: 'Chappa', c: 'var(--chappa)', match: p => p.startsWith('/chappa') },
    { href: '/quantgent/', label: 'Quantgent', c: 'var(--quant)', match: p => p.startsWith('/quantgent') }
  ];
  const root = document.documentElement;
  const theme = () => root.dataset.theme === 'light' ? 'light' : 'dark';

  const top = document.createElement('header');
  top.className = 'app-top';
  top.innerHTML = '<div class="app-top-in"><a class="app-brand" href="/hub"><img src="/logo-mark.png" alt=""><b>Elev<span>Eden</span></b></a>' +
    '<nav class="app-nav" aria-label="Main"></nav>' +
    '<div class="app-user"><details class="app-admin" hidden><summary aria-label="Administration">⚙</summary><nav class="app-admin-links" aria-label="Administration"><a href="/system">System</a><a href="/?tab=settings">Settings</a><a href="/access">Users &amp; access</a><a href="/angel">Angel</a></nav></details><span class="app-who"></span><button type="button" class="btn btn-sm btn-ghost app-theme" aria-label="Toggle theme"></button><button type="button" class="btn btn-sm app-out">Sign out</button></div></div>';
  document.body.prepend(top);
  const nav = top.querySelector('.app-nav');
  const themeBtn = top.querySelector('.app-theme');

  function paintTheme() { themeBtn.textContent = theme() === 'dark' ? '☀' : '☾'; }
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
  }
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
