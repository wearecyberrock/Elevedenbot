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
  const NAMES = ['ask', 'talk', 'buddy', 'world', 'stop', 'area'];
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
  input.focus();
})();
