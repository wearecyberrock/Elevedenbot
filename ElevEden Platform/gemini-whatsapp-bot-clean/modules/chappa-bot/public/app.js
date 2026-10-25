// Chappa Frontend Controller

const socket = io();
window.ChappaSocket=socket;

// State
let allTools = [];
let activeTool = null;
let activeCommand = null;
let currentRunId = null;
const completedRuns = new Map();
let rawOutputBuffer = '';
let lastRunDetails = null; // Stored for inspect / re-run context
let activeTargetPaneId = 'main'; // Target split terminal pane
let isQueueRunning = false; // Flag to append rather than clear output on queue runs

// Canonical Ubuntu GNOME Terminal ANSI & Prompt Formatter
function formatUbuntuTerminal(rawText, isRunning = false) {
  if (!rawText) {
    return isRunning ? '<span class="ubuntu-cursor"></span>' : '';
  }

  // 1. Escape HTML special characters
  let text = String(rawText)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // 2. Parse ANSI color codes into styled HTML spans (Ubuntu GNOME Terminal palette)
  const ansiColors = {
    '30': '#2e3436', '31': '#ef2929', '32': '#8ae234', '33': '#fce94f',
    '34': '#729fcf', '35': '#ad7fa8', '36': '#34e2e2', '37': '#eeeeec',
    '90': '#555753', '91': '#ef2929', '92': '#8ae234', '93': '#fce94f',
    '94': '#729fcf', '95': '#ad7fa8', '96': '#34e2e2', '97': '#ffffff'
  };
  const ansiBgColors = {
    '40': '#2e3436', '41': '#cc0000', '42': '#4e9a06', '43': '#c4a000',
    '44': '#3465a4', '45': '#75507b', '46': '#06989a', '47': '#d3d7cf'
  };

  // Convert ANSI SGR sequences
  text = text.replace(/\x1b\[([0-9;]*)m/g, (match, p1) => {
    if (!p1 || p1 === '0' || p1 === '00') {
      return '</span>'.repeat(3);
    }
    const codes = p1.split(';');
    let style = '';
    for (const code of codes) {
      const c = parseInt(code, 10);
      if (c === 0) {
        style += 'font-weight:normal;color:#ffffff;';
      } else if (c === 1) {
        style += 'font-weight:bold;';
      } else if (c === 2) {
        style += 'opacity:0.75;';
      } else if (c === 4) {
        style += 'text-decoration:underline;';
      } else if (ansiColors[code]) {
        style += `color:${ansiColors[code]};`;
      } else if (ansiBgColors[code]) {
        style += `background-color:${ansiBgColors[code]};`;
      }
    }
    return style ? `<span style="${style}">` : '';
  });

  // Strip non-color terminal escape codes
  text = text.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');

  // 3. Highlight authentic Ubuntu prompt lines:
  // e.g. "shell:~$ ..." or "code@hostname:/path$ ..."
  text = text.replace(
    /(^|\n)(code@[a-zA-Z0-9_\-\.]+):([^\$\n\r#]+)(\$|#)\s*(.*)/g,
    (match, prefix, userHost, path, promptChar, cmd) => {
      return `${prefix}<span class="ubuntu-prompt-line"><span class="ubuntu-prompt-user">${userHost}</span><span class="ubuntu-prompt-colon">:</span><span class="ubuntu-prompt-path">${path}</span><span class="ubuntu-prompt-dollar">${promptChar}</span> <span class="ubuntu-prompt-cmd">${cmd}</span></span>`;
    }
  );

  // 4. Blinking cursor when command is actively running
  if (isRunning) {
    text += '<span class="ubuntu-cursor"></span>';
  }

  return text;
}

// Socket Events
socket.on('run_started', (data) => {
  currentRunId = data.runId;
  setRunningState(true);
  outputMetaStatus.className = 'output-status running';
  outputMetaStatus.textContent = 'Running...';
  
  if (!isQueueRunning) {
    rawOutputBuffer = '';
  } else if (rawOutputBuffer) {
    rawOutputBuffer += `\n${'='.repeat(50)}\n`;
  }

  const targetPane = document.getElementById(activeTargetPaneId === 'main' ? 'main-terminal-pane' : `terminal-pane-${activeTargetPaneId.replace('pane-', '')}`);
  const targetCodeEl = targetPane ? (targetPane.querySelector('.output-content-area code') || rawTerminalCode) : rawTerminalCode;
  
  if (!isQueueRunning) {
    if (targetCodeEl) targetCodeEl.innerHTML = formatUbuntuTerminal('', true);
  }

  parsedOutputView.innerHTML = `<div class="empty-output"><i class="fa-solid fa-terminal fa-fade"></i> [Executing on the connected host] <code>${escapeHtml(data.fullCommandStr)}</code></div>`;

  // Auto switch to Raw Terminal view for raw/interactive programs so live output is visible immediately
  if (data.outputParser === 'raw' || data.toolId === 'defense_guard') {
    if (toggleRawBtn) toggleRawBtn.click();
  }
});

socket.on('run_output', (data) => {
  if (!currentRunId || data.runId === currentRunId) {
    rawOutputBuffer += data.chunk;
    if(term && activeTargetPaneId==='main')term.write(data.chunk.replace(/\r?\n/g,'\r\n'));

    // Send formatted chunk to targeted split pane or main terminal
    const targetPane = document.getElementById(activeTargetPaneId === 'main' ? 'main-terminal-pane' : `terminal-pane-${activeTargetPaneId.replace('pane-', '')}`);
    const targetCodeEl = targetPane ? (targetPane.querySelector('.output-content-area code') || rawTerminalCode) : rawTerminalCode;
    
    if (targetCodeEl) {
      targetCodeEl.innerHTML = formatUbuntuTerminal(rawOutputBuffer, true);
      const scrollable = targetPane ? (targetPane.querySelector('.output-content-area') || targetPane) : rawTerminalView;
      if (scrollable) scrollable.scrollTop = scrollable.scrollHeight;
    }

    if (rawTerminalCode && rawTerminalCode !== targetCodeEl) {
      rawTerminalCode.innerHTML = formatUbuntuTerminal(rawOutputBuffer, true);
    }
    rawTerminalView.scrollTop = rawTerminalView.scrollHeight;

    // If currently on parsed view and output is raw/streaming, display immediately with Ubuntu formatting
    if (!toggleRawBtn.classList.contains('active')) {
      parsedOutputView.innerHTML = `<pre class="terminal-container" style="padding:0"><code>${formatUbuntuTerminal(rawOutputBuffer, true)}</code></pre>`;
    }
  }
});

socket.on('run_completed', (data) => {
  completedRuns.set(data.runId,data);if(completedRuns.size>200)completedRuns.delete(completedRuns.keys().next().value);
  if (!currentRunId || data.runId === currentRunId) {
    setRunningState(false);
    lastExitCode = data.exitCode;
    if (data.exitCode === 0) {
      outputMetaStatus.className = 'output-status success';
      outputMetaStatus.textContent = `Completed (${data.durationMs}ms)`;
    } else {
      outputMetaStatus.className = 'output-status error';
      outputMetaStatus.textContent = `Exit Code: ${data.exitCode} (${data.durationMs}ms)`;
    }

    // Render completed terminal view (no blinking cursor)
    const targetPane = document.getElementById(activeTargetPaneId === 'main' ? 'main-terminal-pane' : `terminal-pane-${activeTargetPaneId.replace('pane-', '')}`);
    const targetCodeEl = targetPane ? (targetPane.querySelector('.output-content-area code') || rawTerminalCode) : rawTerminalCode;
    if (targetCodeEl) {
      targetCodeEl.innerHTML = formatUbuntuTerminal(rawOutputBuffer, false);
    }
    if (rawTerminalCode && rawTerminalCode !== targetCodeEl) {
      rawTerminalCode.innerHTML = formatUbuntuTerminal(rawOutputBuffer, false);
    }

    if (!isQueueRunning) {
      renderParsedOutput(data.stdout || rawOutputBuffer, activeCommand ? activeCommand.output_parser : 'raw');
    }
    currentRunId=null;
  }
});
const toolListEl = document.getElementById('tool-list');
const toolSearchEl = document.getElementById('tool-search');
const commandTabsEl = document.getElementById('command-tabs');
const activeCategoryEl = document.getElementById('active-category');
const activeToolTitleEl = document.getElementById('active-tool-title');
const activeDangerBadgeEl = document.getElementById('active-danger-badge');
const activeSudoBadgeEl = document.getElementById('active-sudo-badge');
const commandDescEl = document.getElementById('command-description');
const fieldsContainerEl = document.getElementById('fields-container');
const previewTextEl = document.getElementById('command-preview-text');
const copyPreviewBtn = document.getElementById('copy-preview-btn');
const runBtn = document.getElementById('run-btn');
const runBtnText = document.getElementById('run-btn-text');
const cancelBtn = document.getElementById('cancel-btn');
const outputMetaStatus = document.getElementById('output-meta-status');
const parsedOutputView = document.getElementById('parsed-output-view');
const rawTerminalView = document.getElementById('raw-terminal-view');
const rawTerminalCode = document.getElementById('raw-terminal-code');
const toggleParsedBtn = document.getElementById('toggle-parsed-view');
const toggleRawBtn = document.getElementById('toggle-raw-view');
const toggleAiBtn = document.getElementById('toggle-ai-view');
const aiReviewView = document.getElementById('ai-review-view');
const triggerAiReviewBtn = document.getElementById('trigger-ai-review-btn');
const aiReviewBody = document.getElementById('ai-review-body');
const clearOutputBtn = document.getElementById('clear-output-btn');
let lastExitCode = 0;

// Modals
const confirmModal = document.getElementById('confirm-modal');
const confirmModalTitle = document.getElementById('confirm-modal-title');
const confirmModalMsg = document.getElementById('confirm-modal-message');
const confirmCmdPreview = document.getElementById('confirm-command-preview');
const confirmPhraseWrap = document.getElementById('confirm-phrase-wrapper');
const requiredPhraseEl = document.getElementById('required-phrase');
const confirmPhraseInput = document.getElementById('confirm-phrase-input');
const modalCancelBtn = document.getElementById('modal-cancel-btn');
const modalProceedBtn = document.getElementById('modal-proceed-btn');

// Inspect & History Modals
const inspectModal = document.getElementById('inspect-modal');
const inspectBinaryEl = document.getElementById('inspect-binary');
const inspectPurposeEl = document.getElementById('inspect-purpose');
const inspectArgArrayEl = document.getElementById('inspect-arg-array');
const inspectTerminalStrEl = document.getElementById('inspect-terminal-str');
const inspectFieldValuesEl = document.getElementById('inspect-field-values');
const inspectCopyBtn = document.getElementById('inspect-copy-btn');
const inspectEditBtn = document.getElementById('inspect-edit-btn');
const inspectRerunBtn = document.getElementById('inspect-rerun-btn');
const inspectCloseBtn = document.getElementById('inspect-close-btn');

const historyModal = document.getElementById('history-modal');
const historyTableBody = document.getElementById('history-table-body');
const historyCloseBtn = document.getElementById('history-close-btn');
const viewHistoryBtn = document.getElementById('view-history-btn');
const viewAuditBtn = document.getElementById('view-audit-btn');

// Global Directory & Saved Presets Elements
const globalCwdSelect = document.getElementById('global-cwd-select');
const saveActionBtn = document.getElementById('save-action-btn');
const viewSavedBtn = document.getElementById('view-saved-btn');
const savedModal = document.getElementById('saved-modal');
const savedCloseBtn = document.getElementById('saved-close-btn');
const savedPresetsList = document.getElementById('saved-presets-list');

// File Explorer Elements
const openExplorerBtn = document.getElementById('open-explorer-btn');
const explorerModal = document.getElementById('explorer-modal');
const explorerCloseBtn = document.getElementById('explorer-close-btn');
const explorerSearch = document.getElementById('explorer-search');
const refreshTreeBtn = document.getElementById('refresh-tree-btn');
const explorerTreeWrap = document.getElementById('explorer-tree-wrap');
let cachedTreeData = [];

// Context Menu
const contextMenu = document.getElementById('context-menu');
let contextRunData = null;

// Embedded Real Ubuntu Terminal State
let term = null;
let fitAddon = null;

function initEmbeddedUbuntuTerminal() {
  if (term) return;
  const container = document.getElementById('xterm-container');
  if (!container || typeof Terminal === 'undefined') return;

  term = new Terminal({
    theme: {
      background: '#300a24', // Ubuntu Aubergine
      foreground: '#ffffff',
      cursor: '#ffffff',
      cursorAccent: '#300a24',
      selectionBackground: '#7d2d64',
      black: '#2e3436',
      red: '#ef2929',
      green: '#8ae234',
      yellow: '#fce94f',
      blue: '#729fcf',
      magenta: '#ad7fa8',
      cyan: '#34e2e2',
      white: '#eeeeec',
      brightBlack: '#555753',
      brightRed: '#ef2929',
      brightGreen: '#8ae234',
      brightYellow: '#fce94f',
      brightBlue: '#729fcf',
      brightMagenta: '#ad7fa8',
      brightCyan: '#34e2e2',
      brightWhite: '#ffffff'
    },
    fontFamily: "'Ubuntu Mono', 'DejaVu Sans Mono', Consolas, monospace",
    fontSize: 15,
    lineHeight: 1.25,
    cursorBlink: true,
    cursorStyle: 'block',
    convertEol: true,
    scrollback: 10000
  });

  if (typeof FitAddon !== 'undefined' && FitAddon.FitAddon) {
    fitAddon = new FitAddon.FitAddon();
    term.loadAddon(fitAddon);
  }

  term.open(container);

  setTimeout(() => {
    if (fitAddon && container.clientWidth > 0 && container.clientHeight > 0) {
      fitAddon.fit();
      socket.emit('pty_resize', { cols: term.cols, rows: term.rows });
    }
    if(container.getClientRects().length)term.focus();
  }, 100);

  // Send interactive typing directly to bash in WSL
  term.onData((data) => {
    socket.emit('pty_input', data);
  });

  // Handle window resizing
  window.addEventListener('resize', () => {
    if (fitAddon && container.clientWidth > 0 && container.clientHeight > 0 && !rawTerminalView.classList.contains('hidden')) {
      try {
        fitAddon.fit();
        socket.emit('pty_resize', { cols: term.cols, rows: term.rows });
      } catch (e) {}
    }
  });
}

// Receive Real Ubuntu PTY Output
socket.on('pty_output', (data) => {
  if (term) term.write(data);
});

socket.on('pty_history', (data) => {
  if (term) term.write(data);
});

// Initialization
document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  initChainBuilder();
  // The interactive terminal is an explicit advanced action. Opening Chappa
  // and editing a draft must not create or write to a shell session.
  initGodEyeViewer();
  await fetchTools();
  await refreshDirectories();
  await loadSavedActions();
});

socket.on('connect', () => {
  document.getElementById('connection-status').innerHTML = '<span class="status-dot"></span> Online';
});

socket.on('disconnect', () => {
  document.getElementById('connection-status').innerHTML = '<span class="status-dot" style="background:#ef4444"></span> Disconnected';
});

// Fetch Tools
async function fetchTools() {
  try {
    const res = await fetch('/api/tools');
    const data = await res.json();
    allTools = data.tools || [];
    renderToolList(allTools);

    if (allTools.length > 0) {
      const defaultTool = allTools.find(t => t.id === 'ls') || allTools[0];
      selectTool(defaultTool);
      setTimeout(() => {
        if (previewTextEl && previewTextEl.textContent) {
          syncCommandToUbuntuTerminal(previewTextEl.textContent.trim(), true);
        }
      }, 700);
    }
  } catch (err) {
    console.error('Failed to load tools:', err);
  }
}

// Render Tool List
function renderToolList(tools) {
  toolListEl.innerHTML = '';
  // Group by category
  const categories = {};
  tools.forEach(t => {
    const cat = t.category || 'General';
    if (!categories[cat]) categories[cat] = [];
    categories[cat].push(t);
  });

  for (const [catName, catTools] of Object.entries(categories)) {
    const groupEl = document.createElement('div');
    groupEl.className = 'tool-group';

    const groupLabel = document.createElement('div');
    groupLabel.className = 'tool-group-label';
    groupLabel.textContent = catName.toUpperCase();
    groupEl.appendChild(groupLabel);

    catTools.forEach(tool => {
      const itemEl = document.createElement('div');
      const isChain = !!tool.isCustomChain;
      itemEl.className = `tool-item ${isChain ? 'custom-chain-item' : ''} ${activeTool && activeTool.id === tool.id ? 'active' : ''}`;

      if (isChain) {
        // Restoring a saved job stages a draft; Run remains a separate action.
        itemEl.onclick = (e) => {
          if (e.target.closest('.chain-del-icon')) return;
          activeTool = tool;
          activeCommand = null;
          runBtn.disabled = true;
          renderToolList(allTools);
          const customCmdTabBtn = document.getElementById('custom-command-tab-btn');
          if (customCmdTabBtn) customCmdTabBtn.classList.remove('active');
          const stdForm = document.getElementById('standard-form-container');
          if (stdForm) stdForm.classList.remove('hidden');
          const chainBuilder = document.getElementById('chain-builder-container');
          if (chainBuilder) chainBuilder.classList.add('hidden');

          activeCategoryEl.textContent = tool.category || 'Custom';
          activeToolTitleEl.textContent = tool.name;
          activeDangerBadgeEl.className = 'danger-badge medium';
          activeDangerBadgeEl.textContent = 'chain';
          activeSudoBadgeEl.classList.add('hidden');
          commandTabsEl.innerHTML = '';
          commandDescEl.textContent = tool.description || 'Chained multi-step command sequence.';
          fieldsContainerEl.innerHTML = `<div style="grid-column:1/-1; color:#c084fc; font-size:0.85rem; padding:8px 0;"><i class="fa-solid fa-link"></i> Chained Command: <code style="color:#f1f5f9; background:#0b1120; padding:3px 8px; border-radius:4px">${escapeHtml(tool.compiledCommand)}</code></div>`;
          previewTextEl.textContent = tool.compiledCommand;
          syncCommandToUbuntuTerminal(tool.compiledCommand, true, true);
          window.ChappaUI?.draftCommand(tool.compiledCommand, { source: tool.name });
        };

        itemEl.innerHTML = `
          <div class="tool-item-icon chain-icon"><i class="fa-solid fa-link"></i></div>
          <div class="tool-item-name" title="${escapeHtml(tool.compiledCommand)}">${escapeHtml(tool.name)}</div>
          <span class="chain-badge-purple">CHAIN</span>
          <i class="fa-solid fa-trash chain-del-icon" title="Delete custom chain"></i>
        `;

        const delBtn = itemEl.querySelector('.chain-del-icon');
        if (delBtn) {
          delBtn.onclick = async (e) => {
            e.stopPropagation();
            if (confirm(`Delete custom command chain "${tool.name}"?`)) {
              await fetch(`/api/chains/${tool.chainId}`, { method: 'DELETE' });
              await fetchTools();
            }
          };
        }
      } else {
        itemEl.onclick = () => selectTool(tool);
        itemEl.innerHTML = `
          <div class="tool-item-icon"><i class="fa-solid fa-terminal"></i></div>
          <div class="tool-item-name">${escapeHtml(tool.name)}${['missing','not_configured'].includes(tool.binaryAvailability)?'<small class="cloud-tool-missing">Not available on this server</small>':''}</div>
        `;
      }
      groupEl.appendChild(itemEl);
    });

    toolListEl.appendChild(groupEl);
  }
}

// Select Tool
function selectTool(tool) {
  activeTool = tool;
  const customCmdTabBtn = document.getElementById('custom-command-tab-btn');
  if (customCmdTabBtn) customCmdTabBtn.classList.remove('active');
  const stdForm = document.getElementById('standard-form-container');
  const godeyeViewer = document.getElementById('godeye-viewer-container');
  const chainBuilder = document.getElementById('chain-builder-container');
  if (chainBuilder) chainBuilder.classList.add('hidden');

  renderToolList(allTools);

  activeCategoryEl.textContent = tool.category || 'General';
  activeToolTitleEl.textContent = tool.name;

  if (tool.id === 'gods_eye_view') {
    if (stdForm) stdForm.classList.add('hidden');
    if (godeyeViewer) godeyeViewer.classList.remove('hidden');
    syncGodEyeViewerState();
  } else {
    if (godeyeViewer) godeyeViewer.classList.add('hidden');
    if (stdForm) stdForm.classList.remove('hidden');
  }

  // Add 1-Click Launch button for web tools (God's Eye View)
  if (tool.id === 'gods_eye_view' || tool.is_web_tool || tool.web_url) {
    const launchBtn = document.createElement('button');
    launchBtn.className = 'web-tool-launch-btn';
    launchBtn.style.cssText = 'margin-left:14px; padding:6px 14px; background:linear-gradient(135deg, #00acc1, #7c4dff); color:#fff; border:none; border-radius:8px; font-weight:700; cursor:pointer; font-size:12px; box-shadow:0 2px 10px rgba(0,172,193,0.3); vertical-align:middle;';
    launchBtn.innerHTML = '🚀 Show 3D Map in New Tab ↗';
    launchBtn.title = 'Open God’s Eye View in a new tab with full GUI controls and pins';
    launchBtn.onclick = () => {
      launchBtn.disabled = true;
      launchBtn.innerText = '⏳ Opening God\'s Eye View...';
      const targetWindow = window.open ? window.open('', '_blank') : null;
      if (targetWindow) {
        try { targetWindow.opener = null; } catch (_) {}
      }
      (async () => {
        try {
          const response=await fetch('/api/godeye/boot',{method:'POST'});const data=await response.json();
          if(!response.ok||!data.running||!data.url)throw new Error(data.error||'The viewer needs a reachable server URL.');
          let targetUrl = data.url;
          const scan = window.__chappaNose?.getScan?.();
          if (scan?.id && scan?.result) {
            try {
              const fRes = await fetch('/api/chappa/fusion/' + encodeURIComponent(scan.id) + '/view');
              if (fRes.ok) {
                const fData = await fRes.json();
                if (fData.views?.[0]?.url) targetUrl = fData.views[0].url;
              }
            } catch (_) {}
          }
          if (targetWindow) targetWindow.location.href = targetUrl;
          else if (window.open) window.open(targetUrl,'_blank','noopener');
          syncGodEyeViewerState();
        }catch(e){
          if (targetWindow) targetWindow.close();
          if(window.showToast)showToast(e.message,'error');else alert(e.message);
        } finally {
          launchBtn.disabled = false;
          launchBtn.innerHTML = '🚀 Show 3D Map in New Tab ↗';
        }
      })();
    };
    activeToolTitleEl.appendChild(launchBtn);
  }

  // Danger badge
  activeDangerBadgeEl.className = `danger-badge ${tool.danger_level || 'low'}`;
  activeDangerBadgeEl.textContent = `${tool.danger_level || 'low'} danger`;

  // Sudo badge
  if (tool.requires_sudo) {
    activeSudoBadgeEl.classList.remove('hidden');
  } else {
    activeSudoBadgeEl.classList.add('hidden');
  }

  // Auto-sync directory to tool if mapping exists
  const TOOL_DIR_MAPPINGS = {
    'gods_eye_view': 'gods-eye-view',
    'osint-toolkit': 'osint-toolkit',
    'redhawk': 'RED_HAWK'
  };
  if (TOOL_DIR_MAPPINGS[tool.id] && globalCwdSelect) {
    const mappedDir = TOOL_DIR_MAPPINGS[tool.id];
    let opt = Array.from(globalCwdSelect.options).find(o => o.value === mappedDir);
    if (opt) globalCwdSelect.value = mappedDir;
  }

  // Render Tabs
  renderCommandTabs(tool);

  if (globalCwdSelect) {
    loadFolderFilesForFields(globalCwdSelect.value);
  }
}

// Render Command Tabs
function renderCommandTabs(tool) {
  commandTabsEl.innerHTML = '';
  if (!tool.commands || tool.commands.length === 0) return;

  tool.commands.forEach((cmd, idx) => {
    const tabBtn = document.createElement('button');
    tabBtn.className = `cmd-tab ${idx === 0 ? 'active' : ''}`;
    tabBtn.textContent = cmd.label;
    tabBtn.onclick = () => selectCommand(cmd, tabBtn);
    commandTabsEl.appendChild(tabBtn);
  });

  selectCommand(tool.commands[0]);
}

// Select Command
function selectCommand(cmd, tabBtnEl) {
  activeCommand = cmd;
  if (tabBtnEl) {
    document.querySelectorAll('.cmd-tab').forEach(b => b.classList.remove('active'));
    tabBtnEl.classList.add('active');
  }

  const stdForm = document.getElementById('standard-form-container');
  const godeyeViewer = document.getElementById('godeye-viewer-container');
  if (activeTool && activeTool.id === 'gods_eye_view') {
    if (cmd.id === 'boot_server') {
      const newTab = document.getElementById('godeye-newtab-btn');
      if (newTab) { newTab.click(); return; }
    }
    if (cmd.id === 'embedded_view') {
      if (stdForm) stdForm.classList.add('hidden');
      if (godeyeViewer) godeyeViewer.classList.remove('hidden');
      syncGodEyeViewerState();
      return;
    } else {
      if (godeyeViewer) godeyeViewer.classList.add('hidden');
      if (stdForm) stdForm.classList.remove('hidden');
    }
  }

  commandDescEl.textContent = (cmd.description || 'Fill in form fields to execute this command.') + (activeTool?.availability?.reason ? ' · '+activeTool.availability.reason : '');
  renderFormFields(cmd.fields || []);
  updateCommandPreview(true);
}

// Render Form Fields
function renderFormFields(fields) {
  fieldsContainerEl.innerHTML = '';

  if (fields.length === 0) {
    fieldsContainerEl.innerHTML = `<div style="grid-column: 1 / -1; color: var(--text-muted); font-size: 0.85rem; padding: 10px 0;">This command has no flags or arguments required. Click Run to execute directly.</div>`;
    return;
  }

  fields.forEach(f => {
    const group = document.createElement('div');
    group.className = 'field-group';

    const labelWrap = document.createElement('label');
    labelWrap.className = 'field-label';
    labelWrap.innerHTML = `<span>${f.label}${f.required ? '<span class="req-star">*</span>' : ''}</span>`;
    group.appendChild(labelWrap);

    let inputEl;
    if (f.type === 'select') {
      inputEl = document.createElement('select');
      inputEl.className = 'field-select';
      (f.options || []).forEach(opt => {
        const o = document.createElement('option');
        o.value = opt.value !== undefined ? opt.value : opt;
        o.textContent = opt.label !== undefined ? opt.label : opt;
        if (f.default !== undefined && o.value === f.default) {
          o.selected = true;
        }
        inputEl.appendChild(o);
      });
      if (f.default !== undefined) {
        inputEl.value = f.default;
      }
      inputEl.addEventListener('change', () => {
        validateSingleField(inputEl, f);
        updateCommandPreview();
      });
    } else {
      inputEl = document.createElement('input');
      inputEl.type = f.type === 'number' ? 'number' : 'text';
      inputEl.className = 'field-input';
      if (f.default !== undefined) inputEl.value = f.default;
      if (f.placeholder) inputEl.placeholder = f.placeholder;
    }

    inputEl.name = f.name;
    inputEl.dataset.validate = f.validate || '';
    inputEl.dataset.required = f.required ? 'true' : 'false';

    inputEl.addEventListener('input', () => {
      validateSingleField(inputEl, f);
      updateCommandPreview();
    });

    group.appendChild(inputEl);

    const errSpan = document.createElement('span');
    errSpan.className = 'field-error-msg hidden';
    errSpan.id = `err-${f.name}`;
    group.appendChild(errSpan);

    fieldsContainerEl.appendChild(group);
  });

  setTimeout(() => {
    if (globalCwdSelect) {
      loadFolderFilesForFields(globalCwdSelect.value);
    }
  }, 20);
}

// Dynamically fetch and display file pills for file_path fields based on active directory
async function loadFolderFilesForFields(dir) {
  const fileInput = fieldsContainerEl.querySelector('[name="file_path"]') || fieldsContainerEl.querySelector('[name="path"]');
  if (!fileInput) return;

  const currentFolder = dir || (globalCwdSelect ? globalCwdSelect.value : '~');
  try {
    const res = await fetch('/api/dir-files?dir=' + encodeURIComponent(currentFolder));
    const data = await res.json();
    if (!data.files) return;

    let pillsWrap = fieldsContainerEl.querySelector('.dir-file-pills');
    if (!pillsWrap) {
      pillsWrap = document.createElement('div');
      pillsWrap.className = 'dir-file-pills';
      fileInput.parentNode.appendChild(pillsWrap);
    }

    if (data.files.length === 0) {
      pillsWrap.innerHTML = `<span style="font-size:0.75rem; color:var(--text-muted)">No files found in ${escapeHtml(currentFolder)}</span>`;
      return;
    }

    pillsWrap.innerHTML = `<span style="font-size:0.75rem; color:var(--text-muted)"><i class="fa-solid fa-folder-open"></i> Files in active folder:</span>`;
    data.files.slice(0, 15).forEach(f => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'file-pill';
      btn.textContent = f;
      btn.onclick = () => {
        fileInput.value = f;
        fileInput.dispatchEvent(new Event('input', { bubbles: true }));
        updateCommandPreview(true);
      };
      pillsWrap.appendChild(btn);
    });
  } catch (err) {
    console.warn('Failed to load folder files:', err);
  }
}

// Validate Single Field
function validateSingleField(input, field) {
  const val = input.value.trim();
  const errEl = document.getElementById(`err-${field.name}`);
  let valid = true;
  let msg = '';

  if (field.required && !val) {
    valid = false;
    msg = `${field.label} is required.`;
  } else if (val && field.validate) {
    if (field.validate === 'hostname_or_ip') {
      const ok = /^[a-zA-Z0-9.-]+$/.test(val);
      if (!ok) { valid = false; msg = 'Invalid hostname or IP address.'; }
    } else if (field.validate === 'existing_path') {
      if (/[;&|`<>]/.test(val)) { valid = false; msg = 'Dangerous shell characters not allowed.'; }
    } else if (field.validate === 'integer') {
      if (isNaN(Number(val))) { valid = false; msg = 'Must be an integer.'; }
    }
  }

  if (!valid) {
    input.classList.add('invalid');
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
  } else {
    input.classList.remove('invalid');
    if (errEl) errEl.classList.add('hidden');
  }

  checkFormValidity();
  return valid;
}

function checkFormValidity() {
  const inputs = fieldsContainerEl.querySelectorAll('input, select');
  let allValid = true;

  inputs.forEach(inp => {
    if (inp.dataset.required === 'true' && !inp.value.trim()) allValid = false;
    if (inp.classList.contains('invalid')) allValid = false;
  });

  runBtn.disabled = !allValid || (activeTool && ['missing','not_configured'].includes(activeTool.binaryAvailability));
}

// Gather Current Form Values
function getFormValues() {
  const vals = {};
  const inputs = fieldsContainerEl.querySelectorAll('input, select');
  inputs.forEach(inp => {
    vals[inp.name] = inp.value;
  });
  return vals;
}

// Synchronize Selected / Staged Command with Real Ubuntu Terminal
let ptySyncTimeout = null;

function syncCommandToUbuntuTerminal(fullCmd, immediate = false, isChain = false) {
  if (!fullCmd) return;
  const cleanCmd = fullCmd.trim();
  if (!cleanCmd) return;

  // 1. Reflect immediately into bottom Ubuntu prompt input bar
  const terminalCliInput = document.getElementById('terminal-cli-input');
  if (terminalCliInput) {
    terminalCliInput.value = cleanCmd;
  }

  // 2. Reflect immediately into terminal pane header badge
  const stagedPill = document.getElementById('terminal-staged-pill');
  const stagedPillCmd = document.getElementById('terminal-staged-pill-cmd');
  const stagedLabel = document.getElementById('terminal-staged-label');
  if (stagedPill && stagedPillCmd) {
    stagedPillCmd.textContent = cleanCmd;
    stagedPillCmd.title = cleanCmd;
    if (isChain) {
      stagedPill.classList.add('is-chain');
      if (stagedLabel) stagedLabel.innerHTML = '<i class="fa-solid fa-link"></i> Chain:';
    } else {
      stagedPill.classList.remove('is-chain');
      if (stagedLabel) stagedLabel.innerHTML = '<i class="fa-solid fa-code"></i> Staged:';
    }
    stagedPill.classList.remove('hidden');
  }

  // Drafting is deliberately a pure UI action. Inserting text into a live
  // terminal would change shell state even without pressing Enter.
  if (ptySyncTimeout) {
    clearTimeout(ptySyncTimeout);
    ptySyncTimeout = null;
  }

}

// Build Preview String & Reflect to Terminal
function updateCommandPreview(immediate = false) {
  if (!activeTool || !activeCommand) return;
  const vals = getFormValues();

  const previewTokens = [];
  (activeCommand.args_template || []).forEach(token => {
    let replaced = token;
    token.replace(/\{([a-zA-Z0-9_-]+)\}/g, (match, fieldName) => {
      replaced = replaced.replace(match, vals[fieldName] !== undefined ? vals[fieldName] : `{${fieldName}}`);
    });
    previewTokens.push(replaced);
  });

  const fullStr = `${activeTool.requires_sudo ? 'sudo ' : ''}${activeTool.binary} ${previewTokens.join(' ')}`;
  previewTextEl.textContent = fullStr;

  // Immediately reflect command in Ubuntu terminal
  syncCommandToUbuntuTerminal(fullStr, immediate, false);
}

// Run Command Action
async function handleRunClick() {
  if (!activeTool || !activeCommand) return;
  const vals = getFormValues();
  const danger = activeTool.danger_level || 'low';

  // Check Danger Confirmation
  if (danger === 'medium' || danger === 'high' || activeTool.requires_sudo) {
    showDangerConfirmation(activeTool, activeCommand, vals);
    return;
  }

  await executeCommandDirect(activeTool.id, activeCommand.id, vals);
}

// Show Danger Confirmation Modal
function showDangerConfirmation(tool, cmd, fieldVals) {
  confirmModalTitle.textContent = `${tool.danger_level.toUpperCase()} Danger Confirmation`;
  confirmCmdPreview.textContent = previewTextEl.textContent;

  if (tool.danger_level === 'high') {
    confirmModalMsg.textContent = 'High danger action detected. You must type the exact command name to proceed:';
    confirmPhraseWrap.classList.remove('hidden');
    requiredPhraseEl.textContent = cmd.id;
    confirmPhraseInput.value = '';
    modalProceedBtn.disabled = true;

    confirmPhraseInput.oninput = () => {
      modalProceedBtn.disabled = (confirmPhraseInput.value.trim() !== cmd.id);
    };
  } else {
    confirmPhraseWrap.classList.add('hidden');
    modalProceedBtn.disabled = false;
    confirmModalMsg.textContent = tool.requires_sudo 
      ? 'This command executes with sudo administrative rights. Confirm execution below:'
      : 'This command operates with elevated risk. Confirm execution below:';
  }

  confirmModal.classList.remove('hidden');

  modalProceedBtn.onclick = async () => {
    confirmModal.classList.add('hidden');
    await executeCommandDirect(tool.id, cmd.id, fieldVals);
  };
}

// Direct Execution API Call
async function executeCommandDirect(toolId, commandId, fieldValues, customCwd) {
  try {
    setRunningState(true);
    const cwd = customCwd || (globalCwdSelect ? globalCwdSelect.value : '~');
    const res = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolId, commandId, fieldValues, cwd })
    });

    const data = await res.json();
    if (!res.ok) {
      alert(`Execution Error: ${data.error}`);
      setRunningState(false);
      return;
    }

    currentRunId = completedRuns.has(data.runId)?null:data.runId;
    if(!currentRunId)setRunningState(false);
    lastRunDetails = {
      tool: activeTool,
      command: activeCommand,
      fieldValues,
      cwd,
      fullCommandStr: data.fullCommandStr
    };

    // If cd tool executed, sync active working directory
    if (toolId === 'cd' && fieldValues && fieldValues.folder) {
      const folderVal = fieldValues.folder;
      if (globalCwdSelect) {
        let opt = Array.from(globalCwdSelect.options).find(o => o.value === folderVal);
        if (!opt) {
          opt = document.createElement('option');
          opt.value = folderVal;
          opt.textContent = `${folderVal} (~/${folderVal})`;
          globalCwdSelect.appendChild(opt);
        }
        globalCwdSelect.value = folderVal;
      }
    } else if (toolId === 'clear') {
      clearOutputBtn.click();
    }

    // Smoothly scroll output viewer into view so it is never clipped
    const outPanel = document.getElementById('output-panel');
    if (outPanel) {
      outPanel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth', block: 'nearest' });
    }

    return data;
  } catch (err) {
    console.error('Run failed:', err);
    setRunningState(false);
    return null;
  }
}

// Set Running UI State
function setRunningState(running) {
  if (running) {
    runBtn.disabled = true;
    runBtnText.textContent = 'Running...';
    cancelBtn.classList.remove('hidden');
  } else {
    runBtn.disabled = false;
    checkFormValidity();
    runBtnText.textContent = 'Run Command';
    cancelBtn.classList.add('hidden');
  }
}

// Cancel Running Process
cancelBtn.addEventListener('click', async () => {
  if (!currentRunId) return;
  await fetch('/api/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ runId: currentRunId })
  });
});

// Output Parsers
function renderParsedOutput(rawText, parserType) {
  if (!rawText || !rawText.trim()) {
    parsedOutputView.innerHTML = `<div class="empty-output">Command finished with no stdout output.</div>`;
    return;
  }

  if (parserType === 'table') {
    renderTableOutput(rawText);
  } else if (parserType === 'json') {
    renderJsonOutput(rawText);
  } else {
    // Default to raw presentation
    parsedOutputView.innerHTML = `<pre class="terminal-container" style="padding:0"><code>${escapeHtml(rawText)}</code></pre>`;
  }
}

function renderTableOutput(rawText) {
  const lines = rawText.trim().split('\n');
  if (lines.length < 1) return;

  const headerLine = lines[0].trim();
  const headers = headerLine.split(/\s{2,}|\t/).filter(Boolean);

  let html = `<table class="data-table"><thead><tr>`;
  headers.forEach(h => html += `<th>${escapeHtml(h)}</th>`);
  html += `</tr></thead><tbody>`;

  for (let i = 1; i < lines.length; i++) {
    const row = lines[i].trim();
    if (!row) continue;
    const cols = row.split(/\s{2,}|\t/).filter(Boolean);
    html += `<tr>`;
    cols.forEach(c => html += `<td>${escapeHtml(c)}</td>`);
    html += `</tr>`;
  }

  html += `</tbody></table>`;
  parsedOutputView.innerHTML = html;
}

function renderJsonOutput(rawText) {
  try {
    const json = JSON.parse(rawText);
    parsedOutputView.innerHTML = `<pre class="code-block" style="max-height:100%">${escapeHtml(JSON.stringify(json, null, 2))}</pre>`;
  } catch (e) {
    // Fallback to raw
    parsedOutputView.innerHTML = `<pre class="terminal-container" style="padding:0"><code>${escapeHtml(rawText)}</code></pre>`;
  }
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Right Click / Context Menu Implementation
const historyRunsMap = new Map();

window.addEventListener('contextmenu', (e) => {
  const targetRow = e.target.closest('[data-run-id]');
  if (targetRow && targetRow.dataset.runId) {
    const r = historyRunsMap.get(targetRow.dataset.runId);
    if (r) contextRunData = r;
  } else if (lastRunDetails) {
    contextRunData = {
      binary: lastRunDetails.tool ? lastRunDetails.tool.binary : '',
      tool_id: lastRunDetails.tool ? lastRunDetails.tool.id : '',
      command_id: lastRunDetails.command ? lastRunDetails.command.id : '',
      command_label: lastRunDetails.command ? lastRunDetails.command.label : '',
      full_command_str: lastRunDetails.fullCommandStr,
      args: lastRunDetails.command ? lastRunDetails.command.args_template : [],
      field_values: lastRunDetails.fieldValues || {}
    };
  }

  const container = e.target.closest('[data-run-id]') || e.target.closest('.workspace-body') || e.target.closest('.terminal-pane');
  if (container) {
    e.preventDefault();
    contextMenu.style.left = `${e.pageX}px`;
    contextMenu.style.top = `${e.pageY}px`;
    contextMenu.classList.remove('hidden');
  }
});

window.addEventListener('click', () => {
  contextMenu.classList.add('hidden');
});

// History & Audit Log Loading
viewHistoryBtn.addEventListener('click', async () => {
  document.getElementById('history-modal-title').textContent = 'Command Execution History';
  const res = await fetch('/api/history');
  const data = await res.json();
  renderHistoryTable(data.runs || []);
  historyModal.classList.remove('hidden');
});

viewAuditBtn.addEventListener('click', async () => {
  document.getElementById('history-modal-title').textContent = 'Audit Log (Security & Operator Trail)';
  const res = await fetch('/api/audit');
  const data = await res.json();
  renderHistoryTable(data.logs || []);
  historyModal.classList.remove('hidden');
});

function renderHistoryTable(runs) {
  historyTableBody.innerHTML = '';
  historyRunsMap.clear();

  if (runs.length === 0) {
    historyTableBody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:20px">No execution logs found.</td></tr>`;
    return;
  }

  runs.forEach(r => {
    historyRunsMap.set(r.id, r);
    const tr = document.createElement('tr');
    tr.dataset.runId = r.id;
    const dateStr = new Date(r.start_time).toLocaleTimeString();
    const statusBadge = r.exit_code === 0 
      ? `<span class="output-status success">Exit 0</span>` 
      : `<span class="output-status error">Exit ${r.exit_code}</span>`;

    tr.innerHTML = `
      <td>${dateStr}</td>
      <td><strong>${escapeHtml(r.binary)}</strong></td>
      <td>${escapeHtml(r.command_label || r.command_id)}</td>
      <td>${statusBadge}</td>
      <td>${r.duration_ms ? r.duration_ms + 'ms' : 'N/A'}</td>
      <td><code style="color:#38bdf8; font-size:0.75rem">${escapeHtml(r.full_command_str)}</code></td>
      <td>
        <button class="btn btn-sm btn-secondary inspect-btn-row" title="Inspect Run"><i class="fa-solid fa-eye"></i></button>
      </td>
    `;
    const btn = tr.querySelector('.inspect-btn-row');
    if (btn) {
      btn.onclick = () => window.openInspectRun(r);
    }
    historyTableBody.appendChild(tr);
  });
}

// Inspect Modal
window.openInspectRun = function(run) {
  inspectBinaryEl.textContent = `${run.binary} (${run.tool_id})`;

  // Lookup tool and command description to tell the user what the command does
  const tool = allTools.find(t => t.id === run.tool_id);
  const cmd = tool ? tool.commands.find(c => c.id === run.command_id) : null;
  const purposeText = cmd && cmd.description 
    ? cmd.description 
    : (tool && tool.description ? tool.description : 'Executes system utility command with defined parameters.');

  inspectPurposeEl.innerHTML = `<strong>${cmd ? cmd.label : run.command_id}:</strong> ${escapeHtml(purposeText)}`;
  inspectArgArrayEl.textContent = JSON.stringify(run.args, null, 2);
  inspectTerminalStrEl.textContent = run.full_command_str;
  inspectFieldValuesEl.textContent = JSON.stringify(run.field_values, null, 2);

  inspectCopyBtn.onclick = () => {
    navigator.clipboard.writeText(run.full_command_str);
    inspectCopyBtn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
    setTimeout(() => inspectCopyBtn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy', 2000);
  };

  inspectEditBtn.onclick = () => {
    loadRunIntoForm(run);
    inspectModal.classList.add('hidden');
    historyModal.classList.add('hidden');
  };

  inspectRerunBtn.onclick = async () => {
    inspectModal.classList.add('hidden');
    historyModal.classList.add('hidden');
    await executeCommandDirect(run.tool_id, run.command_id, run.field_values);
  };

  inspectModal.classList.remove('hidden');
};

function loadRunIntoForm(run) {
  const tool = allTools.find(t => t.id === run.tool_id);
  if (!tool) return;
  selectTool(tool);

  const cmd = tool.commands.find(c => c.id === run.command_id);
  if (cmd) {
    const tabs = commandTabsEl.querySelectorAll('.cmd-tab');
    const idx = tool.commands.indexOf(cmd);
    if (tabs[idx]) selectCommand(cmd, tabs[idx]);

    // Repopulate fields
    setTimeout(() => {
      for (const [key, val] of Object.entries(run.field_values)) {
        const inp = fieldsContainerEl.querySelector(`[name="${key}"]`);
        if (inp) inp.value = val;
      }
      updateCommandPreview(true);
    }, 50);
  }
}

// UI Event Handlers
function setupEventListeners() {
  toolSearchEl.addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    const filtered = allTools.filter(t => t.name.toLowerCase().includes(q) || t.binary.toLowerCase().includes(q) || (t.category && t.category.toLowerCase().includes(q)));
    renderToolList(filtered);
  });

  runBtn.addEventListener('click', handleRunClick);

  copyPreviewBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(previewTextEl.textContent);
    copyPreviewBtn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
    setTimeout(() => copyPreviewBtn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy', 2000);
  });

  toggleParsedBtn.addEventListener('click', () => {
    toggleParsedBtn.classList.add('active');
    toggleRawBtn.classList.remove('active');
    if (toggleAiBtn) toggleAiBtn.classList.remove('active');
    parsedOutputView.classList.remove('hidden');
    rawTerminalView.classList.add('hidden');
    if (aiReviewView) aiReviewView.classList.add('hidden');
  });

  toggleRawBtn.addEventListener('click', () => {
    toggleRawBtn.classList.add('active');
    toggleParsedBtn.classList.remove('active');
    if (toggleAiBtn) toggleAiBtn.classList.remove('active');
    rawTerminalView.classList.remove('hidden');
    parsedOutputView.classList.add('hidden');
    if (aiReviewView) aiReviewView.classList.add('hidden');
    setTimeout(() => {
      if (fitAddon) {
        fitAddon.fit();
        socket.emit('pty_resize', { cols: term.cols, rows: term.rows });
      }
      if (term) term.focus();
    }, 50);
  });

  if (toggleAiBtn) {
    toggleAiBtn.addEventListener('click', () => {
      toggleAiBtn.classList.add('active');
      toggleParsedBtn.classList.remove('active');
      toggleRawBtn.classList.remove('active');
      if (aiReviewView) aiReviewView.classList.remove('hidden');
      parsedOutputView.classList.add('hidden');
      rawTerminalView.classList.add('hidden');
    });
  }

  if (triggerAiReviewBtn) {
    triggerAiReviewBtn.addEventListener('click', triggerAiReview);
  }

  // Reset / Restart Real Ubuntu Bash Shell
  const restartPtyBtn = document.getElementById('restart-pty-btn');
  if (restartPtyBtn) {
    restartPtyBtn.addEventListener('click', () => {
      const cwd = globalCwdSelect ? globalCwdSelect.value : '~';
      socket.emit('pty_restart', { cwd });
      if (term) {
        term.clear();
        term.focus();
      }
      setTimeout(() => {
        if (previewTextEl && previewTextEl.textContent) {
          syncCommandToUbuntuTerminal(previewTextEl.textContent.trim(), true);
        }
      }, 500);
    });
  }

  // Instant Copy Output Button
  const instantCopyBtn = document.getElementById('instant-copy-output-btn');
  if (instantCopyBtn) {
    instantCopyBtn.addEventListener('click', () => {
      let textToCopy = '';
      if (term) {
        term.selectAll();
        textToCopy = term.getSelection();
        term.clearSelection();
      }
      if (!textToCopy) textToCopy = rawOutputBuffer || '';
      if (!textToCopy) {
        instantCopyBtn.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Empty';
        setTimeout(() => instantCopyBtn.innerHTML = '<i class="fa-solid fa-clipboard"></i> Copy', 1500);
        return;
      }
      navigator.clipboard.writeText(textToCopy);
      instantCopyBtn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
      setTimeout(() => instantCopyBtn.innerHTML = '<i class="fa-solid fa-clipboard"></i> Copy', 2000);
    });
  }

  // Expand / Minimize Output Panel
  const expandOutputBtn = document.getElementById('expand-output-btn');
  const outputPanelEl = document.getElementById('output-panel');
  if (expandOutputBtn && outputPanelEl) {
    expandOutputBtn.addEventListener('click', () => {
      const isCurrentlyExpanded = outputPanelEl.classList.contains('expanded');
      if (!isCurrentlyExpanded) {
        outputPanelEl.dataset.prevHeight = outputPanelEl.style.height || '';
        outputPanelEl.style.height = '';
        outputPanelEl.classList.add('expanded');
        expandOutputBtn.innerHTML = '<i class="fa-solid fa-down-left-and-up-right-to-center"></i>';
        expandOutputBtn.title = 'Minimize Panel';
      } else {
        outputPanelEl.classList.remove('expanded');
        if (outputPanelEl.dataset.prevHeight) {
          outputPanelEl.style.height = outputPanelEl.dataset.prevHeight;
        }
        expandOutputBtn.innerHTML = '<i class="fa-solid fa-up-right-and-down-left-from-center"></i>';
        expandOutputBtn.title = 'Expand / Maximize Panel';
      }
      setTimeout(() => {
        if (fitAddon) {
          fitAddon.fit();
          socket.emit('pty_resize', { cols: term.cols, rows: term.rows });
        }
        if (term) term.focus();
      }, 150);
    });
  }

  // Split Terminal Support
  const splitTerminalBtn = document.getElementById('split-terminal-btn');
  const terminalsWrapper = document.getElementById('terminals-wrapper');
  let splitCount = 1;

  if (splitTerminalBtn && terminalsWrapper) {
    splitTerminalBtn.addEventListener('click', () => {
      splitCount++;
      const paneId = `pane-${splitCount}`;
      const newPane = document.createElement('div');
      newPane.className = 'terminal-pane';
      newPane.id = `terminal-pane-${splitCount}`;
      newPane.dataset.paneId = paneId;

      newPane.innerHTML = `
        <div class="pane-tab-bar">
          <span class="pane-title"><i class="fa-solid fa-terminal"></i> Terminal #${splitCount}</span>
          <div style="display:flex; align-items:center; gap:8px">
            <span class="pane-badge">Active</span>
            <button class="pane-close-btn" title="Close this split pane">&times;</button>
          </div>
        </div>
        <div class="output-content-area" style="overflow-y:auto; flex:1">
          <pre class="terminal-container" style="padding:14px; margin:0"><code id="code-${paneId}"><span class="ubuntu-prompt-user">shell</span><span class="ubuntu-prompt-colon">:</span><span class="ubuntu-prompt-path">~</span><span class="ubuntu-prompt-dollar">$</span> </code></pre>
        </div>
      `;

      // Pane selection handler
      newPane.addEventListener('click', () => {
        document.querySelectorAll('.terminal-pane').forEach(p => {
          p.classList.remove('active-pane');
          const badge = p.querySelector('.pane-badge');
          if (badge) badge.textContent = 'Inactive';
        });
        newPane.classList.add('active-pane');
        const badge = newPane.querySelector('.pane-badge');
        if (badge) badge.textContent = 'Target';
        activeTargetPaneId = paneId;
      });

      newPane.querySelector('.pane-close-btn').onclick = (e) => {
        e.stopPropagation();
        if (activeTargetPaneId === paneId) activeTargetPaneId = 'main';
        newPane.remove();
      };

      terminalsWrapper.appendChild(newPane);
    });
  }

  // Also setup click on main terminal pane
  const mainPane = document.getElementById('main-terminal-pane');
  if (mainPane) {
    mainPane.addEventListener('click', () => {
      document.querySelectorAll('.terminal-pane').forEach(p => {
        p.classList.remove('active-pane');
        const badge = p.querySelector('.pane-badge');
        if (badge) badge.textContent = 'Inactive';
      });
      mainPane.classList.add('active-pane');
      const badge = mainPane.querySelector('.pane-badge');
      if (badge) badge.textContent = 'Target';
      activeTargetPaneId = 'main';
    });
  }

  // Detachable Movable/Draggable Floating Windows with Expand Support
  const detachOutputBtn = document.getElementById('detach-output-btn');
  const floatingWindowsContainer = document.getElementById('floating-windows-container');
  let floatWindowCount = 0;

  function createFloatingWindow(title) {
    floatWindowCount++;
    const winId = `float-win-${floatWindowCount}`;
    const win = document.createElement('div');
    win.className = 'floating-terminal-window';
    win.id = winId;
    win.style.top = `${80 + (floatWindowCount * 30)}px`;
    win.style.left = `${120 + (floatWindowCount * 30)}px`;

    win.innerHTML = `
      <div class="floating-window-header" id="${winId}-header">
        <div class="floating-window-title">
          <i class="fa-brands fa-ubuntu" style="color:#e95420"></i>
          <span>${escapeHtml(title)}</span>
        </div>
        <div class="floating-window-controls">
          <button class="btn-icon copy-float-btn" title="Copy output"><i class="fa-regular fa-copy"></i></button>
          <button class="btn-icon expand-float-btn" title="Expand / Restore Window"><i class="fa-solid fa-up-right-and-down-left-from-center"></i></button>
          <button class="btn-icon close-float-btn" title="Close window">&times;</button>
        </div>
      </div>
      <div class="floating-window-body" style="padding:4px; height:calc(100% - 42px); box-sizing:border-box;">
        <div id="${winId}-xterm" style="width:100%; height:100%;"></div>
      </div>
    `;

    // Expand / Maximize button
    const expandFloatBtn = win.querySelector('.expand-float-btn');
    expandFloatBtn.onclick = () => {
      const isMax = win.classList.toggle('maximized');
      if (isMax) {
        win.dataset.prevTop = win.style.top;
        win.dataset.prevLeft = win.style.left;
        win.dataset.prevWidth = win.style.width;
        win.dataset.prevHeight = win.style.height;
        win.style.top = '';
        win.style.left = '';
        win.style.width = '';
        win.style.height = '';
        expandFloatBtn.innerHTML = '<i class="fa-solid fa-down-left-and-up-right-to-center"></i>';
        expandFloatBtn.title = 'Restore Window';
      } else {
        win.style.top = win.dataset.prevTop || `${80 + (floatWindowCount * 30)}px`;
        win.style.left = win.dataset.prevLeft || `${120 + (floatWindowCount * 30)}px`;
        if (win.dataset.prevWidth) win.style.width = win.dataset.prevWidth;
        if (win.dataset.prevHeight) win.style.height = win.dataset.prevHeight;
        expandFloatBtn.innerHTML = '<i class="fa-solid fa-up-right-and-down-left-from-center"></i>';
        expandFloatBtn.title = 'Expand / Maximize Window';
      }
      setTimeout(() => {
        if (floatFit) floatFit.fit();
      }, 100);
    };

    win.querySelector('.floating-window-header').ondblclick = (e) => {
      if (e.target.closest('button')) return;
      expandFloatBtn.click();
    };

    makeDraggable(win, win.querySelector('.floating-window-header'));
    floatingWindowsContainer.appendChild(win);

    // Initialize real interactive xterm in the detached window
    let floatTerm = null;
    let floatFit = null;
    if (typeof Terminal !== 'undefined') {
      floatTerm = new Terminal({
        theme: {
          background: '#300a24',
          foreground: '#ffffff',
          cursor: '#ffffff',
          selectionBackground: '#7d2d64',
          black: '#2e3436', red: '#ef2929', green: '#8ae234', yellow: '#fce94f',
          blue: '#729fcf', magenta: '#ad7fa8', cyan: '#34e2e2', white: '#eeeeec'
        },
        fontFamily: "'Ubuntu Mono', 'DejaVu Sans Mono', Consolas, monospace",
        fontSize: 14,
        lineHeight: 1.25,
        cursorBlink: true,
        cursorStyle: 'block',
        convertEol: true
      });
      if (typeof FitAddon !== 'undefined' && FitAddon.FitAddon) {
        floatFit = new FitAddon.FitAddon();
        floatTerm.loadAddon(floatFit);
      }
      floatTerm.open(document.getElementById(`${winId}-xterm`));
      setTimeout(() => { if (floatFit) floatFit.fit(); floatTerm.focus(); }, 100);

      floatTerm.onData(d => socket.emit('pty_input', d));
      const floatOutputHandler = d => floatTerm.write(d);
      socket.on('pty_output', floatOutputHandler);

      // Cleanup listener on close
      win.querySelector('.close-float-btn').onclick = () => {
        socket.off('pty_output', floatOutputHandler);
        win.remove();
      };

      // Copy button
      win.querySelector('.copy-float-btn').onclick = (e) => {
        floatTerm.selectAll();
        const code = floatTerm.getSelection();
        floatTerm.clearSelection();
        navigator.clipboard.writeText(code);
        e.currentTarget.innerHTML = '<i class="fa-solid fa-check"></i>';
        setTimeout(() => e.currentTarget.innerHTML = '<i class="fa-regular fa-copy"></i>', 1500);
      };
    }
  }

  function makeDraggable(element, handle) {
    let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
    handle.onmousedown = dragMouseDown;

    function dragMouseDown(e) {
      if (element.classList.contains('maximized')) return;
      e.preventDefault();
      // Bring clicked window to top
      document.querySelectorAll('.floating-terminal-window').forEach(w => w.style.zIndex = '1500');
      element.style.zIndex = '1501';

      pos3 = e.clientX;
      pos4 = e.clientY;
      document.onmouseup = closeDragElement;
      document.onmousemove = elementDrag;
    }

    function elementDrag(e) {
      e.preventDefault();
      pos1 = pos3 - e.clientX;
      pos2 = pos4 - e.clientY;
      pos3 = e.clientX;
      pos4 = e.clientY;
      element.style.top = (element.offsetTop - pos2) + "px";
      element.style.left = (element.offsetLeft - pos1) + "px";
    }

    function closeDragElement() {
      document.onmouseup = null;
      document.onmousemove = null;
    }
  }

  if (detachOutputBtn) {
    detachOutputBtn.addEventListener('click', () => {
      const activeTitle = activeCommand ? `${activeTool.binary} - ${activeCommand.label}` : 'Chappa terminal';
      createFloatingWindow(activeTitle);
    });
  }

  // Queue System
  const queueBtn = document.getElementById('queue-btn');
  const queuePanel = document.getElementById('queue-panel');
  const queueItemsList = document.getElementById('queue-items-list');
  const queueCountEl = document.getElementById('queue-count');
  const runQueueBtn = document.getElementById('run-queue-btn');
  const clearQueueBtn = document.getElementById('clear-queue-btn');
  const commandQueue = [];

  function updateQueueUI() {
    queueCountEl.textContent = commandQueue.length;
    if (commandQueue.length === 0) {
      queuePanel.classList.add('hidden');
      queueItemsList.innerHTML = '';
      return;
    }
    queuePanel.classList.remove('hidden');
    queueItemsList.innerHTML = '';
    commandQueue.forEach((item, idx) => {
      const qDiv = document.createElement('div');
      qDiv.className = 'queue-item';
      qDiv.innerHTML = `
        <span class="queue-item-name">#${idx + 1} <strong>${item.tool.binary}</strong> ${escapeHtml(item.command.label)} (<code>${escapeHtml(item.fullCommandStr)}</code>)</span>
        <button class="queue-item-remove" data-idx="${idx}">&times;</button>
      `;
      qDiv.querySelector('.queue-item-remove').onclick = () => {
        commandQueue.splice(idx, 1);
        updateQueueUI();
      };
      queueItemsList.appendChild(qDiv);
    });
  }

  if (queueBtn) {
    queueBtn.addEventListener('click', () => {
      if (!activeTool || !activeCommand) return;
      const vals = getFormValues();
      commandQueue.push({
        tool: activeTool,
        command: activeCommand,
        fieldValues: vals,
        fullCommandStr: previewTextEl.textContent
      });
      updateQueueUI();
    });
  }

  if (clearQueueBtn) {
    clearQueueBtn.addEventListener('click', () => {
      commandQueue.length = 0;
      updateQueueUI();
    });
  }

  if (runQueueBtn) {
    runQueueBtn.addEventListener('click', async () => {
      if (commandQueue.length === 0) return;
      runQueueBtn.disabled = true;
      runQueueBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Running Queue...';
      isQueueRunning = true;

      // Switch to raw view so full sequence is easily visible
      toggleRawBtn.click();

      while (commandQueue.length > 0) {
        const next = commandQueue.shift();
        updateQueueUI();
        const runRes = await executeCommandDirect(next.tool.id, next.command.id, next.fieldValues);
        if (runRes && runRes.runId) {
          if(!completedRuns.has(runRes.runId))await new Promise((resolve) => {
            const onDone = (d) => {
              if (d.runId === runRes.runId) {
                socket.off('run_completed', onDone);
                resolve(d);
              }
            };
            socket.on('run_completed', onDone);
          });
        }
        // Small pause between commands
        await new Promise(r => setTimeout(r, 400));
      }

      isQueueRunning = false;
      runQueueBtn.disabled = false;
      runQueueBtn.innerHTML = '<i class="fa-solid fa-forward"></i> Run All';
      updateQueueUI();
    });
  }

  clearOutputBtn.addEventListener('click', () => {
    rawOutputBuffer = '';
    if(term)term.clear();
    rawTerminalCode.textContent = '';
    parsedOutputView.innerHTML = `<div class="empty-output">Console cleared.</div>`;
    outputMetaStatus.className = 'output-status idle';
    outputMetaStatus.textContent = 'Idle';
  });

  modalCancelBtn.addEventListener('click', () => confirmModal.classList.add('hidden'));
  inspectCloseBtn.addEventListener('click', () => inspectModal.classList.add('hidden'));
  historyCloseBtn.addEventListener('click', () => historyModal.classList.add('hidden'));
  if (savedCloseBtn) savedCloseBtn.addEventListener('click', () => savedModal.classList.add('hidden'));

  // Save Current Configured Action as Preset
  if (saveActionBtn) {
    saveActionBtn.addEventListener('click', async () => {
      if (!activeTool || !activeCommand) return;
      const defaultName = `${activeTool.name} - ${activeCommand.label} (${globalCwdSelect ? globalCwdSelect.value : '~'})`;
      const presetName = prompt('Enter a name for this saved action preset:', defaultName);
      if (!presetName) return;

      const fieldValues = getFormValues();
      const cwd = globalCwdSelect ? globalCwdSelect.value : '~';

      try {
        const res = await fetch('/api/saved-actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: presetName,
            toolId: activeTool.id,
            commandId: activeCommand.id,
            fieldValues,
            cwd
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Request failed');
        if (data.success) {
          saveActionBtn.innerHTML = '<i class="fa-solid fa-check"></i> Saved!';
          setTimeout(() => saveActionBtn.innerHTML = '<i class="fa-regular fa-bookmark"></i> Save Preset', 2000);
          await loadSavedActions();
        }
      } catch (e) {
        alert('Failed to save action: ' + e.message);
      }
    });
  }

  // View Saved Presets
  if (viewSavedBtn) {
    viewSavedBtn.addEventListener('click', async () => {
      await loadSavedActions();
      savedModal.classList.remove('hidden');
    });
  }

  // Open Explorer Modal
  if (openExplorerBtn) {
    openExplorerBtn.addEventListener('click', async () => {
      await loadTreeData();
      explorerModal.classList.remove('hidden');
    });
  }

  if (explorerCloseBtn) {
    explorerCloseBtn.addEventListener('click', () => {
      explorerModal.classList.add('hidden');
    });
  }

  if (refreshTreeBtn) {
    refreshTreeBtn.addEventListener('click', async () => {
      await loadTreeData();
    });
  }

  if (explorerSearch) {
    explorerSearch.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase().trim();
      renderFilteredTree(q);
    });
  }

  // Context Menu Items
  document.getElementById('ctx-inspect').onclick = () => {
    const runToUse = contextRunData || lastRunDetails;
    if (runToUse) {
      window.openInspectRun({
        binary: runToUse.binary || (runToUse.tool && runToUse.tool.binary),
        tool_id: runToUse.tool_id || (runToUse.tool && runToUse.tool.id),
        command_id: runToUse.command_id || (runToUse.command && runToUse.command.id),
        command_label: runToUse.command_label || (runToUse.command && runToUse.command.label),
        full_command_str: runToUse.full_command_str || runToUse.fullCommandStr,
        args: runToUse.args || (runToUse.command && runToUse.command.args_template) || [],
        field_values: runToUse.field_values || runToUse.fieldValues || {}
      });
    }
  };

  document.getElementById('ctx-copy').onclick = () => {
    navigator.clipboard.writeText(previewTextEl.textContent);
  };

  document.getElementById('ctx-edit').onclick = () => {
    const runToUse = contextRunData || lastRunDetails;
    if (runToUse) {
      loadRunIntoForm({
        tool_id: runToUse.tool_id || (runToUse.tool && runToUse.tool.id),
        command_id: runToUse.command_id || (runToUse.command && runToUse.command.id),
        field_values: runToUse.field_values || runToUse.fieldValues || {}
      });
    }
  };

  document.getElementById('ctx-rerun').onclick = () => {
    const runToUse = contextRunData || lastRunDetails;
    if (runToUse) {
      executeCommandDirect(
        runToUse.tool_id || (runToUse.tool && runToUse.tool.id),
        runToUse.command_id || (runToUse.command && runToUse.command.id),
        runToUse.field_values || runToUse.fieldValues || {},
        runToUse.cwd || (lastRunDetails && lastRunDetails.cwd)
      );
    }
  };

  // Open in VS Code & Windows Explorer Button Handlers
  const openVscodeBtn = document.getElementById('open-vscode-btn');
  if (openVscodeBtn) {
    openVscodeBtn.onclick = async () => {
      const dir = globalCwdSelect ? globalCwdSelect.value : '~';
      try {
        const res = await fetch('/api/open-external', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: dir, target: 'vscode' })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Request failed');
        if (data.success) {
          rawOutputBuffer += `\n[VS Code] Opening ${dir} in VS Code (${data.path})...\n`;
          if (rawTerminalCode) rawTerminalCode.innerHTML = formatUbuntuTerminal(rawOutputBuffer, false);
          if (toggleRawBtn) toggleRawBtn.click();
        }
      } catch (e) {
        showToast(e.message, 'error');
      }
    };
  }

  const openWinExpBtn = document.getElementById('open-win-explorer-btn');
  if (openWinExpBtn) {
    openWinExpBtn.onclick = async () => {
      const dir = globalCwdSelect ? globalCwdSelect.value : '~';
      try {
        const res = await fetch('/api/open-external', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: dir, target: 'explorer' })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Request failed');
        if (data.success) {
          rawOutputBuffer += `\n[Explorer] Opening folder ${dir} in Windows File Explorer...\n`;
          if (rawTerminalCode) rawTerminalCode.innerHTML = formatUbuntuTerminal(rawOutputBuffer, false);
          if (toggleRawBtn) toggleRawBtn.click();
        }
      } catch (e) {
        showToast(e.message, 'error');
      }
    };
  }

  // Keep cwd as a job/draft property; never write an implicit cd to a shell.
  if (globalCwdSelect) {
    globalCwdSelect.addEventListener('change', () => {
      loadFolderFilesForFields(globalCwdSelect.value);
      updateCommandPreview(true);
    });
  }

  // Interactive Terminal CLI Input Bar
  const terminalCliInput = document.getElementById('terminal-cli-input');
  const terminalSendBtn = document.getElementById('terminal-send-btn');
  const stagedRunBtn = document.getElementById('terminal-staged-run-btn');

  const sendTerminalInput = async () => {
    if (!terminalCliInput) return;
    const text = terminalCliInput.value.trim();
    if (!text) return;

    // Send directly into the real embedded Ubuntu terminal session with line-clear
    socket.emit("pty_input", "\x15" + text + "\r");
    terminalCliInput.value = "";
    if (toggleRawBtn) toggleRawBtn.click();
    if (term) term.focus();
  };

  if (terminalSendBtn) {
    terminalSendBtn.addEventListener('click', sendTerminalInput);
  }

  if (stagedRunBtn) {
    stagedRunBtn.addEventListener('click', () => {
      const stagedPillCmd = document.getElementById('terminal-staged-pill-cmd');
      const cmdToRun = (stagedPillCmd && stagedPillCmd.textContent.trim()) || (previewTextEl && previewTextEl.textContent.trim());
      if (cmdToRun) {
        socket.emit("pty_input", "\x15" + cmdToRun + "\r");
        if (toggleRawBtn) toggleRawBtn.click();
        if (term) term.focus();
      }
    });
  }

  if (terminalCliInput) {
    terminalCliInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendTerminalInput();
      }
    });
  }
}

// Dynamic Directory Scanner
async function refreshDirectories() {
  try {
    const res = await fetch('/api/directories');
    const data = await res.json();
    if (data.directories && globalCwdSelect) {
      const currentVal = globalCwdSelect.value;
      globalCwdSelect.innerHTML = '';
      data.directories.forEach(d => {
        const opt = document.createElement('option');
        opt.value = typeof d==='string'?d:d.value;
        opt.textContent = typeof d==='string'?d:d.label;
        if (d.value === currentVal) opt.selected = true;
        globalCwdSelect.appendChild(opt);
      });
    }
  } catch (err) {
    console.warn('Failed to load directories:', err);
  }
}

// Load and render saved actions in Presets Modal
async function loadSavedActions() {
  try {
    const res = await fetch('/api/saved-actions');
    const data = await res.json();
    if (!savedPresetsList) return;
    savedPresetsList.innerHTML = '';

    if (!data.actions || data.actions.length === 0) {
      savedPresetsList.innerHTML = `<div style="text-align:center; color:var(--text-muted); padding:20px">No saved presets yet. Click "Save Preset" in any command form to save 1-click actions!</div>`;
      return;
    }

    data.actions.forEach(act => {
      const item = document.createElement('div');
      item.className = 'queue-item';
      item.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:2px">
          <strong>${escapeHtml(act.name)}</strong>
          <span style="font-size:0.75rem; color:var(--text-muted)">Dir: <code style="color:var(--primary)">${escapeHtml(act.cwd || '~')}</code> | Tool: ${act.tool_id} (${act.command_id})</span>
        </div>
        <div style="display:flex; align-items:center; gap:8px">
          <button class="btn btn-sm btn-primary run-preset-btn"><i class="fa-solid fa-play"></i> Run</button>
          <button class="btn btn-sm btn-secondary load-preset-btn"><i class="fa-solid fa-pen-to-square"></i> Load</button>
          <button class="queue-item-remove delete-preset-btn" title="Delete preset">&times;</button>
        </div>
      `;

      // 1-Click Run
      item.querySelector('.run-preset-btn').onclick = async () => {
        savedModal.classList.add('hidden');
        if (globalCwdSelect && act.cwd) globalCwdSelect.value = act.cwd;
        await executeCommandDirect(act.tool_id, act.command_id, act.field_values, act.cwd);
      };

      // Load into Form
      item.querySelector('.load-preset-btn').onclick = () => {
        savedModal.classList.add('hidden');
        if (globalCwdSelect && act.cwd) globalCwdSelect.value = act.cwd;
        loadRunIntoForm(act);
      };

      // Delete Preset
      item.querySelector('.delete-preset-btn').onclick = async () => {
        await fetch(`/api/saved-actions/${act.id}`, { method: 'DELETE' });
        await loadSavedActions();
      };

      savedPresetsList.appendChild(item);
    });
  } catch (err) {
    console.error('Failed to load saved actions:', err);
  }
}

// Tree Navigator Functions
async function loadTreeData() {
  if (!explorerTreeWrap) return;
  explorerTreeWrap.innerHTML = `<div style="text-align:center; color:var(--text-muted); padding:30px"><i class="fa-solid fa-spinner fa-spin"></i> Scanning Ubuntu file system...</div>`;

  try {
    const res = await fetch('/api/tree');
    const data = await res.json();
    cachedTreeData = data.tree || [];
    renderFilteredTree(explorerSearch ? explorerSearch.value.toLowerCase().trim() : '');
  } catch (e) {
    explorerTreeWrap.innerHTML = `<div style="color:var(--danger); padding:20px">Failed to scan directory tree: ${e.message}</div>`;
  }
}

function renderFilteredTree(query) {
  if (!explorerTreeWrap) return;
  explorerTreeWrap.innerHTML = '';

  if (!cachedTreeData || cachedTreeData.length === 0) {
    explorerTreeWrap.innerHTML = `<div style="text-align:center; color:var(--text-muted); padding:20px">No files found.</div>`;
    return;
  }

  const container = document.createElement('div');
  container.className = 'tree-root';

  function filterItem(item) {
    if (!query) return true;
    if (item.name.toLowerCase().includes(query) || item.path.toLowerCase().includes(query)) return true;
    if (item.children) return item.children.some(c => filterItem(c));
    return false;
  }

  function renderNode(item, parentEl) {
    if (!filterItem(item)) return;

    const row = document.createElement('div');
    row.className = 'tree-item-row';

    const icon = item.isDir 
      ? '<i class="fa-solid fa-folder" style="color:#38bdf8"></i>' 
      : '<i class="fa-regular fa-file-lines" style="color:#94a3b8"></i>';

    row.innerHTML = `
      <div class="tree-item-left">
        ${icon}
        <span class="${item.isDir ? 'folder-name' : 'file-name'}">${escapeHtml(item.name)}</span>
        <span style="font-size:0.7rem; color:var(--text-muted)">(${escapeHtml(item.path)})</span>
      </div>
      <div class="tree-item-actions">
        ${item.isDir ? `
          <button class="btn btn-sm btn-secondary cd-btn" title="Set this as Active Environment Directory"><i class="fa-solid fa-arrow-turn-down"></i> Enter Folder</button>
          <button class="btn btn-sm btn-primary ls-btn" title="Run ls in this folder"><i class="fa-solid fa-list"></i> ls</button>
        ` : `
          ${item.name.endsWith('.py') || item.name === 'hackingtool' ? `
            <button class="btn btn-sm btn-success boot-btn" title="Boot script/tool in terminal"><i class="fa-solid fa-play"></i> Boot</button>
          ` : ''}
          <button class="btn btn-sm btn-secondary cat-btn" title="View file content"><i class="fa-solid fa-eye"></i> View</button>
        `}
      </div>
    `;

    // Action: Set as active directory
    if (item.isDir) {
      row.querySelector('.cd-btn').onclick = (e) => {
        e.stopPropagation();
        if (globalCwdSelect) {
          // Add option if not present
          let opt = Array.from(globalCwdSelect.options).find(o => o.value === item.path);
          if (!opt) {
            opt = document.createElement('option');
            opt.value = item.path;
            opt.textContent = `${item.name} (~/${item.path})`;
            globalCwdSelect.appendChild(opt);
          }
          globalCwdSelect.value = item.path;
        }
        explorerModal.classList.add('hidden');
      };

      row.querySelector('.ls-btn').onclick = async (e) => {
        e.stopPropagation();
        if (globalCwdSelect) globalCwdSelect.value = item.path;
        explorerModal.classList.add('hidden');
        const lsTool = allTools.find(t => t.id === 'ls');
        if (lsTool) {
          selectTool(lsTool);
          await executeCommandDirect('ls', 'list_details', { path: '.' }, item.path);
        }
      };
    } else {
      // Action: Boot or View file
      const bootBtn = row.querySelector('.boot-btn');
      if (bootBtn) {
        bootBtn.onclick = async (e) => {
          e.stopPropagation();
          explorerModal.classList.add('hidden');
          if (item.name.endsWith('.py')) {
            const pyTool = allTools.find(t => t.id === 'python3');
            if (pyTool) {
              selectTool(pyTool);
              if (toggleRawBtn) toggleRawBtn.click();
              await executeCommandDirect('python3', 'run_script', { script_path: item.path }, '~');
            }
          }
        };
      }

      row.querySelector('.cat-btn').onclick = async (e) => {
        e.stopPropagation();
        explorerModal.classList.add('hidden');
        const catTool = allTools.find(t => t.id === 'cat');
        if (catTool) {
          selectTool(catTool);
          await executeCommandDirect('cat', 'read_file', { file_path: item.path }, '~');
        }
      };
    }

    parentEl.appendChild(row);

    if (item.isDir && item.children && item.children.length > 0) {
      const childWrap = document.createElement('div');
      childWrap.className = 'tree-node';
      item.children.forEach(c => renderNode(c, childWrap));
      parentEl.appendChild(childWrap);
    }
  }

  cachedTreeData.forEach(item => renderNode(item, container));
  explorerTreeWrap.appendChild(container);
}

// ==========================================
// Gemini AI Intelligence Review Controller
// ==========================================
async function triggerAiReview() {
  const currentOutput = rawOutputBuffer || (rawTerminalCode ? rawTerminalCode.textContent : '') || '';
  if (!currentOutput.trim()) {
    if (aiReviewBody) {
      aiReviewBody.innerHTML = `
        <div class="empty-output" style="color:var(--warning)">
          <i class="fa-solid fa-triangle-exclamation"></i> No command output available to review yet. Run a command from the sidebar or terminal input bar first!
        </div>
      `;
    }
    if (toggleAiBtn) toggleAiBtn.click();
    return;
  }

  // Switch to AI Review tab if not already active
  if (toggleAiBtn && !toggleAiBtn.classList.contains('active')) {
    toggleAiBtn.click();
  }

  if (aiReviewBody) {
    aiReviewBody.innerHTML = `
      <div class="ai-loading-state">
        <i class="fa-solid fa-spinner fa-spin fa-2x"></i>
        <p>Analyzing command execution and extracting intelligence with AI...</p>
      </div>
    `;
  }

  try {
    const res = await fetch('/api/ai/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        command: previewTextEl ? previewTextEl.textContent : (lastRunDetails ? lastRunDetails.fullCommandStr : ''),
        toolName: activeTool ? activeTool.name : (lastRunDetails ? lastRunDetails.tool.name : 'CLI'),
        stdout: currentOutput,
        exitCode: lastExitCode
      })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to generate review');
    }

    renderAiReview(data.review, data.suggestedCommands);
  } catch (err) {
    if (aiReviewBody) {
      aiReviewBody.innerHTML = `
        <div class="ai-review-card" style="border-color:var(--danger)">
          <h3 style="color:var(--danger)"><i class="fa-solid fa-circle-exclamation"></i> AI Review Error</h3>
          <p>${escapeHtml(err.message)}</p>
          <button class="btn btn-sm btn-secondary" onclick="triggerAiReview()"><i class="fa-solid fa-arrow-rotate-right"></i> Retry Review</button>
        </div>
      `;
    }
  }
}

function renderAiReview(markdownText, suggestedCommands) {
  if (!aiReviewBody) return;
  
  const formattedHtml = formatAiMarkdown(markdownText);
  
  let commandsHtml = '';
  if (suggestedCommands && suggestedCommands.length > 0) {
    commandsHtml = `
      <div class="ai-cmd-section">
        <h4 style="margin:0 0 8px 0; color:#38bdf8; font-size:0.85rem">
          <i class="fa-solid fa-play"></i> 1-Click Actionable Commands:
        </h4>
        <div class="ai-cmd-list">
          ${suggestedCommands.map(cmd => `
            <button class="ai-cmd-pill" data-cmd="${escapeHtml(cmd)}" title="Click to load into terminal bar">
              <i class="fa-solid fa-terminal"></i> <span>${escapeHtml(cmd)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  aiReviewBody.innerHTML = `
    <div class="ai-review-card">
      ${formattedHtml}
      ${commandsHtml}
    </div>
  `;

  // Attach click listener to command pills
  aiReviewBody.querySelectorAll('.ai-cmd-pill').forEach(pill => {
    pill.onclick = () => {
      const cmdToRun = pill.getAttribute('data-cmd');
      const terminalCliInput = document.getElementById('terminal-cli-input');
      if (terminalCliInput) {
        terminalCliInput.value = cmdToRun;
        terminalCliInput.focus();
        
        // Visual feedback
        const originalText = pill.innerHTML;
        pill.innerHTML = '<i class="fa-solid fa-check"></i> Loaded!';
        setTimeout(() => { pill.innerHTML = originalText; }, 1500);
      }
    };
  });
}

function formatAiMarkdown(md) {
  if (!md) return '';
  const lines = md.split('\n');
  let html = '';
  let inList = false;
  let inCodeBlock = false;

  for (let line of lines) {
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      if (inCodeBlock) {
        html += '</code></pre>';
        inCodeBlock = false;
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        html += '<pre class="code-block" style="margin:8px 0"><code>';
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      html += escapeHtml(line) + '\n';
      continue;
    }

    if (trimmed.startsWith('### ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h3 style="color:#38bdf8; margin-top:14px; margin-bottom:6px"><i class="fa-solid fa-chevron-right" style="font-size:0.75rem; color:#0284c7"></i> ${escapeHtml(trimmed.slice(4))}</h3>`;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h3 style="color:#38bdf8; margin-top:14px; margin-bottom:6px"><i class="fa-solid fa-chevron-right" style="font-size:0.75rem; color:#0284c7"></i> ${escapeHtml(trimmed.slice(3))}</h3>`;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h3 style="color:#38bdf8; margin-top:14px; margin-bottom:6px"><i class="fa-solid fa-chevron-right" style="font-size:0.75rem; color:#0284c7"></i> ${escapeHtml(trimmed.slice(2))}</h3>`;
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      if (!inList) { html += '<ul style="margin:6px 0 6px 20px; padding:0">'; inList = true; }
      let content = trimmed.slice(2);
      html += `<li style="margin-bottom:4px">${renderInlineAiMarkdown(content)}</li>`;
      continue;
    }

    if (inList) { html += '</ul>'; inList = false; }

    if (trimmed) {
      html += `<p style="margin:6px 0">${renderInlineAiMarkdown(trimmed)}</p>`;
    }
  }

  if (inList) html += '</ul>';
  if (inCodeBlock) html += '</code></pre>';

  return html;
}

function renderInlineAiMarkdown(str) {
  let s = escapeHtml(str);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  s = s.replace(/`([^`]+)`/g, '<code style="background:#0f172a; color:#a5f3fc; padding:2px 6px; border-radius:4px; font-family:monospace; border:1px solid #1e293b">$1</code>');
  return s;
}

// ==========================================
// Custom Command Chain Builder Controller
// ==========================================

let chainSteps = [];
let compiledChainString = '';

async function executeCustomChainDirect(compiledCommand, chainName, chainId, customCwd) {
  try {
    setRunningState(true);
    const cwd = customCwd || (globalCwdSelect ? globalCwdSelect.value : '~');

    // Switch to raw terminal view so operator sees live output stream
    if (toggleRawBtn) toggleRawBtn.click();

    // Populate terminal input bar and staged header badge for operator visibility
    syncCommandToUbuntuTerminal(compiledCommand, true, true);

    const res = await fetch('/api/chains/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        compiledCommand,
        chainName: chainName || 'Custom Command Chain',
        chainId: chainId || 'custom_chain',
        cwd
      })
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Execution failed');
    }

    currentRunId = completedRuns.has(data.runId)?null:data.runId;
    if(!currentRunId)setRunningState(false);
  } catch (err) {
    setRunningState(false);
    outputMetaStatus.className = 'output-status error';
    outputMetaStatus.textContent = 'Error';
    rawOutputBuffer += `\n[Execution Error] ${err.message}\n`;
    rawTerminalCode.innerHTML = formatUbuntuTerminal(rawOutputBuffer, false);
  }
}

function initChainBuilder() {
  const customCmdTabBtn = document.getElementById('custom-command-tab-btn');
  const stdForm = document.getElementById('standard-form-container');
  const chainBuilder = document.getElementById('chain-builder-container');
  const chainStepInput = document.getElementById('chain-step-input');
  const addChainBtn = document.getElementById('add-chain-btn');
  const runChainNowBtn = document.getElementById('run-chain-now-btn');
  const openSaveChainModalBtn = document.getElementById('open-save-chain-modal-btn');
  const clearChainBtn = document.getElementById('clear-chain-btn');
  const copyChainPreviewBtn = document.getElementById('copy-chain-preview-btn');

  // Modal elements
  const saveChainModal = document.getElementById('save-chain-modal');
  const saveChainCloseBtn = document.getElementById('save-chain-close-btn');
  const cancelSaveChainBtn = document.getElementById('cancel-save-chain-btn');
  const confirmSaveChainBtn = document.getElementById('confirm-save-chain-btn');
  const saveChainNameInput = document.getElementById('save-chain-name-input');
  const saveChainCategorySelect = document.getElementById('save-chain-category-select');
  const newCategoryInputGroup = document.getElementById('new-category-input-group');
  const saveChainNewCategory = document.getElementById('save-chain-new-category');
  const saveChainPreviewSnippet = document.getElementById('save-chain-preview-snippet');

  function openChainBuilderView() {
    activeTool = null;
    document.querySelectorAll('.tool-item').forEach(el => el.classList.remove('active'));
    if (customCmdTabBtn) customCmdTabBtn.classList.add('active');
    if (stdForm) stdForm.classList.add('hidden');
    if (chainBuilder) chainBuilder.classList.remove('hidden');

    activeCategoryEl.textContent = 'Custom';
    activeToolTitleEl.textContent = 'Custom Command Chain Builder';
    activeDangerBadgeEl.className = 'danger-badge medium';
    activeDangerBadgeEl.textContent = 'chain';
    activeSudoBadgeEl.classList.add('hidden');
    commandTabsEl.innerHTML = '';

    renderChainSteps();
    if (chainStepInput) chainStepInput.focus();
  }

  if (customCmdTabBtn) {
    customCmdTabBtn.onclick = openChainBuilderView;
  }

  // Add a chain step
  async function addStep() {
    if (!chainStepInput) return;
    const cmd = chainStepInput.value.trim();
    if (!cmd) return;

    chainSteps.push(cmd);
    chainStepInput.value = '';
    renderChainSteps();
    await updateCompiledChain();
    chainStepInput.focus();
  }

  if (addChainBtn) {
    addChainBtn.onclick = addStep;
  }

  if (chainStepInput) {
    chainStepInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addStep();
      }
    });
  }

  // Render chain steps
  function renderChainSteps() {
    const listEl = document.getElementById('chain-steps-list');
    const countEl = document.getElementById('chain-steps-count');
    if (countEl) countEl.textContent = chainSteps.length;

    if (!listEl) return;
    listEl.innerHTML = '';

    if (chainSteps.length === 0) {
      listEl.innerHTML = `
        <div class="empty-chain-placeholder" id="empty-chain-placeholder">
          <i class="fa-solid fa-arrow-up"></i>
          <p>Paste a command above and click "Add a Chain" to begin linking your multi-command workflow.</p>
        </div>
      `;
      if (runChainNowBtn) runChainNowBtn.disabled = true;
      if (openSaveChainModalBtn) openSaveChainModalBtn.disabled = true;
      const previewEl = document.getElementById('chain-compiled-preview');
      if (previewEl) previewEl.textContent = '// No commands in chain yet';
      return;
    }

    if (runChainNowBtn) runChainNowBtn.disabled = false;
    if (openSaveChainModalBtn) openSaveChainModalBtn.disabled = false;

    chainSteps.forEach((step, idx) => {
      const card = document.createElement('div');
      card.className = 'chain-step-card';
      card.innerHTML = `
        <div class="chain-step-left">
          <span class="chain-step-num">Step ${idx + 1}</span>
          <span class="chain-step-text">${escapeHtml(step)}</span>
        </div>
        <div class="chain-step-actions">
          ${idx > 0 ? `<button type="button" class="chain-step-btn move-up-btn" title="Move Up"><i class="fa-solid fa-arrow-up"></i></button>` : ''}
          ${idx < chainSteps.length - 1 ? `<button type="button" class="chain-step-btn move-down-btn" title="Move Down"><i class="fa-solid fa-arrow-down"></i></button>` : ''}
          <button type="button" class="chain-step-btn delete-btn" title="Remove Step"><i class="fa-solid fa-trash"></i></button>
        </div>
      `;

      // Up button
      const upBtn = card.querySelector('.move-up-btn');
      if (upBtn) {
        upBtn.onclick = async () => {
          const temp = chainSteps[idx - 1];
          chainSteps[idx - 1] = chainSteps[idx];
          chainSteps[idx] = temp;
          renderChainSteps();
          await updateCompiledChain();
        };
      }

      // Down button
      const downBtn = card.querySelector('.move-down-btn');
      if (downBtn) {
        downBtn.onclick = async () => {
          const temp = chainSteps[idx + 1];
          chainSteps[idx + 1] = chainSteps[idx];
          chainSteps[idx] = temp;
          renderChainSteps();
          await updateCompiledChain();
        };
      }

      // Remove button
      const delBtn = card.querySelector('.delete-btn');
      if (delBtn) {
        delBtn.onclick = async () => {
          chainSteps.splice(idx, 1);
          renderChainSteps();
          await updateCompiledChain();
        };
      }

      listEl.appendChild(card);

      // Add visual connector if not the last item
      if (idx < chainSteps.length - 1) {
        const connector = document.createElement('div');
        connector.className = 'chain-connector';
        connector.innerHTML = `
          <div class="chain-connector-line"></div>
          <div class="chain-connector-badge"><i class="fa-solid fa-link"></i> &amp;&amp;</div>
          <div class="chain-connector-line"></div>
        `;
        listEl.appendChild(connector);
      }
    });
  }

  // Backend Concatenation & Compilation
  async function updateCompiledChain() {
    if (chainSteps.length === 0) {
      compiledChainString = '';
      const previewEl = document.getElementById('chain-compiled-preview');
      if (previewEl) previewEl.textContent = '// No commands in chain yet';
      const stagedPill = document.getElementById('terminal-staged-pill');
      if (stagedPill) stagedPill.classList.add('hidden');
      return;
    }

    try {
      const res = await fetch('/api/chains/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commands: chainSteps })
      });
      const data = await res.json();
      compiledChainString = data.compiled || chainSteps.join(' && ');
    } catch (e) {
      compiledChainString = chainSteps.join(' && ');
    }

    const previewEl = document.getElementById('chain-compiled-preview');
    if (previewEl) previewEl.textContent = compiledChainString;
    syncCommandToUbuntuTerminal(compiledChainString, true, true);
  }

  // Clear / Reset
  if (clearChainBtn) {
    clearChainBtn.onclick = () => {
      chainSteps = [];
      compiledChainString = '';
      renderChainSteps();
    };
  }

  // Copy Preview
  if (copyChainPreviewBtn) {
    copyChainPreviewBtn.onclick = () => {
      if (!compiledChainString) return;
      navigator.clipboard.writeText(compiledChainString);
      copyChainPreviewBtn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
      setTimeout(() => {
        copyChainPreviewBtn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
      }, 1500);
    };
  }

  // Run Chain Now
  if (runChainNowBtn) {
    runChainNowBtn.onclick = () => {
      if (!compiledChainString) return;
      executeCustomChainDirect(compiledChainString, 'Custom Chain', 'custom_chain');
    };
  }

  // Open Save Modal
  if (openSaveChainModalBtn) {
    openSaveChainModalBtn.onclick = () => {
      if (!compiledChainString) return;
      if (saveChainPreviewSnippet) saveChainPreviewSnippet.textContent = compiledChainString;
      if (saveChainNameInput) saveChainNameInput.value = '';

      // Populate categories from allTools
      if (saveChainCategorySelect) {
        saveChainCategorySelect.innerHTML = '';
        const cats = new Set();
        allTools.forEach(t => {
          if (t.category) cats.add(t.category);
        });
        cats.add('Custom');

        cats.forEach(c => {
          const opt = document.createElement('option');
          opt.value = c;
          opt.textContent = c;
          saveChainCategorySelect.appendChild(opt);
        });

        const newOpt = document.createElement('option');
        newOpt.value = '__new__';
        newOpt.textContent = '+ Create New Category...';
        saveChainCategorySelect.appendChild(newOpt);
      }

      if (newCategoryInputGroup) newCategoryInputGroup.classList.add('hidden');
      if (saveChainModal) saveChainModal.classList.remove('hidden');
      if (saveChainNameInput) saveChainNameInput.focus();
    };
  }

  // Close Save Modal
  const closeSaveModal = () => {
    if (saveChainModal) saveChainModal.classList.add('hidden');
  };
  if (saveChainCloseBtn) saveChainCloseBtn.onclick = closeSaveModal;
  if (cancelSaveChainBtn) cancelSaveChainBtn.onclick = closeSaveModal;

  // Category select change
  if (saveChainCategorySelect) {
    saveChainCategorySelect.onchange = () => {
      if (saveChainCategorySelect.value === '__new__') {
        if (newCategoryInputGroup) newCategoryInputGroup.classList.remove('hidden');
        if (saveChainNewCategory) saveChainNewCategory.focus();
      } else {
        if (newCategoryInputGroup) newCategoryInputGroup.classList.add('hidden');
      }
    };
  }

  // Confirm Save to Category
  if (confirmSaveChainBtn) {
    confirmSaveChainBtn.onclick = async () => {
      const name = saveChainNameInput ? saveChainNameInput.value.trim() : '';
      if (!name) {
        alert('Please enter a name for this custom command chain.');
        if (saveChainNameInput) saveChainNameInput.focus();
        return;
      }

      let category = saveChainCategorySelect ? saveChainCategorySelect.value : 'Custom';
      if (category === '__new__') {
        category = saveChainNewCategory && saveChainNewCategory.value.trim() ? saveChainNewCategory.value.trim() : 'Custom';
      }

      try {
        const res = await fetch('/api/chains/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name,
            category,
            commands: chainSteps,
            compiled_command: compiledChainString
          })
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save chain');

        closeSaveModal();
        await fetchTools(); // Reload tools to show the new purple command in its category!
      } catch (err) {
        alert('Error saving custom chain: ' + err.message);
      }
    };
  }
}

// ==============================================================================
// GOD'S EYE VIEW 3D RECON CONSOLE INTEGRATION (Embedded in Chappa)
// ==============================================================================
function validatedGodEyeUrl(value) {
  if (!value) return null;
  try { const u = new URL(value, location.href); return u.origin === location.origin || u.protocol === 'https:' ? u.href : null; } catch { return null; }
}
async function syncGodEyeViewerState() {
  const statusBadge = document.getElementById('godeye-status-badge');
  const bootBtn = document.getElementById('godeye-boot-btn');
  const placeholder = document.getElementById('godeye-offline-placeholder');
  const iframe = document.getElementById('godeye-iframe');
  const placeholderBtn = document.getElementById('godeye-placeholder-boot-btn');
  if (!statusBadge || !bootBtn || !placeholder || !iframe) return;
  try {
    const res = await fetch('/api/godeye/status');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Viewer status unavailable');
    const url = validatedGodEyeUrl(data.url);
    const reachable = !!data.running && !!url;
    statusBadge.className = 'danger-badge ' + (reachable ? 'low' : 'medium');
    statusBadge.textContent = data.rendererReady ? 'Renderer ready' : reachable ? 'Service reachable · renderer unverified' : data.state || 'Not configured';
    bootBtn.dataset.action = data.canStop ? 'stop' : 'start';
    bootBtn.textContent = data.canStop ? 'Stop engine' : 'Start engine';
    bootBtn.disabled = !data.canStop && !data.canStart;
    bootBtn.title = data.reason || '';
    if (placeholderBtn) { placeholderBtn.disabled = !data.canStart; placeholderBtn.textContent = 'Start configured viewer'; }
    const heading = placeholder.querySelector('h3'), description = placeholder.querySelector('p');
    if (heading) heading.textContent = data.configured ? 'Viewer is unavailable' : 'Viewer is not configured';
    if (description) description.textContent = data.reason || 'Install and configure a supported viewer before opening the map. Nose findings remain available.';
    placeholder.style.display = reachable ? 'none' : 'flex';
    iframe.style.display = reachable ? 'block' : 'none';
    if (reachable) {
      const embedded = new URL(url, window.location.origin);
      embedded.searchParams.set('embed', '1');
      if (iframe.src !== embedded.href) iframe.src = embedded.href;
    }
    document.getElementById('godeye-newtab-btn').disabled = !reachable;
  } catch (e) {
    statusBadge.textContent = 'Status unavailable'; statusBadge.title = e.message;
    bootBtn.disabled = true; if (placeholderBtn) placeholderBtn.disabled = true;
  }
}

function initGodEyeViewer() {
  const bootBtn = document.getElementById('godeye-boot-btn');
  const placeholderBtn = document.getElementById('godeye-placeholder-boot-btn');
  const reloadBtn = document.getElementById('godeye-reload-btn');
  const newTabBtn = document.getElementById('godeye-newtab-btn');
  const expandBtn = document.getElementById('godeye-expand-btn');
  const iframe = document.getElementById('godeye-iframe');
  const container = document.getElementById('godeye-viewer-container');

  const handleBootOrStop = async () => {
    const isRunning = bootBtn.dataset.action === 'stop';
    if (isRunning) {
      bootBtn.disabled = true;
      bootBtn.innerHTML = '⏳ Stopping...';
      try {
        await fetch('/api/godeye/stop', { method: 'POST' });
        if (window.showToast) showToast("God's Eye View stopped.", 'info');
      } catch (e) {}
      bootBtn.disabled = false;
      await syncGodEyeViewerState();
    } else {
      bootBtn.disabled = true;
      if (placeholderBtn) placeholderBtn.disabled = true;
      bootBtn.innerHTML = '⏳ Booting Engine...';
      if (placeholderBtn) placeholderBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Initializing 3D Recon Server...';
      try {
        const res = await fetch('/api/godeye/boot', { method: 'POST' });
        const data = await res.json();
        if (!res.ok || !data.running) throw new Error(data.error || data.reason || 'Viewer service failed to start');
        if (window.showToast) showToast('Viewer service is reachable. Renderer and map bridge still need verification.', 'success');
      } catch (e) {
        if (window.showToast) showToast(e.message, 'error');
        else alert(e.message);
      }
      bootBtn.disabled = false;
      if (placeholderBtn) {
        placeholderBtn.disabled = false;
        placeholderBtn.innerHTML = '<i class="fa-solid fa-rocket"></i> Launch 3D Recon Engine';
      }
      await syncGodEyeViewerState();
    }
  };

  if (bootBtn) bootBtn.onclick = handleBootOrStop;
  if (placeholderBtn) placeholderBtn.onclick = handleBootOrStop;

  if (reloadBtn) {
    reloadBtn.onclick = () => {
      if (iframe && iframe.src && iframe.style.display !== 'none') {
        const curr = iframe.src;
        iframe.src = 'about:blank';
        setTimeout(() => { iframe.src = curr; }, 100);
        if (window.showToast) showToast('Reloading 3D Globe frame...', 'info');
      } else {
        syncGodEyeViewerState();
      }
    };
  }

  if (newTabBtn) {
    newTabBtn.onclick = () => {
      const targetWindow = window.open ? window.open('', '_blank') : null;
      if (targetWindow) {
        try { targetWindow.opener = null; } catch (_) {}
      }
      (async () => {
        try {
          const res = await fetch('/api/godeye/status');
          const data = await res.json();
          let url = validatedGodEyeUrl(data.url);
          if (!res.ok || !data.running || !url) throw new Error(data.reason || 'A reachable viewer is not configured.');
          const scan = window.__chappaNose?.getScan?.();
          if (scan?.id && scan?.result) {
            try {
              const fRes = await fetch('/api/chappa/fusion/' + encodeURIComponent(scan.id) + '/view');
              if (fRes.ok) {
                const fData = await fRes.json();
                if (fData.views?.[0]?.url) url = fData.views[0].url;
              }
            } catch (_) {}
          }
          if (targetWindow) targetWindow.location.href = url;
          else if (window.open) window.open(url, '_blank', 'noopener');
        } catch (e) {
          if (targetWindow) targetWindow.close();
          if (window.showToast) showToast(e.message, 'error');
        }
      })();
    };
  }

  if (expandBtn && container) {
    let isMaximized = false;
    expandBtn.onclick = () => {
      isMaximized = !isMaximized;
      if (isMaximized) {
        container.style.position = 'fixed';
        container.style.top = '0';
        container.style.left = '0';
        container.style.width = '100vw';
        container.style.height = '100vh';
        container.style.zIndex = '9999';
        container.style.background = '#070a13';
        expandBtn.innerHTML = '<i class="fa-solid fa-compress"></i> Minimize';
      } else {
        container.style.position = '';
        container.style.top = '';
        container.style.left = '';
        container.style.width = '';
        container.style.height = 'calc(100vh - 140px)';
        container.style.zIndex = '';
        container.style.background = '';
        expandBtn.innerHTML = '<i class="fa-solid fa-expand"></i> Maximize';
      }
    };
  }
}


