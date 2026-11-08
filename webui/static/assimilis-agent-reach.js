/* Assimilis Agent Reach — Cross-Platform Intelligence & Omni Reading Tool.
   Provides unified access to 14 internet platforms: GitHub, YouTube, Reddit, X/Twitter,
   Bilibili, Xiaohongshu, V2EX, Xueqiu, LinkedIn, Boss Zhipin, Facebook, Instagram, Xiaoyuzhou, Web.
*/
(() => {
  'use strict';

  if (window.AssimilisAgentReach) return;

  let current = null;
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const ICONS = {
    radar: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z"/><path d="M12 6a6 6 0 1 0 6 6 6 6 0 0 0-6-6zm0 10a4 4 0 1 1 4-4 4 4 0 0 1-4 4z"/><line x1="12" y1="12" x2="19" y2="5"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    book: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    refresh: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
    close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    play: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>'
  };

  const CHANNELS_META = {
    github: { name: 'GitHub', icon: 'GH', desc: 'Repositories, READMEs, Issues, PRs, and comments', defaultAction: 'search' },
    twitter: { name: 'Twitter / X', icon: 'X', desc: 'Tweets, profiles, reply threads, and search', defaultAction: 'search' },
    youtube: { name: 'YouTube', icon: 'YT', desc: 'Video metadata, captions, subtitles, and audio transcripts', defaultAction: 'read' },
    reddit: { name: 'Reddit', icon: 'RD', desc: 'Posts, comment trees, and subreddit trends', defaultAction: 'search' },
    web: { name: 'Web Search', icon: 'WB', desc: 'Exa neural semantic search and clean Jina text reading', defaultAction: 'search' },
    bilibili: { name: 'Bilibili', icon: 'BL', desc: 'Bilibili video search, details, hot lists, and subtitles', defaultAction: 'search' },
    xiaohongshu: { name: 'Xiaohongshu', icon: 'XH', desc: 'Notes, explore feed, and public comments', defaultAction: 'search' },
    v2ex: { name: 'V2EX', icon: 'V2', desc: 'Hot topics, node discussions, and user profiles', defaultAction: 'hot' },
    xueqiu: { name: 'Xueqiu (Snowball)', icon: 'XQ', desc: 'Realtime stock quotes, hot stocks, and investor posts', defaultAction: 'hot_stocks' },
    linkedin: { name: 'LinkedIn', icon: 'IN', desc: 'Public job listings and full JD parsing', defaultAction: 'jobs' },
    boss: { name: 'Boss Zhipin', icon: 'BZ', desc: 'Tech and industry recruitment positions & details', defaultAction: 'search' },
    facebook: { name: 'Facebook', icon: 'FB', desc: 'Public search and profile data extraction', defaultAction: 'search' },
    instagram: { name: 'Instagram', icon: 'IG', desc: 'User profiles, bio search, and recent posts', defaultAction: 'search' },
    xiaoyuzhou: { name: 'Xiaoyuzhou', icon: 'XZ', desc: 'Podcast episode transcriptions via Whisper', defaultAction: 'transcribe' }
  };

  async function apiFetch(path, opts = {}) {
    const res = await fetch(path, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...opts
    });
    if (!res.ok) {
      throw new Error(`API ${path} returned HTTP ${res.status}`);
    }
    return await res.json();
  }

  function renderOmniTab(container, state) {
    container.replaceChildren();

    // Omni Search / URL Input Box
    const box = el('div', 'as-reach-omni-box');
    const row = el('div', 'as-reach-omni-row');

    const modeSelect = el('select', 'as-reach-mode-select');
    modeSelect.setAttribute('aria-label', 'Mode or channel');
    const optUrl = el('option', null, '🌐 Auto URL Reader');
    optUrl.value = '__auto_read__';
    modeSelect.append(optUrl);

    for (const [chId, meta] of Object.entries(CHANNELS_META)) {
      const opt = el('option', null, `${meta.icon} ${meta.name}`);
      opt.value = chId;
      modeSelect.append(opt);
    }

    const actionSelect = el('select', 'as-reach-mode-select');
    actionSelect.setAttribute('aria-label', 'Action');
    actionSelect.style.display = 'none';

    const inputWrap = el('div', 'as-reach-input-wrap');
    const input = el('input', 'as-reach-input');
    input.type = 'text';
    input.placeholder = 'Paste any link (GitHub, YouTube, Reddit, X) or enter a search query…';
    inputWrap.append(input);

    const limitSelect = el('select', 'as-reach-mode-select');
    limitSelect.style.minWidth = '80px';
    limitSelect.innerHTML = '<option value="5">5 results</option><option value="10">10 results</option><option value="20">20 results</option>';

    const runBtn = el('button', 'as-reach-btn primary');
    runBtn.innerHTML = `${ICONS.search} <span>Execute</span>`;

    row.append(modeSelect, actionSelect, inputWrap, limitSelect, runBtn);
    box.append(row);

    // Dynamic Action update when mode changes
    function updateActions() {
      const ch = modeSelect.value;
      if (ch === '__auto_read__') {
        actionSelect.style.display = 'none';
        limitSelect.style.display = 'none';
        input.placeholder = 'Paste any URL (https://github.com/..., https://meet.google.com/..., etc.)';
      } else {
        actionSelect.style.display = '';
        limitSelect.style.display = '';
        actionSelect.replaceChildren();
        
        // Find actions from channels payload or fallback
        const chData = state.channelsData?.channels?.find(c => c.name === ch);
        const actions = chData?.actions?.map(a => a.name) || [CHANNELS_META[ch]?.defaultAction || 'search'];
        
        for (const act of actions) {
          const opt = el('option', null, act.toUpperCase());
          opt.value = act;
          actionSelect.append(opt);
        }
        input.placeholder = `Enter query or identifier for ${CHANNELS_META[ch]?.name || ch} ${actionSelect.value}…`;
      }
    }
    modeSelect.addEventListener('change', updateActions);
    actionSelect.addEventListener('change', () => {
      input.placeholder = `Enter query or identifier for ${modeSelect.value} ${actionSelect.value}…`;
    });

    // Quick pills
    const opts = el('div', 'as-reach-omni-opts');
    const pills = el('div', 'as-reach-quick-pills');
    pills.append(el('span', null, 'Quick Examples:'));

    const examples = [
      { label: 'GitHub: NousResearch/hermes-agent', mode: 'github', action: 'read', val: 'NousResearch/hermes-agent' },
      { label: 'Reddit: r/LocalLLaMA', mode: 'reddit', action: 'subreddit', val: 'LocalLLaMA' },
      { label: 'V2EX: Hot Topics', mode: 'v2ex', action: 'hot', val: '' },
      { label: 'Xueqiu: Hot Stocks', mode: 'xueqiu', action: 'hot_stocks', val: '' },
      { label: 'Web: AI Agent Breakthroughs', mode: 'web', action: 'search', val: 'autonomous AI agents open source' },
      { label: 'Twitter: @karpathy tweets', mode: 'twitter', action: 'tweets', val: 'karpathy' }
    ];

    for (const ex of examples) {
      const p = el('button', 'as-reach-pill', ex.label);
      p.type = 'button';
      p.addEventListener('click', () => {
        modeSelect.value = ex.mode;
        updateActions();
        actionSelect.value = ex.action;
        input.value = ex.val;
        execute();
      });
      pills.append(p);
    }
    opts.append(pills);
    box.append(opts);
    container.append(box);

    // Results container
    const results = el('div', 'as-reach-results');
    const resHead = el('div', 'as-reach-results-head');
    resHead.innerHTML = '<span>Live Output & Verified Content</span><span id="asReachTelemetry">Ready</span>';
    const resBody = el('div', 'as-reach-results-body');
    resBody.innerHTML = `
      <div class="as-reach-empty">
        ${ICONS.radar}
        <p>No queries executed yet. Paste a link or select a platform to fetch real-time intelligence.</p>
      </div>
    `;
    results.append(resHead, resBody);
    container.append(results);

    async function execute() {
      const queryVal = input.value.trim();
      const mode = modeSelect.value;
      const telem = document.getElementById('asReachTelemetry');
      
      runBtn.disabled = true;
      runBtn.innerHTML = `<span class="as-reach-spinner"></span> <span>Fetching…</span>`;
      if (telem) telem.textContent = 'Executing via Agent Reach…';

      try {
        let payload = {};
        if (mode === '__auto_read__') {
          if (!queryVal) throw new Error('Please enter a URL to read.');
          payload = { action: 'read', url: queryVal };
        } else {
          payload = {
            channel: mode,
            action: actionSelect.value,
            query: queryVal,
            limit: parseInt(limitSelect.value, 10) || 5
          };
        }

        const data = await apiFetch('/api/assimilis/agent-reach/query', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        renderOutput(data, resBody, telem);
      } catch (err) {
        if (telem) telem.textContent = 'Error';
        resBody.innerHTML = `
          <div class="as-reach-card" style="border-color: #ff3355;">
            <strong style="color:#ff4a62;">Query Execution Failed</strong>
            <p style="color:#e0d8e8; margin: 4px 0;">${err.message}</p>
          </div>
        `;
      } finally {
        runBtn.disabled = false;
        runBtn.innerHTML = `${ICONS.search} <span>Execute</span>`;
      }
    }

    runBtn.addEventListener('click', execute);
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') execute();
    });
  }

  function renderOutput(data, container, telem) {
    container.replaceChildren();

    if (!data || (!data.ok && !data.items?.length)) {
      const err = data?.error?.message || data?.error || 'No results returned';
      container.innerHTML = `
        <div class="as-reach-card" style="border-color: #ff3355;">
          <strong style="color:#ff4a62;">Agent Reach Error</strong>
          <p style="color:#e0d8e8; margin: 4px 0;">${err}</p>
        </div>
      `;
      return;
    }

    const items = data.items || [];
    const meta = data.meta || {};
    const elapsed = meta.elapsed_ms != null ? `${meta.elapsed_ms}ms` : '';
    const backend = data.backend ? `Backend: ${data.backend}` : '';

    if (telem) {
      telem.textContent = `Found ${items.length} items ${backend ? '· ' + backend : ''} ${elapsed ? '· ' + elapsed : ''}`;
    }

    if (!items.length) {
      container.innerHTML = `
        <div class="as-reach-empty">
          <p>Query executed cleanly, but returned 0 items from the platform.</p>
        </div>
      `;
      return;
    }

    // Top action bar
    const topBar = el('div', null);
    topBar.style.display = 'flex';
    topBar.style.justifyContent = 'flex-end';
    topBar.style.gap = '8px';
    topBar.style.marginBottom = '10px';

    const copyAll = el('button', 'as-reach-btn');
    copyAll.innerHTML = `${ICONS.copy} <span>Copy Full Transcript / Text</span>`;
    copyAll.addEventListener('click', () => {
      const fullText = items.map(i => `${i.title || ''}\n${i.url || ''}\n${i.text || ''}`).join('\n\n---\n\n');
      navigator.clipboard.writeText(fullText);
      copyAll.innerHTML = `${ICONS.check} <span>Copied!</span>`;
      setTimeout(() => { copyAll.innerHTML = `${ICONS.copy} <span>Copy Full Transcript / Text</span>`; }, 2000);
    });

    const inspectJson = el('button', 'as-reach-btn');
    inspectJson.innerHTML = `<span>JSON</span>`;
    inspectJson.addEventListener('click', () => {
      const rawPre = container.querySelector('.as-reach-raw-json');
      if (rawPre) rawPre.style.display = rawPre.style.display === 'none' ? 'block' : 'none';
    });

    topBar.append(copyAll, inspectJson);
    container.append(topBar);

    for (const item of items) {
      const card = el('div', 'as-reach-card');
      const headRow = el('div', 'as-reach-card-title-row');

      if (item.url) {
        const link = el('a', 'as-reach-card-title', item.title || item.url);
        link.href = item.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        headRow.append(link);
      } else {
        headRow.append(el('strong', 'as-reach-card-title', item.title || 'Result Item'));
      }

      const metaRow = el('div', 'as-reach-card-meta');
      if (item.author) metaRow.append(el('span', null, `👤 ${item.author}`));
      if (item.published_at) metaRow.append(el('span', null, `📅 ${new Date(item.published_at).toLocaleString()}`));
      headRow.append(metaRow);
      card.append(headRow);

      if (item.text) {
        const textBlock = el('div', 'as-reach-card-text', item.text);
        card.append(textBlock);
      }

      // Badges / Metrics
      const raw = item.raw || {};
      const badges = el('div', 'as-reach-card-badges');
      if (raw.stargazers_count != null) badges.append(el('span', 'as-reach-tag', `★ ${raw.stargazers_count.toLocaleString()}`));
      if (raw.forks_count != null) badges.append(el('span', 'as-reach-tag', `⑂ ${raw.forks_count.toLocaleString()}`));
      if (raw.language) badges.append(el('span', 'as-reach-tag', raw.language));
      if (raw.views != null) badges.append(el('span', 'as-reach-tag', `👁 ${raw.views.toLocaleString()}`));
      if (raw.replies_count != null) badges.append(el('span', 'as-reach-tag', `💬 ${raw.replies_count} replies`));
      if (badges.children.length) card.append(badges);

      container.append(card);
    }

    // Hidden raw JSON inspector
    const rawBox = el('pre', 'as-reach-pre as-reach-raw-json');
    rawBox.style.display = 'none';
    rawBox.textContent = JSON.stringify(data, null, 2);
    container.append(rawBox);
  }

  function renderChannelsTab(container, state) {
    container.replaceChildren();

    const grid = el('div', 'as-reach-grid');
    const doctorChans = state.doctorData?.result?.channels || [];
    const channelsList = state.channelsData?.channels || [];

    for (const [chId, meta] of Object.entries(CHANNELS_META)) {
      const card = el('div', 'as-reach-ch-card');
      const docInfo = doctorChans.find(c => c.channel === chId);
      const chanSpec = channelsList.find(c => c.name === chId);

      const head = el('div', 'as-reach-ch-head');
      const nameGroup = el('div', 'as-reach-ch-name-group');
      const icon = el('div', 'as-reach-ch-icon', meta.icon);
      const name = el('span', 'as-reach-ch-name', meta.name);
      nameGroup.append(icon, name);

      const status = docInfo?.reach_status || (docInfo?.verified_actions?.length ? 'ready' : 'available');
      const badge = el('span', `as-reach-badge ${status === 'ready' ? 'live' : ''}`, status);
      head.append(nameGroup, badge);

      const desc = el('p', 'as-reach-ch-desc', meta.desc);

      // Actions
      const actsWrap = el('div', 'as-reach-ch-actions');
      const actions = chanSpec?.actions?.map(a => a.name) || [meta.defaultAction];
      for (const act of actions) {
        const chip = el('button', 'as-reach-action-chip', act);
        chip.type = 'button';
        chip.title = `Run ${act} on ${meta.name}`;
        chip.addEventListener('click', () => {
          state.switchTab('omni');
          const modeSel = state.dialog.querySelector('.as-reach-mode-select');
          if (modeSel) {
            modeSel.value = chId;
            modeSel.dispatchEvent(new Event('change'));
            const actSel = state.dialog.querySelectorAll('.as-reach-mode-select')[1];
            if (actSel) actSel.value = act;
          }
        });
        actsWrap.append(chip);
      }

      // Foot
      const foot = el('div', 'as-reach-ch-foot');
      const backends = chanSpec?.actions?.[0]?.backends || [];
      const beText = backends.length ? `Via: ${backends.join(', ')}` : 'Public Web / API';
      foot.append(el('span', 'as-reach-subtitle', beText));

      const testBtn = el('button', 'as-reach-btn');
      testBtn.style.padding = '4px 8px';
      testBtn.style.fontSize = '0.75rem';
      testBtn.textContent = 'Test Check';
      testBtn.addEventListener('click', async () => {
        testBtn.textContent = 'Testing…';
        try {
          const res = await apiFetch('/api/assimilis/agent-reach/check', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channel: chId })
          });
          const passed = res.results?.some(r => r.passed);
          testBtn.textContent = passed ? 'Verified ✓' : 'Failed ✗';
          testBtn.style.color = passed ? '#00e6a0' : '#ff4a62';
        } catch (_) {
          testBtn.textContent = 'Error';
        }
      });
      foot.append(testBtn);

      card.append(head, desc, actsWrap, foot);
      grid.append(card);
    }

    container.append(grid);
  }

  function renderDoctorTab(container, state) {
    container.replaceChildren();
    const panel = el('div', 'as-reach-doctor-panel');

    const stats = el('div', 'as-reach-stat-grid');
    const doc = state.doctorData?.result || {};
    const ver = doc.version || '1.6.1';
    const totalChans = Object.keys(CHANNELS_META).length;
    const readyChans = (doc.channels || []).filter(c => c.reach_status === 'ready').length;

    const b1 = el('div', 'as-reach-stat-card');
    b1.innerHTML = `<span class="lbl">Agent Reach Engine</span><span class="val" style="color:#00e6a0;">v${ver} · Verified</span>`;
    
    const b2 = el('div', 'as-reach-stat-card');
    b2.innerHTML = `<span class="lbl">Active Channels</span><span class="val">${readyChans} / ${totalChans}</span>`;

    const b3 = el('div', 'as-reach-stat-card');
    const brw = state.browserData?.result || {};
    const brwStatus = brw.running ? 'Running' : 'Ready (On-Demand)';
    b3.innerHTML = `<span class="lbl">Headless Chrome</span><span class="val">${brwStatus}</span>`;

    const b4 = el('div', 'as-reach-stat-card');
    b4.innerHTML = `<span class="lbl">Assimilis Native Tool</span><span class="val" style="color:#ff3355;">Live · Gated</span>`;

    stats.append(b1, b2, b3, b4);
    panel.append(stats);

    // Capabilities table
    const tableWrap = el('div', null);
    tableWrap.innerHTML = '<h4 style="margin: 16px 0 8px; color: #fff;">Verified Channels & Platform Status</h4>';
    const table = el('table', 'as-reach-tools-table');
    table.innerHTML = `
      <thead>
        <tr>
          <th>Channel</th>
          <th>Level</th>
          <th>Verified Actions</th>
          <th>Authentication Policy</th>
          <th>Public Web Fallback</th>
        </tr>
      </thead>
      <tbody>
        ${(doc.channels || []).map(c => `
          <tr>
            <td><strong>${c.channel}</strong></td>
            <td><span class="as-reach-tag">${c.level}</span></td>
            <td>${(c.verified_actions || []).join(', ') || '<span style="color:#888;">Available on demand</span>'}</td>
            <td>${c.authentication?.note || 'Only if required'}</td>
            <td>${c.public_access || 'Public access first'}</td>
          </tr>
        `).join('')}
      </tbody>
    `;
    tableWrap.append(table);
    panel.append(tableWrap);

    // Full diagnostic run
    const diagBox = el('div', 'as-reach-omni-box');
    diagBox.style.marginTop = '12px';
    const diagHead = el('div', null);
    diagHead.style.display = 'flex';
    diagHead.style.justifyContent = 'space-between';
    diagHead.style.alignItems = 'center';

    const diagTitle = el('strong', null, 'Live Diagnostic Check (All Channels)');
    const runDiagBtn = el('button', 'as-reach-btn primary');
    runDiagBtn.innerHTML = `${ICONS.refresh} <span>Run All Tests</span>`;

    diagHead.append(diagTitle, runDiagBtn);
    const diagOut = el('pre', 'as-reach-pre');
    diagOut.style.marginTop = '12px';
    diagOut.style.display = 'none';

    runDiagBtn.addEventListener('click', async () => {
      runDiagBtn.disabled = true;
      runDiagBtn.innerHTML = `<span class="as-reach-spinner"></span> <span>Running Checks…</span>`;
      diagOut.style.display = 'block';
      diagOut.textContent = 'Testing all active platforms...';
      try {
        const res = await apiFetch('/api/assimilis/agent-reach/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        diagOut.textContent = JSON.stringify(res, null, 2);
      } catch (e) {
        diagOut.textContent = `Diagnostic error: ${e.message}`;
      } finally {
        runDiagBtn.disabled = false;
        runDiagBtn.innerHTML = `${ICONS.refresh} <span>Run All Tests</span>`;
      }
    });

    diagBox.append(diagHead, diagOut);
    panel.append(diagBox);

    container.append(panel);
  }

  function renderAgentDocTab(container) {
    container.replaceChildren();

    const wrap = el('div', null);
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.gap = '16px';

    wrap.innerHTML = `
      <div class="as-reach-omni-box">
        <h3 style="margin: 0 0 8px; color: #fff;">Assimilis Agent Tool Integration: <code>agent_reach</code></h3>
        <p style="color: #c0b8cb; font-size: 0.9rem; line-height: 1.5; margin: 0 0 12px;">
          Assimilis provides the native tool hook <code>agent_reach</code> to the agent engine. 
          The agent can automatically call this tool whenever you provide a link or ask for research across social or code platforms.
        </p>

        <h4 style="color: #ff667f; margin: 12px 0 6px;">1. Universal Link Reading</h4>
        <pre class="as-reach-pre">agent_reach(action="read", url="https://github.com/NousResearch/hermes-agent")</pre>

        <h4 style="color: #ff667f; margin: 12px 0 6px;">2. Multi-Platform Search</h4>
        <pre class="as-reach-pre">agent_reach(action="search", channel="reddit", query="LocalLLaMA", limit=5)</pre>

        <h4 style="color: #ff667f; margin: 12px 0 6px;">3. YouTube Subtitles & Transcripts</h4>
        <pre class="as-reach-pre">agent_reach(action="subtitle", channel="youtube", query="https://www.youtube.com/watch?v=dQw4w9WgXcQ")</pre>

        <h4 style="color: #ff667f; margin: 12px 0 6px;">4. Real-time Market Quotes & Stock Trends</h4>
        <pre class="as-reach-pre">agent_reach(action="hot_stocks", channel="xueqiu")</pre>

        <h4 style="color: #ff667f; margin: 12px 0 6px;">5. CLI Terminal Usage</h4>
        <pre class="as-reach-pre"># Directly from SSH / Terminal:
agent-reach read https://github.com/NousResearch/hermes-agent
agent-reach v2ex hot
agent-reach doctor</pre>
      </div>
    `;

    container.append(wrap);
  }

  function open(anchor) {
    if (current) {
      current.dialog.focus();
      return current.dialog;
    }

    const dialog = el('dialog', 'as-reach-dialog');
    dialog.setAttribute('aria-label', 'Assimilis Agent Reach Intelligence Deck');

    const container = el('div', 'as-reach-container');

    // Header
    const header = el('header', 'as-reach-header');
    const brand = el('div', 'as-reach-brand');
    const logo = el('div', 'as-reach-logo');
    logo.innerHTML = ICONS.radar;

    const titleBlock = el('div', 'as-reach-title-block');
    const h2 = el('h2', null, 'Assimilis Agent Reach');
    const liveBadge = el('span', 'as-reach-badge live', 'LIVE 14 CHANNELS');
    h2.append(liveBadge);

    const sub = el('p', 'as-reach-subtitle', 'Omni-platform intelligence deck · GitHub, YouTube, Reddit, X/Twitter, Bilibili, V2EX, Jobs, Stocks');
    titleBlock.append(h2, sub);
    brand.append(logo, titleBlock);

    const headerActions = el('div', 'as-reach-header-actions');
    const refreshBtn = el('button', 'as-reach-btn');
    refreshBtn.innerHTML = `${ICONS.refresh} <span>Refresh</span>`;

    const closeBtn = el('button', 'as-reach-btn close-btn');
    closeBtn.setAttribute('aria-label', 'Close Agent Reach');
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', close);

    headerActions.append(refreshBtn, closeBtn);
    header.append(brand, headerActions);
    container.append(header);

    // Tabs
    const tabsBar = el('nav', 'as-reach-tabs');
    const tabs = [
      { id: 'omni', label: 'Omni Reach & Reader', icon: ICONS.search },
      { id: 'channels', label: '14 Channels Matrix', count: '14', icon: ICONS.radar },
      { id: 'doctor', label: 'Diagnostics & Health', icon: ICONS.check },
      { id: 'agent-guide', label: 'Agent Tools & Syntax', icon: ICONS.book }
    ];

    const tabButtons = {};
    for (const t of tabs) {
      const btn = el('button', 'as-reach-tab');
      btn.type = 'button';
      btn.innerHTML = `${t.icon} <span>${t.label}</span>`;
      if (t.count) btn.innerHTML += ` <span class="as-reach-tab-count">${t.count}</span>`;
      btn.addEventListener('click', () => switchTab(t.id));
      tabButtons[t.id] = btn;
      tabsBar.append(btn);
    }
    container.append(tabsBar);

    // Main
    const main = el('main', 'as-reach-main');
    container.append(main);

    dialog.append(container);
    document.body.append(dialog);

    const state = {
      dialog,
      activeTab: 'omni',
      channelsData: null,
      doctorData: null,
      browserData: null,
      switchTab
    };
    current = state;

    function switchTab(tabId) {
      state.activeTab = tabId;
      for (const [id, btn] of Object.entries(tabButtons)) {
        btn.classList.toggle('active', id === tabId);
      }
      if (tabId === 'omni') renderOmniTab(main, state);
      else if (tabId === 'channels') renderChannelsTab(main, state);
      else if (tabId === 'doctor') renderDoctorTab(main, state);
      else if (tabId === 'agent-guide') renderAgentDocTab(main);
    }

    async function loadData() {
      try {
        const ov = await apiFetch('/api/assimilis/agent-reach/overview');
        state.channelsData = ov.channels;
        state.doctorData = ov.doctor;
        state.browserData = ov.browser;
      } catch (err) {
        console.warn('Failed to load agent-reach overview:', err);
      }
      switchTab(state.activeTab);
    }

    refreshBtn.addEventListener('click', () => {
      refreshBtn.innerHTML = `<span class="as-reach-spinner"></span> <span>Refreshing…</span>`;
      loadData().finally(() => {
        refreshBtn.innerHTML = `${ICONS.refresh} <span>Refresh</span>`;
      });
    });

    dialog.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });

    dialog.showModal();
    loadData();
    return dialog;
  }

  function close() {
    if (!current) return;
    const dialog = current.dialog;
    current = null;
    dialog.close();
    dialog.remove();
  }

  window.AssimilisAgentReach = Object.freeze({ open, close });
})();
