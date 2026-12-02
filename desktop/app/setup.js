(function () {
  'use strict';
  const desk = window.assimilisDesktop;
  try { window.AssimilisEye.mount(document.getElementById('logo'), { hud: true, boot: true }); } catch (_) {}
  const input = document.getElementById('origin');
  const err = document.getElementById('err');
  if (desk) desk.settings().then((s) => { if (s && s.origin) input.value = s.origin; });
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const res = desk ? await desk.setOrigin(input.value) : { ok: false, error: 'Run this inside Assimilis Desktop.' };
    if (!res || !res.ok) { err.style.color = ''; err.textContent = (res && res.error) || 'That address did not work.'; }
    else { err.style.color = 'var(--green-hi)'; err.textContent = res.origin ? 'Saved optional VPS address.' : 'VPS address cleared (standalone local mode).'; }
  });
  // Shortcuts: shown as Ctrl, stored as CommandOrControl (Cmd on a Mac).
  const NAMES = ['ask', 'talk', 'buddy', 'world', 'stop', 'area', 'list', 'panel', 'help'];
  const show = (a) => String(a || '').replace(/CommandOrControl/g, 'Ctrl');
  const store = (a) => String(a || '').trim().replace(/\s*\+\s*/g, '+').replace(/^Ctrl\+|\+Ctrl\+/g, (m) => m.replace('Ctrl', 'CommandOrControl'));
  let defaults = {};
  const fill = (keys) => NAMES.forEach((n) => { document.getElementById('k-' + n).value = show(keys[n]); });
  if (desk) desk.settings().then((s) => { if (s) { defaults = s.defaults || {}; fill(s.shortcuts || {}); } });
  const msg = document.getElementById('kmsg');
  document.getElementById('k-reset').addEventListener('click', () => fill(defaults));
  document.getElementById('keys').addEventListener('submit', async (e) => {
    e.preventDefault();
    const keys = {};
    NAMES.forEach((n) => { keys[n] = store(document.getElementById('k-' + n).value); });
    const res = desk ? await desk.setShortcuts(keys) : { ok: false, error: 'Run this inside Assimilis Desktop.' };
    msg.textContent = res && res.ok ? 'Saved. The new shortcuts work now.' : ((res && res.error) || 'Could not save.');
    if (res && res.ok) fill(res.shortcuts);
  });
  // Brain: the server, or a model straight from this computer.
  const $ = (id) => document.getElementById(id);
  const bmsg = $('bmsg'), jmsg = $('jmsg');
  let providers = {};
  function showRows() {
    const p = providers[$('provider').value] || {};
    $('keyRow').classList.toggle('hidden', !p.key);
    $('baseRow').classList.toggle('hidden', !!p.key && $('provider').value !== 'custom');
  }
  $('provider').addEventListener('change', () => { const p = providers[$('provider').value] || {}; $('model').value = p.model || ''; $('baseUrl').value = p.base || ''; showRows(); });
  function fillToken(s) {
    const set = (s && s.keysSet) || {};
    $('deviceToken').placeholder = set.deviceToken ? 'saved (paste to replace)' : 'paste device token';
  }
  $('tokenForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = $('deviceToken').value.trim();
    if (!val) { $('tmsg').textContent = 'Paste a device token from World Settings > Devices first.'; return; }
    const r = desk && desk.saveDeviceToken ? await desk.saveDeviceToken(val) : { ok: false, error: 'Run this inside Assimilis Desktop.' };
    $('deviceToken').value = '';
    if (r && r.settings) fillToken(r.settings);
    $('tmsg').textContent = r && r.ok ? (r.settings && r.settings.keysSaved === false ? 'Device token kept for this session only: this computer has no keyring to encrypt it, so it is not saved.' : 'Device token saved (encrypted).') : ((r && r.error) || 'Could not save device token.');
  });
  $('t-clear').addEventListener('click', async () => {
    const r = desk && desk.saveDeviceToken ? await desk.saveDeviceToken('') : null;
    $('deviceToken').value = '';
    if (r && r.settings) fillToken(r.settings);
    $('tmsg').textContent = 'Device token cleared.';
  });
  function fillBrain(s) {
    fillToken(s);
    providers = s.providers || {};
    $('provider').innerHTML = '';
    for (const [id, p] of Object.entries(providers)) { const o = document.createElement('option'); o.value = id; o.textContent = p.label; $('provider').append(o); }
    const l = s.local || {};
    $('provider').value = l.provider || 'anthropic';
    $('model').value = l.model || ''; $('baseUrl').value = l.baseUrl || '';
    const set = s.keysSet || {};
    $('keyMain').placeholder = set.main ? 'saved (paste to replace)' : 'paste key';
    $('keyOpenai').placeholder = set.openai ? 'saved' : 'optional';
    $('keyEleven').placeholder = set.elevenlabs ? 'saved' : 'optional';
    $('keyFish').placeholder = set.fish ? 'saved' : 'optional';
    $('fishVoice').value = s.fishVoice || '';
    $('hereOpt').hidden = !s.hereAvailable;
    $('hereState').textContent = s.hereAvailable ? '(' + (s.hereState === 'running' ? 'running' : s.hereState === 'starting' ? 'starting…' : s.hereState === 'failed' ? 'did not start: see Save diagnostics' : 'ready') + ')' : '';
    document.querySelector('input[name=brain][value=' + (['here', 'local'].includes(s.brain) ? s.brain : 'server') + ']').checked = true;
    showRows();
  }
  const DEFAULT_CHORDS = [
    { id: 'rctrl', label: 'Right Ctrl' },
    { id: 'ctrl+win', label: 'Ctrl+Win' },
    { id: 'ctrl+alt', label: 'Ctrl+Alt' },
    { id: 'rshift', label: 'Right Shift' }
  ];
  function syncChordLabels(chords, selectedId) {
    const found = (chords || DEFAULT_CHORDS).find((c) => c.id === selectedId) || DEFAULT_CHORDS[0];
    if ($('talkChordLabel')) $('talkChordLabel').textContent = found.label;
    if ($('keysTalkChord')) $('keysTalkChord').textContent = found.label;
  }
  function fillJarvis(s) {
    document.querySelector('input[name=hands][value=' + (s.handsMode === 'ask' ? 'ask' : 'auto') + ']').checked = true;
    for (const id of ['fullAuto', 'allowExplicit', 'speakAll', 'visualPanels', 'talkHold', 'voiceTyping', 'wakeWord', 'hideFromCapture']) $(id).checked = !!s[id];
    const chords = s.talkChords || DEFAULT_CHORDS;
    $('talkChord').innerHTML = '';
    for (const c of chords) { const o = document.createElement('option'); o.value = c.id; o.textContent = c.label; $('talkChord').append(o); }
    $('talkChord').value = s.talkChord || 'rctrl';
    syncChordLabels(chords, $('talkChord').value);
    $('persona').innerHTML = '';
    for (const [id, p] of Object.entries(s.personas || {})) { const o = document.createElement('option'); o.value = id; o.textContent = p.label; $('persona').append(o); }
    $('persona').value = s.voicePersona || 'jarvis-uk';
  }
  const brainPayload = () => ({
    brain: (document.querySelector('input[name=brain]:checked') || {}).value || 'server',
    local: { provider: $('provider').value, model: $('model').value.trim(), baseUrl: $('baseUrl').value.trim() },
    keys: { main: $('keyMain').value.trim(), openai: $('keyOpenai').value.trim(), elevenlabs: $('keyEleven').value.trim(), fish: $('keyFish').value.trim() },
    fishVoice: $('fishVoice').value.trim()
  });
  async function saveBrain() {
    const res = desk ? await desk.saveBrain(brainPayload()) : { ok: false, error: 'Run this inside Assimilis Desktop.' };
    ['keyMain', 'keyOpenai', 'keyEleven', 'keyFish'].forEach((id) => { $(id).value = ''; });
    if (res && res.settings) fillBrain(res.settings);
    return res;
  }
  $('brainForm').addEventListener('submit', async (e) => { e.preventDefault(); const r = await saveBrain(); bmsg.textContent = r && r.ok ? (r.settings && r.settings.keysSaved === false ? 'Saved for this session only: this computer has no keyring to encrypt keys, so they are not written to disk.' : 'Saved.') : ((r && r.error) || 'Could not save.'); });
  $('b-test').addEventListener('click', async () => {
    bmsg.textContent = 'Asking the model…';
    const saved = await saveBrain();
    if (!saved || !saved.ok) { bmsg.textContent = (saved && saved.error) || 'Could not save.'; return; }
    const r = await desk.testBrain();
    bmsg.textContent = r && r.ok ? 'Working: "' + r.answer + '"' : 'Not working: ' + ((r && r.error) || 'no answer');
  });
  $('b-clear').addEventListener('click', async () => { const r = desk && await desk.saveBrain({ clearKeys: true }); if (r && r.settings) fillBrain(r.settings); bmsg.textContent = 'Keys removed from this computer.'; });
  // Assimilis & computer control: every change is saved at once.
  const jarvisPatch = () => ({
    handsMode: (document.querySelector('input[name=hands]:checked') || {}).value || 'auto',
    fullAuto: $('fullAuto').checked, allowExplicit: $('allowExplicit').checked, speakAll: $('speakAll').checked, visualPanels: $('visualPanels').checked,
    talkChord: $('talkChord').value, talkHold: $('talkHold').checked, voiceTyping: $('voiceTyping').checked, wakeWord: $('wakeWord').checked, hideFromCapture: $('hideFromCapture').checked, voicePersona: $('persona').value
  });
  $('jarvisForm').addEventListener('change', async () => {
    syncChordLabels(null, $('talkChord').value);
    const r = desk && await desk.saveJarvis(jarvisPatch());
    jmsg.textContent = r && r.ok ? 'Saved.' : 'Could not save.';
  });
  $('jarvisForm').addEventListener('submit', (e) => e.preventDefault());
  $('j-hear').addEventListener('click', () => { if (desk) desk.testSound(); jmsg.textContent = 'Listen… a sound check card follows on the screen.'; });
  // Memory: each fact with its own Forget button.
  async function fillMemory() {
    const list = desk && desk.memory ? await desk.memory({}) : [];
    const ul = $('memList'); ul.innerHTML = '';
    if (!list.length) { const li = document.createElement('li'); li.textContent = 'Nothing remembered yet.'; li.style.color = 'var(--dim)'; ul.append(li); }
    list.forEach((m, i) => {
      const li = document.createElement('li'); li.className = 'field';
      const t = document.createElement('span'); t.textContent = m.text;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost'; b.textContent = 'Forget';
      b.addEventListener('click', async () => { await desk.memory({ forget: i, text: m.text }); fillMemory(); });
      li.append(t, b); ul.append(li);
    });
  }
  $('m-clear').addEventListener('click', async () => { if (desk) await desk.memory({ clear: true }); fillMemory(); });
  function fillHes(s) {
    if (!$('hesForm')) return;
    const h = (s && s.hes) || {};
    $('hesLocalUrl').value = h.localUrl ? (h.localUrl + '/hes') : 'Local server starting…';
    $('hesLanUrl').value = (h.lanUrls && h.lanUrls.length) ? h.lanUrls.join(', ') : (h.lanAccess ? 'No LAN IP detected' : 'Enable Wi-Fi / LAN access below');
    $('hesSensorEnabled').checked = h.sensorEnabled !== false;
    $('hesLanAccess').checked = !!h.lanAccess;
    const set = (s && s.keysSet) || {};
    $('hesDeviceToken').placeholder = set.hesDeviceToken ? 'saved (paste to replace)' : 'optional — paste token from HES > Connect';
    $('hesHmacSecret').placeholder = set.hesHmacSecret ? 'saved (paste to replace)' : 'optional — verifies live-coded popups';
  }
  if ($('hesForm')) {
    $('hesForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        sensorEnabled: $('hesSensorEnabled').checked,
        lanAccess: $('hesLanAccess').checked,
        hesDeviceToken: $('hesDeviceToken').value.trim(),
        hesHmacSecret: $('hesHmacSecret').value.trim()
      };
      const r = desk && desk.saveHes ? await desk.saveHes(payload) : { ok: false, error: 'Run this inside Assimilis Desktop.' };
      $('hesDeviceToken').value = '';
      $('hesHmacSecret').value = '';
      if (r && r.settings) fillHes(r.settings);
      $('hesMsg').textContent = r && r.ok ? (r.restarted ? 'Saved. Local server restarted for LAN/Wi-Fi HES access.' : 'Saved HES connection settings.') : ((r && r.error) || 'Could not save HES settings.');
    });
    $('hes-open').addEventListener('click', () => { if (desk && desk.openHes) desk.openHes('status'); });
    $('hes-pair-open').addEventListener('click', () => { if (desk && desk.openHes) desk.openHes('connect'); });
    $('hes-test-popup').addEventListener('click', async () => {
      if (!desk || !desk.testHesPopup) return;
      $('hesMsg').textContent = 'Launching local HES System popup…';
      const r = await desk.testHesPopup('soft');
      $('hesMsg').textContent = r && r.ok ? 'Local HES System popup displayed.' : ((r && r.error) || 'Could not open popup.');
    });
  }
  fillMemory();
  if (desk) desk.settings().then((s) => { if (s) { fillBrain(s); fillJarvis(s); fillHes(s); } });
})();
