/* ==========================================================================
   Assimilis Holo WebGL2 GPU Renderer (25,000+ Particles & CAD Wireframes)
   Renders hardware-accelerated 3D holographic point clouds + sharp CAD
   wireframe edges beneath Holo Studio's 2D vector annotations & HUD rings.
   Gracefully falls back to Canvas 2D when WebGL2 is unavailable.
   Respects Graphite flat theme (zero glow, standard alpha blend).
   ========================================================================== */
(function (root) {
  'use strict';
  if (root && root.AssimilisHoloWebGL) return;

  const PT_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aSize;
layout(location = 2) in vec4 aColor;

uniform vec2 uRes;
uniform vec2 uCenter;
uniform float uScale;
uniform float uCamF;
uniform float uDpr;

out vec4 vColor;
out float vDepth;

void main() {
  float persp = uCamF / max(0.35, (uCamF + aPos.z));
  float sx = uCenter.x + aPos.x * uScale * persp;
  float sy = uCenter.y + aPos.y * uScale * persp;
  float ndcX = (sx / uRes.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (sy / uRes.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, clamp(aPos.z * 0.25, -0.95, 0.95), 1.0);
  gl_PointSize = clamp(aSize * persp * uDpr, 1.25, 22.0);
  vColor = aColor;
  vDepth = clamp(0.58 - aPos.z * 0.44, 0.0, 1.0);
}`;

  const PT_FS = `#version 300 es
precision mediump float;
in vec4 vColor;
in float vDepth;
uniform float uFlat;
uniform float uSharp;
out vec4 outColor;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float mask;
  if (uFlat > 0.5 || uSharp > 0.5) {
    // Crisp zero-glow disc for Graphite flat look & True-Color photo detail
    mask = 1.0 - smoothstep(0.58, 1.0, r2);
    outColor = vec4(vColor.rgb, vColor.a * mask);
  } else {
    // Soft glowing holographic core + halo
    float core = exp(-r2 * 6.8);
    float halo = exp(-r2 * 2.3) * 0.48;
    float alpha = clamp((core + halo) * vColor.a, 0.0, 1.0);
    vec3 rgb = mix(vColor.rgb, vec3(1.0), core * 0.32 * vDepth);
    outColor = vec4(rgb, alpha);
  }
}`;

  const WIRE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aAccent;

uniform vec2 uRes;
uniform vec2 uCenter;
uniform float uScale;
uniform float uCamF;
uniform float uYaw;
uniform float uPitch;
uniform float uRoll;

out float vAccent;
out float vDepth;

void main() {
  float cr = cos(uRoll), sr = sin(uRoll);
  vec3 p = aPos;
  if (abs(uRoll) > 0.0001) {
    p = vec3(p.x * cr - p.y * sr, p.x * sr + p.y * cr, p.z);
  }
  float cy = cos(uYaw), sy = sin(uYaw);
  float cp = cos(uPitch), sp = sin(uPitch);
  float x1 = p.x * cy + p.z * sy;
  float z1 = -p.x * sy + p.z * cy;
  float y2 = p.y * cp - z1 * sp;
  float z2 = p.y * sp + z1 * cp;
  float persp = uCamF / max(0.35, (uCamF + z2));
  float sx = uCenter.x + x1 * uScale * persp;
  float sy2 = uCenter.y + y2 * uScale * persp;
  float ndcX = (sx / uRes.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (sy2 / uRes.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, clamp(z2 * 0.25, -0.95, 0.95), 1.0);
  vAccent = aAccent;
  vDepth = clamp(0.58 - z2 * 0.44, 0.0, 1.0);
}`;

  const WIRE_FS = `#version 300 es
precision mediump float;
in float vAccent;
in float vDepth;
uniform vec3 uLine;
uniform vec3 uGlow;
uniform float uFlat;
out vec4 outColor;

void main() {
  vec3 rgb = mix(uLine, uGlow, step(0.5, vAccent));
  float baseA = uFlat > 0.5 ? mix(0.42, 0.72, step(0.5, vAccent)) : mix(0.28, 0.54, step(0.5, vAccent));
  float a = baseA * (0.48 + 0.52 * vDepth);
  outColor = vec4(rgb, a);
}`;

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function link(gl, vsSrc, fsSrc) {
    const vs = compile(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) { if (vs) gl.deleteShader(vs); if (fs) gl.deleteShader(fs); return null; }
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

  function createRenderer(canvas) {
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        depth: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance'
      });
    } catch (_) { gl = null; }
    if (!gl) return null;

    const ptProg = link(gl, PT_VS, PT_FS);
    const wireProg = link(gl, WIRE_VS, WIRE_FS);
    if (!ptProg || !wireProg) {
      if (ptProg) gl.deleteProgram(ptProg);
      if (wireProg) gl.deleteProgram(wireProg);
      return null;
    }

    // Particle VAO/VBO (interleaved 8 floats per particle: x,y,z,size,r,g,b,a)
    const ptVao = gl.createVertexArray();
    const ptVbo = gl.createBuffer();
    gl.bindVertexArray(ptVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, ptVbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);

    // Wireframe VAO/VBO (4 floats per vertex: x,y,z,accent)
    const wireVao = gl.createVertexArray();
    const wireVbo = gl.createBuffer();
    gl.bindVertexArray(wireVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, wireVbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
    gl.bindVertexArray(null);

    const ptLoc = {
      uRes: gl.getUniformLocation(ptProg, 'uRes'),
      uCenter: gl.getUniformLocation(ptProg, 'uCenter'),
      uScale: gl.getUniformLocation(ptProg, 'uScale'),
      uCamF: gl.getUniformLocation(ptProg, 'uCamF'),
      uDpr: gl.getUniformLocation(ptProg, 'uDpr'),
      uFlat: gl.getUniformLocation(ptProg, 'uFlat'),
      uSharp: gl.getUniformLocation(ptProg, 'uSharp')
    };
    const wireLoc = {
      uRes: gl.getUniformLocation(wireProg, 'uRes'),
      uCenter: gl.getUniformLocation(wireProg, 'uCenter'),
      uScale: gl.getUniformLocation(wireProg, 'uScale'),
      uCamF: gl.getUniformLocation(wireProg, 'uCamF'),
      uYaw: gl.getUniformLocation(wireProg, 'uYaw'),
      uPitch: gl.getUniformLocation(wireProg, 'uPitch'),
      uRoll: gl.getUniformLocation(wireProg, 'uRoll'),
      uLine: gl.getUniformLocation(wireProg, 'uLine'),
      uGlow: gl.getUniformLocation(wireProg, 'uGlow'),
      uFlat: gl.getUniformLocation(wireProg, 'uFlat')
    };

    let packed = new Float32Array(0);
    let ptVboCapFloats = 0;
    let uploadedWireVer = -1;
    let wireVertCount = 0;
    let cssW = 1, cssH = 1, curDpr = 1;
    let lost = false;

    const onLost = (e) => { e.preventDefault(); lost = true; };
    const onRestored = () => { lost = false; uploadedWireVer = -1; ptVboCapFloats = 0; };
    canvas.addEventListener('webglcontextlost', onLost, false);
    canvas.addEventListener('webglcontextrestored', onRestored, false);

    function resize(w, h, dpr) {
      if (lost) return;
      cssW = Math.max(1, w);
      cssH = Math.max(1, h);
      curDpr = Math.max(1, Math.min(2, dpr || 1));
      const pw = Math.round(cssW * curDpr);
      const ph = Math.round(cssH * curDpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function render(buf, C, v, ballR) {
      if (lost || !buf || !C) return false;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);

      const isFlat = !!C.flat;
      const useTrue = !!buf.useTrueColor;
      const lineR = C.line[0] / 255, lineG = C.line[1] / 255, lineB = C.line[2] / 255;
      const glowR = C.glow[0] / 255, glowG = C.glow[1] / 255, glowB = C.glow[2] / 255;
      const hotR  = C.hot[0]  / 255, hotG  = C.hot[1]  / 255, hotB  = C.hot[2]  / 255;

      // 1. CAD Wireframe pass (underneath particles)
      if (buf.wire && buf.wire.length >= 8) {
        if (buf.wireVersion !== uploadedWireVer) {
          gl.bindBuffer(gl.ARRAY_BUFFER, wireVbo);
          gl.bufferData(gl.ARRAY_BUFFER, buf.wire, gl.STATIC_DRAW);
          wireVertCount = Math.floor(buf.wire.length / 4);
          uploadedWireVer = buf.wireVersion;
        }
        if (wireVertCount >= 2) {
          gl.blendFunc(gl.SRC_ALPHA, isFlat ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
          gl.useProgram(wireProg);
          gl.bindVertexArray(wireVao);
          gl.uniform2f(wireLoc.uRes, cssW, cssH);
          gl.uniform2f(wireLoc.uCenter, v.cx, v.cy);
          gl.uniform1f(wireLoc.uScale, ballR);
          gl.uniform1f(wireLoc.uCamF, buf.view.camF || 3.1);
          gl.uniform1f(wireLoc.uYaw, buf.view.yaw || 0);
          gl.uniform1f(wireLoc.uPitch, buf.view.pitch || 0);
          gl.uniform1f(wireLoc.uRoll, buf.gearRoll || 0);
          gl.uniform3f(wireLoc.uLine, lineR, lineG, lineB);
          gl.uniform3f(wireLoc.uGlow, glowR, glowG, glowB);
          gl.uniform1f(wireLoc.uFlat, isFlat ? 1.0 : 0.0);
          gl.drawArrays(gl.LINES, 0, wireVertCount);
        }
      }

      // 2. Particle point-sprite pass (up to 25,000+ particles in 1 GPU draw call)
      const N = buf.count;
      if (packed.length < N * 8) packed = new Float32Array(N * 8);
      const { px, py, pz, pSize, pTint, pAccent, pScout, pHasColor, pR, pG, pB } = buf;
      const isGlyph = !!buf.isGlyph;
      const isText = !!buf.isText;
      const isImage = buf.mode === 'image';
      const isMesh = buf.mode === 'mesh';
      const hasWire = !!(buf.wire && buf.wire.length >= 8 && !isMesh);
      // Adapt point sprite diameter cleanly across 1,200 -> 25,000 density
      const densScale = N >= 18000 ? 0.52 : (N >= 6000 ? (hasWire ? 0.54 : 0.72) : 1.0);
      const modeScale = isText ? 0.64 : (isImage ? 0.76 : (isMesh ? 0.72 : (buf.is3D ? 0.74 : 0.86)));
      const spriteBoost = (isFlat || useTrue) ? 1.45 : 2.75;
      const szUnit = Math.max(0.82, Math.min(2.10, ballR / 52)) * modeScale * densScale * spriteBoost;
      const alphaScale = (isFlat || useTrue)
        ? (hasWire && N >= 6000 ? 0.78 : 0.94)
        : (N >= 18000 ? 0.48 : (N >= 6000 ? (hasWire ? 0.42 : 0.68) : 0.88));

      for (let i = 0; i < N; i += 1) {
        const z = pz[i];
        const depth = Math.max(0, Math.min(1, 0.58 - z * 0.44));
        const scoutDim = (isGlyph && pScout[i]) ? 0.30 : 1.0;
        const isAcc = isGlyph && pAccent[i];
        const tint = pTint[i];
        let r, g, b;
        if (useTrue && pHasColor[i]) {
          r = pR[i] / 255; g = pG[i] / 255; b = pB[i] / 255;
        } else if (isAcc || depth > 0.82 || tint === 0) {
          r = hotR; g = hotG; b = hotB;
        } else if (tint === 1) {
          r = glowR; g = glowG; b = glowB;
        } else {
          r = lineR; g = lineG; b = lineB;
        }
        const o = i * 8;
        packed[o]     = px[i];
        packed[o + 1] = py[i];
        packed[o + 2] = z;
        packed[o + 3] = szUnit * pSize[i] * (0.60 + 0.52 * depth);
        packed[o + 4] = r;
        packed[o + 5] = g;
        packed[o + 6] = b;
        packed[o + 7] = Math.min(1.0, (0.28 + 0.70 * depth) * scoutDim * alphaScale);
      }

      gl.blendFunc(gl.SRC_ALPHA, (isFlat || useTrue) ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
      gl.useProgram(ptProg);
      gl.bindVertexArray(ptVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, ptVbo);
      const neededFloats = N * 8;
      if (neededFloats > ptVboCapFloats) {
        ptVboCapFloats = Math.max(neededFloats, ptVboCapFloats * 2, 16384);
        gl.bufferData(gl.ARRAY_BUFFER, ptVboCapFloats * 4, gl.STREAM_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, packed.subarray(0, neededFloats));
      gl.uniform2f(ptLoc.uRes, cssW, cssH);
      gl.uniform2f(ptLoc.uCenter, v.cx, v.cy);
      gl.uniform1f(ptLoc.uScale, ballR);
      gl.uniform1f(ptLoc.uCamF, buf.view.camF || 3.1);
      gl.uniform1f(ptLoc.uDpr, curDpr);
      gl.uniform1f(ptLoc.uFlat, isFlat ? 1.0 : 0.0);
      gl.uniform1f(ptLoc.uSharp, (useTrue || (isImage && N >= 6000)) ? 1.0 : 0.0);
      gl.drawArrays(gl.POINTS, 0, N);
      gl.bindVertexArray(null);
      return true;
    }

    function destroy() {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      try {
        gl.deleteVertexArray(ptVao); gl.deleteBuffer(ptVbo);
        gl.deleteVertexArray(wireVao); gl.deleteBuffer(wireVbo);
        gl.deleteProgram(ptProg); gl.deleteProgram(wireProg);
      } catch (_) {}
      lost = true;
    }

    return {
      isReady() { return !lost; },
      resize,
      render,
      destroy
    };
  }

  const AssimilisHoloWebGL = { createRenderer };
  if (typeof module !== 'undefined' && module.exports) module.exports = AssimilisHoloWebGL;
  if (root) root.AssimilisHoloWebGL = AssimilisHoloWebGL;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
