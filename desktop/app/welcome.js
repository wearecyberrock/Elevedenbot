// The first-run guide: microphone check, how answers sound, talking, hands mode, Mac permissions, shortcuts, a demo.
(function () {
  'use strict';
  const desk = window.assimilisDesktop;
  const $ = (id) => document.getElementById(id);
  let eye = null;
  try { eye = window.AssimilisEye.mount($('logo'), { hud: true, boot: true }); } catch (_) {}
  // The eye follows the pointer on this page, and thinks while the demo runs.
  document.addEventListener('mousemove', (e) => { if (!eye) return; const r = $('logo').getBoundingClientRect(); eye.look(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)); });
  let state = { platform: '', handsMode: 'ask', speakAll: false, talkHold: true, wakeWord: false, talkChordLabel: 'Right Ctrl', shortcuts: {}, perms: {} };
  const sections = Array.from(document.querySelectorAll('section'));
  let steps = sections, at = 0;
  const show = (a) => String(a || '').replace(/CommandOrControl/g, state.platform === 'darwin' ? 'Cmd' : 'Ctrl');
  const set = (patch) => { Object.assign(state, patch); if (desk) desk.welcomeSet(patch); };

  function render() {
    steps.forEach((s, i) => s.classList.toggle('on', i === at));
    document.querySelector('.dots').innerHTML = steps.map((_, i) => '<i class="' + (i === at ? 'on' : '') + '"></i>').join('');
    $('back').style.visibility = at ? 'visible' : 'hidden';
    $('next').textContent = at === steps.length - 1 ? 'Finish' : 'Next';
    if (steps[at].dataset.step === 'perms') refreshPerms();
  }
  function fill() {
    steps = sections.filter((s) => s.dataset.step !== 'perms' || state.platform === 'darwin');
    sections.forEach((s) => { if (!steps.includes(s)) s.classList.remove('on'); });
    document.querySelector('input[name=speak][value=' + (state.speakAll ? 'all' : 'voice') + ']').checked = true;
    document.querySelector('input[name=hands][value=' + (state.handsMode === 'auto' ? 'auto' : 'ask') + ']').checked = true;
    $('talkHold').checked = state.talkHold !== false;
    $('wakeWord').checked = !!state.wakeWord;
    if ($('talkChordName')) $('talkChordName').textContent = state.talkChordLabel || 'Right Ctrl';
    const k = state.shortcuts || {};
    $('stopKey').textContent = show(k.stop);
    const rows = [['Ask (type)', k.ask], ['Hold to talk (tap: hands-free)', state.talkChordLabel || 'Right Ctrl'], ['Talk', k.talk], ['Ask about part of the screen', k.area], ['Stop what I am doing', k.stop], ['Show or hide me', k.buddy], ['My reminders', k.list], ['Settings', k.panel], ['All shortcuts', k.help], ['Open the World', k.world]];
    $('keyList').innerHTML = '';
    rows.forEach(([name, key]) => { const li = document.createElement('li'); const s = document.createElement('span'); s.textContent = name; const b = document.createElement('kbd'); b.textContent = show(key); li.append(s, b); $('keyList').append(li); });
    render();
  }
  async function refreshPerms() {
    if (!desk) return;
    const p = await desk.welcomeState().then((s) => (s && s.perms) || {});
    const mark = (id, v) => { const el = $(id); el.textContent = v === 'granted' ? '✓ on' : v ? '✗ off' : ''; el.className = 'status ' + (v === 'granted' ? 'ok' : 'bad'); };
    mark('pScreen', p.screen); mark('pAx', p.accessibility); mark('pMic', p.microphone);
  }

  document.querySelectorAll('input[name=speak]').forEach((r) => r.addEventListener('change', () => set({ speakAll: r.value === 'all' })));
  document.querySelectorAll('input[name=hands]').forEach((r) => r.addEventListener('change', () => set({ handsMode: r.value })));
  $('talkHold').addEventListener('change', (e) => set({ talkHold: e.target.checked }));
  $('wakeWord').addEventListener('change', (e) => set({ wakeWord: e.target.checked }));
  document.querySelectorAll('[data-pane]').forEach((b) => b.addEventListener('click', () => desk && desk.welcomePane(b.dataset.pane)));
  $('hear').addEventListener('click', () => desk && desk.welcomeHear());
  $('tour').addEventListener('click', async () => {
    if (eye) { eye.setThinking(true); setTimeout(() => eye.setThinking(false), 2500); } $('tourMsg').textContent = 'Look at your screen…'; if (desk) await desk.welcomeTour(); $('tourMsg').textContent = 'That is how answers look. Clear them with Esc or the × button.'; });

  // Microphone: a live level bar for ten seconds.
  let micStop = null;
  $('micTest').addEventListener('click', async () => {
    if (micStop) micStop();
    const msg = $('micMsg');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize); let peak = 0, raf = 0;
      const loop = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0; for (const v of buf) sum += (v - 128) * (v - 128);
        const lvl = Math.min(1, Math.sqrt(sum / buf.length) / 40); peak = Math.max(peak, lvl);
        $('level').style.width = Math.round(lvl * 100) + '%';
        if (peak > 0.25) { msg.textContent = 'I can hear you.'; msg.className = 'status ok'; }
        raf = requestAnimationFrame(loop);
      };
      msg.textContent = 'Listening… say something.'; msg.className = 'status';
      loop();
      const t = setTimeout(() => micStop && micStop(), 10000);
      micStop = () => {
        cancelAnimationFrame(raf); clearTimeout(t); stream.getTracks().forEach((x) => x.stop()); ctx.close(); micStop = null; $('level').style.width = '0';
        if (peak <= 0.25) { msg.textContent = 'I heard very little. Check the microphone in your system sound settings.'; msg.className = 'status bad'; }
      };
    } catch (e) { msg.textContent = 'No microphone access: ' + (e && e.name === 'NotAllowedError' ? 'allow it in your system privacy settings.' : 'no microphone found.'); msg.className = 'status bad'; }
  });

  $('back').addEventListener('click', () => { if (at > 0) { at--; render(); } });
  $('next').addEventListener('click', () => {
    if (micStop) micStop();
    if (at < steps.length - 1) { at++; render(); return; }
    if (desk) desk.welcomeDone(); else window.close();
  });
  if (desk) desk.welcomeState().then((s) => { if (s) Object.assign(state, s); fill(); }); else fill();
})();
