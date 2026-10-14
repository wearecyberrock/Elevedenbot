(() => {
  'use strict';
  const loginMode = document.currentScript?.dataset.login === 'true';
  const bot = document.currentScript?.dataset.bot || 'eden';
  const variants = {
    eden: {name:'Eden',title:'EDEN',tagline:'Your AI orchestrator',eyebrow:'INTELLIGENCE, IN HARMONY',greeting:'Hi, I’m Eden, your AI orchestrator.',duration:7.2,voiceAt:2.7,closingAt:5.8,initial:'Eden is coming into focus.',stages:['Bringing the interface to life.','Hi, I’m Eden, your AI orchestrator.','Your workspace awaits.'],footer:'Designed to bring it all together.'},
    chappa: {name:'Chappa',title:'CHAPPA',tagline:'Security · Systems · Operations',eyebrow:'RED CHANNEL / CHAPPA INTERFACE',greeting:'Wah gwaan, bro. Chappa deh yah. Mek wi get to work.',duration:7.2,voiceAt:1.8,closingAt:5.8,initial:'Opening the red channel.',stages:['Drawing the command interface.','Chappa deh yah. Mek wi get to work.','Your command workspace awaits.'],footer:'Visual intro · No commands executed.'},
    quantgent: {name:'Quantgent',title:'QUANTGENT',tagline:'Market intelligence · Risk first',eyebrow:'STRUCTURE / MOMENTUM / OPPORTUNITY',greeting:'Quantgent online. Let’s read the market. Find the edge.',duration:7.8,voiceAt:1.8,closingAt:6.6,initial:'Bringing the market workspace into focus.',stages:['Drawing the market interface.','Let’s read the market. Find the edge.','Your analysis workspace awaits.'],footer:'Welcome visualization · Not live market data.'}
  };
  const profile = variants[bot] || variants.eden;
  const identity = variants[bot] ? bot : 'eden';

  // ======================================================================================
  // EDEN: the one main assistant. Real boot sequence (no buttons to press): it runs actual
  // health checks against this server, shows each one finishing, greets you, and hands off
  // to the workspace by itself. Rename the assistant by changing ASSISTANT.name only.
  // ======================================================================================
  const ASSISTANT = { name: 'Eden', company: 'ELEVEDEN MEDIA MARKETING', greeting: 'Hi, I’m Eden, your AI orchestrator.' };
  const TOOL_LINES = {
    platform: 'Platform console online. I’m Eden. Tell me what to build or check and we’ll do it together.',
    instances: 'Business desk. I’ll help you launch and watch every WhatsApp bot, and I’ll flag anyone who needs a human.',
    customers: 'Customer ledger. Everyone who messages your bots is logged here, and I’ll keep it tidy for you.',
    chappa: 'Chappa security desk. I’ll work with you here: ask, and we’ll investigate together.',
    quantgent: 'Quantgent market desk. I’ll walk the market with you, risk first.',
    default: 'I’m Eden. I’ll be right here to work with you on this tool.'
  };
  function toolKey() {
    const explicit = document.currentScript?.dataset.tool; if (explicit) return explicit;
    const p = location.pathname.toLowerCase();
    return /instances/.test(p) ? 'instances' : /customers/.test(p) ? 'customers' : /chappa/.test(p) ? 'chappa' : /quantgent/.test(p) ? 'quantgent' : (p === '/' || /index/.test(p)) ? 'platform' : 'default';
  }
  const TOOL_LINE = document.currentScript?.dataset.intro || TOOL_LINES[toolKey()] || TOOL_LINES.default;
  if (identity === 'eden') {
    const SEEN = 'eden-system-boot-v2', MUTE = 'eden-muted';
    const store = (() => { try { return window.sessionStorage; } catch { return null; } })();
    const prefs = (() => { try { return window.localStorage; } catch { return null; } })();
    const get = (st, k) => { try { return st?.getItem(k); } catch { return null; } };
    const put = (st, k, v) => { try { st?.setItem(k, v); } catch {} };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let voiceAudio, dock;
    const muted = () => get(prefs, MUTE) === '1';
    function speak(text) {
      if (muted() || !('speechSynthesis' in window)) return false;
      try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.98; u.pitch = 0.9; const v = speechSynthesis.getVoices().find(v => /en[-_](GB|US|JM)/i.test(v.lang) && /male|daniel|george|google uk english male|david|alex/i.test(v.name)) || speechSynthesis.getVoices().find(v => /^en/i.test(v.lang)); if (v) u.voice = v; speechSynthesis.speak(u); return true; } catch { return false; }
    }
    function showDock() {
      if (dock) return;
      dock = document.createElement('div'); dock.className = 'eden-dock'; dock.setAttribute('role', 'status');
      dock.innerHTML = '<img src="/logo-mark.png" alt="" width="34" height="34"><div><b>' + ASSISTANT.name + '</b><span></span></div><button type="button" class="eden-dock-say" aria-label="Hear ' + ASSISTANT.name + '">▶</button><button type="button" class="eden-dock-mute" aria-label="Mute voice"></button><button type="button" class="eden-dock-x" aria-label="Dismiss">×</button>';
      dock.querySelector('span').textContent = TOOL_LINE;
      const mute = dock.querySelector('.eden-dock-mute'); const paint = () => { mute.textContent = muted() ? '🔇' : '🔊'; };
      paint();
      dock.querySelector('.eden-dock-say').onclick = () => { if (muted()) { put(prefs, MUTE, '0'); paint(); } speak(TOOL_LINE); };
      mute.onclick = () => { put(prefs, MUTE, muted() ? '0' : '1'); if (muted()) try { speechSynthesis.cancel(); } catch {} paint(); };
      dock.querySelector('.eden-dock-x').onclick = () => dock.remove();
      document.body.append(dock);
      requestAnimationFrame(() => dock.classList.add('in'));
      speak(TOOL_LINE); // speaks when the browser allows it; the ▶ button always can
      setTimeout(() => dock?.classList.add('quiet'), 14000);
    }
    const dialog = document.createElement('dialog'); dialog.className = 'eden-boot eden-eden eden-sys';
    dialog.setAttribute('aria-label', ASSISTANT.company + ' is starting');
    dialog.innerHTML = '<div class="eden-layout"><header class="eden-top"><div class="eden-wordmark"><span class="eden-symbol"><span>E</span></span> ' + ASSISTANT.company + '</div><div class="eden-top-right"><span class="eden-caption">Your workspace. <b>Orchestrated.</b></span></div></header>' +
      '<div class="eden-center"><p class="eden-eyebrow">STARTING UP</p><div class="eden-reactor" aria-hidden="true"><span class="eden-ring outer"></span><span class="eden-ring middle"></span><span class="eden-ring inner"></span><span class="eden-orbit"></span><div class="eden-core"><img src="/logo-mark.png" alt="" width="64" height="64"></div></div>' +
      '<h1 class="eden-title">' + ASSISTANT.name.toUpperCase() + '</h1><p class="eden-subtitle">Your AI orchestrator</p>' +
      '<ul class="eden-checks" aria-label="Startup checks"></ul>' +
      '<p class="eden-greeting" aria-live="polite">&nbsp;</p>' +
      '<div class="eden-progress" role="progressbar" aria-label="Startup progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div></div>' +
      '<footer class="eden-bottom"><span class="eden-caption"><i class="eden-indicator"></i>SYSTEM / START-UP</span><span class="eden-coordinate">LIVE CHECKS</span><span class="eden-caption">Designed to bring it all together.</span></footer></div>';
    document.body.append(dialog);
    const list = dialog.querySelector('.eden-checks'), bar = dialog.querySelector('.eden-progress span'), prog = dialog.querySelector('.eden-progress'), hello = dialog.querySelector('.eden-greeting'), eyebrow = dialog.querySelector('.eden-eyebrow');
    const probe = async (url, ok = r => r.status < 500) => { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000); try { const r = await fetch(url, { credentials: 'same-origin', headers: { 'X-Eleveden-Request': '1' }, signal: ctl.signal }); return { r, good: ok(r) }; } catch { return { r: null, good: false }; } finally { clearTimeout(t); } };
    let authed = false, instances = null;
    const CHECKS = [
      { label: 'Core server', run: async () => { const { r, good } = await probe('/api/auth/me'); authed = !!r && r.ok; return good ? { ok: true, note: 'online' } : { ok: false, note: 'not responding' }; } },
      { label: 'Secure session', run: async () => authed ? { ok: true, note: 'signed in' } : { ok: true, note: 'sign-in required' } },
      { label: 'Business bots', run: async () => { if (!authed) return { ok: true, note: 'standing by' }; const { r, good } = await probe('/api/instances'); if (!good || !r.ok) return { ok: true, note: 'standing by' }; try { instances = (await r.json()).instances || []; } catch { instances = []; } const live = instances.filter(i => i.status === 'connected').length; return { ok: true, note: instances.length ? live + ' of ' + instances.length + ' connected' : 'ready to launch' }; } },
      { label: 'AI providers', run: async () => { if (!instances) return { ok: true, note: 'standing by' }; const rows = instances.flatMap(i => i.providers || []); if (!rows.length) return { ok: true, note: 'standing by' }; const bad = rows.filter(p => !p.configured || ['credit_exhausted', 'authentication_failed'].includes(p.state)).length; return bad ? { ok: false, note: bad + ' need attention' } : { ok: true, note: 'healthy' }; } },
      { label: ASSISTANT.name + ' voice', run: async () => new Promise(res => { voiceAudio = new Audio('/eden/eden-voice.mp3'); voiceAudio.preload = 'auto'; const done = ok => res(ok ? { ok: true, note: 'ready' } : { ok: true, note: 'text mode' }); voiceAudio.addEventListener('canplaythrough', () => done(true), { once: true }); voiceAudio.addEventListener('error', () => done(false), { once: true }); setTimeout(() => done(false), 2500); }) }
    ];
    const rows = CHECKS.map(c => { const li = document.createElement('li'); li.innerHTML = '<i></i><span class="n"></span><em></em>'; li.querySelector('.n').textContent = c.label; list.append(li); return li; });
    async function sequence() {
      const began = performance.now(); let done = 0;
      const hard = setTimeout(finish, 11000);
      for (let i = 0; i < CHECKS.length; i++) {
        rows[i].className = 'run';
        const [res] = await Promise.all([CHECKS[i].run().catch(() => ({ ok: false, note: 'unavailable' })), wait(reduced ? 0 : 520)]);
        rows[i].className = res.ok ? 'ok' : 'warn'; rows[i].querySelector('em').textContent = res.note; done++;
        const pct = Math.round(done / CHECKS.length * 100); bar.style.width = pct + '%'; prog.setAttribute('aria-valuenow', String(pct));
      }
      eyebrow.textContent = 'ONLINE';
      hello.textContent = ASSISTANT.greeting;
      const spoke = await greet();
      await wait(reduced ? 200 : spoke ? 450 : 1300);
      clearTimeout(hard); finish();
    }
    let greeted = false;
    async function greet() {
      if (greeted || muted()) return false; greeted = true;
      try { if (voiceAudio && voiceAudio.readyState >= 3) { voiceAudio.volume = Number(get(prefs, 'eden-boot-volume') ?? 75) / 100; await voiceAudio.play(); await new Promise(r => { voiceAudio.addEventListener('ended', r, { once: true }); setTimeout(r, 4500); }); return true; } } catch { /* autoplay blocked: browsers need a click first */ }
      return false;
    }
    let closing = false;
    function finish() {
      if (closing) return; closing = true;
      put(store, SEEN, '1'); put(store, 'eden-boot-completed-v1', '1');
      dialog.classList.add('eden-leaving');
      setTimeout(() => { try { dialog.close(); } catch {} dialog.remove(); window.dispatchEvent(new CustomEvent('bot-intro-end', { detail: { bot: 'eden' } })); if (!loginMode) showDock(); }, reduced ? 0 : 500);
    }
    // First click anywhere during start-up unlocks sound for the greeting (browsers block audio until then).
    dialog.addEventListener('pointerdown', () => { if (voiceAudio && !greeted && eyebrow.textContent === 'STARTING UP') voiceAudio.play().then(() => voiceAudio.pause()).catch(() => {}); }, { once: true });
    dialog.addEventListener('cancel', e => e.preventDefault());
    function run() { if (dialog.open) return; closing = false; greeted = false; rows.forEach(r => { r.className = ''; r.querySelector('em').textContent = ''; }); bar.style.width = '0%'; hello.innerHTML = '&nbsp;'; eyebrow.textContent = 'STARTING UP'; dialog.classList.remove('eden-leaving'); if (!dialog.isConnected) document.body.append(dialog); dialog.showModal(); window.dispatchEvent(new CustomEvent('bot-intro-start', { detail: { bot: 'eden' } })); sequence(); }
    function replay() { document.querySelectorAll('.eden-dock').forEach(d => d.remove()); dock = null; run(); }
    document.querySelectorAll('[data-eden-replay]').forEach(b => b.addEventListener('click', replay));
    window.Eden = { name: ASSISTANT.name, say: speak, replay, toolLine: TOOL_LINE };
    if (loginMode || get(store, SEEN) !== '1') run(); else { dialog.remove(); showDock(); }
    return;
  }
  const completedKey = `${identity}-boot-completed-v1`;
  const volumeKey = 'eden-boot-volume';
  const read = (storage, key) => { try { return storage.getItem(key); } catch { return null; } };
  const write = (storage, key, value) => { try { storage.setItem(key, value); } catch {} };
  let session, preferences;
  try { session = window.sessionStorage; preferences = window.localStorage; } catch {}
  const dialog = document.createElement('dialog');
  dialog.className = `eden-boot eden-${identity}`;
  dialog.setAttribute('aria-labelledby', 'eden-title');
  dialog.setAttribute('aria-describedby', 'eden-greeting');
  dialog.innerHTML = `
    <div class="eden-layout">
      <header class="eden-top">
        <div class="eden-wordmark"><span class="eden-symbol"><span>${profile.title[0]}</span></span> ${identity === 'eden' ? 'ELEV EDEN' : profile.title+' / INTERFACE'}</div>
        <div class="eden-top-right"><span class="eden-caption">${identity === 'chappa' ? 'Your tools. <b>You’re in control.</b>' : identity === 'quantgent' ? 'Observe. <b>Then decide.</b>' : 'Your workspace. <b>Orchestrated.</b>'}</span><button class="eden-skip" type="button">Skip intro</button></div>
      </header>
      <div class="eden-center">
        <p class="eden-eyebrow">${profile.eyebrow}</p>
        ${identity === 'chappa' ? '<div class="eden-codefield" aria-hidden="true">'+Array.from({length:14},(_,i)=>'<span>'+Array.from({length:16},(_,j)=>((i*379+j*127+2907)%65535).toString(16).padStart(4,'0').toUpperCase()).join('<br>')+'</span>').join('')+'</div>' : ''}
        <div class="eden-reactor" aria-hidden="true">
          <span class="eden-ring outer"></span><span class="eden-ring middle"></span><span class="eden-ring inner"></span><span class="eden-orbit"></span>
          <span class="eden-reactor-label left">${profile.title.slice(0,3)}<br>01 / CORE</span><span class="eden-reactor-label right">AI<br>INTERFACE</span>
          <div class="eden-core">${identity === 'chappa' ? '<svg viewBox="0 0 40 48"><path d="M7 10h26v28H7zM13 18l6 6-6 6M22 30h6"/></svg>' : '<svg viewBox="0 0 40 48"><path d="M30 7H10v34h20M10 24h16M18 7v34"/></svg>'}</div>
        </div>
        ${identity === 'quantgent' ? '<div class="eden-market" aria-hidden="true"><div class="eden-market-top"><span>MARKET STRUCTURE</span><span>WELCOME VISUALIZATION</span></div><svg viewBox="0 0 600 200" preserveAspectRatio="none"><path class="eden-chart-area" d="M0 162L30 151L60 161L90 120L120 132L150 92L180 106L210 83L240 115L270 82L300 99L330 70L360 87L390 52L420 68L450 41L480 63L510 30L540 50L570 21L600 33V200H0Z"/><path class="eden-chart-line" d="M0 162L30 151L60 161L90 120L120 132L150 92L180 106L210 83L240 115L270 82L300 99L330 70L360 87L390 52L420 68L450 41L480 63L510 30L540 50L570 21L600 33"/>'+Array.from({length:30},(_,i)=>{const x=12+i*20,y=153-i*4+(i%3)*11,up=i%3!==1;return '<g class="'+(up?'eden-candle-up':'eden-candle-down')+'"><path d="M'+x+' '+(y-22)+'V'+(y+26)+'"/><rect x="'+(x-4)+'" y="'+(y-9)+'" width="8" height="'+(15+i%4*3)+'"/></g>';}).join('')+'</svg><div class="eden-market-scan"></div><div class="eden-market-tags"><span>PRICE ACTION</span><span>VOLATILITY</span><span>RISK FIRST</span></div></div>' : ''}
        <h1 class="eden-title" id="eden-title">${profile.title}</h1>
        <p class="eden-subtitle">${profile.tagline}</p>
        <p class="eden-greeting" id="eden-greeting">${profile.greeting}</p>
        <div class="eden-wave" aria-hidden="true">${'<i></i>'.repeat(39)}</div>
        <div class="eden-actions">
          <button class="eden-start" type="button">Initialize ${profile.name} <span aria-hidden="true">→</span></button>
          <div class="eden-options"><label class="eden-volume">Sound <input type="range" min="0" max="100" value="75" aria-label="Boot sound volume"></label><button class="eden-silent" type="button">Continue silently</button></div>
        </div>
        <p class="eden-status" role="status" aria-live="polite">Ready when you are.</p>
        <div class="eden-progress" role="progressbar" aria-label="Intro playback" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>
      </div>
      <footer class="eden-bottom"><span class="eden-caption"><i class="eden-indicator"></i>${profile.title} / WELCOME SEQUENCE</span><span class="eden-coordinate">VOICE + SOUND / ${Math.round(profile.duration).toString().padStart(2,'0')} SEC</span><span class="eden-caption">${profile.footer}</span></footer>
    </div>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const audio = new Audio(`/eden/${identity}-boot.mp3`);
  audio.preload = 'none';
  const volume = find('input');
  const savedVolume = Number(read(preferences, volumeKey) ?? 75);
  volume.value = String(Number.isFinite(savedVolume) ? Math.max(0, Math.min(100, savedVolume)) : 75);
  audio.volume = Number(volume.value) / 100;
  volume.addEventListener('input', () => { audio.volume = Number(volume.value) / 100; write(preferences, volumeKey, volume.value); });
  if(loginMode) {
    const film = document.createElement('label'); film.className='eden-film-option';
    film.innerHTML='<input type="checkbox" id="filmDelay" checked> 10-second black screen before the intro';
    find('.eden-actions').append(film);
  }
  const startButton = find('.eden-start');
  const silentButton = find('.eden-silent');
  const status = find('.eden-status');
  const progress = find('.eden-progress');
  const progressBar = progress.firstElementChild;
  const reactor = find('.eden-reactor');
  const bars = [...dialog.querySelectorAll('.eden-wave i')];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let playing = false, closing = false, frame = 0, watchdog = 0, closeTimer = 0;
  let context, analyser, frequencies, returnFocus, filmTimer;
  function reset() {
    audio.pause(); audio.currentTime = 0;
    playing = false; closing = false;
    dialog.classList.remove('eden-leaving');
    startButton.disabled = false; silentButton.disabled = false;
    find('.eden-actions').style.visibility = 'visible';
    status.textContent = 'Ready when you are.';
    progress.setAttribute('aria-valuenow', '0'); progressBar.style.width = '0%';
    reactor.style.setProperty('--eden-energy', '0');
    bars.forEach(bar => { bar.style.height = '3px'; });
  }
  function open() {
    if (dialog.open) return;
    clearTimeout(closeTimer); reset();
    returnFocus = document.activeElement;
    dialog.showModal(); startButton.focus();
    window.dispatchEvent(new CustomEvent('bot-intro-start',{detail:{bot:identity}}));
  }
  function finish() {
    if (!dialog.open || closing) return;
    closing = true; playing = false;
    clearTimeout(watchdog); clearTimeout(filmTimer); dialog.querySelector(".eden-film-screen")?.remove(); cancelAnimationFrame(frame);
    audio.pause();
    if (context?.state === 'running') context.suspend().catch(() => {});
    status.textContent = 'Welcome to your workspace.';
    progress.setAttribute('aria-valuenow', '100'); progressBar.style.width = '100%';
    write(session, completedKey, '1');
    dialog.classList.add('eden-leaving');
    closeTimer = setTimeout(() => {
      dialog.close();
      window.dispatchEvent(new CustomEvent('bot-intro-end',{detail:{bot:identity}}));
      if (returnFocus && returnFocus !== document.body && returnFocus.isConnected) returnFocus.focus();
      else {
        const target = document.querySelector('main, .top, nav');
        if(target) { const old = target.getAttribute('tabindex'); target.setAttribute('tabindex','-1'); target.focus(); if(old === null) target.removeAttribute('tabindex'); else target.setAttribute('tabindex',old); }
      }
    }, reducedMotion ? 0 : 450);
  }
  function connectVisualizer() {
    if (reducedMotion) return;
    try {
      if (!context) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        context = new AudioContext();
        analyser = context.createAnalyser(); analyser.fftSize = 128;
        frequencies = new Uint8Array(analyser.frequencyBinCount);
        context.createMediaElementSource(audio).connect(analyser); analyser.connect(context.destination);
      }
      context.resume().catch(() => {});
    } catch { /* Audio playback remains available without the visualizer. */ }
  }
  function start(withSound) {
    if(playing || closing) return;
    playing = true;
    startButton.disabled = true; silentButton.disabled = true;
    find('.eden-actions').style.visibility = 'hidden';
    status.textContent = withSound ? profile.initial : 'Opening your workspace, quietly.';
    let soundStarted = false;
    const began = performance.now();
    if(withSound) {
      connectVisualizer();
      audio.play().then(() => {soundStarted = true;}).catch(() => {status.textContent = 'Sound unavailable. Continuing visually.';});
    }
    // Neither failed audio nor a stalled download can trap the user in the intro.
    watchdog = setTimeout(finish, 12000);
    let lastStage = -1;
    function tick(now) {
      if(!playing) return;
      const elapsed = soundStarted ? audio.currentTime : (now - began) / 1000;
      const duration = soundStarted && Number.isFinite(audio.duration) ? audio.duration : profile.duration;
      const ratio = Math.min(1,elapsed / duration);
      progressBar.style.width = `${ratio * 100}%`;
      progress.setAttribute('aria-valuenow',String(Math.round(ratio*100)));
      const stage = elapsed >= profile.closingAt ? 2 : elapsed >= profile.voiceAt ? 1 : 0;
      if(stage !== lastStage && (soundStarted || !withSound)) {
        status.textContent = profile.stages[stage]; lastStage=stage;
      }
      if (!reducedMotion) {
        let energy = 0;
        if(soundStarted && analyser) {
          analyser.getByteFrequencyData(frequencies);
          energy = frequencies.reduce((sum,n)=>sum+n,0) / frequencies.length / 255;
        }
        reactor.style.setProperty('--eden-energy',String(energy));
        bars.forEach((bar,i) => {
          const height = soundStarted && frequencies ? 3 + frequencies[i+2]/255*26 : 3 + Math.sin(elapsed*3+i*.5)**2*8;
          bar.style.height = `${height}px`;
        });
      }
      if(ratio >= 1) finish(); else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  audio.addEventListener('ended',finish);
  audio.addEventListener('error',() => { if(playing) status.textContent='Sound unavailable. Continuing visually.'; });
  function begin(withSound) {
    if(!loginMode || !find('#filmDelay')?.checked) return start(withSound);
    if(dialog.querySelector('.eden-film-screen')) return;
    if(withSound) connectVisualizer(); // Resume audio from the user's starting gesture.
    const screen = document.createElement('div'); screen.className='eden-film-screen';
    screen.innerHTML='<div class="eden-film-spinner" aria-hidden="true"></div><p role="status">Preparing your interface…</p><button type="button">Start intro now</button>';
    dialog.append(screen);
    const launch=()=> {clearTimeout(filmTimer); screen.remove(); if(dialog.open && !closing) start(withSound);};
    screen.querySelector('button').onclick=launch;
    filmTimer=setTimeout(launch,10000);
  }
  startButton.addEventListener('click',()=>begin(true));
  silentButton.addEventListener('click',()=>begin(false));
  find('.eden-skip').addEventListener('click',finish);
  dialog.addEventListener('cancel',event => {event.preventDefault();finish();});
  window.addEventListener('pagehide',()=> { clearTimeout(watchdog);clearTimeout(filmTimer);clearTimeout(closeTimer);cancelAnimationFrame(frame);audio.pause(); });
  document.querySelectorAll('[data-eden-replay]').forEach(button => button.addEventListener('click',open));
  // Presentation precedes credentials; authenticated workspaces retain Replay.
  if(loginMode) open();
})();
