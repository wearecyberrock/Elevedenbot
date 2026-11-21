// Standalone Full-Window GUI for Apache Superset (Assimilated)
// Renders authentic Superset Dashboards, Explore Chart Builder, SQL Lab & CSV Datasets
// using exact Apache-2.0 tokens, palettes & assets from window.SupersetUI,
// backed by /api/world/superset and synced live with the Assimilis canvas via BroadcastChannel.
(function () {
  'use strict';

  var lib = window.SupersetUI || {};
  var params = new URLSearchParams(location.search);
  var objId = params.get('obj') || '';
  var isEmbed = params.get('embed') === '1';
  var inShell = (function () { try { return window.self !== window.top; } catch (_) { return true; } })();
  var chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('assimilis-superset') : null;

  var state = {
    tab: params.get('tab') || 'dashboards',
    data: null,
    activeDashId: 'dash-assimilis-exec',
    activeScheme: 'supersetColors',
    activeTable: '',
    sqlText: 'SELECT status, priority, COUNT(*) AS threads\nFROM chatwoot_conversations\nGROUP BY status, priority\nORDER BY threads DESC;',
    sqlResult: null,
    sqlError: '',
    aiPrompt: '',
    aiAnswer: '',
    aiBusy: false,
    filterText: '',
    explore: {
      title: 'Custom Business Metric',
      viz_type: 'echarts_timeseries_bar',
      table: 'project_work_packages',
      dimension: 'status',
      metric_col: 'estimate_hours',
      aggregate: 'SUM',
      number_format: ',.1f',
      color_scheme: 'supersetColors',
      filter_col: '',
      filter_op: 'EQUALS',
      filter_val: ''
    },
    explorePreview: null,
    csvName: 'custom_sales',
    csvText: 'region,quarter,revenue,orders\nNorth America,Q1,42800,145\nEurope,Q1,31200,98\nAPAC,Q1,24600,84\nNorth America,Q2,51900,172\nEurope,Q2,38400,119',
    loading: true,
    error: '',
    toast: ''
  };

  function getCsrf() {
    var cfg = window.__HERMES_CONFIG__ || {};
    return cfg.csrfToken || '';
  }

  async function api(body) {
    var headers = { 'Content-Type': 'application/json' };
    var tok = getCsrf();
    if (tok) headers['X-CSRF-Token'] = tok;
    var res = await fetch('../api/world/superset', {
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
    try { localStorage.setItem('superset-theme', mode); localStorage.setItem('hermes-theme', mode); } catch (e) {}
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
      if (target && target !== window && target.AssimilisWorld && target.AssimilisWorld.supersetSync && objId) {
        target.AssimilisWorld.supersetSync(objId, patch);
      }
    } catch (e) {}
    if (chan) {
      try { chan.postMessage(Object.assign({ source: 'standalone', objId: objId }, patch)); } catch (e) {}
    }
  }

  function showToast(msg) {
    state.toast = msg;
    render();
    setTimeout(function () {
      if (state.toast === msg) {
        state.toast = '';
        render();
      }
    }, 3200);
  }

  async function loadState(forceSync) {
    state.loading = true;
    state.error = '';
    render();
    try {
      var snap = await api({ op: forceSync ? 'refresh_sources' : 'state' });
      state.data = snap;
      if (snap.dashboards && snap.dashboards.length && !snap.dashboards.some(function (d) { return d.id === state.activeDashId; })) {
        state.activeDashId = snap.dashboards[0].id;
      }
      if (!state.activeTable && snap.tables && snap.tables.length) {
        state.activeTable = snap.tables[0].name;
      }
      if (snap.tables && snap.tables.length && !snap.tables.some(function (t) { return t.name === state.explore.table; })) {
        state.explore.table = snap.tables[0].name;
      }
      syncExploreColumns();
      notifyCanvas({ tab: state.tab, dashId: state.activeDashId, refresh: true });
    } catch (e) {
      state.error = e.message || String(e);
    } finally {
      state.loading = false;
      render();
    }
  }

  function getTableObj(name) {
    var list = (state.data && state.data.tables) || [];
    return list.find(function (t) { return t.name === name; }) || list[0] || null;
  }

  function syncExploreColumns() {
    var tb = getTableObj(state.explore.table);
    if (!tb || !tb.columns.length) return;
    var cols = tb.columns.map(function (c) { return c.name; });
    if (!cols.includes(state.explore.dimension)) state.explore.dimension = cols[0];
    if (state.explore.metric_col !== '*' && !cols.includes(state.explore.metric_col)) {
      var numCol = tb.columns.find(function (c) { return /REAL|INT|NUM/i.test(c.type || ''); });
      state.explore.metric_col = numCol ? numCol.name : '*';
    }
  }

  async function runSql(customSql) {
    var sql = customSql !== undefined ? customSql : state.sqlText;
    state.sqlText = sql;
    state.sqlError = '';
    render();
    try {
      var res = await api({ op: 'sql_run', sql: sql, limit: lib.PREVIEW_QUERY_LIMIT || 100 });
      state.sqlResult = res;
      if (state.data && res.query_history) state.data.query_history = res.query_history;
      showToast('Query completed in ' + res.elapsed_ms + ' ms (' + res.rowcount + ' rows)');
    } catch (e) {
      state.sqlError = e.message || String(e);
      render();
    }
  }

  async function runExplorePreview() {
    try {
      var filters = [];
      if (state.explore.filter_col) {
        filters.push({ column: state.explore.filter_col, operator: state.explore.filter_op, value: state.explore.filter_val });
      }
      var res = await api({
        op: 'chart_data',
        table: state.explore.table,
        viz_type: state.explore.viz_type,
        dimension: state.explore.dimension,
        metric_col: state.explore.metric_col,
        aggregate: state.explore.aggregate,
        filters: filters
      });
      state.explorePreview = res;
      render();
    } catch (e) {
      showToast(e.message || String(e));
    }
  }

  async function saveExploreChart() {
    try {
      var filters = [];
      if (state.explore.filter_col) {
        filters.push({ column: state.explore.filter_col, operator: state.explore.filter_op, value: state.explore.filter_val });
      }
      var snap = await api({
        op: 'chart_save',
        chart: {
          title: state.explore.title,
          viz_type: state.explore.viz_type,
          table: state.explore.table,
          dimension: state.explore.dimension,
          metric_col: state.explore.metric_col,
          aggregate: state.explore.aggregate,
          number_format: state.explore.number_format,
          color_scheme: state.explore.color_scheme,
          dashboard_id: state.activeDashId,
          filters: filters
        }
      });
      state.data = snap;
      state.tab = 'dashboards';
      notifyCanvas({ refresh: true });
      showToast('Chart pinned to dashboard');
    } catch (e) {
      showToast(e.message || String(e));
    }
  }

  async function deleteChart(id) {
    try {
      state.data = await api({ op: 'chart_delete', id: id });
      notifyCanvas({ refresh: true });
      showToast('Chart removed');
    } catch (e) {
      showToast(e.message || String(e));
    }
  }

  async function exportCsv(sql, table) {
    try {
      var res = await api({ op: 'export_csv', sql: sql || '', table: table || '' });
      var blob = new Blob([res.csv || ''], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (table || 'superset-query') + '.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('Exported ' + res.rowcount + ' rows to CSV');
    } catch (e) {
      showToast(e.message || String(e));
    }
  }

  async function uploadCsv() {
    try {
      var snap = await api({ op: 'upload_csv', table: state.csvName, csv: state.csvText });
      state.data = snap;
      state.activeTable = snap.uploaded_table;
      state.sqlText = 'SELECT * FROM "' + snap.uploaded_table + '" LIMIT 50;';
      state.tab = 'sqllab';
      notifyCanvas({ refresh: true });
      showToast('Uploaded ' + snap.uploaded_table + ' (' + snap.uploaded_rows + ' rows)');
      runSql();
    } catch (e) {
      showToast(e.message || String(e));
    }
  }

  async function dropCustomTable(tname) {
    try {
      state.data = await api({ op: 'table_drop', table: tname });
      notifyCanvas({ refresh: true });
      showToast('Dropped ' + tname);
    } catch (e) {
      showToast(e.message || String(e));
    }
  }

  async function askHermesAnalyst() {
    var q = state.aiPrompt.trim();
    if (!q || state.aiBusy) return;
    state.aiBusy = true;
    state.aiAnswer = '';
    render();
    try {
      var schemaSummary = ((state.data && state.data.tables) || []).map(function (t) {
        return t.name + '(' + t.columns.map(function (c) { return c.name; }).join(', ') + ')';
      }).join('; ');
      var headers = { 'Content-Type': 'application/json' };
      var tok = getCsrf();
      if (tok) headers['X-CSRF-Token'] = tok;
      var sRes = await fetch('../api/session/new', { method: 'POST', credentials: 'same-origin', headers: headers, body: '{}' });
      var sData = await sRes.json().catch(function () { return {}; });
      var sessionId = sData.session_id || '';
      var prompt = 'You are Apache Superset Data Analyst inside Assimilis. Available SQLite tables: ' + schemaSummary +
        '. Question: "' + q + '". Give a crisp 2-3 sentence business insight AND one valid read-only SQLite SELECT query wrapped in ```sql ... ```.';
      var cRes = await fetch('../api/chat/start', {
        method: 'POST',
        credentials: 'same-origin',
        headers: headers,
        body: JSON.stringify({ session_id: sessionId, message: prompt })
      });
      var cData = await cRes.json().catch(function () { return {}; });
      if (cData.reply) {
        state.aiAnswer = cData.reply;
      } else {
        state.aiAnswer = 'Hermes analyst queued request. You can run SQL directly in SQL Lab using tables: ' +
          ((state.data && state.data.tables) || []).slice(0, 4).map(function (t) { return t.name; }).join(', ');
      }
      var sqlMatch = String(state.aiAnswer).match(/```sql\s*([\s\S]*?)```/i);
      if (sqlMatch && sqlMatch[1]) {
        state.sqlText = sqlMatch[1].trim();
        try { state.sqlResult = await api({ op: 'sql_run', sql: state.sqlText, limit: 100 }); } catch (_) {}
      }
    } catch (e) {
      state.aiAnswer = 'Analyst note: ' + (e.message || String(e));
    } finally {
      state.aiBusy = false;
      render();
    }
  }

  function renderDashboards() {
    var d = state.data || { dashboards: [], charts: [], chart_results: {}, tables: [] };
    var dash = (d.dashboards || []).find(function (x) { return x.id === state.activeDashId; }) || (d.dashboards || [])[0];
    var q = state.filterText.trim().toLowerCase();
    var charts = (d.charts || []).filter(function (c) {
      if (dash && c.dashboard_id && c.dashboard_id !== dash.id) return false;
      if (q && !String(c.title).toLowerCase().includes(q) && !String(c.table).toLowerCase().includes(q)) return false;
      return true;
    });

    var cards = charts.map(function (c) {
      var res = (d.chart_results && d.chart_results[c.id]) || { rows: [] };
      var overridden = Object.assign({}, c, { color_scheme: state.activeScheme || c.color_scheme || 'supersetColors' });
      var cls = 'chart-card' + (c.viz_type === 'big_number' ? ' chart-card--kpi' : (c.size === 'wide' ? ' chart-card--wide' : ''));
      return '<section class="' + cls + '" data-chart-id="' + esc(c.id) + '">' +
        '<div class="chart-card-header">' +
          '<div style="min-width:0">' +
            '<h3 class="chart-card-title">' + esc(c.title) + '</h3>' +
            '<div class="chart-card-sub">' + esc(c.table) + ' · ' + esc(c.aggregate) + '(' + esc(c.metric_col) + ')</div>' +
          '</div>' +
          '<div style="display:flex;gap:4px;flex-shrink:0">' +
            '<button type="button" class="superset-btn superset-btn--sm" data-act="inspect-chart" data-id="' + esc(c.id) + '" title="Open in SQL Lab">SQL</button>' +
            '<button type="button" class="superset-btn superset-btn--sm" data-act="del-chart" data-id="' + esc(c.id) + '" title="Remove chart">✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="chart-card-body">' + (lib.renderChartSvg ? lib.renderChartSvg(overridden, res.rows || []) : '') + '</div>' +
      '</section>';
    }).join('');

    var dashOpts = (d.dashboards || []).map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (x.id === (dash && dash.id) ? ' selected' : '') + '>' + esc(x.title) + '</option>';
    }).join('');

    var schemeOpts = (lib.CATEGORICAL_SCHEMES || []).map(function (s) {
      return '<option value="' + esc(s.id) + '"' + (s.id === state.activeScheme ? ' selected' : '') + '>' + esc(s.label || s.id) + '</option>';
    }).join('');

    var totalRows = (d.tables || []).reduce(function (acc, t) { return acc + (t.row_count || 0); }, 0);

    return '<div class="superset-toolbar">' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<select class="superset-select" id="spDashSel" aria-label="Dashboard">' + dashOpts + '</select>' +
          '<span class="superset-tag superset-tag--success">Published</span>' +
          '<span class="superset-tag superset-tag--primary">' + esc(String((d.tables || []).length)) + ' tables · ' + esc(String(totalRows)) + ' rows synced</span>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<select class="superset-select" id="spSchemeSel" title="Superset Color Scheme" aria-label="Color Scheme">' + schemeOpts + '</select>' +
          '<button type="button" class="superset-btn superset-btn--secondary" id="spRefreshBtn">↻ Sync Live Sources</button>' +
          '<button type="button" class="superset-btn superset-btn--primary" id="spAddChartBtn">+ Add Chart</button>' +
        '</div>' +
      '</div>' +
      '<div class="superset-main">' +
        '<aside class="superset-filter-bar">' +
          '<div style="font-weight:600;font-size:13px">Dashboard Filters</div>' +
          '<input class="superset-input" id="spFilterInput" type="search" placeholder="Filter charts or table…" value="' + esc(state.filterText) + '">' +
          '<div style="font-weight:600;font-size:12px;margin-top:6px">Synced Assimilis Sources</div>' +
          '<div style="display:flex;flex-direction:column;gap:4px">' +
            (d.tables || []).map(function (t) {
              return '<button type="button" class="superset-schema-item" data-act="open-table-sql" data-table="' + esc(t.name) + '">' +
                '<span>' + esc(t.name) + '</span><span class="superset-tag" style="margin:0">' + esc(String(t.row_count)) + '</span></button>';
            }).join('') +
          '</div>' +
        '</aside>' +
        '<div class="superset-workspace">' +
          '<div class="superset-ai-bar">' +
            '<span class="superset-tag superset-tag--primary" style="margin:0">Hermes SQL Analyst</span>' +
            '<input class="superset-input" id="spAiInput" style="flex:1" placeholder="Ask about your revenue, Chatwoot tickets, SEO health, project hours or AI spend…" value="' + esc(state.aiPrompt) + '">' +
            '<button type="button" class="superset-btn superset-btn--primary" id="spAiBtn"' + (state.aiBusy ? ' disabled' : '') + '>' + (state.aiBusy ? 'Analyzing…' : 'Ask BI AI') + '</button>' +
          '</div>' +
          (state.aiAnswer ? '<div class="superset-panel"><strong>Analyst Answer</strong><div style="white-space:pre-wrap;font-size:13px">' + esc(state.aiAnswer) + '</div></div>' : '') +
          '<div class="superset-dashboard-grid">' + (cards || '<div class="superset-panel" style="grid-column:span 12">No charts matched filter. Click + Add Chart to build one.</div>') + '</div>' +
        '</div>' +
      '</div>';
  }

  function renderExplore() {
    var d = state.data || { tables: [] };
    var ex = state.explore;
    var tb = getTableObj(ex.table);
    var cols = tb ? tb.columns.map(function (c) { return c.name; }) : [];
    var preview = state.explorePreview || { rows: [] };
    var chartSpec = {
      title: ex.title,
      viz_type: ex.viz_type,
      dimension: ex.dimension,
      metric_alias: 'value',
      number_format: ex.number_format,
      color_scheme: ex.color_scheme
    };

    var tableOpts = (d.tables || []).map(function (t) {
      return '<option value="' + esc(t.name) + '"' + (t.name === ex.table ? ' selected' : '') + '>' + esc(t.name) + ' (' + t.row_count + ')</option>';
    }).join('');
    var colOpts = cols.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === ex.dimension ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var metricColOpts = '<option value="*"' + (ex.metric_col === '*' ? ' selected' : '') + '>*</option>' + cols.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === ex.metric_col ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var aggOpts = Object.keys(lib.AGGREGATES || { COUNT: 'COUNT', SUM: 'SUM', AVG: 'AVG', MIN: 'MIN', MAX: 'MAX' }).map(function (a) {
      return '<option value="' + esc(a) + '"' + (a === ex.aggregate ? ' selected' : '') + '>' + esc(a) + '</option>';
    }).join('');
    var schemeOpts = (lib.CATEGORICAL_SCHEMES || []).map(function (s) {
      return '<option value="' + esc(s.id) + '"' + (s.id === ex.color_scheme ? ' selected' : '') + '>' + esc(s.label || s.id) + '</option>';
    }).join('');
    var fmtOpts = ['SMART_NUMBER', ',d', ',.1f', ',.2f', '$,.2f', '$,d', ',.0%', ',.1%', '.2s'].map(function (f) {
      return '<option value="' + esc(f) + '"' + (f === ex.number_format ? ' selected' : '') + '>' + esc(f) + '</option>';
    }).join('');

    return '<div class="superset-workspace">' +
      '<div style="display:grid;grid-template-columns:320px minmax(0,1fr);gap:16px">' +
        '<div class="superset-panel">' +
          '<strong>Chart Builder (Explore)</strong>' +
          '<label class="superset-muted">Chart Title<input class="superset-input" id="exTitle" style="width:100%" value="' + esc(ex.title) + '"></label>' +
          '<label class="superset-muted">Dataset (Table)<select class="superset-select" id="exTable" style="width:100%">' + tableOpts + '</select></label>' +
          '<label class="superset-muted">Visualization Type<select class="superset-select" id="exViz" style="width:100%">' +
            '<option value="echarts_timeseries_bar"' + (ex.viz_type === 'echarts_timeseries_bar' ? ' selected' : '') + '>Bar Chart</option>' +
            '<option value="echarts_timeseries_line"' + (ex.viz_type === 'echarts_timeseries_line' ? ' selected' : '') + '>Line Chart</option>' +
            '<option value="echarts_area"' + (ex.viz_type === 'echarts_area' ? ' selected' : '') + '>Area Chart</option>' +
            '<option value="pie"' + (ex.viz_type === 'pie' ? ' selected' : '') + '>Donut / Pie Chart</option>' +
            '<option value="big_number"' + (ex.viz_type === 'big_number' ? ' selected' : '') + '>Big Number KPI</option>' +
            '<option value="table"' + (ex.viz_type === 'table' ? ' selected' : '') + '>Data Table</option>' +
          '</select></label>' +
          '<label class="superset-muted">Dimension (Group By)<select class="superset-select" id="exDim" style="width:100%">' + colOpts + '</select></label>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
            '<label class="superset-muted">Aggregate<select class="superset-select" id="exAgg" style="width:100%">' + aggOpts + '</select></label>' +
            '<label class="superset-muted">Column<select class="superset-select" id="exMetricCol" style="width:100%">' + metricColOpts + '</select></label>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
            '<label class="superset-muted">Number Format<select class="superset-select" id="exFmt" style="width:100%">' + fmtOpts + '</select></label>' +
            '<label class="superset-muted">Palette<select class="superset-select" id="exScheme" style="width:100%">' + schemeOpts + '</select></label>' +
          '</div>' +
          '<div style="display:flex;gap:8px;margin-top:6px">' +
            '<button type="button" class="superset-btn" id="exRunBtn" style="flex:1">Run Query</button>' +
            '<button type="button" class="superset-btn superset-btn--primary" id="exSaveBtn" style="flex:1">Save to Dashboard</button>' +
          '</div>' +
        '</div>' +
        '<div class="superset-panel">' +
          '<div style="display:flex;justify-content:space-between;align-items:center">' +
            '<strong>' + esc(ex.title) + '</strong>' +
            '<span class="superset-tag superset-tag--info">' + esc(ex.viz_type) + '</span>' +
          '</div>' +
          '<div style="padding:12px 0">' + (lib.renderChartSvg ? lib.renderChartSvg(chartSpec, preview.rows || []) : '') + '</div>' +
          (preview.sql ? '<pre style="margin:0;padding:10px;border-radius:6px;background:var(--sp-color-fill-alter);font-family:var(--sp-font-family-code);font-size:12px;overflow:auto">' + esc(preview.sql) + '</pre>' : '') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderSqlLab() {
    var d = state.data || { tables: [], saved_queries: [], query_history: [] };
    var tables = d.tables || [];
    var curTb = getTableObj(state.activeTable || (tables[0] && tables[0].name));
    var kwChips = (lib.SQL_KEYWORDS || []).slice(0, 14).map(function (kw) {
      return '<button type="button" class="superset-btn superset-btn--sm" data-act="kw" data-kw="' + esc(kw) + '">' + esc(kw) + '</button>';
    }).join('');
    var res = state.sqlResult;
    var tableHtml = '';
    if (res && res.columns && res.columns.length) {
      tableHtml = '<div class="superset-table-wrap" style="max-height:320px"><table class="superset-table"><thead><tr>' +
        res.columns.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') +
        '</tr></thead><tbody>' +
        res.rows.map(function (r) {
          return '<tr>' + res.columns.map(function (c) { return '<td>' + esc(r[c] == null ? '' : r[c]) + '</td>'; }).join('') + '</tr>';
        }).join('') +
        '</tbody></table></div>';
    }

    return '<div class="superset-workspace">' +
      '<div class="superset-sqllab">' +
        '<aside class="superset-panel" style="overflow-y:auto">' +
          '<strong>Schema Explorer</strong>' +
          '<div style="display:flex;flex-direction:column;gap:3px">' +
            tables.map(function (t) {
              return '<button type="button" class="superset-schema-item' + (curTb && t.name === curTb.name ? ' is-active' : '') + '" data-act="sel-table" data-table="' + esc(t.name) + '">' +
                '<span style="overflow:hidden;text-overflow:ellipsis">' + esc(t.name) + '</span><span class="superset-tag" style="margin:0">' + esc(String(t.row_count)) + '</span></button>';
            }).join('') +
          '</div>' +
          (curTb ? '<div style="margin-top:8px;border-top:1px solid var(--sp-color-border-secondary);padding-top:8px">' +
            '<div style="font-weight:600;font-size:12px;margin-bottom:4px">Columns (' + esc(curTb.name) + ')</div>' +
            curTb.columns.map(function (c) {
              return '<div style="display:flex;justify-content:space-between;font-size:12px;padding:2px 0"><span>' + esc(c.name) + '</span><span class="superset-muted">' + esc(c.type) + '</span></div>';
            }).join('') +
          '</div>' : '') +
        '</aside>' +
        '<div class="superset-panel">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">' +
            '<strong>SQL Lab Editor (Read-Only SQLite Engine)</strong>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<select class="superset-select" id="sqlSavedSel"><option value="">Saved Queries…</option>' +
                (d.saved_queries || []).map(function (sq) { return '<option value="' + esc(sq.id) + '">' + esc(sq.title) + '</option>'; }).join('') +
              '</select>' +
              '<button type="button" class="superset-btn" id="sqlExportBtn">Export CSV</button>' +
              '<button type="button" class="superset-btn superset-btn--primary" id="sqlRunBtn">▶ Run Query</button>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:4px;flex-wrap:wrap">' + kwChips + '</div>' +
          '<textarea class="superset-textarea" id="sqlEditor" rows="6" spellcheck="false">' + esc(state.sqlText) + '</textarea>' +
          (state.sqlError ? '<div class="superset-error">' + esc(state.sqlError) + '</div>' : '') +
          (res ? '<div style="display:flex;align-items:center;gap:8px"><span class="superset-tag superset-tag--success">Success</span><span class="superset-muted">' + esc(String(res.rowcount)) + ' rows · ' + esc(String(res.elapsed_ms)) + ' ms</span></div>' + tableHtml : '<div class="superset-muted">Click Run Query or select any table on the left to preview rows.</div>') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderDatasets() {
    var d = state.data || { tables: [], custom_tables: [] };
    var customSet = new Set(d.custom_tables || []);
    return '<div class="superset-workspace">' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">' +
        '<div class="superset-panel">' +
          '<div style="display:flex;justify-content:space-between;align-items:center">' +
            '<strong>All SQLite Datasets</strong>' +
            '<button type="button" class="superset-btn superset-btn--secondary" id="dsRefreshBtn">↻ Sync Assimilis Stores</button>' +
          '</div>' +
          '<div class="superset-table-wrap"><table class="superset-table"><thead><tr><th>Table</th><th>Rows</th><th>Source</th><th>Action</th></tr></thead><tbody>' +
            (d.tables || []).map(function (t) {
              var isCustom = customSet.has(t.name);
              return '<tr><td><strong>' + esc(t.name) + '</strong></td><td>' + esc(String(t.row_count)) + '</td>' +
                '<td><span class="superset-tag ' + (isCustom ? 'superset-tag--info' : 'superset-tag--success') + '">' + (isCustom ? 'CSV Upload' : 'Assimilis Sync') + '</span></td>' +
                '<td><button type="button" class="superset-btn superset-btn--sm" data-act="open-table-sql" data-table="' + esc(t.name) + '">Query</button> ' +
                (isCustom ? '<button type="button" class="superset-btn superset-btn--sm" data-act="drop-table" data-table="' + esc(t.name) + '">Drop</button>' : '') + '</td></tr>';
            }).join('') +
          '</tbody></table></div>' +
        '</div>' +
        '<div class="superset-panel">' +
          '<strong>Upload CSV to SQLite</strong>' +
          '<label class="superset-muted">Table Name<input class="superset-input" id="csvTableInput" style="width:100%" value="' + esc(state.csvName) + '"></label>' +
          '<label class="superset-muted">CSV Data (header row + data)<textarea class="superset-textarea" id="csvTextInput" rows="8">' + esc(state.csvText) + '</textarea></label>' +
          '<button type="button" class="superset-btn superset-btn--primary" id="csvUploadBtn">Upload &amp; Query in SQL Lab</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function render() {
    var root = document.getElementById('root');
    if (!root) return;
    var theme = getTheme();
    var logo = theme === 'dark' && lib.LOGO_DARK_SVG ? lib.LOGO_DARK_SVG : (lib.LOGO_SVG || '<strong>Apache Superset</strong>');
    var tabs = [
      ['dashboards', 'Dashboards'],
      ['explore', 'Explore (Charts)'],
      ['sqllab', 'SQL Lab'],
      ['datasets', 'Datasets & CSV']
    ];
    var bodyHtml = state.loading && !state.data
      ? '<div class="superset-workspace"><div class="superset-panel">Syncing Assimilis World tables into Superset SQLite…</div></div>'
      : state.error
        ? '<div class="superset-workspace"><div class="superset-error">' + esc(state.error) + '</div></div>'
        : (state.tab === 'explore' ? renderExplore() : state.tab === 'sqllab' ? renderSqlLab() : state.tab === 'datasets' ? renderDatasets() : renderDashboards());

    root.innerHTML = '<div class="superset-shell" data-theme="' + esc(theme) + '">' +
      '<header class="superset-header">' +
        '<div style="display:flex;align-items:center;gap:18px;min-width:0">' +
          '<div class="superset-brand">' + logo + '</div>' +
          '<nav class="superset-nav-tabs" role="tablist">' +
            tabs.map(function (t) {
              return '<button type="button" class="superset-tab-btn' + (state.tab === t[0] ? ' is-active' : '') + '" role="tab" aria-selected="' + (state.tab === t[0]) + '" data-tab="' + esc(t[0]) + '">' + esc(t[1]) + '</button>';
            }).join('') +
          '</nav>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px">' +
          (state.toast ? '<span class="superset-tag superset-tag--success">' + esc(state.toast) + '</span>' : '') +
          '<button type="button" class="superset-btn" id="spThemeBtn">' + (theme === 'dark' ? '☀ Light' : '☾ Dark') + '</button>' +
          (!isEmbed && !inShell ? '<a class="superset-btn" href="../">← Assimilis</a>' : '') +
        '</div>' +
      '</header>' +
      bodyHtml +
    '</div>';

    wireEvents();
  }

  function wireEvents() {
    document.querySelectorAll('[data-tab]').forEach(function (el) {
      el.onclick = function () {
        state.tab = el.getAttribute('data-tab');
        if (state.tab === 'explore' && !state.explorePreview) runExplorePreview();
        render();
      };
    });
    var th = document.getElementById('spThemeBtn');
    if (th) th.onclick = function () { setTheme(getTheme() === 'dark' ? 'light' : 'dark'); };

    var dashSel = document.getElementById('spDashSel');
    if (dashSel) dashSel.onchange = function () { state.activeDashId = dashSel.value; render(); };

    var schSel = document.getElementById('spSchemeSel');
    if (schSel) schSel.onchange = function () { state.activeScheme = schSel.value; render(); };

    var flt = document.getElementById('spFilterInput');
    if (flt) flt.oninput = function () { state.filterText = flt.value; render(); document.getElementById('spFilterInput').focus(); };

    var ref = document.getElementById('spRefreshBtn');
    if (ref) ref.onclick = function () { loadState(true); };

    var dsRef = document.getElementById('dsRefreshBtn');
    if (dsRef) dsRef.onclick = function () { loadState(true); };

    var addC = document.getElementById('spAddChartBtn');
    if (addC) addC.onclick = function () { state.tab = 'explore'; runExplorePreview(); render(); };

    var aiIn = document.getElementById('spAiInput');
    if (aiIn) {
      aiIn.oninput = function () { state.aiPrompt = aiIn.value; };
      aiIn.onkeydown = function (e) { if (e.key === 'Enter') askHermesAnalyst(); };
    }
    var aiBtn = document.getElementById('spAiBtn');
    if (aiBtn) aiBtn.onclick = askHermesAnalyst;

    // Explore bindings
    var exMap = [
      ['exTitle', 'title'], ['exViz', 'viz_type'], ['exDim', 'dimension'],
      ['exAgg', 'aggregate'], ['exMetricCol', 'metric_col'], ['exFmt', 'number_format'], ['exScheme', 'color_scheme']
    ];
    exMap.forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (el) el.onchange = el.oninput = function () { state.explore[pair[1]] = el.value; };
    });
    var exTb = document.getElementById('exTable');
    if (exTb) exTb.onchange = function () { state.explore.table = exTb.value; syncExploreColumns(); runExplorePreview(); render(); };
    var exRun = document.getElementById('exRunBtn');
    if (exRun) exRun.onclick = runExplorePreview;
    var exSave = document.getElementById('exSaveBtn');
    if (exSave) exSave.onclick = saveExploreChart;

    // SQL Lab bindings
    var sqlEd = document.getElementById('sqlEditor');
    if (sqlEd) sqlEd.oninput = function () { state.sqlText = sqlEd.value; };
    var sqlRun = document.getElementById('sqlRunBtn');
    if (sqlRun) sqlRun.onclick = function () { runSql(); };
    var sqlEx = document.getElementById('sqlExportBtn');
    if (sqlEx) sqlEx.onclick = function () { exportCsv(state.sqlText, ''); };
    var sqSel = document.getElementById('sqlSavedSel');
    if (sqSel) sqSel.onchange = function () {
      var list = (state.data && state.data.saved_queries) || [];
      var hit = list.find(function (x) { return x.id === sqSel.value; });
      if (hit) { state.sqlText = hit.sql; runSql(hit.sql); }
    };

    // CSV Upload
    var csvN = document.getElementById('csvTableInput');
    if (csvN) csvN.oninput = function () { state.csvName = csvN.value; };
    var csvT = document.getElementById('csvTextInput');
    if (csvT) csvT.oninput = function () { state.csvText = csvT.value; };
    var csvUp = document.getElementById('csvUploadBtn');
    if (csvUp) csvUp.onclick = uploadCsv;

    // Delegated actions
    document.querySelectorAll('[data-act]').forEach(function (el) {
      el.onclick = function () {
        var act = el.getAttribute('data-act');
        if (act === 'del-chart') deleteChart(el.getAttribute('data-id'));
        else if (act === 'inspect-chart') {
          var cid = el.getAttribute('data-id');
          var cr = state.data && state.data.chart_results && state.data.chart_results[cid];
          if (cr && cr.sql) state.sqlText = cr.sql;
          state.tab = 'sqllab';
          runSql();
        } else if (act === 'open-table-sql' || act === 'sel-table') {
          var tn = el.getAttribute('data-table');
          state.activeTable = tn;
          state.tab = 'sqllab';
          state.sqlText = 'SELECT * FROM "' + tn + '" LIMIT 50;';
          runSql();
        } else if (act === 'drop-table') {
          dropCustomTable(el.getAttribute('data-table'));
        } else if (act === 'kw') {
          var kw = el.getAttribute('data-kw');
          state.sqlText = (state.sqlText ? state.sqlText + ' ' : '') + kw + ' ';
          render();
        }
      };
    });
  }

  if (chan) {
    chan.onmessage = function (ev) {
      var msg = ev && ev.data;
      if (msg && msg.source !== 'standalone' && msg.refresh) loadState(false);
    };
  }

  loadState(false);
})();
