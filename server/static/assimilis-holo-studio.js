/* ==========================================================================
   Assimilis Holo Studio Canvas Object (`type: 'holo_morph'`)
   The ultimate interactive hologram workbench:
     - 1,200–2,400 particle 3D starling murmuration + 17 built-in 3D shapes
     - Live data charts (Line Chart & 3D Bar Chart)
     - Image-to-3D-Hologram converter (upload, drag-drop, paste, or URL)
     - Holographic Annotations: Text labels, Number badges, Callout/Dimension
       Lines, and CAD Shapes (Reticle, Box, Bracket, Arrow) pinned in 3D!
     - Embedded Assimilis Shape Chat: ask Assimilis to invent ANY brand-new 3D
       wireframe hologram + labels via /api/world/models/complete (with instant
       local parser & procedural fallback)
     - One-click "→ Core" projection straight into the Assimilis Core center
     - Multi-slot Holo Vault + Wire IN/OUT support
   ========================================================================== */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.AssimilisHoloStudio) return;

  const TAU = Math.PI * 2;
  const activeHandles = new Map();
  const meshCache = new Map();

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const jsStr = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  const SHAPE_SYSTEM_PROMPT = [
    'You are Assimilis Holo Architect. Convert the user request into a compact 3D holographic wireframe & annotation JSON.',
    'Reply ONLY with one raw JSON object (no markdown prose outside JSON). Coordinates live in [-0.9, 0.9] (y down, x right, z forward).',
    'Schema:',
    '{"reply":"short 1-line summary","title":"SHORT TITLE","reaction":"custom|car|gear|craft|helix|globe|cube|pyramid|rocket|drone|atom|heart|torus|robot|sword|house|tree|diamond|line-chart|bar-chart|text|question|exclaim|check",',
    '"text":"optional short text if reaction=text",',
    '"data":[optional numbers if chart],',
    '"spec":{"segments":[[x0,y0,z0,x1,y1,z1,weight,accent]],"polylines":[{"pts":[[x,y,z]],"closed":false,"w":1.2,"accent":1}],"circles":[[cx,cy,cz,r,"xy|xz|yz",20,1.2,1]],"boxes":[[x0,y0,z0,x1,y1,z1,1.2,0]],"spheres":[[cx,cy,cz,r,70,1]]},',
    '"annotations":[{"kind":"number|text|line|shape","num":1,"text":"LABEL","pos":[x,y,z],"to":[x,y,z],"from":[x,y,z],"shape":"reticle|rect|bracket|arrow","r":0.22,"arrow":true,"pin3d":true,"accent":1}]}',
    'When inventing a new 3D object (e.g. helicopter, bridge, skull, dragon, mug, guitar, satellite), set reaction="custom" and draw 18-65 crisp 3D segments/polylines/circles/boxes with symmetric front/back/side volume so 1,200+ particles look unmistakably recognizable from every angle, plus 2-4 helpful callout annotations if asked.'
  ].join('\n');

  const STARTER_CAR_ANNOTATIONS = [
    { id: 'ann-car-1', kind: 'number', num: 1, text: 'AERO SPLITTER', pos: [0.78, 0.14, 0.0], to: [0.94, -0.06, 0.0], pin3d: true, accent: 1 },
    { id: 'ann-car-2', kind: 'number', num: 2, text: 'CARBON CABIN', pos: [-0.10, -0.31, 0.0], to: [-0.46, -0.64, 0.0], pin3d: true, accent: 0 },
    { id: 'ann-car-3', kind: 'line', from: [-0.54, 0.42, 0.41], to: [0.54, 0.42, 0.41], text: '2.72m WHEELBASE', arrow: true, doubleArrow: true, pin3d: true, accent: 0 }
  ];

  function defaultData(extra) {
    const base = {
      mode: (extra && extra.mode) || 'car',
      text: (extra && extra.text) || 'READY',
      data: (extra && Array.isArray(extra.data)) ? extra.data : [22, 48, 34, 72, 56, 88, 68],
      spec: (extra && extra.spec) || null,
      imageUrl: (extra && extra.imageUrl) || '',
      imageOpts: Object.assign({ depth: 0.45, edgeWeight: 0.64, bgCutout: true, colorMode: 'holo', ghostOpacity: 0.16 }, (extra && extra.imageOpts) || {}),
      meshMeta: (extra && extra.meshMeta) || null,
      annotations: (extra && Array.isArray(extra.annotations)) ? extra.annotations : STARTER_CAR_ANNOTATIONS.map((a) => Object.assign({}, a)),
      theme: (extra && extra.theme) || (typeof document !== 'undefined' && document.documentElement.dataset.coreTheme) || 'violet',
      particles: (extra && Number(extra.particles)) || 2400,
      wireframe: extra && extra.wireframe === false ? false : true,
      autoSpin: extra && extra.autoSpin === false ? false : true,
      showRings: extra && extra.showRings === false ? false : true,
      tool: 'orbit',
      shapeKind: 'reticle',
      pin3d: true,
      selectedAnnId: null,
      drawer: (extra && extra.drawer) || 'chat', // chat | spec | closed
      chat: (extra && Array.isArray(extra.chat)) ? extra.chat : [
        { role: 'ai', text: 'Holo Studio online (WebGL2 GPU up to 25K pts + CAD Wireframe). Ask me to invent any 3D shape, plot numbers, add labels, or drop an image or .OBJ/.STL/.GLB 3D file.' }
      ],
      busy: false,
      activeSlot: 0,
      slots: (extra && Array.isArray(extra.slots) && extra.slots.length) ? extra.slots : [
        { id: 'slot-car', name: '3D Car + Callouts', mode: 'car', annotations: STARTER_CAR_ANNOTATIONS.map((a) => Object.assign({}, a)) },
        { id: 'slot-gear', name: '3D Gear', mode: 'gear', annotations: [{ id: 'ann-g1', kind: 'shape', shape: 'reticle', pos: [0, 0, 0.16], r: 0.24, text: 'SHAFT BORE', pin3d: true, accent: 1 }] },
        { id: 'slot-craft', name: 'Delta Craft', mode: 'craft', annotations: [{ id: 'ann-c1', kind: 'number', num: 1, text: 'THRUSTERS', pos: [-0.78, 0.04, 0.17], to: [-1.02, -0.28, 0.17], pin3d: true, accent: 1 }] },
        { id: 'slot-chart', name: 'Live Chart', mode: 'line-chart', data: [22, 48, 34, 72, 56, 88, 68], annotations: [{ id: 'ann-l1', kind: 'text', text: 'PEAK 88', pos: [0.55, -0.50, 0.06], to: [0.72, -0.74, 0.06], pin3d: true, accent: 1 }] }
      ]
    };
    return Object.assign(base, extra || {});
  }

  function getObj(id) {
    try { if (window.AssimilisWorld && window.AssimilisWorld.getObject) return window.AssimilisWorld.getObject(id); } catch (_) {}
    return null;
  }

  function saveWorld() {
    try { if (window.AssimilisWorld && window.AssimilisWorld.saveWorld) window.AssimilisWorld.saveWorld(); } catch (_) {}
  }

  function refreshBody(id) {
    try { if (window.AssimilisWorld && window.AssimilisWorld.refreshObjectBody) window.AssimilisWorld.refreshObjectBody(id); } catch (_) {}
  }

  function apiBase() {
    const b = document.querySelector('base');
    if (b && /static\/?$/.test(b.getAttribute('href') || '')) return new URL('..', b.href).href;
    return new URL('.', window.location.href).href.replace(/static\/$/, '');
  }

  function csrfToken() {
    return (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) || '';
  }

  function nextNumber(obj) {
    const used = (obj.annotations || []).filter((a) => a && a.kind === 'number').map((a) => Number(a.num) || 0);
    return (used.length ? Math.max(...used) : 0) + 1;
  }

  function stopInstance(id) {
    const h = activeHandles.get(id);
    if (h && typeof h.destroy === 'function') {
      try { h.destroy(); } catch (_) {}
    }
    activeHandles.delete(id);
  }

  function currentSpecJson(obj) {
    return JSON.stringify({
      reaction: obj.mode || 'car',
      text: obj.mode === 'text' ? (obj.text || '') : undefined,
      data: (obj.mode === 'line-chart' || obj.mode === 'bar-chart') ? (obj.data || []) : undefined,
      spec: obj.spec || undefined,
      annotations: obj.annotations || []
    }, null, 2);
  }

  // ---- Build HTML Body --------------------------------------------------------------------------------------------
  function buildBodyHtml(obj) {
    const id = esc(obj.id);
    const idJs = jsStr(obj.id);
    const theme = obj.theme || 'violet';
    const mode = obj.mode || 'car';
    const tool = obj.tool || 'orbit';
    const drawer = obj.drawer || 'chat';
    const isImg = mode === 'image';
    const isChart = mode === 'line-chart' || mode === 'bar-chart';
    const io = obj.imageOpts || {};
    const selAnn = (obj.annotations || []).find((a) => a && a.id === obj.selectedAnnId) || null;

    const modeOptions = [
      ['car', '3D Car'], ['gear', '3D Gear'], ['craft', '3D Line-Craft'], ['helix', '3D Helix'],
      ['globe', '3D Globe'], ['rocket', '3D Rocket'], ['drone', '3D Drone'], ['cube', '3D Tesseract'],
      ['pyramid', '3D Pyramid'], ['atom', '3D Atom'], ['robot', '3D Robot'], ['sword', '3D Sword'],
      ['house', '3D House'], ['tree', '3D Tree'], ['diamond', '3D Diamond'], ['heart', '3D Heart'],
      ['torus', '3D Torus'], ['line-chart', 'Line Chart'], ['bar-chart', '3D Bar Chart'],
      ['image', 'Image Hologram'], ['mesh', '3D CAD Mesh'], ['custom', 'AI Custom 3D'], ['sphere', 'Murmuration Orb'],
      ['question', '? Reaction'], ['exclaim', '! Reaction'], ['arrow-track', '➤ Pointer'], ['check', '✓ Check'], ['text', 'Particle Text']
    ];

    const annInspector = selAnn ? `
      <div class="hs-ann-bar" data-stop-pan="1">
        <strong style="font-size:10px;text-transform:uppercase;color:var(--hs-c1)">${esc(selAnn.kind)}</strong>
        ${selAnn.kind === 'number' ? `<input class="hs-input" style="width:46px" type="number" min="0" max="999" value="${esc(selAnn.num)}" onchange="AssimilisHoloStudio.editAnn('${idJs}','${jsStr(selAnn.id)}','num',Number(this.value))" title="Badge number">` : ''}
        <input class="hs-input" style="flex:1;min-width:90px" type="text" value="${esc(selAnn.text || '')}" placeholder="Label text / measurement..." oninput="AssimilisHoloStudio.editAnn('${idJs}','${jsStr(selAnn.id)}','text',this.value)">
        ${selAnn.kind === 'shape' ? `<select class="hs-select" onchange="AssimilisHoloStudio.editAnn('${idJs}','${jsStr(selAnn.id)}','shape',this.value)">
          ${['reticle', 'rect', 'bracket', 'circle', 'arrow'].map((sh) => `<option value="${sh}"${selAnn.shape === sh ? ' selected' : ''}>${sh}</option>`).join('')}
        </select>` : ''}
        <button type="button" class="hs-btn${selAnn.pin3d ? ' on' : ''}" onclick="AssimilisHoloStudio.editAnn('${idJs}','${jsStr(selAnn.id)}','pin3d',${!selAnn.pin3d})" title="Pin in 3D space so it rotates with the hologram">3D Pin</button>
        <button type="button" class="hs-btn${selAnn.accent ? ' on' : ''}" onclick="AssimilisHoloStudio.editAnn('${idJs}','${jsStr(selAnn.id)}','accent',${selAnn.accent ? 0 : 1})">Hi</button>
        <button type="button" class="hs-btn danger" onclick="AssimilisHoloStudio.deleteAnn('${idJs}','${jsStr(selAnn.id)}')">Del</button>
        <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.selectAnn('${idJs}',null)">×</button>
      </div>` : '';

    const subBar = isImg ? `
      <div class="hs-bar-sub" data-stop-pan="1">
        <label class="hs-range-lbl">Depth <input type="range" min="0" max="120" value="${Math.round((io.depth || 0.45) * 100)}" oninput="AssimilisHoloStudio.setImageOpt('${idJs}','depth',this.value/100)"></label>
        <label class="hs-range-lbl">Edges <input type="range" min="20" max="90" value="${Math.round((io.edgeWeight || 0.64) * 100)}" oninput="AssimilisHoloStudio.setImageOpt('${idJs}','edgeWeight',this.value/100)"></label>
        <label class="hs-range-lbl">Ghost <input type="range" min="0" max="60" value="${Math.round((io.ghostOpacity || 0.16) * 100)}" oninput="AssimilisHoloStudio.setImageOpt('${idJs}','ghostOpacity',this.value/100)"></label>
        <button type="button" class="hs-btn${io.bgCutout !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.setImageOpt('${idJs}','bgCutout',${io.bgCutout === false})">BG Cutout</button>
        <button type="button" class="hs-btn${io.colorMode === 'true' ? ' on' : ''}" onclick="AssimilisHoloStudio.setImageOpt('${idJs}','colorMode','${io.colorMode === 'true' ? 'holo' : 'true'}')">${io.colorMode === 'true' ? 'True Color' : 'Holo Tint'}</button>
        <input class="hs-input" style="flex:1;min-width:100px" type="text" placeholder="Paste image URL + Enter..." value="${/^data:/i.test(obj.imageUrl || '') ? '' : esc(obj.imageUrl || '')}" onkeydown="if(event.key==='Enter'){event.preventDefault();AssimilisHoloStudio.loadImageUrl('${idJs}',this.value);}">
      </div>` : (isChart ? `
      <div class="hs-bar-sub" data-stop-pan="1">
        <span style="opacity:.75">Data:</span>
        <input class="hs-input" style="flex:1;min-width:120px;font-family:ui-monospace,monospace" value="${esc((obj.data || []).join(','))}" onkeydown="if(event.key==='Enter'){event.preventDefault();AssimilisHoloStudio.setChartData('${idJs}',this.value);}" onblur="AssimilisHoloStudio.setChartData('${idJs}',this.value)">
        <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.shuffleChart('${idJs}')">Shuffle</button>
        <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.setMode('${idJs}','${mode === 'bar-chart' ? 'line-chart' : 'bar-chart'}')">${mode === 'bar-chart' ? 'Switch Line' : 'Switch 3D Bars'}</button>
      </div>` : (mode === 'text' ? `
      <div class="hs-bar-sub" data-stop-pan="1">
        <span style="opacity:.75">Particle Word:</span>
        <input class="hs-input" maxlength="16" style="flex:1;min-width:100px" value="${esc(obj.text || 'READY')}" oninput="AssimilisHoloStudio.setParticleText('${idJs}',this.value)">
      </div>` : (mode === 'mesh' && obj.meshMeta ? `
      <div class="hs-bar-sub" data-stop-pan="1">
        <strong style="color:var(--hs-c1)">${esc(obj.meshMeta.name)}</strong>
        <span style="opacity:.75">${esc(obj.meshMeta.triCount)} tris · ${esc(obj.meshMeta.edgeCount)} CAD edges</span>
        <span style="flex:1"></span>
        <label class="hs-btn">Replace 3D File<input type="file" accept=".obj,.stl,.glb" style="display:none" onchange="AssimilisHoloStudio.uploadModel('${idJs}',this)"></label>
      </div>` : '')));

    const chatHtml = (obj.chat || []).map((m) =>
      `<div class="hs-msg ${m.role === 'user' ? 'user' : 'ai'}">${esc(m.text)}</div>`
    ).join('');

    const slotsHtml = (obj.slots || []).map((s, idx) => `
      <span class="hs-slot${idx === (obj.activeSlot || 0) ? ' on' : ''}" onclick="AssimilisHoloStudio.loadSlot('${idJs}',${idx})">
        ${esc(s.name || ('Slot ' + (idx + 1)))}
        ${(obj.slots.length > 1) ? `<span class="hs-slot-x" title="Delete slot" onclick="event.stopPropagation();AssimilisHoloStudio.deleteSlot('${idJs}',${idx})">×</span>` : ''}
      </span>`).join('');

    const pOpts = [[1200, '1.2K pts'], [2400, '2.4K pts'], [8000, '8K HD'], [25000, '25K GPU']];
    const curPts = obj.particles || 2400;
    const statusLabel = (mode === 'mesh' && obj.meshMeta)
      ? `${obj.meshMeta.name.toUpperCase().slice(0, 18)} · ${obj.meshMeta.triCount} TRIS`
      : `${mode.toUpperCase()} · ${(obj.annotations || []).length} LABELS`;

    return `
      <div class="hs-root" id="hs-root-${id}" data-hs-theme="${esc(theme)}" data-stop-pan="1">
        <div class="hs-bar">
          <select class="hs-select" title="Select 3D Hologram / Mode" onchange="AssimilisHoloStudio.setMode('${idJs}',this.value)">
            ${modeOptions.map(([k, lbl]) => `<option value="${k}"${mode === k ? ' selected' : ''}>${lbl}</option>`).join('')}
          </select>
          <span class="hs-sep"></span>
          <button type="button" class="hs-btn${tool === 'orbit' ? ' on' : ''}" onclick="AssimilisHoloStudio.setTool('${idJs}','orbit')" title="Orbit 3D & select/move labels">Orbit</button>
          <button type="button" class="hs-btn${tool === 'text' ? ' on' : ''}" onclick="AssimilisHoloStudio.setTool('${idJs}','text')" title="Click/drag to place holographic text label">T Text</button>
          <button type="button" class="hs-btn${tool === 'number' ? ' on' : ''}" onclick="AssimilisHoloStudio.setTool('${idJs}','number')" title="Click/drag to drop numbered schematic badge (#01, #02...)"># Num</button>
          <button type="button" class="hs-btn${tool === 'line' ? ' on' : ''}" onclick="AssimilisHoloStudio.setTool('${idJs}','line')" title="Drag to draw holographic leader/dimension line">↗ Line</button>
          <button type="button" class="hs-btn${tool === 'shape' ? ' on' : ''}" onclick="AssimilisHoloStudio.setTool('${idJs}','shape')" title="Drag to place holographic reticle/box/bracket/arrow">□ Shape</button>
          ${tool === 'shape' ? `<select class="hs-select" title="Callout shape type" onchange="AssimilisHoloStudio.setShapeKind('${idJs}',this.value)">
            ${['reticle', 'rect', 'bracket', 'circle', 'arrow'].map((sh) => `<option value="${sh}"${(obj.shapeKind || 'reticle') === sh ? ' selected' : ''}>${sh}</option>`).join('')}
          </select>` : ''}
          <span class="hs-sep"></span>
          <label class="hs-btn" title="Insert an image to convert into a 3D particle hologram (also drag-drop or Ctrl+V paste)">
            Img
            <input type="file" accept="image/*" style="display:none" onchange="AssimilisHoloStudio.uploadImage('${idJs}',this)">
          </label>
          <label class="hs-btn" title="Import a real 3D CAD model (.obj, .stl, or .glb) — also drag-drop onto stage">
            3D File
            <input type="file" accept=".obj,.stl,.glb" style="display:none" onchange="AssimilisHoloStudio.uploadModel('${idJs}',this)">
          </label>
          <select class="hs-select" title="Particle density (8K & 25K run on WebGL2 GPU)" onchange="AssimilisHoloStudio.setParticles('${idJs}',Number(this.value))">
            ${pOpts.map(([c, lbl]) => `<option value="${c}"${curPts === c ? ' selected' : ''}>${lbl}</option>`).join('')}
          </select>
          <button type="button" class="hs-btn${obj.wireframe !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleField('${idJs}','wireframe')" title="Toggle crisp hybrid CAD wireframe underlay">Wire</button>
          <button type="button" class="hs-btn${obj.autoSpin !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleField('${idJs}','autoSpin')" title="Toggle 3D auto-spin">Spin</button>
          <button type="button" class="hs-btn${obj.showRings !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleField('${idJs}','showRings')" title="Toggle Core rings">Rings</button>
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.projectToCore('${idJs}')" title="Project this hologram + labels into the main Assimilis Core center">→ Core</button>
          <div class="hs-dots" role="group" aria-label="Hologram palette">
            <button type="button" class="hs-dot${theme === 'violet' ? ' on' : ''}" style="background:#c77dff" title="Violet" onclick="AssimilisHoloStudio.setTheme('${idJs}','violet')"></button>
            <button type="button" class="hs-dot${theme === 'cyan' ? ' on' : ''}" style="background:#5ee7ff" title="Cyan" onclick="AssimilisHoloStudio.setTheme('${idJs}','cyan')"></button>
            <button type="button" class="hs-dot${theme === 'amber' ? ' on' : ''}" style="background:#ffb347" title="Amber" onclick="AssimilisHoloStudio.setTheme('${idJs}','amber')"></button>
            <button type="button" class="hs-dot${theme === 'graphite' ? ' on' : ''}" style="background:#7aa7ee" title="Graphite (flat)" onclick="AssimilisHoloStudio.setTheme('${idJs}','graphite')"></button>
          </div>
          <span style="flex:1"></span>
          <button type="button" class="hs-btn${drawer === 'chat' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'chat' ? 'closed' : 'chat'}')">AI Chat</button>
          <button type="button" class="hs-btn${drawer === 'spec' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'spec' ? 'closed' : 'spec'}')">Spec</button>
        </div>
        ${subBar}
        <div class="hs-main">
          <div class="hs-stage" id="hs-stage-${id}" data-tool="${esc(tool)}" tabindex="0">
            <canvas class="hs-canvas" id="hs-cv-${id}"></canvas>
            <div class="hs-hud-pill" id="hs-stat-${id}" style="top:8px;left:8px">${esc(statusLabel)}</div>
            <div class="hs-hud-pill" id="hs-fps-${id}" style="top:8px;right:8px">${curPts >= 1000 ? (curPts / 1000).toFixed(curPts % 1000 ? 1 : 0) + 'K' : curPts} PTS</div>
            <div class="hs-drop-mask">Drop Image or 3D Model (.OBJ / .STL / .GLB)</div>
            ${annInspector}
          </div>
          <aside class="hs-drawer${drawer === 'closed' ? ' hidden' : ''}">
            <div class="hs-drawer-head">
              <span>${drawer === 'spec' ? '3D Spec JSON' : 'Assimilis Shape Chat'}</span>
              <div style="display:flex;gap:4px">
                ${drawer === 'spec' ? `<button type="button" class="hs-btn on" onclick="AssimilisHoloStudio.applySpecText('${idJs}')">Apply</button>` : ''}
                ${(obj.annotations && obj.annotations.length) ? `<button type="button" class="hs-btn" onclick="AssimilisHoloStudio.clearAnns('${idJs}')" title="Clear all labels">Clr Labels</button>` : ''}
              </div>
            </div>
            ${drawer === 'spec' ? `
              <textarea class="hs-spec-area" id="hs-spec-${id}" spellcheck="false">${esc(currentSpecJson(obj))}</textarea>
            ` : `
              <div class="hs-chat-log" id="hs-chatlog-${id}">${chatHtml}</div>
              <form class="hs-chat-form" onsubmit="event.preventDefault();AssimilisHoloStudio.sendChat('${idJs}')">
                <input class="hs-input" id="hs-chatinput-${id}" type="text" placeholder="${obj.busy ? 'Generating 3D hologram...' : 'e.g. make a 3D jet, label #1 wing...'}" ${obj.busy ? 'disabled' : ''}>
                <button type="submit" class="hs-btn on" ${obj.busy ? 'disabled' : ''}>Go</button>
              </form>
            `}
          </aside>
        </div>
        <div class="hs-slots">
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.saveSlot('${idJs}')" title="Save current hologram + labels as a slot">+ Slot</button>
          ${slotsHtml}
        </div>
      </div>`;
  }

  // ---- Mount Live Interactive Canvas & Swarm Loop ------------------------------------------------------------------
  function mount(obj) {
    if (!obj || !obj.id) return;
    stopInstance(obj.id);
    const E = window.AssimilisHoloEngine;
    const stage = document.getElementById('hs-stage-' + obj.id);
    const cv = document.getElementById('hs-cv-' + obj.id);
    const fpsEl = document.getElementById('hs-fps-' + obj.id);
    if (!E || !stage || !cv) return;

    const ctx = cv.getContext('2d');
    const bloomA = document.createElement('canvas');
    const bloomB = document.createElement('canvas');
    const bCtxA = bloomA.getContext('2d');
    const bCtxB = bloomB.getContext('2d');
    const hasFilter = typeof bCtxB.filter === 'string';

    const sprites = new Map();
    function getSprite(col, hot) {
      const k = col.join(',') + (hot ? 'h' : '');
      let sp = sprites.get(k);
      if (sp) return sp;
      sp = document.createElement('canvas');
      sp.width = sp.height = 48;
      const g = sp.getContext('2d');
      const gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
      gr.addColorStop(0, hot ? 'rgba(255,255,255,1)' : `rgba(${col[0]},${col[1]},${col[2]},0.95)`);
      gr.addColorStop(0.22, `rgba(${col[0]},${col[1]},${col[2]},0.72)`);
      gr.addColorStop(0.55, `rgba(${col[0]},${col[1]},${col[2]},0.16)`);
      gr.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, 48, 48);
      sprites.set(k, sp);
      return sp;
    }

    // Optional WebGL2 GPU renderer for silky 8K–25K particle holograms + full CAD wireframes
    const glCv = document.createElement('canvas');
    const glRenderer = (window.AssimilisHoloWebGL && typeof window.AssimilisHoloWebGL.createRenderer === 'function')
      ? window.AssimilisHoloWebGL.createRenderer(glCv)
      : null;

    const swarm = E.createSwarm(document, {
      count: obj.particles || 2400,
      autoSpin: obj.autoSpin !== false,
      wireframe: obj.wireframe !== false
    });

    function syncSwarmFromObj(keepCam) {
      const live = getObj(obj.id) || obj;
      swarm.setAutoSpin(live.autoSpin !== false);
      swarm.setWireframe(live.wireframe !== false);
      if (live.particles && live.particles !== swarm.count) swarm.setCount(live.particles);
      const cachedMesh = meshCache.get(live.id);
      if (live.mode === 'mesh' && cachedMesh) {
        swarm.setMesh(cachedMesh, (live.meshMeta && live.meshMeta.name) || cachedMesh.name);
        swarm.setAnnotations(live.annotations || []);
        return;
      }
      swarm.react({
        reaction: live.mode || 'car',
        text: live.text || 'READY',
        data: live.data || [],
        spec: live.spec || null,
        src: live.imageUrl || '',
        imageOpts: live.imageOpts || {},
        annotations: live.annotations || [],
        ms: 0
      }, { keepCamera: !!keepCam });
    }
    syncSwarmFromObj(false);

    const reduced = () => { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; } };

    let w = 400, h = 340, dpr = 1;
    function resize() {
      const r = stage.getBoundingClientRect();
      const nw = Math.max(180, Math.round(r.width));
      const nh = Math.max(160, Math.round(r.height));
      const ndpr = Math.min(2, window.devicePixelRatio || 1);
      if (nw !== w || nh !== h || ndpr !== dpr) {
        w = nw; h = nh; dpr = ndpr;
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
        if (glRenderer && glRenderer.isReady()) glRenderer.resize(w, h, dpr);
        bloomA.width = bloomB.width = Math.max(1, Math.ceil(w / 4));
        bloomA.height = bloomB.height = Math.max(1, Math.ceil(h / 4));
      }
    }

    // Live interactive placement / dragging state
    let dragMode = null; // null | 'orbit' | 'move-ann' | 'place-ann'
    let dragStart = null;
    let draftAnn = null;

    function localXY(e) {
      const r = cv.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    }

    function toNorm(sx, sy, pin3d) {
      const lv = swarm.lastView();
      if (pin3d) return swarm.unproject(sx, sy);
      return [+((sx - lv.cx) / Math.max(1, lv.scale)).toFixed(3), +((sy - lv.cy) / Math.max(1, lv.scale)).toFixed(3), 0];
    }

    const onDown = (e) => {
      if (e.button === 2) return;
      e.stopPropagation();
      const live = getObj(obj.id) || obj;
      const [x, y] = localXY(e);
      const tool = live.tool || 'orbit';
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}

      if (tool === 'orbit') {
        const hitId = swarm.hitAnnotation(x, y);
        if (hitId) {
          live.selectedAnnId = hitId;
          dragMode = 'move-ann';
          dragStart = { x, y, id: hitId, moved: false };
          refreshBody(live.id);
          return;
        }
        const cam = swarm.camera();
        dragMode = 'orbit';
        dragStart = { x, y, yaw: cam.yaw, pitch: cam.pitch, moved: false };
        swarm.setDragging(true);
        return;
      }

      // Placing a new holographic annotation (Text / Number / Line / Shape)
      const pin = live.pin3d !== false;
      const p0 = toNorm(x, y, pin);
      dragMode = 'place-ann';
      dragStart = { x, y, p0, pin, tool };
      if (tool === 'number') {
        draftAnn = { id: 'ann-' + Date.now().toString(36), kind: 'number', num: nextNumber(live), text: 'CALLOUT ' + nextNumber(live), pos: p0, to: [p0[0] + 0.34, p0[1] - 0.24, p0[2]], pin3d: pin, accent: 1 };
      } else if (tool === 'line') {
        draftAnn = { id: 'ann-' + Date.now().toString(36), kind: 'line', from: p0, to: p0, text: 'DIM', arrow: true, pin3d: pin, accent: 0 };
      } else if (tool === 'shape') {
        draftAnn = { id: 'ann-' + Date.now().toString(36), kind: 'shape', shape: live.shapeKind || 'reticle', pos: p0, to: p0, r: 0.22, w: 0.42, h: 0.28, text: '', pin3d: pin, accent: 1 };
      } else {
        draftAnn = { id: 'ann-' + Date.now().toString(36), kind: 'text', text: 'LABEL', pos: p0, to: null, pin3d: pin, accent: 0 };
      }
    };

    const onMove = (e) => {
      const [x, y] = localXY(e);
      const lv = swarm.lastView();
      if (!dragMode) {
        swarm.setPointer(x, y, lv.cx, lv.cy, lv.scale, true);
        return;
      }
      e.stopPropagation();
      if (dragMode === 'orbit' && dragStart) {
        if (Math.hypot(x - dragStart.x, y - dragStart.y) > 3) dragStart.moved = true;
        swarm.setCamera(dragStart.yaw + (x - dragStart.x) * 0.011, dragStart.pitch + (y - dragStart.y) * 0.011, true);
      } else if (dragMode === 'move-ann' && dragStart) {
        const live = getObj(obj.id) || obj;
        const ann = (live.annotations || []).find((a) => a.id === dragStart.id);
        if (ann && Math.hypot(x - dragStart.x, y - dragStart.y) > 2) {
          dragStart.moved = true;
          const np = toNorm(x, y, ann.pin3d);
          if (ann.kind === 'line') {
            const dx = (ann.to[0] - ann.from[0]) * 0.5, dy = (ann.to[1] - ann.from[1]) * 0.5, dz = (ann.to[2] - ann.from[2]) * 0.5;
            ann.from = [np[0] - dx, np[1] - dy, np[2] - dz];
            ann.to = [np[0] + dx, np[1] + dy, np[2] + dz];
          } else if (ann.kind === 'number') {
            ann.to = np;
          } else {
            ann.pos = np;
          }
          swarm.setAnnotations(live.annotations);
        }
      } else if (dragMode === 'place-ann' && draftAnn && dragStart) {
        const p1 = toNorm(x, y, dragStart.pin);
        if (Math.hypot(x - dragStart.x, y - dragStart.y) > 6) {
          if (draftAnn.kind === 'line' || draftAnn.kind === 'number' || draftAnn.kind === 'shape') draftAnn.to = p1;
          else if (draftAnn.kind === 'text') draftAnn.to = p1;
        }
      }
    };

    const onUp = (e) => {
      if (!dragMode) return;
      e.stopPropagation();
      const live = getObj(obj.id) || obj;
      if (dragMode === 'orbit') {
        swarm.setDragging(false);
        if (dragStart && !dragStart.moved && live.selectedAnnId) {
          live.selectedAnnId = null;
          refreshBody(live.id);
        }
      } else if (dragMode === 'move-ann') {
        saveWorld();
      } else if (dragMode === 'place-ann' && draftAnn) {
        if (draftAnn.kind === 'line' && Math.hypot(draftAnn.to[0] - draftAnn.from[0], draftAnn.to[1] - draftAnn.from[1]) < 0.05) {
          draftAnn.to = [draftAnn.from[0] + 0.42, draftAnn.from[1] - 0.22, draftAnn.from[2]];
        }
        if (draftAnn.kind === 'shape' && draftAnn.to && Math.hypot(draftAnn.to[0] - draftAnn.pos[0], draftAnn.to[1] - draftAnn.pos[1]) < 0.05) {
          draftAnn.to = null;
        }
        live.annotations = Array.isArray(live.annotations) ? live.annotations : [];
        live.annotations.push(draftAnn);
        live.selectedAnnId = draftAnn.id;
        live.tool = 'orbit';
        draftAnn = null;
        saveWorld();
        refreshBody(live.id);
      }
      dragMode = null; dragStart = null;
    };

    const onLeave = () => {
      swarm.setPointer(0, 0, 0, 0, 0, false);
    };

    // Drag & Drop + Clipboard Paste for Image-to-Hologram & 3D CAD Models (.obj/.stl/.glb)!
    const onDragOver = (e) => { e.preventDefault(); e.stopPropagation(); stage.classList.add('dragover'); };
    const onDragLeave = () => stage.classList.remove('dragover');
    const onDrop = (e) => {
      e.preventDefault(); e.stopPropagation(); stage.classList.remove('dragover');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      if (/\.(?:obj|stl|glb)$/i.test(f.name || '')) loadModelFile(obj.id, f);
      else if (/^image\//i.test(f.type)) loadImageFile(obj.id, f);
    };
    const onPaste = (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const it of items) {
        if (it.type && it.type.startsWith('image/')) {
          const f = it.getAsFile();
          if (f) { e.preventDefault(); loadImageFile(obj.id, f); return; }
        }
      }
    };
    const onKey = (e) => {
      const live = getObj(obj.id) || obj;
      if ((e.key === 'Delete' || e.key === 'Backspace') && live.selectedAnnId) {
        deleteAnn(live.id, live.selectedAnnId);
      }
    };

    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onUp);
    cv.addEventListener('pointerleave', onLeave);
    stage.addEventListener('dragover', onDragOver);
    stage.addEventListener('dragleave', onDragLeave);
    stage.addEventListener('drop', onDrop);
    stage.addEventListener('paste', onPaste);
    stage.addEventListener('keydown', onKey);

    let rafId = 0, cullTimer = 0, alive = true, lastTs = 0, t = 0, fpsAcc = 0, fpsFrames = 0;
    let lastTheme = '';

    const scheduleFrame = () => {
      if (!alive || document.hidden) return;
      if (!rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(frame);
      }
    };
    const onVis = () => {
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        if (cullTimer) { clearTimeout(cullTimer); cullTimer = 0; }
      } else {
        scheduleFrame();
      }
    };
    const onDragWake = () => { if (dragMode) scheduleFrame(); };
    document.addEventListener('visibilitychange', onVis);
    cv.addEventListener('pointerdown', scheduleFrame, { passive: true });
    cv.addEventListener('pointermove', onDragWake, { passive: true });

    function frame(ts) {
      rafId = 0;
      if (!alive || !document.body.contains(cv)) { stopInstance(obj.id); return; }
      if (document.hidden) return;
      const culledHost = stage.closest && stage.closest('.obj.is-culled');
      if (culledHost) {
        if (!cullTimer) {
          cullTimer = setTimeout(() => { cullTimer = 0; scheduleFrame(); }, 250);
        }
        return;
      }
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000));
      lastTs = ts;
      t += dt;

      const live = getObj(obj.id) || obj;
      const themeName = (document.documentElement.dataset.coreTheme === 'graphite') ? 'graphite' : (live.theme || 'violet');
      const C = E.THEMES[themeName] || E.THEMES.violet;
      if (themeName !== lastTheme) { sprites.clear(); lastTheme = themeName; }

      resize();
      const cx = w * 0.5, cy = h * 0.5, ballR = Math.min(w, h) * 0.34;
      const still = reduced();
      const useGpu = !!(glRenderer && glRenderer.isReady());

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = `rgb(${C.bg[0]},${C.bg[1]},${C.bg[2]})`;
      ctx.fillRect(0, 0, w, h);

      // Perspective hologram floor grid
      ctx.strokeStyle = `rgba(${C.line[0]},${C.line[1]},${C.line[2]},${C.flat ? 0.1 : 0.11})`;
      ctx.lineWidth = 1;
      const hor = h * 0.77;
      ctx.beginPath();
      for (let i = 1; i <= 5; i += 1) { const yy = hor + (h - hor) * Math.pow(i / 5, 1.6); ctx.moveTo(0, yy); ctx.lineTo(w, yy); }
      for (let i = -8; i <= 8; i += 1) { ctx.moveTo(cx + i * 12, hor); ctx.lineTo(cx + i * w * 0.22, h); }
      ctx.stroke();

      let bl = null;
      if (!C.flat && !useGpu) {
        bl = bCtxA;
        bl.setTransform(1, 0, 0, 1, 0, 0);
        bl.globalCompositeOperation = 'source-over';
        bl.globalAlpha = 1;
        bl.clearRect(0, 0, bloomA.width, bloomA.height);
        bl.setTransform(bloomA.width / w, 0, 0, bloomA.height / h, 0, 0);
        bl.globalCompositeOperation = 'lighter';
      }

      ctx.globalCompositeOperation = C.flat ? 'source-over' : 'lighter';

      // Optional Core segmented rings around the hologram
      if (live.showRings !== false) {
        const spin = still ? 0 : t * 0.12;
        [[1.22, 24, 1, 1.9, C.glow, 0.34], [1.34, 60, -1, 1.1, C.hot, 0.30], [1.48, 12, 1, 2.4, C.line, 0.26]].forEach(([rr, segs, dir, lw, col, a]) => {
          const r = ballR * rr, a0 = spin * dir;
          ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${C.flat ? a * 0.85 : a})`;
          ctx.lineWidth = lw;
          ctx.beginPath();
          for (let s = 0; s < segs; s += 1) {
            const from = a0 + (s / segs) * TAU;
            ctx.moveTo(cx + Math.cos(from) * r, cy + Math.sin(from) * r);
            ctx.arc(cx, cy, r, from, from + (TAU / segs) * 0.56);
          }
          ctx.stroke();
        });
      }

      if (!C.flat) {
        const ar = ballR * 1.18;
        const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, ar);
        gr.addColorStop(0, `rgba(${C.glow[0]},${C.glow[1]},${C.glow[2]},0.16)`);
        gr.addColorStop(0.55, `rgba(${C.line[0]},${C.line[1]},${C.line[2]},0.08)`);
        gr.addColorStop(1, `rgba(${C.line[0]},${C.line[1]},${C.line[2]},0)`);
        ctx.fillStyle = gr;
        ctx.fillRect(cx - ar, cy - ar, ar * 2, ar * 2);
      }

      const annsToDraw = draftAnn ? (live.annotations || []).concat([draftAnn]) : (live.annotations || []);
      const gpuPass = useGpu ? (buf, C2, v2, r2) => {
        glRenderer.resize(w, h, dpr);
        if (glRenderer.render(buf, C2, v2, r2)) {
          ctx.save();
          ctx.globalCompositeOperation = (C2.flat || buf.useTrueColor) ? 'source-over' : 'lighter';
          ctx.globalAlpha = 1;
          ctx.drawImage(glCv, 0, 0, w, h);
          if (!C2.flat && !buf.useTrueColor && hasFilter) {
            // Subtle GPU-to-2D bloom halo pass over particles
            bCtxB.setTransform(1, 0, 0, 1, 0, 0);
            bCtxB.globalCompositeOperation = 'source-over';
            bCtxB.globalAlpha = 1;
            bCtxB.clearRect(0, 0, bloomB.width, bloomB.height);
            bCtxB.filter = 'blur(2.2px)';
            bCtxB.drawImage(glCv, 0, 0, bloomB.width, bloomB.height);
            bCtxB.filter = 'none';
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.52;
            ctx.drawImage(bloomB, 0, 0, w, h);
          }
          ctx.restore();
        }
      } : null;

      swarm.stepAndDraw(ctx, bl, { cx, cy, R: ballR / 0.168 }, C, t, still, null, 1, {
        ballR,
        sprite: getSprite,
        wireframe: live.wireframe !== false,
        externalRenderer: gpuPass,
        annotations: annsToDraw,
        selectedAnnId: live.selectedAnnId || null
      });

      if (bl) {
        bCtxB.setTransform(1, 0, 0, 1, 0, 0);
        bCtxB.globalCompositeOperation = 'source-over';
        bCtxB.globalAlpha = 1;
        bCtxB.clearRect(0, 0, bloomB.width, bloomB.height);
        if (hasFilter) { bCtxB.filter = 'blur(2.1px)'; bCtxB.drawImage(bloomA, 0, 0); bCtxB.filter = 'none'; }
        else { bCtxB.globalAlpha = 0.35; bCtxB.drawImage(bloomA, 0, 0); }
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.72;
        ctx.drawImage(bloomB, 0, 0, w, h);
        ctx.globalAlpha = 1;
      }

      fpsAcc += dt; fpsFrames += 1;
      if (fpsAcc >= 0.5 && fpsEl) {
        const cntLbl = swarm.count >= 1000 ? `${(swarm.count / 1000).toFixed(swarm.count % 1000 ? 1 : 0)}K` : String(swarm.count);
        fpsEl.textContent = `${still ? 'STILL' : Math.round(fpsFrames / fpsAcc) + ' FPS'} · ${cntLbl} · ${useGpu ? 'GPU' : '2D'}`;
        fpsAcc = 0; fpsFrames = 0;
      }
      if (!still || dragMode) {
        rafId = requestAnimationFrame(frame);
      }
    }

    if (!document.hidden) rafId = requestAnimationFrame(frame);

    activeHandles.set(obj.id, {
      swarm,
      syncSwarmFromObj(keepCam) { syncSwarmFromObj(keepCam); scheduleFrame(); },
      isGpu() { return !!(glRenderer && glRenderer.isReady()); },
      destroy() {
        alive = false;
        if (rafId) cancelAnimationFrame(rafId);
        if (cullTimer) clearTimeout(cullTimer);
        document.removeEventListener('visibilitychange', onVis);
        cv.removeEventListener('pointerdown', scheduleFrame);
        cv.removeEventListener('pointermove', onDragWake);
        if (glRenderer) glRenderer.destroy();
        cv.removeEventListener('pointerdown', onDown);
        cv.removeEventListener('pointermove', onMove);
        cv.removeEventListener('pointerup', onUp);
        cv.removeEventListener('pointercancel', onUp);
        cv.removeEventListener('pointerleave', onLeave);
        stage.removeEventListener('dragover', onDragOver);
        stage.removeEventListener('dragleave', onDragLeave);
        stage.removeEventListener('drop', onDrop);
        stage.removeEventListener('paste', onPaste);
        stage.removeEventListener('keydown', onKey);
      }
    });
  }

  // ---- Image & 3D CAD Model Loading Helpers ------------------------------------------------------------------------
  function loadImageFile(id, file) {
    const obj = getObj(id);
    if (!obj || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl.startsWith('data:image/')) return;
      applyImageSrc(id, dataUrl, file.name || 'Image Hologram');
    };
    reader.readAsDataURL(file);
  }

  function applyImageSrc(id, src, label) {
    const obj = getObj(id);
    if (!obj || !src) return;
    obj.mode = 'image';
    obj.imageUrl = src;
    obj.chat = Array.isArray(obj.chat) ? obj.chat : [];
    obj.chat.push({ role: 'ai', text: `Projected "${label || 'image'}" into a 3D particle hologram. Switch to 8K/25K GPU for maximum photo detail, or adjust Depth / Edges / True Color.` });
    saveWorld();
    refreshBody(id);
  }

  function loadModelBuffer(id, name, data) {
    const obj = getObj(id);
    const E = window.AssimilisHoloEngine;
    if (!obj || !E || typeof E.parseModelFile !== 'function') return false;
    const mesh = E.parseModelFile(name, data);
    if (!mesh || !mesh.triCount) {
      obj.chat = Array.isArray(obj.chat) ? obj.chat : [];
      obj.chat.push({ role: 'ai', text: `Could not read 3D triangles from "${name || 'file'}". Supported formats: .OBJ, .STL (ASCII/Binary), and .GLB (glTF 2.0).` });
      refreshBody(id);
      return false;
    }
    meshCache.set(obj.id, mesh);
    obj.mode = 'mesh';
    obj.wireframe = true;
    if ((obj.particles || 1200) < 8000) obj.particles = 8000;
    obj.meshMeta = { name: mesh.name, triCount: mesh.triCount, edgeCount: mesh.edgeCount };
    obj.chat = Array.isArray(obj.chat) ? obj.chat : [];
    obj.chat.push({ role: 'ai', text: `Loaded 3D CAD model "${mesh.name}" (${mesh.triCount.toLocaleString()} triangles, ${mesh.edgeCount.toLocaleString()} crease edges). Orbit 360° or pin #Num / Text / Line callouts onto any part.` });
    saveWorld();
    refreshBody(id);
    return true;
  }

  function loadModelFile(id, file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { loadModelBuffer(id, file.name || 'model.obj', reader.result); };
    if (/\.obj$/i.test(file.name || '')) reader.readAsText(file);
    else reader.readAsArrayBuffer(file);
  }

  // ---- Embedded Assimilis Shape Chat (Instant Local + Live AI Model + Smart Procedural Fallback) -------------------
  function extractJsonBlock(raw) {
    const text = String(raw || '').trim();
    const fence = text.match(/```(?:json)?\s*\n?([\s\S]*?)```/i);
    const body = fence ? fence[1].trim() : text;
    try { return JSON.parse(body); } catch (_) {}
    const i0 = body.indexOf('{'), i1 = body.lastIndexOf('}');
    if (i0 >= 0 && i1 > i0) {
      try { return JSON.parse(body.slice(i0, i1 + 1)); } catch (_) {}
    }
    return null;
  }

  function applyParsedHolo(obj, parsed) {
    if (!obj || !parsed || typeof parsed !== 'object') return false;
    const E = window.AssimilisHoloEngine;
    const r = E ? E.normalizeReaction(parsed) : { mode: parsed.reaction || 'custom' };
    obj.mode = r.mode;
    if (r.text) obj.text = r.text;
    if (r.data && r.data.length >= 2) obj.data = r.data;
    if (r.spec) obj.spec = r.spec;
    if (r.src) obj.imageUrl = r.src;
    if (Array.isArray(parsed.annotations)) {
      obj.annotations = parsed.annotations.map((a, i) => E ? E.cleanAnnotation(a, i) : a).filter(Boolean);
    }
    if (parsed.title) obj.title = String(parsed.title).slice(0, 48);
    return true;
  }

  function tryInstantLocalCommand(obj, prompt) {
    const E = window.AssimilisHoloEngine;
    const p = prompt.trim();
    const low = p.toLowerCase();

    if (/^(?:send|project|push|put)\b.*\bcore\b/i.test(p)) {
      projectToCore(obj.id);
      return 'Projected this hologram + labels into the main Assimilis Core center.';
    }
    if (/^(?:clear|remove)\s+(?:all\s+)?(?:labels|annotations|callouts)/i.test(p)) {
      obj.annotations = [];
      obj.selectedAnnId = null;
      return 'Cleared all holographic annotations.';
    }

    // Quick add-annotation commands: "add text TURBO", "label #1 ENGINE", "add line 14m", "add box SENSOR"
    const addNum = p.match(/^(?:add\s+)?(?:num(?:ber)?|badge|#)\s*(\d+)?\s*(.*)$/i);
    if (addNum) {
      const n = addNum[1] ? Number(addNum[1]) : nextNumber(obj);
      const lbl = (addNum[2] || ('PART ' + n)).trim().slice(0, 40);
      obj.annotations = obj.annotations || [];
      obj.annotations.push({ id: 'ann-' + Date.now().toString(36), kind: 'number', num: n, text: lbl, pos: [0.15, -0.08, 0.1], to: [0.55, -0.38, 0.1], pin3d: true, accent: 1 });
      return `Added schematic callout #${String(n).padStart(2, '0')} "${lbl}". Drag it to position.`;
    }
    const addLbl = p.match(/^(?:add\s+)?(?:text|label)\s+(.+)$/i);
    if (addLbl) {
      const lbl = addLbl[1].trim().slice(0, 48);
      obj.annotations = obj.annotations || [];
      obj.annotations.push({ id: 'ann-' + Date.now().toString(36), kind: 'text', text: lbl, pos: [0, -0.42, 0.1], to: [0.35, -0.62, 0.1], pin3d: true, accent: 1 });
      return `Added holographic text label "${lbl}".`;
    }
    const addLine = p.match(/^(?:add\s+)?(?:line|arrow|dimension)\s*(.*)$/i);
    if (addLine) {
      const lbl = (addLine[1] || 'SPAN').trim().slice(0, 40);
      obj.annotations = obj.annotations || [];
      obj.annotations.push({ id: 'ann-' + Date.now().toString(36), kind: 'line', from: [-0.52, 0.36, 0.1], to: [0.52, 0.36, 0.1], text: lbl, arrow: true, doubleArrow: true, pin3d: true, accent: 0 });
      return `Added callout line "${lbl}".`;
    }
    const addShape = p.match(/^(?:add\s+)?(?:shape|box|rect|circle|reticle|bracket)\s*(.*)$/i);
    if (addShape) {
      const sh = /\bbox|rect\b/i.test(p) ? 'rect' : (/\bbracket\b/i.test(p) ? 'bracket' : (/\bcircle\b/i.test(p) ? 'circle' : 'reticle'));
      const lbl = (addShape[1] || 'ZONE').trim().slice(0, 40);
      obj.annotations = obj.annotations || [];
      obj.annotations.push({ id: 'ann-' + Date.now().toString(36), kind: 'shape', shape: sh, pos: [0, 0, 0.12], r: 0.28, w: 0.54, h: 0.36, text: lbl, pin3d: true, accent: 1 });
      return `Added holographic ${sh} callout "${lbl}".`;
    }

    // Live chart command with numbers
    const nums = p.match(/-?\d+(?:\.\d+)?/g);
    if (nums && nums.length >= 3 && /\b(chart|plot|graph|bar|bars|line|sales|trend|data|metrics)\b/i.test(p)) {
      obj.data = nums.map(Number).slice(0, 14);
      obj.mode = /\bbar/i.test(p) ? 'bar-chart' : 'line-chart';
      const maxV = Math.max(...obj.data);
      const maxI = obj.data.indexOf(maxV);
      const xPeak = -0.74 + (maxI / Math.max(1, obj.data.length - 1)) * 1.48;
      obj.annotations = [{ id: 'ann-pk', kind: 'number', num: 1, text: 'PEAK ' + maxV, pos: [xPeak, -0.50, 0.08], to: [xPeak + 0.24, -0.76, 0.08], pin3d: true, accent: 1 }];
      return `Morphed particles into ${obj.mode === 'bar-chart' ? '3D Bar Chart' : 'Line Chart'} (${obj.data.length} values, peak ${maxV}).`;
    }

    // Spell word in particles
    const spell = p.match(/^(?:spell|write|show text|say)\s+["']?([^"']+)["']?$/i);
    if (spell) {
      obj.mode = 'text';
      obj.text = spell[1].trim().toUpperCase().slice(0, 16);
      return `Morphed particles into text "${obj.text}".`;
    }

    // Pure built-in preset request (only when user isn't asking to invent custom details)
    const isSimple = p.split(/\s+/).length <= 5 && !/\bwith\b|\blabel\b|\bcustom\b|\bdesign\b/i.test(p);
    if (isSimple && E) {
      const words = low.replace(/[^a-z0-9\-?!\s]/g, '').split(/\s+/);
      for (const w of words) {
        const hit = E.MODELS_3D.includes(w) ? w : E.REACTION_ALIASES[w];
        if (hit && hit !== 'custom' && hit !== 'image') {
          obj.mode = hit;
          return `Morphed into ${hit.toUpperCase()} hologram.`;
        }
      }
    }
    return null;
  }

  function proceduralFallbackSpec(prompt) {
    const E = window.AssimilisHoloEngine;
    const low = prompt.toLowerCase();
    // Check if any built-in 3D model keyword appears in the prompt
    if (E) {
      const words = low.replace(/[^a-z0-9\-]/g, ' ').split(/\s+/);
      for (const w of words) {
        const m = E.MODELS_3D.includes(w) ? w : E.REACTION_ALIASES[w];
        if (m && E.MODELS_3D.includes(m)) {
          return {
            reaction: m,
            reply: `Morphed into procedural 3D ${m} (configure an Assimilis AI model in Settings to invent unlimited custom 3D wireframes).`,
            annotations: [{ kind: 'number', num: 1, text: m.toUpperCase(), pos: [0, -0.2, 0.1], to: [0.45, -0.52, 0.1], pin3d: true, accent: 1 }]
          };
        }
      }
    }
    // Synthesize a geometric crystal/starship prism labeled with the user's subject
    const subject = prompt.replace(/^(?:make|build|create|draw|show|morph(?:\s+into)?)\s+(?:a|an|the)?\s*(?:3d\s+)?/i, '').trim().slice(0, 22) || 'CUSTOM 3D';
    return {
      reaction: 'custom',
      title: subject.toUpperCase(),
      reply: `Built procedural 3D wireframe for "${subject}" (connect a model key in Settings for full AI-sculpted custom geometry).`,
      spec: {
        circles: [[0, 0, 0, 0.78, 'xz', 24, 1.3, 1], [0, 0, 0, 0.56, 'xy', 24, 1.1, 0], [0, 0, 0, 0.56, 'yz', 24, 1.1, 0]],
        boxes: [[-0.36, -0.36, -0.36, 0.36, 0.36, 0.36, 1.4, 1]],
        segments: [[0, -0.82, 0, 0, 0.82, 0, 1.2, 1], [-0.82, 0, 0, 0.82, 0, 0, 1.2, 1]]
      },
      annotations: [{ kind: 'number', num: 1, text: subject.toUpperCase(), pos: [0, -0.45, 0], to: [0.55, -0.68, 0], pin3d: true, accent: 1 }]
    };
  }

  async function sendChat(id) {
    const obj = getObj(id);
    const inp = document.getElementById('hs-chatinput-' + id);
    if (!obj || !inp || obj.busy) return;
    const prompt = inp.value.trim();
    if (!prompt) return;
    inp.value = '';
    obj.chat = Array.isArray(obj.chat) ? obj.chat : [];
    obj.chat.push({ role: 'user', text: prompt });

    const instant = tryInstantLocalCommand(obj, prompt);
    if (instant) {
      obj.chat.push({ role: 'ai', text: instant });
      saveWorld();
      refreshBody(id);
      scrollChatBottom(id);
      return;
    }

    obj.busy = true;
    saveWorld();
    refreshBody(id);
    scrollChatBottom(id);

    try {
      const ctxMsg = `Current mode: ${obj.mode}. Existing labels: ${(obj.annotations || []).map((a) => a.text).filter(Boolean).join(', ') || 'none'}.\nUser request: ${prompt}`;
      const res = await fetch(apiBase() + 'api/world/models/complete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Hermes-CSRF-Token': csrfToken() },
        body: JSON.stringify({
          model: 'auto',
          system: SHAPE_SYSTEM_PROMPT,
          messages: [{ role: 'user', content: ctxMsg }]
        })
      });
      const data = await res.json().catch(() => ({}));
      const parsed = (res.ok && data && data.ok !== false && data.text) ? extractJsonBlock(data.text) : null;
      if (parsed) {
        applyParsedHolo(obj, parsed);
        obj.chat.push({ role: 'ai', text: parsed.reply || `Sculpted new 3D hologram "${parsed.title || parsed.reaction || 'custom'}".` });
      } else {
        const fb = proceduralFallbackSpec(prompt);
        applyParsedHolo(obj, fb);
        obj.chat.push({ role: 'ai', text: fb.reply });
      }
    } catch (_) {
      const fb = proceduralFallbackSpec(prompt);
      applyParsedHolo(obj, fb);
      obj.chat.push({ role: 'ai', text: fb.reply });
    } finally {
      obj.busy = false;
      saveWorld();
      refreshBody(id);
      scrollChatBottom(id);
    }
  }

  function scrollChatBottom(id) {
    setTimeout(() => {
      const el = document.getElementById('hs-chatlog-' + id);
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }

  // ---- Controls & Public API ---------------------------------------------------------------------------------------
  function setMode(id, mode) {
    const obj = getObj(id); if (!obj) return;
    obj.mode = mode;
    saveWorld(); refreshBody(id);
  }
  function setTool(id, tool) {
    const obj = getObj(id); if (!obj) return;
    obj.tool = tool;
    saveWorld(); refreshBody(id);
  }
  function setShapeKind(id, kind) {
    const obj = getObj(id); if (!obj) return;
    obj.shapeKind = kind;
    saveWorld();
  }
  function setTheme(id, theme) {
    const obj = getObj(id); if (!obj) return;
    obj.theme = theme;
    saveWorld(); refreshBody(id);
  }
  function setParticles(id, count) {
    const obj = getObj(id); if (!obj) return;
    obj.particles = Math.max(600, Math.min(25000, Number(count) || 2400));
    const h = activeHandles.get(id);
    if (h && h.swarm) h.swarm.setCount(obj.particles);
    saveWorld();
  }
  function toggleField(id, field) {
    const obj = getObj(id); if (!obj) return;
    obj[field] = !(obj[field] !== false);
    const h = activeHandles.get(id);
    if (h && field === 'autoSpin' && h.swarm) h.swarm.setAutoSpin(obj.autoSpin);
    if (h && field === 'wireframe' && h.swarm) h.swarm.setWireframe(obj.wireframe);
    saveWorld(); refreshBody(id);
  }
  function setDrawer(id, drawer) {
    const obj = getObj(id); if (!obj) return;
    obj.drawer = drawer;
    saveWorld(); refreshBody(id);
  }
  function setParticleText(id, val) {
    const obj = getObj(id); if (!obj) return;
    obj.text = String(val || 'HI').toUpperCase().slice(0, 16);
    const h = activeHandles.get(id);
    if (h) h.syncSwarmFromObj(true);
    saveWorld();
  }
  function setChartData(id, raw) {
    const obj = getObj(id); if (!obj) return;
    const nums = String(raw || '').split(/[\s,;]+/).map(Number).filter(Number.isFinite).slice(0, 16);
    if (nums.length >= 2) {
      obj.data = nums;
      const h = activeHandles.get(id);
      if (h) h.syncSwarmFromObj(true);
      saveWorld();
    }
  }
  function shuffleChart(id) {
    const obj = getObj(id); if (!obj) return;
    obj.data = Array.from({ length: 7 }, () => 12 + Math.floor(Math.random() * 82));
    saveWorld(); refreshBody(id);
  }
  function setImageOpt(id, key, val) {
    const obj = getObj(id); if (!obj) return;
    obj.imageOpts = Object.assign({}, obj.imageOpts || {}, { [key]: val });
    const h = activeHandles.get(id);
    if (h && h.swarm) h.swarm.resampleImage(obj.imageOpts);
    saveWorld();
    if (key === 'bgCutout' || key === 'colorMode') refreshBody(id);
  }
  function uploadImage(id, input) {
    const f = input && input.files && input.files[0];
    if (f) loadImageFile(id, f);
  }
  function uploadModel(id, input) {
    const f = input && input.files && input.files[0];
    if (f) loadModelFile(id, f);
  }
  function loadImageUrl(id, url) {
    const clean = String(url || '').trim();
    if (/^(?:https?:\/\/|data:image\/|\/)/i.test(clean)) applyImageSrc(id, clean, clean.slice(0, 32));
  }
  function selectAnn(id, annId) {
    const obj = getObj(id); if (!obj) return;
    obj.selectedAnnId = annId;
    refreshBody(id);
  }
  function editAnn(id, annId, key, val) {
    const obj = getObj(id); if (!obj) return;
    const a = (obj.annotations || []).find((x) => x && x.id === annId);
    if (!a) return;
    a[key] = val;
    const h = activeHandles.get(id);
    if (h && h.swarm) h.swarm.setAnnotations(obj.annotations);
    saveWorld();
    if (key === 'pin3d' || key === 'accent' || key === 'shape') refreshBody(id);
  }
  function deleteAnn(id, annId) {
    const obj = getObj(id); if (!obj) return;
    obj.annotations = (obj.annotations || []).filter((x) => x && x.id !== annId);
    if (obj.selectedAnnId === annId) obj.selectedAnnId = null;
    saveWorld(); refreshBody(id);
  }
  function clearAnns(id) {
    const obj = getObj(id); if (!obj) return;
    obj.annotations = [];
    obj.selectedAnnId = null;
    saveWorld(); refreshBody(id);
  }
  function applySpecText(id) {
    const obj = getObj(id);
    const ta = document.getElementById('hs-spec-' + id);
    if (!obj || !ta) return;
    const parsed = extractJsonBlock(ta.value);
    if (parsed) {
      applyParsedHolo(obj, parsed);
      saveWorld(); refreshBody(id);
    }
  }
  function saveSlot(id) {
    const obj = getObj(id); if (!obj) return;
    obj.slots = Array.isArray(obj.slots) ? obj.slots : [];
    obj.slots.push({
      id: 'slot-' + Date.now().toString(36),
      name: `${(obj.mode || 'holo').toUpperCase()} #${obj.slots.length + 1}`,
      mode: obj.mode,
      text: obj.text,
      data: Array.isArray(obj.data) ? obj.data.slice() : undefined,
      spec: obj.spec ? JSON.parse(JSON.stringify(obj.spec)) : null,
      imageUrl: obj.imageUrl || '',
      imageOpts: Object.assign({}, obj.imageOpts || {}),
      annotations: (obj.annotations || []).map((a) => JSON.parse(JSON.stringify(a)))
    });
    obj.activeSlot = obj.slots.length - 1;
    saveWorld(); refreshBody(id);
  }
  function loadSlot(id, idx) {
    const obj = getObj(id);
    if (!obj || !Array.isArray(obj.slots) || !obj.slots[idx]) return;
    const s = obj.slots[idx];
    obj.activeSlot = idx;
    obj.mode = s.mode || 'car';
    if (s.text !== undefined) obj.text = s.text;
    if (s.data !== undefined) obj.data = s.data.slice();
    obj.spec = s.spec ? JSON.parse(JSON.stringify(s.spec)) : null;
    obj.imageUrl = s.imageUrl || '';
    if (s.imageOpts) obj.imageOpts = Object.assign({}, obj.imageOpts || {}, s.imageOpts);
    obj.annotations = Array.isArray(s.annotations) ? s.annotations.map((a) => JSON.parse(JSON.stringify(a))) : [];
    obj.selectedAnnId = null;
    saveWorld(); refreshBody(id);
  }
  function deleteSlot(id, idx) {
    const obj = getObj(id);
    if (!obj || !Array.isArray(obj.slots) || obj.slots.length <= 1) return;
    obj.slots.splice(idx, 1);
    obj.activeSlot = Math.max(0, Math.min(obj.activeSlot || 0, obj.slots.length - 1));
    loadSlot(id, obj.activeSlot);
  }
  function projectToCore(id) {
    const obj = getObj(id); if (!obj) return false;
    const payload = {
      reaction: obj.mode || 'car',
      text: obj.mode === 'text' ? obj.text : undefined,
      data: (obj.mode === 'line-chart' || obj.mode === 'bar-chart') ? obj.data : undefined,
      spec: obj.spec || undefined,
      src: obj.mode === 'image' ? obj.imageUrl : undefined,
      imageOpts: obj.mode === 'image' ? obj.imageOpts : undefined,
      annotations: obj.annotations || [],
      duration_ms: 20000
    };
    if (window.AssimilisWorld && typeof window.AssimilisWorld.coreReact === 'function') {
      window.AssimilisWorld.coreReact(payload);
    }
    if (window.AssimilisHolo && typeof window.AssimilisHolo.send === 'function') {
      window.AssimilisHolo.send({ action: 'core_react', ...payload }).catch(() => {});
    }
    return true;
  }
  function receivePayload(obj, raw) {
    if (!obj || !raw) return false;
    const s = String(raw).trim();
    if (!s) return false;
    if (/^(?:https?:\/\/\S+|data:image\/)/i.test(s)) {
      obj.mode = 'image'; obj.imageUrl = s;
      saveWorld(); refreshBody(obj.id); return true;
    }
    const parsed = extractJsonBlock(s);
    if (parsed) {
      applyParsedHolo(obj, parsed);
      saveWorld(); refreshBody(obj.id); return true;
    }
    const instant = tryInstantLocalCommand(obj, s);
    if (instant) {
      obj.chat = (obj.chat || []).concat([{ role: 'ai', text: instant }]);
      saveWorld(); refreshBody(obj.id); return true;
    }
    obj.mode = 'text'; obj.text = s.toUpperCase().slice(0, 16);
    saveWorld(); refreshBody(obj.id); return true;
  }
  function outputText(obj) {
    return obj ? currentSpecJson(obj) : '';
  }

  window.AssimilisHoloStudio = {
    defaultData, buildBodyHtml, mount, stopInstance,
    setMode, setTool, setShapeKind, setTheme, setParticles, toggleField, setDrawer,
    setParticleText, setChartData, shuffleChart, setImageOpt, uploadImage, uploadModel, loadModelBuffer, loadImageUrl,
    selectAnn, editAnn, deleteAnn, clearAnns, applySpecText,
    saveSlot, loadSlot, deleteSlot, projectToCore, sendChat,
    receivePayload, outputText, extractJsonBlock, proceduralFallbackSpec
  };
})();
