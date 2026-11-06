/* Assimilis Quantgent Floating Telemetry HUD */
(() => {
  'use strict';

  if (window.AssimilisQuantgentHud) return;

  const STORAGE_KEY = 'assimilis-qg-hud-state';
  const isDesk = window.location.pathname.includes('/quantgent');

  let pollTimer = null;
  let lastData = null;
  let lastTradeCount = 0;
  let wasInTrade = false;
  let isDragging = false;
  let dragOffset = { x: 0, y: 0 };

  // Load saved state
  let state = {
    visible: true,
    expanded: false,
    x: null,
    y: null,
  };

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) state = { ...state, ...JSON.parse(saved) };
  } catch (_) {}

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  // Network helpers for both Assimilis WebUI and Quantgent Workstation
  async function fetchStatus() {
    const endpoints = isDesk
      ? ['api/status', '/assimilis/quantgent/api/status', '/api/assimilis/quantgent/status']
      : ['/api/assimilis/quantgent/status', '/assimilis/quantgent/api/status', 'api/status'];
    for (const ep of endpoints) {
      try {
        const target = ep.startsWith('/') ? ep : new URL(ep, document.baseURI).pathname;
        const resp = await fetch(target, { cache: 'no-store' });
        if (resp.ok) {
          return await resp.json();
        }
      } catch (_) {}
    }
    return null;
  }

  async function postControl(action, body = {}) {
    const endpoints = isDesk
      ? [`api/${action}`, `/assimilis/quantgent/api/${action}`, `/api/assimilis/quantgent/control/${action}`]
      : [`/api/assimilis/quantgent/control/${action}`, `/assimilis/quantgent/api/${action}`, `api/${action}`];
    let lastError = null;
    for (const ep of endpoints) {
      try {
        const target = ep.startsWith('/') ? ep : new URL(ep, document.baseURI).pathname;
        const resp = await fetch(target, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        if (resp.ok) {
          return await resp.json();
        }
        const errJson = await resp.json().catch(() => ({}));
        lastError = new Error(errJson.error || `HTTP ${resp.status}`);
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error('Network error');
  }

  // Helper DOM creator
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  // Toast Notification
  function showToast(message, isWin = null) {
    const toast = el('div', 'as-qg-toast');
    const icon = el('span', '', isWin === true ? '🎉' : isWin === false ? '⚠️' : '⚡');
    const txt = el('span', '', message);
    toast.append(icon, txt);
    if (isWin === true) toast.style.borderColor = '#22c55e';
    else if (isWin === false) toast.style.borderColor = '#ef4444';
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-10px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 350);
    }, 4500);
  }

  // Create HUD root
  const root = el('aside', 'as-qg-hud');
  root.id = 'assimilisQuantgentHud';
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Quantgent Live Telemetry');

  if (state.x !== null && state.y !== null) {
    root.style.left = `${state.x}px`;
    root.style.top = `${state.y}px`;
    root.style.right = 'auto';
    root.style.bottom = 'auto';
  }

  // Draggable logic
  function makeDraggable(handle) {
    handle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button') || e.target.closest('a')) return;
      isDragging = true;
      root.classList.add('dragging');
      const rect = root.getBoundingClientRect();
      dragOffset.x = e.clientX - rect.left;
      dragOffset.y = e.clientY - rect.top;
      e.preventDefault();
    });
  }

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const maxX = window.innerWidth - root.offsetWidth - 12;
    const maxY = window.innerHeight - root.offsetHeight - 12;
    let x = Math.max(12, Math.min(maxX, e.clientX - dragOffset.x));
    let y = Math.max(12, Math.min(maxY, e.clientY - dragOffset.y));
    root.style.left = `${x}px`;
    root.style.top = `${y}px`;
    root.style.right = 'auto';
    root.style.bottom = 'auto';
    state.x = x;
    state.y = y;
  });

  window.addEventListener('mouseup', () => {
    if (isDragging) {
      isDragging = false;
      root.classList.remove('dragging');
      saveState();
    }
  });

  // Render Pill View
  function renderPill(data) {
    root.replaceChildren();
    const pill = el('div', 'as-qg-pill');
    makeDraggable(pill);

    const trading = data?.trading || {};
    const running = !!trading.running;
    const inTrade = !!trading.inTrade;
    const stats = trading.stats || {};
    const netProfit = Number(stats.netProfit || 0);

    const dot = el('span', 'as-qg-pill-dot');
    if (inTrade) dot.classList.add('as-qg-dot-intrade');
    else if (running) dot.classList.add('as-qg-dot-running');
    else dot.classList.add('as-qg-dot-halted');

    const label = el('span', 'as-qg-pill-text');
    const strat = trading.strategy?.name || 'Quantgent';
    const statusText = inTrade ? 'IN TRADE' : running ? 'Scanning' : 'Stopped';
    const trades = stats.trades || 0;
    const winRate = Number(stats.winRatePct || 0).toFixed(0);

    const pnlSpan = el('span', `as-qg-pill-pnl ${netProfit >= 0 ? 'pos' : 'neg'}`);
    pnlSpan.textContent = `${netProfit >= 0 ? '+' : ''}$${netProfit.toFixed(2)}`;

    label.innerHTML = `<strong>${esc(strat)}</strong>: ${statusText} · ${trades}T (${winRate}%) · `;
    label.appendChild(pnlSpan);

    const expand = el('span', 'as-qg-pill-expand', '⤢');

    pill.append(dot, label, expand);
    pill.addEventListener('click', () => {
      if (isDragging) return;
      state.expanded = true;
      saveState();
      render(lastData);
    });

    root.appendChild(pill);
  }

  // Render Expanded Card View
  function renderCard(data) {
    root.replaceChildren();
    const card = el('div', 'as-qg-card');

    const trading = data?.trading || {};
    const running = !!trading.running;
    const inTrade = !!trading.inTrade;
    const stats = trading.stats || {};
    const account = trading.account || {};
    const netProfit = Number(stats.netProfit || 0);
    const balance = Number(account.balance || stats.balance || 0).toFixed(2);
    const trades = stats.trades || 0;
    const wins = stats.wins || 0;
    const losses = stats.losses || 0;
    const winRate = Number(stats.winRatePct || 0).toFixed(1);
    const symbol = trading.symbol || 'R_100';
    const stratName = trading.strategy?.name || 'Trend Follow';
    const currency = account.currency || 'USD';
    const isVirtual = account.isVirtual !== false;

    // Header
    const header = el('div', 'as-qg-header');
    makeDraggable(header);

    const title = el('div', 'as-qg-title');
    title.innerHTML = `<span>📈</span> Quantgent Live Desk`;

    const controls = el('div', 'as-qg-controls');
    const minBtn = el('button', 'as-qg-btn-icon', '—');
    minBtn.title = 'Minimize to pill';
    minBtn.onclick = () => {
      state.expanded = false;
      saveState();
      render(lastData);
    };

    const closeBtn = el('button', 'as-qg-btn-icon', '✕');
    closeBtn.title = 'Hide HUD';
    closeBtn.onclick = () => {
      window.AssimilisQuantgentHud.close();
    };

    controls.append(minBtn, closeBtn);
    header.append(title, controls);

    // Body
    const body = el('div', 'as-qg-body');

    // Section 1: Algorithm Pulse
    const secPulse = el('div', 'as-qg-section');
    const statusRow = el('div', 'as-qg-status-row');

    const statusBadge = el('span', 'as-qg-status-badge');
    if (inTrade) {
      statusBadge.className = 'as-qg-status-badge as-qg-badge-intrade';
      statusBadge.textContent = '● IN TRADE';
    } else if (running) {
      statusBadge.className = 'as-qg-status-badge as-qg-badge-active';
      statusBadge.textContent = '● RUNNING (AUTO)';
    } else {
      statusBadge.className = 'as-qg-status-badge as-qg-badge-paused';
      statusBadge.textContent = '○ STOPPED';
    }

    const metaText = el('span', 'as-qg-meta-text', `${symbol} · ${isVirtual ? 'Demo' : 'Real'}`);
    statusRow.append(statusBadge, metaText);

    const pulseDesc = el('div', 'as-qg-pulse-desc');
    if (!running) {
      pulseDesc.textContent = 'Engine paused. Click Start Trading below to activate.';
    } else if (inTrade) {
      pulseDesc.textContent = 'Order active! Contract settling on broker ticks…';
    } else {
      pulseDesc.textContent = `Analyzing ${symbol} ticks with ${stratName} for crossover signal.`;
    }

    secPulse.append(statusRow, pulseDesc);

    // Section 2: In-Trade / Last Order Inspection
    const secTrade = el('div', inTrade ? 'as-qg-trade-active' : 'as-qg-section');
    if (inTrade) {
      const tradeHeader = el('div', 'as-qg-trade-title');
      tradeHeader.innerHTML = `<span>⚡ ACTIVE CONTRACT</span><span>LIVE</span>`;

      const tradeDetails = el('div', 'as-qg-trade-details');
      const contractType = trading.pendingTrade?.type || 'CALL';
      const stakeVal = Number(trading.pendingTrade?.stake || data?.defaults?.stake || 0.35).toFixed(2);
      tradeDetails.innerHTML = `
        <span class="${contractType === 'CALL' ? 'as-qg-dir-call' : 'as-qg-dir-put'}">
          ${contractType === 'CALL' ? '▲ BUY CALL' : '▼ BUY PUT'}
        </span>
        <span>Stake: $${stakeVal} ${currency}</span>
      `;

      const ticksTrack = el('div', 'as-qg-ticks-track');
      for (let i = 0; i < 5; i++) {
        const pip = el('div', `as-qg-tick-pip ${i < 3 ? 'filled' : ''}`);
        ticksTrack.appendChild(pip);
      }

      secTrade.append(tradeHeader, tradeDetails, ticksTrack);
    } else {
      const recent = (trading.recentTrades && trading.recentTrades[0]) || null;
      const recentText = el('div', 'as-qg-pulse-desc');
      if (recent) {
        const profit = Number(recent.profit || 0);
        const won = profit > 0;
        recentText.innerHTML = `Last Order: <strong style="color:${won ? '#4ade80' : '#f87171'}">${won ? 'WON' : 'LOST'} ${won ? '+' : ''}$${profit.toFixed(2)}</strong> (${recent.type || 'TRADE'})`;
      } else {
        recentText.textContent = 'No orders placed in this session yet.';
      }
      secTrade.appendChild(recentText);
    }

    // Section 3: Performance Grid
    const grid = el('div', 'as-qg-stats-grid');

    const b1 = el('div', 'as-qg-stat-box');
    b1.innerHTML = `<div class="as-qg-stat-label">Trades Today</div><div class="as-qg-stat-val">${trades}</div>`;

    const b2 = el('div', 'as-qg-stat-box');
    b2.innerHTML = `<div class="as-qg-stat-label">Win Rate</div><div class="as-qg-stat-val">${winRate}% (${wins}W - ${losses}L)</div>`;

    const b3 = el('div', 'as-qg-stat-box');
    const pnlCol = netProfit >= 0 ? '#4ade80' : '#f87171';
    b3.innerHTML = `<div class="as-qg-stat-label">Net Profit</div><div class="as-qg-stat-val" style="color:${pnlCol}">${netProfit >= 0 ? '+' : ''}$${netProfit.toFixed(2)}</div>`;

    const b4 = el('div', 'as-qg-stat-box');
    b4.innerHTML = `<div class="as-qg-stat-label">Balance</div><div class="as-qg-stat-val">$${balance}</div>`;

    grid.append(b1, b2, b3, b4);

    // Section 4: Action Toolbar
    const actions = el('div', 'as-qg-actions');

    const toggleBtn = el('button', `as-qg-btn ${running ? 'as-qg-btn-pause' : 'as-qg-btn-start'}`);
    toggleBtn.textContent = running ? '⏸ Pause' : '▶ Start Trading';
    toggleBtn.onclick = async () => {
      toggleBtn.disabled = true;
      toggleBtn.textContent = '…';
      try {
        const action = running ? 'stop' : 'start';
        const body = running ? {} : { strategyId: 'trend_follow', symbol: 'R_100', executionMode: 'auto' };
        await postControl(action, body);
        await poll();
      } catch (err) {
        showToast(`Control failed: ${err.message}`, false);
      } finally {
        toggleBtn.disabled = false;
      }
    };

    const killBtn = el('button', 'as-qg-btn as-qg-btn-kill', '🛑 Kill');
    killBtn.title = 'Emergency Kill Switch';
    killBtn.onclick = async () => {
      if (!confirm('Activate Emergency Kill Switch for Quantgent?')) return;
      try {
        await postControl('kill', {});
        showToast('Quantgent Kill Switch Activated', false);
        await poll();
      } catch (err) {
        showToast(`Kill failed: ${err.message}`, false);
      }
    };

    const deskLink = el('a', 'as-qg-btn', isDesk ? '↗ Assimilis' : '↗ Desk');
    deskLink.href = isDesk ? '/assimilis/' : '/assimilis/quantgent/';
    deskLink.target = isDesk ? '_self' : '_blank';
    deskLink.rel = 'noopener';
    deskLink.title = isDesk ? 'Return to Assimilis Shell' : 'Open Full Workstation';

    actions.append(toggleBtn, killBtn, deskLink);

    body.append(secPulse, secTrade, grid, actions);
    card.append(header, body);
    root.appendChild(card);
  }

  function render(data) {
    if (!state.visible) {
      root.remove();
      return;
    }
    if (!root.isConnected && document.body) {
      document.body.appendChild(root);
    }
    if (state.expanded) {
      renderCard(data);
    } else {
      renderPill(data);
    }
  }

  // Polling loop
  async function poll() {
    clearTimeout(pollTimer);
    try {
      const data = await fetchStatus();
      if (data) {
        lastData = data;

        // Check for order transitions
        const currentTrades = data?.trading?.stats?.trades || 0;
        const currentInTrade = !!data?.trading?.inTrade;

        if (currentInTrade && !wasInTrade) {
          const contractType = data?.trading?.pendingTrade?.type || 'CONTRACT';
          const stake = data?.trading?.pendingTrade?.stake || '0.35';
          showToast(`⚡ Quantgent placed order: BUY ${contractType} ($${stake})`, null);
        } else if (currentTrades > lastTradeCount) {
          const recent = data?.trading?.recentTrades?.[0];
          const profit = Number(recent?.profit || 0);
          showToast(
            profit >= 0 ? `🎉 Quantgent Trade Settled: WON +$${profit.toFixed(2)}` : `⚠️ Quantgent Trade Settled: LOST -$${Math.abs(profit).toFixed(2)}`,
            profit >= 0
          );
        }

        lastTradeCount = currentTrades;
        wasInTrade = currentInTrade;
        render(data);
      }
    } catch (_) {
      // Offline / service restarting
    }

    const interval = (lastData?.trading?.running || lastData?.trading?.inTrade) ? 1500 : 4000;
    pollTimer = setTimeout(poll, interval);
  }

  // Public API
  window.AssimilisQuantgentHud = {
    open: () => {
      state.visible = true;
      state.expanded = true;
      saveState();
      render(lastData);
      poll();
    },
    close: () => {
      state.visible = false;
      saveState();
      render(lastData);
    },
    toggle: () => {
      state.visible = !state.visible;
      saveState();
      render(lastData);
      if (state.visible) poll();
    },
    minimize: () => {
      state.expanded = false;
      saveState();
      render(lastData);
    },
    maximize: () => {
      state.expanded = true;
      saveState();
      render(lastData);
    }
  };

  // Keyboard shortcut Alt+Q to toggle HUD
  window.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 'q' || e.key === 'Q')) {
      e.preventDefault();
      window.AssimilisQuantgentHud.toggle();
    }
  });

  // Start initialization
  function init() {
    if (state.visible) {
      poll();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
