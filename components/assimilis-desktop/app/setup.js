(function () {
  'use strict';
  const desk = window.assimilisDesktop;
  window.AssimilisBuddy.mount(document.getElementById('logo'), { size: 112 });
  const input = document.getElementById('origin');
  const err = document.getElementById('err');
  if (desk) desk.settings().then((s) => { if (s && s.origin) input.value = s.origin; });
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const res = desk ? await desk.setOrigin(input.value) : { ok: false, error: 'Run this inside Assimilis Desktop.' };
    if (!res || !res.ok) err.textContent = (res && res.error) || 'That address did not work.';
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
  function fillBrain(s) {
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
  function fillJarvis(s) {
    document.querySelector('input[name=hands][value=' + (s.handsMode === 'ask' ? 'ask' : 'auto') + ']').checked = true;
    for (const id of ['fullAuto', 'allowExplicit', 'speakAll', 'visualPanels', 'talkHold', 'wakeWord']) $(id).checked = !!s[id];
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
  $('brainForm').addEventListener('submit', async (e) => { e.preventDefault(); const r = await saveBrain(); bmsg.textContent = r && r.ok ? 'Saved.' : ((r && r.error) || 'Could not save.'); });
  $('b-test').addEventListener('click', async () => {
    bmsg.textContent = 'Asking the model…';
    const saved = await saveBrain();
    if (!saved || !saved.ok) { bmsg.textContent = (saved && saved.error) || 'Could not save.'; return; }
    const r = await desk.testBrain();
    bmsg.textContent = r && r.ok ? 'Working: "' + r.answer + '"' : 'Not working: ' + ((r && r.error) || 'no answer');
  });
  $('b-clear').addEventListener('click', async () => { const r = desk && await desk.saveBrain({ clearKeys: true }); if (r && r.settings) fillBrain(r.settings); bmsg.textContent = 'Keys removed from this computer.'; });
  // Jarvis: every change is saved at once.
  const jarvisPatch = () => ({
    handsMode: (document.querySelector('input[name=hands]:checked') || {}).value || 'auto',
    fullAuto: $('fullAuto').checked, allowExplicit: $('allowExplicit').checked, speakAll: $('speakAll').checked, visualPanels: $('visualPanels').checked,
    talkHold: $('talkHold').checked, wakeWord: $('wakeWord').checked, voicePersona: $('persona').value
  });
  $('jarvisForm').addEventListener('change', async () => { const r = desk && await desk.saveJarvis(jarvisPatch()); jmsg.textContent = r && r.ok ? 'Saved.' : 'Could not save.'; });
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
  fillMemory();
  if (desk) desk.settings().then((s) => { if (s) { fillBrain(s); fillJarvis(s); } });
  input.focus();
})();
