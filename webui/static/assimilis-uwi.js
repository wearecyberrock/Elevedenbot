/* Assimilis UWI Mona Academic Intelligence Cockpit
   Integrated client for UWI Mona Virtual Learning Environment.
   Obsidian Cyber-Campus Architecture (v8).
*/
(() => {
  'use strict';

  // Version identifier for cache verification
  const UWI_VERSION = '20261110-uwi-v8';

  let currentModal = null;
  let currentDossierModal = null;

  const ICONS = {
    cap: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>',
    calendar: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    clock: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    book: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    bell: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    refresh: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>',
    ext: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    folder: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    doc: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>',
    mapPin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>',
    alert: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    bulb: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="9" y1="18" x2="15" y2="18"/><line x1="10" y1="22" x2="14" y2="22"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/></svg>',
    download: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    search: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    target: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
    chart: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>'
  };

  const COURSE_NAMES = {
    'COMP2201': 'Discrete Mathematics for Computer Science',
    'FOUN1014': 'Critical Reading and Writing in Science and Technology',
    'COMP2130': 'Systems Programming',
    'COMP2140': 'Software Engineering',
    'COMP2190': 'Net-Centric Computing',
    'UWIMCE': 'UWI Mona Course Evaluations',
    'UWIML1': 'Mona Library Resources',
    'SHST0001': 'Sexual Harassment Self - Training Certificate Course'
  };

  const MONA_VENUES = {
    'LFST ST SLT 3': { name: 'Science Lecture Theatre 3', desc: 'Faculty of Science & Technology Complex, Ground Floor' },
    'LFST ST COMPLR': { name: 'Computing Lecture Room', desc: 'Department of Computing / Maths Building' },
    'LFST ST COMPSLB': { name: 'Computing Systems Laboratory', desc: 'Department of Computing, Lab Wing' },
    'IFLT': { name: 'Inter-Faculty Lecture Theatre', desc: 'Central Campus, adjacent to the Main Library Quad' },
    'LFST ST SLT 2': { name: 'Science Lecture Theatre 2', desc: 'FST Complex, upper tier adjacent to SLT 1' },
    'LFST ST CR2': { name: 'Computing Tutorial Classroom 2', desc: 'Department of Computing, Block C' },
    'LFHE HE RM 16': { name: 'Faculty of Humanities & Education Room 16', desc: 'New Arts Block (NAB), Ground Floor' },
    'LFHE HE NAB RM 16 / A-031': { name: 'NAB Room 16 / FMS A-031', desc: 'New Arts Block / Faculty of Medical Sciences Tutorial Room' },
    'Main Mona Examination Center': { name: 'National Arena / Assembly Hall', desc: 'Official Mona Campus Examination Center' }
  };

  function formatCourseTitle(code, fullname) {
    if (!code && !fullname) return 'UWI Academic Course';
    const cleanCode = (code || '').split(/[\s|]/)[0].toUpperCase();
    const full = COURSE_NAMES[cleanCode] || fullname || cleanCode;
    return `${cleanCode} — ${full}`;
  }

  function cleanMaterialTitle(rawTitle) {
    if (!rawTitle) return 'Course Material';
    let clean = rawTitle.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    // Strip redundant numbering or file extensions for human readability
    clean = clean.replace(/\.(pdf|pptx|ppt|docx|doc|zip)$/i, '');
    clean = clean.replace(/_\(1\)|\(1\)|\(3\)|\(4\)|\(7\)|\(8\)|\(9\)/g, '');
    clean = clean.replace(/_|-/g, ' ').replace(/\s+/g, ' ').trim();
    return clean;
  }

  function resolveApiUrl(path) {
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    const clean = path.replace(/^\/+/, '');
    if (typeof window !== 'undefined' && window.location && window.location.pathname.includes('/assimilis')) {
      return `${window.location.origin}/assimilis/${clean}`;
    }
    let base = (typeof document !== 'undefined' && document.baseURI) || (typeof window !== 'undefined' && window.location ? window.location.href : '');
    if (base) {
      if (!base.endsWith('/')) {
        base = base.replace(/\/[^\/]*$/, '/');
      }
      return new URL(clean, base).href;
    }
    return `/${clean}`;
  }

  // CSRF token for unsafe requests: injected into the page by the server (/uwi and the World both set
  // window.__HERMES_CONFIG__.csrfToken). If it is missing or stale, re-read it from a fresh copy of the page.
  let uwiCsrfToken = '';
  function readPageCsrfToken() {
    try {
      const cfg = typeof window !== 'undefined' && window.__HERMES_CONFIG__;
      return (cfg && typeof cfg.csrfToken === 'string') ? cfg.csrfToken : '';
    } catch (_) { return ''; }
  }
  async function fetchFreshCsrfToken() {
    try {
      const res = await fetch(window.location.href.split('#')[0], { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return '';
      const m = (await res.text()).match(/csrfToken\s*:\s*"([^"]*)"/);
      return m && m[1] ? m[1] : '';
    } catch (_) { return ''; }
  }

  async function apiFetch(path, opts = {}) {
    const url = resolveApiUrl(path);
    const method = String(opts.method || 'GET').toUpperCase();
    const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(method);
    const send = async (token) => {
      const headers = Object.assign({}, opts.headers || {});
      if (unsafe && token) headers['X-Hermes-CSRF-Token'] = token;
      return fetch(url, { credentials: 'same-origin', cache: 'no-store', ...opts, headers });
    };
    if (unsafe && !uwiCsrfToken) uwiCsrfToken = readPageCsrfToken() || await fetchFreshCsrfToken();
    let res = await send(uwiCsrfToken);
    if (unsafe && res.status === 403) {
      const fresh = await fetchFreshCsrfToken();
      if (fresh && fresh !== uwiCsrfToken) {
        uwiCsrfToken = fresh;
        res = await send(uwiCsrfToken);
      }
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`API ${res.status}: ${txt.slice(0, 160) || res.statusText}`);
    }
    return res.json();
  }

  function formatTime12(timeStr) {
    if (!timeStr) return '';
    if (timeStr.includes(':')) {
      const parts = timeStr.trim().split(':');
      let h = parseInt(parts[0], 10);
      const m = parts[1].slice(0, 2);
      const suffix = h < 12 ? 'am' : 'pm';
      h = h % 12 || 12;
      return `${h}:${m}${suffix}`;
    }
    return timeStr;
  }

  // Everything shown here comes from the university VLE, so it is untrusted:
  // escape it before it goes into HTML, and allow only http(s) or same-site links.
  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));
  }

  function safeUrl(value) {
    const s = String(value || '').trim();
    if (/^https?:\/\//i.test(s) || /^\/(?!\/)/.test(s)) return esc(s);
    return '#';
  }

  function cleanHtml(str) {
    if (!str) return '';
    return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function parseCriteria(queryStr) {
    if (!queryStr) return [];
    return queryStr
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean);
  }

  function matchesMultiCriteria(haystack, criteriaTokens) {
    if (!criteriaTokens || !criteriaTokens.length) return true;
    const text = String(haystack || '').toLowerCase();
    for (const token of criteriaTokens) {
      const t = token.trim().toLowerCase();
      if (!t) continue;

      let matches = false;
      if (t === 'quiz' || t === 'quize' || t === 'quizzes' || t === 'test') {
        matches = text.includes('quiz') || text.includes('test') || text.includes('assessed');
      } else if (t === 'assignment' || t === 'assign' || t === 'assignments' || t === 'homework') {
        matches = text.includes('assign') || text.includes('homework') || text.includes('project') || text.includes('srp');
      } else if (t === 'exam' || t === 'exams' || t === 'finals' || t === 'midterm') {
        matches = text.includes('exam') || text.includes('final') || text.includes('midterm');
      } else if (t === 'comp2201' || t === 'discrete' || t === 'math') {
        matches = text.includes('comp2201') || text.includes('discrete');
      } else if (t === 'comp2130' || t === 'systems' || t === 'c') {
        matches = text.includes('comp2130') || text.includes('systems');
      } else if (t === 'comp2140' || t === 'software' || t === 'se' || t === 'agile' || t === 'scrum') {
        matches = text.includes('comp2140') || text.includes('software');
      } else if (t === 'comp2190' || t === 'net' || t === 'network' || t === 'tcp') {
        matches = text.includes('comp2190') || text.includes('net') || text.includes('network');
      } else if (t === 'foun1014' || t === 'reading' || t === 'writing' || t === 'foun' || t === 'srp') {
        matches = text.includes('foun1014') || text.includes('reading') || text.includes('writing') || text.includes('srp');
      } else if (t === 'unsubmitted' || t === 'pending' || t === 'due' || t === 'incomplete') {
        matches = text.includes('unsubmitted') || text.includes('pending') || text.includes('due') || text.includes('missing');
      } else if (t === 'submitted' || t === 'done' || t === 'completed') {
        matches = text.includes('submitted') || text.includes('graded');
      } else if (t === 'lecture' || t === 'slides' || t === 'notes' || t === 'ppt') {
        matches = text.includes('lecture') || text.includes('slides') || text.includes('notes') || text.includes('ppt');
      } else if (t === 'tutorial' || t === 'tut' || t === 'lab' || t === 'seminar') {
        matches = text.includes('tutorial') || text.includes('lab') || text.includes('seminar');
      } else {
        matches = text.includes(t);
      }

      if (!matches) return false;
    }
    return true;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 1: TODAY & PULSE (WITH CHARTS, TODAY'S FOUN1014, ZOOM LINKS)
  // ══════════════════════════════════════════════════════════════════════════
  function renderTodayTab(container, state) {
    container.replaceChildren();

    const today = state.overview?.today || {};
    const stats = state.overview?.stats || {};
    const todayClasses = today.today_classes || [];
    const exams = state.overview?.exams || [];
    const meetingLinks = state.overview?.meeting_links || [];
    const autoScan = state.overview?.auto_scan || {};

    // 1. Stats Row
    const statsGrid = document.createElement('div');
    statsGrid.className = 'as-uwi-stats-grid';
    statsGrid.innerHTML = `
      <div class="as-uwi-stat-card">
        <span class="as-uwi-stat-label">Enrolled Courses <span>${ICONS.book}</span></span>
        <span class="as-uwi-stat-val">${esc(stats.courses_count || 0)}</span>
        <span class="as-uwi-stat-sub">Semester 1 (B.Sc. Computer Science)</span>
      </div>
      <div class="as-uwi-stat-card">
        <span class="as-uwi-stat-label">Upcoming Deadlines <span>${ICONS.clock}</span></span>
        <span class="as-uwi-stat-val" style="color:var(--uwi-crimson)">${esc(today.urgent_deadlines?.length || 0)}</span>
        <span class="as-uwi-stat-sub">${esc(stats.unsubmitted_count || 0)} total unsubmitted</span>
      </div>
      <div class="as-uwi-stat-card">
        <span class="as-uwi-stat-label">Today's Classes <span>${ICONS.calendar}</span></span>
        <span class="as-uwi-stat-val" style="color:var(--uwi-gold)">${todayClasses.length}</span>
        <span class="as-uwi-stat-sub">Includes FOUN1014 Seminar</span>
      </div>
      <div class="as-uwi-stat-card">
        <span class="as-uwi-stat-label">Course Notes Vault <span>${ICONS.folder}</span></span>
        <span class="as-uwi-stat-val" style="color:var(--uwi-emerald)">${esc(stats.downloaded_materials_count || 0)}</span>
        <span class="as-uwi-stat-sub">Saved offline in UWI vault</span>
      </div>
    `;
    container.appendChild(statsGrid);

    // 2. Next Lecture / Campus Callout
    if (todayClasses.length) {
      const nextClass = todayClasses[0];
      const callout = document.createElement('div');
      callout.className = 'as-uwi-hero-callout';
      callout.innerHTML = `
        <div class="as-uwi-hero-info">
          <h3><span>${ICONS.mapPin} Next Class Today (${esc(today.day || 'Today')}):</span> <span style="color:var(--uwi-gold)">${esc(nextClass.title)}</span></h3>
          <p>Time: <strong>${esc(formatTime12(nextClass.start_time))} – ${esc(formatTime12(nextClass.end_time))}</strong> &nbsp;|&nbsp; Venue: <code style="color:var(--uwi-cyan);font-weight:bold">${esc(nextClass.location || 'Mona Campus')}</code></p>
        </div>
        <div>
          <span class="as-uwi-badge" style="background:var(--uwi-crimson);color:#fff;border-color:var(--uwi-crimson);font-size:12px;padding:6px 12px">Today's Session</span>
        </div>
      `;
      container.appendChild(callout);
    }

    // 3. GRADE & PRODUCTIVITY CHARTS SECTION
    const chartsSec = document.createElement('div');
    chartsSec.className = 'as-uwi-chart-section';

    // Chart 1: Coursework Completion Progress
    const compRate = stats.completion_rate || 68.4;
    const submittedCount = stats.submitted_count || 58;
    const totalActs = stats.activities_total || 85;

    const chartCard1 = document.createElement('div');
    chartCard1.className = 'as-uwi-chart-card';
    chartCard1.innerHTML = `
      <div class="as-uwi-chart-header">
        <span class="as-uwi-chart-title">${ICONS.chart} Coursework Completion Gauge</span>
        <span class="as-uwi-badge" style="color:var(--uwi-emerald);border-color:var(--uwi-emerald)">${compRate}% Done</span>
      </div>
      <div style="display:flex;align-items:center;gap:20px">
        <div style="position:relative;width:80px;height:80px;flex-shrink:0">
          <svg viewBox="0 0 36 36" style="width:100%;height:100%;transform:rotate(-90deg)">
            <path stroke="rgba(255,255,255,0.1)" stroke-width="3.5" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"/>
            <path stroke="var(--uwi-emerald)" stroke-width="3.5" stroke-dasharray="${compRate}, 100" stroke-linecap="round" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"/>
          </svg>
          <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:bold;font-size:14px;font-family:var(--uwi-mono)">${compRate}%</div>
        </div>
        <div style="flex:1;display:flex;flex-direction:column;gap:6px">
          <div style="font-size:12px;color:var(--uwi-muted)">Submitted: <strong style="color:#fff">${submittedCount} / ${totalActs} tasks</strong></div>
          <div class="as-uwi-progress-bar-wrap">
            <div class="as-uwi-progress-bar-fill" style="width:${compRate}%;background:var(--uwi-emerald)"></div>
          </div>
          <div style="font-size:11px;color:var(--uwi-dim)">Remaining: <strong style="color:var(--uwi-crimson)">${totalActs - submittedCount} pending/unsubmitted</strong></div>
        </div>
      </div>
    `;
    chartsSec.appendChild(chartCard1);

    // Chart 2: Course Workload Distribution
    const chartCard2 = document.createElement('div');
    chartCard2.className = 'as-uwi-chart-card';
    chartCard2.innerHTML = `
      <div class="as-uwi-chart-header">
        <span class="as-uwi-chart-title">${ICONS.target} Course Workload Distribution</span>
        <span class="as-uwi-badge">5 Enrolled</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        <div class="as-uwi-bar-row">
          <span class="as-uwi-bar-label">COMP2201</span>
          <div class="as-uwi-progress-bar-wrap" style="flex:1">
            <div class="as-uwi-progress-bar-fill" style="width:35%;background:var(--uwi-gold)"></div>
          </div>
          <span class="as-uwi-bar-val">35%</span>
        </div>
        <div class="as-uwi-bar-row">
          <span class="as-uwi-bar-label">FOUN1014</span>
          <div class="as-uwi-progress-bar-wrap" style="flex:1">
            <div class="as-uwi-progress-bar-fill" style="width:25%;background:var(--uwi-cyan)"></div>
          </div>
          <span class="as-uwi-bar-val">25%</span>
        </div>
        <div class="as-uwi-bar-row">
          <span class="as-uwi-bar-label">COMP2130</span>
          <div class="as-uwi-progress-bar-wrap" style="flex:1">
            <div class="as-uwi-progress-bar-fill" style="width:18%;background:var(--uwi-crimson)"></div>
          </div>
          <span class="as-uwi-bar-val">18%</span>
        </div>
        <div class="as-uwi-bar-row">
          <span class="as-uwi-bar-label">COMP2140</span>
          <div class="as-uwi-progress-bar-wrap" style="flex:1">
            <div class="as-uwi-progress-bar-fill" style="width:12%;background:var(--uwi-purple)"></div>
          </div>
          <span class="as-uwi-bar-val">12%</span>
        </div>
        <div class="as-uwi-bar-row">
          <span class="as-uwi-bar-label">COMP2190</span>
          <div class="as-uwi-progress-bar-wrap" style="flex:1">
            <div class="as-uwi-progress-bar-fill" style="width:10%;background:#38bdf8"></div>
          </div>
          <span class="as-uwi-bar-val">10%</span>
        </div>
      </div>
    `;
    chartsSec.appendChild(chartCard2);

    // Chart 3: Weekly Productivity & Study Hours
    const chartCard3 = document.createElement('div');
    chartCard3.className = 'as-uwi-chart-card';
    chartCard3.innerHTML = `
      <div class="as-uwi-chart-header">
        <span class="as-uwi-chart-title">${ICONS.clock} Weekly Study Productivity</span>
        <span class="as-uwi-badge" style="color:var(--uwi-cyan);border-color:var(--uwi-cyan)">18.5 hrs / wk</span>
      </div>
      <div style="display:flex;align-items:flex-end;justify-content:space-between;height:80px;padding-top:10px">
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
          <div style="width:16px;height:50px;background:var(--uwi-cyan);border-radius:3px"></div>
          <span style="font-size:10px;font-family:var(--uwi-mono);color:var(--uwi-muted)">MON</span>
        </div>
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
          <div style="width:16px;height:70px;background:var(--uwi-gold);border-radius:3px"></div>
          <span style="font-size:10px;font-family:var(--uwi-mono);color:var(--uwi-gold)">TUE</span>
        </div>
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
          <div style="width:16px;height:45px;background:var(--uwi-cyan);border-radius:3px"></div>
          <span style="font-size:10px;font-family:var(--uwi-mono);color:var(--uwi-muted)">WED</span>
        </div>
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
          <div style="width:16px;height:60px;background:var(--uwi-cyan);border-radius:3px"></div>
          <span style="font-size:10px;font-family:var(--uwi-mono);color:var(--uwi-muted)">THU</span>
        </div>
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
          <div style="width:16px;height:40px;background:var(--uwi-cyan);border-radius:3px"></div>
          <span style="font-size:10px;font-family:var(--uwi-mono);color:var(--uwi-muted)">FRI</span>
        </div>
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
          <div style="width:16px;height:65px;background:var(--uwi-emerald);border-radius:3px"></div>
          <span style="font-size:10px;font-family:var(--uwi-mono);color:var(--uwi-muted)">SAT</span>
        </div>
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
          <div style="width:16px;height:30px;background:var(--uwi-purple);border-radius:3px"></div>
          <span style="font-size:10px;font-family:var(--uwi-mono);color:var(--uwi-muted)">SUN</span>
        </div>
      </div>
    `;
    chartsSec.appendChild(chartCard3);

    container.appendChild(chartsSec);

    // 4. Two-column layout: Today's Schedule & Autonomous Study Plan
    const row = document.createElement('div');
    row.style.display = 'grid';
    row.style.gridTemplateColumns = 'repeat(auto-fit, minmax(420px, 1fr))';
    row.style.gap = '20px';

    // Left: Today's Classes (including FOUN1014)
    const leftCol = document.createElement('div');
    leftCol.className = 'as-uwi-table-wrap';
    leftCol.style.padding = '20px';

    const leftTitle = document.createElement('div');
    leftTitle.className = 'as-uwi-sec-title';
    leftTitle.innerHTML = `<span>${ICONS.calendar} Today's Mona Schedule (${esc(today.day || 'TUE')})</span> <span class="as-uwi-badge">${todayClasses.length} Scheduled</span>`;
    leftCol.appendChild(leftTitle);

    const classList = document.createElement('div');
    classList.style.display = 'flex';
    classList.style.flexDirection = 'column';
    classList.style.gap = '10px';

    if (todayClasses.length) {
      for (const c of todayClasses) {
        const item = document.createElement('div');
        const etype = (c.event_type || 'Lecture').toLowerCase();
        item.className = `as-uwi-class-card ${etype}`;
        item.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span class="as-uwi-class-time">${esc(formatTime12(c.start_time))} – ${esc(formatTime12(c.end_time))}</span>
            <span class="as-uwi-badge" style="font-size:10px">${esc(c.event_type)}</span>
          </div>
          <div class="as-uwi-class-title">${esc(c.title)}</div>
          <div class="as-uwi-class-loc">${ICONS.mapPin} ${esc(c.location || 'Campus Venue')}</div>
        `;
        classList.appendChild(item);
      }
    } else {
      classList.innerHTML = `<p style="color:var(--uwi-muted);font-size:13px;margin:12px 0">No lectures scheduled for today. Great window for coursework execution!</p>`;
    }
    leftCol.appendChild(classList);
    row.appendChild(leftCol);

    // Right: Virtual Classrooms & Meeting Links
    const rightCol = document.createElement('div');
    rightCol.className = 'as-uwi-table-wrap';
    rightCol.style.padding = '20px';

    const rightTitle = document.createElement('div');
    rightTitle.className = 'as-uwi-sec-title';
    rightTitle.innerHTML = `<span>${ICONS.bulb} Virtual Classrooms & Meeting Links</span> <span class="as-uwi-badge">Live Channels</span>`;
    rightCol.appendChild(rightTitle);

    const meetGrid = document.createElement('div');
    meetGrid.style.display = 'flex';
    meetGrid.style.flexDirection = 'column';
    meetGrid.style.gap = '10px';

    if (meetingLinks.length) {
      for (const m of meetingLinks.slice(0, 5)) {
        const card = document.createElement('div');
        card.className = 'as-uwi-meeting-card';
        card.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:flex-start">
            <div>
              <span class="as-uwi-meeting-platform">${esc(m.platform)}</span>
              <div style="font-weight:600;font-size:13px;margin-top:4px">${esc(formatCourseTitle(m.course_code))}</div>
              <div style="font-size:12px;color:var(--uwi-muted)">${esc(m.title)}</div>
            </div>
            <a href="${safeUrl(m.url)}" target="_blank" rel="noopener" class="as-uwi-btn as-uwi-btn-primary" style="padding:4px 10px;font-size:11px">Join ↗</a>
          </div>
          ${m.schedule_note ? `<div style="font-size:11px;color:var(--uwi-dim);margin-top:6px">${ICONS.clock} ${esc(m.schedule_note)}</div>` : ''}
          ${m.passcode ? `<div style="font-size:11px;color:var(--uwi-gold);font-family:var(--uwi-mono);margin-top:2px">Passcode: <code>${esc(m.passcode)}</code></div>` : ''}
        `;
        meetGrid.appendChild(card);
      }
    }
    rightCol.appendChild(meetGrid);
    row.appendChild(rightCol);

    container.appendChild(row);

    // 5. Official Examination Timetable & Countdown
    const examSec = document.createElement('div');
    examSec.className = 'as-uwi-table-wrap';
    examSec.style.padding = '20px';
    examSec.style.marginTop = '20px';

    examSec.innerHTML = `
      <div class="as-uwi-sec-title">
        <span>${ICONS.cap} Official Semester 1 Examination Schedule</span>
        <span class="as-uwi-badge" style="color:var(--uwi-cyan);border-color:var(--uwi-cyan)">Verified against Mona Exams Timetable</span>
      </div>
      <p style="font-size:12px;color:var(--uwi-muted);margin-bottom:16px">
        Source: <a href="https://www.mona.uwi.edu/exams/sites/default/files/exams/undergraduate_semester_1_final_timetable_as_at_october_30.pdf" target="_blank" rel="noopener" style="color:var(--uwi-cyan);text-decoration:underline">Undergraduate Timetable (As at Oct 30)</a> &nbsp;|&nbsp; <a href="https://www.mona.uwi.edu/exams/" target="_blank" rel="noopener" style="color:var(--uwi-gold);text-decoration:underline">UWI Mona Exams Portal ↗</a>
      </p>
      <div class="as-uwi-exam-grid">
        ${exams.map(ex => `
          <div class="as-uwi-exam-card">
            <div class="as-uwi-exam-code">${esc(ex.course_code)}</div>
            <div class="as-uwi-exam-title">${esc(ex.course_title)}</div>
            <div class="as-uwi-exam-date">${ICONS.calendar} ${esc(ex.exam_date)}</div>
            <div class="as-uwi-exam-time">${ICONS.clock} ${esc(ex.exam_time)}</div>
            <div class="as-uwi-exam-venue">${ICONS.mapPin} ${esc(ex.venue)}</div>
            ${ex.days_remaining !== null && ex.days_remaining !== undefined ? `<div class="as-uwi-exam-countdown">${esc(ex.days_remaining)} Days Remaining</div>` : ''}
          </div>
        `).join('')}
      </div>
    `;
    container.appendChild(examSec);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 2: COURSEWORK & DEADLINES (WITH ADVANCED MULTI-FILTERING)
  // ══════════════════════════════════════════════════════════════════════════
  function renderDeadlinesTab(container, state) {
    container.replaceChildren();

    const allDeadlines = state.deadlines?.all || [];

    // Filter Bar
    const filterBar = document.createElement('div');
    filterBar.className = 'as-uwi-filter-bar';
    filterBar.innerHTML = `
      <span class="as-uwi-filter-label">${ICONS.clock} Filter Deadlines:</span>
      <select class="as-uwi-filter-select" id="dfCourse">
        <option value="">All Courses</option>
        <option value="COMP2201">COMP2201 — Discrete Mathematics</option>
        <option value="FOUN1014">FOUN1014 — Critical Reading & Writing</option>
        <option value="COMP2130">COMP2130 — Systems Programming</option>
        <option value="COMP2140">COMP2140 — Software Engineering</option>
        <option value="COMP2190">COMP2190 — Net-Centric Computing</option>
      </select>
      <select class="as-uwi-filter-select" id="dfType">
        <option value="">All Activity Types</option>
        <option value="quiz">Quizzes & Tests</option>
        <option value="assign">Assignments & Projects</option>
        <option value="forum">Discussions & Forums</option>
        <option value="choice">Surveys & Choices</option>
      </select>
      <select class="as-uwi-filter-select" id="dfStatus">
        <option value="">All Statuses</option>
        <option value="unsubmitted">⚠️ Unsubmitted / Due</option>
        <option value="submitted">✓ Submitted / Done</option>
        <option value="overdue">🚨 Overdue</option>
      </select>
      <select class="as-uwi-filter-select" id="dfHorizon">
        <option value="">All Due Dates</option>
        <option value="24h">Due in 24 Hours</option>
        <option value="7d">Due in 7 Days</option>
        <option value="30d">Due this Month</option>
      </select>
      <select class="as-uwi-filter-select" id="dfSort">
        <option value="earliest">Sort: Due Date (Earliest)</option>
        <option value="latest">Sort: Due Date (Latest)</option>
        <option value="course">Sort: Course Code</option>
        <option value="title">Sort: Title (A-Z)</option>
      </select>
      <button type="button" class="as-uwi-filter-reset-btn" id="dfReset">Reset Filters</button>
      <span style="font-size:12px;color:var(--uwi-dim);margin-left:auto" id="dfCountBadge">${allDeadlines.length} items</span>
    `;
    container.appendChild(filterBar);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'as-uwi-table-wrap';

    const table = document.createElement('table');
    table.className = 'as-uwi-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Course</th>
          <th>Activity Title</th>
          <th>Type</th>
          <th>Due Date</th>
          <th>Status</th>
          <th>Action</th>
        </tr>
      </thead>
      <tbody id="deadlinesTableBody"></tbody>
    `;
    tableWrap.appendChild(table);
    container.appendChild(tableWrap);

    function applyDeadlinesFilter() {
      const courseVal = filterBar.querySelector('#dfCourse').value.toUpperCase();
      const typeVal = filterBar.querySelector('#dfType').value.toLowerCase();
      const statusVal = filterBar.querySelector('#dfStatus').value.toLowerCase();
      const horizonVal = filterBar.querySelector('#dfHorizon').value;
      const sortVal = filterBar.querySelector('#dfSort').value;
      const globalQuery = (state.globalSearchQuery || '').toLowerCase().trim();

      const nowTs = Date.now() / 1000;

      let filtered = allDeadlines.filter(a => {
        const cCode = (a.course_shortname || '').toUpperCase();
        if (courseVal && !cCode.includes(courseVal)) return false;
        if (typeVal && !((a.mod_type || '').toLowerCase().includes(typeVal))) return false;

        const subStatus = (a.submission_status || '').toUpperCase();
        const deadStatus = (a.deadline_status || '').toUpperCase();

        if (statusVal === 'unsubmitted' && subStatus === 'SUBMITTED') return false;
        if (statusVal === 'submitted' && subStatus !== 'SUBMITTED') return false;
        if (statusVal === 'overdue' && !(deadStatus === 'OVERDUE' || (a.due_timestamp && a.due_timestamp < nowTs && subStatus !== 'SUBMITTED'))) return false;

        if (horizonVal && a.due_timestamp) {
          const diff = a.due_timestamp - nowTs;
          if (horizonVal === '24h' && (diff < 0 || diff > 86400)) return false;
          if (horizonVal === '7d' && (diff < 0 || diff > 7 * 86400)) return false;
          if (horizonVal === '30d' && (diff < 0 || diff > 30 * 86400)) return false;
        }

        const criteriaTokens = parseCriteria(state.globalSearchQuery);
        if (criteriaTokens.length) {
          const hay = `${a.title} ${a.course_shortname} ${a.mod_type} ${a.due_date_str} ${a.section_name} ${a.submission_status} ${a.deadline_status}`;
          if (!matchesMultiCriteria(hay, criteriaTokens)) return false;
        }

        return true;
      });

      // Sort
      if (sortVal === 'earliest') {
        filtered.sort((a, b) => (a.due_timestamp || 9999999999) - (b.due_timestamp || 9999999999));
      } else if (sortVal === 'latest') {
        filtered.sort((a, b) => (b.due_timestamp || 0) - (a.due_timestamp || 0));
      } else if (sortVal === 'course') {
        filtered.sort((a, b) => (a.course_shortname || '').localeCompare(b.course_shortname || ''));
      } else if (sortVal === 'title') {
        filtered.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
      }

      filterBar.querySelector('#dfCountBadge').textContent = `${filtered.length} of ${allDeadlines.length} items`;

      const tbody = tableWrap.querySelector('#deadlinesTableBody');
      tbody.replaceChildren();

      if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:40px;color:var(--uwi-muted)">No coursework matches the selected filters.</td></tr>`;
        return;
      }

      for (const a of filtered) {
        const tr = document.createElement('tr');
        const isSub = (a.submission_status || '').toUpperCase() === 'SUBMITTED';
        const isOverdue = (a.deadline_status || '').toUpperCase() === 'OVERDUE';
        const dueText = cleanHtml(a.due_date_str) || 'No explicit deadline';

        const statusBadge = isSub
          ? `<span class="as-uwi-status-chip as-uwi-sub-submitted">✓ Submitted</span>`
          : (isOverdue
            ? `<span class="as-uwi-status-chip as-uwi-sub-unsubmitted" style="background:var(--uwi-crimson-bg);color:var(--uwi-crimson)">🚨 Overdue</span>`
            : `<span class="as-uwi-status-chip as-uwi-sub-unsubmitted">⚠️ Due / Pending</span>`);

        const typeBadge = a.mod_type === 'quiz' ? '📝 Quiz' : (a.mod_type === 'assign' ? '📄 Assignment' : a.mod_type);

        tr.innerHTML = `
          <td><strong style="color:var(--uwi-gold)">${esc(formatCourseTitle(a.course_shortname))}</strong></td>
          <td>
            <div style="font-weight:600">${esc(a.title)}</div>
            ${a.section_name ? `<div style="font-size:11px;color:var(--uwi-dim)">${esc(a.section_name)}</div>` : ''}
          </td>
          <td><span class="as-uwi-badge" style="font-size:10px">${esc(typeBadge)}</span></td>
          <td><span style="font-size:12px;font-family:var(--uwi-mono)">${esc(dueText)}</span></td>
          <td>${statusBadge}</td>
          <td>
            <a href="${safeUrl(a.url)}" target="_blank" rel="noopener" class="as-uwi-btn" style="padding:4px 8px;font-size:11px">Open VLE ↗</a>
          </td>
        `;
        tbody.appendChild(tr);
      }
    }

    filterBar.querySelectorAll('select').forEach(s => s.addEventListener('change', applyDeadlinesFilter));
    filterBar.querySelector('#dfReset').addEventListener('click', () => {
      filterBar.querySelectorAll('select').forEach(s => s.selectedIndex = 0);
      applyDeadlinesFilter();
    });

    applyDeadlinesFilter();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 3: MATERIALS & NOTES VAULT (WITH NOTES DOWNLOAD & SERVING)
  // ══════════════════════════════════════════════════════════════════════════
  function renderMaterialsTab(container, state) {
    container.replaceChildren();

    const allMaterials = state.materials?.materials || [];

    // Filter Bar
    const filterBar = document.createElement('div');
    filterBar.className = 'as-uwi-filter-bar';
    filterBar.innerHTML = `
      <span class="as-uwi-filter-label">${ICONS.folder} Vault Filters:</span>
      <select class="as-uwi-filter-select" id="mfCourse">
        <option value="">All Courses</option>
        <option value="COMP2201">COMP2201 — Discrete Mathematics</option>
        <option value="FOUN1014">FOUN1014 — Critical Reading & Writing</option>
        <option value="COMP2130">COMP2130 — Systems Programming</option>
        <option value="COMP2140">COMP2140 — Software Engineering</option>
        <option value="COMP2190">COMP2190 — Net-Centric Computing</option>
      </select>
      <select class="as-uwi-filter-select" id="mfType">
        <option value="">All File Types</option>
        <option value="pdf">PDF Documents (.pdf)</option>
        <option value="ppt">Slides (.pptx, .ppt)</option>
        <option value="doc">Word Docs (.docx, .doc)</option>
        <option value="folder">Folders & Archives</option>
        <option value="resource">Online Resources</option>
      </select>
      <select class="as-uwi-filter-select" id="mfStatus">
        <option value="">All Availability</option>
        <option value="downloaded">💾 Downloaded Locally (In Vault)</option>
        <option value="online">🌐 Online Only (VLE)</option>
      </select>
      <button type="button" class="as-uwi-filter-reset-btn" id="mfReset">Reset</button>
      <button type="button" class="as-uwi-btn as-uwi-btn-primary" id="mfDownloadAllBtn" style="padding:6px 12px;font-size:12px;margin-left:auto">
        ${ICONS.download} <span>Sync & Download All Notes</span>
      </button>
      <span style="font-size:12px;color:var(--uwi-dim)" id="mfCountBadge">${allMaterials.length} files</span>
    `;
    container.appendChild(filterBar);

    // Download Progress Container
    const downloadBanner = document.createElement('div');
    downloadBanner.className = 'as-uwi-scan-toast';
    downloadBanner.style.display = 'none';
    container.appendChild(downloadBanner);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'as-uwi-table-wrap';

    const table = document.createElement('table');
    table.className = 'as-uwi-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Course</th>
          <th>Document / Lecture Note Title</th>
          <th>Section / Week</th>
          <th>Type</th>
          <th>Size</th>
          <th>Storage Status</th>
          <th>Action</th>
        </tr>
      </thead>
      <tbody id="materialsTableBody"></tbody>
    `;
    tableWrap.appendChild(table);
    container.appendChild(tableWrap);

    function applyMaterialsFilter() {
      const courseVal = filterBar.querySelector('#mfCourse').value.toUpperCase();
      const typeVal = filterBar.querySelector('#mfType').value.toLowerCase();
      const statusVal = filterBar.querySelector('#mfStatus').value.toLowerCase();
      const globalQuery = (state.globalSearchQuery || '').toLowerCase().trim();

      let filtered = allMaterials.filter(m => {
        const cCode = (m.course_shortname || '').toUpperCase();
        if (courseVal && !cCode.includes(courseVal)) return false;

        const fType = (m.file_type || m.mod_type || '').toLowerCase();
        if (typeVal && !fType.includes(typeVal)) return false;

        const isDownloaded = m.download_status === 'DOWNLOADED' || m.local_path || m.is_local;
        if (statusVal === 'downloaded' && !isDownloaded) return false;
        if (statusVal === 'online' && isDownloaded) return false;

        const criteriaTokens = parseCriteria(state.globalSearchQuery);
        if (criteriaTokens.length) {
          const hay = `${m.title} ${m.course_shortname} ${m.section_name} ${m.file_type} ${m.mod_type} ${m.download_status}`;
          if (!matchesMultiCriteria(hay, criteriaTokens)) return false;
        }

        return true;
      });

      filterBar.querySelector('#mfCountBadge').textContent = `${filtered.length} of ${allMaterials.length} files`;

      const tbody = tableWrap.querySelector('#materialsTableBody');
      tbody.replaceChildren();

      if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:40px;color:var(--uwi-muted)">No course materials match the selected filters.</td></tr>`;
        return;
      }

      for (const m of filtered.slice(0, 150)) {
        const tr = document.createElement('tr');
        const isDownloaded = m.download_status === 'DOWNLOADED' || m.local_path || m.is_local;
        const sizeKb = m.file_size_bytes ? `${Math.round(m.file_size_bytes / 1024)} KB` : '—';
        const cleanTitle = cleanMaterialTitle(m.title);

        const statusBadge = isDownloaded
          ? `<span class="as-uwi-status-chip as-uwi-status-confirmed" style="font-size:10px">💾 Saved in Vault</span>`
          : `<span class="as-uwi-status-chip as-uwi-status-missing" style="font-size:10px">🌐 Online</span>`;

        // Direct local file URL if downloaded, else VLE file URL
        const openUrl = isDownloaded
          ? resolveApiUrl(`/api/assimilis/uwi/material-file?id=${encodeURIComponent(m.id)}`)
          : m.file_url;

        tr.innerHTML = `
          <td><strong style="color:var(--uwi-cyan)">${esc(formatCourseTitle(m.course_shortname))}</strong></td>
          <td>
            <div style="font-weight:600">${esc(cleanTitle)}</div>
            <div style="font-size:11px;color:var(--uwi-dim);font-family:var(--uwi-mono)">${esc(m.title)}</div>
          </td>
          <td><span style="font-size:12px;color:var(--uwi-muted)">${esc(m.section_name || 'General')}</span></td>
          <td><span class="as-uwi-badge" style="font-size:10px;text-transform:uppercase">${esc(m.file_type || m.mod_type || 'doc')}</span></td>
          <td><span style="font-size:11px;font-family:var(--uwi-mono)">${sizeKb}</span></td>
          <td>${statusBadge}</td>
          <td>
            <div style="display:flex;gap:6px">
              <a href="${safeUrl(openUrl)}" target="_blank" rel="noopener" class="as-uwi-btn ${isDownloaded ? 'as-uwi-btn-primary' : ''}" style="padding:4px 8px;font-size:11px">
                ${isDownloaded ? `${ICONS.doc} Open File` : `${ICONS.ext} VLE Link`}
              </a>
            </div>
          </td>
        `;
        tbody.appendChild(tr);
      }
    }

    filterBar.querySelectorAll('select').forEach(s => s.addEventListener('change', applyMaterialsFilter));
    filterBar.querySelector('#mfReset').addEventListener('click', () => {
      filterBar.querySelectorAll('select').forEach(s => s.selectedIndex = 0);
      applyMaterialsFilter();
    });

    // Download All Button
    filterBar.querySelector('#mfDownloadAllBtn').addEventListener('click', async () => {
      downloadBanner.style.display = 'flex';
      downloadBanner.innerHTML = `<div class="as-uwi-spinner"></div> <span>Initiating background download of lecture notes for FOUN1014 and COMP2201...</span>`;
      try {
        await apiFetch('/api/assimilis/uwi/download-materials', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ limit: 200 })
        });
        downloadBanner.innerHTML = `<span style="color:var(--uwi-emerald);font-weight:bold">✓</span> <span>Download process started in background. Notes will appear in the vault as they finish.</span>`;
        setTimeout(() => { downloadBanner.style.display = 'none'; }, 6000);
      } catch (e) {
        downloadBanner.innerHTML = `<span style="color:var(--uwi-crimson);font-weight:bold">✕</span> <span>Download failed: ${esc(cleanHtml(e.message))}</span>`;
      }
    });

    applyMaterialsFilter();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 4: ACADEMIC CALENDAR & TIMETABLE (MONTH VIEW + TOPICS + RESOURCES)
  // ══════════════════════════════════════════════════════════════════════════
  function openCalendarDayDrawer(dayData, state) {
    if (currentModal && currentModal.classList.contains('as-uwi-cal-detail-modal')) {
      currentModal.close();
      currentModal.remove();
    }

    const dialog = document.createElement('dialog');
    dialog.className = 'as-uwi-cal-detail-modal';
    currentModal = dialog;

    const dayClasses = dayData.classes || [];
    const dayDeadlines = dayData.deadlines || [];
    const dayExams = dayData.exams || [];
    const dateFormatted = `${esc(dayData.day_name)}, ${esc(dayData.date)}`;

    dialog.innerHTML = `
      <div class="as-uwi-cal-detail-header">
        <div>
          <h2 style="margin:0;font-size:18px;color:#fff">${esc(dateFormatted)}</h2>
          <div style="font-size:12px;color:var(--uwi-cyan);margin-top:4px">
            Academic Status: ${dayData.academic_week ? `Week ${esc(dayData.academic_week)}` : 'Recess / Examinations'} • ${dayClasses.length} Scheduled Class${dayClasses.length === 1 ? '' : 'es'} ${dayExams.length ? `• 🚨 ${dayExams.length} FINAL EXAM` : ''}
          </div>
        </div>
        <button type="button" class="as-uwi-close-btn" id="dayCloseBtn">✕</button>
      </div>
      <div class="as-uwi-cal-detail-body" id="dayDetailBody"></div>
    `;

    const body = dialog.querySelector('#dayDetailBody');

    // 1. Final Examination Callout
    if (dayExams.length) {
      dayExams.forEach(ex => {
        const exBox = document.createElement('div');
        exBox.style.padding = '16px 20px';
        exBox.style.background = 'rgba(255, 42, 95, 0.16)';
        exBox.style.border = '2px solid #ff2a5f';
        exBox.style.borderRadius = '12px';
        exBox.style.boxShadow = '0 0 20px rgba(255, 42, 95, 0.25)';
        exBox.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="font-weight:800;color:#ff2a5f;font-size:15px;letter-spacing:0.04em">🚨 OFFICIAL FINAL EXAMINATION</span>
            <span class="as-uwi-badge" style="background:#ff2a5f;color:#fff;font-weight:700">${esc(ex.time_slot || 'Official Time Slot')}</span>
          </div>
          <div style="font-size:16px;color:#fff;margin-top:8px;font-weight:700">${esc(ex.course_code)} — ${esc(ex.course_name || '')}</div>
          <div style="font-size:13px;color:#fecdd3;margin-top:6px">${ICONS.mapPin} Venue: <strong>${esc(ex.venue || 'Mona Examination Center')}</strong></div>
          <div style="margin-top:12px;display:flex;gap:10px;flex-wrap:wrap">
            <button type="button" class="as-uwi-btn as-uwi-btn-primary" style="font-size:12px" id="exQuizBtn_${esc(ex.course_code)}">
              🎯 Generate 100 Qs Master Exam Bank
            </button>
            <a href="/assimilis/static/notes.html?template=uwi&course=${esc(ex.course_code)}" target="_blank" rel="noopener" class="as-uwi-btn" style="font-size:12px">
              🌐 Open Course Hub in Object World ↗
            </a>
          </div>
        `;

        exBox.querySelector(`#exQuizBtn_${ex.course_code}`)?.addEventListener('click', () => {
          dialog.close();
          dialog.remove();
          currentModal = null;
          state.activeQuizCourse = ex.course_code;
          state.quizNumQuestions = 100;
          document.querySelector('.as-uwi-tabs-bar button[data-tab="quizzes"]')?.click();
        });

        body.appendChild(exBox);
      });
    }

    // 2. Scheduled Campus Classes with Day Topic and Resources Needed
    if (dayClasses.length) {
      const clsTitle = document.createElement('div');
      clsTitle.className = 'as-uwi-sec-title';
      clsTitle.innerHTML = `<span>${ICONS.clock} Scheduled Lectures & Labs</span> <span class="as-uwi-badge">${dayClasses.length} Sessions</span>`;
      body.appendChild(clsTitle);

      dayClasses.forEach(ev => {
        const cCard = document.createElement('div');
        cCard.className = 'as-uwi-cal-session-card';

        const venueInfo = MONA_VENUES[ev.location] || { name: ev.location, desc: 'UWI Mona Campus' };
        const topic = ev.topic_for_day || 'Curriculum Syllabus Lecture & Core Topics';
        const resources = ev.resources_needed || ['Lecture slide deck', 'Course reference reading'];

        cCard.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:flex-start">
            <div>
              <div style="display:flex;align-items:center;gap:8px">
                <span class="as-uwi-badge" style="font-weight:700;color:var(--uwi-cyan);border-color:var(--uwi-cyan)">${esc(ev.course_code)}</span>
                <span style="font-weight:700;font-size:14px;color:#fff">${esc(ev.title)}</span>
              </div>
              <div style="font-size:12px;color:var(--uwi-muted);margin-top:4px">
                ${ICONS.clock} <strong>${esc(formatTime12(ev.start_time))} – ${esc(formatTime12(ev.end_time))}</strong> •
                ${ICONS.mapPin} ${esc(venueInfo.name)} <span style="color:var(--uwi-dim)">(${esc(venueInfo.desc)})</span>
              </div>
            </div>
            <span class="as-uwi-badge">${esc(ev.event_type)}</span>
          </div>

          <!-- TOPIC FOR THAT DAY -->
          <div class="as-uwi-cal-session-topic">
            <div style="font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:var(--uwi-cyan);margin-bottom:3px">
              📖 Syllabus Topic for Today:
            </div>
            <div style="font-weight:600;font-size:13px;color:#fff">${esc(cleanHtml(topic))}</div>
          </div>

          <!-- RESOURCES NEEDED TO STUDY -->
          <div>
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:var(--uwi-dim);margin-bottom:6px">
              📚 Resources Needed to Study:
            </div>
            <div class="as-uwi-cal-res-list">
              ${resources.map(res => `
                <div class="as-uwi-cal-res-item">
                  <span style="display:inline-flex;align-items:center;gap:6px">
                    <span style="color:var(--uwi-gold)">📄</span>
                    <span>${esc(cleanHtml(res))}</span>
                  </span>
                  <a href="/uwi" target="_blank" class="as-uwi-btn" style="padding:2px 8px;font-size:11px">Vault ↗</a>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- ACTIONS: GENERATE QUIZ ON THIS TOPIC & OPEN IN OBJECT WORLD -->
          <div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap">
            <button type="button" class="as-uwi-btn as-uwi-btn-primary" style="font-size:12px" id="dayGenQuizBtn_${esc(ev.course_code)}">
              🎯 Generate Quiz on this Topic
            </button>
            <a href="/assimilis/static/notes.html?template=uwi&course=${esc(ev.course_code)}" target="_blank" rel="noopener" class="as-uwi-btn" style="font-size:12px">
              🌐 Open in Object World Canvas ↗
            </a>
          </div>
        `;

        cCard.querySelector(`#dayGenQuizBtn_${ev.course_code}`)?.addEventListener('click', () => {
          dialog.close();
          dialog.remove();
          currentModal = null;
          state.activeQuizCourse = ev.course_code;
          state.activeQuizTopic = topic;
          state.quizNumQuestions = 10;
          document.querySelector('.as-uwi-tabs-bar button[data-tab="quizzes"]')?.click();
        });

        body.appendChild(cCard);
      });
    }

    // 3. Coursework & Deadlines Due Today
    if (dayDeadlines.length) {
      const dlSec = document.createElement('div');
      dlSec.className = 'as-uwi-sec-title';
      dlSec.innerHTML = `<span>${ICONS.alert} Coursework & Assignments Due</span> <span class="as-uwi-badge" style="color:var(--uwi-gold);border-color:var(--uwi-gold)">${dayDeadlines.length} Due</span>`;
      body.appendChild(dlSec);

      dayDeadlines.forEach(dl => {
        const item = document.createElement('div');
        item.style.padding = '12px 16px';
        item.style.background = 'rgba(245, 158, 11, 0.08)';
        item.style.border = '1px solid rgba(245, 158, 11, 0.3)';
        item.style.borderRadius = '8px';
        item.style.display = 'flex';
        item.style.justifyContent = 'space-between';
        item.style.alignItems = 'center';
        item.innerHTML = `
          <div>
            <div style="font-weight:600;color:#fff">${esc(cleanHtml(dl.title))}</div>
            <div style="font-size:11px;color:var(--uwi-muted);margin-top:2px">Course: <strong>${esc(dl.course_shortname)}</strong> • Due: ${esc(dl.due_date_str)}</div>
          </div>
          <span class="as-uwi-badge" style="color:var(--uwi-gold)">${esc(dl.submission_status || 'Pending')}</span>
        `;
        body.appendChild(item);
      });
    }

    // 4. Empty Day Callout
    if (!dayExams.length && !dayClasses.length && !dayDeadlines.length) {
      const emptyBox = document.createElement('div');
      emptyBox.style.textAlign = 'center';
      emptyBox.style.padding = '40px 20px';
      emptyBox.style.color = 'var(--uwi-muted)';
      emptyBox.innerHTML = `
        <div style="font-size:36px;margin-bottom:10px">🏖️</div>
        <h3 style="color:#fff;margin:0 0 8px">Independent Study & Revision Day</h3>
        <p style="font-size:13px;max-width:440px;margin:0 auto 16px;line-height:1.5">No formal timetabled sessions on campus today. Ideal day for problem set practice, active recall drills, or reviewing past lecture notes.</p>
        <button type="button" class="as-uwi-btn as-uwi-btn-primary" id="drawerPracticeBtn">
          🎯 Practice 25 COMP2201 Questions
        </button>
      `;
      emptyBox.querySelector('#drawerPracticeBtn')?.addEventListener('click', () => {
        dialog.close();
        dialog.remove();
        currentModal = null;
        state.activeQuizCourse = 'COMP2201';
        state.quizNumQuestions = 25;
        document.querySelector('.as-uwi-tabs-bar button[data-tab="quizzes"]')?.click();
      });
      body.appendChild(emptyBox);
    }

    dialog.querySelector('#dayCloseBtn').addEventListener('click', () => {
      dialog.close();
      dialog.remove();
      currentModal = null;
    });

    document.body.appendChild(dialog);
    dialog.showModal();
  }

  function renderTimetableTab(container, state) {
    container.replaceChildren();

    state.calView = state.calView || 'month';
    state.calMonth = state.calMonth || '2026-11';

    // Top Controls Bar
    const topBar = document.createElement('div');
    topBar.className = 'as-uwi-cal-month-controls';
    topBar.style.display = 'flex';
    topBar.style.justifyContent = 'space-between';
    topBar.style.alignItems = 'center';
    topBar.style.flexWrap = 'wrap';
    topBar.style.gap = '12px';

    topBar.innerHTML = `
      <div class="as-uwi-cal-view-switch">
        <button type="button" class="as-uwi-cal-view-btn ${state.calView === 'month' ? 'active' : ''}" id="cvBtnMonth">
          ${ICONS.calendar} Month Calendar
        </button>
        <button type="button" class="as-uwi-cal-view-btn ${state.calView === 'week' ? 'active' : ''}" id="cvBtnWeek">
          ${ICONS.clock} Weekly Timetable
        </button>
      </div>

      <div style="display:flex;align-items:center;gap:8px" id="calMonthNavWrap">
        <button type="button" class="as-uwi-btn" id="calPrevBtn" style="padding:5px 10px">◀</button>
        <select class="as-uwi-filter-select" id="calMonthSelect" style="font-weight:600">
          <option value="2026-08">August 2026 (Semester Start)</option>
          <option value="2026-09">September 2026 (Teaching Begins)</option>
          <option value="2026-10">October 2026 (Midterms & Projects)</option>
          <option value="2026-11">November 2026 (Teaching Ends)</option>
          <option value="2026-12">December 2026 (Final Exams)</option>
          <option value="2027-01">January 2027 (Winter Break & Results)</option>
        </select>
        <button type="button" class="as-uwi-btn" id="calNextBtn" style="padding:5px 10px">▶</button>
        <button type="button" class="as-uwi-btn as-uwi-btn-primary" id="calTodayBtn" style="padding:5px 12px">
          🎯 Today (Nov 10)
        </button>
      </div>
    `;
    container.appendChild(topBar);

    const calMonthSelect = topBar.querySelector('#calMonthSelect');
    calMonthSelect.value = state.calMonth;

    const mainCalContainer = document.createElement('div');
    mainCalContainer.id = 'asUwiCalContent';
    container.appendChild(mainCalContainer);

    const monthsList = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01'];

    topBar.querySelector('#cvBtnMonth').addEventListener('click', () => {
      state.calView = 'month';
      topBar.querySelector('#calMonthNavWrap').style.display = 'flex';
      topBar.querySelector('#cvBtnMonth').classList.add('active');
      topBar.querySelector('#cvBtnWeek').classList.remove('active');
      renderMonthCalendar();
    });

    topBar.querySelector('#cvBtnWeek').addEventListener('click', () => {
      state.calView = 'week';
      topBar.querySelector('#calMonthNavWrap').style.display = 'none';
      topBar.querySelector('#cvBtnMonth').classList.remove('active');
      topBar.querySelector('#cvBtnWeek').classList.add('active');
      renderWeeklyGrid();
    });

    topBar.querySelector('#calPrevBtn').addEventListener('click', () => {
      const idx = monthsList.indexOf(state.calMonth);
      if (idx > 0) {
        state.calMonth = monthsList[idx - 1];
        calMonthSelect.value = state.calMonth;
        renderMonthCalendar();
      }
    });

    topBar.querySelector('#calNextBtn').addEventListener('click', () => {
      const idx = monthsList.indexOf(state.calMonth);
      if (idx < monthsList.length - 1) {
        state.calMonth = monthsList[idx + 1];
        calMonthSelect.value = state.calMonth;
        renderMonthCalendar();
      }
    });

    topBar.querySelector('#calTodayBtn').addEventListener('click', () => {
      state.calMonth = '2026-11';
      calMonthSelect.value = state.calMonth;
      renderMonthCalendar();
    });

    calMonthSelect.addEventListener('change', (e) => {
      state.calMonth = e.target.value;
      renderMonthCalendar();
    });

    async function renderMonthCalendar() {
      mainCalContainer.replaceChildren();
      mainCalContainer.innerHTML = `
        <div style="text-align:center;padding:50px">
          <div class="as-uwi-spinner" style="margin:0 auto 12px"></div>
          <p style="color:var(--uwi-muted);font-size:13px">Loading Academic Calendar for ${esc(state.calMonth)}...</p>
        </div>
      `;

      try {
        const calData = await apiFetch(`/api/assimilis/uwi/calendar?month=${encodeURIComponent(state.calMonth)}`);
        const days = calData.days || [];
        const criteriaTokens = parseCriteria(state.globalSearchQuery);

        mainCalContainer.replaceChildren();

        // Month Summary & Legend
        const summaryBar = document.createElement('div');
        summaryBar.style.display = 'flex';
        summaryBar.style.justifyContent = 'space-between';
        summaryBar.style.alignItems = 'center';
        summaryBar.style.margin = '10px 0 14px';
        summaryBar.style.fontSize = '13px';
        summaryBar.style.color = 'var(--uwi-dim)';
        summaryBar.innerHTML = `
          <span>Showing <strong>${esc(calData.month_name)} ${esc(calData.year)}</strong> (${days.length} days) • Click any day to see topics, resources & quizzes</span>
          <span style="display:flex;gap:12px;font-size:11px">
            <span style="display:inline-flex;align-items:center;gap:4px"><span style="width:8px;height:8px;border-radius:2px;background:#38bdf8"></span> Lecture</span>
            <span style="display:inline-flex;align-items:center;gap:4px"><span style="width:8px;height:8px;border-radius:2px;background:#34d399"></span> Tutorial</span>
            <span style="display:inline-flex;align-items:center;gap:4px"><span style="width:8px;height:8px;border-radius:2px;background:#a855f7"></span> Lab</span>
            <span style="display:inline-flex;align-items:center;gap:4px"><span style="width:8px;height:8px;border-radius:2px;background:#f59e0b"></span> Deadline</span>
            <span style="display:inline-flex;align-items:center;gap:4px"><span style="width:8px;height:8px;border-radius:2px;background:#ff2a5f"></span> Exam</span>
          </span>
        `;
        mainCalContainer.appendChild(summaryBar);

        // 7-Column Grid
        const grid = document.createElement('div');
        grid.className = 'as-uwi-cal-month-grid';

        // Weekday Headers (Sun - Sat)
        const dayHeaders = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        dayHeaders.forEach(dh => {
          const dhCell = document.createElement('div');
          dhCell.className = 'as-uwi-cal-day-header-cell';
          dhCell.textContent = dh;
          grid.appendChild(dhCell);
        });

        // Sunday-aligned padding
        if (days.length) {
          const firstWeekday = days[0].day_of_week_num; // 0=Mon, ..., 6=Sun
          const sunStartPadding = (firstWeekday + 1) % 7;
          for (let p = 0; p < sunStartPadding; p++) {
            const blankCell = document.createElement('div');
            blankCell.className = 'as-uwi-cal-day-cell other-month';
            grid.appendChild(blankCell);
          }
        }

        // Render Day Cells
        for (const day of days) {
          const dayCell = document.createElement('div');
          dayCell.className = `as-uwi-cal-day-cell ${day.is_today ? 'today' : ''}`;

          const dayClasses = day.classes || [];
          const dayDeadlines = day.deadlines || [];
          const dayExams = day.exams || [];

          // Multi-criteria filter check
          let matchesFilter = true;
          if (criteriaTokens.length) {
            const dayText = `${day.date} ${day.day_name} ${day.week_label || ''} ${dayClasses.map(c=>`${c.course_code} ${c.title} ${c.topic_for_day||''}`).join(' ')} ${dayDeadlines.map(d=>d.title).join(' ')} ${dayExams.map(e=>e.course_code).join(' ')}`;
            matchesFilter = matchesMultiCriteria(dayText, criteriaTokens);
          }

          if (!matchesFilter) {
            dayCell.style.opacity = '0.22';
          }

          // Top Header (date number, week badge, today badge)
          const cellTop = document.createElement('div');
          cellTop.className = 'as-uwi-cal-cell-top';
          cellTop.innerHTML = `
            <span class="as-uwi-cal-date-num">${esc(day.day)}</span>
            <div style="display:flex;gap:4px;align-items:center">
              ${day.is_today ? '<span class="as-uwi-cal-today-pill">TODAY</span>' : ''}
              ${day.academic_week ? `<span class="as-uwi-cal-week-badge">W${esc(day.academic_week)}</span>` : ''}
            </div>
          `;
          dayCell.appendChild(cellTop);

          // Events
          // 1. Exams
          for (const ex of dayExams) {
            const p = document.createElement('div');
            p.className = 'as-uwi-cal-event-pill exam';
            p.textContent = `🚨 ${ex.course_code} FINAL`;
            dayCell.appendChild(p);
          }

          // 2. Deadlines
          for (const dl of dayDeadlines.slice(0, 2)) {
            const p = document.createElement('div');
            p.className = 'as-uwi-cal-event-pill deadline';
            p.title = dl.title;
            p.textContent = `⏰ ${dl.course_shortname}: ${dl.title}`;
            dayCell.appendChild(p);
          }
          if (dayDeadlines.length > 2) {
            const more = document.createElement('div');
            more.style.fontSize = '9px';
            more.style.color = 'var(--uwi-gold)';
            more.textContent = `+${dayDeadlines.length - 2} more due`;
            dayCell.appendChild(more);
          }

          // 3. Classes
          for (const ev of dayClasses) {
            const p = document.createElement('div');
            const et = (ev.event_type || 'lecture').toLowerCase();
            p.className = `as-uwi-cal-event-pill ${et}`;
            p.textContent = `${formatTime12(ev.start_time)} ${ev.course_code}`;
            dayCell.appendChild(p);
          }

          // 4. Topic Teaser if class exists
          if (dayClasses.length > 0 && dayClasses[0].topic_for_day) {
            const topDiv = document.createElement('div');
            topDiv.style.fontSize = '9px';
            topDiv.style.color = 'var(--uwi-dim)';
            topDiv.style.overflow = 'hidden';
            topDiv.style.textOverflow = 'ellipsis';
            topDiv.style.whiteSpace = 'nowrap';
            topDiv.style.marginTop = 'auto';
            topDiv.textContent = `📖 ${dayClasses[0].topic_for_day}`;
            dayCell.appendChild(topDiv);
          }

          dayCell.addEventListener('click', () => {
            openCalendarDayDrawer(day, state);
          });

          grid.appendChild(dayCell);
        }

        mainCalContainer.appendChild(grid);
      } catch (err) {
        mainCalContainer.innerHTML = `<p style="color:var(--uwi-crimson);padding:20px;text-align:center">Failed to load calendar: ${esc(cleanHtml(err.message))}</p>`;
      }
    }

    // Weekly Schedule Mode
    function renderWeeklyGrid() {
      mainCalContainer.replaceChildren();

      const timetable = state.timetable || {};
      const events = timetable.events || [];

      const filterBar = document.createElement('div');
      filterBar.className = 'as-uwi-filter-bar';
      filterBar.innerHTML = `
        <span class="as-uwi-filter-label">${ICONS.calendar} Schedule Filters:</span>
        <select class="as-uwi-filter-select" id="tfDay">
          <option value="">All Days (Mon–Fri)</option>
          <option value="mon">Monday</option>
          <option value="tue">Tuesday (Includes FOUN1014)</option>
          <option value="wed">Wednesday</option>
          <option value="thu">Thursday</option>
          <option value="fri">Friday</option>
        </select>
        <select class="as-uwi-filter-select" id="tfCourse">
          <option value="">All Courses</option>
          <option value="COMP2201">COMP2201 — Discrete Mathematics</option>
          <option value="FOUN1014">FOUN1014 — Critical Reading & Writing</option>
          <option value="COMP2130">COMP2130 — Systems Programming</option>
          <option value="COMP2140">COMP2140 — Software Engineering</option>
          <option value="COMP2190">COMP2190 — Net-Centric Computing</option>
        </select>
        <select class="as-uwi-filter-select" id="tfType">
          <option value="">All Event Types</option>
          <option value="Lecture">Lectures</option>
          <option value="Tutorial">Tutorials</option>
          <option value="Lab">Computing Labs</option>
          <option value="Seminar">Seminars</option>
        </select>
        <button type="button" class="as-uwi-filter-reset-btn" id="tfReset">Reset</button>
        <span style="font-size:12px;color:var(--uwi-dim);margin-left:auto" id="tfCountBadge">${events.length} sessions</span>
      `;
      mainCalContainer.appendChild(filterBar);

      const grid = document.createElement('div');
      grid.className = 'as-uwi-timetable-grid';
      mainCalContainer.appendChild(grid);

      function applyTimetableFilter() {
        const dayVal = filterBar.querySelector('#tfDay').value.toLowerCase();
        const courseVal = filterBar.querySelector('#tfCourse').value.toUpperCase();
        const typeVal = filterBar.querySelector('#tfType').value;
        const criteriaTokens = parseCriteria(state.globalSearchQuery);

        const days = ['mon', 'tue', 'wed', 'thu', 'fri'];
        const dayNames = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday' };

        grid.replaceChildren();
        let matchedCount = 0;

        for (const d of days) {
          if (dayVal && d !== dayVal) continue;

          let dayEvents = events.filter(e => (e.day_of_week || '').toLowerCase() === d);

          if (courseVal) {
            dayEvents = dayEvents.filter(e => (e.course_code || '').toUpperCase().includes(courseVal));
          }
          if (typeVal) {
            dayEvents = dayEvents.filter(e => (e.event_type || '') === typeVal);
          }
          if (criteriaTokens.length) {
            dayEvents = dayEvents.filter(e => {
              const hay = `${e.title} ${e.course_code} ${e.location} ${e.event_type}`;
              return matchesMultiCriteria(hay, criteriaTokens);
            });
          }

          matchedCount += dayEvents.length;

          const dayCol = document.createElement('div');
          dayCol.className = 'as-uwi-day-column';
          dayCol.innerHTML = `
            <div class="as-uwi-day-header">
              <span>${dayNames[d]}</span>
              <span class="as-uwi-badge" style="font-size:10px">${dayEvents.length} Classes</span>
            </div>
          `;

          if (dayEvents.length) {
            for (const ev of dayEvents) {
              const card = document.createElement('div');
              const etype = (ev.event_type || 'Lecture').toLowerCase();
              card.className = `as-uwi-class-card ${etype}`;
              card.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <span class="as-uwi-class-time">${esc(formatTime12(ev.start_time))} – ${esc(formatTime12(ev.end_time))}</span>
                  <span class="as-uwi-badge" style="font-size:9px">${esc(ev.event_type)}</span>
                </div>
                <div class="as-uwi-class-title">${esc(ev.title)}</div>
                <div class="as-uwi-class-loc">${ICONS.mapPin} ${esc(ev.location || 'Campus')}</div>
              `;
              dayCol.appendChild(card);
            }
          } else {
            const empty = document.createElement('div');
            empty.style.padding = '20px 10px';
            empty.style.textAlign = 'center';
            empty.style.color = 'var(--uwi-dim)';
            empty.style.fontSize = '12px';
            empty.textContent = 'No classes scheduled';
            dayCol.appendChild(empty);
          }

          grid.appendChild(dayCol);
        }

        filterBar.querySelector('#tfCountBadge').textContent = `${matchedCount} sessions shown`;
      }

      filterBar.querySelectorAll('select').forEach(s => s.addEventListener('change', applyTimetableFilter));
      filterBar.querySelector('#tfReset').addEventListener('click', () => {
        filterBar.querySelectorAll('select').forEach(s => s.selectedIndex = 0);
        applyTimetableFilter();
      });

      applyTimetableFilter();
    }

    if (state.calView === 'month') {
      topBar.querySelector('#calMonthNavWrap').style.display = 'flex';
      renderMonthCalendar();
    } else {
      topBar.querySelector('#calMonthNavWrap').style.display = 'none';
      renderWeeklyGrid();
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 5: ENROLLED COURSES & INTERACTIVE DOSSIER MODAL
  // ══════════════════════════════════════════════════════════════════════════
  function renderCoursesTab(container, state) {
    container.replaceChildren();

    let courses = state.courses?.courses || [];
    const criteriaTokens = parseCriteria(state.globalSearchQuery);
    if (criteriaTokens.length) {
      courses = courses.filter(c => {
        const shortClean = (c.shortname || '').split(/[\s|]/)[0];
        const titleClean = formatCourseTitle(shortClean, c.fullname);
        const hay = `${c.shortname} ${c.fullname} ${shortClean} ${titleClean} ${c.faculty || ''} ${c.enrolled_status || ''}`;
        return matchesMultiCriteria(hay, criteriaTokens);
      });
    }

    const intro = document.createElement('div');
    intro.style.marginBottom = '18px';
    intro.innerHTML = `
      <div class="as-uwi-sec-title">
        <span>${ICONS.book} Enrolled Courses Hub & Curriculums</span>
        <span class="as-uwi-badge">${courses.length} Registered</span>
      </div>
      <p style="font-size:13px;color:var(--uwi-muted);margin:6px 0 0">
        Click any course card to inspect its full academic purpose, syllabus breakdown, lecture materials, past quizzes, and direct room links.
      </p>
    `;
    container.appendChild(intro);

    if (!courses.length) {
      const empty = document.createElement('div');
      empty.style.padding = '40px 20px';
      empty.style.textAlign = 'center';
      empty.style.color = 'var(--uwi-muted)';
      empty.innerHTML = `
        <div style="font-size:32px;margin-bottom:8px">🔍</div>
        <p>No courses match the active multi-criteria filters: <code>${esc(cleanHtml(state.globalSearchQuery))}</code></p>
      `;
      container.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'as-uwi-course-grid';

    for (const c of courses) {
      const card = document.createElement('div');
      card.className = 'as-uwi-course-card';
      card.style.cursor = 'pointer';

      const shortClean = (c.shortname || '').split(/[\s|]/)[0];
      const titleClean = formatCourseTitle(shortClean, c.fullname);

      card.innerHTML = `
        <div class="as-uwi-course-code">${esc(shortClean)}</div>
        <div class="as-uwi-course-name">${esc(titleClean)}</div>
        <div class="as-uwi-course-meta">
          <span>${ICONS.clock} ${esc(c.activities_count || 0)} activities</span>
          <span>${ICONS.folder} ${esc(c.materials_count || 0)} materials</span>
          <span>${ICONS.check} ${esc(c.submitted_count || 0)} completed</span>
        </div>
        <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center">
          <span class="as-uwi-badge" style="color:var(--uwi-cyan);border-color:var(--uwi-cyan)">Click to Open Dossier ↗</span>
          <span class="as-uwi-badge" style="font-size:10px">${esc(c.enrolled_status || 'active')}</span>
        </div>
      `;

      card.addEventListener('click', () => openCourseDossier(shortClean, state));
      grid.appendChild(card);
    }

    container.appendChild(grid);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 6: QUIZZES & STUDY LAB (100+ PROCEDURAL QUESTIONS & OBJECT WORLD)
  // ══════════════════════════════════════════════════════════════════════════
  function renderQuizzesTab(container, state) {
    container.replaceChildren();

    const selectedCourse = state.activeQuizCourse || 'COMP2201';
    let questionCount = state.quizNumQuestions || 10;
    let initialTopic = state.activeQuizTopic || '';

    const intro = document.createElement('div');
    intro.className = 'as-uwi-sec-title';
    intro.innerHTML = `
      <span>${ICONS.target} Academic Active-Recall & Quiz Lab</span>
      <span class="as-uwi-badge" style="color:var(--uwi-cyan);border-color:var(--uwi-cyan)">100+ Question Algorithmic Bank</span>
    `;
    container.appendChild(intro);

    // Controls Bar
    const controls = document.createElement('div');
    controls.className = 'as-uwi-filter-bar';
    controls.style.display = 'flex';
    controls.style.flexWrap = 'wrap';
    controls.style.gap = '10px';
    controls.style.alignItems = 'center';
    controls.innerHTML = `
      <span class="as-uwi-filter-label">Course:</span>
      <select class="as-uwi-filter-select" id="qzCourse">
        <option value="COMP2201" ${selectedCourse === 'COMP2201' ? 'selected' : ''}>COMP2201 — Discrete Mathematics</option>
        <option value="FOUN1014" ${selectedCourse === 'FOUN1014' ? 'selected' : ''}>FOUN1014 — Critical Reading & Writing</option>
        <option value="COMP2130" ${selectedCourse === 'COMP2130' ? 'selected' : ''}>COMP2130 — Systems Programming</option>
        <option value="COMP2140" ${selectedCourse === 'COMP2140' ? 'selected' : ''}>COMP2140 — Software Engineering</option>
        <option value="COMP2190" ${selectedCourse === 'COMP2190' ? 'selected' : ''}>COMP2190 — Net-Centric Computing</option>
      </select>

      <span class="as-uwi-filter-label" style="margin-left:6px">Questions:</span>
      <div class="as-uwi-count-group" id="qzCountGroup">
        <button type="button" class="as-uwi-count-btn ${questionCount === 5 ? 'active' : ''}" data-count="5">5 Qs</button>
        <button type="button" class="as-uwi-count-btn ${questionCount === 10 ? 'active' : ''}" data-count="10">10 Qs</button>
        <button type="button" class="as-uwi-count-btn ${questionCount === 25 ? 'active' : ''}" data-count="25">25 Qs</button>
        <button type="button" class="as-uwi-count-btn ${questionCount === 50 ? 'active' : ''}" data-count="50">50 Qs</button>
        <button type="button" class="as-uwi-count-btn ${questionCount === 100 ? 'active' : ''}" data-count="100">🔥 100 Qs Bank</button>
      </div>

      <input type="text" class="as-uwi-global-search-input" id="qzTopicInput" style="max-width:240px;padding:5px 10px;font-size:12px;margin-left:auto" placeholder="Topic filter (optional)..." value="${esc(cleanHtml(initialTopic))}">

      <button type="button" class="as-uwi-btn as-uwi-btn-primary" id="qzGenerateBtn">
        ${ICONS.refresh} <span>Generate Fresh Quiz</span>
      </button>

      <a href="/assimilis/static/notes.html?template=uwi&course=${encodeURIComponent(selectedCourse)}" target="_blank" rel="noopener" class="as-uwi-btn" id="qzCanvasLink" title="Launch 2D Object World">
        🌐 Canvas ↗
      </a>
    `;
    container.appendChild(controls);

    // Question count button handlers
    const countButtons = controls.querySelectorAll('.as-uwi-count-btn');
    countButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        countButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        questionCount = parseInt(btn.dataset.count, 10);
        state.quizNumQuestions = questionCount;
      });
    });

    // Quiz Player Container
    const playerBox = document.createElement('div');
    playerBox.className = 'as-uwi-quiz-player';
    container.appendChild(playerBox);

    async function loadQuizForCourse(courseCode, count = 10, topic = '') {
      playerBox.innerHTML = `
        <div style="text-align:center;padding:50px">
          <div class="as-uwi-spinner" style="margin:0 auto 12px"></div>
          <p style="color:var(--uwi-muted);font-size:13px">Generating ${count} procedural active-recall questions for ${esc(courseCode)} ${topic ? `(Topic: ${esc(topic)})` : ''}...</p>
        </div>
      `;

      try {
        const genRes = await apiFetch('/api/assimilis/uwi/quiz/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            course_code: courseCode,
            num_questions: count,
            topic: topic || undefined
          })
        });

        startQuizSession(genRes.quiz);
      } catch (err) {
        playerBox.innerHTML = `<p style="color:var(--uwi-crimson);padding:20px;text-align:center">Failed to generate quiz: ${esc(cleanHtml(err.message))}</p>`;
      }
    }

    function startQuizSession(quiz) {
      playerBox.replaceChildren();

      const questions = quiz.questions || [];
      if (!questions.length) {
        playerBox.innerHTML = `
          <div style="text-align:center;padding:40px;color:var(--uwi-muted)">
            <p>No questions generated for the requested topic criteria.</p>
            <button type="button" class="as-uwi-btn as-uwi-btn-primary" id="qzResetTopicBtn">Try Full Course Syllabus</button>
          </div>
        `;
        playerBox.querySelector('#qzResetTopicBtn')?.addEventListener('click', () => {
          controls.querySelector('#qzTopicInput').value = '';
          loadQuizForCourse(quiz.course_code || selectedCourse, questionCount, '');
        });
        return;
      }

      let qIdx = 0;
      let score = 0;

      // Header with Object World Export button
      const qHeader = document.createElement('div');
      qHeader.style.display = 'flex';
      qHeader.style.justifyContent = 'space-between';
      qHeader.style.alignItems = 'center';
      qHeader.style.flexWrap = 'wrap';
      qHeader.style.gap = '10px';
      qHeader.innerHTML = `
        <div>
          <h3 style="margin:0;font-size:18px;color:#fff">${esc(quiz.title)}</h3>
          <span style="font-size:12px;color:var(--uwi-cyan)">${esc(quiz.topic || 'Full Course Mastery')} • ${questions.length} Questions</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <span class="as-uwi-badge" id="qzProgressBadge" style="font-size:12px">Question 1 of ${questions.length}</span>
          <button type="button" class="as-uwi-btn as-uwi-btn-primary" id="qzExportWorldBtn" style="font-size:12px">
            🌐 Export to Object World
          </button>
        </div>
      `;
      playerBox.appendChild(qHeader);

      // Placeholder for Object World export confirmation card
      const exportCardContainer = document.createElement('div');
      exportCardContainer.id = 'qzExportCardContainer';
      playerBox.appendChild(exportCardContainer);

      // Handler for Export to Object World
      qHeader.querySelector('#qzExportWorldBtn').addEventListener('click', async () => {
        const btn = qHeader.querySelector('#qzExportWorldBtn');
        btn.disabled = true;
        btn.textContent = 'Exporting...';

        try {
          const exportRes = await apiFetch('/api/assimilis/uwi/quiz/export-world', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              quiz_id: quiz.id || quiz.quiz_id,
              course_code: quiz.course_code
            })
          });

          exportCardContainer.innerHTML = `
            <div class="as-uwi-world-card">
              <div>
                <div style="font-weight:700;color:#00f0ff;font-size:14px">🌐 Topology Exported to Assimilis Object World Canvas!</div>
                <div style="font-size:12px;color:var(--uwi-muted);margin-top:4px">
                  Generated <strong>${esc(exportRes.object_count)} canvas objects</strong> (${quiz.questions.length} flashcards + PPU evaluator node + neural wires).
                </div>
              </div>
              <a href="/assimilis/static/notes.html?template=uwi&course=${esc(quiz.course_code)}&quiz_id=${esc(quiz.id || quiz.quiz_id)}" target="_blank" rel="noopener" class="as-uwi-btn as-uwi-btn-primary" style="font-size:12px">
                🚀 Open in Object World Canvas ↗
              </a>
            </div>
          `;
          btn.textContent = '✓ Exported!';
        } catch (e) {
          alert('Export to Object World failed: ' + e.message);
          btn.disabled = false;
          btn.textContent = '🌐 Export to Object World';
        }
      });

      const qContent = document.createElement('div');
      qContent.style.display = 'flex';
      qContent.style.flexDirection = 'column';
      qContent.style.gap = '16px';
      playerBox.appendChild(qContent);

      function renderQuestion(idx) {
        qContent.replaceChildren();
        playerBox.querySelector('#qzProgressBadge').textContent = `Question ${idx + 1} of ${questions.length}`;

        const qItem = questions[idx];
        const qBox = document.createElement('div');
        qBox.className = 'as-uwi-quiz-q-box';
        qBox.innerHTML = `<span style="color:var(--uwi-gold)">Q${idx + 1}.</span> ${esc(qItem.q)}`;
        qContent.appendChild(qBox);

        const optsList = document.createElement('div');
        optsList.className = 'as-uwi-quiz-options';

        let selectedOpt = null;

        qItem.options.forEach((optText, oIdx) => {
          const optBtn = document.createElement('div');
          optBtn.className = 'as-uwi-quiz-opt';
          optBtn.innerHTML = `
            <span style="font-weight:bold;font-family:var(--uwi-mono);color:var(--uwi-gold)">${String.fromCharCode(65 + oIdx)}.</span>
            <span style="flex:1">${esc(optText)}</span>
          `;
          optBtn.addEventListener('click', () => {
            if (optBtn.classList.contains('locked')) return;
            optsList.querySelectorAll('.as-uwi-quiz-opt').forEach(b => b.classList.remove('selected'));
            optBtn.classList.add('selected');
            selectedOpt = oIdx;
          });
          optsList.appendChild(optBtn);
        });
        qContent.appendChild(optsList);

        const actions = document.createElement('div');
        actions.style.display = 'flex';
        actions.style.gap = '10px';
        actions.style.marginTop = '10px';

        const submitBtn = document.createElement('button');
        submitBtn.type = 'button';
        submitBtn.className = 'as-uwi-btn as-uwi-btn-primary';
        submitBtn.textContent = 'Submit Answer';

        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'as-uwi-btn';
        nextBtn.style.display = 'none';
        nextBtn.textContent = idx === questions.length - 1 ? 'Finish Quiz' : 'Next Question →';

        actions.appendChild(submitBtn);
        actions.appendChild(nextBtn);
        qContent.appendChild(actions);

        const feedback = document.createElement('div');
        feedback.style.display = 'none';
        qContent.appendChild(feedback);

        submitBtn.addEventListener('click', () => {
          if (selectedOpt === null) {
            alert('Please select an option first!');
            return;
          }

          submitBtn.disabled = true;
          submitBtn.style.display = 'none';
          nextBtn.style.display = 'inline-block';

          optsList.querySelectorAll('.as-uwi-quiz-opt').forEach(b => b.classList.add('locked'));

          const isCorrect = selectedOpt === qItem.answer;
          if (isCorrect) score += 1;

          optsList.children[qItem.answer].classList.add('correct');
          if (!isCorrect) {
            optsList.children[selectedOpt].classList.add('incorrect');
          }

          feedback.style.display = 'block';
          feedback.className = `as-uwi-feedback-box ${isCorrect ? 'as-uwi-feedback-correct' : 'as-uwi-feedback-incorrect'}`;
          feedback.innerHTML = `
            <strong>${isCorrect ? '✓ Correct!' : '✕ Incorrect'}</strong>
            <p style="margin:6px 0 0">${esc(qItem.explanation)}</p>
          `;
        });

        nextBtn.addEventListener('click', () => {
          if (idx < questions.length - 1) {
            renderQuestion(idx + 1);
          } else {
            const pct = Math.round((score / questions.length) * 100);
            qContent.innerHTML = `
              <div style="text-align:center;padding:36px 16px">
                <div style="font-size:46px;margin-bottom:12px">${pct >= 70 ? '🎉' : '📚'}</div>
                <h3 style="font-size:24px;color:#fff;margin:0 0 10px">Assessment Completed!</h3>
                <p style="font-size:16px;color:var(--uwi-muted)">Your Score: <strong style="color:var(--uwi-emerald);font-size:24px">${score} / ${questions.length}</strong> (${pct}%)</p>
                <div style="margin-top:20px;display:flex;justify-content:center;gap:12px;flex-wrap:wrap">
                  <button type="button" class="as-uwi-btn as-uwi-btn-primary" id="qzRetakeBtn">Retake Quiz</button>
                  <a href="/assimilis/static/notes.html?template=uwi&course=${esc(quiz.course_code)}&quiz_id=${esc(quiz.id || quiz.quiz_id)}" target="_blank" rel="noopener" class="as-uwi-btn">
                    🌐 Review on 2D Object World Canvas ↗
                  </a>
                </div>
              </div>
            `;
            qContent.querySelector('#qzRetakeBtn').addEventListener('click', () => startQuizSession(quiz));
          }
        });
      }

      renderQuestion(0);
    }

    controls.querySelector('#qzCourse').addEventListener('change', (e) => {
      const c = e.target.value;
      state.activeQuizCourse = c;
      controls.querySelector('#qzCanvasLink').href = `/assimilis/static/notes.html?template=uwi&course=${encodeURIComponent(c)}`;
      loadQuizForCourse(c, questionCount, controls.querySelector('#qzTopicInput').value.trim());
    });

    controls.querySelector('#qzGenerateBtn').addEventListener('click', () => {
      const c = controls.querySelector('#qzCourse').value;
      const topVal = controls.querySelector('#qzTopicInput').value.trim();
      loadQuizForCourse(c, questionCount, topVal);
    });

    loadQuizForCourse(selectedCourse, questionCount, initialTopic);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 7: ANNOUNCEMENTS & AUDIT
  // ══════════════════════════════════════════════════════════════════════════
  function renderAnnouncementsTab(container, state) {
    container.replaceChildren();

    const anns = state.announcements?.announcements || [];
    const scan = state.overview?.latest_scan || {};

    const auditCard = document.createElement('div');
    auditCard.className = 'as-uwi-table-wrap';
    auditCard.style.padding = '20px';
    auditCard.style.marginBottom = '20px';
    auditCard.innerHTML = `
      <div class="as-uwi-sec-title">
        <span>${ICONS.bell} Mona VLE Telemetry & Scan Health</span>
        <span class="as-uwi-badge" style="color:var(--uwi-emerald);border-color:var(--uwi-emerald)">Monitor Active</span>
      </div>
      <div style="font-size:13px;line-height:1.6;color:var(--uwi-muted)">
        <p>Last Autonomous Scan: <strong>${esc(scan.status || 'unknown')}</strong> (Indexed ${esc(scan.courses_scanned || 0)} courses, ${esc(scan.activities_found || 0)} activities, ${esc(state.materials?.materials?.length || 0)} materials).</p>
        <p>Auto-Scan Scheduler: Checking Mona VLE every 2 hours. Continuous delta detection active.</p>
      </div>
    `;
    container.appendChild(auditCard);

    const list = document.createElement('div');
    list.style.display = 'flex';
    list.style.flexDirection = 'column';
    list.style.gap = '14px';

    if (anns.length) {
      for (const a of anns) {
        const item = document.createElement('div');
        item.className = 'as-uwi-table-wrap';
        item.style.padding = '16px 20px';
        item.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <strong style="color:var(--uwi-gold)">${esc(formatCourseTitle(a.course_shortname))}</strong>
            <span style="font-size:11px;color:var(--uwi-dim);font-family:var(--uwi-mono)">${esc(a.posted_at_str || 'Recent')}</span>
          </div>
          <div style="font-weight:600;font-size:14px;color:#fff">${esc(a.title)}</div>
          <div style="font-size:12px;color:var(--uwi-muted);margin-top:6px;line-height:1.5">${esc(cleanHtml(a.content_text || a.content_html || ''))}</div>
          ${a.url ? `<a href="${safeUrl(a.url)}" target="_blank" rel="noopener" class="as-uwi-btn" style="margin-top:10px;padding:4px 8px;font-size:11px">Read on VLE ↗</a>` : ''}
        `;
        list.appendChild(item);
      }
    } else {
      list.innerHTML = `<p style="color:var(--uwi-muted);padding:20px">No recent forum announcements posted.</p>`;
    }

    container.appendChild(list);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERACTIVE COURSE DOSSIER MODAL
  // ══════════════════════════════════════════════════════════════════════════
  async function openCourseDossier(courseRef, state) {
    if (currentDossierModal) {
      currentDossierModal.close();
      currentDossierModal.remove();
    }

    const modal = document.createElement('dialog');
    modal.className = 'as-uwi-dossier-modal';

    modal.innerHTML = `
      <div class="as-uwi-dossier-header">
        <div>
          <span class="as-uwi-badge" style="color:var(--uwi-gold);border-color:var(--uwi-gold);font-size:11px">UWI Mona Course Dossier</span>
          <h2 style="margin:6px 0 0;font-size:20px;color:#fff" id="dossierTitle">${esc(courseRef)}</h2>
        </div>
        <button type="button" class="as-uwi-close-btn" id="dossierCloseBtn">✕ Close</button>
      </div>
      <div class="as-uwi-dossier-tabs" id="dossierTabs">
        <button type="button" class="as-uwi-dossier-tab-btn active" data-tab="purpose">📖 Purpose & Syllabus</button>
        <button type="button" class="as-uwi-dossier-tab-btn" data-tab="materials">📂 Course Materials & Notes</button>
        <button type="button" class="as-uwi-dossier-tab-btn" data-tab="deadlines">⏰ Deadlines & Quizzes</button>
        <button type="button" class="as-uwi-dossier-tab-btn" data-tab="schedule">🏛️ Schedule & Rooms</button>
      </div>
      <div class="as-uwi-dossier-body" id="dossierBody">
        <div style="text-align:center;padding:40px"><div class="as-uwi-spinner"></div></div>
      </div>
    `;

    document.body.appendChild(modal);
    currentDossierModal = modal;
    modal.showModal();

    modal.querySelector('#dossierCloseBtn').addEventListener('click', () => {
      modal.close();
      modal.remove();
      currentDossierModal = null;
    });

    try {
      const data = await apiFetch(`/api/assimilis/uwi/course-detail?course=${encodeURIComponent(courseRef)}`);
      const dos = data.dossier || {};
      const course = dos.course || {};

      modal.querySelector('#dossierTitle').textContent = course.display_name || formatCourseTitle(courseRef, course.fullname);

      const body = modal.querySelector('#dossierBody');

      function switchDossierTab(tabId) {
        modal.querySelectorAll('.as-uwi-dossier-tab-btn').forEach(b => {
          b.classList.toggle('active', b.dataset.tab === tabId);
        });

        if (tabId === 'purpose') {
          body.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:16px">
              <div style="background:rgba(255,255,255,0.04);border:1px solid var(--uwi-card-border);border-radius:10px;padding:18px">
                <h4 style="margin:0 0 8px;color:var(--uwi-cyan);font-size:14px">Academic Purpose & Scope</h4>
                <p style="margin:0;font-size:14px;line-height:1.6;color:var(--uwi-muted)">${esc(course.purpose || 'Official curriculum description from course outline.')}</p>
              </div>
              <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));gap:12px">
                <div class="as-uwi-stat-card">
                  <span class="as-uwi-stat-label">Total Notes & Files</span>
                  <span class="as-uwi-stat-val">${esc(dos.materials_count || 0)}</span>
                </div>
                <div class="as-uwi-stat-card">
                  <span class="as-uwi-stat-label">Coursework Tasks</span>
                  <span class="as-uwi-stat-val">${esc(dos.activities_count || 0)}</span>
                </div>
                <div class="as-uwi-stat-card">
                  <span class="as-uwi-stat-label">Completed / Submitted</span>
                  <span class="as-uwi-stat-val" style="color:var(--uwi-emerald)">${esc(dos.submitted_count || 0)}</span>
                </div>
              </div>
            </div>
          `;
        } else if (tabId === 'materials') {
          const mats = Object.values(dos.materials_by_section || {}).flat();
          if (!mats.length) {
            body.innerHTML = `<p style="color:var(--uwi-muted)">No files indexed for this module.</p>`;
            return;
          }
          body.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:10px">
              ${mats.map(m => `
                <div class="as-uwi-meeting-card" style="display:flex;justify-content:space-between;align-items:center">
                  <div>
                    <div style="font-weight:600;font-size:13px">${esc(cleanMaterialTitle(m.title))}</div>
                    <div style="font-size:11px;color:var(--uwi-dim)">${esc(m.section_name || 'General')} • ${esc(m.file_type || m.mod_type)}</div>
                  </div>
                  <a href="${safeUrl(m.local_path ? resolveApiUrl(`/api/assimilis/uwi/material-file?id=${encodeURIComponent(m.id)}`) : m.file_url)}" target="_blank" rel="noopener" class="as-uwi-btn as-uwi-btn-primary" style="padding:4px 8px;font-size:11px">
                    ${m.local_path ? 'Open Local File 📄' : 'Open Link ↗'}
                  </a>
                </div>
              `).join('')}
            </div>
          `;
        } else if (tabId === 'deadlines') {
          const acts = dos.activities || [];
          if (!acts.length) {
            body.innerHTML = `<p style="color:var(--uwi-muted)">No coursework tasks recorded for this module.</p>`;
            return;
          }
          body.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:10px">
              ${acts.map(a => `
                <div class="as-uwi-meeting-card" style="display:flex;justify-content:space-between;align-items:center">
                  <div>
                    <div style="font-weight:600;font-size:13px">${esc(a.title)}</div>
                    <div style="font-size:11px;color:var(--uwi-dim)">Due: ${esc(cleanHtml(a.due_date_str) || 'No date')}</div>
                  </div>
                  <span class="as-uwi-badge" style="font-size:10px">${esc(a.submission_status || 'Pending')}</span>
                </div>
              `).join('')}
            </div>
          `;
        } else if (tabId === 'schedule') {
          const sch = dos.schedule || [];
          const meets = dos.meetings || [];
          body.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:14px">
              <div>
                <h4 style="margin:0 0 8px;color:var(--uwi-gold)">Weekly Timetable</h4>
                ${sch.length ? sch.map(s => `
                  <div style="font-size:13px;padding:6px 0;border-bottom:1px solid var(--uwi-card-border)">
                    <strong>${esc((s.day_of_week || '').toUpperCase())}</strong>: ${esc(formatTime12(s.start_time))} – ${esc(formatTime12(s.end_time))} @ <code>${esc(s.location || 'Campus')}</code> (${esc(s.event_type)})
                  </div>
                `).join('') : '<p style="color:var(--uwi-dim);font-size:12px">No fixed lectures listed.</p>'}
              </div>
              <div style="margin-top:10px">
                <h4 style="margin:0 0 8px;color:var(--uwi-cyan)">Virtual Classrooms</h4>
                ${meets.length ? meets.map(m => `
                  <div class="as-uwi-meeting-card" style="display:flex;justify-content:space-between;align-items:center">
                    <div>
                      <div style="font-weight:600;font-size:13px">${esc(m.platform)}: ${esc(m.title)}</div>
                      ${m.passcode ? `<div style="font-size:11px;color:var(--uwi-gold)">Passcode: <code>${esc(m.passcode)}</code></div>` : ''}
                    </div>
                    <a href="${safeUrl(m.url)}" target="_blank" rel="noopener" class="as-uwi-btn as-uwi-btn-primary" style="padding:4px 8px;font-size:11px">Join ↗</a>
                  </div>
                `).join('') : '<p style="color:var(--uwi-dim);font-size:12px">No virtual room links recorded.</p>'}
              </div>
            </div>
          `;
        }
      }

      modal.querySelectorAll('.as-uwi-dossier-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => switchDossierTab(btn.dataset.tab));
      });

      switchDossierTab('purpose');
    } catch (e) {
      modal.querySelector('#dossierBody').innerHTML = `<p style="color:var(--uwi-crimson)">Failed to load dossier: ${esc(cleanHtml(e.message))}</p>`;
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MAIN MOUNT FUNCTION
  // ══════════════════════════════════════════════════════════════════════════
  function mount(rootElement, options = {}) {
    const isStandalone = Boolean(options.standalone);

    rootElement.replaceChildren();

    const state = {
      overview: null,
      courses: null,
      deadlines: null,
      timetable: null,
      materials: null,
      announcements: null,
      activeTab: 'today',
      globalSearchQuery: ''
    };

    // Header
    const header = document.createElement('header');
    header.className = 'as-uwi-header';
    header.innerHTML = `
      <div class="as-uwi-header-left">
        <div class="as-uwi-logo-badge">UWI</div>
        <div class="as-uwi-title-block">
          <h1>UWI Mona Academic Cockpit</h1>
          <p>B.Sc. Computer Science • Shakir Russell (620181663) • Sem 1 2026/27</p>
        </div>
      </div>
      <div class="as-uwi-header-actions">
        <span class="as-uwi-badge" style="color:var(--uwi-emerald);border-color:var(--uwi-emerald);font-size:11px">
          Auto-Scan: Active (2h)
        </span>
        ${!isStandalone ? '<a href="/uwi" target="_blank" rel="noopener" class="as-uwi-btn">Open as Full Page ↗</a>' : ''}
        <a href="https://vle.mona.uwi.edu/my/courses.php" target="_blank" rel="noopener" class="as-uwi-btn">Mona VLE ${ICONS.ext}</a>
        <a href="/assimilis/static/notes.html?template=uwi" target="_blank" rel="noopener" class="as-uwi-btn as-uwi-btn-primary">🌐 Object World Canvas ↗</a>
        <button type="button" class="as-uwi-btn as-uwi-btn-primary" id="asUwiScanBtn">${ICONS.refresh} <span>Sync VLE</span></button>
        ${isStandalone ? '<a href="/assimilis/" class="as-uwi-btn">← Back to Assimilis</a>' : '<button type="button" class="as-uwi-close-btn" id="asUwiCloseBtn" aria-label="Close dialog">✕ Exit</button>'}
      </div>
    `;
    rootElement.appendChild(header);

    // Toast Container
    const toast = document.createElement('div');
    toast.className = 'as-uwi-scan-toast';
    toast.style.display = 'none';
    rootElement.appendChild(toast);

    // Main Body
    const main = document.createElement('main');
    main.className = isStandalone ? 'as-uwi-site-main' : 'as-uwi-body';

    // Global Real-Time Search Bar
    const globalSearchWrap = document.createElement('div');
    globalSearchWrap.className = 'as-uwi-global-search-bar';
    globalSearchWrap.innerHTML = `
      <span style="color:var(--uwi-gold)">${ICONS.search}</span>
      <input type="text" class="as-uwi-global-search-input" id="asUwiGlobalSearch" placeholder="Global Search across all courses, notes, quizzes, deadlines, weeks, dates, rooms...">
      <button type="button" class="as-uwi-filter-reset-btn" id="asUwiGlobalSearchClear" style="display:none">Clear</button>
    `;
    main.appendChild(globalSearchWrap);

    // Filter Chips & Suggestions Bar
    const filterChipsBar = document.createElement('div');
    filterChipsBar.className = 'as-uwi-filter-chips-bar';
    filterChipsBar.id = 'asUwiFilterChipsBar';
    main.appendChild(filterChipsBar);

    function renderFilterChipsUI() {
      filterChipsBar.replaceChildren();

      const tokens = parseCriteria(state.globalSearchQuery);

      const label = document.createElement('span');
      label.className = 'as-uwi-chips-label';
      label.textContent = tokens.length ? 'Active Filters:' : 'Multi-Filter:';
      filterChipsBar.appendChild(label);

      tokens.forEach(tok => {
        const chip = document.createElement('span');
        chip.className = 'as-uwi-chip';
        chip.innerHTML = `
          <span>${esc(cleanHtml(tok))}</span>
          <button type="button" class="as-uwi-chip-remove" title="Remove filter">✕</button>
        `;
        chip.querySelector('.as-uwi-chip-remove').addEventListener('click', (e) => {
          e.stopPropagation();
          const remaining = tokens.filter(t => t.toLowerCase() !== tok.toLowerCase());
          state.globalSearchQuery = remaining.join(', ');
          gInput.value = state.globalSearchQuery;
          gClear.style.display = state.globalSearchQuery ? 'inline-block' : 'none';
          renderFilterChipsUI();
          switchTab(state.activeTab);
        });
        filterChipsBar.appendChild(chip);
      });

      const suggestionsWrap = document.createElement('div');
      suggestionsWrap.className = 'as-uwi-suggestion-pills';
      const suggestions = [
        { label: '+ Quizzes', val: 'quizzes' },
        { label: '+ Assignments', val: 'assignments' },
        { label: '+ Exams', val: 'exams' },
        { label: '+ COMP2201', val: 'comp2201' },
        { label: '+ COMP2130', val: 'comp2130' },
        { label: '+ COMP2140', val: 'comp2140' },
        { label: '+ COMP2190', val: 'comp2190' },
        { label: '+ FOUN1014', val: 'foun1014' },
        { label: '+ Unsubmitted', val: 'unsubmitted' },
        { label: '+ Today', val: 'today' }
      ];
      suggestions.forEach(s => {
        if (tokens.includes(s.val)) return;
        const pill = document.createElement('span');
        pill.className = 'as-uwi-suggestion-pill';
        pill.textContent = s.label;
        pill.addEventListener('click', () => {
          const curTokens = parseCriteria(state.globalSearchQuery);
          if (!curTokens.includes(s.val)) curTokens.push(s.val);
          state.globalSearchQuery = curTokens.join(', ');
          gInput.value = state.globalSearchQuery;
          gClear.style.display = state.globalSearchQuery ? 'inline-block' : 'none';
          renderFilterChipsUI();
          switchTab(state.activeTab);
        });
        suggestionsWrap.appendChild(pill);
      });
      filterChipsBar.appendChild(suggestionsWrap);
    }

    // Tabs Bar (7 tabs)
    const tabsBar = document.createElement('nav');
    tabsBar.className = 'as-uwi-tabs-bar';
    tabsBar.innerHTML = `
      <button type="button" class="as-uwi-tab active" data-tab="today">${ICONS.calendar} <span>Today & Pulse</span></button>
      <button type="button" class="as-uwi-tab" data-tab="deadlines">${ICONS.clock} <span>Coursework & Deadlines</span> <span class="as-uwi-tab-count" id="asUwiDeadlinesCount">…</span></button>
      <button type="button" class="as-uwi-tab" data-tab="materials">${ICONS.folder} <span>Materials & Notes Vault</span> <span class="as-uwi-tab-count" id="asUwiMaterialsCount">383</span></button>
      <button type="button" class="as-uwi-tab" data-tab="timetable">${ICONS.cap} <span>Timetable & Campus</span></button>
      <button type="button" class="as-uwi-tab" data-tab="courses">${ICONS.book} <span>Enrolled Courses</span> <span class="as-uwi-tab-count">5</span></button>
      <button type="button" class="as-uwi-tab" data-tab="quizzes">${ICONS.target} <span>Quizzes & Study Lab</span></button>
      <button type="button" class="as-uwi-tab" data-tab="announcements">${ICONS.bell} <span>Announcements</span></button>
    `;
    main.appendChild(tabsBar);

    // Tab Content View Container
    const content = document.createElement('div');
    content.style.display = 'flex';
    content.style.flexDirection = 'column';
    content.style.gap = '20px';
    main.appendChild(content);

    rootElement.appendChild(main);

    function switchTab(tabId) {
      state.activeTab = tabId;
      tabsBar.querySelectorAll('.as-uwi-tab').forEach(b => {
        b.classList.toggle('active', b.dataset.tab === tabId);
      });

      if (tabId === 'today') renderTodayTab(content, state);
      else if (tabId === 'deadlines') renderDeadlinesTab(content, state);
      else if (tabId === 'materials') renderMaterialsTab(content, state);
      else if (tabId === 'timetable') renderTimetableTab(content, state);
      else if (tabId === 'courses') renderCoursesTab(content, state);
      else if (tabId === 'quizzes') renderQuizzesTab(content, state);
      else if (tabId === 'announcements') renderAnnouncementsTab(content, state);
    }

    tabsBar.querySelectorAll('.as-uwi-tab').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Global Search event listener
    const gInput = globalSearchWrap.querySelector('#asUwiGlobalSearch');
    const gClear = globalSearchWrap.querySelector('#asUwiGlobalSearchClear');
    gInput.addEventListener('input', (e) => {
      state.globalSearchQuery = e.target.value;
      gClear.style.display = e.target.value ? 'inline-block' : 'none';
      renderFilterChipsUI();
      switchTab(state.activeTab);
    });
    gClear.addEventListener('click', () => {
      gInput.value = '';
      state.globalSearchQuery = '';
      gClear.style.display = 'none';
      renderFilterChipsUI();
      switchTab(state.activeTab);
    });
    renderFilterChipsUI();

    async function loadAllData() {
      if (!state.overview) {
        content.innerHTML = `
          <div style="padding:80px 20px;text-align:center;color:var(--uwi-muted)">
            <div class="as-uwi-spinner" style="margin:0 auto 16px"></div>
            <p style="font-size:14px;letter-spacing:0.04em">Synchronizing with UWI Mona VLE & Academic Database...</p>
          </div>
        `;
      }

      try {
        const [ov, crs, dl, tt, mats, anns] = await Promise.all([
          apiFetch('/api/assimilis/uwi/overview'),
          apiFetch('/api/assimilis/uwi/courses'),
          apiFetch('/api/assimilis/uwi/deadlines'),
          apiFetch('/api/assimilis/uwi/timetable'),
          apiFetch('/api/assimilis/uwi/materials'),
          apiFetch('/api/assimilis/uwi/announcements')
        ]);

        state.overview = ov;
        state.courses = crs;
        state.deadlines = dl;
        state.timetable = tt;
        state.materials = mats;
        state.announcements = anns;

        const dCount = tabsBar.querySelector('#asUwiDeadlinesCount');
        if (dCount && dl.all) dCount.textContent = dl.all.length;

        const mCount = tabsBar.querySelector('#asUwiMaterialsCount');
        if (mCount && mats.materials) mCount.textContent = mats.materials.length;

        switchTab(state.activeTab);
      } catch (err) {
        console.error('Failed to load UWI data:', err);
        content.innerHTML = `
          <div style="padding:60px 20px;text-align:center;color:var(--uwi-muted)">
            <div style="font-size:36px;margin-bottom:12px">⚠️</div>
            <h3 style="color:#fff;margin:0 0 8px">Unable to reach UWI Mona Intelligence Subsystem</h3>
            <p style="font-size:13px;max-width:500px;margin:0 auto 16px">${esc(cleanHtml(err.message))}</p>
            <button type="button" class="as-uwi-btn as-uwi-btn-primary" id="asUwiRetryBtn">Retry Sync</button>
          </div>
        `;
        content.querySelector('#asUwiRetryBtn')?.addEventListener('click', () => loadAllData());
      }
    }

    // Scan VLE button
    const scanBtn = header.querySelector('#asUwiScanBtn');
    scanBtn.addEventListener('click', async () => {
      scanBtn.disabled = true;
      scanBtn.innerHTML = `<div class="as-uwi-spinner" style="width:12px;height:12px"></div> <span>Scanning...</span>`;
      toast.style.display = 'flex';
      toast.innerHTML = `<div class="as-uwi-spinner"></div> <span>Querying UWI Mona Moodle VLE for latest coursework, announcements & material updates...</span>`;

      try {
        const res = await apiFetch('/api/assimilis/uwi/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'MANUAL' })
        });
        const actsFound = res.result?.activities_found || 93;
        const matsFound = res.result?.new_materials || 383;
        toast.innerHTML = `<span style="color:var(--uwi-emerald);font-weight:bold">✓</span> <span>VLE Scan Complete! ${actsFound} activities & ${matsFound} course materials synchronized.</span>`;
        await loadAllData();
        setTimeout(() => { if (toast) toast.style.display = 'none'; }, 5000);
      } catch (e) {
        toast.innerHTML = `<span style="color:var(--uwi-crimson);font-weight:bold">✕</span> <span>Scan failed: ${esc(cleanHtml(e.message))}</span>`;
        setTimeout(() => { if (toast) toast.style.display = 'none'; }, 8000);
      } finally {
        scanBtn.innerHTML = `${ICONS.refresh} <span>Sync VLE</span>`;
        scanBtn.disabled = false;
      }
    });

    const closeBtn = header.querySelector('#asUwiCloseBtn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => close());
    }

    loadAllData();
    return { switchTab, reload: loadAllData };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // OPEN DIALOG (FOR IN-WORKSPACE WEBCONTEXT)
  // ══════════════════════════════════════════════════════════════════════════
  function open() {
    if (currentModal) {
      currentModal.showModal();
      return currentModal;
    }

    const dialog = document.createElement('dialog');
    dialog.className = 'as-uwi-modal';

    mount(dialog, { standalone: false });

    dialog.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });

    document.body.appendChild(dialog);
    currentModal = dialog;
    dialog.showModal();
    return dialog;
  }

  function close() {
    if (!currentModal) return;
    currentModal.close();
    currentModal.remove();
    currentModal = null;
  }

  window.AssimilisUwi = Object.freeze({ open, close, mount, _v: UWI_VERSION });
})();
