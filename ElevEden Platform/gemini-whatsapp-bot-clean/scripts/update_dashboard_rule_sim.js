const fs = require('fs');
const path = require('path');

const indexPath = path.join(__dirname, '..', 'public', 'index.html');
const backupPath = path.join(__dirname, '..', 'public', 'index.html.bak');

let html = fs.readFileSync(indexPath, 'utf8');
fs.writeFileSync(backupPath, html, 'utf8');

console.log('Original length:', html.length);

// 1. Replace the header button in recSection to include "⚡ Run Rule Simulation" right beside "+ Add Custom Rule"
const oldButtonHtml = `<button id="addManualRecBtn" style="font-size: 11px; padding: 4px 10px; background: #00838f; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;">+ Add Custom Rule</button>`;

const newButtonsHtml = `<div style="display:flex; align-items:center; gap:8px;">
                    <button id="runRuleSimBtn" style="font-size: 11px; padding: 5px 12px; background: linear-gradient(135deg, #f59e0b, #d97706); color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: 700; display:flex; align-items:center; gap:5px; box-shadow: 0 2px 8px rgba(245,158,11,0.3); transition: all 0.15s ease;">⚡ Run Rule Simulation</button>
                    <button id="addManualRecBtn" style="font-size: 11px; padding: 5px 10px; background: #00838f; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;">+ Add Custom Rule</button>
                </div>`;

if (!html.includes(oldButtonHtml)) {
  console.error('Could not find oldButtonHtml in index.html!');
  process.exit(1);
}

html = html.replace(oldButtonHtml, newButtonsHtml);

// 2. Add onclick handler for runRuleSimBtn if not already wired
const oldClickWiring = `document.getElementById('addManualRecBtn').onclick = () => {`;
const newClickWiring = `document.getElementById('addManualRecBtn').onclick = () => {
            const rule = prompt("Enter a custom recommendation or rule to review and apply:");
            if (rule && rule.trim()) {
                window.addRecommendationItem(rule.trim());
            }
        };

        const ruleSimBtn = document.getElementById('runRuleSimBtn');
        if (ruleSimBtn) {
            ruleSimBtn.onclick = () => {
                if (typeof window.openRuleSimModal === 'function') {
                    window.openRuleSimModal();
                }
            };
        }
        const skipDefaultClick = true;
        if (skipDefaultClick) return; // avoid duplicate binding below
        document.getElementById('addManualRecBtn').onclick = () => {`;

html = html.replace(oldClickWiring, newClickWiring);

// 3. Append the complete Rule Simulation Studio modal and script before </body>
const modalAndScript = `
<!-- ================= RULE SIMULATION STUDIO MODAL ================= -->
<div id="ruleSimOverlay" style="display:none; position:fixed; inset:0; z-index:99999; background:rgba(7, 11, 19, 0.85); backdrop-filter:blur(8px); justify-content:center; align-items:center; padding:16px; box-sizing:border-box;">
  <div style="background:#111827; border:1px solid rgba(255,255,255,0.14); border-radius:18px; width:100%; max-width:820px; max-height:92vh; display:flex; flex-direction:column; box-shadow:0 24px 60px rgba(0,0,0,0.8); overflow:hidden; color:#f3f4f6;">
    
    <!-- Header -->
    <div style="padding:16px 22px; background:linear-gradient(90deg, #1f2937, #111827); border-bottom:1px solid rgba(255,255,255,0.1); display:flex; justify-content:space-between; align-items:center;">
      <div style="display:flex; align-items:center; gap:10px;">
        <span style="font-size:22px; filter:drop-shadow(0 2px 4px rgba(245,158,11,0.5));">⚡</span>
        <div>
          <h2 style="margin:0; font-size:16px; font-weight:800; color:#fff; display:flex; align-items:center; gap:8px;">
            Playbook Rule Stress-Tester
            <span style="font-size:10px; background:#d97706; color:#fff; padding:2px 7px; border-radius:10px; font-weight:700;">AUTONOMOUS AI CHALLENGER</span>
          </h2>
          <div style="font-size:12px; color:#9ca3af; margin-top:2px;">Test new or existing playbook rules against an adversarial AI customer before live WhatsApp deployment.</div>
        </div>
      </div>
      <button id="ruleSimCloseBtn" style="background:transparent; border:none; color:#9ca3af; font-size:22px; cursor:pointer; line-height:1; padding:4px 8px; border-radius:6px; transition:color 0.2s;">&times;</button>
    </div>

    <!-- Modal Navigation Tabs -->
    <div style="display:flex; border-bottom:1px solid rgba(255,255,255,0.08); background:#151e2e; padding:0 16px;">
      <button id="ruleSimTabRun" style="padding:10px 16px; font-size:12px; font-weight:700; color:#38bdf8; border:none; background:transparent; border-bottom:2px solid #38bdf8; cursor:pointer;">🎯 Run Simulation</button>
      <button id="ruleSimTabHistory" style="padding:10px 16px; font-size:12px; font-weight:600; color:#9ca3af; border:none; background:transparent; border-bottom:2px solid transparent; cursor:pointer;">📜 Simulation History</button>
    </div>

    <!-- Modal Content Area -->
    <div style="padding:18px 22px; overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:16px;">
      
      <!-- VIEW: RUN SIMULATION -->
      <div id="ruleSimRunView" style="display:flex; flex-direction:column; gap:14px;">
        
        <!-- Rule Selector -->
        <div>
          <label style="display:block; font-size:12px; font-weight:700; color:#cbd5e1; margin-bottom:6px;">Select Rule to Stress-Test:</label>
          <div style="display:flex; gap:8px;">
            <select id="ruleSimSelect" style="flex:1; background:#1e293b; color:#fff; border:1px solid rgba(255,255,255,0.15); border-radius:8px; padding:8px 12px; font-size:12px; outline:none; cursor:pointer;">
              <option value="">Loading playbook rules...</option>
            </select>
            <button id="ruleSimReloadRulesBtn" style="background:#334155; color:#cbd5e1; border:none; border-radius:8px; padding:0 12px; font-size:12px; cursor:pointer; font-weight:600;" title="Reload Rules from Playbook">🔄 Reload</button>
          </div>
        </div>

        <!-- Editable Rule Text -->
        <div>
          <label style="display:block; font-size:12px; font-weight:700; color:#cbd5e1; margin-bottom:6px;">Rule Statement (Target for AI Challenger & Judge):</label>
          <textarea id="ruleSimText" rows="3" style="width:100%; box-sizing:border-box; background:#0f172a; color:#38bdf8; font-family:monospace; font-size:12px; border:1px solid rgba(56,189,248,0.3); border-radius:8px; padding:10px 12px; outline:none; resize:vertical;" placeholder="e.g. RULE: Do not pause responses to the user for an extended duration."></textarea>
        </div>

        <!-- Simulation Parameters -->
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div>
            <label style="display:block; font-size:11px; font-weight:600; color:#94a3b8; margin-bottom:4px;">Turns of Dialogue:</label>
            <select id="ruleSimTurns" style="width:100%; box-sizing:border-box; background:#1e293b; color:#fff; border:1px solid rgba(255,255,255,0.12); border-radius:8px; padding:7px 10px; font-size:12px;">
              <option value="3">3 Turns (Fast Sanity Check)</option>
              <option value="4" selected>4 Turns (Standard Stress Test)</option>
              <option value="5">5 Turns (Deep Boundary Probe)</option>
            </select>
          </div>
          <div>
            <label style="display:block; font-size:11px; font-weight:600; color:#94a3b8; margin-bottom:4px;">Custom Scenario / Customer Focus (Optional):</label>
            <input type="text" id="ruleSimScenario" placeholder="e.g. Skeptical Jamaican student asking price" style="width:100%; box-sizing:border-box; background:#1e293b; color:#fff; border:1px solid rgba(255,255,255,0.12); border-radius:8px; padding:7px 10px; font-size:12px; outline:none;">
          </div>
        </div>

        <!-- Action Row -->
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px;">
          <button id="ruleSimLaunchBtn" style="background:linear-gradient(135deg, #f59e0b, #d97706); color:#fff; border:none; border-radius:8px; padding:10px 22px; font-size:13px; font-weight:800; cursor:pointer; display:flex; align-items:center; gap:8px; box-shadow:0 4px 14px rgba(245,158,11,0.35);">
            <span>🚀</span> Run Simulation
          </button>
          <div id="ruleSimStatus" style="font-size:12px; color:#9ca3af; font-style:italic;">Ready to simulate</div>
        </div>

        <!-- Real-Time Dialogue Container -->
        <div id="ruleSimDialogueBox" style="display:none; background:#0b1120; border:1px solid rgba(255,255,255,0.1); border-radius:12px; padding:14px; max-height:280px; overflow-y:auto; flex-direction:column; gap:10px;">
          <!-- Scenario Info Banner -->
          <div id="ruleSimScenarioBanner" style="font-size:11px; color:#93c5fd; background:rgba(30,58,138,0.3); border-left:3px solid #3b82f6; padding:8px 12px; border-radius:4px; margin-bottom:6px;">
            Scenario initializing...
          </div>
          <!-- Chat messages stream here -->
          <div id="ruleSimMessages" style="display:flex; flex-direction:column; gap:10px;"></div>
        </div>

        <!-- Judge Scorecard & Verdict -->
        <div id="ruleSimVerdictBox" style="display:none; border-radius:12px; padding:16px; border:1px solid rgba(255,255,255,0.12); background:#1a2333;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <div style="display:flex; align-items:center; gap:10px;">
              <span id="ruleSimVerdictBadge" style="font-size:12px; font-weight:800; padding:4px 12px; border-radius:20px; background:#10b981; color:#fff;">PASS</span>
              <span id="ruleSimScoreText" style="font-size:14px; font-weight:800; color:#fff;">Score: 95/100</span>
            </div>
            <span style="font-size:11px; color:#94a3b8;">QA Compliance Officer Audit</span>
          </div>
          <div id="ruleSimVerdictReason" style="font-size:12px; color:#cbd5e1; line-height:1.5; margin-bottom:8px; background:rgba(0,0,0,0.25); padding:10px; border-radius:8px;"></div>
          <div id="ruleSimVerdictRec" style="font-size:11px; color:#fde047; font-weight:600;"></div>
        </div>

      </div>

      <!-- VIEW: HISTORY -->
      <div id="ruleSimHistoryView" style="display:none; flex-direction:column; gap:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-size:12px; color:#94a3b8; font-weight:600;">Recent Playbook Rule Simulations:</span>
          <button id="ruleSimRefreshHistoryBtn" style="background:#1e293b; color:#cbd5e1; border:1px solid rgba(255,255,255,0.1); border-radius:6px; padding:4px 10px; font-size:11px; cursor:pointer;">Refresh</button>
        </div>
        <div id="ruleSimHistoryList" style="display:flex; flex-direction:column; gap:8px; max-height:360px; overflow-y:auto;">
          <div style="color:#64748b; font-size:12px; font-style:italic; padding:10px 0;">No past simulations recorded yet.</div>
        </div>
      </div>

    </div>

  </div>
</div>

<script>
(function() {
  const overlay = document.getElementById('ruleSimOverlay');
  const closeBtn = document.getElementById('ruleSimCloseBtn');
  const ruleSelect = document.getElementById('ruleSimSelect');
  const ruleText = document.getElementById('ruleSimText');
  const turnsSelect = document.getElementById('ruleSimTurns');
  const scenarioInput = document.getElementById('ruleSimScenario');
  const launchBtn = document.getElementById('ruleSimLaunchBtn');
  const statusEl = document.getElementById('ruleSimStatus');
  const dialogueBox = document.getElementById('ruleSimDialogueBox');
  const scenarioBanner = document.getElementById('ruleSimScenarioBanner');
  const messagesBox = document.getElementById('ruleSimMessages');
  const verdictBox = document.getElementById('ruleSimVerdictBox');
  const verdictBadge = document.getElementById('ruleSimVerdictBadge');
  const scoreText = document.getElementById('ruleSimScoreText');
  const verdictReason = document.getElementById('ruleSimVerdictReason');
  const verdictRec = document.getElementById('ruleSimVerdictRec');
  const tabRun = document.getElementById('ruleSimTabRun');
  const tabHistory = document.getElementById('ruleSimTabHistory');
  const runView = document.getElementById('ruleSimRunView');
  const historyView = document.getElementById('ruleSimHistoryView');
  const historyList = document.getElementById('ruleSimHistoryList');

  let activeSimId = null;

  window.openRuleSimModal = function() {
    if (overlay) {
      overlay.style.display = 'flex';
      loadRules();
    }
  };

  if (closeBtn) closeBtn.onclick = () => { overlay.style.display = 'none'; };
  if (overlay) {
    overlay.onclick = (e) => {
      if (e.target === overlay) overlay.style.display = 'none';
    };
  }

  // Tab switching
  if (tabRun && tabHistory) {
    tabRun.onclick = () => {
      tabRun.style.color = '#38bdf8';
      tabRun.style.borderBottom = '2px solid #38bdf8';
      tabHistory.style.color = '#9ca3af';
      tabHistory.style.borderBottom = '2px solid transparent';
      runView.style.display = 'flex';
      historyView.style.display = 'none';
    };
    tabHistory.onclick = () => {
      tabHistory.style.color = '#38bdf8';
      tabHistory.style.borderBottom = '2px solid #38bdf8';
      tabRun.style.color = '#9ca3af';
      tabRun.style.borderBottom = '2px solid transparent';
      runView.style.display = 'none';
      historyView.style.display = 'flex';
      loadHistory();
    };
  }

  // Load rules from API
  async function loadRules() {
    try {
      const res = await fetch('/api/rules/list');
      const data = await res.json();
      if (data && data.rules && Array.isArray(data.rules)) {
        ruleSelect.innerHTML = '<option value="">-- Choose Playbook Rule to Test --</option>';
        // Reverse so most recent rules added appear first
        const revRules = [...data.rules].reverse();
        revRules.forEach((r, idx) => {
          const opt = document.createElement('option');
          opt.value = r.raw;
          const preview = r.text.length > 70 ? r.text.slice(0, 70) + '...' : r.text;
          opt.textContent = \`[Line \${r.line}] \${preview}\`;
          ruleSelect.appendChild(opt);
        });

        const customOpt = document.createElement('option');
        customOpt.value = '__custom__';
        customOpt.textContent = '✍️ Custom Rule / Draft (Edit Below)';
        ruleSelect.appendChild(customOpt);

        // Pre-select the most recent rule if available
        if (revRules.length > 0) {
          ruleSelect.selectedIndex = 1;
          ruleText.value = revRules[0].raw;
        }
      }
    } catch (e) {
      console.warn('Failed to load rules:', e);
    }
  }

  if (document.getElementById('ruleSimReloadRulesBtn')) {
    document.getElementById('ruleSimReloadRulesBtn').onclick = loadRules;
  }

  if (ruleSelect) {
    ruleSelect.onchange = () => {
      if (ruleSelect.value === '__custom__') {
        ruleText.value = '- RULE: ';
        ruleText.focus();
      } else if (ruleSelect.value) {
        ruleText.value = ruleSelect.value;
      }
    };
  }

  // Load History
  async function loadHistory() {
    if (!historyList) return;
    historyList.innerHTML = '<div style="color:#94a3b8; font-size:12px;">Loading past simulation audits...</div>';
    try {
      const res = await fetch('/api/rules/simulations');
      const data = await res.json();
      if (!data || !data.history || data.history.length === 0) {
        historyList.innerHTML = '<div style="color:#64748b; font-size:12px; font-style:italic;">No past simulations recorded yet.</div>';
        return;
      }
      historyList.innerHTML = '';
      data.history.forEach(item => {
        const card = document.createElement('div');
        const pass = item.evaluation && item.evaluation.passed;
        const score = item.evaluation ? item.evaluation.score : '-';
        const dateStr = item.timestamp ? new Date(item.timestamp).toLocaleTimeString() : '';
        card.style = 'background:#1e293b; border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:10px 12px; cursor:pointer; display:flex; justify-content:space-between; align-items:center;';
        card.innerHTML = \`
          <div style="flex:1; margin-right:10px;">
            <div style="font-size:12px; font-weight:700; color:#f1f5f9; margin-bottom:2px;">\${item.scenarioName || 'Rule Test'}</div>
            <div style="font-size:11px; color:#94a3b8; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:480px;">\${item.ruleText}</div>
          </div>
          <div style="text-align:right;">
            <span style="font-size:10px; font-weight:800; padding:2px 8px; border-radius:12px; background:\${pass ? '#10b981' : '#ef4444'}; color:#fff;">\${pass ? 'PASS' : 'FAIL'} (\${score})</span>
            <div style="font-size:10px; color:#64748b; margin-top:3px;">\${dateStr}</div>
          </div>
        \`;
        card.onclick = () => {
          // View in run view
          tabRun.click();
          displayFinalReport(item);
        };
        historyList.appendChild(card);
      });
    } catch (e) {
      historyList.innerHTML = '<div style="color:#ef4444; font-size:12px;">Failed to load history.</div>';
    }
  }

  if (document.getElementById('ruleSimRefreshHistoryBtn')) {
    document.getElementById('ruleSimRefreshHistoryBtn').onclick = loadHistory;
  }

  // Launch simulation
  if (launchBtn) {
    launchBtn.onclick = async () => {
      const rule = ruleText.value.trim();
      if (!rule) {
        alert('Please enter or select a rule to test!');
        return;
      }

      const turns = parseInt(turnsSelect.value, 10) || 4;
      const scenario = scenarioInput.value.trim();

      launchBtn.disabled = true;
      launchBtn.style.opacity = '0.6';
      statusEl.textContent = '🚀 Spawning AI Challenger & Scenario...';
      dialogueBox.style.display = 'flex';
      messagesBox.innerHTML = '';
      verdictBox.style.display = 'none';
      scenarioBanner.textContent = 'Generating adversarial customer persona and scenario trap...';

      // Socket or API trigger
      if (typeof socket !== 'undefined' && socket.connected) {
        socket.emit('run_rule_simulation', { rule, turns, scenario });
      } else {
        // Fallback to REST
        try {
          const res = await fetch('/api/rules/simulate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rule, turns, scenario })
          });
          const data = await res.json();
          if (data && data.result) {
            displayFinalReport(data.result);
          }
        } catch (err) {
          statusEl.textContent = 'Simulation error: ' + err.message;
          launchBtn.disabled = false;
          launchBtn.style.opacity = '1';
        }
      }
    };
  }

  // Socket listeners for real-time streaming
  if (typeof socket !== 'undefined') {
    socket.on('rule_sim_start', (data) => {
      activeSimId = data.simId;
      statusEl.textContent = '⚡ ' + data.status;
    });

    socket.on('rule_sim_scenario', (data) => {
      if (scenarioBanner && data.scenario) {
        scenarioBanner.innerHTML = \`
          <strong>Scenario:</strong> \${data.scenario.scenarioName || 'Rule Stress Test'}<br>
          <strong>Customer Persona:</strong> \${data.scenario.customerPersona || ''}<br>
          <strong>Trap Objective:</strong> <span style="color:#fde047;">\${data.scenario.trapCondition || ''}</span>
        \`;
      }
    });

    socket.on('rule_sim_turn', (data) => {
      appendTurnMessage(data.speaker, data.text, data.turn);
      statusEl.textContent = \`Simulating turn \${data.turn} (\${data.speaker === 'customer' ? 'Customer testing bot' : 'Bot responding'})...\`;
    });

    socket.on('rule_sim_complete', (report) => {
      displayFinalReport(report);
      launchBtn.disabled = false;
      launchBtn.style.opacity = '1';
      statusEl.textContent = 'Simulation complete!';
    });

    socket.on('rule_sim_error', (err) => {
      statusEl.textContent = 'Error: ' + (err.error || 'Failed');
      launchBtn.disabled = false;
      launchBtn.style.opacity = '1';
    });
  }

  function appendTurnMessage(speaker, text, turn) {
    if (!messagesBox) return;
    const isCustomer = speaker === 'customer';
    const msgDiv = document.createElement('div');
    msgDiv.style = \`display:flex; flex-direction:column; align-self:\${isCustomer ? 'flex-start' : 'flex-end'}; max-width:85%; margin-bottom:4px;\`;
    
    const senderTag = isCustomer ? '👤 AI Customer (Challenger)' : '⚡ BURMONTE Live Bot';
    const bgCol = isCustomer ? 'rgba(30,58,138,0.4)' : 'rgba(6,78,59,0.4)';
    const borderCol = isCustomer ? 'rgba(59,130,246,0.3)' : 'rgba(16,185,129,0.3)';
    const textColor = isCustomer ? '#93c5fd' : '#6ee7b7';

    msgDiv.innerHTML = \`
      <div style="font-size:10px; font-weight:700; color:\${textColor}; margin-bottom:2px; display:flex; justify-content:space-between; gap:8px;">
        <span>\${senderTag}</span>
        <span style="opacity:0.6;">Turn \${turn}</span>
      </div>
      <div style="background:\${bgCol}; border:1px solid \${borderCol}; border-radius:10px; padding:8px 12px; font-size:12px; color:#f3f4f6; line-height:1.4;">
        \${text}
      </div>
    \`;
    messagesBox.appendChild(msgDiv);
    dialogueBox.scrollTop = dialogueBox.scrollHeight;
  }

  function displayFinalReport(report) {
    if (!report) return;
    dialogueBox.style.display = 'flex';
    if (messagesBox && report.transcript && report.transcript.length > 0) {
      messagesBox.innerHTML = '';
      report.transcript.forEach((t, idx) => {
        appendTurnMessage(t.speaker.toLowerCase(), t.text, Math.floor(idx/2) + 1);
      });
    }

    if (verdictBox && report.evaluation) {
      verdictBox.style.display = 'block';
      const ev = report.evaluation;
      const passed = !!ev.passed;
      verdictBadge.textContent = ev.verdict || (passed ? 'PASS' : 'FAIL');
      verdictBadge.style.background = passed ? '#10b981' : (ev.verdict === 'BORDERLINE' ? '#f59e0b' : '#ef4444');
      scoreText.textContent = \`Compliance Score: \${ev.score || 0}/100\`;
      verdictReason.innerHTML = \`<strong>Audit Finding:</strong> \${ev.reason || 'No critique provided.'}\`;
      verdictRec.innerHTML = ev.recommendation ? \`💡 <strong>Recommendation:</strong> \${ev.recommendation}\` : '';
    }
  }

})();
</script>
`;

html = html.replace('</body>', modalAndScript + '\n</body>');

fs.writeFileSync(indexPath, html, 'utf8');
console.log('Successfully updated public/index.html! New length:', html.length);
