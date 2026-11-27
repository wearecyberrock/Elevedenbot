/* ==========================================================================
   Assimilis 3D World — Unified Shared 3D CAD Hologram Space & Left Inspector
   Owner vision (2026-11-26):
     - THE ENTIRE CANVAS IS ONE SHARED 3D WEBGL2 HOLOGRAM SPACE (no card box
       wrapping 3D CAD models, 3D graphs, or 2D holographic charts).
     - Multiple raw 3D CAD assemblies & 3D graphs share ONE 3D orbit camera
       and ONE depth buffer so users can move objects along (X, Y, Z) and
       stack parts directly on top of each other.
     - Interactive 3D (X, Y, Z) arrow transform gizmo (Red X, Green Y, Blue Z)
       on the selected hologram for direct 3D positioning.
     - Right-clicking any raw hologram opens its full telemetry, Part Tree,
       (X, Y, Z) transform, Explode 0-100%, Laser Cross-Section X/Y/Z, live
       parametric sliders, and .STL/.OBJ export in the LEFT Hologram Panel.
     - Chat-first spawning: typing in the bottom prompt bar spawns raw 3D CAD
       models, stacked parts, or 2D holographic charts directly into the space.
     - ZERO idle moving background clutter: renders on demand (0% idle GPU).
     - Quiet flat architectural shading in Graphite mode (AGENTS.md).
   ========================================================================== */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.Assimilis3DWorld) return;

  const THEME_COLORS = {
    violet:   { c1: [8, 182, 232],   c2: [199, 125, 255], hot: [232, 28, 46],   wire: [92, 229, 245],  flat: false },
    cyan:     { c1: [8, 182, 232],   c2: [92, 229, 245],  hot: [232, 28, 46],   wire: [185, 246, 255], flat: false },
    amber:    { c1: [255, 179, 71],  c2: [242, 107, 158], hot: [255, 244, 214], wire: [255, 210, 130], flat: false },
    graphite: { c1: [122, 167, 238], c2: [141, 145, 153], hot: [235, 238, 244], wire: [176, 183, 196], flat: true  }
  };

  function getThemeColors() {
    const k = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.coreTheme) || 'violet';
    return THEME_COLORS[k] || THEME_COLORS.violet;
  }

  // ---- WebGL2 Shaders (Multi-Object World Transform + Fresnel + Laser Slice) ----
  const WORLD_FACE_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNorm;
  uniform mat4 uViewProj;
  uniform vec3 uObjPos;
  uniform vec3 uObjRot;
  uniform float uObjScale;
  uniform vec3 uPartOffset;
  out vec3 vNormal;
  out vec3 vLocalPos;
  out vec3 vWorldPos;

  mat3 eulerMat(vec3 r) {
    float cx = cos(r.x), sx = sin(r.x);
    float cy = cos(r.y), sy = sin(r.y);
    float cz = cos(r.z), sz = sin(r.z);
    mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cx, -sx, 0.0, sx, cx);
    mat3 ry = mat3(cy, 0.0, sy, 0.0, 1.0, 0.0, -sy, 0.0, cy);
    mat3 rz = mat3(cz, -sz, 0.0, sz, cz, 0.0, 0.0, 0.0, 1.0);
    return rz * ry * rx;
  }

  void main() {
    vec3 lp = aPos + uPartOffset;
    vLocalPos = lp;
    mat3 R = eulerMat(uObjRot);
    vec3 wp = R * (lp * uObjScale) + uObjPos;
    vWorldPos = wp;
    vNormal = normalize(R * aNorm);
    gl_Position = uViewProj * vec4(wp, 1.0);
  }`;

  const WORLD_FACE_FS = `#version 300 es
  precision highp float;
  in vec3 vNormal;
  in vec3 vLocalPos;
  in vec3 vWorldPos;
  uniform vec3 uCamPos;
  uniform vec3 uColor;
  uniform vec3 uHot;
  uniform float uFlat;
  uniform float uHighlight;
  uniform float uDim;
  uniform float uAlpha;
  uniform int uClipAxis;
  uniform float uClipVal;
  uniform float uClipOn;
  out vec4 outColor;

  void main() {
    float coord = (uClipAxis == 0) ? vLocalPos.x : ((uClipAxis == 2) ? vLocalPos.z : vLocalPos.y);
    if (uClipOn > 0.5 && coord > uClipVal) discard;

    vec3 n = normalize(vNormal);
    vec3 v = normalize(uCamPos - vWorldPos);
    float ndv = abs(dot(n, v));
    float fresnel = pow(1.0 - ndv, 2.15);
    vec3 lightDir = normalize(vec3(0.42, 0.78, 0.55));
    float diff = max(0.0, abs(dot(n, lightDir)));

    float sliceEdge = (uClipOn > 0.5) ? smoothstep(0.08, 0.0, abs(coord - uClipVal)) : 0.0;

    if (uFlat > 0.5) {
      vec3 base = mix(uColor * 0.55, uColor * 1.05, 0.35 + diff * 0.65);
      base = mix(base, uHot, uHighlight * 0.45 + sliceEdge * 0.6);
      outColor = vec4(base * uDim, (0.78 + uHighlight * 0.14) * uAlpha * uDim);
      return;
    }

    // Iron Man / JARVIS holographic Fresnel glass + subtle scanline sheen
    float scan = 0.94 + 0.06 * sin(vWorldPos.y * 28.0);
    vec3 col = uColor * (0.28 + diff * 0.44 + fresnel * 0.85) * scan;
    col = mix(col, uHot, fresnel * 0.28 + uHighlight * 0.45 + sliceEdge * 0.85);
    float a = (0.14 + fresnel * 0.44 + uHighlight * 0.16 + sliceEdge * 0.55) * uAlpha * uDim;
    outColor = vec4(col * uDim, clamp(a, 0.03, 0.92));
  }`;

  const WORLD_EDGE_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  uniform mat4 uViewProj;
  uniform vec3 uObjPos;
  uniform vec3 uObjRot;
  uniform float uObjScale;
  uniform vec3 uPartOffset;
  out vec3 vLocalPos;

  mat3 eulerMat(vec3 r) {
    float cx = cos(r.x), sx = sin(r.x);
    float cy = cos(r.y), sy = sin(r.y);
    float cz = cos(r.z), sz = sin(r.z);
    mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cx, -sx, 0.0, sx, cx);
    mat3 ry = mat3(cy, 0.0, sy, 0.0, 1.0, 0.0, -sy, 0.0, cy);
    mat3 rz = mat3(cz, -sz, 0.0, sz, cz, 0.0, 0.0, 0.0, 1.0);
    return rz * ry * rx;
  }

  void main() {
    vec3 lp = aPos + uPartOffset;
    vLocalPos = lp;
    mat3 R = eulerMat(uObjRot);
    vec3 wp = R * (lp * uObjScale) + uObjPos;
    gl_Position = uViewProj * vec4(wp, 1.0);
    gl_Position.z -= 0.0004;
  }`;

  const WORLD_EDGE_FS = `#version 300 es
  precision highp float;
  in vec3 vLocalPos;
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform float uDim;
  uniform int uClipAxis;
  uniform float uClipVal;
  uniform float uClipOn;
  out vec4 outColor;

  void main() {
    float coord = (uClipAxis == 0) ? vLocalPos.x : ((uClipAxis == 2) ? vLocalPos.z : vLocalPos.y);
    if (uClipOn > 0.5 && coord > uClipVal) discard;
    outColor = vec4(uColor * uDim, uAlpha * uDim);
  }`;

  // ---- Lightweight 4x4 Matrix Math ----
  function mat4Perspective(fovy, aspect, near, far) {
    const f = 1.0 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, (2 * far * near) * nf, 0
    ]);
  }

  function mat4LookAt(eye, center, up) {
    let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1
    ]);
  }

  function mat4Mul(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  function projectPoint(vpMat, p, w, h) {
    const x = vpMat[0] * p[0] + vpMat[4] * p[1] + vpMat[8] * p[2] + vpMat[12];
    const y = vpMat[1] * p[0] + vpMat[5] * p[1] + vpMat[9] * p[2] + vpMat[13];
    const z = vpMat[2] * p[0] + vpMat[6] * p[1] + vpMat[10] * p[2] + vpMat[14];
    const cw = vpMat[3] * p[0] + vpMat[7] * p[1] + vpMat[11] * p[2] + vpMat[15];
    if (cw <= 0.001) return null;
    const ndcX = x / cw, ndcY = y / cw, ndcZ = z / cw;
    return {
      x: (ndcX * 0.5 + 0.5) * w,
      y: (0.5 - ndcY * 0.5) * h,
      z: ndcZ,
      w: cw
    };
  }

  function distPointToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-4) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      try { console.warn('[Assimilis3DWorld] shader error:', gl.getShaderInfoLog(s)); } catch (_) {}
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function linkProg(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      gl.deleteProgram(p);
      return null;
    }
    return p;
  }

  // ---- Scene State ----
  const state3d = {
    items: [],
    selectedId: '',
    hoverId: '',
    hoverAxis: '',
    cam: { yaw: 0.52, pitch: 0.34, dist: 7.4, target: [0, 0.35, 0] },
    canvasId: 'default'
  };

  let vpEl = null;
  let glCanvas = null;
  let ovCanvas = null;
  let chartsLayer = null;
  let gl = null;
  let ovCtx = null;
  let faceProg = null;
  let edgeProg = null;
  let fLoc = null;
  let eLoc = null;
  let width = 1, height = 1, dpr = 1;
  let lastViewProj = null;
  let lastCamPos = [0, 2, 7];
  let renderQueued = false;

  // Cache of compiled assemblies & WebGL VBOs per item id
  const meshCache = new Map(); // id -> { key, assembly, buffers: [{part, fVao, fVbo, fCount, eVao, eVbo, eCount}], radius }

  function storageKey(cid) {
    return 'assimilis_3d_scene_v1_' + String(cid || state3d.canvasId || 'default');
  }

  function saveScene() {
    try {
      const payload = {
        items: state3d.items.map((it) => ({
          id: it.id, kind: it.kind, title: it.title,
          cadPreset: it.cadPreset, cadParams: it.cadParams || {},
          cadRecipe: it.cadRecipe || null, chart2d: it.chart2d || null,
          pos: it.pos, rot: it.rot, scale: it.scale, explode: it.explode,
          clipEnabled: !!it.clipEnabled, clipAxis: it.clipAxis || 'y', clipVal: it.clipVal || 0,
          showSolid: it.showSolid !== false, showWire: it.showWire !== false,
          selectedPartId: it.selectedPartId || '', visible: it.visible !== false
        })),
        selectedId: state3d.selectedId,
        cam: state3d.cam
      };
      localStorage.setItem(storageKey(), JSON.stringify(payload));
    } catch (_) {}
  }

  function loadScene(canvasId) {
    if (canvasId) state3d.canvasId = String(canvasId);
    freeAllBuffers();
    state3d.items = [];
    state3d.selectedId = '';
    try {
      const raw = localStorage.getItem(storageKey());
      if (raw) {
        const data = JSON.parse(raw);
        if (Array.isArray(data.items)) {
          state3d.items = data.items.map(normalizeItem);
        }
        if (data.selectedId && state3d.items.some((x) => x.id === data.selectedId)) {
          state3d.selectedId = data.selectedId;
        }
        if (data.cam && typeof data.cam.dist === 'number') {
          state3d.cam = {
            yaw: Number(data.cam.yaw) || 0.52,
            pitch: Number(data.cam.pitch) || 0.34,
            dist: Math.max(2.2, Math.min(28, Number(data.cam.dist) || 7.4)),
            target: Array.isArray(data.cam.target) ? data.cam.target.slice(0, 3).map(Number) : [0, 0.35, 0]
          };
        }
      }
    } catch (_) {}
    syncEmptyState();
    renderInspector();
    requestRender();
  }

  function normalizeItem(raw) {
    const o = raw || {};
    return {
      id: o.id || ('holo_' + Math.random().toString(36).slice(2, 9)),
      kind: o.kind || 'cad',
      title: String(o.title || '3D Hologram'),
      cadPreset: o.cadPreset || 'cad-motor',
      cadParams: Object.assign({}, o.cadParams || {}),
      cadRecipe: o.cadRecipe || null,
      chart2d: o.chart2d || null,
      pos: Array.isArray(o.pos) ? [Number(o.pos[0]) || 0, Number(o.pos[1]) || 0, Number(o.pos[2]) || 0] : [0, 0, 0],
      rot: Array.isArray(o.rot) ? [Number(o.rot[0]) || 0, Number(o.rot[1]) || 0, Number(o.rot[2]) || 0] : [0, 0, 0],
      scale: Math.max(0.15, Math.min(5, Number(o.scale) || 1.0)),
      explode: Math.max(0, Math.min(1, Number(o.explode) || 0)),
      clipEnabled: !!o.clipEnabled,
      clipAxis: o.clipAxis || 'y',
      clipVal: Number.isFinite(Number(o.clipVal)) ? Number(o.clipVal) : 0.25,
      showSolid: o.showSolid !== false,
      showWire: o.showWire !== false,
      selectedPartId: String(o.selectedPartId || ''),
      visible: o.visible !== false
    };
  }

  function freeItemBuffers(id) {
    const entry = meshCache.get(id);
    if (!entry) return;
    if (gl && entry.buffers) {
      entry.buffers.forEach((pb) => {
        try {
          if (pb.fVao) gl.deleteVertexArray(pb.fVao);
          if (pb.fVbo) gl.deleteBuffer(pb.fVbo);
          if (pb.eVao) gl.deleteVertexArray(pb.eVao);
          if (pb.eVbo) gl.deleteBuffer(pb.eVbo);
        } catch (_) {}
      });
    }
    meshCache.delete(id);
  }

  function freeAllBuffers() {
    Array.from(meshCache.keys()).forEach(freeItemBuffers);
  }

  function buildAssemblyForItem(it) {
    if (it.kind === 'chart2d') return null;
    const CAD = window.AssimilisCAD;
    if (!CAD) return null;
    const key = JSON.stringify({ p: it.cadPreset, pr: it.cadParams, r: it.cadRecipe });
    const cached = meshCache.get(it.id);
    if (cached && cached.key === key && cached.assembly) return cached;

    freeItemBuffers(it.id);
    let assembly = null;
    try {
      if (it.cadRecipe && typeof CAD.compileCadRecipe === 'function') {
        assembly = CAD.compileCadRecipe(it.cadRecipe);
      } else if (typeof CAD.buildAssembly === 'function') {
        assembly = CAD.buildAssembly(it.cadPreset || 'cad-motor', it.cadParams || {});
      }
    } catch (e) {
      try { console.warn('[Assimilis3DWorld] CAD build failed:', e); } catch (_) {}
    }
    if (!assembly || !Array.isArray(assembly.parts)) return null;

    // Estimate bounding radius
    let maxR = 1.1;
    let totalTris = 0, totalEdges = 0;
    const buffers = [];
    assembly.parts.forEach((part) => {
      const m = part.mesh || {};
      const V = m.verts || m.V || [];
      const T = m.tris || m.F || [];
      const E = m.edges || m.E || [];
      totalTris += T.length;
      totalEdges += E.length;
      for (let i = 0; i < V.length; i++) {
        const v = V[i];
        const r = Math.hypot(v[0], v[1], v[2]);
        if (r > maxR) maxR = r;
      }

      if (!gl) {
        buffers.push({ part, fVao: null, fVbo: null, fCount: 0, eVao: null, eVbo: null, eCount: 0 });
        return;
      }

      const fArr = new Float32Array(T.length * 18);
      let fi = 0;
      for (let i = 0; i < T.length; i++) {
        const a = V[T[i][0]], b = V[T[i][1]], c = V[T[i][2]];
        if (!a || !b || !c) continue;
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const pts = [a, b, c];
        for (let k = 0; k < 3; k++) {
          fArr[fi++] = pts[k][0]; fArr[fi++] = pts[k][1]; fArr[fi++] = pts[k][2];
          fArr[fi++] = nx;        fArr[fi++] = ny;        fArr[fi++] = nz;
        }
      }
      let fVao = null, fVbo = null;
      const fCount = fi / 6;
      if (fCount > 0) {
        fVao = gl.createVertexArray();
        fVbo = gl.createBuffer();
        gl.bindVertexArray(fVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, fVbo);
        gl.bufferData(gl.ARRAY_BUFFER, fArr.subarray(0, fi), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      }

      const eArr = new Float32Array(E.length * 6);
      let ei = 0;
      for (let i = 0; i < E.length; i++) {
        const a = V[E[i][0]], b = V[E[i][1]];
        if (!a || !b) continue;
        eArr[ei++] = a[0]; eArr[ei++] = a[1]; eArr[ei++] = a[2];
        eArr[ei++] = b[0]; eArr[ei++] = b[1]; eArr[ei++] = b[2];
      }
      let eVao = null, eVbo = null;
      const eCount = ei / 3;
      if (eCount > 0) {
        eVao = gl.createVertexArray();
        eVbo = gl.createBuffer();
        gl.bindVertexArray(eVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, eVbo);
        gl.bufferData(gl.ARRAY_BUFFER, eArr.subarray(0, ei), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
      }
      gl.bindVertexArray(null);
      buffers.push({ part, fVao, fVbo, fCount, eVao, eVbo, eCount });
    });

    const entry = { key, assembly, buffers, radius: maxR, totalTris, totalEdges };
    meshCache.set(it.id, entry);
    return entry;
  }

  // ---- Rendering ----
  function resize() {
    if (!vpEl || !glCanvas || !ovCanvas) return;
    const r = vpEl.getBoundingClientRect();
    const nw = Math.max(200, Math.round(r.width));
    const nh = Math.max(200, Math.round(r.height));
    const ndpr = Math.min(2, window.devicePixelRatio || 1);
    if (nw !== width || nh !== height || ndpr !== dpr) {
      width = nw; height = nh; dpr = ndpr;
      glCanvas.width = Math.round(width * dpr);
      glCanvas.height = Math.round(height * dpr);
      ovCanvas.width = Math.round(width * dpr);
      ovCanvas.height = Math.round(height * dpr);
      if (gl) gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    }
  }

  function computeCamera() {
    const c = state3d.cam;
    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    const eye = [
      c.target[0] + c.dist * cp * sy,
      c.target[1] + c.dist * sp,
      c.target[2] + c.dist * cp * cy
    ];
    const proj = mat4Perspective(Math.PI / 4, Math.max(0.2, width / Math.max(1, height)), 0.1, 140);
    const view = mat4LookAt(eye, c.target, [0, 1, 0]);
    lastCamPos = eye;
    lastViewProj = mat4Mul(proj, view);
    return { eye, vpMat: lastViewProj };
  }

  function renderNow() {
    renderQueued = false;
    resize();
    const { eye, vpMat } = computeCamera();
    const C = getThemeColors();
    const isFlat = !!C.flat;

    // 1. WebGL2 Pass for all visible 3D CAD & 3D Graph items
    if (gl && faceProg && edgeProg) {
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);

      const roleMap = {
        c1:  [C.c1[0] / 255, C.c1[1] / 255, C.c1[2] / 255],
        c2:  [C.c2[0] / 255, C.c2[1] / 255, C.c2[2] / 255],
        hot: [C.hot[0] / 255, C.hot[1] / 255, C.hot[2] / 255]
      };
      const wireRgb = [C.wire[0] / 255, C.wire[1] / 255, C.wire[2] / 255];

      const visible3d = state3d.items.filter((it) => it.visible !== false && it.kind !== 'chart2d');
      const compiled = visible3d.map((it) => ({ it, entry: buildAssemblyForItem(it) })).filter((x) => x.entry);

      // Pass A: Translucent Fresnel Glass Faces
      gl.depthMask(isFlat);
      gl.blendFunc(gl.SRC_ALPHA, isFlat ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
      gl.useProgram(faceProg);
      gl.uniformMatrix4fv(fLoc.uViewProj, false, vpMat);
      gl.uniform3f(fLoc.uCamPos, eye[0], eye[1], eye[2]);
      gl.uniform3f(fLoc.uHot, roleMap.hot[0], roleMap.hot[1], roleMap.hot[2]);
      gl.uniform1f(fLoc.uFlat, isFlat ? 1.0 : 0.0);

      for (let i = 0; i < compiled.length; i++) {
        const { it, entry } = compiled[i];
        if (!it.showSolid) continue;
        const rotRad = [it.rot[0] * Math.PI / 180, it.rot[1] * Math.PI / 180, it.rot[2] * Math.PI / 180];
        const isSelObj = it.id === state3d.selectedId;
        const clipAxis = it.clipAxis === 'x' ? 0 : (it.clipAxis === 'z' ? 2 : 1);
        gl.uniform3f(fLoc.uObjPos, it.pos[0], it.pos[1], it.pos[2]);
        gl.uniform3f(fLoc.uObjRot, rotRad[0], rotRad[1], rotRad[2]);
        gl.uniform1f(fLoc.uObjScale, it.scale);
        gl.uniform1i(fLoc.uClipAxis, clipAxis);
        gl.uniform1f(fLoc.uClipVal, it.clipVal);
        gl.uniform1f(fLoc.uClipOn, it.clipEnabled ? 1.0 : 0.0);

        for (let j = 0; j < entry.buffers.length; j++) {
          const pb = entry.buffers[j];
          if (!pb.fVao || !pb.fCount) continue;
          const p = pb.part;
          const col = roleMap[p.role] || roleMap.c1;
          const eo = p.explode || [0, 0, 0];
          const partFocus = (isSelObj && it.selectedPartId && p.id === it.selectedPartId);
          const dim = (isSelObj && it.selectedPartId && p.id !== it.selectedPartId) ? 0.25 : 1.0;

          gl.bindVertexArray(pb.fVao);
          gl.uniform3f(fLoc.uPartOffset, eo[0] * it.explode, eo[1] * it.explode, eo[2] * it.explode);
          gl.uniform3f(fLoc.uColor, col[0], col[1], col[2]);
          gl.uniform1f(fLoc.uHighlight, partFocus ? 1.0 : (isSelObj ? 0.16 : 0.0));
          gl.uniform1f(fLoc.uDim, dim);
          gl.uniform1f(fLoc.uAlpha, 1.0);
          gl.drawArrays(gl.TRIANGLES, 0, pb.fCount);
        }
      }

      // Pass B: Crisp Crease-Angle Wireframe
      gl.depthMask(false);
      gl.blendFunc(gl.SRC_ALPHA, isFlat ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
      gl.useProgram(edgeProg);
      gl.uniformMatrix4fv(eLoc.uViewProj, false, vpMat);

      for (let i = 0; i < compiled.length; i++) {
        const { it, entry } = compiled[i];
        if (!it.showWire) continue;
        const rotRad = [it.rot[0] * Math.PI / 180, it.rot[1] * Math.PI / 180, it.rot[2] * Math.PI / 180];
        const isSelObj = it.id === state3d.selectedId;
        const clipAxis = it.clipAxis === 'x' ? 0 : (it.clipAxis === 'z' ? 2 : 1);
        gl.uniform3f(eLoc.uObjPos, it.pos[0], it.pos[1], it.pos[2]);
        gl.uniform3f(eLoc.uObjRot, rotRad[0], rotRad[1], rotRad[2]);
        gl.uniform1f(eLoc.uObjScale, it.scale);
        gl.uniform1i(eLoc.uClipAxis, clipAxis);
        gl.uniform1f(eLoc.uClipVal, it.clipVal);
        gl.uniform1f(eLoc.uClipOn, it.clipEnabled ? 1.0 : 0.0);

        for (let j = 0; j < entry.buffers.length; j++) {
          const pb = entry.buffers[j];
          if (!pb.eVao || !pb.eCount) continue;
          const p = pb.part;
          const partFocus = (isSelObj && it.selectedPartId && p.id === it.selectedPartId);
          const col = partFocus ? roleMap.hot : (isSelObj ? wireRgb : (roleMap[p.role] || roleMap.c1));
          const eo = p.explode || [0, 0, 0];
          const dim = (isSelObj && it.selectedPartId && p.id !== it.selectedPartId) ? 0.25 : 1.0;

          gl.bindVertexArray(pb.eVao);
          gl.uniform3f(eLoc.uPartOffset, eo[0] * it.explode, eo[1] * it.explode, eo[2] * it.explode);
          gl.uniform3f(eLoc.uColor, col[0], col[1], col[2]);
          gl.uniform1f(eLoc.uAlpha, partFocus ? 0.96 : (isSelObj ? 0.88 : (isFlat ? 0.65 : 0.72)));
          gl.uniform1f(eLoc.uDim, dim);
          gl.drawArrays(gl.LINES, 0, pb.eCount);
        }
      }
      gl.depthMask(true);
      gl.bindVertexArray(null);
    }

    // 2. 2D HUD Overlay Pass (Selection Reticle, Labels, Interactive 3D XYZ Transform Gizmo)
    renderOverlay(vpMat, C);

    // 3. Floating 2D Holographic Charts positioned in 3D space
    renderChartsLayer(vpMat);
  }

  function renderOverlay(vpMat, C) {
    if (!ovCtx) return;
    ovCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ovCtx.clearRect(0, 0, width, height);
    if (!state3d.items.length) return;

    const isFlat = !!C.flat;
    const cyan = isFlat ? 'rgba(122,167,238,0.85)' : 'rgba(8,182,232,0.92)';
    const crimson = isFlat ? 'rgba(160,165,175,0.75)' : 'rgba(232,28,46,0.92)';

    // Subtle floating title tag + subtle floor drop shadow ring for each visible 3D hologram
    state3d.items.forEach((it) => {
      if (it.visible === false || it.kind === 'chart2d') return;
      const center = projectPoint(vpMat, it.pos, width, height);
      if (!center) return;
      const isSel = it.id === state3d.selectedId;
      const isHov = it.id === state3d.hoverId;

      // Subtle floor projection indicator when elevated (Y > 0.25) so stacking depth is crystal clear
      if (Math.abs(it.pos[1]) > 0.25) {
        const floorPt = projectPoint(vpMat, [it.pos[0], 0, it.pos[2]], width, height);
        if (floorPt) {
          ovCtx.save();
          ovCtx.strokeStyle = isFlat ? 'rgba(141,145,153,0.35)' : 'rgba(8,182,232,0.32)';
          ovCtx.setLineDash([4, 4]);
          ovCtx.lineWidth = 1;
          ovCtx.beginPath();
          ovCtx.moveTo(center.x, center.y);
          ovCtx.lineTo(floorPt.x, floorPt.y);
          ovCtx.stroke();
          ovCtx.setLineDash([]);
          ovCtx.beginPath();
          ovCtx.ellipse(floorPt.x, floorPt.y, 14, 5, 0, 0, Math.PI * 2);
          ovCtx.stroke();
          ovCtx.restore();
        }
      }

      // Label tag above hologram when selected or hovered
      if (isSel || isHov) {
        const topPt = projectPoint(vpMat, [it.pos[0], it.pos[1] + 1.35 * it.scale, it.pos[2]], width, height);
        if (topPt) {
          const label = `${it.title} · (${it.pos[0].toFixed(1)}, ${it.pos[1].toFixed(1)}, ${it.pos[2].toFixed(1)})`;
          ovCtx.save();
          ovCtx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          const tw = ovCtx.measureText(label).width;
          const bx = Math.round(topPt.x - tw / 2 - 9);
          const by = Math.round(topPt.y - 38);
          ovCtx.fillStyle = isFlat ? 'rgba(30,33,40,0.92)' : 'rgba(7,12,22,0.84)';
          ovCtx.strokeStyle = isSel ? cyan : 'rgba(255,255,255,0.22)';
          ovCtx.lineWidth = 1;
          ovCtx.beginPath();
          ovCtx.roundRect(bx, by, tw + 18, 20, 4);
          ovCtx.fill();
          ovCtx.stroke();
          ovCtx.fillStyle = isFlat ? '#e4e7ee' : '#d8f6ff';
          ovCtx.fillText(label, bx + 9, by + 13.5);
          ovCtx.restore();
        }
      }
    });

    // Draw interactive 3D (X, Y, Z) Transform Gizmo on the selected hologram
    const sel = state3d.items.find((x) => x.id === state3d.selectedId && x.visible !== false);
    if (!sel) return;
    const o = sel.pos;
    const gLen = Math.max(1.15, 1.35 * sel.scale);
    const pO = projectPoint(vpMat, o, width, height);
    const pX = projectPoint(vpMat, [o[0] + gLen, o[1], o[2]], width, height);
    const pY = projectPoint(vpMat, [o[0], o[1] + gLen, o[2]], width, height);
    const pZ = projectPoint(vpMat, [o[0], o[1], o[2] + gLen], width, height);
    if (!pO) return;

    const axes = [
      { id: 'x', pt: pX, label: 'X', col: isFlat ? '#d96b6b' : '#ff334b' },
      { id: 'y', pt: pY, label: 'Y', col: isFlat ? '#63b884' : '#2ee88a' },
      { id: 'z', pt: pZ, label: 'Z', col: isFlat ? '#7aa7ee' : '#08b6e8' }
    ];

    ovCtx.save();
    axes.forEach((ax) => {
      if (!ax.pt) return;
      const active = state3d.hoverAxis === ax.id || dragState.axis === ax.id;
      ovCtx.strokeStyle = ax.col;
      ovCtx.fillStyle = ax.col;
      ovCtx.lineWidth = active ? 3.2 : 2.2;
      if (!isFlat && active) {
        ovCtx.shadowColor = ax.col;
        ovCtx.shadowBlur = 10;
      } else {
        ovCtx.shadowBlur = 0;
      }
      ovCtx.beginPath();
      ovCtx.moveTo(pO.x, pO.y);
      ovCtx.lineTo(ax.pt.x, ax.pt.y);
      ovCtx.stroke();

      // Arrowhead cone
      const ang = Math.atan2(ax.pt.y - pO.y, ax.pt.x - pO.x);
      const hl = active ? 11 : 9;
      ovCtx.beginPath();
      ovCtx.moveTo(ax.pt.x, ax.pt.y);
      ovCtx.lineTo(ax.pt.x - hl * Math.cos(ang - 0.38), ax.pt.y - hl * Math.sin(ang - 0.38));
      ovCtx.lineTo(ax.pt.x - hl * Math.cos(ang + 0.38), ax.pt.y - hl * Math.sin(ang + 0.38));
      ovCtx.closePath();
      ovCtx.fill();

      // Axis letter pill
      ovCtx.shadowBlur = 0;
      ovCtx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const lx = ax.pt.x + Math.cos(ang) * 12;
      const ly = ax.pt.y + Math.sin(ang) * 12;
      ovCtx.fillStyle = ax.col;
      ovCtx.textAlign = 'center';
      ovCtx.textBaseline = 'middle';
      ovCtx.fillText(ax.label, lx, ly);
    });

    // Center origin handle
    ovCtx.shadowBlur = 0;
    ovCtx.beginPath();
    ovCtx.arc(pO.x, pO.y, 5.5, 0, Math.PI * 2);
    ovCtx.fillStyle = '#070c16';
    ovCtx.fill();
    ovCtx.strokeStyle = crimson;
    ovCtx.lineWidth = 2;
    ovCtx.stroke();
    ovCtx.restore();
  }

  function renderChartsLayer(vpMat) {
    if (!chartsLayer) return;
    const chartItems = state3d.items.filter((it) => it.visible !== false && it.kind === 'chart2d');
    const keepIds = new Set(chartItems.map((c) => c.id));
    Array.from(chartsLayer.children).forEach((el) => {
      if (!keepIds.has(el.dataset.holoId)) el.remove();
    });

    const CAD = window.AssimilisCAD;
    chartItems.forEach((it) => {
      let el = chartsLayer.querySelector(`[data-holo-id="${it.id}"]`);
      if (!el) {
        el = document.createElement('div');
        el.className = 'aw-holo-chart2d';
        el.dataset.holoId = it.id;
        el.addEventListener('pointerdown', (e) => {
          if (e.button === 0) {
            e.stopPropagation();
            selectItem(it.id, false);
          }
        });
        el.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          selectItem(it.id, true);
        });
        chartsLayer.appendChild(el);
      }
      const cfg = it.chart2d || { kind: 'bar', title: it.title, raw: 'Q1,24\nQ2,48\nQ3,76\nQ4,94' };
      const chartKey = JSON.stringify(cfg) + '|' + (document.documentElement.dataset.coreTheme || 'violet');
      if (el.dataset.chartKey !== chartKey) {
        el.dataset.chartKey = chartKey;
        const svg = (CAD && typeof CAD.build2DChartSvg === 'function')
          ? CAD.build2DChartSvg({ kind: cfg.kind || 'bar', title: it.title || cfg.title, raw: cfg.raw })
          : `<div style="padding:14px;color:#5ce5f5">${escHtml(it.title)}</div>`;
        el.innerHTML = `<div class="aw-holo-chart2d-tag">${escHtml(it.title)}</div>${svg}`;
      }
      const proj = projectPoint(vpMat, it.pos, width, height);
      if (!proj) {
        el.style.display = 'none';
        return;
      }
      el.style.display = 'block';
      const distScale = Math.max(0.45, Math.min(1.5, (6.5 / Math.max(1.8, proj.w)) * it.scale));
      el.style.transform = `translate3d(${Math.round(proj.x)}px, ${Math.round(proj.y)}px, 0) translate(-50%, -50%) scale(${distScale.toFixed(3)})`;
      el.classList.toggle('selected', it.id === state3d.selectedId);
    });
  }

  function requestRender() {
    if (renderQueued) return;
    renderQueued = true;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(renderNow);
    else setTimeout(renderNow, 16);
  }

  // ---- Hit Testing & 3D Gizmo Dragging ----
  const dragState = { mode: '', axis: '', startX: 0, startY: 0, origPos: [0, 0, 0], origYaw: 0, origPitch: 0, origTarget: [0, 0, 0], axisScreenDir: [1, 0], axisPxPerUnit: 80 };

  function hitTestGizmo(mx, my) {
    if (!lastViewProj) return '';
    const sel = state3d.items.find((x) => x.id === state3d.selectedId && x.visible !== false);
    if (!sel) return '';
    const o = sel.pos;
    const gLen = Math.max(1.15, 1.35 * sel.scale);
    const pO = projectPoint(lastViewProj, o, width, height);
    if (!pO) return '';
    const tests = [
      { id: 'x', pt: projectPoint(lastViewProj, [o[0] + gLen, o[1], o[2]], width, height) },
      { id: 'y', pt: projectPoint(lastViewProj, [o[0], o[1] + gLen, o[2]], width, height) },
      { id: 'z', pt: projectPoint(lastViewProj, [o[0], o[1], o[2] + gLen], width, height) }
    ];
    let best = '', bestD = 16;
    tests.forEach((t) => {
      if (!t.pt) return;
      const d = distPointToSeg(mx, my, pO.x, pO.y, t.pt.x, t.pt.y);
      if (d < bestD) { bestD = d; best = t.id; }
    });
    return best;
  }

  function hitTestItem(mx, my) {
    if (!lastViewProj) return '';
    let bestId = '', bestDepth = Infinity;
    state3d.items.forEach((it) => {
      if (it.visible === false || it.kind === 'chart2d') return;
      const p = projectPoint(lastViewProj, it.pos, width, height);
      if (!p) return;
      const entry = meshCache.get(it.id);
      const radWorld = ((entry && entry.radius) || 1.2) * it.scale;
      const edgePt = projectPoint(lastViewProj, [it.pos[0] + radWorld, it.pos[1], it.pos[2]], width, height);
      const radPx = edgePt ? Math.max(44, Math.min(180, Math.hypot(edgePt.x - p.x, edgePt.y - p.y) * 1.15)) : 68;
      const d = Math.hypot(mx - p.x, my - p.y);
      if (d <= radPx && p.z < bestDepth) {
        bestDepth = p.z;
        bestId = it.id;
      }
    });
    return bestId;
  }

  function isTargetOverDomObject(target) {
    if (!target || !target.closest) return false;
    return !!target.closest('.obj, .aw-holo-chart2d, .aw-hud, .aw-command, .aw-topbar, .aw-sidebar, .aw-inkbar, .hs-ctx-pop, .aw-empty-actions');
  }

  function bindViewportInteractions() {
    if (!vpEl) return;

    vpEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !state3d.items.length) return;
      if (isTargetOverDomObject(e.target)) return;
      const r = vpEl.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;

      // 1. Check 3D XYZ gizmo first
      const axis = hitTestGizmo(mx, my);
      if (axis) {
        const sel = state3d.items.find((x) => x.id === state3d.selectedId);
        if (sel && lastViewProj) {
          e.preventDefault();
          e.stopPropagation();
          const pO = projectPoint(lastViewProj, sel.pos, width, height);
          const unitVec = axis === 'x' ? [1, 0, 0] : (axis === 'y' ? [0, 1, 0] : [0, 0, 1]);
          const p1 = projectPoint(lastViewProj, [sel.pos[0] + unitVec[0], sel.pos[1] + unitVec[1], sel.pos[2] + unitVec[2]], width, height);
          const dx = (p1 && pO) ? (p1.x - pO.x) : 60;
          const dy = (p1 && pO) ? (p1.y - pO.y) : 0;
          const len = Math.hypot(dx, dy) || 60;
          dragState.mode = 'gizmo';
          dragState.axis = axis;
          dragState.startX = e.clientX;
          dragState.startY = e.clientY;
          dragState.origPos = sel.pos.slice();
          dragState.axisScreenDir = [dx / len, dy / len];
          dragState.axisPxPerUnit = Math.max(18, len);
          requestRender();
          return;
        }
      }

      // 2. Check clicking a raw 3D hologram
      const hitId = hitTestItem(mx, my);
      if (hitId) {
        e.preventDefault();
        e.stopPropagation();
        selectItem(hitId, false);
        dragState.mode = 'orbit';
        dragState.axis = '';
        dragState.startX = e.clientX;
        dragState.startY = e.clientY;
        dragState.origYaw = state3d.cam.yaw;
        dragState.origPitch = state3d.cam.pitch;
        return;
      }

      // 3. Shift+Drag anywhere in open space orbits the shared 3D CAD camera
      if (e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        dragState.mode = 'orbit';
        dragState.axis = '';
        dragState.startX = e.clientX;
        dragState.startY = e.clientY;
        dragState.origYaw = state3d.cam.yaw;
        dragState.origPitch = state3d.cam.pitch;
      }
    }, true);

    window.addEventListener('pointermove', (e) => {
      if (dragState.mode === 'gizmo') {
        const sel = state3d.items.find((x) => x.id === state3d.selectedId);
        if (!sel) return;
        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        const projPx = dx * dragState.axisScreenDir[0] + dy * dragState.axisScreenDir[1];
        const deltaUnits = projPx / dragState.axisPxPerUnit;
        const idx = dragState.axis === 'x' ? 0 : (dragState.axis === 'y' ? 1 : 2);
        sel.pos[idx] = Math.round((dragState.origPos[idx] + deltaUnits) * 20) / 20;
        updateInspectorTransformReadout(sel);
        requestRender();
        return;
      }
      if (dragState.mode === 'orbit') {
        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        state3d.cam.yaw = dragState.origYaw - dx * 0.008;
        state3d.cam.pitch = Math.max(-1.25, Math.min(1.25, dragState.origPitch + dy * 0.007));
        if (window.AssimilisSpatialStage && window.AssimilisSpatialStage.syncCamera) {
          window.AssimilisSpatialStage.syncCamera({
            yaw: -(state3d.cam.yaw * 180 / Math.PI) * 0.25,
            pitch: (state3d.cam.pitch * 180 / Math.PI) * 0.6
          });
        }
        requestRender();
        return;
      }

      if (!state3d.items.length || isTargetOverDomObject(e.target)) return;
      const r = vpEl.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const ax = hitTestGizmo(mx, my);
      const hid = ax ? state3d.selectedId : hitTestItem(mx, my);
      if (ax !== state3d.hoverAxis || hid !== state3d.hoverId) {
        state3d.hoverAxis = ax;
        state3d.hoverId = hid;
        vpEl.style.cursor = ax ? 'grab' : (hid ? 'pointer' : '');
        requestRender();
      }
    }, { passive: true });

    window.addEventListener('pointerup', () => {
      if (dragState.mode) {
        dragState.mode = '';
        dragState.axis = '';
        saveScene();
        renderInspector();
        requestRender();
      }
    }, { passive: true });

    // Right-click on any raw 3D hologram opens its full data & controls in the LEFT Hologram Panel!
    vpEl.addEventListener('contextmenu', (e) => {
      if (!state3d.items.length || isTargetOverDomObject(e.target)) return;
      const r = vpEl.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const hitId = hitTestItem(mx, my);
      if (hitId) {
        e.preventDefault();
        e.stopPropagation();
        selectItem(hitId, true);
      }
    }, true);
  }

  // ---- Scene API ----
  function syncEmptyState() {
    const empty = document.getElementById('worldEmptyState');
    if (empty && state3d.items.length > 0) {
      empty.classList.add('hidden');
    }
    const badge = document.getElementById('sidebarHoloCount');
    if (badge) {
      badge.textContent = String(state3d.items.length);
      badge.classList.toggle('has-items', state3d.items.length > 0);
    }
  }

  function openLeftHoloPanel() {
    if (window.AssimilisWorld && typeof window.AssimilisWorld.setSidebarTab === 'function') {
      window.AssimilisWorld.setSidebarTab('hologram', true);
    }
  }

  function selectItem(id, openInspector) {
    state3d.selectedId = id || '';
    saveScene();
    renderInspector();
    requestRender();
    if (openInspector) openLeftHoloPanel();
  }

  function addItem(spec, opts) {
    const o = opts || {};
    const count = state3d.items.length;
    let defaultPos = [0, 0, 0];
    if (o.stackOnSelected) {
      const sel = state3d.items.find((x) => x.id === state3d.selectedId);
      if (sel) {
        defaultPos = [sel.pos[0], Math.round((sel.pos[1] + 2.15 * sel.scale) * 10) / 10, sel.pos[2]];
      }
    } else if (!spec.pos && count > 0) {
      // Spread newly spawned objects cleanly in 3D space without overlapping
      const ring = [[-2.4, 0, 0], [2.4, 0, 0], [0, 0, -2.4], [0, 2.1, 0], [-2.2, 0, -2.2], [2.2, 0, -2.2]];
      defaultPos = ring[(count - 1) % ring.length].slice();
    }
    const item = normalizeItem(Object.assign({ pos: defaultPos }, spec));
    state3d.items.push(item);
    state3d.selectedId = item.id;
    saveScene();
    syncEmptyState();
    renderInspector();
    requestRender();
    if (o.openInspector !== false) openLeftHoloPanel();
    return item;
  }

  function removeItem(id) {
    const idx = state3d.items.findIndex((x) => x.id === id);
    if (idx < 0) return;
    freeItemBuffers(id);
    state3d.items.splice(idx, 1);
    if (state3d.selectedId === id) {
      state3d.selectedId = state3d.items.length ? state3d.items[state3d.items.length - 1].id : '';
    }
    saveScene();
    syncEmptyState();
    renderInspector();
    requestRender();
  }

  function clearAll() {
    freeAllBuffers();
    state3d.items = [];
    state3d.selectedId = '';
    saveScene();
    syncEmptyState();
    renderInspector();
    requestRender();
  }

  function updateItem(id, patch) {
    const it = state3d.items.find((x) => x.id === id);
    if (!it || !patch) return null;
    Object.assign(it, patch);
    saveScene();
    requestRender();
    return it;
  }

  function resetCamera() {
    state3d.cam = { yaw: 0.52, pitch: 0.34, dist: 7.4, target: [0, 0.35, 0] };
    saveScene();
    requestRender();
  }

  function focusItem(id) {
    const it = state3d.items.find((x) => x.id === id);
    if (!it) return;
    state3d.selectedId = it.id;
    state3d.cam.target = it.pos.slice();
    saveScene();
    renderInspector();
    requestRender();
  }

  function stackSelectedOnPrevious() {
    const sel = state3d.items.find((x) => x.id === state3d.selectedId);
    if (!sel || state3d.items.length < 2) return;
    const base = state3d.items.find((x) => x.id !== sel.id);
    if (!base) return;
    sel.pos = [base.pos[0], Math.round((base.pos[1] + 2.15 * base.scale) * 10) / 10, base.pos[2]];
    saveScene();
    renderInspector();
    requestRender();
  }

  function exportSelected(fmt) {
    const it = state3d.items.find((x) => x.id === state3d.selectedId);
    const CAD = window.AssimilisCAD;
    if (!it || !CAD || it.kind === 'chart2d') return;
    const entry = buildAssemblyForItem(it);
    if (!entry || !entry.assembly) return;
    const content = fmt === 'obj'
      ? CAD.exportOBJ(entry.assembly, it.explode)
      : CAD.exportSTL(entry.assembly, it.explode);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (it.title || 'assimilis-cad').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.' + fmt;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---- Chat-First Natural-Language Hologram Spawner ----
  const PRESET_MATCHERS = [
    { re: /\b(bldc|brushless|electric\s*motor|motor|stator|rotor)\b/i, preset: 'cad-motor',   kind: 'cad',     title: 'BLDC Motor CAD' },
    { re: /\b(gearbox|planetary\s*gear|gears?|transmission)\b/i,       preset: 'cad-gearbox', kind: 'cad',     title: 'Planetary Gearbox' },
    { re: /\b(sports?\s*car|car|vehicle|coupe|chassis|supercar)\b/i,   preset: 'cad-car',     kind: 'cad',     title: 'Sports Car CAD' },
    { re: /\b(turbine|jet\s*engine|turbofan|impeller)\b/i,             preset: 'cad-turbine', kind: 'cad',     title: 'Jet Turbine CAD' },
    { re: /\b(pcb|circuit\s*board|motherboard|controller\s*board)\b/i, preset: 'cad-pcb',     kind: 'cad',     title: 'Controller PCB' },
    { re: /\b(3d\s*surface|surface\s*graph|ripple\s*graph|saddle|terrain|3d\s*plot)\b/i, preset: 'cad-surface', kind: 'graph3d', title: '3D Surface Graph' },
    { re: /\b(3d\s*bar|3d\s*histogram|3d\s*chart|3d\s*graph)\b/i,       preset: 'cad-bars3d',  kind: 'graph3d', title: '3D Bar Matrix' }
  ];

  function handlePrompt(text) {
    const raw = String(text || '').trim();
    if (!raw) return '';
    const lower = raw.toLowerCase();

    // Live manipulation commands on the currently selected hologram
    const sel = state3d.items.find((x) => x.id === state3d.selectedId);
    if (sel) {
      const expM = lower.match(/\bexplode\s*(?:to\s*)?(\d{1,3})\s*%?/);
      if (expM) {
        const v = Math.max(0, Math.min(100, parseInt(expM[1], 10)));
        sel.explode = v / 100;
        saveScene(); renderInspector(); requestRender();
        return `Exploded ${sel.title} to ${v}%`;
      }
      const sliceM = lower.match(/\b(?:slice|cross[- ]?section|clip)\s*(off|x|y|z)(?:\s+(-?\d+(?:\.\d+)?))?/);
      if (sliceM) {
        if (sliceM[1] === 'off') sel.clipEnabled = false;
        else {
          sel.clipEnabled = true;
          sel.clipAxis = sliceM[1];
          if (sliceM[2] != null) sel.clipVal = Math.max(-1.8, Math.min(1.8, parseFloat(sliceM[2])));
        }
        saveScene(); renderInspector(); requestRender();
        return sel.clipEnabled ? `Laser slice ${sel.clipAxis.toUpperCase()} = ${sel.clipVal}` : 'Laser slice OFF';
      }
    }

    if (/^(clear|remove)\s+(all\s+)?holograms?$/i.test(raw)) {
      clearAll();
      return 'Cleared all raw 3D holograms';
    }

    // 2D Holographic Chart spawn
    const wantsChart2d = /\b(2d\s*(?:bar|line|area|scatter|donut|pie|radar)?\s*chart|bar\s*chart|line\s*chart|radar\s*chart|donut\s*chart|plot\s+2d)\b/i.test(raw);
    if (wantsChart2d) {
      const kindM = lower.match(/\b(bar|line|area|scatter|donut|radar)\b/);
      const kind = kindM ? kindM[1] : 'bar';
      const nums = raw.match(/-?\d+(?:\.\d+)?/g);
      let csv = 'Q1,24\nQ2,48\nQ3,76\nQ4,94';
      if (nums && nums.length >= 2) {
        csv = nums.slice(0, 12).map((n, i) => `P${i + 1},${n}`).join('\n');
      }
      const stack = /\b(on\s*top|above|stack)\b/i.test(raw);
      addItem({
        kind: 'chart2d',
        title: `2D ${kind.toUpperCase()} Hologram`,
        chart2d: { kind, title: `2D ${kind.toUpperCase()} Hologram`, raw: csv }
      }, { stackOnSelected: stack, openInspector: true });
      return `Spawned raw 2D ${kind} hologram in 3D space`;
    }

    // 3D CAD / 3D Graph spawn (requires explicit summon/generate/create/add/spawn/make/plot/stack verb)
    const isSpawnVerb = /\b(generate|spawn|create|build|make|add|stack|render|plot|show\s+me\s+a|hologram)\b/i.test(raw);
    if (!isSpawnVerb) return '';

    const stack = /\b(on\s*top|above|stack)\b/i.test(raw);
    for (let i = 0; i < PRESET_MATCHERS.length; i++) {
      const m = PRESET_MATCHERS[i];
      if (m.re.test(raw)) {
        addItem({
          kind: m.kind,
          title: m.title,
          cadPreset: m.preset
        }, { stackOnSelected: stack, openInspector: true });
        return stack
          ? `Stacked ${m.title} directly on top in 3D space`
          : `Spawned raw ${m.title} into 3D space`;
      }
    }

    // Generic "generate 3d <thing>" fallback: spawn immediate base assembly + ask Hermes for custom CAD recipe
    if (/\b(3d\s+hologram|3d\s+model|3d\s+cad|cad\s+model|hologram\s+of)\b/i.test(raw)) {
      const label = raw.replace(/^(generate|spawn|create|build|make|add|stack)\s+(a|an|the)?\s*/i, '').slice(0, 36) || 'Custom 3D CAD';
      const item = addItem({ kind: 'cad', title: label, cadPreset: 'cad-motor' }, { stackOnSelected: stack, openInspector: true });
      requestAiCadRecipe(item.id, raw);
      return `Materializing "${label}" in 3D space…`;
    }

    return '';
  }

  async function requestAiCadRecipe(itemId, promptText) {
    try {
      const sys = 'Return ONLY valid JSON for AssimilisCAD.compileCadRecipe: {"title":"...", "parts":[{"id":"p1","name":"Base","role":"c1","type":"cylinder","radius":0.9,"height":0.4,"pos":[0,0,0],"explode":[0,-0.4,0]}]}. Allowed types: box, bevelBox, cylinder, cone, sphere, torus, ring, gear. Roles: c1, c2, hot. 4 to 8 parts.';
      const res = await fetch('/api/world/models/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `${sys}\n\nBuild 3D CAD model for: ${promptText}` })
      });
      if (!res.ok) return;
      const data = await res.json();
      const txt = String(data.text || data.reply || data.content || '');
      const m = txt.match(/\{[\s\S]*\}/);
      if (!m) return;
      const recipe = JSON.parse(m[0]);
      if (recipe && Array.isArray(recipe.parts) && recipe.parts.length) {
        updateItem(itemId, { cadRecipe: recipe, title: recipe.title || promptText.slice(0, 36) });
        renderInspector();
      }
    } catch (_) {}
  }

  // ---- Left Sidebar Transparent-OLED Hologram / CAD Inspector ----
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function updateInspectorTransformReadout(sel) {
    const el = document.getElementById('holoCoordReadout');
    if (el && sel) {
      el.textContent = `X ${sel.pos[0].toFixed(2)} · Y ${sel.pos[1].toFixed(2)} · Z ${sel.pos[2].toFixed(2)}`;
    }
    ['x', 'y', 'z'].forEach((ax, idx) => {
      const inp = document.getElementById('holoPos_' + ax);
      if (inp && sel) inp.value = String(sel.pos[idx]);
    });
  }

  function renderInspector() {
    const host = document.getElementById('sidebarHoloPanel');
    if (!host) return;
    const CAD = window.AssimilisCAD;
    const sel = state3d.items.find((x) => x.id === state3d.selectedId) || null;
    const entry = (sel && sel.kind !== 'chart2d') ? buildAssemblyForItem(sel) : null;

    let html = `
      <div class="aw-holo-sec">
        <div class="aw-holo-k">SUMMON RAW INTO 3D SPACE</div>
        <div class="aw-holo-grid">
          <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.addItem({kind:'cad',title:'BLDC Motor CAD',cadPreset:'cad-motor'})">+ Motor</button>
          <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.addItem({kind:'cad',title:'Planetary Gearbox',cadPreset:'cad-gearbox'})">+ Gearbox</button>
          <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.addItem({kind:'cad',title:'Sports Car CAD',cadPreset:'cad-car'})">+ Car</button>
          <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.addItem({kind:'cad',title:'Jet Turbine CAD',cadPreset:'cad-turbine'})">+ Turbine</button>
          <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.addItem({kind:'cad',title:'Controller PCB',cadPreset:'cad-pcb'})">+ PCB</button>
          <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.addItem({kind:'graph3d',title:'3D Surface Graph',cadPreset:'cad-surface'})">+ 3D Graph</button>
          <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.addItem({kind:'chart2d',title:'2D Telemetry Chart',chart2d:{kind:'bar',title:'2D Telemetry Chart',raw:'Q1,24\\nQ2,48\\nQ3,76\\nQ4,94'}})">+ 2D Chart</button>
          <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.resetCamera()">↺ Reset Cam</button>
        </div>
      </div>`;

    // Scene Holograms list
    html += `<div class="aw-holo-sec"><div class="aw-holo-k">3D SCENE HOLOGRAMS (${state3d.items.length})</div>`;
    if (!state3d.items.length) {
      html += `<div class="aw-holo-empty">No raw holograms yet.<br>Type <code>"generate a BLDC motor"</code> in the bar below or click a preset above. Right-click any hologram in 3D space to inspect it here.</div>`;
    } else {
      html += `<div class="aw-holo-list">`;
      state3d.items.forEach((it) => {
        const on = it.id === state3d.selectedId ? ' on' : '';
        html += `
          <div class="aw-holo-row${on}" onclick="Assimilis3DWorld.selectItem('${it.id}', false)">
            <span class="aw-holo-dot"></span>
            <span class="aw-holo-name">${escHtml(it.title)}</span>
            <button type="button" class="aw-holo-mini" title="Focus camera" onclick="event.stopPropagation();Assimilis3DWorld.focusItem('${it.id}')">◎</button>
            <button type="button" class="aw-holo-mini" title="Remove" onclick="event.stopPropagation();Assimilis3DWorld.removeItem('${it.id}')">×</button>
          </div>`;
      });
      html += `</div>`;
    }
    html += `</div>`;

    // Selected Hologram Inspector
    if (sel) {
      const tris = entry ? entry.totalTris : 0;
      const edges = entry ? entry.totalEdges : 0;
      const parts = (entry && entry.assembly && entry.assembly.parts) ? entry.assembly.parts : [];
      html += `
        <div class="aw-holo-sec aw-holo-card">
          <div class="aw-holo-card-head">
            <div class="aw-holo-card-title">${escHtml(sel.title)}</div>
            <div class="aw-holo-card-sub" id="holoCoordReadout">X ${sel.pos[0].toFixed(2)} · Y ${sel.pos[1].toFixed(2)} · Z ${sel.pos[2].toFixed(2)}</div>
          </div>
          ${sel.kind !== 'chart2d' ? `<div class="aw-holo-stats"><span>TRIS <b>${tris}</b></span><span>EDGES <b>${edges}</b></span><span>PARTS <b>${parts.length}</b></span></div>` : ''}
          <div class="aw-holo-k">3D POSITION (X, Y, Z) &amp; STACKING</div>
          <div class="aw-holo-xyz">
            <label class="ax-x">X<input id="holoPos_x" type="number" step="0.25" value="${sel.pos[0]}" oninput="Assimilis3DWorld.setPos('${sel.id}',0,this.value)"></label>
            <label class="ax-y">Y<input id="holoPos_y" type="number" step="0.25" value="${sel.pos[1]}" oninput="Assimilis3DWorld.setPos('${sel.id}',1,this.value)"></label>
            <label class="ax-z">Z<input id="holoPos_z" type="number" step="0.25" value="${sel.pos[2]}" oninput="Assimilis3DWorld.setPos('${sel.id}',2,this.value)"></label>
          </div>
          <div class="aw-holo-row-btns">
            <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.stackSelectedOnPrevious()">⬆ Stack On Top</button>
            <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.setScale('${sel.id}', ${Math.min(3, +(sel.scale + 0.15).toFixed(2))})">Scale +</button>
            <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.setScale('${sel.id}', ${Math.max(0.3, +(sel.scale - 0.15).toFixed(2))})">Scale −</button>
          </div>
          <label class="aw-holo-slider"><span>Rotate Y</span><input type="range" min="-180" max="180" step="5" value="${sel.rot[1]}" oninput="Assimilis3DWorld.setRot('${sel.id}',1,this.value)"><b>${Math.round(sel.rot[1])}°</b></label>`;

      if (sel.kind !== 'chart2d') {
        html += `
          <label class="aw-holo-slider"><span>Explode</span><input type="range" min="0" max="100" step="1" value="${Math.round(sel.explode * 100)}" oninput="Assimilis3DWorld.setExplode('${sel.id}',this.value)"><b>${Math.round(sel.explode * 100)}%</b></label>
          <div class="aw-holo-k">LASER CROSS-SECTION</div>
          <div class="aw-holo-row-btns">
            <button type="button" class="aw-holo-chip${!sel.clipEnabled ? ' on' : ''}" onclick="Assimilis3DWorld.setClip('${sel.id}',false,'${sel.clipAxis}')">OFF</button>
            <button type="button" class="aw-holo-chip${sel.clipEnabled && sel.clipAxis === 'x' ? ' on' : ''}" onclick="Assimilis3DWorld.setClip('${sel.id}',true,'x')">X</button>
            <button type="button" class="aw-holo-chip${sel.clipEnabled && sel.clipAxis === 'y' ? ' on' : ''}" onclick="Assimilis3DWorld.setClip('${sel.id}',true,'y')">Y</button>
            <button type="button" class="aw-holo-chip${sel.clipEnabled && sel.clipAxis === 'z' ? ' on' : ''}" onclick="Assimilis3DWorld.setClip('${sel.id}',true,'z')">Z</button>
          </div>
          ${sel.clipEnabled ? `<label class="aw-holo-slider"><span>Plane</span><input type="range" min="-1.6" max="1.6" step="0.05" value="${sel.clipVal}" oninput="Assimilis3DWorld.setClipVal('${sel.id}',this.value)"><b>${Number(sel.clipVal).toFixed(2)}</b></label>` : ''}
          <div class="aw-holo-row-btns" style="margin-top:6px">
            <button type="button" class="aw-holo-chip${sel.showSolid ? ' on' : ''}" onclick="Assimilis3DWorld.toggleFlag('${sel.id}','showSolid')">Glass Solid</button>
            <button type="button" class="aw-holo-chip${sel.showWire ? ' on' : ''}" onclick="Assimilis3DWorld.toggleFlag('${sel.id}','showWire')">Wireframe</button>
          </div>`;

        // Part Tree
        if (parts.length) {
          html += `<div class="aw-holo-k">PART TREE (CLICK TO ISOLATE)</div><div class="aw-holo-parts">`;
          parts.forEach((p, idx) => {
            const pOn = sel.selectedPartId === p.id ? ' on' : '';
            html += `<button type="button" class="aw-holo-part${pOn}" onclick="Assimilis3DWorld.selectPart('${sel.id}','${escHtml(p.id)}')"><span>${String(idx + 1).padStart(2, '0')}</span> ${escHtml(p.name || p.id)}</button>`;
          });
          html += `</div>`;
        }

        // Live Parametric Sliders from AssimilisCAD
        const presetSpec = CAD && typeof CAD.getPreset === 'function' ? CAD.getPreset(sel.cadPreset) : null;
        if (presetSpec && Array.isArray(presetSpec.params) && presetSpec.params.length) {
          html += `<div class="aw-holo-k">PARAMETRIC CAD CONTROLS</div>`;
          presetSpec.params.forEach((pr) => {
            const cur = sel.cadParams && sel.cadParams[pr.key] != null ? sel.cadParams[pr.key] : pr.def;
            html += `<label class="aw-holo-slider"><span>${escHtml(pr.label || pr.key)}</span><input type="range" min="${pr.min}" max="${pr.max}" step="${pr.step || 1}" value="${cur}" oninput="Assimilis3DWorld.setCadParam('${sel.id}','${pr.key}',this.value)"><b>${cur}</b></label>`;
          });
        }

        html += `
          <div class="aw-holo-k">CAD EXPORT</div>
          <div class="aw-holo-row-btns">
            <button type="button" class="aw-holo-chip on" onclick="Assimilis3DWorld.exportSelected('stl')">⬇ Export .STL</button>
            <button type="button" class="aw-holo-chip" onclick="Assimilis3DWorld.exportSelected('obj')">⬇ Export .OBJ</button>
          </div>`;
      } else {
        // 2D Chart controls
        const cfg = sel.chart2d || { kind: 'bar', raw: 'Q1,24\nQ2,48\nQ3,76\nQ4,94' };
        html += `
          <div class="aw-holo-k">2D CHART TYPE</div>
          <div class="aw-holo-row-btns">
            ${['bar', 'line', 'area', 'scatter', 'donut', 'radar'].map((k) => `<button type="button" class="aw-holo-chip${cfg.kind === k ? ' on' : ''}" onclick="Assimilis3DWorld.setChartKind('${sel.id}','${k}')">${k}</button>`).join('')}
          </div>
          <div class="aw-holo-k">DATA (CSV / LABEL,VALUE)</div>
          <textarea class="aw-holo-ta" rows="4" oninput="Assimilis3DWorld.setChartRaw('${sel.id}',this.value)">${escHtml(cfg.raw || '')}</textarea>`;
      }

      html += `</div>`;
    }

    host.innerHTML = html;
  }

  // ---- Init ----
  function init() {
    vpEl = document.getElementById('worldViewport');
    if (!vpEl) return;

    glCanvas = document.getElementById('world3dCanvas');
    if (!glCanvas) {
      glCanvas = document.createElement('canvas');
      glCanvas.id = 'world3dCanvas';
      glCanvas.className = 'aw-world3d-canvas';
      vpEl.insertBefore(glCanvas, vpEl.querySelector('#worldPlane') || null);
    }

    ovCanvas = document.getElementById('world3dOverlay');
    if (!ovCanvas) {
      ovCanvas = document.createElement('canvas');
      ovCanvas.id = 'world3dOverlay';
      ovCanvas.className = 'aw-world3d-overlay';
      vpEl.insertBefore(ovCanvas, vpEl.querySelector('#worldPlane') || null);
    }

    chartsLayer = document.getElementById('world3dChartsLayer');
    if (!chartsLayer) {
      chartsLayer = document.createElement('div');
      chartsLayer.id = 'world3dChartsLayer';
      chartsLayer.className = 'aw-world3d-charts';
      vpEl.insertBefore(chartsLayer, vpEl.querySelector('#worldPlane') || null);
    }

    ovCtx = ovCanvas.getContext('2d', { alpha: true });
    try {
      gl = glCanvas.getContext('webgl2', {
        alpha: true, antialias: true, depth: true, premultipliedAlpha: false, powerPreference: 'high-performance'
      });
      if (gl) {
        faceProg = linkProg(gl, WORLD_FACE_VS, WORLD_FACE_FS);
        edgeProg = linkProg(gl, WORLD_EDGE_VS, WORLD_EDGE_FS);
        if (faceProg && edgeProg) {
          fLoc = {
            uViewProj: gl.getUniformLocation(faceProg, 'uViewProj'),
            uObjPos: gl.getUniformLocation(faceProg, 'uObjPos'),
            uObjRot: gl.getUniformLocation(faceProg, 'uObjRot'),
            uObjScale: gl.getUniformLocation(faceProg, 'uObjScale'),
            uPartOffset: gl.getUniformLocation(faceProg, 'uPartOffset'),
            uCamPos: gl.getUniformLocation(faceProg, 'uCamPos'),
            uColor: gl.getUniformLocation(faceProg, 'uColor'),
            uHot: gl.getUniformLocation(faceProg, 'uHot'),
            uFlat: gl.getUniformLocation(faceProg, 'uFlat'),
            uHighlight: gl.getUniformLocation(faceProg, 'uHighlight'),
            uDim: gl.getUniformLocation(faceProg, 'uDim'),
            uAlpha: gl.getUniformLocation(faceProg, 'uAlpha'),
            uClipAxis: gl.getUniformLocation(faceProg, 'uClipAxis'),
            uClipVal: gl.getUniformLocation(faceProg, 'uClipVal'),
            uClipOn: gl.getUniformLocation(faceProg, 'uClipOn')
          };
          eLoc = {
            uViewProj: gl.getUniformLocation(edgeProg, 'uViewProj'),
            uObjPos: gl.getUniformLocation(edgeProg, 'uObjPos'),
            uObjRot: gl.getUniformLocation(edgeProg, 'uObjRot'),
            uObjScale: gl.getUniformLocation(edgeProg, 'uObjScale'),
            uPartOffset: gl.getUniformLocation(edgeProg, 'uPartOffset'),
            uColor: gl.getUniformLocation(edgeProg, 'uColor'),
            uAlpha: gl.getUniformLocation(edgeProg, 'uAlpha'),
            uDim: gl.getUniformLocation(edgeProg, 'uDim'),
            uClipAxis: gl.getUniformLocation(edgeProg, 'uClipAxis'),
            uClipVal: gl.getUniformLocation(edgeProg, 'uClipVal'),
            uClipOn: gl.getUniformLocation(edgeProg, 'uClipOn')
          };
        }
      }
    } catch (_) { gl = null; }

    bindViewportInteractions();
    window.addEventListener('resize', requestRender, { passive: true });
    try {
      const mo = new MutationObserver(() => requestRender());
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-core-theme'] });
    } catch (_) {}

    loadScene('default');
  }

  const API = {
    init,
    loadScene,
    saveScene,
    addItem,
    removeItem,
    clearAll,
    selectItem,
    focusItem,
    updateItem,
    resetCamera,
    stackSelectedOnPrevious,
    exportSelected,
    handlePrompt,
    renderInspector,
    requestRender,
    count() { return state3d.items.length; },
    getItems() { return state3d.items.slice(); },
    getSelected() { return state3d.items.find((x) => x.id === state3d.selectedId) || null; },
    syncWorldCamera(cam) {
      if (!cam) return;
      if (typeof cam.zoom === 'number') {
        state3d.cam.dist = Math.max(2.4, Math.min(22, 7.4 / Math.max(0.35, cam.zoom)));
      }
      requestRender();
    },
    setPos(id, idx, val) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      const n = parseFloat(val);
      if (!Number.isFinite(n)) return;
      it.pos[idx] = n;
      saveScene();
      updateInspectorTransformReadout(it);
      requestRender();
    },
    setRot(id, idx, val) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      it.rot[idx] = parseFloat(val) || 0;
      saveScene();
      renderInspector();
      requestRender();
    },
    setScale(id, val) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      it.scale = Math.max(0.2, Math.min(4, parseFloat(val) || 1));
      saveScene();
      renderInspector();
      requestRender();
    },
    setExplode(id, pct) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      it.explode = Math.max(0, Math.min(1, (parseFloat(pct) || 0) / 100));
      saveScene();
      renderInspector();
      requestRender();
    },
    setClip(id, enabled, axis) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      it.clipEnabled = !!enabled;
      if (axis) it.clipAxis = axis;
      saveScene();
      renderInspector();
      requestRender();
    },
    setClipVal(id, val) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      it.clipVal = parseFloat(val) || 0;
      saveScene();
      renderInspector();
      requestRender();
    },
    toggleFlag(id, key) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      it[key] = !it[key];
      saveScene();
      renderInspector();
      requestRender();
    },
    selectPart(id, partId) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      it.selectedPartId = it.selectedPartId === partId ? '' : partId;
      saveScene();
      renderInspector();
      requestRender();
    },
    setCadParam(id, key, val) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      it.cadParams = Object.assign({}, it.cadParams || {}, { [key]: parseFloat(val) });
      saveScene();
      renderInspector();
      requestRender();
    },
    setChartKind(id, kind) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      it.chart2d = Object.assign({ raw: 'Q1,24\nQ2,48\nQ3,76\nQ4,94' }, it.chart2d || {}, { kind });
      saveScene();
      renderInspector();
      requestRender();
    },
    setChartRaw(id, raw) {
      const it = state3d.items.find((x) => x.id === id);
      if (!it) return;
      it.chart2d = Object.assign({ kind: 'bar' }, it.chart2d || {}, { raw });
      saveScene();
      requestRender();
    }
  };

  window.Assimilis3DWorld = API;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
