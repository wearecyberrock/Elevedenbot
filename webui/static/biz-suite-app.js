/* Assimilis Standalone Business Suite Full-Window GUI (v0.49.17)
 * 100% Assimilis-authored full-window interface for ERPNext (ERP), Frappe HRMS (HR),
 * and OpenProject (Projects). Automatically bridges to optional upstream Docker containers
 * when configured & reachable, and broadcasts live state updates back to Assimilis Canvas.
 */
(function () {
  'use strict';

  const root = document.getElementById('root');
  if (!root) return;

  const SUITE = String(document.documentElement.dataset.suite || 'erp').toLowerCase();
  const params = new URLSearchParams(location.search || '');
  const OBJ_ID = params.get('obj') || '';
  const EMBED = params.get('embed') === '1';
  const IN_SHELL = (function () { try { return window.self !== window.top; } catch (_) { return true; } })();
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin) return;
    if (e.data && e.data.assimilisShell === 'theme' && (e.data.theme === 'dark' || e.data.theme === 'light')) {
      document.documentElement.dataset.theme = e.data.theme;
      try { render(); } catch (_) {}
    }
  });

  const chan = typeof BroadcastChannel === 'function'
    ? (() => { try { return new BroadcastChannel('assimilis-biz-suite'); } catch (_) { return null; } })()
    : null;

  function apiBase() {
    const p = location.pathname || '/';
    if (p.startsWith('/assimilis-client/')) return '/assimilis-client/';
    if (p.startsWith('/assimilis/')) return '/assimilis/';
    return '/';
  }

  function csrfToken() {
    return (window.__HERMES_CONFIG__ && window.__HERMES_CONFIG__.csrfToken) || '';
  }

  async function api(path, body) {
    const headers = { 'Content-Type': 'application/json' };
    const tok = csrfToken();
    if (tok) headers['X-Hermes-CSRF-Token'] = tok;
    const url = apiBase() + path.replace(/^\/+/, '');
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtMoney(v, cur) {
    const n = Number(v || 0);
    return `${cur || 'USD'} $${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function notifyCanvas() {
    if (chan) {
      try { chan.postMessage({ suite: SUITE, objId: OBJ_ID, at: Date.now() }); } catch (_) {}
    }
  }

  function injectStyles() {
    if (document.getElementById('biz-suite-css')) return;
    const style = document.createElement('style');
    style.id = 'biz-suite-css';
    style.textContent = `
      :root {
        --bg: #0b1120; --surface: #111827; --panel: #162033; --border: rgba(148,163,184,0.18);
        --text: #f1f5f9; --muted: #94a3b8; --accent: #3d8c6e; --accent-hi: #10b981;
        --warn: #f59e0b; --danger: #ef4444; --info: #38bdf8;
      }
      html[data-theme="light"] {
        --bg: #f8fafc; --surface: #ffffff; --panel: #f1f5f9; --border: rgba(15,23,42,0.12);
        --text: #0f172a; --muted: #475569; --accent: #0f766e; --accent-hi: #059669;
      }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
      .bz-top { display: flex; align-items: center; gap: 12px; padding: 10px 18px; background: var(--surface); border-bottom: 1px solid var(--border); flex-shrink: 0; }
      .bz-brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 15px; }
      .bz-brand img { width: 22px; height: 22px; border-radius: 5px; }
      .bz-tag { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--border); color: var(--muted); }
      .bz-spacer { flex: 1; }
      .bz-shell { display: flex; flex: 1; min-height: 0; }
      .bz-nav { width: 220px; background: var(--surface); border-right: 1px solid var(--border); padding: 12px 10px; display: flex; flex-direction: column; gap: 4px; overflow-y: auto; flex-shrink: 0; }
      .bz-nav-btn { width: 100%; text-align: left; padding: 9px 12px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--text); cursor: pointer; font-size: 13px; font-weight: 500; display: flex; justify-content: space-between; align-items: center; }
      .bz-nav-btn:hover { background: var(--panel); }
      .bz-nav-btn.active { background: rgba(61,140,110,0.18); border-color: rgba(61,140,110,0.45); color: var(--accent-hi); }
      .bz-main { flex: 1; overflow-y: auto; padding: 18px 22px; display: flex; flex-direction: column; gap: 16px; }
      .bz-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
      .bz-kpi { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; }
      .bz-kpi strong { display: block; font-size: 20px; margin-bottom: 2px; }
      .bz-kpi span { font-size: 12px; color: var(--muted); }
      .bz-card { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
      .bz-card h3 { margin: 0; font-size: 14px; font-weight: 600; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .bz-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .bz-in, .bz-sel { background: var(--panel); color: var(--text); border: 1px solid var(--border); border-radius: 7px; padding: 7px 10px; font-size: 13px; min-width: 120px; }
      .bz-in:focus, .bz-sel:focus { outline: 2px solid var(--accent); border-color: transparent; }
      .bz-btn { background: var(--panel); color: var(--text); border: 1px solid var(--border); border-radius: 7px; padding: 7px 12px; font-size: 12.5px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 5px; }
      .bz-btn:hover { filter: brightness(1.1); }
      .bz-btn.go { background: var(--accent); color: #fff; border-color: var(--accent); }
      .bz-btn.danger { background: rgba(239,68,68,0.16); color: #f87171; border-color: rgba(239,68,68,0.4); }
      .bz-table { width: 100%; border-collapse: collapse; font-size: 13px; }
      .bz-table th, .bz-table td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); }
      .bz-table th { color: var(--muted); font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; }
      .bz-pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; border: 1px solid var(--border); }
      .bz-pill.ok { color: #34d399; border-color: rgba(52,211,153,0.4); background: rgba(16,185,129,0.12); }
      .bz-pill.warn { color: #fbbf24; border-color: rgba(251,191,36,0.4); background: rgba(245,158,11,0.12); }
      .bz-pill.bad { color: #f87171; border-color: rgba(248,113,113,0.4); background: rgba(239,68,68,0.12); }
      .bz-toast { position: fixed; bottom: 16px; right: 16px; background: var(--surface); color: var(--text); border: 1px solid var(--accent); border-radius: 8px; padding: 10px 14px; font-size: 13px; box-shadow: 0 8px 24px rgba(0,0,0,0.35); z-index: 999; display: none; }
      .bz-board { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
      .bz-col { background: var(--panel); border: 1px solid var(--border); border-radius: 9px; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
      .bz-item { background: var(--surface); border: 1px solid var(--border); border-radius: 7px; padding: 9px; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
      @media (max-width: 780px) { .bz-shell { flex-direction: column; } .bz-nav { width: 100%; flex-direction: row; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--border); } }
    `;
    document.head.appendChild(style);
  }

  let toastTimer = null;
  function showToast(msg) {
    let el = document.getElementById('bz-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'bz-toast';
      el.className = 'bz-toast';
      document.body.appendChild(el);
    }
    el.textContent = String(msg || '');
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3200);
  }

  let state = null;
  let upstream = { configured: false, reachable: false, proxy_gui: '' };
  let tab = params.get('tab') || 'overview';
  let selectedProjId = '';

  const SUITE_META = {
    erp: {
      title: 'ERPNext · Assimilis Full Workspace',
      badge: 'Accounting · GL · Inventory · Buying Guardrails',
      endpoint: 'api/world/erp',
      tabs: [
        ['overview', 'Overview & Approvals'],
        ['invoices', 'Sales Invoices'],
        ['purchasing', 'Buying & Composio Queue'],
        ['stock', 'Inventory & Suppliers'],
        ['gl', 'General Ledger'],
      ],
    },
    hrms: {
      title: 'Frappe HRMS · Assimilis Full Workspace',
      badge: 'Team · Attendance · Leave · Expenses · Hiring',
      endpoint: 'api/world/hrms',
      tabs: [
        ['overview', 'Overview'],
        ['team', 'Team & Attendance'],
        ['leave', 'Leave Requests'],
        ['expenses', 'Expenses & Pay Runs'],
        ['hiring', 'Hiring Openings'],
      ],
    },
    projects: {
      title: 'OpenProject · Assimilis Full Workspace',
      badge: 'Work Packages · Kanban · Sprints · Critical Path',
      endpoint: 'api/world/projects',
      tabs: [
        ['overview', 'Projects & Work Packages'],
        ['board', 'Kanban Board'],
        ['sprints', 'Sprints & Roadmap'],
        ['time', 'Time Logs & Critical Path'],
      ],
    },
  };

  const META = SUITE_META[SUITE] || SUITE_META.erp;

  async function loadAll() {
    try {
      const [st, up] = await Promise.all([
        api(META.endpoint, { op: 'state' }),
        api(META.endpoint, { op: 'upstream_status' }).catch(() => ({ configured: false, reachable: false })),
      ]);
      state = st || {};
      upstream = up || {};
      if (SUITE === 'projects' && !selectedProjId && (state.projects || []).length) {
        selectedProjId = state.projects[0].id;
      }
    } catch (err) {
      state = { error: err.message || String(err) };
    }
    render();
  }

  async function act(payload, okMsg) {
    try {
      const res = await api(META.endpoint, payload);
      state = (res && res.state) ? res.state : res;
      notifyCanvas();
      if (okMsg) showToast(okMsg);
      render();
    } catch (err) {
      showToast(err.message || String(err));
    }
  }

  function val(id) {
    const el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  }

  function renderErpMain() {
    const s = state.summary || {};
    const invs = state.sales_invoices || [];
    const reqs = state.purchase_requests || [];
    const pos = state.purchase_orders || [];
    const items = state.items || [];
    const sups = state.suppliers || [];
    const gl = state.gl_entries || [];

    const kpis = `<div class="bz-kpis">
      <div class="bz-kpi"><strong>${esc(fmtMoney(s.receivables, 'USD'))}</strong><span>Receivables</span></div>
      <div class="bz-kpi"><strong>${esc(fmtMoney(s.collected, 'USD'))}</strong><span>Collected Revenue</span></div>
      <div class="bz-kpi"><strong>${esc(fmtMoney(s.payables, 'USD'))}</strong><span>Accounts Payable</span></div>
      <div class="bz-kpi"><strong>${esc(String(s.pending_approvals || 0))}</strong><span>Pending Owner Approvals</span></div>
      <div class="bz-kpi"><strong>${s.gl_balanced ? '<span class="bz-pill ok">Balanced</span>' : '<span class="bz-pill bad">Imbalance</span>'}</strong><span>General Ledger (${esc(fmtMoney(s.gl_debit, 'USD'))})</span></div>
    </div>`;

    let body = '';
    if (tab === 'overview') {
      const pending = reqs.filter((r) => r.status === 'pending_owner_approval');
      body = `<div class="bz-card">
        <h3>Agent Buying / Composio Approval Queue <span class="bz-pill warn">${pending.length} waiting</span></h3>
        <p style="margin:0;color:var(--muted);font-size:12.5px">All agent-initiated buying, Composio checkout actions, Stripe intents, and browser checkout orders hold here until explicitly approved by the business owner.</p>
        ${pending.length ? `<table class="bz-table"><thead><tr><th>Request</th><th>Provider</th><th>Vendor</th><th>Amount</th><th>Action</th></tr></thead><tbody>
          ${pending.map((r) => `<tr>
            <td><b>${esc(r.title)}</b><br><span style="color:var(--muted);font-size:11.5px">${esc(r.agent_id || 'agent')} · ${esc(r.action_summary || '')}</span></td>
            <td><span class="bz-pill warn">${esc(r.provider)}</span></td>
            <td>${esc(r.vendor)}</td>
            <td>${esc(fmtMoney(r.amount, r.currency))}</td>
            <td><button class="bz-btn go" data-act="erp-apr" data-id="${esc(r.id)}">Owner Approve &amp; Post PO</button>
                <button class="bz-btn danger" data-act="erp-rej" data-id="${esc(r.id)}">Reject</button></td>
          </tr>`).join('')}</tbody></table>` : '<div style="color:var(--muted);font-size:13px">No purchase intents waiting for owner approval.</div>'}
      </div>
      <div class="bz-card"><h3>Quick CSV Exports</h3>
        <div class="bz-row">
          <button class="bz-btn" data-act="erp-csv" data-kind="invoices">Export Invoices CSV</button>
          <button class="bz-btn" data-act="erp-csv" data-kind="purchase_orders">Export Purchase Orders CSV</button>
          <button class="bz-btn" data-act="erp-csv" data-kind="items">Export Inventory CSV</button>
        </div>
      </div>`;
    } else if (tab === 'invoices') {
      body = `<div class="bz-card"><h3>Create Sales Invoice</h3>
        <div class="bz-row">
          <input class="bz-in" id="f-icust" placeholder="Customer name">
          <input class="bz-in" id="f-iamt" type="number" step="0.01" placeholder="Amount">
          <input class="bz-in" id="f-icur" value="USD" style="max-width:85px">
          <input class="bz-in" id="f-idue" type="date">
          <button class="bz-btn go" data-act="erp-inv-save">Create Invoice</button>
        </div>
      </div>
      <div class="bz-card"><h3>Sales Invoices (${invs.length})</h3>
        <table class="bz-table"><thead><tr><th>Customer</th><th>Due</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>
          ${invs.slice().reverse().map((x) => `<tr>
            <td><b>${esc(x.customer)}</b></td><td>${esc(x.due_date || '')}</td>
            <td>${esc(fmtMoney(x.amount, x.currency))}</td>
            <td><span class="bz-pill ${x.status === 'paid' ? 'ok' : 'warn'}">${esc(x.status)}</span></td>
            <td>${x.status !== 'paid' ? `<button class="bz-btn go" data-act="erp-inv-paid" data-id="${esc(x.id)}">Mark Paid</button>` : '<span style="color:var(--muted)">GL Settled</span>'}</td>
          </tr>`).join('') || '<tr><td colspan="5" style="color:var(--muted)">No sales invoices yet.</td></tr>'}
        </tbody></table>
      </div>`;
    } else if (tab === 'purchasing') {
      body = `<div class="bz-card"><h3>Queue New Purchase Request (Owner-Gated)</h3>
        <div class="bz-row">
          <select class="bz-sel" id="f-pprov">
            <option value="erpnext_po">ERPNext PO</option>
            <option value="composio">Composio Action</option>
            <option value="stripe">Stripe Checkout</option>
            <option value="browser_checkout">Browser Checkout</option>
            <option value="custom_webhook">Custom Webhook</option>
          </select>
          <input class="bz-in" id="f-pvend" placeholder="Vendor / Payee">
          <input class="bz-in" id="f-ptitle" placeholder="Item or purchase purpose">
          <input class="bz-in" id="f-pamt" type="number" step="0.01" placeholder="Amount">
          <button class="bz-btn go" data-act="erp-buy-req">Queue Purchase Intent</button>
        </div>
      </div>
      <div class="bz-card"><h3>All Purchase Requests (${reqs.length})</h3>
        <table class="bz-table"><thead><tr><th>Title</th><th>Provider</th><th>Vendor</th><th>Amount</th><th>Status</th><th>Decision</th></tr></thead><tbody>
          ${reqs.slice().reverse().map((r) => `<tr>
            <td><b>${esc(r.title)}</b></td><td>${esc(r.provider)}</td><td>${esc(r.vendor)}</td>
            <td>${esc(fmtMoney(r.amount, r.currency))}</td>
            <td><span class="bz-pill ${r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn'}">${esc(r.status)}</span></td>
            <td>${r.status === 'pending_owner_approval'
              ? `<button class="bz-btn go" data-act="erp-apr" data-id="${esc(r.id)}">Approve</button> <button class="bz-btn danger" data-act="erp-rej" data-id="${esc(r.id)}">Reject</button>`
              : esc(r.po_id || r.decision_note || '')}</td>
          </tr>`).join('') || '<tr><td colspan="6" style="color:var(--muted)">No purchase requests yet.</td></tr>'}
        </tbody></table>
      </div>
      <div class="bz-card"><h3>Approved Purchase Orders (${pos.length})</h3>
        <table class="bz-table"><thead><tr><th>PO ID</th><th>Supplier</th><th>Item</th><th>Total</th><th>Status</th></tr></thead><tbody>
          ${pos.slice().reverse().map((po) => `<tr><td>${esc(po.id)}</td><td>${esc(po.supplier)}</td><td>${esc(po.item)}</td><td>${esc(fmtMoney(po.total_cost, po.currency))}</td><td><span class="bz-pill ok">${esc(po.status)}</span></td></tr>`).join('') || '<tr><td colspan="5" style="color:var(--muted)">No purchase orders yet.</td></tr>'}
        </tbody></table>
      </div>`;
    } else if (tab === 'stock') {
      body = `<div class="bz-card"><h3>Add Inventory Item &amp; Supplier</h3>
        <div class="bz-row">
          <input class="bz-in" id="f-iname" placeholder="Stock item name">
          <input class="bz-in" id="f-iqty" type="number" placeholder="Qty">
          <input class="bz-in" id="f-irate" type="number" step="0.01" placeholder="Unit valuation">
          <button class="bz-btn go" data-act="erp-item-save">Save Item</button>
        </div>
        <div class="bz-row">
          <input class="bz-in" id="f-sname" placeholder="Supplier name">
          <input class="bz-in" id="f-semail" placeholder="Supplier email">
          <button class="bz-btn" data-act="erp-sup-save">Save Supplier</button>
        </div>
      </div>
      <div class="bz-card"><h3>Stock Inventory (${items.length})</h3>
        <table class="bz-table"><thead><tr><th>SKU</th><th>Name</th><th>Qty</th><th>Unit Value</th><th>Warehouse</th></tr></thead><tbody>
          ${items.slice().reverse().map((it) => `<tr><td>${esc(it.sku)}</td><td><b>${esc(it.name)}</b></td><td>${esc(String(it.qty))}</td><td>${esc(fmtMoney(it.valuation_rate, it.currency))}</td><td>${esc(it.warehouse)}</td></tr>`).join('') || '<tr><td colspan="5" style="color:var(--muted)">No stock items yet.</td></tr>'}
        </tbody></table>
      </div>
      <div class="bz-card"><h3>Suppliers (${sups.length})</h3>
        <table class="bz-table"><thead><tr><th>Name</th><th>Email</th><th>Terms</th></tr></thead><tbody>
          ${sups.slice().reverse().map((sp) => `<tr><td><b>${esc(sp.name)}</b></td><td>${esc(sp.email || '')}</td><td>${esc(sp.payment_terms || '')}</td></tr>`).join('') || '<tr><td colspan="3" style="color:var(--muted)">No suppliers yet.</td></tr>'}
        </tbody></table>
      </div>`;
    } else {
      body = `<div class="bz-card"><h3>General Ledger (${gl.length} entries)</h3>
        <table class="bz-table"><thead><tr><th>Date</th><th>Account</th><th>Against</th><th>Voucher</th><th>Debit</th><th>Credit</th></tr></thead><tbody>
          ${gl.slice().reverse().map((g) => `<tr>
            <td>${esc(g.date)}</td><td><b>${esc(g.account)}</b></td><td>${esc(g.against)}</td>
            <td>${esc(g.voucher_type)} (${esc(g.voucher_no)})</td>
            <td>${g.debit > 0 ? esc(fmtMoney(g.debit, 'USD')) : '—'}</td>
            <td>${g.credit > 0 ? esc(fmtMoney(g.credit, 'USD')) : '—'}</td>
          </tr>`).join('') || '<tr><td colspan="6" style="color:var(--muted)">No ledger entries yet.</td></tr>'}
        </tbody></table>
      </div>`;
    }
    return kpis + body;
  }

  function renderHrmsMain() {
    const s = state.summary || {};
    const emps = state.employees || [];
    const att = state.attendance || [];
    const leaves = state.leave_requests || [];
    const exps = state.expense_claims || [];
    const runs = state.pay_runs || [];
    const jobs = state.openings || [];

    const kpis = `<div class="bz-kpis">
      <div class="bz-kpi"><strong>${esc(String(s.active_staff || 0))}</strong><span>Active Staff</span></div>
      <div class="bz-kpi"><strong>${esc(String(s.pending_leaves || 0))}</strong><span>Pending Leave Requests</span></div>
      <div class="bz-kpi"><strong>${esc(String(s.pending_expenses || 0))}</strong><span>Pending Expense Claims</span></div>
      <div class="bz-kpi"><strong>${esc(String(s.pending_pay_runs || 0))}</strong><span>Pay Runs Awaiting Owner</span></div>
      <div class="bz-kpi"><strong>${esc(String(s.open_roles || 0))}</strong><span>Open Roles</span></div>
    </div>`;

    let body = '';
    if (tab === 'overview') {
      const pendingRuns = runs.filter((r) => r.status === 'pending_owner_approval');
      body = `<div class="bz-card"><h3>Pay Runs Waiting Owner Approval (${pendingRuns.length})</h3>
        ${pendingRuns.map((p) => `<div class="bz-row" style="justify-content:space-between">
          <span><b>${esc(p.period_label)}</b> · ${esc(fmtMoney(p.gross_total, p.currency))} (${esc(String(p.employee_count || 1))} staff)</span>
          <button class="bz-btn go" data-act="hr-pay-apr" data-id="${esc(p.id)}">Owner Approve Pay Run</button>
        </div>`).join('') || '<div style="color:var(--muted)">No pay runs waiting owner approval.</div>'}
      </div>
      <div class="bz-card"><h3>Team Directory Snapshot (${emps.length})</h3>
        <table class="bz-table"><thead><tr><th>Name</th><th>Role</th><th>Department</th><th>Status</th></tr></thead><tbody>
          ${emps.map((e) => `<tr><td><b>${esc(e.name)}</b></td><td>${esc(e.role)}</td><td>${esc(e.department)}</td><td><span class="bz-pill ok">${esc(e.status)}</span></td></tr>`).join('') || '<tr><td colspan="4" style="color:var(--muted)">No employees added yet.</td></tr>'}
        </tbody></table>
      </div>`;
    } else if (tab === 'team') {
      body = `<div class="bz-card"><h3>Add Team Member &amp; Mark Attendance</h3>
        <div class="bz-row">
          <input class="bz-in" id="f-ename" placeholder="Full name">
          <input class="bz-in" id="f-erole" placeholder="Role / title">
          <input class="bz-in" id="f-edept" placeholder="Department">
          <button class="bz-btn go" data-act="hr-emp-save">Add Employee</button>
        </div>
        <div class="bz-row">
          <input class="bz-in" id="f-aname" placeholder="Employee name for check-in">
          <button class="bz-btn" data-act="hr-att-mark">Check In Present Today</button>
        </div>
      </div>
      <div class="bz-card"><h3>Recent Attendance (${att.length})</h3>
        <table class="bz-table"><thead><tr><th>Employee</th><th>Date</th><th>Status</th></tr></thead><tbody>
          ${att.slice().reverse().map((a) => `<tr><td><b>${esc(a.employee_name)}</b></td><td>${esc(a.date)}</td><td><span class="bz-pill ok">${esc(a.status)}</span></td></tr>`).join('') || '<tr><td colspan="3" style="color:var(--muted)">No attendance records yet.</td></tr>'}
        </tbody></table>
      </div>`;
    } else if (tab === 'leave') {
      body = `<div class="bz-card"><h3>Request Leave</h3>
        <div class="bz-row">
          <input class="bz-in" id="f-lemp" placeholder="Employee name">
          <input class="bz-in" id="f-ltype" value="Annual Leave" placeholder="Leave type">
          <input class="bz-in" id="f-lfrom" type="date">
          <button class="bz-btn go" data-act="hr-lve-save">Submit Leave</button>
        </div>
      </div>
      <div class="bz-card"><h3>Leave Requests (${leaves.length})</h3>
        <table class="bz-table"><thead><tr><th>Employee</th><th>Type</th><th>From</th><th>Status</th><th>Decision</th></tr></thead><tbody>
          ${leaves.slice().reverse().map((l) => `<tr>
            <td><b>${esc(l.employee_name)}</b></td><td>${esc(l.leave_type)}</td><td>${esc(l.from_date)}</td>
            <td><span class="bz-pill ${l.status === 'approved' ? 'ok' : l.status === 'rejected' ? 'bad' : 'warn'}">${esc(l.status)}</span></td>
            <td>${l.status === 'pending'
              ? `<button class="bz-btn go" data-act="hr-lve-dec" data-id="${esc(l.id)}" data-dec="approved">Approve</button> <button class="bz-btn danger" data-act="hr-lve-dec" data-id="${esc(l.id)}" data-dec="rejected">Reject</button>`
              : ''}</td>
          </tr>`).join('') || '<tr><td colspan="5" style="color:var(--muted)">No leave requests yet.</td></tr>'}
        </tbody></table>
      </div>`;
    } else if (tab === 'expenses') {
      body = `<div class="bz-card"><h3>Submit Expense Claim or Pay Run</h3>
        <div class="bz-row">
          <input class="bz-in" id="f-xemp" placeholder="Employee name">
          <input class="bz-in" id="f-xcat" placeholder="Category (Travel & Supplies)">
          <input class="bz-in" id="f-xamt" type="number" step="0.01" placeholder="Amount">
          <button class="bz-btn go" data-act="hr-exp-save">Submit Expense</button>
        </div>
        <div class="bz-row">
          <input class="bz-in" id="f-prlabel" placeholder="Pay period label (e.g. Nov 2026)">
          <input class="bz-in" id="f-prgross" type="number" step="0.01" placeholder="Gross total">
          <button class="bz-btn go" data-act="hr-pay-save">Queue Pay Run</button>
        </div>
      </div>
      <div class="bz-card"><h3>Expense Claims (${exps.length})</h3>
        <table class="bz-table"><thead><tr><th>Employee</th><th>Category</th><th>Amount</th><th>Status</th><th>Owner Approval</th></tr></thead><tbody>
          ${exps.slice().reverse().map((c) => `<tr>
            <td><b>${esc(c.employee_name)}</b></td><td>${esc(c.category)}</td><td>${esc(fmtMoney(c.amount, c.currency))}</td>
            <td><span class="bz-pill ${c.status === 'approved' ? 'ok' : c.status === 'rejected' ? 'bad' : 'warn'}">${esc(c.status)}</span></td>
            <td>${c.status === 'pending'
              ? `<button class="bz-btn go" data-act="hr-exp-dec" data-id="${esc(c.id)}" data-dec="approved">Owner Approve</button> <button class="bz-btn danger" data-act="hr-exp-dec" data-id="${esc(c.id)}" data-dec="rejected">Reject</button>`
              : ''}</td>
          </tr>`).join('') || '<tr><td colspan="5" style="color:var(--muted)">No expense claims yet.</td></tr>'}
        </tbody></table>
      </div>`;
    } else {
      body = `<div class="bz-card"><h3>Post Open Role</h3>
        <div class="bz-row">
          <input class="bz-in" id="f-jtitle" placeholder="Role title">
          <input class="bz-in" id="f-jdept" placeholder="Department">
          <button class="bz-btn go" data-act="hr-job-save">Create Opening</button>
        </div>
      </div>
      <div class="bz-card"><h3>Open Roles (${jobs.length})</h3>
        <table class="bz-table"><thead><tr><th>Role</th><th>Department</th><th>Count</th><th>Status</th></tr></thead><tbody>
          ${jobs.map((j) => `<tr><td><b>${esc(j.title)}</b></td><td>${esc(j.department)}</td><td>${esc(String(j.openings_count || 1))}</td><td><span class="bz-pill ok">${esc(j.status)}</span></td></tr>`).join('') || '<tr><td colspan="4" style="color:var(--muted)">No openings yet.</td></tr>'}
        </tbody></table>
      </div>`;
    }
    return kpis + body;
  }

  function renderProjectsMain() {
    const projs = state.projects || [];
    const proj = projs.find((p) => p.id === selectedProjId) || projs[0] || null;
    const pkgs = (state.packages || []).filter((w) => !proj || w.project === proj.id);
    const sprints = (state.sprints || []).filter((sp) => !proj || sp.project === proj.id);
    const versions = (state.versions || []).filter((v) => !proj || v.project === proj.id);
    const timeEntries = (state.times || []).filter((t) => !proj || pkgs.some((w) => w.id === t.package));
    // The server gives the critical path per project: { <project id>: { ids, length, slack } } (world_projects.py).
    const cp = proj && state.derived && state.derived.critical ? state.derived.critical[proj.id] : null;
    const crit = new Set((cp && Array.isArray(cp.ids)) ? cp.ids : []);

    const selector = `<div class="bz-row" style="justify-content:space-between">
      <div class="bz-row">
        <select class="bz-sel" id="f-proj-pick" data-act="proj-pick">
          ${projs.map((p) => `<option value="${esc(p.id)}"${proj && p.id === proj.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('') || '<option value="">No projects yet</option>'}
        </select>
        <input class="bz-in" id="f-proj-name" placeholder="New project name">
        <button class="bz-btn go" data-act="proj-save">Create Project</button>
      </div>
    </div>`;

    const kpis = `<div class="bz-kpis">
      <div class="bz-kpi"><strong>${esc(String(projs.length))}</strong><span>Projects</span></div>
      <div class="bz-kpi"><strong>${esc(String(pkgs.length))}</strong><span>Work Packages</span></div>
      <div class="bz-kpi"><strong>${esc(String(pkgs.filter((w) => w.status === 'done').length))}</strong><span>Completed</span></div>
      <div class="bz-kpi"><strong>${esc(String(sprints.length))}</strong><span>Sprints</span></div>
      <div class="bz-kpi"><strong>${esc(String(timeEntries.reduce((a, b) => a + Number(b.hours || 0), 0).toFixed(1)))}h</strong><span>Logged Time</span></div>
    </div>`;

    // The server's own lists (world_projects.py): a status or type it does not know would be saved as something else.
    const STATUSES = Array.isArray(state.statuses) && state.statuses.length ? state.statuses : ['new', 'in_progress', 'on_hold', 'done', 'rejected'];
    const TYPES = Array.isArray(state.types) && state.types.length ? state.types : ['task', 'feature', 'bug', 'milestone'];
    const PRIORITIES = Array.isArray(state.priorities) && state.priorities.length ? state.priorities : ['low', 'normal', 'high', 'immediate'];
    const words = (x) => String(x || '').replace(/_/g, ' ');
    const del = (act, id, what) => `<button class="bz-btn" data-act="${act}" data-id="${esc(id)}" title="Delete this ${what}" aria-label="Delete this ${what}">✕</button>`;
    const pkgOptions = pkgs.map((w) => `<option value="${esc(w.id)}">${esc(w.title)}</option>`).join('');

    let body = '';
    if (tab === 'overview') {
      body = `<div class="bz-card"><h3>Add Work Package</h3>
        <div class="bz-row">
          <input class="bz-in" id="f-wptitle" placeholder="Work package title" style="min-width:220px">
          <select class="bz-sel" id="f-wptype">${TYPES.map((t) => `<option value="${esc(t)}">${esc(words(t))}</option>`).join('')}</select>
          <select class="bz-sel" id="f-wpprio" title="Priority">${PRIORITIES.map((t) => `<option value="${esc(t)}"${t === 'normal' ? ' selected' : ''}>${esc(words(t))}</option>`).join('')}</select>
          <input class="bz-in" id="f-wpassign" placeholder="Assignee">
          <label class="bz-row" style="gap:4px">Start <input class="bz-in" id="f-wpstart" type="date"></label>
          <label class="bz-row" style="gap:4px">Due <input class="bz-in" id="f-wpdue" type="date"></label>
          <button class="bz-btn go" data-act="wp-save">Add Work Package</button>
        </div>
      </div>
      <div class="bz-card"><h3>Work Packages (${pkgs.length})${cp && cp.length ? ` <span class="bz-pill warn">Critical path: ${esc(String(cp.length))} working days</span>` : ''}</h3>
        <table class="bz-table"><thead><tr><th>Title</th><th>Type</th><th>Priority</th><th>Assignee</th><th>Start</th><th>Due</th><th>Status</th><th></th></tr></thead><tbody>
          ${pkgs.map((w) => `<tr>
            <td><b>${esc(w.title)}</b> ${crit.has(w.id) ? '<span class="bz-pill warn">Critical path</span>' : ''}</td>
            <td>${esc(words(w.type || 'task'))}</td><td>${esc(words(w.priority || 'normal'))}</td><td>${esc(w.assignee || 'Unassigned')}</td>
            <td>${esc(w.start || '')}</td><td>${esc(w.due || '')}</td>
            <td><select class="bz-sel" data-act="wp-status" data-id="${esc(w.id)}">
              ${STATUSES.map((st) => `<option value="${esc(st)}"${w.status === st ? ' selected' : ''}>${esc(words(st))}</option>`).join('')}
            </select></td>
            <td>${del('wp-delete', w.id, 'work package')}</td>
          </tr>`).join('') || '<tr><td colspan="8" style="color:var(--muted)">No work packages yet.</td></tr>'}
        </tbody></table>
      </div>`;
    } else if (tab === 'board') {
      body = `<div class="bz-board">${STATUSES.map((col) => {
        const here = pkgs.filter((w) => w.status === col);
        return `<div class="bz-col"><b>${esc(words(col).toUpperCase())} (${here.length})</b>
          ${here.map((w) => `<div class="bz-item"><b>${esc(w.title)}</b><span style="color:var(--muted)">${esc(w.assignee || 'Unassigned')} · ${esc(words(w.type || 'task'))}</span></div>`).join('') || '<span style="color:var(--muted);font-size:12px">Empty</span>'}
        </div>`;
      }).join('')}</div>`;
    } else if (tab === 'sprints') {
      body = `<div class="bz-card"><h3>Add Sprint</h3>
        <div class="bz-row">
          <input class="bz-in" id="f-spname" placeholder="Sprint name">
          <label class="bz-row" style="gap:4px">Start <input class="bz-in" id="f-spstart" type="date"></label>
          <label class="bz-row" style="gap:4px">End <input class="bz-in" id="f-spend" type="date"></label>
          <button class="bz-btn go" data-act="sprint-save">Add Sprint</button>
        </div>
      </div>
      <div class="bz-card"><h3>Sprints (${sprints.length})</h3>
        <table class="bz-table"><thead><tr><th>Sprint</th><th>Start</th><th>End</th><th></th></tr></thead><tbody>
          ${sprints.map((sp) => `<tr><td><b>${esc(sp.name)}</b></td><td>${esc(sp.start)}</td><td>${esc(sp.end)}</td><td>${del('sprint-delete', sp.id, 'sprint')}</td></tr>`).join('') || '<tr><td colspan="4" style="color:var(--muted)">No sprints yet.</td></tr>'}
        </tbody></table>
      </div>
      <div class="bz-card"><h3>Add Release</h3>
        <div class="bz-row">
          <input class="bz-in" id="f-vername" placeholder="Release name, e.g. v1.0">
          <label class="bz-row" style="gap:4px">Due <input class="bz-in" id="f-verdue" type="date"></label>
          <button class="bz-btn go" data-act="ver-save">Add Release</button>
        </div>
      </div>
      <div class="bz-card"><h3>Roadmap Releases (${versions.length})</h3>
        <table class="bz-table"><thead><tr><th>Release</th><th>Due</th><th>Status</th><th></th></tr></thead><tbody>
          ${versions.map((v) => `<tr><td><b>${esc(v.name)}</b></td><td>${esc(v.due || '')}</td><td><span class="bz-pill ok">${esc(v.status)}</span></td><td>${del('ver-delete', v.id, 'release')}</td></tr>`).join('') || '<tr><td colspan="4" style="color:var(--muted)">No releases yet.</td></tr>'}
        </tbody></table>
      </div>`;
    } else {
      body = `<div class="bz-card"><h3>Log Time</h3>
        <div class="bz-row">
          <select class="bz-sel" id="f-tpkg">${pkgOptions || '<option value="">Add a work package first</option>'}</select>
          <input class="bz-in" id="f-thours" type="number" min="0.25" max="24" step="0.25" placeholder="Hours" style="width:90px">
          <input class="bz-in" id="f-tdate" type="date">
          <input class="bz-in" id="f-twho" placeholder="Who">
          <input class="bz-in" id="f-tnote" placeholder="What was done" style="min-width:200px">
          <button class="bz-btn go" data-act="time-save">Log Time</button>
        </div>
      </div>
      <div class="bz-card"><h3>Time Logs (${timeEntries.length})</h3>
        <table class="bz-table"><thead><tr><th>Work Package</th><th>Person</th><th>Hours</th><th>Day</th><th>Comment</th><th></th></tr></thead><tbody>
          ${timeEntries.slice().reverse().map((t) => {
            const wp = pkgs.find((w) => w.id === t.package);
            return `<tr><td>${esc((wp && wp.title) || t.package)}</td><td>${esc(t.who || '')}</td><td>${esc(String(t.hours))}h</td><td>${esc(t.date || '')}</td><td>${esc(t.note || '')}</td><td>${del('time-delete', t.id, 'time entry')}</td></tr>`;
          }).join('') || '<tr><td colspan="6" style="color:var(--muted)">No time entries logged yet.</td></tr>'}
        </tbody></table>
      </div>`;
    }
    return selector + kpis + body;
  }

  function render() {
    injectStyles();
    if (!state) {
      root.innerHTML = '<div style="padding:32px;color:var(--muted)">Loading workspace…</div>';
      return;
    }
    const upHref = upstream && upstream.reachable ? (upstream.proxy_gui || '') : '';
    const mainHtml = state.error
      ? `<div class="bz-card"><span style="color:#f87171">${esc(state.error)}</span></div>`
      : (SUITE === 'hrms' ? renderHrmsMain() : SUITE === 'projects' ? renderProjectsMain() : renderErpMain());

    root.innerHTML = `
      ${EMBED ? '' : `<header class="bz-top">
        <div class="bz-brand"><img src="brand/assimilis-icon-64.png" alt=""><span>${esc(META.title)}</span><span class="bz-tag">${esc(META.badge)}</span></div>
        <div class="bz-spacer"></div>
        ${upHref ? `<a class="bz-btn go" href="${esc(upHref)}" target="_blank" rel="noopener">Open Live Upstream Container ↗</a>` : ''}
        <button class="bz-btn" data-act="sync-up">↻ Sync State</button>
        <button class="bz-btn" data-act="theme">${document.documentElement.dataset.theme === 'dark' ? '☀ Light' : '☾ Dark'}</button>
        ${IN_SHELL ? '' : '<a class="bz-btn" href="../">← Assimilis</a>'}
      </header>`}
      <div class="bz-shell">
        <aside class="bz-nav">
          ${META.tabs.map(([id, lbl]) => `<button class="bz-nav-btn${tab === id ? ' active' : ''}" data-act="tab" data-tab="${esc(id)}"><span>${esc(lbl)}</span></button>`).join('')}
        </aside>
        <main class="bz-main">${mainHtml}</main>
      </div>
    `;
  }

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || btn.tagName === 'SELECT') return;
    const op = btn.dataset.act;
    if (op === 'tab') { tab = btn.dataset.tab; render(); return; }
    if (op === 'theme') {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('hermes-theme', next); } catch (_) {}
      if (IN_SHELL) {
        try { window.parent.postMessage({ assimilisShell: 'theme', theme: next }, window.location.origin); } catch (_) {}
      }
      render();
      return;
    }
    if (op === 'sync-up') {
      api(META.endpoint, { op: 'upstream_sync' }).then(() => loadAll()).catch(() => loadAll());
      return;
    }
    // ERP actions
    if (op === 'erp-inv-save') return act({ op: 'invoice_save', invoice: { customer: val('f-icust'), amount: val('f-iamt'), currency: val('f-icur') || 'USD', due_date: val('f-idue') } }, 'Invoice saved');
    if (op === 'erp-inv-paid') return act({ op: 'invoice_mark_paid', id: btn.dataset.id }, 'Invoice marked paid & GL posted');
    if (op === 'erp-buy-req') return act({ op: 'purchase_request', provider: val('f-pprov') || 'erpnext_po', vendor: val('f-pvend'), title: val('f-ptitle'), amount: val('f-pamt') }, 'Purchase request queued for Owner Approval');
    if (op === 'erp-apr') return act({ op: 'approve_purchase', id: btn.dataset.id, decision: 'approve', owner_approved: true }, 'Purchase approved & PO posted');
    if (op === 'erp-rej') return act({ op: 'approve_purchase', id: btn.dataset.id, decision: 'reject' }, 'Purchase rejected');
    if (op === 'erp-item-save') return act({ op: 'item_save', item: { name: val('f-iname'), qty: val('f-iqty') || 0, valuation_rate: val('f-irate') || 0 } }, 'Stock item saved');
    if (op === 'erp-sup-save') return act({ op: 'supplier_save', supplier: { name: val('f-sname'), email: val('f-semail') } }, 'Supplier saved');
    if (op === 'erp-csv') {
      api(META.endpoint, { op: 'export_csv', kind: btn.dataset.kind || 'invoices' }).then((r) => {
        if (!r || typeof r.csv !== 'string') return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv' }));
        a.download = `assimilis-erp-${btn.dataset.kind || 'invoices'}.csv`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }).catch((err) => showToast(err.message || String(err)));
      return;
    }
    // HRMS actions
    if (op === 'hr-emp-save') return act({ op: 'employee_save', employee: { name: val('f-ename'), role: val('f-erole') || 'Team Member', department: val('f-edept') || 'Operations' } }, 'Employee added');
    if (op === 'hr-att-mark') return act({ op: 'attendance_mark', employee_name: val('f-aname'), status: 'present' }, 'Attendance marked');
    if (op === 'hr-lve-save') return act({ op: 'leave_save', leave: { employee_name: val('f-lemp'), leave_type: val('f-ltype') || 'Annual Leave', from_date: val('f-lfrom') } }, 'Leave request logged');
    if (op === 'hr-lve-dec') return act({ op: 'leave_decide', id: btn.dataset.id, decision: btn.dataset.dec }, `Leave ${btn.dataset.dec}`);
    if (op === 'hr-exp-save') return act({ op: 'expense_save', expense: { employee_name: val('f-xemp'), category: val('f-xcat') || 'Travel & Supplies', amount: val('f-xamt') } }, 'Expense claim submitted');
    if (op === 'hr-exp-dec') return act({ op: 'expense_decide', id: btn.dataset.id, decision: btn.dataset.dec, owner_approved: btn.dataset.dec === 'approved' }, `Expense ${btn.dataset.dec}`);
    if (op === 'hr-pay-save') return act({ op: 'pay_run_save', pay_run: { period_label: val('f-prlabel'), gross_total: val('f-prgross') } }, 'Pay run queued for Owner Approval');
    if (op === 'hr-pay-apr') return act({ op: 'pay_run_approve', id: btn.dataset.id, owner_approved: true }, 'Pay run approved');
    if (op === 'hr-job-save') return act({ op: 'opening_save', opening: { title: val('f-jtitle'), department: val('f-jdept') || 'General' } }, 'Open role created');
    // Projects actions
    if (op === 'proj-save') return act({ op: 'project_save', project: { name: val('f-proj-name') } }, 'Project created');
    if (op === 'wp-save') {
      const pid = selectedProjId || ((state.projects || [])[0] && state.projects[0].id);
      if (!pid) return showToast('Create a project first');
      return act({ op: 'package_save', package: { project: pid, title: val('f-wptitle'), type: val('f-wptype') || 'task', priority: val('f-wpprio') || 'normal',
        assignee: val('f-wpassign'), start: val('f-wpstart'), due: val('f-wpdue') } }, 'Work package added');
    }
    const projId = () => selectedProjId || ((state.projects || [])[0] && state.projects[0].id);
    if (op === 'sprint-save' || op === 'ver-save' || op === 'time-save') {
      if (!projId()) return showToast('Create a project first');
      if (op === 'sprint-save') return act({ op: 'sprint_save', sprint: { project: projId(), name: val('f-spname'), start: val('f-spstart'), end: val('f-spend') } }, 'Sprint added');
      if (op === 'ver-save') return act({ op: 'version_save', version: { project: projId(), name: val('f-vername'), due: val('f-verdue') } }, 'Release added');
      return act({ op: 'time_log', time: { package: val('f-tpkg'), hours: Number(val('f-thours')), date: val('f-tdate'), who: val('f-twho'), note: val('f-tnote') } }, 'Time logged');
    }
    const DELETES = { 'wp-delete': ['package_delete', 'work package'], 'sprint-delete': ['sprint_delete', 'sprint'], 'ver-delete': ['version_delete', 'release'], 'time-delete': ['time_delete', 'time entry'] };
    if (DELETES[op]) {
      if (!window.confirm(`Delete this ${DELETES[op][1]}?`)) return;
      return act({ op: DELETES[op][0], id: btn.dataset.id }, `Deleted the ${DELETES[op][1]}`);
    }
  });

  root.addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-act]');
    if (!sel) return;
    if (sel.dataset.act === 'proj-pick') { selectedProjId = sel.value; render(); return; }
    if (sel.dataset.act === 'wp-status') {
      const wp = (state.packages || []).find((w) => w.id === sel.dataset.id);
      if (wp) act({ op: 'package_save', package: Object.assign({}, wp, { status: sel.value }) }, 'Work package updated');
    }
  });

  if (chan) {
    chan.addEventListener('message', (ev) => {
      if (ev && ev.data && ev.data.suite === SUITE) loadAll();
    });
  }

  loadAll();
})();
