/* Chappa v2 interface helpers: collapsible tool groups with counts (remembered), a tool drawer on phones,
   and Escape to close the drawer. Purely presentational; never runs commands. */
(() => {
  'use strict';
  if (window.top !== window.self) document.documentElement.classList.add('c2-embedded');
  const KEY = 'chappa-collapsed-groups';
  let collapsed = new Set();
  try { collapsed = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...collapsed])); } catch {} };
  const searching = () => !!document.getElementById('tool-search')?.value.trim();

  function decorate() {
    for (const g of document.querySelectorAll('#tool-list .tool-group')) {
      const label = g.querySelector('.tool-group-label'); if (!label) continue;
      const name = (label.dataset.c2Name ||= label.textContent.trim());
      if (!label.dataset.c2Done) {
        label.dataset.c2Done = '1';
        label.textContent = name.charAt(0) + name.slice(1).toLowerCase();
        const n = document.createElement('span'); n.className = 'c2-count'; n.textContent = g.querySelectorAll('.tool-item').length; label.append(n);
        label.setAttribute('role', 'button'); label.tabIndex = 0;
        const toggle = () => { if (collapsed.has(name)) collapsed.delete(name); else collapsed.add(name); save(); apply(g, name, label); };
        label.addEventListener('click', toggle);
        label.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      }
      apply(g, name, label);
    }
  }
  function apply(g, name, label) {
    // Searching always shows matches; the active tool's group never hides its selection.
    const shut = collapsed.has(name) && !searching() && !g.querySelector('.tool-item.active');
    g.classList.toggle('c2-collapsed', shut);
    label.setAttribute('aria-expanded', String(!shut));
  }

  function drawer() {
    const bar = document.querySelector('.top-bar'); if (!bar || bar.querySelector('.c2-tools-toggle')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'c2-tools-toggle'; b.textContent = 'Tools';
    b.setAttribute('aria-controls', 'tool-list'); b.setAttribute('aria-expanded', 'false');
    const set = (open) => { document.body.classList.toggle('c2-drawer', open); b.setAttribute('aria-expanded', String(open)); };
    b.onclick = () => set(!document.body.classList.contains('c2-drawer'));
    bar.prepend(b);
    document.addEventListener('click', (e) => {
      if (!document.body.classList.contains('c2-drawer')) return;
      if (e.target.closest('.tool-item')) return set(false); // picked a tool
      if (!e.target.closest('.sidebar') && !e.target.closest('.c2-tools-toggle')) set(false);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  }

  function start() {
    drawer(); decorate();
    const list = document.getElementById('tool-list');
    if (list) new MutationObserver(decorate).observe(list, { childList: true, subtree: true });
    document.getElementById('tool-search')?.addEventListener('input', () => setTimeout(decorate));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
