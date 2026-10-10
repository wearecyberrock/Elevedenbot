const fs = require('fs');
const path = require('path');

const indexJsPath = path.join(__dirname, '..', 'index.js');
const indexHtmlPath = path.join(__dirname, '..', 'public', 'index.html');

console.log('--- Applying Chat Response Shutdown Tab to index.js and public/index.html ---');

// ==========================================
// 1. UPDATE index.js
// ==========================================
let indexJs = fs.readFileSync(indexJsPath, 'utf8');

// A. Insert REST endpoints for chat shutdown after rule simulator endpoints
if (!indexJs.includes("app.get('/api/chats/shutdown-list'")) {
  const targetRuleRouteEnd = `    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});`;

  const newChatRoutes = `    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Chat Response Shutdown & Killswitch API
app.get('/api/chats/shutdown-list', (req, res) => {
  res.json({
    ignored: ignoredChats,
    handoffs: humanHandoffs,
    globalPaused: !!globalAiPaused
  });
});

app.post('/api/chats/shutdown', express.json(), (req, res) => {
  let { contactId, reason } = req.body || {};
  if (!contactId) return res.status(400).json({ error: 'contactId is required' });
  let target = contactId.trim();
  if (!target.includes('@')) target = target.replace(/[^0-9]/g, '') + '@c.us';
  ignoredChats[target] = true;
  humanHandoffs[target] = { time: Date.now(), reason: reason || 'Manual Admin Shutdown' };
  saveIgnored();
  if (io) io.emit('handoff_status', humanHandoffs);
  broadcastShutdownStatus();
  guiLog(\`🛑 AI Responses SHUT DOWN for \${target} (\${reason || 'Dashboard'})\`, '#ef4444');
  res.json({ success: true, target, ignored: true });
});

app.post('/api/chats/resume', express.json(), (req, res) => {
  let { contactId } = req.body || {};
  if (!contactId) return res.status(400).json({ error: 'contactId is required' });
  let target = contactId.trim();
  if (!target.includes('@')) target = target.replace(/[^0-9]/g, '') + '@c.us';
  delete ignoredChats[target];
  delete humanHandoffs[target];
  saveIgnored();
  if (io) io.emit('handoff_status', humanHandoffs);
  broadcastShutdownStatus();
  guiLog(\`▶️ AI Responses RESUMED for \${target}\`, '#25D366');
  res.json({ success: true, target, resumed: true });
});

app.post('/api/chats/global-shutdown', express.json(), (req, res) => {
  const { enabled } = req.body || {};
  globalAiPaused = !!enabled;
  broadcastShutdownStatus();
  guiLog(\`🚨 GLOBAL AI RESPONSES \${globalAiPaused ? 'FROZEN / SHUT DOWN ⛔' : 'RESUMED / ACTIVE 🟢'}\`, globalAiPaused ? '#ef4444' : '#25D366');
  res.json({ success: true, globalPaused: globalAiPaused });
});`;

  indexJs = indexJs.replace(targetRuleRouteEnd, newChatRoutes);
  console.log('✓ Added Chat Shutdown REST routes to index.js');
}

// B. Add globalAiPaused state and broadcastShutdownStatus function
if (!indexJs.includes('let globalAiPaused = false;')) {
  const targetIgnoreDecl = `let ignoredChats = {};
const IGNORE_FILE = path.join(__dirname, 'ignored_chats.json');`;

  const newIgnoreDecl = `let globalAiPaused = false;
let ignoredChats = {};
const IGNORE_FILE = path.join(__dirname, 'ignored_chats.json');`;

  indexJs = indexJs.replace(targetIgnoreDecl, newIgnoreDecl);

  const targetSaveIgnored = `function saveIgnored() {
  fs.writeFileSync(IGNORE_FILE, JSON.stringify(ignoredChats, null, 2));
  if (io) io.emit('ignored_data', ignoredChats);
}`;

  const newSaveIgnored = `function broadcastShutdownStatus() {
  if (io) {
    io.emit('shutdown_status', {
      ignored: ignoredChats,
      handoffs: humanHandoffs,
      globalPaused: !!globalAiPaused
    });
  }
}

function saveIgnored() {
  fs.writeFileSync(IGNORE_FILE, JSON.stringify(ignoredChats, null, 2));
  if (io) io.emit('ignored_data', ignoredChats);
  broadcastShutdownStatus();
}`;

  indexJs = indexJs.replace(targetSaveIgnored, newSaveIgnored);
  console.log('✓ Added globalAiPaused & broadcastShutdownStatus to index.js');
}

// C. Add socket handlers for shutdown tab
if (!indexJs.includes("socket.on('shutdown_chat'")) {
  const targetSocketConn = `  socket.emit('handoff_status', humanHandoffs);
  socket.emit('ignored_data', ignoredChats);`;

  const newSocketConn = `  socket.emit('handoff_status', humanHandoffs);
  socket.emit('ignored_data', ignoredChats);
  socket.emit('shutdown_status', {
    ignored: ignoredChats,
    handoffs: humanHandoffs,
    globalPaused: !!globalAiPaused
  });`;

  indexJs = indexJs.replace(targetSocketConn, newSocketConn);

  const targetToggleIgnore = `  socket.on('toggle_ignore', (contactId) => {
    if (!contactId) return;
    if (ignoredChats[contactId]) {
      delete ignoredChats[contactId];
      guiLog(\`🔔 Unmuted AI for \${contactId}\`, '#25D366');
    } else {
      ignoredChats[contactId] = true;
      guiLog(\`🔕 Muted AI for \${contactId}\`, '#ffcc00');
    }
    saveIgnored();
  });`;

  const newToggleIgnore = `  socket.on('toggle_ignore', (contactId) => {
    if (!contactId) return;
    if (ignoredChats[contactId]) {
      delete ignoredChats[contactId];
      delete humanHandoffs[contactId];
      guiLog(\`🔔 Unmuted AI for \${contactId}\`, '#25D366');
    } else {
      ignoredChats[contactId] = true;
      humanHandoffs[contactId] = { time: Date.now(), reason: 'Muted via Dashboard' };
      guiLog(\`🔕 Muted AI for \${contactId}\`, '#ffcc00');
    }
    saveIgnored();
    io.emit('handoff_status', humanHandoffs);
  });

  socket.on('shutdown_chat', (data) => {
    const contactId = typeof data === 'string' ? data : (data && data.contactId);
    const reason = (data && data.reason) || 'Manual Shutdown via Dashboard';
    if (!contactId) return;
    let target = contactId.trim();
    if (!target.includes('@')) target = target.replace(/[^0-9]/g, '') + '@c.us';
    ignoredChats[target] = true;
    humanHandoffs[target] = { time: Date.now(), reason };
    saveIgnored();
    io.emit('handoff_status', humanHandoffs);
    broadcastShutdownStatus();
    guiLog(\`🛑 AI Responses SHUT DOWN for \${target} (\${reason})\`, '#ef4444');
  });

  socket.on('resume_chat', (contactId) => {
    if (!contactId) return;
    let target = contactId.trim();
    if (!target.includes('@')) target = target.replace(/[^0-9]/g, '') + '@c.us';
    delete ignoredChats[target];
    delete humanHandoffs[target];
    saveIgnored();
    io.emit('handoff_status', humanHandoffs);
    broadcastShutdownStatus();
    guiLog(\`▶️ AI Responses RESUMED for \${target}\`, '#25D366');
  });

  socket.on('toggle_global_shutdown', (enabled) => {
    globalAiPaused = !!enabled;
    broadcastShutdownStatus();
    guiLog(\`🚨 GLOBAL AI RESPONSES \${globalAiPaused ? 'SHUT DOWN / FROZEN ⛔' : 'UNFROZEN / ACTIVE 🟢'}\`, globalAiPaused ? '#ef4444' : '#25D366');
  });

  socket.on('get_shutdown_status', () => {
    socket.emit('shutdown_status', {
      ignored: ignoredChats,
      handoffs: humanHandoffs,
      globalPaused: !!globalAiPaused
    });
  });`;

  indexJs = indexJs.replace(targetToggleIgnore, newToggleIgnore);
  console.log('✓ Added shutdown_chat, resume_chat, and toggle_global_shutdown socket listeners to index.js');
}

// D. Add global freeze check in handleIncomingMessage
if (!indexJs.includes('if (globalAiPaused) {')) {
  const targetMsgStart = `async function handleIncomingMessage(msg) {
    if ((!msg.body && !msg.hasMedia) || msg.isStatus || msg.fromMe) return;
    if (ignoredChats[msg.from]) return; // AI is muted for this user`;

  const newMsgStart = `async function handleIncomingMessage(msg) {
    if ((!msg.body && !msg.hasMedia) || msg.isStatus || msg.fromMe) return;
    if (globalAiPaused) {
      guiLog(\`🛑 [GLOBAL FREEZE ACTIVE] Message from \${msg.from} received, but AI replies are globally frozen.\`, '#f87171');
      return;
    }
    if (ignoredChats[msg.from]) {
      guiLog(\`🔕 [CHAT SHUT DOWN] AI responses are muted for \${msg.from}. Standing by for human intervention.\`, '#fbbf24');
      return; // AI is muted for this user
    }`;

  indexJs = indexJs.replace(targetMsgStart, newMsgStart);
  console.log('✓ Added global freeze and chat shutdown log check in handleIncomingMessage');
}

fs.writeFileSync(indexJsPath, indexJs, 'utf8');
console.log('Successfully saved index.js');


// ==========================================
// 2. UPDATE public/index.html
// ==========================================
let html = fs.readFileSync(indexHtmlPath, 'utf8');

// A. Insert Shutdown Tab Button in <nav class="tabs" ...>
const oldNav = `<button role="tab" data-tab="chats" aria-selected="false">Chats</button>`;
const newNav = `<button role="tab" data-tab="chats" aria-selected="false">Chats</button>
  <button role="tab" data-tab="shutdown" aria-selected="false" style="color:#f87171; font-weight:700;">🛑 Shutdown Responses <span class="count" id="shutdownTabCount" hidden style="background:#ef4444; color:#fff; font-size:10px; padding:1px 6px; border-radius:10px; margin-left:4px;">0</span></button>`;

if (!html.includes('data-tab="shutdown"')) {
  html = html.replace(oldNav, newNav);
  console.log('✓ Inserted Shutdown Responses tab button into navbar');
}

// B. Insert the Panel Markup right before AI Nexus Hub section or after chats section
const shutdownPanelHtml = `
  <!-- ==================== TAB: SHUTDOWN RESPONSES & CHAT KILLSWITCH ==================== -->
  <section class="panel tab-off" data-tab="shutdown" id="shutdownPanel" style="grid-column: span 12; padding: 24px; border-radius: 20px; background: var(--panel, #182232); border: 1px solid var(--line, rgba(255,255,255,0.12));">
    
    <!-- Top Header & Emergency Master Switch -->
    <header style="padding-bottom: 20px; border-bottom: 1px solid var(--line, rgba(255,255,255,0.1)); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
      <div>
        <h2 style="font-size: 20px; font-weight: 800; color: #fff; margin: 0 0 6px; display: flex; align-items: center; gap: 10px;">
          🛑 Chat Response Killswitch
          <span style="font-size: 11px; background: rgba(239, 68, 68, 0.2); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.4); padding: 2px 8px; border-radius: 10px; font-weight: 700;">LIVE INTERVENTION</span>
        </h2>
        <span style="font-size: 13px; color: var(--muted, #94a3b8);">
          Instantly silence the AI for specific customers, takeover heated or escalated chats, or freeze all bot replies.
        </span>
      </div>

      <!-- Master Freeze Control -->
      <div style="background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 12px; padding: 10px 16px; display: flex; align-items: center; gap: 14px;">
        <div>
          <div style="font-size: 12px; font-weight: 800; color: #fca5a5;">🚨 Emergency Master Freeze</div>
          <div id="globalFreezeLabel" style="font-size: 11px; color: #94a3b8;">Normal: AI replying to leads</div>
        </div>
        <button id="globalFreezeBtn" style="background: #334155; color: #f1f5f9; border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 7px 14px; font-size: 12px; font-weight: 700; cursor: pointer; transition: all 0.2s;">
          Freeze All AI Responses
        </button>
      </div>
    </header>

    <!-- Top Two Cards Grid -->
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 20px; margin-top: 20px;">
      
      <!-- Card 1: Instant Single-Chat Shutdown Action -->
      <div style="background: var(--field, rgba(255,255,255,0.03)); border: 1px solid var(--line, rgba(255,255,255,0.1)); border-radius: 16px; padding: 20px; display: flex; flex-direction: column; gap: 14px;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span style="font-size: 18px;">🎯</span>
          <h3 style="margin: 0; font-size: 15px; font-weight: 700; color: #fff;">Shut Down Responses to a Chat</h3>
        </div>
        <p style="margin: 0; font-size: 12px; color: #94a3b8; line-height: 1.4;">
          Target an active contact or enter any WhatsApp phone number. The bot will immediately stop auto-replying to that person.
        </p>

        <!-- Contact Dropdown Selector -->
        <div>
          <label style="display: block; font-size: 11px; font-weight: 700; color: #cbd5e1; margin-bottom: 5px;">Pick from Recent Chats:</label>
          <select id="shutdownSelectContact" style="width: 100%; box-sizing: border-box; background: #1e293b; color: #fff; border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 10px; font-size: 12px; outline: none; cursor: pointer;">
            <option value="">-- Choose active conversation --</option>
          </select>
        </div>

        <!-- Phone Number Input -->
        <div>
          <label style="display: block; font-size: 11px; font-weight: 700; color: #cbd5e1; margin-bottom: 5px;">Or Type/Paste Phone Number:</label>
          <input type="text" id="shutdownPhoneInput" placeholder="e.g. 18764094380 or +1 (876) 409-4380" style="width: 100%; box-sizing: border-box; background: #0f172a; color: #fff; border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 12px; font-size: 13px; font-family: monospace; outline: none;">
        </div>

        <!-- Reason -->
        <div>
          <label style="display: block; font-size: 11px; font-weight: 700; color: #cbd5e1; margin-bottom: 5px;">Reason / Intervention Note (Optional):</label>
          <input type="text" id="shutdownReasonInput" placeholder="e.g. Needs manual human handling, VIP client, Escalated" style="width: 100%; box-sizing: border-box; background: #1e293b; color: #fff; border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; padding: 8px 12px; font-size: 12px; outline: none;">
        </div>

        <button id="executeShutdownBtn" style="margin-top: 4px; background: linear-gradient(135deg, #ef4444, #dc2626); color: #fff; border: none; border-radius: 8px; padding: 11px 18px; font-size: 13px; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 4px 12px rgba(239, 68, 68, 0.35); transition: opacity 0.15s;">
          🛑 SHUT DOWN RESPONSES TO THIS CHAT
        </button>

        <div id="shutdownFeedback" style="display:none; font-size:12px; padding:8px 12px; border-radius:8px;"></div>
      </div>

      <!-- Card 2: Currently Silenced Chats List -->
      <div style="background: var(--field, rgba(255,255,255,0.03)); border: 1px solid var(--line, rgba(255,255,255,0.1)); border-radius: 16px; padding: 20px; display: flex; flex-direction: column; gap: 12px;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 18px;">🔕</span>
            <h3 style="margin: 0; font-size: 15px; font-weight: 700; color: #fff;">Currently Silenced Chats</h3>
          </div>
          <span id="silencedCountBadge" style="font-size: 11px; background: #ef4444; color: #fff; font-weight: 800; padding: 2px 8px; border-radius: 10px;">0 Silenced</span>
        </div>
        <p style="margin: 0; font-size: 12px; color: #94a3b8; line-height: 1.4;">
          The AI will NOT answer these users. You can text them manually in the Chats tab or resume AI replies anytime.
        </p>

        <!-- Silenced Items Box -->
        <div id="silencedChatsList" style="flex: 1; max-height: 320px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding-right: 4px;">
          <div style="color: #64748b; font-size: 12px; font-style: italic; padding: 20px 0; text-align: center;">No chats are currently shut down. All active chats have AI enabled.</div>
        </div>
      </div>

    </div>

    <!-- Section 2: All Active Conversations Directory & Instant 1-Click Toggles -->
    <div style="margin-top: 26px; background: var(--field, rgba(255,255,255,0.02)); border: 1px solid var(--line, rgba(255,255,255,0.08)); border-radius: 16px; padding: 20px;">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 14px;">
        <div>
          <h3 style="margin: 0 0 4px; font-size: 15px; font-weight: 700; color: #fff; display: flex; align-items: center; gap: 8px;">
            📋 All Conversations Response Directory
            <span id="directoryTotalCount" style="font-size: 11px; color: #94a3b8; font-weight: 600;">(0 chats)</span>
          </h3>
          <span style="font-size: 12px; color: #94a3b8;">Quickly toggle AI responses on or off with 1 click across any conversation.</span>
        </div>
        <input type="search" id="directorySearch" placeholder="Search by name, phone or country..." style="background: #1e293b; color: #fff; border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 7px 12px; font-size: 12px; width: 240px; outline: none;">
      </div>

      <!-- Directory List -->
      <div id="directoryTableList" style="max-height: 360px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px;">
        <div style="color: #64748b; font-size: 12px; font-style: italic; padding: 14px 0; text-align: center;">Loading conversation directory...</div>
      </div>
    </div>

  </section>
`;

if (!html.includes('id="shutdownPanel"')) {
  // Insert before AI Nexus Hub section
  const nexusAnchor = `<section class="panel tab-off" data-tab="nexus" id="nexusPanel"`;
  html = html.replace(nexusAnchor, shutdownPanelHtml + '\n  ' + nexusAnchor);
  console.log('✓ Inserted shutdownPanel section markup into index.html');
}

// C. Append the client-side JavaScript for the Shutdown Tab
const shutdownScript = `
<!-- ================= SCRIPT: SHUTDOWN RESPONSES TAB LOGIC ================= -->
<script>
(function() {
  let shutdownData = {
    ignored: {},
    handoffs: {},
    globalPaused: false
  };

  const selContact = document.getElementById('shutdownSelectContact');
  const phoneInput = document.getElementById('shutdownPhoneInput');
  const reasonInput = document.getElementById('shutdownReasonInput');
  const execBtn = document.getElementById('executeShutdownBtn');
  const feedback = document.getElementById('shutdownFeedback');
  const silencedList = document.getElementById('silencedChatsList');
  const silencedBadge = document.getElementById('silencedCountBadge');
  const tabCount = document.getElementById('shutdownTabCount');
  const dirList = document.getElementById('directoryTableList');
  const dirSearch = document.getElementById('directorySearch');
  const dirCount = document.getElementById('directoryTotalCount');
  const globalFreezeBtn = document.getElementById('globalFreezeBtn');
  const globalFreezeLabel = document.getElementById('globalFreezeLabel');

  let filterQuery = '';

  function cleanPhoneKey(raw) {
    if (!raw) return '';
    let p = raw.trim();
    if (!p.includes('@')) {
      p = p.replace(/[^0-9]/g, '') + '@c.us';
    }
    return p;
  }

  // Socket updates
  if (typeof socket !== 'undefined') {
    socket.on('shutdown_status', (data) => {
      if (data) {
        shutdownData = {
          ignored: data.ignored || {},
          handoffs: data.handoffs || {},
          globalPaused: !!data.globalPaused
        };
        renderShutdownUI();
      }
    });

    socket.on('ignored_data', (data) => {
      shutdownData.ignored = data || {};
      renderShutdownUI();
    });

    socket.on('handoff_status', (data) => {
      shutdownData.handoffs = data || {};
      renderShutdownUI();
    });
  }

  // Populate Contact Select
  function populateSelect() {
    if (!selContact) return;
    const currentVal = selContact.value;
    const allIds = Object.keys(histories || {});
    selContact.innerHTML = '<option value="">-- Choose active conversation (' + allIds.length + ' available) --</option>';
    
    allIds.forEach(id => {
      const w = whoIs(id);
      const isMuted = !!(shutdownData.ignored[id] || (ignoredChats && ignoredChats[id]));
      const opt = document.createElement('option');
      opt.value = id;
      const display = \`\${w.flag} \${w.name ? w.name + ' (' + w.phone + ')' : w.phone} \${isMuted ? ' [MUTED]' : ''}\`;
      opt.textContent = display;
      selContact.appendChild(opt);
    });

    if (currentVal) selContact.value = currentVal;
  }

  if (selContact) {
    selContact.onchange = () => {
      if (selContact.value) {
        const phone = selContact.value.split('@')[0];
        phoneInput.value = phone;
      }
    };
  }

  // Render Silenced Chats List
  function renderSilencedList() {
    if (!silencedList) return;
    const silencedIds = new Set([
      ...Object.keys(shutdownData.ignored || {}),
      ...Object.keys(ignoredChats || {})
    ]);

    const count = silencedIds.size;
    if (silencedBadge) silencedBadge.textContent = count + (count === 1 ? ' Silenced' : ' Silenced');
    if (tabCount) {
      if (count > 0) {
        tabCount.hidden = false;
        tabCount.textContent = count;
      } else {
        tabCount.hidden = true;
      }
    }

    if (count === 0) {
      silencedList.innerHTML = '<div style="color: #64748b; font-size: 12px; font-style: italic; padding: 24px 0; text-align: center;">No chats are currently shut down. All active chats have AI enabled.</div>';
      return;
    }

    silencedList.innerHTML = '';
    silencedIds.forEach(id => {
      const w = whoIs(id);
      const handoff = (shutdownData.handoffs && shutdownData.handoffs[id]) || (humanHandoffs && humanHandoffs[id]);
      const reason = (handoff && handoff.reason) || 'Manual Shutdown';
      const timeStr = handoff && handoff.time ? Math.round((Date.now() - handoff.time) / 60000) + 'm ago' : 'Active';

      const h = (histories && histories[id]) || [];
      const lastMsg = h.length ? cleanText(h[h.length - 1]) : 'No messages yet';

      const card = document.createElement('div');
      card.style = 'background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.25); border-radius: 10px; padding: 10px 14px; display: flex; flex-direction: column; gap: 8px;';

      card.innerHTML = \`
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:12px; font-weight:800; color:#fff;">\${w.flag} \${w.name || w.phone}</span>
            <span style="font-size:10px; background:#ef4444; color:#fff; font-weight:800; padding:1px 6px; border-radius:6px;">SHUT DOWN</span>
          </div>
          <span style="font-size:11px; color:#fca5a5;">\${timeStr}</span>
        </div>
        <div style="font-size:11px; color:#94a3b8;">
          <strong style="color:#cbd5e1;">Reason:</strong> \${reason}
        </div>
        <div style="font-size:11px; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; background:rgba(0,0,0,0.25); padding:4px 8px; border-radius:4px;">
          "\${lastMsg}"
        </div>
        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:2px;">
          <button class="resumeChatBtn" data-id="\${id}" style="background:#16a34a; color:#fff; border:none; border-radius:6px; padding:4px 10px; font-size:11px; font-weight:700; cursor:pointer;">
            ▶️ Resume AI
          </button>
          <button class="openInChatBtn" data-id="\${id}" style="background:#334155; color:#f1f5f9; border:1px solid rgba(255,255,255,0.1); border-radius:6px; padding:4px 10px; font-size:11px; font-weight:600; cursor:pointer;">
            💬 Text as Human
          </button>
        </div>
      \`;

      card.querySelector('.resumeChatBtn').onclick = () => {
        resumeChat(id);
      };

      card.querySelector('.openInChatBtn').onclick = () => {
        selected = id;
        showTab('chats');
        renderPeople();
        renderThread(true);
        const adminInp = document.getElementById('adminMsgInput');
        if (adminInp) adminInp.focus();
      };

      silencedList.appendChild(card);
    });
  }

  // Render Directory
  function renderDirectory() {
    if (!dirList) return;
    const allIds = Object.keys(histories || {});
    if (dirCount) dirCount.textContent = \`(\${allIds.length} chats)\`;

    const filtered = allIds.filter(id => {
      if (!filterQuery) return true;
      const w = whoIs(id);
      const str = \`\${w.name} \${w.phone} \${w.country}\`.toLowerCase();
      return str.includes(filterQuery);
    });

    if (filtered.length === 0) {
      dirList.innerHTML = '<div style="color: #64748b; font-size: 12px; font-style: italic; padding: 14px 0; text-align: center;">No matching conversations found.</div>';
      return;
    }

    dirList.innerHTML = '';
    filtered.forEach(id => {
      const w = whoIs(id);
      const isMuted = !!(shutdownData.ignored[id] || (ignoredChats && ignoredChats[id]));
      const isHandoff = !!(shutdownData.handoffs[id] || (humanHandoffs && humanHandoffs[id]));
      const stage = chatStage(id);

      const row = document.createElement('div');
      row.style = 'background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); border-radius: 8px; padding: 10px 14px; display:flex; justify-content:space-between; align-items:center; gap:12px;';

      row.innerHTML = \`
        <div style="flex:1; min-width:0;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:13px; font-weight:700; color:#fff;">\${w.flag} \${w.name || w.phone}</span>
            <span style="font-size:11px; color:#94a3b8;">\${w.phone}</span>
            <span class="stage st-\${stage.key}">\${stage.label}</span>
          </div>
          <div style="margin-top:3px; display:flex; align-items:center; gap:8px;">
            <span style="font-size:11px; font-weight:700; color:\${isMuted ? '#ef4444' : '#22c55e'};">
              \${isMuted ? '🛑 AI MUTED / SHUT DOWN' : (isHandoff ? '👤 HUMAN OVERRIDE' : '🟢 AI RESPONDING')}
            </span>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          \${isMuted 
            ? \`<button class="toggleBtn" style="background:#16a34a; color:#fff; border:none; border-radius:6px; padding:5px 12px; font-size:11px; font-weight:700; cursor:pointer;">▶️ Resume AI</button>\`
            : \`<button class="toggleBtn" style="background:linear-gradient(135deg, #ef4444, #dc2626); color:#fff; border:none; border-radius:6px; padding:5px 12px; font-size:11px; font-weight:700; cursor:pointer;">🛑 Shut Down AI</button>\`
          }
          <button class="openBtn" style="background:#334155; color:#cbd5e1; border:1px solid rgba(255,255,255,0.1); border-radius:6px; padding:5px 10px; font-size:11px; font-weight:600; cursor:pointer;">
            💬 Open
          </button>
        </div>
      \`;

      row.querySelector('.toggleBtn').onclick = () => {
        if (isMuted) {
          resumeChat(id);
        } else {
          shutdownChat(id, 'Directory 1-Click Shutdown');
        }
      };

      row.querySelector('.openBtn').onclick = () => {
        selected = id;
        showTab('chats');
        renderPeople();
        renderThread(true);
      };

      dirList.appendChild(row);
    });
  }

  // Update Global Freeze State in UI
  function renderGlobalFreeze() {
    if (!globalFreezeBtn || !globalFreezeLabel) return;
    if (shutdownData.globalPaused) {
      globalFreezeLabel.innerHTML = '<strong style="color:#ef4444;">FROZEN: All AI replies stopped across entire bot!</strong>';
      globalFreezeBtn.textContent = '▶️ Unfreeze All AI Responses';
      globalFreezeBtn.style.background = '#16a34a';
      globalFreezeBtn.style.borderColor = '#22c55e';
    } else {
      globalFreezeLabel.innerHTML = '<span style="color:#94a3b8;">Normal: AI replying automatically</span>';
      globalFreezeBtn.textContent = '🛑 Freeze All AI Responses';
      globalFreezeBtn.style.background = '#334155';
      globalFreezeBtn.style.borderColor = 'rgba(255,255,255,0.15)';
    }
  }

  function renderShutdownUI() {
    populateSelect();
    renderSilencedList();
    renderDirectory();
    renderGlobalFreeze();
  }

  // Actions
  function shutdownChat(targetId, reason) {
    if (!targetId) return;
    if (typeof socket !== 'undefined') {
      socket.emit('shutdown_chat', { contactId: targetId, reason: reason || 'Manual Admin Shutdown' });
    } else {
      fetch('/api/chats/shutdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactId: targetId, reason })
      }).then(r => r.json()).then(data => {
        shutdownData.ignored[targetId] = true;
        renderShutdownUI();
      });
    }

    if (feedback) {
      feedback.style.display = 'block';
      feedback.style.background = 'rgba(239, 68, 68, 0.2)';
      feedback.style.border = '1px solid #ef4444';
      feedback.style.color = '#fca5a5';
      feedback.textContent = \`🛑 Successfully shut down AI responses for \${targetId}.\`;
      setTimeout(() => { feedback.style.display = 'none'; }, 4000);
    }
  }

  function resumeChat(targetId) {
    if (!targetId) return;
    if (typeof socket !== 'undefined') {
      socket.emit('resume_chat', targetId);
    } else {
      fetch('/api/chats/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactId: targetId })
      }).then(r => r.json()).then(data => {
        delete shutdownData.ignored[targetId];
        renderShutdownUI();
      });
    }

    if (feedback) {
      feedback.style.display = 'block';
      feedback.style.background = 'rgba(22, 163, 74, 0.2)';
      feedback.style.border = '1px solid #16a34a';
      feedback.style.color = '#86efac';
      feedback.textContent = \`▶️ Resumed AI responses for \${targetId}.\`;
      setTimeout(() => { feedback.style.display = 'none'; }, 3000);
    }
  }

  if (execBtn) {
    execBtn.onclick = () => {
      const phone = phoneInput ? phoneInput.value.trim() : '';
      if (!phone) {
        alert('Please select a contact or enter a phone number!');
        return;
      }
      const targetId = cleanPhoneKey(phone);
      const reason = reasonInput ? reasonInput.value.trim() : '';
      shutdownChat(targetId, reason);
    };
  }

  if (globalFreezeBtn) {
    globalFreezeBtn.onclick = () => {
      const willFreeze = !shutdownData.globalPaused;
      if (willFreeze && !confirm('Are you sure you want to FREEZE ALL AI responses across the entire bot? No incoming message will receive an automated AI response until un-frozen.')) {
        return;
      }
      if (typeof socket !== 'undefined') {
        socket.emit('toggle_global_shutdown', willFreeze);
      } else {
        fetch('/api/chats/global-shutdown', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: willFreeze })
        }).then(r => r.json()).then(data => {
          shutdownData.globalPaused = willFreeze;
          renderGlobalFreeze();
        });
      }
    };
  }

  if (dirSearch) {
    dirSearch.oninput = (e) => {
      filterQuery = (e.target.value || '').trim().toLowerCase();
      renderDirectory();
    };
  }

  // Periodic refresh & initial hook
  setInterval(() => {
    if (document.querySelector('main > .panel[data-tab="shutdown"]:not(.tab-off)')) {
      renderShutdownUI();
    }
  }, 10000);

  // Hook into initial data load
  setTimeout(renderShutdownUI, 1200);

})();
</script>
`;

if (!html.includes('SCRIPT: SHUTDOWN RESPONSES TAB LOGIC')) {
  html = html.replace('</body>', shutdownScript + '\n</body>');
  console.log('✓ Appended shutdownScript to index.html');
}

fs.writeFileSync(indexHtmlPath, html, 'utf8');
console.log('Successfully saved public/index.html');
console.log('--- Done updating dashboard with Shutdown Tab! ---');
