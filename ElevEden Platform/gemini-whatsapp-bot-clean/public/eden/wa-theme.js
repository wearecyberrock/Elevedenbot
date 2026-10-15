// WhatsApp look for the customer-facing WhatsApp pages: switches the theme on, puts the chat-bot mark next to the
// page title, and floats a small Eden in the corner (skipped inside Eden's own tool panel, which already shows Eden).
(() => {
  'use strict';
  document.documentElement.classList.add('wa');
  const embedded = window.top !== window.self;
  // A bot's profile picture: its uploaded logo when it has one, otherwise a WhatsApp-style circle with its initial.
  // Fetched once per page and kept as a blob URL (the list re-renders every few seconds).
  const logos = new Map();
  const logoUrl = (id) => { if (!logos.has(id)) logos.set(id, fetch('/api/instances/' + encodeURIComponent(id) + '/logo').then((r) => r.ok ? r.blob() : null).then((b) => b ? URL.createObjectURL(b) : null).catch(() => null)); return logos.get(id); };
  function avatar(id, name, size = 40) {
    const el = document.createElement('span'); el.className = 'wa-avatar'; el.style.setProperty('--s', size + 'px');
    el.textContent = (String(name || id || 'B').trim()[0] || 'B').toUpperCase();
    if (id) logoUrl(id).then((url) => { if (!url) return; const img = new Image(); img.alt = ''; img.src = url; el.replaceChildren(img); });
    return el;
  }
  window.WaAvatar = avatar;
  function mark() {
    // Bot console (Burmonte today, every new bot later): the bot's own picture; Wahgwan Bot is the app it lives in.
    if (document.body.dataset.workspace === 'burmonte') {
      const old = document.querySelector('.brand > .mark');
      if (old && !old.querySelector('.wa-avatar')) { old.replaceChildren(avatar('primary', 'Burmonte', 34)); }
      // One way up a level: back to the Wahgwan Bot list of bots.
      const sub = document.querySelector('.brand p');
      if (sub) { const up = document.createElement('a'); up.className = 'wa-up'; up.href = '/studio'; up.textContent = '‹ Wahgwan Bot'; sub.replaceChildren(up); }
      return;
    }
    // Wahgwan Bot pages: the Wahgwan mark.
    const h1 = document.querySelector('main h1, .page h1, header h1, h1');
    if (!h1 || h1.closest('.wa-title')) return;
    const img = document.createElement('img'); img.className = 'wa-mark'; img.src = '/eden/wa-logo.svg'; img.alt = '';
    const old = document.querySelector('.brandmark');
    if (old) { old.replaceWith(img); return; }
    const wrap = document.createElement('div'); wrap.className = 'wa-title';
    h1.before(wrap); wrap.append(img, h1);
  }
  function eden() {
    if (embedded || document.querySelector('.wa-eden')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'wa-eden'; b.title = 'Ask Eden (Ctrl K)'; b.setAttribute('aria-label', 'Ask Eden');
    const host = document.createElement('div'); host.className = 'jarvis-core'; b.append(host);
    b.onclick = () => { if (window.EdenConsole) window.EdenConsole.open(); else location.href = '/hub'; };
    document.body.append(b);
    const start = () => { try { const core = window.EdenCore.create(host); core.setColors({ blue: '#00a884', cyan: '#25d366', violet: '#128c7e', orange: '#53bdeb' }); } catch { host.remove(); } };
    if (window.EdenCore) start();
    else { const s = document.createElement('script'); s.src = '/eden/core.js'; s.onload = start; s.onerror = () => host.remove(); document.head.append(s); }
  }
  // Wahgwan Bot's sections: one tab strip shared by its pages (docs/NAVIGATION.md). Phones is for admins.
  const TABS = [['/studio', 'Bots'], ['/business', 'Handoffs'], ['/customers', 'Customers'], ['/instances/', 'Phones', 'admin']];
  function tabs() {
    const here = TABS.find(([p]) => location.pathname === p || (p === '/instances/' && location.pathname === '/instances'));
    if (!here || document.querySelector('.wa-tabs')) return;
    const nav = document.createElement('nav'); nav.className = 'wa-tabs'; nav.setAttribute('aria-label', 'Wahgwan Bot');
    for (const [href, label, need] of TABS) {
      const a = document.createElement('a'); a.href = href; a.textContent = label;
      if (need) { a.hidden = true; a.dataset.need = need; }
      if (here[0] === href) a.setAttribute('aria-current', 'page');
      nav.append(a);
    }
    // Under the page title: after the page header block when there is one, otherwise at the top of the content.
    const main = document.querySelector('main') || document.body;
    const head = main.querySelector(':scope > .page-head, :scope > header');
    if (head) head.after(nav); else main.prepend(nav);
    fetch('/api/auth/me', { headers: { 'X-Eleveden-Request': '1' } }).then((r) => r.ok ? r.json() : null).then((me) => {
      const manager = me && (me.role === 'admin' || (me.role === 'owner' && (me.instances || []).includes('*')));
      nav.querySelectorAll('[data-need=admin]').forEach((a) => { a.hidden = !manager; });
    }).catch(() => {});
  }
  const go = () => { mark(); tabs(); eden(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
