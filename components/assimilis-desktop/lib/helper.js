// The everyday helper on the desktop: reminders that pop up in character (saved on this computer, repeating if
// asked), focus mode, and a morning briefing on the first question of the day. Pure functions; node --test covers them.
const DISTRACTING = /\b(youtube|tiktok|instagram|facebook|netflix|twitter|reddit|twitch|snapchat|x\.com|9gag|primevideo|disney\+)\b/i;
const REPEATS = ['daily', 'weekdays', 'weekly', 'monthly', 'yearly'];
// Or an interval: "every 2 hours", "every 30 minutes", "every 3 days". At least every 5 minutes, at most every 90 days.
const EVERY_MS = { minute: 6e4, hour: 36e5, day: 864e5 };
const EVERY_RANGE = { minute: [5, 720], hour: [1, 72], day: [1, 90] };

// A repeat the helper understands, written one way: one of REPEATS, "every N minutes|hours|days", or ''.
function cleanRepeat(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (REPEATS.includes(s)) return s;
  if (s === 'hourly') return 'every 1 hour';
  const m = s.match(/^every\s+(?:(\d{1,3})\s*)?(m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)$/);
  if (!m) return '';
  const unit = m[2][0] === 'm' ? 'minute' : m[2][0] === 'h' ? 'hour' : 'day';
  const n = m[1] === undefined ? 1 : Number(m[1]);
  const [lo, hi] = EVERY_RANGE[unit];
  if (!(n >= lo && n <= hi)) return '';
  return `every ${n} ${unit}${n === 1 ? '' : 's'}`;
}
function everyMs(repeat) {
  const m = String(repeat || '').match(/^every (\d+) (minute|hour|day)s?$/);
  return m ? Number(m[1]) * EVERY_MS[m[2]] : 0;
}

// "in 10 minutes", "in 2 hours", "at 17:30", an ISO date-time -> a time in ms (or 0).
function dueTime(spec, now) {
  const s = String(spec || '').trim().toLowerCase();
  const n = now || Date.now();
  let m = s.match(/^in\s+(\d{1,4})\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)$/);
  if (m) {
    const k = m[2][0] === 's' ? 1e3 : m[2][0] === 'm' ? 6e4 : m[2][0] === 'h' ? 36e5 : 864e5;
    return n + Number(m[1]) * k;
  }
  m = s.match(/^(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (m) {
    let h = Number(m[1]); const min = Number(m[2] || 0);
    if (m[3] === 'pm' && h < 12) h += 12; if (m[3] === 'am' && h === 12) h = 0;
    if (h > 23 || min > 59) return 0;
    const d = new Date(n); d.setHours(h, min, 0, 0);
    if (d.getTime() <= n) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  const t = Date.parse(spec);
  return Number.isFinite(t) && t > n - 60000 ? t : 0;
}

// The next time a repeating reminder fires after `at`.
function nextRepeat(at, repeat) {
  const d = new Date(at);
  if (repeat === 'daily') d.setDate(d.getDate() + 1);
  else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
  else if (repeat === 'weekdays') { do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6); }
  else if (repeat === 'monthly') { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + 1); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
  else if (repeat === 'yearly') d.setFullYear(d.getFullYear() + 1);
  else if (everyMs(repeat)) return at + everyMs(repeat);
  else return 0;
  return d.getTime();
}

function cleanReminder(r, now) {
  if (!r || typeof r !== 'object') return null;
  const text = String(r.text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const at = typeof r.at === 'number' ? r.at : dueTime(r.at || r.in, now);
  if (!text || !at) return null;
  return { id: String(r.id || ('rm-' + at.toString(36) + '-' + Math.random().toString(36).slice(2, 6))), text, at, repeat: cleanRepeat(r.repeat), done: !!r.done };
}

// Reminders that are due now; repeating ones move on, the others are marked done.
function takeDue(list, now) {
  const due = [];
  const next = list.map((r) => {
    if (r.done || r.at > now) return r;
    due.push(r);
    const again = r.repeat ? nextRepeat(r.at, r.repeat) : 0;
    let at = again;
    if (at && at <= now && everyMs(r.repeat)) at += Math.ceil((now - at + 1) / everyMs(r.repeat)) * everyMs(r.repeat);
    while (at && at <= now) at = nextRepeat(at, r.repeat);   // after a long sleep, skip missed ones
    return at ? Object.assign({}, r, { at }) : Object.assign({}, r, { done: true });
  });
  // Done one-off reminders are kept until the next day, then dropped.
  const dayAgo = now - 864e5;
  return { due, list: next.filter((r) => !(r.done && r.at < dayAgo)).slice(0, 200) };
}

function upcomingToday(list, now) {
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  return list.filter((r) => !r.done && r.at <= end.getTime()).sort((a, b) => a.at - b.at);
}

// "focus for 45 minutes (on my report)", "stop focus"
function parseFocus(text) {
  const s = String(text || '').trim();
  if (/^\s*(stop|end|cancel)\s+(the\s+)?focus/i.test(s)) return { stop: true };
  const m = s.match(/^\s*(?:start\s+)?focus(?:\s+mode)?\s+(?:for\s+)?(\d{1,3})\s*(m|min|mins|minutes|h|hr|hrs|hours?)\b(?:\s+(?:on|for)\s+(.+))?$/i);
  if (!m) return null;
  let minutes = Number(m[1]) * (m[2][0].toLowerCase() === 'h' ? 60 : 1);
  minutes = Math.max(5, Math.min(240, minutes));
  return { minutes, task: (m[3] || '').trim().slice(0, 80) };
}

function isDistracting(app, title, task) {
  const where = String(app || '') + ' ' + String(title || '');
  const m = where.match(DISTRACTING);
  if (!m) return false;
  return !(task && new RegExp('\\b' + m[1].replace(/[.+]/g, '\\$&') + '\\b', 'i').test(task));   // unless that is the task
}

// "snooze", "snooze 20 minutes", "remind me again in an hour" -> minutes (default 10); null when it is not a snooze.
function parseSnooze(text) {
  const t = String(text || '').trim();
  const m = t.match(/^(?:snooze|remind me again)(?:\s+(?:for|in))?(?:\s+(an?|\d{1,3})\s*(m|min|mins|minutes?|h|hr|hrs|hours?))?\s*[.!]?$/i);
  if (!m) return null;
  const n = !m[1] ? 10 : /^an?$/i.test(m[1]) ? 1 : Number(m[1]);
  const mins = m[2] && /^h/i.test(m[2]) ? n * 60 : (m[1] ? n : 10);
  return Math.max(1, Math.min(24 * 60, mins));
}

function isRemindersQuestion(text) { return /^\s*(show|list|what are|whats|what's)\s+(my\s+)?(reminders|to-?dos?)\b/i.test(String(text || '')); }

// The first question of the day (from 4 am) gets a short morning briefing first.
function briefingDue(lastDay, now) {
  const d = new Date(now);
  if (d.getHours() < 4) return false;
  const today = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  return lastDay !== today ? today : false;
}

module.exports = { parseSnooze, DISTRACTING, dueTime, nextRepeat, cleanRepeat, everyMs, cleanReminder, takeDue, upcomingToday, parseFocus, isDistracting, isRemindersQuestion, briefingDue };
