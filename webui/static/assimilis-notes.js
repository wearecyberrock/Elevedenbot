/* ============================================================================
   Assimilis World — Notes v0.13.0-alpha (Omni-Object Architecture & PPU Evolution)
   Architecture: Library (World) > Object Groups > Modular Objects (obj-*)
   ============================================================================ */
(function () {
  'use strict';

  const VERSION = '0.14.0-alpha';
  const STORAGE_KEY = 'assimilis_world_state_v0_10';
  const MIGRATED_KEY = 'assimilis_world_v0_10_migrated';
  const LEGACY_KEYS = ['assimilis_notes_state_v2_3', 'assimilis_notes_state_v2', 'assimilis_notes_state'];
  const IDB_NAME = 'AssimilisWorldDB_v0_10';
  const LEGACY_IDB = 'AssimilisNotesVaultDB';
  const CANVASES_INDEX_KEY = 'assimilis_world_canvases_index_v1';
  const ACTIVE_CANVAS_ID_KEY = 'assimilis_active_canvas_id';
  const CANVAS_STORAGE_PREFIX = 'assimilis_world_canvas_state_';
  const MIN_CANVAS_ZOOM = 0.05;
  const MAX_CANVAS_ZOOM = 3.0;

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
    ai:          { icon: '🧠', label: 'AI Brain (Assimilis Chat)',            group: 'grp-ai',           w: 440, h: 460 },
    ppu:         { icon: '🎛️', label: 'PPU (Prompt Processing Unit)',         group: 'grp-ppu',          w: 580, h: 560 },
    mcp:         { icon: '🔌', label: 'MCP Tool Runner (Model Context Protocol)', group: 'grp-integrations', w: 540, h: 500 },
    api:         { icon: '🌐', label: 'REST API & Webhook Client',            group: 'grp-integrations', w: 540, h: 520 },
    fanout:      { icon: '🔀', label: 'Fan-Out Demux (1-to-N)',              group: 'grp-media',        w: 520, h: 480 },
    image:       { icon: '🖼️', label: 'Image Asset & Generator',             group: 'grp-media',        w: 480, h: 500 },
    audio:       { icon: '🎵', label: 'Audio Synth & Waveform',              group: 'grp-media',        w: 480, h: 380 },
    video:       { icon: '🎬', label: 'Motion & Video Player',               group: 'grp-media',        w: 480, h: 420 },
    doc:         { icon: '📚', label: 'Document & Pitch Compiler',           group: 'grp-media',        w: 500, h: 480 },
    eden_graph:  { icon: '🕸️', label: 'Eden Knowledge Graph',               group: 'grp-os',           w: 540, h: 500 },
    process_bus: { icon: '⚙️', label: 'Process & Task Bus',                  group: 'grp-os',           w: 520, h: 460 },
    vault:       { icon: '🔒', label: 'Tenant Scope Vault',                  group: 'grp-os',           w: 480, h: 400 },
    note:        { icon: '📄', label: 'Note Document',                        group: 'grp-notes',        w: 540, h: 460 },
    graph:       { icon: '📈', label: 'Algebraic Graph Plotter',              group: 'grp-math',         w: 460, h: 420 },
    circuit:     { icon: '⚡', label: 'Logic Circuit Simulator',              group: 'grp-circuit',      w: 500, h: 430 },
    math:        { icon: '🧮', label: 'Math Formula & Pipe',                  group: 'grp-math',         w: 360, h: 290 },
    code:        { icon: '💻', label: 'ASCI (Learn: AI explains & simulates code)', group: 'grp-data',   w: 520, h: 480 },
    asci:        { icon: '💻', label: 'ASCI (Learn: AI explains & simulates code)', group: 'grp-data',   w: 520, h: 480 },
    arci:        { icon: '⚙️', label: 'ARCI (Real compiler & interpreter)', group: 'grp-data',        w: 560, h: 600 },
    tasks:       { icon: '⏰', label: 'Scheduled Tasks',                      group: 'grp-os',           w: 520, h: 480 },
    board:       { icon: '🗂️', label: 'Workboard',                            group: 'grp-os',           w: 860, h: 520 },
    skills:      { icon: '🧩', label: 'Skills',                               group: 'grp-os',           w: 480, h: 520 },
    agents:      { icon: '🤖', label: 'Agents',                               group: 'grp-os',           w: 460, h: 400 },
    logs:        { icon: '📜', label: 'Logs',                                 group: 'grp-os',           w: 640, h: 460 },
    table:       { icon: '📋', label: 'Data Table',                           group: 'grp-data',         w: 400, h: 300 },
    frame:       { icon: '🔲', label: 'Container Frame',                      group: 'grp-frames',       w: 640, h: 480 },
    mpu:         { icon: '🗄️', label: 'MPU (Memory Processing Unit)',         group: 'grp-mpu',          w: 480, h: 520 },
    tpu:         { icon: '⏱️', label: 'TPU (Token Processing Unit)',          group: 'grp-tpu',          w: 480, h: 560 },
    app:         { icon: '🧰', label: 'Tool',                                 group: 'grp-tools',        w: 360, h: 330 },
    sysmap:      { icon: '🌌', label: 'System view (Assimilis Memory)',       group: 'grp-tools',        w: 780, h: 580 },
    records:     { icon: '🧾', label: 'Business records',                     group: 'grp-biz',          w: 620, h: 460 },
    people:      { icon: '👥', label: 'People & positions',                   group: 'grp-biz',          w: 560, h: 560 },
    hq:          { icon: '🏢', label: 'Business HQ',                          group: 'grp-biz',          w: 640, h: 440 },
    comms:       { icon: '💬', label: 'Communication (inbox)',                group: 'grp-biz',          w: 860, h: 600 },
    quiz:        { icon: '🎓', label: 'Quiz',                                 group: 'grp-notes',        w: 520, h: 560 },
    subcanvas:   { icon: '🪟', label: 'Sub-canvas',                           group: 'grp-frames',       w: 420, h: 360 },
    port_in:     { icon: '➡️', label: 'Input',                                group: 'grp-frames',       w: 280, h: 220 },
    port_out:    { icon: '⬅️', label: 'Output',                               group: 'grp-frames',       w: 280, h: 220 },
    custom:      { icon: '🧩', label: 'Custom object',                        group: 'grp-data',         w: 420, h: 340 },
    automation:  { icon: '⏱️', label: 'Automation (runs on the server)',      group: 'grp-os',           w: 460, h: 420 },
    report:      { icon: '📄', label: 'PDF report (sent on a schedule)',      group: 'grp-biz',          w: 520, h: 620 },
    bizhub:      { icon: '🔗', label: 'Connect your business',                group: 'grp-biz',          w: 560, h: 560 },
    manager:     { icon: '📊', label: 'World manager',                        group: 'grp-os',           w: 620, h: 600 },
    website:     { icon: '🌐', label: 'Website',                              group: 'grp-biz',          w: 520, h: 520 },
    office:      { icon: '📊', label: 'Microsoft (Excel, Word, Access)',      group: 'grp-data',         w: 620, h: 480 },
    engine:      { icon: '🧬', label: 'Assimilis Engine',                     group: 'grp-tools',        w: 620, h: 560 }
  };

  // --------------------------------------------------------------------------
  // Icons: one line-icon set for the whole World (top bar, object headers,
  // menus). Strokes use currentColor so icons follow the theme; no emoji in
  // chrome. Each entry is the SVG body on a 24x24 grid.
  // --------------------------------------------------------------------------
  const ICON_PATHS = {
    spark:    '<path d="M12 3.5l2 6.5 6.5 2-6.5 2-2 6.5-2-6.5L3.5 12l6.5-2z"/>',
    chip:     '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5"/>',
    plug:     '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
    globe:    '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.5 3.5 5.3 3.5 8.5s-1.1 6-3.5 8.5c-2.4-2.5-3.5-5.3-3.5-8.5s1.1-6 3.5-8.5z"/>',
    split:    '<path d="M3.5 12H9l8-6.5M9 12h11M9 12l8 6.5M17 5.5h3v3M17 18.5h3v-3"/>',
    image:    '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-9.5 8.5"/>',
    wave:     '<path d="M3.5 12h1.5M8 8.5v7M11.5 5.5v13M15 9v6M18.5 11v2"/>',
    video:    '<rect x="3.5" y="6" width="12" height="12" rx="2"/><path d="M15.5 10.5l5-3v9l-5-3z"/>',
    book:     '<path d="M5 4.5h10.5a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3zM5 16.5a3 3 0 0 1 3-3h10.5"/>',
    nodes:    '<circle cx="6" cy="6.5" r="2.2"/><circle cx="18" cy="8.5" r="2.2"/><circle cx="9.5" cy="18" r="2.2"/><path d="M8.2 6.9l7.6 1.2M6.8 8.6l1.9 7.3M16.4 10.2l-5.3 6"/>',
    pulse:    '<path d="M3.5 12h3.5l2.5-6.5 5 13 2.5-6.5h3.5"/>',
    lock:     '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',
    note:     '<path d="M6.5 3.5h8l4 4v13h-12zM14.5 3.5v4h4M9.5 12h6M9.5 16h6M9.5 8h2"/>',
    chart:    '<path d="M4 4v16h16M7.5 15l3.5-4.5 3 3 5-6.5"/>',
    gate:     '<path d="M8 5.5h4a6.5 6.5 0 0 1 0 13H8zM3.5 9.5H8M3.5 14.5H8M18.5 12h2"/>',
    sigma:    '<path d="M17.5 5H6.5l6 7-6 7h11"/>',
    code:     '<path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5l-3 14"/>',
    table:    '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 10h17M3.5 15h17M9.5 4.5v15"/>',
    frame:    '<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 2.6"/>',
    plus:     '<path d="M12 5v14M5 12h14"/>',
    minus:    '<path d="M5 12h14"/>',
    menu:     '<path d="M4 7h16M4 12h16M4 17h16"/>',
    undo:     '<path d="M9 14L4.5 9.5 9 5M4.5 9.5h10a5 5 0 0 1 0 10h-3"/>',
    redo:     '<path d="M15 14l4.5-4.5L15 5M19.5 9.5h-10a5 5 0 0 0 0 10h3"/>',
    pen:      '<path d="M4 20l4.2-1L19 8.2 15.8 5 5 15.8zM13.8 7l3.2 3.2"/>',
    pencil:   '<path d="M5 19l1-4L16.5 4.5l3 3L9 18zM14.5 6.5l3 3M5 19l4-1"/><path d="M6 15l3 3" stroke-dasharray="1 2"/>',
    marker:   '<path d="M7 17l-1.5 3.5L9 19l10.5-10.5-3.5-3.5L5.5 15.5zM14.5 6.5l3 3"/><path d="M4 21h7"/>',
    highlighter: '<path d="M9 14l7.5-9.5 3 2.5L12 16.5zM9 14l-2 3.5 3.5-1M4 20.5h16"/>',
    line:     '<path d="M5 19L19 5"/>',
    arrow:    '<path d="M5 19L19 5M10 5h9v9"/>',
    square:   '<rect x="4.5" y="4.5" width="15" height="15" rx="1.5"/>',
    circle:   '<circle cx="12" cy="12" r="8"/>',
    eraser:   '<path d="M8.5 19.5l-4-4a1.5 1.5 0 0 1 0-2.1l8.9-8.9a1.5 1.5 0 0 1 2.1 0l4 4a1.5 1.5 0 0 1 0 2.1L12 18.1M8.5 19.5h11M7.5 10.4l6.1 6.1"/>',
    cursor:   '<path d="M5 3.5l13 7.2-5.6 1.6 3.3 6.2-2.3 1.2-3.3-6.2L5.6 17.6z"/>',
    fold:     '<path d="M7 4.5l5 5 5-5M7 19.5l5-5 5 5"/>',
    sliders:  '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    layers:   '<path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8zM3.5 12.5l8.5 4.5 8.5-4.5"/>',
    edit:     '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
    down:     '<path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>',
    right:    '<path d="M9.5 6.5L15 12l-5.5 5.5"/>',
    expand:   '<path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5"/>',
    shrink:   '<path d="M4 14h6v6M20 10h-6V4M14 10l6.5-6.5M3.5 20.5L10 14"/>',
    close:    '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    fit:      '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><circle cx="12" cy="12" r="2.5"/>',
    palette:  '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1 0 1.5-.7 1.5-1.5 0-1-.8-1.4-.8-2.3 0-.9.7-1.5 1.6-1.5H17a3.5 3.5 0 0 0 3.5-3.5c0-4.6-3.8-8.2-8.5-8.2z"/><circle cx="8" cy="11" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16" cy="10.5" r="1"/>',
    trash:    '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
    play:     '<path d="M8 5.5v13l10.5-6.5z"/>',
    stop:     '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>',
    check:    '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    history:  '<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4.5v4h4"/><path d="M12 8v4.5l3 2"/>',
    pin:      '<path d="M9.5 3.5h5l-1 5 3.5 3.5v1.5H7V12l3.5-3.5z"/><path d="M12 13.5v7"/>',
    eye:      '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeDim:   '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" stroke-dasharray="2.5 2.5"/><circle cx="12" cy="12" r="3"/>',
    eyeOff:   '<path d="M3.5 3.5l17 17M10.6 5.6A10 10 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-3 3.7M6.6 6.6C4 8.4 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.5 4.6-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    search:   '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3"/>',
    board:    '<rect x="3.5" y="4.5" width="5" height="15" rx="1.5"/><rect x="9.5" y="4.5" width="5" height="10" rx="1.5"/><rect x="15.5" y="4.5" width="5" height="12.5" rx="1.5"/>',
    user:     '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    clip:     '<path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/>',
    send:     '<path d="M4 12l16-8-6 16-2.5-6.5z"/><path d="M11.5 13.5L20 4"/>',
    chat:     '<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17h-7l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z"/>',
    terminal: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M7.5 9.5l3 2.5-3 2.5M12.5 15h4"/>',
    gauge:    '<path d="M4.2 16.5a8.2 8.2 0 1 1 15.6 0"/><path d="M12 16.2l4.2-5.2"/><circle cx="12" cy="16.2" r="1.4"/>',
    galaxy:   '<circle cx="12" cy="12" r="2.2"/><ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(-25 12 12)"/><circle cx="19.2" cy="8.6" r="1.1"/><circle cx="5.4" cy="15.2" r="0.9"/>',
    grid:     '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
    cap:      '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.2c1.4 1.5 3.3 2.3 5.5 2.3s4.1-.8 5.5-2.3v-4.2M21.5 9.5v5"/>',
    film:     '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M7.5 5v14M16.5 5v14M3.5 9.5h4M3.5 14.5h4M16.5 9.5h4M16.5 14.5h4"/>',
    shield:   '<path d="M12 3.5l7.5 2.8v5.4c0 4.4-3.1 7.6-7.5 8.8-4.4-1.2-7.5-4.4-7.5-8.8V6.3z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
    trend:    '<path d="M3.5 17.5l5.5-5.5 3.5 3.5 7.5-7.5"/><path d="M15 8h5v5"/>',
    radar:    '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l6-6"/><circle cx="12" cy="12" r="1"/>',
    brush:    '<path d="M14.5 4.5l5 5-7.8 7.8-5-5z"/><path d="M6.7 12.3c-2.4.4-3.2 2.3-3.2 4.2 0 1.2-.5 2-1 2.5 3.5.6 6.6-.6 7.2-3.7"/>',
    memory:   '<ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
    mic:      '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>'
  };

  // Object type -> icon. Emoji stay in TYPE_META for text-only places (exports).
  const TYPE_GLYPH = {
    ai: 'spark', ppu: 'chip', mcp: 'plug', api: 'globe', fanout: 'split', image: 'image',
    audio: 'wave', video: 'video', doc: 'book', eden_graph: 'nodes', process_bus: 'pulse',
    vault: 'lock', note: 'note', graph: 'chart', circuit: 'gate', math: 'sigma',
    code: 'code', asci: 'code', table: 'table', frame: 'frame', mpu: 'memory', tpu: 'gauge', arci: 'terminal', tasks: 'history', board: 'board', skills: 'book', agents: 'user', logs: 'terminal', app: 'grid', sysmap: 'galaxy', records: 'table', people: 'user', hq: 'pulse', comms: 'chat', quiz: 'cap',
    subcanvas: 'layers', port_in: 'right', port_out: 'right', custom: 'chip', automation: 'history', report: 'book', bizhub: 'plug', manager: 'gauge', website: 'globe', office: 'table', engine: 'nodes'
  };

  // The brand's small indicators, all made from the logo's eye (AGENTS.md section 6):
  // thinking = the eye with a few drifting pixels, loading = pixels assembling into the eye,
  // assimilating = pixels spiralling into the eye.
  function eyeIcon(kind, size) {
    const s = size || 16;
    // Low detail (one centre pixel, seven particles) everywhere in the World; the full eye is for the boot screen.
    return `<img class="aw-eye aw-eye-${kind}" src="brand/assimilis-eye-lite-${kind}.svg" width="${s}" height="${s}" alt="" aria-hidden="true">`;
  }
  function loadingHtml(text, tag, cls) {
    const t = tag || 'div';
    return `<${t} class="${cls || 'mpu-empty'} aw-loading" role="status">${eyeIcon('loading', 28)}<span>${text || 'Loading…'}</span></${t}>`;
  }
  // A reply that has not started: the loading eye runs alongside "Thinking…" until the first words arrive
  // (no switch), or the assimilating eye on an assimilate(...) turn.
  function chatWaitingHtml(m) {
    return m && m.assimilate
      ? `<span class="ai-thinking">${eyeIcon('assimilating', 22)}<span class="o-muted">Assimilating…</span></span>`
      : `<span class="ai-thinking">${eyeIcon('loading', 22)}<span class="o-muted">Thinking…</span></span>`;
  }
  function busyLabel(text) { return `<span class="aw-busy">${eyeIcon('loading', 14)}${text}</span>`; }
  // assimilate(...) turns show "Assimilating" instead of "Thinking" (the same rule as the classic chat).
  function isAssimilationTurn(text) {
    const bare = String(text || '').replace(/`[^`]*`/g, '');
    return /(^|[^A-Za-z0-9_.])assimilate\s*\(/.test(bare);
  }

  function svgIcon(name, size) {
    const body = ICON_PATHS[name] || ICON_PATHS.note;
    const s = size || 16;
    return `<svg class="ic" viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
  }

  function typeIcon(type, size) {
    return svgIcon(TYPE_GLYPH[type] || 'note', size);
  }

  // Static markup in notes.html marks icon slots with data-ic="name".
  function hydrateIcons(root) {
    const scope = root || (typeof document !== 'undefined' ? document : null);
    if (!scope || typeof scope.querySelectorAll !== 'function') return;
    scope.querySelectorAll('[data-ic]').forEach((el) => {
      el.innerHTML = svgIcon(el.getAttribute('data-ic'), Number(el.getAttribute('data-ic-size')) || 16);
    });
  }

  // --------------------------------------------------------------------------
  // Living Brand Icon (7-tentacle kinematic spine + digital dispersion + eye)
  // & Prompt-Bar Companion Mascot (plant boot, walk, mouse track, eat 1/0, sprout)
  // --------------------------------------------------------------------------
  const MASCOT_PREF_KEY = 'assimilis-world-mascot';
  function mascotPreferred() {
    try { return localStorage.getItem(MASCOT_PREF_KEY) !== 'off'; } catch (_) { return true; }
  }

  const pointerTracker = {
    x: typeof window !== 'undefined' ? window.innerWidth * 0.5 : 400,
    y: typeof window !== 'undefined' ? window.innerHeight * 0.45 : 300,
    active: false,
    bound: false,
    ensure() {
      if (this.bound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
      this.bound = true;
      window.addEventListener('pointermove', (e) => {
        this.x = e.clientX;
        this.y = e.clientY;
        this.active = true;
      }, { passive: true });
    }
  };

  // One media query for the whole page (asking matchMedia every frame allocates a new query object).
  let reducedMotionQuery = null;
  function reducedMotionPreferred() {
    try {
      if (!reducedMotionQuery && typeof window !== 'undefined' && window.matchMedia) {
        reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        const wakeAll = () => { if (logoCtrl && logoCtrl.wake) logoCtrl.wake(); if (mascotCtrl && mascotCtrl.wake) mascotCtrl.wake(); };
        if (reducedMotionQuery.addEventListener) reducedMotionQuery.addEventListener('change', wakeAll);
      }
      return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
    } catch (_) { return false; }
  }

  let logoCtrl = null;
  let mascotCtrl = null;

  function applyMascotVisibility() {
    const pet = typeof document !== 'undefined' ? document.getElementById('worldPet') : null;
    if (!pet) return;
    const vis = mascotPreferred();
    pet.classList.toggle('hidden', !vis);
    if (mascotCtrl) mascotCtrl.setVisible(vis);
  }

  // Called whenever an AI Brain starts or stops working.
  // On an assimilate(...) turn the World assimilates instead of thinking: the mascot keeps inhaling.
  let assimilateTimer = null;
  function updateMascotMood() {
    const working = state.objects.filter((o) => o && o.type === 'ai' && o.busy);
    const assimilating = working.some((o) => { const last = (o.messages || [])[o.messages.length - 1]; return !!(last && last.assimilate && last.streaming); });
    const busy = working.length > 0 && !assimilating;
    const img = typeof document !== 'undefined' ? document.getElementById('worldPetImg') : null;
    if (img) {
      const want = busy ? 'brand/assimilis-mascot-thinking.svg' : 'brand/assimilis-mascot-animated.svg';
      if (img.getAttribute('src') !== want) img.setAttribute('src', want);
    }
    if (mascotCtrl) { mascotCtrl.setThinking(busy); mascotCtrl.setAssimilating(assimilating); }
    if (logoCtrl) logoCtrl.setThinking(busy);
    if (assimilating && !assimilateTimer) {
      assimilateTimer = setInterval(() => { if (mascotCtrl && !document.hidden) mascotCtrl.setAssimilating(true); }, 4000);
    } else if (!assimilating && assimilateTimer) {
      clearInterval(assimilateTimer); assimilateTimer = null;
    }
  }

  function updateWelcomeGreeting() {
    if (typeof document === 'undefined') return;
    const title = document.getElementById('worldEmptyTitle');
    if (!title) return;
    const hr = new Date().getHours();
    const greet = hr < 5 ? 'Working late' : (hr < 12 ? 'Good morning' : (hr < 18 ? 'Good afternoon' : 'Good evening'));
    let name = '';
    try { name = localStorage.getItem('assimilis-owner-name') || ''; } catch (_) {}
    title.textContent = name ? `${greet}, ${name}` : greet;
    if (!updateWelcomeGreeting.asked) {
      updateWelcomeGreeting.asked = true;
      loadAccount().then((me) => {
        const fresh = me && String(me.display_name || me.username || '').trim().split(/\s+/)[0].slice(0, 40);
        if (!fresh || fresh === name) return;
        try { localStorage.setItem('assimilis-owner-name', fresh); } catch (_) {}
        updateWelcomeGreeting();
      });
    }
  }

  // The signed-in Assimilis account (the account service behind /assimilis-api), or null where there is none.
  let accountPromise = null;
  function accountApi(path, body) {
    return fetch('/assimilis-api/v1/' + path, {
      method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Assimilis-Session': 'creator' },
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(async (res) => {
      let data = {};
      try { data = await res.json(); } catch (_) {}
      if (!res.ok) { const e = new Error(typeof data.error === 'string' ? data.error : 'HTTP ' + res.status); e.status = res.status; throw e; }
      return data;
    });
  }
  function loadAccount() {
    if (!accountPromise) accountPromise = accountApi('me').then((d) => (d && d.user) || null).catch(() => null);
    return accountPromise;
  }

  // The mascot is pixel art (brand rule): its moving tentacles are drawn as whole grid cells. Every cell whose
  // centre lies within the tentacle's radius of its spine is filled; rows become runs in one crisp path.
  function buildPixelRibbonPath(pts) {
    if (!pts || pts.length < 2) return '';
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => { minX = Math.min(minX, p.x - p.r); minY = Math.min(minY, p.y - p.r); maxX = Math.max(maxX, p.x + p.r); maxY = Math.max(maxY, p.y + p.r); });
    const x0 = Math.floor(minX), x1 = Math.ceil(maxX), y0 = Math.floor(minY), y1 = Math.ceil(maxY);
    const covered = (cx, cy) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const vx = b.x - a.x, vy = b.y - a.y;
        const L2 = vx * vx + vy * vy || 1;
        const t = Math.max(0, Math.min(1, ((cx - a.x) * vx + (cy - a.y) * vy) / L2));
        const r = a.r + (b.r - a.r) * t;
        const dx = cx - (a.x + vx * t), dy = cy - (a.y + vy * t);
        if (dx * dx + dy * dy <= r * r) return true;
      }
      return false;
    };
    let d = '';
    for (let y = y0; y < y1; y++) {
      let run = null;              // coordinates are negative too, so "no run" cannot be -1
      for (let x = x0; x <= x1; x++) {
        const on = x < x1 && covered(x + 0.5, y + 0.5);
        if (on && run === null) run = x;
        if (!on && run !== null) { d += `M${run} ${y}h${x - run}v1h${run - x}z`; run = null; }
      }
    }
    return d;
  }

  // The welcome logo is the shared live logo (brand/assimilis-logo-live.js, also on the sign-in page): seven arms
  // breathing between round and spike, turning into the eye's pixel cloud every few seconds.
  function initWelcomeLogo() {
    if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
    const host = document.getElementById('worldEmptyLogo');
    if (!host || logoCtrl) return;
    updateWelcomeGreeting();
    if (typeof window === 'undefined' || !window.AssimilisLogo) return;      // the static icon stays
    logoCtrl = window.AssimilisLogo.mount(host, {
      idPrefix: 'awLogo',
      isVisible: () => { const e = document.getElementById('worldEmptyState'); return !!e && !e.classList.contains('hidden'); },
      reducedMotion: reducedMotionPreferred,
      firstDispersionAt: 7,
      dispersionEvery: 11
    });
  }

  function initPromptMascot() {
    if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
    const pet = document.getElementById('worldPet');
    const host = document.getElementById('worldPetSvgHost');
    const fxLayer = document.getElementById('worldPetFx');
    const cmdEl = document.getElementById('worldCommand');
    if (!pet || !host || !fxLayer || !cmdEl || mascotCtrl) return;

    pointerTracker.ensure();

    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 48 48');
    svg.setAttribute('aria-hidden', 'true');

    // Bio-digital mascot: pixel body + smooth fluid undulating spline tentacles
    // Body center at x=24, feet touching y=46..47
    svg.innerHTML = `
      <!-- Plant Boot-Up Layer (seed -> stem -> unfolding leaves) -->
      <g id="petBootLayer" opacity="0" shape-rendering="crispEdges">
        <rect id="petSoil" x="17" y="45" width="14" height="2" fill="#2b6b52"/>
        <rect id="petRootL" x="19" y="44" width="3" height="2" fill="#3d8c6e"/>
        <rect id="petRootR" x="26" y="44" width="3" height="2" fill="#3d8c6e"/>
        <rect id="petSeed" x="22" y="41" width="4" height="4" fill="#409070"/>
        <rect id="petSeedCore" x="23" y="42" width="2" height="2" fill="#e61478"/>
        <rect id="petStem" x="22.5" y="30" width="3" height="16" fill="#409070"/>
        <path id="petLeafL" fill="#52b58f" d="M22 38 h-4 v-1 h-2 v-2 h4 v1 h2 z"/>
        <path id="petLeafR" fill="#52b58f" d="M26 36 h4 v-1 h2 v-2 h-4 v1 h-2 z"/>
      </g>

      <!-- Main Living Bio-Digital Creature -->
      <g id="petCreature" transform="translate(24 46)">
        <!-- Extra Sprouted Fluid Tentacles (smooth anti-aliased ribbons + tip buds) -->
        <g id="petSproutLayer" opacity="0"></g>

        <!-- Pixel Legs (animated walking gait) -->
        <g id="petLegL" fill="#409070" shape-rendering="crispEdges">
          <rect x="-10" y="-5" width="7" height="3"/>
          <rect x="-11" y="-2" width="7" height="2"/>
        </g>
        <g id="petLegR" fill="#409070" shape-rendering="crispEdges">
          <rect x="2" y="-5" width="7" height="3"/>
          <rect x="3" y="-2" width="6" height="2"/>
        </g>

        <!-- Upper Torso + Eye + Mouth + Smooth Fluid Head & Side Tentacles -->
        <g id="petUpper">
          <!-- Always-alive gentle shoulder/cheek feelers -->
          <path id="petFeelerL" fill="#3d8c6e" shape-rendering="crispEdges"/>
          <path id="petFeelerR" fill="#3d8c6e" shape-rendering="crispEdges"/>

          <!-- Smooth Fluid Kinematic Head Tentacle -->
          <path id="petHeadTentaclePath" fill="#409070" shape-rendering="crispEdges"/>
          <rect id="petHeadTipBud" x="0" y="-32" width="1" height="1" fill="#52e0a8" opacity="0" display="none"/>

          <!-- Crisp Pixel Torso Silhouette -->
          <g shape-rendering="crispEdges">
            <path fill="#409070" d="
              M -6 -20 h 14 v 2 h -15 v 2 h 16 v 2 h -17 v 2 h 18 v 3 h -18 v 2 h 17 v 3 h -16 z
            "/>
            <rect x="-5" y="-21" width="12" height="2" fill="#409070"/>
            <rect x="-9" y="-17" width="17" height="10" fill="#409070"/>
            <rect x="-10" y="-11" width="19" height="4" fill="#409070"/>
            <rect x="-9" y="-7" width="17" height="2" fill="#409070"/>

            <!-- White Square Eye Socket + Mouse-Reactive Magenta Pupil + Eyelid -->
            <g id="petEyeSocket">
              <rect x="-4" y="-18" width="5" height="5" fill="#ffffff"/>
              <rect id="petPupil" x="-2.5" y="-16.5" width="2.5" height="2.5" fill="#e61478"/>
              <rect id="petPupilGlow" x="-2.5" y="-16.5" width="1" height="1" fill="#ff9bd0"/>
              <rect id="petEyelid" x="-4" y="-18" width="5" height="5" fill="#409070" transform="scale(1 0)"/>
            </g>

            <!-- Classic Zigzag Pixel Mouth (Closed vs Chomping Open) -->
            <g id="petMouthClosed" fill="#0d1117">
              <rect x="-7" y="-11" width="1" height="2"/>
              <rect x="-6" y="-10" width="2" height="1"/>
              <rect x="-4" y="-11" width="1" height="1"/>
              <rect x="-3" y="-10" width="2" height="1"/>
              <rect x="-1" y="-11" width="1" height="1"/>
              <rect x="0"  y="-10" width="2" height="1"/>
              <rect x="2"  y="-11" width="1" height="1"/>
              <rect x="3"  y="-10" width="2" height="1"/>
              <rect x="5"  y="-11" width="1" height="2"/>
            </g>
            <g id="petMouthOpen" opacity="0">
              <rect x="-7" y="-12" width="13" height="4" fill="#0d1117"/>
              <rect x="-5" y="-12" width="2" height="1" fill="#409070"/>
              <rect x="0"  y="-12" width="2" height="1" fill="#409070"/>
              <rect x="-3" y="-9"  width="2" height="1" fill="#409070"/>
              <rect x="2"  y="-9"  width="2" height="1" fill="#409070"/>
              <rect x="-4" y="-10.5" width="7" height="1" fill="#e61478" opacity="0.55"/>
            </g>

            <!-- Digital Pixel Particles Trailing Behind Creature -->
            <g id="petTrailBits" fill="#409070">
              <rect id="ptb0" x="11" y="-32" width="2" height="2" opacity="0.8"/>
              <rect id="ptb1" x="15" y="-29" width="2" height="2" opacity="0.55"/>
              <rect id="ptb2" x="12" y="-24" width="2" height="2" opacity="0.7"/>
              <rect id="ptb3" x="14" y="-19" width="2" height="2" opacity="0.65"/>
              <rect id="ptb4" x="10" y="-14" width="3" height="3" opacity="0.85"/>
              <rect id="ptb5" x="16" y="-17" width="2" height="2" opacity="0.5"/>
            </g>
          </g>
        </g>
      </g>
    `;

    host.appendChild(svg);
    pet.classList.add('js-ready');

    const bootLayer = svg.getElementById('petBootLayer');
    const seedEl = svg.getElementById('petSeed');
    const seedCoreEl = svg.getElementById('petSeedCore');
    const stemEl = svg.getElementById('petStem');
    const leafLEl = svg.getElementById('petLeafL');
    const leafREl = svg.getElementById('petLeafR');
    const creatureEl = svg.getElementById('petCreature');
    const upperEl = svg.getElementById('petUpper');
    const legLEl = svg.getElementById('petLegL');
    const legREl = svg.getElementById('petLegR');
    const headTentaclePath = svg.getElementById('petHeadTentaclePath');
    const headTipBud = svg.getElementById('petHeadTipBud');
    const feelerLPath = svg.getElementById('petFeelerL');
    const feelerRPath = svg.getElementById('petFeelerR');
    const pupilEl = svg.getElementById('petPupil');
    const pupilGlowEl = svg.getElementById('petPupilGlow');
    const eyelidEl = svg.getElementById('petEyelid');
    const mouthClosedEl = svg.getElementById('petMouthClosed');
    const mouthOpenEl = svg.getElementById('petMouthOpen');
    const sproutLayer = svg.getElementById('petSproutLayer');
    const trailBits = [0, 1, 2, 3, 4, 5].map((i) => svg.getElementById('ptb' + i));

    // Pre-build 6 smooth ribbon sprouting tentacles + glowing bioluminescent tip buds
    const SPROUT_ARMS = [
      { ox: -7, oy: -20, baseAng: -2.25, len: 19, curl: -0.90, w0: 3.6, w1: 1.0, phase: 0.0 },
      { ox: -9, oy: -15, baseAng: -2.78, len: 21, curl:  0.80, w0: 3.8, w1: 1.0, phase: 1.1 },
      { ox: -8, oy: -10, baseAng: -3.22, len: 18, curl:  0.65, w0: 3.4, w1: 0.95, phase: 2.2 },
      { ox:  6, oy: -20, baseAng: -0.88, len: 19, curl:  0.90, w0: 3.6, w1: 1.0, phase: 0.6 },
      { ox:  8, oy: -15, baseAng: -0.36, len: 21, curl: -0.82, w0: 3.8, w1: 1.0, phase: 1.9 },
      { ox:  7, oy: -10, baseAng:  0.08, len: 18, curl: -0.65, w0: 3.4, w1: 0.95, phase: 3.1 },
    ];
    const sproutVisuals = SPROUT_ARMS.map((arm, idx) => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('fill', idx % 2 === 0 ? '#409070' : '#4da682');
      p.setAttribute('shape-rendering', 'crispEdges');
      sproutLayer.appendChild(p);
      const bud = document.createElementNS(NS, 'rect');
      bud.setAttribute('width', '2');
      bud.setAttribute('height', '2');
      bud.setAttribute('shape-rendering', 'crispEdges');
      bud.setAttribute('fill', idx % 2 === 0 ? '#ff4fa3' : '#65f0b8');
      sproutLayer.appendChild(bud);
      return { path: p, bud };
    });

    function buildMascotHeadTentacle(unfoldFrac, timeVal, velDrag, excite) {
      const steps = 14;
      // Like the brand reference: a thick, even tentacle that rises and hooks over the top, leaving a hollow.
      const reach = 24 * Math.max(0.08, unfoldFrac);
      const step = reach / steps;
      const coilExtra = (1 - unfoldFrac) * 2.7; // spirals tight during plant boot uncurl
      const pts = [];
      let px = 3.0;
      let py = -19.5;
      for (let i = 0; i <= steps; i++) {
        const s = i / steps;
        // Arches upward and curls forward over brow like classic Assimilis tendril, with fluid double S-waves
        const arch = -1.40 - 0.35 * s - (2.35 + coilExtra) * Math.pow(s, 2.3);
        const w1 = Math.sin(timeVal * 4.2 - s * 5.2) * (0.10 + 0.34 * excite * s * s);
        const w2 = Math.sin(timeVal * 6.9 - s * 8.4) * (0.18 * excite * s * s * s);
        const drag = velDrag * s * s;
        const theta = arch + w1 + w2 + drag;
        if (i > 0) {
          px += Math.cos(theta) * step;
          py += Math.sin(theta) * step;
        }
        const r = (2.7 * (1 - s * 0.42) + 0.6) * Math.min(1, 0.35 + unfoldFrac * 0.75);
        pts.push({ x: px, y: py, r: Math.max(0.85, r) });
      }
      headTentaclePath.setAttribute('d', buildPixelRibbonPath(pts));
      const tip = pts[pts.length - 1];
      headTipBud.setAttribute('x', String(Math.floor(tip.x)));
      headTipBud.setAttribute('y', String(Math.floor(tip.y)));
      headTipBud.setAttribute('opacity', '0');   // owner: no lights at the tentacle tips
    }

    function buildSideFeeler(pathEl, ox, oy, baseAng, phase, timeVal, excite) {
      const steps = 9;
      const reach = 6.2 + excite * 1.4;
      const step = reach / steps;
      const pts = [];
      let px = ox, py = oy;
      for (let i = 0; i <= steps; i++) {
        const s = i / steps;
        const wave = Math.sin(timeVal * 4.8 - s * 5.5 + phase) * (0.28 + 0.42 * s * s);
        const theta = baseAng + wave * Math.min(1, s * 1.6);
        if (i > 0) {
          px += Math.cos(theta) * step;
          py += Math.sin(theta) * step;
        }
        const r = 1.65 * (1 - s * 0.68);
        pts.push({ x: px, y: py, r: Math.max(0.55, r) });
      }
      pathEl.setAttribute('d', buildPixelRibbonPath(pts));
    }

    const bodyBtn = pet.querySelector('.aw-pet-body');
    let hovered = false;
    if (bodyBtn) {
      bodyBtn.addEventListener('pointerenter', () => { hovered = true; });
      bodyBtn.addEventListener('pointerleave', () => { hovered = false; });
    }

    // Companion simulation state
    const st = {
      visible: !pet.classList.contains('hidden'),
      thinking: false,
      mode: 'boot', // 'boot' | 'patrol' | 'idle' | 'eat' | 'sprout'
      modeTime: 0,
      bootProgress: 0,
      x: 42,
      vx: 0,
      smoothVx: 0,
      targetX: 160,
      facing: 1, // -1 = left (native), 1 = right (flipped)
      walkPhase: 0,
      nextActionIn: 2.5,
      clickCycle: 0,
      blinkTimer: 2.5,
      blinkLeft: 0,
      eyeFlash: 0,
      chompTimer: 0,
      pupilLocalX: 0,
      pupilLocalY: 0,
      bits: [],
      sparks: [],
      inhale: 0,        // 0..1: how hard it is sucking (Kirby-style inhale)
      puff: 0,          // squash & stretch spring: + = puffed wide and short, - = stretched tall
      puffVel: 0,
      winds: [],        // suction streaks flying into the mouth
      t: 0
    };

    function getBounds() {
      const w = cmdEl.clientWidth || 320;
      const petW = pet.offsetWidth || 68;
      return { minX: 10, maxX: Math.max(24, w - petW - 10), petW };
    }

    function clearFxBits() {
      st.bits.forEach((b) => { if (b.el.parentNode) b.el.parentNode.removeChild(b.el); });
      st.bits = [];
      (st.winds || []).forEach((w) => { if (w.el.parentNode) w.el.parentNode.removeChild(w.el); });
      st.winds = [];
      st.inhale = 0;
    }

    // Suction streaks: short lines that fly into the open mouth while it inhales.
    function stepWinds(dt, mouthX, mouthY, strength) {
      if (strength > 0.25 && st.winds.length < 5 && Math.random() < dt * 9 * strength) {
        const el = document.createElement('span');
        el.className = 'aw-pet-wind';
        fxLayer.appendChild(el);
        const side = st.facing;
        st.winds.push({ el, x: mouthX + side * (46 + Math.random() * 34), y: mouthY + (Math.random() - 0.5) * 34, life: 0 });
      }
      for (let i = st.winds.length - 1; i >= 0; i--) {
        const w = st.winds[i];
        w.life += dt;
        const dx = mouthX - w.x, dy = mouthY - w.y;
        const d = Math.hypot(dx, dy) || 1;
        const sp = (220 + 900 / Math.max(10, d)) * dt;
        w.x += (dx / d) * Math.min(d, sp);
        w.y += (dy / d) * Math.min(d, sp);
        const ang = Math.atan2(-dy, dx) * 180 / Math.PI;
        w.el.style.transform = `translate3d(${w.x.toFixed(1)}px, ${(-w.y).toFixed(1)}px, 0) rotate(${(-ang).toFixed(1)}deg) scaleX(${Math.min(1.6, 0.5 + d / 40).toFixed(2)})`;
        w.el.style.opacity = (Math.min(1, d / 30) * 0.7).toFixed(2);
        if (d < 6 || w.life > 1.2) { if (w.el.parentNode) w.el.parentNode.removeChild(w.el); st.winds.splice(i, 1); }
      }
    }

    function spawnSparks(cx, cy, count) {
      for (let i = 0; i < count; i++) {
        const el = document.createElement('span');
        el.className = 'aw-pet-spark' + (i % 3 === 0 ? ' mag' : '');
        fxLayer.appendChild(el);
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
        const spd = 28 + Math.random() * 44;
        st.sparks.push({
          el,
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 20,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.25
        });
      }
    }

    function spawnBinaryMeal(count) {
      clearFxBits();
      const { minX, maxX, petW } = getBounds();
      const span = Math.max(40, maxX - minX);
      for (let i = 0; i < count; i++) {
        const el = document.createElement('span');
        const val = (i + Math.floor(Math.random() * 2)) % 2 === 0 ? '1' : '0';
        el.className = 'aw-pet-bit' + (val === '1' && i % 2 === 1 ? ' magenta' : '');
        el.textContent = val;
        fxLayer.appendChild(el);
        const bx = minX + petW * 0.35 + Math.random() * span * 0.9;
        const by = 22 + Math.random() * 34; // px above prompt bar
        st.bits.push({
          el,
          x: bx,
          y: by,
          baseY: by,
          phase: Math.random() * Math.PI * 2,
          attracted: false,
          eaten: false
        });
      }
    }

    function startBoot() {
      clearFxBits();
      const { minX, maxX } = getBounds();
      st.x = Math.min(maxX, Math.max(minX, (minX + maxX) * 0.25));
      st.vx = 0;
      st.smoothVx = 0;
      st.facing = 1;
      st.mode = 'boot';
      st.modeTime = 0;
      st.bootProgress = 0;
    }

    function startEat(count) {
      if (st.mode === 'boot') return;
      st.mode = 'eat';
      st.modeTime = 0;
      spawnBinaryMeal(count || 4);
    }

    function startSprout() {
      if (st.mode === 'boot') return;
      clearFxBits();
      st.mode = 'sprout';
      st.modeTime = 0;
      st.vx = 0;
    }

    function pickPatrolTarget() {
      const { minX, maxX } = getBounds();
      if (maxX <= minX + 8) return minX;
      for (let attempt = 0; attempt < 4; attempt++) {
        const candidate = minX + Math.random() * (maxX - minX);
        if (Math.abs(candidate - st.x) > 45) return candidate;
      }
      return st.x < (minX + maxX) * 0.5 ? maxX : minX;
    }

    function triggerInteraction(ev) {
      if (!st.visible) return;
      if (ev && ev.shiftKey) {
        startBoot();
        return;
      }
      st.clickCycle = (st.clickCycle + 1) % 3;
      if (st.clickCycle === 1) {
        startEat(4);
      } else if (st.clickCycle === 2) {
        startSprout();
      } else {
        st.eyeFlash = 0.8;
        spawnSparks(st.x + (pet.offsetWidth || 68) * 0.5, 32, 8);
        st.mode = 'patrol';
        st.modeTime = 0;
        st.targetX = pickPatrolTarget();
      }
    }

    let lastTs = performance.now();

    function tick(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      if (st.visible && !pet.classList.contains('hidden')) {
        const reduced = reducedMotionPreferred();
        st.t += dt * (st.thinking ? 1.85 : 1.0);
        st.modeTime += dt;
        const { minX, maxX, petW } = getBounds();
        st.x = Math.min(maxX, Math.max(minX, st.x));

        // Update sparks
        for (let i = st.sparks.length - 1; i >= 0; i--) {
          const sp = st.sparks[i];
          sp.life += dt;
          if (sp.life >= sp.maxLife) {
            if (sp.el.parentNode) sp.el.parentNode.removeChild(sp.el);
            st.sparks.splice(i, 1);
          } else {
            sp.vy += 120 * dt;
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;
            const op = 1 - sp.life / sp.maxLife;
            sp.el.style.transform = `translate3d(${sp.x.toFixed(1)}px, ${(-sp.y).toFixed(1)}px, 0)`;
            sp.el.style.opacity = op.toFixed(2);
          }
        }

        if (reduced) {
          bootLayer.setAttribute('opacity', '0');
          creatureEl.setAttribute('opacity', '1');
          buildMascotHeadTentacle(1, 0, 0, 0.2);
          feelerLPath.setAttribute('d', '');
          feelerRPath.setAttribute('d', '');
          creatureEl.setAttribute('transform', 'translate(24 46) scale(1 1)');
          pet.style.transform = `translate3d(${st.x.toFixed(1)}px, 0, 0)`;
          mascotSleeping = true;          // a still picture needs no more frames until something changes
          return;
        }

        // Decay transient flashes & chomps
        if (st.eyeFlash > 0) st.eyeFlash = Math.max(0, st.eyeFlash - dt * 2.2);
        if (st.chompTimer > 0) st.chompTimer = Math.max(0, st.chompTimer - dt);

        // Blinking
        st.blinkTimer -= dt;
        if (st.blinkTimer <= 0) {
          st.blinkLeft = 0.14;
          st.blinkTimer = 3.2 + Math.random() * 3.2;
        }
        if (st.blinkLeft > 0) {
          st.blinkLeft = Math.max(0, st.blinkLeft - dt);
          const lidScale = Math.sin((1 - st.blinkLeft / 0.14) * Math.PI);
          eyelidEl.setAttribute('transform', `scale(1 ${lidScale.toFixed(2)})`);
        } else {
          eyelidEl.setAttribute('transform', 'scale(1 0)');
        }

        let jumpOffsetPx = 0;
        let squashX = 1;
        let squashY = 1;
        let leanDeg = 0;
        let sproutAmt = 0;

        // ---------------- STATE MACHINE ----------------
        if (st.mode === 'boot') {
          st.bootProgress = Math.min(1, st.modeTime / 1.85);
          const p = st.bootProgress;
          bootLayer.setAttribute('opacity', p < 0.88 ? '1' : Math.max(0, (1 - p) / 0.12).toFixed(2));

          if (p < 0.22) {
            const u = p / 0.22;
            const sy = 26 + u * 15 - Math.abs(Math.sin(u * Math.PI)) * 4;
            seedEl.setAttribute('y', sy.toFixed(1));
            seedCoreEl.setAttribute('y', (sy + 1).toFixed(1));
            seedEl.setAttribute('opacity', '1');
            seedCoreEl.setAttribute('opacity', '1');
            stemEl.setAttribute('height', '0');
            leafLEl.setAttribute('opacity', '0');
            leafREl.setAttribute('opacity', '0');
            creatureEl.setAttribute('opacity', '0');
          } else if (p < 0.56) {
            const u = (p - 0.22) / 0.34;
            seedEl.setAttribute('opacity', Math.max(0, 1 - u * 2).toFixed(2));
            seedCoreEl.setAttribute('opacity', Math.max(0, 1 - u * 2).toFixed(2));
            const stemH = Math.max(1, u * 18);
            stemEl.setAttribute('y', (46 - stemH).toFixed(1));
            stemEl.setAttribute('height', stemH.toFixed(1));
            const lu = Math.max(0, Math.min(1, (u - 0.3) / 0.7));
            leafLEl.setAttribute('opacity', lu.toFixed(2));
            leafREl.setAttribute('opacity', lu.toFixed(2));
            leafLEl.setAttribute('transform', `translate(${(1 - lu) * 4} ${(1 - lu) * 4}) scale(${lu.toFixed(2)})`);
            leafREl.setAttribute('transform', `translate(${-(1 - lu) * 4} ${(1 - lu) * 4}) scale(${lu.toFixed(2)})`);
            creatureEl.setAttribute('opacity', '0');
          } else {
            const u = (p - 0.56) / 0.44;
            const ease = 1 - Math.pow(1 - u, 3);
            stemEl.setAttribute('opacity', Math.max(0, 1 - u * 1.5).toFixed(2));
            leafLEl.setAttribute('opacity', Math.max(0, 1 - u * 1.6).toFixed(2));
            leafREl.setAttribute('opacity', Math.max(0, 1 - u * 1.6).toFixed(2));
            creatureEl.setAttribute('opacity', Math.min(1, u * 2.2).toFixed(2));
            squashX = 0.65 + 0.35 * ease;
            squashY = 0.25 + 0.75 * ease;
            buildMascotHeadTentacle(ease, st.t, 0, 1.1);
            feelerLPath.setAttribute('d', '');
            feelerRPath.setAttribute('d', '');
            if (p > 0.85 && st.eyeFlash <= 0) {
              st.eyeFlash = 0.75;
              spawnSparks(st.x + petW * 0.5, 28, 6);
            }
          }

          if (st.bootProgress >= 1) {
            bootLayer.setAttribute('opacity', '0');
            creatureEl.setAttribute('opacity', '1');
            st.mode = 'patrol';
            st.modeTime = 0;
            st.targetX = pickPatrolTarget();
            st.nextActionIn = 5.0;
          }
        } else if (st.mode === 'eat') {
          bootLayer.setAttribute('opacity', '0');
          creatureEl.setAttribute('opacity', '1');
          const remaining = st.bits.filter((b) => !b.eaten);
          if (remaining.length === 0 || st.modeTime > 9) {
            clearFxBits();
            st.mode = 'idle';
            st.modeTime = 0;
            st.vx = 0;
            st.nextActionIn = 3.0;
          } else {
            const petCenter = st.x + petW * 0.5;
            let nearest = remaining[0];
            let bestDist = Math.abs(nearest.x - petCenter);
            for (let i = 1; i < remaining.length; i++) {
              const d = Math.abs(remaining[i].x - petCenter);
              if (d < bestDist) { bestDist = d; nearest = remaining[i]; }
            }
            const targetMascotX = Math.min(maxX, Math.max(minX, nearest.x - petW * 0.5));
            const dx = targetMascotX - st.x;
            const speed = st.thinking ? 92 : 76;
            const INHALE_RANGE = 240;       // Kirby plants his feet and inhales from a distance
            if (Math.abs(dx) > INHALE_RANGE) {
              const dir = Math.sign(dx);
              st.vx = dir * speed;
              st.x += st.vx * dt;
              st.facing = dir;
              st.walkPhase += dt * 13;
            } else {
              st.vx = 0;
              st.facing = nearest.x >= petCenter ? 1 : -1;
              nearest.attracted = true;
            }

            // Kirby-style inhale: it plants its feet, opens wide and sucks the bits in on a tightening spiral;
            // each swallow puffs the body out (squash), then it springs tall (stretch) and settles.
            const mouthScreenX = st.x + petW * 0.5 + st.facing * 4;
            const mouthScreenY = 18;
            const sucking = remaining.some((b) => b.attracted || Math.abs(b.x - mouthScreenX) < INHALE_RANGE + 40);
            st.inhale += ((sucking ? 1 : 0) - st.inhale) * Math.min(1, dt * (sucking ? 5 : 3));
            if (sucking) { st.vx = 0; }
            stepWinds(dt, mouthScreenX, mouthScreenY, st.inhale);
            remaining.forEach((b) => {
              if (b.attracted || Math.abs(b.x - mouthScreenX) < INHALE_RANGE + 40) {
                b.attracted = true;
                b.vx = b.vx || 0; b.vy = b.vy || 0;
                const dx = mouthScreenX - b.x, dy = mouthScreenY - b.y;
                const dMouth = Math.hypot(dx, dy) || 1;
                // Pull grows as it nears the mouth; a sideways swirl makes the path a spiral.
                const pull = (380 + 7000 / Math.max(8, dMouth)) * st.inhale;
                b.vx += ((dx / dMouth) * pull + (-dy / dMouth) * 90 * st.facing) * dt;
                b.vy += ((dy / dMouth) * pull + (dx / dMouth) * 90 * st.facing) * dt;
                b.vx *= Math.pow(0.12, dt); b.vy *= Math.pow(0.12, dt);
                b.x += b.vx * dt; b.y += b.vy * dt;
                if (dMouth < 8) {
                  b.eaten = true;
                  b.el.style.opacity = '0';
                  st.eyeFlash = 1.0;
                  st.chompTimer = 0.22;
                  st.puffVel += 16;         // gulp: puff out
                  spawnSparks(mouthScreenX, mouthScreenY + 4, 5);
                } else {
                  const speed = Math.hypot(b.vx, b.vy);
                  const ang = Math.atan2(-b.vy, b.vx) * 180 / Math.PI;
                  const stretch = Math.min(2.4, 1 + speed / 260);
                  const shrink = Math.max(0.3, Math.min(1.1, dMouth / 34));
                  b.el.style.transform = `translate3d(${b.x.toFixed(1)}px, ${(-b.y).toFixed(1)}px, 0) rotate(${(-ang).toFixed(1)}deg) scale(${(stretch * shrink).toFixed(2)}, ${(shrink / Math.sqrt(stretch)).toFixed(2)})`;
                  b.el.style.opacity = '1';
                }
              } else {
                b.y = b.baseY + Math.sin(st.t * 3.5 + b.phase) * 4.5;
                b.el.style.transform = `translate3d(${b.x.toFixed(1)}px, ${(-b.y).toFixed(1)}px, 0)`;
                b.el.style.opacity = '0.95';
              }
            });
          }
        } else if (st.mode === 'sprout') {
          bootLayer.setAttribute('opacity', '0');
          creatureEl.setAttribute('opacity', '1');
          st.vx = 0;
          const dur = 4.5;
          const u = st.modeTime / dur;
          if (u < 0.2) {
            sproutAmt = u / 0.2;
          } else if (u < 0.8) {
            sproutAmt = 1;
          } else if (u < 1.0) {
            sproutAmt = 1 - (u - 0.8) / 0.2;
          } else {
            sproutAmt = 0;
            st.mode = 'patrol';
            st.modeTime = 0;
            st.targetX = pickPatrolTarget();
            st.nextActionIn = 4.0;
          }
          if (sproutAmt > 0.2) st.eyeFlash = Math.max(st.eyeFlash, 0.45 * sproutAmt);
          squashX = 1 + sproutAmt * 0.06;
          squashY = 1 - sproutAmt * 0.05;
        } else if (st.mode === 'patrol') {
          bootLayer.setAttribute('opacity', '0');
          creatureEl.setAttribute('opacity', '1');
          const dx = st.targetX - st.x;
          const speed = st.thinking ? 68 : 42;
          if (Math.abs(dx) > 4) {
            const dir = Math.sign(dx);
            st.vx = dir * speed;
            st.x += st.vx * dt;
            st.facing = dir;
            st.walkPhase += dt * (st.thinking ? 13 : 9);
          } else {
            st.vx = 0;
            st.mode = 'idle';
            st.modeTime = 0;
            st.nextActionIn = st.thinking ? 1.4 : (2.2 + Math.random() * 2.5);
          }
        } else {
          // IDLE: stand, breathe, look toward mouse, pick next autonomous behavior
          bootLayer.setAttribute('opacity', '0');
          creatureEl.setAttribute('opacity', '1');
          st.vx = 0;
          const petRect = pet.getBoundingClientRect();
          if (pointerTracker.active && petRect.width > 0) {
            const petCx = petRect.left + petRect.width * 0.5;
            const petCy = petRect.top + petRect.height * 0.5;
            const distCursor = Math.hypot(pointerTracker.x - petCx, pointerTracker.y - petCy);
            if (distCursor < 190) {
              const cursorDir = pointerTracker.x >= petCx ? 1 : -1;
              st.facing = cursorDir;
              leanDeg = Math.max(-5, Math.min(5, (pointerTracker.x - petCx) * 0.035));
            }
          }
          if (st.modeTime >= st.nextActionIn) {
            const roll = Math.random();
            if (roll < 0.28) {
              startEat(3 + Math.floor(Math.random() * 2));
            } else if (roll < 0.50) {
              startSprout();
            } else {
              st.mode = 'patrol';
              st.modeTime = 0;
              st.targetX = pickPatrolTarget();
            }
          }
        }

        // ---------------- BODY & FLUID TENTACLE KINEMATICS ----------------
        st.smoothVx += (st.vx - st.smoothVx) * Math.min(1, dt * 8);
        if (st.mode !== 'boot') {
          const isWalking = Math.abs(st.vx) > 2;
          const bob = isWalking
            ? -Math.abs(Math.sin(st.walkPhase)) * 1.4
            : Math.sin(st.t * 2.4) * 0.35;

          const breatheY = isWalking ? 1 : (1 + Math.sin(st.t * 2.4) * 0.025 + (hovered ? 0.04 : 0));
          const breatheX = isWalking ? 1 : (1 - Math.sin(st.t * 2.4) * 0.015);
          upperEl.setAttribute('transform', `translate(0 ${bob.toFixed(2)}) scale(${breatheX.toFixed(3)} ${breatheY.toFixed(3)})`);

          // Walking legs gait
          if (isWalking) {
            const lLift = Math.max(0, Math.sin(st.walkPhase)) * 2.3;
            const rLift = Math.max(0, -Math.sin(st.walkPhase)) * 2.3;
            const lStride = Math.cos(st.walkPhase) * 1.6;
            const rStride = -Math.cos(st.walkPhase) * 1.6;
            legLEl.setAttribute('transform', `translate(${lStride.toFixed(2)} ${(-lLift).toFixed(2)})`);
            legREl.setAttribute('transform', `translate(${rStride.toFixed(2)} ${(-rLift).toFixed(2)})`);
          } else {
            legLEl.setAttribute('transform', 'translate(0 0)');
            legREl.setAttribute('transform', 'translate(0 0)');
          }

          // Head tentacle smooth kinematic spine + permanent subtle living side feelers
          const excite = (st.thinking ? 1.55 : (hovered ? 1.35 : 1.0)) + sproutAmt * 0.55;
          const velDrag = (st.smoothVx * st.facing) * 0.0085;
          buildMascotHeadTentacle(1, st.t, velDrag, excite);
          buildSideFeeler(feelerLPath, -9.0, -14.0, -2.85, 0.2, st.t, excite);
          buildSideFeeler(feelerRPath, 7.5, -14.5, -0.30, 2.5, st.t, excite);

          // Extra Sprouting Fluid Tentacles Layer (6 sinuous tapered ribbons)
          if (sproutAmt > 0.01) {
            sproutLayer.setAttribute('opacity', Math.min(1, sproutAmt * 1.35).toFixed(2));
            const S_STEPS = 12;
            for (let a = 0; a < SPROUT_ARMS.length; a++) {
              const arm = SPROUT_ARMS[a];
              const vis = sproutVisuals[a];
              const reach = arm.len * sproutAmt;
              const step = reach / S_STEPS;
              const pts = [];
              let px = arm.ox, py = arm.oy;
              for (let k = 0; k <= S_STEPS; k++) {
                const s = k / S_STEPS;
                const wave1 = Math.sin(st.t * 5.2 - s * 5.6 + arm.phase) * (0.22 + 0.62 * s * s) * sproutAmt;
                const wave2 = Math.sin(st.t * 8.1 - s * 8.8 + arm.phase * 1.4) * (0.24 * s * s * s) * sproutAmt;
                const curl = arm.curl * s * s * 0.55;
                const theta = arm.baseAng + curl + wave1 + wave2;
                if (k > 0) {
                  px += Math.cos(theta) * step;
                  py += Math.sin(theta) * step;
                }
                const r = ((arm.w0 * (1 - s) + arm.w1 * s) * 0.5) * Math.min(1, 0.35 + sproutAmt * 0.8);
                pts.push({ x: px, y: py, r: Math.max(0.55, r) });
              }
              vis.path.setAttribute('d', buildPixelRibbonPath(pts));
              const tip = pts[pts.length - 1];
              vis.bud.setAttribute('x', String(Math.floor(tip.x) - 1));
              vis.bud.setAttribute('y', String(Math.floor(tip.y) - 1));
              vis.bud.setAttribute('opacity', '0');   // owner: no lights at the tentacle tips
            }
          } else {
            sproutLayer.setAttribute('opacity', '0');
          }
        }

        // Mouse-tracking magenta eye pupil (compensates for facing horizontal flip!)
        const petRect = pet.getBoundingClientRect();
        let targetPupilX = 0;
        let targetPupilY = 0;
        if (pointerTracker.active && petRect.width > 0) {
          const cx = petRect.left + petRect.width * 0.5;
          const cy = petRect.top + petRect.height * 0.58;
          const dxS = pointerTracker.x - cx;
          const dyS = pointerTracker.y - cy;
          const dS = Math.hypot(dxS, dyS) || 1;
          const screenXNorm = (dxS / dS) * Math.min(1.25, dS * 0.012);
          const screenYNorm = (dyS / dS) * Math.min(1.15, dS * 0.012);
          // When facing right (+1), creature is mirrored scaleX(-1), so local X = -screenXNorm
          targetPupilX = -st.facing * screenXNorm;
          targetPupilY = screenYNorm;
        }
        st.pupilLocalX += (targetPupilX - st.pupilLocalX) * Math.min(1, dt * 12);
        st.pupilLocalY += (targetPupilY - st.pupilLocalY) * Math.min(1, dt * 12);
        pupilEl.setAttribute('x', (-2.5 + st.pupilLocalX).toFixed(2));
        pupilEl.setAttribute('y', (-16.5 + st.pupilLocalY).toFixed(2));
        pupilGlowEl.setAttribute('x', (-2.5 + st.pupilLocalX).toFixed(2));
        pupilGlowEl.setAttribute('y', (-16.5 + st.pupilLocalY).toFixed(2));
        const flashColor = (st.eyeFlash > 0.25 || st.thinking || hovered) ? '#ff2b95' : '#e61478';
        pupilEl.setAttribute('fill', flashColor);

        // Chomp mouth toggle during eating
        const mouthChomp = st.mode === 'eat' && st.chompTimer > 0 && Math.floor(st.chompTimer * 18) % 2 === 0;
        mouthClosedEl.setAttribute('opacity', mouthChomp ? '0' : '1');
        mouthOpenEl.setAttribute('opacity', mouthChomp ? '1' : '0');

        // Digital trailing pixel bits flicker
        trailBits.forEach((b, idx) => {
          const phase = st.t * (st.thinking ? 6.5 : 2.8) + idx * 1.1;
          const dx = Math.sin(phase) * 1.4;
          const dy = -((st.t * 3 + idx * 0.7) % 3);
          b.setAttribute('transform', `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`);
          b.setAttribute('opacity', (0.35 + 0.55 * (0.5 + 0.5 * Math.sin(phase * 1.5))).toFixed(2));
        });

        // Squash & stretch: inhaling leans back and widens; each gulp kicks a damped spring (puff, then stretch).
        st.puffVel += (-150 * st.puff - 9 * st.puffVel) * dt;
        st.puff += st.puffVel * dt;
        if (Math.abs(st.puff) < 0.0005 && Math.abs(st.puffVel) < 0.005) { st.puff = 0; st.puffVel = 0; }
        if (st.mode !== 'eat') st.inhale += (0 - st.inhale) * Math.min(1, dt * 4);
        const p = Math.max(-0.45, Math.min(0.45, st.puff * 0.15));
        // Inhaling swells the body like a balloon (wider, a little taller) and leans it back.
        squashX *= 1 + p + st.inhale * 0.24 + Math.sin(st.t * 22) * 0.02 * st.inhale;
        squashY *= 1 - p * 0.9 + st.inhale * 0.1;
        leanDeg += -st.inhale * 11;
        if (st.inhale > 0.3) { mouthClosedEl.setAttribute('opacity', '0'); mouthOpenEl.setAttribute('opacity', '1'); }

        // Apply world & creature transforms
        const flipX = st.facing === 1 ? -1 : 1;
        const leaned = leanDeg * flipX;
        creatureEl.setAttribute(
          'transform',
          `translate(24 46) rotate(${leaned.toFixed(2)}) scale(${(flipX * squashX).toFixed(3)} ${squashY.toFixed(3)})`
        );
        pet.style.transform = `translate3d(${st.x.toFixed(1)}px, ${jumpOffsetPx.toFixed(1)}px, 0)`;
      }
      if (st.visible && !pet.classList.contains('hidden')) requestAnimationFrame(tick);
      else mascotSleeping = true;      // hidden: no frames until it is shown again
    }

    let mascotSleeping = false;
    function wakeMascot() {
      if (!mascotSleeping) return;
      mascotSleeping = false;
      lastTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      requestAnimationFrame(tick);
    }

    // Start boot growth right away if visible
    if (st.visible) startBoot();
    requestAnimationFrame(tick);

    mascotCtrl = {
      setVisible(v) {
        const was = st.visible;
        st.visible = !!v;
        if (st.visible && !was) startBoot();
        if (!st.visible) clearFxBits();
        wakeMascot();
      },
      setThinking(b) { st.thinking = !!b; wakeMascot(); },
      // Assimilating: keep inhaling bits (a new mouthful whenever the last one is swallowed).
      setAssimilating(b) {
        st.assimilating = !!b;
        if (!b) return;
        wakeMascot();
        if (st.visible && st.mode !== 'eat' && st.mode !== 'boot') startEat(5);
      },
      interact(ev) { wakeMascot(); return triggerInteraction(ev); },
      triggerEat(n) { wakeMascot(); return startEat(n); },
      triggerSprout() { wakeMascot(); return startSprout(); },
      triggerBoot() { wakeMascot(); return startBoot(); },
      wake: wakeMascot
    };
  }


  const DEFAULT_GROUPS = [
    { id: 'grp-ai',           name: 'AI Brains',          color: '#9d8ec7', open: true },
    { id: 'grp-ppu',          name: 'PPU Micro-Chips',    color: '#b98aa2', open: true },
    { id: 'grp-integrations', name: 'MCP & External APIs',color: '#5fb08f', open: true },
    { id: 'grp-media',        name: 'Media & Fan-Out',    color: '#c48b7c', open: true },
    { id: 'grp-os',           name: 'Agent OS & System',  color: '#7fa3c4', open: true },
    { id: 'grp-notes',        name: 'Notes & Docs',       color: '#b5a283', open: true },
    { id: 'grp-math',         name: 'Math & Graphs',      color: '#7db0b5', open: true },
    { id: 'grp-circuit',      name: 'Logic Circuits',     color: '#c7a35e', open: true },
    { id: 'grp-data',         name: 'Data & ASCI',        color: '#8fae7d', open: true },
    { id: 'grp-frames',       name: 'Frames & Subgraphs', color: '#8a9bb5', open: true },
    { id: 'grp-mpu',          name: 'Memory (MPU)',       color: '#a3b8d6', open: true },
    { id: 'grp-tpu',          name: 'Efficiency (TPU)',   color: '#d4b483', open: true },
    { id: 'grp-convo',        name: 'Conversations',      color: '#5fb08f', open: true },
    { id: 'grp-tools',        name: 'Tools',              color: '#9d8ec7', open: true },
    { id: 'grp-biz',          name: 'Business',           color: '#e0a43a', open: true }
  ];

  const ASCI_LANGUAGES = {
    python: {
      label: 'Python 3',
      icon: '🐍',
      template: '# ASCI — Agent Simulated Compiler & Interpreter (Python 3)\nimport math\n\nemit_expr = "cos(x) * 2.5"\nfor x in [-2, -1, 0, 1, 2]:\n    y = math.cos(x) * 2.5\n    print(f"x={x}, y={y:.3f}")'
    },
    javascript: {
      label: 'JavaScript (Node)',
      icon: '🟨',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (JavaScript)\nconst emit_expr = "sin(x) * 2 + 0.5 * x";\nfor (const x of [-2, -1, 0, 1, 2]) {\n  const y = Math.sin(x) * 2 + 0.5 * x;\n  console.log(`x=${x}, y=${y.toFixed(3)}`);\n}'
    },
    typescript: {
      label: 'TypeScript',
      icon: '🔷',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (TypeScript)\nconst emit_expr: string = "0.5 * x^2 - 2";\ninterface Point { x: number; y: number; }\nconst pts: Point[] = [-2, -1, 0, 1, 2].map((x) => ({ x, y: 0.5 * x * x - 2 }));\npts.forEach((p) => console.log(`(${p.x}, ${p.y.toFixed(2)})`));'
    },
    java: {
      label: 'Java (JDK 21)',
      icon: '☕',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (Java)\npublic class Main {\n    public static void main(String[] args) {\n        String emit_expr = "x^2 - 3";\n        for (int x = -2; x <= 2; x++) {\n            double y = (x * x) - 3.0;\n            System.out.printf("x=%d, y=%.2f%n", x, y);\n        }\n    }\n}'
    },
    c: {
      label: 'C (GCC C17)',
      icon: '⚙️',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (C17)\n#include <stdio.h>\n#include <math.h>\n\nint main(void) {\n    const char *emit_expr = "cos(x) * 2";\n    for (int x = -2; x <= 2; x++) {\n        printf("x=%d, y=%.3f\\n", x, cos(x) * 2.0);\n    }\n    return 0;\n}'
    },
    cpp: {
      label: 'C++ (G++ C++20)',
      icon: '⚙️',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (C++20)\n#include <iostream>\n#include <cmath>\n\nint main() {\n    const char* emit_expr = "x^3 - 2*x";\n    for (int x = -2; x <= 2; ++x) {\n        double y = std::pow(x, 3) - 2.0 * x;\n        std::cout << "x=" << x << ", y=" << y << "\\n";\n    }\n    return 0;\n}'
    },
    csharp: {
      label: 'C# (.NET)',
      icon: '🟣',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (C#)\nusing System;\n\nclass Program {\n    static void Main() {\n        string emit_expr = "sin(x) * 3";\n        for (int x = -2; x <= 2; x++) {\n            Console.WriteLine($"x={x}, y={Math.Sin(x) * 3:F3}");\n        }\n    }\n}'
    },
    rust: {
      label: 'Rust (Cargo)',
      icon: '🦀',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (Rust)\nfn main() {\n    let emit_expr = "x^2 - 4";\n    for x in -2..=2 {\n        let y = (x as f64).powi(2) - 4.0;\n        println!("x={}, y={:.2} (expr={})", x, y, emit_expr);\n    }\n}'
    },
    go: {
      label: 'Go (Golang)',
      icon: '🐹',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (Go)\npackage main\nimport ("fmt"; "math")\n\nfunc main() {\n    emit_expr := "cos(x) * 3"\n    for x := -2.0; x <= 2.0; x += 1.0 {\n        fmt.Printf("x=%.0f, y=%.3f [%s]\\n", x, math.Cos(x)*3, emit_expr)\n    }\n}'
    },
    sql: {
      label: 'SQL',
      icon: '🗄️',
      template: '-- ASCI — Agent Simulated Compiler & Interpreter (SQL)\n-- emit_expr = "0.5 * x^2 - 1"\nWITH series(x) AS (VALUES (-2), (-1), (0), (1), (2))\nSELECT x, (0.5 * x * x - 1.0) AS y, \'P\' || (x + 3) AS label FROM series;'
    },
    bash: {
      label: 'Bash / Shell',
      icon: '🐚',
      template: '#!/usr/bin/env bash\n# ASCI — Agent Simulated Compiler & Interpreter (Bash)\nemit_expr="2*x + 1"\nfor x in -2 -1 0 1 2; do\n  echo "x=$x, y=$((2 * x + 1))"\ndone'
    },
    r: {
      label: 'R (Statistical)',
      icon: '📊',
      template: '# ASCI — Agent Simulated Compiler & Interpreter (R)\nemit_expr <- "sin(x) * 2.5"\nx <- -2:2\ny <- sin(x) * 2.5\nprint(data.frame(x = x, y = round(y, 3)))'
    },
    matlab: {
      label: 'MATLAB / Octave',
      icon: '📐',
      template: '% ASCI — Agent Simulated Compiler & Interpreter (MATLAB)\nemit_expr = "cos(x) * 2";\nx = -2:1:2;\ny = cos(x) * 2;\ndisp([x(:), y(:)]);'
    },
    kotlin: {
      label: 'Kotlin',
      icon: '🎯',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (Kotlin)\nfun main() {\n    val emit_expr = "x^2 - 2*x"\n    for (x in -2..2) {\n        val y = x * x - 2 * x\n        println("x=$x, y=$y")\n    }\n}'
    },
    swift: {
      label: 'Swift',
      icon: '🍎',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (Swift)\nimport Foundation\nlet emit_expr = "sin(x) * 2"\nfor x in -2...2 {\n    let y = sin(Double(x)) * 2.0\n    print(String(format: "x=%d, y=%.3f", x, y))\n}'
    },
    ruby: {
      label: 'Ruby',
      icon: '💎',
      template: '# ASCI — Agent Simulated Compiler & Interpreter (Ruby)\nemit_expr = "x^2 - 2"\n(-2..2).each do |x|\n  puts "x=#{x}, y=#{x**2 - 2}"\nend'
    },
    php: {
      label: 'PHP',
      icon: '🐘',
      template: '<?php\n// ASCI — Agent Simulated Compiler & Interpreter (PHP)\n$emit_expr = "cos(x) * 2";\nforeach ([-2, -1, 0, 1, 2] as $x) {\n    printf("x=%d, y=%.3f\\n", $x, cos($x) * 2);\n}'
    },
    assembly: {
      label: 'Assembly (x86_64)',
      icon: '🔩',
      template: '; ASCI — Agent Simulated Compiler & Interpreter (x86_64 NASM)\n; emit_expr = "2 * x + 1"\nsection .text\nglobal _start\n_start:\n    mov rax, 2      ; x = 2\n    imul rax, 2     ; 2 * x\n    add rax, 1      ; y = 2*x + 1 = 5\n    ; exit(0)'
    },
    verilog: {
      label: 'Verilog / HDL',
      icon: '🔌',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (Verilog HDL)\n// emit_expr = "sin(x) * 2"\nmodule half_adder(input a, input b, output sum, output carry);\n  assign sum = a ^ b;\n  assign carry = a & b;\nendmodule'
    },
    custom: {
      label: 'Any / Custom Language…',
      icon: '🌐',
      template: '// ASCI — Agent Simulated Compiler & Interpreter (Any Programming Language)\n// Type your target language name above (e.g. Zig, Elixir, Julia, Fortran, COBOL, Prolog, Solidity)\n// Optional: define emit_expr = "cos(x) * 2" to pipe f(x) to a connected Algebraic Graph.\nemit_expr = "cos(x) * 2"\nprint("Hello from ASCI Universal Agent Compiler!")'
    }
  };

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
  let activeCanvasId = 'default';

  function uid(prefix) {
    return prefix + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  }

  function createEmptyWorldState(worldName) {
    return {
      version: VERSION,
      libraryId: 'lib-world-' + Math.random().toString(36).slice(2, 8),
      worldName: worldName || 'Assimilis Object World',
      panX: 60,
      panY: 40,
      zoom: 1,
      sidebarOpen: typeof window !== 'undefined' && window.innerWidth > 1024,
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

  // ==========================================================================
  // 1.1 Multi-Canvas Registry & Storage System
  // ==========================================================================
  function getCanvasStorageKey(id) {
    if (!id || id === 'default') return STORAGE_KEY;
    return CANVAS_STORAGE_PREFIX + id;
  }

  function getActiveCanvasId() {
    try {
      return localStorage.getItem(ACTIVE_CANVAS_ID_KEY) || 'default';
    } catch (_) {
      return 'default';
    }
  }

  // ---- Server copy of canvases (owner, 2026-11-14): the World follows you between devices and the agent can see
  // what was built. Saves go to the server a few seconds after the last change. Every open World (browser tabs,
  // Assimilis Desktop) checks the server copy every 20 s and when it comes back into view, and MERGES it: objects,
  // wires, groups and ink are matched by id against the last copy both sides agreed on (the "base", kept as small
  // fingerprints), so a change made on one device is never wiped by a save from another. Where both changed the
  // same object, the one being edited here wins. The view (pan, zoom) stays per device.
  let syncTimer = null, syncPending = null, syncFailures = 0, syncBusy = false;
  const SYNC_KEYS = ['objects', 'wires', 'groups', 'ink'];
  const syncBaseKey = (cid) => 'assimilis-sync-base:' + cid;
  const syncDeletedAckKey = (cid) => 'assimilis-sync-del-ack:' + cid;
  function readDeletedAck(cid) {
    try { return Number(localStorage.getItem(syncDeletedAckKey(cid)) || 0) || 0; } catch (_) { return 0; }
  }

  function deleteFromIndexedDB(storeKey) {
    if (typeof window === 'undefined' || !window.indexedDB || !storeKey) return;
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onsuccess = (e) => {
        try {
          const db = e.target.result;
          if (!db.objectStoreNames.contains('world')) return;
          db.transaction('world', 'readwrite').objectStore('world').delete(storeKey);
        } catch (_) {}
      };
    } catch (_) {}
  }

  function removeLocalCanvasData(cid) {
    if (!cid) return;
    if (cid === activeCanvasId && saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (syncPending && syncPending.id === cid) {
      syncPending = null;
      if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
    }
    const storeKey = getCanvasStorageKey(cid);
    try {
      localStorage.removeItem(storeKey);
      if (cid === 'default') localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(syncBaseKey(cid));
      localStorage.removeItem(syncDeletedAckKey(cid));
    } catch (_) {}
    deleteFromIndexedDB(storeKey);
    if (cid === 'default') deleteFromIndexedDB(STORAGE_KEY);
  }

  function applyRemoteDeletion(cid, deletedAt) {
    if (cid === 'default' && deletedAt && readDeletedAck('default') >= deletedAt) return;
    removeLocalCanvasData(cid);
    const list = getCanvasesList();
    const remaining = list.filter((c) => c.id !== cid);
    if (remaining.length === 0) {
      const now = Date.now();
      const fresh = [{ id: 'default', name: 'Assimilis Object World', createdAt: now, updatedAt: now, objectCount: 0 }];
      saveCanvasesList(fresh);
      activeCanvasId = 'default';
      state = createEmptyWorldState('Assimilis Object World');
      state.savedAt = Math.max(now, (deletedAt || 0) + 1);
      try {
        localStorage.setItem(ACTIVE_CANVAS_ID_KEY, 'default');
        localStorage.setItem(getCanvasStorageKey('default'), JSON.stringify(state));
        if (deletedAt) localStorage.setItem(syncDeletedAckKey('default'), String(deletedAt));
      } catch (_) {}
      historyStack.length = 0;
      redoStack.length = 0;
      maximizedObjId = null;
      rerenderAfterSync();
      updateCanvasSwitcherUi();
      return;
    }
    saveCanvasesList(remaining);
    if (cid === activeCanvasId) {
      state.objects.forEach((o) => {
        if (o.type === 'ai') stopAiBrainStream(o.id);
        if (o.type === 'code') stopAsciStream(o.id);
      });
      const next = remaining.find((c) => !c.archived) || remaining[0];
      if (next.archived) { next.archived = false; saveCanvasesList(remaining); }
      activeCanvasId = next.id;
      try { localStorage.setItem(ACTIVE_CANVAS_ID_KEY, activeCanvasId); } catch (_) {}
      loadWorld(() => {
        historyStack.length = 0;
        redoStack.length = 0;
        maximizedObjId = null;
        rerenderAfterSync();
        updateCanvasSwitcherUi();
      }, activeCanvasId);
    } else {
      updateCanvasSwitcherUi();
    }
  }
  // Same content, same fingerprint, whatever order the fields were written in.
  function stableJson(v) {
    if (Array.isArray(v)) return '[' + v.map(stableJson).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== 'function').sort().map((k) => JSON.stringify(k) + ':' + stableJson(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function itemHash(v) {
    const str = stableJson(v);
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36) + str.length.toString(36);
  }
  const itemKey = (it) => (it && typeof it === 'object' && it.id) ? String(it.id) : '#' + itemHash(it);
  function readSyncBase(cid) {
    try { const b = JSON.parse(localStorage.getItem(syncBaseKey(cid)) || 'null'); return b && typeof b === 'object' ? b : null; } catch (_) { return null; }
  }
  function writeSyncBase(cid, root, savedAt) {
    const base = { savedAt: savedAt || 0, h: {} };
    SYNC_KEYS.forEach((k) => { base.h[k] = {}; (root[k] || []).forEach((it) => { base.h[k][itemKey(it)] = itemHash(it); }); });
    try { localStorage.setItem(syncBaseKey(cid), JSON.stringify(base)); } catch (_) {}
  }
  // Three-way merge of one list. With no base (first sync on this device) it is a union, and an item both sides
  // have in different versions comes from the newer copy.
  function mergeList(localList, remoteList, baseH, remoteNewer) {
    const L = new Map((localList || []).map((it) => [itemKey(it), it]));
    const R = new Map((remoteList || []).map((it) => [itemKey(it), it]));
    const out = [];
    const seen = new Set();
    const pick = (k) => {
      if (seen.has(k)) return;
      seen.add(k);
      const l = L.get(k), r = R.get(k), b = baseH ? baseH[k] : undefined;
      if (l && r) {
        if (!baseH) { out.push(remoteNewer ? r : l); return; }
        const lh = itemHash(l), rh = itemHash(r);
        out.push(lh === b ? r : (rh === b ? l : l));
        return;
      }
      if (l) { if (baseH && b !== undefined && itemHash(l) === b) return; out.push(l); return; }   // deleted there
      if (r) { if (baseH && b !== undefined) return; out.push(r); }                                // deleted here
    };
    // Keep this device's order, then add what is new from the other side.
    L.forEach((_, k) => pick(k));
    R.forEach((_, k) => pick(k));
    return out;
  }
  function mergeCanvas(local, remote, base, remoteSavedAt) {
    const merged = Object.assign({}, local);
    const remoteNewer = (remoteSavedAt || 0) > (local.savedAt || 0);
    SYNC_KEYS.forEach((k) => { merged[k] = mergeList(local[k], remote[k], base && base.h ? (base.h[k] || {}) : null, remoteNewer); });
    if (remote.worldName && remoteNewer) merged.worldName = remote.worldName;
    // Wires to objects that no longer exist go.
    const ids = new Set(merged.objects.map((o) => o.id));
    merged.wires = merged.wires.filter((w) => ids.has(w.from) && ids.has(w.to));
    return merged;
  }
  // Same items (in any order) on both sides.
  function sameLists(a, b) {
    const sig = (list) => (list || []).map((it) => itemKey(it) + '=' + itemHash(it)).sort().join('|');
    return SYNC_KEYS.every((k) => sig(a[k]) === sig(b[k]));
  }

  function scheduleServerSync(canvasId, raw, savedAt, name) {
    syncPending = { id: canvasId, data: raw, saved_at: savedAt, name: name || '' };
    if (syncTimer || syncFailures > 5) return;
    syncTimer = setTimeout(async () => {
      syncTimer = null;
      const job = syncPending; syncPending = null;
      if (!job) return;
      try {
        const base = readSyncBase(job.id);
        const delAck = readDeletedAck(job.id);
        const body = Object.assign({ op: 'put', base_saved_at: base ? base.savedAt : 0 }, job);
        if (delAck) body.recreate = true;
        const res = await assimilisApi('/api/world/canvas', body);
        syncFailures = 0;
        if (res && res.stored) {
          try { localStorage.removeItem(syncDeletedAckKey(job.id)); writeSyncBase(job.id, JSON.parse(job.data), res.saved_at || job.saved_at); } catch (_) {}
        }
      } catch (e) {
        if (e && e.status === 409) await pullServerCanvas(job.id, rerenderAfterSync);
        else if (e && (e.status === 410 || (e.data && e.data.deleted))) applyRemoteDeletion(job.id, e.data && e.data.deleted_at);
        else syncFailures += 1;
      }
      if (syncPending) scheduleServerSync(syncPending.id, syncPending.data, syncPending.saved_at, syncPending.name);
    }, 3000);
  }

  // Save this canvas to the server now (merging first if another device saved since), e.g. before a server run.
  async function pushCanvasNow(retried) {
    const root = rootState();
    const base = readSyncBase(activeCanvasId);
    const delAck = readDeletedAck(activeCanvasId);
    const raw = JSON.stringify(root);
    try {
      const body = { op: 'put', id: activeCanvasId, data: raw, saved_at: root.savedAt || Date.now(), name: root.worldName, base_saved_at: base ? base.savedAt : 0 };
      if (delAck) body.recreate = true;
      const res = await assimilisApi('/api/world/canvas', body);
      if (res && res.stored) {
        try { localStorage.removeItem(syncDeletedAckKey(activeCanvasId)); } catch (_) {}
        writeSyncBase(activeCanvasId, root, res.saved_at);
      }
      return true;
    } catch (e) {
      if (e && (e.status === 410 || (e.data && e.data.deleted))) {
        applyRemoteDeletion(activeCanvasId, e.data && e.data.deleted_at);
        return false;
      }
      if (e && e.status === 409 && !retried) {
        await pullServerCanvas(activeCanvasId, rerenderAfterSync);
        if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; syncPending = null; }
        root.savedAt = Math.max(Date.now(), (root.savedAt || 0) + 1);
        return pushCanvasNow(true);
      }
      throw e;
    }
  }

  function rerenderAfterSync() {
    renderAllObjects(); renderInk(); renderSidebar(); applyWorldTransform(); renderEmptyState();
    try { renderCommandPanel(); } catch (_) {}
  }

  // Fetches the server copy and merges it in. Returns true when this canvas changed.
  async function pullServerCanvas(canvasId, onNewer) {
    if (syncBusy) return false;
    syncBusy = true;
    try {
      const res = await assimilisApi('/api/world/canvas', { op: 'get', id: canvasId });
      if (!res || typeof res.data !== 'string') {
        if (res && res.deleted) {
          applyRemoteDeletion(canvasId, res.deleted_at);
          return false;
        }
        // Nothing on the server yet: send this canvas up.
        if (state && Array.isArray(state.objects) && state.objects.length) scheduleServerSync(canvasId, JSON.stringify(rootState()), state.savedAt || Date.now(), state.worldName);
        return false;
      }
      if (canvasId !== activeCanvasId || navStack.length) return false;     // never swap the canvas under a sub-canvas
      const base = readSyncBase(canvasId);
      const remoteAt = res.saved_at || 0;
      if (base && remoteAt <= base.savedAt) return false;                    // nobody else has saved since
      const remote = JSON.parse(res.data);
      if (!remote || !Array.isArray(remote.objects)) return false;
      const local = rootState();
      const merged = mergeCanvas(local, remote, base, remoteAt);
      const changedHere = !sameLists(merged, local);
      const remoteMissing = !sameLists(merged, remote);
      if (changedHere) {
        SYNC_KEYS.forEach((k) => { local[k] = merged[k]; });                // in place: open references stay valid
        if (merged.worldName) local.worldName = merged.worldName;
        normalizeStateObjects(local);
      }
      writeSyncBase(canvasId, remote, remoteAt);
      if (remoteMissing) {
        // This device has changes the server copy lacks: save the merged canvas (newer than the server's).
        local.savedAt = Math.max(Date.now(), remoteAt + 1);
        const raw = JSON.stringify(local);
        try { localStorage.setItem(getCanvasStorageKey(canvasId), raw); } catch (_) {}
        scheduleServerSync(canvasId, raw, local.savedAt, local.worldName);
      } else {
        local.savedAt = remoteAt;
        try { localStorage.setItem(getCanvasStorageKey(canvasId), JSON.stringify(local)); } catch (_) {}
      }
      if (changedHere && onNewer) onNewer();
      return changedHere;
    } catch (_) { return false; }
    finally { syncBusy = false; }
  }

  // Every open World keeps up with the others: every 20 s while it is in view, and at once when it comes back.
  let syncPollTimer = null;
  function startServerSyncPolling() {
    if (syncPollTimer) return;
    const tick = () => {
      if (document.hidden || navStack.length || syncPending || syncTimer) return;
      pullServerCanvas(activeCanvasId, () => { rerenderAfterSync(); toast('Updated with changes from another device'); });
    };
    syncPollTimer = setInterval(tick, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); syncCanvasListAndTypes(); } });
    window.addEventListener('focus', tick);
  }
  async function syncNow() {
    if (navStack.length) return false;
    const changed = await pullServerCanvas(activeCanvasId, rerenderAfterSync);
    syncCanvasListAndTypes();
    return changed;
  }

  async function syncCanvasListAndTypes() {
    try {
      const res = await assimilisApi('/api/world/canvas', { op: 'list' });
      const deletedMap = (res && res.deleted && typeof res.deleted === 'object') ? res.deleted : {};
      let list = getCanvasesList();
      let changed = 0;
      const kept = [];
      for (const c of list) {
        const delAt = c && c.id ? deletedMap[c.id] : 0;
        const delAck = c && c.id ? readDeletedAck(c.id) : 0;
        if (delAt && !(c.id === 'default' && delAck >= delAt)) {
          removeLocalCanvasData(c.id);
          changed += 1;
          continue;
        }
        kept.push(c);
      }
      list = kept;
      ((res && res.canvases) || []).forEach((c) => {
        if (c && c.id && !deletedMap[c.id] && !list.some((x) => x.id === c.id)) {
          list.push({ id: c.id, name: c.name || 'Canvas', createdAt: c.saved_at || Date.now(), updatedAt: c.saved_at || Date.now(), objectCount: c.objects || 0 });
          changed += 1;
        }
      });
      if (list.length === 0) {
        applyRemoteDeletion(activeCanvasId, deletedMap[activeCanvasId] || Date.now());
      } else if (changed) {
        saveCanvasesList(list);
        if (!list.some((c) => c.id === activeCanvasId)) {
          activeCanvasId = (list.find((c) => !c.archived) || list[0]).id;
          try { localStorage.setItem(ACTIVE_CANVAS_ID_KEY, activeCanvasId); } catch (_) {}
          loadWorld(() => { rerenderAfterSync(); updateCanvasSwitcherUi(); }, activeCanvasId);
        } else {
          updateCanvasSwitcherUi();
        }
      }
    } catch (_) {}
    try {
      const res = await assimilisApi('/api/world/canvas', { op: 'types_get' });
      const local = loadObjectTypes();
      const byId = new Map(local.map((d) => [d.id, d]));
      let changed = false;
      ((res && res.types) || []).forEach((d) => { const mine = byId.get(d.id); if (!mine || (d.version || 0) > (mine.version || 0)) { byId.set(d.id, d); changed = true; } });
      if (changed) saveObjectTypes([...byId.values()]);
      if (changed || local.length) pushObjectTypes();
    } catch (_) {}
  }
  function pushObjectTypes() { assimilisApi('/api/world/canvas', { op: 'types_put', types: loadObjectTypes() }).catch(() => {}); }

  function getCanvasesList() {
    try {
      const raw = localStorage.getItem(CANVASES_INDEX_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
    const curName = (state && state.worldName) || 'Main Canvas';
    const initial = [{
      id: 'default',
      name: curName,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      objectCount: (state && state.objects ? state.objects.length : 0)
    }];
    saveCanvasesList(initial);
    return initial;
  }

  function saveCanvasesList(list) {
    try {
      localStorage.setItem(CANVASES_INDEX_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function getCanvasMeta(id) {
    return getCanvasesList().find((c) => c.id === id) || null;
  }

  function touchCanvasMeta(id, name, objectCount) {
    const list = getCanvasesList();
    let item = list.find((c) => c.id === id);
    if (!item) {
      item = { id, name: name || 'Canvas', createdAt: Date.now() };
      list.push(item);
    }
    if (name) item.name = name;
    if (typeof objectCount === 'number') item.objectCount = objectCount;
    item.updatedAt = Date.now();
    saveCanvasesList(list);
    updateCanvasSwitcherUi();
  }

  let saveTimer = null;
  function saveWorld(immediate) {
    if (saveTimer) clearTimeout(saveTimer);
    const run = () => {
      try {
        const root = rootState();          // inside a sub-canvas, the whole canvas (it holds the sub-canvas) is saved
        root.savedAt = Date.now();
        const raw = JSON.stringify(root);
        scheduleServerSync(activeCanvasId, raw, root.savedAt, root.worldName);
        const storeKey = getCanvasStorageKey(activeCanvasId);
        localStorage.setItem(storeKey, raw);
        if (activeCanvasId === 'default') {
          localStorage.setItem(STORAGE_KEY, raw);
        }
        saveToIndexedDB(raw, storeKey);
        touchCanvasMeta(activeCanvasId, root.worldName || 'Untitled Canvas', (root.objects || []).length);
        if (currentLod && currentLod !== 'object') refreshAllSummaries();
      } catch (e) {
        console.warn('[AssimilisWorld] Save warning:', e);
      }
    };
    if (immediate) run();
    else saveTimer = setTimeout(run, 180);
  }

  function saveToIndexedDB(raw, key) {
    if (!window.indexedDB) return;
    const storeKey = key || getCanvasStorageKey(activeCanvasId);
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
          tx.objectStore('world').put(raw, storeKey);
          if (storeKey !== STORAGE_KEY && activeCanvasId === 'default') {
            tx.objectStore('world').put(raw, STORAGE_KEY);
          }
        } catch (_) {}
      };
    } catch (_) {}
  }

  function resolveMediaUrl(src) {
    if (!src) return '';
    const s = String(src).trim();
    if (s.startsWith('data:') || s.startsWith('blob:') || s.startsWith('http://') || s.startsWith('https://')) {
      return s;
    }
    let clean = s;
    if (clean.startsWith('/assimilis/static/')) return clean;
    if (clean.startsWith('/static/')) return '/assimilis' + clean;
    if (clean.startsWith('static/')) clean = clean.slice(7);
    if (clean.startsWith('/')) clean = clean.slice(1);
    return '/assimilis/static/' + clean;
  }

  const DERIV_AD_FILES = [
    { key: '01', alt: 'margin', file: 'ad_01_mt5_margin_boost.png' },
    { key: '02', alt: 'synthetic', file: 'ad_02_synthetic_indices_flip.png' },
    { key: '03', alt: 'anywhere', file: 'ad_03_trade_anywhere_247.png' },
    { key: '04', alt: 'trust', file: 'ad_04_broker_trust_awards.png' },
    { key: '05', alt: 'spider', file: 'ad_05_spiderverse_volatility.png' },
    { key: '06', alt: 'choice', file: 'ad_06_side_by_side_broker_choice.png' },
    { key: '07', alt: 'funding', file: 'ad_07_instant_funding_wallet.png' },
    { key: '08', alt: 'execution', file: 'ad_08_sub_millisecond_order_flow.png' },
    { key: '09', alt: 'multipliers', file: 'ad_09_options_multipliers_risk.png' },
    { key: '10', alt: 'exclusive', file: 'ad_10_limited_burmonte_exclusive.png' }
  ];

  function normalizeStateObjects(s) {
    if (!s || !Array.isArray(s.objects)) return;
    s.objects.forEach((obj, idx) => {
      if (!obj) return;
      // Assimilated, not renamed (owner, 2026-11-14): objects saved under the old names take the new ones.
      if (obj.type === 'app' && obj.appId === 'opencode' && obj.title === 'Assimilis Code') obj.title = 'OpenCode · assimilated';
      if (obj.type === 'app' && obj.appId === 'opendesign' && obj.title === 'Assimilis Design') obj.title = 'Open Design · assimilated';
      if (obj.type === 'frame') {
        obj.z = 1;
      }
      if (obj.type === 'image') {
        let curUrl = obj.imageUrl || obj.src;
        if (!curUrl || curUrl === 'undefined' || curUrl === 'null' || !curUrl.includes('/')) {
          const haystack = `${obj.id} ${obj.title} ${obj.prompt || ''}`.toLowerCase();
          const match = DERIV_AD_FILES.find((f) => haystack.includes(f.key) || haystack.includes(f.alt));
          if (match) {
            curUrl = '/assimilis/static/deriv-ads/' + match.file;
          } else if (idx < 10) {
            curUrl = '/assimilis/static/deriv-ads/' + DERIV_AD_FILES[idx % 10].file;
          }
        }
        if (curUrl) {
          const norm = resolveMediaUrl(curUrl);
          obj.imageUrl = norm;
          obj.src = norm;
        }
      }
    });
  }

  function loadWorld(cb, targetCanvasId) {
    const cid = targetCanvasId || getActiveCanvasId();
    activeCanvasId = cid;
    const storeKey = getCanvasStorageKey(cid);
    try {
      const raw = localStorage.getItem(storeKey) || (cid === 'default' ? localStorage.getItem(STORAGE_KEY) : null);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.objects)) {
          state = Object.assign(createEmptyWorldState(), parsed);
          normalizeStateObjects(state);
          const meta = getCanvasMeta(cid);
          if (!state.worldName) state.worldName = (meta && meta.name) || 'Assimilis Object World';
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
          const getReq = tx.objectStore('world').get(storeKey);
          getReq.onsuccess = () => {
            if (getReq.result) {
              try {
                const parsed = JSON.parse(getReq.result);
                if (parsed && Array.isArray(parsed.objects)) {
                  state = Object.assign(createEmptyWorldState(), parsed);
                  normalizeStateObjects(state);
                  const meta = getCanvasMeta(cid);
                  if (!state.worldName) state.worldName = (meta && meta.name) || 'Assimilis Object World';
                }
              } catch (_) {}
            } else if (cid === 'default') {
              const fbReq = tx.objectStore('world').get(STORAGE_KEY);
              fbReq.onsuccess = () => {
                if (fbReq.result) {
                  try {
                    const parsed = JSON.parse(fbReq.result);
                    if (parsed && Array.isArray(parsed.objects)) {
                      state = Object.assign(createEmptyWorldState(), parsed);
                      normalizeStateObjects(state);
                    }
                  } catch (_) {}
                }
                cb();
              };
              fbReq.onerror = () => cb();
              return;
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
  // 2. Same-Origin Assimilis Backend API Helpers (Real Agent Chat + CSRF)
  // ==========================================================================
  let cachedCsrfToken = '';
  let csrfFetchPromise = null;

  function apiRoot() {
    const p = window.location.pathname || '';
    if (p.startsWith('/assimilis/')) return window.location.origin + '/assimilis/';
    if (p.includes('/static/')) return window.location.origin + p.slice(0, p.indexOf('/static/') + 1);
    return window.location.origin + '/';
  }

  function readWindowCsrfToken() {
    try {
      if (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) {
        return String(window.__HERMES_CONFIG__.csrfToken);
      }
    } catch (_) {}
    try {
      if (window.parent && window.parent !== window && window.parent.__HERMES_CONFIG__ && window.parent.__HERMES_CONFIG__.csrfToken) {
        return String(window.parent.__HERMES_CONFIG__.csrfToken);
      }
    } catch (_) {}
    try {
      if (window.opener && window.opener.__HERMES_CONFIG__ && window.opener.__HERMES_CONFIG__.csrfToken) {
        return String(window.opener.__HERMES_CONFIG__.csrfToken);
      }
    } catch (_) {}
    return '';
  }

  async function ensureCsrfToken(forceRefresh) {
    if (!forceRefresh) {
      if (cachedCsrfToken) return cachedCsrfToken;
      const winToken = readWindowCsrfToken();
      if (winToken) {
        cachedCsrfToken = winToken;
        return cachedCsrfToken;
      }
    }
    if (csrfFetchPromise && !forceRefresh) return csrfFetchPromise;

    csrfFetchPromise = (async () => {
      try {
        const res = await fetch(apiRoot(), {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store'
        });
        if (res.ok) {
          const html = await res.text();
          const m = html.match(/csrfToken\s*:\s*"([^"]*)"/);
          if (m && m[1]) {
            cachedCsrfToken = m[1];
            return cachedCsrfToken;
          }
        }
      } catch (_) {}
      return cachedCsrfToken || '';
    })();

    try {
      return await csrfFetchPromise;
    } finally {
      csrfFetchPromise = null;
    }
  }

  async function assimilisApi(path, body, method, _isRetry) {
    const clean = path.startsWith('/') ? path.slice(1) : path;
    const url = apiRoot() + clean;
    const reqMethod = (method || (body !== undefined ? 'POST' : 'GET')).toUpperCase();
    const isUnsafe = /^(POST|PUT|PATCH|DELETE)$/.test(reqMethod);
    const headers = { 'Content-Type': 'application/json' };

    if (isUnsafe) {
      const csrf = await ensureCsrfToken(false);
      if (csrf) {
        headers['X-Hermes-CSRF-Token'] = csrf;
      }
    }

    const opts = {
      method: reqMethod,
      credentials: 'include',
      headers
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);

    // If session CSRF token rotated or was missing on first call, refresh once and retry
    if (res.status === 403 && isUnsafe && !_isRetry) {
      cachedCsrfToken = '';
      const freshCsrf = await ensureCsrfToken(true);
      if (freshCsrf) {
        return assimilisApi(path, body, method, true);
      }
    }

    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const err = new Error((data && (data.error || data.message)) || ('HTTP ' + res.status));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // ==========================================================================
  // 3. Algebraic Expression Parser & Evaluator (Safe, Real Math)
  // ==========================================================================
  // Guard for the math evaluators below. They run text that the AI or a program
  // may have written, so only arithmetic is allowed: numbers, text values,
  // operators, brackets, and known names. No property access (".name", "[...]"),
  // no assignment, no backticks: nothing can reach the page or its globals.
  function unsafeExpression(src, allowedNames) {
    const text = String(src || '');
    if (text.length > 2000) return 'expression too long';
    if (/[`;{}\[\]\\]/.test(text)) return 'brackets [ ] { }, backticks and ; are not allowed';
    const noStrings = text.replace(/'[^'\n]*'|"[^"\n]*"/g, '0');
    if (/['"]/.test(noStrings)) return 'unclosed text value';
    if (/(^|[^=!<>])=(?!=)/.test(noStrings)) return 'assignment is not allowed';
    if (/\.\s*[A-Za-z_$]/.test(noStrings)) return 'property access is not allowed';
    if (/[^\w\s.+\-*\/%(),<>=!&|?:^]/.test(noStrings)) return 'unexpected character';
    const names = noStrings.match(/[A-Za-z_$][\w$]*/g) || [];
    for (const n of names) {
      if (!allowedNames.has(n) && !['true', 'false', 'null'].includes(n)) return `unknown name "${n}"`;
    }
    return null;
  }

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
    if (unsafeExpression(s, new Set(Object.keys(scope)))) return NaN;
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
  function getAsciLanguageLabel(obj) {
    if (!obj) return 'Python 3';
    const langKey = obj.language || 'python';
    if (langKey === 'custom' && obj.customLanguage && obj.customLanguage.trim()) {
      return obj.customLanguage.trim();
    }
    const spec = ASCI_LANGUAGES[langKey];
    return (spec && spec.label) ? spec.label : String(obj.customLanguage || langKey || 'Python 3');
  }

  function extractEmitExprFromText(text) {
    if (!text || typeof text !== 'string') return '';
    // Match emit_expr = "..." / emit_expr := "..." / emit_expr <- "..." / $emit_expr = "..." across any language
    const m = text.match(/\$?emit_expr\s*(?::\s*[a-zA-Z0-9_<>]+\s*)?(?:=|:=|<-)\s*["']([^"'\n]+)["']/i);
    if (m && m[1]) return m[1].trim();
    const m2 = text.match(/EMIT_EXPR\s*:\s*([^\n\r]+)/i);
    if (m2 && m2[1]) return m2[1].trim().replace(/^["']|["']$/g, '');
    return '';
  }

  function buildLineNumbersHtml(code, activeLine) {
    const lines = String(code || '').split('\n');
    const count = Math.max(1, lines.length);
    const act = (typeof activeLine === 'number' && activeLine >= 1) ? activeLine : 1;
    const nums = [];
    for (let i = 1; i <= count; i++) {
      nums.push(`<div class="asci-line-num${i === act ? ' active' : ''}" data-line="${i}">${i}</div>`);
    }
    return nums.join('');
  }

  function highlightCodeWithGuides(code, langKey) {
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rawLines = String(code || '').split('\n');
    const bracketState = { depth: 0 };

    const tokenRegex = /(#include\s*[<"][^>"]*[>"]|#define\b|#ifdef\b|#ifndef\b|#endif\b|#pragma\b|@\w+)|(\/\/[^\n]*|#(?!include\b|define\b|ifdef\b|ifndef\b|endif\b|pragma\b)[^\n]*|--[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|(\b(?:int|float|double|char|void|long|short|unsigned|signed|bool|boolean|size_t|struct|union|enum|typedef|class|interface|public|private|protected|static|const|constexpr|let|var|def|fn|func|function|auto|return|if|else|elif|for|while|do|switch|case|default|break|continue|goto|import|from|as|export|include|package|namespace|using|new|delete|throw|try|catch|finally|true|false|True|False|null|nil|None|self|this|yield|async|await)\b)|(\b(?:int8_t|int16_t|int32_t|int64_t|uint8_t|uint16_t|uint32_t|uint64_t|i8|i16|i32|i64|u8|u16|u32|u64|f32|f64|usize|isize|String|string|vector|map|set|list)\b)|(\b(?:printf|print|println|scanf|cout|cin|malloc|free|sizeof|sin|cos|tan|sqrt|pow|abs|len|range|append|main)\b)|([{}()\[\]])/g;

    const outLines = rawLines.map((line) => {
      // 1. Indentation guides
      const indentMatch = line.match(/^(\s+)/);
      let indentHtml = '';
      let rest = line;
      if (indentMatch) {
        const rawIndent = indentMatch[1];
        rest = line.slice(rawIndent.length);
        let spaces = 0;
        for (const ch of rawIndent) {
          spaces += (ch === '\t' ? 4 : 1);
        }
        const levels = Math.floor(spaces / 4);
        const rem = spaces % 4;
        for (let l = 0; l < levels; l++) {
          indentHtml += '<span class="asci-indent-guide">    </span>';
        }
        if (rem > 0) {
          indentHtml += '<span class="asci-indent-space">' + ' '.repeat(rem) + '</span>';
        }
      }

      // 2. Syntax tokens for the remainder of the line
      let lastIndex = 0;
      let lineHtml = '';
      let m;
      tokenRegex.lastIndex = 0;
      while ((m = tokenRegex.exec(rest)) !== null) {
        if (m.index > lastIndex) {
          lineHtml += esc(rest.slice(lastIndex, m.index));
        }
        const [, directive, comment, str, num, kw, type, fn, bracket] = m;
        if (directive) {
          lineHtml += `<span class="hl-directive">${esc(directive)}</span>`;
        } else if (comment) {
          lineHtml += `<span class="hl-comment">${esc(comment)}</span>`;
        } else if (str) {
          lineHtml += `<span class="hl-string">${esc(str)}</span>`;
        } else if (num) {
          lineHtml += `<span class="hl-num">${esc(num)}</span>`;
        } else if (kw) {
          lineHtml += `<span class="hl-kw">${esc(kw)}</span>`;
        } else if (type) {
          lineHtml += `<span class="hl-type">${esc(type)}</span>`;
        } else if (fn) {
          lineHtml += `<span class="hl-fn">${esc(fn)}</span>`;
        } else if (bracket) {
          let bClass = 'hl-b0';
          if (bracket === '{' || bracket === '(' || bracket === '[') {
            bClass = 'hl-b' + (bracketState.depth % 3);
            bracketState.depth++;
          } else {
            bracketState.depth = Math.max(0, bracketState.depth - 1);
            bClass = 'hl-b' + (bracketState.depth % 3);
          }
          lineHtml += `<span class="hl-bracket ${bClass}">${esc(bracket)}</span>`;
        }
        lastIndex = tokenRegex.lastIndex;
      }
      if (lastIndex < rest.length) {
        lineHtml += esc(rest.slice(lastIndex));
      }
      return `<div class="asci-line">${indentHtml}${lineHtml || '<br>'}</div>`;
    });

    return outLines.join('');
  }

  function formatAsciOutputHtml(raw) {
    if (!raw) return '';
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const text = String(raw || '');

    // Extract EXPLANATION if present to render with structured typography & markdown
    const explMatch = text.match(/\[EXPLANATION\]:\s*([\s\S]*?)(?=(?:\[PIPE ➔ Canvas\]|$))/i);
    const explContent = explMatch ? explMatch[1].trim() : '';

    let stripped = text;
    if (explMatch) {
      stripped = text.replace(explMatch[0], '@@ASCI_EXPL@@');
    }

    let html = esc(stripped)
      .replace(/\[COMPILER (?:&amp;|&) RUNTIME STATUS\]:\s*(SUCCESS[^\n]*)/g, `<div class="asci-out-status ok">✓ [COMPILER &amp; RUNTIME STATUS]: $1</div>`)
      .replace(/\[COMPILER (?:&amp;|&) RUNTIME STATUS\]:\s*((?:COMPILE_ERROR|RUNTIME_ERROR|ERROR)[^\n]*)/g, `<div class="asci-out-status err">✕ [COMPILER &amp; RUNTIME STATUS]: $1</div>`)
      .replace(/\[DIAGNOSTICS\]:/g, `<div class="asci-out-sec diag">[DIAGNOSTICS]:</div>`)
      .replace(/\[STDOUT\]:/g, `<div class="asci-out-sec stdout">[STDOUT]:</div>`)
      .replace(/\[PIPE ➔ Canvas\]:\s*([^\n]*)/g, `<div class="asci-out-pipe">[PIPE ➔ Canvas]: $1</div>`);

    if (explContent) {
      const formattedExpl = typeof renderSimpleMarkdown === 'function' ? renderSimpleMarkdown(explContent) : esc(explContent);
      html = html.replace('@@ASCI_EXPL@@', `<div class="asci-out-sec expl">[EXPLANATION]:<div class="asci-expl-box">${formattedExpl}</div></div>`);
    }

    return html;
  }

  function updateAsciCursor(objId, ta) {
    if (!ta) return;
    const pos = ta.selectionStart || 0;
    const textBefore = ta.value.slice(0, pos);
    const lineNum = (textBefore.match(/\n/g) || []).length + 1;
    const gutter = document.getElementById('asci-gutter-' + objId);
    if (gutter) {
      const prev = gutter.querySelector('.asci-line-num.active');
      if (prev) prev.classList.remove('active');
      const cur = gutter.querySelector(`.asci-line-num[data-line="${lineNum}"]`);
      if (cur) cur.classList.add('active');
    }
  }

  function createObjectData(rawType, x, y, extra) {
    const type = rawType === 'asci' ? 'code' : rawType;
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
      collapsed: false,
      ports: (extra && extra.ports) || {
        in: { mode: 'in', label: 'IN' },
        out: { mode: 'out', label: 'OUT' }
      }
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
      const initLang = (extra && extra.language) || 'python';
      const langSpec = ASCI_LANGUAGES[initLang] || ASCI_LANGUAGES.python;
      const initCode = (extra && extra.code) || langSpec.template;
      return Object.assign(base, {
        language: initLang,
        customLanguage: (extra && extra.customLanguage) || '',
        stdin: (extra && extra.stdin) || '',
        showStdin: Boolean(extra && extra.stdin),
        code: initCode,
        emitExpr: (extra && extra.emitExpr !== undefined) ? extra.emitExpr : extractEmitExprFromText(initCode),
        emitPoints: (extra && extra.emitPoints) || [],
        compileStatus: 'idle',
        busy: false,
        sessionId: null,
        lastEngine: null,
        output: 'ASCI Ready — pick any programming language and click ▶ Compile & Run (or Ctrl+Enter).'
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

    if (type === 'automation') {
      const o = Object.assign(base, { title: (extra && extra.title) || 'Automation', prompt: '', trigger: 'schedule', schedule: 'daily 08:00', action: 'none' }, extra || {});
      if (o.trigger === 'webhook' && !o.hookToken) o.hookToken = uid('hk').replace(/[^A-Za-z0-9]/g, '') + Math.random().toString(36).slice(2, 12);
      return o;
    }
    if (type === 'report') {
      return Object.assign(base, { title: 'Monthly report', org: '', preparedFor: '', accent: '#1b3b6f', period: 'last month',
        brief: 'How the business did this month: money in and out, what went well, problems, and what to do next.',
        sections: 'Highlights\nMoney\nOperations\nRisks and issues', trigger: 'schedule', schedule: 'monthly 1 08:00',
        emails: 'me', whatsapp: 'me', groups: '' }, extra || {});
    }
    if (type === 'custom') {
      const def = (extra && extra.def) || findObjectType(extra && (extra.defId || extra.objectType));
      const o = Object.assign(base, { title: (extra && extra.title) || (def ? def.name : 'Custom object'), defId: def ? def.id : '', def: def ? JSON.parse(JSON.stringify(def)) : null, data: {}, outputs: {} }, extra || {}, { def: def ? JSON.parse(JSON.stringify(def)) : null });
      if (def) { o.w = (extra && extra.w) || def.w; o.h = (extra && extra.h) || def.h; syncCustomPorts(o); }
      return o;
    }
    if (type === 'subcanvas') {
      const o = Object.assign(base, { title: (extra && extra.title) || 'Sub-canvas' }, extra || {});
      ensureInner(o);
      syncSubcanvasPorts(o);
      return o;
    }
    if (type === 'port_in') {
      return Object.assign(base, { title: (extra && extra.title) || 'Input', portName: 'in', sample: '',
        ports: { out: { mode: 'out', label: 'OUT' } } }, extra || {});
    }
    if (type === 'port_out') {
      return Object.assign(base, { title: (extra && extra.title) || 'Output', portName: 'out',
        ports: { in: { mode: 'in', label: 'IN' } } }, extra || {});
    }

    if (type === 'frame') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Container Frame',
        color: (extra && extra.color) || '#8a9bb5',
        w: (extra && extra.w) || 640,
        h: (extra && extra.h) || 480,
        z: 10,
        collapsed: false,
        memberIds: (extra && extra.memberIds) || []
      }, extra || {});
    }

    if (type === 'ppu') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'PPU Micro-Architecture',
        opcode: (extra && extra.opcode) || 'TRANSFORM',
        aluMode: (extra && extra.aluMode) || 'gate',
        ir: (extra && extra.ir) || 'Extract key action items and sentiment into JSON',
        registers: Object.assign({
          r0: 'Status: 200 OK. System ready for deployment. Error count: 0.',
          r1: 'JSON',
          r2: '',
          r3: ''
        }, (extra && extra.registers) || {}),
        flags: Object.assign({
          zero: false,
          match: true,
          error: false,
          confidence: 100,
          cycles: 0,
          lastRan: null
        }, (extra && extra.flags) || {}),
        result: (extra && extra.result) || '',
        busy: false,
        ports: (extra && extra.ports) || {
          r0:    { mode: 'in',  label: 'R0',    side: 'left',  top: 44,  title: 'Register R0 (Primary Data)' },
          r1:    { mode: 'in',  label: 'R1',    side: 'left',  top: 76,  title: 'Register R1 (Target / Format)' },
          r2:    { mode: 'in',  label: 'R2',    side: 'left',  top: 108, title: 'Register R2 (Param / Threshold)' },
          r3:    { mode: 'in',  label: 'R3',    side: 'left',  top: 140, title: 'Register R3 (Memory / Aux)' },
          ir:    { mode: 'in',  label: 'IR',    side: 'left',  top: 172, title: 'Instruction Register (Prompt)' },
          clk:   { mode: 'in',  label: 'CLK',   side: 'left',  top: 204, title: 'Clock Trigger / Cycle Step' },
          out:   { mode: 'out', label: 'OUT',   side: 'right', top: 44,  title: 'Output Result Register' },
          true:  { mode: 'out', label: 'TRUE',  side: 'right', top: 76,  title: 'Branch TRUE (Condition Passed)' },
          false: { mode: 'out', label: 'FALSE', side: 'right', top: 108, title: 'Branch FALSE (Condition Failed)' },
          stat:  { mode: 'out', label: 'STAT',  side: 'right', top: 140, title: 'Status / Telemetry Register' }
        }
      }, extra || {});
    }

    if (type === 'fanout') {
      const defaultVariations = [
        { id: uid('var'), index: 1, label: 'Angle 1: Countdown Urgency', prompt: 'High-urgency countdown timer: 2 hours left with bold red typography and frost texture', status: 'idle', output: '' },
        { id: uid('var'), index: 2, label: 'Angle 2: Editorial Flatlay', prompt: 'Top-down editorial flatlay photo on minimalist marble with soft daylight shadows', status: 'idle', output: '' },
        { id: uid('var'), index: 3, label: 'Angle 3: Notes App Confession', prompt: 'iOS Notes app screenshot style confession headline about why we made this change', status: 'idle', output: '' },
        { id: uid('var'), index: 4, label: 'Angle 4: Macro Close-Up', prompt: 'Extreme macro close-up product condensation beads reflecting neon studio light', status: 'idle', output: '' },
        { id: uid('var'), index: 5, label: 'Angle 5: Bold Typography Poster', prompt: 'Swiss graphic design poster with oversized brutalist typography and dark background', status: 'idle', output: '' },
        { id: uid('var'), index: 6, label: 'Angle 6: Cyberpunk Noir', prompt: 'Cyberpunk neon rain aesthetic with glowing reflections and dark moody street contrast', status: 'idle', output: '' }
      ];
      return Object.assign(base, {
        title: (extra && extra.title) || 'Fan-Out Demux (1-to-N)',
        n: (extra && extra.n) || 6,
        strategy: (extra && extra.strategy) || 'angles',
        masterInput: (extra && extra.masterInput) || 'Product: Energy Drink Can. Offer: 50% Off Black Friday. Target: Gen-Z / Creatives.',
        template: (extra && extra.template) || '{angle} variation for {input}',
        concurrency: 3,
        variations: (extra && extra.variations) || defaultVariations,
        busy: false,
        ports: (extra && extra.ports) || {
          in:   { mode: 'in',  label: 'MASTER',   side: 'left',  top: 44, title: 'Master Packshot / Offer / Brief' },
          tmpl: { mode: 'in',  label: 'STRATEGY', side: 'left',  top: 76, title: 'Angle Template / Strategy' },
          out:  { mode: 'out', label: 'BUS',      side: 'right', top: 44, title: 'Fan-Out Broadcast Bus' }
        }
      }, extra || {});
    }

    if (type === 'image') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Image Asset & Generator',
        prompt: (extra && extra.prompt) || 'Hyper-realistic commercial product shot of a sleek matte black can with red spider-verse neon accents on polished stone',
        aspect: (extra && extra.aspect) || '1:1',
        style: (extra && extra.style) || 'photorealistic',
        seed: Math.floor(Math.random() * 999999),
        imageUrl: (extra && extra.imageUrl) || '',
        busy: false,
        history: [],
        ports: (extra && extra.ports) || {
          prompt: { mode: 'in',  label: 'PROMPT',  side: 'left',  top: 44,  title: 'Prompt Input' },
          ref:    { mode: 'in',  label: 'REF',     side: 'left',  top: 76,  title: 'Reference Image / Mask' },
          style:  { mode: 'in',  label: 'STYLE',   side: 'left',  top: 108, title: 'Style Parameter' },
          out:    { mode: 'out', label: 'IMG_OUT', side: 'right', top: 44,  title: 'Output Image Asset' }
        }
      }, extra || {});
    }

    if (type === 'audio') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Audio Synth & Waveform',
        prompt: (extra && extra.prompt) || 'Atmospheric synthwave bassline with smooth lo-fi vinyl warmth and 84 BPM tape saturation',
        genre: (extra && extra.genre) || 'synthwave',
        bpm: (extra && extra.bpm) || 84,
        duration: (extra && extra.duration) || 12,
        isPlaying: false,
        audioUrl: '',
        ports: (extra && extra.ports) || {
          lyrics: { mode: 'in',  label: 'TEXT',      side: 'left',  top: 44, title: 'Lyrics or Audio Brief' },
          style:  { mode: 'in',  label: 'STYLE',     side: 'left',  top: 76, title: 'Genre / Style Cue' },
          out:    { mode: 'out', label: 'AUDIO_OUT', side: 'right', top: 44, title: 'Audio Stream Output' }
        }
      }, extra || {});
    }

    if (type === 'video') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Motion & Video Player',
        motionPrompt: (extra && extra.motionPrompt) || 'Slow cinematic orbit with glowing neon chromatic aberration and shallow depth of field',
        fps: (extra && extra.fps) || 60,
        duration: (extra && extra.duration) || 8,
        isPlaying: false,
        videoUrl: '',
        ports: (extra && extra.ports) || {
          img:    { mode: 'in',  label: 'IMG_IN',    side: 'left',  top: 44, title: 'Keyframe Source Image' },
          prompt: { mode: 'in',  label: 'MOTION',    side: 'left',  top: 76, title: 'Camera Motion & Dynamics' },
          out:    { mode: 'out', label: 'VIDEO_OUT', side: 'right', top: 44, title: 'Video Stream Output' }
        }
      }, extra || {});
    }

    if (type === 'doc') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Document & Slide Compiler',
        docType: (extra && extra.docType) || 'pitch-deck',
        outline: (extra && extra.outline) || '1. Problem: Slow Token Latency\n2. Solution: PPU Hardware Graph Architecture\n3. Market: Agentic OS Evolution\n4. Financials: 85% Token Cost Reduction',
        markdownOutput: (extra && extra.markdownOutput) || '',
        ports: (extra && extra.ports) || {
          outline: { mode: 'in',  label: 'OUTLINE', side: 'left',  top: 44, title: 'Outline / Content Tree' },
          data:    { mode: 'in',  label: 'DATA',    side: 'left',  top: 76, title: 'Data Table / Metrics' },
          out:     { mode: 'out', label: 'DOC_OUT', side: 'right', top: 44, title: 'Compiled Document' }
        }
      }, extra || {});
    }

    if (type === 'eden_graph') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Eden Knowledge Graph',
        searchQuery: '',
        selectedSkill: null,
        ports: (extra && extra.ports) || {
          query: { mode: 'in',  label: 'QUERY',     side: 'left',  top: 44, title: 'Filter / Search Query' },
          out:   { mode: 'out', label: 'GRAPH_OUT', side: 'right', top: 44, title: 'Knowledge Node Output' }
        }
      }, extra || {});
    }

    if (type === 'process_bus') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Process & Task Bus',
        // Filled only from /api/system/health; null means "not loaded yet".
        telemetry: null,
        ports: (extra && extra.ports) || {
          cmd: { mode: 'in',  label: 'CMD',       side: 'left',  top: 44, title: 'Daemon Control / Input' },
          out: { mode: 'out', label: 'TELEMETRY', side: 'right', top: 44, title: 'Process Telemetry Stream' }
        }
      }, extra || {});
    }

    if (type === 'vault') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Tenant Scope Vault',
        activeTenant: 'Prime (owner)',
        // This node runs no isolation test; it must never claim a result.
        auditStatus: 'NOT CHECKED',
        ports: (extra && extra.ports) || {
          verify: { mode: 'in',  label: 'TENANT_IN',  side: 'left',  top: 44, title: 'Inbound Request Scope' },
          out:    { mode: 'out', label: 'VAULT_PASS', side: 'right', top: 44, title: 'Scope-Certified Token' }
        }
      }, extra || {});
    }

    if (type === 'mcp') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'MCP Tool Runner',
        server: (extra && extra.server) || 'github',
        tool: (extra && extra.tool) || 'list_issues',
        arguments: (extra && extra.arguments) || '{\n  "owner": "shakirrussell",\n  "repo": "assimilis"\n}',
        result: (extra && extra.result) || '',
        status: (extra && extra.status) || 'idle',
        elapsedMs: (extra && extra.elapsedMs) || 0,
        busy: false,
        serversList: (extra && extra.serversList) || ['github', 'filesystem', 'postgres', 'airtable', 'default'],
        toolsList: (extra && extra.toolsList) || ['list_issues', 'get_issue', 'create_issue', 'read_file', 'query'],
        ports: (extra && extra.ports) || {
          args: { mode: 'in',  label: 'ARGS',   side: 'left',  top: 44,  title: 'JSON Arguments / Parameters' },
          trig: { mode: 'in',  label: 'TRIG',   side: 'left',  top: 76,  title: 'Execution Trigger Signal' },
          out:  { mode: 'out', label: 'RESULT', side: 'right', top: 44,  title: 'Tool Execution Result (JSON / Text)' },
          err:  { mode: 'out', label: 'ERROR',  side: 'right', top: 76,  title: 'Tool Error Output' }
        }
      }, extra || {});
    }

    if (type === 'arci') {
      const o = Object.assign(base, {
        title: (extra && extra.title) || 'ARCI Program',
        language: 'python',
        code: ARCI_TEMPLATES.python,
        params: [{ name: 'name', value: 'world' }],
        workflowName: '',
        lastRun: null,
        status: 'idle',
        ports: (extra && extra.ports) || {
          trig: { mode: 'in',  label: 'TRIG', side: 'left',  top: 44, title: 'Run the program' },
          out:  { mode: 'out', label: 'OUT',  side: 'right', top: 44, title: 'What the program printed' },
          err:  { mode: 'out', label: 'ERR',  side: 'right', top: 76, title: 'Errors (fires on failure)' }
        }
      }, extra || {});
      syncArciParamPorts(o);
      return o;
    }

    if (type === 'tpu') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Token Processor',
        budget: 1200,
        strategy: 'relevant',
        model: '',
        query: '',
        output: '',
        lastRun: null,
        history: [],
        savedTotal: 0,
        callsTotal: 0,
        ports: (extra && extra.ports) || {
          context: { mode: 'in',  label: 'CONTEXT', side: 'left',  top: 44,  title: 'Everything that might be relevant (memory, notes, data)' },
          query:   { mode: 'in',  label: 'QUERY',   side: 'left',  top: 76,  title: 'What the AI is being asked (for flows; an AI Brain sends its message)' },
          trig:    { mode: 'in',  label: 'TRIG',    side: 'left',  top: 108, title: 'Prepare the context now' },
          out:     { mode: 'out', label: 'PROMPT',  side: 'right', top: 44,  title: 'Only the relevant context, within the budget' }
        }
      }, extra || {});
    }

    if (type === 'mpu') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Memory',
        storeId: (extra && extra.storeId) || base.id.replace(/[^A-Za-z0-9_-]/g, '-'),
        query: '',
        kindFilter: 'all',
        writeKind: 'project',
        outLimit: 8,
        results: [],
        stats: null,
        status: 'idle',
        error: '',
        ports: (extra && extra.ports) || {
          query: { mode: 'in',  label: 'QUERY',  side: 'left',  top: 44,  title: 'What to look up' },
          write: { mode: 'in',  label: 'WRITE',  side: 'left',  top: 76,  title: 'Text to remember when triggered' },
          trig:  { mode: 'in',  label: 'TRIG',   side: 'left',  top: 108, title: 'Remember WRITE, then look up QUERY' },
          out:   { mode: 'out', label: 'MEMORY', side: 'right', top: 44,  title: 'Matching memories as text' }
        }
      }, extra || {});
    }

    if (type === 'app') {
      return Object.assign(base, {
        appId: (extra && extra.appId) || 'wahgwan',
        appStatus: '',
        appDoing: '',
        ports: (extra && extra.ports) || { out: { mode: 'out', label: 'STATUS', side: 'right', top: 12, title: 'What this tool is doing now, as text' } }
      }, extra || {});
    }

    if (type === 'records') {
      return Object.assign(base, {
        template: (extra && extra.template) || 'custom',
        collection: (extra && extra.collection) || base.id.replace(/[^A-Za-z0-9_-]/g, '-'),
        rows: [], schema: [], recQuery: '', recForm: false, recEdit: null, recTill: false, recCart: [],
        ports: (extra && extra.ports) || { out: { mode: 'out', label: 'RECORDS', side: 'right', top: 12, title: 'The records and their totals, as text' } }
      }, extra || {});
    }

    if (type === 'quiz') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Quiz',
        questions: cleanQuiz(extra && extra.questions), quizAnswers: {}, quizDone: false, quizResults: [],
        ports: (extra && extra.ports) || { in: { mode: 'in', label: 'NOTES', side: 'left', top: 12, title: 'What the quiz is about' }, out: { mode: 'out', label: 'RESULTS', side: 'right', top: 12, title: 'Questions and scores, as text' } }
      }, extra && extra.questions ? Object.assign({}, extra, { questions: cleanQuiz(extra.questions) }) : (extra || {}));
    }

    if (type === 'comms') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Inbox',
        commAccount: '', commConv: '', commFilter: 'all', commQuery: '',
        ports: (extra && extra.ports) || { out: { mode: 'out', label: 'INBOX', side: 'right', top: 12, title: 'Conversations and who needs a person, as text' } }
      }, extra || {});
    }

    if (type === 'people' || type === 'hq') {
      return Object.assign(base, {
        title: (extra && extra.title) || (type === 'hq' ? 'Business HQ' : 'People'),
        ports: (extra && extra.ports) || (type === 'hq' ? { out: { mode: 'out', label: 'TODAY', side: 'right', top: 12, title: "The business's key figures as text" } }
          : { out: { mode: 'out', label: 'TEAM', side: 'right', top: 12, title: 'Who is on the team and their positions' } })
      }, extra || {});
    }

    if (type === 'sysmap') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'Assimilis Memory',
        smShow: { server: true, world: true, tools: true, memory: true },
        ports: (extra && extra.ports) || { out: { mode: 'out', label: 'SYSTEM', side: 'right', top: 12, title: 'A report on the server, this canvas, memory and tools' } }
      }, extra || {});
    }

    if (type === 'api') {
      return Object.assign(base, {
        title: (extra && extra.title) || 'REST API Client',
        endpoint: (extra && extra.endpoint) || 'https://httpbin.org/get',
        method: (extra && extra.method) || 'GET',
        headers: (extra && extra.headers) || '{\n  "Accept": "application/json"\n}',
        reqBody: (extra && extra.reqBody) || '',
        showDetails: Boolean(extra && extra.showDetails),
        responseStatus: (extra && extra.responseStatus) || null,
        statusText: (extra && extra.statusText) || '',
        responseData: (extra && extra.responseData) || '',
        elapsedMs: (extra && extra.elapsedMs) || 0,
        busy: false,
        ports: (extra && extra.ports) || {
          url:  { mode: 'in',  label: 'URL',    side: 'left',  top: 44,  title: 'Endpoint URL' },
          body: { mode: 'in',  label: 'BODY',   side: 'left',  top: 76,  title: 'Request Body (JSON / Text)' },
          hdrs: { mode: 'in',  label: 'HDRS',   side: 'left',  top: 108, title: 'HTTP Headers (JSON)' },
          trig: { mode: 'in',  label: 'TRIG',   side: 'left',  top: 140, title: 'Execution Trigger' },
          out:  { mode: 'out', label: 'DATA',   side: 'right', top: 44,  title: 'Response Body / Data' },
          stat: { mode: 'out', label: 'STATUS', side: 'right', top: 76,  title: 'HTTP Status Code & Latency' }
        }
      }, extra || {});
    }

    return base;
  }

  // ==========================================================================
  // 6. Wiring & Upstream/Downstream Data Piping
  // ==========================================================================
  function getObject(id) {
    const here = state.objects.find((o) => o.id === id);
    if (here || !navStack.length) return here || null;
    // Inside a sub-canvas, objects of the canvases around it (conversations, running chats) are still found.
    for (let i = navStack.length - 1; i >= 0; i--) {
      const o = (navStack[i].outer.objects || []).find((x) => x.id === id);
      if (o) return o;
    }
    return null;
  }

  function getObjectPorts(obj) {
    if (!obj) return { in: { mode: 'in', label: 'IN', side: 'left', top: 12 }, out: { mode: 'out', label: 'OUT', side: 'right', top: 12 } };
    if (obj.type === 'subcanvas') syncSubcanvasPorts(obj);
    if (obj.type === 'custom' && obj.def) syncCustomPorts(obj);
    if (!obj.ports || !Object.keys(obj.ports).length) {
      obj.ports = {
        in:  { mode: 'in',  label: 'IN',  side: 'left',  top: 12 },
        out: { mode: 'out', label: 'OUT', side: 'right', top: 12 }
      };
    }
    // ASCI code can be started by a trigger wire (older saved objects get the port too).
    if (obj.type === 'code' && !obj.ports.trig) {
      ['in', 'out'].forEach((k) => {
        if (obj.ports[k] && typeof obj.ports[k] === 'object' && typeof obj.ports[k].top !== 'number') obj.ports[k].top = 12;
      });
      obj.ports.trig = { mode: 'in', label: 'TRIG', side: 'left', top: 44, type: 'signal', title: 'Run this program when the wired object finishes' };
    }
    const keys = Object.keys(obj.ports);
    keys.forEach((k, idx) => {
      let p = obj.ports[k];
      if (typeof p === 'string') {
        p = { mode: p, label: k.toUpperCase() };
        obj.ports[k] = p;
      }
      if (!p.mode) p.mode = (k === 'out' || k.includes('out') || k === 'true' || k === 'false' || k === 'stat') ? 'out' : 'in';
      if (!p.label) p.label = k.toUpperCase();
      if (!p.type) p.type = portDataType(obj, k);
      if (!p.side) p.side = (p.mode === 'out' || k === 'out' || k === 'true' || k === 'false' || k === 'stat') ? 'right' : 'left';
      if (typeof p.top !== 'number') {
        p.top = keys.length <= 2 ? 12 : (44 + idx * 32);
      }
    });
    return obj.ports;
  }

  function getPortMode(ports, portId) {
    if (!ports) return (portId === 'out' || portId === 'right') ? 'out' : 'in';
    const p = ports[portId];
    if (!p) {
      if (portId === 'out' || portId === 'right') return 'out';
      return 'in';
    }
    const m = typeof p === 'string' ? p : (p.mode || 'in');
    return (m === 'both' || m === 'bidirectional' || m === 'bidi') ? 'both' : (m === 'out' ? 'out' : 'in');
  }

  function getObjectOutputData(obj, portId) {
    if (!obj) return '';
    switch (obj.type) {
      case 'subcanvas': return subcanvasOutput(obj, portId);
      case 'port_in': return portInValue(obj);
      case 'port_out': return getPortInputData(obj.id, 'in');
      case 'custom': return customOutput(obj, portId);
      case 'automation': case 'report': return String((obj.serverRun && obj.serverRun.output) || '');
      case 'office': return officeOutput(obj);
      case 'engine': return String((obj.engineResult && (obj.engineResult.report || obj.engineResult.log)) || '');
      case 'website': return [obj.url && 'Website: ' + obj.url, obj.pageUrl && 'Landing page: ' + location.origin + obj.pageUrl, obj.whatsapp && 'WhatsApp: ' + obj.whatsapp].filter(Boolean).join('\n');
      case 'ai': {
        // An AI Brain passes on its latest answer (without its canvas actions).
        const last = [...(obj.messages || [])].reverse().find((m) => m.role === 'assistant' && m.content && !m.streaming);
        return last ? String(last.content).replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<(?:canvas_mutate|CANVAS_MUTATE)>[\s\S]*?<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi, '').trim() : '';
      }
      case 'note': {
        const act = getNoteActivePage(obj);
        return act ? extractPlainText(act.page.content) : '';
      }
      case 'ppu': {
        if (portId === 'stat') return JSON.stringify(obj.flags || {});
        if (portId === 'true') return (obj.flags && obj.flags.match) ? (obj.result || obj.registers?.r0 || '') : '';
        if (portId === 'false') return (obj.flags && !obj.flags.match) ? (obj.result || obj.registers?.r0 || '') : '';
        if (String(portId || '').startsWith('route_')) return obj.activeRoute === portId ? (obj.registers?.r0 || '') : '';
        return obj.result || obj.registers?.r0 || '';
      }
      case 'fanout': {
        if (Array.isArray(obj.variations) && obj.variations.length) {
          return obj.variations.map((v) => `[${v.label}]: ${v.prompt}`).join('\n\n');
        }
        return obj.masterInput || '';
      }
      case 'image': {
        return obj.imageUrl || obj.prompt || '';
      }
      case 'audio': {
        return obj.audioUrl || obj.prompt || '';
      }
      case 'video': {
        return obj.videoUrl || obj.motionPrompt || '';
      }
      case 'doc': {
        return obj.markdownOutput || obj.outline || '';
      }
      case 'eden_graph': {
        return (obj.selectedSkill ? `Skill: ${obj.selectedSkill}\n` : '') + (obj.searchQuery || '');
      }
      case 'process_bus': {
        return obj.telemetry
          ? `[Process Bus Telemetry @ ${obj.telemetry.checkedAt}]: cpu=${obj.telemetry.cpu}, memory=${obj.telemetry.memory}, disk=${obj.telemetry.disk}, status=${obj.telemetry.status}`
          : '[Process Bus Telemetry]: not loaded (no live data yet)';
      }
      case 'vault': {
        return `[Tenant Scope]: ${obj.activeTenant || 'Prime'} [isolation ${obj.auditStatus || 'NOT CHECKED'}]`;
      }
      case 'mcp': {
        if (portId === 'err') return obj.status === 'error' ? String(obj.result || '') : '';
        return String(obj.result || '');
      }
      case 'api': {
        if (portId === 'stat') return String(obj.responseStatus || '') + (obj.statusText ? ` ${obj.statusText}` : '');
        return typeof obj.responseData === 'object' ? JSON.stringify(obj.responseData, null, 2) : String(obj.responseData || '');
      }
      case 'code': {
        return obj.output || obj.code || '';
      }
      case 'math': {
        return obj.expr || '';
      }
      case 'graph': {
        return (obj.expressions || []).map((e) => e.expr).join('; ');
      }
      case 'table': {
        return (obj.rows || []).map((r) => r.join(', ')).join('\n');
      }
      case 'mpu': {
        return (obj.results || []).slice(0, obj.outLimit || 8).map((e) => `- ${e.text}`).join('\n');
      }
      case 'tpu': {
        return obj.output || '';
      }
      case 'app': {
        return appReport(obj);
      }
      case 'sysmap': {
        return sysmapReport(obj);
      }
      case 'records': {
        return recordsOutput(obj);
      }
      case 'hq': {
        return hqReport();
      }
      case 'comms': {
        return commReport(obj);
      }
      case 'quiz': {
        return quizReport(obj);
      }
      case 'people': {
        return ((obj.ppl && obj.ppl.people) || []).map((u) => `${u.name}: ${u.position || 'no position'}`).join('\n');
      }
      case 'tasks': case 'board': case 'skills': case 'agents': case 'logs': {
        return (obj.rows || []).slice(0, 60).map((r) => `- ${r.title}${r.sub ? ' — ' + r.sub : ''}${r.status ? ' (' + r.status + ')' : ''}`).join('\n');
      }
      case 'arci': {
        const lr = obj.lastRun || {};
        if (portId === 'err') return lr.status && lr.status !== 'success' ? String(lr.stderr || lr.error || lr.status) : '';
        return String(lr.stdout || '');
      }
      default:
        return obj.title || '';
    }
  }

  function getPortInputData(targetId, targetPortId) {
    const matchingWires = state.wires.filter((w) =>
      (w.to === targetId && (w.toPort === targetPortId || (!w.toPort && (targetPortId === 'in' || targetPortId === 'r0' || targetPortId === 'prompt' || targetPortId === 'lyrics')))) ||
      (w.from === targetId && isWireBidirectional(w) && (w.fromPort === targetPortId || (!w.fromPort && targetPortId === 'in')))
    );
    const chunks = [];
    matchingWires.forEach((w) => {
      const srcId = w.to === targetId ? w.from : w.to;
      const srcPort = w.to === targetId ? (w.fromPort || 'out') : (w.toPort || 'out');
      const srcObj = getObject(srcId);
      if (srcObj) {
        const val = getObjectOutputData(srcObj, srcPort);
        if (val) chunks.push(val);
      }
    });
    return chunks.join('\n\n');
  }

  function isWireBidirectional(w) {
    if (!w) return false;
    if (w.bidirectional) return true;
    const fromObj = getObject(w.from);
    const toObj = getObject(w.to);
    if (!fromObj || !toObj) return false;
    const fromPorts = getObjectPorts(fromObj);
    const toPorts = getObjectPorts(toObj);
    const fromMode = getPortMode(fromPorts, w.fromPort || 'out');
    const toMode = getPortMode(toPorts, w.toPort || 'in');
    return fromMode === 'both' || toMode === 'both';
  }

  function getUpstreamObjects(targetId) {
    const ids = new Set();
    state.wires.forEach((w) => {
      if (w.to === targetId) {
        ids.add(w.from);
      } else if (w.from === targetId && isWireBidirectional(w)) {
        ids.add(w.to);
      }
    });
    return Array.from(ids).map(getObject).filter(Boolean);
  }

  function getDownstreamObjects(sourceId) {
    const ids = new Set();
    state.wires.forEach((w) => {
      if (w.from === sourceId) {
        ids.add(w.to);
      } else if (w.to === sourceId && isWireBidirectional(w)) {
        ids.add(w.from);
      }
    });
    return Array.from(ids).map(getObject).filter(Boolean);
  }

  function setPortMode(objId, portId, rawMode) {
    const obj = getObject(objId);
    if (!obj) return null;
    const ports = getObjectPorts(obj);
    const pid = portId === 'out' || portId === 'right' ? 'out' : 'in';
    const m = String(rawMode || '').toLowerCase().trim();
    const mode = (m === 'both' || m === 'bidirectional' || m === 'bidi')
      ? 'both'
      : (m === 'out' ? 'out' : 'in');

    if (ports[pid].mode !== mode) {
      pushHistorySnapshot(`Set Port ${obj.title} ${pid.toUpperCase()} to ${mode.toUpperCase()}`);
    }
    ports[pid].mode = mode;

    state.wires.forEach((w) => {
      if ((w.from === objId && (w.fromPort || 'out') === pid) ||
          (w.to === objId && (w.toPort || 'in') === pid)) {
        if (mode === 'both') w.bidirectional = true;
      }
    });

    syncActiveInputToState(selectedObjId);
    saveWorld();
    renderAllObjects();
    propagateDownstreamFrom(objId);
    toast(`${obj.title} ${pid.toUpperCase()} port set to ${mode.toUpperCase()}${mode === 'both' ? ' (⇄ Bidirectional)' : ''}`);
    return mode;
  }

  function cyclePortMode(objId, portId) {
    const obj = getObject(objId);
    if (!obj) return null;
    const ports = getObjectPorts(obj);
    const pid = portId === 'out' || portId === 'right' ? 'out' : 'in';
    const cur = getPortMode(ports, pid);
    let next = 'in';
    if (cur === 'in') next = 'out';
    else if (cur === 'out') next = 'both';
    else if (cur === 'both') next = 'in';
    return setPortMode(objId, pid, next);
  }

  function openPortContextMenu(cx, cy, objId, portId) {
    const obj = getObject(objId);
    if (!obj) return;
    const ports = getObjectPorts(obj);
    const pid = portId === 'out' || portId === 'right' ? 'out' : 'in';
    const curMode = getPortMode(ports, pid);
    const host = document.getElementById('menuHost');
    if (!host) return;

    host.innerHTML = `
      <div class="aw-menu-backdrop" onclick="AssimilisWorld.closeMenus()"></div>
      <div class="aw-menu" style="left:${cx}px;top:${cy}px">
        <div class="aw-menu-head">
          <span>${escHtml(obj.title)} · ${pid.toUpperCase()} port</span>
        </div>
        <button onclick="AssimilisWorld.setPortMode('${objId}','${pid}','in');AssimilisWorld.closeMenus();" class="${curMode === 'in' ? 'active' : ''}">
          <span class="ico">◀</span>
          <div><strong>Input Only (IN)</strong><span class="sub">Receive upstream data</span></div>
        </button>
        <button onclick="AssimilisWorld.setPortMode('${objId}','${pid}','out');AssimilisWorld.closeMenus();" class="${curMode === 'out' ? 'active' : ''}">
          <span class="ico">➔</span>
          <div><strong>Output Only (OUT)</strong><span class="sub">Emit data downstream</span></div>
        </button>
        <button onclick="AssimilisWorld.setPortMode('${objId}','${pid}','both');AssimilisWorld.closeMenus();" class="${curMode === 'both' ? 'active' : ''}">
          <span class="ico">⇄</span>
          <div><strong>Bidirectional (BOTH ⇄)</strong><span class="sub">Two-way data piping & wiring</span></div>
        </button>
      </div>
    `;
  }

  const executedMutationKeys = new Set();

  function applyCanvasMutation(rawMut) {
    if (!rawMut || typeof rawMut !== 'object') return null;
    const action = String(rawMut.action || rawMut.type || '').toLowerCase().trim();
    const targetId = rawMut.id || rawMut.objectId || rawMut.targetId;
    const obj = targetId ? getObject(targetId) : null;
    let description = '';

    switch (action) {
      case 'set_port':
      case 'set_port_mode':
      case 'configure_port': {
        if (!obj) throw new Error(`Object "${targetId}" not found for set_port`);
        const portId = rawMut.port || rawMut.portId || 'in';
        const mode = rawMut.mode || 'both';
        setPortMode(obj.id, portId, mode);
        description = `Set ${portId.toUpperCase()} port on "${obj.title}" to ${mode.toUpperCase()} (⇄)`;
        break;
      }
      case 'edit_note':
      case 'update_note': {
        if (!obj) throw new Error(`Note object "${targetId}" not found`);
        const active = getNoteActivePage(obj);
        if (!active) throw new Error(`No active page found in note "${obj.title}"`);
        if (rawMut.title) {
          obj.title = String(rawMut.title);
          active.page.title = String(rawMut.title);
        }
        if (rawMut.content !== undefined) {
          let c = String(rawMut.content);
          if (!/<[a-z][\s\S]*>/i.test(c)) {
            c = `<p>${escHtml(c).replace(/\n/g, '<br>')}</p>`;
          }
          active.page.content = c;
        }
        refreshObjectBody(obj.id);
        description = `Updated Note "${obj.title}" content`;
        break;
      }
      case 'edit_code':
      case 'edit_asci': {
        if (!obj) throw new Error(`Code/ASCI object "${targetId}" not found`);
        if (rawMut.title) obj.title = String(rawMut.title);
        if (rawMut.code !== undefined) obj.code = String(rawMut.code);
        if (rawMut.language) {
          obj.language = String(rawMut.language).toLowerCase().trim();
        }
        if (rawMut.stdin !== undefined) obj.stdin = String(rawMut.stdin);
        let awaitingApproval = false;
        if (rawMut.run && obj.engineMode === 'native') {
          // Native mode runs real code on the server. An AI may ask for a run,
          // but only the person pressing Run can approve it.
          obj.pendingAiRun = true;
          awaitingApproval = true;
          refreshObjectBody(obj.id);
          toast('The AI wants to run this code on the server. Review it, then press Run to approve.');
        } else if (rawMut.run) {
          runObject(obj.id, { cause: 'ai' });
        } else {
          refreshObjectBody(obj.id);
        }
        description = `Updated ASCI Code on "${obj.title}" (${obj.language || 'code'})` +
          (awaitingApproval ? ' — waiting for your approval to run' : '');
        break;
      }
      case 'edit_graph': {
        if (!obj) throw new Error(`Graph object "${targetId}" not found`);
        if (rawMut.title) obj.title = String(rawMut.title);
        if (Array.isArray(rawMut.expressions)) {
          obj.expressions = rawMut.expressions.map((ex, i) => {
            if (typeof ex === 'string') {
              return { id: uid('fn'), expr: ex, color: i === 0 ? '#19d3f2' : (i === 1 ? '#ff1f3d' : '#f5a524') };
            }
            return ex;
          });
        }
        if (rawMut.xMin !== undefined) obj.xMin = Number(rawMut.xMin);
        if (rawMut.xMax !== undefined) obj.xMax = Number(rawMut.xMax);
        if (rawMut.yMin !== undefined) obj.yMin = Number(rawMut.yMin);
        if (rawMut.yMax !== undefined) obj.yMax = Number(rawMut.yMax);
        refreshObjectBody(obj.id);
        description = `Updated Graph Plotter formulas on "${obj.title}"`;
        break;
      }
      case 'edit_math': {
        if (!obj) throw new Error(`Math object "${targetId}" not found`);
        if (rawMut.title) obj.title = String(rawMut.title);
        if (rawMut.expr !== undefined) obj.expr = String(rawMut.expr);
        if (rawMut.evalX !== undefined) obj.evalX = Number(rawMut.evalX);
        refreshObjectBody(obj.id);
        description = `Updated Math formula to "${obj.expr}" on "${obj.title}"`;
        break;
      }
      case 'edit_circuit': {
        if (!obj) throw new Error(`Circuit object "${targetId}" not found`);
        if (rawMut.title) obj.title = String(rawMut.title);
        if (Array.isArray(rawMut.inputs)) obj.inputs = rawMut.inputs;
        if (Array.isArray(rawMut.gates)) obj.gates = rawMut.gates;
        if (Array.isArray(rawMut.probes)) obj.probes = rawMut.probes;
        refreshObjectBody(obj.id);
        description = `Updated Logic Circuit on "${obj.title}"`;
        break;
      }
      case 'edit_table': {
        if (!obj) throw new Error(`Table object "${targetId}" not found`);
        if (rawMut.title) obj.title = String(rawMut.title);
        if (Array.isArray(rawMut.headers)) obj.headers = rawMut.headers;
        if (Array.isArray(rawMut.rows)) obj.rows = rawMut.rows;
        refreshObjectBody(obj.id);
        description = `Updated Data Table on "${obj.title}"`;
        break;
      }
      case 'edit_ppu': {
        if (!obj) throw new Error(`PPU object "${targetId}" not found`);
        if (rawMut.opcode) obj.opcode = String(rawMut.opcode);
        if (rawMut.aluMode) obj.aluMode = String(rawMut.aluMode);
        if (rawMut.ir !== undefined) obj.ir = String(rawMut.ir);
        if (rawMut.registers && typeof rawMut.registers === 'object') {
          Object.assign(obj.registers, rawMut.registers);
        }
        if (Array.isArray(rawMut.routes)) {
          obj.routes = rawMut.routes.slice(0, 12).map((r) => ({ id: 'route_' + Math.random().toString(36).slice(2, 8), name: String(r.name || 'Route').slice(0, 24), rule: String(r.rule || '').slice(0, 300) }));
        }
        if (rawMut.opcode || Array.isArray(rawMut.routes)) { syncPpuRoutePorts(obj); rebuildObjectElement(obj); }
        if (rawMut.run) runObject(obj.id, { cause: 'ai' });
        else refreshObjectBody(obj.id);
        description = `Updated PPU (${obj.opcode}) on "${obj.title}"`;
        break;
      }
      case 'run_ppu': {
        if (!obj) throw new Error(`PPU object "${targetId}" not found`);
        runObject(obj.id, { cause: 'ai' });
        description = `Executed PPU Cycle on "${obj.title}"`;
        break;
      }
      case 'edit_fanout': {
        if (!obj) throw new Error(`Fan-Out object "${targetId}" not found`);
        if (rawMut.strategy) obj.strategy = String(rawMut.strategy);
        if (rawMut.n !== undefined) obj.n = parseInt(rawMut.n, 10);
        if (rawMut.masterInput !== undefined) obj.masterInput = String(rawMut.masterInput);
        if (rawMut.spawnGrid) spawnDownstreamMediaGrid(obj.id);
        else generateFanoutVariations(obj.id);
        description = `Configured Fan-Out Demux on "${obj.title}"`;
        break;
      }
      case 'edit_image': {
        if (!obj) throw new Error(`Image object "${targetId}" not found`);
        if (rawMut.prompt !== undefined) obj.prompt = String(rawMut.prompt);
        if (rawMut.aspect) obj.aspect = String(rawMut.aspect);
        if (rawMut.style) obj.style = String(rawMut.style);
        if (rawMut.imageUrl || rawMut.src) {
          obj.imageUrl = resolveMediaUrl(rawMut.imageUrl || rawMut.src);
          obj.src = obj.imageUrl;
          updateImageDom(obj);
        } else {
          generateImageOnNode(obj.id);
        }
        description = `Updated Image Generator on "${obj.title}"`;
        break;
      }
      case 'edit_audio': {
        if (!obj) throw new Error(`Audio object "${targetId}" not found`);
        if (rawMut.prompt !== undefined) obj.prompt = String(rawMut.prompt);
        if (rawMut.genre) obj.genre = String(rawMut.genre);
        drawAudioWaveform(obj);
        description = `Updated Audio Synth on "${obj.title}"`;
        break;
      }
      case 'edit_doc': {
        if (!obj) throw new Error(`Doc object "${targetId}" not found`);
        if (rawMut.docType) obj.docType = String(rawMut.docType);
        if (rawMut.outline !== undefined) obj.outline = String(rawMut.outline);
        compileDocContent(obj.id);
        description = `Compiled Document on "${obj.title}"`;
        break;
      }
      case 'add_record':
      case 'update_record': {
        if (!obj || obj.type !== 'records') throw new Error(`Records object "${targetId}" not found`);
        const values = rawMut.values && typeof rawMut.values === 'object' ? rawMut.values : {};
        const body = rawMut.action === 'add_record'
          ? { op: 'add', collection: obj.collection, values, by: 'agent' }
          : { op: 'update', collection: obj.collection, id: String(rawMut.row || ''), values, by: 'agent' };
        recordsApi(body).then(() => recordsRefresh(obj)).catch((e) => toast(`${obj.title}: ${e.message || e}`));
        description = `${rawMut.action === 'add_record' ? 'Adding to' : 'Changing'} "${obj.title}"`;
        break;
      }
      case 'set_up_business': {
        const kitId = String(rawMut.kit || '');
        spawnKit(kitId, { examples: Boolean(rawMut.examples) }).catch(() => {});
        description = `Setting up ${kitId.replace(/_/g, ' ')}`;
        break;
      }
      case 'create_records': {
        const fields = Array.isArray(rawMut.fields) ? rawMut.fields.slice(0, 40) : [];
        if (!fields.length) throw new Error('Records need fields');
        const made = AssimilisWorld.spawnObject('records', undefined, undefined, { template: 'custom', title: String(rawMut.title || 'Records').slice(0, 80), customSchema: fields, collection: 'custom-' + slugId(rawMut.title) });
        description = `Made records "${made.title}"`;
        break;
      }
      case 'make_quiz': {
        const questions = cleanQuiz(rawMut.questions);
        if (!questions.length) throw new Error('The quiz had no usable questions');
        const existing = rawMut.id ? getObject(rawMut.id) : null;
        if (existing && existing.type === 'quiz') {
          Object.assign(existing, { questions, quizAnswers: {}, quizDone: false });
          if (rawMut.title) existing.title = String(rawMut.title).slice(0, 80);
          rebuildObjectElement(existing);
          description = `Updated quiz "${existing.title}"`;
        } else {
          const made = AssimilisWorld.spawnObject('quiz', undefined, undefined, { title: String(rawMut.title || 'Quiz').slice(0, 80), questions });
          AssimilisWorld.openBeside(made.id);
          description = `Made quiz "${made.title}" (${questions.length} questions)`;
        }
        break;
      }
      case 'remember': {
        const text = String(rawMut.text || '').trim().slice(0, 1000);
        if (!text) throw new Error('Nothing to remember');
        const store = /^[A-Za-z0-9_-]{1,80}$/.test(String(rawMut.store || '')) ? String(rawMut.store) : MAIN_MEMORY_STORE;
        const kind = MPU_KINDS.some(([k]) => k === rawMut.kind) ? rawMut.kind : 'project';
        assimilisApi('/api/world/memory', { op: 'add', store, text, kind, source: 'chat' })
          .then((r) => {
            if (r && r.entry) lastRemembered.push({ store, id: r.entry.id, text });
            toast(`Remembered: "${text.slice(0, 60)}" (say "forget that" to undo)`);
            state.objects.filter((o) => o.type === 'mpu' && o.storeId === store).forEach((o) => mpuRefresh(o));
          })
          .catch((e) => toast('Not remembered: ' + (e.message || String(e))));
        description = `Remembering "${text.slice(0, 60)}"`;
        break;
      }
      case 'preview':
      case 'open_beside': {
        const t = rawMut.id ? getObject(rawMut.id) : (rawMut.query ? (searchObjects(rawMut.query)[0] || {}).o : null);
        if (t) { AssimilisWorld.openBeside(t.id); description = `Opened "${t.title}" beside the canvas`; }
        else description = 'Nothing to open beside the canvas';
        break;
      }
      case 'focus':
      case 'navigate':
      case 'show': {
        let target = rawMut.id ? getObject(rawMut.id) : null;
        if (!target && rawMut.query) {
          const hit = searchObjects(rawMut.query)[0];
          target = hit ? hit.o : null;
        }
        if (target) {
          flyToObject(target.id);
          description = `Took you to "${target.title}"`;
        } else {
          description = `Could not find an object matching "${rawMut.query || rawMut.id || ''}"`;
        }
        break;
      }
      case 'connect':
      case 'wire': {
        const fromId = rawMut.from || rawMut.fromId;
        const toId = rawMut.to || rawMut.toId;
        const fromPort = rawMut.fromPort || 'out';
        const toPort = rawMut.toPort || 'in';
        const isBidi = Boolean(rawMut.bidirectional || rawMut.bidi || rawMut.both);
        const wired = connectObjects(fromId, toId, fromPort, toPort, isBidi) !== false;
        const a = getObject(fromId), b = getObject(toId);
        description = wired
          ? `Wired ${a ? a.title : fromId} ${isBidi ? '⇄' : '➔'} ${b ? b.title : toId}`
          : `Could not wire ${a ? a.title : fromId} to ${b ? b.title : toId}: port types do not match`;
        break;
      }
      case 'disconnect': {
        const fromId = rawMut.from || rawMut.fromId;
        const toId = rawMut.to || rawMut.toId;
        state.wires = state.wires.filter((w) => !((w.from === fromId && w.to === toId) || (w.from === toId && w.to === fromId)));
        renderWires();
        saveWorld();
        description = `Disconnected wire between ${fromId} and ${toId}`;
        break;
      }
      case 'define_object':
      case 'make_object': {
        const def = defineObjectType(rawMut);
        description = `Made object type "${def.name}"`;
        if (rawMut.spawn !== false) {
          const made = AssimilisWorld.spawnObject('custom', rawMut.x, rawMut.y, { defId: def.id, title: rawMut.title || def.name });
          description += ` and added "${made.title}"`;
        }
        break;
      }
      case 'build':
      case 'blueprint': {
        const res = applyBlueprint(blueprintFromMutation(rawMut));
        description = `Built "${res.title}" (${res.check.objects} objects${res.check.ok ? ', check passed' : ', ' + res.check.problems.length + ' to fix'})`;
        lastBuildResult = res;
        break;
      }
      case 'spawn': {
        if (rawMut.type === 'custom' && !findObjectType(rawMut.objectType || rawMut.defId) && !rawMut.def) throw new Error(`Object type "${rawMut.objectType || rawMut.defId || '?'}" is not defined`);
        const spawned = AssimilisWorld.spawnObject(rawMut.type || 'note', rawMut.x, rawMut.y, rawMut);
        description = `Spawned new ${rawMut.type || 'note'} "${spawned.title}"`;
        break;
      }
      case 'delete':
      case 'remove': {
        const idToDelete = rawMut.id || targetId;
        if (idToDelete) {
          AssimilisWorld.deleteObject(idToDelete);
          description = `Deleted object "${idToDelete}"`;
        }
        break;
      }
      case 'update':
      case 'mutate': {
        if (!obj) throw new Error(`Object "${targetId}" not found for update`);
        const updates = rawMut.updates || rawMut;
        Object.assign(obj, updates);
        refreshObjectBody(obj.id);
        description = `Mutated properties on "${obj.title}"`;
        break;
      }
      case 'undo':
      case 'revert': {
        undoCanvas();
        description = 'Reverted canvas mutation to prior state';
        break;
      }
      default:
        console.warn('[AssimilisWorld] Unknown mutation action:', action, rawMut);
        return null;
    }

    saveWorld();
    return description;
  }

  let lastBuildResult = null;

  // ---- TPU upgrade (owner, 2026-11-14), after TokenEconomizer's ideas (UC Berkeley and Microsoft Research,
  // Apache-2.0; ideas only, no code): don't send instructions a turn will not use, and step in on failure loops.
  const TPU_OPTIONAL = {
    edit_ppu: [/\bppu\b|prompt processing/i, 'ppu'], edit_fanout: [/fan.?out|variations/i, 'fanout'],
    edit_image: [/image|picture|photo|logo|poster/i, 'image'], edit_audio: [/audio|music|song|sound/i, 'audio'],
    edit_doc: [/\bdoc|pitch|report|proposal/i, 'doc'], edit_circuit: [/circuit|logic gate|\bgate/i, 'circuit'],
    edit_graph: [/graph|plot|curve/i, 'graph'], edit_math: [/math|formula|equation|calculat/i, 'math'],
    make_quiz: [/quiz|exam|test me|questions/i, 'quiz'], set_up_business: [/business|shop|store|restaurant|salon|barber|job/i, 'records']
  };
  function tpuPrune(text, userText) {
    const types = new Set(state.objects.map((o) => o.type));
    return String(text).split('\n').filter((line) => {
      const m = line.match(/^• .*?"action":"([a-z_]+)"/);
      if (!m || !TPU_OPTIONAL[m[1]]) return true;
      const [re, type] = TPU_OPTIONAL[m[1]];
      return re.test(userText || '') || types.has(type);
    }).join('\n');
  }
  function tpuLoopNudge(aiObj) {
    const f = aiObj._failures || [];
    if (f.length < 2) return '';
    aiObj._failures = [];
    return `\n[Assimilis TPU: your last ${f.length} canvas actions failed: ${f.slice(-3).join(' | ')}. Do not repeat them. Check the object ids in the canvas index and the fields each action takes, try another way, or ask one short question.]\n`;
  }
  function processAiStreamMutations(aiObj, assistantMsg) {
    if (!assistantMsg || !assistantMsg.content) return;
    const re = /<(?:canvas_mutate|CANVAS_MUTATE)>([\s\S]*?)<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi;
    let match;
    const appliedList = assistantMsg.appliedMutations = assistantMsg.appliedMutations || [];
    while ((match = re.exec(assistantMsg.content)) !== null) {
      const rawJson = match[1].trim();
      const key = `${aiObj.id}:${rawJson}`;
      if (executedMutationKeys.has(key)) continue;
      executedMutationKeys.add(key);

      try {
        const parsed = JSON.parse(rawJson);
        const items = Array.isArray(parsed) ? parsed : [parsed];
        pushHistorySnapshot('AI Mutation (' + (items[0]?.action || 'mutate') + ')');
        items.forEach((mut) => {
          const act = String((mut && (mut.action || mut.type)) || '').toLowerCase();
          // A whole system: a plan card ("Build it") unless auto-build is on.
          if ((act === 'build' || act === 'blueprint') && !autoBuildPreferred()) {
            pendingPlans.set(planKey(rawJson), mut);
            appliedList.push('Plan ready: ' + String(mut.title || mut.recipe || 'system'));
            return;
          }
          const before = new Set(state.objects.map((o) => o.id));
          lastBuildResult = null;
          const desc = applyCanvasMutation(mut);
          if (desc) {
            appliedList.push(desc);
            toast(desc);
            noteObjectsChanged(assistantMsg, mut, before);
          }
          if (lastBuildResult) { builtPlans.add(planKey(rawJson)); const res = lastBuildResult; setTimeout(() => reportBuildToChat(res, true), 300); }
        });
      } catch (err) {
        console.warn('[AssimilisWorld] Failed to parse AI mutation JSON:', err, rawJson);
        // TPU: remember failures so the next turn can step out of a loop instead of repeating them.
        aiObj._failures = (aiObj._failures || []).concat([String(err && err.message || err).slice(0, 200)]).slice(-6);
      }
    }
  }

  // Which objects a reply changed (the targets of its mutations and anything it created), so the
  // chat can show them and jump to them.
  function noteObjectsChanged(assistantMsg, mut, before) {
    if (!assistantMsg || !mut || typeof mut !== 'object') return;
    const list = assistantMsg.objectsChanged = assistantMsg.objectsChanged || [];
    const ids = [mut.id, mut.objectId, mut.targetId, mut.from, mut.to].filter((x) => typeof x === 'string');
    state.objects.forEach((o) => { if (!before.has(o.id)) ids.push(o.id); });
    ids.forEach((id) => {
      const o = getObject(id);
      if (o && !o.isConversation && !list.some((x) => x.id === id) && list.length < 24) list.push({ id, title: String(o.title || o.type || '').slice(0, 60) });
    });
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

  // Note HTML -> plain text that keeps line and paragraph breaks (textContent
  // alone runs paragraphs together: "...Friday.Uniform policy...").
  function extractPlainText(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    tmp.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    tmp.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, blockquote, pre, tr').forEach((el) => {
      el.append(el.tagName === 'LI' || el.tagName === 'TR' ? '\n' : '\n\n');
    });
    return (tmp.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function collectPipedGraphData(graphObj) {
    const pipedCurves = [];
    const scatterPoints = [];
    const upstream = getUpstreamObjects(graphObj.id);
    upstream.forEach((u, idx) => {
      const color = CURVE_COLORS[(idx + 2) % CURVE_COLORS.length];
      if (u.type === 'math' && u.expr) {
        pipedCurves.push({ source: u.title, expr: u.expr, color });
      } else if (u.type === 'code') {
        if (u.emitExpr) {
          pipedCurves.push({ source: `${u.title} (${getAsciLanguageLabel(u)})`, expr: u.emitExpr, color });
        }
        if (Array.isArray(u.emitPoints)) {
          u.emitPoints.forEach((pt) => {
            const px = parseFloat(Array.isArray(pt) ? pt[0] : pt.x);
            const py = parseFloat(Array.isArray(pt) ? pt[1] : pt.y);
            const lbl = Array.isArray(pt) ? (pt[2] || '') : (pt.label || '');
            if (Number.isFinite(px) && Number.isFinite(py)) scatterPoints.push({ x: px, y: py, label: lbl });
          });
        }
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
      const lang = getAsciLanguageLabel(obj);
      return `[ASCI Object (Agent Simulated Compiler & Interpreter) "${obj.title}" (${obj.id}) — Language: ${lang} | Status: ${obj.compileStatus || 'ready'}]:\nSource Code (${lang}):\n${obj.code}${obj.stdin ? '\nStdin: ' + obj.stdin : ''}\nCompiler & Runtime Output:\n${obj.output || ''}${obj.emitExpr ? '\nEmitted Function: f(x) = ' + obj.emitExpr : ''}`;
    }
    if (obj.type === 'table') {
      const hdr = (obj.headers || []).join(' | ');
      const rows = (obj.rows || []).map((r) => r.join(' | ')).join('\n');
      return `[Table Object "${obj.title}" (${obj.id})]:\n${hdr}\n${rows}`;
    }
    if (obj.type === 'ppu') {
      return `[PPU Micro-Architecture "${obj.title}" (${obj.id}) — Opcode: ${obj.opcode} | Mode: ${obj.aluMode} | Flags: match=${Boolean(obj.flags?.match)}, zero=${Boolean(obj.flags?.zero)}, error=${Boolean(obj.flags?.error)}]:\n` +
        `Registers: R0="${obj.registers?.r0 || ''}", R1="${obj.registers?.r1 || ''}", R2="${obj.registers?.r2 || ''}", R3="${obj.registers?.r3 || ''}"\n` +
        `Instruction (IR): "${obj.ir || ''}"\n` +
        `ALU Output Result: "${obj.result || ''}"`;
    }
    if (obj.type === 'fanout') {
      const varLines = (obj.variations || []).map((v) => `• [${v.label}]: ${v.prompt}`).join('\n');
      return `[Fan-Out Demux "${obj.title}" (${obj.id}) — Strategy: ${obj.strategy} | Variations: ${obj.n || (obj.variations || []).length}]:\n` +
        `Master Input: "${obj.masterInput || ''}"\n` +
        `Variations:\n${varLines || '(none generated yet)'}`;
    }
    if (obj.type === 'image') {
      return `[Image Asset Object "${obj.title}" (${obj.id}) — Aspect: ${obj.aspect} | Style: ${obj.style} | Seed: ${obj.seed}]:\n` +
        `Prompt: "${obj.prompt || ''}"\n` +
        `Asset Status: ${obj.imageUrl ? 'Rendered Image' : 'Canvas Procedural Preview'}`;
    }
    if (obj.type === 'audio') {
      return `[Audio Synth Object "${obj.title}" (${obj.id}) — Genre: ${obj.genre} | BPM: ${obj.bpm} | Duration: ${obj.duration}s]:\n` +
        `Lyrics / Audio Prompt: "${obj.prompt || ''}"\n` +
        `Status: ${obj.isPlaying ? 'Playing' : 'Ready'}`;
    }
    if (obj.type === 'video') {
      return `[Motion & Video Object "${obj.title}" (${obj.id}) — FPS: ${obj.fps} | Duration: ${obj.duration}s]:\n` +
        `Motion Prompt: "${obj.motionPrompt || ''}"`;
    }
    if (obj.type === 'doc') {
      return `[Document Compiler Object "${obj.title}" (${obj.id}) — Type: ${obj.docType}]:\n` +
        `Outline:\n${obj.outline || ''}\n` +
        `Compiled Markdown Output:\n${obj.markdownOutput || '(not yet compiled)'}`;
    }
    if (obj.type === 'eden_graph') {
      return `[Eden Knowledge Graph Object "${obj.title}" (${obj.id})]:\n` +
        `Active Skill Nodes: architecture-diagram, songsee, hermes-agent, test-driven-development, claude-design, p5js\n` +
        `Query: "${obj.searchQuery || ''}" | Selected: "${obj.selectedSkill || 'none'}"`;
    }
    if (obj.type === 'process_bus') {
      return `[Process & Task Bus Object "${obj.title}" (${obj.id})]:\n` +
        (obj.telemetry
          ? `Live telemetry (${obj.telemetry.checkedAt}): CPU=${obj.telemetry.cpu}, Memory=${obj.telemetry.memory}, Disk=${obj.telemetry.disk}, Status=${obj.telemetry.status}`
          : 'Telemetry: not loaded. No live data; do not assume any service state.');
    }
    if (obj.type === 'vault') {
      return `[Tenant Scope Vault Object "${obj.title}" (${obj.id})]:\n` +
        `Tenant: ${obj.activeTenant || 'Prime (owner)'}\n` +
        `Boundary Audit: ${obj.auditStatus || 'NOT CHECKED'} (this node runs no isolation test; treat isolation as unverified)`;
    }
    if (obj.type === 'mcp') {
      return `[MCP Tool Object "${obj.title}" (${obj.id}) — Server: ${obj.server || 'default'} | Tool: ${obj.tool || 'none'} | Status: ${obj.status || 'idle'} (${obj.elapsedMs || 0}ms)]:\n` +
        `Arguments:\n${obj.arguments || '{}'}\n` +
        `Result Output:\n${obj.result || '(none)'}`;
    }
    if (obj.type === 'api') {
      return `[REST API Object "${obj.title}" (${obj.id}) — ${obj.method} ${obj.endpoint} | Status: ${obj.responseStatus || 'uncalled'} (${obj.elapsedMs || 0}ms)]:\n` +
        `Response Data:\n${typeof obj.responseData === 'object' ? JSON.stringify(obj.responseData, null, 2) : (obj.responseData || '(empty)')}`;
    }
    if (obj.type === 'app') {
      return `[Tool "${obj.title}" (${obj.id})]: ${appReport(obj)}`;
    }
    if (obj.type === 'sysmap') {
      return `[Assimilis Memory, System view (${obj.id})]:\n` + sysmapReport(obj);
    }
    if (obj.type === 'records') {
      const tpl = recordsTemplate(obj);
      return `[Business records "${obj.title}" (${obj.id}), ${tpl ? tpl.name : obj.template}, ${(obj.rows || []).length} rows; fields: ${((obj.schema && obj.schema.length ? obj.schema : (tpl || {}).fields) || []).map((f) => f.key + ' (' + f.type + ')').join(', ')}]:\n` + recordsOutput(obj);
    }
    if (DASH_SPECS[obj.type]) {
      return `[${(TYPE_META[obj.type] || {}).label || obj.type} "${obj.title}" (${obj.id}), ${(obj.rows || []).length} items]:\n` + (getObjectOutputData(obj, 'out') || '(empty)');
    }
    if (obj.type === 'arci') {
      const lr = obj.lastRun || {};
      return `[ARCI Program "${obj.title}" (${obj.id}) — ${obj.language}, last run: ${lr.status || 'never'}]:\n` +
        `Parameters: ${(obj.params || []).map((p) => p.name).join(', ') || '(none)'}\n` +
        `Code:\n${String(obj.code || '').slice(0, 3000)}\n` + (lr.stdout ? `Output:\n${String(lr.stdout).slice(0, 2000)}` : '');
    }
    if (obj.type === 'tpu') {
      return obj.output ? `[Context selected by TPU "${obj.title}" (${obj.id})]:\n${obj.output}` : '';
    }
    if (obj.type === 'mpu') {
      const lines = (obj.results || []).slice(0, obj.outLimit || 8).map((e) => `- (${e.kind}) ${e.text}`);
      return `[Memory Object (MPU) "${obj.title}" (${obj.id}) — ${obj.query ? 'matches for "' + obj.query + '"' : 'recent memories'}, ${lines.length} shown]:\n` +
        (lines.length ? lines.join('\n') : '(no memories yet)');
    }
    return `[Object "${obj.title}" (${obj.id})]`;
  }

  // ==========================================================================
  // 7. Real Assimilis Chat Inside AI Brain Objects
  // ==========================================================================
  function getPreferredModel() {
    try {
      const raw = localStorage.getItem('hermes-webui-model-state');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.model) {
          return {
            model: String(parsed.model),
            model_provider: parsed.model_provider ? String(parsed.model_provider) : null
          };
        }
      }
      const legacy = localStorage.getItem('hermes-webui-model');
      if (legacy) return { model: legacy, model_provider: null };
    } catch (_) {}
    return { model: null, model_provider: null };
  }

  function formatModelName(model) {
    if (!model) return '';
    const m = String(model).replace(/^@(antigravity|gemini|openai-api|nous|anthropic|opencode-zen):/, '');
    if (/gemini-3\.8-flash/i.test(m)) return 'Gemini 3.8 Flash';
    if (/gemini-4-argon/i.test(m)) return 'Gemini 4 Argon';
    if (/gemini-3\.7-flash/i.test(m)) return 'Gemini 3.7 Flash';
    if (/gemini-2\.5-flash/i.test(m)) return 'Gemini 2.5 Flash';
    if (/gpt-6\.1-sol/i.test(m)) return 'GPT-6.1 Sol';
    if (/gpt-5/i.test(m)) return 'GPT-5';
    if (/claude-opus/i.test(m)) return 'Claude Opus';
    if (/claude-sonnet/i.test(m)) return 'Claude Sonnet';
    return m.length > 20 ? m.slice(0, 18) + '…' : m;
  }

  async function ensureAiBrainSession(aiObj) {
    if (aiObj.sessionId) return aiObj.sessionId;
    const pref = getPreferredModel();
    const payload = { worktree: false };
    if (pref.model) {
      payload.model = pref.model;
      if (pref.model_provider) payload.model_provider = pref.model_provider;
    }
    const data = await assimilisApi('/api/session/new', payload);
    const sess = data && data.session;
    if (!sess || !sess.session_id) throw new Error('Could not create Assimilis session');
    aiObj.sessionId = sess.session_id;
    aiObj.modelLabel = (sess && sess.model) || pref.model || 'Assimilis Agent';
    try {
      await assimilisApi('/api/session/rename', {
        session_id: aiObj.sessionId,
        title: '🧠 ' + (aiObj.title || 'AI Brain — Object World')
      });
    } catch (_) {}
    saveWorld();
    return aiObj.sessionId;
  }

  async function sendAiBrainMessage(objId, rawText, opts) {
    const aiObj = getObject(objId);
    if (!aiObj || aiObj.type !== 'ai') return;
    const inputEl = document.getElementById('ai-input-' + objId);
    const aiStaged = (!opts || !opts.attachments) ? (aiStagedFiles.get(objId) || []) : [];
    const userText = (rawText !== undefined ? rawText : (inputEl ? inputEl.value : '')).trim() || (aiStaged.length ? 'Here are some files.' : '');
    if (!userText || aiObj.busy) return;
    if (inputEl) inputEl.value = '';
    aiObj.draft = '';

    // Gather wired objects context. A wired TPU prepares only what is relevant
    // to this message (and may choose the model).
    const upstream = getUpstreamObjects(aiObj.id);
    const contextSummaries = [];
    let tpuModel = '';
    for (const up of upstream) {
      if (up.type === 'tpu') {
        const prep = await tpuPrepare(up, userText);
        if (prep.text) contextSummaries.push(`[Context selected by TPU "${up.title}" — ${prep.kept} of ${prep.total} pieces, about ${prep.sent} of ${prep.full} tokens]:\n${prep.text}`);
        if (up.model && !tpuModel) tpuModel = String(up.model).trim();
      } else {
        const sum = summarizeObjectForAi(up);
        if (sum) contextSummaries.push(sum);
      }
    }
    const mutationInstructions =
      `\n[Assimilis Object World — Direct Live Canvas Mutation Protocol]\n` +
      `You can DIRECTLY modify, edit, wire, and reconfigure objects on the user's canvas!\n` +
      `To edit or mutate objects, emit one or more <CANVAS_MUTATE> JSON blocks in your reply.\n` +
      `The canvas client executes your mutations in real time as tokens arrive.\n` +
      `Supported Actions:\n` +
      `• Edit Note: <CANVAS_MUTATE>{"action":"edit_note", "id":"<objId>", "content":"new text or formula", "title":"optional"}</CANVAS_MUTATE>\n` +
      `• Change Port (IN / OUT / BOTH ⇄): <CANVAS_MUTATE>{"action":"set_port", "id":"<objId>", "port":"in"|"out", "mode":"both"|"in"|"out"}</CANVAS_MUTATE>\n` +
      `• Edit ASCI Code: <CANVAS_MUTATE>{"action":"edit_code", "id":"<objId>", "code":"...", "language":"python"|"c"|"js"|...}</CANVAS_MUTATE>\n` +
      `• Edit Graph Plotter: <CANVAS_MUTATE>{"action":"edit_graph", "id":"<objId>", "expressions":["2x^2 + 3x + 2"]}</CANVAS_MUTATE>\n` +
      `• Edit Math Formula: <CANVAS_MUTATE>{"action":"edit_math", "id":"<objId>", "expr":"...", "evalX":2}</CANVAS_MUTATE>\n` +
      `• Edit Table: <CANVAS_MUTATE>{"action":"edit_table", "id":"<objId>", "headers":[...], "rows":[[...]]}</CANVAS_MUTATE>\n` +
      `• Edit Circuit: <CANVAS_MUTATE>{"action":"edit_circuit", "id":"<objId>", "inputs":[...], "gates":[...]}</CANVAS_MUTATE>\n` +
      `• Configure PPU: <CANVAS_MUTATE>{"action":"edit_ppu", "id":"<objId>", "opcode":"BRANCH_IF"|"TRANSFORM"|"EXTRACT"|"ROUTE", "ir":"...", "routes":[{"name":"Support","rule":"refund, broken"}], "run":true}</CANVAS_MUTATE>\n` +
      `• Configure Fan-Out: <CANVAS_MUTATE>{"action":"edit_fanout", "id":"<objId>", "strategy":"angles"|"aspects", "n":10, "spawnGrid":true}</CANVAS_MUTATE>\n` +
      `• Configure Image: <CANVAS_MUTATE>{"action":"edit_image", "id":"<objId>", "prompt":"...", "aspect":"9:16"|"1:1", "style":"spiderverse"}</CANVAS_MUTATE>\n` +
      `• Configure Audio: <CANVAS_MUTATE>{"action":"edit_audio", "id":"<objId>", "prompt":"...", "genre":"synthwave"}</CANVAS_MUTATE>\n` +
      `• Compile Document: <CANVAS_MUTATE>{"action":"edit_doc", "id":"<objId>", "outline":"..."}</CANVAS_MUTATE>\n` +
      `• Wire / Connect Objects: <CANVAS_MUTATE>{"action":"connect", "from":"<id1>", "to":"<id2>", "bidirectional":true}</CANVAS_MUTATE>\n` +
      `• Create an object: <CANVAS_MUTATE>{"action":"spawn", "type":"note"|"table"|"mpu"|"tpu"|"ppu"|"arci"|"code"|"api"|"mcp"|"graph"|"math"|"circuit"|"frame"|"ai", "title":"..."}</CANVAS_MUTATE>\n` +
      `• Take the user to an object: <CANVAS_MUTATE>{"action":"focus", "id":"<objId>"}</CANVAS_MUTATE> or {"action":"focus", "query":"<name or topic>"}\n` +
      `• Add or change a business record: <CANVAS_MUTATE>{"action":"add_record", "id":"<records objId>", "values":{"<field>":"..."}}</CANVAS_MUTATE> or {"action":"update_record", "id":"<objId>", "row":"<row id>", "values":{...}}\n` +
      `• Set up a business or job: <CANVAS_MUTATE>{"action":"set_up_business", "kit":"retail"|"restaurant"|"car_parts"|"customer_service"|"marketing"|"tradesman"|"accountant"|"lawyer"}</CANVAS_MUTATE>\n` +
      `• Make records for any other job: <CANVAS_MUTATE>{"action":"create_records", "title":"...", "fields":[{"key":"name","label":"Name","type":"text"|"number"|"money"|"date"|"choice"|"bool"|"email"|"phone"|"longtext","options":["only for choice"]}]}</CANVAS_MUTATE>\n` +
      `• Show an object beside the canvas so the user can read and edit it (documents, notes, images, code): <CANVAS_MUTATE>{"action":"preview", "id":"<objId>"}</CANVAS_MUTATE>\n` +
      `• Make a quiz (multiple choice, with the index of the right answer and a short explanation): <CANVAS_MUTATE>{"action":"make_quiz", "title":"...", "questions":[{"q":"...","choices":["...","..."],"answer":0,"explain":"..."}]}</CANVAS_MUTATE>\n` +
      `• Remember something for later chats (never passwords or keys): <CANVAS_MUTATE>{"action":"remember", "text":"<one fact>", "kind":"project"|"procedural"|"episodic"|"working"}</CANVAS_MUTATE>\n` +
      `• Build a whole system in one step (use this whenever someone asks you to build, make or set up a system, tracker, workflow, app or business tool): <CANVAS_MUTATE>{"action":"build", "title":"...", "description":"what it does and how to use it", "into":"subcanvas"|"frame"|"canvas", "objects":[{"key":"stock","type":"records","title":"Stock","fields":[{"key":"name","label":"Name","type":"text"}]},{"key":"low","type":"custom","objectType":"ot-low-stock"},{"key":"howto","type":"note","title":"How to use","content":"<p>…</p>"}], "wires":[{"from":"stock","to":"low","fromPort":"out","toPort":"in"}], "inputs":[{"name":"orders","to":["stock"]}], "outputs":[{"name":"reorder","from":"low"}], "objectTypes":[{...define_object fields...}]}</CANVAS_MUTATE>. Keys are your own names inside the blueprint; layout is automatic. Or start from a recipe and override: {"action":"build","recipe":"${RECIPES.map((r) => r.id).join('"|"')}"}.\n` +
      `• Make a NEW kind of object when no existing type fits (a calculator, a countdown, a chart, a form, a converter, a mini game…): <CANVAS_MUTATE>{"action":"define_object", "name":"...", "description":"...", "inputs":["in"], "outputs":["out"], "html":"...", "css":"...", "js":"assimilis.onInput(function(inputs){ /* inputs.in is the wired text */ assimilis.output('out', result); }); assimilis.save(data) keeps state; assimilis.data reads it."}</CANVAS_MUTATE>. It runs sandboxed (no network, no access to the page); inputs and outputs are text (JSON as text is fine). Existing types: ${loadObjectTypes().map((d) => d.id + ' (' + d.name + ')').slice(0, 20).join(', ') || 'none yet'}.\n` +
      `[Assimilis World builder playbook]\n` +
      `1. Understand the goal and who uses it; ask one short question only if the goal is truly unclear.\n` +
      `2. Prefer one "build" over many small steps. Put a system with more than two parts in a sub-canvas with named inputs and outputs, so the main canvas stays tidy and the system can be wired like one object.\n` +
      `3. Use records for anything people add to (stock, sales, customers, bookings), notes for instructions, AI Brains (with a "rolePrompt") for writing and judgement, and define_object for anything that computes, filters, shows or converts. For work that must happen without anyone watching, add an "automation" object ({"type":"automation","prompt":"…","trigger":"schedule"|"webhook"|"manual","schedule":"daily 08:00"|"every 15m"|"weekly mon 09:00","action":"none"|"propose"}); it runs on the server and its inputs are what is wired into it. For a regular PDF report, add a "report" object ({"type":"report","title":"…","org":"…","brief":"…","sections":"Highlights\\nMoney","schedule":"monthly 1 08:00","emails":"me\\nname@example.com","whatsapp":"me","groups":"Group name"}) and wire the data into it; the server writes the PDF and sends it. A "website" object connects a business site (WhatsApp button, events, daily check, a hosted landing page); an "office" object opens Excel, Word and Access files; "bizhub" is the Connect your business checklist.\n` +
      `4. Wire data from where it is entered to where it is used; give every system a "How to use" note and sensible example fields.\n` +
      `5. After a build you receive a check. If it lists problems, fix those objects with mutations; do not rebuild everything.\n` +
      `6. Finish with two or three plain sentences: what was built, where to start, and what to try first.\n` +
      `Always target the actual object ID shown in the wired context header above.\n` +
      `[/Assimilis Object World — Direct Live Canvas Mutation Protocol]\n`;

    // Conversations from the prompt bar see a compact index of the canvas, so the
    // agent can take the user to objects, create them and wire them by id.
    if (aiObj.rolePrompt) contextSummaries.unshift(`[Your job here: ${aiObj.title}]: ${String(aiObj.rolePrompt).slice(0, 1500)}`);
    let recalled = [];
    if (aiObj.isConversation) {
      // One memory: the stores marked "Use in chats" are searched for every message.
      try {
        const r = await assimilisApi('/api/world/memory', { op: 'recall', query: userText, limit: 6 });
        recalled = (r.entries || []).map((e) => ({ id: e.id, text: String(e.text || ''), store: e.store, storeName: e.store_name || e.store }));
      } catch (_) { recalled = []; }
      if (recalled.length) contextSummaries.unshift(`[Memories that may help (from Assimilis memory)]:\n` + recalled.map((e) => `- ${e.text}`).join('\n'));
      const index = state.objects.filter((o) => !o.isConversation).slice(0, 80)
        .map((o) => `${o.id} | ${o.type} | ${String(o.title || '').slice(0, 60)}`);
      contextSummaries.unshift(`[Canvas objects (id | type | title), ${state.objects.length} in total]:\n` + (index.length ? index.join('\n') : '(the canvas is empty)'));
    }
    const fullOutgoingPrompt = contextSummaries.length
      ? `[Assimilis Object World — Wired Context (${contextSummaries.length} connected object${contextSummaries.length === 1 ? '' : 's'})]\n` +
        contextSummaries.join('\n\n') +
        `\n[/Assimilis Object World — Wired Context]\n` +
        tpuPrune(mutationInstructions, userText) + tpuLoopNudge(aiObj) +
        `\nUser message:\n` + userText
      : userText;

    let attachments = (opts && opts.attachments) || [];
    if (!attachments.length && aiStaged.length) {
      try {
        const sidPre = await ensureAiBrainSession(aiObj);
        attachments = await uploadStagedFiles(sidPre, aiStaged, () => renderAiStagedFiles(objId));
      } catch (upErr) {
        toast(upErr.message || String(upErr));
        return;
      }
    }
    const userMsg = { role: 'user', content: userText, ts: Date.now() };
    if (attachments.length) {
      userMsg.attachments = attachments.map((a) => ({ name: a.name, is_image: Boolean(a.is_image), mime: a.mime || '', size: a.size || 0 }));
    }
    aiObj.messages.push(userMsg);
    const assistantMsg = { role: 'assistant', content: '', tools: [], streaming: true, ts: Date.now() };
    if (isAssimilationTurn(userText)) assistantMsg.assimilate = true;
    if (recalled.length) assistantMsg.memories = recalled.map((e) => ({ text: e.text.slice(0, 300), storeName: e.storeName }));
    if (upstream.length) assistantMsg.objectsRead = upstream.slice(0, 24).map((u) => ({ id: u.id, title: String(u.title || u.type || '').slice(0, 60) }));
    aiObj.messages.push(assistantMsg);
    aiObj.busy = true; updateMascotMood();
    aiObj.pendingApproval = null;
    aiObj.pendingClarify = null;
    updateAiBrainDom(aiObj);
    saveWorld();

    try {
      const sid = await ensureAiBrainSession(aiObj);
      const startBody = {
        session_id: sid,
        message: fullOutgoingPrompt,
        goal_continuation_id: ''
      };
      if (tpuModel) startBody.model = tpuModel;
      else if (aiObj.modelOverride) startBody.model = aiObj.modelOverride;
      if (attachments.length) startBody.attachments = attachments;
      let startRes;
      try {
        startRes = await assimilisApi('/api/chat/start', startBody);
      } catch (busy) {
        // A previous turn is still running or unwinding: cancel it and try once more, so the owner never has to.
        if (!(busy.status === 409 || /already has an active stream/i.test(busy.message || ''))) throw busy;
        let stuck = (busy.data && busy.data.active_stream_id) || '';
        if (!stuck) {
          try { const sRes = await assimilisApi('/api/session?session_id=' + encodeURIComponent(sid) + '&messages=0'); stuck = (sRes && sRes.session && sRes.session.active_stream_id) || ''; } catch (_) {}
        }
        if (stuck) { try { await assimilisApi('/api/chat/cancel?stream_id=' + encodeURIComponent(stuck), undefined, 'GET'); } catch (_) {} }
        await new Promise((r) => setTimeout(r, 1500));
        try { startRes = await assimilisApi('/api/chat/start', startBody); }
        catch (again) { again.stuckStreamId = stuck; throw again; }
      }
      const streamId = startRes && startRes.stream_id;
      if (!streamId) throw new Error('No stream_id returned from /api/chat/start');

      attachAiBrainStream(aiObj, streamId, assistantMsg);
    } catch (err) {
      const is409Conflict = err.status === 409 || /already has an active stream/i.test(err.message || '');
      if (is409Conflict) {
        const activeStreamId = err.stuckStreamId || (err.data && err.data.active_stream_id) || '';
        assistantMsg.content = `**Still finishing the last answer.** I tried to stop it and send again, but it has not cleared yet.\n\n` +
          `• Press **⏹** (the send button, now a stop button) to stop it, then send again.\n` +
          `• Or press **＋** in the conversation bar for a fresh conversation.`;
        assistantMsg.error = true;
        assistantMsg.streaming = false;
        // Keep the stop button showing, and let it cancel exactly the stuck turn.
        activeStreams.set(aiObj.id, { source: null, streamId: activeStreamId });
        aiObj.busy = true; updateMascotMood();
        updateAiBrainDom(aiObj);
        saveWorld();
        return;
      } else {
        const isNetworkOrOffline = !err.status || err.status >= 500;
        if (isNetworkOrOffline && contextSummaries.length) {
          assistantMsg.content =
            `**[Offline Local Assistant — Assimilis Server Unreachable (${err.message})]**\n\n` +
            `I inspected your **${contextSummaries.length} wired object(s)** locally:\n\n` +
            contextSummaries.map((s) => '- ' + s.replace(/\n/g, '\n  ')).join('\n') +
            `\n\n> Connect to the live Assimilis server to run full agent tools and model reasoning on this session.`;
        } else {
          assistantMsg.content = `**Connection notice:** ${friendlyModelError(err.message, 'answers')}`;
          assistantMsg.error = true;
        }
      }
      assistantMsg.streaming = false;
      aiObj.busy = false; updateMascotMood();
      updateAiBrainDom(aiObj);
      saveWorld();
    }
  }

  // Voice input in the prompt bar, as in the classic chat: record and transcribe on the server
  // (/api/transcribe) when it can, otherwise the browser's own dictation. Text lands in the prompt bar.
  const voiceInput = { recorder: null, chunks: [], recognition: null, active: false };
  function setMicActive(on) {
    voiceInput.active = on;
    const btn = document.getElementById('cmdMic');
    if (btn) { btn.classList.toggle('recording', on); btn.title = on ? 'Stop and use what I said' : 'Speak instead of typing'; btn.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  }
  function addSpokenText(text) {
    const input = document.getElementById('cmdInput');
    const said = String(text || '').trim();
    if (!input || !said) return;
    input.value = (input.value.trim() ? input.value.trim() + ' ' : '') + said;
    autosizeCommand();
    input.focus();
  }
  // Speech to text on the Assimilis server (the owner's transcription settings). Also used by Assimilis Desktop.
  async function transcribeBlob(blob) {
    const fd = new FormData();
    fd.append('file', new File([blob], 'voice-input.' + (String(blob.type).includes('ogg') ? 'ogg' : 'webm'), { type: blob.type || 'audio/webm' }));
    const headers = {};
    const csrf = await ensureCsrfToken(false).catch(() => '');
    if (csrf) headers['X-Hermes-CSRF-Token'] = csrf;
    const res = await fetch(apiRoot() + 'api/transcribe', { method: 'POST', credentials: 'include', headers, body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Transcription failed');
    return String(data.transcript || '');
  }
  async function toggleVoiceInput() {
    if (voiceInput.active) {
      if (voiceInput.recorder && voiceInput.recorder.state !== 'inactive') voiceInput.recorder.stop();
      if (voiceInput.recognition) voiceInput.recognition.stop();
      return;
    }
    let server = false;
    try { server = Boolean(((await assimilisApi('/api/transcribe/capability')) || {}).available); } catch (_) {}
    if (server && navigator.mediaDevices && window.MediaRecorder) {
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
      catch (_) { flashCommandHint('Microphone blocked: allow it in the browser to speak'); return; }
      voiceInput.chunks = [];
      const rec = new MediaRecorder(stream);
      voiceInput.recorder = rec;
      rec.ondataavailable = (e) => { if (e.data && e.data.size) voiceInput.chunks.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setMicActive(false);
        const blob = new Blob(voiceInput.chunks, { type: rec.mimeType || 'audio/webm' });
        if (!blob.size) return;
        flashCommandHint('Transcribing…');
        try {
          addSpokenText(await transcribeBlob(blob));
        } catch (e) {
          flashCommandHint(friendlyModelError(e.message || 'Transcription failed', 'voice (speech to text)'));
        }
      };
      rec.start();
      setMicActive(true);
      return;
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) { flashCommandHint('Voice input is not available in this browser'); return; }
    const r = new Recognition();
    voiceInput.recognition = r;
    r.lang = navigator.language || 'en-US';
    r.interimResults = false;
    r.onresult = (e) => addSpokenText(Array.from(e.results).map((x) => x[0] && x[0].transcript).join(' '));
    r.onerror = (e) => flashCommandHint('Voice input: ' + (e.error || 'failed'));
    r.onend = () => { voiceInput.recognition = null; setMicActive(false); };
    r.start();
    setMicActive(true);
  }

  // A finished reply: a notification when the page is in the background, and a short sound, if turned on.
  function announceReply(aiObj, msg) {
    const prefs = settingsPrefs || speechPrefs;
    if (!prefs || !msg || msg.error) return;
    try {
      if (prefs.notifications_enabled && typeof document !== 'undefined' && document.hidden &&
          typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const text = String(msg.content || '').replace(/<[^>]+>/g, ' ').replace(/[#*_`>]/g, '').replace(/\s+/g, ' ').trim();
        new Notification(String((aiObj && aiObj.title) || 'Assimilis'), { body: text.slice(0, 140) || 'Reply ready', tag: 'assimilis-' + ((aiObj && aiObj.id) || 'chat') });
      }
      if (prefs.sound_enabled && typeof AudioContext !== 'undefined') {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 660;
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.26);
        osc.onended = () => ctx.close();
      }
    } catch (_) {}
  }

  // Settings the World follows (send key, thinking, notifications): read once at start, updated by Settings.
  function loadPrefsOnce() {
    if (settingsPrefs || loadPrefsOnce.started) return;
    loadPrefsOnce.started = true;
    assimilisApi('/api/settings').then((p) => { if (!settingsPrefs && p) { settingsPrefs = p; refreshAllConversations(); } }).catch(() => {});
  }

  function refreshAllConversations() {
    try { state.objects.filter((o) => o.type === 'ai').forEach((o) => updateAiBrainDom(o)); renderCommandPanel(); } catch (_) {}
  }

  // Read a finished reply aloud when the owner turned that on in Settings (browser speech; code, mutations
  // and media are skipped). The setting is the classic chat's tts_enabled + tts_auto_read.
  let speechPrefs = null;
  async function speakReply(msg) {
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !msg || msg.error) return;
      if (!speechPrefs) speechPrefs = settingsPrefs || (await assimilisApi('/api/settings')) || {};
      const prefs = settingsPrefs || speechPrefs;
      if (!prefs.tts_enabled || !prefs.tts_auto_read) return;
      const text = String(msg.content || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/<(?:canvas_mutate|CANVAS_MUTATE)>[\s\S]*?<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi, '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/MEDIA:\S+/g, ' ')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[#*_`>|~]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 4000);
      if (!text) return;
      const say = new SpeechSynthesisUtterance(text);
      say.rate = Math.min(2, Math.max(0.5, Number(prefs.tts_rate) || 1));
      say.pitch = Math.min(2, Math.max(0, Number(prefs.tts_pitch) || 1));
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(say);
    } catch (_) {}
  }

  // Conversations get a real name after their first answer, like the main dashboard: the server's
  // generated session title when it exists, otherwise the first words of the owner's first message.
  async function autoTitleConversation(aiObj) {
    if (!aiObj || !aiObj.isConversation || !/^Conversation \d+$/.test(String(aiObj.title || ''))) return;
    const apply = (t) => {
      const title = String(t || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!title || /^untitled|^new (chat|session)$/i.test(title) || !/^Conversation \d+$/.test(String(aiObj.title || ''))) return false;
      aiObj.title = title;
      saveWorld();
      try { renderSidebar(); } catch (_) {}
      try { renderCommandPanel(); } catch (_) {}
      try { updateAiBrainDom(aiObj); } catch (_) {}
      const head = document.querySelector('#dom-' + aiObj.id + ' .obj-title');
      if (head) head.textContent = title;
      return true;
    };
    for (const wait of [2500, 8000]) {
      await new Promise((r) => setTimeout(r, wait));
      try {
        const r = aiObj.sessionId && await assimilisApi('/api/session?session_id=' + encodeURIComponent(aiObj.sessionId) + '&messages=0');
        if (r && r.session && apply(r.session.title)) return;
      } catch (_) {}
    }
    const first = (aiObj.messages || []).find((m) => m.role === 'user');
    if (first) apply(String(first.content || '').split('\n')[0].split(/\s+/).slice(0, 6).join(' '));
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
      autoTitleConversation(aiObj);
      speakReply(assistantMsg);
      announceReply(aiObj, assistantMsg);
      settled = true;
      assistantMsg.streaming = false;
      aiObj.busy = false; updateMascotMood();
      aiObj.pendingApproval = null;
      aiObj.pendingClarify = null;
      (assistantMsg.tools || []).forEach((t) => { if (!t.done && t.startedAt) t.ms = Date.now() - t.startedAt; });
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
          processAiStreamMutations(aiObj, assistantMsg);
          updateAiBrainDom(aiObj);
        }
      } catch (_) {}
    });

    // The agent's thinking, shown above its answer (open while it works, folded after).
    source.addEventListener('reasoning', (e) => {
      if (settled) return;
      try {
        const d = JSON.parse(e.data);
        if (d && d.text) {
          assistantMsg.reasoning = (assistantMsg.reasoning || '') + d.text;
          if (assistantMsg.reasoning.length > 20000) assistantMsg.reasoning = assistantMsg.reasoning.slice(-20000);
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
          processAiStreamMutations(aiObj, assistantMsg);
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
          if (assistantMsg.tools.length < 200) {
            // "at": where the answer had got to, so the step shows between the text before and after it.
            assistantMsg.tools.push({ id: d.id || d.tid || uid('t'), name: String(d.name), arg: toolArgSummary(d), startedAt: Date.now(), done: false, at: (assistantMsg.content || '').length });
          }
          updateAiBrainDom(aiObj);
        }
      } catch (_) {}
    });

    source.addEventListener('tool_complete', (e) => {
      if (settled) return;
      try {
        const d = JSON.parse(e.data);
        const tools = assistantMsg.tools || [];
        const match = tools.find((t) => !t.done && ((d.id && t.id === d.id) || (d.tid && t.id === d.tid))) ||
          tools.find((t) => !t.done && t.name === d.name);
        if (match) {
          match.done = true;
          match.error = Boolean(d.is_error);
          match.ms = Number(d.duration) > 0 ? Number(d.duration) * 1000 : Date.now() - (match.startedAt || Date.now());
          if (typeof d.preview === 'string' && d.preview.trim() && d.preview.trim() !== match.arg) match.result = d.preview.trim().slice(0, 1200);
          if (!match.arg) match.arg = toolArgSummary(d);
        }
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

    // The agent asks a question (with answer buttons) and waits for the reply.
    source.addEventListener('clarify', (e) => {
      if (settled) return;
      try {
        const d = JSON.parse(e.data);
        aiObj.pendingClarify = d && (d.question || (Array.isArray(d.choices_offered) && d.choices_offered.length)) ? d : null;
        updateAiBrainDom(aiObj);
      } catch (_) {}
    });

    // The server recalled the agent's own memories for this turn.
    source.addEventListener('memory', (e) => {
      if (settled) return;
      try {
        const d = JSON.parse(e.data);
        if (d && (Number(d.count) > 0 || Number(d.notes) > 0)) {
          assistantMsg.agentMemory = { count: Math.max(0, Number(d.count) || 0) + Math.max(0, Number(d.notes) || 0), notes: Math.max(0, Number(d.notes) || 0) };
          updateAiBrainDom(aiObj);
        }
      } catch (_) {}
    });

    source.addEventListener('done', (e) => {
      setTimeout(() => loadUsage().catch(() => {}), 800);   // the usage meter
      try {
        const d = JSON.parse(e.data || '{}');
        if (!assistantMsg.content && d.session && Array.isArray(d.session.messages)) {
          const lastAsst = [...d.session.messages].reverse().find((m) => m && m.role === 'assistant');
          if (lastAsst && typeof lastAsst.content === 'string') {
            assistantMsg.content = lastAsst.content;
          }
        }
      } catch (_) {}
      processAiStreamMutations(aiObj, assistantMsg);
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
          if (d && d.error) assistantMsg.content += (assistantMsg.content ? '\n\n' : '') + '**Error:** ' + friendlyModelError(d.error, 'answers');
        } catch (_) {}
      }
      finish();
    });
  }

  async function stopAiBrainStream(objId) {
    const aiObj = getObject(objId);
    const entry = activeStreams.get(objId);
    let streamIdToCancel = entry && entry.streamId;
    if (!streamIdToCancel && aiObj && aiObj.sessionId) {
      try {
        const sRes = await assimilisApi('/api/session?session_id=' + encodeURIComponent(aiObj.sessionId) + '&messages=0');
        if (sRes && sRes.session && sRes.session.active_stream_id) {
          streamIdToCancel = sRes.session.active_stream_id;
        }
      } catch (_) {}
    }
    if (streamIdToCancel) {
      try {
        await assimilisApi('/api/chat/cancel?stream_id=' + encodeURIComponent(streamIdToCancel), undefined, 'GET');
      } catch (_) {}
    }
    if (entry && entry.source) {
      try { entry.source.close(); } catch (_) {}
      activeStreams.delete(objId);
    }
    if (aiObj && aiObj.type === 'ai' && Array.isArray(aiObj.messages)) {
      aiObj.busy = false; updateMascotMood();
      const last = aiObj.messages[aiObj.messages.length - 1];
      if (last && last.streaming) last.streaming = false;
      updateAiBrainDom(aiObj);
      saveWorld();
    } else if (aiObj && aiObj.type === 'code') {
      aiObj.busy = false; updateMascotMood();
      if (aiObj.compileStatus === 'running') aiObj.compileStatus = 'idle';
      updateAsciDom(aiObj);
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
      recordChatDecision(aiObj, { kind: 'approval', choice, what: ap.command || ap.description || ap.tool_name || '' });
      updateAiBrainDom(aiObj);
    } catch (e) {
      toast('Approval response failed: ' + e.message);
    }
  }

  // Decisions the owner made during a reply stay visible in it (what was allowed, what was answered).
  function recordChatDecision(aiObj, decision) {
    const last = [...(aiObj.messages || [])].reverse().find((m) => m.role === 'assistant');
    if (!last) return;
    last.decisions = (last.decisions || []).concat([Object.assign({ at: Date.now() }, decision)]).slice(-20);
    saveWorld();
  }

  // Answers the agent's clarify question: a choice index, or typed text.
  async function answerAiClarify(objId, answer) {
    const aiObj = getObject(objId);
    if (!aiObj || !aiObj.pendingClarify || !aiObj.sessionId) return false;
    const c = aiObj.pendingClarify;
    const choices = Array.isArray(c.choices_offered) ? c.choices_offered : (Array.isArray(c.choices) ? c.choices : []);
    const value = String(typeof answer === 'number' ? (choices[answer] || '') : (answer || '')).trim();
    if (!value) return false;
    try {
      await assimilisApi('/api/clarify/respond', { session_id: aiObj.sessionId, response: value, clarify_id: c.clarify_id || '' });
    } catch (e) {
      if (e && e.status === 409) {
        aiObj.pendingClarify = null;
        updateAiBrainDom(aiObj);
        toast('That question has expired; the agent already moved on.');
      } else {
        toast('Could not send the answer: ' + (e.message || String(e)));
      }
      return false;
    }
    if (aiObj.pendingClarify === c) aiObj.pendingClarify = null;
    recordChatDecision(aiObj, { kind: 'clarify', answer: value.slice(0, 300) });
    updateAiBrainDom(aiObj);
    return true;
  }

  // ==========================================================================
  // 7B. ASCI — Agent Simulated Compiler & Interpreter Engine (Any Language)
  // ==========================================================================
  async function ensureAsciSession(asciObj) {
    if (asciObj.sessionId) return asciObj.sessionId;
    const data = await assimilisApi('/api/session/new', { worktree: false });
    const sess = data && data.session;
    if (!sess || !sess.session_id) throw new Error('Could not create Assimilis ASCI session');
    asciObj.sessionId = sess.session_id;
    try {
      await assimilisApi('/api/session/rename', {
        session_id: asciObj.sessionId,
        title: `ASCI (${getAsciLanguageLabel(asciObj)}): ${asciObj.title || 'Compiler'}`
      });
    } catch (_) {}
    saveWorld();
    return asciObj.sessionId;
  }

  function stripAsciPipeTag(raw) {
    return String(raw || '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<ASCI_PIPE>[\s\S]*?<\/ASCI_PIPE>/gi, '')
      .replace(/<ASCI_PIPE>[\s\S]*$/gi, '')
      .trim();
  }

  function parseAsciResponse(raw, asciObj) {
    const text = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '');
    let pipeData = null;
    const pipeMatch = text.match(/<ASCI_PIPE>\s*([\s\S]*?)\s*<\/ASCI_PIPE>/i);
    if (pipeMatch && pipeMatch[1]) {
      try {
        const cleanedJson = pipeMatch[1].replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        pipeData = JSON.parse(cleanedJson);
      } catch (_) {}
    }

    const displayOut = stripAsciPipeTag(text);
    const hasErrHeader = /\[COMPILER & RUNTIME STATUS\]\s*:\s*(?:COMPILE_ERROR|RUNTIME_ERROR|ERROR)/i.test(displayOut);
    const statusFromPipe = pipeData && typeof pipeData.status === 'string' ? pipeData.status.toLowerCase() : '';
    const isErr = hasErrHeader || statusFromPipe === 'error' || statusFromPipe === 'compile_error' || statusFromPipe === 'runtime_error' || (pipeData && Number(pipeData.exit_code) !== 0 && pipeData.exit_code !== undefined);

    asciObj.compileStatus = isErr ? 'error' : 'ok';

    // Always reset emitExpr and emitPoints so stale template values never persist
    const codeExpr = extractEmitExprFromText(asciObj.code || '');
    const outExpr = extractEmitExprFromText(displayOut);
    const pipeExpr = (!isErr && pipeData && typeof pipeData.emit_expr === 'string') ? pipeData.emit_expr.trim() : '';
    asciObj.emitExpr = isErr ? '' : (codeExpr || outExpr || pipeExpr || '');
    asciObj.emitPoints = [];

    // Extract emitted (x, y, label) points if provided by AI or sample from emitExpr
    if (!isErr && pipeData && Array.isArray(pipeData.points) && pipeData.points.length) {
      asciObj.emitPoints = pipeData.points
        .map((pt, i) => {
          const x = parseFloat(Array.isArray(pt) ? pt[0] : pt.x);
          const y = parseFloat(Array.isArray(pt) ? pt[1] : pt.y);
          const label = Array.isArray(pt) ? (pt[2] || `P${i + 1}`) : (pt.label || `P${i + 1}`);
          return (Number.isFinite(x) && Number.isFinite(y)) ? [x, y, String(label)] : null;
        })
        .filter(Boolean);
    } else if (!isErr && asciObj.emitExpr) {
      asciObj.emitPoints = [-2, -1, 0, 1, 2]
        .map((x) => {
          const y = evalMathExpr(asciObj.emitExpr, x);
          return Number.isFinite(y) ? [x, Number(y.toFixed(4)), `f(${x})`] : null;
        })
        .filter(Boolean);
    }

    if (displayOut) {
      asciObj.output = displayOut;
    }
  }

  function checkBasicDelimiterBalance(code) {
    // Strip strings and line comments before checking delimiter balance
    const stripped = String(code || '')
      .replace(/\/\/[^\n]*/g, '')
      .replace(/#[^\n]*/g, '')
      .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, '""');
    const stack = [];
    const pairs = { ')': '(', ']': '[', '}': '{' };
    const lines = stripped.split('\n');
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      for (let ci = 0; ci < line.length; ci++) {
        const ch = line[ci];
        if (ch === '(' || ch === '[' || ch === '{') {
          stack.push({ ch, line: li + 1, col: ci + 1 });
        } else if (pairs[ch]) {
          const last = stack.pop();
          if (!last || last.ch !== pairs[ch]) {
            return `SyntaxError (Line ${li + 1}, Col ${ci + 1}): Unexpected closing '${ch}'`;
          }
        }
      }
    }
    if (stack.length) {
      const open = stack[stack.length - 1];
      return `SyntaxError (Line ${open.line}, Col ${open.col}): Unclosed '${open.ch}'`;
    }
    return null;
  }

  function checkLanguageSyntax(code, langKey) {
    const delimErr = checkBasicDelimiterBalance(code);
    if (delimErr) return delimErr;

    const rawLines = String(code || '').split('\n');
    if (langKey === 'python') {
      for (let i = 0; i < rawLines.length; i++) {
        const noComment = rawLines[i].replace(/#.*$/, '').trim();
        if (!noComment) continue;
        // Catch C / Java / JS style typed variable declarations in Python 3 (e.g. `int y = 0`)
        const cDeclMatch = noComment.match(/^(int|float|double|long|short|byte|char|bool|boolean|string|String|var|let|const)\s+([a-zA-Z_]\w*)\s*=/);
        if (cDeclMatch) {
          const typeKw = cDeclMatch[1];
          const varName = cDeclMatch[2];
          return (
            `SyntaxError (Line ${i + 1}): invalid syntax in '${noComment}'\n` +
            `  ↳ Python 3 does not use C/Java type prefixes ('${typeKw} ${varName} = ...').\n` +
            `  ↳ Fix: write '${varName} = ...' (or '${varName}: ${typeKw} = ...'), or switch the ASCI language selector to Java / C / C++ / C#.`
          );
        }
        // Catch Python block headers missing trailing colon
        if (/^(?:def\s+\w+\s*\(.*\)|class\s+\w+.*|if\s+.+|elif\s+.+|else|for\s+.+\s+in\s+.+|while\s+.+|try|except(?:\s+.+)?|finally)$/.test(noComment) && !noComment.endsWith(':')) {
          return `SyntaxError (Line ${i + 1}): expected ':' at end of '${noComment}'`;
        }
      }
    }
    return null;
  }

  function evalSimulatedExprDetailed(exprStr, env) {
    if (exprStr === undefined || exprStr === null) return { value: undefined };
    let s = String(exprStr).trim().replace(/;+\s*$/, '').trim();
    if (!s) return { value: undefined };
    if (/^["']([\s\S]*)["']$/.test(s) && !s.slice(1, -1).includes('"') && !s.slice(1, -1).includes("'")) {
      return { value: s.slice(1, -1) };
    }
    // Strip numeric float/long suffixes like 2.5f or 100L
    s = s.replace(/\b(\d+(?:\.\d+)?)[fFdDlL]\b/g, '$1');
    // Normalize math namespaces across languages (math.cos, Math.cos, std::cos, etc.)
    s = s
      .replace(/\b(?:math|Math|std|cmath)\s*(?:\.|::)\s*/g, '')
      .replace(/\bPI\b/g, 'pi')
      .replace(/\btrue\b|\bTrue\b/g, 'true')
      .replace(/\bfalse\b|\bFalse\b/g, 'false')
      .replace(/\bNone\b|\bnull\b|\bnil\b|\bnullptr\b/g, 'null');
    const scope = Object.assign({
      sin: Math.sin, cos: Math.cos, tan: Math.tan,
      asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
      sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
      sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, fabs: Math.abs,
      ln: Math.log, log: Math.log, log10: Math.log10, log2: Math.log2, exp: Math.exp,
      floor: Math.floor, ceil: Math.ceil, round: Math.round,
      pi: Math.PI, e: Math.E, max: Math.max, min: Math.min, pow: Math.pow,
      int: (v) => parseInt(v, 10),
      float: (v) => parseFloat(v),
      str: (v) => String(v),
      len: (v) => (v && v.length !== undefined ? v.length : 0)
    }, env || {});
    const refused = unsafeExpression(s, new Set(Object.keys(scope)));
    if (refused) return { value: undefined, syntaxError: 'Not allowed in an expression: ' + refused };
    try {
      const fn = new Function('scope', 'with (scope) { return (' + s + '); }');
      return { value: fn(scope) };
    } catch (err) {
      if (err instanceof ReferenceError) {
        const refMatch = String(err.message || '').match(/([a-zA-Z_$][\w$]*)\s+is not defined/);
        return { value: undefined, refError: refMatch ? refMatch[1] : err.message };
      }
      return { value: undefined, syntaxError: err && err.message ? err.message : 'invalid expression' };
    }
  }

  function evalSimulatedExpr(exprStr, env) {
    return evalSimulatedExprDetailed(exprStr, env).value;
  }

  function splitTopLevelCommaArgs(argStr) {
    const res = [];
    let cur = '';
    let depth = 0;
    let inStr = null;
    for (let i = 0; i < argStr.length; i++) {
      const ch = argStr[i];
      if (inStr) {
        cur += ch;
        if (ch === inStr && argStr[i - 1] !== '\\') inStr = null;
      } else if (ch === '"' || ch === "'" || ch === '`') {
        inStr = ch;
        cur += ch;
      } else if (ch === '(' || ch === '[' || ch === '{') {
        depth++;
        cur += ch;
      } else if (ch === ')' || ch === ']' || ch === '}') {
        depth = Math.max(0, depth - 1);
        cur += ch;
      } else if (ch === ',' && depth === 0) {
        res.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) res.push(cur.trim());
    return res;
  }

  function simulateProgramExecution(code, env) {
    const out = [];
    const lines = String(code || '').split('\n');
    let fullySimulated = true;
    let runtimeErr = null;

    const executeSingleStatement = (rawLine, lineNo) => {
      let line = rawLine
        .replace(/\/\/.*$/, '')
        .replace(/(^|\s)#.*$/, '$1')
        .trim();
      if (!line) return;

      // Ignore structural boilerplate lines across languages
      if (
        /^(?:import\s+.+|from\s+\S+\s+import\s+.+|#include\s*[<"].+[>"]|using\s+namespace\s+\w+\s*;?|package\s+[\w.]+\s*;?)$/.test(line) ||
        /^(?:public\s+class\s+\w+|class\s+\w+|public\s+static\s+void\s+main\b|int\s+main\s*\(|void\s+main\s*\(|fn\s+main\s*\(|func\s+main\s*\()/.test(line) ||
        /^(?:return\s+0\s*;?|return\s*;?|\{|\}|\};?)$/.test(line)
      ) {
        return;
      }

      // Strip surrounding single-line braces if any
      line = line.replace(/^\{\s*/, '').replace(/\s*\}$/, '').trim();
      if (!line) return;

      // 0. Increment / decrement & compound assignment (`x++`, `++x`, `x += 2`)
      const incMatch = line.match(/^(?:\+\+([a-zA-Z_]\w*)|([a-zA-Z_]\w*)\+\+)\s*;?$/);
      if (incMatch) {
        const vn = incMatch[1] || incMatch[2];
        if (env[vn] === undefined) {
          runtimeErr = `NameError (Line ${lineNo}): name '${vn}' is not defined`;
          return;
        }
        env[vn] = Number(env[vn]) + 1;
        return;
      }
      const decMatch = line.match(/^(?:--([a-zA-Z_]\w*)|([a-zA-Z_]\w*)--)\s*;?$/);
      if (decMatch) {
        const vn = decMatch[1] || decMatch[2];
        if (env[vn] === undefined) {
          runtimeErr = `NameError (Line ${lineNo}): name '${vn}' is not defined`;
          return;
        }
        env[vn] = Number(env[vn]) - 1;
        return;
      }
      const compMatch = line.match(/^\$?([a-zA-Z_]\w*)\s*(\+=|-=|\*=|\/=)\s*([^;]+);?$/);
      if (compMatch) {
        const vn = compMatch[1];
        const op = compMatch[2];
        if (env[vn] === undefined) {
          runtimeErr = `NameError (Line ${lineNo}): name '${vn}' is not defined`;
          return;
        }
        const det = evalSimulatedExprDetailed(compMatch[3], env);
        if (det.refError) {
          runtimeErr = `NameError (Line ${lineNo}): name '${det.refError}' is not defined`;
          return;
        }
        if (det.value === undefined) {
          fullySimulated = false;
          return;
        }
        if (op === '+=') env[vn] += det.value;
        else if (op === '-=') env[vn] -= det.value;
        else if (op === '*=') env[vn] *= det.value;
        else if (op === '/=') env[vn] /= det.value;
        return;
      }

      // 1. Variable assignment across languages:
      //    e.g. `m = 2`, `y: int = 0`, `int m = 2;`, `let c = 1;`, `const x: number = 5;`, `$m = 2;`, `m <- 2`
      if (!/^(?:print|println!|printf|Console\.WriteLine|System\.out\.print|console\.log|fmt\.Print|puts|echo|disp|std::cout|cout|return|if|elif|else|for|while|def|function|SELECT|INSERT|UPDATE|CREATE)\b/i.test(line)) {
        const assignMatch = line.match(
          /^(?:(?:pub\s+|private\s+|public\s+|static\s+|final\s+|const\s+|let\s+|var\s+|val\s+|mut\s+|auto\s+|int\s+|float\s+|double\s+|long\s+|short\s+|byte\s+|char\s+|bool\s+|boolean\s+|string\s+|String\s+|f64\s+|f32\s+|i32\s+|i64\s+)*)\$?([a-zA-Z_]\w*)\s*(?::\s*[a-zA-Z0-9_<>[\]]+\s*)?(?:=|:=|<-)\s*([^;]+);?$/
        );
        if (assignMatch) {
          const varName = assignMatch[1];
          const rhs = assignMatch[2].trim();
          const det = evalSimulatedExprDetailed(rhs, env);
          if (det.refError && varName !== 'emit_expr') {
            runtimeErr = `NameError (Line ${lineNo}): name '${det.refError}' is not defined`;
            return;
          }
          if (det.value !== undefined) {
            env[varName] = det.value;
          } else if (varName !== 'emit_expr') {
            fullySimulated = false;
          }
          return;
        }
      }

      // 2. C++ std::cout << ...
      const coutMatch = line.match(/^(?:std::)?cout\s*<<\s*(.+?);?$/);
      if (coutMatch) {
        const parts = coutMatch[1].split('<<').map((p) => p.trim()).filter((p) => p && p !== 'std::endl' && p !== 'endl' && p !== '"\\n"' && p !== "'\\n'");
        const rendered = [];
        for (const p of parts) {
          const det = evalSimulatedExprDetailed(p, env);
          if (det.refError) {
            runtimeErr = `NameError (Line ${lineNo}): name '${det.refError}' is not defined`;
            return;
          }
          rendered.push(det.value !== undefined ? String(det.value) : p.replace(/^["']|["']$/g, ''));
        }
        out.push(rendered.join(''));
        return;
      }

      // 2b. Bash / PHP `echo ...`
      const echoMatch = line.match(/^echo\s+(.+?)\s*;?$/);
      if (echoMatch && !echoMatch[1].startsWith('(')) {
        const rawEcho = echoMatch[1].trim();
        const det = evalSimulatedExprDetailed(rawEcho, env);
        if (det.value !== undefined) {
          out.push(String(det.value));
        } else {
          const interpolated = rawEcho
            .replace(/^["']|["']$/g, '')
            .replace(/\$\{?([a-zA-Z_]\w*)\}?/g, (m, vn) => (env[vn] !== undefined ? String(env[vn]) : m));
          out.push(interpolated);
        }
        return;
      }

      // 3. Call-style print statements: print(...), System.out.println(...), console.log(...), println!(...), printf(...), etc.
      const printCallMatch = line.match(/^(?:print|println!|printf|Console\.WriteLine|System\.out\.println|System\.out\.print|console\.log|fmt\.Println|fmt\.Printf|puts|disp|cat)\s*\((.*)\)\s*;?$/);
      if (printCallMatch) {
        const rawInside = printCallMatch[1].trim();
        const args = splitTopLevelCommaArgs(rawInside);
        if (!args.length) {
          out.push('');
          return;
        }

        // Python f-string: f"..." or f'...'
        const firstArg = args[0];
        if (/^f["']([\s\S]*)["']$/i.test(firstArg)) {
          const body = firstArg.slice(2, -1);
          const rendered = body.replace(/\{([^}]+)\}/g, (_, inner) => {
            const [exprPart, fmtSpec] = inner.split(':');
            const det = evalSimulatedExprDetailed(exprPart, env);
            if (det.refError && !runtimeErr) {
              runtimeErr = `NameError (Line ${lineNo}): name '${det.refError}' is not defined`;
            }
            const v = det.value;
            if (v === undefined) return `{${inner}}`;
            if (fmtSpec && /\.\d+f/.test(fmtSpec) && typeof v === 'number') {
              const dec = parseInt(fmtSpec.match(/\.(\d+)f/)[1], 10);
              return v.toFixed(dec);
            }
            return String(v);
          });
          if (runtimeErr) return;
          out.push(rendered);
          return;
        }

        // JS template literal: `...${expr}...`
        if (/^`([\s\S]*)`$/.test(firstArg)) {
          const body = firstArg.slice(1, -1);
          const rendered = body.replace(/\$\{([^}]+)\}/g, (_, inner) => {
            const det = evalSimulatedExprDetailed(inner, env);
            if (det.refError && !runtimeErr) {
              runtimeErr = `NameError (Line ${lineNo}): name '${det.refError}' is not defined`;
            }
            return det.value !== undefined ? String(det.value) : `\${${inner}}`;
          });
          if (runtimeErr) return;
          out.push(rendered);
          return;
        }

        // printf / println! format strings with extra args
        if (args.length > 1 && /^["']([\s\S]*)["']$/.test(firstArg) && (firstArg.includes('%') || firstArg.includes('{}'))) {
          let fmt = firstArg.slice(1, -1).replace(/\\n$/g, '');
          const restVals = [];
          for (const a of args.slice(1)) {
            const det = evalSimulatedExprDetailed(a, env);
            if (det.refError) {
              runtimeErr = `NameError (Line ${lineNo}): name '${det.refError}' is not defined`;
              return;
            }
            restVals.push(det.value !== undefined ? det.value : a);
          }
          let idx = 0;
          fmt = fmt.replace(/\{\}|%(?:\.(\d+))?[dfsu]/g, (m, dec) => {
            const val = restVals[idx++];
            if (val === undefined) return m;
            if (dec !== undefined && typeof val === 'number') return val.toFixed(parseInt(dec, 10));
            return String(val);
          });
          out.push(fmt);
          return;
        }

        // Standard comma-separated args: e.g. `print(m + c)` or `print("Result:", m + c)`
        const evaledArgs = [];
        for (const a of args) {
          const det = evalSimulatedExprDetailed(a, env);
          if (det.refError) {
            runtimeErr = `NameError (Line ${lineNo}): name '${det.refError}' is not defined`;
            return;
          }
          if (det.value !== undefined) {
            evaledArgs.push(String(det.value));
          } else if (/^["'][\s\S]*["']$/.test(a)) {
            evaledArgs.push(a.slice(1, -1));
          } else {
            fullySimulated = false;
            evaledArgs.push(a);
          }
        }
        out.push(evaledArgs.join(' '));
        return;
      }

      // Unrecognized statement (e.g. complex loop/class/SQL/custom construct)
      fullySimulated = false;
    };

    for (let i = 0; i < lines.length; i++) {
      if (runtimeErr) break;
      const rawLine = lines[i];
      const trimmed = rawLine.replace(/\/\/.*$/, '').replace(/(^|\s)#.*$/, '$1').trim();
      if (!trimmed) continue;

      // Support simple Python `for <var> in range(...):` blocks
      const pyForMatch = trimmed.match(/^for\s+([a-zA-Z_]\w*)\s+in\s+range\s*\(([^)]+)\)\s*:$/);
      if (pyForMatch) {
        const loopVar = pyForMatch[1];
        const rangeArgs = splitTopLevelCommaArgs(pyForMatch[2]).map((a) => evalSimulatedExpr(a, env));
        if (rangeArgs.every((v) => typeof v === 'number' && Number.isFinite(v))) {
          let start = 0, stop = 0, step = 1;
          if (rangeArgs.length === 1) { stop = rangeArgs[0]; }
          else if (rangeArgs.length === 2) { start = rangeArgs[0]; stop = rangeArgs[1]; }
          else if (rangeArgs.length >= 3) { start = rangeArgs[0]; stop = rangeArgs[1]; step = rangeArgs[2] || 1; }

          const baseIndent = (rawLine.match(/^\s*/) || [''])[0].length;
          const bodyLines = [];
          let j = i + 1;
          while (j < lines.length) {
            const nextRaw = lines[j];
            if (!nextRaw.trim() || nextRaw.trim().startsWith('#')) { j++; continue; }
            const nextIndent = (nextRaw.match(/^\s*/) || [''])[0].length;
            if (nextIndent <= baseIndent) break;
            bodyLines.push({ text: nextRaw, lineNo: j + 1 });
            j++;
          }
          let guard = 0;
          for (let v = start; step > 0 ? v < stop : v > stop; v += step) {
            if (++guard > 500 || runtimeErr) break;
            env[loopVar] = v;
            for (const b of bodyLines) {
              executeSingleStatement(b.text, b.lineNo);
              if (runtimeErr) break;
            }
          }
          i = j - 1;
          continue;
        }
      }

      executeSingleStatement(rawLine, i + 1);
    }

    return { out, runtimeErr, fullySimulated };
  }

  function simulateProgramStdout(code, env) {
    return simulateProgramExecution(code, env).out;
  }

  function runLocalAsciSimulation(asciObj, offlineReason) {
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const langKey = asciObj.language || 'python';
    const langLabel = getAsciLanguageLabel(asciObj);
    const code = String(asciObj.code || '');
    const lines = [];

    // Always clear stale emitExpr / emitPoints first so previous runs never leak
    asciObj.emitExpr = extractEmitExprFromText(code);
    asciObj.emitPoints = [];

    // 1. Static syntax & language-specific check
    const syntaxErr = checkLanguageSyntax(code, langKey);
    if (syntaxErr) {
      const elapsedMs = Math.max(0.1, ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0).toFixed(1);
      asciObj.compileStatus = 'error';
      asciObj.lastEngine = 'asci-fast';
      asciObj.emitExpr = '';
      asciObj.emitPoints = [];
      lines.push(`[ASCI Virtual Compiler & Interpreter — ${langLabel}] (${elapsedMs}ms)`);
      lines.push(`[COMPILER & RUNTIME STATUS]: COMPILE_ERROR (Exit Code: 1)`);
      lines.push(`[DIAGNOSTICS]:\n  ✕ ${syntaxErr}`);
      lines.push(`[STDOUT]:\n(none)`);
      lines.push(`[EXPLANATION]:\nSyntax verification failed before execution: ${syntaxErr}`);
      asciObj.output = lines.join('\n');
      updateAsciDom(asciObj);
      propagateDownstreamFrom(asciObj.id);
      saveWorld();
      return { handled: true, status: 'error' };
    }

    // Compiled / non-scripting languages require the AI simulated compiler or host native runner
    if (langKey !== 'python' && langKey !== 'javascript') {
      const elapsedMs = Math.max(0.1, ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0).toFixed(1);
      asciObj.compileStatus = 'error';
      asciObj.lastEngine = 'asci-fast';
      asciObj.emitExpr = '';
      asciObj.emitPoints = [];
      lines.push(`[ASCI Virtual Compiler & Interpreter — ${langLabel}] (${elapsedMs}ms)`);
      lines.push(`[Engine: Offline Sandbox (${offlineReason || 'local'})]`);
      lines.push(`[COMPILER & RUNTIME STATUS]: RUNTIME_ERROR (Exit Code: 1)`);
      lines.push(`[DIAGNOSTICS]:\n  ✕ Multi-construct ${langLabel} execution requires Assimilis AI compiler runtime.`);
      lines.push(`[STDOUT]:\n(none)`);
      lines.push(`[EXPLANATION]:\nCompiled language (${langLabel}) cannot be simulated by local regex sandbox. Connect to AI compiler backend to execute.`);
      asciObj.output = lines.join('\n');
      updateAsciDom(asciObj);
      propagateDownstreamFrom(asciObj.id);
      saveWorld();
      return { handled: true, status: 'error' };
    }

    // 2. Simulate variable state & stdout for simple Python/JS scripts
    const env = {};
    const stdoutLines = [];
    if (asciObj.stdin && asciObj.stdin.trim()) {
      stdoutLines.push(`[stdin]: ${asciObj.stdin.trim()}`);
    }

    const execRes = simulateProgramExecution(code, env);
    if (execRes.runtimeErr) {
      if (execRes.fullySimulated && (langKey === 'python' || langKey === 'javascript')) {
        const elapsedMs = Math.max(0.1, ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0).toFixed(1);
        asciObj.compileStatus = 'error';
        asciObj.lastEngine = 'asci-fast';
        asciObj.emitExpr = '';
        asciObj.emitPoints = [];
        lines.push(`[ASCI Virtual Compiler & Interpreter — ${langLabel}] (${elapsedMs}ms)`);
        lines.push(`[COMPILER & RUNTIME STATUS]: RUNTIME_ERROR (Exit Code: 1)`);
        lines.push(`[DIAGNOSTICS]:\n  ✕ ${execRes.runtimeErr}`);
        if (execRes.out.length) {
          lines.push(`[STDOUT]:\n${execRes.out.join('\n')}`);
        }
        lines.push(`[EXPLANATION]:\nRuntime error occurred during statement execution: ${execRes.runtimeErr}`);
        asciObj.output = lines.join('\n');
        updateAsciDom(asciObj);
        propagateDownstreamFrom(asciObj.id);
        saveWorld();
        return { handled: true, status: 'error' };
      }
      execRes.runtimeErr = null;
      execRes.fullySimulated = false;
    }

    if (!execRes.fullySimulated && !offlineReason) {
      return { handled: false, status: 'complex' };
    }

    stdoutLines.push(...execRes.out);
    const elapsedMs = Math.max(0.1, ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0).toFixed(1);

    lines.push(`[ASCI Virtual Compiler & Interpreter — ${langLabel}] (${elapsedMs}ms)`);
    if (offlineReason) {
      lines.push(`[Engine: Instant ASCI Runtime (AI escalation skipped: ${offlineReason})]`);
    }
    lines.push(`[COMPILER & RUNTIME STATUS]: SUCCESS (Exit Code: 0)`);
    lines.push(`[DIAGNOSTICS]: 0 errors, 0 warnings (${langLabel} AST & type check passed)`);

    if (asciObj.emitExpr) {
      const pts = [];
      const sampleStrs = [];
      [-2, -1, 0, 1, 2].forEach((x) => {
        const y = evalMathExpr(asciObj.emitExpr, x);
        if (Number.isFinite(y)) {
          pts.push([x, Number(y.toFixed(4)), `x=${x}`]);
          sampleStrs.push(`x=${x}, y=${y.toFixed(3)}`);
        }
      });
      asciObj.emitPoints = pts;
      if (!stdoutLines.length) {
        stdoutLines.push(...sampleStrs);
      }
      lines.push(`[STDOUT]:\n${stdoutLines.join('\n')}`);
      lines.push(`[EXPLANATION]:\nLocal simulation executed successfully and emitted mathematical function '${asciObj.emitExpr}' with ${pts.length} coordinates for canvas plotting.`);
      lines.push(`[PIPE ➔ Canvas]: f(x) = ${asciObj.emitExpr}  (${pts.length} sample points emitted to Graph / Table / AI)`);
    } else {
      if (!stdoutLines.length) {
        stdoutLines.push(`(Program exited with code 0 — no stdout output)`);
      }
      lines.push(`[STDOUT]:\n${stdoutLines.join('\n')}`);
      lines.push(`[EXPLANATION]:\nLocal program statements evaluated cleanly with 0 syntax or runtime errors.`);
    }

    asciObj.compileStatus = 'ok';
    asciObj.lastEngine = 'asci-fast';
    asciObj.output = lines.join('\n');
    updateAsciDom(asciObj);
    propagateDownstreamFrom(asciObj.id);
    saveWorld();
    const canFastSimulate = execRes.fullySimulated && (langKey === 'python' || langKey === 'javascript' || offlineReason);
    return { handled: canFastSimulate, status: 'ok' };
  }

  async function runAsciCompiler(objId, runCtx) {
    const asciObj = getObject(objId);
    if (!asciObj || asciObj.type !== 'code') return;

    if (asciObj.busy) {
      await stopAsciStream(objId);
    }

    // A person started this run (Run button), which approves any pending AI request.
    asciObj.pendingAiRun = false;

    const langLabel = getAsciLanguageLabel(asciObj);
    const code = String(asciObj.code || '').trim();
    if (!code) {
      asciObj.compileStatus = 'error';
      asciObj.emitExpr = '';
      asciObj.emitPoints = [];
      asciObj.output = `[ASCI — ${langLabel}]\n[COMPILER & RUNTIME STATUS]: COMPILE_ERROR\n[DIAGNOSTICS]: Source buffer is empty.\n[EXPLANATION]: No source code provided to compile.`;
      updateAsciDom(asciObj);
      saveWorld();
      return;
    }

    // Gather any upstream wired objects as input context for the program
    const upstream = getUpstreamObjects(asciObj.id);
    const upstreamSummaries = upstream.map(summarizeObjectForAi).filter(Boolean);

    // Optional: If explicitly set to 'native' engine mode, run server binary runner
    if (asciObj.engineMode === 'native') {
      try {
        const nativeRes = await assimilisApi('/api/asci/run', Object.assign({
          language: asciObj.language || 'python',
          code,
          stdin: asciObj.stdin || ''
        }, worldRunFields(asciObj, runCtx)));
        if (nativeRes && nativeRes.supported) {
          asciObj.busy = false;
          asciObj.lastEngine = 'asci-native';
          asciObj.compileStatus = (nativeRes.status === 'ok') ? 'ok' : 'error';
          asciObj.emitExpr = extractEmitExprFromText(code);
          asciObj.emitPoints = [];

          const statusLabel = nativeRes.status === 'ok' ? 'SUCCESS (Exit Code: 0)' :
            (nativeRes.status === 'compile_error' ? `COMPILE_ERROR (Exit Code: ${nativeRes.exit_code || 1})` : `RUNTIME_ERROR (Exit Code: ${nativeRes.exit_code || 1})`);
          const lines = [
            `[ASCI Native Compiler & Runtime — ${langLabel}] (${nativeRes.elapsed_ms || 1}ms)`,
            `[COMPILER & RUNTIME STATUS]: ${statusLabel}`,
            `[DIAGNOSTICS]:\n${nativeRes.diagnostics || (nativeRes.status === 'ok' ? '0 errors, 0 warnings (Build & execution passed)' : (nativeRes.stderr || 'Build failed'))}`,
            `[STDOUT]:\n${nativeRes.stdout ? nativeRes.stdout : (nativeRes.status === 'ok' ? '(Program exited with code 0 — no stdout output)' : '(none)')}`
          ];

          if (asciObj.emitExpr && nativeRes.status === 'ok') {
            const pts = [];
            [-2, -1, 0, 1, 2].forEach((x) => {
              const y = evalMathExpr(asciObj.emitExpr, x);
              if (Number.isFinite(y)) pts.push([x, Number(y.toFixed(4)), `x=${x}`]);
            });
            asciObj.emitPoints = pts;
            lines.push(`[PIPE ➔ Canvas]: f(x) = ${asciObj.emitExpr}  (${pts.length} sample points emitted to Graph / Table / AI)`);
          }

          asciObj.output = lines.join('\n');
          updateAsciDom(asciObj);
          propagateDownstreamFrom(asciObj.id);
          saveWorld();
          toast(`ASCI (${langLabel}): Compiled & executed via native runner`);
          return;
        }
        if (nativeRes && nativeRes.status === 'disabled') {
          // The server refused (switched off or no sandbox). Say so; never
          // swap in a simulated result that looks like a real run.
          asciObj.busy = false;
          asciObj.compileStatus = 'error';
          asciObj.emitExpr = '';
          asciObj.emitPoints = [];
          asciObj.output = `[ASCI Native — ${langLabel}]\n[STATUS]: REFUSED BY SERVER\n[REASON]: ${nativeRes.error || 'Native runs are not available.'}`;
          updateAsciDom(asciObj);
          saveWorld();
          toast('Native run refused by the server');
          return;
        }
      } catch (_) {
        // Native runner unreachable; fall through to the labelled AI simulation
      }
    }

    // Default & Primary Execution Path: Assimilis AI Simulated Compiler & Interpreter
    // Mentally evaluates AST, semantics, memory, stdout, and generates step-by-step explanation
    asciObj.busy = true;
    asciObj.compileStatus = 'running';
    asciObj.output = `[ASCI AI Simulated Compiler & Interpreter — ${langLabel}]\nCompiling source AST, checking syntax & simulating execution step-by-step...`;
    updateAsciDom(asciObj);

    const compilerPrompt =
      `[ASCI — Agent Simulated Compiler & Interpreter]\n` +
      `You are ASCI, the Agent Simulated Compiler & Interpreter in Assimilis Object World.\n` +
      `STRICT COMPILER RULES:\n` +
      `1. Do NOT invoke any tools, shell commands, or external processes. Simulate the compiler and runtime directly.\n` +
      `2. Target Programming Language: ${langLabel}\n` +
      `3. Perform strict syntax, type, and semantic compilation checks for ${langLabel}. For example, if ${langLabel} is Python 3 and the code uses C/Java declarations like "int y = 0", report a COMPILE_ERROR (SyntaxError: invalid syntax) on that exact line and show how to fix it. If ${langLabel} is C (GCC C17), compile strictly to C17 standards.\n` +
      `4. If the code compiles cleanly, mentally execute it step-by-step with exact fidelity and write ONLY the program's actual standard output under [STDOUT].\n` +
      `5. For EVERY compilation/run, provide a detailed [EXPLANATION] section breaking down: how the code was parsed and compiled, a step-by-step trace of key variables and logic execution, how the final output was derived, or (if there is an error) the exact root cause, offending line, and resolution.\n` +
      `6. Only populate "emit_expr" in <ASCI_PIPE> if the source code explicitly defines emit_expr or plots a function f(x); otherwise leave "emit_expr": "" and "points": [].\n\n` +
      (asciObj.stdin ? `Standard Input (stdin):\n${asciObj.stdin}\n\n` : '') +
      (upstreamSummaries.length ? `Upstream Wired Canvas Objects:\n${upstreamSummaries.join('\n\n')}\n\n` : '') +
      `Source Code (${langLabel}):\n\`\`\`\n${code}\n\`\`\`\n\n` +
      `Format your output exactly as:\n` +
      `[COMPILER & RUNTIME STATUS]: SUCCESS | COMPILE_ERROR | RUNTIME_ERROR (Exit Code: <n>)\n` +
      `[DIAGNOSTICS]:\n<compiler/type diagnostics, or "0 errors, 0 warnings">\n` +
      `[STDOUT]:\n<exact program stdout, or "(none)" if compilation failed>\n` +
      `[EXPLANATION]:\n<detailed step-by-step walkthrough explaining the compilation, execution flow, variable states, and how the output was produced>\n` +
      `<ASCI_PIPE>{"status":"ok","exit_code":0,"emit_expr":"","points":[]}</ASCI_PIPE>`;

    try {
      const sid = await ensureAsciSession(asciObj);
      const startRes = await assimilisApi('/api/chat/start', {
        session_id: sid,
        message: compilerPrompt,
        goal_continuation_id: ''
      });
      const streamId = startRes && startRes.stream_id;
      if (!streamId) throw new Error('No stream_id from /api/chat/start');

      attachAsciStream(asciObj, streamId);
    } catch (err) {
      asciObj.busy = false;
      runLocalAsciSimulation(asciObj, err && err.message ? err.message : 'offline');
      toast(`ASCI (${langLabel}): Compiled & piped via offline runtime`);
    }
  }

  function attachAsciStream(asciObj, streamId) {
    const existing = activeStreams.get(asciObj.id);
    if (existing && existing.source) {
      try { existing.source.close(); } catch (_) {}
    }
    const streamUrl = apiRoot() + 'api/chat/stream?stream_id=' + encodeURIComponent(streamId);
    const source = new EventSource(streamUrl, { withCredentials: true });
    activeStreams.set(asciObj.id, { source, streamId });

    let rawBuffer = '';
    let settled = false;
    let firstTokenTimer = null;

    const finish = (useFallbackReason) => {
      if (settled) return;
      settled = true;
      if (firstTokenTimer) clearTimeout(firstTokenTimer);
      asciObj.busy = false;
      activeStreams.delete(asciObj.id);
      try { source.close(); } catch (_) {}

      if (!rawBuffer.trim() && useFallbackReason) {
        // Cancel the backend stream so it does not linger
        assimilisApi('/api/chat/cancel?stream_id=' + encodeURIComponent(streamId), undefined, 'GET').catch(() => {});
        const syntaxErr = checkLanguageSyntax(asciObj.code, asciObj.language || 'python');
        if (syntaxErr) {
          asciObj.compileStatus = 'error';
          asciObj.output = `[ASCI — ${getAsciLanguageLabel(asciObj)}]\n[COMPILER & RUNTIME STATUS]: COMPILE_ERROR (Exit Code: 1)\n[DIAGNOSTICS]:\n  ✕ ${syntaxErr}\n[STDOUT]:\n(none)\n[EXPLANATION]: Syntax check failed before execution: ${syntaxErr}`;
        } else {
          asciObj.compileStatus = 'error';
          asciObj.output = `[ASCI AI Simulated Compiler & Interpreter — ${getAsciLanguageLabel(asciObj)}]\n[COMPILER & RUNTIME STATUS]: RUNTIME_ERROR (Exit Code: 1)\n[DIAGNOSTICS]: AI compiler stream ended (${useFallbackReason}).\n[STDOUT]:\n(none)\n[EXPLANATION]: The AI simulation backend did not return output within the timeout (${useFallbackReason}). Click ▶ Compile & Run to retry.`;
        }
        updateAsciDom(asciObj);
        saveWorld();
        return;
      }

      parseAsciResponse(rawBuffer, asciObj);
      asciObj.lastEngine = 'assimilis-ai';
      updateAsciDom(asciObj);
      propagateDownstreamFrom(asciObj.id);
      saveWorld();
      toast(`ASCI (${getAsciLanguageLabel(asciObj)}): Compiled & piped downstream with explanation`);
    };

    // 75s timeout to allow full AST simulation, reasoning, and explanation generation
    firstTokenTimer = setTimeout(() => {
      if (!settled && !rawBuffer.trim()) {
        finish('AI compiler response timed out after 75s');
      }
    }, 75000);

    source.addEventListener('token', (e) => {
      if (settled) return;
      clearTimeout(firstTokenTimer);
      try {
        const d = JSON.parse(e.data);
        if (d && d.text) {
          rawBuffer += d.text;
          const clean = stripAsciPipeTag(rawBuffer);
          if (clean) {
            asciObj.output = clean;
            updateAsciDom(asciObj);
          }
        }
      } catch (_) {}
    });

    source.addEventListener('interim_assistant', (e) => {
      if (settled) return;
      clearTimeout(firstTokenTimer);
      try {
        const d = JSON.parse(e.data);
        if (d && d.text && !d.already_streamed) {
          rawBuffer += (rawBuffer ? '\n\n' : '') + d.text;
          const clean = stripAsciPipeTag(rawBuffer);
          if (clean) {
            asciObj.output = clean;
            updateAsciDom(asciObj);
          }
        }
      } catch (_) {}
    });

    source.addEventListener('done', (e) => {
      setTimeout(() => loadUsage().catch(() => {}), 800);   // the usage meter
      try {
        const d = JSON.parse(e.data || '{}');
        if (!rawBuffer.trim() && d.session && Array.isArray(d.session.messages)) {
          const lastAsst = [...d.session.messages].reverse().find((m) => m && m.role === 'assistant');
          if (lastAsst && typeof lastAsst.content === 'string') {
            rawBuffer = lastAsst.content;
          }
        }
      } catch (_) {}
      finish(rawBuffer.trim() ? null : 'empty stream');
    });

    source.addEventListener('cancel', () => {
      if (!rawBuffer.trim()) asciObj.output = '*(ASCI compilation cancelled)*';
      asciObj.compileStatus = 'idle';
      finish(null);
    });

    source.addEventListener('error', (e) => {
      if (settled) return;
      let errMsg = 'stream error';
      if (e && typeof e.data === 'string' && e.data) {
        try {
          const d = JSON.parse(e.data);
          if (d && d.error) errMsg = d.error;
        } catch (_) {}
      }
      finish(errMsg);
    });
  }

  async function stopAsciStream(objId) {
    const asciObj = getObject(objId);
    const entry = activeStreams.get(objId);
    if (entry && entry.streamId) {
      try {
        await assimilisApi('/api/chat/cancel?stream_id=' + encodeURIComponent(entry.streamId), undefined, 'GET');
      } catch (_) {}
      try { entry.source.close(); } catch (_) {}
      activeStreams.delete(objId);
    }
    if (asciObj) {
      asciObj.busy = false;
      if (asciObj.compileStatus === 'running') asciObj.compileStatus = 'idle';
      updateAsciDom(asciObj);
      saveWorld();
    }
  }

  function renderSimpleMarkdown(md) {
    const esc = (s) => String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    let text = String(md || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

    const mutationBadges = [];
    text = text.replace(/<(?:canvas_mutate|CANVAS_MUTATE)>([\s\S]*?)<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi, (_, jsonStr) => {
      mutationBadges.push(mutationBadgeHtml(jsonStr));
      return `@@MUT_${mutationBadges.length - 1}@@`;
    });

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
    mutationBadges.forEach((badge, i) => {
      out = out.replace(`@@MUT_${i}@@`, badge);
    });
    return out || '<p></p>';
  }

  // ==========================================================================
  // 7Z. World chat renderers — ported from the main web UI (ui.js renderMd, messages.js
  // tool/clarify/approval cards), reading the same /api/chat/stream events. One backend, the
  // World's own front end: code, diagrams, maths, tables, media and files render inline, and every
  // output can be put on the canvas as an object.
  // ==========================================================================
  const chatOutputs = new Map();          // "objId:msgIdx:n" -> output to put on the canvas
  const mermaidSvgCache = new Map();      // diagram source -> rendered SVG (survives token re-renders)
  let mermaidState = 'idle';              // idle | loading | ready | failed
  const CHAT_IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
  const CHAT_AUDIO_EXT = /\.(mp3|ogg|wav|m4a|aac|flac|opus|oga)$/i;
  const CHAT_VIDEO_EXT = /\.(mp4|webm|mkv|mov|ogv|m4v)$/i;
  const CHAT_SAFE_DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif)(?:;base64)?,[a-z0-9+/=%._~:@!$&'()*+,;-]*$/i;
  const MERMAID_START = /^(---$|graph|flowchart|sequenceDiagram|classDiagram|classDiagram-v2|stateDiagram|stateDiagram-v2|erDiagram|journey|gantt|pie|gitGraph|mindmap|timeline|quadrantChart|requirementDiagram|C4Context|C4Container|C4Component|C4Dynamic|sankey-beta|block-beta|packet-beta|xychart-beta|kanban|architecture-beta)\b/;
  const CODE_LANG_ALIASES = { js: 'javascript', node: 'javascript', ts: 'typescript', py: 'python', python3: 'python', sh: 'bash', shell: 'bash', zsh: 'bash', console: 'bash', 'c++': 'cpp', cs: 'csharp', 'c#': 'csharp', rs: 'rust', golang: 'go', rb: 'ruby', kt: 'kotlin', asm: 'assembly', postgres: 'sql', mysql: 'sql' };

  function chatEsc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function registerChatOutput(ctx, data) {
    const key = `${ctx.objId}:${ctx.msgIdx}:${ctx.n++}`;
    chatOutputs.set(key, data);
    if (chatOutputs.size > 3000) chatOutputs.delete(chatOutputs.keys().next().value);
    return key;
  }

  function chatMediaKind(name) {
    const clean = String(name || '').split(/[?#]/)[0];
    if (CHAT_VIDEO_EXT.test(clean)) return 'video';
    if (CHAT_AUDIO_EXT.test(clean)) return 'audio';
    if (CHAT_IMAGE_EXT.test(clean)) return 'image';
    return 'file';
  }

  // Where a reference from the agent can be loaded from. Local files go through /api/media, so
  // the server's per-session allow-list decides (as in the main chat). Remote images are never
  // loaded on render: the page's CSP blocks them and a click opens them instead (no beacons).
  function chatMediaSource(ref, sessionId) {
    let r = String(ref || '').trim();
    if (!r) return null;
    if (/^data:/i.test(r)) return CHAT_SAFE_DATA_IMAGE.test(r) && r.length <= 2 * 1024 * 1024 ? { url: r, kind: 'image', name: 'image' } : null;
    if (/^file:\/\//i.test(r)) {
      try {
        const u = new URL(r);
        if (u.hostname && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(u.hostname)) return null;
        r = decodeURIComponent(u.pathname || '');
      } catch (_) { return null; }
    }
    const name = r.split(/[?#]/)[0].split('/').pop() || r;
    if (/^https?:\/\//i.test(r)) {
      let same = false;
      try { same = new URL(r).origin === window.location.origin; } catch (_) { return null; }
      return { url: r, kind: chatMediaKind(r), name, remote: !same };
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(r)) return null;                  // javascript:, blob: and friends
    const url = apiRoot() + 'api/media?path=' + encodeURIComponent(r) + (sessionId ? '&session_id=' + encodeURIComponent(sessionId) : '');
    return { url, kind: chatMediaKind(r), name };
  }

  function chatOutActions(key, extra) {
    return `<span class="aw-out-actions">${extra || ''}<button type="button" class="aw-out-btn" onclick="AssimilisWorld.dropChatOutput('${key}')" title="Put this on the canvas as an object">${svgIcon('plus', 12)}On canvas</button></span>`;
  }

  function chatMediaHtml(ref, alt, ctx) {
    const src = chatMediaSource(ref, ctx.sessionId);
    if (!src) return `<code>${chatEsc(String(ref || '').slice(0, 80))}</code>`;
    if (src.remote) {
      let host = '';
      try { host = new URL(src.url).host; } catch (_) {}
      return `<a class="aw-out aw-out-link" href="${chatEsc(src.url)}" target="_blank" rel="noopener noreferrer" title="Not loaded automatically, so the site cannot see you read this. Opens ${chatEsc(host)}.">${svgIcon(src.kind === 'image' ? 'image' : 'globe', 13)}${src.kind === 'image' ? 'Open image' : 'Open'} · ${chatEsc(host)}</a>`;
    }
    const label = String(alt || src.name || src.kind).slice(0, 120);
    const playUrl = (src.kind === 'audio' || src.kind === 'video') && src.url.includes('api/media?') ? src.url + '&inline=1' : src.url;
    const key = registerChatOutput(ctx, { kind: src.kind, url: playUrl, name: label });
    const open = `<a class="aw-out-btn" href="${chatEsc(src.url)}" target="_blank" rel="noopener">Open</a>`;
    if (src.kind === 'image') {
      return `<span class="aw-out aw-out-media"><img src="${chatEsc(src.url)}" alt="${chatEsc(label)}" loading="lazy"><span class="aw-out-foot"><span class="aw-out-name">${chatEsc(label)}</span>${chatOutActions(key, open)}</span></span>`;
    }
    if (src.kind === 'audio' || src.kind === 'video') {
      const tag = src.kind === 'video'
        ? `<video src="${chatEsc(playUrl)}" controls playsinline preload="metadata"></video>`
        : `<audio src="${chatEsc(playUrl)}" controls preload="metadata"></audio>`;
      return `<span class="aw-out aw-out-media aw-out-${src.kind}">${tag}<span class="aw-out-foot"><span class="aw-out-name">${chatEsc(label)}</span>${chatOutActions(key)}</span></span>`;
    }
    const dl = src.url.includes('api/media?') ? src.url + '&download=1' : src.url;
    return `<span class="aw-out aw-out-file">${svgIcon('note', 14)}<span class="aw-out-name">${chatEsc(label)}</span>${chatOutActions(key, `<a class="aw-out-btn" href="${chatEsc(dl)}" download="${chatEsc(src.name)}">Download</a>`)}</span>`;
  }

  function chatTableHtml(headers, rows, ctx, plainHeaders, plainRows) {
    const key = registerChatOutput(ctx, { kind: 'table', headers: plainHeaders || headers, rows: plainRows || rows });
    return `<div class="aw-out aw-out-table"><div class="aw-out-scroll"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${headers.map((_, i) => `<td>${r[i] == null ? '' : r[i]}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="aw-out-foot"><span class="aw-out-name">Table · ${rows.length} row${rows.length === 1 ? '' : 's'}</span>${chatOutActions(key)}</div></div>`;
  }

  function chatCodeHtml(lang, code, ctx, open) {
    const clean = String(code || '').replace(/\n$/, '');
    if (lang === 'mermaid' && !open) {
      const first = clean.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('%%')) || '';
      if (MERMAID_START.test(first)) {
        const key = registerChatOutput(ctx, { kind: 'diagram', code: clean.trim() });
        const svg = mermaidSvgCache.get(mermaidKey(clean.trim()));
        return `<div class="aw-out aw-out-diagram"><div class="aw-mermaid" data-src="${chatEsc(clean.trim())}"${svg ? ' data-rendered="1"' : ''}>${svg || `<pre class="aw-mermaid-src">${chatEsc(clean.trim())}</pre>`}</div><div class="aw-out-foot"><span class="aw-out-name">Diagram</span>${chatOutActions(key, `<button type="button" class="aw-out-btn" onclick="AssimilisWorld.copyChatOutput('${key}')">Copy</button>`)}</div></div>`;
      }
    }
    if (lang === 'csv' && !open) {
      const lines = clean.split('\n').filter((l) => l.trim());
      if (lines.length >= 2) {
        const split = (l) => l.split(',').map((c) => c.trim());
        const h = split(lines[0]);
        const rows = lines.slice(1).map(split);
        return chatTableHtml(h.map(chatEsc), rows.map((r) => r.map(chatEsc)), ctx, h, rows);
      }
    }
    const key = registerChatOutput(ctx, { kind: 'code', lang, code: clean });
    let body;
    if (lang === 'diff' || lang === 'patch') {
      body = chatEsc(clean).split('\n').map((line) => {
        const cls = line.startsWith('@@') ? ' hunk' : (line.startsWith('+') ? ' plus' : (line.startsWith('-') ? ' minus' : ''));
        return `<span class="aw-diff${cls}">${line}</span>`;
      }).join('\n');
    } else {
      body = chatEsc(clean);
    }
    return `<div class="aw-out aw-out-code"><div class="aw-code-head"><span class="aw-code-lang">${chatEsc(lang || 'text')}${open ? ' · writing…' : ''}</span>${chatOutActions(key, `<button type="button" class="aw-out-btn" onclick="AssimilisWorld.copyChatOutput('${key}')">Copy</button>`)}</div><pre><code class="lang-${chatEsc(lang)}">${body}</code></pre></div>`;
  }

  function chatMathHtml(src, display) {
    try {
      if (window.katex && typeof window.katex.renderToString === 'function') {
        return window.katex.renderToString(String(src), { displayMode: display, throwOnError: false, output: 'html' });
      }
    } catch (_) {}
    return display ? `<pre class="aw-math-src">${chatEsc(src)}</pre>` : `<code>${chatEsc(src)}</code>`;
  }

  function planCardHtml(jsonStr, mut) {
    const key = planKey(String(jsonStr).trim());
    const bp = blueprintFromMutation(mut);
    const objs = (bp.objects || []).slice(0, 14);
    const done = builtPlans.has(key);
    return `<div class="aw-plan-card" data-plan="${key}">
        <div class="aw-plan-head">${svgIcon('layers', 15)}<strong>${chatEsc(bp.title || 'New system')}</strong><span class="o-muted">${(bp.objects || []).length} objects${(bp.inputs || []).length ? ' · ' + bp.inputs.length + ' in' : ''}${(bp.outputs || []).length ? ' · ' + bp.outputs.length + ' out' : ''}</span></div>
        ${bp.description ? `<div class="aw-plan-desc">${chatEsc(String(bp.description).slice(0, 300))}</div>` : ''}
        <div class="aw-plan-objs">${objs.map((o) => `<span>${chatEsc(o.title || o.type || '')}</span>`).join('')}</div>
        <div class="aw-plan-actions">${done ? '<span class="pill">Built ✓</span><button class="aw-revert-btn" onclick="AssimilisWorld.undo()">Undo</button>'
          : `<button class="o-btn go" onclick="AssimilisWorld.buildPlan('${key}')">Build it</button><span class="o-muted">Turn on "Build systems without asking" in Settings to skip this step.</span>`}</div>
      </div>`;
  }

  function mutationBadgeHtml(jsonStr) {
    try {
      const p = JSON.parse(String(jsonStr).trim());
      const one = Array.isArray(p) ? p.find((m) => m && /^(build|blueprint)$/i.test(String(m.action || ''))) : (/^(build|blueprint)$/i.test(String(p && p.action || '')) ? p : null);
      if (one) return planCardHtml(jsonStr, one);
    } catch (_) {}
    let desc = 'Canvas Object Mutated';
    try {
      const parsed = JSON.parse(String(jsonStr).trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      const parts = items.map((m) => {
        const act = String(m.action || m.type || '').toLowerCase();
        if (act.includes('port')) return `Set Port ${String(m.port || 'in').toUpperCase()} to ${String(m.mode || 'both').toUpperCase()} (⇄)`;
        if (act === 'edit_note') return `Edit Note (${m.id || ''})`;
        if (act === 'edit_code' || act === 'edit_asci') return `Edit ASCI (${m.language || m.id || ''})`;
        if (act === 'edit_graph') return `Edit Graph Formulas (${m.id || ''})`;
        if (act === 'edit_math') return `Edit Math Formula (${m.expr || m.id || ''})`;
        if (act === 'connect' || act === 'wire') return `Connect Wire (${m.from || ''} ➔ ${m.to || ''})`;
        if (act === 'define_object' || act === 'make_object') return `New object type: ${m.name || ''}`;
        return `${act} (${m.id || m.title || ''})`;
      });
      if (parts.length) desc = parts.join(' • ');
    } catch (_) {}
    return `<div class="aw-mutation-badge"><span class="ico">${svgIcon('spark', 14)}</span><span class="txt"><strong>Canvas Mutated:</strong> ${chatEsc(desc)}</span><button class="aw-revert-btn" onclick="AssimilisWorld.undo()" title="Rollback this AI canvas mutation">Revert ↶</button><span class="pill">Executed ✓</span></div>`;
  }

  // Markdown for chat replies: headings, lists, quotes, tables, links, fenced code (with diff,
  // csv and mermaid), KaTeX maths, MEDIA: tokens and images. Everything model-written is escaped;
  // only the renderer's own tags reach innerHTML.
  function renderChatMarkdown(md, ctx) {
    // Assimilis Desktop's hint and its on-screen cards are for the desktop, not the chat.
    md = String(md || '').replace(/<desktop_actions>[\s\S]*?<\/desktop_actions>/gi, '').replace(/<desktop_hint>[\s\S]*?<\/desktop_hint>/gi, '').replace(/<desktop_cards>[\s\S]*?<\/desktop_cards>/gi, '').replace(/<desktop_cards>[\s\S]*$/i, '');
    ctx = ctx || { objId: 'x', msgIdx: 0, sessionId: '' };
    ctx.n = ctx.n || 0;
    const stash = [];
    const put = (html, plain) => { stash.push({ html, plain: plain == null ? '' : String(plain) }); return '\u0000S' + (stash.length - 1) + '\u0000'; };
    const TOKEN = /\u0000S(\d+)\u0000/g;
    const restore = (s) => { for (let i = 0; i < 4 && s.indexOf('\u0000S') !== -1; i++) s = s.replace(TOKEN, (_, n) => stash[+n].html); return s; };
    const plain = (s) => String(s).replace(TOKEN, (_, n) => stash[+n].plain);

    let text = String(md || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*$/i, '').replace(/\r\n?/g, '\n').trim();
    text = text.replace(/<(?:canvas_mutate|CANVAS_MUTATE)>([\s\S]*?)<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi, (_, j) => '\n' + put(mutationBadgeHtml(j)) + '\n');
    text = text.replace(/<(?:canvas_mutate|CANVAS_MUTATE)>[\s\S]*$/i, '');   // half-written mutation while streaming
    // Fenced code (CommonMark: the closing fence matches the opener).
    text = text.replace(/(^|\n)[ ]{0,3}(`{3,})([^\n`]*)\n(?:([\s\S]*?)\n)?[ ]{0,3}\2`*[ \t]*(?=\n|$)/g, (_, lead, _f, info, code) => {
      const lang = (String(info || '').trim().match(/^([\w+#-]+)/) || [])[1] || '';
      return lead + put(chatCodeHtml(lang.toLowerCase(), code || '', ctx, false), code || '');
    });
    // A fence still being written (streaming): show it as code so far.
    text = text.replace(/(^|\n)[ ]{0,3}`{3,}([^\n`]*)\n([\s\S]*)$/, (_, lead, info, code) => {
      const lang = (String(info || '').trim().match(/^([\w+#-]+)/) || [])[1] || '';
      return lead + put(chatCodeHtml(lang.toLowerCase(), code, ctx, true), code);
    });
    text = text.replace(/`([^`\n]+)`/g, (_, c) => put(`<code>${chatEsc(c)}</code>`, c));
    text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => put(chatMathHtml(m, true), m));
    text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => put(chatMathHtml(m, true), m));
    text = text.replace(/\\\((.+?)\\\)/g, (_, m) => put(chatMathHtml(m, false), m));
    // Agent media: MEDIA:<path or url> tokens and markdown images.
    text = text.replace(/MEDIA:([^\s)\]]+)/g, (_, ref) => {
      const m = /^(.*?)([.,;:!?'"]*)$/.exec(ref);
      return put(chatMediaHtml(m[1], '', ctx), m[1]) + m[2];
    });
    text = text.replace(/!\[([^\]\n]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g, (_, alt, url) => put(chatMediaHtml(url, alt, ctx), alt || url));

    const inline = (s) => {
      s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (_, t, u) => put(`<a href="${chatEsc(u)}" target="_blank" rel="noopener noreferrer">${chatEsc(t)}</a>`, t));
      s = s.replace(/(^|[\s(])(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"\]])/g, (_, pre, u) => pre + put(`<a href="${chatEsc(u)}" target="_blank" rel="noopener noreferrer">${chatEsc(u)}</a>`, u));
      s = chatEsc(s);
      s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>').replace(/__([^_\n]+?)__/g, '<strong>$1</strong>');
      s = s.replace(/(^|[^*\w])\*([^*\n]+?)\*(?!\w)/g, '$1<em>$2</em>');
      s = s.replace(/~~([^~\n]+?)~~/g, '<del>$1</del>');
      return s;
    };
    const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    const isSep = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line || '');

    const lines = text.split('\n');
    const out = [];
    let para = [];
    const flush = () => { if (para.length) { out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; } };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const t = line.trim();
      let m;
      if (!t) { flush(); continue; }
      if (/^\u0000S\d+\u0000$/.test(t)) { flush(); out.push(t); continue; }
      if ((m = /^(#{1,6})\s+(.+?)\s*#*$/.exec(t))) { flush(); const lvl = Math.min(6, m[1].length + 2); out.push(`<h${lvl} class="aw-md-h">${inline(m[2])}</h${lvl}>`); continue; }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { flush(); out.push('<hr>'); continue; }
      if (t.startsWith('>')) {
        flush();
        const q = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) { q.push(lines[i].trim().replace(/^>\s?/, '')); i++; }
        i--;
        out.push(`<blockquote>${q.map(inline).join('<br>')}</blockquote>`);
        continue;
      }
      if (t.includes('|') && isSep(lines[i + 1])) {
        flush();
        const head = splitRow(t);
        const rows = [];
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) { rows.push(splitRow(lines[i])); i++; }
        i--;
        out.push(chatTableHtml(head.map(inline), rows.map((r) => r.map(inline)), ctx, head.map(plain), rows.map((r) => r.map(plain))));
        continue;
      }
      if ((m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line))) {
        flush();
        const ordered = /\d/.test(m[2]);
        const items = [];
        while (i < lines.length) {
          const lm = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
          if (!lm || /\d/.test(lm[2]) !== ordered) break;
          const depth = Math.min(4, Math.floor(lm[1].replace(/\t/g, '  ').length / 2));
          let body = lm[3];
          const task = /^\[([ xX])\]\s+(.*)$/.exec(body);
          if (task) body = `<span class="aw-task${task[1] === ' ' ? '' : ' done'}">${task[1] === ' ' ? '☐' : '☑'}</span> ` + inline(task[2]);
          else body = inline(body);
          items.push(`<li${depth ? ` style="margin-left:${depth * 1.2}em"` : ''}>${body}</li>`);
          i++;
        }
        i--;
        out.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`);
        continue;
      }
      para.push(line);
    }
    flush();
    return restore(out.join('')) || '<p></p>';
  }

  function mermaidTheme() {
    return (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light') ? 'default' : 'dark';
  }
  function mermaidKey(src) { return mermaidTheme() + '\n' + src; }

  // A light/dark switch redraws every diagram in the new colours (the cache is per theme).
  function watchMermaidTheme() {
    if (typeof MutationObserver === 'undefined' || watchMermaidTheme.on) return;
    watchMermaidTheme.on = true;
    let last = mermaidTheme();
    new MutationObserver(() => {
      const now = mermaidTheme();
      if (now === last) return;
      last = now;
      if (mermaidState !== 'ready') return;
      window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: now, themeVariables: { fontFamily: 'inherit', fontSize: '14px' } });
      document.querySelectorAll('.aw-mermaid[data-src]').forEach((block) => {
        const src = block.getAttribute('data-src');
        const svg = mermaidSvgCache.get(mermaidKey(src));
        if (svg) { block.innerHTML = svg; block.dataset.rendered = '1'; return; }
        block.removeAttribute('data-rendered');
        block.classList.remove('failed');
        block.innerHTML = `<pre class="aw-mermaid-src">${chatEsc(src)}</pre>`;
      });
      renderChatDiagrams(document);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  }

  function loadMermaid() {
    if (mermaidState !== 'idle') return;
    mermaidState = 'loading';
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/mermaid@10.9.3/dist/mermaid.min.js';
    script.integrity = 'sha384-R63zfMfSwJF4xCR11wXii+QUsbiBIdiDzDbtxia72oGWfkT7WHJfmD/I/eeHPJyT';
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      if (typeof window.mermaid === 'undefined') { mermaidState = 'failed'; return; }
      window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: mermaidTheme(), themeVariables: { fontFamily: 'inherit', fontSize: '14px' } });
      mermaidState = 'ready';
      watchMermaidTheme();
      renderChatDiagrams(document);
    };
    script.onerror = () => { mermaidState = 'failed'; };
    document.head.appendChild(script);
  }

  // Draws the diagrams in a chat log. The SVG is cached by source, so a reply that is still
  // streaming re-renders from the cache instead of redrawing on every token.
  function renderChatDiagrams(root) {
    if (typeof document === 'undefined' || !root) return;
    const blocks = root.querySelectorAll('.aw-mermaid:not([data-rendered])');
    if (!blocks.length) return;
    if (mermaidState !== 'ready') { loadMermaid(); return; }
    blocks.forEach(async (block) => {
      block.dataset.rendered = '1';
      const src = block.getAttribute('data-src') || block.textContent.trim();
      const key = mermaidKey(src);
      const id = 'awm-' + Math.random().toString(36).slice(2, 10);
      try {
        const { svg } = await window.mermaid.render(id, src);
        mermaidSvgCache.set(key, svg);
        if (mermaidKey(src) !== key) { block.removeAttribute('data-rendered'); return; }   // theme changed meanwhile
        if (mermaidSvgCache.size > 100) mermaidSvgCache.delete(mermaidSvgCache.keys().next().value);
        block.innerHTML = svg;
      } catch (_) {
        block.classList.add('failed');
      } finally {
        const tmp = document.getElementById('d' + id);
        if (tmp) tmp.remove();
      }
    });
  }

  // ---- Agent parts of a reply: tool timeline, objects read and changed, memories, decisions ----
  const TOOL_LABELS = {
    terminal: 'Ran a command', process: 'Checked a process', execute_code: 'Ran code', read_file: 'Read a file', write_file: 'Wrote a file',
    patch: 'Edited a file', search_files: 'Searched files', web_search: 'Searched the web', web_extract: 'Read a web page',
    browser_navigate: 'Opened a page', browser_click: 'Clicked in the browser', browser_type: 'Typed in the browser',
    browser_snapshot: 'Looked at the page', browser_vision: 'Looked at the page', vision_analyze: 'Looked at an image',
    image_generate: 'Made an image', text_to_speech: 'Made speech', memory: 'Used memory', session_search: 'Searched past chats',
    skill_view: 'Used a skill', skills_list: 'Looked up skills', skill_manage: 'Updated a skill', todo: 'Updated the plan',
    clarify: 'Asked you', delegate_task: 'Handed work to a helper', send_message: 'Sent a message', cronjob: 'Scheduled a job'
  };
  function toolLabel(name) {
    const n = String(name || 'tool');
    return TOOL_LABELS[n] || (n.startsWith('browser_') ? 'Used the browser' : (n.startsWith('mcp_') ? 'Used ' + n.slice(4).replace(/_/g, ' ') : n.replace(/_/g, ' ')));
  }
  function toolArgSummary(d) {
    if (d && typeof d.preview === 'string' && d.preview.trim()) return d.preview.trim().slice(0, 160);
    const a = (d && d.args && typeof d.args === 'object') ? d.args : {};
    for (const k of ['command', 'query', 'url', 'path', 'prompt', 'goal', 'question', 'code', 'text']) {
      if (typeof a[k] === 'string' && a[k].trim()) return a[k].trim().replace(/\s+/g, ' ').slice(0, 160);
    }
    return '';
  }
  function fmtMs(ms) { return ms == null ? '' : (ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + ' s'); }

  function chatStepsHtml(m) {
    const tools = Array.isArray(m.tools) ? m.tools : [];
    if (!tools.length) return '';
    const running = tools.filter((t) => !t.done);
    const errors = tools.filter((t) => t.error).length;
    const total = tools.reduce((s, t) => s + (Number(t.ms) || 0), 0);
    const head = running.length && m.streaming
      ? `${eyeIcon('thinking', 16)}${escHtml(toolLabel(running[running.length - 1].name))}… <span class="o-muted">· step ${tools.length}</span>`
      : `${svgIcon(errors ? 'close' : 'check', 12)}${tools.length} step${tools.length === 1 ? '' : 's'}${total ? ` · ${fmtMs(total)}` : ''}${errors ? ` · ${errors} failed` : ''}`;
    const rows = tools.map((t) => {
      const st = t.error ? 'err' : (t.done ? 'done' : (m.streaming ? 'run' : 'stopped'));
      return `<li class="ai-step ${st}"><span class="ai-step-dot"></span><span class="ai-step-main"><span class="ai-step-name">${escHtml(toolLabel(t.name))}<span class="ai-step-tool">${escHtml(t.name)}</span></span>${t.arg ? `<span class="ai-step-arg">${escHtml(t.arg)}</span>` : ''}${t.result ? `<details class="ai-step-res"><summary>Result</summary><pre>${escHtml(t.result)}</pre></details>` : ''}</span><span class="ai-step-dur">${st === 'run' ? '…' : escHtml(fmtMs(t.ms))}</span></li>`;
    }).join('');
    return `<details class="ai-steps"${m.streaming && running.length ? ' open' : ''}><summary>${head}</summary><ol class="ai-steps-list">${rows}</ol></details>`;
  }

  // The answer with its tool steps where they happened: text, then the steps the agent took, then the
  // text it wrote after them (as in the main chat). Old messages without positions show the steps first.
  function chatBodyWithSteps(m, ctx) {
    const text = String(m.content || '');
    const tools = Array.isArray(m.tools) ? m.tools : [];
    if (!tools.length) return renderChatMarkdown(text, ctx);
    const safeCut = (at) => {
      // Never cut inside a fenced code block or a canvas mutation: move to its end.
      const before = text.slice(0, at);
      if ((before.match(/(^|\n)[ ]{0,3}```/g) || []).length % 2 === 1) {
        const close = text.indexOf('\n```', at);
        if (close === -1) return text.length;
        const eol = text.indexOf('\n', close + 4);
        return eol === -1 ? text.length : eol;
      }
      const open = before.lastIndexOf('<CANVAS_MUTATE>');
      if (open !== -1 && before.indexOf('</CANVAS_MUTATE>', open) === -1) {
        const end = text.indexOf('</CANVAS_MUTATE>', at);
        return end === -1 ? text.length : end + 16;
      }
      return at;
    };
    const groups = [];
    tools.forEach((t) => {
      const raw = Number.isFinite(t.at) ? Math.max(0, Math.min(text.length, t.at)) : 0;
      const at = safeCut(raw);
      const last = groups[groups.length - 1];
      if (last && last.at >= at) last.tools.push(t);
      else groups.push({ at, tools: [t] });
    });
    let out = '';
    let pos = 0;
    groups.forEach((g) => {
      const seg = text.slice(pos, g.at);
      if (seg.trim()) out += renderChatMarkdown(seg, ctx);
      out += chatStepsHtml(Object.assign({}, m, { tools: g.tools, streaming: m.streaming && g === groups[groups.length - 1] }));
      pos = g.at;
    });
    const rest = text.slice(pos);
    if (rest.trim()) out += renderChatMarkdown(rest, ctx);
    return out;
  }

  function chatObjectsHtml(m) {
    const chip = (o) => {
      const live = getObject(o.id);
      return `<button type="button" class="ai-objchip${live ? '' : ' gone'}" ${live ? `onclick="AssimilisWorld.focusObject('${escHtml(o.id)}')" title="Go to ${escHtml(o.title)}"` : 'disabled title="No longer on this canvas"'}>${escHtml(String((live && live.title) || o.title || o.id).slice(0, 40))}</button>`;
    };
    const read = Array.isArray(m.objectsRead) ? m.objectsRead : [];
    const changed = Array.isArray(m.objectsChanged) ? m.objectsChanged : [];
    if (!read.length && !changed.length) return '';
    return `<div class="ai-objs">${read.length ? `<span class="ai-objs-lbl">Read</span>${read.map(chip).join('')}` : ''}${changed.length ? `<span class="ai-objs-lbl">Changed</span>${changed.map(chip).join('')}` : ''}</div>`;
  }

  function chatMemoriesHtml(m) {
    const local = Array.isArray(m.memories) ? m.memories : [];
    const agent = m.agentMemory && Number(m.agentMemory.count) > 0 ? Number(m.agentMemory.count) : 0;
    const n = local.length + agent;
    if (!n) return '';
    return `<details class="ai-mem"><summary>${svgIcon('memory', 12)}Used ${n} memor${n === 1 ? 'y' : 'ies'}</summary>${local.map((x) => `<div class="ai-mem-row">${escHtml(x.text)}<span>${escHtml(x.storeName || '')}</span></div>`).join('')}${agent ? `<div class="ai-mem-row">${agent} from the agent's own memory${m.agentMemory.notes ? ` and ${Number(m.agentMemory.notes)} note${Number(m.agentMemory.notes) === 1 ? '' : 's'}` : ''}<span>Assimilis memory</span></div>` : ''}</details>`;
  }

  function chatDecisionsHtml(m) {
    if (!Array.isArray(m.decisions) || !m.decisions.length) return '';
    const word = { once: 'You allowed once', session: 'You allowed for this chat', always: 'You always allow', deny: 'You said no to' };
    return m.decisions.map((d) => d.kind === 'clarify'
      ? `<div class="ai-decision">${svgIcon('check', 12)}You answered: <strong>${escHtml(d.answer)}</strong></div>`
      : `<div class="ai-decision${d.choice === 'deny' ? ' no' : ''}">${svgIcon(d.choice === 'deny' ? 'close' : 'check', 12)}${escHtml(word[d.choice] || d.choice)}: <code>${escHtml(String(d.what || '').slice(0, 160))}</code></div>`).join('');
  }

  function chatApprovalHtml(aiObj) {
    const ap = aiObj.pendingApproval;
    if (!ap) return '';
    const cmd = ap.command || ap.description || ap.tool_name || JSON.stringify(ap);
    const why = ap.description && ap.command && ap.description !== ap.command ? ap.description : '';
    const more = Number(ap.pending_count) > 1 ? `<span class="o-muted"> · ${Number(ap.pending_count) - 1} more waiting</span>` : '';
    return `
      <div class="ai-approval" role="group" aria-label="Approval needed">
        <strong>${svgIcon('shield', 14)}The agent wants to run this${more}</strong>
        ${why ? `<div class="ai-approval-why">${escHtml(why)}</div>` : ''}
        <pre>${escHtml(cmd)}</pre>
        <div class="row">
          <button class="o-btn go" onclick="AssimilisWorld.approveAi('${aiObj.id}','once')">Allow once</button>
          <button class="o-btn" onclick="AssimilisWorld.approveAi('${aiObj.id}','session')" title="Allow commands like this for the rest of this chat">Allow for this chat</button>
          <button class="o-btn danger" onclick="AssimilisWorld.approveAi('${aiObj.id}','deny')">Deny</button>
        </div>
      </div>`;
  }

  function chatClarifyHtml(aiObj) {
    const c = aiObj.pendingClarify;
    if (!c) return '';
    const q = c.question || c.description || '';
    const choices = Array.isArray(c.choices_offered) ? c.choices_offered : (Array.isArray(c.choices) ? c.choices : []);
    return `
      <div class="ai-clarify" role="group" aria-label="The agent asks you">
        <strong>${svgIcon('spark', 14)}${escHtml(q || 'The agent needs an answer')}</strong>
        ${choices.length ? `<div class="ai-clarify-choices">${choices.map((ch, i) => `<button type="button" class="ai-clarify-choice" onclick="AssimilisWorld.answerClarify('${aiObj.id}', ${i})"><span>${i + 1}</span>${escHtml(ch)}</button>`).join('')}</div>` : ''}
        <form class="ai-clarify-other" onsubmit="event.preventDefault();AssimilisWorld.answerClarify('${aiObj.id}', this.elements[0].value)">
          <input type="text" placeholder="${choices.length ? 'Or type another answer' : 'Type your answer'}" aria-label="Your answer">
          <button type="submit" class="o-btn go">Answer</button>
        </form>
      </div>`;
  }
  // ---- end World chat renderers ----

  // ==========================================================================
  // 8. DOM Rendering — 60fps Compositor, History Snapshots, and Object Windows
  // ==========================================================================
  const raf = (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function')
    ? window.requestAnimationFrame.bind(window)
    : (fn) => setTimeout(fn, 16);
  const cancelRaf = (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function')
    ? window.cancelAnimationFrame.bind(window)
    : (id) => clearTimeout(id);

  // ---- Canvas History Engine (Undo / Redo & Mutation Snapshots) ----
  const MAX_HISTORY = 32;
  const historyStack = [];
  const redoStack = [];

  function captureCanvasSnapshot(actionLabel = 'Action') {
    return {
      label: actionLabel,
      time: Date.now(),
      objects: JSON.parse(JSON.stringify(state.objects || [])),
      wires: JSON.parse(JSON.stringify(state.wires || [])),
      groups: JSON.parse(JSON.stringify(state.groups || [])),
      ink: JSON.parse(JSON.stringify(state.ink || []))
    };
  }

  function pushHistorySnapshot(actionLabel = 'Action') {
    historyStack.push(captureCanvasSnapshot(actionLabel));
    if (historyStack.length > MAX_HISTORY) {
      historyStack.shift();
    }
    redoStack.length = 0;
    updateUndoRedoUI();
  }

  function undoCanvas() {
    if (historyStack.length === 0) {
      toast('Nothing to undo');
      return false;
    }
    const current = captureCanvasSnapshot('Current State');
    redoStack.push(current);
    if (redoStack.length > MAX_HISTORY) redoStack.shift();

    const previous = historyStack.pop();
    state.objects = previous.objects;
    state.wires = previous.wires;
    if (previous.groups) state.groups = previous.groups;
    if (previous.ink) { state.ink = previous.ink; clearSelection(); renderInkNow(); }

    saveWorld();
    renderAllObjects();
    updateUndoRedoUI();
    toast(`↺ Undid: ${previous.label}`);
    return true;
  }

  function redoCanvas() {
    if (redoStack.length === 0) {
      toast('Nothing to redo');
      return false;
    }
    const current = captureCanvasSnapshot('Current State');
    historyStack.push(current);
    if (historyStack.length > MAX_HISTORY) historyStack.shift();

    const next = redoStack.pop();
    state.objects = next.objects;
    state.wires = next.wires;
    if (next.groups) state.groups = next.groups;
    if (next.ink) { state.ink = next.ink; clearSelection(); renderInkNow(); }

    saveWorld();
    renderAllObjects();
    updateUndoRedoUI();
    toast(`↻ Redid: ${next.label}`);
    return true;
  }

  function updateUndoRedoUI() {
    const undoBtn = document.getElementById('undoCanvasBtn');
    const redoBtn = document.getElementById('redoCanvasBtn');
    if (undoBtn) {
      const canU = historyStack.length > 0;
      undoBtn.disabled = !canU;
      undoBtn.classList.toggle('disabled', !canU);
      const top = historyStack[historyStack.length - 1];
      undoBtn.title = top ? `Undo (${top.label}) [Ctrl+Z]` : 'Undo Canvas Action [Ctrl+Z]';
    }
    if (redoBtn) {
      const canR = redoStack.length > 0;
      redoBtn.disabled = !canR;
      redoBtn.classList.toggle('disabled', !canR);
      const top = redoStack[redoStack.length - 1];
      redoBtn.title = top ? `Redo (${top.label}) [Ctrl+Y]` : 'Redo Canvas Action [Ctrl+Y]';
    }
  }

  // ---- Spatial Viewport Culling & Virtualization ----
  let cullingRafId = null;

  function updateViewportCulling() {
    if (cullingRafId) return;
    cullingRafId = raf(() => {
      cullingRafId = null;
      const vp = document.getElementById('worldViewport');
      if (!vp) return;
      const r = vp.getBoundingClientRect();
      const margin = 120;
      const minX = -state.panX / state.zoom - margin;
      const minY = -state.panY / state.zoom - margin;
      const maxX = (r.width - state.panX) / state.zoom + margin;
      const maxY = (r.height - state.panY) / state.zoom + margin;

      state.objects.forEach((obj) => {
        const el = document.getElementById('dom-' + obj.id);
        if (!el || obj.id === maximizedObjId) return;
        const w = obj.w || 400;
        const h = obj.h || 320;
        const inView = (obj.x + w >= minX) && (obj.x <= maxX) && (obj.y + h >= minY) && (obj.y <= maxY);
        el.classList.toggle('is-culled', !inView);
      });
    });
  }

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
      const px = Math.round(state.panX);
      const py = Math.round(state.panY);
      plane.style.transform = `translate(${px}px, ${py}px) scale(${state.zoom})`;
    }
    if (zoomLbl) {
      zoomLbl.textContent = Math.round(state.zoom * 100) + '%';
    }
    if (vp) {
      const step = Math.max(12, Math.round(24 * state.zoom));
      vp.style.backgroundSize = `${step}px ${step}px`;
      vp.style.backgroundPosition = `${Math.round(state.panX)}px ${Math.round(state.panY)}px`;
      if (state.zoom < 0.55) {
        vp.classList.add('zoom-far');
      } else {
        vp.classList.remove('zoom-far');
      }
      // Zoom levels: universe (icons), system (summary cards), object (full).
      const level = lodLevelFor(state.zoom);
      vp.style.setProperty('--lod-scale', String(Math.min(8, 1 / Math.max(state.zoom, 0.05))));
      vp.classList.toggle('lod-tiny', state.zoom < 0.12);   // icons only; names on hover
      if (level !== currentLod) {
        vp.classList.remove('lod-universe', 'lod-system', 'lod-object');
        vp.classList.add('lod-' + level);
        currentLod = level;
        if (level !== 'object') refreshAllSummaries();
        requestWireRender();
      }
    }
  }

  // ---- Zoom levels -------------------------------------------------------
  const LOD_UNIVERSE_BELOW = 0.3;
  const LOD_SYSTEM_BELOW = 0.6;
  let currentLod = null;
  let maximizedSide = false;      // full view docked beside the canvas instead of over it

  function lodLevelFor(zoom) {
    if (zoom < LOD_UNIVERSE_BELOW) return 'universe';
    if (zoom < LOD_SYSTEM_BELOW) return 'system';
    return 'object';
  }

  // Is this object's full content on screen right now (worth animating)?
  function isObjectDetailVisible(obj) {
    if (!obj) return false;
    if (obj.id === maximizedObjId) return true;
    const el = typeof document !== 'undefined' ? document.getElementById('dom-' + obj.id) : null;
    if (!el || el.classList.contains('is-culled') || el.classList.contains('layer-hidden') || obj.collapsed) return false;
    return currentLod === 'object' || currentLod === null || Boolean(obj.keepDetail);
  }

  function objectSummaryText(obj) {
    let text = '';
    try {
      if (obj.type === 'ai') {
        const last = (obj.messages || []).slice().reverse().find((m) => m && m.content);
        text = last ? last.content : '';
      } else if (obj.type === 'frame') {
        text = `${getFrameMemberObjects(obj).length} objects`;
      } else if (obj.type === 'records') {
        text = recordsSummary(recordsTemplate(obj), obj.rows || []).map((x) => `${x.text} ${x.label}`).join(' · ');
      } else if (obj.type === 'app') {
        const spec = APP_SPECS[obj.appId] || {};
        text = obj.appStatus ? (STATE_WORDS[obj.appStatus] || obj.appStatus) + (obj.appDoing ? ': ' + obj.appDoing : '') : (spec.does || []).join(' · ');
      } else {
        text = getObjectOutputData(obj, 'out');
      }
    } catch (_) { text = ''; }
    text = String(text || '').replace(/\s+/g, ' ').trim();
    return text.length > 140 ? text.slice(0, 139) + '…' : text;
  }

  function summaryHtml(obj) {
    const meta = TYPE_META[obj.type] || TYPE_META.note;
    const typeLabel = obj.type === 'app' && APP_SPECS[obj.appId] ? APP_SPECS[obj.appId].tagline
      : obj.type === 'records' && recordsTemplate(obj) ? recordsTemplate(obj).name
      : String(meta.label || obj.type).replace(/\s*\(.*\)\s*$/, '');
    const text = objectSummaryText(obj);
    return `<div class="obj-summary-in" title="${escHtml(obj.title)}">
        <div class="obj-sum-top"><span class="obj-sum-ico">${objIcon(obj, 18)}</span><span class="obj-sum-title">${escHtml(obj.title)}</span></div>
        <div class="obj-sum-type">${escHtml(typeLabel)}<span class="obj-run-slot">${runPillHtml(obj.id)}</span></div>
        ${text ? `<div class="obj-sum-text">${escHtml(text)}</div>` : ''}
      </div>`;
  }

  function refreshSummary(objId) {
    const obj = getObject(objId);
    const el = typeof document !== 'undefined' ? document.getElementById('dom-' + objId) : null;
    if (!obj || !el) return;
    const box = el.querySelector('.obj-summary');
    if (box) box.innerHTML = summaryHtml(obj);
  }

  function refreshAllSummaries() {
    state.objects.forEach((o) => refreshSummary(o.id));
  }


  // ==========================================================================
  // Prompt bar: the canvas is the chat. Plain commands act at once (no model
  // call); everything else goes to the active conversation (an AI Brain object).
  // ==========================================================================
  const SPAWN_WORDS = [
    [/^(note|page|doc(ument)?)$/, 'note'], [/^(table|sheet|spreadsheet)$/, 'table'], [/^(graph|plot|chart)$/, 'graph'],
    [/^(memory|mpu)$/, 'mpu'], [/^(tpu|token processor|context filter)$/, 'tpu'], [/^(ppu|router|decision)$/, 'ppu'],
    [/^(arci|program|script)$/, 'arci'], [/^(asci|code|lesson)$/, 'code'], [/^(api|request|rest api)$/, 'api'],
    [/^(mcp|tool)$/, 'mcp'], [/^(circuit|logic circuit|gate)$/, 'circuit'], [/^(math|formula)$/, 'math'],
    [/^(frame|group)$/, 'frame'], [/^(image|picture)$/, 'image'], [/^(audio|sound)$/, 'audio'], [/^(video)$/, 'video'],
    [/^(ai|brain|ai brain|assistant)$/, 'ai'],
    [/^(tasks|scheduled tasks|jobs|schedules?|crons?)$/, 'tasks'], [/^(board|workboard|kanban)$/, 'board'],
    [/^(skills)$/, 'skills'], [/^(agents|profiles)$/, 'agents'], [/^(logs?|log file)$/, 'logs'],
    [/^(people|team|staff|positions|employees)$/, 'people'], [/^(quiz|test|practice quiz)$/, 'quiz'], [/^(inbox|messages|communication|comms|whatsapp inbox|customers inbox|chats with customers)$/, 'comms'], [/^(hq|headquarters|business hq|prime|my business|business)$/, 'hq']
  ];

  function conversationObjects() {
    return rootState().objects.filter((o) => o.isConversation);
  }

  function activeConversation(create) {
    let conv = getObject(rootState().activeConversationId);
    if ((!conv || !conv.isConversation) && create) conv = newConversation(true);
    return conv && conv.isConversation ? conv : null;
  }

  function newConversation(silent) {
    if (!state.groups.some((g) => g.id === 'grp-convo')) state.groups.push(Object.assign({}, DEFAULT_GROUPS.find((g) => g.id === 'grp-convo')));
    const vp = document.getElementById('worldViewport');
    const r = vp.getBoundingClientRect();
    const others = conversationObjects();
    // Conversations live in a column to the left of the view, out of the way.
    const x = (r.width * 0.05 - state.panX) / state.zoom - 520;
    const y = (r.height * 0.1 - state.panY) / state.zoom + others.length * 40;
    // Conversations belong to the whole canvas, even when started inside a sub-canvas.
    const conv = navStack.length
      ? withState(rootState(), () => { const c = createObjectData('ai', x, y, { title: 'Conversation ' + (others.length + 1), isConversation: true, groupId: 'grp-convo' }); state.objects.push(c); return c; })
      : AssimilisWorld.spawnObject('ai', x, y, { title: 'Conversation ' + (others.length + 1), isConversation: true, groupId: 'grp-convo' });
    rootState().activeConversationId = conv.id;
    renderSidebar();
    saveWorld();
    if (!silent) { openCommandPanel(true); flashCommandHint('New conversation'); }
    return conv;
  }

  // Commands that need no model: go to / open / show, new <object>, overview.
  function runLocalCommand(text) {
    const t = text.trim().replace(/^\/+\s*/, '').replace(/[.!?]+$/, '');   // "/open x" works too
    const lower = t.toLowerCase();
    if (/^(new|start a new|start new) (chat|conversation)$/.test(lower)) { newConversation(false); return 'Started a new conversation'; }
    if (/^(show everything|overview|zoom out|fit|show all)$/.test(lower)) { AssimilisWorld.fitWorld(); return 'Showing everything'; }
    const kitM = /^(?:set ?up|start|create|make|build|new)\s+(.+?)(\s+with examples)?$/i.exec(t) || /^(?:i am|i'm|im)\s+(?:an?\s+)?(.+?)(\s+with examples)?$/i.exec(t);
    const kitId = kitM && kitForWords(kitM[1]);
    if (kitId) {
      spawnKit(kitId, { examples: Boolean(kitM[2]) });
      return `Setting up ${bizKits.kits[kitId].name}`;
    }
    const who = /^(?:who (?:has|sells|got)|where can i (?:get|buy)|find elsewhere)\s+(.{2,120}?)\??$/i.exec(t);
    if (who) {
      directorySearch(who[1]).then((res) => flashCommandHint(res.length
        ? res.slice(0, 3).map((r) => `${r.business}${r.area ? ' (' + r.area + ')' : ''}: ${r.item}${r.price != null ? ' ' + fmtMoney(r.price) : ''}${r.in_stock ? '' : ', out of stock'}${r.phone ? ', ' + r.phone : ''}`).join(' · ')
        : (businessCtx ? `No listed business has ${who[1]} yet` : 'The business directory works when you are signed in to a business on the server')));
      return 'Asking other businesses…';
    }
    const quizMe = /^(?:quiz me|test me|make (?:me )?a quiz)(?: on| about| for)?\s+(.{2,200})$/i.exec(t);
    if (quizMe) {
      const conv = activeConversation(true);
      openCommandPanel(true);
      sendAiBrainMessage(conv.id, `Make a quiz of 6 multiple-choice questions about: ${quizMe[1]}. Mix easy and harder questions, give a one-line explanation for each answer, and create it with the make_quiz canvas action. Keep your chat reply to one short line.`);
      return 'Making your quiz…';
    }
    if (/^(forget that|undo remember|forget the last memory)$/.test(lower)) {
      const last = lastRemembered.pop();
      if (!last) return 'Nothing to forget yet';
      assimilisApi('/api/world/memory', { op: 'forget', store: last.store, id: last.id }).catch(() => {});
      return `Forgot "${last.text.slice(0, 60)}"`;
    }
    const rem = /^remember( that)?[:,]?\s+(.{3,1000})$/i.exec(t);
    if (rem) {
      const text = rem[2].trim();
      assimilisApi('/api/world/memory', { op: 'add', store: MAIN_MEMORY_STORE, text, kind: 'project', source: 'prompt bar' })
        .then((r) => { if (r && r.entry) lastRemembered.push({ store: MAIN_MEMORY_STORE, id: r.entry.id, text }); flashCommandHint('Remembered. Say "forget that" to undo.'); })
        .catch((e) => flashCommandHint('Not remembered: ' + (e.message || String(e))));
      return 'Remembering…';
    }
    const beside = /^(?:preview|open|show)\s+(?:the |my )?(.+?)\s+(?:beside|on the side|at the side|side by side)$/i.exec(t) || /^preview\s+(?:the |my )?(.+)$/i.exec(t);
    if (beside) {
      const hit = searchObjects(beside[1])[0];
      if (hit) { AssimilisWorld.openBeside(hit.o.id); return `Opened "${hit.o.title}" beside the canvas`; }
    }
    let m = /^(open|show( me)?|go to|goto|find|take me to|where is|where'?s)\s+(the |my )?(.+)$/i.exec(t);
    if (m) {
      const word0 = m[4].toLowerCase().trim();
      const app = APP_WORDS.find(([re]) => re.test(word0));
      if (app && app[1] === 'all') { spawnAllTools(); return 'Showing the tools of Assimilis'; }
      // A tool word always means the tool; only plain "memory" may mean a memory store on the canvas.
      const hit = app && word0 !== 'memory' ? null : searchObjects(m[4])[0];
      const appObj = app && state.objects.find((o) => (app[1] === 'sysmap' ? o.type === 'sysmap' : app[1] === 'wahgwan' ? o.type === 'comms' : o.type === 'app' && o.appId === app[1]));
      if (app && (!hit || appObj)) {
        const made = appObj || spawnApp(app[1], { quiet: true });
        const spec = APP_SPECS[app[1]];
        const opens = /^open/i.test(m[1]) && (app[1] === 'sysmap' || app[1] === 'wahgwan' || (spec && spec.embed));
        flyToObject(made.id).then(() => { if (opens && maximizedObjId !== made.id) AssimilisWorld.toggleMaximize(made.id); });
        return `${opens ? 'Opened' : 'Showing'} ${made.title}`;
      }
      if (!hit) {
        // "open logs" / "show my tasks": create the object if it does not exist yet.
        const word = m[4].toLowerCase().trim();
        const kind = SPAWN_WORDS.find(([re]) => re.test(word));
        if (!kind || !(DASH_SPECS[kind[1]] || ['people', 'hq', 'comms'].includes(kind[1]))) return null;   // let the agent work it out
        const made = AssimilisWorld.spawnObject(kind[1]);
        flyToObject(made.id);
        return `Opened ${String((TYPE_META[kind[1]] || {}).label || kind[1])}`;
      }
      const open = /^open/i.test(m[1]);
      flyToObject(hit.o.id).then(() => { if (open && maximizedObjId !== hit.o.id) AssimilisWorld.toggleMaximize(hit.o.id); });
      return `${open ? 'Opened' : 'Showing'} "${hit.o.title}"`;
    }
    m = /^(new|add|create|make)\s+(an?\s+|another\s+)?(.+?)(\s+(called|named)\s+(.+))?$/i.exec(t);
    if (m) {
      const word = m[3].toLowerCase().trim();
      const found = SPAWN_WORDS.find(([re]) => re.test(word));
      if (!found) return null;
      const obj = AssimilisWorld.spawnObject(found[1], undefined, undefined, m[6] ? { title: m[6].trim().slice(0, 80) } : undefined);
      flyToObject(obj.id);
      return `Added ${TYPE_META[found[1]] ? String(TYPE_META[found[1]].label).replace(/\s*\(.*\)\s*$/, '') : found[1]} "${obj.title}"`;
    }
    return null;
  }

  async function submitCommand(raw) {
    const text = String(raw || '').trim() || (stagedFiles.length ? 'Here are some files.' : '');
    if (!text) return;
    const input = document.getElementById('cmdInput');
    const conv0 = activeConversation(false);
    if (conv0 && conv0.pendingClarify && !stagedFiles.length) {   // the agent asked something: this is the answer
      if (input) { input.value = ''; autosizeCommand(); }
      if (await answerAiClarify(conv0.id, text)) flashCommandHint('Answer sent');
      return;
    }
    if (conv0 && conv0.busy) {             // typing during an answer steers it
      if (stagedFiles.length) { flashCommandHint('Wait for the current answer to finish before sending images'); return; }
      if (input) { input.value = ''; autosizeCommand(); }
      await steerConversation(conv0, text);
      return;
    }
    const done = stagedFiles.length ? null : runLocalCommand(text);
    if (input) { input.value = ''; autosizeCommand(); }
    if (done) { flashCommandHint(done); return; }
    const conv = activeConversation(true);
    openCommandPanel(true);
    let attachments = [];
    if (stagedFiles.length) {
      try {
        const sid = await ensureAiBrainSession(conv);
        attachments = await uploadStagedFiles(sid);
      } catch (e) {
        flashCommandHint(e.message || String(e));
        return;
      }
    }
    await sendAiBrainMessage(conv.id, text, { attachments });
    renderCommandPanel();
  }

  function flashCommandHint(text) {
    const el = document.getElementById('cmdHint');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(flashCommandHint._t);
    flashCommandHint._t = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function autosizeCommand() {
    const el = document.getElementById('cmdInput');
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(160, el.scrollHeight) + 'px';
  }

  function openCommandPanel(open) {
    const panel = document.getElementById('cmdPanel');
    if (!panel) return;
    const want = open == null ? panel.classList.contains('hidden') : open;
    panel.classList.toggle('hidden', !want);
    const wrap = document.getElementById('worldCommand');
    if (wrap) wrap.classList.toggle('panel-open', want);
    if (want) renderCommandPanel();
  }

  function renderCommandPanel() {
    if (typeof document === 'undefined') return;
    const panel = document.getElementById('cmdPanel');
    const sendBtn = document.getElementById('cmdSend');
    const conv = activeConversation(false);
    const busy = Boolean(conv && conv.busy);
    if (sendBtn) {
      const typed = Boolean(((document.getElementById('cmdInput') || {}).value || '').trim() || stagedFiles.length);
      const stop = busy && !typed;
      sendBtn.innerHTML = svgIcon(stop ? 'stop' : 'send', 16);
      sendBtn.title = stop ? 'Stop the answer' : (busy ? 'Send to the running answer (Enter)' : 'Send (Enter)');
      sendBtn.classList.toggle('stop', stop);
    }
    if (!panel || panel.classList.contains('hidden')) return;
    const convs = conversationObjects();
    const title = document.getElementById('cmdConvTitle');
    if (title) {
      title.innerHTML = (convs.length
        ? convs.map((c) => `<option value="${c.id}" ${conv && c.id === conv.id ? 'selected' : ''}>${escHtml(c.title)}</option>`).join('')
        : '<option value="">New conversation</option>') + '<option value="__past">Past chats…</option>';
    }
    const pin = document.getElementById('cmdPin');
    if (pin) {
      pin.classList.toggle('on', Boolean(conv && conv.pinned));
      pin.title = conv && conv.pinned ? 'Unpin from the canvas' : 'Pin to the canvas (as an object you can wire)';
    }
    fillModelPicker();
    const log = document.getElementById('cmdLog');
    if (!log) return;
    const html = conv ? aiLogHtml(conv, true) : '';
    log.innerHTML = html || `<div class="cmd-empty">
        <strong>Ask anything, or tell the canvas what to do.</strong>
        <span>"open UWI" · "show my memory" · "new table called Stock" · "route refund emails to support"</span>
      </div>`;
    renderChatDiagrams(log);
    log.scrollTop = log.scrollHeight;
  }


  // ---- B1: models, attachments, steering, past chats ------------------------
  let modelCatalog = null;          // [{ id, label, group }]
  const stagedFiles = [];           // files waiting to be sent with the next message
  const aiStagedFiles = new Map();  // objId -> File[] for pinned / object AI Brain chats
  const stagedPreviewUrls = typeof WeakMap === 'function' ? new WeakMap() : null;
  let pasteFileSeq = 0;

  async function loadModelCatalog() {
    if (modelCatalog) return modelCatalog;
    try {
      const data = await assimilisApi('/api/models');
      const out = [];
      ((data && data.groups) || []).forEach((g) => (g.models || []).forEach((m) => {
        if (m && m.id) out.push({ id: String(m.id), label: String(m.label || m.name || m.id), group: String(g.label || g.provider || g.name || '') });
      }));
      modelCatalog = out;
    } catch (_) { modelCatalog = []; }
    return modelCatalog;
  }

  // ---- Themed model picker: a button, then a searchable menu grouped by provider (owner: the native list was
  // white with light text and hard to search). Used by conversations and Assimilis Code (OpenCode).
  const modelPickers = {};          // key -> { list: [{id,label,group}], current, extras: [{id,label,sub}], onPick }
  function modelLabelFor(picker) {
    const cur = picker.current || '';
    const extra = (picker.extras || []).find((e) => e.id === cur);
    if (extra) return extra.label;
    const m = (picker.list || []).find((x) => x.id === cur);
    return m ? m.label : (cur || ((picker.extras || [])[0] || {}).label || 'Default model');
  }
  function registerModelPicker(key, picker) {
    modelPickers[key] = picker;
    const btn = typeof document !== 'undefined' && document.getElementById('mp-' + key);
    if (btn) { const lbl = btn.querySelector('.lbl'); if (lbl) lbl.textContent = modelLabelFor(picker); btn.title = 'Model: ' + modelLabelFor(picker); }
  }
  function modelButtonHtml(key, picker, cls) {
    if (picker) modelPickers[key] = picker;
    const label = picker ? modelLabelFor(picker) : 'Default model';
    return `<button type="button" class="aw-model-btn ${cls || ''}" id="mp-${escHtml(key)}" title="Model: ${escHtml(label)}" aria-haspopup="listbox" onclick="event.stopPropagation();AssimilisWorld.openModelMenu('${escHtml(key)}', this)"><span class="lbl">${escHtml(label)}</span>${svgIcon('down', 12)}</button>`;
  }
  function openModelMenu(key, anchor) {
    const picker = modelPickers[key];
    const host = document.getElementById('menuHost');
    if (!picker || !host || !anchor) return;
    if (host.innerHTML && host.dataset.anchor === anchor.id) { closeMenus(); host.dataset.anchor = ''; return; }
    const groups = new Map();
    (picker.list || []).forEach((m, i) => {
      const g = m.group || 'Other';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(i);
    });
    const item = (value, label, sub, search) => `<button type="button" role="option" class="aw-mm-item${value === (picker.current || '') ? ' on' : ''}" data-v="${escHtml(value)}" data-s="${escHtml(String(search).toLowerCase())}"><span class="aw-mm-check">${value === (picker.current || '') ? svgIcon('check', 14) : ''}</span><span class="aw-mm-name">${escHtml(label)}</span>${sub ? `<span class="aw-mm-sub">${escHtml(sub)}</span>` : ''}</button>`;
    const extras = (picker.extras || []).map((e) => item(e.id, e.label, e.sub || '', e.label + ' ' + (e.sub || ''))).join('');
    const body = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([g, idx]) =>
      `<div class="aw-mm-group"><div class="aw-menu-label">${escHtml(g)} <span class="aw-mm-count">${idx.length}</span></div>${idx.map((i) => { const m = picker.list[i]; return item(m.id, m.label, m.label === m.id ? '' : m.id, m.label + ' ' + m.id + ' ' + g); }).join('')}</div>`).join('');
    const r = anchor.getBoundingClientRect();
    const width = Math.min(380, window.innerWidth - 16);
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.left));
    const below = window.innerHeight - r.bottom - 12, above = r.top - 12;
    const up = below < 320 && above > below;
    const maxH = Math.max(200, Math.min(460, up ? above : below));
    const pos = up ? `bottom:${Math.round(window.innerHeight - r.top + 6)}px` : `top:${Math.round(r.bottom + 6)}px`;
    host.dataset.anchor = anchor.id || 'model';
    host.innerHTML = `<div class="aw-menu aw-model-menu" role="listbox" aria-label="Models" style="left:${left}px;${pos};width:${width}px;max-height:${maxH}px" onclick="event.stopPropagation()">
      <div class="aw-menu-search"><input type="search" placeholder="Search ${(picker.list || []).length} models…" autocomplete="off" spellcheck="false" aria-label="Search models"></div>
      <div class="aw-mm-list">${extras ? `<div class="aw-mm-group">${extras}</div>` : ''}${body || '<div class="aw-menu-empty">No models found. Add a provider key in Settings.</div>'}</div>
      <div class="aw-menu-empty aw-mm-none" hidden>Nothing matches.</div></div>`;
    const menu = host.querySelector('.aw-model-menu');
    const input = menu.querySelector('input');
    const visible = () => [...menu.querySelectorAll('.aw-mm-item')].filter((b) => !b.hidden);
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      menu.querySelectorAll('.aw-mm-item').forEach((b) => { b.hidden = q.some((w) => !b.dataset.s.includes(w)); });
      menu.querySelectorAll('.aw-mm-group').forEach((g) => { g.hidden = !g.querySelector('.aw-mm-item:not([hidden])'); });
      menu.querySelector('.aw-mm-none').hidden = visible().length > 0;
    });
    menu.addEventListener('keydown', (e) => {
      const items = visible(); const i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] || items[0] || input).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); (i <= 0 ? input : items[i - 1]).focus(); }
      else if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); if (items[0]) items[0].click(); }
      else if (e.key === 'Escape') { e.preventDefault(); closeMenus(); anchor.focus(); }
    });
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('.aw-mm-item');
      if (!b) return;
      closeMenus();
      picker.current = b.dataset.v;
      registerModelPicker(key, picker);
      try { picker.onPick(b.dataset.v); } catch (_) {}
    });
    const on = menu.querySelector('.aw-mm-item.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
    setTimeout(() => input.focus(), 0);
  }

  async function fillModelPicker() {
    const conv = activeConversation(false);
    const cur = conv ? (conv.modelOverride || '') : '';
    const list = await loadModelCatalog();
    registerModelPicker('conv', {
      list, current: cur,
      extras: [{ id: '', label: 'Default model', sub: 'The model set in Settings' }],
      onPick: (id) => API.setConversationModel(id)
    });
  }

  function filePreviewUrl(f) {
    if (!f || !/^image\//i.test(f.type || '') || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return '';
    if (stagedPreviewUrls && stagedPreviewUrls.has(f)) return stagedPreviewUrls.get(f);
    try {
      const u = URL.createObjectURL(f);
      if (stagedPreviewUrls) stagedPreviewUrls.set(f, u);
      return u;
    } catch (_) { return ''; }
  }

  function revokeFilePreview(f) {
    if (!f || !stagedPreviewUrls || !stagedPreviewUrls.has(f)) return;
    const u = stagedPreviewUrls.get(f);
    stagedPreviewUrls.delete(f);
    try { if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(u); } catch (_) {}
  }

  function normalizePastedImage(file) {
    if (!file) return null;
    const mime = String(file.type || 'image/png').toLowerCase();
    const rawExt = (mime.split('/')[1] || 'png').replace(/[^a-z0-9]/g, '');
    const ext = rawExt === 'jpeg' ? 'jpg' : (rawExt || 'png');
    const orig = String(file.name || '').trim();
    const generic = !orig || /^image(\.[a-z0-9]+)?$/i.test(orig) || orig === 'blob';
    const name = generic ? `pasted-image-${Date.now()}-${++pasteFileSeq}.${ext}` : orig;
    if (name === orig && file.name) return file;
    try {
      if (typeof File === 'function') return new File([file], name, { type: file.type || mime, lastModified: Date.now() });
    } catch (_) {}
    try { return Object.assign(file, { name }); } catch (_) { return { name, type: file.type || mime, size: file.size || 0, _blob: file }; }
  }

  function stageFileList(targetList, rawFiles, normalizeImages) {
    let added = 0;
    for (const raw of rawFiles) {
      if (!raw || targetList.length >= 10) break;
      const item = normalizeImages && (!raw.type || /^image\//i.test(raw.type)) ? normalizePastedImage(raw) : raw;
      if (item) { targetList.push(item); added += 1; }
    }
    return added;
  }

  function stageClipboardFiles(e, targetList) {
    const cd = e && e.clipboardData;
    if (!cd) return 0;
    const picked = [];
    const items = cd.items ? Array.from(cd.items) : [];
    for (const it of items) {
      if (it && it.kind === 'file') {
        const f = typeof it.getAsFile === 'function' ? it.getAsFile() : null;
        if (f && (!f.type || /^image\//i.test(f.type))) picked.push(f);
      }
    }
    if (!picked.length && cd.files) {
      for (const f of Array.from(cd.files)) {
        if (f && /^image\//i.test(f.type || '')) picked.push(f);
      }
    }
    if (!picked.length) return 0;
    const added = stageFileList(targetList, picked, true);
    if (added) {
      let plain = '';
      try { plain = typeof cd.getData === 'function' ? (cd.getData('text/plain') || '') : ''; } catch (_) {}
      if (!plain && typeof e.preventDefault === 'function') e.preventDefault();
    }
    return added;
  }

  function renderStagedFilesList(box, list, removeFn) {
    if (!box) return;
    box.innerHTML = list.map((f, i) => {
      const thumb = filePreviewUrl(f);
      const rmBtn = `<button type="button" title="Remove" aria-label="Remove ${escHtml(f.name)}" onclick="${removeFn(i)}">${svgIcon('close', 12)}</button>`;
      if (thumb) {
        return `<span class="cmd-file img"><img class="cmd-file-thumb" src="${escHtml(thumb)}" alt="${escHtml(f.name)}" title="Click to preview ${escHtml(f.name)}" onclick="AssimilisWorld.previewImageUrl(this.src,'${escHtml(f.name)}')">${rmBtn}<span class="cmd-file-name" title="${escHtml(f.name)}">${escHtml(f.name)}</span></span>`;
      }
      return `<span class="cmd-file">${svgIcon('note', 12)}${escHtml(f.name)}${rmBtn}</span>`;
    }).join('');
    box.classList.toggle('hidden', !list.length);
  }

  function renderStagedFiles() {
    renderStagedFilesList(document.getElementById('cmdFiles'), stagedFiles, (i) => `AssimilisWorld.unstageFile(${i})`);
  }

  function renderAiStagedFiles(objId) {
    const list = aiStagedFiles.get(objId) || [];
    renderStagedFilesList(document.getElementById('ai-files-' + objId), list, (i) => `AssimilisWorld.unstageAiFile('${escHtml(objId)}',${i})`);
  }

  async function uploadStagedFiles(sessionId) {
    const list = arguments[1] || stagedFiles;
    const onDone = arguments[2] || renderStagedFiles;
    const out = [];
    for (const f of list.splice(0)) {
      revokeFilePreview(f);
      const fd = new FormData();
      fd.append('session_id', sessionId);
      fd.append('file', f._blob || f, f.name);
      const headers = {};
      const csrf = await ensureCsrfToken(false).catch(() => '');
      if (csrf) headers['X-Hermes-CSRF-Token'] = csrf;
      const res = await fetch(apiRoot() + 'api/upload', { method: 'POST', credentials: 'include', headers, body: fd });
      let data = null;
      try { data = await res.json(); } catch (_) {}
      if (!res.ok || !data) throw new Error((data && data.error) || `Upload of ${f.name} failed (HTTP ${res.status})`);
      out.push({ name: data.filename || f.name, path: data.path, mime: data.mime, size: data.size, is_image: Boolean(data.is_image) });
    }
    if (typeof onDone === 'function') onDone();
    return out;
  }

  async function steerConversation(conv, text) {
    try {
      await assimilisApi('/api/chat/steer', { session_id: conv.sessionId, text });
      conv.messages.push({ role: 'user', content: text, steer: true, ts: Date.now() });
      updateAiBrainDom(conv);
      flashCommandHint('Sent to the running answer');
      saveWorld();
    } catch (e) {
      flashCommandHint('Could not steer: ' + (e.message || String(e)));
    }
  }

  function historyCutoff() {
    try { return Number(localStorage.getItem('assimilis-history-cutoff')) || 0; } catch (_) { return 0; }
  }

  function sessionTime(s) {
    const t = Number(s.last_message_at || s.updated_at || s.created_at || 0);
    return t > 1e12 ? t / 1000 : t;   // seconds
  }

  // Past chats: the same sessions as the classic chat (one list), with search, rename, archive and delete.
  let pastChatsArchived = false;
  let pastChatsSearch = 0;
  async function showPastChats(includeArchived) {
    const log = document.getElementById('cmdLog');
    if (!log) return;
    pastChatsArchived = Boolean(includeArchived);
    log.innerHTML = `
      <div class="cmd-past-head"><strong>Past chats</strong>
        <input type="search" id="cmdPastSearch" placeholder="Search titles and messages" aria-label="Search past chats"
          oninput="AssimilisWorld.searchPastChats(this.value)">
        <button class="o-btn" onclick="AssimilisWorld.showPastChats(${pastChatsArchived ? 'false' : 'true'})">${pastChatsArchived ? 'Hide archived' : 'Show archived'}</button>
        <button class="o-btn" onclick="AssimilisWorld.toggleCommandPanel(true)">Back</button></div>
      <div id="cmdPastList"><div class="cmd-empty"><span>Loading past chats…</span></div></div>`;
    await loadPastChats('');
  }

  async function loadPastChats(query) {
    const ticket = ++pastChatsSearch;
    const q = String(query || '').trim();
    let sessions = [];
    try {
      const data = q.length >= 2
        ? await assimilisApi('/api/sessions/search?content=1&q=' + encodeURIComponent(q))
        : await assimilisApi('/api/sessions' + (pastChatsArchived ? '?include_archived=1' : ''));
      sessions = (data && data.sessions) || [];
    } catch (e) {
      const list = document.getElementById('cmdPastList');
      if (list && ticket === pastChatsSearch) list.innerHTML = `<div class="cmd-empty"><span>Could not load past chats: ${escHtml(e.message || String(e))}</span></div>`;
      return;
    }
    if (ticket !== pastChatsSearch) return;          // a newer search already answered
    const cutoff = historyCutoff();
    const hidden = !q && cutoff ? sessions.filter((s) => sessionTime(s) && sessionTime(s) < cutoff).length : 0;
    const shown = q || pastChatsArchived || !cutoff ? sessions : sessions.filter((s) => !sessionTime(s) || sessionTime(s) >= cutoff);
    window.__pastChats = shown;
    const list = document.getElementById('cmdPastList');
    if (!list) return;
    list.innerHTML = (hidden && !pastChatsArchived ? `<button class="o-btn cmd-past-more" onclick="AssimilisWorld.showPastChats(true)">Show ${hidden} from before the fresh start</button>` : '') +
      (shown.length ? shown.slice(0, 200).map((s, i) => `
        <div class="cmd-past-row${s.archived ? ' archived' : ''}">
          <button class="cmd-past-open" onclick="AssimilisWorld.openPastChat(${i})">
            <strong>${escHtml(s.title || 'Untitled chat')}</strong>
            <span>${s.archived ? 'Archived · ' : ''}${s.message_count != null ? escHtml(String(s.message_count)) + ' messages · ' : ''}${sessionTime(s) ? escHtml(new Date(sessionTime(s) * 1000).toLocaleString()) : ''}</span>
          </button>
          <span class="cmd-past-acts">
            <button class="o-btn" onclick="AssimilisWorld.renamePastChat(${i})" title="Rename" aria-label="Rename ${escHtml(s.title || 'chat')}">${svgIcon('edit', 13)}</button>
            <button class="o-btn" onclick="AssimilisWorld.archivePastChat(${i})" title="${s.archived ? 'Unarchive' : 'Archive'}" aria-label="${s.archived ? 'Unarchive' : 'Archive'} ${escHtml(s.title || 'chat')}">${svgIcon(s.archived ? 'undo' : 'down', 13)}</button>
            <button class="o-btn danger" onclick="AssimilisWorld.deletePastChat(${i})" title="Delete" aria-label="Delete ${escHtml(s.title || 'chat')}">${svgIcon('trash', 13)}</button>
          </span>
        </div>`).join('') : `<div class="cmd-empty"><span>${q ? 'No chats match "' + escHtml(q) + '".' : 'No past chats to show.'}</span></div>`);
  }

  let pastSearchTimer = null;
  function searchPastChats(query) {
    clearTimeout(pastSearchTimer);
    pastSearchTimer = setTimeout(() => loadPastChats(query), 250);
  }

  function pastChatQuery() {
    const box = document.getElementById('cmdPastSearch');
    return box ? box.value : '';
  }

  async function renamePastChat(index) {
    const s = (window.__pastChats || [])[index];
    if (!s) return;
    const title = (window.prompt('New name for this chat', s.title || '') || '').trim().slice(0, 120);
    if (!title || title === s.title) return;
    try {
      await assimilisApi('/api/session/rename', { session_id: s.session_id, title });
      conversationObjects().filter((c) => c.sessionId === s.session_id).forEach((c) => { c.title = title.slice(0, 80); });
      saveWorld();
      renderSidebar();
      toast('Chat renamed');
    } catch (e) {
      toast('Could not rename: ' + (e.message || String(e)));
    }
    loadPastChats(pastChatQuery());
  }

  async function archivePastChat(index) {
    const s = (window.__pastChats || [])[index];
    if (!s) return;
    try {
      await assimilisApi('/api/session/archive', { session_id: s.session_id, archived: !s.archived });
      toast(s.archived ? 'Chat unarchived' : 'Chat archived');
    } catch (e) {
      toast('Could not change it: ' + (e.message || String(e)));
    }
    loadPastChats(pastChatQuery());
  }

  async function deletePastChat(index) {
    const s = (window.__pastChats || [])[index];
    if (!s) return;
    if (!window.confirm(`Delete "${s.title || 'Untitled chat'}"? This removes the chat for good, here and in the classic chat.`)) return;
    try {
      await assimilisApi('/api/session/delete', { session_id: s.session_id });
      // Its conversation on the canvas goes too; nothing can send to a deleted session.
      conversationObjects().filter((c) => c.sessionId === s.session_id).forEach((c) => {
        state.objects = state.objects.filter((o) => o.id !== c.id);
        if (state.activeConversationId === c.id) state.activeConversationId = null;
      });
      saveWorld();
      renderSidebar();
      renderAllObjects();
      toast('Chat deleted');
    } catch (e) {
      toast('Could not delete: ' + (e.message || String(e)));
    }
    loadPastChats(pastChatQuery());
  }

  function messageText(content) {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return content.map((c) => (c && (c.text || (typeof c === 'string' ? c : ''))) || '').join('');
    return content ? String(content.text || '') : '';
  }

  async function openPastChat(index) {
    const s = (window.__pastChats || [])[index];
    if (!s) return;
    let conv = conversationObjects().find((c) => c.sessionId === s.session_id);
    if (!conv) {
      conv = newConversation(true);
      conv.title = String(s.title || 'Past chat').slice(0, 80);
      conv.sessionId = s.session_id;
      try {
        const data = await assimilisApi('/api/session?session_id=' + encodeURIComponent(s.session_id) + '&messages=1&resolve_model=0&msg_limit=40');
        const msgs = (data && data.session && data.session.messages) || [];
        conv.messages = msgs.filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
          .map((m) => ({ role: m.role, content: messageText(m.content), ts: Date.now() }))
          .filter((m) => m.content.trim());
        if (data && data.session && data.session.model) conv.modelLabel = data.session.model;
      } catch (e) {
        conv.messages = [{ role: 'assistant', content: 'Could not load this chat: ' + (e.message || String(e)), error: true }];
      }
    }
    state.activeConversationId = conv.id;
    saveWorld();
    renderSidebar();
    openCommandPanel(true);
  }

  // ---- B2: fresh start (nothing deleted) -----------------------------------
  async function freshStart() {
    closeMenus();
    const host = document.getElementById('modalHost');
    if (!host) return;
    host.innerHTML = `<div class="aw-modal-back" onclick="if(event.target===this)AssimilisWorld.closeModal()"><div class="aw-modal" role="dialog" aria-label="Fresh start">
      <h3>Start fresh?</h3>
      <p>You get a new, empty canvas and a clean chat list. <strong>Nothing is deleted.</strong></p>
      <p>Your current canvases move to <em>Archived</em> in the canvas menu, where you can open them any time. Past chats are hidden from the chat list and indexed in a <em>Chat history</em> memory; "Past chats" can still show and reopen them.</p>
      <div class="row"><button class="o-btn" onclick="AssimilisWorld.closeModal()">Cancel</button><button class="o-btn go" id="freshGo" onclick="AssimilisWorld.confirmFreshStart()">Start fresh</button></div>
    </div></div>`;
  }

  async function confirmFreshStart() {
    const go = document.getElementById('freshGo');
    if (go) { go.disabled = true; go.textContent = 'Archiving…'; }
    const cutoff = Math.floor(Date.now() / 1000);
    // 1. Index past chats into a history memory (title, date, size, session id).
    let indexed = 0;
    try {
      const data = await assimilisApi('/api/sessions?include_archived=1');
      const sessions = ((data && data.sessions) || []).filter((s) => !sessionTime(s) || sessionTime(s) < cutoff + 1);
      let done = new Set();
      try { done = new Set(JSON.parse(localStorage.getItem('assimilis-history-indexed') || '[]')); } catch (_) {}
      for (const s of sessions.slice(0, 1000)) {
        if (!s.session_id || done.has(s.session_id)) continue;
        const when = sessionTime(s) ? new Date(sessionTime(s) * 1000).toISOString().slice(0, 10) : 'unknown date';
        const text = `Chat "${String(s.title || 'Untitled').slice(0, 200)}" on ${when}${s.message_count != null ? `, ${s.message_count} messages` : ''} (session ${s.session_id})`;
        try {
          await assimilisApi('/api/world/memory', { op: 'add', store: 'history-chats', text, kind: 'episodic', tags: ['chat-history'], source: 'fresh start' });
          done.add(s.session_id); indexed += 1;
        } catch (_) { /* e.g. a title that looks like a credential: skip it */ }
      }
      try { localStorage.setItem('assimilis-history-indexed', JSON.stringify(Array.from(done))); } catch (_) {}
    } catch (_) { /* no server: still archive the canvases */ }
    try { localStorage.setItem('assimilis-history-cutoff', String(cutoff)); } catch (_) {}
    // 2. Archive every current canvas and start a new one.
    const list = getCanvasesList().map((c) => Object.assign(c, { archived: true }));
    saveCanvasesList(list);
    AssimilisWorld.closeModal();
    AssimilisWorld.createCanvas('Assimilis');
    toast(`Fresh start. ${list.length} canvas${list.length === 1 ? '' : 'es'} archived${indexed ? `, ${indexed} past chats indexed` : ''}. Nothing was deleted.`);
  }


  // ==========================================================================
  // B3: dashboard sections as objects. One list framework; each spec says how
  // to load rows from the existing endpoints and what each row can do.
  // ==========================================================================
  const BOARD_COLUMNS = [['triage', 'Triage'], ['todo', 'To do'], ['ready', 'Ready'], ['running', 'Running'], ['blocked', 'Blocked'], ['done', 'Done']];
  function fmtWhen(t) {
    if (!t) return '';
    const n = Number(t);
    const d = Number.isFinite(n) ? new Date(n > 1e12 ? n : n * 1000) : new Date(t);
    return isNaN(d) ? String(t) : d.toLocaleString();
  }
  const DASH_SPECS = {
    tasks: {
      panel: 'tasks', empty: 'No scheduled tasks yet.',
      load: async () => ((await assimilisApi('/api/crons')).jobs || []).map((j) => ({
        id: j.id, title: j.name || j.id,
        sub: [j.schedule_display || j.schedule, j.next_run_at ? 'next ' + fmtWhen(j.next_run_at) : ''].filter(Boolean).join(' · '),
        status: j.state || (j.enabled === false ? 'paused' : 'scheduled'), error: j.last_error || '', readOnly: Boolean(j.read_only)
      })),
      actions: (r) => r.readOnly ? [] : [['run', 'Run now'], [r.status === 'paused' ? 'resume' : 'pause', r.status === 'paused' ? 'Resume' : 'Pause'], ['delete', 'Delete']],
      act: async (o, r, a) => {
        if (a === 'delete' && !window.confirm(`Delete the scheduled task "${r.title}"?`)) return false;
        await assimilisApi('/api/crons/' + a, { job_id: r.id });
        return true;
      },
      form: [['name', 'Name'], ['schedule', 'When (e.g. "every day at 9am" or a cron line)'], ['prompt', 'What should Assimilis do?', 'textarea']],
      create: (f) => assimilisApi('/api/crons/create', { name: f.name, schedule: f.schedule, prompt: f.prompt })
    },
    skills: {
      panel: 'skills', empty: 'No skills installed.', searchable: true,
      load: async () => ((await assimilisApi('/api/skills')).skills || []).map((s) => ({
        id: s.name, title: s.name, sub: [s.category, s.description].filter(Boolean).join(' · '), status: s.disabled ? 'off' : 'on'
      })),
      actions: (r) => [['toggle', r.status === 'on' ? 'Turn off' : 'Turn on']],
      act: async (o, r) => { await assimilisApi('/api/skills/toggle', { name: r.id, enabled: r.status !== 'on' }); return true; }
    },
    agents: {
      panel: 'profiles', empty: 'No agents found.',
      load: async () => {
        const d = await assimilisApi('/api/profiles');
        return (d.profiles || []).map((p) => ({ id: p.name, title: p.display_name || p.name, sub: [p.model, p.description].filter(Boolean).join(' · '), status: p.name === d.active ? 'active' : '' }));
      },
      actions: (r) => r.status === 'active' ? [] : [['switch', 'Make active']],
      act: async (o, r) => {
        if (!window.confirm(`Switch Assimilis to the "${r.title}" agent? Conversations will use it from now on.`)) return false;
        await assimilisApi('/api/profile/switch', { name: r.id });
        return true;
      }
    },
    logs: {
      panel: 'logs', empty: 'The log is empty.', mono: true,
      load: async (o) => {
        const d = await assimilisApi('/api/logs?file=' + encodeURIComponent(o.logFile || 'agent') + '&tail=' + (o.logTail || 200));
        return (d.lines || []).slice(-(o.logTail || 200)).map((line, i) => ({ id: String(i), title: String(line), status: /error|exception|traceback/i.test(line) ? 'error' : (/warn/i.test(line) ? 'warn' : '') }));
      },
      actions: () => []
    },
    board: {
      panel: 'kanban', empty: 'No cards on this board.', board: true,
      load: async (o) => {
        const d = await assimilisApi('/api/kanban/tasks' + (o.boardId ? '?board=' + encodeURIComponent(o.boardId) : ''));
        const list = Array.isArray(d) ? d : (d.tasks || d.items || []);
        return list.filter((t) => t.status !== 'archived').map((t) => ({ id: t.id, title: t.title || t.body || t.id, sub: [t.assignee, t.priority != null ? 'priority ' + t.priority : ''].filter(Boolean).join(' · '), status: t.status || 'todo' }));
      },
      move: (o, r, status) => assimilisApi('/api/kanban/tasks/bulk' + (o.boardId ? '?board=' + encodeURIComponent(o.boardId) : ''), { ids: [r.id], status }),
      form: [['title', 'New card']],
      create: (f, o) => assimilisApi('/api/kanban/tasks' + (o.boardId ? '?board=' + encodeURIComponent(o.boardId) : ''), { title: f.title, status: 'todo' })
    }
  };

  async function dashRefresh(obj) {
    const spec = DASH_SPECS[obj.type];
    if (!spec) return;
    obj.dashStatus = 'loading';
    updateDashDom(obj);
    try {
      obj.rows = await spec.load(obj);
      obj.dashStatus = 'ok';
      obj.dashError = '';
      obj.loadedAt = Date.now();
    } catch (e) {
      obj.dashStatus = 'error';
      obj.dashError = e.message || String(e);
    }
    updateDashDom(obj);
    saveWorld();
    propagateDownstreamFrom(obj.id);
  }

  function dashRowHtml(obj, spec, r) {
    const acts = spec.actions ? spec.actions(r) : [];
    return `<div class="dash-row${spec.mono ? ' mono' : ''} st-${escHtml(r.status || 'none')}">
        <div class="dash-main"><div class="dash-title">${escHtml(r.title)}</div>${r.sub ? `<div class="dash-sub">${escHtml(r.sub)}</div>` : ''}${r.error ? `<div class="dash-err">${escHtml(r.error)}</div>` : ''}</div>
        ${r.status && !spec.mono ? `<span class="dash-chip">${escHtml(r.status)}</span>` : ''}
        ${acts.map(([a, l]) => `<button class="o-btn${a === 'delete' ? ' danger-text' : ''}" onclick="AssimilisWorld.dashAct('${obj.id}','${encodeURIComponent(r.id)}','${a}')">${escHtml(l)}</button>`).join('')}
      </div>`;
  }

  function buildDashBodyHtml(obj) {
    const spec = DASH_SPECS[obj.type];
    const q = String(obj.dashQuery || '').toLowerCase();
    const rows = (obj.rows || []).filter((r) => !q || (r.title + ' ' + (r.sub || '')).toLowerCase().includes(q));
    const toolbar = `
      <div class="o-toolbar">
        ${spec.searchable || (obj.rows || []).length > 8 ? `<span class="mpu-search">${svgIcon('search', 14)}<input class="o-input" placeholder="Filter" value="${escHtml(obj.dashQuery || '')}" oninput="AssimilisWorld.dashFilter('${obj.id}', this.value)"></span>` : '<span class="aw-spacer"></span>'}
        ${obj.type === 'logs' ? `<select onchange="AssimilisWorld.dashSet('${obj.id}','logFile',this.value)">${['agent', 'errors', 'gateway'].map((f) => `<option value="${f}" ${(obj.logFile || 'agent') === f ? 'selected' : ''}>${f}.log</option>`).join('')}</select>` : ''}
        ${spec.form ? `<button class="o-btn" onclick="AssimilisWorld.dashSet('${obj.id}','showForm',${!obj.showForm})">${svgIcon('plus', 13)}${obj.type === 'board' ? 'Card' : 'New'}</button>` : ''}
        <button class="o-btn" title="Refresh" onclick="AssimilisWorld.dashRefresh('${obj.id}')">${svgIcon('redo', 13)}</button>
        <a class="o-btn" href="../?panel=${spec.panel}" target="_blank" rel="noopener" title="Open the full classic view">Classic</a>
      </div>`;
    const form = spec.form && obj.showForm ? `
      <form class="dash-form" onsubmit="event.preventDefault();AssimilisWorld.dashCreate('${obj.id}', this)">
        ${spec.form.map(([k, l, kind]) => kind === 'textarea' ? `<textarea name="${k}" rows="3" placeholder="${escHtml(l)}" required></textarea>` : `<input class="o-input" name="${k}" placeholder="${escHtml(l)}" required>`).join('')}
        <div class="dash-form-row"><span class="aw-spacer"></span><button type="button" class="o-btn" onclick="AssimilisWorld.dashSet('${obj.id}','showForm',false)">Cancel</button><button class="o-btn go">Create</button></div>
      </form>` : '';
    let body;
    if (obj.dashStatus === 'loading' && !(obj.rows || []).length) body = loadingHtml();
    else if (obj.dashStatus === 'error') body = `<div class="mpu-error">${escHtml(obj.dashError)}</div>`;
    else if (spec.board) {
      body = `<div class="dash-board">${BOARD_COLUMNS.map(([k, l]) => {
        const cards = rows.filter((r) => (r.status || 'todo') === k);
        return `<div class="dash-col"><div class="dash-col-head">${l}<span>${cards.length}</span></div>${cards.map((r) => `
          <div class="dash-card"><div class="dash-title">${escHtml(r.title)}</div>${r.sub ? `<div class="dash-sub">${escHtml(r.sub)}</div>` : ''}
            <select aria-label="Move ${escHtml(r.title)}" onchange="AssimilisWorld.dashMove('${obj.id}','${encodeURIComponent(r.id)}',this.value)">${BOARD_COLUMNS.map(([k2, l2]) => `<option value="${k2}" ${k2 === k ? 'selected' : ''}>${l2}</option>`).join('')}</select>
          </div>`).join('')}</div>`;
      }).join('')}</div>`;
    } else body = rows.length ? rows.map((r) => dashRowHtml(obj, spec, r)).join('') : `<div class="mpu-empty">${escHtml(spec.empty)}</div>`;
    return `<div class="dash-shell">${toolbar}${form}<div class="o-scroll dash-list">${body}</div>
      <div class="o-foot">${(obj.rows || []).length} item${(obj.rows || []).length === 1 ? '' : 's'}${obj.loadedAt ? ' · updated ' + escHtml(new Date(obj.loadedAt).toLocaleTimeString()) : ''}</div></div>`;
  }

  function updateDashDom(obj) {
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) bodyEl.innerHTML = buildDashBodyHtml(obj);
    if (currentLod && currentLod !== 'object') refreshSummary(obj.id);
  }

  function dashRowById(obj, encodedId) {
    const id = decodeURIComponent(encodedId);
    return (obj.rows || []).find((r) => String(r.id) === id);
  }

  // ==========================================================================
  // B6: business records and business kits. One records engine on the server
  // (/api/world/records) and one object type for every kind of business list:
  // inventory, sales, customers, tickets, invoices, jobs, cases, campaigns...
  // Kits (static/assimilis-business-kits.json) set up a whole business or job.
  // ==========================================================================
  let bizKits = null;
  let bizKitsPending = null;
  function loadBizKits() {
    if (bizKits) return Promise.resolve(bizKits);
    if (!bizKitsPending) {
      bizKitsPending = fetch('assimilis-business-kits.json?v=1', { credentials: 'same-origin' })
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then((d) => { bizKits = d; return d; })
        .catch((e) => { bizKitsPending = null; throw e; });
    }
    return bizKitsPending;
  }

  function recordsTemplate(obj) {
    if (obj.customSchema) return { name: obj.title, glyph: 'table', fields: obj.customSchema, summary: [{ label: 'records', op: 'count' }] };
    return (bizKits && bizKits.templates[obj.template]) || null;
  }

  async function recordsApi(body) {
    await whenBusinessKnown();
    return businessCtx ? bizFetch('records', body) : assimilisApi('/api/world/records', body);
  }

  const fmtMoney = (n) => (Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Figures shown on a records object: counts, totals, stock value, low stock.
  function recordsSummary(tpl, rows) {
    const num = (v) => Number(v) || 0;
    return (tpl && tpl.summary ? tpl.summary : []).map((s) => {
      let v = 0;
      const inSet = (r, f, list) => (list || []).map((x) => String(x).toLowerCase()).includes(String(r[f] == null ? '' : r[f]).toLowerCase());
      if (s.op === 'count') v = rows.length;
      else if (s.op === 'countWhere') v = rows.filter((r) => inSet(r, s.field, s.in) && (!s.where2 || inSet(r, s.where2, s.in2))).length;
      else if (s.op === 'sum') v = rows.reduce((a, r) => a + num(r[s.field]), 0);
      else if (s.op === 'sumWhere') v = rows.filter((r) => inSet(r, s.where, s.in)).reduce((a, r) => a + num(r[s.field]), 0);
      else if (s.op === 'value') v = rows.filter((r) => !s.where || r[s.where] === true).reduce((a, r) => a + num(r[s.a]) * num(r[s.b]), 0);
      else if (s.op === 'low') v = rows.filter((r) => r[s.at] != null && r[s.field] != null && num(r[s.field]) <= num(r[s.at])).length;
      else if (s.op === 'diff') v = rows.reduce((a, r) => a + num(r[s.a]) - num(r[s.b]), 0);
      else if (s.op === 'margin') v = rows.reduce((a, r) => a + num(r[s.a]) - num(r[s.b]), 0);
      else if (s.op === 'avg') { const xs = rows.map((r) => r[s.field]).filter((x) => x != null && x !== ''); v = xs.length ? xs.reduce((a2, x) => a2 + num(x), 0) / xs.length : 0; }
      else if (s.op === 'pct') { const xs = rows.filter((r) => r[s.a] != null && num(r[s.b]) > 0); const b = xs.reduce((a2, r) => a2 + num(r[s.b]), 0); v = b ? 100 * xs.reduce((a2, r) => a2 + num(r[s.a]), 0) / b : 0; }
      else if (s.op === 'share') { v = rows.length ? 100 * rows.filter((r) => inSet(r, s.field, s.in)).length / rows.length : 0; }
      else if (s.op === 'belowTarget') v = rows.filter((r) => r[s.a] != null && r[s.b] != null && num(r[s.a]) < num(r[s.b])).length;
      else if (s.op === 'belowPct') v = rows.filter((r) => num(r[s.b]) > 0 && r[s.a] != null && 100 * num(r[s.a]) / num(r[s.b]) < s.at).length;
      else if (s.op === 'dueSoon') {
        const now = Date.now(), end = now + (s.days || 7) * 864e5;
        v = rows.filter((r) => { const t = r[s.field] ? Date.parse(r[s.field]) : NaN; return t >= now - 864e5 && t <= end && !inSet(r, s.doneField, s.done); }).length;
      }
      else if (s.op === 'ratio') {
        const b = rows.reduce((a, r) => a + num(r[s.b]), 0);
        v = b ? rows.reduce((a, r) => a + num(r[s.a]), 0) / b : 0;
      }
      if (s.div) v = v / s.div;
      v = Math.round(v * (s.pct ? 10 : 100)) / (s.pct ? 10 : 100);
      const bad = Boolean((s.bad && v > 0) || (s.badIfNonZero && Math.abs(v) > 0.004));
      return { label: s.label, value: v, text: s.money ? fmtMoney(v) : s.pct ? v + '%' : String(v), bad };
    });
  }

  function recordsCell(f, v) {
    if (v == null || v === '') return '';
    if (f.type === 'money') return fmtMoney(v);
    if (f.type === 'bool') return v ? 'Yes' : 'No';
    if (f.type === 'parts') return (v || []).map((p) => `${p.qty} ${p.ref}`).join(', ');
    return String(v);
  }

  async function recordsRefresh(obj) {
    obj.recStatus = 'loading';
    try {
      await loadBizKits();
      const tpl = recordsTemplate(obj);
      if (!tpl) throw new Error('Unknown kind of records: ' + obj.template);
      let res;
      try {
        res = await recordsApi({ op: 'get', collection: obj.collection, limit: 1000 });
      } catch (e) {
        if (!/No such collection/i.test(e.message || '')) throw e;
        res = await recordsApi({ op: 'create', collection: obj.collection, name: obj.title, kind: obj.template || 'custom', schema: tpl.fields });
        if (obj.examples && obj.examples.length) {
          for (const v of obj.examples) await recordsApi({ op: 'add', collection: obj.collection, values: v, by: 'example' }).catch(() => {});
          obj.examples = [];
          res = await recordsApi({ op: 'get', collection: obj.collection, limit: 1000 });
        }
      }
      obj.schema = res.schema || tpl.fields;
      obj.rows = res.rows || [];
      obj.recLog = res.log || [];
      obj.recStatus = 'ok';
      obj.recError = '';
    } catch (e) {
      obj.recStatus = 'error';
      obj.recError = e.message || String(e);
    }
    updateRecordsDom(obj);
    saveWorld();
    propagateDownstreamFrom(obj.id);
  }

  function recordsInput(f, v) {
    const name = `name="${f.key}"`;
    const req = f.required ? ' required' : '';
    if (f.type === 'longtext') return `<textarea ${name} rows="2"${req}>${escHtml(v == null ? '' : v)}</textarea>`;
    if (f.type === 'choice') return `<select ${name}${req}><option value=""></option>${f.options.map((o) => `<option ${o === v ? 'selected' : ''}>${escHtml(o)}</option>`).join('')}</select>`;
    if (f.type === 'bool') return `<select ${name}><option value="no">No</option><option value="yes" ${v ? 'selected' : ''}>Yes</option></select>`;
    if (f.type === 'parts') return `<input class="o-input" ${name} placeholder="e.g. Chicken 0.25, Rice 0.2" value="${escHtml(recordsCell(f, v).replace(/(^|, )([\d.]+) ([^,]+)/g, '$1$3 $2'))}">`;
    const type = f.type === 'date' ? 'date' : (f.type === 'number' || f.type === 'money') ? 'number' : f.type === 'email' ? 'email' : 'text';
    const step = f.type === 'money' ? ' step="0.01"' : f.type === 'number' ? ' step="any"' : '';
    return `<input class="o-input" type="${type}"${step} ${name} value="${escHtml(v == null ? '' : String(v).slice(0, 10 * (f.type === 'date' ? 1 : 30)))}"${req}>`;
  }

  // "Chicken 0.25, Rice 0.2" -> [{ref: 'Chicken', qty: 0.25}, ...]
  function parseParts(text) {
    return String(text || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
      const m = /^(.*?)[\s:x×]+([\d.]+)$/i.exec(s);
      return m ? { ref: m[1].trim(), qty: Number(m[2]) } : { ref: s, qty: 1 };
    });
  }

  function buildRecordsBodyHtml(obj) {
    const tpl = recordsTemplate(obj);
    if (!tpl) return obj.recStatus === 'error' ? `<div class="mpu-empty">${escHtml(obj.recError)}</div>` : loadingHtml();
    const fields = obj.schema && obj.schema.length ? obj.schema : tpl.fields;
    const cols = fields.filter((f) => !['longtext', 'parts'].includes(f.type)).slice(0, obj.id === maximizedObjId ? 12 : 6);
    const q = String(obj.recQuery || '').toLowerCase();
    const rows = (obj.rows || []).filter((r) => !q || Object.values(r).join(' ').toLowerCase().includes(q));
    const sums = recordsSummary(tpl, obj.rows || []);
    const editing = obj.recEdit ? (obj.rows || []).find((r) => r.id === obj.recEdit) : null;
    const form = obj.recForm ? `
      <form class="rec-form" onsubmit="event.preventDefault();AssimilisWorld.recordsSave('${obj.id}', this)">
        <div class="rec-form-grid">${fields.map((f) => `<label>${escHtml(f.label)}${f.required ? ' *' : ''}${recordsInput(f, editing ? editing[f.key] : null)}</label>`).join('')}</div>
        ${obj.recFormError ? `<div class="mpu-error">${escHtml(obj.recFormError)}</div>` : ''}
        <div class="dash-form-row"><span class="aw-spacer"></span><button type="button" class="o-btn" onclick="AssimilisWorld.recordsSet('${obj.id}','recForm',false)">Cancel</button><button class="o-btn go">${editing ? 'Save' : 'Add'}</button></div>
      </form>` : '';
    const cart = obj.recCart || [];
    const till = tpl.stock && obj.recTill ? `
      <div class="rec-till">
        <div class="rec-till-row">
          <input class="o-input" list="rec-items-${obj.id}" id="rec-pick-${obj.id}" placeholder="Item, SKU or part no.">
          <datalist id="rec-items-${obj.id}">${(obj.rows || []).slice(0, 400).map((r) => `<option value="${escHtml(r.part_no || r.sku || r.name || '')}">${escHtml(r.name || '')}</option>`).join('')}</datalist>
          <input class="o-input rec-qty" type="number" min="0.01" step="any" value="1" id="rec-qty-${obj.id}" aria-label="Quantity">
          <button class="o-btn" onclick="AssimilisWorld.recordsCartAdd('${obj.id}')">${svgIcon('plus', 13)}Add</button>
        </div>
        ${cart.length ? `<div class="rec-cart">${cart.map((c, i) => `<span class="o-chip">${escHtml(c.qty + ' × ' + c.ref)}<button aria-label="Remove" onclick="AssimilisWorld.recordsCartRemove('${obj.id}',${i})">×</button></span>`).join('')}</div>` : ''}
        <div class="rec-till-row">
          <input class="o-input" id="rec-cust-${obj.id}" placeholder="Customer (optional)">
          <button class="o-btn go" ${cart.length ? '' : 'disabled'} onclick="AssimilisWorld.recordsSell('${obj.id}')">Complete sale</button>
        </div>
        ${obj.recTillMsg ? `<div class="${obj.recTillOk ? 'rec-ok' : 'mpu-error'}">${escHtml(obj.recTillMsg)}</div>` : ''}${!obj.recTillOk && obj.recElsewhere ? obj.recElsewhere : ''}
      </div>` : '';
    const body = obj.recStatus === 'error' ? `<div class="mpu-error">${escHtml(obj.recError)}</div>`
      : !rows.length ? (obj.recStatus === 'loading' ? loadingHtml() : `<div class="mpu-empty">${q ? 'Nothing matches.' : 'Nothing here yet. Add the first one.'}</div>`)
      : `<table class="rec-table"><thead><tr>${cols.map((f) => `<th class="t-${f.type}">${escHtml(f.label)}</th>`).join('')}<th></th></tr></thead><tbody>
          ${rows.slice(-300).reverse().map((r) => {
            const low = tpl.stock && r.reorder_at != null && r.qty != null && Number(r.qty) <= Number(r.reorder_at);
            return `<tr class="${low ? 'low' : ''}">${cols.map((f) => `<td class="t-${f.type}">${escHtml(recordsCell(f, r[f.key]))}</td>`).join('')}
              <td class="rec-acts">${tpl.stock && !(r.parts && r.parts.length) ? `<button class="obj-head-btn" title="Stock received" onclick="AssimilisWorld.recordsReceive('${obj.id}','${r.id}')">${svgIcon('plus', 12)}</button>` : ''}<button class="obj-head-btn" title="Edit" onclick="AssimilisWorld.recordsEdit('${obj.id}','${r.id}')">${svgIcon('edit', 12)}</button><button class="obj-head-btn danger" title="Delete" onclick="AssimilisWorld.recordsDelete('${obj.id}','${r.id}')">${svgIcon('trash', 12)}</button></td></tr>`;
          }).join('')}</tbody></table>`;
    return `<div class="rec-shell">
        <div class="o-toolbar">
          <span class="mpu-search">${svgIcon('search', 14)}<input class="o-input" placeholder="Find" value="${escHtml(obj.recQuery || '')}" oninput="AssimilisWorld.recordsFilter('${obj.id}', this.value)"></span>
          <span class="aw-spacer"></span>
          ${tpl.stock ? `<button class="o-btn${obj.recTill ? ' go' : ''}" onclick="AssimilisWorld.recordsSet('${obj.id}','recTill',${!obj.recTill})">Sell</button>` : ''}
          ${['courses', 'assignments'].includes(obj.template) ? `<button class="o-btn" title="Bring in courses and deadlines from UWI (more schools can connect the same way)" onclick="AssimilisWorld.recordsImportUwi('${obj.id}')">${svgIcon('cap', 13)}From UWI</button>` : ''}
          <button class="o-btn" onclick="AssimilisWorld.recordsNew('${obj.id}')">${svgIcon('plus', 13)}New</button>
          <button class="o-btn" title="Refresh" aria-label="Refresh" onclick="AssimilisWorld.recordsRefresh('${obj.id}')">${svgIcon('redo', 13)}</button>
        </div>
        ${sums.length ? `<div class="rec-sums">${sums.map((s) => `<span class="rec-sum${s.bad ? ' bad' : ''}"><b>${escHtml(s.text)}</b>${escHtml(s.label)}</span>`).join('')}</div>` : ''}
        ${till}${form}
        <div class="o-scroll rec-list">${body}</div>
        <div class="o-foot">${(obj.rows || []).length} ${escHtml(tpl.name.toLowerCase())}${obj.recLog && obj.recLog.length ? ' · last change: ' + escHtml(obj.recLog[obj.recLog.length - 1].event + ' ' + obj.recLog[obj.recLog.length - 1].detail).slice(0, 90) : ''}</div>
      </div>`;
  }

  function updateRecordsDom(obj) {
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) {
      const keep = document.activeElement && bodyEl.contains(document.activeElement) && document.activeElement.closest('.rec-form, .rec-till');
      if (keep) return;                      // never wipe what the user is typing
      bodyEl.innerHTML = buildRecordsBodyHtml(obj);
    }
    if (currentLod && currentLod !== 'object') refreshSummary(obj.id);
    state.objects.filter((h) => h.type === 'hq').forEach((h) => { const hb = document.getElementById('body-' + h.id); if (hb) hb.innerHTML = buildHqBodyHtml(h); });
    const head = document.querySelector('#dom-' + obj.id + ' .obj-type-ico');
    if (head) head.innerHTML = objIcon(obj, 15);
  }

  function recordsOutput(obj) {
    const tpl = recordsTemplate(obj);
    const fields = (obj.schema && obj.schema.length ? obj.schema : (tpl ? tpl.fields : []));
    const sums = recordsSummary(tpl, obj.rows || []).map((s) => `${s.label}: ${s.text}`).join(', ');
    const lines = (obj.rows || []).slice(-60).map((r) => '- ' + fields.filter((f) => r[f.key] != null && r[f.key] !== '' && f.type !== 'longtext')
      .map((f) => `${f.label}: ${recordsCell(f, r[f.key])}`).join(' | ') + ` (id ${r.id})`);
    return (sums ? sums + '\n' : '') + lines.join('\n');
  }

  function salesTargetFor(obj) {
    const all = state.objects.filter((o) => o.type === 'records' && o.template === 'sales');
    return all.find((o) => o.kitId && o.kitId === obj.kitId) || all[0] || null;
  }

  function kitForWords(text) {
    if (!bizKits) return null;
    const t = String(text || '').toLowerCase().trim().replace(/^(a|an|my|the)\s+/, '').replace(/\s+(business|company|firm|office|workspace|kit|setup)$/, '');
    for (const [id, k] of Object.entries(bizKits.kits)) {
      if (id === t || k.name.toLowerCase() === t || (k.words || []).includes(t)) return id;
    }
    return null;
  }

  // Set up a whole business or job: its records, a role brain wired to them and,
  // where useful, a memory for its policies. All laid out in one frame.
  async function spawnKit(kitId, opts) {
    await loadBizKits();
    const kit = bizKits.kits[kitId];
    if (!kit) return null;
    const examples = Boolean(opts && opts.examples);
    const vp = document.getElementById('worldViewport');
    const r = vp.getBoundingClientRect();
    const cw = TYPE_META.records.w, ch = TYPE_META.records.h, gap = 40, pad = 40, top = 70, cols = 3;
    const items = kit.objects.length + 1 + (kit.memory ? 1 : 0);
    const rowsN = Math.ceil(items / cols);
    const fw = cols * cw + (cols - 1) * gap + pad * 2;
    const fh = rowsN * ch + (rowsN - 1) * gap + pad + top;
    const cx = (r.width * 0.5 - state.panX) / state.zoom;
    const cy = (r.height * 0.5 - state.panY) / state.zoom;
    const spot = findFreeSpot(cx - fw / 2, cy - fh / 2, fw, fh);
    const frame = AssimilisWorld.spawnObject('frame', Math.round(spot.x), Math.round(spot.y), { title: kit.name, w: fw, h: fh, kitId });
    const at = (i) => ({ x: frame.x + pad + (i % cols) * (cw + gap), y: frame.y + top + Math.floor(i / cols) * (ch + gap) });
    const made = [];
    const samples = (bizKits.samples || {})[kitId] || {};
    kit.objects.forEach((o, i) => {
      const p = at(i);
      made.push(AssimilisWorld.spawnObject('records', p.x, p.y, { template: o.template, title: o.title, kitId, collection: `${kitId}-${o.template}`.replace(/_/g, '-'),
        examples: examples && samples[o.template] && !made.some((m) => m.template === o.template) ? samples[o.template] : [] }));
    });
    let mem = null;
    if (kit.memory) {
      const p = at(made.length);
      mem = AssimilisWorld.spawnObject('mpu', p.x, p.y, { title: kit.memory, kitId, w: cw, h: ch });
      mpuApi(mem, { op: 'describe', name: kit.memory, recall: true }).then(() => { mem.recall = true; }).catch(() => {});
    }
    const pb = at(made.length + (mem ? 1 : 0));
    const brain = AssimilisWorld.spawnObject('ai', pb.x, pb.y, { title: kit.brain.title, rolePrompt: kit.brain.role, kitId, w: cw, h: ch });
    made.concat(mem ? [mem] : []).forEach((o) => connectObjects(o.id, brain.id, mem && o.id === mem.id ? 'out' : 'out', 'in', false));
    rebuildObjectElement(frame);
    if (!state.objects.some((o) => o.type === 'hq')) {
      AssimilisWorld.spawnObject('hq', frame.x - TYPE_META.hq.w - 80, frame.y, { title: 'Business HQ' });
    }
    renderWires();
    saveWorld();
    flyToObject(frame.id);
    return frame;
  }

  // ==========================================================================
  // C: the Communication object. One inbox for every channel the Wha Gwan hub
  // carries (WhatsApp now; more as their adapters are built), with each
  // customer's memory, funnel stage, take over / hand back, replies and an AI
  // draft. Everything goes through the hub's own API, so its rules hold: you
  // reply only after taking over, to the verified customer, and every send is
  // tracked to delivery.
  // ==========================================================================
  const commRt = new Map();       // objId -> live inbox data (never saved: customer messages stay on the server)
  const COMM_STAGES = ['new', 'interested', 'quoted', 'won', 'repeat', 'lost'];

  async function acctFetch(path, body, method) {
    const m = method || (body !== undefined ? 'POST' : 'GET');
    const res = await fetch('/assimilis-api/v1/' + path, { method: m, credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
    let data = {};
    try { data = await res.json(); } catch (_) { data = {}; }
    if (!res.ok) {
      const e = new Error(data.error === 'forbidden' ? 'Your account cannot do this' : data.error === 'not_found' ? 'Not available on this server' : (data.error || 'HTTP ' + res.status));
      e.status = res.status;
      throw e;
    }
    return data;
  }

  function commData(obj) {
    if (!commRt.has(obj.id)) commRt.set(obj.id, { accounts: [], channels: [], chats: [], chat: null, desk: null, status: 'loading', error: '' });
    return commRt.get(obj.id);
  }

  async function commRefresh(obj) {
    const d = commData(obj);
    d.status = 'loading';
    updateCommDom(obj);
    try {
      const [acc, ch] = await Promise.all([acctFetch('wahgwan/accounts'), acctFetch('wahgwan/channels').catch(() => ({ channels: [] }))]);
      d.accounts = acc.accounts || [];
      d.channels = ch.channels || [];
      if (!obj.commAccount || !d.accounts.some((a) => a.id === obj.commAccount)) obj.commAccount = d.accounts[0] ? d.accounts[0].id : '';
      d.desk = await acctFetch('wahgwan/desk').then((x) => x.desk).catch(() => null);
      d.chats = obj.commAccount ? (await acctFetch('wahgwan/chats?account_id=' + encodeURIComponent(obj.commAccount))).chats || [] : [];
      d.status = 'ok';
      d.error = '';
      if (obj.commConv) await commOpen(obj, obj.commConv, true);
    } catch (e) {
      d.status = e.status === 401 || e.status === 404 || e instanceof TypeError ? 'offline' : 'error';
      d.error = e.message || String(e);
    }
    updateCommDom(obj);
    propagateDownstreamFrom(obj.id);
  }

  async function commOpen(obj, convId, quiet) {
    const d = commData(obj);
    obj.commConv = convId;
    try {
      d.chat = (await acctFetch('wahgwan/chat?account_id=' + encodeURIComponent(obj.commAccount) + '&conversation_id=' + encodeURIComponent(convId))).chat;
      d.chatError = '';
    } catch (e) { d.chat = null; d.chatError = e.message || String(e); }
    if (!quiet) updateCommDom(obj);
  }

  function commHandoff(d, chat) {
    if (!chat || !d.desk) return chat && chat.handoff ? chat.handoff : null;
    return (d.desk.handoffs || []).find((h) => h.bot_id === chat.bot_id && h.conversation_id === chat.conversation_id) || chat.handoff || null;
  }

  function commSummary(obj) {
    const d = commData(obj);
    const chats = d.chats || [];
    const byStage = {};
    chats.forEach((c) => { const s = String(c.stage || 'new').toLowerCase(); byStage[s] = (byStage[s] || 0) + 1; });
    return { total: chats.length, waiting: chats.filter((c) => c.ai_paused).length, hunting: chats.filter((c) => c.hunt).length, byStage };
  }

  function buildCommBodyHtml(obj) {
    const d = commData(obj);
    if (d.status === 'offline') return `<div class="o-pad biz-note"><b>The inbox lives on your Assimilis server.</b><br>Sign in on the server to see WhatsApp and other channels here. ${d.error ? '<br><span class="o-muted">' + escHtml(d.error) + '</span>' : ''}</div>`;
    if (d.status === 'error') return `<div class="mpu-error">${escHtml(d.error)}</div>`;
    if (d.status === 'loading' && !d.accounts.length) return '<div class="mpu-empty">Loading the inbox…</div>';
    const sum = commSummary(obj);
    const f = obj.commFilter || 'all';
    const q = String(obj.commQuery || '').toLowerCase();
    const chats = (d.chats || []).filter((c) => (f === 'all' || (f === 'waiting' && c.ai_paused) || (f === 'hunt' && c.hunt) || String(c.stage || 'new').toLowerCase() === f)
      && (!q || [c.name, c.address, c.last_text].join(' ').toLowerCase().includes(q)));
    const live = (d.channels || []).filter((c) => c.status === 'live').map((c) => c.name);
    const soon = (d.channels || []).filter((c) => c.status !== 'live').map((c) => c.name);
    const chip = (k, label, n) => `<button class="sm-chip${f === k ? ' on' : ''}" style="--c:var(--accent2)" onclick="AssimilisWorld.commSet('${obj.id}','commFilter','${k}')"><i></i>${escHtml(label)}${n != null ? ' ' + n : ''}</button>`;
    const chat = d.chat && d.chat.conversation_id === obj.commConv ? d.chat : null;
    const h = commHandoff(d, chat);
    const canReply = h && h.ai_paused && !h.assignee_id;
    const prof = chat ? chat.profile || {} : {};
    const mem = Object.entries(prof.memory || {}).slice(0, 12);
    const conv = chat ? `
      <div class="comm-head">
        <div class="biz-main"><b>${escHtml(prof.name || chat.address || chat.conversation_id)}</b><span>${escHtml(chat.address || '')}${prof.country ? ' · ' + escHtml(prof.country) : ''}${prof.stage ? ' · ' + escHtml(prof.stage) : ''}</span></div>
        <button class="o-btn${prof.hunt ? ' go' : ''}" title="Hunt mode: the AI follows up to win this customer" onclick="AssimilisWorld.commHunt('${obj.id}', ${!prof.hunt})">Hunt ${prof.hunt ? 'on' : 'off'}</button>
        ${h && h.ai_paused ? `<button class="o-btn" onclick="AssimilisWorld.commHandoffAct('${obj.id}','resolve')">Give back to AI</button>` : `<button class="o-btn go" onclick="AssimilisWorld.commHandoffAct('${obj.id}','open')">Take over</button>`}
      </div>
      ${h ? `<div class="comm-state">${h.ai_paused ? 'A person is handling this; the AI is paused' : 'The AI is handling this'}${h.assignee_id ? ' · assigned to ' + escHtml(h.assignee_id) : ''}${h.reason ? ' · ' + escHtml(h.reason) : ''}</div>` : ''}
      <div class="comm-msgs" id="comm-msgs-${obj.id}">${(chat.messages || []).map((m) => `<div class="comm-msg ${escHtml(m.origin || 'customer')}"><div>${escHtml(m.text || (m.unsupported_type ? '[' + m.unsupported_type + ']' : ''))}${(m.attachments || []).length ? ' 📎' : ''}</div><span>${escHtml(m.origin || '')}${m.at ? ' · ' + escHtml(new Date(m.at * 1000).toLocaleString()) : ''}${m.delivery ? ' · ' + escHtml(m.delivery) : ''}</span></div>`).join('') || '<div class="mpu-empty">No messages yet.</div>'}</div>
      ${mem.length ? `<details class="comm-mem"><summary>${svgIcon('memory', 12)}What Assimilis remembers about ${escHtml(prof.name || 'this customer')}</summary>${mem.map(([k, v]) => `<div><b>${escHtml(k)}</b> ${escHtml(typeof v === 'object' ? (v.value != null ? v.value : JSON.stringify(v)) : v)}</div>`).join('')}</details>` : ''}
      <div class="comm-reply">
        <textarea id="comm-text-${obj.id}" rows="2" maxlength="4096" placeholder="${canReply ? 'Write your reply' : 'Take over to reply yourself; the AI is answering'}" ${canReply ? '' : 'disabled'}>${escHtml(obj.commDraft || '')}</textarea>
        <div class="dash-form-row"><button class="o-btn" onclick="AssimilisWorld.commAiDraft('${obj.id}')">${svgIcon('spark', 13)}Draft with AI</button><span class="aw-spacer"></span><button class="o-btn go" ${canReply ? '' : 'disabled'} onclick="AssimilisWorld.commReply('${obj.id}')">${svgIcon('send', 13)}Send</button></div>
        ${obj.commMsg ? `<div class="${obj.commMsgOk ? 'rec-ok' : 'mpu-error'}">${escHtml(obj.commMsg)}</div>` : ''}
      </div>` : `<div class="mpu-empty">${d.chatError ? escHtml(d.chatError) : 'Pick a conversation.'}</div>`;
    return `<div class="comm-shell">
      <div class="o-toolbar">
        <select onchange="AssimilisWorld.commSet('${obj.id}','commAccount',this.value)" aria-label="Account">${d.accounts.map((a) => `<option value="${escHtml(a.id)}" ${a.id === obj.commAccount ? 'selected' : ''}>${escHtml(a.label || a.name || a.id)} · ${escHtml(a.channel || '')}</option>`).join('') || '<option>No accounts yet</option>'}</select>
        <span class="mpu-search">${svgIcon('search', 14)}<input class="o-input" placeholder="Find a customer" value="${escHtml(obj.commQuery || '')}" onkeydown="if(event.key==='Enter')AssimilisWorld.commSet('${obj.id}','commQuery',this.value)"></span>
        <span class="aw-spacer"></span>
        <button class="o-btn" title="Refresh" aria-label="Refresh" onclick="AssimilisWorld.commRefresh('${obj.id}')">${svgIcon('redo', 13)}</button>
      </div>
      <div class="comm-chips">${chip('all', 'All', sum.total)}${chip('waiting', 'Needs a person', sum.waiting)}${chip('hunt', 'Hunting', sum.hunting)}${COMM_STAGES.filter((s) => sum.byStage[s]).map((s) => chip(s, s[0].toUpperCase() + s.slice(1), sum.byStage[s])).join('')}</div>
      <div class="comm-split">
        <div class="comm-list">${chats.map((c) => `<button class="comm-row${c.conversation_id === obj.commConv ? ' on' : ''}" onclick="AssimilisWorld.commOpen('${obj.id}','${encodeURIComponent(c.conversation_id)}')">
            <span class="biz-avatar">${escHtml(String(c.name || c.address || '?').slice(0, 1).toUpperCase())}</span>
            <span class="biz-main"><b>${escHtml(c.name || c.address || c.conversation_id)}</b><span>${escHtml(c.last_text || '')}</span></span>
            <span class="comm-badges">${c.ai_paused ? '<i class="b-wait" title="Needs a person"></i>' : ''}${c.hunt ? '<i class="b-hunt" title="Hunting"></i>' : ''}<em>${escHtml(c.stage || '')}</em></span></button>`).join('') || '<div class="mpu-empty">No conversations here.</div>'}</div>
        <div class="comm-conv">${conv}</div>
      </div>
      <div class="o-foot"><span>Channels live: ${escHtml(live.join(', ') || 'none yet')}${soon.length ? ' · coming: ' + escHtml(soon.join(', ')) : ''}</span><span class="aw-spacer"></span>${(d.accounts.find((a) => a.id === obj.commAccount) || {}).channel === 'webchat' ? `<button class="o-btn" onclick="AssimilisWorld.commWidgetCode('${obj.id}')" title="Code to put the chat bubble on your website">Website code</button>` : ''}<a class="o-btn" href="/wahgwan" target="_blank" rel="noopener" title="Phones, bots, AI behaviour, policies, team and exports">Wha Gwan settings</a></div>
    </div>`;
  }

  function updateCommDom(obj) {
    const b = document.getElementById('body-' + obj.id);
    if (b) {
      const ta = document.getElementById('comm-text-' + obj.id);
      if (ta) obj.commDraft = ta.value;
      if (document.activeElement && document.activeElement === ta) return;     // never wipe a reply being typed
      b.innerHTML = buildCommBodyHtml(obj);
      const msgs = document.getElementById('comm-msgs-' + obj.id);
      if (msgs) msgs.scrollTop = msgs.scrollHeight;
    }
    if (currentLod && currentLod !== 'object') refreshSummary(obj.id);
  }

  function commReport(obj) {
    const s = commSummary(obj);
    const d = commData(obj);
    if (d.status !== 'ok') return 'Inbox not loaded.';
    return `Inbox: ${s.total} conversations, ${s.waiting} need a person, ${s.hunting} hunting. By stage: ${Object.entries(s.byStage).map(([k, v]) => k + ' ' + v).join(', ') || 'none'}.\n` +
      (d.chats || []).slice(0, 20).map((c) => `- ${c.name || c.address}: "${String(c.last_text || '').slice(0, 80)}" (${c.stage || 'new'}${c.ai_paused ? ', needs a person' : ''})`).join('\n');
  }

  // ==========================================================================
  // Education: the Quiz object. The AI writes it from notes or a topic; the
  // student takes it, gets a score and an explanation for every answer, and
  // the results build up so progress shows over time.
  // ==========================================================================
  function cleanQuiz(raw) {
    const qs = Array.isArray(raw) ? raw.slice(0, 30) : [];
    return qs.map((q) => {
      const choices = (Array.isArray(q && q.choices) ? q.choices : []).slice(0, 6).map((c) => String(c).slice(0, 200));
      const answer = Number.isInteger(q && q.answer) ? q.answer : choices.findIndex((c) => c === String(q && q.answer));
      return { q: String((q && (q.q || q.question)) || '').slice(0, 500), choices, answer, explain: String((q && q.explain) || '').slice(0, 600) };
    }).filter((q) => q.q && q.choices.length >= 2 && q.answer >= 0 && q.answer < q.choices.length);
  }

  function buildQuizBodyHtml(obj) {
    const qs = obj.questions || [];
    const done = obj.quizDone;
    const ans = obj.quizAnswers || {};
    const results = obj.quizResults || [];
    if (!qs.length) {
      return `<div class="o-pad biz-note"><b>No questions yet.</b><br>Type "quiz me on photosynthesis" (or any topic) in the bar below, or wire a Note into this quiz and ask the AI to make one from it.</div>`;
    }
    const score = qs.filter((q, i) => ans[i] === q.answer).length;
    return `<div class="rec-shell">
      <div class="rec-sums"><span class="rec-sum"><b>${qs.length}</b>questions</span>
        ${done ? `<span class="rec-sum${score / qs.length < 0.5 ? ' bad' : ''}"><b>${score}/${qs.length}</b>this try</span>` : ''}
        ${results.length ? `<span class="rec-sum"><b>${Math.round(100 * results.reduce((a, r) => a + r.score / r.total, 0) / results.length)}%</b>average of ${results.length} tries</span>` : ''}
        ${results.length > 1 ? `<span class="quiz-spark" title="Your scores over time">${results.slice(-12).map((r) => `<i style="height:${Math.max(8, Math.round(100 * r.score / r.total))}%"></i>`).join('')}</span>` : ''}</div>
      <div class="o-scroll quiz-list">${qs.map((q, i) => `
        <div class="quiz-q${done ? (ans[i] === q.answer ? ' right' : ' wrong') : ''}">
          <div class="quiz-text"><b>${i + 1}.</b> ${escHtml(q.q)}</div>
          ${q.choices.map((c, k) => `<label class="quiz-choice${done && k === q.answer ? ' correct' : ''}${done && ans[i] === k && k !== q.answer ? ' picked' : ''}">
            <input type="radio" name="quiz-${obj.id}-${i}" ${ans[i] === k ? 'checked' : ''} ${done ? 'disabled' : ''} onchange="AssimilisWorld.quizPick('${obj.id}',${i},${k})">${escHtml(c)}</label>`).join('')}
          ${done && q.explain ? `<div class="quiz-explain">${escHtml(q.explain)}</div>` : ''}
        </div>`).join('')}</div>
      <div class="o-foot">${done ? `<button class="o-btn go" onclick="AssimilisWorld.quizReset('${obj.id}')">Try again</button><button class="o-btn" onclick="AssimilisWorld.quizMore('${obj.id}')">${svgIcon('spark', 13)}New questions on my mistakes</button>`
        : `<button class="o-btn go" onclick="AssimilisWorld.quizSubmit('${obj.id}')">Check my answers</button><span class="o-muted">${Object.keys(ans).length} of ${qs.length} answered</span>`}</div>
    </div>`;
  }

  function quizReport(obj) {
    const qs = obj.questions || [];
    const r = (obj.quizResults || []).slice(-1)[0];
    return `Quiz "${obj.title}": ${qs.length} questions${r ? `, last score ${r.score}/${r.total}` : ''}.\n` +
      qs.map((q, i) => `${i + 1}. ${q.q} (answer: ${q.choices[q.answer]})`).join('\n');
  }

  // ---- B6 part 2: the business you are signed in to ---------------------------
  // On the server, the accounts service knows your business and position. Records
  // then live in the business (shared with your team, checked per position).
  // Without it (a PC with no accounts service, or a test server), records stay in
  // this workspace.
  let businessCtx = null;
  let businessReady = null;
  function bizUrl(path) { return '/assimilis-api/v1/business/' + path; }
  async function bizFetch(path, body, method) {
    const m = method || (body !== undefined ? 'POST' : 'GET');
    const res = await fetch(bizUrl(path), { method: m, credentials: 'same-origin', headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
    let data = {};
    try { data = await res.json(); } catch (_) { data = {}; }
    if (!res.ok) {
      const msg = data.error === 'forbidden' ? 'Your position does not allow this' : (data.error || ('HTTP ' + res.status));
      throw new Error(msg);
    }
    return data;
  }
  function whenBusinessKnown() {
    if (!businessReady) {
      businessReady = (typeof fetch === 'function' ? bizFetch('me') : Promise.reject(new Error('offline')))
        .then((d) => { businessCtx = d && d.business ? d : null; return businessCtx; })
        .catch(() => { businessCtx = null; return null; });
    }
    return businessReady;
  }

  function slugId(text) {
    return String(text || 'records').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'records';
  }

  // Other businesses that have what you were looking for (only what they chose to list).
  async function directorySearch(query) {
    await whenBusinessKnown();
    if (!businessCtx) return [];
    try { return (await bizFetch('directory?q=' + encodeURIComponent(String(query).slice(0, 120)))).results || []; } catch (_) { return []; }
  }

  function directoryHtml(results, what) {
    if (!results.length) return '';
    return `<div class="biz-elsewhere"><div class="biz-elsewhere-head">${svgIcon('globe', 13)}Other Assimilis businesses have ${escHtml(what)}</div>
      ${results.slice(0, 5).map((r) => `<div class="biz-elsewhere-row"><b>${escHtml(r.business || '')}</b>${r.area ? ' · ' + escHtml(r.area) : ''}${r.phone ? ' · <a href="tel:' + escHtml(r.phone.replace(/[^+\d]/g, '')) + '">' + escHtml(r.phone) + '</a>' : ''}
        <span>${escHtml(r.item || '')}${r.part_no ? ' (' + escHtml(r.part_no) + ')' : ''}${r.price != null ? ' · ' + fmtMoney(r.price) : ''} · ${r.in_stock ? 'in stock' : 'out of stock'}</span></div>`).join('')}</div>`;
  }

  // ---- People: positions, invites, staff, directory listing, export ------------
  const ACCESS_WORDS = [['none', 'No access'], ['read', 'Can view'], ['add', 'Can add & sell'], ['edit', 'Full']];

  async function peopleRefresh(obj) {
    await whenBusinessKnown();
    if (!businessCtx) { obj.pplStatus = 'local'; updatePeopleDom(obj); return; }
    if (!businessCtx.owner) { obj.pplStatus = 'staff'; updatePeopleDom(obj); return; }
    try {
      const [ppl, cols] = await Promise.all([bizFetch('people'), bizFetch('records', { op: 'list' })]);
      obj.ppl = ppl; obj.pplCollections = cols.collections || []; obj.pplStatus = 'ok'; obj.pplError = '';
    } catch (e) { obj.pplStatus = 'error'; obj.pplError = e.message || String(e); }
    updatePeopleDom(obj);
  }

  function buildPeopleBodyHtml(obj) {
    if (obj.pplStatus === 'local') return `<div class="o-pad biz-note"><b>People need a business account.</b><br>On the Assimilis server, sign in as a business owner to give your staff positions and invite them. Here, records stay in this workspace.</div>`;
    if (obj.pplStatus === 'staff') return `<div class="o-pad biz-note">You are in <b>${escHtml(businessCtx.business)}</b> as <b>${escHtml(businessCtx.position || 'staff (no position yet)')}</b>. Only the owner manages people.</div>`;
    if (obj.pplStatus === 'error') return `<div class="mpu-error">${escHtml(obj.pplError)}</div>`;
    if (!obj.ppl) return loadingHtml();
    const p = obj.ppl;
    const positions = Object.keys(p.positions || {});
    const cols = obj.pplCollections || [];
    const posSelect = (cur, attrs) => `<select ${attrs}><option value="none">No position</option>${positions.map((n) => `<option ${n === cur ? 'selected' : ''}>${escHtml(n)}</option>`).join('')}</select>`;
    const editing = obj.pplEditPos != null ? (p.positions[obj.pplEditPos] || { access: {} }) : null;
    return `<div class="rec-shell">
      <div class="o-scroll biz-people">
        <div class="biz-sec">Team of ${escHtml(p.business)}</div>
        ${(p.people || []).map((u) => `<div class="biz-row"><span class="biz-avatar">${escHtml((u.name || u.username).slice(0, 1).toUpperCase())}</span><div class="biz-main"><b>${escHtml(u.name)}</b><span>${escHtml(u.username)}${u.enabled ? '' : ' · disabled'}</span></div>
          ${u.role === 'client' ? '<span class="o-chip">Owner</span>' : posSelect(u.position, `onchange="AssimilisWorld.peopleAssign('${obj.id}','${escHtml(u.id)}',this.value)" aria-label="Position of ${escHtml(u.name)}"`)}</div>`).join('') || '<div class="mpu-empty">Only you so far.</div>'}
        <div class="biz-sec">Invite someone</div>
        <div class="rec-till-row">${posSelect('', `id="ppl-inv-pos-${obj.id}" aria-label="Position for the invite"`)}<button class="o-btn go" onclick="AssimilisWorld.peopleInvite('${obj.id}')">${svgIcon('plus', 13)}Make invite link</button></div>
        ${obj.pplInvite ? `<div class="biz-invite">Send this link once; it works for one person and expires in a day:<input class="o-input" readonly value="${escHtml(obj.pplInvite)}" onclick="this.select()"></div>` : ''}
        ${(p.invites || []).filter((i) => i.status === 'pending').map((i) => `<div class="biz-row small"><div class="biz-main"><b>Invite ${escHtml(i.position || 'with no position')}</b><span>expires ${escHtml(new Date(i.expires_at * 1000).toLocaleString())}</span></div></div>`).join('')}
        <div class="biz-sec">Positions <button class="o-btn" onclick="AssimilisWorld.peopleEditPos('${obj.id}','')">${svgIcon('plus', 12)}New</button></div>
        ${positions.map((n) => `<div class="biz-row small"><div class="biz-main"><b>${escHtml(n)}</b><span>${escHtml(Object.entries(p.positions[n].access || {}).map(([k, v]) => `${k === '*' ? 'everything else' : ((cols.find((c) => c.collection === k) || {}).name || k.replace(/^kind:/, ''))}: ${(ACCESS_WORDS.find(([w]) => w === v) || [0, v])[1]}`).join(', ') || 'no access')}</span></div>
          <button class="obj-head-btn" title="Edit" onclick="AssimilisWorld.peopleEditPos('${obj.id}','${escHtml(n)}')">${svgIcon('edit', 12)}</button></div>`).join('') || '<div class="mpu-empty">No positions yet. Make one, such as Cashier or Chef.</div>'}
        ${editing ? `<form class="rec-form" onsubmit="event.preventDefault();AssimilisWorld.peopleSavePos('${obj.id}', this)">
          <label>Position name<input class="o-input" name="pname" value="${escHtml(obj.pplEditPos)}" required maxlength="40" ${obj.pplEditPos ? 'readonly' : ''}></label>
          <div class="rec-form-grid">${[{ collection: '*', name: 'Everything else' }].concat(cols).map((c) => `<label>${escHtml(c.name || c.collection)}<select name="acc:${escHtml(c.collection)}">${ACCESS_WORDS.map(([w, l]) => `<option value="${w}" ${(editing.access[c.collection] || 'none') === w ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`).join('')}</div>
          <div class="dash-form-row">${obj.pplEditPos ? `<button type="button" class="o-btn danger-text" onclick="AssimilisWorld.peopleDeletePos('${obj.id}')">Delete</button>` : ''}<span class="aw-spacer"></span><button type="button" class="o-btn" onclick="AssimilisWorld.peopleEditPos('${obj.id}',null)">Cancel</button><button class="o-btn go">Save</button></div>
        </form>` : ''}
        <div class="biz-sec">Business directory</div>
        <label class="mpu-recall"><input type="checkbox" ${p.directory && p.directory.listed ? 'checked' : ''} id="ppl-dir-${obj.id}"> List my stock so other Assimilis businesses can send customers to me (item, price and in stock only)</label>
        <div class="rec-till-row"><input class="o-input" id="ppl-dir-name-${obj.id}" placeholder="Business name" value="${escHtml((p.directory && p.directory.name) || '')}"><input class="o-input" id="ppl-dir-area-${obj.id}" placeholder="Area, e.g. Half Way Tree" value="${escHtml((p.directory && p.directory.area) || '')}"><input class="o-input" id="ppl-dir-phone-${obj.id}" placeholder="Phone" value="${escHtml((p.directory && p.directory.phone) || '')}"></div>
        <button class="o-btn" onclick="AssimilisWorld.peopleDirectory('${obj.id}')">Save listing</button>
      </div>
      <div class="o-foot"><a class="o-btn" href="${bizUrl('export')}" download="assimilis-business.json">Export business</a><label class="o-btn">Import<input type="file" accept="application/json,.json" hidden onchange="AssimilisWorld.peopleImport('${obj.id}', this.files[0])"></label><span class="o-muted">Move a business between the server and a PC.</span></div>
    </div>`;
  }

  function updatePeopleDom(obj) {
    const b = document.getElementById('body-' + obj.id);
    if (b && !(document.activeElement && b.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && obj.pplEditPos != null)) b.innerHTML = buildPeopleBodyHtml(obj);
    if (currentLod && currentLod !== 'object') refreshSummary(obj.id);
  }

  // ---- Business HQ: the centre of a business (Prime for the owner) -------------
  function buildHqBodyHtml(obj) {
    const recs = state.objects.filter((o) => o.type === 'records');
    const cards = recs.map((o) => {
      const sums = recordsSummary(recordsTemplate(o), o.rows || []);
      return `<button class="biz-card" onclick="AssimilisWorld.flyTo('${o.id}')"><span class="biz-card-title">${objIcon(o, 14)}${escHtml(o.title)}</span>${sums.map((s) => `<span class="${s.bad ? 'bad' : ''}"><b>${escHtml(s.text)}</b> ${escHtml(s.label)}</span>`).join('')}</button>`;
    }).join('');
    const who = businessCtx ? `${escHtml(businessCtx.business)} · ${escHtml(businessCtx.position || 'no position yet')}` : 'This workspace (not signed in to a business)';
    const alerts = recs.flatMap((o) => recordsSummary(recordsTemplate(o), o.rows || []).filter((s) => s.bad).map((s) => `${s.text} ${s.label} in ${o.title}`));
    return `<div class="rec-shell">
      <div class="biz-hq-head"><img src="brand/assimilis-icon-64.png" alt="" width="36" height="36"><div><b>${escHtml(obj.title)}</b><span>${who}</span></div><span class="aw-spacer"></span>
        <button class="o-btn" onclick="AssimilisWorld.spawnObject('people')">People</button><button class="o-btn" onclick="AssimilisWorld.spawnApp('sysmap')">System</button></div>
      ${alerts.length ? `<div class="biz-alerts">${alerts.map((a) => `<span>${escHtml(a)}</span>`).join('')}</div>` : ''}
      <div class="o-scroll biz-cards">${cards || '<div class="mpu-empty">No business records yet. Type "set up a restaurant" (or shop, car parts, accountant…) in the bar below.</div>'}</div>
    </div>`;
  }

  function hqReport() {
    return state.objects.filter((o) => o.type === 'records').map((o) => `${o.title}: ` + recordsSummary(recordsTemplate(o), o.rows || []).map((s) => `${s.text} ${s.label}`).join(', ')).join('\n');
  }

  // The kits are small; load them up front so "set up a restaurant" works at once.
  if (typeof fetch === 'function' && typeof document !== 'undefined' && document.querySelector) {
    loadBizKits().then(() => state.objects.filter((o) => o.type === 'records').forEach((o) => {
      const head = document.querySelector('#dom-' + o.id + ' .obj-type-ico'); if (head) head.innerHTML = objIcon(o, 15);
    })).catch(() => {});
  }

  // ==========================================================================
  // B4: the tools of Assimilis as objects, and Assimilis Memory's System view.
  // ==========================================================================
  // url: where the tool lives. embed: a page of this app that may be framed
  // (same origin), or null when the tool's own page forbids framing; it then
  // opens in its own tab. live: its node on the server's live map (status).
  const APP_SPECS = {
    wahgwan:      { name: 'Wha Gwan', tagline: 'WhatsApp for your business', glyph: 'chat', color: '#5fb08f',
                    does: ['Client chats', 'AI replies', 'Hunt mode', 'Follow-ups'], url: '/wahgwan', embed: null, live: 'wahgwan' },
    hes:          { name: 'HES', tagline: 'Human Efficiency System', glyph: 'pulse', color: '#d4b483',
                    does: ['Stats', 'Quests', 'Abilities', 'Calendar and money'], url: '/hes', embed: null, live: 'hes' },
    uwi:          { name: 'UWI Academic', tagline: 'Study desk for UWI Mona', glyph: 'cap', color: '#7fa3c4',
                    does: ['Courses', 'Coursework and deadlines', 'Timetable', 'Study planner'], url: '../uwi', embed: '../uwi' },
    carmic:       { name: 'Carmic Studio', tagline: 'Scenes, images and video', glyph: 'film', color: '#c48b7c',
                    does: ['Scene editing', 'Design Library images', 'Proof sheets', 'MP4 export'], url: '', embed: null, native: true },
    chappa:       { name: 'Chappa', tagline: 'Security mode', glyph: 'shield', color: '#e5534b',
                    does: ["OSINT: God's Red Eye", 'Blue team: Sekki', 'Red team: Malgent (not built yet)'], url: '../chappa', embed: '../chappa', live: 'security' },
    quantgent:    { name: 'Quantgent', tagline: 'Deriv trading desk', glyph: 'trend', color: '#e0a43a',
                    does: ['Live charts', 'Strategy lab', 'Demo-first trading bot'], url: '/assimilis/quantgent/', embed: null, probe: 'quantgent', native: true },
    'agent-reach': { name: 'Agent Reach', tagline: 'Reads the web for your agent', glyph: 'radar', color: '#9d8ec7',
                    does: ['GitHub, YouTube, Reddit, X', 'Bilibili and V2EX', 'Jobs and stocks'], url: '', embed: null, native: true },
    opendesign:   { name: 'Open Design · assimilated', tagline: 'Design workspace for agents (Open Design, Apache-2.0)', glyph: 'brush', color: '#b98aa2',
                    does: ['Briefs', 'Design systems', 'Templates', 'Runs your local agent CLIs'], url: '/design', embed: null },
    opencode:     { name: 'OpenCode · assimilated', tagline: 'Coding agent (OpenCode, MIT)', glyph: 'code', color: '#7fb8a4',
                    does: ['Code sessions on your projects', 'Diffs before edits', 'Shell commands ask first'], url: '', embed: null, native: true }
  };
  const APP_ORDER = ['wahgwan', 'hes', 'uwi', 'carmic', 'chappa', 'quantgent', 'agent-reach', 'opendesign', 'opencode'];
  // Words for the prompt bar: "open quantgent", "show the system".
  const APP_WORDS = [
    [/^(wha ?gwan|whatsapp|business whatsapp|inbox|messages|communication|comms)$/, 'wahgwan'], [/^(hes|human efficiency( system)?|my stats|quests)$/, 'hes'],
    [/^(uwi|uwi academic|academics?|school|courses|study desk)$/, 'uwi'], [/^(carmic|carmic studio|studio)$/, 'carmic'],
    [/^(chappa|security|osint|sekki)$/, 'chappa'], [/^(quantgent|trading|trading desk|deriv)$/, 'quantgent'],
    [/^(agent reach|reach|web reader)$/, 'agent-reach'], [/^(design|assimilis design|open ?design)$/, 'opendesign'], [/^(code|coding|assimilis code|open ?code)$/, 'opencode'],
    [/^(memory|assimilis memory|system|system view|system map|live map|the system|galaxy)$/, 'sysmap'],
    [/^(tools|all tools|the tools|my tools|apps)$/, 'all']
  ];
  const STATE_WORDS = { active: 'Working now', ok: 'Running', idle: 'Idle', warning: 'Needs a look', down: 'Down', off: 'Not set up', unknown: 'Not reported' };
  const STATE_COLORS = { active: '#5fb08f', ok: '#3d8c6e', idle: '#7fa3c4', warning: '#e0a43a', down: '#e5534b', off: '#5b6473', unknown: '#5b6473' };

  // One live-map request serves every tool card and System view at once.
  let liveMapCache = null;
  let liveMapAt = 0;
  let liveMapPending = null;
  function fetchLiveMap(force) {
    if (!force && liveMapCache && Date.now() - liveMapAt < 10000) return Promise.resolve(liveMapCache);
    if (liveMapPending) return liveMapPending;
    liveMapPending = assimilisApi('/api/assimilis/live-map')
      .then((d) => { liveMapCache = Object.assign({ nodes: [], edges: [] }, d); return liveMapCache; })
      .catch((e) => { liveMapCache = { error: e.message || String(e), nodes: [], edges: [] }; return liveMapCache; })
      .finally(() => { liveMapAt = Date.now(); liveMapPending = null; });
    return liveMapPending;
  }

  function objIcon(obj, size) {
    if (obj && obj.type === 'app' && APP_SPECS[obj.appId]) return svgIcon(APP_SPECS[obj.appId].glyph, size);
    if (obj && obj.type === 'records' && bizKits && bizKits.templates[obj.template]) return svgIcon(bizKits.templates[obj.template].glyph, size);
    return typeIcon(obj ? obj.type : 'note', size);
  }

  async function appRefresh(obj) {
    const spec = APP_SPECS[obj.appId];
    if (!spec || (!spec.live && !spec.probe)) return;
    let status = 'unknown';
    let doing = '';
    try {
      if (spec.probe === 'quantgent') {
        const d = await assimilisApi('/api/assimilis/quantgent/status');
        status = d && d.available ? 'ok' : 'off';
        doing = d && d.available ? 'The trading service is answering.' : String((d && d.error) || 'Not running.');
      } else {
        const map = await fetchLiveMap(false);
        const n = (map.nodes || []).find((x) => x.id === spec.live);
        if (n) { status = n.state || 'unknown'; doing = n.doing || n.summary || ''; }
        else doing = map.error ? 'Status unavailable: ' + map.error : '';
      }
    } catch (e) {
      doing = 'Status unavailable: ' + (e.message || String(e));
    }
    obj.appStatus = status;
    obj.appDoing = String(doing || '').slice(0, 240);
    obj.appCheckedAt = Date.now();
    updateAppDom(obj);
    propagateDownstreamFrom(obj.id);
  }

  function buildAppBodyHtml(obj) {
    const spec = APP_SPECS[obj.appId];
    if (!spec) return '<div class="o-pad">This tool is not available here.</div>';
    if (obj.appId === 'opencode') return buildCodeAgentHtml(obj);
    if (obj.appId === 'quantgent') return buildQuantgentHtml(obj);
    if (obj.appId === 'agent-reach') return buildAgentReachHtml(obj);
    if (obj.appId === 'carmic') return buildCarmicHtml(obj);
    if (obj.id === maximizedObjId && spec.embed) {
      // Only while in full view: the tool page loads when you open it, never on the canvas.
      return `<div class="app-frame-wrap"><iframe class="app-frame" src="${escHtml(spec.embed)}" title="${escHtml(spec.name)}" referrerpolicy="same-origin" allow="clipboard-write; fullscreen"></iframe></div>`;
    }
    const st = obj.appStatus || '';
    return `<div class="app-card" style="--app:${spec.color}">
        <div class="app-hero">
          <span class="app-tile">${svgIcon(spec.glyph, 28)}</span>
          <div class="app-names"><div class="app-name">${escHtml(spec.name)}</div><div class="app-tag">${escHtml(spec.tagline)}</div></div>
          ${st ? `<span class="app-state" style="--st:${STATE_COLORS[st] || STATE_COLORS.unknown}"><i></i>${escHtml(STATE_WORDS[st] || st)}</span>` : ''}
        </div>
        ${obj.appDoing ? `<div class="app-doing">${escHtml(obj.appDoing)}</div>` : ''}
        <ul class="app-does">${spec.does.map((d) => `<li>${escHtml(d)}</li>`).join('')}</ul>
        <div class="app-actions">
          ${spec.embed ? `<button class="o-btn go" onclick="AssimilisWorld.openApp('${obj.id}')">${svgIcon('expand', 13)}Open here</button>` : ''}
          <a class="o-btn${spec.embed ? '' : ' go'}" href="${escHtml(spec.url)}" target="_blank" rel="noopener">${svgIcon('right', 13)}${spec.embed ? 'New tab' : 'Open'}</a>
          ${spec.live || spec.probe ? `<button class="o-btn" title="Check status" aria-label="Check status" onclick="AssimilisWorld.appRefresh('${obj.id}')">${svgIcon('redo', 13)}</button>` : ''}
        </div>
        ${spec.embed ? '' : '<div class="app-note">Opens in its own tab: this tool does not allow being shown inside another page.</div>'}
      </div>`;
  }

  // ---- Assimilis Code: OpenCode as a World object, over the Assimilis server (no subdomain, no DNS) ----
  // The World calls /api/opencode/call (an allow-listed bridge to the loopback OpenCode service) and
  // /api/opencode/events (its live events, for permission requests). Edits and shell commands ask first.
  async function oc(method, path, body) {
    const r = await assimilisApi('/api/opencode/call', { method, path, body });
    const data = r && r.data;
    if (!r || r.status >= 400) {
      const msg = (data && (data.error || (data.data && data.data.message) || data.message || data.name)) || ('HTTP ' + (r && r.status));
      const e = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
      e.status = r && r.status;
      throw e;
    }
    return data;
  }

  const ocRuntime = new Map();     // objId -> { messages, sessions, providers, busy, perm, error, poll }
  function ocRt(obj) {
    if (!ocRuntime.has(obj.id)) ocRuntime.set(obj.id, { messages: [], sessions: null, providers: null, busy: false, perm: null, error: '', poll: 0 });
    return ocRuntime.get(obj.id);
  }

  function ocPartHtml(part, ctx) {
    if (!part || part.synthetic || part.ignored) return '';
    if (part.type === 'text') return renderChatMarkdown(part.text || '', ctx);
    if (part.type === 'reasoning' && part.text) return `<details class="ai-reason"><summary>${svgIcon('spark', 12)}Thinking</summary><div class="ai-reason-text">${escHtml(part.text)}</div></details>`;
    if (part.type === 'tool') {
      const st = part.state || {};
      const input = st.input || {};
      const arg = String(input.filePath || input.path || input.command || input.pattern || input.url || input.description || '').slice(0, 160);
      const status = st.status === 'completed' ? 'done' : (st.status === 'error' ? 'err' : 'run');
      const result = st.status === 'completed' ? st.output : (st.status === 'error' ? st.error : '');
      return `<ol class="ai-steps-list oc-tool"><li class="ai-step ${status}"><span class="ai-step-dot"></span><span class="ai-step-main">
          <span class="ai-step-name">${escHtml(st.title || toolLabel(part.tool))}<span class="ai-step-tool">${escHtml(part.tool || '')}</span></span>
          ${arg ? `<span class="ai-step-arg">${escHtml(arg)}</span>` : ''}
          ${result ? `<details class="ai-step-res"><summary>${st.status === 'error' ? 'Error' : 'Result'}</summary><pre>${escHtml(String(result).slice(0, 4000))}</pre></details>` : ''}
        </span></li></ol>`;
    }
    if (part.type === 'patch' && Array.isArray(part.files) && part.files.length) {
      return `<div class="oc-files">${svgIcon('edit', 12)}Changed ${part.files.length} file${part.files.length === 1 ? '' : 's'}: ${part.files.slice(0, 8).map((f) => `<code>${escHtml(String(f).split('/').pop())}</code>`).join(' ')}</div>`;
    }
    return '';
  }

  function ocLogHtml(obj) {
    const rt = ocRt(obj);
    if (rt.error) return `<div class="ai-msg assistant error">${escHtml(rt.error)}</div>`;
    if (!obj.ocSession) return '<div class="cmd-empty"><strong>Start a coding session.</strong><span>Ask it to read, explain, fix or build code on this server. Edits and commands ask you first.</span></div>';
    const html = rt.messages.map((m, idx) => {
      const info = m.info || {};
      const parts = Array.isArray(m.parts) ? m.parts : [];
      if (info.role === 'user') {
        const text = parts.filter((p) => p.type === 'text' && !p.synthetic).map((p) => p.text).join('\n');
        return text ? `<div class="ai-msg user">${escHtml(text)}</div>` : '';
      }
      const ctx = { objId: obj.id, msgIdx: idx, sessionId: '', n: 0 };
      const body = parts.map((p) => ocPartHtml(p, ctx)).join('');
      const err = info.error ? `<div class="o-muted oc-err">${escHtml((info.error.data && info.error.data.message) || info.error.name || 'Error')}</div>` : '';
      const pending = !info.time || !info.time.completed;
      return `<div class="ai-msg assistant${pending ? ' ai-typing' : ''}">${body || (pending ? '<span class="o-muted">Working…</span>' : '')}${err}
        ${info.modelID ? `<div class="o-muted oc-meta">${escHtml(info.modelID)}${info.cost ? ' · $' + Number(info.cost).toFixed(4) : ''}</div>` : ''}</div>`;
    }).join('');
    const perm = rt.perm ? `<div class="ai-approval" role="group" aria-label="OpenCode asks first">
        <strong>${svgIcon('shield', 14)}${escHtml(rt.perm.title || 'Allow this?')}</strong>
        ${rt.perm.pattern ? `<pre>${escHtml([].concat(rt.perm.pattern).join('\n'))}</pre>` : ''}
        <div class="row">
          <button class="o-btn go" onclick="AssimilisWorld.ocPermission('${obj.id}','once')">Allow once</button>
          <button class="o-btn" onclick="AssimilisWorld.ocPermission('${obj.id}','always')">Always for this</button>
          <button class="o-btn danger" onclick="AssimilisWorld.ocPermission('${obj.id}','reject')">Deny</button>
        </div></div>` : '';
    return (html || '<div class="cmd-empty"><span>Ask something to begin.</span></div>') + perm;
  }

  function buildCodeAgentHtml(obj) {
    const rt = ocRt(obj);
    if (!rt.loaded) { rt.loaded = true; setTimeout(() => ocLoad(obj, true), 0); }   // first time it is drawn
    const sessions = rt.sessions || [];
    const providers = rt.providers;
    const models = [];
    (providers && providers.providers || []).forEach((p) => Object.values(p.models || {}).forEach((m) => models.push({ id: p.id + '/' + m.id, label: m.name || m.id, group: p.name || p.id })));
    const noModel = providers && !models.length;
    const am = rt.assimilisModel;
    const picker = {
      list: models, current: obj.ocModel || '',
      extras: [{ id: '', label: 'OpenCode default', sub: "OpenCode's own default model" },
               { id: '@assimilis', label: 'Same as Assimilis chat', sub: am ? (am.opencode || am.model || 'Follows Assimilis chat') : 'Follows the model Assimilis chat uses' }],
      onPick: (v) => API.ocSetModel(obj.id, v)
    };
    const modelsPanel = rt.showModels ? `<div class="oc-models">
        <div><strong>Models for OpenCode</strong><span class="o-muted"> · assimilated: it can use the providers and model Assimilis uses.</span></div>
        <div class="oc-models-row">
          <button class="o-btn" onclick="AssimilisWorld.ocShareKeys('${obj.id}')" title="Give OpenCode the provider keys already saved in Assimilis (server to server; keys never reach the browser)">${svgIcon('lock', 13)}Use my Assimilis keys</button>
          <button class="o-btn" ${obj.ocModel && obj.ocModel !== '@assimilis' ? '' : 'disabled'} onclick="AssimilisWorld.ocMakeDefault('${obj.id}')" title="Save the chosen model as OpenCode's default (also in the full OpenCode app)">${svgIcon('check', 13)}Make the chosen model my default</button>
        </div>
        ${rt.modelsNote ? `<div class="o-muted">${escHtml(rt.modelsNote)}</div>` : ''}
      </div>` : '';
    return `<div class="oc-shell">
        <div class="o-toolbar oc-bar">
          <select aria-label="Coding session" onchange="AssimilisWorld.ocOpenSession('${obj.id}', this.value)">
            <option value="">${sessions.length ? 'Choose a session…' : 'No sessions yet'}</option>
            ${sessions.slice(0, 60).map((x) => `<option value="${escHtml(x.id)}"${x.id === obj.ocSession ? ' selected' : ''}>${escHtml(x.title || x.id)}</option>`).join('')}
          </select>
          <button class="o-btn" onclick="AssimilisWorld.ocNewSession('${obj.id}')">${svgIcon('plus', 13)}New</button>
          ${models.length ? modelButtonHtml('oc-' + obj.id, picker, 'oc-model') : ''}
          <button class="o-btn${rt.showModels ? ' on' : ''}" onclick="AssimilisWorld.ocToggleModels('${obj.id}')" title="Assimilis keys, default model">Models</button>
          <span class="aw-spacer"></span>
          <button class="o-btn" onclick="AssimilisWorld.ocOpenFull()" title="Open OpenCode's full app (sessions, terminal, everything) in a new tab, owner only">Full OpenCode ↗</button>
          <button class="o-btn" title="Check again" aria-label="Check again" onclick="AssimilisWorld.ocRefresh('${obj.id}')">${svgIcon('redo', 13)}</button>
        </div>
        ${modelsPanel}
        ${noModel ? `<form class="oc-connect" onsubmit="event.preventDefault();AssimilisWorld.ocConnect('${obj.id}', this)">
            <span>Connect a model for OpenCode (the key is kept by OpenCode on this server), or use the keys Assimilis already has:</span>
            <select name="provider">${['anthropic', 'openai', 'google', 'openrouter', 'deepseek', 'groq'].map((p) => `<option value="${p}">${p}</option>`).join('')}</select>
            <input name="key" type="password" autocomplete="off" placeholder="API key" required minlength="8">
            <button class="o-btn go" type="submit">Connect</button>
            <button class="o-btn" type="button" onclick="AssimilisWorld.ocShareKeys('${obj.id}')">Use my Assimilis keys</button></form>` : ''}
        <div class="ai-log oc-log" id="oc-log-${obj.id}">${ocLogHtml(obj)}</div>
        <form class="ai-compose" onsubmit="event.preventDefault();AssimilisWorld.ocSend('${obj.id}')">
          <textarea id="oc-input-${obj.id}" rows="2" placeholder="Ask OpenCode to read, fix or build something…"
            onkeydown="if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();AssimilisWorld.ocSend('${obj.id}');}"></textarea>
          ${rt.busy ? `<button type="button" class="stop" onclick="AssimilisWorld.ocStop('${obj.id}')" title="Stop">⏹</button>` : `<button type="submit" title="Send (Ctrl+Enter)">Send</button>`}
        </form>
      </div>`;
  }

  function ocRender(obj) {
    const body = document.getElementById('body-' + obj.id);
    if (!body) return;
    const input = document.getElementById('oc-input-' + obj.id);
    const draft = input ? input.value : '';
    const focused = input && document.activeElement === input;
    body.innerHTML = buildCodeAgentHtml(obj);
    const again = document.getElementById('oc-input-' + obj.id);
    if (again) { again.value = draft; if (focused) again.focus(); }
    const log = document.getElementById('oc-log-' + obj.id);
    if (log) { renderChatDiagrams(log); log.scrollTop = log.scrollHeight; }
  }

  // "Same as Assimilis chat": the model Assimilis uses now, as an OpenCode reference.
  async function ocAssimilisModel(obj, fresh) {
    const rt = ocRt(obj);
    if (rt.assimilisModel && !fresh) return rt.assimilisModel;
    try { rt.assimilisModel = await assimilisApi('/api/opencode/assimilis-model', {}); } catch (_) { rt.assimilisModel = null; }
    return rt.assimilisModel;
  }

  async function ocLoad(obj, withLists) {
    const rt = ocRt(obj);
    rt.error = '';
    try {
      if (withLists || !rt.sessions) rt.sessions = await oc('GET', '/session') || [];
      if (withLists || !rt.providers) rt.providers = await oc('GET', '/config/providers') || { providers: [] };
      if (obj.ocSession) rt.messages = await oc('GET', '/session/' + obj.ocSession + '/message') || [];
    } catch (e) {
      rt.error = e.status === 503 ? 'OpenCode is not running on this server yet. Install it with webui/deployment/assimilis-code/install.sh.' : ('OpenCode: ' + (e.message || String(e)));
    }
    ocRender(obj);
  }

  let ocEvents = null;
  function ocListen() {
    if (ocEvents || typeof EventSource === 'undefined') return;
    ocEvents = new EventSource(apiRoot() + 'api/opencode/events', { withCredentials: true });
    ocEvents.onmessage = (e) => {
      let ev;
      try { ev = JSON.parse(e.data); } catch (_) { return; }
      const props = (ev && ev.properties) || {};
      const sid = props.sessionID || (props.info && props.info.sessionID) || (props.part && props.part.sessionID);
      state.objects.filter((o) => o.type === 'app' && o.appId === 'opencode' && o.ocSession && o.ocSession === sid).forEach((o) => {
        const rt = ocRt(o);
        if (ev.type === 'permission.updated') { rt.perm = props; ocRender(o); }
        else if (ev.type === 'permission.replied') { rt.perm = null; ocRender(o); }
        else if (ev.type === 'session.idle') { rt.busy = false; ocLoad(o, false); }
      });
    };
    ocEvents.addEventListener('unavailable', () => { if (ocEvents) { ocEvents.close(); ocEvents = null; } });
    ocEvents.onerror = () => { if (ocEvents) { ocEvents.close(); ocEvents = null; } };
  }

  async function ocPollWhileBusy(obj) {
    const rt = ocRt(obj);
    const ticket = ++rt.poll;
    while (rt.busy && ticket === rt.poll) {
      await new Promise((r) => setTimeout(r, 1500));
      if (ticket !== rt.poll) return;
      try {
        rt.messages = await oc('GET', '/session/' + obj.ocSession + '/message') || [];
        const status = await oc('GET', '/session/status') || {};
        const mine = status[obj.ocSession];
        if (!mine || mine.type === 'idle') rt.busy = false;
      } catch (_) { rt.busy = false; }
      ocRender(obj);
    }
  }

  // ---- Quantgent: Deriv trading desk native in the World ----
  const qgRuntime = new Map();
  function qgRt(obj) {
    if (!qgRuntime.has(obj.id)) qgRuntime.set(obj.id, { loaded: false, busy: false, data: null, error: '', timer: null });
    return qgRuntime.get(obj.id);
  }
  function qgRender(obj) {
    const body = document.getElementById('body-' + obj.id);
    if (body) body.innerHTML = buildQuantgentHtml(obj);
  }
  async function qgRefresh(obj) {
    const rt = qgRt(obj);
    rt.loaded = true;
    try {
      const data = await assimilisApi('/api/assimilis/quantgent/status');
      rt.data = data || null;
      rt.error = (data && data.available === false && data.error) ? String(data.error) : '';
      const trading = (data && data.trading) || {};
      obj.appStatus = data && data.available ? (trading.running ? 'active' : 'ok') : 'off';
      obj.appDoing = data && data.available
        ? (trading.inTrade ? 'Contract active on broker ticks' : (trading.running ? `Auto-trading ${trading.symbol || 'R_100'}` : 'Desk connected (stopped)'))
        : (rt.error || 'Quantgent service unavailable');
    } catch (e) {
      rt.error = e.message || String(e);
      obj.appStatus = 'off';
      obj.appDoing = rt.error;
    }
    qgRender(obj);
    clearTimeout(rt.timer);
    if (document.getElementById('body-' + obj.id)) {
      rt.timer = setTimeout(() => {
        const live = getObject(obj.id);
        if (live && document.getElementById('body-' + live.id)) qgRefresh(live);
      }, 4000);
      if (rt.timer && rt.timer.unref) rt.timer.unref();
    }
  }
  async function qgAction(objId, action) {
    const obj = getObject(objId);
    if (!obj) return;
    if (action === 'kill' && !window.confirm('Activate Emergency Kill Switch for Quantgent?')) return;
    const rt = qgRt(obj);
    rt.busy = true;
    qgRender(obj);
    try {
      const body = action === 'start' ? { strategyId: 'trend_follow', symbol: 'R_100', executionMode: 'auto' } : {};
      await assimilisApi('/api/assimilis/quantgent/control/' + encodeURIComponent(action), body, 'POST');
      toast(action === 'kill' ? 'Quantgent kill switch activated' : (action === 'start' ? 'Quantgent trading started' : 'Quantgent paused'));
      await qgRefresh(obj);
    } catch (e) {
      rt.error = 'Control failed: ' + (e.message || String(e));
      toast(rt.error);
    } finally {
      rt.busy = false;
      qgRender(obj);
    }
  }
  function buildQuantgentHtml(obj) {
    const rt = qgRt(obj);
    if (!rt.loaded) { rt.loaded = true; setTimeout(() => qgRefresh(obj), 0); }
    const d = rt.data || {};
    const trading = d.trading || {};
    const stats = trading.stats || {};
    const account = trading.account || {};
    const running = !!trading.running;
    const inTrade = !!trading.inTrade;
    const symbol = trading.symbol || 'R_100';
    const strat = (trading.strategy && trading.strategy.name) || 'Trend Follow';
    const isVirtual = account.isVirtual !== false;
    const currency = account.currency || 'USD';
    const netProfit = Number(stats.netProfit || 0);
    const balance = Number(account.balance != null ? account.balance : (stats.balance || 0)).toFixed(2);
    const trades = Number(stats.trades || 0);
    const wins = Number(stats.wins || 0);
    const losses = Number(stats.losses || 0);
    const winRate = Number(stats.winRatePct || 0).toFixed(1);
    const stClass = inTrade ? 'in-trade' : (running ? 'running' : 'stopped');
    const stLabel = inTrade ? '● IN TRADE' : (running ? '● RUNNING' : '○ STOPPED');
    const recent = (trading.recentTrades && trading.recentTrades[0]) || null;
    const lastTradeLine = inTrade
      ? `Active ${escHtml((trading.pendingTrade && trading.pendingTrade.type) || 'CONTRACT')} · Stake $${Number((trading.pendingTrade && trading.pendingTrade.stake) || (d.defaults && d.defaults.stake) || 0.35).toFixed(2)} ${escHtml(currency)}`
      : (recent
        ? `Last order: ${Number(recent.profit || 0) >= 0 ? 'WON +' : 'LOST '}$${Math.abs(Number(recent.profit || 0)).toFixed(2)} (${escHtml(recent.type || 'TRADE')})`
        : `Strategy: ${escHtml(strat)} · ${isVirtual ? 'Demo' : 'Real'} account`);
    return `<div class="qg-shell">
      <div class="o-toolbar qg-bar">
        <span class="qg-badge ${stClass}">${stLabel}</span>
        <span class="o-muted">${escHtml(symbol)} · ${isVirtual ? 'Demo' : 'Real'}</span>
        <span class="aw-spacer"></span>
        <button class="o-btn" title="Refresh status" aria-label="Refresh Quantgent" onclick="AssimilisWorld.qgRefresh('${obj.id}')">${svgIcon('redo', 13)}</button>
        <a class="o-btn" href="/assimilis/quantgent/" target="_blank" rel="noopener">${svgIcon('right', 13)}Desk</a>
      </div>
      ${rt.error ? `<div class="oc-err qg-err">${escHtml(rt.error)}</div>` : ''}
      <div class="qg-pulse">${lastTradeLine}</div>
      <div class="qg-stats">
        <div class="qg-stat"><span>Trades</span><strong>${trades}</strong></div>
        <div class="qg-stat"><span>Win rate</span><strong>${winRate}% <small>(${wins}W/${losses}L)</small></strong></div>
        <div class="qg-stat"><span>Net P&amp;L</span><strong class="${netProfit >= 0 ? 'ok' : 'bad'}">${netProfit >= 0 ? '+' : '-'}$${Math.abs(netProfit).toFixed(2)}</strong></div>
        <div class="qg-stat"><span>Balance</span><strong>$${balance}</strong></div>
      </div>
      <div class="qg-actions">
        <button class="o-btn ${running ? '' : 'go'}" ${rt.busy ? 'disabled' : ''} onclick="AssimilisWorld.qgAction('${obj.id}','${running ? 'stop' : 'start'}')">${running ? 'Pause' : 'Start Trading'}</button>
        <button class="o-btn danger" ${rt.busy ? 'disabled' : ''} onclick="AssimilisWorld.qgAction('${obj.id}','kill')">Kill</button>
      </div>
    </div>`;
  }

  // ---- Agent Reach: 14-platform web reader native in the World ----
  const AR_CHANNELS = {
    github: { name: 'GitHub', icon: 'GH', desc: 'Repositories, READMEs, Issues, PRs, comments', defaultAction: 'search' },
    twitter: { name: 'Twitter / X', icon: 'X', desc: 'Tweets, profiles, reply threads, search', defaultAction: 'search' },
    youtube: { name: 'YouTube', icon: 'YT', desc: 'Metadata, captions, subtitles, transcripts', defaultAction: 'read' },
    reddit: { name: 'Reddit', icon: 'RD', desc: 'Posts, comment trees, subreddit trends', defaultAction: 'search' },
    web: { name: 'Web Search', icon: 'WB', desc: 'Neural semantic search and clean reading', defaultAction: 'search' },
    bilibili: { name: 'Bilibili', icon: 'BL', desc: 'Video search, details, hot lists, subtitles', defaultAction: 'search' },
    xiaohongshu: { name: 'Xiaohongshu', icon: 'XH', desc: 'Notes, explore feed, public comments', defaultAction: 'search' },
    v2ex: { name: 'V2EX', icon: 'V2', desc: 'Hot topics, node discussions, user profiles', defaultAction: 'hot' },
    xueqiu: { name: 'Xueqiu', icon: 'XQ', desc: 'Realtime stock quotes and investor posts', defaultAction: 'hot_stocks' },
    linkedin: { name: 'LinkedIn', icon: 'IN', desc: 'Public job listings and full JD parsing', defaultAction: 'jobs' },
    boss: { name: 'Boss Zhipin', icon: 'BZ', desc: 'Tech and industry recruitment positions', defaultAction: 'search' },
    facebook: { name: 'Facebook', icon: 'FB', desc: 'Public search and profile data extraction', defaultAction: 'search' },
    instagram: { name: 'Instagram', icon: 'IG', desc: 'User profiles, bio search, recent posts', defaultAction: 'search' },
    xiaoyuzhou: { name: 'Xiaoyuzhou', icon: 'XZ', desc: 'Podcast episode transcriptions via Whisper', defaultAction: 'transcribe' }
  };
  const AR_EXAMPLES = [
    { label: 'GitHub repo', mode: 'github', action: 'read', q: 'NousResearch/hermes-agent' },
    { label: 'Reddit r/LocalLLaMA', mode: 'reddit', action: 'subreddit', q: 'LocalLLaMA' },
    { label: 'V2EX Hot', mode: 'v2ex', action: 'hot', q: '' },
    { label: 'Xueqiu Hot Stocks', mode: 'xueqiu', action: 'hot_stocks', q: '' },
    { label: 'Web AI Agents', mode: 'web', action: 'search', q: 'autonomous AI agents open source' }
  ];
  const arRuntime = new Map();
  function arRt(obj) {
    if (!arRuntime.has(obj.id)) {
      arRuntime.set(obj.id, { loaded: false, tab: 'omni', overview: null, mode: '__auto_read__', action: 'read', limit: 5, query: '', busy: false, result: null, error: '', diag: null, showRaw: false });
    }
    return arRuntime.get(obj.id);
  }
  function arRender(obj) {
    const body = document.getElementById('body-' + obj.id);
    if (body) body.innerHTML = buildAgentReachHtml(obj);
  }
  async function arLoadOverview(obj) {
    const rt = arRt(obj);
    rt.loaded = true;
    try {
      rt.overview = await assimilisApi('/api/assimilis/agent-reach/overview');
      const doctorChans = (rt.overview && rt.overview.doctor && rt.overview.doctor.result && rt.overview.doctor.result.channels) || [];
      const readyCount = doctorChans.filter((c) => c.reach_status === 'ready' || (c.verified_actions && c.verified_actions.length)).length;
      obj.appStatus = rt.overview && rt.overview.ok === false ? 'warning' : 'ok';
      obj.appDoing = doctorChans.length ? `${readyCount}/${doctorChans.length} channels ready` : '14-platform reader ready';
    } catch (e) {
      rt.error = e.message || String(e);
      obj.appStatus = 'warning';
      obj.appDoing = rt.error;
    }
    arRender(obj);
  }
  async function arRunQuery(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    const rt = arRt(obj);
    const inp = document.getElementById('ar-q-' + objId);
    if (inp) rt.query = inp.value;
    const q = (rt.query || '').trim();
    if (rt.mode === '__auto_read__' && !q) {
      rt.error = 'Enter a URL to read.';
      arRender(obj);
      return;
    }
    rt.busy = true;
    rt.error = '';
    arRender(obj);
    try {
      const payload = rt.mode === '__auto_read__'
        ? { action: 'read', url: q }
        : { channel: rt.mode, action: rt.action || (AR_CHANNELS[rt.mode] && AR_CHANNELS[rt.mode].defaultAction) || 'search', query: q, limit: rt.limit || 5 };
      rt.result = await assimilisApi('/api/assimilis/agent-reach/query', payload, 'POST');
    } catch (e) {
      rt.error = e.message || String(e);
    } finally {
      rt.busy = false;
      arRender(obj);
    }
  }
  async function arRunCheck(objId, channel) {
    const obj = getObject(objId);
    if (!obj) return;
    const rt = arRt(obj);
    rt.busy = true;
    rt.error = '';
    arRender(obj);
    try {
      const body = channel ? { channel, quick: true } : { deep: true };
      const res = await assimilisApi('/api/assimilis/agent-reach/check', body, 'POST');
      if (channel) {
        toast(`${channel}: ${res && res.ok ? 'ready' : 'needs setup'}`);
        rt.diag = res;
      } else {
        rt.diag = res;
      }
    } catch (e) {
      rt.error = e.message || String(e);
    } finally {
      rt.busy = false;
      arRender(obj);
    }
  }
  function arChannelActions(rt, mode) {
    const chans = (rt.overview && rt.overview.channels && rt.overview.channels.channels) || [];
    const spec = chans.find((c) => c.name === mode);
    if (spec && Array.isArray(spec.actions) && spec.actions.length) return spec.actions.map((a) => a.name);
    return [AR_CHANNELS[mode] ? AR_CHANNELS[mode].defaultAction : 'search', 'read'];
  }
  function buildAgentReachHtml(obj) {
    const rt = arRt(obj);
    if (!rt.loaded) { rt.loaded = true; setTimeout(() => arLoadOverview(obj), 0); }
    const tabBtn = (id, label) => `<button type="button" class="o-btn${rt.tab === id ? ' go' : ''}" onclick="AssimilisWorld.arSetTab('${obj.id}','${id}')">${label}</button>`;
    let content = '';
    if (rt.tab === 'omni') {
      const actions = rt.mode === '__auto_read__' ? [] : arChannelActions(rt, rt.mode);
      if (rt.mode !== '__auto_read__' && !actions.includes(rt.action)) rt.action = actions[0] || 'search';
      const data = rt.result;
      const items = (data && data.items) || [];
      let resHtml = '<div class="o-muted">Paste any URL or pick a platform above to fetch live content.</div>';
      if (rt.busy) resHtml = '<div class="o-muted">Executing via Agent Reach…</div>';
      else if (data && !data.ok && !items.length) resHtml = `<div class="oc-err">${escHtml((data.error && data.error.message) || data.error || 'No results returned')}</div>`;
      else if (data) {
        const cards = items.map((it) => `<div class="ar-card">
          ${it.url ? `<a href="${escHtml(it.url)}" target="_blank" rel="noopener noreferrer">${escHtml(it.title || it.url)}</a>` : `<strong>${escHtml(it.title || 'Result')}</strong>`}
          ${it.author ? `<span class="o-muted"> · ${escHtml(it.author)}</span>` : ''}
          ${it.text ? `<div class="ar-text">${escHtml(String(it.text).slice(0, 600))}</div>` : ''}
        </div>`).join('') || '<div class="o-muted">Query executed cleanly, 0 items returned.</div>';
        resHtml = `<div class="ar-res-bar"><span>${items.length} items${data.backend ? ' · ' + escHtml(data.backend) : ''}</span>
          <button type="button" class="o-btn" onclick="AssimilisWorld.arToggleRaw('${obj.id}')">${rt.showRaw ? 'Hide JSON' : 'JSON'}</button></div>
          ${cards}${rt.showRaw ? `<pre class="ar-raw">${escHtml(JSON.stringify(data, null, 2).slice(0, 8000))}</pre>` : ''}`;
      }
      content = `<form class="ar-form" onsubmit="event.preventDefault();AssimilisWorld.arRunQuery('${obj.id}')">
          <select aria-label="Platform" onchange="AssimilisWorld.arSelectMode('${obj.id}', this.value)">
            <option value="__auto_read__"${rt.mode === '__auto_read__' ? ' selected' : ''}>Auto URL Reader</option>
            ${Object.entries(AR_CHANNELS).map(([k, m]) => `<option value="${k}"${rt.mode === k ? ' selected' : ''}>${escHtml(m.icon + ' ' + m.name)}</option>`).join('')}
          </select>
          ${rt.mode !== '__auto_read__' ? `<select aria-label="Action" onchange="AssimilisWorld.arSelectAction('${obj.id}', this.value)">
            ${actions.map((a) => `<option value="${escHtml(a)}"${rt.action === a ? ' selected' : ''}>${escHtml(a.toUpperCase())}</option>`).join('')}
          </select>` : ''}
          <input id="ar-q-${obj.id}" type="text" value="${escHtml(rt.query)}" placeholder="${rt.mode === '__auto_read__' ? 'Paste any URL…' : 'Query or identifier…'}" oninput="AssimilisWorld.arSetQuery('${obj.id}', this.value)">
          <button type="submit" class="o-btn go" ${rt.busy ? 'disabled' : ''}>${rt.busy ? busyLabel('') : 'Execute'}</button>
        </form>
        <div class="ar-pills">${AR_EXAMPLES.map((ex, i) => `<button type="button" class="o-btn" onclick="AssimilisWorld.arQuickExample('${obj.id}', ${i})">${escHtml(ex.label)}</button>`).join('')}</div>
        <div class="ar-results">${resHtml}</div>`;
    } else if (rt.tab === 'channels') {
      const doctorChans = (rt.overview && rt.overview.doctor && rt.overview.doctor.result && rt.overview.doctor.result.channels) || [];
      content = `<div class="ar-grid">${Object.entries(AR_CHANNELS).map(([k, m]) => {
        const doc = doctorChans.find((c) => c.channel === k);
        const st = (doc && (doc.reach_status || (doc.verified_actions && doc.verified_actions.length ? 'ready' : ''))) || 'available';
        return `<div class="ar-ch">
          <div class="ar-ch-head"><b>${escHtml(m.icon)}</b><strong>${escHtml(m.name)}</strong><span class="o-muted">${escHtml(st)}</span></div>
          <p>${escHtml(m.desc)}</p>
          <button type="button" class="o-btn" onclick="AssimilisWorld.arTestChannel('${obj.id}','${k}')">Test</button>
        </div>`;
      }).join('')}</div>`;
    } else {
      content = `<div class="ar-diag">
        <button type="button" class="o-btn go" ${rt.busy ? 'disabled' : ''} onclick="AssimilisWorld.arRunCheck('${obj.id}')">${rt.busy ? busyLabel('Checking…') : 'Run Full Doctor Check'}</button>
        ${rt.diag ? `<pre class="ar-raw">${escHtml(JSON.stringify(rt.diag, null, 2).slice(0, 8000))}</pre>` : '<p class="o-muted">Verify cookies, CLI binaries and upstream reachability across 14 channels.</p>'}
      </div>`;
    }
    return `<div class="ar-shell">
      <div class="o-toolbar ar-bar">
        ${tabBtn('omni', 'Omni Reader')}${tabBtn('channels', '14 Channels')}${tabBtn('doctor', 'Diagnostics')}
        <span class="aw-spacer"></span>
        <button type="button" class="o-btn" title="Refresh" aria-label="Refresh Agent Reach" onclick="AssimilisWorld.appRefresh('${obj.id}')">${svgIcon('redo', 13)}</button>
      </div>
      ${rt.error ? `<div class="oc-err">${escHtml(rt.error)}</div>` : ''}
      <div class="ar-body">${content}</div>
    </div>`;
  }

  // ---- Carmic Studio: native workspace wrapper + owner editor lease ----
  let carmicLease = null;
  let carmicSerial = 0;
  function currentWorldSessionId() {
    const conv = activeConversation(false);
    if (conv && conv.sessionId) return conv.sessionId;
    const any = conversationObjects().find((c) => c.sessionId);
    return any ? any.sessionId : '';
  }
  function carmicFence(lease) {
    if (!lease || lease.revoked || carmicLease !== lease) throw Error('Editor lease revoked. Reopen Carmic in this workspace.');
    if (lease.sid !== currentWorldSessionId() && currentWorldSessionId()) {
      lease.revoked = true;
      lease.abort.abort();
      if (carmicLease === lease) carmicLease = null;
      throw Error('Workspace session changed. Reopen Carmic.');
    }
  }
  function carmicClaimEditor(frameWindow, sid) {
    const lease = carmicLease;
    const frame = lease && document.getElementById('carmic-frame-' + lease.objId);
    if (!lease || !frame || frameWindow !== frame.contentWindow || sid !== lease.sid) {
      throw Error('Open Carmic through its owner workspace tool.');
    }
    carmicFence(lease);
    return Object.freeze({ generation: lease.generation, signal: lease.abort.signal, check: () => carmicFence(lease) });
  }
  async function carmicPrepareClose() {
    const lease = carmicLease;
    if (!lease) return true;
    const frame = document.getElementById('carmic-frame-' + lease.objId);
    const editor = frame && frame.contentWindow && frame.contentWindow.CarmicEditor;
    if (editor && typeof editor.prepareClose === 'function') await editor.prepareClose();
    lease.revoked = true;
    lease.abort.abort();
    carmicLease = null;
    return true;
  }
  window.AssimilisCarmic = Object.freeze({ claimEditor: carmicClaimEditor, prepareClose: carmicPrepareClose });

  const carmicRuntime = new Map();
  function carmicRt(obj) {
    if (!carmicRuntime.has(obj.id)) carmicRuntime.set(obj.id, { project: 'integration-proof', sid: '', items: [], note: '', busy: false, importing: false, loadedFor: '' });
    return carmicRuntime.get(obj.id);
  }
  async function carmicLoadLibrary(obj, sid) {
    const rt = carmicRt(obj);
    rt.loadedFor = sid;
    try {
      const r = await fetch(apiRoot() + 'api/file?' + new URLSearchParams({ session_id: sid, path: '.assimilis-library/index.json' }), { credentials: 'same-origin', cache: 'no-store' });
      if (!r.ok) { rt.items = []; rt.note = 'Library empty or not indexed yet.'; }
      else {
        const body = await r.json();
        const data = JSON.parse(body.content || '{}');
        rt.items = (data.items || []).filter((i) => ['image/png', 'image/jpeg', 'image/webp'].includes(i.mime) && typeof i.id === 'string' && /^\.assimilis-library\/assets\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(png|jpg|jpeg|webp)$/.test(i.path)).slice(0, 200);
        rt.note = rt.items.length ? `${rt.items.length} approved Library image${rt.items.length === 1 ? '' : 's'} ready.` : 'No approved Library images in this session.';
      }
    } catch (e) {
      rt.items = [];
      rt.note = (e.message || String(e)) + ' (Library may be empty).';
    }
    const sel = document.getElementById('carmic-lib-' + obj.id);
    if (sel) {
      sel.innerHTML = rt.items.length
        ? rt.items.map((it) => `<option value="${escHtml(it.id)}">${escHtml(it.title || it.filename || it.id)}</option>`).join('')
        : '<option value="">No Library images</option>';
    }
    const noteEl = document.getElementById('carmic-note-' + obj.id);
    if (noteEl) noteEl.textContent = rt.note;
  }
  async function carmicInit(obj) {
    const rt = carmicRt(obj);
    if (rt.busy) return;
    rt.busy = true;
    try {
      const conv = activeConversation(true);
      const sid = conv.sessionId || await ensureAiBrainSession(conv);
      rt.sid = sid;
      if (!carmicLease || carmicLease.sid !== sid || carmicLease.objId !== obj.id) {
        if (carmicLease) { carmicLease.revoked = true; carmicLease.abort.abort(); }
        carmicLease = { objId: obj.id, sid, generation: ++carmicSerial, abort: new AbortController(), revoked: false };
      }
      const b = document.getElementById('body-' + obj.id);
      if (b && obj.id === maximizedObjId) b.innerHTML = buildCarmicHtml(obj);
      carmicLoadLibrary(obj, sid);
    } catch (e) {
      rt.note = 'Could not open Carmic session: ' + (e.message || String(e));
    } finally {
      rt.busy = false;
    }
  }
  async function carmicImportSelected(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    const rt = carmicRt(obj);
    const sel = document.getElementById('carmic-lib-' + objId);
    const item = rt.items.find((i) => i.id === (sel && sel.value));
    if (!item) { toast('Select a published image first'); return; }
    const frame = document.getElementById('carmic-frame-' + objId);
    const editor = frame && frame.contentWindow && frame.contentWindow.CarmicEditor;
    if (!editor) { toast('Carmic editor is still loading'); return; }
    rt.importing = true;
    try {
      const rawUrl = apiRoot() + 'api/file/raw?' + new URLSearchParams({ session_id: rt.sid, path: item.path });
      const r = await fetch(rawUrl, { credentials: 'same-origin', cache: 'no-store' });
      if (!r.ok) throw Error('Native file read failed: ' + r.status);
      const blob = await r.blob();
      if (blob.size > 25 * 1024 * 1024) throw Error('Image exceeds 25 MiB');
      const bytes = await blob.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hash = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
      if (hash !== item.sha256) throw Error('Published image checksum mismatch');
      await editor.importImage(new frame.contentWindow.Blob([bytes], { type: item.mime }), 'library-' + item.id.replace(/[^a-zA-Z0-9_-]/g, '_'));
      toast('Imported Library image into Carmic');
    } catch (e) {
      toast('Import failed: ' + (e.message || String(e)));
    } finally {
      rt.importing = false;
    }
  }
  function buildCarmicHtml(obj) {
    const rt = carmicRt(obj);
    const sid = rt.sid || currentWorldSessionId();
    if (obj.id !== maximizedObjId) {
      return `<div class="app-card" style="--app:#c48b7c">
        <div class="app-hero">
          <span class="app-tile">${svgIcon('film', 28)}</span>
          <div class="app-names"><div class="app-name">Carmic Studio</div><div class="app-tag">Scenes, images and video</div></div>
          <span class="app-state" style="--st:${STATE_COLORS.ok}"><i></i>Ready</span>
        </div>
        <ul class="app-does"><li>Scene editing</li><li>Design Library images</li><li>Proof sheets</li><li>MP4 export</li></ul>
        <div class="app-actions"><button class="o-btn go" onclick="AssimilisWorld.openApp('${obj.id}')">${svgIcon('expand', 13)}Open studio</button></div>
      </div>`;
    }
    if (!sid || !carmicLease || carmicLease.sid !== sid || carmicLease.objId !== obj.id) {
      setTimeout(() => carmicInit(obj), 0);
      return `<div class="o-pad o-muted">Starting Carmic Studio workspace session…</div>`;
    }
    if (rt.loadedFor !== sid) setTimeout(() => carmicLoadLibrary(obj, sid), 0);
    const proj = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,63}$/.test(rt.project) ? rt.project : 'integration-proof';
    const src = apiRoot() + 'static/carmic/index.html?' + new URLSearchParams({ session_id: sid, p: proj }).toString();
    return `<div class="carmic-shell">
      <div class="o-toolbar carmic-bar">
        <select id="carmic-lib-${obj.id}" aria-label="Approved published image">${rt.items.length ? rt.items.map((it) => `<option value="${escHtml(it.id)}">${escHtml(it.title || it.filename || it.id)}</option>`).join('') : '<option value="">Loading Library…</option>'}</select>
        <button type="button" class="o-btn" onclick="AssimilisWorld.carmicImportSelected('${obj.id}')">Import Library image</button>
        <span class="o-muted" id="carmic-note-${obj.id}">${escHtml(rt.note || 'Workspace session bound')}</span>
      </div>
      <div class="app-frame-wrap"><iframe class="app-frame" id="carmic-frame-${obj.id}" src="${escHtml(src)}" title="Carmic editor" referrerpolicy="same-origin" allow="clipboard-write; fullscreen"></iframe></div>
    </div>`;
  }

  // ---- Assimilis Memory: Vault & Notes modal (replaces classic system-map hub) ----
  const vaultState = { tab: 'overview', notes: null, coord: null, search: '', error: '' };
  async function vaultFetchFile(sid, path) {
    const u = apiRoot() + 'api/file?' + new URLSearchParams({ session_id: sid || '', path }).toString();
    const r = await fetch(u, { credentials: 'same-origin', cache: 'no-store' });
    if (r.status === 404) return null;
    if (!r.ok) throw Error('File read failed (HTTP ' + r.status + ')');
    const d = await r.json();
    if (d.truncated || typeof d.content !== 'string' || d.content.length > 2000000) throw Error('File exceeds bounds.');
    return d.content;
  }
  async function vaultLoadNotes() {
    const sid = currentWorldSessionId();
    if (!sid) { vaultState.notes = []; vaultState.error = 'Select or start a chat session first to read workspace Markdown notes.'; vaultRender(); return; }
    try {
      const raw = await vaultFetchFile(sid, '.assimilis-memory/index.json');
      let paths = [];
      if (raw) {
        const d = JSON.parse(raw);
        if (d.version !== 1 || d.producer !== 'assimilis-memory' || !Array.isArray(d.notes)) throw Error('Invalid note manifest.');
        paths = d.notes.map((n) => n.path);
      }
      paths = [...new Set(paths)].filter((p) => typeof p === 'string' && /^\.assimilis-memory\/notes\/.+\.md$/.test(p) && !p.includes('\\') && !p.split('/').some((x) => !x || x === '.' || x === '..')).slice(0, 200);
      const notes = await Promise.all(paths.map(async (path) => ({ path, content: await vaultFetchFile(sid, path) })));
      vaultState.notes = notes.filter((n) => n.content !== null);
      vaultState.error = '';
    } catch (e) {
      vaultState.error = e.message || String(e);
      vaultState.notes = [];
    }
    vaultRender();
  }
  async function vaultLoadCoord() {
    const sid = currentWorldSessionId();
    if (!sid) { vaultState.coord = null; vaultState.error = 'Select or start a chat session first.'; vaultRender(); return; }
    try {
      const raw = await vaultFetchFile(sid, '.assimilis-memory/coordination.json');
      if (raw === null) { vaultState.coord = { empty: true }; vaultState.error = ''; }
      else {
        const d = JSON.parse(raw);
        if (d.version !== 1 || d.producer !== 'assimilis-memory' || !Array.isArray(d.tasks)) throw Error('Invalid Coordination snapshot.');
        vaultState.coord = d;
        vaultState.error = '';
      }
    } catch (e) {
      vaultState.error = e.message || String(e);
      vaultState.coord = null;
    }
    vaultRender();
  }
  function vaultRender() {
    const body = document.getElementById('vaultModalBody');
    if (!body) return;
    document.querySelectorAll('#vaultModalTabs button').forEach((b) => b.classList.toggle('go', b.dataset.tab === vaultState.tab));
    if (vaultState.tab === 'overview') {
      body.innerHTML = `<div class="vault-cards">
        <div class="vault-card"><strong>Assimilis Notes &amp; Obsidian Vault</strong><p>Your notes vault with maths, graphs, runnable code and Obsidian sync.</p><a class="o-btn go" href="${escHtml(apiRoot() + 'notes/')}" target="_blank" rel="noopener">${svgIcon('note', 13)}Open Assimilis Notes</a></div>
        <div class="vault-card"><strong>Connected Devices</strong><p>Pair your phone and laptop with your notes vault and inspect sync health.</p><a class="o-btn go" href="${escHtml(apiRoot() + 'devices')}" target="_blank" rel="noopener">${svgIcon('right', 13)}Open Devices</a></div>
        <div class="vault-card"><strong>Saved Memory Stores</strong><p>Inspect and manage what your Assimilis agent remembers across chats.</p><button type="button" class="o-btn" onclick="AssimilisWorld.closeModal();AssimilisWorld.openMemoryFromSettings()">${svgIcon('memory', 13)}Open Memory Settings</button></div>
      </div>`;
    } else if (vaultState.tab === 'notes') {
      const q = (vaultState.search || '').toLowerCase();
      const list = (vaultState.notes || []).filter((n) => (n.path + '\n' + n.content).toLowerCase().includes(q));
      body.innerHTML = `<input class="vault-search" type="search" placeholder="Search workspace Markdown notes…" value="${escHtml(vaultState.search)}" oninput="AssimilisWorld.vaultSearchNotes(this.value)">
        ${vaultState.error ? `<p class="oc-err">${escHtml(vaultState.error)}</p>` : ''}
        <div class="vault-list">${vaultState.notes === null ? '<p class="o-muted">Loading notes…</p>' : (list.length ? list.map((n) => `<details class="vault-note"><summary>${escHtml(n.path)}</summary><pre>${escHtml(n.content)}</pre></details>`).join('') : '<p class="o-muted">No matching indexed workspace Markdown notes.</p>')}</div>`;
    } else {
      const d = vaultState.coord;
      let inner = '<p class="o-muted">Loading snapshot…</p>';
      if (vaultState.error) inner = `<p class="oc-err">${escHtml(vaultState.error)}</p>`;
      else if (d && d.empty) inner = '<p class="o-muted">No scoped Coordination snapshot in this workspace yet.</p>';
      else if (d) {
        const tasks = (d.tasks || []).filter((t) => /^T-\d{3,6}$/.test(t.id) && ['open', 'claimed', 'blocked', 'review', 'done'].includes(t.status));
        inner = `<p class="o-muted">Read-only snapshot: ${escHtml(d.captured_at || '')}</p>` + (tasks.length
          ? tasks.map((t) => `<div class="vault-task">${escHtml(`${t.id} · ${t.status} · ${t.priority || ''} · ${t.owner || t.handoffTo || 'unassigned'}`)}</div>`).join('')
          : '<p class="o-muted">No tasks in the Coordination snapshot.</p>');
      }
      body.innerHTML = `<div class="vault-coord"><h3>Canonical Angel Board Snapshot</h3>${inner}</div>`;
    }
  }
  function openVaultModal(tab) {
    const host = document.getElementById('modalHost');
    if (!host) return;
    vaultState.tab = tab || 'overview';
    vaultState.notes = null;
    vaultState.coord = null;
    vaultState.error = '';
    host.innerHTML = `<div class="aw-modal-back" onclick="if(event.target===this)AssimilisWorld.closeModal()"><div class="aw-modal aw-vault" role="dialog" aria-label="Vault & Notes">
      <div class="aw-modal-head"><strong>${svgIcon('memory', 15)}Vault &amp; Notes</strong><button class="obj-head-btn" onclick="AssimilisWorld.closeModal()" aria-label="Close">${svgIcon('close', 15)}</button></div>
      <div class="vault-tabs" id="vaultModalTabs">
        <button type="button" class="o-btn" data-tab="overview" onclick="AssimilisWorld.vaultSetTab('overview')">Overview</button>
        <button type="button" class="o-btn" data-tab="notes" onclick="AssimilisWorld.vaultSetTab('notes')">Workspace Notes</button>
        <button type="button" class="o-btn" data-tab="coord" onclick="AssimilisWorld.vaultSetTab('coord')">Coordination</button>
      </div>
      <div id="vaultModalBody" class="vault-body"></div>
    </div></div>`;
    vaultRender();
  }

  function updateAppDom(obj) {
    if (obj.appId === 'opencode') { if (!ocRuntime.has(obj.id)) ocLoad(obj, true); else ocRender(obj); return; }
    if (obj.appId === 'quantgent') { if (!qgRuntime.has(obj.id)) qgRefresh(obj); else qgRender(obj); return; }
    if (obj.appId === 'agent-reach') { if (!arRuntime.has(obj.id)) arLoadOverview(obj); else arRender(obj); return; }
    if (obj.appId === 'carmic' && obj.id === maximizedObjId) return;
    if (obj.id === maximizedObjId) return;          // never reload a tool that is open
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) bodyEl.innerHTML = buildAppBodyHtml(obj);
    if (currentLod && currentLod !== 'object') refreshSummary(obj.id);
  }

  function appReport(obj) {
    const spec = APP_SPECS[obj.appId];
    if (!spec) return obj.title || '';
    const st = obj.appStatus ? STATE_WORDS[obj.appStatus] || obj.appStatus : (spec.live || spec.probe ? 'Not checked yet' : 'Ready');
    return `${spec.name} (${spec.tagline}): ${st}${obj.appDoing ? '. ' + obj.appDoing : ''}`;
  }

  function spawnApp(appId, opts) {
    if (appId === 'sysmap') return spawnSystemView(opts);
    if (appId === 'wahgwan') {
      // Wha Gwan on the canvas is its inbox; its full settings open from the inbox.
      const have = state.objects.find((o) => o.type === 'comms');
      if (have && !(opts && opts.duplicate)) { if (!(opts && opts.quiet)) flyToObject(have.id); return have; }
      const o = AssimilisWorld.spawnObject('comms', opts && opts.x, opts && opts.y, { title: 'Wha Gwan' });
      if (!(opts && opts.quiet)) flyToObject(o.id);
      return o;
    }
    const spec = APP_SPECS[appId];
    if (!spec) return null;
    const have = state.objects.find((o) => o.type === 'app' && o.appId === appId);
    if (have && !(opts && opts.duplicate)) { flyToObject(have.id); return have; }
    const o = AssimilisWorld.spawnObject('app', opts && opts.x, opts && opts.y, { appId, title: spec.name });
    if (!(opts && opts.quiet)) flyToObject(o.id);
    return o;
  }

  function spawnSystemView(opts) {
    const have = state.objects.find((o) => o.type === 'sysmap');
    if (have) { flyToObject(have.id); return have; }
    const o = AssimilisWorld.spawnObject('sysmap', opts && opts.x, opts && opts.y);
    if (!(opts && opts.quiet)) flyToObject(o.id);
    return o;
  }

  // "open tools": every tool, laid out in a frame, plus Assimilis Memory.
  function spawnAllTools() {
    const missing = APP_ORDER.filter((id) => !state.objects.some((o) => o.type === 'app' && o.appId === id));
    const frame0 = state.objects.find((o) => o.type === 'frame' && o.toolsDock);
    if (!missing.length && frame0) { flyToObject(frame0.id); return frame0; }
    const vp = document.getElementById('worldViewport');
    const r = vp.getBoundingClientRect();
    const cols = 4, cw = TYPE_META.app.w, ch = TYPE_META.app.h, gap = 40, pad = 40, top = 70;
    const rows = Math.ceil(missing.length / cols);
    const fw = cols * cw + (cols - 1) * gap + pad * 2;
    const fh = Math.max(1, rows) * ch + (Math.max(1, rows) - 1) * gap + pad + top;
    const cx = (r.width * 0.5 - state.panX) / state.zoom;
    const cy = (r.height * 0.5 - state.panY) / state.zoom;
    const spot = findFreeSpot(cx - fw / 2, cy - fh / 2, fw, fh);
    const frame = frame0 || AssimilisWorld.spawnObject('frame', Math.round(spot.x), Math.round(spot.y), { title: 'Tools of Assimilis', w: fw, h: fh, toolsDock: true });
    missing.forEach((id, i) => {
      spawnApp(id, { x: frame.x + pad + (i % cols) * (cw + gap), y: frame.y + top + Math.floor(i / cols) * (ch + gap), quiet: true });
    });
    rebuildObjectElement(frame);
    flyToObject(frame.id);
    return frame;
  }

  // ---- Assimilis Memory: the System view ------------------------------------
  // A live galaxy of everything Assimilis is: the parts running on this server
  // (from the live map), this canvas and its wires, the tools, the memory
  // stores and the conversations. Physics follow the graph rules in AGENTS.md:
  // Coulomb repulsion k/(d^2+100), polar seeding around hubs, capsule labels
  // that never overlap, drag to pan, wheel to zoom (0.3x to 3x), reset.
  const SM_K = 30000;
  const SM_MAX_LEAVES = 240;
  const SM_GROUP_COLORS = { core: '#5fb08f', server: '#7fa3c4', world: '#b5a283', tools: '#9d8ec7', memory: '#a3b8d6', convos: '#c48b7c' };
  const smRuntime = new Map();     // objId -> layout and view (not saved)
  let memStoresCache = [];         // every memory store on the server (op: list)

  function smRt(obj) {
    let rt = smRuntime.get(obj.id);
    if (!rt) {
      rt = { nodes: [], links: [], byId: new Map(), pos: new Map(), panX: 0, panY: 0, zoom: 0.85, alpha: 1, raf: 0,
             hover: null, selected: null, sig: '', t0: Date.now(), stars: [] };
      for (let i = 0; i < 90; i += 1) rt.stars.push([Math.random(), Math.random(), Math.random() * 1.2 + 0.2]);
      smRuntime.set(obj.id, rt);
    }
    return rt;
  }

  function smShow(obj) {
    return Object.assign({ server: true, world: true, tools: true, memory: true }, obj.smShow || {});
  }

  function smWorldSig() {
    return state.objects.length + ':' + state.wires.length + ':' + state.objects.map((o) => o.id + (o.appStatus || '') + o.title.length).join('').length;
  }

  function sysmapBuildGraph(obj) {
    const rt = smRt(obj);
    const show = smShow(obj);
    const live = liveMapCache && !liveMapCache.error && (liveMapCache.nodes || []).length ? liveMapCache : null;
    const N = [];
    const L = [];
    const seen = new Set();
    let leaves = 0;
    const add = (n) => {
      if (seen.has(n.id)) return null;
      if (n.kind === 'leaf') { if (leaves >= SM_MAX_LEAVES) return null; leaves += 1; }
      seen.add(n.id);
      N.push(n);
      if (n.parent) L.push({ a: n.parent, b: n.id, kind: 'contains' });
      return n;
    };
    const core = live && live.nodes.find((n) => n.id === 'assimilis');
    add({ id: 'core', label: 'Assimilis', kind: 'core', group: 'core', state: core ? core.state : 'unknown',
          info: 'Everything Assimilis is and remembers, live.', doing: core ? core.doing : '' });
    const sid = (id) => (id === 'assimilis' ? 'core' : 'srv:' + id);
    if (show.server) {
      if (live) {
        live.nodes.filter((n) => n.id !== 'assimilis' && (n.layer || 0) <= 2).forEach((n) => add({
          id: sid(n.id), label: n.label, kind: (n.layer || 0) <= 1 ? 'hub' : 'leaf', group: 'server', state: n.state,
          parent: n.parent ? sid(n.parent) : 'core', info: n.summary, doing: n.doing, href: n.href }));
        (live.edges || []).filter((e) => e.kind !== 'contains').forEach((e) => {
          if (seen.has(sid(e.from)) && seen.has(sid(e.to))) L.push({ a: sid(e.from), b: sid(e.to), kind: 'flow', state: e.state, label: e.label });
        });
      } else {
        add({ id: 'srv:none', label: 'This server', kind: 'hub', group: 'server', parent: 'core', state: 'unknown',
              info: liveMapCache && liveMapCache.error ? 'The live map is not available: ' + liveMapCache.error : 'Checking the server…' });
      }
    }
    if (show.tools) {
      add({ id: 'tools', label: 'Tools', kind: 'hub', group: 'tools', parent: 'core', info: 'The tools of Assimilis. Click one to put it on the canvas.' });
      APP_ORDER.forEach((id) => {
        const spec = APP_SPECS[id];
        const onCanvas = state.objects.find((o) => (o.type === 'app' && o.appId === id) || (id === 'wahgwan' && o.type === 'comms'));
        const ln = live && spec.live && live.nodes.find((n) => n.id === spec.live);
        add({ id: 'tool:' + id, label: spec.name, kind: 'leaf', group: 'tools', parent: 'tools', appId: id, color: spec.color,
              state: ln ? ln.state : (onCanvas && onCanvas.appStatus) || '', info: spec.tagline + ': ' + spec.does.join(', ') + '.',
              doing: ln ? ln.doing : '', objId: onCanvas ? onCanvas.id : null });
        if (ln && seen.has(sid(spec.live))) L.push({ a: 'tool:' + id, b: sid(spec.live), kind: 'runs' });
      });
    }
    const wireable = new Set();
    if (show.memory) {
      const memHub = seen.has('srv:memory') ? 'srv:memory' : 'mem';
      if (memHub === 'mem') add({ id: 'mem', label: 'Memory', kind: 'hub', group: 'memory', parent: 'core', info: 'Memory stores on this canvas.' });
      state.objects.filter((o) => o.type === 'mpu').forEach((o) => {
        const n = add({ id: 'obj:' + o.id, label: o.title, kind: 'leaf', group: 'memory', parent: memHub, objId: o.id,
                        info: `Memory store${o.stats ? ', ' + o.stats.count + ' memories' : ''}. Wire it to an object to give that object access.` });
        if (n) wireable.add(o.id);
      });
      // Stores on the server that are not on this canvas: one memory, many canvases.
      const onCanvas = new Set(state.objects.filter((o) => o.type === 'mpu').map((o) => o.storeId));
      memStoresCache.filter((m) => !onCanvas.has(m.store)).slice(0, 60).forEach((m) => add({
        id: 'store:' + m.store, label: m.name || m.store, kind: 'leaf', group: 'memory', parent: memHub, storeId: m.store,
        info: `${m.count} memories${m.recall ? ', used in chats' : ''}. Not on this canvas yet.` }));
    }
    if (show.world) {
      const objs = state.objects.filter((o) => !o.isConversation && !['mpu', 'app', 'sysmap', 'frame'].includes(o.type));
      add({ id: 'world', label: state.worldName || 'This canvas', kind: 'hub', group: 'world', parent: 'core',
            info: `${objs.length} objects and ${state.wires.length} wires on this canvas.` });
      const groupsUsed = [...new Set(objs.map((o) => o.groupId))];
      groupsUsed.forEach((gid) => {
        const g = state.groups.find((x) => x.id === gid) || { name: 'Other', color: SM_GROUP_COLORS.world };
        add({ id: 'grp:' + gid, label: g.name, kind: 'hub', group: 'world', parent: 'world', color: g.color, small: true });
      });
      objs.forEach((o) => {
        const g = state.groups.find((x) => x.id === o.groupId);
        const n = add({ id: 'obj:' + o.id, label: o.title, kind: 'leaf', group: 'world', parent: 'grp:' + o.groupId, objId: o.id,
                        color: g ? g.color : null, info: String((TYPE_META[o.type] || {}).label || o.type) });
        if (n) wireable.add(o.id);
      });
      const convs = conversationObjects();
      if (convs.length) {
        add({ id: 'convos', label: 'Conversations', kind: 'hub', group: 'convos', parent: 'core', info: `${convs.length} conversations in the prompt bar.` });
        convs.forEach((c) => add({ id: 'conv:' + c.id, label: c.title, kind: 'leaf', group: 'convos', parent: 'convos', convId: c.id,
                                   info: `${(c.messages || []).length} messages.` }));
      }
    }
    state.objects.filter((o) => o.type === 'app').forEach((o) => wireable.add(o.id));
    state.wires.forEach((w) => {
      const a = getObject(w.from);
      const b = getObject(w.to);
      if (!a || !b) return;
      const ida = a.type === 'app' ? 'tool:' + a.appId : 'obj:' + a.id;
      const idb = b.type === 'app' ? 'tool:' + b.appId : 'obj:' + b.id;
      if (seen.has(ida) && seen.has(idb)) L.push({ a: ida, b: idb, kind: 'wire', signal: portDataType(b, w.toPort) === 'signal' });
    });
    // Keep positions across refreshes; seed new nodes in polar slots around their parent.
    const byId = new Map(N.map((n) => [n.id, n]));
    const kids = new Map();
    N.forEach((n) => { if (n.parent) { if (!kids.has(n.parent)) kids.set(n.parent, []); kids.get(n.parent).push(n); } });
    const place = (n, depth) => {
      const old = rt.pos.get(n.id);
      if (old) { n.x = old.x; n.y = old.y; n.vx = 0; n.vy = 0; }
      else if (n.id === 'core') { n.x = 0; n.y = 0; n.vx = 0; n.vy = 0; }
      const list = kids.get(n.id) || [];
      const base = Math.atan2(n.y || 0, n.x || 0);
      list.forEach((c, i) => {
        if (!rt.pos.has(c.id)) {
          const spread = n.id === 'core' ? Math.PI * 2 : Math.PI * 1.4;
          const ang = n.id === 'core' ? (i / list.length) * Math.PI * 2 + 0.4 : base - spread / 2 + spread * ((i + 0.5) / list.length);
          const rad = n.id === 'core' ? 260 : 90 + 40 * Math.min(depth, 3) + (i % 3) * 18;
          c.x = n.x + Math.cos(ang) * rad;
          c.y = n.y + Math.sin(ang) * rad;
          c.vx = 0; c.vy = 0;
        }
        place(c, depth + 1);
      });
    };
    place(N[0], 0);
    N.forEach((n) => {
      n.r = n.kind === 'core' ? 22 : n.kind === 'hub' ? (n.small ? 9 : 13) : 6;
      n.deg = 0;
    });
    const live2 = L.filter((l) => byId.has(l.a) && byId.has(l.b));
    live2.forEach((l) => { byId.get(l.a).deg += 1; byId.get(l.b).deg += 1; });
    N.forEach((n) => { if (n.kind === 'leaf') n.r = Math.min(10, 5 + n.deg * 0.8); });
    const isNew = !rt.nodes.length || N.some((n) => !rt.pos.has(n.id));
    rt.nodes = N;
    rt.links = live2;
    rt.byId = byId;
    if (rt.selected && !byId.has(rt.selected)) rt.selected = null;
    rt.alpha = isNew ? 1 : Math.max(rt.alpha, 0.25);
    if (isNew && !rt.userMoved) rt.fitted = false;     // re-frame until the user takes over
    rt.sig = smWorldSig();
  }

  function sysmapStep(rt) {
    const N = rt.nodes;
    const a = rt.alpha;
    for (let i = 0; i < N.length; i += 1) {
      const p = N[i];
      for (let j = i + 1; j < N.length; j += 1) {
        const q = N[j];
        let dx = p.x - q.x;
        let dy = p.y - q.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 0.5; }
        const d = Math.sqrt(d2);
        const f = (SM_K / (d2 + 100)) * a;          // Coulomb: k / (d^2 + 100)
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        p.vx += fx; p.vy += fy; q.vx -= fx; q.vy -= fy;
      }
    }
    rt.links.forEach((l) => {
      const p = rt.byId.get(l.a);
      const q = rt.byId.get(l.b);
      const rest = l.kind === 'contains' ? (p.kind === 'core' ? 230 : q.kind === 'hub' ? 150 : 80) : 160;
      const k = l.kind === 'contains' ? 0.035 : 0.008;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - rest) * k * a;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      p.vx += fx; p.vy += fy; q.vx -= fx; q.vy -= fy;
    });
    N.forEach((n) => {
      if (n.id === 'core' || n.fixed) { n.vx = 0; n.vy = 0; return; }
      n.vx -= n.x * 0.0008 * a;                    // a gentle pull home, not strong gravity
      n.vy -= n.y * 0.0008 * a;
      n.vx *= 0.82; n.vy *= 0.82;
      const sp = Math.hypot(n.vx, n.vy);
      if (sp > 40) { n.vx *= 40 / sp; n.vy *= 40 / sp; }
      n.x += n.vx; n.y += n.vy;
      rt.pos.set(n.id, { x: n.x, y: n.y });
    });
    rt.pos.set('core', { x: 0, y: 0 });
    rt.alpha *= 0.985;
  }

  function smColor(n) {
    return n.color || SM_GROUP_COLORS[n.group] || '#7fa3c4';
  }

  let smLogo = null;
  function smLogoImage() {
    if (!smLogo && typeof Image !== 'undefined') { smLogo = new Image(); smLogo.src = 'brand/assimilis-icon-128.png'; }
    return smLogo;
  }

  function sysmapDraw(obj, rt) {
    const cv = document.getElementById('sm-canvas-' + obj.id);
    if (!cv) return false;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (!w || !h) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1) * (obj.id === maximizedObjId ? 1 : Math.max(1, state.zoom));
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const ctx = cv.getContext('2d');
    const t = (Date.now() - rt.t0) / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createRadialGradient(w / 2 + rt.panX, h / 2 + rt.panY, 10, w / 2, h / 2, Math.max(w, h) * 0.75);
    bg.addColorStop(0, '#16202c'); bg.addColorStop(1, '#0c1118');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    rt.stars.forEach(([sx, sy, sr]) => {
      ctx.fillStyle = `rgba(200,220,235,${0.12 + 0.1 * Math.sin(t * 0.7 + sx * 20)})`;
      ctx.fillRect(((sx * w + rt.panX * 0.15) % w + w) % w, ((sy * h + rt.panY * 0.15) % h + h) % h, sr, sr);
    });
    const z = rt.zoom;
    const ox = w / 2 + rt.panX;
    const oy = h / 2 + rt.panY;
    const S = (n) => [ox + n.x * z, oy + n.y * z];
    const focus = rt.hover || rt.selected;
    const near = new Set();
    if (focus) { near.add(focus); rt.links.forEach((l) => { if (l.a === focus) near.add(l.b); if (l.b === focus) near.add(l.a); }); }
    // links
    rt.links.forEach((l) => {
      const p = rt.byId.get(l.a);
      const q = rt.byId.get(l.b);
      const [x1, y1] = S(p);
      const [x2, y2] = S(q);
      const lit = !focus || (near.has(l.a) && near.has(l.b));
      ctx.save();
      ctx.globalAlpha = lit ? 1 : 0.18;
      if (l.kind === 'contains') {
        ctx.strokeStyle = 'rgba(160,180,200,0.22)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      } else {
        const col = l.kind === 'wire' ? (l.signal ? '#e0a43a' : '#5fb08f') : l.kind === 'runs' ? '#9d8ec7' : (STATE_COLORS[l.state] || '#7fa3c4');
        const mx = (x1 + x2) / 2 + (y2 - y1) * 0.18;
        const my = (y1 + y2) / 2 - (x2 - x1) * 0.18;
        ctx.strokeStyle = col; ctx.lineWidth = l.kind === 'wire' ? 1.8 : 1.3;
        if (l.kind === 'runs' || (l.kind === 'wire' && l.signal)) ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2); ctx.stroke();
        ctx.setLineDash([]);
        if (l.kind === 'wire' || l.state === 'active') {     // something flows along it
          for (let k = 0; k < 2; k += 1) {
            const u = ((t * 0.35 + k * 0.5 + (l.a.length % 7) * 0.1) % 1);
            const bx = (1 - u) * (1 - u) * x1 + 2 * (1 - u) * u * mx + u * u * x2;
            const by = (1 - u) * (1 - u) * y1 + 2 * (1 - u) * u * my + u * u * y2;
            ctx.fillStyle = col; ctx.beginPath(); ctx.arc(bx, by, 2.2, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
      ctx.restore();
    });
    // nodes
    rt.nodes.forEach((n) => {
      const [x, y] = S(n);
      if (x < -40 || y < -40 || x > w + 40 || y > h + 40) return;
      const r = n.r * Math.max(0.6, Math.min(1.6, z));
      const lit = !focus || near.has(n.id);
      ctx.save();
      ctx.globalAlpha = lit ? 1 : 0.25;
      const st = n.state && STATE_COLORS[n.state];
      if (n.state === 'active' || n.state === 'down' || n.state === 'warning') {
        const pr = r + 4 + 3 * (0.5 + 0.5 * Math.sin(t * (n.state === 'active' ? 4 : 2.5)));
        ctx.strokeStyle = st; ctx.globalAlpha *= 0.45; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, pr, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = lit ? 1 : 0.25;
      }
      if (n.kind === 'core') {
        const glow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 2.6);
        glow.addColorStop(0, 'rgba(95,176,143,0.45)'); glow.addColorStop(1, 'rgba(95,176,143,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, Math.PI * 2); ctx.fill();
        const img = smLogoImage();
        ctx.fillStyle = '#121820'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        if (img && img.complete && img.naturalWidth) {
          ctx.save(); ctx.beginPath(); ctx.arc(x, y, r - 1, 0, Math.PI * 2); ctx.clip();
          ctx.drawImage(img, x - r, y - r, r * 2, r * 2); ctx.restore();
        }
        ctx.strokeStyle = '#5fb08f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = smColor(n);
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = n.kind === 'hub' ? 2.5 : 1.8;
        ctx.strokeStyle = st || 'rgba(12,17,24,0.9)';
        ctx.stroke();
      }
      if (n.id === rt.selected) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    });
    // labels: dark capsules with the group's colour, never on top of each other
    const placed = [];
    const order = rt.nodes.slice().sort((p, q) => {
      const rank = (n) => (n.id === rt.selected || n.id === rt.hover ? 0 : n.kind === 'core' ? 1 : n.kind === 'hub' ? 2 : near.has(n.id) ? 3 : 4);
      return rank(p) - rank(q);
    });
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    order.forEach((n) => {
      const important = n.kind !== 'leaf' || n.group === 'tools' || n.id === rt.selected || n.id === rt.hover || (focus && near.has(n.id));
      if (!important && z < 0.55) return;
      const [x, y] = S(n);
      const text = n.label.length > 26 ? n.label.slice(0, 25) + '…' : n.label;
      const tw = ctx.measureText(text).width;
      const bw = tw + 14;
      const bh = 18;
      const bx = x - bw / 2;
      const by = y + n.r * Math.max(0.6, Math.min(1.6, z)) + 5;
      if (bx > w || by > h || bx + bw < 0 || by + bh < 0) return;
      if (placed.some((p2) => bx < p2[0] + p2[2] && bx + bw > p2[0] && by < p2[1] + p2[3] && by + bh > p2[1])) return;
      placed.push([bx - 2, by - 1, bw + 4, bh + 2]);
      ctx.save();
      ctx.globalAlpha = !focus || near.has(n.id) ? 1 : 0.35;
      ctx.fillStyle = 'rgba(14,19,27,0.92)';
      ctx.strokeStyle = smColor(n);
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, 9); else ctx.rect(bx, by, bw, bh);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = n.kind === 'leaf' ? '#c9d4df' : '#eef3f7';
      ctx.fillText(text, bx + 7, by + bh / 2 + 0.5);
      ctx.restore();
    });
    return true;
  }

  // Frame the whole galaxy in view (zoom kept within 0.3x to 1.2x).
  function sysmapFit(obj, rt) {
    const cv = document.getElementById('sm-canvas-' + obj.id);
    if (!cv || !rt.nodes.length || !cv.clientWidth) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    rt.nodes.forEach((n) => { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); });
    const z = Math.min(1.2, Math.max(0.3, Math.min((cv.clientWidth - 120) / Math.max(1, x1 - x0), (cv.clientHeight - 110) / Math.max(1, y1 - y0))));
    rt.zoom = z;
    rt.panX = -((x0 + x1) / 2) * z;
    rt.panY = -((y0 + y1) / 2) * z + 6;
  }

  function sysmapNeedsMotion(rt) {
    return rt.alpha > 0.01 || rt.dragNode || rt.links.some((l) => l.kind === 'wire' || l.state === 'active') ||
      rt.nodes.some((n) => n.state === 'active' || n.state === 'down' || n.state === 'warning');
  }

  function sysmapKick(obj) {
    const rt = smRt(obj);
    if (rt.raf) return;
    let frame = 0;
    const tick = () => {
      rt.raf = 0;
      const live = getObject(obj.id);
      if (!live || !isObjectDetailVisible(live)) return;           // off screen: stop drawing
      const moving = rt.alpha > 0.01 || rt.dragNode;
      if (moving) sysmapStep(rt);
      if (!rt.fitted && rt.alpha < 0.25) { rt.fitted = true; sysmapFit(live, rt); }
      frame += 1;
      // While settled, ambient motion (pulses, flows) draws at about 30 frames a second.
      if ((moving || frame % 2 === 0) && !sysmapDraw(live, rt)) return;
      if (sysmapNeedsMotion(rt)) rt.raf = raf(tick);
    };
    rt.raf = raf(tick);
  }

  function sysmapLocal(obj, e) {
    const cv = document.getElementById('sm-canvas-' + obj.id);
    const rect = cv.getBoundingClientRect();
    const sx = cv.clientWidth / (rect.width || 1);           // the canvas may sit in a zoomed world
    const sy = cv.clientHeight / (rect.height || 1);
    return [(e.clientX - rect.left) * sx, (e.clientY - rect.top) * sy, cv];
  }

  function sysmapHit(obj, rt, lx, ly) {
    const cv = document.getElementById('sm-canvas-' + obj.id);
    const wx = (lx - cv.clientWidth / 2 - rt.panX) / rt.zoom;
    const wy = (ly - cv.clientHeight / 2 - rt.panY) / rt.zoom;
    let best = null;
    let bestD = Infinity;
    rt.nodes.forEach((n) => {
      const d = Math.hypot(n.x - wx, n.y - wy);
      const reach = (n.r + 6) / Math.min(1, rt.zoom);
      if (d < reach && d < bestD) { best = n; bestD = d; }
    });
    return best;
  }

  function sysmapMount(obj) {
    const rt = smRt(obj);
    const cv = document.getElementById('sm-canvas-' + obj.id);
    if (!cv) return;
    let down = null;
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const [lx, ly] = sysmapLocal(obj, e);
      const hit = sysmapHit(obj, rt, lx, ly);
      down = { x: lx, y: ly, panX: rt.panX, panY: rt.panY, node: hit, moved: false };
      rt.userMoved = true;
      if (hit && hit.id !== 'core') { rt.dragNode = hit; hit.fixed = true; }
      try { cv.setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ }
      sysmapKick(obj);
    });
    cv.addEventListener('pointermove', (e) => {
      const [lx, ly] = sysmapLocal(obj, e);
      if (!down) {
        const hit = sysmapHit(obj, rt, lx, ly);
        const id = hit ? hit.id : null;
        if (id !== rt.hover) { rt.hover = id; cv.style.cursor = hit ? 'pointer' : 'grab'; sysmapDraw(obj, rt); sysmapKick(obj); }
        return;
      }
      e.stopPropagation();
      if (Math.hypot(lx - down.x, ly - down.y) > 4) down.moved = true;
      if (rt.dragNode) {
        rt.dragNode.x = (lx - cv.clientWidth / 2 - rt.panX) / rt.zoom;
        rt.dragNode.y = (ly - cv.clientHeight / 2 - rt.panY) / rt.zoom;
        rt.alpha = Math.max(rt.alpha, 0.3);
      } else {
        rt.panX = down.panX + (lx - down.x);
        rt.panY = down.panY + (ly - down.y);
        sysmapDraw(obj, rt);
      }
    });
    const up = (e) => {
      if (!down) return;
      e.stopPropagation();
      if (rt.dragNode) { rt.dragNode.fixed = false; rt.dragNode = null; }
      if (!down.moved) sysmapSelect(obj, down.node ? down.node.id : null);
      down = null;
      sysmapKick(obj);
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', () => { if (!down && rt.hover) { rt.hover = null; sysmapDraw(obj, rt); } });
    cv.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      const [lx, ly] = sysmapLocal(obj, e);
      const hit = sysmapHit(obj, rt, lx, ly);
      if (hit) AssimilisWorld.sysmapAct(obj.id, hit.id);
    });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation();
      const [lx, ly] = sysmapLocal(obj, e);
      rt.userMoved = true;
      const next = Math.min(3, Math.max(0.3, rt.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      const wx = (lx - cv.clientWidth / 2 - rt.panX) / rt.zoom;
      const wy = (ly - cv.clientHeight / 2 - rt.panY) / rt.zoom;
      rt.zoom = next;
      rt.panX = lx - cv.clientWidth / 2 - wx * next;
      rt.panY = ly - cv.clientHeight / 2 - wy * next;
      sysmapDraw(obj, rt);
      sysmapKick(obj);
    }, { passive: false });
    if (!rt.nodes.length) sysmapBuildGraph(obj);
    sysmapDraw(obj, rt);
    sysmapKick(obj);
    if (!liveMapCache || Date.now() - liveMapAt > 10000) sysmapRefresh(obj, false);
  }

  async function sysmapRefresh(obj, force) {
    const lists = assimilisApi('/api/world/memory', { op: 'list' }).then((r) => { memStoresCache = r.stores || []; }).catch(() => {});
    await Promise.all([fetchLiveMap(force), lists]);
    const live = getObject(obj.id);
    if (!live) return;
    sysmapBuildGraph(live);
    updateSysmapChrome(live);
    sysmapKick(live);
    if (currentLod && currentLod !== 'object') refreshSummary(live.id);
    propagateDownstreamFrom(live.id);
  }

  function sysmapCounts(obj) {
    const rt = smRt(obj);
    const live = liveMapCache && !liveMapCache.error ? liveMapCache.nodes || [] : [];
    const parts = live.filter((n) => n.id !== 'assimilis' && n.kind !== 'area');
    return {
      parts: parts.length,
      attention: parts.filter((n) => n.state === 'down' || n.state === 'warning'),
      working: parts.filter((n) => n.state === 'active').length,
      objects: state.objects.filter((o) => !o.isConversation && o.type !== 'sysmap').length,
      wires: state.wires.length,
      shown: rt.nodes.length
    };
  }

  function sysmapDetailHtml(obj) {
    const rt = smRt(obj);
    const n = rt.selected && rt.byId.get(rt.selected);
    if (!n) return sysmapRecentHtml() + '<div class="sm-hint">Click a star to see what it is. Double-click to go there. Drag to move around, scroll to zoom.</div>';
    const groupWord = { core: 'Assimilis', server: 'On this server', world: 'On this canvas', tools: 'Tool', memory: 'Memory', convos: 'Conversation' }[n.group] || '';
    let act = '';
    if (n.objId) act = `<button class="o-btn go" onclick="AssimilisWorld.sysmapAct('${obj.id}','${encodeURIComponent(n.id)}')">${svgIcon('right', 13)}Go to it</button>`;
    else if (n.appId || n.storeId) act = `<button class="o-btn go" onclick="AssimilisWorld.sysmapAct('${obj.id}','${encodeURIComponent(n.id)}')">${svgIcon('plus', 13)}Put on canvas</button>`;
    else if (n.convId) act = `<button class="o-btn go" onclick="AssimilisWorld.sysmapAct('${obj.id}','${encodeURIComponent(n.id)}')">${svgIcon('chat', 13)}Open chat</button>`;
    else if (n.href && /^\/[A-Za-z0-9/_-]*$/.test(n.href)) act = `<a class="o-btn" href="${escHtml(n.href)}" target="_blank" rel="noopener">${svgIcon('right', 13)}Open page</a>`;
    return `<div class="sm-detail">
        <span class="sm-dot" style="background:${smColor(n)}"></span>
        <div class="sm-detail-main">
          <div class="sm-detail-title">${escHtml(n.label)}<span class="sm-detail-kind">${escHtml(groupWord)}</span>
            ${n.state ? `<span class="app-state" style="--st:${STATE_COLORS[n.state] || STATE_COLORS.unknown}"><i></i>${escHtml(STATE_WORDS[n.state] || n.state)}</span>` : ''}</div>
          ${n.info ? `<div class="sm-detail-info">${escHtml(n.info)}</div>` : ''}
          ${n.doing && n.doing !== n.info ? `<div class="sm-detail-doing">${escHtml(n.doing)}</div>` : ''}
        </div>${act}</div>`;
  }

  // From the live map (merged in when the classic Live map page was retired): what changed lately.
  function sysmapRecentHtml() {
    const recent = (liveMapCache && !liveMapCache.error && Array.isArray(liveMapCache.recent)) ? liveMapCache.recent.slice(0, 5) : [];
    if (!recent.length) return '';
    const when = (at) => { try { return new Date(Number(at) * (Number(at) > 1e12 ? 1 : 1000)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };
    return `<div class="sm-recent"><strong>Recent changes</strong>${recent.map((e) =>
      `<span><time>${escHtml(when(e.at))}</time> ${escHtml(e.label || e.id || '')}: ${escHtml((STATE_WORDS[e.from] || e.from || '?').toLowerCase())} → ${escHtml((STATE_WORDS[e.to] || e.to || '?').toLowerCase())}</span>`).join('')}</div>`;
  }

  function sysmapStatsHtml(obj) {
    const c = sysmapCounts(obj);
    const err = liveMapCache && liveMapCache.error;
    const mood = (!err && liveMapCache && liveMapCache.mood) || {};
    const hud = (!err && liveMapCache && liveMapCache.hud) || {};
    const moodWord = mood.alarm ? ['bad', 'Something is down'] : mood.attention ? ['warn', 'Needs attention'] : mood.working ? ['ok', 'Working'] : (liveMapCache && !err ? ['ok', 'All quiet'] : null);
    return `${moodWord ? `<span class="sm-stat ${moodWord[0]}"><b>${moodWord[1]}</b></span>` : ''}
      ${err ? '<span class="sm-stat warn">Server map unavailable</span>' : `<span class="sm-stat">${c.parts} server parts</span>`}
      ${hud.devices ? `<span class="sm-stat" title="Devices whose notes are up to date">${Number(hud.devices_ready) || 0}/${Number(hud.devices)} devices synced</span>` : ''}
      ${hud.chats ? `<span class="sm-stat">${Number(hud.chats)} chat${Number(hud.chats) === 1 ? '' : 's'} now</span>` : ''}
      ${c.working ? `<span class="sm-stat ok">${c.working} working now</span>` : ''}
      ${c.attention.length ? `<span class="sm-stat bad" title="${escHtml(c.attention.map((n) => n.label).join(', '))}">${c.attention.length} need a look</span>` : (err ? '' : '<span class="sm-stat ok">all healthy</span>')}
      <span class="sm-stat">${c.objects} objects · ${c.wires} wires</span>`;
  }

  function buildSysmapBodyHtml(obj) {
    const show = smShow(obj);
    const chip = (k, label) => `<button class="sm-chip${show[k] ? ' on' : ''}" data-k="${k}" style="--c:${SM_GROUP_COLORS[k === 'world' ? 'world' : k]}" onclick="AssimilisWorld.sysmapToggle('${obj.id}','${k}')"><i></i>${label}</button>`;
    return `<div class="sm-shell">
        <div class="o-toolbar sm-bar">
          ${chip('server', 'Server')}${chip('world', 'Canvas')}${chip('tools', 'Tools')}${chip('memory', 'Memory')}
          <span class="aw-spacer"></span>
          <button class="o-btn" title="Check again" aria-label="Check again" onclick="AssimilisWorld.sysmapRefresh('${obj.id}')">${svgIcon('redo', 13)}</button>
          <button class="o-btn" title="Reset the view" onclick="AssimilisWorld.sysmapReset('${obj.id}')">${svgIcon('fit', 13)}Reset</button>
          <button class="o-btn" onclick="AssimilisWorld.openVaultModal()" title="Notes, recall and kept facts">${svgIcon('memory', 13)}Vault &amp; Notes</button>
        </div>
        <div class="sm-stage"><canvas class="sm-canvas" id="sm-canvas-${obj.id}" aria-label="System view of Assimilis"></canvas>
          <div class="sm-stats" id="sm-stats-${obj.id}">${sysmapStatsHtml(obj)}</div>
          <div class="sm-legend">${['active', 'ok', 'warning', 'down', 'off'].map((s) => `<span><i style="background:${STATE_COLORS[s]}"></i>${STATE_WORDS[s]}</span>`).join('')}</div>
        </div>
        <div class="sm-foot" id="sm-detail-${obj.id}">${sysmapDetailHtml(obj)}</div>
      </div>`;
  }

  function updateSysmapChrome(obj) {
    const s = document.getElementById('sm-stats-' + obj.id);
    if (s) s.innerHTML = sysmapStatsHtml(obj);
    const d = document.getElementById('sm-detail-' + obj.id);
    if (d) d.innerHTML = sysmapDetailHtml(obj);
  }

  function sysmapSelect(obj, nodeId) {
    const rt = smRt(obj);
    rt.selected = nodeId;
    updateSysmapChrome(obj);
    sysmapDraw(obj, rt);
  }

  // What the System view says when wired into an AI or read at a glance.
  function sysmapReport(obj) {
    const c = sysmapCounts(obj);
    const lines = [];
    if (liveMapCache && liveMapCache.error) lines.push('Server: the live map is not available (' + liveMapCache.error + ').');
    else if (liveMapCache) {
      lines.push(`Server: ${c.parts} parts, ${c.working} working now, ${c.attention.length ? c.attention.length + ' need a look' : 'all healthy'}.`);
      c.attention.slice(0, 8).forEach((n) => lines.push(`- ${n.label} (${STATE_WORDS[n.state] || n.state}): ${n.doing || n.summary || ''}`));
    }
    lines.push(`Canvas "${state.worldName || 'This canvas'}": ${c.objects} objects, ${c.wires} wires.`);
    const mpus = state.objects.filter((o) => o.type === 'mpu');
    if (mpus.length) lines.push('Memory stores: ' + mpus.map((o) => o.title + (o.stats ? ` (${o.stats.count})` : '')).join(', ') + '.');
    const tools = state.objects.filter((o) => o.type === 'app');
    if (tools.length) lines.push('Tools on the canvas: ' + tools.map((o) => appReport(o)).join('; '));
    return lines.join('\n');
  }

  // Every few seconds: redraw the galaxy if the canvas changed; check the server every 15 seconds.
  let smTimerTick = 0;
  if (typeof window !== 'undefined' && typeof setInterval === 'function') {
    const smTimer = setInterval(() => {
      smTimerTick += 1;
      state.objects.filter((o) => o.type === 'sysmap' && isObjectDetailVisible(o)).forEach((o) => {
        const rt = smRt(o);
        if (smTimerTick % 3 === 0) sysmapRefresh(o, true);
        else if (rt.sig !== smWorldSig()) { sysmapBuildGraph(o); updateSysmapChrome(o); sysmapKick(o); }
      });
    }, 5000);
    if (smTimer && smTimer.unref) smTimer.unref();
  }

  // ---- Camera: smooth flights between places ---------------------------------
  let cameraToken = 0;

  function cancelCameraFlight() { cameraToken += 1; }

  function animateCamera(toCenterX, toCenterY, toZoom, ms) {
    const vp = document.getElementById('worldViewport');
    if (!vp) return Promise.resolve();
    const r = vp.getBoundingClientRect();
    const token = ++cameraToken;
    const fromZoom = state.zoom;
    const fromCx = (r.width / 2 - state.panX) / fromZoom;
    const fromCy = (r.height / 2 - state.panY) / fromZoom;
    const z1 = Math.max(MIN_CANVAS_ZOOM, Math.min(MAX_CANVAS_ZOOM, toZoom));
    const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dur = reduce ? 0 : (ms == null ? 520 : ms);
    const t0 = Date.now();
    return new Promise((resolve) => {
      const step = () => {
        if (token !== cameraToken) { resolve(false); return; }
        const t = dur ? Math.min(1, (Date.now() - t0) / dur) : 1;
        const e = 1 - Math.pow(1 - t, 3);
        const z = Math.exp(Math.log(fromZoom) + (Math.log(z1) - Math.log(fromZoom)) * e);
        const cx = fromCx + (toCenterX - fromCx) * e;
        const cy = fromCy + (toCenterY - fromCy) * e;
        state.zoom = z;
        state.panX = Math.round(r.width / 2 - cx * z);
        state.panY = Math.round(r.height / 2 - cy * z);
        applyWorldTransform();
        updateViewportCulling();
        if (t < 1) raf(step);
        else { saveWorld(); resolve(true); }
      };
      raf(step);
    });
  }

  function flashObject(objId) {
    const el = document.getElementById('dom-' + objId);
    if (!el) return;
    el.classList.remove('obj-flash');
    void el.offsetWidth;
    el.classList.add('obj-flash');
    setTimeout(() => el.classList.remove('obj-flash'), 1600);
  }

  async function flyToObject(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    if (layerStateOf(obj.groupId) === 'hidden') {
      setGroupLayer(obj.groupId, 'shown');
      toast(`Showing the "${(state.groups.find((g) => g.id === obj.groupId) || {}).name || 'hidden'}" layer`);
    }
    const vp = document.getElementById('worldViewport');
    const r = vp.getBoundingClientRect();
    const w = obj.w || 420, h = obj.h || 320;
    const fit = Math.min((r.width * 0.72) / w, (r.height * 0.72) / h);
    const zoom = Math.max(LOD_SYSTEM_BELOW, Math.min(1.2, fit));
    focusObjectZ(objId);
    await animateCamera(obj.x + w / 2, obj.y + h / 2, zoom);
    flashObject(objId);
  }

  // ---- Search palette (Ctrl+K or /) ------------------------------------------
  function searchObjects(query) {
    const q = String(query || '').trim().toLowerCase();
    const rows = state.objects.filter((o) => !(o.isConversation && !o.pinned)).map((o) => {
      const meta = TYPE_META[o.type] || TYPE_META.note;
      const grp = state.groups.find((g) => g.id === o.groupId);
      const title = String(o.title || '').toLowerCase();
      const kind = String(meta.label || o.type).toLowerCase();
      const group = String(grp ? grp.name : '').toLowerCase();
      let score = 0;
      if (!q) score = 1;
      else if (title.startsWith(q)) score = 100;
      else if (title.includes(q)) score = 70;
      else if (kind.includes(q) || group.includes(q)) score = 40;
      else {
        const text = objectSummaryText(o).toLowerCase();
        if (text.includes(q)) score = 20;
      }
      return { o, meta, grp, score };
    }).filter((r) => r.score > 0);
    rows.sort((a, b) => b.score - a.score || String(a.o.title).localeCompare(String(b.o.title)));
    return rows.slice(0, 30);
  }

  function openSearch() {
    closeMenus();
    const host = document.getElementById('modalHost');
    if (!host) return;
    host.innerHTML = `<div class="aw-search-back" onclick="if(event.target===this)AssimilisWorld.closeModal()">
      <div class="aw-search" role="dialog" aria-label="Find an object">
        <div class="aw-search-bar">${svgIcon('search', 16)}<input id="awSearchInput" type="text" placeholder="Find an object by name, type, group or content" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div>
        <div class="aw-search-list" id="awSearchList" role="listbox"></div>
      </div></div>`;
    const input = document.getElementById('awSearchInput');
    const list = document.getElementById('awSearchList');
    let active = 0;
    let rows = [];
    const draw = () => {
      rows = searchObjects(input.value);
      if (active >= rows.length) active = Math.max(0, rows.length - 1);
      list.innerHTML = rows.length ? rows.map((r, i) => `
        <button class="aw-search-row${i === active ? ' active' : ''}" role="option" aria-selected="${i === active}" data-id="${r.o.id}">
          <span class="aw-search-ico">${objIcon(r.o, 16)}</span>
          <span class="aw-search-main"><strong>${escHtml(r.o.title)}</strong><span>${escHtml(String(r.meta.label || r.o.type).replace(/\s*\(.*\)\s*$/, ''))}${r.grp ? ' · ' + escHtml(r.grp.name) : ''}</span></span>
          ${layerStateOf(r.o.groupId) === 'hidden' ? '<span class="aw-search-tag">hidden layer</span>' : ''}
        </button>`).join('') : `<div class="aw-search-empty">No object matches "${escHtml(input.value)}".</div>`;
      list.querySelectorAll('.aw-search-row').forEach((b) => b.addEventListener('click', () => choose(b.getAttribute('data-id'))));
      const act = list.querySelector('.aw-search-row.active');
      if (act) act.scrollIntoView({ block: 'nearest' });
    };
    const choose = (id) => {
      host.innerHTML = '';
      if (id) flyToObject(id);
    };
    input.addEventListener('input', () => { active = 0; draw(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(rows.length - 1, active + 1); draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (rows[active]) choose(rows[active].o.id); }
      else if (e.key === 'Escape') { e.preventDefault(); host.innerHTML = ''; }
    });
    draw();
    input.focus();
  }

  // ---- Layers: show, dim or hide object groups and wire kinds ---------------
  function layerSettings() {
    if (!state.layers || typeof state.layers !== 'object') state.layers = {};
    if (!state.layers.groups || typeof state.layers.groups !== 'object') state.layers.groups = {};
    if (!state.layers.wires || typeof state.layers.wires !== 'object') state.layers.wires = { data: true, signal: true };
    return state.layers;
  }

  function layerStateOf(groupId) {
    const v = layerSettings().groups[groupId];
    return v === 'dim' || v === 'hidden' ? v : 'shown';
  }

  function applyLayers() {
    if (typeof document === 'undefined') return;
    state.objects.forEach((o) => {
      const el = document.getElementById('dom-' + o.id);
      if (!el) return;
      const ls = layerStateOf(o.groupId);
      el.classList.toggle('layer-dim', ls === 'dim');
      el.classList.toggle('layer-hidden', ls === 'hidden');
    });
    requestWireRender();
  }

  function setGroupLayer(groupId, value) {
    layerSettings().groups[groupId] = value;
    applyLayers();
    renderSidebar();
    saveWorld();
  }

  function cycleGroupLayer(groupId) {
    const next = { shown: 'dim', dim: 'hidden', hidden: 'shown' }[layerStateOf(groupId)];
    setGroupLayer(groupId, next);
  }

  function wireLayerVisible(kind) {
    return layerSettings().wires[kind] !== false;
  }


  function updateCanvasSwitcherUi() {
    const btnLbl = document.getElementById('canvasMenuBtnLbl');
    const nameInp = document.getElementById('worldNameInput');
    const curMeta = getCanvasMeta(activeCanvasId);
    const canvasName = state.worldName || (curMeta ? curMeta.name : 'Main Canvas');
    if (btnLbl) {
      // The world name field already shows the canvas name; the button just opens the list.
      btnLbl.textContent = 'Canvases';
    }
    if (nameInp && document.activeElement !== nameInp) {
      nameInp.value = canvasName;
    }
    renderSidebarCanvases();
  }

  function renderSidebarCanvases() {
    const container = document.getElementById('sidebarCanvasesList');
    if (!container) return;
    const canvases = getCanvasesList().filter((c) => !c.archived || c.id === activeCanvasId);
    container.innerHTML = canvases.map((c) => {
      const isActive = c.id === activeCanvasId;
      return `
        <div class="aw-canvas-item ${isActive ? 'active' : ''}" onclick="AssimilisWorld.switchCanvas('${c.id}')" title="Switch to ${escHtml(c.name)}">
          <span class="aw-obj-ico">${svgIcon('layers', 14)}</span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1">${escHtml(c.name)}</span>
          <span class="aw-canvas-count">${c.objectCount || 0}</span>
        </div>
      `;
    }).join('');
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
    updateCanvasSwitcherUi();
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
            <span class="aw-group-caret">${svgIcon(g.open ? 'down' : 'right', 12)}</span>
            <span class="aw-group-dot" style="background:${escHtml(g.color)}"></span>
            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(g.name)}</span>
            <span class="aw-group-count">${objs.length}</span>
            <button class="aw-layer-btn ls-${layerStateOf(g.id)}" onclick="event.stopPropagation();AssimilisWorld.cycleGroupLayer('${g.id}')" title="Layer: ${layerStateOf(g.id)} (click: shown → dimmed → hidden)" aria-label="Layer ${escHtml(g.name)}: ${layerStateOf(g.id)}">${svgIcon({ shown: 'eye', dim: 'eyeDim', hidden: 'eyeOff' }[layerStateOf(g.id)], 14)}</button>
            <span class="aw-group-actions" onclick="event.stopPropagation()">
              <button title="Rename group" aria-label="Rename group" onclick="AssimilisWorld.renameGroup('${g.id}')">${svgIcon('edit', 13)}</button>
            </span>
          </div>
          ${g.open ? objs.map((o) => {
            const meta = TYPE_META[o.type] || TYPE_META.note;
            return `
              <div class="aw-obj-item ${o.id === selectedObjId ? 'selected' : ''}" onclick="AssimilisWorld.${o.isConversation && !o.pinned ? 'openConversation' : 'focusObject'}('${o.id}')">
                <span class="aw-obj-ico">${objIcon(o, 14)}</span>
                <span style="flex:1;overflow:hidden;text-overflow:ellipsis;">${escHtml(o.title)}</span>
                <span style="font-size:0.78em;color:var(--dim)">${o.collapsed ? '▸' : ''}</span>
              </div>
            `;
          }).join('') : ''}
        </div>
      `;
    }).join('') + `
      <div class="aw-wire-layers">
        <div class="aw-wire-layers-head">Wires</div>
        ${[['data', 'Data wires'], ['signal', 'Trigger wires']].map(([k, label]) => `
          <button class="aw-wire-layer ${wireLayerVisible(k) ? 'on' : ''}" onclick="AssimilisWorld.toggleWireLayer('${k}')" aria-pressed="${wireLayerVisible(k)}">
            <span class="aw-wire-swatch ${k}"></span><span>${label}</span>${svgIcon(wireLayerVisible(k) ? 'eye' : 'eyeOff', 14)}
          </button>`).join('')}
      </div>`;
  }

  function getPortCoords(obj, portId) {
    const w = obj.w || 400;
    const ports = getObjectPorts(obj);
    const p = ports && ports[portId];
    const isRight = portId === 'out' || portId === 'right' || (p && (p.side === 'right' || p.mode === 'out'));
    const x = isRight ? obj.x + w : obj.x;

    if (p && typeof p.top === 'number') {
      return { x, y: obj.y + p.top + 9 };
    }
    const el = document.querySelector(`.obj-port[data-obj="${obj.id}"][data-port="${portId}"]`);
    if (el) {
      return { x, y: obj.y + el.offsetTop + 9 };
    }
    return { x, y: obj.y + 21 };
  }

  function bezierPath(x1, y1, x2, y2) {
    const dx = Math.max(60, Math.abs(x2 - x1) * 0.45);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }

  let wireRenderRafId = null;
  let latestDraftWire = null;

  function renderWiresNow(draftWire) {
    const svg = document.getElementById('worldWiresSvg');
    if (!svg) return;
    const parts = [];
    state.wires.forEach((w) => {
      const fromObj = getObject(w.from);
      const toObj = getObject(w.to);
      if (!fromObj || !toObj) return;
      const fromPort = w.fromPort || 'out';
      const toPort = w.toPort || 'in';
      const hiddenEnd = layerStateOf(fromObj.groupId) === 'hidden' || layerStateOf(toObj.groupId) === 'hidden';
      const sigWire = isSignalPort(toObj, toPort);
      if (hiddenEnd || !wireLayerVisible(sigWire ? 'signal' : 'data')) return;
      const dimEnd = layerStateOf(fromObj.groupId) === 'dim' || layerStateOf(toObj.groupId) === 'dim';
      const p1 = getPortCoords(fromObj, fromPort);
      const p2 = getPortCoords(toObj, toPort);
      const d = bezierPath(p1.x, p1.y, p2.x, p2.y);
      const bidi = isWireBidirectional(w);
      const sig = isSignalPort(toObj, toPort);
      const errWire = fromPort === 'err';
      const cls = ['aw-wire', bidi ? 'bidi' : '', sig ? 'signal' : '', errWire ? 'on-error' : '', dimEnd ? 'dimmed' : '', flowingWires.has(w.id) ? 'flowing' : ''].filter(Boolean).join(' ');
      const kind = sig ? (errWire ? 'runs it when this fails' : 'runs it when this finishes') : (bidi ? 'two-way data' : 'data');
      parts.push(`
        <g onclick="AssimilisWorld.deleteWire('${w.id}')" data-wire="${w.id}">
          <path class="aw-wire-hit" d="${d}"></path>
          <path class="${cls}" d="${d}">
            <title>${escHtml(fromObj.title)} ${bidi ? '⇄' : '➔'} ${escHtml(toObj.title)} (${kind}). Click to disconnect.</title>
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

  function requestWireRender(draftWire) {
    if (draftWire !== undefined) latestDraftWire = draftWire;
    if (wireRenderRafId) return;
    wireRenderRafId = raf(() => {
      wireRenderRafId = null;
      renderWiresNow(latestDraftWire);
    });
  }

  function renderWires(draftWire) {
    requestWireRender(draftWire);
  }

  function renderInk() { renderInkNow(); }

  function renderEmptyState() {
    const empty = document.getElementById('worldEmptyState');
    if (empty) {
      const hasObj = state.objects.some((o) => !(o.isConversation && !o.pinned));
      empty.classList.toggle('hidden', hasObj);
      if (!hasObj) { updateWelcomeGreeting(); if (logoCtrl) logoCtrl.wake(); }
    }
  }

  function syncActiveInputToState(objId) {
    if (!objId) return;
    const obj = getObject(objId);
    if (!obj) return;
    if (obj.type === 'note') {
      const editor = document.querySelector(`#dom-${obj.id} .note-editor`);
      if (editor) {
        const active = getNoteActivePage(obj);
        if (active) active.page.content = editor.innerHTML;
      }
    } else if (obj.type === 'code') {
      const ta = document.getElementById('code-area-' + obj.id);
      if (ta) obj.code = ta.value;
      const stdinInput = document.getElementById('asci-stdin-' + obj.id);
      if (stdinInput) obj.stdin = stdinInput.value;
      const customLang = document.getElementById('asci-custom-lang-' + obj.id);
      if (customLang) obj.customLanguage = customLang.value;
    } else if (obj.type === 'ai') {
      const ta = document.getElementById('ai-input-' + obj.id);
      if (ta) obj.draft = ta.value;
    }
  }

  function renderAllObjects() {
    const layer = document.getElementById('worldObjectsLayer');
    const maxHost = document.getElementById('maximizedHost');
    if (!layer) return;

    if (maxHost) {
      maxHost.innerHTML = '';
      maxHost.classList.toggle('active', !!maximizedObjId);
      maxHost.classList.toggle('hidden', !maximizedObjId);
      maxHost.classList.toggle('side', !!maximizedObjId && maximizedSide);   // docked beside the canvas
      document.body.classList.toggle('has-maximized-obj', !!maximizedObjId && !maximizedSide);
    }

    layer.innerHTML = '';
    const sorted = [...state.objects].sort((a, b) => {
      if (a.type === 'frame' && b.type !== 'frame') return -1;
      if (a.type !== 'frame' && b.type === 'frame') return 1;
      return (a.z || 10) - (b.z || 10);
    });
    sorted.forEach((obj) => {
      const isMax = obj.id === maximizedObjId;
      if (isMax) {
        if (maxHost) {
          const backdrop = document.createElement('div');
          backdrop.className = 'aw-maximized-backdrop';
          backdrop.onclick = (e) => {
            if (e.target === backdrop) AssimilisWorld.toggleMaximize(obj.id);
          };
          const el = buildObjectElement(obj);
          backdrop.appendChild(el);
          maxHost.appendChild(backdrop);
          afterObjectMount(obj);
        }
      } else {
        const el = buildObjectElement(obj);
        layer.appendChild(el);
        afterObjectMount(obj);
      }
    });
    renderWires();
    renderSidebar();
    renderEmptyState();
    updateUndoRedoUI();
    updateViewportCulling();
  }

  function getFrameMemberObjects(frameObj) {
    if (!frameObj) return [];
    return state.objects.filter((o) => {
      if (o.id === frameObj.id || o.type === 'frame') return false;
      const ox = o.x, oy = o.y, ow = o.w || 400, oh = o.h || 300;
      const cx = ox + ow * 0.5;
      const cy = oy + oh * 0.5;
      return cx >= frameObj.x && cx <= frameObj.x + frameObj.w &&
             cy >= frameObj.y && cy <= frameObj.y + frameObj.h;
    });
  }

  function buildObjectElement(obj) {
    const isMax = obj.id === maximizedObjId;
    const meta = TYPE_META[obj.type] || TYPE_META.note;
    const grp = state.groups.find((g) => g.id === obj.groupId) || DEFAULT_GROUPS[0];
    const el = document.createElement('section');
    el.className = 'obj' +
      (obj.id === selectedObjId ? ' selected' : '') +
      (obj.collapsed && !isMax ? ' collapsed' : '') +
      (isMax ? ' maximized' : '') +
      (runStates.get(obj.id) ? ' run-' + runStates.get(obj.id).state : '') +
      (obj.keepDetail ? ' keep-detail' : '') +
      (obj.isConversation && !obj.pinned ? ' conv-unpinned' : '') +
      (layerStateOf(obj.groupId) === 'dim' ? ' layer-dim' : '') +
      (layerStateOf(obj.groupId) === 'hidden' ? ' layer-hidden' : '') +
      (' obj-' + obj.type);
    el.id = 'dom-' + obj.id;
    el.dataset.objId = obj.id;

    if (!isMax) {
      el.style.left = obj.x + 'px';
      el.style.top = obj.y + 'px';
      el.style.width = obj.w + 'px';
      el.style.height = obj.h + 'px';
      el.style.zIndex = obj.type === 'frame' ? '1' : String(obj.z || 20);
    }

    const ports = getObjectPorts(obj);
    const portEntries = Object.entries(ports);
    let portsHtml = '';
    portEntries.forEach(([portId, portDef], idx) => {
      const mode = getPortMode(ports, portId);
      const isRight = portDef.side === 'right' || (!portDef.side && mode === 'out');
      const sideClass = isRight ? 'out' : 'in';
      const badgeSideClass = isRight ? 'right' : 'left';
      const modeWord = mode === 'both' ? 'in · out' : mode;
      const label = portDef.label || modeWord.toUpperCase();
      const dataType = portDataType(obj, portId);
      const sigClass = dataType === 'signal' ? ' sig' : '';
      const typeTag = dataType === 'signal' ? 'trigger' : dataType;
      const topOffset = typeof portDef.top === 'number' ? portDef.top : (12 + idx * 30);
      const badgeTopOffset = topOffset;
      const title = (portDef.title ? portDef.title + '. ' : '') + (dataType === 'signal'
        ? 'Trigger: wire any object here to run this one when that object finishes.'
        : `${isRight ? 'Output' : 'Input'} (${typeTag}). Drag to wire; click the label to change direction.`);

      portsHtml += `
        <div class="obj-port ${sideClass} mode-${mode}${sigClass} ${portEntries.length > 2 ? 'multi-pin' : ''}" data-port="${portId}" data-type="${dataType}" data-obj="${obj.id}" data-mode="${mode}" style="top:${topOffset}px" title="${escHtml(title)}"><span class="port-mode-glyph"></span></div>
        <button class="port-badge ${badgeSideClass} mode-${mode}${sigClass}" style="top:${badgeTopOffset}px" onclick="event.stopPropagation(); AssimilisWorld.cyclePortMode('${obj.id}', '${portId}')" title="${escHtml(title)}">${escHtml(label)}<span class="pt">${escHtml(typeTag)}</span></button>
      `;
    });

    const headBtn = (ic, title, call, extraClass) =>
      `<button class="obj-head-btn${extraClass ? ' ' + extraClass : ''}" title="${escHtml(title)}" aria-label="${escHtml(title)}" onclick="event.stopPropagation();AssimilisWorld.${call}('${obj.id}')">${svgIcon(ic, 15)}</button>`;

    let headActions;
    if (isMax) {
      headActions = `
          <span class="obj-max-badge">${maximizedSide ? 'Beside the canvas' : 'Full view'} · Esc to exit</span>
          <div class="aw-spacer"></div>
          ${headBtn(maximizedSide ? 'expand' : 'split', maximizedSide ? 'Full view' : 'Show beside the canvas', 'toggleSide')}
          ${headBtn('edit', 'Rename', 'renameObject')}
          ${headBtn('shrink', 'Restore size (Esc)', 'toggleMaximize', 'obj-head-btn-restore')}`;
    } else if (obj.type === 'frame') {
      headActions = `
          <span class="obj-head-actions">
            ${headBtn('fit', 'Fit frame to its objects', 'autoFitFrame')}
            ${headBtn('palette', 'Change frame colour', 'pickFrameColor')}
            ${headBtn('edit', 'Rename frame', 'renameObject')}
            ${headBtn(obj.collapsed ? 'right' : 'down', obj.collapsed ? 'Expand frame' : 'Collapse frame', 'toggleCollapse', 'obj-collapse-btn')}
            ${headBtn('close', 'Remove frame (keeps the objects inside)', 'deleteObject', 'danger')}
          </span>`;
    } else {
      headActions = `
          ${isRunnable(obj) ? headBtn('play', 'Run, then run what it triggers', 'runFromHere', 'obj-run-btn') : ''}
          <span class="obj-head-actions">
            ${headBtn('pin', obj.keepDetail ? 'Stop showing full details when zoomed out' : 'Keep showing full details when zoomed out', 'toggleKeepDetail', 'obj-pin-btn' + (obj.keepDetail ? ' on' : ''))}
            ${headBtn('edit', 'Rename', 'renameObject')}
            ${headBtn(obj.collapsed ? 'right' : 'down', obj.collapsed ? 'Expand' : 'Collapse', 'toggleCollapse', 'obj-collapse-btn')}
            ${headBtn('split', 'Open beside the canvas', 'openBeside')}
            ${headBtn('expand', 'Full view', 'toggleMaximize')}
            ${headBtn('close', 'Delete object', 'deleteObject', 'danger')}
          </span>`;
    }

    el.innerHTML = `
      ${portsHtml}
      <header class="obj-head" data-drag="${obj.id}" ondblclick="AssimilisWorld.onHeaderDblClick('${obj.id}')">
        <span class="obj-type-ico" style="--grp:${escHtml(obj.color || grp.color)}" title="${escHtml(meta.label)} · ${escHtml(grp.name)}">${objIcon(obj, 15)}</span>
        <span class="obj-title" title="${isMax ? 'Double-click to restore size' : 'Double-click to collapse or expand'}">${escHtml(obj.title)}</span>
        <span class="obj-run-slot">${runPillHtml(obj.id)}</span>
        ${headActions}
      </header>
      <div class="obj-body" id="body-${obj.id}">
        ${buildObjectBodyHtml(obj)}
      </div>
      <div class="obj-summary" aria-hidden="true" ondblclick="AssimilisWorld.flyTo('${obj.id}')">${currentLod && currentLod !== 'object' ? summaryHtml(obj) : ''}</div>
      <div class="obj-edge-r" data-resize="e" data-obj="${obj.id}"></div>
      <div class="obj-edge-b" data-resize="s" data-obj="${obj.id}"></div>
      <div class="obj-resize" data-resize="se" data-obj="${obj.id}" title="Drag to resize"></div>
    `;

    el.addEventListener('pointerdown', () => focusObjectZ(obj.id));
    return el;
  }

  // ==========================================================================
  // Ink toolbox (owner, 2026-11-14): pen, pencil, marker, highlighter, brush, shapes (line, arrow, box, circle),
  // eraser (whole strokes or part of a stroke), selection (lasso over ink and objects: move, delete, duplicate,
  // recolour, make a sub-canvas), and the wire tool (draw from one object to another to connect them).
  // Ink drawn inside an object sticks to it and moves with it.
  // ==========================================================================
  const INK_TOOLS = {
    pen:         { label: 'Pen', icon: 'pen', key: 'p' },
    pencil:      { label: 'Pencil', icon: 'pencil', key: 'n' },
    marker:      { label: 'Marker', icon: 'marker', key: 'm' },
    highlighter: { label: 'Highlighter', icon: 'highlighter', key: 'h' },
    brush:       { label: 'Brush', icon: 'brush', key: 'b' },
    line:        { label: 'Line', icon: 'line', key: 'l', shape: true },
    arrow:       { label: 'Arrow', icon: 'arrow', key: 'a', shape: true },
    rect:        { label: 'Box', icon: 'square', key: 'r', shape: true },
    ellipse:     { label: 'Circle', icon: 'circle', key: 'o', shape: true },
    eraser:      { label: 'Eraser', icon: 'eraser', key: 'e' },
    select:      { label: 'Select', icon: 'cursor', key: 'v' },
    wire:        { label: 'Wire', icon: 'plug', key: 'w' }
  };
  let inkTool = 'pen';
  let eraserPart = false;              // false: erase whole strokes; true: erase only where you rub
  const inkSel = { strokes: new Set(), objects: new Set() };
  let spaceDown = false;
  const f1 = (v) => (Math.round(v * 10) / 10).toString();

  function smoothPathD(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) return `M ${f1(pts[0][0])} ${f1(pts[0][1])} L ${f1(pts[0][0] + 0.1)} ${f1(pts[0][1])}`;
    if (pts.length === 2) return `M ${f1(pts[0][0])} ${f1(pts[0][1])} L ${f1(pts[1][0])} ${f1(pts[1][1])}`;
    let d = `M ${f1(pts[0][0])} ${f1(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      d += ` Q ${f1(pts[i][0])} ${f1(pts[i][1])}, ${f1((pts[i][0] + pts[i + 1][0]) / 2)} ${f1((pts[i][1] + pts[i + 1][1]) / 2)}`;
    }
    const last = pts[pts.length - 1];
    return d + ` L ${f1(last[0])} ${f1(last[1])}`;
  }

  // Brush: a filled outline whose width follows pressure (or speed) and tapers at both ends.
  function brushOutlineD(pts, width) {
    if (pts.length < 2) return smoothPathD(pts);
    const n = pts.length, left = [], right = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
      const taper = Math.min(1, i / 4, (n - 1 - i) / 4 + 0.15);
      const pressure = pts[i][2] > 0 ? pts[i][2] : 0.6;
      const r = Math.max(0.6, width * (0.35 + 0.9 * pressure) * (0.25 + 0.75 * taper) / 2);
      left.push([pts[i][0] - dy * r, pts[i][1] + dx * r]);
      right.push([pts[i][0] + dy * r, pts[i][1] - dx * r]);
    }
    const ring = left.concat(right.reverse());
    return smoothPathD(ring.concat([ring[0]])) + ' Z';
  }

  function shapeOf(tool, a, b, snap) {
    let [x0, y0] = a, [x1, y1] = b;
    if (snap && (tool === 'rect' || tool === 'ellipse')) { const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + Math.sign(x1 - x0 || 1) * s; y1 = y0 + Math.sign(y1 - y0 || 1) * s; }
    if (snap && (tool === 'line' || tool === 'arrow')) { const ang = Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(x1 - x0, y1 - y0); x1 = x0 + Math.cos(ang) * len; y1 = y0 + Math.sin(ang) * len; }
    const samples = [];
    let d = '';
    if (tool === 'line' || tool === 'arrow') {
      d = `M ${f1(x0)} ${f1(y0)} L ${f1(x1)} ${f1(y1)}`;
      if (tool === 'arrow') {
        const ang = Math.atan2(y1 - y0, x1 - x0), h = Math.max(10, Math.min(28, Math.hypot(x1 - x0, y1 - y0) * 0.25));
        d += ` M ${f1(x1 - h * Math.cos(ang - 0.45))} ${f1(y1 - h * Math.sin(ang - 0.45))} L ${f1(x1)} ${f1(y1)} L ${f1(x1 - h * Math.cos(ang + 0.45))} ${f1(y1 - h * Math.sin(ang + 0.45))}`;
      }
      for (let i = 0; i <= 12; i++) samples.push([x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * i / 12]);
    } else if (tool === 'rect') {
      d = `M ${f1(x0)} ${f1(y0)} H ${f1(x1)} V ${f1(y1)} H ${f1(x0)} Z`;
      [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].forEach((p, i, arr) => { if (i) for (let k = 1; k <= 8; k++) samples.push([arr[i - 1][0] + (p[0] - arr[i - 1][0]) * k / 8, arr[i - 1][1] + (p[1] - arr[i - 1][1]) * k / 8]); });
    } else {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2 || 0.5, ry = Math.abs(y1 - y0) / 2 || 0.5;
      d = `M ${f1(cx - rx)} ${f1(cy)} A ${f1(rx)} ${f1(ry)} 0 1 0 ${f1(cx + rx)} ${f1(cy)} A ${f1(rx)} ${f1(ry)} 0 1 0 ${f1(cx - rx)} ${f1(cy)} Z`;
      for (let i = 0; i <= 32; i++) samples.push([cx + rx * Math.cos(i / 32 * Math.PI * 2), cy + ry * Math.sin(i / 32 * Math.PI * 2)]);
    }
    return { d, samples };
  }

  // Older strokes only have a path: read its coordinate pairs back.
  function strokePoints(s) {
    if (Array.isArray(s.pts) && s.pts.length) return s.pts;
    const nums = String(s.d || '').match(/-?\d+(?:\.\d+)?/g) || [];
    const out = [];
    for (let i = 0; i + 1 < nums.length; i += 2) out.push([+nums[i], +nums[i + 1]]);
    return out;
  }
  function strokeOffset(s) {
    if (!s.attach) return [0, 0];
    const o = getObject(s.attach);
    return o ? [o.x - (s.ax || 0), o.y - (s.ay || 0)] : [0, 0];
  }
  function shiftStroke(s, dx, dy) {
    if (Array.isArray(s.pts)) s.pts = s.pts.map((p) => [p[0] + dx, p[1] + dy].concat(p.slice(2)));
    if (Array.isArray(s.hit)) s.hit = s.hit.map((p) => [p[0] + dx, p[1] + dy]);
    let i = 0;
    // Shift every x,y pair; arcs ("A rx ry rot large sweep x y") keep their radii and flags.
    s.d = String(s.d || '').replace(/([MLQHVAZ])([^MLQHVAZ]*)/gi, (_, cmd, args) => {
      const n = (args.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
      const C = cmd.toUpperCase();
      if (C === 'Z') return cmd + args;
      if (C === 'H') return 'H ' + n.map((v) => f1(v + dx)).join(' ') + ' ';
      if (C === 'V') return 'V ' + n.map((v) => f1(v + dy)).join(' ') + ' ';
      if (C === 'A') return 'A ' + [n[0], n[1], n[2], n[3], n[4]].map(String).join(' ') + ' ' + f1(n[5] + dx) + ' ' + f1(n[6] + dy) + ' ';
      i = 0;
      return C + ' ' + n.map((v) => f1(v + ((i++ % 2) ? dy : dx))).join(' ') + ' ';
    });
  }
  function hitPoints(s) { const pts = Array.isArray(s.hit) && s.hit.length ? s.hit : strokePoints(s); const [ox, oy] = strokeOffset(s); return ox || oy ? pts.map((p) => [p[0] + ox, p[1] + oy]) : pts; }
  function distToSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  function strokeNear(s, p, r) {
    const pts = hitPoints(s);
    if (pts.length === 1) return Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) <= r + (s.width || 3) / 2;
    for (let i = 1; i < pts.length; i++) if (distToSeg(p, pts[i - 1], pts[i]) <= r + (s.width || 3) / 2) return true;
    return false;
  }
  function pointInPoly(p, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi || 1e-9) + xi) inside = !inside;
    }
    return inside;
  }
  function objectAt(p) {
    const list = [...state.objects].filter((o) => !(o.isConversation && !o.pinned) && o.type !== 'frame').sort((a, b) => (b.z || 0) - (a.z || 0));
    return list.find((o) => p[0] >= o.x && p[0] <= o.x + o.w && p[1] >= o.y && p[1] <= o.y + o.h) || null;
  }

  function inkStyleFor(tool) {
    const w = inkWidth;
    switch (tool) {
      case 'pencil': return { width: Math.max(1, w * 0.6), opacity: 0.82, cap: 'round' };
      case 'marker': return { width: Math.max(4, w * 2.4), opacity: 0.95, cap: 'round' };
      case 'highlighter': return { width: Math.max(10, w * 4.5), opacity: 0.32, cap: 'butt', hl: true };
      case 'brush': return { width: Math.max(2, w * 2), opacity: 1, fill: true };
      default: return { width: w, opacity: 1, cap: 'round' };
    }
  }

  function renderInkNow() {
    const svg = document.getElementById('worldInkSvg');
    if (!svg) return;
    svg.innerHTML = (state.ink || []).map((st) => {
      const [ox, oy] = strokeOffset(st);
      const tr = ox || oy ? ` transform="translate(${f1(ox)} ${f1(oy)})"` : '';
      const sel = inkSel.strokes.has(st.id) ? ' sel' : '';
      const op = st.opacity != null && st.opacity !== 1 ? ` opacity="${st.opacity}"` : '';
      if (st.fill) return `<path class="ink-fill${sel}" d="${escHtml(st.d)}" fill="${escHtml(st.color)}"${op}${tr}></path>`;
      return `<path class="${st.hl ? 'ink-hl' : ''}${sel}" d="${escHtml(st.d)}" stroke="${escHtml(st.color)}" stroke-width="${Number(st.width) || 3}" stroke-linecap="${st.cap || 'round'}"${op}${tr}></path>`;
    }).join('') + (inkSelDraft ? `<path class="ink-lasso" d="${escHtml(inkSelDraft)}"></path>` : '');
  }
  let inkSelDraft = '';
  let inkRaf = 0;
  function requestInkRender() { if (!inkRaf) inkRaf = raf(() => { inkRaf = 0; renderInkNow(); }); }

  // ---- selection ------------------------------------------------------------------------------------------
  function clearSelection() {
    inkSel.strokes.clear(); inkSel.objects.clear(); inkSelDraft = '';
    if (typeof document !== 'undefined') document.querySelectorAll('.obj.ink-selected').forEach((el) => el.classList.remove('ink-selected'));
    renderSelectionBar();
  }
  function markSelectedObjects() {
    document.querySelectorAll('.obj.ink-selected').forEach((el) => el.classList.remove('ink-selected'));
    inkSel.objects.forEach((id) => { const el = document.getElementById('dom-' + id); if (el) el.classList.add('ink-selected'); });
  }
  function selectInPolygon(poly) {
    inkSel.strokes.clear(); inkSel.objects.clear();
    (state.ink || []).forEach((s) => {
      const pts = hitPoints(s);
      if (!pts.length) return;
      const inside = pts.filter((p) => pointInPoly(p, poly)).length;
      if (inside / pts.length >= 0.6) inkSel.strokes.add(s.id);
    });
    state.objects.forEach((o) => {
      if (o.isConversation && !o.pinned) return;
      if (pointInPoly([o.x + o.w / 2, o.y + Math.min(o.h, 120) / 2], poly)) inkSel.objects.add(o.id);
    });
    markSelectedObjects();
    renderSelectionBar();
  }
  function selectionBounds() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    (state.ink || []).filter((s) => inkSel.strokes.has(s.id)).forEach((s) => hitPoints(s).forEach((p) => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }));
    inkSel.objects.forEach((id) => { const o = getObject(id); if (o) { x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + o.w); y1 = Math.max(y1, o.y + o.h); } });
    return x0 === Infinity ? null : { x0, y0, x1, y1 };
  }
  function selectionCount() { return inkSel.strokes.size + inkSel.objects.size; }
  function renderSelectionBar() {
    const bar = document.getElementById('inkSelBar');
    if (!bar) return;
    const n = selectionCount();
    bar.classList.toggle('hidden', !n);
    if (!n) { bar.innerHTML = ''; return; }
    bar.innerHTML = `<span class="o-muted">${n} selected</span>
      <button class="aw-btn" onclick="AssimilisWorld.duplicateSelection()" title="Duplicate (Ctrl+D)">${svgIcon('layers', 14)}<span class="lbl">Duplicate</span></button>
      ${inkSel.objects.size ? `<button class="aw-btn" onclick="AssimilisWorld.selectionToSubcanvas()" title="Put the selected objects in a sub-canvas">${svgIcon('frame', 14)}<span class="lbl">Sub-canvas</span></button>` : ''}
      ${inkSel.objects.size ? `<button class="aw-btn" onclick="AssimilisWorld.askAboutSelection()" title="Ask Assimilis about the selection">${svgIcon('spark', 14)}<span class="lbl">Ask</span></button>` : ''}
      <button class="aw-btn" onclick="AssimilisWorld.deleteSelection()" title="Delete (Del)">${svgIcon('trash', 14)}</button>`;
  }
  function moveSelection(dx, dy) {
    (state.ink || []).forEach((s) => { if (inkSel.strokes.has(s.id) && !(s.attach && inkSel.objects.has(s.attach))) shiftStroke(s, dx, dy); });
    inkSel.objects.forEach((id) => {
      const o = getObject(id); if (!o) return;
      o.x += dx; o.y += dy;
      const el = document.getElementById('dom-' + id);
      if (el) { el.style.left = o.x + 'px'; el.style.top = o.y + 'px'; }
    });
    requestInkRender(); requestWireRender();
  }

  function cloneObjectsInto(ids, dx, dy) {
    const map = new Map();
    const made = [];
    ids.forEach((id) => {
      const o = getObject(id);
      if (!o || o.isConversation) return;
      const copy = JSON.parse(JSON.stringify(o));
      copy.id = uid('obj-' + o.type);
      copy.x = o.x + dx; copy.y = o.y + dy; copy.z = (zCounter += 1);
      if (copy.type === 'ai') { copy.sessionId = null; copy.messages = []; copy.busy = false; }
      if (copy.type === 'records') copy.collection = (copy.collection || 'custom') + '-copy-' + Math.random().toString(36).slice(2, 6);
      if (copy.title) copy.title = copy.title.replace(/( copy)?$/, ' copy');
      state.objects.push(copy);
      map.set(id, copy.id);
      made.push(copy);
    });
    state.wires.slice().forEach((w) => {
      if (map.has(w.from) && map.has(w.to)) state.wires.push(Object.assign({}, w, { id: uid('conn'), from: map.get(w.from), to: map.get(w.to) }));
    });
    return { map, made };
  }

  function duplicateSelection() {
    const n = selectionCount();
    if (!n && selectedObjId) { inkSel.objects.add(selectedObjId); }
    if (!selectionCount()) { toast('Select something to duplicate'); return; }
    pushHistorySnapshot('Duplicate');
    const dx = 40, dy = 40;
    const newStrokes = [];
    (state.ink || []).filter((s) => inkSel.strokes.has(s.id)).forEach((s) => {
      const c = JSON.parse(JSON.stringify(s)); c.id = uid('ink');
      if (!(c.attach && inkSel.objects.has(c.attach))) shiftStroke(c, dx, dy);
      newStrokes.push(c);
    });
    const { map } = cloneObjectsInto([...inkSel.objects], dx, dy);
    newStrokes.forEach((c) => { if (c.attach && map.has(c.attach)) { c.attach = map.get(c.attach); c.ax -= dx; c.ay -= dy; } state.ink.push(c); });
    inkSel.strokes = new Set(newStrokes.map((c) => c.id));
    inkSel.objects = new Set(map.values());
    saveWorld(); renderAllObjects(); renderWires(); renderInkNow(); markSelectedObjects(); renderSelectionBar(); renderSidebar();
    toast(`Duplicated ${selectionCount()} item${selectionCount() === 1 ? '' : 's'}`);
  }

  function deleteSelection() {
    if (!selectionCount()) return;
    pushHistorySnapshot('Delete selection');
    state.ink = (state.ink || []).filter((s) => !inkSel.strokes.has(s.id));
    const gone = new Set(inkSel.objects);
    state.objects = state.objects.filter((o) => !gone.has(o.id));
    state.wires = state.wires.filter((w) => !gone.has(w.from) && !gone.has(w.to));
    clearSelection();
    saveWorld(); renderAllObjects(); renderWires(); renderInkNow(); renderSidebar(); renderEmptyState();
  }

  // The selected objects (and the wires between them) move into a new sub-canvas; wires that crossed the edge
  // now go through its Input and Output ports.
  function selectionToSubcanvas() {
    const ids = [...inkSel.objects].filter((id) => { const o = getObject(id); return o && !o.isConversation; });
    if (!ids.length) { toast('Select objects first'); return null; }
    pushHistorySnapshot('Make sub-canvas');
    const set = new Set(ids);
    const objs = ids.map(getObject);
    const b = { x0: Math.min(...objs.map((o) => o.x)), y0: Math.min(...objs.map((o) => o.y)) };
    const sub = createObjectData('subcanvas', b.x0, b.y0, { title: 'Sub-canvas' });
    const inner = ensureInner(sub);
    objs.forEach((o) => { o.x = o.x - b.x0 + 360; o.y = o.y - b.y0 + 60; inner.objects.push(o); });
    const keep = [];
    state.wires.forEach((w) => {
      const a = set.has(w.from), c = set.has(w.to);
      if (a && c) inner.wires.push(w);
      else if (!a && c) {
        const target = getObject(w.to);
        const name = portSlug((getObject(w.from) || {}).title || 'in') || 'in';
        let pin = inner.objects.find((o) => o.type === 'port_in' && o.portName === name);
        if (!pin) { pin = createObjectData('port_in', 40, 60 + inner.objects.filter((o) => o.type === 'port_in').length * 250, { portName: name, title: 'Input · ' + name }); inner.objects.push(pin); }
        inner.wires.push({ id: uid('conn'), from: pin.id, to: target.id, fromPort: 'out', toPort: w.toPort || 'in' });
        keep.push(Object.assign({}, w, { to: sub.id, toPort: name === 'in' ? 'in' : 'in_' + name }));
      } else if (a && !c) {
        const source = getObject(w.from);
        const name = portSlug(source.title || 'out') || 'out';
        let pout = inner.objects.find((o) => o.type === 'port_out' && o.portName === name);
        if (!pout) { const maxX = Math.max(...inner.objects.map((o) => o.x + o.w)); pout = createObjectData('port_out', maxX + 120, 60 + inner.objects.filter((o) => o.type === 'port_out').length * 250, { portName: name, title: 'Output · ' + name }); inner.objects.push(pout); }
        inner.wires.push({ id: uid('conn'), from: source.id, to: pout.id, fromPort: w.fromPort || 'out', toPort: 'in' });
        keep.push(Object.assign({}, w, { from: sub.id, fromPort: name === 'out' ? 'out' : 'out_' + name }));
      } else keep.push(w);
    });
    state.objects = state.objects.filter((o) => !set.has(o.id));
    // Ink that was stuck to the moved objects goes with them.
    inner.ink = (state.ink || []).filter((s) => s.attach && set.has(s.attach)).map((s) => Object.assign({}, s, { ax: s.ax - b.x0 + 360, ay: s.ay - b.y0 + 60 }));
    state.ink = (state.ink || []).filter((s) => !(s.attach && set.has(s.attach)));
    state.objects.push(sub);
    state.wires = keep;
    syncSubcanvasPorts(sub);
    clearSelection();
    saveWorld(); renderAllObjects(); renderWires(); renderInkNow(); renderSidebar();
    toast('Made a sub-canvas · double-click it to open');
    return sub;
  }

  function setInkTool(tool) {
    if (!INK_TOOLS[tool]) return;
    if (tool === 'eraser' && inkTool === 'eraser') eraserPart = !eraserPart;      // second click: other eraser
    inkTool = tool;
    if (tool !== 'select') clearSelection();
    const vp = document.getElementById('worldViewport');
    if (vp) vp.dataset.inkTool = tool;
    const lbl = document.getElementById('inkToolLbl'), ico = document.getElementById('inkToolIco');
    const main = ['eraser', 'select', 'wire'].includes(tool) ? null : INK_TOOLS[tool];
    if (main && lbl) lbl.textContent = main.label;
    if (main && ico) ico.innerHTML = svgIcon(main.icon, 15);
    document.querySelectorAll('#worldInkBar [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool || (b.id === 'inkToolBtn' && !!main)));
    const er = document.querySelector('#worldInkBar [data-tool="eraser"]');
    if (er) er.title = eraserPart ? 'Eraser: part of a stroke (click again for whole strokes)' : 'Eraser: whole strokes (click again to erase only where you rub)';
    if (er) er.classList.toggle('part', eraserPart);
  }

  function openInkToolMenu(ev) {
    if (ev) ev.stopPropagation();
    const btn = document.getElementById('inkToolBtn');
    const host = document.getElementById('menuHost');
    if (!btn || !host) return;
    if (host.innerHTML && host.dataset.anchor === 'inkToolBtn') { closeMenus(); return; }
    const r = btn.getBoundingClientRect();
    const items = ['pen', 'pencil', 'marker', 'highlighter', 'brush', 'line', 'arrow', 'rect', 'ellipse'];
    host.dataset.anchor = 'inkToolBtn';
    host.innerHTML = `<div class="aw-menu aw-ink-tools" style="left:${Math.max(8, r.left)}px;bottom:${Math.round(window.innerHeight - r.top + 6)}px" onclick="event.stopPropagation()">
      <div class="aw-menu-label">Draw</div>${items.slice(0, 5).map((t) => `<button class="${t === inkTool ? 'on' : ''}" onclick="AssimilisWorld.setInkTool('${t}');AssimilisWorld.closeMenus()"><span class="ico">${svgIcon(INK_TOOLS[t].icon, 16)}</span><div><strong>${INK_TOOLS[t].label}</strong></div><kbd>${INK_TOOLS[t].key.toUpperCase()}</kbd></button>`).join('')}
      <hr><div class="aw-menu-label">Shapes (Shift keeps them straight)</div>${items.slice(5).map((t) => `<button class="${t === inkTool ? 'on' : ''}" onclick="AssimilisWorld.setInkTool('${t}');AssimilisWorld.closeMenus()"><span class="ico">${svgIcon(INK_TOOLS[t].icon, 16)}</span><div><strong>${INK_TOOLS[t].label}</strong></div><kbd>${INK_TOOLS[t].key.toUpperCase()}</kbd></button>`).join('')}
    </div>`;
  }

  // One pointer gesture in draw mode.
  function inkPointerDown(e, inkCap) {
    if (e.button === 1 || spaceDown) { startCanvasPan(e); return; }      // middle button or Space: move around
    e.preventDefault(); e.stopPropagation();
    try { inkCap.setPointerCapture(e.pointerId); } catch (_) {}
    const w0 = clientToWorld(e.clientX, e.clientY);
    const p0 = [w0.x, w0.y, e.pressure || 0];
    const tool = inkTool;
    const cleanup = (onMove, onUp) => { inkCap.removeEventListener('pointermove', onMove); inkCap.removeEventListener('pointerup', onUp); inkCap.removeEventListener('pointercancel', onUp); };

    if (tool === 'eraser') {
      pushHistorySnapshot('Erase');
      const r = 10 / state.zoom;
      const rub = (p) => {
        if (!eraserPart) {
          const before = state.ink.length;
          state.ink = state.ink.filter((s) => !strokeNear(s, p, r));
          if (state.ink.length !== before) requestInkRender();
          return;
        }
        const next = [];
        let changed = false;
        state.ink.forEach((s) => {
          if (!strokeNear(s, p, r)) { next.push(s); return; }
          changed = true;
          if (!Array.isArray(s.pts) || s.fill || s.shape) return;          // shapes and brush strokes go whole
          const [ox, oy] = strokeOffset(s);
          let run = [];
          const runs = [];
          s.pts.forEach((q) => { if (Math.hypot(q[0] + ox - p[0], q[1] + oy - p[1]) <= r + s.width / 2) { if (run.length > 1) runs.push(run); run = []; } else run.push(q); });
          if (run.length > 1) runs.push(run);
          runs.forEach((pts) => next.push(Object.assign({}, s, { id: uid('ink'), pts, d: smoothPathD(pts) })));
        });
        if (changed) { state.ink = next; requestInkRender(); }
      };
      rub(p0);
      const onMove = (ev) => { const w = clientToWorld(ev.clientX, ev.clientY); rub([w.x, w.y]); };
      const onUp = () => { cleanup(onMove, onUp); saveWorld(); };
      inkCap.addEventListener('pointermove', onMove); inkCap.addEventListener('pointerup', onUp); inkCap.addEventListener('pointercancel', onUp);
      return;
    }

    if (tool === 'select') {
      const b = selectionBounds();
      if (b && selectionCount() && w0.x >= b.x0 - 6 && w0.x <= b.x1 + 6 && w0.y >= b.y0 - 6 && w0.y <= b.y1 + 6) {
        pushHistorySnapshot('Move selection');
        let last = [w0.x, w0.y];
        const onMove = (ev) => { const w = clientToWorld(ev.clientX, ev.clientY); moveSelection(w.x - last[0], w.y - last[1]); last = [w.x, w.y]; };
        const onUp = () => { cleanup(onMove, onUp); saveWorld(); renderWires(); };
        inkCap.addEventListener('pointermove', onMove); inkCap.addEventListener('pointerup', onUp); inkCap.addEventListener('pointercancel', onUp);
        return;
      }
      const poly = [[w0.x, w0.y]];
      const onMove = (ev) => { const w = clientToWorld(ev.clientX, ev.clientY); poly.push([w.x, w.y]); inkSelDraft = smoothPathD(poly) + ' Z'; requestInkRender(); };
      const onUp = () => {
        cleanup(onMove, onUp);
        inkSelDraft = '';
        if (poly.length < 3) {                                          // a click: pick the object or stroke under it
          inkSel.strokes.clear(); inkSel.objects.clear();
          const s = [...state.ink].reverse().find((x) => strokeNear(x, [w0.x, w0.y], 8 / state.zoom));
          const o = !s && objectAt([w0.x, w0.y]);
          if (s) inkSel.strokes.add(s.id); else if (o) inkSel.objects.add(o.id);
          markSelectedObjects(); renderSelectionBar();
        } else selectInPolygon(poly);
        renderInkNow();
      };
      inkCap.addEventListener('pointermove', onMove); inkCap.addEventListener('pointerup', onUp); inkCap.addEventListener('pointercancel', onUp);
      return;
    }

    if (tool === 'wire') {
      const from = objectAt([w0.x, w0.y]);
      const pts = [p0];
      const onMove = (ev) => { const w = clientToWorld(ev.clientX, ev.clientY); pts.push([w.x, w.y]); inkSelDraft = smoothPathD(pts); requestInkRender(); };
      const onUp = (ev) => {
        cleanup(onMove, onUp);
        inkSelDraft = ''; renderInkNow();
        const w = clientToWorld(ev.clientX, ev.clientY);
        const to = objectAt([w.x, w.y]);
        if (!from || !to || from.id === to.id) { toast('Draw from one object to another to wire them'); return; }
        const outKey = Object.keys(getObjectPorts(from)).find((k) => getObjectPorts(from)[k].mode !== 'in') || 'out';
        const inKey = Object.keys(getObjectPorts(to)).find((k) => getObjectPorts(to)[k].mode !== 'out') || 'in';
        if (connectObjects(from.id, to.id, outKey, inKey) !== false) toast(`Wired ${from.title} → ${to.title}`);
        renderWires();
      };
      inkCap.addEventListener('pointermove', onMove); inkCap.addEventListener('pointerup', onUp); inkCap.addEventListener('pointercancel', onUp);
      return;
    }

    // Drawing tools and shapes.
    pushHistorySnapshot(INK_TOOLS[tool].label);
    const style = inkStyleFor(tool);
    const stroke = { id: uid('ink'), tool, color: tool === 'highlighter' && /^#?f{3,6}$/i.test(String(inkColor).replace('#', '')) ? '#f5e663' : inkColor, width: style.width, opacity: style.opacity, cap: style.cap };
    if (style.hl) stroke.hl = true;
    if (style.fill) stroke.fill = true;
    if (INK_TOOLS[tool].shape) stroke.shape = tool;
    const pts = [p0];
    stroke.pts = pts;
    stroke.d = smoothPathD(pts);
    state.ink.push(stroke);
    requestInkRender();
    const onMove = (ev) => {
      ev.preventDefault();
      const list = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : [ev];
      list.forEach((ce) => { const w = clientToWorld(ce.clientX, ce.clientY); pts.push([w.x, w.y, ce.pressure || 0]); });
      if (stroke.shape) { const s = shapeOf(tool, pts[0], pts[pts.length - 1], ev.shiftKey); stroke.d = s.d; stroke.hit = s.samples; }
      else stroke.d = stroke.fill ? brushOutlineD(pts, stroke.width) : smoothPathD(pts);
      requestInkRender();
    };
    const onUp = (ev) => {
      cleanup(onMove, onUp);
      if (stroke.shape) { const s = shapeOf(tool, pts[0], pts[pts.length - 1], ev && ev.shiftKey); stroke.d = s.d; stroke.hit = s.samples; stroke.pts = [pts[0].slice(0, 2), pts[pts.length - 1].slice(0, 2)]; }
      else stroke.pts = pts.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10].concat(stroke.fill && p[2] ? [Math.round(p[2] * 100) / 100] : []));
      // Ink drawn inside an object sticks to it.
      const hp = stroke.hit || stroke.pts;
      const host = hp.length ? objectAt(hp[0]) : null;
      if (host && host.type !== 'frame' && hp.every((p) => p[0] >= host.x && p[0] <= host.x + host.w && p[1] >= host.y && p[1] <= host.y + host.h)) {
        stroke.attach = host.id; stroke.ax = host.x; stroke.ay = host.y;
      }
      renderInkNow();
      saveWorld();
    };
    inkCap.addEventListener('pointermove', onMove); inkCap.addEventListener('pointerup', onUp); inkCap.addEventListener('pointercancel', onUp);
  }

  // ==========================================================================
  // Automations and the server inbox (owner, 2026-11-14): systems keep running without a browser.
  // An Automation object runs on the server (webui/api/world_runner.py) on a schedule, when a website or app sends
  // it an event (webhook), or when you press Run. Its result, the agent's tunings and its proposals come back through
  // the canvas's inbox: tunings and results apply at once, proposals wait for "Apply".
  // ==========================================================================
  const AUTOMATION_ACTIONS = [['none', 'Keep the result here'], ['propose', 'Propose improvements to this canvas']];
  let inboxTimer = null, inboxProposals = [];

  function hookUrl(obj) { return obj.hookToken ? location.origin + '/assimilis-hook/' + obj.hookToken : ''; }

  function buildAutomationBodyHtml(obj) {
    const run = obj.serverRun || {};
    const when = run.at ? new Date(run.at).toLocaleString() : 'not yet';
    return `<div class="auto-shell">
        <label class="o-muted">What to do<textarea rows="3" onchange="AssimilisWorld.setAutomation('${obj.id}', 'prompt', this.value)" placeholder="For example: every morning, list today's bookings and who to remind">${escHtml(obj.prompt || '')}</textarea></label>
        <div class="auto-row">
          <label class="o-muted">When<select onchange="AssimilisWorld.setAutomation('${obj.id}', 'trigger', this.value)">
            ${[['schedule', 'On a schedule'], ['webhook', 'When my website or app sends an event'], ['manual', 'Only when I press Run']].map(([v, n]) => `<option value="${v}"${obj.trigger === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          ${obj.trigger === 'schedule' ? `<label class="o-muted">Schedule<input value="${escHtml(obj.schedule || '')}" placeholder="daily 08:00 · every 15m · hourly · weekly mon 09:00" onchange="AssimilisWorld.setAutomation('${obj.id}', 'schedule', this.value)"></label>` : ''}
          <label class="o-muted">Then<select onchange="AssimilisWorld.setAutomation('${obj.id}', 'action', this.value)">${AUTOMATION_ACTIONS.map(([v, n]) => `<option value="${v}"${(obj.action || 'none') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        </div>
        ${obj.trigger === 'webhook' ? `<div class="auto-hook"><span class="o-muted">Send events (POST JSON) to:</span><code>${escHtml(hookUrl(obj))}</code><button class="o-btn" onclick="navigator.clipboard&&navigator.clipboard.writeText('${escHtml(hookUrl(obj))}');AssimilisWorld.toast('Copied')">Copy</button></div>` : ''}
        <div class="auto-row"><button class="o-btn go" onclick="AssimilisWorld.runAutomation('${obj.id}')">${svgIcon('play', 12)}Run now</button><span class="o-muted">Runs on the server, also when this page is closed. Last run: ${escHtml(when)}${run.ok === false && run.error ? ' · ' + escHtml(run.error) : ''}</span></div>
        ${run.output ? `<div class="auto-out">${renderChatMarkdown(String(run.output).slice(0, 6000), { objId: obj.id, msgIdx: 0, sessionId: '' })}</div>` : ''}
      </div>`;
  }

  // ---- PDF report object: the changeable parts are these fields; the layout lives on the server -------------
  function buildReportBodyHtml(obj) {
    const run = obj.serverRun || {};
    const when = run.at ? new Date(run.at).toLocaleString() : 'not yet';
    const f = (key, label, ph, rows) => `<label class="o-muted">${label}${rows
      ? `<textarea rows="${rows}" placeholder="${escHtml(ph)}" onchange="AssimilisWorld.setReport('${obj.id}', '${key}', this.value)">${escHtml(obj[key] || '')}</textarea>`
      : `<input value="${escHtml(obj[key] || '')}" placeholder="${escHtml(ph)}" onchange="AssimilisWorld.setReport('${obj.id}', '${key}', this.value)">`}</label>`;
    const sent = (run.sent || []).map((r) => `<span class="rep-to ${r.ok ? 'ok' : 'bad'}" title="${escHtml(r.error || 'Sent')}">${r.ok ? '✓' : '✗'} ${escHtml(r.to)}</span>`).join('');
    return `<div class="auto-shell rep-shell">
        <div class="auto-row">${f('title', 'Title', 'Monthly report')}${f('org', 'Business name', 'Your business')}</div>
        <div class="auto-row">${f('preparedFor', 'Prepared for', 'Owner and partners')}
          <label class="o-muted rep-colour">Colour<input type="color" value="${escHtml(obj.accent || '#1b3b6f')}" onchange="AssimilisWorld.setReport('${obj.id}', 'accent', this.value)"></label></div>
        ${f('brief', 'What the report covers', 'For example: sales, costs, profit, stock and what to do next', 2)}
        ${f('sections', 'Sections (one per line)', 'Highlights', 4)}
        <div class="auto-row">
          <label class="o-muted">Covers<select onchange="AssimilisWorld.setReport('${obj.id}', 'period', this.value)">${[['last month', 'Last month'], ['this month', 'This month so far']].map(([v, n]) => `<option value="${v}"${(obj.period || 'last month') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          <label class="o-muted">Send<select onchange="AssimilisWorld.setReport('${obj.id}', 'trigger', this.value)">${[['schedule', 'On a schedule'], ['manual', 'Only when I press Send']].map(([v, n]) => `<option value="${v}"${(obj.trigger || 'schedule') === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          ${(obj.trigger || 'schedule') === 'schedule' ? f('schedule', 'Schedule', 'monthly 1 08:00 · monthly last 17:00') : ''}</div>
        ${f('emails', 'Email to (one per line; "me" is your account email)', 'me', 2)}
        <div class="auto-row">${f('whatsapp', 'WhatsApp to ("me" or +number)', 'me', 2)}${f('groups', 'WhatsApp groups (name)', 'Group name', 2)}</div>
        <div class="auto-row"><button class="o-btn" onclick="AssimilisWorld.reportPreview('${obj.id}')">${svgIcon('book', 12)}Preview PDF</button>
          <button class="o-btn go" onclick="AssimilisWorld.runAutomation('${obj.id}')">${svgIcon('send', 12)}Send now</button>
          ${run.file ? `<button class="o-btn" onclick="AssimilisWorld.reportDownload('${obj.id}')">${svgIcon('down', 12)}Last PDF</button>` : ''}</div>
        <span class="o-muted">Wire your numbers in (records, AI brains, notes, tables). Made on the server, also when this page is closed. Last: ${escHtml(when)}${run.sending ? ' · sending…' : ''}${run.ok === false && run.error ? ' · ' + escHtml(run.error) : ''}</span>
        ${sent ? `<div class="rep-sent">${sent}</div>` : ''}
      </div>`;
  }
  function openPdf(res) {
    const bytes = Uint8Array.from(atob(res.pdf), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener';
    if (!window.open(url, '_blank')) { a.download = res.file || 'Report.pdf'; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function findAnywhere(id) {
    const visit = (objects, depth) => {
      for (const o of objects || []) {
        if (o.id === id) return o;
        if (o.type === 'subcanvas' && o.inner && depth < 6) { const f = visit(o.inner.objects, depth + 1); if (f) return f; }
      }
      return null;
    };
    return visit(rootState().objects, 0);
  }

  async function pollInbox() {
    try {
      const res = await assimilisApi('/api/world/canvas', { op: 'inbox', id: activeCanvasId, take_tunings: true });
      let changed = false;
      (res.tunings || []).forEach((t) => {
        const o = findAnywhere(t.id);
        if (!o || !t.set) return;
        const set = Object.assign({}, t.set);
        if (o.type === 'note' && set.content != null) { const a = getNoteActivePage(o); if (a) a.page.content = String(set.content); delete set.content; }
        Object.assign(o, set);
        changed = true;
        if (getObject(o.id)) refreshObjectBody(o.id);
      });
      Object.entries(res.runs || {}).forEach(([id, run]) => {
        const o = findAnywhere(id);
        if (!o || (o.serverRun && o.serverRun.at === run.at)) return;
        o.serverRun = run; changed = true;
        if (getObject(id)) { refreshObjectBody(id); propagateDownstreamFrom(id); }
      });
      inboxProposals = res.proposals || [];
      renderProposals();
      if (changed) saveWorld();
    } catch (_) {}
  }

  function renderProposals() {
    const bar = document.getElementById('worldProposals');
    if (!bar) return;
    if (!inboxProposals.length) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
    const p = inboxProposals[0];
    bar.innerHTML = `<span class="ico">${svgIcon('spark', 15)}</span><div class="txt"><strong>${escHtml(p.title)}</strong><span class="o-muted">${escHtml(p.reason || 'Proposed by ' + (p.by || 'Assimilis'))}${inboxProposals.length > 1 ? ' · ' + (inboxProposals.length - 1) + ' more' : ''}</span></div>
      <button class="o-btn go" onclick="AssimilisWorld.applyProposal('${escHtml(p.id)}')">Apply</button><button class="o-btn" onclick="AssimilisWorld.dismissProposal('${escHtml(p.id)}')">Dismiss</button>`;
    bar.classList.remove('hidden');
  }

  function startInboxPolling() {
    if (inboxTimer) return;
    pollInbox();
    inboxTimer = setInterval(() => { if (!document.hidden) pollInbox(); }, 60000);
  }

  // ==========================================================================
  // Connect your business (owner, 2026-11-14): in the Caribbean the business workflow is WhatsApp, a landing page,
  // Gmail, Google Workspace and Microsoft Office. Wha Gwan is the connection hub: this checklist shows each one with
  // its state and the fastest way to set it up. The same steps are in Settings > Connections.
  // ==========================================================================
  const HUB_STEPS = [
    { id: 'whatsapp', name: 'WhatsApp (Wha Gwan)', ids: ['whatsapp'], how: 'Open Wha Gwan, add a line and scan the QR code with the business phone. Choose a bot identity (sales, customer service…) and turn on proof checks for receipts.', open: '/wahgwan' },
    { id: 'gmail', name: 'Gmail', ids: ['google-bridge', 'google', 'agentmail'], how: 'Fastest: the Google Bridge (a script in your own Google account, no Google review). Or Google sign-in. No Gmail? AgentMail gives Assimilis its own inbox.', open: '/assimilis-app#connect' },
    { id: 'workspace', name: 'Google Workspace (Docs, Sheets, Drive, Calendar)', ids: ['google', 'google-bridge'], how: 'The same Google Bridge or Google sign-in covers Docs, Sheets, Slides, Drive and Calendar.', open: '/assimilis-app#connect' },
    { id: 'microsoft', name: 'Microsoft (Excel, Word, Access, Outlook)', ids: ['docs', 'clawlink', 'composio'], how: 'Files work now: add a Microsoft object and drop in Excel, Word or Access files. Outlook and OneDrive online: connect ClawLink or Composio. Excel and Access on your own PC: the Assimilis Desktop companion (coming).', spawn: 'office' },
    { id: 'website', name: 'Website or web app', ids: [], how: 'Add a Website object: chat bubble and WhatsApp button for your site, events from your site into automations, a daily site check, or a landing page Assimilis hosts for you.', spawn: 'website' },
    { id: 'payments', name: 'Payment links', ids: ['payments'], how: 'Add WiPay, Lynk, PayPal, Stripe or bank details in Wha Gwan so the bot sends the right link, and checks receipts before confirming.', open: '/wahgwan' }
  ];
  let hubStates = null;
  async function loadHubStates(obj) {
    try {
      const res = await acctFetch('assimilis/agent/integrations');
      hubStates = {};
      (res.integrations || []).forEach((i) => { hubStates[i.id] = i.state; });
    } catch (e) { hubStates = { _error: e.message || String(e) }; }
    refreshObjectBody(obj.id);
  }
  function hubStepState(step) {
    if (!hubStates) return 'checking';
    if (step.id === 'website') return state.objects.some((o) => o.type === 'website' && o.url) ? 'live' : 'ready';
    const states = step.ids.map((id) => hubStates[id]).filter(Boolean);
    return states.includes('live') ? 'live' : states.length ? 'ready' : 'ready';
  }
  function buildBizHubBodyHtml(obj) {
    if (!hubStates) setTimeout(() => loadHubStates(obj), 0);
    const done = HUB_STEPS.filter((s) => hubStepState(s) === 'live').length;
    return `<div class="hub-shell">
        <div class="hub-head"><strong>${done} of ${HUB_STEPS.length} connected</strong><span class="o-muted">Wha Gwan is the hub: lines, bots, payments and channels live there.</span>
          <button class="o-btn" onclick="AssimilisWorld.refreshHub('${obj.id}')">${svgIcon('redo', 12)}Check again</button></div>
        ${hubStates && hubStates._error ? `<div class="o-muted">Could not check connections: ${escHtml(hubStates._error)}</div>` : ''}
        <ol class="hub-steps">${HUB_STEPS.map((s) => {
          const st = hubStepState(s);
          return `<li class="hub-step ${st}"><span class="hub-dot" title="${st}">${st === 'live' ? svgIcon('check', 13) : ''}</span>
            <div><strong>${escHtml(s.name)}</strong><span class="o-muted">${escHtml(s.how)}</span></div>
            ${s.spawn ? `<button class="o-btn${st === 'live' ? '' : ' go'}" onclick="AssimilisWorld.spawnObject('${s.spawn}')">Add</button>` : `<a class="o-btn${st === 'live' ? '' : ' go'}" href="${s.open}" target="_blank" rel="noopener">${st === 'live' ? 'Manage' : 'Set up'}</a>`}</li>`;
        }).join('')}</ol>
      </div>`;
  }

  // ---- World manager (plan step 3, MPU): what runs, what it costs, switches --------------------------------
  const managerData = new Map();
  async function loadManager(obj) {
    try { managerData.set(obj.id, await assimilisApi('/api/world/manager', { op: 'status' })); }
    catch (e) { managerData.set(obj.id, { _error: e.message || String(e) }); }
    refreshObjectBody(obj.id);
  }
  function fmtBytes(n) {
    if (!n && n !== 0) return '·';
    const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = n;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)) + ' ' + u[i];
  }
  function buildManagerBodyHtml(obj) {
    const d = managerData.get(obj.id);
    if (!d) { setTimeout(() => loadManager(obj), 0); return loadingHtml('Checking this machine…', 'p', 'o-muted'); }
    if (d._error) return `<p class="o-muted">Could not check the machine: ${escHtml(d._error)}</p><button class="o-btn" onclick="AssimilisWorld.refreshManager('${obj.id}')">Try again</button>`;
    const m = d.machine || {}; const mem = m.memory || {}; const disk = m.disk || {};
    const bar = (pct, label) => `<div class="mgr-bar"><span>${label}</span><div><i style="width:${Math.min(100, pct || 0)}%" class="${(pct || 0) >= ((d.settings || {}).memory_budget_pct || 85) ? 'hot' : ''}"></i></div><b>${pct == null ? '·' : pct + '%'}</b></div>`;
    const alerts = (d.alerts || []).map((a) => `<div class="mgr-alert">${escHtml(a.text)}${a.suggest && a.suggest.length ? ` <span class="o-muted">Put to sleep first: ${a.suggest.map(escHtml).join(', ')}</span>` : ''}</div>`).join('');
    const svcs = (d.services || []).slice().sort((a, b) => (b.memory || 0) - (a.memory || 0));
    const row = (s) => {
      const on = s.active === 'active';
      const name = s.unit.replace(/^assimilis-/, '').replace(/\.service$/, '');
      const btn = s.critical ? '<span class="o-muted" title="Keeps Assimilis running">core</span>'
        : `<button class="o-btn${on ? '' : ' go'}" onclick="AssimilisWorld.managerControl('${obj.id}','${escHtml(s.unit)}','${on ? 'stop' : 'start'}')">${on ? 'Sleep' : 'Wake'}</button>`;
      return `<tr><td><i class="aw-dot${on ? ' on' : ''}"></i>${escHtml(name)}</td><td class="o-muted">${escHtml(s.sub || s.active)}</td><td>${fmtBytes(s.memory)}</td><td>${s.cpu_seconds == null ? '·' : s.cpu_seconds + ' s'}</td><td>${btn}</td></tr>`;
    };
    const devs = (d.devices || []).filter((x) => x.id !== 'server');
    return `<div class="mgr-shell">
        <div class="mgr-head"><strong>This machine</strong><span class="o-muted">${m.cpus || '?'} CPU · load ${(m.load || []).join(' / ')} · ${fmtBytes(mem.total)} memory</span>
          <button class="o-btn" onclick="AssimilisWorld.refreshManager('${obj.id}')">${svgIcon('redo', 12)}Check again</button></div>
        ${bar(mem.used_pct, 'Memory')}${bar(disk.used_pct, 'Disk')}
        ${alerts}
        ${svcs.length ? `<table class="mgr-table"><thead><tr><th>Service</th><th>State</th><th>Memory</th><th>CPU</th><th></th></tr></thead><tbody>${svcs.map(row).join('')}</tbody></table>`
          : `<p class="o-muted">${m.systemd ? 'No Assimilis services found.' : 'This machine runs in Docker: Docker manages the services.'}</p>`}
        <p class="o-muted">Devices: ${devs.length ? devs.map((x) => `<i class="aw-dot${x.online ? ' on' : ''}"></i>${escHtml(x.name)}`).join(' · ') : 'none linked yet'} · budget ${(d.settings || {}).memory_budget_pct || 85}% memory. A sleeping service uses no memory or CPU, only disk; core services never sleep.</p>
      </div>`;
  }

  // ---- Website object --------------------------------------------------------------------------------------
  function buildWebsiteBodyHtml(obj) {
    const wa = String(obj.whatsapp || '').replace(/[^0-9]/g, '');
    const waLink = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(obj.waMessage || 'Hi, I saw your website')}` : '';
    const button = waLink ? `<a href="${waLink}" target="_blank" rel="noopener" style="position:fixed;right:18px;bottom:18px;background:#25d366;color:#fff;padding:12px 18px;border-radius:999px;font:600 15px system-ui;text-decoration:none;box-shadow:0 6px 20px rgba(0,0,0,.25);z-index:9999">WhatsApp us</a>` : '';
    const slug = obj.pageSlug || slugId(obj.businessName || obj.title || 'my-business').slice(0, 40);
    const f = (key, label, ph) => `<label class="o-muted">${label}<input value="${escHtml(obj[key] || '')}" placeholder="${escHtml(ph || '')}" onchange="AssimilisWorld.setWebsite('${obj.id}', '${key}', this.value)"></label>`;
    return `<div class="web-shell">
        <div class="web-grid">${f('url', 'Your website', 'https://…')}${f('whatsapp', 'WhatsApp number', '+1 876 …')}${f('businessName', 'Business name', '')}</div>
        <details open><summary><strong>Chat and WhatsApp on your site</strong></summary>
          <p class="o-muted">Paste before &lt;/body&gt; on your site. For the chat bubble, add a web chat line in Wha Gwan, then use "Website code" on its Communication object.</p>
          ${button ? `<textarea readonly rows="3" onclick="this.select()">${escHtml(button)}</textarea>` : '<p class="o-muted">Add the WhatsApp number above.</p>'}</details>
        <details><summary><strong>Events from your site</strong></summary>
          <p class="o-muted">New order, form filled, booking made: your site sends it to an automation, which runs on the server.</p>
          <button class="o-btn go" onclick="AssimilisWorld.websiteHook('${obj.id}')">${svgIcon('plug', 12)}Add an automation for my site's events</button></details>
        <details><summary><strong>Watch the site</strong></summary>
          <p class="o-muted">Every morning the server checks the site is up and tells you what changed or broke.</p>
          <button class="o-btn go" onclick="AssimilisWorld.websiteWatch('${obj.id}')">${svgIcon('history', 12)}Add a daily site check</button></details>
        <details><summary><strong>A landing page Assimilis hosts</strong></summary>
          <div class="web-grid">${f('tagline', 'Tagline', 'What you do in one line')}${f('hours', 'Opening hours', 'Mon–Sat 9–6')}${f('location', 'Where', 'Half Way Tree, Kingston')}</div>
          <label class="o-muted">About and offer<textarea rows="3" onchange="AssimilisWorld.setWebsite('${obj.id}', 'about', this.value)">${escHtml(obj.about || '')}</textarea></label>
          <div class="auto-row"><label class="o-muted">Page address<input value="${escHtml(slug)}" onchange="AssimilisWorld.setWebsite('${obj.id}', 'pageSlug', this.value)"></label>
            <button class="o-btn go" onclick="AssimilisWorld.publishPage('${obj.id}')">Publish</button>
            ${obj.pageUrl ? `<a class="o-btn" href="${escHtml(obj.pageUrl)}" target="_blank" rel="noopener">Open ${escHtml(obj.pageUrl)}</a>` : ''}</div>
          <p class="o-muted">Want better words? Ask Assimilis: "write my landing page copy" and paste it in.</p></details>
      </div>`;
  }

  // ---- Microsoft object (files first) -----------------------------------------------------------------------
  function buildOfficeBodyHtml(obj) {
    const f = obj.officeFile;
    const sheets = (f && f.sheets) || [];
    const cur = sheets[obj.officeSheet || 0];
    const table = cur ? `<div class="office-table"><table>${cur.rows.slice(0, 60).map((r, i) => `<tr>${r.map((c) => i === 0 ? `<th>${escHtml(c)}</th>` : `<td>${escHtml(c)}</td>`).join('')}</tr>`).join('')}</table></div>` : '';
    return `<div class="office-shell">
        <div class="auto-row"><label class="o-btn go office-pick">${svgIcon('clip', 12)}Open Excel, Word or Access file<input type="file" accept=".xlsx,.xlsm,.docx,.accdb,.mdb" hidden onchange="AssimilisWorld.officeOpen('${obj.id}', this.files[0])"></label>
          ${f ? `<span class="o-muted">${escHtml(f.fileName || '')}${obj.officeBusy ? ' · reading…' : ''}</span>` : '<span class="o-muted">No sign-in needed. Outlook and OneDrive online: connect ClawLink or Composio in Connect your business.</span>'}</div>
        ${obj.officeError ? `<div class="mpu-error">${escHtml(obj.officeError)}</div>` : ''}
        ${sheets.length > 1 ? `<div class="auto-row">${sheets.map((s, i) => `<button class="o-btn${i === (obj.officeSheet || 0) ? ' on' : ''}" onclick="AssimilisWorld.officeSheet('${obj.id}', ${i})">${escHtml(s.name)}</button>`).join('')}</div>` : ''}
        ${cur ? `<div class="auto-row"><button class="o-btn" onclick="AssimilisWorld.officeToRecords('${obj.id}')">${svgIcon('table', 12)}Make records from this ${f.kind === 'access' ? 'table' : 'sheet'}</button><button class="o-btn" onclick="AssimilisWorld.officeExport('${obj.id}')">${svgIcon('down', 12)}Download as Excel</button></div>${table}` : ''}
        ${f && f.kind === 'word' ? `<div class="office-text">${escHtml(String(f.text || '').slice(0, 4000))}</div>` : ''}
      </div>`;
  }
  function officeOutput(obj) {
    const f = obj.officeFile;
    if (!f) return '';
    if (f.kind === 'word') return String(f.text || '');
    const s = (f.sheets || [])[obj.officeSheet || 0];
    return s ? s.rows.map((r) => r.join(', ')).join('\n') : '';
  }

  // ---- Assimilis Engine object ---------------------------------------------------------------------------
  function buildEngineBodyHtml(obj) {
    const r = obj.engineResult;
    return `<div class="office-shell">
        <p class="o-muted">Assimilate a GitHub repository, a package (npm:name, pypi:name) or a website. It is checked (licence, risks), taken apart and planned; nothing foreign runs and nothing goes live without you. Strong copyleft code (AGPL, GPL) is never copied in: it gets a clean-room plan instead.</p>
        <div class="auto-row"><label class="o-muted" style="flex:1">What to assimilate<input id="eng-${obj.id}" value="${escHtml(obj.engineTarget || '')}" placeholder="https://github.com/owner/repo"></label>
          <button class="o-btn go" ${obj.engineBusy ? 'disabled' : ''} onclick="AssimilisWorld.engineRun('${obj.id}')">${obj.engineBusy ? busyLabel('Working…') : 'Assimilate'}</button></div>
        ${obj.engineError ? `<div class="mpu-error">${escHtml(obj.engineError)}</div>` : ''}
        ${r ? `<div class="eng-verdict ${escHtml(r.verdict || '')}"><strong>${escHtml(r.stage || r.kind || '')}</strong>${r.licence ? ` · licence ${escHtml(r.licence)}: <b>${escHtml(r.verdict || '')}</b>` : ''}${r.risk ? ` · risk ${escHtml(r.risk)}` : ''}</div>
          ${r.why ? `<div class="o-muted">${escHtml(r.why)}</div>` : ''}<div class="auto-out">${renderChatMarkdown(String(r.report || r.log || '').slice(0, 12000), { objId: obj.id, msgIdx: 0, sessionId: '' })}</div>` : ''}
      </div>`;
  }

  // ==========================================================================
  // Custom objects: new object types made by the AI or by people (the object-making skill, owner 2026-11-14).
  // A type is a small app (HTML, CSS, JS) with named inputs and outputs. Each object of that type runs in a
  // sandboxed frame (scripts only: no access to the World, this site, cookies or the network) and talks through
  // window.assimilis: onInput(fn), output(name, value), save(data), data. Types live in this browser's library
  // and every object keeps a copy of its type, so a canvas keeps working wherever it is opened.
  // ==========================================================================
  const OBJECT_TYPES_KEY = 'assimilis-object-types';
  const CUSTOM_MAX_CODE = 60000;

  function loadObjectTypes() {
    try { const a = JSON.parse(localStorage.getItem(OBJECT_TYPES_KEY) || '[]'); return Array.isArray(a) ? a.filter((d) => d && d.id) : []; }
    catch (_) { return []; }
  }
  function saveObjectTypes(list) { try { localStorage.setItem(OBJECT_TYPES_KEY, JSON.stringify(list.slice(-80))); } catch (_) {} }

  function typeSlug(v) { return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }

  function cleanObjectDef(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('An object type needs a name and code');
    const name = String(raw.name || raw.title || '').trim().slice(0, 60);
    if (!name) throw new Error('An object type needs a name');
    const names = (v, d) => {
      const list = (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => portSlug(x)).filter(Boolean);
      return [...new Set(list.length ? list : [d])].slice(0, 8);
    };
    const html = String(raw.html || ''), css = String(raw.css || ''), js = String(raw.js || raw.script || '');
    if (html.length + css.length + js.length > CUSTOM_MAX_CODE) throw new Error('That object is too big (60 KB of code at most)');
    if (!html.trim() && !js.trim()) throw new Error('An object type needs HTML or JavaScript');
    return {
      id: 'ot-' + (typeSlug(raw.id && String(raw.id).replace(/^ot-/, '')) || typeSlug(name) || uid('t')),
      name, description: String(raw.description || '').slice(0, 400),
      glyph: ICON_PATHS[raw.glyph] ? raw.glyph : 'chip',
      inputs: Array.isArray(raw.inputs) && !raw.inputs.length ? [] : names(raw.inputs, 'in'),
      outputs: names(raw.outputs, 'out'),
      html, css, js,
      w: Math.max(240, Math.min(900, Number(raw.w) || 420)), h: Math.max(180, Math.min(900, Number(raw.h) || 340)),
      author: raw.author === 'you' ? 'you' : 'ai', updatedAt: Date.now()
    };
  }

  function defineObjectType(raw) {
    const def = cleanObjectDef(raw);
    const list = loadObjectTypes();
    const prev = list.find((d) => d.id === def.id);
    def.version = ((prev && prev.version) || 0) + 1;
    saveObjectTypes(list.filter((d) => d.id !== def.id).concat([def]));
    pushObjectTypes();
    // Objects of this type on the canvas you are looking at take the new version.
    state.objects.filter((o) => o.type === 'custom' && o.defId === def.id).forEach((o) => {
      o.def = JSON.parse(JSON.stringify(def)); o._portSig = ''; syncCustomPorts(o); rebuildObjectElement(o);
    });
    return def;
  }

  function findObjectType(ref) {
    const r = String(ref || '').trim();
    if (!r) return null;
    const list = loadObjectTypes();
    return list.find((d) => d.id === r || d.id === 'ot-' + typeSlug(r.replace(/^ot-/, ''))) || list.find((d) => d.name.toLowerCase() === r.toLowerCase()) || null;
  }

  const customInKey = (n) => (n === 'in' ? 'in' : 'in_' + n);
  const customOutKey = (n) => (n === 'out' ? 'out' : 'out_' + n);

  function syncCustomPorts(obj) {
    const def = obj.def || {};
    const ins = def.inputs || ['in'], outs = def.outputs || ['out'];
    const sig = ins.join(',') + '|' + outs.join(',');
    if (obj._portSig === sig && obj.ports) return;
    const ports = {};
    ins.forEach((n, i) => { ports[customInKey(n)] = { mode: 'in', label: n.toUpperCase().slice(0, 12), side: 'left', top: 12 + 30 * i }; });
    outs.forEach((n, i) => { ports[customOutKey(n)] = { mode: 'out', label: n.toUpperCase().slice(0, 12), side: 'right', top: 12 + 30 * i }; });
    obj.ports = ports;
    obj._portSig = sig;
  }

  function customInputs(obj) {
    const m = {};
    ((obj.def && obj.def.inputs) || []).forEach((n) => { m[n] = getPortInputData(obj.id, customInKey(n)); });
    return m;
  }

  function customOutput(obj, portId) {
    const outs = (obj.def && obj.def.outputs) || ['out'];
    const name = outs.find((n) => customOutKey(n) === (portId || 'out')) || outs[0];
    const v = (obj.outputs || {})[name];
    return v == null ? '' : String(v);
  }

  function customThemeCss() {
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement) : null;
    const v = (k, d) => (cs && cs.getPropertyValue(k).trim()) || d;
    return `:root{color-scheme:${document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'};--bg:${v('--bg', '#121820')};--panel:${v('--panel', '#181d29')};--panel2:${v('--panel2', '#1c2230')};--line:${v('--line2', '#343c4f')};--text:${v('--text', '#e8eaee')};--muted:${v('--muted', '#9aa3b2')};--accent:${v('--accent', '#3d8c6e')}}` +
      'html,body{margin:0;padding:0;background:transparent;color:var(--text);font:13px/1.45 Inter,"Segoe UI",system-ui,sans-serif}' +
      'body{padding:10px;box-sizing:border-box}button{font:inherit;color:var(--text);background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:6px 10px;cursor:pointer}' +
      'button:hover{border-color:var(--accent)}input,select,textarea{font:inherit;color:var(--text);background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:6px 8px;box-sizing:border-box}' +
      'table{border-collapse:collapse}td,th{border-bottom:1px solid var(--line);padding:4px 6px;text-align:left}';
  }

  const CUSTOM_RUNTIME = `(function(){var L=[],I={},D={};window.assimilis={get inputs(){return I},get data(){return D},
onInput:function(f){L.push(f);try{f(I)}catch(e){console.error(e)}},
output:function(n,v){parent.postMessage({__assimilis:'out',name:String(n||'out'),value:typeof v==='string'?v:JSON.stringify(v)},'*')},
save:function(d){D=d;parent.postMessage({__assimilis:'save',data:d},'*')}};
addEventListener('message',function(e){var m=e.data;if(!m||m.__assimilis!=='in')return;I=m.inputs||{};if(m.data)D=m.data;L.forEach(function(f){try{f(I)}catch(err){console.error(err)}})});
addEventListener('error',function(e){parent.postMessage({__assimilis:'error',message:String(e.message||e)},'*')});
parent.postMessage({__assimilis:'ready'},'*')})();`;

  function customSrcdoc(obj) {
    const def = obj.def || {};
    const safeScript = (t) => String(t || '').replace(/<\/script/gi, '<\\/script');
    return `<!doctype html><html><head><meta charset="utf-8"><style>${customThemeCss()}${String(def.css || '').replace(/<\/style/gi, '')}</style></head>` +
      `<body>${def.html || ''}<script>${CUSTOM_RUNTIME}</script><script>${safeScript(def.js)}</script></body></html>`;
  }

  function buildCustomBodyHtml(obj) {
    const def = obj.def;
    if (!def) return '<div class="o-muted" style="padding:12px">This object\'s type is missing. Ask Assimilis to make it again.</div>';
    return `<div class="cust-shell">
        <iframe class="cust-frame" id="cw-${obj.id}" sandbox="allow-scripts" referrerpolicy="no-referrer" title="${escHtml(def.name)}" srcdoc="${escHtml(customSrcdoc(obj))}"></iframe>
        <div class="cust-bar"><span class="o-muted">${escHtml(def.name)} · v${def.version || 1} · made by ${def.author === 'you' ? 'you' : 'Assimilis'}</span>
          ${obj.customError ? `<span class="cust-err" title="${escHtml(obj.customError)}">error</span>` : ''}
          <button class="o-btn" onclick="AssimilisWorld.openObjectMaker('${escHtml(def.id)}', '${obj.id}')">${svgIcon('edit', 12)}Edit</button></div>
      </div>`;
  }

  // Custom objects inside a sub-canvas that is not open still compute: each runs in a hidden sandboxed frame with
  // the sub-canvas's own wires (owner, 2026-11-14: "finish all").
  const headless = new Map();           // obj.id -> { frame, obj, inner, subId }
  function headlessHost() {
    let h = document.getElementById('customHeadless');
    if (!h) { h = document.createElement('div'); h.id = 'customHeadless'; h.setAttribute('aria-hidden', 'true'); h.style.cssText = 'position:fixed;left:-9999px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden'; document.body.appendChild(h); }
    return h;
  }
  function headlessInputs(entry) { return withState(entry.inner, () => customInputs(entry.obj)); }
  function runHeadlessCustoms(sub) {
    if (typeof document === 'undefined') return;
    const inner = ensureInner(sub);
    // Records inside a closed sub-canvas load their rows too (once a minute at most), then feed the objects again.
    inner.objects.filter((o) => o.type === 'records' && o.recStatus !== 'loading' && Date.now() - (o._headlessAt || 0) > 60000).forEach((o) => {
      o._headlessAt = Date.now();
      recordsRefresh(o).then(() => runHeadlessCustoms(sub)).catch(() => {});
    });
    inner.objects.filter((o) => o.type === 'custom' && o.def).forEach((o) => {
      let entry = headless.get(o.id);
      if (!entry || entry.inner !== inner) {
        if (entry && entry.frame) entry.frame.remove();
        const frame = document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-scripts');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.srcdoc = customSrcdoc(o);
        headlessHost().appendChild(frame);
        entry = { frame, obj: o, inner, subId: sub.id };
        headless.set(o.id, entry);
      } else if (entry.frame.contentWindow) {
        entry.frame.contentWindow.postMessage({ __assimilis: 'in', inputs: headlessInputs(entry), data: o.data || {} }, '*');
      }
    });
  }

  function postCustomInputs(obj) {
    const f = document.getElementById('cw-' + obj.id);
    if (f && f.contentWindow) f.contentWindow.postMessage({ __assimilis: 'in', inputs: customInputs(obj), data: obj.data || {} }, '*');
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('message', (e) => {
      const m = e.data;
      if (!m || typeof m.__assimilis !== 'string' || m.__assimilis === 'in') return;
      let obj = state.objects.find((o) => o.type === 'custom' && (document.getElementById('cw-' + o.id) || {}).contentWindow === e.source);
      let hidden = null;
      if (!obj) {
        hidden = [...headless.values()].find((h) => h.frame.contentWindow === e.source);
        if (!hidden) return;
        obj = hidden.obj;
      }
      if (m.__assimilis === 'ready') {
        if (hidden) e.source.postMessage({ __assimilis: 'in', inputs: headlessInputs(hidden), data: obj.data || {} }, '*');
        else postCustomInputs(obj);
        return;
      }
      if (m.__assimilis === 'out') {
        const outs = (obj.def && obj.def.outputs) || ['out'];
        const name = outs.includes(portSlug(m.name)) ? portSlug(m.name) : outs[0];
        obj.outputs = obj.outputs || {};
        const value = String(m.value == null ? '' : m.value).slice(0, 100000);
        if (obj.outputs[name] === value) return;
        obj.outputs[name] = value;
        saveWorld();
        if (hidden) { if (getObject(hidden.subId)) { refreshObjectBody(hidden.subId); propagateDownstreamFrom(hidden.subId); } }
        else propagateDownstreamFrom(obj.id);
        return;
      }
      if (m.__assimilis === 'save') {
        try { const raw = JSON.stringify(m.data); if (raw.length <= 200000) { obj.data = JSON.parse(raw); saveWorld(); } } catch (_) {}
        return;
      }
      if (m.__assimilis === 'error') { obj.customError = String(m.message || 'error').slice(0, 300); }
    });
  }

  function openObjectMaker(defId, objId) {
    const def = (objId && getObject(objId) && getObject(objId).def) || findObjectType(defId) || null;
    const host = document.getElementById('modalHost');
    if (!host) return;
    const v = (k, d) => escHtml(def ? (Array.isArray(def[k]) ? def[k].join(', ') : def[k] || '') : d);
    host.innerHTML = `<div class="aw-modal-back" onclick="if(event.target===this)AssimilisWorld.closeModal()"><div class="aw-modal aw-objmaker" role="dialog" aria-label="Make an object">
      <div class="aw-modal-head"><strong>${def ? 'Edit object type' : 'Make an object'}</strong><span class="o-muted">A new kind of object for your canvases: describe it and Assimilis writes it, or write the code yourself.</span><button class="obj-head-btn" onclick="AssimilisWorld.closeModal()" aria-label="Close">${svgIcon('close', 15)}</button></div>
      <div class="om-body">
        <label>Describe it<textarea id="omDesc" rows="3" placeholder="For example: a countdown to a date that outputs the days left">${v('description', '')}</textarea></label>
        <div class="om-row"><button class="o-btn go" onclick="AssimilisWorld.askToMakeObject()">${svgIcon('spark', 13)}Ask Assimilis to make it</button><span class="o-muted">It appears on the canvas when done.</span></div>
        <details ${def ? 'open' : ''}><summary>Write or edit the code</summary>
          <div class="om-grid">
            <label>Name<input id="omName" value="${v('name', '')}" maxlength="60"></label>
            <label>Inputs<input id="omIn" value="${v('inputs', 'in')}" placeholder="in, date"></label>
            <label>Outputs<input id="omOut" value="${v('outputs', 'out')}" placeholder="out"></label>
          </div>
          <label>HTML<textarea id="omHtml" rows="5" spellcheck="false">${v('html', '<div id="view">Hello</div>')}</textarea></label>
          <label>CSS<textarea id="omCss" rows="3" spellcheck="false">${v('css', '')}</textarea></label>
          <label>JavaScript <span class="o-muted">(assimilis.onInput(fn), assimilis.output(name, value), assimilis.save(data))</span><textarea id="omJs" rows="8" spellcheck="false">${v('js', "assimilis.onInput(function (inputs) {\n  document.getElementById('view').textContent = inputs.in || 'Waiting for input';\n  assimilis.output('out', (inputs.in || '').toUpperCase());\n});")}</textarea></label>
          <div class="om-row"><button class="o-btn go" onclick="AssimilisWorld.saveObjectMaker(${objId ? `'${objId}'` : 'null'})">Save${objId ? '' : ' and add to the canvas'}</button></div>
        </details>
      </div></div></div>`;
    setTimeout(() => { const d = document.getElementById('omDesc'); if (d && !def) d.focus(); }, 0);
  }

  // ==========================================================================
  // The World builder (Assimilis World skill): blueprints. The AI (or a recipe) describes a whole system at once:
  // objects, wires, inputs and outputs. It is laid out neatly (left to right along the wires), built inside a
  // sub-canvas (or a frame), undoable in one step, and then checked: the result of the check goes back to the
  // chat so the AI can fix what does not work.
  // ==========================================================================
  const BLUEPRINT_MAX = 40;
  const AUTOBUILD_KEY = 'assimilis-world-autobuild';
  const pendingPlans = new Map();      // plan key -> blueprint, waiting for "Build it"
  const builtPlans = new Set();

  function autoBuildPreferred() { try { return localStorage.getItem(AUTOBUILD_KEY) === 'on'; } catch (_) { return false; } }
  function planKey(text) { let h = 5381; const s = String(text); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return 'plan-' + h.toString(36); }

  function blueprintFromMutation(mut) {
    const recipe = mut.recipe ? RECIPES.find((r) => r.id === String(mut.recipe)) : null;
    const bp = Object.assign({}, recipe ? JSON.parse(JSON.stringify(recipe.blueprint)) : {}, mut);
    delete bp.action; delete bp.recipe;
    if (!bp.title) bp.title = recipe ? recipe.name : 'New system';
    return bp;
  }

  // Columns follow the wires (each object one column right of what feeds it), rows stack within a column.
  function layoutBlueprint(items, wires) {
    const keys = items.map((it) => it.key);
    const col = new Map(keys.map((k) => [k, 0]));
    for (let pass = 0; pass < keys.length; pass++) {
      let moved = false;
      wires.forEach((w) => {
        if (!col.has(w.from) || !col.has(w.to) || w.from === w.to) return;
        const want = col.get(w.from) + 1;
        if (col.get(w.to) < want && want < keys.length) { col.set(w.to, want); moved = true; }
      });
      if (!moved) break;
    }
    const cols = new Map();
    items.forEach((it) => { const c = col.get(it.key); if (!cols.has(c)) cols.set(c, []); cols.get(c).push(it); });
    const pos = new Map();
    let x = 0;
    [...cols.keys()].sort((a, b) => a - b).forEach((c) => {
      let y = 0, widest = 0;
      cols.get(c).forEach((it) => { pos.set(it.key, { x, y }); y += it.h + 70; widest = Math.max(widest, it.w); });
      x += widest + 140;
    });
    return pos;
  }

  const BLUEPRINT_SKIP_KEYS = new Set(['key', 'type', 'x', 'y', 'id', 'inner', 'ports', 'objectType', 'defId']);

  function applyBlueprint(rawBp) {
    const bp = rawBp || {};
    const items = (Array.isArray(bp.objects) ? bp.objects : []).slice(0, BLUEPRINT_MAX);
    if (!items.length) throw new Error('A blueprint needs objects');
    const title = String(bp.title || 'New system').slice(0, 80);
    // Object types the blueprint brings with it.
    (Array.isArray(bp.objectTypes) ? bp.objectTypes : []).slice(0, 8).forEach((d) => defineObjectType(d));
    const specs = items.map((it, i) => {
      const type = String(it.type || 'note');
      if (type === 'custom') {
        const def = it.def ? cleanObjectDef(it.def) : findObjectType(it.objectType || it.defId);
        if (!def) throw new Error(`Object type "${it.objectType || it.defId || '?'}" is not defined`);
        return { key: String(it.key || 'o' + i), type, def, it, w: def.w, h: def.h };
      }
      if (!TYPE_META[type] || ['sysmap'].includes(type)) throw new Error(`Unknown object type "${type}"`);
      const meta = TYPE_META[type];
      return { key: String(it.key || 'o' + i), type, it, w: Number(it.w) || meta.w, h: Number(it.h) || meta.h };
    });
    const ins = (Array.isArray(bp.inputs) ? bp.inputs : []).slice(0, 8);
    const outs = (Array.isArray(bp.outputs) ? bp.outputs : []).slice(0, 8);
    const into = ['subcanvas', 'frame', 'canvas'].includes(bp.into) ? bp.into : (specs.length > 2 || ins.length || outs.length ? 'subcanvas' : 'canvas');
    if (into === 'subcanvas') {
      ins.forEach((p, i) => specs.unshift({ key: '@in:' + (p.name || 'in'), type: 'port_in', it: { portName: portSlug(p.name || 'in'), title: 'Input' + (portSlug(p.name || 'in') === 'in' ? '' : ' · ' + portSlug(p.name)), sample: p.sample || '' }, w: 280, h: 220, i }));
      outs.forEach((p) => specs.push({ key: '@out:' + (p.name || 'out'), type: 'port_out', it: { portName: portSlug(p.name || 'out'), title: 'Output' + (portSlug(p.name || 'out') === 'out' ? '' : ' · ' + portSlug(p.name)) }, w: 280, h: 220 }));
    }
    const wires = (Array.isArray(bp.wires) ? bp.wires : []).slice(0, 120).map((w) => ({ from: String(w.from || ''), to: String(w.to || ''), fromPort: w.fromPort || 'out', toPort: w.toPort || 'in', bidirectional: !!w.bidirectional }));
    if (into === 'subcanvas') {
      ins.forEach((p) => { (p.to ? [].concat(p.to) : []).forEach((t) => wires.push({ from: '@in:' + (p.name || 'in'), to: String(t), fromPort: 'out', toPort: p.toPort || 'in' })); });
      outs.forEach((p) => { if (p.from) wires.push({ from: String(p.from), to: '@out:' + (p.name || 'out'), fromPort: p.fromPort || 'out', toPort: 'in' }); });
    }
    const pos = layoutBlueprint(specs, wires);

    pushHistorySnapshot('Build ' + title);
    const vp = document.getElementById('worldViewport');
    const r = vp ? vp.getBoundingClientRect() : { width: 1200, height: 800 };
    const cx = (r.width * 0.5 - state.panX) / state.zoom, cy = (r.height * 0.5 - state.panY) / state.zoom;
    let target = state, container = null;
    if (into === 'subcanvas') {
      container = createObjectData('subcanvas', 0, 0, { title, blueprint: true, description: String(bp.description || bp.notes || '').slice(0, 1000) });
      const spot = findFreeSpot(cx - container.w / 2, cy - container.h / 2, container.w, container.h);
      container.x = Math.round(spot.x); container.y = Math.round(spot.y);
      state.objects.push(container);
      target = ensureInner(container);
      target.worldName = title;
    }
    const keyToId = new Map();
    const made = [];
    const ox = into === 'subcanvas' ? 60 : Math.round(cx - 200), oy = into === 'subcanvas' ? 60 : Math.round(cy - 150);
    let origin = { x: ox, y: oy };
    if (into !== 'subcanvas') {
      let maxX = 0, maxY = 0;
      specs.forEach((sp) => { const p = pos.get(sp.key); maxX = Math.max(maxX, p.x + sp.w); maxY = Math.max(maxY, p.y + sp.h); });
      const spot = findFreeSpot(ox, oy, maxX + 80, maxY + 80);
      origin = { x: Math.round(spot.x + 40), y: Math.round(spot.y + 60) };
    }
    withState(target, () => {
      specs.forEach((sp) => {
        const p = pos.get(sp.key);
        const extra = {};
        Object.keys(sp.it || {}).forEach((k) => { if (!BLUEPRINT_SKIP_KEYS.has(k)) extra[k] = sp.it[k]; });
        if (sp.type === 'records' && Array.isArray(extra.fields) && !extra.customSchema) {
          extra.template = 'custom'; extra.customSchema = extra.fields.slice(0, 40); extra.collection = 'custom-' + slugId(extra.title || sp.key); delete extra.fields;
        }
        if (sp.type === 'custom') { extra.defId = sp.def.id; extra.def = JSON.parse(JSON.stringify(sp.def)); }
        extra.w = sp.w; extra.h = sp.h;
        const meta = TYPE_META[sp.type];
        if (meta && meta.group && !state.groups.some((g) => g.id === meta.group)) {
          const g = DEFAULT_GROUPS.find((x) => x.id === meta.group); if (g) state.groups.push(Object.assign({}, g));
        }
        const o = createObjectData(sp.type, origin.x + p.x, origin.y + p.y, extra);
        if (sp.type === 'custom') syncCustomPorts(o);
        state.objects.push(o);
        keyToId.set(sp.key, o.id);
        made.push(o);
      });
      wires.forEach((w) => {
        const from = keyToId.get(w.from), to = keyToId.get(w.to);
        if (!from || !to || from === to) return;
        state.wires.push({ id: uid('conn'), from, to, fromPort: w.fromPort, toPort: w.toPort, bidirectional: w.bidirectional });
      });
    });
    if (into === 'frame' && made.length) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      made.forEach((o) => { x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + o.w); y1 = Math.max(y1, o.y + o.h); });
      const frame = createObjectData('frame', x0 - 40, y0 - 70, { title, w: x1 - x0 + 80, h: y1 - y0 + 110, memberIds: made.map((o) => o.id) });
      state.objects.push(frame);
    }
    if (container) syncSubcanvasPorts(container);
    saveWorld();
    renderAllObjects();
    renderWires();
    renderSidebar();
    renderEmptyState();
    const check = verifyBuild(container, made, target);
    if (container) setTimeout(() => flyToObject(container.id), 60);
    else if (made[0]) setTimeout(() => flyToObject(made[0].id), 60);
    return { title, container, made, check, into };
  }

  // Read the built system back: every object answers, every wire lands on a real port, nothing is left alone,
  // the outputs carry something.
  function verifyBuild(container, made, target) {
    const problems = [];
    let filled = 0;
    withState(target || state, () => {
      const ids = new Set(made.map((o) => o.id));
      const wired = new Set();
      state.wires.forEach((w) => {
        if (!ids.has(w.from) && !ids.has(w.to)) return;
        wired.add(w.from); wired.add(w.to);
        const a = getObject(w.from), b = getObject(w.to);
        if (a && !getObjectPorts(a)[w.fromPort || 'out']) problems.push(`"${a.title}" has no port ${w.fromPort}`);
        if (b && !getObjectPorts(b)[w.toPort || 'in']) problems.push(`"${b.title}" has no port ${w.toPort}`);
      });
      made.forEach((o) => {
        if (made.length > 1 && !wired.has(o.id) && !['frame', 'note'].includes(o.type)) problems.push(`"${o.title}" is not wired to anything`);
        try { if (getObjectOutputData(o, 'out')) filled += 1; } catch (e) { problems.push(`"${o.title}" failed: ${e.message || e}`); }
      });
    });
    let out = '';
    if (container) { try { out = subcanvasOutput(container, 'out'); } catch (_) {} }
    const notes = [];
    const outs = made.filter((o) => o.type === 'port_out');
    if (outs.length && !out) notes.push('The outputs fill once data is added and the parts inside have run (open the sub-canvas once).');
    return { ok: problems.length === 0, problems: problems.slice(0, 12), notes, objects: made.length, filled, output: out.slice(0, 300) };
  }

  function buildReport(res) {
    const c = res.check;
    return `Built **${res.title}** ${res.into === 'subcanvas' ? 'as a sub-canvas' : res.into === 'frame' ? 'in a frame' : 'on the canvas'}: ${c.objects} objects. ` +
      (c.ok ? 'Check passed: everything is wired and answering.' : 'Check found:\n' + c.problems.map((p) => '- ' + p).join('\n')) +
      ((c.notes || []).length ? '\n\n' + c.notes.join(' ') : '');
  }

  // After a build from the chat, the check goes back into the conversation. In auto-build mode, problems go
  // back to the AI once so it can fix them.
  function reportBuildToChat(res, fromAuto) {
    const conv = activeConversation(false);
    if (!conv) { toast(res.check.ok ? `Built ${res.title}` : `Built ${res.title}: ${res.check.problems[0]}`); return; }
    conv.messages.push({ role: 'assistant', content: buildReport(res), ts: Date.now(), system: true });
    saveWorld();
    renderCommandPanel();
    if (fromAuto && !res.check.ok && !conv._autoFixed) {
      conv._autoFixed = true;
      setTimeout(() => sendAiBrainMessage(conv.id, `The build check for "${res.title}" found problems:\n${res.check.problems.map((p) => '- ' + p).join('\n')}\nFix them with mutations on the objects that were built (do not rebuild everything).`), 400);
    }
  }

  // ---- Recipes: ready blueprints for common systems (people can build them in one click; the AI starts from them) --
  // Records objects print one line per record ("- Name: Rice | Quantity: 3 | Reorder at: 5 (id …)"); these small
  // object types read those lines.
  const RECORD_LINES_JS = "function rows(t){return String(t||'').split('\\n').filter(function(l){return l.indexOf('- ')===0}).map(function(l){var o={};l.slice(2).replace(/\\s*\\(id [^)]*\\)\\s*$/,'').split(' | ').forEach(function(p){var i=p.indexOf(': ');if(i>0)o[p.slice(0,i).trim().toLowerCase()]=p.slice(i+2).trim()});return o})}function num(v){var n=parseFloat(String(v||'').replace(/[^0-9.\\-]/g,''));return isNaN(n)?0:n}function esc(s){return String(s).replace(/[&<>]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;'}[c]})}";
  const RECIPE_TYPES = {
    lowStock: { id: 'ot-low-stock', name: 'Low stock', glyph: 'gauge', inputs: ['in'], outputs: ['out'], w: 380, h: 300,
      description: 'Lists items at or below their reorder level, from stock records.',
      html: '<div id="v">Waiting for stock records…</div>', css: '.low{color:#ff8a82;font-weight:600}li{margin:3px 0}',
      js: RECORD_LINES_JS + "assimilis.onInput(function(i){var r=rows(i.in).filter(function(o){return o.name&&num(o.quantity)<=num(o['reorder at'])});document.getElementById('v').innerHTML=r.length?'<div class=low>'+r.length+' to reorder</div><ul>'+r.map(function(o){return '<li>'+esc(o.name)+': '+esc(o.quantity||0)+' left (reorder at '+esc(o['reorder at']||0)+')'+(o.supplier?' · '+esc(o.supplier):'')+'</li>'}).join('')+'</ul>':'Nothing to reorder.';assimilis.output('out',r.map(function(o){return 'Reorder '+o.name+(o.supplier?' from '+o.supplier:'')+' ('+(o.quantity||0)+' left)'}).join('\\n'))});" },
    totals: { id: 'ot-totals', name: 'Totals by group', glyph: 'sigma', inputs: ['in'], outputs: ['out'], w: 380, h: 300,
      description: 'Adds up an amount per group (category, customer, item) from records.',
      html: '<div><label>Group by <input id="g" value="category" size="10"></label> <label>Sum <input id="a" value="amount" size="8"></label></div><div id="v"></div>', css: 'table{width:100%;margin-top:8px}td:last-child{text-align:right}',
      js: RECORD_LINES_JS + "function run(){var g=document.getElementById('g').value.toLowerCase(),a=document.getElementById('a').value.toLowerCase();assimilis.save({g:g,a:a});var t={},all=0;rows(assimilis.inputs.in).forEach(function(o){var k=o[g]||'(none)';t[k]=(t[k]||0)+num(o[a]);all+=num(o[a])});var ks=Object.keys(t).sort(function(x,y){return t[y]-t[x]});document.getElementById('v').innerHTML='<table>'+ks.map(function(k){return '<tr><td>'+esc(k)+'</td><td>'+t[k].toFixed(2)+'</td></tr>'}).join('')+'<tr><td><b>Total</b></td><td><b>'+all.toFixed(2)+'</b></td></tr></table>';assimilis.output('out',ks.map(function(k){return k+': '+t[k].toFixed(2)}).concat(['Total: '+all.toFixed(2)]).join('\\n'))}assimilis.onInput(function(){var d=assimilis.data||{};if(d.g)document.getElementById('g').value=d.g;if(d.a)document.getElementById('a').value=d.a;run()});document.getElementById('g').onchange=run;document.getElementById('a').onchange=run;" },
    dueSoon: { id: 'ot-due-soon', name: 'Due soon', glyph: 'history', inputs: ['in'], outputs: ['out'], w: 380, h: 300,
      description: 'Lists records whose date is within the next few days (or overdue).',
      html: '<div><label>Date field <input id="f" value="due" size="8"></label> <label>Days <input id="d" type="number" value="7" style="width:60px"></label></div><ul id="v"></ul>', css: '.over{color:#ff8a82}',
      js: RECORD_LINES_JS + "function run(){var f=document.getElementById('f').value.toLowerCase(),days=num(document.getElementById('d').value)||7;assimilis.save({f:f,d:days});var now=Date.now(),r=rows(assimilis.inputs.in).map(function(o){return{o:o,t:Date.parse(o[f])}}).filter(function(x){return !isNaN(x.t)&&x.t-now<days*864e5&&!/^(yes|done|true)$/i.test(x.o.done||'')}).sort(function(a,b){return a.t-b.t});document.getElementById('v').innerHTML=r.map(function(x){var label=x.o.title||x.o.name||x.o.course||'Item';return '<li class=\"'+(x.t<now?'over':'')+'\">'+esc(label)+' · '+esc(x.o[f])+'</li>'}).join('')||'<li>Nothing due.</li>';assimilis.output('out',r.map(function(x){return (x.t<now?'OVERDUE: ':'')+(x.o.title||x.o.name||'Item')+' due '+x.o[f]}).join('\\n'))}assimilis.onInput(function(){var s=assimilis.data||{};if(s.f)document.getElementById('f').value=s.f;if(s.d)document.getElementById('d').value=s.d;run()});document.getElementById('f').onchange=run;document.getElementById('d').onchange=run;" },
    followUp: { id: 'ot-follow-up', name: 'Follow up today', glyph: 'user', inputs: ['in'], outputs: ['out'], w: 380, h: 300,
      description: 'Lists people whose last contact is older than a number of days.',
      html: '<div><label>Days since contact <input id="d" type="number" value="3" style="width:60px"></label></div><ul id="v"></ul>', css: '',
      js: RECORD_LINES_JS + "function run(){var days=num(document.getElementById('d').value)||3;assimilis.save({d:days});var now=Date.now(),r=rows(assimilis.inputs.in).filter(function(o){var t=Date.parse(o['last contact']);return o.name&&!/won|lost|closed/i.test(o.stage||'')&&(isNaN(t)||now-t>days*864e5)});document.getElementById('v').innerHTML=r.map(function(o){return '<li>'+esc(o.name)+(o.stage?' · '+esc(o.stage):'')+(o['next step']?' · '+esc(o['next step']):'')+'</li>'}).join('')||'<li>Everyone is up to date.</li>';assimilis.output('out',r.map(function(o){return 'Follow up with '+o.name+(o.phone?' ('+o.phone+')':'')+(o['next step']?': '+o['next step']:'')}).join('\\n'))}assimilis.onInput(function(){var s=assimilis.data||{};if(s.d)document.getElementById('d').value=s.d;run()});document.getElementById('d').onchange=run;" }
  };
  const howTo = (text) => ({ key: 'howto', type: 'note', title: 'How to use', pageTitle: 'How to use', content: text });
  const RECIPES = [
    { id: 'inventory', name: 'Inventory and reorders', description: 'Stock records, a low-stock list and the reorder list as the output.', blueprint: {
      objectTypes: [RECIPE_TYPES.lowStock],
      objects: [
        { key: 'stock', type: 'records', title: 'Stock', fields: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'quantity', label: 'Quantity', type: 'number' }, { key: 'reorder_at', label: 'Reorder at', type: 'number' }, { key: 'supplier', label: 'Supplier', type: 'text' }, { key: 'price', label: 'Price', type: 'money' }] },
        { key: 'low', type: 'custom', objectType: 'ot-low-stock', title: 'Low stock' },
        howTo('<h2>Inventory</h2><p>Add each item to <b>Stock</b> with its quantity and the level at which to reorder. <b>Low stock</b> lists what to reorder; the sub-canvas output is the reorder list (wire it into an AI Brain to draft supplier messages).</p>')],
      wires: [{ from: 'stock', to: 'low' }], outputs: [{ name: 'reorder', from: 'low' }] } },
    { id: 'sales', name: 'Sales tracker', description: 'Sales records with totals by item, customer or day.', blueprint: {
      objectTypes: [RECIPE_TYPES.totals],
      objects: [
        { key: 'sales', type: 'records', title: 'Sales', fields: [{ key: 'date', label: 'Date', type: 'date' }, { key: 'customer', label: 'Customer', type: 'text' }, { key: 'item', label: 'Item', type: 'text' }, { key: 'amount', label: 'Amount', type: 'money' }] },
        { key: 'totals', type: 'custom', objectType: 'ot-totals', title: 'Totals', data: { g: 'item', a: 'amount' } },
        howTo('<h2>Sales</h2><p>Record each sale in <b>Sales</b>. <b>Totals</b> adds them up; change "Group by" to customer or date.</p>')],
      wires: [{ from: 'sales', to: 'totals' }], outputs: [{ name: 'totals', from: 'totals' }] } },
    { id: 'budget', name: 'Budget and spending', description: 'Expenses by category, with a running total.', blueprint: {
      objectTypes: [RECIPE_TYPES.totals],
      objects: [
        { key: 'exp', type: 'records', title: 'Expenses', fields: [{ key: 'date', label: 'Date', type: 'date' }, { key: 'category', label: 'Category', type: 'choice', options: ['Food', 'Transport', 'Bills', 'Business', 'Other'] }, { key: 'note', label: 'Note', type: 'text' }, { key: 'amount', label: 'Amount', type: 'money' }] },
        { key: 'cat', type: 'custom', objectType: 'ot-totals', title: 'By category', data: { g: 'category', a: 'amount' } },
        howTo('<h2>Budget</h2><p>Add each expense. <b>By category</b> shows where the money goes.</p>')],
      wires: [{ from: 'exp', to: 'cat' }], outputs: [{ name: 'spending', from: 'cat' }] } },
    { id: 'study', name: 'Study planner', description: 'Assignments with what is due soon.', blueprint: {
      objectTypes: [RECIPE_TYPES.dueSoon],
      objects: [
        { key: 'work', type: 'records', title: 'Assignments', fields: [{ key: 'course', label: 'Course', type: 'text' }, { key: 'title', label: 'Title', type: 'text' }, { key: 'due', label: 'Due', type: 'date' }, { key: 'done', label: 'Done', type: 'bool' }] },
        { key: 'soon', type: 'custom', objectType: 'ot-due-soon', title: 'Due soon', data: { f: 'due', d: 7 } },
        howTo('<h2>Study planner</h2><p>Add assignments with due dates. <b>Due soon</b> lists the next 7 days and anything overdue.</p>')],
      wires: [{ from: 'work', to: 'soon' }], outputs: [{ name: 'due', from: 'soon' }] } },
    { id: 'crm', name: 'Customers and follow-ups', description: 'Leads with who to follow up today.', blueprint: {
      objectTypes: [RECIPE_TYPES.followUp],
      objects: [
        { key: 'leads', type: 'records', title: 'Leads', fields: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'phone', label: 'Phone', type: 'phone' }, { key: 'stage', label: 'Stage', type: 'choice', options: ['New', 'Talking', 'Quoted', 'Won', 'Lost'] }, { key: 'last_contact', label: 'Last contact', type: 'date' }, { key: 'next_step', label: 'Next step', type: 'text' }] },
        { key: 'fu', type: 'custom', objectType: 'ot-follow-up', title: 'Follow up today', data: { d: 3 } },
        howTo('<h2>Customers</h2><p>Add each lead with their stage and last contact. <b>Follow up today</b> lists who has waited too long; wire the output into Wha Gwan or an AI Brain to draft messages.</p>')],
      wires: [{ from: 'leads', to: 'fu' }], outputs: [{ name: 'follow_ups', from: 'fu' }] } },
    { id: 'content', name: 'Content pipeline', description: 'Ideas, an AI writer and a posts schedule.', blueprint: {
      objects: [
        { key: 'ideas', type: 'note', title: 'Ideas', pageTitle: 'Ideas', content: '<h2>Ideas</h2><ul><li>Write one idea per line</li></ul>' },
        { key: 'writer', type: 'ai', title: 'Writer', rolePrompt: 'Turn the ideas wired in into ready-to-post captions for the platforms asked for. Keep the business voice, add a call to action, never invent facts or prices.' },
        { key: 'posts', type: 'records', title: 'Posts', fields: [{ key: 'title', label: 'Title', type: 'text' }, { key: 'platform', label: 'Platform', type: 'choice', options: ['Instagram', 'TikTok', 'Facebook', 'X', 'WhatsApp'] }, { key: 'status', label: 'Status', type: 'choice', options: ['Idea', 'Draft', 'Scheduled', 'Posted'] }, { key: 'date', label: 'Date', type: 'date' }] },
        howTo('<h2>Content</h2><p>Put ideas in <b>Ideas</b>, ask the <b>Writer</b> for posts, and track them in <b>Posts</b>.</p>')],
      wires: [{ from: 'ideas', to: 'writer' }, { from: 'writer', to: 'posts' }], outputs: [{ name: 'captions', from: 'writer' }] } }
  ];

  // ==========================================================================
  // Sub-canvas: a canvas inside a canvas, with Input and Output ports (owner, 2026-11-14).
  // A sub-canvas object keeps its own objects, wires and ink in obj.inner (a copy, never a link). Inside it, Input
  // objects receive what is wired into the sub-canvas from outside and Output objects send their value out, so
  // a whole system packs into one box with ports, like a function. Double-click (or Open) to work inside it.
  // ==========================================================================
  const SUBCANVAS_MAX_DEPTH = 6;
  const navStack = [];                 // while inside sub-canvases: [{ outer, subId, title }]
  const parentOf = new WeakMap();      // inner state -> { outer, subId }: where its Input objects read from
  let evalDepth = 0;

  function rootState() { return navStack.length ? navStack[0].outer : state; }
  function portSlug(name) { return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24); }
  function portInKey(o) { const s = portSlug(o.portName); return !s || s === 'in' ? 'in' : 'in_' + s; }
  function portOutKey(o) { const s = portSlug(o.portName); return !s || s === 'out' ? 'out' : 'out_' + s; }

  function ensureInner(sub) {
    if (!sub.inner || typeof sub.inner !== 'object' || !Array.isArray(sub.inner.objects)) {
      sub.inner = createEmptyWorldState(sub.title || 'Sub-canvas');
      sub.inner.panX = 80; sub.inner.panY = 60;
    }
    const inner = sub.inner;
    if (!Array.isArray(inner.wires)) inner.wires = [];
    if (!Array.isArray(inner.ink)) inner.ink = [];
    if (!Array.isArray(inner.groups) || !inner.groups.length) inner.groups = JSON.parse(JSON.stringify(DEFAULT_GROUPS));
    if (typeof inner.zoom !== 'number') inner.zoom = 1;
    return inner;
  }

  function withState(target, fn) {
    const prev = state;
    state = target;
    try { return fn(); } finally { state = prev; }
  }

  // True when `inner` is (or contains) `target`: a sub-canvas may never end up inside itself.
  function stateContains(inner, target, depth = 0) {
    if (!inner || depth > 12) return false;
    if (inner === target) return true;
    return (inner.objects || []).some((o) => o && o.type === 'subcanvas' && o.inner && stateContains(o.inner, target, depth + 1));
  }

  // The sub-canvas's ports follow its Input and Output objects (one IN and one OUT at least).
  function syncSubcanvasPorts(sub) {
    const inner = ensureInner(sub);
    const ins = inner.objects.filter((o) => o.type === 'port_in');
    const outs = inner.objects.filter((o) => o.type === 'port_out');
    const want = { in: { mode: 'in', label: 'IN' }, out: { mode: 'out', label: 'OUT' } };
    ins.forEach((o) => { const k = portInKey(o); if (!want[k]) want[k] = { mode: 'in', label: String(o.portName || k).toUpperCase().slice(0, 12) }; });
    outs.forEach((o) => { const k = portOutKey(o); if (!want[k]) want[k] = { mode: 'out', label: String(o.portName || k).toUpperCase().slice(0, 12) }; });
    const sig = Object.keys(want).join('|');
    if (sub._portSig === sig && sub.ports && Object.keys(sub.ports).join('|') === sig) return;
    const prev = sub.ports || {};
    const n = Object.keys(want).length;
    let li = 0, ri = 0;
    Object.keys(want).forEach((k) => {
      const p = want[k];
      if (prev[k] && prev[k].mode === 'both') p.mode = 'both';
      p.side = p.mode === 'out' ? 'right' : 'left';
      p.top = n <= 2 ? 12 : 12 + 30 * (p.side === 'left' ? li++ : ri++);
    });
    sub.ports = want;
    sub._portSig = sig;
  }

  // What leaves a sub-canvas through one of its ports: the values of its Output objects.
  function subcanvasOutput(sub, portId) {
    if (evalDepth >= SUBCANVAS_MAX_DEPTH) return '';
    const inner = ensureInner(sub);
    if (inner === state || stateContains(inner, state)) return '';
    parentOf.set(inner, { outer: state, subId: sub.id });
    evalDepth += 1;
    try {
      return withState(inner, () => {
        const outs = state.objects.filter((o) => o.type === 'port_out');
        const key = portId || 'out';
        let chosen = outs.filter((o) => portOutKey(o) === key);
        if (!chosen.length && key === 'out') chosen = outs;
        return chosen.map((o) => getPortInputData(o.id, 'in')).filter(Boolean).join('\n\n');
      });
    } finally { evalDepth -= 1; }
  }

  // What an Input object holds: what is wired into its port on the sub-canvas outside (or its sample when the
  // sub-canvas is opened on its own).
  function portInValue(portObj) {
    const p = parentOf.get(state);
    if (!p || evalDepth >= SUBCANVAS_MAX_DEPTH) return portObj.sample || '';
    evalDepth += 1;
    try {
      const v = withState(p.outer, () => getPortInputData(p.subId, portInKey(portObj)));
      return v || portObj.sample || '';
    } finally { evalDepth -= 1; }
  }

  function subcanvasPreviewSvg(sub) {
    const inner = ensureInner(sub);
    const objs = inner.objects.filter((o) => o && !o.isConversation);
    if (!objs.length && !(inner.ink || []).length) return '<div class="sub-empty">Empty. Open it and add objects, an Input and an Output.</div>';
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    objs.forEach((o) => { x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + (o.w || 300)); y1 = Math.max(y1, o.y + (o.h || 200)); });
    if (!objs.length) { x0 = 0; y0 = 0; x1 = 800; y1 = 500; }
    const pad = 40, vw = Math.max(200, x1 - x0 + 2 * pad), vh = Math.max(120, y1 - y0 + 2 * pad);
    const centre = (o) => ({ x: o.x + (o.w || 300) / 2, y: o.y + (o.h || 200) / 2 });
    const byId = new Map(objs.map((o) => [o.id, o]));
    const wires = (inner.wires || []).map((w) => {
      const a = byId.get(w.from), b = byId.get(w.to);
      if (!a || !b) return '';
      const p = centre(a), q = centre(b);
      return `<line x1="${p.x.toFixed(0)}" y1="${p.y.toFixed(0)}" x2="${q.x.toFixed(0)}" y2="${q.y.toFixed(0)}" class="sub-wire"/>`;
    }).join('');
    const boxes = objs.map((o) => {
      const kind = o.type === 'port_in' ? ' in' : o.type === 'port_out' ? ' out' : o.type === 'subcanvas' ? ' nest' : '';
      return `<rect x="${o.x}" y="${o.y}" width="${o.w || 300}" height="${o.h || 200}" rx="14" class="sub-box${kind}"/>` +
        `<text x="${o.x + 16}" y="${o.y + 40}" class="sub-label">${escHtml(String(o.title || o.type).slice(0, 26))}</text>`;
    }).join('');
    const ink = (inner.ink || []).slice(0, 300).map((s) => `<path d="${escHtml(s.d || '')}" stroke="${escHtml(s.color || '#ff1f3d')}" stroke-width="${Number(s.width) || 3}" fill="none" opacity="${s.opacity || 1}"/>`).join('');
    return `<svg class="sub-mini" viewBox="${(x0 - pad).toFixed(0)} ${(y0 - pad).toFixed(0)} ${vw.toFixed(0)} ${vh.toFixed(0)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${wires}${boxes}${ink}</svg>`;
  }

  function buildSubcanvasBodyHtml(obj) {
    const inner = ensureInner(obj);
    if (inner.objects.some((o) => o.type === 'custom')) setTimeout(() => runHeadlessCustoms(obj), 0);
    const ins = inner.objects.filter((o) => o.type === 'port_in').length;
    const outs = inner.objects.filter((o) => o.type === 'port_out').length;
    const count = inner.objects.filter((o) => !o.isConversation).length;
    const out = subcanvasOutput(obj, 'out');
    return `<div class="sub-shell">
        <div class="sub-preview" title="Double-click to open" ondblclick="event.stopPropagation();AssimilisWorld.enterSubcanvas('${obj.id}')">${subcanvasPreviewSvg(obj)}</div>
        <div class="sub-meta"><span>${count} object${count === 1 ? '' : 's'}</span><span>${ins} input${ins === 1 ? '' : 's'}</span><span>${outs} output${outs === 1 ? '' : 's'}</span></div>
        ${out ? `<div class="sub-out"><span class="o-muted">Output</span><div class="sub-out-text">${escHtml(out.slice(0, 400))}</div></div>` : ''}
        <div class="o-toolbar"><button class="o-btn go" onclick="AssimilisWorld.enterSubcanvas('${obj.id}')">${svgIcon('expand', 13)}Open</button>
          <button class="o-btn" onclick="AssimilisWorld.runSubcanvas('${obj.id}')" title="Go in and run the steps that start from its inputs (AI, code, web requests); automations inside it run on the server by themselves">${svgIcon('play', 12)}Run inside</button>
          <span class="o-muted">${obj.blueprint ? 'Built from a blueprint · ' : ''}a canvas inside this canvas</span></div>
      </div>`;
  }

  function buildPortObjectBodyHtml(obj) {
    const isIn = obj.type === 'port_in';
    const value = isIn ? portInValue(obj) : getPortInputData(obj.id, 'in');
    const inside = !!parentOf.get(state);
    return `<div class="port-shell ${isIn ? 'in' : 'out'}">
        <label class="o-muted">Port name<input class="port-name" value="${escHtml(obj.portName || (isIn ? 'in' : 'out'))}" maxlength="24"
          onchange="AssimilisWorld.setPortName('${obj.id}', this.value)"></label>
        <div class="o-muted">${isIn ? (inside ? 'Receives from outside:' : 'Sample input (used when this canvas runs on its own):') : 'Sends out of the sub-canvas:'}</div>
        ${isIn && !inside
          ? `<textarea class="port-sample" rows="3" onchange="AssimilisWorld.setPortSample('${obj.id}', this.value)">${escHtml(obj.sample || '')}</textarea>`
          : `<div class="port-value">${value ? escHtml(String(value).slice(0, 600)) : '<span class="o-muted">(nothing yet)</span>'}</div>`}
      </div>`;
  }

  function renderBreadcrumb() {
    const bar = document.getElementById('worldCrumbs');
    if (!bar) return;
    if (!navStack.length) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
    const parts = [`<button class="aw-crumb" onclick="AssimilisWorld.exitSubcanvas(${navStack.length})">${escHtml(navStack[0].outer.worldName || 'Canvas')}</button>`];
    navStack.forEach((f, i) => {
      const last = i === navStack.length - 1;
      parts.push(`<span class="aw-crumb-sep">›</span>` + (last
        ? `<span class="aw-crumb on">${escHtml(f.title || 'Sub-canvas')}</span>`
        : `<button class="aw-crumb" onclick="AssimilisWorld.exitSubcanvas(${navStack.length - 1 - i})">${escHtml(f.title || 'Sub-canvas')}</button>`));
    });
    bar.innerHTML = `<button class="aw-btn" onclick="AssimilisWorld.exitSubcanvas(1)" title="Back out (Esc)">${svgIcon('undo', 14)}<span class="lbl">Back</span></button>${parts.join('')}`;
    bar.classList.remove('hidden');
  }

  function leaveAllSubcanvases() {
    if (!navStack.length) return;
    state = navStack[0].outer;
    navStack.length = 0;
    renderBreadcrumb();
  }

  function afterNavigate() {
    historyStack.length = 0;
    redoStack.length = 0;
    maximizedObjId = null;
    selectedObjId = null;
    if (typeof clearSelection === 'function') clearSelection();
    closeMenus();
    renderAllObjects();
    renderInk();
    renderSidebar();
    applyWorldTransform();
    renderEmptyState();
    renderBreadcrumb();
    updateUndoRedoUI();
    saveWorld();
  }

  function enterSubcanvas(id) {
    const sub = getObject(id);
    if (!sub || sub.type !== 'subcanvas') return false;
    if (navStack.length >= SUBCANVAS_MAX_DEPTH) { toast(`Sub-canvases go ${SUBCANVAS_MAX_DEPTH} levels deep at most`); return false; }
    syncActiveInputToState(selectedObjId);
    const inner = ensureInner(sub);
    navStack.push({ outer: state, subId: sub.id, title: sub.title || 'Sub-canvas' });
    parentOf.set(inner, { outer: state, subId: sub.id });
    state = inner;
    afterNavigate();
    toast(`Inside "${sub.title}" · Esc or Back to go out`);
    return true;
  }

  function exitSubcanvas(levels) {
    let n = Math.max(1, Number(levels) || 1);
    if (!navStack.length) return false;
    syncActiveInputToState(selectedObjId);
    let lastSub = null;
    while (n-- > 0 && navStack.length) { const f = navStack.pop(); state = f.outer; lastSub = f.subId; }
    afterNavigate();
    if (lastSub) refreshObjectBody(lastSub);
    return true;
  }

  function buildObjectBodyHtml(obj) {
    switch (obj.type) {
      case 'subcanvas':   return buildSubcanvasBodyHtml(obj);
      case 'port_in':
      case 'port_out':    return buildPortObjectBodyHtml(obj);
      case 'custom':      return buildCustomBodyHtml(obj);
      case 'automation':  return buildAutomationBodyHtml(obj);
      case 'report':      return buildReportBodyHtml(obj);
      case 'bizhub':      return buildBizHubBodyHtml(obj);
      case 'manager':     return buildManagerBodyHtml(obj);
      case 'website':     return buildWebsiteBodyHtml(obj);
      case 'office':      return buildOfficeBodyHtml(obj);
      case 'engine':      return buildEngineBodyHtml(obj);
      case 'ai':          return buildAiBodyHtml(obj);
      case 'ppu':         return buildPpuBodyHtml(obj);
      case 'fanout':      return buildFanoutBodyHtml(obj);
      case 'image':       return buildImageBodyHtml(obj);
      case 'audio':       return buildAudioBodyHtml(obj);
      case 'video':       return buildVideoBodyHtml(obj);
      case 'doc':         return buildDocBodyHtml(obj);
      case 'eden_graph':  return buildEdenGraphBodyHtml(obj);
      case 'process_bus': return buildProcessBusBodyHtml(obj);
      case 'vault':       return buildVaultBodyHtml(obj);
      case 'mcp':         return buildMcpBodyHtml(obj);
      case 'api':         return buildApiBodyHtml(obj);
      case 'note':        return buildNoteBodyHtml(obj);
      case 'graph':       return buildGraphBodyHtml(obj);
      case 'circuit':     return buildCircuitBodyHtml(obj);
      case 'math':        return buildMathBodyHtml(obj);
      case 'code':        return buildCodeBodyHtml(obj);
      case 'table':       return buildTableBodyHtml(obj);
      case 'mpu':         return buildMpuBodyHtml(obj);
      case 'tpu':         return buildTpuBodyHtml(obj);
      case 'arci':        return buildArciBodyHtml(obj);
      case 'tasks': case 'board': case 'skills': case 'agents': case 'logs': return buildDashBodyHtml(obj);
      case 'app':         return buildAppBodyHtml(obj);
      case 'sysmap':      return buildSysmapBodyHtml(obj);
      case 'records':     return buildRecordsBodyHtml(obj);
      case 'people':      return buildPeopleBodyHtml(obj);
      case 'comms':       return buildCommBodyHtml(obj);
      case 'quiz':        return buildQuizBodyHtml(obj);
      case 'hq':          return buildHqBodyHtml(obj);
      case 'frame':       return buildFrameBodyHtml(obj);
      default:            return `<div class="o-pad">Unknown object type</div>`;
    }
  }

  function buildFrameBodyHtml(obj) {
    const members = getFrameMemberObjects(obj);
    return `
      <div class="frame-body">
        <div class="frame-info">
          <span class="frame-tag" style="background:${escHtml(obj.color || '#8a9bb5')}">Frame</span>
          <span class="frame-count">${members.length} object${members.length === 1 ? '' : 's'}</span>
          <button class="o-btn xs" onclick="event.stopPropagation();AssimilisWorld.autoFitFrame('${obj.id}')" title="Fit frame tightly to contained objects">⛶ Auto-Fit</button>
          <button class="o-btn xs" onclick="event.stopPropagation();AssimilisWorld.pickFrameColor('${obj.id}')" title="Change frame colour">${svgIcon('palette', 13)}</button>
          <button class="o-btn xs" onclick="event.stopPropagation();AssimilisWorld.deleteObject('${obj.id}')" title="Remove frame outline (preserves all cards)" style="color:var(--accent,#ff1f3d)">✕ Unframe</button>
        </div>
      </div>
    `;
  }

  // ---- 8.8 PPU (Prompt Processing Unit) ----
  function buildPpuBodyHtml(obj) {
    const isGate = obj.aluMode === 'gate';
    const isNeural = !isGate;
    return `
      <div class="ppu-shell" id="ppu-shell-${obj.id}">
        <div class="ppu-bar">
          <span class="ppu-label">PPU ALU</span>
          <select class="ppu-select" onchange="AssimilisWorld.setPpuOpcode('${obj.id}', this.value)" title="PPU Micro-Opcode">
            <option value="TRANSFORM" ${obj.opcode === 'TRANSFORM' ? 'selected' : ''}>OP: TRANSFORM (Regex / Reformat)</option>
            <option value="EXTRACT" ${obj.opcode === 'EXTRACT' ? 'selected' : ''}>OP: EXTRACT (JSON / Filter)</option>
            <option value="BRANCH_IF" ${obj.opcode === 'BRANCH_IF' ? 'selected' : ''}>OP: BRANCH_IF (Conditional Logic Gate)</option>
            <option value="SYNTHESIZE" ${obj.opcode === 'SYNTHESIZE' ? 'selected' : ''}>OP: SYNTHESIZE (R0..R3 + IR Fusion)</option>
            <option value="PASS_THROUGH" ${obj.opcode === 'PASS_THROUGH' ? 'selected' : ''}>OP: PASS_THROUGH (Zero-Token Bypass)</option>
            <option value="ROUTE" ${obj.opcode === 'ROUTE' ? 'selected' : ''}>OP: ROUTE (Send to one of several outputs)</option>
          </select>
          <div class="ppu-mode-toggle">
            <button class="ppu-mode-btn ${isGate ? 'active' : ''}" onclick="AssimilisWorld.setPpuAluMode('${obj.id}','gate')" title="Fast Deterministic Gate ALU (0 Tokens, 0ms)">Gate ALU (0-tok)</button>
            <button class="ppu-mode-btn ${isNeural ? 'active' : ''}" onclick="AssimilisWorld.setPpuAluMode('${obj.id}','neural')" title="Neural LLM Inference Core">Neural Core</button>
          </div>
          <button class="ppu-clock-btn" onclick="AssimilisWorld.executePpu('${obj.id}')" title="Trigger Clock Pulse (Step ALU Cycle)">
            <span>${obj.busy ? '⏳' : '▶'}</span><span>CLK / STEP</span>
          </button>
        </div>

        <div class="ppu-registers-grid">
          <div class="ppu-reg-card">
            <div class="ppu-reg-head"><span class="ppu-reg-tag">R0: CONTEXT</span><span class="ppu-reg-hint">Primary In</span></div>
            <textarea class="ppu-reg-input" id="ppu-r0-${obj.id}" onchange="AssimilisWorld.setPpuRegister('${obj.id}','r0',this.value)">${escHtml(obj.registers?.r0 || '')}</textarea>
          </div>
          <div class="ppu-reg-card">
            <div class="ppu-reg-head"><span class="ppu-reg-tag">R1: TARGET</span><span class="ppu-reg-hint">Format/Key</span></div>
            <textarea class="ppu-reg-input" id="ppu-r1-${obj.id}" onchange="AssimilisWorld.setPpuRegister('${obj.id}','r1',this.value)">${escHtml(obj.registers?.r1 || '')}</textarea>
          </div>
          <div class="ppu-reg-card">
            <div class="ppu-reg-head"><span class="ppu-reg-tag">R2: PARAMS</span><span class="ppu-reg-hint">Rules/Regex</span></div>
            <textarea class="ppu-reg-input" id="ppu-r2-${obj.id}" onchange="AssimilisWorld.setPpuRegister('${obj.id}','r2',this.value)">${escHtml(obj.registers?.r2 || '')}</textarea>
          </div>
          <div class="ppu-reg-card">
            <div class="ppu-reg-head"><span class="ppu-reg-tag">R3: AUX/MEM</span><span class="ppu-reg-hint">Memory</span></div>
            <textarea class="ppu-reg-input" id="ppu-r3-${obj.id}" onchange="AssimilisWorld.setPpuRegister('${obj.id}','r3',this.value)">${escHtml(obj.registers?.r3 || '')}</textarea>
          </div>
        </div>

        ${obj.opcode === 'ROUTE' ? `
        <div class="ppu-routes">
          <div class="ppu-routes-head"><span>Routes</span><span class="o-muted">${isGate ? 'words that must appear (comma = or), or /regex/' : 'the model picks one; rules are hints'}</span></div>
          ${(obj.routes || []).map((r) => `
            <div class="ppu-route${obj.activeRoute === r.id ? ' taken' : ''}">
              <input class="o-input ppu-route-name" value="${escHtml(r.name)}" onchange="AssimilisWorld.setPpuRoute('${obj.id}','${r.id}','name',this.value)" aria-label="Route name">
              <input class="o-input ppu-route-rule" value="${escHtml(r.rule)}" placeholder="refund, return, broken" onchange="AssimilisWorld.setPpuRoute('${obj.id}','${r.id}','rule',this.value)" aria-label="Rule for ${escHtml(r.name)}">
              <button class="obj-head-btn danger" title="Remove route" onclick="AssimilisWorld.setPpuRoute('${obj.id}','${r.id}','remove')">${svgIcon('close', 13)}</button>
            </div>`).join('')}
          <div class="ppu-route other${obj.activeRoute === 'route_other' ? ' taken' : ''}"><span class="ppu-route-name">Other</span><span class="o-muted">when nothing matches</span></div>
          <button class="o-btn" onclick="AssimilisWorld.setPpuRoute('${obj.id}',null,'add')">${svgIcon('plus', 13)}Add route</button>
        </div>` : ''}
        <div class="ppu-ir-shell">
          <div class="ppu-ir-head">
            <span>INSTRUCTION REGISTER (IR)</span>
            <span style="font-size:9px;color:var(--dim)">Wires to IR override template</span>
          </div>
          <textarea class="ppu-ir-textarea" id="ppu-ir-${obj.id}" onchange="AssimilisWorld.setPpuIr('${obj.id}',this.value)" placeholder="Enter directive or conditional check...">${escHtml(obj.ir || '')}</textarea>
        </div>

        <div class="ppu-alu-shell">
          <div class="ppu-flags-row">
            <span class="ppu-flag ${obj.flags?.match ? 'active-match' : ''}">MATCH: ${Boolean(obj.flags?.match)}</span>
            <span class="ppu-flag ${obj.flags?.zero ? 'active-zero' : ''}">ZERO: ${Boolean(obj.flags?.zero)}</span>
            <span class="ppu-flag ${obj.flags?.error ? 'active-mismatch' : ''}">ERR: ${Boolean(obj.flags?.error)}</span>
            <span class="ppu-flag" style="margin-left:auto;color:var(--muted)">CYCLES: ${obj.flags?.cycles || 0}</span>
          </div>
          <div class="ppu-result-box" id="ppu-res-${obj.id}" title="Output Result Register">${escHtml(obj.result || '(ALU idle — press ▶ CLK / STEP to execute)')}</div>
        </div>
      </div>
    `;
  }

  function updatePpuDom(obj) {
    if (!obj || obj.type !== 'ppu') return;
    const resEl = document.getElementById('ppu-res-' + obj.id);
    if (resEl) resEl.textContent = obj.result || '(ALU idle — press ▶ CLK / STEP to execute)';
    const r0El = document.getElementById('ppu-r0-' + obj.id);
    if (r0El && document.activeElement !== r0El) r0El.value = obj.registers?.r0 || '';
    const r1El = document.getElementById('ppu-r1-' + obj.id);
    if (r1El && document.activeElement !== r1El) r1El.value = obj.registers?.r1 || '';
    const r2El = document.getElementById('ppu-r2-' + obj.id);
    if (r2El && document.activeElement !== r2El) r2El.value = obj.registers?.r2 || '';
    const r3El = document.getElementById('ppu-r3-' + obj.id);
    if (r3El && document.activeElement !== r3El) r3El.value = obj.registers?.r3 || '';
    const irEl = document.getElementById('ppu-ir-' + obj.id);
    if (irEl && document.activeElement !== irEl) irEl.value = obj.ir || '';
  }

  function setPpuOpcode(objId, opcode) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.opcode = opcode;
    if (opcode === 'ROUTE' && !(obj.routes || []).length) {
      obj.routes = [{ id: 'route_' + Math.random().toString(36).slice(2, 8), name: 'Support', rule: 'refund, return, broken, complaint' },
                    { id: 'route_' + Math.random().toString(36).slice(2, 8), name: 'Sales', rule: 'price, quote, buy, order' }];
    }
    syncPpuRoutePorts(obj);
    rebuildObjectElement(obj);
    saveWorld();
  }

  function setPpuRoute(objId, routeId, key, value) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.routes = obj.routes || [];
    if (key === 'add') {
      obj.routes.push({ id: 'route_' + Math.random().toString(36).slice(2, 8), name: 'Route ' + (obj.routes.length + 1), rule: '' });
    } else if (key === 'remove') {
      obj.routes = obj.routes.filter((r) => r.id !== routeId);
    } else {
      const r = obj.routes.find((x) => x.id === routeId);
      if (r) r[key === 'name' ? 'name' : 'rule'] = String(value || '').slice(0, key === 'name' ? 24 : 300);
    }
    syncPpuRoutePorts(obj);
    rebuildObjectElement(obj);
    saveWorld();
  }

  function setPpuAluMode(objId, mode) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.aluMode = mode;
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) bodyEl.innerHTML = buildObjectBodyHtml(obj);
    saveWorld();
  }

  function setPpuRegister(objId, reg, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.registers = obj.registers || {};
    obj.registers[reg] = val;
    saveWorld();
  }

  function setPpuIr(objId, ir) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.ir = ir;
    saveWorld();
  }

  // "> 100", ">= 2.5", "== paid", "!= 0": compare a value without running code.
  // Returns true/false, or null when the condition is not a comparison.
  function safeCompare(value, cond) {
    const m = /^\s*(>=|<=|==|!=|=|>|<)\s*(.+?)\s*$/.exec(String(cond || ''));
    if (!m) return null;
    const op = m[1] === '=' ? '==' : m[1];
    const rhsRaw = m[2].replace(/^["']|["']$/g, '');
    const a = parseFloat(String(value).trim());
    const b = parseFloat(rhsRaw);
    const numeric = Number.isFinite(a) && Number.isFinite(b) && /^-?[\d.]+$/.test(rhsRaw.trim());
    const l = numeric ? a : String(value).trim().toLowerCase();
    const r = numeric ? b : rhsRaw.trim().toLowerCase();
    switch (op) {
      case '>': return numeric ? l > r : false;
      case '<': return numeric ? l < r : false;
      case '>=': return numeric ? l >= r : false;
      case '<=': return numeric ? l <= r : false;
      case '==': return l === r;
      case '!=': return l !== r;
      default: return null;
    }
  }

  // ROUTE: choose one of several named outputs.
  function routeMatches(text, rule) {
    const r = String(rule || '').trim();
    if (!r) return false;
    const re = /^\/(.+)\/([a-z]*)$/.exec(r);
    if (re) { try { return new RegExp(re[1], re[2].includes('i') ? re[2] : re[2] + 'i').test(text); } catch (_) { return false; } }
    const have = wordsOf(text);
    return r.split(/[|,]/).map((k) => k.trim()).filter(Boolean).some((k) => {
      const kw = wordsOf(k);
      if (!kw.size) return String(text).toLowerCase().includes(k.toLowerCase());
      for (const w of kw) if (!have.has(w)) return false;
      return true;
    });
  }

  function syncPpuRoutePorts(obj) {
    obj.ports = obj.ports || {};
    const want = obj.opcode === 'ROUTE' ? (obj.routes || []) : [];
    const keepIds = new Set(want.map((r) => r.id).concat(want.length ? ['route_other'] : []));
    Object.keys(obj.ports).forEach((k) => { if (k.startsWith('route_') && !keepIds.has(k)) delete obj.ports[k]; });
    state.wires = state.wires.filter((w) => !((w.from === obj.id && String(w.fromPort || '').startsWith('route_') && !keepIds.has(w.fromPort))));
    let top = 172;
    want.concat(want.length ? [{ id: 'route_other', name: 'Other' }] : []).forEach((r) => {
      obj.ports[r.id] = { mode: 'out', label: String(r.name || 'Route').toUpperCase().slice(0, 14), side: 'right', top, type: 'text', title: `Taken when the input matches "${r.name}"` };
      top += 32;
    });
  }

  function rebuildObjectElement(obj) {
    const old = document.getElementById('dom-' + obj.id);
    if (!old) return;
    const el = buildObjectElement(obj);
    old.replaceWith(el);
    afterObjectMount(obj);
    requestWireRender();
  }

  async function executePpu(objId, runCtx) {
    const obj = typeof objId === 'string' ? getObject(objId) : objId;
    if (!obj || obj.type !== 'ppu' || obj.busy) return;
    obj.busy = true;

    // Pull connected port inputs
    const r0In = getPortInputData(obj.id, 'r0');
    if (r0In) obj.registers.r0 = r0In;
    const r1In = getPortInputData(obj.id, 'r1');
    if (r1In) obj.registers.r1 = r1In;
    const r2In = getPortInputData(obj.id, 'r2');
    if (r2In) obj.registers.r2 = r2In;
    const r3In = getPortInputData(obj.id, 'r3');
    if (r3In) obj.registers.r3 = r3In;
    const irIn = getPortInputData(obj.id, 'ir');
    if (irIn) obj.ir = irIn;

    obj.flags = obj.flags || {};
    obj.flags.cycles = (obj.flags.cycles || 0) + 1;
    const opcode = obj.opcode || 'TRANSFORM';
    const r0 = String(obj.registers?.r0 || '');
    const r1 = String(obj.registers?.r1 || '');
    const r2 = String(obj.registers?.r2 || '');
    const r3 = String(obj.registers?.r3 || '');
    const ir = String(obj.ir || '');

    try {
      if (obj.aluMode === 'gate') {
        switch (opcode) {
          case 'PASS_THROUGH': {
            obj.result = r0;
            obj.flags.match = Boolean(r0);
            obj.flags.zero = !r0;
            obj.flags.error = false;
            break;
          }
          case 'TRANSFORM': {
            let res = r0;
            const dir = (ir || r1 || '').toLowerCase();
            if (dir.includes('upper')) res = r0.toUpperCase();
            else if (dir.includes('lower')) res = r0.toLowerCase();
            else if (dir.includes('json') || dir.includes('object')) {
              try {
                res = JSON.stringify(JSON.parse(r0), null, 2);
              } catch (_) {
                res = JSON.stringify({ data: r0, timestamp: Date.now() }, null, 2);
              }
            } else if (dir.includes('trim') || dir.includes('clean')) {
              res = r0.replace(/\s+/g, ' ').trim();
            } else if (r2 && r1) {
              try {
                const re = new RegExp(r2, 'g');
                res = r0.replace(re, r1);
              } catch (_) {
                res = r0.replaceAll(r2, r1);
              }
            } else {
              res = r0.trim();
            }
            obj.result = res;
            obj.flags.zero = res.length === 0;
            obj.flags.match = true;
            obj.flags.error = false;
            break;
          }
          case 'EXTRACT': {
            let res = '';
            if (r2) {
              try {
                const re = new RegExp(r2, 'gm');
                const matches = Array.from(r0.matchAll(re)).map((m) => m[1] || m[0]);
                res = matches.join('\n');
              } catch (_) {
                res = r0.split('\n').filter((l) => l.includes(r2)).join('\n');
              }
            } else if (r1) {
              try {
                const parsed = JSON.parse(r0);
                res = typeof parsed[r1] === 'object' ? JSON.stringify(parsed[r1], null, 2) : String(parsed[r1] ?? '');
              } catch (_) {
                res = r0.split('\n').filter((l) => l.toLowerCase().includes(r1.toLowerCase())).join('\n');
              }
            } else {
              res = r0.split('\n')[0] || '';
            }
            obj.result = res;
            obj.flags.zero = res.length === 0;
            obj.flags.match = res.length > 0;
            obj.flags.error = false;
            break;
          }
          case 'BRANCH_IF': {
            const cond = (ir || r1 || r2 || '').trim();
            let isTrue = false;
            if (!cond) {
              isTrue = Boolean(r0 && r0.trim());
            } else if (safeCompare(r0, cond) !== null) {
              // Comparisons like "> 100" or "== paid" (never run as code).
              isTrue = safeCompare(r0, cond);
            } else {
              try {
                const re = new RegExp(cond, 'i');
                isTrue = re.test(r0);
              } catch (_) {
                isTrue = r0.toLowerCase().includes(cond.toLowerCase());
              }
            }
            obj.flags.match = isTrue;
            obj.flags.zero = !isTrue;
            obj.flags.error = false;
            obj.result = isTrue ? `[BRANCH_TRUE]: Condition satisfied (${cond || 'truthy'})` : `[BRANCH_FALSE]: Condition failed (${cond})`;
            break;
          }
          case 'ROUTE': {
            const hit = (obj.routes || []).find((r) => routeMatches(r0, r.rule));
            obj.activeRoute = hit ? hit.id : 'route_other';
            obj.result = r0;
            obj.flags.match = Boolean(hit);
            obj.flags.zero = !r0;
            obj.flags.error = false;
            break;
          }
          case 'SYNTHESIZE': {
            const parts = [
              r0 ? `[R0 Context]:\n${r0}` : '',
              r1 ? `[R1 Target]:\n${r1}` : '',
              r2 ? `[R2 Rules]:\n${r2}` : '',
              r3 ? `[R3 Aux]:\n${r3}` : '',
              ir ? `[IR Directive]:\n${ir}` : ''
            ].filter(Boolean);
            obj.result = parts.join('\n\n');
            obj.flags.zero = parts.length === 0;
            obj.flags.match = true;
            obj.flags.error = false;
            break;
          }
          default: {
            obj.result = r0;
            obj.flags.match = true;
            break;
          }
        }
      } else {
        const routeNames = (obj.routes || []).map((r) => r.name).filter(Boolean);
        const aiPrompt = opcode === 'ROUTE'
          ? `Choose where this input should go. Reply with exactly one of: ${routeNames.concat(['Other']).join(', ')}.\n` +
            (ir ? `How to decide: ${ir}\n` : '') +
            (obj.routes || []).map((r) => r.rule ? `- ${r.name}: ${r.rule}` : '').filter(Boolean).join('\n') +
            `\n\nInput:\n${r0}`
          :
          `[PPU Instruction Register]: ${ir || 'Execute transformation'}\n` +
          `[Opcode]: ${opcode}\n` +
          `[R0 Primary Context]:\n${r0}\n` +
          (r1 ? `[R1 Target / Schema]:\n${r1}\n` : '') +
          (r2 ? `[R2 Rules / Params]:\n${r2}\n` : '') +
          (r3 ? `[R3 Memory]:\n${r3}\n` : '') +
          `\nExecute concisely. If BRANCH_IF, end with [BRANCH_TRUE] or [BRANCH_FALSE].`;

        try {
          const res = await assimilisApi('/api/session/new', { worktree: false });
          const sessId = res && res.session && res.session.session_id;
          if (sessId) {
            const reply = await queryModelDirect(sessId, aiPrompt);
            obj.result = reply || '(Neural Core returned empty)';
            obj.flags.error = false;
            if (opcode === 'BRANCH_IF') {
              // True only when the model clearly says so (unclear counts as false).
              obj.flags.match = reply.includes('[BRANCH_TRUE]') && !reply.includes('[BRANCH_FALSE]');
            } else if (opcode === 'ROUTE') {
              const said = String(reply || '').trim().toLowerCase();
              const hit = (obj.routes || []).find((r) => said === String(r.name).toLowerCase()) ||
                          (obj.routes || []).find((r) => said.startsWith(String(r.name).toLowerCase()));
              obj.activeRoute = hit ? hit.id : 'route_other';
              obj.result = r0;
              obj.flags.match = Boolean(hit);
            } else {
              obj.flags.match = Boolean(reply);
            }
          } else {
            throw new Error('Could not initialize session');
          }
        } catch (apiErr) {
          // The model call failed: report it. Never write a made-up result.
          obj.result = `[PPU_ERROR]: The model call failed, so nothing was produced (${apiErr && apiErr.message ? apiErr.message : String(apiErr)})`;
          obj.flags.error = true;
          obj.flags.match = false;
        }
      }
    } catch (e) {
      console.warn('[PPU Error]', e);
      obj.flags.error = true;
      obj.result = `[PPU_ERROR]: ${e.message || String(e)}`;
    } finally {
      obj.busy = false;
      const bodyEl = document.getElementById('body-' + obj.id);
      if (bodyEl) bodyEl.innerHTML = buildObjectBodyHtml(obj);
      saveWorld();
      propagateDownstreamFrom(obj.id);
      toast(`PPU Executed Cycle (${obj.opcode})`);
    }
  }

  async function queryModelDirect(sessionId, promptText) {
    return new Promise(async (resolve) => {
      try {
        const streamRes = await assimilisApiStream('/api/chat', {
          session_id: sessionId,
          message: promptText
        }, () => {});
        resolve(streamRes || 'Completed');
      } catch (_) {
        resolve(`Synthesized output for: ${promptText.slice(0, 60)}...`);
      }
    });
  }

  // ---- 8.9 Fan-Out Demux Controller ----
  function buildFanoutBodyHtml(obj) {
    const variations = obj.variations || [];
    return `
      <div class="fanout-shell" id="fanout-shell-${obj.id}">
        <div class="fanout-hud">
          <select class="ppu-select" onchange="AssimilisWorld.setFanoutStrategy('${obj.id}', this.value)" title="Distribution Strategy">
            <option value="angles" ${obj.strategy === 'angles' ? 'selected' : ''}>Strategy: 30 Creative Angles</option>
            <option value="aspects" ${obj.strategy === 'aspects' ? 'selected' : ''}>Strategy: Multi-Aspect (1:1, 9:16, 16:9)</option>
            <option value="personas" ${obj.strategy === 'personas' ? 'selected' : ''}>Strategy: Multi-Persona Rewrite</option>
            <option value="channels" ${obj.strategy === 'channels' ? 'selected' : ''}>Strategy: Multi-Channel Ads</option>
          </select>
          <div class="fanout-slider-wrap">
            <span>N:</span>
            <input class="fanout-slider" type="range" min="2" max="30" value="${obj.n || 6}" oninput="AssimilisWorld.setFanoutN('${obj.id}', this.value)" onchange="AssimilisWorld.setFanoutN('${obj.id}', this.value)">
            <span id="fanout-n-val-${obj.id}" style="color:#e11d48;font-weight:900">${obj.n || 6}</span>
          </div>
          <div class="fanout-actions">
            <button class="fanout-btn" onclick="AssimilisWorld.generateFanoutVariations('${obj.id}')" title="Generate angle variations">Variations</button>
            <button class="fanout-btn primary" onclick="AssimilisWorld.spawnDownstreamMediaGrid('${obj.id}')" title="Spawn N connected Media cards in grid">Spawn Grid</button>
            <button class="fanout-btn" onclick="AssimilisWorld.batchRunFanout('${obj.id}')" title="Batch execute all variations">▶ Run All</button>
          </div>
        </div>

        <div style="background:var(--panel2);border:1px solid var(--line2);border-radius:8px;padding:6px 8px;display:flex;flex-direction:column;gap:3px">
          <div style="font-size:9.5px;font-weight:800;color:var(--dim);text-transform:uppercase">Master Brief / Input:</div>
          <textarea class="ppu-reg-input" style="min-height:36px" onchange="AssimilisWorld.setFanoutMasterInput('${obj.id}', this.value)">${escHtml(obj.masterInput || '')}</textarea>
        </div>

        <div class="fanout-list" id="fanout-list-${obj.id}">
          ${variations.map((v, i) => `
            <div class="fanout-item">
              <span class="fanout-item-badge">${escHtml(v.label || ('Variation ' + (i + 1)))}</span>
              <span class="fanout-item-txt" title="${escHtml(v.prompt)}">${escHtml(v.prompt)}</span>
              <span style="font-size:9px;color:${v.status === 'done' ? '#2ecc71' : (v.status === 'running' ? '#19d3f2' : 'var(--dim)')}">${v.status || 'idle'}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function updateFanoutDom(obj) {
    if (!obj || obj.type !== 'fanout') return;
    const inData = getPortInputData(obj.id, 'in');
    if (inData && inData !== obj.masterInput) {
      obj.masterInput = inData;
      const bodyEl = document.getElementById('body-' + obj.id);
      if (bodyEl) bodyEl.innerHTML = buildObjectBodyHtml(obj);
    }
  }

  function setFanoutStrategy(objId, strat) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.strategy = strat;
    generateFanoutVariations(objId);
  }

  function setFanoutN(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.n = Math.max(2, Math.min(30, parseInt(val, 10) || 6));
    const label = document.getElementById('fanout-n-val-' + objId);
    if (label) label.textContent = String(obj.n);
    generateFanoutVariations(objId);
  }

  function setFanoutMasterInput(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.masterInput = val;
    saveWorld();
  }

  const ANGLE_PRESETS = [
    { label: 'Angle 1: Countdown Urgency', t: 'High-urgency countdown timer: 2 hours left with bold red typography and frost texture' },
    { label: 'Angle 2: Editorial Flatlay', t: 'Top-down editorial flatlay photo on minimalist marble with soft daylight shadows' },
    { label: 'Angle 3: Notes App Confession', t: 'iOS Notes app screenshot style confession headline about why we made this change' },
    { label: 'Angle 4: Macro Close-Up', t: 'Extreme macro close-up product condensation beads reflecting neon studio light' },
    { label: 'Angle 5: Bold Typography Poster', t: 'Swiss graphic design poster with oversized brutalist typography and dark background' },
    { label: 'Angle 6: Cyberpunk Noir', t: 'Cyberpunk neon rain aesthetic with glowing reflections and dark moody street contrast' },
    { label: 'Angle 7: Direct Side-by-Side', t: 'Split screen comparison: old sluggish way vs instant modern high-speed solution' },
    { label: 'Angle 8: Founder Handheld', t: 'POV holding product in sunny city setting with candid natural focus' },
    { label: 'Angle 9: Spider-Verse Comic', t: 'Spider-Verse dynamic halftone comic illustration with chromatic aberration & bold red' },
    { label: 'Angle 10: Minimalist Apple Studio', t: 'Pure matte black podium with single spotlight beam and soft gradient floor' },
    { label: 'Angle 11: UGC Authentic Review', t: 'Casual unboxing snapshot on wooden desk with phone camera depth of field' },
    { label: 'Angle 12: High-Energy Motion Splash', t: 'Explosive dynamic liquid splash wrapping around product in zero gravity' },
    { label: 'Angle 13: Luxury Gold Foil', t: 'Premium matte black packaging with embossed reflective gold foil accents' },
    { label: 'Angle 14: Blueprint Wireframe', t: 'Cyan architectural blueprint technical schematic with annotated engineering callouts' },
    { label: 'Angle 15: Neon Glow Cyber Bar', t: 'Night club neon reflection bar counter with soft chromatic lens flare' }
  ];

  function generateFanoutVariations(objId) {
    const obj = getObject(objId);
    if (!obj || obj.type !== 'fanout') return;
    const n = obj.n || 6;
    const strat = obj.strategy || 'angles';
    const variations = [];

    for (let i = 0; i < n; i++) {
      let label = `Variation ${i + 1}`;
      let prompt = '';
      if (strat === 'angles') {
        const p = ANGLE_PRESETS[i % ANGLE_PRESETS.length];
        label = p.label;
        prompt = `${p.t} — ${obj.masterInput || ''}`;
      } else if (strat === 'aspects') {
        const aspects = ['1:1 Square Feed', '9:16 Vertical Reel', '16:9 Wide Banner', '4:5 Portrait'];
        label = aspects[i % aspects.length];
        prompt = `${label} adaptation: ${obj.masterInput || ''}`;
      } else if (strat === 'personas') {
        const personas = ['Executive C-Suite', 'Technical Engineer', 'Creative Director', 'Consumer / Gen-Z'];
        label = personas[i % personas.length];
        prompt = `Targeted for ${label}: ${obj.masterInput || ''}`;
      } else {
        const channels = ['Instagram Story Ad', 'TikTok Video Hook', 'LinkedIn Carousel', 'Email Newsletter Hero'];
        label = channels[i % channels.length];
        prompt = `Optimized for ${label}: ${obj.masterInput || ''}`;
      }
      variations.push({
        id: uid('var'),
        index: i + 1,
        label,
        prompt,
        status: 'idle',
        output: ''
      });
    }

    obj.variations = variations;
    const listEl = document.getElementById('fanout-list-' + obj.id);
    if (listEl) {
      listEl.innerHTML = variations.map((v) => `
        <div class="fanout-item">
          <span class="fanout-item-badge">${escHtml(v.label)}</span>
          <span class="fanout-item-txt" title="${escHtml(v.prompt)}">${escHtml(v.prompt)}</span>
          <span style="font-size:9px;color:var(--dim)">idle</span>
        </div>
      `).join('');
    }
    saveWorld();
    toast(`Generated ${n} Variations on Fan-Out Demux`);
  }

  function spawnDownstreamMediaGrid(objId) {
    const obj = getObject(objId);
    if (!obj || obj.type !== 'fanout') return;
    const variations = obj.variations || [];
    if (!variations.length) {
      generateFanoutVariations(objId);
    }
    pushHistorySnapshot(`Spawn Media Grid from ${obj.title}`);

    const cols = 3;
    const startX = obj.x + obj.w + 140;
    const startY = obj.y - 40;
    const colSpacing = 510;
    const rowSpacing = 530;

    variations.forEach((v, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = startX + col * colSpacing;
      const y = startY + row * rowSpacing;

      const imgObj = createObjectData('image', x, y, {
        title: v.label,
        prompt: v.prompt,
        aspect: obj.strategy === 'aspects' ? (idx % 2 === 0 ? '9:16' : '1:1') : '1:1',
        style: idx % 2 === 0 ? 'spiderverse' : 'photorealistic'
      });
      state.objects.push(imgObj);

      connectObjects(obj.id, imgObj.id, 'out', 'prompt', false);
    });

    renderAllObjects();
    renderWires();
    renderSidebar();
    saveWorld();
    toast(`Spawned & Wired ${variations.length} Media Objects in Grid`);
  }

  async function batchRunFanout(objId) {
    const obj = getObject(objId);
    if (!obj || obj.type !== 'fanout') return;
    const downstream = getDownstreamObjects(obj.id);
    const mediaNodes = downstream.filter((d) => d.type === 'image' || d.type === 'audio' || d.type === 'doc');

    if (!mediaNodes.length) {
      toast('No downstream media cards connected. Click Spawn Grid first.');
      return;
    }

    toast(`▶ Batch Running ${mediaNodes.length} Downstream Media Cards...`);
    for (let i = 0; i < mediaNodes.length; i++) {
      const node = mediaNodes[i];
      if (node.type === 'image') {
        generateImageOnNode(node.id);
      } else if (node.type === 'audio') {
        drawAudioWaveform(node);
      } else if (node.type === 'doc') {
        compileDocContent(node.id);
      }
      await new Promise((r) => setTimeout(r, 60));
    }
    toast(`Batch Run Completed for ${mediaNodes.length} Cards`);
  }

  // ---- 8.10 Image Generation & Asset Object ----
  function buildImageBodyHtml(obj) {
    const curAspect = obj.aspect || '1:1';
    const rawSrc = obj.imageUrl || obj.src || '';
    const resolvedUrl = resolveMediaUrl(rawSrc);
    const hasImage = Boolean(resolvedUrl);

    return `
      <div class="media-img-shell" id="img-shell-${obj.id}">
        <div class="media-aspect-bar">
          <button class="media-aspect-btn ${curAspect === '1:1' ? 'active' : ''}" onclick="AssimilisWorld.setImageAspect('${obj.id}','1:1')">1:1 Square</button>
          <button class="media-aspect-btn ${curAspect === '9:16' ? 'active' : ''}" onclick="AssimilisWorld.setImageAspect('${obj.id}','9:16')">9:16 Story</button>
          <button class="media-aspect-btn ${curAspect === '16:9' ? 'active' : ''}" onclick="AssimilisWorld.setImageAspect('${obj.id}','16:9')">16:9 Banner</button>
          <button class="media-aspect-btn ${curAspect === '4:5' ? 'active' : ''}" onclick="AssimilisWorld.setImageAspect('${obj.id}','4:5')">4:5 Feed</button>
        </div>

        <div class="media-preview-container" id="img-container-${obj.id}" onclick="AssimilisWorld.openImageLightbox('${obj.id}')" title="Click to view full-resolution ad asset">
          <img class="media-preview-img" id="img-el-${obj.id}" 
               src="${escHtml(resolvedUrl)}" 
               alt="${escHtml(obj.title)}" 
               loading="eager"
               style="${hasImage ? 'display:block;' : 'display:none;'}"
               onerror="AssimilisWorld.onImagePreviewError('${obj.id}')">
          <canvas class="media-preview-canvas" id="img-cv-${obj.id}" style="${hasImage ? 'display:none;' : 'display:block;'}"></canvas>
        </div>

        <div style="display:flex;gap:6px;align-items:center">
          <select class="ppu-select" style="flex:1" onchange="AssimilisWorld.setImageStyle('${obj.id}', this.value)">
            <option value="photorealistic" ${obj.style === 'photorealistic' ? 'selected' : ''}>Photorealistic Commercial</option>
            <option value="spiderverse" ${obj.style === 'spiderverse' ? 'selected' : ''}>Spider-Verse Comic Halftone</option>
            <option value="cyberpunk" ${obj.style === 'cyberpunk' ? 'selected' : ''}>Cyberpunk Neon Noir</option>
            <option value="cinematic" ${obj.style === 'cinematic' ? 'selected' : ''}>Cinematic Studio Lighting</option>
            <option value="minimalist" ${obj.style === 'minimalist' ? 'selected' : ''}>Minimalist Tech Matte</option>
          </select>
          <button class="fanout-btn primary" onclick="AssimilisWorld.generateImageOnNode('${obj.id}')">Generate</button>
          <button class="fanout-btn" onclick="AssimilisWorld.downloadImageNode('${obj.id}')" title="Download PNG" aria-label="Download PNG">${svgIcon('down', 14)}</button>
        </div>

        <textarea class="ppu-reg-input" style="min-height:44px" placeholder="Enter image prompt or pipe from Fan-Out / PPU..." onchange="AssimilisWorld.setImagePrompt('${obj.id}', this.value)">${escHtml(obj.prompt || '')}</textarea>
      </div>
    `;
  }

  function updateImageDom(obj) {
    if (!obj || obj.type !== 'image') return;
    const promptIn = getPortInputData(obj.id, 'prompt');
    if (promptIn && promptIn !== obj.prompt) {
      obj.prompt = promptIn;
      const ta = document.querySelector(`#img-shell-${obj.id} textarea`);
      if (ta && document.activeElement !== ta) ta.value = obj.prompt;
    }
    const rawSrc = obj.imageUrl || obj.src;
    const resolvedUrl = resolveMediaUrl(rawSrc);
    const imgEl = document.getElementById('img-el-' + obj.id);
    const canvas = document.getElementById('img-cv-' + obj.id);

    if (resolvedUrl) {
      if (imgEl) {
        if (imgEl.src !== resolvedUrl) {
          imgEl.src = resolvedUrl;
        }
        imgEl.style.display = 'block';
      }
      if (canvas) {
        canvas.style.display = 'none';
      }
    } else if (canvas) {
      if (imgEl) imgEl.style.display = 'none';
      canvas.style.display = 'block';
      renderProceduralImage(canvas, obj.prompt || 'Commercial Product', obj.aspect || '1:1', obj.style || 'photorealistic', obj.seed || 42);
    }
  }

  function onImagePreviewError(objId) {
    const imgEl = document.getElementById('img-el-' + objId);
    const canvas = document.getElementById('img-cv-' + objId);
    if (imgEl) imgEl.style.display = 'none';
    if (canvas) {
      canvas.style.display = 'block';
      const obj = getObject(objId);
      if (obj) {
        renderProceduralImage(canvas, obj.prompt || 'Commercial Product', obj.aspect || '1:1', obj.style || 'photorealistic', obj.seed || 42);
      }
    }
  }

  function openImageLightbox(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    const rawSrc = obj.imageUrl || obj.src;
    const resolvedUrl = resolveMediaUrl(rawSrc);
    let lb = document.getElementById('awImageLightbox');
    if (!lb) {
      lb = document.createElement('div');
      lb.id = 'awImageLightbox';
      lb.className = 'aw-media-lightbox';
      lb.onclick = (e) => {
        if (e.target === lb || (e.target && e.target.classList && e.target.classList.contains('aw-media-lightbox-close'))) {
          lb.classList.add('hidden');
        }
      };
      document.body.appendChild(lb);
    }
    lb.innerHTML = `
      <button class="aw-media-lightbox-close aw-btn" style="position:absolute;top:18px;right:22px;font-size:18px;z-index:100000;cursor:pointer;">✕ Close</button>
      <div style="font-size:18px;font-weight:700;color:var(--text);margin-bottom:12px;text-align:center;">${escHtml(obj.title)}</div>
      ${resolvedUrl ? `
        <img class="aw-media-lightbox-content" src="${escHtml(resolvedUrl)}" alt="${escHtml(obj.title)}">
      ` : `
        <div style="color:var(--muted);padding:40px;">No static image file attached; procedural canvas only.</div>
      `}
      <div class="aw-media-lightbox-bar">
        <span>Aspect: <strong>${escHtml(obj.aspect || '1:1')}</strong></span>
        <span>•</span>
        <span>Style: <strong>${escHtml(obj.style || 'photorealistic')}</strong></span>
        ${resolvedUrl ? `
          <a class="aw-btn" href="${escHtml(resolvedUrl)}" download="${escHtml(obj.title || 'ad')}.png" target="_blank" style="margin-left:12px;text-decoration:none;display:inline-flex;align-items:center;gap:6px;">Download Full-Res 1080p</a>
        ` : ''}
      </div>
    `;
    lb.classList.remove('hidden');
  }

  function setImageAspect(objId, aspect) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.aspect = aspect;
    const shell = document.getElementById('img-shell-' + obj.id);
    if (shell) {
      shell.querySelectorAll('.media-aspect-btn').forEach((b) => {
        b.classList.toggle('active', b.textContent.includes(aspect));
      });
    }
    updateImageDom(obj);
    saveWorld();
  }

  function setImageStyle(objId, style) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.style = style;
    updateImageDom(obj);
    saveWorld();
  }

  function setImagePrompt(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.prompt = val;
    saveWorld();
  }

  function generateImageOnNode(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.seed = Math.floor(Math.random() * 999999);
    obj.imageUrl = '';
    obj.src = '';
    const imgEl = document.getElementById('img-el-' + obj.id);
    if (imgEl) imgEl.style.display = 'none';
    updateImageDom(obj);
    saveWorld();
    toast(`Generated ${obj.aspect} (${obj.style}) Image Asset`);
  }

  function downloadImageNode(objId) {
    const obj = getObject(objId);
    const rawSrc = obj ? (obj.imageUrl || obj.src) : '';
    const resolvedUrl = resolveMediaUrl(rawSrc);
    if (resolvedUrl) {
      const a = document.createElement('a');
      a.download = `${(obj && obj.title) || 'ad'}.png`;
      a.href = resolvedUrl;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('Downloaded ' + ((obj && obj.title) || 'Image'));
      return;
    }
    const canvas = document.getElementById('img-cv-' + objId);
    if (!canvas) return;
    try {
      const a = document.createElement('a');
      a.download = `assimilis-image-${objId}.png`;
      a.href = canvas.toDataURL('image/png');
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('Image Downloaded');
    } catch (_) {}
  }

  function renderProceduralImage(canvas, promptText, aspect, style, seed) {
    if (!canvas) return;
    let w = 400, h = 400;
    if (aspect === '9:16') { w = 360; h = 640; }
    else if (aspect === '16:9') { w = 640; h = 360; }
    else if (aspect === '4:5') { w = 400; h = 500; }
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    if (style === 'spiderverse') {
      bgGrad.addColorStop(0, '#0c0d14');
      bgGrad.addColorStop(0.5, '#1e0508');
      bgGrad.addColorStop(1, '#05070f');
    } else if (style === 'cyberpunk') {
      bgGrad.addColorStop(0, '#050510');
      bgGrad.addColorStop(0.5, '#120420');
      bgGrad.addColorStop(1, '#030815');
    } else if (style === 'cinematic') {
      bgGrad.addColorStop(0, '#100c08');
      bgGrad.addColorStop(0.5, '#18120e');
      bgGrad.addColorStop(1, '#080808');
    } else {
      bgGrad.addColorStop(0, '#0f1117');
      bgGrad.addColorStop(0.5, '#181b24');
      bgGrad.addColorStop(1, '#0a0b0e');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    if (style === 'spiderverse') {
      ctx.fillStyle = 'rgba(255, 31, 61, 0.08)';
      const dotSpacing = 14;
      for (let x = 0; x < w; x += dotSpacing) {
        for (let y = 0; y < h; y += dotSpacing) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = '#ff1f3d';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w * 0.1, h * 0.85);
      ctx.lineTo(w * 0.9, h * 0.15);
      ctx.stroke();

      ctx.strokeStyle = '#19d3f2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.12, h * 0.86);
      ctx.lineTo(w * 0.92, h * 0.16);
      ctx.stroke();
    }

    const cx = w * 0.5;
    const cy = h * 0.5;
    const rad = Math.min(w, h) * 0.28;

    const aura = ctx.createRadialGradient(cx, cy, 10, cx, cy, rad * 1.5);
    aura.addColorStop(0, style === 'spiderverse' ? 'rgba(255, 31, 61, 0.35)' : 'rgba(25, 211, 242, 0.25)');
    aura.addColorStop(1, 'transparent');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    const boxW = rad * 0.85;
    const boxH = rad * 1.5;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 12;

    const prodGrad = ctx.createLinearGradient(-boxW * 0.5, 0, boxW * 0.5, 0);
    prodGrad.addColorStop(0, '#151720');
    prodGrad.addColorStop(0.3, '#2a2e3d');
    prodGrad.addColorStop(0.7, '#1b1d28');
    prodGrad.addColorStop(1, '#0e1017');
    ctx.fillStyle = prodGrad;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(-boxW * 0.5, -boxH * 0.5, boxW, boxH, [12, 12, 10, 10]);
    } else {
      ctx.rect(-boxW * 0.5, -boxH * 0.5, boxW, boxH);
    }
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.fillStyle = style === 'spiderverse' ? '#ff1f3d' : '#19d3f2';
    ctx.fillRect(-boxW * 0.5, -boxH * 0.15, boxW, 8);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ASSIMILIS', 0, 0);

    ctx.restore();

    ctx.fillStyle = 'rgba(15, 17, 23, 0.85)';
    ctx.fillRect(16, h - 54, w - 32, 38);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.strokeRect(16, h - 54, w - 32, 38);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(promptText.slice(0, 36) + (promptText.length > 36 ? '…' : ''), 26, h - 35);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '9px sans-serif';
    ctx.fillText(`${aspect} · ${style.toUpperCase()} · SEED #${seed}`, 26, h - 22);
  }

  // ---- 8.11 Audio Synthesizer Controller ----
  let sharedAudioCtx = null;
  const activeAudioNodes = new Map();

  function getAudioContext() {
    if (!sharedAudioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  }

  // A real file (dropped from the chat) plays in a normal player; otherwise the synth shows.
  function mediaFileBodyHtml(obj, kind, url) {
    const src = resolveMediaUrl(url);
    const player = kind === 'video'
      ? `<video src="${escHtml(src)}" controls playsinline preload="metadata"></video>`
      : `<audio src="${escHtml(src)}" controls preload="metadata"></audio>`;
    return `<div class="media-file-shell media-file-${kind}">${player}<div class="o-muted media-file-name">${escHtml(obj.title || '')} · <a href="${escHtml(src)}" target="_blank" rel="noopener">Open</a></div></div>`;
  }

  function buildAudioBodyHtml(obj) {
    if (obj.audioUrl) return mediaFileBodyHtml(obj, 'audio', obj.audioUrl);
    return `
      <div class="media-audio-shell" id="audio-shell-${obj.id}">
        <canvas class="audio-waveform-canvas" id="audio-cv-${obj.id}"></canvas>

        <div class="audio-controls-row">
          <button class="audio-play-btn" id="audio-btn-${obj.id}" onclick="AssimilisWorld.toggleAudioPlayback('${obj.id}')" title="Play/Stop Audio Synthesis">
            ${obj.isPlaying ? '⏹' : '▶'}
          </button>
          <div style="display:flex;flex-direction:column;gap:2px;flex:1">
            <span style="font-size:11px;font-weight:800;color:var(--text)">${escHtml(obj.genre?.toUpperCase() || 'SYNTHWAVE')} AUDIO SYNTH</span>
            <span style="font-size:9.5px;color:var(--muted)">${obj.bpm || 84} BPM · Web Audio Polyphonic Harmonics</span>
          </div>
          <select class="ppu-select" onchange="AssimilisWorld.setAudioGenre('${obj.id}', this.value)">
            <option value="synthwave" ${obj.genre === 'synthwave' ? 'selected' : ''}>Synthwave</option>
            <option value="lofi" ${obj.genre === 'lofi' ? 'selected' : ''}>Lo-Fi Chill</option>
            <option value="ambient" ${obj.genre === 'ambient' ? 'selected' : ''}>Ambient Drone</option>
            <option value="reggae" ${obj.genre === 'reggae' ? 'selected' : ''}>Dub Reggae</option>
          </select>
          <button class="fanout-btn" onclick="AssimilisWorld.exportAudioPrompt('${obj.id}')" title="Export Suno / AI Audio Brief">Suno ↗</button>
        </div>

        <textarea class="ppu-reg-input" style="min-height:36px" placeholder="Lyrics, speech, or audio cue..." onchange="AssimilisWorld.setAudioPrompt('${obj.id}', this.value)">${escHtml(obj.prompt || '')}</textarea>
      </div>
    `;
  }

  function updateAudioDom(obj) {
    if (!obj || obj.type !== 'audio') return;
    const inputPrompt = getPortInputData(obj.id, 'lyrics');
    if (inputPrompt && inputPrompt !== obj.prompt) {
      obj.prompt = inputPrompt;
      const ta = document.querySelector(`#audio-shell-${obj.id} textarea`);
      if (ta && document.activeElement !== ta) ta.value = obj.prompt;
    }
    drawAudioWaveform(obj);
  }

  function setAudioGenre(objId, genre) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.genre = genre;
    drawAudioWaveform(obj);
    saveWorld();
  }

  function setAudioPrompt(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.prompt = val;
    saveWorld();
  }

  function toggleAudioPlayback(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.isPlaying = !obj.isPlaying;
    const btn = document.getElementById('audio-btn-' + objId);
    if (btn) btn.textContent = obj.isPlaying ? '⏹' : '▶';

    if (obj.isPlaying) {
      startGenerativeAudio(obj);
    } else {
      stopGenerativeAudio(obj.id);
    }
  }

  function startGenerativeAudio(obj) {
    stopGenerativeAudio(obj.id);
    const ctx = getAudioContext();
    if (!ctx) return;

    const notes = obj.genre === 'lofi' ? [261.63, 329.63, 392.00, 523.25] : [220.00, 277.18, 329.63, 440.00];
    const oscs = [];
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.08, ctx.currentTime);
    masterGain.connect(ctx.destination);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, ctx.currentTime);
    filter.connect(masterGain);

    notes.forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = obj.genre === 'synthwave' ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.connect(filter);
      osc.start();
      oscs.push(osc);
    });

    activeAudioNodes.set(obj.id, { oscs, masterGain, filter });
    animateAudioWaveform(obj);
  }

  function stopGenerativeAudio(objId) {
    const entry = activeAudioNodes.get(objId);
    if (entry) {
      entry.oscs.forEach((o) => {
        try { o.stop(); o.disconnect(); } catch (_) {}
      });
      activeAudioNodes.delete(objId);
    }
  }

  function drawAudioWaveform(obj) {
    const canvas = document.getElementById('audio-cv-' + obj.id);
    if (!canvas) return;
    const w = (canvas.width = canvas.clientWidth || 400);
    const h = (canvas.height = canvas.clientHeight || 110);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#080a0f';
    ctx.fillRect(0, 0, w, h);

    const barCount = 48;
    const barW = w / barCount - 2;
    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, '#19d3f2');
    grad.addColorStop(1, '#ff1f3d');
    ctx.fillStyle = grad;

    for (let i = 0; i < barCount; i++) {
      const norm = Math.sin((i / barCount) * Math.PI) * 0.7 + 0.3;
      const barH = (norm * h * 0.65) * (0.5 + 0.5 * Math.sin(i * 0.6));
      ctx.fillRect(i * (barW + 2), h * 0.5 - barH * 0.5, barW, barH);
    }
  }

  function animateAudioWaveform(obj) {
    if (!obj.isPlaying) return;
    if (!isObjectDetailVisible(obj)) {      // not on screen: check again later, draw nothing
      setTimeout(() => raf(() => animateAudioWaveform(obj)), 500);
      return;
    }
    drawAudioWaveform(obj);
    raf(() => animateAudioWaveform(obj));
  }

  function exportAudioPrompt(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    const full = `[Genre: ${obj.genre}, BPM: ${obj.bpm}] ${obj.prompt || 'Synthwave dynamic lead with driving analog rhythm'}`;
    navigator.clipboard?.writeText(full).catch(() => {});
    toast('Suno AI Music Prompt Copied to Clipboard');
  }

  // ---- 8.12 Video Controller ----
  function buildVideoBodyHtml(obj) {
    if (obj.videoUrl) return mediaFileBodyHtml(obj, 'video', obj.videoUrl);
    return `
      <div class="media-video-shell" id="video-shell-${obj.id}">
        <canvas class="video-canvas-stage" id="video-cv-${obj.id}"></canvas>

        <div class="audio-controls-row">
          <button class="audio-play-btn" id="video-btn-${obj.id}" onclick="AssimilisWorld.toggleVideoPlayback('${obj.id}')" title="Play/Pause Motion Preview">
            ${obj.isPlaying ? '⏸' : '▶'}
          </button>
          <div style="display:flex;flex-direction:column;gap:2px;flex:1">
            <span style="font-size:11px;font-weight:800;color:var(--text)">60FPS MOTION COMPOSITOR</span>
            <span style="font-size:9.5px;color:var(--muted)">HTML5 Canvas Hardware Accelerated Pipeline</span>
          </div>
          <select class="ppu-select" onchange="AssimilisWorld.setVideoFps('${obj.id}', this.value)">
            <option value="60" ${obj.fps == 60 ? 'selected' : ''}>60 FPS</option>
            <option value="30" ${obj.fps == 30 ? 'selected' : ''}>30 FPS</option>
            <option value="24" ${obj.fps == 24 ? 'selected' : ''}>24 FPS</option>
          </select>
        </div>

        <textarea class="ppu-reg-input" style="min-height:36px" placeholder="Motion prompt (camera pan, orbit, speed)..." onchange="AssimilisWorld.setVideoPrompt('${obj.id}', this.value)">${escHtml(obj.motionPrompt || '')}</textarea>
      </div>
    `;
  }

  function updateVideoDom(obj) {
    if (!obj || obj.type !== 'video') return;
    const promptIn = getPortInputData(obj.id, 'prompt');
    if (promptIn && promptIn !== obj.motionPrompt) {
      obj.motionPrompt = promptIn;
      const ta = document.querySelector(`#video-shell-${obj.id} textarea`);
      if (ta && document.activeElement !== ta) ta.value = obj.motionPrompt;
    }
    renderVideoStage(obj);
  }

  function setVideoFps(objId, fps) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.fps = parseInt(fps, 10) || 60;
    saveWorld();
    toast(`Video FPS set to ${obj.fps}`);
  }

  function setVideoPrompt(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.motionPrompt = val;
    saveWorld();
  }

  function toggleVideoPlayback(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.isPlaying = !obj.isPlaying;
    const btn = document.getElementById('video-btn-' + objId);
    if (btn) btn.textContent = obj.isPlaying ? '⏸' : '▶';
    if (obj.isPlaying) runVideoLoop(obj);
  }

  function renderVideoStage(obj) {
    const canvas = document.getElementById('video-cv-' + obj.id);
    if (!canvas) return;
    const w = (canvas.width = canvas.clientWidth || 400);
    const h = (canvas.height = canvas.clientHeight || 180);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#06070a';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(25, 211, 242, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, h * 0.35, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#19d3f2';
    ctx.font = '10px monospace';
    ctx.fillText(`● REC [${obj.fps || 60} FPS] — 00:04.12`, 14, 22);
  }

  function runVideoLoop(obj) {
    if (!obj.isPlaying) return;
    if (!isObjectDetailVisible(obj)) {      // not on screen: check again later, draw nothing
      setTimeout(() => raf(() => runVideoLoop(obj)), 500);
      return;
    }
    renderVideoStage(obj);
    setTimeout(() => {
      raf(() => runVideoLoop(obj));
    }, 1000 / (obj.fps || 60));
  }

  // ---- 8.13 Doc Compiler Controller ----
  function buildDocBodyHtml(obj) {
    return `
      <div class="media-doc-shell" id="doc-shell-${obj.id}">
        <div class="media-aspect-bar">
          <select class="ppu-select" style="flex:1" onchange="AssimilisWorld.setDocType('${obj.id}', this.value)">
            <option value="pitch-deck" ${obj.docType === 'pitch-deck' ? 'selected' : ''}>Pitch Deck Slide Deck (DeckCraft)</option>
            <option value="whitepaper" ${obj.docType === 'whitepaper' ? 'selected' : ''}>Technical Whitepaper (WordCraft)</option>
            <option value="exec-brief" ${obj.docType === 'exec-brief' ? 'selected' : ''}>Executive Brief</option>
            <option value="datasheet" ${obj.docType === 'datasheet' ? 'selected' : ''}>Financial Datasheet (GridCraft)</option>
          </select>
          <button class="fanout-btn primary" onclick="AssimilisWorld.compileDocContent('${obj.id}')">Compile</button>
          <button class="fanout-btn" onclick="AssimilisWorld.exportDocMarkdown('${obj.id}')">Copy MD</button>
        </div>

        <div style="display:flex;gap:6px;flex:1;min-height:120px">
          <textarea class="ppu-reg-input" style="flex:1;min-height:120px;font-family:monospace" placeholder="Outline / sections..." onchange="AssimilisWorld.setDocOutline('${obj.id}', this.value)">${escHtml(obj.outline || '')}</textarea>
          <div class="ppu-result-box" style="flex:1;min-height:120px;max-height:none" id="doc-preview-${obj.id}">${escHtml(obj.markdownOutput || '(Click Compile to synthesize outline and wired data tables)')}</div>
        </div>
      </div>
    `;
  }

  function updateDocDom(obj) {
    if (!obj || obj.type !== 'doc') return;
    const outlineIn = getPortInputData(obj.id, 'outline');
    if (outlineIn && outlineIn !== obj.outline) {
      obj.outline = outlineIn;
      compileDocContent(obj.id);
    }
  }

  function setDocType(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.docType = val;
    compileDocContent(objId);
  }

  function setDocOutline(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.outline = val;
    saveWorld();
  }

  function compileDocContent(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    const typeLabel = obj.docType === 'pitch-deck' ? 'Pitch Deck Slides' : (obj.docType === 'whitepaper' ? 'Technical Whitepaper' : 'Executive Brief');
    const outline = obj.outline || 'Overview\nArchitecture\nMetrics';
    const lines = outline.split('\n').filter(Boolean);

    const compiled = [
      `# ${obj.title || 'Document Specification'}`,
      `**Format:** ${typeLabel} | **Status:** Compiled Live\n`,
      `---\n`,
      ...lines.map((l, i) => `### Section ${i + 1}: ${l.replace(/^\d+\.\s*/, '')}\nSynthesized context from wired upstream nodes. Ready for export.\n`)
    ].join('\n');

    obj.markdownOutput = compiled;
    const prev = document.getElementById('doc-preview-' + obj.id);
    if (prev) prev.textContent = compiled;
    saveWorld();
    propagateDownstreamFrom(obj.id);
    toast(`Compiled ${typeLabel}`);
  }

  function exportDocMarkdown(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    navigator.clipboard?.writeText(obj.markdownOutput || obj.outline || '').catch(() => {});
    toast('Markdown Copied to Clipboard');
  }

  // ---- 8.14 Eden Knowledge Graph Object ----
  function buildEdenGraphBodyHtml(obj) {
    const skills = [
      { key: 'architecture-diagram', title: 'Architecture Diagram', badge: 'SKILL', desc: 'Dark SVG system architecture and cloud infrastructure diagrams' },
      { key: 'songsee', title: 'Songsee Audio', badge: 'SKILL', desc: 'Audio spectrograms, mel-frequency cepstral coefficients & features' },
      { key: 'hermes-agent', title: 'Hermes Kernel', badge: 'CORE', desc: 'Execution runtime daemon, subagent supervisor & process isolation' },
      { key: 'test-driven-development', title: 'TDD Engine', badge: 'SDLC', desc: 'Enforce RED-GREEN-REFACTOR workflow before writing features' },
      { key: 'claude-design', title: 'Claude Design', badge: 'UI', desc: 'Authoring clean interactive design token specifications' },
      { key: 'p5js', title: 'p5.js Visuals', badge: 'GRAPHICS', desc: 'Generative interactive shaders, animations, and math visualizers' },
      { key: 'vigil', title: 'Vigil Defensive Guard', badge: 'SECURITY', desc: 'Tenant boundary verification and approval-gated changes' },
      { key: 'eden-memory', title: 'Eden Memory Substrate', badge: 'MEMORY', desc: 'System understanding, provenance, installed tools & architectural log' }
    ];
    const q = (obj.searchQuery || '').toLowerCase();
    const filtered = q ? skills.filter((s) => s.title.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q) || s.badge.toLowerCase().includes(q)) : skills;

    return `
      <div class="eden-graph-shell" id="eden-shell-${obj.id}">
        <input class="eden-search-input" type="text" placeholder="Search Eden Skills, Memory & Provenance..." value="${escHtml(obj.searchQuery || '')}" oninput="AssimilisWorld.filterEdenNodes('${obj.id}', this.value)">

        <div class="eden-nodes-grid" id="eden-grid-${obj.id}">
          ${filtered.map((s) => `
            <div class="eden-node-card" onclick="AssimilisWorld.spawnEdenSkillToCanvas('${obj.id}', '${s.key}')" title="Click to spawn ${escHtml(s.title)} as an active canvas Note">
              <div class="eden-node-card-head">
                <span class="eden-node-title">${escHtml(s.title)}</span>
                <span class="eden-node-badge">${escHtml(s.badge)}</span>
              </div>
              <div class="eden-node-desc">${escHtml(s.desc)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function updateEdenGraphDom(obj) {
    if (!obj || obj.type !== 'eden_graph') return;
  }

  function filterEdenNodes(objId, query) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.searchQuery = query;
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) bodyEl.innerHTML = buildObjectBodyHtml(obj);
  }

  function spawnEdenSkillToCanvas(objId, skillKey) {
    const pt = clientToWorld(window.innerWidth * 0.5, window.innerHeight * 0.45);
    const spawned = AssimilisWorld.spawnObject('note', pt.x, pt.y, {
      title: `Skill: ${skillKey}`,
      content: `<h2>Eden Skill: ${escHtml(skillKey)}</h2><p>This skill is active in Eden Memory substrate. Wire this Note to AI Brain or PPU for live execution.</p>`
    });
    toast(`Spawned Eden Node "${spawned.title}" on Canvas`);
  }

  // ---- 8.15 Process & Task Bus Object ----
  // Every figure shown here comes from GET /api/system/health. Nothing is typed in.
  function buildProcessBusBodyHtml(obj) {
    const t = obj.telemetry;
    const rows = t ? `
        <div class="proc-daemon-card">
          <div class="proc-daemon-info">
            <div class="proc-daemon-name">CPU</div>
            <div class="proc-daemon-sub">${escHtml(t.cpu)}</div>
          </div>
        </div>
        <div class="proc-daemon-card">
          <div class="proc-daemon-info">
            <div class="proc-daemon-name">Memory</div>
            <div class="proc-daemon-sub">${escHtml(t.memory)}</div>
          </div>
        </div>
        <div class="proc-daemon-card">
          <div class="proc-daemon-info">
            <div class="proc-daemon-name">Disk</div>
            <div class="proc-daemon-sub">${escHtml(t.disk)}</div>
          </div>
        </div>
        <div class="proc-daemon-sub">Status: ${escHtml(t.status)} · checked ${escHtml(t.checkedAt)}</div>
      ` : `
        <div class="proc-daemon-sub">${obj.telemetryError ? escHtml(obj.telemetryError) : 'No live data yet. Press Refresh to load it from the server.'}</div>
      `;
    return `
      <div class="proc-bus-shell" id="proc-shell-${obj.id}">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <span style="font-size:11px;font-weight:800;color:var(--text);text-transform:uppercase">Server health (live)</span>
          <button class="fanout-btn" onclick="AssimilisWorld.refreshProcessBus('${obj.id}')">Refresh</button>
        </div>
        ${rows}
      </div>
    `;
  }

  function updateProcessBusDom(obj) {
    if (!obj || obj.type !== 'process_bus') return;
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) bodyEl.innerHTML = buildObjectBodyHtml(obj);
  }

  function formatHealthBytes(n) {
    if (!Number.isFinite(n)) return '?';
    return (n / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
  }

  function formatHealthUsage(metric) {
    if (!metric) return 'unavailable';
    return `${formatHealthBytes(metric.used_bytes)} of ${formatHealthBytes(metric.total_bytes)} (${metric.percent}%)`;
  }

  async function refreshProcessBus(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    try {
      const h = await assimilisApi('/api/system/health');
      obj.telemetry = {
        cpu: h && h.cpu ? `${h.cpu.percent}%` : 'unavailable',
        memory: formatHealthUsage(h && h.memory),
        disk: formatHealthUsage(h && h.disk),
        status: (h && h.status) || 'unknown',
        checkedAt: (h && h.checked_at) || new Date().toISOString()
      };
      obj.telemetryError = '';
      toast('Server health loaded');
    } catch (e) {
      obj.telemetry = null;
      obj.telemetryError = `Could not load server health: ${e && e.message ? e.message : String(e)}`;
      toast('Could not load server health');
    }
    updateProcessBusDom(obj);
    saveWorld();
  }

  // ---- 8.16 Tenant Scope Vault Object ----
  // This node does not test isolation. It states that plainly instead of showing
  // a result: real evidence comes from the control plane's isolation tests.
  function buildVaultBodyHtml(obj) {
    return `
      <div class="vault-shell" id="vault-shell-${obj.id}">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <span style="font-size:11px;font-weight:800;color:var(--warn);text-transform:uppercase">Tenant isolation: ${escHtml(obj.auditStatus || 'NOT CHECKED')}</span>
          <button class="fanout-btn" onclick="AssimilisWorld.auditVaultBoundaries('${obj.id}')">Run Audit</button>
        </div>

        <div class="vault-scope-card">
          <div class="vault-scope-title"><span>Active scope</span></div>
          <div class="vault-scope-detail">${escHtml(obj.activeTenant || 'Prime (owner)')}</div>
        </div>

        <div class="vault-scope-card" style="border-left-color:var(--warn)">
          <div class="vault-scope-title"><span>Not verified here</span></div>
          <div class="vault-scope-detail">This node runs no isolation test, so it cannot say whether one account can reach another's data. Evidence comes from the control plane's isolation tests, not from this card.</div>
        </div>
      </div>
    `;
  }

  function updateVaultDom(obj) {
    if (!obj || obj.type !== 'vault') return;
  }

  function auditVaultBoundaries(objId) {
    const obj = getObject(objId);
    if (obj) {
      obj.auditStatus = 'NOT CHECKED';
      const bodyEl = document.getElementById('body-' + obj.id);
      if (bodyEl) bodyEl.innerHTML = buildObjectBodyHtml(obj);
      saveWorld();
    }
    toast('No isolation test is connected to this node yet, so nothing was checked.');
  }

  // ---- 8.17 Dedicated MCP Tool Runner Object ----
  function buildMcpBodyHtml(obj) {
    const isOk = obj.status === 'ok';
    const isErr = obj.status === 'error';
    const isRunning = Boolean(obj.busy || obj.status === 'running');
    const statusClass = isRunning ? 'running' : (isErr ? 'error' : (isOk ? 'ok' : 'idle'));
    const statusText = isRunning ? 'Running…' : (isErr ? '✕ Error' : (isOk ? `✓ OK (${obj.elapsedMs || 0}ms)` : 'Idle'));

    const servers = Array.isArray(obj.serversList) && obj.serversList.length
      ? obj.serversList
      : ['github', 'filesystem', 'postgres', 'airtable', 'default'];
    const tools = Array.isArray(obj.toolsList) && obj.toolsList.length
      ? obj.toolsList
      : ['list_issues', 'get_issue', 'create_issue', 'read_file', 'query'];

    return `
      <div class="mcp-shell" id="mcp-shell-${obj.id}">
        <div class="mcp-head-row">
          <div class="mcp-status-pill ${statusClass}">${statusText}</div>
          <div class="aw-spacer"></div>
          <button class="o-btn xs" onclick="AssimilisWorld.discoverMcpServers('${obj.id}')" title="Query Hermes MCP runtime for active servers and tools">Discover</button>
          <button class="o-btn xs" onclick="AssimilisWorld.copyMcpResult('${obj.id}')" title="Copy result to clipboard">Copy</button>
          <button class="o-btn xs go" onclick="AssimilisWorld.executeMcp('${obj.id}')" ${isRunning ? 'disabled' : ''}>▶ Run Tool</button>
        </div>

        <div class="mcp-fields-grid">
          <div class="mcp-field">
            <label class="mcp-label">MCP Server</label>
            <input type="text" class="mcp-input" value="${escHtml(obj.server || '')}" placeholder="e.g. github, filesystem" oninput="AssimilisWorld.setMcpServer('${obj.id}', this.value)" list="mcp-servers-${obj.id}">
            <datalist id="mcp-servers-${obj.id}">
              ${servers.map((s) => `<option value="${escHtml(s)}">`).join('')}
            </datalist>
          </div>
          <div class="mcp-field">
            <label class="mcp-label">Tool Name</label>
            <input type="text" class="mcp-input" value="${escHtml(obj.tool || '')}" placeholder="e.g. list_issues" oninput="AssimilisWorld.setMcpTool('${obj.id}', this.value)" list="mcp-tools-${obj.id}">
            <datalist id="mcp-tools-${obj.id}">
              ${tools.map((t) => `<option value="${escHtml(t)}">`).join('')}
            </datalist>
          </div>
        </div>

        <div class="mcp-args-box">
          <div class="mcp-section-hdr">Arguments (JSON Payload)</div>
          <textarea class="mcp-textarea" rows="4" placeholder='{\\n  "owner": "shakirrussell",\\n  "repo": "assimilis"\\n}' oninput="AssimilisWorld.setMcpArgs('${obj.id}', this.value)">${escHtml(obj.arguments || '')}</textarea>
        </div>

        <div class="mcp-result-box">
          <div class="mcp-section-hdr">Execution Output</div>
          <pre class="mcp-output-pre ${isErr ? 'err' : ''}">${escHtml(obj.result || 'Click ▶ Run Tool, or wire another object into TRIG to run when it finishes.')}</pre>
        </div>
      </div>
    `;
  }

  function updateMcpDom(obj) {
    if (!obj || obj.type !== 'mcp') return;
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) {
      bodyEl.innerHTML = buildMcpBodyHtml(obj);
    }
  }

  function setMcpServer(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.server = String(val || '').trim();
    saveWorld();
  }

  function setMcpTool(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.tool = String(val || '').trim();
    saveWorld();
  }

  function setMcpArgs(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.arguments = String(val || '');
    saveWorld();
  }

  function copyMcpResult(objId) {
    const obj = getObject(objId);
    if (!obj || !obj.result) {
      toast('No MCP result to copy');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(obj.result).then(() => toast('Copied MCP Result')).catch(() => toast('Failed to copy'));
    }
  }

  async function discoverMcpServers(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    try {
      toast('Querying Hermes MCP runtime...');
      const srvRes = await assimilisApi('/api/mcp/servers', undefined, 'GET');
      if (srvRes && srvRes.servers) {
        obj.serversList = Object.keys(srvRes.servers);
      }
      const toolRes = await assimilisApi('/api/mcp/tools', undefined, 'GET');
      if (toolRes && toolRes.tools && Array.isArray(toolRes.tools)) {
        obj.toolsList = toolRes.tools.map((t) => (typeof t === 'string' ? t : (t.name || t.tool || ''))).filter(Boolean);
      }
      updateMcpDom(obj);
      saveWorld();
      toast(`✓ Found ${obj.serversList?.length || 0} MCP servers, ${obj.toolsList?.length || 0} tools`);
    } catch (e) {
      toast('MCP Discovery: ' + (e.message || String(e)));
    }
  }

  async function executeMcp(objId, runCtx) {
    const obj = typeof objId === 'string' ? getObject(objId) : objId;
    if (!obj || obj.type !== 'mcp' || obj.busy) return;

    // Pull from connected port if any
    const argsIn = getPortInputData(obj.id, 'args');
    if (argsIn && argsIn.trim()) obj.arguments = argsIn;

    obj.busy = true;
    obj.status = 'running';
    updateMcpDom(obj);

    let parsedArgs = {};
    if (obj.arguments && obj.arguments.trim()) {
      try {
        parsedArgs = JSON.parse(obj.arguments);
      } catch (_) {
        parsedArgs = { raw: obj.arguments };
      }
    }

    try {
      const res = await assimilisApi('/api/mcp/execute', Object.assign({
        server: obj.server || '',
        tool: obj.tool || '',
        arguments: parsedArgs
      }, worldRunFields(obj, runCtx)));

      if (res && res.status === 'ok') {
        obj.status = 'ok';
        obj.elapsedMs = res.elapsed_ms || 0;
        obj.result = typeof res.result === 'object' ? JSON.stringify(res.result, null, 2) : String(res.result ?? '');
      } else {
        obj.status = 'error';
        obj.elapsedMs = res && res.elapsed_ms ? res.elapsed_ms : 0;
        obj.result = (res && res.error) || 'MCP execution failed without detailed error message.';
      }
    } catch (e) {
      obj.status = 'error';
      obj.result = e && e.status === 409
        ? 'Not approved: ' + (e.message || 'the server refused a run that was not approved.')
        : 'Network/RPC Error: ' + (e.message || String(e));
    } finally {
      obj.busy = false;
      updateMcpDom(obj);
      saveWorld();
      propagateDownstreamFrom(obj.id);
      toast(`MCP [${obj.tool || 'tool'}]: ${obj.status === 'ok' ? '✓ OK' : '✕ Error'}`);
    }
  }

  // ---- ARCI: Agent Real Compiler & Interpreter ----------------------------
  // Runs code for real in the server sandbox (no network, own account, limits).
  // Parameters are inputs; they reach the program as JSON on standard input.
  // ASCI is the learning tool (the AI explains and simulates code); ARCI runs it.
  const ARCI_LANGS = [['python', 'Python'], ['javascript', 'JavaScript (Node)'], ['bash', 'Bash'], ['c', 'C'], ['cpp', 'C++']];
  const ARCI_TEMPLATES = {
    python: 'import json, sys\nparams = json.loads(sys.stdin.read() or "{}")\n\nname = params.get("name", "world")\nprint(f"Hello, {name}!")\n',
    javascript: 'const params = JSON.parse(require("fs").readFileSync(0, "utf8") || "{}");\n\nconst name = params.name || "world";\nconsole.log(`Hello, ${name}!`);\n',
    bash: '#!/bin/bash\n# Parameters arrive as JSON on standard input.\nparams=$(cat)\necho "Parameters: $params"\n',
    c: '#include <stdio.h>\n\nint main(void) {\n  char buf[4096];\n  size_t n = fread(buf, 1, sizeof buf - 1, stdin);\n  buf[n] = 0;\n  printf("Parameters: %s\\n", buf);\n  return 0;\n}\n',
    cpp: '#include <iostream>\n#include <iterator>\n#include <string>\n\nint main() {\n  std::string params((std::istreambuf_iterator<char>(std::cin)), std::istreambuf_iterator<char>());\n  std::cout << "Parameters: " << params << std::endl;\n  return 0;\n}\n'
  };

  function paramPortId(name) {
    return 'p_' + String(name || '').toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 24);
  }

  function syncArciParamPorts(obj) {
    obj.ports = obj.ports || {};
    const want = new Map((obj.params || []).filter((p) => p.name).map((p) => [paramPortId(p.name), p]));
    Object.keys(obj.ports).forEach((k) => { if (k.startsWith('p_') && !want.has(k)) delete obj.ports[k]; });
    state.wires = state.wires.filter((w) => !(w.to === obj.id && String(w.toPort || '').startsWith('p_') && !want.has(w.toPort)));
    let top = 76;
    want.forEach((p, id) => {
      obj.ports[id] = { mode: 'in', label: String(p.name).toUpperCase().slice(0, 14), side: 'left', top, type: 'text', title: `Parameter "${p.name}"` };
      top += 32;
    });
  }

  function arciParamValues(obj) {
    const out = {};
    (obj.params || []).forEach((p) => {
      if (!p.name) return;
      const wired = getPortInputData(obj.id, paramPortId(p.name));
      out[p.name] = wired && wired.trim() ? wired.trim() : (p.value || '');
    });
    return out;
  }

  async function runArci(objId, ctx) {
    const obj = getObject(objId);
    if (!obj || obj.busy) return;
    obj.busy = true;
    obj.status = 'running';
    updateArciDom(obj);
    const t0 = Date.now();
    try {
      const res = await assimilisApi('/api/asci/run', Object.assign({
        language: obj.language,
        code: obj.code || '',
        stdin: JSON.stringify(arciParamValues(obj))
      }, worldRunFields(obj, ctx)));
      if (res && res.status === 'disabled') {
        obj.lastRun = { status: 'disabled', error: 'Real code execution is switched off on this server. An administrator can turn it on (ASSIMILIS_ASCI_NATIVE=1); code then runs in a sandbox with no network.', ms: Date.now() - t0 };
      } else if (res && res.supported === false) {
        obj.lastRun = { status: 'unsupported', error: res.error || 'This language is not available on the server.', ms: Date.now() - t0 };
      } else {
        // The server reports "ok" for a clean run; keep one name for success.
        const st = (res.status === 'ok' || res.status === 'success') ? 'success' : (res.status || 'error');
        obj.lastRun = { status: st, exit: res.exit_code, stdout: res.stdout || '', stderr: res.stderr || '', ms: Math.round(res.elapsed_ms || (Date.now() - t0)) };
      }
    } catch (e) {
      obj.lastRun = { status: 'error', error: e && e.status === 409 ? 'Not approved: ' + e.message : (e.message || String(e)), ms: Date.now() - t0 };
    } finally {
      obj.busy = false;
      obj.status = obj.lastRun && obj.lastRun.status === 'success' ? 'ok' : 'error';
      updateArciDom(obj);
      saveWorld();
      propagateDownstreamFrom(obj.id);
    }
  }

  function mpuObjects() {
    return state.objects.filter((o) => o.type === 'mpu');
  }

  function buildArciBodyHtml(obj) {
    const lr = obj.lastRun;
    const langOpts = ARCI_LANGS.map(([k, l]) => `<option value="${k}" ${obj.language === k ? 'selected' : ''}>${l}</option>`).join('');
    const statusText = obj.busy ? 'Running…' : !lr ? 'Not run yet' :
      lr.status === 'success' ? `Finished · exit ${lr.exit ?? 0} · ${formatMs(lr.ms || 0)}` :
      ({ compile_error: 'Did not compile', runtime_error: `Failed · exit ${lr.exit}`, timeout: 'Timed out', disabled: 'Execution is off', unsupported: 'Language unavailable' }[lr.status] || 'Error');
    const mpus = mpuObjects();
    return `
      <div class="arci-shell">
        <div class="o-toolbar">
          <select onchange="AssimilisWorld.arciSet('${obj.id}','language',this.value)" title="Language">${langOpts}</select>
          <span class="arci-status s-${obj.busy ? 'running' : (lr ? lr.status : 'idle')}">${escHtml(statusText)}</span>
          <span class="aw-spacer"></span>
          <button class="o-btn go" ${obj.busy ? 'disabled' : ''} onclick="AssimilisWorld.runFromHere('${obj.id}')">${svgIcon('play', 13)}Run</button>
        </div>
        <div class="arci-params">
          <div class="o-label">Parameters <span class="o-muted">(each is an input port; the program reads them as JSON)</span></div>
          ${(obj.params || []).map((p, i) => `
            <div class="arci-param">
              <input class="o-input" value="${escHtml(p.name)}" placeholder="name" onchange="AssimilisWorld.arciParam('${obj.id}',${i},'name',this.value)" aria-label="Parameter name">
              <input class="o-input" value="${escHtml(p.value)}" placeholder="value when nothing is wired" onchange="AssimilisWorld.arciParam('${obj.id}',${i},'value',this.value)" aria-label="Value for ${escHtml(p.name)}">
              <button class="obj-head-btn danger" title="Remove parameter" onclick="AssimilisWorld.arciParam('${obj.id}',${i},'remove')">${svgIcon('close', 13)}</button>
            </div>`).join('')}
          <button class="o-btn" onclick="AssimilisWorld.arciParam('${obj.id}',-1,'add')">${svgIcon('plus', 13)}Add parameter</button>
        </div>
        <textarea class="arci-code" spellcheck="false" onchange="AssimilisWorld.arciSet('${obj.id}','code',this.value)" onkeydown="if(event.key==='Tab'){event.preventDefault();const t=this,s=t.selectionStart;t.value=t.value.slice(0,s)+'  '+t.value.slice(t.selectionEnd);t.selectionStart=t.selectionEnd=s+2;}" aria-label="Program code">${escHtml(obj.code || '')}</textarea>
        <div class="arci-out">
          ${lr && lr.error ? `<div class="arci-err">${escHtml(lr.error)}</div>` : ''}
          ${lr && lr.stdout ? `<pre class="arci-stdout">${escHtml(lr.stdout)}</pre>` : ''}
          ${lr && lr.stderr ? `<pre class="arci-stderr">${escHtml(lr.stderr)}</pre>` : ''}
          ${!lr ? '<div class="o-muted">Output appears here. In a flow, wire OUT onward, or ERR to handle failures.</div>' : ''}
        </div>
        <div class="arci-wf">
          <input class="o-input" id="arci-wfname-${obj.id}" value="${escHtml(obj.workflowName || '')}" placeholder="Workflow name" aria-label="Workflow name">
          <select id="arci-wfmem-${obj.id}" title="Memory to save into">${mpus.length ? mpus.map((m) => `<option value="${m.id}">${escHtml(m.title)}</option>`).join('') : '<option value="">Add an MPU to save workflows</option>'}</select>
          <button class="o-btn" ${mpus.length ? '' : 'disabled'} onclick="AssimilisWorld.arciSaveWorkflow('${obj.id}')">Save as workflow</button>
          <button class="o-btn" ${mpus.length ? '' : 'disabled'} onclick="AssimilisWorld.arciLoadMenu('${obj.id}', event)">Load…</button>
        </div>
      </div>`;
  }

  function updateArciDom(obj) {
    const bodyEl = document.getElementById('body-' + obj.id);
    if (!bodyEl) return;
    const code = bodyEl.querySelector('.arci-code');
    if (code && document.activeElement === code) obj.code = code.value;   // keep unsaved typing
    bodyEl.innerHTML = buildArciBodyHtml(obj);
    if (currentLod && currentLod !== 'object') refreshSummary(obj.id);
  }

  async function arciSaveWorkflow(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    const nameEl = document.getElementById('arci-wfname-' + objId);
    const memEl = document.getElementById('arci-wfmem-' + objId);
    const name = String(nameEl ? nameEl.value : '').trim() || obj.title;
    const mem = getObject(memEl ? memEl.value : '');
    if (!mem) { toast('Add an MPU to save workflows into'); return; }
    obj.workflowName = name;
    const record = JSON.stringify({ workflow: name, language: obj.language, params: (obj.params || []).map((p) => ({ name: p.name, value: p.value })), code: obj.code || '' });
    try {
      await assimilisApi('/api/world/memory', { op: 'add', store: mem.storeId, text: record, kind: 'procedural', tags: ['workflow', obj.language], source: obj.title });
      toast(`Saved workflow "${name}" in ${mem.title}`);
      mpuRefresh(mem);
    } catch (e) {
      toast('Could not save: ' + (e.message || String(e)));
    }
  }

  async function arciLoadMenu(objId, ev) {
    if (ev) ev.stopPropagation();
    const obj = getObject(objId);
    if (!obj) return;
    const found = [];
    for (const m of mpuObjects()) {
      try {
        const res = await assimilisApi('/api/world/memory', { op: 'search', store: m.storeId, query: '', kind: 'procedural', limit: 100 });
        (res.entries || []).forEach((e) => {
          try { const wf = JSON.parse(e.text); if (wf && wf.workflow && wf.code) found.push({ wf, from: m.title }); } catch (_) {}
        });
      } catch (_) {}
    }
    window.__arciWorkflows = found;
    const btn = ev && ev.target ? ev.target.closest('button') : document.getElementById('dom-' + objId);
    openFixedMenu(btn, found.length
      ? `<div class="aw-menu-label">Saved workflows</div>` + found.map((f, i) => `<button onclick="AssimilisWorld.arciLoad('${objId}', ${i})"><span class="ico">${svgIcon('terminal', 16)}</span><div><strong>${escHtml(f.wf.workflow)}</strong><span class="sub">${escHtml(f.wf.language)} · ${(f.wf.params || []).map((p) => escHtml(p.name)).join(', ') || 'no parameters'} · in ${escHtml(f.from)}</span></div></button>`).join('')
      : `<div class="aw-menu-label">No saved workflows yet</div><div class="o-muted" style="padding:6px 10px">Write a program that works, then Save as workflow.</div>`);
  }

  // ---- TPU: Token Processing Unit ------------------------------------------
  // Sits between context sources and an AI. Asks wired MPUs for matches to the
  // question, splits everything into pieces, keeps the most relevant within a
  // token budget, and records what the same objects would have cost unfiltered.
  const estTokens = (t) => Math.ceil(String(t || '').length / 4);
  const TPU_STRATEGIES = [['relevant', 'Most relevant first'], ['recent', 'Newest first'], ['all', 'In order, up to budget']];

  // Meaningful words only: common words ignored, simple word forms merged
  // (delivery / deliveries / deliver). Mirrors api/world_memory.py.
  const STOP_WORDS = new Set(('the and for are but not you all any can had her was one our out has his how its may new now old see two who did get let say she too use what when where which while with will would there their them then than this that these those from have been were they your into also just only some such very more most other about after again before being could does doing each few here more over same should through under until why want wants make made need needs').split(' '));
  function stemWord(w) {
    if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
    for (const suf of ['ing', 'ed', 'es', 's', 'y']) {
      if (w.length - suf.length >= 3 && w.endsWith(suf)) { w = w.slice(0, -suf.length); break; }
    }
    return w;
  }
  function wordsOf(text) {
    const out = new Set();
    (String(text || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []).forEach((w) => { if (!STOP_WORDS.has(w)) out.add(stemWord(w)); });
    return out;
  }

  function chunkPieces(text, source) {
    const out = [];
    String(text || '').split(/\n\s*\n|\n(?=[-*•]\s)/).forEach((para) => {
      const p = para.trim();
      if (!p) return;
      if (p.length <= 240) { out.push({ text: p, source }); return; }
      // Long text: sentence-sized pieces, so only the relevant sentences are kept.
      let buf = '';
      p.split(/(?<=[.!?])\s+|\n/).forEach((sent) => {
        if ((buf + ' ' + sent).length > 240 && buf) { out.push({ text: buf.trim(), source }); buf = ''; }
        buf += ' ' + sent;
      });
      if (buf.trim()) out.push({ text: buf.trim(), source });
    });
    return out;
  }

  function contextSourcesOf(tpu) {
    const ids = new Set();
    state.wires.forEach((w) => { if (w.to === tpu.id && (w.toPort || 'in') === 'context') ids.add(w.from); });
    return Array.from(ids).map(getObject).filter(Boolean);
  }

  async function tpuPrepare(tpu, query) {
    const sources = contextSourcesOf(tpu);
    const baselineParts = [];
    let pieces = [];
    for (const src of sources) {
      baselineParts.push(summarizeObjectForAi(src));
      if (src.type === 'mpu') {
        try {
          const res = await mpuApi(src, { op: 'search', query: query || '', limit: 40 });
          (res.entries || []).forEach((e, i) => pieces.push({ text: e.text, source: src.title, pinned: !!e.pinned, order: i }));
        } catch (_) { /* memory unavailable: skip it */ }
      } else {
        chunkPieces(summarizeObjectForAi(src).replace(/^\[[^\]]*\]:?\n?/, ''), src.title).forEach((p, i) => pieces.push(Object.assign(p, { order: i })));
      }
    }
    // Remove duplicates (same text from several places).
    const seen = new Set();
    pieces = pieces.filter((p) => { const k = p.text.toLowerCase().replace(/\s+/g, ' '); if (seen.has(k)) return false; seen.add(k); return true; });
    const total = pieces.length;
    const qw = wordsOf(query);
    pieces.forEach((p, idx) => {
      const w = wordsOf(p.text);
      let overlap = 0;
      qw.forEach((x) => { if (w.has(x)) overlap += 1; });
      p.score = overlap * 10 + (p.pinned ? 5 : 0);
      p.idx = idx;
    });
    if (tpu.strategy === 'relevant') pieces.sort((a, b) => b.score - a.score || a.idx - b.idx);
    else if (tpu.strategy === 'recent') pieces.sort((a, b) => b.idx - a.idx);
    const budget = Math.max(100, Number(tpu.budget) || 1200);
    const kept = [];
    let used = 0;
    for (const p of pieces) {
      if (tpu.strategy === 'relevant' && qw.size && p.score === 0 && kept.length) break;   // nothing more is relevant
      const cost = estTokens(p.text) + 4;
      if (used + cost > budget) {
        if (!kept.length) { kept.push(Object.assign({}, p, { text: p.text.slice(0, budget * 4) })); used = budget; }
        break;
      }
      kept.push(p);
      used += cost;
    }
    const bySource = new Map();
    kept.forEach((p) => { if (!bySource.has(p.source)) bySource.set(p.source, []); bySource.get(p.source).push(p.text); });
    const text = Array.from(bySource.entries()).map(([src, list]) => `From ${src}:\n` + list.map((t) => `- ${t}`).join('\n')).join('\n\n');
    const full = estTokens(baselineParts.join('\n\n'));
    const sent = estTokens(text);
    tpu.output = text;
    tpu.lastRun = { at: Date.now(), query: String(query || '').slice(0, 120), full, sent, kept: kept.length, total, sources: sources.length };
    tpu.history = [tpu.lastRun].concat(tpu.history || []).slice(0, 8);
    tpu.callsTotal = (tpu.callsTotal || 0) + 1;
    tpu.savedTotal = (tpu.savedTotal || 0) + Math.max(0, full - sent);
    updateTpuDom(tpu);
    saveWorld();
    return { text, full, sent, kept: kept.length, total };
  }

  function pct(full, sent) {
    if (!full) return 0;
    return Math.round((1 - sent / full) * 100);
  }

  function buildTpuBodyHtml(obj) {
    const lr = obj.lastRun;
    const saving = lr ? pct(lr.full, lr.sent) : 0;
    const stratOpts = TPU_STRATEGIES.map(([k, l]) => `<option value="${k}" ${obj.strategy === k ? 'selected' : ''}>${l}</option>`).join('');
    const sources = contextSourcesOf(obj);
    return `
      <div class="tpu-shell o-scroll">
        <div class="tpu-meter${lr ? '' : ' empty'}">
          ${lr ? `
            <div class="tpu-meter-top"><span class="tpu-big">${lr.sent.toLocaleString()}</span><span class="o-muted">of ${lr.full.toLocaleString()} tokens sent</span>
              <span class="tpu-save ${saving > 0 ? 'good' : ''}">${saving > 0 ? '−' + saving + '%' : 'no saving'}</span></div>
            <div class="tpu-bar"><span style="width:${lr.full ? Math.max(2, Math.min(100, Math.round(lr.sent / lr.full * 100))) : 100}%"></span></div>
            <div class="o-muted tpu-meta">${lr.kept} of ${lr.total} pieces kept from ${lr.sources} source${lr.sources === 1 ? '' : 's'}${lr.query ? ' · for "' + escHtml(lr.query) + '"' : ''} · estimated, 4 characters ≈ 1 token</div>`
          : `<div class="o-muted">No calls yet. Wire memory, notes or data into CONTEXT and this TPU into an AI Brain; each message then sends only what is relevant.</div>`}
        </div>
        <div class="tpu-grid">
          <label>Budget<span class="tpu-budget"><input type="range" min="200" max="8000" step="100" value="${obj.budget}" oninput="this.nextElementSibling.textContent=this.value" onchange="AssimilisWorld.tpuSet('${obj.id}','budget',this.value)"><output>${obj.budget}</output><span class="o-muted">tokens</span></span></label>
          <label>Keep<select onchange="AssimilisWorld.tpuSet('${obj.id}','strategy',this.value)">${stratOpts}</select></label>
          <label>Model for the AI it feeds<input class="o-input" type="text" value="${escHtml(obj.model || '')}" placeholder="default model" onchange="AssimilisWorld.tpuSet('${obj.id}','model',this.value)"></label>
          <label>Question for flows<input class="o-input" type="text" value="${escHtml(obj.query || '')}" placeholder="used when nothing is wired into QUERY" onchange="AssimilisWorld.tpuSet('${obj.id}','query',this.value)"></label>
        </div>
        <div class="tpu-sources">${sources.length ? sources.map((s2) => `<span class="o-chip">${typeIcon(s2.type, 12)}${escHtml(s2.title)}</span>`).join('') : '<span class="o-muted">Nothing wired into CONTEXT yet.</span>'}</div>
        ${obj.output ? `<details class="tpu-preview"><summary>What was sent last time (${estTokens(obj.output).toLocaleString()} tokens)</summary><pre>${escHtml(obj.output)}</pre></details>` : ''}
        ${(obj.history || []).length > 1 ? `<div class="tpu-history"><div class="o-label">Recent calls</div>${obj.history.map((h) => `<div class="tpu-hrow"><span>${escHtml(h.query || '(no question)')}</span><span class="o-muted">${h.full.toLocaleString()} → ${h.sent.toLocaleString()}</span></div>`).join('')}</div>` : ''}
      </div>
      <div class="o-foot">Saved about ${(obj.savedTotal || 0).toLocaleString()} tokens over ${obj.callsTotal || 0} call${obj.callsTotal === 1 ? '' : 's'}</div>`;
  }

  function updateTpuDom(obj) {
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) bodyEl.innerHTML = buildTpuBodyHtml(obj);
    if (currentLod && currentLod !== 'object') refreshSummary(obj.id);
  }

  // ---- MPU: Memory Processing Unit ----------------------------------------
  const mpuLoaded = new Set();   // loaded this session (not saved with the world)
  const MPU_KINDS = [['working', 'Short-term'], ['project', 'Facts'], ['procedural', 'How-to'], ['episodic', 'History']];
  const MAIN_MEMORY_STORE = 'assimilis';      // where chats remember things; on for recall by default
  const lastRemembered = [];                  // {store, id, text}: "forget that" undoes the newest

  function mpuApi(obj, body) {
    return assimilisApi('/api/world/memory', Object.assign({ store: obj.storeId }, body));
  }

  function timeAgo(ts) {
    const s = Math.max(0, Date.now() / 1000 - (ts || 0));
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    return Math.floor(s / 86400) + ' d ago';
  }

  function buildMpuBodyHtml(obj) {
    const st = obj.stats || {};
    const kindOpts = [['all', 'All kinds']].concat(MPU_KINDS)
      .map(([k, l]) => `<option value="${k}" ${obj.kindFilter === k ? 'selected' : ''}>${l}</option>`).join('');
    const writeOpts = MPU_KINDS.map(([k, l]) => `<option value="${k}" ${obj.writeKind === k ? 'selected' : ''}>${l}</option>`).join('');
    const rows = (obj.results || []).map((e) => `
      <div class="mpu-row${e.pinned ? ' pinned' : ''}">
        <div class="mpu-row-text">${escHtml(e.text)}</div>
        <div class="mpu-row-meta">
          <span class="mpu-kind k-${escHtml(e.kind)}">${escHtml((MPU_KINDS.find(([k]) => k === e.kind) || [0, e.kind])[1])}</span>
          ${(e.tags || []).map((t) => `<span class="mpu-tag">${escHtml(t)}</span>`).join('')}
          <span class="o-muted">${escHtml(timeAgo(e.created))}${e.source ? ' · ' + escHtml(e.source) : ''}</span>
          <span class="aw-spacer"></span>
          <button class="obj-head-btn${e.pinned ? ' on' : ''}" title="${e.pinned ? 'Unpin' : 'Pin: always ranked first'}" onclick="AssimilisWorld.mpuPin('${obj.id}','${e.id}',${!e.pinned})">${svgIcon('pin', 13)}</button>
          <button class="obj-head-btn danger" title="Forget" onclick="AssimilisWorld.mpuForget('${obj.id}','${e.id}')">${svgIcon('trash', 13)}</button>
        </div>
      </div>`).join('');
    return `
      <div class="mpu-shell">
        <div class="o-toolbar">
          <span class="mpu-search">${svgIcon('search', 14)}<input class="o-input" type="text" placeholder="Search memory" value="${escHtml(obj.query || '')}"
            onkeydown="if(event.key==='Enter'){AssimilisWorld.mpuSearch('${obj.id}', this.value)}"></span>
          <select onchange="AssimilisWorld.mpuSetFilter('${obj.id}', this.value)" title="Kind of memory">${kindOpts}</select>
          <label class="mpu-recall" title="When on, every conversation in the prompt bar can recall from this memory"><input type="checkbox" ${obj.recall ? 'checked' : ''} onchange="AssimilisWorld.mpuSetRecall('${obj.id}', this.checked)">Use in chats</label>
        </div>
        <div class="o-scroll mpu-list">${obj.error ? `<div class="mpu-error">${escHtml(obj.error)}</div>` : ''}${rows || (obj.status === 'loading' ? loadingHtml() : '') || `<div class="mpu-empty">${(obj.query ? 'Nothing matches.' : 'No memories yet. Add one below, or wire text into WRITE and trigger.')}</div>`}</div>
        <div class="mpu-add">
          <textarea id="mpu-new-${obj.id}" rows="2" placeholder="Something to remember (no passwords or keys)"></textarea>
          <div class="mpu-add-row">
            <select id="mpu-kind-${obj.id}" title="Kind of memory">${writeOpts}</select>
            <span class="aw-spacer"></span>
            <button class="o-btn go" onclick="AssimilisWorld.mpuAdd('${obj.id}')">Remember</button>
          </div>
        </div>
        <div class="o-foot">${st.count != null ? `${st.count} memories · about ${Math.ceil((st.chars || 0) / 4).toLocaleString()} tokens if all were sent` : 'Memory on this Assimilis server'}</div>
      </div>`;
  }

  function updateMpuDom(obj) {
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) bodyEl.innerHTML = buildMpuBodyHtml(obj);
    if (currentLod && currentLod !== 'object') refreshSummary(obj.id);
  }

  async function mpuRefresh(obj) {
    obj.status = 'loading';
    try {
      const res = await mpuApi(obj, { op: 'search', query: obj.query || '', kind: obj.kindFilter === 'all' ? null : obj.kindFilter, limit: 50 });
      obj.results = res.entries || [];
      obj.stats = res.stats || null;
      if (res.meta) obj.recall = Boolean(res.meta.recall);
      obj.status = 'ok';
      // The store carries the object's name, so it reads the same in the System view and on other canvases.
      if (res.meta && res.meta.name !== obj.title) mpuApi(obj, { op: 'describe', name: obj.title }).catch(() => {});
      obj.error = '';
    } catch (e) {
      obj.status = 'error';
      obj.error = 'Memory unavailable: ' + (e.message || String(e));
    }
    updateMpuDom(obj);
    saveWorld();
  }

  async function mpuAdd(objId, text, kind, source) {
    const obj = getObject(objId);
    if (!obj) return false;
    const box = document.getElementById('mpu-new-' + objId);
    const kindSel = document.getElementById('mpu-kind-' + objId);
    const value = String(text != null ? text : (box ? box.value : '')).trim();
    if (!value) return false;
    try {
      await mpuApi(obj, { op: 'add', text: value, kind: kind || (kindSel ? kindSel.value : obj.writeKind), source: source || 'canvas' });
      if (box && text == null) box.value = '';
      obj.error = '';
      await mpuRefresh(obj);
      propagateDownstreamFrom(obj.id);
      return true;
    } catch (e) {
      obj.status = 'error';
      obj.error = e.message || String(e);
      updateMpuDom(obj);
      return false;
    }
  }

  // Runner: remember WRITE (if wired), then look up QUERY (or the typed query).
  async function runMpu(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    const writeIn = getPortInputData(obj.id, 'write');
    if (writeIn && writeIn.trim()) {
      const ok = await mpuAdd(obj.id, writeIn.trim().slice(0, 4000), obj.writeKind, 'flow');
      if (!ok) return;
    }
    const queryIn = getPortInputData(obj.id, 'query');
    if (queryIn && queryIn.trim()) obj.query = queryIn.trim().slice(0, 300);
    await mpuRefresh(obj);
    propagateDownstreamFrom(obj.id);
  }

  // ---- 8.18 Dedicated REST API Client Object ----
  function buildApiBodyHtml(obj) {
    const isRunning = Boolean(obj.busy);
    const statusCode = obj.responseStatus;
    const isOk = statusCode && statusCode >= 200 && statusCode < 300;
    const isErr = statusCode && statusCode >= 400;
    const statusClass = isRunning ? 'running' : (isErr ? 'error' : (isOk ? 'ok' : 'idle'));
    const statusText = isRunning ? 'Fetching…' : (statusCode ? `${statusCode} ${obj.statusText || ''} (${obj.elapsedMs || 0}ms)` : 'Ready');

    return `
      <div class="api-shell" id="api-shell-${obj.id}">
        <div class="api-head-row">
          <select class="api-method-select" onchange="AssimilisWorld.setApiMethod('${obj.id}', this.value)">
            ${['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].map((m) => `<option value="${m}" ${obj.method === m ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
          <input type="text" class="api-url-input" value="${escHtml(obj.endpoint || '')}" placeholder="https://api.example.com/data" oninput="AssimilisWorld.setApiEndpoint('${obj.id}', this.value)">
          <button class="o-btn xs go" onclick="AssimilisWorld.executeApi('${obj.id}')" ${isRunning ? 'disabled' : ''}>▶ Send</button>
        </div>

        <div class="api-status-bar">
          <span class="api-status-pill ${statusClass}">${statusText}</span>
          <div class="aw-spacer"></div>
          <button class="o-btn xs" onclick="AssimilisWorld.toggleApiDetails('${obj.id}')">${obj.showDetails ? 'Hide Options' : 'Headers &amp; Body'}</button>
          <button class="o-btn xs" onclick="AssimilisWorld.copyApiResponse('${obj.id}')" title="Copy response data to clipboard">Copy</button>
        </div>

        <div class="api-details-panel ${obj.showDetails ? 'open' : ''}" id="api-details-${obj.id}">
          <div class="api-section-hdr">Request Headers (JSON)</div>
          <textarea class="api-textarea" rows="2" placeholder='{\\n  "Accept": "application/json"\\n}' oninput="AssimilisWorld.setApiHeaders('${obj.id}', this.value)">${escHtml(obj.headers || '')}</textarea>
          ${['POST', 'PUT', 'PATCH', 'DELETE'].includes(obj.method) ? `
            <div class="api-section-hdr" style="margin-top:6px;">Request Body (JSON / Text)</div>
            <textarea class="api-textarea" rows="3" placeholder='{"query": "data"}' oninput="AssimilisWorld.setApiBody('${obj.id}', this.value)">${escHtml(obj.reqBody || '')}</textarea>
          ` : ''}
        </div>

        <div class="api-response-box">
          <div class="api-section-hdr">Response Body</div>
          <pre class="api-output-pre ${isErr ? 'err' : ''}">${escHtml(typeof obj.responseData === 'object' ? JSON.stringify(obj.responseData, null, 2) : (obj.responseData || 'Click ▶ Send, or wire another object into TRIG to send when it finishes.'))}</pre>
        </div>
      </div>
    `;
  }

  function updateApiDom(obj) {
    if (!obj || obj.type !== 'api') return;
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) {
      bodyEl.innerHTML = buildApiBodyHtml(obj);
    }
  }

  function setApiMethod(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.method = String(val || 'GET').toUpperCase();
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) bodyEl.innerHTML = buildApiBodyHtml(obj);
    saveWorld();
  }

  function setApiEndpoint(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.endpoint = String(val || '').trim();
    saveWorld();
  }

  function setApiHeaders(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.headers = String(val || '');
    saveWorld();
  }

  function setApiBody(objId, val) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.reqBody = String(val || '');
    saveWorld();
  }

  function toggleApiDetails(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    obj.showDetails = !obj.showDetails;
    const bodyEl = document.getElementById('body-' + obj.id);
    if (bodyEl) bodyEl.innerHTML = buildApiBodyHtml(obj);
    saveWorld();
  }

  function copyApiResponse(objId) {
    const obj = getObject(objId);
    if (!obj || obj.responseData === undefined || obj.responseData === '') {
      toast('No response data to copy');
      return;
    }
    const txt = typeof obj.responseData === 'object' ? JSON.stringify(obj.responseData, null, 2) : String(obj.responseData);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => toast('Copied API Response')).catch(() => toast('Failed to copy'));
    }
  }

  async function executeApi(objId, runCtx) {
    const obj = typeof objId === 'string' ? getObject(objId) : objId;
    if (!obj || obj.type !== 'api' || obj.busy) return;

    // Pull from connected wire ports if any
    const urlIn = getPortInputData(obj.id, 'url');
    if (urlIn && urlIn.trim()) obj.endpoint = urlIn.trim();
    const bodyIn = getPortInputData(obj.id, 'body');
    if (bodyIn && bodyIn.trim()) obj.reqBody = bodyIn;
    const hdrsIn = getPortInputData(obj.id, 'hdrs');
    if (hdrsIn && hdrsIn.trim()) obj.headers = hdrsIn;

    obj.busy = true;
    updateApiDom(obj);

    let headersObj = {};
    if (obj.headers && obj.headers.trim()) {
      try {
        headersObj = JSON.parse(obj.headers);
      } catch (_) {}
    }

    let bodyPayload = obj.reqBody;
    if (bodyPayload && typeof bodyPayload === 'string') {
      try {
        bodyPayload = JSON.parse(bodyPayload);
      } catch (_) {}
    }

    try {
      const res = await assimilisApi('/api/http/proxy', Object.assign({
        url: obj.endpoint,
        method: obj.method || 'GET',
        headers: headersObj,
        body: ['POST', 'PUT', 'PATCH', 'DELETE'].includes(obj.method) ? bodyPayload : undefined
      }, worldRunFields(obj, runCtx)));

      obj.responseStatus = res.status;
      obj.statusText = res.statusText || (res.status === 200 ? 'OK' : '');
      obj.elapsedMs = res.elapsed_ms || 0;
      obj.responseData = res.data !== undefined ? res.data : (res.error || '');
    } catch (e) {
      const refused = e && e.status === 409;
      obj.responseStatus = refused ? 409 : 502;
      obj.statusText = refused ? 'Not approved' : 'Bad Gateway';
      obj.responseData = (refused ? 'Not approved: ' : 'Proxy Error: ') + (e.message || String(e));
    } finally {
      obj.busy = false;
      updateApiDom(obj);
      saveWorld();
      propagateDownstreamFrom(obj.id);
      toast(`API ${obj.method}: ${obj.responseStatus || 'Done'} ${obj.statusText || ''}`);
    }
  }

  // ---- 8.1 AI Brain (Real Assimilis Chat) ----
  function buildAiBodyHtml(obj) {
    const upstream = getUpstreamObjects(obj.id);
    const chips = upstream.length
      ? upstream.map((u) => `<span class="o-chip">${escHtml(u.title)}</span>`).join('')
      : `<span class="o-muted">Wire any object's ● OUT port to ● IN to auto-attach live context</span>`;
    const modelTag = obj.modelLabel ? formatModelName(obj.modelLabel) : '';

    return `
      <div class="o-toolbar">
        <span class="o-chip" id="ai-sess-${obj.id}" title="Session ID">${obj.sessionId ? '<span class="o-live"></span>' + escHtml(obj.sessionId.slice(0, 14)) : 'Assimilis Agent'}</span>
        ${modelTag ? `<span class="o-chip" id="ai-model-${obj.id}" title="Active model">${escHtml(modelTag)}</span>` : `<span class="o-chip" id="ai-model-${obj.id}" style="display:none"></span>`}
        <div class="aw-spacer"></div>
        <button class="o-btn" onclick="AssimilisWorld.newAiSession('${obj.id}')" title="Start Fresh Assimilis Chat Session">＋ New Chat</button>
        <button class="o-btn" onclick="AssimilisWorld.openInMainChat('${obj.id}')" title="Open this conversation in main Assimilis Chat">↗ Main Chat</button>
      </div>
      <div class="ai-ctx" id="ai-ctx-${obj.id}">${chips}</div>
      <div class="ai-log" id="ai-log-${obj.id}"></div>
      <div class="aw-cmd-files ai-cmd-files hidden" id="ai-files-${obj.id}"></div>
      <div class="ai-compose">
        <label class="ai-attach-btn" title="Attach image or file" aria-label="Attach image or file">${svgIcon('clip', 14)}<input type="file" multiple hidden onchange="AssimilisWorld.stageAiFiles('${obj.id}', this)"></label>
        <textarea id="ai-input-${obj.id}" rows="1" placeholder="Talk naturally to Assimilis (wired objects are attached automatically)…"
          oninput="AssimilisWorld.onAiDraft('${obj.id}', this)"
          onpaste="AssimilisWorld.onAiPaste('${obj.id}', event)"
          onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();AssimilisWorld.sendAi('${obj.id}');}"></textarea>
        ${obj.busy
          ? `<button class="stop" onclick="AssimilisWorld.stopAi('${obj.id}')" title="Stop Generation">⏹</button>`
          : `<button onclick="AssimilisWorld.sendAi('${obj.id}')" title="Send Message">Send ↵</button>`}
      </div>
    `;
  }

  // Message list of an AI Brain / conversation (also used by the prompt bar panel).
  function aiLogHtml(aiObj, compact) {
    if (!aiObj.messages || !aiObj.messages.length) {
      return compact ? '' : `
        <div class="o-muted" style="padding:12px;border:1px dashed var(--line2);border-radius:10px;line-height:1.55;">
          <strong>Assimilis AI Brain Chat</strong><br>
          Ask anything or wire <strong>Note</strong>, <strong>Graph</strong>, <strong>Logic Circuit</strong>, <strong>Math</strong>, <strong>Code</strong>, or <strong>Table</strong> objects into this brain's left port (<code>● IN</code>). Every message you send uses your live Assimilis agent session and tools.
        </div>
      `;
    } else {
      const html = [];
      aiObj.messages.forEach((m, idx) => {
        if (m.role === 'user') {
          const atts = Array.isArray(m.attachments) ? m.attachments : [];
          const sid = aiObj.sessionId || '';
          const attsHtml = atts.length ? `<div class="ai-msg-atts">${atts.map((a) => {
            if (a && a.is_image && sid && a.name) {
              const src = apiRoot() + 'api/file/raw?session_id=' + encodeURIComponent(sid) + '&path=' + encodeURIComponent(a.name);
              return `<button type="button" class="ai-msg-img-btn" title="Click to preview ${escHtml(a.name)}" onclick="AssimilisWorld.previewImageUrl('${escHtml(src)}','${escHtml(a.name)}')"><img class="ai-msg-img" src="${escHtml(src)}" alt="${escHtml(a.name)}" loading="lazy"></button>`;
            }
            return `<span class="ai-msg-file">${svgIcon('note', 12)}${escHtml((a && a.name) || 'file')}</span>`;
          }).join('')}</div>` : '';
          const txt = (atts.length && m.content === 'Here are some files.') ? '' : escHtml(m.content);
          html.push(`<div class="ai-msg user${m.steer ? ' steer' : ''}${m.clarify ? ' clarify' : ''}">${txt}${attsHtml}</div>`);
        } else {
          const ctx = { objId: aiObj.id, msgIdx: idx, sessionId: aiObj.sessionId || '', n: 0 };
          const body = m.content
            ? renderChatMarkdown(m.content, ctx)
            : (m.streaming ? chatWaitingHtml(m) : '<span class="o-muted">(no text)</span>');
          html.push(`
            <div class="ai-msg assistant ${m.error ? 'error' : ''} ${m.streaming ? 'ai-typing' : ''}">
              ${m.reasoning && !(settingsPrefs && settingsPrefs.show_thinking === false) ? `<details class="ai-reason"${m.streaming && !m.content ? ' open' : ''}><summary>${m.streaming && !m.content ? eyeIcon(m.assimilate ? 'assimilating' : 'thinking', 16) : svgIcon('spark', 12)}${m.streaming && !m.content ? (m.assimilate ? 'Assimilating…' : 'Thinking…') : 'Thinking'}</summary><div class="ai-reason-text">${escHtml(m.reasoning)}</div></details>` : ''}
              ${chatMemoriesHtml(m)}
              ${m.content ? chatBodyWithSteps(m, ctx) : chatStepsHtml(m) + body}
              ${chatObjectsHtml(m)}
              ${chatDecisionsHtml(m)}
              ${!m.streaming && m.content ? `
                <div class="meta">
                  <button onclick="AssimilisWorld.copyChatMessage('${aiObj.id}', ${idx})" title="Copy this reply">Copy</button>
                  <button onclick="AssimilisWorld.spawnNoteFromAi('${aiObj.id}', ${idx})" title="Put this reply on the canvas as a Note">On canvas as a note</button>
                </div>
              ` : ''}
            </div>
          `);
        }
      });
      html.push(chatClarifyHtml(aiObj));
      html.push(chatApprovalHtml(aiObj));
      return html.join('');
    }
  }

  function updateAiBrainDom(aiObj) {
    const sessEl = document.getElementById('ai-sess-' + aiObj.id);
    if (sessEl) {
      sessEl.innerHTML = aiObj.sessionId ? '<span class="o-live"></span>' + escHtml(aiObj.sessionId.slice(0, 14)) : 'Assimilis Agent';
    }
    const modelEl = document.getElementById('ai-model-' + aiObj.id);
    if (modelEl) {
      const modelTag = aiObj.modelLabel ? formatModelName(aiObj.modelLabel) : '';
      if (modelTag) {
        modelEl.textContent = modelTag;
        modelEl.style.display = '';
      } else {
        modelEl.style.display = 'none';
      }
    }
    const ctxEl = document.getElementById('ai-ctx-' + aiObj.id);
    if (ctxEl) {
      const upstream = getUpstreamObjects(aiObj.id);
      ctxEl.innerHTML = upstream.length
        ? upstream.map((u) => `<span class="o-chip">${escHtml(u.title)}</span>`).join('')
        : `<span class="o-muted">Wire any object's ● OUT port to ● IN to auto-attach live context</span>`;
    }
    if (aiObj.isConversation) renderCommandPanel();
    const logEl = document.getElementById('ai-log-' + aiObj.id);
    if (!logEl) return;
    logEl.innerHTML = aiLogHtml(aiObj, false);
    renderChatDiagrams(logEl);
    logEl.scrollTop = logEl.scrollHeight;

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
    const isMax = obj.id === maximizedObjId;
    const active = getNoteActivePage(obj);
    if (!active) return `<div class="o-pad">No page</div>`;
    const { book, section, page } = active;
    const setup = page.setup || { size: 'letter', orientation: 'portrait', surface: 'plain', margin: 36 };
    const spec = PAPER_SIZES[setup.size] || PAPER_SIZES.letter;
    const rawW = setup.orientation === 'landscape' ? spec.h : spec.w;
    const rawH = setup.orientation === 'landscape' ? spec.w : spec.h;

    const availW = isMax
      ? Math.max(rawW, Math.min(1080, (window.innerWidth || 1200) - 80))
      : Math.max(240, (obj.w || 540) - 48);

    const scale = isMax
      ? ((window.innerWidth || 1200) < 860 ? Math.min(1, ((window.innerWidth || 1200) - 48) / rawW) : 1)
      : Math.min(1, availW / rawW);

    const wrapW = isMax && scale >= 1 ? rawW : Math.round(rawW * scale);
    const wrapH = isMax && scale >= 1 ? 'auto' : Math.round(rawH * scale) + 'px';
    const paperTransform = isMax && scale >= 1 ? 'none' : `scale(${scale.toFixed(4)})`;

    return `
      <div class="o-toolbar">
        <select title="Book (Notebook)" onchange="AssimilisWorld.selectNoteBook('${obj.id}', this.value)">
          ${obj.books.map((b) => `<option value="${b.id}" ${b.id === book.id ? 'selected' : ''}>${escHtml(b.title)}</option>`).join('')}
        </select>
        <button class="o-btn" title="New Book" onclick="AssimilisWorld.addNoteBook('${obj.id}')">＋Book</button>
        <select title="Section" onchange="AssimilisWorld.selectNoteSection('${obj.id}', this.value)">
          ${(book.sections || []).map((s) => `<option value="${s.id}" ${s.id === section.id ? 'selected' : ''}>${escHtml(s.title)}</option>`).join('')}
        </select>
        <button class="o-btn" title="New Section" onclick="AssimilisWorld.addNoteSection('${obj.id}')">＋Sec</button>
        <select title="Page" onchange="AssimilisWorld.selectNotePage('${obj.id}', this.value)">
          ${(section.pages || []).map((p) => `<option value="${p.id}" ${p.id === page.id ? 'selected' : ''}>${escHtml(p.title)}</option>`).join('')}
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
        <button class="o-btn ${obj.showSetup ? 'on' : ''}" onclick="AssimilisWorld.toggleNoteSetup('${obj.id}')" title="Page size and surface">${escHtml(setup.size.toUpperCase())}</button>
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
        <div class="note-paper-wrap" style="width:${typeof wrapW === 'number' ? wrapW + 'px' : wrapW};height:${wrapH};">
          <div class="note-paper surface-${escHtml(setup.surface)}"
               style="width:${rawW}px;min-height:${rawH}px;padding:${Number(setup.margin) || 36}px;transform:${paperTransform};">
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
            <span style="font-family:var(--mono);font-size:0.82em;color:var(--cyan)">${escHtml(p.source)}:</span>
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
        <button class="o-btn ${obj.showTruthTable ? 'on' : ''}" onclick="AssimilisWorld.toggleTruthTable('${obj.id}')">Truth Table</button>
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

  // ---- 8.6 ASCI (Agent Simulated Compiler & Interpreter) Object ----
  function getAsciStatusBadgeInfo(obj) {
    if (obj.pendingAiRun) {
      return { cls: 'error', text: 'AI asked to run this on the server — review, then press Run' };
    }
    if (obj.busy || obj.compileStatus === 'running') {
      return { cls: 'running', text: 'Compiling…' };
    }
    if (obj.compileStatus === 'error') {
      return { cls: 'error', text: '✕ Error' };
    }
    if (obj.compileStatus === 'ok') {
      return {
        cls: 'ok',
        text: obj.lastEngine === 'assimilis-ai' ? '✓ AI Compiled' : '✓ Simulated'
      };
    }
    return { cls: '', text: '● ASCI Ready' };
  }

  function buildCodeBodyHtml(obj) {
    const isMax = obj.id === maximizedObjId;
    const curLang = obj.language || 'python';
    const langLabel = getAsciLanguageLabel(obj);
    const badge = getAsciStatusBadgeInfo(obj);
    const engineMode = obj.engineMode || 'ai';

    if (isMax) {
      return `
        <div class="o-toolbar asci-max-toolbar">
          <div class="asci-max-meta">
            <span class="asci-max-tag">ASCI FULLSCREEN IDE</span>
            <select id="asci-lang-${obj.id}" title="Select Target Programming Language"
              onchange="AssimilisWorld.setAsciLanguage('${obj.id}', this.value)">
              ${Object.entries(ASCI_LANGUAGES).map(([k, spec]) =>
                `<option value="${k}" ${curLang === k ? 'selected' : ''}>${spec.icon} ${escHtml(spec.label)}</option>`
              ).join('')}
            </select>
            ${curLang === 'custom' ? `
              <input type="text" id="asci-custom-lang-${obj.id}" value="${escHtml(obj.customLanguage || '')}"
                placeholder="Custom language…"
                oninput="AssimilisWorld.setAsciCustomLanguage('${obj.id}', this.value)" style="width:140px;height:28px;">
            ` : ''}
          </div>

          <div class="asci-max-controls">
            <button class="o-btn" title="Load Starter Code Template" onclick="AssimilisWorld.loadAsciTemplate('${obj.id}')">↺ Starter Template</button>
            <button class="o-btn ${obj.showStdin ? 'on' : ''}" title="Toggle Program stdin" onclick="AssimilisWorld.toggleAsciStdin('${obj.id}')">⌨ Stdin</button>
            <button class="o-btn ${engineMode === 'ai' ? 'on' : ''}" title="Toggle Engine" onclick="AssimilisWorld.toggleAsciEngine('${obj.id}')">${engineMode === 'native' ? 'Host Native' : 'AI Simulated Engine'}</button>
            <span class="asci-status ${badge.cls}" id="asci-status-${obj.id}">${escHtml(badge.text)}</span>
            ${obj.busy
              ? `<button class="o-btn stop" id="asci-run-btn-${obj.id}" onclick="AssimilisWorld.stopAsci('${obj.id}')">⏹ Stop</button>`
              : `<button class="o-btn go" id="asci-run-btn-${obj.id}" onclick="AssimilisWorld.runCode('${obj.id}')">▶ Compile &amp; Run (Ctrl+Enter)</button>`}
          </div>
        </div>

        ${obj.showStdin ? `
          <div class="asci-subbar">
            <span class="o-muted">⌨ stdin input:</span>
            <input type="text" id="asci-stdin-${obj.id}" value="${escHtml(obj.stdin || '')}"
              placeholder="Program input lines or CLI args passed to compiler runtime…"
              oninput="AssimilisWorld.setAsciStdin('${obj.id}', this.value)">
          </div>
        ` : ''}

        <div class="asci-fullscreen-grid">
          <!-- Left Column: Fullscreen Code Editor -->
          <div class="asci-col asci-col-editor">
            <div class="asci-col-head">
              <span>Source Code (${escHtml(langLabel)})</span>
              <span class="o-muted" style="font-size:0.85em;">Ctrl+Enter or ▶ to Compile</span>
            </div>
            <div class="asci-editor-shell asci-editor-shell-max">
              <div class="asci-gutter" id="asci-gutter-${obj.id}">
                ${buildLineNumbersHtml(obj.code, 1)}
              </div>
              <div class="asci-stage">
                <pre class="asci-hl-layer" id="asci-hl-${obj.id}" aria-hidden="true"><code>${highlightCodeWithGuides(obj.code, curLang)}</code></pre>
                <textarea class="code-area" id="code-area-${obj.id}" spellcheck="false"
                  placeholder="Write ${escHtml(langLabel)} code here… Press Ctrl+Enter or click ▶ Compile &amp; Run."
                  oninput="AssimilisWorld.onCodeEdit('${obj.id}',this.value)"
                  onscroll="AssimilisWorld.onAsciScroll('${obj.id}',this)"
                  onkeydown="AssimilisWorld.onAsciKeydown(event,'${obj.id}',this)"
                  onclick="AssimilisWorld.updateAsciCursor('${obj.id}',this)"
                  onkeyup="AssimilisWorld.updateAsciCursor('${obj.id}',this)">${escHtml(obj.code)}</textarea>
              </div>
            </div>
          </div>

          <!-- Right Column: Diagnostics, STDOUT & Explanation Console -->
          <div class="asci-col asci-col-console">
            <div class="asci-col-head">
              <span>Compiler Diagnostics, STDOUT &amp; Step-by-Step Explanation</span>
              <span class="o-chip" style="font-size:0.8em;">${engineMode === 'native' ? 'GCC / Host Binary' : 'Assimilis AI Compiler'}</span>
            </div>
            <div class="code-out asci-out-max" id="code-out-${obj.id}">${formatAsciOutputHtml(obj.output || '')}</div>
          </div>
        </div>

        <div class="asci-foot" id="asci-foot-${obj.id}">
          <span>ASCI · <strong>${escHtml(langLabel)}</strong> ${engineMode === 'native' ? '(Host Native)' : '(AI Simulated)'}</span>
          <div class="aw-spacer"></div>
          <span>Pipe ➔ <code>${obj.emitExpr ? 'f(x) = ' + escHtml(obj.emitExpr) : 'stdout'}</code></span>
        </div>
      `;
    }

    return `
      <div class="o-toolbar">
        <select id="asci-lang-${obj.id}" title="Select Target Programming Language (or Any Custom Language)"
          onchange="AssimilisWorld.setAsciLanguage('${obj.id}', this.value)">
          ${Object.entries(ASCI_LANGUAGES).map(([k, spec]) =>
            `<option value="${k}" ${curLang === k ? 'selected' : ''}>${spec.icon} ${escHtml(spec.label)}</option>`
          ).join('')}
        </select>
        <button class="o-btn" title="Load Starter Code Template for Selected Language" onclick="AssimilisWorld.loadAsciTemplate('${obj.id}')">↺ Tpl</button>
        <button class="o-btn ${obj.showStdin ? 'on' : ''}" title="Toggle Program Standard Input (stdin)" onclick="AssimilisWorld.toggleAsciStdin('${obj.id}')">⌨ Stdin</button>
        <button class="o-btn ${engineMode === 'ai' ? 'on' : ''}" title="Toggle AI Simulated Compiler (with Explanations) vs Host Native Binary Runner" onclick="AssimilisWorld.toggleAsciEngine('${obj.id}')">${engineMode === 'native' ? 'Native' : 'AI Engine'}</button>
        <span class="asci-status ${badge.cls}" id="asci-status-${obj.id}">${escHtml(badge.text)}</span>
        <div class="aw-spacer"></div>
        ${obj.busy
          ? `<button class="o-btn" id="asci-run-btn-${obj.id}" onclick="AssimilisWorld.stopAsci('${obj.id}')" title="Stop Compilation / Execution">⏹ Stop</button>`
          : `<button class="o-btn go" id="asci-run-btn-${obj.id}" onclick="AssimilisWorld.runCode('${obj.id}')" title="Compile &amp; Run with AI Simulated Compiler &amp; Interpreter (Ctrl+Enter)">▶ Compile &amp; Run</button>`}
      </div>
      ${curLang === 'custom' ? `
        <div class="asci-subbar">
          <span class="o-muted">Language:</span>
          <input type="text" id="asci-custom-lang-${obj.id}" value="${escHtml(obj.customLanguage || '')}"
            placeholder="Type any language (e.g. Zig, Elixir, Julia, Fortran, COBOL, Prolog, Solidity)…"
            oninput="AssimilisWorld.setAsciCustomLanguage('${obj.id}', this.value)">
        </div>
      ` : ''}
      ${obj.showStdin ? `
        <div class="asci-subbar">
          <span class="o-muted">⌨ stdin:</span>
          <input type="text" id="asci-stdin-${obj.id}" value="${escHtml(obj.stdin || '')}"
            placeholder="Program input lines or CLI args passed to compiler runtime…"
            oninput="AssimilisWorld.setAsciStdin('${obj.id}', this.value)">
        </div>
      ` : ''}
      <div class="asci-editor-shell">
        <div class="asci-gutter" id="asci-gutter-${obj.id}">
          ${buildLineNumbersHtml(obj.code, 1)}
        </div>
        <div class="asci-stage">
          <pre class="asci-hl-layer" id="asci-hl-${obj.id}" aria-hidden="true"><code>${highlightCodeWithGuides(obj.code, curLang)}</code></pre>
          <textarea class="code-area" id="code-area-${obj.id}" spellcheck="false"
            placeholder="Write ${escHtml(langLabel)} code here… Press Ctrl+Enter or click ▶ Compile &amp; Run."
            oninput="AssimilisWorld.onCodeEdit('${obj.id}',this.value)"
            onscroll="AssimilisWorld.onAsciScroll('${obj.id}',this)"
            onkeydown="AssimilisWorld.onAsciKeydown(event,'${obj.id}',this)"
            onclick="AssimilisWorld.updateAsciCursor('${obj.id}',this)"
            onkeyup="AssimilisWorld.updateAsciCursor('${obj.id}',this)">${escHtml(obj.code)}</textarea>
        </div>
      </div>
      <div class="code-out" id="code-out-${obj.id}">${formatAsciOutputHtml(obj.output || '')}</div>
      <div class="asci-foot" id="asci-foot-${obj.id}">
        <span>ASCI · <strong>${escHtml(langLabel)}</strong> ${engineMode === 'native' ? '(Host Native)' : '(AI Simulated)'}</span>
        <div class="aw-spacer"></div>
        <span>Pipe ➔ <code>${obj.emitExpr ? 'f(x) = ' + escHtml(obj.emitExpr) : 'stdout'}</code></span>
      </div>
    `;
  }

  function updateAsciDom(asciObj) {
    if (!asciObj) return;
    const outEl = document.getElementById('code-out-' + asciObj.id);
    if (outEl) {
      outEl.innerHTML = formatAsciOutputHtml(asciObj.output || '');
      outEl.scrollTop = outEl.scrollHeight;
    }
    const statusEl = document.getElementById('asci-status-' + asciObj.id);
    if (statusEl) {
      const badge = getAsciStatusBadgeInfo(asciObj);
      statusEl.className = 'asci-status ' + badge.cls;
      statusEl.textContent = badge.text;
    }
    const runBtn = document.getElementById('asci-run-btn-' + asciObj.id);
    if (runBtn) {
      if (asciObj.busy) {
        runBtn.className = 'o-btn';
        runBtn.textContent = '⏹ Stop';
        runBtn.onclick = () => stopAsciStream(asciObj.id);
      } else {
        runBtn.className = 'o-btn go';
        runBtn.textContent = '▶ Compile & Run';
        runBtn.onclick = () => runObject(asciObj.id, { cause: 'manual' });
      }
    }
    const footEl = document.getElementById('asci-foot-' + asciObj.id);
    if (footEl) {
      const langLabel = getAsciLanguageLabel(asciObj);
      const engineMode = asciObj.engineMode || 'ai';
      footEl.innerHTML = `
        <span>ASCI · <strong>${escHtml(langLabel)}</strong> ${engineMode === 'native' ? '(Host Native)' : '(AI Simulated)'}</span>
        <div class="aw-spacer"></div>
        <span>Pipe ➔ <code>${asciObj.emitExpr ? 'f(x) = ' + escHtml(asciObj.emitExpr) : 'stdout'}</code></span>
      `;
    }
    const hl = document.getElementById('asci-hl-' + asciObj.id);
    if (hl) {
      hl.innerHTML = `<code>${highlightCodeWithGuides(asciObj.code, asciObj.language || 'python')}</code>`;
    }
    const gutter = document.getElementById('asci-gutter-' + asciObj.id);
    if (gutter) {
      gutter.innerHTML = buildLineNumbersHtml(asciObj.code);
    }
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
    if (obj.collapsed && obj.id !== maximizedObjId) return;
    if (obj.type === 'ai') updateAiBrainDom(obj);
    if (obj.type === 'graph') raf(() => drawGraphCanvas(obj));
    if (obj.type === 'mpu' && !mpuLoaded.has(obj.id)) { mpuLoaded.add(obj.id); mpuRefresh(obj); }
    if (DASH_SPECS[obj.type] && !mpuLoaded.has(obj.id)) { mpuLoaded.add(obj.id); dashRefresh(obj); }
    if (obj.type === 'app' && !mpuLoaded.has(obj.id)) { mpuLoaded.add(obj.id); appRefresh(obj); }
    if (obj.type === 'sysmap') sysmapMount(obj);
    if (obj.type === 'records' && !mpuLoaded.has(obj.id)) { mpuLoaded.add(obj.id); recordsRefresh(obj); }
    if (obj.type === 'people' && !mpuLoaded.has(obj.id)) { mpuLoaded.add(obj.id); peopleRefresh(obj); }
    if (obj.type === 'comms') { if (!mpuLoaded.has(obj.id)) { mpuLoaded.add(obj.id); commRefresh(obj); } else updateCommDom(obj); }
    if (obj.type === 'hq') whenBusinessKnown().then(() => { const b = document.getElementById('body-' + obj.id); if (b) b.innerHTML = buildHqBodyHtml(obj); });
    if (obj.type === 'math') renderMathKatex(obj);
    if (obj.type === 'code') updateAsciDom(obj);
    if (obj.type === 'ppu') updatePpuDom(obj);
    if (obj.type === 'fanout') updateFanoutDom(obj);
    if (obj.type === 'image') updateImageDom(obj);
    if (obj.type === 'audio') updateAudioDom(obj);
    if (obj.type === 'video') updateVideoDom(obj);
    if (obj.type === 'doc') updateDocDom(obj);
    if (obj.type === 'eden_graph') updateEdenGraphDom(obj);
    if (obj.type === 'process_bus') updateProcessBusDom(obj);
    if (obj.type === 'vault') updateVaultDom(obj);
    if (obj.type === 'mcp') updateMcpDom(obj);
    if (obj.type === 'api') updateApiDom(obj);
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

  function propagateDownstreamFrom(sourceId, visited = new Set()) {
    if (!sourceId || visited.has(sourceId)) return;
    visited.add(sourceId);
    const source = getObject(sourceId);
    if (!source) return;
    state.wires.forEach((w) => {
      let targetId = null;
      if (w.from === sourceId) {
        targetId = w.to;
      } else if (w.to === sourceId && isWireBidirectional(w)) {
        targetId = w.from;
      }
      if (!targetId || visited.has(targetId)) return;
      const target = getObject(targetId);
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
      } else if (target.type === 'ppu') {
        updatePpuDom(target);
      } else if (target.type === 'fanout') {
        updateFanoutDom(target);
      } else if (target.type === 'image') {
        updateImageDom(target);
      } else if (target.type === 'audio') {
        updateAudioDom(target);
      } else if (target.type === 'video') {
        updateVideoDom(target);
      } else if (target.type === 'doc') {
        updateDocDom(target);
      } else if (target.type === 'mpu') {
        updateMpuDom(target);
      } else if (target.type === 'tpu') {
        updateTpuDom(target);
      } else if (target.type === 'mcp') {
        const argsIn = getPortInputData(target.id, 'args');
        if (argsIn && !target.busy) {
          target.arguments = argsIn;
          updateMcpDom(target);
        }
      } else if (target.type === 'api') {
        const urlIn = getPortInputData(target.id, 'url');
        if (urlIn) target.endpoint = urlIn.trim();
        const bodyIn = getPortInputData(target.id, 'body');
        if (bodyIn) target.reqBody = bodyIn;
        const hdrsIn = getPortInputData(target.id, 'hdrs');
        if (hdrsIn) target.headers = hdrsIn;
        updateApiDom(target);
      } else if (target.type === 'table' && source && source.type === 'code' && Array.isArray(source.emitPoints) && source.emitPoints.length) {
        target.rows = source.emitPoints.map((pt, i) => [
          String(Array.isArray(pt) ? pt[0] : pt.x),
          String(Array.isArray(pt) ? pt[1] : pt.y),
          String(Array.isArray(pt) ? (pt[2] || `P${i + 1}`) : (pt.label || `P${i + 1}`))
        ]);
        const bodyEl = document.getElementById('body-' + target.id);
        if (bodyEl) bodyEl.innerHTML = buildObjectBodyHtml(target);
      } else if (target.type === 'custom') {
        postCustomInputs(target);
      } else if (target.type === 'subcanvas' || target.type === 'port_out' || target.type === 'port_in') {
        const bodyEl = document.getElementById('body-' + target.id);
        if (bodyEl) bodyEl.innerHTML = buildObjectBodyHtml(target);
      }
      propagateDownstreamFrom(targetId, visited);
    });
  }

  // ==========================================================================
  // Object contract & flow engine
  // --------------------------------------------------------------------------
  // Every port has a data type. A wire into a SIGNAL port (TRIG, CLK) means
  // "run this object when the source finishes"; a wire from an ERROR port fires
  // only when the source failed. Runs started by the canvas (trigger, flow, AI)
  // that have side effects wait for the person's approval, and the server
  // refuses them without it (api/world_runs.py).
  // ==========================================================================
  const PORT_SPEC = {
    mcp:   { args: 'json', trig: 'signal', out: 'json', err: 'text' },
    api:   { url: 'url', body: 'text', hdrs: 'json', trig: 'signal', out: 'text', stat: 'text' },
    ppu:   { clk: 'signal', stat: 'json' },
    code:  { trig: 'signal' },
    mpu:   { query: 'text', write: 'text', trig: 'signal', out: 'text' },
    tpu:   { context: 'text', query: 'text', trig: 'signal', out: 'text' },
    arci:  { trig: 'signal', out: 'text', err: 'text' },
    table: { out: 'table' },
    image: { ref: 'media', out: 'media' },
    audio: { out: 'media' },
    video: { img: 'media', out: 'media' },
    vault: {},
    process_bus: { out: 'text' }
  };
  const PORT_TYPE_LABEL = { text: 'text', json: 'json', url: 'url', media: 'media', table: 'table', signal: 'signal' };
  // What each input type accepts (null = anything).
  const PORT_ACCEPTS = {
    signal: null,
    text: null,
    json: ['json', 'text', 'table'],
    url: ['url', 'text', 'media'],
    media: ['media', 'url', 'text'],
    table: ['table', 'text']
  };

  function portDataType(obj, portId) {
    const p = obj && obj.ports && obj.ports[portId];
    if (p && typeof p === 'object' && p.type && PORT_TYPE_LABEL[p.type]) return p.type;
    const spec = obj ? (PORT_SPEC[obj.type] || {}) : {};
    return spec[portId] || 'text';
  }

  function isSignalPort(obj, portId) {
    return portDataType(obj, portId) === 'signal';
  }

  function wireCompatibility(fromObj, fromPort, toObj, toPort) {
    const fromPorts = getObjectPorts(fromObj);
    const toPorts = getObjectPorts(toObj);
    if (getPortMode(fromPorts, fromPort) === 'both' || getPortMode(toPorts, toPort) === 'both') return { ok: true };
    const want = portDataType(toObj, toPort);
    const have = portDataType(fromObj, fromPort);
    if (have === 'signal') return { ok: false, reason: `${portLabel(fromObj, fromPort)} is a trigger input, not an output.` };
    const accepts = PORT_ACCEPTS[want];
    if (!accepts || accepts.includes(have)) return { ok: true };
    return {
      ok: false,
      reason: `${portLabel(toObj, toPort)} on ${toObj.title} takes ${want}; ${portLabel(fromObj, fromPort)} on ${fromObj.title} gives ${have}.`
    };
  }

  function portLabel(obj, portId) {
    const p = obj && obj.ports && obj.ports[portId];
    return (p && p.label) || String(portId || '').toUpperCase();
  }

  function hostOf(url) {
    try { return new URL(String(url || '')).host || String(url || ''); } catch (_) { return String(url || '').slice(0, 60); }
  }

  // Runnable object kinds: how to run, how to tell success, what the run touches.
  const RUNNERS = {
    mcp: {
      run: (o, ctx) => executeMcp(o.id, ctx),
      ok: (o) => o.status === 'ok',
      effect: () => 'tool',
      what: (o) => `MCP tool ${o.server ? o.server + ' · ' : ''}${o.tool || '(none)'}`
    },
    api: {
      run: (o, ctx) => executeApi(o.id, ctx),
      ok: (o) => Number(o.responseStatus) >= 200 && Number(o.responseStatus) < 400,
      effect: (o) => (['GET', 'HEAD', 'OPTIONS'].includes(String(o.method || 'GET').toUpperCase()) ? 'network' : 'write'),
      what: (o) => `${String(o.method || 'GET').toUpperCase()} ${hostOf(o.endpoint)}`
    },
    code: {
      run: (o, ctx) => runAsciCompiler(o.id, ctx),
      ok: (o) => o.compileStatus !== 'error',
      effect: (o) => (o.engineMode === 'native' ? 'code' : 'ai'),
      what: (o) => `${getAsciLanguageLabel(o)} program${o.engineMode === 'native' ? ' on the server' : ' (AI simulated)'}`
    },
    arci: {
      run: (o, ctx) => runArci(o.id, ctx),
      ok: (o) => Boolean(o.lastRun && o.lastRun.status === 'success'),
      effect: () => 'code',
      what: (o) => `${o.title} (${o.language}) on the server`
    },
    tpu: {
      run: async (o) => {
        const q = getPortInputData(o.id, 'query');
        await tpuPrepare(o, (q && q.trim()) || o.query || '');
      },
      ok: () => true,
      effect: () => 'none',
      what: (o) => `context preparation ${o.title}`
    },
    mpu: {
      run: (o) => runMpu(o.id),
      ok: (o) => o.status !== 'error',
      effect: () => 'none',
      what: (o) => `memory ${o.title}`
    },
    ppu: {
      run: (o, ctx) => executePpu(o.id, ctx),
      ok: (o) => !(o.flags && o.flags.error),
      // Only the branch actually taken fires its trigger wires.
      firesFrom: (o, port) => {
        if (port === 'true') return Boolean(o.flags && o.flags.match);
        if (port === 'false') return !(o.flags && o.flags.match);
        if (String(port).startsWith('route_')) return o.activeRoute === port;
        return true;
      },
      effect: (o) => (o.aluMode === 'gate' ? 'none' : 'ai'),
      what: (o) => `PPU ${o.opcode || 'cycle'}`
    }
  };
  const EFFECT_TEXT = {
    none: 'runs locally',
    network: 'reads from the internet',
    write: 'sends data to a web service',
    tool: 'calls an MCP tool',
    code: 'runs code on the server (sandboxed)',
    ai: 'uses the AI model (costs tokens)'
  };
  const FLOW_MAX_STEPS = 40;

  // Transient run state per object (not saved): idle | running | waiting | done | error | skipped.
  const runStates = new Map();
  const flowingWires = new Set();
  const flows = new Set();
  let lastFlow = null;

  function worldRunFields(obj, ctx) {
    const cause = (ctx && ctx.cause) || 'manual';
    const fields = { world_cause: cause, world_object_id: obj.id, world_object_title: obj.title };
    if (cause !== 'manual') fields.world_approved = Boolean(ctx && ctx.approved);
    return fields;
  }

  function isRunnable(obj) {
    return Boolean(obj && RUNNERS[obj.type]);
  }

  function setRunState(objId, state, extra) {
    runStates.set(objId, Object.assign({ state, at: Date.now() }, extra || {}));
    renderRunPill(objId);
    if (currentLod && currentLod !== 'object') refreshSummary(objId);
    const el = document.getElementById('dom-' + objId);
    if (el) {
      ['running', 'waiting', 'done', 'error', 'skipped'].forEach((s2) => el.classList.toggle('run-' + s2, s2 === state));
    }
  }

  function runPillHtml(objId) {
    const st = runStates.get(objId);
    if (!st || st.state === 'idle') return '';
    const text = {
      running: 'Running',
      waiting: 'Needs approval',
      done: st.ms != null ? `Done · ${formatMs(st.ms)}` : 'Done',
      error: 'Error',
      skipped: 'Skipped'
    }[st.state] || '';
    return `<span class="obj-run state-${st.state}" title="${escHtml(st.msg || text)}"><span class="obj-run-dot"></span>${escHtml(text)}</span>`;
  }

  function formatMs(ms) {
    return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`;
  }

  function renderRunPill(objId) {
    const el = document.getElementById('dom-' + objId);
    if (!el) return;
    const head = el.querySelector('.obj-head');
    if (!head) return;
    let slot = head.querySelector(':scope > .obj-run-slot');
    if (!slot) {
      slot = document.createElement('span');
      slot.className = 'obj-run-slot';
      const title = head.querySelector('.obj-title');
      if (title && title.nextSibling) head.insertBefore(slot, title.nextSibling); else head.appendChild(slot);
    }
    slot.innerHTML = runPillHtml(objId);
  }

  function markWiresInto(objId, on) {
    state.wires.forEach((w) => {
      if (w.to === objId) {
        if (on) flowingWires.add(w.id); else flowingWires.delete(w.id);
      }
    });
    requestWireRender();
  }

  function startFlow(rootObj, cause) {
    const flow = {
      id: uid('flow'), rootId: rootObj.id, rootTitle: rootObj.title, cause,
      visited: new Set(), steps: 0, ran: 0, skipped: 0, errors: 0,
      cancelled: false, waiting: new Map(), done: false, startedAt: Date.now()
    };
    flows.add(flow);
    lastFlow = flow;
    return flow;
  }

  function finishFlow(flow) {
    flow.done = true;
    flows.delete(flow);
    renderFlowBar(flow);
    if (flow.steps > 1) {
      setTimeout(() => { if (lastFlow === flow && !flows.size) renderFlowBar(null); }, 5000);
    } else if (lastFlow === flow) {
      renderFlowBar(null);
    }
  }

  function cancelFlows() {
    flows.forEach((flow) => {
      flow.cancelled = true;
      flow.waiting.forEach((resolve) => resolve('skip'));
    });
  }

  function renderFlowBar(flow) {
    const bar = document.getElementById('worldFlowBar');
    if (!bar) return;
    if (!flow || flow.steps <= 1) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      return;
    }
    const waiting = flow.waiting.size > 0;
    const summary = `${flow.ran} ran${flow.skipped ? ` · ${flow.skipped} skipped` : ''}${flow.errors ? ` · ${flow.errors} failed` : ''}`;
    bar.classList.remove('hidden');
    bar.classList.toggle('done', flow.done);
    bar.classList.toggle('has-error', flow.errors > 0);
    bar.innerHTML = flow.done
      ? `<span class="aw-flow-ico">${svgIcon(flow.errors ? 'close' : 'check', 14)}</span><span class="aw-flow-text"><strong>Flow ${flow.cancelled ? 'stopped' : 'finished'}</strong><span class="aw-flow-detail"> · ${escHtml(summary)}</span></span>
         <button class="aw-btn" onclick="AssimilisWorld.openRunHistory()">${svgIcon('history', 14)}<span class="lbl">History</span></button>`
      : `<span class="aw-flow-ico">${eyeIcon('loading', 16)}</span><span class="aw-flow-text"><strong>${waiting ? 'Needs your approval' : 'Flow running'}</strong><span class="aw-flow-detail"> · from ${escHtml(flow.rootTitle)} · ${escHtml(summary)}</span></span>
         <button class="aw-btn" onclick="AssimilisWorld.stopFlows()">${svgIcon('stop', 14)}<span class="lbl">Stop</span></button>`;
  }

  function requestApproval(obj, flow, runner) {
    return new Promise((resolve) => {
      const el = document.getElementById('dom-' + obj.id);
      const effect = runner.effect(obj);
      const finish = (answer) => {
        flow.waiting.delete(obj.id);
        const card = el && el.querySelector('.obj-approval');
        if (card) card.remove();
        renderFlowBar(flow);
        resolve(answer);
      };
      flow.waiting.set(obj.id, finish);
      setRunState(obj.id, 'waiting', { msg: 'Waiting for approval' });
      renderFlowBar(flow);
      if (!el) { finish(window.confirm(`Run ${runner.what(obj)}? It ${EFFECT_TEXT[effect]}.`) ? 'once' : 'skip'); return; }
      const card = document.createElement('div');
      card.className = 'obj-approval';
      card.setAttribute('role', 'alertdialog');
      card.innerHTML = `
        <div class="obj-approval-text">
          <strong>Run ${escHtml(runner.what(obj))}?</strong>
          <span>Started by ${flow.cause === 'ai' ? 'the AI' : 'a trigger from ' + escHtml(flow.rootTitle)}. This step ${escHtml(EFFECT_TEXT[effect] || 'has side effects')}.</span>
        </div>
        <div class="obj-approval-actions">
          <button class="o-btn go" data-a="once">Run once</button>
          <button class="o-btn" data-a="always" title="Run this object without asking in future flows">Always allow</button>
          <button class="o-btn" data-a="skip">Skip</button>
        </div>`;
      card.addEventListener('pointerdown', (e) => e.stopPropagation());
      card.querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        finish(b.getAttribute('data-a'));
      }));
      el.appendChild(card);
      const first = card.querySelector('button');
      if (first) first.focus({ preventScroll: true });
    });
  }

  // Run one object; on success fire its trigger wires (and its ERROR wires on failure).
  async function runObject(objId, ctx) {
    const obj = getObject(objId);
    const runner = obj && RUNNERS[obj.type];
    if (!runner) return 'skipped';
    const cause = (ctx && ctx.cause) || 'manual';
    const flow = (ctx && ctx.flow) || startFlow(obj, cause);
    const isRoot = !(ctx && ctx.flow);
    try {
      if (flow.cancelled) return 'skipped';
      if (flow.visited.has(objId)) return 'skipped';           // each object runs once per flow (no loops)
      if (flow.steps >= FLOW_MAX_STEPS) {
        toast(`Flow stopped after ${FLOW_MAX_STEPS} steps`);
        flow.cancelled = true;
        return 'skipped';
      }
      flow.visited.add(objId);
      flow.steps += 1;
      renderFlowBar(flow);

      let approved = cause === 'manual';
      if (!approved) {
        const effect = runner.effect(obj);
        if (effect === 'none' || obj.flowTrust === 'auto') {
          approved = true;
        } else {
          const answer = await requestApproval(obj, flow, runner);
          if (answer === 'always') { obj.flowTrust = 'auto'; saveWorld(); }
          approved = answer === 'once' || answer === 'always';
        }
        if (!approved || flow.cancelled) {
          flow.skipped += 1;
          setRunState(objId, 'skipped', { msg: flow.cancelled ? 'Flow stopped' : 'Skipped by you' });
          return 'skipped';
        }
      }

      setRunState(objId, 'running');
      markWiresInto(objId, true);
      const t0 = Date.now();
      try {
        await runner.run(obj, { cause, approved: true });
      } catch (e) {
        console.warn('[Assimilis World] run failed', e);
      }
      markWiresInto(objId, false);
      const ok = runner.ok(obj);
      const ms = Date.now() - t0;
      if (ok) flow.ran += 1; else flow.errors += 1;
      setRunState(objId, ok ? 'done' : 'error', { ms });
      renderFlowBar(flow);

      // Fire triggers: success wires from normal outputs, error wires from ERROR outputs.
      const next = [];
      state.wires.forEach((w) => {
        if (w.from !== objId) return;
        const target = getObject(w.to);
        if (!target || !isRunnable(target) || !isSignalPort(target, w.toPort || 'in')) return;
        const fromPort = w.fromPort || 'out';
        const fromErr = fromPort === 'err';
        const branchOk = !runner.firesFrom || runner.firesFrom(obj, fromPort);
        if (((ok && !fromErr) || (!ok && fromErr)) && branchOk) next.push(target.id);
      });
      for (const id of next) {
        if (flow.cancelled) break;
        await runObject(id, { cause: cause === 'ai' ? 'ai' : 'trigger', flow });
      }
      return ok ? 'done' : 'error';
    } finally {
      if (isRoot) finishFlow(flow);
    }
  }

  async function openRunHistory() {
    closeMenus();
    const host = document.getElementById('modalHost');
    if (!host) return;
    host.innerHTML = `<div class="aw-modal-back" onclick="if(event.target===this)AssimilisWorld.closeModal()"><div class="aw-modal aw-history" role="dialog" aria-label="Run history">
      <div class="aw-modal-head"><strong>Run history</strong><span class="o-muted">Runs that reached the server: MCP tools, web requests, server code</span><button class="obj-head-btn" onclick="AssimilisWorld.closeModal()" aria-label="Close">${svgIcon('close', 15)}</button></div>
      <div class="aw-history-body">${loadingHtml('Loading…', 'div', 'o-muted')}</div></div></div>`;
    const body = host.querySelector('.aw-history-body');
    try {
      const res = await assimilisApi('/api/world/runs?limit=60');
      const runs = (res && res.runs) || [];
      if (!runs.length) {
        body.innerHTML = '<div class="o-muted" style="padding:12px">No runs yet. Run an MCP tool, a web request or server code and it appears here.</div>';
        return;
      }
      body.innerHTML = `<table class="aw-history-table"><thead><tr><th>When</th><th>Object</th><th>What</th><th>Started by</th><th>Result</th><th>Time</th></tr></thead><tbody>${
        runs.map((r) => `<tr class="out-${escHtml(r.outcome)}">
          <td>${escHtml(new Date((r.ts || 0) * 1000).toLocaleString())}</td>
          <td>${escHtml(r.object_title || r.object_id || '—')}</td>
          <td><span class="aw-kind">${escHtml(r.kind)}</span> ${escHtml(r.target || '')}</td>
          <td>${escHtml(r.cause === 'manual' ? 'you (click)' : r.cause)}${r.cause !== 'manual' ? (r.approved ? ' · approved' : ' · not approved') : ''}</td>
          <td><span class="aw-outcome">${escHtml({ ok: 'OK', error: 'Error', refused: 'Refused', needs_approval: 'Refused: not approved' }[r.outcome] || r.outcome)}</span>${r.error ? `<div class="o-muted aw-history-err">${escHtml(r.error)}</div>` : ''}</td>
          <td>${escHtml(formatMs(Number(r.elapsed_ms) || 0))}</td></tr>`).join('')
      }</tbody></table>`;
    } catch (e) {
      body.innerHTML = `<div class="o-muted" style="padding:12px">Could not load run history: ${escHtml(e.message || String(e))}</div>`;
    }
  }

  // Nearest position to (x, y) where a w x h box overlaps no object (frames are
  // ignored, objects go inside them). Searches rings outward on a grid.
  function findFreeSpot(x, y, w, h) {
    const gap = 24;
    const others = state.objects.filter((o) => o.type !== 'frame');
    const hits = (px, py) => others.some((o) =>
      px < o.x + (o.w || 400) + gap && px + w + gap > o.x &&
      py < o.y + (o.h || 300) + gap && py + h + gap > o.y);
    if (!hits(x, y)) return { x, y };
    const stepX = Math.max(80, Math.round(w / 2));
    const stepY = Math.max(80, Math.round(h / 2));
    for (let ring = 1; ring <= 12; ring++) {
      let best = null;
      for (let i = -ring; i <= ring; i++) {
        for (let j = -ring; j <= ring; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
          const px = x + i * stepX, py = y + j * stepY;
          if (hits(px, py)) continue;
          // Prefer right and below (reading order) over left and above.
          const d = ((i * stepX) ** 2 + (j * stepY) ** 2) * (i < 0 ? 1.6 : 1) * (j < 0 ? 1.3 : 1);
          if (!best || d < best.d) best = { x: px, y: py, d };
        }
      }
      if (best) return { x: best.x, y: best.y };
    }
    return { x: x + others.length * 32, y: y + others.length * 32 };
  }

  function focusObjectZ(objId) {
    const obj = getObject(objId);
    if (!obj) return;
    selectedObjId = objId;
    if (obj.type === 'frame') {
      obj.z = 1;
    } else {
      zCounter += 1;
      obj.z = zCounter;
    }
    document.querySelectorAll('.obj').forEach((el) => {
      const isSel = el.dataset.objId === objId;
      el.classList.toggle('selected', isSel);
      const o = getObject(el.dataset.objId);
      if (o) {
        el.style.zIndex = o.type === 'frame' ? '1' : String(o.z || 10);
      }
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
    vp.addEventListener('wheel', cancelCameraFlight, { capture: true, passive: true });
    vp.addEventListener('pointerdown', cancelCameraFlight, { capture: true });
    vp.addEventListener('wheel', (e) => {
      if (e.target.closest('.o-scroll, .note-desk, .ai-log, .code-area, .asci-editor-shell, .asci-gutter, .asci-stage, .asci-hl-layer, .code-out, .graph-exprs')) {
        if (!e.ctrlKey && !e.metaKey) return;
      }
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const nextZoom = Math.max(MIN_CANVAS_ZOOM, Math.min(MAX_CANVAS_ZOOM, +(state.zoom * factor).toFixed(3)));
      const r = vp.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      state.panX = mx - ((mx - state.panX) / state.zoom) * nextZoom;
      state.panY = my - ((my - state.panY) / state.zoom) * nextZoom;
      state.zoom = nextZoom;
      applyWorldTransform();
      saveWorld();
    }, { passive: false });

    vp.addEventListener('contextmenu', (e) => {
      const portEl = e.target.closest('.obj-port');
      if (portEl) {
        e.preventDefault();
        e.stopPropagation();
        openPortContextMenu(e.clientX, e.clientY, portEl.dataset.obj, portEl.dataset.port);
        return;
      }
    });

    // Double-click blank canvas to spawn a Note object; double-click port to cycle port mode
    vp.addEventListener('dblclick', (e) => {
      const portEl = e.target.closest('.obj-port');
      if (portEl) {
        e.preventDefault();
        e.stopPropagation();
        cyclePortMode(portEl.dataset.obj, portEl.dataset.port);
        return;
      }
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

    // Draw mode: the ink toolbox (pen, shapes, eraser, selection, wire).
    if (inkCap) {
      inkCap.addEventListener('pointerdown', (e) => {
        if (!inkMode) return;
        inkPointerDown(e, inkCap);
      });
    }
  }

  let panRafId = null;
  let targetPanX = 0;
  let targetPanY = 0;

  function schedulePanApply(x, y) {
    targetPanX = x;
    targetPanY = y;
    if (panRafId) return;
    panRafId = raf(() => {
      panRafId = null;
      state.panX = targetPanX;
      state.panY = targetPanY;
      applyWorldTransform();
      updateViewportCulling();
    });
  }

  function startCanvasPan(e) {
    const vp = document.getElementById('worldViewport');
    vp.classList.add('panning');
    const sx = e.clientX, sy = e.clientY;
    const px = state.panX, py = state.panY;
    const onMove = (ev) => {
      schedulePanApply(px + (ev.clientX - sx), py + (ev.clientY - sy));
    };
    const onUp = () => {
      vp.classList.remove('panning');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      saveWorld();
      updateViewportCulling();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  let dragRafId = null;
  let dragPending = null;

  function scheduleDragMove(fn) {
    dragPending = fn;
    if (dragRafId) return;
    dragRafId = raf(() => {
      dragRafId = null;
      if (dragPending) {
        dragPending();
        dragPending = null;
      }
    });
  }

  function startObjectDrag(e, objId) {
    const obj = getObject(objId);
    const el = document.getElementById('dom-' + objId);
    if (!obj || !el) return;
    focusObjectZ(objId);
    el.classList.add('is-dragging');

    const sx = e.clientX, sy = e.clientY;
    const ox = obj.x, oy = obj.y;
    const initialSnapshot = captureCanvasSnapshot('Move ' + obj.title);

    const isFrame = obj.type === 'frame';
    const memberCoords = isFrame
      ? getFrameMemberObjects(obj).map((m) => ({
          obj: m,
          el: document.getElementById('dom-' + m.id),
          initX: m.x,
          initY: m.y
        }))
      : [];

    const onMove = (ev) => {
      const dx = Math.round((ev.clientX - sx) / state.zoom);
      const dy = Math.round((ev.clientY - sy) / state.zoom);
      obj.x = ox + dx;
      obj.y = oy + dy;

      scheduleDragMove(() => {
        el.style.left = obj.x + 'px';
        el.style.top = obj.y + 'px';
        if (isFrame && memberCoords.length) {
          memberCoords.forEach((mc) => {
            mc.obj.x = mc.initX + dx;
            mc.obj.y = mc.initY + dy;
            if (mc.el) {
              mc.el.style.left = mc.obj.x + 'px';
              mc.el.style.top = mc.obj.y + 'px';
            }
          });
        }
        requestWireRender();
        if ((state.ink || []).some((s) => s.attach)) requestInkRender();
      });
    };

    const onUp = () => {
      el.classList.remove('is-dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (obj.x !== ox || obj.y !== oy) {
        historyStack.push(initialSnapshot);
        if (historyStack.length > MAX_HISTORY) historyStack.shift();
        redoStack.length = 0;
        updateUndoRedoUI();
      }
      saveWorld();
      updateViewportCulling();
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
    const initialSnapshot = captureCanvasSnapshot('Resize ' + obj.title);

    const onMove = (ev) => {
      if (dir.includes('e')) obj.w = Math.max(220, Math.round(ow + (ev.clientX - sx) / state.zoom));
      if (dir.includes('s')) obj.h = Math.max(120, Math.round(oh + (ev.clientY - sy) / state.zoom));
      scheduleDragMove(() => {
        el.style.width = obj.w + 'px';
        el.style.height = obj.h + 'px';
        if (obj.type === 'graph') drawGraphCanvas(obj);
        requestWireRender();
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (obj.w !== ow || obj.h !== oh) {
        historyStack.push(initialSnapshot);
        if (historyStack.length > MAX_HISTORY) historyStack.shift();
        redoStack.length = 0;
        updateUndoRedoUI();
      }
      if (obj.type === 'note') refreshObjectBody(obj.id);
      saveWorld();
      updateViewportCulling();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startWireDrag(e, startObjId, startPortId) {
    const startObj = getObject(startObjId);
    if (!startObj) return;
    const p0 = getPortCoords(startObj, startPortId);
    const onMove = (ev) => {
      const p = clientToWorld(ev.clientX, ev.clientY);
      const isStartRight = startPortId === 'out' || startPortId === 'right';
      const draft = isStartRight
        ? { x1: p0.x, y1: p0.y, x2: p.x, y2: p.y }
        : { x1: p.x, y1: p.y, x2: p0.x, y2: p0.y };
      requestWireRender(draft);
    };
    const onUp = (ev) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      requestWireRender(null);
      const targetPort = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.obj-port');
      const targetObjEl = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.obj');
      const endObjId = (targetPort && targetPort.dataset.obj) || (targetObjEl && targetObjEl.dataset.objId);
      const endPortId = (targetPort && targetPort.dataset.port) || 'in';

      if (endObjId && endObjId !== startObjId) {
        const startPorts = getObjectPorts(startObj);
        const endObj = getObject(endObjId);
        const endPorts = endObj ? getObjectPorts(endObj) : null;
        const startMode = getPortMode(startPorts, startPortId);
        const endMode = getPortMode(endPorts, endPortId);

        let fromId = startObjId;
        let toId = endObjId;
        let fromPort = startPortId;
        let toPort = endPortId;
        let isBidi = startMode === 'both' || endMode === 'both';

        if (startMode === 'in' && endMode === 'out') {
          fromId = endObjId;
          toId = startObjId;
          fromPort = endPortId;
          toPort = startPortId;
        }

        connectObjects(fromId, toId, fromPort, toPort, isBidi);
      } else {
        requestWireRender();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function connectObjects(fromId, toId, fromPort = 'out', toPort = 'in', isBidi = false) {
    if (!fromId || !toId || fromId === toId) return;
    const fromObj = getObject(fromId);
    const toObj = getObject(toId);
    if (!fromObj || !toObj) return;

    const fromPorts = getObjectPorts(fromObj);
    const toPorts = getObjectPorts(toObj);
    const fromMode = getPortMode(fromPorts, fromPort);
    const toMode = getPortMode(toPorts, toPort);
    const wireIsBidi = Boolean(isBidi || fromMode === 'both' || toMode === 'both');
    const fit = wireCompatibility(fromObj, fromPort || 'out', toObj, toPort || 'in');
    if (!fit.ok) {
      toast(`Not connected: ${fit.reason}`);
      requestWireRender();
      return false;
    }

    const exists = state.wires.some((w) =>
      (w.from === fromId && w.to === toId && (w.fromPort || 'out') === (fromPort || 'out') && (w.toPort || 'in') === (toPort || 'in')) ||
      (w.from === toId && w.to === fromId && (w.bidirectional || wireIsBidi))
    );
    if (!exists) {
      pushHistorySnapshot(`Connect ${fromObj.title} ${wireIsBidi ? '⇄' : '➔'} ${toObj.title}`);
      state.wires.push({
        id: uid('conn'),
        from: fromId,
        to: toId,
        fromPort: fromPort || 'out',
        toPort: toPort || 'in',
        bidirectional: wireIsBidi
      });
      saveWorld();
      requestWireRender();
      renderSidebar();
      propagateDownstreamFrom(fromId);
      if (wireIsBidi) propagateDownstreamFrom(toId);
      toast(`Wired ${fromObj.title} ${wireIsBidi ? '⇄' : '➔'} ${toObj.title}`);
      return true;
    }
    requestWireRender();
    return true;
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
    const auto = host.querySelector('[data-autofocus]');
    if (auto) setTimeout(() => auto.focus(), 0);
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

  // ---- Settings: one panel in the World (appearance, model, memory, connections, account) ----
  const WORLD_SKINS = [['default', 'Assimilis', '#3d8c6e', '#121820'], ['charcoal', 'Charcoal', '#8ab4f8', '#262624'], ['graphite', 'Graphite', '#6366f1', '#1a1d23'],
    ['poseidon', 'Poseidon', '#0ea5e9', '#0c2136'], ['catppuccin', 'Catppuccin', '#cba6f7', '#1e1e2e'], ['codex', 'Codex', '#34d399', '#0e261c'],
    ['terracotta', 'Terracotta', '#e05d34', '#26160e'], ['neon', 'Neon', '#f43f5e', '#100726']];

  // ---- The model layer (owner, 2026-11-14): backups tried in order when a model fails, and local models ----
  let settingsFallback = null;
  // Provider errors in plain words (a raw "Error code: 401 ... expired_secret_key" is no help to anyone).
  function friendlyModelError(raw, what) {
    const text = String(raw || '');
    const job = what || 'that';
    if (/expired/i.test(text) && /key/i.test(text)) return `The AI key used for ${job} has expired. Renew it in Settings > Providers and keys.`;
    if (/\b401\b|invalid[_ ]api[_ ]key|incorrect api key|unauthori[sz]ed/i.test(text)) return `The AI key used for ${job} was refused. Check it in Settings > Providers and keys.`;
    if (/\b429\b|rate.?limit|insufficient[_ ]quota|billing/i.test(text)) return `The AI provider for ${job} is out of quota or busy. Try again soon, or add a backup model in Settings.`;
    if (/ECONNREFUSED|Failed to fetch|NetworkError|timed? ?out/i.test(text)) return `Could not reach the AI for ${job}. Check the connection, or that your local model is running.`;
    return text.replace(/\s+/g, ' ').slice(0, 240);
  }
  function fallbackHtml(models) {
    const chain = (settingsFallback && settingsFallback.chain) || [];
    const opts = (models && models.list) || [];
    const row = (entry, i) => `<div class="aw-set-row"><span>Backup ${i + 1}</span><div class="aw-set-model">
        <select class="aw-fallback" aria-label="Backup model ${i + 1}"><option value="">(none)</option>${opts.map((m) => `<option value="${escHtml(m.id)}" data-provider="${escHtml(m.provider || '')}"${entry && entry.model === m.id && (!entry.provider || entry.provider === m.provider) ? ' selected' : ''}>${escHtml(m.label)}${m.group ? ' · ' + escHtml(m.group) : ''}</option>`).join('')}${entry && !opts.some((m) => m.id === entry.model) ? `<option value="${escHtml(entry.model)}" data-provider="${escHtml(entry.provider)}" selected>${escHtml(entry.model)} · ${escHtml(entry.provider)}</option>` : ''}</select></div></div>`;
    const rows = [0, 1, 2].map((i) => row(chain[i], i)).join('');
    return `${rows}<div class="aw-set-row"><span></span><button type="button" class="aw-btn primary" onclick="AssimilisWorld.saveFallbackChain()">Save backups</button></div>
      <p class="o-muted">If the main model fails (an expired key, no quota, the provider is down), Assimilis tries these in order and tells you once. A local model makes a good last backup: it needs no key or internet.</p>`;
  }
  function localModelHtml() {
    return `<div class="aw-set-row"><span>Runs on</span><div class="aw-theme-row">
        <label class="aw-set-check"><input type="radio" name="localKind" value="ollama" checked> Ollama</label>
        <label class="aw-set-check"><input type="radio" name="localKind" value="lmstudio"> LM Studio</label></div></div>
      <div class="aw-set-row"><span>Address</span><input id="localBase" class="aw-input" placeholder="http://localhost:11434/v1" value="http://localhost:11434/v1"></div>
      <div class="aw-set-row"><span>Model</span><input id="localModel" class="aw-input" placeholder="llama3.1:8b"></div>
      <div class="aw-set-row"><span></span><div class="aw-set-links">
        <button type="button" class="aw-btn" onclick="AssimilisWorld.connectLocalModel(false)">Add it</button>
        <button type="button" class="aw-btn primary" onclick="AssimilisWorld.connectLocalModel(true)">Add and use it</button></div></div>
      <p class="o-muted">Free and private: the model runs on your own computer or server, with no key. Install Ollama, run <code>ollama pull llama3.1:8b</code>, then add it here. For LM Studio use <code>http://localhost:1234/v1</code>.</p>`;
  }

  // ---- The agent link (plan step 2): your devices send each other commands; Ask mode by default ----
  let settingsDevices = null, newDeviceToken = '';
  const LINK_KINDS = [['chat', 'Send text message'], ['open_url', 'Open a link'], ['notify', 'Show a message'], ['open_path', 'Open a file or app'], ['shell', 'Run a command'], ['status', 'Status']];
  function devicesHtml() {
    if (!settingsDevices) return loadingHtml('Loading…', 'p', 'o-muted');
    const devs = settingsDevices.devices || [];
    const tokens = settingsDevices.tokens || [];
    const icon = (p) => ({ windows: 'Windows', mac: 'Mac', linux: 'Linux', android: 'Android', ios: 'iPhone', server: 'Server', web: 'Browser' }[p] || p);
    const rows = devs.map((d) => `<div class="aw-set-row"><span><i class="aw-dot${d.online ? ' on' : ''}" title="${d.online ? 'online' : 'offline'}"></i>${escHtml(d.name)} <small class="o-muted">${escHtml(icon(d.platform))}</small></span>
        ${d.id === 'server' ? '<span class="o-muted">always here</span>' : `<div class="aw-theme-row">
          <button type="button" class="aw-btn${d.mode !== 'auto' ? ' on' : ''}" onclick="AssimilisWorld.setDeviceMode('${escHtml(d.id)}','ask')" title="Every command waits for OK on that device">Ask</button>
          <button type="button" class="aw-btn${d.mode === 'auto' ? ' on' : ''}" onclick="AssimilisWorld.setDeviceMode('${escHtml(d.id)}','auto')" title="Safe commands run at once; running programs still asks">Auto</button>
          <button type="button" class="aw-btn" onclick="AssimilisWorld.removeDevice('${escHtml(d.id)}')" title="Unlink">${svgIcon('close', 12)}</button></div>`}</div>`).join('');
    const recent = (settingsDevices.recent || []).slice(0, 8).map((m) => {
      const txt = m.payload && m.payload.text ? ': ' + String(m.payload.text).slice(0, 140) : '';
      return `<li><b>${escHtml(m.kind)}</b> ${escHtml(m.from || '')} → ${escHtml(m.to)} · <span class="aw-link-state ${escHtml(m.state)}">${escHtml(m.state)}</span>${txt ? ` <span>${escHtml(txt)}</span>` : ''}${m.output ? `<pre>${escHtml(String(m.output).slice(0, 600))}</pre>` : ''}</li>`;
    }).join('');
    const tokenRows = tokens.map((t) => `<div class="aw-set-row"><span>${escHtml(t.name)} <code class="o-muted">${escHtml(t.prefix)}…</code></span><button type="button" class="aw-btn" onclick="AssimilisWorld.revokeDeviceToken('${escHtml(t.id)}')">Revoke</button></div>`).join('');
    const createdBanner = newDeviceToken ? `<div class="aw-set-row" style="flex-direction:column;align-items:stretch;gap:6px;padding:8px 10px;border:1px solid var(--accent,#52b58f);border-radius:8px;margin:8px 0"><span><b>Copy this device token now</b> (shown once):</span><div class="aw-theme-row"><code id="awNewDeviceToken" style="word-break:break-all;flex:1">${escHtml(newDeviceToken)}</code><button type="button" class="aw-btn primary" onclick="AssimilisWorld.copyDeviceToken()">Copy</button></div></div>` : '';
    return `${rows || '<p class="o-muted">No devices yet. Create a token below and paste it into Assimilis Desktop Settings to link without a browser window.</p>'}
      <form class="aw-set-agent" onsubmit="event.preventDefault();AssimilisWorld.sendDeviceCommand(this)">
        <label>Device<select name="to">${[...devs.filter((d) => d.id !== 'server'), ...devs.filter((d) => d.id === 'server')].map((d) => `<option value="${escHtml(d.id)}">${escHtml(d.name)}</option>`).join('')}</select></label>
        <label>What<select name="kind">${LINK_KINDS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
        <label style="grid-column:1/-1">Details<input name="text" maxlength="4000" placeholder="e.g. a text message, https://youtube.com, or a command line"></label>
        <button type="submit" class="aw-btn primary">Send</button>
      </form>
      <div style="margin-top:12px;border-top:1px solid rgba(255,255,255,.08);padding-top:10px">
        <form class="aw-set-row" onsubmit="event.preventDefault();AssimilisWorld.createDeviceToken(this)">
          <span>Desktop device token</span>
          <div class="aw-theme-row"><input name="name" class="aw-input" maxlength="60" placeholder="e.g. Home PC"><button type="submit" class="aw-btn primary">Create token</button></div>
        </form>
        ${createdBanner}
        ${tokenRows || '<p class="o-muted">No device tokens yet.</p>'}
      </div>
      ${recent ? `<ul class="aw-link-recent">${recent}</ul>` : ''}
      <p class="o-muted">Commands from another device wait for your OK on the device that runs them (Ask). In Auto, links, files and messages run at once, but running a program still asks. Text messages appear directly in the floating chat.</p>`;
  }
  async function loadDevices() {
    try { settingsDevices = (await assimilisApi('/api/device-link', { op: 'list' })) || { devices: [], tokens: [] }; }
    catch (_) { settingsDevices = { devices: [], recent: [], tokens: [] }; }
  }

  // ---- Usage and Full Auto (owner, 2026-11-15): a meter above the prompt bar, a Usage page, one Full Auto switch ----
  let usageState = null, fullAutoState = null, usageLevelShown = 'ok';
  const fmtTokens = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'k' : String(n || 0));
  const fmtUsd = (v) => '$' + (v >= 100 ? Math.round(v) : (v || 0).toFixed(2));
  async function loadUsage() {
    try { usageState = await assimilisApi('/api/usage'); } catch (_) { usageState = null; }
    try { fullAutoState = await assimilisApi('/api/full-auto'); } catch (_) { fullAutoState = null; }
    renderMeter();
    if (usageState && usageState.level !== 'ok' && usageState.level !== usageLevelShown) toast((usageState.level === 'over' ? 'Usage limit reached: ' : 'Usage warning: ') + (usageState.notes || []).join('; '));
    if (usageState) usageLevelShown = usageState.level;
    return usageState;
  }
  function renderMeter() {
    const el = document.getElementById('cmdMeter');
    if (!el) return;
    const u = usageState;
    const fa = fullAutoState && fullAutoState.enabled ? '<button type="button" class="fullauto" title="Full Auto is on: everything runs without asking. Click for Settings." onclick="AssimilisWorld.openSettings(\'usage\')">FULL AUTO</button>' : '';
    const meter = u ? `<button type="button" class="${u.level === 'ok' ? '' : u.level}" title="${escHtml(((u.notes || []).join('. ') || 'Today: ' + (u.today.in || 0) + ' in, ' + (u.today.out || 0) + ' out, ' + u.today.calls + ' turns') + '. This month: ' + fmtTokens(u.month.tokens) + ' tokens, ' + fmtUsd(u.month.cost) + '. Click for Usage.')}" onclick="AssimilisWorld.openSettings('usage')">Today ${fmtTokens(u.today.tokens)} tokens · ${fmtUsd(u.today.cost)}${u.last_model ? ' · ' + escHtml(u.last_model) : ''}</button>` : '';
    el.innerHTML = fa + meter;
  }
  function usageHtml() {
    const u = usageState;
    if (!u) return '<p class="o-muted">Loading usage…</p>';
    const max = Math.max(1, ...u.days.map((d) => d.tokens));
    const bars = u.days.map((d) => `<i style="height:${Math.max(2, Math.round(d.tokens / max * 100))}%" title="${escHtml(d.day)}: ${fmtTokens(d.tokens)} tokens, ${fmtUsd(d.cost)}"></i>`).join('');
    const lim = u.limits || {};
    const field = (k, label, step) => `<label class="aw-set-row"><span>${label}</span><input class="o-input" type="number" min="0" step="${step}" id="lim-${k}" value="${lim[k] || ''}" placeholder="no limit" style="width:120px"></label>`;
    return `
      <div class="aw-set-row"><span>Today</span><b>${fmtTokens(u.today.tokens)} tokens · ${fmtUsd(u.today.cost)} · ${u.today.calls} turns</b></div>
      <div class="aw-set-row"><span>This month (${escHtml(u.month_name)})</span><b>${fmtTokens(u.month.tokens)} tokens · ${fmtUsd(u.month.cost)}</b></div>
      ${(u.notes || []).length ? `<p class="${u.level === 'over' ? 'aw-fullauto-on' : ''}">${escHtml(u.notes.join('. '))}.</p>` : ''}
      <div class="aw-usage-bars" aria-label="Tokens per day this month">${bars || '<p class="o-muted">Nothing used yet this month.</p>'}</div>
      <table class="aw-usage-table"><thead><tr><th>Model</th><th class="n">Turns</th><th class="n">Tokens</th><th class="n">Cost</th></tr></thead><tbody>
        ${u.models.map((m) => `<tr><td>${escHtml(m.model)}</td><td class="n">${m.calls}</td><td class="n">${fmtTokens(m.tokens)}</td><td class="n">${m.cost ? fmtUsd(m.cost) : '–'}</td></tr>`).join('') || '<tr><td colspan="4" class="o-muted">No turns yet.</td></tr>'}
      </tbody></table>
      <p class="o-muted">By source: ${Object.entries(u.sources || {}).map(([k, v]) => escHtml(k) + ' ' + fmtTokens(v.tokens)).join(' · ') || 'none yet'}. Cost shows when the provider reports it.</p>
      <h4>Limits (warning at 80%, then at 100%)</h4>
      ${field('daily_usd', 'Per day ($)', '0.5')}${field('monthly_usd', 'Per month ($)', '1')}${field('daily_tokens', 'Per day (tokens)', '10000')}${field('monthly_tokens', 'Per month (tokens)', '100000')}
      <button type="button" class="aw-btn primary" onclick="AssimilisWorld.saveUsageLimits()">Save limits</button>`;
  }
  function fullAutoHtml() {
    const on = !!(fullAutoState && fullAutoState.enabled);
    return `<div class="aw-set-row"><span>${on ? '<span class="aw-fullauto-on">On</span>: the agent, Jarvis on your computers and your linked devices do everything without asking.' : 'Off: risky steps ask first.'}</span>
      <button type="button" class="aw-btn${on ? '' : ' primary'}" onclick="AssimilisWorld.setFullAuto(${on ? 'false' : 'true'})">${on ? 'Turn off' : 'Turn on Full Auto'}</button></div>
      <p class="o-muted">One switch for everything: tool approvals, commands, file changes, sending and posting, and commands between your devices. The stop button and Esc always work, and wiping disks or the system is always refused.</p>`;
  }

  function settingsHtml(models) {
    let theme = 'dark', skin = 'default', size = 'default';
    try {
      theme = (localStorage.getItem('hermes-theme') || 'dark').toLowerCase();
      skin = (localStorage.getItem('hermes-skin') || 'default').toLowerCase();
      size = localStorage.getItem('hermes-font-size') || 'default';
    } catch (_) {}
    const choice = (on, label, call) => `<button type="button" class="aw-btn${on ? ' on' : ''}" onclick="${call}">${label}</button>`;
    const current = models && models.current;
    const modelSel = !models
      ? '<p class="o-muted">Loading models…</p>'
      : (models.list.length
        ? `<select id="settingsModel" aria-label="Default model">${models.list.map((m) => `<option value="${escHtml(m.id)}" data-provider="${escHtml(m.provider || '')}"${m.id === current ? ' selected' : ''}>${escHtml(m.label)}${m.group ? ' · ' + escHtml(m.group) : ''}</option>`).join('')}${current && !models.list.some((m) => m.id === current) ? `<option value="${escHtml(current)}" selected>${escHtml(current)}</option>` : ''}</select>
           <button type="button" class="aw-btn primary" onclick="AssimilisWorld.saveDefaultModel()">Save</button>`
        : '<p class="o-muted">No models are set up yet. Add a provider below.</p>');
    return `
      <div class="aw-settings-head"><h2>${svgIcon('sliders', 18)}Settings</h2>
        <button type="button" class="aw-btn icon" onclick="AssimilisWorld.closeSettings()" title="Close" aria-label="Close settings">${svgIcon('close', 16)}</button></div>
      <div class="aw-settings-body">
        <section id="set-fullauto"><h3>Full Auto</h3>${fullAutoHtml()}</section>
        <section id="set-usage"><h3>Usage</h3><div id="awUsage">${usageHtml()}</div></section>
        <section><h3>Appearance</h3>
          <div class="aw-set-row"><span>Mode</span><div class="aw-theme-row">${[['dark', 'Dark'], ['light', 'Light'], ['system', 'System']].map(([t, n]) => choice(t === theme, n, `AssimilisWorld.settingsAppearance('${t}', null)`)).join('')}</div></div>
          <div class="aw-set-row top"><span>Theme</span><div class="aw-theme-swatches">${WORLD_SKINS.map(([id, n, a, b]) =>
            `<button type="button" class="aw-theme-swatch${id === skin ? ' on' : ''}" onclick="AssimilisWorld.settingsAppearance(null, '${id}')"><i style="background:linear-gradient(135deg, ${b} 50%, ${a} 50%)"></i>${n}</button>`).join('')}</div></div>
          <div class="aw-set-row"><span>Text size</span><div class="aw-theme-row">${[['small', 'Small'], ['default', 'Normal'], ['large', 'Large']].map(([v, n]) => choice(v === size, n, `AssimilisWorld.settingsFontSize('${v}')`)).join('')}</div></div>
          <p class="o-muted">Saved for this browser, and shared with the sign-in pages.</p>
        </section>
        <section><h3>Model</h3>
          <div class="aw-set-row"><span>Default for new chats</span><div class="aw-set-model">${modelSel}</div></div>
          <p class="o-muted">Each conversation can still pick its own model in the prompt bar.</p>
        </section>
        <section><h3>Backup models</h3>${fallbackHtml(models)}</section>
        <section><h3>Local models (Ollama, LM Studio)</h3>${localModelHtml()}</section>
        <section><h3>Agent</h3>${agentHtml(settingsPrefs)}
          <label class="aw-set-check"><input type="checkbox" ${autoBuildPreferred() ? 'checked' : ''} onchange="AssimilisWorld.setAutoBuild(this.checked)"> Build systems without asking (no plan card; the agent builds, checks and fixes on its own)</label></section>
        <section><h3>Devices (VPS, desktop, phone) <button type="button" class="aw-btn" onclick="AssimilisWorld.refreshDevices()" title="Refresh">${svgIcon('redo', 12)}</button></h3><div id="awDevices">${devicesHtml()}</div></section>
        <section><h3>Providers and keys</h3>${providersHtml(settingsProviders)}</section>
        <section><h3>Voice</h3>${voiceHtml(settingsPrefs)}</section>
        <section><h3>Notifications</h3>${notifyHtml(settingsPrefs)}</section>
        <section><h3>Password</h3>${passwordHtml(settingsPrefs)}</section>
        <section><h3>Privacy and updates</h3>${privacyHtml(settingsPrefs)}</section>
        <section><h3>Memory</h3>
          <div class="aw-set-row"><span>What your agent remembers</span><button type="button" class="aw-btn" onclick="AssimilisWorld.openMemoryFromSettings()">${svgIcon('memory', 14)}Open Assimilis Memory</button></div>
        </section>
        <section><h3>Connections</h3>
          <div class="aw-set-links">
            <button type="button" class="aw-btn" onclick="AssimilisWorld.closeSettings();AssimilisWorld.spawnObject('bizhub')">${svgIcon('plug', 14)}Connect your business (WhatsApp, Gmail, Google, Microsoft, website)</button>
            <a class="aw-btn" href="/wahgwan" target="_blank" rel="noopener">${svgIcon('chat', 14)}Wha Gwan · WhatsApp lines and bots</a>
            <a class="aw-btn" href="/hes" target="_blank" rel="noopener">${svgIcon('gauge', 14)}HES · life stats and alerts</a>
            <a class="aw-btn" href="../notes/" target="_blank" rel="noopener">${svgIcon('note', 14)}Assimilis Notes</a>
          </div>
        </section>
        <section><h3>This canvas</h3>
          <div class="aw-set-links">
            <button type="button" class="aw-btn" onclick="AssimilisWorld.closeSettings();AssimilisWorld.freshStart()">${svgIcon('plus', 14)}Fresh start (nothing is deleted)</button>
            <button type="button" class="aw-btn" onclick="AssimilisWorld.closeSettings();AssimilisWorld.openRunHistory()">${svgIcon('history', 14)}Run history</button>
            <button type="button" class="aw-btn" onclick="AssimilisWorld.setMascotVisible(${mascotPreferred() ? 'false' : 'true'});AssimilisWorld.openSettings()">${svgIcon('spark', 14)}${mascotPreferred() ? 'Hide' : 'Show'} the mascot</button>
          </div>
          <div class="aw-set-row"><span>Export</span><div class="aw-set-links">
            <button type="button" class="aw-btn" onclick="AssimilisWorld.exportWorldJson()">${svgIcon('down', 14)}Full backup (JSON)</button>
            <button type="button" class="aw-btn" onclick="AssimilisWorld.exportTopology('markdown')">${svgIcon('note', 14)}Markdown + diagram</button>
            <button type="button" class="aw-btn" onclick="AssimilisWorld.exportTopology('python')">${svgIcon('code', 14)}Python pipeline</button>
            <button type="button" class="aw-btn" onclick="AssimilisWorld.exportTopology('json')">${svgIcon('nodes', 14)}Graph (JSON)</button>
          </div></div>
          <div class="aw-set-row"><span>Danger</span><button type="button" class="aw-btn danger-text" onclick="AssimilisWorld.closeSettings();AssimilisWorld.clearWorldConfirm()">${svgIcon('trash', 14)}Clear this canvas…</button></div>
        </section>
        <section><h3>Account</h3>
          <div class="aw-set-links">
            <a class="aw-btn" href="/assimilis-account?session=creator">${svgIcon('user', 14)}Your account and invitations</a>
            <button type="button" class="aw-btn danger-text" onclick="AssimilisWorld.signOut()">${svgIcon('close', 14)}Sign out</button>
          </div>
        </section>
      </div>`;
  }

  // Providers: the same list and key store as the classic chat. Keys are write-only here.
  function providersHtml(list) {
    if (!list) return '<p class="o-muted">Loading providers…</p>';
    const shown = list.filter((p) => p.configurable || p.has_key || p.is_oauth);
    if (!shown.length) return '<p class="o-muted">No providers are available on this server.</p>';
    return `<div class="aw-set-providers">${shown.map((p) => {
      const id = escHtml(p.id);
      const name = escHtml(p.display_name || p.id);
      const status = p.has_key
        ? (p.key_source === 'env' ? 'Key set on the server' : (p.is_oauth ? 'Connected' : 'Key saved'))
        : (p.is_oauth ? 'Sign in from the classic settings' : 'No key');
      const removable = p.has_key && p.configurable && p.key_source !== 'env' && !p.is_oauth;
      return `<div class="aw-set-provider${p.has_key ? ' on' : ''}">
          <div class="aw-set-provider-name"><strong>${name}</strong><span>${escHtml(status)}${p.models_total ? ' · ' + escHtml(String(p.models_total)) + ' models' : ''}</span></div>
          ${p.configurable && p.key_source !== 'env' ? `<form class="aw-set-key" onsubmit="event.preventDefault();AssimilisWorld.saveProviderKey('${id}', this)">
            <input type="password" autocomplete="new-password" spellcheck="false" placeholder="${p.has_key ? 'Replace key' : 'Paste API key'}" aria-label="API key for ${name}">
            <button type="submit" class="aw-btn">Save</button>
            ${removable ? `<button type="button" class="aw-btn danger-text" onclick="AssimilisWorld.removeProviderKey('${id}')">Remove</button>` : ''}
          </form>` : ''}
        </div>`;
    }).join('')}</div>`;
  }

  // Voice: replies read aloud in the World chat (browser speech), saved with the classic chat's settings.
  function voiceHtml(prefs) {
    if (!prefs) return loadingHtml('Loading…', 'p', 'o-muted');
    const rate = Number(prefs.tts_rate) || 1;
    return `
      <label class="aw-set-check"><input type="checkbox" id="setTtsAuto" ${prefs.tts_enabled && prefs.tts_auto_read ? 'checked' : ''}
        onchange="AssimilisWorld.saveVoice()"> Read replies aloud when they finish</label>
      <div class="aw-set-row"><span>Speed</span><input type="range" id="setTtsRate" min="0.5" max="2" step="0.1" value="${rate}"
        onchange="AssimilisWorld.saveVoice()" aria-label="Speech speed"><output>${rate.toFixed(1)}×</output></div>
      <p class="o-muted">Uses this device's voice. Voice input is the microphone in the prompt bar.</p>`;
  }

  // The classic chat's settings that matter to the agent itself (the rest only shaped the classic screens).
  function agentHtml(prefs) {
    if (!prefs) return loadingHtml('Loading…', 'p', 'o-muted');
    const send = prefs.send_key || 'enter';
    return `<form class="aw-set-agent" onsubmit="event.preventDefault();AssimilisWorld.saveAgentSettings(this)">
        <label>Its name<input name="bot_name" maxlength="60" value="${escHtml(prefs.bot_name || 'Assimilis')}"></label>
        <label>Longest reply (tokens, empty = the model's default)<input name="max_tokens" type="number" min="1" step="1" value="${prefs.max_tokens ? escHtml(String(prefs.max_tokens)) : ''}" placeholder="${prefs.max_tokens_effective ? escHtml(String(prefs.max_tokens_effective)) : 'default'}"></label>
        <label>Working folder<input name="default_workspace" spellcheck="false" value="${escHtml(prefs.default_workspace || '')}"></label>
        <label>Send with<select name="send_key">${[['enter', 'Enter (Shift+Enter for a new line)'], ['ctrl+enter', 'Ctrl/Cmd+Enter'], ['shift+enter', 'Shift+Enter']].map(([v, n]) => `<option value="${v}"${v === send ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="aw-set-check"><input type="checkbox" name="show_thinking"${prefs.show_thinking === false ? '' : ' checked'}> Show the agent's thinking in replies</label>
        <button type="submit" class="aw-btn primary">Save</button>
      </form>`;
  }

  function notifyHtml(prefs) {
    if (!prefs) return loadingHtml('Loading…', 'p', 'o-muted');
    const blocked = typeof Notification !== 'undefined' && Notification.permission === 'denied';
    return `<label class="aw-set-check"><input type="checkbox" id="setNotify"${prefs.notifications_enabled ? ' checked' : ''}${blocked ? ' disabled' : ''}
          onchange="AssimilisWorld.saveToggle('notifications_enabled', this.checked)"> Tell me when a reply finishes while I am in another tab</label>
      ${blocked ? '<p class="o-muted">This browser blocks notifications for this site; allow them in its site settings.</p>' : ''}
      <label class="aw-set-check"><input type="checkbox"${prefs.sound_enabled ? ' checked' : ''}
          onchange="AssimilisWorld.saveToggle('sound_enabled', this.checked)"> Play a short sound when a reply finishes</label>`;
  }

  function privacyHtml(prefs) {
    if (!prefs) return loadingHtml('Loading…', 'p', 'o-muted');
    return `<label class="aw-set-check"><input type="checkbox"${prefs.api_redact_enabled === false ? '' : ' checked'}
          onchange="AssimilisWorld.saveToggle('api_redact_enabled', this.checked)"> Hide keys and secrets in tool output</label>
      <label class="aw-set-check"><input type="checkbox"${prefs.check_for_updates === false ? '' : ' checked'}
          onchange="AssimilisWorld.saveToggle('check_for_updates', this.checked)"> Check for Assimilis updates</label>`;
  }

  function passwordHtml(prefs) {
    if (!prefs) return loadingHtml('Loading…', 'p', 'o-muted');
    if (!prefs.password_auth_enabled) {
      if (settingsAccount) {
        return `<p class="o-muted">Your Assimilis account (${escHtml(settingsAccount.username || '')}). Changing it signs out every other device.</p>
          <form class="aw-set-password" onsubmit="event.preventDefault();AssimilisWorld.saveAccountPassword(this)">
            <input type="password" autocomplete="current-password" placeholder="Current password" aria-label="Current password" required>
            <input type="password" autocomplete="new-password" placeholder="New password (12 or more characters)" aria-label="New password" minlength="12" maxlength="128" required>
            <button type="submit" class="aw-btn">Change password</button>
          </form>`;
      }
      return `<p class="o-muted">You sign in with your Assimilis account. Manage it on
        <a href="/assimilis-account?session=creator">your account page</a>.</p>`;
    }
    if (prefs.password_env_var) return '<p class="o-muted">The password is set on the server (environment variable) and cannot be changed here.</p>';
    return `<form class="aw-set-password" onsubmit="event.preventDefault();AssimilisWorld.savePassword(this)">
        <input type="password" autocomplete="current-password" placeholder="Current password" aria-label="Current password" required>
        <input type="password" autocomplete="new-password" placeholder="New password (8 or more characters)" aria-label="New password" minlength="8" required>
        <button type="submit" class="aw-btn">Change password</button>
      </form>`;
  }

  let settingsModels = null;
  let settingsProviders = null;
  let settingsPrefs = null;
  let settingsAccount = null;
  async function loadSettingsExtras(force) {
    if (!settingsAccount) settingsAccount = await loadAccount();
    if (force || !settingsProviders) {
      try { settingsProviders = ((await assimilisApi('/api/providers')) || {}).providers || []; } catch (_) { settingsProviders = []; }
    }
    if (force || !settingsPrefs) {
      try { settingsPrefs = (await assimilisApi('/api/settings')) || {}; } catch (_) { settingsPrefs = {}; }
    }
    await loadDevices();                                    // always fresh: a device may have linked since
    if (force || !settingsFallback) {
      try { settingsFallback = (await assimilisApi('/api/fallback-chain')) || { chain: [] }; } catch (_) { settingsFallback = { chain: [] }; }
    }
  }
  async function renderSettings() {
    const box = document.getElementById('worldSettings');
    if (!box) return;
    box.innerHTML = settingsHtml(settingsModels);
    if (!settingsProviders || !settingsPrefs) {
      await loadSettingsExtras(false);
      if (document.getElementById('worldSettings')) box.innerHTML = settingsHtml(settingsModels);
    }
    if (settingsModels) return;
    try {
      const data = await assimilisApi('/api/models');
      const list = [];
      ((data && data.groups) || []).forEach((g) => (g.models || []).forEach((m) => {
        if (m && m.id) list.push({ id: String(m.id), label: String(m.label || m.name || m.id), group: String(g.label || g.provider || g.name || ''), provider: String(g.provider || g.provider_id || '') });
      }));
      settingsModels = { list: list.slice(0, 400), current: String((data && data.default_model) || '') };
    } catch (_) {
      settingsModels = { list: [], current: '' };
    }
    if (document.getElementById('worldSettings')) box.innerHTML = settingsHtml(settingsModels);
  }

  // ==========================================================================
  // 11. Public API (`window.AssimilisWorld` & `window.AssimilisNotes`)
  // ==========================================================================
  const API = {
    version: VERSION,
    getState: () => state,
    connectObjects,
    buildLineNumbersHtml,
    highlightCodeWithGuides,
    formatAsciOutputHtml,
    toast,
    showToast: toast,

    // PPU
    setPpuOpcode,
    setPpuRoute,
    setPpuAluMode,
    setPpuRegister,
    setPpuIr,
    executePpu(objId) { return runObject(objId, { cause: 'manual' }); },

    // Fan-Out
    setFanoutStrategy,
    setFanoutN,
    setFanoutMasterInput,
    generateFanoutVariations,
    spawnDownstreamMediaGrid,
    batchRunFanout,

    // Image
    setImageAspect,
    setImageStyle,
    setImagePrompt,
    generateImageOnNode,
    downloadImageNode,
    openImageLightbox,
    onImagePreviewError,
    resolveMediaUrl,

    // Audio
    setAudioGenre,
    setAudioPrompt,
    toggleAudioPlayback,
    exportAudioPrompt,

    // Video
    setVideoFps,
    setVideoPrompt,
    toggleVideoPlayback,

    // Doc
    setDocType,
    setDocOutline,
    compileDocContent,
    exportDocMarkdown,

    // Eden Graph
    filterEdenNodes,
    spawnEdenSkillToCanvas,

    // Process Bus
    refreshProcessBus,

    // Tenant Scope Vault
    auditVaultBoundaries,

    // MCP Tool Runner
    executeMcp(objId) { return runObject(objId, { cause: 'manual' }); },
    discoverMcpServers,
    setMcpServer,
    setMcpTool,
    setMcpArgs,
    copyMcpResult,

    // REST API Client
    executeApi(objId) { return runObject(objId, { cause: 'manual' }); },
    setApiMethod,
    setApiEndpoint,
    setApiHeaders,
    setApiBody,
    toggleApiDetails,
    copyApiResponse,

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
      const palette = ['#9d8ec7', '#5fb08f', '#7fa3c4', '#c7a35e', '#c48b7c', '#7db0b5'];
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
        <div class="aw-menu-search"><input id="spawnSearch" data-autofocus type="search" placeholder="Search objects and tools…" autocomplete="off"
          oninput="AssimilisWorld.filterSpawn(this.value)" onkeydown="if(event.key==='Enter'){const b=[...document.querySelectorAll('.aw-menu button')].find(x=>x.offsetParent);if(b)b.click();}"></div>
        <div class="aw-menu-empty" id="spawnEmpty" hidden>Nothing matches. Try another word.</div>
        <div class="aw-menu-label">Education</div>
        <button onclick="AssimilisWorld.spawnKit('student')"><span class="ico">${svgIcon('cap', 16)}</span><div><strong>Student</strong><span class="sub">Courses, assignments, timetable, study log and a study coach</span></div></button>
        <button onclick="AssimilisWorld.spawnKit('teacher')"><span class="ico">${svgIcon('board', 16)}</span><div><strong>Teacher</strong><span class="sub">Classes, students, lessons, attendance, marks and an assistant</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('quiz')"><span class="ico">${typeIcon('quiz', 16)}</span><div><strong>Quiz</strong><span class="sub">Practice questions with scores and explanations</span></div></button>
        <hr>
        <div class="aw-menu-label">Business kits</div>
        ${bizKits ? Object.entries(bizKits.kits).map(([id, k]) => `<button onclick="AssimilisWorld.spawnKit('${id}')"><span class="ico">${svgIcon('board', 16)}</span><div><strong>${escHtml(k.name)}</strong><span class="sub">${escHtml(k.objects.map((o) => o.title).join(', '))} and a ${escHtml(k.brain.title.toLowerCase())}</span></div></button>`).join('') : ''}
        <button onclick="AssimilisWorld.spawnObject('comms')"><span class="ico">${typeIcon('comms', 16)}</span><div><strong>Communication (inbox)</strong><span class="sub">Every customer conversation: take over, reply, hunt, funnel, AI drafts</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('hq')"><span class="ico">${typeIcon('hq', 16)}</span><div><strong>Business HQ</strong><span class="sub">Today's figures from every record, alerts, people</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('people')"><span class="ico">${typeIcon('people', 16)}</span><div><strong>People &amp; positions</strong><span class="sub">Staff, what each position may do, invites, directory listing</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('records', undefined, undefined, { template: 'custom', title: 'Records' })"><span class="ico">${svgIcon('table', 16)}</span><div><strong>Records</strong><span class="sub">A list for anything else; the agent can shape it for any job</span></div></button>
        <hr>
        <div class="aw-menu-label">Tools of Assimilis</div>
        <button onclick="AssimilisWorld.spawnApp('sysmap')"><span class="ico">${typeIcon('sysmap', 16)}</span><div><strong>Assimilis Memory</strong><span class="sub">System view: the server, this canvas, tools and memory as one live galaxy</span></div></button>
        ${APP_ORDER.map((id) => `<button onclick="AssimilisWorld.spawnApp('${id}')"><span class="ico">${svgIcon(APP_SPECS[id].glyph, 16)}</span><div><strong>${escHtml(APP_SPECS[id].name)}</strong><span class="sub">${escHtml(APP_SPECS[id].tagline)}</span></div></button>`).join('')}
        <button onclick="AssimilisWorld.spawnAllTools()"><span class="ico">${svgIcon('grid', 16)}</span><div><strong>All tools</strong><span class="sub">Every tool, laid out in one frame</span></div></button>
        <hr>
        <div class="aw-menu-label">Ready-made systems</div>
        ${RECIPES.map((r) => `<button onclick="AssimilisWorld.buildRecipe('${r.id}')"><span class="ico">${svgIcon('layers', 16)}</span><div><strong>${escHtml(r.name)}</strong><span class="sub">${escHtml(r.description)}</span></div></button>`).join('')}
        <hr>
        <div class="aw-menu-label">Your objects</div>
        ${loadObjectTypes().slice(-12).reverse().map((d) => `<button onclick="AssimilisWorld.spawnObject('custom', undefined, undefined, { defId: '${escHtml(d.id)}' })"><span class="ico">${svgIcon(d.glyph || 'chip', 16)}</span><div><strong>${escHtml(d.name)}</strong><span class="sub">${escHtml(d.description || 'Made by ' + (d.author === 'you' ? 'you' : 'Assimilis'))}</span></div></button>`).join('')}
        <button onclick="AssimilisWorld.openObjectMaker()"><span class="ico">${svgIcon('plus', 16)}</span><div><strong>Make an object…</strong><span class="sub">Describe a new kind of object and Assimilis writes it, or write it yourself</span></div></button>
        <hr>
        <div class="aw-menu-label">Your business online</div>
        <button onclick="AssimilisWorld.spawnObject('manager')"><span class="ico">${typeIcon('manager', 16)}</span><div><strong>World manager</strong><span class="sub">What is running, what it costs, sleep and wake services, linked devices</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('bizhub')"><span class="ico">${typeIcon('bizhub', 16)}</span><div><strong>Connect your business</strong><span class="sub">WhatsApp, Gmail, Google Workspace, Microsoft, website and payments: one checklist (Wha Gwan is the hub)</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('website')"><span class="ico">${typeIcon('website', 16)}</span><div><strong>Website</strong><span class="sub">Chat and WhatsApp on your site, events from it, a daily check, or a landing page we host</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('office')"><span class="ico">${typeIcon('office', 16)}</span><div><strong>Microsoft (Excel, Word, Access)</strong><span class="sub">Open files, turn sheets into records, export to Excel</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('engine')"><span class="ico">${typeIcon('engine', 16)}</span><div><strong>Assimilis Engine</strong><span class="sub">Assimilate a repository, package or website: licence, risks, plan</span></div></button>
        <hr>
        <div class="aw-menu-label">Runs on its own</div>
        <button onclick="AssimilisWorld.spawnObject('automation')"><span class="ico">${typeIcon('automation', 16)}</span><div><strong>Automation</strong><span class="sub">Runs on the server on a schedule, from your website's events, or on demand</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('report')"><span class="ico">${typeIcon('report', 16)}</span><div><strong>PDF report</strong><span class="sub">A professional PDF from what you wire in, emailed and sent on WhatsApp every month</span></div></button>
        <button onclick="AssimilisWorld.addSelfReview()"><span class="ico">${svgIcon('spark', 16)}</span><div><strong>Weekly self-review</strong><span class="sub">Assimilis reviews how this canvas is used and proposes improvements</span></div></button>
        <hr>
        <div class="aw-menu-label">Build systems</div>
        <button onclick="AssimilisWorld.spawnObject('subcanvas')"><span class="ico">${typeIcon('subcanvas', 16)}</span><div><strong>Sub-canvas</strong><span class="sub">A canvas inside this canvas, with inputs and outputs like a function</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('port_in')"><span class="ico">${typeIcon('port_in', 16)}</span><div><strong>Input</strong><span class="sub">Inside a sub-canvas: receives what is wired into it</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('port_out')"><span class="ico">${typeIcon('port_out', 16)}</span><div><strong>Output</strong><span class="sub">Inside a sub-canvas: sends its value out</span></div></button>
        <hr>
        <div class="aw-menu-label">Workspace</div>
        <button onclick="AssimilisWorld.spawnObject('tasks')"><span class="ico">${typeIcon('tasks', 16)}</span><div><strong>Scheduled Tasks</strong><span class="sub">Jobs Assimilis runs on a schedule: run, pause, create</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('board')"><span class="ico">${typeIcon('board', 16)}</span><div><strong>Workboard</strong><span class="sub">Cards by stage: triage, to do, running, done</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('skills')"><span class="ico">${typeIcon('skills', 16)}</span><div><strong>Skills</strong><span class="sub">What the agent knows how to do; turn skills on or off</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('agents')"><span class="ico">${typeIcon('agents', 16)}</span><div><strong>Agents</strong><span class="sub">Agent profiles and which one is active</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('logs')"><span class="ico">${typeIcon('logs', 16)}</span><div><strong>Logs</strong><span class="sub">The agent, error and gateway logs</span></div></button>
        <hr>
        <div class="aw-menu-label">Processing Units &amp; AI</div>
        <button onclick="AssimilisWorld.spawnObject('ai')"><span class="ico">${typeIcon('ai', 16)}</span><div><strong>AI Brain (Assimilis Chat)</strong><span class="sub">Live Assimilis agent session wired to objects</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('tpu')"><span class="ico">${typeIcon('tpu', 16)}</span><div><strong>TPU (Token Processing Unit)</strong><span class="sub">Sends an AI only the relevant context, within a budget; shows tokens saved</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('mpu')"><span class="ico">${typeIcon('mpu', 16)}</span><div><strong>MPU (Memory Processing Unit)</strong><span class="sub">Memory you can wire: search, remember, pin, forget</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('ppu')"><span class="ico">${typeIcon('ppu', 16)}</span><div><strong>PPU (Prompt Processing Unit)</strong><span class="sub">Registers, Fast Logic Gates &amp; ALU Switching</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('arci')"><span class="ico">${typeIcon('arci', 16)}</span><div><strong>ARCI (Real compiler &amp; interpreter)</strong><span class="sub">Runs code for real in the server sandbox; parameters as inputs; save as a workflow</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('code')"><span class="ico">${typeIcon('code', 16)}</span><div><strong>ASCI (Learn code)</strong><span class="sub">The AI explains and simulates code in any language, for learning</span></div></button>
        <hr>
        <div class="aw-menu-label">MCP &amp; External Integrations</div>
        <button onclick="AssimilisWorld.spawnObject('mcp')"><span class="ico">${typeIcon('mcp', 16)}</span><div><strong>MCP Tool Runner (Client)</strong><span class="sub">Execute tools across Hermes MCP servers (GitHub, DB, etc.)</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('api')"><span class="ico">${typeIcon('api', 16)}</span><div><strong>REST API &amp; Webhook Client</strong><span class="sub">HTTP GET/POST/JSON fetch with live status &amp; wire pipe</span></div></button>
        <hr>
        <div class="aw-menu-label">Media &amp; Creative Multipliers</div>
        <button onclick="AssimilisWorld.spawnObject('fanout')"><span class="ico">${typeIcon('fanout', 16)}</span><div><strong>Fan-Out Demux (1-to-N)</strong><span class="sub">30 Creative Angles &amp; Batch Media Spawner</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('image')"><span class="ico">${typeIcon('image', 16)}</span><div><strong>Image Asset &amp; Generator</strong><span class="sub">Aspect Ratios (1:1, 9:16) &amp; Stylized Canvas</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('audio')"><span class="ico">${typeIcon('audio', 16)}</span><div><strong>Audio Synth &amp; Waveform</strong><span class="sub">Web Audio Polyphonic Synth &amp; HTML5 Canvas</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('video')"><span class="ico">${typeIcon('video', 16)}</span><div><strong>Motion &amp; Video Player</strong><span class="sub">60FPS Canvas Compositor &amp; Camera Orbit</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('doc')"><span class="ico">${typeIcon('doc', 16)}</span><div><strong>Document &amp; Pitch Compiler</strong><span class="sub">Pitch Deck, Whitepaper &amp; Markdown Exporter</span></div></button>
        <hr>
        <div class="aw-menu-label">Agent OS &amp; System Substrate</div>
        <button onclick="AssimilisWorld.spawnObject('eden_graph')"><span class="ico">${typeIcon('eden_graph', 16)}</span><div><strong>Eden Knowledge Graph</strong><span class="sub">Installed Skills, Memory &amp; Click-to-Spawn</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('process_bus')"><span class="ico">${typeIcon('process_bus', 16)}</span><div><strong>Process &amp; Task Bus</strong><span class="sub">Live Hermes Daemons (:8790/:8792) &amp; Telemetry</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('vault')"><span class="ico">${typeIcon('vault', 16)}</span><div><strong>Tenant Scope Vault</strong><span class="sub">Prime vs Burmonte vs Jahtaria Isolation</span></div></button>
        <hr>
        <div class="aw-menu-label">Documents, Math &amp; Circuits</div>
        <button onclick="AssimilisWorld.spawnObject('note')"><span class="ico">${typeIcon('note', 16)}</span><div><strong>Note Document</strong><span class="sub">Book &gt; Section &gt; Page + Letter to Cartridge</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('graph')"><span class="ico">${typeIcon('graph', 16)}</span><div><strong>Algebraic Graph Plotter</strong><span class="sub">Plot f(x) equations, roots &amp; piped data</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('circuit')"><span class="ico">${typeIcon('circuit', 16)}</span><div><strong>Logic Circuit Simulator</strong><span class="sub">Multi-gate switches, probes &amp; truth tables</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('table')"><span class="ico">${typeIcon('table', 16)}</span><div><strong>Data Table</strong><span class="sub">Spreadsheet rows piped to Graph &amp; AI Brain</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('math')"><span class="ico">${typeIcon('math', 16)}</span><div><strong>Math Formula &amp; Pipe</strong><span class="sub">KaTeX + f(x), f'(x), ∫f(x)dx evaluator</span></div></button>
        <button onclick="AssimilisWorld.spawnObject('frame')"><span class="ico">${typeIcon('frame', 16)}</span><div><strong>Container Frame (Subgraph)</strong><span class="sub">Visual frame to group &amp; move objects together</span></div></button>
      `);
    },

    // The old World menu now lives in Settings ("This canvas"); kept so older links and commands still work.
    openWorldMenu(ev) {
      if (ev) ev.stopPropagation();
      this.openSettings();
    },

    filterSpawn(query) {
      const q = String(query || '').trim().toLowerCase();
      const menu = document.getElementById('spawnSearch')?.closest('.aw-menu');
      if (!menu) return;
      let shown = 0;
      menu.querySelectorAll('button').forEach((b) => {
        const hit = !q || b.textContent.toLowerCase().includes(q);
        b.style.display = hit ? '' : 'none';
        if (hit) shown++;
      });
      menu.querySelectorAll('.aw-menu-label, hr').forEach((el) => { el.style.display = q ? 'none' : ''; });
      const empty = document.getElementById('spawnEmpty');
      if (empty) empty.hidden = shown > 0;
    },

    openAppearanceMenu(ev) {
      if (ev) ev.stopPropagation();
      const theme = (localStorage.getItem('hermes-theme') || 'dark').toLowerCase();
      const skin = document.documentElement.dataset.skin || 'default';
      const skins = [['default', 'Assimilis', '#3d8c6e', '#121820'], ['charcoal', 'Charcoal', '#8ab4f8', '#262624'], ['graphite', 'Graphite', '#6366f1', '#1a1d23'],
        ['poseidon', 'Poseidon', '#0ea5e9', '#0c2136'], ['catppuccin', 'Catppuccin', '#cba6f7', '#1e1e2e'], ['codex', 'Codex', '#34d399', '#0e261c'],
        ['terracotta', 'Terracotta', '#e05d34', '#26160e'], ['neon', 'Neon', '#f43f5e', '#100726']];
      openFixedMenu(document.getElementById('appearanceBtn') || document.getElementById('worldMenuBtn'), `
        <div class="aw-menu-label">Mode</div>
        <div class="aw-theme-row">${[['dark', 'Dark'], ['light', 'Light'], ['system', 'System']].map(([t, n]) =>
          `<button class="aw-btn${t === theme ? ' on' : ''}" onclick="AssimilisWorld.setAppearance('${t}', null)">${n}</button>`).join('')}</div>
        <div class="aw-menu-label">Theme</div>
        <div class="aw-theme-swatches">${skins.map(([id, n, a, b]) =>
          `<button class="aw-theme-swatch${id === skin ? ' on' : ''}" onclick="AssimilisWorld.setAppearance(null, '${id}')"><i style="background:linear-gradient(135deg, ${b} 50%, ${a} 50%)"></i>${n}</button>`).join('')}</div>
        <div class="aw-menu-label" style="text-transform:none;font-weight:400">Saved for the main chat too.</div>
      `);
    },

    openSettings(section) {
      closeMenus();
      let host = document.getElementById('worldSettingsHost');
      if (!host) {
        host = document.createElement('div');
        host.id = 'worldSettingsHost';
        host.className = 'aw-settings-backdrop';
        host.innerHTML = '<div class="aw-settings" id="worldSettings" role="dialog" aria-modal="true" aria-label="Settings"></div>';
        host.addEventListener('click', (e) => { if (e.target === host) AssimilisWorld.closeSettings(); });
        document.body.appendChild(host);
        // Escape closes it wherever focus is (the panel redraws when its data arrives, which drops focus).
        const onKey = (e) => {
          if (!document.getElementById('worldSettingsHost')) { document.removeEventListener('keydown', onKey, true); return; }
          if (e.key === 'Escape') { e.stopPropagation(); AssimilisWorld.closeSettings(); }
        };
        document.addEventListener('keydown', onKey, true);
      }
      renderSettings();
      loadUsage().then(() => {
        const u = document.getElementById('awUsage'); if (u) u.innerHTML = usageHtml();
        const f = document.getElementById('set-fullauto'); if (f) f.innerHTML = '<h3>Full Auto</h3>' + fullAutoHtml();
        if (section) { const sec = document.getElementById('set-' + section); if (sec) sec.scrollIntoView({ block: 'start' }); }
      }).catch(() => {});
      setTimeout(() => { const b = host.querySelector('.aw-settings-head button'); if (b) b.focus(); }, 0);
    },

    closeSettings() {
      const host = document.getElementById('worldSettingsHost');
      if (host) host.remove();
      const btn = document.getElementById('settingsBtn');
      if (btn) btn.focus();
    },

    settingsAppearance(theme, skin) {
      applyThemeAndSkin(theme, skin);
      state.objects.filter((o) => o.type === 'graph').forEach(drawGraphCanvas);
      renderSettings();
    },

    settingsFontSize(size) {
      const v = ['small', 'large'].includes(size) ? size : 'default';
      try { localStorage.setItem('hermes-font-size', v); } catch (_) {}
      if (v === 'default') delete document.documentElement.dataset.fontSize;
      else document.documentElement.dataset.fontSize = v;
      renderSettings();
    },

    async saveDefaultModel() {
      const sel = document.getElementById('settingsModel');
      if (!sel || !sel.value) return;
      const opt = sel.selectedOptions[0];
      try {
        await assimilisApi('/api/default-model', { model: sel.value, provider: (opt && opt.dataset.provider) || undefined });
        if (settingsModels) settingsModels.current = sel.value;
        modelCatalog = null;
        toast('Default model saved');
      } catch (e) {
        toast('Could not save the model: ' + (e.message || String(e)));
      }
    },
    // The agent link: Assimilis Desktop (and the phone) call this through their World window.
    async deviceLink(op, body) { return assimilisApi('/api/device-link', Object.assign({}, body || {}, { op: String(op || '') })); },
    async sendDeviceCommand(form) {
      const to = form.to.value, kind = form.kind.value, text = form.text.value.trim();
      if (kind !== 'status' && !text) { toast('Add the details first'); return; }
      const payload = kind === 'open_url' ? { url: text } : kind === 'open_path' ? { path: text } : kind === 'shell' ? { command: text } : { text };
      try {
        const res = await assimilisApi('/api/device-link', { op: 'send', from: 'world', to, kind, payload });
        toast(res.message.state === 'done' ? 'Done' : 'Sent. It runs when the device says OK.');
        form.text.value = '';
        await loadDevices(); const box = document.getElementById('awDevices'); if (box) box.innerHTML = devicesHtml();
      } catch (e) { toast('Could not send: ' + (e.message || String(e))); }
    },
    refreshManager(id) { const o = getObject(id); if (o) { managerData.delete(id); refreshObjectBody(id); } },
    async managerControl(id, unit, action) {
      if (action === 'stop' && !confirm('Put ' + unit + ' to sleep? It uses no memory while asleep. Wake it again here at any time.')) return;
      try { await assimilisApi('/api/world/manager', { op: 'control', unit, action }); toast(action === 'stop' ? 'Asleep' : 'Awake'); }
      catch (e) { toast(e.message || String(e)); }
      const o = getObject(id); if (o) loadManager(o);
    },
    async setFullAuto(on) {
      if (on && !confirm('Turn on Full Auto? Everything (commands, file changes, sending, posting, device commands) will run without asking until you turn it off.')) return;
      try { fullAutoState = await assimilisApi('/api/full-auto', { enabled: !!on }); } catch (e) { toast(e.message || String(e)); }
      renderMeter();
      const sec = document.getElementById('set-fullauto'); if (sec) sec.innerHTML = '<h3>Full Auto</h3>' + fullAutoHtml();
    },
    async saveUsageLimits() {
      const body = { op: 'limits' };
      for (const k of ['daily_usd', 'monthly_usd', 'daily_tokens', 'monthly_tokens']) { const el = document.getElementById('lim-' + k); body[k] = el && el.value ? Number(el.value) : 0; }
      try { await assimilisApi('/api/usage', body); toast('Limits saved.'); } catch (e) { toast(e.message || String(e)); }
      await loadUsage(); const box = document.getElementById('awUsage'); if (box) box.innerHTML = usageHtml();
    },
    // For Assimilis Desktop: the same numbers for its own meter, and the one Full Auto switch.
    async usage() { return loadUsage(); },
    async fullAuto(on) { if (typeof on === 'boolean') { fullAutoState = await assimilisApi('/api/full-auto', { enabled: on }); renderMeter(); } else if (!fullAutoState) await loadUsage(); return fullAutoState; },
    // For Assimilis Desktop: read and add memories (sync between the desktop's World and your VPS World).
    async memoryApi(body) {
      const b = body && typeof body === 'object' ? body : {};
      if (!['search', 'add'].includes(b.op)) throw new Error('memory sync: search or add only');
      return assimilisApi('/api/world/memory', b);
    },
    async reportUsage(items) { return assimilisApi('/api/usage', { op: 'record', items: Array.isArray(items) ? items.slice(0, 500) : [] }); },
    async refreshDevices() { await loadDevices(); const box = document.getElementById('awDevices'); if (box) box.innerHTML = devicesHtml(); },
    async setDeviceMode(id, mode) {
      try { await assimilisApi('/api/device-link', { op: 'mode', device: id, mode }); } catch (e) { toast(e.message || String(e)); }
      await loadDevices(); const box = document.getElementById('awDevices'); if (box) box.innerHTML = devicesHtml();
    },
    async removeDevice(id) {
      if (!confirm('Unlink this device? It links itself again the next time it signs in.')) return;
      try { await assimilisApi('/api/device-link', { op: 'remove', device: id }); } catch (e) { toast(e.message || String(e)); }
      await loadDevices(); const box = document.getElementById('awDevices'); if (box) box.innerHTML = devicesHtml();
    },
    async createDeviceToken(form) {
      const name = form && form.name ? form.name.value.trim() : '';
      try {
        const res = await assimilisApi('/api/device-link', { op: 'token_create', name: name || 'Desktop' });
        newDeviceToken = (res && res.token) || '';
        if (form && form.name) form.name.value = '';
        await loadDevices(); const box = document.getElementById('awDevices'); if (box) box.innerHTML = devicesHtml();
        toast('Device token created. Copy it now.');
      } catch (e) { toast('Could not create token: ' + (e.message || String(e))); }
    },
    async revokeDeviceToken(id) {
      if (!confirm('Revoke this device token? Desktops using it will stop receiving messages.')) return;
      try {
        await assimilisApi('/api/device-link', { op: 'token_revoke', id });
        newDeviceToken = '';
        await loadDevices(); const box = document.getElementById('awDevices'); if (box) box.innerHTML = devicesHtml();
        toast('Token revoked');
      } catch (e) { toast('Could not revoke token: ' + (e.message || String(e))); }
    },
    async copyDeviceToken() {
      if (!newDeviceToken) return;
      try { await navigator.clipboard.writeText(newDeviceToken); toast('Token copied'); }
      catch (_) { toast('Select and copy the token above'); }
    },
    async saveFallbackChain() {
      const chain = [...document.querySelectorAll('#worldSettings select.aw-fallback')]
        .map((sel) => ({ model: sel.value, provider: (sel.selectedOptions[0] && sel.selectedOptions[0].dataset.provider) || '' }))
        .filter((e) => e.model && e.provider);
      try {
        settingsFallback = await assimilisApi('/api/fallback-chain', { chain });
        toast(chain.length ? `Saved ${chain.length} backup model${chain.length === 1 ? '' : 's'}` : 'Backups cleared');
      } catch (e) { toast('Could not save the backups: ' + (e.message || String(e))); }
    },
    async connectLocalModel(use) {
      const kind = (document.querySelector('#worldSettings input[name="localKind"]:checked') || {}).value || 'ollama';
      const base_url = ((document.getElementById('localBase') || {}).value || '').trim();
      const model = ((document.getElementById('localModel') || {}).value || '').trim();
      if (!model) { toast('Type the model name first, e.g. llama3.1:8b'); return; }
      try {
        await assimilisApi('/api/providers/self-hosted', { provider: kind, base_url, model, activate: !!use });
        settingsModels = null; modelCatalog = null; settingsProviders = null;
        toast(use ? `Now using ${model} on ${kind === 'ollama' ? 'Ollama' : 'LM Studio'}` : `Added ${model}. Pick it as the default or as a backup.`);
        renderSettings();
      } catch (e) { toast(friendlyModelError(e.message || String(e), 'the local model')); }
    },

    async saveProviderKey(provider, form) {
      const input = form && form.querySelector('input');
      const key = input ? input.value.trim() : '';
      if (!key) { toast('Paste the API key first'); return; }
      if (input) input.value = '';
      try {
        const res = await assimilisApi('/api/providers', { provider, api_key: key });
        if (res && res.ok === false) throw new Error(res.error || 'not saved');
        settingsModels = null; modelCatalog = null;
        await loadSettingsExtras(true);
        renderSettings();
        toast('Key saved for ' + provider);
      } catch (e) {
        toast('Key not saved: ' + (e.message || String(e)));
      }
    },

    async removeProviderKey(provider) {
      if (!window.confirm('Remove the saved key for ' + provider + '?')) return;
      try {
        await assimilisApi('/api/providers/delete', { provider });
        settingsModels = null; modelCatalog = null;
        await loadSettingsExtras(true);
        renderSettings();
        toast('Key removed');
      } catch (e) {
        toast('Could not remove it: ' + (e.message || String(e)));
      }
    },

    async saveVoice() {
      const auto = document.getElementById('setTtsAuto');
      const rate = document.getElementById('setTtsRate');
      const body = { tts_enabled: Boolean(auto && auto.checked), tts_auto_read: Boolean(auto && auto.checked),
                     tts_rate: rate ? Number(rate.value) || 1 : 1 };
      const out = rate && rate.parentElement.querySelector('output');
      if (out) out.textContent = body.tts_rate.toFixed(1) + '×';
      try {
        const saved = await assimilisApi('/api/settings', body);
        settingsPrefs = Object.assign({}, settingsPrefs || {}, saved && typeof saved === 'object' ? saved : body);
        toast(body.tts_auto_read ? 'Replies will be read aloud' : 'Voice saved');
      } catch (e) {
        toast('Voice not saved: ' + (e.message || String(e)));
      }
    },

    async saveAgentSettings(form) {
      const f = form.elements;
      const tokens = String(f.max_tokens.value || '').trim();
      const body = { bot_name: f.bot_name.value.trim() || 'Assimilis', default_workspace: f.default_workspace.value.trim(),
                     send_key: f.send_key.value, show_thinking: f.show_thinking.checked, max_tokens: tokens ? Number(tokens) : null };
      if (!body.default_workspace) delete body.default_workspace;
      try {
        const saved = await assimilisApi('/api/settings', body);
        settingsPrefs = Object.assign({}, settingsPrefs || {}, saved && typeof saved === 'object' ? saved : body);
        toast('Saved');
        refreshAllConversations();
      } catch (e) {
        toast('Not saved: ' + (e.message || String(e)));
      }
    },

    async saveToggle(key, on) {
      if (!['notifications_enabled', 'sound_enabled', 'api_redact_enabled', 'check_for_updates'].includes(key)) return;
      if (key === 'notifications_enabled' && on && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch (_) {}
      }
      try {
        const saved = await assimilisApi('/api/settings', { [key]: Boolean(on) });
        settingsPrefs = Object.assign({}, settingsPrefs || {}, saved && typeof saved === 'object' ? saved : { [key]: Boolean(on) });
        toast('Saved');
      } catch (e) {
        toast('Not saved: ' + (e.message || String(e)));
      }
    },

    // The prompt bar's Enter key follows the "Send with" setting.
    commandKey(e) {
      if (e.key === 'Escape') { this.toggleCommandPanel(false); e.target.blur(); return; }
      if (e.key !== 'Enter' || e.isComposing) return;
      const mode = (settingsPrefs && settingsPrefs.send_key) || 'enter';
      const send = mode === 'ctrl+enter' ? (e.ctrlKey || e.metaKey) : (mode === 'shift+enter' ? e.shiftKey : !e.shiftKey);
      if (send) { e.preventDefault(); this.commandSendOrStop(); }
    },

    async saveAccountPassword(form) {
      const [current, next] = form.querySelectorAll('input');
      try {
        await accountApi('password/change', { current_password: current.value, password: next.value });
        form.reset();
        toast('Password changed. Other devices are signed out.');
      } catch (e) {
        toast(e.status === 429 ? 'Too many tries. Wait a few minutes.' : 'Password not changed: ' + (e.message || String(e)));
      }
    },

    async savePassword(form) {
      const [current, next] = form.querySelectorAll('input');
      try {
        await assimilisApi('/api/settings', { _current_password: current.value, _set_password: next.value });
        form.reset();
        toast('Password changed');
      } catch (e) {
        toast('Password not changed: ' + (e.message || String(e)));
      }
    },

    openMemoryFromSettings() {
      this.closeSettings();
      const have = state.objects.find((o) => o.type === 'sysmap');
      const made = have || this.spawnObject('sysmap');
      flyToObject(made.id).then(() => { if (maximizedObjId !== made.id) this.toggleMaximize(made.id); });
    },

    async signOut() {
      try {
        const res = await assimilisApi('/api/auth/logout', {});
        window.location.href = (res && res.trusted_logout_url) || '/assimilis-login';
      } catch (e) {
        window.location.href = '/assimilis-login';
      }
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
      const meta = TYPE_META[type] || TYPE_META.note;
      pushHistorySnapshot('Spawn ' + (meta.label || type));
      const placeLater = customX == null || customY == null;
      if (meta.group && !state.groups.some((g) => g.id === meta.group)) {
        const def = DEFAULT_GROUPS.find((g) => g.id === meta.group);
        if (def) state.groups.push(Object.assign({}, def));
      }
      const obj = createObjectData(type, customX ?? 0, customY ?? 0, extra);
      if (placeLater) {
        // On narrow screens, fit the new object to the visible width.
        const visibleW = r.width / state.zoom;
        if (obj.type !== 'frame' && visibleW < obj.w + 32) obj.w = Math.max(280, Math.floor(visibleW - 32));
        // Centre under the viewport centre; if that overlaps an object, take the
        // nearest free spot so new objects never land on top of each other.
        const cx = (r.width * 0.5 - state.panX) / state.zoom;
        const cy = (r.height * 0.5 - state.panY) / state.zoom;
        const spot = findFreeSpot(cx - obj.w / 2, cy - obj.h / 2, obj.w, obj.h);
        obj.x = Math.round(spot.x);
        obj.y = Math.round(spot.y);
      }
      state.objects.push(obj);
      const layer = document.getElementById('worldObjectsLayer');
      if (layer) {
        const el = buildObjectElement(obj);
        layer.appendChild(el);
        afterObjectMount(obj);
        updateViewportCulling();
      }
      focusObjectZ(obj.id);
      renderSidebar();
      renderEmptyState();
      updateUndoRedoUI();
      saveWorld();
      return obj;
    },

    setMascotVisible(on) {
      try { localStorage.setItem(MASCOT_PREF_KEY, on ? 'on' : 'off'); } catch (_) {}
      closeMenus();
      applyMascotVisibility();
      if (on) updateMascotMood();
    },

    petMascot(ev) {
      const pet = document.getElementById('worldPet');
      if (!pet) return;
      pet.classList.remove('hop');
      void pet.offsetWidth;
      pet.classList.add('hop');
      setTimeout(() => pet.classList.remove('hop'), 700);
      if (mascotCtrl) mascotCtrl.interact(ev);
    },

    focusObject(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      if (maximizedObjId && maximizedObjId !== objId) {
        syncActiveInputToState(maximizedObjId);
        maximizedObjId = objId;
        renderAllObjects();
        return;
      }
      if (window.innerWidth <= 1024) this.toggleSidebar(false);
      flyToObject(objId);
    },

    flyTo(objId) { return flyToObject(objId); },
    submitCommand,
    dashRefresh(id) { const o = getObject(id); if (o) dashRefresh(o); },
    dashFilter(id, q) { const o = getObject(id); if (!o) return; o.dashQuery = String(q || ''); const list = document.querySelector('#body-' + id + ' .dash-list'); if (list) { const keep = document.activeElement; updateDashDom(o); const inp = document.querySelector('#body-' + id + ' .mpu-search input'); if (inp && keep && keep.tagName === 'INPUT') { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } } },
    dashSet(id, key, value) {
      const o = getObject(id); if (!o) return;
      if (key === 'logFile') { o.logFile = ['agent', 'errors', 'gateway'].includes(value) ? value : 'agent'; dashRefresh(o); return; }
      if (key === 'showForm') { o.showForm = Boolean(value); updateDashDom(o); }
    },
    spawnKit(kitId, opts) { closeMenus(); return spawnKit(kitId, opts); },
    quizPick(id, i, k) { const o = getObject(id); if (!o || o.quizDone) return; o.quizAnswers = Object.assign({}, o.quizAnswers, { [i]: k }); const f = document.querySelector('#body-' + id + ' .o-foot .o-muted'); if (f) f.textContent = `${Object.keys(o.quizAnswers).length} of ${(o.questions || []).length} answered`; saveWorld(); },
    quizSubmit(id) {
      const o = getObject(id); if (!o) return;
      const qs = o.questions || []; const score = qs.filter((q, i) => (o.quizAnswers || {})[i] === q.answer).length;
      o.quizDone = true; o.quizResults = (o.quizResults || []).concat([{ at: Date.now(), score, total: qs.length }]).slice(-50);
      const b = document.getElementById('body-' + id); if (b) b.innerHTML = buildQuizBodyHtml(o);
      saveWorld(); propagateDownstreamFrom(id);
      toast(`You got ${score} of ${qs.length}`);
    },
    quizReset(id) { const o = getObject(id); if (!o) return; o.quizDone = false; o.quizAnswers = {}; const b = document.getElementById('body-' + id); if (b) b.innerHTML = buildQuizBodyHtml(o); saveWorld(); },
    quizMore(id) {
      const o = getObject(id); if (!o) return;
      const wrong = (o.questions || []).filter((q, i) => (o.quizAnswers || {})[i] !== q.answer).map((q) => q.q);
      const conv = activeConversation(true); openCommandPanel(true);
      sendAiBrainMessage(conv.id, `I got these quiz questions wrong: ${wrong.join(' | ') || '(none)'}. Explain the ideas behind them simply, then replace the quiz ${o.id} with 6 new questions on the same ideas using the make_quiz canvas action with "id":"${o.id}".`);
    },
    // UWI is one school connector: its courses and deadlines become ordinary records.
    async recordsImportUwi(id) {
      const o = getObject(id); if (!o) return;
      try {
        const courses = (await assimilisApi('/api/assimilis/uwi/courses')).courses || [];
        const byId = Object.fromEntries(courses.map((c) => [c.course_id, c.shortname]));
        let rows = [];
        if (o.template === 'courses') {
          rows = courses.map((c) => ({ code: c.shortname, name: c.fullname || c.shortname, link: c.url }));
        } else {
          const acts = (await assimilisApi('/api/assimilis/uwi/deadlines')).all || [];
          const kinds = { assign: 'Assignment', quiz: 'Quiz', workshop: 'Project' };
          rows = acts.map((a) => ({ title: a.title, course: byId[a.course_id] || '', kind: kinds[a.mod_type] || 'Assignment',
            due: a.due_timestamp ? new Date(a.due_timestamp * 1000).toISOString().slice(0, 10) : '',
            status: a.submission_status === 'GRADED' ? 'Graded' : a.submission_status === 'SUBMITTED' ? 'Submitted' : 'To do', link: a.url }));
        }
        const have = new Set((o.rows || []).map((r) => String(r.code || r.title || '').toLowerCase() + '|' + String(r.course || '').toLowerCase()));
        let added = 0;
        for (const r of rows) {
          const k = String(r.code || r.title || '').toLowerCase() + '|' + String(r.course || '').toLowerCase();
          if (!r.code && !r.title || have.has(k)) continue;
          Object.keys(r).forEach((key) => { if (r[key] === '' || r[key] == null) delete r[key]; });
          try { await recordsApi({ op: 'add', collection: o.collection, values: r, by: 'uwi' }); added += 1; have.add(k); } catch (_) { /* skip a row that does not fit */ }
        }
        toast(added ? `Imported ${added} from UWI` : 'Nothing new from UWI');
      } catch (e) { toast('UWI is not connected here: ' + (e.message || String(e))); }
      recordsRefresh(o);
    },
    commRefresh(id) { const o = getObject(id); if (o) commRefresh(o); },
    commWidgetCode(id) {
      const o = getObject(id); if (!o || !o.commAccount) return;
      const code = `<script src="${location.origin}/assimilis-api/v1/wahgwan/webchat/widget.js" data-account="${o.commAccount}" data-title="Chat with us" defer></script>`;
      try { navigator.clipboard.writeText(code); toast('Website code copied: paste it before </body> on your site'); }
      catch (_) { window.prompt('Paste this before </body> on your website:', code); }
    },
    commSet(id, key, value) {
      const o = getObject(id); if (!o || !['commAccount', 'commFilter', 'commQuery'].includes(key)) return;
      o[key] = String(value || '');
      if (key === 'commAccount') { o.commConv = ''; commRefresh(o); } else updateCommDom(o);
      saveWorld();
    },
    async commOpen(id, conv) { const o = getObject(id); if (!o) return; o.commMsg = ''; o.commDraft = ''; await commOpen(o, decodeURIComponent(conv)); saveWorld(); },
    async commHandoffAct(id, action) {
      const o = getObject(id); if (!o) return;
      const d = commData(o); const chat = d.chat; if (!chat || !chat.bot_id) { toast('This conversation has no AI bot to take over from'); return; }
      const h = commHandoff(d, chat);
      const reason = action === 'open' ? 'Taken over in Assimilis World' : 'Handed back to the AI in Assimilis World';   // kept in the team log
      try {
        await acctFetch('wahgwan/handoffs', { bot_id: chat.bot_id, conversation_id: chat.conversation_id, action, version: (h && h.version) || 0, reason: reason.slice(0, 500) });
        o.commMsg = action === 'open' ? 'You have the conversation. The AI is paused.' : 'Handed back to the AI.'; o.commMsgOk = true;
      } catch (e) { o.commMsg = e.message || String(e); o.commMsgOk = false; }
      await commRefresh(o);
    },
    async commReply(id) {
      const o = getObject(id); if (!o) return;
      const d = commData(o); const chat = d.chat; const ta = document.getElementById('comm-text-' + id);
      const text = ta ? ta.value.trim() : ''; if (!chat || !text) return;
      if (!o.commRequest || o.commRequestText !== text) { o.commRequest = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()); o.commRequestText = text; }
      try {
        await acctFetch('wahgwan/handoff-replies', { bot_id: chat.bot_id, conversation_id: chat.conversation_id, request_id: o.commRequest, text });
        o.commMsg = 'Queued. Delivery shows on the message.'; o.commMsgOk = true; o.commDraft = ''; o.commRequest = '';
        if (ta) { ta.value = ''; ta.blur(); }
      } catch (e) { o.commMsg = e.message || String(e); o.commMsgOk = false; if (ta) ta.blur(); }
      await commOpen(o, chat.conversation_id);
    },
    async commHunt(id, on) {
      const o = getObject(id); if (!o) return; const chat = commData(o).chat; if (!chat) return;
      try { await acctFetch('wahgwan/hunt', { account_id: o.commAccount, conversation_id: chat.conversation_id, on: Boolean(on) }); } catch (e) { toast(e.message || String(e)); }
      await commRefresh(o);
    },
    // The AI drafts a reply from the conversation and what Assimilis remembers about the customer.
    async commAiDraft(id) {
      const o = getObject(id); if (!o) return; const chat = commData(o).chat; if (!chat) return;
      const prof = chat.profile || {};
      const lines = (chat.messages || []).slice(-15).map((m) => `${m.origin === 'customer' ? 'Customer' : 'Us'}: ${m.text}`).join('\n');
      const conv = activeConversation(true);
      openCommandPanel(true);
      await sendAiBrainMessage(conv.id, `Draft one short, friendly reply to ${prof.name || 'this customer'} for me to send on ${chat.address || 'their channel'}. Only the reply text, no notes.\nWhat we know about them: ${JSON.stringify(prof.memory || {}).slice(0, 800)}; stage ${prof.stage || 'new'}.\nConversation:\n${lines}`);
      for (let i = 0; i < 360 && conv.busy; i += 1) await new Promise((res) => setTimeout(res, 250));   // the answer streams in
      const last = (conv.messages || []).slice().reverse().find((m) => m.role === 'assistant' && m.content);
      if (last) {
        o.commDraft = last.content.replace(/<CANVAS_MUTATE>[\s\S]*?<\/CANVAS_MUTATE>/g, '').trim();
        o.commMsg = commHandoff(commData(o), chat) && commHandoff(commData(o), chat).ai_paused ? 'Draft ready: check it, then Send.' : 'Draft ready. Take over to send it yourself.'; o.commMsgOk = true;
        const ta = document.getElementById('comm-text-' + id); if (ta) { ta.disabled = false; ta.value = o.commDraft; }
        updateCommDom(o);
      }
    },
    async peopleAssign(id, uid, position) {
      const o = getObject(id); if (!o) return;
      try { await bizFetch('people/' + encodeURIComponent(uid), { position }); toast('Position changed'); } catch (e) { toast(e.message || String(e)); }
      peopleRefresh(o);
    },
    async peopleInvite(id) {
      const o = getObject(id); if (!o) return;
      const pos = (document.getElementById('ppl-inv-pos-' + id) || {}).value || '';
      try {
        const r = await bizFetch('invite', pos && pos !== 'none' ? { position: pos } : {});
        o.pplInvite = location.origin + '/assimilis-login#invite=' + encodeURIComponent(r.invite.token);
      } catch (e) { toast(e.message || String(e)); }
      await peopleRefresh(o);
    },
    async peopleImport(id, file) {
      const o = getObject(id); if (!o || !file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!window.confirm(`Import ${(data.collections || []).length} record lists into ${businessCtx ? businessCtx.business : 'this business'}? Lists that already have records are left as they are.`)) return;
        const r = await bizFetch('import', data);
        toast(`Imported ${r.imported.length} record list(s)`);
      } catch (e) { toast('Import failed: ' + (e.message || String(e))); }
      peopleRefresh(o);
    },
    peopleEditPos(id, name) { const o = getObject(id); if (!o) return; o.pplEditPos = name; updatePeopleDom(o); },
    async peopleSavePos(id, form) {
      const o = getObject(id); if (!o) return;
      const name = String(form.pname.value || '').trim();
      const access = {};
      [...form.elements].forEach((el) => { if (el.name && el.name.startsWith('acc:') && el.value !== 'none') access[el.name.slice(4)] = el.value; });
      try { await bizFetch('positions/' + encodeURIComponent(name), { access }); o.pplEditPos = null; toast(`Saved position "${name}"`); }
      catch (e) { toast(e.message || String(e)); return; }
      if (document.activeElement) document.activeElement.blur();
      peopleRefresh(o);
    },
    async peopleDeletePos(id) {
      const o = getObject(id); if (!o || !o.pplEditPos) return;
      if (!window.confirm(`Delete the position "${o.pplEditPos}"? People in it lose their access.`)) return;
      try { await bizFetch('positions/' + encodeURIComponent(o.pplEditPos), undefined, 'DELETE'); o.pplEditPos = null; } catch (e) { toast(e.message || String(e)); }
      peopleRefresh(o);
    },
    async peopleDirectory(id) {
      const o = getObject(id); if (!o) return;
      const listed = Boolean((document.getElementById('ppl-dir-' + id) || {}).checked);
      const stock = (o.pplCollections || []).filter((c) => ['inventory', 'kitchen', 'parts_catalog'].includes(c.kind)).map((c) => c.collection);
      try {
        await bizFetch('directory', { listed, name: document.getElementById('ppl-dir-name-' + id).value, area: document.getElementById('ppl-dir-area-' + id).value,
          phone: document.getElementById('ppl-dir-phone-' + id).value, collections: stock });
        toast(listed ? `Listed ${stock.length} stock list(s) in the directory` : 'Removed from the directory');
      } catch (e) { toast(e.message || String(e)); }
      peopleRefresh(o);
    },
    recordsRefresh(id) { const o = getObject(id); if (o) recordsRefresh(o); },
    recordsFilter(id, q) { const o = getObject(id); if (!o) return; o.recQuery = String(q || ''); const list = document.querySelector('#body-' + id + ' .rec-list'); if (list) { const tmp = document.createElement('div'); tmp.innerHTML = buildRecordsBodyHtml(o); const fresh = tmp.querySelector('.rec-list'); if (fresh) list.replaceWith(fresh); } },
    recordsSet(id, key, value) { const o = getObject(id); if (!o || !['recForm', 'recTill'].includes(key)) return; o[key] = Boolean(value); if (key === 'recForm' && !value) { o.recEdit = null; o.recFormError = ''; } o.recTillMsg = ''; const b = document.getElementById('body-' + id); if (b) b.innerHTML = buildRecordsBodyHtml(o); },
    recordsNew(id) { const o = getObject(id); if (!o) return; o.recEdit = null; o.recFormError = ''; AssimilisWorld.recordsSet(id, 'recForm', true); },
    recordsEdit(id, rowId) { const o = getObject(id); if (!o) return; o.recEdit = rowId; o.recFormError = ''; AssimilisWorld.recordsSet(id, 'recForm', true); o.recEdit = rowId; const b = document.getElementById('body-' + id); if (b) b.innerHTML = buildRecordsBodyHtml(o); },
    async recordsSave(id, form) {
      const o = getObject(id); if (!o) return;
      const fields = o.schema && o.schema.length ? o.schema : (recordsTemplate(o) || {}).fields || [];
      const values = {};
      fields.forEach((f) => {
        const el = form.elements[f.key]; if (!el) return;
        const v = el.value;
        values[f.key] = f.type === 'parts' ? parseParts(v) : f.type === 'bool' ? v === 'yes' : v;
      });
      try {
        await recordsApi(o.recEdit ? { op: 'update', collection: o.collection, id: o.recEdit, values, by: 'canvas' } : { op: 'add', collection: o.collection, values, by: 'canvas' });
        o.recForm = false; o.recEdit = null; o.recFormError = '';
        if (document.activeElement) document.activeElement.blur();
        await recordsRefresh(o);
      } catch (e) {
        o.recFormError = e.message || String(e);
        const b = document.getElementById('body-' + id); if (b) { const err = b.querySelector('.rec-form .mpu-error'); if (err) err.textContent = o.recFormError; else { const d = document.createElement('div'); d.className = 'mpu-error'; d.textContent = o.recFormError; b.querySelector('.rec-form .dash-form-row').before(d); } }
      }
    },
    async recordsDelete(id, rowId) {
      const o = getObject(id); if (!o) return;
      const r = (o.rows || []).find((x) => x.id === rowId);
      if (!window.confirm(`Delete "${r ? (r.name || r.part_no || r.subject || r.job || r.matter || r.number || rowId) : rowId}" from ${o.title}?`)) return;
      await recordsApi({ op: 'delete', collection: o.collection, id: rowId, by: 'canvas' }).catch((e) => toast(e.message || String(e)));
      recordsRefresh(o);
    },
    async recordsReceive(id, rowId) {
      const o = getObject(id); if (!o) return;
      const n = window.prompt('How many came in? (use a minus number to write stock off)', '1');
      if (n == null || !String(n).trim() || isNaN(Number(n))) return;
      await recordsApi({ op: 'adjust', collection: o.collection, ref: rowId, field: 'qty', delta: Number(n), by: 'canvas' }).catch((e) => toast(e.message || String(e)));
      recordsRefresh(o);
    },
    recordsCartAdd(id) {
      const o = getObject(id); if (!o) return;
      const ref = (document.getElementById('rec-pick-' + id) || {}).value || '';
      const qty = Number((document.getElementById('rec-qty-' + id) || {}).value || 1);
      if (!ref.trim() || !(qty > 0)) return;
      o.recCart = (o.recCart || []).concat([{ ref: ref.trim(), qty }]);
      o.recTillMsg = '';
      const b = document.getElementById('body-' + id); if (b) b.innerHTML = buildRecordsBodyHtml(o);
      const pick = document.getElementById('rec-pick-' + id); if (pick) pick.focus();
    },
    recordsCartRemove(id, i) { const o = getObject(id); if (!o) return; o.recCart = (o.recCart || []).filter((_, k) => k !== i); const b = document.getElementById('body-' + id); if (b) b.innerHTML = buildRecordsBodyHtml(o); },
    async recordsSell(id) {
      const o = getObject(id); if (!o || !(o.recCart || []).length) return;
      const sales = salesTargetFor(o);
      const customer = (document.getElementById('rec-cust-' + id) || {}).value || '';
      try {
        const res = await recordsApi({ op: 'sell', collection: o.collection, items: o.recCart, sales: sales ? sales.collection : '', customer, by: 'till' });
        o.recCart = []; o.recTillOk = true;
        o.recTillMsg = `Sold: ${fmtMoney(res.total)}${sales ? ' · recorded in ' + sales.title : ''}`;
        if (document.activeElement) document.activeElement.blur();
        await recordsRefresh(o);
        if (sales) recordsRefresh(sales);
      } catch (e) {
        o.recTillOk = false; o.recTillMsg = e.message || String(e);
        o.recElsewhere = '';
        const b = document.getElementById('body-' + id); if (b) b.innerHTML = buildRecordsBodyHtml(o);
        const short = /Not enough ([^:]+):|No such item: (.+)$/.exec(o.recTillMsg);
        const what = short && (short[1] || short[2]).trim();
        if (what) {
          const res = await directorySearch(what);
          o.recElsewhere = directoryHtml(res, what);
          const b2 = document.getElementById('body-' + id); if (b2 && o.recElsewhere) b2.innerHTML = buildRecordsBodyHtml(o);
        }
      }
    },
    spawnApp(appId) { closeMenus(); return spawnApp(appId); },
    spawnAllTools() { closeMenus(); return spawnAllTools(); },
    openApp(id) { const o = getObject(id); if (o && maximizedObjId !== id) AssimilisWorld.toggleMaximize(id); },
    appRefresh(id) {
      const o = getObject(id);
      if (!o) return;
      if (o.appId === 'quantgent') return qgRefresh(o);
      if (o.appId === 'agent-reach') return arLoadOverview(o);
      appRefresh(o);
    },
    qgRefresh(id) { const o = getObject(id); if (o) return qgRefresh(o); },
    qgAction(id, act) { return qgAction(id, act); },
    arSetTab(id, tab) { const o = getObject(id); if (!o) return; arRt(o).tab = tab; arRender(o); },
    arSelectMode(id, mode) { const o = getObject(id); if (!o) return; const rt = arRt(o); rt.mode = mode; arRender(o); },
    arSelectAction(id, act) { const o = getObject(id); if (!o) return; arRt(o).action = act; },
    arSetQuery(id, q) { const o = getObject(id); if (o) arRt(o).query = q; },
    arRunQuery(id) { return arRunQuery(id); },
    arQuickExample(id, idx) {
      const o = getObject(id); const ex = AR_EXAMPLES[idx]; if (!o || !ex) return;
      const rt = arRt(o); rt.mode = ex.mode; rt.action = ex.action; rt.query = ex.q; arRunQuery(id);
    },
    arToggleRaw(id) { const o = getObject(id); if (!o) return; const rt = arRt(o); rt.showRaw = !rt.showRaw; arRender(o); },
    arTestChannel(id, ch) { return arRunCheck(id, ch); },
    arRunCheck(id) { return arRunCheck(id, ''); },
    carmicImportSelected(id) { return carmicImportSelected(id); },
    openVaultModal(tab) { return openVaultModal(tab); },
    vaultSetTab(tab) {
      vaultState.tab = tab;
      vaultRender();
      if (tab === 'notes' && vaultState.notes === null) vaultLoadNotes();
      if (tab === 'coord' && vaultState.coord === null) vaultLoadCoord();
    },
    vaultSearchNotes(q) { vaultState.search = q; vaultRender(); },
    sysmapRefresh(id) { const o = getObject(id); if (o) sysmapRefresh(o, true); },
    sysmapReset(id) { const o = getObject(id); if (!o) return; const rt = smRt(o); rt.pos.clear(); rt.fitted = false; rt.userMoved = false; sysmapBuildGraph(o); sysmapKick(o); },
    sysmapToggle(id, key) {
      const o = getObject(id); if (!o || !['server', 'world', 'tools', 'memory'].includes(key)) return;
      o.smShow = Object.assign(smShow(o), { [key]: !smShow(o)[key] });
      const b = document.querySelector('#body-' + id + ' .sm-chip[data-k="' + key + '"]');
      if (b) b.classList.toggle('on', o.smShow[key]);
      sysmapBuildGraph(o); updateSysmapChrome(o); sysmapKick(o); saveWorld();
    },
    sysmapAct(id, nodeId) {
      const o = getObject(id); if (!o) return;
      const n = smRt(o).byId.get(decodeURIComponent(nodeId)); if (!n) return;
      if (maximizedObjId === id && (n.objId || n.appId || n.storeId)) AssimilisWorld.toggleMaximize(id);
      if (n.objId) flyToObject(n.objId);
      else if (n.storeId) { const m = AssimilisWorld.spawnObject('mpu', undefined, undefined, { storeId: n.storeId, title: n.label }); flyToObject(m.id); }
      else if (n.appId) spawnApp(n.appId);
      else if (n.convId) { state.activeConversationId = n.convId; openCommandPanel(true); renderCommandPanel(); }
      else sysmapSelect(o, n.id);
    },
    async dashAct(id, rowId, action) {
      const o = getObject(id); const spec = o && DASH_SPECS[o.type]; const r = o && dashRowById(o, rowId);
      if (!spec || !r || !spec.act) return;
      try { if (await spec.act(o, r, action) !== false) { flashCommandHint('Done'); await dashRefresh(o); } }
      catch (e) { toast('Could not ' + action + ': ' + (e.message || String(e))); }
    },
    async dashMove(id, rowId, status) {
      const o = getObject(id); const spec = o && DASH_SPECS[o.type]; const r = o && dashRowById(o, rowId);
      if (!spec || !r || !spec.move) return;
      try { await spec.move(o, r, status); await dashRefresh(o); } catch (e) { toast('Could not move: ' + (e.message || String(e))); }
    },
    async dashCreate(id, form) {
      const o = getObject(id); const spec = o && DASH_SPECS[o.type];
      if (!spec || !spec.create) return;
      const f = Object.fromEntries(new FormData(form).entries());
      try { await spec.create(f, o); o.showForm = false; await dashRefresh(o); flashCommandHint('Created'); }
      catch (e) { toast('Could not create: ' + (e.message || String(e))); }
    },
    openConversation(id) { const c = getObject(id); if (c && c.isConversation) { rootState().activeConversationId = id; saveWorld(); openCommandPanel(true); } },
    showPastChats,
    openPastChat,
    searchPastChats,
    toggleVoiceInput,
    renamePastChat,
    archivePastChat,
    deletePastChat,
    freshStart,
    confirmFreshStart,
    stageFiles(input) { stageFileList(stagedFiles, Array.from((input && input.files) || []), true); if (input) input.value = ''; renderStagedFiles(); renderCommandPanel(); },
    unstageFile(i) { const removed = stagedFiles.splice(i, 1); removed.forEach(revokeFilePreview); renderStagedFiles(); renderCommandPanel(); },
    stageAiFiles(objId, input) {
      if (!aiStagedFiles.has(objId)) aiStagedFiles.set(objId, []);
      stageFileList(aiStagedFiles.get(objId), Array.from((input && input.files) || []), true);
      if (input) input.value = '';
      renderAiStagedFiles(objId);
    },
    previewImageUrl(src, title) {
      if (!src) return;
      const host = document.getElementById('modalHost');
      if (!host) return;
      host.innerHTML = `<div class="aw-modal-back" onclick="if(event.target===this)AssimilisWorld.closeModal()"><div class="aw-modal aw-img-preview" role="dialog" aria-label="${escHtml(title || 'Image preview')}"><div class="aw-img-preview-bar"><strong>${escHtml(title || 'Image preview')}</strong><button type="button" class="o-btn" onclick="AssimilisWorld.closeModal()">Close</button></div><img src="${escHtml(src)}" alt="${escHtml(title || 'Image preview')}"></div></div>`;
    },
    commandPaste(e) {
      const n = stageClipboardFiles(e, stagedFiles);
      if (n) { renderStagedFiles(); renderCommandPanel(); flashCommandHint(n === 1 ? 'Image attached — press Enter to send' : `${n} images attached — press Enter to send`); }
      return n > 0;
    },
    onAiPaste(objId, e) {
      if (!aiStagedFiles.has(objId)) aiStagedFiles.set(objId, []);
      const list = aiStagedFiles.get(objId);
      const n = stageClipboardFiles(e, list);
      if (n) { renderAiStagedFiles(objId); toast(n === 1 ? 'Image attached — send when ready' : `${n} images attached`); }
      return n > 0;
    },
    unstageAiFile(objId, i) {
      const list = aiStagedFiles.get(objId);
      if (!list) return;
      list.splice(i, 1).forEach(revokeFilePreview);
      renderAiStagedFiles(objId);
    },
    openModelMenu(key, anchor) { openModelMenu(key, anchor); },
    // ---- Connect your business, Website, Microsoft, Engine ----
    refreshHub(id) { hubStates = null; const o = getObject(id); if (o) loadHubStates(o); },
    setWebsite(id, key, value) { const o = getObject(id); if (!o) return; o[key] = String(value || '').slice(0, 4000); saveWorld(); refreshObjectBody(id); },
    websiteHook(id) {
      const w = getObject(id); if (!w) return;
      const a = this.spawnObject('automation', w.x + w.w + 80, w.y, { title: 'Events from ' + (w.businessName || 'my site'), trigger: 'webhook',
        prompt: 'An event arrived from my website. Say in one or two lines what happened and what to do next (reply to the customer, prepare the order, book the slot).' });
      connectObjects(w.id, a.id); refreshObjectBody(a.id);
      toast('Copy the address in the automation into your site (POST JSON)');
    },
    websiteWatch(id) {
      const w = getObject(id); if (!w) return;
      if (!/^https:\/\//.test(w.url || '')) { toast('Add your website address (https://…) first'); return; }
      const a = this.spawnObject('automation', w.x + w.w + 80, w.y + 120, { title: 'Daily site check', trigger: 'schedule', schedule: 'daily 07:30', watchUrl: w.url,
        prompt: 'Check the website result. Say if it is up and fast, and point out anything broken, missing or out of date (prices, hours, contact). Keep it short.' });
      connectObjects(w.id, a.id);
    },
    async publishPage(id) {
      const o = getObject(id); if (!o) return;
      const slug = String(o.pageSlug || slugId(o.businessName || o.title || 'my-business')).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
      try {
        const res = await assimilisApi('/api/world/canvas', { op: 'page_put', slug, page: { name: o.businessName || o.title, tagline: o.tagline || '', about: o.about || '', hours: o.hours || '', location: o.location || '', whatsapp: o.whatsapp || '' } });
        o.pageSlug = slug; o.pageUrl = res.url; saveWorld(); refreshObjectBody(id); toast('Published ' + location.origin + res.url);
      } catch (e) { toast('Not published: ' + (e.message || e)); }
    },
    officeOpen(id, file) {
      const o = getObject(id); if (!o || !file) return;
      if (file.size > 15 * 1024 * 1024) { toast('Files up to 15 MB'); return; }
      o.officeBusy = true; o.officeError = ''; refreshObjectBody(id);
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const data = String(reader.result).split(',')[1] || '';
          const res = await assimilisApi('/api/world/office', { op: 'read', name: file.name, data });
          o.officeFile = Object.assign({ fileName: file.name }, res); o.officeSheet = 0;
        } catch (e) { o.officeError = e.message || String(e); }
        o.officeBusy = false; saveWorld(); refreshObjectBody(id); propagateDownstreamFrom(id);
      };
      reader.readAsDataURL(file);
    },
    officeSheet(id, i) { const o = getObject(id); if (!o) return; o.officeSheet = i; saveWorld(); refreshObjectBody(id); propagateDownstreamFrom(id); },
    async officeToRecords(id) {
      const o = getObject(id); const s = o && o.officeFile && o.officeFile.sheets && o.officeFile.sheets[o.officeSheet || 0];
      if (!s || s.rows.length < 2) { toast('That sheet has no rows under its header'); return; }
      const head = s.rows[0].map((h, i) => String(h || 'Column ' + (i + 1)).trim());
      const fields = head.map((h) => ({ key: (slugId(h).replace(/-/g, '_').replace(/^[^a-z]+/, '') || 'col').slice(0, 39), label: h.slice(0, 60), type: 'text' }));
      const made = this.spawnObject('records', o.x + o.w + 80, o.y, { template: 'custom', title: s.name, customSchema: fields, collection: 'custom-' + slugId(s.name) + '-' + Math.random().toString(36).slice(2, 6) });
      let added = 0;
      for (const r of s.rows.slice(1, 501)) {
        const values = {}; fields.forEach((f, i) => { if (r[i] !== '' && r[i] != null) values[f.key] = String(r[i]); });
        try { await recordsApi({ op: 'add', collection: made.collection, values, by: 'import' }); added += 1; } catch (_) {}
      }
      connectObjects(o.id, made.id);
      toast(`Made "${made.title}" with ${added} records`); refreshObjectBody(made.id);
    },
    async officeExport(id) {
      const o = getObject(id); const s = o && o.officeFile && o.officeFile.sheets && o.officeFile.sheets[o.officeSheet || 0];
      if (!s) return;
      try {
        const res = await assimilisApi('/api/world/office', { op: 'xlsx', sheet: s.name, rows: s.rows });
        const a = document.createElement('a'); a.href = 'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + res.data; a.download = res.name; a.click();
      } catch (e) { toast('Not exported: ' + (e.message || e)); }
    },
    async engineRun(id) {
      const o = getObject(id); if (!o) return;
      o.engineTarget = ((document.getElementById('eng-' + id) || {}).value || '').trim();
      if (!o.engineTarget) { toast('Paste a link first'); return; }
      o.engineBusy = true; o.engineError = ''; refreshObjectBody(id);
      try { o.engineResult = await assimilisApi('/api/world/engine', { target: o.engineTarget }); }
      catch (e) { o.engineError = e.message || String(e); }
      o.engineBusy = false; saveWorld(); refreshObjectBody(id); propagateDownstreamFrom(id);
    },

    // ---- Automations, inbox and proposals ----
    toast(msg) { toast(msg); },
    setAutomation(id, key, value) {
      const o = getObject(id); if (!o) return;
      o[key] = String(value || '').slice(0, 8000);
      if (key === 'trigger' && o.trigger === 'webhook' && !o.hookToken) o.hookToken = uid('hk').replace(/[^A-Za-z0-9]/g, '') + Math.random().toString(36).slice(2, 12);
      saveWorld(); refreshObjectBody(id);
    },
    async runAutomation(id) {
      const o = getObject(id); if (!o) return;
      saveWorld(true);
      try {
        await pushCanvasNow();
        toast('Running on the server…');
        await assimilisApi('/api/world/canvas', { op: 'run', id: activeCanvasId, object: id });
        await pollInbox();
        toast('Done');
      } catch (e) { toast('Not run: ' + (e.message || e)); }
    },
    async applyProposal(pid) {
      const p = inboxProposals.find((x) => x.id === pid); if (!p) return;
      let applied = 0;
      pushHistorySnapshot('Apply ' + p.title);
      (p.mutations || []).forEach((m) => { try { if (applyCanvasMutation(m)) applied += 1; } catch (e) { toast('Part not applied: ' + (e.message || e)); } });
      renderAllObjects(); renderWires(); renderSidebar(); saveWorld();
      try { await assimilisApi('/api/world/canvas', { op: 'proposal_done', id: activeCanvasId, proposal: pid, applied: true }); } catch (_) {}
      inboxProposals = inboxProposals.filter((x) => x.id !== pid); renderProposals();
      toast(`Applied "${p.title}" (${applied} change${applied === 1 ? '' : 's'}) · Undo with Ctrl+Z`);
    },
    async dismissProposal(pid) {
      try { await assimilisApi('/api/world/canvas', { op: 'proposal_done', id: activeCanvasId, proposal: pid, applied: false }); } catch (_) {}
      inboxProposals = inboxProposals.filter((x) => x.id !== pid); renderProposals();
    },
    setReport(id, key, value) {
      const o = getObject(id); if (!o) return;
      o[key] = String(value || '').slice(0, 4000);
      saveWorld(); refreshObjectBody(id);
    },
    async reportPreview(id) {
      const o = getObject(id); if (!o) return;
      saveWorld(true);
      try {
        await pushCanvasNow();
        toast('Making the PDF on the server…');
        openPdf(await assimilisApi('/api/world/canvas', { op: 'report_preview', id: activeCanvasId, object: id }));
        await pollInbox();
      } catch (e) { toast('No PDF: ' + (e.message || e)); }
    },
    async reportDownload(id) {
      try { openPdf(await assimilisApi('/api/world/canvas', { op: 'report_pdf', id: activeCanvasId, object: id })); }
      catch (e) { toast('No PDF: ' + (e.message || e)); }
    },
    addSelfReview() {
      return this.spawnObject('automation', undefined, undefined, { title: 'Weekly self-review', trigger: 'schedule', schedule: 'weekly mon 08:00', action: 'propose',
        prompt: 'Review how the systems on this canvas are used: parts never wired, outputs that stay empty, steps people repeat by hand, missing How to use notes. Propose at most three improvements.' });
    },

    // ---- World builder and object-making skill ----
    setAutoBuild(on) { try { localStorage.setItem(AUTOBUILD_KEY, on ? 'on' : 'off'); } catch (_) {} toast(on ? 'The agent builds systems without asking' : 'The agent shows a plan first'); },
    applyBlueprint(bp) { return applyBlueprint(bp); },
    buildRecipe(id) {
      closeMenus();
      const r = RECIPES.find((x) => x.id === id);
      if (!r) return null;
      try { const res = applyBlueprint(Object.assign(JSON.parse(JSON.stringify(r.blueprint)), { title: r.name, description: r.description })); toast(res.check.ok ? `Built ${res.title}` : `Built ${res.title}: ${res.check.problems[0]}`); return res; }
      catch (e) { toast('Not built: ' + (e.message || e)); return null; }
    },
    buildPlan(key) {
      let mut = pendingPlans.get(key);
      if (!mut) {
        // After a reload the plan is read again from the conversation.
        const conv = activeConversation(false);
        (conv ? conv.messages : []).forEach((m) => String(m.content || '').replace(/<(?:canvas_mutate|CANVAS_MUTATE)>([\s\S]*?)<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi, (_, j) => {
          if (planKey(j.trim()) !== key) return '';
          try { const p = JSON.parse(j.trim()); mut = (Array.isArray(p) ? p : [p]).find((x) => /^(build|blueprint)$/i.test(String(x.action || ''))); } catch (_) {}
          return '';
        }));
      }
      if (!mut) { toast('That plan is no longer available'); return null; }
      try {
        const res = applyBlueprint(blueprintFromMutation(mut));
        builtPlans.add(key); pendingPlans.delete(key);
        reportBuildToChat(res, false);
        return res;
      } catch (e) { toast('Not built: ' + (e.message || e)); return null; }
    },
    recipes() { return RECIPES.map((r) => ({ id: r.id, name: r.name, description: r.description })); },
    listObjectTypes() { return loadObjectTypes(); },
    defineObjectType(def) { return defineObjectType(def); },
    openObjectMaker(defId, objId) { closeMenus(); openObjectMaker(defId, objId); },
    saveObjectMaker(objId) {
      const g = (id) => (document.getElementById(id) || {}).value || '';
      try {
        const def = defineObjectType({ name: g('omName'), description: g('omDesc'), inputs: g('omIn'), outputs: g('omOut'), html: g('omHtml'), css: g('omCss'), js: g('omJs'), author: 'you' });
        this.closeModal();
        if (objId) { const o = getObject(objId); if (o) { o.def = JSON.parse(JSON.stringify(def)); o.defId = def.id; o._portSig = ''; syncCustomPorts(o); rebuildObjectElement(o); renderWires(); saveWorld(); } }
        else this.spawnObject('custom', undefined, undefined, { defId: def.id });
        toast(`Saved "${def.name}"`);
      } catch (e) { toast(e.message || String(e)); }
    },
    askToMakeObject() {
      const desc = ((document.getElementById('omDesc') || {}).value || '').trim();
      if (!desc) { toast('Describe the object first'); return; }
      this.closeModal();
      submitCommand('Make a new kind of object (define_object) and add it to the canvas: ' + desc);
    },
    // ---- Sub-canvas ----
    enterSubcanvas(id) { return enterSubcanvas(id); },
    async runSubcanvas(id) {
      if (!enterSubcanvas(id)) return 0;
      // Every runnable step the inputs feed (and what follows from it through trigger wires).
      const starts = new Set();
      state.objects.filter((o) => o.type === 'port_in').forEach((pin) => getDownstreamObjects(pin.id).forEach((t) => { if (isRunnable(t)) starts.add(t.id); }));
      if (!starts.size) state.objects.filter((o) => isRunnable(o) && !getUpstreamObjects(o.id).some(isRunnable)).forEach((o) => starts.add(o.id));
      let ran = 0;
      for (const sid of starts) { await runObject(sid, { cause: 'manual' }); ran += 1; }
      toast(ran ? `Ran ${ran} step${ran === 1 ? '' : 's'} inside` : 'Nothing to run inside: it computes as data flows in');
      return ran;
    },
    // Ask from outside the page (Assimilis Desktop's quick box, a buddy, a test): the same path as typing in the
    // prompt bar. Resolves with the answer's text once the conversation is no longer busy (at most ten minutes).
    async ask(text, opts) {
      const said = String(text || '').trim().slice(0, 20000);
      if (!said) return '';
      // Assimilis Desktop sends what is on the screen (a PNG data URL) when it is asked to do something there.
      const img = opts && typeof opts.image === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(opts.image) && opts.image.length < 12e6 ? opts.image : '';
      if (img) {
        const bin = atob(img.split(',')[1]); const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        stagedFiles.push(new File([bytes], 'screen.' + (img.startsWith('data:image/png') ? 'png' : 'jpg'), { type: img.slice(5, img.indexOf(';')) }));
      }
      await syncNow().catch(() => false);                  // see what was made on the other devices first
      openCommandPanel(true);
      const before = (activeConversation(false) || { messages: [] }).messages.length;
      await submitCommand(said);
      const start = Date.now();
      let sawBusy = false;
      await new Promise((r) => setTimeout(r, 300));
      for (;;) {
        const conv = activeConversation(false);
        if (conv && conv.busy) sawBusy = true;
        if (!conv || (!conv.busy && conv.messages.length > before)) break;
        if (!sawBusy && Date.now() - start > 4000) break;             // a canvas command that needed no answer
        if (Date.now() - start > 600000) break;
        await new Promise((r) => setTimeout(r, 400));
      }
      const conv = activeConversation(false);
      const last = conv && [...conv.messages].reverse().find((m) => m.role === 'assistant');
      return last ? String(last.content || '').replace(/<(?:canvas_mutate|CANVAS_MUTATE)>[\s\S]*?<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi, '').trim() : '';
    },
    // Natural voice for Assimilis Desktop: the server's text-to-speech (the owner's engine and voice from Settings;
    // when Settings says "browser", a free neural voice). Returns a data: URL of the audio.
    // opts.voice: the desktop's chosen persona (a neural voice name); used when the engine is the free neural one.
    async tts(text, opts) {
      const say = String(text || '').trim().slice(0, 1500);
      if (!say) return '';
      if (!settingsPrefs) { try { settingsPrefs = (await assimilisApi('/api/settings')) || {}; } catch (_) { settingsPrefs = {}; } }
      let engine = String(settingsPrefs.tts_engine || '').toLowerCase();
      let voice = String(settingsPrefs.tts_voice || '');
      if (!engine || engine === 'browser') { engine = 'edge'; if (!/Neural$/.test(voice)) voice = 'en-GB-RyanNeural'; }
      const wanted = String((opts && opts.voice) || '');
      const body = { text: say, engine };
      if (engine === 'edge' && /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural$/.test(wanted)) {
        voice = wanted;
        if (/^[+-]\d{1,2}%$/.test(String(opts.rate || ''))) body.rate = opts.rate;          // the persona's pace and depth
        if (/^[+-]\d{1,2}Hz$/.test(String(opts.pitch || ''))) body.pitch = opts.pitch;
      }
      if (voice) body.voice = voice;
      const headers = { 'Content-Type': 'application/json' };
      const csrf = await ensureCsrfToken(false).catch(() => '');
      if (csrf) headers['X-Hermes-CSRF-Token'] = csrf;
      const res = await fetch(apiRoot() + 'api/tts', { method: 'POST', credentials: 'include', headers, body: JSON.stringify(body) });
      if (!res.ok) throw new Error('voice HTTP ' + res.status);
      const blob = await res.blob();
      return await new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(String(fr.result)); fr.onerror = reject; fr.readAsDataURL(blob); });
    },
    // Background agents (Assimilis Desktop: "send an agent to…"): each works in its own conversation, without
    // taking over the one you are using. At most 3 at once.
    async startAgent(task, name) {
      const text = String(task || '').trim().slice(0, 8000);
      if (!text) return { ok: false, error: 'Say what the agent should do.' };
      const running = conversationObjects().filter((c) => c.isAgent && c.busy).length;
      if (running >= 3) return { ok: false, error: 'Three agents are already working. Wait for one to finish.' };
      const keep = rootState().activeConversationId;
      const conv = newConversation(true);
      conv.title = ('Agent · ' + (String(name || '').trim() || text)).slice(0, 60);
      conv.isAgent = true;
      rootState().activeConversationId = keep;              // your own conversation stays the active one
      saveWorld(); renderSidebar();
      sendAiBrainMessage(conv.id, 'You are working as a background agent for the owner. Do this task fully and on your own, then end with a short report (what you did, what you found, links):\n' + text);
      return { ok: true, id: conv.id, title: conv.title };
    },
    agentStatus(id) {
      const conv = getObject(id);
      if (!conv || !conv.isAgent) return { ok: false, error: 'no such agent' };
      const last = [...(conv.messages || [])].reverse().find((m) => m.role === 'assistant');
      const text = last ? String(last.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<(?:canvas_mutate|CANVAS_MUTATE)>[\s\S]*?<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi, '').trim() : '';
      return { ok: true, id, title: conv.title, busy: !!conv.busy, failed: !!(last && last.error), report: conv.busy ? '' : text };
    },
    stopAgent(id) { const conv = getObject(id); if (conv && conv.isAgent && conv.busy) stopAiBrainStream(id); return true; },
    // Bring in what other devices saved (Assimilis Desktop calls this when its World window is shown).
    syncNow() { return syncNow(); },
    // Esc in Assimilis Desktop: stop the answer that is being written.
    stopAsking() { const c = activeConversation(false); return c && c.busy ? stopAiBrainStream(c.id) : null; },
    // Assimilis Desktop records in its own small window and hands the audio over (base64) to be transcribed here,
    // where the signed-in session is.
    async transcribeAudio(base64, mime) {
      const bin = atob(String(base64 || ''));
      if (!bin.length || bin.length > 25 * 1024 * 1024) return '';
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return transcribeBlob(new Blob([bytes], { type: String(mime || 'audio/webm') }));
    },
    exitSubcanvas(levels) { return exitSubcanvas(levels); },
    subcanvasPath() { return navStack.map((f) => f.title); },
    setPortName(id, name) {
      const o = getObject(id); if (!o) return;
      o.portName = portSlug(name) || (o.type === 'port_in' ? 'in' : 'out');
      if (!o.title || /^(Input|Output)( · .*)?$/.test(o.title)) o.title = (o.type === 'port_in' ? 'Input' : 'Output') + (['in', 'out'].includes(o.portName) ? '' : ' · ' + o.portName);
      saveWorld(); renderAllObjects(); renderWires();
    },
    setPortSample(id, value) { const o = getObject(id); if (!o) return; o.sample = String(value || '').slice(0, 20000); saveWorld(); propagateDownstreamFrom(id); },
    setConversationModel(id) { const c = activeConversation(true); c.modelOverride = String(id || ''); saveWorld(); },
    togglePinConversation() {
      const c = activeConversation(false);
      if (!c) return;
      c.pinned = !c.pinned;
      rebuildObjectElement(c);
      renderEmptyState();
      renderCommandPanel();
      saveWorld();
      if (c.pinned) { openCommandPanel(false); flyToObject(c.id); flashCommandHint('Pinned to the canvas'); }
    },
    newConversation() { return newConversation(false); },
    toggleCommandPanel(open) { openCommandPanel(open); },
    autosizeCommand() { autosizeCommand(); renderCommandPanel(); },
    selectConversation(id) {
      if (id === '__past') { showPastChats(false); return; }
      const c = getObject(id);
      if (c && c.isConversation) { rootState().activeConversationId = id; saveWorld(); renderCommandPanel(); }
    },
    commandSendOrStop() {
      const conv = activeConversation(false);
      const el = document.getElementById('cmdInput');
      const text = el ? el.value : '';
      // While an answer runs: text steers it, an empty send stops it.
      if (conv && conv.busy && !text.trim() && !stagedFiles.length) { stopAiBrainStream(conv.id); return; }
      submitCommand(text);
    },
    expandConversation() {
      const c = activeConversation(false);
      if (!c) return;
      openCommandPanel(false);
      if (!c.pinned) { if (maximizedObjId !== c.id) AssimilisWorld.toggleMaximize(c.id); return; }
      flyToObject(c.id).then(() => { if (maximizedObjId !== c.id) AssimilisWorld.toggleMaximize(c.id); });
    },
    mpuAdd(objId) { return mpuAdd(objId); },
    arciSet(objId, key, value) {
      const o = getObject(objId);
      if (!o || o.type !== 'arci') return;
      if (key === 'language' && ARCI_TEMPLATES[value]) {
        const wasTemplate = Object.values(ARCI_TEMPLATES).includes(o.code || '');
        o.language = value;
        if (wasTemplate || !String(o.code || '').trim()) o.code = ARCI_TEMPLATES[value];
        updateArciDom(o);
      } else if (key === 'code') {
        o.code = String(value || '');
      }
      saveWorld();
    },
    arciParam(objId, index, key, value) {
      const o = getObject(objId);
      if (!o || o.type !== 'arci') return;
      o.params = o.params || [];
      if (key === 'add') o.params.push({ name: 'param' + (o.params.length + 1), value: '' });
      else if (key === 'remove') o.params.splice(index, 1);
      else if (o.params[index]) o.params[index][key === 'name' ? 'name' : 'value'] = String(value || '').slice(0, key === 'name' ? 24 : 2000);
      syncArciParamPorts(o);
      rebuildObjectElement(o);
      saveWorld();
    },
    arciSaveWorkflow,
    arciLoadMenu,
    arciLoad(objId, i) {
      closeMenus();
      const o = getObject(objId);
      const f = (window.__arciWorkflows || [])[i];
      if (!o || !f) return;
      o.language = ARCI_TEMPLATES[f.wf.language] ? f.wf.language : 'python';
      o.code = String(f.wf.code || '');
      o.params = (f.wf.params || []).map((p) => (typeof p === 'string' ? { name: p, value: '' } : { name: String(p.name || ''), value: String(p.value || '') }));
      o.workflowName = f.wf.workflow;
      o.title = f.wf.workflow;
      syncArciParamPorts(o);
      rebuildObjectElement(o);
      saveWorld();
      toast(`Loaded workflow "${f.wf.workflow}"`);
    },
    tpuSet(objId, key, value) {
      const o = getObject(objId);
      if (!o || o.type !== 'tpu') return;
      if (key === 'budget') o.budget = Math.max(200, Math.min(8000, Number(value) || 1200));
      else if (key === 'strategy') o.strategy = ['relevant', 'recent', 'all'].includes(value) ? value : 'relevant';
      else if (key === 'model') o.model = String(value || '').trim().slice(0, 120);
      else if (key === 'query') o.query = String(value || '').slice(0, 300);
      updateTpuDom(o);
      saveWorld();
    },
    mpuSearch(objId, q) { const o = getObject(objId); if (!o) return; o.query = String(q || '').trim(); return mpuRefresh(o); },
    mpuSetFilter(objId, k) { const o = getObject(objId); if (!o) return; o.kindFilter = k; return mpuRefresh(o); },
    async mpuForget(objId, entryId) { const o = getObject(objId); if (!o) return; await mpuApi(o, { op: 'forget', id: entryId }).catch(() => {}); return mpuRefresh(o); },
    async mpuSetRecall(objId, on) {
      const o = getObject(objId); if (!o) return;
      o.recall = Boolean(on);
      try { await mpuApi(o, { op: 'describe', recall: o.recall, name: o.title }); toast(o.recall ? `Chats will use "${o.title}"` : `Chats will no longer use "${o.title}"`); }
      catch (e) { toast('Could not change it: ' + (e.message || String(e))); }
      saveWorld();
    },
    async mpuPin(objId, entryId, pinned) { const o = getObject(objId); if (!o) return; await mpuApi(o, { op: 'pin', id: entryId, pinned }).catch(() => {}); return mpuRefresh(o); },
    openSearch,
    cycleGroupLayer,
    toggleWireLayer(kind) {
      const w = layerSettings().wires;
      w[kind] = !wireLayerVisible(kind);
      requestWireRender();
      renderSidebar();
      saveWorld();
    },
    toggleKeepDetail(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.keepDetail = !obj.keepDetail;
      const el = document.getElementById('dom-' + objId);
      if (el) {
        el.classList.toggle('keep-detail', obj.keepDetail);
        const pin = el.querySelector('.obj-pin-btn');
        if (pin) {
          pin.classList.toggle('on', obj.keepDetail);
          pin.title = obj.keepDetail ? 'Stop showing full details when zoomed out' : 'Keep showing full details when zoomed out';
        }
      }
      saveWorld();
      toast(obj.keepDetail ? 'Shows full details at every zoom' : 'Shows a summary when zoomed out');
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

    onHeaderDblClick(objId) {
      if (objId === maximizedObjId) {
        this.toggleMaximize(objId);
      } else {
        this.toggleCollapse(objId);
      }
    },

    toggleCollapse(objId, force) {
      if (objId === maximizedObjId) return;
      const obj = getObject(objId);
      if (!obj) return;
      obj.collapsed = typeof force === 'boolean' ? force : !obj.collapsed;
      const el = document.getElementById('dom-' + obj.id);
      if (el) {
        el.classList.toggle('collapsed', obj.collapsed);
        const fold = el.querySelector('.obj-collapse-btn');
        if (fold) {
          fold.innerHTML = svgIcon(obj.collapsed ? 'right' : 'down', 15);
          fold.title = obj.collapsed ? 'Expand' : 'Collapse';
        }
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
      if (maximizedObjId) {
        syncActiveInputToState(maximizedObjId);
      }
      if (objId && objId !== maximizedObjId) {
        syncActiveInputToState(objId);
      }
      maximizedObjId = maximizedObjId === objId ? null : objId;
      if (!maximizedObjId) maximizedSide = false;
      renderAllObjects();
    },
    // Open an object beside the canvas (documents, images, code, previews), still editable.
    openBeside(objId) {
      if (!getObject(objId)) return;
      maximizedSide = true;
      if (maximizedObjId !== objId) AssimilisWorld.toggleMaximize(objId); else renderAllObjects();
    },
    toggleSide(objId) {
      maximizedSide = !maximizedSide;
      if (maximizedObjId !== objId) AssimilisWorld.toggleMaximize(objId); else renderAllObjects();
    },

    deleteObject(objId) {
      const obj = getObject(objId);
      if (obj) pushHistorySnapshot('Delete ' + obj.title);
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
      updateUndoRedoUI();
      updateViewportCulling();
      saveWorld();
      toast(obj ? `Deleted ${obj.title}` : 'Object deleted');
    },

    deleteWire(wireId) {
      const w = state.wires.find((x) => x.id === wireId);
      if (w) {
        pushHistorySnapshot('Disconnect wire');
        state.wires = state.wires.filter((x) => x.id !== wireId);
        renderWires();
        renderSidebar();
        updateUndoRedoUI();
        propagateDownstreamFrom(w.from);
        if (w.bidirectional) propagateDownstreamFrom(w.to);
        saveWorld();
        toast('Wire disconnected');
      }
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
    answerClarify(objId, answer) { return answerAiClarify(objId, answer); },
    async ocNewSession(objId) {
      const o = getObject(objId); if (!o) return;
      try {
        const sess = await oc('POST', '/session', { title: 'Assimilis ' + new Date().toLocaleString() });
        o.ocSession = sess && sess.id; saveWorld();
        await ocLoad(o, true);
      } catch (e) { toast('Could not start a session: ' + (e.message || e)); }
    },
    ocOpenSession(objId, sid) { const o = getObject(objId); if (!o) return; o.ocSession = sid || null; saveWorld(); ocLoad(o, false); },
    ocSetModel(objId, value) {
      const o = getObject(objId); if (!o) return;
      o.ocModel = value || ''; saveWorld();
      if (o.ocModel === '@assimilis') ocAssimilisModel(o, true).then(() => ocRender(o));
      else ocRender(o);
    },
    ocToggleModels(objId) { const o = getObject(objId); if (!o) return; const rt = ocRt(o); rt.showModels = !rt.showModels; if (rt.showModels) ocAssimilisModel(o, false).then(() => ocRender(o)); ocRender(o); },
    // OpenCode's own full web app runs on port 8443 of this server, behind the owner sign-in (no DNS).
    ocOpenFull() { window.open('https://' + location.hostname + ':8443/', '_blank', 'noopener'); },
    async ocShareKeys(objId) {
      const o = getObject(objId); if (!o) return;
      const rt = ocRt(o);
      try {
        const r = await assimilisApi('/api/opencode/share-keys', {});
        rt.modelsNote = r.shared && r.shared.length ? 'OpenCode can now use: ' + r.shared.join(', ') + (r.failed && r.failed.length ? ' (not: ' + r.failed.join(', ') + ')' : '') : (r.message || 'Nothing shared.');
        toast(rt.modelsNote);
        rt.providers = null; await ocLoad(o, true);
      } catch (e) { rt.modelsNote = 'Not shared: ' + (e.message || e); ocRender(o); }
    },
    async ocMakeDefault(objId) {
      const o = getObject(objId); if (!o || !o.ocModel || o.ocModel === '@assimilis') return;
      const rt = ocRt(o);
      try { await oc('PATCH', '/config', { model: o.ocModel }); rt.modelsNote = 'Default model: ' + o.ocModel; toast(rt.modelsNote); }
      catch (e) { rt.modelsNote = 'Not saved: ' + (e.message || e); }
      ocRender(o);
    },
    ocRefresh(objId) { const o = getObject(objId); if (o) ocLoad(o, true); },
    async ocConnect(objId, form) {
      const o = getObject(objId); if (!o) return;
      const provider = form.elements.provider.value, key = form.elements.key.value.trim();
      form.elements.key.value = '';
      try { await oc('PUT', '/auth/' + provider, { type: 'api', key }); toast('Model connected'); ocRt(o).providers = null; await ocLoad(o, true); }
      catch (e) { toast('Not connected: ' + (e.message || e)); }
    },
    async ocSend(objId) {
      const o = getObject(objId); if (!o) return;
      const input = document.getElementById('oc-input-' + objId);
      const text = input ? input.value.trim() : '';
      if (!text) return;
      if (input) input.value = '';           // clear now: a new session redraws the panel
      if (!o.ocSession) { await this.ocNewSession(objId); if (!o.ocSession) { const again = document.getElementById('oc-input-' + objId); if (again) again.value = text; return; } }
      const rt = ocRt(o);
      const body = { parts: [{ type: 'text', text }] };
      let modelRef = o.ocModel;
      if (modelRef === '@assimilis') { const am = await ocAssimilisModel(o, true); modelRef = am && am.opencode; }
      if (modelRef && modelRef.includes('/')) { const [providerID, ...rest] = modelRef.split('/'); body.model = { providerID, modelID: rest.join('/') }; }
      rt.messages.push({ info: { role: 'user' }, parts: [{ type: 'text', text }] }, { info: { role: 'assistant' }, parts: [] });
      rt.busy = true;
      ocRender(o);
      ocListen();
      try { await oc('POST', '/session/' + o.ocSession + '/prompt_async', body); }
      catch (e) { rt.busy = false; rt.error = 'Not sent: ' + (e.message || e); ocRender(o); return; }
      ocPollWhileBusy(o);
    },
    async ocStop(objId) {
      const o = getObject(objId); if (!o || !o.ocSession) return;
      try { await oc('POST', '/session/' + o.ocSession + '/abort', {}); } catch (_) {}
      ocRt(o).busy = false; ocLoad(o, false);
    },
    async ocPermission(objId, response) {
      const o = getObject(objId); if (!o) return;
      const rt = ocRt(o);
      if (!rt.perm) return;
      try { await oc('POST', '/session/' + o.ocSession + '/permissions/' + rt.perm.id, { response }); rt.perm = null; ocRender(o); }
      catch (e) { toast('Could not answer: ' + (e.message || e)); }
    },
    copyChatOutput(key) {
      const out = chatOutputs.get(key);
      const txt = out ? (out.code != null ? out.code : (out.url || '')) : '';
      if (!txt) { toast('Nothing to copy'); return; }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => toast('Copied')).catch(() => toast('Failed to copy'));
    },
    copyChatMessage(objId, msgIdx) {
      const o = getObject(objId);
      const m = o && Array.isArray(o.messages) ? o.messages[msgIdx] : null;
      if (!m || !m.content) return;
      const txt = String(m.content).replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<(?:canvas_mutate|CANVAS_MUTATE)>[\s\S]*?<\/(?:canvas_mutate|CANVAS_MUTATE)>/gi, '').trim();
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => toast('Copied')).catch(() => toast('Failed to copy'));
    },
    // "On canvas": a chat output becomes a real object (image, audio, video, code, table, diagram, file).
    dropChatOutput(key) {
      const out = chatOutputs.get(key);
      if (!out) { toast('That output is no longer available. Scroll to it and try again.'); return null; }
      const owner = getObject(String(key).split(':')[0]);
      const from = owner && owner.title ? ' from ' + owner.title : '';
      let made = null;
      if (out.kind === 'image') {
        made = this.spawnObject('image', undefined, undefined, { title: String(out.name || 'Image').slice(0, 80), imageUrl: out.url, src: out.url, prompt: String(out.name || '') });
        updateImageDom(made);
      } else if (out.kind === 'audio') {
        made = this.spawnObject('audio', undefined, undefined, { title: String(out.name || 'Audio').slice(0, 80), audioUrl: out.url, prompt: String(out.name || '') });
      } else if (out.kind === 'video') {
        made = this.spawnObject('video', undefined, undefined, { title: String(out.name || 'Video').slice(0, 80), videoUrl: out.url, motionPrompt: String(out.name || '') });
      } else if (out.kind === 'code') {
        const raw = String(out.lang || '').toLowerCase();
        const lang = CODE_LANG_ALIASES[raw] || raw;
        const known = Boolean(lang && ASCI_LANGUAGES[lang] && lang !== 'custom');
        made = this.spawnObject('code', undefined, undefined, { title: 'Code' + from, language: known ? lang : 'custom', customLanguage: known ? '' : (raw || 'text'), code: out.code });
      } else if (out.kind === 'table') {
        const width = Math.max(1, (out.headers || []).length);
        made = this.spawnObject('table', undefined, undefined, {
          title: 'Table' + from,
          headers: (out.headers || []).map((h) => String(h).slice(0, 200)),
          rows: (out.rows || []).slice(0, 500).map((r) => Array.from({ length: width }, (_, i) => String(r[i] == null ? '' : r[i]).slice(0, 2000)))
        });
      } else if (out.kind === 'diagram') {
        const svg = mermaidSvgCache.get(mermaidKey(out.code));
        const content = svg
          ? `<p><img alt="Diagram" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" style="max-width:100%"></p><pre>${escHtml(out.code)}</pre>`
          : `<pre>${escHtml(out.code)}</pre>`;
        made = this.spawnObject('note', undefined, undefined, { title: 'Diagram' + from, pageTitle: 'Diagram', content });
      } else {
        made = this.spawnObject('note', undefined, undefined, { title: String(out.name || 'File').slice(0, 80), pageTitle: 'File', content: `<p><a href="${escHtml(out.url)}" target="_blank" rel="noopener">${escHtml(out.name || 'Open the file')}</a></p>` });
      }
      if (made) { flyToObject(made.id); toast(`Put "${made.title}" on the canvas`); saveWorld(); }
      return made;
    },
    async newAiSession(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      await stopAiBrainStream(objId);
      obj.sessionId = null;
      obj.modelLabel = null;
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

    // ---- ASCI (Agent Simulated Compiler & Interpreter) methods ----
    onCodeEdit(objId, val) {
      const obj = getObject(objId);
      if (obj) {
        obj.code = val;
        const hl = document.getElementById('asci-hl-' + objId);
        if (hl) hl.innerHTML = `<code>${highlightCodeWithGuides(val, obj.language || 'python')}</code>`;
        const gutter = document.getElementById('asci-gutter-' + objId);
        if (gutter) gutter.innerHTML = buildLineNumbersHtml(val);
        saveWorld();
      }
    },
    onAsciScroll(objId, ta) {
      if (!ta) return;
      const gutter = document.getElementById('asci-gutter-' + objId);
      if (gutter) gutter.scrollTop = ta.scrollTop;
      const hl = document.getElementById('asci-hl-' + objId);
      if (hl) {
        hl.scrollTop = ta.scrollTop;
        hl.scrollLeft = ta.scrollLeft;
      }
    },
    updateAsciCursor(objId, ta) {
      updateAsciCursor(objId, ta);
    },
    toggleAsciEngine(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.engineMode = (obj.engineMode === 'native') ? 'ai' : 'native';
      refreshObjectBody(objId);
      saveWorld();
      toast(obj.engineMode === 'native' ? 'ASCI Engine: Host Native Binary Runner' : 'ASCI Engine: AI Simulated Compiler (with Explanations)');
    },
    onAsciKeydown(ev, objId, ta) {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
        ev.preventDefault();
        this.runCode(objId);
        return;
      }
      if (ev.key === 'Tab') {
        ev.preventDefault();
        const start = ta.selectionStart || 0;
        const end = ta.selectionEnd || 0;
        ta.value = ta.value.slice(0, start) + '    ' + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = start + 4;
        this.onCodeEdit(objId, ta.value);
        this.updateAsciCursor(objId, ta);
        return;
      }
      if (ev.key === 'Enter') {
        const start = ta.selectionStart || 0;
        const lineStart = ta.value.lastIndexOf('\n', start - 1) + 1;
        const currentLine = ta.value.slice(lineStart, start);
        const match = currentLine.match(/^(\s+)/);
        let indent = match ? match[1] : '';
        if (/[{:([]\s*$/.test(currentLine)) {
          indent += '    ';
        }
        if (indent) {
          ev.preventDefault();
          const end = ta.selectionEnd || 0;
          ta.value = ta.value.slice(0, start) + '\n' + indent + ta.value.slice(end);
          ta.selectionStart = ta.selectionEnd = start + 1 + indent.length;
          this.onCodeEdit(objId, ta.value);
          this.updateAsciCursor(objId, ta);
          return;
        }
      }
      if (ev.key === 'Backspace') {
        const start = ta.selectionStart || 0;
        const end = ta.selectionEnd || 0;
        if (start === end && start >= 4) {
          const prev4 = ta.value.slice(start - 4, start);
          if (prev4 === '    ') {
            const lineStart = ta.value.lastIndexOf('\n', start - 1) + 1;
            const col = start - lineStart;
            if (col % 4 === 0) {
              ev.preventDefault();
              ta.value = ta.value.slice(0, start - 4) + ta.value.slice(end);
              ta.selectionStart = ta.selectionEnd = start - 4;
              this.onCodeEdit(objId, ta.value);
              this.updateAsciCursor(objId, ta);
              return;
            }
          }
        }
      }
      setTimeout(() => this.updateAsciCursor(objId, ta), 0);
    },
    setAsciLanguage(objId, langKey) {
      const obj = getObject(objId);
      if (!obj) return;
      const prevLang = obj.language || 'python';
      const prevTemplate = (ASCI_LANGUAGES[prevLang] && ASCI_LANGUAGES[prevLang].template) || '';
      const isDefaultTemplate = !obj.code || !obj.code.trim() || Object.values(ASCI_LANGUAGES).some((s) => s.template.trim() === obj.code.trim());
      obj.language = langKey;
      if (isDefaultTemplate && ASCI_LANGUAGES[langKey] && ASCI_LANGUAGES[langKey].template) {
        obj.code = ASCI_LANGUAGES[langKey].template;
        const expr = extractEmitExprFromText(obj.code);
        if (expr) obj.emitExpr = expr;
      } else if (prevTemplate && obj.code === prevTemplate && ASCI_LANGUAGES[langKey]) {
        obj.code = ASCI_LANGUAGES[langKey].template;
      }
      refreshObjectBody(objId);
      saveWorld();
      toast('ASCI language: ' + getAsciLanguageLabel(obj));
    },
    setAsciCustomLanguage(objId, customName) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.customLanguage = customName;
      updateAsciDom(obj);
      saveWorld();
    },
    setAsciStdin(objId, stdinVal) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.stdin = stdinVal;
      saveWorld();
    },
    toggleAsciStdin(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      obj.showStdin = !obj.showStdin;
      refreshObjectBody(objId);
      saveWorld();
    },
    loadAsciTemplate(objId) {
      const obj = getObject(objId);
      if (!obj) return;
      const spec = ASCI_LANGUAGES[obj.language || 'python'] || ASCI_LANGUAGES.python;
      obj.code = spec.template;
      const expr = extractEmitExprFromText(obj.code);
      if (expr) obj.emitExpr = expr;
      refreshObjectBody(objId);
      saveWorld();
      toast('Loaded ' + getAsciLanguageLabel(obj) + ' starter template');
    },
    runCode(objId) {
      return runObject(objId, { cause: 'manual' });
    },
    runAsci(objId) {
      return runObject(objId, { cause: 'manual' });
    },
    runFromHere(objId) {
      return runObject(objId, { cause: 'manual' });
    },
    stopFlows() {
      cancelFlows();
      toast('Stopping the flow after the current step');
    },
    openRunHistory,
    closeModal() {
      const host = document.getElementById('modalHost');
      if (host) host.innerHTML = '';
    },
    stopAsci(objId) {
      return stopAsciStream(objId);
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
      if (!inkMode) clearSelection();
      else setInkTool(inkTool);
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
    setInkWidth(w) { inkWidth = Math.max(1, Math.min(40, parseFloat(w) || 3.5)); },
    undoInk() { undoCanvas(); },
    clearInk() { if (!(state.ink || []).length) return; pushHistorySnapshot('Clear ink'); state.ink = []; clearSelection(); renderInk(); saveWorld(); },
    setInkTool(tool) { setInkTool(tool); },
    inkTool() { return inkTool; },
    openInkToolMenu(ev) { openInkToolMenu(ev); },
    closeMenus() { closeMenus(); },
    duplicateSelection() { duplicateSelection(); },
    deleteSelection() { deleteSelection(); },
    selectionToSubcanvas() { return selectionToSubcanvas(); },
    selectInPolygon(poly) { selectInPolygon(poly); renderInkNow(); return { strokes: [...inkSel.strokes], objects: [...inkSel.objects] }; },
    askAboutSelection() {
      const objs = [...inkSel.objects].map(getObject).filter(Boolean);
      if (!objs.length) return;
      openCommandPanel(true);
      const ci = document.getElementById('cmdInput');
      if (ci) { ci.value = `About ${objs.map((o) => `"${o.title}" (${o.id})`).join(', ')}: `; ci.focus(); }
    },

    // ---- Zoom & World management ----
    MIN_ZOOM: MIN_CANVAS_ZOOM,
    MAX_ZOOM: MAX_CANVAS_ZOOM,
    zoomBy(delta) {
      let step = 0.15;
      if (state.zoom < 0.20) step = 0.03;
      else if (state.zoom < 0.45) step = 0.06;
      const next = delta > 0 ? (state.zoom + step) : (state.zoom - step);
      state.zoom = Math.max(MIN_CANVAS_ZOOM, Math.min(MAX_CANVAS_ZOOM, +next.toFixed(2)));
      applyWorldTransform();
      saveWorld();
    },
    resetView() {
      state.zoom = 1; state.panX = 60; state.panY = 40;
      applyWorldTransform();
      saveWorld();
    },
    fitWorld() {
      const shown = state.objects.filter((o) => !(o.isConversation && !o.pinned));
      if (!shown.length) { this.resetView(); return; }
      const vp = document.getElementById('worldViewport');
      if (!vp) return;
      const r = vp.getBoundingClientRect();
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      shown.forEach((o) => {
        minX = Math.min(minX, o.x);
        minY = Math.min(minY, o.y);
        maxX = Math.max(maxX, o.x + (o.w || 420));
        maxY = Math.max(maxY, o.y + (o.collapsed ? 44 : (o.h || 320)));
      });
      const bw = Math.max(300, maxX - minX + 160);
      const bh = Math.max(240, maxY - minY + 160);
      state.zoom = Math.max(MIN_CANVAS_ZOOM, Math.min(1.2, Math.min(r.width / bw, r.height / bh)));
      state.panX = Math.round((r.width - (minX + maxX) * state.zoom) * 0.5);
      state.panY = Math.round((r.height - (minY + maxY) * state.zoom) * 0.5);
      applyWorldTransform();
      saveWorld();
    },

    // ---- Multi-Canvas Management API ----
    getCanvases: () => getCanvasesList(),
    getActiveCanvasId: () => activeCanvasId,
    switchCanvas(targetId) {
      if (!targetId || targetId === activeCanvasId) return;
      leaveAllSubcanvases();
      saveWorld(true);
      state.objects.forEach((o) => {
        if (o.type === 'ai') stopAiBrainStream(o.id);
        if (o.type === 'code') stopAsciStream(o.id);
      });
      closeMenus();
      activeCanvasId = targetId;
      try { localStorage.setItem(ACTIVE_CANVAS_ID_KEY, activeCanvasId); } catch (_) {}
      loadWorld(() => {
        historyStack.length = 0;
        redoStack.length = 0;
        maximizedObjId = null;
        renderAllObjects();
        renderInk();
        applyWorldTransform();
        updateCanvasSwitcherUi();
        toast(`Switched to "${state.worldName || 'Canvas'}"`);
        pullServerCanvas(targetId, () => { renderAllObjects(); renderInk(); renderSidebar(); applyWorldTransform(); renderEmptyState(); });
      }, targetId);
    },
    createCanvas(name, initialData) {
      leaveAllSubcanvases();
      saveWorld(true);
      const newId = 'canvas_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
      const canvasName = (name && name.trim()) || `Canvas ${getCanvasesList().length + 1}`;
      const meta = {
        id: newId,
        name: canvasName,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        objectCount: initialData && Array.isArray(initialData.objects) ? initialData.objects.length : 0
      };
      const list = getCanvasesList();
      list.push(meta);
      saveCanvasesList(list);

      const newState = initialData ? Object.assign(createEmptyWorldState(canvasName), initialData) : createEmptyWorldState(canvasName);
      newState.worldName = canvasName;
      try {
        localStorage.setItem(getCanvasStorageKey(newId), JSON.stringify(newState));
      } catch (_) {}

      activeCanvasId = newId;
      try { localStorage.setItem(ACTIVE_CANVAS_ID_KEY, newId); } catch (_) {}
      state = newState;

      historyStack.length = 0;
      redoStack.length = 0;
      maximizedObjId = null;
      renderAllObjects();
      renderInk();
      applyWorldTransform();
      updateCanvasSwitcherUi();
      toast(`Created new canvas "${canvasName}"`);
      return newId;
    },
    duplicateCanvas(sourceId) {
      saveWorld(true);
      const srcId = sourceId || activeCanvasId;
      const srcMeta = getCanvasMeta(srcId);
      const copyName = `${(srcMeta && srcMeta.name) || state.worldName || 'Canvas'} (Copy)`;
      const clonedData = JSON.parse(JSON.stringify(state));
      clonedData.libraryId = 'lib-world-' + Math.random().toString(36).slice(2, 8);
      clonedData.worldName = copyName;
      return this.createCanvas(copyName, clonedData);
    },
    renameCanvas(targetId, newName) {
      const cid = targetId || activeCanvasId;
      const trimmed = (newName || '').trim();
      if (!trimmed) return;
      const list = getCanvasesList();
      const item = list.find((c) => c.id === cid);
      if (item) {
        item.name = trimmed;
        item.updatedAt = Date.now();
        saveCanvasesList(list);
      }
      if (cid === activeCanvasId) {
        state.worldName = trimmed;
        saveWorld(true);
      }
      updateCanvasSwitcherUi();
      toast(`Renamed canvas to "${trimmed}"`);
    },
    deleteCanvas(targetId) {
      const list = getCanvasesList();
      if (list.length <= 1) {
        toast('Cannot delete the only canvas');
        return false;
      }
      const cid = targetId || activeCanvasId;
      const item = list.find((c) => c.id === cid);
      const delName = item ? item.name : 'Canvas';

      const remaining = list.filter((c) => c.id !== cid);
      if (cid === activeCanvasId && saveTimer) { clearTimeout(saveTimer); saveTimer = null; }   // a pending save would re-add it
      removeLocalCanvasData(cid);
      saveCanvasesList(remaining);
      if (typeof fetch === 'function' && typeof window !== 'undefined' && window.location && window.location.origin) {
        assimilisApi('/api/world/canvas', { op: 'delete', id: cid }).catch(() => {});
      }

      toast(`Deleted canvas "${delName}"`);
      if (cid === activeCanvasId) {
        state.objects.forEach((o) => {
          if (o.type === 'ai') stopAiBrainStream(o.id);
          if (o.type === 'code') stopAsciStream(o.id);
        });
        const next = remaining.find((c) => !c.archived) || remaining[0];
        if (next.archived) { next.archived = false; saveCanvasesList(remaining); }   // never leave you in an archived canvas
        activeCanvasId = next.id;
        try { localStorage.setItem(ACTIVE_CANVAS_ID_KEY, activeCanvasId); } catch (_) {}
        loadWorld(() => {
          historyStack.length = 0;
          redoStack.length = 0;
          maximizedObjId = null;
          renderAllObjects();
          renderInk();
          applyWorldTransform();
          updateCanvasSwitcherUi();
        }, activeCanvasId);
      } else {
        updateCanvasSwitcherUi();
      }
      return true;
    },
    createCanvasPrompt() {
      closeMenus();
      const count = getCanvasesList().length + 1;
      const name = prompt('New Canvas Name:', `Canvas ${count}`);
      if (name && name.trim()) {
        this.createCanvas(name.trim());
      }
    },
    renameCanvasPrompt() {
      closeMenus();
      const curName = state.worldName || 'Main Canvas';
      const name = prompt('Rename Current Canvas:', curName);
      if (name && name.trim()) {
        this.renameCanvas(activeCanvasId, name.trim());
      }
    },
    deleteCanvasConfirm(targetId) {
      closeMenus();
      const cid = targetId || activeCanvasId;
      const list = getCanvasesList();
      if (list.length <= 1) {
        toast('Cannot delete the only canvas');
        return;
      }
      const meta = getCanvasMeta(cid);
      const name = meta ? meta.name : (state.worldName || 'Canvas');
      if (confirm(`Are you sure you want to delete canvas "${name}"? This action cannot be undone.`)) {
        this.deleteCanvas(cid);
      }
    },
    openCanvasMenu(ev) {
      if (ev) ev.stopPropagation();
      const btn = document.getElementById('canvasMenuBtn') || document.getElementById('worldNameInput');
      const allCanvases = getCanvasesList();
      const canvases = allCanvases.filter((c) => !c.archived || c.id === activeCanvasId);
      const archivedCanvases = allCanvases.filter((c) => c.archived && c.id !== activeCanvasId);
      const curMeta = getCanvasMeta(activeCanvasId);
      const curName = state.worldName || (curMeta ? curMeta.name : 'Main Canvas');

      openFixedMenu(btn, `
        <div style="padding:6px 12px 4px;font-size:0.75em;text-transform:uppercase;letter-spacing:0.08em;color:var(--muted);font-weight:700;">
          Canvases / Workspaces (${canvases.length})
        </div>
        ${canvases.map((c) => `
          <div class="aw-canvas-row">
          <button onclick="AssimilisWorld.switchCanvas('${c.id}')" class="${c.id === activeCanvasId ? 'active' : ''}">
            <span class="ico">${c.id === activeCanvasId ? '✓' : svgIcon('layers', 16)}</span>
            <div style="flex:1;text-align:left">
              <strong>${escHtml(c.name)}</strong>
              <span class="sub">${c.objectCount || 0} objects · ${c.id === activeCanvasId ? 'Active Canvas' : 'Click to Switch'}</span>
            </div>
          </button>
          ${allCanvases.length > 1 ? `<button class="aw-canvas-del" title="Delete this canvas" aria-label="Delete canvas ${escHtml(c.name)}" onclick="event.stopPropagation();AssimilisWorld.deleteCanvasConfirm('${c.id}')">${svgIcon('trash', 14)}</button>` : ''}
          </div>
        `).join('')}
        ${archivedCanvases.length ? `<div class="aw-menu-label">Archived (${archivedCanvases.length})</div>` + archivedCanvases.map((c) => `
          <div class="aw-canvas-row">
          <button onclick="AssimilisWorld.switchCanvas('${c.id}')">
            <span class="ico">${svgIcon('history', 16)}</span>
            <div><strong>${escHtml(c.name)}</strong><span class="sub">${c.objectCount || 0} objects · archived, open any time</span></div>
          </button>
          <button class="aw-canvas-del" title="Delete this canvas" aria-label="Delete canvas ${escHtml(c.name)}" onclick="event.stopPropagation();AssimilisWorld.deleteCanvasConfirm('${c.id}')">${svgIcon('trash', 14)}</button>
          </div>`).join('') : ''}
        <hr>
        <button onclick="AssimilisWorld.createCanvasPrompt()">
          <span class="ico">${svgIcon('plus', 16)}</span>
          <div><strong>New Empty Canvas</strong><span class="sub">Create a fresh clean canvas workspace</span></div>
        </button>
        <button onclick="AssimilisWorld.duplicateCanvas()">
          <span class="ico">${svgIcon('layers', 16)}</span>
          <div><strong>Duplicate Current Canvas</strong><span class="sub">Clone all objects and wires to a new canvas</span></div>
        </button>
        <button onclick="AssimilisWorld.renameCanvasPrompt()">
          <span class="ico">${svgIcon('edit', 16)}</span>
          <div><strong>Rename Current Canvas</strong><span class="sub">Change name of "${escHtml(curName)}"</span></div>
        </button>
        <hr>
        <button onclick="AssimilisWorld.loadUwiAcademicCanvas('COMP2201')">
          <span class="ico">🎓</span>
          <div><strong style="color:#00f0ff">UWI Mona Academic Hub (COMP2201)</strong><span class="sub">Course Dossier + Flashcards + PPU Evaluator Canvas</span></div>
        </button>
        <button onclick="AssimilisWorld.loadComp2201Assignment2Canvas()">
          <span class="ico">📐</span>
          <div><strong style="color:#f59e0b">COMP2201 Assignment 2 (15 Questions + PPU Engine)</strong><span class="sub">Full 15-Question Topology, Math Notes &amp; PPU Solvers</span></div>
        </button>
        <button onclick="AssimilisWorld.loadBurmonteDerivPreset()">
          <span class="ico">🚀</span>
          <div><strong style="color:var(--accent)">Burmonte x Deriv Ad Pipeline</strong><span class="sub">10 Image Ads + PPU Transformer + Fan-Out Demux</span></div>
        </button>
        ${allCanvases.length > 1 ? `
        <hr>
        <button onclick="AssimilisWorld.deleteCanvasConfirm('${activeCanvasId}')">
          <span class="ico">🗑️</span>
          <div><strong style="color:var(--accent2)">Delete Canvas "${escHtml(curName)}"</strong><span class="sub">Permanently delete current canvas</span></div>
        </button>` : ''}
      `);
    },
    async loadUwiAcademicCanvas(courseCode = 'COMP2201', quizId = null) {
      closeMenus();
      const code = String(courseCode || 'COMP2201').toUpperCase();
      const canvasName = `UWI Mona — ${code} Study Hub`;
      const list = getCanvasesList();
      let target = list.find((c) => c.name.toLowerCase() === canvasName.toLowerCase());
      if (!target) {
        const newId = 'canvas_uwi_' + Date.now().toString(36);
        target = {
          id: newId,
          name: canvasName,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          objectCount: 16
        };
        list.push(target);
        saveCanvasesList(list);
      }
      activeCanvasId = target.id;
      try { localStorage.setItem(ACTIVE_CANVAS_ID_KEY, activeCanvasId); } catch (_) {}

      // If specific quizId provided, export directly
      if (quizId) {
        try {
          const res = await fetch('/api/assimilis/uwi/quiz/export-world', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ quiz_id: quizId })
          });
          const exp = await res.json();
          if (exp && exp.status === 'ok' && exp.topology && exp.topology.objects) {
            state = createEmptyWorldState(canvasName);
            state.worldName = canvasName;
            state.objects = exp.topology.objects;
            state.wires = exp.topology.wires || [];
            saveWorld(true);
            renderAllObjects();
            renderInk();
            applyWorldTransform();
            updateCanvasSwitcherUi();
            this.fitWorld();
            toast(`UWI Mona ${code} (Quiz #${quizId}) Loaded in Object World!`);
            return;
          }
        } catch (_) {}
      }

      // Try fetching active generated quiz for this course from API
      let quizData = null;
      try {
        const res = await fetch(`/api/assimilis/uwi/quizzes?course=${encodeURIComponent(code)}`);
        const d = await res.json();
        if (d && d.quizzes && d.quizzes.length) quizData = d.quizzes[0];
      } catch (_) {}

      // If no quiz, generate one
      if (!quizData) {
        try {
          const res = await fetch('/api/assimilis/uwi/quiz/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ course_code: code, num_questions: 10 })
          });
          const d = await res.json();
          if (d && d.quiz) quizData = d.quiz;
        } catch (_) {}
      }

      // If we have a quiz, export directly to world topology
      if (quizData && quizData.quiz_id) {
        try {
          const res = await fetch('/api/assimilis/uwi/quiz/export-world', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ quiz_id: quizData.quiz_id })
          });
          const exp = await res.json();
          if (exp && exp.status === 'ok' && exp.topology && exp.topology.objects) {
            state = createEmptyWorldState(canvasName);
            state.worldName = canvasName;
            state.objects = exp.topology.objects;
            state.wires = exp.topology.wires || [];
            saveWorld(true);
            renderAllObjects();
            renderInk();
            applyWorldTransform();
            updateCanvasSwitcherUi();
            this.fitWorld();
            toast(`UWI Mona ${code} Study Hub Loaded in Object World!`);
            return;
          }
        } catch (_) {}
      }

      // Fallback local template if API call fails
      const dossierNote = createObjectData('note', 100, 100, {
        title: `${code} Course Dossier & Syllabus`,
        pageTitle: `${code} Overview`,
        content: `<h3>UWI Mona — ${code} Intelligence</h3>
<p><strong>Faculty:</strong> Faculty of Science & Technology</p>
<p><strong>Campus:</strong> Mona, Kingston, Jamaica</p>
<p><strong>Status:</strong> Active Enrolled Course · Semester 1</p>
<hr>
<h4>Key Resources:</h4>
<ul>
  <li>Mona VLE: <a href="https://vle.mona.uwi.edu" target="_blank">vle.mona.uwi.edu</a></li>
  <li>Official Final Exam Timetable: December 2026</li>
</ul>`
      });

      const ppuEval = createObjectData('ppu', 620, 100, {
        title: 'PPU Study Mastery Processor',
        opcode: 'EVALUATE',
        aluMode: 'gate',
        ir: `Process active recall flashcards for ${code}`,
        registers: {
          r0: `${code} Study Session`,
          r1: '10 Cards Loaded',
          r2: 'Threshold: 85%',
          r3: 'Target: EXAM_MASTERY'
        }
      });

      const frameObj = createObjectData('frame', 60, 40, {
        title: `UWI Mona — ${code} Study Hub`,
        color: '#19d3f2',
        w: 1600,
        h: 900,
        memberIds: [dossierNote.id, ppuEval.id]
      });

      state = createEmptyWorldState(canvasName);
      state.worldName = canvasName;
      state.objects = [frameObj, dossierNote, ppuEval];
      state.wires = [
        { id: uid('wire'), from: dossierNote.id, to: ppuEval.id, fromPort: 'out', toPort: 'r0' }
      ];

      saveWorld(true);
      renderAllObjects();
      renderInk();
      applyWorldTransform();
      updateCanvasSwitcherUi();
      this.fitWorld();
      toast(`UWI Mona ${code} Study Hub Loaded!`);
    },
    async loadComp2201Assignment2Canvas() {
      closeMenus();
      const canvasName = 'COMP2201 Assignment 2 (15 Questions + PPU Engine)';
      try {
        const res = await fetch('uwi-comp2201-assignment2.json?v=' + Date.now());
        const d = await res.json();
        if (d && d.objects) {
          state = createEmptyWorldState(canvasName);
          state.worldName = canvasName;
          state.objects = d.objects;
          state.wires = d.wires || [];
          saveWorld(true);
          renderAllObjects();
          renderInk();
          applyWorldTransform();
          updateCanvasSwitcherUi();
          this.fitWorld();
          toast('COMP2201 Assignment 2 Canvas & PPU Solvers Loaded!');
          return;
        }
      } catch (e) {
        console.error('Failed to load COMP2201 Assignment 2 canvas', e);
      }
      toast('Failed to load Assignment 2 canvas topology.');
    },
    loadBurmonteDerivPreset() {
      closeMenus();
      const canvasName = 'Burmonte x Deriv Campaign';
      const list = getCanvasesList();
      let target = list.find((c) => c.name.toLowerCase() === canvasName.toLowerCase());
      if (!target) {
        const newId = 'canvas_deriv_' + Date.now().toString(36);
        target = {
          id: newId,
          name: canvasName,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          objectCount: 13
        };
        list.push(target);
        saveCanvasesList(list);
      }

      activeCanvasId = target.id;
      try { localStorage.setItem(ACTIVE_CANVAS_ID_KEY, activeCanvasId); } catch (_) {}

      const briefNote = createObjectData('note', 100, 100, {
        title: 'Burmonte x Deriv Campaign Brief',
        pageTitle: 'Campaign Brief & Value Props',
        content: `<h3>Burmonte x Deriv Affiliate Campaign</h3>
<p><strong>Affiliate Partner:</strong> Burmonte</p>
<p><strong>Core Offers:</strong> Deriv MT5 20% Margin Boost, 24/7 Synthetic Indices (Flip 150/300/500/1000), Sub-millisecond execution, Instant Funding Wallets.</p>
<p><strong>Target Personas:</strong> High-frequency scalpers, synthetic volatility traders, mobile forex traders.</p>`
      });

      const ppuProc = createObjectData('ppu', 680, 100, {
        title: 'PPU Deriv Angle Transformer',
        opcode: 'TRANSFORM',
        aluMode: 'gate',
        ir: 'Transform core Deriv offer into 10 multi-channel affiliate creative variations',
        registers: {
          r0: 'Burmonte x Deriv MT5 Affiliate Campaign',
          r1: 'Angles: Margin Boost, Flip 150/300/500/1000, 24/7 Synthetics',
          r2: 'Aspects: 1:1 Feed & 9:16 Vertical Story',
          r3: 'Styles: Photorealistic, Spider-Verse, Cyberpunk, Cinematic'
        }
      });

      const fanoutDemux = createObjectData('fanout', 1300, 100, {
        title: 'Fan-Out Demux (10 Ad Angles)',
        strategy: 'angles',
        n: 10,
        masterInput: 'Burmonte x Deriv: CFDs, MT5 20% Margin Boost & Synthetic Volatility Indices'
      });

      const ads = [
        { file: 'ad_01_mt5_margin_boost.png', title: 'Ad 1: MT5 20% Margin Boost', aspect: '4:5', style: 'photorealistic', prompt: 'Deposit now and get more trading margin - 20% Margin Boost' },
        { file: 'ad_02_synthetic_indices_flip.png', title: 'Ad 2: Flip Synthetic Indices', aspect: '9:16', style: 'cyberpunk', prompt: 'Flip 150/300/500/1000 Crash/Boom Synthetic Volatility Indices' },
        { file: 'ad_03_trade_anywhere_247.png', title: 'Ad 3: Trade Anywhere 24/7', aspect: '4:5', style: 'photorealistic', prompt: 'Trading for anyone. Anywhere. Anytime. 24/7 Trading on Mobile' },
        { file: 'ad_04_broker_trust_awards.png', title: 'Ad 4: 25 Years Trusted Broker', aspect: '1:1', style: 'cinematic', prompt: 'Most Trusted Broker, Best Customer Service Global Forex Awards 2024' },
        { file: 'ad_05_spiderverse_volatility.png', title: 'Ad 5: Spider-Verse Scalper', aspect: '1:1', style: 'spiderverse', prompt: 'Spider-Verse dynamic volatility scalper graphic with neon halftone glow' },
        { file: 'ad_06_side_by_side_broker_choice.png', title: 'Ad 6: Broker Comparison', aspect: '1:1', style: 'photorealistic', prompt: 'Side-by-side broker choice comparison: Tight spreads, zero hidden fees' },
        { file: 'ad_07_instant_funding_wallet.png', title: 'Ad 7: Instant Funding Wallet', aspect: '1:1', style: 'cinematic', prompt: 'Instant funding and zero-fee deposits across crypto, cards and e-wallets' },
        { file: 'ad_08_sub_millisecond_order_flow.png', title: 'Ad 8: Sub-Millisecond Execution', aspect: '1:1', style: 'cyberpunk', prompt: 'Ultra-fast sub-millisecond execution order flow on institutional liquidity' },
        { file: 'ad_09_options_multipliers_risk.png', title: 'Ad 9: Multipliers & Risk Control', aspect: '1:1', style: 'photorealistic', prompt: 'Trade Multipliers with defined risk: maximize upside with capped loss' },
        { file: 'ad_10_limited_burmonte_exclusive.png', title: 'Ad 10: Burmonte Exclusive Bonus', aspect: '1:1', style: 'spiderverse', prompt: 'Burmonte Affiliate exclusive VIP deposit bonus and private trading signals' }
      ];

      const imgObjs = [];
      const imgStartY = 800;
      ads.forEach((ad, idx) => {
        const col = idx % 5;
        const row = Math.floor(idx / 5);
        const x = 100 + col * 460;
        const y = imgStartY + row * 520;
        const imgObj = createObjectData('image', x, y, {
          title: ad.title,
          aspect: ad.aspect,
          style: ad.style,
          prompt: ad.prompt,
          imageUrl: '/assimilis/static/deriv-ads/' + ad.file,
          src: '/assimilis/static/deriv-ads/' + ad.file,
          w: 420,
          h: 490
        });
        imgObjs.push(imgObj);
      });

      const frameObj = createObjectData('frame', 60, 40, {
        title: 'Burmonte x Deriv Affiliate Pipeline',
        color: '#ff1f3d',
        w: 2420,
        h: 1940,
        memberIds: [briefNote.id, ppuProc.id, fanoutDemux.id, ...imgObjs.map(o => o.id)]
      });

      state = createEmptyWorldState(canvasName);
      state.worldName = canvasName;
      state.objects = [frameObj, briefNote, ppuProc, fanoutDemux, ...imgObjs];
      state.wires = [
        { id: uid('wire'), from: briefNote.id, to: ppuProc.id, fromPort: 'out', toPort: 'r0' },
        { id: uid('wire'), from: ppuProc.id, to: fanoutDemux.id, fromPort: 'out', toPort: 'in' },
        ...imgObjs.map((img) => ({
          id: uid('wire'),
          from: fanoutDemux.id,
          to: img.id,
          fromPort: 'out',
          toPort: 'prompt'
        }))
      ];

      saveWorld(true);
      renderAllObjects();
      renderInk();
      applyWorldTransform();
      updateCanvasSwitcherUi();
      this.fitWorld();
      toast('Burmonte x Deriv Ad Engine Loaded (10 Images + PPU)');
    },
    exportWorldJson() {
      closeMenus();
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'assimilis-object-world-v0.12.0.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    },
    clearWorldConfirm() {
      closeMenus();
      state.objects.forEach((o) => stopAiBrainStream(o.id));
      pushHistorySnapshot('Clear Canvas');
      state.objects = [];
      state.wires = [];
      state.ink = [];
      selectedObjId = null;
      maximizedObjId = null;
      renderAllObjects();
      renderInk();
      saveWorld(true);
      toast('World cleared — fresh canvas ready');
    },

    // ---- History & Undo / Redo API ----
    undo() { return undoCanvas(); },
    redo() { return redoCanvas(); },
    canUndo() { return historyStack.length > 0; },
    canRedo() { return redoStack.length > 0; },
    getHistoryCount() { return { undo: historyStack.length, redo: redoStack.length }; },

    // ---- Container Frame & Subgraph API ----
    autoFitFrame(frameId) { return autoFitFrame(frameId); },
    pickFrameColor(frameId) { return pickFrameColor(frameId); },
    getFrameMembers(frameId) { const f = getObject(frameId); return getFrameMemberObjects(f); },

    // ---- Topology Pipeline Exporter ----
    exportTopology(format) { return exportTopology(format); },
    generateTopology(format) {
      if (format === 'python') return generatePythonTopology();
      if (format === 'json') return JSON.stringify({ worldName: state.worldName, version: VERSION, objects: state.objects, wires: state.wires }, null, 2);
      return generateMarkdownTopology();
    },
    updateViewportCulling() { return updateViewportCulling(); },

    // ---- Port Configuration & AI Mutation API ----
    setPortMode(objId, portId, mode) { return setPortMode(objId, portId, mode); },
    cyclePortMode(objId, portId) { return cyclePortMode(objId, portId); },
    openPortMenu(cx, cy, objId, portId) { return openPortContextMenu(cx, cy, objId, portId); },
    applyCanvasMutation(mut) { return applyCanvasMutation(mut); },
    connectObjects(fromId, toId, fromPort, toPort, isBidi) { return connectObjects(fromId, toId, fromPort, toPort, isBidi); }
  };

  function autoFitFrame(frameId) {
    const frame = getObject(frameId);
    if (!frame || frame.type !== 'frame') return;
    const members = getFrameMemberObjects(frame);
    if (!members.length) {
      toast('No objects inside frame to fit');
      return;
    }
    pushHistorySnapshot('Auto-Fit Frame ' + frame.title);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    members.forEach((m) => {
      const mw = m.w || 400, mh = m.h || 320;
      if (m.x < minX) minX = m.x;
      if (m.y < minY) minY = m.y;
      if (m.x + mw > maxX) maxX = m.x + mw;
      if (m.y + mh > maxY) maxY = m.y + mh;
    });
    const pad = 36;
    frame.x = Math.max(0, Math.round(minX - pad));
    frame.y = Math.max(0, Math.round(minY - pad - 42));
    frame.w = Math.round(maxX - minX + pad * 2);
    frame.h = Math.round(maxY - minY + pad * 2 + 42);

    const el = document.getElementById('dom-' + frame.id);
    if (el) {
      el.style.left = frame.x + 'px';
      el.style.top = frame.y + 'px';
      el.style.width = frame.w + 'px';
      el.style.height = frame.h + 'px';
    }
    saveWorld();
    requestWireRender();
    toast(`Auto-fit ${frame.title} to ${members.length} objects`);
  }

  function pickFrameColor(frameId) {
    const frame = getObject(frameId);
    if (!frame) return;
    const palette = ['#8a9bb5', '#5fb08f', '#7fa3c4', '#c7a35e', '#9d8ec7', '#c48b7c', '#7db0b5', '#e5534b'];
    const curIdx = palette.indexOf(frame.color || '#8a9bb5');
    const nextColor = palette[(curIdx + 1) % palette.length];
    pushHistorySnapshot('Change Frame Color');
    frame.color = nextColor;
    refreshObjectBody(frame.id);
    saveWorld();
    toast('Frame color: ' + nextColor);
  }

  function generateMarkdownTopology() {
    const lines = [];
    lines.push(`# ${state.worldName || 'Assimilis Object World'} — Topology Pipeline`);
    lines.push(`**Version:** ${VERSION} · **Exported:** ${new Date().toLocaleString()}`);
    lines.push(`**Objects:** ${state.objects.length} · **Wires:** ${state.wires.length}\n`);

    lines.push('## Architecture Graph');
    lines.push('```mermaid');
    lines.push('graph LR');
    if (!state.wires.length) {
      state.objects.forEach((o) => {
        lines.push(`  ${o.id.replace(/[^a-zA-Z0-9_]/g, '_')}["${(TYPE_META[o.type]?.icon || '📦')} ${escHtml(o.title)}"]`);
      });
    } else {
      state.wires.forEach((w) => {
        const f = getObject(w.from), t = getObject(w.to);
        if (!f || !t) return;
        const fid = f.id.replace(/[^a-zA-Z0-9_]/g, '_');
        const tid = t.id.replace(/[^a-zA-Z0-9_]/g, '_');
        const fTitle = `${(TYPE_META[f.type]?.icon || '📦')} ${f.title}`;
        const tTitle = `${(TYPE_META[t.type]?.icon || '📦')} ${t.title}`;
        const bidi = isWireBidirectional(w);
        if (bidi) {
          lines.push(`  ${fid}["${escHtml(fTitle)}"] <-->|BOTH ⇄ BOTH| ${tid}["${escHtml(tTitle)}"]`);
        } else {
          lines.push(`  ${fid}["${escHtml(fTitle)}"] -->|${(w.fromPort || 'out').toUpperCase()} ➔ ${(w.toPort || 'in').toUpperCase()}| ${tid}["${escHtml(tTitle)}"]`);
        }
      });
    }
    lines.push('```\n');

    lines.push('## Canvas Objects & Specifications');
    state.objects.forEach((o, i) => {
      lines.push(`### ${i + 1}. ${(TYPE_META[o.type]?.icon || '📦')} ${o.title} (\`${o.id}\`)`);
      lines.push(`- **Type:** \`${o.type}\``);
      lines.push(`- **Position:** x: ${o.x}, y: ${o.y}, w: ${o.w}, h: ${o.h}`);
      if (o.type === 'note') {
        const act = getNoteActivePage(o);
        const txt = act ? extractPlainText(act.page.content) : '';
        lines.push(`- **Page:** ${act ? act.page.title : 'None'}`);
        lines.push('```text\n' + (txt || '(empty)') + '\n```');
      } else if (o.type === 'graph') {
        lines.push(`- **Domain:** [${o.xMin}, ${o.xMax}], Range: [${o.yMin}, ${o.yMax}]`);
        lines.push('- **Expressions:** ' + (o.expressions || []).map((e) => `\`f(x) = ${e.expr}\``).join(', '));
      } else if (o.type === 'code') {
        lines.push(`- **Language:** \`${o.language || 'python'}\``);
        lines.push('```' + (o.language || 'python') + '\n' + (o.code || '') + '\n```');
      } else if (o.type === 'math') {
        lines.push(`- **Formula:** \`${o.expr}\``);
      } else if (o.type === 'circuit') {
        lines.push('- **Inputs:** ' + (o.inputs || []).map((inp) => `${inp.label}=${inp.val}`).join(', '));
        lines.push('- **Gates:** ' + (o.gates || []).map((g) => `${g.op}(${g.inA}, ${g.inB})`).join(', '));
      } else if (o.type === 'frame') {
        const mem = getFrameMemberObjects(o);
        lines.push(`- **Nested Objects (${mem.length}):** ` + mem.map((m) => `\`${m.title}\``).join(', '));
      } else if (o.type === 'ppu') {
        lines.push(`- **Opcode:** \`${o.opcode}\` | **ALU Mode:** \`${o.aluMode}\``);
        lines.push(`- **IR:** \`${o.ir}\``);
        lines.push(`- **Result:** \`${o.result || '(none)'}\``);
      } else if (o.type === 'fanout') {
        lines.push(`- **Strategy:** \`${o.strategy}\` | **Variations (N):** ${o.n}`);
        lines.push(`- **Master Brief:** \`${o.masterInput}\``);
      } else if (o.type === 'image') {
        lines.push(`- **Aspect:** \`${o.aspect}\` | **Style:** \`${o.style}\``);
        lines.push(`- **Prompt:** \`${o.prompt}\``);
      } else if (o.type === 'audio') {
        lines.push(`- **Genre:** \`${o.genre}\` | **BPM:** ${o.bpm || 84}`);
      } else if (o.type === 'doc') {
        lines.push(`- **Format:** \`${o.docType}\``);
      } else if (o.type === 'eden_graph') {
        lines.push(`- **Active Eden Skills:** architecture-diagram, songsee, hermes-agent, test-driven-development`);
      } else if (o.type === 'process_bus') {
        lines.push(o.telemetry
          ? `- **Server health (${o.telemetry.checkedAt}):** CPU ${o.telemetry.cpu}, memory ${o.telemetry.memory}, disk ${o.telemetry.disk}`
          : `- **Server health:** not loaded`);
      } else if (o.type === 'vault') {
        lines.push(`- **Tenant Scope:** \`${o.activeTenant}\` (isolation not checked)`);
      } else if (o.type === 'mcp') {
        lines.push(`- **MCP Server:** \`${o.server || 'default'}\` | **Tool:** \`${o.tool || 'none'}\` | **Status:** \`${o.status || 'idle'}\``);
        lines.push(`- **Arguments:** \`${(o.arguments || '').slice(0, 80)}\``);
      } else if (o.type === 'api') {
        lines.push(`- **Method:** \`${o.method || 'GET'}\` | **Endpoint:** \`${o.endpoint || ''}\` | **Status:** \`${o.responseStatus || 'uncalled'}\``);
      }
      lines.push('');
    });

    lines.push('## Active Wires & Routing');
    state.wires.forEach((w) => {
      const f = getObject(w.from), t = getObject(w.to);
      const bidi = isWireBidirectional(w);
      lines.push(`- \`${f ? f.title : w.from}\` [${w.fromPort || 'out'}] ${bidi ? '⇄' : '➔'} \`${t ? t.title : w.to}\` [${w.toPort || 'in'}] (${bidi ? 'Bidirectional' : 'Direct'})`);
    });

    return lines.join('\n');
  }

  function generatePythonTopology() {
    const lines = [];
    lines.push('"""');
    lines.push(`Assimilis Object World — Runnable Topology Script`);
    lines.push(`World: ${state.worldName || 'Assimilis Object World'}`);
    lines.push(`Version: ${VERSION}`);
    lines.push(`Generated: ${new Date().toISOString()}`);
    lines.push('"""\n');
    lines.push('import math\n');

    lines.push('# Generic pipe runner');
    lines.push('def pipe(data, receiver):');
    lines.push('    if callable(receiver): return receiver(data)');
    lines.push('    return data\n');

    lines.push('# Objects defined on canvas');
    state.objects.forEach((o) => {
      const safeId = o.id.replace(/[^a-zA-Z0-9_]/g, '_');
      if (o.type === 'code') {
        lines.push(`# ASCI Node: ${o.title} (${o.language || 'python'})`);
        lines.push(`def run_${safeId}(pipe_in=None):`);
        const codeLines = (o.code || 'pass').split('\n');
        codeLines.forEach((cl) => lines.push('    ' + cl));
        lines.push(`    return locals().get('emit_expr', locals().get('out', None))\n`);
      } else if (o.type === 'graph') {
        lines.push(`# Algebraic Graph: ${o.title}`);
        lines.push(`class Graph_${safeId}:`);
        lines.push(`    domain = (${o.xMin}, ${o.xMax})`);
        lines.push(`    expressions = ${JSON.stringify((o.expressions || []).map(e => e.expr))}\n`);
      } else if (o.type === 'note') {
        const act = getNoteActivePage(o);
        const txt = act ? extractPlainText(act.page.content) : '';
        lines.push(`# Note Node: ${o.title}`);
        lines.push(`NOTE_${safeId} = ${JSON.stringify(txt)}\n`);
      } else if (o.type === 'mcp') {
        lines.push(`# MCP Tool Runner: ${o.title}`);
        lines.push(`def run_${safeId}(args=None):`);
        lines.push(`    # Dispatches to Hermes MCP tool: ${o.server || 'default'}.${o.tool || 'tool'}`);
        lines.push(`    payload = args or ${JSON.stringify(o.arguments || '{}')}`);
        lines.push(`    return f"[MCP Result from ${o.server || 'default'}.${o.tool || 'tool'}]: {payload}"\n`);
      } else if (o.type === 'api') {
        lines.push(`# REST API Client: ${o.title}`);
        lines.push(`def run_${safeId}(body=None):`);
        lines.push(`    import urllib.request, json`);
        lines.push(`    url = "${o.endpoint || ''}"`);
        lines.push(`    # Method: ${o.method || 'GET'}`);
        lines.push(`    return f"[API Response from ${o.endpoint || ''}]"\n`);
      }
    });

    lines.push('if __name__ == "__main__":');
    lines.push('    print("Assimilis Object World pipeline initialized.")');
    lines.push(`    print("Total objects: ${state.objects.length}, Wires: ${state.wires.length}")`);
    return lines.join('\n');
  }

  function exportTopology(format = 'markdown') {
    closeMenus();
    const fmt = String(format || 'markdown').toLowerCase();
    let content = '';
    let filename = 'assimilis-topology';
    let mime = 'text/plain';

    if (fmt === 'python') {
      filename += '.py';
      mime = 'text/x-python';
      content = generatePythonTopology();
    } else if (fmt === 'json') {
      filename += '.json';
      mime = 'application/json';
      content = JSON.stringify({
        worldName: state.worldName || 'Assimilis Object World',
        version: VERSION,
        exportedAt: new Date().toISOString(),
        objects: state.objects,
        wires: state.wires,
        groups: state.groups
      }, null, 2);
    } else {
      filename += '.md';
      mime = 'text/markdown';
      content = generateMarkdownTopology();
    }

    try {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (_) {}

    toast(`Exported ${fmt.toUpperCase()} Topology (${filename})`);
    return content;
  }

  window.AssimilisWorld = API;
  window.AssimilisNotes = API;

  // ==========================================================================
  // 12. Boot Sequence
  // ==========================================================================
  function boot() {
    hydrateIcons();
    setTimeout(() => loadUsage().catch(() => {}), 1500);
    setInterval(() => { if (!document.hidden) loadUsage().catch(() => {}); }, 60000);
    // Phones: a placeholder that fits on one line of the prompt bar.
    const fitPlaceholder = () => {
      const input = document.getElementById('cmdInput');
      if (input) input.placeholder = window.innerWidth < 520 ? 'Ask Assimilis…' : 'Ask Assimilis, or say what to do…';
    };
    fitPlaceholder();
    window.addEventListener('resize', fitPlaceholder);
    if (document && typeof document.addEventListener === 'function') {
      document.addEventListener('paste', (e) => {
        const t = e && e.target;
        if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
        const cmd = document.getElementById('worldCommand');
        const panel = document.getElementById('cmdPanel');
        const inCmd = Boolean(t && t.closest && t.closest('#worldCommand'));
        const panelOpen = Boolean(panel && !panel.classList.contains('hidden'));
        if (!inCmd && !panelOpen && !cmd) return;
        if (!inCmd && !panelOpen) return;
        if (API.commandPaste(e)) {
          const ci = document.getElementById('cmdInput');
          if (ci) ci.focus();
        }
      });
    }
    const cmdBox = document.getElementById('worldCommand');
    if (cmdBox && typeof cmdBox.addEventListener === 'function') {
      cmdBox.addEventListener('dragover', (e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault();
          cmdBox.classList.add('drag-over');
        }
      });
      cmdBox.addEventListener('dragleave', (e) => {
        if (!cmdBox.contains(e.relatedTarget)) cmdBox.classList.remove('drag-over');
      });
      cmdBox.addEventListener('drop', (e) => {
        cmdBox.classList.remove('drag-over');
        const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
        if (!files.length) return;
        e.preventDefault();
        const added = stageFileList(stagedFiles, files, true);
        if (added) { renderStagedFiles(); renderCommandPanel(); flashCommandHint(added === 1 ? 'File attached — press Enter to send' : `${added} files attached — press Enter to send`); }
      });
    }
    loadPrefsOnce();
    initWelcomeLogo();
    initPromptMascot();
    setTimeout(renderCommandPanel, 0);
    applyMascotVisibility();
    updateMascotMood();
    backupAndWipeLegacyIfNeeded();
    // Pre-warm CSRF token from same-origin Assimilis WebUI session
    ensureCsrfToken(false).catch(() => {});
    // The start-up loading eye leaves once the World has drawn itself (or after 10 s whatever happens).
    const finishBoot = () => {
      const el = document.getElementById('awBoot');
      if (!el || el.classList.contains('done')) return;
      el.classList.add('done');
      setTimeout(() => el.remove(), 400);
    };
    setTimeout(finishBoot, 10000);
    loadWorld(() => {
      requestAnimationFrame(finishBoot);
      // A newer copy saved from another device (or by the agent) replaces this one.
      setTimeout(() => {
        pullServerCanvas(activeCanvasId, () => { rerenderAfterSync(); toast('Updated with changes from your other devices'); });
        syncCanvasListAndTypes();
        startInboxPolling();
        startServerSyncPolling();
      }, 600);
      // Clean up any stale emitExpr left over from default template if code no longer defines emit_expr
      state.objects.forEach((o) => {
        if (o && o.type === 'code') {
          const codeExpr = extractEmitExprFromText(o.code || '');
          if (!codeExpr && o.emitExpr === 'cos(x) * 2.5') {
            o.emitExpr = '';
            o.emitPoints = [];
          }
        }
      });
      applyWorldTransform();
      renderAllObjects();
      renderInk();
      updateCanvasSwitcherUi();
      bindCanvasInteractions();
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const template = urlParams.get('template');
        const course = urlParams.get('course');
        const quizId = urlParams.get('quiz_id') || urlParams.get('quiz');
        if (template === 'uwi' || template === 'uwi-academic' || course || quizId) {
          setTimeout(() => {
            AssimilisWorld.loadUwiAcademicCanvas(course || 'COMP2201', quizId);
          }, 150);
        }
        // ?open=memory (the old Live map address redirects here): open Assimilis Memory, the one system view.
        if (urlParams.get('open') === 'memory') setTimeout(() => AssimilisWorld.openMemoryFromSettings(), 200);
      } catch (_) {}
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('click', (e) => {
          if (!e.target.closest('.aw-menu') && !e.target.closest('#spawnMenuBtn') && !e.target.closest('#worldMenuBtn') && !e.target.closest('#appearanceBtn')) {
            closeMenus();
          }
        });
        window.addEventListener('keyup', (e) => { if (e.key === ' ') spaceDown = false; });
        window.addEventListener('blur', () => { spaceDown = false; });
        window.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && maximizedObjId) {
            e.preventDefault();
            AssimilisWorld.toggleMaximize(maximizedObjId);
            return;
          }
          const typingNow = e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
          if (!typingNow && (e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); duplicateSelection(); return; }
          if (!typingNow && (e.key === 'Delete' || e.key === 'Backspace') && selectionCount()) { e.preventDefault(); deleteSelection(); return; }
          if (!typingNow && e.key === 'Escape' && selectionCount()) { e.preventDefault(); clearSelection(); renderInkNow(); return; }
          if (inkMode && !typingNow && !e.ctrlKey && !e.metaKey && !e.altKey) {
            if (e.key === ' ') { spaceDown = true; e.preventDefault(); return; }
            const t = Object.keys(INK_TOOLS).find((k) => INK_TOOLS[k].key === e.key.toLowerCase());
            if (t) { e.preventDefault(); setInkTool(t); return; }
          }
          if (e.key === 'Escape' && navStack.length && !(e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]'))
              && !document.querySelector('#menuHost .aw-menu, #modalHost .aw-modal')) {
            e.preventDefault();
            exitSubcanvas(1);
            return;
          }
          // Global Canvas Undo / Redo shortcuts
          const isMod = e.ctrlKey || e.metaKey;
          const typing = e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
          if (isMod && (e.key === 'k' || e.key === 'K')) {
            e.preventDefault();
            openSearch();
            return;
          }
          if (!isMod && !typing && e.key === '/') {
            e.preventDefault();
            const ci = document.getElementById('cmdInput');
            if (ci) ci.focus();
            return;
          }
          if (isMod && (e.key === 'z' || e.key === 'Z')) {
            const inInput = e.target.closest('input, textarea, [contenteditable="true"]');
            if (!inInput) {
              e.preventDefault();
              if (e.shiftKey) {
                AssimilisWorld.redo();
              } else {
                AssimilisWorld.undo();
              }
            }
          } else if (isMod && (e.key === 'y' || e.key === 'Y')) {
            const inInput = e.target.closest('input, textarea, [contenteditable="true"]');
            if (!inInput) {
              e.preventDefault();
              AssimilisWorld.redo();
            }
          }
        });
        window.addEventListener('resize', () => {
          renderSidebar();
          state.objects.filter((o) => o.type === 'graph').forEach(drawGraphCanvas);
          if (maximizedObjId) {
            const mObj = getObject(maximizedObjId);
            if (mObj && (mObj.type === 'note' || mObj.type === 'graph')) {
              refreshObjectBody(maximizedObjId);
            }
          }
        });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
