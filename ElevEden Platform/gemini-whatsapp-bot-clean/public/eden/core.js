(() => {
  'use strict';
  // Walk through nested admin views as well as the first app frame.
  const sharedCore = (() => {
    try { let view=window; while(view.parent!==view){if(view.frameElement?.hasAttribute('data-eden-app'))return view.parent.EdenWorkspace?.core;view=view.parent;} } catch {}
    return null;
  })();
  if (!sharedCore && !window.EdenAudio && !document.querySelector('script[data-eden-audio]')) { const script=document.createElement('script');script.src='/eden/audio.js';script.dataset.edenAudio='';document.head.append(script); }
  // Eden core: a JARVIS-style reactor in ElevEden colours, drawn on a canvas.
  //   const core = EdenCore.create(hostElement)
  //   core.setState('idle'|'listening'|'thinking'|'answering'|'navigating'|'error', optionalLabel)
  //   core.pulse(0..1)   short burst of energy (a keystroke, a click, an event)
  //   core.level(0..1)   sustained energy (text being written out)
  //   core.sound(0..1)   live sound level (optional microphone)
  const TAU = Math.PI * 2;
  const DEFAULT_COLORS = { blue: '#2f7cf6', violet: '#7c5cff', cyan: '#33c3f0', orange: '#ff8a45', ink: '#eaf0ff', soft: '#8fb6ff' };
  const STATES = {
    idle:       { speed: 1,   label: 'ONLINE' },
    listening:  { speed: 1.8, label: 'LISTENING' },
    thinking:   { speed: 4.5, label: 'THINKING' },
    answering:  { speed: 1.5, label: 'RESPONDING' },
    navigating: { speed: 7,   label: 'ROUTING' },
    error:      { speed: 0.6, label: 'ATTENTION' }
  };

  const instances = new WeakMap();
  function create(host, options = {}) {
    if (instances.has(host)) return instances.get(host);
    // Embedded apps report activity to the shell instead of drawing another core.
    if (sharedCore) {
      host.hidden = true;
      const shared = sharedCore;
      return { setState: (...args) => shared?.setState(...args), pulse: v => shared?.pulse(v),
        level: v => shared?.level(v), sound: v => shared?.sound(v), destroy() {},
        get state() { return shared?.state || 'idle'; } };
    }
    const C = { ...DEFAULT_COLORS, ...(options.colors || {}) };
    let identity = { label: 'E.D.E.N.', eyebrow: '', ...(options.identity || {}) };
    const rgba = (hex, alpha) => { const n=parseInt(hex.slice(1),16);return `rgba(${n>>16&255},${n>>8&255},${n&255},${alpha})`; };
    const modeLabel = options.label || '';
    const canvas = document.createElement('canvas');
    canvas.className = 'eden-core-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Eden core');
    host.append(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.hidden = true; host.dataset.coreUnavailable = 'true';
      const fallback = { setState(state) { host.dataset.state = state; }, get state() { return host.dataset.state || 'idle'; },
        pulse() {}, level() {}, sound() {}, setColors() {}, pause() {}, disable() {},
        setIdentity(value = {}) { host.dataset.coreIdentity = String(value.label || 'E.D.E.N.').slice(0, 16); },
        destroy() { canvas.remove(); instances.delete(host); } };
      instances.set(host, fallback); return fallback;
    }
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let reduced = motion.matches, paused = false, disabled = false, destroyed = false;

    let size = 0, raf = 0, last = performance.now();
    let state = 'idle', label = STATES.idle.label;
    let level = 0, levelTarget = 0, burst = 0, sound = 0, speed = 1, speedTarget = 1, flash = 0;
    const audioReaction = e => { sound = Math.max(0, Math.min(1, e.detail?.energy || 0)); if(e.detail?.speaking) burst = Math.max(burst,.08); };
    window.addEventListener('eden:audio', audioReaction);
    const rot = [0, 0, 0, 0, 0];

    function resize() {
      // Layout size, not getBoundingClientRect: that includes the transform of a running morph animation,
      // so coming back Home mid-animation used to lock the core at its small (scaled-down) size.
      const w = host.clientWidth, h = host.clientHeight;
      if (!w) return; // hidden: keep the last size until it is visible again (the observer fires then)
      size = Math.max(24, Math.min(w, h || w));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(size * dpr); canvas.height = Math.round(size * dpr);
      canvas.style.width = canvas.style.height = size + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(performance.now()/1000);
    }

    const ring = (r, a0, a1, w, color, alpha = 1) => { ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(0, 0, r, a0, a1); ctx.stroke(); };
    const brand = r => { const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, C.blue); g.addColorStop(0.6, C.violet); g.addColorStop(1, C.orange); return g; };

    function draw(time) {
      const R = size / 2;
      const energy = Math.min(1, level + burst + sound * 0.9);
      const busy = state === 'thinking' || state === 'navigating';
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(R, R);
      const breathe = reduced ? 0 : Math.sin(time * 1.6) * 0.006;
      const s = 0.96 + energy * 0.035 + breathe;
      ctx.scale(s, s);

      // ambient glow (orange tint when something needs attention)
      const glow = ctx.createRadialGradient(0, 0, R * 0.05, 0, 0, R);
      glow.addColorStop(0, flash > 0.05 ? `rgba(255,138,69,${0.25 + flash * 0.3})` : rgba(C.blue,0.2 + energy * 0.28));
      glow.addColorStop(0.55, rgba(C.violet,0.07));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();

      // 1. outer tick ring
      ctx.save(); ctx.rotate(rot[0]);
      for (let i = 0; i < (size < 100 ? 0 : 120); i++) {
        const a = i / 120 * TAU, major = i % 10 === 0;
        const r1 = R * 0.95, r2 = R * (major ? 0.885 : 0.92);
        ctx.globalAlpha = major ? 0.9 : 0.4; ctx.strokeStyle = major ? C.cyan : C.blue; ctx.lineWidth = major ? 2 : 1;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); ctx.stroke();
      }
      ring(R * 0.975, 0, TAU, 1, C.blue, 0.3);
      ring(R * 0.975, -0.5, 0.5, 2.5, C.cyan, 0.8);
      ring(R * 0.975, Math.PI - 0.2, Math.PI + 0.2, 2.5, C.orange, 0.85);
      ctx.restore();

      // 2. segmented meter ring (the JARVIS blocks) - lights up with energy
      ctx.save(); ctx.rotate(rot[1]);
      const N = 28, gap = 0.022, lit = 0.28 + energy * 0.72;
      for (let i = 0; i < N; i++) {
        const a0 = i / N * TAU + gap, a1 = (i + 1) / N * TAU - gap;
        const wave = Math.sin(i * 1.3 + time * (busy ? 6 : 2)) * 0.5 + 0.5;
        const on = wave < lit;
        const color = i % 7 === 0 ? C.orange : (i % 2 ? C.blue : C.violet);
        ring(R * 0.785, a0, a1, R * 0.062, color, on ? 0.9 : 0.14);
      }
      ctx.restore();

      // 3. dashed ring with sweeping accent arcs
      ctx.save(); ctx.rotate(rot[2]);
      ctx.setLineDash([2, 6]); ring(R * 0.665, 0, TAU, 1.5, C.cyan, 0.55); ctx.setLineDash([]);
      ring(R * 0.665, -0.35, 0.35 + energy * 1.1, 3, C.orange, 0.9);
      ring(R * 0.665, Math.PI - 0.3, Math.PI + 0.3, 3, C.violet, 0.9);
      ctx.restore();

      // 4. inner gradient ring with orbiting beads
      ctx.save(); ctx.rotate(rot[3]);
      ring(R * 0.555, 0, TAU, 2, brand(R * 0.555), 0.85);
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * TAU;
        ctx.globalAlpha = 1; ctx.fillStyle = i ? C.cyan : C.orange;
        ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.555, Math.sin(a) * R * 0.555, 2.6 + energy * 2.4, 0, TAU); ctx.fill();
      }
      ctx.restore();

      // 5. thin counter-rotating hairline
      ctx.save(); ctx.rotate(rot[4]);
      ring(R * 0.49, 0, TAU * 0.7, 1, C.soft, 0.35);
      ctx.restore();

      // scanning sweep while thinking / routing
      if (busy && ctx.createConicGradient) {
        ctx.save(); ctx.rotate(time * (state === 'navigating' ? 7 : 4));
        const g = ctx.createConicGradient(0, 0, 0);
        g.addColorStop(0, rgba(C.cyan, .38)); g.addColorStop(0.1, rgba(C.cyan, 0)); g.addColorStop(1, rgba(C.cyan, 0));
        ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R * 0.93, 0, TAU); ctx.fill();
        ctx.restore();
      }

      // core disc
      const cr = R * 0.43;
      const cg = ctx.createRadialGradient(0, -cr * 0.35, cr * 0.1, 0, 0, cr);
      cg.addColorStop(0, '#16224d'); cg.addColorStop(1, '#060a18');
      ctx.globalAlpha = 1; ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, 0, cr, 0, TAU); ctx.fill();
      ctx.save(); ctx.shadowColor = flash > 0.05 ? C.orange : C.blue; ctx.shadowBlur = 10 + energy * 34;
      ring(cr, 0, TAU, 2.2, brand(cr), 1); ctx.restore();

      // voice-style bars inside the core react to energy / sound
      const bars = size < 100 ? 0 : 23, bw = cr * 1.35 / 23;
      for (let i = 0; i < bars; i++) {
        const x = (i - (bars - 1) / 2) * bw;
        const centre = 1 - Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
        const h = 2 + (Math.sin(time * 7 + i * 0.9) * 0.5 + 0.5) * (energy * 0.85 + 0.06) * cr * 0.42 * (0.4 + centre * 0.6);
        ctx.globalAlpha = 0.8; ctx.fillStyle = i % 6 === 0 ? C.orange : C.cyan;
        ctx.fillRect(x - 1, cr * 0.42 - h / 2, 2, h);
      }

      if (size < 100) { // corner orb: no words, just a glowing "E"
        ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(cr * 0.9)}px "Bricolage Grotesque Variable", system-ui, sans-serif`;
        ctx.save(); ctx.shadowColor = C.cyan; ctx.shadowBlur = 8; ctx.fillStyle = C.ink; ctx.fillText('E', 0, cr * 0.05); ctx.restore();
        ctx.restore(); return;
      }
      // wordmark + status
      ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (identity.eyebrow) {
        // CHAPPA MODE is the primary, largest, boldest glowing title
        ctx.save();
        ctx.font = `900 ${Math.round(cr * 0.33)}px "Bricolage Grotesque Variable", "Rajdhani", system-ui, sans-serif`;
        ctx.shadowColor = C.cyan;
        ctx.shadowBlur = 24;
        ctx.fillStyle = C.ink;
        ctx.fillText(identity.eyebrow, 0, -cr * 0.04, cr * 1.84);
        ctx.restore();

        // E.D.E.N. as sleek high-tech cyber subtitle badge above
        ctx.font = `700 ${Math.max(10, Math.round(cr * 0.125))}px ui-monospace, Consolas, monospace`;
        ctx.fillStyle = C.soft;
        const sub = identity.label.includes('.') ? identity.label : identity.label.split('').join(' · ');
        ctx.fillText(sub, 0, -cr * 0.35, cr * 1.75);

        // Status below
        ctx.font = `600 ${Math.max(9, Math.round(cr * 0.095))}px ui-monospace, Consolas, monospace`;
        ctx.fillStyle = state === 'error' ? C.orange : C.soft;
        ctx.fillText(label.split('').join(' '), 0, cr * 0.18, cr * 1.8);
      } else {
        ctx.font = `700 ${Math.round(cr * 0.3)}px "Bricolage Grotesque Variable", system-ui, sans-serif`;
        ctx.save(); ctx.shadowColor = C.cyan; ctx.shadowBlur = 16; ctx.fillStyle = C.ink;
        ctx.fillText(identity.label, 0, -cr * 0.1, cr * 1.8); ctx.restore();
        ctx.font = `600 ${Math.max(9, Math.round(cr * 0.095))}px ui-monospace, Consolas, monospace`;
        ctx.fillStyle = state === 'error' ? C.orange : C.soft;
        ctx.fillText(label.split('').join(' '), 0, cr * 0.16, cr * 1.8);
      }
      ctx.restore();
    }

    const ro = new ResizeObserver(resize); ro.observe(host); resize();

    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      level += (levelTarget - level) * Math.min(1, dt * 8);
      burst *= Math.pow(0.03, dt);
      flash *= Math.pow(0.15, dt);
      speed += (speedTarget - speed) * Math.min(1, dt * 3);
      const k = (reduced ? 0.12 : 1) * speed * (1 + sound * 1.5);
      rot[0] += dt * 0.1 * k; rot[1] -= dt * 0.2 * k; rot[2] += dt * 0.42 * k; rot[3] -= dt * 0.75 * k; rot[4] += dt * 1.1 * k;
      draw(now / 1000);
      raf = requestAnimationFrame(frame);
    }
    const start = () => { if (!destroyed && !document.hidden && !paused && !disabled && !reduced && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    function sync() {
      stop();
      host.dataset.paused = String(document.hidden || paused || disabled || reduced);
      canvas.hidden = disabled;
      if (!disabled && !document.hidden) draw(0);
      start();
    }
    const activity = event => {
      if (!event.target.closest?.('input,textarea,select,[contenteditable=true]')) return;
      // React to the interaction without reading field values or stopping the loop.
      burst = Math.min(1, burst + (event.type === 'input' ? .16 : .08));
      if (!raf && !disabled && !document.hidden) draw(0);
    };
    const motionChanged = () => { reduced = motion.matches; sync(); };
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('focusin', activity);
    document.addEventListener('input', activity);
    motion.addEventListener('change', motionChanged);
    sync();

    const api = {
      setState(next, text) {
        state = STATES[next] ? next : 'idle';
        label = String(text || (state==='idle'&&modeLabel) || STATES[state].label).toUpperCase().slice(0, 22);
        speedTarget = STATES[state].speed;
        host.dataset.state = state;
        if (state === 'error') flash = 1;
        if (state === 'navigating' || state === 'thinking') burst = Math.max(burst, 0.5);
        if (!raf && !disabled && !document.hidden) draw(0);
      },
      get state() { return state; },
      setColors(colors) { Object.assign(C, DEFAULT_COLORS, colors); draw(0); },
      setIdentity(value = {}) {
        identity = { label: String(value.label || 'E.D.E.N.').slice(0, 16), eyebrow: String(value.eyebrow || '').slice(0, 24) };
        host.dataset.coreIdentity = identity.label;
        canvas.setAttribute('aria-label', identity.label + ' core');
        if (!disabled && !document.hidden) draw(0);
      },
      pause(value) { paused = !!value; sync(); },
      disable(value) { disabled = !!value; sync(); },
      pulse(amount = 0.35) { burst = Math.min(1, burst + amount); },
      level(v) { levelTarget = Math.max(0, Math.min(1, v || 0)); },
      sound(v) { sound = Math.max(0, Math.min(1, v || 0)); },
      destroy() {
        destroyed = true; stop(); window.removeEventListener('eden:audio', audioReaction);
        document.removeEventListener('visibilitychange', sync);
        document.removeEventListener('focusin', activity);
        document.removeEventListener('input', activity);
        motion.removeEventListener('change', motionChanged);
        ro.disconnect(); canvas.remove(); instances.delete(host);
      }
    };
    instances.set(host, api);
    return api;
  }

  window.EdenCore = { create };
})();
