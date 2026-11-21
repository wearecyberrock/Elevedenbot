// Standalone Full-Window GUI for book-to-skill (Assimilated, MIT)
// Uses window.BookToSkillUI & vendor/book-to-skill/book-to-skill.css, backed by
// /api/world/book_to_skill (running real upstream book_to_skill Python engine),
// synced live with the Assimilis World canvas via BroadcastChannel.
(function () {
  'use strict';

  var lib = window.BookToSkillUI || {};
  var params = new URLSearchParams(location.search);
  var objId = params.get('obj') || '';
  var isEmbed = params.get('embed') === '1';
  var inShell = (function () { try { return window.self !== window.top; } catch (_) { return true; } })();
  var chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('assimilis-book-to-skill') : null;

  var state = {
    tab: params.get('tab') || 'convert',
    data: null,
    loading: true,
    busy: false,
    busyLabel: '',
    error: '',
    toast: '',
    mode: 'full',
    bookType: 'text',
    title: '',
    slug: '',
    targetSlug: '',
    focusNotes: '',
    filename: '',
    fileBase64: '',
    fileSizeLabel: '',
    pastedText: '',
    priorAnalysis: '',
    activeJobId: '',
    analysisText: '',
    activeSkillSlug: '',
    skillDetail: null,
    activeFilePath: 'SKILL.md',
    editorDraft: '',
    editorDirty: false
  };

  function getCsrf() {
    var cfg = window.__HERMES_CONFIG__ || {};
    return cfg.csrfToken || '';
  }

  async function api(body) {
    var headers = { 'Content-Type': 'application/json' };
    var tok = getCsrf();
    if (tok) headers['X-CSRF-Token'] = tok;
    var res = await fetch('../api/world/book_to_skill', {
      method: 'POST',
      credentials: 'same-origin',
      headers: headers,
      body: JSON.stringify(body || {})
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || ('Request failed (' + res.status + ')'));
    return data;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function setTheme(next, fromShell) {
    var mode = next === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = mode;
    document.documentElement.classList.toggle('dark', mode === 'dark');
    try { localStorage.setItem('bts-theme', mode); localStorage.setItem('hermes-theme', mode); } catch (e) {}
    if (!fromShell && inShell) {
      try { window.parent.postMessage({ assimilisShell: 'theme', theme: mode }, window.location.origin); } catch (e) {}
    }
    render();
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== window.location.origin) return;
    if (e.data && e.data.assimilisShell === 'theme' && (e.data.theme === 'dark' || e.data.theme === 'light')) {
      setTheme(e.data.theme, true);
    }
  });

  function notifyCanvas(patch) {
    try {
      var target = window.opener || window.parent;
      if (target && target !== window && target.AssimilisWorld && target.AssimilisWorld.btsSync && objId) {
        target.AssimilisWorld.btsSync(objId, patch);
      }
    } catch (e) {}
    if (chan) {
      try { chan.postMessage(Object.assign({ source: 'standalone', objId: objId, refresh: true }, patch || {})); } catch (e) {}
    }
  }

  function showToast(msg) {
    state.toast = msg;
    render();
    setTimeout(function () {
      if (state.toast === msg) { state.toast = ''; render(); }
    }, 3400);
  }

  async function loadState() {
    state.loading = true;
    state.error = '';
    render();
    try {
      var snap = await api({ op: 'state' });
      state.data = snap;
      if (snap.jobs && snap.jobs.length && !state.activeJobId) {
        state.activeJobId = snap.jobs[0].job_id;
        state.analysisText = snap.jobs[0].analysis_report || '';
      }
      if (snap.skills && snap.skills.length && !state.activeSkillSlug) {
        await openSkill(snap.skills[0].slug, true);
      }
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      state.loading = false;
      render();
    }
  }

  async function openSkill(slug, quiet) {
    if (!slug) return;
    state.activeSkillSlug = slug;
    try {
      var det = await api({ op: 'skill_detail', slug: slug });
      state.skillDetail = det;
      var files = det.files || [];
      var cur = files.find(function (f) { return f.path === state.activeFilePath; }) || files[0];
      state.activeFilePath = cur ? cur.path : 'SKILL.md';
      state.editorDraft = cur ? cur.content : '';
      state.editorDirty = false;
      if (!quiet) render();
    } catch (e) {
      if (!quiet) state.error = e.message || String(e);
    }
  }

  function readFileAsBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var bytes = new Uint8Array(reader.result);
        var bin = '';
        for (var i = 0; i < bytes.length; i += 8192) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
        }
        resolve(btoa(bin));
      };
      reader.onerror = function () { reject(new Error('Could not read file')); };
      reader.readAsArrayBuffer(file);
    });
  }

  async function handleFileSelect(file) {
    if (!file) return;
    try {
      state.busy = true;
      state.busyLabel = 'Reading ' + file.name + '…';
      render();
      var b64 = await readFileAsBase64(file);
      state.filename = file.name;
      state.fileBase64 = b64;
      state.fileSizeLabel = (file.size / 1024).toFixed(1) + ' KB';
      if (!state.title) state.title = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      state.error = '';
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      state.busy = false;
      state.busyLabel = '';
      render();
    }
  }

  async function runExtract() {
    state.busy = true;
    state.busyLabel = 'Running upstream book_to_skill extractor…';
    state.error = '';
    render();
    try {
      var payload = { op: 'extract', book_type: state.bookType, title: state.title };
      if (state.fileBase64) {
        payload.filename = state.filename;
        payload.content_base64 = state.fileBase64;
      } else {
        payload.filename = state.filename || 'pasted-document.md';
        payload.content_text = state.pastedText;
      }
      var res = await api(payload);
      state.data = res.state;
      state.activeJobId = res.job.job_id;
      state.analysisText = '';
      state.tab = 'chapters';
      showToast('Extracted ' + res.job.chapters_detected + ' sections via ' + res.job.extraction_method);
      notifyCanvas({ jobId: res.job.job_id });
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      state.busy = false;
      state.busyLabel = '';
      render();
    }
  }

  async function runAnalyze() {
    state.busy = true;
    state.busyLabel = 'Mode 2: Analyzing frameworks & techniques…';
    state.error = '';
    render();
    try {
      var payload = {
        op: 'analyze',
        job_id: state.activeJobId,
        book_type: state.bookType,
        title: state.title,
        focus_notes: state.focusNotes
      };
      if (!payload.job_id) {
        if (state.fileBase64) {
          payload.filename = state.filename;
          payload.content_base64 = state.fileBase64;
        } else {
          payload.filename = state.filename || 'pasted-document.md';
          payload.content_text = state.pastedText;
        }
      }
      var res = await api(payload);
      state.activeJobId = res.job_id;
      state.analysisText = res.analysis || '';
      state.priorAnalysis = state.analysisText;
      await loadState();
      state.tab = 'chapters';
      showToast('Analysis report ready (' + res.engine + ')');
      notifyCanvas({ jobId: res.job_id });
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      state.busy = false;
      state.busyLabel = '';
      render();
    }
  }

  async function runConvert() {
    state.busy = true;
    state.busyLabel = 'Converting book into validated Agent Skill…';
    state.error = '';
    render();
    try {
      var payload = {
        op: 'convert',
        mode: state.mode,
        book_type: state.bookType,
        title: state.title,
        slug: state.slug,
        target_slug: state.targetSlug,
        focus_notes: state.focusNotes,
        job_id: state.mode === 'from_analysis' ? '' : state.activeJobId,
        analysis_text: state.mode === 'from_analysis' ? state.priorAnalysis : state.analysisText
      };
      if (state.mode !== 'from_analysis' && !payload.job_id) {
        if (state.fileBase64) {
          payload.filename = state.filename;
          payload.content_base64 = state.fileBase64;
        } else {
          payload.filename = state.filename || 'pasted-document.md';
          payload.content_text = state.pastedText;
        }
      }
      var res = await api(payload);
      state.data = res.state;
      if (res.job_id) state.activeJobId = res.job_id;
      await openSkill(res.skill.slug, true);
      state.tab = 'skills';
      showToast('Built skill "' + res.skill.slug + '" (' + res.skill.file_count + ' files)');
      notifyCanvas({ skillSlug: res.skill.slug });
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      state.busy = false;
      state.busyLabel = '';
      render();
    }
  }

  async function saveEditedFile() {
    if (!state.activeSkillSlug || !state.activeFilePath) return;
    state.busy = true;
    state.busyLabel = 'Saving & re-validating ' + state.activeFilePath + '…';
    render();
    try {
      await api({
        op: 'skill_save_file',
        slug: state.activeSkillSlug,
        path: state.activeFilePath,
        content: state.editorDraft
      });
      await openSkill(state.activeSkillSlug, true);
      await loadState();
      state.editorDirty = false;
      showToast('Saved & re-scanned ' + state.activeFilePath);
      notifyCanvas({ skillSlug: state.activeSkillSlug });
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      state.busy = false;
      state.busyLabel = '';
      render();
    }
  }

  async function installSkill(slug) {
    state.busy = true;
    state.busyLabel = 'Installing ' + slug + ' into Hermes skills…';
    render();
    try {
      var res = await api({ op: 'install', slug: slug });
      state.data = res.state;
      await openSkill(slug, true);
      showToast('Installed to ' + res.destination);
      notifyCanvas({ skillSlug: slug });
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      state.busy = false;
      state.busyLabel = '';
      render();
    }
  }

  async function exportZip(slug) {
    try {
      var res = await api({ op: 'export_bundle', slug: slug });
      var bin = atob(res.content_base64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var blob = new Blob([bytes], { type: 'application/zip' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = res.filename || (slug + '-skill.zip');
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast('Downloaded ' + a.download);
    } catch (e) {
      state.error = e.message || String(e);
      render();
    }
  }

  async function deleteSkill(slug) {
    try {
      var res = await api({ op: 'delete_skill', slug: slug });
      state.data = res.state;
      if (state.activeSkillSlug === slug) {
        state.activeSkillSlug = (res.state.skills[0] && res.state.skills[0].slug) || '';
        state.skillDetail = null;
        if (state.activeSkillSlug) await openSkill(state.activeSkillSlug, true);
      }
      showToast('Deleted skill "' + slug + '"');
      notifyCanvas({});
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      render();
    }
  }

  function renderHeader() {
    var skills = (state.data && state.data.skills) || [];
    var jobs = (state.data && state.data.jobs) || [];
    var tabs = [
      ['convert', 'Convert Book'],
      ['chapters', 'Chapters & Analysis (' + jobs.length + ')'],
      ['skills', 'Generated Skills (' + skills.length + ')'],
      ['validate', 'Validator & Security'],
      ['deps', 'Parsers & Workflow']
    ];
    return '<header class="bts-header">' +
      '<div class="bts-brand">' +
      '<img src="' + esc((lib.assets && lib.assets.logo) || 'vendor/book-to-skill/assets/logo.png') + '" alt="book-to-skill">' +
      '<span>book-to-skill</span>' +
      '<span class="bts-tag">MIT · v' + esc(lib.version || '1.4.0') + '</span>' +
      '</div>' +
      '<nav class="bts-tabs" role="tablist">' +
      tabs.map(function (t) {
        return '<button type="button" class="bts-tab' + (state.tab === t[0] ? ' is-active' : '') + '" data-tab="' + esc(t[0]) + '">' + esc(t[1]) + '</button>';
      }).join('') +
      '</nav>' +
      '<div class="bts-row">' +
      '<button type="button" class="bts-btn bts-btn--sm" id="btsThemeBtn">' + (getTheme() === 'dark' ? '☀ Light' : '☾ Dark') + '</button>' +
      (isEmbed || inShell ? '' : '<a class="bts-btn bts-btn--sm" href="../">← Assimilis</a>') +
      '</div></header>';
  }

  function renderConvertTab() {
    var modes = (lib.modes && lib.modes.length) ? lib.modes : [
      { id: 'full', title: '1. Full Conversion (Default)', output: 'Complete skill folder with SKILL.md, chapters/, glossary, patterns, cheatsheet' },
      { id: 'analyze', title: '2. Analyze Only', output: 'Structured extraction report without generating skill files' },
      { id: 'from_analysis', title: '3. Generate from Prior Analysis', output: 'Skill files synthesized from existing analysis notes' },
      { id: 'update', title: '4. Update / Fold-in (Existing Skill)', output: 'Merge new source chapters into an existing skill' }
    ];
    var skills = (state.data && state.data.skills) || [];
    var mascot = state.busy
      ? ((lib.assets && lib.assets.casting) || 'vendor/book-to-skill/assets/booklin-casting.png')
      : ((lib.assets && lib.assets.booklin) || 'vendor/book-to-skill/assets/booklin.png');

    return '<div class="bts-grid">' +
      '<div class="bts-card">' +
      '<div class="bts-mascot"><img src="' + esc(mascot) + '" alt="Booklin"><div><strong>' +
      (state.busy ? esc(state.busyLabel) : 'Extract Structure, Not Summaries') +
      '</strong><div class="bts-muted">Supports PDF, EPUB, DOCX, HTML, Markdown, TXT, RTF, and Calibre ebooks. Invisible Unicode controls are stripped automatically.</div></div></div>' +
      '<div class="bts-drop">' +
      '<div><strong>' + (state.filename ? esc(state.filename) + ' (' + esc(state.fileSizeLabel || 'text') + ')' : 'Choose a book or document file') + '</strong>' +
      '<div class="bts-muted">Max 25 MB · ' + esc((lib.supportedExtensions || []).join(' ')) + '</div></div>' +
      '<label class="bts-btn bts-btn--primary" style="cursor:pointer">Browse File<input type="file" id="btsFileInput" hidden accept=".pdf,.epub,.docx,.html,.htm,.xhtml,.md,.markdown,.txt,.rst,.adoc,.rtf,.mobi,.azw,.azw3"></label>' +
      '</div>' +
      '<div class="bts-field"><label>Or Paste Book / Article / Notes Text</label>' +
      '<textarea class="bts-textarea" id="btsPasteInput" placeholder="Chapter 1: Introduction\nPaste book chapters, whitepapers, docs, or structured technical notes...">' + esc(state.pastedText) + '</textarea></div>' +
      (state.mode === 'from_analysis'
        ? '<div class="bts-field"><label>Prior Analysis Notes (Mode 3)</label><textarea class="bts-textarea" id="btsPriorInput" placeholder="Paste prior Analyze Only report...">' + esc(state.priorAnalysis) + '</textarea></div>'
        : '') +
      '</div>' +
      '<div class="bts-card">' +
      '<h3>Conversion Settings</h3>' +
      '<div class="bts-field"><label>Operation Mode</label><select class="bts-select" id="btsModeSelect">' +
      modes.map(function (m) {
        return '<option value="' + esc(m.id) + '"' + (state.mode === m.id ? ' selected' : '') + '>' + esc(m.title) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="bts-field"><label>Content Profile (Step 1.5)</label><select class="bts-select" id="btsTypeSelect">' +
      '<option value="text"' + (state.bookType === 'text' ? ' selected' : '') + '>Text-heavy prose (business, strategy, narrative)</option>' +
      '<option value="technical"' + (state.bookType === 'technical' ? ' selected' : '') + '>Technical (code, formulas, tables, diagrams)</option>' +
      '</select></div>' +
      '<div class="bts-field"><label>Skill Title</label><input class="bts-input" id="btsTitleInput" value="' + esc(state.title) + '" placeholder="e.g. Clean Architecture Principles"></div>' +
      (state.mode === 'update'
        ? '<div class="bts-field"><label>Target Existing Skill to Fold-In</label><select class="bts-select" id="btsTargetSlugSelect">' +
          (skills.map(function (s) { return '<option value="' + esc(s.slug) + '"' + (state.targetSlug === s.slug ? ' selected' : '') + '>' + esc(s.slug) + ' — ' + esc(s.title) + '</option>'; }).join('') || '<option value="">No existing skills yet</option>') +
          '</select></div>'
        : '<div class="bts-field"><label>Skill Slug (optional)</label><input class="bts-input" id="btsSlugInput" value="' + esc(state.slug) + '" placeholder="e.g. clean-architecture"></div>') +
      '<div class="bts-field"><label>Focus / Audience Guidance (optional)</label><input class="bts-input" id="btsFocusInput" value="' + esc(state.focusNotes) + '" placeholder="e.g. Focus on distributed systems trade-offs and code review rules"></div>' +
      '<div class="bts-row">' +
      '<button type="button" class="bts-btn" id="btsExtractBtn"' + (state.busy ? ' disabled' : '') + '>1. Extract Text Only</button>' +
      '<button type="button" class="bts-btn" id="btsAnalyzeBtn"' + (state.busy ? ' disabled' : '') + '>2. Analyze Frameworks</button>' +
      '<button type="button" class="bts-btn bts-btn--primary" id="btsConvertBtn"' + (state.busy ? ' disabled' : '') + '>' + (state.mode === 'update' ? '4. Update / Fold-In Skill' : '3. Generate Agent Skill') + '</button>' +
      '</div>' +
      '</div></div>';
  }

  function renderChaptersTab() {
    var jobs = (state.data && state.data.jobs) || [];
    var active = jobs.find(function (j) { return j.job_id === state.activeJobId; }) || jobs[0];
    if (!active) {
      return '<div class="bts-card"><h3>No Extractions Yet</h3><div class="bts-muted">Upload a PDF/EPUB/DOCX/MD or paste text in the Convert tab to inspect extracted chapters and token metrics.</div></div>';
    }
    var chapters = active.chapter_summaries || [];
    return '<div class="bts-kpis">' +
      '<div class="bts-kpi"><b>' + esc(active.extraction_method || '-') + '</b><span>Extractor</span></div>' +
      '<div class="bts-kpi"><b>' + esc(String(active.words || 0)) + '</b><span>Words</span></div>' +
      '<div class="bts-kpi"><b>~' + esc(String(active.estimated_tokens || 0)) + '</b><span>Est. Tokens</span></div>' +
      '<div class="bts-kpi"><b>' + esc(String(active.chapters_detected || chapters.length)) + '</b><span>Chapters (' + esc(active.chapters_method || '-') + ')</span></div>' +
      '<div class="bts-kpi"><b>' + (active.has_toc ? 'Yes' : 'No') + '</b><span>ToC Detected</span></div>' +
      '</div>' +
      '<div class="bts-grid">' +
      '<div class="bts-card"><h3>Extraction Jobs</h3><div class="bts-list">' +
      jobs.map(function (j) {
        return '<div class="bts-item' + (j.job_id === active.job_id ? ' is-selected' : '') + '" data-job="' + esc(j.job_id) + '" style="cursor:pointer">' +
          '<div><strong>' + esc(j.title || j.filename) + '</strong><div class="bts-muted">' + esc(j.filename) + ' · ' + esc(j.extraction_method) + ' · sha ' + esc(String(j.sha256 || '').slice(0, 10)) + '</div></div>' +
          '<button type="button" class="bts-btn bts-btn--sm bts-btn--primary" data-convert-job="' + esc(j.job_id) + '">Convert</button></div>';
      }).join('') +
      '</div></div>' +
      '<div class="bts-card"><h3>Detected Chapters (' + chapters.length + ')</h3><div class="bts-list">' +
      chapters.map(function (ch) {
        return '<div class="bts-item"><div><strong>' + esc(ch.title) + '</strong><div class="bts-muted">Lines ' + ch.start_line + '–' + ch.end_line + ' · ' + ch.words + ' words</div><div class="bts-muted" style="margin-top:4px">' + esc((ch.preview || '').slice(0, 180)) + '</div></div></div>';
      }).join('') +
      '</div></div></div>' +
      ((active.analysis_report || state.analysisText)
        ? '<div class="bts-card"><h3>Mode 2 — Extraction Analysis Report</h3><pre class="bts-pre">' + esc(active.analysis_report || state.analysisText) + '</pre></div>'
        : '');
  }

  function renderSkillsTab() {
    var skills = (state.data && state.data.skills) || [];
    if (!skills.length) {
      return '<div class="bts-card"><h3>No Generated Skills Yet</h3><div class="bts-muted">Convert a document to produce SKILL.md, chapters/*.md, glossary.md, patterns.md, and cheatsheet.md.</div></div>';
    }
    var active = skills.find(function (s) { return s.slug === state.activeSkillSlug; }) || skills[0];
    var files = (state.skillDetail && state.skillDetail.files) || [];
    var validOk = active.validation && active.validation.ok;
    var scanClean = active.security_scan && active.security_scan.clean;

    return '<div class="bts-grid">' +
      '<div class="bts-card"><h3>Generated Skills (' + skills.length + ')</h3><div class="bts-list">' +
      skills.map(function (s) {
        return '<div class="bts-item' + (s.slug === active.slug ? ' is-selected' : '') + '" data-skill="' + esc(s.slug) + '" style="cursor:pointer">' +
          '<div><strong>' + esc(s.slug) + '</strong> <span class="bts-tag ' + (s.validation && s.validation.ok ? 'bts-tag--ok' : 'bts-tag--err') + '">' + (s.validation && s.validation.ok ? 'Valid' : 'Errors') + '</span> ' +
          (s.installed ? '<span class="bts-tag bts-tag--ok">Hermes Installed</span>' : '') +
          '<div class="bts-muted">' + esc(s.title) + ' · ' + s.file_count + ' files · ' + s.chapter_count + ' chapters</div></div>' +
          '<div class="bts-row"><button type="button" class="bts-btn bts-btn--sm" data-install="' + esc(s.slug) + '">Install</button>' +
          '<button type="button" class="bts-btn bts-btn--sm" data-zip="' + esc(s.slug) + '">Zip</button>' +
          '<button type="button" class="bts-btn bts-btn--sm" data-del-skill="' + esc(s.slug) + '">×</button></div></div>';
      }).join('') +
      '</div></div>' +
      '<div class="bts-card">' +
      '<div class="bts-row" style="justify-content:space-between"><h3>' + esc(active.title) + ' (<code>' + esc(active.slug) + '</code>)</h3>' +
      '<div class="bts-row"><span class="bts-tag ' + (validOk ? 'bts-tag--ok' : 'bts-tag--err') + '">' + (validOk ? '6/6 Hosts Valid' : 'Validation Error') + '</span>' +
      '<span class="bts-tag ' + (scanClean ? 'bts-tag--ok' : 'bts-tag--warn') + '">' + (scanClean ? 'Scan Clean' : (active.security_scan.finding_count + ' Advisories')) + '</span>' +
      '<button type="button" class="bts-btn bts-btn--sm bts-btn--primary" id="btsInstallActiveBtn">Install to Hermes</button></div></div>' +
      '<div class="bts-tabs">' +
      files.map(function (f) {
        return '<button type="button" class="bts-tab' + (f.path === state.activeFilePath ? ' is-active' : '') + '" data-file="' + esc(f.path) + '">' + esc(f.path) + '</button>';
      }).join('') +
      '</div>' +
      '<textarea class="bts-textarea" id="btsEditorInput" style="min-height:360px">' + esc(state.editorDraft) + '</textarea>' +
      '<div class="bts-row" style="justify-content:space-between"><span class="bts-muted">' + esc(state.activeFilePath) + (state.editorDirty ? ' · unsaved changes' : '') + '</span>' +
      '<button type="button" class="bts-btn bts-btn--primary" id="btsSaveFileBtn">Save &amp; Re-Validate</button></div>' +
      '</div></div>';
  }

  function renderValidateTab() {
    var skills = (state.data && state.data.skills) || [];
    var active = skills.find(function (s) { return s.slug === state.activeSkillSlug; }) || skills[0];
    if (!active) {
      return '<div class="bts-card"><h3>No Skill Selected</h3><div class="bts-muted">Generate a skill first to inspect upstream validate_skill.py (6 host lenses) and scan_generated_skill.py results.</div></div>';
    }
    var lenses = (active.validation && active.validation.lenses) || {};
    var scan = active.security_scan || {};
    return '<div class="bts-grid">' +
      '<div class="bts-card"><h3>validate_skill.py — Host Compatibility Matrix (' + esc(active.slug) + ')</h3><div class="bts-list">' +
      Object.keys(lenses).map(function (k) {
        var lr = lenses[k];
        return '<div class="bts-item"><div><strong>' + esc(lr.label) + '</strong> <code>--lens ' + esc(k) + '</code>' +
          (lr.errors.length ? '<div class="bts-muted" style="color:var(--bts-err)">' + esc(lr.errors.join('; ')) + '</div>' : '') +
          (lr.warnings.length ? '<div class="bts-muted">' + esc(lr.warnings.join('; ')) + '</div>' : '') +
          '</div><span class="bts-tag ' + (lr.ok ? 'bts-tag--ok' : 'bts-tag--err') + '">' + (lr.ok ? 'PASS' : 'ERROR') + '</span></div>';
      }).join('') +
      '</div></div>' +
      '<div class="bts-card"><h3>scan_generated_skill.py — Prompt-Injection &amp; Authority Audit</h3>' +
      '<div class="bts-mascot"><img src="' + esc(scan.clean ? ((lib.assets && lib.assets.celebrating) || '') : ((lib.assets && lib.assets.confused) || '')) + '" alt="Scan status"><div><strong>' +
      (scan.clean ? 'Scan Passed — Zero Injection or Authority Findings' : esc(String(scan.finding_count)) + ' Advisory Finding(s)') +
      '</strong><div class="bts-muted">Reuses book_to_skill.sanitize.is_invisible_codepoint and scans SKILL.md, supporting files, and chapters/.</div></div></div>' +
      ((scan.findings && scan.findings.length)
        ? '<div class="bts-list">' + scan.findings.map(function (f) {
            return '<div class="bts-item"><div><strong>' + esc(f.path) + ':' + f.line + '</strong> [' + esc(f.rule_id) + '] — ' + esc(f.message) + '</div></div>';
          }).join('') + '</div>'
        : '') +
      '</div></div>';
  }

  function renderDepsTab() {
    var deps = (state.data && state.data.dependencies) || [];
    return '<div class="bts-card"><h3>Upstream Extractor Dependency Readiness (book_to_skill.dependencies)</h3>' +
      '<div class="bts-muted">Source: ' + esc((lib.source && lib.source.repo) || 'wearecyberrock/book-to-skill') + ' · commit ' + esc(String((lib.source && lib.source.commit) || '').slice(0, 12)) + '</div>' +
      '<div class="bts-list">' +
      deps.map(function (g) {
        var parts = [].concat(
          (g.python || []).map(function (p) { return (p.available ? '✓ ' : '✗ ') + p.package; }),
          (g.system || []).map(function (s) { return (s.available ? '✓ ' : '✗ ') + s.command; })
        );
        return '<div class="bts-item"><div><strong>' + esc(g.label) + '</strong><div class="bts-muted">' + esc(parts.join(' · ')) + (g.note ? ' — ' + esc(g.note) : '') + '</div></div>' +
          '<span class="bts-tag ' + (g.ready ? 'bts-tag--ok' : (g.required ? 'bts-tag--err' : 'bts-tag--warn')) + '">' +
          (g.ready ? 'Ready' : (g.required ? 'Missing' : 'Fallback Ready')) + '</span></div>';
      }).join('') +
      '</div></div>';
  }

  function bindEvents() {
    document.querySelectorAll('[data-tab]').forEach(function (el) {
      el.onclick = function () { state.tab = el.getAttribute('data-tab'); render(); };
    });
    var themeBtn = document.getElementById('btsThemeBtn');
    if (themeBtn) themeBtn.onclick = function () { setTheme(getTheme() === 'dark' ? 'light' : 'dark'); };

    var fileIn = document.getElementById('btsFileInput');
    if (fileIn) fileIn.onchange = function () { if (fileIn.files && fileIn.files[0]) handleFileSelect(fileIn.files[0]); };

    var pasteIn = document.getElementById('btsPasteInput');
    if (pasteIn) pasteIn.oninput = function () { state.pastedText = pasteIn.value; };

    var priorIn = document.getElementById('btsPriorInput');
    if (priorIn) priorIn.oninput = function () { state.priorAnalysis = priorIn.value; };

    var modeSel = document.getElementById('btsModeSelect');
    if (modeSel) modeSel.onchange = function () { state.mode = modeSel.value; render(); };

    var typeSel = document.getElementById('btsTypeSelect');
    if (typeSel) typeSel.onchange = function () { state.bookType = typeSel.value; };

    var titleIn = document.getElementById('btsTitleInput');
    if (titleIn) titleIn.oninput = function () { state.title = titleIn.value; };

    var slugIn = document.getElementById('btsSlugInput');
    if (slugIn) slugIn.oninput = function () { state.slug = slugIn.value; };

    var targetSel = document.getElementById('btsTargetSlugSelect');
    if (targetSel) targetSel.onchange = function () { state.targetSlug = targetSel.value; };

    var focusIn = document.getElementById('btsFocusInput');
    if (focusIn) focusIn.oninput = function () { state.focusNotes = focusIn.value; };

    var extractBtn = document.getElementById('btsExtractBtn');
    if (extractBtn) extractBtn.onclick = runExtract;

    var analyzeBtn = document.getElementById('btsAnalyzeBtn');
    if (analyzeBtn) analyzeBtn.onclick = runAnalyze;

    var convertBtn = document.getElementById('btsConvertBtn');
    if (convertBtn) convertBtn.onclick = runConvert;

    document.querySelectorAll('[data-job]').forEach(function (el) {
      el.onclick = function (ev) {
        if (ev.target && ev.target.hasAttribute('data-convert-job')) return;
        state.activeJobId = el.getAttribute('data-job');
        render();
      };
    });
    document.querySelectorAll('[data-convert-job]').forEach(function (el) {
      el.onclick = function (ev) {
        ev.stopPropagation();
        state.activeJobId = el.getAttribute('data-convert-job');
        runConvert();
      };
    });
    document.querySelectorAll('[data-skill]').forEach(function (el) {
      el.onclick = function (ev) {
        if (ev.target && (ev.target.hasAttribute('data-install') || ev.target.hasAttribute('data-zip') || ev.target.hasAttribute('data-del-skill'))) return;
        openSkill(el.getAttribute('data-skill'));
      };
    });
    document.querySelectorAll('[data-install]').forEach(function (el) {
      el.onclick = function (ev) { ev.stopPropagation(); installSkill(el.getAttribute('data-install')); };
    });
    document.querySelectorAll('[data-zip]').forEach(function (el) {
      el.onclick = function (ev) { ev.stopPropagation(); exportZip(el.getAttribute('data-zip')); };
    });
    document.querySelectorAll('[data-del-skill]').forEach(function (el) {
      el.onclick = function (ev) { ev.stopPropagation(); deleteSkill(el.getAttribute('data-del-skill')); };
    });
    document.querySelectorAll('[data-file]').forEach(function (el) {
      el.onclick = function () {
        var path = el.getAttribute('data-file');
        var found = ((state.skillDetail && state.skillDetail.files) || []).find(function (f) { return f.path === path; });
        state.activeFilePath = path;
        state.editorDraft = found ? found.content : '';
        state.editorDirty = false;
        render();
      };
    });
    var editorIn = document.getElementById('btsEditorInput');
    if (editorIn) editorIn.oninput = function () { state.editorDraft = editorIn.value; state.editorDirty = true; };

    var saveBtn = document.getElementById('btsSaveFileBtn');
    if (saveBtn) saveBtn.onclick = saveEditedFile;

    var instBtn = document.getElementById('btsInstallActiveBtn');
    if (instBtn) instBtn.onclick = function () { installSkill(state.activeSkillSlug); };
  }

  function render() {
    var root = document.getElementById('root');
    if (!root) return;
    var body = state.loading
      ? '<div class="bts-card">Loading book-to-skill studio…</div>'
      : (state.tab === 'chapters'
          ? renderChaptersTab()
          : state.tab === 'skills'
            ? renderSkillsTab()
            : state.tab === 'validate'
              ? renderValidateTab()
              : state.tab === 'deps'
                ? renderDepsTab()
                : renderConvertTab());

    root.innerHTML =
      '<div class="bts-app">' +
      renderHeader() +
      '<main class="bts-body">' +
      (state.toast ? '<div class="bts-card" style="border-color:var(--bts-ok)"><strong>✓ ' + esc(state.toast) + '</strong></div>' : '') +
      (state.error ? '<div class="bts-err-box">' + esc(state.error) + '</div>' : '') +
      body +
      '</main></div>';
    bindEvents();
  }

  if (chan) {
    chan.onmessage = function (ev) {
      var msg = ev && ev.data;
      if (!msg || msg.source === 'standalone') return;
      if (msg.refresh) loadState();
    };
  }

  loadState();
})();
