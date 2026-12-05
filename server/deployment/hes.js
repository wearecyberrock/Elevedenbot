'use strict';
// HES (Human Efficiency System) page. Contract: organelle/hes/README.md.
// Every server value is written with textContent or SVG attributes; nothing is parsed as HTML.
(() => {
 const $ = id => document.getElementById(id);
 const base = '/assimilis-api/v1/';
 const SVGNS = 'http://www.w3.org/2000/svg';
 const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
 const VIEWS = ['calendar', 'status', 'journal', 'telemetry', 'rules', 'connect', 'quests', 'alerts', 'modules', 'abilities', 'log', 'sleep', 'money', 'evolution', 'settings'];
 const RANKS = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'EX', 'National', 'Monarch'];
 const BRANCH_NAMES = {flesh: 'Flesh', mind: 'Mind / Soul', spirit: 'Spirit', skills: 'Skills', materials: 'Materials'};
 const WIDGET_BY_KIND = {count: 'bar', duration: 'bar', amount: 'bar', boolean: 'heatmap', abstain_streak: 'streak', score: 'gauge', ratio: 'split', quiz: 'quiz', checkin: 'checkin'};
 const DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
 let user = null, subject = null, profile = null, settings = null, modulesCache = null, wizard = null, current = 'status', logPoll = 0;
 const tokens = {};
 const token = name => (tokens[name] = (tokens[name] || 0) + 1);

 // ---- small helpers ----
 function el(tag, text, cls) {const node = document.createElement(tag); if (text !== undefined && text !== null) node.textContent = String(text); if (cls) node.className = cls; return node;}
 function svg(tag, attrs = {}, text) {const node = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v)); if (text !== undefined) node.textContent = String(text); return node;}
 function button(text, cls) {const b = el('button', text, cls); b.type = 'button'; return b;}
 const isNum = v => typeof v === 'number' && Number.isFinite(v);
 const num = (v, d = 0) => (isNum(v) ? v : d);
 const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
 const str = (v, d = '') => (typeof v === 'string' ? v : (isNum(v) ? String(v) : d));
 const arr = v => (Array.isArray(v) ? v : []);
 const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
 function fmt(v, digits = 1) {const n = num(v); return Number.isInteger(n) ? String(n) : n.toFixed(digits);}
 function pad2(n) {return String(n).padStart(2, '0');}
 function localDate(epoch) {const d = new Date(epoch * 1000); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());}
 function when(epoch) {
  if (!isNum(epoch)) return '';
  const d = new Date(epoch * 1000), ago = Date.now() / 1000 - epoch;
  if (ago >= 0 && ago < 60) return 'just now';
  if (ago >= 0 && ago < 3600) return Math.floor(ago / 60) + ' min ago';
  if (ago >= 0 && ago < 86400) return Math.floor(ago / 3600) + ' h ago';
  return d.toLocaleString([], {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'});
 }
 function bar(value, max, cls, label) {
  const pct = max > 0 ? clamp(value / max, 0, 1) * 100 : 0;
  const outer = el('div', undefined, 'bar' + (cls ? ' ' + cls : ''));
  outer.setAttribute('role', 'progressbar'); outer.setAttribute('aria-valuemin', '0'); outer.setAttribute('aria-valuemax', String(max > 0 ? max : 0)); outer.setAttribute('aria-valuenow', String(clamp(value, 0, max > 0 ? max : 0)));
  if (label) outer.setAttribute('aria-label', label);
  const fill = el('span', undefined, 'fill'); fill.style.setProperty('--p', pct.toFixed(1) + '%'); outer.append(fill); return outer;
 }
 function rankBadge(rank, big) {
  const known = RANKS.includes(rank);
  const b = el('span', known ? rank : str(rank, '?') || '?', 'rank rank-' + (known ? rank.toLowerCase() : 'unknown') + (big ? ' big' : ''));
  b.title = 'Rank ' + (known ? rank : 'unknown'); return b;
 }
 function tag(text, cls) {return el('span', text, 'tag' + (cls ? ' ' + cls : ''));}
 function empty(text) {return el('p', text, 'empty');}

 // ---- API ----
 async function request(path, method = 'GET', body) {
  const options = {method, credentials: 'same-origin', cache: 'no-store', headers: {'Content-Type': 'application/json'}};
  if (body !== undefined) options.body = JSON.stringify(body);
  const response = await fetch(base + path, options);
  if (response.status === 401) {location.replace('/assimilis-login'); throw Object.assign(new Error('Please sign in again.'), {name: 'AbortError'});}
  let data = {};
  try {data = await response.json();} catch {data = {};}
  if (!isObj(data)) data = {};
  if (!response.ok) {
   const code = typeof data.error === 'string' ? data.error : '';
   const message = response.status === 429 ? 'The System is at capacity. Try again in a moment.' : code && !/^[a-z_]+$/.test(code) ? code : 'Request failed (' + response.status + (code ? ': ' + code.replace(/_/g, ' ') : '') + ').';
   throw Object.assign(new Error(message), {status: response.status, code});
  }
  return {status: response.status, data};
 }
 const api = async (path, method, body) => (await request(path, method, body)).data;
 const id = value => encodeURIComponent(str(value));

 function toast(message, kind) {
  const box = $('toast'); const item = el('div', message, 'toast-item' + (kind ? ' ' + kind : ''));
  box.append(item); while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => item.remove(), kind === 'error' ? 8000 : 5000);
 }
 function report(error) {if (!error || error.name === 'AbortError') return; toast(error.message || 'Something went wrong.', 'error');}

 // ---- modes ----
 function mode(name) {
  document.body.dataset.mode = name;
  $('app').hidden = name !== 'app'; $('onboarding').hidden = name !== 'onboarding';
  $('notice').hidden = name !== 'notice'; $('loading').hidden = name !== 'loading';
 }
 function notice(title, text) {$('notice-title').textContent = '[SYSTEM] ' + title; $('notice-text').textContent = text; mode('notice'); document.body.dataset.ready = 'true';}

 // ---- confirm dialog ----
 function confirmDialog({title, text, ok = 'Confirm', danger = true, typed = ''}) {
  const dialog = $('confirm');
  $('confirm-title').textContent = title; $('confirm-text').textContent = text;
  const okButton = $('confirm-ok'); okButton.textContent = ok; okButton.className = danger ? 'danger' : 'primary'; okButton.disabled = false;
  const extra = $('confirm-extra'); extra.replaceChildren();
  if (typed) {
   const label = el('label', 'Type ' + typed + ' to confirm'); label.htmlFor = 'confirm-typed';
   const input = el('input'); input.id = 'confirm-typed'; input.autocomplete = 'off'; input.spellcheck = false;
   okButton.disabled = true;
   input.addEventListener('input', () => {okButton.disabled = input.value !== typed;});
   input.addEventListener('keydown', e => {if (e.key === 'Enter') {e.preventDefault(); if (input.value === typed) dialog.close('ok');}});
   extra.append(label, input);
  }
  return new Promise(resolve => {
   dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), {once: true});
   dialog.returnValue = '';
   if (typeof dialog.showModal === 'function') dialog.showModal(); else {dialog.setAttribute('open', ''); }
   (typed ? $('confirm-typed') : $('confirm-cancel')).focus();
  });
 }

 // ---- navigation ----
 const loaders = {calendar: loadCalendar, status: loadStatus, journal: loadJournal, telemetry: loadTelemetry, rules: loadRules, connect: loadConnect, quests: loadQuests, modules: loadModules, abilities: loadAbilities, log: loadEvents, sleep: loadSleep, money: loadMoney, evolution: loadBacklog, alerts: loadAlerts, settings: loadSettings};
 function show(view, skipLoad) {
  if (!VIEWS.includes(view)) view = 'status';
  current = view; document.body.dataset.view = view;
  for (const b of document.querySelectorAll('#tabs [data-view]')) b.setAttribute('aria-current', b.dataset.view === view ? 'page' : 'false');
  try {history.replaceState(null, '', view === 'status' ? location.pathname : '#' + view);} catch {}
  if (!skipLoad) loaders[view]().catch(report);
 }
 $('tabs').addEventListener('click', e => {const b = e.target.closest('button[data-view]'); if (b) show(b.dataset.view);});
 $('tabs').addEventListener('keydown', e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const list = [...document.querySelectorAll('#tabs [data-view]')]; const i = list.indexOf(document.activeElement); if (i < 0) return;
  e.preventDefault(); const next = list[(i + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length]; next.focus(); show(next.dataset.view);
 });

 // ---- calendar and sheet ----
 // Times are shown in the person's HES timezone (from the API), whatever the device's clock says.
 const CAL_HOUR = 44;
 const CAL_LABELS = {done: 'Done', failed: 'Failed', confirm: 'Did you?', open: 'Open', planned: 'Planned', past: 'Past', pending: 'Needs confirming', sent: 'Sent', cancelled: 'Cancelled'};
 const CAL_KINDS = {log: 'Log', quest: 'Quest', plan: 'Plan', class: 'Class', work: 'Work', reminder: 'Reminder', money: 'Money'};
 const CAL_SOURCES = {web: 'You (web)', whatsapp_self: 'You (WhatsApp)', whatsapp: 'You (WhatsApp)', command: 'You (command)', agent_owner: 'You, via your agent', agent: 'You, via your agent', manual: 'You', photo: 'Your receipt photo', sensor: 'Guessed by HES', gmail: 'Gmail import', statement: 'Statement import', system: 'HES'};
 const cal = {view: window.matchMedia && window.matchMedia('(max-width: 760px)').matches ? 'day' : 'week', anchor: null, data: null, tz: null, sheetDays: 14, filter: {kind: '', status: '', q: ''}};
 function zoneParts(epoch, tz) {
  const f = new Intl.DateTimeFormat('en-CA', {timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
  const p = Object.fromEntries(f.formatToParts(new Date(epoch * 1000)).map(x => [x.type, x.value]));
  return {date: p.year + '-' + p.month + '-' + p.day, minutes: Number(p.hour) * 60 + Number(p.minute)};
 }
 // A chip's height in the grid's own coordinates (local wall-clock minutes of its day), so a class from 01:00 to
 // 04:00 on a daylight-saving day still ends at the 04:00 line. Past midnight it stops at the day's end; when the
 // end reads earlier than the start (a repeated hour) the elapsed time is used. At least 30 minutes tall.
 function calSpan(it, day, tz) {
  if (!it.end) return 30;
  const end = zoneParts(num(it.end), tz);
  let endMin = end.date > day ? 24 * 60 : end.minutes;
  if (endMin <= it._min) endMin = Math.min(24 * 60, it._min + Math.round((num(it.end) - num(it.start)) / 60));
  return Math.max(30, endMin - it._min);
 }
 function zoneEpoch(dateStr, minutes, tz) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60) / 1000;
  const offsets = new Set();
  for (let delta = -36; delta <= 36; delta += 6) {
   const at = guess + delta * 3600, seen = zoneParts(at, tz), [sy, sm, sd] = seen.date.split('-').map(Number);
   offsets.add(Date.UTC(sy, sm - 1, sd) / 1000 + seen.minutes * 60 - at);
  }
  const candidates = [...offsets].map(offset => guess - offset).filter(at => {const p = zoneParts(at, tz); return p.date === dateStr && p.minutes === minutes;});
  if (!candidates.length) throw Error('This local time does not exist because of a daylight-saving change. Choose another slot.');
  return Math.min(...candidates); // repeated wall-clock hour: explicitly choose its first occurrence
 }
 function addDays(dateStr, n) {const [y, m, d] = dateStr.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10);}
 function weekday(dateStr) {const [y, m, d] = dateStr.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay();}
 function dayLabel(dateStr, long) {const [y, m, d] = dateStr.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString([], {timeZone: 'UTC', weekday: long ? 'long' : 'short', month: 'short', day: 'numeric'});}
 function clock(minutes) {const h = Math.floor(minutes / 60), m = minutes % 60; return ((h % 12) || 12) + (m ? ':' + pad2(m) : '') + (h < 12 ? 'am' : 'pm');}
 function calRange() {
  const today = zoneParts(Date.now() / 1000, cal.tz).date;
  const anchor = cal.anchor || today;
  if (cal.view === 'week') return {start: addDays(anchor, -((weekday(anchor) + 6) % 7)), days: 7};
  if (cal.view === 'day') return {start: anchor, days: 1};
  return {start: addDays(today, 1 - cal.sheetDays), days: cal.sheetDays};
 }
 async function loadCalendar() {
  const t = token('calendar');
  if (!cal.tz) {try {cal.tz = str((await getSettings()).timezone) || null;} catch {}}
  const {start, days} = calRange();
  const {calendar} = await api('hes/calendar?start=' + encodeURIComponent(start) + '&days=' + days);
  if (t !== tokens.calendar) return;
  cal.data = isObj(calendar) ? calendar : {items: []}; cal.tz = str(cal.data.timezone) || cal.tz;
  renderCalendar();
 }
 function calToolbar() {
  const bar = el('div', undefined, 'cal-toolbar');
  const views = el('div', undefined, 'cal-views'); views.setAttribute('role', 'group'); views.setAttribute('aria-label', 'Calendar view');
  for (const [v, label] of [['week', 'Week'], ['day', 'Day'], ['sheet', 'Sheet']]) {const b = button(label, 'small'); b.dataset.calView = v; b.setAttribute('aria-pressed', String(cal.view === v)); b.addEventListener('click', () => {cal.view = v; loadCalendar().catch(report);}); views.append(b);}
  bar.append(views);
  if (cal.view === 'sheet') {
   const range = el('select'); range.id = 'cal-sheet-range'; range.setAttribute('aria-label', 'Days to show');
   for (const n of [7, 14, 30]) {const o = el('option', 'Last ' + n + ' days'); o.value = String(n); o.selected = n === cal.sheetDays; range.append(o);}
   range.addEventListener('change', () => {cal.sheetDays = Number(range.value); loadCalendar().catch(report);});
   bar.append(range);
  } else {
   const {start, days} = calRange();
   const prev = button('‹', 'small cal-prev'); prev.setAttribute('aria-label', days === 7 ? 'Previous week' : 'Previous day');
   const next = button('›', 'small cal-next'); next.setAttribute('aria-label', days === 7 ? 'Next week' : 'Next day');
   const today = button('Today', 'small cal-today');
   prev.addEventListener('click', () => {cal.anchor = addDays(start, -days); loadCalendar().catch(report);});
   next.addEventListener('click', () => {cal.anchor = addDays(start, days); loadCalendar().catch(report);});
   today.addEventListener('click', () => {cal.anchor = null; loadCalendar().catch(report);});
   const title = el('h2', days === 7 ? dayLabel(start) + ' – ' + dayLabel(addDays(start, 6)) : dayLabel(start, true), 'cal-title');
   bar.append(prev, title, next, today);
  }
  return bar;
 }
 function calLegend() {
  const legend = el('p', 'Tap an empty slot to log what you did then, or to plan something ahead. Dashed items were guessed or imported and pay no XP.', 'muted cal-hint');
  return legend;
 }
 function renderCalendar() {
  const slot = $('calendar-slot'); slot.replaceChildren();
  const box = el('section', undefined, 'win pad cal'); box.dataset.calView = cal.view;
  box.append(calToolbar(), calLegend());
  box.append(cal.view === 'sheet' ? calSheet() : calGrid());
  slot.append(box);
  const scroller = slot.querySelector('.cal-scroll');
  if (scroller) scroller.scrollTop = 6 * CAL_HOUR;
 }
 function calItemsByDay() {
  const out = {};
  for (const it of arr(cal.data && cal.data.items).filter(isObj)) {const p = zoneParts(num(it.start), cal.tz); (out[p.date] = out[p.date] || []).push({...it, _min: p.minutes});}
  return out;
 }
 function calGrid() {
  const {start, days} = calRange();
  const today = zoneParts(Date.now() / 1000, cal.tz).date, nowMin = zoneParts(Date.now() / 1000, cal.tz).minutes;
  const byDay = calItemsByDay();
  const wrap = el('div', undefined, 'cal-grid-wrap');
  const head = el('div', undefined, 'cal-head'); head.style.setProperty('--days', days); head.append(el('span', '', 'cal-gutter'));
  for (let i = 0; i < days; i++) {const d = addDays(start, i); const h = el('div', dayLabel(d, days === 1), 'cal-dayhead' + (d === today ? ' cal-today' : '')); head.append(h);}
  const scroll = el('div', undefined, 'cal-scroll');
  const grid = el('div', undefined, 'cal-grid'); grid.style.setProperty('--days', days); grid.style.setProperty('--hour', CAL_HOUR + 'px');
  const gutter = el('div', undefined, 'cal-gutter'); for (let h = 0; h < 24; h++) gutter.append(el('span', clock(h * 60), 'cal-hourlabel'));
  grid.append(gutter);
  for (let i = 0; i < days; i++) {
   const d = addDays(start, i);
   const col = el('div', undefined, 'cal-day' + (d === today ? ' cal-today' : '')); col.dataset.date = d;
   for (let h = 0; h < 24; h++) {
    const cell = button('', 'cal-slot'); cell.dataset.date = d; cell.dataset.hour = String(h);
    const future = d > today || (d === today && h * 60 > nowMin);
    cell.setAttribute('aria-label', (future ? 'Plan something for ' : 'Log what you did at ') + dayLabel(d, true) + ' ' + clock(h * 60));
    cell.addEventListener('click', () => {try {calCompose(d, h * 60);} catch (error) {report(error);}});
    col.append(cell);
   }
   const items = (byDay[d] || []).sort((a, b) => a._min - b._min);
   const lanes = [];
   for (const it of items) {
    const len = calSpan(it, d, cal.tz);
    let lane = lanes.findIndex(endMin => endMin <= it._min); if (lane < 0) {lane = lanes.length; lanes.push(0);}
    lanes[lane] = it._min + len; it._lane = lane; it._len = len;
   }
   for (const it of items) col.append(calChip(it, Math.max(1, lanes.length)));
   if (d === today) {const line = el('div', undefined, 'cal-now'); line.style.top = (nowMin / 60 * CAL_HOUR) + 'px'; line.setAttribute('aria-hidden', 'true'); col.append(line);}
   grid.append(col);
  }
  scroll.append(grid); wrap.append(head, scroll);
  if (!arr(cal.data && cal.data.items).length) wrap.append(empty('Nothing here yet. Tap a slot to add what you did, or tell your agent on WhatsApp.'));
  return wrap;
 }
 function calChip(it, lanes) {
  const chip = button('', 'cal-item kind-' + str(it.kind) + ' status-' + str(it.status) + (it.passive ? ' passive' : ''));
  chip.dataset.item = str(it.id);
  chip.style.top = (it._min / 60 * CAL_HOUR) + 'px'; chip.style.height = Math.max(20, it._len / 60 * CAL_HOUR - 2) + 'px';
  chip.style.left = (it._lane * 100 / lanes) + '%'; chip.style.width = 'calc(' + (100 / lanes) + '% - 3px)';
  const mark = it.status === 'done' ? '✓ ' : it.status === 'failed' ? '✕ ' : it.status === 'confirm' ? '? ' : '';
  chip.append(el('span', clock(it._min), 'cal-time'), el('span', mark + str(it.title), 'cal-what'));
  chip.setAttribute('aria-label', clock(it._min) + ' ' + str(it.title) + ', ' + (CAL_KINDS[it.kind] || it.kind) + ', ' + (CAL_LABELS[it.status] || it.status));
  chip.addEventListener('click', e => {e.stopPropagation(); calDetail(it);});
  return chip;
 }
 function calDetail(it) {
  const p = zoneParts(num(it.start), cal.tz);
  const lines = [dayLabel(p.date, true) + ', ' + clock(p.minutes) + (it.end ? ' – ' + clock(zoneParts(num(it.end), cal.tz).minutes) : ''),
   (CAL_KINDS[it.kind] || it.kind) + ' · ' + (CAL_LABELS[it.status] || it.status) + (it.source ? ' · ' + (CAL_SOURCES[it.source] || it.source) : ''),
   it.kind === 'log' || it.kind === 'quest' ? (num(it.xp) ? (it.xp > 0 ? '+' : '') + fmt(it.xp, 0) + ' XP' : it.passive ? 'No XP: guessed or imported' : 'No XP') : ''];
  if (it.reason) lines.push('Why: ' + str(it.reason));
  if (it.status === 'confirm') lines.push('Answer it on the Quests page.');
  confirmDialog({title: str(it.title), text: lines.filter(Boolean).join('\n'), ok: it.status === 'confirm' ? 'Open Quests' : 'Close', danger: false}).then(ok => {if (ok && it.status === 'confirm') show('quests');});
 }
 function calCompose(dateStr, minutes) {
  const dialog = $('cal-compose'), input = $('cal-compose-text'), extra = $('cal-compose-extra');
  const at = zoneEpoch(dateStr, minutes, cal.tz), future = at > Date.now() / 1000;
  $('cal-compose-title').textContent = (future ? 'Plan for ' : 'Log for ') + dayLabel(dateStr, true) + ', ' + clock(minutes);
  $('cal-compose-hint').textContent = future ? 'It appears on your calendar as a plan, and counts as a quest when you do it.' : 'Write it the way you would text it: "gym 45 min", "read 20 pages", "spent 1500 on lunch". It is logged at this time.';
  $('cal-compose-label').textContent = future ? 'What will you do?' : 'What did you do?';
  input.value = ''; extra.replaceChildren();
  let length = null;
  if (future) {length = el('select'); length.id = 'cal-compose-length'; length.setAttribute('aria-label', 'How long'); for (const n of [30, 60, 90, 120]) {const o = el('option', n < 60 ? n + ' minutes' : (n / 60) + ' hour' + (n > 60 ? 's' : '')); o.value = String(n); o.selected = n === 60; length.append(o);} extra.append(length);}
  dialog.returnValue = '';
  const onSubmit = async () => {
   if (dialog.returnValue !== 'ok' || !input.value.trim()) return;
   const text = input.value.trim();
   try {
    if (future) {
     const end = Math.min(minutes + Number(length.value), 23 * 60 + 59);
     const response = await api('hes/ops', 'POST', {ops: [{op: 'plan', title: text.slice(0, 80), date: dateStr, start: pad2(Math.floor(minutes / 60)) + ':' + pad2(minutes % 60), end: pad2(Math.floor(end / 60)) + ':' + pad2(end % 60)}]});
     const result = response.result;
     if (!isObj(result) || arr(result.applied).length !== 1 || arr(result.rejected).length) throw Error(str(arr(result && result.rejected)[0]?.error, 'The plan was not accepted. Adjust it and try again.'));
     toast('Planned: ' + text);
    } else {
     const data = await api('hes/log', 'POST', {text, at});
     if (data.pending) {toast('Sent to your agent; it will appear here when logged.'); setTimeout(() => {if (current === 'calendar') loadCalendar().catch(() => {});}, 8000);}
     else toast(str(data.result && data.result.ack, 'Logged.').replace(/^\[HES\]\s*/, ''), 'sys');
    }
    loadCalendar().catch(report); refreshProfile().catch(() => {});
   } catch (error) {report(error); dialog.returnValue = ''; input.value = text; dialog.addEventListener('close', onSubmit, {once: true}); dialog.showModal(); input.focus();}
  };
  dialog.addEventListener('close', onSubmit, {once: true});
  if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  input.focus();
 }
 function calRows() {
  const f = cal.filter, q = f.q.trim().toLowerCase();
  return arr(cal.data && cal.data.items).filter(isObj).filter(it => (!f.kind || it.kind === f.kind) && (!f.status || it.status === f.status) && (!q || str(it.title).toLowerCase().includes(q)))
   .sort((a, b) => num(b.start) - num(a.start));
 }
 function csvCell(value) {const text = String(value), safe = /^[\s\x00-\x1f]*[=+@-]/.test(text) ? "'" + text : text; return '"' + safe.replace(/"/g, '""') + '"';}
 function calSheet() {
  const wrap = el('div', undefined, 'cal-sheet');
  const filters = el('div', undefined, 'row cal-filters');
  const kind = el('select'); kind.setAttribute('aria-label', 'Type'); kind.dataset.filter = 'kind';
  const status = el('select'); status.setAttribute('aria-label', 'Status'); status.dataset.filter = 'status';
  for (const [sel, map, all] of [[kind, CAL_KINDS, 'All types'], [status, CAL_LABELS, 'Any status']]) {sel.append(Object.assign(el('option', all), {value: ''})); for (const [k, v] of Object.entries(map)) {const o = el('option', v); o.value = k; o.selected = cal.filter[sel.dataset.filter] === k; sel.append(o);}}
  const search = el('input'); search.type = 'search'; search.placeholder = 'Search'; search.setAttribute('aria-label', 'Search activities'); search.value = cal.filter.q;
  const csv = button('Download CSV', 'small cal-csv');
  filters.append(kind, status, search, csv);
  const table = el('table', undefined, 'cal-table'); const thead = el('thead'); const hr = el('tr');
  for (const h of ['Date', 'Time', 'What', 'Type', 'Status', 'How', 'XP']) {const th = el('th', h); th.scope = 'col'; hr.append(th);}
  thead.append(hr); const tbody = el('tbody'); table.append(thead, tbody);
  const draw = () => {
   tbody.replaceChildren();
   const rows = calRows();
   for (const it of rows) {
    const p = zoneParts(num(it.start), cal.tz), tr = el('tr'); tr.dataset.item = str(it.id); tr.className = 'status-' + str(it.status) + (it.passive ? ' passive' : '');
    for (const v of [dayLabel(p.date), clock(p.minutes), str(it.title) + (it.reason ? ' (' + str(it.reason) + ')' : ''), CAL_KINDS[it.kind] || it.kind, CAL_LABELS[it.status] || it.status, CAL_SOURCES[it.source] || str(it.source), num(it.xp) ? (it.xp > 0 ? '+' : '') + fmt(it.xp, 0) : '']) tr.append(el('td', v));
    tbody.append(tr);
   }
   if (!rows.length) {const tr = el('tr'); const td = el('td', 'Nothing matches.'); td.colSpan = 7; tr.append(td); tbody.append(tr);}
  };
  kind.addEventListener('change', () => {cal.filter.kind = kind.value; draw();});
  status.addEventListener('change', () => {cal.filter.status = status.value; draw();});
  search.addEventListener('input', () => {cal.filter.q = search.value; draw();});
  csv.addEventListener('click', () => {
   const cell = csvCell;
   const lines = [['date', 'time', 'what', 'type', 'status', 'how', 'xp', 'reason'].join(',')];
   for (const it of calRows()) {const p = zoneParts(num(it.start), cal.tz); lines.push([p.date, pad2(Math.floor(p.minutes / 60)) + ':' + pad2(p.minutes % 60), str(it.title), it.kind, it.status, str(it.source), num(it.xp), str(it.reason)].map(cell).join(','));}
   const a = el('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], {type: 'text/csv'})); a.download = 'hes-activities-' + calRange().start + '.csv';
   document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  });
  draw();
  const scroller = el('div', undefined, 'cal-table-wrap'); scroller.append(table);
  wrap.append(filters, scroller);
  return wrap;
 }

 // ---- profile / Status Window ----
 async function refreshProfile() {
  try {profile = (await api('hes/profile')).profile; if (current === 'status') renderStatus(); return true;}
  catch (error) {if (error.status === 409) {await openOnboarding(); return false;} throw error;}
 }
 async function loadStatus() {await refreshProfile();}
 // Radar zooms to the next 25-point band above the best stat so early levels (0-20) stay readable.
 function radarScale(stats) {
  const top = Math.max(0, ...stats.filter(x => x.assessed !== false).map(x => num(x.value)));
  const cap = Math.max(100, ...stats.map(x => num(x.cap, 100)));
  return clamp(Math.ceil((top + 0.001) / 25) * 25, 25, cap);
 }
 function radar(stats, scale) {
  const n = stats.length, cx = 140, cy = 118, r = 78, lr = 94;
  const point = (i, f) => {const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [cx + Math.cos(a) * r * f, cy + Math.sin(a) * r * f];};
  const s = svg('svg', {viewBox: '0 0 280 236', class: 'radar', role: 'img'});
  s.setAttribute('aria-label', 'Radar: ' + stats.map(x => str(x.name) + ' ' + (x.assessed === false ? 'unassessed' : fmt(x.value))).join(', '));
  for (const f of [0.25, 0.5, 0.75, 1]) s.append(svg('polygon', {points: stats.map((_, i) => point(i, f).join(',')).join(' '), class: 'ring'}));
  stats.forEach((_, i) => {const [x, y] = point(i, 1); s.append(svg('line', {x1: cx, y1: cy, x2: x, y2: y, class: 'axis'}));});
  const values = stats.map(x => (x.assessed === false ? 0 : clamp(num(x.value) / (scale || num(x.cap, 100) || 100), 0, 1)));
  s.append(svg('polygon', {points: values.map((f, i) => point(i, Math.max(f, 0.02)).join(',')).join(' '), class: 'area'}));
  values.forEach((f, i) => {const [x, y] = point(i, Math.max(f, 0.02)); s.append(svg('circle', {cx: x, cy: y, r: 2.6, class: 'dot'}));});
  stats.forEach((x, i) => {
   const a = -Math.PI / 2 + (2 * Math.PI * i) / n, lx = cx + Math.cos(a) * lr, ly = cy + Math.sin(a) * lr;
   const anchor = Math.abs(Math.cos(a)) < 0.3 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end';
   const label = str(x.name); s.append(svg('text', {x: lx, y: ly + 3, 'text-anchor': anchor, class: 'label' + (x.assessed === false ? ' locked' : '')}, label.length > 12 ? label.slice(0, 11) + '…' : label));
  });
  return s;
 }
 function statRow(stat) {
  const row = el('div', undefined, 'stat' + (stat.assessed === false ? ' unassessed' : ''));
  row.dataset.stat = str(stat.id);
  const name = el('span', stat.name, 'stat-name');
  if (stat.assessed === false) {
   row.append(name, el('span', 'LOCKED · unassessed', 'lock'), el('span', '—', 'stat-value'), rankBadge('?'));
   row.title = 'Finish its assessment quest to unlock this stat.';
   return row;
  }
  const cap = num(stat.cap, 100) || 100;
  const delta = num(stat.delta7);
  const d = el('span', delta > 0 ? '▲' + fmt(delta) : delta < 0 ? '▼' + fmt(Math.abs(delta)) : '·', 'delta' + (delta > 0 ? ' up' : delta < 0 ? ' down' : ''));
  d.title = '7-day change';
  row.append(name, bar(num(stat.value), cap, '', str(stat.name) + ' ' + fmt(stat.value) + ' of ' + cap), el('span', fmt(stat.value), 'stat-value'), rankBadge(stat.rank), d);
  return row;
 }
 function branchCard(branch) {
  const card = el('section', undefined, 'win branch'); card.dataset.branch = str(branch.id);
  const head = el('div', undefined, 'branch-head'); head.append(el('h3', BRANCH_NAMES[branch.id] || branch.name), rankBadge(branch.rank)); card.append(head);
  const stats = arr(branch.stats).filter(isObj);
  if (stats.length >= 3) {const scale = radarScale(stats); card.append(radar(stats, scale), el('p', 'radar scale 0–' + scale, 'muted radar-scale'));}
  const list = el('div', undefined, 'stats'); for (const s of stats) list.append(statRow(s)); card.append(list);
  if (!stats.length) card.append(empty('No stats in this branch yet.'));
  return card;
 }
 function renderStatus() {
  const slot = $('status-slot'); slot.replaceChildren();
  if (!isObj(profile)) return;
  const p = profile, u = isObj(p.user) ? p.user : {};
  const hero = el('section', undefined, 'win hero'); hero.id = 'status-window';
  hero.append(el('h2', 'STATUS', 'sys window-title'));
  const grid = el('div', undefined, 'hero-grid');
  const who = el('div', undefined, 'who');
  const dl = el('dl', undefined, 'facts');
  const fact = (k, v, cls) => {const dt = el('dt', k), dd = el('dd', v, cls); dl.append(dt, dd); return dd;};
  fact('Name', u.name || user?.username || 'Player', 'player-name').id = 'player-name';
  fact('Title', u.title ? '[' + u.title + ']' : '—', 'player-title');
  fact('Class', u.class || 'Unproven', 'player-class');
  if (u.class_reason) fact('Why', u.class_reason, 'muted');
  who.append(dl);
  const level = el('div', undefined, 'level');
  level.append(el('span', 'LEVEL', 'level-label'), el('span', String(num(p.level, 1)), 'level-value'));
  level.lastChild.id = 'level-value';
  const xp = el('div', undefined, 'xp'); xp.append(bar(num(p.xp), num(p.xp_next, 100), 'xp-bar', 'Experience'), el('span', 'XP ' + fmt(p.xp, 0) + ' / ' + fmt(p.xp_next, 0), 'muted'));
  who.append(level, xp);
  const side = el('div', undefined, 'overall');
  const rank = el('div', undefined, 'overall-rank'); rank.append(el('span', 'RANK', 'level-label'), rankBadge(p.rank, true)); rank.lastChild.id = 'overall-rank';
  const nums = el('dl', undefined, 'numbers');
  const numFact = (k, v, idName) => {const dd = el('dd', v); if (idName) dd.id = idName; nums.append(el('dt', k), dd);};
  numFact('Total Power', fmt(p.power), 'total-power'); numFact('Coins', fmt(p.coins, 0), 'coins'); numFact('AP', fmt(p.ap, 0), 'ap');
  side.append(rank, nums);
  if (num(p.ap) > 0) {const spend = button('Spend AP', 'small'); spend.addEventListener('click', () => show('abilities')); side.append(spend);}
  grid.append(who, side); hero.append(grid);
  const today = isObj(p.today) ? p.today : {done: 0, total: 0};
  const t = el('div', undefined, 'today'); t.append(el('span', "Today's quests " + fmt(today.done, 0) + ' / ' + fmt(today.total, 0)), bar(num(today.done), num(today.total), 'quest-bar', "Today's quests"));
  const go = button('Open quests', 'small'); go.addEventListener('click', () => show('quests')); t.append(go);
  hero.append(t);
  if (isObj(p.layout) && p.layout.focus_banner) {
   const ban = el('p', p.layout.focus_banner, 'muted'); ban.style.marginTop = '10px'; hero.append(ban);
  }
  slot.append(hero);

  // Quick Talk-to-JARVIS bar (Fish Audio JARVIS first -> Edge -> browser speechSynthesis)
  const jarvisBar = el('section', undefined, 'win pad');
  jarvisBar.append(el('h3', 'Talk to JARVIS (Fish Audio · Voice & Quick Command)'));
  const jRow = el('div', undefined, 'row');
  const jIn = document.createElement('input'); jIn.placeholder = 'Talk or type to JARVIS (e.g., "Just finished Push day at the gym", "How is my focus today?")'; jIn.style.flex = '1';
  const jMic = button('🎙 Speak', 'small');
  const jSend = button('Send', 'small primary');
  const jOut = el('p', 'JARVIS responds aloud in Fish Audio (JARVIS voice first) and updates HES automatically.', 'muted');
  jOut.style.marginTop = '8px';
  function playJarvisAudio(voiceObj, fallbackText) {
   try {
    if (isObj(voiceObj) && voiceObj.audio_b64) {
     const a = new Audio('data:' + str(voiceObj.mime, 'audio/mpeg') + ';base64,' + voiceObj.audio_b64);
     a.play().catch(() => {});
     return;
    }
    if (fallbackText && 'speechSynthesis' in window) {
     const u = new SpeechSynthesisUtterance(fallbackText);
     u.lang = 'en-GB'; u.rate = 0.96;
     window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
    }
   } catch {}
  }
  async function sendToJarvis(txt) {
   const clean = str(txt).trim(); if (!clean) return;
   jSend.disabled = true; jMic.disabled = true;
   jOut.textContent = 'You: "' + clean + '" · JARVIS is responding…';
   try {
    const res = await api('hes/voice/reply', 'POST', {text: clean, speak: true, persona: 'jarvis'});
    const eng = res.voice?.engine ? (' [' + res.voice.engine + ']') : '';
    jOut.textContent = 'JARVIS' + eng + ': ' + str(res.reply, 'Received, sir.');
    playJarvisAudio(res.voice, res.reply);
    if (arr(res.ops_applied).length || res.journal_saved) await refreshProfile().catch(() => {});
   } catch (err) {report(err); jOut.textContent = 'Could not reach JARVIS voice endpoint.';}
   finally {jSend.disabled = false; jMic.disabled = false;}
  }
  jSend.addEventListener('click', () => {const v = jIn.value; jIn.value = ''; sendToJarvis(v);});
  jIn.addEventListener('keydown', e => {if (e.key === 'Enter') {e.preventDefault(); const v = jIn.value; jIn.value = ''; sendToJarvis(v);}});
  jMic.addEventListener('click', () => {
   const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
   if (!SR) {toast('Voice input is not supported in this browser; type above instead.', 'error'); jIn.focus(); return;}
   const rec = new SR(); rec.lang = 'en-US';
   jMic.disabled = true; jMic.textContent = '🎙 Listening…';
   rec.onresult = ev => {
    const said = ev.results?.[0]?.[0]?.transcript || '';
    jMic.textContent = '🎙 Speak'; jMic.disabled = false;
    if (said) sendToJarvis(said);
   };
   rec.onerror = () => {jMic.textContent = '🎙 Speak'; jMic.disabled = false; toast('Could not hear microphone.', 'error');};
   rec.start();
  });
  jRow.append(jIn, jMic, jSend);
  jarvisBar.append(jRow, jOut);
  slot.append(jarvisBar);

  const evolved = arr(p.evolved_domains).filter(isObj);
  if (evolved.length) {
   const evoSec = el('section', undefined, 'win pad');
   const head = el('div', undefined, 'view-head');
   head.append(el('h3', 'Active Auto-Evolved Systems'));
   const openEvo = button('Manage Evolution', 'small'); openEvo.addEventListener('click', () => show('evolution')); head.append(openEvo);
   evoSec.append(head);
   const evoGrid = el('div', undefined, 'grid');
   for (const d of evolved) {
    const card = el('article', undefined, 'win pad');
    card.append(el('h3', d.title || d.domain), el('p', d.headline || 'Ready for next session', 'muted'));
    const meta = el('p', fmt(d.records_count, 0) + ' structured records' + (d.skill_path ? ' · Hermes skill active' : ''), 'muted');
    card.append(meta);
    evoGrid.append(card);
   }
   evoSec.append(evoGrid);
   slot.append(evoSec);
  }

  const branches = el('div', undefined, 'branches'); for (const b of arr(p.branches).filter(isObj)) branches.append(branchCard(b));
  if (!arr(p.branches).some(b => isObj(b) && b.id === 'materials')) branches.append(branchCard({id: 'materials', name: 'Materials', rank: 'E', stats: []}));
  slot.append(branches);

  const extras = el('div', undefined, 'extras');
  const streaks = el('section', undefined, 'win pad'); streaks.append(el('h3', 'Streaks'));
  const sl = el('ul', undefined, 'chips'); for (const s of arr(p.streaks).filter(isObj)) {const li = el('li', undefined, 'chip streak-chip'); li.append(el('span', s.name), el('strong', fmt(s.days, 0) + 'd')); sl.append(li);}
  streaks.append(sl.children.length ? sl : empty('No active streaks yet.'));
  const titles = el('section', undefined, 'win pad'); titles.append(el('h3', 'Titles & abilities'));
  const tl = el('ul', undefined, 'chips'); for (const name of arr(p.titles)) tl.append(el('li', '[' + str(name) + ']', 'chip title-chip' + (name === u.title ? ' equipped' : '')));
  for (const a of arr(p.abilities).filter(x => isObj(x) && x.unlocked)) {const li = el('li', a.name, 'chip ability-chip'); li.title = str(a.desc); tl.append(li);}
  titles.append(tl.children.length ? tl : empty('No titles yet.'));
  const recent = el('section', undefined, 'win pad'); recent.append(el('h3', 'Recent unlocks'));
  const rl = el('ul', undefined, 'feed'); rl.id = 'recent-feed';
  for (const r of arr(p.recent).filter(isObj).slice(0, 10)) {const li = el('li'); li.append(el('span', r.text), el('time', when(r.at), 'muted')); rl.append(li);}
  recent.append(rl.children.length ? rl : empty('Nothing unlocked yet. Complete a quest.'));
  // Why did I get this XP? Every XP change with its reason, newest first.
  const why = el('section', undefined, 'win pad'); why.id = 'xp-why'; why.append(el('h3', 'Why did I get this XP?'));
  why.append(el('p', 'XP comes only from things you report or confirm: quests and your own logs. Guesses (like wake-up times from your messages) and imported money never pay XP.', 'muted'));
  const xl = el('ul', undefined, 'feed xp-log');
  for (const x of arr(p.xp_log).filter(isObj).slice(0, 25)) {const li = el('li'); li.append(el('span', (num(x.xp) > 0 ? '+' : '') + fmt(x.xp, 0) + ' XP · ' + str(x.why), num(x.xp) < 0 ? 'xp-loss' : ''), el('time', str(x.day), 'muted')); xl.append(li);}
  why.append(xl.children.length ? xl : empty('No XP yet. Complete a quest or log something you did.'));
  extras.append(streaks, titles, recent, why); slot.append(extras);
 }

 // ---- quests ----
 async function loadQuests() {
  const t = token('quests');
  const [{missions}] = await Promise.all([api('hes/missions'), getSettings().catch(() => null)]);
  if (t !== tokens.quests) return;
  renderQuests(isObj(missions) ? missions : {});
 }
 function missionRow(m, onDone) {
  const hidden = m.type === 'hidden' || m.status === 'hidden';
  const secret = hidden && m.status !== 'done';
  const row = el('div', undefined, 'mission status-' + str(m.status, 'open') + (secret ? ' secret' : '')); row.dataset.mission = str(m.id);
  const head = el('div', undefined, 'mission-head');
  head.append(el('span', m.status === 'done' ? '✓' : m.status === 'failed' ? '✕' : m.status === 'confirm' ? '?' : '◇', 'mark-' + str(m.status, 'open')), el('span', secret ? '???' : m.title, 'mission-title'));
  const target = num(m.target);
  if (!secret && target > 0) head.append(el('span', '[' + fmt(m.progress) + '/' + fmt(target) + (m.unit ? ' ' + m.unit : '') + ']', 'mission-count'));
  row.append(head);
  if (secret) row.append(el('p', 'A hidden quest. Clear it to reveal it.', 'muted'));
  else if (m.desc) row.append(el('p', m.desc, 'muted'));
  if (!secret && target > 0) row.append(bar(num(m.progress), target, 'mission-bar', str(m.title)));
  const meta = el('div', undefined, 'mission-meta');
  const reward = isObj(m.reward) ? m.reward : {};
  const parts = []; if (num(reward.xp)) parts.push('+' + fmt(reward.xp, 0) + ' XP'); if (num(reward.coins)) parts.push('+' + fmt(reward.coins, 0) + ' coins');
  if (parts.length) meta.append(el('span', 'Reward: ' + parts.join(' · '), 'reward'));
  if (isNum(m.due) && (m.status === 'open' || m.status === 'confirm')) meta.append(el('span', 'Due ' + new Date(m.due * 1000).toLocaleString([], {weekday: 'short', hour: 'numeric', minute: '2-digit'}), 'muted'));
  else if (m.day && (m.status === 'done' || m.status === 'failed')) meta.append(el('span', new Date(m.day + 'T12:00').toLocaleDateString([], {weekday: 'short', month: 'short', day: 'numeric'}), 'muted'));
  if (m.status && m.status !== 'open') meta.append(tag(m.status === 'failed' ? 'Failed' : m.status === 'confirm' ? 'Did you?' : m.status === 'done' ? 'Done' : m.status, 'st-' + m.status));
  if (m.status === 'failed' && m.fail_reason) row.append(el('p', 'Why: ' + str(m.fail_reason), 'fail-reason'));
  if (m.status === 'confirm') {
   if (m.confirm_reason) row.append(el('p', str(m.confirm_reason), 'confirm-reason'));
   const answer = async did => {
    yes.disabled = no.disabled = true;
    try {const {mission} = await api('hes/missions/' + id(m.id) + '/' + (did ? 'confirm' : 'deny'), 'POST', {}); onDone(isObj(mission) ? mission : {...m, status: did ? 'done' : 'failed'}); toast(did ? '[SYSTEM] Quest complete: ' + str(m.title) + (parts.length ? ' · ' + parts.join(' · ') : '') : 'Marked as not done: ' + str(m.title), did ? 'sys' : undefined); refreshProfile().catch(() => {});}
    catch (error) {yes.disabled = no.disabled = false; report(error);}
   };
   const yes = button('Yes, I did', 'small primary confirm-yes'); yes.addEventListener('click', () => answer(true));
   const no = button('No', 'small confirm-no'); no.addEventListener('click', () => answer(false));
   meta.append(yes, no);
  }
  if (m.status === 'open' && !secret) {
   const done = button('Mark done', 'small primary done-btn');
   done.addEventListener('click', async () => {
    done.disabled = true;
    try {const {mission} = await api('hes/missions/' + id(m.id) + '/done', 'POST', {}); onDone(isObj(mission) ? mission : {...m, status: 'done'}); toast('[SYSTEM] Quest complete: ' + str(m.title) + (parts.length ? ' · ' + parts.join(' · ') : ''), 'sys'); refreshProfile().catch(() => {});}
    catch (error) {done.disabled = false; report(error);}
   });
   meta.append(done);
  }
  row.append(meta);
  return row;
 }
 function renderQuests(missions) {
  const slot = $('quests-slot'); slot.replaceChildren();
  const rerender = () => renderQuests(missions);
  const replace = list => updated => {const i = list.findIndex(x => x.id === updated.id); if (i >= 0) list[i] = updated; rerender();};
  const daily = arr(missions.daily).filter(isObj);
  const asks = arr(missions.confirm).filter(isObj); missions.confirm = arr(missions.confirm);
  if (asks.length) {
   const box = el('section', undefined, 'win pad quest-group confirm-group'); box.dataset.group = 'confirm';
   box.append(el('h3', 'Did you? (' + asks.length + ')'), el('p', 'These were detected automatically, not reported by you. You earn their reward only if you say yes.', 'muted'));
   for (const m of asks) box.append(missionRow(m, () => loadQuests().catch(report)));
   slot.append(box);
  }
  const panel = el('section', undefined, 'win daily'); panel.id = 'daily-quest';
  panel.append(el('p', '[DAILY QUEST]', 'sys'), el('h2', 'Preparation to Become Strong', 'window-title'));
  const goals = el('div', undefined, 'missions'); for (const m of daily) goals.append(missionRow(m, replace(missions.daily)));
  panel.append(daily.length ? goals : empty('No daily quest yet. It arrives each morning.'));
  if (daily.length) {
   const done = daily.filter(m => m.status === 'done').length;
   const failed = daily.filter(m => m.status === 'failed').length;
   const summary = failed ? 'Failed: ' + failed + ' daily goal' + (failed === 1 ? '' : 's') + '. ' + (settings && settings.penalty_zone === true ? 'Penalty Zone applies tomorrow.' : 'Review what happened and try again tomorrow.') : done === daily.length ? 'All goals complete. Rewards granted.' : (settings && settings.penalty_zone === true ? 'WARNING: Penalty Zone is on. Failing the daily quest doubles tomorrow’s.' : 'Complete every goal to claim the full reward.');
   panel.append(el('p', summary, failed ? 'warn-line' : done === daily.length ? 'ok-line' : settings && settings.penalty_zone === true ? 'warn-line' : 'note-line'));
  }
  slot.append(panel);
  const sections = [['weekly', 'Weekly quests'], ['side', 'Side quests'], ['hidden', 'Hidden quests'], ['goals', 'Main goals'], ['plans', 'Plans']];
  for (const [key, title] of sections) {
   const list = arr(missions[key]).filter(isObj); missions[key] = arr(missions[key]);
   const box = el('section', undefined, 'win pad quest-group'); box.dataset.group = key; box.append(el('h3', title));
   if (!list.length) box.append(empty(key === 'hidden' ? 'No hidden quests detected.' : 'None right now.'));
   for (const m of list) box.append(missionRow(m, replace(missions[key])));
   slot.append(box);
  }
  // The last two weeks: what failed (and why) and what got done.
  const history = arr(missions.history).filter(isObj);
  for (const [status, title, none] of [['failed', 'Failed quests (last 14 days)', 'No failed quests in the last 14 days.'], ['done', 'Done (last 14 days)', 'Nothing completed in the last 14 days yet.']]) {
   const list = history.filter(m => m.status === status);
   const box = el('section', undefined, 'win pad quest-group history-group'); box.dataset.group = 'history-' + status; box.append(el('h3', title + (list.length ? ' · ' + list.length : '')));
   if (!list.length) box.append(empty(none));
   for (const m of list) box.append(missionRow(m, () => {}));
   slot.append(box);
  }
 }

 // ---- modules ----
 function parseSeries(summary) {return arr(summary.series).filter(p => Array.isArray(p) && typeof p[0] === 'string').map(p => [p[0], num(p[1])]);}
 function lastDays(n) {const out = []; const now = Date.now() / 1000; for (let i = n - 1; i >= 0; i--) out.push(localDate(now - i * 86400)); return out;}
 function sparkline(values, label) {
  if (values.length < 2) return el('p', 'Not enough data for a trend yet.', 'muted spark-empty');
  const w = 168, h = 40, max = Math.max(...values, 1), min = Math.min(...values, 0);
  const x = i => 2 + (i * (w - 4)) / (values.length - 1), y = v => h - 3 - ((v - min) / (max - min || 1)) * (h - 8);
  const pts = values.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1));
  const s = svg('svg', {viewBox: '0 0 ' + w + ' ' + h, class: 'spark', role: 'img', 'aria-label': label + ': last ' + values.length + ' days'});
  s.append(svg('polygon', {points: x(0).toFixed(1) + ',' + (h - 2) + ' ' + pts.join(' ') + ' ' + x(values.length - 1).toFixed(1) + ',' + (h - 2), class: 'spark-area'}));
  s.append(svg('polyline', {points: pts.join(' '), class: 'spark-line'}));
  s.append(svg('circle', {cx: x(values.length - 1), cy: y(values[values.length - 1]), r: 2.5, class: 'spark-dot'}));
  return s;
 }
 function cells(dates, valueOf, cls) {
  const grid = el('div', undefined, cls || 'heat');
  for (const d of dates) {const v = valueOf(d); const c = el('span', undefined, 'cell' + (v === undefined ? '' : v > 0 ? ' on' : ' off')); c.title = d + (v === undefined ? ': no data' : v > 0 ? ': yes' : ': no'); grid.append(c);}
  grid.setAttribute('role', 'img'); grid.setAttribute('aria-label', dates.filter(d => num(valueOf(d)) > 0).length + ' of ' + dates.length + ' days'); return grid;
 }
 const WIDGETS = {
  bar(m, s) {
   const box = el('div', undefined, 'w w-bar');
   const today = num(s.today), goal = num(s.goal);
   box.append(el('p', fmt(today) + (goal ? ' / ' + fmt(goal) : '') + ' ' + str(m.unit) + ' today', 'big-line'));
   if (goal > 0) box.append(bar(today, goal, '', str(m.name) + ' today'));
   box.append(sparkline(parseSeries(s).slice(-14).map(p => p[1]), str(m.name)));
   if (isNum(s.streak) || isNum(s.best)) box.append(el('p', 'Streak ' + fmt(s.streak, 0) + ' · best ' + fmt(s.best, 0), 'muted'));
   return box;
  },
  heatmap(m, s) {
   const box = el('div', undefined, 'w w-heatmap');
   const map = new Map(parseSeries(s)); const days = lastDays(28);
   box.append(el('p', map.get(days[days.length - 1]) > 0 || num(s.today) > 0 ? 'Done today' : 'Not done today', 'big-line'), cells(days, d => map.get(d)));
   if (isNum(s.streak) || isNum(s.best)) box.append(el('p', 'Streak ' + fmt(s.streak, 0) + ' · best ' + fmt(s.best, 0), 'muted'));
   return box;
  },
  streak(m, s) {
   const box = el('div', undefined, 'w w-streak');
   const cur = num(s.streak), best = num(s.best), goal = num(s.goal);
   const line = el('p', undefined, 'streak-line'); line.append(el('strong', fmt(cur, 0), 'streak-now'), el('span', ' day' + (cur === 1 ? '' : 's') + ' clean'), el('span', ' · best ' + fmt(best, 0), 'muted'));
   box.append(line);
   if (goal > 0) box.append(bar(cur, goal, '', 'Streak toward ' + fmt(goal, 0) + ' days'), el('p', 'Goal: ' + fmt(goal, 0) + ' days', 'muted'));
   const map = new Map(parseSeries(s)); const days = lastDays(14);
   const strip = cells(days, d => map.get(d), 'heat strip');
   for (const c of strip.children) if (c.classList.contains('off')) {c.classList.add('relapse'); c.title = c.title.replace(': no', ': relapse');}
   const relapses = [...map.entries()].filter(([, v]) => v === 0).length;
   box.append(strip, el('p', relapses ? relapses + ' relapse' + (relapses === 1 ? '' : 's') + ' marked in red' : 'No relapses recorded', 'muted'));
   return box;
  },
  gauge(m, s) {
   const box = el('div', undefined, 'w w-gauge');
   const value = isNum(s.score) ? s.score : num(s.today), max = num(s.max, 100) || 100, pct = clamp(value / max, 0, 1) * 100;
   const g = svg('svg', {viewBox: '0 0 120 70', class: 'gauge', role: 'img', 'aria-label': str(m.name) + ' ' + fmt(value) + ' of ' + fmt(max)});
   g.append(svg('path', {d: 'M10 62 A50 50 0 0 1 110 62', pathLength: 100, class: 'gauge-bg'}));
   g.append(svg('path', {d: 'M10 62 A50 50 0 0 1 110 62', pathLength: 100, class: 'gauge-fill', 'stroke-dasharray': pct.toFixed(1) + ' 100'}));
   g.append(svg('text', {x: 60, y: 58, 'text-anchor': 'middle', class: 'gauge-text'}, fmt(value)));
   box.append(g, el('p', 'out of ' + fmt(max), 'muted'));
   const series = parseSeries(s); if (series.length > 1) box.append(sparkline(series.slice(-14).map(p => p[1]), str(m.name)));
   return box;
  },
  split(m, s) {
   const box = el('div', undefined, 'w w-split');
   const ratio = clamp(isNum(s.ratio) ? s.ratio : num(s.today), 0, 1);
   const labels = arr(s.labels).map(x => str(x)); const a = labels[0] || 'Yes', b = labels[1] || 'No';
   const outer = el('div', undefined, 'split-bar'); outer.setAttribute('role', 'img'); outer.setAttribute('aria-label', a + ' ' + Math.round(ratio * 100) + '%, ' + b + ' ' + Math.round((1 - ratio) * 100) + '%');
   const left = el('span', undefined, 'split-a'); left.style.setProperty('--p', (ratio * 100).toFixed(1) + '%'); outer.append(left);
   const legend = el('p', undefined, 'split-legend'); legend.append(el('span', a + ' ' + Math.round(ratio * 100) + '%', 'la'), el('span', b + ' ' + Math.round((1 - ratio) * 100) + '%', 'lb'));
   box.append(outer, legend); return box;
  },
  quiz(m, s) {
   const box = el('div', undefined, 'w w-quiz');
   box.append(el('p', isNum(s.last) ? 'Last score ' + fmt(s.last) + (isNum(s.best) ? ' · best ' + fmt(s.best) : '') : 'No attempts yet', 'big-line'));
   if (isNum(s.attempts)) box.append(el('p', fmt(s.attempts, 0) + ' attempt' + (s.attempts === 1 ? '' : 's'), 'muted'));
   box.append(sparkline(parseSeries(s).map(p => p[1]), str(m.name)));
   return box;
  },
  checkin(m, s) {
   const box = el('div', undefined, 'w w-checkin');
   const map = new Map(parseSeries(s)); const days = lastDays(14);
   box.append(el('p', num(s.today) > 0 || map.get(days[days.length - 1]) > 0 ? 'Checked in today' : 'Not checked in yet today', 'big-line'));
   if (s.last) box.append(el('p', 'Last check-in: ' + (isNum(s.last) ? when(s.last) : str(s.last)), 'muted'));
   box.append(cells(days, d => map.get(d), 'heat strip'));
   return box;
  },
 };
 function genericWidget(m, s) {
  const box = el('div', undefined, 'w w-generic'); const dl = el('dl', undefined, 'facts small');
  for (const [k, v] of Object.entries(s)) if (isNum(v) || typeof v === 'string') dl.append(el('dt', k.replace(/_/g, ' ')), el('dd', isNum(v) ? fmt(v) : v));
  box.append(dl.children.length ? dl : empty('No data yet.')); return box;
 }
 async function loadModules() {
  const t = token('modules');
  const {modules} = await api('hes/modules');
  if (t !== tokens.modules) return;
  modulesCache = arr(modules).filter(isObj); renderModules();
 }
 function moduleCard(m) {
  const card = el('article', undefined, 'win module' + (m.status === 'disabled' ? ' disabled' : '')); card.dataset.module = str(m.id);
  const widget = WIDGETS[m.widget] ? m.widget : WIDGET_BY_KIND[m.kind] || 'generic';
  card.dataset.widget = widget;
  const head = el('div', undefined, 'module-head'); head.append(el('h3', m.name), tag(m.status === 'disabled' ? 'disabled' : 'active', m.status === 'disabled' ? 'st-disabled' : 'st-active'));
  card.append(head);
  // What matters first: today in words, when it is due, and this week day by day.
  if (m.today_text) card.append(el('p', str(m.today_text), 'module-today today-' + (/done|clean/.test(m.today_text) ? 'ok' : /missed|relapsed/.test(m.today_text) ? 'bad' : /confirm/.test(m.today_text) ? 'ask' : 'open')));
  if (m.schedule) card.append(el('p', str(m.schedule), 'muted module-schedule'));
  if (arr(m.week).length) {
   const strip = el('ol', undefined, 'module-week'); strip.setAttribute('aria-label', 'Last 7 days');
   const MARK = {done: '✓', missed: '✕', confirm: '?', open: '·', logged: '+', none: ''};
   const WORD = {done: 'done', missed: 'missed', confirm: 'waiting for you to confirm', open: 'still open', logged: 'logged', none: 'nothing'};
   for (const w of arr(m.week).filter(isObj)) {
    const [y, mo, d] = str(w.date).split('-').map(Number), day = new Date(Date.UTC(y, mo - 1, d, 12));
    const li = el('li', undefined, 'wk-' + str(w.state)); li.title = day.toLocaleDateString([], {timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric'}) + ': ' + (WORD[w.state] || w.state);
    li.append(el('span', day.toLocaleDateString([], {timeZone: 'UTC', weekday: 'narrow'}), 'wk-day'), el('span', MARK[w.state] || '', 'wk-mark'));
    li.setAttribute('aria-label', li.title); strip.append(li);
   }
   card.append(strip);
  }
  card.append(el('p', [str(m.domain), str(m.kind).replace(/_/g, ' ')].filter(Boolean).join(' · '), 'muted'));
  const s = isObj(m.summary) ? m.summary : {};
  card.append((WIDGETS[widget] || genericWidget)(m, s));
  if (m.created_by === 'agent' && m.reason) card.append(el('p', 'Unlocked by agent because ' + str(m.reason), 'reason'));
  else if (m.reason) card.append(el('p', str(m.reason), 'reason'));
  const actions = el('div', undefined, 'row');
  const toggle = button(m.status === 'disabled' ? 'Enable' : 'Disable', 'small toggle-btn');
  toggle.addEventListener('click', async () => {
   toggle.disabled = true;
   try {const {module} = await api('hes/modules/' + id(m.id), 'POST', {status: m.status === 'disabled' ? 'active' : 'disabled'}); const i = modulesCache.findIndex(x => x.id === m.id); if (i >= 0 && isObj(module)) modulesCache[i] = module; renderModules();}
   catch (error) {toggle.disabled = false; report(error);}
  });
  const del = button('Delete', 'small danger delete-btn');
  del.addEventListener('click', async () => {
   if (!await confirmDialog({title: 'Delete ' + str(m.name) + '?', text: 'This removes the tracker and its history from your stats. Disable it instead if you want to keep the history.', ok: 'Delete'})) return;
   try {await api('hes/modules/' + id(m.id), 'DELETE', {}); modulesCache = modulesCache.filter(x => x.id !== m.id); renderModules(); toast('Module deleted: ' + str(m.name));}
   catch (error) {report(error);}
  });
  actions.append(toggle, del); card.append(actions);
  return card;
 }
 function renderModules() {
  const slot = $('modules-slot'); slot.replaceChildren();
  // Modules with a daily quest first (they have deadlines), then the rest, each group by name.
  const daily = m => /^Every day|^Class days/.test(str(m.schedule)) ? 0 : 1;
  for (const m of [...(modulesCache || [])].sort((a, b) => (a.status === 'disabled') - (b.status === 'disabled') || daily(a) - daily(b) || str(a.name).localeCompare(str(b.name)))) slot.append(moduleCard(m));
  if (!(modulesCache || []).length) slot.append(empty('No modules yet. Finish the questionnaire or tell the agent what you want to track.'));
 }

 // ---- abilities ----
 async function loadAbilities() {
  const t = token('abilities');
  const {abilities} = await api('hes/abilities');
  if (t !== tokens.abilities) return;
  renderAbilities(arr(abilities).filter(isObj));
 }
 function renderAbilities(list) {
  const ap = num(profile && profile.ap);
  $('ap-line').textContent = 'Ability Points: ' + fmt(ap, 0) + '. Each level-up grants AP. AP unlock abilities; they never buy raw stats.';
  const slot = $('abilities-slot'); slot.replaceChildren();
  for (const a of list) {
   const state = a.unlocked ? 'unlocked' : a.available ? 'available' : 'locked';
   const card = el('article', undefined, 'win ability ' + state); card.dataset.ability = str(a.id);
   const head = el('div', undefined, 'module-head'); head.append(el('h3', a.name), tag(state, 'st-' + state)); card.append(head);
   if (a.desc) card.append(el('p', a.desc));
   if (a.requires) card.append(el('p', 'Requires: ' + str(a.requires), 'muted'));
   card.append(el('p', 'Cost: ' + fmt(a.cost_ap, 0) + ' AP', 'muted'));
   if (a.available && !a.unlocked) {
    const cost = num(a.cost_ap);
    const unlock = button('Unlock · ' + fmt(cost, 0) + ' AP', 'small primary unlock-btn');
    if (ap < cost) {unlock.disabled = true; unlock.title = 'Not enough AP';}
    unlock.addEventListener('click', async () => {
     unlock.disabled = true;
     try {
      const {ability} = await api('hes/abilities/' + id(a.id) + '/unlock', 'POST', {});
      const i = list.findIndex(x => x.id === a.id); list[i] = isObj(ability) ? ability : {...a, unlocked: true, available: false};
      if (profile) profile.ap = Math.max(0, num(profile.ap) - cost);
      renderAbilities(list); toast('[SYSTEM] Ability acquired: ' + str(a.name), 'sys'); refreshProfile().then(() => {if (current === 'abilities') renderAbilities(list);}).catch(() => {});
     } catch (error) {unlock.disabled = false; report(error);}
    });
    card.append(unlock);
   }
   slot.append(card);
  }
  if (!list.length) slot.append(empty('No abilities yet.'));
 }

 // ---- log + events ----
 function showAck(result) {
  const out = $('log-result'); out.className = 'log-result ok';
  const r = isObj(result) ? result : {};
  out.textContent = str(r.ack) || (arr(r.applied).length ? 'Logged.' : 'Nothing was logged.');
  for (const a of arr(r.announcements)) toast(str(a), 'sys');
 }
 $('log-form').addEventListener('submit', async e => {
  e.preventDefault();
  const text = $('log-text').value.trim(); if (!text) return;
  const send = $('log-send'); send.disabled = true; const poll = ++logPoll;
  const out = $('log-result'); out.className = 'log-result'; out.textContent = 'Sending…';
  try {
   const {status, data} = await request('hes/log', 'POST', {text});
   $('log-text').value = '';
   if (status === 202) {
    const pending = typeof data.pending === 'string' ? data.pending : isObj(data.pending) ? str(data.pending.id) : '';
    out.className = 'log-result thinking'; out.textContent = 'System is thinking…';
    send.disabled = false;
    await pollLog(pending, poll);
   } else showAck(data.result);
   if (poll === logPoll) {loadEvents().catch(() => {}); refreshProfile().catch(() => {});}
  } catch (error) {if (poll === logPoll) {out.textContent = ''; report(error);}}
  finally {send.disabled = false;}
 });
 async function pollLog(pending, poll) {
  const out = $('log-result');
  if (!pending) {out.textContent = 'Sent to your agent.'; return;}
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
   await new Promise(r => setTimeout(r, 2000));
   if (poll !== logPoll) return;
   let p;
   try {p = (await api('hes/log/' + id(pending))).pending;} catch (error) {if (poll === logPoll) {out.textContent = ''; report(error);} return;}
   if (poll !== logPoll) return;
   if (isObj(p) && p.status === 'done') {showAck(p.result); return;}
   if (isObj(p) && p.status === 'failed') {out.className = 'log-result'; out.textContent = ''; toast('The agent could not log that. Try rephrasing it.', 'error'); return;}
  }
  out.className = 'log-result'; out.textContent = 'Still thinking. The result will show in recent events when it lands.';
 }
 $('events-refresh').addEventListener('click', () => loadEvents().catch(report));
 async function loadEvents() {
  const t = token('events');
  const {events} = await api('hes/events?after=0');
  if (t !== tokens.events) return;
  renderEvents(arr(events).filter(isObj));
 }
 function renderEvents(list) {
  const slot = $('events-slot'); slot.replaceChildren();
  const sorted = [...list].sort((a, b) => num(b.at) - num(a.at)).slice(0, 60);
  for (const ev of sorted) {
   const row = el('div', undefined, 'event status-' + str(ev.status, 'applied')); row.dataset.event = str(ev.id);
   const text = el('div', undefined, 'event-text');
   text.append(el('span', ev.summary || [str(ev.kind), isNum(ev.quantity) ? fmt(ev.quantity) : '', str(ev.unit)].filter(Boolean).join(' '), 'event-summary'));
   const meta = [when(ev.at), str(ev.source).replace(/_/g, ' '), str(ev.status)]; if (isNum(ev.confidence) && ev.confidence < 1) meta.push(Math.round(ev.confidence * 100) + '% sure');
   text.append(el('span', meta.filter(Boolean).join(' · '), 'muted'));
   row.append(text);
   const actions = el('div', undefined, 'row');
   const act = (label, action, cls) => {
    const b = button(label, 'small ' + cls);
    b.addEventListener('click', async () => {
     b.disabled = true;
     try {const {event} = await api('hes/events/' + id(ev.id) + '/' + action, 'POST', {}); const i = list.findIndex(x => x.id === ev.id); if (i >= 0) list[i] = isObj(event) ? event : {...ev, status: action === 'undo' ? 'undone' : 'applied'}; renderEvents(list); refreshProfile().catch(() => {});}
     catch (error) {b.disabled = false; report(error);}
    });
    actions.append(b);
   };
   if (ev.status === 'pending') act('Confirm', 'confirm', 'primary confirm-btn');
   if (ev.status === 'applied' || ev.status === 'pending') act('Undo', 'undo', 'undo-btn');
   row.append(actions); slot.append(row);
  }
  if (!sorted.length) slot.append(empty('No events yet. Log something above.'));
 }

 // ---- sleep ----
 async function getSettings() {if (!settings) settings = (await api('hes/settings')).settings || {}; return settings;}
 function hoursBetween(bed, wake) {
  const m = t => {const x = /^(\d{1,2}):(\d{2})$/.exec(str(t)); return x ? Number(x[1]) * 60 + Number(x[2]) : null;};
  const a = m(bed), b = m(wake); if (a === null || b === null) return null;
  return ((b - a + 1440) % 1440) / 60 || null;
 }
 function sleepTarget(s) {
  if (!isObj(s)) return 8;
  if (isNum(s.sleep_hours)) return s.sleep_hours;
  if (isObj(s.sleep_target)) {if (isNum(s.sleep_target.hours)) return s.sleep_target.hours; const h = hoursBetween(s.sleep_target.bed, s.sleep_target.wake); if (h) return h;}
  if (isNum(s.sleep_target)) return s.sleep_target;
  return 8;
 }
 function eventHours(ev) {
  const q = num(ev.quantity), unit = str(ev.unit).toLowerCase();
  if (['min', 'mins', 'minute', 'minutes', 'm'].includes(unit)) return q / 60;
  if (['h', 'hr', 'hrs', 'hour', 'hours'].includes(unit)) return q;
  return q > 24 ? q / 60 : q;
 }
 async function loadSleep() {
  const t = token('sleep');
  const [history, events, s] = await Promise.all([
   api('hes/stats?days=30').then(d => arr(d.history)), api('hes/events?after=0').then(d => arr(d.events)), getSettings().catch(() => ({}))]);
  if (t !== tokens.sleep) return;
  const nights = new Map();
  for (const h of history.filter(isObj)) {const v = isNum(h.sleep_hours) ? h.sleep_hours : isNum(h.sleep) ? h.sleep : null; if (v !== null && typeof h.date === 'string') nights.set(h.date, v);}
  if (!nights.size) for (const ev of events.filter(isObj)) {
   if ((ev.kind !== 'sleep' && ev.module !== 'sleep') || ev.status === 'undone' || !isNum(ev.at)) continue;
   const d = localDate(ev.at), h = eventHours(ev); nights.set(d, Math.max(nights.get(d) || 0, h));
  }
  if (!nights.size) {
   const mods = modulesCache || arr((await api('hes/modules').catch(() => ({modules: []}))).modules);
   const m = mods.find(x => isObj(x) && (x.id === 'sleep' || str(x.domain).startsWith('health.sleep')));
   if (m && isObj(m.summary)) for (const [d, v] of parseSeries(m.summary)) nights.set(d, v);
  }
  if (t !== tokens.sleep) return;
  renderSleep(nights, sleepTarget(s));
 }
 function renderSleep(nights, target) {
  const slot = $('sleep-slot'); slot.replaceChildren();
  const days = lastDays(30); const data = days.map(d => [d, nights.has(d) ? clamp(num(nights.get(d)), 0, 24) : null]);
  const logged = data.filter(x => x[1] !== null);
  if (!logged.length) {slot.append(empty('No nights recorded yet. Sleep is inferred from your messaging gaps, or log it: “slept 11pm-6:30am”.')); return;}
  const W = 640, H = 220, L = 30, B = 26, T = 12, top = Math.max(10, Math.ceil(Math.max(target, ...logged.map(x => x[1])) + 1));
  const y = v => H - B - (v / top) * (H - B - T), bw = (W - L - 6) / data.length;
  const chart = svg('svg', {viewBox: '0 0 ' + W + ' ' + H, class: 'sleep-chart', role: 'img', 'aria-label': 'Hours slept per night, last 30 days, target ' + fmt(target) + ' hours'});
  for (let v = 0; v <= top; v += 2) {chart.append(svg('line', {x1: L, x2: W - 4, y1: y(v), y2: y(v), class: 'grid'})); chart.append(svg('text', {x: L - 6, y: y(v) + 3, 'text-anchor': 'end', class: 'tick'}, v));}
  data.forEach(([d, v], i) => {
   const x = L + 3 + i * bw;
   if (v !== null) {const r = svg('rect', {x: x + 1, y: y(v), width: Math.max(2, bw - 3), height: Math.max(0, y(0) - y(v)), rx: 1.5, class: 'night' + (v < target - 1 ? ' short' : '')}); r.append(svg('title', {}, d + ': ' + fmt(v) + ' h')); chart.append(r);}
   if (i % 5 === 0 || i === data.length - 1) chart.append(svg('text', {x: x + bw / 2, y: H - 8, 'text-anchor': 'middle', class: 'tick'}, d.slice(5)));
  });
  chart.append(svg('line', {x1: L, x2: W - 4, y1: y(target), y2: y(target), class: 'target'}));
  chart.append(svg('text', {x: W - 6, y: y(target) - 4, 'text-anchor': 'end', class: 'target-label'}, 'target ' + fmt(target) + ' h'));
  slot.append(chart);
  const avg = logged.reduce((a, x) => a + x[1], 0) / logged.length, short = logged.filter(x => x[1] < target - 1).length;
  const facts = el('dl', undefined, 'numbers inline');
  facts.append(el('dt', 'Average'), el('dd', fmt(avg) + ' h'), el('dt', 'Nights recorded'), el('dd', String(logged.length)), el('dt', 'Short nights'), el('dd', String(short)));
  slot.append(facts);
 }

 // ---- money ----
 let moneyMonth = null, moneyData = null;
 function jmd(v, currency) {const n = num(v); return (n < 0 ? '-' : '') + (currency === 'USD' ? 'US$' : 'J$') + Math.abs(n).toLocaleString(undefined, {maximumFractionDigits: Number.isInteger(n) ? 0 : 2});}
 function shiftMonth(ym, by) {const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + by, 1); return d.getFullYear() + '-' + pad2(d.getMonth() + 1);}
 function thisMonth() {return localDate(Date.now() / 1000).slice(0, 7);}
 async function loadMoney() {
  const t = token('money');
  if (!moneyMonth) moneyMonth = thisMonth();
  const {money} = await api('hes/money?month=' + id(moneyMonth));
  if (t !== tokens.money) return;
  moneyData = isObj(money) ? money : {};
  renderMoney();
 }
 function moneyChart(days) {
  const data = arr(days).filter(p => Array.isArray(p) && typeof p[0] === 'string').map(p => [p[0], Math.max(0, num(p[1]))]);
  if (!data.some(x => x[1] > 0)) return null;
  const W = 640, H = 200, L = 52, B = 26, T = 12, peak = Math.max(...data.map(x => x[1]));
  const step = Math.pow(10, Math.floor(Math.log10(peak))) * (peak / Math.pow(10, Math.floor(Math.log10(peak))) > 5 ? 2 : 1), top = Math.ceil(peak / step) * step;
  const y = v => H - B - (v / top) * (H - B - T), bw = (W - L - 6) / data.length;
  const chart = svg('svg', {viewBox: '0 0 ' + W + ' ' + H, class: 'sleep-chart money-chart', role: 'img', 'aria-label': 'Spending per day this month'});
  for (let v = 0; v <= top; v += step) {chart.append(svg('line', {x1: L, x2: W - 4, y1: y(v), y2: y(v), class: 'grid'})); chart.append(svg('text', {x: L - 6, y: y(v) + 3, 'text-anchor': 'end', class: 'tick'}, v >= 1000 ? fmt(v / 1000) + 'k' : v));}
  data.forEach(([d, v], i) => {
   const x = L + 3 + i * bw;
   if (v > 0) {const r = svg('rect', {x: x + 1, y: y(v), width: Math.max(2, bw - 3), height: Math.max(0, y(0) - y(v)), rx: 1.5, class: 'night'}); r.append(svg('title', {}, d + ': ' + jmd(v))); chart.append(r);}
   if (i % 5 === 0 || i === data.length - 1) chart.append(svg('text', {x: x + bw / 2, y: H - 8, 'text-anchor': 'middle', class: 'tick'}, d.slice(8)));
  });
  return chart;
 }
 function renderMoneyPlanning(head, data) {
  const account = JSON.stringify([user?.id, user?.username, user?.tenant_id]), epoch = tokens.money;
  const alive = () => current === 'money' && tokens.money === epoch && JSON.stringify([user?.id,user?.username,user?.tenant_id]) === account;
  const check = async () => {const me = await api('me'); if (!alive() || JSON.stringify([me.user?.id,me.user?.username,me.user?.tenant_id]) !== account) throw Error('Account changed. Reload HES before changing financial goals.');};
  const box = el('section', undefined, 'money-planning'); box.id = 'money-planning-report'; box.append(el('h3','Monthly report · original currencies'));
  const report = isObj(data.report) ? data.report : {};
  for (const [currency, row] of Object.entries(isObj(report.currencies) ? report.currencies : {})) {
   if (!isObj(row)) continue;
   box.append(el('h4',currency), el('p','Income '+str(row.income)+' · Spending '+str(row.spent)+' · To savings '+str(row.savings_transfers)+' · Remaining '+str(row.remaining)),el('p','Subscriptions '+str(row.subscriptions)+(row.savings_rate === null ? ' · Savings rate unavailable without income' : ' · Recorded savings rate '+str(row.savings_rate)+'%'),'muted'));
   for (const [category, amount] of Object.entries(isObj(row.categories) ? row.categories : {})) box.append(el('p',category.replace(/_/g,' ')+': '+str(amount),'muted'));
  }
  box.append(el('p',str(report.note,'No confirmed entries in this month. Separate currencies are never combined in this report.'),'muted'));
  const goals = el('div'); goals.id='money-goals'; goals.append(el('h3','Savings goals'));
  const status = el('p',undefined,'muted'); status.id='money-planning-status'; status.setAttribute('role','status');
  for (const goal of arr(data.goals).filter(isObj)) {
   const row=el('article',undefined,'win pad'); row.dataset.moneyGoal=str(goal.id);
   row.append(el('h4',str(goal.title)),el('p',str(goal.currency)+' '+str(goal.monthly)+' each month · '+str(goal.payments)+' contributions · remaining '+str(goal.remaining)+' · due '+str(goal.due)+(goal.overdue?' · Overdue':'')),el('p',str(goal.assumption),'muted'));
   const remove=button('Remove goal','small'); remove.addEventListener('click',async()=>{if(!await confirmDialog({title:'Remove this savings goal?',text:str(goal.title),ok:'Remove'}))return;try{await check();remove.disabled=true;await api('hes/money-goals/'+id(goal.id),'DELETE',{});const fresh=(await api('hes/money?month='+id(moneyMonth))).money;if(!alive())return;if(arr(fresh?.goals).some(g=>g.id===goal.id))throw Error('Removal could not be verified.');moneyData=fresh;renderMoney();toast('Goal removed.');}catch(error){if(alive()){status.textContent=error.message;remove.disabled=false;}}});row.append(remove);goals.append(row);
  }
  const form=el('form',undefined,'money-goal-form');form.id='money-goal-form';const fields={};
  for(const [key,label,type]of [['title','Goal name','text'],['target','Target amount','text'],['saved','Already saved (self-reported)','text'],['due','Due date','date']]){const wrap=el('label',label),input=el('input');input.id='goal-'+key;input.type=type;input.required=true;if(key==='title')input.maxLength=100;if(key==='saved')input.value='0.00';if(key==='target'||key==='saved'){input.inputMode='decimal';input.pattern='[0-9]+(\\.[0-9]{1,2})?';}wrap.append(input);form.append(wrap);fields[key]=input;}
  const currency=el('select');currency.id='goal-currency';currency.setAttribute('aria-label','Goal currency');for(const v of ['JMD','USD']){const o=el('option',v);o.value=v;currency.append(o);}form.append(currency);
  const save=el('button','Save savings goal','primary');save.id='goal-save';save.type='submit';form.append(save);
  form.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{await check();const payload=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value.trim()]));payload.currency=currency.value;const result=await api('hes/money-goals','POST',payload);const fresh=(await api('hes/money?month='+id(moneyMonth))).money;if(!alive())return;if(!result.goal?.id||!arr(fresh?.goals).some(g=>g.id===result.goal.id))throw Error('Goal save could not be verified. Keep your draft.');moneyData=fresh;renderMoney();toast('Savings goal saved.');}catch(error){if(alive())status.textContent=error.message;}finally{save.disabled=false;}});
  // The accountant's findings (from the ledger, no model) and the adviser (your own agent).
  const findings=el('section',undefined,'money-findings');findings.id='money-findings';findings.append(el('h3','What the accountant sees'));
  const fl=el('ul',undefined,'feed');for(const f of arr(data.insights).filter(isObj)){const li=el('li',str(f.text));li.dataset.kind=str(f.kind);fl.append(li);}
  findings.append(fl.children.length?fl:empty('Nothing stands out yet. Findings appear as your ledger grows: repeat charges, unusual spends and big changes.'));
  box.append(findings);
  const advice=el('section',undefined,'money-adviser');advice.id='money-adviser';
  advice.append(el('h3','Ask the adviser'),el('p','Your own agent reads this month\'s totals, findings, budgets and goals (not each purchase) and answers with recommendations. Ask about something you want to buy to get cheaper options.','muted'));
  const question=el('textarea');question.id='money-advice-question';question.setAttribute('aria-label','Question for your financial adviser');question.maxLength=500;question.placeholder='e.g. I want a laptop for J$150,000 by March. Is there a cheaper option?';
  const ask=button('Ask the adviser','primary small');ask.id='money-advice-ask';
  const answer=el('div',undefined,'money-advice-answer');answer.id='money-advice-answer';answer.setAttribute('aria-live','polite');
  const past=el('div',undefined,'money-advice-past');
  for(const a of arr(data.advice).filter(isObj)){const item=el('article',undefined,'win pad');item.append(el('p',(a.question?'You asked: '+str(a.question):'You asked for a general review')+' · '+when(num(a.at)),'muted'),el('p',str(a.reply),'advice-text'));past.append(item);}
  ask.addEventListener('click',async()=>{
   ask.disabled=true;answer.replaceChildren(el('p','Asking your agent. This can take a minute.','muted'));
   try{
    await check();
    const {pending}=await api('hes/money/advice','POST',question.value.trim()?{question:question.value.trim()}:{});
    const deadline=Date.now()+180000;
    while(Date.now()<deadline){
     await new Promise(r=>setTimeout(r,2500));
     if(!alive())return;
     const p=(await api('hes/log/'+id(pending))).pending;
     if(isObj(p)&&p.status==='done'){answer.replaceChildren(el('h4','Adviser'),el('p',str(p.result&&p.result.reply,'No answer came back.'),'advice-text'));question.value='';return;}
     if(isObj(p)&&p.status==='failed'){answer.replaceChildren(el('p','Your agent could not answer right now. Try again later.','warn-line'));return;}
    }
    answer.replaceChildren(el('p','Still thinking. The answer will show here next time you open Money.','muted'));
   }catch(error){if(alive())answer.replaceChildren(el('p',error.message||'Could not ask the adviser.','warn-line'));}
   finally{ask.disabled=false;}
  });
  advice.append(question,ask,answer);if(past.children.length)advice.append(el('h4','Earlier answers'),past);
  box.append(goals,form,status,advice);head.append(box);
 }
 function renderMoney() {
  const m = moneyData || {}, s = isObj(m.summary) ? m.summary : {}, budgets = isObj(m.budgets) ? m.budgets : {};
  const cats = arr(m.categories).filter(isObj), label = c => (cats.find(x => x.id === c) || {}).label || str(c);
  $('money-month').textContent = new Date(moneyMonth + '-01T12:00:00').toLocaleDateString([], {month: 'long', year: 'numeric'});
  $('money-next').disabled = moneyMonth >= thisMonth();
  const head = $('money-summary'); head.replaceChildren();
  const facts = el('dl', undefined, 'numbers inline');
  const rate = isNum(s.savings_rate) ? ' (' + Math.round(s.savings_rate * 100) + '%)' : '';
  facts.append(el('dt', 'Spent'), el('dd', jmd(s.spent)), el('dt', 'Income'), el('dd', jmd(s.income)), el('dt', 'Saved'), el('dd', jmd(s.saved) + rate));
  head.append(facts);
  if (isObj(s.last_month) && num(s.last_month.spent)) head.append(el('p', 'Last month: spent ' + jmd(s.last_month.spent) + ', income ' + jmd(s.last_month.income) + '.', 'muted'));
  const chart = moneyChart(s.days); if (chart) head.append(chart);
  renderMoneyPlanning(head, m);
  // categories with budgets
  const slot = $('money-cats'); slot.replaceChildren();
  const rows = arr(s.by_category).filter(isObj), seen = new Set(rows.map(r => r.category));
  for (const [c, b] of Object.entries(budgets)) if (!seen.has(c)) rows.push({category: c, label: label(c), spent: 0, budget: b, pct: 0});
  for (const r of rows) {
   const row = el('div', undefined, 'money-cat');
   const top = el('div', undefined, 'money-cat-head');
   top.append(el('span', str(r.label, label(r.category))), el('span', jmd(r.spent) + (isNum(r.budget) ? ' / ' + jmd(r.budget) : ''), 'muted'));
   row.append(top);
   if (isNum(r.budget) && r.budget > 0) row.append(bar(num(r.spent), r.budget, num(r.pct) >= 100 ? 'over' : num(r.pct) >= 80 ? 'near' : '', str(r.label) + ' budget used'));
   slot.append(row);
  }
  if (!rows.length) slot.append(empty('No spending this month.'));
  const merchants = arr(s.top_merchants).filter(isObj);
  if (merchants.length) slot.append(el('p', 'Top: ' + merchants.slice(0, 5).map(x => str(x.merchant) + ' ' + jmd(x.spent)).join(' · '), 'muted'));
  // category selects
  const fill = (select, direction, keep) => {select.replaceChildren(); for (const c of cats.filter(x => !direction || x.direction === direction)) {const o = el('option', c.label); o.value = c.id; select.append(o);} if (keep) select.value = keep;};
  fill($('money-cat'), $('money-dir').value, $('money-cat').value);
  fill($('budget-cat'), 'out', $('budget-cat').value);
  [...$('budget-cat').options].filter(o => o.value === 'savings').forEach(o => o.remove());
  renderMoneyEntries(arr(m.entries).filter(isObj));
 }
 function renderMoneyEntries(list) {
  const slot = $('money-entries'); slot.replaceChildren();
  for (const e of list) {
   const row = el('div', undefined, 'event status-' + (e.status === 'pending_confirm' ? 'pending' : 'applied'));
   const text = el('div', undefined, 'event-text');
   const sign = e.direction === 'in' ? '+' : '−', what = [str(e.label), str(e.merchant)].filter(Boolean).join(' · ');
   const amount = el('span', sign + jmd(e.amount, e.currency) + (e.currency === 'USD' ? ' (' + jmd(e.amount_jmd) + ')' : '') + '  ' + what, 'event-summary' + (e.direction === 'in' ? ' money-in' : ''));
   text.append(amount);
   const items = arr(e.items).filter(isObj).map(i => str(i.name) + (isNum(i.amount) ? ' ' + jmd(i.amount) : '')).filter(Boolean);
   const meta = [when(e.at), str(e.source), e.status === 'pending_confirm' ? 'to confirm' : '', items.join(', '), str(e.note)];
   text.append(el('span', meta.filter(Boolean).join(' · '), 'muted'));
   row.append(text);
   const actions = el('div', undefined, 'row');
   if (e.status === 'pending_confirm') {
    const ok = button('Confirm', 'small primary');
    ok.addEventListener('click', async () => {ok.disabled = true; try {await api('hes/money/' + id(e.id), 'POST', {status: 'applied'}); await loadMoney();} catch (error) {ok.disabled = false; report(error);}});
    actions.append(ok);
   }
   const del = button('Delete', 'small');
   del.addEventListener('click', async () => {
    if (!await confirmDialog({title: 'Delete this entry?', text: sign + jmd(e.amount, e.currency) + ' ' + what, ok: 'Delete'})) return;
    try {await api('hes/money/' + id(e.id), 'DELETE'); await loadMoney();} catch (error) {report(error);}
   });
   actions.append(del); row.append(actions); slot.append(row);
  }
  if (!list.length) slot.append(empty('Nothing logged this month. Tell the System on WhatsApp: “spent 1500 on lunch at KFC”, “got paid 60000”.'));
 }
 $('money-prev').addEventListener('click', () => {moneyMonth = shiftMonth(moneyMonth || thisMonth(), -1); loadMoney().catch(report);});
 $('money-next').addEventListener('click', () => {moneyMonth = shiftMonth(moneyMonth || thisMonth(), 1); loadMoney().catch(report);});
 $('money-dir').addEventListener('change', () => {if (moneyData) renderMoney();});
 $('money-form').addEventListener('submit', async e => {
  e.preventDefault();
  const amount = Number($('money-amount').value);
  if (!(amount > 0)) {toast('Enter an amount.', 'error'); return;}
  const body = {direction: $('money-dir').value, amount, currency: $('money-cur').value, category: $('money-cat').value};
  const merchant = $('money-merchant').value.trim(); if (merchant) body.merchant = merchant;
  const b = $('money-add'); b.disabled = true;
  try {const {result} = await api('hes/money', 'POST', body); toast(str(isObj(result) ? result.ack : '', 'Logged.')); $('money-amount').value = ''; $('money-merchant').value = ''; moneyMonth = thisMonth(); await loadMoney();}
  catch (error) {report(error);} finally {b.disabled = false;}
 });
 $('budget-form').addEventListener('submit', async e => {
  e.preventDefault();
  const cat = $('budget-cat').value, amount = Number($('budget-amount').value);
  if (!cat || !(amount >= 0)) {toast('Pick a category and an amount (0 removes it).', 'error'); return;}
  const budgets = {...(isObj(moneyData && moneyData.budgets) ? moneyData.budgets : {})};
  if (amount > 0) budgets[cat] = amount; else delete budgets[cat];
  const b = $('budget-save'); b.disabled = true;
  try {const data = await api('hes/settings', 'POST', {money: {budgets}}); if (isObj(data.settings)) settings = data.settings; $('budget-amount').value = ''; toast(amount > 0 ? 'Budget saved.' : 'Budget removed.'); await loadMoney();}
  catch (error) {report(error);} finally {b.disabled = false;}
 });

 // ---- HES V2: Living Journal & Self-Mirror ----
 async function loadJournal() {
  const t = token('journal');
  const [{entries}, {mirror}] = await Promise.all([api('hes/journal?days=30'), api('hes/mirror?days=14')]);
  if (t !== tokens.journal) return;
  const slot = $('journal-slot'); slot.replaceChildren();

  const composer = el('form', undefined, 'win pad');
  composer.append(el('h2', 'Living Journal'), el('p', 'Write honestly about your day, wins, slips, workouts, social moments or moods. HES extracts triggers, updates Self-Mirror, and auto-evolves new skills & trackers when habits emerge.', 'muted'));
  const ta = document.createElement('textarea'); ta.rows = 3; ta.maxLength = 8000; ta.placeholder = 'Example: Hit the gym for Push day, incline bench 30kg x 10. Feeling sharp, slept 7.5h. Avoided doomscrolling.';
  const controls = el('div', undefined, 'row');
  const moodSel = document.createElement('select'); moodSel.style.maxWidth = '160px';
  [['', 'Auto mood'], ['5', 'Mood 5 · Peak'], ['4', 'Mood 4 · Good'], ['3', 'Mood 3 · Neutral'], ['2', 'Mood 2 · Low'], ['1', 'Mood 1 · Rough']].forEach(([v, l]) => {const o = el('option', l); o.value = v; moodSel.append(o);});
  const energySel = document.createElement('select'); energySel.style.maxWidth = '160px';
  [['', 'Auto energy'], ['5', 'Energy 5 · High'], ['4', 'Energy 4 · Solid'], ['3', 'Energy 3 · Normal'], ['2', 'Energy 2 · Tired'], ['1', 'Energy 1 · Drained']].forEach(([v, l]) => {const o = el('option', l); o.value = v; energySel.append(o);});
  const submit = button('Save Journal Entry', 'primary'); submit.type = 'submit';
  controls.append(moodSel, energySel, submit);
  composer.append(ta, controls);
  composer.addEventListener('submit', async e => {
   e.preventDefault();
   const txt = ta.value.trim(); if (!txt) return;
   submit.disabled = true;
   try {
    const body = {text: txt};
    if (moodSel.value) body.mood = Number(moodSel.value);
    if (energySel.value) body.energy = Number(energySel.value);
    const res = await api('hes/journal', 'POST', body);
    ta.value = '';
    const evNames = arr(res.evolved).map(x => x.title || x.domain).join(', ');
    toast(evNames ? ('Journal saved · HES auto-evolved: ' + evNames) : 'Journal saved.');
    await refreshProfile().catch(() => {});
    await loadJournal();
   } catch (err) {report(err);} finally {submit.disabled = false;}
  });
  slot.append(composer);

  if (isObj(mirror)) {
   const mCard = el('section', undefined, 'win pad');
   mCard.append(el('h2', 'Self-Mirror · Pattern Reality'));
   const wi = isObj(mirror.weekly_intel) ? mirror.weekly_intel : {};
   mCard.append(el('p', 'Class: ' + str(wi.class, 'Unproven') + ' · Focus ratio: ' + fmt(wi.focus_ratio_pct, 0) + '% · Avg mood: ' + fmt(wi.avg_mood, 1) + '/5 · Avg energy: ' + fmt(wi.avg_energy, 1) + '/5', 'muted'));
   const chains = arr(mirror.trigger_chains);
   if (chains.length) {
    mCard.append(el('h3', 'Detected Trigger Chains'));
    for (const ch of chains) {
     const item = el('div', undefined, 'win pad');
     item.append(el('h3', ch.title), el('p', ch.evidence, 'muted'), el('p', 'Countermeasure: ' + str(ch.countermeasure)));
     mCard.append(item);
    }
   }
   const blinds = arr(mirror.blindspots);
   if (blinds.length) {
    mCard.append(el('h3', 'Honest Blindspots'));
    const ul = el('ul', undefined, 'feed');
    for (const b of blinds) ul.append(el('li', b));
    mCard.append(ul);
   }
   if (isObj(mirror.nightly_debrief)) {
    mCard.append(el('h3', mirror.nightly_debrief.title || '2-Minute Nightly Debrief'));
    const ul = el('ul', undefined, 'feed');
    for (const pr of arr(mirror.nightly_debrief.prompts)) ul.append(el('li', pr));
    mCard.append(ul);
   }
   slot.append(mCard);
  }

  const listCard = el('section', undefined, 'win pad');
  listCard.append(el('h2', 'Recent Journal Entries'));
  const list = arr(entries).filter(isObj);
  if (!list.length) listCard.append(empty('No journal entries yet. Write your first entry above.'));
  for (const en of list) {
   const card = el('article', undefined, 'win pad');
   card.append(el('h3', en.summary || 'Entry'), el('p', when(en.at) + ' · Mood ' + fmt(en.mood, 0) + '/5 · Energy ' + fmt(en.energy, 0) + '/5 · via ' + str(en.source, 'web'), 'muted'));
   card.append(el('p', en.raw_text));
   const chips = el('div', undefined, 'row');
   for (const d of arr(en.domains)) chips.append(tag(d));
   for (const tr of arr(en.triggers)) chips.append(tag('trigger:' + tr, 'danger'));
   if (chips.children.length) card.append(chips);
   listCard.append(card);
  }
  slot.append(listCard);
 }

 // ---- HES V2: Phone & Desktop PC Telemetry ----
 async function loadTelemetry() {
  const t = token('telemetry');
  const {telemetry} = await api('hes/telemetry?days=7');
  if (t !== tokens.telemetry) return;
  const slot = $('telemetry-slot'); slot.replaceChildren();
  const tel = isObj(telemetry) ? telemetry : {};
  const tot = isObj(tel.totals) ? tel.totals : {};

  const sum = el('section', undefined, 'win pad');
  sum.append(el('h2', '7-Day Reality (Phone + Desktop PC)'));
  sum.append(el('p', 'Raw granular telemetry auto-prunes after 60 days; daily aggregates & journal stay forever on your own Assimilis.', 'muted'));
  const dl = el('dl', undefined, 'numbers inline');
  const addNum = (k, v) => {dl.append(el('dt', k), el('dd', v));};
  addNum('Focused', fmt(tot.productive_min, 0) + 'm');
  addNum('Distracted', fmt(tot.distraction_min, 0) + 'm');
  addNum('Focus Ratio', fmt(tot.focus_ratio_pct, 0) + '%');
  addNum('Late Night', fmt(tot.late_night_min, 0) + 'm');
  addNum('Avg Sleep', fmt(tot.avg_sleep_hours, 1) + 'h');
  addNum('Workouts', fmt(tot.workout_minutes, 0) + 'm');
  sum.append(dl);
  slot.append(sum);

  const grid = el('div', undefined, 'grid');
  const appsCard = el('section', undefined, 'win pad');
  appsCard.append(el('h3', 'Top Apps (Phone + PC)'));
  const apps = arr(tel.top_apps);
  if (!apps.length) appsCard.append(empty('No app usage mined yet. Connect HES Mobile or enable Desktop PC sensor.'));
  else for (const a of apps) appsCard.append(el('p', str(a.name) + ' — ' + fmt(a.minutes, 0) + ' min'));

  const domCard = el('section', undefined, 'win pad');
  domCard.append(el('h3', 'Top Websites / Domains'));
  const doms = arr(tel.top_domains);
  if (!doms.length) domCard.append(empty('No browser domains recorded yet.'));
  else for (const d of doms) domCard.append(el('p', str(d.domain) + ' — ' + fmt(d.minutes, 0) + ' min'));

  const placeCard = el('section', undefined, 'win pad');
  placeCard.append(el('h3', 'Places & Paired Sensors'));
  for (const pl of arr(tel.places)) placeCard.append(el('p', str(pl.place) + ' — ' + fmt(pl.minutes, 0) + ' min'));
  for (const dev of arr(tel.devices)) placeCard.append(el('p', dev.name + ' (' + dev.platform + ') · last seen ' + when(dev.last_seen), 'muted'));
  if (!arr(tel.places).length && !arr(tel.devices).length) placeCard.append(empty('No paired sensors yet. Open Connect HES tab.'));

  grid.append(appsCard, domCard, placeCard);
  slot.append(grid);
 }

 // ---- HES V2: Reflex Rules & Live-Coded Popups ----
 async function loadRules() {
  const t = token('rules');
  const [{rules}, {popups}] = await Promise.all([api('hes/rules'), api('hes/popups?status=all&limit=12')]);
  if (t !== tokens.rules) return;
  const slot = $('rules-slot'); slot.replaceChildren();

  const popForm = el('form', undefined, 'win pad');
  popForm.append(el('h2', 'Live-Coded System Popup Dispatcher'), el('p', 'Push an HMAC-signed interactive popup to your paired Android phone and/or Desktop PC in Soft or Hard mode.', 'muted'));
  const pTitle = document.createElement('input'); pTitle.placeholder = 'Popup title (e.g., Lock In Now)'; pTitle.required = true;
  const pMsg = document.createElement('textarea'); pMsg.rows = 2; pMsg.placeholder = 'Intervention message or custom instructions…';
  const row1 = el('div', undefined, 'row');
  const pMode = document.createElement('select'); pMode.style.maxWidth = '180px';
  [['soft', 'Soft mode (confront)'], ['hard', 'Hard mode (force-exit + lock)']].forEach(([v, l]) => {const o = el('option', l); o.value = v; pMode.append(o);});
  const pLock = document.createElement('input'); pLock.type = 'number'; pLock.min = '0'; pLock.max = '300'; pLock.value = '0'; pLock.style.maxWidth = '130px'; pLock.placeholder = 'Lock sec';
  const pTarget = document.createElement('select'); pTarget.style.maxWidth = '160px';
  [['all', 'Phone + Desktop'], ['android', 'Android Phone'], ['desktop', 'Desktop PC']].forEach(([v, l]) => {const o = el('option', l); o.value = v; pTarget.append(o);});
  const pSend = button('Dispatch Live Popup', 'primary'); pSend.type = 'submit';
  row1.append(pMode, pLock, pTarget, pSend);
  popForm.append(pTitle, pMsg, row1);
  popForm.addEventListener('submit', async e => {
   e.preventDefault(); pSend.disabled = true;
   try {
    await api('hes/popups', 'POST', {title: pTitle.value.trim(), message: pMsg.value.trim() || pTitle.value.trim(), mode: pMode.value, lock_seconds: Number(pLock.value || 0), target_platform: pTarget.value});
    pTitle.value = ''; pMsg.value = '';
    toast('Live-coded HES popup signed and queued.');
    await loadRules();
   } catch (err) {report(err);} finally {pSend.disabled = false;}
  });
  slot.append(popForm);

  const ruleForm = el('form', undefined, 'win pad');
  ruleForm.append(el('h2', 'Add Reflex Rule'), el('p', 'Synced down to HES Mobile and Desktop PC for <1 second offline triggers.', 'muted'));
  const rName = document.createElement('input'); rName.placeholder = 'Rule name (e.g., Block YouTube Shorts)'; rName.required = true;
  const rPat = document.createElement('input'); rPat.placeholder = 'Comma-separated patterns (e.g., youtube.com/shorts, tiktok, instagram)';
  const rRow = el('div', undefined, 'row');
  const rKind = document.createElement('select'); rKind.style.maxWidth = '170px';
  [['domain_watch', 'Domain / URL watch'], ['app_limit', 'App limit'], ['bedtime', 'Bedtime guard'], ['keyword_watch', 'Keyword watch']].forEach(([v, l]) => {const o = el('option', l); o.value = v; rKind.append(o);});
  const rMode = document.createElement('select'); rMode.style.maxWidth = '150px';
  [['soft', 'Soft mode'], ['hard', 'Hard mode']].forEach(([v, l]) => {const o = el('option', l); o.value = v; rMode.append(o);});
  const rSave = button('Save Rule', 'primary'); rSave.type = 'submit';
  rRow.append(rKind, rMode, rSave);
  ruleForm.append(rName, rPat, rRow);
  ruleForm.addEventListener('submit', async e => {
   e.preventDefault(); rSave.disabled = true;
   try {
    const patterns = rPat.value.split(',').map(x => x.trim()).filter(Boolean);
    await api('hes/rules', 'POST', {name: rName.value.trim(), kind: rKind.value, mode: rMode.value, patterns, enabled: true});
    rName.value = ''; rPat.value = '';
    toast('Reflex rule saved.');
    await loadRules();
   } catch (err) {report(err);} finally {rSave.disabled = false;}
  });
  slot.append(ruleForm);

  const listCard = el('section', undefined, 'win pad');
  listCard.append(el('h2', 'Synced Reflex Rules'));
  for (const r of arr(rules).filter(isObj)) {
   const row = el('article', undefined, 'win pad');
   const head = el('div', undefined, 'module-head');
   head.append(el('h3', r.name), tag(r.mode.toUpperCase() + (r.enabled ? '' : ' · PAUSED')));
   row.append(head);
   row.append(el('p', str(r.kind) + (arr(r.patterns).length ? ' · ' + arr(r.patterns).join(', ') : '') + (r.start_hhmm ? ' · ' + r.start_hhmm + '-' + r.end_hhmm : ''), 'muted'));
   row.append(el('p', r.message));
   const acts = el('div', undefined, 'row');
   const tog = button(r.enabled ? 'Pause' : 'Enable', 'small');
   tog.addEventListener('click', async () => {try {await api('hes/rules', 'POST', {...r, enabled: !r.enabled}); await loadRules();} catch (err) {report(err);}});
   const del = button('Delete', 'small danger');
   del.addEventListener('click', async () => {try {await api('hes/rules/' + id(r.id), 'DELETE'); await loadRules();} catch (err) {report(err);}});
   acts.append(tog, del); row.append(acts);
   listCard.append(row);
  }
  slot.append(listCard);

  const popList = el('section', undefined, 'win pad');
  popList.append(el('h2', 'Recent System Popups'));
  const pops = arr(popups).filter(isObj);
  if (!pops.length) popList.append(empty('No popups dispatched yet.'));
  for (const p of pops) {
   const row = el('article', undefined, 'win pad');
   row.append(el('h3', p.title + ' [' + str(p.mode, 'soft').toUpperCase() + ' · ' + str(p.status, 'pending') + ']'), el('p', p.fallback_text, 'muted'));
   if (p.status === 'pending') {
    const ack = button('Mark Resolved', 'small');
    ack.addEventListener('click', async () => {try {await api('hes/popups/' + id(p.id) + '/action', 'POST', {action: 'dismiss', payload: {}}); await loadRules();} catch (err) {report(err);}});
    row.append(ack);
   }
   popList.append(row);
  }
  slot.append(popList);
 }

 // ---- HES V2: Easy HES Connection & Pairing Hub (100% Local-First or VPS) ----
 async function loadConnect() {
  const t = token('connect');
  const [{devices, connection}, {health}] = await Promise.all([api('hes/devices'), api('hes/alert-health')]);
  if (t !== tokens.connect) return;
  const slot = $('connect-slot'); slot.replaceChildren();
  const conn = isObj(connection) ? connection : {};

  const info = el('section', undefined, 'win pad');
  info.append(el('h2', 'Connect HES (Works 100% Locally — No VPS Required)'));
  info.append(el('p', 'Pair your Android phone (HES Mobile) or Desktop PC directly to this Assimilis instance. Runs completely offline/LAN on your own computer, or over your optional VPS.', 'muted'));
  const dl = el('dl', undefined, 'facts small');
  dl.append(el('dt', 'Mode'), el('dd', conn.desktop_mode ? 'Local Desktop Assimilis (zero VPS needed)' : 'Remote Assimilis VPS'));
  dl.append(el('dt', 'Primary URL'), el('dd', str(conn.origin, location.origin)));
  if (arr(conn.lan_urls).length) dl.append(el('dt', 'Wi-Fi / LAN URLs'), el('dd', arr(conn.lan_urls).join(' · ')));
  info.append(dl);
  slot.append(info);

  const pairForm = el('form', undefined, 'win pad');
  pairForm.append(el('h2', 'Pair New Phone or PC'), el('p', 'Generates a scoped Bearer token + HMAC-SHA256 popup verification secret. Paste into HES Mobile (Tab 3: Sensors & Link), or link another Assimilis with it (Settings > Assimilis Link) so the two share AI models. Revoke the device here to end the link.', 'muted'));
  const row = el('div', undefined, 'row');
  const dName = document.createElement('input'); dName.placeholder = 'Device name (e.g., Shakir Android Phone, Gaming PC)'; dName.required = true;
  const dPlat = document.createElement('select'); dPlat.style.maxWidth = '180px';
  [['android', 'Android (HES Mobile)'], ['desktop', 'Desktop PC Sensor'], ['windows', 'Windows PC'], ['macos', 'Mac'], ['linux', 'Linux'], ['assimilis', 'Another Assimilis (Desktop or VPS)']].forEach(([v, l]) => {const o = el('option', l); o.value = v; dPlat.append(o);});
  const dBtn = button('Generate Pairing Bundle', 'primary'); dBtn.type = 'submit';
  row.append(dName, dPlat, dBtn);
  const outBox = el('div');
  pairForm.append(row, outBox);
  pairForm.addEventListener('submit', async e => {
   e.preventDefault(); dBtn.disabled = true;
   try {
    const res = await api('hes/devices/pair', 'POST', {name: dName.value.trim(), platform: dPlat.value});
    dName.value = '';
    const bundle = {
     server_url: (arr(res.connection?.lan_urls)[0] || res.connection?.origin || location.origin),
     fallback_url: res.connection?.origin || location.origin,
     device_id: res.device.id,
     token: res.token,
     hmac_secret: res.hmac_secret
    };
    outBox.replaceChildren();
    const box = el('div', undefined, 'win pad');
    box.style.marginTop = '12px';
    box.append(el('h3', 'Copy Now — Shown Once'), el('p', 'Paste this pairing JSON into HES Mobile, or copy the Token & HMAC Secret into Desktop Settings > HES Connection.', 'muted'));
    const pre = document.createElement('textarea'); pre.rows = 6; pre.readOnly = true; pre.value = JSON.stringify(bundle, null, 2);
    const copyBtn = button('Copy Pairing JSON', 'primary small');
    copyBtn.addEventListener('click', () => {navigator.clipboard?.writeText(pre.value).then(() => toast('Pairing bundle copied.')).catch(() => toast('Select and copy manually.'));});
    box.append(pre, copyBtn);
    outBox.append(box);
    toast('Device paired successfully.');
    await loadConnectDevices(devListSlot);
   } catch (err) {report(err);} finally {dBtn.disabled = false;}
  });
  slot.append(pairForm);

  const devListSlot = el('section', undefined, 'win pad');
  async function loadConnectDevices(target) {
   const fresh = await api('hes/devices');
   target.replaceChildren(el('h2', 'Paired Devices'));
   const list = arr(fresh.devices).filter(isObj);
   if (!list.length) {target.append(empty('No devices paired yet. Generate a pairing bundle above.')); return;}
   for (const d of list) {
    const item = el('article', undefined, 'win pad');
    const head = el('div', undefined, 'module-head');
    head.append(el('h3', d.name), tag(str(d.platform).toUpperCase()));
    item.append(head, el('p', 'ID: ' + d.id + ' · Last seen: ' + when(d.last_seen), 'muted'));
    const rev = button('Revoke Device', 'small danger');
    rev.addEventListener('click', async () => {try {await api('hes/devices/' + id(d.id), 'DELETE'); toast('Device revoked.'); await loadConnectDevices(target);} catch (err) {report(err);}});
    item.append(rev);
    target.append(item);
   }
  }
  await loadConnectDevices(devListSlot);
  slot.append(devListSlot);

  if (isObj(health) && isObj(health.channels)) {
   const hCard = el('section', undefined, 'win pad');
   hCard.append(el('h2', 'All Alert Channels Health'));
   const ch = health.channels;
   hCard.append(
    el('p', 'JARVIS Voice (Fish Audio first): ' + (health.voice?.fish_configured ? 'Fish Audio JARVIS active' : 'Edge / Offline TTS fallback (add Fish Audio key in Desktop Settings or Voice Studio)')),
    el('p', 'Android HES App: ' + (ch.android?.paired ? (ch.android.paired + ' paired (' + ch.android.online + ' active)') : 'not paired yet')),
    el('p', 'Desktop PC Overlay: ' + (ch.desktop?.paired ? (ch.desktop.paired + ' paired (' + ch.desktop.online + ' active)') : 'runs locally via Desktop Settings')),
    el('p', 'WhatsApp Fallback: ' + (ch.whatsapp?.enabled ? 'enabled' : 'off')),
    el('p', 'Gmail Fallback: ' + (ch.email?.enabled ? (ch.email?.configured ? 'enabled & configured' : 'enabled (set alert email in Alerts tab)') : 'off'))
   );
   slot.append(hCard);
  }
 }

 // ---- evolution (Auto-Evolution + Self-Structuring + code backlog) ----
 async function loadBacklog() {
  const t = token('backlog');
  const {evolution} = await api('hes/evolution');
  if (t !== tokens.backlog) return;
  const evo = isObj(evolution) ? evolution : {};
  renderAutoEvolution(evo);
  renderBacklog(arr(evo.backlog).filter(isObj));
 }
 function renderAutoEvolution(evo) {
  const slot = $('evolution-v2-slot'); if (!slot) return;
  slot.replaceChildren();
  const ctrl = el('section', undefined, 'win pad');
  ctrl.append(el('h2', 'Auto-Evolution & Self-Structuring Engine'), el('p', 'When Assimilis discovers a recurring activity (e.g., Gym, Study, Skincare, Boxing), HES automatically creates a Hermes SKILL.md, structured data store, progressive workout/session recommendations, calendar blocks, and rearranges your dashboard.', 'muted'));
  const row = el('div', undefined, 'row');
  const runAll = button('Run Auto-Discovery Now', 'primary');
  runAll.addEventListener('click', async () => {
   runAll.disabled = true;
   try {
    const res = await api('hes/evolution/run', 'POST', {});
    toast('Auto-Evolution scanned your life (' + arr(res.evolved).length + ' domains updated).');
    await refreshProfile().catch(() => {});
    await loadBacklog();
   } catch (err) {report(err);} finally {runAll.disabled = false;}
  });
  const domInput = document.createElement('input'); domInput.placeholder = 'Or evolve a domain now (e.g., gym, looksmaxing, boxing, piano)'; domInput.style.flex = '1';
  const addDom = button('Evolve Domain');
  addDom.addEventListener('click', async () => {
   const d = domInput.value.trim(); if (!d) return;
   addDom.disabled = true;
   try {
    await api('hes/evolution/run', 'POST', {domain: d});
    domInput.value = '';
    toast('HES built skill, tracker, calendar & layout for ' + d + '.');
    await refreshProfile().catch(() => {});
    await loadBacklog();
   } catch (err) {report(err);} finally {addDom.disabled = false;}
  });
  row.append(runAll, domInput, addDom);
  ctrl.append(row);
  slot.append(ctrl);

  const domains = arr(evo.domains).filter(isObj);
  if (!domains.length) {
   slot.append(el('div', undefined, 'win pad'));
   slot.lastChild.append(empty('No auto-evolved systems yet. Log a journal entry about going to the gym, or type "gym" above and click Evolve Domain.'));
   return;
  }
  const pinned = new Set(arr(evo.layout?.pinned_domains));
  for (const d of domains) {
   const card = el('article', undefined, 'win pad');
   const head = el('div', undefined, 'module-head');
   head.append(el('h3', d.title || d.domain), tag(pinned.has(d.domain) ? 'PINNED · ' + d.skill_name : d.skill_name));
   card.append(head);
   card.append(el('p', d.goal || ''));
   card.append(el('p', 'Hermes skill: ' + str(d.skill_path, 'hes-auto/' + d.domain + '/SKILL.md') + ' · Records: ' + fmt(d.records_count, 0), 'muted'));
   const rec = isObj(d.next_recommendation) ? d.next_recommendation : {};
   if (rec.headline) {
    const recBox = el('div', undefined, 'win pad');
    recBox.append(el('h3', rec.headline));
    if (arr(rec.exercises).length) {
     const ul = el('ul', undefined, 'feed');
     for (const ex of arr(rec.exercises)) ul.append(el('li', ex.name + ' · ' + ex.sets + 'x' + ex.reps + (ex.progression_note ? ' (' + ex.progression_note + ')' : '')));
     recBox.append(ul);
    } else if (arr(rec.actions).length) {
     const ul = el('ul', undefined, 'feed');
     for (const a of arr(rec.actions)) ul.append(el('li', a));
     recBox.append(ul);
    }
    card.append(recBox);
   }
   // Quick structured record logger (e.g., log gym workout split + duration + notes)
   const logRow = el('div', undefined, 'row');
   const splitIn = document.createElement('input'); splitIn.placeholder = d.domain === 'gym' ? 'Split (Push / Pull / Legs)' : 'Topic / Activity'; splitIn.style.maxWidth = '200px';
   const durIn = document.createElement('input'); durIn.type = 'number'; durIn.min = '1'; durIn.max = '480'; durIn.placeholder = 'Minutes'; durIn.style.maxWidth = '110px';
   const noteIn = document.createElement('input'); noteIn.placeholder = d.domain === 'gym' ? 'Exercises / PRs (e.g., Bench 70kg 3x8)' : 'Session notes'; noteIn.style.flex = '1';
   const logBtn = button('Log Session', 'small primary');
   logBtn.addEventListener('click', async () => {
    logBtn.disabled = true;
    try {
     const payload = {split: splitIn.value.trim() || rec.split || 'Session', duration_min: Number(durIn.value || 45), notes: noteIn.value.trim()};
     await api('hes/evolution/' + id(d.domain) + '/record', 'POST', {kind: d.domain === 'gym' ? 'workout' : 'session', data: payload});
     toast('Logged to ' + d.title + ' · next recommendation & Hermes skill updated.');
     await loadBacklog();
    } catch (err) {report(err);} finally {logBtn.disabled = false;}
   });
   const pinBtn = button(pinned.has(d.domain) ? 'Unpin' : 'Pin Top', 'small');
   pinBtn.addEventListener('click', async () => {
    const nextPinned = pinned.has(d.domain) ? [...pinned].filter(x => x !== d.domain) : [...pinned, d.domain];
    try {await api('hes/layout', 'POST', {pinned_domains: nextPinned}); toast('Dashboard layout updated.'); await refreshProfile().catch(() => {}); await loadBacklog();}
    catch (err) {report(err);}
   });
   logRow.append(splitIn, durIn, noteIn, logBtn, pinBtn);
   card.append(logRow);
   slot.append(card);
  }
 }
 function renderBacklog(list) {
  const slot = $('backlog-slot'); slot.replaceChildren();
  for (const item of list) {
   const row = el('article', undefined, 'win pad backlog-item'); row.dataset.item = str(item.id);
   const head = el('div', undefined, 'module-head'); head.append(el('h3', item.title), tag(item.status || 'proposed', 'st-' + str(item.status, 'proposed'))); row.append(head);
   if (item.kind) row.append(el('p', str(item.kind), 'muted'));
   if (item.rationale) row.append(el('p', item.rationale));
   if (item.status === 'proposed') {
    const approve = button('Approve', 'small primary approve-btn');
    approve.addEventListener('click', async () => {
     if (!await confirmDialog({title: 'Approve “' + str(item.title) + '”?', text: 'Your agent will build it on its own branch and run the tests. It is not deployed until you give a separate go-ahead.', ok: 'Approve', danger: false})) return;
     approve.disabled = true;
     try {const res = await api('hes/backlog/' + id(item.id) + '/approve', 'POST', {}); const i = list.findIndex(x => x.id === item.id); list[i] = isObj(res.item) ? res.item : {...item, status: 'approved'}; renderBacklog(list); toast('Approved. Your agent will pick it up.');}
     catch (error) {approve.disabled = false; report(error);}
    });
    row.append(approve);
   }
   slot.append(row);
  }
  if (!list.length) slot.append(empty('Nothing waiting. When the System needs new code (a new sensor or integration) it shows up here.'));
 }

 // ---- settings ----
 const LABELS = {timezone: 'Timezone', pings: '[HES] pings on WhatsApp', ping_budget: 'Pings per day (max)', quiet_hours: 'Quiet hours', start: 'Start', end: 'End', difficulty: 'Difficulty', penalty_zone: 'Penalty Zone', consent: 'Privacy consents', contacts_metadata: 'Contacts metadata', contacts_content: 'Contacts content', writing_analysis: 'Writing analysis', shop: 'Reward shop', sleep_target: 'Sleep target', bed: 'Bedtime', wake: 'Wake time', item: 'Id', name: 'Reward', cost: 'Cost (coins)', faith: 'Faith matters to me'};
 const HELP = {
  pings: 'Up to 4 short messages a day in your WhatsApp self-chat: the morning quest, level-ups, a late-night warning and a nightly report.',
  quiet_hours: 'No pings between these times.',
  difficulty: 'Casual is gentle, Hunter is the standard, Monarch starts harder.',
  penalty_zone: 'Opt-in. If you fail a daily quest, the next day’s quest doubles.',
  contacts_metadata: 'Count who you talk with and how quickly you reply, to grow Social Bond. No message text is kept.',
  contacts_content: 'Let an assistant with no tools read what contacts send you, to spot plans and promises. Anything it finds needs your confirmation.',
  writing_analysis: 'Score spelling and vocabulary from messages you write. The text is thrown away after scoring. Contacts’ messages are never scored.',
  shop: 'Rewards you buy with coins, e.g. “1 hour gaming” for 50 coins. Redeem on WhatsApp with “hes redeem gaming”.',
  sleep_target: 'Used for the sleep chart and the late-night warning.'};
 const ENUMS = {difficulty: ['Casual', 'Hunter', 'Monarch']};
 function consentHelp(key) {
  const k = str(key).toLowerCase();
  if (/contact.*meta/.test(k)) return HELP.contacts_metadata;
  if (/contact.*content/.test(k)) return HELP.contacts_content;
  if (/writing/.test(k)) return HELP.writing_analysis;
  if (/penalty/.test(k)) return HELP.penalty_zone;
  if (/^pings?$/.test(k)) return HELP.pings;
  return '';
 }
 const human = key => LABELS[key] || str(key).replace(/[_.]/g, ' ').replace(/^./, c => c.toUpperCase());
 async function loadSettings() {
  const t = token('settings');
  const data = await api('hes/settings');
  if (t !== tokens.settings) return;
  settings = isObj(data.settings) ? data.settings : {}; renderSettings();
 }
 function settingField(container, obj, key, path) {
  const value = obj[key], fid = 'set-' + path.join('-').replace(/[^a-zA-Z0-9-]/g, '_');
  const wrap = el('div', undefined, 'field'); wrap.dataset.setting = path.join('.');
  const help = HELP[key] || consentHelp(key);
  if (typeof value === 'boolean') {
   const label = el('label', undefined, 'switch'); const box = el('input'); box.type = 'checkbox'; box.id = fid; box.checked = value;
   box.addEventListener('change', () => {obj[key] = box.checked;}); label.append(box, el('span', human(key))); wrap.append(label);
  } else if (isNum(value)) {
   const label = el('label', human(key)); label.htmlFor = fid; const input = el('input'); input.type = 'number'; input.id = fid; input.step = 'any'; input.value = String(value);
   input.addEventListener('input', () => {const n = Number(input.value); if (input.value !== '' && Number.isFinite(n)) obj[key] = n;}); wrap.append(label, input);
  } else if (typeof value === 'string') {
   const label = el('label', human(key)); label.htmlFor = fid; let input;
   if (ENUMS[key]) {input = el('select'); for (const o of new Set([...ENUMS[key], value])) {const opt = el('option', o); opt.value = o; input.append(opt);} input.value = value;}
   else {input = el('input'); input.type = /^\d{2}:\d{2}$/.test(value) ? 'time' : 'text'; input.maxLength = 120; input.value = value; input.autocomplete = 'off';}
   input.id = fid; input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', () => {obj[key] = input.value;}); wrap.append(label, input);
  } else if (Array.isArray(value) && value.every(v => typeof v === 'string')) {
   const label = el('label', human(key) + ' (one per line)'); label.htmlFor = fid; const area = el('textarea'); area.id = fid; area.rows = 3; area.value = value.join('\n');
   area.addEventListener('input', () => {obj[key] = area.value.split('\n').map(x => x.trim()).filter(Boolean);}); wrap.append(label, area);
  } else if (Array.isArray(value) && value.every(isObj)) {
   wrap.append(tableEditor(obj, key, fid));
  } else if (isObj(value)) {
   const set = el('fieldset'); set.append(el('legend', human(key)));
   if (key === 'consent') set.append(el('p', 'Each consent is off unless you switch it on. You can change them any time.', 'muted'));
   for (const k of Object.keys(value)) settingField(set, value, k, [...path, k]);
   wrap.append(set);
  } else return;
  if (help) wrap.append(el('p', help, 'muted help'));
  container.append(wrap);
 }
 function tableEditor(obj, key, fid) {
  const box = el('fieldset', undefined, 'table-editor'); box.id = fid; box.append(el('legend', human(key)));
  const rows = obj[key]; const columns = [...new Set(rows.flatMap(r => Object.keys(r)).filter(k => rows.every(r => r[k] === undefined || isNum(r[k]) || typeof r[k] === 'string')))];
  const cols = columns.length ? columns : (key === 'shop' ? ['item', 'name', 'cost'] : ['name']);
  const list = el('div', undefined, 'rows');
  const draw = () => {
   list.replaceChildren();
   rows.forEach((r, i) => {
    const line = el('div', undefined, 'row-edit');
    for (const c of cols) {
     const input = el('input'); const numeric = isNum(r[c]) || (r[c] === undefined && c === 'cost');
     input.type = numeric ? 'number' : 'text'; input.value = r[c] === undefined ? '' : String(r[c]); input.placeholder = human(c); input.setAttribute('aria-label', human(c) + ' ' + (i + 1)); input.maxLength = 60;
     input.addEventListener('input', () => {if (numeric) {const n = Number(input.value); if (input.value !== '' && Number.isFinite(n)) r[c] = n;} else r[c] = input.value;});
     line.append(input);
    }
    if (key === 'shop') {
     const redeem = button('Redeem', 'small redeem-btn');
     const item = str(r.item) || str(r.id) || str(r.name);
     redeem.disabled = !item;
     redeem.addEventListener('click', async () => {
      if (!await confirmDialog({title: 'Redeem ' + (str(r.name) || item) + '?', text: 'This spends ' + (isNum(r.cost) ? fmt(r.cost, 0) + ' ' : '') + 'coins. Enjoy it, you earned it.', ok: 'Redeem', danger: false})) return;
      redeem.disabled = true;
      try {await api('hes/redeem', 'POST', {item}); toast('[SYSTEM] Reward redeemed: ' + (str(r.name) || item), 'sys'); refreshProfile().catch(() => {});}
      catch (error) {report(error);} finally {redeem.disabled = false;}
     });
     line.append(redeem);
    }
    const remove = button('Remove', 'small'); remove.setAttribute('aria-label', 'Remove row ' + (i + 1)); remove.addEventListener('click', () => {rows.splice(i, 1); draw();});
    line.append(remove); list.append(line);
   });
  };
  draw();
  const add = button('Add', 'small'); add.addEventListener('click', () => {const r = {}; for (const c of cols) r[c] = c === 'cost' ? 0 : ''; rows.push(r); draw();});
  box.append(list, add); return box;
 }
 let draft = null;
 function renderSettings() {
  const form = $('settings-form'); form.replaceChildren();
  draft = JSON.parse(JSON.stringify(settings || {}));
  for (const key of Object.keys(draft)) if (key !== 'money') settingField(form, draft, key, [key]); // the Money tab owns budgets
  if (!form.children.length) form.append(empty('No settings yet.'));
  const save = el('button', 'Save settings', 'primary'); save.type = 'submit'; save.id = 'settings-save'; form.append(save);
 }
 $('settings-form').addEventListener('submit', async e => {
  e.preventDefault(); if (!draft) return;
  const patch = {};
  for (const key of Object.keys(draft)) if (JSON.stringify(draft[key]) !== JSON.stringify((settings || {})[key])) patch[key] = draft[key];
  if (!Object.keys(patch).length) {toast('No changes to save.'); return;}
  const save = $('settings-save'); save.disabled = true;
  try {const data = await api('hes/settings', 'POST', patch); settings = isObj(data.settings) ? data.settings : {...settings, ...patch}; renderSettings(); toast('Settings saved.');}
  catch (error) {save.disabled = false; report(error);}
 });
 $('retake').addEventListener('click', async () => {
  try {const data = await api('hes/onboarding'); startWizard(data.questionnaire, {reassess: true});} catch (error) {report(error);}
 });
 $('export').addEventListener('click', async () => {
  const b = $('export'); b.disabled = true;
  try {
   const data = await api('hes/export');
   const blob = new Blob([JSON.stringify(data.export === undefined ? {} : data.export, null, 2)], {type: 'application/json'});
   const url = URL.createObjectURL(blob); const a = el('a'); a.href = url; a.download = 'hes-export-' + localDate(Date.now() / 1000) + '.json'; a.hidden = true;
   document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
   toast('Export ready: saved by your browser.');
  } catch (error) {report(error);} finally {b.disabled = false;}
 });
 $('delete-all').addEventListener('click', async () => {
  if (!await confirmDialog({title: 'Delete all HES data?', text: 'Stats, quests, modules, events and settings are removed for good. This cannot be undone. Export first if you want a copy.', ok: 'Delete everything', typed: 'DELETE'})) return;
  try {
   await api('hes/delete', 'POST', {confirm: 'DELETE'});
   profile = null; settings = null; modulesCache = null; subject = {onboarded: false};
   toast('All HES data deleted.');
   notice('Data deleted', 'Your HES data has been deleted. Reload the page to start again as a new Player.');
  } catch (error) {report(error);}
 });

 // ---- onboarding wizard ----
 function options(q) {return arr(q.options).map(o => (isObj(o) ? {value: o.value, label: str(o.label, str(o.value))} : {value: o, label: str(o)}));}
 function scaleLabel(q, n, lo, hi) {
  if (Array.isArray(q.labels)) return str(q.labels[n - lo]);
  if (isObj(q.labels)) return str(q.labels[String(n)]);
  if (n === lo && q.min_label) return str(q.min_label);
  if (n === hi && q.max_label) return str(q.max_label);
  return '';
 }
 async function openOnboarding() {
  const data = await api('hes/onboarding');
  if (isObj(data.subject)) subject = data.subject;
  startWizard(data.questionnaire, {reassess: false});
 }
 function startWizard(questionnaire, {reassess}) {
  const groups = arr(questionnaire && questionnaire.groups).filter(g => isObj(g) && arr(g.questions).length);
  if (!groups.length) {notice('Questionnaire unavailable', 'The System could not load its questions. Reload to try again.'); return;}
  const answers = {};
  for (const g of groups) for (const q of arr(g.questions).filter(isObj)) {
   if (q.default !== undefined) answers[q.id] = q.type === 'multi' || q.type === 'schedule' ? arr(q.default).slice() : q.default;
   else if (q.type === 'multi' || q.type === 'schedule') answers[q.id] = [];
  }
  if (reassess && profile && isObj(profile.user) && profile.user.name) answers.name = answers.name || profile.user.name;
  wizard = {groups, step: 0, answers, reassess: !!reassess, busy: false};
  $('wiz-intro').textContent = reassess ? 'Re-assessment requested. Update your answers; earned progress is kept.' : 'A new Player has been detected. Answer honestly: the System adapts to you.';
  mode('onboarding'); document.body.dataset.ready = 'true'; renderStep();
 }
 function questionField(q, answers) {
  const qid = str(q.id), fid = 'q-' + qid.replace(/[^a-zA-Z0-9_-]/g, '_');
  const wrap = el('div', undefined, 'q q-' + str(q.type, 'text')); wrap.dataset.q = qid;
  const labelText = str(q.label, qid) + (q.required ? ' *' : '');
  const help = str(q.help) || consentHelp(qid);
  const set = v => {if (v === undefined || v === '') delete answers[qid]; else answers[qid] = v;};
  const value = answers[qid];
  const label = el('label', labelText); label.htmlFor = fid;
  switch (q.type) {
   case 'number': {
    const row = el('div', undefined, 'unit-row'); const input = el('input'); input.type = 'number'; input.id = fid; input.step = 'any'; input.inputMode = 'decimal';
    if (isNum(q.min)) input.min = String(q.min); if (isNum(q.max)) input.max = String(q.max); if (isNum(value)) input.value = String(value);
    input.addEventListener('input', () => set(input.value === '' ? undefined : Number(input.value)));
    row.append(input); if (q.unit) row.append(el('span', q.unit, 'unit')); wrap.append(label, row); break;
   }
   case 'select': {
    const select = el('select'); select.id = fid;
    if (value === undefined) {const o = el('option', 'Choose…'); o.value = ''; select.append(o);}
    for (const o of options(q)) {const n = el('option', o.label); n.value = String(o.value); select.append(n);}
    if (value !== undefined) select.value = String(value);
    select.addEventListener('change', () => {const o = options(q).find(x => String(x.value) === select.value); set(o ? o.value : undefined);});
    wrap.append(label, select); break;
   }
   case 'multi': {
    const fs = el('fieldset', undefined, 'choices'); fs.append(el('legend', labelText)); fs.id = fid;
    const list = Array.isArray(value) ? value : (answers[qid] = []);
    options(q).forEach((o, i) => {
     const l = el('label', undefined, 'choice'); const box = el('input'); box.type = 'checkbox'; box.id = fid + '-' + i; box.checked = list.includes(o.value);
     box.addEventListener('change', () => {const cur = arr(answers[qid]).filter(x => x !== o.value); if (box.checked) cur.push(o.value); answers[qid] = cur;});
     l.append(box, el('span', o.label)); fs.append(l);
    });
    wrap.append(fs); break;
   }
   case 'scale': {
    const lo = isNum(q.min) ? q.min : 1, hi = isNum(q.max) ? q.max : 5;
    const fs = el('fieldset', undefined, 'scale'); fs.append(el('legend', labelText)); fs.id = fid;
    for (let n = lo; n <= hi; n++) {
     const l = el('label', undefined, 'scale-opt'); const r = el('input'); r.type = 'radio'; r.name = fid; r.value = String(n); r.checked = value === n;
     r.addEventListener('change', () => set(n)); l.append(r, el('span', String(n), 'scale-n'));
     const text = scaleLabel(q, n, lo, hi); if (text) l.append(el('span', text, 'scale-label'));
     fs.append(l);
    }
    wrap.append(fs); break;
   }
   case 'time': {
    const input = el('input'); input.type = 'time'; input.id = fid; if (typeof value === 'string') input.value = value;
    input.addEventListener('input', () => set(input.value || undefined)); wrap.append(label, input); break;
   }
   case 'bool': {
    const fs = el('fieldset', undefined, 'yesno'); fs.append(el('legend', labelText)); fs.id = fid;
    for (const [v, text] of [[true, 'Yes'], [false, 'No']]) {
     const l = el('label', undefined, 'choice'); const r = el('input'); r.type = 'radio'; r.name = fid; r.value = String(v); r.checked = value === v;
     r.addEventListener('change', () => set(v)); l.append(r, el('span', text)); fs.append(l);
    }
    wrap.append(fs); break;
   }
   case 'schedule': {
    const fs = el('fieldset', undefined, 'schedule'); fs.append(el('legend', labelText)); fs.id = fid;
    const rows = Array.isArray(value) ? value : (answers[qid] = []);
    const list = el('div', undefined, 'rows');
    const draw = () => {
     list.replaceChildren();
     rows.forEach((r, i) => {
      const line = el('div', undefined, 'row-edit sched-row');
      const title = el('input'); title.type = 'text'; title.maxLength = 60; title.placeholder = 'Title, e.g. COMP2130'; title.value = str(r.title); title.setAttribute('aria-label', 'Block ' + (i + 1) + ' title'); title.className = 'sched-title';
      title.addEventListener('input', () => {r.title = title.value;});
      const day = el('select'); day.setAttribute('aria-label', 'Block ' + (i + 1) + ' day'); day.className = 'sched-day';
      for (const [v, t] of DAYS) {const o = el('option', t.slice(0, 3)); o.value = v; day.append(o);} day.value = DAYS.some(d => d[0] === r.day) ? r.day : 'mon'; r.day = day.value;
      day.addEventListener('change', () => {r.day = day.value;});
      const start = el('input'); start.type = 'time'; start.value = str(r.start); start.setAttribute('aria-label', 'Block ' + (i + 1) + ' start'); start.className = 'sched-start'; start.addEventListener('input', () => {r.start = start.value;});
      const end = el('input'); end.type = 'time'; end.value = str(r.end); end.setAttribute('aria-label', 'Block ' + (i + 1) + ' end'); end.className = 'sched-end'; end.addEventListener('input', () => {r.end = end.value;});
      const remove = button('Remove', 'small'); remove.setAttribute('aria-label', 'Remove block ' + (i + 1)); remove.addEventListener('click', () => {rows.splice(i, 1); draw();});
      line.append(title, day, start, end, remove); list.append(line);
     });
     if (!rows.length) list.append(el('p', 'No blocks yet.', 'muted'));
    };
    draw();
    const add = button('Add block', 'small sched-add'); add.addEventListener('click', () => {rows.push({title: '', day: 'mon', start: '', end: ''}); draw(); const titles = list.querySelectorAll('.sched-title'); titles[titles.length - 1]?.focus();});
    fs.append(list, add); wrap.append(fs); break;
   }
   default: {
    const input = el('input'); input.type = 'text'; input.id = fid; input.maxLength = isNum(q.max) ? q.max : 200; input.autocomplete = 'off'; if (typeof value === 'string') input.value = value;
    input.addEventListener('input', () => set(input.value === '' ? undefined : input.value)); wrap.append(label, input);
   }
  }
  if (help) wrap.append(el('p', help, 'muted help'));
  return wrap;
 }
 function renderStep() {
  const w = wizard, g = w.groups[w.step], n = w.groups.length;
  $('wiz-title').textContent = str(g.title, 'Step ' + (w.step + 1));
  $('wiz-step').textContent = 'Step ' + (w.step + 1) + ' of ' + n;
  $('wiz-bar').style.setProperty('--p', (((w.step + 1) / n) * 100).toFixed(1) + '%');
  $('wiz-error').textContent = '';
  const form = $('wiz-form'); form.replaceChildren();
  if (arr(g.questions).some(q => isObj(q) && /consent/.test(str(q.id)))) form.append(el('p', 'Privacy: each consent below is off unless you choose Yes. HES only reads what you allow, and you can change this any time in Settings.', 'consent-note'));
  for (const q of arr(g.questions).filter(isObj)) form.append(questionField(q, w.answers));
  $('wiz-back').hidden = w.step === 0 && !w.reassess;
  $('wiz-back').textContent = w.step === 0 ? 'Cancel' : 'Back';
  $('wiz-next').textContent = w.step === n - 1 ? (w.reassess ? 'Re-assess' : 'Register') : 'Next';
  $('wiz-next').disabled = w.busy;
  const first = form.querySelector('input,select,textarea'); if (first) first.focus({preventScroll: true});
 }
 function validateStep() {
  const g = wizard.groups[wizard.step];
  for (const q of arr(g.questions).filter(isObj)) {
   const v = wizard.answers[q.id], name = '“' + str(q.label, q.id) + '”';
   const emptyValue = v === undefined || v === '' || (Array.isArray(v) && !v.length);
   if (q.required && emptyValue) return [q.id, 'Answer ' + name + '.'];
   if (emptyValue) continue;
   if (q.type === 'number') {if (!isNum(v)) return [q.id, name + ' needs a number.']; if (isNum(q.min) && v < q.min || isNum(q.max) && v > q.max) return [q.id, name + ' must be between ' + q.min + ' and ' + q.max + '.'];}
   if (q.type === 'text' && isNum(q.max) && str(v).length > q.max) return [q.id, name + ' is too long.'];
   if (q.type === 'time' && !/^\d{2}:\d{2}$/.test(str(v))) return [q.id, name + ' needs a time.'];
   if (q.type === 'schedule') for (const [i, r] of arr(v).entries()) {
    if (!str(r.title).trim()) return [q.id, 'Block ' + (i + 1) + ' needs a title.'];
    if (!/^\d{2}:\d{2}$/.test(str(r.start)) || !/^\d{2}:\d{2}$/.test(str(r.end))) return [q.id, 'Block ' + (i + 1) + ' needs a start and end time.'];
    if (r.end <= r.start) return [q.id, 'Block ' + (i + 1) + ' must end after it starts.'];
   }
  }
  return null;
 }
 $('wiz-back').addEventListener('click', () => {
  if (!wizard || wizard.busy) return;
  if (wizard.step === 0) {if (wizard.reassess) {wizard = null; mode('app'); show('settings');} return;}
  wizard.step--; renderStep();
 });
 $('wiz-form').addEventListener('submit', e => {e.preventDefault(); $('wiz-next').click();});
 $('wiz-next').addEventListener('click', async () => {
  if (!wizard || wizard.busy) return;
  const problem = validateStep();
  for (const node of document.querySelectorAll('#wiz-form [aria-invalid]')) node.removeAttribute('aria-invalid');
  if (problem) {
   $('wiz-error').textContent = problem[1];
   const box = document.querySelector('#wiz-form [data-q="' + CSS.escape(str(problem[0])) + '"]');
   if (box) {box.setAttribute('aria-invalid', 'true'); box.querySelector('input,select,textarea')?.focus();}
   return;
  }
  if (wizard.step < wizard.groups.length - 1) {wizard.step++; renderStep(); window.scrollTo({top: 0, behavior: reduced ? 'auto' : 'smooth'}); return;}
  wizard.busy = true; $('wiz-next').disabled = true; $('wiz-next').textContent = 'Registering…';
  const answers = {};
  for (const [k, v] of Object.entries(wizard.answers)) if (v !== undefined) answers[k] = Array.isArray(v) ? v.map(x => (isObj(x) ? {...x} : x)) : v;
  const body = wizard.reassess ? {answers, reassess: true} : {answers};
  try {
   const data = await api('hes/onboarding', 'POST', body);
   const wasReassess = wizard.reassess; wizard = null;
   profile = isObj(data.profile) ? data.profile : profile; subject = {...(subject || {}), onboarded: true, enabled: true}; settings = null; modulesCache = null;
   mode('app'); show('status', true); renderStatus();
   reveal(wasReassess);
  } catch (error) {wizard.busy = false; renderStep(); report(error);}
 });
 function reveal(reassess) {
  const p = profile || {}, u = isObj(p.user) ? p.user : {};
  const lines = reassess
   ? ['Re-assessment complete.', 'Class: ' + str(u.class, 'Unclassed'), 'Level ' + fmt(p.level, 0) + ' · Rank ' + str(p.rank, 'E')]
   : ['You have been chosen.', 'Player registration complete.', 'Name: ' + str(u.name, 'Player'), 'Class: ' + str(u.class, 'Unclassed'), 'Level ' + fmt(p.level, 0) + ' · Rank ' + str(p.rank, 'E'), 'Your daily quest has arrived.'];
  const box = $('reveal'), out = $('reveal-lines'), close = $('reveal-close');
  out.replaceChildren(); close.hidden = true; box.hidden = false;
  const finish = () => {close.hidden = false; close.focus();};
  if (reduced) {for (const l of lines) out.append(el('p', l)); finish(); return;}
  lines.forEach((l, i) => setTimeout(() => {out.append(el('p', l, 'type-in')); if (i === lines.length - 1) setTimeout(finish, 400);}, 250 + i * 650));
 }
 $('reveal-close').addEventListener('click', () => {$('reveal').hidden = true; show('status', true); $('tabs').querySelector('[data-view=status]').focus();});
 $('reveal').addEventListener('keydown', e => {if (e.key === 'Escape' && !$('reveal-close').hidden) $('reveal-close').click();});

 // ---- durable alerts and explicit browser alarm opt-in ----
 let alertTimer = null, alertBusy = false, alertData = null, alertPrimed = false, audio = null, alertEpoch = 0;
 const prefKey = suffix => 'hes-alerts:' + str(user?.id || user?.username) + ':' + suffix;
 function pref(suffix, fallback = '') {try {return localStorage.getItem(prefKey(suffix)) || fallback;} catch {return fallback;}}
 function savePref(suffix, value) {try {localStorage.setItem(prefKey(suffix), value);} catch {}}
 function stopAlerts() {alertEpoch++;if (alertTimer) clearInterval(alertTimer); alertTimer = null;}
 function tone() {if (!audio || audio.state !== 'running') return; try {const o=audio.createOscillator(),g=audio.createGain();o.connect(g);g.connect(audio.destination);o.frequency.value=740;g.gain.setValueAtTime(0.08,audio.currentTime);g.gain.exponentialRampToValueAtTime(0.001,audio.currentTime+0.5);o.start();o.stop(audio.currentTime+0.5);} catch {}}
 async function pollAlerts() {
  if (alertBusy || !user) return; alertBusy = true; const epoch=alertEpoch;
  try {
   const fresh = (await api('me')).user;if(epoch!==alertEpoch)return;
   if (!fresh || (fresh.id || fresh.username) !== (user.id || user.username)) {stopAlerts();alertData=null;$('alerts-slot').replaceChildren();notice('Account changed','Reload HES to use the newly signed-in account.');return;}
   const data=(await api('hes/alerts')).alerts;if(epoch!==alertEpoch)return; if (!isObj(data)) throw Error('Invalid alerts response.');if(data.principal_id&&user.id&&data.principal_id!==user.id){stopAlerts();alertData=null;$('alerts-slot').replaceChildren();notice('Account changed','Reload HES to use the newly signed-in account.');return;} alertData=data;
   let seen; try {seen=JSON.parse(pref('seen','[]'));} catch {seen=[];} if(!Array.isArray(seen))seen=[];
   const incoming=arr(data.notifications).filter(n=>typeof n.key==='string'&&!seen.includes(n.key));
   const announce=alertPrimed&&data.enabled&&!data.quiet_now;
   savePref('seen',JSON.stringify([...new Set([...seen,...incoming.map(n=>n.key)])].slice(-256)));
   if(announce)for(const n of incoming){if(!isNum(n.at)||data.server_time-n.at>120||data.server_time<n.at)continue;toast('New HES alert — open Alerts to read it.');
    if(data.channels?.popup!==false&&pref('device')==='yes'&&pref('push')!=='yes'&&'Notification' in window&&Notification.permission==='granted'){try{const alarm=['checkin','activity','quest_due'].includes(n.kind);const note=new Notification('HES reminder',{body:'You have a new personal reminder. Open HES to view it.',tag:'hes:'+str(user.id||user.username)+':'+n.key,requireInteraction:alarm});if(alarm)note.onclick=()=>{window.focus();api('hes/alarms/ack','POST',{key:n.key}).then(()=>pollAlerts()).catch(()=>{});};}catch{}}
    if(data.channels?.popup!==false&&pref('sound')==='yes')tone();}
   alertPrimed=true;const badge=$('alerts-badge');if(badge)badge.textContent=arr(data.alarms).length?String(arr(data.alarms).length):'';
   if(current==='alerts')renderAlertLists();
  }catch(error){if(error.status===401||error.status===403){stopAlerts();alertData=null;$('alerts-slot').replaceChildren();}if(current==='alerts')report(error);}finally{alertBusy=false;}
 }
 async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  const reg = await navigator.serviceWorker.register('/hes-sw.js', {scope: '/hes'});
  const key = (await api('hes/push/key')).key;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(key)}));
  await api('hes/push/subscribe', 'POST', sub.toJSON());
  return true;
 }
 function keyBytes(text) {
  const raw = atob((text + '='.repeat((4 - text.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
 }
 function renderAlertLists(){if(!alertData||!$('reminders-slot'))return;const d=alertData;
  $('alerts-state').textContent=(d.enabled?'Alerts enabled':'Pings are off — enable them in Settings')+' · '+str(d.timezone,'UTC')+' · '+str(d.daily_limit)+' alerts/day · '+(d.quiet_now?'Quiet hours now':'Outside quiet hours');
  const reminders=$('reminders-slot');reminders.replaceChildren();for(const a of arr(d.alarms)){const row=el('div',undefined,'win pad');row.append(el('p',a.text),el('p',when(a.at)+(a.escalated?' · also emailed':' · waiting for you'),'muted'));const ack=button('Acknowledge','primary');ack.onclick=async()=>{ack.disabled=true;try{await api('hes/alarms/ack','POST',{key:a.key});await pollAlerts();}catch(e){report(e);ack.disabled=false;}};row.append(ack);reminders.append(row);}
  if(!arr(d.reminders).length&&!arr(d.alarms).length)reminders.append(empty('No scheduled reminders.'));
  for(const r of arr(d.reminders)){const row=el('div',undefined,'win pad');row.append(el('p',r.text),el('p',when(r.at),'muted'));const cancel=button('Cancel reminder');cancel.onclick=async()=>{cancel.disabled=true;try{await api('hes/reminders/'+id(r.id)+'/cancel','POST',{});await pollAlerts();}catch(e){report(e);cancel.disabled=false;}};row.append(cancel);reminders.append(row);}
  const list=$('notifications-slot');list.replaceChildren();if(!arr(d.notifications).length)list.append(empty('No recent alerts.'));
  for(const n of arr(d.notifications)){const row=el('div',undefined,'win pad');row.append(el('p',n.text),el('p',when(n.at)+' · Generated by HES; this is not a delivery receipt.','muted'));list.append(row);}
 }
 async function alertIdentity(epoch) {
  const fresh=(await api('me')).user;
  if(epoch!==alertEpoch)return false;
  if(!fresh||(fresh.id||fresh.username)!==(user.id||user.username)){
   stopAlerts();alertData=null;$('alerts-slot').replaceChildren();notice('Account changed','Reload HES to use the newly signed-in account.');return false;
  }
  return true;
 }
 async function loadAlertChannels(slot) {
  const epoch=alertEpoch, form=el('form',undefined,'win pad');form.id='alert-channels-form';
  form.append(el('h3','Where alerts go'),el('p','Choose channels for daily pings, reminders and alarms. Quiet hours and the daily limit still apply. Browser permission and a subscribed device are needed for popups; WhatsApp needs your own linked line. Email needs an alert address and a working mail connection.','muted'));
  const fields={};for(const [key,label] of [['popup','Device popups & sound'],['whatsapp','WhatsApp'],['email','Email']]){
   const row=el('label'),input=el('input');input.type='checkbox';input.id='alert-channel-'+key;input.checked=true;input.disabled=true;row.append(input,document.createTextNode(' '+label));row.style.display='block';row.style.padding='10px 0';form.append(row);fields[key]=input;
  }
  const save=button('Save alert channels','primary');save.id='alert-channels-save';save.type='submit';save.disabled=true;form.append(save);slot.append(form);
  try{const s=await getSettings();if(!form.isConnected||epoch!==alertEpoch)return;for(const key of Object.keys(fields)){fields[key].checked=s.alert_channels?.[key]!==false;fields[key].disabled=false;}save.disabled=false;}catch(error){report(error);}
  form.onsubmit=async event=>{
   event.preventDefault();save.disabled=true;
   const chosen=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.checked]));
   try{if(!await alertIdentity(epoch)||!form.isConnected)return;const data=await api('hes/settings','POST',{alert_channels:chosen});if(!form.isConnected||epoch!==alertEpoch)return;if(!isObj(data.settings)||!isObj(data.settings.alert_channels))throw Error('Alert channels could not be verified.');settings=data.settings;toast('Alert channels saved.');await pollAlerts();}
   catch(error){if(form.isConnected&&epoch===alertEpoch)report(error);}finally{if(form.isConnected&&epoch===alertEpoch)save.disabled=false;}
  };
 }
 async function loadAlerts(){const slot=$('alerts-slot');slot.replaceChildren();const info=el('div',undefined,'win pad');info.append(el('h2','Alerts & reminders'),el('p','Daily pings, reminders and alarms use the channels you enable below. Unacknowledged alarms can send a follow-up email after five minutes. Allow browser notifications for background popups. Sound plays only while this page is open; phone settings may silence alerts.','muted'));const state=el('p');state.id='alerts-state';info.append(state);
  const device=button('Allow device notifications');device.id='alerts-enable-device';device.onclick=async()=>{if(!('Notification' in window)){toast('Device notifications are not supported in this browser.','error');return;}try{const permission=await Notification.requestPermission();savePref('device',permission==='granted'?'yes':'no');if(permission==='granted'){const pushed=await enablePush().catch(()=>false);savePref('push',pushed?'yes':'no');toast(pushed?'Alarms will reach this device even when HES is closed.':'Device notifications enabled while HES is open.');}else toast('Notifications were not allowed. You can change this in browser settings.');}catch(e){report(e);}};
  const disable=button('Turn off device alerts');disable.onclick=()=>{savePref('device','no');savePref('sound','no');if(audio)audio.suspend().catch(()=>{});toast('Device alerts and sound turned off on this browser.');};
  const sound=button('Enable sound & test');sound.id='alerts-enable-sound';sound.onclick=async()=>{try{const A=window.AudioContext||window.webkitAudioContext;if(!A)throw Error('Sound is not supported in this browser.');audio=audio||new A();await audio.resume();savePref('sound','yes');tone();toast('Sound ready while this page is open.');}catch(e){report(e);}};const test=button('Send a test alert');test.id='alerts-test';test.onclick=async()=>{test.disabled=true;try{const t=(await api('hes/alerts/test','POST',{})).test||{};const p=t.popup||{},w=t.whatsapp||{},m=t.email||{};toast(['Popup: '+(p.devices?p.sent+' of '+p.devices+' device'+(p.devices===1?'':'s'):'no device allowed yet'),'WhatsApp: '+(w.lines?w.sent+' of '+w.lines+' line'+(w.lines===1?'':'s'):'no connected line'),'Email: '+(m.set?(m.sent?'sent to '+m.to:'not sent'):'no alarm email set')].join(' · '),(p.sent||w.sent||m.sent)?undefined:'error');}catch(e){report(e);}finally{test.disabled=false;}};info.append(device,sound,test,disable);slot.append(info);
  await loadAlertChannels(slot);
  // Keep the existing alarm_email setting and form IDs for compatibility.
  const mail=el('form',undefined,'win pad');mail.id='alarm-email-form';mail.append(el('h3','Alert email'),el('p','Pings, reminders and alarms go here when Email is enabled. An unacknowledged alarm can email again after five minutes. The creator may have a server fallback address; switch Email off above to stop emails.','muted'));
  const address=el('input');address.type='email';address.id='alarm-email';address.maxLength=120;address.placeholder='you@example.com';address.setAttribute('aria-label','Alert email address');
  getSettings().then(s=>{address.value=str(s.alarm_email||'');}).catch(()=>{});
  const keep=button('Save alert email','primary');keep.type='submit';mail.append(address,keep);
  mail.onsubmit=async e=>{e.preventDefault();if(!mail.reportValidity())return;keep.disabled=true;try{const data=await api('hes/settings','POST',{alarm_email:address.value.trim()});if(isObj(data.settings))settings=data.settings;toast(address.value.trim()?'Alert email saved.':'Alert email cleared. A configured creator fallback may still apply.');}catch(err){report(err);}finally{keep.disabled=false;}};
  slot.append(mail);
  const form=el('form',undefined,'win pad');form.id='reminder-form';form.append(el('h3','Schedule a reminder'),el('p','Use your HES timezone shown above. Quiet hours and the daily alert budget apply; reminders more than two hours late expire. Scheduling does not turn pings on.','muted'));
  const text=el('input');text.id='reminder-text';text.required=true;text.maxLength=140;text.placeholder='What should HES remind you to do?';text.setAttribute('aria-label','Reminder text');const date=el('input');date.type='date';date.id='reminder-date';date.required=true;date.setAttribute('aria-label','Reminder date in HES timezone');const time=el('input');time.type='time';time.id='reminder-time';time.required=true;time.setAttribute('aria-label','Reminder time in HES timezone');const save=button('Schedule reminder','primary');save.type='submit';save.id='reminder-save';form.append(text,date,time,save);form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{const result=(await api('hes/ops','POST',{ops:[{op:'checkin',text:text.value.trim(),date:date.value,at:time.value}]})).result;if(arr(result?.rejected).length)throw Error('Reminder was not scheduled. Check the date, time and pending reminder limit.');text.value='';await pollAlerts();toast('Reminder scheduled.');}catch(error){report(error);}finally{save.disabled=false;}};slot.append(form);
  const pending=el('div');pending.id='reminders-slot';slot.append(el('h3','Scheduled reminders'),pending);const list=el('div');list.id='notifications-slot';slot.append(el('h3','Recent alerts — last seven days'),list);await pollAlerts();renderAlertLists();
  if(!alertTimer)alertTimer=setInterval(pollAlerts,30000);
 }
 window.addEventListener('pagehide',stopAlerts);

 // ---- session ----
 $('logout').addEventListener('click', async () => {
  stopAlerts();
  $('logout').disabled = true;
  try {await api('logout', 'POST', {}); location.replace('/assimilis-login');}
  catch (error) {$('logout').disabled = false; report(error);}
 });
 async function initialize() {
  mode('loading');
  try {
   const me = await api('me'); user = me.user;
   if (!isObj(user) || user.enabled !== true || typeof user.username !== 'string') throw new Error('Your account could not be verified.');
   $('identity').textContent = user.username + ' · ' + str(user.role);
   let status;
   try {status = await api('hes/status');}
   catch (error) {
    if (error.status === 403) return notice('Access refused', 'HES is for personal accounts. Staff and disabled accounts cannot use it. Ask your administrator if this is wrong.');
    if (error.status === 404) return notice('Not switched on', 'HES is not switched on for this server yet.');
    throw error;
   }
   subject = isObj(status.subject) ? status.subject : {};
   if (!subject.onboarded) {await openOnboarding(); return;}
   if (!await refreshProfile()) return;
   const wanted = location.hash.slice(1);
   mode('app'); show(VIEWS.includes(wanted) ? wanted : 'status', true); renderStatus();
   if (current !== 'status') loaders[current]().catch(report);
   document.body.dataset.ready = 'true';
   if(current!=='alerts'&&(pref('device')==='yes'||pref('sound')==='yes')){pollAlerts();if(!alertTimer)alertTimer=setInterval(pollAlerts,30000);}
  } catch (error) {if (error.name === 'AbortError') return; report(error); notice('Connection failed', 'The System could not be reached. Reload to try again.');}
 }
 initialize();
})();
