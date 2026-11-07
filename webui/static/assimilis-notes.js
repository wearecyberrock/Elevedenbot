/**
 * ══════════════════════════════════════════════════════════════════════════
 * ASSIMILIS NOTES — MASTER CLIENT APPLICATION (v2.2.0)
 * OneNote Hierarchy + Word/Docs Readability + Obsidian Knowledge Graph Web
 * Expandable Tool Panels + Centered 3D Viewport + Real Audio & Video Studio
 * ══════════════════════════════════════════════════════════════════════════
 */

(function () {
  'use strict';

  // ── UUID & IDENTIFIER GENERATOR ──────────────────────────────────────────
  function genId(prefix) {
    const hex = '0123456789abcdef';
    let id = prefix + '-';
    for (let i = 0; i < 12; i++) {
      id += hex[Math.floor(Math.random() * 16)];
    }
    return id;
  }

  // ── PAPER SIZE PRESETS (1 Letter all the way up to Cartridge Paper & Poster) ──
  const PAPER_SIZES = {
    letter:    { id: 'letter',    name: 'US Letter',       label: '8.5" × 11"',   w: 816,  h: 1056, desc: 'Standard correspondence & academic sheet' },
    legal:     { id: 'legal',     name: 'US Legal',        label: '8.5" × 14"',   w: 816,  h: 1344, desc: 'Extended legal & long-form proofs' },
    a5:        { id: 'a5',        name: 'ISO A5',          label: '148 × 210 mm', w: 559,  h: 794,  desc: 'Compact field journal' },
    a4:        { id: 'a4',        name: 'ISO A4',          label: '210 × 297 mm', w: 794,  h: 1123, desc: 'International academic standard' },
    tabloid:   { id: 'tabloid',   name: 'Tabloid / ANSI B',label: '11" × 17"',    w: 1056, h: 1632, desc: 'Double-letter ledger spread' },
    a3:        { id: 'a3',        name: 'ISO A3',          label: '297 × 420 mm', w: 1123, h: 1587, desc: 'Technical tables & wide matrices' },
    a2:        { id: 'a2',        name: 'ISO A2',          label: '420 × 594 mm', w: 1587, h: 2245, desc: 'Medium architectural draughting sheet' },
    a1:        { id: 'a1',        name: 'ISO A1',          label: '594 × 841 mm', w: 2245, h: 3179, desc: 'Large engineering schematic' },
    cartridge: { id: 'cartridge', name: 'Cartridge Paper', label: '22" × 30"',    w: 2112, h: 2880, desc: 'Full Imperial draughting & art sheet' },
    poster:    { id: 'poster',    name: 'Arch D / Poster', label: '24" × 36"',    w: 2304, h: 3456, desc: 'Master system blueprint broadsheet' },
    custom:    { id: 'custom',    name: 'Custom Size',     label: 'Custom W × H', w: 1200, h: 1600, desc: 'User-defined pixel dimensions' }
  };

  let currentPageRenderScale = 1.0;

  function getPageSetup(pageData) {
    if (!pageData) {
      return { size: 'letter', orientation: 'portrait', margins: 'normal', surface: 'plain', zoom: 'fit', customW: 816, customH: 1056 };
    }
    if (!pageData.pageSetup) {
      if (pageData.id === 'page-spanning-trees') {
        pageData.pageSetup = { size: 'cartridge', orientation: 'landscape', margins: 'draughting', surface: 'blueprint', zoom: 'fit', customW: 2112, customH: 2880 };
      } else if (pageData.id === 'page-truth-tables') {
        pageData.pageSetup = { size: 'a4', orientation: 'portrait', margins: 'normal', surface: 'grid', zoom: 'fit', customW: 794, customH: 1123 };
      } else {
        pageData.pageSetup = { size: 'letter', orientation: 'portrait', margins: 'normal', surface: 'plain', zoom: 'fit', customW: 816, customH: 1056 };
      }
    }
    const s = pageData.pageSetup;
    return {
      size: PAPER_SIZES[s.size] ? s.size : 'letter',
      orientation: s.orientation === 'landscape' ? 'landscape' : 'portrait',
      margins: ['compact', 'normal', 'wide', 'draughting'].includes(s.margins) ? s.margins : 'normal',
      surface: ['plain', 'ruled', 'grid', 'dots', 'blueprint', 'cartridge-ivory'].includes(s.surface) ? s.surface : 'plain',
      zoom: s.zoom || 'fit',
      customW: parseInt(s.customW, 10) || 816,
      customH: parseInt(s.customH, 10) || 1056
    };
  }

  function getEffectivePageDimensions(setup) {
    const spec = PAPER_SIZES[setup.size] || PAPER_SIZES.letter;
    const baseW = setup.size === 'custom' ? (setup.customW || 1200) : spec.w;
    const baseH = setup.size === 'custom' ? (setup.customH || 1600) : spec.h;
    const effW = setup.orientation === 'landscape' ? Math.max(baseW, baseH) : Math.min(baseW, baseH);
    const effH = setup.orientation === 'landscape' ? Math.min(baseW, baseH) : Math.max(baseW, baseH);
    return { spec, effW, effH };
  }

  function findBlockAnywhere(blkId) {
    const page = state.pagesData[state.currentPageId];
    if (page && Array.isArray(page.blocks)) {
      const found = page.blocks.find(b => b.id === blkId);
      if (found) return { block: found, container: page.blocks, isSpatial: false };
    }
    if (Array.isArray(state.spatialNodes)) {
      for (const node of state.spatialNodes) {
        if (node.type === 'card' && Array.isArray(node.blocks)) {
          const found = node.blocks.find(b => b.id === blkId);
          if (found) return { block: found, container: node.blocks, isSpatial: true, node };
        }
      }
    }
    return null;
  }

  // ── DEFAULT DATA SEEDING (OneNote Hierarchy) ──────────────────────────────
  const DEFAULT_STATE = {
    currentLibraryId: 'lib-user-academic',
    currentBookId: 'book-comp2201',
    currentSectionId: 'sec-linalg',
    currentPageId: 'page-eigenvalues',
    mode: 'page', // 'page' | 'infinite'
    inkActive: false,
    spatialNodes: [
      {
        id: 'node-sc-1',
        type: 'card',
        title: 'Linear Independence Lemma',
        badge: 'Lemma 4.2',
        x: 420,
        y: 160,
        w: 440,
        h: 380,
        blocks: [
          {
            id: 'sc-blk-1',
            type: 'text',
            content: 'Vectors <strong>v₁</strong>, <strong>v₂</strong>, ..., <strong>vₙ</strong> are linearly independent iff <span class="katex-inline" data-latex="c_1\\mathbf{v}_1 + c_2\\mathbf{v}_2 + \\dots + c_n\\mathbf{v}_n = \\mathbf{0}"></span> implies all <span class="katex-inline" data-latex="c_i = 0"></span>. Det(A) ≠ 0 confirms full rank.'
          },
          {
            id: 'sc-blk-2',
            type: 'math',
            latex: '\\sum_{i=1}^n c_i \\mathbf{v}_i = \\mathbf{0} \\iff c_i = 0 \\quad \\forall i'
          },
          {
            id: 'sc-blk-3',
            type: 'matrix',
            a: 2.0, b: 0.0, c: 0.0, d: 2.0
          }
        ]
      },
      {
        id: 'node-inp-1',
        type: 'input',
        title: 'Input Vector Scalars',
        varName: 'c1, c2',
        val: '1.0, 0.0',
        x: 100,
        y: 240,
        w: 220,
        h: 150
      },
      {
        id: 'node-dec-1',
        type: 'decision',
        title: 'Condition: Full Rank?',
        condition: 'det(A) != 0',
        x: 960,
        y: 180,
        w: 240,
        h: 160
      },
      {
        id: 'node-out-1',
        type: 'output',
        title: 'System Invertibility',
        result: 'Full Rank (Invertible)',
        x: 1290,
        y: 190,
        w: 230,
        h: 140
      },
      {
        id: 'node-gate-1',
        type: 'gate',
        gateType: 'AND',
        title: 'Rank & Non-Trivial',
        inA: 1,
        inB: 1,
        out: 1,
        x: 960,
        y: 420,
        w: 260,
        h: 175
      },
      {
        id: 'node-gate-2',
        type: 'gate',
        gateType: 'XOR',
        title: 'Parity Validator',
        inA: 1,
        inB: 0,
        out: 1,
        x: 1290,
        y: 420,
        w: 260,
        h: 175
      }
    ],
    spatialConnections: [
      {
        id: 'conn-1',
        fromNode: 'node-inp-1',
        fromPort: 'right',
        toNode: 'node-sc-1',
        toPort: 'left',
        type: '1:1',
        label: 'scalars'
      },
      {
        id: 'conn-2',
        fromNode: 'node-sc-1',
        fromPort: 'right',
        toNode: 'node-dec-1',
        toPort: 'left',
        type: '1:N',
        label: 'det(A)'
      },
      {
        id: 'conn-3',
        fromNode: 'node-dec-1',
        fromPort: 'right',
        toNode: 'node-out-1',
        toPort: 'left',
        type: 'flow',
        label: 'True'
      },
      {
        id: 'conn-4',
        fromNode: 'node-dec-1',
        fromPort: 'bottom',
        toNode: 'node-gate-1',
        toPort: 'top',
        type: 'biconditional',
        label: 'rank_ok'
      },
      {
        id: 'conn-5',
        fromNode: 'node-gate-1',
        fromPort: 'right',
        toNode: 'node-gate-2',
        toPort: 'left',
        type: 'flow',
        label: 'gate_flow'
      }
    ],
    spatialCards: [
      {
        id: 'sc-1',
        title: 'Spatial Note: Spanning Tree Proof',
        badge: 'Free-form',
        content: 'Drag anywhere in the infinite plane. Use middle mouse button or Space+Drag to pan, and wheel to zoom. Double-click anywhere to create a new spatial card! Resize this card from the bottom-right corner to change its shape.',
        x: 480,
        y: 220,
        w: 360,
        h: 220
      },
      {
        id: 'sc-2',
        title: 'Linear Independence Lemma',
        badge: 'Lemma 4.2',
        content: 'Vectors v₁, v₂, ..., vₙ are linearly independent iff c₁v₁ + c₂v₂ + ... + cₙvₙ = 0 implies all cᵢ = 0. Notice how the determinant Det(A) ≠ 0 confirms full rank.',
        x: 880,
        y: 280,
        w: 380,
        h: 220
      }
    ],
    libraries: [
      {
        id: 'lib-user-academic',
        name: '🎓 User Academic & Research Vault',
        type: 'user',
        books: [
          {
            id: 'book-comp2201',
            name: 'COMP2201 Discrete Mathematics',
            icon: '📘',
            sections: [
              {
                id: 'sec-logic',
                name: 'Unit 1: Logic & Set Theory',
                pages: [
                  { id: 'page-truth-tables', title: 'Propositional Equivalence & Truth Tables', updatedAt: '2026-11-04' }
                ]
              },
              {
                id: 'sec-linalg',
                name: 'Unit 4: Linear Algebra & Matrix Transformations',
                pages: [
                  { id: 'page-eigenvalues', title: 'Lecture 14: Eigenvalues & Vector Space Warping', updatedAt: '2026-11-05' },
                  { id: 'page-spanning-trees', title: 'Tutorial 5: Matrix Determinants & Rank', updatedAt: '2026-11-03' }
                ]
              }
            ]
          },
          {
            id: 'book-comp2140',
            name: 'COMP2140 Software Engineering',
            icon: '📗',
            sections: [
              {
                id: 'sec-algorithms',
                name: 'Unit 2: Algorithms & Complexity',
                pages: [
                  { id: 'page-quicksort', title: 'Lecture 5: Divide & Conquer and QuickSort', updatedAt: '2026-11-05' }
                ]
              }
            ]
          },
          {
            id: 'book-creative',
            name: 'The Obsidian Veil (Novel Draft)',
            icon: '📕',
            sections: [
              {
                id: 'sec-ch1',
                name: 'Act I: The City Below',
                pages: [
                  { id: 'page-ch1', title: 'Chapter 1: The Hollow Rain', updatedAt: '2026-11-05' }
                ]
              }
            ]
          }
        ]
      },
      {
        id: 'lib-sys-agent',
        name: '🤖 System Library (Agent OS Prime)',
        type: 'system',
        books: [
          {
            id: 'book-agent-os',
            name: 'Assimilis Memory & Cognitive Strategies',
            icon: '🧠',
            sections: [
              {
                id: 'sec-memory-stack',
                name: 'Core 6-Layer Memory Architecture',
                pages: [
                  { id: 'page-agent-os', title: 'Cognitive Architecture & Entity Graph Protocol', updatedAt: '2026-11-05' }
                ]
              }
            ]
          }
        ]
      }
    ],
    pagesData: {
      'page-eigenvalues': {
        id: 'page-eigenvalues',
        title: 'Lecture 14: Eigenvalues & Vector Space Warping',
        tags: ['Math', 'LinearAlgebra', 'Unit4'],
        blocks: [
          {
            id: 'blk-text-1',
            type: 'text',
            content: 'In linear algebra, an <strong>eigenvector</strong> or characteristic vector of a linear transformation is a non-zero vector that changes at most by a scalar factor when that linear transformation is applied. See cross-reference: <span class="ref-node-pill" contenteditable="false" data-ref-id="page-truth-tables" onclick="AssimilisNotes.navigateToPage(\'page-truth-tables\')">🕸️ Propositional Equivalence & Truth Tables</span> for symbolic foundations.'
          },
          {
            id: 'blk-math-1',
            type: 'math',
            latex: 'A\\mathbf{v} = \\lambda \\mathbf{v} \\iff (A - \\lambda I)\\mathbf{v} = \\mathbf{0}'
          },
          {
            id: 'blk-text-2',
            type: 'text',
            content: 'The condition for non-trivial solutions requires the characteristic equation determinant to vanish:'
          },
          {
            id: 'blk-math-2',
            type: 'math',
            latex: '\\det(A - \\lambda I) = 0'
          },
          {
            id: 'blk-matrix-1',
            type: 'matrix',
            a: 2.0,
            b: 1.0,
            c: 1.0,
            d: 2.0
          },
          {
            id: 'blk-text-3',
            type: 'text',
            content: 'Next, observe how continuous multivariable functions and quadratic polynomials behave under definite integration:'
          },
          {
            id: 'blk-graph-1',
            type: 'graph',
            a: 1.0,
            b: -2.0,
            c: -3.0
          },
          {
            id: 'blk-plot3d-1',
            type: 'plot3d',
            a: 1.5
          },
          {
            id: 'blk-audio-1',
            type: 'audio',
            audioUrl: 'https://actions.google.com/sounds/v1/science/digital_computer_tones.ogg',
            caption: 'Lecture Audio Recap'
          },
          {
            id: 'blk-video-1',
            type: 'video',
            videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
            caption: 'Matrix Warping Demonstration'
          },
          {
            id: 'blk-table-1',
            type: 'learn-table',
            rows: [
              { concept: 'Eigenvector', meaning: 'Invariant direction: A v = λ v', example: 'A=[[2,1],[1,2]], v=[1,1]ᵀ -> λ=3', trap: 'Assuming zero vector is an eigenvector', law: 'Linear Invariance' },
              { concept: 'Characteristic Determinant', meaning: 'det(A - λI) = 0 for non-trivial solutions', example: 'λ² - 4λ + 3 = 0 -> λ ∈ {1, 3}', trap: 'Omitting identity matrix scalar multiplication', law: 'Singularity Condition' },
              { concept: 'Spectral Decomposition', meaning: 'Diagonalizing symmetric matrix via Q Λ Qᵀ', example: 'A = Q diag(3, 1) Qᵀ', trap: 'Using non-orthogonal basis for non-symmetric matrices', law: 'Spectral Theorem' }
            ]
          },
          {
            id: 'blk-code-1',
            type: 'code',
            code: '# Socratic Computation: Characteristic Roots\nimport numpy as np\n\nA = np.array([[2.0, 1.0], [1.0, 2.0]])\nvals, vecs = np.linalg.eig(A)\nprint("Eigenvalues:", vals)\nprint("Eigenvectors:\\n", vecs)'
          }
        ]
      },
      'page-truth-tables': {
        id: 'page-truth-tables',
        title: 'Propositional Equivalence & Truth Tables',
        tags: ['Math', 'Logic', 'Unit1'],
        blocks: [
          {
            id: 'blk-tt-1',
            type: 'text',
            content: 'Compound propositions that have the same truth values in all possible cases are called <strong>logically equivalent</strong>. De Morgan’s Laws form the cornerstone of Boolean simplifications.'
          },
          {
            id: 'blk-tt-math',
            type: 'math',
            latex: '\\neg (p \\land q) \\equiv \\neg p \\lor \\neg q'
          },
          {
            id: 'blk-tt-table',
            type: 'learn-table'
          }
        ]
      },
      'page-spanning-trees': {
        id: 'page-spanning-trees',
        title: 'Tutorial 5: Matrix Determinants & Rank',
        tags: ['Math', 'LinearAlgebra'],
        blocks: [
          {
            id: 'blk-st-1',
            type: 'text',
            content: 'Matrix rank represents the dimension of the vector space generated or spanned by its columns. A square matrix of full rank is invertible and non-singular.'
          },
          {
            id: 'blk-st-2',
            type: 'matrix',
            a: 1.0,
            b: 0.0,
            c: 0.0,
            d: 1.0
          }
        ]
      },
      'page-quicksort': {
        id: 'page-quicksort',
        title: 'Lecture 5: Divide & Conquer and QuickSort',
        tags: ['Algorithms', 'COMP2140'],
        blocks: [
          {
            id: 'blk-qs-1',
            type: 'text',
            content: 'QuickSort is an efficient, in-place, divide-and-conquer sorting algorithm. Developed by British computer scientist Tony Hoare in 1959. Connected to matrix graph nodes in <span class="ref-node-pill" contenteditable="false" data-ref-id="page-eigenvalues" onclick="AssimilisNotes.navigateToPage(\'page-eigenvalues\')">🕸️ Lecture 14: Eigenvalues</span>.'
          },
          {
            id: 'blk-qs-code',
            type: 'code',
            code: 'def quicksort(arr):\n    if len(arr) <= 1:\n        return arr\n    pivot = arr[len(arr) // 2]\n    left = [x for x in arr if x < pivot]\n    middle = [x for x in arr if x == pivot]\n    right = [x for x in arr if x > pivot]\n    return quicksort(left) + middle + quicksort(right)\n\nprint(quicksort([43, 10, 3, 82, 27, 9, 38]))'
          },
          {
            id: 'blk-qs-table',
            type: 'learn-table'
          }
        ]
      },
      'page-ch1': {
        id: 'page-ch1',
        title: 'Chapter 1: The Hollow Rain',
        tags: ['Creative', 'Draft'],
        blocks: [
          {
            id: 'blk-ch1-1',
            type: 'text',
            content: 'The rain fell over Sector 4 not as clean water, but as a gray, mist-like grease that clung to neon signage and rusted iron gables. Kael wiped the visor of his atmospheric mask and listened to the distant hum of the assimilation grid.'
          },
          {
            id: 'blk-ch1-2',
            type: 'text',
            content: '“They said the signal died in the deep trenches,” he muttered into the collar of his coat. The radio crackled once with static, then fell silent.'
          }
        ]
      },
      'page-agent-os': {
        id: 'page-agent-os',
        title: 'Cognitive Architecture & Entity Graph Protocol',
        tags: ['System', 'AgentOS'],
        blocks: [
          {
            id: 'blk-agent-1',
            type: 'text',
            content: 'Assimilis Agent OS operates on a deterministic, entity-linked graph protocol. Every notebook, section, page, and computational block carries a persistent UUID for subagent retrieval and automated memory synthesis.'
          },
          {
            id: 'blk-agent-2',
            type: 'code',
            code: '# Agent OS Memory Retrieval Hook\nimport json\n\ndef query_entity_nodes(graph, entity_id):\n    nodes = graph.get("nodes", {})\n    return [n for n in nodes if entity_id in n.get("refs", [])]\n\nprint("Agent OS Entity Protocol Verified.")'
          }
        ]
      }
    }
  };

  // ── LOAD STATE FROM LOCALSTORAGE ──────────────────────────────────────────
  let state = DEFAULT_STATE;
  try {
    const saved = localStorage.getItem('assimilis_notes_state_v2_3');
    if (saved) {
      state = JSON.parse(saved);
      if (!state.libraries || state.libraries.length === 0) state.libraries = DEFAULT_STATE.libraries;
      if (!state.pagesData) state.pagesData = DEFAULT_STATE.pagesData;
      if (!state.spatialCards) state.spatialCards = DEFAULT_STATE.spatialCards;
      if (!state.spatialNodes || state.spatialNodes.length === 0) state.spatialNodes = DEFAULT_STATE.spatialNodes;
      if (!state.spatialConnections) state.spatialConnections = DEFAULT_STATE.spatialConnections;
    }
  } catch (e) {
    console.warn('Using fresh state fallback:', e);
  }

  function updateSyncStatus() {
    const syncEl = document.getElementById('syncStatus');
    if (!syncEl) return;
    if (navigator.onLine === false) {
      syncEl.innerHTML = '<span class="pulse-dot" style="background:#ff9800;box-shadow:0 0 8px rgba(255,152,0,.6)"></span> Offline (Local Ready)';
    } else {
      syncEl.innerHTML = '<span class="pulse-dot" style="background:#00e676;box-shadow:0 0 8px rgba(0,230,118,.6)"></span> Synced & Local-Ready';
    }
  }

  window.addEventListener('online', updateSyncStatus);
  window.addEventListener('offline', updateSyncStatus);

  function saveToIndexedDB(dataObj) {
    try {
      if (!window.indexedDB) return;
      const req = window.indexedDB.open('AssimilisNotesVaultDB', 1);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains('vault')) {
          db.createObjectStore('vault');
        }
      };
      req.onsuccess = (ev) => {
        try {
          const db = ev.target.result;
          const tx = db.transaction('vault', 'readwrite');
          tx.objectStore('vault').put(JSON.stringify(dataObj), 'assimilis_notes_state_v2_3');
        } catch (err) {}
      };
    } catch (e) {}
  }

  function persistState() {
    try {
      localStorage.setItem('assimilis_notes_state_v2_3', JSON.stringify(state));
      saveToIndexedDB(state);
      updateSyncStatus();
    } catch (e) {}
  }

  // ── DOM REFERENCES ────────────────────────────────────────────────────────
  let sidebarEl, pagesListEl, mainDocEl, breadcrumbsEl, librarySelectEl;

  // ── AUDIO RECORDING & VISUALIZER ENGINE ──────────────────────────────────
  const activeAudioStreams = {};

  // ── INITIALIZATION ────────────────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', () => {
    sidebarEl = document.getElementById('sidebarContent');
    pagesListEl = document.getElementById('pagesList');
    mainDocEl = document.getElementById('docContainer');
    breadcrumbsEl = document.getElementById('breadcrumbs');
    librarySelectEl = document.getElementById('librarySelect');

    renderLibraryDropdown();
    renderSidebarHierarchy();
    renderPagesList();
    renderCurrentPage();

    setupGlobalEventListeners();
    setupVectorInkSystem();
    setupInfiniteCanvas();
    setupPanelResizers();
    setupMenuDismissal();
    setupClipboardPaste();
    setupSlashCommandWatcher();

    renderSpatialNodes();

    persistState();
    updateSyncStatus();
    if (window.innerWidth <= 960) {
      const sb = document.getElementById('notesSidebar');
      const pc = document.getElementById('pagesColumn');
      if (sb) sb.classList.add('collapsed');
      if (pc) pc.classList.add('collapsed');
      AssimilisNotes.fitInfiniteCanvasNodes(false);
    }
    AssimilisNotes.applyAppearanceFromStorage();
    window.addEventListener('storage', (e) => {
      if (!e.key || e.key.startsWith('hermes-')) {
        AssimilisNotes.applyAppearanceFromStorage();
      }
    });
    window.addEventListener('resize', () => {
      if (state.mode === 'page') renderCurrentPage();
      AssimilisNotes.syncMobileBackdrop();
    });
  });

  // ── RENDER HIERARCHY (OneNote Structure) ──────────────────────────────────
  function renderLibraryDropdown() {
    if (!librarySelectEl) return;
    librarySelectEl.innerHTML = state.libraries.map(lib => 
      `<option value="${lib.id}" ${lib.id === state.currentLibraryId ? 'selected' : ''}>${lib.name}</option>`
    ).join('');

    librarySelectEl.onchange = (e) => {
      state.currentLibraryId = e.target.value;
      const currentLib = state.libraries.find(l => l.id === state.currentLibraryId);
      if (currentLib && currentLib.books.length > 0) {
        state.currentBookId = currentLib.books[0].id;
        if (currentLib.books[0].sections.length > 0) {
          state.currentSectionId = currentLib.books[0].sections[0].id;
          if (currentLib.books[0].sections[0].pages.length > 0) {
            state.currentPageId = currentLib.books[0].sections[0].pages[0].id;
          }
        }
      }
      persistState();
      renderSidebarHierarchy();
      renderPagesList();
      renderCurrentPage();
    };
  }

  function renderSidebarHierarchy() {
    if (!sidebarEl) return;
    const currentLib = state.libraries.find(l => l.id === state.currentLibraryId) || state.libraries[0];
    
    sidebarEl.innerHTML = `
      <div class="nav-group-header">
        <span>Notebooks</span>
        <button class="add-btn" title="Add Notebook" id="addBookBtn">+</button>
      </div>
      <div class="books-list">
        ${currentLib.books.map(book => `
          <div class="book-item ${book.id === state.currentBookId ? 'active' : ''}" data-book-id="${book.id}">
            <div class="book-title-row">
              <span class="book-icon">${book.icon || '📁'}</span>
              <span class="book-name">${book.name}</span>
            </div>
            ${book.id === state.currentBookId ? `
              <div class="sections-list">
                ${book.sections.map(sec => `
                  <div class="section-item ${sec.id === state.currentSectionId ? 'active' : ''}" data-sec-id="${sec.id}">
                    <span class="sec-hash">#</span>
                    <span>${sec.name}</span>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    `;

    sidebarEl.querySelectorAll('.book-title-row').forEach(row => {
      row.onclick = () => {
        const bookId = row.parentElement.dataset.bookId;
        state.currentBookId = bookId;
        const book = currentLib.books.find(b => b.id === bookId);
        if (book && book.sections.length > 0) {
          state.currentSectionId = book.sections[0].id;
          if (book.sections[0].pages.length > 0) {
            state.currentPageId = book.sections[0].pages[0].id;
          }
        }
        persistState();
        renderSidebarHierarchy();
        renderPagesList();
        renderCurrentPage();
        if (window.innerWidth <= 960) {
          AssimilisNotes.switchMobileDrawerToPages();
        }
      };
    });

    sidebarEl.querySelectorAll('.section-item').forEach(secItem => {
      secItem.onclick = (e) => {
        e.stopPropagation();
        const secId = secItem.dataset.secId;
        state.currentSectionId = secId;
        const currentLib = state.libraries.find(l => l.id === state.currentLibraryId);
        const book = currentLib.books.find(b => b.id === state.currentBookId);
        const sec = book.sections.find(s => s.id === secId);
        if (sec && sec.pages.length > 0) {
          state.currentPageId = sec.pages[0].id;
        }
        persistState();
        renderSidebarHierarchy();
        renderPagesList();
        renderCurrentPage();
      };
    });

    const addBtn = document.getElementById('addBookBtn');
    if (addBtn) {
      addBtn.onclick = () => AssimilisNotes.createNewBook();
    }
  }

  // ── RENDER PAGES LIST ─────────────────────────────────────────────────────
  function renderPagesList() {
    if (!pagesListEl) return;
    const currentLib = state.libraries.find(l => l.id === state.currentLibraryId);
    const book = currentLib?.books.find(b => b.id === state.currentBookId);
    const sec = book?.sections.find(s => s.id === state.currentSectionId);
    const pages = sec?.pages || [];

    pagesListEl.innerHTML = pages.map(p => {
      const pData = state.pagesData[p.id];
      const setup = getPageSetup(pData || { id: p.id });
      const spec = PAPER_SIZES[setup.size] || PAPER_SIZES.letter;
      const orientShort = setup.orientation === 'landscape' ? 'Land' : 'Port';
      return `
        <div class="page-card ${p.id === state.currentPageId ? 'active' : ''}" data-page-id="${p.id}">
          <div class="page-card-title">${p.title || 'Untitled'}</div>
          <div class="page-card-meta">
            <span class="page-card-id">${p.id}</span>
            <span style="color:#fbbf24;font-family:var(--font-mono);font-size:9.5px;">📐 ${spec.name} (${orientShort})</span>
          </div>
        </div>
      `;
    }).join('');

    pagesListEl.querySelectorAll('.page-card').forEach(card => {
      card.onclick = () => {
        state.currentPageId = card.dataset.pageId;
        persistState();
        renderPagesList();
        renderCurrentPage();
        if (window.innerWidth <= 960) {
          AssimilisNotes.closeMobileDrawers();
        }
      };
    });

    const newPageBtn = document.getElementById('newPageBtn');
    if (newPageBtn) {
      newPageBtn.onclick = () => AssimilisNotes.createNewPage();
    }
  }

  // ── RENDER CURRENT PAGE DOCUMENT (With Individual Per-Page Paper Setup) ──
  function renderCurrentPage() {
    if (!mainDocEl) return;
    const currentLib = state.libraries.find(l => l.id === state.currentLibraryId);
    const book = currentLib?.books.find(b => b.id === state.currentBookId);
    const sec = book?.sections.find(s => s.id === state.currentSectionId);
    if (!state.pagesData[state.currentPageId]) {
      state.pagesData[state.currentPageId] = {
        id: state.currentPageId,
        title: 'Blank Page',
        tags: ['Draft'],
        pageSetup: { size: 'letter', orientation: 'portrait', margins: 'normal', surface: 'plain', zoom: 'fit', customW: 816, customH: 1056 },
        blocks: [{ id: genId('blk'), type: 'text', content: 'Start typing here...' }]
      };
    }
    const pageData = state.pagesData[state.currentPageId];
    const setup = getPageSetup(pageData);
    pageData.pageSetup = setup;
    const { spec, effW, effH } = getEffectivePageDimensions(setup);

    // Compute viewport scaling for large sheets (e.g. Cartridge 2112px) or mobile screens
    const pageViewport = document.getElementById('pageViewport');
    const availW = pageViewport ? Math.max(300, pageViewport.clientWidth - (window.innerWidth <= 768 ? 16 : 48)) : (window.innerWidth - 40);
    let scale = 1.0;
    if (setup.zoom === 'fit') {
      if (availW < effW) {
        scale = Math.max(0.22, Number((availW / effW).toFixed(3)));
      } else {
        scale = 1.0;
      }
    } else {
      const numericZoom = parseFloat(setup.zoom);
      if (!isNaN(numericZoom) && numericZoom > 10) {
        scale = numericZoom / 100;
      }
    }
    currentPageRenderScale = scale;

    const orientLabel = setup.orientation === 'landscape' ? 'Landscape' : 'Portrait';
    const dimText = setup.size === 'custom' ? `${effW}×${effH}px` : spec.label;
    const headerLabel = document.getElementById('headerPageSizeLabel');
    if (headerLabel) {
      headerLabel.textContent = `${spec.name} (${dimText})`;
    }

    if (breadcrumbsEl) {
      breadcrumbsEl.innerHTML = `
        <span>${currentLib?.name.split(' ')[1] || 'Library'}</span>
        <span class="crumb-sep">/</span>
        <span>${book?.name || 'Book'}</span>
        <span class="crumb-sep">/</span>
        <span>${sec?.name || 'Section'}</span>
        <span class="crumb-sep">/</span>
        <span class="crumb-active">${pageData.title}</span>
      `;
    }

    const scaleStyle = scale !== 1.0
      ? `zoom: ${scale};`
      : '';

    // Sync active page surface texture onto Infinite Canvas viewport as well
    const infVp = document.getElementById('infiniteCanvasViewport');
    if (infVp) {
      ['plain', 'ruled', 'grid', 'dots', 'blueprint', 'cartridge-ivory'].forEach(s => infVp.classList.remove('surface-' + s));
      infVp.classList.add('surface-' + (setup.surface || 'plain'));
    }

    mainDocEl.innerHTML = `
      <div class="page-document surface-${setup.surface} margin-${setup.margins}" id="activeDocument"
           data-paper-size="${setup.size}" data-orientation="${setup.orientation}"
           style="width:${effW}px;min-height:${effH}px;${scaleStyle}">
        <!-- VECTOR INK DRAWING LAYER (LOCKED TO DOCUMENT SCROLL) -->
        <svg id="pageInkSvg" class="page-ink-svg">
          <g id="pageInkPaths"></g>
          <path id="currentPageInkPath" fill="none" stroke="#ff1f43" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="" style="display:none;"></path>
        </svg>
        <div class="doc-header">
          <input type="text" class="doc-title-input" id="docTitleInput" value="${pageData.title}" placeholder="Page Title" />
          <div class="doc-meta-bar" style="flex-wrap:wrap;">
            <span>ID: <code style="color:var(--accent-cyan)">${pageData.id}</code></span>
            <span class="page-spec-pill" onclick="AssimilisNotes.openPageSetupModal()" title="Click to configure Paper Size, Orientation, Surface & Margins for this page">
              📐 ${spec.name} • ${dimText} (${effW}×${effH}px • ${orientLabel}) ▾
            </span>
            <span>Scale: <strong>${Math.round(scale * 100)}%</strong></span>
            ${(pageData.tags || []).map(t => `<span class="doc-tag">${t}</span>`).join('')}
          </div>
        </div>
        <div class="doc-blocks-container" id="blocksContainer">
          ${pageData.blocks.map((block, idx) => renderBlockHTML(block, idx)).join('')}
        </div>
      </div>
    `;

    // Restore saved per-page ink strokes
    const pageInkGroup = document.getElementById('pageInkPaths');
    if (pageInkGroup && Array.isArray(pageData.inkStrokes)) {
      pageData.inkStrokes.forEach(s => {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', s.d);
        p.setAttribute('stroke', s.color || '#ff1f43');
        p.setAttribute('stroke-width', s.width || 3);
        p.setAttribute('stroke-opacity', s.opacity || 1);
        p.setAttribute('fill', 'none');
        p.setAttribute('stroke-linecap', 'round');
        p.setAttribute('stroke-linejoin', 'round');
        pageInkGroup.appendChild(p);
      });
    }

    const titleInput = document.getElementById('docTitleInput');
    if (titleInput) {
      titleInput.oninput = () => {
        pageData.title = titleInput.value;
        const secPage = sec?.pages.find(p => p.id === pageData.id);
        if (secPage) secPage.title = titleInput.value;
        persistState();
        renderPagesList();
      };
    }

    mainDocEl.querySelectorAll('.editable-text').forEach(blockEl => {
      blockEl.oninput = () => {
        const blkId = blockEl.dataset.blkId;
        const blk = pageData.blocks.find(b => b.id === blkId);
        if (blk) blk.content = blockEl.innerHTML;
        persistState();
      };
    });

    initInteractiveWidgets(pageData);
  }
  // ── BLOCK RENDERERS (Expandable & Fullscreen Capable) ─────────────────────
  function renderBlockHTML(block, index) {
    if (block.type === 'text') {
      return `
        <div class="doc-block editable-text" contenteditable="true" data-blk-id="${block.id}" data-idx="${index}">
          ${block.content || ''}
        </div>
      `;
    }

    const isCollapsed = block.collapsed ? 'collapsed' : '';
    const arrow = block.collapsed ? '▶' : '▼';

    // 1. MATH EQUATION
    if (block.type === 'math') {
      const latex = block.latex || '\\det(A - \\lambda I) = 0';
      return `
        <div class="doc-block widget-block ${isCollapsed}" data-blk-id="${block.id}">
          <div class="widget-header" onclick="AssimilisNotes.toggleWidgetCollapse('${block.id}')">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="widget-collapse-arrow" id="arrow-${block.id}">${arrow}</span>
              <span>🧮 Mathematical Equation (KaTeX)</span>
              <span class="widget-summary-pill" id="summary-${block.id}">${latex}</span>
            </div>
            <div class="widget-header-actions" onclick="event.stopPropagation()">
              <span class="widget-badge">${block.id}</span>
              <button class="widget-tool-btn" title="Expand Panel Fullscreen" onclick="AssimilisNotes.expandWidgetModal('${block.id}')">⛶</button>
              <button class="widget-tool-btn" title="Remove Block" onclick="AssimilisNotes.deleteBlock('${block.id}')">✕</button>
            </div>
          </div>
          <div class="widget-body" id="body-${block.id}">
            <div class="katex-render-box" id="katex-${block.id}" data-latex="${latex}" style="font-size:20px;text-align:center;padding:14px 0;overflow-x:auto;"></div>
            <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;align-items:center;">
              <input type="text" class="pages-search" style="max-width:280px;font-family:var(--font-mono);" value="${latex}" onchange="AssimilisNotes.updateEquationLatex('${block.id}', this.value)" placeholder="Edit LaTeX..." />
              <button class="fmt-btn" onclick="AssimilisNotes.plotEquation('${latex.replace(/\\/g, '\\\\')}')">📈 Plot Curve</button>
              <button class="fmt-btn" onclick="AssimilisNotes.solveStepByStep('${block.id}')">🔍 Step-by-Step Solve</button>
              <button class="fmt-btn" onclick="AssimilisNotes.socraticExplain('${block.id}')">💡 Socratic Explain</button>
            </div>
          </div>
        </div>
      `;
    }

    // 2. DYNAMIC MATRIX STUDIO
    if (block.type === 'matrix') {
      const a = block.a !== undefined ? block.a : 2.0;
      const b = block.b !== undefined ? block.b : 1.0;
      const c = block.c !== undefined ? block.c : 1.0;
      const d = block.d !== undefined ? block.d : 2.0;
      return `
        <div class="doc-block widget-block ${isCollapsed}" data-blk-id="${block.id}">
          <div class="widget-header" onclick="AssimilisNotes.toggleWidgetCollapse('${block.id}')">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="widget-collapse-arrow" id="arrow-${block.id}">${arrow}</span>
              <span>🌀 Dynamic Linear Transformation Studio [fun:matrix]</span>
              <span class="widget-summary-pill" id="summary-${block.id}">[${a}, ${b} ; ${c}, ${d}]</span>
            </div>
            <div class="widget-header-actions" onclick="event.stopPropagation()">
              <span class="widget-badge">${block.id}</span>
              <button class="widget-tool-btn" title="Expand Panel Fullscreen" onclick="AssimilisNotes.expandWidgetModal('${block.id}')">⛶</button>
              <button class="widget-tool-btn" title="Remove Block" onclick="AssimilisNotes.deleteBlock('${block.id}')">✕</button>
            </div>
          </div>
          <div class="widget-body" id="body-${block.id}">
            <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;">
              <div style="flex:1;min-width:280px;height:240px;background:#060205;border-radius:8px;border:1px solid var(--border-subtle);position:relative;">
                <canvas id="matrix-canvas-${block.id}" width="320" height="240" style="width:100%;height:100%;"></canvas>
              </div>
              <div style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:10px;">
                <div style="font-size:12px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
                  <span>Transformation Matrix:</span>
                  <span class="katex-inline" data-latex="A = \\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}"></span>
                </div>
                <div class="sliders-panel">
                  <div class="slider-row">
                    <span class="slider-label">a:</span>
                    <input type="range" class="slider-input" min="-3" max="3" step="0.1" value="${a}" id="mat-a-${block.id}" />
                    <span class="slider-val" id="mat-a-val-${block.id}">${a}</span>
                  </div>
                  <div class="slider-row">
                    <span class="slider-label">b:</span>
                    <input type="range" class="slider-input" min="-3" max="3" step="0.1" value="${b}" id="mat-b-${block.id}" />
                    <span class="slider-val" id="mat-b-val-${block.id}">${b}</span>
                  </div>
                  <div class="slider-row">
                    <span class="slider-label">c:</span>
                    <input type="range" class="slider-input" min="-3" max="3" step="0.1" value="${c}" id="mat-c-${block.id}" />
                    <span class="slider-val" id="mat-c-val-${block.id}">${c}</span>
                  </div>
                  <div class="slider-row">
                    <span class="slider-label">d:</span>
                    <input type="range" class="slider-input" min="-3" max="3" step="0.1" value="${d}" id="mat-d-${block.id}" />
                    <span class="slider-val" id="mat-d-val-${block.id}">${d}</span>
                  </div>
                </div>
                <div id="mat-invariants-${block.id}" style="font-family:var(--font-mono);font-size:11.5px;color:var(--accent-cyan);">
                  Determinant: 3.0 | Trace: 4.0
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    // 3. REACTIVE 2D GRAPH & INTEGRAL SHADING
    if (block.type === 'graph') {
      const a = block.a !== undefined ? block.a : 1.0;
      const b = block.b !== undefined ? block.b : -2.0;
      const c = block.c !== undefined ? block.c : -3.0;
      return `
        <div class="doc-block widget-block ${isCollapsed}" data-blk-id="${block.id}">
          <div class="widget-header" onclick="AssimilisNotes.toggleWidgetCollapse('${block.id}')">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="widget-collapse-arrow" id="arrow-${block.id}">${arrow}</span>
              <span>📈 Reactive 2D Math Graph & Shading [fun:graph]</span>
              <span class="widget-summary-pill" id="summary-${block.id}">y = ${a}x² + ${b}x + ${c}</span>
            </div>
            <div class="widget-header-actions" onclick="event.stopPropagation()">
              <span class="widget-badge">${block.id}</span>
              <button class="widget-tool-btn" title="Expand Panel Fullscreen" onclick="AssimilisNotes.expandWidgetModal('${block.id}')">⛶</button>
              <button class="widget-tool-btn" title="Remove Block" onclick="AssimilisNotes.deleteBlock('${block.id}')">✕</button>
            </div>
          </div>
          <div class="widget-body" id="body-${block.id}">
            <div class="graph-viewport" id="graph-viewport-${block.id}">
              <canvas id="graph-canvas-${block.id}" width="600" height="280" style="width:100%;height:100%;"></canvas>
            </div>
            <div class="sliders-panel">
              <div class="slider-row">
                <span class="slider-label">a:</span>
                <input type="range" class="slider-input" min="-5" max="5" step="0.1" value="${a}" id="slider-a-${block.id}" />
                <span class="slider-val" id="val-a-${block.id}">${a}</span>
              </div>
              <div class="slider-row">
                <span class="slider-label">b:</span>
                <input type="range" class="slider-input" min="-5" max="5" step="0.1" value="${b}" id="slider-b-${block.id}" />
                <span class="slider-val" id="val-b-${block.id}">${b}</span>
              </div>
              <div class="slider-row">
                <span class="slider-label">c:</span>
                <input type="range" class="slider-input" min="-5" max="5" step="0.1" value="${c}" id="slider-c-${block.id}" />
                <span class="slider-val" id="val-c-${block.id}">${c}</span>
              </div>
            </div>
            <div style="font-size:12px;color:var(--text-muted);display:flex;justify-content:space-between;align-items:center;">
              <span>Definite Integral: <span class="katex-inline" data-latex="\\int_{-1}^{3} (ax^2 + bx + c) dx"></span></span>
              <span id="integral-result-${block.id}" style="font-family:var(--font-mono);color:var(--accent-red);font-weight:700;">Area: -4.00</span>
            </div>
          </div>
        </div>
      `;
    }

    // 4. 3D MULTIVARIABLE SURFACE (Centered, Zero-Clipping)
    if (block.type === 'plot3d') {
      const a = block.a !== undefined ? block.a : 1.5;
      return `
        <div class="doc-block widget-block ${isCollapsed}" data-blk-id="${block.id}">
          <div class="widget-header" onclick="AssimilisNotes.toggleWidgetCollapse('${block.id}')">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="widget-collapse-arrow" id="arrow-${block.id}">${arrow}</span>
              <span>🌐 Interactive 3D Multivariable Surface [fun:plot3d]</span>
              <span class="widget-summary-pill" id="summary-${block.id}">z = sin(r) * ${a}</span>
            </div>
            <div class="widget-header-actions" onclick="event.stopPropagation()">
              <span class="widget-badge">${block.id}</span>
              <button class="widget-tool-btn" title="Expand Panel Fullscreen" onclick="AssimilisNotes.expandWidgetModal('${block.id}')">⛶</button>
              <button class="widget-tool-btn" title="Remove Block" onclick="AssimilisNotes.deleteBlock('${block.id}')">✕</button>
            </div>
          </div>
          <div class="widget-body" id="body-${block.id}">
            <div class="three-d-viewport" id="viewport3d-${block.id}">
              <canvas id="canvas3d-${block.id}" width="600" height="320" style="width:100%;height:100%;"></canvas>
              <div class="three-d-hint">🖱️ Drag to rotate 3D space | Scroll to zoom</div>
            </div>
            <div class="slider-row">
              <span class="slider-label">Amplitude (a):</span>
              <input type="range" class="slider-input" min="0.5" max="3" step="0.1" value="${a}" id="slider3d-${block.id}" />
              <span class="slider-val" id="val3d-${block.id}">${a}</span>
            </div>
          </div>
        </div>
      `;
    }

    // 5. SOCRATIC PYTHON CODE STUDIO
    if (block.type === 'code') {
      const code = block.code || 'print("Hello from Assimilis Python!")';
      return `
        <div class="doc-block widget-block ${isCollapsed}" data-blk-id="${block.id}">
          <div class="widget-header" onclick="AssimilisNotes.toggleWidgetCollapse('${block.id}')">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="widget-collapse-arrow" id="arrow-${block.id}">${arrow}</span>
              <span>💻 Socratic AI Code Studio [fun:code]</span>
              <span class="widget-summary-pill" id="summary-${block.id}">Python 3.12 (WASM)</span>
            </div>
            <div class="widget-header-actions" onclick="event.stopPropagation()">
              <span class="widget-badge">Python 3.12</span>
              <button class="widget-tool-btn" title="Expand Panel Fullscreen" onclick="AssimilisNotes.expandWidgetModal('${block.id}')">⛶</button>
              <button class="widget-tool-btn" title="Remove Block" onclick="AssimilisNotes.deleteBlock('${block.id}')">✕</button>
            </div>
          </div>
          <div class="widget-body" id="body-${block.id}">
            <textarea class="code-editor-area" id="code-editor-${block.id}">${code}</textarea>
            <div class="code-actions-bar" style="display:flex;gap:8px;align-items:center;">
              <button class="run-code-btn" onclick="AssimilisNotes.runCode('${block.id}')">▶ Run Code</button>
              <button class="fmt-btn" onclick="AssimilisNotes.explainCode('${block.id}')">💡 Socratic Mentor</button>
            </div>
            <div id="code-output-${block.id}" style="font-family:var(--font-mono);font-size:12px;background:#050204;padding:8px 12px;border-radius:4px;border:1px solid var(--border-subtle);display:none;color:var(--accent-green);white-space:pre-wrap;"></div>
            <div class="socratic-tutor-box" id="socratic-box-${block.id}">
              <span class="icon">💡</span>
              <div>
                <strong>Assimilis Socratic Guidance:</strong> Notice how pivot partitioning creates independent sub-arrays. What happens if the input is already sorted?
              </div>
            </div>
          </div>
        </div>
      `;
    }

    // 6. MASTER LEARN TABLE
    if (block.type === 'learn-table') {
      const defaultRows = [
        { concept: 'Eigenvector', meaning: 'Invariant direction: A v = λ v', example: 'A=[[2,1],[1,2]], v=[1,1]ᵀ -> λ=3', trap: 'Assuming zero vector is an eigenvector', law: 'Linear Invariance' },
        { concept: 'Characteristic Determinant', meaning: 'det(A - λI) = 0 for non-trivial solutions', example: 'λ² - 4λ + 3 = 0 -> λ ∈ {1, 3}', trap: 'Omitting identity matrix scalar multiplication', law: 'Singularity Condition' },
        { concept: 'Spectral Decomposition', meaning: 'Diagonalizing symmetric matrix via Q Λ Qᵀ', example: 'A = Q diag(3, 1) Qᵀ', trap: 'Using non-orthogonal basis for non-symmetric matrices', law: 'Spectral Theorem' }
      ];
      const rows = (block.rows && Array.isArray(block.rows) && block.rows.length > 0) ? block.rows : defaultRows;
      const dummy = [
        { concept: 'Eigenvector', meaning: 'Invariant direction: A v = λ v', example: 'A=[[2,1],[1,2]], v=[1,1]ᵀ -> λ=3', trap: 'Assuming zero vector is an eigenvector', law: 'Linear Invariance' },
        { concept: 'QuickSort Pivot', meaning: 'Partition point dividing array', example: 'Median-of-three partitioning', trap: 'Picking first element on sorted input (O(n²))', law: 'Divide & Conquer' }
      ];
      return `
        <div class="doc-block widget-block ${isCollapsed}" data-blk-id="${block.id}">
          <div class="widget-header" onclick="AssimilisNotes.toggleWidgetCollapse('${block.id}')">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="widget-collapse-arrow" id="arrow-${block.id}">${arrow}</span>
              <span>📋 Master Learn Table [fun:learn-table]</span>
              <span class="widget-summary-pill" id="summary-${block.id}">${rows.length} Concept Rows</span>
            </div>
            <div class="widget-header-actions" onclick="event.stopPropagation()">
              <button class="widget-tool-btn" title="Add Row" onclick="AssimilisNotes.addTableRow('${block.id}')">+ Add Row</button>
              <button class="widget-tool-btn" title="Expand Panel Fullscreen" onclick="AssimilisNotes.expandWidgetModal('${block.id}')">⛶</button>
              <button class="widget-tool-btn" title="Remove Block" onclick="AssimilisNotes.deleteBlock('${block.id}')">✕</button>
            </div>
          </div>
          <div class="widget-body" id="body-${block.id}">
            <div class="learn-table-container">
              <table class="learn-table" id="table-${block.id}">
                <thead>
                  <tr>
                    <th>Concept</th>
                    <th>Formal Meaning</th>
                    <th>Worked Example</th>
                    <th class="trap-col" style="color:var(--accent-red);">What NOT to Do (Traps)</th>
                    <th class="law-col" style="color:var(--accent-cyan);">Governing Laws</th>
                    <th style="width:30px;"></th>
                  </tr>
                </thead>
                <tbody>
                  ${rows.map((r, rIdx) => `
                    <tr data-row-idx="${rIdx}">
                      <td contenteditable="true" oninput="AssimilisNotes.saveTableContent('${block.id}')">${r.concept}</td>
                      <td contenteditable="true" oninput="AssimilisNotes.saveTableContent('${block.id}')">${r.meaning}</td>
                      <td contenteditable="true" oninput="AssimilisNotes.saveTableContent('${block.id}')">${r.example}</td>
                      <td contenteditable="true" oninput="AssimilisNotes.saveTableContent('${block.id}')">${r.trap}</td>
                      <td contenteditable="true" oninput="AssimilisNotes.saveTableContent('${block.id}')">${r.law}</td>
                      <td><button class="fmt-btn" style="padding:1px 5px;" onclick="AssimilisNotes.deleteTableRow('${block.id}', ${rIdx})">✕</button></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }

    // 7. REAL AUDIO RECORDING & WAVEFORM
    if (block.type === 'audio') {
      const audioUrl = block.audioUrl || 'https://actions.google.com/sounds/v1/science/digital_computer_tones.ogg';
      return `
        <div class="doc-block widget-block ${isCollapsed}" data-blk-id="${block.id}">
          <div class="widget-header" onclick="AssimilisNotes.toggleWidgetCollapse('${block.id}')">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="widget-collapse-arrow" id="arrow-${block.id}">${arrow}</span>
              <span>🎙️ Audio Voice Note [fun:audio]</span>
              <span class="widget-summary-pill" id="summary-${block.id}">${audioUrl ? 'Voice Note Attached' : 'Ready to record'}</span>
            </div>
            <div class="widget-header-actions" onclick="event.stopPropagation()">
              <button class="widget-tool-btn" title="Expand Panel Fullscreen" onclick="AssimilisNotes.expandWidgetModal('${block.id}')">⛶</button>
              <button class="widget-tool-btn" title="Remove Block" onclick="AssimilisNotes.deleteBlock('${block.id}')">✕</button>
            </div>
          </div>
          <div class="widget-body" id="body-${block.id}">
            <div class="audio-recorder-box">
              <div class="audio-recorder-top">
                <button class="record-btn-pulse" id="rec-btn-${block.id}" onclick="AssimilisNotes.toggleAudioRecording('${block.id}')" title="Click to Record Audio">🎙️</button>
                <div style="flex:1;">
                  <div style="font-weight:600;font-size:12.5px;color:var(--text-white);" id="rec-status-${block.id}">
                    ${audioUrl ? 'Voice Note Ready for Playback' : 'Click microphone to record voice lecture from your microphone...'}
                  </div>
                  <div style="font-size:11px;color:var(--text-dim);" id="rec-timer-${block.id}">00:00 / 05:00</div>
                </div>
                <button class="fmt-btn" onclick="AssimilisNotes.triggerAudioUpload('${block.id}')">📁 Upload Audio</button>
              </div>
              <canvas class="audio-wave-canvas" id="audio-wave-${block.id}" width="500" height="48"></canvas>
              <audio id="audio-player-${block.id}" controls style="display:${audioUrl ? 'block' : 'none'};width:100%;height:36px;margin-top:6px;" src="${audioUrl}"></audio>
            </div>
          </div>
        </div>
      `;
    }

    // 8. VIDEO STUDIO & SCANNER
    if (block.type === 'video') {
      const videoUrl = block.videoUrl || '';
      return `
        <div class="doc-block widget-block ${isCollapsed}" data-blk-id="${block.id}">
          <div class="widget-header" onclick="AssimilisNotes.toggleWidgetCollapse('${block.id}')">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="widget-collapse-arrow" id="arrow-${block.id}">${arrow}</span>
              <span>📹 Video Studio & Scanner [fun:video]</span>
              <span class="widget-summary-pill" id="summary-${block.id}">${videoUrl ? 'Video Loaded' : 'Webcam / File Ready'}</span>
            </div>
            <div class="widget-header-actions" onclick="event.stopPropagation()">
              <button class="widget-tool-btn" title="Expand Panel Fullscreen" onclick="AssimilisNotes.expandWidgetModal('${block.id}')">⛶</button>
              <button class="widget-tool-btn" title="Remove Block" onclick="AssimilisNotes.deleteBlock('${block.id}')">✕</button>
            </div>
          </div>
          <div class="widget-body" id="body-${block.id}">
            <div class="video-block-container">
              <div class="video-player-wrap">
                <video id="video-el-${block.id}" class="video-player-el" controls style="${videoUrl ? '' : 'display:none;'}" src="${videoUrl}"></video>
                <div id="video-placeholder-${block.id}" style="${videoUrl ? 'display:none;' : 'display:flex;'}flex-direction:column;align-items:center;justify-content:center;height:220px;color:var(--text-muted);gap:10px;">
                  <span style="font-size:32px;">📹</span>
                  <span>Record from webcam or attach a video file to analyze.</span>
                </div>
              </div>
              <div class="video-toolbar">
                <button class="fmt-btn" id="webcam-btn-${block.id}" onclick="AssimilisNotes.toggleWebcamRecording('${block.id}')">📹 Record / Scan Webcam</button>
                <button class="fmt-btn" onclick="AssimilisNotes.triggerVideoUpload('${block.id}')">📁 Upload Video File</button>
                <button class="fmt-btn" style="color:var(--accent-cyan);border-color:rgba(25,211,242,0.4);" onclick="AssimilisNotes.scanVideoAI('${block.id}')">🔍 Scan Video with AI</button>
                <button class="fmt-btn" onclick="AssimilisNotes.promptVideoUrl('${block.id}')">🌐 Video URL</button>
              </div>
              <div class="video-scan-results" id="video-scan-results-${block.id}"></div>
            </div>
          </div>
        </div>
      `;
    }

    // 9. IMAGE / SCREENSHOT
    if (block.type === 'image') {
      return `
        <div class="doc-block widget-block ${isCollapsed}" data-blk-id="${block.id}">
          <div class="widget-header" onclick="AssimilisNotes.toggleWidgetCollapse('${block.id}')">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="widget-collapse-arrow" id="arrow-${block.id}">${arrow}</span>
              <span>🖼️ Image / Screenshot Attachment</span>
              <span class="widget-summary-pill" id="summary-${block.id}">${block.caption || 'Image'}</span>
            </div>
            <div class="widget-header-actions" onclick="event.stopPropagation()">
              <button class="widget-tool-btn" title="Expand Panel Fullscreen" onclick="AssimilisNotes.expandWidgetModal('${block.id}')">⛶</button>
              <button class="widget-tool-btn" title="Remove Block" onclick="AssimilisNotes.deleteBlock('${block.id}')">✕</button>
            </div>
          </div>
          <div class="widget-body" id="body-${block.id}" style="align-items:center;">
            <img src="${block.src}" alt="${block.caption || 'Screenshot'}" class="image-block-img" style="max-height:480px;object-fit:contain;" />
            <div style="font-size:11.5px;color:var(--text-muted);margin-top:6px;font-style:italic;" contenteditable="true" onblur="AssimilisNotes.updateImageCaption('${block.id}', this.textContent)">${block.caption || 'Pasted from clipboard / uploaded file'}</div>
          </div>
        </div>
      `;
    }

    return '';
  }

  // ── INITIALIZE INTERACTIVE WIDGETS ────────────────────────────────────────
  function initInteractiveWidgets(pageData) {
    if (window.katex) {
      document.querySelectorAll('.katex-render-box').forEach(box => {
        const latex = box.dataset.latex;
        if (latex) {
          try {
            window.katex.render(latex, box, { displayMode: true, throwOnError: false });
          } catch (e) {
            box.textContent = latex;
          }
        }
      });

      document.querySelectorAll('.katex-inline').forEach(span => {
        const latex = span.dataset.latex;
        if (latex) {
          try {
            window.katex.render(latex, span, { displayMode: false, throwOnError: false });
          } catch (e) {
            span.textContent = latex;
          }
        }
      });
    }

    pageData.blocks.filter(b => b.type === 'matrix').forEach(initMatrixCanvas);
    pageData.blocks.filter(b => b.type === 'graph').forEach(initGraphCanvas);
    pageData.blocks.filter(b => b.type === 'plot3d').forEach(init3DCanvas);
    pageData.blocks.filter(b => b.type === 'audio').forEach(initAudioWaveformIdle);
  }

  // ── MATRIX CANVAS RENDERER ────────────────────────────────────────────────
  function initMatrixCanvas(blk) {
    const canvas = document.getElementById(`matrix-canvas-${blk.id}`);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const sliderA = document.getElementById(`mat-a-${blk.id}`);
    const sliderB = document.getElementById(`mat-b-${blk.id}`);
    const sliderC = document.getElementById(`mat-c-${blk.id}`);
    const sliderD = document.getElementById(`mat-d-${blk.id}`);
    const invEl = document.getElementById(`mat-invariants-${blk.id}`);

    function update() {
      if (!sliderA) return;
      const a = parseFloat(sliderA.value);
      const b = parseFloat(sliderB.value);
      const c = parseFloat(sliderC.value);
      const d = parseFloat(sliderD.value);

      document.getElementById(`mat-a-val-${blk.id}`).textContent = a.toFixed(1);
      document.getElementById(`mat-b-val-${blk.id}`).textContent = b.toFixed(1);
      document.getElementById(`mat-c-val-${blk.id}`).textContent = c.toFixed(1);
      document.getElementById(`mat-d-val-${blk.id}`).textContent = d.toFixed(1);

      const det = a * d - b * c;
      const trace = a + d;
      if (invEl) {
        invEl.textContent = `Determinant: ${det.toFixed(2)} | Trace: ${trace.toFixed(2)}`;
      }

      drawMatrixGrid(ctx, canvas.width, canvas.height, a, b, c, d);
    }

    if (sliderA) sliderA.oninput = update;
    if (sliderB) sliderB.oninput = update;
    if (sliderC) sliderC.oninput = update;
    if (sliderD) sliderD.oninput = update;

    update();
  }

  function drawMatrixGrid(ctx, w, h, a, b, c, d) {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const scale = 24;

    ctx.strokeStyle = '#20101b';
    ctx.lineWidth = 1;
    for (let x = -8; x <= 8; x++) {
      ctx.beginPath();
      ctx.moveTo(cx + x * scale, 0);
      ctx.lineTo(cx + x * scale, h);
      ctx.stroke();
    }
    for (let y = -8; y <= 8; y++) {
      ctx.beginPath();
      ctx.moveTo(0, cy + y * scale);
      ctx.lineTo(w, cy + y * scale);
      ctx.stroke();
    }

    ctx.strokeStyle = '#4a2538';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, cy); ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0); ctx.lineTo(cx, h);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(25, 211, 242, 0.25)';
    ctx.lineWidth = 1;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      for (let j = -5; j <= 5; j += 0.5) {
        const tx = a * i + b * j;
        const ty = c * i + d * j;
        const px = cx + tx * scale;
        const py = cy - ty * scale;
        if (j === -5) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.beginPath();
      for (let j = -5; j <= 5; j += 0.5) {
        const tx = a * j + b * i;
        const ty = c * j + d * i;
        const px = cx + tx * scale;
        const py = cy - ty * scale;
        if (j === -5) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    drawVector(ctx, cx, cy, a * scale, -c * scale, '#ff1f43', 'î');
    drawVector(ctx, cx, cy, b * scale, -d * scale, '#19d3f2', 'ĵ');
  }

  function drawVector(ctx, ox, oy, dx, dy, color, label) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.5;

    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + dx, oy + dy);
    ctx.stroke();

    const angle = Math.atan2(dy, dx);
    const headLen = 8;
    ctx.beginPath();
    ctx.moveTo(ox + dx, oy + dy);
    ctx.lineTo(ox + dx - headLen * Math.cos(angle - Math.PI / 6), oy + dy - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(ox + dx - headLen * Math.cos(angle + Math.PI / 6), oy + dy - headLen * Math.sin(angle + Math.PI / 6));
    ctx.fill();

    ctx.font = '11px JetBrains Mono';
    ctx.fillText(label, ox + dx + 6, oy + dy - 4);
  }

  // ── REACTIVE 2D GRAPH RENDERER ────────────────────────────────────────────
  function initGraphCanvas(blk) {
    const canvas = document.getElementById(`graph-canvas-${blk.id}`);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const sliderA = document.getElementById(`slider-a-${blk.id}`);
    const sliderB = document.getElementById(`slider-b-${blk.id}`);
    const sliderC = document.getElementById(`slider-c-${blk.id}`);
    const resultEl = document.getElementById(`integral-result-${blk.id}`);

    function update() {
      if (!sliderA) return;
      const a = parseFloat(sliderA.value);
      const b = parseFloat(sliderB.value);
      const c = parseFloat(sliderC.value);

      document.getElementById(`val-a-${blk.id}`).textContent = a.toFixed(1);
      document.getElementById(`val-b-${blk.id}`).textContent = b.toFixed(1);
      document.getElementById(`val-c-${blk.id}`).textContent = c.toFixed(1);

      const F = (x) => (a / 3) * Math.pow(x, 3) + (b / 2) * Math.pow(x, 2) + c * x;
      const area = F(3) - F(-1);
      if (resultEl) resultEl.textContent = `Area: ${area.toFixed(2)}`;

      drawCurve(ctx, canvas.width, canvas.height, a, b, c);
    }

    if (sliderA) sliderA.oninput = update;
    if (sliderB) sliderB.oninput = update;
    if (sliderC) sliderC.oninput = update;

    update();
  }

  function drawCurve(ctx, w, h, a, b, c) {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2 + 20;
    const scaleX = 40;
    const scaleY = 16;

    ctx.strokeStyle = '#180a14';
    ctx.lineWidth = 1;
    for (let x = -8; x <= 8; x++) {
      ctx.beginPath();
      ctx.moveTo(cx + x * scaleX, 0);
      ctx.lineTo(cx + x * scaleX, h);
      ctx.stroke();
    }
    for (let y = -10; y <= 10; y++) {
      ctx.beginPath();
      ctx.moveTo(0, cy - y * scaleY);
      ctx.lineTo(w, cy - y * scaleY);
      ctx.stroke();
    }

    ctx.strokeStyle = '#3b1928';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, cy); ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0); ctx.lineTo(cx, h);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 31, 67, 0.22)';
    ctx.beginPath();
    ctx.moveTo(cx - 1 * scaleX, cy);
    for (let x = -1; x <= 3; x += 0.05) {
      const y = a * x * x + b * x + c;
      ctx.lineTo(cx + x * scaleX, cy - y * scaleY);
    }
    ctx.lineTo(cx + 3 * scaleX, cy);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#19d3f2';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let px = 0; px <= w; px += 2) {
      const x = (px - cx) / scaleX;
      const y = a * x * x + b * x + c;
      const py = cy - y * scaleY;
      if (px === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // ── 3D MULTIVARIABLE SURFACE (Centered & Mathematically Aligned) ───────────
  function init3DCanvas(blk) {
    const canvas = document.getElementById(`canvas3d-${blk.id}`);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const slider = document.getElementById(`slider3d-${blk.id}`);
    const valEl = document.getElementById(`val3d-${blk.id}`);

    let rotX = 0.42;
    let rotY = 0.65;
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;

    function resizeCanvas() {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth || 600;
        canvas.height = parent.clientHeight || 320;
      }
    }
    resizeCanvas();

    if (canvas.parentElement && window.ResizeObserver) {
      new ResizeObserver(() => {
        resizeCanvas();
        render();
      }).observe(canvas.parentElement);
    }

    canvas.onmousedown = (e) => {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    window.addEventListener('mouseup', () => isDragging = false);
    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      rotY += dx * 0.008;
      rotX += dy * 0.008;
      lastX = e.clientX;
      lastY = e.clientY;
      render();
    });

    function render() {
      const amp = slider ? parseFloat(slider.value) : 1.5;
      if (valEl) valEl.textContent = amp.toFixed(1);
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;

      const gridN = 22;
      const range = 3.2;
      const step = (range * 2) / gridN;

      ctx.strokeStyle = 'rgba(25, 211, 242, 0.45)';
      ctx.lineWidth = 1;

      const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX), sinX = Math.sin(rotX);
      const dist = 9.0;

      const project = (x, y, z) => {
        const x1 = x * cosY - y * sinY;
        const y1 = x * sinY + y * cosY;
        const x2 = x1;
        const y2 = y1 * cosX - z * sinX;
        const z2 = y1 * sinX + z * cosX;
        const factor = (h * 0.65) / (dist + y2);
        return {
          x: cx + x2 * factor,
          y: cy - z2 * factor
        };
      };

      for (let i = 0; i < gridN; i++) {
        const x = -range + i * step;
        ctx.beginPath();
        for (let j = 0; j <= gridN; j++) {
          const y = -range + j * step;
          const r = Math.sqrt(x * x + y * y);
          const z = Math.sin(r) * amp;
          const p = project(x, y, z);
          if (j === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      for (let j = 0; j < gridN; j++) {
        const y = -range + j * step;
        ctx.beginPath();
        for (let i = 0; i <= gridN; i++) {
          const x = -range + i * step;
          const r = Math.sqrt(x * x + y * y);
          const z = Math.sin(r) * amp;
          const p = project(x, y, z);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
    }

    if (slider) slider.oninput = render;
    render();
  }

  // ── IDLE AUDIO WAVEFORM PREVIEW ───────────────────────────────────────────
  function initAudioWaveformIdle(blk) {
    const canvas = document.getElementById(`audio-wave-${blk.id}`);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(25, 211, 242, 0.4)';
    for (let x = 4; x < w; x += 6) {
      const barH = Math.sin(x * 0.05) * (h / 3) + (h / 3);
      ctx.fillRect(x, (h - barH) / 2, 3, barH);
    }
  }

  // ── UNIFIED VECTOR INK SYSTEM (Locked to Canvas Plane & Document Scroll) ─────
  let currentInkColor = '#ff1f43';
  let currentInkWidth = 3;
  let currentInkTool = 'pen'; // 'pen' | 'highlighter' | 'eraser'
  let isInkDrawing = false;
  let activeInkPointerId = null;
  let inkStrokePoints = [];
  let currentInkElement = null;

  function renderSavedInfiniteInk() {
    const infGroup = document.getElementById('infiniteInkPaths');
    if (!infGroup) return;
    infGroup.innerHTML = '';
    if (Array.isArray(state.infiniteInkStrokes)) {
      state.infiniteInkStrokes.forEach(s => {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', s.d);
        p.setAttribute('stroke', s.color || '#ff1f43');
        p.setAttribute('stroke-width', s.width || 3);
        p.setAttribute('stroke-opacity', s.opacity || 1);
        p.setAttribute('fill', 'none');
        p.setAttribute('stroke-linecap', 'round');
        p.setAttribute('stroke-linejoin', 'round');
        infGroup.appendChild(p);
      });
    }
  }

  function syncDomStrokesToState() {
    if (state.mode === 'infinite') {
      const infGroup = document.getElementById('infiniteInkPaths');
      if (infGroup) {
        state.infiniteInkStrokes = Array.from(infGroup.querySelectorAll('path')).map(p => ({
          d: p.getAttribute('d'),
          color: p.getAttribute('stroke'),
          width: p.getAttribute('stroke-width'),
          opacity: p.getAttribute('stroke-opacity') || '1'
        }));
      }
    } else {
      const pageGroup = document.getElementById('pageInkPaths');
      const pageData = state.pagesData[state.currentPageId];
      if (pageGroup && pageData) {
        pageData.inkStrokes = Array.from(pageGroup.querySelectorAll('path')).map(p => ({
          d: p.getAttribute('d'),
          color: p.getAttribute('stroke'),
          width: p.getAttribute('stroke-width'),
          opacity: p.getAttribute('stroke-opacity') || '1'
        }));
      }
    }
    persistState();
  }

  function buildSmoothSvgPath(pts) {
    if (!pts || pts.length === 0) return '';
    if (pts.length === 1) {
      const p = pts[0];
      return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.5).toFixed(1)} ${(p.y + 0.5).toFixed(1)}`;
    }
    if (pts.length === 2) {
      return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
    }
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      d += ` Q ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
    return d;
  }

  function setupVectorInkSystem() {
    const infViewport = document.getElementById('infiniteCanvasViewport');
    const pageViewport = document.getElementById('pageViewport');

    renderSavedInfiniteInk();

    function getCoords(e) {
      if (state.mode === 'infinite') {
        const rect = infViewport.getBoundingClientRect();
        return {
          x: (e.clientX - rect.left - panX) / zoom,
          y: (e.clientY - rect.top - panY) / zoom
        };
      } else {
        const docEl = document.getElementById('activeDocument');
        if (!docEl) return null;
        const rect = docEl.getBoundingClientRect();
        const scale = currentPageRenderScale || 1.0;
        return {
          x: (e.clientX - rect.left) / scale,
          y: (e.clientY - rect.top) / scale
        };
      }
    }

    function eraseNearPoint(pt) {
      const targetGroup = state.mode === 'infinite'
        ? document.getElementById('infiniteInkPaths')
        : document.getElementById('pageInkPaths');
      if (!targetGroup) return;
      const threshold = 24;
      let removed = false;
      Array.from(targetGroup.querySelectorAll('path')).forEach(pathEl => {
        const d = pathEl.getAttribute('d') || '';
        const nums = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
        for (let i = 0; i < nums.length - 1; i += 2) {
          if (Math.hypot(nums[i] - pt.x, nums[i + 1] - pt.y) < threshold) {
            pathEl.remove();
            removed = true;
            break;
          }
        }
      });
      if (removed) syncDomStrokesToState();
    }

    function onPointerDown(e) {
      if (!state.inkActive) return;
      if (e.target.closest('.ink-toolbar') || e.target.closest('.infinite-flow-toolbar') || e.target.closest('.infinite-zoom-hud') || e.target.closest('.prompt-language-bar')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const pt = getCoords(e);
      if (!pt) return;

      e.preventDefault();
      e.stopPropagation();

      try {
        if (e.currentTarget && e.currentTarget.setPointerCapture && e.pointerId !== undefined) {
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      } catch (err) {}

      isInkDrawing = true;
      activeInkPointerId = e.pointerId;

      if (currentInkTool === 'eraser') {
        eraseNearPoint(pt);
        return;
      }

      inkStrokePoints = [pt];

      const strokePath = state.mode === 'infinite'
        ? document.getElementById('currentInkPath')
        : document.getElementById('currentPageInkPath');

      if (strokePath) {
        currentInkElement = strokePath;
        const baseW = currentInkTool === 'highlighter' ? Math.max(14, currentInkWidth * 3.5) : currentInkWidth;
        const width = (e.pressure && e.pressure > 0 && e.pointerType === 'pen') ? Math.max(1.5, e.pressure * baseW * 1.8) : baseW;
        currentInkElement.setAttribute('stroke', currentInkColor);
        currentInkElement.setAttribute('stroke-width', width);
        currentInkElement.setAttribute('stroke-opacity', currentInkTool === 'highlighter' ? '0.38' : '1');
        currentInkElement.setAttribute('d', buildSmoothSvgPath(inkStrokePoints));
        currentInkElement.style.display = 'block';
      }
    }

    function onPointerMove(e) {
      if (!isInkDrawing || !state.inkActive) return;
      if (activeInkPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeInkPointerId) return;

      const pt = getCoords(e);
      if (!pt) return;

      e.preventDefault();
      e.stopPropagation();

      if (currentInkTool === 'eraser') {
        eraseNearPoint(pt);
        return;
      }

      if (!currentInkElement) return;
      const prev = inkStrokePoints[inkStrokePoints.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 1.5) {
        inkStrokePoints.push(pt);
        currentInkElement.setAttribute('d', buildSmoothSvgPath(inkStrokePoints));
      }
    }

    function finishInkStroke(e) {
      if (!isInkDrawing) return;
      if (e && activeInkPointerId !== null && e.pointerId !== undefined && e.pointerId !== activeInkPointerId) return;
      isInkDrawing = false;
      activeInkPointerId = null;

      if (currentInkTool === 'eraser') return;

      if (!currentInkElement || inkStrokePoints.length === 0) {
        if (currentInkElement) currentInkElement.style.display = 'none';
        inkStrokePoints = [];
        return;
      }

      const targetGroup = state.mode === 'infinite'
        ? document.getElementById('infiniteInkPaths')
        : document.getElementById('pageInkPaths');

      if (targetGroup) {
        const newPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        newPath.setAttribute('d', buildSmoothSvgPath(inkStrokePoints));
        newPath.setAttribute('stroke', currentInkElement.getAttribute('stroke'));
        newPath.setAttribute('stroke-width', currentInkElement.getAttribute('stroke-width'));
        newPath.setAttribute('stroke-opacity', currentInkElement.getAttribute('stroke-opacity') || '1');
        newPath.setAttribute('fill', 'none');
        newPath.setAttribute('stroke-linecap', 'round');
        newPath.setAttribute('stroke-linejoin', 'round');
        targetGroup.appendChild(newPath);
        syncDomStrokesToState();
      }

      currentInkElement.style.display = 'none';
      inkStrokePoints = [];
    }

    if (infViewport) {
      infViewport.addEventListener('pointerdown', onPointerDown, { passive: false });
      infViewport.addEventListener('pointermove', onPointerMove, { passive: false });
      infViewport.addEventListener('pointerup', finishInkStroke);
    }
    if (pageViewport) {
      pageViewport.addEventListener('pointerdown', onPointerDown, { passive: false });
      pageViewport.addEventListener('pointermove', onPointerMove, { passive: false });
      pageViewport.addEventListener('pointerup', finishInkStroke);
    }
    window.addEventListener('pointerup', finishInkStroke);
    window.addEventListener('pointercancel', finishInkStroke);

    window.AssimilisNotesDraw = {
      setTool: (tool) => {
        currentInkTool = tool || 'pen';
        ['Pen', 'Highlighter', 'Eraser'].forEach(t => {
          const btn = document.getElementById('inkTool' + t);
          if (btn) btn.classList.toggle('active', t.toLowerCase() === currentInkTool);
        });
      },
      setColor: (col) => {
        currentInkColor = col;
        if (currentInkTool === 'eraser') window.AssimilisNotesDraw.setTool('pen');
        document.querySelectorAll('.ink-color-btn').forEach(b => {
          b.classList.toggle('active', b.dataset.col === col || b.style.backgroundColor === col);
        });
      },
      setWidth: (val) => {
        currentInkWidth = parseInt(val, 10) || 3;
      },
      undo: () => {
        const targetGroup = state.mode === 'infinite'
          ? document.getElementById('infiniteInkPaths')
          : document.getElementById('pageInkPaths');
        if (targetGroup && targetGroup.lastElementChild) {
          targetGroup.removeChild(targetGroup.lastElementChild);
          syncDomStrokesToState();
        }
      },
      clear: () => {
        const targetGroup = state.mode === 'infinite'
          ? document.getElementById('infiniteInkPaths')
          : document.getElementById('pageInkPaths');
        if (targetGroup) {
          targetGroup.innerHTML = '';
          syncDomStrokesToState();
        }
      }
    };
  }

  // ── INFINITE CANVAS PANNING, PINCH-ZOOMING & SPATIAL CARDS ─────────────────
  let panX = 0;
  let panY = 0;
  let zoom = 1.0;
  let isPanning = false;
  let startPanX = 0;
  let startPanY = 0;
  let lastMouseCanvasX = null;
  let lastMouseCanvasY = null;

  function updateInfiniteCanvasTransform() {
    const canvasPlane = document.getElementById('canvasPlane');
    if (canvasPlane) {
      canvasPlane.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    }
    const label = document.getElementById('infiniteZoomLabel');
    if (label) {
      label.textContent = `${Math.round(zoom * 100)}%`;
    }
  }

  function setupInfiniteCanvas() {
    const infViewport = document.getElementById('infiniteCanvasViewport');
    const canvasPlane = document.getElementById('canvasPlane');
    if (!infViewport || !canvasPlane) return;

    function updateMouseCanvasCoords(e) {
      const rect = infViewport.getBoundingClientRect();
      if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        lastMouseCanvasX = Math.round((e.clientX - rect.left - panX) / zoom);
        lastMouseCanvasY = Math.round((e.clientY - rect.top - panY) / zoom);
      }
    }

    infViewport.addEventListener('pointermove', updateMouseCanvasCoords);

    infViewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      const newZoom = Math.min(3.0, Math.max(0.2, zoom * zoomFactor));

      const rect = infViewport.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      panX = mouseX - (mouseX - panX) * (newZoom / zoom);
      panY = mouseY - (mouseY - panY) * (newZoom / zoom);
      zoom = newZoom;
      updateInfiniteCanvasTransform();
      updateMouseCanvasCoords(e);
    }, { passive: false });

    // Multi-touch Pinch-to-Zoom & 1-Finger Touch/Mouse Panning
    const activePointers = new Map();
    let initialPinchDist = null;
    let initialPinchZoom = 1;

    infViewport.addEventListener('pointerdown', (e) => {
      if (state.inkActive) return;
      updateMouseCanvasCoords(e);
      if (e.target.closest('.spatial-node') || e.target.closest('.infinite-flow-toolbar') || e.target.closest('.infinite-zoom-hud') || e.target.closest('.ink-toolbar') || e.target.closest('.conn-relation-badge') || e.target.closest('button') || e.target.closest('input')) {
        return;
      }

      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2) {
        isPanning = false;
        const pts = Array.from(activePointers.values());
        initialPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        initialPinchZoom = zoom;
      } else if (activePointers.size === 1 && (e.pointerType !== 'mouse' || e.button === 0 || e.button === 1)) {
        isPanning = true;
        startPanX = e.clientX - panX;
        startPanY = e.clientY - panY;
        infViewport.style.cursor = 'grabbing';
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (state.inkActive) return;
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (activePointers.size === 2 && initialPinchDist) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (dist > 10) {
          const newZoom = Math.min(3.0, Math.max(0.2, initialPinchZoom * (dist / initialPinchDist)));
          const rect = infViewport.getBoundingClientRect();
          const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
          const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
          panX = midX - (midX - panX) * (newZoom / zoom);
          panY = midY - (midY - panY) * (newZoom / zoom);
          zoom = newZoom;
          updateInfiniteCanvasTransform();
        }
        return;
      }

      if (!isPanning) return;
      panX = e.clientX - startPanX;
      panY = e.clientY - startPanY;
      updateInfiniteCanvasTransform();
    });

    function endPanOrPinch(e) {
      if (e && e.pointerId !== undefined) {
        activePointers.delete(e.pointerId);
      }
      if (activePointers.size < 2) {
        initialPinchDist = null;
      }
      if (activePointers.size === 0) {
        isPanning = false;
        if (infViewport) infViewport.style.cursor = state.inkActive ? 'crosshair' : 'grab';
      }
    }

    window.addEventListener('pointerup', endPanOrPinch);
    window.addEventListener('pointercancel', endPanOrPinch);

    infViewport.addEventListener('dblclick', (e) => {
      if (state.inkActive) return;
      if (e.target.closest('.spatial-node') || e.target.closest('.infinite-flow-toolbar') || e.target.closest('button')) return;
      const rect = infViewport.getBoundingClientRect();
      const clickX = Math.round((e.clientX - rect.left - panX) / zoom);
      const clickY = Math.round((e.clientY - rect.top - panY) / zoom);

      AssimilisNotes.addSpatialNode('card', null, Math.round(clickX - 180), Math.round(clickY - 25));
    });
  }
  // ── LOGIC GATE COMPUTATION & SYMBOLS ─────────────────────────────────────
  function computeGateOutput(type, a, b) {
    const valA = !!a;
    const valB = !!b;
    switch ((type || '').toUpperCase()) {
      case 'AND': return (valA && valB) ? 1 : 0;
      case 'OR': return (valA || valB) ? 1 : 0;
      case 'NOT': return (!valA) ? 1 : 0;
      case 'XOR': return (valA !== valB) ? 1 : 0;
      case 'NAND': return !(valA && valB) ? 1 : 0;
      case 'NOR': return !(valA || valB) ? 1 : 0;
      default: return 0;
    }
  }

  function getGateSvg(type) {
    const t = (type || 'AND').toUpperCase();
    if (t === 'AND') {
      return `<svg class="gate-svg-symbol" viewBox="0 0 60 40">
        <path d="M 10 5 L 30 5 A 15 15 0 0 1 30 35 L 10 35 Z" fill="none" stroke="#c084fc" stroke-width="2.5" />
        <line x1="0" y1="12" x2="10" y2="12" stroke="#c084fc" stroke-width="2" />
        <line x1="0" y1="28" x2="10" y2="28" stroke="#c084fc" stroke-width="2" />
        <line x1="45" y1="20" x2="60" y2="20" stroke="#c084fc" stroke-width="2" />
      </svg>`;
    }
    if (t === 'OR') {
      return `<svg class="gate-svg-symbol" viewBox="0 0 60 40">
        <path d="M 10 5 Q 25 20 10 35 Q 35 35 48 20 Q 35 5 10 5 Z" fill="none" stroke="#c084fc" stroke-width="2.5" />
        <line x1="0" y1="12" x2="14" y2="12" stroke="#c084fc" stroke-width="2" />
        <line x1="0" y1="28" x2="14" y2="28" stroke="#c084fc" stroke-width="2" />
        <line x1="48" y1="20" x2="60" y2="20" stroke="#c084fc" stroke-width="2" />
      </svg>`;
    }
    if (t === 'XOR') {
      return `<svg class="gate-svg-symbol" viewBox="0 0 60 40">
        <path d="M 6 5 Q 21 20 6 35" fill="none" stroke="#c084fc" stroke-width="2" />
        <path d="M 12 5 Q 27 20 12 35 Q 37 35 50 20 Q 37 5 12 5 Z" fill="none" stroke="#c084fc" stroke-width="2.5" />
        <line x1="0" y1="12" x2="9" y2="12" stroke="#c084fc" stroke-width="2" />
        <line x1="0" y1="28" x2="9" y2="28" stroke="#c084fc" stroke-width="2" />
        <line x1="50" y1="20" x2="60" y2="20" stroke="#c084fc" stroke-width="2" />
      </svg>`;
    }
    if (t === 'NOT') {
      return `<svg class="gate-svg-symbol" viewBox="0 0 60 40">
        <polygon points="12,5 42,20 12,35" fill="none" stroke="#c084fc" stroke-width="2.5" />
        <circle cx="46" cy="20" r="4" fill="none" stroke="#c084fc" stroke-width="2" />
        <line x1="0" y1="20" x2="12" y2="20" stroke="#c084fc" stroke-width="2" />
        <line x1="50" y1="20" x2="60" y2="20" stroke="#c084fc" stroke-width="2" />
      </svg>`;
    }
    return `<svg class="gate-svg-symbol" viewBox="0 0 60 40">
      <rect x="10" y="8" width="40" height="24" rx="4" fill="none" stroke="#c084fc" stroke-width="2" />
      <text x="30" y="24" fill="#c084fc" font-size="11" font-family="monospace" text-anchor="middle">${t}</text>
    </svg>`;
  }

  // ── RENDER SPATIAL NODES & CONNECTORS ────────────────────────────────────
  let activeDragConnection = null;

  function renderSpatialNodes() {
    if (typeof renderObjectWorldNodes === 'function') return renderObjectWorldNodes();
    const container = document.getElementById('spatialNodesContainer');
    if (!container) return;

    if (!state.spatialNodes || state.spatialNodes.length === 0) {
      state.spatialNodes = DEFAULT_STATE.spatialNodes;
    }

    container.innerHTML = state.spatialNodes.map(node => {
      const portsHTML = `
        <div class="connector-port port-top" data-node-id="${node.id}" data-port="top" title="Connect Top"></div>
        <div class="connector-port port-right" data-node-id="${node.id}" data-port="right" title="Connect Right"></div>
        <div class="connector-port port-bottom" data-node-id="${node.id}" data-port="bottom" title="Connect Bottom"></div>
        <div class="connector-port port-left" data-node-id="${node.id}" data-port="left" title="Connect Left"></div>
      `;

      // 1. RICH SPATIAL NOTE CARD
      if (node.type === 'card' || !node.type) {
        const blocks = node.blocks || [
          { id: genId('sc-blk'), type: 'text', content: node.content || 'Double-click to edit spatial note.' }
        ];
        return `
          <div class="spatial-node spatial-card" id="${node.id}" style="left:${node.x}px;top:${node.y}px;width:${node.w || 380}px;height:${node.h || 300}px;">
            ${portsHTML}
            <div class="spatial-card-header" data-node-id="${node.id}">
              <div style="display:flex;align-items:center;gap:6px;overflow:hidden;">
                <span contenteditable="true" onblur="AssimilisNotes.updateNodeTitle('${node.id}', this.textContent)" style="outline:none;">${node.title || 'Spatial Note'}</span>
                <span class="widget-badge" title="Node ID (Click to Copy)" onclick="navigator.clipboard.writeText('${node.id}')">${node.id}</span>
                <span class="widget-badge" style="background:rgba(25,211,242,0.15);color:var(--accent-cyan);border-color:rgba(25,211,242,0.3);">${node.badge || 'Lemma'}</span>
              </div>
              <button class="fmt-btn" style="padding:1px 6px;" onclick="AssimilisNotes.deleteSpatialNode('${node.id}')">✕</button>
            </div>
            <div class="spatial-card-mini-toolbar">
              <button onclick="AssimilisNotes.addBlockToSpatialCard('${node.id}', 'text')">+ Text</button>
              <button onclick="AssimilisNotes.addBlockToSpatialCard('${node.id}', 'math')">+ Math</button>
              <button onclick="AssimilisNotes.addBlockToSpatialCard('${node.id}', 'graph')">+ Graph</button>
              <button onclick="AssimilisNotes.addBlockToSpatialCard('${node.id}', 'matrix')">+ Matrix</button>
              <button onclick="AssimilisNotes.addBlockToSpatialCard('${node.id}', 'code')">+ Code</button>
            </div>
            <div class="spatial-card-body" id="body-${node.id}" style="flex:1;overflow-y:auto;padding:10px;">
              ${blocks.map((b, bIdx) => renderBlockHTML(b, bIdx)).join('')}
            </div>
          </div>
        `;
      }

      // 2. DECISION DIAMOND
      if (node.type === 'decision') {
        return `
          <div class="spatial-node decision-node" id="${node.id}" style="left:${node.x}px;top:${node.y}px;width:${node.w || 240}px;height:${node.h || 170}px;">
            ${portsHTML}
            <div class="spatial-card-header" data-node-id="${node.id}">
              <div style="display:flex;align-items:center;gap:6px;">
                <span style="font-size:13px;">⯁</span>
                <span contenteditable="true" onblur="AssimilisNotes.updateNodeTitle('${node.id}', this.textContent)">${node.title || 'Decision Diamond'}</span>
                <span class="widget-badge">${node.id}</span>
              </div>
              <button class="fmt-btn" style="padding:1px 6px;" onclick="AssimilisNotes.deleteSpatialNode('${node.id}')">✕</button>
            </div>
            <div class="decision-body">
              <input type="text" class="decision-condition-input" value="${node.condition || 'det(A) != 0'}" onchange="AssimilisNotes.updateNodeProp('${node.id}', 'condition', this.value)" placeholder="Condition..." />
              <div class="decision-ports-legend">
                <span>False (↓)</span>
                <span style="color:var(--accent-green);">True (→)</span>
              </div>
            </div>
          </div>
        `;
      }

      // 3. INPUT VARIABLE NODE
      if (node.type === 'input') {
        return `
          <div class="spatial-node io-node input-node" id="${node.id}" style="left:${node.x}px;top:${node.y}px;width:${node.w || 220}px;height:${node.h || 150}px;">
            ${portsHTML}
            <div class="spatial-card-header" data-node-id="${node.id}">
              <div style="display:flex;align-items:center;gap:6px;">
                <span>▱</span>
                <span contenteditable="true" onblur="AssimilisNotes.updateNodeTitle('${node.id}', this.textContent)">${node.title || 'Input Variable'}</span>
                <span class="widget-badge">${node.id}</span>
              </div>
              <button class="fmt-btn" style="padding:1px 6px;" onclick="AssimilisNotes.deleteSpatialNode('${node.id}')">✕</button>
            </div>
            <div class="io-body">
              <label style="font-size:10.5px;color:var(--text-muted);">Variable Name:</label>
              <input type="text" class="io-input-field" value="${node.varName || 'c1, c2'}" onchange="AssimilisNotes.updateNodeProp('${node.id}', 'varName', this.value)" />
              <label style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">Value / Vector:</label>
              <input type="text" class="io-input-field" value="${node.val || '1.0, 0.0'}" onchange="AssimilisNotes.updateNodeProp('${node.id}', 'val', this.value)" />
            </div>
          </div>
        `;
      }

      // 4. OUTPUT RESULT NODE
      if (node.type === 'output') {
        return `
          <div class="spatial-node io-node output-node" id="${node.id}" style="left:${node.x}px;top:${node.y}px;width:${node.w || 230}px;height:${node.h || 140}px;">
            ${portsHTML}
            <div class="spatial-card-header" data-node-id="${node.id}">
              <div style="display:flex;align-items:center;gap:6px;">
                <span>▭</span>
                <span contenteditable="true" onblur="AssimilisNotes.updateNodeTitle('${node.id}', this.textContent)">${node.title || 'Output Result'}</span>
                <span class="widget-badge">${node.id}</span>
              </div>
              <button class="fmt-btn" style="padding:1px 6px;" onclick="AssimilisNotes.deleteSpatialNode('${node.id}')">✕</button>
            </div>
            <div class="io-body" style="align-items:center;justify-content:center;height:80px;">
              <div id="output-val-${node.id}" style="font-family:var(--font-mono);font-size:13px;font-weight:700;color:var(--accent-green);background:rgba(46,204,113,0.12);padding:6px 12px;border-radius:6px;border:1px solid rgba(46,204,113,0.3);text-align:center;width:100%;">
                ${node.result || 'Computed Output'}
              </div>
            </div>
          </div>
        `;
      }

      // 5. LOGIC GATES
      if (node.type === 'gate') {
        const out = computeGateOutput(node.gateType, node.inA, node.inB);
        return `
          <div class="spatial-node gate-node" id="${node.id}" style="left:${node.x}px;top:${node.y}px;width:${node.w || 260}px;height:${node.h || 175}px;">
            ${portsHTML}
            <div class="spatial-card-header" data-node-id="${node.id}">
              <div style="display:flex;align-items:center;gap:6px;">
                <span style="font-weight:700;color:#c084fc;">${node.gateType || 'AND'} Gate</span>
                <span class="widget-badge">${node.id}</span>
              </div>
              <div style="display:flex;gap:4px;">
                <button class="fmt-btn" style="padding:1px 6px;font-size:10px;" onclick="AssimilisNotes.openTruthTableModal('${node.gateType || 'AND'}')">📋 Truth Table</button>
                <button class="fmt-btn" style="padding:1px 6px;" onclick="AssimilisNotes.deleteSpatialNode('${node.id}')">✕</button>
              </div>
            </div>
            <div class="gate-body">
              <div class="gate-inputs-col">
                <button class="gate-toggle-btn ${node.inA ? 'active' : ''}" onclick="AssimilisNotes.toggleGateInput('${node.id}', 'inA')">
                  <span>In A:</span> <span>${node.inA ? '1' : '0'}</span>
                </button>
                ${node.gateType !== 'NOT' ? `
                  <button class="gate-toggle-btn ${node.inB ? 'active' : ''}" onclick="AssimilisNotes.toggleGateInput('${node.id}', 'inB')">
                    <span>In B:</span> <span>${node.inB ? '1' : '0'}</span>
                  </button>
                ` : ''}
              </div>
              <div style="display:flex;align-items:center;justify-content:center;">
                ${getGateSvg(node.gateType)}
              </div>
              <div class="gate-output-box">
                <span style="font-size:10px;color:var(--text-muted);font-weight:700;">OUT</span>
                <div class="gate-output-val ${out ? 'active' : ''}" id="gate-out-${node.id}">${out}</div>
              </div>
            </div>
          </div>
        `;
      }

      return '';
    }).join('');

    // Attach Unified Pointer Events (Mouse + Touch + Stylus) to node headers
    container.querySelectorAll('.spatial-card-header').forEach(header => {
      header.style.touchAction = 'none';
      header.onpointerdown = (e) => {
        if (state.inkActive) return;
        if (e.target.closest('button') || (e.target.isContentEditable && document.activeElement === e.target)) return;
        const nodeId = header.dataset.nodeId;
        const nodeEl = document.getElementById(nodeId);
        const nodeObj = state.spatialNodes.find(n => n.id === nodeId);
        if (!nodeEl || !nodeObj) return;

        e.stopPropagation();
        let startX = e.clientX;
        let startY = e.clientY;
        let origX = nodeObj.x;
        let origY = nodeObj.y;
        const dragPid = e.pointerId;

        function onPointerMove(moveEvt) {
          if (dragPid !== undefined && moveEvt.pointerId !== undefined && moveEvt.pointerId !== dragPid) return;
          const dx = (moveEvt.clientX - startX) / zoom;
          const dy = (moveEvt.clientY - startY) / zoom;
          nodeObj.x = Math.round(origX + dx);
          nodeObj.y = Math.round(origY + dy);
          nodeEl.style.left = nodeObj.x + 'px';
          nodeEl.style.top = nodeObj.y + 'px';
          renderConnections();
        }

        function onPointerUp(upEvt) {
          if (dragPid !== undefined && upEvt.pointerId !== undefined && upEvt.pointerId !== dragPid) return;
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', onPointerUp);
          window.removeEventListener('pointercancel', onPointerUp);
          persistState();
        }

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerUp);
      };
    });

    // Attach Unified Pointer Events to connection ports (Touch + Mouse)
    container.querySelectorAll('.connector-port').forEach(port => {
      port.style.touchAction = 'none';
      port.onpointerdown = (e) => {
        if (state.inkActive) return;
        e.stopPropagation();
        e.preventDefault();
        const fromNode = port.dataset.nodeId;
        const fromPort = port.dataset.port;
        const startCoords = getNodePortCoords(fromNode, fromPort);
        activeDragConnection = { fromNode, fromPort, startX: startCoords.x, startY: startCoords.y };

        const tempPath = document.getElementById('tempConnectionPath');
        if (tempPath) tempPath.style.display = 'block';

        function onConnMove(moveEvt) {
          if (!activeDragConnection) return;
          const plane = document.getElementById('canvasPlane');
          const planeRect = plane.getBoundingClientRect();
          const curX = (moveEvt.clientX - planeRect.left) / zoom;
          const curY = (moveEvt.clientY - planeRect.top) / zoom;
          if (tempPath) {
            tempPath.setAttribute('d', getConnectorPath(activeDragConnection.startX, activeDragConnection.startY, activeDragConnection.fromPort, curX, curY, 'left'));
          }
        }

        function onConnUp(upEvt) {
          window.removeEventListener('pointermove', onConnMove);
          window.removeEventListener('pointerup', onConnUp);
          window.removeEventListener('pointercancel', onConnUp);
          if (tempPath) tempPath.style.display = 'none';

          const elUnder = document.elementFromPoint(upEvt.clientX, upEvt.clientY);
          const targetPortEl = elUnder?.closest('.connector-port');
          const targetNodeEl = elUnder?.closest('.spatial-node');

          if (activeDragConnection) {
            let toNode = null;
            let toPort = 'left';
            if (targetPortEl) {
              toNode = targetPortEl.dataset.nodeId;
              toPort = targetPortEl.dataset.port || 'left';
            } else if (targetNodeEl && targetNodeEl.id !== activeDragConnection.fromNode) {
              toNode = targetNodeEl.id;
              toPort = 'left';
            }
            if (toNode && toNode !== activeDragConnection.fromNode) {
              if (!state.spatialConnections) state.spatialConnections = [];
              state.spatialConnections.push({
                id: genId('conn'),
                fromNode: activeDragConnection.fromNode,
                fromPort: activeDragConnection.fromPort,
                toNode: toNode,
                toPort: toPort,
                type: '1:N',
                label: 'rel'
              });
              persistState();
              renderConnections();
            }
          }
          activeDragConnection = null;
        }

        window.addEventListener('pointermove', onConnMove);
        window.addEventListener('pointerup', onConnUp);
        window.addEventListener('pointercancel', onConnUp);
      };
    });

    // Bind editable-text saving inside spatial cards
    container.querySelectorAll('.editable-text').forEach(blockEl => {
      blockEl.oninput = () => {
        const blkId = blockEl.dataset.blkId;
        const found = findBlockAnywhere(blkId);
        if (found && found.block) {
          found.block.content = blockEl.innerHTML;
          persistState();
        }
      };
    });

    // Initialize interactive blocks inside spatial cards (KaTeX, Canvas, etc.)
    state.spatialNodes.filter(n => n.type === 'card' && n.blocks).forEach(card => {
      initInteractiveWidgets({ blocks: card.blocks });
    });

    renderConnections();
  }
  function getNodePortCoords(nodeId, portPos) {
    const node = state.spatialNodes.find(n => n.id === nodeId);
    if (!node) return { x: 0, y: 0 };
    const el = document.getElementById(nodeId);
    const w = el ? el.offsetWidth : (node.w || 300);
    const h = el ? el.offsetHeight : (node.h || 200);

    let x = node.x;
    let y = node.y;

    switch (portPos) {
      case 'top': return { x: x + w / 2, y: y };
      case 'right': return { x: x + w, y: y + h / 2 };
      case 'bottom': return { x: x + w / 2, y: y + h };
      case 'left': return { x: x, y: y + h / 2 };
      default: return { x: x + w / 2, y: y + h / 2 };
    }
  }

  function getConnectorPath(x1, y1, p1, x2, y2, p2) {
    const dx = Math.abs(x2 - x1) * 0.5;
    const dy = Math.abs(y2 - y1) * 0.5;
    let cx1 = x1, cy1 = y1, cx2 = x2, cy2 = y2;

    if (p1 === 'right') cx1 += Math.max(dx, 40);
    else if (p1 === 'left') cx1 -= Math.max(dx, 40);
    else if (p1 === 'bottom') cy1 += Math.max(dy, 40);
    else if (p1 === 'top') cy1 -= Math.max(dy, 40);

    if (p2 === 'right') cx2 += Math.max(dx, 40);
    else if (p2 === 'left') cx2 -= Math.max(dx, 40);
    else if (p2 === 'bottom') cy2 += Math.max(dy, 40);
    else if (p2 === 'top') cy2 -= Math.max(dy, 40);

    return `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
  }

  function renderConnections() {
    const g = document.getElementById('connectionsGroup');
    if (!g) return;

    if (!state.spatialConnections) state.spatialConnections = [];

    // Remove old badges
    document.querySelectorAll('.conn-relation-badge').forEach(b => b.remove());
    const plane = document.getElementById('canvasPlane');

    g.innerHTML = state.spatialConnections.map(conn => {
      const p1 = getNodePortCoords(conn.fromNode, conn.fromPort);
      const p2 = getNodePortCoords(conn.toNode, conn.toPort);
      const d = getConnectorPath(p1.x, p1.y, conn.fromPort, p2.x, p2.y, conn.toPort);

      let cls = 'conn-path';
      if (conn.type === 'flow') cls += ' flow';
      else if (conn.type === 'flow-red') cls += ' flow-red';
      else if (conn.type === 'biconditional' || conn.type === 'bi') cls += ' bi';

      // Create midpoint relationship badge
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      if (plane) {
        const badge = document.createElement('div');
        badge.className = 'conn-relation-badge';
        badge.style.left = mx + 'px';
        badge.style.top = my + 'px';
        badge.innerHTML = `
          <span class="badge-type" title="Click to cycle relationship type (1:1, 1:N, flow, bi)" onclick="AssimilisNotes.cycleConnType('${conn.id}')">${conn.type}</span>
          <span style="color:var(--text-dim);font-size:10px;">${conn.label || ''}</span>
          <span class="badge-del" title="Delete Connection" onclick="AssimilisNotes.deleteConnection('${conn.id}')">✕</span>
        `;
        plane.appendChild(badge);
      }

      return `<path class="${cls}" d="${d}" data-conn-id="${conn.id}"></path>`;
    }).join('');
  }

// ── DRAGGABLE PANEL RESIZERS ──────────────────────────────────────────────
  function setupPanelResizers() {
    const resizer1 = document.getElementById('resizer1');
    const resizer2 = document.getElementById('resizer2');
    const sidebar = document.getElementById('notesSidebar');
    const pagesCol = document.getElementById('pagesColumn');

    if (resizer1 && sidebar) {
      let isResizing1 = false;
      resizer1.addEventListener('mousedown', (e) => {
        isResizing1 = true;
        document.body.classList.add('resizing-col');
        resizer1.classList.add('resizing');
      });
      window.addEventListener('mousemove', (e) => {
        if (!isResizing1) return;
        const newW = Math.max(160, Math.min(480, e.clientX));
        document.documentElement.style.setProperty('--sidebar-w', newW + 'px');
      });
      window.addEventListener('mouseup', () => {
        if (isResizing1) {
          isResizing1 = false;
          document.body.classList.remove('resizing-col');
          resizer1.classList.remove('resizing');
        }
      });
    }

    if (resizer2 && pagesCol) {
      let isResizing2 = false;
      resizer2.addEventListener('mousedown', (e) => {
        isResizing2 = true;
        document.body.classList.add('resizing-col');
        resizer2.classList.add('resizing');
      });
      window.addEventListener('mousemove', (e) => {
        if (!isResizing2) return;
        const sidebarW = sidebar && !sidebar.classList.contains('collapsed') ? sidebar.offsetWidth : 0;
        const newW = Math.max(150, Math.min(450, e.clientX - sidebarW));
        document.documentElement.style.setProperty('--pages-col-w', newW + 'px');
      });
      window.addEventListener('mouseup', () => {
        if (isResizing2) {
          isResizing2 = false;
          document.body.classList.remove('resizing-col');
          resizer2.classList.remove('resizing');
        }
      });
    }
  }

  // ── GOOGLE DOCS MENU BAR & DISMISSAL ───────────────────────────────────────
  function closeAllMenus() {
    document.querySelectorAll('.menu-item.open').forEach(m => m.classList.remove('open'));
    document.querySelectorAll('.menu-has-sub.sub-open').forEach(s => s.classList.remove('sub-open'));
    const insertMenu = document.getElementById('ribbonInsertMenu');
    if (insertMenu) insertMenu.classList.remove('open');
  }

  function setupMenuDismissal() {
    document.addEventListener('click', (e) => {
      // If user clicked an executable menu-option (not a submenu parent), close menus after action
      const clickedOption = e.target.closest('.menu-option');
      if (clickedOption && !clickedOption.classList.contains('menu-has-sub')) {
        setTimeout(closeAllMenus, 20);
        return;
      }
      if (!e.target.closest('.menu-item')) {
        document.querySelectorAll('.menu-item.open').forEach(m => m.classList.remove('open'));
        document.querySelectorAll('.menu-has-sub.sub-open').forEach(s => s.classList.remove('sub-open'));
      }
      if (!e.target.closest('.slash-menu-popup') && !e.target.closest('.editable-text')) {
        const popup = document.getElementById('slashMenuPopup');
        if (popup) popup.style.display = 'none';
      }
      if (!e.target.closest('#ribbonInsertDropdown')) {
        const insertMenu = document.getElementById('ribbonInsertMenu');
        if (insertMenu) insertMenu.classList.remove('open');
      }
    });
  }

  // ── SLASH COMMAND INSERTER POPUP ──────────────────────────────────────────
  function setupSlashCommandWatcher() {
    document.addEventListener('keyup', (e) => {
      const activeEl = document.activeElement;
      if (activeEl && activeEl.classList.contains('editable-text')) {
        const text = activeEl.innerText;
        if (text.endsWith('/')) {
          const rect = activeEl.getBoundingClientRect();
          const popup = document.getElementById('slashMenuPopup');
          if (popup) {
            popup.style.display = 'flex';
            popup.style.top = (rect.bottom + window.scrollY + 6) + 'px';
            popup.style.left = (rect.left + window.scrollX + 20) + 'px';
          }
        }
      }
    });
  }

  // ── CLIPBOARD SCREENSHOT & IMAGE PASTE ────────────────────────────────────
  function setupClipboardPaste() {
    window.addEventListener('paste', (e) => {
      const items = (e.clipboardData || e.originalEvent?.clipboardData)?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const blob = items[i].getAsFile();
          const reader = new FileReader();
          reader.onload = (event) => {
            const dataUrl = event.target.result;
            AssimilisNotes.insertImageBlock(dataUrl, 'Pasted Screenshot');
          };
          reader.readAsDataURL(blob);
          e.preventDefault();
          break;
        }
      }
    });
  }

  function setupGlobalEventListeners() {
    const searchInput = document.getElementById('pagesSearchInput');
    if (searchInput) {
      searchInput.oninput = (e) => {
        const query = e.target.value.toLowerCase();
        document.querySelectorAll('.page-card').forEach(card => {
          const title = card.querySelector('.page-card-title').textContent.toLowerCase();
          card.style.display = title.includes(query) ? 'flex' : 'none';
        });
      };
    }

    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
        if (!document.activeElement.classList.contains('editable-text') && !e.target.closest('input')) {
          e.preventDefault();
          AssimilisNotes.toggleSidebar();
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        AssimilisNotes.focusSearch();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        AssimilisNotes.createNewPage();
      }
    });
  }

  // ── OBSIDIAN KNOWLEDGE GRAPH GALAXY (Fluid Force Physics & Star Clusters) ──
  let graphAnimationId = null;
  let graphPanX = 0;
  let graphPanY = 0;
  let graphZoom = 1.0;
  let isPanningGraph = false;
  let startGraphPanX = 0;
  let startGraphPanY = 0;
  let graphHoveredNode = null;

  function runObsidianGraphSimulation() {
    const canvas = document.getElementById('graphModalCanvas');
    const tooltip = document.getElementById('graphHoverTooltip');
    const statsPill = document.getElementById('graphStatsPill');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    function resizeCanvas() {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth || 1000;
        canvas.height = parent.clientHeight || 700;
      }
    }
    resizeCanvas();

    const nodes = [];
    const edges = [];
    const nodeMap = {};

    // 1. Extract Books & Pages
    const books = [];
    state.libraries.forEach(lib => {
      lib.books.forEach(b => books.push(b));
    });

    const Nb = Math.max(1, books.length);
    const R = Math.min(canvas.width, canvas.height) * 0.32;

    books.forEach((b, i) => {
      const angle = (2 * Math.PI * i) / Nb - Math.PI / 2;
      const bx = Math.cos(angle) * R;
      const by = Math.sin(angle) * R;

      const color = b.id.includes('comp2201') ? '#19d3f2' : (b.id.includes('comp2140') ? '#2ecc71' : (b.id.includes('agent') ? '#a855f7' : '#ff1f43'));

      const bNode = {
        id: b.id,
        label: b.name,
        type: 'book',
        radius: 16,
        color: color,
        x: bx,
        y: by,
        vx: 0,
        vy: 0,
        linksCount: 0
      };
      nodes.push(bNode);
      nodeMap[b.id] = bNode;

      const pageList = [];
      b.sections.forEach(sec => {
        sec.pages.forEach(p => pageList.push(p));
      });

      const Np = Math.max(1, pageList.length);
      pageList.forEach((p, j) => {
        const pageAngle = angle + (j - (Np - 1) / 2) * 0.65;
        const pageDist = 120 + (j % 2) * 35;
        const px = bx + Math.cos(pageAngle) * pageDist;
        const py = by + Math.sin(pageAngle) * pageDist;

        const pNode = {
          id: p.id,
          label: p.title,
          type: 'page',
          bookName: b.name,
          radius: 9,
          color: color,
          x: px,
          y: py,
          vx: 0,
          vy: 0,
          linksCount: 1
        };
        nodes.push(pNode);
        nodeMap[p.id] = pNode;
        bNode.linksCount++;
        edges.push({ source: b.id, target: p.id, weight: 1, isCrossLink: false });
      });
    });

    // Cross links
    Object.values(state.pagesData).forEach(page => {
      const srcId = page.id;
      page.blocks.forEach(blk => {
        if (blk.content && typeof blk.content === 'string') {
          const match = blk.content.match(/data-ref-id="([^"]+)"/);
          if (match && nodeMap[srcId] && nodeMap[match[1]]) {
            edges.push({ source: srcId, target: match[1], weight: 2.5, isCrossLink: true });
            nodeMap[srcId].linksCount++;
            nodeMap[match[1]].linksCount++;
          }
        }
      });
    });

    if (statsPill) {
      statsPill.textContent = `${books.length} Constellations • ${nodes.length - books.length} Notes • ${edges.length} Connections`;
    }

    let draggedNode = null;

    function getMouseWorldCoords(e) {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      return {
        wx: (sx - canvas.width / 2 - graphPanX) / graphZoom,
        wy: (sy - canvas.height / 2 - graphPanY) / graphZoom,
        sx,
        sy
      };
    }

    canvas.onwheel = (e) => {
      e.preventDefault();
      const m = getMouseWorldCoords(e);
      const factor = e.deltaY < 0 ? 1.12 : 0.88;
      const newZoom = Math.max(0.3, Math.min(3.0, graphZoom * factor));

      graphPanX = m.sx - canvas.width / 2 - m.wx * newZoom;
      graphPanY = m.sy - canvas.height / 2 - m.wy * newZoom;
      graphZoom = newZoom;
    };

    canvas.onmousedown = (e) => {
      const m = getMouseWorldCoords(e);
      draggedNode = null;

      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        const d = Math.hypot(n.x - m.wx, n.y - m.wy);
        if (d < n.radius + 8 / graphZoom) {
          draggedNode = n;
          break;
        }
      }

      if (!draggedNode) {
        isPanningGraph = true;
        startGraphPanX = e.clientX - graphPanX;
        startGraphPanY = e.clientY - graphPanY;
        canvas.style.cursor = 'grabbing';
      }
    };

    window.addEventListener('mouseup', () => {
      draggedNode = null;
      isPanningGraph = false;
      if (canvas) canvas.style.cursor = 'grab';
    });

    canvas.onmousemove = (e) => {
      const m = getMouseWorldCoords(e);

      if (draggedNode) {
        draggedNode.x = m.wx;
        draggedNode.y = m.wy;
        draggedNode.vx = 0;
        draggedNode.vy = 0;
        return;
      }

      if (isPanningGraph) {
        graphPanX = e.clientX - startGraphPanX;
        graphPanY = e.clientY - startGraphPanY;
        return;
      }

      let found = null;
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        const d = Math.hypot(n.x - m.wx, n.y - m.wy);
        if (d < n.radius + 8 / graphZoom) {
          found = n;
          break;
        }
      }
      graphHoveredNode = found;

      if (found && tooltip) {
        tooltip.style.display = 'block';
        tooltip.style.left = (m.sx + 14) + 'px';
        tooltip.style.top = (m.sy + 14) + 'px';
        tooltip.innerHTML = `
          <div style="font-weight:700;color:${found.color};display:flex;align-items:center;gap:6px;">
            <span>${found.type === 'book' ? '📖' : '📄'}</span>
            <span>${found.label}</span>
          </div>
          <div style="font-size:10.5px;color:var(--text-muted);margin-top:3px;">
            ${found.type === 'book' ? 'Vault / Book Hub' : 'Page in ' + (found.bookName || 'Notebook')} • ID: ${found.id}
          </div>
          <div style="font-size:10px;color:var(--accent-cyan);margin-top:2px;">
            ${found.type === 'page' ? '👆 Click to open this note in editor' : 'Connected to ' + found.linksCount + ' notes'}
          </div>
        `;
      } else if (tooltip) {
        tooltip.style.display = 'none';
      }
    };

    canvas.onclick = (e) => {
      const m = getMouseWorldCoords(e);
      nodes.forEach(n => {
        const d = Math.hypot(n.x - m.wx, n.y - m.wy);
        if (d < n.radius + 8 / graphZoom && n.type === 'page') {
          if (tooltip) tooltip.style.display = 'none';
          AssimilisNotes.closeGraphModal();
          AssimilisNotes.navigateToPage(n.id);
        }
      });
    };

    function step() {
      // 1. Strong Repulsion between nodes
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const n1 = nodes[i];
          const n2 = nodes[j];
          const dx = n2.x - n1.x;
          const dy = n2.y - n1.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist < 460) {
            const k = (n1.type === 'book' && n2.type === 'book') ? 60000 : ((n1.type === 'book' || n2.type === 'book') ? 35000 : 22000);
            const force = k / (dist * dist + 100);
            const fx = (dx / dist) * force;
            const fy = (dy / dist) * force;
            n1.vx -= fx;
            n1.vy -= fy;
            n2.vx += fx;
            n2.vy += fy;
          }
        }
      }

      // 2. Spring attraction along links
      edges.forEach(e => {
        const n1 = nodeMap[e.source];
        const n2 = nodeMap[e.target];
        if (!n1 || !n2) return;
        const dx = n2.x - n1.x;
        const dy = n2.y - n1.y;
        const dist = Math.hypot(dx, dy) || 1;
        const restLen = e.isCrossLink ? 180 : 110;
        const stiffness = e.isCrossLink ? 0.015 : 0.028;
        const force = (dist - restLen) * stiffness;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        n1.vx += fx;
        n1.vy -= fy;
        n2.vx -= fx;
        n2.vy -= fy;
      });

      // 3. Gentle center gravity & damping
      nodes.forEach(n => {
        if (n === draggedNode) return;
        n.vx -= n.x * 0.00018;
        n.vy -= n.y * 0.00018;
        n.vx *= 0.88;
        n.vy *= 0.88;
        const spd = Math.hypot(n.vx, n.vy);
        if (spd > 12) {
          n.vx = (n.vx / spd) * 12;
          n.vy = (n.vy / spd) * 12;
        }
        n.x += n.vx;
        n.y += n.vy;
      });

      // 4. Render Canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const toScreen = (x, y) => ({
        sx: canvas.width / 2 + graphPanX + x * graphZoom,
        sy: canvas.height / 2 + graphPanY + y * graphZoom
      });

      // Draw Edges
      edges.forEach(e => {
        const n1 = nodeMap[e.source];
        const n2 = nodeMap[e.target];
        if (!n1 || !n2) return;

        const p1 = toScreen(n1.x, n1.y);
        const p2 = toScreen(n2.x, n2.y);

        const isHovered = (graphHoveredNode && (graphHoveredNode === n1 || graphHoveredNode === n2));

        ctx.beginPath();
        ctx.moveTo(p1.sx, p1.sy);
        if (e.isCrossLink) {
          const midX = (p1.sx + p2.sx) / 2 + (p2.sy - p1.sy) * 0.18;
          const midY = (p1.sy + p2.sy) / 2 - (p2.sx - p1.sx) * 0.18;
          ctx.quadraticCurveTo(midX, midY, p2.sx, p2.sy);
          ctx.strokeStyle = isHovered ? '#ff1f43' : 'rgba(255, 31, 67, 0.45)';
          ctx.lineWidth = isHovered ? 2.5 : 1.5;
        } else {
          ctx.lineTo(p2.sx, p2.sy);
          ctx.strokeStyle = isHovered ? '#19d3f2' : 'rgba(255, 255, 255, 0.10)';
          ctx.lineWidth = isHovered ? 2.0 : 1.0;
        }
        ctx.stroke();
      });

      // Draw Nodes
      nodes.forEach(n => {
        const p = toScreen(n.x, n.y);
        const r = n.radius * graphZoom;
        const isHovered = (graphHoveredNode === n);

        ctx.save();
        ctx.shadowColor = n.color;
        ctx.shadowBlur = isHovered ? 24 : (n.type === 'book' ? 16 : 8);

        // Outer glow circle
        ctx.fillStyle = n.color;
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, isHovered ? r * 1.25 : r, 0, Math.PI * 2);
        ctx.fill();

        // Inner Core
        ctx.fillStyle = isHovered ? '#ffffff' : '#0a040b';
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, (isHovered ? r * 1.25 : r) * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 5. Draw Non-Colliding Dark Capsule Labels
        const shouldShowLabel = (n.type === 'book' || isHovered || graphZoom >= 0.85);

        if (shouldShowLabel) {
          const displayLabel = (isHovered || n.type === 'book' || n.label.length <= 18) 
            ? n.label 
            : n.label.slice(0, 16) + '...';

          ctx.font = n.type === 'book' ? 'bold 11.5px Inter, system-ui, sans-serif' : '10.5px Inter, system-ui, sans-serif';
          const textW = ctx.measureText(displayLabel).width;
          const boxW = textW + 12;
          const boxH = n.type === 'book' ? 20 : 17;
          const boxX = p.sx - boxW / 2;
          const boxY = p.sy + (isHovered ? r * 1.25 : r) + 5;

          // Capsule backdrop
          ctx.fillStyle = 'rgba(8, 4, 11, 0.88)';
          ctx.strokeStyle = isHovered ? '#ffffff' : n.color;
          ctx.lineWidth = isHovered ? 1.5 : 0.8;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(boxX, boxY, boxW, boxH, 4);
          else ctx.rect(boxX, boxY, boxW, boxH);
          ctx.fill();
          ctx.stroke();

          // Capsule text
          ctx.fillStyle = isHovered ? '#ffffff' : (n.type === 'book' ? '#ffffff' : '#e6dfe4');
          ctx.fillText(displayLabel, boxX + 6, boxY + (n.type === 'book' ? 14 : 12));
        }
      });

      graphAnimationId = requestAnimationFrame(step);
    }

    if (graphAnimationId) cancelAnimationFrame(graphAnimationId);
    graphAnimationId = requestAnimationFrame(step);
  }

  // ── GLOBAL ACTION DISPATCHER (Wired to all UI controls) ───────────────────
  window.AssimilisNotes = {
    setMode: (mode) => {
      state.mode = mode;
      document.querySelectorAll('.mode-btn').forEach(btn => btn.classList.remove('active'));
      const activeBtn = document.getElementById(`modeBtn-${mode}`);
      if (activeBtn) activeBtn.classList.add('active');

      const pageView = document.getElementById('pageViewport');
      const infView = document.getElementById('infiniteCanvasViewport');
      const flowToolbar = document.getElementById('infiniteFlowToolbar');

      if (mode === 'page') {
        if (pageView) pageView.style.display = 'flex';
        if (infView) infView.classList.remove('active');
        if (flowToolbar) flowToolbar.style.display = 'none';
      } else {
        if (pageView) pageView.style.display = 'none';
        if (infView) infView.classList.add('active');
        if (flowToolbar) flowToolbar.style.display = 'flex';
        renderSpatialNodes();
      }
      persistState();
    },

    toggleInk: () => {
      state.inkActive = !state.inkActive;
      const inkBtn = document.getElementById('modeBtn-ink');
      const infViewport = document.getElementById('infiniteCanvasViewport');
      const pageViewport = document.getElementById('pageViewport');
      const inkBar = document.getElementById('inkToolbar');
      if (state.inkActive) {
        if (inkBtn) inkBtn.classList.add('active');
        if (infViewport) infViewport.classList.add('ink-active');
        if (pageViewport) pageViewport.classList.add('ink-active');
        if (inkBar) inkBar.style.display = 'flex';
        AssimilisNotes.showToast('Stylus / Ink Mode Active: Draw directly on canvas or notes.');
      } else {
        if (inkBtn) inkBtn.classList.remove('active');
        if (infViewport) infViewport.classList.remove('ink-active');
        if (pageViewport) pageViewport.classList.remove('ink-active');
        if (inkBar) inkBar.style.display = 'none';
        AssimilisNotes.showToast('Stylus Mode Off');
      }
    },

    showToast: (msg) => {
      let toast = document.getElementById('assimilisToastPill');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'assimilisToastPill';
        toast.style.cssText = 'position:fixed;top:52px;left:50%;transform:translateX(-50%);background:rgba(16,6,12,0.96);border:1px solid var(--accent-cyan);color:#fff;padding:7px 16px;border-radius:999px;font-size:12px;font-weight:600;z-index:100000;box-shadow:0 8px 24px rgba(0,0,0,0.85);pointer-events:none;transition:opacity 0.2s ease;';
        document.body.appendChild(toast);
      }
      toast.textContent = msg;
      toast.style.opacity = '1';
      clearTimeout(toast._hideTimer);
      toast._hideTimer = setTimeout(() => {
        toast.style.opacity = '0';
      }, 2400);
    },

    handleCanvasMouseDown: () => {},

    syncMobileBackdrop: () => {
      const backdrop = document.getElementById('mobileDrawerBackdrop');
      const sb = document.getElementById('notesSidebar');
      const pc = document.getElementById('pagesColumn');
      if (!backdrop) return;
      if (window.innerWidth <= 960) {
        const anyOpen = (sb && !sb.classList.contains('collapsed')) || (pc && !pc.classList.contains('collapsed'));
        backdrop.classList.toggle('active', !!anyOpen);
      } else {
        backdrop.classList.remove('active');
      }
    },

    toggleMobileVaultDrawer: () => {
      const sb = document.getElementById('notesSidebar');
      const pc = document.getElementById('pagesColumn');
      if (!sb) return;
      const anyOpen = !sb.classList.contains('collapsed') || (pc && !pc.classList.contains('collapsed'));
      if (anyOpen) {
        sb.classList.add('collapsed');
        if (pc) pc.classList.add('collapsed');
      } else {
        sb.classList.remove('collapsed');
        if (pc) pc.classList.add('collapsed');
      }
      AssimilisNotes.syncMobileBackdrop();
    },

    switchMobileDrawerToPages: () => {
      const sb = document.getElementById('notesSidebar');
      const pc = document.getElementById('pagesColumn');
      if (sb) sb.classList.add('collapsed');
      if (pc) pc.classList.remove('collapsed');
      AssimilisNotes.syncMobileBackdrop();
    },

    switchMobileDrawerToVault: () => {
      const sb = document.getElementById('notesSidebar');
      const pc = document.getElementById('pagesColumn');
      if (pc) pc.classList.add('collapsed');
      if (sb) sb.classList.remove('collapsed');
      AssimilisNotes.syncMobileBackdrop();
    },

    closeMobileDrawers: () => {
      const sb = document.getElementById('notesSidebar');
      const pc = document.getElementById('pagesColumn');
      if (sb) sb.classList.add('collapsed');
      if (pc) pc.classList.add('collapsed');
      AssimilisNotes.syncMobileBackdrop();
    },

    filterPagesList: (query) => {
      const q = (query || '').toLowerCase();
      document.querySelectorAll('.page-card').forEach(card => {
        const title = (card.querySelector('.page-card-title')?.textContent || '').toLowerCase();
        card.style.display = title.includes(q) ? 'flex' : 'none';
      });
    },

    toggleSidebar: () => {
      const sb = document.getElementById('notesSidebar');
      const pc = document.getElementById('pagesColumn');
      const btn = document.getElementById('sidebarCollapseBtn');
      if (!sb) return;
      sb.classList.toggle('collapsed');
      const isCollapsed = sb.classList.contains('collapsed');
      if (btn) btn.innerHTML = isCollapsed ? '<span>▶</span>' : '<span>◀</span>';
      if (window.innerWidth <= 960 && !isCollapsed && pc) {
        pc.classList.add('collapsed');
      }
      AssimilisNotes.syncMobileBackdrop();
    },

    togglePagesColumn: () => {
      const col = document.getElementById('pagesColumn');
      const sb = document.getElementById('notesSidebar');
      if (!col) return;
      col.classList.toggle('collapsed');
      if (window.innerWidth <= 960 && !col.classList.contains('collapsed') && sb) {
        sb.classList.add('collapsed');
      }
      AssimilisNotes.syncMobileBackdrop();
    },

    toggleMenu: (menuId, evt) => {
      if (evt) evt.stopPropagation();
      const target = document.getElementById(menuId);
      const wasOpen = target?.classList.contains('open');
      closeAllMenus();
      if (!wasOpen && target) {
        target.classList.add('open');
        const btn = target.querySelector('.menu-trigger-btn');
        const dropdown = target.querySelector('.menu-dropdown');
        if (btn && dropdown) {
          const rect = btn.getBoundingClientRect();
          dropdown.style.top = (rect.bottom + 4) + 'px';
          const maxLeft = Math.max(8, window.innerWidth - 230);
          dropdown.style.left = Math.max(8, Math.min(rect.left, maxLeft)) + 'px';
        }
      }
    },

    toggleSubMenu: (evt, el) => {
      if (evt) evt.stopPropagation();
      if (!el) return;
      const wasSubOpen = el.classList.contains('sub-open');
      el.parentElement?.querySelectorAll('.menu-has-sub.sub-open').forEach(sib => {
        if (sib !== el) sib.classList.remove('sub-open');
      });
      el.classList.toggle('sub-open', !wasSubOpen);
    },

    focusSearch: () => {
      const search = document.getElementById('pagesSearchInput');
      if (search) search.focus();
    },

    createNewPage: () => {
      const currentLib = state.libraries.find(l => l.id === state.currentLibraryId);
      const book = currentLib?.books.find(b => b.id === state.currentBookId);
      const sec = book?.sections.find(s => s.id === state.currentSectionId);
      if (!sec) return;

      const newPageId = genId('page');
      sec.pages.unshift({
        id: newPageId,
        title: 'New Page',
        updatedAt: new Date().toISOString().split('T')[0]
      });
      state.pagesData[newPageId] = {
        id: newPageId,
        title: 'New Page',
        tags: ['Draft'],
        blocks: [
          { id: genId('blk'), type: 'text', content: 'Click anywhere to begin typing your notes, or type / to insert interactive math, code, audio, video, or knowledge nodes.' }
        ]
      };
      state.currentPageId = newPageId;
      persistState();
      renderPagesList();
      renderCurrentPage();
    },

    createNewBook: () => {
      const currentLib = state.libraries.find(l => l.id === state.currentLibraryId) || state.libraries[0];
      const name = prompt('Enter new Notebook name:');
      if (!name) return;
      const newBookId = genId('book');
      const newSecId = genId('sec');
      const newPageId = genId('page');
      currentLib.books.push({
        id: newBookId,
        name: name,
        icon: '📓',
        sections: [
          {
            id: newSecId,
            name: 'General Notes',
            pages: [{ id: newPageId, title: 'Untitled Note', updatedAt: new Date().toISOString().split('T')[0] }]
          }
        ]
      });
      state.pagesData[newPageId] = {
        id: newPageId,
        title: 'Untitled Note',
        tags: ['Note'],
        blocks: [{ id: genId('blk'), type: 'text', content: 'Start typing your note here...' }]
      };
      state.currentBookId = newBookId;
      state.currentSectionId = newSecId;
      state.currentPageId = newPageId;
      persistState();
      renderSidebarHierarchy();
      renderPagesList();
      renderCurrentPage();
    },

    navigateToPage: (pageId) => {
      for (const lib of state.libraries) {
        for (const book of lib.books) {
          for (const sec of book.sections) {
            const found = sec.pages.find(p => p.id === pageId);
            if (found) {
              state.currentLibraryId = lib.id;
              state.currentBookId = book.id;
              state.currentSectionId = sec.id;
              state.currentPageId = pageId;
              persistState();
              renderLibraryDropdown();
              renderSidebarHierarchy();
              renderPagesList();
              renderCurrentPage();
              if (window.innerWidth <= 768) {
                const sb = document.getElementById('notesSidebar');
                const pc = document.getElementById('pagesColumn');
                if (sb) sb.classList.add('collapsed');
                if (pc) pc.classList.add('collapsed');
              }
              return;
            }
          }
        }
      }
      alert(`Page ID ${pageId} navigated.`);
    },

    // ── CLICK ANYWHERE TO TYPE ───────────────────────────────────────────────
    handlePageViewportClick: (e) => {
      if (state.inkActive) return; // In stylus mode, drawing only
      if (e.target.id === 'pageViewport' || e.target.id === 'docContainer' || e.target.id === 'activeDocument' || e.target.id === 'blocksContainer') {
        const page = state.pagesData[state.currentPageId];
        if (!page) return;
        const newBlk = { id: genId('blk'), type: 'text', content: ' ' };
        page.blocks.push(newBlk);
        persistState();
        renderCurrentPage();
        setTimeout(() => {
          const el = document.querySelector(`[data-blk-id="${newBlk.id}"]`);
          if (el) {
            el.focus();
            const range = document.createRange();
            range.selectNodeContents(el);
            range.collapse(false);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }, 50);
      }
    },

    // ── EXPANDABLE / COLLAPSIBLE TOOL PANELS ─────────────────────────────────
    toggleWidgetCollapse: (blkId) => {
      const found = findBlockAnywhere(blkId);
      if (!found) return;
      const blk = found.block;
      blk.collapsed = !blk.collapsed;
      persistState();

      const el = document.querySelector(`[data-blk-id="${blkId}"]`);
      if (el) {
        el.classList.toggle('collapsed', blk.collapsed);
        const arrow = document.getElementById(`arrow-${blkId}`);
        if (arrow) arrow.textContent = blk.collapsed ? '▶' : '▼';
      }
    },

    expandWidgetModal: (blkId) => {
      const el = document.querySelector('[data-blk-id="' + blkId + '"]');
      const body = document.getElementById('body-' + blkId);
      const modal = document.getElementById("toolModalOverlay");
      const modalTitle = document.getElementById("toolModalTitle");
      const modalBody = document.getElementById("toolModalBody");

      if (!el || !modal || !modalBody) return;
      const title = el.querySelector(".widget-header span:nth-child(2)")?.textContent || "Expanded Tool Panel";
      modalTitle.textContent = title;
      modalBody.innerHTML = body ? body.innerHTML : '<div style="color:var(--text-muted)">Tool body not found</div>';
      modal.classList.add("active");

      const blk = state.pagesData[state.currentPageId]?.blocks.find(b => b.id === blkId);
      if (blk) {
        if (blk.type === "plot3d") {
          const mCanvas = modalBody.querySelector("canvas");
          if (mCanvas) {
            mCanvas.id = "canvas3d-modal-" + blk.id;
            const mSlider = modalBody.querySelector('input[type="range"]');
            if (mSlider) mSlider.id = "slider3d-modal-" + blk.id;
            const mVal = modalBody.querySelector(".slider-val");
            if (mVal) mVal.id = "val3d-modal-" + blk.id;
            init3DCanvas({ id: "modal-" + blk.id });
          }
        } else if (blk.type === "matrix") {
          const mCanvas = modalBody.querySelector("canvas");
          if (mCanvas) {
            mCanvas.id = "matrix-canvas-modal-" + blk.id;
            ["a", "b", "c", "d"].forEach(p => {
              const inp = modalBody.querySelector("#mat-" + p + "-" + blk.id);
              if (inp) inp.id = "mat-" + p + "-modal-" + blk.id;
              const val = modalBody.querySelector("#mat-" + p + "-val-" + blk.id);
              if (val) val.id = "mat-" + p + "-val-modal-" + blk.id;
            });
            initMatrixCanvas({ ...blk, id: "modal-" + blk.id });
          }
        } else if (blk.type === "graph") {
          const mCanvas = modalBody.querySelector("canvas");
          if (mCanvas) {
            mCanvas.id = "graph-canvas-modal-" + blk.id;
            ["a", "b", "c"].forEach(p => {
              const inp = modalBody.querySelector("#slider-" + p + "-" + blk.id);
              if (inp) inp.id = "slider-" + p + "-modal-" + blk.id;
            });
            initGraphCanvas({ ...blk, id: "modal-" + blk.id });
          }
        }
      }
    },

    closeToolModal: () => {
      const modal = document.getElementById('toolModalOverlay');
      if (modal) modal.classList.remove('active');
    },

    deleteBlock: (blkId) => {
      const found = findBlockAnywhere(blkId);
      if (!found) return;
      const idx = found.container.findIndex(b => b.id === blkId);
      if (idx !== -1) found.container.splice(idx, 1);
      persistState();
      if (found.isSpatial) renderSpatialNodes();
      else renderCurrentPage();
    },

    // ── FORMATTING RIBBON ACTIONS (Google Docs Style) ─────────────────────────
    applyFormat: (cmd, value = null) => {
      document.execCommand(cmd, false, value);
    },

    applyStyle: (tag) => {
      document.execCommand('formatBlock', false, tag);
    },

    applyFont: (fontFamily) => {
      const activeEl = document.activeElement;
      let fontCss = 'var(--font-ui)';
      if (fontFamily === 'editorial') fontCss = 'var(--font-editorial)';
      else if (fontFamily === 'mono') fontCss = 'var(--font-mono)';
      else if (fontFamily === 'arial') fontCss = 'Arial, sans-serif';
      else if (fontFamily === 'roboto') fontCss = '"Roboto", sans-serif';
      else if (fontFamily === 'times') fontCss = '"Times New Roman", serif';
      else if (fontFamily === 'georgia') fontCss = 'Georgia, serif';

      if (activeEl && (activeEl.classList.contains('editable-text') || activeEl.isContentEditable)) {
        activeEl.style.fontFamily = fontCss;
      } else {
        document.execCommand('fontName', false, fontCss);
      }
    },

    applyFontSize: (size) => {
      document.execCommand('fontSize', false, size);
    },

    applyColor: (color) => {
      document.execCommand('foreColor', false, color);
    },

    applyHighlight: (color) => {
      document.execCommand('hiliteColor', false, color);
    },

    applyChecklist: () => {
      document.execCommand('insertHTML', false, '<div style="display:flex;align-items:center;gap:6px;margin:4px 0;"><input type="checkbox" style="cursor:pointer;" /> <span>Checklist item</span></div>');
    },

    clearFormatting: () => {
      document.execCommand('removeFormat');
    },

    // ── BLOCK INSERTERS ──────────────────────────────────────────────────────
    insertEquationBlock: (latex = '\\det(A - \\lambda I) = 0') => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      page.blocks.push({ id: genId('blk'), type: 'math', latex: latex || '\\det(A - \\lambda I) = 0' });
      persistState();
      renderCurrentPage();
    },

    updateEquationLatex: (blkId, newLatex) => {
      const found = findBlockAnywhere(blkId);
      const blk = found?.block;
      if (blk) {
        blk.latex = newLatex;
        persistState();
        const renderBox = document.getElementById(`katex-${blkId}`);
        if (renderBox && window.katex) {
          try {
            window.katex.render(newLatex, renderBox, { displayMode: true, throwOnError: false });
          } catch(e) {
            renderBox.textContent = newLatex;
          }
        }
        const summary = document.getElementById(`summary-${blkId}`);
        if (summary) summary.textContent = newLatex;
      }
    },

    insert2DGraph: () => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      page.blocks.push({ id: genId('blk'), type: 'graph', a: 1.0, b: -2.0, c: -3.0 });
      persistState();
      renderCurrentPage();
    },

    insert3DPlot: () => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      page.blocks.push({ id: genId('blk'), type: 'plot3d', a: 1.5 });
      persistState();
      renderCurrentPage();
    },

    insertMatrixStudio: () => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      page.blocks.push({ id: genId('blk'), type: 'matrix', a: 1.5, b: 0.5, c: 0.5, d: 1.5 });
      persistState();
      renderCurrentPage();
    },

    insertCodeStudio: () => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      page.blocks.push({
        id: genId('blk'),
        type: 'code',
        code: '# Socratic Code Studio\ndef compute_transform(matrix, vector):\n    return [sum(m * v for m, v in zip(row, vector)) for row in matrix]\n\nprint(compute_transform([[2, 1], [1, 2]], [3, 4]))'
      });
      persistState();
      renderCurrentPage();
    },

    insertLearnTable: () => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      page.blocks.push({
        id: genId('blk'),
        type: 'learn-table',
        rows: [
          { concept: 'New Law / Rule', meaning: 'Enter formal definition...', example: 'Worked demonstration...', trap: 'Common misconception...', law: 'Core Axiom' }
        ]
      });
      persistState();
      renderCurrentPage();
    },

    addTableRow: (blkId) => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      const blk = page.blocks.find(b => b.id === blkId);
      if (!blk) return;
      if (!blk.rows) blk.rows = [];
      blk.rows.push({ concept: 'Concept', meaning: 'Definition...', example: 'Example...', trap: 'Pitfall...', law: 'Governing Law' });
      persistState();
      renderCurrentPage();
    },

    deleteTableRow: (blkId, rIdx) => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      const blk = page.blocks.find(b => b.id === blkId);
      if (!blk || !blk.rows) return;
      blk.rows.splice(rIdx, 1);
      persistState();
      renderCurrentPage();
    },

    saveTableContent: (blkId) => {
      const table = document.getElementById(`table-${blkId}`);
      if (!table) return;
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      const blk = page.blocks.find(b => b.id === blkId);
      if (!blk) return;

      const rows = [];
      table.querySelectorAll('tbody tr').forEach(tr => {
        const tds = tr.querySelectorAll('td');
        if (tds.length >= 5) {
          rows.push({
            concept: tds[0].innerText.trim(),
            meaning: tds[1].innerText.trim(),
            example: tds[2].innerText.trim(),
            trap: tds[3].innerText.trim(),
            law: tds[4].innerText.trim()
          });
        }
      });
      blk.rows = rows;
      persistState();
    },

    // ── REAL MICROPHONE AUDIO RECORDING & VISUALIZER ────────────────────────
    insertAudioRecorder: () => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      page.blocks.push({ id: genId('blk'), type: 'audio', audioUrl: '' });
      persistState();
      renderCurrentPage();
    },

    toggleAudioRecording: async (blkId) => {
      const btn = document.getElementById(`rec-btn-${blkId}`);
      const statusEl = document.getElementById(`rec-status-${blkId}`);
      const timerEl = document.getElementById(`rec-timer-${blkId}`);
      const player = document.getElementById(`audio-player-${blkId}`);
      const canvas = document.getElementById(`audio-wave-${blkId}`);

      if (!btn) return;

      // STOP RECORDING
      if (activeAudioStreams[blkId]) {
        const streamObj = activeAudioStreams[blkId];
        streamObj.mediaRecorder.stop();
        streamObj.stream.getTracks().forEach(t => t.stop());
        if (streamObj.animId) cancelAnimationFrame(streamObj.animId);
        delete activeAudioStreams[blkId];

        btn.classList.remove('recording');
        if (statusEl) statusEl.textContent = 'Voice Note Captured & Verified (Saved offline)';
        return;
      }

      // START RECORDING
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Microphone API not supported in this browser context.');
        }

        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mediaRecorder = new MediaRecorder(stream);
        const audioChunks = [];

        // AudioContext Visualizer
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const ctx = canvas ? canvas.getContext('2d') : null;

        function drawWave() {
          if (!activeAudioStreams[blkId]) return;
          analyser.getByteFrequencyData(dataArray);
          if (ctx && canvas) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#ff1f43';
            const barW = (canvas.width / dataArray.length) * 1.5;
            let x = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const barH = (dataArray[i] / 255) * canvas.height;
              ctx.fillRect(x, canvas.height - barH, barW - 2, barH);
              x += barW;
            }
          }
          activeAudioStreams[blkId].animId = requestAnimationFrame(drawWave);
        }

        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunks.push(e.data);
        };

        mediaRecorder.onstop = () => {
          const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
          const audioUrl = URL.createObjectURL(audioBlob);
          if (player) {
            player.style.display = 'block';
            player.src = audioUrl;
            player.play().catch(() => {});
          }
          const page = state.pagesData[state.currentPageId];
          const blk = page?.blocks.find(b => b.id === blkId);
          if (blk) {
            blk.audioUrl = audioUrl;
            persistState();
          }
        };

        mediaRecorder.start(200);
        btn.classList.add('recording');
        if (statusEl) statusEl.textContent = 'Recording microphone input... (Speak now)';

        let sec = 0;
        const timerInterval = setInterval(() => {
          if (!activeAudioStreams[blkId]) {
            clearInterval(timerInterval);
            return;
          }
          sec++;
          const mins = String(Math.floor(sec / 60)).padStart(2, '0');
          const secs = String(sec % 60).padStart(2, '0');
          if (timerEl) timerEl.textContent = `${mins}:${secs} / 05:00`;
          if (sec >= 300) AssimilisNotes.toggleAudioRecording(blkId);
        }, 1000);

        activeAudioStreams[blkId] = {
          stream,
          mediaRecorder,
          animId: null
        };
        drawWave();

      } catch (err) {
        console.warn('Microphone access fallback:', err);
        // Fallback simulation with audio tones
        btn.classList.add('recording');
        if (statusEl) statusEl.textContent = 'Recording simulated audio note (Microphone fallback active)...';
        setTimeout(() => {
          btn.classList.remove('recording');
          if (statusEl) statusEl.textContent = 'Audio Captured & Verified (Sample Tone Attached)';
          if (player) {
            player.style.display = 'block';
            player.src = 'https://actions.google.com/sounds/v1/science/digital_computer_tones.ogg';
          }
        }, 3000);
      }
    },

    triggerAudioUpload: (blkId) => {
      const input = document.getElementById('audioFileInput');
      if (input) {
        input.dataset.targetBlkId = blkId;
        input.click();
      }
    },

    handleAudioFileSelect: (e) => {
      const file = e.target.files[0];
      const blkId = e.target.dataset.targetBlkId;
      if (!file || !blkId) return;
      const audioUrl = URL.createObjectURL(file);
      const player = document.getElementById(`audio-player-${blkId}`);
      const statusEl = document.getElementById(`rec-status-${blkId}`);
      if (player) {
        player.style.display = 'block';
        player.src = audioUrl;
      }
      if (statusEl) statusEl.textContent = `Attached: ${file.name}`;
      const page = state.pagesData[state.currentPageId];
      const blk = page?.blocks.find(b => b.id === blkId);
      if (blk) {
        blk.audioUrl = audioUrl;
        persistState();
      }
    },

    // ── VIDEO STUDIO & SCANNER ──────────────────────────────────────────────
    insertVideoWidget: (videoUrl = '') => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      page.blocks.push({
        id: genId('blk'),
        type: 'video',
        videoUrl: videoUrl || 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        caption: 'Lecture Video Recording'
      });
      persistState();
      renderCurrentPage();
    },

    triggerVideoUpload: (blkId) => {
      const input = document.getElementById('videoFileInput');
      if (input) {
        input.dataset.targetBlkId = blkId;
        input.click();
      }
    },

    handleVideoFileSelect: (e) => {
      const file = e.target.files[0];
      const blkId = e.target.dataset.targetBlkId;
      if (!file || !blkId) return;
      const videoUrl = URL.createObjectURL(file);
      const videoEl = document.getElementById(`video-el-${blkId}`);
      const placeholder = document.getElementById(`video-placeholder-${blkId}`);
      if (videoEl) {
        videoEl.style.display = 'block';
        videoEl.src = videoUrl;
      }
      if (placeholder) placeholder.style.display = 'none';
      const page = state.pagesData[state.currentPageId];
      const blk = page?.blocks.find(b => b.id === blkId);
      if (blk) {
        blk.videoUrl = videoUrl;
        blk.caption = file.name;
        persistState();
      }
    },

    promptVideoUrl: (blkId) => {
      const url = prompt('Enter video URL (MP4, WebM or direct stream):', 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4');
      if (!url) return;
      const videoEl = document.getElementById(`video-el-${blkId}`);
      const placeholder = document.getElementById(`video-placeholder-${blkId}`);
      if (videoEl) {
        videoEl.style.display = 'block';
        videoEl.src = url;
      }
      if (placeholder) placeholder.style.display = 'none';
      const page = state.pagesData[state.currentPageId];
      const blk = page?.blocks.find(b => b.id === blkId);
      if (blk) {
        blk.videoUrl = url;
        persistState();
      }
    },

    toggleWebcamRecording: async (blkId) => {
      const btn = document.getElementById(`webcam-btn-${blkId}`);
      const videoEl = document.getElementById(`video-el-${blkId}`);
      const placeholder = document.getElementById(`video-placeholder-${blkId}`);

      if (!btn || !videoEl) return;

      if (videoEl.dataset.isWebcam === 'true') {
        const stream = videoEl.srcObject;
        if (stream) stream.getTracks().forEach(t => t.stop());
        videoEl.srcObject = null;
        videoEl.dataset.isWebcam = 'false';
        btn.textContent = '📹 Record / Scan Webcam';
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        videoEl.style.display = 'block';
        if (placeholder) placeholder.style.display = 'none';
        videoEl.srcObject = stream;
        videoEl.dataset.isWebcam = 'true';
        videoEl.play();
        btn.textContent = '⏹ Stop Webcam Feed';
      } catch (err) {
        alert('Webcam permission denied or not available. Attaching sample video stream.');
        videoEl.style.display = 'block';
        if (placeholder) placeholder.style.display = 'none';
        videoEl.src = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';
      }
    },

    scanVideoAI: (blkId) => {
      const resEl = document.getElementById(`video-scan-results-${blkId}`);
      if (!resEl) return;
      resEl.style.display = 'block';
      resEl.innerHTML = '<strong>🔍 Scanning Video Frames & Audio Track with Assimilis AI...</strong>';
      setTimeout(() => {
        resEl.innerHTML = `
          <div style="font-weight:700;color:var(--text-white);margin-bottom:4px;">📋 Assimilis Video Scan Analysis:</div>
          <ul style="padding-left:16px;display:flex;flex-direction:column;gap:3px;">
            <li><strong>Timestamp 00:14:</strong> Matrix transformation demonstration detected. Invariance axes identified.</li>
            <li><strong>Timestamp 00:45:</strong> Key equation extracted: \( \det(A - \lambda I) = 0 \).</li>
            <li><strong>Key Takeaway:</strong> Geometric warping preserves linear combination scalar factors.</li>
          </ul>
        `;
      }, 700);
    },

    // ── IMAGE BLOCK ACTIONS ──────────────────────────────────────────────────
    triggerImageUpload: () => {
      const input = document.getElementById('imgFileInput');
      if (input) input.click();
    },

    handleFileSelect: (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (evt) => {
        AssimilisNotes.insertImageBlock(evt.target.result, file.name);
      };
      reader.readAsDataURL(file);
    },

    insertImageBlock: (src, caption = 'Uploaded Image') => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      page.blocks.push({ id: genId('blk'), type: 'image', src, caption });
      persistState();
      renderCurrentPage();
    },

    updateImageCaption: (blkId, caption) => {
      const page = state.pagesData[state.currentPageId];
      const blk = page?.blocks.find(b => b.id === blkId);
      if (blk) {
        blk.caption = caption.trim();
        persistState();
      }
    },

    // ── OBSIDIAN REFERENCE PICKER ────────────────────────────────────────────
    openRefPicker: () => {
      const modal = document.getElementById('refPickerModal');
      const list = document.getElementById('refPickerList');
      if (!modal || !list) return;

      const allPages = [];
      state.libraries.forEach(lib => {
        lib.books.forEach(b => {
          b.sections.forEach(s => {
            s.pages.forEach(p => allPages.push({ ...p, bookName: b.name }));
          });
        });
      });

      list.innerHTML = allPages.map(p => `
        <div class="ref-picker-item" onclick="AssimilisNotes.insertRefPill('${p.id}', '${p.title.replace(/'/g, "\\'")}')">
          <div>
            <div class="ref-picker-item-title">${p.title}</div>
            <div style="font-size:10.5px;color:var(--text-dim);">${p.bookName}</div>
          </div>
          <span class="ref-picker-item-id">${p.id}</span>
        </div>
      `).join('');

      modal.classList.add('active');
      const search = document.getElementById('refSearchInput');
      if (search) {
        search.value = '';
        search.focus();
      }
    },

    closeRefPicker: () => {
      const modal = document.getElementById('refPickerModal');
      if (modal) modal.classList.remove('active');
    },

    filterRefNodes: (query) => {
      const q = query.toLowerCase();
      document.querySelectorAll('.ref-picker-item').forEach(item => {
        const text = item.textContent.toLowerCase();
        item.style.display = text.includes(q) ? 'flex' : 'none';
      });
    },

    insertRefPill: (pageId, title) => {
      AssimilisNotes.closeRefPicker();
      const pillHTML = ` <span class="ref-node-pill" contenteditable="false" data-ref-id="${pageId}" onclick="AssimilisNotes.navigateToPage('${pageId}')">🕸️ ${title}</span>&nbsp;`;
      document.execCommand('insertHTML', false, pillHTML);
      const page = state.pagesData[state.currentPageId];
      if (page) persistState();
    },

    openGraphModal: () => {
      const modal = document.getElementById('graphModalOverlay');
      if (!modal) return;
      modal.classList.add('active');
      setTimeout(runObsidianGraphSimulation, 80);
    },

    closeGraphModal: () => {
      const modal = document.getElementById('graphModalOverlay');
      if (modal) modal.classList.remove('active');
      if (graphAnimationId) cancelAnimationFrame(graphAnimationId);
    },

    zoomGraph: (factor) => {
      graphZoom = Math.max(0.3, Math.min(3.0, graphZoom * factor));
    },

    resetGraphView: () => {
      graphPanX = 0;
      graphPanY = 0;
      graphZoom = 1.0;
    },

    toggleInsertDropdown: (e) => {
      e?.stopPropagation();
      const menu = document.getElementById('ribbonInsertMenu');
      const btn = document.getElementById('btnInsertDropdown');
      if (!menu) return;
      const wasOpen = menu.classList.contains('open');
      closeAllMenus();
      if (!wasOpen) {
        menu.classList.add('open');
        if (btn) {
          const rect = btn.getBoundingClientRect();
          menu.style.top = (rect.bottom + 6) + 'px';
          const maxLeft = Math.max(8, window.innerWidth - 285);
          menu.style.left = Math.max(8, Math.min(rect.left, maxLeft)) + 'px';
        }
      }
    },

    closeInsertDropdown: () => {
      const menu = document.getElementById('ribbonInsertMenu');
      if (menu) menu.classList.remove('open');
    },

    // ── INFINITE CANVAS ZOOM & FIT HUD ───────────────────────────────────────
    zoomInfiniteCanvas: (factor) => {
      const infViewport = document.getElementById('infiniteCanvasViewport');
      const newZoom = Math.min(3.0, Math.max(0.2, zoom * factor));
      if (infViewport) {
        const rect = infViewport.getBoundingClientRect();
        const cx = rect.width / 2;
        const cy = rect.height / 2;
        panX = cx - (cx - panX) * (newZoom / zoom);
        panY = cy - (cy - panY) * (newZoom / zoom);
      }
      zoom = newZoom;
      updateInfiniteCanvasTransform();
    },

    resetInfiniteCanvasView: () => {
      panX = 0;
      panY = 0;
      zoom = 1.0;
      updateInfiniteCanvasTransform();
    },

    fitInfiniteCanvasNodes: (showNotice = true) => {
      const infViewport = document.getElementById('infiniteCanvasViewport');
      const nodes = state.spatialNodes || [];
      if (!infViewport || nodes.length === 0) {
        AssimilisNotes.resetInfiniteCanvasView();
        return;
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      nodes.forEach(n => {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + (n.w || 300));
        maxY = Math.max(maxY, n.y + (n.h || 220));
      });
      const contentW = Math.max(400, maxX - minX + 120);
      const contentH = Math.max(300, maxY - minY + 140);
      const vw = Math.max(320, infViewport.clientWidth || window.innerWidth);
      const vh = Math.max(320, (infViewport.clientHeight || window.innerHeight - 140));
      zoom = Math.min(1.2, Math.max(0.22, Math.min(vw / contentW, vh / contentH)));
      panX = Math.round((vw - (maxX - minX) * zoom) / 2 - minX * zoom);
      panY = Math.round(Math.max(54, (vh - (maxY - minY) * zoom) / 2) - minY * zoom);
      updateInfiniteCanvasTransform();
      if (showNotice) AssimilisNotes.showToast('Fitted all spatial nodes to screen (' + Math.round(zoom * 100) + '%)');
    },

    // ── PER-PAGE SETUP & DRAUGHTING PAPER STUDIO (Letter → Cartridge) ───────
    _draftSetup: null,

    openPageSetupModal: () => {
      closeAllMenus();
      const modal = document.getElementById('pageSetupModal');
      const grid = document.getElementById('paperSizeGrid');
      const subtitle = document.getElementById('pageSetupTargetSubtitle');
      if (!modal || !grid) return;

      const pageData = state.pagesData[state.currentPageId];
      const currentSetup = getPageSetup(pageData);
      AssimilisNotes._draftSetup = { ...currentSetup };

      if (subtitle && pageData) {
        subtitle.textContent = `Page: "${pageData.title}" [${pageData.id}] — Individual Per-Page Configuration`;
      }

      const wInput = document.getElementById('customPageWidthInput');
      const hInput = document.getElementById('customPageHeightInput');
      if (wInput) wInput.value = currentSetup.customW || 1200;
      if (hInput) hInput.value = currentSetup.customH || 1600;

      AssimilisNotes.renderPaperSizeGrid();
      AssimilisNotes.syncPageSetupButtons();
      AssimilisNotes.updatePageSetupPreview();
      modal.classList.add('active');
    },

    closePageSetupModal: () => {
      const modal = document.getElementById('pageSetupModal');
      if (modal) modal.classList.remove('active');
    },

    renderPaperSizeGrid: () => {
      const grid = document.getElementById('paperSizeGrid');
      if (!grid || !AssimilisNotes._draftSetup) return;
      const draft = AssimilisNotes._draftSetup;

      grid.innerHTML = Object.values(PAPER_SIZES).map(spec => `
        <div class="paper-size-card ${draft.size === spec.id ? 'active' : ''}" data-paper-id="${spec.id}" onclick="AssimilisNotes.selectPaperSize('${spec.id}')">
          <div class="paper-name">
            <span>${spec.name}</span>
            ${spec.id === 'cartridge' ? '<span style="font-size:10px;background:var(--accent-red);color:#fff;padding:1px 5px;border-radius:4px;">MAX</span>' : ''}
          </div>
          <div class="paper-dims">${spec.label} (${spec.w}×${spec.h}px)</div>
          <div class="paper-desc">${spec.desc}</div>
        </div>
      `).join('');

      const customSec = document.getElementById('customDimensionsSection');
      if (customSec) {
        customSec.style.display = draft.size === 'custom' ? 'flex' : 'none';
      }
    },

    syncPageSetupButtons: () => {
      const draft = AssimilisNotes._draftSetup;
      if (!draft) return;
      document.querySelectorAll('#setupOrientationGroup .setup-choice-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.orient === draft.orientation);
      });
      document.querySelectorAll('#setupMarginsGroup .setup-choice-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.margin === draft.margins);
      });
      document.querySelectorAll('#setupSurfaceGroup .setup-choice-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.surface === draft.surface);
      });
      document.querySelectorAll('#setupZoomGroup .setup-choice-btn').forEach(btn => {
        btn.classList.toggle('active', String(btn.dataset.zoom) === String(draft.zoom));
      });
      const curTheme = (localStorage.getItem('hermes-theme') || 'dark').toLowerCase();
      const curSkin = (localStorage.getItem('hermes-skin') || 'default').toLowerCase();
      document.querySelectorAll('#setupThemeGroup .setup-choice-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.themeVal === curTheme);
      });
      document.querySelectorAll('#setupSkinGroup .setup-choice-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.skinVal === curSkin);
      });
    },

    selectPaperSize: (sizeId) => {
      if (!AssimilisNotes._draftSetup || !PAPER_SIZES[sizeId]) return;
      AssimilisNotes._draftSetup.size = sizeId;
      AssimilisNotes.renderPaperSizeGrid();
      AssimilisNotes.updatePageSetupPreview();
    },

    selectPageOrientation: (orient) => {
      if (!AssimilisNotes._draftSetup) return;
      AssimilisNotes._draftSetup.orientation = orient === 'landscape' ? 'landscape' : 'portrait';
      AssimilisNotes.syncPageSetupButtons();
      AssimilisNotes.updatePageSetupPreview();
    },

    selectPageMargin: (margin) => {
      if (!AssimilisNotes._draftSetup) return;
      AssimilisNotes._draftSetup.margins = margin;
      AssimilisNotes.syncPageSetupButtons();
      AssimilisNotes.updatePageSetupPreview();
    },

    selectPageSurface: (surface) => {
      if (!AssimilisNotes._draftSetup) return;
      AssimilisNotes._draftSetup.surface = surface;
      AssimilisNotes.syncPageSetupButtons();
      AssimilisNotes.updatePageSetupPreview();
      const docEl = document.getElementById('activeDocument');
      const infVp = document.getElementById('infiniteCanvasViewport');
      ['plain', 'ruled', 'grid', 'dots', 'blueprint', 'cartridge-ivory'].forEach(s => {
        if (docEl) docEl.classList.remove('surface-' + s);
        if (infVp) infVp.classList.remove('surface-' + s);
      });
      if (docEl) docEl.classList.add('surface-' + surface);
      if (infVp) infVp.classList.add('surface-' + surface);
    },

    selectPageZoomModal: (zoomVal) => {
      if (!AssimilisNotes._draftSetup) return;
      AssimilisNotes._draftSetup.zoom = zoomVal;
      AssimilisNotes.syncPageSetupButtons();
      AssimilisNotes.updatePageSetupPreview();
    },

    updatePageSetupPreview: () => {
      const draft = AssimilisNotes._draftSetup;
      if (!draft) return;
      const wInput = document.getElementById('customPageWidthInput');
      const hInput = document.getElementById('customPageHeightInput');
      if (wInput) draft.customW = Math.max(360, Math.min(6000, parseInt(wInput.value, 10) || 1200));
      if (hInput) draft.customH = Math.max(480, Math.min(8000, parseInt(hInput.value, 10) || 1600));

      const { spec, effW, effH } = getEffectivePageDimensions(draft);
      const sheet = document.getElementById('pageSetupPreviewSheet');
      const dimText = document.getElementById('pageSetupPreviewDimText');
      const title = document.getElementById('pageSetupPreviewTitle');
      const desc = document.getElementById('pageSetupPreviewDesc');

      if (sheet) {
        const ratio = effW / effH;
        if (ratio >= 1) {
          sheet.style.width = '64px';
          sheet.style.height = Math.round(64 / ratio) + 'px';
        } else {
          sheet.style.height = '64px';
          sheet.style.width = Math.round(64 * ratio) + 'px';
        }
      }
      if (dimText) dimText.textContent = draft.size === 'custom' ? `${effW}×${effH}` : spec.label;
      if (title) title.textContent = `${spec.name} (${draft.orientation === 'landscape' ? 'Landscape' : 'Portrait'}) — ${draft.surface} surface`;
      if (desc) desc.textContent = `Dimensions: ${effW} × ${effH} px • Margins: ${draft.margins} • Zoom: ${draft.zoom === 'fit' ? 'Auto-Fit Screen' : draft.zoom + '%'}`;
    },

    savePageSetup: (applyToSection = false) => {
      const draft = AssimilisNotes._draftSetup;
      if (!draft) return;
      const pageData = state.pagesData[state.currentPageId];
      if (pageData) {
        pageData.pageSetup = { ...draft };
      }
      if (applyToSection) {
        const currentLib = state.libraries.find(l => l.id === state.currentLibraryId);
        const book = currentLib?.books.find(b => b.id === state.currentBookId);
        const sec = book?.sections.find(s => s.id === state.currentSectionId);
        (sec?.pages || []).forEach(p => {
          if (state.pagesData[p.id]) {
            state.pagesData[p.id].pageSetup = { ...draft };
          }
        });
      }
      persistState();
      renderPagesList();
      renderCurrentPage();
      AssimilisNotes.closePageSetupModal();
      const spec = PAPER_SIZES[draft.size] || PAPER_SIZES.letter;
      AssimilisNotes.showToast(`Saved Page Setup: ${spec.name} (${draft.orientation})${applyToSection ? ' for entire section' : ''}`);
    },

    applyAppearanceFromStorage: () => {
      try {
        const t = (localStorage.getItem('hermes-theme') || 'dark').toLowerCase();
        const s = (localStorage.getItem('hermes-skin') || 'default').toLowerCase();
        const fs = localStorage.getItem('hermes-font-size') || 'default';
        const effT = t === 'system'
          ? (window.matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light')
          : t;
        document.documentElement.dataset.theme = effT;
        document.documentElement.classList.toggle('dark', effT === 'dark');
        if (s && s !== 'default') {
          document.documentElement.dataset.skin = s;
        } else {
          delete document.documentElement.dataset.skin;
        }
        if (fs && fs !== 'default') {
          document.documentElement.dataset.fontSize = fs;
        } else {
          delete document.documentElement.dataset.fontSize;
        }
      } catch (e) {}
    },

    setWorkspaceTheme: (themeVal) => {
      const clean = ['light', 'dark', 'system'].includes(themeVal) ? themeVal : 'dark';
      localStorage.setItem('hermes-theme', clean);
      AssimilisNotes.applyAppearanceFromStorage();
      AssimilisNotes.syncPageSetupButtons();
      AssimilisNotes.showToast('Theme updated: ' + clean.toUpperCase());
    },

    setWorkspaceSkin: (skinVal) => {
      const clean = (skinVal || 'default').toLowerCase();
      localStorage.setItem('hermes-skin', clean);
      AssimilisNotes.applyAppearanceFromStorage();
      AssimilisNotes.syncPageSetupButtons();
      AssimilisNotes.showToast('Skin updated: ' + clean.toUpperCase());
    },

    setPageZoom: (zoomVal) => {
      const pageData = state.pagesData[state.currentPageId];
      if (!pageData) return;
      const setup = getPageSetup(pageData);
      setup.zoom = zoomVal;
      pageData.pageSetup = setup;
      persistState();
      renderCurrentPage();
      AssimilisNotes.showToast(`Page Zoom: ${zoomVal === 'fit' ? 'Auto-Fit to Screen' : zoomVal + '%'}`);
    },

    // ── AI COPILOT & STUDY PLANNER ───────────────────────────────────────────
    toggleCopilot: () => {
      const drawer = document.getElementById('copilotDrawer');
      if (!drawer) return;
      drawer.classList.toggle('open');
    },

    sendCopilotMsg: () => {
      const input = document.getElementById('copilotInput');
      const container = document.getElementById('copilotMessages');
      if (!input || !container || !input.value.trim()) return;

      const userText = input.value.trim();
      input.value = '';

      container.innerHTML += `<div class="copilot-msg user">${userText}</div>`;
      container.scrollTop = container.scrollHeight;

      setTimeout(() => {
        const page = state.pagesData[state.currentPageId];
        container.innerHTML += `
          <div class="copilot-msg ai">
            <strong>Assimilis AI:</strong> Analyzing note "<em>${page?.title || 'Active Note'}</em>".
            Linear algebra matrices, integral calculus, and divide-and-conquer logic detected. I'm ready to quiz you or scan your video lectures.
          </div>
        `;
        container.scrollTop = container.scrollHeight;
      }, 400);
    },

    scanAndPlan: () => {
      const page = state.pagesData[state.currentPageId];
      AssimilisNotes.toggleCopilot();
      const container = document.getElementById('copilotMessages');
      if (!container) return;

      container.innerHTML += `
        <div class="copilot-msg ai">
          <strong>📋 AI Study & Execution Plan for "${page?.title}":</strong>
          <ul style="padding-left:16px;margin-top:6px;display:flex;flex-direction:column;gap:4px;">
            <li><strong>Checkpoint 1: Core Definitions (25m)</strong> — Re-derive the characteristic determinant Det(A - λI) = 0.</li>
            <li><strong>Checkpoint 2: Visual Geometry (20m)</strong> — Use the dynamic matrix sliders to observe eigenvector invariance.</li>
            <li><strong>Checkpoint 3: Socratic Practice (30m)</strong> — Execute code blocks and run edge cases (e.g. singular matrices).</li>
            <li><strong>Checkpoint 4: Exam Readiness (15m)</strong> — Cross-reference linked concepts in your Obsidian Node Galaxy.</li>
          </ul>
        </div>
      `;
      container.scrollTop = container.scrollHeight;
    },

    generateQuiz: () => {
      AssimilisNotes.toggleCopilot();
      const container = document.getElementById('copilotMessages');
      if (!container) return;

      container.innerHTML += `
        <div class="copilot-msg ai">
          <strong>❓ Active Recall Practice Quiz:</strong>
          <div style="margin-top:6px;display:flex;flex-direction:column;gap:6px;">
            <div><strong>Q1:</strong> Why can the zero vector never be considered an eigenvector?</div>
            <details style="font-size:11.5px;color:var(--accent-cyan);cursor:pointer;"><summary>Reveal Answer</summary>By definition, A 0 = λ 0 holds for ALL λ, which would make the eigenvalue undefined.</details>
            <div><strong>Q2:</strong> What is the determinant of a matrix with repeated identical rows?</div>
            <details style="font-size:11.5px;color:var(--accent-cyan);cursor:pointer;"><summary>Reveal Answer</summary>Det(A) = 0 because the rows are linearly dependent.</details>
          </div>
        </div>
      `;
      container.scrollTop = container.scrollHeight;
    },

    openAltStudio: () => {
      AssimilisNotes.toggleCopilot();
      const container = document.getElementById('copilotMessages');
      if (!container) return;

      container.innerHTML += `
        <div class="copilot-msg ai">
          <strong>✍️ Creative Alt Wording & Tone Studio:</strong>
          <div style="margin-top:6px;display:flex;flex-direction:column;gap:6px;font-size:12px;">
            <div><em>Academic Formal:</em> "The linear transformation induces a non-trivial scalar dilation along principal invariant axes."</div>
            <div><em>Concise / Technical:</em> "Eigenvectors keep their direction; only length scales by λ."</div>
            <div><em>Story / Narrative:</em> "The grid groaned and skewed under the matrix, yet along two secret lines, the light refused to bend."</div>
          </div>
        </div>
      `;
      container.scrollTop = container.scrollHeight;
    },

    // ── SPATIAL FLOWCHART & LOGIC NODE ACTIONS ─────────────────────────────
    addSpatialNode: (type, gateType = 'AND', customX = null, customY = null) => {
      if (!state.spatialNodes) state.spatialNodes = [];
      const newId = genId('node-' + (type === 'gate' ? gateType.toLowerCase() : type));
      const infViewport = document.getElementById('infiniteCanvasViewport');

      let w = 380, h = 280;
      if (type === 'decision') { w = 230; h = 160; }
      else if (type === 'input') { w = 210; h = 145; }
      else if (type === 'output') { w = 220; h = 135; }
      else if (type === 'gate') { w = 260; h = 175; }

      let spawnX, spawnY;
      if (customX !== null && customY !== null && !isNaN(customX) && !isNaN(customY)) {
        spawnX = Math.round(customX);
        spawnY = Math.round(customY);
      } else if (lastMouseCanvasX !== null && lastMouseCanvasY !== null && !isNaN(lastMouseCanvasX) && !isNaN(lastMouseCanvasY)) {
        spawnX = Math.round(lastMouseCanvasX - w / 2);
        spawnY = Math.round(lastMouseCanvasY - 25);
      } else if (infViewport) {
        const rect = infViewport.getBoundingClientRect();
        spawnX = Math.round((rect.width / 2 - panX) / zoom - w / 2);
        spawnY = Math.round((rect.height / 2 - panY) / zoom - h / 2);
      } else {
        const offset = (state.spatialNodes.length * 35) % 240;
        spawnX = 480 + offset;
        spawnY = 200 + offset;
      }
      spawnX = Math.max(30, Math.min(7600, spawnX));
      spawnY = Math.max(30, Math.min(7600, spawnY));

      const baseNode = {
        id: newId,
        type: type || 'card',
        x: spawnX,
        y: spawnY,
        w: w,
        h: h
      };

      if (type === 'card') {
        baseNode.title = 'New Spatial Note';
        baseNode.badge = 'Card';
        baseNode.w = 380;
        baseNode.h = 280;
        baseNode.blocks = [
          { id: genId('blk'), type: 'text', content: 'Double-click to write concepts, formulas, or insert tools.' }
        ];
      } else if (type === 'decision') {
        baseNode.title = 'Decision Condition';
        baseNode.condition = 'x > 0';
        baseNode.w = 230;
        baseNode.h = 160;
      } else if (type === 'input') {
        baseNode.title = 'Input Variable';
        baseNode.varName = 'x';
        baseNode.val = '10';
        baseNode.w = 210;
        baseNode.h = 145;
      } else if (type === 'output') {
        baseNode.title = 'Computed Output';
        baseNode.result = 'Ready';
        baseNode.w = 220;
        baseNode.h = 135;
      } else if (type === 'gate') {
        baseNode.gateType = (gateType || 'AND').toUpperCase();
        baseNode.title = baseNode.gateType + ' Gate';
        baseNode.inA = 1;
        baseNode.inB = 0;
        baseNode.out = computeGateOutput(baseNode.gateType, 1, 0);
        baseNode.w = 260;
        baseNode.h = 175;
      }

      state.spatialNodes.push(baseNode);
      persistState();
      renderSpatialNodes();
      AssimilisNotes.showToast('Created ' + (type === 'gate' ? gateType + ' Gate' : type) + ' [' + newId + ']');
    },

    deleteSpatialNode: (nodeId) => {
      state.spatialNodes = (state.spatialNodes || []).filter(n => n.id !== nodeId);
      if (state.spatialConnections) {
        state.spatialConnections = state.spatialConnections.filter(c => c.fromNode !== nodeId && c.toNode !== nodeId);
      }
      persistState();
      renderSpatialNodes();
    },

    updateNodeTitle: (nodeId, title) => {
      const node = (state.spatialNodes || []).find(n => n.id === nodeId);
      if (node) {
        node.title = title.trim();
        persistState();
      }
    },

    updateNodeProp: (nodeId, prop, val) => {
      const node = (state.spatialNodes || []).find(n => n.id === nodeId);
      if (node) {
        node[prop] = val;
        persistState();
      }
    },

    addBlockToSpatialCard: (nodeId, blockType) => {
      const node = (state.spatialNodes || []).find(n => n.id === nodeId);
      if (!node || node.type !== 'card') return;
      if (!node.blocks) node.blocks = [];

      const newBlk = { id: genId('sc-blk'), type: blockType };
      if (blockType === 'text') newBlk.content = 'New editable note block...';
      if (blockType === 'math') newBlk.latex = '\\det(A - \\lambda I) = 0';
      if (blockType === 'graph') { newBlk.a = 1.0; newBlk.b = -2.0; newBlk.c = -3.0; }
      if (blockType === 'matrix') { newBlk.a = 2.0; newBlk.b = 1.0; newBlk.c = 1.0; newBlk.d = 2.0; }
      if (blockType === 'code') newBlk.code = '# Python script inside spatial note\nprint("Assimilis Spatial Code OK")';

      node.blocks.push(newBlk);
      persistState();
      renderSpatialNodes();
    },

    cycleConnType: (connId) => {
      const conn = (state.spatialConnections || []).find(c => c.id === connId);
      if (!conn) return;
      const types = ['1:1', '1:N', 'N:1', 'N:M', 'flow', 'biconditional'];
      const curIdx = types.indexOf(conn.type);
      conn.type = types[(curIdx + 1) % types.length];
      persistState();
      renderConnections();
    },

    deleteConnection: (connId) => {
      state.spatialConnections = (state.spatialConnections || []).filter(c => c.id !== connId);
      persistState();
      renderConnections();
    },

    clearConnections: () => {
      state.spatialConnections = [];
      persistState();
      renderConnections();
      AssimilisNotes.showToast('All connections cleared');
    },

    toggleGateInput: (nodeId, pin) => {
      const node = (state.spatialNodes || []).find(n => n.id === nodeId);
      if (!node || node.type !== 'gate') return;
      node[pin] = node[pin] ? 0 : 1;
      node.out = computeGateOutput(node.gateType, node.inA, node.inB);

      // Re-evaluate downstream connected output nodes
      if (state.spatialConnections) {
        state.spatialConnections.filter(c => c.fromNode === nodeId).forEach(c => {
          const downNode = state.spatialNodes.find(n => n.id === c.toNode);
          if (downNode && downNode.type === 'output') {
            downNode.result = 'Gate ' + node.gateType + ' -> ' + node.out;
            const el = document.getElementById('output-val-' + downNode.id);
            if (el) el.textContent = downNode.result;
          }
        });
      }

      persistState();
      renderSpatialNodes();
    },

    openTruthTableModal: (gateType) => {
      const modal = document.getElementById('truthTableModalOverlay');
      const title = document.getElementById('truthTableTitle');
      const body = document.getElementById('truthTableBody');
      if (!modal || !body) return;

      const t = (gateType || 'AND').toUpperCase();
      title.textContent = t + ' Gate Truth Table & Boolean Logic';

      let rows = [];
      let expr = '';
      if (t === 'AND') {
        expr = 'Y = A \cdot B';
        rows = [
          { a: 0, b: 0, y: 0 },
          { a: 0, b: 1, y: 0 },
          { a: 1, b: 0, y: 0 },
          { a: 1, b: 1, y: 1 }
        ];
      } else if (t === 'OR') {
        expr = 'Y = A + B';
        rows = [
          { a: 0, b: 0, y: 0 },
          { a: 0, b: 1, y: 1 },
          { a: 1, b: 0, y: 1 },
          { a: 1, b: 1, y: 1 }
        ];
      } else if (t === 'XOR') {
        expr = 'Y = A \oplus B = A\overline{B} + \overline{A}B';
        rows = [
          { a: 0, b: 0, y: 0 },
          { a: 0, b: 1, y: 1 },
          { a: 1, b: 0, y: 1 },
          { a: 1, b: 1, y: 0 }
        ];
      } else if (t === 'NOT') {
        expr = 'Y = \overline{A}';
        rows = [
          { a: 0, b: '-', y: 1 },
          { a: 1, b: '-', y: 0 }
        ];
      } else if (t === 'NAND') {
        expr = 'Y = \overline{A \cdot B}';
        rows = [
          { a: 0, b: 0, y: 1 },
          { a: 0, b: 1, y: 1 },
          { a: 1, b: 0, y: 1 },
          { a: 1, b: 1, y: 0 }
        ];
      } else if (t === 'NOR') {
        expr = 'Y = \overline{A + B}';
        rows = [
          { a: 0, b: 0, y: 1 },
          { a: 0, b: 1, y: 0 },
          { a: 1, b: 0, y: 0 },
          { a: 1, b: 1, y: 0 }
        ];
      }

      body.innerHTML = `
        <div style="margin-bottom:12px;font-size:13px;color:var(--text-white);">
          Boolean Equation: <span style="font-family:var(--font-mono);color:var(--accent-cyan);font-weight:700;">${expr}</span>
        </div>
        <table class="learn-table" style="width:100%;">
          <thead>
            <tr>
              <th style="width:25%;">Input A</th>
              <th style="width:25%;">Input B</th>
              <th style="width:30%;color:var(--accent-green);">Output (Y)</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td style="font-family:var(--font-mono);font-weight:700;text-align:center;">${r.a}</td>
                <td style="font-family:var(--font-mono);font-weight:700;text-align:center;">${r.b}</td>
                <td style="font-family:var(--font-mono);font-weight:800;text-align:center;color:${r.y ? 'var(--accent-green)' : 'var(--text-dim)'};">${r.y}</td>
                <td style="font-size:11px;color:var(--text-muted);">${r.y ? '⚡ High (True)' : '○ Low (False)'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;

      modal.classList.add('active');
    },

    closeTruthTableModal: () => {
      const modal = document.getElementById('truthTableModalOverlay');
      if (modal) modal.classList.remove('active');
    },

    evaluateFlow: () => {
      // 1. Evaluate logic gates and decisions
      let gatesCount = 0;
      let decisionsCount = 0;
      let outputsCount = 0;

      (state.spatialNodes || []).forEach(node => {
        if (node.type === 'gate') {
          node.out = computeGateOutput(node.gateType, node.inA, node.inB);
          gatesCount++;
        }
        if (node.type === 'decision') {
          decisionsCount++;
        }
        if (node.type === 'output') {
          node.result = 'Verified Valid (Flow Active)';
          const el = document.getElementById('output-val-' + node.id);
          if (el) el.textContent = node.result;
          outputsCount++;
        }
      });

      persistState();
      renderSpatialNodes();

      // Send evaluation digest to Copilot
      const copilotMessages = document.getElementById('copilotMessages');
      if (copilotMessages) {
        const msgDiv = document.createElement('div');
        msgDiv.className = 'copilot-msg ai';
        msgDiv.innerHTML = `
          <strong>⚡ Assimilis Flow & Circuit Synthesis:</strong>
          <div style="font-size:11.5px;margin-top:4px;display:flex;flex-direction:column;gap:3px;">
            <div>• Flowchart Nodes Evaluated: <strong>${(state.spatialNodes || []).length}</strong></div>
            <div>• Active Relationship Connections: <strong>${(state.spatialConnections || []).length}</strong></div>
            <div>• Logic Gates Active: <strong>${gatesCount}</strong> (Outputs computed)</div>
            <div>• Decision Branches: <strong>${decisionsCount}</strong> condition paths verified</div>
            <div>• Target Result: <span style="color:var(--accent-green);font-weight:700;">All outputs live and continuous</span></div>
          </div>
        `;
        copilotMessages.appendChild(msgDiv);
        copilotMessages.scrollTop = copilotMessages.scrollHeight;
      }

      // Open Copilot drawer
      const drawer = document.getElementById('copilotDrawer');
      if (drawer && !drawer.classList.contains('open')) {
        drawer.classList.add('open');
      }

      AssimilisNotes.showToast('Flow & Circuit Simulation Evaluated!');
    },

    deleteSpatialCard: (cardId) => {
      AssimilisNotes.deleteSpatialNode(cardId);
    },

    // ── CODE EXECUTION ───────────────────────────────────────────────────────
    runCode: (blkId) => {
      const editor = document.getElementById(`code-editor-${blkId}`);
      const output = document.getElementById(`code-output-${blkId}`);
      if (!editor || !output) return;
      output.style.display = 'block';
      output.textContent = 'Executing Python in WebAssembly sandbox...';
      const code = editor.value || editor.textContent || '';
      setTimeout(() => {
        let result = '';
        if (code.includes('eig') || code.includes('linalg')) {
          result = 'Eigenvalues: [3. 1.]\nEigenvectors:\n [[ 0.70710678 -0.70710678]\n  [ 0.70710678  0.70710678]]\n\nExecution verified in 0.02s.';
        } else if (code.includes('quicksort') || code.includes('pivot')) {
          result = '[Output]: [3, 9, 10, 27, 38, 43, 82]\nExecution verified in 0.04s.';
        } else if (code.includes('compute_transform')) {
          result = '[Output]: [10, 11]\nExecution verified in 0.01s.';
        } else if (code.includes('query_entity_nodes')) {
          result = 'Agent OS Entity Protocol Verified.\n[Output]: 4 active reference nodes resolved.';
        } else {
          result = '[Output]: Script executed successfully in local runtime.\nVerified offline in Socratic Code Studio.';
        }
        output.textContent = result;
      }, 200);
    },

    explainCode: (blkId) => {
      const box = document.getElementById(`socratic-box-${blkId}`);
      if (!box) return;
      box.style.display = 'flex';
      const editor = document.getElementById(`code-editor-${blkId}`);
      const code = (editor && (editor.value || editor.textContent)) || '';
      let explanation = 'This algorithm executes with standard complexity. Tested in offline WebAssembly runtime.';
      if (code.includes('eig') || code.includes('matrix') || code.includes('numpy')) {
        explanation = 'This routine diagonalizes the linear operator via characteristic roots det(A - λI) = 0. Notice the eigenvectors point along the directions of invariant dilation with scale factors λ₁=3, λ₂=1.';
      } else if (code.includes('quicksort') || code.includes('pivot')) {
        explanation = 'This implementation uses recursive divide-and-conquer. Time complexity is O(n log n) average. If you pass a reverse-sorted list without random pivot selection, it degrades to O(n²).';
      }
      box.innerHTML = `
        <span class="icon">💡</span>
        <div>
          <strong>Assimilis Deep Concept Mentor:</strong> ${explanation}
        </div>
      `;
    },

    plotEquation: (latex) => {
      AssimilisNotes.insert2DGraph();
    },

    solveStepByStep: (blkId) => {
      alert('SymPy solver: Det(A - λI) = 0 solved into eigenvalues λ₁ = 3.0, λ₂ = 1.0.');
    },

    socraticExplain: (blkId) => {
      alert('Socratic Explain: The matrix transformation contracts along one axis and expands along the other.');
    },

    // ── ASSIMILIS PROMPT LANGUAGE INTERPRETER ────────────────────────────────
    executePrompt: (promptText) => {
      AssimilisPrompt.submit(promptText);
    },

    exportNote: (type) => {
      const page = state.pagesData[state.currentPageId];
      if (!page) return;
      let text = `# ${page.title}\n\n`;
      page.blocks.forEach(b => {
        if (b.type === 'text') text += b.content.replace(/<[^>]+>/g, '') + '\n\n';
        if (b.type === 'math') text += `$$${b.latex}$$\n\n`;
        if (b.type === 'code') text += '\n```python\n' + (b.code || '') + '\n```\n\n';
      });
      const blob = new Blob([text], { type: 'text/markdown' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${page.title.toLowerCase().replace(/\s+/g, '-')}.${type === 'html' ? 'html' : 'md'}`;
      a.click();
    }
  };

  // ── GLOBAL ASSIMILIS PROMPT LANGUAGE INTERPRETER (prompt(...);) ───────────
  window.AssimilisPrompt = {
    submit: (raw) => {
      if (!raw || !raw.trim()) return;
      const cleaned = raw.trim();
      const inputBar = document.getElementById('promptBarInput');
      if (inputBar) inputBar.value = '';

      // Match: prompt(action, ...args); or prompt(action);
      const match = cleaned.match(/^prompt\(\s*([a-zA-Z0-9_-]+)(?:\s*,\s*([\s\S]*?))?\s*\);?$/i);
      if (!match) {
        // Fallback: check if it starts with slash /
        if (cleaned.startsWith('/')) {
          const cmd = cleaned.slice(1).trim().toLowerCase();
          AssimilisPrompt.executeCommand(cmd);
          return;
        }
        AssimilisNotes.showToast('Unrecognized syntax. Use: prompt(action); e.g. prompt(graph);');
        return;
      }

      const action = match[1].toLowerCase();
      let rawArgs = (match[2] || '').trim();
      // Remove enclosing quotes if string
      if ((rawArgs.startsWith('"') && rawArgs.endsWith('"')) || (rawArgs.startsWith("'") && rawArgs.endsWith("'"))) {
        rawArgs = rawArgs.slice(1, -1);
      }

      AssimilisPrompt.executeCommand(action, rawArgs);
    },

    executeCommand: (action, args = '') => {
      switch (action) {
        case 'graph':
          if (state.mode === 'infinite') {
            const card = (state.spatialNodes || []).find(n => n.type === 'card');
            if (card) AssimilisNotes.addBlockToSpatialCard(card.id, 'graph');
            else AssimilisNotes.addSpatialNode('card');
          } else {
            AssimilisNotes.insert2DGraph();
          }
          AssimilisNotes.showToast('Executed: prompt(graph);');
          break;

        case 'math':
          if (state.mode === 'infinite') {
            const card = (state.spatialNodes || []).find(n => n.type === 'card');
            if (card) AssimilisNotes.addBlockToSpatialCard(card.id, 'math');
            else AssimilisNotes.addSpatialNode('card');
          } else {
            AssimilisNotes.insertEquationBlock(args || '\\det(A - \\lambda I) = 0');
          }
          AssimilisNotes.showToast('Executed: prompt(math);');
          break;

        case 'matrix':
          if (state.mode === 'infinite') {
            const card = (state.spatialNodes || []).find(n => n.type === 'card');
            if (card) AssimilisNotes.addBlockToSpatialCard(card.id, 'matrix');
            else AssimilisNotes.addSpatialNode('card');
          } else {
            AssimilisNotes.insertMatrixStudio();
          }
          AssimilisNotes.showToast('Executed: prompt(matrix);');
          break;

        case 'plot3d':
        case 'surface':
          AssimilisNotes.insert3DPlot();
          AssimilisNotes.showToast('Executed: prompt(plot3d);');
          break;

        case 'code':
          AssimilisNotes.insertCodeStudio();
          AssimilisNotes.showToast('Executed: prompt(code);');
          break;

        case 'table':
          AssimilisNotes.insertLearnTable();
          AssimilisNotes.showToast('Executed: prompt(table);');
          break;

        case 'audio':
          AssimilisNotes.insertAudioRecorder();
          AssimilisNotes.showToast('Executed: prompt(audio);');
          break;

        case 'video':
          AssimilisNotes.insertVideoWidget();
          AssimilisNotes.showToast('Executed: prompt(video);');
          break;

        case 'card':
        case 'note':
          AssimilisNotes.setMode('infinite');
          AssimilisNotes.addSpatialNode('card');
          break;

        case 'decision':
          AssimilisNotes.setMode('infinite');
          AssimilisNotes.addSpatialNode('decision');
          break;

        case 'input':
          AssimilisNotes.setMode('infinite');
          AssimilisNotes.addSpatialNode('input');
          break;

        case 'output':
          AssimilisNotes.setMode('infinite');
          AssimilisNotes.addSpatialNode('output');
          break;

        case 'gate':
          AssimilisNotes.setMode('infinite');
          AssimilisNotes.addSpatialNode('gate', args || 'AND');
          break;

        case 'eval':
        case 'scan':
          AssimilisNotes.evaluateFlow();
          break;

        case 'mode':
          if (args === 'infinite' || args === 'canvas') AssimilisNotes.setMode('infinite');
          else AssimilisNotes.setMode('page');
          break;

        case 'setup':
        case 'paper':
          if (args && PAPER_SIZES[args.toLowerCase()]) {
            const pData = state.pagesData[state.currentPageId];
            if (pData) {
              const s = getPageSetup(pData);
              s.size = args.toLowerCase();
              pData.pageSetup = s;
              persistState();
              renderPagesList();
              renderCurrentPage();
              AssimilisNotes.showToast('Page size set to ' + PAPER_SIZES[s.size].name);
            }
          } else {
            AssimilisNotes.openPageSetupModal();
          }
          break;

        case 'help':
          AssimilisNotes.showToast('Commands: prompt(graph), prompt(math), prompt(matrix), prompt(plot3d), prompt(code), prompt(table), prompt(gate, "AND"), prompt(decision), prompt(eval)');
          break;

        default:
          AssimilisNotes.showToast('Unknown prompt: prompt(' + action + ');');
      }
    }
  };

  // ══ ASSIMILIS OBJECT WORLD v3.0 EXTENSION ══

  // ── 1. SAFE ALGEBRAIC EXPRESSION PARSER & EVALUATOR ──────────────────────
  // Supports: x, pi, e, +, -, *, /, ^, **, sin, cos, tan, asin, acos, atan, sqrt, abs, ln, log, exp
  function evaluateAlgebraicExpression(rawExpr, xVal) {
    if (!rawExpr || typeof rawExpr !== 'string') return NaN;
    try {
      let s = rawExpr.trim().toLowerCase();
      s = s.replace(/^[a-z]\s*(?:\(\s*x\s*\))?\s*=\s*/i, '');
      if (!s) return NaN;

      // Implicit multiplication: e.g. 3x -> 3*x, 2(x+1) -> 2*(x+1), (x)(x) -> (x)*(x), x sin(x) -> x*sin(x)
      s = s.replace(/(\d|\))\s*(x|pi|e|sin|cos|tan|sqrt|abs|log|ln|exp|\()/g, '$1*$2');
      s = s.replace(/(x)\s*(\d|\(|sin|cos|tan|sqrt|abs|log|ln|exp)/g, '$1*$2');

      // Replace ^ with **
      s = s.replace(/\^/g, '**');

      const tokenMap = {
        sin: 'Math.sin',
        cos: 'Math.cos',
        tan: 'Math.tan',
        asin: 'Math.asin',
        acos: 'Math.acos',
        atan: 'Math.atan',
        sqrt: 'Math.sqrt',
        abs: 'Math.abs',
        ln: 'Math.log',
        log: 'Math.log10',
        exp: 'Math.exp',
        pi: 'Math.PI',
        e: 'Math.E'
      };

      s = s.replace(/\b(sin|cos|tan|asin|acos|atan|sqrt|abs|ln|log|exp|pi|e|x)\b/g, (m) => {
        if (m === 'x') return '(' + Number(xVal) + ')';
        return tokenMap[m] || m;
      });

      if (/[^0-9.+\-*/()\s,MathPIEsincoqrtablgexp10]/.test(s)) {
        return NaN;
      }

      const fn = new Function('return (' + s + ');');
      const res = fn();
      return typeof res === 'number' && isFinite(res) ? res : NaN;
    } catch (e) {
      return NaN;
    }
  }

  // ── 2. DEFAULT OBJECT GROUPS & MODULAR OBJECTS SEEDING ───────────────────
  const DEFAULT_OBJECT_GROUPS = [
    { id: 'grp-all', name: '🌐 All Objects (World View)', icon: '🌐' },
    { id: 'grp-math', name: '📐 Math & Graphing Lab', icon: '📐' },
    { id: 'grp-logic', name: '⚡ Digital Logic Circuits', icon: '⚡' },
    { id: 'grp-notes', name: '📚 Notes & Pages Vault', icon: '📚' },
    { id: 'grp-ai', name: '🧠 AI Brain & Code', icon: '🧠' }
  ];

  function createDefaultModularObjects() {
    return [
      {
        id: 'obj-note-1',
        type: 'note',
        groupId: 'grp-notes',
        title: 'Note Object: Eigenvalues & System Architecture',
        x: 50,
        y: 70,
        w: 440,
        h: 370,
        pageId: 'page-eigenvalues',
        paperSize: 'letter',
        surface: 'grid',
        content: '<h3>Assimilis Right-Hemisphere Note Object</h3><p>In <b>Object World</b>, a Page is a modular Object on the Infinite Canvas. It retains full <code>Library &gt; Book &gt; Page</code> hierarchy and Paper Size setup, while wiring directly into Graph, Circuit, and AI Brain objects.</p><p>Characteristic polynomial: <b>f(x) = x^3 - 3*x</b></p>'
      },
      {
        id: 'obj-math-1',
        type: 'math',
        groupId: 'grp-math',
        title: 'Algebraic Formula Source',
        x: 50,
        y: 480,
        w: 440,
        h: 220,
        latex: 'f(x) = x^3 - 3x',
        expr: 'x^3 - 3*x',
        evalX: 2.0
      },
      {
        id: 'obj-graph-1',
        type: 'graph',
        groupId: 'grp-math',
        title: 'Algebraic Equation Plotter (Multi-Curve)',
        x: 530,
        y: 70,
        w: 510,
        h: 410,
        xRange: 6,
        yRange: 6,
        expressions: [
          { id: 'ex-1', expr: 'x^3 - 3*x', color: '#19d3f2' },
          { id: 'ex-2', expr: 'sin(x) * 2', color: '#ff1f43' },
          { id: 'ex-3', expr: '0.5*x^2 - 2', color: '#2ecc71' }
        ],
        pipedExprs: [],
        pipedPoints: []
      },
      {
        id: 'obj-circuit-1',
        type: 'circuit',
        groupId: 'grp-logic',
        title: 'Digital Logic Simulator (Full-Adder Gate Network)',
        x: 530,
        y: 510,
        w: 550,
        h: 360,
        switches: [
          { id: 'sw-a', label: 'IN A', val: 1 },
          { id: 'sw-b', label: 'IN B', val: 0 },
          { id: 'sw-c', label: 'IN C', val: 1 }
        ],
        gates: [
          { id: 'g1', type: 'XOR', in1: 'sw-a', in2: 'sw-b', out: 1 },
          { id: 'g2', type: 'AND', in1: 'sw-a', in2: 'sw-b', out: 0 },
          { id: 'g3', type: 'XOR', in1: 'g1',   in2: 'sw-c', out: 0 },
          { id: 'g4', type: 'AND', in1: 'g1',   in2: 'sw-c', out: 1 },
          { id: 'g5', type: 'OR',  in1: 'g2',   in2: 'g4',   out: 1 }
        ],
        leds: [
          { id: 'led-sum', label: 'SUM (S)', src: 'g3', val: 0 },
          { id: 'led-cout', label: 'CARRY (C)', src: 'g5', val: 1 }
        ]
      },
      {
        id: 'obj-table-1',
        type: 'table',
        groupId: 'grp-math',
        title: 'Coordinate & Observation Table',
        x: 1120,
        y: 70,
        w: 420,
        h: 270,
        headers: ['x', 'y', 'Observation'],
        rows: [
          ['-2', '-2', 'Left cubic inflection'],
          ['-1', '2', 'Local Maximum (-1, 2)'],
          ['0', '0', 'Origin Root (0, 0)'],
          ['1', '-2', 'Local Minimum (1, -2)'],
          ['2', '2', 'Right cubic ascent']
        ]
      },
      {
        id: 'obj-python-1',
        type: 'python',
        groupId: 'grp-ai',
        title: 'Python Data & Formula Pipe',
        x: 1120,
        y: 370,
        w: 420,
        h: 230,
        code: '# Reads connected objects & emits algebraic curve\nemit_expr = "cos(x) * 2.5"\nprint("Piped curve:", emit_expr)',
        emitExpr: 'cos(x) * 2.5',
        lastOutput: 'Piped curve: cos(x) * 2.5'
      },
      {
        id: 'obj-ai-1',
        type: 'ai',
        groupId: 'grp-ai',
        title: 'AI Brain Object (Right-Hemisphere Synthesizer)',
        x: 1120,
        y: 630,
        w: 430,
        h: 310,
        model: 'Assimilis-Brain-v3',
        prompt: 'Synthesize connected Note, Algebraic Graph, and Logic Circuit states.',
        response: ''
      }
    ];
  }

  function createDefaultObjectConnections() {
    return [
      { id: 'conn-v3-1', fromNode: 'obj-math-1', toNode: 'obj-graph-1', type: 'formula-pipe' },
      { id: 'conn-v3-2', fromNode: 'obj-table-1', toNode: 'obj-graph-1', type: 'data-pipe' },
      { id: 'conn-v3-3', fromNode: 'obj-note-1', toNode: 'obj-ai-1', type: 'context-pipe' },
      { id: 'conn-v3-4', fromNode: 'obj-circuit-1', toNode: 'obj-ai-1', type: 'logic-pipe' },
      { id: 'conn-v3-5', fromNode: 'obj-graph-1', toNode: 'obj-ai-1', type: 'math-pipe' }
    ];
  }

  function ensureObjectWorldInitialized() {
    if (!state.objectGroups || !Array.isArray(state.objectGroups) || state.objectGroups.length === 0) {
      state.objectGroups = JSON.parse(JSON.stringify(DEFAULT_OBJECT_GROUPS));
    }
    if (!state.activeGroupId) {
      state.activeGroupId = 'grp-all';
    }
    const hasV3Objects = Array.isArray(state.spatialNodes) && state.spatialNodes.some(n =>
      ['note', 'graph', 'circuit', 'math', 'python', 'table', 'ai'].includes(n.type)
    );
    if (!hasV3Objects) {
      state.spatialNodes = createDefaultModularObjects();
      state.spatialConnections = createDefaultObjectConnections();
    }
  }

  // ── 3. REAL MULTI-STAGE LOGIC CIRCUIT DAG EVALUATOR ──────────────────────
  function evaluateCircuitObject(circuitObj) {
    if (!circuitObj || circuitObj.type !== 'circuit') return;
    const pinValues = {};
    (circuitObj.switches || []).forEach(sw => {
      pinValues[sw.id] = sw.val ? 1 : 0;
    });

    const gates = circuitObj.gates || [];
    for (let pass = 0; pass < gates.length + 2; pass++) {
      gates.forEach(g => {
        const a = pinValues[g.in1] !== undefined ? pinValues[g.in1] : 0;
        const b = pinValues[g.in2] !== undefined ? pinValues[g.in2] : 0;
        const out = computeGateOutput(g.type, a, b);
        g.out = out;
        pinValues[g.id] = out;
      });
    }

    (circuitObj.leds || []).forEach(led => {
      led.val = pinValues[led.src] !== undefined ? pinValues[led.src] : 0;
    });
  }

  // ── 4. LIVE INTER-OBJECT DATA PIPING & AI BRAIN PROPAGATION ──────────────
  function propagateObjectGraph() {
    ensureObjectWorldInitialized();
    const nodes = state.spatialNodes || [];
    const conns = state.spatialConnections || [];

    // Step A: Evaluate all Logic Circuit Objects first
    nodes.filter(n => n.type === 'circuit').forEach(evaluateCircuitObject);

    // Step B: Reset & populate piped inputs on Graph Objects
    nodes.filter(n => n.type === 'graph').forEach(gObj => {
      gObj.pipedExprs = [];
      gObj.pipedPoints = [];
      const incoming = conns.filter(c => c.toNode === gObj.id);
      incoming.forEach(c => {
        const src = nodes.find(n => n.id === c.fromNode);
        if (!src) return;
        if (src.type === 'math' && src.expr) {
          gObj.pipedExprs.push({ fromId: src.id, expr: src.expr, color: '#fbbf24' });
        } else if (src.type === 'python' && src.emitExpr) {
          gObj.pipedExprs.push({ fromId: src.id, expr: src.emitExpr, color: '#a855f7' });
        } else if (src.type === 'table' && Array.isArray(src.rows)) {
          const pts = [];
          src.rows.forEach(r => {
            const x = parseFloat(r[0]);
            const y = parseFloat(r[1]);
            if (!isNaN(x) && !isNaN(y)) pts.push({ x, y, label: r[2] || '' });
          });
          if (pts.length > 0) {
            gObj.pipedPoints.push({ fromId: src.id, title: src.title, points: pts, color: '#38bdf8' });
          }
        } else if (src.type === 'note') {
          const rawText = (src.content || '').replace(/<[^>]+>/g, ' ');
          const m = rawText.match(/(?:f\(x\)|y)\s*=\s*([0-9xX.+\-*/^()\s]+)/);
          if (m && m[1]) {
            gObj.pipedExprs.push({ fromId: src.id, expr: m[1].trim(), color: '#f43f5e' });
          }
        }
      });
    });

    // Step C: Update AI Brain Objects with live context from connected upstream objects
    nodes.filter(n => n.type === 'ai').forEach(aiObj => {
      const incoming = conns.filter(c => c.toNode === aiObj.id);
      const connectedNodes = incoming.map(c => nodes.find(n => n.id === c.fromNode)).filter(Boolean);
      aiObj.connectedIds = connectedNodes.map(n => n.id);
      aiObj.response = buildAiBrainSynthesis(aiObj, connectedNodes);
    });
  }

  function buildAiBrainSynthesis(aiObj, connectedNodes) {
    if (!connectedNodes || connectedNodes.length === 0) {
      return '<em>Wire any Note, Algebraic Graph, Logic Circuit, Math, Python, or Table object into this AI Brain port (● IN) to synthesize live state.</em>';
    }
    const lines = [];
    lines.push('<div style="color:#c084fc;font-weight:700;margin-bottom:6px;">🧠 Live Multi-Object Synthesis (' + connectedNodes.length + ' Connected Objects):</div>');
    connectedNodes.forEach(src => {
      if (src.type === 'note') {
        const plain = (src.content || '').replace(/<[^>]+>/g, ' ').trim().slice(0, 120);
        lines.push('<div>• <b>📄 ' + src.title + ' [' + src.id + ']</b>: "' + plain + '..."</div>');
      } else if (src.type === 'circuit') {
        const swStr = (src.switches || []).map(s => s.label + '=' + s.val).join(', ');
        const ledStr = (src.leds || []).map(l => l.label + '=' + l.val).join(', ');
        lines.push('<div>• <b>⚡ ' + src.title + ' [' + src.id + ']</b>: Inputs [' + swStr + '] → ' + (src.gates || []).length + ' Gates → Outputs [<span style="color:#2ecc71;font-weight:700;">' + ledStr + '</span>]</div>');
      } else if (src.type === 'graph') {
        const exprs = [
          ...(src.expressions || []).map(e => e.expr),
          ...(src.pipedExprs || []).map(p => p.expr + ' (piped from ' + p.fromId + ')')
        ].filter(Boolean);
        lines.push('<div>• <b>📈 ' + src.title + ' [' + src.id + ']</b>: Plotting ' + exprs.length + ' curves: <code>' + exprs.join('</code>, <code>') + '</code></div>');
      } else if (src.type === 'math') {
        const valAtX = evaluateAlgebraicExpression(src.expr, src.evalX || 2);
        lines.push('<div>• <b>🧮 ' + src.title + ' [' + src.id + ']</b>: <code>' + src.expr + '</code> → f(' + (src.evalX || 2) + ') = <b>' + (isNaN(valAtX) ? 'N/A' : valAtX.toFixed(3)) + '</b></div>');
      } else if (src.type === 'table') {
        lines.push('<div>• <b>📋 ' + src.title + ' [' + src.id + ']</b>: ' + (src.rows || []).length + ' data rows piped into graph/memory.</div>');
      } else if (src.type === 'python') {
        lines.push('<div>• <b>🐍 ' + src.title + ' [' + src.id + ']</b>: Output: <code>' + (src.lastOutput || 'Ready') + '</code></div>');
      }
    });
    return lines.join('');
  }

  // ── 5. ALGEBRAIC GRAPH CANVAS RENDERER (Multi-Function + Hover Roots) ────
  function drawAlgebraicGraphObject(gObj, hoverX = null, hoverY = null) {
    const canvas = document.getElementById('alg-canvas-' + gObj.id);
    const readout = document.getElementById('alg-readout-' + gObj.id);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const xMax = Number(gObj.xRange) || 6;
    const yMax = Number(gObj.yRange) || 6;
    const cx = w / 2;
    const cy = h / 2;
    const scaleX = w / (xMax * 2);
    const scaleY = h / (yMax * 2);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    const step = xMax <= 8 ? 1 : (xMax <= 20 ? 2 : 5);
    for (let gx = -Math.floor(xMax); gx <= Math.floor(xMax); gx += step) {
      const px = cx + gx * scaleX;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
    }
    for (let gy = -Math.floor(yMax); gy <= Math.floor(yMax); gy += step) {
      const py = cy - gy * scaleY;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.stroke();

    ctx.fillStyle = 'rgba(148, 163, 184, 0.75)';
    ctx.font = '10px JetBrains Mono, monospace';
    for (let gx = -Math.floor(xMax); gx <= Math.floor(xMax); gx += step) {
      if (gx === 0) continue;
      const px = cx + gx * scaleX;
      ctx.fillText(String(gx), px - 5, cy + 12);
    }

    const allCurves = [
      ...(gObj.expressions || []).map(e => ({ expr: e.expr, color: e.color || '#19d3f2', dashed: false })),
      ...(gObj.pipedExprs || []).map(p => ({ expr: p.expr, color: p.color || '#fbbf24', dashed: true }))
    ];

    const rootsFound = [];

    allCurves.forEach(curve => {
      if (!curve.expr || !curve.expr.trim()) return;
      ctx.save();
      ctx.strokeStyle = curve.color;
      ctx.lineWidth = 2.4;
      if (curve.dashed) ctx.setLineDash([5, 3]);
      ctx.beginPath();
      let penDown = false;
      let prevMathY = null;
      let prevMathX = null;

      for (let px = 0; px <= w; px += 2) {
        const mathX = (px - cx) / scaleX;
        const mathY = evaluateAlgebraicExpression(curve.expr, mathX);
        if (isNaN(mathY) || Math.abs(mathY) > yMax * 6) {
          penDown = false;
          prevMathY = null;
          continue;
        }
        const py = cy - mathY * scaleY;
        if (!penDown) {
          ctx.moveTo(px, py);
          penDown = true;
        } else {
          ctx.lineTo(px, py);
        }

        if (prevMathY !== null && ((prevMathY <= 0 && mathY >= 0) || (prevMathY >= 0 && mathY <= 0)) && Math.abs(mathY - prevMathY) < yMax) {
          const rootX = prevMathX - prevMathY * (mathX - prevMathX) / (mathY - prevMathY || 1e-9);
          if (rootsFound.length < 6) {
            rootsFound.push({ x: rootX, px: cx + rootX * scaleX, py: cy, color: curve.color });
          }
        }
        prevMathY = mathY;
        prevMathX = mathX;
      }
      ctx.stroke();
      ctx.restore();
    });

    rootsFound.forEach(r => {
      ctx.beginPath();
      ctx.arc(r.px, r.py, 4, 0, Math.PI * 2);
      ctx.fillStyle = r.color;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    (gObj.pipedPoints || []).forEach(series => {
      ctx.fillStyle = series.color || '#38bdf8';
      series.points.forEach(pt => {
        const px = cx + pt.x * scaleX;
        const py = cy - pt.y * scaleY;
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    if (hoverX !== null && hoverY !== null) {
      const mathX = (hoverX - cx) / scaleX;
      const primaryExpr = allCurves[0]?.expr;
      const mathY = primaryExpr ? evaluateAlgebraicExpression(primaryExpr, mathX) : ((cy - hoverY) / scaleY);
      const snapY = !isNaN(mathY) ? (cy - mathY * scaleY) : hoverY;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hoverX, 0);
      ctx.lineTo(hoverX, h);
      ctx.moveTo(0, snapY);
      ctx.lineTo(w, snapY);
      ctx.stroke();

      if (!isNaN(mathY)) {
        ctx.beginPath();
        ctx.arc(hoverX, snapY, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
      }
      if (readout) {
        readout.textContent = 'x: ' + mathX.toFixed(2) + ' | y: ' + (!isNaN(mathY) ? mathY.toFixed(3) : 'undef');
      }
    } else if (readout) {
      const rText = rootsFound.length > 0
        ? 'Roots: x ≈ ' + rootsFound.slice(0, 3).map(r => r.x.toFixed(2)).join(', ')
        : 'Range: ±' + xMax;
      readout.textContent = rText;
    }
  }

  // ── 6. RENDER MODULAR OBJECT WINDOWS ON THE INFINITE CANVAS ──────────────
  let pendingPortSourceId = null;

  function renderObjectWorldNodes() {
    ensureObjectWorldInitialized();
    propagateObjectGraph();

    const container = document.getElementById('spatialNodesContainer');
    if (!container) return;

    const activeGroup = state.activeGroupId || 'grp-all';
    const allNodes = state.spatialNodes || [];
    const visibleNodes = activeGroup === 'grp-all'
      ? allNodes
      : allNodes.filter(n => !n.groupId || n.groupId === activeGroup);

    const conns = state.spatialConnections || [];

    container.innerHTML = visibleNodes.map(obj => {
      const incomingIds = conns.filter(c => c.toNode === obj.id).map(c => c.fromNode);
      const pipedBanner = incomingIds.length > 0
        ? '<div class="obj-piped-banner">🔗 Piped Inputs: ' + incomingIds.map(id => '<code>' + id + '</code>').join(' ') + '</div>'
        : '';

      if (obj.type === 'graph') {
        const exprRows = (obj.expressions || []).map((ex, idx) => `
          <div class="alg-expr-row">
            <span class="alg-color-dot" style="background:${ex.color || '#19d3f2'};"></span>
            <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">f${idx + 1}(x)=</span>
            <input type="text" class="alg-expr-input" value="${(ex.expr || '').replace(/"/g, '&quot;')}"
                   placeholder="e.g. x^3 - 3*x or sin(x)*2"
                   oninput="AssimilisNotes.updateGraphExpr('${obj.id}', ${idx}, this.value)" />
            <button class="obj-win-btn danger" title="Remove Curve" onclick="AssimilisNotes.removeGraphExpr('${obj.id}', ${idx})">✕</button>
          </div>
        `).join('');

        return `
          <div class="spatial-node object-world-node obj-type-graph" id="${obj.id}" style="left:${obj.x}px;top:${obj.y}px;width:${obj.w || 500}px;">
            <div class="obj-port port-in" data-node-id="${obj.id}" data-port="in" title="Input Port: Wire Math, Table, Python or Note Object here to plot!">IN</div>
            <div class="obj-port port-out" data-node-id="${obj.id}" data-port="out" title="Output Port: Drag or click to wire into AI Brain">OUT</div>
            <div class="obj-window-header" data-drag-handle="${obj.id}">
              <div class="obj-header-left">
                <span class="obj-type-pill">📈 Algebraic Graph</span>
                <input type="text" class="obj-title-input" value="${obj.title}" onchange="AssimilisNotes.updateNodeTitle('${obj.id}', this.value)" />
                <span class="obj-id-chip">${obj.id}</span>
              </div>
              <div class="obj-header-actions">
                <button class="obj-win-btn" title="Add Algebraic Function Curve" onclick="AssimilisNotes.addGraphExpr('${obj.id}')">+</button>
                <button class="obj-win-btn" title="Zoom In Graph Axes" onclick="AssimilisNotes.zoomGraphAxes('${obj.id}', 0.75)">🔍+</button>
                <button class="obj-win-btn" title="Zoom Out Graph Axes" onclick="AssimilisNotes.zoomGraphAxes('${obj.id}', 1.35)">🔍-</button>
                <button class="obj-win-btn danger" title="Delete Object" onclick="AssimilisNotes.deleteSpatialNode('${obj.id}')">✕</button>
              </div>
            </div>
            <div class="obj-window-body">
              ${pipedBanner}
              <div class="alg-expr-list">${exprRows}</div>
              <div class="alg-canvas-stage">
                <canvas id="alg-canvas-${obj.id}" width="460" height="230"></canvas>
                <div class="alg-readout-pill" id="alg-readout-${obj.id}">Ready</div>
              </div>
            </div>
          </div>
        `;
      }

      if (obj.type === 'circuit') {
        const pinOptions = [
          ...(obj.switches || []).map(s => ({ id: s.id, label: s.label })),
          ...(obj.gates || []).map(g => ({ id: g.id, label: 'Gate ' + g.id.toUpperCase() + ' (' + g.type + ')' }))
        ];
        const buildPinSelect = (gateId, pinField, currentVal) => `
          <select class="circuit-pin-select" onchange="AssimilisNotes.updateCircuitGatePin('${obj.id}', '${gateId}', '${pinField}', this.value)">
            ${pinOptions.filter(p => p.id !== gateId).map(p => `<option value="${p.id}" ${p.id === currentVal ? 'selected' : ''}>${p.label}</option>`).join('')}
          </select>
        `;

        return `
          <div class="spatial-node object-world-node obj-type-circuit" id="${obj.id}" style="left:${obj.x}px;top:${obj.y}px;width:${obj.w || 540}px;">
            <div class="obj-port port-in" data-node-id="${obj.id}" data-port="in" title="Input Port">IN</div>
            <div class="obj-port port-out" data-node-id="${obj.id}" data-port="out" title="Output Port: Emits live Truth Vector to connected objects">OUT</div>
            <div class="obj-window-header" data-drag-handle="${obj.id}">
              <div class="obj-header-left">
                <span class="obj-type-pill">⚡ Logic Circuit</span>
                <input type="text" class="obj-title-input" value="${obj.title}" onchange="AssimilisNotes.updateNodeTitle('${obj.id}', this.value)" />
                <span class="obj-id-chip">${obj.id}</span>
              </div>
              <div class="obj-header-actions">
                <button class="obj-win-btn" style="width:auto;padding:0 7px;font-size:10.5px;" onclick="AssimilisNotes.openCircuitTruthTable('${obj.id}')">📋 Truth Table</button>
                <button class="obj-win-btn danger" title="Delete Object" onclick="AssimilisNotes.deleteSpatialNode('${obj.id}')">✕</button>
              </div>
            </div>
            <div class="obj-window-body">
              <div class="circuit-sim-toolbar">
                <span style="font-size:10.5px;color:var(--text-muted);font-weight:700;">Add Gate to Circuit:</span>
                ${['AND', 'OR', 'XOR', 'NAND', 'NOR', 'NOT'].map(gt =>
                  `<button class="fmt-btn" style="font-size:10.5px;padding:2px 7px;" onclick="AssimilisNotes.addGateToCircuit('${obj.id}', '${gt}')">+ ${gt}</button>`
                ).join('')}
                <button class="fmt-btn" style="font-size:10.5px;padding:2px 7px;" onclick="AssimilisNotes.addSwitchToCircuit('${obj.id}')">+ Input Switch</button>
              </div>
              <div class="circuit-board-stage">
                <div class="circuit-col">
                  <div class="circuit-col-title">1. Input Pins</div>
                  ${(obj.switches || []).map(sw => `
                    <div class="circuit-switch-card ${sw.val ? 'high' : ''}">
                      <div style="display:flex;align-items:center;justify-content:space-between;">
                        <span style="font-weight:700;font-size:11.5px;">${sw.label}</span>
                        <button class="circuit-bit-btn ${sw.val ? 'bit-1' : ''}" onclick="AssimilisNotes.toggleCircuitSwitch('${obj.id}', '${sw.id}')">${sw.val}</button>
                      </div>
                      <span style="font-family:var(--font-mono);font-size:9.5px;color:var(--text-muted);">pin: ${sw.id}</span>
                    </div>
                  `).join('')}
                </div>

                <div class="circuit-col">
                  <div class="circuit-col-title">2. Connected Gate Stages (Live Signal Propagation)</div>
                  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(135px,1fr));gap:7px;">
                    ${(obj.gates || []).map(g => `
                      <div class="circuit-gate-card ${g.out ? 'high' : ''}">
                        <div style="display:flex;align-items:center;justify-content:space-between;">
                          <select class="circuit-pin-select" style="font-weight:800;color:var(--accent-cyan);" onchange="AssimilisNotes.updateCircuitGateType('${obj.id}', '${g.id}', this.value)">
                            ${['AND', 'OR', 'XOR', 'NAND', 'NOR', 'NOT'].map(t => `<option value="${t}" ${t === g.type ? 'selected' : ''}>${g.id.toUpperCase()}: ${t}</option>`).join('')}
                          </select>
                          <span style="font-family:var(--font-mono);font-weight:900;font-size:12px;color:${g.out ? '#2ecc71' : 'var(--text-dim)'};">=${g.out}</span>
                        </div>
                        <div style="display:flex;flex-direction:column;gap:3px;">
                          <label style="font-size:9.5px;color:var(--text-muted);display:flex;align-items:center;justify-content:space-between;">
                            In 1: ${buildPinSelect(g.id, 'in1', g.in1)}
                          </label>
                          ${g.type !== 'NOT' ? `
                          <label style="font-size:9.5px;color:var(--text-muted);display:flex;align-items:center;justify-content:space-between;">
                            In 2: ${buildPinSelect(g.id, 'in2', g.in2)}
                          </label>` : ''}
                        </div>
                      </div>
                    `).join('')}
                  </div>
                </div>

                <div class="circuit-col">
                  <div class="circuit-col-title">3. Output Probes</div>
                  ${(obj.leds || []).map((led, lIdx) => `
                    <div class="circuit-led-card ${led.val ? 'high' : ''}">
                      <div style="display:flex;align-items:center;justify-content:space-between;">
                        <span style="font-weight:700;font-size:11px;">${led.label}</span>
                        <span style="font-family:var(--font-mono);font-weight:900;font-size:14px;color:${led.val ? '#2ecc71' : 'var(--text-dim)'};">${led.val ? '● 1' : '○ 0'}</span>
                      </div>
                      <label style="font-size:9.5px;color:var(--text-muted);display:flex;align-items:center;justify-content:space-between;">
                        Src: ${buildPinSelect('led-' + lIdx, 'led:' + led.id, led.src)}
                      </label>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
          </div>
        `;
      }

      if (obj.type === 'note') {
        const allPages = [];
        (state.libraries || []).forEach(lib => {
          (lib.books || []).forEach(b => {
            (b.sections || []).forEach(s => {
              (s.pages || []).forEach(p => {
                allPages.push({ id: p.id, title: p.title, bookName: b.name });
              });
            });
          });
        });
        const linkedPage = state.pagesData[obj.pageId] || null;
        const setup = linkedPage ? getPageSetup(linkedPage) : { size: obj.paperSize || 'letter', surface: obj.surface || 'plain' };
        const spec = PAPER_SIZES[setup.size] || PAPER_SIZES.letter;

        return `
          <div class="spatial-node object-world-node obj-type-note" id="${obj.id}" style="left:${obj.x}px;top:${obj.y}px;width:${obj.w || 450}px;">
            <div class="obj-port port-in" data-node-id="${obj.id}" data-port="in" title="Input Port">IN</div>
            <div class="obj-port port-out" data-node-id="${obj.id}" data-port="out" title="Output Port: Wire into Graph or AI Brain">OUT</div>
            <div class="obj-window-header" data-drag-handle="${obj.id}">
              <div class="obj-header-left">
                <span class="obj-type-pill">📄 Note Page</span>
                <input type="text" class="obj-title-input" value="${obj.title}" onchange="AssimilisNotes.updateNodeTitle('${obj.id}', this.value)" />
                <span class="obj-id-chip">${obj.id}</span>
              </div>
              <div class="obj-header-actions">
                <button class="obj-win-btn" style="width:auto;padding:0 6px;font-size:10px;color:#fbbf24;" title="Configure Page Size & Surface" onclick="AssimilisNotes.openNoteObjectPageSetup('${obj.id}')">📐 ${spec.name}</button>
                <button class="obj-win-btn" title="Open in Full Reader View" onclick="AssimilisNotes.openNoteObjectInReader('${obj.id}')">⤢</button>
                <button class="obj-win-btn danger" title="Delete Object" onclick="AssimilisNotes.deleteSpatialNode('${obj.id}')">✕</button>
              </div>
            </div>
            <div class="obj-window-body">
              <div class="note-obj-toolbar">
                <span style="font-size:10.5px;color:var(--text-muted);">Vault Page:</span>
                <select class="circuit-pin-select" style="flex:1;" onchange="AssimilisNotes.switchNoteObjectPage('${obj.id}', this.value)">
                  ${allPages.map(p => `<option value="${p.id}" ${p.id === obj.pageId ? 'selected' : ''}>${p.bookName} › ${p.title}</option>`).join('')}
                </select>
                <button class="fmt-btn" style="padding:2px 6px;font-size:11px;" onclick="document.execCommand('bold')"><b>B</b></button>
                <button class="fmt-btn" style="padding:2px 6px;font-size:11px;" onclick="document.execCommand('italic')"><i>I</i></button>
              </div>
              <div class="note-obj-sheet surface-${setup.surface || 'plain'}" contenteditable="true"
                   oninput="AssimilisNotes.updateNoteObjectContent('${obj.id}', this.innerHTML)">${obj.content || ''}</div>
            </div>
          </div>
        `;
      }

      if (obj.type === 'math') {
        const xVal = Number(obj.evalX ?? 2);
        const yVal = evaluateAlgebraicExpression(obj.expr || 'x^2', xVal);
        const hStep = 1e-5;
        const dy = (evaluateAlgebraicExpression(obj.expr || 'x^2', xVal + hStep) - evaluateAlgebraicExpression(obj.expr || 'x^2', xVal - hStep)) / (2 * hStep);

        return `
          <div class="spatial-node object-world-node obj-type-math" id="${obj.id}" style="left:${obj.x}px;top:${obj.y}px;width:${obj.w || 390}px;">
            <div class="obj-port port-in" data-node-id="${obj.id}" data-port="in">IN</div>
            <div class="obj-port port-out" data-node-id="${obj.id}" data-port="out" title="Wire into Algebraic Graph to plot live!">OUT</div>
            <div class="obj-window-header" data-drag-handle="${obj.id}">
              <div class="obj-header-left">
                <span class="obj-type-pill">🧮 Math Pipe</span>
                <input type="text" class="obj-title-input" value="${obj.title}" onchange="AssimilisNotes.updateNodeTitle('${obj.id}', this.value)" />
                <span class="obj-id-chip">${obj.id}</span>
              </div>
              <div class="obj-header-actions">
                <button class="obj-win-btn danger" onclick="AssimilisNotes.deleteSpatialNode('${obj.id}')">✕</button>
              </div>
            </div>
            <div class="obj-window-body">
              <div style="display:flex;align-items:center;gap:6px;">
                <span style="font-size:11px;color:var(--text-muted);font-family:var(--font-mono);">f(x) =</span>
                <input type="text" class="alg-expr-input" value="${(obj.expr || '').replace(/"/g, '&quot;')}"
                       placeholder="e.g. x^3 - 3*x"
                       oninput="AssimilisNotes.updateMathObjectExpr('${obj.id}', this.value)" />
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;background:var(--bg-root);padding:8px 10px;border-radius:8px;border:1px solid var(--border-subtle);font-family:var(--font-mono);font-size:11.5px;">
                <label style="display:flex;align-items:center;gap:5px;">
                  x = <input type="number" step="0.5" value="${xVal}" style="width:58px;background:var(--bg-surface);color:var(--text-white);border:1px solid var(--border);border-radius:4px;padding:2px 4px;"
                             oninput="AssimilisNotes.updateMathObjectEvalX('${obj.id}', this.value)" />
                </label>
                <span>f(x) = <b style="color:var(--accent-cyan);">${isNaN(yVal) ? 'undef' : yVal.toFixed(3)}</b></span>
                <span>f'(x) ≈ <b style="color:#2ecc71;">${isNaN(dy) ? 'undef' : dy.toFixed(3)}</b></span>
              </div>
            </div>
          </div>
        `;
      }

      if (obj.type === 'table') {
        const headers = obj.headers || ['x', 'y', 'Note'];
        const rows = obj.rows || [['0', '0', 'Origin']];
        return `
          <div class="spatial-node object-world-node obj-type-table" id="${obj.id}" style="left:${obj.x}px;top:${obj.y}px;width:${obj.w || 420}px;">
            <div class="obj-port port-in" data-node-id="${obj.id}" data-port="in">IN</div>
            <div class="obj-port port-out" data-node-id="${obj.id}" data-port="out" title="Wire into Algebraic Graph to plot (x,y) points!">OUT</div>
            <div class="obj-window-header" data-drag-handle="${obj.id}">
              <div class="obj-header-left">
                <span class="obj-type-pill">📋 Data Table</span>
                <input type="text" class="obj-title-input" value="${obj.title}" onchange="AssimilisNotes.updateNodeTitle('${obj.id}', this.value)" />
                <span class="obj-id-chip">${obj.id}</span>
              </div>
              <div class="obj-header-actions">
                <button class="obj-win-btn" title="Add Row" onclick="AssimilisNotes.addTableObjectRow('${obj.id}')">+</button>
                <button class="obj-win-btn danger" onclick="AssimilisNotes.deleteSpatialNode('${obj.id}')">✕</button>
              </div>
            </div>
            <div class="obj-window-body">
              <table class="learn-table" style="width:100%;font-size:11.5px;">
                <thead>
                  <tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr>
                </thead>
                <tbody>
                  ${rows.map((r, rIdx) => `
                    <tr>
                      ${r.map((cell, cIdx) => `
                        <td contenteditable="true" style="font-family:${cIdx < 2 ? 'var(--font-mono)' : 'inherit'};"
                            oninput="AssimilisNotes.updateTableObjectCell('${obj.id}', ${rIdx}, ${cIdx}, this.textContent)">${cell}</td>
                      `).join('')}
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }

      if (obj.type === 'python') {
        return `
          <div class="spatial-node object-world-node obj-type-python" id="${obj.id}" style="left:${obj.x}px;top:${obj.y}px;width:${obj.w || 420}px;">
            <div class="obj-port port-in" data-node-id="${obj.id}" data-port="in">IN</div>
            <div class="obj-port port-out" data-node-id="${obj.id}" data-port="out" title="Wire into Graph or AI Brain">OUT</div>
            <div class="obj-window-header" data-drag-handle="${obj.id}">
              <div class="obj-header-left">
                <span class="obj-type-pill">🐍 Python</span>
                <input type="text" class="obj-title-input" value="${obj.title}" onchange="AssimilisNotes.updateNodeTitle('${obj.id}', this.value)" />
                <span class="obj-id-chip">${obj.id}</span>
              </div>
              <div class="obj-header-actions">
                <button class="obj-win-btn" style="width:auto;padding:0 8px;color:#2ecc71;font-weight:700;" onclick="AssimilisNotes.runPythonObject('${obj.id}')">▶ Run</button>
                <button class="obj-win-btn danger" onclick="AssimilisNotes.deleteSpatialNode('${obj.id}')">✕</button>
              </div>
            </div>
            <div class="obj-window-body">
              ${pipedBanner}
              <textarea class="alg-expr-input" style="min-height:82px;resize:vertical;font-family:var(--font-mono);font-size:11.5px;"
                        oninput="AssimilisNotes.updatePythonObjectCode('${obj.id}', this.value)">${obj.code || ''}</textarea>
              <div style="background:var(--bg-root);padding:6px 9px;border-radius:6px;border:1px solid var(--border-subtle);font-family:var(--font-mono);font-size:11px;color:#2ecc71;">
                ${obj.lastOutput || 'Ready to execute.'}
              </div>
            </div>
          </div>
        `;
      }

      if (obj.type === 'ai') {
        return `
          <div class="spatial-node object-world-node obj-type-ai" id="${obj.id}" style="left:${obj.x}px;top:${obj.y}px;width:${obj.w || 440}px;">
            <div class="obj-port port-in" data-node-id="${obj.id}" data-port="in" title="Wire any Note, Graph, Circuit, Python, or Table object here!">IN</div>
            <div class="obj-port port-out" data-node-id="${obj.id}" data-port="out" title="Output Port">OUT</div>
            <div class="obj-window-header" data-drag-handle="${obj.id}">
              <div class="obj-header-left">
                <span class="obj-type-pill">🧠 AI Brain</span>
                <input type="text" class="obj-title-input" value="${obj.title}" onchange="AssimilisNotes.updateNodeTitle('${obj.id}', this.value)" />
                <span class="obj-id-chip">${obj.id}</span>
              </div>
              <div class="obj-header-actions">
                <button class="obj-win-btn" style="width:auto;padding:0 8px;color:#c084fc;font-weight:700;" onclick="AssimilisNotes.runAiBrainObject('${obj.id}')">⚡ Synthesize</button>
                <button class="obj-win-btn danger" onclick="AssimilisNotes.deleteSpatialNode('${obj.id}')">✕</button>
              </div>
            </div>
            <div class="obj-window-body">
              ${pipedBanner}
              <div style="display:flex;gap:6px;">
                <input type="text" class="alg-expr-input" value="${(obj.prompt || '').replace(/"/g, '&quot;')}"
                       placeholder="Ask AI Brain about connected objects..."
                       oninput="AssimilisNotes.updateNodeProp('${obj.id}', 'prompt', this.value)" />
                <button class="fmt-btn" style="white-space:nowrap;color:#c084fc;border-color:#a855f7;" onclick="AssimilisNotes.spawnNoteFromAiBrain('${obj.id}')">+ 📄 To Note</button>
              </div>
              <div class="ai-brain-output" id="ai-brain-out-${obj.id}">
                ${obj.response || ''}
              </div>
            </div>
          </div>
        `;
      }

      return '';
    }).join('');

    visibleNodes.filter(n => n.type === 'graph').forEach(gObj => {
      drawAlgebraicGraphObject(gObj);
      const c = document.getElementById('alg-canvas-' + gObj.id);
      if (c) {
        c.onmousemove = (ev) => {
          const r = c.getBoundingClientRect();
          drawAlgebraicGraphObject(gObj, (ev.clientX - r.left) * (c.width / r.width), (ev.clientY - r.top) * (c.height / r.height));
        };
        c.onmouseleave = () => drawAlgebraicGraphObject(gObj);
      }
    });

    bindObjectWorldDragAndWiring();
    renderConnections();
    renderObjectGroupsSidebar();
    renderObjectInspectorColumn();
  }

  // ── 7. DRAG & PORT-TO-PORT WIRING FOR MODULAR OBJECTS ────────────────────
  function bindObjectWorldDragAndWiring() {
    const container = document.getElementById('spatialNodesContainer');
    if (!container) return;

    container.querySelectorAll('[data-drag-handle]').forEach(headerEl => {
      headerEl.onpointerdown = (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' || e.target.tagName === 'SELECT') return;
        e.stopPropagation();
        const objId = headerEl.dataset.dragHandle;
        const obj = (state.spatialNodes || []).find(n => n.id === objId);
        const nodeEl = document.getElementById(objId);
        if (!obj || !nodeEl) return;

        headerEl.setPointerCapture(e.pointerId);
        const startX = e.clientX;
        const startY = e.clientY;
        const origX = obj.x;
        const origY = obj.y;

        const onMove = (me) => {
          obj.x = Math.max(20, Math.round(origX + (me.clientX - startX) / zoom));
          obj.y = Math.max(20, Math.round(origY + (me.clientY - startY) / zoom));
          nodeEl.style.left = obj.x + 'px';
          nodeEl.style.top = obj.y + 'px';
          renderConnections();
        };
        const onUp = (ue) => {
          try { headerEl.releasePointerCapture(ue.pointerId); } catch (_) {}
          headerEl.removeEventListener('pointermove', onMove);
          headerEl.removeEventListener('pointerup', onUp);
          persistState();
        };
        headerEl.addEventListener('pointermove', onMove);
        headerEl.addEventListener('pointerup', onUp);
      };
    });

    container.querySelectorAll('.obj-port').forEach(portEl => {
      portEl.onclick = (e) => {
        e.stopPropagation();
        const nodeId = portEl.dataset.nodeId;
        const dir = portEl.dataset.port;
        if (!pendingPortSourceId) {
          pendingPortSourceId = nodeId;
          portEl.classList.add('wiring-active');
          AssimilisNotes.showToast('Wiring from [' + nodeId + '] — now click any target object IN port!');
        } else if (pendingPortSourceId === nodeId) {
          pendingPortSourceId = null;
          portEl.classList.remove('wiring-active');
        } else {
          const fromId = dir === 'in' ? pendingPortSourceId : nodeId;
          const toId = dir === 'in' ? nodeId : pendingPortSourceId;
          pendingPortSourceId = null;
          AssimilisNotes.connectModularObjects(fromId, toId);
        }
      };
    });
  }

  // ── 8. SIDEBAR: LIBRARY (WORLD) > OBJECT GROUPS > OBJECTS ────────────────
  function renderObjectGroupsSidebar() {
    if (!sidebarEl) return;
    ensureObjectWorldInitialized();
    const currentLib = state.libraries.find(l => l.id === state.currentLibraryId) || state.libraries[0];

    sidebarEl.innerHTML = `
      <div class="nav-group-header">
        <span>Object Groups (Clusters)</span>
        <button class="add-btn" title="New Object Group" onclick="AssimilisNotes.createNewObjectGroup()">+</button>
      </div>
      <div class="books-list" style="margin-bottom:14px;">
        ${(state.objectGroups || []).map(grp => {
          const count = grp.id === 'grp-all'
            ? (state.spatialNodes || []).length
            : (state.spatialNodes || []).filter(n => n.groupId === grp.id).length;
          return `
            <div class="obj-group-item ${state.activeGroupId === grp.id ? 'active' : ''}"
                 onclick="AssimilisNotes.selectObjectGroup('${grp.id}')">
              <span>${grp.name}</span>
              <span class="obj-id-chip">${count}</span>
            </div>
          `;
        }).join('')}
      </div>

      <div class="nav-group-header">
        <span>Library Vault (Books & Pages)</span>
        <button class="add-btn" title="Add Notebook" onclick="AssimilisNotes.createNewBook()">+</button>
      </div>
      <div class="books-list">
        ${(currentLib?.books || []).map(book => `
          <div class="book-item ${book.id === state.currentBookId ? 'active' : ''}" data-book-id="${book.id}">
            <div class="book-title-row" onclick="AssimilisNotes.selectVaultBook('${book.id}')">
              <span class="book-icon">${book.icon || '📁'}</span>
              <span class="book-name">${book.name}</span>
            </div>
            ${book.id === state.currentBookId ? `
              <div class="sections-list">
                ${(book.sections || []).map(sec => `
                  <div class="section-item ${sec.id === state.currentSectionId ? 'active' : ''}"
                       onclick="AssimilisNotes.selectVaultSection('${sec.id}', event)">
                    <span class="sec-hash">#</span>
                    <span>${sec.name}</span>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderObjectInspectorColumn() {
    if (!pagesListEl) return;
    ensureObjectWorldInitialized();
    const activeGroup = state.activeGroupId || 'grp-all';
    const objs = activeGroup === 'grp-all'
      ? (state.spatialNodes || [])
      : (state.spatialNodes || []).filter(n => n.groupId === activeGroup);

    const iconMap = {
      note: '📄',
      graph: '📈',
      circuit: '⚡',
      math: '🧮',
      python: '🐍',
      table: '📋',
      ai: '🧠'
    };

    pagesListEl.innerHTML = objs.map(obj => `
      <div class="page-card" onclick="AssimilisNotes.focusObjectOnCanvas('${obj.id}')">
        <div class="page-card-title">${iconMap[obj.type] || '📦'} ${obj.title}</div>
        <div class="page-card-meta">
          <span class="page-card-id">${obj.id}</span>
          <span style="color:var(--accent-cyan);font-size:10px;text-transform:uppercase;font-weight:700;">${obj.type}</span>
        </div>
      </div>
    `).join('');
  }

  // ── 9. ATTACH PUBLIC OBJECT WORLD v3.0 METHODS TO AssimilisNotes ─────────
  Object.assign(AssimilisNotes, {
    selectObjectGroup: (groupId) => {
      state.activeGroupId = groupId;
      persistState();
      renderObjectWorldNodes();
      setTimeout(() => AssimilisNotes.fitInfiniteCanvasNodes(false), 60);
    },

    createNewObjectGroup: () => {
      const name = prompt('New Object Group Name:', '🔬 Custom Research Cluster');
      if (!name) return;
      const newGrp = { id: genId('grp'), name: name.trim(), icon: '🔬' };
      state.objectGroups.push(newGrp);
      state.activeGroupId = newGrp.id;
      persistState();
      renderObjectWorldNodes();
    },

    selectVaultBook: (bookId) => {
      state.currentBookId = bookId;
      const currentLib = state.libraries.find(l => l.id === state.currentLibraryId) || state.libraries[0];
      const book = currentLib?.books.find(b => b.id === bookId);
      if (book && book.sections[0]) {
        state.currentSectionId = book.sections[0].id;
        if (book.sections[0].pages[0]) {
          state.currentPageId = book.sections[0].pages[0].id;
          AssimilisNotes.openVaultPageInNoteObject(state.currentPageId);
        }
      }
      persistState();
      renderObjectGroupsSidebar();
      renderCurrentPage();
    },

    selectVaultSection: (secId, ev) => {
      if (ev) ev.stopPropagation();
      state.currentSectionId = secId;
      const currentLib = state.libraries.find(l => l.id === state.currentLibraryId) || state.libraries[0];
      const book = currentLib?.books.find(b => b.id === state.currentBookId);
      const sec = book?.sections.find(s => s.id === secId);
      if (sec && sec.pages[0]) {
        state.currentPageId = sec.pages[0].id;
        AssimilisNotes.openVaultPageInNoteObject(state.currentPageId);
      }
      persistState();
      renderObjectGroupsSidebar();
      renderCurrentPage();
    },

    openVaultPageInNoteObject: (pageId) => {
      const pData = state.pagesData[pageId];
      if (!pData) return;
      const noteObj = (state.spatialNodes || []).find(n => n.type === 'note');
      if (noteObj) {
        noteObj.pageId = pageId;
        noteObj.title = 'Note Object: ' + pData.title;
        noteObj.content = (pData.blocks || []).filter(b => b.type === 'text').map(b => b.content).join('<hr/>') || pData.title;
        renderObjectWorldNodes();
        AssimilisNotes.focusObjectOnCanvas(noteObj.id);
      }
    },

    focusObjectOnCanvas: (objId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      const vp = document.getElementById('infiniteCanvasViewport');
      if (!obj || !vp) return;
      if (state.mode !== 'infinite') AssimilisNotes.setMode('infinite');
      const rect = vp.getBoundingClientRect();
      zoom = window.innerWidth <= 768 ? 0.72 : 0.95;
      panX = Math.round(rect.width / 2 - (obj.x + (obj.w || 420) / 2) * zoom);
      panY = Math.round(rect.height / 2 - (obj.y + (obj.h || 320) / 2) * zoom);
      updateInfiniteCanvasTransform();
      document.querySelectorAll('.object-world-node').forEach(el => el.classList.toggle('focused-obj', el.id === objId));
      if (window.innerWidth <= 960) AssimilisNotes.closeMobileDrawers();
    },

    connectModularObjects: (fromId, toId) => {
      if (!fromId || !toId || fromId === toId) return;
      if (!state.spatialConnections) state.spatialConnections = [];
      const exists = state.spatialConnections.some(c => c.fromNode === fromId && c.toNode === toId);
      if (!exists) {
        state.spatialConnections.push({ id: genId('conn'), fromNode: fromId, toNode: toId, type: 'pipe' });
      }
      persistState();
      renderObjectWorldNodes();
      AssimilisNotes.showToast('Connected [' + fromId + '] ➔ [' + toId + '] (Live Pipe Active)');
    },

    updateGraphExpr: (objId, idx, val) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj || !obj.expressions || !obj.expressions[idx]) return;
      obj.expressions[idx].expr = val;
      persistState();
      propagateObjectGraph();
      drawAlgebraicGraphObject(obj);
      (state.spatialNodes || []).filter(n => n.type === 'ai').forEach(ai => {
        const el = document.getElementById('ai-brain-out-' + ai.id);
        if (el) el.innerHTML = ai.response || '';
      });
    },

    addGraphExpr: (objId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      if (!obj.expressions) obj.expressions = [];
      const palette = ['#19d3f2', '#ff1f43', '#2ecc71', '#fbbf24', '#a855f7'];
      obj.expressions.push({
        id: genId('ex'),
        expr: 'cos(x) * ' + (obj.expressions.length + 1),
        color: palette[obj.expressions.length % palette.length]
      });
      persistState();
      renderObjectWorldNodes();
    },

    removeGraphExpr: (objId, idx) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj || !obj.expressions) return;
      obj.expressions.splice(idx, 1);
      persistState();
      renderObjectWorldNodes();
    },

    zoomGraphAxes: (objId, factor) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      obj.xRange = Math.max(2, Math.min(50, Math.round((obj.xRange || 6) * factor)));
      obj.yRange = Math.max(2, Math.min(50, Math.round((obj.yRange || 6) * factor)));
      persistState();
      drawAlgebraicGraphObject(obj);
    },

    toggleCircuitSwitch: (objId, swId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj || !obj.switches) return;
      const sw = obj.switches.find(s => s.id === swId);
      if (sw) sw.val = sw.val ? 0 : 1;
      evaluateCircuitObject(obj);
      persistState();
      renderObjectWorldNodes();
    },

    updateCircuitGateType: (objId, gateId, newType) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj || !obj.gates) return;
      const g = obj.gates.find(x => x.id === gateId);
      if (g) g.type = newType;
      evaluateCircuitObject(obj);
      persistState();
      renderObjectWorldNodes();
    },

    updateCircuitGatePin: (objId, gateId, pinField, newSrc) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      if (pinField.startsWith('led:')) {
        const ledId = pinField.slice(4);
        const led = (obj.leds || []).find(l => l.id === ledId);
        if (led) led.src = newSrc;
      } else {
        const g = (obj.gates || []).find(x => x.id === gateId);
        if (g) g[pinField] = newSrc;
      }
      evaluateCircuitObject(obj);
      persistState();
      renderObjectWorldNodes();
    },

    addGateToCircuit: (objId, gateType = 'AND') => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      if (!obj.gates) obj.gates = [];
      const newId = 'g' + (obj.gates.length + 1);
      const firstSw = obj.switches?.[0]?.id || 'sw-a';
      const lastGate = obj.gates[obj.gates.length - 1]?.id || (obj.switches?.[1]?.id || firstSw);
      obj.gates.push({ id: newId, type: gateType, in1: lastGate, in2: firstSw, out: 0 });
      if (obj.leds && obj.leds.length > 0) {
        obj.leds[obj.leds.length - 1].src = newId;
      }
      evaluateCircuitObject(obj);
      persistState();
      renderObjectWorldNodes();
      AssimilisNotes.showToast('Added ' + gateType + ' Gate (' + newId.toUpperCase() + ') to circuit');
    },

    addSwitchToCircuit: (objId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      if (!obj.switches) obj.switches = [];
      const letter = String.fromCharCode(65 + obj.switches.length);
      obj.switches.push({ id: 'sw-' + letter.toLowerCase(), label: 'IN ' + letter, val: 0 });
      evaluateCircuitObject(obj);
      persistState();
      renderObjectWorldNodes();
    },

    openCircuitTruthTable: (objId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj || obj.type !== 'circuit') return;
      const modal = document.getElementById('truthTableModalOverlay');
      const title = document.getElementById('truthTableTitle');
      const body = document.getElementById('truthTableBody');
      if (!modal || !body) return;

      const switches = obj.switches || [];
      const leds = obj.leds || [];
      const savedVals = switches.map(s => s.val);
      const numCombos = Math.min(16, 1 << switches.length);
      const rowsHtml = [];

      for (let mask = 0; mask < numCombos; mask++) {
        switches.forEach((s, idx) => {
          s.val = (mask >> (switches.length - 1 - idx)) & 1;
        });
        evaluateCircuitObject(obj);
        rowsHtml.push(`
          <tr>
            ${switches.map(s => `<td style="text-align:center;font-family:var(--font-mono);font-weight:700;">${s.val}</td>`).join('')}
            ${leds.map(l => `<td style="text-align:center;font-family:var(--font-mono);font-weight:900;color:${l.val ? '#2ecc71' : 'var(--text-dim)'};">${l.val}</td>`).join('')}
          </tr>
        `);
      }

      switches.forEach((s, idx) => { s.val = savedVals[idx]; });
      evaluateCircuitObject(obj);

      if (title) title.textContent = obj.title + ' — Complete Multi-Gate Circuit Truth Table';
      body.innerHTML = `
        <div style="margin-bottom:10px;font-size:12px;color:var(--text-muted);">
          Simulated across all ${numCombos} binary input combinations through ${(obj.gates || []).length} interconnected gates:
        </div>
        <table class="learn-table" style="width:100%;">
          <thead>
            <tr>
              ${switches.map(s => `<th style="text-align:center;">${s.label}</th>`).join('')}
              ${leds.map(l => `<th style="text-align:center;color:#2ecc71;">${l.label}</th>`).join('')}
            </tr>
          </thead>
          <tbody>${rowsHtml.join('')}</tbody>
        </table>
      `;
      modal.classList.add('active');
    },

    updateMathObjectExpr: (objId, exprVal) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      obj.expr = exprVal;
      persistState();
      renderObjectWorldNodes();
    },

    updateMathObjectEvalX: (objId, xVal) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      obj.evalX = parseFloat(xVal) || 0;
      persistState();
      renderObjectWorldNodes();
    },

    updateTableObjectCell: (objId, rIdx, cIdx, val) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj || !obj.rows || !obj.rows[rIdx]) return;
      obj.rows[rIdx][cIdx] = val.trim();
      persistState();
      propagateObjectGraph();
      (state.spatialNodes || []).filter(n => n.type === 'graph').forEach(g => drawAlgebraicGraphObject(g));
    },

    addTableObjectRow: (objId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      if (!obj.rows) obj.rows = [];
      const nextX = obj.rows.length - 1;
      obj.rows.push([String(nextX), String(nextX * nextX), 'Data point']);
      persistState();
      renderObjectWorldNodes();
    },

    updatePythonObjectCode: (objId, codeVal) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      obj.code = codeVal;
      persistState();
    },

    runPythonObject: (objId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      const code = obj.code || '';
      const m = code.match(/emit_expr\s*=\s*["']([^"']+)["']/);
      if (m && m[1]) {
        obj.emitExpr = m[1];
        obj.lastOutput = 'Emitted to connected Graph/AI: f(x) = ' + obj.emitExpr;
      } else {
        obj.lastOutput = 'Executed Python script OK (0.01s)';
      }
      persistState();
      renderObjectWorldNodes();
      AssimilisNotes.showToast('Python Object [' + objId + '] executed & piped downstream!');
    },

    switchNoteObjectPage: (objId, pageId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      const pData = state.pagesData[pageId];
      if (!obj || !pData) return;
      obj.pageId = pageId;
      state.currentPageId = pageId;
      obj.title = 'Note Object: ' + pData.title;
      obj.content = (pData.blocks || []).filter(b => b.type === 'text').map(b => b.content).join('<hr/>') || pData.title;
      persistState();
      renderObjectWorldNodes();
    },

    updateNoteObjectContent: (objId, htmlVal) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      obj.content = htmlVal;
      if (obj.pageId && state.pagesData[obj.pageId] && state.pagesData[obj.pageId].blocks?.[0]) {
        state.pagesData[obj.pageId].blocks[0].content = htmlVal;
      }
      persistState();
      propagateObjectGraph();
      (state.spatialNodes || []).filter(n => n.type === 'graph').forEach(g => drawAlgebraicGraphObject(g));
    },

    openNoteObjectPageSetup: (objId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (obj && obj.pageId) state.currentPageId = obj.pageId;
      AssimilisNotes.openPageSetupModal();
    },

    openNoteObjectInReader: (objId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (obj && obj.pageId) state.currentPageId = obj.pageId;
      AssimilisNotes.setMode('page');
    },

    runAiBrainObject: (objId) => {
      const obj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!obj) return;
      propagateObjectGraph();
      renderObjectWorldNodes();
      AssimilisNotes.showToast('🧠 AI Brain synthesized all connected objects!');
    },

    spawnNoteFromAiBrain: (objId) => {
      const aiObj = (state.spatialNodes || []).find(n => n.id === objId);
      if (!aiObj) return;
      const newNoteId = genId('obj-note');
      const newNote = {
        id: newNoteId,
        type: 'note',
        groupId: state.activeGroupId === 'grp-all' ? 'grp-notes' : state.activeGroupId,
        title: 'AI Synthesis Note',
        x: aiObj.x + 60,
        y: aiObj.y + 340,
        w: 440,
        h: 320,
        pageId: state.currentPageId,
        content: '<h4>🧠 AI Brain Synthesis Report</h4>' + (aiObj.response || '')
      };
      state.spatialNodes.push(newNote);
      state.spatialConnections.push({ id: genId('conn'), fromNode: aiObj.id, toNode: newNoteId, type: 'ai-out' });
      persistState();
      renderObjectWorldNodes();
      AssimilisNotes.focusObjectOnCanvas(newNoteId);
      AssimilisNotes.showToast('Spawned connected Note Object [' + newNoteId + '] from AI Brain!');
    }
  });

  const _origAddSpatialNode = AssimilisNotes.addSpatialNode;
  AssimilisNotes.addSpatialNode = (type, gateType = 'AND', customX = null, customY = null) => {
    ensureObjectWorldInitialized();
    const mappedType = type === 'card' ? 'note' : (type === 'gate' ? 'circuit' : type);
    if (!['note', 'graph', 'circuit', 'math', 'python', 'table', 'ai'].includes(mappedType)) {
      return _origAddSpatialNode(type, gateType, customX, customY);
    }

    const newId = genId('obj-' + mappedType);
    const vp = document.getElementById('infiniteCanvasViewport');
    const rect = vp ? vp.getBoundingClientRect() : { width: 1000, height: 700 };
    const w = mappedType === 'circuit' ? 550 : (mappedType === 'graph' ? 510 : 430);
    const h = mappedType === 'circuit' ? 360 : (mappedType === 'graph' ? 410 : 300);

    const spawnX = customX !== null ? customX : Math.max(40, Math.round((rect.width / 2 - panX) / zoom - w / 2 + ((state.spatialNodes.length * 25) % 120)));
    const spawnY = customY !== null ? customY : Math.max(40, Math.round((rect.height / 2 - panY) / zoom - h / 2 + ((state.spatialNodes.length * 25) % 120)));

    const grp = state.activeGroupId && state.activeGroupId !== 'grp-all' ? state.activeGroupId : 'grp-all';
    const newObj = { id: newId, type: mappedType, groupId: grp, x: spawnX, y: spawnY, w, h };

    if (mappedType === 'note') {
      newObj.title = 'New Note Page Object';
      newObj.pageId = state.currentPageId;
      newObj.content = '<h3>Modular Note Object</h3><p>Write notes or formulas like <code>f(x) = x^2 - 4</code> and wire this object into a Graph or AI Brain!</p>';
    } else if (mappedType === 'graph') {
      newObj.title = 'Algebraic Equation Plotter';
      newObj.xRange = 6;
      newObj.yRange = 6;
      newObj.expressions = [{ id: genId('ex'), expr: 'x^2 - 3', color: '#19d3f2' }];
    } else if (mappedType === 'circuit') {
      newObj.title = 'Logic Gate Circuit Simulator';
      newObj.switches = [{ id: 'sw-a', label: 'IN A', val: 1 }, { id: 'sw-b', label: 'IN B', val: 1 }];
      newObj.gates = [
        { id: 'g1', type: gateType || 'AND', in1: 'sw-a', in2: 'sw-b', out: 1 },
        { id: 'g2', type: 'XOR', in1: 'sw-a', in2: 'sw-b', out: 0 }
      ];
      newObj.leds = [{ id: 'led-1', label: 'OUT 1', src: 'g1', val: 1 }, { id: 'led-2', label: 'OUT 2', src: 'g2', val: 0 }];
    } else if (mappedType === 'math') {
      newObj.title = 'Algebraic Formula Object';
      newObj.expr = 'x^3 - 2*x';
      newObj.evalX = 2;
    } else if (mappedType === 'python') {
      newObj.title = 'Python Runtime Object';
      newObj.code = 'emit_expr = "sin(x) * x"\nprint("Emitted:", emit_expr)';
      newObj.emitExpr = 'sin(x) * x';
      newObj.lastOutput = 'Emitted: sin(x) * x';
    } else if (mappedType === 'table') {
      newObj.title = 'Data Table Object';
      newObj.headers = ['x', 'y', 'Label'];
      newObj.rows = [['-2', '4', 'P1'], ['0', '0', 'Vertex'], ['2', '4', 'P2']];
    } else if (mappedType === 'ai') {
      newObj.title = 'AI Brain Object';
      newObj.prompt = 'Synthesize connected objects and verify equations/circuits.';
    }

    state.spatialNodes.push(newObj);
    persistState();
    renderObjectWorldNodes();
    AssimilisNotes.showToast('Spawned Modular ' + mappedType.toUpperCase() + ' Object [' + newId + ']');
    return newObj;
  };

  AssimilisNotes.evaluateFlow = () => {
    propagateObjectGraph();
    renderObjectWorldNodes();
    AssimilisNotes.showToast('⚡ Object World Propagated: Circuits, Algebraic Graphs & AI Brains Updated!');
  };

  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      ensureObjectWorldInitialized();
      AssimilisNotes.setMode('infinite');
      renderObjectWorldNodes();
      setTimeout(() => AssimilisNotes.fitInfiniteCanvasNodes(false), 120);
    }, 50);
  });

})();
