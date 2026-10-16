const http = require('http');

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Nose · 3D Geospatial Intelligence Viewer</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #06080d; color: #eaf0ff; font-family: ui-monospace, "SF Mono", Consolas, monospace; }
    #canvas3d { position: absolute; inset: 0; width: 100%; height: 100%; display: block; cursor: grab; }
    #canvas3d:active { cursor: grabbing; }
    .hud { position: absolute; inset: 0; pointer-events: none; padding: 18px 24px; display: flex; flex-direction: column; justify-content: space-between; }
    .hud-header { display: flex; justify-content: space-between; align-items: flex-start; }
    .hud-brand { background: rgba(14, 11, 20, 0.78); backdrop-filter: blur(14px); border: 1px solid rgba(255, 52, 78, 0.35); padding: 10px 16px; border-radius: 10px; box-shadow: 0 8px 32px rgba(0,0,0,0.5); }
    .hud-eyebrow { font-size: 10px; letter-spacing: 2px; color: #ff697e; text-transform: uppercase; }
    .hud-title { font-size: 16px; font-weight: 800; color: #fff; margin-top: 3px; letter-spacing: 1px; }
    .hud-telemetry { background: rgba(14, 11, 20, 0.78); backdrop-filter: blur(14px); border: 1px solid rgba(51, 195, 240, 0.3); padding: 10px 16px; border-radius: 10px; font-size: 11px; line-height: 1.6; color: #8fb6ff; text-align: right; }
    .hud-telemetry strong { color: #33c3f0; }
    .hud-target-card { background: rgba(22, 16, 26, 0.85); backdrop-filter: blur(16px); border: 1px solid rgba(255, 52, 78, 0.4); padding: 12px 18px; border-radius: 12px; max-width: 380px; box-shadow: 0 12px 40px rgba(0,0,0,0.6); pointer-events: auto; }
    .hud-target-card h3 { font-size: 13px; color: #ff8ca1; margin-bottom: 6px; display: flex; align-items: center; gap: 8px; }
    .hud-target-card h3 span.badge { font-size: 9px; padding: 2px 6px; background: rgba(255, 52, 78, 0.2); border: 1px solid #ff344e; border-radius: 4px; }
    .hud-coords { font-size: 12px; color: #fff; margin: 4px 0; }
    .hud-note { font-size: 10px; color: #b79aa8; line-height: 1.5; }
    .hud-controls { display: flex; gap: 8px; margin-top: 10px; }
    .btn { background: rgba(255, 52, 78, 0.18); border: 1px solid #ff344e; color: #fff; padding: 6px 12px; border-radius: 6px; font: inherit; font-size: 11px; cursor: pointer; transition: all .2s; }
    .btn:hover { background: #ff344e; }
    .btn-cyan { background: rgba(51, 195, 240, 0.18); border-color: #33c3f0; color: #fff; }
    .btn-cyan:hover { background: #33c3f0; color: #000; }
    .reticle { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 80px; height: 80px; border: 1px dashed rgba(255, 52, 78, 0.35); border-radius: 50%; pointer-events: none; }
    .reticle::before, .reticle::after { content: ''; position: absolute; background: rgba(255, 52, 78, 0.5); }
    .reticle::before { top: 50%; left: -8px; right: -8px; height: 1px; transform: translateY(-50%); }
    .reticle::after { left: 50%; top: -8px; bottom: -8px; width: 1px; transform: translateX(-50%); }
  </style>
</head>
<body>
  <canvas id="canvas3d"></canvas>
  <div class="reticle"></div>
  <div class="hud">
    <div class="hud-header">
      <div class="hud-brand">
        <p class="hud-eyebrow">GOD'S REDEYE · NOSE 3D</p>
        <h1 class="hud-title">3D Geospatial Intelligence Viewer</h1>
      </div>
      <div class="hud-telemetry">
        <div>ORBIT: <strong id="val-orbit">LIVE 3D</strong></div>
        <div>ALTITUDE: <strong id="val-alt">6,378 KM</strong></div>
        <div>GRID: <strong>WGS84 / EGM96</strong></div>
      </div>
    </div>
    <div class="hud-target-card">
      <h3>Active Recon Cluster <span class="badge">Kingston, Jamaica</span></h3>
      <div class="hud-coords">17.9714° N, 76.7931° W</div>
      <p class="hud-note">Nose OSINT & EXIF geo-fusion cluster: Telecom cell (+1 876) + Excelsior High School EXIF GPS matched within 2 km.</p>
      <div class="hud-controls">
        <button class="btn" id="btn-focus">Focus Target</button>
        <button class="btn btn-cyan" id="btn-spin">Toggle Spin</button>
      </div>
    </div>
  </div>

  <script>
    const canvas = document.getElementById('canvas3d');
    const ctx = canvas.getContext('2d');
    let width = 0, height = 0;

    function resize() {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    let rotX = 0.31, rotY = -1.34;
    let targetRotX = 0.31, targetRotY = -1.34;
    let zoom = 1.0, targetZoom = 1.0;
    let dragging = false, lastMouseX = 0, lastMouseY = 0;
    let autoSpin = true;

    const targets = [
      { name: "Kingston, Jamaica (Telecom)", lat: 17.9714, lon: -76.7931, color: "#ff344e", radius: 5 },
      { name: "Excelsior High School (EXIF GPS)", lat: 17.9915, lon: -76.7661, color: "#ff8ca1", radius: 5 },
      { name: "London, UK", lat: 51.5074, lon: -0.1278, color: "#33c3f0", radius: 3 },
      { name: "New York, USA", lat: 40.7128, lon: -74.0060, color: "#33c3f0", radius: 3 },
      { name: "Tokyo, Japan", lat: 35.6762, lon: 139.6503, color: "#33c3f0", radius: 3 }
    ];

    canvas.addEventListener('mousedown', e => {
      dragging = true; autoSpin = false;
      lastMouseX = e.clientX; lastMouseY = e.clientY;
    });
    window.addEventListener('mouseup', () => dragging = false);
    window.addEventListener('mousemove', e => {
      if (!dragging) return;
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      targetRotY += dx * 0.006;
      targetRotX = Math.max(-1.4, Math.min(1.4, targetRotX - dy * 0.006));
      lastMouseX = e.clientX; lastMouseY = e.clientY;
    });
    canvas.addEventListener('wheel', e => {
      targetZoom = Math.max(0.6, Math.min(3.5, targetZoom - e.deltaY * 0.0015));
      e.preventDefault();
    }, { passive: false });

    document.getElementById('btn-focus').onclick = () => {
      const jmLonRad = -76.7931 * Math.PI / 180;
      const jmLatRad = 17.9714 * Math.PI / 180;
      targetRotY = -jmLonRad - Math.PI / 2;
      targetRotX = jmLatRad;
      targetZoom = 1.9;
      autoSpin = false;
    };

    document.getElementById('btn-spin').onclick = () => autoSpin = !autoSpin;

    function project(lat, lon, R) {
      const phi = lat * Math.PI / 180;
      const theta = (lon + 180) * Math.PI / 180;
      let x = -R * Math.cos(phi) * Math.cos(theta);
      let y = -R * Math.sin(phi);
      let z = R * Math.cos(phi) * Math.sin(theta);

      const cosX = Math.cos(rotX), sinX = Math.sin(rotX);
      const y1 = y * cosX - z * sinX;
      const z1 = y * sinX + z * cosX;

      const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
      const x2 = x * cosY + z1 * sinY;
      const z2 = -x * sinY + z1 * cosY;

      return { x: x2, y: y1, z: z2, visible: z2 > -R * 0.1 };
    }

    let time = 0;
    function render() {
      time += 0.016;
      if (autoSpin) targetRotY += 0.003;
      rotX += (targetRotX - rotX) * 0.1;
      rotY += (targetRotY - rotY) * 0.1;
      zoom += (targetZoom - zoom) * 0.1;

      ctx.clearRect(0, 0, width, height);
      const cx = width / 2, cy = height / 2;
      const R = Math.min(width, height) * 0.32 * zoom;

      const glow = ctx.createRadialGradient(cx, cy, R * 0.85, cx, cy, R * 1.35);
      glow.addColorStop(0, 'rgba(255, 52, 78, 0.18)');
      glow.addColorStop(0.5, 'rgba(51, 195, 240, 0.08)');
      glow.addColorStop(1, 'rgba(6, 8, 13, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.35, 0, Math.PI * 2);
      ctx.fill();

      const sphere = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
      sphere.addColorStop(0, '#1c182c');
      sphere.addColorStop(0.65, '#0b0c16');
      sphere.addColorStop(1, '#05060a');
      ctx.fillStyle = sphere;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 71, 92, 0.4)';
      ctx.stroke();

      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 71, 92, 0.12)';
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lon = -180; lon <= 180; lon += 5) {
          const pt = project(lat, lon, R);
          if (pt.visible) {
            if (!started) { ctx.moveTo(cx + pt.x, cy + pt.y); started = true; }
            else ctx.lineTo(cx + pt.x, cy + pt.y);
          } else started = false;
        }
        ctx.stroke();
      }
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let started = false;
        for (let lat = -80; lat <= 80; lat += 5) {
          const pt = project(lat, lon, R);
          if (pt.visible) {
            if (!started) { ctx.moveTo(cx + pt.x, cy + pt.y); started = true; }
            else ctx.lineTo(cx + pt.x, cy + pt.y);
          } else started = false;
        }
        ctx.stroke();
      }

      targets.forEach((tgt, idx) => {
        const pt = project(tgt.lat, tgt.lon, R);
        if (pt.visible) {
          const px = cx + pt.x, py = cy + pt.y;

          if (idx < 2) {
            const pulse = (time * 2 + idx) % 2;
            ctx.beginPath();
            ctx.arc(px, py, 6 + pulse * 14, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255, 52, 78, ' + (1 - pulse / 2) * 0.8 + ')';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(px, py, tgt.radius, 0, Math.PI * 2);
          ctx.fillStyle = tgt.color;
          ctx.fill();
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.font = '10px ui-monospace, monospace';
          ctx.fillStyle = '#ffe6ec';
          ctx.fillText(tgt.name, px + 8, py + 3);
        }
      });

      document.getElementById('val-alt').textContent = Math.round(6378 / zoom) + ' KM';
      requestAnimationFrame(render);
    }
    render();
  </script>
</body>
</html>`;

function createEmbeddedViewerServer(port = 4173) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1:' + port);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');

    if (url.pathname === '/' || url.pathname === '/health' || url.pathname.startsWith('/chappa/viewer/')) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.writeHead(200);
      return res.end(HTML);
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      console.log('[Nose 3D Viewer] Listening on http://127.0.0.1:' + port);
      resolve(server);
    });
  });
}

if (require.main === module) {
  createEmbeddedViewerServer(4173).catch(e => {
    console.error('[Nose 3D Viewer] Error starting server:', e.message);
  });
}

module.exports = { createEmbeddedViewerServer, HTML };
