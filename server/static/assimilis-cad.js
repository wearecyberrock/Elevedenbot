/* ==========================================================================
   Assimilis Parametric CAD & 2D/3D Graph Kernel (`window.AssimilisCAD`)
   Zero-dependency geometry engine powering:
     - Detailed multi-part exploded 3D CAD assemblies (lathe, extrude, bevel,
       involute spur gears, 3D swept spline tubes, lofted aero shells, PCBs)
     - 3D Parametric Surface Graphs z = f(x,y) & 3D Multi-Series Bar Matrices
     - Normal 2D SVG Charts (Line, Bar, Area, Scatter, Donut) with CSV/JSON/Table input
     - Automatic crease-angle CAD wireframe extraction & per-vertex normals
     - Real ASCII .STL & multi-group .OBJ exporters + Reusable Part Library
   Same code on Desktop & VPS; respects Graphite flat styling.
   ========================================================================== */
(function (root) {
  'use strict';

  const TAU = Math.PI * 2;
  const LIB_KEY = 'assimilis_cad_part_library_v1';

  // ---- Vector & Mesh Math Helpers -----------------------------------------
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function norm(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }

  function faceNormal(verts, f) {
    const a = verts[f[0]], b = verts[f[1]], c = verts[f[2]];
    if (!a || !b || !c) return [0, 1, 0];
    return norm(cross(sub(b, a), sub(c, a)));
  }

  function triangulateFaces(faces) {
    const tris = [];
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      if (!f || f.length < 3) continue;
      for (let k = 1; k < f.length - 1; k++) {
        tris.push([f[0], f[k], f[k + 1]]);
      }
    }
    return tris;
  }

  /**
   * Extract clean engineering crease edges (edges where adjacent faces meet at > angleDeg,
   * or open boundary edges), avoiding ugly diagonal triangulation clutter.
   */
  function extractCreaseEdges(verts, faces, angleDeg) {
    const cosThresh = Math.cos(((angleDeg == null ? 22 : angleDeg) * Math.PI) / 180);
    const edgeMap = new Map();
    const normals = faces.map((f) => faceNormal(verts, f));
    for (let fi = 0; fi < faces.length; fi++) {
      const f = faces[fi];
      if (!f || f.length < 2) continue;
      for (let i = 0; i < f.length; i++) {
        const a = f[i], b = f[(i + 1) % f.length];
        if (a === b) continue;
        const lo = a < b ? a : b, hi = a < b ? b : a;
        const key = lo + ':' + hi;
        const prev = edgeMap.get(key);
        if (!prev) edgeMap.set(key, { a: lo, b: hi, f0: fi, f1: -1 });
        else if (prev.f1 === -1) prev.f1 = fi;
      }
    }
    const edges = [];
    edgeMap.forEach((e) => {
      if (e.f1 === -1) {
        edges.push([e.a, e.b]);
      } else {
        const d = dot(normals[e.f0], normals[e.f1]);
        if (d < cosThresh) edges.push([e.a, e.b]);
      }
    });
    return edges;
  }

  function finalizeMesh(verts, faces, explicitEdges, creaseDeg) {
    const tris = triangulateFaces(faces);
    const edges = Array.isArray(explicitEdges) && explicitEdges.length
      ? explicitEdges
      : extractCreaseEdges(verts, faces, creaseDeg);
    return { verts, faces, tris, edges };
  }

  // ---- Transform & Composition Utilities ----------------------------------
  function translate(mesh, dx, dy, dz) {
    const verts = mesh.verts.map((v) => [v[0] + dx, v[1] + dy, v[2] + dz]);
    return {
      verts,
      faces: mesh.faces.map((f) => f.slice()),
      tris: mesh.tris.map((t) => t.slice()),
      edges: mesh.edges.map((e) => e.slice())
    };
  }

  function scale(mesh, sx, sy, sz) {
    const ay = sy == null ? sx : sy;
    const az = sz == null ? sx : sz;
    const verts = mesh.verts.map((v) => [v[0] * sx, v[1] * ay, v[2] * az]);
    return {
      verts,
      faces: mesh.faces.map((f) => f.slice()),
      tris: mesh.tris.map((t) => t.slice()),
      edges: mesh.edges.map((e) => e.slice())
    };
  }

  function rotate(mesh, rx, ry, rz) {
    const cx = Math.cos(rx || 0), sx = Math.sin(rx || 0);
    const cy = Math.cos(ry || 0), sy = Math.sin(ry || 0);
    const cz = Math.cos(rz || 0), sz = Math.sin(rz || 0);
    const verts = mesh.verts.map(([x, y, z]) => {
      // Rx
      let y1 = y * cx - z * sx, z1 = y * sx + z * cx, x1 = x;
      // Ry
      let x2 = x1 * cy + z1 * sy, z2 = -x1 * sy + z1 * cy, y2 = y1;
      // Rz
      let x3 = x2 * cz - y2 * sz, y3 = x2 * sz + y2 * cz, z3 = z2;
      return [x3, y3, z3];
    });
    return {
      verts,
      faces: mesh.faces.map((f) => f.slice()),
      tris: mesh.tris.map((t) => t.slice()),
      edges: mesh.edges.map((e) => e.slice())
    };
  }

  function mirrorX(mesh) {
    const verts = mesh.verts.map((v) => [-v[0], v[1], v[2]]);
    const faces = mesh.faces.map((f) => f.slice().reverse());
    return finalizeMesh(verts, faces, mesh.edges.map((e) => e.slice()));
  }

  function merge(meshes) {
    const verts = [], faces = [], tris = [], edges = [];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      if (!m || !m.verts || !m.verts.length) continue;
      const off = verts.length;
      for (let v = 0; v < m.verts.length; v++) verts.push(m.verts[v]);
      for (let f = 0; f < m.faces.length; f++) faces.push(m.faces[f].map((idx) => idx + off));
      for (let t = 0; t < m.tris.length; t++) tris.push([m.tris[t][0] + off, m.tris[t][1] + off, m.tris[t][2] + off]);
      for (let e = 0; e < m.edges.length; e++) edges.push([m.edges[e][0] + off, m.edges[e][1] + off]);
    }
    return { verts, faces, tris, edges };
  }

  function radialArray(count, radius, builderFn) {
    const list = [];
    const n = Math.max(1, Math.round(count));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const m = builderFn(i, a, n);
      if (!m) continue;
      const placed = translate(rotate(m, 0, -a, 0), Math.cos(a) * radius, 0, Math.sin(a) * radius);
      list.push(placed);
    }
    return merge(list);
  }

  function gridArray(nx, nz, sx, sz, builderFn) {
    const list = [];
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        const m = builderFn(ix, iz);
        if (!m) continue;
        const x = (ix - (nx - 1) * 0.5) * sx;
        const z = (iz - (nz - 1) * 0.5) * sz;
        list.push(translate(m, x, 0, z));
      }
    }
    return merge(list);
  }

  // ---- Core 3D CAD Primitives & Builders ----------------------------------
  function box(w, h, d) {
    const hx = (w || 1) * 0.5, hy = (h || 1) * 0.5, hz = (d || 1) * 0.5;
    const verts = [
      [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz],
      [-hx,  hy, -hz], [hx,  hy, -hz], [hx,  hy, hz], [-hx,  hy, hz]
    ];
    const faces = [
      [0, 3, 2, 1], [4, 5, 6, 7],
      [0, 1, 5, 4], [2, 3, 7, 6],
      [1, 2, 6, 5], [3, 0, 4, 7]
    ];
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    return finalizeMesh(verts, faces, edges);
  }

  function bevelBox(w, h, d, bevel) {
    const b = Math.min((bevel || 0.05), Math.min(w, h, d) * 0.28);
    if (b <= 0.001) return box(w, h, d);
    const hx = w * 0.5, hy = h * 0.5, hz = d * 0.5;
    const ix = hx - b, iy = hy - b, iz = hz - b;
    const rings = [
      [[-ix, -hy, -iz], [ix, -hy, -iz], [ix, -hy, iz], [-ix, -hy, iz]],
      [[-hx, -iy, -iz], [-ix, -iy, -hz], [ix, -iy, -hz], [hx, -iy, -iz], [hx, -iy, iz], [ix, -iy, hz], [-ix, -iy, hz], [-hx, -iy, iz]],
      [[-hx,  iy, -iz], [-ix,  iy, -hz], [ix,  iy, -hz], [hx,  iy, -iz], [hx,  iy, iz], [ix,  iy, hz], [-ix,  iy, hz], [-hx,  iy, iz]],
      [[-ix,  hy, -iz], [ix,  hy, -iz], [ix,  hy, iz], [-ix,  hy, iz]]
    ];
    // Loft clean octagonal chamfered prism
    const ring8 = (rx, rz, y) => [
      [-rx, y, -rz + b], [-rx + b, y, -rz], [rx - b, y, -rz], [rx, y, -rz + b],
      [rx, y, rz - b], [rx - b, y, rz], [-rx + b, y, rz], [-rx, y, rz - b]
    ];
    return loft([
      ring8(hx - b * 0.65, hz - b * 0.65, -hy),
      ring8(hx, hz, -iy),
      ring8(hx, hz, iy),
      ring8(hx - b * 0.65, hz - b * 0.65, hy)
    ], true);
  }

  function cylinder(rTop, rBot, h, segs, capped) {
    const n = Math.max(6, Math.round(segs || 20));
    const rt = rTop == null ? 0.5 : rTop;
    const rb = rBot == null ? rt : rBot;
    const hy = (h || 1) * 0.5;
    const verts = [], faces = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const c = Math.cos(a), s = Math.sin(a);
      verts.push([c * rb, -hy, s * rb]);
      verts.push([c * rt,  hy, s * rt]);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push([i * 2, j * 2, j * 2 + 1, i * 2 + 1]);
    }
    if (capped !== false) {
      const cBot = verts.length; verts.push([0, -hy, 0]);
      const cTop = verts.length; verts.push([0,  hy, 0]);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        if (rb > 0.001) faces.push([cBot, j * 2, i * 2]);
        if (rt > 0.001) faces.push([cTop, i * 2 + 1, j * 2 + 1]);
      }
    }
    return finalizeMesh(verts, faces, null, 24);
  }

  function cone(r, h, segs) {
    return cylinder(0.002, r, h, segs, true);
  }

  function sphere(r, rings, segs) {
    const nr = Math.max(6, Math.round(rings || 12));
    const ns = Math.max(8, Math.round(segs || 20));
    const rad = r || 0.5;
    const verts = [], faces = [], edges = [];
    for (let ir = 0; ir <= nr; ir++) {
      const phi = (ir / nr) * Math.PI;
      const y = Math.cos(phi) * rad;
      const rr = Math.sin(phi) * rad;
      for (let is = 0; is < ns; is++) {
        const th = (is / ns) * TAU;
        verts.push([Math.cos(th) * rr, y, Math.sin(th) * rr]);
      }
    }
    for (let ir = 0; ir < nr; ir++) {
      for (let is = 0; is < ns; is++) {
        const j = (is + 1) % ns;
        const a = ir * ns + is, b = ir * ns + j;
        const c = (ir + 1) * ns + j, d = (ir + 1) * ns + is;
        faces.push([a, b, c, d]);
        if (ir % 3 === 0) edges.push([a, b]);
        if (is % 4 === 0) edges.push([a, d]);
      }
    }
    return finalizeMesh(verts, faces, edges);
  }

  function torus(R, r, majorSegs, minorSegs) {
    const mj = Math.max(12, Math.round(majorSegs || 28));
    const mn = Math.max(6, Math.round(minorSegs || 12));
    const verts = [], faces = [], edges = [];
    for (let i = 0; i < mj; i++) {
      const u = (i / mj) * TAU;
      const cu = Math.cos(u), su = Math.sin(u);
      for (let j = 0; j < mn; j++) {
        const v = (j / mn) * TAU;
        const cv = Math.cos(v), sv = Math.sin(v);
        const rr = R + r * cv;
        verts.push([rr * cu, r * sv, rr * su]);
      }
    }
    for (let i = 0; i < mj; i++) {
      const ni = (i + 1) % mj;
      for (let j = 0; j < mn; j++) {
        const nj = (j + 1) % mn;
        const a = i * mn + j, b = ni * mn + j, c = ni * mn + nj, d = i * mn + nj;
        faces.push([a, b, c, d]);
        if (j % 3 === 0) edges.push([a, b]);
        if (i % 4 === 0) edges.push([a, d]);
      }
    }
    return finalizeMesh(verts, faces, edges);
  }

  function ring(rOut, rIn, h, segs) {
    const n = Math.max(8, Math.round(segs || 28));
    const hy = (h || 0.2) * 0.5;
    const verts = [], faces = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const c = Math.cos(a), s = Math.sin(a);
      verts.push(
        [c * rOut, -hy, s * rOut],
        [c * rOut,  hy, s * rOut],
        [c * rIn,   hy, s * rIn],
        [c * rIn,  -hy, s * rIn]
      );
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = i * 4, b = j * 4;
      faces.push(
        [a, b, b + 1, a + 1],
        [a + 1, b + 1, b + 2, a + 2],
        [a + 2, b + 2, b + 3, a + 3],
        [a + 3, b + 3, b, a]
      );
    }
    return finalizeMesh(verts, faces, null, 24);
  }

  /**
   * Involute-style parametric spur gear with central bore.
   */
  function gear(teeth, rRoot, rTip, depth, bore) {
    const t = Math.max(6, Math.round(teeth || 14));
    const steps = t * 4;
    const hy = (depth || 0.22) * 0.5;
    const rb = Math.max(0.04, Math.min((bore || 0.16), rRoot * 0.82));
    const verts = [], faces = [];
    // Outer toothed rim (top & bottom) + inner bore (top & bottom)
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * TAU;
      const ph = i % 4;
      const r = (ph === 1 || ph === 2) ? rTip : rRoot;
      const ca = Math.cos(a), sa = Math.sin(a);
      verts.push(
        [ca * r,  -hy, sa * r],
        [ca * r,   hy, sa * r],
        [ca * rb,  hy, sa * rb],
        [ca * rb, -hy, sa * rb]
      );
    }
    for (let i = 0; i < steps; i++) {
      const j = (i + 1) % steps;
      const a = i * 4, b = j * 4;
      faces.push(
        [a, b, b + 1, a + 1],
        [a + 1, b + 1, b + 2, a + 2],
        [a + 2, b + 2, b + 3, a + 3],
        [a + 3, b + 3, b, a]
      );
    }
    return finalizeMesh(verts, faces, null, 20);
  }

  /**
   * Smooth 360° revolved surface from 2D profile points [[r, y], ...].
   */
  function lathe(profile2D, segs, closedCap) {
    const n = Math.max(8, Math.round(segs || 24));
    const m = profile2D.length;
    if (m < 2) return box(0.2, 0.2, 0.2);
    const verts = [], faces = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const c = Math.cos(a), s = Math.sin(a);
      for (let k = 0; k < m; k++) {
        const r = Math.max(0.001, profile2D[k][0]);
        const y = profile2D[k][1];
        verts.push([c * r, y, s * r]);
      }
    }
    for (let i = 0; i < n; i++) {
      const ni = (i + 1) % n;
      for (let k = 0; k < m - 1; k++) {
        const a = i * m + k, b = ni * m + k, c = ni * m + k + 1, d = i * m + k + 1;
        faces.push([a, b, c, d]);
      }
    }
    if (closedCap) {
      const p0 = profile2D[0], p1 = profile2D[m - 1];
      if (p0[0] > 0.01) {
        const c0 = verts.length; verts.push([0, p0[1], 0]);
        for (let i = 0; i < n; i++) faces.push([c0, ((i + 1) % n) * m, i * m]);
      }
      if (p1[0] > 0.01) {
        const c1 = verts.length; verts.push([0, p1[1], 0]);
        for (let i = 0; i < n; i++) faces.push([c1, i * m + m - 1, ((i + 1) % n) * m + m - 1]);
      }
    }
    return finalizeMesh(verts, faces, null, 22);
  }

  /**
   * Extrude a 2D polygon [[x, z], ...] along Y by depth (with optional bevel).
   */
  function extrude(poly2D, depth, bevel) {
    const n = poly2D.length;
    if (n < 3) return box(0.2, depth || 0.2, 0.2);
    const hy = (depth || 0.2) * 0.5;
    const bev = Math.max(0, Math.min(bevel || 0, hy * 0.4));
    let cx = 0, cz = 0;
    poly2D.forEach((p) => { cx += p[0]; cz += p[1]; });
    cx /= n; cz /= n;
    const shrink = (p, f) => [cx + (p[0] - cx) * f, cz + (p[1] - cz) * f];
    const rings = bev > 0.002
      ? [
          poly2D.map((p) => { const s = shrink(p, 0.94); return [s[0], -hy, s[1]]; }),
          poly2D.map((p) => [p[0], -hy + bev, p[1]]),
          poly2D.map((p) => [p[0],  hy - bev, p[1]]),
          poly2D.map((p) => { const s = shrink(p, 0.94); return [s[0],  hy, s[1]]; })
        ]
      : [
          poly2D.map((p) => [p[0], -hy, p[1]]),
          poly2D.map((p) => [p[0],  hy, p[1]])
        ];
    return loft(rings, true);
  }

  /**
   * Loft across an array of 3D closed cross-section rings (same vertex count per ring).
   */
  function loft(rings, capEnds) {
    if (!rings || rings.length < 2) return box(0.2, 0.2, 0.2);
    const m = rings[0].length;
    const verts = [], faces = [];
    for (let r = 0; r < rings.length; r++) {
      for (let i = 0; i < m; i++) verts.push(rings[r][i].slice());
    }
    for (let r = 0; r < rings.length - 1; r++) {
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m;
        const a = r * m + i, b = r * m + j, c = (r + 1) * m + j, d = (r + 1) * m + i;
        faces.push([a, b, c, d]);
      }
    }
    if (capEnds) {
      const capRing = (ringIdx, rev) => {
        let cx = 0, cy = 0, cz = 0;
        const base = ringIdx * m;
        for (let i = 0; i < m; i++) {
          cx += verts[base + i][0]; cy += verts[base + i][1]; cz += verts[base + i][2];
        }
        const ci = verts.length;
        verts.push([cx / m, cy / m, cz / m]);
        for (let i = 0; i < m; i++) {
          const j = (i + 1) % m;
          faces.push(rev ? [ci, base + j, base + i] : [ci, base + i, base + j]);
        }
      };
      capRing(0, true);
      capRing(rings.length - 1, false);
    }
    return finalizeMesh(verts, faces, null, 22);
  }

  /**
   * 3D swept cylindrical tube along an arbitrary path of 3D points [[x,y,z], ...].
   */
  function tube(points3D, radius, radialSegs, closed) {
    if (!points3D || points3D.length < 2) return cylinder(radius || 0.05, radius || 0.05, 0.5, 8);
    const rs = Math.max(5, Math.round(radialSegs || 8));
    const rad = radius || 0.04;
    const rings = [];
    for (let i = 0; i < points3D.length; i++) {
      const prev = points3D[Math.max(0, i - 1)];
      const next = points3D[Math.min(points3D.length - 1, i + 1)];
      const tang = norm(sub(next, prev));
      const ref = Math.abs(tang[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u = norm(cross(tang, ref));
      const v = norm(cross(tang, u));
      const p = points3D[i];
      const ringPts = [];
      for (let j = 0; j < rs; j++) {
        const a = (j / rs) * TAU;
        const ca = Math.cos(a) * rad, sa = Math.sin(a) * rad;
        ringPts.push([
          p[0] + u[0] * ca + v[0] * sa,
          p[1] + u[1] * ca + v[1] * sa,
          p[2] + u[2] * ca + v[2] * sa
        ]);
      }
      rings.push(ringPts);
    }
    if (closed) rings.push(rings[0]);
    return loft(rings, !closed);
  }

  /**
   * 3D Parametric Surface z = f(u, v) or matrix[[z]] with crisp quad grid edges.
   */
  function surface(fnOrMatrix, gridX, gridZ, scaleX, scaleZ) {
    const sx = scaleX || 2.1, sz = scaleZ || 2.1;
    let nx, nz, sample;
    if (Array.isArray(fnOrMatrix) && Array.isArray(fnOrMatrix[0])) {
      nz = Math.max(2, fnOrMatrix.length - 1);
      nx = Math.max(2, fnOrMatrix[0].length - 1);
      let mn = Infinity, mx = -Infinity;
      fnOrMatrix.forEach((row) => row.forEach((v) => { const n = Number(v) || 0; if (n < mn) mn = n; if (n > mx) mx = n; }));
      const span = Math.max(1e-6, mx - mn);
      sample = (ix, iz) => ((Number(fnOrMatrix[iz][ix]) || 0) - mn) / span * 0.95 - 0.28;
    } else {
      nx = Math.max(6, Math.min(36, Math.round(gridX || 18)));
      nz = Math.max(6, Math.min(36, Math.round(gridZ || nx)));
      const fn = typeof fnOrMatrix === 'function' ? fnOrMatrix : ((u, v) => Math.cos(Math.hypot(u, v) * 3.5) * 0.4);
      sample = (ix, iz) => {
        const u = (ix / nx) * 2 - 1;
        const v = (iz / nz) * 2 - 1;
        const y = Number(fn(u, v));
        return Number.isFinite(y) ? Math.max(-1.2, Math.min(1.2, y)) : 0;
      };
    }
    const verts = [], faces = [], edges = [];
    for (let iz = 0; iz <= nz; iz++) {
      const z = ((iz / nz) - 0.5) * sz;
      for (let ix = 0; ix <= nx; ix++) {
        const x = ((ix / nx) - 0.5) * sx;
        verts.push([x, sample(ix, iz), z]);
      }
    }
    const stride = nx + 1;
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iz * stride + ix, b = a + 1, c = a + stride + 1, d = a + stride;
        faces.push([a, b, c, d]);
        edges.push([a, b], [a, d]);
        if (ix === nx - 1) edges.push([b, c]);
        if (iz === nz - 1) edges.push([d, c]);
      }
    }
    return finalizeMesh(verts, faces, edges);
  }

  /**
   * 3D Multi-Series Bar Matrix Graph.
   */
  function bars3d(matrix, opts) {
    const rows = Array.isArray(matrix) && matrix.length ? matrix : [[28, 52, 40, 78, 64], [45, 36, 68, 58, 92], [22, 61, 55, 84, 71]];
    const R = rows.length, C = Math.max(1, rows[0].length);
    const gap = Math.max(0.08, Math.min(0.45, (opts && opts.gap) || 0.22));
    const hScale = (opts && opts.heightScale) || 1.05;
    let maxV = 1;
    rows.forEach((r) => r.forEach((v) => { const n = Math.abs(Number(v) || 0); if (n > maxV) maxV = n; }));
    const spanX = 2.0, spanZ = 1.45;
    const cellX = spanX / C, cellZ = spanZ / R;
    const bw = cellX * (1 - gap), bd = cellZ * (1 - gap);
    const meshes = [];
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const val = Math.max(0.04, (Math.max(0, Number(rows[r][c]) || 0) / maxV) * hScale);
        const x = -spanX * 0.5 + (c + 0.5) * cellX;
        const z = -spanZ * 0.5 + (r + 0.5) * cellZ;
        meshes.push(translate(box(bw, val, bd), x, -0.45 + val * 0.5, z));
      }
    }
    return merge(meshes);
  }

  function datumPlane(w, d, y, divX, divZ) {
    const hx = (w || 2.3) * 0.5, hz = (d || 2.3) * 0.5;
    const nx = Math.max(2, divX || 6), nz = Math.max(2, divZ || 6);
    const verts = [], edges = [];
    for (let i = 0; i <= nx; i++) {
      const x = -hx + (i / nx) * w;
      const b = verts.length;
      verts.push([x, y, -hz], [x, y, hz]);
      edges.push([b, b + 1]);
    }
    for (let j = 0; j <= nz; j++) {
      const z = -hz + (j / nz) * d;
      const b = verts.length;
      verts.push([-hx, y, z], [hx, y, z]);
      edges.push([b, b + 1]);
    }
    return { verts, faces: [], tris: [], edges };
  }

  // ---- High-Detail Parametric CAD & 3D Graph Presets ----------------------
  const PRESETS = {
    'cad-motor': {
      id: 'cad-motor',
      name: 'Brushless Drone Motor (6-Part CAD)',
      category: 'cad',
      params: [
        { key: 'poles',   label: 'Stator Poles',  min: 6,    max: 24,   step: 2,    val: 12 },
        { key: 'statorR', label: 'Stator Radius', min: 0.45, max: 0.92, step: 0.04, val: 0.68 },
        { key: 'bellH',   label: 'Bell Height',   min: 0.34, max: 0.78, step: 0.04, val: 0.52 },
        { key: 'shaftR',  label: 'Shaft Radius',  min: 0.08, max: 0.22, step: 0.02, val: 0.13 }
      ],
      build(p) {
        const poles = Math.round(p.poles || 12);
        const sR = Number(p.statorR) || 0.68;
        const bH = Number(p.bellH) || 0.52;
        const shR = Number(p.shaftR) || 0.13;
        const bellR = sR + 0.17;

        // 1. Outer Magnetic Bell Housing (smooth lathed dome + side skirt + top spokes)
        const bellProfile = [
          [bellR, -bH * 0.45],
          [bellR,  bH * 0.36],
          [bellR - 0.08, bH * 0.52],
          [shR + 0.08, bH * 0.56],
          [shR + 0.08, bH * 0.44],
          [bellR - 0.09, bH * 0.36],
          [bellR - 0.06, -bH * 0.45]
        ];
        const bellMesh = lathe(bellProfile, 28, false);
        const ventRibs = radialArray(8, (bellR + shR) * 0.52, () => box(bellR - shR - 0.12, 0.05, 0.05));
        const bellFull = merge([bellMesh, translate(ventRibs, 0, bH * 0.52, 0)]);

        // 2. Stator Core + Radial Copper Coil Poles
        const statorHub = ring(sR * 0.62, shR + 0.12, bH * 0.58, 22);
        const coilLen = sR * 0.42;
        const coilW = Math.min(0.16, (TAU * sR) / (poles * 2.1));
        const coils = radialArray(poles, sR * 0.78, () => merge([
          box(coilLen, bH * 0.48, coilW),
          translate(box(0.06, bH * 0.54, coilW * 1.48), coilLen * 0.46, 0, 0)
        ]));

        // 3. Upper & Lower Ceramic Bearings
        const bearingUp = translate(ring(shR + 0.14, shR + 0.02, 0.11, 20), 0, bH * 0.18, 0);
        const bearingDn = translate(ring(shR + 0.14, shR + 0.02, 0.11, 20), 0, -bH * 0.24, 0);

        // 4. Hardened Steel Drive Shaft + Prop Nut
        const shaft = merge([
          cylinder(shR, shR, bH * 1.75, 18, true),
          translate(cylinder(shR * 1.38, shR * 1.55, 0.16, 6, true), 0, bH * 0.92, 0)
        ]);

        // 5. CNC Mounting Base Flange + 4 M3 Screw Bosses
        const baseRing = translate(ring(bellR + 0.08, shR + 0.14, 0.11, 24), 0, -bH * 0.56, 0);
        const lugs = translate(radialArray(4, bellR + 0.04, () => cylinder(0.09, 0.09, 0.13, 12, true)), 0, -bH * 0.56, 0);
        const flange = merge([baseRing, lugs]);

        return [
          { id: 'bell',     name: 'OUTER BELL HOUSING', spec: `Ø ${(bellR * 40).toFixed(0)}mm · N52 MAGNETS`, role: 'c1',  explode: [0, 0.78, 0],  spin: [0, 1.0, 0],  callout: [bellR, bH * 0.4, 0],  mesh: bellFull },
          { id: 'stator',   name: 'STATOR & WINDINGS',  spec: `${poles}P COPPER COILS`,                      role: 'c2',  explode: [0, 0.12, 0],  spin: [0, 0, 0],    callout: [-sR, 0.04, 0],        mesh: merge([statorHub, coils]) },
          { id: 'bearings', name: 'CERAMIC BEARINGS',   spec: '2x HYBRID Si3N4 RACE',                        role: 'hot', explode: [0, 0.44, 0],  spin: [0, 0.4, 0],  callout: [0.35, 0.22, 0],       mesh: merge([bearingUp, bearingDn]) },
          { id: 'shaft',    name: 'TITANIUM SHAFT',     spec: `Ø ${(shR * 40).toFixed(1)}mm · M5 LOCKNUT`,   role: 'hot', explode: [0, 1.08, 0],  spin: [0, 1.0, 0],  callout: [-0.22, bH * 0.95, 0], mesh: shaft },
          { id: 'flange',   name: 'CNC MOUNT FLANGE',   spec: '7075-T6 · 4×M3 PATTERN',                      role: 'c1',  explode: [0, -0.58, 0], spin: [0, 0, 0],    callout: [bellR, -bH * 0.56, 0], mesh: flange }
        ];
      }
    },

    'cad-turbine': {
      id: 'cad-turbine',
      name: 'Arc Reactor / Jet Turbine (CAD)',
      category: 'cad',
      params: [
        { key: 'blades', label: 'Turbine Blades',   min: 6,    max: 24,   step: 1,    val: 14 },
        { key: 'rings',  label: 'Concentric Coils', min: 1,    max: 4,    step: 1,    val: 3 },
        { key: 'coreR',  label: 'Core Aperture',    min: 0.24, max: 0.60, step: 0.04, val: 0.38 },
        { key: 'twist',  label: 'Blade Pitch °',    min: 0,    max: 50,   step: 5,    val: 25 }
      ],
      build(p) {
        const blades = Math.round(p.blades || 14);
        const rings = Math.round(p.rings || 3);
        const coreR = Number(p.coreR) || 0.38;
        const twistRad = ((Number(p.twist) || 25) * Math.PI) / 180;

        const shroud = lathe([
          [0.98, -0.26], [1.08, -0.14], [1.08, 0.14], [0.96, 0.28],
          [0.86, 0.24],  [0.92, 0.08],  [0.92, -0.08], [0.88, -0.24]
        ], 30, false);

        const bladeLen = Math.max(0.2, 0.88 - coreR);
        const bladeArray = radialArray(blades, coreR + bladeLen * 0.5, () =>
          rotate(bevelBox(bladeLen, 0.16, 0.045, 0.012), twistRad, 0, 0)
        );
        const rotorHub = cylinder(coreR * 1.05, coreR * 1.05, 0.24, 20, true);

        const coilList = [];
        for (let i = 0; i < rings; i++) {
          const r = coreR * (0.48 + i * 0.26);
          const y = (i - (rings - 1) * 0.5) * 0.13;
          coilList.push(translate(torus(r, 0.042, 24, 10), 0, y, 0));
        }

        const exhaustNozzle = translate(lathe([
          [0.82, 0], [0.64, -0.32], [0.56, -0.44], [0.50, -0.42], [0.62, -0.22], [0.74, 0]
        ], 26, false), 0, -0.24, 0);

        return [
          { id: 'shroud', name: 'INTAKE SHROUD',   spec: 'TITANIUM COWLING',       role: 'c1',  explode: [0, 0.58, 0],  spin: [0, 0, 0],    callout: [1.08, 0.18, 0],  mesh: shroud },
          { id: 'rotor',  name: 'TURBINE ROTOR',   spec: `${blades}x SWEPT VANES`, role: 'c2',  explode: [0, 0.10, 0],  spin: [0, 1.2, 0],  callout: [-0.88, 0.02, 0], mesh: merge([rotorHub, bladeArray]) },
          { id: 'coils',  name: 'PLASMA COIL CORE',spec: `${rings} STAGE TOROIDS`, role: 'hot', explode: [0, -0.32, 0], spin: [0, -0.5, 0], callout: [0.35, -0.1, 0],  mesh: merge(coilList) },
          { id: 'nozzle', name: 'VECTOR NOZZLE',   spec: 'CONVERGENT THRUSTER',    role: 'c1',  explode: [0, -0.78, 0], spin: [0, 0, 0],    callout: [-0.65, -0.5, 0], mesh: exhaustNozzle }
        ];
      }
    },

    'cad-gearbox': {
      id: 'cad-gearbox',
      name: 'Planetary Spur Gearbox (CAD)',
      category: 'cad',
      params: [
        { key: 'sunTeeth', label: 'Sun Teeth',    min: 8,    max: 22,   step: 2,    val: 12 },
        { key: 'planets',  label: 'Planet Gears', min: 3,    max: 6,    step: 1,    val: 4 },
        { key: 'depth',    label: 'Gear Depth',   min: 0.14, max: 0.44, step: 0.03, val: 0.24 },
        { key: 'bore',     label: 'Shaft Bore',   min: 0.10, max: 0.26, step: 0.02, val: 0.16 }
      ],
      build(p) {
        const sunT = Math.round(p.sunTeeth || 12);
        const nP = Math.round(p.planets || 4);
        const depth = Number(p.depth) || 0.24;
        const bore = Number(p.bore) || 0.16;

        const sunR = 0.34;
        const planetR = 0.27;
        const orbitR = sunR + planetR + 0.04;
        const ringIn = orbitR + planetR + 0.04;
        const ringOut = ringIn + 0.16;

        const sunGear = gear(sunT, sunR - 0.05, sunR + 0.03, depth, bore);
        const planetT = Math.max(8, Math.round(sunT * 0.78));
        const planetsMesh = radialArray(nP, orbitR, () => gear(planetT, planetR - 0.045, planetR + 0.025, depth * 0.94, 0.08));
        const ringHousing = ring(ringOut, ringIn, depth * 1.18, 32);
        const carrier = merge([
          translate(ring(orbitR + 0.10, bore + 0.05, 0.08, 24), 0, -depth * 0.72, 0),
          translate(radialArray(nP, orbitR, () => cylinder(0.065, 0.065, depth * 1.35, 10, true)), 0, 0, 0)
        ]);
        const shaft = cylinder(bore * 0.85, bore * 0.85, depth * 3.1, 16, true);

        return [
          { id: 'ring',    name: 'OUTER RING GEAR', spec: `Ø ${(ringOut * 80).toFixed(0)}mm ANNULUS`, role: 'c1',  explode: [0, 0.62, 0],  spin: [0, 0, 0],    callout: [ringOut, 0.12, 0],     mesh: ringHousing },
          { id: 'sun',     name: 'SUN DRIVE GEAR',  spec: `${sunT}T INVOLUTE STEEL`,                  role: 'hot', explode: [0, 0.22, 0],  spin: [0, 1.4, 0],  callout: [-0.36, 0.24, 0],       mesh: sunGear },
          { id: 'planets', name: 'PLANET ARRAY',    spec: `${nP}× ${planetT}T PLANETS`,               role: 'c2',  explode: [0, -0.18, 0], spin: [0, -0.5, 0], callout: [-orbitR, -0.05, 0],    mesh: planetsMesh },
          { id: 'carrier', name: 'PLANET CARRIER',  spec: `${nP}-PIN TORQUE PLATE`,                   role: 'c1',  explode: [0, -0.62, 0], spin: [0, -0.5, 0], callout: [orbitR, -0.35, 0],     mesh: carrier },
          { id: 'shaft',   name: 'INPUT SHAFT',     spec: `Ø ${(bore * 80).toFixed(0)}mm SPLINE`,     role: 'hot', explode: [0, 0.92, 0],  spin: [0, 1.4, 0],  callout: [0.14, depth * 1.5, 0], mesh: shaft }
        ];
      }
    },

    'cad-car': {
      id: 'cad-car',
      name: 'Exploded Sports Car Chassis (CAD)',
      category: 'cad',
      params: [
        { key: 'wheelbase', label: 'Wheelbase',   min: 1.10, max: 1.70, step: 0.06, val: 1.40 },
        { key: 'track',     label: 'Track Width', min: 0.72, max: 1.10, step: 0.04, val: 0.90 },
        { key: 'wingH',     label: 'Aero Wing',   min: 0.14, max: 0.42, step: 0.04, val: 0.26 },
        { key: 'wheelR',    label: 'Wheel Ø',     min: 0.18, max: 0.30, step: 0.02, val: 0.24 }
      ],
      build(p) {
        const wb = Number(p.wheelbase) || 1.40;
        const tr = Number(p.track) || 0.90;
        const wingH = Number(p.wingH) || 0.26;
        const wr = Number(p.wheelR) || 0.24;
        const halfL = wb * 0.74, hw = tr * 0.52;

        // Lofted aerodynamic body shell along X
        const sec = (x, w, yBot, yTop, roofW) => [
          [x, yBot, -w], [x, yBot, w], [x, (yBot + yTop) * 0.55, w * 0.96],
          [x, yTop, roofW], [x, yTop, -roofW], [x, (yBot + yTop) * 0.55, -w * 0.96]
        ];
        const bodyShell = loft([
          sec(-halfL, hw * 0.76, -0.08, 0.06, hw * 0.52),
          sec(-halfL * 0.55, hw * 0.98, -0.10, 0.20, hw * 0.68),
          sec(-halfL * 0.08, hw * 1.00, -0.10, 0.46, hw * 0.54),
          sec( halfL * 0.38, hw * 1.02, -0.10, 0.42, hw * 0.58),
          sec( halfL * 0.85, hw * 0.96, -0.06, 0.24, hw * 0.76),
          sec( halfL,        hw * 0.86, -0.02, 0.18, hw * 0.70)
        ], true);

        // Floor pan & rear diffuser
        const floor = merge([
          translate(bevelBox(wb * 1.38, 0.07, tr * 0.92, 0.02), 0, -0.18, 0),
          translate(box(0.24, 0.12, tr * 0.86), halfL * 0.86, -0.14, 0)
        ]);

        // Tubular roll cage
        const cageL = tube([
          [-halfL * 0.35, -0.12, -hw * 0.52], [-halfL * 0.12, 0.36, -hw * 0.44],
          [halfL * 0.34, 0.34, -hw * 0.46], [halfL * 0.58, -0.10, -hw * 0.52]
        ], 0.025, 6, false);
        const cageR = translate(cageL, 0, 0, hw * 0.96);
        const crossBar = tube([[halfL * 0.34, 0.34, -hw * 0.46], [halfL * 0.34, 0.34, hw * 0.46]], 0.025, 6, false);
        const rollCage = merge([cageL, cageR, crossBar]);

        // Mid-mounted V8 Engine + Twin Exhaust Pipes
        const engine = merge([
          translate(bevelBox(0.46, 0.26, 0.36, 0.03), halfL * 0.28, 0.02, 0),
          translate(tube([[halfL * 0.38, 0.06, -0.12], [halfL * 0.72, 0.02, -0.16], [halfL * 0.98, -0.02, -0.16]], 0.032, 6, false), 0, 0, 0),
          translate(tube([[halfL * 0.38, 0.06,  0.12], [halfL * 0.72, 0.02,  0.16], [halfL * 0.98, -0.02,  0.16]], 0.032, 6, false), 0, 0, 0)
        ]);

        // 4 Wheels + Brake Rotors
        const mkWheel = (x, z) => translate(rotate(merge([
          ring(wr, wr * 0.60, 0.15, 20),
          cylinder(wr * 0.58, wr * 0.58, 0.05, 14, true)
        ]), Math.PI * 0.5, 0, 0), x, -0.14, z);
        const wheels = merge([
          mkWheel(-wb * 0.5, -tr * 0.54), mkWheel(-wb * 0.5, tr * 0.54),
          mkWheel( wb * 0.5, -tr * 0.54), mkWheel( wb * 0.5, tr * 0.54)
        ]);

        // Rear Carbon Wing
        const wing = merge([
          translate(box(0.22, 0.035, tr * 1.06), halfL * 0.94, 0.18 + wingH, 0),
          translate(box(0.08, wingH, 0.03), halfL * 0.92, 0.18 + wingH * 0.5, -tr * 0.28),
          translate(box(0.08, wingH, 0.03), halfL * 0.92, 0.18 + wingH * 0.5,  tr * 0.28)
        ]);

        return [
          { id: 'body',   name: 'CARBON AERO SHELL', spec: 'LOFTED MONOCOQUE',                   role: 'c1',  explode: [0, 0.65, 0],  spin: [0, 0, 0], callout: [-0.2, 0.52, 0],         mesh: bodyShell },
          { id: 'cage',   name: 'TUBULAR ROLL CAGE', spec: '4130 CHROMOLY FRAME',                role: 'hot', explode: [0, 0.32, 0],  spin: [0, 0, 0], callout: [0.1, 0.36, -hw * 0.5],  mesh: rollCage },
          { id: 'engine', name: 'MID-V8 POWERTRAIN', spec: 'TWIN-PIPE EXHAUST',                  role: 'c2',  explode: [0.22, 0.28, 0], spin: [0, 0, 0], callout: [halfL * 0.4, 0.12, 0], mesh: engine },
          { id: 'wing',   name: 'ACTIVE REAR WING',  spec: `SPAN ${(tr * 2).toFixed(2)}m`,       role: 'c1',  explode: [0.48, 0.52, 0], spin: [0, 0, 0], callout: [halfL, 0.2 + wingH, 0], mesh: wing },
          { id: 'wheels', name: 'WHEEL & BRAKE SET', spec: `4× ${(wr * 78).toFixed(0)}" FORGED`, role: 'c2',  explode: [0, -0.30, 0], spin: [0, 0, 0], callout: [-wb * 0.5, -0.14, tr * 0.6], mesh: wheels },
          { id: 'floor',  name: 'GROUND-FX FLOOR',   spec: `WB ${(wb * 2).toFixed(2)}m`,         role: 'c1',  explode: [0, -0.58, 0], spin: [0, 0, 0], callout: [-0.4, -0.22, 0],        mesh: floor }
        ];
      }
    },

    'cad-pcb': {
      id: 'cad-pcb',
      name: 'Controller PCB Assembly (CAD)',
      category: 'cad',
      params: [
        { key: 'width',   label: 'Board Width',  min: 1.2, max: 2.2, step: 0.1, val: 1.7 },
        { key: 'ics',     label: 'IC Modules',   min: 1,   max: 4,   step: 1,   val: 3 },
        { key: 'pins',    label: 'Header Pins',  min: 6,   max: 20,  step: 2,   val: 12 },
        { key: 'fins',    label: 'Heatsink Fins',min: 3,   max: 11,  step: 2,   val: 7 }
      ],
      build(p) {
        const bw = Number(p.width) || 1.7;
        const bd = bw * 0.68;
        const ics = Math.round(p.ics || 3);
        const pins = Math.round(p.pins || 12);
        const fins = Math.round(p.fins || 7);

        const substrate = bevelBox(bw, 0.08, bd, 0.02);

        // Main QFP SoC + gull-wing pins + secondary ICs
        const socList = [translate(bevelBox(0.42, 0.09, 0.42, 0.015), -bw * 0.12, 0.085, 0)];
        for (let i = 1; i < ics; i++) {
          const zOff = (i - 1.5) * 0.34;
          socList.push(translate(bevelBox(0.24, 0.075, 0.22, 0.01), bw * 0.24, 0.078, zOff * 0.7));
        }
        // SMD capacitors
        for (let i = 0; i < 6; i++) {
          socList.push(translate(cylinder(0.055, 0.055, 0.16, 12, true), -bw * 0.38, 0.12, -bd * 0.32 + i * (bd * 0.64 / 5)));
        }

        // Aluminum Heatsink over Main SoC
        const sinkList = [translate(box(0.44, 0.04, 0.44), -bw * 0.12, 0.15, 0)];
        for (let f = 0; f < fins; f++) {
          const fx = -bw * 0.12 - 0.19 + (f / Math.max(1, fins - 1)) * 0.38;
          sinkList.push(translate(box(0.022, 0.18, 0.42), fx, 0.25, 0));
        }

        // Copper Trace Bus Tubes
        const traces = [];
        for (let t = 0; t < 5; t++) {
          const zt = -0.16 + t * 0.08;
          traces.push(tube([[-bw * 0.12, 0.05, zt], [bw * 0.12, 0.05, zt], [bw * 0.38, 0.05, zt * 1.4]], 0.012, 5, false));
        }

        // Edge Pin Header Array
        const pinList = [translate(box(bw * 0.72, 0.08, 0.09), 0, 0.08, bd * 0.42)];
        for (let k = 0; k < pins; k++) {
          const px = -bw * 0.32 + (k / Math.max(1, pins - 1)) * bw * 0.64;
          pinList.push(translate(box(0.024, 0.24, 0.024), px, 0.16, bd * 0.42));
        }

        return [
          { id: 'board',    name: '6-LAYER FR4 PCB', spec: `${(bw * 50).toFixed(0)}×${(bd * 50).toFixed(0)}mm`, role: 'c1',  explode: [0, -0.32, 0], spin: [0, 0, 0], callout: [-bw * 0.48, -0.05, 0],  mesh: substrate },
          { id: 'silicon',  name: 'QFP SoC & CAPS',  spec: `${ics}× SILICON PACKAGES`,                         role: 'hot', explode: [0, 0.18, 0],  spin: [0, 0, 0], callout: [bw * 0.28, 0.14, 0],    mesh: merge(socList) },
          { id: 'traces',   name: 'COPPER BUS NETS', spec: '50Ω DIFFERENTIAL PAIRS',                           role: 'c2',  explode: [0, 0.06, 0],  spin: [0, 0, 0], callout: [0.1, 0.08, -0.22],      mesh: merge(traces) },
          { id: 'heatsink', name: 'CNC HEATSINK',    spec: `${fins}× EXTRUDED FINS`,                           role: 'c1',  explode: [0, 0.68, 0],  spin: [0, 0, 0], callout: [-bw * 0.12, 0.36, 0],   mesh: merge(sinkList) },
          { id: 'headers',  name: 'GPIO PIN HEADER', spec: `${pins}-PIN 2.54mm PITCH`,                         role: 'c2',  explode: [0, 0.42, 0.25], spin: [0, 0, 0], callout: [0.2, 0.28, bd * 0.45], mesh: merge(pinList) }
        ];
      }
    },

    'cad-surface': {
      id: 'cad-surface',
      name: '3D Surface Graph z = f(x, y)',
      category: 'graph3d',
      params: [
        { key: 'freq',    label: 'Wave Frequency', min: 1.5, max: 7.0, step: 0.25, val: 3.6 },
        { key: 'amp',     label: 'Elevation Gain', min: 0.15, max: 0.85, step: 0.05, val: 0.50 },
        { key: 'grid',    label: 'Mesh Resolution',min: 10,   max: 28,   step: 2,    val: 18 },
        { key: 'damping', label: 'Radial Damping', min: 0.0,  max: 2.0,  step: 0.1,  val: 0.7 }
      ],
      build(p, extra) {
        const freq = Number(p.freq) || 3.6;
        const amp = Number(p.amp) || 0.50;
        const grid = Math.round(p.grid || 18);
        const damp = Number(p.damping == null ? 0.7 : p.damping);

        let surfMesh;
        let specLbl = `${grid}×${grid} · F=${freq}`;
        if (extra && Array.isArray(extra.matrix) && extra.matrix.length >= 2) {
          surfMesh = surface(extra.matrix, grid, grid, 2.1, 2.1);
          specLbl = `${extra.matrix.length}×${extra.matrix[0].length} LIVE DATA`;
        } else {
          const fn = (u, v) => {
            const r = Math.hypot(u, v);
            return Math.cos(r * freq) * Math.exp(-r * damp) * amp + Math.sin(u * freq * 0.55) * 0.14 * amp;
          };
          surfMesh = surface(fn, grid, grid, 2.1, 2.1);
        }
        const datum = datumPlane(2.2, 2.2, -0.58, 6, 6);
        return [
          { id: 'surface', name: '3D SURFACE z=f(x,y)', spec: specLbl,             role: 'c1', explode: [0, 0.32, 0],  spin: [0, 0, 0], callout: [0.85, amp * 0.8, 0], mesh: surfMesh },
          { id: 'datum',   name: 'X/Z DATUM PLANE',     spec: 'COORDINATE FLOOR',  role: 'c2', explode: [0, -0.35, 0], spin: [0, 0, 0], callout: [-0.95, -0.58, 0],    mesh: datum }
        ];
      }
    },

    'cad-bars3d': {
      id: 'cad-bars3d',
      name: '3D Multi-Series Bar Matrix',
      category: 'graph3d',
      params: [
        { key: 'rows',   label: 'Series Rows',   min: 2,   max: 6,   step: 1,    val: 3 },
        { key: 'cols',   label: 'Columns',       min: 3,   max: 8,   step: 1,    val: 5 },
        { key: 'hScale', label: 'Height Scale',  min: 0.4, max: 1.5, step: 0.1,  val: 1.0 },
        { key: 'gap',    label: 'Bar Spacing',   min: 0.1, max: 0.45, step: 0.05, val: 0.22 }
      ],
      build(p, extra) {
        let matrix = extra && Array.isArray(extra.matrix) && extra.matrix.length ? extra.matrix : null;
        if (!matrix) {
          const R = Math.round(p.rows || 3), C = Math.round(p.cols || 5);
          matrix = [];
          for (let r = 0; r < R; r++) {
            const row = [];
            for (let c = 0; c < C; c++) {
              row.push(Math.round(25 + 65 * Math.abs(Math.sin((r + 1) * 0.9 + (c + 1) * 0.65))));
            }
            matrix.push(row);
          }
        }
        const mesh = bars3d(matrix, { heightScale: Number(p.hScale) || 1.0, gap: Number(p.gap) || 0.22 });
        const datum = datumPlane(2.2, 1.65, -0.46, matrix[0].length, matrix.length);
        return [
          { id: 'bars',  name: '3D BAR MATRIX',    spec: `${matrix.length}×${matrix[0].length} SERIES`, role: 'c1', explode: [0, 0.28, 0],  spin: [0, 0, 0], callout: [0.85, 0.42, 0], mesh },
          { id: 'datum', name: 'AXIS DATUM GRID',  spec: 'BASELINE FLOOR',                              role: 'c2', explode: [0, -0.32, 0], spin: [0, 0, 0], callout: [-0.95, -0.46, 0], mesh: datum }
        ];
      }
    }
  };

  // ---- Declarative JSON Recipe Compiler (AI / User Streamlined CAD) -------
  function buildPrimitiveSpec(spec) {
    if (!spec || typeof spec !== 'object') return box(0.2, 0.2, 0.2);
    const k = String(spec.kind || 'box').toLowerCase();
    const a = spec.args || spec;
    let m;
    if (k === 'bevelbox' || k === 'bevel_box') m = bevelBox(a.w || 0.6, a.h || 0.4, a.d || 0.6, a.bevel || 0.05);
    else if (k === 'cylinder') m = cylinder(a.rTop ?? a.r ?? 0.3, a.rBot ?? a.r ?? 0.3, a.h || 0.6, a.segs || 20, a.capped !== false);
    else if (k === 'cone')     m = cone(a.r || 0.35, a.h || 0.7, a.segs || 20);
    else if (k === 'sphere')   m = sphere(a.r || 0.4, a.rings || 12, a.segs || 20);
    else if (k === 'torus')    m = torus(a.R || 0.6, a.r || 0.14, a.majorSegs || 24, a.minorSegs || 10);
    else if (k === 'ring')     m = ring(a.rOut || 0.65, a.rIn || 0.45, a.h || 0.18, a.segs || 24);
    else if (k === 'gear')     m = gear(a.teeth || 14, a.rRoot || 0.42, a.rTip || 0.52, a.depth || 0.2, a.bore || 0.14);
    else if (k === 'lathe' && Array.isArray(a.profile)) m = lathe(a.profile, a.segs || 24, !!a.cap);
    else if (k === 'extrude' && Array.isArray(a.poly))  m = extrude(a.poly, a.depth || 0.2, a.bevel || 0);
    else if (k === 'tube' && Array.isArray(a.points))   m = tube(a.points, a.radius || 0.04, a.segs || 8, !!a.closed);
    else if (k === 'surface')  m = surface(a.matrix || null, a.grid || 16, a.grid || 16, a.sx || 2.0, a.sz || 2.0);
    else if (k === 'bars3d')   m = bars3d(a.matrix || null, a);
    else m = box(a.w || 0.5, a.h || 0.5, a.d || 0.5);

    if (Array.isArray(spec.scale)) m = scale(m, spec.scale[0], spec.scale[1], spec.scale[2]);
    if (Array.isArray(spec.rot))   m = rotate(m, spec.rot[0], spec.rot[1], spec.rot[2]);
    if (Array.isArray(spec.pos))   m = translate(m, spec.pos[0], spec.pos[1], spec.pos[2]);
    if (spec.radial && Number(spec.radial.count) > 1) {
      const cnt = Math.min(36, Math.round(spec.radial.count));
      const rad = Number(spec.radial.radius) || 0.5;
      const baseM = m;
      m = radialArray(cnt, rad, () => baseM);
    }
    return m;
  }

  function buildAssembly(presetOrRecipe, paramOverrides, extraData) {
    let title = 'PARAMETRIC CAD ASSEMBLY';
    let parts = [];
    if (typeof presetOrRecipe === 'string' && PRESETS[presetOrRecipe]) {
      const def = PRESETS[presetOrRecipe];
      title = def.name;
      const p = {};
      def.params.forEach((d) => { p[d.key] = (paramOverrides && paramOverrides[d.key] != null) ? Number(paramOverrides[d.key]) : d.val; });
      parts = def.build(p, extraData);
    } else if (presetOrRecipe && typeof presetOrRecipe === 'object') {
      if (presetOrRecipe.preset && PRESETS[presetOrRecipe.preset]) {
        const merged = Object.assign({}, presetOrRecipe.params || {}, paramOverrides || {});
        return buildAssembly(presetOrRecipe.preset, merged, extraData || presetOrRecipe);
      }
      title = String(presetOrRecipe.title || presetOrRecipe.name || 'CUSTOM PARAMETRIC CAD').slice(0, 64);
      const rawParts = Array.isArray(presetOrRecipe.parts) ? presetOrRecipe.parts : [];
      parts = rawParts.map((rp, idx) => {
        const shapeList = Array.isArray(rp.shapes) ? rp.shapes : (Array.isArray(rp.primitives) ? rp.primitives : null);
        const meshes = shapeList
          ? merge(shapeList.map(buildPrimitiveSpec))
          : buildPrimitiveSpec(rp);
        return {
          id: String(rp.id || ('part-' + (idx + 1))),
          name: String(rp.name || ('PART ' + (idx + 1))).toUpperCase(),
          spec: String(rp.spec || ''),
          role: rp.role || (idx % 3 === 0 ? 'c1' : (idx % 3 === 1 ? 'c2' : 'hot')),
          explode: Array.isArray(rp.explode) ? rp.explode : [0, (idx - rawParts.length * 0.5) * 0.25, 0],
          spin: Array.isArray(rp.spin) ? rp.spin : [0, 0, 0],
          callout: Array.isArray(rp.callout) ? rp.callout : null,
          mesh: meshes
        };
      });
    }
    if (!parts.length) return buildAssembly('cad-motor', paramOverrides, extraData);

    let verts = 0, tris = 0, edges = 0;
    parts.forEach((pt) => {
      verts += pt.mesh.verts.length;
      tris += pt.mesh.tris.length;
      edges += pt.mesh.edges.length;
    });
    return { title, name: title, parts, stats: { parts: parts.length, verts, tris, edges } };
  }

  // ---- Real CAD Exporters (.STL & .OBJ) -----------------------------------
  function exportSTL(assembly, explodeFrac) {
    const ex = Number(explodeFrac) || 0;
    const parts = Array.isArray(assembly) ? assembly : ((assembly && assembly.parts) || []);
    const title = (!Array.isArray(assembly) && assembly && (assembly.title || assembly.name)) || 'assimilis_cad';
    const lines = [`solid ${String(title).replace(/[^a-z0-9_-]+/gi, '_')}`];
    parts.forEach((part) => {
      const eo = part.explode || [0, 0, 0];
      const ox = eo[0] * ex, oy = eo[1] * ex, oz = eo[2] * ex;
      const V = part.mesh.verts;
      const T = part.mesh.tris;
      for (let i = 0; i < T.length; i++) {
        const [ia, ib, ic] = T[i];
        const a = [V[ia][0] + ox, V[ia][1] + oy, V[ia][2] + oz];
        const b = [V[ib][0] + ox, V[ib][1] + oy, V[ib][2] + oz];
        const c = [V[ic][0] + ox, V[ic][1] + oy, V[ic][2] + oz];
        const n = norm(cross(sub(b, a), sub(c, a)));
        lines.push(`  facet normal ${n[0].toFixed(5)} ${n[1].toFixed(5)} ${n[2].toFixed(5)}`);
        lines.push('    outer loop');
        lines.push(`      vertex ${a[0].toFixed(5)} ${a[1].toFixed(5)} ${a[2].toFixed(5)}`);
        lines.push(`      vertex ${b[0].toFixed(5)} ${b[1].toFixed(5)} ${b[2].toFixed(5)}`);
        lines.push(`      vertex ${c[0].toFixed(5)} ${c[1].toFixed(5)} ${c[2].toFixed(5)}`);
        lines.push('    endloop');
        lines.push('  endfacet');
      }
    });
    lines.push('endsolid assimilis_cad');
    return lines.join('\n');
  }

  function exportOBJ(assembly, explodeFrac) {
    const ex = Number(explodeFrac) || 0;
    const parts = Array.isArray(assembly) ? assembly : ((assembly && assembly.parts) || []);
    const title = (!Array.isArray(assembly) && assembly && (assembly.title || assembly.name)) || 'Assembly';
    const lines = [`# Assimilis CAD Export — ${title}`];
    let vOffset = 1;
    parts.forEach((part) => {
      const eo = part.explode || [0, 0, 0];
      const ox = eo[0] * ex, oy = eo[1] * ex, oz = eo[2] * ex;
      const safeName = (part.name || part.id || 'part').replace(/[^a-z0-9_-]+/gi, '_');
      lines.push(`o ${safeName}`);
      const V = part.mesh.verts;
      for (let i = 0; i < V.length; i++) {
        lines.push(`v ${(V[i][0] + ox).toFixed(5)} ${(V[i][1] + oy).toFixed(5)} ${(V[i][2] + oz).toFixed(5)}`);
      }
      const F = part.mesh.faces.length ? part.mesh.faces : part.mesh.tris;
      for (let i = 0; i < F.length; i++) {
        lines.push('f ' + F[i].map((idx) => idx + vOffset).join(' '));
      }
      vOffset += V.length;
    });
    return lines.join('\n');
  }

  // ---- Crisp 2D Normal Chart Builder (Line / Bar / Area / Scatter / Donut) -
  function parseTableOrData(raw) {
    if (!raw) return null;
    if (typeof raw === 'object') {
      if (typeof raw.raw === 'string' && raw.raw.trim() && !Array.isArray(raw.series) && !Array.isArray(raw.values)) {
        const inner = parseTableOrData(raw.raw);
        if (inner && typeof inner === 'object') {
          return Object.assign({}, inner, {
            kind: raw.kind || inner.kind,
            title: raw.title || inner.title
          });
        }
      }
      return raw;
    }
    const txt = String(raw).trim();
    if (!txt) return null;
    try {
      const parsed = JSON.parse(txt);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (_) {}
    // Parse CSV or Markdown table rows
    const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^\|?[\s\-:|]+\|?$/.test(l));
    if (lines.length < 2) return null;
    const splitRow = (l) => l.replace(/^\||\|$/g, '').split(l.includes('|') ? '|' : /[,\t]/).map((s) => s.trim());
    const header = splitRow(lines[0]);
    const rows = lines.slice(1).map(splitRow);
    const labels = rows.map((r, i) => r[0] || ('R' + (i + 1)));
    const series = [];
    for (let c = 1; c < header.length; c++) {
      const vals = rows.map((r) => Number(String(r[c] || '').replace(/[^0-9.\-]/g, '')));
      if (vals.some(Number.isFinite)) {
        series.push({ name: header[c] || ('Series ' + c), values: vals.map((v) => (Number.isFinite(v) ? v : 0)) });
      }
    }
    if (!series.length) return null;
    return { title: 'Wired Data Chart', kind: 'line', labels, series };
  }

  function escXml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function build2DChartSvg(cfgOrRaw, themeName) {
    const parsed = parseTableOrData(cfgOrRaw) || {};
    const kind = String(parsed.kind || 'line').toLowerCase();
    const title = String(parsed.title || 'ASSIMILIS 2D TELEMETRY');
    const labels = Array.isArray(parsed.labels) && parsed.labels.length ? parsed.labels : ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'];
    let series = Array.isArray(parsed.series) && parsed.series.length ? parsed.series : null;
    if (!series) {
      const vals = Array.isArray(parsed.values) && parsed.values.length ? parsed.values : [24, 48, 39, 72, 61, 89];
      series = [{ name: 'Primary', values: vals }];
    }
    const isGraphite = themeName === 'graphite';
    const colors = isGraphite
      ? ['#7aa7ee', '#94a3b8', '#60a5fa', '#cbd5e1']
      : (themeName === 'cyan'
          ? ['#08b6e8', '#5ce5f5', '#e81c2e', '#f26b9e']
          : (themeName === 'amber'
              ? ['#ffb347', '#e81c2e', '#08b6e8', '#fde68a']
              : ['#08b6e8', '#e61478', '#f26b9e', '#a855f7']));

    const W = 680, H = 340, padL = 54, padR = 24, padT = 50, padB = 46;
    const pw = W - padL - padR, ph = H - padT - padB;
    const allVals = [];
    series.forEach((s) => (s.values || []).forEach((v) => { const n = Number(v); if (Number.isFinite(n)) allVals.push(n); }));
    const minV = Math.min(0, ...(allVals.length ? allVals : [0]));
    const maxV = Math.max(10, ...(allVals.length ? allVals : [100])) * 1.1;
    const spanV = Math.max(1e-6, maxV - minV);
    const yOf = (v) => padT + ph - ((v - minV) / spanV) * ph;
    const primVals = (series[0] && series[0].values) || [];
    const lastVal = primVals.length ? primVals[primVals.length - 1] : 0;
    const peakVal = allVals.length ? Math.max(...allVals) : 0;

    let body = '';
    if (kind === 'donut' || kind === 'pie') {
      const vals = (series[0].values || []).map((v) => Math.max(0, Number(v) || 0));
      const total = vals.reduce((a, b) => a + b, 0) || 1;
      const cx = W * 0.38, cy = padT + ph * 0.52, rOut = Math.min(pw, ph) * 0.42, rIn = kind === 'donut' ? rOut * 0.55 : 0;
      let a0 = -Math.PI * 0.5;
      vals.forEach((v, i) => {
        const frac = v / total;
        const a1 = a0 + frac * TAU;
        const large = frac > 0.5 ? 1 : 0;
        const x0 = cx + Math.cos(a0) * rOut, y0 = cy + Math.sin(a0) * rOut;
        const x1 = cx + Math.cos(a1) * rOut, y1 = cy + Math.sin(a1) * rOut;
        const col = colors[i % colors.length];
        if (rIn > 0) {
          const xi1 = cx + Math.cos(a1) * rIn, yi1 = cy + Math.sin(a1) * rIn;
          const xi0 = cx + Math.cos(a0) * rIn, yi0 = cy + Math.sin(a0) * rIn;
          body += `<path d="M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${rOut} ${rOut} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} L ${xi1.toFixed(1)} ${yi1.toFixed(1)} A ${rIn} ${rIn} 0 ${large} 0 ${xi0.toFixed(1)} ${yi0.toFixed(1)} Z" fill="${col}" fill-opacity="0.84" stroke="#080614" stroke-width="1.6"/>`;
        } else {
          body += `<path d="M ${cx} ${cy} L ${x0.toFixed(1)} ${y0.toFixed(1)} A ${rOut} ${rOut} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z" fill="${col}" fill-opacity="0.84" stroke="#080614" stroke-width="1.6"/>`;
        }
        const ly = padT + 26 + i * 24;
        body += `<rect x="${W * 0.66}" y="${ly - 10}" width="10" height="10" rx="2" fill="${col}"/>`;
        body += `<text x="${W * 0.66 + 16}" y="${ly}" fill="#e6e2f5" font-size="12" font-family="ui-monospace,monospace">${escXml(labels[i] || ('Item ' + (i + 1)))} · ${v} (${Math.round(frac * 100)}%)</text>`;
        a0 = a1;
      });
      if (kind === 'donut') {
        body += `<text x="${cx}" y="${cy + 5}" text-anchor="middle" fill="#ffffff" font-size="16" font-weight="700" font-family="ui-monospace,monospace">${Math.round(total)}</text>`;
      }
    } else {
      // Gridlines & Y ticks
      for (let g = 0; g <= 4; g++) {
        const y = padT + (ph * g) / 4;
        const tv = maxV - (spanV * g) / 4;
        body += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,0.10)" stroke-dasharray="3 4"/>`;
        body += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="rgba(226,222,245,0.68)" font-size="11" font-family="ui-monospace,monospace">${Math.round(tv)}</text>`;
      }
      // X labels
      const N = Math.max(1, labels.length);
      labels.forEach((lbl, i) => {
        const x = kind === 'bar'
          ? padL + ((i + 0.5) / N) * pw
          : padL + (N === 1 ? pw * 0.5 : (i / (N - 1)) * pw);
        body += `<text x="${x.toFixed(1)}" y="${H - 16}" text-anchor="middle" fill="rgba(226,222,245,0.72)" font-size="11" font-family="ui-monospace,monospace">${escXml(String(lbl).slice(0, 10))}</text>`;
      });

      series.forEach((s, si) => {
        const col = colors[si % colors.length];
        const vals = s.values || [];
        if (kind === 'bar') {
          const groupW = pw / Math.max(1, N);
          const barW = Math.max(6, (groupW * 0.72) / series.length);
          vals.forEach((v, i) => {
            const x = padL + i * groupW + groupW * 0.14 + si * barW;
            const y = yOf(Number(v) || 0);
            const y0 = yOf(0);
            const h = Math.max(2, Math.abs(y0 - y));
            body += `<rect class="hs-chart-bar-anim" x="${x.toFixed(1)}" y="${Math.min(y, y0).toFixed(1)}" width="${(barW - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${col}" fill-opacity="0.80" stroke="${col}" stroke-width="1"/>`;
          });
        } else {
          const pts = vals.map((v, i) => [
            padL + (vals.length === 1 ? pw * 0.5 : (i / (vals.length - 1)) * pw),
            yOf(Number(v) || 0)
          ]);
          if (kind === 'area' && pts.length >= 2) {
            const dArea = `M ${pts[0][0].toFixed(1)} ${yOf(0).toFixed(1)} ` + pts.map((p) => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') + ` L ${pts[pts.length - 1][0].toFixed(1)} ${yOf(0).toFixed(1)} Z`;
            body += `<path d="${dArea}" fill="${col}" fill-opacity="0.20"/>`;
          }
          if (kind !== 'scatter' && pts.length >= 2) {
            const dLine = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
            body += `<path class="hs-chart-path-anim" d="${dLine}" fill="none" stroke="${col}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;
          }
          pts.forEach((p, i) => {
            body += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${kind === 'scatter' ? 5 : 3.8}" fill="${col}" stroke="#080614" stroke-width="1.3"><title>${escXml(labels[i] || i)}: ${vals[i]}</title></circle>`;
          });
        }
      });

      // Legend
      series.forEach((s, si) => {
        const lx = W - padR - (series.length - si) * 112;
        const col = colors[si % colors.length];
        body += `<rect x="${lx}" y="13" width="9" height="9" rx="2" fill="${col}"/>`;
        body += `<text x="${lx + 14}" y="21" fill="rgba(235,230,250,0.85)" font-size="11" font-family="ui-monospace,monospace">${escXml(String(s.name || ('S' + (si + 1))).slice(0, 12))}</text>`;
      });
    }

    return `<svg class="hs-chart-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escXml(title)}">
      <text x="${padL}" y="20" fill="${colors[0]}" font-size="11.5" font-weight="700" letter-spacing="1.4" font-family="ui-monospace,monospace">${escXml(title.toUpperCase())}</text>
      <text x="${padL}" y="37" fill="#f8fafc" font-size="14" font-weight="700" font-family="ui-monospace,monospace">LATEST ${escXml(Number.isFinite(Number(lastVal)) ? Number(lastVal) : lastVal)} · PEAK ${escXml(Math.round(peakVal * 100) / 100)}</text>
      ${body}
    </svg>`;
  }

  // ---- Reusable Part Library (localStorage) -------------------------------
  function listLibrary() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LIB_KEY) : null;
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }
  function saveToLibrary(item) {
    if (!item || !item.name) return listLibrary();
    const list = listLibrary().filter((x) => x && x.id !== item.id);
    list.unshift(Object.assign({ id: 'part-' + Date.now().toString(36) }, item));
    const trimmed = list.slice(0, 24);
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(LIB_KEY, JSON.stringify(trimmed)); } catch (_) {}
    return trimmed;
  }
  function deleteFromLibrary(id) {
    const trimmed = listLibrary().filter((x) => x && x.id !== id);
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(LIB_KEY, JSON.stringify(trimmed)); } catch (_) {}
    return trimmed;
  }

  const AssimilisCAD = {
    PRESETS,
    // Geometry primitives & composition
    box, bevelBox, cylinder, cone, sphere, torus, ring, gear, lathe, extrude, loft, tube, surface, bars3d, datumPlane,
    translate, rotate, scale, mirrorX, merge, radialArray, gridArray,
    extractCreaseEdges, buildPrimitiveSpec, buildAssembly,
    // Exporters
    exportSTL, exportOBJ,
    // 2D normal charts & data parser
    parseTableOrData, build2DChartSvg,
    // Reusable library
    listLibrary, saveToLibrary, deleteFromLibrary
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = AssimilisCAD;
  if (root) root.AssimilisCAD = AssimilisCAD;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
