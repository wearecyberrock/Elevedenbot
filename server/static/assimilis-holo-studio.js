/* ==========================================================================
   Assimilis Holo Studio Canvas Object (`type: 'holo_morph'`)
   Unified JARVIS × Agentsar Holographic Engineering & Media Workbench:
     1. CAD 3D     — Parametric B-rep assemblies (Motor, Turbine, Gearbox,
                     Sports Car, PCB, Custom AI CAD JSON) with live sliders,
                     Explode 0–100%, GPU/2D Laser Cross-Section X/Y/Z slicer,
                     Part Tree isolation, Breakdown Leader-Line Callouts,
                     Reusable Part Library & real .STL / .OBJ export
     2. 3D Graph   — Parametric 3D Surface z=f(x,y) & 3D Bar Matrix + Wire Pull
     3. 2D Chart   — Crisp 2D Line / Bar / Area / Scatter / Donut SVG Charts
                     with animated draw-in, CSV/Table/JSON input & .SVG export
     4. Code       — Sandboxed HTML / SVG / JS live playground & .HTML export
     5. Media      — Native Video (MP4/YouTube/Vimeo), Audio + Live Spectrum
                     Visualizer, Image Inspector & 1-click Image→3D Relief
     6. Swarm      — 1.2K–25K GPU WebGL2 Particle Murmuration, 17 3D shapes,
                     .OBJ/.STL/.GLB CAD file import, 3D Pinned Annotations & →Core
   Respects Graphite flat theme (zero glow), prefers-reduced-motion & hidden tabs.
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

  const CAD_THEMES = {
    violet:   { c1: [8, 182, 232],   c2: [230, 20, 120],  hot: [255, 243, 251], bg: [7, 5, 16],   ringA: '#08B6E8', ringB: '#E81C2E', ringC: 'rgba(199,125,255,0.48)', flat: false },
    cyan:     { c1: [8, 182, 232],   c2: [92, 229, 245],  hot: [239, 252, 255], bg: [4, 10, 16],  ringA: '#5CE5F5', ringB: '#E81C2E', ringC: 'rgba(8,182,232,0.45)',   flat: false },
    amber:    { c1: [255, 179, 71],  c2: [232, 28, 46],   hot: [255, 244, 224], bg: [12, 8, 4],   ringA: '#FFB347', ringB: '#E81C2E', ringC: 'rgba(8,182,232,0.42)',   flat: false },
    graphite: { c1: [122, 167, 238], c2: [141, 145, 153], hot: [246, 246, 247], bg: [20, 21, 24], ringA: '#7aa7ee', ringB: '#525660', ringC: 'rgba(141,145,153,0.3)',  flat: true }
  };

  const CODE_TEMPLATES = {
    hud: `<!doctype html><html><head><style>
body{margin:0;background:#070611;color:#eef4ff;font:12px/1.45 ui-monospace,monospace;display:grid;place-items:center;height:100vh;overflow:hidden}
.card{width:min(88vw,420px);padding:18px;border:1px solid rgba(8,182,232,.48);background:rgba(12,11,24,.92);box-shadow:-4px 4px 0 rgba(232,28,46,.42),4px -4px 0 rgba(8,182,232,.42);border-radius:6px}
h3{margin:0 0 10px;color:#5ce5f5;letter-spacing:.14em;font-size:11px;text-transform:uppercase}
.row{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.08)}
.bar{height:7px;background:rgba(255,255,255,.08);border-radius:4px;overflow:hidden;margin-top:10px}
.fill{height:100%;width:78%;background:linear-gradient(90deg,#08b6e8,#e81c2e,#f26b9e)}
</style></head><body><div class="card"><h3>ASSIMILIS // LIVE TELEMETRY MODULE</h3>
<div class="row"><span>CORE ENGINE</span><b>HERMES V2</b></div>
<div class="row"><span>SPATIAL KERNEL</span><b>PARAMETRIC CAD</b></div>
<div class="row"><span>SIGNAL LOCK</span><b id="v">99.4%</b></div>
<div class="bar"><div class="fill"></div></div></div>
<script>setInterval(()=>{const e=document.getElementById('v');if(e)e.textContent=(98.5+Math.random()*1.4).toFixed(1)+'%';},900);</script></body></html>`,
    schematic: `<!doctype html><html><head><style>body{margin:0;background:#060812;display:grid;place-items:center;height:100vh;color:#5ce5f5;font:11px ui-monospace,monospace}</style></head><body>
<svg viewBox="0 0 480 260" width="94%" height="94%">
<defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="rgba(8,182,232,.14)" stroke-width="1"/></pattern></defs>
<rect width="480" height="260" fill="url(#g)"/>
<rect x="44" y="54" width="110" height="66" rx="4" fill="rgba(8,182,232,.12)" stroke="#08b6e8" stroke-width="2"/>
<text x="99" y="91" text-anchor="middle" fill="#eef6ff">INPUT BUS</text>
<rect x="190" y="42" width="116" height="90" rx="4" fill="rgba(232,28,46,.14)" stroke="#e81c2e" stroke-width="2"/>
<text x="248" y="84" text-anchor="middle" fill="#fff">CAD KERNEL</text>
<text x="248" y="102" text-anchor="middle" fill="#f26b9e" font-size="9">B-REP · STL/OBJ</text>
<rect x="342" y="54" width="102" height="66" rx="4" fill="rgba(242,107,158,.12)" stroke="#f26b9e" stroke-width="2"/>
<text x="393" y="91" text-anchor="middle" fill="#eef6ff">3D CANVAS</text>
<path d="M154 87 H190 M306 87 H342" stroke="#5ce5f5" stroke-width="2" stroke-dasharray="5 3"/>
<text x="24" y="236" fill="rgba(230,238,255,.65)">REV 2.4 · ZERO-DEP VECTOR BLUEPRINT</text>
</svg></body></html>`,
    wave: `<!doctype html><html><body style="margin:0;background:#05060f;overflow:hidden"><canvas id="c"></canvas><script>
const c=document.getElementById('c'),x=c.getContext('2d');let t=0;
function r(){c.width=innerWidth;c.height=innerHeight;}r();addEventListener('resize',r);
(function f(){if(!document.hidden){t+=0.025;x.fillStyle='rgba(5,6,15,.16)';x.fillRect(0,0,c.width,c.height);
const cx=c.width/2,cy=c.height/2,R=Math.min(cx,cy)*0.68;
[['#08b6e8',0],['#e81c2e',0.14],['#f26b9e',0.28]].forEach(([col,ph])=>{x.strokeStyle=col;x.lineWidth=1.8;x.beginPath();
for(let i=0;i<=180;i++){const a=i/180*Math.PI*2;const px=cx+Math.sin(a*3+t+ph)*R;const py=cy+Math.cos(a*2-t*0.7+ph)*R*0.7;i?x.lineTo(px,py):x.moveTo(px,py);}x.stroke();});}
requestAnimationFrame(f);})();</script></body></html>`
  };

  const SHAPE_SYSTEM_PROMPT = [
    'You are Assimilis Holo & CAD Architect. Convert the user request into ONE raw JSON object (no markdown prose outside JSON).',
    'You have 3 superpowers — pick the best match:',
    '1) PARAMETRIC 3D CAD ASSEMBLY (preferred for engines, machines, robots, drones, furniture, vehicles, buildings, parts):',
    '{"reply":"1-line summary","title":"SHORT TITLE","studioTab":"cad","cadRecipe":{"name":"Assembly Name","params":[{"key":"scale","label":"Scale","min":0.6,"max":1.6,"step":0.1,"val":1.0}],"parts":[{"id":"base","name":"MAIN CHASSIS","spec":"CNC AL-6061","role":"c1|c2|hot","explode":[0,0.4,0],"spin":[0,0,0],"primitives":[{"op":"box|bevelBox|cylinder|cone|sphere|torus|ring|gear|lathe|extrude|tube","w":1,"h":0.5,"d":0.8,"r":0.4,"rOut":0.6,"rIn":0.4,"teeth":14,"pos":[0,0,0],"rot":[0,0,0]}]}]}}',
    '2) 2D NORMAL CHART (when user asks for a 2D graph/chart/plot/bar/line/area/scatter/donut/pie):',
    '{"reply":"1-line summary","title":"CHART TITLE","studioTab":"chart2d","chart2d":{"kind":"line|bar|area|scatter|donut|pie","title":"TITLE","labels":["A","B","C"],"series":[{"name":"Metric","values":[10,40,75]}]}}',
    '3) PARTICLE SWARM / 3D WIREFRAME:',
    '{"reply":"1-line summary","title":"TITLE","studioTab":"swarm","reaction":"custom|car|gear|craft|helix|globe|rocket|drone|atom|robot|line-chart|bar-chart|text","spec":{"segments":[[x0,y0,z0,x1,y1,z1,1.2,1]],"circles":[[0,0,0,0.6,"xz",20,1.2,1]],"boxes":[[-0.3,-0.3,-0.3,0.3,0.3,0.3,1.2,0]]},"annotations":[{"kind":"number","num":1,"text":"LABEL","pos":[0.4,0,0],"to":[0.8,-0.3,0],"pin3d":true,"accent":1}]}'
  ].join('\n');

  const STARTER_CAR_ANNOTATIONS = [
    { id: 'ann-car-1', kind: 'number', num: 1, text: 'AERO SPLITTER', pos: [0.78, 0.14, 0.0], to: [0.94, -0.06, 0.0], pin3d: true, accent: 1 },
    { id: 'ann-car-2', kind: 'number', num: 2, text: 'CARBON CABIN', pos: [-0.10, -0.31, 0.0], to: [-0.46, -0.64, 0.0], pin3d: true, accent: 0 },
    { id: 'ann-car-3', kind: 'line', from: [-0.54, 0.42, 0.41], to: [0.54, 0.42, 0.41], text: '2.72m WHEELBASE', arrow: true, doubleArrow: true, pin3d: true, accent: 0 }
  ];

  function defaultCadParams(presetId) {
    const C = window.AssimilisCAD;
    const pr = C && C.PRESETS && C.PRESETS[presetId];
    const out = {};
    if (pr && Array.isArray(pr.params)) {
      pr.params.forEach((p) => { out[p.key] = p.val; });
    }
    return out;
  }

  function defaultData(extra) {
    const ex = extra || {};
    const cadPreset = ex.cadPreset || 'cad-motor';
    const base = {
      studioTab: ex.studioTab || 'cad', // cad | graph3d | chart2d | code | media | swarm
      cadPreset,
      cadParams: ex.cadParams ? Object.assign({}, ex.cadParams) : defaultCadParams(cadPreset),
      cadRecipe: ex.cadRecipe || null,
      cadExplode: typeof ex.cadExplode === 'number' ? ex.cadExplode : 0.26,
      cadClipAxis: ex.cadClipAxis || 'off', // off | x | y | z
      cadClipVal: typeof ex.cadClipVal === 'number' ? ex.cadClipVal : 0.15,
      cadShowSolid: ex.cadShowSolid !== false,
      cadShowWire: ex.cadShowWire !== false,
      cadShowCallouts: ex.cadShowCallouts !== false,
      cadSelectedPart: ex.cadSelectedPart || '',
      cadOnTwos: !!ex.cadOnTwos,
      frameless: ex.frameless !== undefined ? !!ex.frameless : true,

      // 2D Normal Chart state
      chart2dKind: ex.chart2dKind || 'line', // line | bar | area | scatter | donut | pie
      chart2dTitle: ex.chart2dTitle || 'REVENUE & VELOCITY',
      chart2dRaw: ex.chart2dRaw || 'Month,Revenue,Forecast\nJan,28,24\nFeb,42,36\nMar,39,45\nApr,64,56\nMay,78,69\nJun,94,85',

      // Live Code Playground state
      codeTpl: ex.codeTpl || 'hud',
      codeSrc: ex.codeSrc || CODE_TEMPLATES.hud,

      // Media stage state (video / audio / image)
      mediaKind: ex.mediaKind || 'image', // image | video | audio
      mediaUrl: ex.mediaUrl || '',
      mediaTitle: ex.mediaTitle || '',

      // Swarm / legacy fields (100% preserved)
      mode: ex.mode || 'car',
      text: ex.text || 'READY',
      data: Array.isArray(ex.data) ? ex.data : [22, 48, 34, 72, 56, 88, 68],
      spec: ex.spec || null,
      imageUrl: ex.imageUrl || '',
      imageOpts: Object.assign({ depth: 0.45, edgeWeight: 0.64, bgCutout: true, colorMode: 'holo', ghostOpacity: 0.16 }, ex.imageOpts || {}),
      meshMeta: ex.meshMeta || null,
      annotations: Array.isArray(ex.annotations) ? ex.annotations : STARTER_CAR_ANNOTATIONS.map((a) => Object.assign({}, a)),
      theme: ex.theme || (typeof document !== 'undefined' && document.documentElement.dataset.coreTheme) || 'violet',
      particles: Number(ex.particles) || 2400,
      wireframe: ex.wireframe === false ? false : true,
      autoSpin: ex.autoSpin === false ? false : true,
      showRings: !!ex.showRings,
      tool: 'orbit',
      shapeKind: 'reticle',
      pin3d: true,
      selectedAnnId: null,
      drawer: ex.drawer || 'closed', // params | chat | spec | closed
      chat: Array.isArray(ex.chat) ? ex.chat : [
        { role: 'ai', text: 'Holo Studio online (Parametric CAD · 3D/2D Graphs · Live Code · Media · 25K GPU Swarm). Try "explode 80%", "gearbox", "2d bar chart 18 44 62 91", or ask AI to engineer any custom 3D CAD assembly.' }
      ],
      busy: false,
      activeSlot: 0,
      slots: (Array.isArray(ex.slots) && ex.slots.length) ? ex.slots : [
        { id: 'slot-motor',   name: 'BLDC Motor CAD',  studioTab: 'cad',     cadPreset: 'cad-motor',   cadExplode: 0.28 },
        { id: 'slot-turbine', name: 'Jet Turbine',     studioTab: 'cad',     cadPreset: 'cad-turbine', cadExplode: 0.35 },
        { id: 'slot-gearbox', name: 'Planetary Gear',  studioTab: 'cad',     cadPreset: 'cad-gearbox', cadExplode: 0.30 },
        { id: 'slot-surf',    name: '3D Surface',      studioTab: 'graph3d', cadPreset: 'cad-surface', cadExplode: 0 },
        { id: 'slot-2d',      name: '2D Telemetry',    studioTab: 'chart2d', chart2dKind: 'area' },
        { id: 'slot-swarm',   name: 'Particle Car',    studioTab: 'swarm',   mode: 'car', annotations: STARTER_CAR_ANNOTATIONS.map((a) => Object.assign({}, a)) }
      ]
    };
    return Object.assign(base, ex);
  }

  function resolveTab(obj) {
    if (!obj) return 'cad';
    if (obj.studioTab) return obj.studioTab;
    // Preserve legacy saved Swarm objects automatically
    if (obj.mode && obj.mode !== 'car') return 'swarm';
    return 'cad';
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

  function syncFramelessClass(obj) {
    if (!obj || !obj.id) return;
    const domEl = document.getElementById('dom-' + obj.id);
    if (domEl) domEl.classList.toggle('obj-holo-frameless', !!obj.frameless);
  }

  // ---- Build Current CAD / 3D Graph Assembly -----------------------------------------------------------------------
  function buildCurrentAssembly(obj) {
    const C = window.AssimilisCAD;
    if (!C) return { name: 'CAD', params: [], parts: [], version: 0 };
    const tab = resolveTab(obj);
    let presetId = obj.cadPreset || (tab === 'graph3d' ? 'cad-surface' : 'cad-motor');
    if (tab === 'graph3d' && presetId !== 'cad-surface' && presetId !== 'cad-bars3d' && !obj.cadRecipe) {
      presetId = 'cad-surface';
    }
    if (obj.cadRecipe && (!presetId || presetId === 'custom-cad')) {
      const built = C.buildAssembly(obj.cadRecipe, obj.cadParams || {});
      built.version = obj._cadVer || 1;
      return built;
    }
    const preset = C.PRESETS[presetId] || C.PRESETS['cad-motor'];
    const pVals = Object.assign({}, defaultCadParams(preset.id), obj.cadParams || {});
    if (preset.id === 'cad-bars3d' && Array.isArray(obj.data) && obj.data.length >= 2) {
      pVals.values = obj.data;
    }
    const parts = preset.build(pVals);
    return {
      id: preset.id,
      name: preset.name,
      params: preset.params || [],
      parts: parts.map((p, idx) => Object.assign({ id: p.id || ('part-' + idx), explode: [0, 0, 0], spin: [0, 0, 0], role: 'c1' }, p)),
      version: obj._cadVer || 1
    };
  }

  function currentSpecJson(obj) {
    const tab = resolveTab(obj);
    if (tab === 'cad' || tab === 'graph3d') {
      return JSON.stringify({
        studioTab: tab,
        cadPreset: obj.cadPreset || 'cad-motor',
        cadParams: obj.cadParams || {},
        cadExplode: obj.cadExplode || 0,
        cadClipAxis: obj.cadClipAxis || 'off',
        cadClipVal: obj.cadClipVal || 0,
        cadRecipe: obj.cadRecipe || undefined
      }, null, 2);
    }
    if (tab === 'chart2d') {
      return JSON.stringify({
        studioTab: 'chart2d',
        chart2dKind: obj.chart2dKind || 'line',
        chart2dTitle: obj.chart2dTitle || 'TELEMETRY',
        chart2dRaw: obj.chart2dRaw || ''
      }, null, 2);
    }
    return JSON.stringify({
      reaction: obj.mode || 'car',
      text: obj.mode === 'text' ? (obj.text || '') : undefined,
      data: (obj.mode === 'line-chart' || obj.mode === 'bar-chart') ? (obj.data || []) : undefined,
      spec: obj.spec || undefined,
      annotations: obj.annotations || []
    }, null, 2);
  }

  function embedMediaUrl(src) {
    const s = String(src || '').trim();
    const yt = s.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{6,})/);
    if (yt) return 'https://www.youtube-nocookie.com/embed/' + yt[1] + '?rel=0';
    const vm = s.match(/vimeo\.com\/(?:video\/)?(\d{5,})/);
    if (vm) return 'https://player.vimeo.com/video/' + vm[1];
    return s;
  }

  function isSafeMediaUrl(src) {
    const s = String(src || '').trim();
    return /^(?:https?:\/\/|data:(?:image|audio|video)\/|blob:|\/(?!\/))/i.test(s);
  }

  function downloadTextFile(filename, content, mime) {
    try {
      const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 200);
    } catch (_) {}
  }

  // ---- Build HTML Body --------------------------------------------------------------------------------------------
  function buildBodyHtml(obj) {
    const id = esc(obj.id);
    const idJs = jsStr(obj.id);
    const theme = obj.theme || 'violet';
    const tab = resolveTab(obj);
    const drawer = obj.drawer || (tab === 'swarm' ? 'chat' : 'params');
    const isCad = tab === 'cad' || tab === 'graph3d';
    const C = window.AssimilisCAD;

    const tabsMeta = [
      ['cad',     '⬡ CAD 3D',   'Parametric 3D B-rep assemblies, sliders, laser slice & STL/OBJ export'],
      ['graph3d', '▦ 3D Graph', '3D Surface z=f(x,y) & 3D Bar Matrix from equations or wired data'],
      ['chart2d', '📈 2D Chart', 'Normal crisp 2D Line, Bar, Area, Scatter & Donut charts (SVG)'],
      ['code',    '⟨/⟩ Code',   'Sandboxed interactive HTML / SVG / Canvas code runner'],
      ['media',   '▶ Media',    'Video, Audio + Live Spectrum Visualizer & Image Inspector'],
      ['swarm',   '✦ Swarm',    '25K GPU Particle Murmuration, Image→3D & .OBJ/.STL/.GLB loader']
    ];

    const tabsHtml = `
      <div class="hs-tabs" role="tablist" aria-label="Holo Studio workspace modes" data-stop-pan="1">
        ${tabsMeta.map(([k, lbl, tip]) => `
          <button type="button" role="tab" aria-selected="${tab === k ? 'true' : 'false'}" class="hs-tab${tab === k ? ' on' : ''}"
            title="${esc(tip)}" onclick="AssimilisHoloStudio.setTab('${idJs}','${k}')">${lbl}</button>`).join('')}
        <span style="flex:1"></span>
        <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.pullWiredData('${idJs}')" title="Pull CSV / Table / JSON / Media from any object wired into this studio">⬇ Wire</button>
        <button type="button" class="hs-btn${obj.frameless ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleFrameless('${idJs}')" title="Frameless Floating 3D mode (Stark Lab open-air projection on Canvas)">◈ Float</button>
        <div class="hs-dots" role="group" aria-label="Hologram palette">
          <button type="button" class="hs-dot${theme === 'violet' ? ' on' : ''}" style="background:#c77dff" title="Violet × Agentsar" onclick="AssimilisHoloStudio.setTheme('${idJs}','violet')"></button>
          <button type="button" class="hs-dot${theme === 'cyan' ? ' on' : ''}" style="background:#08b6e8" title="Cyan × Agentsar" onclick="AssimilisHoloStudio.setTheme('${idJs}','cyan')"></button>
          <button type="button" class="hs-dot${theme === 'amber' ? ' on' : ''}" style="background:#ffb347" title="Amber" onclick="AssimilisHoloStudio.setTheme('${idJs}','amber')"></button>
          <button type="button" class="hs-dot${theme === 'graphite' ? ' on' : ''}" style="background:#7aa7ee" title="Graphite (flat)" onclick="AssimilisHoloStudio.setTheme('${idJs}','graphite')"></button>
        </div>
      </div>`;

    let barHtml = '';
    let subBarHtml = '';
    let stageInnerHtml = '';
    let drawerInnerHtml = '';
    let drawerTitle = 'Inspector';

    // ── TAB 1 & 2: CAD 3D & 3D GRAPH ────────────────────────────────────────
    if (isCad) {
      const asm = buildCurrentAssembly(obj);
      const presetList = tab === 'graph3d'
        ? [['cad-surface', '3D Surface z=f(x,y)'], ['cad-bars3d', '3D Bar Matrix']]
        : [
            ['cad-motor',   'BLDC Electric Motor (5 parts)'],
            ['cad-turbine', 'Axial Jet Turbine (4 parts)'],
            ['cad-gearbox', 'Planetary Gearbox (5 parts)'],
            ['cad-car',     'Exploded Sports Car (6 parts)'],
            ['cad-pcb',     'Controller PCB (5 parts)']
          ].concat(obj.cadRecipe ? [['custom-cad', 'AI Custom: ' + (obj.cadRecipe.name || 'Assembly')]] : []);
      const curPreset = (obj.cadRecipe && obj.cadPreset === 'custom-cad') ? 'custom-cad' : (asm.id || 'cad-motor');
      const totalTris = (asm.parts || []).reduce((a, p) => a + ((p.mesh && (p.mesh.tris || p.mesh.F)) ? (p.mesh.tris || p.mesh.F).length : 0), 0);
      const totalEdges = (asm.parts || []).reduce((a, p) => a + ((p.mesh && (p.mesh.edges || p.mesh.E)) ? (p.mesh.edges || p.mesh.E).length : 0), 0);
      const explodePct = Math.round((obj.cadExplode || 0) * 100);
      const clipAxis = obj.cadClipAxis || 'off';
      const clipVal = typeof obj.cadClipVal === 'number' ? obj.cadClipVal : 0.15;

      barHtml = `
        <div class="hs-bar" data-stop-pan="1">
          <select class="hs-select" title="Select Parametric CAD / 3D Graph Assembly" onchange="AssimilisHoloStudio.setCadPreset('${idJs}',this.value)">
            ${presetList.map(([k, lbl]) => `<option value="${esc(k)}"${curPreset === k ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}
          </select>
          <span class="hs-sep"></span>
          <label class="hs-range-lbl" title="Explode assembly along engineering vectors">Explode
            <input type="range" min="0" max="100" value="${explodePct}" oninput="AssimilisHoloStudio.setCadExplode('${idJs}',this.value/100)">
            <span id="hs-exv-${id}" style="min-width:28px">${explodePct}%</span>
          </label>
          <span class="hs-sep"></span>
          <button type="button" class="hs-btn${obj.cadShowSolid !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowSolid')" title="Toggle translucent Fresnel solid faces">Glass</button>
          <button type="button" class="hs-btn${obj.cadShowWire !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowWire')" title="Toggle crisp CAD crease wireframe">Wire</button>
          <button type="button" class="hs-btn${obj.cadShowCallouts !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowCallouts')" title="Toggle numbered exploded-view leader callouts">Callouts</button>
          <button type="button" class="hs-btn${obj.autoSpin !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleField('${idJs}','autoSpin')" title="Toggle 3D turntable rotation">Spin</button>
          <button type="button" class="hs-btn${obj.cadOnTwos ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadOnTwos')" title="Toggle Spider-Verse 'On Twos' 12fps vs Smooth 60fps cadence">${obj.cadOnTwos ? '12fps' : '60fps'}</button>
          <span class="hs-sep"></span>
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.exportCad('${idJs}','stl')" title="Export real ASCII .STL mesh for 3D printing / CAD">.STL</button>
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.exportCad('${idJs}','obj')" title="Export multi-part .OBJ assembly">.OBJ</button>
          <span style="flex:1"></span>
          <button type="button" class="hs-btn${drawer === 'params' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'params' ? 'closed' : 'params'}')">CAD</button>
          <button type="button" class="hs-btn${drawer === 'chat' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'chat' ? 'closed' : 'chat'}')">AI Chat</button>
          <button type="button" class="hs-btn${drawer === 'spec' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'spec' ? 'closed' : 'spec'}')">Spec</button>
        </div>`;

      stageInnerHtml = `
        <canvas class="hs-canvas" id="hs-cad-cv-${id}"></canvas>
        <div class="hs-hud-pill" id="hs-stat-${id}" style="top:8px;left:8px">${esc(asm.name.toUpperCase().slice(0, 26))} · ${(asm.parts || []).length} PARTS</div>
        <div class="hs-hud-pill" id="hs-fps-${id}" style="top:8px;right:8px">${totalTris.toLocaleString()} TRIS · ${totalEdges.toLocaleString()} EDGES</div>
        <div class="hs-drop-mask">Drop .OBJ / .STL / .GLB or Image</div>`;

      if (drawer === 'params') {
        drawerTitle = tab === 'graph3d' ? '3D Graph Controls' : 'Parametric CAD';
        const paramSliders = (asm.params || []).map((pm) => {
          const val = (obj.cadParams && obj.cadParams[pm.key] != null) ? Number(obj.cadParams[pm.key]) : Number(pm.val);
          return `
            <label class="hs-param-row">
              <span class="hs-param-head"><span>${esc(pm.label)}</span><span class="hs-param-val" id="hs-pv-${id}-${esc(pm.key)}">${val}</span></span>
              <input type="range" min="${pm.min}" max="${pm.max}" step="${pm.step}" value="${val}"
                oninput="AssimilisHoloStudio.setCadParam('${idJs}','${jsStr(pm.key)}',Number(this.value))">
            </label>`;
        }).join('');

        const partRows = (asm.parts || []).map((pt, idx) => `
          <button type="button" class="hs-part-item${obj.cadSelectedPart === pt.id ? ' on' : ''}"
            onclick="AssimilisHoloStudio.selectCadPart('${idJs}','${jsStr(pt.id)}')" title="Click to isolate &amp; highlight part">
            <span><strong>${String(idx + 1).padStart(2, '0')}</strong> ${esc(pt.name)}</span>
            <span class="hs-part-spec">${esc(pt.spec || '')}</span>
          </button>`).join('');

        const savedLib = C && C.listLibrary ? C.listLibrary() : [];
        const libRows = savedLib.slice(0, 6).map((item) => `
          <div style="display:flex;gap:4px;align-items:center">
            <button type="button" class="hs-part-item" style="flex:1" onclick="AssimilisHoloStudio.loadFromLibrary('${idJs}','${jsStr(item.id)}')">
              <span>${esc(item.name)}</span><span class="hs-part-spec">${esc(item.cadPreset || 'custom')}</span>
            </button>
            <button type="button" class="hs-btn danger" title="Delete saved part" onclick="AssimilisHoloStudio.deleteFromLibrary('${idJs}','${jsStr(item.id)}')">×</button>
          </div>`).join('');

        drawerInnerHtml = `
          <div class="hs-cad-scroll" data-stop-pan="1">
            ${paramSliders ? `<div class="hs-cad-sec"><div class="hs-cad-sec-title"><span>Live Parameters</span><button type="button" class="hs-btn" onclick="AssimilisHoloStudio.resetCadParams('${idJs}')">Reset</button></div>${paramSliders}</div>` : ''}
            <div class="hs-cad-sec">
              <div class="hs-cad-sec-title"><span>Laser Cross-Section</span><span class="hs-param-val">${clipAxis === 'off' ? 'OFF' : clipAxis.toUpperCase() + ' ' + clipVal.toFixed(2)}</span></div>
              <div style="display:flex;gap:3px">
                ${['off', 'x', 'y', 'z'].map((ax) => `<button type="button" class="hs-btn${clipAxis === ax ? ' on' : ''}" style="flex:1" onclick="AssimilisHoloStudio.setCadClipAxis('${idJs}','${ax}')">${ax.toUpperCase()}</button>`).join('')}
              </div>
              ${clipAxis !== 'off' ? `<input type="range" min="-120" max="120" value="${Math.round(clipVal * 100)}" style="width:100%;accent-color:var(--hs-c1)" oninput="AssimilisHoloStudio.setCadClipVal('${idJs}',this.value/100)">` : ''}
            </div>
            <div class="hs-cad-sec">
              <div class="hs-cad-sec-title"><span>Part Tree (${(asm.parts || []).length})</span>${obj.cadSelectedPart ? `<button type="button" class="hs-btn" onclick="AssimilisHoloStudio.selectCadPart('${idJs}','')">Show All</button>` : ''}</div>
              <div class="hs-part-list">${partRows}</div>
            </div>
            <div class="hs-cad-sec">
              <div class="hs-cad-sec-title"><span>Part Library</span><button type="button" class="hs-btn on" onclick="AssimilisHoloStudio.saveCurrentToLibrary('${idJs}')">+ Save</button></div>
              ${libRows ? `<div class="hs-part-list">${libRows}</div>` : `<div style="opacity:.6;font-size:10.5px">Save tuned CAD assemblies here for instant reuse on any canvas.</div>`}
            </div>
          </div>`;
      }
    }

    // ── TAB 3: 2D NORMAL CHARTS ─────────────────────────────────────────────
    else if (tab === 'chart2d') {
      const kind = obj.chart2dKind || 'line';
      const svg = (C && C.build2DChartSvg)
        ? C.build2DChartSvg({ kind, title: obj.chart2dTitle || 'TELEMETRY', raw: obj.chart2dRaw || '' }, theme === 'graphite' || document.documentElement.dataset.coreTheme === 'graphite' ? 'graphite' : theme)
        : '<div class="hs-media-empty">Chart engine loading…</div>';

      barHtml = `
        <div class="hs-bar" data-stop-pan="1">
          ${[['line', 'Line'], ['bar', 'Bar'], ['area', 'Area'], ['scatter', 'Scatter'], ['donut', 'Donut'], ['pie', 'Pie']].map(([k, lbl]) => `
            <button type="button" class="hs-btn${kind === k ? ' on' : ''}" onclick="AssimilisHoloStudio.set2DChartKind('${idJs}','${k}')">${lbl}</button>`).join('')}
          <span class="hs-sep"></span>
          <input class="hs-input" style="width:140px" value="${esc(obj.chart2dTitle || '')}" placeholder="Chart title…" onchange="AssimilisHoloStudio.set2DChartTitle('${idJs}',this.value)">
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.randomize2DChart('${idJs}')">Randomize</button>
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.export2DSvg('${idJs}')" title="Export crisp vector .SVG">.SVG</button>
          <span style="flex:1"></span>
          <button type="button" class="hs-btn${drawer === 'params' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'params' ? 'closed' : 'params'}')">Data</button>
          <button type="button" class="hs-btn${drawer === 'chat' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'chat' ? 'closed' : 'chat'}')">AI Chat</button>
        </div>`;

      stageInnerHtml = `<div class="hs-chart-wrap" id="hs-chart2d-${id}">${svg}</div>`;

      if (drawer === 'params') {
        drawerTitle = 'CSV / Table / JSON Data';
        drawerInnerHtml = `
          <div style="display:flex;flex-direction:column;flex:1;min-height:0" data-stop-pan="1">
            <textarea class="hs-spec-area" id="hs-c2d-ta-${id}" spellcheck="false" placeholder="Paste CSV, Markdown table, or JSON...">${esc(obj.chart2dRaw || '')}</textarea>
            <div style="display:flex;gap:5px;padding:7px;border-top:1px solid rgba(255,255,255,.1)">
              <button type="button" class="hs-btn on" style="flex:1" onclick="AssimilisHoloStudio.apply2DChartRaw('${idJs}')">Apply Data</button>
              <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.pullWiredData('${idJs}')">⬇ Pull Wire</button>
            </div>
          </div>`;
      }
    }

    // ── TAB 4: LIVE SANDBOXED CODE / SVG / HTML ─────────────────────────────
    else if (tab === 'code') {
      const tpl = obj.codeTpl || 'hud';
      barHtml = `
        <div class="hs-bar" data-stop-pan="1">
          <button type="button" class="hs-btn${tpl === 'hud' ? ' on' : ''}" onclick="AssimilisHoloStudio.loadCodeTemplate('${idJs}','hud')">Telemetry HUD</button>
          <button type="button" class="hs-btn${tpl === 'schematic' ? ' on' : ''}" onclick="AssimilisHoloStudio.loadCodeTemplate('${idJs}','schematic')">SVG Blueprint</button>
          <button type="button" class="hs-btn${tpl === 'wave' ? ' on' : ''}" onclick="AssimilisHoloStudio.loadCodeTemplate('${idJs}','wave')">CMYK Lissajous</button>
          <span class="hs-sep"></span>
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.exportCodeHtml('${idJs}')">.HTML</button>
          <span style="flex:1"></span>
          <button type="button" class="hs-btn${drawer === 'params' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'params' ? 'closed' : 'params'}')">Editor</button>
          <button type="button" class="hs-btn${drawer === 'chat' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'chat' ? 'closed' : 'chat'}')">AI Chat</button>
        </div>`;

      stageInnerHtml = `<iframe class="hs-frame" id="hs-code-frame-${id}" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${esc(obj.codeSrc || CODE_TEMPLATES.hud)}"></iframe>`;

      if (drawer === 'params') {
        drawerTitle = 'Live HTML / SVG / JS';
        drawerInnerHtml = `
          <div style="display:flex;flex-direction:column;flex:1;min-height:0" data-stop-pan="1">
            <textarea class="hs-spec-area" id="hs-code-ta-${id}" spellcheck="false">${esc(obj.codeSrc || CODE_TEMPLATES.hud)}</textarea>
            <div style="display:flex;gap:5px;padding:7px;border-top:1px solid rgba(255,255,255,.1)">
              <button type="button" class="hs-btn on" style="flex:1" onclick="AssimilisHoloStudio.applyCodeSrc('${idJs}')">▶ Run Sandbox</button>
            </div>
          </div>`;
      }
    }

    // ── TAB 5: MEDIA (VIDEO / AUDIO + SPECTRUM / IMAGE) ─────────────────────
    else if (tab === 'media') {
      const mk = obj.mediaKind || 'image';
      const mUrl = obj.mediaUrl || obj.imageUrl || '';
      const safe = isSafeMediaUrl(mUrl);
      const isEmbed = safe && /(?:youtube(?:-nocookie)?\.com|youtu\.be|vimeo\.com)/i.test(mUrl);

      barHtml = `
        <div class="hs-bar" data-stop-pan="1">
          ${[['image', 'Image'], ['video', 'Video'], ['audio', 'Audio + Viz']].map(([k, lbl]) => `
            <button type="button" class="hs-btn${mk === k ? ' on' : ''}" onclick="AssimilisHoloStudio.setMediaKind('${idJs}','${k}')">${lbl}</button>`).join('')}
          <span class="hs-sep"></span>
          <input class="hs-input" style="flex:1;min-width:130px" placeholder="Paste image, MP4/YouTube, or MP3/WAV URL + Enter…" value="${/^data:/i.test(mUrl) ? '' : esc(mUrl)}"
            onkeydown="if(event.key==='Enter'){event.preventDefault();AssimilisHoloStudio.setMediaUrl('${idJs}',this.value);}">
          <label class="hs-btn">Upload<input type="file" accept="image/*,video/*,audio/*" style="display:none" onchange="AssimilisHoloStudio.uploadMediaFile('${idJs}',this)"></label>
          ${mk === 'image' && safe ? `<button type="button" class="hs-btn on" onclick="AssimilisHoloStudio.mediaTo3D('${idJs}')" title="Project this image into a 3D particle hologram">→ 3D Holo</button>` : ''}
        </div>`;

      if (mk === 'video') {
        stageInnerHtml = safe
          ? `<div class="hs-media-stage">${isEmbed
              ? `<iframe class="hs-frame" src="${esc(embedMediaUrl(mUrl))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`
              : `<video class="hs-media-video" src="${esc(mUrl)}" controls playsinline></video>`}</div>`
          : `<div class="hs-media-stage"><div class="hs-media-empty"><strong>Holographic Video Deck</strong>Paste an MP4/WebM, YouTube or Vimeo link above, or drop a video file onto the stage.</div></div>`;
      } else if (mk === 'audio') {
        stageInnerHtml = `
          <div class="hs-media-stage">
            <canvas class="hs-audio-viz" id="hs-audio-cv-${id}"></canvas>
            ${safe
              ? `<audio id="hs-audio-el-${id}" src="${esc(mUrl)}" controls crossorigin="anonymous" style="width:min(460px,94%)"></audio>`
              : `<div style="font-size:11px;opacity:.72">Drop or paste an MP3 / WAV / OGG audio URL above — holographic spectrum reacts live!</div>`}
          </div>`;
      } else {
        stageInnerHtml = safe
          ? `<div class="hs-media-stage"><img class="hs-media-img" src="${esc(mUrl)}" alt="${esc(obj.mediaTitle || 'Hologram media')}"></div>`
          : `<div class="hs-media-stage"><div class="hs-media-empty"><strong>Holographic Image Inspector</strong>Upload, paste (Ctrl+V), or drop any image here — then click <b>→ 3D Holo</b> to convert it into a 25K-point 3D relief.</div></div>`;
      }
      if (drawer === 'params') {
        drawerTitle = 'Media Controls';
        drawerInnerHtml = `
          <div class="hs-cad-scroll" data-stop-pan="1">
            <div class="hs-cad-sec">
              <div class="hs-cad-sec-title"><span>Source</span></div>
              <div style="font-size:11px;opacity:.8;word-break:break-all">${safe ? esc(mUrl.slice(0, 120)) : 'No media loaded yet.'}</div>
            </div>
            <div class="hs-cad-sec">
              <div class="hs-cad-sec-title"><span>Quick Actions</span></div>
              <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.pullWiredData('${idJs}')">⬇ Pull Media From Wire</button>
              ${safe && mk === 'image' ? `<button type="button" class="hs-btn on" onclick="AssimilisHoloStudio.mediaTo3D('${idJs}')">Project to 3D Particle Relief</button>` : ''}
            </div>
          </div>`;
      }
    }

    // ── TAB 6: PARTICLE SWARM & 3D FILE LAB (100% EXISTING ABILITY PRESERVED) ─
    else {
      const mode = obj.mode || 'car';
      const tool = obj.tool || 'orbit';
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
      const pOpts = [[1200, '1.2K pts'], [2400, '2.4K pts'], [8000, '8K HD'], [25000, '25K GPU']];
      const curPts = obj.particles || 2400;
      const statusLabel = (mode === 'mesh' && obj.meshMeta)
        ? `${obj.meshMeta.name.toUpperCase().slice(0, 18)} · ${obj.meshMeta.triCount} TRIS`
        : `${mode.toUpperCase()} · ${(obj.annotations || []).length} LABELS`;

      const annInspector = selAnn ? `
        <div class="hs-ann-bar" data-stop-pan="1">
          <strong style="font-size:10px;text-transform:uppercase;color:var(--hs-c1)">${esc(selAnn.kind)}</strong>
          ${selAnn.kind === 'number' ? `<input class="hs-input" style="width:46px" type="number" min="0" max="999" value="${esc(selAnn.num)}" onchange="AssimilisHoloStudio.editAnn('${idJs}','${jsStr(selAnn.id)}','num',Number(this.value))" title="Badge number">` : ''}
          <input class="hs-input" style="flex:1;min-width:90px" type="text" value="${esc(selAnn.text || '')}" placeholder="Label text / measurement..." oninput="AssimilisHoloStudio.editAnn('${idJs}','${jsStr(selAnn.id)}','text',this.value)">
          ${selAnn.kind === 'shape' ? `<select class="hs-select" onchange="AssimilisHoloStudio.editAnn('${idJs}','${jsStr(selAnn.id)}','shape',this.value)">
            ${['reticle', 'rect', 'bracket', 'circle', 'arrow'].map((sh) => `<option value="${sh}"${selAnn.shape === sh ? ' selected' : ''}>${sh}</option>`).join('')}
          </select>` : ''}
          <button type="button" class="hs-btn${selAnn.pin3d ? ' on' : ''}" onclick="AssimilisHoloStudio.editAnn('${idJs}','${jsStr(selAnn.id)}','pin3d',${!selAnn.pin3d})">3D Pin</button>
          <button type="button" class="hs-btn${selAnn.accent ? ' on' : ''}" onclick="AssimilisHoloStudio.editAnn('${idJs}','${jsStr(selAnn.id)}','accent',${selAnn.accent ? 0 : 1})">Hi</button>
          <button type="button" class="hs-btn danger" onclick="AssimilisHoloStudio.deleteAnn('${idJs}','${jsStr(selAnn.id)}')">Del</button>
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.selectAnn('${idJs}',null)">×</button>
        </div>` : '';

      subBarHtml = isImg ? `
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

      barHtml = `
        <div class="hs-bar" data-stop-pan="1">
          <select class="hs-select" title="Select 3D Hologram / Mode" onchange="AssimilisHoloStudio.setMode('${idJs}',this.value)">
            ${modeOptions.map(([k, lbl]) => `<option value="${k}"${mode === k ? ' selected' : ''}>${lbl}</option>`).join('')}
          </select>
          <span class="hs-sep"></span>
          <button type="button" class="hs-btn${tool === 'orbit' ? ' on' : ''}" onclick="AssimilisHoloStudio.setTool('${idJs}','orbit')">Orbit</button>
          <button type="button" class="hs-btn${tool === 'text' ? ' on' : ''}" onclick="AssimilisHoloStudio.setTool('${idJs}','text')">T Text</button>
          <button type="button" class="hs-btn${tool === 'number' ? ' on' : ''}" onclick="AssimilisHoloStudio.setTool('${idJs}','number')"># Num</button>
          <button type="button" class="hs-btn${tool === 'line' ? ' on' : ''}" onclick="AssimilisHoloStudio.setTool('${idJs}','line')">↗ Line</button>
          <button type="button" class="hs-btn${tool === 'shape' ? ' on' : ''}" onclick="AssimilisHoloStudio.setTool('${idJs}','shape')">□ Shape</button>
          ${tool === 'shape' ? `<select class="hs-select" onchange="AssimilisHoloStudio.setShapeKind('${idJs}',this.value)">
            ${['reticle', 'rect', 'bracket', 'circle', 'arrow'].map((sh) => `<option value="${sh}"${(obj.shapeKind || 'reticle') === sh ? ' selected' : ''}>${sh}</option>`).join('')}
          </select>` : ''}
          <span class="hs-sep"></span>
          <label class="hs-btn" title="Image to 3D particle hologram">Img<input type="file" accept="image/*" style="display:none" onchange="AssimilisHoloStudio.uploadImage('${idJs}',this)"></label>
          <label class="hs-btn" title="Import real 3D CAD file (.obj/.stl/.glb)">3D File<input type="file" accept=".obj,.stl,.glb" style="display:none" onchange="AssimilisHoloStudio.uploadModel('${idJs}',this)"></label>
          <select class="hs-select" onchange="AssimilisHoloStudio.setParticles('${idJs}',Number(this.value))">
            ${pOpts.map(([c, lbl]) => `<option value="${c}"${curPts === c ? ' selected' : ''}>${lbl}</option>`).join('')}
          </select>
          <button type="button" class="hs-btn${obj.wireframe !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleField('${idJs}','wireframe')">Wire</button>
          <button type="button" class="hs-btn${obj.autoSpin !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleField('${idJs}','autoSpin')">Spin</button>
          <button type="button" class="hs-btn${obj.showRings !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleField('${idJs}','showRings')">Rings</button>
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.projectToCore('${idJs}')">→ Core</button>
          <span style="flex:1"></span>
          <button type="button" class="hs-btn${drawer === 'chat' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'chat' ? 'closed' : 'chat'}')">AI Chat</button>
          <button type="button" class="hs-btn${drawer === 'spec' ? ' on' : ''}" onclick="AssimilisHoloStudio.setDrawer('${idJs}','${drawer === 'spec' ? 'closed' : 'spec'}')">Spec</button>
        </div>`;

      stageInnerHtml = `
        <canvas class="hs-canvas" id="hs-cv-${id}"></canvas>
        <div class="hs-hud-pill" id="hs-stat-${id}" style="top:8px;left:8px">${esc(statusLabel)}</div>
        <div class="hs-hud-pill" id="hs-fps-${id}" style="top:8px;right:8px">${curPts >= 1000 ? (curPts / 1000).toFixed(curPts % 1000 ? 1 : 0) + 'K' : curPts} PTS</div>
        <div class="hs-drop-mask">Drop Image or 3D Model (.OBJ / .STL / .GLB)</div>
        ${annInspector}`;
    }

    // Shared Chat / Spec drawer fallback when drawer !== 'params'
    if (drawer === 'spec') {
      drawerTitle = '3D / Studio Spec JSON';
      drawerInnerHtml = `<textarea class="hs-spec-area" id="hs-spec-${id}" spellcheck="false">${esc(currentSpecJson(obj))}</textarea>`;
    } else if (drawer === 'chat' || !drawerInnerHtml) {
      drawerTitle = 'Assimilis CAD & Shape AI';
      const chatHtml = (obj.chat || []).map((m) => `<div class="hs-msg ${m.role === 'user' ? 'user' : 'ai'}">${esc(m.text)}</div>`).join('');
      drawerInnerHtml = `
        <div class="hs-chat-log" id="hs-chatlog-${id}">${chatHtml}</div>
        <form class="hs-chat-form" onsubmit="event.preventDefault();AssimilisHoloStudio.sendChat('${idJs}')">
          <input class="hs-input" id="hs-chatinput-${id}" type="text" placeholder="${obj.busy ? 'Engineering hologram…' : 'e.g. build a jet turbine, explode 75%, 2d bar chart…'}" ${obj.busy ? 'disabled' : ''}>
          <button type="submit" class="hs-btn on" ${obj.busy ? 'disabled' : ''}>Go</button>
        </form>`;
    }

    const slotsHtml = (obj.slots || []).map((s, idx) => `
      <span class="hs-slot${idx === (obj.activeSlot || 0) ? ' on' : ''}" onclick="AssimilisHoloStudio.loadSlot('${idJs}',${idx})">
        ${esc(s.name || ('Slot ' + (idx + 1)))}
        ${(obj.slots.length > 1) ? `<span class="hs-slot-x" title="Delete slot" onclick="event.stopPropagation();AssimilisHoloStudio.deleteSlot('${idJs}',${idx})">×</span>` : ''}
      </span>`).join('');

    const floatGrip = obj.frameless ? `
      <div class="hs-float-grip" data-drag="${id}" title="Drag to move in 3D space · Drag model to rotate · Right-click anywhere for CAD Info &amp; Controls">
        <span class="hs-fg-dot"></span>
        <span class="hs-fg-name">${esc((obj.title || '3D HOLOGRAM').slice(0, 26))}</span>
        <button type="button" class="hs-fg-btn" onclick="event.stopPropagation();const r=this.getBoundingClientRect();AssimilisHoloStudio.openContextInspector('${idJs}',r.left,r.bottom+6)" title="Open Info &amp; CAD Inspector (or Right-click anywhere)">⋮ Info</button>
      </div>` : '';

    return `
      <div class="hs-root${obj.frameless ? ' hs-open-air' : ''}${obj.forgeKind ? ' hs-forge-clean' : ''}" id="hs-root-${id}" data-hs-theme="${esc(theme)}" data-hs-tab="${esc(tab)}" data-stop-pan="1">
        ${tabsHtml}
        ${barHtml}
        ${subBarHtml}
        <div class="hs-main">
          <div class="hs-stage" id="hs-stage-${id}" data-tool="${esc(obj.tool || 'orbit')}" tabindex="0">
            ${stageInnerHtml}
            ${floatGrip}
          </div>
          <aside class="hs-drawer${drawer === 'closed' ? ' hidden' : ''}">
            <div class="hs-drawer-head">
              <span>${esc(drawerTitle)}</span>
              <div style="display:flex;gap:4px">
                ${drawer === 'spec' ? `<button type="button" class="hs-btn on" onclick="AssimilisHoloStudio.applySpecText('${idJs}')">Apply</button>` : ''}
                ${(tab === 'swarm' && obj.annotations && obj.annotations.length) ? `<button type="button" class="hs-btn" onclick="AssimilisHoloStudio.clearAnns('${idJs}')" title="Clear all labels">Clr</button>` : ''}
              </div>
            </div>
            ${drawerInnerHtml}
          </aside>
        </div>
        <div class="hs-slots">
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.saveSlot('${idJs}')" title="Save current studio state to vault">+ Slot</button>
          ${slotsHtml}
        </div>
      </div>`;
  }

  // ---- Mount CAD 3D / 3D Graph Loop (WebGL2 Fresnel + Crisp 2D Canvas Fallback + Callouts) -------------------------
  function mountCad(obj) {
    const stage = document.getElementById('hs-stage-' + obj.id);
    const cv = document.getElementById('hs-cad-cv-' + obj.id);
    if (!stage || !cv) return;
    const ctx = cv.getContext('2d');
    const glCv = document.createElement('canvas');
    const glCad = (window.AssimilisHoloWebGL && typeof window.AssimilisHoloWebGL.createCadRenderer === 'function')
      ? window.AssimilisHoloWebGL.createCadRenderer(glCv)
      : null;

    let assembly = buildCurrentAssembly(obj);
    let yaw = 0.58, pitch = 0.34, zoom = 1.0;
    let dragging = false, dragStart = null, hoverPartId = '';
    let w = 420, h = 340, dpr = 1;
    let rafId = 0, cullTimer = 0, alive = true, lastTs = 0, lastDrawMs = 0, t = 0;

    const reduced = () => { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; } };

    function rebuildAssembly() {
      const live = getObj(obj.id) || obj;
      live._cadVer = (live._cadVer || 1) + 1;
      assembly = buildCurrentAssembly(live);
      const statEl = document.getElementById('hs-stat-' + live.id);
      const fpsEl = document.getElementById('hs-fps-' + live.id);
      const tris = (assembly.parts || []).reduce((a, p) => a + ((p.mesh && (p.mesh.tris || p.mesh.F)) ? (p.mesh.tris || p.mesh.F).length : 0), 0);
      const edges = (assembly.parts || []).reduce((a, p) => a + ((p.mesh && (p.mesh.edges || p.mesh.E)) ? (p.mesh.edges || p.mesh.E).length : 0), 0);
      if (statEl) statEl.textContent = `${assembly.name.toUpperCase().slice(0, 26)} · ${(assembly.parts || []).length} PARTS`;
      if (fpsEl) fpsEl.textContent = `${tris.toLocaleString()} TRIS · ${edges.toLocaleString()} EDGES`;
      scheduleFrame();
    }

    function resize() {
      const r = stage.getBoundingClientRect();
      const nw = Math.max(180, Math.round(r.width));
      const nh = Math.max(160, Math.round(r.height));
      const ndpr = Math.min(2, window.devicePixelRatio || 1);
      if (nw !== w || nh !== h || ndpr !== dpr) {
        w = nw; h = nh; dpr = ndpr;
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
        if (glCad && glCad.isReady()) glCad.resize(w, h, dpr);
      }
    }

    function projectPt(pt, cx, cy, scale) {
      const cyw = Math.cos(yaw), syw = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const x1 = pt[0] * cyw - pt[2] * syw;
      const z1 = pt[0] * syw + pt[2] * cyw;
      const y2 = pt[1] * cp - z1 * sp;
      const z2 = pt[1] * sp + z1 * cp;
      const dist = 4.8;
      const persp = dist / Math.max(1.1, dist - z2);
      return { x: cx + x1 * scale * persp, y: cy - y2 * scale * persp, z: z2, persp };
    }

    // Crisp 2D Canvas CAD fallback renderer (painter's Z-sorted faces + crease wireframe + clip plane)
    function drawCad2DFallback(cx, cy, scale, C, live) {
      const ex = live.cadExplode || 0;
      const clipOn = (live.cadClipAxis && live.cadClipAxis !== 'off');
      const clipIdx = live.cadClipAxis === 'x' ? 0 : (live.cadClipAxis === 'z' ? 2 : 1);
      const clipVal = live.cadClipVal == null ? 0.15 : Number(live.cadClipVal);
      const selId = live.cadSelectedPart || '';
      const roleCol = { c1: C.c1, c2: C.c2, hot: C.hot };

      const facesToDraw = [];
      const edgesToDraw = [];
      const seamPts = [];

      for (const part of (assembly.parts || [])) {
        const m = part.mesh;
        const mV = m && (m.verts || m.V);
        const mF = m && (m.tris || m.F);
        const mE = m && (m.edges || m.E);
        if (!mV) continue;
        const eo = part.explode || [0, 0, 0];
        const spY = (part.spin && part.spin[1] && live.autoSpin !== false && !reduced()) ? (t * part.spin[1]) : 0;
        const cs = Math.cos(spY), ss = Math.sin(spY);
        const col = roleCol[part.role] || C.c1;
        const isFocus = (selId && part.id === selId) || (hoverPartId && part.id === hoverPartId);
        const dim = (selId && part.id !== selId) ? 0.24 : 1.0;

        const worldV = new Array(mV.length);
        const projV = new Array(mV.length);
        for (let i = 0; i < mV.length; i++) {
          const v = mV[i];
          const wx = v[0] * cs - v[2] * ss + eo[0] * ex;
          const wy = v[1] + eo[1] * ex;
          const wz = v[0] * ss + v[2] * cs + eo[2] * ex;
          worldV[i] = [wx, wy, wz];
          projV[i] = projectPt(worldV[i], cx, cy, scale);
        }

        if (live.cadShowSolid !== false && mF) {
          for (let i = 0; i < mF.length; i++) {
            const f = mF[i];
            const wa = worldV[f[0]], wb = worldV[f[1]], wc = worldV[f[2]];
            if (!wa || !wb || !wc) continue;
            if (clipOn) {
              const ca = wa[clipIdx], cb = wb[clipIdx], cc = wc[clipIdx];
              if (ca > clipVal && cb > clipVal && cc > clipVal) continue;
              if ((ca <= clipVal) !== (cb <= clipVal) || (cb <= clipVal) !== (cc <= clipVal)) {
                seamPts.push(projV[f[0]]);
              }
            }
            const pa = projV[f[0]], pb = projV[f[1]], pc = projV[f[2]];
            const ux = wb[0] - wa[0], uy = wb[1] - wa[1], uz = wb[2] - wa[2];
            const vx = wc[0] - wa[0], vy = wc[1] - wa[1], vz = wc[2] - wa[2];
            const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const nl = Math.hypot(nx, ny, nz) || 1;
            const light = 0.45 + 0.55 * Math.max(0, (nx * 0.45 + ny * 0.72 + nz * 0.52) / nl);
            facesToDraw.push({
              z: (pa.z + pb.z + pc.z) / 3,
              pa, pb, pc, col: isFocus ? C.hot : col,
              alpha: (C.flat ? (0.34 + 0.2 * light) : (0.12 + 0.18 * light)) * (isFocus ? 1.35 : 1) * dim
            });
          }
        }
        if (live.cadShowWire !== false && mE) {
          for (let i = 0; i < mE.length; i++) {
            const e = mE[i];
            const wa = worldV[e[0]], wb = worldV[e[1]];
            if (!wa || !wb) continue;
            if (clipOn && wa[clipIdx] > clipVal && wb[clipIdx] > clipVal) continue;
            edgesToDraw.push({
              pa: projV[e[0]], pb: projV[e[1]],
              col: isFocus ? C.hot : col,
              alpha: (isFocus ? 0.94 : (C.flat ? 0.66 : 0.74)) * dim,
              lw: isFocus ? 1.5 : 1.0
            });
          }
        }
      }

      facesToDraw.sort((a, b) => a.z - b.z);
      ctx.globalCompositeOperation = C.flat ? 'source-over' : 'lighter';
      for (const f of facesToDraw) {
        ctx.beginPath();
        ctx.moveTo(f.pa.x, f.pa.y);
        ctx.lineTo(f.pb.x, f.pb.y);
        ctx.lineTo(f.pc.x, f.pc.y);
        ctx.closePath();
        ctx.fillStyle = `rgba(${f.col[0]},${f.col[1]},${f.col[2]},${Math.min(0.85, f.alpha)})`;
        ctx.fill();
      }
      for (const e of edgesToDraw) {
        ctx.beginPath();
        ctx.moveTo(e.pa.x, e.pa.y);
        ctx.lineTo(e.pb.x, e.pb.y);
        ctx.strokeStyle = `rgba(${e.col[0]},${e.col[1]},${e.col[2]},${e.alpha})`;
        ctx.lineWidth = e.lw;
        ctx.stroke();
      }
      if (clipOn && seamPts.length) {
        ctx.fillStyle = C.flat ? '#7aa7ee' : '#5ce5f5';
        for (let i = 0; i < seamPts.length; i += 2) {
          ctx.fillRect(seamPts[i].x - 1.5, seamPts[i].y - 1.5, 3, 3);
        }
      }
    }

    // Breakdown-style numbered leader-line callouts (right-hand or radial clean layout)
    let calloutHits = [];
    function drawCallouts(cx, cy, scale, C, live) {
      calloutHits = [];
      if (live.cadShowCallouts === false) return;
      const parts = assembly.parts || [];
      if (!parts.length) return;
      const ex = live.cadExplode || 0;
      const selId = live.cadSelectedPart || '';

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      const rightColX = w - 12;
      const leftColX = 12;

      const items = parts.map((p, idx) => {
        const eo = p.explode || [0, 0, 0];
        const anchor = p.callout || [0, 0, 0];
        const wp = [anchor[0] + eo[0] * ex, anchor[1] + eo[1] * ex, anchor[2] + eo[2] * ex];
        const sp = projectPt(wp, cx, cy, scale);
        return { p, idx, sp, side: sp.x >= cx ? 'r' : 'l' };
      });

      // Prevent vertical label overlap per side
      ['l', 'r'].forEach((side) => {
        const grp = items.filter((it) => it.side === side).sort((a, b) => a.sp.y - b.sp.y);
        let prevY = 38;
        grp.forEach((it) => {
          const ly = Math.max(prevY, Math.min(h - 24, it.sp.y));
          prevY = ly + 26;
          const isFocus = (selId === it.p.id) || (hoverPartId === it.p.id);
          const dim = (selId && selId !== it.p.id) ? 0.35 : 1.0;
          const col = isFocus ? C.hot : (it.p.role === 'c2' ? C.c2 : C.c1);
          const colCss = `rgba(${col[0]},${col[1]},${col[2]},${0.92 * dim})`;
          const numStr = String(it.idx + 1).padStart(2, '0');
          const lbl = `${numStr} ${it.p.name}`;
          const displayLbl = lbl.length > 24 ? lbl.slice(0, 23) + '…' : lbl;
          const tw = Math.min(182, ctx.measureText(displayLbl).width + 14);
          const bx = side === 'r' ? rightColX - tw : leftColX;
          const by = ly - 10;
          const elbowX = side === 'r' ? bx - 10 : bx + tw + 10;

          // Leader dot + elbow line
          ctx.beginPath();
          ctx.arc(it.sp.x, it.sp.y, isFocus ? 3.5 : 2.5, 0, TAU);
          ctx.fillStyle = colCss;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(it.sp.x, it.sp.y);
          ctx.lineTo(elbowX, ly);
          ctx.lineTo(side === 'r' ? bx : bx + tw, ly);
          ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${0.55 * dim})`;
          ctx.lineWidth = isFocus ? 1.4 : 1;
          ctx.stroke();

          // Tag pill
          ctx.fillStyle = C.flat ? 'rgba(26,27,31,0.92)' : 'rgba(8,7,18,0.84)';
          ctx.strokeStyle = isFocus ? colCss : `rgba(${col[0]},${col[1]},${col[2]},${0.46 * dim})`;
          ctx.lineWidth = isFocus ? 1.4 : 1;
          ctx.fillRect(bx, by, tw, 19);
          ctx.strokeRect(bx, by, tw, 19);

          ctx.fillStyle = `rgba(248,246,255,${0.95 * dim})`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(displayLbl, bx + 6, by + 10);

          calloutHits.push({ id: it.p.id, x: bx, y: by, w: tw, h: 19 });
        });
      });
      ctx.restore();
    }

    const onDown = (e) => {
      if (e.button === 2 || e.altKey) return;
      e.stopPropagation();
      const r = cv.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const hit = calloutHits.find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
      if (hit) {
        selectCadPart(obj.id, hit.id);
        return;
      }
      dragging = true;
      dragStart = { x: e.clientX, y: e.clientY, yaw, pitch };
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      scheduleFrame();
    };
    const onMove = (e) => {
      const r = cv.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      if (!dragging) {
        const hit = calloutHits.find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
        const nextHov = hit ? hit.id : '';
        if (nextHov !== hoverPartId) {
          hoverPartId = nextHov;
          cv.style.cursor = nextHov ? 'pointer' : 'grab';
          scheduleFrame();
        }
        return;
      }
      e.stopPropagation();
      yaw = dragStart.yaw + (e.clientX - dragStart.x) * 0.011;
      pitch = Math.max(-1.35, Math.min(1.35, dragStart.pitch + (e.clientY - dragStart.y) * 0.011));
      scheduleFrame();
    };
    const onUp = (e) => {
      if (!dragging) return;
      e.stopPropagation();
      dragging = false; dragStart = null;
    };
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.shiftKey) return;
      e.preventDefault(); e.stopPropagation();
      zoom = Math.max(0.55, Math.min(2.4, zoom * (e.deltaY > 0 ? 0.92 : 1.09)));
      scheduleFrame();
    };
    const onDragOver = (e) => { e.preventDefault(); e.stopPropagation(); stage.classList.add('dragover'); };
    const onDragLeave = () => stage.classList.remove('dragover');
    const onDrop = (e) => {
      e.preventDefault(); e.stopPropagation(); stage.classList.remove('dragover');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      if (/\.(?:obj|stl|glb)$/i.test(f.name || '')) {
        const live = getObj(obj.id) || obj;
        live.studioTab = 'swarm';
        loadModelFile(obj.id, f);
      } else if (/^image\//i.test(f.type)) {
        const live = getObj(obj.id) || obj;
        live.studioTab = 'media';
        handleUploadedMediaFile(obj.id, f);
      }
    };

    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onUp);
    cv.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('dragover', onDragOver);
    stage.addEventListener('dragleave', onDragLeave);
    stage.addEventListener('drop', onDrop);

    const scheduleFrame = () => {
      if (!alive || document.hidden) return;
      if (!rafId) { lastTs = 0; rafId = requestAnimationFrame(frame); }
    };
    const onVis = () => {
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        if (cullTimer) { clearTimeout(cullTimer); cullTimer = 0; }
      } else scheduleFrame();
    };
    document.addEventListener('visibilitychange', onVis);

    function frame(ts) {
      rafId = 0;
      if (!alive || !document.body.contains(cv)) { stopInstance(obj.id); return; }
      if (document.hidden) return;
      const culledHost = stage.closest && stage.closest('.obj.is-culled');
      if (culledHost) {
        if (!cullTimer) cullTimer = setTimeout(() => { cullTimer = 0; scheduleFrame(); }, 250);
        return;
      }
      const live = getObj(obj.id) || obj;
      const onTwos = !!live.cadOnTwos;
      const minInt = onTwos ? (1000 / 13) : 0;
      if (!dragging && minInt && (ts - lastDrawMs) < minInt) {
        rafId = requestAnimationFrame(frame);
        return;
      }
      lastDrawMs = ts;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.08, Math.max(0.004, (ts - lastTs) / 1000));
      lastTs = ts;
      const still = reduced();
      if (!still && live.autoSpin !== false && !dragging) {
        t += dt;
        yaw += dt * 0.32;
      }

      const themeName = (document.documentElement.dataset.coreTheme === 'graphite') ? 'graphite' : (live.theme || 'violet');
      const C = CAD_THEMES[themeName] || CAD_THEMES.violet;

      resize();
      const cx = w * 0.5, cy = h * 0.5, scale = Math.min(w, h) * 0.29 * zoom;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      if (live.frameless) {
        ctx.clearRect(0, 0, w, h);
      } else {
        ctx.fillStyle = `rgb(${C.bg[0]},${C.bg[1]},${C.bg[2]})`;
        ctx.fillRect(0, 0, w, h);
      }

      // 1. Perspective CAD floor grid
      if (!live.frameless) {
        ctx.strokeStyle = C.flat ? 'rgba(141,145,153,0.12)' : `rgba(${C.c1[0]},${C.c1[1]},${C.c1[2]},0.12)`;
        ctx.lineWidth = 1;
        const hor = h * 0.76;
        ctx.beginPath();
        for (let i = 1; i <= 5; i++) {
          const yy = hor + (h - hor) * Math.pow(i / 5, 1.55);
          ctx.moveTo(0, yy); ctx.lineTo(w, yy);
        }
        for (let i = -8; i <= 8; i++) {
          ctx.moveTo(cx + i * 14, hor); ctx.lineTo(cx + i * w * 0.22, h);
        }
        ctx.stroke();
      }

      // 2. Subtle static holographic floor projection under the 3D object (zero spinning background clutter)
      if (!C.flat && live.frameless) {
        ctx.save();
        const gr = ctx.createRadialGradient(cx, h * 0.80, 4, cx, h * 0.80, Math.min(w, h) * 0.34);
        gr.addColorStop(0, `rgba(${C.c1[0]},${C.c1[1]},${C.c1[2]},0.16)`);
        gr.addColorStop(0.55, `rgba(${C.c2[0]},${C.c2[1]},${C.c2[2]},0.05)`);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.ellipse(cx, h * 0.80, Math.min(w, h) * 0.34, Math.min(w, h) * 0.09, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // 3. Render CAD 3D Geometry (WebGL2 Fresnel + Laser Slice OR 2D Canvas Fallback)
      let drewGpu = false;
      if (glCad && glCad.isReady()) {
        glCad.resize(w, h, dpr);
        drewGpu = glCad.render(assembly, {
          colors: C,
          yaw, pitch, zoom,
          explode: live.cadExplode || 0,
          time: t,
          animate: live.autoSpin !== false && !still,
          showSolid: live.cadShowSolid !== false,
          showWire: live.cadShowWire !== false,
          clipEnabled: !!(live.cadClipAxis && live.cadClipAxis !== 'off'),
          clipAxis: live.cadClipAxis || 'y',
          clipVal: live.cadClipVal == null ? 0.15 : Number(live.cadClipVal),
          selectedPartId: live.cadSelectedPart || '',
          hoverPartId
        });
        if (drewGpu) {
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(glCv, 0, 0, w, h);
          ctx.restore();
        }
      }
      if (!drewGpu) {
        drawCad2DFallback(cx, cy, scale, C, live);
      }

      // 4. Breakdown Leader-Line Callouts
      drawCallouts(cx, cy, scale, C, live);

      if ((!still && live.autoSpin !== false) || dragging) {
        rafId = requestAnimationFrame(frame);
      }
    }

    if (!document.hidden) rafId = requestAnimationFrame(frame);

    activeHandles.set(obj.id, {
      kind: 'cad',
      rebuildAssembly,
      scheduleFrame,
      destroy() {
        alive = false;
        if (rafId) cancelAnimationFrame(rafId);
        if (cullTimer) clearTimeout(cullTimer);
        document.removeEventListener('visibilitychange', onVis);
        if (glCad) glCad.destroy();
        cv.removeEventListener('pointerdown', onDown);
        cv.removeEventListener('pointermove', onMove);
        cv.removeEventListener('pointerup', onUp);
        cv.removeEventListener('pointercancel', onUp);
        cv.removeEventListener('wheel', onWheel);
        stage.removeEventListener('dragover', onDragOver);
        stage.removeEventListener('dragleave', onDragLeave);
        stage.removeEventListener('drop', onDrop);
      }
    });
  }

  // ---- Mount Audio Spectrum Visualizer (Media Tab) -----------------------------------------------------------------
  function mountAudioViz(obj) {
    const cv = document.getElementById('hs-audio-cv-' + obj.id);
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const audioEl = document.getElementById('hs-audio-el-' + obj.id);
    let analyser = null, freqBuf = null, audioCtx = null;
    if (audioEl) {
      audioEl.addEventListener('play', () => {
        try {
          if (!audioCtx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            audioCtx = new AC();
            const src = audioCtx.createMediaElementSource(audioEl);
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 128;
            src.connect(analyser);
            analyser.connect(audioCtx.destination);
            freqBuf = new Uint8Array(analyser.frequencyBinCount);
          } else if (audioCtx.state === 'suspended') audioCtx.resume();
        } catch (_) {}
      }, { once: true });
    }
    let alive = true, rafId = 0, t = 0;
    const draw = () => {
      rafId = 0;
      if (!alive || !document.body.contains(cv)) { stopInstance(obj.id); return; }
      if (document.hidden) return;
      const r = cv.getBoundingClientRect();
      const w = Math.max(180, Math.round(r.width)), h = Math.max(120, Math.round(r.height));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const isFlat = document.documentElement.dataset.coreTheme === 'graphite' || obj.theme === 'graphite';
      t += 0.04;
      ctx.clearRect(0, 0, w, h);
      const bars = 42;
      const bw = Math.max(3, (w - 24) / bars - 3);
      if (analyser && freqBuf) analyser.getByteFrequencyData(freqBuf);
      for (let i = 0; i < bars; i++) {
        const amp = (analyser && freqBuf && audioEl && !audioEl.paused)
          ? (freqBuf[i % freqBuf.length] / 255)
          : (0.14 + 0.32 * Math.abs(Math.sin(t * 1.4 + i * 0.28) * Math.cos(t * 0.6 - i * 0.14)));
        const bh = Math.max(4, amp * (h - 24));
        const x = 12 + i * (bw + 3);
        const y = h - 12 - bh;
        ctx.fillStyle = isFlat ? '#7aa7ee' : (i % 3 === 0 ? '#08b6e8' : (i % 3 === 1 ? '#e81c2e' : '#f26b9e'));
        ctx.fillRect(x, y, bw, bh);
      }
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        rafId = requestAnimationFrame(draw);
      }
    };
    rafId = requestAnimationFrame(draw);
    activeHandles.set(obj.id, {
      kind: 'audio',
      destroy() { alive = false; if (rafId) cancelAnimationFrame(rafId); try { if (audioCtx) audioCtx.close(); } catch (_) {} }
    });
  }

  // ---- Mount Live Interactive Canvas & Swarm Loop ------------------------------------------------------------------
  function mount(obj) {
    if (!obj || !obj.id) return;
    stopInstance(obj.id);
    syncFramelessClass(obj);
    const tab = resolveTab(obj);
    if (tab === 'cad' || tab === 'graph3d') { mountCad(obj); return; }
    if (tab === 'media' && obj.mediaKind === 'audio') { mountAudioViz(obj); return; }
    if (tab !== 'swarm') return;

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

    let dragMode = null, dragStart = null, draftAnn = null;
    function localXY(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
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
      if (!dragMode) { swarm.setPointer(x, y, lv.cx, lv.cy, lv.scale, true); return; }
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
          } else if (ann.kind === 'number') ann.to = np;
          else ann.pos = np;
          swarm.setAnnotations(live.annotations);
        }
      } else if (dragMode === 'place-ann' && draftAnn && dragStart) {
        const p1 = toNorm(x, y, dragStart.pin);
        if (Math.hypot(x - dragStart.x, y - dragStart.y) > 6) draftAnn.to = p1;
      }
    };

    const onUp = (e) => {
      if (!dragMode) return;
      e.stopPropagation();
      const live = getObj(obj.id) || obj;
      if (dragMode === 'orbit') {
        swarm.setDragging(false);
        if (dragStart && !dragStart.moved && live.selectedAnnId) { live.selectedAnnId = null; refreshBody(live.id); }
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
        saveWorld(); refreshBody(live.id);
      }
      dragMode = null; dragStart = null;
    };

    const onLeave = () => swarm.setPointer(0, 0, 0, 0, 0, false);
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
      if ((e.key === 'Delete' || e.key === 'Backspace') && live.selectedAnnId) deleteAnn(live.id, live.selectedAnnId);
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

    let rafId = 0, cullTimer = 0, alive = true, lastTs = 0, t = 0, fpsAcc = 0, fpsFrames = 0, lastTheme = '';
    const scheduleFrame = () => {
      if (!alive || document.hidden) return;
      if (!rafId) { lastTs = 0; rafId = requestAnimationFrame(frame); }
    };
    const onVis = () => {
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        if (cullTimer) { clearTimeout(cullTimer); cullTimer = 0; }
      } else scheduleFrame();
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
        if (!cullTimer) cullTimer = setTimeout(() => { cullTimer = 0; scheduleFrame(); }, 250);
        return;
      }
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000));
      lastTs = ts; t += dt;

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
      if (live.frameless) ctx.clearRect(0, 0, w, h);
      else { ctx.fillStyle = `rgb(${C.bg[0]},${C.bg[1]},${C.bg[2]})`; ctx.fillRect(0, 0, w, h); }

      if (!live.frameless) {
        ctx.strokeStyle = `rgba(${C.line[0]},${C.line[1]},${C.line[2]},${C.flat ? 0.1 : 0.11})`;
        ctx.lineWidth = 1;
        const hor = h * 0.77;
        ctx.beginPath();
        for (let i = 1; i <= 5; i += 1) { const yy = hor + (h - hor) * Math.pow(i / 5, 1.6); ctx.moveTo(0, yy); ctx.lineTo(w, yy); }
        for (let i = -8; i <= 8; i += 1) { ctx.moveTo(cx + i * 12, hor); ctx.lineTo(cx + i * w * 0.22, h); }
        ctx.stroke();
      }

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

      if (!C.flat && !live.frameless) {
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
        ballR, sprite: getSprite, wireframe: live.wireframe !== false,
        externalRenderer: gpuPass, annotations: annsToDraw, selectedAnnId: live.selectedAnnId || null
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
      if (!still || dragMode) rafId = requestAnimationFrame(frame);
    }

    if (!document.hidden) rafId = requestAnimationFrame(frame);

    activeHandles.set(obj.id, {
      kind: 'swarm',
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

  // ---- Media / Image / 3D File Loading Helpers --------------------------------------------------------------------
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
    obj.studioTab = 'swarm';
    obj.mode = 'image';
    obj.imageUrl = src;
    obj.mediaUrl = src;
    obj.mediaKind = 'image';
    obj.chat = Array.isArray(obj.chat) ? obj.chat : [];
    obj.chat.push({ role: 'ai', text: `Projected "${label || 'image'}" into a 3D particle hologram. Switch to 8K/25K GPU for maximum detail, or adjust Depth / Edges / True Color.` });
    saveWorld(); refreshBody(id);
  }

  function handleUploadedMediaFile(id, file) {
    const obj = getObj(id);
    if (!obj || !file) return;
    obj.studioTab = 'media';
    obj.mediaTitle = file.name || 'Media';
    if (/^video\//i.test(file.type)) {
      obj.mediaKind = 'video';
      obj.mediaUrl = URL.createObjectURL(file);
      saveWorld(); refreshBody(id);
    } else if (/^audio\//i.test(file.type)) {
      obj.mediaKind = 'audio';
      obj.mediaUrl = URL.createObjectURL(file);
      saveWorld(); refreshBody(id);
    } else if (/^image\//i.test(file.type)) {
      const reader = new FileReader();
      reader.onload = () => {
        obj.mediaKind = 'image';
        obj.mediaUrl = String(reader.result || '');
        obj.imageUrl = obj.mediaUrl;
        saveWorld(); refreshBody(id);
      };
      reader.readAsDataURL(file);
    }
  }

  function loadModelBuffer(id, name, data) {
    const obj = getObj(id);
    const E = window.AssimilisHoloEngine;
    if (!obj || !E || typeof E.parseModelFile !== 'function') return false;
    const mesh = E.parseModelFile(name, data);
    if (!mesh || !mesh.triCount) {
      obj.chat = Array.isArray(obj.chat) ? obj.chat : [];
      obj.chat.push({ role: 'ai', text: `Could not read 3D triangles from "${name || 'file'}". Supported: .OBJ, .STL (ASCII/Binary), and .GLB.` });
      refreshBody(id);
      return false;
    }
    meshCache.set(obj.id, mesh);
    obj.studioTab = 'swarm';
    obj.mode = 'mesh';
    obj.wireframe = true;
    if ((obj.particles || 1200) < 8000) obj.particles = 8000;
    obj.meshMeta = { name: mesh.name, triCount: mesh.triCount, edgeCount: mesh.edgeCount };
    obj.chat = Array.isArray(obj.chat) ? obj.chat : [];
    obj.chat.push({ role: 'ai', text: `Loaded 3D CAD model "${mesh.name}" (${mesh.triCount.toLocaleString()} tris, ${mesh.edgeCount.toLocaleString()} crease edges).` });
    saveWorld(); refreshBody(id);
    return true;
  }

  function loadModelFile(id, file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { loadModelBuffer(id, file.name || 'model.obj', reader.result); };
    if (/\.obj$/i.test(file.name || '')) reader.readAsText(file);
    else reader.readAsArrayBuffer(file);
  }

  // ---- Embedded AI CAD & Shape Chat --------------------------------------------------------------------------------
  function extractJsonBlock(raw) {
    const text = String(raw || '').trim();
    const fence = text.match(/```(?:json)?\s*\n?([\s\S]*?)```/i);
    const body = fence ? fence[1].trim() : text;
    try { return JSON.parse(body); } catch (_) {}
    const i0 = body.indexOf('{'), i1 = body.lastIndexOf('}');
    if (i0 >= 0 && i1 > i0) { try { return JSON.parse(body.slice(i0, i1 + 1)); } catch (_) {} }
    return null;
  }

  function applyParsedHolo(obj, parsed) {
    if (!obj || !parsed || typeof parsed !== 'object') return false;
    if (parsed.cadRecipe && Array.isArray(parsed.cadRecipe.parts)) {
      obj.studioTab = 'cad';
      obj.cadPreset = 'custom-cad';
      obj.cadRecipe = parsed.cadRecipe;
      const pv = {};
      (parsed.cadRecipe.params || []).forEach((pm) => { pv[pm.key] = pm.val; });
      obj.cadParams = pv;
      obj.cadSelectedPart = '';
      if (parsed.title) obj.title = String(parsed.title).slice(0, 48);
      return true;
    }
    if (parsed.chart2d && typeof parsed.chart2d === 'object') {
      obj.studioTab = 'chart2d';
      obj.chart2dKind = parsed.chart2d.kind || 'line';
      obj.chart2dTitle = parsed.chart2d.title || parsed.title || '2D CHART';
      obj.chart2dRaw = JSON.stringify(parsed.chart2d, null, 2);
      if (parsed.title) obj.title = String(parsed.title).slice(0, 48);
      return true;
    }
    if (parsed.studioTab) obj.studioTab = parsed.studioTab;
    if (parsed.cadPreset) {
      obj.cadPreset = parsed.cadPreset;
      obj.cadParams = Object.assign(defaultCadParams(parsed.cadPreset), parsed.cadParams || {});
      obj.cadRecipe = null;
    }
    const E = window.AssimilisHoloEngine;
    if (parsed.reaction || parsed.spec) {
      if (!parsed.studioTab) obj.studioTab = 'swarm';
      const r = E ? E.normalizeReaction(parsed) : { mode: parsed.reaction || 'custom' };
      obj.mode = r.mode;
      if (r.text) obj.text = r.text;
      if (r.data && r.data.length >= 2) obj.data = r.data;
      if (r.spec) obj.spec = r.spec;
      if (r.src) obj.imageUrl = r.src;
    }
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
      return 'Projected hologram into the main Assimilis Core center.';
    }
    if (/\b(?:frameless|float(?:ing)?\s+mode)\b/i.test(p)) {
      obj.frameless = !obj.frameless;
      syncFramelessClass(obj);
      return obj.frameless ? 'Enabled Frameless Floating 3D mode on Canvas.' : 'Restored framed Holo Studio card.';
    }
    const expM = p.match(/\bexplode\s*(\d+)?\s*%?/i);
    if (expM) {
      obj.cadExplode = Math.max(0, Math.min(1, (expM[1] ? Number(expM[1]) : 75) / 100));
      return `Set CAD Explode to ${Math.round(obj.cadExplode * 100)}%.`;
    }
    if (/^(?:assemble|collapse|unexplode)\b/i.test(p)) {
      obj.cadExplode = 0;
      return 'Assembled all CAD parts (Explode 0%).';
    }
    const sliceM = p.match(/\b(?:slice|cut|section)\s*(off|x|y|z)?\s*(-?\d+(?:\.\d+)?)?/i);
    if (sliceM) {
      const ax = (sliceM[1] || 'y').toLowerCase();
      obj.cadClipAxis = ax;
      if (sliceM[2] != null) obj.cadClipVal = Math.max(-1.2, Math.min(1.2, Number(sliceM[2]) / (Math.abs(Number(sliceM[2])) > 2 ? 100 : 1)));
      return ax === 'off' ? 'Turned Cross-Section Laser Slicer OFF.' : `Active ${ax.toUpperCase()}-axis Cross-Section at ${obj.cadClipVal.toFixed(2)}.`;
    }

    // CAD Presets instant switch
    const cadMap = [
      [/\b(?:bldc|electric\s+motor|stator|motor)\b/i, 'cad-motor', 'cad', 'BLDC Electric Motor CAD'],
      [/\b(?:jet|turbine|compressor|turbofan)\b/i, 'cad-turbine', 'cad', 'Axial Jet Turbine CAD'],
      [/\b(?:gearbox|planetary|epicyclic|transmission)\b/i, 'cad-gearbox', 'cad', 'Planetary Gearbox CAD'],
      [/\b(?:pcb|circuit\s*board|motherboard|heatsink|microcontroller)\b/i, 'cad-pcb', 'cad', 'Controller PCB CAD'],
      [/\b(?:cad\s+car|exploded\s+car|chassis|sports\s+car)\b/i, 'cad-car', 'cad', 'Exploded Sports Car CAD'],
      [/\b(?:3d\s+surface|surface\s+graph|z\s*=\s*f|terrain\s+graph)\b/i, 'cad-surface', 'graph3d', '3D Surface Graph z=f(x,y)'],
      [/\b(?:3d\s+bars?|bar\s+matrix|3d\s+histogram)\b/i, 'cad-bars3d', 'graph3d', '3D Bar Matrix Graph']
    ];
    for (const [re, pid, tab, label] of cadMap) {
      if (re.test(p)) {
        obj.studioTab = tab;
        obj.cadPreset = pid;
        obj.cadRecipe = null;
        obj.cadParams = defaultCadParams(pid);
        obj.cadSelectedPart = '';
        return `Loaded parametric ${label}. Drag live sliders, explode parts, or export .STL/.OBJ.`;
      }
    }

    // 2D Normal Chart command
    const nums = p.match(/-?\d+(?:\.\d+)?/g);
    if (/\b(2d|donut|pie|scatter|area)\b/i.test(p) && /\b(chart|graph|plot|bar|line|donut|pie|scatter|area)\b/i.test(p)) {
      obj.studioTab = 'chart2d';
      obj.chart2dKind = /\bbar/i.test(p) ? 'bar' : (/\barea/i.test(p) ? 'area' : (/\bscatter/i.test(p) ? 'scatter' : (/\bdonut/i.test(p) ? 'donut' : (/\bpie/i.test(p) ? 'pie' : 'line'))));
      if (nums && nums.length >= 2) {
        const vals = nums.map(Number).slice(0, 16);
        obj.chart2dRaw = 'Item,Value\n' + vals.map((v, i) => `P${i + 1},${v}`).join('\n');
      }
      return `Switched to crisp 2D ${obj.chart2dKind.toUpperCase()} Chart.`;
    }

    if (/^(?:clear|remove)\s+(?:all\s+)?(?:labels|annotations|callouts)/i.test(p)) {
      obj.annotations = []; obj.selectedAnnId = null;
      return 'Cleared all holographic annotations.';
    }
    const addNum = p.match(/^(?:add\s+)?(?:num(?:ber)?|badge|#)\s*(\d+)?\s*(.*)$/i);
    if (addNum) {
      const n = addNum[1] ? Number(addNum[1]) : nextNumber(obj);
      const lbl = (addNum[2] || ('PART ' + n)).trim().slice(0, 40);
      obj.annotations = obj.annotations || [];
      obj.annotations.push({ id: 'ann-' + Date.now().toString(36), kind: 'number', num: n, text: lbl, pos: [0.15, -0.08, 0.1], to: [0.55, -0.38, 0.1], pin3d: true, accent: 1 });
      return `Added schematic callout #${String(n).padStart(2, '0')} "${lbl}".`;
    }
    const addLbl = p.match(/^(?:add\s+)?(?:text|label)\s+(.+)$/i);
    if (addLbl) {
      const lbl = addLbl[1].trim().slice(0, 48);
      obj.annotations = obj.annotations || [];
      obj.annotations.push({ id: 'ann-' + Date.now().toString(36), kind: 'text', text: lbl, pos: [0, -0.42, 0.1], to: [0.35, -0.62, 0.1], pin3d: true, accent: 1 });
      return `Added holographic text label "${lbl}".`;
    }
    if (nums && nums.length >= 3 && /\b(chart|plot|graph|bar|bars|line|sales|trend|data|metrics)\b/i.test(p)) {
      const vals = nums.map(Number).slice(0, 14);
      obj.data = vals;
      obj.studioTab = 'chart2d';
      obj.chart2dKind = /\bbar/i.test(p) ? 'bar' : 'line';
      obj.chart2dRaw = 'Step,Value\n' + vals.map((v, i) => `T${i + 1},${v}`).join('\n');
      return `Plotted ${vals.length} values as a crisp 2D ${obj.chart2dKind.toUpperCase()} Chart (also available in 3D Graph tab).`;
    }
    const spell = p.match(/^(?:spell|write|show text|say)\s+["']?([^"']+)["']?$/i);
    if (spell) {
      obj.studioTab = 'swarm'; obj.mode = 'text';
      obj.text = spell[1].trim().toUpperCase().slice(0, 16);
      return `Morphed particles into text "${obj.text}".`;
    }
    const isSimple = p.split(/\s+/).length <= 5 && !/\bwith\b|\blabel\b|\bcustom\b|\bdesign\b/i.test(p);
    if (isSimple && E) {
      const words = low.replace(/[^a-z0-9\-?!\s]/g, '').split(/\s+/);
      for (const w of words) {
        const hit = E.MODELS_3D.includes(w) ? w : E.REACTION_ALIASES[w];
        if (hit && hit !== 'custom' && hit !== 'image') {
          obj.studioTab = 'swarm'; obj.mode = hit;
          return `Morphed into ${hit.toUpperCase()} hologram.`;
        }
      }
    }
    return null;
  }

  function proceduralFallbackSpec(prompt) {
    const subject = prompt.replace(/^(?:make|build|create|draw|show|engineer|design|morph(?:\s+into)?)\s+(?:a|an|the)?\s*(?:3d\s+)?/i, '').trim().slice(0, 24) || 'CUSTOM CAD';
    return {
      studioTab: 'cad',
      title: subject.toUpperCase(),
      reply: `Synthesized parametric CAD prototype "${subject}" (configure a model key in Settings for AI-engineered multi-part CAD recipes).`,
      cadRecipe: {
        name: subject.toUpperCase(),
        params: [
          { key: 'radius', label: 'Outer Radius', min: 0.4, max: 1.0, step: 0.05, val: 0.68 },
          { key: 'height', label: 'Core Height',  min: 0.3, max: 1.1, step: 0.05, val: 0.56 }
        ],
        parts: [
          { id: 'housing', name: 'OUTER SHELL',  spec: 'PARAMETRIC RING', role: 'c1', explode: [0, 0.45, 0], spin: [0, 0, 0], primitives: [{ op: 'ring', rOut: 0.72, rIn: 0.52, h: 0.46 }] },
          { id: 'core',    name: 'INNER ROTOR',  spec: '16T DRIVE CORE',  role: 'hot', explode: [0, 0, 0],   spin: [0, 0.9, 0], primitives: [{ op: 'gear', teeth: 16, rIn: 0.34, rOut: 0.44, h: 0.32, bore: 0.14 }] },
          { id: 'cap',     name: 'END FLANGE',   spec: 'CNC PLATE',       role: 'c2', explode: [0, -0.45, 0], spin: [0, 0, 0], primitives: [{ op: 'cylinder', rTop: 0.64, rBot: 0.64, h: 0.12, pos: [0, -0.28, 0] }] }
        ]
      }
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
      saveWorld(); refreshBody(id); scrollChatBottom(id);
      return;
    }

    obj.busy = true;
    saveWorld(); refreshBody(id); scrollChatBottom(id);
    try {
      const ctxMsg = `Active tab: ${resolveTab(obj)}, CAD preset: ${obj.cadPreset || 'none'}.\nUser request: ${prompt}`;
      const res = await fetch(apiBase() + 'api/world/models/complete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Hermes-CSRF-Token': csrfToken() },
        body: JSON.stringify({ model: 'auto', system: SHAPE_SYSTEM_PROMPT, messages: [{ role: 'user', content: ctxMsg }] })
      });
      const data = await res.json().catch(() => ({}));
      const parsed = (res.ok && data && data.ok !== false && data.text) ? extractJsonBlock(data.text) : null;
      if (parsed) {
        applyParsedHolo(obj, parsed);
        obj.chat.push({ role: 'ai', text: parsed.reply || `Engineered "${parsed.title || 'custom hologram'}".` });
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
      saveWorld(); refreshBody(id); scrollChatBottom(id);
    }
  }

  function scrollChatBottom(id) {
    setTimeout(() => {
      const el = document.getElementById('hs-chatlog-' + id);
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }

  // ---- Controls & Public API ---------------------------------------------------------------------------------------
  function setTab(id, tab) {
    const obj = getObj(id); if (!obj) return;
    obj.studioTab = tab;
    if (tab === 'graph3d' && obj.cadPreset !== 'cad-surface' && obj.cadPreset !== 'cad-bars3d') {
      obj.cadPreset = 'cad-surface';
      obj.cadParams = defaultCadParams('cad-surface');
      obj.cadRecipe = null;
    } else if (tab === 'cad' && (obj.cadPreset === 'cad-surface' || obj.cadPreset === 'cad-bars3d')) {
      obj.cadPreset = 'cad-motor';
      obj.cadParams = defaultCadParams('cad-motor');
    }
    if (tab === 'swarm' && obj.drawer === 'params') obj.drawer = 'chat';
    saveWorld(); refreshBody(id);
  }
  function setCadPreset(id, presetId) {
    const obj = getObj(id); if (!obj) return;
    obj.cadPreset = presetId;
    if (presetId !== 'custom-cad') {
      obj.cadParams = defaultCadParams(presetId);
    }
    obj.cadSelectedPart = '';
    saveWorld(); refreshBody(id);
  }
  function setCadParam(id, key, val) {
    const obj = getObj(id); if (!obj) return;
    obj.cadParams = Object.assign({}, obj.cadParams || {}, { [key]: val });
    const lbl = document.getElementById(`hs-pv-${id}-${key}`);
    if (lbl) lbl.textContent = String(val);
    const h = activeHandles.get(id);
    if (h && typeof h.rebuildAssembly === 'function') h.rebuildAssembly();
    saveWorld();
  }
  function resetCadParams(id) {
    const obj = getObj(id); if (!obj) return;
    obj.cadParams = defaultCadParams(obj.cadPreset || 'cad-motor');
    saveWorld(); refreshBody(id);
  }
  function setCadExplode(id, val) {
    const obj = getObj(id); if (!obj) return;
    obj.cadExplode = Math.max(0, Math.min(1, Number(val) || 0));
    const lbl = document.getElementById('hs-exv-' + id);
    if (lbl) lbl.textContent = Math.round(obj.cadExplode * 100) + '%';
    const h = activeHandles.get(id);
    if (h && typeof h.scheduleFrame === 'function') h.scheduleFrame();
    saveWorld();
  }
  function setCadClipAxis(id, axis) {
    const obj = getObj(id); if (!obj) return;
    obj.cadClipAxis = axis || 'off';
    saveWorld(); refreshBody(id);
  }
  function setCadClipVal(id, val) {
    const obj = getObj(id); if (!obj) return;
    obj.cadClipVal = Math.max(-1.4, Math.min(1.4, Number(val) || 0));
    const h = activeHandles.get(id);
    if (h && typeof h.scheduleFrame === 'function') h.scheduleFrame();
    saveWorld();
  }
  function selectCadPart(id, partId) {
    const obj = getObj(id); if (!obj) return;
    obj.cadSelectedPart = (obj.cadSelectedPart === partId) ? '' : (partId || '');
    saveWorld(); refreshBody(id);
  }
  function toggleCadFlag(id, flag) {
    const obj = getObj(id); if (!obj) return;
    obj[flag] = !(obj[flag] !== false && obj[flag] !== undefined ? obj[flag] : (flag === 'cadOnTwos' ? false : true));
    saveWorld(); refreshBody(id);
  }
  function toggleFrameless(id) {
    const obj = getObj(id); if (!obj) return;
    obj.frameless = !obj.frameless;
    syncFramelessClass(obj);
    saveWorld(); refreshBody(id);
  }
  function exportCad(id, fmt) {
    const obj = getObj(id); const C = window.AssimilisCAD;
    if (!obj || !C) return;
    const asm = buildCurrentAssembly(obj);
    const slug = (asm.name || 'assimilis-cad').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
    if (fmt === 'obj') downloadTextFile(slug + '.obj', C.exportOBJ(asm, obj.cadExplode || 0), 'text/plain;charset=utf-8');
    else downloadTextFile(slug + '.stl', C.exportSTL(asm, obj.cadExplode || 0), 'model/stl');
  }
  function saveCurrentToLibrary(id) {
    const obj = getObj(id); const C = window.AssimilisCAD;
    if (!obj || !C) return;
    const asm = buildCurrentAssembly(obj);
    C.saveToLibrary({
      name: (obj.title || asm.name || 'Saved CAD').slice(0, 32),
      cadPreset: obj.cadPreset || 'cad-motor',
      cadParams: Object.assign({}, obj.cadParams || {}),
      cadExplode: obj.cadExplode || 0,
      cadRecipe: obj.cadRecipe ? JSON.parse(JSON.stringify(obj.cadRecipe)) : null
    });
    refreshBody(id);
  }
  function loadFromLibrary(id, libId) {
    const obj = getObj(id); const C = window.AssimilisCAD;
    if (!obj || !C) return;
    const item = C.listLibrary().find((x) => x && x.id === libId);
    if (!item) return;
    obj.studioTab = 'cad';
    obj.cadPreset = item.cadPreset || 'cad-motor';
    obj.cadParams = Object.assign({}, item.cadParams || {});
    obj.cadExplode = item.cadExplode || 0;
    obj.cadRecipe = item.cadRecipe ? JSON.parse(JSON.stringify(item.cadRecipe)) : null;
    saveWorld(); refreshBody(id);
  }
  function deleteFromLibrary(id, libId) {
    const C = window.AssimilisCAD;
    if (C && C.deleteFromLibrary) C.deleteFromLibrary(libId);
    refreshBody(id);
  }

  // 2D Chart controls
  function set2DChartKind(id, kind) {
    const obj = getObj(id); if (!obj) return;
    obj.chart2dKind = kind;
    saveWorld(); refreshBody(id);
  }
  function set2DChartTitle(id, title) {
    const obj = getObj(id); if (!obj) return;
    obj.chart2dTitle = String(title || '').slice(0, 60);
    saveWorld(); refreshBody(id);
  }
  function apply2DChartRaw(id) {
    const obj = getObj(id);
    const ta = document.getElementById('hs-c2d-ta-' + id);
    if (!obj || !ta) return;
    obj.chart2dRaw = ta.value;
    saveWorld(); refreshBody(id);
  }
  function randomize2DChart(id) {
    const obj = getObj(id); if (!obj) return;
    const ms = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
    obj.chart2dRaw = 'Month,Actual,Target\n' + ms.map((m) => `${m},${18 + Math.floor(Math.random() * 78)},${24 + Math.floor(Math.random() * 68)}`).join('\n');
    saveWorld(); refreshBody(id);
  }
  function export2DSvg(id) {
    const wrap = document.getElementById('hs-chart2d-' + id);
    if (!wrap) return;
    downloadTextFile('assimilis-chart.svg', wrap.innerHTML, 'image/svg+xml;charset=utf-8');
  }

  // Code Playground controls
  function loadCodeTemplate(id, key) {
    const obj = getObj(id); if (!obj || !CODE_TEMPLATES[key]) return;
    obj.codeTpl = key;
    obj.codeSrc = CODE_TEMPLATES[key];
    saveWorld(); refreshBody(id);
  }
  function applyCodeSrc(id, nextCode) {
    const obj = getObj(id);
    if (!obj) return;
    if (typeof nextCode === 'string') {
      obj.codeSrc = nextCode;
      const ifr = document.getElementById('hs-code-frame-' + id);
      if (ifr) ifr.srcdoc = nextCode;
      else refreshBody(id);
      saveWorld();
      return;
    }
    const ta = document.getElementById('hs-code-ta-' + id);
    if (!ta) return;
    obj.codeSrc = ta.value;
    saveWorld(); refreshBody(id);
  }
  function exportCodeHtml(id) {
    const obj = getObj(id); if (!obj) return;
    downloadTextFile('assimilis-holo.html', obj.codeSrc || CODE_TEMPLATES.hud, 'text/html;charset=utf-8');
  }

  // Media controls
  function setMediaKind(id, kind) {
    const obj = getObj(id); if (!obj) return;
    obj.mediaKind = kind;
    saveWorld(); refreshBody(id);
  }
  function setMediaUrl(id, url) {
    const obj = getObj(id); if (!obj) return;
    const clean = String(url || '').trim();
    if (!isSafeMediaUrl(clean)) return;
    obj.mediaUrl = clean;
    if (/\.(?:mp3|wav|ogg|m4a|flac)(?:\?|$)/i.test(clean)) obj.mediaKind = 'audio';
    else if (/\.(?:mp4|webm|mov)(?:\?|$)|youtube\.com|youtu\.be|vimeo\.com/i.test(clean)) obj.mediaKind = 'video';
    else obj.mediaKind = 'image';
    saveWorld(); refreshBody(id);
  }
  function uploadMediaFile(id, input) {
    const f = input && input.files && input.files[0];
    if (f) handleUploadedMediaFile(id, f);
  }
  function mediaTo3D(id) {
    const obj = getObj(id); if (!obj || !obj.mediaUrl) return;
    applyImageSrc(id, obj.mediaUrl, obj.mediaTitle || 'Media Image');
  }

  // Pull data from any Canvas object wired into this Holo Studio
  function pullWiredData(id) {
    const obj = getObj(id);
    if (!obj || !window.AssimilisWorld) return false;
    try {
      const raw = typeof window.AssimilisWorld.getIncomingWireText === 'function'
        ? window.AssimilisWorld.getIncomingWireText(id)
        : '';
      if (raw && raw.trim()) return receivePayload(obj, raw);
    } catch (_) {}
    return false;
  }

  // Existing Swarm & shared controls (100% preserved)
  function setMode(id, mode) { const obj = getObj(id); if (!obj) return; obj.studioTab = 'swarm'; obj.mode = mode; saveWorld(); refreshBody(id); }
  function setTool(id, tool) { const obj = getObj(id); if (!obj) return; obj.tool = tool; saveWorld(); refreshBody(id); }
  function setShapeKind(id, kind) { const obj = getObj(id); if (!obj) return; obj.shapeKind = kind; saveWorld(); }
  function setTheme(id, theme) { const obj = getObj(id); if (!obj) return; obj.theme = theme; saveWorld(); refreshBody(id); }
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
  function setDrawer(id, drawer) { const obj = getObj(id); if (!obj) return; obj.drawer = drawer; saveWorld(); refreshBody(id); }
  function setParticleText(id, val) {
    const obj = getObj(id); if (!obj) return;
    obj.text = String(val || 'HI').toUpperCase().slice(0, 16);
    const h = activeHandles.get(id);
    if (h && h.syncSwarmFromObj) h.syncSwarmFromObj(true);
    saveWorld();
  }
  function setChartData(id, raw) {
    const obj = getObj(id); if (!obj) return;
    const nums = String(raw || '').split(/[\s,;]+/).map(Number).filter(Number.isFinite).slice(0, 16);
    if (nums.length >= 2) {
      obj.data = nums;
      const h = activeHandles.get(id);
      if (h && h.syncSwarmFromObj) h.syncSwarmFromObj(true);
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
  function uploadImage(id, input) { const f = input && input.files && input.files[0]; if (f) loadImageFile(id, f); }
  function uploadModel(id, input) { const f = input && input.files && input.files[0]; if (f) loadModelFile(id, f); }
  function loadImageUrl(id, url) {
    const clean = String(url || '').trim();
    if (/^(?:https?:\/\/|data:image\/|\/)/i.test(clean)) applyImageSrc(id, clean, clean.slice(0, 32));
  }
  function selectAnn(id, annId) { const obj = getObj(id); if (!obj) return; obj.selectedAnnId = annId; refreshBody(id); }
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
    obj.annotations = []; obj.selectedAnnId = null;
    saveWorld(); refreshBody(id);
  }
  function applySpecText(id) {
    const obj = getObj(id);
    const ta = document.getElementById('hs-spec-' + id);
    if (!obj || !ta) return;
    const parsed = extractJsonBlock(ta.value);
    if (parsed) { applyParsedHolo(obj, parsed); saveWorld(); refreshBody(id); }
  }
  function saveSlot(id) {
    const obj = getObj(id); if (!obj) return;
    obj.slots = Array.isArray(obj.slots) ? obj.slots : [];
    const tab = resolveTab(obj);
    obj.slots.push({
      id: 'slot-' + Date.now().toString(36),
      name: `${(tab === 'cad' ? (obj.cadPreset || 'CAD') : tab).toUpperCase()} #${obj.slots.length + 1}`,
      studioTab: tab,
      cadPreset: obj.cadPreset,
      cadParams: Object.assign({}, obj.cadParams || {}),
      cadExplode: obj.cadExplode || 0,
      cadRecipe: obj.cadRecipe ? JSON.parse(JSON.stringify(obj.cadRecipe)) : null,
      chart2dKind: obj.chart2dKind,
      chart2dTitle: obj.chart2dTitle,
      chart2dRaw: obj.chart2dRaw,
      codeSrc: obj.codeSrc,
      mediaKind: obj.mediaKind,
      mediaUrl: obj.mediaUrl,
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
    obj.studioTab = s.studioTab || (s.cadPreset ? 'cad' : 'swarm');
    if (s.cadPreset) { obj.cadPreset = s.cadPreset; obj.cadParams = Object.assign(defaultCadParams(s.cadPreset), s.cadParams || {}); }
    if (typeof s.cadExplode === 'number') obj.cadExplode = s.cadExplode;
    obj.cadRecipe = s.cadRecipe ? JSON.parse(JSON.stringify(s.cadRecipe)) : null;
    if (s.chart2dKind) obj.chart2dKind = s.chart2dKind;
    if (s.chart2dTitle) obj.chart2dTitle = s.chart2dTitle;
    if (s.chart2dRaw) obj.chart2dRaw = s.chart2dRaw;
    if (s.codeSrc) obj.codeSrc = s.codeSrc;
    if (s.mediaKind) obj.mediaKind = s.mediaKind;
    if (s.mediaUrl) obj.mediaUrl = s.mediaUrl;
    if (s.mode) obj.mode = s.mode;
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
    if (window.AssimilisWorld && typeof window.AssimilisWorld.coreReact === 'function') window.AssimilisWorld.coreReact(payload);
    if (window.AssimilisHolo && typeof window.AssimilisHolo.send === 'function') window.AssimilisHolo.send({ action: 'core_react', ...payload }).catch(() => {});
    return true;
  }
  function receivePayload(obj, raw) {
    if (!obj || !raw) return false;
    const s = String(raw).trim();
    if (!s) return false;
    if (/^(?:https?:\/\/\S+|data:(?:image|audio|video)\/)/i.test(s)) {
      obj.studioTab = 'media';
      setMediaUrl(obj.id, s);
      return true;
    }
    const parsed = extractJsonBlock(s);
    if (parsed) {
      applyParsedHolo(obj, parsed);
      saveWorld(); refreshBody(obj.id); return true;
    }
    // CSV or Markdown table → crisp 2D Chart (and populates 3D Bars data!)
    if ((s.includes(',') || s.includes('|')) && s.includes('\n')) {
      const C = window.AssimilisCAD;
      const tbl = C && C.parseTableOrData ? C.parseTableOrData(s) : null;
      if (tbl && tbl.series && tbl.series.length) {
        obj.studioTab = 'chart2d';
        obj.chart2dRaw = s;
        if (tbl.series[0].values && tbl.series[0].values.length >= 2) obj.data = tbl.series[0].values.slice(0, 16);
        saveWorld(); refreshBody(obj.id); return true;
      }
    }
    const instant = tryInstantLocalCommand(obj, s);
    if (instant) {
      obj.chat = (obj.chat || []).concat([{ role: 'ai', text: instant }]);
      saveWorld(); refreshBody(obj.id); return true;
    }
    obj.studioTab = 'swarm'; obj.mode = 'text'; obj.text = s.toUpperCase().slice(0, 16);
    saveWorld(); refreshBody(obj.id); return true;
  }
  // ---- JARVIS × Agentsar Right-Click Holographic Inspector Popup (Open-Space 3D Controls) --------------------------
  let ctxPopObjId = null;
  let ctxPopPos = { x: 240, y: 140 };

  function closeContextInspector() {
    ctxPopObjId = null;
    const el = document.getElementById('hsCtxPopover');
    if (el) el.remove();
  }

  function refreshOpenInspector(id) {
    if (ctxPopObjId && ctxPopObjId === id && document.getElementById('hsCtxPopover')) {
      openContextInspector(id, ctxPopPos.x, ctxPopPos.y, true);
    }
  }

  const _origRefreshBody = refreshBody;
  refreshBody = function (id) {
    _origRefreshBody(id);
    refreshOpenInspector(id);
  };

  function runCtxPrompt(id) {
    const obj = getObj(id);
    const inp = document.getElementById('hs-ctx-prompt');
    if (!obj || !inp) return;
    const prompt = inp.value.trim();
    if (!prompt) return;
    inp.value = '';
    const instant = tryInstantLocalCommand(obj, prompt);
    if (instant) {
      obj.chat = (obj.chat || []).concat([{ role: 'user', text: prompt }, { role: 'ai', text: instant }]);
      saveWorld();
      refreshBody(id);
      return;
    }
    // Delegate to full AI CAD generator
    const chatInp = document.getElementById('hs-chatinput-' + id);
    if (chatInp) { chatInp.value = prompt; sendChat(id); }
    else {
      const fb = proceduralFallbackSpec(prompt);
      applyParsedHolo(obj, fb);
      obj.chat = (obj.chat || []).concat([{ role: 'user', text: prompt }, { role: 'ai', text: fb.reply }]);
      saveWorld();
      refreshBody(id);
    }
  }

  function openContextInspector(id, clientX, clientY, keepPos) {
    const obj = getObj(id);
    if (!obj) return;
    ctxPopObjId = id;
    if (!keepPos) {
      ctxPopPos = {
        x: Math.max(12, Math.min(window.innerWidth - 336, Number(clientX) || 240)),
        y: Math.max(60, Math.min(window.innerHeight - 460, Number(clientY) || 140))
      };
    }

    let pop = document.getElementById('hsCtxPopover');
    if (!pop) {
      pop = document.createElement('aside');
      pop.id = 'hsCtxPopover';
      pop.className = 'hs-ctx-pop';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', '3D Object Inspector');
      document.body.appendChild(pop);
      const onOutside = (e) => {
        if (!document.getElementById('hsCtxPopover')) {
          document.removeEventListener('pointerdown', onOutside, true);
          return;
        }
        if (!pop.contains(e.target)) closeContextInspector();
      };
      const onEsc = (e) => {
        if (e.key === 'Escape') {
          closeContextInspector();
          document.removeEventListener('keydown', onEsc);
        }
      };
      setTimeout(() => {
        document.addEventListener('pointerdown', onOutside, true);
        document.addEventListener('keydown', onEsc);
      }, 20);
    }

    const idJs = jsStr(obj.id);
    const tab = resolveTab(obj);
    const isCad = tab === 'cad' || tab === 'graph3d';
    const asm = isCad ? buildCurrentAssembly(obj) : null;
    const tris = asm ? (asm.parts || []).reduce((a, p) => a + ((p.mesh && (p.mesh.tris || p.mesh.F)) ? (p.mesh.tris || p.mesh.F).length : 0), 0) : 0;
    const edges = asm ? (asm.parts || []).reduce((a, p) => a + ((p.mesh && (p.mesh.edges || p.mesh.E)) ? (p.mesh.edges || p.mesh.E).length : 0), 0) : 0;
    const zv = Math.round(Number(obj.zDepth) || 0);
    const explodePct = Math.round((obj.cadExplode || 0) * 100);
    const clipAxis = obj.cadClipAxis || 'off';
    const clipVal = typeof obj.cadClipVal === 'number' ? obj.cadClipVal : 0.15;

    const presets = tab === 'graph3d'
      ? [['cad-surface', '3D Surface z=f(x,y)'], ['cad-bars3d', '3D Bar Matrix']]
      : [['cad-motor', 'BLDC Motor'], ['cad-turbine', 'Jet Turbine'], ['cad-gearbox', 'Planetary Gearbox'], ['cad-car', 'Sports Car'], ['cad-pcb', 'Controller PCB']]
          .concat(obj.cadRecipe ? [['custom-cad', 'AI: ' + (obj.cadRecipe.name || 'Custom')]] : []);
    const curPreset = (obj.cadRecipe && obj.cadPreset === 'custom-cad') ? 'custom-cad' : ((asm && asm.id) || 'cad-motor');

    const slidersHtml = (asm && asm.params && asm.params.length)
      ? `<div class="hs-ctx-sec"><div class="hs-ctx-k">Live Parameters</div>${asm.params.map((pm) => {
          const val = (obj.cadParams && obj.cadParams[pm.key] != null) ? Number(obj.cadParams[pm.key]) : Number(pm.val);
          return `<label class="hs-param-row"><span class="hs-param-head"><span>${esc(pm.label)}</span><span class="hs-param-val" id="hs-ctx-pv-${esc(pm.key)}">${val}</span></span>
            <input type="range" min="${pm.min}" max="${pm.max}" step="${pm.step}" value="${val}"
              oninput="const s=document.getElementById('hs-ctx-pv-${jsStr(pm.key)}');if(s)s.textContent=this.value;AssimilisHoloStudio.setCadParam('${idJs}','${jsStr(pm.key)}',Number(this.value))"></label>`;
        }).join('')}</div>` : '';

    const partsHtml = (asm && asm.parts && asm.parts.length)
      ? `<div class="hs-ctx-sec"><div class="hs-ctx-k"><span>Part Tree (${asm.parts.length})</span>${obj.cadSelectedPart ? `<button type="button" class="hs-btn" onclick="AssimilisHoloStudio.selectCadPart('${idJs}','')">All</button>` : ''}</div>
          <div class="hs-part-list">${asm.parts.map((pt, idx) => `
            <button type="button" class="hs-part-item${obj.cadSelectedPart === pt.id ? ' on' : ''}" onclick="AssimilisHoloStudio.selectCadPart('${idJs}','${jsStr(pt.id)}')">
              <span><strong>${String(idx + 1).padStart(2, '0')}</strong> ${esc(pt.name)}</span>
              <span class="hs-part-spec">${esc(pt.spec || '')}</span>
            </button>`).join('')}</div></div>` : '';

    const cadSection = isCad ? `
      <div class="hs-ctx-sec">
        <div class="hs-ctx-k"><span>Assembly / Model</span><span>${tris.toLocaleString()} tris · ${edges.toLocaleString()} edges</span></div>
        <select class="hs-select" style="width:100%" onchange="AssimilisHoloStudio.setCadPreset('${idJs}',this.value)">
          ${presets.map(([k, lbl]) => `<option value="${esc(k)}"${curPreset === k ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}
        </select>
        <label class="hs-param-row" style="margin-top:4px">
          <span class="hs-param-head"><span>Explode Assembly</span><span class="hs-param-val" id="hs-ctx-exv">${explodePct}%</span></span>
          <input type="range" min="0" max="100" value="${explodePct}" oninput="const e=document.getElementById('hs-ctx-exv');if(e)e.textContent=this.value+'%';AssimilisHoloStudio.setCadExplode('${idJs}',this.value/100)">
        </label>
        <div class="hs-ctx-row" style="margin-top:4px">
          <span style="font-size:10px;opacity:.72;min-width:42px">Slice:</span>
          ${['off', 'x', 'y', 'z'].map((ax) => `<button type="button" class="hs-btn${clipAxis === ax ? ' on' : ''}" style="flex:1" onclick="AssimilisHoloStudio.setCadClipAxis('${idJs}','${ax}')">${ax.toUpperCase()}</button>`).join('')}
        </div>
        ${clipAxis !== 'off' ? `<input type="range" min="-120" max="120" value="${Math.round(clipVal * 100)}" style="width:100%;accent-color:var(--hs-c1);margin-top:3px" oninput="AssimilisHoloStudio.setCadClipVal('${idJs}',this.value/100)">` : ''}
      </div>
      ${slidersHtml}
      ${partsHtml}
      <div class="hs-ctx-sec">
        <div class="hs-ctx-k">Display &amp; Export</div>
        <div class="hs-ctx-row">
          <button type="button" class="hs-btn${obj.cadShowSolid !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowSolid')">Glass</button>
          <button type="button" class="hs-btn${obj.cadShowWire !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowWire')">Wire</button>
          <button type="button" class="hs-btn${obj.cadShowCallouts !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadShowCallouts')">Labels</button>
          <button type="button" class="hs-btn${obj.autoSpin !== false ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleField('${idJs}','autoSpin')">Spin</button>
          <button type="button" class="hs-btn${obj.cadOnTwos ? ' on' : ''}" onclick="AssimilisHoloStudio.toggleCadFlag('${idJs}','cadOnTwos')">${obj.cadOnTwos ? '12fps' : '60fps'}</button>
        </div>
        <div class="hs-ctx-row" style="margin-top:4px">
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.exportCad('${idJs}','stl')">Export .STL</button>
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.exportCad('${idJs}','obj')">Export .OBJ</button>
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.projectToCore('${idJs}')">→ Core</button>
        </div>
      </div>` : '';

    pop.style.left = ctxPopPos.x + 'px';
    pop.style.top = ctxPopPos.y + 'px';
    pop.innerHTML = `
      <div class="hs-ctx-head">
        <div>
          <div class="hs-ctx-title">${esc((asm ? asm.name : obj.title || '3D Object').slice(0, 30))}</div>
          <div class="hs-ctx-sub">${esc(tab.toUpperCase())} · DEPTH ${zv === 0 ? '0z' : (zv > 0 ? '+' + zv + 'z' : zv + 'z')}</div>
        </div>
        <div style="display:flex;gap:3px;align-items:center">
          <button type="button" class="hs-btn" onclick="AssimilisWorld.nudgeObjectZ('${idJs}',-40);AssimilisHoloStudio.openContextInspector('${idJs}',0,0,true)" title="Push back in 3D space">Z-</button>
          <button type="button" class="hs-btn" onclick="AssimilisWorld.nudgeObjectZ('${idJs}',40);AssimilisHoloStudio.openContextInspector('${idJs}',0,0,true)" title="Pull forward in 3D space">Z+</button>
          <button type="button" class="hs-btn" onclick="AssimilisHoloStudio.closeContextInspector()" aria-label="Close">×</button>
        </div>
      </div>
      <div class="hs-ctx-body">
        <div class="hs-ctx-sec">
          <div class="hs-ctx-k">Workspace Mode</div>
          <div class="hs-ctx-row">
            ${[['cad', 'CAD 3D'], ['graph3d', '3D Graph'], ['chart2d', '2D Chart'], ['code', 'Code'], ['media', 'Media'], ['swarm', 'Swarm']].map(([k, l]) =>
              `<button type="button" class="hs-btn${tab === k ? ' on' : ''}" onclick="AssimilisHoloStudio.setTab('${idJs}','${k}')">${l}</button>`).join('')}
          </div>
        </div>
        ${cadSection}
        <div class="hs-ctx-sec">
          <div class="hs-ctx-k">AI Command (CAD / Explode / Slice / Chart)</div>
          <form style="display:flex;gap:4px" onsubmit="event.preventDefault();AssimilisHoloStudio.runCtxPrompt('${idJs}')">
            <input class="hs-input" id="hs-ctx-prompt" style="flex:1" placeholder="e.g. gearbox, explode 70%, 2d bar 12 45 88…">
            <button type="submit" class="hs-btn on">Go</button>
          </form>
        </div>
        <div class="hs-ctx-row" style="padding-top:4px;border-top:1px solid rgba(255,255,255,.09)">
          <button type="button" class="hs-btn" style="flex:1" onclick="AssimilisHoloStudio.toggleFrameless('${idJs}')">${obj.frameless ? 'Open Workbench' : 'Float Open-Air'}</button>
          <button type="button" class="hs-btn" onclick="AssimilisWorld.renameObject('${idJs}');AssimilisHoloStudio.closeContextInspector()">Rename</button>
          <button type="button" class="hs-btn danger" onclick="AssimilisHoloStudio.closeContextInspector();AssimilisWorld.deleteObject('${idJs}')">Delete</button>
        </div>
      </div>`;
  }

  function outputText(obj) { return obj ? currentSpecJson(obj) : ''; }

  window.AssimilisHoloStudio = {
    defaultData, buildBodyHtml, mount, stopInstance,
    // Open-space Right-Click Holographic Inspector
    openContextInspector, closeContextInspector, runCtxPrompt,
    // Unified CAD / 3D Graph / 2D Chart / Code / Media / Frameless controls
    setTab, setCadPreset, setCadParam, resetCadParams, setCadExplode, setCadClipAxis, setCadClipVal,
    selectCadPart, toggleCadFlag, toggleFrameless, exportCad,
    saveCurrentToLibrary, loadFromLibrary, deleteFromLibrary,
    set2DChartKind, set2DChartTitle, apply2DChartRaw, randomize2DChart, export2DSvg,
    loadCodeTemplate, applyCodeSrc, exportCodeHtml,
    setMediaKind, setMediaUrl, uploadMediaFile, mediaTo3D, pullWiredData,
    // Legacy & Swarm controls (100% preserved)
    setMode, setTool, setShapeKind, setTheme, setParticles, toggleField, setDrawer,
    setParticleText, setChartData, shuffleChart, setImageOpt, uploadImage, uploadModel, loadModelBuffer, loadImageUrl,
    selectAnn, editAnn, deleteAnn, clearAnns, applySpecText,
    saveSlot, loadSlot, deleteSlot, projectToCore, sendChat,
    receivePayload, outputText, extractJsonBlock, proceduralFallbackSpec
  };
})();
