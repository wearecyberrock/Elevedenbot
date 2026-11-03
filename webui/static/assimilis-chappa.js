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
    {id: 'blue', tag: 'BLUE \u00b7 DEFENCE', name: 'Sekki', line: 'SOC agent on the Vigil engine: findings, cases, MITRE, triage, fixes you approve.',
     state: 'live', enabled: true},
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

  const api = path => new URL('api/assimilis/chappa/sekki' + path, document.baseURI);
  async function getSekki() {
    try {
      const r = await fetch(api(''), {credentials: 'same-origin', cache: 'no-store'});
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }
  async function postSekki(op, payload) {
    try {
      const r = await fetch(api('/' + op), {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
      const data = await r.json().catch(() => null);
      return data || {ok: false, error: 'No answer (' + r.status + ')'};
    } catch (e) { return {ok: false, error: 'Could not reach Sekki'}; }
  }
  const OPEN = s => s !== 'resolved' && s !== 'closed';

  function toolsSwitch(data, rerender) {
    const box = el('div', 'as-sekki-tools');
    box.append(el('span', 'as-sekki-label', 'Triage tools'));
    for (const [mode, label] of [['limited', 'Limited'], ['full', 'Full tools']]) {
      const b = el('button', 'as-sekki-mode', label); b.type = 'button';
      b.setAttribute('aria-pressed', String(data.tools_mode === mode));
      b.addEventListener('click', async () => {
        if (data.tools_mode === mode) return;
        if (mode === 'full' && !window.confirm('Full tools lets Sekki\u2019s AI triage use your normal Assimilis tools (terminal, files, web) to investigate this server.\n\nHermes still asks before risky commands, Sekki tells it not to change anything, and AI text is never run as a fix.\n\nTurn on full tools?')) return;
        b.disabled = true;
        const out = await postSekki('mode', {mode});
        if (!out.ok) window.alert('Not changed: ' + (out.error || 'unknown error'));
        rerender();
      });
      box.append(b);
    }
    box.append(el('span', 'as-chappa-note', data.tools_mode === 'full'
      ? 'Full: triage may look around the server (read-only).'
      : 'Limited: triage reasons only over the case details.'));
    return box;
  }

  function caseCard(c, rerender) {
    const card = el('article', 'as-sekki-case'); card.dataset.case = c.case_id; card.dataset.status = c.status;
    const head = el('header');
    const sev = el('span', 'as-sekki-sev', c.priority); sev.dataset.sev = c.priority;
    head.append(el('strong', null, c.case_id + ' \u00b7 ' + c.title), sev, el('span', 'as-sekki-status', c.status.replace('_', ' ')));
    card.append(head);
    if (c.mitre && c.mitre.length) card.append(el('p', 'as-sekki-mitre', 'MITRE ATT&CK: ' + c.mitre.map(m => m.id + ' ' + m.name + (m.tactic ? ' (' + m.tactic + ')' : '')).join(' \u00b7 ')));
    const list = el('ul', 'as-chappa-findings');
    for (const f of c.findings) {
      const li = el('li', null, f.title + ' \u2014 ' + f.severity + (f.status !== 'new' ? ' \u00b7 ' + (f.status === 'noise' ? 'expected' : f.status) : ''));
      li.dataset.status = f.status; list.append(li);
    }
    card.append(list);
    const t = c.triage;
    if (t && t.summary) {
      const tri = el('div', 'as-sekki-triage');
      tri.append(el('strong', null, 'Assimilis triage: ' + t.verdict + (t.mode === 'full' ? ' (full tools)' : '')), el('p', null, t.summary));
      if (t.risk) tri.append(el('p', 'as-chappa-note', 'Risk: ' + t.risk));
      if (t.advice && t.advice.length) { const ul = el('ul'); t.advice.forEach(a => ul.append(el('li', null, a))); tri.append(ul); }
      card.append(tri);
    } else if (OPEN(c.status)) {
      card.append(el('p', 'as-chappa-note', 'Waiting for Assimilis triage (it runs with the next check).'));
    }
    const fixes = el('div', 'as-sekki-fixes');
    for (const a of c.actions) {
      if (a.status === 'proposed' && OPEN(c.status)) {
        const b = el('button', 'as-sekki-approve', 'Approve: ' + a.label); b.type = 'button'; b.dataset.action = a.id;
        b.addEventListener('click', async () => {
          const what = a.commands.length ? 'Sekki will run exactly:\n\n' + a.commands.map(x => x.join(' ')).join('\n') + (a.kind === 'enable_firewall' ? '\n\n(Rebuilt from your Baseline note at the moment you approve.)' : '')
            : 'This records your decision in the Sekki Baseline note and teaches Assimilis memory (undo on the Memory page).';
          if (!window.confirm(a.label + '\n\n' + what + '\n\nApprove?')) return;
          b.disabled = true; b.textContent = 'Working\u2026';
          const out = await postSekki('apply', {action_id: a.id});
          if (!out.ok) window.alert('Not done: ' + (out.error || out.result || 'unknown error'));
          rerender();
        });
        fixes.append(b);
      } else if (a.status !== 'proposed') {
        fixes.append(el('p', 'as-chappa-note', a.label + ': ' + a.status + (a.status === 'failed' && a.result ? ' (' + a.result.slice(-120) + ')' : '')));
      }
    }
    if (OPEN(c.status)) {
      const d = el('button', 'as-sekki-dismiss', 'Dismiss case'); d.type = 'button';
      d.addEventListener('click', async () => {
        const reason = window.prompt('Dismiss ' + c.case_id + ' without fixing it? Its findings stay quiet until they change.\n\nReason (optional):', '');
        if (reason === null) return;
        d.disabled = true;
        const out = await postSekki('dismiss', {case_id: c.case_id, reason});
        if (!out.ok) window.alert('Not dismissed: ' + (out.error || 'unknown error'));
        rerender();
      });
      fixes.append(d);
    }
    card.append(fixes);
    return card;
  }

  async function blueDetail(body) {
    body.append(el('p', null, 'Sekki is Chappa\u2019s SOC agent, built on the Vigil SOC engine. Each server check becomes findings and cases with MITRE ATT&CK techniques; Assimilis triages them using your memory and notes, and proposes fixes that run only when you approve.'));
    const live = el('div', 'as-sekki-live'); body.append(live);
    const render = async () => {
      const data = await getSekki();
      if (!body.isConnected) return;
      live.replaceChildren();
      if (!data) { live.append(el('p', 'as-chappa-warn', 'Sekki is not reachable right now.')); return; }
      live.append(el('p', 'as-chappa-note', (data.available ? 'Last check ' + when(data.at) : 'No check yet') + (data.next ? ' \u00b7 next ' + when(data.next) : '') + ' \u00b7 WhatsApp only for urgent findings.'));
      if (!data.engine) {
        live.append(el('p', 'as-chappa-warn', 'The Sekki engine is not installed here; showing the plain check.'));
        const list = el('ul', 'as-chappa-findings'); (data.found || []).forEach(f => list.append(el('li', null, f))); live.append(list);
        return;
      }
      live.append(toolsSwitch(data, render));
      const open = data.cases.filter(c => OPEN(c.status)), done = data.cases.filter(c => !OPEN(c.status));
      live.append(el('h4', null, open.length ? open.length + (open.length === 1 ? ' open case' : ' open cases') : 'No open cases'));
      open.forEach(c => live.append(caseCard(c, render)));
      if (!open.length) live.append(el('p', 'as-chappa-ok', 'All clear.'));
      if (done.length) {
        const more = el('details', 'as-sekki-closed'); more.append(el('summary', null, 'Resolved and closed (' + done.length + ')'));
        done.forEach(c => more.append(caseCard(c, render))); live.append(more);
      }
      live.append(el('p', 'as-chappa-note', 'Cases are also in your notes: Security/Sekki. Edit Security/Sekki/Baseline to tell Sekki what is normal.'));
    };
    await render();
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
