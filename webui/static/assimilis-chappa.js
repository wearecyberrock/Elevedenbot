/* Assimilis Chappa mode: the cyber area's front door. Owner workspace only.
   OSINT: God's Red Eye (Nose + God's Eye map). Blue (defence): Sekki, the SOC agent assimilated from Vigil.
   Red (attack): Malgent, new, not made yet, locked. */
(() => {
  'use strict';
  let current = null;
  const GLYPHS = '01<>/\\[]{}#$%&*+=?ABCDEFGHJKLMNPQRSTUVWXYZ';
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  // Each side of Chappa. Status is stated plainly: nothing here claims to be live when it is not.
  const SIDES = [
    {id: 'osint', tag: 'OSINT', name: 'God\u2019s Red Eye', line: 'Nose lookups on public sources and the God\u2019s Eye map.',
     state: 'moving in', enabled: true},
    {id: 'blue', tag: 'BLUE \u00b7 DEFENCE', name: 'Sekki', line: 'SOC agent from Vigil: findings, cases, MITRE, triage, fixes you approve.',
     state: 'building', enabled: true},
    {id: 'red', tag: 'RED \u00b7 ATTACK', name: 'Malgent', line: 'New offensive agent. Not made yet.',
     state: 'not made yet', enabled: false},
  ];

  // "CHAPPA MODE" decodes from noise, left to right. Reduced motion shows it at once.
  function decode(node, text, done) {
    if (reduced()) { node.textContent = text; done(); return () => {}; }
    let frame = 0; const total = 26;
    const timer = setInterval(() => {
      frame++;
      const settled = Math.floor(text.length * frame / total);
      node.textContent = [...text].map((c, i) => c === ' ' || i < settled ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]).join('');
      if (frame >= total) { clearInterval(timer); node.textContent = text; done(); }
    }, 38);
    return () => clearInterval(timer);
  }

  function card(side, onPick) {
    const c = el(side.enabled ? 'button' : 'div', 'as-chappa-card as-chappa-' + side.id);
    if (side.enabled) { c.type = 'button'; c.addEventListener('click', () => onPick(side)); }
    else { c.setAttribute('aria-disabled', 'true'); }
    c.dataset.side = side.id;
    const badge = el('span', 'as-chappa-state', side.state); badge.dataset.state = side.state.replace(/\s+/g, '-');
    const head = el('span', 'as-chappa-cardhead'); head.append(el('span', 'as-chappa-tag', side.tag), badge);
    c.append(head, el('strong', 'as-chappa-name', side.name), el('span', 'as-chappa-line', side.line));
    if (!side.enabled) c.append(el('span', 'as-chappa-lock', 'Locked'));
    return c;
  }

  function when(iso) {
    const d = iso ? new Date(iso) : null;
    return d && !isNaN(d) ? d.toLocaleString([], {weekday: 'short', hour: '2-digit', minute: '2-digit'}) : 'unknown';
  }

  async function blueDetail(body) {
    body.append(
      el('p', null, 'Sekki is Chappa\u2019s SOC agent, built from the Vigil SOC repo. It turns what it sees into findings, groups them into cases, tags them with MITRE ATT&CK, triages and investigates, and proposes fixes that wait for your approval. Assimilis becomes a SOC agent through it.'),
      el('p', 'as-chappa-warn', 'Being built. Vigil SOC\u2019s code moves in next; until then, Sekki\u2019s server check below is what runs.'),
      el('h4', null, 'Running today: Sekki server check'));
    const status = el('p', 'as-chappa-note', 'Reading the last check\u2026'); body.append(status);
    let data = null;
    try {
      const r = await fetch(new URL('api/assimilis/chappa/sekki', document.baseURI), {credentials: 'same-origin', cache: 'no-store'});
      if (r.ok) data = await r.json();
    } catch (e) { data = null; }
    if (!body.isConnected) return;
    if (!data || !data.available) { status.textContent = 'The last check is not available here.'; return; }
    status.textContent = 'Last check ' + when(data.at) + (data.next ? ' \u00b7 next ' + when(data.next) : '') + '.';
    if (!data.found.length) { body.append(el('p', 'as-chappa-ok', 'No issues found.')); }
    else {
      body.append(el('p', 'as-chappa-warn', data.found.length + (data.found.length === 1 ? ' issue found:' : ' issues found:')));
      const list = el('ul', 'as-chappa-findings');
      for (const f of data.found) list.append(el('li', null, f));
      body.append(list);
    }
    body.append(el('p', 'as-chappa-note', 'Read-only: it checks three times a day and reports to your WhatsApp. It never changes the server by itself.'));
  }

  function detail(state, side) {
    state.stage.hidden = true;
    const view = el('section', 'as-chappa-detail as-chappa-' + side.id);
    view.setAttribute('aria-labelledby', 'as-chappa-detail-title');
    const back = el('button', 'as-chappa-back', '\u2190 Chappa mode'); back.type = 'button';
    const title = el('h3', null, side.name); title.id = 'as-chappa-detail-title';
    const body = el('div', 'as-chappa-body');
    view.append(back, el('span', 'as-chappa-tag', side.tag), title, body);
    if (side.id === 'osint') {
      body.append(
        el('p', null, 'God\u2019s Red Eye is Chappa\u2019s OSINT side: Nose, which looks up a username, email, phone number or photo in public sources, and the 3D God\u2019s Eye map, which plots what a case finds.'),
        el('p', 'as-chappa-warn', 'Not running yet. It still lives in the old Eden app, which is off. It moves into Assimilis next.'),
        el('p', 'as-chappa-note', 'Every case will record why it is allowed (yourself, your business, or a client with written permission). No case, no lookup.'));
    } else if (side.id === 'blue') {
      blueDetail(body);
    }
    back.addEventListener('click', () => {
      view.remove(); state.stage.hidden = false;
      state.pop.querySelector('.as-chappa-card[data-side="' + side.id + '"]')?.focus();
    });
    state.pop.querySelector('.as-chappa-frame').append(view);
    back.focus();
  }

  function close() {
    const state = current; if (!state) return;
    current = null; state.stop(); state.pop.close(); state.pop.remove();
    state.opener?.focus?.();
  }

  function open(anchor) {
    if (current) { current.pop.focus(); return current.pop; }
    const pop = el('dialog', 'as-chappa'); pop.setAttribute('aria-label', 'Chappa mode');
    const frame = el('div', 'as-chappa-frame');
    const exit = el('button', 'as-chappa-exit', 'Exit'); exit.type = 'button'; exit.setAttribute('aria-label', 'Exit Chappa mode');
    const title = el('h2', 'as-chappa-title'); title.setAttribute('aria-label', 'Chappa mode');
    const word = el('span', 'as-chappa-word'); word.setAttribute('aria-hidden', 'true');
    title.append(word, el('span', 'as-chappa-cursor'));
    const stage = el('div', 'as-chappa-stage');
    const grid = el('div', 'as-chappa-grid');
    stage.append(el('p', 'as-chappa-sub', 'Assimilis cyber \u00b7 choose a side'), grid);
    frame.append(exit, title, stage);
    pop.append(el('div', 'as-chappa-scan'), frame);
    document.body.append(pop);
    const state = {pop, stage, opener: anchor || document.activeElement, stop: () => {}};
    current = state;
    for (const side of SIDES) grid.append(card(side, s => detail(state, s)));
    exit.addEventListener('click', close);
    pop.addEventListener('cancel', e => { e.preventDefault(); close(); });
    pop.showModal();
    state.stop = decode(word, 'CHAPPA MODE', () => {
      if (current !== state) return;
      pop.classList.add('as-chappa-ready');
      grid.querySelector('button')?.focus({preventScroll: true});
    });
    return pop;
  }

  window.AssimilisChappa = Object.freeze({open, close});
})();
