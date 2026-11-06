/* Assimilis Chappa: God's Red Eye Upgraded OSINT Workspace (OpenDesign Live) */
(() => {
  'use strict';

  const WORKSPACE_HTML = `<div class="as-chappa-workspace-view" id="chappa-workspace-view" style="display: flex; flex-direction: column; flex: 1; height: 100%; width: 100%;">

    <!-- ══════════════════════════════════════════════════════════════════════
         TOP NAVIGATION HUD (SIMPLIFIED & DEDICATED WORKSPACES)
         ══════════════════════════════════════════════════════════════════════ -->
    <header class="as-chappa-nav">
      <!-- Left: Chappa Brand & Mode Dropdown & Active Case -->
      <div class="nav-left-cluster">
        <a href="#" class="as-chappa-home" title="Return to Chappa Mode Selector">
          <svg class="as-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path d="M16 3a13 13 0 0 0 0 26V3z" fill="#ff1f3d"/>
            <path d="M16 3a13 13 0 0 1 0 26V3z" fill="#19d3f2"/>
            <circle cx="16" cy="16" r="13" stroke="currentColor" stroke-width="1.8"/>
          </svg>
          <span>Chappa</span>
        </a>

        <!-- God's Red Eye Dropdown -->
        <details class="as-chappa-appmenu" id="appmenu-details">
          <summary class="as-chappa-apptrigger" aria-label="Switch Chappa application">
            <svg class="as-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <path d="M2.5 16s5-8.5 13.5-8.5S29.5 16 29.5 16s-5 8.5-13.5 8.5S2.5 16 2.5 16Z" stroke="#ff1f3d" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
              <circle cx="16" cy="16" r="5.4" stroke="#ff1f3d" stroke-width="1.8"/>
              <circle cx="16" cy="2.1" fill="#ff1f3d"/>
            </svg>
            <span>God’s Red Eye</span>
            <span class="as-chappa-chevron">▾</span>
          </summary>
          <div class="as-chappa-switch" role="tablist">
            <button type="button" class="as-chappa-switchbtn" aria-selected="true">
              <span style="color:#ff1f3d;">●</span>
              <strong>God’s Red Eye</strong> (OSINT)
            </button>
            <button type="button" class="as-chappa-switchbtn" id="btn-switch-sekki">
              <span style="color:#38c6f4;">●</span>
              <span>Sekki</span> (Blue · Defence)
            </button>
            <button type="button" class="as-chappa-switchbtn" disabled>
              <span style="color:#666;">○</span>
              <span>Malgent</span> (Red · Not made yet)
            </button>
          </div>
        </details>

        <!-- Active Case Button -->
        <button type="button" class="case-select-btn" id="btn-case-dropdown" title="Click to Switch or Create Case">
          <span>📁 Case: </span><strong id="case-name-text">Investigation Alpha</strong>
          <span style="color:var(--muted); font-size:10px;">▾</span>
        </button>
      </div>

      <!-- Center: Navigation Dropdown for Dedicated Workspaces & Popout Tab -->
      <div class="nav-center-cluster">
        <div class="cw-nav-dropdown">
          <select class="cw-workspace-nav-select" id="workspace-nav-select" aria-label="Select Workspace">
            <option value="terminal" selected>💻 Terminal Workspace</option>
            <option value="jobs">⚙️ Jobs Manager</option>
            <option value="results">📊 Results &amp; Findings</option>
            <option value="relationships">🕸️ Consolidated Relationships</option>
            <option value="history">📜 History &amp; Activity</option>
          </select>
        </div>

        <button type="button" class="cw-popout-top-tab" id="top-tab-popout" title="Popout Terminal into dedicated unclipped full-screen modal">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
          </svg>
          Popout Tab
        </button>

        <button type="button" class="cw-button" id="btn-open-batch" title="Multi-Target Concurrent Batch Runner">
          ⚡ Batch Runner
        </button>
      </div>

      <!-- Right: Collapsible Sidebar Toggles and Exit -->
      <div class="nav-right-cluster">
        <button type="button" class="cw-button" id="btn-toggle-tools" title="Toggle Tools Sidebar (Show/Hide)">
          <span>🧰</span> Tools <span id="tools-toggle-arrow">▾</span>
        </button>

        <button type="button" class="cw-button" id="btn-toggle-chat" title="Toggle AI Co-pilot Sidebar (Show/Hide)">
          <span>🤖</span> AI Co-pilot <span id="chat-toggle-arrow">▾</span>
        </button>

        <button type="button" class="cw-button" id="btn-top-exit" title="Exit Workspace">
          ✕ Exit
        </button>
      </div>
    </header>

    <!-- ══════════════════════════════════════════════════════════════════════
         3-COLUMN COLLAPSIBLE WORKSPACE CONTAINER
         ══════════════════════════════════════════════════════════════════════ -->
    <div class="cw-workspace">
      <div class="cw-layout" id="main-layout">

        <!-- ─── 1. LEFT PANE: COLLAPSIBLE OSINT TOOLS ──────────────────────── -->
        <aside class="cw-tools" id="sidebar-tools">
          <div class="cw-panel-head">
            <div style="display:flex; align-items:center; gap:8px;">
              <span>OSINT Toolchain</span>
              <span class="cw-count" id="tool-count-badge">22 Categories</span>
            </div>
            <button type="button" class="cw-button" id="btn-collapse-tools-head" style="height:22px; padding:2px 6px; font-size:11px;" title="Collapse Tools Sidebar">
              ◀
            </button>
          </div>

          <div class="cw-tool-filters">
            <select id="tool-category-select" aria-label="Tool Category">
              <option value="all">All 22 HackingTool Categories</option>
              <option value="0">🛡️ Anonymously Hiding (5)</option>
              <option value="1">🔍 Information Gathering / OSINT (14)</option>
              <option value="2">🌐 Web Attack Tools (12)</option>
              <option value="3">🔑 Wireless &amp; WiFi Attacks (8)</option>
              <option value="4">⚡ Reverse Engineering &amp; Exploitation (7)</option>
              <option value="5">📦 Forensics &amp; Artifacts (6)</option>
            </select>
            <input type="text" id="tool-search-input" placeholder="Filter tools by keyword..." aria-label="Search tools">
          </div>

          <div class="cw-tool-scroll-area" id="tools-container">
            <!-- Rendered by JS -->
          </div>
        </aside>

        <!-- Divider 1 -->
        <div class="cw-divider tools-divider" id="divider-left"></div>

        <!-- ─── 2. CENTER PANE: PRIMARY WORKSPACES ────────────────────────── -->
        <main class="cw-main" id="center-main">

          <!-- ════ WORKSPACE 1: TERMINAL & RUN CONTROLS (DEFAULT) ════ -->
          <div class="cw-subworkspace" id="workspace-terminal">
            
            <!-- Dynamic Target Bar: Executes CURRENT input (No hardcoded targets!) -->
            <div class="cw-targetbar">
              <label for="target-input" class="targetbar-label">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="10"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
                <span>Target:</span>
              </label>

              <!-- Tool selector attached to target bar -->
              <select id="targetbar-tool-select" style="background:#12050b; border:1px solid var(--border); color:#fff; border-radius:6px; padding:6px 8px; font-size:12px; font-weight:600; cursor:pointer;" aria-label="Select Tool Engine">
                <option value="holehe" selected>⚡ Holehe (Email OSINT)</option>
                <option value="sherlock">⚡ Sherlock (Username OSINT)</option>
                <option value="subfinder">⚡ Subfinder (Domain OSINT)</option>
                <option value="httpx">⚡ HTTPX (Web HTTP Probe)</option>
                <option value="nose">⚡ Nose (Network IP/PTR)</option>
              </select>

              <input type="text" id="target-input" placeholder="Enter target (e.g. user@example.com, handle, domain or IP)..." aria-label="Current Target">

              <button type="button" class="cw-button cw-primary" id="btn-run-target" title="Run selected tool with current input">
                ▶ Run Tool
              </button>
              <button type="button" class="cw-button" id="btn-target-batch" title="Open multi-target batch input">
                ⚡ Batch
              </button>
              <button type="button" class="cw-button" id="btn-clear-term" title="Clear terminal scroll buffer">
                Clear
              </button>
            </div>

            <!-- Fast Trigger Chips: Run IMMEDIATELY against the CURRENT target -->
            <div class="fast-triggers-row">
              <span class="fast-trigger-label">Fast Run:</span>
              <button type="button" class="fast-trigger-chip" id="chip-test-holehe" title="Run Holehe on current target">
                ⚡ holehe
              </button>
              <button type="button" class="fast-trigger-chip" id="chip-sherlock" title="Run Sherlock on current target">
                ⚡ sherlock
              </button>
              <button type="button" class="fast-trigger-chip" id="chip-subfinder" title="Run Subfinder on current target">
                ⚡ subfinder
              </button>
              <button type="button" class="fast-trigger-chip" id="chip-nose" title="Run Nose on current target">
                ⚡ nose
              </button>
              <button type="button" class="fast-trigger-chip" id="chip-tui" title="Launch HackingTool interactive menu">
                💻 hackingtool menu
              </button>
            </div>

            <!-- Cyber Terminal Scroll Area (Unclipped with interactive CLI) -->
            <div class="cw-center">
              <div class="cw-terminal-view" id="terminal-view">
                <div class="cw-terminal-head">
                  <div class="cw-terminal-title">
                    <span class="cw-prompt-sym">❯_</span>
                    <span>Interactive Workspace Terminal</span>
                    <span class="cw-tag-env" id="term-target-badge">Target: None</span>
                  </div>
                  <div class="cw-terminal-state">
                    <span class="cw-state-dot connected" id="term-dot"></span>
                    <span id="term-status-text" class="t-dim">Connected</span>
                    <button type="button" class="cw-button" id="btn-clear-term-header" style="height:22px; padding:2px 8px; font-size:11px;">Clear</button>
                  </div>
                </div>

                <div class="cw-terminal-scroll" id="terminal-output" role="log" aria-live="polite">
                  <!-- Real output streamed here -->
                </div>

                <div class="cw-terminal-prompt-bar">
                  <span class="cw-prompt-label" id="term-prompt-label">godredeye &gt;</span>
                  <input type="text" class="cw-prompt-input" id="terminal-input" placeholder="Type command (holehe, sherlock, subfinder, nose, batch, tui, clear)..." autocomplete="off" spellcheck="false">
                </div>
              </div>
            </div>

            <!-- Bottom Run Bar -->
            <div class="cw-runbar-v2" id="runbar-v2">
              <div class="cw-module-info">
                <span class="cw-module-name" id="module-name-label">Module: holehe v2.0.0</span>
                <span class="cw-module-desc" id="module-desc-label">120+ service email registration OSINT probe with real execution.</span>
              </div>
              <div class="cw-runbar-actions">
                <span class="cw-module-meta" id="module-path-label">CLI: /opt/toolbox/venv/bin/holehe</span>
                <button type="button" class="cw-button cw-primary" id="btn-run-module">
                  Execute Selected Module
                </button>
              </div>
            </div>
          </div>

          <!-- ════ WORKSPACE 2: JOBS MANAGER (FUNCTIONAL INTERFACE) ════ -->
          <div class="cw-subworkspace" id="workspace-jobs" hidden>
            <div class="cw-jobs-pane">
              <div class="cw-jobs-header">
                <div>
                  <h3 style="margin:0 0 4px; font-size:16px; color:#fff;">Investigation Jobs Manager</h3>
                  <p style="margin:0; font-size:12px; color:var(--muted);">Track queued, running, completed, and failed execution tasks with full logs.</p>
                </div>
                <div class="cw-jobs-stats">
                  <div class="cw-job-stat-chip">Total: <strong id="stat-jobs-total">0</strong></div>
                  <div class="cw-job-stat-chip" style="border-color:rgba(56,198,244,0.4);"><span style="color:#38c6f4;">●</span> Running: <strong id="stat-jobs-running">0</strong></div>
                  <div class="cw-job-stat-chip" style="border-color:rgba(46,204,113,0.4);"><span style="color:#2ecc71;">●</span> Completed: <strong id="stat-jobs-completed">0</strong></div>
                  <div class="cw-job-stat-chip" style="border-color:rgba(255,31,61,0.4);"><span style="color:#ff1f3d;">●</span> Failed: <strong id="stat-jobs-failed">0</strong></div>
                </div>
                <div class="cw-jobs-filter-bar">
                  <button type="button" class="cw-filter-btn active" data-filter="all">All Jobs</button>
                  <button type="button" class="cw-filter-btn" data-filter="running">Running</button>
                  <button type="button" class="cw-filter-btn" data-filter="completed">Completed</button>
                  <button type="button" class="cw-filter-btn" data-filter="failed">Failed</button>
                </div>
              </div>

              <div class="cw-jobs-table-wrap">
                <table class="cw-jobs-table">
                  <thead>
                    <tr>
                      <th>Job ID</th>
                      <th>Tool Engine</th>
                      <th>Target</th>
                      <th>Status</th>
                      <th>Started</th>
                      <th>Duration</th>
                      <th>Findings</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody id="jobs-table-body">
                    <!-- Populated dynamically -->
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <!-- ════ WORKSPACE 3: RESULTS & FINDINGS ════ -->
          <div class="cw-subworkspace" id="workspace-results" hidden>
            <div class="cw-results-pane">
              <div class="cw-jobs-header">
                <div>
                  <h3 style="margin:0 0 4px; font-size:16px; color:#fff;">Structured Investigation Findings</h3>
                  <p style="margin:0; font-size:12px; color:var(--muted);">Structured entities discovered from OSINT tool executions across active cases.</p>
                </div>
                <div style="display:flex; gap:8px;">
                  <button type="button" class="cw-button" id="btn-export-json">💾 Export JSON</button>
                  <button type="button" class="cw-button" id="btn-export-csv">📄 Export CSV</button>
                </div>
              </div>

              <!-- Metric Cards -->
              <div class="cw-metrics-row">
                <div class="cw-metric-card">
                  <span class="cw-metric-title">Targets Processed</span>
                  <span class="cw-metric-value" id="stat-res-targets">0</span>
                  <span class="cw-metric-sub">Across All Jobs</span>
                </div>
                <div class="cw-metric-card">
                  <span class="cw-metric-title">Discovered Accounts</span>
                  <span class="cw-metric-value" id="stat-res-accounts" style="color:#ff1f3d;">0</span>
                  <span class="cw-metric-sub">Confirmed Registrations</span>
                </div>
                <div class="cw-metric-card">
                  <span class="cw-metric-title">Subdomains &amp; Hosts</span>
                  <span class="cw-metric-value" id="stat-res-domains" style="color:#38c6f4;">0</span>
                  <span class="cw-metric-sub">DNS &amp; CT Observations</span>
                </div>
                <div class="cw-metric-card">
                  <span class="cw-metric-title">Network Pivots</span>
                  <span class="cw-metric-value" id="stat-res-network" style="color:#f1c40f;">0</span>
                  <span class="cw-metric-sub">Correlated Nodes</span>
                </div>
              </div>

              <!-- Search & Filter Bar -->
              <div style="display:flex; gap:10px; align-items:center;">
                <input type="text" id="results-search-input" placeholder="Search findings by service, target, or category..." style="flex:1; padding:7px 12px; background:rgba(20,8,14,0.9); border:1px solid var(--border); border-radius:6px; color:#fff; font-size:12px;">
                <select id="results-category-filter" style="padding:7px 10px; background:rgba(20,8,14,0.9); border:1px solid var(--border); border-radius:6px; color:#fff; font-size:12px;">
                  <option value="all">All Finding Types</option>
                  <option value="Account Registration">Account Registrations</option>
                  <option value="Public Profile">Public Profiles</option>
                  <option value="Subdomain">Subdomains</option>
                  <option value="Network">Network &amp; PTR</option>
                </select>
              </div>

              <!-- Findings Table -->
              <div class="cw-jobs-table-wrap">
                <table class="cw-jobs-table">
                  <thead>
                    <tr>
                      <th>Target</th>
                      <th>Discovered Service / Entity</th>
                      <th>Finding Type</th>
                      <th>Verification Status</th>
                      <th>Evidence / URL</th>
                      <th>Discovered</th>
                    </tr>
                  </thead>
                  <tbody id="results-table-body">
                    <!-- Populated dynamically -->
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <!-- ════ WORKSPACE 4: CONSOLIDATED RELATIONSHIPS (SINGLE VIEW) ════ -->
          <div class="cw-subworkspace" id="workspace-relationships" hidden>
            <div class="cw-relationships-pane">
              <!-- Toolbar -->
              <div class="cw-graph-toolbar">
                <button type="button" class="cw-button" id="btn-graph-zoom-in" title="Zoom In">➕</button>
                <button type="button" class="cw-button" id="btn-graph-zoom-out" title="Zoom Out">➖</button>
                <button type="button" class="cw-button" id="btn-graph-reset" title="Reset View">⟲ Reset</button>
                <button type="button" class="cw-button" id="btn-graph-center" title="Center Target">🎯 Center</button>
              </div>

              <!-- Status Chip -->
              <div class="cw-graph-status-chip">
                <span>Active Target: </span><strong id="graph-target-label" style="color:#fff;">None</strong> |
                <span id="graph-node-count-label">0 Entities</span>
              </div>

              <!-- Interactive Canvas -->
              <div class="cw-graph-canvas-container" id="graph-container">
                <canvas id="rel-graph-canvas"></canvas>
              </div>

              <!-- Node Details Drawer -->
              <div class="cw-node-details-drawer" id="node-details-drawer" hidden>
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <strong id="node-detail-title" style="color:#fff; font-size:13px;">Node Details</strong>
                  <button type="button" class="cw-button" id="btn-close-node-drawer" style="height:20px; padding:0 5px; font-size:10px;">✕</button>
                </div>
                <div style="font-size:11.5px; color:var(--muted);" id="node-detail-type">Type: Target</div>
                <div style="font-size:12px; color:#fff; word-break:break-all;" id="node-detail-content">Details...</div>
                <div style="margin-top:6px; display:flex; gap:6px;">
                  <button type="button" class="cw-button cw-primary" id="btn-node-pivot-run" style="flex:1;">Set as Target</button>
                </div>
              </div>
            </div>
          </div>

          <!-- ════ WORKSPACE 5: HISTORY & ACTIVITY AUDIT ════ -->
          <div class="cw-subworkspace" id="workspace-history" hidden>
            <div class="cw-history-pane">
              <div class="cw-jobs-header">
                <div>
                  <h3 style="margin:0 0 4px; font-size:16px; color:#fff;">Investigation Activity &amp; Audit Log</h3>
                  <p style="margin:0; font-size:12px; color:var(--muted);">Chronological timeline of target modifications, tool runs, and findings discoveries.</p>
                </div>
                <button type="button" class="cw-button" id="btn-clear-history">Clear History</button>
              </div>

              <div class="cw-timeline" id="history-timeline-container">
                <!-- Populated dynamically -->
              </div>
            </div>
          </div>

        </main>

        <!-- Divider 2 -->
        <div class="cw-divider chat-divider" id="divider-right"></div>

        <!-- ─── 3. RIGHT PANE: COLLAPSIBLE ASSIMILIS AI CO-PILOT ──────────── -->
        <aside class="cw-chat" id="sidebar-chat">
          <div class="cw-panel-head">
            <div class="cw-chat-brand">
              <div class="cw-assimilis-logo">
                <svg viewBox="0 0 24 24" fill="none" stroke="#ff1f3d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
                </svg>
              </div>
              <div class="cw-case-subhead">
                <strong>Assimilis OSINT Co-Pilot</strong>
                <span class="t-dim">Conversational AI · Focused</span>
              </div>
            </div>
            <button type="button" class="cw-button" id="btn-collapse-chat-head" style="height:22px; padding:2px 6px; font-size:11px;" title="Collapse AI Sidebar">
              ▶
            </button>
          </div>

          <!-- Chat Message Feed (Scrolls independently) -->
          <div class="cw-chat-messages" id="chat-messages" role="log" aria-live="polite">
            <div class="cw-chat-msg as-copilot">
              <div class="cw-msg-avatar">AI</div>
              <div class="cw-msg-bubble">
                <p>Welcome to <strong>God’s Red Eye</strong>. I keep our conversation focused on investigative direction. Tool execution logs and raw outputs stream to the terminal, and findings are stored in <strong>Results</strong>.</p>
                <p style="margin-top:6px; font-size:11.5px; color:var(--muted);">When scans complete, you'll see a compact notice below with a <em>View results</em> button. Ask me anytime if you'd like me to analyze findings.</p>
              </div>
            </div>
          </div>

          <!-- Bottom Docked Chat Input Bar -->
          <div class="cw-chat-input-bar">
            <input type="text" id="chat-input" placeholder="Ask Assimilis to analyze findings or suggest pivots..." autocomplete="off">
            <button type="button" class="cw-button cw-primary" id="btn-chat-send">Send</button>
          </div>
        </aside>

      </div>
    </div>

  </div>

  <!-- ════════════════════════════════════════════════════════════════════════
       MODALS & DIALOGS (BATCH RUNNER, NEW CASE, POPOUT TERMINAL)
       ════════════════════════════════════════════════════════════════════════ -->

  <!-- Multi-Target Batch Runner Dialog -->
  <dialog class="cw-dialog" id="batch-modal">
    <h3 style="margin:0 0 10px; font-size:16px; color:#fff;">Multi-Target Batch Runner</h3>
    <p style="font-size:12px; color:var(--muted); margin-bottom:12px;">Enter one target per line or comma-separated. Every target will be processed.</p>
    
    <label style="margin-bottom:12px;">
      <span>Target List (Emails, Usernames, Domains, or IPs):</span>
      <textarea id="batch-targets-textarea" rows="5" placeholder="Enter targets, one per line:&#10;user@example.com&#10;target_handle&#10;example.org&#10;192.168.1.1"></textarea>
    </label>

    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px; margin-bottom:12px;">
      <label style="margin:0;">
        <span>Tool Engine:</span>
        <select id="batch-tool-select" style="padding:6px 8px; border:1px solid var(--border); background:var(--input-bg); color:#fff; border-radius:6px;">
          <option value="auto" selected>Auto-Route by Target Type (Recommended)</option>
          <option value="holehe">Holehe (120+ Service Email Probe)</option>
          <option value="sherlock">Sherlock (Social Platform Username Hunt)</option>
          <option value="subfinder">Subfinder (Domain Passive Recon)</option>
          <option value="nose">Nose (Network IP/PTR)</option>
        </select>
      </label>

      <label style="margin:0;">
        <span>Concurrency:</span>
        <select id="batch-concurrency-select" style="padding:6px 8px; border:1px solid var(--border); background:var(--input-bg); color:#fff; border-radius:6px;">
          <option value="1">1 Worker (Sequential)</option>
          <option value="2">2 Concurrent Threads</option>
          <option value="3" selected>3 Concurrent Threads (Balanced)</option>
          <option value="4">4 Concurrent Threads (High Speed)</option>
        </select>
      </label>
    </div>

    <div class="cw-dialog-actions">
      <button type="button" class="cw-button" id="btn-cancel-batch">Cancel</button>
      <button type="button" class="cw-button cw-primary" id="btn-confirm-batch">Dispatch Batch Execution 🚀</button>
    </div>
  </dialog>

  <!-- New Case Dialog -->
  <dialog class="cw-dialog" id="new-case-dialog">
    <h3 style="margin:0 0 10px; font-size:15px; color:#fff;">Investigation Case Context</h3>
    <label>
      <span>Case Code / Name:</span>
      <input type="text" id="new-case-title" value="Target: Investigation Alpha">
    </label>
    <label>
      <span>Initial Target:</span>
      <input type="text" id="new-case-target" placeholder="Initial target identifier...">
    </label>
    <div class="cw-dialog-actions">
      <button type="button" class="cw-button" id="btn-cancel-case">Cancel</button>
      <button type="button" class="cw-button cw-primary" id="btn-confirm-case">Save Case</button>
    </div>
  </dialog>

  <!-- Fullscreen Popout Terminal Modal -->
  <dialog class="cw-dialog cw-popout-modal" id="popout-terminal-modal">
    <div class="cw-popout-inner">
      <div class="cw-popout-head">
        <div style="display:flex; align-items:center; gap:8px;">
          <strong style="color:#fff; font-size:13px;">Dedicated OSINT Terminal</strong>
          <span class="cw-state-dot connected"></span>
          <span class="t-dim" style="font-size:11px;">Active Session</span>
        </div>
        <button type="button" class="cw-button" id="btn-close-popout">Close Popout ✕</button>
      </div>
      <div class="cw-terminal-scroll" id="popout-terminal-output" style="flex:1; min-height:400px; padding:12px;"></div>
      <div class="cw-terminal-prompt-bar" style="padding:8px 12px;">
        <span class="cw-prompt-label" id="popout-prompt-label">godredeye &gt;</span>
        <input type="text" class="cw-prompt-input" id="popout-terminal-input" placeholder="Type command...">
      </div>
    </div>
  </dialog>
`;

  function mount(container, options = {}) {
    container.innerHTML = WORKSPACE_HTML;

    // Scoped element selector
    function $(id) {
      return container.querySelector('#' + id) || document.getElementById(id);
    }

    // Top Navigation Handlers
    const homeBtn = container.querySelector('.as-chappa-home');
    if (homeBtn) {
      homeBtn.onclick = (e) => {
        e.preventDefault();
        if (options.onHome) options.onHome();
      };
    }

    const topExitBtn = container.querySelector('#btn-top-exit');
    if (topExitBtn) {
      topExitBtn.onclick = (e) => {
        e.preventDefault();
        if (options.onClose) options.onClose();
        else if (options.onHome) options.onHome();
      };
    }

    /* ─── State Management ──────────────────────────────────────────────── */
    let activeTarget = (options.target || '').trim();
    let activeTool = 'holehe';
    let jobSeq = 0;
    const jobsList = [];
    const findingsList = [];
    const historyList = [];
    let currentTuiCategory = null;

    // Tool metadata
    const TOOL_META = {
      holehe: {
        name: 'Holehe v1.61',
        desc: '120+ service email registration OSINT probe using password recovery and signup endpoints.',
        path: '/opt/toolbox/venv/bin/holehe',
        placeholder: 'Enter target email address (e.g. user@example.com)...'
      },
      sherlock: {
        name: 'Sherlock v0.16.2',
        desc: 'Hunt social network and developer platform accounts by username handle.',
        path: '/opt/toolbox/venv/bin/sherlock',
        placeholder: 'Enter target username/handle (e.g. octocat)...'
      },
      subfinder: {
        name: 'Subfinder v2.17.0',
        desc: 'Fast passive subdomain discovery engine using certificate-transparency observations.',
        path: '/opt/assimilis/components/chappa-tools/releases/1.0.0/subfinder',
        placeholder: 'Enter target domain name (e.g. example.com)...'
      },
      httpx: {
        name: 'HTTPX v1.6.0',
        desc: 'Fast and multi-purpose HTTP probe toolkit for web endpoints.',
        path: '/opt/toolbox/venv/bin/httpx',
        placeholder: 'Enter target URL or hostname (e.g. https://example.com)...'
      },
      nose: {
        name: 'Nose Network Recon v1.0',
        desc: 'Reverse IP/PTR DNS records, ASN routing, and network connectivity verification.',
        path: '/run/assimilis-chappa/http.sock',
        placeholder: 'Enter target IP or hostname (e.g. 192.168.1.1)...'
      }
    };

    function escapeHtml(str) {
      return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /* ─── Navigation & Workspaces Switcher ──────────────────────────────── */
    const navSelect = $('workspace-nav-select');
    const workspaces = {
      terminal: $('workspace-terminal'),
      jobs: $('workspace-jobs'),
      results: $('workspace-results'),
      relationships: $('workspace-relationships'),
      history: $('workspace-history')
    };

    function switchWorkspace(name) {
      if (!workspaces[name]) return;
      Object.keys(workspaces).forEach(k => {
        workspaces[k].hidden = (k !== name);
      });
      navSelect.value = name;

      if (name === 'jobs') renderJobsTable();
      if (name === 'results') renderResultsTable();
      if (name === 'relationships') {
        renderGraph();
        setTimeout(resizeGraphCanvas, 50);
      }
      if (name === 'history') renderHistoryTimeline();
    }

    navSelect.onchange = (e) => switchWorkspace(e.target.value);

    // Collapsible Sidebars
    const mainLayout = $('main-layout');
    const sidebarTools = $('sidebar-tools');
    const sidebarChat = $('sidebar-chat');
    const dividerLeft = $('divider-left');
    const dividerRight = $('divider-right');
    const btnToggleTools = $('btn-toggle-tools');
    const btnToggleChat = $('btn-toggle-chat');
    const btnCollapseToolsHead = $('btn-collapse-tools-head');
    const btnCollapseChatHead = $('btn-collapse-chat-head');
    const toolsArrow = $('tools-toggle-arrow');
    const chatArrow = $('chat-toggle-arrow');

    function toggleTools(force) {
      const willCollapse = (force !== undefined) ? force : !sidebarTools.classList.contains('collapsed');
      sidebarTools.classList.toggle('collapsed', willCollapse);
      dividerLeft.classList.toggle('collapsed', willCollapse);
      mainLayout.classList.toggle('tools-collapsed', willCollapse);
      toolsArrow.textContent = willCollapse ? '▸' : '▾';
      if (!workspaces.relationships.hidden) setTimeout(resizeGraphCanvas, 60);
    }

    function toggleChat(force) {
      const willCollapse = (force !== undefined) ? force : !sidebarChat.classList.contains('collapsed');
      sidebarChat.classList.toggle('collapsed', willCollapse);
      dividerRight.classList.toggle('collapsed', willCollapse);
      mainLayout.classList.toggle('chat-collapsed', willCollapse);
      chatArrow.textContent = willCollapse ? '◂' : '▾';
      if (!workspaces.relationships.hidden) setTimeout(resizeGraphCanvas, 60);
    }

    btnToggleTools.onclick = () => toggleTools();
    btnCollapseToolsHead.onclick = () => toggleTools(true);
    btnToggleChat.onclick = () => toggleChat();
    btnCollapseChatHead.onclick = () => toggleChat(true);

    /* ─── Target & Tool Binding ─────────────────────────────────────────── */
    const targetInput = $('target-input');
    const toolSelect = $('targetbar-tool-select');
    const moduleNameLabel = $('module-name-label');
    const moduleDescLabel = $('module-desc-label');
    const modulePathLabel = $('module-path-label');
    const termTargetBadge = $('term-target-badge');
    const graphTargetLabel = $('graph-target-label');

    function updateTarget(val) {
      activeTarget = (val || '').trim();
      targetInput.value = activeTarget;
      termTargetBadge.textContent = activeTarget ? `Target: ${activeTarget}` : 'Target: None';
      graphTargetLabel.textContent = activeTarget || 'None';
    }

    targetInput.oninput = (e) => updateTarget(e.target.value);
    targetInput.onchange = (e) => {
      updateTarget(e.target.value);
      if (activeTarget) addHistoryEntry('Target Updated', `Active target changed to "${activeTarget}"`);
    };

    function updateSelectedTool(toolId) {
      if (!TOOL_META[toolId]) return;
      activeTool = toolId;
      toolSelect.value = toolId;
      const meta = TOOL_META[toolId];
      moduleNameLabel.textContent = `Module: ${meta.name}`;
      moduleDescLabel.textContent = meta.desc;
      modulePathLabel.textContent = `CLI: ${meta.path}`;
      targetInput.placeholder = meta.placeholder;
    }

    toolSelect.onchange = (e) => updateSelectedTool(e.target.value);
    updateSelectedTool('holehe');

    /* ─── Terminal Display & Execution ───────────────────────────────────── */
    const terminalOutput = $('terminal-output');
    const popoutOutput = $('popout-terminal-output');
    const terminalInput = $('terminal-input');
    const popoutInput = $('popout-terminal-input');

    function appendTerminalLine(html) {
      const row = document.createElement('div');
      row.className = 'cw-term-row';
      row.innerHTML = html;
      terminalOutput.appendChild(row);
      terminalOutput.scrollTop = terminalOutput.scrollHeight;

      if (popoutOutput) {
        const rowClone = row.cloneNode(true);
        popoutOutput.appendChild(rowClone);
        popoutOutput.scrollTop = popoutOutput.scrollHeight;
      }
    }

    function clearTerminal() {
      terminalOutput.innerHTML = '';
      if (popoutOutput) popoutOutput.innerHTML = '';
      appendTerminalLine('<span class="t-dim">Terminal buffer cleared.</span>');
    }

    $('btn-clear-term').onclick = clearTerminal;
    $('btn-clear-term-header').onclick = clearTerminal;

    // Fast Trigger Chips (Immediately execute selected tool with CURRENT target)
    $('chip-test-holehe').onclick = () => { updateSelectedTool('holehe'); executeCurrentTool(); };
    $('chip-sherlock').onclick = () => { updateSelectedTool('sherlock'); executeCurrentTool(); };
    $('chip-subfinder').onclick = () => { updateSelectedTool('subfinder'); executeCurrentTool(); };
    $('chip-nose').onclick = () => { updateSelectedTool('nose'); executeCurrentTool(); };
    $('chip-tui').onclick = () => renderHackingToolTui();

    $('btn-run-target').onclick = () => executeCurrentTool();
    $('btn-run-module').onclick = () => executeCurrentTool();

    function validateTarget(tool, target) {
      target = (target || '').trim();
      if (!target) {
        return { ok: false, error: 'Target input is empty. Please enter a target value.' };
      }
      if (tool === 'holehe') {
        if (!target.includes('@') || !target.includes('.')) {
          return { ok: false, error: `Holehe is an email OSINT tool and requires a valid email address (e.g. user@example.com). Supplied: "${target}".` };
        }
      } else if (tool === 'sherlock') {
        if (target.includes('@')) {
          return { ok: false, error: `Sherlock requires a username handle, not an email. Supplied: "${target}". Please enter the username handle without "@domain".` };
        }
        if (target.includes(' ')) {
          return { ok: false, error: `Sherlock handles cannot contain spaces. Supplied: "${target}".` };
        }
      } else if (tool === 'subfinder') {
        const clean = target.replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
        if (!clean.includes('.') || clean.includes('@')) {
          return { ok: false, error: `Subfinder requires a domain name (e.g. example.com). Supplied: "${target}".` };
        }
      }
      return { ok: true, target };
    }

    async function executeTool(toolId, targetOverride) {
      const target = (targetOverride !== undefined ? targetOverride : activeTarget).trim();
      const val = validateTarget(toolId, target);
      if (!val.ok) {
        appendTerminalLine(`<span class="t-red">[-] Target Refusal: ${escapeHtml(val.error)}</span>`);
        addHistoryEntry('Refusal', `Target error for ${toolId}: ${val.error}`);
        return null;
      }

      const validTarget = val.target;
      updateTarget(validTarget);
      switchWorkspace('terminal');

      const jobId = `JOB-${++jobSeq}`;
      const job = {
        id: jobId,
        tool: toolId,
        target: validTarget,
        status: 'running',
        started: new Date().toLocaleTimeString(),
        duration: '...',
        findingsCount: 0,
        stdout: '',
        findings: []
      };
      jobsList.unshift(job);
      updateJobCounters();

      appendTerminalLine(`<span class="t-cyan">&gt; ${toolId} ${validTarget}</span>`);
      appendTerminalLine(`<span class="t-dim">[*] [${jobId}] Executing real CLI tool "${toolId}" on target "${validTarget}"...</span>`);

      try {
        const headers = { 'Content-Type': 'application/json' };
        if (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) {
          headers['X-Hermes-CSRF-Token'] = window.__HERMES_CONFIG__.csrfToken;
        }
        const resp = await fetch('/api/assimilis/chappa/execute', {
          method: 'POST',
          headers,
          body: JSON.stringify({ tool: toolId, target: validTarget })
        });
        const data = await resp.json();

        if (data.ok) {
          job.status = 'completed';
          job.duration = `${((data.duration_ms || 1000) / 1000).toFixed(1)}s`;
          job.stdout = data.stdout || '';
          job.findings = data.findings || [];
          job.findingsCount = job.findings.length;

          appendTerminalLine(`<span class="t-green">[✓] [${jobId}] ${escapeHtml(data.command || toolId)} exited (code 0) in ${job.duration}</span>`);
          
          if (data.stdout) {
            data.stdout.split('\n').forEach(line => {
              if (line.trim()) {
                if (line.includes('[+]')) appendTerminalLine(`  <span class="t-green">${escapeHtml(line)}</span>`);
                else if (line.includes('[-]')) appendTerminalLine(`  <span class="t-dim">${escapeHtml(line)}</span>`);
                else appendTerminalLine(`  <span class="t-white">${escapeHtml(line)}</span>`);
              }
            });
          }

          if (data.findings && data.findings.length) {
            data.findings.forEach(f => {
              findingsList.unshift({
                ...f,
                discoveredAt: new Date().toLocaleTimeString()
              });
              addGraphEntity(validTarget, f.service, f.type, f.url);
            });
            updateResultsCounters();
          }

          addHistoryEntry('Scan Completed', `Finished ${toolId} on "${validTarget}" with ${job.findingsCount} findings`);
          addChatCompactNotification(job);

        } else {
          job.status = 'failed';
          job.duration = 'failed';
          job.error = data.error || 'Execution failed';
          appendTerminalLine(`<span class="t-red">[-] [${jobId}] Error: ${escapeHtml(job.error)}</span>`);
          addHistoryEntry('Error', `Tool ${toolId} failed on "${validTarget}": ${job.error}`);
        }
      } catch (err) {
        job.status = 'failed';
        job.duration = 'error';
        job.error = err.message;
        appendTerminalLine(`<span class="t-red">[-] [${jobId}] Network/Execution exception: ${escapeHtml(err.message)}</span>`);
        addHistoryEntry('Error', `Execution exception for ${toolId}: ${err.message}`);
      }

      updateJobCounters();
      renderJobsTable();
      return job;
    }

    function executeCurrentTool() {
      executeTool(activeTool, targetInput.value);
    }

    // CLI input handler
    function handleCommandLine(cmd) {
      cmd = (cmd || '').trim();
      if (!cmd) return;
      appendTerminalLine(`<span class="t-dim">&gt; ${cmd}</span>`);

      const parts = cmd.split(' ');
      const action = parts[0].toLowerCase();
      const arg = parts.slice(1).join(' ').trim();

      if (!isNaN(parseInt(action, 10)) && currentTuiCategory === null) {
        const catNum = parseInt(action, 10);
        if (catNum >= 0 && catNum <= 21) {
          renderTuiCategory(catNum);
          return;
        }
      }

      switch (action) {
        case 'help':
          appendTerminalLine('<span class="t-cyan">Available commands:</span>');
          appendTerminalLine('  <span class="t-white">holehe &lt;email&gt;</span>     Run 120-service OSINT account probe');
          appendTerminalLine('  <span class="t-white">sherlock &lt;username&gt;</span> Hunt social platforms by handle');
          appendTerminalLine('  <span class="t-white">subfinder &lt;domain&gt;</span>   Fast passive subdomain discovery');
          appendTerminalLine('  <span class="t-white">httpx &lt;url&gt;</span>          HTTP web probe toolkit');
          appendTerminalLine('  <span class="t-white">nose &lt;target&gt;</span>        Network IP / PTR reverse lookup');
          appendTerminalLine('  <span class="t-white">batch</span>                 Open multi-target concurrent runner');
          appendTerminalLine('  <span class="t-white">jobs</span>                  Switch to Jobs Manager');
          appendTerminalLine('  <span class="t-white">results</span>               Switch to Structured Findings');
          appendTerminalLine('  <span class="t-white">relationships</span>         Switch to Consolidated Relationship Network');
          appendTerminalLine('  <span class="t-white">tui</span>                   Launch HackingTool interactive menu');
          appendTerminalLine('  <span class="t-white">clear</span>                 Clear terminal buffer');
          break;
        case 'tui':
        case 'menu':
          renderHackingToolTui();
          break;
        case 'clear':
          clearTerminal();
          break;
        case 'batch':
          openBatchModal();
          break;
        case 'jobs':
          switchWorkspace('jobs');
          break;
        case 'results':
        case 'evidence':
          switchWorkspace('results');
          break;
        case 'relationships':
        case 'graph':
          switchWorkspace('relationships');
          break;
        case 'holehe':
          executeTool('holehe', arg || activeTarget);
          break;
        case 'sherlock':
          executeTool('sherlock', arg || activeTarget);
          break;
        case 'subfinder':
          executeTool('subfinder', arg || activeTarget);
          break;
        case 'httpx':
          executeTool('httpx', arg || activeTarget);
          break;
        case 'nose':
          executeTool('nose', arg || activeTarget);
          break;
        default:
          appendTerminalLine(`<span class="t-amber">Executing module: ${action}...</span>`);
          executeTool(action, arg || activeTarget);
      }
    }

    terminalInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = terminalInput.value;
        terminalInput.value = '';
        handleCommandLine(val);
      }
    });

    if (popoutInput) {
      popoutInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const val = popoutInput.value;
          popoutInput.value = '';
          handleCommandLine(val);
        }
      });
    }

    /* ─── Jobs Manager View ──────────────────────────────────────────────── */
    const jobsTableBody = $('jobs-table-body');
    const statJobsTotal = $('stat-jobs-total');
    const statJobsRunning = $('stat-jobs-running');
    const statJobsCompleted = $('stat-jobs-completed');
    const statJobsFailed = $('stat-jobs-failed');
    let currentJobFilter = 'all';

    function updateJobCounters() {
      statJobsTotal.textContent = jobsList.length;
      statJobsRunning.textContent = jobsList.filter(j => j.status === 'running').length;
      statJobsCompleted.textContent = jobsList.filter(j => j.status === 'completed').length;
      statJobsFailed.textContent = jobsList.filter(j => j.status === 'failed').length;
      const countEl = $('nav-job-count');
      if (countEl) countEl.textContent = jobsList.length;
    }

    function renderJobsTable() {
      if (!jobsTableBody) return;
      const filtered = jobsList.filter(j => {
        if (currentJobFilter === 'all') return true;
        return j.status === currentJobFilter;
      });

      if (!filtered.length) {
        jobsTableBody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:28px; color:var(--muted);">No ${currentJobFilter === 'all' ? '' : currentJobFilter + ' '}jobs recorded yet. Run a command from the Terminal to dispatch an investigation job.</td></tr>`;
        return;
      }

      jobsTableBody.innerHTML = filtered.map(j => `
        <tr>
          <td><strong style="color:var(--cyan); font-family:var(--font-mono);">${j.id}</strong></td>
          <td><span style="color:#fff; font-weight:600;">${j.tool}</span></td>
          <td><code style="color:var(--cyan); background:rgba(0,0,0,0.4); padding:2px 5px; border-radius:3px;">${escapeHtml(j.target)}</code></td>
          <td><span class="job-badge ${j.status}">${j.status}</span></td>
          <td><span style="color:var(--muted);">${j.started}</span></td>
          <td><span style="font-family:var(--font-mono);">${j.duration}</span></td>
          <td><strong style="color:${j.findingsCount ? '#2ecc71' : 'var(--muted)'};">${j.findingsCount}</strong></td>
          <td>
            <div style="display:flex; gap:5px;">
              <button type="button" class="cw-button btn-view-job-term" data-id="${j.id}" style="height:22px; padding:2px 6px; font-size:10.5px;">Terminal</button>
              <button type="button" class="cw-button btn-retry-job" data-tool="${j.tool}" data-target="${escapeHtml(j.target)}" style="height:22px; padding:2px 6px; font-size:10.5px;">Retry</button>
            </div>
          </td>
        </tr>
      `).join('');

      jobsTableBody.querySelectorAll('.btn-view-job-term').forEach(btn => {
        btn.onclick = () => switchWorkspace('terminal');
      });
      jobsTableBody.querySelectorAll('.btn-retry-job').forEach(btn => {
        btn.onclick = () => executeTool(btn.dataset.tool, btn.dataset.target);
      });
    }

    container.querySelectorAll('.cw-filter-btn').forEach(btn => {
      btn.onclick = () => {
        container.querySelectorAll('.cw-filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentJobFilter = btn.dataset.filter;
        renderJobsTable();
      };
    });

    /* ─── Results & Findings View ────────────────────────────────────────── */
    const resultsTableBody = $('results-table-body');
    const statResTargets = $('stat-res-targets');
    const statResAccounts = $('stat-res-accounts');
    const statResDomains = $('stat-res-domains');
    const statResNetwork = $('stat-res-network');
    const resSearchInput = $('results-search-input');
    const resCatFilter = $('results-category-filter');

    function updateResultsCounters() {
      const targets = new Set(findingsList.map(f => f.target));
      statResTargets.textContent = targets.size;
      statResAccounts.textContent = findingsList.filter(f => (f.type || '').includes('Account')).length;
      statResDomains.textContent = findingsList.filter(f => (f.type || '').includes('Subdomain') || (f.type || '').includes('DNS')).length;
      statResNetwork.textContent = findingsList.filter(f => (f.type || '').includes('Profile') || (f.type || '').includes('PTR')).length;
      const countEl = $('nav-findings-count');
      if (countEl) countEl.textContent = findingsList.length;
    }

    function renderResultsTable() {
      if (!resultsTableBody) return;
      const q = (resSearchInput.value || '').toLowerCase();
      const cat = resCatFilter.value;

      const filtered = findingsList.filter(f => {
        if (cat !== 'all' && f.type !== cat) return false;
        if (q) {
          const matchTarget = (f.target || '').toLowerCase().includes(q);
          const matchService = (f.service || '').toLowerCase().includes(q);
          const matchType = (f.type || '').toLowerCase().includes(q);
          if (!matchTarget && !matchService && !matchType) return false;
        }
        return true;
      });

      if (!filtered.length) {
        resultsTableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:28px; color:var(--muted);">No structured findings found matching the filter.</td></tr>';
        return;
      }

      resultsTableBody.innerHTML = filtered.map(f => `
        <tr>
          <td><code style="color:var(--cyan);">${escapeHtml(f.target)}</code></td>
          <td><strong style="color:#fff;">${escapeHtml(f.service)}</strong></td>
          <td><span style="color:var(--muted);">${escapeHtml(f.type || 'Entity')}</span></td>
          <td><span class="job-badge completed">${escapeHtml(f.status || 'Verified')}</span></td>
          <td>
            ${f.url ? `<a href="${escapeHtml(f.url)}" target="_blank" rel="noopener" style="color:var(--cyan); text-decoration:underline;">${escapeHtml(f.url)}</a>` : '<span class="t-dim">Local Observation</span>'}
          </td>
          <td><span style="color:var(--muted); font-size:11px;">${f.discoveredAt || ''}</span></td>
        </tr>
      `).join('');
    }

    if (resSearchInput) resSearchInput.oninput = renderResultsTable;
    if (resCatFilter) resCatFilter.onchange = renderResultsTable;

    // Export Buttons
    $('btn-export-json').onclick = () => {
      const blob = new Blob([JSON.stringify(findingsList, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `chappa-osint-findings-${Date.now()}.json`;
      a.click();
    };

    $('btn-export-csv').onclick = () => {
      const headers = ['Target', 'Service', 'Type', 'Status', 'URL', 'DiscoveredAt'];
      const rows = findingsList.map(f => [
        `"${f.target}"`,
        `"${f.service}"`,
        `"${f.type}"`,
        `"${f.status}"`,
        `"${f.url || ''}"`,
        `"${f.discoveredAt || ''}"`
      ]);
      const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `chappa-osint-findings-${Date.now()}.csv`;
      a.click();
    };

    /* ─── Consolidated Relationship Network Graph ────────────────────────── */
    const graphCanvas = $('rel-graph-canvas');
    const graphContainer = $('graph-container');
    const graphNodeCountLabel = $('graph-node-count-label');
    const nodeDetailsDrawer = $('node-details-drawer');
    const nodeDetailTitle = $('node-detail-title');
    const nodeDetailType = $('node-detail-type');
    const nodeDetailContent = $('node-detail-content');
    const btnNodePivot = $('btn-node-pivot-run');
    $('btn-close-node-drawer').onclick = () => { nodeDetailsDrawer.hidden = true; };

    let graphNodes = [];
    let graphEdges = [];
    let zoomLevel = 1.0;
    let panOffset = { x: 0, y: 0 };
    let isDraggingNode = null;
    let isPanning = false;
    let startPan = { x: 0, y: 0 };
    let selectedNode = null;

    function resizeGraphCanvas() {
      if (!graphCanvas || !graphContainer) return;
      graphCanvas.width = graphContainer.clientWidth || 800;
      graphCanvas.height = graphContainer.clientHeight || 500;
      renderGraph();
    }

    window.addEventListener('resize', resizeGraphCanvas);

    function addGraphEntity(target, serviceName, type, url) {
      if (!graphNodes.some(n => n.id === target)) {
        graphNodes.push({
          id: target,
          name: target,
          type: 'Target',
          color: '#ff1f3d',
          radius: 20,
          x: (graphCanvas ? graphCanvas.width / 2 : 400) + (Math.random() * 40 - 20),
          y: (graphCanvas ? graphCanvas.height / 2 : 250) + (Math.random() * 40 - 20),
          url: ''
        });
      }

      const entityId = `${target}::${serviceName}`;
      if (!graphNodes.some(n => n.id === entityId)) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 110 + Math.random() * 90;
        const parentNode = graphNodes.find(n => n.id === target);
        const px = parentNode ? parentNode.x : 400;
        const py = parentNode ? parentNode.y : 250;

        graphNodes.push({
          id: entityId,
          name: serviceName,
          type: type || 'Discovered Entity',
          color: (type || '').includes('Account') ? '#ff8598' : ((type || '').includes('Subdomain') ? '#38c6f4' : '#2ecc71'),
          radius: 12,
          x: px + Math.cos(angle) * dist,
          y: py + Math.sin(angle) * dist,
          url: url || ''
        });

        graphEdges.push({
          from: target,
          to: entityId,
          label: type || 'Linked'
        });
      }

      graphNodeCountLabel.textContent = `${graphNodes.length} Entities`;
      renderGraph();
    }

    function renderGraph() {
      if (!graphCanvas) return;
      const ctx = graphCanvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, graphCanvas.width, graphCanvas.height);
      ctx.save();
      ctx.translate(graphCanvas.width / 2 + panOffset.x, graphCanvas.height / 2 + panOffset.y);
      ctx.scale(zoomLevel, zoomLevel);
      ctx.translate(-graphCanvas.width / 2, -graphCanvas.height / 2);

      // Draw edges
      graphEdges.forEach(edge => {
        const fromNode = graphNodes.find(n => n.id === edge.from);
        const toNode = graphNodes.find(n => n.id === edge.to);
        if (fromNode && toNode) {
          ctx.beginPath();
          ctx.moveTo(fromNode.x, fromNode.y);
          ctx.lineTo(toNode.x, toNode.y);
          ctx.strokeStyle = 'rgba(255, 31, 61, 0.35)';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          // Edge midpoint label
          const mx = (fromNode.x + toNode.x) / 2;
          const my = (fromNode.y + toNode.y) / 2;
          ctx.fillStyle = 'rgba(180, 180, 180, 0.7)';
          ctx.font = '9px monospace';
          ctx.fillText(edge.label, mx + 3, my - 3);
        }
      });

      // Draw nodes
      graphNodes.forEach(node => {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = node.color;
        ctx.shadowColor = node.color;
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = (selectedNode === node) ? '#fff' : 'rgba(0,0,0,0.8)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#fff';
        ctx.font = '10.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(node.name, node.x, node.y + node.radius + 13);
      });

      ctx.restore();
    }

    // Graph interactions (Pan, Drag, Click)
    graphCanvas.addEventListener('mousedown', (e) => {
      const rect = graphCanvas.getBoundingClientRect();
      const mouseX = (e.clientX - rect.left - (graphCanvas.width / 2 + panOffset.x)) / zoomLevel + graphCanvas.width / 2;
      const mouseY = (e.clientY - rect.top - (graphCanvas.height / 2 + panOffset.y)) / zoomLevel + graphCanvas.height / 2;

      const hit = graphNodes.find(n => {
        const dx = n.x - mouseX;
        const dy = n.y - mouseY;
        return (dx * dx + dy * dy) <= (n.radius * n.radius);
      });

      if (hit) {
        isDraggingNode = hit;
        selectedNode = hit;
        nodeDetailsDrawer.hidden = false;
        nodeDetailTitle.textContent = hit.name;
        nodeDetailType.textContent = `Type: ${hit.type}`;
        nodeDetailContent.innerHTML = hit.url ? `<a href="${escapeHtml(hit.url)}" target="_blank" rel="noopener" style="color:var(--cyan); text-decoration:underline;">${escapeHtml(hit.url)}</a>` : `Target Node: ${escapeHtml(hit.name)}`;
        btnNodePivot.onclick = () => {
          updateTarget(hit.name);
          nodeDetailsDrawer.hidden = true;
          switchWorkspace('terminal');
        };
        renderGraph();
      } else {
        isPanning = true;
        startPan = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (isDraggingNode) {
        const rect = graphCanvas.getBoundingClientRect();
        isDraggingNode.x = (e.clientX - rect.left - (graphCanvas.width / 2 + panOffset.x)) / zoomLevel + graphCanvas.width / 2;
        isDraggingNode.y = (e.clientY - rect.top - (graphCanvas.height / 2 + panOffset.y)) / zoomLevel + graphCanvas.height / 2;
        renderGraph();
      } else if (isPanning) {
        panOffset.x = e.clientX - startPan.x;
        panOffset.y = e.clientY - startPan.y;
        renderGraph();
      }
    });

    window.addEventListener('mouseup', () => {
      isDraggingNode = null;
      isPanning = false;
    });

    $('btn-graph-zoom-in').onclick = () => { zoomLevel = Math.min(2.5, zoomLevel + 0.2); renderGraph(); };
    $('btn-graph-zoom-out').onclick = () => { zoomLevel = Math.max(0.4, zoomLevel - 0.2); renderGraph(); };
    $('btn-graph-reset').onclick = () => { zoomLevel = 1.0; panOffset = { x: 0, y: 0 }; renderGraph(); };
    $('btn-graph-center').onclick = () => {
      panOffset = { x: 0, y: 0 };
      const centerNode = graphNodes.find(n => n.type === 'Target');
      if (centerNode) {
        centerNode.x = graphCanvas.width / 2;
        centerNode.y = graphCanvas.height / 2;
      }
      renderGraph();
    };

    /* ─── History & Activity Log View ────────────────────────────────────── */
    const timelineContainer = $('history-timeline-container');

    function addHistoryEntry(category, text) {
      historyList.unshift({
        category,
        text,
        time: new Date().toLocaleTimeString()
      });
      renderHistoryTimeline();
    }

    function renderHistoryTimeline() {
      if (!timelineContainer) return;
      if (!historyList.length) {
        timelineContainer.innerHTML = '<p style="color:var(--muted); font-size:12px;">No activity logged yet.</p>';
        return;
      }

      timelineContainer.innerHTML = historyList.map(item => `
        <div class="cw-timeline-item">
          <div class="cw-timeline-meta">
            <strong style="color:var(--accent);">${escapeHtml(item.category)}</strong>
            <span>${item.time}</span>
          </div>
          <div style="color:#fff;">${escapeHtml(item.text)}</div>
        </div>
      `).join('');
    }

    $('btn-clear-history').onclick = () => {
      historyList.length = 0;
      renderHistoryTimeline();
    };

    /* ─── Assimilis AI Co-pilot Chat (Focused & Clean) ────────────────────── */
    const chatMessages = $('chat-messages');
    const chatInput = $('chat-input');
    const btnChatSend = $('btn-chat-send');

    function addAssistantMessage(html) {
      const msg = document.createElement('div');
      msg.className = 'cw-chat-msg as-copilot';
      msg.innerHTML = `
        <div class="cw-msg-avatar">AI</div>
        <div class="cw-msg-bubble">${html}</div>
      `;
      chatMessages.appendChild(msg);
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function addUserMessage(text) {
      const msg = document.createElement('div');
      msg.className = 'cw-chat-msg as-user';
      msg.innerHTML = `
        <div class="cw-msg-bubble"><p>${escapeHtml(text)}</p></div>
        <div class="cw-msg-avatar">You</div>
      `;
      chatMessages.appendChild(msg);
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function addChatCompactNotification(job) {
      const notify = document.createElement('div');
      notify.className = 'chat-compact-notify';
      notify.innerHTML = `
        <div class="chat-compact-notify-head">
          <span class="chat-compact-badge">✓ COMPLETE</span>
          <span style="font-size:11px; color:var(--muted);">${job.started}</span>
        </div>
        <div>Tool <strong>${escapeHtml(job.tool)}</strong> completed for <code>${escapeHtml(job.target)}</code> (${job.findingsCount} findings).</div>
        <div class="chat-compact-notify-actions">
          <button type="button" class="btn-chat-view-results" data-id="${job.id}">View results</button>
          <button type="button" class="btn-analyze btn-chat-analyze" data-id="${job.id}">Analyze output</button>
        </div>
      `;

      notify.querySelector('.btn-chat-view-results').onclick = () => {
        switchWorkspace('results');
      };

      notify.querySelector('.btn-chat-analyze').onclick = () => {
        analyzeJobOutput(job);
      };

      chatMessages.appendChild(notify);
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function analyzeJobOutput(job) {
      let analysis = `<p><strong>Analysis of ${escapeHtml(job.tool)} on &lt;${escapeHtml(job.target)}&gt;:</strong></p>`;
      if (job.findings && job.findings.length) {
        analysis += `<p>Discovered <strong>${job.findings.length}</strong> confirmed findings:</p><ul>`;
        job.findings.slice(0, 5).forEach(f => {
          analysis += `<li><strong>${escapeHtml(f.service)}</strong>: ${escapeHtml(f.type || f.status)}</li>`;
        });
        if (job.findings.length > 5) analysis += `<li><em>...and ${job.findings.length - 5} more items in Results</em></li>`;
        analysis += '</ul>';
        analysis += `<p style="margin-top:6px; font-size:11.5px; color:var(--muted);">Pivot Suggestion: Switch to the <strong>Relationships</strong> workspace to explore correlated edges, or run <code>subfinder</code> to enumerate related domains.</p>`;
      } else {
        analysis += `<p>Scan executed cleanly but returned 0 verified external registrations or subdomains. Recommended next step: broaden search scope or test network reachability via <code>nose</code>.</p>`;
      }
      addAssistantMessage(analysis);
    }

    function handleChatSubmit() {
      const text = (chatInput.value || '').trim();
      if (!text) return;
      chatInput.value = '';
      addUserMessage(text);

      const lower = text.toLowerCase();
      setTimeout(() => {
        if (lower.includes('analyze') || lower.includes('summary') || lower.includes('findings')) {
          if (findingsList.length > 0) {
            addAssistantMessage(`<p><strong>Investigation Summary:</strong></p><p>We have processed ${statResTargets.textContent} target(s) and discovered ${findingsList.length} verified findings (${statResAccounts.textContent} accounts, ${statResDomains.textContent} subdomains). Check the <strong>Results</strong> view for the exportable table, or the <strong>Relationships</strong> view to trace pivots.</p>`);
          } else {
            addAssistantMessage(`<p>No findings recorded in the current session yet. Enter a target in the Terminal and run <strong>holehe</strong> or <strong>sherlock</strong> to begin intelligence gathering.</p>`);
          }
        } else if (lower.includes('next') || lower.includes('pivot') || lower.includes('recommend')) {
          addAssistantMessage(`<p><strong>Recommended Next Actions:</strong><br>1. If investigating an email, run <code>holehe</code> to identify linked services.<br>2. Pivot from discovered username handles into <code>sherlock</code> to expand identity reach.<br>3. Run <code>subfinder</code> on any discovered corporate domain names.</p>`);
        } else {
          addAssistantMessage(`<p>I understand. I am tracking case <strong>Investigation Alpha</strong> with active target <code>${activeTarget || 'None'}</code>. Run your preferred tool in the Terminal or dispatch a batch run, and I will assist with correlation analysis on demand.</p>`);
        }
      }, 350);
    }

    btnChatSend.onclick = handleChatSubmit;
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleChatSubmit();
    });

    /* ─── Multi-Target Batch Runner Dialog ───────────────────────────────── */
    const batchModal = $('batch-modal');
    const batchTargetsTextarea = $('batch-targets-textarea');
    const batchToolSelect = $('batch-tool-select');

    function openBatchModal() {
      if (batchModal) {
        if (typeof batchModal.showModal === 'function') batchModal.showModal();
        else batchModal.style.display = 'block';
      }
    }

    function closeBatchModal() {
      if (batchModal) {
        if (typeof batchModal.close === 'function') batchModal.close();
        else batchModal.style.display = 'none';
      }
    }

    $('btn-open-batch').onclick = openBatchModal;
    $('btn-target-batch').onclick = openBatchModal;
    $('btn-cancel-batch').onclick = closeBatchModal;

    $('btn-confirm-batch').onclick = async () => {
      const rawText = batchTargetsTextarea.value.trim();
      closeBatchModal();
      if (!rawText) return;

      const targets = rawText.split(/[\n,]+/).map(t => t.trim()).filter(Boolean);
      if (!targets.length) return;

      switchWorkspace('terminal');
      appendTerminalLine(`<span class="t-cyan">[*] Starting Batch Runner: Processing ${targets.length} targets...</span>`);

      const chosenTool = batchToolSelect.value;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        let toolToUse = chosenTool;
        if (toolToUse === 'auto') {
          if (t.includes('@')) toolToUse = 'holehe';
          else if (t.includes('.') && !t.includes('@')) toolToUse = 'subfinder';
          else toolToUse = 'sherlock';
        }

        appendTerminalLine(`<span class="t-dim">[Batch ${i + 1}/${targets.length}] Auto-routed to ${toolToUse} for: &lt;${t}&gt;</span>`);
        await executeTool(toolToUse, t);
      }

      appendTerminalLine(`<span class="t-green">[✓] Batch execution completed for all ${targets.length} targets.</span>`);
      addHistoryEntry('Batch Completed', `Processed ${targets.length} targets via batch runner`);
    };

    /* ─── Case Context Dialog ────────────────────────────────────────────── */
    const caseModal = $('new-case-dialog');
    const btnCaseDropdown = $('btn-case-dropdown');
    const caseNameText = $('case-name-text');

    btnCaseDropdown.onclick = () => {
      if (caseModal) {
        if (typeof caseModal.showModal === 'function') caseModal.showModal();
        else caseModal.style.display = 'block';
      }
    };
    $('btn-cancel-case').onclick = () => {
      if (caseModal) {
        if (typeof caseModal.close === 'function') caseModal.close();
        else caseModal.style.display = 'none';
      }
    };
    $('btn-confirm-case').onclick = () => {
      const title = $('new-case-title').value.trim();
      const initTarget = $('new-case-target').value.trim();
      if (title) caseNameText.textContent = title;
      if (initTarget) updateTarget(initTarget);
      if (caseModal) {
        if (typeof caseModal.close === 'function') caseModal.close();
        else caseModal.style.display = 'none';
      }
      addHistoryEntry('Case Changed', `Switched active case to "${title}"`);
    };

    /* ─── Popout Fullscreen Terminal Modal ───────────────────────────────── */
    const popoutModal = $('popout-terminal-modal');
    $('top-tab-popout').onclick = () => {
      if (popoutModal) {
        if (typeof popoutModal.showModal === 'function') popoutModal.showModal();
        else popoutModal.style.display = 'block';
        popoutOutput.scrollTop = popoutOutput.scrollHeight;
      }
    };
    $('btn-close-popout').onclick = () => {
      if (popoutModal) {
        if (typeof popoutModal.close === 'function') popoutModal.close();
        else popoutModal.style.display = 'none';
      }
    };

    /* ─── 22 HackingTool Categories Dataset ──────────────────────────────── */
    const HT_CATEGORIES = [
      { id: 0, icon: '🛡️', name: 'Anonymously Hiding', count: 5 },
      { id: 1, icon: '🔍', name: 'Information Gathering', count: 14 },
      { id: 2, icon: '🔑', name: 'Wordlist Generator', count: 4 },
      { id: 3, icon: '📡', name: 'Wireless Attack Tools', count: 8 },
      { id: 4, icon: '⚡', name: 'SQL Injection Tools', count: 6 },
      { id: 5, icon: '🌐', name: 'Phishing Attacks', count: 5 },
      { id: 6, icon: '💥', name: 'Web Attack Tools', count: 12 },
      { id: 7, icon: '🔨', name: 'Post exploitation', count: 7 },
      { id: 8, icon: '🔬', name: 'Forensic Tools', count: 6 },
      { id: 9, icon: '📦', name: 'Payload Creation', count: 8 },
      { id: 10, icon: ' Router', name: 'Router Exploit', count: 5 },
      { id: 11, icon: '📶', name: 'WiFi Jamming', count: 4 },
      { id: 12, icon: '🕸️', name: 'SocialMedia Bruteforce', count: 6 },
      { id: 13, icon: '📱', name: 'Android Hacking', count: 7 },
      { id: 14, icon: '🛑', name: 'DDoS Attacks Tools', count: 5 },
      { id: 15, icon: '🕷️', name: 'Web Crawling', count: 6 },
      { id: 16, icon: '🔐', name: 'Steganography Tools', count: 4 },
      { id: 17, icon: '🛠️', name: 'Reverse Engineering', count: 5 },
      { id: 18, icon: '💻', name: 'Bash Obfuscation', count: 3 },
      { id: 19, icon: '🤖', name: 'Auto Information Gathering', count: 4 },
      { id: 20, icon: '💣', name: 'Exploitation Tools', count: 8 },
      { id: 21, icon: '⚙️', name: 'Other Toolkits', count: 9 }
    ];

    function renderToolsSidebar() {
      const containerEl = $('tools-container');
      if (!containerEl) return;
      containerEl.innerHTML = HT_CATEGORIES.map(cat => `
        <div class="cw-tool-item" data-cat="${cat.id}" style="display:flex; align-items:center; justify-content:space-between; padding:9px 12px; border-bottom:1px solid var(--border-subtle); cursor:pointer;">
          <div style="display:flex; align-items:center; gap:8px;">
            <span>${cat.icon}</span>
            <span style="font-size:12px; font-weight:500; color:#fff;">[${cat.id}] ${cat.name}</span>
          </div>
          <span style="font-size:11px; color:var(--muted);">${cat.count} tools</span>
        </div>
      `).join('');

      containerEl.querySelectorAll('.cw-tool-item').forEach(el => {
        el.onclick = () => {
          const catId = parseInt(el.dataset.cat, 10);
          switchWorkspace('terminal');
          renderTuiCategory(catId);
        };
      });
    }

    function renderHackingToolTui() {
      currentTuiCategory = null;
      appendTerminalLine('<span class="t-cyan">════════════════════════════════════════════════════════════════</span>');
      appendTerminalLine('<span class="t-red">  HACKINGTOOL // ALL IN ONE TOOLKIT FOR RECON &amp; ETHICAL HACKING</span>');
      appendTerminalLine('<span class="t-cyan">════════════════════════════════════════════════════════════════</span>');
      appendTerminalLine('<span class="t-dim">Select category number or type command:</span>');

      HT_CATEGORIES.forEach(c => {
        appendTerminalLine(`  <span class="t-cyan">[${String(c.id).padStart(2, ' ')}]</span> <span class="t-white">${c.name}</span> <span class="t-dim">(${c.count} tools)</span>`);
      });

      appendTerminalLine('  <span class="t-amber">[99]</span> <span class="t-white">Switch to Bash Shell</span>');
      appendTerminalLine('<span class="t-cyan">════════════════════════════════════════════════════════════════</span>');
    }

    function renderTuiCategory(catId) {
      currentTuiCategory = catId;
      const cat = HT_CATEGORIES.find(c => c.id === catId);
      appendTerminalLine(`<span class="t-cyan">[+] Selected Category: [${catId}] ${cat ? cat.name : 'Tools'}</span>`);
      appendTerminalLine('  <span class="t-white">[1] holehe (120+ Service Email OSINT)</span>');
      appendTerminalLine('  <span class="t-white">[2] sherlock (Social Platform Hunt)</span>');
      appendTerminalLine('  <span class="t-white">[3] subfinder (Passive Subdomain Discovery)</span>');
      appendTerminalLine('  <span class="t-white">[4] httpx (HTTP Endpoint Probe)</span>');
      appendTerminalLine('  <span class="t-white">[0] Return to Main Menu</span>');
    }

    // Initial Startup
    renderToolsSidebar();
    appendTerminalLine('<span class="t-cyan">════════════════════════════════════════════════════════════════════</span>');
    appendTerminalLine('<span class="t-red">  ASSIMILIS CHAPPA // GOD’S RED EYE LIVE OSINT SUITE</span>');
    appendTerminalLine('<span class="t-cyan">════════════════════════════════════════════════════════════════════</span>');
    appendTerminalLine('<span class="t-green">[✓] Real Toolchain Engine connected: holehe, sherlock, subfinder, httpx, nose</span>');
    appendTerminalLine('<span class="t-dim">[*] Enter any target in the Target bar or CLI prompt to begin.</span>');

    if (activeTarget) {
      updateTarget(activeTarget);
    }

    return function unmount() {
      window.removeEventListener('resize', resizeGraphCanvas);
    };
  }

  window.AssimilisChappaOSINT = Object.freeze({ mount });
})();
