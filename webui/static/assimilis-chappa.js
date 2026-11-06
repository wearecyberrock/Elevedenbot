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
     state: 'live', enabled: true},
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

  function icon(name) {
    const paths = {eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',shield:'M12 3 3 7v5c0 5 9 9 9 9s9-4 9-9V7z M8 12l3 3 5-6',crosshair:'M12 2v4m0 12v4M2 12h4m12 0h4 M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0',plus:'M12 5v14M5 12h14',search:'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',map:'m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15M15 6v15',folder:'M3 7V5h6l2 3h10v12H3z',file:'M14 2H5v20h14V7z M14 2v6h5 M8 12h8M8 16h8',lock:'M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',more:'M5 12h.01M12 12h.01M19 12h.01',close:'m6 6 12 12M6 18 18 6',arrow:'M20 12H4m6-6-6 6 6 6',refresh:'M20 7v5h-5 M4 17v-5h5 M6 6a8 8 0 0 1 14 6 M18 18a8 8 0 0 1-14-6',layers:'m12 2 10 6-10 6L2 8z M2 12l10 6 10-6M2 16l10 6 10-6'};
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.classList.add('gre-icon');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[name]||paths.folder);svg.append(path);return svg;
  }


  /* Brand marks. Each side gets a real logo, not a borrowed glyph.
     God Red Eye: a surveillance lens — almond aperture, iris ring, reticle ticks.
     Sekki: the 24-segment solar-term dial the name comes from (二十四節気), with the
            current term lit — a defender's watch face, not a generic shield.
     Malgent: a dormant blade reticle.
     Chappa: the house channel-split — one circle cut into a red and a cyan half. */
  const SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(name, attrs) {
    const n = document.createElementNS(SVGNS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function mark(name) {
    const svg = svgEl('svg', {viewBox: '0 0 32 32', fill: 'none', 'aria-hidden': 'true'});
    svg.classList.add('gre-icon', 'as-mark', 'as-mark-' + name);
    const S = (n, a) => { svg.append(svgEl(n, a)); };
    const stroke = {stroke: 'currentColor', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'};
    if (name === 'osint') {
      S('path', Object.assign({d: 'M2.5 16s5-8.5 13.5-8.5S29.5 16 29.5 16s-5 8.5-13.5 8.5S2.5 16 2.5 16Z', 'stroke-width': '1.8'}, stroke));
      S('circle', Object.assign({cx: 16, cy: 16, r: 5.4, 'stroke-width': '1.8'}, stroke));
      S('circle', {cx: 16, cy: 16, r: 2.1, fill: 'currentColor'});
      for (const d of ['M16 7.6v2.4', 'M16 22v2.4', 'M8.4 16h2.2', 'M21.4 16h2.2'])
        S('path', Object.assign({d, 'stroke-width': '1.8', opacity: '.75'}, stroke));
    } else if (name === 'blue') {
      S('circle', Object.assign({cx: 16, cy: 16, r: 12.4, 'stroke-width': '1.6', opacity: '.42'}, stroke));
      // 24 solar terms, ticked around the rim.
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
        const lit = i >= 19 && i <= 22;
        const r1 = lit ? 8.6 : 10.2, r2 = 12.4;
        S('path', Object.assign({
          d: 'M' + (16 + Math.cos(a) * r1).toFixed(2) + ' ' + (16 + Math.sin(a) * r1).toFixed(2) +
             'L' + (16 + Math.cos(a) * r2).toFixed(2) + ' ' + (16 + Math.sin(a) * r2).toFixed(2),
          'stroke-width': lit ? '2.2' : '1.5', opacity: lit ? '1' : '.5'}, stroke));
      }
      // The watch hand, pointing at the lit term.
      const a = (20.5 / 24) * Math.PI * 2 - Math.PI / 2;
      S('path', Object.assign({d: 'M16 16L' + (16 + Math.cos(a) * 7).toFixed(2) + ' ' + (16 + Math.sin(a) * 7).toFixed(2), 'stroke-width': '2.2'}, stroke));
      S('circle', {cx: 16, cy: 16, r: 2.3, fill: 'currentColor'});
    } else if (name === 'red') {
      S('path', Object.assign({d: 'M16 3.4v5m0 15.2v5M3.4 16h5m15.2 0h5', 'stroke-width': '1.8'}, stroke));
      S('circle', Object.assign({cx: 16, cy: 16, r: 8.6, 'stroke-width': '1.8', 'stroke-dasharray': '3.4 3.4'}, stroke));
      S('path', Object.assign({d: 'M12.6 19.4 19.4 12.6', 'stroke-width': '2.2'}, stroke));
    } else { // chappa house mark
      S('path', Object.assign({d: 'M16 3.6A12.4 12.4 0 0 0 16 28.4', 'stroke-width': '2.6', stroke: 'var(--c-red,#ff1f3d)'}, stroke, {stroke: 'var(--c-red,#ff1f3d)'}));
      S('path', Object.assign({d: 'M16 3.6a12.4 12.4 0 0 1 0 24.8', 'stroke-width': '2.6'}, stroke, {stroke: 'var(--c-cyan,#19d3f2)'}));
      S('path', Object.assign({d: 'M16 9.8v12.4', 'stroke-width': '2.6', opacity: '.9'}, stroke));
    }
    return svg;
  }

  function card(side, onPick) {
    const c = el('button', 'as-chappa-card as-chappa-' + side.id);
    c.type = 'button'; c.disabled = !side.enabled;
    c.append(mark(side.id));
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
    return d && !isNaN(d) ? d.toLocaleString([], {weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: true}).replace(/\s*([ap]m)/i, (_, x) => x.toLowerCase()) : 'unknown';
  }

  // ---- Sekki console (Blue side) -------------------------------------------------------------
  const api = path => new URL('api/assimilis/chappa/sekki' + path, document.baseURI);
  async function getSekki() {
    try {
      const r = await fetch(api(''), {credentials: 'same-origin', cache: 'no-store'});
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }
  async function postSekki(op, payload) {
    try {
      const r = await fetch(api('/' + op), {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload || {})});
      const data = await r.json().catch(() => null);
      return data || {ok: false, error: 'No answer (' + r.status + ')'};
    } catch (e) { return {ok: false, error: 'Could not reach Sekki'}; }
  }
  const OPEN = s => s !== 'resolved' && s !== 'closed';
  const SEV = ['critical', 'high', 'medium', 'low'];
  const MODE_LABEL = {limited: 'Limited', full: 'Full tools', control: 'Full control'};
  const MODE_HELP = {
    limited: 'Backend AI reasons over case details with no server tools. Separately approved fixes still use the bounded fix path.',
    full: 'Normal backend tools, instructed to investigate read-only, with Hermes approvals enabled. This is not an enforced read-only sandbox.',
    control: 'Explicit backend requests may bypass approvals and make changes. Analysis stays capped to Full tools. Expiry limits new requests, not an already-running process.'
  };
  function pill(text, kind, value) { const p = el('span', 'sk-pill sk-' + kind); p.dataset.v = value || text; p.textContent = text; return p; }
  function clock(iso) {
    const d = iso ? new Date(iso.endsWith('Z') || /[+-]\d\d:\d\d$/.test(iso) ? iso : iso + 'Z') : null;
    return d && !isNaN(d) ? d.toLocaleString([], {weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true}).replace(/\s*([ap]m)/i, (_, x) => x.toLowerCase()) : '\u2014';
  }
  const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return 'your time'; } };
  function utcToLocal(hhmm) { const [h, m] = hhmm.split(':').map(Number); const d = new Date(); d.setUTCHours(h, m, 0, 0); return d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit', hour12: true}).replace(/\s*([ap]m)/i, (_, x) => x.toLowerCase()); }
  function localToUtc(hhmm) { const match = /^([1-9]|1[0-2]):([0-5][0-9])\s*(am|pm)$/i.exec(hhmm.trim()); if (!match) return null; const h = (+match[1] % 12) + (match[3].toLowerCase() === 'pm' ? 12 : 0), m = +match[2]; const d = new Date(); d.setHours(h, m, 0, 0); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); }

  async function blueDetail(body, view) {
    view.classList.add('sk-console');
    const ui = {tab: 'cases', selected: null, data: null, poll: null, query: '', severity: 'all'};
    const toast = el('div', 'sk-toast'); toast.setAttribute('role', 'status'); toast.setAttribute('aria-live', 'polite');
    const say = (text, bad) => { toast.textContent = text; toast.dataset.bad = bad ? '1' : ''; toast.classList.add('sk-show'); clearTimeout(toast._t); toast._t = setTimeout(() => toast.classList.remove('sk-show'), 5000); };
    const overview = el('header', 'sk-overview');
    overview.append(el('span', 'sk-k', 'Security workspace'), el('p', 'sk-overview-copy', 'A clear view of what needs your attention.'));
    const connection = el('p', 'sk-connection'); connection.setAttribute('role', 'status'); connection.hidden = true;
    const strip = el('section', 'sk-strip'); strip.setAttribute('aria-label', 'Sekki status');
    const tabs = el('nav', 'sk-tabs'); tabs.setAttribute('aria-label', 'Sekki sections'); tabs.setAttribute('role', 'tablist');
    const pane = el('div', 'sk-pane'); pane.id = 'sk-panel'; pane.setAttribute('role', 'tabpanel');
    // One operational toolbar, not a title, introduction and dashboard banner.
    overview.replaceChildren(view.querySelector('#as-chappa-detail-title'), strip);
    overview.setAttribute('aria-label', 'Security workspace');
    view.querySelector('.as-chappa-tag')?.remove();
    body.append(overview, connection, tabs, pane, toast);
    for (const [id, label] of [['cases', 'Cases'], ['activity', 'Activity & chat'], ['settings', 'Schedule & access']]) {
      const t = el('button', 'sk-tab', label); t.type = 'button'; t.dataset.tab = id;
      t.id = 'sk-tab-' + id; t.setAttribute('role', 'tab'); t.setAttribute('aria-controls', pane.id);
      t.addEventListener('click', () => { ui.tab = id; draw(); });
      t.prepend(icon(id === 'cases' ? 'folder' : id === 'activity' ? 'file' : 'lock'));tabs.append(t);
    }
    tabs.addEventListener('keydown', e => {
      const buttons = [...tabs.querySelectorAll('.sk-tab')];
      const index = buttons.indexOf(document.activeElement);
      if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (index + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next].click(); buttons[next].focus();
    });

    async function refresh(quiet) {
      ui.loading = true;
      if (!ui.data) draw();
      const data = await getSekki();
      if (!body.isConnected) return;
      ui.loading = false; ui.loadError = !data;
      if (!data) { if (!quiet) say('Sekki is not reachable right now.', true); ui.data = ui.data || null; }
      else ui.data = data;
      // A refresh never wipes a confirmation the owner is reading; only the status strip updates then.
      if (quiet && pane.querySelector('.sk-confirm') && ui.data && ui.data.engine) drawStrip(ui.data); else draw();
      const busy = data && (data.requests || []).some(r => r.status === 'queued' || r.status === 'running');
      clearTimeout(ui.poll);
      if (busy || ui.waitCheck || Date.now() < (ui.pendingActivity || 0)) ui.poll = setTimeout(() => refresh(true), 3000);
      const completed = data && data.last_check;
      if (ui.waitCheck && completed && completed.at && completed.at !== ui.waitCheck) {
        ui.waitCheck = null;
        say(completed.ok ? 'Check finished.' : 'Check failed: audit input unavailable; existing findings retained.', !completed.ok);
        draw();
      }
      if (ui.waitCheck && Date.now() - ui.checkStartedAt > 240000) {
        ui.waitCheck = null; say('Check completion is unavailable. Inspect Activity before retrying.', true); draw();
      }
    }

    function drawStrip(d) {
      const expanded = strip.querySelector('.soc-status-details')?.open || false;
      strip.replaceChildren();
      const open = d.cases.filter(c => OPEN(c.status));
      const posture = el('div', 'sk-posture');
      posture.append(el('span', 'sk-k', 'Open cases'), el('strong', 'sk-big', String(open.length)));
      const sevs = el('div', 'sk-sevs');
      for (const s of SEV) { const n = open.filter(c => c.priority === s).length; if (n) sevs.append(pill(n + ' ' + s, 'sev', s)); }
      if (!open.length) sevs.append(pill('no open cases', 'state', 'resolved'));
      const statusDetails = el('details', 'soc-status-details');
      statusDetails.open = expanded;
      statusDetails.append(el('summary', null, 'Check details'), sevs);
      const checks = el('div', 'sk-checks');
      const checkTimes = el('div', 'sk-check-times');
      checkTimes.append(el('span', null, 'Last ' + clock(d.at)), el('span', null, 'Next ' + clock(d.next)));
      statusDetails.append(checkTimes);
      const run = el('button', 'sk-btn', ui.waitCheck ? 'Checking\u2026' : 'Run check now'); run.type = 'button'; run.disabled = !!ui.waitCheck;
      run.addEventListener('click', async () => {
        const out = await postSekki('check');
        if (!out.ok) return say('Could not start a check: ' + (out.error || 'unknown error'), true);
        ui.waitCheck = (d.last_check || {}).at || 'none'; ui.checkStartedAt = Date.now();
        say('Check started. This is not yet a completed assessment.'); refresh(true);
      });
      checks.append(run);
      const who = el('div', 'sk-who');
      const mode = d.tools_mode || 'limited';
      posture.append(pill(MODE_LABEL[mode], 'mode', mode));
      who.append(el('span', 'sk-k', 'Sekki may'), pill(MODE_LABEL[mode] + (mode === 'control' ? (d.control_until ? ' until ' + clock(d.control_until) : ' (no end)') : ''), 'mode', mode));
      who.append(el('span', 'sk-model', 'Model: ' + ((d.model && d.model.name) || 'Assimilis default')));
      statusDetails.append(who);
      checks.append(statusDetails);
      strip.append(posture, checks);
      const unknown = Object.keys((d.last_watch || {}).errors || {});
      if (unknown.length) {
        const notice = el('p', 'sk-watch-errors', 'Inputs unavailable: ' + unknown.join(', ') + '. Existing findings are retained; assessment is incomplete.');
        notice.setAttribute('role', 'status'); strip.append(notice);
      }
    }

    function drawCases(d) {
      const wrap = el('div', 'sk-split');
      wrap.dataset.mobileView = ui.mobileDetail ? 'investigation' : 'queue';
      const queue = el('aside', 'sk-queue'); queue.setAttribute('aria-label', 'Case queue');
      const matches = c => (ui.severity === 'all' || c.priority === ui.severity) &&
        [c.case_id, c.title, c.category, ...c.findings.map(f => f.title + ' ' + f.description + ' ' + JSON.stringify(f.evidence || {})),
          ...(c.mitre || []).map(t => t.id + ' ' + t.name)].join(' ').toLowerCase().includes(ui.query.trim().toLowerCase());
      const matching = d.cases.filter(matches);
      const open = matching.filter(c => OPEN(c.status)), done = matching.filter(c => !OPEN(c.status));
      const order = c => SEV.indexOf(c.priority);
      open.sort((a, b) => order(a) - order(b));
      if (!ui.selected || !matching.some(c => c.case_id === ui.selected)) ui.selected = (open[0] || done[0] || {}).case_id || null;
      const filters = el('div', 'sk-case-filters');
      const searchLabel = el('label', 'sk-filter-label', 'Search cases'); searchLabel.htmlFor = 'sk-case-search';
      const search = el('input', 'sk-input'); search.id = 'sk-case-search'; search.type = 'search';
      search.placeholder = 'Title, ID or text'; search.value = ui.query; search.autocomplete = 'off';
      const severityLabel = el('label', 'sk-filter-label', 'Severity'); severityLabel.htmlFor = 'sk-severity-filter';
      const severity = el('select', 'sk-input'); severity.id = 'sk-severity-filter';
      for (const value of ['all', ...SEV]) {
        const option = el('option', null, value === 'all' ? 'All severities' : value[0].toUpperCase() + value.slice(1));
        option.value = value; severity.append(option);
      }
      severity.value = ui.severity;
      const updateFilters = () => {
        const focused = document.activeElement.id;
        const start = search.selectionStart, end = search.selectionEnd;
        ui.query = search.value; ui.severity = severity.value;
        draw(); document.getElementById(focused)?.focus({preventScroll: true});
        if (focused === search.id) document.getElementById(search.id)?.setSelectionRange(start, end);
      };
      search.addEventListener('input', updateFilters); severity.addEventListener('change', updateFilters);
      filters.append(searchLabel, search, severityLabel, severity);
      queue.append(filters);
      const row = c => {
        const b = el('button', 'sk-row'); b.type = 'button'; b.dataset.case = c.case_id;
        b.setAttribute('aria-current', String(c.case_id === ui.selected));
        const top = el('span', 'sk-row-top'); top.append(el('span', 'sk-id', c.case_id), pill(c.priority, 'sev', c.priority));
        b.append(top, el('span', 'sk-row-title', c.title), el('span', 'sk-row-meta', c.findings.filter(f => f.status === 'new').length + ' open \u00b7 ' + c.status.replace('_', ' ')));
        b.addEventListener('click', () => {
          ui.selected = c.case_id; ui.mobileDetail = true; draw();
          const target = pane.querySelector(matchMedia('(max-width: 767px)').matches ? '.sk-ihead' : '[data-case="' + c.case_id + '"]');
          target?.focus({preventScroll: true});
          if (matchMedia('(max-width: 767px)').matches) pane.querySelector('.sk-inspect')?.scrollTo(0, 0);
        });
        return b;
      };
      queue.append(el('h4', 'sk-h', open.length ? 'Open \u00b7 ' + open.length : 'No open cases'), el('p', 'sk-queue-help', 'Highest priority first'));
      open.forEach(c => queue.append(row(c)));
      const empty = el('div', 'sk-search-empty'); empty.hidden = !!matching.length;
      empty.append(el('p', 'sk-dim', ui.query || ui.severity !== 'all' ? 'No cases match these filters.' : 'No cases are recorded. An empty queue does not verify server security.'));
      if (ui.query || ui.severity !== 'all') {
        const clear = el('button', 'sk-btn', 'Clear filters'); clear.type = 'button'; clear.dataset.clearCaseFilters = '';
        clear.addEventListener('click', () => { ui.query = ''; ui.severity = 'all'; draw(); document.getElementById('sk-case-search')?.focus(); });
        empty.append(clear);
      }
      queue.append(empty);
      if (done.length) {
        const more = el('details', 'sk-done'); more.append(el('summary', null, 'Resolved and closed \u00b7 ' + done.length));
        done.forEach(c => more.append(row(c))); queue.append(more);
      }
      const c = matching.find(x => x.case_id === ui.selected);
      wrap.append(queue, c ? inspector(c) : el('section', 'sk-inspect sk-empty', 'No case selected.'));
      return wrap;
    }

    function confirmPanel(title, lines, okLabel, danger, onOk, extra) {
      const p = el('div', 'sk-confirm' + (danger ? ' sk-danger' : ''));
      p.setAttribute('role', 'alertdialog'); p.setAttribute('aria-label', title);
      p.append(el('strong', null, title));
      for (const l of lines) p.append(typeof l === 'string' ? el('p', null, l) : l);
      if (extra) p.append(extra);
      const row = el('div', 'sk-actions');
      const ok = el('button', 'sk-btn ' + (danger ? 'sk-btn-danger' : 'sk-btn-primary'), okLabel); ok.type = 'button';
      const no = el('button', 'sk-btn', 'Cancel'); no.type = 'button';
      no.addEventListener('click', () => p.remove());
      ok.addEventListener('click', async () => { ok.disabled = no.disabled = true; ok.textContent = 'Working\u2026'; await onOk(); });
      row.append(ok, no); p.append(row);
      setTimeout(() => { if (p.isConnected && !p.contains(document.activeElement)) (p.querySelector('input,textarea,select') || ok).focus(); }, 0);
      return p;
    }

    function inspector(c) {
      const s = el('section', 'sk-inspect'); s.setAttribute('aria-label', 'Case ' + c.case_id);
      const head = el('header', 'sk-ihead');
      head.tabIndex = -1;
      const back = el('button', 'sk-btn soc-back-to-queue', '\u2190 All cases'); back.type = 'button';
      back.addEventListener('click', () => {
        ui.mobileDetail = false; draw();
        pane.querySelector('[data-case="' + c.case_id + '"]')?.focus({preventScroll: true});
      });
      s.append(back);
      const h = el('h3', null, c.title);
      const meta = el('div', 'sk-imeta');
      meta.append(el('span', 'sk-id', c.case_id), pill(c.priority, 'sev', c.priority), pill(c.status.replace('_', ' '), 'state', c.status), el('span', 'sk-dim', 'Opened ' + clock(c.created_at) + ' \u00b7 updated ' + clock(c.updated_at)));
      const context = el('div', 'sk-case-context');
      context.append(el('span', null, 'Investigation'), el('span', 'sk-id', c.category || 'Security case'));
      head.append(context, h, meta); s.append(head);
      if (c.mitre && c.mitre.length) {
        const m = el('div', 'sk-mitre'); m.append(el('span', 'sk-k', 'MITRE ATT&CK'));
        c.mitre.forEach(t => { const chip = el('span', 'sk-chip'); chip.append(el('b', null, t.id), document.createTextNode(' ' + t.name + (t.tactic ? ' \u00b7 ' + t.tactic : ''))); m.append(chip); });
        s.append(m);
      }
      const ft = el('div', 'sk-block'); ft.append(el('h4', 'sk-h', 'Findings \u00b7 ' + c.findings.length));
      const list = el('ul', 'sk-findings');
      c.findings.forEach(f => {
        const li = el('li'); li.dataset.status = f.status;
        const top = el('div', 'sk-f-top'); top.append(el('span', 'sk-f-title', f.title), pill(f.severity, 'sev', f.severity));
        if (f.status !== 'new') top.append(pill(f.status === 'noise' ? 'expected' : f.status, 'state', f.status));
        li.append(top, el('p', 'sk-dim', f.description));
        if (f.evidence && Object.keys(f.evidence).length) {
          const evidence = el('details', 'sk-evidence');
          evidence.append(el('summary', null, 'View evidence'), el('pre', 'sk-cmd', JSON.stringify(f.evidence, null, 2)));
          li.append(evidence);
        }
        list.append(li);
      });
      ft.append(list);
      const t = c.triage, tb = el('div', 'sk-block sk-triage');
      tb.append(el('h4', 'sk-h', 'Assimilis triage'));
      if (t && t.summary) {
        const v = el('div', 'sk-verdictrow'); v.append(pill(t.verdict, 'verdict', t.verdict), el('span', 'sk-dim', (MODE_LABEL[t.mode] || t.mode || '') + (t.recalled ? ' \u00b7 used your memory' : '') + (t.at ? ' \u00b7 ' + clock(t.at) : '')));
        tb.append(v, el('p', 'sk-lead', t.summary));
        if (t.risk) tb.append(el('p', 'sk-risk', t.risk));
        if (t.advice && t.advice.length) { const ol = el('ol', 'sk-advice'); t.advice.forEach(a => ol.append(el('li', null, a))); tb.append(ol); }
        if (t.unanswered) tb.append(el('p', 'sk-dim', 'Not settled: ' + t.unanswered));
      } else {
        tb.append(el('p', 'sk-dim', OPEN(c.status) ? 'Waiting: triage runs after the next check.' : 'No triage for this case.'));
      }
      // Lead with the analyst assessment; raw findings follow, evidence stays disclosed.
      s.append(tb, ft);
      const workflows = el('details', 'sk-block sk-playbooks');
      workflows.append(el('summary', 'sk-h', 'Investigation playbooks'));
      const pickWorkflow = el('select', 'sk-input'); pickWorkflow.setAttribute('aria-label', 'Investigation playbook');
      for (const p of ui.data.playbooks || []) { const opt = el('option', null, p.name); opt.value = p.id; pickWorkflow.append(opt); }
      const runWorkflow = el('button', 'sk-btn', 'Run workflow analysis'); runWorkflow.type = 'button'; runWorkflow.dataset.runPlaybook = '';
      const workflowSlot = el('div', 'sk-slot');
      const allowed = (ui.data.abilities || []).some(a => a.id === 'playbooks' && a.on);
      runWorkflow.disabled = !allowed || !pickWorkflow.options.length;
      workflows.append(el('p', 'sk-dim', 'Uses Vigil workflow definitions to analyse this case. This is not the upstream workflow executor or approval to apply fixes.'), pickWorkflow, runWorkflow, workflowSlot);
      if (!allowed) workflows.append(el('p', 'sk-dim', 'Enable Playbooks in Schedule & access to run analysis.'));
      runWorkflow.addEventListener('click', () => {
        const selected = pickWorkflow.value;
        workflowSlot.replaceChildren(confirmPanel('Run workflow analysis?', [
          'Run ' + selected + ' on ' + c.case_id + '. This invokes the configured backend model and may consume its quota.',
          'This is analysis, not your approval to apply fixes. Full control is capped to Full tools for analysis. Results are recorded in Activity.'], 'Start analysis', false, async () => {
            const result = await postSekki('playbook', {case_id: c.case_id, playbook: selected});
            say(result.ok ? 'Workflow analysis started; see Activity for its result.' : 'Not started: ' + (result.error || 'unknown error'), !result.ok);
            if (result.ok) { ui.pendingActivity = Date.now() + 15000; ui.tab = 'activity'; }
            await refresh(true);
          }));
      });

      const fx = el('div', 'sk-block'); fx.append(el('h4', 'sk-h', 'Fixes'));
      const proposed = c.actions.filter(a => a.status === 'proposed' && OPEN(c.status));
      const slot = el('div', 'sk-slot');
      const fixes = el('div', 'sk-fixes');
      proposed.forEach(a => {
        const b = el('button', 'sk-btn ' + (a.commands.length ? 'sk-btn-primary' : ''), a.label); b.type = 'button'; b.dataset.action = a.id;
        b.addEventListener('click', () => {
          slot.replaceChildren();
          const lines = [];
          if (a.commands.length) {
            const pre = el('pre', 'sk-cmd', a.commands.map(x => x.join(' ')).join('\n')); lines.push('Sekki will run exactly:', pre);
            if (a.kind === 'enable_firewall') lines.push('Rebuilt from your Baseline note at the moment you approve, so expected services stay reachable.');
          } else lines.push('This records your decision in the Sekki Baseline note and teaches Assimilis memory (undo on the Memory page).');
          slot.append(confirmPanel(a.label, lines, 'Approve', false, async () => {
            const out = await postSekki('apply', {action_id: a.id});
            say(out.ok ? ((out.result || '').includes('verification pending') ? 'Command completed; verification pending: ' : 'Done: ') + a.label : 'Not done: ' + (out.error || out.result || 'unknown error'), !out.ok);
            refresh(true);
          }));
        });
        fixes.append(b);
      });
      if (!proposed.length) fixes.append(el('p', 'sk-dim', OPEN(c.status) ? 'No fix to approve. Continue with Assimilis from Activity & chat.' : 'Nothing waiting.'));
      fx.append(fixes, slot);
      c.actions.filter(a => a.status !== 'proposed').forEach(a => {
        const p = el('p', 'sk-done-action'); p.append(pill(a.status, 'state', a.status), document.createTextNode(' ' + a.label));
        if (a.result) p.append(el('span', 'sk-dim', ' \u2014 ' + a.result.slice(-160)));
        fx.append(p);
      });
      if (OPEN(c.status)) {
        const d = el('button', 'sk-btn sk-btn-ghost', 'Dismiss case\u2026'); d.type = 'button';
        d.addEventListener('click', () => {
          slot.replaceChildren();
          const reason = el('input', 'sk-input'); reason.placeholder = 'Reason (optional), e.g. test server'; reason.maxLength = 200; reason.setAttribute('aria-label', 'Reason');
          slot.append(confirmPanel('Dismiss ' + c.case_id + ' without fixing it?', ['Its findings stay quiet until they change. This cannot be undone from here.'], 'Dismiss case', true, async () => {
            const out = await postSekki('dismiss', {case_id: c.case_id, reason: reason.value});
            say(out.ok ? c.case_id + ' dismissed.' : 'Not dismissed: ' + (out.error || 'unknown error'), !out.ok);
            refresh(true);
          }, reason));
        });
        fx.append(d);
      }
      s.append(fx, workflows);
      if (c.timeline && c.timeline.length) {
        const h = el('details', 'sk-block sk-history'); h.append(el('summary', 'sk-h', 'History \u00b7 ' + c.timeline.length));
        const ol = el('ol', 'sk-timeline');
        c.timeline.slice().reverse().slice(0, 30).forEach(e => { const li = el('li'); li.append(el('time', 'sk-dim', clock(e.at)), el('span', null, e.event)); ol.append(li); });
        h.append(ol); s.append(h);
      }
      return s;
    }

    function drawActivity(d) {
      const s = el('div', 'sk-ask');
      s.append(el('h4', 'sk-h', 'Talk to Assimilis'));
      s.append(el('p', null, 'Sekki is a Chappa tool, not a separate assistant. Continue in your real account chat with its selected model; your draft stays intact.'));
      const go = el('button', 'sk-btn sk-use-assimilis', 'Continue with Assimilis'); go.type = 'button';
      go.addEventListener('click', async () => {
        if (typeof window.switchPanel === 'function') {
          const switched = await window.switchPanel('chat');
          if (switched === false) return;
          close(); document.getElementById('msg')?.focus();
        } else {
          const dest = location.pathname.startsWith('/assimilis/') ? '/assimilis/' : '/assimilis-app';
          window.open(dest, '_blank', 'noopener,noreferrer');
        }
      });
      s.append(go);
      const reqs = d.requests || [];
      s.append(el('h4', 'sk-h', 'Activity'));
      if (!reqs.length) s.append(el('p', 'sk-empty', 'Nothing yet. Requests, mode changes and schedule changes are logged here.'));
      const ol = el('ol', 'sk-feed');
      reqs.forEach(r => {
        const li = el('li'); li.dataset.status = r.status;
        const top = el('div', 'sk-feed-top');
        top.append(pill(r.status, 'state', r.status), el('span', 'sk-dim', (r.source === 'whatsapp' ? 'WhatsApp' : r.source === 'page' ? 'This page' : r.source === 'owner' ? 'You' : r.source) + ' \u00b7 ' + (MODE_LABEL[r.mode] || r.mode) + (r.model ? ' \u00b7 ' + r.model : '') + ' \u00b7 ' + clock(r.created_at)));
        li.append(top, el('p', 'sk-q', r.text));
        if (r.answer) li.append(el('pre', 'sk-answer', r.answer));
        else if (r.status === 'running' || r.status === 'queued') li.append(el('p', 'sk-dim', 'Working\u2026'));
        ol.append(li);
      });
      s.append(ol);
      return s;
    }

    function drawSettings(d) {
      const s = el('div', 'sk-settings');
      const mode = d.tools_mode || 'limited';
      const m = el('section', 'sk-block'); m.append(el('h4', 'sk-h', 'What Sekki may do'));
      const seg = el('div', 'sk-seg'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'Sekki mode');
      const slot = el('div', 'sk-slot');
      for (const id of ['limited', 'full', 'control']) {
        const b = el('button', 'sk-segbtn'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(mode === id)); b.dataset.mode = id;
        b.append(el('strong', null, MODE_LABEL[id]), el('span', null, MODE_HELP[id]));
        b.addEventListener('click', () => {
          slot.replaceChildren();
          if (id === mode && id !== 'control') return;
          if (id === 'control') {
            const pick = el('div', 'sk-seg sk-hours'); let hours = 1;
            [[1, '1 hour'], [24, '24 hours'], [0, 'Until I turn it off']].forEach(([h, label]) => {
              const hb = el('button', 'sk-segbtn sk-small', label); hb.type = 'button'; hb.setAttribute('aria-pressed', String(h === hours));
              hb.addEventListener('click', () => { hours = h; pick.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === hb))); });
              pick.append(hb);
            });
            slot.append(confirmPanel('Turn on full control?', [
              'Sekki\u2019s AI may run any command on this server, including changes, when you explicitly ask its backend to act. Automatic triage and workflow analysis do not receive this bypass.',
              'This bypass is dangerous: prompt instructions are not a sandbox. Requests are logged, not a complete command audit. New requests return to Limited after expiry; an existing run is not killed.'],
              'Turn on full control', true, async () => {
                const out = await postSekki('mode', {mode: 'control', hours});
                say(out.ok ? 'Full control is on.' : 'Not changed: ' + (out.error || 'unknown error'), !out.ok); refresh(true);
              }, pick));
            return;
          }
          (async () => { const out = await postSekki('mode', {mode: id}); say(out.ok ? 'Sekki now runs in ' + MODE_LABEL[id] + '.' : 'Not changed: ' + (out.error || 'unknown error'), !out.ok); refresh(true); })();
        });
        seg.append(b);
      }
      m.append(seg, slot);
      if (mode === 'control') m.append(el('p', 'sk-warnline', 'Full control is on' + (d.control_until ? ' until ' + clock(d.control_until) : ' with no end time') + '. Pick Limited to end it now.'));
      m.append(el('p', 'sk-dim', 'Backend model: ' + ((d.model && d.model.name) || 'Assimilis default') + '. Backend modes apply to Sekki CLI work, not to the permissions or selected model of your native account chat.'));
      const sch = el('section', 'sk-block'); sch.append(el('h4', 'sk-h', 'When Sekki checks'));
      let times = (d.schedule || []).slice();
      const chips = el('div', 'sk-times');
      const drawTimes = () => {
        chips.replaceChildren();
        times.slice().sort().forEach(t => {
          const c = el('span', 'sk-time'); c.append(el('b', null, utcToLocal(t)), el('span', 'sk-dim', ((+t.slice(0, 2) % 12) || 12) + t.slice(2) + (+t.slice(0, 2) < 12 ? 'am' : 'pm') + ' UTC'));
          const x = el('button', 'sk-x', '\u00d7'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + utcToLocal(t));
          x.addEventListener('click', () => { times = times.filter(v => v !== t); drawTimes(); });
          c.append(x); chips.append(c);
        });
        if (!times.length) chips.append(el('span', 'sk-dim', 'Add at least one time.'));
      };
      drawTimes();
      const add = el('div', 'sk-actions');
      const input = el('input', 'sk-input sk-timeinput'); input.type = 'text'; input.value = '9:00am'; input.placeholder = '8:00pm'; input.maxLength = 8; input.setAttribute('aria-label', 'Check time in your time');
      input.id = 'sk-check-time';
      const timeLabel = el('label', 'sk-time-label', 'Add a check time'); timeLabel.htmlFor = input.id;
      const addb = el('button', 'sk-btn', 'Add time'); addb.type = 'button';
      addb.addEventListener('click', () => { if (!input.value) return; const u = localToUtc(input.value); if (!u) return say('Use a time like 8:00pm or 6:30am.', true); if (!times.includes(u) && times.length < 8) times.push(u); drawTimes(); });
      const save = el('button', 'sk-btn sk-btn-primary', 'Save check times'); save.type = 'button';
      save.addEventListener('click', async () => {
        if (!times.length) return say('Add at least one time.', true);
        save.disabled = true; const out = await postSekki('schedule', {times}); save.disabled = false;
        say(out.ok ? 'Check times saved.' : 'Not saved: ' + (out.error || 'unknown error'), !out.ok); refresh(true);
      });
      add.append(timeLabel, input, addb, save);
      sch.append(el('p', 'sk-dim', 'Times in your time zone (' + tz() + '). Up to 8 a day. Urgent-alert delivery is a separate integration; a saved schedule does not verify message delivery.'), chips, add);
      const nb = el('section', 'sk-block'); nb.append(el('h4', 'sk-h', 'Notes and memory'));
      nb.append(el('p', null, 'Case notes are written under Security/Sekki; phone synchronization is a separate service and is not verified here. Edit Security/Sekki/Baseline to tell Sekki what is normal (expected ports and services). Pressing \u201cExpected\u201d on a finding updates that note and teaches Assimilis memory.'));
      const caps = el('section', 'sk-block sk-capabilities');
      caps.append(el('h4', 'sk-h', 'Capabilities'), el('p', 'sk-dim', 'Available means implemented here, not full Vigil parity. These preferences do not raise access mode or prove a watcher is running.'));
      for (const ability of d.abilities || []) {
        const row = el('div', 'sk-ability');
        const info = el('div'); info.append(el('strong', null, ability.name), el('p', 'sk-dim', ability.desc));
        if (ability.needs) info.append(el('p', 'sk-dim', ability.needs));
        const toggle = el('button', 'sk-btn', !ability.live ? 'Unavailable' : ability.configurable === false ? 'Built in' : ability.on ? 'Enabled' : 'Disabled');
        toggle.type = 'button'; toggle.dataset.ability = ability.id;
        toggle.setAttribute('role', 'switch'); toggle.setAttribute('aria-label', ability.name);
        toggle.setAttribute('aria-checked', String(!!ability.on));
        toggle.disabled = !ability.live || ability.configurable === false;
        toggle.addEventListener('click', async () => {
          toggle.disabled = true;
          const out = await postSekki('ability', {id: ability.id, on: !ability.on});
          say(out.ok ? 'Preference saved. Capability changes do not change access mode.' : 'Not changed: ' + (out.error || 'unknown error'), !out.ok);
          await refresh(true);
        });
        row.append(info, toggle); caps.append(row);
      }
      if (!(d.abilities || []).length) caps.append(el('p', 'sk-dim', 'Capability metadata is unavailable; no controls are inferred.'));
      const watcher = d.watcher || {};
      caps.append(el('p', 'sk-dim', 'Background watcher: ' + (watcher.state || 'not reported') + '. Last sweep: ' + clock((d.last_watch || {}).at)));
      s.append(m, sch, caps, nb);
      return s;
    }

    function draw() {
      const d = ui.data;
      tabs.querySelectorAll('.sk-tab').forEach(t => {
        const active = t.dataset.tab === ui.tab;
        t.setAttribute('aria-selected', String(active)); t.tabIndex = active ? 0 : -1;
      });
      pane.setAttribute('aria-labelledby', 'sk-tab-' + ui.tab);
      pane.setAttribute('aria-busy', String(!!ui.loading));
      connection.hidden = !(ui.loadError && d);
      connection.textContent = connection.hidden ? '' : 'Connection lost. Showing the last received data; it may be out of date.';
      if (!d) {
        strip.replaceChildren();
        if (ui.loading) {
          const loading = el('p', 'sk-empty', 'Loading cases and security status\u2026'); loading.setAttribute('role', 'status');
          pane.replaceChildren(loading);
        } else {
          const retry = el('button', 'sk-btn', 'Try again'); retry.type = 'button'; retry.dataset.skRetry = '';
          retry.addEventListener('click', () => refresh());
          pane.replaceChildren(el('p', 'sk-empty sk-bad', 'Sekki is not reachable right now. Your security settings have not changed.'), retry);
        }
        return;
      }
      if (!d.engine) {
        strip.replaceChildren(); const list = el('ul', 'sk-findings'); (d.found || []).forEach(f => list.append(el('li', null, f)));
        pane.replaceChildren(el('p', 'sk-bad', 'The Sekki engine is not installed here; showing the plain check.'), list); return;
      }
      drawStrip(d);
      const keep = pane.querySelector('textarea') === document.activeElement;
      pane.replaceChildren(ui.tab === 'activity' ? drawActivity(d) : ui.tab === 'settings' ? drawSettings(d) : drawCases(d));
      if (keep) pane.querySelector('textarea')?.focus();
    }
    await refresh();
  }

  /* One navigation bar for the whole of Chappa mode: house mark home, the three
     sides as a segmented switcher, and the exit. Built once and reused, so moving
     between God Red Eye and Sekki never passes back through the landing. */
  function nav(state, side) {
    let bar = state.nav;
    if (!bar) {
      bar = state.nav = el('nav', 'as-chappa-nav');
      bar.setAttribute('aria-label', 'Chappa mode');
      const home = el('button', 'as-chappa-home as-chappa-back'); home.type = 'button';
      home.setAttribute('aria-label', 'Back to Chappa mode');
      home.append(mark('chappa'), el('span', null, 'Chappa'));
      home.addEventListener('click', () => {
        state.stopOSINT?.(); state.stopOSINT = null;
        state.area.querySelector('.as-chappa-detail')?.remove();
        state.pop.querySelectorAll('[data-side]').forEach(n => n.setAttribute('aria-current', 'false'));
        bar.remove(); state.navMounted = false;
        state.stage.hidden = false; state.pop.classList.remove('as-chappa-inside');
        (state.pop.querySelector('.as-chappa-card[data-side="' + (state.side || {}).id + '"]')
          || state.pop.querySelector('.as-chappa-card:not(:disabled)'))?.focus();
      });
      const menu = state.navMenu = el('details', 'as-chappa-appmenu');
      const trigger = state.navTrigger = el('summary', 'as-chappa-apptrigger');
      trigger.setAttribute('aria-label', 'Switch Chappa application');
      const seg = el('div', 'as-chappa-switch'); seg.setAttribute('role', 'tablist');
      seg.setAttribute('aria-label', 'Chappa applications');
      menu.append(trigger, seg);
      state.pop.addEventListener('click', e => { if (!menu.contains(e.target)) menu.open = false; });
      state.pop.addEventListener('keydown', e => {
        if (e.key === 'Escape' && menu.open) {
          e.preventDefault(); e.stopPropagation(); menu.open = false; trigger.focus();
        }
      }, true);
      state.navTabs = {};
      for (const s2 of SIDES) {
        const t = el('button', 'as-chappa-switchbtn as-chappa-' + s2.id); t.type = 'button';
        t.dataset.side = s2.id; t.setAttribute('role', 'tab');
        t.append(mark(s2.id), el('span', null, s2.name));
        if (!s2.enabled) { t.disabled = true; t.title = s2.name + ' — ' + s2.state; t.append(icon('lock')); }
        else t.addEventListener('click', () => { if (t.getAttribute('aria-selected') !== 'true') detail(state, s2); });
        state.navTabs[s2.id] = t; seg.append(t);
      }
      const exit = el('button', 'as-chappa-navexit', 'Exit'); exit.type = 'button';
      exit.setAttribute('aria-label', 'Exit Chappa mode');
      exit.addEventListener('click', close);
      bar.append(home, menu, exit);
    }
    state.side = side;
    state.navMenu.open = false;
    state.navTrigger.replaceChildren(mark(side.id), el('span', null, side.name), el('span', 'as-chappa-chevron', '▾'));
    for (const id in state.navTabs) state.navTabs[id].setAttribute('aria-selected', String(id === side.id));
    if (!state.navMounted) { state.area.prepend(bar); state.navMounted = true; }
    return bar;
  }

  function detail(state, side) {
    state.stopOSINT?.(); state.stopOSINT = null;
    state.pop.querySelector('.as-chappa-detail')?.remove();
    state.pop.querySelectorAll('[data-side]').forEach(n => n.setAttribute('aria-current', n.dataset.side === side.id ? 'page' : 'false'));
    state.stage.hidden = true;
    state.pop.classList.add('as-chappa-inside');  // the big title shrinks to a header while a side is open
    const view = el('section', 'as-chappa-detail as-chappa-' + side.id);
    view.setAttribute('aria-labelledby', 'as-chappa-detail-title');
    const title = el('h3', null, null); title.id = 'as-chappa-detail-title';
    title.append(mark(side.id), el('span', 'as-chappa-titletext', side.name));
    const body = el('div', 'as-chappa-body');
    view.append(el('span', 'as-chappa-tag', side.tag), title, body);
    nav(state, side);
    state.area.append(view);
    if (side.id === 'osint') {
      view.replaceChildren(body);
      view.removeAttribute('aria-labelledby');
      view.setAttribute('aria-label', 'God’s Red Eye workspace');
      if (state.nav) { state.nav.remove(); state.nav = null; state.navMounted = false; }
      if (window.AssimilisChappaOSINT) {
        try {
          state.stopOSINT = window.AssimilisChappaOSINT.mount(body, {
            navigation: state.nav,
            onHome: () => {
              state.stopOSINT?.(); state.stopOSINT = null;
              view.remove();
              state.pop.querySelectorAll('[data-side]').forEach(n => n.setAttribute('aria-current', 'false'));
              if (state.nav) { state.nav.remove(); state.nav = null; }
              state.navMounted = false;
              state.stage.hidden = false;
              state.pop.classList.remove('as-chappa-inside');
              (state.pop.querySelector('.as-chappa-card[data-side="osint"]')
                || state.pop.querySelector('.as-chappa-card:not(:disabled)'))?.focus();
            },
            onClose: close
          });
        } catch (err) {
          console.error('Failed to mount God’s Red Eye workspace:', err);
          body.innerHTML = '<div style="padding:24px; color:#ff4a62; font-family:sans-serif;"><h3>Failed to load workspace</h3><pre>' + err.stack + '</pre></div>';
        }
      } else {
        body.append(el('p', 'as-chappa-warn', 'Investigation module unavailable. Refresh the workspace.'));
        const topology = el('a', 'sk-btn sk-open-topology', 'Open live infrastructure graph');
        topology.href = new URL('live-map', document.baseURI).href; topology.target = '_blank'; topology.rel = 'noopener noreferrer';
        body.append(topology, el('p', 'as-chappa-note', 'Shows measured service state and source-reviewed communication paths. No guessed coordinates or invented geolocated findings.'));
      }
    } else if (side.id === 'blue') {
      if (state.nav) state.nav.style.display = '';
      blueDetail(body, view);
    }
    state.navTrigger?.focus();
  }

  function close() {
    const state = current; if (!state) return;
    current = null; state.stopOSINT?.(); state.stopMatrix?.(); state.stop(); state.pop.close(); state.pop.remove();
    state.opener?.focus?.();
  }

  function open(anchor) {
    if (current) { current.pop.focus(); return current.pop; }
    const pop = el('dialog', 'as-chappa'); pop.setAttribute('aria-label', 'Chappa mode');
    const frame = el('div', 'as-chappa-frame');
    const matrixCanvas = el('canvas', 'as-chappa-matrix-canvas');
    matrixCanvas.id = 'matrix-canvas';
    // Cinematic entrance: "CHAPPA MODE" decodes, then three cards (OSINT / Blue / Red) rise in.
    // Nothing is entered until a side is chosen, so the intro is a real moment, not a flashed splash.
    const stage = el('div', 'as-chappa-stage');
    const brand = el('div', 'as-chappa-brand'); brand.append(mark('chappa'), el('span', null, 'Assimilis Cyber'));
    const title = el('h2', 'as-chappa-title'); title.setAttribute('aria-label', 'Chappa mode');
    const word = el('span', 'as-chappa-word'); word.setAttribute('aria-hidden', 'true');
    title.append(word, el('span', 'as-chappa-cursor'));
    const grid = el('div', 'as-chappa-grid');
    grid.setAttribute('aria-label', 'Chappa applications'); grid.setAttribute('role', 'navigation');
    const exit = el('button', 'as-chappa-exit', 'Exit Chappa'); exit.type = 'button'; exit.setAttribute('aria-label', 'Exit Chappa mode');
    stage.append(brand, title, el('p', 'as-chappa-sub', 'Choose a side'), grid, exit);
    const area = el('main', 'as-chappa-workarea');
    frame.append(stage, area);
    pop.append(el('div', 'as-chappa-scan'), matrixCanvas, frame);
    document.body.append(pop);
    const state = {pop, stage, area, opener: anchor || document.activeElement, stop: () => {}, stopMatrix: () => {}};
    current = state;
    if (!reduced()) {
      const ctx = matrixCanvas.getContext('2d');
      const fontSize = 14;
      let cols = 0, drops = [];
      const resizeMatrix = () => {
        matrixCanvas.width = pop.clientWidth || window.innerWidth;
        matrixCanvas.height = pop.clientHeight || window.innerHeight;
        cols = Math.max(1, Math.floor(matrixCanvas.width / fontSize));
        drops = Array(cols).fill(1);
      };
      resizeMatrix();
      window.addEventListener('resize', resizeMatrix);
      const matrixTimer = setInterval(() => {
        if (!matrixCanvas.isConnected) return;
        ctx.fillStyle = 'rgba(7, 4, 10, 0.16)';
        ctx.fillRect(0, 0, matrixCanvas.width, matrixCanvas.height);
        ctx.fillStyle = '#ff1f3d';
        ctx.font = fontSize + 'px ui-monospace, Menlo, Consolas, monospace';
        for (let i = 0; i < drops.length; i++) {
          const char = Math.random() > 0.5 ? '1' : '0';
          ctx.fillText(char, i * fontSize, drops[i] * fontSize);
          if (drops[i] * fontSize > matrixCanvas.height && Math.random() > 0.975) {
            drops[i] = 0;
          }
          drops[i]++;
        }
      }, 45);
      state.stopMatrix = () => {
        clearInterval(matrixTimer);
        window.removeEventListener('resize', resizeMatrix);
      };
    }
    for (const side of SIDES) grid.append(card(side, s => detail(state, s)));
    exit.addEventListener('click', close);
    pop.addEventListener('cancel', e => { e.preventDefault(); close(); });
    pop.showModal();
    state.stop = decode(word, 'CHAPPA MODE', () => {
      if (current !== state) return;
      pop.classList.add('as-chappa-ready');
      grid.querySelector('button:not(:disabled)')?.focus({preventScroll: true});
    });
    return pop;
  }

  window.AssimilisChappa = Object.freeze({open, close, icon});
})();
