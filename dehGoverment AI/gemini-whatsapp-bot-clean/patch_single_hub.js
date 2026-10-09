const fs = require('fs');
let html = fs.readFileSync('public/index.html', 'utf8');

// 1. Replace the dual nav tabs with a single unified tab "AI Nexus Hub"
const oldNav = `<button role="tab" data-tab="chappa" aria-selected="false">? Chappa Radar</button>
  <button role="tab" data-tab="hub" aria-selected="false">?? Bot Hub & Matrix</button>`;
const newNav = `<button role="tab" data-tab="nexus" aria-selected="false">?? AI Nexus Hub</button>`;

if (html.includes('data-tab="chappa"')) {
  html = html.replace(oldNav, newNav);
}

// 2. Remove old standalone sections and replace with a unified AI Nexus Hub panel
const oldStart = '<!-- ==================== TAB: CHAPPA RADAR (PASSWORD PROTECTED) ==================== -->';
const oldEnd = '<!-- ==================== TAB: BOT HUB & SHARING MATRIX ==================== -->';
const idxStart = html.indexOf(oldStart);

if (idxStart !== -1) {
  // Find the end of the hub section
  const sectionEndTag = '</section>';
  const idxHub = html.indexOf(oldEnd);
  const idxFinalSection = html.indexOf(sectionEndTag, idxHub) + sectionEndTag.length;
  
  const unifiedNexusPanel = `
  <!-- ==================== UNIFIED TAB: AI NEXUS HUB ==================== -->
  <section class="panel tab-off" data-tab="nexus" id="nexusPanel" style="grid-column: span 12; padding: 24px; border-radius: 22px;">
    <!-- Hub Header & Mode Bar -->
    <header style="padding: 0 0 16px; border-bottom: 1px solid var(--line); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
      <div>
        <h2 style="font-size: 19px; font-weight: 800; color: var(--ink); margin: 0 0 4px; display:flex; align-items:center; gap:8px;">
          ?? AI Nexus Hub <span style="font-size: 11px; background: rgba(0, 172, 193, 0.2); color: var(--blue, #00acc1); padding: 3px 8px; border-radius: 8px;">Multi-Bot Orchestrator</span>
        </h2>
        <span style="font-size: 13px; color: var(--muted);">Central nervous system: manage isolated client bots, shared AI tools, access passwords, and live sub-agents.</span>
      </div>
      <div style="display:flex; gap:10px;">
        <button id="nexusSubTabGrid" style="padding: 7px 14px; border-radius: 8px; border: 1px solid var(--line); background: var(--panel-solid); color: var(--ink); font-weight: 700; cursor: pointer;">Bots & Tools Matrix</button>
        <button id="nexusSubTabChappa" style="padding: 7px 14px; border-radius: 8px; border: 1px solid var(--line); background: transparent; color: var(--muted); font-weight: 700; cursor: pointer;">? Chappa Terminal</button>
        <button id="saveHubConfigBtn" style="padding: 7px 16px; border-radius: 8px; border: 0; background: var(--good, #25D366); color: #fff; font-weight: 700; cursor: pointer;">Save Permissions</button>
      </div>
    </header>

    <!-- Sub-View 1: Bots & Tools Permission Matrix -->
    <div id="nexusMatrixView" style="margin-top: 20px;">
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 20px;">
        <!-- Bot 1: BURMONTE (Client Instance) -->
        <div style="background: var(--field); border: 1px solid var(--line); border-radius: 18px; padding: 20px; display:flex; flex-direction:column; gap:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <h3 style="font-size: 16px; font-weight: 800; color: var(--ink); margin: 0;">BURMONTE WhatsApp Bot</h3>
              <span style="font-size: 11.5px; color: var(--muted);">Client: Blueprint Academy</span>
            </div>
            <span style="font-size: 11px; background: rgba(37, 211, 102, 0.15); color: #25D366; padding: 3px 8px; border-radius: 8px; font-weight: 700;">LIVE AGENT</span>
          </div>
          <p style="font-size: 12.5px; color: var(--muted); line-height: 1.4; margin: 0;">
            16-step conversational trading sales funnel, Deriv broker registration, automated receipt auditing, and local Jamaican bank routing.
          </p>
          <div style="border-top: 1px solid var(--line); padding-top: 12px; display:flex; flex-direction:column; gap:10px; font-size: 13px; color: var(--ink);">
            <label style="display:flex; justify-content:space-between; align-items:center;">
              <span>Client Dashboard Visibility</span>
              <input type="checkbox" id="burmonteClientVis" checked disabled>
            </label>
            <label style="display:flex; justify-content:space-between; align-items:center;">
              <span>Share Chat Histories to Other Bots</span>
              <input type="checkbox" id="burmonteShareChats">
            </label>
            <label style="display:flex; justify-content:space-between; align-items:center;">
              <span>Share LLM API Key Pool (Gemini/OpenAI)</span>
              <input type="checkbox" id="burmonteShareKeys" checked>
            </label>
            <label style="display:flex; justify-content:space-between; align-items:center;">
              <span>Deriv Receipt Auditor Tool</span>
              <span style="font-size: 11px; color: var(--blue, #00acc1); font-weight:700;">Isolated</span>
            </label>
          </div>
        </div>

        <!-- Bot 2: CHAPPA BOT (Master Tool / AI Companion) -->
        <div style="background: var(--field); border: 1px solid var(--line); border-radius: 18px; padding: 20px; display:flex; flex-direction:column; gap:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <h3 style="font-size: 16px; font-weight: 800; color: var(--ink); margin: 0;">Chappa Bot</h3>
              <span style="font-size: 11.5px; color: var(--muted);">ElevEden Core Companion</span>
            </div>
            <span style="font-size: 11px; background: rgba(124, 77, 255, 0.2); color: #b388ff; padding: 3px 8px; border-radius: 8px; font-weight: 700;">PASSWORD LOCKED (123)</span>
          </div>
          <p style="font-size: 12.5px; color: var(--muted); line-height: 1.4; margin: 0;">
            Holographic HUD, Trade Radar Vision, speech recognition, and WSL automation pipeline.
          </p>
          <div style="border-top: 1px solid var(--line); padding-top: 12px; display:flex; flex-direction:column; gap:10px; font-size: 13px; color: var(--ink);">
            <label style="display:flex; justify-content:space-between; align-items:center;">
              <span>Show to Client in Production Mode</span>
              <input type="checkbox" id="chappaClientVis">
            </label>
            <label style="display:flex; justify-content:space-between; align-items:center;">
              <span>Require Master Password (123)</span>
              <input type="checkbox" id="chappaRequirePass" checked>
            </label>
            <label style="display:flex; justify-content:space-between; align-items:center;">
              <span>Allow Cross-Bot Tool Sharing</span>
              <input type="checkbox" id="chappaShareTools">
            </label>
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span>Launch Live Interface</span>
              <button id="openChappaInsideNexus" style="padding: 4px 10px; font-size: 11.5px; border-radius: 6px; border: 1px solid var(--line); background: var(--panel-solid); color: var(--blue, #00acc1); cursor: pointer; font-weight: 700;">Open Terminal ?</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Sub-View 2: Chappa Security Gate & Live Frame -->
    <div id="nexusChappaView" style="margin-top: 20px; display: none;">
      <!-- Password Gate -->
      <div id="chappaAuthPanel" style="max-width: 420px; margin: 40px auto; background: var(--panel-solid, #182232); padding: 30px 25px; border-radius: 20px; border: 1px solid var(--line); text-align: center; box-shadow: var(--shadow);">
        <div style="font-size: 40px; margin-bottom: 12px;">??</div>
        <h2 style="font-size: 20px; font-weight: 800; margin-bottom: 8px; color: var(--ink);">Chappa Bot Security Gateway</h2>
        <p style="font-size: 13px; color: var(--muted); margin-bottom: 20px; line-height: 1.5;">Enter the authorization password to launch the live HUD and tools.</p>
        <input type="password" id="chappaPassInput" placeholder="Enter password (123)" style="width: 100%; box-sizing: border-box; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--line); background: var(--field); color: var(--ink); font-size: 14px; margin-bottom: 14px; text-align: center;">
        <button id="unlockChappaBtn" style="width: 100%; padding: 12px; border-radius: 10px; border: 0; background: linear-gradient(135deg, var(--blue, #00acc1), var(--violet, #7c4dff)); color: #fff; font-weight: 700; font-size: 14px; cursor: pointer;">Unlock Chappa</button>
        <p id="chappaAuthError" style="font-size: 12px; color: #ff5252; margin-top: 10px; display: none;">Invalid password. Access denied.</p>
      </div>

      <!-- Live Chappa Application (Revealed after password) -->
      <div id="chappaAppPanel" style="display: none; height: 750px; border-radius: 18px; overflow: hidden; border: 1px solid var(--line); background: #000;">
        <div style="padding: 10px 16px; background: var(--panel); border-bottom: 1px solid var(--line); display:flex; justify-content:space-between; align-items:center;">
          <span style="font-size: 13px; font-weight: 800; color: var(--ink);">? Chappa AI Companion & Radar Session</span>
          <div style="display:flex; gap:10px;">
            <a href="/chappa" target="_blank" style="font-size: 12px; color: var(--blue, #00acc1); text-decoration: none; font-weight: 600;">Full Window ?</a>
            <button id="lockChappaBtn" style="padding: 4px 10px; border-radius: 6px; border: 1px solid var(--line); background: transparent; color: var(--muted); font-size: 11px; cursor: pointer;">Lock</button>
          </div>
        </div>
        <iframe id="chappaFrame" src="" style="width: 100%; height: calc(100% - 42px); border: none;"></iframe>
      </div>
    </div>
  </section>
  `;

  html = html.substring(0, idxStart) + unifiedNexusPanel + html.substring(idxFinalSection);
}

// 3. Update the client-side tab switching script
const newClientLogic = `
<script>
document.addEventListener('DOMContentLoaded', () => {
  let chappaUnlocked = false;

  const btnGrid = document.getElementById('nexusSubTabGrid');
  const btnChappa = document.getElementById('nexusSubTabChappa');
  const viewMatrix = document.getElementById('nexusMatrixView');
  const viewChappa = document.getElementById('nexusChappaView');

  function showMatrix() {
    if (viewMatrix) viewMatrix.style.display = 'block';
    if (viewChappa) viewChappa.style.display = 'none';
    if (btnGrid) { btnGrid.style.background = 'var(--panel-solid)'; btnGrid.style.color = 'var(--ink)'; }
    if (btnChappa) { btnChappa.style.background = 'transparent'; btnChappa.style.color = 'var(--muted)'; }
  }

  function showChappa() {
    if (viewMatrix) viewMatrix.style.display = 'none';
    if (viewChappa) viewChappa.style.display = 'block';
    if (btnChappa) { btnChappa.style.background = 'var(--panel-solid)'; btnChappa.style.color = 'var(--ink)'; }
    if (btnGrid) { btnGrid.style.background = 'transparent'; btnGrid.style.color = 'var(--muted)'; }
  }

  if (btnGrid) btnGrid.onclick = showMatrix;
  if (btnChappa) btnChappa.onclick = showChappa;
  const openInsideBtn = document.getElementById('openChappaInsideNexus');
  if (openInsideBtn) openInsideBtn.onclick = showChappa;

  const unlockBtn = document.getElementById('unlockChappaBtn');
  const passInput = document.getElementById('chappaPassInput');
  const authPanel = document.getElementById('chappaAuthPanel');
  const appPanel = document.getElementById('chappaAppPanel');
  const authErr = document.getElementById('chappaAuthError');
  const lockBtn = document.getElementById('lockChappaBtn');
  const frame = document.getElementById('chappaFrame');

  function tryUnlock() {
    const pass = passInput ? passInput.value.trim() : '';
    if (typeof socket !== 'undefined') {
      socket.emit('verify_chappa_auth', pass);
    } else if (pass === '123') {
      onUnlocked();
    }
  }

  function onUnlocked() {
    chappaUnlocked = true;
    if (authPanel) authPanel.style.display = 'none';
    if (appPanel) {
      appPanel.style.display = 'block';
      if (frame && !frame.src) frame.src = '/chappa';
    }
  }

  if (unlockBtn) unlockBtn.onclick = tryUnlock;
  if (passInput) passInput.onkeydown = (e) => { if (e.key === 'Enter') tryUnlock(); };

  if (lockBtn) {
    lockBtn.onclick = () => {
      chappaUnlocked = false;
      if (passInput) passInput.value = '';
      if (authPanel) authPanel.style.display = 'block';
      if (appPanel) {
        appPanel.style.display = 'none';
        if (frame) frame.src = '';
      }
    };
  }

  if (typeof socket !== 'undefined') {
    socket.on('chappa_auth_result', (res) => {
      if (res.success) {
        if (authErr) authErr.style.display = 'none';
        onUnlocked();
      } else {
        if (authErr) authErr.style.display = 'block';
        if (passInput) passInput.select();
      }
    });

    socket.on('multi_bot_config', (cfg) => {
      if (!cfg || !cfg.bots) return;
      if (cfg.bots.burmonte && cfg.bots.burmonte.permissions) {
        const b = cfg.bots.burmonte.permissions;
        const sChat = document.getElementById('burmonteShareChats');
        const sKey = document.getElementById('burmonteShareKeys');
        if (sChat) sChat.checked = !!b.shareChatData;
        if (sKey) sKey.checked = !!b.shareLlmKeys;
      }
      if (cfg.bots.chappa) {
        const cVis = document.getElementById('chappaClientVis');
        const cPass = document.getElementById('chappaRequirePass');
        const cShare = document.getElementById('chappaShareTools');
        if (cVis) cVis.checked = !!cfg.bots.chappa.clientFacing;
        if (cPass) cPass.checked = !!cfg.bots.chappa.requiresPassword;
        if (cShare) cShare.checked = !!(cfg.bots.chappa.permissions && cfg.bots.chappa.permissions.openAccess);
      }
    });

    const saveHubBtn = document.getElementById('saveHubConfigBtn');
    if (saveHubBtn) {
      saveHubBtn.onclick = () => {
        const sChat = document.getElementById('burmonteShareChats');
        const sKey = document.getElementById('burmonteShareKeys');
        const cVis = document.getElementById('chappaClientVis');
        const cPass = document.getElementById('chappaRequirePass');
        const cShare = document.getElementById('chappaShareTools');

        const newConfig = {
          clientName: "BURMONTE Blueprint Academy",
          masterBrand: "ElevEden AI Hub",
          bots: {
            burmonte: {
              id: "burmonte",
              name: "BURMONTE WhatsApp Sales Agent",
              clientFacing: true,
              permissions: {
                shareChatData: sChat ? sChat.checked : false,
                shareLlmKeys: sKey ? sKey.checked : true
              }
            },
            chappa: {
              id: "chappa",
              name: "Chappa Bot (AI Companion & Radar)",
              clientFacing: cVis ? cVis.checked : false,
              requiresPassword: cPass ? cPass.checked : true,
              passwordHash: "123",
              permissions: {
                openAccess: cShare ? cShare.checked : false
              }
            }
          }
        };

        saveHubBtn.innerText = 'Saving...';
        socket.emit('save_multi_bot_config', newConfig);
        setTimeout(() => {
          saveHubBtn.innerText = 'Saved ?';
          setTimeout(() => saveHubBtn.innerText = 'Save Permissions', 1500);
        }, 600);
      };
    }
  }
});
</script>
`;

// Replace previous client script block
const oldScriptStart = '<script>\ndocument.addEventListener(\'DOMContentLoaded\', () => {\n  let chappaUnlocked = false;';
const idxScript = html.indexOf(oldScriptStart);
if (idxScript !== -1) {
  const idxScriptEnd = html.indexOf('</script>', idxScript) + '</script>'.length;
  html = html.substring(0, idxScript) + newClientLogic + html.substring(idxScriptEnd);
}

fs.writeFileSync('public/index.html', html);
console.log("Consolidated into single AI Nexus Hub tab successfully.");
