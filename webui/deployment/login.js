'use strict';
(() => {
 // The same appearance as the World and the main chat (saved per browser): theme and skin.
 try {
  const theme = (localStorage.getItem('hermes-theme') || 'system').toLowerCase();
  const skin = (localStorage.getItem('hermes-skin') || 'default').toLowerCase();
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else root.dataset.theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  if (/^[a-z0-9-]{1,32}$/.test(skin) && skin !== 'default') root.dataset.skin = skin;
 } catch {}
 // Capture once, before other work; fragments are never sent to the server.
 let recoveryToken = new URLSearchParams(location.hash.slice(1)).get('recovery');
 const invite = new URLSearchParams(location.hash.slice(1)).get('invite');
 if (location.hash) history.replaceState(null, '', location.pathname);
 // A reset/invitation link opened in an already-loaded tab is a same-document navigation.
 // Reload only for a new fragment so the secure form captures it and scrubs it as at first load.
 window.addEventListener('hashchange', () => { if (location.hash) location.reload(); });
 const byId = id => document.getElementById(id);
 async function api(endpoint, body, session) {
  const response = await fetch('/assimilis-api/v1/' + endpoint, {
   method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
   headers: {'Content-Type': 'application/json', ...(session ? {'X-Assimilis-Session': session} : {})}, ...(body === undefined ? {} : {body: JSON.stringify(body)})
  });
  let data; try { data = await response.json(); } catch { throw Error('The server could not complete this request. Please try again.'); }
  if (!response.ok) throw Error(typeof data.error === 'string' ? data.error : 'Request failed. Please try again.');
  return data;
 }
 function showRegistration(show) {
  byId('signin-panel').hidden = show; byId('register-panel').hidden = !show;
  byId('error').textContent = ''; byId('register-error').textContent = '';
  byId('password').value = '';
  if (!show) byId('register').reset();
  (show ? byId('register-heading') : byId('username')).focus();
 }
 // keygenerate links carry the key in the fragment, which never reaches the server or its logs.
 if (recoveryToken) {
  byId('signin-panel').hidden = true; byId('register-panel').hidden = true;
  byId('reset-panel').hidden = false; byId('reset-heading').focus();
 } else if (invite) { showRegistration(true); byId('invite-token').value = invite; }
 byId('reset-form').addEventListener('submit', async event => {
  event.preventDefault();
  const password = byId('reset-password').value;
  if (password.length < 12 || password.length > 128) {
   byId('reset-error').textContent = 'Use a password of 12–128 characters.'; return;
  }
  if (password !== byId('reset-confirm').value) {
   byId('reset-error').textContent = 'The passwords must match.'; return;
  }
  if (!byId('reset-form').reportValidity() || !recoveryToken) return;
  const button = byId('reset-submit'); button.disabled = true; byId('reset-error').textContent = '';
  try {
   const result = await api('recover', {token: recoveryToken, password});
   if (result.changed !== true) throw Error('Invalid response');
   recoveryToken = null; byId('reset-form').reset(); byId('reset-form').hidden = true;
   byId('reset-success').hidden = false; byId('reset-signin').focus();
  } catch {
   byId('reset-error').textContent = 'Recovery link invalid or expired, or request unavailable. Ask your creator privately for a new link or try again later.';
  } finally { button.disabled = false; }
 });
 byId('show-register').addEventListener('click', () => showRegistration(true));
 byId('show-signin').addEventListener('click', () => showRegistration(false));
 byId('register').addEventListener('submit', async event => {
  event.preventDefault(); const button = byId('register-submit');
  const passwordLength = byId('register-password').value.length;
  if (passwordLength < 12 || passwordLength > 128) {
   byId('register-error').textContent = 'Use a password of 12–128 characters.'; return;
  }
  if (!byId('register').reportValidity()) return;
  button.disabled = true; byId('register-error').textContent = '';
  try {
   const username = byId('register-username').value.trim();
   await api('register', {token: byId('invite-token').value.trim(), username,
    password: byId('register-password').value, ...(byId('display-name').value.trim() ? {display_name: byId('display-name').value.trim()} : {})});
   showRegistration(false); byId('username').value = username;
   byId('registration-status').textContent = 'Account created. Sign in with your new username and password.';
   byId('password').focus();
  } catch (error) { byId('register-error').textContent = error.message || 'Connection failed. Please try again.'; }
  finally { button.disabled = false; }
 });
 byId('login').addEventListener('submit', async event => {
  event.preventDefault(); const button = byId('submit'); button.disabled = true; byId('error').textContent = '';
  try {
   const {session} = await api('login', {username: byId('username').value.trim(), password: byId('password').value});
   byId('password').value = '';
   // The creator and a client each get their own cookie; ask about the one just set.
   const {user} = await api('me', undefined, session === 'creator' ? 'creator' : 'account');
   if (!user || typeof user.role !== 'string') throw Error('Unable to verify your account. Please sign in again.');
   // Same native dashboard for every non-creator role, each in its own sealed workspace.
    const nextCode = new URLSearchParams(location.search).get('next') === 'code';
    location.replace(user.is_creator === true ? (nextCode ? '/assimilis-code-handoff' : '/assimilis/') : '/assimilis-client/');
  } catch (error) { byId('error').textContent = error.message || 'Connection failed. Please try again.'; }
  finally { button.disabled = false; }
 });
})();
