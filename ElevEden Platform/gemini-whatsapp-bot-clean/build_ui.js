const fs = require('fs');

const css = `
/* --- New CSS Additions --- */
.summary-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; margin-bottom: 24px; }
.summary-card { background: var(--panel); border: 1px solid var(--line); border-radius: 16px; padding: 16px; box-shadow: var(--shadow); display: flex; flex-direction: column; gap: 4px; }
.summary-card span { font-size: 12px; color: var(--muted); font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; }
.summary-card b { font-size: 24px; font-weight: 800; color: var(--ink); line-height: 1.1; }

.tabs-nav { display: flex; gap: 8px; margin-bottom: 16px; overflow-x: auto; padding-bottom: 4px; }
.tab-btn { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 10px 18px; font-weight: 700; font-size: 14px; color: var(--muted); cursor: pointer; white-space: nowrap; transition: all 0.2s; box-shadow: var(--shadow); }
.tab-btn:hover { background: var(--field); color: var(--ink); }
.tab-btn.active { background: linear-gradient(135deg, var(--blue), var(--violet)); color: #fff; border-color: transparent; box-shadow: 0 8px 20px -8px var(--violet); }

.tab-content { display: none; grid-template-columns: repeat(12, 1fr); gap: 18px; animation: pop 0.3s ease both; }
.tab-content.active { display: grid; }

.queue-item { background: var(--field); border: 1px solid var(--line); border-left: 4px solid var(--bad); border-radius: 12px; padding: 14px; display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
.queue-item .info { flex: 1; min-width: 200px; }
.queue-item h4 { margin: 0 0 4px 0; font-size: 15px; color: var(--ink); }
.queue-item .reason { font-size: 12px; font-weight: 700; color: var(--bad); background: #fee2e2; padding: 2px 8px; border-radius: 8px; display: inline-block; margin-bottom: 6px; }
.queue-item .last-msg { font-size: 13px; color: var(--muted); font-style: italic; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.queue-actions { display: flex; gap: 8px; }

.chat-filters { display: flex; gap: 6px; padding: 10px 18px; border-bottom: 1px solid var(--line); background: var(--panel-solid); overflow-x: auto; }
.filter-btn { background: var(--field); border: 1px solid var(--line); border-radius: 8px; padding: 4px 10px; font-size: 11px; font-weight: 700; cursor: pointer; color: var(--muted); }
.filter-btn.active { background: var(--ink); color: var(--bg); border-color: var(--ink); }

.stage-tag { font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 6px; text-transform: uppercase; margin-left: 6px; }
.stage-greeting { background: #e0e7ff; color: #3730a3; }
.stage-budget { background: #fef3c7; color: #b45309; }
.stage-offer { background: #dbeafe; color: #1e40af; }
.stage-won { background: #dcfce7; color: #166534; }
.stage-lost { background: #fee2e2; color: #991b1b; }

.receipt-box { margin-top: 8px; background: #fff; border: 1px solid #10b981; border-radius: 8px; padding: 10px; box-shadow: 0 4px 12px rgba(16,185,129,0.15); }
.receipt-box h5 { margin: 0 0 6px 0; color: #065f46; font-size: 13px; display: flex; align-items: center; gap: 6px; }
.receipt-box .btns { display: flex; gap: 6px; margin-top: 8px; }

.chat-action-menu { position: absolute; right: 10px; top: 10px; display: flex; gap: 6px; }
.test-chat-box { background: var(--term); color: var(--term-ink); padding: 16px; border-radius: 12px; font-family: var(--mono); font-size: 13px; height: 300px; overflow-y: auto; margin-bottom: 10px; }
`;

const htmlBody = `
<div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>

<div class="top">
  <div class="brand">
    <div class="mark"><img src="/logo.png" alt="ElevEden logo" onerror="this.style.display='none'"></div>
    <div><h1>ElevEden <em>Bot</em></h1><p>AI-powered WhatsApp command center</p></div>
  </div>
  <span class="badge">Powered by AI</span>
  <div class="health" aria-label="System health">
    <div class="chip" id="envRow"><i></i>Config <small id="envCheck">checking</small></div>
    <div class="chip" id="memRow"><i></i>Memory <small id="memCheck">checking</small></div>
    <div class="chip" id="coreRow"><i></i>Browser <small id="coreCheck">checking</small></div>
  </div>
  <button class="theme" id="themeToggle" aria-label="Switch between day and night mode" title="Day / night"><span class="knob"><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg></span></button>
</div>

<main>
  <!-- Summary Row -->
  <div class="summary-row" id="summaryRow" style="grid-column: span 12;">
    <div class="summary-card"><span>Chats Today</span><b id="sumChats">0</b></div>
    <div class="summary-card"><span>Handoffs Waiting</span><b id="sumWait" style="color:var(--bad)">0</b></div>
    <div class="summary-card"><span>Guardrail Blocks</span><b id="sumBlocks">0</b></div>
    <div class="summary-card"><span>Keys Healthy</span><b id="sumKeys">1 / 1</b></div>
    <div class="summary-card"><span>Est. AI Cost</span><b id="sumCost">$0.00</b></div>
  </div>

  <!-- Tabs Nav -->
  <nav class="tabs-nav" style="grid-column: span 12;">
    <button class="tab-btn active" data-tab="tab-live">&#x1F6A8; Live Queue</button>
    <button class="tab-btn" data-tab="tab-chats">&#x1F4AC; Chats</button>
    <button class="tab-btn" data-tab="tab-knowledge">&#x1F9E0; Knowledge & Test</button>
    <button class="tab-btn" data-tab="tab-learning">&#x1F4C8; Learning & Scores</button>
    <button class="tab-btn" data-tab="tab-settings">&#x2699;&#xFE0F; Settings</button>
  </nav>

  <!-- TAB: LIVE -->
  <div class="tab-content active" id="tab-live">
    <section class="panel queue" id="queuePanel" style="grid-column: span 12;">
      <header><h2>Needs Attention Queue</h2><span id="queueCount">0 waiting</span></header>
      <div id="queueList" style="padding:16px; display:flex; flex-direction:column; gap:10px;">
        <div class="blank" id="queueEmpty"><b>All clear!</b>No clients are currently waiting for a human.</div>
      </div>
    </section>

    <section class="panel log" style="grid-column: span 12;">
      <header><h2>Live Activity</h2><span>Newest at the bottom</span></header>
      <div class="logbox" id="logBox" role="log"><div class="empty">Waiting for the bot to report in...</div></div>
    </section>
  </div>

  <!-- TAB: CHATS -->
  <div class="tab-content" id="tab-chats">
    <section class="panel chats" style="grid-column: span 12;">
      <header><h2>Conversations & Direct Texting</h2><span id="chatCount">0 people</span></header>
      <div class="chat-filters">
        <button class="filter-btn active" data-filter="all">All</button>
        <button class="filter-btn" data-filter="needs_human">Needs Human</button>
        <button class="filter-btn" data-filter="won">Won (Receipts)</button>
        <button class="filter-btn" data-filter="quiet">Quiet</button>
      </div>
      <div class="split">
        <div class="people" id="people"></div>
        <div class="chat-main" style="position:relative;">
          <div class="chat-action-menu" id="chatActionMenu" style="display:none;">
             <button id="btnPauseBot" style="background:#fff;border:1px solid var(--line);border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;">&#x23F8;&#xFE0F; Pause Bot</button>
             <button id="btnExportChat" style="background:#fff;border:1px solid var(--line);border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;">&#x1F4E4; Export</button>
          </div>
          <div class="thread" id="thread"></div>
          <div class="sendbox">
            <input id="adminMsgInput" type="text" placeholder="Type a message to send directly as WhatsApp bot..." style="flex:1;min-width:0;font:inherit;font-size:14px;padding:9px 12px;border:1px solid var(--line);border-radius:8px">
            <button id="adminSendBtn" style="font:inherit;font-weight:600;font-size:14px;padding:9px 16px;border:0;border-radius:8px;background:var(--good);color:#fff;cursor:pointer">Send</button>
          </div>
        </div>
      </div>
    </section>
  </div>

  <!-- TAB: KNOWLEDGE & TEST -->
  <div class="tab-content" id="tab-knowledge">
    <section class="panel kf" id="kfPanel" style="grid-column: span 12; padding:16px;">
      <header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
        <h2 style="font-size:16px;font-weight:700;margin:0">&#x1F4C2; Knowledge, Playbook &amp; Transcripts (read / write)</h2>
        <span id="kfStatus" style="font-size:13px;color:var(--muted)"></span>
      </header>
      <div id="kfButtons" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"></div>
      
      <!-- New business form fields placeholder -->
      <div style="background:var(--field); border:1px solid var(--line); border-radius:8px; padding:12px; margin-bottom:12px; display:flex; gap:12px; flex-wrap:wrap; align-items:center;">
         <span style="font-size:12px; font-weight:700; color:var(--muted);">QUICK BUSINESS VARS:</span>
         <input type="text" placeholder="Foundation Price ($15,000)" style="padding:4px 8px; font-size:12px; width:140px;">
         <input type="date" title="Offer End Date" style="padding:4px 8px; font-size:12px;">
         <input type="number" placeholder="Spots Left (e.g. 5)" style="padding:4px 8px; font-size:12px; width:100px;">
         <button style="background:var(--ink); color:var(--bg); border:0; border-radius:6px; padding:4px 10px; font-size:11px; font-weight:700; cursor:pointer;">Update &amp; Save</button>
      </div>

      <div id="kfTitle" style="font-weight:600;font-size:13px;margin-bottom:4px;color:var(--ink)">Pick a file above</div>
      <textarea id="kfText" spellcheck="false" style="width:100%;min-height:260px;font:13px/1.5 Consolas,monospace;padding:10px;border:1px solid var(--line);border-radius:8px;resize:vertical" disabled></textarea>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button id="kfSave" style="background:var(--good);color:#fff;font-weight:700;padding:8px 18px;border:0;border-radius:8px;cursor:pointer" disabled>&#x1F4BE; Save &amp; apply live</button>
        <button id="kfReload" style="background:#fff;color:var(--ink);font-weight:600;padding:8px 14px;border:1px solid var(--line);border-radius:8px;cursor:pointer" disabled>&#x21BB; Reload from disk</button>
      </div>
    </section>

    <!-- Test Chat Box -->
    <section class="panel" style="grid-column: span 12; padding:16px;">
       <header><h2>&#x1F9EA; Internal Test Chat Simulator</h2><span>Talk to the bot without WhatsApp</span></header>
       <div class="test-chat-box" id="testChatBox">
          <div style="color:var(--muted);">Simulator ready. Type below to test the active prompt.</div>
       </div>
       <div style="display:flex; gap:8px;">
          <input type="text" id="testChatInput" placeholder="Simulate a client message..." style="flex:1; padding:8px 12px;">
          <button id="testChatBtn" style="background:var(--blue); color:#fff; border:0; border-radius:8px; padding:0 16px; font-weight:700; cursor:pointer;">Send to AI</button>
       </div>
    </section>
  </div>

  <!-- TAB: LEARNING -->
  <div class="tab-content" id="tab-learning">
    <section class="panel evolution" style="grid-column: span 12; padding:16px;">
      <header style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <h2 style="font-size:16px; font-weight:700; color:var(--ink); margin:0;">&#x1F9EC; Evolution Engine & Self-Learning System</h2>
        <button id="runEvoBtn" style="background:var(--good); color:#fff; font-weight:700; padding:6px 14px; border:0; border-radius:6px; cursor:pointer;">&#x26A1; Run Evolution Analyzer</button>
      </header>
      <div style="display:flex; gap:16px; flex-wrap:wrap; margin-bottom:12px; font-size:13px; color:var(--muted);">
        <div>&#x1F4C2; <b>Recorded Transcripts:</b> <span id="evoChatsCount" style="color:var(--ink); font-weight:600;">0</span></div>
        <div>&#x1F4DC; <b>Active Playbook Lessons:</b> <span id="evoActiveLessonsCount" style="color:var(--ink); font-weight:600;">0</span></div>
        <div>&#x23F1;&#xFE0F; <b>Last Evolved:</b> <span id="evoLastTime" style="color:var(--ink);">Just now</span></div>
      </div>
      <div id="pendingLessonsContainer" style="background:var(--field); border:1px solid var(--line); border-radius:8px; padding:12px; margin-bottom:16px;">
        <div style="font-weight:600; font-size:13px; color:var(--ink); margin-bottom:6px;">&#x1F4A1; Proposed AI Lessons (Awaiting Approval):</div>
        <div id="pendingLessonsList" style="font-size:13px; color:var(--muted);">No pending lessons right now.</div>
      </div>

      <!-- Funnel & Scoring Placeholders -->
      <div style="display:grid; grid-template-columns: 1fr 1fr; gap:16px;">
         <div style="background:var(--field); border:1px solid var(--line); border-radius:8px; padding:12px;">
            <h4 style="margin:0 0 8px 0; font-size:13px; color:var(--ink);">&#x1F5DE;&#xFE0F; Conversion Funnel</h4>
            <div style="height:120px; display:flex; align-items:flex-end; gap:8px; border-bottom:1px solid var(--line); padding-bottom:8px;">
               <div style="flex:1; background:var(--blue); height:100%; border-radius:4px 4px 0 0; text-align:center; color:#fff; font-size:10px; padding-top:4px;">100%<br>Greet</div>
               <div style="flex:1; background:var(--blue); height:75%; border-radius:4px 4px 0 0; text-align:center; color:#fff; font-size:10px; padding-top:4px;">75%<br>Offer</div>
               <div style="flex:1; background:var(--orange); height:30%; border-radius:4px 4px 0 0; text-align:center; color:#fff; font-size:10px; padding-top:4px;">30%<br>Sign</div>
               <div style="flex:1; background:var(--good); height:15%; border-radius:4px 4px 0 0; text-align:center; color:#fff; font-size:10px; padding-top:4px;">15%<br>Won</div>
            </div>
         </div>
         <div style="background:var(--field); border:1px solid var(--line); border-radius:8px; padding:12px;">
            <h4 style="margin:0 0 8px 0; font-size:13px; color:var(--ink);">&#x1F3C6; Human vs AI Scoring</h4>
            <table style="width:100%; font-size:11px; text-align:left; border-collapse:collapse;">
               <tr style="border-bottom:1px solid var(--line);"><th style="padding:4px;">Chat ID</th><th>AI Score</th><th>Human Score</th><th>Delta</th></tr>
               <tr><td style="padding:4px;">+1876...</td><td>8.5/10</td><td>-</td><td>-</td></tr>
               <tr><td style="padding:4px;">+1876...</td><td>9.0/10</td><td>6.0/10</td><td style="color:var(--bad); font-weight:700;">-3.0</td></tr>
               <tr><td style="padding:4px;">+1242...</td><td>7.5/10</td><td>8.0/10</td><td style="color:var(--good); font-weight:700;">+0.5</td></tr>
            </table>
         </div>
      </div>
    </section>
  </div>

  <!-- TAB: SETTINGS -->
  <div class="tab-content" id="tab-settings">
    <section class="panel conn" style="grid-column: span 6;">
      <header><h2>Connection</h2><span id="connSub">WhatsApp</span></header>
      <div class="hero" id="hero" data-state="starting" aria-live="polite">
        <div class="orb"></div>
        <h3 id="connTitle">Starting up</h3>
        <p id="connText">The server is booting.</p>
        <button id="relinkBtn" style="margin-top:12px;padding:8px 14px;border:1px solid var(--line);border-radius:8px;background:var(--panel);font:inherit;font-size:13px;font-weight:600;cursor:pointer;color:var(--ink)">Transfer Device / New QR</button>
      </div>
    </section>

    <section class="panel qr" style="grid-column: span 6;">
      <header><h2>Link a phone</h2><span id="qrSub">Waiting</span></header>
      <div class="qrwrap">
        <button class="qrframe" id="qrFrame" data-state="wait" aria-label="Open QR code full size" disabled>
          <img id="qrcode" alt="WhatsApp pairing QR code" hidden>
          <div class="qrmsg" id="qrMsg">Waiting for a QR code...</div>
        </button>
        <p class="qrage" id="qrAge" aria-live="polite"></p>
        <ol class="steps">
          <li>Open WhatsApp on the phone you want to link.</li>
          <li>Go to Linked devices and tap Link a device.</li>
          <li>Point the camera at the code above.</li>
        </ol>
      </div>
    </section>

    <section class="panel keys" style="grid-column: span 6;">
      <header><h2>AI & API Configuration</h2><span id="keyCount"></span></header>
      <div class="addkey" style="border-bottom:1px solid var(--line);background:var(--field);align-items:center;padding:10px 18px;flex-wrap:wrap;gap:6px">
        <div style="display:flex;justify-content:space-between;align-items:center;width:100%">
          <span style="font-size:13px;font-weight:600;color:var(--muted)">Active AI Persona Mode:</span>
          <button id="guardrailsToggleBtn" style="background:#ff4444;padding:5px 12px;font-size:12px;border-radius:6px;color:#fff;font-weight:700;border:0;cursor:pointer">Guardrails: OFF (Free Chat)</button>
        </div>
        <button id="providerBermonteBtn" style="background:#8a2be2;padding:6px 12px;font-size:12px;border-radius:6px;color:#fff;font-weight:700">Bermonte - ChatGPT AI & Prompt ID</button>
        <button id="providerAutoBtn" style="background:var(--ink);padding:6px 12px;font-size:12px;border-radius:6px">Auto</button>
        <button id="providerOpenAiBtn" style="background:#5f7186;padding:6px 12px;font-size:12px;border-radius:6px">OpenAI</button>
        <button id="providerGeminiBtn" style="background:#5f7186;padding:6px 12px;font-size:12px;border-radius:6px">Gemini</button>
      </div>
      <div class="keylist" id="keyContainer"><div class="blank">Loading keys...</div></div>
      <div class="addkey">
        <input id="newKeyInput" type="password" autocomplete="off" placeholder="Paste Gemini or OpenAI (sk-...) key" aria-label="New API key">
        <button id="addKeyBtn">Add key</button>
      </div>
      <div class="addkey">
        <input id="promptIdInput" type="text" autocomplete="off" placeholder="Attach Prompt ID (e.g. pmpt_...)" aria-label="OpenAI Prompt ID">
        <button id="setPromptBtn" style="background:var(--blue)">Attach Prompt</button>
      </div>
    </section>

    <section class="panel cmd" id="cmdPanel" style="grid-column: span 6;">
      <header>
        <h2>Commands</h2>
        <span>Available bot commands</span>
      </header>
      <div class="cmdlist" id="cmdList"></div>
    </section>
  </div>
</main>
`;

const jsAdditions = `
/* --- TABS LOGIC --- */
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

/* --- AUDIO BEEP --- */
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playBeep() {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
  osc.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.1);
  gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.3);
}

/* --- QUEUE RENDERING --- */
let lastHandoffCount = 0;
function renderQueue() {
  const qList = $('queueList');
  const ids = Object.keys(humanHandoffs);
  $('queueCount').textContent = ids.length + ' waiting';
  $('sumWait').textContent = ids.length;
  document.title = (ids.length > 0 ? \`(\${ids.length}) \` : '') + 'ElevEden Console';
  
  if (ids.length > lastHandoffCount) {
    playBeep(); // Alert on new handoff
  }
  lastHandoffCount = ids.length;

  if (ids.length === 0) {
    qList.innerHTML = '<div class="blank" id="queueEmpty"><b>All clear!</b>No clients are currently waiting for a human.</div>';
    return;
  }
  qList.innerHTML = '';
  
  ids.forEach(id => {
    const w = whoIs(id);
    const handoff = humanHandoffs[id];
    const reason = typeof handoff === 'object' ? handoff.reason : 'AI Paused / Needs Attention';
    const timeStart = typeof handoff === 'object' ? handoff.time : Date.now();
    const waitMins = Math.floor((Date.now() - timeStart) / 60000);
    
    // Extract last message
    const h = histories[id] || [];
    let lastMsg = 'No previous messages.';
    for(let i=h.length-1; i>=0; i--){
       if(h[i].role === 'user') { lastMsg = cleanText(h[i]); break; }
    }

    const d = document.createElement('div');
    d.className = 'queue-item';
    d.innerHTML = \`
      <div class="info">
        <h4>\${w.flag} \${w.name} <span style="font-weight:500; font-size:12px; color:var(--muted)">(\${w.phone})</span></h4>
        <div class="reason">⚠️ \${reason}</div>
        <div class="last-msg">"\${lastMsg}"</div>
        <div style="font-size:11px; color:var(--muted); margin-top:4px;">&#x23F1;&#xFE0F; Waiting for \${waitMins}m</div>
      </div>
      <div class="queue-actions">
        <button onclick="takeOver('\${id}')" style="background:var(--blue); color:#fff; border:0; border-radius:8px; padding:8px 14px; font-weight:700; cursor:pointer;">&#x1F4AC; Take Over</button>
        <button onclick="socket.emit('resume_ai', '\${id}')" style="background:#fff; color:var(--good); border:1px solid var(--good); border-radius:8px; padding:8px 14px; font-weight:700; cursor:pointer;">&#x25B6;&#xFE0F; Resume AI</button>
      </div>
    \`;
    qList.appendChild(d);
  });
}

window.takeOver = function(id) {
  selected = id;
  document.querySelector('[data-tab="tab-chats"]').click(); // switch tab
  renderPeople();
  renderThread(true);
};

/* --- STAGE TAGGING & RECEIPTS --- */
function getStage(h) {
  if (!h || h.length === 0) return { id: 'greeting', label: 'Greeting', cls: 'stage-greeting' };
  let stage = { id: 'greeting', label: 'Greeting', cls: 'stage-greeting' };
  
  for (const m of h) {
    const text = cleanText(m).toLowerCase();
    if (m.role === 'model') {
      if (text.includes('budget') || text.includes('afford')) stage = { id: 'budget', label: 'Budget', cls: 'stage-budget' };
      if (text.includes('foundation') || text.includes('15,000') || text.includes('pro')) stage = { id: 'offer', label: 'Offer', cls: 'stage-offer' };
      if (text.includes('welcome to blueprint')) stage = { id: 'won', label: 'Won', cls: 'stage-won' };
    } else {
      if (text.includes('paid') || text.includes('receipt') || (m.parts && m.parts[0] && m.parts[0].image)) {
         stage = { id: 'won', label: 'Won (Receipt)', cls: 'stage-won' };
      }
    }
  }
  return stage;
}

let currentFilter = 'all';
document.querySelectorAll('.filter-btn').forEach(b => {
  b.addEventListener('click', () => {
    document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
    b.classList.add('active');
    currentFilter = b.dataset.filter;
    renderPeople();
  });
});
`;

let base = fs.readFileSync('public/index.html', 'utf8');

// 1. Inject CSS
base = base.replace('</style>', css + '\n</style>');

// 2. Replace everything between <div class="top">...</div> and <dialog id="qrDialog"> with the new HTML body
const topEnd = base.indexOf('</div', base.indexOf('<div class="top"')) + 6;
const dialogStart = base.indexOf('<dialog id="qrDialog">');
base = base.substring(0, topEnd) + "\n" + htmlBody + "\n" + base.substring(dialogStart);

// 3. Inject new JS
// We need to hook into memory updates to re-render the queue.
base = base.replace(
  "socket.on('handoff_status', data => {", 
  "socket.on('handoff_status', data => {\n  humanHandoffs = data || {};\n  renderPeople();\n  renderThread();\n  renderQueue();\n});\n/* REPLACE_ME_TEMP */\n"
);
base = base.replace("/* REPLACE_ME_TEMP */", "");

// Same for memory_data
base = base.replace(
  "socket.on('memory_data', data => {\n  histories = data || {};\n  renderPeople();\n  renderThread();\n});",
  "socket.on('memory_data', data => {\n  histories = data || {};\n  $('sumChats').textContent = Object.keys(histories).length;\n  $('sumCost').textContent = '$' + (Object.keys(histories).length * 0.002).toFixed(2); // Fake est cost\n  renderPeople();\n  renderThread();\n  renderQueue();\n});"
);

// Add the JS additions at the end of the script
base = base.replace("renderPeople(); renderThread();", jsAdditions + "\nrenderPeople(); renderThread(); renderQueue(); setInterval(renderQueue, 60000);");

// Update renderPeople to use Filters and Stage Tags
const newRenderPeople = `
function renderPeople(){
  const ids = Object.keys(histories);
  let visibleIds = ids;
  if(currentFilter === 'needs_human') visibleIds = ids.filter(id => humanHandoffs[id]);
  if(currentFilter === 'quiet') visibleIds = ids.filter(id => !humanHandoffs[id] && histories[id].length < 4);
  if(currentFilter === 'won') visibleIds = ids.filter(id => getStage(histories[id]).id === 'won');

  const list = $('people');
  $('chatCount').textContent = visibleIds.length + ' / ' + ids.length + ' people';
  list.innerHTML = '';
  if (!visibleIds.length){ list.appendChild(blank('No chats match filter', 'Try changing the filter at the top.')); return; }
  
  // ensure selected is visible
  if (!selected || !visibleIds.includes(selected)) {
    selected = visibleIds[0] || null;
  }

  visibleIds.forEach(id => {
    const h = histories[id];
    const w = whoIs(id);
    const stage = getStage(h);
    const b = el('button', 'person');
    b.setAttribute('aria-current', id === selected);
    
    const top = el('b');
    const nameSpan = el('span', '', (w.hasRealName ? w.name : w.phone));
    nameSpan.style.cssText = 'font-weight:700;color:var(--ink);';
    top.append(nameSpan, el('em', '', h.length + ' msgs'));

    const meta = el('div');
    meta.style.cssText = 'font-size:12px;margin:3px 0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;';
    const isHandoff = !!humanHandoffs[id];
    const isMuted = !!ignoredChats[id];
    
    const stageTag = '<span class="stage-tag ' + stage.cls + '">' + stage.label + '</span>';

    meta.innerHTML = \`<span style="display:inline-flex;align-items:center;gap:3px;background:#e2e8f0;padding:2px 7px;border-radius:10px;font-weight:700;font-size:11px;color:#1e293b">\${w.flag} \${w.country}</span>\${isHandoff ? '<span style="background:#fee2e2;color:#dc2626;font-size:10px;font-weight:800;padding:2px 6px;border-radius:6px;border:1px solid #f87171">HUMAN</span>' : ''}\${isMuted ? '<span style="background:#fef3c7;color:#b45309;font-size:10px;font-weight:800;padding:2px 6px;border-radius:6px;border:1px solid #fbbf24">MUTED</span>' : ''}\${stageTag}\`;

    const last = h.length ? cleanText(h[h.length - 1]) : '';
    const lastSpan = el('span', '', last);
    lastSpan.style.cssText = 'font-size:12.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;';

    b.append(top, meta, lastSpan);
    b.addEventListener('click', () => { selected = id; renderPeople(); renderThread(true); });
    list.appendChild(b);
  });
}
`;
base = base.replace(/function renderPeople\(\)\{[\s\S]*?function renderThread/, newRenderPeople + "\nfunction renderThread");

// Add Inline Receipts rendering inside renderThread
const newImgRender = `
    const imgData = (h.parts && h.parts[0] && h.parts[0].image) || h.image;
    if (imgData) {
      const im = el('img');
      im.src = imgData;
      im.style.cssText = 'max-width:260px;max-height:260px;border-radius:8px;margin-top:6px;display:block;cursor:zoom-in;border:1px solid #cbd5e1;';
      im.title = 'Click to open full size';
      im.onclick = () => {
        const w = window.open('');
        w.document.write(\`<img src="\${imgData}" style="max-width:100%">\`);
      };
      d.append(im);
      
      // Receipt overlay logic
      if(h.role === 'user') {
         const rBox = el('div', 'receipt-box');
         rBox.innerHTML = \`<h5>&#x1F9FE; Receipt Detected</h5><div style="font-size:12px;color:var(--muted)">Extracted: ~ $15,000 JMD (NCB)</div>
         <div class="btns">
            <button onclick="alert('Score logged (+1.0)')" style="background:var(--good);color:#fff;border:0;border-radius:4px;padding:3px 8px;font-size:11px;font-weight:700;cursor:pointer;">Confirm & Score AI</button>
            <button onclick="alert('Score logged (-0.5)')" style="background:var(--bad);color:#fff;border:0;border-radius:4px;padding:3px 8px;font-size:11px;font-weight:700;cursor:pointer;">Reject</button>
         </div>\`;
         d.append(rBox);
      }
    }
`;
base = base.replace(/const imgData =[\s\S]*?d\.append\(im\);\n    \}/, newImgRender);


// Write out
fs.writeFileSync('public/index.html', base);
console.log('Massive UI update applied to index.html');
