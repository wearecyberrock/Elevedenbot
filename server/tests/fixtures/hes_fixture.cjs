'use strict';
// HES fixture API (contract: organelle/hes/README.md). Shared by test_hes_ui.cjs
// (puppeteer request interception) and the local dev preview. Never contacts a real service.
const DAY = 86400;

function isoDate(epoch) {
 const d = new Date(epoch * 1000);
 return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function series(now, days, fn) {
 const out = [];
 for (let i = days - 1; i >= 0; i--) out.push([isoDate(now - i * DAY), fn(i)]);
 return out;
}

const questionnaire = {version: 1, groups: [
 {id: 'identity', title: 'Who are you?', questions: [
  {id: 'name', type: 'text', label: 'What should the System call you?', required: true, max: 40},
  {id: 'pronouns', type: 'text', label: 'Pronouns (optional)', max: 20},
  {id: 'timezone', type: 'select', label: 'Timezone', options: ['America/Jamaica', 'America/New_York', 'Europe/London', 'UTC'], default: 'America/Jamaica'},
  {id: 'why', type: 'text', label: 'Why are you here (one line)?', max: 140}]},
 {id: 'schedule', title: 'Your days', questions: [
  {id: 'wake', type: 'time', label: 'Usual wake time', required: true, default: '06:00'},
  {id: 'sleep', type: 'time', label: 'Usual sleep time', default: '23:00'},
  {id: 'commute', type: 'number', label: 'Commute each way', min: 0, max: 240, unit: 'min'},
  {id: 'classes', type: 'schedule', label: 'Classes or work blocks', help: 'Add each weekly block.'}]},
 {id: 'body', title: 'Body', questions: [
  {id: 'exercise_days', type: 'number', label: 'Exercise days per week', min: 0, max: 7, unit: 'days', required: true},
  {id: 'pushups_max', type: 'number', label: 'Max push-ups in one go (optional)', min: 0, max: 500, unit: 'reps'},
  {id: 'sleep_quality', type: 'scale', label: 'How well do you sleep?', labels: ['Terrible', 'Poor', 'Okay', 'Good', 'Great']},
  {id: 'injury', type: 'bool', label: 'Any injury or physical limit?'}]},
 {id: 'mind', title: 'Mind and skills', questions: [
  {id: 'hobbies', type: 'multi', label: 'Skills to grow', options: ['Math', 'Coding', 'Art', 'Music', {value: 'combat', label: 'Combat technique'}]},
  {id: 'focus', type: 'scale', label: 'Your focus today', labels: {'1': 'Scattered', '5': 'Laser'}}]},
 {id: 'spirit', title: 'Spirit and values', questions: [
  {id: 'faith', type: 'bool', label: 'Does faith matter to you?', default: true},
  {id: 'quit', type: 'multi', label: 'Habits to quit', options: ['Soda', 'Doom-scrolling', 'Late nights']}]},
 {id: 'system', title: 'System settings', questions: [
  {id: 'difficulty', type: 'select', label: 'Difficulty', options: ['Casual', 'Hunter', 'Monarch'], default: 'Hunter', required: true},
  {id: 'pings', type: 'bool', label: 'Send me [HES] pings on WhatsApp', default: true},
  {id: 'quiet_start', type: 'time', label: 'Quiet hours start', default: '22:00'},
  {id: 'penalty_zone', type: 'bool', label: 'Penalty Zone'},
  {id: 'consent_contacts_metadata', type: 'bool', label: 'Contacts metadata'},
  {id: 'consent_contacts_content', type: 'bool', label: 'Contacts content'},
  {id: 'consent_writing', type: 'bool', label: 'Writing analysis', default: true}]}]};

function profile(now, name) {
 const stat = (id, nm, value, rank, extra = {}) => ({id, name: nm, value, cap: 100, rank, assessed: true, delta7: 0, ...extra});
 return {onboarded: true,
  user: {name, title: 'Novice', class: 'Scholar-Warrior', pronouns: ''},
  level: 3, xp: 140, xp_next: 520, ap: 1, coins: 85, rank: 'D', power: 142.5,
  branches: [
   {id: 'flesh', name: 'Flesh', rank: 'D', stats: [
    stat('flesh.strength', 'Strength', 12.3, 'D', {delta7: 0.4}), stat('flesh.endurance', 'Endurance', 9.1, 'E', {delta7: -0.2}),
    stat('flesh.agility', 'Agility', 14, 'D'), stat('flesh.flexibility', 'Flexibility', 6, 'E'),
    stat('flesh.combat', 'Combat', 0, 'E', {assessed: false}), stat('flesh.vitality', 'Vitality', 18.6, 'D', {delta7: 0.8}),
    stat('flesh.presence', 'Presence', 11, 'D')]},
   {id: 'mind', name: 'Mind / Soul', rank: 'C', stats: [
    stat('mind.intellect', 'Intellect', 27, 'C'), stat('mind.memory', 'Memory', 0, 'E', {assessed: false}),
    stat('mind.focus', 'Focus', 19, 'D', {delta7: 1.1}), stat('mind.communication', 'Communication', 31.5, 'C'),
    stat('mind.emotional', 'Emotional Balance', 16, 'D'), stat('mind.social', 'Social Bond', 22, 'D')]},
   {id: 'spirit', name: 'Spirit', rank: 'D', stats: [
    stat('spirit.willpower', 'Willpower', 17, 'D'), stat('spirit.integrity', 'Integrity', 20, 'D'),
    stat('spirit.faith', 'Faith', 12, 'D'), stat('spirit.growth', 'Growth', 15, 'D')]},
   {id: 'skills', name: 'Skills', rank: 'E', stats: [
    stat('skills.math', 'Math', 8, 'E'), stat('skills.coding', 'Coding', 0, 'E', {assessed: false}), stat('skills.art', 'Art', 4, 'E')]},
   {id: 'materials', name: 'Materials', rank: 'E', stats: [stat('materials.wealth', 'Wealth', 0, 'E', {assessed: false})]}],
  abilities: [],
  titles: ['Novice', 'Early Bird'], streaks: [{id: 'pushups', name: 'Push-ups', days: 3}, {id: 'abstain-soda', name: 'No Soda', days: 5}],
  today: {done: 1, total: 4},
  recent: [{at: now - 3600, text: 'New module unlocked: No Soda'}, {at: now - 2 * DAY, text: 'Level up! Level 3'}]};
}

function money(now) {
 const d = new Date(now * 1000), month = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
 const n = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
 const days = Array.from({length: n}, (_, i) => [month + '-' + String(i + 1).padStart(2, '0'), i + 1 === d.getDate() ? 1500 : i + 1 < d.getDate() && i % 3 === 0 ? 900 + i * 120 : 0]);
 const cats = [['food', 'Food & eating out', 'out'], ['groceries', 'Groceries', 'out'], ['transport', 'Transport', 'out'], ['bills', 'Bills & utilities', 'out'], ['savings', 'Savings', 'out'], ['salary', 'Salary', 'in'], ['gift', 'Gift', 'in']];
 return {
  summary: {month, spent: 12400, income: 60000, saved: 47600, savings_rate: 0.793, pending: 1, count: 4, days_left: 4, last_month: {spent: 41000, income: 60000},
   by_category: [{category: 'groceries', label: 'Groceries', spent: 8000, budget: null, pct: null}, {category: 'food', label: 'Food & eating out', spent: 3500, budget: 3000, pct: 117}, {category: 'transport', label: 'Transport', spent: 900, budget: 1000, pct: 90}],
   top_merchants: [{merchant: 'Hi-Lo', spent: 8000, count: 1}, {merchant: 'KFC', spent: 1500, count: 1}], days},
  entries: [
   {id: 'm1', at: now - 600, direction: 'out', amount: 1500, currency: 'JMD', amount_jmd: 1500, category: 'food', label: 'Food & eating out', merchant: 'KFC', items: [{name: 'lunch', amount: null}], source: 'manual', status: 'applied'},
   {id: 'm2', at: now - 3600, direction: 'out', amount: 27, currency: 'USD', amount_jmd: 4239, category: 'shopping', label: 'Shopping', merchant: 'Amazon', items: [], source: 'gmail', status: 'pending_confirm', confidence: 0.8},
   {id: 'm3', at: now - DAY, direction: 'in', amount: 60000, currency: 'JMD', amount_jmd: 60000, category: 'salary', label: 'Salary', merchant: null, items: [], source: 'manual', status: 'applied'}],
  budgets: {food: 3000, transport: 1000}, usd_rate: 157, categories: cats.map(([id, label, direction]) => ({id, label, direction}))};
}

// Epoch for HH:MM today in Jamaica (the fixture's HES timezone), so calendar items always fall in "today".
function jamaicaToday(hour, minute = 0) {
 const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Jamaica', year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(new Date()).map(x => [x.type, x.value]));
 return Date.UTC(+p.year, +p.month - 1, +p.day, hour + 5, minute) / 1000;  // Jamaica is UTC-5 all year
}

function createApi(options = {}) {
 const now = Math.floor((options.now || Date.now()) / 1000);
 const state = {
  user: options.user || {username: 'shak', role: 'client', enabled: true, tenant_id: 'tenant-1'},
  subject: {enabled: !!options.onboarded, onboarded: !!options.onboarded, consent: {}, settings: {}, created_at: now - 30 * DAY},
  calendarItems: [
   {id: 'e-wake', kind: 'log', title: 'Wake Up', start: jamaicaToday(5, 20), end: null, status: 'done', source: 'sensor', passive: true, xp: 0, module: 'wake'},
   {id: 'm-wake', kind: 'quest', title: 'Wake up by 7:00am', start: jamaicaToday(7), end: null, status: 'confirm', reason: 'Your wake-up time was guessed from when you first messaged. Did you really wake by then?', xp: 0},
   {id: 'e-push', kind: 'log', title: '20 Push-ups', start: jamaicaToday(8, 30), end: null, status: 'done', source: 'web', passive: false, xp: 5, module: 'pushups'},
   {id: 'm-read', kind: 'quest', title: 'Read 10 pages', start: jamaicaToday(9), end: null, status: 'failed', reason: 'Not done by the deadline', xp: 0},
   {id: 'class-comp', kind: 'class', title: 'COMP2140', start: jamaicaToday(13), end: jamaicaToday(15), status: 'planned'},
   {id: '$-lunch', kind: 'money', title: 'Spent J$1,500 · Food & eating out · KFC', start: jamaicaToday(12, 15), end: null, status: 'done', source: 'gmail', passive: true}],
  profile: profile(now, options.name || 'Shak'),
  missions: {
   daily: [
    {id: 'd-wake', type: 'daily', title: 'Wake by 5:30', desc: 'First activity before 5:30', progress: 1, target: 1, unit: 'check', status: 'done', reward: {xp: 10, coins: 10}, due: now + 3600},
    {id: 'd-pushups', type: 'daily', title: 'Do 20 push-ups', desc: '→ 100 (Hunter)', progress: 10, target: 20, unit: 'reps', status: 'open', reward: {xp: 20, coins: 10}, due: now + 7200},
    {id: 'd-situps', type: 'daily', title: 'Do 20 sit-ups', desc: '', progress: 0, target: 20, unit: 'reps', status: 'open', reward: {xp: 20, coins: 10}, due: now + 7200},
    {id: 'd-run', type: 'daily', title: 'Run 1 km', desc: '', progress: 0.4, target: 1, unit: 'km', status: 'open', reward: {xp: 20, coins: 10}, due: now + 7200}],
   weekly: [{id: 'w-workouts', type: 'weekly', title: 'Work out 5 of 7 days', desc: '', progress: 3, target: 5, unit: 'days', status: 'open', reward: {xp: 80, coins: 50}, due: now + 3 * DAY}],
   side: [{id: 's-stretch', type: 'side', title: 'Stretch for 10 minutes', desc: 'Aimed at Flexibility', progress: 0, target: 10, unit: 'min', status: 'open', reward: {xp: 15, coins: 15}}],
   hidden: [{id: 'h-1', type: 'hidden', title: 'Secret: sunrise run', desc: '', progress: 0, target: 1, unit: '', status: 'hidden', reward: {xp: 40, coins: 40}}],
   goals: [{id: 'g-hunter', type: 'goal', title: '100 push-ups in one day', desc: 'Earns the Hunter title', progress: 20, target: 100, unit: 'reps', status: 'open', reward: {xp: 200}}],
   plans: [{id: 'p-study', type: 'plan', title: 'COMP2140 study block', desc: 'Library', progress: 0, target: 2, unit: 'h', status: 'open', due: now + DAY}]},
  modules: [
   {id: 'pushups', name: 'Push-ups', domain: 'fitness', kind: 'count', unit: 'reps', status: 'active', created_by: 'system', reason: '', widget: 'bar',
    summary: {today: 10, goal: 20, streak: 3, best: 5, series: series(now, 14, i => (i % 3 ? 15 + i : 0))},
    schedule: 'Every day, by 4am (when your HES day ends)', today_text: 'Today: due by 4:00am tomorrow · 10 of 20 reps so far',
    week: ['done', 'done', 'missed', 'done', 'confirm', 'missed', 'open'].map((state, i) => ({date: isoDate(now - (6 - i) * DAY), state}))},
   {id: 'stretch', name: 'Stretch', domain: 'fitness', kind: 'boolean', unit: 'day', status: 'active', created_by: 'system', reason: '', widget: 'heatmap',
    summary: {today: 0, streak: 0, best: 4, series: series(now, 28, i => (i % 2))}},
   {id: 'abstain-soda', name: 'No Soda', domain: 'health.food', kind: 'abstain_streak', unit: 'day', status: 'active', created_by: 'agent', reason: "You said you're stopping soda", widget: 'streak',
    summary: {today: 1, streak: 5, best: 9, goal: 30, series: series(now, 14, i => (i === 6 ? 0 : 1))}},
   {id: 'mood', name: 'Mood', domain: 'mind', kind: 'score', unit: 'pts', status: 'active', created_by: 'system', reason: '', widget: 'gauge',
    summary: {today: 7, max: 10, series: series(now, 7, i => 5 + (i % 4))}},
   {id: 'ai-share', name: 'AI help share', domain: 'mind', kind: 'ratio', unit: '%', status: 'active', created_by: 'system', reason: '', widget: 'split',
    summary: {ratio: 0.35, labels: ['Do it for me', 'Teach me']}},
   {id: 'spelling', name: 'Spelling quiz', domain: 'mind', kind: 'quiz', unit: 'pts', status: 'disabled', created_by: 'agent', reason: 'Your spelling slipped this week', widget: 'quiz',
    summary: {last: 70, best: 90, attempts: 3, series: series(now, 3, i => 60 + i * 10)}},
   {id: 'evening', name: 'Evening check-in', domain: 'mind', kind: 'checkin', unit: '', status: 'active', created_by: 'system', reason: '', widget: 'checkin',
    summary: {today: 0, last: isoDate(now - DAY), series: series(now, 14, i => (i % 3 ? 1 : 0))}},
   {id: 'sleep', name: 'Sleep', domain: 'health.sleep', kind: 'duration', unit: 'h', status: 'active', created_by: 'system', reason: '', widget: 'bar',
    summary: {today: 6.5, goal: 8, series: series(now, 14, i => 5.5 + (i % 5) * 0.6)}}],
  abilities: [
   {id: 'early-riser', name: 'Early Riser', desc: 'Wake-up quests give +5% XP.', unlocked: true, available: false, cost_ap: 1, requires: 'Wake on target 7 days'},
   {id: 'first-stance', name: 'First Stance', desc: 'Unlocks the combat quest line.', unlocked: false, available: true, cost_ap: 1, requires: 'Combat ≥ 10'},
   {id: 'iron-body', name: 'Iron Body', desc: 'Push-up quests ramp faster.', unlocked: false, available: false, cost_ap: 2, requires: '100 push-ups quest done 7 times'}],
  events: [
   {id: 'e3', kind: 'pushups', module: 'pushups', quantity: 10, unit: 'reps', at: now - 1800, source: 'web', status: 'applied', confidence: 1, summary: '10 push-ups'},
   {id: 'e2', kind: 'pushups', module: 'pushups', quantity: 400, unit: 'reps', at: now - 5400, source: 'whatsapp_self', status: 'pending', confidence: 0.4, summary: '400 push-ups (needs confirmation)'},
   {id: 'e1', kind: 'sleep', module: 'sleep', quantity: 6.5, unit: 'h', at: now - 8 * 3600, source: 'sensor', status: 'applied', confidence: 0.8, summary: 'Slept 6.5 h'},
   {id: 'e0', kind: 'sleep', module: 'sleep', quantity: 420, unit: 'min', at: now - 32 * 3600, source: 'sensor', status: 'applied', confidence: 0.7, summary: 'Slept 7 h'}],
  backlog: [
   {id: 'b1', title: 'Track laptop time (ActivityWatch)', kind: 'sensor', rationale: 'You asked to track laptop time.', status: 'proposed'},
   {id: 'b2', title: 'Gmail money tracking', kind: 'integration', rationale: 'Phase 2', status: 'approved'}],
  settings: {timezone: 'America/Jamaica', pings: true, quiet_hours: {start: '22:00', end: '06:30'}, difficulty: 'Hunter', penalty_zone: false,
   consent: {contacts_metadata: true, contacts_content: false, writing_analysis: true}, shop: [{item: 'gaming', name: '1 hour gaming', cost: 50}], sleep_target: {bed: '22:30', wake: '05:30'}},
  history: Array.from({length: 30}, (_, i) => ({date: isoDate(now - (29 - i) * DAY), level: 1 + Math.floor(i / 12), power: 100 + i * 1.5, rank: 'E', stats: {}})),
  money: money(now),
  writes: [], polls: 0, deleted: false};
 if (options.onboarded) state.subject.settings = state.settings;

 function handle(method, path, search, body) {
  // path is relative to /assimilis-api/v1/ ; returns {status, data}
  const q = new URLSearchParams(search || '');
  if (method !== 'GET') state.writes.push({method, path, body});
  if (options.anonymous) return {status: 401, data: {error: 'unauthorized'}};
  if (path === 'me') return {status: 200, data: {user: state.user}};
  if (path === 'logout') return {status: 200, data: {ok: true}};
  if (!path.startsWith('hes/')) return {status: 404, data: {error: 'not_found'}};
  if (options.forbidden) return {status: 403, data: {error: 'forbidden'}};
  if (options.disabled) return {status: 404, data: {error: 'not_found'}};
  const parts = path.slice(4).split('/');
  const head = parts[0];
  const find = (list, id) => list.find(x => x.id === id);
  if (method === 'GET') {
   if (path === 'hes/alerts') return {status:200,data:{alerts:{channels:{popup:true,whatsapp:true,email:true,...state.settings.alert_channels},notifications:state.alertNotifications||[],reminders:state.alertReminders||[],timezone:'America/Jamaica',enabled:true,quiet_now:!!state.alertQuiet,daily_limit:4,server_time:Math.floor(Date.now()/1000)}}};
   if (path === 'hes/status') return {status: 200, data: {subject: state.subject}};
   if (path === 'hes/profile') return state.subject.onboarded ? {status: 200, data: {profile: state.profile}} : {status: 409, data: {error: 'onboarding_required'}};
   if (path === 'hes/onboarding') return {status: 200, data: {questionnaire, subject: state.subject}};
   if (path === 'hes/stats') return {status: 200, data: {history: state.history.slice(-Number(q.get('days') || 30))}};
   if (path === 'hes/events') return {status: 200, data: {events: state.events}};
   if (path === 'hes/money') return {status: 200, data: {money: {...state.money, month: q.get('month')}}};
   if (path === 'hes/calendar') return {status: 200, data: {calendar: {start: q.get('start'), days: Number(q.get('days') || 7), timezone: 'America/Jamaica', now, items: state.calendarItems}}};
   if (head === 'log' && parts[1]) {
    state.polls++;
    if (state.polls < 2) return {status: 200, data: {pending: {id: parts[1], status: 'running'}}};
    if (parts[1] === 'adv1') return {status: 200, data: {pending: {id: 'adv1', status: 'done', result: {reply: 'Summary: food is your biggest cost.\n1. Cut takeout to J$8,000 a month.\n2. A refurbished laptop is about J$95,000 at Hi-Tech.'}}}};
    return {status: 200, data: {pending: {id: parts[1], status: 'done', result: {parsed: true, applied: [], ack: '[HES] Logged: studied 2 h · Focus +0.4'}}}};
   }
   const readers = {modules: 'modules', missions: 'missions', abilities: 'abilities', backlog: 'backlog', settings: 'settings'};
   if (parts.length === 1 && readers[head]) return {status: 200, data: {[head]: state[readers[head]]}};
   // As organelle/hes/store.py get_evolution: the code backlog travels with the evolution state.
   if (path === 'hes/evolution') return {status: 200, data: {evolution: {domains: [], candidates: [], layout: {}, backlog: state.backlog}}};
   if (path === 'hes/export') return {status: 200, data: {export: {profile: state.profile, events: state.events, modules: state.modules}}};
  }
  if (method === 'POST') {
   if(path==='hes/ops'&&body.ops[0].op==='plan'){if(options.planError)return {status:200,data:{result:{applied:[],rejected:[{error:'Plan overlaps a class'}]}}};const op=body.ops[0];state.calendarItems.push({id:'m-plan-'+state.calendarItems.length,kind:'plan',title:op.title,start:jamaicaToday(+op.start.slice(0,2),+op.start.slice(3)),end:jamaicaToday(+op.end.slice(0,2),+op.end.slice(3)),status:'open'});return {status:200,data:{result:{applied:body.ops,rejected:[]}}};}
   if(path==='hes/ops'){state.alertReminders=state.alertReminders||[];const op=body.ops[0];state.alertReminders.push({id:'fixture-reminder',at:now+3600,text:op.text});return {status:200,data:{result:{applied:body.ops,rejected:[]}}};}
   if(head==='reminders'&&parts[2]==='cancel'){state.alertReminders=(state.alertReminders||[]).filter(r=>r.id!==parts[1]);return {status:200,data:{cancelled:true}};}
   if (path === 'hes/onboarding') {
    if (!body || typeof body.answers !== 'object') return {status: 400, data: {error: 'answers must be an object'}};
    state.subject.onboarded = true; state.subject.enabled = true;
    if (typeof body.answers.name === 'string' && body.answers.name) state.profile.user.name = body.answers.name;
    state.profile.level = 1; state.profile.xp = 0; state.profile.xp_next = 100;
    return {status: 200, data: {profile: state.profile}};
   }
   if (path === 'hes/log') {
    const text = String(body && body.text || '');
    if (/push-?ups?/i.test(text)) {if (body.at) state.calendarItems.push({id: 'e-new', kind: 'log', title: text, start: body.at, end: null, status: 'done', source: 'web', passive: false, xp: 5}); return {status: 201, data: {result: {parsed: true, applied: [{kind: 'pushups'}], ack: '[HES] +20 push-ups · Strength +0.3 · +20 XP'}}};}
    return {status: 202, data: {pending: 'p1'}};
   }
   if (path === 'hes/settings') {if(state.settingsError)return {status:503,data:{error:'Fixture settings save failed'}};Object.assign(state.settings, body || {}); if (body && body.money) {state.money.budgets = body.money.budgets || {}; for (const r of state.money.summary.by_category) {r.budget = state.money.budgets[r.category] || null; r.pct = r.budget ? Math.round(100 * r.spent / r.budget) : null;}} return {status: 200, data: {settings: state.settings}};}
   if (path === 'hes/money/advice') {state.adviceAsked = body; return {status: 202, data: {pending: 'adv1'}};}
   if (path === 'hes/money-goals') {if(options.moneyGoalError)return {status:503,data:{error:'Goal save unavailable'}};const goal={...body,id:'fixture-goal',remaining:'120000.00',monthly:'20000.00',payments:6,overdue:false};state.money.goals=[...(state.money.goals||[]),goal];return {status:201,data:{goal}};}
   if (path === 'hes/money') {
    const e = {id: 'm' + (state.money.entries.length + 1), at: now, direction: body.direction, amount: body.amount, currency: body.currency, amount_jmd: body.amount, category: body.category, label: body.category, merchant: body.merchant || null, items: [], source: 'manual', status: 'applied'};
    state.money.entries.unshift(e); if (e.direction === 'out') state.money.summary.spent += e.amount;
    return {status: 201, data: {result: {entry: e, ack: 'Spent J$' + e.amount + ' · ' + e.category}}};
   }
   if (head === 'money' && parts.length === 2) {const e = find(state.money.entries, parts[1]); if (!e) return {status: 404, data: {error: 'not_found'}}; Object.assign(e, body); state.money.summary.pending = 0; return {status: 200, data: {entry: e}};}
   if (path === 'hes/redeem') {state.profile.coins -= 50; return {status: 200, data: {result: {ok: true, coins: state.profile.coins}}};}
   if (path === 'hes/delete') {
    if (!body || body.confirm !== 'DELETE') return {status: 400, data: {error: 'Type DELETE to confirm'}};
    state.deleted = true; state.subject.onboarded = false; state.subject.enabled = false;
    return {status: 200, data: {deleted: true}};
   }
   if (parts.length === 3) {
    const [, id, action] = parts;
    if (head === 'events' && (action === 'undo' || action === 'confirm')) {const e = find(state.events, id); if (!e) return {status: 404, data: {error: 'not_found'}}; e.status = action === 'undo' ? 'undone' : 'applied'; return {status: 200, data: {event: e}};}
    if (head === 'missions' && (action === 'confirm' || action === 'deny')) {const list = state.missions.confirm || []; const i = list.findIndex(x => x.id === id); if (i < 0) return {status: 404, data: {error: 'not_found'}}; const m = list.splice(i, 1)[0]; m.status = action === 'confirm' ? 'done' : 'failed'; if (action === 'deny') m.fail_reason = 'You said you did not'; (state.missions.history = state.missions.history || []).unshift(m); return {status: 200, data: {mission: m}};}
    if (head === 'missions' && action === 'done') {const m = Object.values(state.missions).flat().find(x => x.id === id); if (!m) return {status: 404, data: {error: 'not_found'}}; m.status = 'done'; m.progress = m.target; return {status: 200, data: {mission: m}};}
    if (head === 'abilities' && action === 'unlock') {const a = find(state.abilities, id); if (!a || !a.available) return {status: 400, data: {error: 'Not available'}}; a.unlocked = true; a.available = false; state.profile.ap -= a.cost_ap; return {status: 200, data: {ability: a}};}
    if (head === 'backlog' && action === 'approve') {const b = find(state.backlog, id); if (!b) return {status: 404, data: {error: 'not_found'}}; b.status = 'approved'; return {status: 200, data: {item: b}};}
   }
   if (head === 'modules' && parts.length === 2) {const m = find(state.modules, parts[1]); if (!m) return {status: 404, data: {error: 'not_found'}}; m.status = body.status; return {status: 200, data: {module: m}};}
  }
  if (method === 'DELETE' && head === 'money' && parts.length === 2) {state.money.entries = state.money.entries.filter(e => e.id !== parts[1]); return {status: 200, data: {deleted: true}};}
  if (method === 'DELETE' && head === 'modules' && parts.length === 2) {state.modules = state.modules.filter(m => m.id !== parts[1]); return {status: 200, data: {deleted: true}};}
  return {status: 404, data: {error: 'Unexpected fixture API'}};
 }
 return {state, handle, questionnaire};
}

module.exports = {createApi, questionnaire};
