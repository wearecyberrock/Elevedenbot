/* Assimilis V2 Bot Kit UI (hermes-bot-kit: Bot Mode chat, Email Drafts, Remote Mac CUA, Slack & Hermes Plugins). */
(function () {
  'use strict';

  const root = document.getElementById('bkRoot');
  const toastEl = document.getElementById('bkToast');
  let toastTimer = null;

  const state = {
    tab: 'chat',
    data: null,
    activeBot: 'default',
    chatInput: '',
    chatBusy: false,
    sessionIds: {},
    messages: {
      default: [
        { role: 'bot', text: 'Bot Mode ready. Texting-style replies, Email Draft cards, Remote Mac take-over and Slack plugins are wired into Hermes.' }
      ]
    },
    draftForm: { to: '', cc: '', subject: '', body: '' },
    slackTest: null,
    busyOp: '',
  };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const apiUrl = (path) => new URL('../' + path.replace(/^\//, ''), document.baseURI).href;
  const csrf = () => ((window.__HERMES_CONFIG__ || {}).csrfToken || '');

  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = String(msg || '');
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3800);
  }

  async function apiPost(path, body) {
    const r = await fetch(apiUrl(path), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Hermes-CSRF-Token': csrf() },
      body: JSON.stringify(body || {}),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    return d;
  }

  async function loadState() {
    try {
      const d = await apiPost('api/world/botkit', { op: 'state' });
      state.data = d;
      render();
    } catch (e) {
      root.innerHTML = `<div class="bk-main"><div class="bk-card"><h3>Bot Kit unavailable</h3><p class="bk-muted">${esc(e.message)}</p></div></div>`;
    }
  }

  async function runOp(op, payload, okMsg) {
    state.busyOp = op;
    render();
    try {
      const d = await apiPost('api/world/botkit', Object.assign({ op }, payload || {}));
      if (d.plugins) state.data = d;
      if (op === 'slack_test') state.slackTest = d;
      if (okMsg) toast(okMsg);
      else if (d.error) toast(d.error);
    } catch (e) {
      toast(e.message || String(e));
    } finally {
      state.busyOp = '';
      render();
    }
  }

  async function sendBotChat() {
    const text = state.chatInput.trim();
    if (!text || state.chatBusy) return;
    const botId = state.activeBot || 'default';
    state.messages[botId] = state.messages[botId] || [];
    state.messages[botId].push({ role: 'me', text });
    state.chatInput = '';
    state.chatBusy = true;
    render();
    try {
      let sid = state.sessionIds[botId];
      if (!sid) {
        const ses = await apiPost('api/session/new', { worktree: false });
        sid = (ses.session && ses.session.session_id) || ses.session_id || ses.id || '';
        if (sid) {
          state.sessionIds[botId] = sid;
          await apiPost('api/session/rename', { session_id: sid, title: 'Bot Chat' }).catch(() => {});
        }
      }
      if (!sid) throw new Error('Could not start a Hermes Bot Chat session');
      const res = await apiPost('api/chat/start', { session_id: sid, message: text, goal_continuation_id: '' });
      const reply = res.reply || res.response || res.text || 'Message queued in Hermes Bot Chat session (' + sid.slice(0, 8) + ').';
      state.messages[botId].push({ role: 'bot', text: String(reply) });
    } catch (e) {
      state.messages[botId].push({ role: 'bot', text: 'Could not reach Hermes chat: ' + (e.message || String(e)) });
    } finally {
      state.chatBusy = false;
      render();
      const log = document.getElementById('bkChatLog');
      if (log) log.scrollTop = log.scrollHeight;
    }
  }

  function renderChatTab(d) {
    const bots = d.bots || [];
    const cur = bots.find((b) => b.id === state.activeBot) || bots[0] || { id: 'default', name: 'Assimilis Bot', role: 'Bot Mode', color: '#3d8c6e' };
    state.activeBot = cur.id;
    const pinned = bots.filter((b) => b.pinned).slice(0, 4);
    const msgs = state.messages[cur.id] || [];
    const tsOn = d.texting_style && d.texting_style.enabled;
    const pendingDrafts = ((d.email_drafts && d.email_drafts.drafts) || []).filter((x) => x.status === 'pending').length;

    return `<div class="bk-chat-layout">
      <aside class="bk-roster">
        <div class="bk-muted" style="font-weight:600">Pinned bots</div>
        <div class="bk-pinned">
          ${pinned.map((b) => `<button type="button" class="bk-pin-tile${b.id === cur.id ? ' on' : ''}" data-bot="${esc(b.id)}">
            <span class="bk-avatar" style="background:${esc(b.color)}">${esc(b.name.slice(0, 2).toUpperCase())}</span>
            <span>${esc(b.name)}</span>
          </button>`).join('')}
        </div>
        <div class="bk-muted" style="font-weight:600">Roster (${bots.length})</div>
        ${bots.map((b) => `<button type="button" class="bk-bot-item${b.id === cur.id ? ' on' : ''}" data-bot="${esc(b.id)}">
          <span class="bk-avatar" style="background:${esc(b.color)}">${esc(b.name.slice(0, 2).toUpperCase())}</span>
          <div><div style="font-weight:500">${esc(b.name)}</div><div class="bk-muted">${esc(b.role)}</div></div>
        </button>`).join('')}
      </aside>
      <section class="bk-chat-pane">
        <div class="bk-chat-head">
          <span class="bk-avatar" style="background:${esc(cur.color)}">${esc(cur.name.slice(0, 2).toUpperCase())}</span>
          <div><div style="font-weight:600">${esc(cur.name)}</div><div class="bk-muted">Bot Mode · session titled "Bot Chat"</div></div>
          <span class="bk-spacer"></span>
          <span class="bk-badge">${tsOn ? 'Texting style: ON' : 'Texting style: OFF'}</span>
          ${pendingDrafts ? `<button type="button" class="bk-btn" data-tab="drafts">${pendingDrafts} draft(s) waiting</button>` : ''}
        </div>
        <div class="bk-chat-log" id="bkChatLog">
          ${msgs.length ? msgs.map((m) => `<div class="bk-bubble ${m.role === 'me' ? 'me' : 'bot'}">${esc(m.text)}</div>`).join('') : '<div class="bk-muted">Send a message to start a Bot Mode conversation.</div>'}
        </div>
        <form class="bk-chat-bar" id="bkChatForm">
          <input class="bk-input" id="bkChatInput" value="${esc(state.chatInput)}" placeholder="Text ${esc(cur.name)}…" autocomplete="off">
          <button type="submit" class="bk-btn go" ${state.chatBusy ? 'disabled' : ''}>${state.chatBusy ? 'Sending…' : 'Send'}</button>
        </form>
      </section>
    </div>`;
  }

  function renderDraftsTab(d) {
    const ed = d.email_drafts || { drafts: [], rules: { mode: 'approval', allowed: [] } };
    const drafts = ed.drafts || [];
    const rules = ed.rules || { mode: 'approval', allowed: [] };
    return `<div class="bk-grid">
      <div class="bk-card">
        <h3>Compose / Test Draft <span class="bk-badge">Never auto-sends</span></h3>
        <div class="bk-field"><label>To</label><input class="bk-input" id="bkDraftTo" value="${esc(state.draftForm.to)}" placeholder="name@example.com"></div>
        <div class="bk-field"><label>Subject</label><input class="bk-input" id="bkDraftSub" value="${esc(state.draftForm.subject)}" placeholder="Quick follow-up"></div>
        <div class="bk-field"><label>Body</label><textarea class="bk-textarea" id="bkDraftBody" placeholder="Draft message…">${esc(state.draftForm.body)}</textarea></div>
        <div class="bk-row"><button type="button" class="bk-btn go" id="bkCreateDraftBtn">Save Draft Card</button></div>
      </div>
      <div class="bk-card">
        <h3>Recipient Rules <span class="bk-badge">${esc(rules.mode)}</span></h3>
        <p class="bk-muted">Control who bots may draft/send emails to. Approval mode holds every email until you press Send.</p>
        <div class="bk-field"><label>Mode</label>
          <select class="bk-select" id="bkRuleMode">
            <option value="approval"${rules.mode === 'approval' ? ' selected' : ''}>Approval required (recommended)</option>
            <option value="allow"${rules.mode === 'allow' ? ' selected' : ''}>Allowlist only</option>
            <option value="disabled"${rules.mode === 'disabled' ? ' selected' : ''}>Disabled</option>
          </select>
        </div>
        <div class="bk-field"><label>Allowed recipients (one per line)</label>
          <textarea class="bk-textarea" id="bkRuleAllowed" placeholder="team@example.com">${esc((rules.allowed || []).join('\n'))}</textarea>
        </div>
        <div class="bk-row"><button type="button" class="bk-btn go" id="bkSaveRulesBtn">Save Rules</button></div>
      </div>
      ${drafts.map((dr) => `<div class="bk-card" data-draft-id="${esc(dr.id)}">
        <h3><span>${esc(dr.subject || '(No subject)')}</span><span class="bk-badge ${dr.status === 'failed' ? 'err' : dr.status === 'pending' ? 'warn' : ''}">${esc(dr.status)}</span></h3>
        <div class="bk-muted">To: ${esc((dr.to || []).join(', '))}${dr.cc && dr.cc.length ? ' · Cc: ' + esc(dr.cc.join(', ')) : ''}</div>
        <div style="white-space:pre-wrap;font-size:13px">${esc(dr.body)}</div>
        ${dr.error ? `<div class="bk-badge err">${esc(dr.error)}</div>` : ''}
        <div class="bk-row">
          ${dr.status === 'pending' || dr.status === 'failed' ? `<button type="button" class="bk-btn go" data-draft-send="${esc(dr.id)}">Send Email</button><button type="button" class="bk-btn danger" data-draft-discard="${esc(dr.id)}">Discard</button>` : ''}
        </div>
      </div>`).join('')}
      ${!drafts.length ? '<div class="bk-card"><h3>Draft Queue Empty</h3><p class="bk-muted">When a Hermes bot writes an email with the <code>email-drafts</code> plugin, its approval card appears right here.</p></div>' : ''}
    </div>`;
  }

  function renderComputerTab(d) {
    const rc = d.remote_cua || { lease: { holder: 'agent', epoch: 0 } };
    const lease = rc.lease || { holder: 'agent', epoch: 0 };
    const humanHolds = lease.holder === 'human';
    return `<div class="bk-grid">
      <div class="bk-card">
        <h3>Remote Mac Take-Over Lease <span class="bk-badge ${humanHolds ? 'warn' : ''}">${humanHolds ? 'Human in control' : 'Agent in control'}</span></h3>
        <p class="bk-muted">While you hold the lease, the <code>remote-cua</code> pre-tool hook blocks bot <code>computer_use</code> actions so you can safely type passwords or step in.</p>
        <div class="bk-muted">Lease epoch: <strong>${esc(lease.epoch)}</strong>${lease.viewer ? ' · Viewer: <code>' + esc(lease.viewer) + '</code>' : ''}</div>
        <div class="bk-row">
          ${humanHolds
            ? '<button type="button" class="bk-btn go" id="bkLeaseRelease">Hand Control Back to Bot</button>'
            : '<button type="button" class="bk-btn go" id="bkLeaseTake">Take Over Computer</button>'}
        </div>
      </div>
      <div class="bk-card">
        <h3>Remote Mac Connection</h3>
        <div class="bk-muted">Backend: <code>${esc(rc.backend || 'not configured')}</code></div>
        <div class="bk-muted">Host: <code>${esc(rc.host || '(set computer_use.remote_cua.host in ~/.hermes/config.yaml)')}</code></div>
        <div class="bk-muted">Requires <code>cua-driver 0.52.0</code> on the remote Mac (Hermes v0.23.3 pin).</div>
      </div>
    </div>`;
  }

  function renderSlackTab(d) {
    const sl = d.slack || {};
    const testRes = state.slackTest;
    return `<div class="bk-grid">
      <div class="bk-card">
        <h3>Slack Integration <span class="bk-badge ${sl.bot_token_set ? '' : 'warn'}">${sl.bot_token_set ? 'Token configured' : 'Needs token'}</span></h3>
        <div class="bk-muted">Transport mode: <code>${esc(sl.mode || 'socket')}</code></div>
        <div class="bk-muted">SLACK_BOT_TOKEN: <strong>${sl.bot_token_set ? 'Set' : 'Missing'}</strong></div>
        <div class="bk-muted">SLACK_APP_TOKEN (Socket Mode): <strong>${sl.app_token_set ? 'Set' : 'Missing'}</strong></div>
        <div class="bk-muted">SLACK_SIGNING_SECRET (HTTP Events API): <strong>${sl.signing_secret_set ? 'Set' : 'Missing'}</strong></div>
        <div class="bk-row">
          <button type="button" class="bk-btn go" id="bkSlackTestBtn" ${state.busyOp === 'slack_test' ? 'disabled' : ''}>Test Connection</button>
          <button type="button" class="bk-btn" data-toggle-plugin="slack-platform" data-want="${sl.http_plugin_enabled ? '0' : '1'}">${sl.http_plugin_enabled ? 'Disable Slack HTTP Plugin' : 'Enable Slack HTTP Plugin'}</button>
        </div>
        ${testRes ? `<div class="bk-badge ${testRes.ok ? '' : 'err'}">${esc(testRes.ok ? 'Connected to ' + (testRes.team || 'Slack') + ' as ' + (testRes.user || 'bot') : (testRes.error || 'Failed'))}</div>` : ''}
      </div>
    </div>`;
  }

  function renderPluginsTab(d) {
    const plugins = d.plugins || [];
    const ts = d.texting_style || { enabled: true, bot_chat_only: true, platforms: '', extra_rules: '' };
    return `<div class="bk-grid">
      ${plugins.map((p) => `<div class="bk-card" data-plugin-name="${esc(p.name)}">
        <h3><span>${esc(p.title)}</span><span class="bk-badge ${p.enabled ? '' : 'warn'}">${p.enabled ? 'Enabled' : 'Disabled'}</span></h3>
        <div class="bk-muted">${esc(p.summary)}</div>
        <div class="bk-muted">Plugin: <code>${esc(p.name)}</code> · ${p.installed ? 'Installed in Hermes' : 'Bundled (click Sync)'}</div>
        <div class="bk-row">
          <button type="button" class="bk-btn ${p.enabled ? '' : 'go'}" data-toggle-plugin="${esc(p.name)}" data-want="${p.enabled ? '0' : '1'}">${p.enabled ? 'Disable' : 'Enable'}</button>
        </div>
      </div>`).join('')}
      <div class="bk-card">
        <h3>Texting Style Settings</h3>
        <label class="bk-row"><input type="checkbox" id="bkTsEnabled"${ts.enabled ? ' checked' : ''}><span>Enable short texting-style replies</span></label>
        <label class="bk-row"><input type="checkbox" id="bkTsBotOnly"${ts.bot_chat_only ? ' checked' : ''}><span>Only apply to Bot Mode chats ("Bot Chat")</span></label>
        <div class="bk-field"><label>Platforms allowlist (blank = all)</label><input class="bk-input" id="bkTsPlatforms" value="${esc(ts.platforms)}" placeholder="desktop,telegram,slack"></div>
        <div class="bk-field"><label>Extra style rules</label><textarea class="bk-textarea" id="bkTsExtra" placeholder="Optional custom tone notes…">${esc(ts.extra_rules)}</textarea></div>
        <div class="bk-row"><button type="button" class="bk-btn go" id="bkSaveTsBtn">Save Texting Style</button></div>
      </div>
    </div>`;
  }

  function render() {
    const d = state.data;
    if (!d) {
      root.innerHTML = '<div class="bk-main"><div class="bk-muted">Loading Bot Kit…</div></div>';
      return;
    }
    const enabledCount = (d.plugins || []).filter((p) => p.enabled).length;
    const tabs = [
      ['chat', 'Bot Mode Chat'],
      ['drafts', 'Email Drafts'],
      ['computer', 'Computer (Remote Mac)'],
      ['slack', 'Slack'],
      ['plugins', `Hermes Plugins (${enabledCount}/${(d.plugins || []).length})`],
    ];
    let body = '';
    if (state.tab === 'chat') body = renderChatTab(d);
    else if (state.tab === 'drafts') body = renderDraftsTab(d);
    else if (state.tab === 'computer') body = renderComputerTab(d);
    else if (state.tab === 'slack') body = renderSlackTab(d);
    else body = renderPluginsTab(d);

    root.innerHTML = `
      <header class="bk-top">
        <div class="bk-brand"><img src="favicon.svg" width="20" height="20" alt=""><span>Bot Kit</span></div>
        <span class="bk-badge">Hermes ${esc(d.hermes_version || 'v0.23.3')}</span>
        <span class="bk-muted">${esc(d.hermes_home || '')}</span>
        <span class="bk-spacer"></span>
        <button type="button" class="bk-btn go" id="bkSyncBtn" ${state.busyOp === 'sync_plugins' ? 'disabled' : ''}>Sync Plugins to Hermes</button>
        <button type="button" class="bk-btn" id="bkRefreshBtn">Refresh</button>
      </header>
      <nav class="bk-tabs" role="tablist">
        ${tabs.map(([id, label]) => `<button type="button" role="tab" aria-selected="${state.tab === id}" class="bk-tab${state.tab === id ? ' on' : ''}" data-tab="${id}">${esc(label)}</button>`).join('')}
      </nav>
      <main class="bk-main">${body}</main>
    `;

    root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { state.tab = b.dataset.tab; render(); }));
    root.querySelectorAll('[data-bot]').forEach((b) => b.addEventListener('click', () => { state.activeBot = b.dataset.bot; render(); }));
    root.querySelectorAll('[data-toggle-plugin]').forEach((b) => b.addEventListener('click', () => {
      runOp('toggle_plugin', { name: b.dataset.togglePlugin, enabled: b.dataset.want === '1' },
        `${b.dataset.togglePlugin} ${b.dataset.want === '1' ? 'enabled' : 'disabled'}`);
    }));
    root.querySelectorAll('[data-draft-send]').forEach((b) => b.addEventListener('click', () => runOp('draft_send', { draft_id: b.dataset.draftSend })));
    root.querySelectorAll('[data-draft-discard]').forEach((b) => b.addEventListener('click', () => runOp('draft_discard', { draft_id: b.dataset.draftDiscard }, 'Draft discarded')));

    const syncBtn = document.getElementById('bkSyncBtn');
    if (syncBtn) syncBtn.addEventListener('click', () => runOp('sync_plugins', {}, 'Synced bundled plugins into Hermes'));
    const refBtn = document.getElementById('bkRefreshBtn');
    if (refBtn) refBtn.addEventListener('click', loadState);

    const chatForm = document.getElementById('bkChatForm');
    const chatInput = document.getElementById('bkChatInput');
    if (chatInput) chatInput.addEventListener('input', (e) => { state.chatInput = e.target.value; });
    if (chatForm) chatForm.addEventListener('submit', (e) => { e.preventDefault(); sendBotChat(); });

    const createDraftBtn = document.getElementById('bkCreateDraftBtn');
    if (createDraftBtn) createDraftBtn.addEventListener('click', () => {
      state.draftForm.to = (document.getElementById('bkDraftTo') || {}).value || '';
      state.draftForm.subject = (document.getElementById('bkDraftSub') || {}).value || '';
      state.draftForm.body = (document.getElementById('bkDraftBody') || {}).value || '';
      runOp('draft_create', state.draftForm, 'Draft saved (waiting for your Send click)').then(() => {
        state.draftForm = { to: '', cc: '', subject: '', body: '' };
        render();
      });
    });

    const saveRulesBtn = document.getElementById('bkSaveRulesBtn');
    if (saveRulesBtn) saveRulesBtn.addEventListener('click', () => {
      runOp('draft_rules', {
        mode: (document.getElementById('bkRuleMode') || {}).value || 'approval',
        allowed: (document.getElementById('bkRuleAllowed') || {}).value || '',
      }, 'Email draft rules saved');
    });

    const leaseTake = document.getElementById('bkLeaseTake');
    if (leaseTake) leaseTake.addEventListener('click', () => runOp('lease_take', { viewer: 'assimilis-owner' }, 'You now hold control of the remote computer'));
    const leaseRelease = document.getElementById('bkLeaseRelease');
    if (leaseRelease) leaseRelease.addEventListener('click', () => runOp('lease_release', { viewer: 'assimilis-owner', force: true }, 'Handed control back to the bot'));

    const slackTestBtn = document.getElementById('bkSlackTestBtn');
    if (slackTestBtn) slackTestBtn.addEventListener('click', () => runOp('slack_test', {}));

    const saveTsBtn = document.getElementById('bkSaveTsBtn');
    if (saveTsBtn) saveTsBtn.addEventListener('click', () => {
      runOp('save_texting_style', {
        enabled: Boolean((document.getElementById('bkTsEnabled') || {}).checked),
        bot_chat_only: Boolean((document.getElementById('bkTsBotOnly') || {}).checked),
        platforms: (document.getElementById('bkTsPlatforms') || {}).value || '',
        extra_rules: (document.getElementById('bkTsExtra') || {}).value || '',
      }, 'Texting style settings saved');
    });
  }

  loadState();
})();
