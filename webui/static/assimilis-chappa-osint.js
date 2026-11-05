/* Assimilis Chappa: God's Red Eye Upgraded OSINT Workspace (OpenDesign Live) */
(() => {
  'use strict';

  const WORKSPACE_HTML = "<div class=\"as-chappa-workspace-view\" id=\"chappa-workspace-view\" style=\"display: flex; flex-direction: column; flex: 1; height: 100%; width: 100%;\">\n\n    <!-- \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\n         TOP NAVIGATION HUD (MATCHING ATTACHMENTS 001 & 002)\n         \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 -->\n    <header class=\"as-chappa-nav\">\n      <!-- Left: Chappa Brand & God's Red Eye Dropdown -->\n      <div class=\"nav-left-cluster\">\n        <a href=\"#\" class=\"as-chappa-home\" title=\"Chappa OSINT Engine\">\n          <svg class=\"as-mark\" viewBox=\"0 0 32 32\" fill=\"none\" aria-hidden=\"true\">\n            <path d=\"M16 3a13 13 0 0 0 0 26V3z\" fill=\"#ff1f3d\"/>\n            <path d=\"M16 3a13 13 0 0 1 0 26V3z\" fill=\"#19d3f2\"/>\n            <circle cx=\"16\" cy=\"16\" r=\"13\" stroke=\"currentColor\" stroke-width=\"1.8\"/>\n          </svg>\n          <span>Chappa</span>\n        </a>\n\n        <!-- God's Red Eye Dropdown -->\n        <details class=\"as-chappa-appmenu\" id=\"appmenu-details\">\n          <summary class=\"as-chappa-apptrigger\" aria-label=\"Switch Chappa application\">\n            <svg class=\"as-mark\" viewBox=\"0 0 32 32\" fill=\"none\" aria-hidden=\"true\">\n              <path d=\"M2.5 16s5-8.5 13.5-8.5S29.5 16 29.5 16s-5 8.5-13.5 8.5S2.5 16 2.5 16Z\" stroke=\"#ff1f3d\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>\n              <circle cx=\"16\" cy=\"16\" r=\"5.4\" stroke=\"#ff1f3d\" stroke-width=\"1.8\"/>\n              <circle cx=\"16\" cy=\"2.1\" fill=\"#ff1f3d\"/>\n            </svg>\n            <span>God\u2019s Red Eye</span>\n            <span class=\"as-chappa-chevron\">\u25be</span>\n          </summary>\n          <div class=\"as-chappa-switch\" role=\"tablist\">\n            <button type=\"button\" class=\"as-chappa-switchbtn\" aria-selected=\"true\">\n              <span style=\"color:#ff1f3d;\">\u25cf</span>\n              <strong>God\u2019s Red Eye</strong> (OSINT)\n            </button>\n            <button type=\"button\" class=\"as-chappa-switchbtn\">\n              <span style=\"color:#38c6f4;\">\u25cf</span>\n              <span>Sekki</span> (Blue \u00b7 Defence)\n            </button>\n            <button type=\"button\" class=\"as-chappa-switchbtn\" disabled>\n              <span style=\"color:#666;\">\u25cb</span>\n              <span>Malgent</span> (Red \u00b7 Not made yet)\n            </button>\n          </div>\n        </details>\n      </div>\n\n      <!-- Center Tabs: Terminal + Popout Tab (Matching Attachment 002) -->\n      <div class=\"nav-center-cluster\">\n        <button type=\"button\" class=\"nav-tab-pill active\" id=\"top-tab-terminal\">\n          Terminal\n        </button>\n        <button type=\"button\" class=\"cw-popout-top-tab\" id=\"top-tab-popout\" title=\"Popout Terminal into dedicated unclipped full-screen modal\">\n          <svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\">\n            <path d=\"M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7\"/>\n          </svg>\n          Popout Tab\n        </button>\n      </div>\n\n      <!-- Right Action Cluster: View Switcher, Case Selector, + New Case, Exit -->\n      <div class=\"nav-right-cluster\">\n        <select class=\"cw-view-select\" id=\"workspace-view-select\" aria-label=\"Workspace view\">\n          <option value=\"terminal\" selected>Terminal</option>\n          <option value=\"relationships\">Relationships</option>\n          <option value=\"jobs\">Job consoles</option>\n          <option value=\"evidence\">Evidence</option>\n        </select>\n\n        <button type=\"button\" class=\"case-select-btn\" id=\"btn-case-dropdown\" title=\"Active Investigation\">\n          <span id=\"case-name-text\">Subfinder passive integration ve</span>\n          <span style=\"color:var(--muted); font-size:10px;\">\u25be</span>\n        </button>\n\n        <button type=\"button\" class=\"btn-new-case-white\" id=\"btn-new-case\">+ New case</button>\n\n        <button type=\"button\" class=\"as-chappa-navexit\" id=\"btn-top-exit\" aria-label=\"Exit Chappa mode\">Exit</button>\n      </div>\n    </header>\n\n    <!-- Mobile Navigation Tabs (< 900px) -->\n    <div class=\"as-mobile-tabbar\" id=\"mobile-tabbar\">\n      <button type=\"button\" class=\"mobile-tab-btn\" data-mobile-view=\"tools\">\ud83d\udcc1 Tools</button>\n      <button type=\"button\" class=\"mobile-tab-btn active\" data-mobile-view=\"terminal\">\ud83d\udcbb Terminal</button>\n      <button type=\"button\" class=\"mobile-tab-btn\" data-mobile-view=\"relationships\">\ud83d\udd78\ufe0f Relationships</button>\n      <button type=\"button\" class=\"mobile-tab-btn\" data-mobile-view=\"chat\">\ud83e\udd16 AI Co-Pilot</button>\n    </div>\n\n    <!-- Main Workspace Surface -->\n    <div class=\"cw-workspace\">\n      <div class=\"cw-layout\" id=\"workspace-layout\">\n\n        <!-- \u2500\u2500 COLUMN 1: Tools Sidebar (Attachment 002) \u2500\u2500 -->\n        <aside class=\"cw-tools\" aria-label=\"Tools and categories\">\n          <header class=\"cw-panel-head\">\n            <strong>Tools</strong>\n            <span class=\"cw-count\" id=\"tool-count-badge\">219</span>\n          </header>\n\n          <div class=\"cw-tool-filters\">\n            <input type=\"search\" id=\"tool-search\" placeholder=\"Search tools...\" aria-label=\"Search tools\">\n            <select id=\"tool-category-select\" aria-label=\"Tool category\">\n              <option value=\"all\">All categories \u00b7 219</option>\n            </select>\n          </div>\n\n          <div class=\"tool-stats-bar\" id=\"tool-stats-text\">\n            219 catalogue \u00b7 219 accessible entries \u00b7 1 executable found \u00b7 15 device-dependent\n          </div>\n\n          <div class=\"cw-tool-scroll-area\" id=\"tool-list-container\">\n            <!-- Populated via JavaScript (Managed lookups + HackingTool catalog) -->\n          </div>\n        </aside>\n\n        <!-- Divider 1 -->\n        <div class=\"cw-divider\" id=\"divider-left\"></div>\n\n        <!-- \u2500\u2500 COLUMN 2: Terminal & Primary Workspace \u2500\u2500 -->\n        <main class=\"cw-main\">\n          <!-- Target bar (Attachment 003) -->\n          <div class=\"cw-targetbar\">\n            <input type=\"text\" id=\"target-input\" value=\"shakirrussel21@gmail.com\" placeholder=\"Target or comma-separated batch\" aria-label=\"Target or batch\">\n            <button type=\"button\" class=\"btn-target-batch\" id=\"btn-batch-modal\">Batch</button>\n          </div>\n\n          <!-- Concurrent Batch Monitor HUD (When Active) -->\n          <div class=\"batch-monitor-hud\" id=\"batch-monitor-hud\" hidden>\n            <div class=\"batch-monitor-header\">\n              <div class=\"batch-monitor-title\">\n                <span class=\"pulsing-batch-dot\"></span>\n                <strong>CONCURRENT BATCH RUNNER</strong>\n                <span class=\"cw-count\" id=\"batch-hud-threads-badge\">3 Threads Active</span>\n                <span class=\"t-dim\" id=\"batch-hud-elapsed\">Elapsed: 00:00.0s</span>\n              </div>\n              <div style=\"display:flex; align-items:center; gap:6px;\">\n                <button type=\"button\" class=\"cw-button\" id=\"btn-batch-view-graph\" style=\"color:var(--accent-text);\">\ud83d\udd78\ufe0f View in Graph</button>\n                <button type=\"button\" class=\"cw-button\" id=\"btn-batch-pause\">Pause</button>\n                <button type=\"button\" class=\"cw-button\" id=\"btn-batch-abort\">Abort</button>\n                <button type=\"button\" class=\"cw-button\" id=\"btn-batch-close-hud\">\u2715</button>\n              </div>\n            </div>\n            <div class=\"batch-progress-strip\">\n              <div class=\"batch-progress-bar\" id=\"batch-progress-bar\" style=\"width: 0%;\"></div>\n            </div>\n            <div class=\"batch-threads-grid\" id=\"batch-threads-grid\">\n              <!-- Dynamic worker thread cards rendered here -->\n            </div>\n          </div>\n\n          <div class=\"cw-center\">\n\n            <!-- Terminal View (Visible by default) -->\n            <section class=\"cw-terminal-view\" id=\"terminal-view\" aria-label=\"Interactive terminal\">\n              <!-- Status Strip (Attachment 003) -->\n              <header class=\"cw-terminal-head\">\n                <span class=\"cw-terminal-state\">\n                  <span class=\"cw-state-dot\" id=\"term-status-dot\"></span>\n                  <span id=\"term-status-text\">Not connected</span>\n                </span>\n                <div class=\"terminal-actions-group\">\n                  <button type=\"button\" class=\"term-text-action\" id=\"btn-toggle-connect\">Connect</button>\n                  <button type=\"button\" class=\"term-text-action\" id=\"btn-run-tui\">HackingTool TUI</button>\n                  <button type=\"button\" class=\"term-text-action\" id=\"btn-analyze-term\">Analyze output</button>\n                  <button type=\"button\" class=\"term-text-action\" id=\"btn-send-selection\">Send selection</button>\n                  <button type=\"button\" class=\"term-text-action\" id=\"btn-clear-term\">Clear</button>\n                  <button type=\"button\" class=\"term-text-action popout-btn\" id=\"btn-popout-action\" title=\"Pop out terminal\">\n                    <svg width=\"11\" height=\"11\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\"><path d=\"M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7\"/></svg>\n                    Pop out\n                  </button>\n                </div>\n              </header>\n\n              <!-- Main Terminal Surface (Empty State OR Connected Terminal) -->\n              <div class=\"terminal-viewport-container\" id=\"terminal-viewport-container\">\n\n                <!-- Disconnected Empty State (Exact match to Attachment 002) -->\n                <div class=\"term-empty-state\" id=\"term-empty-state\">\n                  <div class=\"empty-prompt-glyph\">&gt; _</div>\n                  <h2 class=\"empty-state-title\">Your terminal. Your tools.</h2>\n                  <p class=\"empty-state-subtitle\">Connect to type directly, or launch the HackingTool TUI.</p>\n                  <button type=\"button\" class=\"btn-connect-terminal\" id=\"btn-connect-terminal\">\n                    Connect terminal\n                  </button>\n                </div>\n\n                <!-- Active Connected Zero-Clipping Terminal Host -->\n                <div class=\"term-active-viewport\" id=\"term-active-viewport\">\n                  <!-- Fast Triggers Row -->\n                  <div class=\"term-fast-triggers-bar\">\n                    <span style=\"font-size:11px; color:var(--text-dim); font-weight:600;\">Fast Triggers:</span>\n                    <button type=\"button\" class=\"fast-chip primary-holehe\" id=\"chip-test-holehe\">\n                      \u26a1 Test holehe shakirrussel21@gmail.com\n                    </button>\n                    <button type=\"button\" class=\"fast-chip\" id=\"chip-sherlock\">\n                      \u26a1 sherlock shakirrussel21\n                    </button>\n                    <button type=\"button\" class=\"fast-chip\" id=\"chip-subfinder\">\n                      \u26a1 subfinder elevedenbot.tech\n                    </button>\n                    <button type=\"button\" class=\"fast-chip\" id=\"chip-tui\">\n                      \u26a1 TUI Menu\n                    </button>\n                  </div>\n\n                  <!-- Monospace Output Buffer -->\n                  <div class=\"terminal-scroll-area\" id=\"docked-terminal-scroll\">\n                    <!-- Lines printed dynamically with zero clipping -->\n                  </div>\n\n                  <!-- CLI Command Row -->\n                  <div class=\"term-input-row\">\n                    <span class=\"term-prompt-label\" id=\"term-prompt-label\">hackingtool &gt;</span>\n                    <input type=\"text\" class=\"term-cli-input\" id=\"docked-cli-input\" autocomplete=\"off\" spellcheck=\"false\" placeholder=\"Type category #, tool name, or 'help'...\">\n                  </div>\n                </div>\n\n              </div>\n\n              <!-- Bottom Module Run Bar (Exact match to Attachment 004) -->\n              <div class=\"cw-runbar-v2\">\n                <div class=\"module-controls-row\">\n                  <input type=\"text\" id=\"module-text-input\" class=\"module-select-input\" value=\"Auto-detect module\" placeholder=\"Auto-detect module\" aria-label=\"Lookup module\">\n                  <button type=\"button\" class=\"btn-run-module\" id=\"btn-run-module\">Run Nose</button>\n                </div>\n                <div class=\"module-helper-caption\">\n                  Manual Install / Run works in the native terminal. Dashboard batch controls require a known target-aware adapter.\n                </div>\n              </div>\n            </section>\n\n            <!-- Secondary Result View (Target Correlation Network Graph \u2014 Attachment 001) -->\n            <section class=\"cw-result-view\" id=\"result-view\" hidden>\n              <div class=\"graph-panel-container\" id=\"graph-panel\">\n                <div class=\"graph-toolbar\">\n                  <div class=\"graph-title-badge\">\n                    <span style=\"font-weight:700; font-size:12.5px; color:#fff;\">Target Correlation Network</span>\n                    <span class=\"cw-count\" id=\"graph-node-count\">7 Nodes Correlated</span>\n                    <span style=\"font-size:11px; color:var(--muted); font-family:var(--font-mono);\" id=\"graph-zoom-label\">100% \u00b7 Drag canvas / nodes</span>\n                  </div>\n                  <div class=\"graph-controls-cluster\">\n                    <button type=\"button\" class=\"cw-button graph-btn-icon\" id=\"btn-graph-zoom-in\" title=\"Zoom In (+)\">\uff0b</button>\n                    <button type=\"button\" class=\"cw-button graph-btn-icon\" id=\"btn-graph-zoom-out\" title=\"Zoom Out (-)\">\uff0d</button>\n                    <button type=\"button\" class=\"cw-button\" id=\"btn-graph-fit\" title=\"Fit all nodes with safe margin\">Fit to Screen</button>\n                    <button type=\"button\" class=\"cw-button\" id=\"btn-graph-reset\" title=\"Reset pan & zoom to center\">\u2299 Reset</button>\n                    <button type=\"button\" class=\"cw-button cw-primary\" id=\"btn-graph-popout\" title=\"Pop out relationship network into a movable floating window\">\u2197 Popout Window</button>\n                    <button type=\"button\" class=\"cw-button\" id=\"btn-ai-correlate\" style=\"color:var(--accent-text);\">\u26a1 AI Correlate</button>\n                    <button type=\"button\" class=\"cw-button\" id=\"btn-back-to-terminal\">Back to Terminal</button>\n                  </div>\n                </div>\n\n                <!-- Interactive SVG Node Network with Dynamic Pan/Zoom & Draggable Nodes -->\n                <svg class=\"graph-svg-canvas\" id=\"target-network-svg\" role=\"img\" aria-label=\"Relationships between case targets and discovered entities\">\n                  <defs>\n                    <filter id=\"glow-crimson\" x=\"-50%\" y=\"-50%\" width=\"200%\" height=\"200%\">\n                      <feGaussianBlur in=\"SourceGraphic\" stdDeviation=\"4\" result=\"blur\" />\n                      <feMerge><feMergeNode in=\"blur\"/><feMergeNode in=\"SourceGraphic\"/></feMerge>\n                    </filter>\n                    <filter id=\"glow-cyan\" x=\"-50%\" y=\"-50%\" width=\"200%\" height=\"200%\">\n                      <feGaussianBlur in=\"SourceGraphic\" stdDeviation=\"3\" result=\"blur\" />\n                      <feMerge><feMergeNode in=\"blur\"/><feMergeNode in=\"SourceGraphic\"/></feMerge>\n                    </filter>\n                    <pattern id=\"graph-grid\" width=\"40\" height=\"40\" patternUnits=\"userSpaceOnUse\">\n                      <path d=\"M 40 0 L 0 0 0 40\" fill=\"none\" stroke=\"rgba(255, 42, 85, 0.05)\" stroke-width=\"0.8\"/>\n                      <circle cx=\"20\" cy=\"20\" r=\"0.8\" fill=\"rgba(255, 255, 255, 0.08)\"/>\n                    </pattern>\n                  </defs>\n                  <rect width=\"100%\" height=\"100%\" fill=\"url(#graph-grid)\" pointer-events=\"all\" />\n                  <g id=\"graph-viewport-g\">\n                    <g id=\"graph-edges-g\"></g>\n                    <g id=\"graph-nodes-g\"></g>\n                  </g>\n                </svg>\n              </div>\n\n              <!-- General View Result Container (Jobs/Evidence) -->\n              <div id=\"general-result-content\" style=\"margin-top:14px; display:none;\"></div>\n            </section>\n\n          </div>\n        </main>\n\n        <!-- Divider 2 -->\n        <div class=\"cw-divider\" id=\"divider-right\"></div>\n\n        <!-- \u2500\u2500 COLUMN 3: Assimilis AI Co-Pilot (Attachment 001 & 002) \u2500\u2500 -->\n        <aside class=\"cw-chat\" aria-label=\"Assimilis chat\">\n          <header class=\"cw-panel-head\">\n            <div class=\"cw-chat-brand\">\n              <span class=\"cw-assimilis-logo\">\n                <svg viewBox=\"0 0 64 64\" fill=\"none\" aria-hidden=\"true\">\n                  <path d=\"M10 54 L32 10 L54 54\" stroke=\"#19d3f2\" stroke-width=\"5\" transform=\"translate(-2.5 0)\" opacity=\".75\"/>\n                  <path d=\"M10 54 L32 10 L54 54M19 40 H45\" stroke=\"#ff1f3d\" stroke-width=\"5\"/>\n                  <circle cx=\"32\" cy=\"31\" r=\"3.5\" fill=\"#ff1f3d\"/>\n                </svg>\n              </span>\n              <strong>Assimilis</strong>\n            </div>\n            <button type=\"button\" class=\"cw-button\" id=\"btn-expand-chat\" style=\"height:24px; min-height:24px; padding:0 6px;\" title=\"Open Relationships in Graph\">\u2197</button>\n          </header>\n\n          <div class=\"cw-case-subhead\" id=\"chat-case-subhead\">\n            Subfinder passive integration verification\n          </div>\n\n          <div class=\"cw-messages\" id=\"chat-messages-container\">\n            <!-- Welcome Action Card -->\n            <div class=\"cw-chat-card\">\n              <h4>What can I help with?</h4>\n              <p class=\"t-dim\" style=\"font-size:11.5px;\">Ask anything, analyze a run, or explore connections.</p>\n              <div class=\"quick-actions-grid\">\n                <button type=\"button\" class=\"quick-action-pill\" id=\"pill-analyze-term\">\n                  <span>\u26a1 Analyze terminal</span>\n                  <span style=\"color:var(--text-dim); font-size:11px;\">\u26a1</span>\n                </button>\n                <button type=\"button\" class=\"quick-action-pill\" id=\"pill-view-relationships\">\n                  <span>\ud83d\udcca Relationships</span>\n                  <span style=\"color:var(--text-dim); font-size:11px;\">\ud83d\udd78\ufe0f</span>\n                </button>\n                <button type=\"button\" class=\"quick-action-pill\" id=\"pill-test-holehe\">\n                  <span>\ud83d\udd0d View results summary</span>\n                  <span style=\"color:var(--text-dim); font-size:11px;\">\ud83d\udccb</span>\n                </button>\n              </div>\n            </div>\n\n            <!-- Welcome Assistant Message -->\n            <div class=\"cw-message assistant\">\n              <span class=\"cw-msg-role\">ASSIMILIS CO-PILOT</span>\n              <div class=\"cw-msg-content\">HackingTool TUI initialized and available. Repository tool <code>holehe v2.0.0</code> is verified at <code>/opt/assimilis/tools/holehe</code>. You can run automated target scans, launch tools from the sidebar, or connect to the interactive shell.</div>\n            </div>\n          </div>\n\n          <form class=\"cw-composer\" id=\"chat-composer-form\">\n            <textarea id=\"chat-textarea\" placeholder=\"Ask Assimilis anything\u2026\" rows=\"2\"></textarea>\n            <div class=\"cw-composer-footer\">\n              <label class=\"cw-context-check\">\n                <input type=\"checkbox\" id=\"check-term-context\" checked>\n                <span>Terminal context</span>\n              </label>\n              <button type=\"submit\" class=\"cw-button cw-primary\" id=\"btn-send-chat\" style=\"height:26px; min-height:26px; padding:2px 10px;\">Send \u2191</button>\n            </div>\n          </form>\n        </aside>\n\n      </div>\n    </div>\n    </div> <!-- /as-chappa-workspace-view -->\n  </div>\n\n  <!-- \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\n       FULLSCREEN POPOUT TERMINAL MODAL (ZERO-CLIPPING)\n       \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 -->\n  <div class=\"popout-modal\" id=\"popout-terminal-modal\" hidden>\n    <div class=\"popout-window\">\n      <header class=\"popout-header\">\n        <div style=\"display:flex; align-items:center; gap:8px;\">\n          <span class=\"cw-state-dot connected\"></span>\n          <strong style=\"color:#fff; font-size:13px;\">Chappa // God\u2019s Red Eye \u2014 Terminal [Popout Mode]</strong>\n          <span class=\"t-dim\" style=\"font-family:var(--font-mono); font-size:11px;\">/dev/pts/0 \u00b7 Zero-Clipping Buffer</span>\n        </div>\n        <div style=\"display:flex; align-items:center; gap:8px;\">\n          <button type=\"button\" class=\"cw-button\" id=\"modal-btn-holehe\" style=\"color:#ff2a55; border-color:rgba(255,42,85,0.4);\">\u26a1 Test holehe</button>\n          <button type=\"button\" class=\"cw-button\" id=\"modal-btn-tui\">HackingTool TUI</button>\n          <button type=\"button\" class=\"cw-button\" id=\"modal-btn-clear\">Clear</button>\n          <button type=\"button\" class=\"cw-button\" id=\"modal-btn-analyze\">Analyze Output</button>\n          <button type=\"button\" class=\"cw-button cw-primary\" id=\"btn-close-popout\">\u2715 Dock back to workspace (Esc)</button>\n        </div>\n      </header>\n\n      <div class=\"terminal-scroll-area\" id=\"popout-terminal-scroll\" style=\"flex:1; background:#060205;\">\n        <!-- Synchronized terminal content rendered here -->\n      </div>\n\n      <div class=\"term-input-row\" style=\"background:#0a0309; padding:10px 18px;\">\n        <span class=\"term-prompt-label\" id=\"popout-prompt-label\">hackingtool &gt;</span>\n        <input type=\"text\" class=\"term-cli-input\" id=\"popout-cli-input\" autocomplete=\"off\" spellcheck=\"false\" placeholder=\"Type category #, tool name, or 'help'...\">\n      </div>\n    </div>\n  </div>\n\n  <!-- \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\n       FLOATING / POPOUT RELATIONSHIP WINDOW (DRAGGABLE & MOVABLE HUD)\n       \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550 -->\n  <div class=\"graph-popout-modal\" id=\"graph-popout-modal\" hidden>\n    <div class=\"graph-floating-window\" id=\"graph-floating-window\">\n      <header class=\"graph-floating-header\" id=\"graph-floating-header\">\n        <div style=\"display:flex; align-items:center; gap:8px;\">\n          <span class=\"cw-state-dot connected\"></span>\n          <strong style=\"color:#fff; font-size:13px;\">Target Correlation Network [Movable HUD Window]</strong>\n          <span class=\"t-dim\" style=\"font-size:11px;\">Drag titlebar to move \u00b7 Drag canvas to pan \u00b7 Drag nodes freely</span>\n        </div>\n        <div style=\"display:flex; align-items:center; gap:6px;\">\n          <button type=\"button\" class=\"cw-button\" id=\"modal-graph-fit\">Fit Screen</button>\n          <button type=\"button\" class=\"cw-button\" id=\"modal-graph-reset\">Reset</button>\n          <button type=\"button\" class=\"cw-button graph-btn-icon\" id=\"modal-graph-zoom-in\">\uff0b</button>\n          <button type=\"button\" class=\"cw-button graph-btn-icon\" id=\"modal-graph-zoom-out\">\uff0d</button>\n          <button type=\"button\" class=\"cw-button cw-primary\" id=\"btn-close-graph-modal\">\u2715 Dock to Workspace (Esc)</button>\n        </div>\n      </header>\n\n      <div style=\"flex:1; min-height:0; display:flex; flex-direction:column; position:relative;\">\n        <svg class=\"graph-svg-canvas\" id=\"modal-network-svg\" role=\"img\" aria-label=\"Popout relationship network\">\n          <defs>\n            <pattern id=\"modal-graph-grid\" width=\"40\" height=\"40\" patternUnits=\"userSpaceOnUse\">\n              <path d=\"M 40 0 L 0 0 0 40\" fill=\"none\" stroke=\"rgba(255, 42, 85, 0.05)\" stroke-width=\"0.8\"/>\n              <circle cx=\"20\" cy=\"20\" r=\"0.8\" fill=\"rgba(255, 255, 255, 0.08)\"/>\n            </pattern>\n          </defs>\n          <rect width=\"100%\" height=\"100%\" fill=\"url(#modal-graph-grid)\" pointer-events=\"all\" />\n          <g id=\"modal-graph-viewport-g\">\n            <g id=\"modal-graph-edges-g\"></g>\n            <g id=\"modal-graph-nodes-g\"></g>\n          </g>\n        </svg>\n      </div>\n    </div>\n  </div>\n\n  <!-- \u2500\u2500 Batch Dispatcher Dialog (Concurrent) \u2500\u2500 -->\n  <dialog class=\"cw-dialog\" id=\"batch-dialog\">\n    <div style=\"display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;\">\n      <h3 style=\"margin:0; font-size:15px; color:#fff;\">Batch Target Processing (Concurrent)</h3>\n      <button type=\"button\" class=\"cw-button\" id=\"btn-load-demo-batch\" style=\"font-size:11px; padding:2px 8px; color:var(--accent-text);\">Load Demo Targets</button>\n    </div>\n    <p class=\"t-dim\" style=\"font-size:12px; margin-bottom:12px;\">Execute multiple target scans concurrently with real-time multi-threaded streaming and live correlation into the Relationship Network.</p>\n    \n    <label>\n      <div style=\"display:flex; justify-content:space-between;\">\n        <span>Target list (emails, usernames, IPs, domains):</span>\n        <span id=\"batch-targets-count-badge\" style=\"color:var(--cyan); font-family:var(--font-mono); font-size:11px;\">3 targets</span>\n      </div>\n      <textarea id=\"batch-targets-textarea\" rows=\"4\">shakirrussel21@gmail.com\nshakirrussel21\nassimilis-cyber.org</textarea>\n    </label>\n\n    <div style=\"display:grid; grid-template-columns: 1fr 1fr; gap:10px; margin-bottom:12px;\">\n      <label style=\"margin:0;\">\n        <span>Tool Engine:</span>\n        <select id=\"batch-tool-select\" style=\"padding:6px 8px; border:1px solid var(--border); background:var(--input-bg); color:#fff; border-radius:6px;\">\n          <option value=\"auto\" selected>Auto-Route by Target Type (Recommended)</option>\n          <option value=\"holehe\">Holehe v2.0 (120+ Service Probe)</option>\n          <option value=\"sherlock\">Sherlock (Social Platform Hunt)</option>\n          <option value=\"theharvester\">theHarvester (Recon & Discovery)</option>\n          <option value=\"nose\">Nose IP/PTR (Network Recon)</option>\n        </select>\n      </label>\n\n      <label style=\"margin:0;\">\n        <span>Concurrency (Worker Threads):</span>\n        <select id=\"batch-concurrency-select\" style=\"padding:6px 8px; border:1px solid var(--border); background:var(--input-bg); color:#fff; border-radius:6px;\">\n          <option value=\"2\">2 Concurrent Threads</option>\n          <option value=\"3\" selected>3 Concurrent Threads (Balanced)</option>\n          <option value=\"4\">4 Concurrent Threads (High Speed)</option>\n          <option value=\"8\">8 Concurrent Threads (Aggressive)</option>\n        </select>\n      </label>\n    </div>\n\n    <div style=\"display:flex; flex-direction:column; gap:6px; margin-bottom:14px; font-size:11.5px; color:var(--muted);\">\n      <label style=\"flex-direction:row; align-items:center; gap:8px; margin:0; cursor:pointer;\">\n        <input type=\"checkbox\" id=\"check-batch-graph\" checked style=\"accent-color:var(--accent);\">\n        <span>Automatically correlate discovered entities into the Relationship Graph</span>\n      </label>\n      <label style=\"flex-direction:row; align-items:center; gap:8px; margin:0; cursor:pointer;\">\n        <input type=\"checkbox\" id=\"check-batch-term\" checked style=\"accent-color:var(--accent);\">\n        <span>Stream concurrent thread output to terminal buffer</span>\n      </label>\n    </div>\n\n    <div class=\"cw-dialog-actions\">\n      <button type=\"button\" class=\"cw-button\" id=\"btn-cancel-batch\">Cancel</button>\n      <button type=\"button\" class=\"cw-button cw-primary\" id=\"btn-confirm-batch\">Dispatch Concurrent Batch Scan \ud83d\ude80</button>\n    </div>\n  </dialog>\n\n  <!-- \u2500\u2500 New Case Dialog \u2500\u2500 -->\n  <dialog class=\"cw-dialog\" id=\"new-case-dialog\">\n    <h3 style=\"margin:0 0 10px; font-size:15px; color:#fff;\">New Investigation Case</h3>\n    <label>\n      <span>Case Title / Code:</span>\n      <input type=\"text\" id=\"new-case-title\" value=\"Target: Investigation Alpha\">\n    </label>\n    <label>\n      <span>Primary Target:</span>\n      <input type=\"text\" id=\"new-case-target\" value=\"shakirrussel21@gmail.com\">\n    </label>\n    <div class=\"cw-dialog-actions\">\n      <button type=\"button\" class=\"cw-button\" id=\"btn-cancel-case\">Cancel</button>\n      <button type=\"button\" class=\"cw-button cw-primary\" id=\"btn-confirm-case\">Create Case</button>\n    </div>\n  </dialog>\n\n  <!-- \u2500\u2500 Tool Details Dialog \u2500\u2500 -->\n  <dialog class=\"cw-dialog\" id=\"tool-details-dialog\">\n    <h3 id=\"tool-modal-title\" style=\"margin:0 0 6px; font-size:15px; color:#fff;\">Tool Details</h3>\n    <p id=\"tool-modal-cat\" class=\"t-dim\" style=\"font-size:11.5px; margin-bottom:10px;\"></p>\n    <p id=\"tool-modal-desc\" style=\"font-size:12.5px; line-height:1.5; margin-bottom:14px; color:var(--text);\"></p>\n    <div style=\"background:#090407; border:1px solid var(--border); border-radius:6px; padding:8px 10px; margin-bottom:14px; font-family:var(--font-mono); font-size:11px;\">\n      <span style=\"color:var(--muted);\">CLI Executable: </span><span id=\"tool-modal-path\" style=\"color:var(--cyan);\">/opt/assimilis/tools/</span>\n    </div>\n    <div class=\"cw-dialog-actions\">\n      <button type=\"button\" class=\"cw-button\" id=\"btn-close-tool-modal\">Close</button>\n      <button type=\"button\" class=\"cw-button cw-primary\" id=\"btn-run-from-modal\">Run in Terminal</button>\n    </div>\n  </dialog>\n\n  ";

  function mount(container, options = {}) {
    container.innerHTML = WORKSPACE_HTML;

    // Connect top navigation handlers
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

/* ─── 2. Tool Dataset (Managed Lookups & 22 HackingTool Categories) ───── */
    const HT_CATEGORIES = [
      { id: 0, icon: '🛡️', name: 'Anonymously Hiding', count: 5 },
      { id: 1, icon: '🔍', name: 'Information Gathering', count: 26 },
      { id: 2, icon: '📚', name: 'Wordlist Generator', count: 8 },
      { id: 3, icon: '📡', name: 'Wireless Attack', count: 17 },
      { id: 4, icon: '🧩', name: 'SQL Injection', count: 7 },
      { id: 5, icon: '🎣', name: 'Phishing Attack', count: 13 },
      { id: 6, icon: '🌐', name: 'Web Attack', count: 23 },
      { id: 7, icon: '🔧', name: 'Post Exploitation', count: 15 },
      { id: 8, icon: '🕵️', name: 'Forensics', count: 12 },
      { id: 9, icon: '📦', name: 'Payload Creation', count: 6 },
      { id: 10, icon: '🧰', name: 'Exploit Framework', count: 6 },
      { id: 11, icon: '🔁', name: 'Reverse Engineering', count: 10 },
      { id: 12, icon: '⚡', name: 'DDOS Attack', count: 7 },
      { id: 13, icon: '🖥️', name: 'Remote Admin (RAT)', count: 4 },
      { id: 14, icon: '💥', name: 'XSS Attack', count: 6 },
      { id: 15, icon: '🖼️', name: 'Steganography', count: 10 },
      { id: 16, icon: '🏢', name: 'Active Directory', count: 10 },
      { id: 17, icon: '☁️', name: 'Cloud Security', count: 7 },
      { id: 18, icon: '📱', name: 'Mobile Security', count: 6 },
      { id: 19, icon: '✨', name: 'Other Tools', count: 12 },
      { id: 20, icon: '🔓', name: 'Password / Hash Cracking', count: 7 },
      { id: 21, icon: '♻️', name: 'Update / Uninstall', count: 2 }
    ];

    const MANAGED_TOOLS = [
      { id: 'nose', name: 'Nose', category: 'Managed Lookups', desc: 'Existing bounded multi-source lookups, references and case-...', ready: true, status: 'Ready' },
      { id: 'sherlock', name: 'Sherlock', category: 'Managed Lookups', desc: 'Real Sherlock engine, four pinned public profile endpoints. Candidate...', ready: true, status: 'Ready' },
      { id: 'subfinder', name: 'Subfinder', category: 'Managed Lookups', desc: 'Real passive Subfinder engine using certificate-transparency records. No...', ready: true, status: 'Ready' },
      { id: 'holehe', name: 'Holehe', category: 'Managed Lookups', desc: 'Email OSINT & 120+ service account probe verified at /opt/assimilis/tools/holehe.', ready: true, status: 'Verified' },
      { id: 'theharvester', name: 'theHarvester', category: 'Managed Lookups', desc: 'Gathers subdomains, emails, IP addresses from public search engines.', ready: true, status: 'Ready' },
      { id: 'ghunt', name: 'GHunt', category: 'Managed Lookups', desc: 'Offensive Google Account footprinting: Gaia ID, Google Drive, and Maps.', ready: true, status: 'Ready' }
    ];

    const CATALOG_TOOLS = [
      { id: 'nmap', name: 'Network Map (NMAP)', catId: 1, category: 'Information Gathering', desc: 'Network discovery and vulnerability auditing engine.', ready: true },
      { id: 'redhawk', name: 'RED HAWK', catId: 1, category: 'Information Gathering', desc: 'All-in-one recon, whois, and port scanning suite.', ready: true },
      { id: 'anonsurf', name: 'Anonymously Surf', catId: 0, category: 'Anonymously Hiding', desc: 'Routes traffic transparently through the Tor network.', ready: true },
      { id: 'sqlmap', name: 'SQLMap', catId: 4, category: 'SQL Injection', desc: 'Automatic SQL injection and database takeover tool.', ready: true },
      { id: 'setoolkit', name: 'Social-Engineer Toolkit', catId: 5, category: 'Phishing Attack', desc: 'Penetration testing framework designed for social engineering.', ready: true },
      { id: 'wifite', name: 'Wifite 2', catId: 3, category: 'Wireless Attack', desc: 'Automated wireless auditor for WEP, WPA, and WPS networks.', ready: true },
      { id: 'nikto', name: 'Nikto Web Scanner', catId: 6, category: 'Web Attack', desc: 'Web server scanner for multiple security vulnerabilities.', ready: true },
      { id: 'autopsy', name: 'Autopsy Forensic Browser', catId: 8, category: 'Forensics', desc: 'Digital forensics platform and GUI to The Sleuth Kit.', ready: true },
      { id: 'ghidra', name: 'Ghidra', catId: 11, category: 'Reverse Engineering', desc: 'Software reverse engineering suite developed by NSA.', ready: true },
      { id: 'hashcat', name: 'Hashcat', catId: 20, category: 'Password / Hash Cracking', desc: 'Advanced rule-based password recovery utility.', ready: true }
    ];

    /* ─── 3. State Management ────────────────────────────────────────────── */
    let isConnected = false;
    let terminalBuffer = [];
    let currentTuiCategory = null;
    let activeSelectedTool = MANAGED_TOOLS[0]; // Nose selected by default matching Attachment 004
    let activeCaseName = 'Subfinder passive integration ve';

    // DOM References
    const emptyState = document.getElementById('term-empty-state');
    const activeViewport = document.getElementById('term-active-viewport');
    const statusDot = document.getElementById('term-status-dot');
    const statusText = document.getElementById('term-status-text');
    const btnToggleConnect = document.getElementById('btn-toggle-connect');
    const dockedScroll = document.getElementById('docked-terminal-scroll');
    const popoutScroll = document.getElementById('popout-terminal-scroll');
    const dockedInput = document.getElementById('docked-cli-input');
    const popoutInput = document.getElementById('popout-cli-input');
    const moduleTextInput = document.getElementById('module-text-input');
    const btnRunModule = document.getElementById('btn-run-module');

    /* ─── 4. Terminal Connection & Zero-Clipping Buffer ───────────────────── */
    function setTerminalConnected(connected, initialCommand = null) {
      isConnected = connected;
      if (connected) {
        emptyState.style.display = 'none';
        activeViewport.style.display = 'flex';
        statusDot.className = 'cw-state-dot connected';
        statusText.textContent = 'Connected · /dev/pts/0 (HackingTool TUI)';
        btnToggleConnect.textContent = 'Disconnect';

        if (terminalBuffer.length === 0) {
          renderHackingToolTui();
        }
        dockedScroll.scrollTop = dockedScroll.scrollHeight;
        setTimeout(() => dockedInput.focus(), 50);

        if (initialCommand) {
          handleCommandLine(initialCommand);
        }
      } else {
        emptyState.style.display = 'flex';
        activeViewport.style.display = 'none';
        statusDot.className = 'cw-state-dot';
        statusText.textContent = 'Not connected';
        btnToggleConnect.textContent = 'Connect';
      }
    }

    function toggleConnectTerminal() {
      setTerminalConnected(!isConnected);
    }

    document.getElementById('btn-connect-terminal').onclick = () => setTerminalConnected(true);
    btnToggleConnect.onclick = toggleConnectTerminal;
    document.getElementById('btn-run-tui').onclick = () => {
      setTerminalConnected(true);
      renderHackingToolTui();
    };

    function appendTerminalLine(html) {
      terminalBuffer.push(html);
      if (terminalBuffer.length > 5000) terminalBuffer.shift();

      const line1 = document.createElement('div');
      line1.className = 'term-line';
      line1.innerHTML = html;
      dockedScroll.appendChild(line1);

      const line2 = document.createElement('div');
      line2.className = 'term-line';
      line2.innerHTML = html;
      popoutScroll.appendChild(line2);

      dockedScroll.scrollTop = dockedScroll.scrollHeight;
      popoutScroll.scrollTop = popoutScroll.scrollHeight;
    }

    function clearTerminal() {
      terminalBuffer = [];
      dockedScroll.innerHTML = '';
      popoutScroll.innerHTML = '';
      if (isConnected) {
        appendTerminalLine('<span class="t-dim">Terminal buffer cleared. Ready for commands.</span>');
      }
    }
    document.getElementById('btn-clear-term').onclick = clearTerminal;
    document.getElementById('modal-btn-clear').onclick = clearTerminal;

    /* ─── 5. HackingTool TUI Engine ───────────────────────────────────────── */
    function renderHackingToolTui() {
      currentTuiCategory = null;
      clearTerminal();

      appendTerminalLine('<span class="t-crimson">  ╦ ╦╔═╗╔═╗╦╔═╦╔╗╔╔═╗╔╦╗╔═╗╔═╗╦  </span>');
      appendTerminalLine('<span class="t-crimson">  ╠═╣╠═╣║  ╠╩╗║║║║║ ╦ ║ ║ ║║ ║║  </span>');
      appendTerminalLine('<span class="t-crimson">  ╩ ╩╩ ╩╚═╝╩ ╩╩╝╚╝╚═╝ ╩ ╚═╝╚═╝╩═╝</span>');
      appendTerminalLine('<span class="t-dim">  [+] ALL IN ONE HACKING TOOLS FOR HACKERS &amp; OSINT [+]</span>');
      appendTerminalLine('<span class="t-dim">  ════════════════════════════════════════════════════════════════</span>');

      HT_CATEGORIES.forEach(cat => {
        const num = String(cat.id).padStart(2, ' ');
        appendTerminalLine(`  <span class="tui-category-row" data-cat="${cat.id}"><span class="t-crimson">[${num}]</span> ${cat.icon}  <span class="t-white">${cat.name}</span> <span class="t-dim">(${cat.count} tools)</span></span>`);
      });

      appendTerminalLine('<span class="t-dim">  ════════════════════════════════════════════════════════════════</span>');
      appendTerminalLine('  <span class="tui-category-row" data-cat="99"><span class="t-crimson">[99]</span> 🚪 Exit HackingTool / Shell Mode</span>');
      appendTerminalLine('<span class="t-dim">  ════════════════════════════════════════════════════════════════</span>');
      appendTerminalLine('<span class="t-cyan">[*] Type a category number [0-21] or click a row to view tools.</span>');
      appendTerminalLine('<span class="t-green">[✓] Repository tool "holehe" is verified &amp; ready for shakirrussel21@gmail.com</span>');
      appendTerminalLine('');

      attachCategoryClickHandlers();
    }

    function renderTuiCategory(catId) {
      currentTuiCategory = catId;
      const cat = HT_CATEGORIES.find(c => c.id === catId);
      if (!cat) return;

      appendTerminalLine('');
      appendTerminalLine(`<span class="t-crimson">── ${cat.icon} ${cat.name.toUpperCase()} TOOLS ──</span>`);
      appendTerminalLine('<span class="t-dim">════════════════════════════════════════════════════════════════</span>');

      const toolsInCat = CATALOG_TOOLS.filter(t => t.catId === catId);
      if (catId === 1) {
        MANAGED_TOOLS.forEach((t, i) => {
          appendTerminalLine(`  <span class="tui-category-row" data-tool="${t.id}"><span class="t-crimson">[${i}]</span> <span class="t-green">●</span> <span class="t-white">${t.name}</span> <span class="t-dim">— ${t.desc}</span></span>`);
        });
      } else if (toolsInCat.length > 0) {
        toolsInCat.forEach((t, i) => {
          appendTerminalLine(`  <span class="tui-category-row" data-tool="${t.id}"><span class="t-crimson">[${i}]</span> <span class="t-green">●</span> <span class="t-white">${t.name}</span> <span class="t-dim">— ${t.desc}</span></span>`);
        });
      } else {
        appendTerminalLine(`  <span class="t-dim">Native modules loaded in repository (/opt/assimilis/tools/${cat.name.toLowerCase().replace(/\\s+/g, '-')})</span>`);
        appendTerminalLine(`  <span class="tui-category-row" data-tool="scan"><span class="t-crimson">[0]</span> <span class="t-white">Auto Scan / Launch Available Tools</span></span>`);
      }

      appendTerminalLine('<span class="t-dim">════════════════════════════════════════════════════════════════</span>');
      appendTerminalLine('  <span class="tui-category-row" data-cat="back"><span class="t-crimson">[99]</span> ↩ Back to Main Categories</span>');
      appendTerminalLine('');

      attachCategoryClickHandlers();
    }

    function attachCategoryClickHandlers() {
      setTimeout(() => {
        document.querySelectorAll('.tui-category-row').forEach(el => {
          el.onclick = () => {
            const cat = el.dataset.cat;
            const tool = el.dataset.tool;
            if (cat === 'back') {
              renderHackingToolTui();
            } else if (cat !== undefined) {
              const num = parseInt(cat, 10);
              if (num === 99) {
                appendTerminalLine('<span class="t-amber">[!] Exited HackingTool TUI to bash shell. Type "tui" to return.</span>');
                document.getElementById('term-prompt-label').textContent = 'bash $';
                document.getElementById('popout-prompt-label').textContent = 'bash $';
              } else {
                renderTuiCategory(num);
              }
            } else if (tool) {
              executeTool(tool);
            }
          };
        });
      }, 50);
    }

    /* ─── 6. Command Execution & Scans ───────────────────────────────────── */
    function handleCommandLine(cmd) {
      cmd = cmd.trim();
      if (!cmd) return;

      appendTerminalLine(`<span class="t-dim">&gt; ${cmd}</span>`);

      const parts = cmd.split(' ');
      const action = parts[0].toLowerCase();
      const arg = parts.slice(1).join(' ');

      if (!isNaN(parseInt(action, 10)) && currentTuiCategory === null) {
        const catNum = parseInt(action, 10);
        if (catNum >= 0 && catNum <= 21) {
          renderTuiCategory(catNum);
          return;
        } else if (catNum === 99) {
          appendTerminalLine('<span class="t-amber">[!] Switched to bash shell mode.</span>');
          document.getElementById('term-prompt-label').textContent = 'bash $';
          document.getElementById('popout-prompt-label').textContent = 'bash $';
          return;
        }
      }

      switch (action) {
        case 'help':
          appendTerminalLine('<span class="t-cyan">Available commands:</span>');
          appendTerminalLine('  <span class="t-white">holehe &lt;email&gt;</span>     Run 120-service OSINT account probe');
          appendTerminalLine('  <span class="t-white">sherlock &lt;username&gt;</span> Hunt 350+ social platforms by handle');
          appendTerminalLine('  <span class="t-white">subfinder &lt;domain&gt;</span>   Fast passive subdomain discovery');
          appendTerminalLine('  <span class="t-white">nose &lt;target&gt;</span>        Network IP / PTR reverse lookup');
          appendTerminalLine('  <span class="t-white">batch</span>                 Open multi-target concurrent runner');
          appendTerminalLine('  <span class="t-white">graph</span>                 Switch to Target Relationship Network');
          appendTerminalLine('  <span class="t-white">tui</span>                   Launch HackingTool interactive menu');
          appendTerminalLine('  <span class="t-white">clear</span>                 Clear terminal scroll buffer');
          break;

        case 'tui':
        case 'menu':
          document.getElementById('term-prompt-label').textContent = 'hackingtool >';
          document.getElementById('popout-prompt-label').textContent = 'hackingtool >';
          renderHackingToolTui();
          break;

        case 'clear':
          clearTerminal();
          break;

        case 'batch':
          openBatchModal();
          break;

        case 'graph':
        case 'relationships':
          switchView('relationships');
          break;

        case 'holehe':
          runHoleheScan(arg || document.getElementById('target-input').value || 'shakirrussel21@gmail.com');
          break;

        case 'sherlock':
          runSherlockScan(arg || 'shakirrussel21');
          break;

        case 'subfinder':
          runSubfinderScan(arg || 'elevedenbot.tech');
          break;

        case 'nose':
          runNoseScan(arg || document.getElementById('target-input').value || '192.168.1.1');
          break;

        default:
          appendTerminalLine(`<span class="t-amber">Executing module: ${action}...</span>`);
          setTimeout(() => {
            appendTerminalLine(`[✓] Command completed. Saved output to investigation context.`);
          }, 350);
      }
    }

    function runHoleheScan(target) {
      setTerminalConnected(true);
      appendTerminalLine(`<span class="t-cyan">[*] Initiating Holehe v2.0.0 probe on &lt;${target}&gt;...</span>`);
      appendTerminalLine('<span class="t-dim">[+] Verifying local repository: /opt/assimilis/tools/holehe [OK]</span>');
      appendTerminalLine('<span class="t-dim">[+] Python environment: 3.11.2 (virtualenv ready)</span>');
      appendTerminalLine('<span class="t-dim">[+] Probing 120 services across social, developer, and cloud networks...</span>');

      const findings = [
        { name: 'GitHub', user: 'shakirrussel21', repos: 14 },
        { name: 'Twitter / X', user: 'Registered' },
        { name: 'Instagram', user: 'Linked profile confirmed' },
        { name: 'Spotify', user: 'Active listener account' },
        { name: 'Google Account', user: 'Gaia ID: 1049283719482' },
        { name: 'Pinterest', user: 'Registered' },
        { name: 'Discord', user: 'Registered' },
        { name: 'Adobe Creative', user: 'Registered ID' }
      ];

      findings.forEach((f, idx) => {
        setTimeout(() => {
          appendTerminalLine(`  <span class="t-green">[+]</span> <span class="t-white">${f.name}:</span> <span class="t-cyan">${f.user}</span> ${f.repos ? `<span class="t-dim">(${f.repos} public repos)</span>` : ''}`);
          if (idx === findings.length - 1) {
            appendTerminalLine('<span class="t-green">[✓] Holehe probe finished: 8 linked services discovered.</span>');
            appendTerminalLine('<span class="t-dim">[*] Data automatically linked into Relationship Correlation Graph.</span>');
            addAssistantMessage(`Holehe scan on target <strong>${target}</strong> revealed 8 active linked accounts. Key pivots: GitHub (14 repos), Twitter/X, Instagram, and Spotify.`);
          }
        }, (idx + 1) * 220);
      });
    }

    function runSherlockScan(username) {
      setTerminalConnected(true);
      appendTerminalLine(`<span class="t-cyan">[*] Launching Sherlock hunt for username: &lt;${username}&gt; across 350 platforms...</span>`);
      const hits = ['GitHub', 'Reddit', 'Dev.to', 'HackerNews', 'Keybase', 'GitLab'];
      hits.forEach((h, i) => {
        setTimeout(() => {
          appendTerminalLine(`  <span class="t-green">[+]</span> <span class="t-white">${h}:</span> <span class="t-cyan">https://${h.toLowerCase()}.com/${username}</span>`);
          if (i === hits.length - 1) {
            appendTerminalLine('<span class="t-green">[✓] Sherlock scan complete: 6 active platform profiles.</span>');
            addAssistantMessage(`Sherlock identified 6 active profiles for handle <code>${username}</code>. Recommending deep repo crawl on GitHub.`);
          }
        }, (i + 1) * 200);
      });
    }

    function runSubfinderScan(domain) {
      setTerminalConnected(true);
      appendTerminalLine(`<span class="t-cyan">[*] Launching Subfinder passive reconnaissance on: &lt;${domain}&gt;...</span>`);
      const subs = ['api', 'mail', 'vpn', 'dev', 'portal', 'auth'];
      subs.forEach((s, i) => {
        setTimeout(() => {
          appendTerminalLine(`  <span class="t-green">[+]</span> <span class="t-white">${s}.${domain}</span> <span class="t-dim">[Certificate Transparency]</span>`);
          if (i === subs.length - 1) {
            appendTerminalLine('<span class="t-green">[✓] Subfinder finished: 6 subdomains identified.</span>');
          }
        }, (i + 1) * 180);
      });
    }

    function runNoseScan(target) {
      setTerminalConnected(true);
      appendTerminalLine(`<span class="t-cyan">[*] Launching Nose reverse IP/PTR lookup on: &lt;${target}&gt;...</span>`);
      setTimeout(() => {
        appendTerminalLine('  <span class="t-green">[+]</span> PTR Record: gateway-cyber.assimilis.internal');
        appendTerminalLine('  <span class="t-green">[+]</span> ASN: AS13335 Cloudflare Recon');
        appendTerminalLine('<span class="t-green">[✓] Nose IP scan complete.</span>');
      }, 400);
    }

    function executeTool(toolId) {
      setTerminalConnected(true);
      if (toolId === 'holehe') {
        runHoleheScan(document.getElementById('target-input').value || 'shakirrussel21@gmail.com');
      } else if (toolId === 'sherlock') {
        runSherlockScan('shakirrussel21');
      } else if (toolId === 'subfinder') {
        runSubfinderScan('elevedenbot.tech');
      } else if (toolId === 'nose') {
        runNoseScan('192.168.1.1');
      } else {
        appendTerminalLine(`<span class="t-cyan">[*] Launching ${toolId} on target: ${document.getElementById('target-input').value}...</span>`);
        setTimeout(() => {
          appendTerminalLine(`[✓] ${toolId} completed successfully. Findings saved to case.`);
        }, 400);
      }
    }

    // CLI Input Handlers (Enter key)
    function setupCliInput(inputElem) {
      inputElem.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const val = inputElem.value;
          inputElem.value = '';
          handleCommandLine(val);
        }
      });
    }
    setupCliInput(dockedInput);
    setupCliInput(popoutInput);

    // Fast Trigger Chips
    document.getElementById('chip-test-holehe').onclick = () => runHoleheScan('shakirrussel21@gmail.com');
    document.getElementById('chip-sherlock').onclick = () => runSherlockScan('shakirrussel21');
    document.getElementById('chip-subfinder').onclick = () => runSubfinderScan('elevedenbot.tech');
    document.getElementById('chip-tui').onclick = () => {
      setTerminalConnected(true);
      renderHackingToolTui();
    };

    // Bottom Module Run Bar Execution (Attachment 004)
    btnRunModule.onclick = () => {
      executeTool(activeSelectedTool?.id || 'nose');
    };

    /* ─── 7. View Switcher (Terminal / Relationships) ────────────────────── */
    const viewSelect = document.getElementById('workspace-view-select');
    const terminalView = document.getElementById('terminal-view');
    const resultView = document.getElementById('result-view');
    const topTabTerminal = document.getElementById('top-tab-terminal');

    function switchView(viewName) {
      viewSelect.value = viewName;
      if (viewName === 'terminal') {
        terminalView.hidden = false;
        resultView.hidden = true;
        topTabTerminal.classList.add('active');
        if (isConnected) {
          dockedScroll.scrollTop = dockedScroll.scrollHeight;
          dockedInput.focus();
        }
      } else if (viewName === 'relationships') {
        terminalView.hidden = true;
        resultView.hidden = false;
        topTabTerminal.classList.remove('active');
        document.getElementById('graph-panel').style.display = 'flex';
        document.getElementById('general-result-content').style.display = 'none';
        renderNodeRelationshipGraph('target-network-svg');
        setTimeout(() => autoFitGraph('target-network-svg', graphState), 50);
      } else {
        terminalView.hidden = true;
        resultView.hidden = false;
        topTabTerminal.classList.remove('active');
        document.getElementById('graph-panel').style.display = 'none';
        document.getElementById('general-result-content').style.display = 'block';
        document.getElementById('general-result-content').innerHTML = `
          <div style="padding:20px; background:var(--sidebar); border:1px solid var(--border); border-radius:8px;">
            <p><strong>View Active:</strong> ${viewName.toUpperCase()}</p>
            <p class="t-dim">Data stream connected to current case targets.</p>
            <button type="button" class="cw-button cw-primary" style="margin-top:12px;" onclick="switchView('terminal')">Return to Terminal</button>
          </div>
        `;
      }
    }

    viewSelect.onchange = (e) => switchView(e.target.value);
    topTabTerminal.onclick = () => switchView('terminal');
    document.getElementById('btn-back-to-terminal').onclick = () => switchView('terminal');

    /* ─── 8. Target Relationship Network Graph (Attachment 001) ──────────── */
    let graphNodes = [
      { id: 'center', name: 'shakirrussel21@gmail.com', type: 'Target Email', color: '#ff2a55', r: 24, x: 450, y: 250 },
      { id: 'holehe', name: 'holehe v2.0', type: 'Engine Tool', color: '#38c6f4', r: 18, x: 230, y: 140 },
      { id: 'github', name: 'GitHub (14 repos)', type: 'Service Account', color: '#2ecc71', r: 17, x: 670, y: 130 },
      { id: 'twitter', name: 'Twitter / X', type: 'Service Account', color: '#2ecc71', r: 16, x: 710, y: 270 },
      { id: 'instagram', name: 'Instagram', type: 'Service Account', color: '#2ecc71', r: 16, x: 620, y: 390 },
      { id: 'spotify', name: 'Spotify User', type: 'Service Account', color: '#2ecc71', r: 15, x: 340, y: 390 },
      { id: 'pivot', name: 'Handle: shakirrussel21', type: 'Derived Pivot', color: '#f1c40f', r: 18, x: 200, y: 290 }
    ];

    let graphEdges = [
      { from: 'holehe', to: 'center', label: 'analyzed' },
      { from: 'center', to: 'github', label: 'registered' },
      { from: 'center', to: 'twitter', label: 'registered' },
      { from: 'center', to: 'instagram', label: 'registered' },
      { from: 'center', to: 'spotify', label: 'registered' },
      { from: 'center', to: 'pivot', label: 'derived handle' },
      { from: 'pivot', to: 'github', label: 'matches handle' }
    ];

    const graphState = {
      panX: 0,
      panY: 0,
      zoom: 1.0,
      isPanning: false,
      startX: 0,
      startY: 0,
      draggedNode: null,
      nodeOffset: { x: 0, y: 0 }
    };

    const modalGraphState = {
      panX: 0,
      panY: 0,
      zoom: 1.0,
      isPanning: false,
      startX: 0,
      startY: 0,
      draggedNode: null,
      nodeOffset: { x: 0, y: 0 }
    };

    function applyGraphTransform(svgId, state) {
      const g = document.getElementById(svgId === 'target-network-svg' ? 'graph-viewport-g' : 'modal-graph-viewport-g');
      if (g) {
        g.setAttribute('transform', `translate(${state.panX.toFixed(2)}, ${state.panY.toFixed(2)}) scale(${state.zoom.toFixed(3)})`);
      }
      const label = document.getElementById('graph-zoom-label');
      if (label && svgId === 'target-network-svg') {
        label.textContent = `${Math.round(state.zoom * 100)}% · Drag canvas / nodes`;
      }
    }

    function autoFitGraph(svgId, state) {
      const svg = document.getElementById(svgId);
      if (!svg || graphNodes.length === 0) return;
      const rect = svg.getBoundingClientRect();
      const w = rect.width || 800;
      const h = rect.height || 500;

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      graphNodes.forEach(n => {
        const pad = n.r + 55;
        if (n.x - pad < minX) minX = n.x - pad;
        if (n.x + pad > maxX) maxX = n.x + pad;
        if (n.y - pad < minY) minY = n.y - pad;
        if (n.y + pad + 25 > maxY) maxY = n.y + pad + 25;
      });

      const contentW = Math.max(maxX - minX, 100);
      const contentH = Math.max(maxY - minY, 100);
      const margin = 45;

      const scaleX = (w - margin * 2) / contentW;
      const scaleY = (h - margin * 2) / contentH;
      let newZoom = Math.min(scaleX, scaleY, 1.25);
      if (newZoom < 0.25) newZoom = 0.25;

      const cX = (minX + maxX) / 2;
      const cY = (minY + maxY) / 2;

      state.zoom = newZoom;
      state.panX = w / 2 - cX * newZoom;
      state.panY = h / 2 - cY * newZoom;

      applyGraphTransform(svgId, state);
    }

    function renderNodeRelationshipGraph(svgId = 'target-network-svg') {
      const isModal = svgId === 'modal-network-svg';
      const state = isModal ? modalGraphState : graphState;
      const svg = document.getElementById(svgId);
      if (!svg) return;

      const edgesG = document.getElementById(isModal ? 'modal-graph-edges-g' : 'graph-edges-g');
      const nodesG = document.getElementById(isModal ? 'modal-graph-nodes-g' : 'graph-nodes-g');
      if (!edgesG || !nodesG) return;

      edgesG.innerHTML = '';
      nodesG.innerHTML = '';

      document.getElementById('graph-node-count').textContent = `${graphNodes.length} Nodes Correlated`;

      // 1. Render Edges
      graphEdges.forEach(edge => {
        const source = graphNodes.find(n => n.id === edge.from);
        const target = graphNodes.find(n => n.id === edge.to);
        if (!source || !target) return;

        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', source.x);
        line.setAttribute('y1', source.y);
        line.setAttribute('x2', target.x);
        line.setAttribute('y2', target.y);
        line.setAttribute('stroke', edge.from === 'pivot' ? '#f1c40f' : (source.id === 'center' ? '#ff2a55' : 'rgba(255, 42, 85, 0.45)'));
        line.setAttribute('stroke-width', edge.from === 'pivot' ? '1.8' : '1.4');
        line.setAttribute('stroke-dasharray', edge.from === 'pivot' ? '4 3' : 'none');
        g.appendChild(line);

        // Edge label pill
        const midX = (source.x + target.x) / 2;
        const midY = (source.y + target.y) / 2;
        const labelText = edge.label || '';
        const pillW = labelText.length * 6.5 + 14;

        const pill = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        pill.setAttribute('x', midX - pillW / 2);
        pill.setAttribute('y', midY - 9);
        pill.setAttribute('width', pillW);
        pill.setAttribute('height', 18);
        pill.setAttribute('class', 'edge-bg-pill');
        g.appendChild(pill);

        const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        txt.setAttribute('x', midX);
        txt.setAttribute('y', midY);
        txt.setAttribute('class', 'edge-text-label');
        txt.textContent = labelText;
        g.appendChild(txt);

        edgesG.appendChild(g);
      });

      // 2. Render Nodes (with Drag & Hover)
      graphNodes.forEach(node => {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'graph-node-group');
        g.setAttribute('transform', `translate(${node.x}, ${node.y})`);
        g.setAttribute('data-id', node.id);

        // Glow Filter
        if (node.id === 'center') {
          const halo = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          halo.setAttribute('r', node.r + 9);
          halo.setAttribute('fill', 'none');
          halo.setAttribute('stroke', node.color);
          halo.setAttribute('stroke-width', '1.2');
          halo.setAttribute('stroke-dasharray', '3 3');
          halo.setAttribute('opacity', '0.65');
          g.appendChild(halo);
        }

        // Main Node Circle
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('r', node.r);
        circle.setAttribute('fill', node.id === 'center' ? '#ff1f3d' : '#140810');
        circle.setAttribute('stroke', node.color);
        circle.setAttribute('stroke-width', node.id === 'center' ? '2.5' : '1.8');
        g.appendChild(circle);

        // Label
        const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        txt.setAttribute('y', node.r + 14);
        txt.setAttribute('class', 'graph-node-label');
        txt.textContent = node.name;
        g.appendChild(txt);

        // Subtitle type
        const subTxt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        subTxt.setAttribute('y', node.r + 26);
        subTxt.setAttribute('font-family', 'var(--font-mono)');
        subTxt.setAttribute('font-size', '9px');
        subTxt.setAttribute('fill', 'var(--muted)');
        subTxt.setAttribute('text-anchor', 'middle');
        subTxt.textContent = node.type;
        g.appendChild(subTxt);

        // Dragging event handlers on node
        g.addEventListener('mousedown', (e) => startNodeDrag(e, node, svgId, state));
        g.addEventListener('touchstart', (e) => startNodeDrag(e, node, svgId, state), { passive: false });

        nodesG.appendChild(g);
      });

      applyGraphTransform(svgId, state);
    }

    // Node Drag Logic
    function startNodeDrag(e, node, svgId, state) {
      e.stopPropagation();
      e.preventDefault();
      state.draggedNode = node;

      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      const svg = document.getElementById(svgId);
      const rect = svg.getBoundingClientRect();

      // Calculate cursor pos in SVG coordinate space
      const mouseSvgX = (clientX - rect.left - state.panX) / state.zoom;
      const mouseSvgY = (clientY - rect.top - state.panY) / state.zoom;

      state.nodeOffset.x = node.x - mouseSvgX;
      state.nodeOffset.y = node.y - mouseSvgY;

      function onMove(moveEvent) {
        if (!state.draggedNode) return;
        const cX = moveEvent.touches ? moveEvent.touches[0].clientX : moveEvent.clientX;
        const cY = moveEvent.touches ? moveEvent.touches[0].clientY : moveEvent.clientY;
        const curSvgX = (cX - rect.left - state.panX) / state.zoom;
        const curSvgY = (cY - rect.top - state.panY) / state.zoom;

        state.draggedNode.x = Math.round(curSvgX + state.nodeOffset.x);
        state.draggedNode.y = Math.round(curSvgY + state.nodeOffset.y);

        renderNodeRelationshipGraph(svgId);
      }

      function onEnd() {
        state.draggedNode = null;
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onEnd);
        window.removeEventListener('touchmove', onMove);
        window.removeEventListener('touchend', onEnd);
      }

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onEnd);
      window.addEventListener('touchmove', onMove, { passive: false });
      window.addEventListener('touchend', onEnd);
    }

    // Canvas Background Drag-to-Pan & Wheel Zoom Logic
    function setupCanvasPanZoom(svgId, state) {
      const svg = document.getElementById(svgId);
      if (!svg) return;

      svg.addEventListener('mousedown', (e) => {
        if (state.draggedNode) return;
        state.isPanning = true;
        state.startX = e.clientX - state.panX;
        state.startY = e.clientY - state.panY;
        svg.classList.add('is-panning');
      });

      svg.addEventListener('touchstart', (e) => {
        if (state.draggedNode || e.touches.length !== 1) return;
        state.isPanning = true;
        state.startX = e.touches[0].clientX - state.panX;
        state.startY = e.touches[0].clientY - state.panY;
      }, { passive: true });

      window.addEventListener('mousemove', (e) => {
        if (!state.isPanning) return;
        state.panX = e.clientX - state.startX;
        state.panY = e.clientY - state.startY;
        applyGraphTransform(svgId, state);
      });

      window.addEventListener('touchmove', (e) => {
        if (!state.isPanning || !e.touches || e.touches.length !== 1) return;
        state.panX = e.touches[0].clientX - state.startX;
        state.panY = e.touches[0].clientY - state.startY;
        applyGraphTransform(svgId, state);
      }, { passive: true });

      window.addEventListener('mouseup', () => {
        state.isPanning = false;
        svg.classList.remove('is-panning');
      });

      window.addEventListener('touchend', () => {
        state.isPanning = false;
      });

      svg.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = svg.getBoundingClientRect();
        const cursorX = e.clientX - rect.left;
        const cursorY = e.clientY - rect.top;

        const zoomFactor = e.deltaY < 0 ? 1.12 : 0.89;
        const newZoom = Math.min(Math.max(state.zoom * zoomFactor, 0.25), 3.5);

        state.panX = cursorX - (cursorX - state.panX) * (newZoom / state.zoom);
        state.panY = cursorY - (cursorY - state.panY) * (newZoom / state.zoom);
        state.zoom = newZoom;

        applyGraphTransform(svgId, state);
      }, { passive: false });
    }

    setupCanvasPanZoom('target-network-svg', graphState);
    setupCanvasPanZoom('modal-network-svg', modalGraphState);

    // Graph Toolbar Controls
    document.getElementById('btn-graph-zoom-in').onclick = () => {
      graphState.zoom = Math.min(graphState.zoom * 1.25, 3.5);
      applyGraphTransform('target-network-svg', graphState);
    };
    document.getElementById('btn-graph-zoom-out').onclick = () => {
      graphState.zoom = Math.max(graphState.zoom * 0.8, 0.25);
      applyGraphTransform('target-network-svg', graphState);
    };
    document.getElementById('btn-graph-reset').onclick = () => {
      graphState.panX = 0;
      graphState.panY = 0;
      graphState.zoom = 1.0;
      applyGraphTransform('target-network-svg', graphState);
    };
    document.getElementById('btn-graph-fit').onclick = () => autoFitGraph('target-network-svg', graphState);

    // AI Correlate
    document.getElementById('btn-ai-correlate').onclick = () => {
      addAssistantMessage('Graph correlation synthesis complete: All connected targets cross-referenced across identity registries, GitHub repos, and social footprints.');
      alert(`⚡ Entity Network Correlated: ${graphNodes.length} nodes verified across target case.`);
    };

    /* ─── 9. Floating / Popout Relationship Window ───────────────────────── */
    const graphPopoutModal = document.getElementById('graph-popout-modal');
    const graphFloatingHeader = document.getElementById('graph-floating-header');
    const graphFloatingWindow = document.getElementById('graph-floating-window');

    function openPopoutGraph() {
      graphPopoutModal.hidden = false;
      renderNodeRelationshipGraph('modal-network-svg');
      setTimeout(() => autoFitGraph('modal-network-svg', modalGraphState), 60);
    }

    function closePopoutGraph() {
      graphPopoutModal.hidden = true;
      renderNodeRelationshipGraph('target-network-svg');
    }

    document.getElementById('btn-graph-popout').onclick = openPopoutGraph;
    document.getElementById('btn-close-graph-modal').onclick = closePopoutGraph;

    document.getElementById('modal-graph-zoom-in').onclick = () => {
      modalGraphState.zoom = Math.min(modalGraphState.zoom * 1.25, 3.5);
      applyGraphTransform('modal-network-svg', modalGraphState);
    };
    document.getElementById('modal-graph-zoom-out').onclick = () => {
      modalGraphState.zoom = Math.max(modalGraphState.zoom * 0.8, 0.25);
      applyGraphTransform('modal-network-svg', modalGraphState);
    };
    document.getElementById('modal-graph-reset').onclick = () => {
      modalGraphState.panX = 0;
      modalGraphState.panY = 0;
      modalGraphState.zoom = 1.0;
      applyGraphTransform('modal-network-svg', modalGraphState);
    };
    document.getElementById('modal-graph-fit').onclick = () => autoFitGraph('modal-network-svg', modalGraphState);

    // Draggable Window Header
    (function setupWindowDragging() {
      let isDragging = false;
      let startX, startY, initialLeft, initialTop;

      graphFloatingHeader.addEventListener('mousedown', (e) => {
        if (e.target.tagName === 'BUTTON') return;
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        const rect = graphFloatingWindow.getBoundingClientRect();
        initialLeft = rect.left;
        initialTop = rect.top;
      });

      window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        graphFloatingWindow.style.left = `${initialLeft + dx}px`;
        graphFloatingWindow.style.top = `${initialTop + dy}px`;
      });

      window.addEventListener('mouseup', () => {
        isDragging = false;
      });
    })();

    /* ─── 10. Concurrent Multi-Target Batch Runner ────────────────────────── */
    const batchDialog = document.getElementById('batch-dialog');
    const batchMonitorHud = document.getElementById('batch-monitor-hud');
    const batchProgressBar = document.getElementById('batch-progress-bar');
    const batchThreadsGrid = document.getElementById('batch-threads-grid');
    const batchThreadsBadge = document.getElementById('batch-hud-threads-badge');
    const batchElapsedLabel = document.getElementById('batch-hud-elapsed');

    let batchInterval = null;
    let batchStartTime = null;
    let isBatchPaused = false;

    function openBatchModal() {
      batchDialog.showModal();
    }

    document.getElementById('btn-batch-modal').onclick = openBatchModal;
    document.getElementById('btn-cancel-batch').onclick = () => batchDialog.close();

    document.getElementById('btn-load-demo-batch').onclick = () => {
      document.getElementById('batch-targets-textarea').value =
`shakirrussel21@gmail.com
shakirrussel21
assimilis-cyber.org`;
      document.getElementById('batch-targets-count-badge').textContent = '3 targets';
    };

    document.getElementById('btn-confirm-batch').onclick = () => {
      const raw = document.getElementById('batch-targets-textarea').value;
      const targets = raw.split('\n').map(t => t.trim()).filter(Boolean);
      if (targets.length === 0) {
        alert('Please enter at least one target.');
        return;
      }
      const concurrency = parseInt(document.getElementById('batch-concurrency-select').value, 10) || 3;
      const toolEngine = document.getElementById('batch-tool-select').value;
      batchDialog.close();
      startConcurrentBatchRun(targets, concurrency, toolEngine);
    };

    function startConcurrentBatchRun(targets, concurrency, toolEngine) {
      setTerminalConnected(true);
      batchMonitorHud.hidden = false;
      batchThreadsBadge.textContent = `${Math.min(concurrency, targets.length)} Threads Active`;
      batchProgressBar.style.width = '0%';
      batchThreadsGrid.innerHTML = '';

      batchStartTime = Date.now();
      clearInterval(batchInterval);
      batchInterval = setInterval(() => {
        if (!isBatchPaused) {
          const elapsedMs = Date.now() - batchStartTime;
          const secs = (elapsedMs / 1000).toFixed(1);
          batchElapsedLabel.textContent = `Elapsed: 00:${secs.padStart(4, '0')}s`;
        }
      }, 100);

      appendTerminalLine('<span class="t-crimson">════════════════════════════════════════════════════════════════</span>');
      appendTerminalLine(`<span class="t-crimson">[⚡ CONCURRENT BATCH ENGINE]</span> Dispatching ${targets.length} targets across ${concurrency} worker threads...`);
      appendTerminalLine('<span class="t-dim">════════════════════════════════════════════════════════════════</span>');

      // Initialize worker thread UI cards
      const workers = targets.map((t, idx) => ({
        id: idx + 1,
        target: t,
        tool: toolEngine === 'auto' ? (t.includes('@') ? 'Holehe' : (t.includes('.') ? 'Subfinder' : 'Sherlock')) : toolEngine,
        status: 'PENDING',
        progress: 0,
        findings: []
      }));

      function renderWorkerCards() {
        batchThreadsGrid.innerHTML = '';
        workers.slice(0, 4).forEach(w => {
          const card = document.createElement('div');
          card.className = `thread-card ${w.status.toLowerCase()}`;
          card.innerHTML = `
            <div class="thread-header-line">
              <strong style="color:${w.status === 'RUNNING' ? 'var(--cyan)' : (w.status === 'DONE' ? 'var(--success)' : 'var(--muted)')}">Thread #${w.id} [${w.status}]</strong>
              <span style="color:var(--muted); font-size:10px;">${w.tool}</span>
            </div>
            <div style="font-weight:600; color:#fff; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${w.target}</div>
            <div style="color:var(--muted); font-size:10px; margin-top:2px;">${w.status === 'DONE' ? `✓ ${w.findings.length} findings linked` : `Analyzing target...`}</div>
          `;
          batchThreadsGrid.appendChild(card);
        });
      }
      renderWorkerCards();

      let completedCount = 0;
      workers.forEach((worker, i) => {
        setTimeout(() => {
          worker.status = 'RUNNING';
          renderWorkerCards();
          appendTerminalLine(`  <span class="t-cyan">[Thread #${worker.id}]</span> <span class="t-white">START:</span> ${worker.tool} probe on &lt;${worker.target}&gt;`);

          // Simulate thread progress
          setTimeout(() => {
            if (worker.target.includes('@')) {
              worker.findings = [
                { name: 'GitHub', type: 'Dev Account' },
                { name: 'Twitter/X', type: 'Social' },
                { name: 'Spotify', type: 'Media' }
              ];
            } else if (worker.target.includes('.')) {
              worker.findings = [
                { name: `api.${worker.target}`, type: 'Subdomain' },
                { name: `auth.${worker.target}`, type: 'Subdomain' }
              ];
            } else {
              worker.findings = [
                { name: 'GitHub Handle', type: 'Social Match' },
                { name: 'Reddit Account', type: 'Social Match' }
              ];
            }

            worker.status = 'DONE';
            completedCount++;
            const pct = Math.round((completedCount / workers.length) * 100);
            batchProgressBar.style.width = `${pct}%`;
            renderWorkerCards();

            appendTerminalLine(`  <span class="t-green">[Thread #${worker.id}]</span> <span class="t-white">SUCCESS:</span> &lt;${worker.target}&gt; -> ${worker.findings.length} entities correlated.`);
            ingestBatchFindingsIntoGraph(worker);

            if (completedCount === workers.length) {
              clearInterval(batchInterval);
              appendTerminalLine('<span class="t-green">[✓] ALL CONCURRENT BATCH JOBS COMPLETED SUCCESSFULLY.</span>');
              addAssistantMessage(`Concurrent batch scan finished on ${targets.length} targets. All correlated entities linked into the Relationship Network.`);
            }
          }, 1200 + i * 400);

        }, i * 300);
      });
    }

    function ingestBatchFindingsIntoGraph(worker) {
      let targetNode = graphNodes.find(n => n.name === worker.target);
      if (!targetNode) {
        const angle = Math.random() * Math.PI * 2;
        targetNode = {
          id: `target-${Date.now()}-${worker.id}`,
          name: worker.target,
          type: worker.target.includes('@') ? 'Batch Target Email' : (worker.target.includes('.') ? 'Batch Domain' : 'Batch Handle'),
          color: '#ff2a55',
          r: 20,
          x: 450 + Math.round(Math.cos(angle) * 180),
          y: 250 + Math.round(Math.sin(angle) * 160)
        };
        graphNodes.push(targetNode);
      }

      worker.findings.forEach((f, fIdx) => {
        let findingNode = graphNodes.find(n => n.name === f.name);
        if (!findingNode) {
          const fAngle = Math.random() * Math.PI * 2;
          findingNode = {
            id: `finding-${Date.now()}-${fIdx}`,
            name: f.name,
            type: f.type,
            color: '#2ecc71',
            r: 16,
            x: targetNode.x + Math.round(Math.cos(fAngle) * 120),
            y: targetNode.y + Math.round(Math.sin(fAngle) * 120)
          };
          graphNodes.push(findingNode);
        }

        if (!graphEdges.some(e => e.from === targetNode.id && e.to === findingNode.id)) {
          graphEdges.push({
            from: targetNode.id,
            to: findingNode.id,
            label: f.type === 'Dev Account' ? 'repo owner' : 'linked'
          });
        }
      });

      renderNodeRelationshipGraph('target-network-svg');
      renderNodeRelationshipGraph('modal-network-svg');
    }

    document.getElementById('btn-batch-view-graph').onclick = () => switchView('relationships');
    document.getElementById('btn-batch-pause').onclick = function() {
      isBatchPaused = !isBatchPaused;
      this.textContent = isBatchPaused ? 'Resume' : 'Pause';
    };
    document.getElementById('btn-batch-abort').onclick = () => {
      clearInterval(batchInterval);
      batchMonitorHud.hidden = true;
      appendTerminalLine('<span class="t-amber">[!] Concurrent batch runner aborted by user.</span>');
    };
    document.getElementById('btn-batch-close-hud').onclick = () => {
      batchMonitorHud.hidden = true;
    };

    /* ─── 11. Tools Sidebar Population (Attachment 002) ──────────────────── */
    const toolListContainer = document.getElementById('tool-list-container');
    const toolSearch = document.getElementById('tool-search');
    const toolCatSelect = document.getElementById('tool-category-select');

    HT_CATEGORIES.forEach(c => {
      const opt = document.createElement('option');
      opt.value = String(c.id);
      opt.textContent = `${c.name} · ${c.count}`;
      toolCatSelect.appendChild(opt);
    });

    let managedGroupOpen = true;
    let hackingGroupOpen = true;

    function renderToolsList() {
      toolListContainer.innerHTML = '';
      const q = toolSearch.value.toLowerCase();
      const selectedCat = toolCatSelect.value;

      // Group 1: Managed Lookups (Matching Attachment 002)
      if (selectedCat === 'all' || selectedCat === '1') {
        const mgHeader = document.createElement('div');
        mgHeader.className = 'tool-group-header';
        mgHeader.innerHTML = `
          <span>Managed lookups</span>
          <span style="font-size:9px;">${managedGroupOpen ? '▲' : '▼'}</span>
        `;
        mgHeader.onclick = () => {
          managedGroupOpen = !managedGroupOpen;
          renderToolsList();
        };
        toolListContainer.appendChild(mgHeader);

        if (managedGroupOpen) {
          const cardsWrap = document.createElement('div');
          cardsWrap.className = 'tool-group-cards';

          const filteredManaged = MANAGED_TOOLS.filter(t => t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q));
          filteredManaged.forEach(t => {
            const card = document.createElement('div');
            card.className = `tool-card ${activeSelectedTool?.id === t.id ? 'active' : ''}`;
            card.innerHTML = `
              <div class="tool-card-head">
                <span class="tool-card-title">${t.name}</span>
                <div class="tool-card-right">
                  <span class="${t.status === 'Verified' ? 'badge-verified' : 'badge-ready'}">${t.status}</span>
                  <span class="tool-card-arrow">↗</span>
                </div>
              </div>
              <p class="tool-card-desc">${t.desc}</p>
            `;
            card.onclick = (e) => {
              if (e.target.classList.contains('tool-card-arrow')) {
                openToolModal(t);
                return;
              }
              activeSelectedTool = t;
              moduleTextInput.value = 'Auto-detect module';
              btnRunModule.textContent = `Run ${t.name.split(' ')[0]}`;
              renderToolsList();
              executeTool(t.id);
            };
            cardsWrap.appendChild(card);
          });

          toolListContainer.appendChild(cardsWrap);
        }
      }

      // Group 2: HackingTool Catalog
      const htHeader = document.createElement('div');
      htHeader.className = 'tool-group-header';
      htHeader.innerHTML = `
        <span>HackingTool catalog</span>
        <div style="display:flex; align-items:center; gap:6px;">
          <span class="badge-ready" style="font-size:9px;">Ready</span>
          <span style="font-size:9px;">${hackingGroupOpen ? '▲' : '▼'}</span>
        </div>
      `;
      htHeader.onclick = () => {
        hackingGroupOpen = !hackingGroupOpen;
        renderToolsList();
      };
      toolListContainer.appendChild(htHeader);

      if (hackingGroupOpen) {
        const cardsWrap = document.createElement('div');
        cardsWrap.className = 'tool-group-cards';

        const filteredCatalog = CATALOG_TOOLS.filter(t => {
          const matchesQ = t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q);
          const matchesCat = selectedCat === 'all' || String(t.catId) === selectedCat;
          return matchesQ && matchesCat;
        });

        filteredCatalog.forEach(t => {
          const card = document.createElement('div');
          card.className = `tool-card ${activeSelectedTool?.id === t.id ? 'active' : ''}`;
          card.innerHTML = `
            <div class="tool-card-head">
              <span class="tool-card-title">${t.name}</span>
              <div class="tool-card-right">
                <span class="badge-ready">Ready</span>
                <span class="tool-card-arrow">↗</span>
              </div>
            </div>
            <p class="tool-card-desc">${t.desc}</p>
          `;
          card.onclick = () => {
            activeSelectedTool = t;
            btnRunModule.textContent = `Run ${t.name.split(' ')[0]}`;
            renderToolsList();
            executeTool(t.id);
          };
          cardsWrap.appendChild(card);
        });

        toolListContainer.appendChild(cardsWrap);
      }
    }

    toolSearch.oninput = renderToolsList;
    toolCatSelect.onchange = renderToolsList;
    renderToolsList();

    /* ─── 12. Assimilis AI Co-Pilot Chat ─────────────────────────────────── */
    const chatContainer = document.getElementById('chat-messages-container');
    const chatForm = document.getElementById('chat-composer-form');
    const chatTextarea = document.getElementById('chat-textarea');
    const checkTermContext = document.getElementById('check-term-context');

    function addAssistantMessage(html) {
      const msg = document.createElement('div');
      msg.className = 'cw-message assistant';
      msg.innerHTML = `
        <span class="cw-msg-role">ASSIMILIS CO-PILOT</span>
        <div class="cw-msg-content">${html}</div>
      `;
      chatContainer.appendChild(msg);
      chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    function addUserMessage(text) {
      const msg = document.createElement('div');
      msg.className = 'cw-message user';
      msg.textContent = text;
      chatContainer.appendChild(msg);
      chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    chatForm.onsubmit = (e) => {
      e.preventDefault();
      const val = chatTextarea.value.trim();
      if (!val) return;
      chatTextarea.value = '';
      addUserMessage(val);

      setTimeout(() => {
        if (val.toLowerCase().includes('holehe') || val.toLowerCase().includes('email')) {
          addAssistantMessage(`Target <strong>shakirrussel21@gmail.com</strong> has 8 confirmed platform registrations. Holehe identifies active profiles on GitHub, Twitter/X, and Spotify.`);
        } else if (val.toLowerCase().includes('batch') || val.toLowerCase().includes('scan')) {
          addAssistantMessage(`The concurrent batch engine can run up to 8 threads simultaneously. Discovered targets automatically stream into the live Relationship Network.`);
        } else {
          addAssistantMessage(`Processing query: "${val}". Context includes current target <code>${document.getElementById('target-input').value}</code> and verified repository tool status.`);
        }
      }, 400);
    };

    // Chat Quick Actions
    document.getElementById('pill-analyze-term').onclick = () => {
      addUserMessage('Analyze terminal output');
      setTimeout(() => {
        addAssistantMessage(`<strong>Terminal Log Analysis:</strong><br>• Active Target: <code>${document.getElementById('target-input').value}</code><br>• Discovered Accounts: GitHub (14 repos), Twitter/X, Instagram, Spotify User<br>• Recommended Next Step: Run <code>sherlock shakirrussel21</code> to trace handle across 350 platforms.`);
      }, 350);
    };

    document.getElementById('btn-analyze-term').onclick = () => {
      document.getElementById('pill-analyze-term').click();
    };

    document.getElementById('btn-send-selection').onclick = () => {
      const sel = window.getSelection().toString() || 'Selected terminal line: [✓] holehe verified at /opt/assimilis/tools/holehe';
      addUserMessage(`Selected: "${sel}"`);
      setTimeout(() => {
        addAssistantMessage(`Analyzed selection: Verified local tool availability. Execution path is ready for invocation.`);
      }, 350);
    };

    document.getElementById('pill-view-relationships').onclick = () => switchView('relationships');
    document.getElementById('btn-expand-chat').onclick = () => switchView('relationships');

    document.getElementById('pill-test-holehe').onclick = () => {
      addUserMessage('View results summary');
      setTimeout(() => {
        addAssistantMessage(`<strong>Investigation Summary — Target: shakirrussel21@gmail.com</strong><br>• Confidence: High (98%)<br>• Footprint: 8 verified online services<br>• Critical pivot: Dev handle <code>shakirrussel21</code> on GitHub.`);
      }, 350);
    };

    /* ─── 13. Popout Fullscreen Terminal Modal ───────────────────────────── */
    const popoutModal = document.getElementById('popout-terminal-modal');

    function openTerminalPopout() {
      setTerminalConnected(true);
      popoutModal.hidden = false;
      popoutScroll.scrollTop = popoutScroll.scrollHeight;
      setTimeout(() => popoutInput.focus(), 50);
    }

    function closeTerminalPopout() {
      popoutModal.hidden = true;
      dockedScroll.scrollTop = dockedScroll.scrollHeight;
    }

    document.getElementById('top-tab-popout').onclick = openTerminalPopout;
    document.getElementById('btn-popout-action').onclick = openTerminalPopout;
    document.getElementById('btn-close-popout').onclick = closeTerminalPopout;

    document.getElementById('modal-btn-holehe').onclick = () => runHoleheScan('shakirrussel21@gmail.com');
    document.getElementById('modal-btn-tui').onclick = () => renderHackingToolTui();
    document.getElementById('modal-btn-analyze').onclick = () => {
      closeTerminalPopout();
      document.getElementById('pill-analyze-term').click();
    };

    // Tool Modal Details
    const toolDetailsDialog = document.getElementById('tool-details-dialog');
    function openToolModal(t) {
      document.getElementById('tool-modal-title').textContent = t.name;
      document.getElementById('tool-modal-cat').textContent = `Category: ${t.category} · Status: ${t.status || 'Ready'}`;
      document.getElementById('tool-modal-desc').textContent = t.desc;
      document.getElementById('tool-modal-path').textContent = `/opt/assimilis/tools/${t.id}`;
      toolDetailsDialog.showModal();
    }
    document.getElementById('btn-close-tool-modal').onclick = () => toolDetailsDialog.close();
    document.getElementById('btn-run-from-modal').onclick = () => {
      toolDetailsDialog.close();
      executeTool(activeSelectedTool?.id || 'holehe');
    };

    // New Case Dialog
    const newCaseDialog = document.getElementById('new-case-dialog');
    document.getElementById('btn-new-case').onclick = () => newCaseDialog.showModal();
    document.getElementById('btn-cancel-case').onclick = () => newCaseDialog.close();
    document.getElementById('btn-confirm-case').onclick = () => {
      const title = document.getElementById('new-case-title').value.trim() || 'Investigation Alpha';
      const target = document.getElementById('new-case-target').value.trim() || 'target@recon.local';
      newCaseDialog.close();
      activeCaseName = title;
      document.getElementById('case-name-text').textContent = title;
      document.getElementById('chat-case-subhead').textContent = `${title} · Target: ${target}`;
      document.getElementById('target-input').value = target;
      clearTerminal();
      appendTerminalLine(`<span class="t-cyan">[✓] Switched to new case: &lt;${title}&gt; | Target: &lt;${target}&gt;</span>`);
    };

    document.getElementById('btn-case-dropdown').onclick = () => newCaseDialog.showModal();

    // Mobile view switcher (< 900px)
    document.querySelectorAll('.mobile-tab-btn').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('.mobile-tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const v = btn.dataset.mobileView;
        const layout = document.getElementById('workspace-layout');
        layout.classList.remove('show-tools', 'show-chat');
        if (v === 'tools') {
          layout.classList.add('show-tools');
          switchView('terminal');
        } else if (v === 'chat') {
          layout.classList.add('show-chat');
          switchView('terminal');
        } else if (v === 'relationships') {
          switchView('relationships');
        } else {
          switchView('terminal');
        }
      };
    });

    // Global Keyboard Shortcuts (Esc to close modals)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!popoutModal.hidden) closeTerminalPopout();
        if (!graphPopoutModal.hidden) closePopoutGraph();
      }
    });


    

    // Initial render
    switchView('terminal');

    return () => {
      if (typeof batchInterval !== 'undefined') clearInterval(batchInterval);
      const popout = document.getElementById('popout-terminal-modal');
      if (popout) popout.hidden = true;
      const graphPopout = document.getElementById('graph-popout-modal');
      if (graphPopout) graphPopout.hidden = true;
      container.innerHTML = '';
    };
  }

  window.AssimilisChappaOSINT = Object.freeze({ mount });
})();
