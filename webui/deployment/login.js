'use strict';
(() => {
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
 const invite = new URLSearchParams(location.hash.slice(1)).get('invite');
 if (location.hash) history.replaceState(null, '', location.pathname + location.search);
 if (invite) { showRegistration(true); byId('invite-token').value = invite; }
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
   location.replace(user.role === 'developer' ? '/assimilis/' : user.role === 'staff' ? '/assimilis-account' : '/assimilis-app');
  } catch (error) { byId('error').textContent = error.message || 'Connection failed. Please try again.'; }
  finally { button.disabled = false; }
 });
})();
