// WhatsApp look for the customer-facing WhatsApp pages: switches the theme on, puts the chat-bot mark next to the
// page title, and floats a small Eden in the corner (skipped inside Eden's own tool panel, which already shows Eden).
(() => {
  'use strict';
  document.documentElement.classList.add('wa');
  const embedded = window.top !== window.self;
  function mark() {
    const h1 = document.querySelector('main h1, .page h1, header h1, h1');
    if (!h1 || h1.closest('.wa-title')) return;
    const img = document.createElement('img'); img.className = 'wa-mark'; img.src = '/eden/wa-logo.svg'; img.alt = '';
    // Replace the old single-letter brand square if the page has one; otherwise sit beside the title.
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
  const go = () => { mark(); eden(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
