'use strict';
(() => {
 const byId = id => document.getElementById(id);
 // A selector chooses an existing cookie; only the server grants authority.
 // Never fall back from an explicit creator/account surface to the other one.
 const selectedSession = new URLSearchParams(location.search).get('session') === 'creator' ? 'creator' : 'account';
 async function api(endpoint, method = 'GET', body) {
  const response = await fetch('/assimilis-api/v1/' + endpoint, {method, credentials: 'same-origin', cache: 'no-store',
   headers: {'Content-Type': 'application/json', 'X-Assimilis-Session': selectedSession}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  if (response.status === 401) { location.replace('/assimilis-login'); throw Error('Please sign in again.'); }
  if (response.status === 204) return {};
  let data; try { data = await response.json(); } catch { throw Error('The server could not complete this request. Please try again.'); }
  if (!response.ok) throw Error(typeof data.error === 'string' ? data.error : 'Request failed. Please try again.');
  return data;
 }
 let isCreator = false;
 let authEpoch = 0;
 const tokenDialog = byId('token-dialog');
 function clearToken() { byId('issued-token').value = ''; byId('copy-status').textContent = ''; }
 function closeToken() { clearToken(); if (tokenDialog.open) tokenDialog.close(); }
 byId('close-token').addEventListener('click', closeToken);
 tokenDialog.addEventListener('cancel', clearToken);
 tokenDialog.addEventListener('close', clearToken);
 window.addEventListener('pagehide', closeToken);
 byId('copy-token').addEventListener('click', async () => {
  try {
   await navigator.clipboard.writeText(byId('issued-token').value);
   if (tokenDialog.open) byId('copy-status').textContent = 'Key copied. Share it securely.';
  } catch {
   if (tokenDialog.open) { byId('issued-token').select(); byId('copy-status').textContent = 'Copy unavailable. Select and copy the key manually.'; }
  }
 });
 byId('invite-role').addEventListener('change', () => {
  const admin = byId('invite-role').value === 'admin';
  byId('tenant-field').hidden = admin; byId('invite-tenant').disabled = admin; byId('invite-tenant').required = !admin;
 });
 async function loadInvites() {
  if (!isCreator) return;
  const epoch = authEpoch;
  const button = byId('refresh-invites'); button.disabled = true;
  byId('invite-error').textContent = ''; byId('invite-list').replaceChildren();
  byId('invite-status').textContent = 'Loading invitations…';
  try {
   const data = await api('invites');
   if (epoch !== authEpoch || !isCreator) return;
   if (!Array.isArray(data.invites)) throw Error('Invitation list could not be verified.');
   if (!data.invites.length) byId('invite-list').textContent = 'No invitations.';
   for (const invite of data.invites) {
    const row = document.createElement('li'), label = document.createElement('span');
    const text = value => typeof value === 'string' || typeof value === 'number' ? String(value) : 'Not provided';
    label.textContent = `${text(invite.role)} · Business: ${text(invite.tenant_id)} · Expires: ${text(invite.expires_at)} · Status: ${text(invite.status)}`;
    row.append(label);
    if (typeof invite.id === 'string') {
     const revoke = document.createElement('button'); revoke.type = 'button'; revoke.className = 'secondary'; revoke.textContent = 'Revoke';
     revoke.setAttribute('aria-label', 'Revoke invitation ' + invite.id);
     revoke.addEventListener('click', async () => {
      revoke.disabled = true; byId('invite-error').textContent = '';
      try { await api('invites/' + encodeURIComponent(invite.id), 'DELETE', {}); await loadInvites(); }
      catch (error) { byId('invite-error').textContent = error.message; revoke.disabled = false; }
     }); row.append(revoke);
    }
    byId('invite-list').append(row);
   }
   byId('invite-status').textContent = 'Invitation list updated.';
  } catch (error) { byId('invite-status').textContent = 'Invitation list unavailable.'; byId('invite-error').textContent = error.message; }
  finally { button.disabled = false; }
 }
 byId('refresh-invites').addEventListener('click', loadInvites);
 byId('invite-form').addEventListener('submit', async event => {
  event.preventDefault(); if (!isCreator || !byId('invite-form').reportValidity()) return;
  const epoch = authEpoch;
  const role = byId('invite-role').value;
  if (!['admin', 'client', 'staff'].includes(role)) return;
  const body = {role, ttl_seconds: Number(byId('invite-ttl').value)};
  if (role !== 'admin') body.tenant_id = byId('invite-tenant').value.trim();
  const button = byId('issue-invite'); button.disabled = true; byId('invite-error').textContent = ''; closeToken();
  try {
   const data = await api('invites', 'POST', body);
   if (epoch !== authEpoch || !isCreator) return;
   if (typeof data.invite?.token !== 'string' || !data.invite.token) throw Error('Invitation response did not include a key. Refresh the list before retrying.');
   byId('issued-token').value = data.invite.token;
   tokenDialog.showModal(); byId('issued-token').focus(); byId('issued-token').select();
   await loadInvites();
  } catch (error) { byId('invite-error').textContent = error.message; }
  finally { button.disabled = false; }
 });
 // Business owners: staff invitations for their own business (the server enforces the business).
 let business = null;
 async function loadTeam() {
  if (!business) return;
  const epoch = authEpoch; byId('team-error').textContent = '';
  try {
   const data = await api('invites');
   if (epoch !== authEpoch || !business) return;
   const list = byId('team-list'); list.replaceChildren();
   if (!Array.isArray(data.invites) || !data.invites.length) { list.textContent = 'No staff invitations yet.'; return; }
   for (const invite of data.invites) {
    const row = document.createElement('li'), label = document.createElement('span');
    label.textContent = `Staff · Expires: ${new Date(Number(invite.expires_at) * 1000).toLocaleString()} · Status: ${String(invite.status)}`;
    row.append(label);
    if (invite.status === 'pending' && typeof invite.id === 'string') {
     const revoke = document.createElement('button'); revoke.type = 'button'; revoke.className = 'secondary'; revoke.textContent = 'Revoke';
     revoke.addEventListener('click', async () => {
      revoke.disabled = true;
      try { await api('invites/' + encodeURIComponent(invite.id), 'DELETE', {}); await loadTeam(); }
      catch (error) { byId('team-error').textContent = error.message; revoke.disabled = false; }
     }); row.append(revoke);
    }
    list.append(row);
   }
  } catch (error) { byId('team-error').textContent = error.message; }
 }
 byId('team-form').addEventListener('submit', async event => {
  event.preventDefault(); if (!business) return;
  const button = byId('issue-team-invite'); button.disabled = true; byId('team-error').textContent = ''; closeToken();
  try {
   const data = await api('invites', 'POST', {role: 'staff', tenant_id: business, ttl_seconds: Number(byId('team-ttl').value)});
   if (typeof data.invite?.token !== 'string' || !data.invite.token) throw Error('Invitation response did not include a key.');
   byId('issued-token').value = data.invite.token;
   tokenDialog.showModal(); byId('issued-token').focus(); byId('issued-token').select();
   await loadTeam();
  } catch (error) { byId('team-error').textContent = error.message; }
  finally { button.disabled = false; }
 });
 byId('logout').addEventListener('click', async () => {
  authEpoch++; isCreator = false; business = null; byId('creator-panel').hidden = true; byId('team-panel').hidden = true;
  closeToken(); const button = byId('logout'); button.disabled = true; byId('account-error').textContent = '';
  try { await api('logout', 'POST', {}); location.replace('/assimilis-login'); }
  catch (error) { byId('account-error').textContent = 'Sign out was not confirmed. ' + error.message; }
  finally { button.disabled = false; }
 });
 async function initialize() {
  const epoch = authEpoch;
  try {
   const {user} = await api('me');
   if (epoch !== authEpoch) return;
   if (!user || typeof user.role !== 'string' || typeof user.username !== 'string') throw Error('Unable to verify account details. Please sign in again.');
   byId('account-username').textContent = user.username;
   const roles = {developer: 'Developer / Creator', admin: 'Administrator', client: 'Client', staff: 'Staff'};
   byId('account-role').textContent = roles[user.role] || 'Unrecognized role';
   byId('account-tenant').textContent = typeof user.tenant_id === 'string' ? user.tenant_id : 'No business assigned';
   byId('account-status').textContent = typeof user.status === 'string' ? user.status : 'Unknown';
   byId('account-panel').hidden = false;
   if (selectedSession === 'creator' && user.role === 'developer') byId('open-dashboard').href = '/assimilis/';
   byId('verification-status').textContent = 'Account details verified with the server.';
   if (user.role === 'developer') {
    isCreator = true; byId('creator-panel').hidden = false; await loadInvites();
   } else if (user.role === 'client' && typeof user.tenant_id === 'string' && user.tenant_id) {
    business = user.tenant_id; byId('team-panel').hidden = false; await loadTeam();
   }
  } catch (error) {
   byId('verification-status').textContent = 'Account verification unavailable.';
   byId('account-error').textContent = error.message || 'Connection failed. Reload to try again.';
  }
 }
 initialize();
})();
