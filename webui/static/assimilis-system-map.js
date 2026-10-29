/** Owner System Map: read-only native session file APIs. No new auth boundary. */
(function () {
  'use strict';
  let current = null;
  const CLI = 'python3 /opt/assimilis/components/system-map/system_map.py';
  const LEVELS = ['GUI / home', 'Services', 'Organelles / tools', 'Engines / modules', 'Skills'];
  const sid = () => typeof S !== 'undefined' && S.session ? S.session.session_id : null;
  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function button(text, action) {
    const b = el('button', text); b.type = 'button'; b.addEventListener('click', action); return b;
  }
  function svg(tag, attrs, text) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
    if (text != null) n.textContent = text;
    return n;
  }
  function safePath(path) {
    return typeof path === 'string' && /^\.assimilis-system-map\/notes\/(?:system\/[^/\\]+|Assimilis|PLAN)\.md$/.test(path) && !path.split('/').some(x => x === '..' || x === '.');
  }
  function close() {
    if (!current) return;
    const state = current; current = null;
    clearInterval(state.timer); state.abort.abort();
    state.pop.close(); state.pop.remove();
    document.querySelectorAll('[data-open-system-map]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    if (state.anchor?.isConnected) state.anchor.focus();
  }
  function open(anchor) {
    if (current) { current.pop.focus(); return; }
    const pop = el('dialog', null, 'as-system-map');
    pop.setAttribute('aria-labelledby', 'asSystemMapTitle');
    const heading = el('h2', 'System Map'); heading.id = 'asSystemMapTitle';
    const status = el('p', 'Loading system notes…', 'as-system-map-status'); status.setAttribute('role', 'status');
    const search = el('input'); search.type = 'search'; search.placeholder = 'Search notes, components, paths…'; search.setAttribute('aria-label', 'Search system map');
    const level = el('select'); level.setAttribute('aria-label', 'Filter by level');
    const all = el('option', 'All levels'); all.value = ''; level.append(all);
    LEVELS.forEach((name, i) => { const option = el('option', `${i} · ${name}`); option.value = String(i); level.append(option); });
    const controls = el('div', null, 'as-system-map-controls'); controls.append(search, level);
    const canvas = el('div', null, 'as-system-map-canvas');
    const detail = el('section', null, 'as-system-map-detail'); detail.setAttribute('aria-label', 'Component detail');
    detail.append(el('p', 'Select a node to read its note and connections.'));
    const body = el('div', null, 'as-system-map-body'); body.append(canvas, detail);
    const header = el('header');
    const refresh = button('Refresh files', load);
    const done = button('Close', close);
    header.append(heading);
    if (window.AssimilisMemory) header.append(button('Back to Memory', () => { close(); window.AssimilisMemory.open(anchor); }));
    header.append(refresh, done);
    pop.append(header, el('p', 'Reviewed system notes, not live telemetry. Health is unknown unless a recent explicit read-only probe reports a failed or inactive unit. No agent activity is inferred.', 'as-system-map-intro'), controls, status, body);
    const state = { pop, anchor: anchor || document.activeElement, session: sid(), abort: new AbortController(), timer: null };
    current = state;
    let nodes = [], edges = [], health = null, generation = 0, noteGeneration = 0;
    function alive() { return current === state && sid() === state.session; }
    function invalidate() {
      if (current !== state || sid() === state.session) return;
      ++generation; ++noteGeneration; nodes = []; edges = []; health = null;
      state.abort.abort(); canvas.replaceChildren(); detail.replaceChildren();
      status.textContent = 'Chat changed. Close and reopen System Map for the selected workspace.';
      search.disabled = true; level.disabled = true; refresh.disabled = true;
    }
    async function file(path) {
      if (!alive()) { invalidate(); throw new Error('Chat changed. Close and reopen System Map.'); }
      const url = new URL('api/file', document.baseURI);
      url.search = new URLSearchParams({session_id: state.session, path});
      const response = await fetch(url, {credentials: 'same-origin', cache: 'no-store', signal: state.abort.signal});
      if (!alive()) { invalidate(); throw new Error('Chat changed. Close and reopen System Map.'); }
      if (response.status === 404) return null;
      if (!response.ok) throw new Error('File unavailable. Refresh or sign in again (HTTP ' + response.status + ').');
      const data = await response.json();
      if (!alive()) { invalidate(); throw new Error('Chat changed. Close and reopen System Map.'); }
      if (data.truncated || typeof data.content !== 'string' || data.content.length > 2000000) throw new Error('File is too large or invalid.');
      return data.content;
    }
    function healthFor(node) {
      const record = health?.services?.[node.id];
      const age = Date.now() - Date.parse(health?.captured_at);
      if (!Number.isFinite(age) || age < -60000 || age > 300000 || !record || record.probe_ok !== true) return 'unknown';
      return ['failing', 'degraded'].includes(record.health) ? record.health : 'unknown';
    }
    async function select(node) {
      if (!alive()) { invalidate(); return; }
      const selected = ++noteGeneration, loaded = generation;
      detail.replaceChildren(el('h3', node.title), el('p', `${LEVELS[node.level]} · ${node.kind || 'component'} · Health: ${healthFor(node)}`), el('code', node.path));
      const record = health?.services?.[node.id];
      if (record) detail.append(el('p', `${record.unit || 'Unit'}: ${record.active_state || 'unknown'} (${record.sub_state || 'unknown'}). Unit state only, not application health. Snapshot: ${health.captured_at}`));
      const related = el('div', null, 'as-system-map-related');
      edges.filter(e => e.source === node.id || e.target === node.id).forEach(edge => {
        const other = nodes.find(n => n.id === (edge.source === node.id ? edge.target : edge.source));
        if (other) related.append(button(`${edge.source === node.id ? '→' : '←'} ${edge.kind}: ${other.title}`, () => select(other)));
      });
      detail.append(related);
      const note = el('pre', 'Loading note…', 'as-system-map-note'); detail.append(note);
      try {
        const text = await file(node.path);
        if (!alive() || selected !== noteGeneration || loaded !== generation) return;
        note.textContent = text == null ? 'Note missing from this workspace. No other paths were searched.' : text;
      } catch (error) {
        if (alive() && selected === noteGeneration && loaded === generation) note.textContent = error.message;
      }
    }
    function draw() {
      if (!alive()) { invalidate(); return; }
      canvas.replaceChildren();
      const query = search.value.trim().toLowerCase();
      const visible = nodes.filter(n => (level.value === '' || n.level === Number(level.value)) && `${n.title} ${n.kind} ${n.path} ${n.search || ''}`.toLowerCase().includes(query));
      const groups = new Map();
      visible.forEach(n => {if (!groups.has(n.level)) groups.set(n.level, []); groups.get(n.level).push(n);});
      const columns = [...groups.keys()].sort();
      const width = Math.max(210, columns.length * 210), height = Math.max(300, ...[...groups.values()].map(g => g.length * 70 + 65));
      const positions = new Map();
      columns.forEach((l, i) => groups.get(l).forEach((n, j) => positions.set(n.id, {x: i * (width / columns.length) + width / columns.length / 2, y: j * 70 + 76})));
      const graph = svg('svg', {viewBox: `0 0 ${width} ${height}`, width, height, role: 'group', 'aria-label': 'System components and typed connections'});
      columns.forEach((l, i) => graph.append(svg('text', {x: i * width / columns.length + 16, y: 24, class: 'as-system-map-level'}, `${l} · ${LEVELS[l]}`)));
      let count = 0;
      edges.forEach(edge => {
        const a = positions.get(edge.source), b = positions.get(edge.target);
        if (!a || !b) return;
        const line = svg('line', {x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: `as-system-map-edge as-system-map-${edge.kind}`});
        line.append(svg('title', {}, `${edge.source} → ${edge.kind} → ${edge.target}`)); graph.append(line); ++count;
      });
      visible.forEach(node => {
        const {x, y} = positions.get(node.id);
        const group = svg('g', {'data-node-id': node.id, transform: `translate(${x} ${y})`, tabindex: '0', role: 'button', 'aria-label': `${node.title}, level ${node.level}, health ${healthFor(node)}`, class: `as-system-map-node as-system-map-l${node.level} as-system-map-health-${healthFor(node)}`});
        group.append(svg('rect', {x: -94, y: -23, width: 188, height: 46, rx: 9}), svg('text', {y: -2, 'text-anchor': 'middle'}, node.title.length > 25 ? node.title.slice(0, 24) + '…' : node.title), svg('text', {y: 15, 'text-anchor': 'middle', class: 'as-system-map-node-health'}, healthFor(node)), svg('title', {}, node.title));
        group.addEventListener('click', () => select(node));
        group.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(node); } });
        graph.append(group);
      });
      canvas.append(graph);
      const snapshot = health ? `Snapshot ${health.captured_at}; older than 5 minutes is unknown.` : 'No health snapshot; all health unknown.';
      status.textContent = `${visible.length} of ${nodes.length} nodes · ${count} connections (uses / parts / see). ${snapshot}`;
      if (!visible.length) canvas.append(el('p', 'No matching components. Clear search or choose another level.'));
    }
    async function load() {
      if (!alive()) { invalidate(); return; }
      const loaded = ++generation; ++noteGeneration;
      nodes = []; edges = []; health = null; canvas.replaceChildren(); detail.replaceChildren();
      if (!state.session) { status.textContent = 'Select or start a chat to read its workspace System Map.'; return; }
      status.textContent = 'Loading system notes…';
      try {
        const text = await file('.assimilis-system-map/graph.json');
        if (!alive() || loaded !== generation) return;
        if (text == null) {
          status.replaceChildren(el('span', 'No System Map seed in this chat workspace. Run in the session’s actual workspace (replace the placeholder):'), el('code', `${CLI} seed --workspace /path/to/session/workspace`));
          return;
        }
        const data = JSON.parse(text);
        if (data.version !== 1 || !Array.isArray(data.nodes) || !Array.isArray(data.edges) || data.nodes.length > 500 || data.edges.length > 5000) throw new Error('Invalid or oversized System Map graph.');
        const ids = new Set();
        nodes = data.nodes.filter(n => {
          if (!n || typeof n.id !== 'string' || typeof n.title !== 'string' || !Number.isInteger(n.level) || n.level < 0 || n.level > 4 || !safePath(n.path) || ids.has(n.id)) return false;
          ids.add(n.id); return true;
        });
        edges = data.edges.filter(e => e && ids.has(e.source) && ids.has(e.target) && ['uses', 'parts', 'see'].includes(e.kind));
        let probeError = false;
        try {
          const snapshot = await file('.assimilis-system-map/health.json');
          if (snapshot) {
            const parsed = JSON.parse(snapshot);
            if (parsed.version === 1 && parsed.producer === 'assimilis-system-map' && parsed.services && typeof parsed.services === 'object') health = parsed;
          }
        } catch (_) { probeError = true; }
        if (!alive() || loaded !== generation) return;
        detail.append(el('h3', 'Pinned seed provenance'), el('p', `Source commit: ${String(data.provenance?.commit || 'not recorded')}`), el('p', 'Notes are static seed documentation and may describe planned or outdated features. Unresolved links are not fetched.'), el('p', `Unresolved seed links: ${Array.isArray(data.unresolved_links) ? data.unresolved_links.length : 'not recorded'}`), el('p', 'Optional read-only unit-state refresh (run explicitly in the same workspace):'), el('code', `${CLI} probe --workspace /path/to/session/workspace`));
        draw();
        if (probeError) status.append(el('span', ' Snapshot unavailable or invalid; health remains unknown.'));
      } catch (error) {
        if (alive() && loaded === generation) { nodes = []; edges = []; canvas.replaceChildren(); status.textContent = error.message || 'System Map unavailable.'; }
      }
    }
    search.addEventListener('input', draw); level.addEventListener('change', draw);
    pop.addEventListener('cancel', e => { e.preventDefault(); close(); });
    document.body.append(pop);
    anchor?.setAttribute('aria-expanded', 'true');
    pop.showModal(); done.focus();
    state.timer = setInterval(invalidate, 200);
    load();
  }
  document.addEventListener('click', event => {
    const anchor = event.target.closest?.('[data-open-system-map]');
    if (anchor) { event.preventDefault(); open(anchor); }
  });
  window.AssimilisSystemMap = Object.freeze({open, close});
})();
