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
 if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
  const hint = byId('local-owner-hint');
  const uInput = byId('username');
  if (hint) { hint.textContent = 'Local desktop owner username: SHAKIRCREATOR (case-insensitive)'; hint.hidden = false; }
  if (uInput && !uInput.placeholder) uInput.placeholder = 'SHAKIRCREATOR';
 }
 // The World's live logo, fully automatic here: the arms turn into the eye's pixel cloud every few seconds.
 try {
  if (window.AssimilisLogo && byId('logo')) window.AssimilisLogo.mount(byId('logo'), {idPrefix: 'signinLogo', firstDispersionAt: 1.2, dispersionEvery: 4.5});
 } catch {}
 async function api(endpoint, body, session) {
  const response = await fetch('/assimilis-api/v1/' + endpoint, {
   method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
   headers: {'Content-Type': 'application/json', ...(session ? {'X-Assimilis-Session': session} : {})}, ...(body === undefined ? {} : {body: JSON.stringify(body)})
  });
  let data; try { data = await response.json(); } catch { throw Error('The server could not complete this request. Please try again.'); }
  if (!response.ok) throw Error(typeof data.error === 'string' ? data.error : 'Request failed. Please try again.');
  return data;
 }
 // One panel at a time: sign in, forgot password, create account.
 function showPanel(name) {
  for (const id of ['signin', 'forgot', 'register', 'reset']) byId(id + '-panel').hidden = id !== name;
 }
 function showForgot(show) {
  showPanel(show ? 'forgot' : 'signin');
  byId('forgot-error').textContent = ''; byId('code-error').textContent = '';
  if (show) {
   const typed = byId('username').value.trim();
   if (typed && !byId('forgot-login').value) byId('forgot-login').value = typed;
   byId('forgot-form').hidden = false; byId('code-form').hidden = true; byId('code-form').reset();
   byId('forgot-heading').focus();
  } else byId('username').focus();
 }
 function showRegistration(show) {
  showPanel(show ? 'register' : 'signin');
  byId('error').textContent = ''; byId('register-error').textContent = '';
  byId('password').value = '';
  if (!show) byId('register').reset();
  (show ? byId('register-heading') : byId('username')).focus();
 }
 // keygenerate links carry the key in the fragment, which never reaches the server or its logs.
 if (recoveryToken) {
  showPanel('reset'); byId('reset-heading').focus();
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
   if (!byId('accept-privacy').checked) throw Error('Please read and accept the privacy notice, terms and licences.');
   const email = byId('register-email').value.trim();
   await api('register', {token: byId('invite-token').value.trim(), username,
    password: byId('register-password').value, accept_privacy: true, ...(email ? {email} : {}),
    ...(byId('display-name').value.trim() ? {display_name: byId('display-name').value.trim()} : {})});
   showRegistration(false); byId('username').value = username;
   byId('registration-status').textContent = 'Account created. Sign in with your new username and password.';
   byId('password').focus();
  } catch (error) { byId('register-error').textContent = friendly(error.message) || 'Connection failed. Please try again.'; }
  finally { button.disabled = false; }
 });
 // Server errors are codes; say them in words.
 function friendly(message) {
  return ({invalid_request: 'Check the details and try again.', forbidden: 'That invitation is invalid, used or expired.',
   retry_later: 'Too many attempts. Wait a few minutes, then try again.', authentication_required: 'Wrong username or password.'})[message] || message;
 }
 // Forgot password: email a 6-digit code, then set a new password with it.
 let resendTimer = null;
 function startResendTimer() {
  const button = byId('resend'); let left = 60; button.disabled = true;
  clearInterval(resendTimer);
  const tick = () => { button.textContent = left > 0 ? `Send a new code (${left}s)` : 'Send a new code'; if (left-- <= 0) { button.disabled = false; clearInterval(resendTimer); } };
  tick(); resendTimer = setInterval(tick, 1000);
 }
 async function requestCode() {
  const login = byId('forgot-login').value.trim();
  if (!login) { byId('forgot-error').textContent = 'Enter your username or email.'; return false; }
  await api('password/forgot', {login});
  return true;
 }
 byId('show-forgot').addEventListener('click', () => showForgot(true));
 byId('forgot-back').addEventListener('click', () => showForgot(false));
 byId('forgot-form').addEventListener('submit', async event => {
  event.preventDefault(); const button = byId('forgot-submit'); button.disabled = true; byId('forgot-error').textContent = '';
  try {
   if (!await requestCode()) return;
   byId('forgot-form').hidden = true; byId('code-form').hidden = false; startResendTimer(); byId('code').focus();
  } catch (error) { byId('forgot-error').textContent = friendly(error.message) || 'Connection failed. Please try again.'; }
  finally { button.disabled = false; }
 });
 byId('resend').addEventListener('click', async () => {
  byId('code-error').textContent = '';
  try { await requestCode(); byId('code-sent').textContent = 'A new code is on its way if an account matches. Only the newest code works.'; startResendTimer(); }
  catch (error) { byId('code-error').textContent = friendly(error.message); }
 });
 byId('code-form').addEventListener('submit', async event => {
  event.preventDefault(); byId('code-error').textContent = '';
  const code = byId('code').value.trim(), password = byId('code-password').value;
  if (!/^\d{6}$/.test(code)) { byId('code-error').textContent = 'Enter the 6-digit code from the email.'; return; }
  if (password.length < 12 || password.length > 128) { byId('code-error').textContent = 'Use a password of 12–128 characters.'; return; }
  if (password !== byId('code-confirm').value) { byId('code-error').textContent = 'The passwords must match.'; return; }
  const button = byId('code-submit'); button.disabled = true;
  try {
   const login = byId('forgot-login').value.trim();
   const result = await api('password/reset', {login, code, password});
   if (result.changed !== true) throw Error('Invalid response');
   byId('code-form').reset(); clearInterval(resendTimer); showForgot(false);
   if (!login.includes('@')) byId('username').value = login;
   byId('registration-status').textContent = 'Password changed. Sign in with your new password.';
   byId(login.includes('@') ? 'username' : 'password').focus();
  } catch (error) {
   byId('code-error').textContent = error.message === 'retry_later' ? friendly('retry_later') : 'That code is wrong or expired. Check the newest email, or send a new code.';
  } finally { button.disabled = false; }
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
    location.replace(user.is_creator === true ? '/assimilis/' : '/assimilis-client/');
  } catch (error) { byId('error').textContent = friendly(error.message) || 'Connection failed. Please try again.'; }
  finally { button.disabled = false; }
 });
})();
