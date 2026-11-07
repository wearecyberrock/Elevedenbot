/* ============================================================================
   Assimilis World — Notes v0.10.0-alpha (Clean From-Scratch Build)
   Architecture: Library (World) > Object Groups > Modular Objects (obj-*)
   ============================================================================ */
(function () {
  'use strict';

  const VERSION = '0.10.0-alpha';
  const STORAGE_KEY = 'assimilis_world_state_v0_10';
  const MIGRATED_KEY = 'assimilis_world_v0_10_migrated';
  const LEGACY_KEYS = ['assimilis_notes_state_v2_3', 'assimilis_notes_state_v2', 'assimilis_notes_state'];
  const IDB_NAME = 'AssimilisWorldDB_v0_10';
  const LEGACY_IDB = 'AssimilisNotesVaultDB';

  const PAPER_SIZES = {
    letter:    { label: 'US Letter (8.5" × 11")',       w: 816,  h: 1056 },
    a4:        { label: 'ISO A4 (210 × 297 mm)',        w: 794,  h: 1123 },
    legal:     { label: 'US Legal (8.5" × 14")',        w: 816,  h: 1344 },
    tabloid:   { label: 'Tabloid / Ledger (11" × 17")', w: 1056, h: 1632 },
    a3:        { label: 'ISO A3 (297 × 420 mm)',        w: 1123, h: 1587 },
    a2:        { label: 'ISO A2 (420 × 594 mm)',        w: 1587, h: 2245 },
    a1:        { label: 'ISO A1 Draughting',            w: 2245, h: 3178 },
    cartridge: { label: 'Cartridge Paper (22" × 30")',  w: 2112, h: 2880 },
    archd:     { label: 'Arch D Poster (24" × 36")',    w: 2304, h: 3456 }
  };

  const TYPE_META = {
    ai:      { icon: '🧠', label: 'AI Brain (Assimilis Chat)', group: 'grp-ai',      w: 440, h: 460 },
    note:    { icon: '📄', label: 'Note Document',             group: 'grp-notes',   w: 540, h: 460 },
    graph:   { icon: '📈', label: 'Algebraic Graph Plotter',   group: 'grp-math',    w: 460, h: 420 },
    circuit: { icon: '⚡', label: 'Logic Circuit Simulator',   group: 'grp-circuit', w: 500, h: 430 },
    math:    { icon: '🧮', label: 'Math Formula & Pipe',       group: 'grp-math',    w: 360, h: 290 },
    code:    { icon: '🐍', label: 'Code / Python Pipe',        group: 'grp-data',    w: 400, h: 320 },
    table:   { icon: '📋', label: 'Data Table',                group: 'grp-data',    w: 400, h: 300 }
  };

  const DEFAULT_GROUPS = [
    { id: 'grp-ai',      name: 'AI Brains',       color: '#c084fc', open: true },
    { id: 'grp-notes',   name: 'Notes & Docs',    color: '#ff1f3d', open: true },
    { id: 'grp-math',    name: 'Math & Graphs',   color: '#19d3f2', open: true },
    { id: 'grp-circuit', name: 'Logic Circuits',  color: '#f5a524', open: true },
    { id: 'grp-data',    name: 'Data & Code',     color: '#2ecc71', open: true }
  ];

  const CURVE_COLORS = ['#19d3f2', '#ff1f3d', '#2ecc71', '#f5a524', '#c084fc', '#fb7185'];

  // Live runtime state
  let state = createEmptyWorldState();
  let selectedObjId = null;
  let maximizedObjId = null;
  let inkMode = false;
  let inkColor = '#ff1f3d';
  let inkWidth = 3.5;
  let activeStreams = new Map(); // objId -> { source, streamId }
  let zCounter = 20;

  function uid(prefix) {
    return prefix + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  }

  function createEmptyWorldState() {
    return {
      version: VERSION,
      libraryId: 'lib-world-main',
      worldName: 'Assimilis Object World',
      panX: 60,
      panY: 40,
      zoom: 1,
      sidebarOpen: window.innerWidth > 1024,
      sidebarWidth: 260,
      groups: JSON.parse(JSON.stringify(DEFAULT_GROUPS)),
      objects: [],
      wires: [],
      ink: []
    };
  }

  // ==========================================================================
  // 1. Legacy Wipe + Backup & Dual Storage (localStorage + IndexedDB)
  // ==========================================================================
  function backupAndWipeLegacyIfNeeded() {
    try {
      if (localStorage.getItem(MIGRATED_KEY) === '1') return;
      let legacyDump = {};
      let foundLegacy = false;
      for (const k of LEGACY_KEYS) {
        const raw = localStorage.getItem(k);
        if (raw) {
          foundLegacy = true;
          try { legacyDump[k] = JSON.parse(raw); } catch (_) { legacyDump[k] = raw; }
          localStorage.removeItem(k);
        }
      }
      if (foundLegacy) {
        const payload = JSON.stringify({
          backedUpAt: new Date().toISOString(),
          milestone: 'assimilis-v0.10.0-alpha',
          legacyState: legacyDump
        }, null, 2);
        try { localStorage.setItem('assimilis_notes_legacy_backup_v0_10', payload); } catch (_) {}
        try {
          const blob = new Blob([payload], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'assimilis-notes-legacy-backup-pre-v0.10.0.json';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
        } catch (_) {}
      }
      if (window.indexedDB) {
        try { window.indexedDB.deleteDatabase(LEGACY_IDB); } catch (_) {}
      }
      localStorage.setItem(MIGRATED_KEY, '1');
    } catch (e) {
      console.warn('[AssimilisWorld] Legacy wipe check warning:', e);
    }
  }

  let saveTimer = null;
  function saveWorld(immediate) {
    if (saveTimer) clearTimeout(saveTimer);
    const run = () => {
      try {
        const raw = JSON.stringify(state);
        localStorage.setItem(STORAGE_KEY, raw);
        saveToIndexedDB(raw);
      } catch (e) {
        console.warn('[AssimilisWorld] Save warning:', e);
      }
    };
    if (immediate) run();
    else saveTimer = setTimeout(run, 180);
  }

  function saveToIndexedDB(raw) {
    if (!window.indexedDB) return;
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('world')) db.createObjectStore('world');
      };
      req.onsuccess = (e) => {
        try {
          const db = e.target.result;
          const tx = db.transaction('world', 'readwrite');
          tx.objectStore('world').put(raw, STORAGE_KEY);
        } catch (_) {}
      };
    } catch (_) {}
  }

  function loadWorld(cb) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.objects)) {
          state = Object.assign(createEmptyWorldState(), parsed);
          cb();
          return;
        }
      }
    } catch (_) {}
    if (!window.indexedDB) { cb(); return; }
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('world')) db.createObjectStore('world');
      };
      req.onsuccess = (e) => {
        try {
          const db = e.target.result;
          const tx = db.transaction('world', 'readonly');
          const getReq = tx.objectStore('world').get(STORAGE_KEY);
          getReq.onsuccess = () => {
            if (getReq.result) {
              try {
                const parsed = JSON.parse(getReq.result);
                if (parsed && Array.isArray(parsed.objects)) {
                  state = Object.assign(createEmptyWorldState(), parsed);
                }
              } catch (_) {}
            }
            cb();
          };
          getReq.onerror = () => cb();
        } catch (_) { cb(); }
      };
      req.onerror = () => cb();
    } catch (_) { cb(); }
  }

  // ==========================================================================
  // 2. Same-Origin Assimilis Backend API Helpers (Real Agent Chat)
  // ==========================================================================
  function apiRoot() {
    const p = window.location.pathname || '';
    if (p.startsWith('/assimilis/')) return window.location.origin + '/assimilis/';
    if (p.includes('/static/')) return window.location.origin + p.slice(0, p.indexOf('/static/') + 1);
    return window.location.origin + '/';
  }

  async function assimilisApi(path, body, method) {
    const clean = path.startsWith('/') ? path.slice(1) : path;
    const url = apiRoot() + clean;
    const opts = {
      method: method || (body !== undefined ? 'POST' : 'GET'),
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' }
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const err = new Error((data && (data.error || data.message)) || ('HTTP ' + res.status));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // ==========================================================================
  // 3. Algebraic Expression Parser & Evaluator (Safe, Real Math)
  // ==========================================================================
  function evalMathExpr(exprStr, xVal) {
    if (!exprStr || typeof exprStr !== 'string') return NaN;
    let s = exprStr.trim();
    if (!s) return NaN;
    // Strip leading "y =" or "f(x) ="
    s = s.replace(/^(?:y|f\s*\(\s*x\s*\))\s*=\s*/i, '');
    // Replace ^ with **
    s = s.replace(/\^/g, '**');
    // Implicit multiplication: 2x -> 2*x, 3(x) -> 3*(x), (x)(x) -> (x)*(x), x sin(x) -> x*sin(x)
    s = s.replace(/(\d|\))(?=\s*[a-zA-Z(])/g, '$1*');
    s = s.replace(/(\bx\b)(?=\s*\()/g, '$1*');
    const scope = {
      x: Number(xVal),
      sin: Math.sin, cos: Math.cos, tan: Math.tan,
      asin: Math.asin, acos: Math.acos, atan: Math.atan,
      sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
      sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs,
      ln: Math.log, log: Math.log10, exp: Math.exp,
      floor: Math.floor, ceil: Math.ceil, round: Math.round,
      pi: Math.PI, PI: Math.PI, e: Math.E, E: Math.E,
      max: Math.max, min: Math.min, pow: Math.pow
    };
    try {
      const fn = new Function('scope', 'with (scope) { return (' + s + '); }');
      const v = Number(fn(scope));
      return Number.isFinite(v) ? v : NaN;
    } catch (_) {
      return NaN;
    }
  }

  function findRootsInRange(exprStr, xMin, xMax) {
    const roots = [];
    const steps = 240;
    const dx = (xMax - xMin) / steps;
    let prevX = xMin;
    let prevY = evalMathExpr(exprStr, prevX);
    for (let i = 1; i <= steps; i++) {
      const curX = xMin + i * dx;
      const curY = evalMathExpr(exprStr, curX);
      if (Number.isFinite(prevY) && Number.isFinite(curY)) {
        if (Math.abs(curY) < 1e-7) {
          if (!roots.length || Math.abs(roots[roots.length - 1] - curX) > dx * 1.5) roots.push(curX);
        } else if (prevY * curY < 0) {
          // Bisection refinement
          let a = prevX, b = curX, fa = prevY;
          for (let k = 0; k < 16; k++) {
            const m = 0.5 * (a + b);
            const fm = evalMathExpr(exprStr, m);
            if (!Number.isFinite(fm)) break;
            if (fa * fm <= 0) { b = m; } else { a = m; fa = fm; }
          }
          const r = 0.5 * (a + b);
          if (Math.abs(evalMathExpr(exprStr, r)) < 0.25) {
            if (!roots.length || Math.abs(roots[roots.length - 1] - r) > dx * 1.5) roots.push(r);
          }
        }
      }
      prevX = curX;
      prevY = curY;
      if (roots.length >= 8) break;
    }
    return roots;
  }

  // ==========================================================================
  // 4. Digital Logic Circuit Simulator Engine
  // ==========================================================================
  function evalGateOp(op, a, b) {
    const A = a ? 1 : 0;
    const B = b ? 1 : 0;
    switch (String(op || 'AND').toUpperCase()) {
      case 'AND':  return A & B;
      case 'OR':   return A | B;
      case 'XOR':  return A ^ B;
      case 'NAND': return (A & B) ? 0 : 1;
      case 'NOR':  return (A | B) ? 0 : 1;
      case 'NOT':  return A ? 0 : 1;
      default:     return A & B;
    }
  }

  function simulateCircuit(obj, overrideInputs) {
    const sig = {};
    const inputs = obj.inputs || [];
    inputs.forEach((inp) => {
      sig[inp.id] = overrideInputs && overrideInputs[inp.id] !== undefined
        ? (overrideInputs[inp.id] ? 1 : 0)
        : (inp.val ? 1 : 0);
    });
    // Also check upstream wired objects for bit inputs
    const upstream = getUpstreamObjects(obj.id);
    upstream.forEach((u, idx) => {
      if (u.type === 'circuit' && Array.isArray(u.probes) && u.probes.length) {
        sig['EXT' + (idx + 1)] = u.probes[0].val ? 1 : 0;
      }
    });
    const gates = obj.gates || [];
    // Multi-pass topological evaluation so any gate order converges
    for (let pass = 0; pass < Math.max(2, gates.length); pass++) {
      gates.forEach((g) => {
        const a = sig[g.inA] || 0;
        const b = sig[g.inB] || 0;
        sig[g.id] = evalGateOp(g.op, a, b);
        if (!overrideInputs) g.out = sig[g.id];
      });
    }
    const probes = obj.probes || [];
    probes.forEach((p) => {
      const v = sig[p.src] || 0;
      if (!overrideInputs) p.val = v;
      sig[p.id] = v;
    });
    return sig;
  }

  // ==========================================================================
  // 5. Object Factories
  // ==========================================================================
  function createObjectData(type, x, y, extra) {
    const meta = TYPE_META[type] || TYPE_META.note;
    const id = uid('obj-' + type);
    zCounter += 1;
    const base = {
      id,
      type,
      title: (extra && extra.title) || meta.label,
      groupId: (extra && extra.groupId) || meta.group,
      x: Math.round(x),
      y: Math.round(y),
      w: (extra && extra.w) || meta.w,
      h: (extra && extra.h) || meta.h,
      z: zCounter,
      collapsed: false
    };

    if (type === 'ai') {
      return Object.assign(base, {
        sessionId: null,
        sessionTitle: base.title,
        modelLabel: 'Assimilis Default Agent',
        messages: [],
        draft: '',
        busy: false,
        pendingApproval: null
      }, extra || {});
    }

    if (type === 'note') {
      const pageId = uid('page');
      const secId = uid('sec');
      const bookId = uid('book');
      return Object.assign(base, {
        showSetup: false,
        activeBookId: bookId,
        activeSecId: secId,
        activePageId: pageId,
        books: [
          {
            id: bookId,
            title: 'Main Notebook',
            sections: [
              {
                id: secId,
                title: 'General',
                pages: [
                  {
                    id: pageId,
                    title: (extra && extra.pageTitle) || 'Untitled Page',
                    content: (extra && extra.content) || '<h2>Untitled Page</h2><p>Write notes, equations, or specifications here. Wire this Note\'s <strong>OUT</strong> port into an <strong>AI Brain</strong> or <strong>Algebraic Graph</strong>.</p>',
                    setup: {
                      size: 'letter',
                      orientation: 'portrait',
                      surface: 'plain',
                      margin: 36
                    }
                  }
                ]
              }
            ]
          }
        ]
      }, extra || {});
    }

    if (type === 'graph') {
      return Object.assign(base, {
        xMin: -8,
        xMax: 8,
        yMin: -6,
        yMax: 6,
        expressions: (extra && extra.expressions) || [
          { id: uid('fn'), expr: 'x^3 - 3*x', color: '#19d3f2' },
          { id: uid('fn'), expr: 'sin(x) * 2', color: '#ff1f3d' }
        ]
      }, extra || {});
    }

    if (type === 'circuit') {
      return Object.assign(base, {
        showTruthTable: false,
        inputs: [
          { id: 'A', label: 'IN A', val: 1 },
          { id: 'B', label: 'IN B', val: 1 },
          { id: 'Cin', label: 'IN Cin', val: 0 }
        ],
        gates: [
          { id: 'G1', op: 'XOR', inA: 'A',   inB: 'B',   out: 0 },
          { id: 'G2', op: 'AND', inA: 'A',   inB: 'B',   out: 1 },
          { id: 'G3', op: 'XOR', inA: 'G1',  inB: 'Cin', out: 0 },
          { id: 'G4', op: 'AND', inA: 'G1',  inB: 'Cin', out: 0 },
          { id: 'G5', op: 'OR',  inA: 'G2',  inB: 'G4',  out: 1 }
        ],
        probes: [
          { id: 'SUM',   label: 'SUM',   src: 'G3', val: 0 },
          { id: 'CARRY', label: 'CARRY', src: 'G5', val: 1 }
        ]
      }, extra || {});
    }

    if (type === 'math') {
      return Object.assign(base, {
        expr: (extra && extra.expr) || 'x^3 - 3*x',
        latex: '',
        evalX: 2
      }, extra || {});
    }

    if (type === 'code') {
      return Object.assign(base, {
        code: (extra && extra.code) || '# Emit an algebraic function or (x, y) points downstream\nemit_expr = "cos(x) * 2.5"\nfor x in [-2, -1, 0, 1, 2]:\n    print(f"x={x}, y={Math.cos(x)*2.5:.2f}")',
        emitExpr: 'cos(x) * 2.5',
        output: 'Ready — click ▶ Run to evaluate and pipe downstream.'
      }, extra || {});
    }

    if (type === 'table') {
      return Object.assign(base, {
        headers: ['x', 'y', 'Label'],
        rows: [
          ['-3', '4.5', 'P1'],
          ['-1', '0.5', 'P2'],
          ['1',  '0.5', 'P3'],
          ['3',  '4.5', 'P4']
        ]
      }, extra || {});
    }

    return base;
  }

  // ==========================================================================
  // 6. Wiring & Upstream/Downstream Data Piping
  // ==========================================================================
  function getObject(id) {
    return state.objects.find((o) => o.id === id) || null;
  }

  function getUpstreamObjects(targetId) {
    const ids = new Set();
    state.wires.forEach((w) => {
      if (w.to === targetId) ids.add(w.from);
    });
    return Array.from(ids).map(getObject).filter(Boolean);
  }

  function getNoteActivePage(noteObj) {
    if (!noteObj || !Array.isArray(noteObj.books)) return null;
    for (const b of noteObj.books) {
      for (const s of (b.sections || [])) {
        for (const p of (s.pages || [])) {
          if (p.id === noteObj.activePageId) return { book: b, section: s, page: p };
        }
      }
    }
    const b0 = noteObj.books[0];
    const s0 = b0 && b0.sections && b0.sections[0];
    const p0 = s0 && s0.pages && s0.pages[0];
    if (p0) {
      noteObj.activeBookId = b0.id;
      noteObj.activeSecId = s0.id;
      noteObj.activePageId = p0.id;
      return { book: b0, section: s0, page: p0 };
    }
    return null;
  }

  function extractPlainText(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    return (tmp.textContent || tmp.innerText || '').trim();
  }

  function collectPipedGraphData(graphObj) {
    const pipedCurves = [];
    const scatterPoints = [];
    const upstream = getUpstreamObjects(graphObj.id);
    upstream.forEach((u, idx) => {
      const color = CURVE_COLORS[(idx + 2) % CURVE_COLORS.length];
      if (u.type === 'math' && u.expr) {
        pipedCurves.push({ source: u.title, expr: u.expr, color });
      } else if (u.type === 'code' && u.emitExpr) {
        pipedCurves.push({ source: u.title, expr: u.emitExpr, color });
      } else if (u.type === 'note') {
        const active = getNoteActivePage(u);
        const txt = extractPlainText(active && active.page ? active.page.content : '');
        const m = txt.match(/(?:y|f\(x\))\s*=\s*([^\n,;]+)/i);
        if (m && m[1]) pipedCurves.push({ source: u.title, expr: m[1].trim(), color });
      } else if (u.type === 'table' && Array.isArray(u.rows)) {
        u.rows.forEach((r) => {
          const x = parseFloat(r[0]);
          const y = parseFloat(r[1]);
          if (Number.isFinite(x) && Number.isFinite(y)) scatterPoints.push({ x, y, label: r[2] || '' });
        });
      }
    });
    return { pipedCurves, scatterPoints };
  }

  function summarizeObjectForAi(obj) {
    if (!obj) return '';
    if (obj.type === 'note') {
      const active = getNoteActivePage(obj);
      if (!active) return `[Note Object "${obj.title}" (${obj.id})]: (empty)`;
      const text = extractPlainText(active.page.content);
      return `[Note Object "${obj.title}" (${obj.id}) — ${active.book.title} > ${active.section.title} > ${active.page.title}]:\n${text || '(empty page)'}`;
    }
    if (obj.type === 'graph') {
      const { pipedCurves } = collectPipedGraphData(obj);
      const all = [
        ...(obj.expressions || []).map((e) => e.expr),
        ...pipedCurves.map((p) => `${p.expr} (piped from ${p.source})`)
      ].filter(Boolean);
      const rootInfo = all.map((ex) => {
        const r = findRootsInRange(ex, obj.xMin, obj.xMax);
        return `f(x) = ${ex} [roots in [${obj.xMin},${obj.xMax}]: ${r.length ? r.map((v) => v.toFixed(2)).join(', ') : 'none'}]`;
      });
      return `[Algebraic Graph Object "${obj.title}" (${obj.id})]:\n` + rootInfo.join('\n');
    }
    if (obj.type === 'circuit') {
      simulateCircuit(obj);
      const ins = (obj.inputs || []).map((i) => `${i.label}=${i.val}`).join(', ');
      const gs = (obj.gates || []).map((g) => `${g.id}:${g.op}(${g.inA}${g.op === 'NOT' ? '' : ',' + g.inB})->${g.out}`).join(', ');
      const outs = (obj.probes || []).map((p) => `${p.label}=${p.val}`).join(', ');
      return `[Logic Circuit Object "${obj.title}" (${obj.id})]:\nInputs: ${ins}\nGates: ${gs}\nOutputs: ${outs}`;
    }
    if (obj.type === 'math') {
      const x = Number(obj.evalX ?? 2);
      const y = evalMathExpr(obj.expr, x);
      const dy = (evalMathExpr(obj.expr, x + 1e-5) - evalMathExpr(obj.expr, x - 1e-5)) / 2e-5;
      return `[Math Object "${obj.title}" (${obj.id})]: f(x) = ${obj.expr} | at x=${x}: f(x)=${Number.isFinite(y) ? y.toFixed(4) : 'NaN'}, f'(x)=${Number.isFinite(dy) ? dy.toFixed(4) : 'NaN'}`;
    }
    if (obj.type === 'code') {
      return `[Code Object "${obj.title}" (${obj.id})]:\nCode:\n${obj.code}\nOutput: ${obj.output || ''}`;
    }
    if (obj.type === 'table') {
      const hdr = (obj.headers || []).join(' | ');
      const rows = (obj.rows || []).map((r) => r.join(' | ')).join('\n');
      return `[Table Object "${obj.title}" (${obj.id})]:\n${hdr}\n${rows}`;
    }
    return `[Object "${obj.title}" (${obj.id})]`;
  }

  // ==========================================================================
  // 7. Real Assimilis Chat Inside AI Brain Objects
  // ==========================================================================
  async function ensureAiBrainSession(aiObj) {
    if (aiObj.sessionId) return aiObj.sessionId;
    const data = await assimilisApi('/api/session/new', { worktree: false });
    const sess = data && data.session;
    if (!sess || !sess.session_id) throw new Error('Could not create Assimilis session');
    aiObj.sessionId = sess.session_id;
    if (sess.model) aiObj.modelLabel = sess.model;
    try {
      await assimilisApi('/api/session/rename', {
        session_id: aiObj.sessionId,
        title: '🧠 ' + (aiObj.title || 'AI Brain — Object World')
      });
    } catch (_) {}
    saveWorld();
    return aiObj.sessionId;
  }

  async function sendAiBrainMessage(objId, rawText) {
    const aiObj = getObject(objId);
    if (!aiObj || aiObj.type !== 'ai') return;
    const inputEl = document.getElementById('ai-input-' + objId);
    const userText = (rawText !== undefined ? rawText : (inputEl ? inputEl.value : '')).trim();
    if (!userText || aiObj.busy) return;
    if (inputEl) inputEl.value = '';
    aiObj.draft = '';

    // Gather wired objects context
    const upstream = getUpstreamObjects(aiObj.id);
    const contextSummaries = upstream.map(summarizeObjectForAi).filter(Boolean);
    const fullOutgoingPrompt = contextSummaries.length
      ? `[Assimilis Object World — Wired Context (${contextSummaries.length} connected object${contextSummaries.length === 1 ? '' : 's'})]\n` +
        contextSummaries.join('\n\n') +
        `\n[/Assimilis Object World — Wired Context]\n\nUser message:\n` + userText
      : userText;

    aiObj.messages.push({ role: 'user', content: userText, ts: Date.now() });
    const assistantMsg = { role: 'assistant', content: '', tools: [], streaming: true, ts: Date.now() };
    aiObj.messages.push(assistantMsg);
    aiObj.busy = true;
    aiObj.pendingApproval = null;
    updateAiBrainDom(aiObj);
    saveWorld();

    try {
      const sid = await ensureAiBrainSession(aiObj);
      const startRes = await assimilisApi('/api/chat/start', {
        session_id: sid,
        message: fullOutgoingPrompt,
        goal_continuation_id: ''
      });
      const streamId = startRes && startRes.stream_id;
      if (!streamId) throw new Error('No stream_id returned from /api/chat/start');

      attachAiBrainStream(aiObj, streamId, assistantMsg);
    } catch (err) {
      // If backend is unreachable (offline or static file preview) or returns an error:
      const isNetworkOrOffline = !err.status || err.status >= 500;
      if (isNetworkOrOffline && contextSummaries.length) {
        assistantMsg.content =
          `**[Offline Local Assistant — Assimilis Server Unreachable (${err.message})]**\n\n` +
          `I inspected your **${contextSummaries.length} wired object(s)** locally:\n\n` +
          contextSummaries.map((s) => '- ' + s.replace(/\n/g, '\n  ')).join('\n') +
          `\n\n> Connect to the live Assimilis server to run full agent tools and model reasoning on this session.`;
      } else {
        assistantMsg.content = `**Connection notice:** Could not reach Assimilis chat backend (${err.message}). Make sure you are signed in to Assimilis WebUI.`;
        assistantMsg.error = true;
      }
      assistantMsg.streaming = false;
      aiObj.busy = false;
      updateAiBrainDom(aiObj);
      saveWorld();
    }
  }

  function attachAiBrainStream(aiObj, streamId, assistantMsg) {
    const existing = activeStreams.get(aiObj.id);
    if (existing && existing.source) {
      try { existing.source.close(); } catch (_) {}
    }
    const streamUrl = apiRoot() + 'api/chat/stream?stream_id=' + encodeURIComponent(streamId);
    const source = new EventSource(streamUrl, { withCredentials: true });
    activeStreams.set(aiObj.id, { source, streamId });

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      assistantMsg.streaming = false;
      aiObj.busy = false;
      aiObj.pendingApproval = null;
      activeStreams.delete(aiObj.id);
      try { source.close(); } catch (_) {}
      updateAiBrainDom(aiObj);
      saveWorld();
    };

    source.addEventListener('token', (e) => {
      if (settled) return;
      try {
        const d = JSON.parse(e.data);
        if (d && d.text) {
          assistantMsg.content += d.text;
          updateAiBrainDom(aiObj);
        }
      } catch (_) {}
    });

    source.addEventListener('interim_assistant', (e) => {
      if (settled) return;
      try {
        const d = JSON.parse(e.data);
        if (d && d.text && !d.already_streamed) {
          assistantMsg.content += (assistantMsg.content ? '\n\n' : '') + d.text;
          updateAiBrainDom(aiObj);
        }
      } catch (_) {}
    });

    source.addEventListener('tool', (e) => {
      if (settled) return;
      try {
        const d = JSON.parse(e.data);
        if (d && d.name) {
          assistantMsg.tools = assistantMsg.tools || [];
          assistantMsg.tools.push({ id: d.id || d.tid || uid('t'), name: d.name, done: false });
          updateAiBrainDom(aiObj);
        }
      } catch (_) {}
    });

    source.addEventListener('tool_complete', (e) => {
      if (settled) return;
      try {
        const d = JSON.parse(e.data);
        const tools = assistantMsg.tools || [];
        const match = tools.find((t) => (d.id && t.id === d.id) || (d.tid && t.id === d.tid) || (!t.done && t.name === d.name));
        if (match) match.done = true;
        updateAiBrainDom(aiObj);
      } catch (_) {}
    });

    source.addEventListener('approval', (e) => {
      if (settled) return;
      try {
        const d = JSON.parse(e.data);
        aiObj.pendingApproval = d;
        updateAiBrainDom(aiObj);
      } catch (_) {}
    });

    source.addEventListener('done', (e) => {
      try {
        const d = JSON.parse(e.data || '{}');
        if (!assistantMsg.content && d.session && Array.isArray(d.session.messages)) {
          const lastAsst = [...d.session.messages].reverse().find((m) => m && m.role === 'assistant');
          if (lastAsst && typeof lastAsst.content === 'string') {
            assistantMsg.content = lastAsst.content;
          }
        }
      } catch (_) {}
      finish();
    });

    source.addEventListener('cancel', () => {
      if (!assistantMsg.content) assistantMsg.content = '*(Cancelled)*';
      finish();
    });

    source.addEventListener('error', (e) => {
      if (settled) return;
      if (e && typeof e.data === 'string' && e.data) {
        try {
          const d = JSON.parse(e.data);
          if (d && d.error) assistantMsg.content += (assistantMsg.content ? '\n\n' : '') + '**Error:** ' + d.error;
        } catch (_) {}
      }
      finish();
    });
  }

  async function stopAiBrainStream(objId) {
    const aiObj = getObject(objId);
    const entry = activeStreams.get(objId);
    if (entry && entry.streamId) {
      try {
        await assimilisApi('/api/chat/cancel?stream_id=' + encodeURIComponent(entry.streamId), undefined, 'GET');
      } catch (_) {}
      try { entry.source.close(); } catch (_) {}
      activeStreams.delete(objId);
    }
    if (aiObj) {
      aiObj.busy = false;
      const last = aiObj.messages[aiObj.messages.length - 1];
      if (last && last.streaming) last.streaming = false;
      updateAiBrainDom(aiObj);
      saveWorld();
    }
  }

  async function respondAiBrainApproval(objId, choice) {
    const aiObj = getObject(objId);
    if (!aiObj || !aiObj.pendingApproval || !aiObj.sessionId) return;
    const ap = aiObj.pendingApproval;
    try {
      await assimilisApi('/api/approval/respond', {
        session_id: aiObj.sessionId,
        choice,
        approval_id: ap.approval_id || '',
        run_id: ap.run_id || '',
        mirror_token: ap.mirror_token || ''
      });
      aiObj.pendingApproval = null;
      updateAiBrainDom(aiObj);
    } catch (e) {
      toast('Approval response failed: ' + e.message);
    }
  }

  function renderSimpleMarkdown(md) {
    const esc = (s) => String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    let text = String(md || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const codeBlocks = [];
    text = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push(`<pre><code class="lang-${esc(lang)}">${esc(code)}</code></pre>`);
      return `@@CODE_${idx}@@`;
    });
    text = esc(text);
    text = text.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
    const paras = text.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`);
    let out = paras.join('');
    codeBlocks.forEach((block, i) => {
      out = out.replace(`@@CODE_${i}@@`, block);
    });
    return out || '<p></p>';
  }

  // ==========================================================================
  // 8. DOM Rendering — Sidebar, Wires, Ink, and Object Windows
  // ==========================================================================
  function escHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyWorldTransform() {
    const plane = document.getElementById('worldPlane');
    const zoomLbl = document.getElementById('zoomLabel');
    const vp = document.getElementById('worldViewport');
    if (plane) {
      plane.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    }
    if (zoomLbl) {
      zoomLbl.textContent = Math.round(state.zoom * 100) + '%';
    }
    if (vp) {
      const step = Math.max(12, Math.round(24 * state.zoom));
      vp.style.backgroundSize = `${step}px ${step}px`;
      vp.style.backgroundPosition = `${Math.round(state.panX)}px ${Math.round(state.panY)}px`;
    }
  }

  function renderSidebar() {
    const tree = document.getElementById('sidebarTree');
    const stats = document.getElementById('sidebarStats');
    const sb = document.getElementById('worldSidebar');
    const vp = document.getElementById('worldViewport');
    const backdrop = document.getElementById('sidebarBackdrop');
    const nameInp = document.getElementById('worldNameInput');

    if (nameInp && document.activeElement !== nameInp) {
      nameInp.value = state.worldName || 'Assimilis Object World';
    }
    document.documentElement.style.setProperty('--sidebar-w', (state.sidebarWidth || 260) + 'px');

    if (sb) sb.classList.toggle('closed', !state.sidebarOpen);
    if (vp) vp.classList.toggle('sidebar-closed', !state.sidebarOpen);
    if (backdrop) {
      backdrop.classList.toggle('hidden', !(state.sidebarOpen && window.innerWidth <= 1024));
    }

    if (stats) {
      stats.textContent = `${state.objects.length} object${state.objects.length === 1 ? '' : 's'} · ${state.wires.length} wire${state.wires.length === 1 ? '' : 's'}`;
    }
    if (!tree) return;

    tree.innerHTML = state.groups.map((g) => {
      const objs = state.objects.filter((o) => o.groupId === g.id);
      return `
        <div class="aw-group">
          <div class="aw-group-head" onclick="AssimilisWorld.toggleGroup('${g.id}')">
            <span>${g.open ? '▾' : '▸'}</span>
            <span class="aw-group-dot" style="background:${escHtml(g.color)}"></span>
            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(g.name)}</span>
            <span class="aw-group-count">${objs.length}</span>
            <span class="aw-group-actions" onclick="event.stopPropagation()">
              <button title="Rename Group" onclick="AssimilisWorld.renameGroup('${g.id}')">✎</button>
            </span>
          </div>
          ${g.open ? objs.map((o) => {
            const meta = TYPE_META[o.type] || TYPE_META.note;
            return `
              <div class="aw-obj-item ${o.id === selectedObjId ? 'selected' : ''}" onclick="AssimilisWorld.focusObject('${o.id}')">
                <span>${meta.icon}</span>
                <span style="flex:1;overflow:hidden;text-overflow:ellipsis;">${escHtml(o.title)}</span>
                <span style="font-size:0.78em;color:var(--dim)">${o.collapsed ? '▸' : ''}</span>
              </div>
            `;
          }).join('') : ''}
        </div>
      `;
    }).join('');
  }

  function getPortCoords(obj, side) {
    const w = obj.w || 400;
    const x = side === 'out' ? obj.x + w : obj.x;
    const y = obj.y + 21;
    return { x, y };
  }

  function bezierPath(x1, y1, x2, y2) {
    const dx = Math.max(60, Math.abs(x2 - x1) * 0.45);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }

  function renderWires(draftWire) {
    const svg = document.getElementById('worldWiresSvg');
    if (!svg) return;
    const parts = [];
    state.wires.forEach((w) => {
      const fromObj = getObject(w.from);
      const toObj = getObject(w.to);
      if (!fromObj || !toObj) return;
      const p1 = getPortCoords(fromObj, 'out');
      const p2 = getPortCoords(toObj, 'in');
      const d = bezierPath(p1.x, p1.y, p2.x, p2.y);
      parts.push(`
        <g onclick="AssimilisWorld.deleteWire('${w.id}')">
          <path class="aw-wire-hit" d="${d}"></path>
          <path class="aw-wire" d="${d}">
            <title>Click to disconnect ${escHtml(fromObj.title)} ➔ ${escHtml(toObj.title)}</title>
          </path>
        </g>
      `);
    });
    if (draftWire) {
      const d = bezierPath(draftWire.x1, draftWire.y1, draftWire.x2, draftWire.y2);
      parts.push(`<path class="aw-wire draft" d="${d}"></path>`);
    }
    svg.innerHTML = parts.join('');
  }

  function renderInk() {
    const svg = document.getElementById('worldInkSvg');
    if (!svg) return;
    svg.innerHTML = (state.ink || []).map((st) =>
      `<path d="${escHtml(st.d)}" stroke="${escHtml(st.color)}" stroke-width="${Number(st.width) || 3}"></path>`
    ).join('');
  }

  function renderEmptyState() {
    const empty = document.getElementById('worldEmptyState');
    if (empty) empty.classList.toggle('hidden', state.objects.length > 0);
  }

  function renderAllObjects() {
    const layer = document.getElementById('worldObjectsLayer');
    if (!layer) return;
    layer.innerHTML = '';
    state.objects.forEach((obj) => {
      const el = buildObjectElement(obj);
      layer.appendChild(el);
      afterObjectMount(obj);
    });
    renderWires();
    renderSidebar();
    renderEmptyState();
  }

  function buildObjectElement(obj) {
    const meta = TYPE_META[obj.type] || TYPE_META.note;
    const grp = state.groups.find((g) => g.id === obj.groupId) || DEFAULT_GROUPS[0];
    const el = document.createElement('section');
    el.className = 'obj' +
      (obj.id === selectedObjId ? ' selected' : '') +
      (obj.collapsed ? ' collapsed' : '') +
      (obj.id === maximizedObjId ? ' maximized' : '');
    el.id = 'dom-' + obj.id;
    el.dataset.objId = obj.id;
    el.style.left = obj.x + 'px';
    el.style.top = obj.y + 'px';
    el.style.width = obj.w + 'px';
    el.style.height = obj.h + 'px';
    el.style.zIndex = String(obj.z || 20);

    el.innerHTML = `
      <div class="obj-port in" data-port="in" data-obj="${obj.id}" title="IN Port — Drop wire here to pipe live data into ${escHtml(obj.title)}"></div>
      <div class="obj-port out" data-port="out" data-obj="${obj.id}" title="OUT Port — Drag from here to wire ${escHtml(obj.title)} into another object"></div>
      <header class="obj-head" data-drag="${obj.id}" ondblclick="AssimilisWorld.toggleCollapse('${obj.id}')">
        <span class="obj-group-tag" style="background:${escHtml(grp.color)}" title="Group: ${escHtml(grp.name)}"></span>
        <span class="obj-type-ico">${meta.icon}</span>
        <span class="obj-title" title="Double-click title bar to collapse/expand, or click ✎ to rename">${escHtml(obj.title)}</span>
        <button class="obj-head-btn" title="Rename Object" onclick="event.stopPropagation();AssimilisWorld.renameObject('${obj.id}')">✎</button>
        <button class="obj-head-btn" title="${obj.collapsed ? 'Expand Object' : 'Collapse Object'}" onclick="event.stopPropagation();AssimilisWorld.toggleCollapse('${obj.id}')">${obj.collapsed ? '▸' : '▾'}</button>
        <button class="obj-head-btn" title="${obj.id === maximizedObjId ? 'Restore Window Size' : 'Maximize Object'}" onclick="event.stopPropagation();AssimilisWorld.toggleMaximize('${obj.id}')">${obj.id === maximizedObjId ? '❐' : '⛶'}</button>
        <button class="obj-head-btn" title="Delete Object" onclick="event.stopPropagation();AssimilisWorld.deleteObject('${obj.id}')">✕</button>
      </header>
      <div class="obj-body" id="body-${obj.id}">
        ${buildObjectBodyHtml(obj)}
      </div>
      <div class="obj-edge-r" data-resize="e" data-obj="${obj.id}"></div>
      <div class="obj-edge-b" data-resize="s" data-obj="${obj.id}"></div>
      <div class="obj-resize" data-resize="se" data-obj="${obj.id}" title="Drag to reshape object window"></div>
    `;

    el.addEventListener('pointerdown', () => focusObjectZ(obj.id));
    return el;
  }

  function buildObjectBodyHtml(obj) {
    switch (obj.type) {
      case 'ai':      return buildAiBodyHtml(obj);
      case 'note':    return buildNoteBodyHtml(obj);
      case 'graph':   return buildGraphBodyHtml(obj);
      case 'circuit': return buildCircuitBodyHtml(obj);
      case 'math':    return buildMathBodyHtml(obj);
      case 'code':    return buildCodeBodyHtml(obj);
      case 'table':   return buildTableBodyHtml(obj);
      default:        return `<div class="o-pad">Unknown object type</div>`;
    }
  }

  // ---- 8.1 AI Brain (Real Assimilis Chat) ----
  function buildAiBodyHtml(obj) {
    const upstream = getUpstreamObjects(obj.id);
    const chips = upstream.length
      ? upstream.map((u) => `<span class="o-chip">🔗 ${escHtml(u.title)}</span>`).join('')
      : `<span class="o-muted">Wire any object's ● OUT port to ● IN to auto-attach live context</span>`;

    return `
      <div class="o-toolbar">
        <span class="o-chip" id="ai-sess-${obj.id}" title="Session ID">${obj.sessionId ? '🟢 ' + escHtml(obj.sessionId.slice(0, 14)) : '🟢 Assimilis Agent'}</span>
        <div class="aw-spacer"></div>
        <button class="o-btn" onclick="AssimilisWorld.newAiSession('${obj.id}')" title="Start Fresh Assimilis Chat Session">＋ New Chat</button>
        <button class="o-btn" onclick="AssimilisWorld.openInMainChat('${obj.id}')" title="Open this conversation in main Assimilis Chat">↗ Main Chat</button>
      </div>
      <div class="ai-ctx" id="ai-ctx-${obj.id}">${chips}</div>
      <div class="ai-log" id="ai-log-${obj.id}"></div>
      <div class="ai-compose">
        <textarea id="ai-input-${obj.id}" rows="1" placeholder="Talk naturally to Assimilis (wired objects are attached automatically)…"
          oninput="AssimilisWorld.onAiDraft('${obj.id}', this)"
          onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();AssimilisWorld.sendAi('${obj.id}');}"></textarea>
        ${obj.busy
          ? `<button class="stop" onclick="AssimilisWorld.stopAi('${obj.id}')" title="Stop Generation">⏹</button>`
          : `<button onclick="AssimilisWorld.sendAi('${obj.id}')" title="Send Message">Send ↵</button>`}
      </div>
    `;
  }

  function updateAiBrainDom(aiObj) {
    const sessEl = document.getElementById('ai-sess-' + aiObj.id);
    if (sessEl) {
      sessEl.textContent = aiObj.sessionId ? '🟢 ' + aiObj.sessionId.slice(0, 14) : '🟢 Assimilis Agent';
    }
    const ctxEl = document.getElementById('ai-ctx-' + aiObj.id);
    if (ctxEl) {
      const upstream = getUpstreamObjects(aiObj.id);
      ctxEl.innerHTML = upstream.length
        ? upstream.map((u) => `<span class="o-chip">🔗 ${escHtml(u.title)}</span>`).join('')
        : `<span class="o-muted">Wire any object's ● OUT port to ● IN to auto-attach live context</span>`;
    }
    const logEl = document.getElementById('ai-log-' + aiObj.id);
    if (!logEl) return;

    if (!aiObj.messages || !aiObj.messages.length) {
      logEl.innerHTML = `
        <div class="o-muted" style="padding:12px;border:1px dashed var(--line2);border-radius:10px;line-height:1.55;">
          <strong>🧠 Assimilis AI Brain Chat</strong><br>
          Ask anything or wire <strong>Note</strong>, <strong>Graph</strong>, <strong>Logic Circuit</strong>, <strong>Math</strong>, <strong>Code</strong>, or <strong>Table</strong> objects into this brain's left port (<code>● IN</code>). Every message you send uses your live Assimilis agent session and tools.
        </div>
      `;
    } else {
      const html = [];
      aiObj.messages.forEach((m, idx) => {
        if (m.role === 'user') {
          html.push(`<div class="ai-msg user">${escHtml(m.content)}</div>`);
        } else {
          if (Array.isArray(m.tools) && m.tools.length) {
            m.tools.forEach((t) => {
              html.push(`<div class="ai-tool">${t.done ? '✓' : '⚙'} tool: ${escHtml(t.name)}</div>`);
            });
          }
          const body = m.content
            ? renderSimpleMarkdown(m.content)
            : (m.streaming ? '<span class="o-muted">Thinking…</span>' : '<span class="o-muted">(no text)</span>');
          html.push(`
            <div class="ai-msg assistant ${m.error ? 'error' : ''} ${m.streaming ? 'ai-typing' : ''}">
              ${body}
              ${!m.streaming && m.content ? `
                <div class="meta">
                  <button onclick="AssimilisWorld.spawnNoteFromAi('${aiObj.id}', ${idx})" title="Create a connected Note Object with this reply">📄 Spawn Note</button>
                </div>
              ` : ''}
            </div>
          `);
        }
      });
      if (aiObj.pendingApproval) {
        const ap = aiObj.pendingApproval;
        const cmd = ap.command || ap.description || ap.tool_name || JSON.stringify(ap);
        html.push(`
          <div class="ai-approval">
            <strong>⚠️ Tool Approval Requested</strong>
            <pre>${escHtml(cmd)}</pre>
            <div class="row">
              <button class="o-btn go" onclick="AssimilisWorld.approveAi('${aiObj.id}','once')">Allow Once</button>
              <button class="o-btn" onclick="AssimilisWorld.approveAi('${aiObj.id}','session')">Allow Session</button>
              <button class="o-btn" onclick="AssimilisWorld.approveAi('${aiObj.id}','deny')">Deny</button>
            </div>
          </div>
        `);
      }
      logEl.innerHTML = html.join('');
      logEl.scrollTop = logEl.scrollHeight;
    }

    // Update Send/Stop button in composer
    const compose = logEl.parentElement && logEl.parentElement.querySelector('.ai-compose');
    if (compose) {
      const btn = compose.querySelector('button');
      if (btn) {
        if (aiObj.busy) {
          btn.className = 'stop';
          btn.textContent = '⏹';
          btn.onclick = () => stopAiBrainStream(aiObj.id);
        } else {
          btn.className = '';
          btn.textContent = 'Send ↵';
          btn.onclick = () => sendAiBrainMessage(aiObj.id);
        }
      }
    }
  }

  // ---- 8.2 Note Object (Book > Section > Page + Per-Page Paper Setup) ----
  function buildNoteBodyHtml(obj) {
    const active = getNoteActivePage(obj);
    if (!active) return `<div class="o-pad">No page</div>`;
    const { book, section, page } = active;
    const setup = page.setup || { size: 'letter', orientation: 'portrait', surface: 'plain', margin: 36 };
    const spec = PAPER_SIZES[setup.size] || PAPER_SIZES.letter;
    const rawW = setup.orientation === 'landscape' ? spec.h : spec.w;
    const rawH = setup.orientation === 'landscape' ? spec.w : spec.h;
    const availW = Math.max(240, (obj.w || 540) - 48);
    const scale = Math.min(1, availW / rawW);

    return `
      <div class="o-toolbar">
        <select title="Book (Notebook)" onchange="AssimilisWorld.selectNoteBook('${obj.id}', this.value)">
          ${obj.books.map((b) => `<option value="${b.id}" ${b.id === book.id ? 'selected' : ''}>📕 ${escHtml(b.title)}</option>`).join('')}
        </select>
        <button class="o-btn" title="New Book" onclick="AssimilisWorld.addNoteBook('${obj.id}')">＋Book</button>
        <select title="Section" onchange="AssimilisWorld.selectNoteSection('${obj.id}', this.value)">
          ${(book.sections || []).map((s) => `<option value="${s.id}" ${s.id === section.id ? 'selected' : ''}>📂 ${escHtml(s.title)}</option>`).join('')}
        </select>
        <button class="o-btn" title="New Section" onclick="AssimilisWorld.addNoteSection('${obj.id}')">＋Sec</button>
        <select title="Page" onchange="AssimilisWorld.selectNotePage('${obj.id}', this.value)">
          ${(section.pages || []).map((p) => `<option value="${p.id}" ${p.id === page.id ? 'selected' : ''}>📄 ${escHtml(p.title)}</option>`).join('')}
        </select>
        <button class="o-btn" title="New Page" onclick="AssimilisWorld.addNotePage('${obj.id}')">＋Page</button>
        <button class="o-btn" title="Rename Current Page" onclick="AssimilisWorld.renameNotePage('${obj.id}')">✎</button>
        <div class="o-sep"></div>
        <button class="o-btn" onmousedown="event.preventDefault();AssimilisWorld.fmtNote('formatBlock','H1')" title="Heading 1">H1</button>
        <button class="o-btn" onmousedown="event.preventDefault();AssimilisWorld.fmtNote('formatBlock','H2')" title="Heading 2">H2</button>
        <button class="o-btn" onmousedown="event.preventDefault();AssimilisWorld.fmtNote('bold')" title="Bold"><b>B</b></button>
        <button class="o-btn" onmousedown="event.preventDefault();AssimilisWorld.fmtNote('italic')" title="Italic"><i>I</i></button>
        <button class="o-btn" onmousedown="event.preventDefault();AssimilisWorld.fmtNote('underline')" title="Underline"><u>U</u></button>
        <button class="o-btn" onmousedown="event.preventDefault();AssimilisWorld.fmtNote('insertUnorderedList')" title="Bullet List">• List</button>
        <button class="o-btn ${obj.showSetup ? 'on' : ''}" onclick="AssimilisWorld.toggleNoteSetup('${obj.id}')" title="Per-Page Paper Size &amp; Surface Setup">📐 ${escHtml(setup.size.toUpperCase())}</button>
      </div>
      ${obj.showSetup ? `
        <div class="note-setup">
          <label>Paper Size</label>
          <select onchange="AssimilisWorld.updateNoteSetup('${obj.id}','size',this.value)">
            ${Object.entries(PAPER_SIZES).map(([k, v]) => `<option value="${k}" ${setup.size === k ? 'selected' : ''}>${escHtml(v.label)}</option>`).join('')}
          </select>
          <label>Orientation</label>
          <select onchange="AssimilisWorld.updateNoteSetup('${obj.id}','orientation',this.value)">
            <option value="portrait" ${setup.orientation === 'portrait' ? 'selected' : ''}>Portrait</option>
            <option value="landscape" ${setup.orientation === 'landscape' ? 'selected' : ''}>Landscape</option>
          </select>
          <label>Surface</label>
          <select onchange="AssimilisWorld.updateNoteSetup('${obj.id}','surface',this.value)">
            ${['plain', 'ruled', 'grid', 'dots', 'blueprint', 'cartridge'].map((s) => `<option value="${s}" ${setup.surface === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
      ` : ''}
      <div class="note-desk">
        <div class="note-paper-wrap" style="width:${Math.round(rawW * scale)}px;height:${Math.round(rawH * scale)}px;">
          <div class="note-paper surface-${escHtml(setup.surface)}"
               style="width:${rawW}px;min-height:${rawH}px;padding:${Number(setup.margin) || 36}px;transform:scale(${scale.toFixed(4)});">
            <div class="note-editor" contenteditable="true" data-placeholder="Start writing on ${escHtml(spec.label)}…"
                 oninput="AssimilisWorld.onNoteInput('${obj.id}', this)">${page.content || ''}</div>
          </div>
        </div>
      </div>
    `;
  }

  // ---- 8.3 Algebraic Graph Plotter Object ----
  function buildGraphBodyHtml(obj) {
    const { pipedCurves } = collectPipedGraphData(obj);
    return `
      <div class="o-toolbar">
        <button class="o-btn go" onclick="AssimilisWorld.addGraphExpr('${obj.id}')">＋ f(x)</button>
        <span class="o-muted">Domain:</span>
        <input type="number" style="width:54px" value="${obj.xMin}" onchange="AssimilisWorld.setGraphRange('${obj.id}','xMin',this.value)" title="x min">
        <span>to</span>
        <input type="number" style="width:54px" value="${obj.xMax}" onchange="AssimilisWorld.setGraphRange('${obj.id}','xMax',this.value)" title="x max">
        <button class="o-btn" onclick="AssimilisWorld.resetGraphRange('${obj.id}')" title="Reset Axes">Reset</button>
      </div>
      <div class="graph-exprs" id="graph-exprs-${obj.id}">
        ${(obj.expressions || []).map((fn, idx) => `
          <div class="graph-expr">
            <span class="sw" style="background:${escHtml(fn.color || CURVE_COLORS[idx % CURVE_COLORS.length])}"></span>
            <span style="font-family:var(--mono);font-size:0.85em;color:var(--muted)">f${idx + 1}(x)=</span>
            <input type="text" value="${escHtml(fn.expr)}" placeholder="e.g. x^3 - 3*x, sin(x)*2"
              oninput="AssimilisWorld.updateGraphExpr('${obj.id}','${fn.id}',this.value)">
            <button class="o-btn" onclick="AssimilisWorld.removeGraphExpr('${obj.id}','${fn.id}')" title="Remove curve">✕</button>
          </div>
        `).join('')}
        ${pipedCurves.map((p) => `
          <div class="graph-expr piped">
            <span class="sw" style="background:${escHtml(p.color)}"></span>
            <span style="font-family:var(--mono);font-size:0.82em;color:var(--cyan)">⚡ ${escHtml(p.source)}:</span>
            <input type="text" value="${escHtml(p.expr)}" readonly>
          </div>
        `).join('')}
      </div>
      <div class="graph-wrap">
        <canvas id="graph-canvas-${obj.id}"></canvas>
        <div class="graph-readout" id="graph-readout-${obj.id}">Hover to inspect (x, y)</div>
      </div>
      <div class="o-foot" id="graph-roots-${obj.id}"></div>
    `;
  }

  function drawGraphCanvas(obj) {
    const canvas = document.getElementById('graph-canvas-' + obj.id);
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(160, Math.floor(rect.width));
    const h = Math.max(110, Math.floor(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const xMin = Number(obj.xMin ?? -8);
    const xMax = Number(obj.xMax ?? 8);
    const yMin = Number(obj.yMin ?? -6);
    const yMax = Number(obj.yMax ?? 6);
    const toPxX = (x) => ((x - xMin) / (xMax - xMin)) * w;
    const toPxY = (y) => h - ((y - yMin) / (yMax - yMin)) * h;
    const toWorldX = (px) => xMin + (px / w) * (xMax - xMin);

    ctx.clearRect(0, 0, w, h);

    // Grid lines
    ctx.strokeStyle = 'rgba(150, 150, 175, 0.14)';
    ctx.lineWidth = 1;
    const xStep = Math.max(1, Math.round((xMax - xMin) / 8));
    const yStep = Math.max(1, Math.round((yMax - yMin) / 6));
    for (let gx = Math.ceil(xMin); gx <= Math.floor(xMax); gx += xStep) {
      const px = toPxX(gx);
      ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
    }
    for (let gy = Math.ceil(yMin); gy <= Math.floor(yMax); gy += yStep) {
      const py = toPxY(gy);
      ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.4;
    if (xMin <= 0 && xMax >= 0) {
      const x0 = toPxX(0);
      ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0, h); ctx.stroke();
    }
    if (yMin <= 0 && yMax >= 0) {
      const y0 = toPxY(0);
      ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(w, y0); ctx.stroke();
    }

    const { pipedCurves, scatterPoints } = collectPipedGraphData(obj);
    const allCurves = [
      ...(obj.expressions || []).map((e, i) => ({ expr: e.expr, color: e.color || CURVE_COLORS[i % CURVE_COLORS.length] })),
      ...pipedCurves
    ];

    const rootSummaries = [];
    allCurves.forEach((c) => {
      if (!c.expr || !c.expr.trim()) return;
      ctx.strokeStyle = c.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      let penDown = false;
      for (let px = 0; px <= w; px += 2) {
        const x = toWorldX(px);
        const y = evalMathExpr(c.expr, x);
        if (Number.isFinite(y) && y >= yMin - (yMax - yMin) && y <= yMax + (yMax - yMin)) {
          const py = toPxY(y);
          if (!penDown) { ctx.moveTo(px, py); penDown = true; }
          else ctx.lineTo(px, py);
        } else {
          penDown = false;
        }
      }
      ctx.stroke();

      // Plot roots (y=0)
      const roots = findRootsInRange(c.expr, xMin, xMax);
      if (roots.length) {
        rootSummaries.push(`${c.expr}: x ≈ ${roots.map((r) => r.toFixed(2)).join(', ')}`);
        roots.forEach((r) => {
          const rx = toPxX(r);
          const ry = toPxY(0);
          ctx.fillStyle = c.color;
          ctx.beginPath();
          ctx.arc(rx, ry, 4, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    });

    // Plot piped table scatter points
    scatterPoints.forEach((pt) => {
      const px = toPxX(pt.x);
      const py = toPxY(pt.y);
      ctx.fillStyle = '#2ecc71';
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    const rootsEl = document.getElementById('graph-roots-' + obj.id);
    if (rootsEl) {
      rootsEl.textContent = rootSummaries.length
        ? 'Roots (y=0): ' + rootSummaries.join('  |  ')
        : 'Roots (y=0): none in current domain';
    }

    // Hover readout binding
    if (!canvas.dataset.bound) {
      canvas.dataset.bound = '1';
      canvas.addEventListener('pointermove', (e) => {
        const r = canvas.getBoundingClientRect();
        const x = obj.xMin + ((e.clientX - r.left) / r.width) * (obj.xMax - obj.xMin);
        const y = obj.yMax - ((e.clientY - r.top) / r.height) * (obj.yMax - obj.yMin);
        const ro = document.getElementById('graph-readout-' + obj.id);
        if (ro) ro.textContent = `x = ${x.toFixed(2)}, y = ${y.toFixed(2)}`;
      });
    }
  }

  // ---- 8.4 Digital Logic Circuit Simulator Object ----
  function buildCircuitBodyHtml(obj) {
    simulateCircuit(obj);
    const sources = [
      ...(obj.inputs || []).map((i) => ({ id: i.id, label: i.label })),
      ...(obj.gates || []).map((g) => ({ id: g.id, label: g.id + ' (' + g.op + ')' }))
    ];
    return `
      <div class="o-toolbar">
        <button class="o-btn" onclick="AssimilisWorld.addCircuitInput('${obj.id}')">＋ Input</button>
        <button class="o-btn go" onclick="AssimilisWorld.addCircuitGate('${obj.id}')">＋ Gate</button>
        <button class="o-btn" onclick="AssimilisWorld.addCircuitProbe('${obj.id}')">＋ Probe</button>
        <div class="aw-spacer"></div>
        <button class="o-btn ${obj.showTruthTable ? 'on' : ''}" onclick="AssimilisWorld.toggleTruthTable('${obj.id}')">📋 Truth Table</button>
      </div>
      <div class="o-scroll circ">
        <div class="o-label">Input Switches (Click 0/1 to toggle &amp; propagate)</div>
        <div class="circ-row">
          ${(obj.inputs || []).map((inp) => `
            <div class="circ-switch">
              <span>${escHtml(inp.label)}</span>
              <button class="bit ${inp.val ? 'on' : ''}" onclick="AssimilisWorld.toggleCircuitInput('${obj.id}','${inp.id}')">${inp.val ? 1 : 0}</button>
              <button class="circ-x" onclick="AssimilisWorld.removeCircuitItem('${obj.id}','inputs','${inp.id}')" title="Remove Input">✕</button>
            </div>
          `).join('')}
        </div>

        <div class="o-label">Interconnected Logic Gates</div>
        <div class="circ-row">
          ${(obj.gates || []).map((g) => `
            <div class="circ-gate">
              <span class="gname">${escHtml(g.id)}</span>
              <select onchange="AssimilisWorld.updateCircuitGate('${obj.id}','${g.id}','op',this.value)">
                ${['AND', 'OR', 'XOR', 'NAND', 'NOR', 'NOT'].map((op) => `<option value="${op}" ${g.op === op ? 'selected' : ''}>${op}</option>`).join('')}
              </select>
              <select title="Input A source" onchange="AssimilisWorld.updateCircuitGate('${obj.id}','${g.id}','inA',this.value)">
                ${sources.filter((s) => s.id !== g.id).map((s) => `<option value="${s.id}" ${g.inA === s.id ? 'selected' : ''}>A←${escHtml(s.id)}</option>`).join('')}
              </select>
              ${g.op !== 'NOT' ? `
                <select title="Input B source" onchange="AssimilisWorld.updateCircuitGate('${obj.id}','${g.id}','inB',this.value)">
                  ${sources.filter((s) => s.id !== g.id).map((s) => `<option value="${s.id}" ${g.inB === s.id ? 'selected' : ''}>B←${escHtml(s.id)}</option>`).join('')}
                </select>
              ` : ''}
              <span class="o-chip gout ${g.out ? 'bit on' : ''}" style="min-width:28px;justify-content:center;font-family:var(--mono);font-weight:700;">${g.out ? 1 : 0}</span>
              <button class="circ-x" onclick="AssimilisWorld.removeCircuitItem('${obj.id}','gates','${g.id}')" title="Remove Gate">✕</button>
            </div>
          `).join('')}
        </div>

        <div class="o-label">Output Probes</div>
        <div class="circ-row">
          ${(obj.probes || []).map((p) => `
            <div class="circ-probe">
              <strong>${escHtml(p.label)}</strong>
              <select onchange="AssimilisWorld.updateCircuitProbe('${obj.id}','${p.id}',this.value)">
                ${sources.map((s) => `<option value="${s.id}" ${p.src === s.id ? 'selected' : ''}>←${escHtml(s.id)}</option>`).join('')}
              </select>
              <span class="bit ${p.val ? 'on' : ''}" style="display:grid;place-items:center;">${p.val ? 1 : 0}</span>
              <button class="circ-x" onclick="AssimilisWorld.removeCircuitItem('${obj.id}','probes','${p.id}')" title="Remove Probe">✕</button>
            </div>
          `).join('')}
        </div>

        ${obj.showTruthTable ? buildTruthTableHtml(obj) : ''}
      </div>
    `;
  }

  function buildTruthTableHtml(obj) {
    const ins = (obj.inputs || []).slice(0, 5);
    const probes = obj.probes || [];
    if (!ins.length) return '';
    const rows = 1 << ins.length;
    const curMask = ins.reduce((acc, inp, idx) => acc | ((inp.val ? 1 : 0) << (ins.length - 1 - idx)), 0);
    const bodyRows = [];
    for (let m = 0; m < rows; m++) {
      const override = {};
      ins.forEach((inp, idx) => {
        override[inp.id] = (m >> (ins.length - 1 - idx)) & 1;
      });
      const sig = simulateCircuit(obj, override);
      bodyRows.push(`
        <tr class="${m === curMask ? 'cur' : ''}">
          ${ins.map((inp) => `<td class="${override[inp.id] ? 'one' : ''}">${override[inp.id]}</td>`).join('')}
          ${probes.map((p) => `<td class="${sig[p.id] ? 'one' : ''}">${sig[p.id] ? 1 : 0}</td>`).join('')}
        </tr>
      `);
    }
    return `
      <div class="o-label">Truth Table (${rows} states)</div>
      <table class="tt">
        <thead>
          <tr>
            ${ins.map((i) => `<th>${escHtml(i.label)}</th>`).join('')}
            ${probes.map((p) => `<th>${escHtml(p.label)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>${bodyRows.join('')}</tbody>
      </table>
    `;
  }

  // ---- 8.5 Math Formula & Pipe Object ----
  function buildMathBodyHtml(obj) {
    const x = Number(obj.evalX ?? 2);
    const y = evalMathExpr(obj.expr, x);
    const dy = (evalMathExpr(obj.expr, x + 1e-5) - evalMathExpr(obj.expr, x - 1e-5)) / 2e-5;
    // Simpson's rule numerical integral from 0 to x
    let integral = 0;
    const n = 40;
    const h = x / n;
    for (let i = 0; i <= n; i++) {
      const xi = i * h;
      const yi = evalMathExpr(obj.expr, xi);
      const w = (i === 0 || i === n) ? 1 : (i % 2 === 1 ? 4 : 2);
      if (Number.isFinite(yi)) integral += w * yi;
    }
    integral *= h / 3;

    return `
      <div class="o-toolbar">
        <span style="font-family:var(--mono);color:var(--muted)">f(x) =</span>
        <input type="text" style="flex:1;font-family:var(--mono)" value="${escHtml(obj.expr)}"
          oninput="AssimilisWorld.updateMath('${obj.id}',this.value,null)">
        <span style="font-family:var(--mono);color:var(--muted)">x =</span>
        <input type="number" style="width:62px;font-family:var(--mono)" value="${x}" step="0.5"
          oninput="AssimilisWorld.updateMath('${obj.id}',null,this.value)">
      </div>
      <div class="math-render" id="math-katex-${obj.id}"></div>
      <div class="math-grid" id="math-vals-${obj.id}">
        <span>f(${x})</span><b>${Number.isFinite(y) ? y.toFixed(5) : 'undefined'}</b>
        <span>f'(${x})</span><b>${Number.isFinite(dy) ? dy.toFixed(5) : 'undefined'}</b>
        <span>∫₀ˣ f(t)dt</span><b>${Number.isFinite(integral) ? integral.toFixed(5) : 'undefined'}</b>
      </div>
    `;
  }

  function renderMathKatex(obj) {
    const el = document.getElementById('math-katex-' + obj.id);
    if (!el) return;
    const tex = 'f(x) = ' + String(obj.expr || '')
      .replace(/\*/g, ' \\cdot ')
      .replace(/sqrt\(([^)]+)\)/g, '\\sqrt{$1}')
      .replace(/pi\b/gi, '\\pi');
    if (window.katex) {
      try {
        window.katex.render(tex, el, { displayMode: true, throwOnError: false });
        return;
      } catch (_) {}
    }
    el.textContent = 'f(x) = ' + (obj.expr || '');
  }

  // ---- 8.6 Code / Python Pipe Object ----
  function buildCodeBodyHtml(obj) {
    return `
      <div class="o-toolbar">
        <span class="o-muted" style="font-family:var(--mono)">emit_expr ➔ Graph / AI</span>
        <div class="aw-spacer"></div>
        <button class="o-btn go" onclick="AssimilisWorld.runCode('${obj.id}')">▶ Run &amp; Pipe</button>
      </div>
      <textarea class="code-area" spellcheck="false"
        oninput="AssimilisWorld.onCodeEdit('${obj.id}',this.value)">${escHtml(obj.code)}</textarea>
      <div class="code-out" id="code-out-${obj.id}">${escHtml(obj.output || '')}</div>
    `;
  }

  // ---- 8.7 Data Table Object ----
  function buildTableBodyHtml(obj) {
    const headers = obj.headers || ['x', 'y', 'Label'];
    const rows = obj.rows || [];
    return `
      <div class="o-toolbar">
        <button class="o-btn" onclick="AssimilisWorld.addTableRow('${obj.id}')">＋ Row</button>
        <button class="o-btn" onclick="AssimilisWorld.addTableCol('${obj.id}')">＋ Col</button>
        <span class="o-muted">Cols 1–2 (x, y) plot on wired Graph</span>
      </div>
      <div class="o-scroll">
        <table class="tbl">
          <thead>
            <tr>
              <th class="rowh">#</th>
              ${headers.map((h, ci) => `
                <th><input type="text" value="${escHtml(h)}" oninput="AssimilisWorld.editTableHeader('${obj.id}',${ci},this.value)"></th>
              `).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.map((r, ri) => `
              <tr>
                <td class="rowh">${ri + 1}</td>
                ${headers.map((_, ci) => `
                  <td><input type="text" value="${escHtml(r[ci] ?? '')}" oninput="AssimilisWorld.editTableCell('${obj.id}',${ri},${ci},this.value)"></td>
                `).join('')}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function afterObjectMount(obj) {
    if (obj.collapsed) return;
    if (obj.type === 'ai') updateAiBrainDom(obj);
    if (obj.type === 'graph') requestAnimationFrame(() => drawGraphCanvas(obj));
    if (obj.type === 'math') renderMathKatex(obj);
  }

  function refreshObjectBody(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) {
      bodyEl.innerHTML = buildObjectBodyHtml(obj);
      afterObjectMount(obj);
    }
    propagateDownstreamFrom(obj.id);
  }

  function propagateDownstreamFrom(sourceId) {
    state.wires.forEach((w) => {
      if (w.from !== sourceId) return;
      const target = getObject(w.to);
      if (!target) return;
      if (target.type === 'graph') {
        const bodyEl = document.getElementById('body-' + target.id);
        if (bodyEl) {
          bodyEl.innerHTML = buildObjectBodyHtml(target);
          afterObjectMount(target);
        }
      } else if (target.type === 'ai') {
        updateAiBrainDom(target);
      } else if (target.type === 'circuit') {
        const bodyEl = document.getElementById('body-' + target.id);
        if (bodyEl) bodyEl.innerHTML = buildObjectBodyHtml(target);
      }
    });
  }

  function focusObjectZ(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    selectedObjId = objId;
    zCounter += 1;
    obj.z = zCounter;
    document.querySelectorAll('.obj').forEach((el) => {
      el.classList.toggle('selected', el.dataset.objId === objId);
      if (el.dataset.objId === objId) el.style.zIndex = String(obj.z);
    });
    document.querySelectorAll('.aw-obj-item').forEach((el) => {
      el.classList.toggle('selected', el.getAttribute('onclick')?.includes(objId));
    });
  }

  // ==========================================================================
  // 9. Pointer Interactions: Pan, Zoom, Drag Object, Reshape Object, Wire Ports, Ink
  // ==========================================================================
  function clientToWorld(cx, cy) {
    const vp = document.getElementById('worldViewport');
    const r = vp.getBoundingClientRect();
    return {
      x: (cx - r.left - state.panX) / state.zoom,
      y: (cy - r.top - state.panY) / state.zoom
    };
  }

  function bindCanvasInteractions() {
    const vp = document.getElementById('worldViewport');
    const inkCap = document.getElementById('worldInkCapture');
    const sbResizer = document.getElementById('sidebarResizer');

    // Sidebar width drag resizer
    if (sbResizer) {
      sbResizer.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        sbResizer.setPointerCapture(e.pointerId);
        const startX = e.clientX;
        const startW = state.sidebarWidth || 260;
        const onMove = (ev) => {
          state.sidebarWidth = Math.max(180, Math.min(520, startW + (ev.clientX - startX)));
          document.documentElement.style.setProperty('--sidebar-w', state.sidebarWidth + 'px');
        };
        const onUp = () => {
          sbResizer.removeEventListener('pointermove', onMove);
          sbResizer.removeEventListener('pointerup', onUp);
          saveWorld();
        };
        sbResizer.addEventListener('pointermove', onMove);
        sbResizer.addEventListener('pointerup', onUp);
      });
    }

    // Wheel zoom on viewport (unless scrolling inside an object body)
    vp.addEventListener('wheel', (e) => {
      if (e.target.closest('.o-scroll, .note-desk, .ai-log, .code-area, .graph-exprs')) {
        if (!e.ctrlKey && !e.metaKey) return;
      }
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const nextZoom = Math.max(0.25, Math.min(2.5, state.zoom * factor));
      const r = vp.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      state.panX = mx - ((mx - state.panX) / state.zoom) * nextZoom;
      state.panY = my - ((my - state.panY) / state.zoom) * nextZoom;
      state.zoom = nextZoom;
      applyWorldTransform();
      saveWorld();
    }, { passive: false });

    // Double-click blank canvas to spawn a Note object right under cursor
    vp.addEventListener('dblclick', (e) => {
      if (e.target !== vp && e.target.id !== 'worldPlane' && e.target.id !== 'worldWiresSvg') return;
      const pt = clientToWorld(e.clientX, e.clientY);
      AssimilisWorld.spawnObject('note', pt.x - 240, pt.y - 30);
    });

    // Delegated pointerdown for ports, object headers, resize handles, and canvas pan
    vp.addEventListener('pointerdown', (e) => {
      closeMenus();
      if (inkMode) return;

      // 1) Port wire drag
      const portEl = e.target.closest('.obj-port');
      if (portEl) {
        e.preventDefault();
        e.stopPropagation();
        startWireDrag(e, portEl.dataset.obj, portEl.dataset.port);
        return;
      }

      // 2) Resize handle drag
      const resizeEl = e.target.closest('[data-resize]');
      if (resizeEl) {
        e.preventDefault();
        e.stopPropagation();
        startObjectResize(e, resizeEl.dataset.obj, resizeEl.dataset.resize);
        return;
      }

      // 3) Object header drag
      const headEl = e.target.closest('[data-drag]');
      if (headEl && !e.target.closest('button')) {
        const objId = headEl.dataset.drag;
        if (objId === maximizedObjId) return;
        e.preventDefault();
        e.stopPropagation();
        startObjectDrag(e, objId);
        return;
      }

      // 4) Blank canvas pan
      if (!e.target.closest('.obj')) {
        e.preventDefault();
        startCanvasPan(e);
      }
    });

    // Vector ink capture
    if (inkCap) {
      inkCap.addEventListener('pointerdown', (e) => {
        if (!inkMode) return;
        e.preventDefault();
        e.stopPropagation();
        inkCap.setPointerCapture(e.pointerId);
        const p0 = clientToWorld(e.clientX, e.clientY);
        const pts = [p0];
        const stroke = { id: uid('ink'), color: inkColor, width: inkWidth, d: `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)}` };
        state.ink.push(stroke);
        renderInk();

        const onMove = (ev) => {
          ev.preventDefault();
          const p = clientToWorld(ev.clientX, ev.clientY);
          pts.push(p);
          if (pts.length === 2) {
            stroke.d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
          } else {
            let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
            for (let i = 1; i < pts.length - 1; i++) {
              const mx = 0.5 * (pts[i].x + pts[i + 1].x);
              const my = 0.5 * (pts[i].y + pts[i + 1].y);
              d += ` Q ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}, ${mx.toFixed(1)} ${my.toFixed(1)}`;
            }
            stroke.d = d;
          }
          renderInk();
        };
        const onUp = () => {
          inkCap.removeEventListener('pointermove', onMove);
          inkCap.removeEventListener('pointerup', onUp);
          saveWorld();
        };
        inkCap.addEventListener('pointermove', onMove);
        inkCap.addEventListener('pointerup', onUp);
      });
    }
  }

  function startCanvasPan(e) {
    const vp = document.getElementById('worldViewport');
    vp.classList.add('panning');
    const sx = e.clientX, sy = e.clientY;
    const px = state.panX, py = state.panY;
    const onMove = (ev) => {
      state.panX = px + (ev.clientX - sx);
      state.panY = py + (ev.clientY - sy);
      applyWorldTransform();
    };
    const onUp = () => {
      vp.classList.remove('panning');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      saveWorld();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startObjectDrag(e, objId) {
    const obj = getObject(objId);
    const el = document.getElementById('dom-' + objId);
    if (!obj || !el) return;
    focusObjectZ(objId);
    const sx = e.clientX, sy = e.clientY;
    const ox = obj.x, oy = obj.y;
    const onMove = (ev) => {
      obj.x = Math.round(ox + (ev.clientX - sx) / state.zoom);
      obj.y = Math.round(oy + (ev.clientY - sy) / state.zoom);
      el.style.left = obj.x + 'px';
      el.style.top = obj.y + 'px';
      renderWires();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      saveWorld();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startObjectResize(e, objId, dir) {
    const obj = getObject(objId);
    const el = document.getElementById('dom-' + objId);
    if (!obj || !el) return;
    focusObjectZ(objId);
    const sx = e.clientX, sy = e.clientY;
    const ow = obj.w || 400, oh = obj.h || 320;
    const onMove = (ev) => {
      if (dir.includes('e')) obj.w = Math.max(240, Math.round(ow + (ev.clientX - sx) / state.zoom));
      if (dir.includes('s')) obj.h = Math.max(160, Math.round(oh + (ev.clientY - sy) / state.zoom));
      el.style.width = obj.w + 'px';
      el.style.height = obj.h + 'px';
      if (obj.type === 'graph') drawGraphCanvas(obj);
      renderWires();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (obj.type === 'note') refreshObjectBody(obj.id);
      saveWorld();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startWireDrag(e, startObjId, startSide) {
    const startObj = getObject(startObjId);
    if (!startObj) return;
    const p0 = getPortCoords(startObj, startSide);
    const onMove = (ev) => {
      const p = clientToWorld(ev.clientX, ev.clientY);
      const draft = startSide === 'out'
        ? { x1: p0.x, y1: p0.y, x2: p.x, y2: p.y }
        : { x1: p.x, y1: p.y, x2: p0.x, y2: p0.y };
      renderWires(draft);
    };
    const onUp = (ev) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const targetPort = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.obj-port');
      const targetObjEl = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.obj');
      const endObjId = (targetPort && targetPort.dataset.obj) || (targetObjEl && targetObjEl.dataset.objId);
      if (endObjId && endObjId !== startObjId) {
        const fromId = startSide === 'out' ? startObjId : endObjId;
        const toId = startSide === 'out' ? endObjId : startObjId;
        connectObjects(fromId, toId);
      } else {
        renderWires();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function connectObjects(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    const exists = state.wires.some((w) => w.from === fromId && w.to === toId);
    if (!exists) {
      state.wires.push({ id: uid('conn'), from: fromId, to: toId });
      saveWorld();
      renderWires();
      renderSidebar();
      propagateDownstreamFrom(fromId);
      const a = getObject(fromId), b = getObject(toId);
      if (a && b) toast(`Wired ${a.title} ➔ ${b.title}`);
    } else {
      renderWires();
    }
  }

  // ==========================================================================
  // 10. Fixed Menus, Modals & Toast
  // ==========================================================================
  function closeMenus() {
    const host = document.getElementById('menuHost');
    if (host) host.innerHTML = '';
  }

  function openFixedMenu(anchorEl, itemsHtml) {
    const host = document.getElementById('menuHost');
    if (!host) return;
    if (host.innerHTML && host.dataset.anchor === anchorEl?.id) {
      host.innerHTML = '';
      host.dataset.anchor = '';
      return;
    }
    const r = anchorEl ? anchorEl.getBoundingClientRect() : { left: 16, bottom: 56 };
    const left = Math.max(8, Math.min(window.innerWidth - 250, r.left));
    const top = Math.max(54, r.bottom + 6);
    host.dataset.anchor = anchorEl?.id || 'menu';
    host.innerHTML = `<div class="aw-menu" style="left:${left}px;top:${top}px" onclick="event.stopPropagation()">${itemsHtml}</div>`;
  }

  function toast(msg) {
    const old = document.querySelector('.aw-toast');
    if (old) old.remove();
    const el = document.createElement('div');
    el.className = 'aw-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  function applyThemeAndSkin(theme, skin) {
    try {
      if (theme) localStorage.setItem('hermes-theme', theme);
      if (skin) localStorage.setItem('hermes-skin', skin);
      const t = (localStorage.getItem('hermes-theme') || 'dark').toLowerCase();
      const s = (localStorage.getItem('hermes-skin') || 'default').toLowerCase();
      const effT = t === 'system' ? (window.matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light') : t;
      document.documentElement.dataset.theme = effT;
      document.documentElement.classList.toggle('dark', effT === 'dark');
      if (s && s !== 'default') document.documentElement.dataset.skin = s;
      else delete document.documentElement.dataset.skin;
    } catch (_) {}
  }

  // ==========================================================================
  // 11. Public API (`window.AssimilisWorld` & `window.AssimilisNotes`)
  // ==========================================================================
  const API = {
    version: VERSION,
    getState: () => state,
    connectObjects,
    toast,
    showToast: toast,

    toggleSidebar(force) {
      state.sidebarOpen = typeof force === 'boolean' ? force : !state.sidebarOpen;
      renderSidebar();
      saveWorld();
    },

    renameWorld(name) {
      state.worldName = String(name || '').trim() || 'Assimilis Object World';
      saveWorld();
    },

    addGroup() {
      const name = prompt('New Object Group name:', 'Research Cluster');
      if (!name || !name.trim()) return;
      const palette = ['#ff1f3d', '#19d3f2', '#2ecc71', '#f5a524', '#c084fc', '#38bdf8'];
      state.groups.push({
        id: uid('grp'),
        name: name.trim(),
        color: palette[state.groups.length % palette.length],
        open: true
      });
      renderSidebar();
      saveWorld();
    },

    toggleGroup(grpId) {
      const g = state.groups.find((x) => x.id === grpId);
      if (g) { g.open = !g.open; renderSidebar(); saveWorld(); }
    },

    renameGroup(grpId) {
      const g = state.groups.find((x) => x.id === grpId);
      if (!g) return;
      const next = prompt('Rename Object Group:', g.name);
      if (next && next.trim()) { g.name = next.trim(); renderSidebar(); renderAllObjects(); saveWorld(); }
    },

    openSpawnMenu(ev) {
      if (ev) ev.stopPropagation();
      const btn = document.getElementById('spawnMenuBtn');
      openFixedMenu(btn, `
        <button onclick="AssimilisWorld.spawnObject('ai')"><span class="ico">🧠</span><div><strong>AI Brain (Assimilis Chat)</strong><span class="sub">Live Assimilis agent session wired to objects</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('note')"><span class="ico">📄</span><div><strong>Note Document</strong><span class="sub">Book &gt; Section &gt; Page + Letter to Cartridge setup</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('graph')"><span class="ico">📈</span><div><strong>Algebraic Graph Plotter</strong><span class="sub">Plot f(x) equations, roots &amp; piped data</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('circuit')"><span class="ico">⚡</span><div><strong>Logic Circuit Simulator</strong><span class="sub">Multi-gate switches, probes &amp; truth tables</span></div></button>
        <hr>
        <button onclick="AssimilisWorld.spawnObject('math')"><span class="ico">🧮</span><div><strong>Math Formula &amp; Pipe</strong><span class="sub">KaTeX + f(x), f'(x), ∫f(x)dx evaluator</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('code')"><span class="ico">🐍</span><div><strong>Code / Python Pipe</strong><span class="sub">Evaluate script &amp; emit functions downstream</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('table')"><span class="ico">📋</span><div><strong>Data Table</strong><span class="sub">Spreadsheet rows piped to Graph &amp; AI Brain</span></div></button>
      `);
    },

    openWorldMenu(ev) {
      if (ev) ev.stopPropagation();
      const btn = document.getElementById('worldMenuBtn');
      const curTheme = document.documentElement.dataset.theme || 'dark';
      const curSkin = document.documentElement.dataset.skin || 'default';
      openFixedMenu(btn, `
        <button onclick="AssimilisWorld.setAppearance('${curTheme === 'dark' ? 'light' : 'dark'}', null)">
          <span class="ico">${curTheme === 'dark' ? '☀️' : '🌙'}</span>
          <div><strong>Switch to ${curTheme === 'dark' ? 'Light Paper' : 'Dark'} Mode</strong><span class="sub">Current: ${curTheme}</span></div>
        </button>
        <button onclick="AssimilisWorld.cycleSkin()">
          <span class="ico">🎭</span>
          <div><strong>Cycle Color Skin (${escHtml(curSkin)})</strong><span class="sub">Default · Poseidon · Catppuccin · Graphite · Codex</span></div>
        </button>
        <hr>
        <button onclick="AssimilisWorld.exportWorldJson()"><span class="ico">💾</span><div><strong>Export World JSON</strong><span class="sub">Download full Object World snapshot</span></div></button>
        <button onclick="AssimilisWorld.clearWorldConfirm()"><span class="ico">🗑️</span><div><strong style="color:var(--accent2)">Clear World (Wipe Canvas)</strong><span class="sub">Remove all objects, wires &amp; ink</span></div></button>
      `);
    },

    setAppearance(theme, skin) {
      closeMenus();
      applyThemeAndSkin(theme, skin);
      state.objects.filter((o) => o.type === 'graph').forEach(drawGraphCanvas);
      toast('Appearance updated');
    },

    cycleSkin() {
      closeMenus();
      const skins = ['default', 'poseidon', 'catppuccin', 'graphite', 'codex', 'terracotta', 'neon'];
      const cur = document.documentElement.dataset.skin || 'default';
      const next = skins[(skins.indexOf(cur) + 1) % skins.length];
      applyThemeAndSkin(null, next);
      toast('Skin: ' + next);
    },

    spawnObject(type, customX, customY, extra) {
      closeMenus();
      const vp = document.getElementById('worldViewport');
      const r = vp.getBoundingClientRect();
      const n = state.objects.length;
      const defaultX = (r.width * 0.5 - state.panX) / state.zoom - 210 + (n % 5) * 34;
      const defaultY = (r.height * 0.45 - state.panY) / state.zoom - 180 + (n % 5) * 28;
      const obj = createObjectData(type, customX ?? defaultX, customY ?? defaultY, extra);
      state.objects.push(obj);
      selectedObjId = obj.id;
      const layer = document.getElementById('worldObjectsLayer');
      if (layer) {
        const el = buildObjectElement(obj);
        layer.appendChild(el);
        afterObjectMount(obj);
      }
      renderSidebar();
      renderEmptyState();
      saveWorld();
      return obj;
    },

    focusObject(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      focusObjectZ(objId);
      const vp = document.getElementById('worldViewport');
      const r = vp.getBoundingClientRect();
      state.panX = Math.round(r.width * 0.5 - (obj.x + (obj.w || 420) * 0.5) * state.zoom);
      state.panY = Math.round(r.height * 0.5 - (obj.y + (obj.h || 320) * 0.5) * state.zoom);
      applyWorldTransform();
      if (window.innerWidth <= 1024) this.toggleSidebar(false);
      saveWorld();
    },

    renameObject(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      const next = prompt('Rename Object:', obj.title);
      if (!next || !next.trim()) return;
      obj.title = next.trim();
      const titleEl = document.querySelector(`#dom-${obj.id} .obj-title`);
      if (titleEl) titleEl.textContent = obj.title;
      if (obj.type === 'ai' && obj.sessionId) {
        assimilisApi('/api/session/rename', { session_id: obj.sessionId, title: '🧠 ' + obj.title }).catch(() => {});
      }
      renderSidebar();
      saveWorld();
    },

    toggleCollapse(objId, force) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.collapsed = typeof force === 'boolean' ? force : !obj.collapsed;
      const el = document.getElementById('dom-' + obj.id);
      if (el) {
        el.classList.toggle('collapsed', obj.collapsed);
        const btns = el.querySelectorAll('.obj-head-btn');
        if (btns[1]) btns[1].textContent = obj.collapsed ? '▸' : '▾';
        if (!obj.collapsed) afterObjectMount(obj);
      }
      renderWires();
      renderSidebar();
      saveWorld();
    },

    toggleCollapseAll() {
      if (!state.objects.length) return;
      const anyExpanded = state.objects.some((o) => !o.collapsed);
      state.objects.forEach((o) => this.toggleCollapse(o.id, anyExpanded));
    },

    toggleMaximize(objId) {
      maximizedObjId = maximizedObjId === objId ? null : objId;
      renderAllObjects();
    },

    deleteObject(objId) {
      stopAiBrainStream(objId);
      state.objects = state.objects.filter((o) => o.id !== objId);
      state.wires = state.wires.filter((w) => w.from !== objId && w.to !== objId);
      if (selectedObjId === objId) selectedObjId = null;
      if (maximizedObjId === objId) maximizedObjId = null;
      const el = document.getElementById('dom-' + objId);
      if (el) el.remove();
      renderWires();
      renderSidebar();
      renderEmptyState();
      saveWorld();
    },

    deleteWire(wireId) {
      const w = state.wires.find((x) => x.id === wireId);
      state.wires = state.wires.filter((x) => x.id !== wireId);
      renderWires();
      renderSidebar();
      if (w) propagateDownstreamFrom(w.from);
      saveWorld();
    },

    // ---- AI Brain methods ----
    onAiDraft(objId, ta) {
      const obj = getObject(objId);
      if (obj) obj.draft = ta.value;
      ta.style.height = 'auto';
      ta.style.height = Math.min(140, ta.scrollHeight) + 'px';
    },
    sendAi(objId, text) { return sendAiBrainMessage(objId, text); },
    stopAi(objId) { return stopAiBrainStream(objId); },
    approveAi(objId, choice) { return respondAiBrainApproval(objId, choice); },
    async newAiSession(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      await stopAiBrainStream(objId);
      obj.sessionId = null;
      obj.messages = [];
      obj.pendingApproval = null;
      await ensureAiBrainSession(obj).catch(() => {});
      updateAiBrainDom(obj);
      saveWorld();
      toast('Started fresh Assimilis chat session');
    },
    async openInMainChat(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      try {
        const sid = await ensureAiBrainSession(obj);
        try { localStorage.setItem('hermes-webui-session', sid); } catch (_) {}
        window.open(apiRoot() + '?session=' + encodeURIComponent(sid), '_blank');
      } catch (_) {
        window.open(apiRoot(), '_blank');
      }
    },
    spawnNoteFromAi(objId, msgIdx) {
      const aiObj = getObject(objId);
      if (!aiObj || !aiObj.messages[msgIdx]) return;
      const msg = aiObj.messages[msgIdx];
      const noteObj = this.spawnObject('note', aiObj.x + aiObj.w + 70, aiObj.y, {
        title: 'Note from ' + aiObj.title,
        pageTitle: 'AI Brain Synthesis',
        content: renderSimpleMarkdown(msg.content)
      });
      connectObjects(aiObj.id, noteObj.id);
    },

    // ---- Note methods ----
    fmtNote(cmd, val) {
      document.execCommand(cmd, false, val || null);
    },
    onNoteInput(objId, editorEl) {
      const obj = getObject(objId);
      const active = getNoteActivePage(obj);
      if (!active) return;
      active.page.content = editorEl.innerHTML;
      saveWorld();
      propagateDownstreamFrom(obj.id);
    },
    selectNoteBook(objId, bookId) {
      const obj = getObject(objId);
      if (!obj) return;
      const b = obj.books.find((x) => x.id === bookId);
      if (!b) return;
      obj.activeBookId = b.id;
      const s = b.sections[0];
      obj.activeSecId = s ? s.id : null;
      obj.activePageId = (s && s.pages[0]) ? s.pages[0].id : null;
      refreshObjectBody(objId);
      saveWorld();
    },
    selectNoteSection(objId, secId) {
      const obj = getObject(objId);
      if (!obj) return;
      const b = obj.books.find((x) => x.id === obj.activeBookId) || obj.books[0];
      const s = b && b.sections.find((x) => x.id === secId);
      if (!s) return;
      obj.activeSecId = s.id;
      obj.activePageId = s.pages[0] ? s.pages[0].id : null;
      refreshObjectBody(objId);
      saveWorld();
    },
    selectNotePage(objId, pageId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.activePageId = pageId;
      refreshObjectBody(objId);
      saveWorld();
    },
    addNoteBook(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      const title = prompt('New Book (Notebook) title:', 'Notebook ' + (obj.books.length + 1));
      if (!title || !title.trim()) return;
      const bookId = uid('book'), secId = uid('sec'), pageId = uid('page');
      obj.books.push({
        id: bookId, title: title.trim(),
        sections: [{ id: secId, title: 'Section 1', pages: [{ id: pageId, title: 'Page 1', content: '<h2>Page 1</h2><p></p>', setup: { size: 'letter', orientation: 'portrait', surface: 'plain', margin: 36 } }] }]
      });
      obj.activeBookId = bookId; obj.activeSecId = secId; obj.activePageId = pageId;
      refreshObjectBody(objId);
      saveWorld();
    },
    addNoteSection(objId) {
      const obj = getObject(objId);
      const active = getNoteActivePage(obj);
      if (!active) return;
      const title = prompt('New Section title:', 'Section ' + (active.book.sections.length + 1));
      if (!title || !title.trim()) return;
      const secId = uid('sec'), pageId = uid('page');
      active.book.sections.push({
        id: secId, title: title.trim(),
        pages: [{ id: pageId, title: 'Page 1', content: '<h2>Page 1</h2><p></p>', setup: { size: 'letter', orientation: 'portrait', surface: 'plain', margin: 36 } }]
      });
      obj.activeSecId = secId; obj.activePageId = pageId;
      refreshObjectBody(objId);
      saveWorld();
    },
    addNotePage(objId) {
      const obj = getObject(objId);
      const active = getNoteActivePage(obj);
      if (!active) return;
      const title = prompt('New Page title:', 'Page ' + (active.section.pages.length + 1));
      if (!title || !title.trim()) return;
      const pageId = uid('page');
      active.section.pages.push({
        id: pageId, title: title.trim(),
        content: `<h2>${escHtml(title.trim())}</h2><p></p>`,
        setup: { size: 'letter', orientation: 'portrait', surface: 'plain', margin: 36 }
      });
      obj.activePageId = pageId;
      refreshObjectBody(objId);
      saveWorld();
    },
    renameNotePage(objId) {
      const obj = getObject(objId);
      const active = getNoteActivePage(obj);
      if (!active) return;
      const next = prompt('Rename Page:', active.page.title);
      if (!next || !next.trim()) return;
      active.page.title = next.trim();
      refreshObjectBody(objId);
      saveWorld();
    },
    toggleNoteSetup(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.showSetup = !obj.showSetup;
      refreshObjectBody(objId);
      saveWorld();
    },
    updateNoteSetup(objId, key, val) {
      const obj = getObject(objId);
      const active = getNoteActivePage(obj);
      if (!active) return;
      active.page.setup = active.page.setup || { size: 'letter', orientation: 'portrait', surface: 'plain', margin: 36 };
      active.page.setup[key] = val;
      refreshObjectBody(objId);
      saveWorld();
    },

    // ---- Graph methods ----
    addGraphExpr(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.expressions = obj.expressions || [];
      obj.expressions.push({
        id: uid('fn'),
        expr: '0.5*x^2 - 2',
        color: CURVE_COLORS[obj.expressions.length % CURVE_COLORS.length]
      });
      refreshObjectBody(objId);
      saveWorld();
    },
    updateGraphExpr(objId, fnId, val) {
      const obj = getObject(objId);
      if (!obj) return;
      const fn = (obj.expressions || []).find((x) => x.id === fnId);
      if (fn) {
        fn.expr = val;
        drawGraphCanvas(obj);
        propagateDownstreamFrom(obj.id);
        saveWorld();
      }
    },
    removeGraphExpr(objId, fnId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.expressions = (obj.expressions || []).filter((x) => x.id !== fnId);
      refreshObjectBody(objId);
      saveWorld();
    },
    setGraphRange(objId, key, val) {
      const obj = getObject(objId);
      if (!obj) return;
      const n = parseFloat(val);
      if (Number.isFinite(n)) {
        obj[key] = n;
        drawGraphCanvas(obj);
        saveWorld();
      }
    },
    resetGraphRange(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.xMin = -8; obj.xMax = 8; obj.yMin = -6; obj.yMax = 6;
      refreshObjectBody(objId);
      saveWorld();
    },

    // ---- Circuit methods ----
    toggleCircuitInput(objId, inpId) {
      const obj = getObject(objId);
      if (!obj) return;
      const inp = (obj.inputs || []).find((x) => x.id === inpId);
      if (inp) {
        inp.val = inp.val ? 0 : 1;
        refreshObjectBody(objId);
        saveWorld();
      }
    },
    addCircuitInput(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      const idx = (obj.inputs || []).length + 1;
      const id = 'IN' + idx;
      obj.inputs.push({ id, label: 'IN ' + id, val: 0 });
      refreshObjectBody(objId);
      saveWorld();
    },
    addCircuitGate(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      const idx = (obj.gates || []).length + 1;
      const id = 'G' + idx;
      const firstSrc = (obj.inputs[0] && obj.inputs[0].id) || 'A';
      const secSrc = (obj.inputs[1] && obj.inputs[1].id) || firstSrc;
      obj.gates.push({ id, op: 'AND', inA: firstSrc, inB: secSrc, out: 0 });
      refreshObjectBody(objId);
      saveWorld();
    },
    addCircuitProbe(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      const idx = (obj.probes || []).length + 1;
      const lastGate = obj.gates[obj.gates.length - 1];
      obj.probes.push({ id: 'OUT' + idx, label: 'OUT' + idx, src: lastGate ? lastGate.id : 'A', val: 0 });
      refreshObjectBody(objId);
      saveWorld();
    },
    updateCircuitGate(objId, gateId, key, val) {
      const obj = getObject(objId);
      if (!obj) return;
      const g = (obj.gates || []).find((x) => x.id === gateId);
      if (g) { g[key] = val; refreshObjectBody(objId); saveWorld(); }
    },
    updateCircuitProbe(objId, probeId, src) {
      const obj = getObject(objId);
      if (!obj) return;
      const p = (obj.probes || []).find((x) => x.id === probeId);
      if (p) { p.src = src; refreshObjectBody(objId); saveWorld(); }
    },
    removeCircuitItem(objId, listKey, itemId) {
      const obj = getObject(objId);
      if (!obj || !Array.isArray(obj[listKey])) return;
      obj[listKey] = obj[listKey].filter((x) => x.id !== itemId);
      refreshObjectBody(objId);
      saveWorld();
    },
    toggleTruthTable(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.showTruthTable = !obj.showTruthTable;
      refreshObjectBody(objId);
      saveWorld();
    },

    // ---- Math methods ----
    updateMath(objId, expr, evalX) {
      const obj = getObject(objId);
      if (!obj) return;
      if (expr !== null) obj.expr = expr;
      if (evalX !== null) obj.evalX = parseFloat(evalX) || 0;
      renderMathKatex(obj);
      const vals = document.getElementById('math-vals-' + obj.id);
      if (vals) {
        const tmp = document.createElement('div');
        tmp.innerHTML = buildMathBodyHtml(obj);
        const newVals = tmp.querySelector('#math-vals-' + obj.id);
        if (newVals) vals.innerHTML = newVals.innerHTML;
      }
      propagateDownstreamFrom(obj.id);
      saveWorld();
    },

    // ---- Code methods ----
    onCodeEdit(objId, val) {
      const obj = getObject(objId);
      if (obj) { obj.code = val; saveWorld(); }
    },
    runCode(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      const code = obj.code || '';
      const logs = [];
      const m = code.match(/emit_expr\s*=\s*["']([^"']+)["']/);
      if (m && m[1]) {
        obj.emitExpr = m[1].trim();
        logs.push('Emitted function downstream: f(x) = ' + obj.emitExpr);
      }
      // Sample evaluation preview across x = -2..2
      if (obj.emitExpr) {
        const samples = [-2, -1, 0, 1, 2].map((x) => `f(${x})=${evalMathExpr(obj.emitExpr, x).toFixed(3)}`);
        logs.push(samples.join('  |  '));
      } else {
        logs.push('Executed OK.');
      }
      obj.output = logs.join('\n');
      const outEl = document.getElementById('code-out-' + obj.id);
      if (outEl) outEl.textContent = obj.output;
      propagateDownstreamFrom(obj.id);
      saveWorld();
      toast('Code executed & piped downstream');
    },

    // ---- Table methods ----
    addTableRow(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.rows.push(new Array((obj.headers || []).length).fill(''));
      refreshObjectBody(objId);
      saveWorld();
    },
    addTableCol(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.headers.push('Col ' + (obj.headers.length + 1));
      obj.rows.forEach((r) => r.push(''));
      refreshObjectBody(objId);
      saveWorld();
    },
    editTableHeader(objId, ci, val) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.headers[ci] = val;
      propagateDownstreamFrom(obj.id);
      saveWorld();
    },
    editTableCell(objId, ri, ci, val) {
      const obj = getObject(objId);
      if (!obj || !obj.rows[ri]) return;
      obj.rows[ri][ci] = val;
      propagateDownstreamFrom(obj.id);
      saveWorld();
    },

    // ---- Ink methods ----
    toggleInkMode(force) {
      inkMode = typeof force === 'boolean' ? force : !inkMode;
      const vp = document.getElementById('worldViewport');
      const bar = document.getElementById('worldInkBar');
      const btn = document.getElementById('inkToggleBtn');
      if (vp) vp.classList.toggle('ink-mode', inkMode);
      if (bar) bar.classList.toggle('hidden', !inkMode);
      if (btn) btn.classList.toggle('active', inkMode);
    },
    setInkColor(color, btnEl) {
      inkColor = color;
      document.querySelectorAll('.aw-swatch').forEach((s) => s.classList.toggle('on', s === btnEl));
    },
    setInkWidth(w) { inkWidth = parseFloat(w) || 3.5; },
    undoInk() { state.ink.pop(); renderInk(); saveWorld(); },
    clearInk() { state.ink = []; renderInk(); saveWorld(); },

    // ---- Zoom & World management ----
    zoomBy(delta) {
      state.zoom = Math.max(0.25, Math.min(2.5, +(state.zoom + delta).toFixed(2)));
      applyWorldTransform();
      saveWorld();
    },
    resetView() {
      state.zoom = 1; state.panX = 60; state.panY = 40;
      applyWorldTransform();
      saveWorld();
    },
    fitWorld() {
      if (!state.objects.length) { this.resetView(); return; }
      const vp = document.getElementById('worldViewport');
      const r = vp.getBoundingClientRect();
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      state.objects.forEach((o) => {
        minX = Math.min(minX, o.x);
        minY = Math.min(minY, o.y);
        maxX = Math.max(maxX, o.x + (o.w || 420));
        maxY = Math.max(maxY, o.y + (o.collapsed ? 44 : (o.h || 320)));
      });
      const bw = Math.max(300, maxX - minX + 120);
      const bh = Math.max(240, maxY - minY + 120);
      state.zoom = Math.max(0.28, Math.min(1.2, Math.min(r.width / bw, r.height / bh)));
      state.panX = Math.round((r.width - (minX + maxX) * state.zoom) * 0.5);
      state.panY = Math.round((r.height - (minY + maxY) * state.zoom) * 0.5);
      applyWorldTransform();
      saveWorld();
    },
    exportWorldJson() {
      closeMenus();
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'assimilis-object-world-v0.10.0.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    },
    clearWorldConfirm() {
      closeMenus();
      state.objects.forEach((o) => stopAiBrainStream(o.id));
      state.objects = [];
      state.wires = [];
      state.ink = [];
      selectedObjId = null;
      maximizedObjId = null;
      renderAllObjects();
      renderInk();
      saveWorld(true);
      toast('World cleared — fresh canvas ready');
    }
  };

  window.AssimilisWorld = API;
  window.AssimilisNotes = API;

  // ==========================================================================
  // 12. Boot Sequence
  // ==========================================================================
  function boot() {
    backupAndWipeLegacyIfNeeded();
    loadWorld(() => {
      applyWorldTransform();
      renderAllObjects();
      renderInk();
      bindCanvasInteractions();
      window.addEventListener('click', (e) => {
        if (!e.target.closest('.aw-menu') && !e.target.closest('#spawnMenuBtn') && !e.target.closest('#worldMenuBtn')) {
          closeMenus();
        }
      });
      window.addEventListener('resize', () => {
        renderSidebar();
        state.objects.filter((o) => o.type === 'graph').forEach(drawGraphCanvas);
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
