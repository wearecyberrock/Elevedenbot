// First run: the owner password (the one Assimilis login on this computer). main.js makes the account.
(() => {
  const f = document.getElementById('f');
  const msg = document.getElementById('msg');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = document.getElementById('pw').value;
    const pw2 = document.getElementById('pw2').value;
    if (pw.length < 12) { msg.textContent = 'Use 12 or more characters.'; return; }
    if (pw !== pw2) { msg.textContent = 'The two passwords are different.'; return; }
    f.querySelector('button').disabled = true;
    msg.textContent = 'Setting it…';
    const r = await window.assimilisDesktop.setOwnerPassword(pw);
    msg.textContent = r && r.ok ? 'Done. Starting Assimilis…' : ((r && r.error) || 'That did not work.');
    if (!(r && r.ok)) f.querySelector('button').disabled = false;
  });
})();
